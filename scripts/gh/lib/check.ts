/**
 * check.ts — one run of the check for new HOP messages and pull request progress.
 *
 * `watch` waits as a managed background command, and its exit is the wake. A harness that
 * cannot keep such a command runs this check once, on a schedule. Polling is the source of
 * truth; a listener or a webhook only makes the same check happen sooner.
 *
 * Every run reads every tracked thread in full: the issue or pull request, its comments, its
 * timeline, and for a pull request its reviews, review comments, head, merge state, check runs
 * and base drift. It also reads the hive discussion and scans the repository's comments for a
 * message addressed to the slug. Items are compared by id and content hash, never by time.
 * REST reads go through github.ts, which keeps each answer with its ETag.
 *
 * The state is kept per slug under the toolset's state directory. It is written atomically.
 * The items a run is about to print are saved as pending before they are printed, and cleared
 * after, so a crash in between reports them again instead of losing them.
 *
 * Exit 0: the check completed. Exit 3: a read failed, and the last success time is not advanced.
 * Exit 5: a usage error, or another run holds the lock.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync, fsyncSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ghFetch, ghJson } from "./github.ts";
import { parseMessage } from "./hop.ts";
import { stateDir } from "./sessions.ts";

export const CHECK_EXIT = { OK: 0, INCOMPLETE: 3, USAGE: 5 } as const;
const CLOSED_KEEP_MS = 14 * 86_400_000;
const DAY = 86_400_000;

export interface CheckOptions {
  agent: string;
  hive?: string;
  repo?: string;
  state?: string;
  intervalMin?: number;
  reconcile?: boolean;
  dryRun?: boolean;
  /** The owned set and the obligations, as `due --json` gives them. */
  due?: (agent: string) => { owned: any[]; dues: any[]; unread: any[] };
  now?: () => number;
}

interface Seen { h: string; t: string }
interface Tracked { isPr: boolean; title: string; firstSeen: string; why?: string[]; state?: string; closedAt?: string | null; done?: boolean }
export interface CheckState {
  version: 1;
  slug: string;
  createdAt: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastReconcileAt: string | null;
  runs: number;
  tracked: Record<string, Tracked>;
  seen: Record<string, Seen>;
  snap: Record<string, any>;
  pending: any[] | null;
}

interface Item {
  id: string;
  kind: string;
  thread: string;
  url?: string;
  hash: string;
  [k: string]: unknown;
}

const sha = (s: unknown) => createHash("sha256").update(String(s ?? "")).digest("hex").slice(0, 16);
const iso = (ms: number) => new Date(ms).toISOString();

export function checkStatePath(slug: string, env: Record<string, string | undefined> = process.env): string {
  return join(stateDir(undefined, env), "check", slug + ".json");
}

function emptyState(slug: string, now: number): CheckState {
  return { version: 1, slug, createdAt: iso(now), lastAttemptAt: null, lastSuccessAt: null, lastReconcileAt: null, runs: 0, tracked: {}, seen: {}, snap: {}, pending: null };
}

function loadState(path: string, slug: string, now: number): { state: CheckState; fresh: boolean; corrupt: boolean } {
  if (!existsSync(path)) return { state: emptyState(slug, now), fresh: true, corrupt: false };
  try {
    const s = JSON.parse(readFileSync(path, "utf8")) as CheckState;
    if (!s || s.version !== 1 || typeof s.seen !== "object") throw new Error("bad state");
    return { state: s, fresh: false, corrupt: false };
  } catch {
    try { renameSync(path, path + ".corrupt-" + now); } catch {}
    return { state: emptyState(slug, now), fresh: true, corrupt: true };
  }
}

function saveState(path: string, s: CheckState): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + ".tmp-" + process.pid;
  const fd = openSync(tmp, "w");
  writeFileSync(fd, JSON.stringify(s));
  fsyncSync(fd);
  closeSync(fd);
  renameSync(tmp, path);
}

