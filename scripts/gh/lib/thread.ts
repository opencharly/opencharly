/**
 * thread.ts — an issue or a pull request as HOP reads it: its description and its WHOLE thread
 * (HOP.md rule 1: a PLAN, a CLAIM or an ASK older than any window is still in force).
 *
 * The watch, the owned set, the work list and the message judge read a thread through this module, so
 * it has one shape and one way to be read. The demand grid reads a repository's issue list and takes
 * the pages from here.
 */
import { GhError, ghJson, type GhOptions } from "./github.ts";
import { prose } from "./markdown.ts";

/** One issue or pull request, named. */
export interface Item {
  owner: string;
  repo: string;
  num: number;
  /** Canonical `owner/repo#num` — the wake-line item and the seed-map key. */
  key: string;
  /** Derived, not named: a merged pull request watched only for an answer. */
  settled?: boolean;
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
  /** Why a closed issue was closed, lower-case ("completed", "not_planned", "duplicate"; "" otherwise). */
  stateReason: string;
  title: string;
  /** The description. */
  body: string;
  createdEpoch: number;
  labels: string[];
  comments: ThreadComment[];
  /** A PR read for `closes`: the issues it implements, with their descriptions and threads. */
  closes: Thread[];
  /**
   * A PR read for `headBranch`: its head branch while the remote branch still holds this PR's head.
   * A branch reused by a later PR, or advanced after the merge, is not this PR's: the field is empty.
   */
  headBranch: string;
  /** An issue read for `landed`: a merged pull request closes it. */
  landed: boolean;
}

/** What a read takes beside the description and the comments; each part costs requests of its own. */
export interface Parts {
  closes?: boolean;
  headBranch?: boolean;
  landed?: boolean;
}

export type ReadOptions = Pick<GhOptions, "signal" | "once">;

/** Unix seconds of an ISO instant, 0 for anything else. */
export const epochOf = (iso: unknown): number => {
  const n = Date.parse(String(iso ?? ""));
  return Number.isFinite(n) ? Math.floor(n / 1000) : 0;
};

/** A login without the `[bot]` suffix REST gives an app's account: HOP names the account itself. */
export const loginOf = (u: any): string => String(u?.login ?? "").replace(/\[bot\]$/, "");

/** Reads that run beside each other: one at a time takes minutes over a session's threads. */
export const LANES = 8;

