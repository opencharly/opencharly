/**
 * lock.ts — one watcher per watch: a single-instance lock keyed on what is watched.
 *
 * The key is a hash of the normalised watch (its items, events and checks), so the same
 * watch armed twice is ONE watcher: a new arm TAKES OVER a live peer (it signals the peer
 * and waits for it to exit), which is how a re-arm REPLACES rather than adds. A peer that
 * will not exit within the grace period is a lock failure (the CLI exits 6). The lock is
 * a pid file in the user runtime dir (`$XDG_RUNTIME_DIR` when set, else `/run/user/<uid>`
 * when it exists, else the system temp dir), removed by its owner on exit. No name begins with
 * `charly-`: charly sweeps that namespace of the temp dir at its start (spec, `proc/cleanup.go`), and
 * nothing holds these files open.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * The lock directory — the SAME directory for every process of this user.
 *
 * A watcher and the stop hook are different processes with different environments: the
 * watcher runs from a session shell that exports XDG_RUNTIME_DIR, the hook may run without
 * it. A directory resolved from the environment alone therefore differs between them, and a
 * live watcher's armed record is invisible to the hook's reader. The resolver is the user's:
 * the explicit override, then XDG_RUNTIME_DIR, then the uid-derived /run/user/<uid> when it
 * exists, then the system temp dir.
 */
export function lockDir(env: Record<string, string | undefined> = process.env): string {
  if (env.GH_WATCH_RUNTIME_DIR) return env.GH_WATCH_RUNTIME_DIR;
  if (env.XDG_RUNTIME_DIR) return env.XDG_RUNTIME_DIR;
  const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
  const userRuntime = uid === undefined ? "" : `/run/user/${uid}`;
  return userRuntime && existsSync(userRuntime) ? userRuntime : tmpdir();
}

/** The lock file for a watch key. */
export function lockPath(key: string, env: Record<string, string | undefined> = process.env): string {
  return join(lockDir(env), `gh-watch-lock-${createHash("sha1").update(key).digest("hex")}.pid`);
}

/**
 * The lock key for a watch: WHO watches and WHAT it watches.
 *
 * Who comes first, and it is the pair — the work slug AND the harness session id. A re-arm by the
 * same session therefore replaces its own watcher, while two sessions that resolve the same work
 * slug each keep theirs: keyed on the slug alone, both compute one key, and each arm takes the
 * other's watcher over by SIGTERM, so neither stays armed.
 */
export function watchKey(
  who: { agent: string; session: string },
  what: { owned: boolean; items: string[]; events: Iterable<string>; workflow: string; check: string },
): string {
  const watching = what.owned ? ["owned"] : what.items.slice().sort();
  return JSON.stringify([who.agent, who.session, ...watching, [...what.events].sort(), what.workflow, what.check]);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Acquire the lock for `key`, taking over a live holder. Returns a release function, or
 * the process id of a live holder that would not exit within `graceMs`.
 */
export async function acquireLock(
  key: string,
  opts: { graceMs?: number; env?: Record<string, string | undefined> } = {},
): Promise<(() => void) | number> {
  const path = lockPath(key, opts.env);
  let holder = 0;
  try {
    holder = Number(readFileSync(path, "utf8").trim());
  } catch {
    holder = 0;
  }
  if (holder > 0 && holder !== process.pid && alive(holder)) {
    try {
      process.kill(holder, "SIGTERM");
    } catch {
      /* it exited between the check and the signal */
    }
    const deadline = Date.now() + (opts.graceMs ?? 5000);
    while (alive(holder) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    if (alive(holder)) return holder;
  }
  writeFileSync(path, `${process.pid}\n`);
  return () => {
    try {
      if (Number(readFileSync(path, "utf8").trim()) === process.pid) rmSync(path, { force: true });
    } catch {
      /* already gone */
    }
  };
}

const ARMED = /^gh-watch-armed-(\d+)\.json$/;

/**
 * Record what THIS watcher is armed over, so anything on the host can answer "is this item
 * watched?" from the watchers themselves instead of from a process listing. Returns the
 * function that removes the record; a record whose process is gone is ignored and removed.
 */
export function recordArmed(items: string[], env: Record<string, string | undefined> = process.env): () => void {
  const path = join(lockDir(env), `gh-watch-armed-${process.pid}.json`);
  writeFileSync(path, JSON.stringify(items) + "\n");
  return () => rmSync(path, { force: true });
}

/** Every item a LIVE watcher on this host is armed over. */
export function armedItems(env: Record<string, string | undefined> = process.env): Set<string> {
  const dir = lockDir(env);
  const out = new Set<string>();
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    const m = ARMED.exec(name);
    if (!m) continue;
    if (!alive(Number(m[1]))) {
      rmSync(join(dir, name), { force: true });
      continue;
    }
    try {
      for (const item of JSON.parse(readFileSync(join(dir, name), "utf8"))) out.add(String(item));
    } catch {
      /* a record being written: its watcher is arming, and the next read sees it */
    }
  }
  return out;
}
