/**
 * grid.ts — the demand grid read (DGM.md §4–§6).
 *
 * d, s, coverage, width and the clean rate for one wave, computed from the tracker
 * alone: no store, no schema. The fields are the ones DGM.md §6 names; the classes are
 * the *Repo classes and naming* mandate's, with the umbrella and the product-and-tooling
 * repositories each a class of their own (ORG.md, the class table). The HOP judgement is
 * `parseMessage`'s, so the read and `cli.ts comment` agree on what a message is.
 *
 * The read is one GraphQL query per pinned repository: its issues filed in the wave with
 * their labels, their cross-referenced pull requests, the comments those pull requests and
 * the issue carry, and the timeline's reopen events.
 */
import { readFileSync } from "node:fs";
import { ghGraphql } from "./github.ts";
import { parseMessage, accountSlug, VALIDATOR, REPLY_MINUTES } from "./hop.ts";

/** One comment, as the grid judges it. */
export interface GridComment {
  body: string;
  author: string;
  createdAt: string;
}

/** One pull request a timeline cross-reference named. */
export interface GridPullRequest {
  repo: string;
  number: number;
  title: string;
  mergedAt: string | null;
  comments: GridComment[];
  commentsTruncated: boolean;
}

/** One issue filed in the wave, with what the grid judges it by. */
export interface GridIssue {
  repo: string;
  number: number;
  category: string;
  state: string;
  createdAt: string;
  closedAt: string | null;
  reopened: boolean;
  pullRequests: GridPullRequest[];
  comments: GridComment[];
  commentsTruncated: boolean;
}

/** One cell's demand and served counts. */
export interface GridCell {
  d: number;
  s: number;
}

/** The shares over the whole grid. */
export interface GridSummary {
  since: string;
  until: string;
  repos: number;
  issues: number;
  served: number;
  clean: number;
  /** Served issues whose thread could not be read in full (a page cap was hit). */
  incomplete: number;
  populated: number;
  coverage: number;
  width: number;
  cleanRate: number;
  cells: Record<string, GridCell>;
}

/** The class sets of ORG.md's class table, which the mandate makes mechanical. */
export const CORE_REPOS = new Set(["charly", "charly-lib", "docs", "marketplace", "sdk", "spec"]);
export const PRODUCT_REPOS = new Set([
  "Qwen3-TTS", "action-review", "charly-streamer", "clawsweeper", "crabbox", "crabhelm",
  ".github", "gst-wayland-display", "lobster", "openclaw", "openclaw-enterprise", "pixelflux",
]);
const PREFIX_CLASS: ReadonlyArray<readonly [string, string]> = [
  ["distro-", "distro"],
  ["charly-", "package"],
  ["pkg-", "package"],
  ["layer-", "layer"],
  ["plugin-", "plugin"],
  ["pod-", "pod"],
  ["vm-", "vm"],
  ["box-", "box"],
  ["cloud-", "cloud"],
  ["assets-", "data"],
];

/**
 * The class of a repository, by the *Repo classes and naming* mandate: the umbrella is a
 * class of its own, the bare core/contract names are `core`, the product-and-tooling set is
 * `product`, and every other name takes the class its prefix states.
 */
export function repoClass(repo: string): string {
  const name = repo.split("/")[1] ?? repo;
  if (name === "opencharly") return "umbrella";
  if (CORE_REPOS.has(name)) return "core";
  if (PRODUCT_REPOS.has(name)) return "product";
  for (const [prefix, cls] of PREFIX_CLASS) if (name.startsWith(prefix)) return cls;
  return "product";
}

/** The pinned repositories, read from `.gitmodules` (owner/repo, sorted). */
export function parsePinnedRepos(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/^\s*url\s*=\s*https:\/\/github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\s*$/gm)) {
    out.add(`${m[1]}/${m[2]}`);
  }
  return [...out].sort();
}

