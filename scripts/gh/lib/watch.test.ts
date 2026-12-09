import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { emptySnap, formatWake, landingState, mergeChange, passSuperseded, snapshotsFrom, stateSummary } from "./watch.ts";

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

// A comment log entry as the verdict reader sees it: the review heading is the first line.
function verdict(id: string, cls: string) {
  return { id, where: "#1", login: "github-actions", agent: "", session: "", verb: "", from: "", to: [], first: `## Review — ${cls}` };
}

test("a later BLOCK supersedes an earlier PASS", () => {
  const s = passSnap();
  s.checkConclusion = "failure";
  s.checkStatus = "completed";
  s.checkConclusion = "failure";
  s.commentLog = [verdict("1", "PASS"), verdict("2", "BLOCK")];
  assert.equal(passSuperseded(s), true);
  assert.match(stateSummary(s), /verdict=BLOCK/);
  assert.match(stateSummary(s), /superseded-pass=yes/);
  const line = formatWake(
    { key: "opencharly/x#1", owner: "opencharly", repo: "x", num: 1 },
    "verdict",
    emptySnap(),
    s,
    { check: "validate / validate" } as never,
  );
  assert.match(line, /SUPERSEDED by this BLOCK/);
});

test("a BLOCK with no earlier PASS is not a supersession", () => {
  const s = passSnap();
  s.checkConclusion = "failure";
  s.commentLog = [verdict("1", "BLOCK")];
  assert.equal(passSuperseded(s), false);
  assert.doesNotMatch(stateSummary(s), /superseded-pass/);
});

test("a later PASS after the BLOCK clears the supersession", () => {
  const s = passSnap();
  s.commentLog = [verdict("1", "PASS"), verdict("2", "BLOCK"), verdict("3", "PASS")];
  assert.equal(passSuperseded(s), false);
});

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

test("the snapshot carries the repository's queue configuration", () => {
  // The ENQUEUE-remedy branch reads these two fields: without the mapping they stay default
  // (false / "") and the remedy silently degrades to the non-queue one.
  const data = {
    i0: {
      mergeQueue: { configuration: { mergeMethod: "SQUASH" } },
      pullRequest: {
        state: "OPEN",
        merged: false,
        mergeable: "MERGEABLE",
        mergeStateStatus: "BEHIND",
        autoMergeRequest: { enabledAt: "2026-12-08T15:00:00Z" },
        mergeQueueEntry: null,
        updatedAt: "2026-12-08T15:00:00Z",
        headRefOid: "abc",
        comments: { nodes: [] },
        reviews: { nodes: [] },
        closingIssuesReferences: { nodes: [] },
        commits: { nodes: [] },
      },
    },
  };
  const items = [{ owner: "opencharly", repo: "opencharly", num: 1, key: "opencharly/opencharly#1" }];
  const s = snapshotsFrom(items, data, { check: "validate / validate" } as never).get("opencharly/opencharly#1");
  assert.ok(s, "the snapshot was not built");
  assert.equal(s.queueEnabled, true);
  assert.equal(s.queueMethod, "SQUASH");
  // and the two fields reach the wake through the query → snapshot → formatWake chain
  const line = formatWake(items[0], "landing", emptySnap(), s, { check: "validate / validate", nowEpoch: 9999, landMin: 5 } as never);
  assert.match(line, /enqueue the PR/);
});

test("the shipped observe query selects the queue entry", () => {
  // The mapping above can only ever see a field the query asks for: a snapshot that reads
  // `mergeQueueEntry` from data GitHub was never asked to return is always empty.
  const src = readFileSync(new URL("./watch.ts", import.meta.url), "utf8");
  assert.match(src, /mergeQueueEntry \{ state position \}/, "the observe query must select mergeQueueEntry");
  assert.match(src, /mergeQueue \{ configuration \{ mergeMethod \} \}/, "the observe query must select the repository's mergeQueue");
});

function behindSnap() {
  const s = passSnap();
  s.mergeState = "behind";
  return s;
}

test("a BEHIND head on a queue-enabled repository is not the author's act", () => {
  const queued = behindSnap();
  queued.queueEnabled = true;
  queued.queueMethod = "SQUASH";
  assert.equal(mergeChange(passSnap(), queued), "");
});
test("the queue is what clears the BEHIND wake", () => {
  // CONTROL: the same transition on a repository without a queue still asks for the catch-up.
  assert.equal(mergeChange(passSnap(), behindSnap()), "behind");
});

test("a conflict or a disarmed request still needs the author on a queue-enabled repository", () => {
  const dirty = passSnap();
  dirty.queueEnabled = true;
  dirty.mergeState = "dirty";
  assert.equal(mergeChange(passSnap(), dirty), "dirty");
  const disarmed = passSnap();
  disarmed.queueEnabled = true;
  disarmed.autoMerge = false;
  const seed = passSnap();
  assert.equal(mergeChange(seed, disarmed), "auto-merge-disarmed");
});

test("a disarmed request on a queue-enabled repository still wakes, even BEHIND", () => {
  // The disarm check runs before the BEHIND suppression: the queue will not merge an unarmed
  // entry, so a disarmed request is the author's act whatever the merge state says.
  const cur = behindSnap();
  cur.queueEnabled = true;
  cur.autoMerge = false;
  const seed = passSnap();
  assert.equal(mergeChange(seed, cur), "auto-merge-disarmed");
});

test("the LANDING remedy is the enqueue where the repository has a queue", () => {
  const item = { owner: "opencharly", repo: "opencharly", num: 1, key: "opencharly/opencharly#1" };
  const opts = { check: "validate / validate", nowEpoch: 3000, landMin: 5 } as never;
  const queued = passSnap();
  queued.queueEnabled = true;
  queued.queueMethod = "SQUASH";
  const withQueue = formatWake(item, "landing", passSnap(), queued, opts);
  assert.match(withQueue, /enqueue the PR/);
  assert.doesNotMatch(withQueue, /empty re-trigger commit/);
  const withoutQueue = formatWake(item, "landing", passSnap(), passSnap(), opts);
  assert.match(withoutQueue, /empty re-trigger commit/);
});

test("the state summary names the repository's merge queue", () => {
  const queued = passSnap();
  queued.queueEnabled = true;
  queued.queueMethod = "SQUASH";
  assert.match(stateSummary(queued), /merge-queue=SQUASH/);
});
