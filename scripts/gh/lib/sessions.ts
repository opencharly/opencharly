/**
 * sessions.ts — what a harness session records about itself: its work slug, its model and its
 * parent, the identity HOP's `From:`, footer and trailer block carry (HOP.md sections 2 and 9).
 *
 * The session id is the harness's gift and the slug is the session's own word: the two are
 * unrelated strings, so a slug has to be remembered somewhere, and so does the model, which no
 * harness exports. Remembering either in the PROCESS ENVIRONMENT breaks a shared checkout:
 * Claude Code applies one project's `.claude/settings.local.json` `env` block to EVERY session
 * whose project root is that directory, so a value pinned there becomes every session's.
 *
 * The record is keyed by (harness, session id) and lives in the git directory of the clone that
 * holds the toolset: never tracked, shared by every worktree, and reachable from any directory.
 * A session records its slug and model once — any command carrying `--agent` or `--model`
 * records them — and from then on every hook and tool, the `commit-msg` hook included,
 * resolves them from the session id alone.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isSlug, type Recorded } from "./hop.ts";

/** Where this toolset lives: its clone holds the records, whatever directory a command runs from. */
const TOOLSET_DIR = dirname(fileURLToPath(import.meta.url));

/** The variables by which git names a repository other than the one at the working directory. */
export const GIT_LOCATION_VARS = ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX", "GIT_OBJECT_DIRECTORY"];

/** `env` without them: what git needs to answer about another repository than the one a hook runs for. */
export const foreignRepoEnv = (env: Record<string, string | undefined>): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !GIT_LOCATION_VARS.includes(k)));

/**
 * The state directory: `GH_STATE_DIR`, else `<git common dir>/charly-hop` of the clone that
 * holds this toolset. It is never taken from the working directory or from the repository git
 * names in the environment: a command run from another repository's worktree or a submodule —
 * and the `commit-msg` hook, to which git exports `GIT_DIR` of the repository being committed
 * to — reaches the same records as one run at the umbrella root.
 */
export function stateDir(cwd: string = TOOLSET_DIR, env: Record<string, string | undefined> = process.env): string {
  if (env.GH_STATE_DIR) return env.GH_STATE_DIR;
  const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, encoding: "utf8", env: foreignRepoEnv(env) }).trim();
  return join(common, "charly-hop");
}

/** Write a file atomically: a reader never sees half of it. */
export function writeAtomic(path: string, body: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, path);
}

/** A path-safe key for one harness session. */
export function sessionKey(harness: string, session: string): string {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_");
  return `${safe(harness)}__${safe(session)}`;
}

/** Where one session's record is kept. */
export function sessionPath(dir: string, harness: string, session: string): string {
  return join(dir, "sessions", `${sessionKey(harness, session)}.json`);
}

/** What this harness session recorded, or `{}` when it recorded nothing. */
export function readSession(dir: string, harness: string, session: string): Recorded {
  if (!harness || !session) return {};
  const p = sessionPath(dir, harness, session);
  if (!existsSync(p)) return {};
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8"));
    const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);
    // A name that HOP refuses is nobody's: it holds no session to it.
    return { agent: isSlug(parsed?.agent) ? parsed.agent : undefined, model: str(parsed?.model), parent: str(parsed?.parent) };
  } catch {
    return {};
  }
}

/** Record values for this harness session. Idempotent; a value given replaces the recorded one. */
export function recordSession(dir: string, harness: string, session: string, values: Recorded): void {
  if (!harness || !session) return;
  const next = { ...readSession(dir, harness, session) };
  for (const k of ["agent", "model", "parent"] as const) if (values[k]) next[k] = values[k];
  if (!next.agent && !next.model && !next.parent) return;
  writeAtomic(sessionPath(dir, harness, session), JSON.stringify({ harness, session, ...next }, null, 2) + "\n");
}
