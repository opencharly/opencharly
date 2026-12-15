import { harnessSession } from "./hop.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("every supported harness is read from its own session variable, the nested one before the inherited one", () => {
  // The values the harnesses themselves export, observed on this host: each mints its own id, and
  // one launched from a Claude Code session also carries the parent's CLAUDE_CODE_SESSION_ID.
  const parent = "25e61ab6-362a-4714-81e2-464e06990076";
  assert.deepEqual(harnessSession({ CLAUDE_CODE_SESSION_ID: parent }), { harness: "Claude Code", session: parent });
  assert.deepEqual(harnessSession({ CODEX_SESSION_ID: "01a279d7", CODEX_THREAD_ID: "01a279d7", CLAUDE_CODE_SESSION_ID: parent }), {
    harness: "Codex",
    session: "01a279d7",
  });
  assert.deepEqual(harnessSession({ CODEX_THREAD_ID: "01a279d7" }), { harness: "Codex", session: "01a279d7" }, "the thread id is the fallback");
  assert.deepEqual(harnessSession({ OPENCODE: "1", OPENCODE_SESSION_ID: "ses_d862", CLAUDE_CODE_SESSION_ID: parent }), {
    harness: "OpenCode",
    session: "ses_d862",
  });
  assert.deepEqual(harnessSession({ OPENCODE_SESSION_ID: "ses_d862" }), { harness: "", session: "" }, "the id alone is not OpenCode's marker");
  assert.deepEqual(harnessSession({ AI_AGENT: "pi", PI_SESSION_ID: "pi-1", CLAUDE_CODE_SESSION_ID: parent }), { harness: "pi", session: "pi-1" });
  assert.deepEqual(harnessSession({ DSH_SESSION_ID: "dsh-1" }), { harness: "DeepSeek Harness", session: "dsh-1" });
  assert.deepEqual(harnessSession({}), { harness: "", session: "" }, "no marker, no harness");
  assert.deepEqual(harnessSession({ COORD_HARNESS: "x", COORD_SESSION: "y", CLAUDE_CODE_SESSION_ID: parent }), { harness: "x", session: "y" });
});
