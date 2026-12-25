/**
 * owned.ts — what a session OWNS and OWES on GitHub, read from GitHub and judged by HOP.
 *
 * Nothing here is remembered: it is read from the threads, and every judgement is hop.ts's.
 * One derivation answers three questions:
 *
 *   ownedSet    the watch set (HOP.md rule 11): every open thread the session posted a HOP
 *               message on, until it closes — every issue it owns, every pull request it
 *               authors and every issue those pull requests implement included — and every
 *               thread where an answer is outstanding: one owed to a message addressed `To:`
 *               it, or one it awaits to its own ASK or RELEASE;
 *   obligations what needs the session now: an unanswered ASK or BLOCK, a RELEASE to answer,
 *               a claim that became valid, a lapsed reservation, and what landed work still
 *               owes — a DONE, an open issue, a remote branch;
 *   worklist    the open issues of a work order, each placed on its HOP path.
 *
 * A session is named by its work SLUG (`From:`) and its harness SESSION id (`Session:`); a
 * message or a trailer block naming either one is this session's. GitHub search only finds the
 * candidate threads — it is not an exact match on `From:` — so ownership is decided here, by
 * parsing.
 */
import { GhError, ghGraphql, ghJson } from "./github.ts";
import {
  buildMessage,
  DESCRIPTION_VERBS,
  duesOn,
  issueState,
  messageProblems,
  parseTrailerBlock,
  REPLY_MINUTES,
  REQUIRED_FIELDS,
  toPosts,
  workClass,
  type Due,
  type Field,
  type Message,
  type Post,
  type WorkClass,
} from "./hop.ts";
import { parseItem, type Item } from "./watch.ts";

export const DEFAULT_ORG = "opencharly";

/**
 * Threads one search page asks for. GitHub prices a query by the page sizes it asks for, not
 * by what comes back, so a page is kept near what one session's search returns.
 */
export const PAGE_SIZE = 25;

/** Search pages read before the result is reported as truncated (`PAGE_SIZE` threads a page). */
export const MAX_PAGES = 20;

/** Who is asking: the work slug and the harness session id (either may be ""). */
export interface Me {
  agent: string;
  session: string;
}

export interface ThreadComment {
  id: string;
  login: string;
  body: string;
  createdEpoch: number;
}

/** One issue or pull request as the derivation reads it. */
export interface Thread {
  key: string;
  isPr: boolean;
  /** Lower-case: open | closed | merged. */
  state: string;
  title: string;
  /** The description. */
  body: string;
  authorLogin: string;
  createdEpoch: number;
  updatedEpoch: number;
  labels: string[];
  comments: ThreadComment[];
  /** A PR: the issues it implements, with their descriptions and threads. */
  closes: Thread[];
  /** A PR: its head branch, while the remote branch still holds this PR's head. GitHub resolves
   * `headRef` by name, so a branch reused by a later PR, or advanced after the merge, is not this
   * PR's: its ref no longer points at `headRefOid`, and the field is empty. */
  headBranch: string;
  /** An issue: a merged pull request closes it. */
  landed: boolean;
}

/** The posts of a thread, in order. */
export function postsOf(t: Thread): Post[] {
  return toPosts(t.comments, t.isPr ? "pr" : "issue");
}

/** Whether a message or a trailer block is this session's: its `From:` or its `Session:`. */
function names(me: Me, from: string | undefined, session: string | undefined): boolean {
  return (me.agent !== "" && from === me.agent) || (me.session !== "" && session === me.session);
}

/** Whether this session authored a description: its trailer block names it (HOP.md section 9). */
export function authored(t: Thread, me: Me): boolean {
  const tb = parseTrailerBlock(t.body);
  return !!tb && names(me, tb.From, tb.Session);
}

/** Whether a HOP message on a thread is addressed `To:` the slug — owed an answer wherever it is. */
export function addressedTo(t: Thread, slug: string): boolean {
  return !!slug && postsOf(t).some((p) => p.msg !== null && p.msg.to.includes(slug));
}

