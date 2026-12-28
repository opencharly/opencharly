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
 *               it, or one it awaits to its own ASK or RELINQUISH;
 *   obligations what needs the session now: an unanswered ASK or BLOCK, a RELINQUISH to answer,
 *               a claim that became valid, a lapsed reservation, and what landed work still
 *               owes — a DONE, an open issue, a remote branch;
 *   worklist    the open issues of a work order, each placed on its HOP path, with the calls for
 *               help that stand on it.
 *
 * A session is named by its work SLUG (`From:`) and its harness SESSION id (`Session:`); a
 * message or a trailer block naming either one is this session's. GitHub search only finds the
 * candidate threads — it is not an exact match on `From:` — so ownership is decided here, by
 * parsing.
 */
import {
  buildMessage,
  DESCRIPTION_VERBS,
  duesOn,
  issueState,
  messageProblems,
  openFindings,
  parseTrailerBlock,
  REPLY_MINUTES,
  REQUIRED_FIELDS,
  toPosts,
  utcEpoch,
  VALIDATOR,
  workClass,
  type Due,
  type Field,
  type Member,
  type Message,
  type OpenCall,
  type Post,
  type WorkClass,
} from "./hop.ts";
import { requiresLabels, satisfied } from "./requires.ts";
import { parseItem, searchThreads, type Item, type ReadOptions, type SearchResult, type Thread } from "./thread.ts";

export const DEFAULT_ORG = "opencharly";

/** Who is asking: the work slug and the harness session id (either may be ""). */
export interface Me {
  agent: string;
  session: string;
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
 * section 5) and this one has landed. With `push`, the notice that closed a pull request is left out
 * too: its `ANSWER` links the successor (rule 15), which exists only after a push.
 */