/** A cross-referenced pull request that only follows a producer is not aimed at the issue. */
export function aimed(pr: GridPullRequest): boolean {
  return !/^(?:chore|build|docs)\(pins\)/.test(pr.title);
}

/** True when a merged, aimed pull request serves the issue (DGM.md §4). */
export function isServed(issue: GridIssue): boolean {
  const merged = issue.pullRequests.filter(aimed).filter((p) => p.mergedAt);
  return issue.closedAt !== null && merged.length > 0 && !issue.reopened && !merged.some((p) => p.title.startsWith("Revert"));
}

interface ThreadVerdict {
  blocked: boolean;
  bareRelease: boolean;
  truncated: boolean;
}

/**
 * Judge one thread's HOP messages for the clean rule: a `BLOCK` by the gate's account
 * disqualifies the round, a bare `RELEASE` disqualifies it, and an addressed `RELEASE`
 * that its target neither `CLAIM`ed within Time nor declined is the same as a bare one.
 * A declined address (an `ANSWER` that does not claim) counts as bare, as DGM.md states.
 */
export function judgeThread(comments: GridComment[]): ThreadVerdict {
  const msgs = comments
    .map((c) => ({ m: parseMessage(c.body, {}), c, who: accountSlug(c.author) }))
    .filter((x) => x.m !== null)
    .sort((a, b) => Date.parse(a.c.createdAt) - Date.parse(b.c.createdAt));
  let blocked = false;
  let bareRelease = false;
  for (let i = 0; i < msgs.length; i++) {
    const { m, c, who } = msgs[i] as { m: NonNullable<ReturnType<typeof parseMessage>>; c: GridComment; who: string };
    if (m.verb === "BLOCK" && who === VALIDATOR) blocked = true;
    if (m.verb !== "RELEASE") continue;
    if (m.to.length === 0) {
      bareRelease = true;
      continue;
    }
    // An addressed RELEASE is a hand-over only when its target CLAIMed within Time;
    // a decline or an expiry is a bare one (DGM.md §5).
    const limit = Date.parse(c.createdAt) / 1000 + REPLY_MINUTES * 60;
    const answered = msgs.some(
      (x) => x !== msgs[i] && m.to.includes(x.who) && Date.parse(x.c.createdAt) / 1000 <= limit && (x.m!.verb === "CLAIM" || x.m!.verb === "ANSWER"),
    );
    if (!answered) {
      bareRelease = true;
    } else {
      const claimed = msgs.some((x) => m.to.includes(x.who) && x.m!.verb === "CLAIM" && Date.parse(x.c.createdAt) / 1000 <= limit);
      if (!claimed) bareRelease = true;
    }
  }
  return { blocked, bareRelease, truncated: false };
}

/** Judge one issue: served, and clean when every clean condition holds. */
export function judgeIssue(issue: GridIssue): { served: boolean; clean: boolean; reasons: string[]; incomplete: boolean } {
  const reasons: string[] = [];
  const prs = issue.pullRequests.filter(aimed);
  const merged = prs.filter((p) => p.mergedAt);
  if (issue.reopened) reasons.push("the issue was reopened");
  if (merged.some((p) => p.title.startsWith("Revert"))) reasons.push("a merged revert names it");
  const served = issue.closedAt !== null && merged.length > 0 && !issue.reopened && !merged.some((p) => p.title.startsWith("Revert"));
  if (!served) return { served: false, clean: false, reasons, incomplete: false };

  const incomplete = issue.commentsTruncated || prs.some((p) => p.commentsTruncated);
  const byRepo = new Map<string, number>();
  for (const p of prs) byRepo.set(p.repo, (byRepo.get(p.repo) ?? 0) + 1);
  if ([...byRepo.values()].some((n) => n > 1)) reasons.push("a repository carries a second attempt");
  if (prs.some((p) => !p.mergedAt)) reasons.push("a pull request aimed at it did not merge");
  const prThread = judgeThread(prs.flatMap((p) => p.comments));
  if (prThread.blocked) reasons.push("a BLOCK precedes the PASS in a round");
  if (prThread.bareRelease) reasons.push("a bare RELEASE on a pull request");
  const issueThread = judgeThread(issue.comments);
  if (issueThread.bareRelease) reasons.push("a bare RELEASE on the issue");
  // A CLAIM that HOP voided never reaches the tracker: `cli.ts comment` refuses it, so
  // there is nothing to see here for that clause.
  return { served: true, clean: reasons.length === 0, reasons, incomplete };
}