/** Whether this session posted a HOP message on a thread. */
export function postedOn(t: Thread, me: Me): boolean {
  return postsOf(t).some((p) => p.msg && names(me, p.msg.from, p.msg.session));
}

/**
 * The messages of a thread that can still ask for an answer: on a merged pull request the gate's
 * notice is moot, since a pull request lands only with no `ASK` to its author unanswered (HOP.md
 * section 5) and this one has landed.
 */
function answerable(t: Thread): Post[] {
  const posts = postsOf(t);
  return t.state === "merged" ? posts.filter((p) => !(p.msg?.verb === "ASK" && p.msg.from === "pr-validator")) : posts;
}

/** The slug this session posts under on a thread set: `me.agent`, else the one its session id names. */
export function slugOf(threads: Thread[], me: Me): string {
  if (me.agent) return me.agent;
  for (const t of threads) for (const p of postsOf(t)) if (p.msg && me.session && p.msg.session === me.session) return p.msg.from;
  return "";
}

export type OwnedWhy = "claimed" | "pr" | "closes" | "owed" | "awaited" | "posted";

export interface OwnedItem {
  key: string;
  isPr: boolean;
  why: OwnedWhy[];
  /** A merged pull request, kept only for an outstanding answer: its merge is not news. */
  settled?: boolean;
  title: string;
}

/**
 * Whether the slug awaits an answer on a thread: an ASK it sent that an addressee has not
 * answered since, or a RELEASE `To:` an agent that is still reserved for it.
 */
export function awaiting(t: Thread, slug: string, nowEpoch: number, tMin = REPLY_MINUTES): boolean {
  if (!slug) return false;
  const posts = postsOf(t);
  const asked = posts.some(
    (p, i) =>
      p.msg?.verb === "ASK" &&
      p.msg.from === slug &&
      p.msg.to.some((to) => !posts.slice(i + 1).some((q) => q.msg && q.msg.from === to && (q.msg.to.includes(slug) || q.msg.verb === "RELEASE" || q.msg.verb === "CLAIM"))),
  );
  if (asked) return true;
  if (t.isPr) return false;
  const r = issueState(t.body, posts, tMin).reservation;
  return !!r && r.from === slug && nowEpoch < r.until;
}

/**
 * The watch set of `me` (HOP.md rule 11): every OPEN thread it posted a HOP message on, until the
 * thread closes; an issue it owns; a pull request it authors and the open issues it implements; and,
 * open or closed, a thread where it owes an answer (a HOP due addressed to it) or awaits one
 * (`awaiting`).
 */
export function ownedSet(threads: Thread[], me: Me, nowEpoch: number, tMin = REPLY_MINUTES): OwnedItem[] {
  const slug = slugOf(threads, me);
  const out = new Map<string, OwnedItem>();
  const add = (t: Thread, why: OwnedWhy) => {
    const cur = out.get(t.key) ?? { key: t.key, isPr: t.isPr, why: [], title: t.title };
    if (!cur.why.includes(why)) cur.why.push(why);
    if (t.state === "merged") cur.settled = true;
    out.set(t.key, cur);
  };
  for (const t of threads) {
    if (t.state !== "open") {
      // A closed thread, issue or pull request, stays watched while an answer is owed or awaited
      // on it (HOP.md rule 11).
      if (slug && duesOn(t.key, t.body, answerable(t), slug, nowEpoch, tMin).some((d) => d.kind === "ask")) add(t, "owed");
      if (awaiting(t, slug, nowEpoch, tMin)) add(t, "awaited");
      continue;
    }
    if (!t.isPr && slug && issueState(t.body, postsOf(t), tMin).owner === slug) add(t, "claimed");
    if (t.isPr && authored(t, me)) {
      add(t, "pr");
      for (const c of t.closes) if (c.state === "open") add(c, "closes");
    }
    if (slug && duesOn(t.key, t.body, postsOf(t), slug, nowEpoch, tMin).some((d) => d.kind !== "reserved-lapsed" && d.kind !== "claimable")) add(t, "owed");
    if (awaiting(t, slug, nowEpoch, tMin)) add(t, "awaited");
    // Every open thread the session sent a message on — a comment, or the description it filed —
    // stays watched until it closes.
    if (postedOn(t, me) || authored(t, me)) add(t, "posted");
  }
  return [...out.values()];
}

