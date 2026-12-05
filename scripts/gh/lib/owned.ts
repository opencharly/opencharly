/**
 * owned.ts — what a session OWNS on GitHub, derived from GitHub.
 *
 * Ownership is never remembered: it is read from the threads themselves, through the same
 * footer and verb grammar every coordination comment carries (`coord.ts`). One derivation
 * answers four questions:
 *
 *   owned     the watch set — every issue the session claimed, every PR it opened, every
 *             issue those PRs close, every thread it waits or holds on;
 *   inbox     every comment on that set the session has not answered;
 *   closeout  what a merged PR still owes — an open issue, a missing RESOLVED, a branch;
 *   worklist  the open issues carrying a label combination, classified by who holds them.
 *
 * A session is identified by its work SLUG (the authority key, stable across a resumed
 * session) and its harness SESSION id; a footer naming either one is this session's.
 */
import { ghGraphql } from "./github.ts";
import { bodyLine, parseHeader, parseVerb } from "./coord.ts";
import { parseItem, type Item } from "./watch.ts";

export const DEFAULT_ORG = "opencharly";

/** The takeover window: a claim with no progress for this long is stale. */
export const TAKEOVER_WINDOW_MIN = 60;

/** Search pages read before the result is reported as truncated (100 threads a page). */
export const MAX_PAGES = 5;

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
  body: string;
  authorLogin: string;
  createdEpoch: number;
  updatedEpoch: number;
  /** When it was closed (0 while open, or when the query does not read it). */
  closedEpoch: number;
  assignees: string[];
  labels: string[];
  comments: ThreadComment[];
  /** A PR: the issues it closes, as `owner/repo#num`, with their state and comments. */
  closes: Thread[];
  /** A PR: its head branch still exists on the remote. */
  headBranch: string;
}

/** The slug and session a body's footer names ("" when it has none). */
export function footerOf(body: string): Me {
  const text = String(body ?? "");
  return {
    agent: (/\*Agent: `([^`]+)`/.exec(text) ?? [])[1] ?? "",
    session: (/ session `([^`]+)`\*/.exec(text) ?? [])[1] ?? "",
  };
}

/** A footer is this session's when it names its slug or its session id. */
export function isMine(f: Me, me: Me): boolean {
  return (me.agent !== "" && f.agent === me.agent) || (me.session !== "" && f.session === me.session);
}

/** The verbs that state who owns a scope, and the ones that end an ownership. */
const TAKES = new Set(["CLAIM", "OWNING", "TAKING OVER"]);
const RELEASES = new Set(["HANDING OVER", "RESOLVED"]);

/**
 * The live owner of a thread: the footer of its LATEST ownership comment, or null when the
 * latest one released it or none exists. `sinceEpoch` is when that comment was posted.
 */
export function ownerOf(t: Thread): { owner: Me; verb: string; sinceEpoch: number } | null {
  for (let i = t.comments.length - 1; i >= 0; i--) {
    const verb = parseVerb(t.comments[i].body);
    if (TAKES.has(verb)) return { owner: footerOf(t.comments[i].body), verb, sinceEpoch: t.comments[i].createdEpoch };
    if (RELEASES.has(verb)) return null;
  }
  return null;
}

/** This session's standing wait or hold on a thread: its latest WAITING/HOLDING, unless it cleared it since. */
export function standingBlock(t: Thread, me: Me): "" | "WAITING" | "HOLDING" {
  for (let i = t.comments.length - 1; i >= 0; i--) {
    if (!isMine(footerOf(t.comments[i].body), me)) continue;
    const verb = parseVerb(t.comments[i].body);
    if (verb === "CLEARED" || verb === "RESOLVED") return "";
    if (verb === "WAITING" || verb === "HOLDING") return verb;
  }
  return "";
}

export type OwnedWhy = "claimed" | "pr" | "closes" | "waiting" | "holding";

export interface OwnedItem {
  key: string;
  isPr: boolean;
  why: OwnedWhy[];
  title: string;
}

/**
 * The watch set of `me` among OPEN threads: claimed issues (with or without a PR), own PRs,
 * the issues those PRs close, and every thread it waits or holds on.
 */