function answerable(t: Thread, push = false): Post[] {
  const posts = postsOf(t);
  return t.state === "merged" || (push && t.isPr && t.state === "closed") ? posts.filter((p) => !(p.msg?.verb === "ASK" && p.msg.from === "pr-validator")) : posts;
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
 * answered since, or a RELINQUISH `To:` an agent that is still reserved for it.
 */
export function awaiting(t: Thread, slug: string, nowEpoch: number, tMin = REPLY_MINUTES): boolean {
  if (!slug) return false;
  const posts = postsOf(t);
  const asked = posts.some(
    (p, i) =>
      p.msg?.verb === "ASK" &&
      p.msg.from === slug &&
      p.msg.to.some((to) => !posts.slice(i + 1).some((q) => q.msg && q.msg.from === to && (q.msg.to.includes(slug) || q.msg.verb === "RELINQUISH" || q.msg.verb === "CLAIM"))),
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
 * the issue itself while still open, and the remote branch while it exists. With `push`, only what
 * a push has to wait for.
 */
export function obligations(open: Thread[], merged: Thread[], me: Me, nowEpoch: number, push = false): Obligation[] {
  const slug = slugOf([...open, ...merged], me);
  const out: Obligation[] = [];
  const seen = new Set<string>();
  const dueOn = (t: Thread, only?: Due["kind"]) => {
    if (seen.has(t.key) || !slug) return;
    seen.add(t.key);
    for (const d of duesOn(t.key, t.body, answerable(t, push), slug, nowEpoch)) if (!only || d.kind === only) out.push({ kind: d.kind, key: t.key, at: d.at, what: d.what });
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
  /** Its `requires:` labels: what the host of its owner must prove. */
  requires: string[];
  /** The calls for help that stand on it now (rule 17). */
  calls: OpenCall[];
}

/** The open issues of a work order, each placed on its HOP path: the ones that call for help first, then the oldest. */
export function worklist(threads: Thread[], nowEpoch: number, tMin = REPLY_MINUTES, proves?: string[]): WorkEntry[] {
  return threads
    .filter((t) => !t.isPr && t.state === "open")
    .map((t) => {
      const posts = postsOf(t);
      const { owner, calls } = issueState(t.body, posts, tMin);
      const requires = requiresLabels(t.labels);
      return {
        key: t.key,
        cls: workClass(t.body, posts, t.landed, nowEpoch, tMin),
        owner,
        createdEpoch: t.createdEpoch,
        title: t.title,
        requires,
        calls: calls.filter((c) => utcEpoch(c.until) > nowEpoch && (!proves || provable(requires, c, proves))),
      };
    })
    .sort((a, b) => Number(b.calls.length > 0) - Number(a.calls.length > 0) || a.createdEpoch - b.createdEpoch);
}

/** One call for help on an open issue. */
export interface HelpCall extends OpenCall {
  key: string;
}

/**
 * Whether a host can answer a call: it proves everything in `Needs:`, and for a `CLAIM` also what the
 * issue `requires:`, which its owner must prove.
 */
export const provable = (requires: string[], c: OpenCall, proves: string[]): boolean =>
  satisfied([...c.needs, ...(c.wants === "CLAIM" ? requires : [])], proves).ok;

/**
 * The calls of a hive's issues that a member can answer: another session's, its host can answer it,
 * and it takes the wanted step. A share is implementation, so it needs `CLAIM`.
 */
export function callsFor(entries: WorkEntry[], me: Member): HelpCall[] {
  return entries.flatMap((e) =>
    e.calls
      .filter((c) => c.from !== me.slug && provable(e.requires, c, me.proves ?? []) && me.takes?.includes(c.wants === "share" ? "CLAIM" : c.wants))
      .map((c) => ({ ...c, key: e.key })),
  );
}

/** The calls a waiting member can answer now, read from the issues of its hive that name the verb. */
export async function helpWanted(org: string, me: Member, nowEpoch: number, opts: ReadOptions = {}): Promise<{ calls: HelpCall[]; found: SearchResult }> {
  if (utcEpoch(me.until) <= nowEpoch) return { calls: [], found: { threads: [], total: 0, truncated: false } }; // its STATUS has ended
  const found = await searchThreads(`org:${org} is:issue is:open label:"${me.hive}" "HELP" "Wants" in:comments`, { landed: true }, opts);
  return { calls: callsFor(worklist(found.threads, nowEpoch), me), found };
}

// --- reading GitHub ---------------------------------------------------------------------

/** The day `days` before `nowEpoch`, as GitHub search takes a date. */
const daysBefore = (nowEpoch: number, days: number): string => new Date((nowEpoch - days * 86400) * 1000).toISOString().slice(0, 10);

/** Two searches as one result. */
const both = (a: SearchResult, b: SearchResult): SearchResult => ({
  threads: [...a.threads, ...b.threads],
  truncated: a.truncated || b.truncated,
  total: a.total + b.total,
});

/** The search term that finds a session's candidate threads: its slug, else its session id. */
function termOf(me: Me): string {
  return (me.agent || me.session).replace(/"/g, "");
}

/** How long a closed thread stays in reach: an answer owed or awaited on it keeps it watched. */
export const CLOSED_DAYS = 14;

/**
 * The threads this session may watch (HOP.md rule 11), the input of `ownedSet` and `obligations`:
 * the open ones that name it, and the closed ones that name it and changed in the last CLOSED_DAYS
 * days, where an ASK it sent or received may still wait for its answer after a DONE closed the
 * issue. Many sessions share one account, so the search is keyed on the session's own header
 * values, never on the account.
 */
export async function inFlightThreads(org: string, me: Me, nowEpoch: number, opts: ReadOptions = {}): Promise<SearchResult> {
  const named = `"${termOf(me)}" in:body,comments`;
  return both(
    await searchThreads(`org:${org} is:open ${named}`, { closes: true }, opts),
    await searchThreads(`org:${org} is:closed ${named} updated:>=${daysBefore(nowEpoch, CLOSED_DAYS)}`, {}, opts),
  );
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
export function ownedGrowth(org: string, me: Me, armedEpoch: number, opts: ReadOptions = {}): (nowEpoch: number) => Promise<Item[]> {
  let wholeEpoch = armedEpoch;
  return async (nowEpoch) => {
    let threads: Thread[];
    if (nowEpoch - wholeEpoch >= FULL_READ_S) {
      ({ threads } = await inFlightThreads(org, me, nowEpoch, opts));
      wholeEpoch = nowEpoch;
    } else {
      const since = new Date((wholeEpoch - INDEX_LAG_S) * 1000).toISOString().slice(0, 19) + "Z";
      ({ threads } = await searchThreads(`org:${org} "${termOf(me)}" in:body,comments updated:>=${since}`, { closes: true }, opts));
    }
    return ownedItems(ownedSet(threads, me, nowEpoch));
  };
}

/**
 * The threads that can owe this session an answer — an `ASK`, `BLOCK` or `RELINQUISH` addressed `To:`
 * it — open, and closed in the last `CLOSED_DAYS` days. It is the push hook's question only, so it
 * reads each thread's comments and nothing beside them.
 */
export async function owedThreads(org: string, me: Me, nowEpoch: number, opts: ReadOptions = {}): Promise<SearchResult> {
  const addressed = `"To: ${termOf(me)}" in:comments`;
  return both(
    await searchThreads(`org:${org} is:open ${addressed}`, {}, opts),
    await searchThreads(`org:${org} is:closed ${addressed} updated:>=${daysBefore(nowEpoch, CLOSED_DAYS)}`, {}, opts),
  );
}

/** This session's pull requests merged in the last `days` days — the input of the close-out obligations. */
export async function mergedThreads(org: string, me: Me, days: number, nowEpoch: number, opts: ReadOptions = {}): Promise<SearchResult> {
  return searchThreads(`org:${org} is:pr is:merged "${termOf(me)}" in:body merged:>=${daysBefore(nowEpoch, days)}`, { closes: true, headBranch: true }, opts);
}

/** The open issues of a work order: every label must be present. */
export async function labelThreads(scope: string, labels: string[], opts: ReadOptions = {}): Promise<SearchResult> {
  const q = labels.map((l) => `label:"${l.replace(/"/g, "")}"`).join(" ");
  return searchThreads(`${scope} is:issue is:open ${q}`, { landed: true }, opts);
}

/** The watch set as watch items, keeping which of them are settled. */
export function ownedItems(owned: OwnedItem[]): Item[] {
  return owned.flatMap((o) => toItems([o.key]).map((i) => ({ ...i, ...(o.settled ? { settled: true } : {}) })));
}

/** Item keys as watch items; a malformed key is dropped (it cannot be one GitHub returned). */
export function toItems(keys: string[]): Item[] {
  return keys.map((k) => parseItem(k)).filter((i): i is Item => i !== null);
}

/**
 * The verbs that belong on an issue, and the ones that judge a pull request head (HOP.md
 * sections 4, 5). An RCA belongs on either: the gate's no-verdict notice is one on a pull request.
 */
const ISSUE_VERBS = new Set(["SPIKE", "PLAN", "CLAIM", "RELINQUISH", "DONE", "HELP"]);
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
 * pull request's author; a CLAIM without a PLAN, over a live owner or a reservation; a RELINQUISH
 * or DONE from a non-owner; a PLAN over an owner; a SPIKE without an RCA; an ANSWER to the
 * validator that leaves a finding open. The CLI and every in-process binding post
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
  if (msg.verb === "HELP" && thread.state !== "open") return { problems: [`a HELP ends when its issue closes (HOP.md rule 17), and ${key} is ${thread.state}`] };
  // On a closed pull request the ANSWER links the successor, and disposes of no findings (rule 15).
  if (thread.isPr && thread.state === "open" && msg.verb === "ANSWER" && !msg.stance && msg.to.includes(VALIDATOR)) {
    const open = openFindings(postsOf(thread), msg.from, msg.body);
    if (open.length) return { problems: [`this ANSWER leaves findings of the BLOCK open: ${open.join(", ")} (HOP.md rule 13). Give each a line that begins "N. Fixed at <commit>", "N. Fixed in the description" or "N. Refuted: <evidence>"`] };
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