/** One thing that needs the session: a HOP due, or a close-out step of landed work. */
export interface Obligation {
  kind: Due["kind"] | "done" | "close" | "branch";
  key: string;
  /** Unix seconds: when it is due (0 = now). */
  at: number;
  what: string;
}

/**
 * The issues a description lists under `## Filed issues` and does not name under `## Issue`:
 * filed, not implemented. GitHub links one as closed when prose such as "Root fix: <ref>"
 * precedes it.
 */
function filedOnly(body: string): Set<string> {
  const section = (title: string) =>
    body.split(/^## /m).find((s) => s.split("\n")[0].trim() === title)?.match(/[\w.-]+\/[\w.-]+#\d+/g) ?? [];
  const implemented = new Set(section("Issue"));
  return new Set(section("Filed issues").filter((key) => !implemented.has(key)));
}

/**
 * Everything that needs `me`: the HOP dues on every owned open thread and on the issues its
 * pull requests implement, and — for each of its pull requests that merged — the issue's DONE,
 * the issue itself while still open, and the remote branch while it exists.
 */
export function obligations(open: Thread[], merged: Thread[], me: Me, nowEpoch: number, tMin = REPLY_MINUTES): Obligation[] {
  const slug = slugOf([...open, ...merged], me);
  const out: Obligation[] = [];
  const seen = new Set<string>();
  const dueOn = (t: Thread, only?: Due["kind"]) => {
    if (seen.has(t.key) || !slug) return;
    seen.add(t.key);
    for (const d of duesOn(t.key, t.body, answerable(t), slug, nowEpoch, tMin)) if (!only || d.kind === only) out.push({ kind: d.kind, key: t.key, at: d.at, what: d.what });
  };
  for (const t of open) {
    if (t.state !== "open") {
      // On a closed thread only a question addressed to the session is still due.
      if (postedOn(t, me) || authored(t, me) || addressedTo(t, slug)) dueOn(t, "ask");
      continue;
    }
    if (postedOn(t, me) || authored(t, me) || addressedTo(t, slug)) dueOn(t);
    if (t.isPr && authored(t, me)) for (const c of t.closes) if (c.state === "open") dueOn(c);
  }
  for (const pr of merged) {
    if (!pr.isPr || pr.state !== "merged" || !authored(pr, me)) continue;
    const filed = filedOnly(pr.body);
    for (const issue of pr.closes) {
      if (filed.has(issue.key)) continue;
      // The close-out asks what this session posted, never whether the path was valid when it was
      // walked: the validator judged that on the merged pull request, and a DONE the path state
      // would not count could not be posted again.
      const posts = postsOf(issue);
      const mine = (verb: string) => posts.some((p) => p.msg?.verb === verb && names(me, p.msg.from, p.msg.session));
      if (mine("CLAIM") && !mine("DONE")) out.push({ kind: "done", key: issue.key, at: 0, what: `post DONE — ${pr.key} landed` });
      if (issue.state === "open") out.push({ kind: "close", key: issue.key, at: 0, what: `close it — ${pr.key} landed` });
    }
    if (pr.headBranch) out.push({ kind: "branch", key: pr.key, at: 0, what: `delete the remote branch ${pr.headBranch}` });
  }
  return out;
}

export interface WorkEntry {
  key: string;
  cls: WorkClass;
  owner: string;
  createdEpoch: number;
  title: string;
}

/** The open issues of a work order, oldest first, each placed on its HOP path. */
export function worklist(threads: Thread[], nowEpoch: number, tMin = REPLY_MINUTES): WorkEntry[] {
  return threads
    .filter((t) => !t.isPr && t.state === "open")
    .map((t) => {
      const posts = postsOf(t);
      return {
        key: t.key,
        cls: workClass(t.body, posts, t.landed, nowEpoch, tMin),
        owner: issueState(t.body, posts, tMin).owner,
        createdEpoch: t.createdEpoch,
        title: t.title,
      };
    })
    .sort((a, b) => a.createdEpoch - b.createdEpoch);
}

// --- reading GitHub ---------------------------------------------------------------------

const epoch = (iso: unknown): number => {
  const n = Date.parse(String(iso ?? ""));
  return Number.isFinite(n) ? Math.floor(n / 1000) : 0;
};

// A thread is read in two steps: its newest comments come with the thread itself, and
// `wholeThread` pages back to its first comment. HOP's record is the WHOLE thread (HOP.md
// rule 1): a PLAN, a CLAIM or a WAITING older than any window is still in force.
const COMMENT_NODES = `nodes { databaseId author { login } body createdAt }`;
const COMMENTS = `comments(last: 60) { totalCount pageInfo { hasPreviousPage startCursor } ${COMMENT_NODES} }`;
const OLDER_COMMENTS = `comments(last: 100, before: $b) { pageInfo { hasPreviousPage startCursor } ${COMMENT_NODES} }`;

const THREAD_FIELDS = `
  __typename
  ... on Issue {
    number title body state createdAt updatedAt author { login } repository { nameWithOwner }
    labels(first: 30) { nodes { name } }
    closedByPullRequestsReferences(first: 5, includeClosedPrs: true) { nodes { merged } }
    ${COMMENTS}
  }
  ... on PullRequest {
    number title body state merged createdAt updatedAt author { login } repository { nameWithOwner }
    labels(first: 30) { nodes { name } }
    headRefOid headRef { name target { oid } }
    ${COMMENTS}
    closingIssuesReferences(first: 10) { nodes {
      number title body state createdAt updatedAt author { login } repository { nameWithOwner }
      ${COMMENTS} } }
  }`;

function toThread(n: any, isPr: boolean): Thread {
  const key = `${n?.repository?.nameWithOwner ?? ""}#${n?.number ?? 0}`;
  const state = n?.merged ? "merged" : String(n?.state ?? "").toLowerCase();
  return {
    key,
    isPr,
    state,
    title: String(n?.title ?? ""),
    body: String(n?.body ?? ""),
    authorLogin: String(n?.author?.login ?? ""),
    createdEpoch: epoch(n?.createdAt),
    updatedEpoch: epoch(n?.updatedAt),
    labels: (n?.labels?.nodes ?? []).map((l: any) => String(l?.name ?? "")),
    comments: (n?.comments?.nodes ?? []).map((c: any) => ({
      id: String(c?.databaseId ?? ""),
      login: String(c?.author?.login ?? ""),
      body: String(c?.body ?? ""),
      createdEpoch: epoch(c?.createdAt),
    })),
    closes: (n?.closingIssuesReferences?.nodes ?? []).map((c: any) => toThread(c, false)),
    headBranch: n?.headRef && n.headRef.target?.oid === n.headRefOid ? String(n.headRef.name) : "",
    landed: (n?.closedByPullRequestsReferences?.nodes ?? []).some((r: any) => r?.merged === true),
  };
}

export interface SearchResult {
  threads: Thread[];
  /** More matches exist than were read: the result is a window, and the caller says so. */
  truncated: boolean;
  total: number;
}

/** Run one GitHub search to its end (up to `MAX_PAGES`), as threads. */
export async function searchThreads(query: string, opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const threads: Thread[] = [];
  let after: string | null = null;
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data } = await ghGraphql(
      `query($q: String!, $after: String) { search(query: $q, type: ISSUE, first: ${PAGE_SIZE}, after: $after) {
         issueCount pageInfo { hasNextPage endCursor } nodes { ${THREAD_FIELDS} } } }`,
      { q: query, after },
      opts,
    );
    const s = data?.search ?? {};
    total = Number(s.issueCount ?? 0);
    for (const n of s.nodes ?? []) {
      if (n?.__typename !== "Issue" && n?.__typename !== "PullRequest") continue;
      await wholeThread(n, opts);
      threads.push(toThread(n, n.__typename === "PullRequest"));
    }
    if (!s.pageInfo?.hasNextPage) return { threads, truncated: false, total };
    after = s.pageInfo.endCursor;
  }
  return { threads, truncated: true, total };
}

