/**
 * author.ts — who signs a commit: the address of its author, and no signature beside HOP's.
 *
 * GitHub squashes a pull request under the address it gives the account's commits. When a commit of
 * the pull request has another author address, or names a co-author itself, GitHub puts
 * `Co-authored-by:` below the message. Git reads trailers in the last paragraph alone, so HOP's
 * trailers are then none for git. A pushed commit is never amended, so both are decided before the
 * push: by the `commit-msg` hook, and by `pr-check` and the push hook for the commits that GitHub does not
 * have yet, because git runs no `commit-msg` for a `cherry-pick` or an `am`.
 *
 * No text made here names an address: a commit's message and a log are public.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { ghJson } from "./github.ts";
import { foreignRepoEnv } from "./sessions.ts";

/** The repository whose `main` shows the address GitHub gives an account. */
const RECORD = "opencharly/opencharly";
/** The checkout that holds this toolset. */
const TOOLSET_DIR = new URL(".", import.meta.url).pathname;

const SESSION_LINK = /^[\W_]*(?:[a-z0-9][\w -]*:\s*)?(?:\[[^\]]*\]\()?https:\/\/claude\.ai\/(?:code\/)?session\S*$/i;
const TOOL = "(?:claude(?: code)?|codex|chatgpt(?: dot)?|opencode|pi|deepseek harness|dsh|grok(?: bot)?|copilot|cursor|gemini(?: cli)?)";

/** The signatures AGENTS.md (*AI attribution*) forbids, each a whole line. */
const FOREIGN = [
  /^co-authored-by:.*<[^<>\s]+@[^<>\s]*>/i,
  /^claude-session:\s*\S*$/i,
  SESSION_LINK,
  new RegExp(`^[\\W_]*generated (?:with|by) (?:\\[${TOOL}\\]\\(https?:[^)]*\\)|${TOOL}(?: \\(https?:[^)]*\\))?)[\\W_]*$`, "i"),
];

export const isForeignSignature = (line: string): boolean => FOREIGN.some((f) => f.test(line.trim()));

/** `text` without the foreign signatures, and the kind of each line taken out. */
export function withoutForeign(text: string): { text: string; taken: string[] } {
  const taken: string[] = [];
  const kept = text.split("\n").filter((l) => {
    if (!isForeignSignature(l)) return true;
    taken.push(/^(?:co-authored-by|claude-session):/i.exec(l.trim())?.[0] ?? (SESSION_LINK.test(l.trim()) ? "a link to a session" : "Generated with"));
    return false;
  });
  return taken.length ? { text: `${kept.join("\n").trimEnd()}\n`, taken } : { text, taken };
}

/** The author addresses in the history this clone has of the umbrella's `main`; a shallow clone has a part. */
export function recordedAuthors(cwd: string = TOOLSET_DIR): Set<string> {
  try {
    const log = execFileSync("git", ["log", "--format=%ae", "origin/main"], { cwd, encoding: "utf8", env: foreignRepoEnv(process.env), stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 });
    return new Set(log.toLowerCase().split("\n").filter(Boolean));
  } catch {
    return new Set(); // no such branch here: GitHub decides
  }
}

const commitsOf = (login: string) => `repos/${RECORD}/commits?author=${encodeURIComponent(login)}&per_page=100`;

/** The account that the session's credential belongs to, and the addresses of its squash commits on `main`. */
async function accountOnMain(): Promise<{ login: string; addresses: string[] }> {
  const { login } = await ghJson<{ login: string }>("/user", { once: true });
  const commits = await ghJson<Array<{ committer: { login: string } | null; commit: { author: { email: string } } }>>(`/${commitsOf(login)}`, { once: true });
  return { login, addresses: commits.filter((c) => c.committer?.login === "web-flow").map((c) => c.commit.author.email.toLowerCase()) };
}

/**
 * What is wrong with `address` as a commit's author, or null. An address that `main` has is right.
 * Any other one is wrong for an account that has commits there, and right for a new account, whose
 * address GitHub has not shown yet. An account that cannot be read decides nothing: the error says so.
 */
export async function authorProblem(
  address: string,
  recorded: () => Set<string> = recordedAuthors,
  account: () => Promise<{ login: string; addresses: string[] }> = accountOnMain,
): Promise<string | null> {
  const mine = address.toLowerCase();
  if (recorded().has(mine)) return null;
  const { login, addresses } = await account();
  if (!addresses.length || addresses.includes(mine)) return null;
  return `the author's address is not the one that ${login}'s commits have on main, so GitHub would put 'Co-authored-by:' below HOP's trailers — ` +
    `run: git config user.email "$(gh api '${commitsOf(login)}' --jq 'map(select(.committer.login == "web-flow"))[0].commit.author.email')" (GIT_AUTHOR_EMAIL goes before it where it is set), ` +
    `and make the commit again. Commits made already and not pushed: git rebase --exec 'git commit --amend --no-edit --reset-author' <the commit below them>`;
}

/**
 * What is wrong with the commits that `tip` has and GitHub does not, in HOP's terms: those beyond
 * what this clone tracks of its remotes, beyond `pushed`, what GitHub has of the branch, and beyond
 * `base`. A commit GitHub has keeps its author, because nobody may amend it.
 */
export async function commitProblems(
  worktree: string,
  { base, pushed, tip = "HEAD" }: { base?: string; pushed: string | null; tip?: string },
  problem: (address: string) => Promise<string | null> = authorProblem,
): Promise<string[]> {
  const env = foreignRepoEnv(process.env); // the worktree named decides, not the one a hook runs for
  // A head this clone does not have was pushed from elsewhere, and excludes nothing that is here.
  const here = pushed && spawnSync("git", ["-C", worktree, "cat-file", "-e", `${pushed}^{commit}`], { env }).status === 0 ? [pushed] : [];
  const log = execFileSync("git", ["-C", worktree, "log", "-z", "--format=%h%n%ae%n%B", tip, "--not", "--remotes", ...(base ? [base] : []), ...here], { encoding: "utf8", env, maxBuffer: 1 << 26 });
  const out: string[] = [];
  const judged = new Map<string, string | null>();
  for (const entry of log.split("\0").filter(Boolean)) {
    const [sha, address, ...message] = entry.split("\n");
    if (!judged.has(address)) judged.set(address, await problem(address));
    const why = judged.get(address);
    if (why) out.push(`L3: commit ${sha}: ${why}`);
    const { taken } = withoutForeign(message.join("\n"));
    if (taken.length) out.push(`L3: commit ${sha} carries ${taken.join(" and ")} — nothing but HOP's trailers signs (AGENTS.md, AI attribution); take it out`);
  }
  return out;
}
