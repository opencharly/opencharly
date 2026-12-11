import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stateDir } from "./sessions.ts";

test("the state directory is the toolset clone's, whatever repository git names in the environment", () => {
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), "hop-state-")));
  const toolset = join(scratch, "toolset"); // stands for the clone that holds scripts/gh
  const other = join(scratch, "other"); // stands for a subrepo a hook runs in
  const hookVars = { GIT_DIR: join(other, ".git"), GIT_INDEX_FILE: join(other, ".git", "index"), GIT_WORK_TREE: other };
  try {
    for (const r of [toolset, other]) execFileSync("git", ["init", "-q", r], { env: { PATH: process.env.PATH } });
    const want = join(toolset, ".git", "charly-hop");
    assert.equal(stateDir(toolset, { PATH: process.env.PATH }), want);
    // git exports GIT_DIR (and its siblings) to the hook of the repository it writes to — a
    // subrepo's store, not the clone that holds the session records.
    assert.equal(stateDir(toolset, { PATH: process.env.PATH, ...hookVars }), want, "a hook's GIT_DIR must not move the session records");
    // The hook's own process carries them too: the default environment is read the same way.
    Object.assign(process.env, hookVars);
    assert.equal(stateDir(toolset), want, "the process's GIT_DIR must not move the session records");
    assert.equal(stateDir(toolset, { ...process.env, GH_STATE_DIR: "/explicit" }), "/explicit");
  } finally {
    for (const k of Object.keys(hookVars)) delete process.env[k];
    rmSync(scratch, { recursive: true, force: true });
  }
});