/** The authenticated account's login. */
export async function viewerLogin(opts: { signal?: AbortSignal } = {}): Promise<string> {
  const { data } = await ghGraphql(`query { viewer { login } }`, {}, opts);
  return String(data?.viewer?.login ?? "");
}

/** The search term that finds a session's candidate threads: its slug, else its session id. */
function termOf(me: Me): string {
  return (me.agent || me.session).replace(/"/g, "");
}

/**
 * Every open thread that may be this session's — the input of `ownedSet` and `obligations`.
 * Many sessions share one account, so the account's threads are not the session's: the search
 * is keyed on the session's own header values, in descriptions and comments.
 */
/** How long a closed thread stays in reach: an answer owed or awaited on it keeps it watched. */
export const CLOSED_DAYS = 14;

/**
 * The threads this session may watch (HOP.md rule 11): the open ones that name
 * it, and the closed issues and pull requests that name it and changed in the last CLOSED_DAYS days, where an ASK
 * it sent or received may still wait for its answer after a DONE closed the issue.
 */
export async function inFlightThreads(org: string, me: Me, nowEpoch: number, opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const since = new Date((nowEpoch - CLOSED_DAYS * 86400) * 1000).toISOString().slice(0, 10);
  const open = await searchThreads(`org:${org} is:open "${termOf(me)}" in:body,comments sort:updated-desc`, opts);
  const closed = await searchThreads(`org:${org} is:closed "${termOf(me)}" in:body,comments updated:>=${since} sort:updated-desc`, opts);
  return { threads: [...open.threads, ...closed.threads], truncated: open.truncated || closed.truncated, total: open.total + closed.total };
}

/** Seconds between two whole reads of the owned set in a waiting watch. */
export const FULL_READ_S = 3600;

/** Seconds a read of the changed threads reaches back before the last whole read, because GitHub's
 * search index shows a change late. */
export const INDEX_LAG_S = 3600;

/**
 * The owned threads a waiting watch may lack, asked before each poll. A new message changes its
 * thread, so the threads that changed since the last whole read are enough for most polls. What
 * no change shows, such as a thread an earlier read skipped, the whole read finds, which comes
 * every FULL_READ_S.
 */
export function ownedGrowth(org: string, me: Me, armedEpoch: number, opts: { signal?: AbortSignal } = {}): (nowEpoch: number) => Promise<Item[]> {
  let wholeEpoch = armedEpoch;
  return async (nowEpoch) => {
    let threads: Thread[];
    if (nowEpoch - wholeEpoch >= FULL_READ_S) {
      ({ threads } = await inFlightThreads(org, me, nowEpoch, opts));
      wholeEpoch = nowEpoch;
    } else {
      const since = new Date((wholeEpoch - INDEX_LAG_S) * 1000).toISOString().slice(0, 19) + "Z";
      ({ threads } = await searchThreads(`org:${org} "${termOf(me)}" in:body,comments updated:>=${since} sort:updated-desc`, opts));
    }
    return ownedItems(ownedSet(threads, me, nowEpoch));
  };
}

/** Lanes the owed read runs its thread reads in: one REST read at a time costs the push hook its
 * whole budget across a session's threads, and eight finish the same reads in a fraction of it. */
export const OWED_LANES = 8;

/**
 * The threads that can owe this session an answer — an `ASK`, `BLOCK` or `RELEASE` addressed `To:`
 * it — open, and closed in the last `CLOSED_DAYS` days, read over REST alone: one search for the
 * threads whose comments address the session, then each thread's comments (every page), in
 * `OWED_LANES` lanes. It is the push hook's question only, so no timeline, pull request or branch is
 * read, and it does not depend on the GraphQL quota.
 */
export async function owedThreads(org: string, me: Me, nowEpoch: number, opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const since = new Date((nowEpoch - CLOSED_DAYS * 86400) * 1000).toISOString().slice(0, 10);
  const addressed = `"To: ${termOf(me)}" in:comments`;
  const found: any[] = [];
  let total = 0;
  let truncated = false;
  for (const q of [`org:${org} is:open ${addressed}`, `org:${org} is:closed ${addressed} updated:>=${since}`]) {
    for (let page = 1; ; page++) {
      if (page > MAX_PAGES) {
        truncated = true;
        break;
      }
      const r = await ghJson<any>(`/search/issues?q=${encodeURIComponent(q)}&per_page=100&page=${page}`, opts);
      const items: any[] = r?.items ?? [];
      if (page === 1) total += Number(r?.total_count ?? 0);
      found.push(...items);
      if (items.length < 100) break;
    }
  }
  const threads: Thread[] = new Array(found.length);
  let next = 0;
  const lane = async () => {
    for (let i = next++; i < found.length; i = next++) {
      const issue = found[i];
      const repo = String(issue?.repository_url ?? "").replace(/^.*\/repos\//, "");
      const it = parseItem(`${repo}#${issue?.number}`);
      if (!it) throw new Error(`owed: a search item names no thread (${repo}#${issue?.number})`);
      threads[i] = await restComments(it, issue, opts);
    }
  };
  await Promise.all(Array.from({ length: Math.min(OWED_LANES, found.length) }, lane));
  return { threads, truncated, total };
}

/** This session's pull requests merged in the last `days` days — the input of the close-out obligations. */
export async function mergedThreads(org: string, me: Me, days: number, nowEpoch: number, opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const since = new Date((nowEpoch - days * 86400) * 1000).toISOString().slice(0, 10);
  return searchThreads(`org:${org} is:pr is:merged "${termOf(me)}" in:body merged:>=${since} sort:updated-desc`, opts);
}

/** The open issues of a work order: every label must be present. */
export async function labelThreads(scope: string, labels: string[], opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const q = labels.map((l) => `label:"${l.replace(/"/g, "")}"`).join(" ");
  return searchThreads(`${scope} is:issue is:open ${q} sort:created-asc`, opts);
}

/** The watch set as watch items, keeping the kind of each and which of them are settled. */
export function ownedItems(owned: OwnedItem[]): Item[] {
  return owned.flatMap((o) => toItems([o.key]).map((i) => ({ ...i, isPr: o.isPr, ...(o.settled ? { settled: true } : {}) })));
}

/** Item keys as watch items; a malformed key is dropped (it cannot be one GitHub returned). */
export function toItems(keys: string[]): Item[] {
  return keys.map((k) => parseItem(k)).filter((i): i is Item => i !== null);
}

/** The closing keywords GitHub reads in a description, each with the issue it names. */
const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+((?:[\w.-]+\/[\w.-]+)?#\d+)/gi;

/** The issues a description closes, as `owner/repo#n` keys: `#n` names the description's own repository. */
export function closingKeys(body: string, repo: string): string[] {
  const keys = new Set<string>();
  for (const m of body.matchAll(CLOSING)) keys.add(m[1].startsWith("#") ? `${repo}${m[1]}` : m[1]);
  return [...keys];
}

/** A GraphQL author login: a bot's REST login carries a `[bot]` suffix GraphQL drops. */
const loginOf = (u: any): string => String(u?.login ?? "").replace(/\[bot\]$/, "");

/** Every page of a REST list, 100 to a page. */
async function restList(path: string, opts: { signal?: AbortSignal }): Promise<any[]> {
  const all: any[] = [];
  for (let page = 1; ; page++) {
    const rows = await ghJson<any[]>(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`, opts);
    all.push(...rows);
    if (rows.length < 100) return all;
  }
}

/** One issue or pull request as REST gives it, read by its comments alone (every page): the thread
 * `restThread` completes, and all the push hook's question needs. */
async function restComments(it: Item, issue: any, opts: { signal?: AbortSignal }): Promise<Thread> {
  const repo = `${it.owner}/${it.repo}`;
  const isPr = issue.pull_request != null;
  const comments = await restList(`/repos/${repo}/issues/${it.num}/comments`, opts);
  const body = String(issue.body ?? "");
  return {
    key: `${repo}#${it.num}`,
    isPr,
    state: String(issue.state ?? "").toLowerCase(),
    title: String(issue.title ?? ""),
    body,
    authorLogin: loginOf(issue.user),
    createdEpoch: epoch(issue.created_at),
    updatedEpoch: epoch(issue.updated_at),
    labels: (issue.labels ?? []).map((l: any) => String(l?.name ?? "")),
    comments: comments.map((c: any) => ({
      id: String(c?.id ?? ""),
      login: loginOf(c?.user),
      body: String(c?.body ?? ""),
      createdEpoch: epoch(c?.created_at),
    })),
    closes: [],
    headBranch: "",
    landed: false,
  };
}

/** One issue or pull request as REST gives it, in the shape GraphQL's `toThread` gives. */
async function restThread(it: Item, issue: any, withCloses: boolean, opts: { signal?: AbortSignal }): Promise<Thread> {
  const repo = `${it.owner}/${it.repo}`;
  const base = `/repos/${repo}`;
  const thread = await restComments(it, issue, opts);
  const isPr = thread.isPr;
  const body = thread.body;
  if (isPr) {
    const pr = await ghJson<any>(`${base}/pulls/${it.num}`, opts);
    if (pr.merged) thread.state = "merged";
    thread.headBranch = await headBranchOf(pr, opts);
    if (withCloses) {
      for (const key of closingKeys(body, repo)) {
        const item = parseItem(key);
        const closed = item ? await readIssue(item, opts) : null;
        if (closed) thread.closes.push(closed);
      }
    }
  } else {
    // An issue is landed when a merged pull request whose description closes it references it.
    const events = await restList(`${base}/issues/${it.num}/timeline`, opts);
    thread.landed = events.some((e: any) => {
      const src = e?.event === "cross-referenced" ? e?.source?.issue : null;
      return !!src?.pull_request?.merged_at && closingKeys(String(src.body ?? ""), String(src.repository?.full_name ?? "")).includes(thread.key);
    });
  }
  return thread;
}

/** A pull request's head branch while the remote branch still holds this PR's head, else "". */
async function headBranchOf(pr: any, opts: { signal?: AbortSignal }): Promise<string> {
  const full = pr?.head?.repo?.full_name;
  if (!full || !pr?.head?.ref) return "";
  try {
    const b = await ghJson<any>(`/repos/${full}/branches/${encodeURIComponent(pr.head.ref)}`, opts);
    return b?.commit?.sha === pr.head.sha ? String(pr.head.ref) : "";
  } catch (e) {
    if (e instanceof GhError && e.status === 404) return "";
    throw e;
  }
}

/** An issue read whole over REST, null when the number is not an issue. */
async function readIssue(it: Item, opts: { signal?: AbortSignal }): Promise<Thread | null> {
  try {
    const issue = await ghJson<any>(`/repos/${it.owner}/${it.repo}/issues/${it.num}`, opts);
    return issue.pull_request ? null : await restThread(it, issue, false, opts);
  } catch (e) {
    if (e instanceof GhError && e.status === 404) return null;
    throw e;
  }
}

/**
 * One issue or pull request, read whole over REST: what `comment` judges a new message against.
 * REST has its own quota, so posting a HOP message never waits on the GraphQL one the whole
 * account's sessions spend.
 */
export async function readThread(it: Item, opts: { signal?: AbortSignal } = {}): Promise<Thread | null> {
  try {
    const issue = await ghJson<any>(`/repos/${it.owner}/${it.repo}/issues/${it.num}`, opts);
    return await restThread(it, issue, true, opts);
  } catch (e) {
    if (e instanceof GhError && e.status === 404) return null;
    throw e;
  }
}

/**
 * Prepend every comment older than a node's window, and do the same for each issue a pull
 * request closes. A node whose window holds its whole thread costs no call.
 */
async function wholeThread(n: any, opts: { signal?: AbortSignal }): Promise<void> {
  for (const closed of n?.closingIssuesReferences?.nodes ?? []) await wholeThread(closed, opts);
  const comments = n?.comments;
  if (!comments?.pageInfo?.hasPreviousPage) return;
  const [o, r] = String(n.repository.nameWithOwner).split("/");
  let page = comments.pageInfo;
  while (page.hasPreviousPage) {
    const { data } = await ghGraphql(
      `query($o: String!, $r: String!, $n: Int!, $b: String!) { repository(owner: $o, name: $r) { issueOrPullRequest(number: $n) {
         ... on Issue { ${OLDER_COMMENTS} } ... on PullRequest { ${OLDER_COMMENTS} } } } }`,
      { o, r, n: n.number, b: page.startCursor },
      opts,
    );
    const older = data?.repository?.issueOrPullRequest?.comments;
    if (!older) throw new Error(`${n.repository.nameWithOwner}#${n.number}: the comments before ${page.startCursor} could not be read`);
    comments.nodes = [...(older.nodes ?? []), ...comments.nodes];
    page = older.pageInfo;
  }
  if (comments.nodes.length !== comments.totalCount)
    throw new Error(`${n.repository.nameWithOwner}#${n.number}: read ${comments.nodes.length} of ${comments.totalCount} comments`);
}

/**
 * The verbs that belong on an issue, and the ones that judge a pull request head (HOP.md
 * sections 4, 5). An RCA belongs on either: the gate's no-verdict notice is one on a pull request.
 */
const ISSUE_VERBS = new Set(["SPIKE", "PLAN", "CLAIM", "RELEASE", "DONE"]);
const PR_VERBS = new Set(["PASS", "BLOCK"]);

/** A message judged ready to post: its text, and the issue's owner once it is posted ("" = unowned, null = not an issue verb). */
export interface Prepared {
  text: string;
  ownerAfter: string | null;
}

/**
 * Judge a message against the thread it goes on, as HOP.md would, and return its text — or the
 * problems that would make it have no effect (rule 1): a description verb; the grammar, a
 * takeover time earlier than Time from now, and the deployment's required fields; an issue verb on a pull request or a verdict on an issue; a verdict from the
 * pull request's author; a CLAIM without a PLAN, over a live owner or a reservation; a RELEASE
 * or DONE from a non-owner; a PLAN over an owner. The CLI and every in-process binding post
 * through this one judge.
 */
export function prepareMessage(thread: Thread, msg: Message, nowEpoch: number, required: readonly Field[] = REQUIRED_FIELDS): { problems: string[]; prepared?: Prepared } {
  if (DESCRIPTION_VERBS.includes(msg.verb)) return { problems: [`${msg.verb} is a description (HOP.md section 3): it is filed or opened, never posted on a thread`] };
  const problems = messageProblems(msg, required, nowEpoch, REPLY_MINUTES, thread.isPr ? "pr" : "issue");
  if (problems.length) return { problems };
  const key = thread.key;
  if (thread.isPr && ISSUE_VERBS.has(msg.verb)) return { problems: [`${msg.verb} belongs on the issue the pull request implements (HOP.md section 5), not on ${key}`] };
  if (!thread.isPr && PR_VERBS.has(msg.verb)) return { problems: [`${msg.verb} judges a pull request head (HOP.md section 5); ${key} is an issue`] };
  if (PR_VERBS.has(msg.verb) && authored(thread, { agent: msg.from, session: msg.session ?? "" })) {
    return { problems: [`a validator is never one of the pull request's authors (HOP.md section 1): ${msg.from} authored ${key}`] };
  }
  let ownerAfter: string | null = null;
  if (!thread.isPr && ISSUE_VERBS.has(msg.verb)) {
    const st = issueState(thread.body, [...postsOf(thread), { id: "new", at: nowEpoch, login: "", msg }]);
    const ruling = st.rulings.find((r) => r.post.id === "new");
    if (ruling && !ruling.valid) return { problems: [`this ${msg.verb} would have no effect (HOP.md rule 1): ${ruling.why}`] };
    ownerAfter = st.owner;
  }
  return { problems: [], prepared: { text: buildMessage(msg), ownerAfter } };
}