/** Fold the wave's issues into the cells and the shares. */
export function summarise(issues: GridIssue[], since: string, until: string, repos: number): GridSummary {
  const cells: Record<string, GridCell> = {};
  let served = 0;
  let clean = 0;
  let incomplete = 0;
  for (const issue of issues) {
    const key = `${repoClass(issue.repo)}×${issue.category}`;
    const cell = (cells[key] ??= { d: 0, s: 0 });
    cell.d++;
    const v = judgeIssue(issue);
    if (!v.served) continue;
    cell.s++;
    served++;
    if (v.clean) clean++;
    if (v.incomplete) incomplete++;
  }
  const populated = Object.keys(cells).length;
  const sumD = Object.values(cells).reduce((n, c) => n + c.d, 0);
  const sumS = Object.values(cells).reduce((n, c) => n + c.s, 0);
  const wide = Object.values(cells).filter((c) => c.s / c.d >= 0.5).length;
  return {
    since,
    until,
    repos,
    issues: issues.length,
    served,
    clean,
    incomplete,
    populated,
    coverage: sumD > 0 ? round(sumS / sumD) : 0,
    width: populated > 0 ? round(wide / populated) : 0,
    cleanRate: served > 0 ? round(clean / served) : 0,
    cells,
  };
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** The current ISO week in UTC, as [Monday 00:00Z, the next Monday 00:00Z). */
export function currentWave(now = new Date()): { since: string; until: string } {
  const day = (now.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day));
  const next = new Date(monday.getTime() + 7 * 24 * 3600 * 1000);
  return { since: monday.toISOString().replace(/\.\d{3}Z$/, "Z"), until: next.toISOString().replace(/\.\d{3}Z$/, "Z") };
}

const QUERY = `query($owner: String!, $name: String!, $since: DateTime!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 100, after: $after, states: [OPEN, CLOSED], filterBy: {since: $since}, orderBy: {field: CREATED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number state closedAt createdAt
        labels(first: 20) { nodes { name } }
        timelineItems(first: 100, itemTypes: [CROSS_REFERENCED_EVENT, REOPENED_EVENT]) {
          pageInfo { hasNextPage }
          nodes {
            __typename
            ... on CrossReferencedEvent {
              source {
                ... on PullRequest {
                  number state mergedAt title
                  repository { nameWithOwner }
                }
              }
            }
          }
        }
      }
    }
  }
}`;

