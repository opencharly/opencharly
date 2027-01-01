import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { acquireLock, lockDir, lockPath, recordArmed } from "./lock.ts";

// The lock directory must be the SAME for every process of the user, whatever the caller's
// environment carries: the watcher (a session shell) and the stop hook (which may lack
// XDG_RUNTIME_DIR) have to see one armed record.

test("the explicit override wins", () => {
  assert.equal(lockDir({ GH_WATCH_RUNTIME_DIR: "/x", XDG_RUNTIME_DIR: "/y" }), "/x");
});

test("XDG_RUNTIME_DIR wins over the uid-derived directory", () => {
  assert.equal(lockDir({ XDG_RUNTIME_DIR: "/y" }), "/y");
});

test("without either, the uid runtime dir is used when it exists, else the temp dir", () => {
  const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
  const userRuntime = uid === undefined ? "" : `/run/user/${uid}`;
  const want = userRuntime && existsSync(userRuntime) ? userRuntime : tmpdir();
  assert.equal(lockDir({}), want);
});

test("the hook's environment (no XDG_RUNTIME_DIR) and the watcher's (XDG set) agree", () => {
  const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
  const userRuntime = uid === undefined ? "" : `/run/user/${uid}`;
  if (!userRuntime || !existsSync(userRuntime)) return; // no user runtime dir on this host: nothing to agree on
  assert.equal(lockDir({ XDG_RUNTIME_DIR: userRuntime }), lockDir({}));
});

test("the lock and the armed record stand outside the names charly sweeps from the temp dir", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lock-test-"));
  const env = { GH_WATCH_RUNTIME_DIR: dir };
  try {
    assert.equal(typeof (await acquireLock("k", { env })), "function");
    recordArmed(["o/r#1"], env);
    const names = readdirSync(dir);
    assert.equal(names.length, 2);
    assert.deepEqual(names.filter((n) => n.startsWith("charly-")), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a holder that does not exit is named by its process id, and keeps the lock", async () => {
  const dir = mkdtempSync(join(tmpdir(), "charly-lock-"));
  const env = { GH_WATCH_RUNTIME_DIR: dir };
  const holder = spawn(process.execPath, ["-e", 'process.on("SIGTERM", () => {}); console.log("ready"); setInterval(() => {}, 1000);'], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    await once(holder.stdout!, "data");
    writeFileSync(lockPath("k", env), `${holder.pid}\n`);
    assert.equal(await acquireLock("k", { graceMs: 100, env }), holder.pid);
  } finally {
    holder.kill("SIGKILL");
    rmSync(dir, { recursive: true, force: true });
  }
});
