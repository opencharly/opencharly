import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { lockDir } from "./lock.ts";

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