/** Run `read` over `list` in `LANES` lanes, keeping the order. After a failure no read starts, and none outlives the call. */
export async function inLanes<T, R>(list: T[], read: (one: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let next = 0;
  const lane = async () => {
    try {
      for (let i = next++; i < list.length; i = next++) out[i] = await read(list[i]);
    } catch (e) {
      next = list.length;
      throw e;
    }
  };
  const ends = await Promise.allSettled(Array.from({ length: Math.min(LANES, list.length) }, lane));
  for (const end of ends) if (end.status === "rejected") throw end.reason;
  return out;
}

/** Every page of a REST list, 100 to a page; `rows` finds the list in a page that wraps it. */
export async function restList(path: string, opts: ReadOptions, rows: (page: any) => any[] = (page) => page): Promise<any[]> {
  const all: any[] = [];
  for (let page = 1; ; page++) {
    const got = rows(await ghJson<any>(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`, opts));
    all.push(...got);
    if (got.length < 100) return all;
  }
}

/** A closing keyword as GitHub reads it in a description, with the issue it names, by number or by address. */
export const CLOSING = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+((?:[\w.-]+\/[\w.-]+)?#\d+|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+)/gi;

/** The issues a description closes, as `owner/repo#n` keys: `#n` names its own repository, and code names none. */
export function closingKeys(body: string, repo: string): string[] {
  const keys = new Set<string>();
  for (const m of prose(body.split(/\r?\n/)).join("\n").matchAll(CLOSING)) {
    const item = parseItem(m[1].startsWith("#") ? `${repo}${m[1]}` : m[1]);
    if (item) keys.add(item.key);
  }
  return [...keys];
}

/**
 * A text from GitHub without the notice the platform of a Claude Code cloud session adds below it. The
 * notice comes after the text has left the session, so its author cannot keep it out, and below it the
 * trailer block is not the last paragraph (HOP.md section 9). Only the notice at the very end goes: what
 * an author writes below the block stays. The gate takes the same notice off the description on GitHub
 * (opencharly/.github, pr-validator.yml, *Take the platform's notice off the description*) and judges
 * what GitHub then holds, so a pull request's own check reads the raw text and not this one.
 */
export function ownText(text: unknown): string {
  return String(text ?? "").replace(/(\s*\n---\r?\n_Generated by \[Claude Code\]\(https:\/\/claude\.ai\/code[^)\s]*\)_\s*)+$/, "\n");
}

/** A comment, a review or a post in a discussion, as its author wrote it. */
export function commentOf(c: any): ThreadComment {
  return { id: String(c?.id ?? ""), login: loginOf(c?.user), body: ownText(c?.body), createdEpoch: epochOf(c?.created_at ?? c?.submitted_at) };
}

/** The thread of an issue or pull request GitHub returned, with the parts asked for. */
async function threadOf(it: Item, issue: any, parts: Parts, opts: ReadOptions): Promise<Thread> {
  const repo = `${it.owner}/${it.repo}`;
  const isPr = issue.pull_request != null;
  const body = ownText(issue.body);
  const comments = await restList(`/repos/${repo}/issues/${it.num}/comments`, opts);
  const thread: Thread = {
    key: `${repo}#${it.num}`,
    isPr,
    state: issue.pull_request?.merged_at ? "merged" : String(issue.state ?? "").toLowerCase(),
    stateReason: isPr ? "" : String(issue.state_reason ?? "").toLowerCase(),
    title: String(issue.title ?? ""),
    body,
    createdEpoch: epochOf(issue.created_at),
    labels: (issue.labels ?? []).map((l: any) => String(l?.name ?? "")),
    comments: comments.map(commentOf),
    closes: [],
    headBranch: "",
    landed: false,
  };
  if (isPr && parts.closes) {
    for (const key of closingKeys(body, repo)) {
      const item = parseItem(key);
      const closed = item ? await readThread(item, {}, opts) : null;
      if (closed && !closed.isPr) thread.closes.push(closed);
    }
  }
  if (isPr && parts.headBranch) thread.headBranch = await headBranchOf(await ghJson<any>(`/repos/${repo}/pulls/${it.num}`, opts), opts);
  if (!isPr && parts.landed) {
    // An issue is landed when a merged pull request whose description closes it references it.
    const events = await restList(`/repos/${repo}/issues/${it.num}/timeline`, opts);
    thread.landed = events.some((e: any) => {
      const src = e?.event === "cross-referenced" ? e?.source?.issue : null;
      return !!src?.pull_request?.merged_at && closingKeys(String(src.body ?? ""), String(src.repository?.full_name ?? "")).includes(thread.key);
    });
  }
  return thread;
}

/** The commit that `branch` of `full` is at on GitHub, or null when there is none. */
export async function branchTip(full: string, branch: string, opts: ReadOptions = {}): Promise<string | null> {
  // The refs that begin with the name, not the branch itself: a deleted branch is the common case, and
  // GitHub counts every `404`, but an empty list only once.
  const refs = await ghJson<any[]>(`/repos/${full}/git/matching-refs/heads/${branch.split("/").map(encodeURIComponent).join("/")}`, opts);
  return refs.find((r) => r.ref === `refs/heads/${branch}`)?.object.sha ?? null;
}

/** A pull request's head branch while the remote branch still holds this PR's head, else "". */
async function headBranchOf(pr: any, opts: ReadOptions): Promise<string> {
  const full = pr?.head?.repo?.full_name;
  if (!full || !pr?.head?.ref) return "";
  return (await branchTip(full, pr.head.ref, opts)) === pr.head.sha ? pr.head.ref : "";
}

/** What a read returns, or null where GitHub has nothing by that name. */
async function found<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (e) {
    if (e instanceof GhError && e.status === 404) return null;
    throw e;
  }
}

/** One issue or pull request, or null when the repository has no such number. */
export async function readThread(it: Item, parts: Parts = {}, opts: ReadOptions = {}): Promise<Thread | null> {
  const issue = await found(ghJson<any>(`/repos/${it.owner}/${it.repo}/issues/${it.num}`, opts));
  return issue ? threadOf(it, issue, parts, opts) : null;
}

export interface SearchResult {
  threads: Thread[];
  /** More matches may exist than were read: the caller says so. */
  truncated: boolean;
  total: number;
  /** The threads the search found and GitHub refuses to this token, with its reason: they are judged by nobody. */
  unread: Array<{ key: string; why: string }>;
}

/** The most matches GitHub returns for one search. */
export const SEARCH_LIMIT = 1000;

/** The kinds a search finds. GitHub refuses a search that names none to an app's token. */
const KINDS = ["is:issue", "is:pr"];

/** Run one GitHub search to its end, newest change first, as threads: one search for each kind, when it names none. */
export async function searchThreads(query: string, parts: Parts = {}, opts: ReadOptions = {}): Promise<SearchResult> {
  const named = query.split(" ").some((word) => KINDS.includes(word));
  const issues: any[] = [];
  let total = 0;
  let cutShort = false;
  for (const q of named ? [query] : KINDS.map((kind) => `${query} ${kind}`)) {
    for (let page = 1; page <= SEARCH_LIMIT / 100; page++) {
      const r = await ghJson<any>(`/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=100&page=${page}`, opts);
      if (page === 1) total += Number(r.total_count);
      cutShort ||= r.incomplete_results === true;
      issues.push(...r.items);
      if (r.items.length < 100) break;
    }
  }
  issues.sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")));
  const unread: SearchResult["unread"] = [];
  const read = await inLanes(issues, async (issue) => {
    const repo = String(issue.repository_url).replace(/^.*\/repos\//, "");
    const it = parseItem(`${repo}#${issue.number}`);
    if (!it) throw new Error(`a search result names no thread: ${repo}#${issue.number}`);
    try {
      return await threadOf(it, issue, parts, opts);
    } catch (e) {
      // A token may find what it may not read. The caller says so of that thread; the others are judged.
      if (!(e instanceof GhError && e.status === 403)) throw e;
      unread.push({ key: it.key, why: e.message });
      return null;
    }
  });
  return { threads: read.filter((t) => t !== null), truncated: cutShort || issues.length < total, total, unread };
}