export function ownedSet(threads: Thread[], me: Me): OwnedItem[] {
  const out = new Map<string, OwnedItem>();
  const add = (t: Thread, why: OwnedWhy) => {
    const cur = out.get(t.key) ?? { key: t.key, isPr: t.isPr, why: [], title: t.title };
    if (!cur.why.includes(why)) cur.why.push(why);
    out.set(t.key, cur);
  };
  for (const t of threads) {
    if (t.state !== "open") continue;
    const own = ownerOf(t);
    if (t.isPr && (isMine(footerOf(t.body), me) || (own && isMine(own.owner, me)))) {
      add(t, "pr");
      for (const c of t.closes) if (c.state === "open") add(c, "closes");
    } else if (!t.isPr && own && isMine(own.owner, me)) {
      add(t, "claimed");
    }
    const block = standingBlock(t, me);
    if (block === "WAITING") add(t, "waiting");
    if (block === "HOLDING") add(t, "holding");
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * The slugs this session writes under: `me.agent` when it is known, and every `Agent:` slug its
 * own footers carry on these threads (matched by the harness session id) — so a control that
 * knows only the session id still knows who a comment is addressed to.
 */
export function slugsOf(threads: Thread[], me: Me): string[] {
  const out = new Set<string>(me.agent ? [me.agent] : []);
  if (me.session) {
    for (const t of threads) {
      for (const c of [...t.comments, ...t.closes.flatMap((x) => x.comments)]) {
        const f = footerOf(c.body);
        if (f.session === me.session && f.agent) out.add(f.agent);
      }
      const f = footerOf(t.body ?? "");
      if (f.session === me.session && f.agent) out.add(f.agent);
    }
  }
  return [...out];
}

export interface InboxEntry {
  key: string;
  id: string;
  login: string;
  /** The `From:` slug, else the footer's `Agent:` slug. */
  from: string;
  verb: string;
  /** The first line of the comment's body, after its header. */
  first: string;
}

/**
 * The comments on the owned set that are addressed `To:` this session and that it has not
 * handled. A comment is handled once this session commented on that thread after it, or once
 * its id is in `read` — the local read marks `inbox --read` keeps beside the ledger. A comment
 * addressed to nobody, or to another session, is never an inbox item: it is read at the wake
 * and needs no answer, so nothing here asks a session to post one.
 */
export function inbox(threads: Thread[], me: Me, read: ReadonlySet<string> = new Set()): InboxEntry[] {
  const slugs = new Set(slugsOf(threads, me));
  if (slugs.size === 0) return [];
  const owned = new Set(ownedSet(threads, me).map((o) => o.key));
  const byKey = new Map<string, Thread>();
  for (const t of threads) {
    byKey.set(t.key, t);
    for (const c of t.closes) if (!byKey.has(c.key)) byKey.set(c.key, c);
  }
  const out: InboxEntry[] = [];
  for (const key of owned) {
    const t = byKey.get(key);
    if (!t) continue;
    let lastMine = -1;
    t.comments.forEach((c, i) => {
      if (isMine(footerOf(c.body), me)) lastMine = i;
    });
    for (const c of t.comments.slice(lastMine + 1)) {
      if (read.has(c.id)) continue;
      const h = parseHeader(c.body);
      if (!h.to.some((t) => slugs.has(t))) continue;
      out.push({
        key,
        id: c.id,
        login: c.login,
        from: h.from || footerOf(c.body).agent,
        verb: h.verb,
        first: bodyLine(c.body).slice(0, 160),
      });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

export interface CloseoutFinding {
  key: string;
  what: "issue-open" | "resolved-missing" | "branch-left" | "still-assigned";
  detail: string;
}

/**
 * What landed work still owes. `merged` are this account's recently MERGED pull requests;
 * `open` are its open threads; `login` is the account. A merged PR of this session owes: each
 * issue it closes CLOSED, a RESOLVED from this session on each of them, and its head branch
 * gone. An open issue still assigned to the account whose claim this session released is
 * still-assigned.
 */
export function closeoutFindings(merged: Thread[], open: Thread[], me: Me, login: string): CloseoutFinding[] {
  const out: CloseoutFinding[] = [];
  for (const pr of merged) {
    if (!pr.isPr || !isMine(footerOf(pr.body), me)) continue;
    if (pr.headBranch) out.push({ key: pr.key, what: "branch-left", detail: `remote branch ${pr.headBranch} still exists` });
    for (const iss of pr.closes) {
      // An issue closed before the PR was opened is a reference, not something the PR resolved:
      // GitHub links it when a closing keyword precedes it ("the closed #N"), and it owes nothing.
      if (iss.state !== "open" && iss.closedEpoch > 0 && iss.closedEpoch < pr.createdEpoch) continue;
      if (iss.state === "open") out.push({ key: iss.key, what: "issue-open", detail: `resolved by merged ${pr.key} but still open` });
      const resolved = iss.comments.some((c) => isMine(footerOf(c.body), me) && parseVerb(c.body) === "RESOLVED");
      if (!resolved) out.push({ key: iss.key, what: "resolved-missing", detail: `no RESOLVED from this session naming merged ${pr.key}` });
    }
  }
  for (const t of open) {
    if (t.isPr || !t.assignees.includes(login) || ownerOf(t)) continue;
    const released = [...t.comments].reverse().find((c) => RELEASES.has(parseVerb(c.body)));
    if (released && isMine(footerOf(released.body), me)) {
      out.push({ key: t.key, what: "still-assigned", detail: "this session released it and the account is still assigned" });
    }
  }
  return out;
}

export type WorkClass = "ready" | "claimed" | "stale-claim" | "blocked";

export interface WorkEntry {
  key: string;
  cls: WorkClass;
  owner: string;
  /** Minutes since the thread last moved. */
  quietMin: number;
  createdEpoch: number;
  title: string;
}

/**
 * Classify the open issues of a work order. ready: no live claim and nobody assigned.
 * blocked: the owner's latest coordination verb is WAITING. stale-claim: claimed, and the
 * thread has not moved for the takeover window. claimed: everything else that has an owner
 * or an assignee. Oldest first.
 */
export function worklist(threads: Thread[], nowEpoch: number): WorkEntry[] {
  return threads
    .filter((t) => !t.isPr && t.state === "open")
    .map((t) => {
      const own = ownerOf(t);
      const quietMin = Math.max(0, Math.floor((nowEpoch - t.updatedEpoch) / 60));
      let cls: WorkClass = "ready";
      if (own || t.assignees.length > 0) {
        const ownerVerbs = own
          ? t.comments.filter((c) => isMine(footerOf(c.body), own.owner)).map((c) => parseVerb(c.body)).filter(Boolean)
          : [];
        if (ownerVerbs.at(-1) === "WAITING") cls = "blocked";
        else if (quietMin >= TAKEOVER_WINDOW_MIN) cls = "stale-claim";
        else cls = "claimed";
      }
      return { key: t.key, cls, owner: own?.owner.agent || t.assignees.join(","), quietMin, createdEpoch: t.createdEpoch, title: t.title };
    })
    .sort((a, b) => a.createdEpoch - b.createdEpoch);
}

// --- reading GitHub ---------------------------------------------------------------------

const epoch = (iso: unknown): number => {
  const n = Date.parse(String(iso ?? ""));
  return Number.isFinite(n) ? Math.floor(n / 1000) : 0;
};

const COMMENTS = `comments(last: 40) { nodes { databaseId author { login } body createdAt } }`;

const THREAD_FIELDS = `
  __typename
  ... on Issue {
    number title body state createdAt updatedAt author { login } repository { nameWithOwner }
    assignees(first: 10) { nodes { login } } labels(first: 30) { nodes { name } }
    ${COMMENTS}
  }
  ... on PullRequest {
    number title body state merged createdAt updatedAt author { login } repository { nameWithOwner }
    assignees(first: 10) { nodes { login } } labels(first: 30) { nodes { name } }
    headRef { name }
    ${COMMENTS}
    closingIssuesReferences(first: 10) { nodes {
      number title body state createdAt updatedAt closedAt author { login } repository { nameWithOwner }
      assignees(first: 10) { nodes { login } } ${COMMENTS} } }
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
    closedEpoch: epoch(n?.closedAt),
    assignees: (n?.assignees?.nodes ?? []).map((a: any) => String(a?.login ?? "")),
    labels: (n?.labels?.nodes ?? []).map((l: any) => String(l?.name ?? "")),
    comments: (n?.comments?.nodes ?? []).map((c: any) => ({
      id: String(c?.databaseId ?? ""),
      login: String(c?.author?.login ?? ""),
      body: String(c?.body ?? ""),
      createdEpoch: epoch(c?.createdAt),
    })),
    closes: (n?.closingIssuesReferences?.nodes ?? []).map((c: any) => toThread(c, false)),
    headBranch: String(n?.headRef?.name ?? ""),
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
      `query($q: String!, $after: String) { search(query: $q, type: ISSUE, first: 100, after: $after) {
         issueCount pageInfo { hasNextPage endCursor } nodes { ${THREAD_FIELDS} } } }`,
      { q: query, after },
      opts,
    );
    const s = data?.search ?? {};
    total = Number(s.issueCount ?? 0);
    for (const n of s.nodes ?? []) {
      if (n?.__typename === "Issue" || n?.__typename === "PullRequest") threads.push(toThread(n, n.__typename === "PullRequest"));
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

/**
 * Every open thread that names this session — the input of `ownedSet` and `inbox`. Many
 * sessions share one account, so the account's threads are not the session's: the search is
 * keyed on the session's own footer text (its slug, else its session id), in bodies and
 * comments.
 */
export async function openThreads(org: string, me: Me, opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const term = (me.agent || me.session).replace(/"/g, "");
  return searchThreads(`org:${org} is:open "${term}" in:body,comments sort:updated-desc`, opts);
}

/** This session's pull requests merged in the last `days` days — the input of `closeoutFindings`. */
export async function mergedThreads(org: string, me: Me, days: number, nowEpoch: number, opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const since = new Date((nowEpoch - days * 86400) * 1000).toISOString().slice(0, 10);
  const term = (me.agent || me.session).replace(/"/g, "");
  return searchThreads(`org:${org} is:pr is:merged "${term}" in:body merged:>=${since} sort:updated-desc`, opts);
}

/** The open issues of a work order: every label must be present. */
export async function labelThreads(scope: string, labels: string[], opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const q = labels.map((l) => `label:"${l.replace(/"/g, "")}"`).join(" ");
  return searchThreads(`${scope} is:issue is:open ${q} sort:created-asc`, opts);
}

/** The six category labels — the partition key that keeps each stale read under the 1000-result search cap. */
export const CATEGORY_LABELS = [
  "category:runtime",
  "category:delivery",
  "category:verification",
  "category:experience",
  "category:governance",
  "category:hygiene",
];

/**
 * Every open issue in scope, partitioned by the category axis: one search per value plus the
 * remainder with every value negated, unioned by key. A single org query is capped at 1000
 * results, so the partition is what makes the read complete; a truncated partition is reported.
 */
export async function openIssueThreads(scope: string, opts: { signal?: AbortSignal } = {}): Promise<SearchResult> {
  const byKey = new Map<string, Thread>();
  let truncated = false;
  const parts = [
    ...CATEGORY_LABELS.map((l) => `label:"${l}"`),
    CATEGORY_LABELS.map((l) => `-label:"${l}"`).join(" "),
  ];
  for (const part of parts) {
    const r = await searchThreads(`${scope} is:issue is:open ${part} sort:created-asc`, opts);
    truncated ||= r.truncated;
    for (const t of r.threads) if (!byKey.has(t.key)) byKey.set(t.key, t);
  }
  return { threads: [...byKey.values()], truncated, total: byKey.size };
}

/** A stale-triage CANDIDATE — never a verdict: the reader confirms the evidence before closing. */
export interface StaleCandidate {
  kind: "fixed" | "superseded" | "obsolete";
  key: string;
  detail: string;
}

/** The marker phrases a thread uses to say its work is already done or went elsewhere. */
const STALE_MARKERS: Array<[StaleCandidate["kind"], RegExp]> = [
  ["fixed", /\balready fixed\b|\bfixed by #?\d+/i],
  ["superseded", /\bsuperseded by\b|\breplaced by\b|\bduplicate of\b|\bduplicated by\b/i],
  ["obsolete", /\bobsolete\b|\bno longer (?:needed|exists|supported|applies|relevant)\b/i],
];

/** The first stale marker in a text, with the line that carried it ("" when none). */
export function staleMarker(text: string): { kind: StaleCandidate["kind"] | ""; phrase: string } {
  for (const line of String(text ?? "").split("\n")) {
    for (const [kind, re] of STALE_MARKERS) {
      if (re.test(line)) return { kind, phrase: line.trim().slice(0, 160) };
    }
  }
  return { kind: "", phrase: "" };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "when", "then", "than", "are",
  "was", "were", "has", "have", "had", "not", "but", "its", "of", "to", "in", "on", "by", "is",
  "be", "as", "at", "or", "we", "you", "our", "their", "can", "will", "should", "must", "all",
  "any", "each", "how", "what", "which", "who", "why",
]);

/** A normalized title's comparable terms: the Conventional Commits prefix, punctuation, short words and stop words removed. */
export function titleTerms(title: string): Set<string> {
  const text = String(title ?? "")
    .replace(/^[A-Za-z]+(?:\([^)]*\))?!?:\s*/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
  return new Set(text.split(" ").filter((w) => w.length >= 4 && !STOP_WORDS.has(w)));
}

/** How alike two titles are: Jaccard over their terms, and containment (the shared terms over the smaller title). */
export function titleSimilarity(a: string, b: string): { jaccard: number; containment: number; shared: number } {
  const A = titleTerms(a);
  const B = titleTerms(b);
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  const union = A.size + B.size - shared;
  const smaller = Math.min(A.size, B.size);
  return { jaccard: union ? shared / union : 0, containment: smaller ? shared / smaller : 0, shared };
}

export interface DuplicatePair {
  a: string;
  b: string;
  jaccard: number;
  containment: number;
  shared: number;
}

/**
 * Near-duplicate open issues from their titles alone: Jaccard >= 0.6, or containment >= 0.85
 * with >= 4 shared terms. A CANDIDATE generator — a shared title shape is not a duplicate.
 */
export function duplicatePairs(threads: Thread[]): DuplicatePair[] {
  const issues = threads.filter((t) => !t.isPr && t.state === "open");
  const pairs: DuplicatePair[] = [];
  for (let i = 0; i < issues.length; i++) {
    for (let j = i + 1; j < issues.length; j++) {
      const s = titleSimilarity(issues[i].title, issues[j].title);
      if (s.jaccard >= 0.6 || (s.containment >= 0.85 && s.shared >= 4)) {
        pairs.push({ a: issues[i].key, b: issues[j].key, ...s });
      }
    }
  }
  return pairs.sort((x, y) => y.jaccard - x.jaccard || y.containment - x.containment || x.a.localeCompare(y.a));
}

/** A merged pull request a thread's timeline cross-references — the evidence a merged fix exists. */
export interface MergedReference {
  prKey: string;
  mergedAt: string;
}

export async function mergedReferences(key: string, opts: { signal?: AbortSignal } = {}): Promise<MergedReference[]> {
  const m = /^([^#\s]+\/[^#\s]+)#(\d+)$/.exec(key);
  if (!m) return [];
  const [owner, repo] = m[1].split("/");
  const { data } = await ghGraphql(
    `query($owner: String!, $repo: String!, $num: Int!) {
       repository(owner: $owner, name: $repo) {
         issue(number: $num) {
           timelineItems(first: 100, itemTypes: [CROSS_REFERENCED_EVENT]) { nodes {
             ... on CrossReferencedEvent { source { ... on PullRequest {
               number merged mergedAt repository { nameWithOwner } } } }
           } }
         }
       }
     }`,
    { owner, repo, num: Number(m[2]) },
    opts,
  );
  const nodes = data?.repository?.issue?.timelineItems?.nodes ?? [];
  const out: MergedReference[] = [];
  for (const n of nodes) {
    const src = n?.source;
    if (!src?.merged) continue;
    out.push({ prKey: `${src.repository?.nameWithOwner ?? ""}#${src.number}`, mergedAt: String(src.mergedAt ?? "") });
  }
  return out;
}

/** Item keys as watch items; a malformed key is dropped (it cannot be one GitHub returned). */
export function toItems(keys: string[]): Item[] {
  return keys.map((k) => parseItem(k)).filter((i): i is Item => i !== null);
}
