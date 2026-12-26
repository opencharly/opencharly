/**
 * watch.ts — the ONE GitHub watcher engine (opencharly/opencharly#1140).
 *
 * Every harness watches through this module: OpenCode and pi in-process, and Claude Code,
 * Codex and DeepSeek Harness through `scripts/gh/cli.ts watch`. It replaced
 * `marketplace/scripts/{gh_watch,pr_watch_many,pr_state_watch}.sh` and the OpenCode-only
 * engine, which disagreed with each other about what a verdict is.
 *
 * THE PURPOSE: wake the agent the moment GitHub carries ANY new information it must act on
 * about an item it depends on — never sit silent while a PR cannot land. So the DEFAULT event
 * set is EVERY event, and `--events` exists only to narrow a watch deliberately.
 *
 * THE CONTRACT
 *   * Items: `owner/repo#num`, `owner/repo/pull|issues/num`, or a GitHub URL; PRs and issues.
 *   * Events, evaluated per item in this order (the first match wins; every wake line also
 *     carries the item's full current state, so a second change is never hidden):
 *       merged   STATE  the PR is merged; fires from the arm baseline too
 *       closed   STATE  the item is closed without merging: a PR's successor is to be found, an
 *                       issue's close is read (its state reason and closing comment)
 *       verdict  DELTA  (below)
 *       merge    DELTA  the PR's merge state changed in a way that needs its author: it became
 *                       BEHIND (a strict required check holds it), DIRTY (it conflicts with its
 *                       base, so no validator can run), or its auto-merge arm appeared/vanished
 *       landing  DELTA  the PR CROSSED into: the head carries a PASS, open, not BEHIND/DIRTY, and still
 *                       not merged `landMin` minutes after the verdict completed: it is
 *                       not armed, or armed and silent (opencharly/.github#309)
 *       checks   DELTA  a check run on the head OTHER than the verdict check completed with a
 *                       failing conclusion it did not carry before
 *       ask      DELTA  a HOP `ASK` To: this agent that it has not answered (HOP.md rule 10)
 *       release  DELTA  a HOP `RELEASE` To: this agent, still reserving the issue (HOP.md
 *                       section 7): CLAIM or ANSWER within Time
 *       claimable DELTA this agent's unanswered `ASK takeover <utc>` to an issue's owner
 *                       reached its stated time, so a section-8 CLAIM is now valid
 *       reserved-lapsed DELTA this agent's `RELEASE` To: an agent passed Time unanswered
 *       comment  DELTA  a new comment or review on the PR — or a new comment on an issue the
 *                       PR closes — that THIS session did not post (its HOP header names another
 *                       session, or none); the wake line names where, the verb, who, and its
 *                       first line
 *       verdict  DELTA  the validator's verdict on the PR HEAD is new and FINAL: the newest
 *                       `<check>` check run (default `validate / validate`) of the
 *                       `<workflow>` suite (default `charly/pr-validator`) is completed, and
 *                       it is a different check run than at arm, or it was not yet completed
 *                       at arm. A REST re-run is a NEW check run (a new id), so a re-run's
 *                       verdict fires (the defect of opencharly/marketplace#628). A run that
 *                       is merely queued or in progress never fires.
 *   * A verdict carries its CLASS: PASS (the check run succeeded), INCONCLUSIVE (it failed
 *     and the validator's message for this head is an `RCA`, the gate's notice that no
 *     verdict was produced), BLOCK (it failed and that message is a `BLOCK`), or UNJUDGED (it
 *     failed and posted no verdict for this head: the keeper's approval is awaited, or a job
 *     before the model failed). The validator's messages
 *     are HOP messages `From: pr-validator`, trusted only from the gate's account (HOP.md
 *     section 11).
 *   * The ARM report is the first emission per item: its full state. A PR that ALREADY needs
 *     its author at arm — a BLOCK, INCONCLUSIVE or UNJUDGED verdict, a BEHIND or DIRTY merge state, or a
 *     failing check on the head — wakes at arm with that report, so nothing that happened
 *     before the watch armed is missed; an item already closed without a merge wakes there too.
 *     A re-arm after acting passes `armWake: false`, and a closed item stays watched.
 *   * One batched GraphQL request per poll for all items; the poll FLOOR is 300 s and a
 *     shorter interval is REFUSED (`ALLOW_FAST_POLL=1` exists for tests only).
 */
import { duesOn, firstBodyLine, parseMessage, parseTrailerBlock, REPLY_MINUTES, VALIDATOR, type Due, type Message, type Post } from "./hop.ts";
import { ghGraphql, RateLimitedError, RATE_FLOOR, BACKOFF_FACTOR, MAX_BACKOFF_S, rateLimitMessage, type RateInfo } from "./github.ts";

/** The poll-interval FLOOR, seconds. */
export const POLL_FLOOR = 300;

/** Default poll cadence, seconds (the floor). */
export const DEFAULT_INTERVAL_S = POLL_FLOOR;

/**
 * Default landing bound, minutes: how long a PASSed, mergeable PR may stay unmerged before the
 * owner is woken. The org's measured PASS→merge bound is 7m41s (opencharly/.github#309).
 */
export const DEFAULT_LAND_MIN = 10;

/** The validator workflow, and the check run inside it that carries the verdict. */
export const DEFAULT_WORKFLOW = "charly/pr-validator";
export const DEFAULT_CHECK = "validate / validate";

/** Every event name the engine knows. */
export const EVENT_NAMES = [
  "merged",
  "closed",
  "merge",
  "landing",
  "checks",
  "verdict",
  "ask",
  "release",
  "claimable",
  "reserved-lapsed",
  "comment",
] as const;

/** The default event set: EVERY event — a watch wakes on any new information about its items. */
export const DEFAULT_EVENTS = EVENT_NAMES.join(",");
export type WatchEventName = (typeof EVENT_NAMES)[number];

/** A usage error: a bad item, event, interval or flag. The CLI exits 5. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

/** One normalised watch target. */
export interface Item {
  owner: string;
  repo: string;
  num: number;
  /** Canonical `owner/repo#num` — the wake-line item and the seed-map key. */
  key: string;
  /** Derived, not named: a merged pull request watched only for an answer. */
  settled?: boolean;
  /**
   * Whether the item is a pull request; absent while nobody has read it. The poll asks an item of
   * unknown kind for both shapes, and a pull request's shape is what a poll costs (`itemQuery`).
   */
  isPr?: boolean;
}

