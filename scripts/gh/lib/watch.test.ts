import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { emptySnap, landingState, snapshotsFrom, stateSummary } from "./watch.ts";

// A PASSed, open, mergeable PR whose verdict completed a while ago: the shape landingState
// judges. The merge-queue entry is the only variable the cases below add.
function passSnap() {
  const s = emptySnap();
  s.isPr = true;
  s.state = "open";
  s.merged = false;
  s.mergeable = "mergeable";
  s.mergeState = "clean";
  s.autoMerge = true;
  s.headOid = "abc";
  s.checkRunId = "42";
  s.checkStatus = "completed";
  s.checkConclusion = "success";
  s.checkCompletedEpoch = 1000;
  s.observedEpoch = 2000;
  s.updatedEpoch = 2000;
  return s;
}

test("a queued PR is progress, not a landing stall", () => {
  const queued = passSnap();
  queued.queueState = "awaiting_checks";
  queued.queuePosition = 1;
  assert.equal(landingState(queued, { nowEpoch: 3000, landMin: 5 }), "");
});
test("the queue entry is what suppresses the landing alarm", () => {
  // CONTROL: the identical snapshot with no entry still wakes, so the guard — not the rest of
  // the shape — is what clears it. Without this, the first case could pass for the wrong reason.
  assert.equal(landingState(passSnap(), { nowEpoch: 3000, landMin: 5 }), "armed-clean");
});

test("the state summary names the queue and its position", () => {
  const queued = passSnap();
  queued.queueState = "queued";
  queued.queuePosition = 2;
  assert.match(stateSummary(queued), /queue=queued@2/);
});

test("the snapshot carries the entry from the query data", () => {
  const data = {
    i0: {
      pullRequest: {
        state: "OPEN",
        merged: false,
        mergeable: "MERGEABLE",
        mergeStateStatus: "CLEAN",
        autoMergeRequest: { enabledAt: "2026-12-08T14:41:00Z" },
        mergeQueueEntry: { state: "AWAITING_CHECKS", position: 1 },
        updatedAt: "2026-12-08T14:41:00Z",
        headRefOid: "abc",
        comments: { nodes: [] },
        reviews: { nodes: [] },
        closingIssuesReferences: { nodes: [] },
        commits: { nodes: [] },
      },
    },
  };
  const items = [{ owner: "opencharly", repo: "opencharly", num: 1655, key: "opencharly/opencharly#1655" }];
  const s = snapshotsFrom(items, data, { check: "validate / validate" } as never).get("opencharly/opencharly#1655");
  assert.ok(s, "the snapshot was not built");
  assert.equal(s.isPr, true);
  assert.equal(s.queueState, "awaiting_checks");
  assert.equal(s.queuePosition, 1);
});

test("the shipped observe query selects the queue entry", () => {
  // The mapping above can only ever see a field the query asks for: a snapshot that reads
  // `mergeQueueEntry` from data GitHub was never asked to return is always empty.
  const src = readFileSync(new URL("./watch.ts", import.meta.url), "utf8");
  assert.match(src, /mergeQueueEntry \{ state position \}/, "the observe query must select mergeQueueEntry");
});
