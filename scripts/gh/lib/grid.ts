/**
 * grid.ts — the demand grid read (DGM.md §4–§6).
 *
 * d, s, coverage, width and the clean rate for one wave, computed from the tracker
 * alone: no store, no schema. The fields are the ones DGM.md §6 names; the classes are
 * the *Repo classes and naming* mandate's, with the umbrella and the product-and-tooling
 * repositories each a class of their own (ORG.md, the class table). The HOP judgement is
 * `parseMessage`'s, so the read and `cli.ts comment` agree on what a message is.
 *
 * The read is each pinned repository's issues filed in the wave, with their labels and their
 * timeline (the pull requests that name them, and a reopening), and, for the served ones, the
 * comments of the issue and of those pull requests.
 */
import { readFileSync } from "node:fs";
import { parseMessage, REPLY_MINUTES } from "./hop.ts";
import { commentOf, inLanes, restList } from "./thread.ts";
import { reviewClassOf } from "./watch.ts";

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
}

/** One issue filed in the wave, with what the grid judges it by. */
export interface GridIssue {
  repo: string;
  number: number;
  category: string;
  createdAt: string;
  closedAt: string | null;
  reopened: boolean;
  pullRequests: GridPullRequest[];
  comments: GridComment[];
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
  populated: number;
  coverage: number;
  width: number;
  cleanRate: number;
  cells: Record<string, GridCell>;
}