/** Parse an item in any accepted form, or return `null` for anything malformed. */
export function parseItem(raw: unknown): Item | null {
  let s = String(raw ?? "").trim();
  s = s.replace(/^https?:\/\/github\.com\//i, "");
  s = s.replace(/^github\.com\//i, "");
  s = s.split("?")[0].replace(/\/+$/, "");
  let m = /^([^/\s#]+)\/([^/\s#]+)#([0-9]+)$/.exec(s);
  if (!m) m = /^([^/\s]+)\/([^/\s]+)\/(?:pull|issues)\/([0-9]+)(?:#.*)?$/.exec(s);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2];
  const num = Number(m[3]);
  if (!owner || !repo || !Number.isInteger(num) || num <= 0) return null;
  return { owner, repo, num, key: `${owner}/${repo}#${num}` };
}

/** Parse a comma-separated event list; an unknown name is a usage error. */
export function parseEvents(list: string | undefined, dflt: string = DEFAULT_EVENTS): Set<WatchEventName> {
  const out = new Set<WatchEventName>();
  for (const raw of String(list ?? dflt).split(",")) {
    const name = raw.trim().toLowerCase();
    if (!name) continue;
    if (!(EVENT_NAMES as readonly string[]).includes(name)) {
      throw new UsageError(`unknown event '${name}' — one of: ${EVENT_NAMES.join(", ")}`);
    }
    out.add(name as WatchEventName);
  }
  if (out.size === 0) throw new UsageError(`no events — one or more of: ${EVENT_NAMES.join(", ")}`);
  return out;
}

/**
 * Validate a poll interval: an integer ≥ 1, and ≥ `POLL_FLOOR` unless `ALLOW_FAST_POLL=1`.
 * A sub-floor interval is REFUSED, never clamped: a caller that asked for 60 s and got
 * 300 s silently would misjudge every wait.
 */
export function checkInterval(sec: unknown, env: Record<string, string | undefined> = process.env): number {
  const n = typeof sec === "number" ? sec : Number(sec);
  if (!Number.isInteger(n) || n < 1) throw new UsageError(`interval must be an integer >= 1, got '${sec}'`);
  if (n < POLL_FLOOR && env.ALLOW_FAST_POLL !== "1") {
    throw new UsageError(`interval ${n}s is below the ${POLL_FLOOR}s poll floor (ALLOW_FAST_POLL=1 is for tests only)`);
  }
  return n;
}

// --- one observation ----------------------------------------------------------------

/** The validator verdict class on a PR head. */
export type VerdictClass = "PASS" | "BLOCK" | "INCONCLUSIVE" | "UNJUDGED" | "PENDING" | "NONE";

/** One comment or review an observation saw. */
export interface CommentSeen {
  id: string;
  /** `#<num>` for the item itself, `owner/repo#<num>` for an issue the PR closes. */
  where: string;
  login: string;
  /** When it was posted (Unix seconds). */
  at: number;
  /** The comment as a HOP message, or null when it is not one (HOP ignores it). */
  msg: Message | null;
  /** The harness session its HOP header names ("" when it names none). */
  session: string;
  /** The first line of the message's body (the first line, for any other comment). */
  first: string;
  /** The commit a verdict names: its `Head:` field. */
  head: string;
}

/** The observed state of one item at one poll. */
export interface Snap {
  isPr: boolean;
  state: string;
  merged: boolean;
  /**
   * GitHub's mergeability of an open PR against its base: "mergeable", "conflicting" or
   * "unknown" (not yet computed); "" for an issue. A CONFLICTING PR gets no test merge, so
   * no `pull_request` workflow — the validator included — ever runs on it.
   */
  mergeable: string;
  /** GitHub's merge state of an open PR, lower-case ("behind", "dirty", "clean", "blocked", …; "" for an issue). */
  mergeState: string;
  /** Whether native auto-merge is armed on the PR. */
  autoMerge: boolean;
  /**
   * The PR's merge-queue entry state, lower-case ("queued", "awaiting_checks", "locked",
   * "mergeable"), or "" when the PR has no entry (or the repository carries no queue). A
   * non-empty state means the QUEUE is working: the PR is not stalled and the author has
   * nothing to re-trigger.
   */
  queueState: string;
  /** The entry's position in the queue (0 when there is no entry). */
  queuePosition: number;
  /**
   * Whether the repository carries a merge queue (its `mergeQueue` is set). A queue-enabled
   * repository lands by ENQUEUE: the queue merges against the current base, so a BEHIND head is
   * not the author's act there.
   */
  queueEnabled: boolean;
  /** The queue's merge method (upper-case, "" when the repository has no queue). */
  queueMethod: string;
  /**
   * Every comment and review seen on the PR, and every comment on an issue it closes: the
   * comment id, where it was posted, its author, when, and its HOP message.
   */
  commentLog: CommentSeen[];
  /** The description of each thread in `commentLog`, by its `where`. */
  descriptions: Record<string, string>;
  updatedEpoch: number;
  /** When this observation was taken (Unix seconds): a transition is judged at each side's own time. */
  observedEpoch: number;
  headOid: string;
  /** The newest verdict check run on the head: id, status, conclusion (lower-case). */
  checkRunId: string;
  checkStatus: string;
  checkConclusion: string;
  /** When the verdict check run completed (Unix seconds; 0 while not completed). */
  checkCompletedEpoch: number;
  /** Check runs on the head, other than the verdict check, that completed failing: `name:conclusion`. */
  failingChecks: string[];
  /** The verdict suite's own status — a queued re-run shows here before its check run. */
  suiteStatus: string;
  /** The class the validator's comment for THIS head carries ("" when none). */
  reviewClass: string;
  /** Why a closed ISSUE was closed, lower-case ("completed", "not_planned", "duplicate"; "" otherwise). */
  stateReason: string;
}

const nowEpoch = () => Math.floor(Date.now() / 1000);
const toEpoch = (iso: unknown): number => {
  const ms = Date.parse(String(iso ?? ""));
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
};
const lower = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** The first non-blank (trimmed) line of a body, or "". */
export function firstNonBlankLine(body: unknown): string {
  for (const raw of String(body ?? "").split("\n")) {
    const line = raw.trim();
    if (line) return line;
  }
  return "";
}

/**
 * The class a validator message carries: `PASS` or `BLOCK` for a verdict, `INCONCLUSIVE` for
 * the gate's `RCA` notice that no verdict was produced; "" for anything else. Only a HOP message
 * from `pr-validator`, posted by the gate's account, counts (HOP.md section 11).
 */
export function reviewClassOf(c: CommentSeen): string {
  if (!c.login.startsWith(VALIDATOR_AUTHOR)) return "";
  if (!c.msg || c.msg.from !== VALIDATOR) return "";
  if (c.msg.verb === "PASS" || c.msg.verb === "BLOCK") return c.msg.verb;
  return c.msg.verb === "RCA" ? "INCONCLUSIVE" : "";
}

/**
 * A later BLOCK SUPERSEDES an earlier PASS (HOP.md rule 13): the latest verdict governs, and the
 * earlier arm cannot land the head because the required check is red. Read in arrival order.
 */
export function passSuperseded(s: Snap): boolean {
  const classes = s.commentLog.map(reviewClassOf).filter((v) => v === "PASS" || v === "BLOCK");
  if (classes.length < 2) return false;
  return classes[classes.length - 1] === "BLOCK" && classes.slice(0, -1).includes("PASS");
}

/** What a superseded PASS means for the author — carried wherever the verdict is rendered. */
export const SUPERSEDED_PASS_NOTE =
  "an earlier PASS is SUPERSEDED by this BLOCK — the later verdict governs: fix or rebut in a new commit, never re-run for the old PASS";

/** Check-run conclusions that never need the author. */
const PASSING_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

/** A comment as an observation records it: where, who, when, and its HOP message. */
export function seenComment(where: string, c: any): CommentSeen {
  const body = String(c?.body ?? "");
  const msg = parseMessage(body, { as: "comment" });
  return {
    id: String(c?.databaseId ?? ""),
    where,
    login: String(c?.author?.login ?? ""),
    at: toEpoch(c?.createdAt),
    msg,
    session: msg?.session ?? "",
    first: msg ? firstBodyLine(msg) : firstNonBlankLine(body),
    head: msg?.head ?? "",
  };
}

/** The author whose comments carry the validator's verdict. */
export const VALIDATOR_AUTHOR = "github-actions";

/**
 * The verdict class of a snapshot: FINAL only when the newest check run on the head has
 * completed and its suite is not re-running.
 */
export function classify(s: Snap): VerdictClass {
  if (!s.isPr) return "NONE";
  if (!s.checkRunId && !s.suiteStatus) return "NONE";
  if (s.suiteStatus && s.suiteStatus !== "completed") return "PENDING";
  if (s.checkStatus !== "completed") return "PENDING";
  if (s.checkConclusion === "success") return "PASS";
  if (s.reviewClass === "INCONCLUSIVE" || s.reviewClass === "BLOCK") return s.reviewClass;
  return "UNJUDGED";
}

export function emptySnap(): Snap {
  return {
    isPr: false,
    state: "unknown",
    merged: false,
    mergeable: "",
    mergeState: "",
    autoMerge: false,
    queueState: "",
    queuePosition: 0,
    queueEnabled: false,
    queueMethod: "",
    commentLog: [],
    descriptions: {},
    updatedEpoch: nowEpoch(),
    observedEpoch: nowEpoch(),
    headOid: "",
    checkRunId: "",
    checkStatus: "",
    checkConclusion: "",
    checkCompletedEpoch: 0,
    failingChecks: [],
    suiteStatus: "",
    reviewClass: "",
    stateReason: "",
  };
}

export interface ObserveOptions {
  workflow: string;
  check: string;
  signal?: AbortSignal;
}

/**
 * The most items one GraphQL query carries. GitHub answers a query it cannot resolve within
 * its ~10 s limit with a bare HTTP 502, and each item of this query shape adds its comments,
 * reviews and check suites to the work; ten items keep a query well inside the limit.
 */
export const SNAPSHOT_CHUNK = 10;

/**
 * Observe EVERY item, in GraphQL queries of at most SNAPSHOT_CHUNK items each (one alias
 * per item), run in turn. Partial data with field errors (an issue number queried as a pull
 * request) is tolerated. The rate returned is the last query's, the lowest remaining.
 */
export async function batchSnapshot(
  items: Item[],
  opts: ObserveOptions,
): Promise<{ snaps: Map<string, Snap>; rate: RateInfo }> {
  const data: Record<string, any> = {};
  // No query runs for an empty item list, so the quota is unknown, not stale.
  let rate: RateInfo = { remaining: null, resetAt: 0 };
  for (let start = 0; start < items.length; start += SNAPSHOT_CHUNK) {
    const part = await snapshotQuery(items, start, Math.min(start + SNAPSHOT_CHUNK, items.length), opts);
    Object.assign(data, part.data ?? {});
    rate = part.rate;
  }
  return { snaps: snapshotsFrom(items, data, opts), rate };
}

const PR_FIELDS = `
          state merged mergeable mergeStateStatus autoMergeRequest { enabledAt } updatedAt headRefOid
          mergeQueueEntry { state position }
          body
          comments(last: 30) { nodes { databaseId author { login } body createdAt } }
          reviews(last: 10) { nodes { databaseId author { login } body createdAt } }
          closingIssuesReferences(first: 10) { nodes { number repository { nameWithOwner } body
            comments(last: 30) { nodes { databaseId author { login } body createdAt } } } }
          commits(last: 1) { nodes { commit { oid
            checkSuites(last: 20) { nodes { status workflowRun { workflow { name } }
              allRuns: checkRuns(first: 50) { nodes { name status conclusion } }
              checkRuns(first: 20, filterBy: { checkName: $check }) { nodes { databaseId status conclusion startedAt completedAt } } } } } } }`;

/**
 * The query of one item, in the shape of its kind. GitHub prices a query by the connections it
 * could open, whatever it finds: ten items in the pull request shape cost six points and ten in
 * the issue shape cost one, and every session of an account spends from one hourly budget.
 */
export function itemQuery(it: Item, i: number): string {
  const pr = it.isPr === false ? "" : `pullRequest(number: $n${i}) { ${PR_FIELDS} }
        mergeQueue { configuration { mergeMethod } }`;
  const issue = it.isPr === true ? "" : `issue(number: $n${i}) { state stateReason updatedAt body comments(last: 30) { nodes { databaseId author { login } body createdAt } } }`;
  return `i${i}: repository(owner: $o${i}, name: $r${i}) { ${pr} ${issue} }`;
}

/** `items` with the kind each snapshot shows; an item GitHub did not return keeps what it had. */
export function withKinds(items: Item[], snaps: Map<string, Snap>): Item[] {
  return items.map((it) => {
    const s = snaps.get(it.key);
    return s && s.state !== emptySnap().state ? { ...it, isPr: s.isPr } : it;
  });
}

/** One GraphQL query over items[start, end); each alias keeps its index in `items`. */
async function snapshotQuery(
  items: Item[],
  start: number,
  end: number,
  opts: ObserveOptions,
): Promise<{ data: any; rate: RateInfo }> {
  const fields: string[] = [];
  const vars: Record<string, unknown> = {};
  items.slice(start, end).forEach((it, k) => {
    const i = start + k;
    vars[`o${i}`] = it.owner;
    vars[`r${i}`] = it.repo;
    vars[`n${i}`] = it.num;
    if (it.isPr !== false) vars.check = opts.check;
    fields.push(itemQuery(it, i));
  });
  const decl = Object.keys(vars)
    .map((k) => `$${k}: ${k.startsWith("n") ? "Int" : "String"}!`)
    .join(", ");
  return ghGraphql(`query(${decl}) { ${fields.join("\n")} }`, vars, { signal: opts.signal });
}

/** The snapshots of `items` from the merged query data (alias `i<index>` per item). */
export function snapshotsFrom(items: Item[], data: Record<string, any>, opts: ObserveOptions): Map<string, Snap> {
  const snaps = new Map<string, Snap>();
  items.forEach((it, i) => {
    const node = data?.[`i${i}`] ?? {};
    const pr = node.pullRequest;
    const issue = node.issue;
    const s = emptySnap();
    if (pr) {
      s.isPr = true;
      s.state = lower(pr.state) || "unknown";
      s.merged = pr.merged === true;
      s.mergeable = lower(pr.mergeable);
      s.mergeState = lower(pr.mergeStateStatus);
      s.autoMerge = !!pr.autoMergeRequest;
      s.queueState = lower(pr.mergeQueueEntry?.state) || "";
      s.queuePosition = Number(pr.mergeQueueEntry?.position) || 0;
      s.queueEnabled = !!node.mergeQueue;
      s.queueMethod = String(node.mergeQueue?.configuration?.mergeMethod ?? "").trim().toUpperCase();
      s.updatedEpoch = toEpoch(pr.updatedAt) || s.updatedEpoch;
      s.descriptions[`#${it.num}`] = String(pr.body ?? "");
      for (const c of pr.comments?.nodes ?? []) s.commentLog.push(seenComment(`#${it.num}`, c));
      for (const r of pr.reviews?.nodes ?? []) if (String(r?.body ?? "").trim()) s.commentLog.push(seenComment(`#${it.num} review`, r));
      for (const iss of pr.closingIssuesReferences?.nodes ?? []) {
        const where = `${iss?.repository?.nameWithOwner ?? "?"}#${iss?.number ?? "?"}`;
        s.descriptions[where] = String(iss?.body ?? "");
        for (const c of iss?.comments?.nodes ?? []) s.commentLog.push(seenComment(where, c));
      }
      s.headOid = String(pr.headRefOid ?? "");
      // The validator's message for THIS head: the newest one naming it in its Head: field.
      for (const c of [...s.commentLog].reverse()) {
        const cls = reviewClassOf(c);
        if (!cls || (s.headOid && c.head !== s.headOid)) continue;
        s.reviewClass = cls;
        break;
      }
      // The newest verdict check run of the validator workflow's suites on the head commit.
      const commit = pr.commits?.nodes?.[0]?.commit;
      let newest: any = null;
      let newestStarted = -1;
      for (const suite of commit?.checkSuites?.nodes ?? []) {
        const isVerdictSuite = suite?.workflowRun?.workflow?.name === opts.workflow;
        for (const r of suite?.allRuns?.nodes ?? []) {
          if (isVerdictSuite && r?.name === opts.check) continue;
          const c = lower(r?.conclusion);
          if (lower(r?.status) === "completed" && c && !PASSING_CONCLUSIONS.has(c)) s.failingChecks.push(`${r?.name}:${c}`);
        }
        if (!isVerdictSuite) continue;
        const status = lower(suite?.status);
        if (status && status !== "completed") s.suiteStatus = status;
        else if (!s.suiteStatus) s.suiteStatus = status;
        for (const run of suite?.checkRuns?.nodes ?? []) {
          const started = toEpoch(run?.startedAt);
          if (started >= newestStarted) {
            newest = run;
            newestStarted = started;
          }
        }
      }
      if (newest) {
        s.checkRunId = String(newest.databaseId ?? "");
        s.checkStatus = lower(newest.status);
        s.checkConclusion = lower(newest.conclusion);
        s.checkCompletedEpoch = toEpoch(newest.completedAt);
      }
    } else if (issue) {
      s.state = lower(issue.state) || "unknown";
      s.stateReason = lower(issue.stateReason);
      s.updatedEpoch = toEpoch(issue.updatedAt) || s.updatedEpoch;
      s.descriptions[`#${it.num}`] = String(issue.body ?? "");
      for (const c of issue.comments?.nodes ?? []) s.commentLog.push(seenComment(`#${it.num}`, c));
    }
    snaps.set(it.key, s);
  });
  return snaps;
}

// --- deciding ----------------------------------------------------------------------

export interface EventOptions {
  /** Unix seconds of this poll. */
  nowEpoch: number;
  /** Landing bound, minutes (see `landing`). */
  landMin: number;
  /** This session's harness session id: a message whose `Session:` names it never wakes it. */
  selfSession: string;
  /** This agent's slug: the HOP timers are computed for it ("" = none known, no timers). */
  me: string;
  /** Time, in minutes (HOP.md section 1; charly's profile). */
  tMin: number;
  /** The item is a merged pull request watched only for an answer: its merge is not an event. */
  settled?: boolean;
}

/** Whether `me` authors the pull request a snapshot observes: its description's trailer block names it (HOP.md section 9). */
export function authoredBy(s: Snap, me: string): boolean {
  if (!s.isPr) return false;
  const own = Object.entries(s.descriptions).find(([where]) => /^#\d+$/.test(where));
  return !!own && parseTrailerBlock(own[1])?.From === me;
}

/** The HOP dues of `me` on every thread a snapshot carries (HOP.md rules 10, 13; sections 7, 8). */
export function duesOf(s: Snap, me: string, nowEpoch: number, tMin: number): Due[] {
  if (!me) return [];
  const byWhere = new Map<string, Post[]>();
  for (const c of s.commentLog) {
    if (c.where.endsWith(" review")) continue;
    const list = byWhere.get(c.where) ?? [];
    list.push({ id: c.id, at: c.at, login: c.login, msg: c.msg });
    byWhere.set(c.where, list);
  }
  const out: Due[] = [];
  for (const [where, posts] of byWhere) {
    posts.sort((a, b) => a.at - b.at);
    out.push(...duesOn(where, s.descriptions[where] ?? "", posts, me, nowEpoch, tMin));
  }
  return out;
}

const dueKey = (d: Due) => `${d.kind}|${d.key}|${d.post.id}`;

/**
 * The HOP timer that fires between `seed` and `cur`: an `ask` or `release` that is new, or a
 * `claimable` or `reserved-lapsed` whose moment passed since the seed was observed.
 */
export function hopTimer(seed: Snap, cur: Snap, events: Set<string>, opts: EventOptions): Due | null {
  const before = new Set(duesOf(seed, opts.me, seed.observedEpoch, opts.tMin).filter((d) => d.at <= seed.observedEpoch || d.kind === "ask" || d.kind === "release").map(dueKey));
  for (const d of duesOf(cur, opts.me, opts.nowEpoch, opts.tMin)) {
    if (!events.has(d.kind) || before.has(dueKey(d))) continue;
    if (d.kind === "ask" || d.kind === "release") return d;
    if (d.at <= opts.nowEpoch) return d;
  }
  return null;
}

/** The merge states that hold a PR until its author acts. */
const AUTHOR_MERGE_STATES = new Set(["behind", "dirty"]);

/** Why a PASSed, open PR is not landing ("not-armed" / "armed-<state>"), or "" while it may still land. */
export function landingState(cur: Snap, opts: { nowEpoch: number; landMin: number }): string {
  if (!cur.isPr || cur.merged || cur.state !== "open" || classify(cur) !== "PASS") return "";
  // A QUEUE ENTRY IS PROGRESS, NOT A STALL: while the PR sits in a merge queue the queue is
  // running the required checks on its own head, and GitHub removes the entry itself when they
  // fail — so a queued PR is never "armed and silent", and the non-queue remedy (an empty
  // re-trigger commit) would move the head and REMOVE the entry being awaited.
  if (cur.queueState) return "";
  if (AUTHOR_MERGE_STATES.has(cur.mergeState) || !cur.checkCompletedEpoch) return "";
  // GitHub reports UNKNOWN while it is still computing mergeability: that is no evidence that a
  // mergeable PR is not merging (measured: a BEHIND PR read `merge=unknown` and woke LANDING with
  // the wrong remedy), so a state it has not computed never fires.
  if (!cur.mergeState || cur.mergeState === "unknown") return "";
  if (opts.nowEpoch - cur.checkCompletedEpoch < opts.landMin * 60) return "";
  return cur.autoMerge ? `armed-${cur.mergeState || "unknown"}` : "not-armed";
}

/** The merge-state change between `seed` and `cur` that needs the author, or "". */
export function mergeChange(seed: Snap, cur: Snap): string {
  if (!cur.isPr || cur.merged || cur.state !== "open") return "";
  // A DISARMED REQUEST IS ALWAYS THE AUTHOR'S: the check runs FIRST, because a disarmed request
  // on a queue-enabled repository is exactly the state that needs a look (the queue will not
  // merge an unarmed entry) — suppressing a BEHIND wake must never swallow it.
  if (seed.autoMerge && !cur.autoMerge) return "auto-merge-disarmed";
  // A BEHIND HEAD ON A QUEUE-ENABLED REPOSITORY IS NOT THE AUTHOR'S ACT: the queue merges the
  // entry against the current base and re-runs the checks on its own head, so the catch-up
  // (which would move the head) is exactly what a queue entry must not get. A conflict still
  // needs the author.
  if (cur.mergeState === "behind" && cur.queueEnabled) return "";
  if (AUTHOR_MERGE_STATES.has(cur.mergeState) && cur.mergeState !== seed.mergeState) return cur.mergeState;
  return "";
}

/** Failing checks on `cur` that `seed` did not carry. */
export function newFailingChecks(seed: Snap, cur: Snap): string[] {
  return cur.failingChecks.filter((f) => !seed.failingChecks.includes(f));
}

/** Comments and reviews on `cur` that `seed` did not carry and this session did not post. */
export function newComments(seed: Snap, cur: Snap, selfSession: string): CommentSeen[] {
  const known = new Set(seed.commentLog.map((c) => `${c.where}|${c.id}`));
  return cur.commentLog.filter((c) => !known.has(`${c.where}|${c.id}`) && !(selfSession && c.session === selfSession));
}

/** Whether the verdict between `seed` and `cur` is new and final (see THE CONTRACT). */
export function verdictIsNew(seed: Snap, cur: Snap): boolean {
  const cls = classify(cur);
  if (cls === "PENDING" || cls === "NONE") return false;
  if (cur.checkRunId !== seed.checkRunId) return true;
  return classify(seed) === "PENDING" || cur.checkConclusion !== seed.checkConclusion;
}

/** The first event `cur` fires against `seed`, or `null`. */
export function watchEvent(
  seed: Snap,
  cur: Snap,
  events: Set<string>,
  opts: EventOptions,
): WatchEventName | null {
  if (events.has("merged") && cur.merged && !opts.settled) return "merged";
  // CLOSED is the act of closing: the owned set keeps a closed issue while an answer is owed or
  // awaited on it, so a thread already closed at the seed stays watched for that answer.
  if (events.has("closed") && seed.state !== "closed" && cur.state === "closed" && !cur.merged) return "closed";
  if (events.has("verdict") && verdictIsNew(seed, cur)) return "verdict";
  if (events.has("merge") && mergeChange(seed, cur)) return "merge";
  if (events.has("checks") && newFailingChecks(seed, cur).length > 0) return "checks";
  const timer = hopTimer(seed, cur, events, opts);
  if (timer) return timer.kind as WatchEventName;
  if (events.has("comment") && newComments(seed, cur, opts.selfSession).length > 0) return "comment";
  // `landing` fires on the TRANSITION into the state, judged at each observation's own
  // time: an item already there when the watch armed is reported ONCE by the ARM wake (`armNotable`),
  // never again on a re-arm — an alarm the watcher cannot clear must not re-fire forever (an own
  // quiet issue woke every re-arm at once, opencharly/marketplace#624's first live run).
  if (
    events.has("landing") &&
    landingState(cur, opts) &&
    !landingState(seed, { nowEpoch: seed.observedEpoch, landMin: opts.landMin })
  ) {
    return "landing";
  }
  return null;
}

/** The item's full current state, carried by every ARM, wake and STATUS line. */
export function stateSummary(cur: Snap): string {
  const state = cur.merged ? "merged" : cur.state || "unknown";
  if (!cur.isPr) return `state=${state}`;
  const parts = [`state=${state}`, `verdict=${classify(cur)}`];
  if (classify(cur) === "BLOCK" && passSuperseded(cur)) parts.push("superseded-pass=yes");
  if (!cur.merged && cur.state === "open") {
    parts.push(`merge=${cur.mergeState || "unknown"}`, `auto-merge=${cur.autoMerge ? "armed" : "off"}`);
    if (cur.queueState) parts.push(`queue=${cur.queueState}${cur.queuePosition ? `@${cur.queuePosition}` : ""}`);
    if (cur.queueEnabled) parts.push(`merge-queue=${cur.queueMethod || "on"}`);
    if (cur.failingChecks.length) parts.push(`failing=${cur.failingChecks.join(",")}`);
  }
  return parts.join("  ");
}

/** What the author does about a merge state that holds the PR. */
const MERGE_REMEDY: Record<string, string> = {
  behind:
    "BEHIND its base — a strict required check holds the merge: merge the base locally (git merge origin/main), re-key the body to the merge head, push once",
  dirty:
    "DIRTY — conflicts with its base, so no validator can run: merge the base, resolve, re-key the body, push once",
  "auto-merge-disarmed": "auto-merge was DISARMED while the PR is open and unmerged — read the PR and its checks",
};

/**
 * What a close means to the reader, by item kind (opencharly/opencharly#1423). A PR closed
 * unmerged leaves its work unlanded, so its successor is to be found; an ISSUE's close is
 * normally its resolution, so the reader reads why (the state reason) and the closing comment
 * — which, for a not-planned or duplicate close, names where the work went. The ONE wording,
 * shared by every watcher surface (the OpenCode tracker included).
 */
export function closedDetail(isPr: boolean, stateReason: string): string {
  if (isPr) return "closed without merging — find its successor";
  return `issue closed as ${lower(stateReason) || "unspecified"} — read its closing comment for the resolution or where the work went`;
}

/** The wake line for a fired event: `<EVENT>  <item>  <detail>  <state>  <url>`. */
export function formatWake(
  it: Item,
  event: WatchEventName,
  seed: Snap,
  cur: Snap,
  opts: EventOptions & { check: string },
): string {
  const url = `https://github.com/${it.owner}/${it.repo}/${cur.isPr ? "pull" : "issues"}/${it.num}`;
  const tail = `  ${stateSummary(cur)}  ${url}`;
  switch (event) {
    case "merged":
      return `MERGED   ${it.key}  (unblocked)${tail}`;
    case "closed":
      return `CLOSED   ${it.key}  ${closedDetail(cur.isPr, cur.stateReason)}${tail}`;
    case "verdict":
      return `VERDICT  ${it.key}  ${classify(cur)}${classify(cur) === "BLOCK" && passSuperseded(cur) ? `  (${SUPERSEDED_PASS_NOTE})` : ""}  ${opts.check} ${cur.checkConclusion || cur.checkStatus} at ${cur.headOid.slice(0, 12)}${tail}`;
    case "merge":
      return `MERGE    ${it.key}  ${MERGE_REMEDY[mergeChange(seed, cur)] ?? mergeChange(seed, cur)}${tail}`;
    case "checks":
      return `CHECKS   ${it.key}  failing on ${cur.headOid.slice(0, 12)}: ${newFailingChecks(seed, cur).join(", ")} — read the run; a red check holds the merge${tail}`;
    case "ask":
    case "release":
    case "claimable":
    case "reserved-lapsed": {
      const d = hopTimer(seed, cur, new Set([event]), opts);
      const label = event === "reserved-lapsed" ? "LAPSED" : event.toUpperCase();
      return `${label.padEnd(8)} ${it.key}  ${d ? `${d.key}: ${d.what} (due ${new Date(d.at * 1000).toISOString()})` : ""}${tail}`;
    }
    case "comment":
      return `COMMENT  ${it.key}  ${newComments(seed, cur, opts.selfSession)
        .map(
          (c) =>
            `${c.where} ${c.msg ? `${c.msg.verb} from=${c.msg.from} to=${c.msg.to.join(",") || "-"}${c.msg.head ? ` head=${c.msg.head.slice(0, 12)}` : ""}` : `@${c.login}`}: ${c.first.slice(0, 100)}`,
        )
        .join(" | ")}${tail}`;
    case "landing": {
      const why = landingState(cur, opts);
      const detail =
        why === "not-armed"
          ? `PASS but auto-merge never armed after ${opts.landMin}m`
          : `PASS, auto-merge armed and ${why.slice("armed-".length)}, yet not merged after ${opts.landMin}m`;
      // TWO LANDING PATHS, TWO REMEDIES: the queue takes in what the gate's App arms, and the App
      // arms again when the passed run is run again. An empty re-trigger commit there would move the
      // head, and with it the queue entry, the verdict and the keeper's approval; only a repository
      // without the queue takes it.
      const act = cur.queueEnabled
        ? "re-run the passed run once (`gh api -X POST repos/<owner>/<repo>/actions/runs/<run-id>/rerun`): its arm job puts the head in the merge queue again"
        : "push one empty re-trigger commit with the body re-keyed (opencharly/.github#309)";
      return `LANDING  ${it.key}  ${detail} — ${act}${tail}`;
    }
  }
  return "";
}

/** The item's GitHub URL — one builder for every arm-report formatter. */
function itemUrl(it: Item, cur: Snap): string {
  return `https://github.com/${it.owner}/${it.repo}/${cur.isPr ? "pull" : "issues"}/${it.num}`;
}

/** The ARM report for one item: the baseline the watch armed on. */
export function armReport(it: Item, cur: Snap): string {
  return `ARM      ${it.key}  ${stateSummary(cur)}  ${itemUrl(it, cur)}`;
}

/**
 * The ARM-WAKE line: an item that already needs its session when the watch arms, which the watch
 * returns at once as its wake. Its verb differs from `ARM` so a reader never mistakes the wake
 * for the baseline.
 */
export function armWakeReport(it: Item, cur: Snap): string {
  return `WAKE     ${it.key}  ${stateSummary(cur)}  ${itemUrl(it, cur)}  (already needs you — the watch armed and returned it)`;
}

/**
 * An arm baseline that already needs its author: a BLOCK, INCONCLUSIVE or UNJUDGED verdict, a BEHIND or
 * DIRTY merge state, a failing check on the head, a PASS that is not landing, or a HOP due
 * already in force (an unanswered ASK or BLOCK, a RELEASE to answer, a claim now valid). It
 * wakes the FIRST arm once; a re-arm passes `armWake: false`.
 */
export function armNotable(
  snap: Snap,
  opts: { nowEpoch: number; landMin: number; me?: string; tMin?: number; events?: Set<string> },
): boolean {
  // A state reported at arm is the arm-time form of an EVENT, so it is reported only for an
  // event the watch selected: a watch narrowed to `merged` is not ended by a quiet item.
  const wants = (e: WatchEventName) => !opts.events || opts.events.has(e);
  const cls = classify(snap);
  if (snap.state === "closed" && !snap.merged && wants("closed")) return true;
  // A pull request's own state — its verdict, merge state, checks, landing — is its AUTHOR's
  // work: it needs this agent only when the agent authors it (or is unknown). HOP's dues need it
  // wherever it is addressed.
  const authors = !opts.me || authoredBy(snap, opts.me);
  if (authors && wants("verdict") && (cls === "BLOCK" || cls === "INCONCLUSIVE" || cls === "UNJUDGED")) return true;
  const dues = duesOf(snap, opts.me ?? "", opts.nowEpoch, opts.tMin ?? REPLY_MINUTES);
  if (dues.some((d) => (d.kind === "block" ? wants("verdict") : wants(d.kind as WatchEventName)) && (d.kind !== "claimable" && d.kind !== "reserved-lapsed" ? true : d.at <= opts.nowEpoch))) return true;
  if (!authors || !snap.isPr || snap.merged || snap.state !== "open") return false;
  return (
    (wants("merge") && AUTHOR_MERGE_STATES.has(snap.mergeState)) ||
    (wants("checks") && snap.failingChecks.length > 0) ||
    (wants("landing") && !!landingState(snap, opts))
  );
}

/** A fired event plus the seed/observation that produced it. */
export interface Fire {
  item: Item;
  event: WatchEventName;
  line: string;
  seed: Snap;
  snap: Snap;
}

/** One ARM report line and the snapshot behind it. */
export interface ArmReport {
  item: Item;
  line: string;
  snap: Snap;
}

export interface PollOptions extends ObserveOptions {
  events: Set<string>;
  landMin: number;
  selfSession: string;
  /** This agent's slug, for the HOP timers. */
  me: string;
  tMin: number;
}

/**
 * One batched poll over every item, returning the first fire and updating `seeds` in
 * place. An item with no seed adopts its observation as the baseline without firing.
 */
export async function pollOnce(
  items: Item[],
  seeds: Map<string, Snap>,
  opts: PollOptions,
): Promise<{ fire: Fire | null; rate: RateInfo }> {
  const now = nowEpoch();
  const { snaps, rate } = await batchSnapshot(items, opts);
  let fire: Fire | null = null;
  for (const it of items) {
    const cur = snaps.get(it.key) ?? emptySnap();
    const seed = seeds.get(it.key);
    const evOpts = { nowEpoch: now, landMin: opts.landMin, selfSession: opts.selfSession, me: opts.me, tMin: opts.tMin, settled: it.settled };
    const ev = seed ? watchEvent(seed, cur, opts.events, evOpts) : null;
    seeds.set(it.key, cur);
    if (ev && !fire) {
      fire = { item: it, event: ev, seed: seed as Snap, snap: cur, line: formatWake(it, ev, seed as Snap, cur, { ...evOpts, check: opts.check }) };
    }
  }
  return { fire, rate };
}

/** Seed the baseline for every item and build its ARM report. */
export async function seedAll(
  items: Item[],
  opts: ObserveOptions,
): Promise<{ seeds: Map<string, Snap>; reports: ArmReport[] }> {
  const { snaps } = await batchSnapshot(items, opts);
  const reports: ArmReport[] = [];
  for (const it of items) {
    const snap = snaps.get(it.key);
    if (snap) reports.push({ item: it, line: armReport(it, snap), snap });
  }
  return { seeds: snaps, reports };
}

/** The longest wait for a reset GitHub names: its rate-limit window is one hour. */
export const MAX_RESET_WAIT_S = 3660;
/** Seconds added past a named reset, so the first call after it lands in the new window. */
export const RESET_MARGIN_S = 5;

/**
 * Wait until the reset a rate limit names, so a watch rides it out ARMED instead of exiting
 * and leaving the session unwatched. It is a wait with a deadline GitHub states, never a blind
 * retry: a limit with no reset, or one past the hour window, returns false and stays fatal.
 */
export async function waitForReset(
  err: RateLimitedError,
  signal?: AbortSignal,
  notice?: (line: string) => void,
): Promise<boolean> {
  const left = err.resetAt - Math.floor(Date.now() / 1000);
  if (err.resetAt <= 0 || left > MAX_RESET_WAIT_S) return false;
  const waitS = Math.max(0, left) + RESET_MARGIN_S;
  notice?.(`RATE-LIMITED  ${err.kind} — waiting ${waitS}s for the reset at ${new Date(err.resetAt * 1000).toISOString()}; the watch stays armed  ${err.message}`);
  await sleepAbortable(waitS * 1000, signal);
  return !signal?.aborted;
}

/** Run `fn`, waiting out each rate limit whose reset is named within the window. */
export async function afterReset<T>(fn: () => Promise<T>, signal?: AbortSignal, notice?: (line: string) => void): Promise<T> {
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof RateLimitedError && (await waitForReset(err, signal, notice))) continue;
      throw err;
    }
  }
}

/** A `setTimeout` that resolves early (without throwing) when `signal` aborts. */
export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const onAbort = () => {
      clearTimeout(t);
      resolve();
    };
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface RunOptions {
  events: Set<string>;
  intervalSec: number;
  /** Landing bound, minutes (`DEFAULT_LAND_MIN`). */
  landMin: number;
  /** This session's harness session id; its own messages never wake it ("" = none known). */
  selfSession: string;
  /** This agent's slug, for the HOP timers ("" = none). */
  me: string;
  /** Time, in minutes. */
  tMin: number;
  workflow: string;
  check: string;
  /** 0 = no timeout. */
  timeoutSec: number;
  signal?: AbortSignal;
  /** Called with each RATE-LIMIT backoff notice (stderr in the CLI). */
  onNotice?: (line: string) => void;
  /**
   * Called ONCE with every item's ARM baseline, the moment the baseline poll returns —
   * before any event can fire — so a caller can show that the watch is armed and on what.
   */
  onArm?: (reports: ArmReport[]) => void;
  /**
   * The items the watch may lack (`--owned`: `ownedGrowth`), read before every poll. GitHub's
   * search index lags a new thread, so the set read at arm can lack an item created moments
   * before; an item this read adds ends the watch as JOINED, with its ARM report, because it
   * was unwatched until now and may already hold what the session waits for.
   */
  grow?: () => Promise<Item[]>;
  /**
   * Whether an item that already needs its author at arm (`armNotable`) ends the watch at once
   * (default true). A continuous watcher re-arms after every wake, so it passes false after
   * its first arm, or the same baseline would wake it forever.
   */
  armWake?: boolean;
}

export interface RunResult {
  fire: Fire | null;
  /** The ARM reports, delivered first. */
  reports: ArmReport[];
  /** True when the ARM baseline alone needed action (a BLOCK/INCONCLUSIVE already on the head). */
  armFired: boolean;
  timedOut: boolean;
  rateLimited?: RateLimitedError;
  /** The seed failed for a reason other than a rate limit. */
  seedError?: Error;
  /** Items `grow` found that the watch lacked, with their ARM reports. */
  joined?: ArmReport[];
  /** Reading the set again, or seeding an item it added, failed at two polls in a row for a reason other than a rate limit. */
  growError?: Error;
}

/** The items of `derived` that `have` lacks, by key: what a re-read adds to the watch. */
export function newItems(have: Item[], derived: Item[]): Item[] {
  const keys = new Set(have.map((i) => i.key));
  return derived.filter((i) => !keys.has(i.key));
}

/**
 * The ONE watch loop: arm, report the baseline, then poll until the first event, the
 * timeout, a rate limit, or the signal. A state event already in force at arm fires at
 * once; a BLOCK/INCONCLUSIVE already on the head wakes at once with its ARM report.
 * A continuous watcher is this function called again after each wake (`watchStream`).
 */
export async function runWatch(items: Item[], opts: RunOptions): Promise<RunResult> {
  const none: RunResult = { fire: null, reports: [], armFired: false, timedOut: false };
  const observe = { workflow: opts.workflow, check: opts.check, signal: opts.signal };
  let seeds: Map<string, Snap>;
  let reports: ArmReport[];
  try {
    ({ seeds, reports } = await afterReset(() => seedAll(items, observe), opts.signal, opts.onNotice));
  } catch (err: any) {
    if (err instanceof RateLimitedError) return { ...none, rateLimited: err };
    if (opts.signal?.aborted) return none;
    return { ...none, seedError: err };
  }
  items = withKinds(items, seeds);
  opts.onArm?.(reports);
  const now = nowEpoch();
  const base = { nowEpoch: now, landMin: opts.landMin, selfSession: opts.selfSession, me: opts.me, tMin: opts.tMin };
  const evBase = { ...base, events: opts.events };
  for (const it of items) {
    const snap = seeds.get(it.key);
    if (!snap) continue;
    const evOpts = { ...evBase, settled: it.settled };
    const ev = watchEvent(snap, snap, opts.events, evOpts);
    if (ev) {
      return {
        fire: { item: it, event: ev, seed: snap, snap, line: formatWake(it, ev, snap, snap, { ...evOpts, check: opts.check }) },
        reports,
        armFired: false,
        timedOut: false,
      };
    }
  }
  if (opts.armWake !== false && reports.some((r) => armNotable(r.snap, evBase))) {
    return { fire: null, reports, armFired: true, timedOut: false };
  }
  const start = Date.now();
  let wait = opts.intervalSec;
  // One failed read of the owned set is skipped, as a failed poll is; a second in a row is a fault.
  let growFailed = false;
  // Items the set has and the watch lacks, kept until they are seeded: a later read asks only for
  // what changed lately, so it may not name them again.
  const unseeded: Item[] = [];
  for (;;) {
    // Never sleep past the deadline: with the 300 s poll floor, a 60 s timeout used to wait the
    // whole interval before it was even checked (measured: `--timeout 60` returned after 300 s).
    const leftMs = opts.timeoutSec > 0 ? opts.timeoutSec * 1000 - (Date.now() - start) : Infinity;
    await sleepAbortable(Math.max(0, Math.min(wait * 1000, leftMs)), opts.signal);
    wait = opts.intervalSec;
    if (opts.signal?.aborted) return { ...none, reports };
    if (opts.timeoutSec > 0 && Date.now() - start >= opts.timeoutSec * 1000) {
      return { fire: null, reports, armFired: false, timedOut: true };
    }
    if (opts.grow) {
      let joined: ArmReport[] = [];
      try {
        unseeded.push(...newItems([...items, ...unseeded], await opts.grow()));
        if (unseeded.length) joined = (await seedAll(unseeded, observe)).reports;
        growFailed = false;
      } catch (err: any) {
        if (err instanceof RateLimitedError) {
          if (await waitForReset(err, opts.signal, opts.onNotice)) continue;
          return { ...none, reports, rateLimited: err };
        }
        if (opts.signal?.aborted) return { ...none, reports };
        if (growFailed) return { ...none, reports, growError: err };
        opts.onNotice?.(`gh watch: the owned set could not be read again, or an item it added could not be seeded; the watch tries once more at the next poll: ${err.message}`);
        growFailed = true;
      }
      if (joined.length) return { ...none, reports, joined };
    }
    let outcome;
    try {
      outcome = await pollOnce(items, seeds, {
        ...observe,
        events: opts.events,
        landMin: opts.landMin,
        selfSession: opts.selfSession,
        me: opts.me,
        tMin: opts.tMin,
      });
    } catch (err) {
      if (err instanceof RateLimitedError) {
        if (await waitForReset(err, opts.signal, opts.onNotice)) continue;
        return { ...none, reports, rateLimited: err };
      }
      if (opts.signal?.aborted) return { ...none, reports };
      continue; // a transient API failure skips this poll
    }
    if (outcome.fire) return { fire: outcome.fire, reports, armFired: false, timedOut: false };
    if (outcome.rate.remaining !== null && outcome.rate.remaining < RATE_FLOOR) {
      wait = Math.min(opts.intervalSec * BACKOFF_FACTOR, MAX_BACKOFF_S);
      opts.onNotice?.(`RATE-LIMIT  core remaining=${outcome.rate.remaining} < ${RATE_FLOOR} — backing off ${wait}s`);
    }
  }
}

/** What a continuous watch arms over: the items, and the agent HOP's timers are computed for. */
export interface WatchSet {
  items: Item[];
  /** This agent's slug once known ("" keeps the timers off for this arm). */
  me: string;
}

/**
 * A continuous watch over a DERIVED set (HOP.md rule 11): before every arm the set is derived
 * again — so it follows the threads, and a merged or closed item leaves it — then `runWatch`
 * runs until its wake, which is delivered. The first arm delivers its ARM reports; an empty set
 * waits one interval and derives again. It returns when the signal aborts or a rate limit is hit.
 */
export async function watchStream(
  derive: () => Promise<WatchSet>,
  opts: Omit<RunOptions, "timeoutSec" | "armWake">,
  deliver: (line: string) => Promise<void>,
  warn: (message: string) => void,
): Promise<void> {
  let first = true;
  while (!opts.signal?.aborted) {
    let set: WatchSet;
    try {
      set = await derive();
    } catch (err: any) {
      if (err instanceof RateLimitedError) {
        warn(rateLimitMessage(err));
        return;
      }
      warn(`the watch set could not be derived: ${err?.message ?? err}`);
      set = { items: [], me: opts.me };
    }
    if (set.items.length === 0) {
      await sleepAbortable(opts.intervalSec * 1000, opts.signal);
      continue;
    }
    const res = await runWatch(set.items, { ...opts, me: set.me || opts.me, timeoutSec: 0, armWake: first });
    if (first) for (const r of res.reports) await deliver(r.line);
    first = false;
    if (res.rateLimited) {
      warn(rateLimitMessage(res.rateLimited));
      return;
    }
    if (res.seedError) {
      warn(`the poll failed: ${res.seedError.message}`);
      await sleepAbortable(opts.intervalSec * 1000, opts.signal);
      continue;
    }
    if (res.fire) await deliver(res.fire.line);
  }
}