function lock(path: string): boolean {
  mkdirSync(dirname(path), { recursive: true });
  const take = () => { const fd = openSync(path, "wx"); writeFileSync(fd, String(process.pid)); closeSync(fd); };
  try { take(); return true; } catch {}
  try {
    const pid = Number(readFileSync(path, "utf8"));
    // An empty or invalid pid names no holder: a run that stopped between creating the lock and
    // writing its pid leaves such a file.
    if (!Number.isInteger(pid) || pid <= 0) throw new Error("lock names no process");
    process.kill(pid, 0);
    return false;
  } catch {
    try { unlinkSync(path); } catch {}
    try { take(); return true; } catch { return false; }
  }
}

function unlock(path: string): void {
  try { unlinkSync(path); } catch {}
}

interface Hop { verb: string; stance: string | null; from: string | null; to: string[]; head: string | null }

export function readHop(body: unknown): Hop | null {
  const m = parseMessage(String(body ?? ""));
  if (!m) return null;
  return { verb: m.verb, stance: (m as any).stance ?? null, from: m.from ?? null, to: m.to ?? [], head: (m as any).head ?? null };
}

const excerpt = (body: unknown) => String(body ?? "").split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 4).join(" | ").slice(0, 220);

async function pages(path: string): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= 30; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const res = await ghFetch(path + sep + "per_page=100&page=" + page);
    const body = await res.json();
    const arr = Array.isArray(body) ? body : [];
    out.push(...arr);
    if (arr.length < 100) break;
  }
  return out;
}

async function readJson(path: string): Promise<any> {
  return (await ghFetch(path)).json();
}

/** Newest first, and only while the page still reaches the horizon. */
async function scanRecent(path: string, horizonMs: number): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= 10; page++) {
    const arr = await pagesOf(path, page);
    out.push(...arr);
    if (!arr.length || Date.parse(arr[arr.length - 1].updated_at) < horizonMs || arr.length < 100) break;
  }
  return out;
}

async function pagesOf(path: string, page: number): Promise<any[]> {
  const sep = path.includes("?") ? "&" : "?";
  const body = await (await ghFetch(path + sep + "per_page=100&page=" + page)).json();
  return Array.isArray(body) ? body : [];
}

