/**
 * answers.ts — GitHub's answers to REST reads, kept on disk with the `ETag` each one carried.
 *
 * GitHub counts a read against the account's hourly quota unless its answer is `304 Not Modified`,
 * and it answers that when the request names the `ETag` of what the reader has. So the next read of
 * the same path, by any session of this host, asks only whether the answer changed.
 *
 * An answer is never used without asking: this is no cache with an age, and a reader always gets
 * what GitHub has now. The answers hold what the token could read, so they are private to the user
 * and apart for each token.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";

export interface Answer {
  etag: string;
  body: string;
}

/** An answer nobody asked for in this many days is removed: a closed thread is in reach for as long. */
export const KEEP_DAYS = 14;

const DAY_MS = 86_400_000;

/**
 * Where the answers are: `$XDG_CACHE_HOME/charly-hop`, else `~/.cache/charly-hop`; a relative
 * `XDG_CACHE_HOME` counts as unset, as the XDG specification says. The tools have a directory of their own, because `charly`'s cache root holds its one store and nothing else (D-STORE-3).
 */
export function answersDir(env: Record<string, string | undefined> = process.env): string {
  const cache = env.XDG_CACHE_HOME ?? "";
  return join(isAbsolute(cache) ? cache : join(homedir(), ".cache"), "charly-hop");
}

/** The file of one token's answer to one URL. The name is a digest, so it shows neither. */
export function answerFile(token: string, url: string, dir = answersDir()): string {
  return join(dir, `${createHash("sha256").update(`${token}\n${url}`).digest("hex")}.json`);
}

/** The answer kept in a file, or null: there is none, or a crash cut it short. */
export async function keptAnswer(file: string): Promise<Answer | null> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (err: any) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
  let a: any;
  try {
    a = JSON.parse(text);
  } catch {
    return null;
  }
  return typeof a?.etag === "string" && typeof a?.body === "string" ? { etag: a.etag, body: a.body } : null;
}

/** Keep an answer, whole or not at all: a reader beside this one sees the old file or the new one. */
export async function keepAnswer(file: string, answer: Answer): Promise<void> {
  const dir = dirname(file);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await dropUnread(dir);
  const part = `${file}.${randomUUID()}`;
  await writeFile(part, JSON.stringify(answer), { mode: 0o600 });
  await rename(part, file);
}

/** Note that an answer is still in use; once a day is enough for `KEEP_DAYS`. */
export async function markRead(file: string, nowMs = Date.now()): Promise<void> {
  const now = new Date(nowMs);
  try {
    if (nowMs - (await stat(file)).mtimeMs > DAY_MS) await utimes(file, now, now);
  } catch (err: any) {
    if (err?.code !== "ENOENT") throw err; // another session removed it
  }
}

const swept = new Set<string>();

/** Remove the answers unread for `KEEP_DAYS`, once in a process. */
async function dropUnread(dir: string): Promise<void> {
  if (swept.has(dir)) return;
  swept.add(dir);
  await removeUnread(dir, Date.now());
}

/** Remove the answers of `dir` that nobody read in the `KEEP_DAYS` before `nowMs`. */
export async function removeUnread(dir: string, nowMs: number): Promise<void> {
  for (const name of await readdir(dir)) {
    const file = join(dir, name);
    try {
      if (nowMs - (await stat(file)).mtimeMs > KEEP_DAYS * DAY_MS) await rm(file, { force: true });
    } catch (err: any) {
      if (err?.code !== "ENOENT") throw err; // another session removed it
    }
  }
}
