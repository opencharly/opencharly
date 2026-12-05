/**
 * ledger.ts — the session ledger as a file, for every harness.
 *
 * The ledger is the durable list of what a session has in flight (AGENTS.md "The factory
 * loop"). A harness with a durable todo primitive may keep it there; this file-backed ledger
 * is the same contract for a harness without one, and it is what the stop and session-start
 * controls read. It is keyed by the WORK SLUG, so a resumed session finds its predecessor's
 * ledger, and it lives in the git directory of the clone that holds this toolset: never tracked, shared by
 * every worktree, and the same whatever directory a command runs from.
 *
 * An interruption is an ADDITION: `add` and `reconcile` only append or update; nothing here
 * replaces the list.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface LedgerEntry {
  id: number;
  text: string;
  /** `owner/repo#num` when the entry tracks a GitHub item ("" otherwise). */
  item: string;
  /** open | done */
  state: "open" | "done";
}

export interface Ledger {
  agent: string;
  entries: LedgerEntry[];
  /**
   * The ids of the comments addressed to this session that it has read and that need no
   * answer (`inbox --read`). Reading is recorded here, never as a comment on GitHub.
   */
  read: string[];
}

/** Where this toolset lives: its clone holds the ledger, whatever directory a command runs from. */
const TOOLSET_DIR = dirname(fileURLToPath(import.meta.url));

/**
 * The ledger directory: `GH_LEDGER_DIR`, else `<git common dir>/charly-ledger` of the clone that
 * holds this toolset. It is never taken from the working directory: a command run from another
 * repository's worktree or a submodule reaches the same ledger as one run at the umbrella root.
 */
export function ledgerDir(cwd: string = TOOLSET_DIR, env: Record<string, string | undefined> = process.env): string {
  if (env.GH_LEDGER_DIR) return env.GH_LEDGER_DIR;
  const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, encoding: "utf8" }).trim();
  return join(common, "charly-ledger");
}

export function ledgerPath(dir: string, agent: string): string {
  return join(dir, `${agent.replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
}

export function readLedger(dir: string, agent: string): Ledger {
  const p = ledgerPath(dir, agent);
  if (!existsSync(p)) return { agent, entries: [], read: [] };
  const parsed = JSON.parse(readFileSync(p, "utf8"));
  return {
    agent,
    entries: Array.isArray(parsed?.entries) ? parsed.entries : [],
    read: Array.isArray(parsed?.read) ? parsed.read.map(String) : [],
  };
}

/**
 * Write a file atomically: a reader never sees a half-written one. One implementation, for every
 * state file this toolset keeps.
 */
export function writeAtomic(path: string, body: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, body);
  renameSync(tmp, path);
}

/** Write atomically: a reader never sees a half-written ledger. */
export function writeLedger(dir: string, ledger: Ledger): void {
  writeAtomic(ledgerPath(dir, ledger.agent), JSON.stringify(ledger, null, 2) + "\n");
}

/**
 * Append an open entry. An open entry with the same text and item is kept, not duplicated, so a
 * repeated add is idempotent. Two different steps on one GitHub item are two entries.
 */
export function addEntry(ledger: Ledger, text: string, item = ""): LedgerEntry {
  const existing = ledger.entries.find((e) => e.state === "open" && e.item === item && e.text === text);
  if (existing) return existing;
  const entry: LedgerEntry = { id: ledger.entries.reduce((m, e) => Math.max(m, e.id), 0) + 1, text, item, state: "open" };
  ledger.entries.push(entry);
  return entry;
}

/** Mark an entry done by id; returns it, or null when no open entry has that id. */
export function doneEntry(ledger: Ledger, id: number): LedgerEntry | null {
  const e = ledger.entries.find((x) => x.id === id && x.state === "open");
  if (!e) return null;
  e.state = "done";
  return e;
}

/**
 * Bring the ledger in line with what the session owns on GitHub: every owned item gets an
 * open entry, and an open entry whose item is no longer owned is reported — never closed
 * here, because a merged PR still owes its close-out.
 */
export function reconcile(ledger: Ledger, owned: Array<{ key: string; title: string; why: string[] }>): { added: LedgerEntry[]; unowned: LedgerEntry[] } {
  const keys = new Set(owned.map((o) => o.key));
  const open = new Set(ledger.entries.filter((e) => e.state === "open" && e.item).map((e) => e.item));
  // One entry per owned item: an item that already has any open entry is covered.
  const added = owned.filter((o) => !open.has(o.key)).map((o) => addEntry(ledger, `${o.why.join("+")}: ${o.title}`, o.key));
  const unowned = ledger.entries.filter((e) => e.state === "open" && e.item && !keys.has(e.item));
  return { added, unowned };
}

/** Record comment ids as read; returns how many were new. */
export function markRead(ledger: Ledger, ids: string[]): number {
  const have = new Set(ledger.read);
  let added = 0;
  for (const id of ids) {
    if (id && !have.has(id)) {
      have.add(id);
      ledger.read.push(id);
      added += 1;
    }
  }
  return added;
}

export function openEntries(ledger: Ledger): LedgerEntry[] {
  return ledger.entries.filter((e) => e.state === "open");
}