const COMMENT_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issueOrPullRequest(number: $number) {
      ... on Issue { comments(first: 100) { pageInfo { hasNextPage } nodes { body createdAt author { login } } } }
      ... on PullRequest { comments(first: 100) { pageInfo { hasNextPage } nodes { body createdAt author { login } } } }
    }
  }
}`;

interface ReadOptions {
  since: string;
  until: string;
  root: string;
  parallel?: number;
  signal?: AbortSignal;
}

function commentsOf(conn: any): { comments: GridComment[]; truncated: boolean } {
  const nodes: any[] = conn?.nodes ?? [];
  return {
    comments: nodes.map((c) => ({ body: String(c.body ?? ""), author: String(c.author?.login ?? ""), createdAt: String(c.createdAt ?? "") })),
    truncated: Boolean(conn?.pageInfo?.hasNextPage),
  };
}

/** Read one repository's issues filed in the wave. */
export async function readRepo(repo: string, since: string, signal?: AbortSignal): Promise<GridIssue[]> {
  const [owner, name] = repo.split("/");
  const out: GridIssue[] = [];
  let after: string | null = null;
  do {
    const { data } = await ghGraphql(QUERY, { owner, name, since, after }, { signal });
    const conn = data?.repository?.issues;
    if (!conn) throw new Error(`grid: no issues connection for ${repo}`);
    for (const node of conn.nodes ?? []) {
      const labels: string[] = (node.labels?.nodes ?? []).map((l: any) => String(l.name));
      const category = labels.find((l) => l.startsWith("category:"))?.slice("category:".length) ?? "uncategorised";
      const timeline: any[] = node.timelineItems?.nodes ?? [];
      const pullRequests: GridPullRequest[] = timeline
        .filter((e) => e !== null && e.__typename === "CrossReferencedEvent" && e.source && e.source.number !== undefined)
        .map((e) => ({
          repo: String(e.source.repository?.nameWithOwner ?? repo),
          number: Number(e.source.number),
          title: String(e.source.title ?? ""),
          mergedAt: e.source.mergedAt ?? null,
          comments: [],
          commentsTruncated: false,
        }));
      out.push({
        repo,
        number: Number(node.number),
        category,
        state: String(node.state ?? ""),
        createdAt: String(node.createdAt ?? ""),
        closedAt: node.closedAt ?? null,
        reopened: timeline.some((e) => e !== null && e.__typename === "ReopenedEvent"),
        pullRequests,
        comments: [],
        commentsTruncated: Boolean(node.timelineItems?.pageInfo?.hasNextPage),
      });
    }
    after = conn.pageInfo?.hasNextPage ? conn.pageInfo.endCursor : null;
  } while (after);
  return out;
}

/** Read the grid over the wave: every pinned repository, then the cells and the shares. */
export async function readGrid(opts: ReadOptions): Promise<{ summary: GridSummary; issues: GridIssue[] }> {
  const text = readFileSync(`${opts.root}/.gitmodules`, "utf8");
  const repos = parsePinnedRepos(text);
  const parallel = Math.max(1, opts.parallel ?? 4);
  const issues: GridIssue[] = [];
  let index = 0;
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (index < repos.length) {
        const repo = repos[index++];
        const list = await readRepo(repo, opts.since, opts.signal);
        for (const issue of list) {
          if (issue.createdAt >= opts.since && issue.createdAt < opts.until) issues.push(issue);
        }
      }
    }),
  );
  // The clean rate judges HOP messages, so a served issue's thread and its pull requests'
  // threads are read in a second, small query each — the one query per repository above
  // would otherwise carry every comment in the wave and time out.
  const cache = new Map<string, { comments: GridComment[]; truncated: boolean }>();
  const thread = async (repo: string, number: number) => {
    const key = `${repo}#${number}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const [owner, name] = repo.split("/");
    const { data } = await ghGraphql(COMMENT_QUERY, { owner, name, number }, { signal: opts.signal });
    const value = commentsOf(data?.repository?.issueOrPullRequest?.comments);
    cache.set(key, value);
    return value;
  };
  const toJudge = issues.filter((i) => i.closedAt !== null && i.pullRequests.some((p) => aimed(p) && p.mergedAt));
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      while (toJudge.length) {
        const issue = toJudge.shift();
        if (!issue) return;
        const own = await thread(issue.repo, issue.number);
        issue.comments = own.comments;
        issue.commentsTruncated = issue.commentsTruncated || own.truncated;
        for (const pr of issue.pullRequests) {
          if (!aimed(pr)) continue;
          const t = await thread(pr.repo, pr.number);
          pr.comments = t.comments;
          pr.commentsTruncated = t.truncated;
        }
      }
    }),
  );
  return { summary: summarise(issues, opts.since, opts.until, repos.length), issues };
}