/** The class sets of ORG.md's class table, which the mandate makes mechanical. */
export const CORE_REPOS = new Set(["charly", "charly-lib", "docs", "marketplace", "sdk", "spec"]);
export const PRODUCT_REPOS = new Set([
  "Qwen3-TTS", "charly-streamer", "clawsweeper", "crabbox", "crabhelm",
  ".github", "gst-wayland-display", "openclaw", "openclaw-enterprise",
  "openclaw-plugin", "pixelflux",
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
  ["asset-", "data"],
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
  bareRelinquish: boolean;
}

/**
 * Judge one thread's HOP messages for the clean rule: a `BLOCK` by the gate's account
 * disqualifies the round, a bare `RELINQUISH` disqualifies it, and an addressed `RELINQUISH`
 * that its target neither `CLAIM`ed within Time nor declined is the same as a bare one.
 * A declined address (an `ANSWER` that does not claim) counts as bare, as DGM.md states.
 */
export function judgeThread(comments: GridComment[]): ThreadVerdict {
  const msgs = comments
    .map((c) => ({ m: parseMessage(c.body, {}), c }))
    .filter((x) => x.m !== null)
    .sort((a, b) => Date.parse(a.c.createdAt) - Date.parse(b.c.createdAt));
  let blocked = false;
  let bareRelinquish = false;
  for (let i = 0; i < msgs.length; i++) {
    const { m, c } = msgs[i] as { m: NonNullable<ReturnType<typeof parseMessage>>; c: GridComment };
    // The verdict is the gate's — its account and `From: pr-validator` — read by the engine's one
    // test for it, so the grid and the watcher agree on what a verdict is (DGM.md §6).
    if (reviewClassOf({ login: c.author, msg: m }) === "BLOCK") blocked = true;
    if (m.verb !== "RELINQUISH") continue;
    if (m.to.length === 0) {
      bareRelinquish = true;
      continue;
    }
    // An addressed RELINQUISH is a hand-over only when its target CLAIMed within Time;
    // a decline or an expiry is a bare one (DGM.md §5). The target is the agent slug a
    // message's `From:` names, never the login that posted it (HOP.md section 2).
    const limit = Date.parse(c.createdAt) / 1000 + REPLY_MINUTES * 60;
    const answered = msgs.some(
      (x) => x !== msgs[i] && m.to.includes(x.m!.from) && Date.parse(x.c.createdAt) / 1000 <= limit && (x.m!.verb === "CLAIM" || x.m!.verb === "ANSWER"),
    );
    if (!answered) {
      bareRelinquish = true;
    } else {
      const claimed = msgs.some((x) => m.to.includes(x.m!.from) && x.m!.verb === "CLAIM" && Date.parse(x.c.createdAt) / 1000 <= limit);
      if (!claimed) bareRelinquish = true;
    }
  }
  return { blocked, bareRelinquish };
}

/** Judge one issue: served, and clean when every clean condition holds. */
export function judgeIssue(issue: GridIssue): { served: boolean; clean: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const prs = issue.pullRequests.filter(aimed);
  const merged = prs.filter((p) => p.mergedAt);
  if (issue.reopened) reasons.push("the issue was reopened");
  if (merged.some((p) => p.title.startsWith("Revert"))) reasons.push("a merged revert names it");
  if (!isServed(issue)) return { served: false, clean: false, reasons };

  const byRepo = new Map<string, number>();
  for (const p of prs) byRepo.set(p.repo, (byRepo.get(p.repo) ?? 0) + 1);
  if ([...byRepo.values()].some((n) => n > 1)) reasons.push("a repository carries a second attempt");
  if (prs.some((p) => !p.mergedAt)) reasons.push("a pull request aimed at it did not merge");
  const prThread = judgeThread(prs.flatMap((p) => p.comments));
  if (prThread.blocked) reasons.push("a BLOCK precedes the PASS in a round");
  if (prThread.bareRelinquish) reasons.push("a bare RELINQUISH on a pull request");
  const issueThread = judgeThread(issue.comments);
  if (issueThread.bareRelinquish) reasons.push("a bare RELINQUISH on the issue");
  // A CLAIM that HOP voided never reaches the tracker: `cli.ts comment` refuses it, so
  // there is nothing to see here for that clause.
  return { served: true, clean: reasons.length === 0, reasons };
}

/** Fold the wave's issues into the cells and the shares. */
export function summarise(issues: GridIssue[], since: string, until: string, repos: number): GridSummary {
  const cells: Record<string, GridCell> = {};
  let served = 0;
  let clean = 0;
  for (const issue of issues) {
    const key = `${repoClass(issue.repo)}×${issue.category}`;
    const cell = (cells[key] ??= { d: 0, s: 0 });
    cell.d++;
    const v = judgeIssue(issue);
    if (!v.served) continue;
    cell.s++;
    served++;
    if (v.clean) clean++;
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

/** One repository's issues filed in the wave, as REST lists them. */
export async function filedIn(repo: string, since: string, until: string): Promise<any[]> {
  const rows = await restList(`/repos/${repo}/issues?state=all&since=${since}`, {});
  return rows.filter((i) => !i.pull_request && i.created_at >= since && i.created_at < until);
}

/** One filed issue with what its timeline says, and without its comments. */
export async function gridIssue(repo: string, issue: any): Promise<GridIssue> {
  const timeline = await restList(`/repos/${repo}/issues/${issue.number}/timeline`, {});
  const labels: string[] = issue.labels.map((l: any) => l.name);
  return {
    repo,
    number: issue.number,
    category: labels.find((l) => l.startsWith("category:"))?.slice("category:".length) ?? "uncategorised",
    createdAt: issue.created_at,
    closedAt: issue.closed_at,
    reopened: timeline.some((e) => e.event === "reopened"),
    pullRequests: timeline
      // A pull request in a repository the account cannot read comes without one, and is no service it can judge.
      .filter((e) => e.event === "cross-referenced" && e.source?.issue?.pull_request && e.source.issue.repository)
      .map(({ source: { issue: pr } }) => ({
        repo: pr.repository.full_name,
        number: pr.number,
        title: pr.title,
        mergedAt: pr.pull_request.merged_at,
        comments: [],
      })),
    comments: [],
  };
}

/** Every comment of one issue or pull request. */
export async function commentsOf(repo: string, number: number): Promise<GridComment[]> {
  const rows = await restList(`/repos/${repo}/issues/${number}/comments`, {});
  return rows.map((c) => {
    const { body, login } = commentOf(c);
    return { body, author: login, createdAt: c.created_at };
  });
}

/** Read the grid over the wave: every pinned repository, then the cells and the shares. */
export async function readGrid(opts: { since: string; until: string; root: string }): Promise<{ summary: GridSummary; issues: GridIssue[] }> {
  const repos = parsePinnedRepos(readFileSync(`${opts.root}/.gitmodules`, "utf8"));
  const filed = await inLanes(repos, async (repo) => (await filedIn(repo, opts.since, opts.until)).map((issue) => ({ repo, issue })));
  const issues = await inLanes(filed.flat(), ({ repo, issue }) => gridIssue(repo, issue));
  // Only a served issue is judged clean or not, so only its threads are read.
  await inLanes(issues.filter(isServed), async (issue) => {
    issue.comments = await commentsOf(issue.repo, issue.number);
    for (const pr of issue.pullRequests.filter(aimed)) pr.comments = await commentsOf(pr.repo, pr.number);
  });
  return { summary: summarise(issues, opts.since, opts.until, repos.length), issues };
}
