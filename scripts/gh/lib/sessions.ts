/**
 * sessions.ts — the record of which WORK SLUG a harness session runs as.
 *
 * The session id is the harness's gift and the slug is the session's own word: the two are
 * unrelated strings, so a slug has to be remembered somewhere. Remembering it in the PROCESS
 * ENVIRONMENT is what breaks a shared checkout — Claude Code applies one project's
 * `.claude/settings.local.json` `env` block to EVERY session whose project root is that
 * directory, so a slug pinned there becomes the slug of every session on the checkout, and
 * `owned`, `inbox`, the footer and the Stop control all answer for the wrong session.
 *
 * The record is keyed by (harness, session id) and lives in the git directory of the clone that
 * holds the toolset: never tracked, shared by every worktree, and reachable from any directory.
 * A session registers its slug once — any command carrying `--agent` records it — and from then
 * on every hook and tool resolves it from the session id alone.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** A path-safe key for one harness session. */
export function sessionKey(harness: string, session: string): string {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_");
  return `${safe(harness)}__${safe(session)}`;
}

/** Where one session's slug is recorded. */
export function sessionAgentPath(dir: string, harness: string, session: string): string {
  return join(dir, "sessions", `${sessionKey(harness, session)}.json`);
}

/** The slug this harness session registered, or "" when it has not registered one. */
export function readSessionAgent(dir: string, harness: string, session: string): string {
  if (!harness || !session) return "";
  const p = sessionAgentPath(dir, harness, session);
  if (!existsSync(p)) return "";
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8"));
    return typeof parsed?.agent === "string" ? parsed.agent : "";
  } catch {
    return "";
  }
}

/** Record the slug for this harness session. Idempotent; the last word wins. */
export function recordSessionAgent(dir: string, harness: string, session: string, agent: string): void {
  if (!harness || !session || !agent) return;
  const p = sessionAgentPath(dir, harness, session);
  mkdirSync(join(dir, "sessions"), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ harness, session, agent }, null, 2) + "\n");
  renameSync(tmp, p);
}