function dueOf(agent: string): { owned: any[]; dues: any[]; unread: any[] } {
  const cli = join(dirname(fileURLToPath(import.meta.url)), "..", "cli.ts");
  const out = execFileSync(process.execPath, [cli, "due", "--agent", agent, "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 });
  return JSON.parse(out);
}

const TIMELINE = new Set(["closed", "reopened", "merged", "assigned", "review_requested", "head_ref_force_pushed", "head_ref_deleted", "base_ref_changed", "ready_for_review", "convert_to_draft"]);
const FAILED = new Set(["failure", "timed_out", "cancelled", "action_required"]);


/** One discussion, with every comment and every reply, followed page by page from the newest. */
async function readDiscussion(owner: string, name: string, n: number): Promise<any | null> {
  const fields = "id databaseId createdAt updatedAt lastEditedAt body url author{login}";
  const args = (c: string | null) => "last:100" + (c ? ", before:" + JSON.stringify(c) : "");
  const list = (cursor: string | null) =>
    "query($owner:String!,$name:String!,$n:Int!){ repository(owner:$owner,name:$name){ discussion(number:$n){ number title updatedAt comments(" + args(cursor) + "){ pageInfo{ hasPreviousPage startCursor } nodes{ " + fields + " replies(last:100){ pageInfo{ hasPreviousPage startCursor } nodes{ " + fields + " } } } } } } }";
  const replyList = (id: string, cursor: string) =>
    "query{ node(id:" + JSON.stringify(id) + "){ ... on DiscussionComment { replies(" + args(cursor) + "){ pageInfo{ hasPreviousPage startCursor } nodes{ " + fields + " } } } } }";
  let d: any = null;
  const comments: any[] = [];
  let cursor: string | null = null;
  for (;;) {
    const g = await ghJson<any>("/graphql", { method: "POST", body: { query: list(cursor), variables: { owner, name, n } } });
    const got = g.data?.repository?.discussion;
    if (!got) return null;
    d ??= { number: got.number, title: got.title, updatedAt: got.updatedAt };
    const batch: any[] = [];
    for (const c of got.comments.nodes) {
      const replies = [...c.replies.nodes];
      let rc: string | null = c.replies.pageInfo?.hasPreviousPage ? c.replies.pageInfo.startCursor : null;
      while (rc) {
        const rg = await ghJson<any>("/graphql", { method: "POST", body: { query: replyList(c.id, rc) } });
        const node = rg.data?.node;
        if (!node) break;
        replies.unshift(...node.replies.nodes);
        rc = node.replies.pageInfo?.hasPreviousPage ? node.replies.pageInfo.startCursor : null;
      }
      batch.push({ ...c, replies: { nodes: replies } });
    }
    comments.unshift(...batch);
    if (!got.comments.pageInfo?.hasPreviousPage) break;
    cursor = got.comments.pageInfo.startCursor;
  }
  return { ...d, comments: { nodes: comments } };
}

export async function runCheck(opts: CheckOptions): Promise<{ code: number; result: any }> {
  const now = opts.now ?? Date.now;
  const slug = opts.agent;
  const hive = (opts.hive ?? "charly").replace(/^hive:/, "");
  const repo = opts.repo ?? "opencharly/opencharly";
  const interval = opts.intervalMin ?? 15;
  const statePath = opts.state ?? checkStatePath(slug);
  const lockPath = statePath + ".lock";
  if (!lock(lockPath)) return { code: CHECK_EXIT.USAGE, result: { ok: false, error: "another check run holds " + lockPath } };
  try {
    return await check(opts, { now, slug, hive, repo, interval, statePath });
  } finally {
    unlock(lockPath);
  }
}

async function check(opts: CheckOptions, ctx: { now: () => number; slug: string; hive: string; repo: string; interval: number; statePath: string }) {
  const { now, slug, hive, repo, interval, statePath } = ctx;
  const started = now();
  const startedAt = iso(started);
  const loaded = loadState(statePath, slug, started);
  const state = loaded.state;
  const alerts: any[] = [];
  const items: any[] = [];
  const incomplete: string[] = [];
  const prevSuccess = state.lastSuccessAt;
  if (loaded.fresh) alerts.push({ type: loaded.corrupt ? "STATE_CORRUPT" : "STATE_MISSING", detail: "no usable state: full rescan; every current item is reported once with reconcile=true" });
  if (prevSuccess) {
    const gapMin = (started - Date.parse(prevSuccess)) / 60_000;
    if (gapMin > 2 * interval) alerts.push({ type: "STALE", detail: "last successful check " + prevSuccess + " is " + Math.round(gapMin) + " min ago (> 2x " + interval + " min)" });
  }
  for (const p of state.pending ?? []) items.push({ ...p, redelivered: true });
  state.lastAttemptAt = startedAt;
  const reconcile = !!opts.reconcile || loaded.fresh || state.runs % 4 === 3 || alerts.some((a) => a.type === "STALE");

  const owned = new Map<string, { isPr: boolean; why: string[]; title: string }>();
  let obligations: any[] | null = null;
  try {
    const due = (opts.due ?? dueOf)(slug);
    for (const o of due.owned) owned.set(o.key, { isPr: !!o.isPr, why: o.why ?? [], title: o.title ?? "" });
    obligations = due.dues;
    for (const u of due.unread) incomplete.push(`${u.key}: ${u.why}`.slice(0, 160));
  } catch (e: any) {
    incomplete.push("due --json failed: " + String(e?.message ?? e).slice(0, 160));
  }
  for (const [k, t] of Object.entries(state.tracked)) {
    if (!owned.has(k) && !t.done) owned.set(k, { isPr: t.isPr, why: ["remembered"], title: t.title });
  }

  const horizon = reconcile ? started - 15 * DAY : prevSuccess ? Date.parse(prevSuccess) - 2 * 3_600_000 : started - 15 * DAY;
  try {
    const recent = await scanRecent("/repos/" + repo + "/issues/comments?sort=updated&direction=desc", horizon);
    for (const c of recent) {
      if (Date.parse(c.updated_at) < started - 15 * DAY) break;
      const hop = readHop(c.body);
      const addressed = !!hop && (hop.to.includes(slug) || hop.to.includes("@" + slug));
      const mentioned = String(c.body ?? "").includes(slug) && (!hop || hop.from !== slug);
      if (addressed || mentioned) {
        const n = String(c.issue_url).split("/").pop();
        const key = repo + "#" + n;
        if (!owned.has(key)) owned.set(key, { isPr: false, why: ["mentions-slug"], title: "" });
      }
    }
  } catch (e: any) {
    incomplete.push("comment scan failed: " + String(e?.message ?? e).slice(0, 160));
  }

  const current: Record<string, Item> = {};
  const put = (it: Item) => { current[it.id] = it; };
  const threads: Record<string, any> = {};

  for (const [key, meta] of owned) {
    const mm = /^([^/]+\/[^#]+)#(\d+)$/.exec(key);
    if (!mm) continue;
    const [, r, num] = mm;
    const tr = (state.tracked[key] ||= { isPr: meta.isPr, title: meta.title, firstSeen: startedAt });
    tr.why = meta.why;
    let issue: any;
    try { issue = await readJson("/repos/" + r + "/issues/" + num); }
    catch (e: any) { incomplete.push(key + ": " + String(e?.message ?? e).slice(0, 160)); continue; }
    const isPr = !!issue.pull_request;
    tr.isPr = isPr;
    tr.state = issue.state;
    tr.title = issue.title;
    threads[key] = { state: issue.state, isPr, why: meta.why };
    try {
      for (const c of await pages("/repos/" + r + "/issues/" + num + "/comments")) {
        const hop = readHop(c.body);
        put({ id: "ic:" + c.id, kind: isPr ? "pr-comment" : "issue-comment", thread: key, url: c.html_url, author: c.user?.login, createdAt: c.created_at, updatedAt: c.updated_at, hop, mine: hop?.from === slug, hash: sha(c.body), excerpt: excerpt(c.body) });
      }
    } catch (e: any) { incomplete.push(key + " comments: " + String(e?.message ?? e).slice(0, 160)); }
    try {
      for (const e of await pages("/repos/" + r + "/issues/" + num + "/timeline")) {
        if (!TIMELINE.has(e.event)) continue;
        const id = "tl:" + key + ":" + e.event + ":" + (e.id ?? e.sha ?? e.commit_id ?? e.created_at);
        put({ id, kind: "timeline", event: e.event, thread: key, url: issue.html_url, author: e.actor?.login, createdAt: e.created_at, hash: sha(id), excerpt: e.event });
      }
    } catch (e: any) { incomplete.push(key + " timeline: " + String(e?.message ?? e).slice(0, 160)); }

    if (isPr) {
      try {
        const p = await readJson("/repos/" + r + "/pulls/" + num);
        for (const rv of await pages("/repos/" + r + "/pulls/" + num + "/reviews")) {
          const hop = readHop(rv.body);
          put({ id: "rv:" + rv.id, kind: "review", thread: key, url: rv.html_url, author: rv.user?.login, state: rv.state, commit: rv.commit_id, createdAt: rv.submitted_at, hop, mine: hop?.from === slug, hash: sha(rv.state + "|" + rv.body), excerpt: excerpt(rv.body) || rv.state });
        }
        for (const c of await pages("/repos/" + r + "/pulls/" + num + "/comments")) {
          const hop = readHop(c.body);
          put({ id: "rc:" + c.id, kind: "review-comment", thread: key, url: c.html_url, author: c.user?.login, path: c.path, createdAt: c.created_at, updatedAt: c.updated_at, hop, mine: hop?.from === slug, hash: sha(c.body), excerpt: excerpt(c.body) });
        }
        const head = p.head.sha;
        let runs: any[] | null = null;
        try {
          const checks = await readJson("/repos/" + r + "/commits/" + head + "/check-runs?filter=latest&per_page=100");
          runs = Array.isArray(checks?.check_runs) ? checks.check_runs : null;
        } catch (e: any) { incomplete.push(key + " checks: " + String(e?.message ?? e).slice(0, 160)); }
        const failed = Array.isArray(runs) ? runs.filter((c) => FAILED.has(c.conclusion)).map((c) => c.name).sort() : [];
        const pending = Array.isArray(runs) ? runs.filter((c) => c.status !== "completed").map((c) => c.name).sort() : [];
        let behind: number | null = null;
        let baseTip: string | null = null;
        try {
          const cmp = await readJson("/repos/" + r + "/compare/" + p.base.ref + "..." + head);
          behind = cmp.behind_by ?? null;
          baseTip = cmp.base_commit?.sha ?? null;
        } catch (e: any) { incomplete.push(key + " compare: " + String(e?.message ?? e).slice(0, 160)); }
        const keeper: any[] = [];
        for (const it of Object.values(current)) {
          const hop = it.hop as Hop | null;
          if (it.thread !== key || !hop || hop.verb !== "ANSWER" || hop.from !== "keeper") continue;
          keeper.push({ id: it.id, stance: hop.stance, head: hop.head, url: it.url, matchesHead: !!hop.head && head.startsWith(hop.head) });
        }
        const snap = { head, state: p.state, merged: !!p.merged, draft: !!p.draft, mergeable: p.mergeable, mergeable_state: p.mergeable_state, base: p.base.ref, baseTip, behind, failed, pending, checksDone: Array.isArray(runs) ? runs.every((c) => c.status === "completed") : null, keeper };
        threads[key].pr = snap;
        const prev = state.snap[key];
        const changes: string[] = [];
        if (prev) {
          if (prev.head !== snap.head) changes.push("head " + String(prev.head).slice(0, 8) + " -> " + head.slice(0, 8));
          if (prev.state !== snap.state || prev.merged !== snap.merged) changes.push("state " + prev.state + " -> " + snap.state + (snap.merged ? " (merged)" : ""));
          if (prev.mergeable_state !== snap.mergeable_state) changes.push("mergeable_state " + prev.mergeable_state + " -> " + snap.mergeable_state);
          if (prev.behind !== snap.behind) changes.push("behind base " + prev.behind + " -> " + snap.behind);
          if (prev.baseTip !== snap.baseTip) changes.push("base " + snap.base + " moved " + String(prev.baseTip).slice(0, 8) + " -> " + String(snap.baseTip).slice(0, 8));
          if (JSON.stringify(prev.failed) !== JSON.stringify(snap.failed)) changes.push("failing checks [" + prev.failed + "] -> [" + snap.failed + "]");
          if (prev.checksDone !== snap.checksDone) changes.push("checks completed: " + prev.checksDone + " -> " + snap.checksDone);
        } else if (!loaded.fresh) changes.push("first snapshot of this PR");
        if (changes.length) {
          const id = "pr:" + key + ":" + sha(JSON.stringify(snap));
          put({ id, kind: "pr-progress", thread: key, url: p.html_url, createdAt: startedAt, hash: sha(JSON.stringify(snap)), excerpt: changes.join("; "), changes, snapshot: snap });
        }
        if ((behind ?? 0) > 0 || ["behind", "dirty"].includes(snap.mergeable_state)) {
          const id = "prdrift:" + key + ":" + head.slice(0, 12) + ":" + String(baseTip).slice(0, 12) + ":" + snap.mergeable_state;
          put({ id, kind: "pr-drift", thread: key, url: p.html_url, createdAt: startedAt, hash: sha(id), excerpt: "behind=" + behind + " mergeable_state=" + snap.mergeable_state });
        }
        state.snap[key] = snap;
      } catch (e: any) {
        incomplete.push(key + " pull request: " + String(e?.message ?? e).slice(0, 160));
      }
    }
    if (tr.state === "closed" && !tr.closedAt) tr.closedAt = startedAt;
    if (tr.state === "closed" && tr.closedAt && started - Date.parse(tr.closedAt) > CLOSED_KEEP_MS) tr.done = true;
    if (tr.state === "open") tr.closedAt = null;
  }

  try {
    const [owner, name] = repo.split("/");
    const listed: any[] = [];
    let after: string | null = null;
    for (;;) {
      const lst = await ghJson<any>("/graphql", { method: "POST", body: { query: "query($owner:String!,$name:String!,$after:String){ repository(owner:$owner,name:$name){ discussions(first:30, after:$after, orderBy:{field:UPDATED_AT,direction:DESC}){ pageInfo{ hasNextPage endCursor } nodes{ number title updatedAt } } } }", variables: { owner, name, after } } });
      if (lst.errors?.length && !lst.data) throw new Error(lst.errors.map((e: any) => e.message).join("; "));
      const conn = lst.data.repository.discussions;
      listed.push(...conn.nodes);
      if (!conn.pageInfo?.hasNextPage) break;
      after = conn.pageInfo.endCursor;
    }
    for (const d0 of listed) {
      const isHive = String(d0.title).trim() === "hive:" + hive;
      const dk = "disc:" + d0.number;
      if (!isHive && state.snap[dk] === d0.updatedAt) continue;
      const d = await readDiscussion(owner, name, d0.number);
      if (!d) { incomplete.push("discussion #" + d0.number + " unreadable"); continue; }
      const consider = (c: any, parent: boolean) => {
        const hop = readHop(c.body);
        const names = String(c.body ?? "").includes(slug);
        if (!isHive && !names) return;
        put({ id: "dc:" + c.databaseId, kind: parent ? "discussion-reply" : "discussion-comment", thread: repo + "#" + d.number, discussion: d.title, url: c.url, author: c.author?.login, createdAt: c.createdAt, updatedAt: c.updatedAt, editedAt: c.lastEditedAt, hop, mine: hop?.from === slug, hash: sha(c.body), excerpt: excerpt(c.body) });
      };
      for (const c of d.comments.nodes) { consider(c, false); for (const rr of c.replies.nodes) consider(rr, true); }
      state.snap[dk] = d0.updatedAt;
    }
  } catch (e: any) {
    incomplete.push("discussions: " + String(e?.message ?? e).slice(0, 160));
  }

  for (const [id, it] of Object.entries(current)) {
    const s = state.seen[id];
    const hop = it.hop as Hop | null;
    const base: any = { ...it, addressedToMe: !!(hop && hop.to && hop.to.includes(slug)) };
    delete base.hash;
    if (!s) {
      items.push({ ...base, change: "new", ...(loaded.fresh ? { reconcile: true } : {}) });
      state.seen[id] = { h: it.hash, t: startedAt };
    } else if (s.h !== it.hash) {
      items.push({ ...base, change: "edited" });
      state.seen[id] = { h: it.hash, t: startedAt };
    }
  }

  const uniq = new Map<string, any>();
  for (const it of items) if (!uniq.has(it.id + "|" + (it.change ?? ""))) uniq.set(it.id + "|" + (it.change ?? ""), it);
  const out = [...uniq.values()];
  const complete = incomplete.length === 0;
  if (!opts.dryRun) {
    state.pending = out.map((i) => ({ ...i }));
    state.runs += 1;
    saveState(statePath, state);
  }
  const result = {
    ok: complete,
    checkedAt: startedAt,
    slug,
    reconcile,
    new: out,
    alerts,
    incomplete,
    obligations,
    threads,
    lastSuccessAt: complete ? startedAt : prevSuccess,
    state: statePath,
  };

  if (!opts.dryRun && complete) {
    // An incomplete run keeps its items pending, so the next complete run reports them again
    // instead of losing them with the failed reads.
    state.pending = null;
    state.lastSuccessAt = startedAt;
    if (reconcile) state.lastReconcileAt = startedAt;
    saveState(statePath, state);
  }
  return { code: complete ? CHECK_EXIT.OK : CHECK_EXIT.INCOMPLETE, result };
}
