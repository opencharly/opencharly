import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { armNotable, emptySnap, formatWake, hopTimer, itemQuery, landingState, mergeChange, newItems, parseItem, passSuperseded, reviewClassOf, runWatch, seenComment, snapshotsFrom, stateSummary, watchEvent, withKinds, type CommentSeen } from "./watch.ts";
import { buildMessage, type Message } from "./hop.ts";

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

const HEAD = "0123456789abcdef0123456789abcdef01234567";

/** A message in HOP.md section 2's form, written by the one builder. */
const hm = (verb: Message["verb"], from: string, body: string, o: { to?: string[]; head?: string; stance?: "supports" | "refutes"; takeover?: string } = {}) =>
  buildMessage({ verb, from, to: o.to ?? [], head: o.head, stance: o.stance, takeover: o.takeover, body });

// A comment log entry as the watcher records it: the HOP message it parsed, and when.
function seen(id: string, at: number, text: string, login = "acct", where = "#1"): CommentSeen {
  return seenComment(where, { databaseId: id, author: { login }, createdAt: new Date(at * 1000).toISOString(), body: text });
}

// A validator verdict on HEAD, posted by the gate's account.
function verdict(id: string, cls: string): CommentSeen {
  return seen(id, Number(id), hm(cls as Message["verb"], "pr-validator", "x", { to: ["sync-client"], head: HEAD }), "github-actions");
}

test("a later BLOCK supersedes an earlier PASS", () => {
  const s = passSnap();
  s.checkConclusion = "failure";
  s.checkStatus = "completed";
  s.commentLog = [verdict("1", "PASS"), verdict("2", "BLOCK")];
  s.reviewClass = "BLOCK";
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
  assert.match(line, /re-run the passed run once/);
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

test("the LANDING remedy is a re-run of the passed run where the repository has a queue", () => {
  const item = { owner: "opencharly", repo: "opencharly", num: 1, key: "opencharly/opencharly#1" };
  const opts = { check: "validate / validate", nowEpoch: 3000, landMin: 5 } as never;
  const queued = passSnap();
  queued.queueEnabled = true;
  queued.queueMethod = "SQUASH";
  const withQueue = formatWake(item, "landing", passSnap(), queued, opts);
  assert.match(withQueue, /re-run the passed run once/);
  assert.doesNotMatch(withQueue, /empty re-trigger commit/);
  const withoutQueue = formatWake(item, "landing", passSnap(), passSnap(), opts);
  assert.match(withoutQueue, /empty re-trigger commit/);
  assert.doesNotMatch(withoutQueue, /re-run the passed run/);
});

test("the state summary names the repository's merge queue", () => {
  const queued = passSnap();
  queued.queueEnabled = true;
  queued.queueMethod = "SQUASH";
  assert.match(stateSummary(queued), /merge-queue=SQUASH/);
});

test("a verdict counts only From: pr-validator AND from the gate's account (HOP.md section 11)", () => {
  assert.equal(reviewClassOf(verdict("1", "BLOCK")), "BLOCK");
  const forged = seen("2", 2, hm("PASS", "pr-validator", "x", { to: ["sync-client"], head: HEAD }), "someone");
  assert.equal(reviewClassOf(forged), "", "a PASS posted by another account is not a verdict");
  const notice = seen("3", 3, hm("RCA", "pr-validator", "no verdict", { head: HEAD }), "github-actions");
  assert.equal(reviewClassOf(notice), "INCONCLUSIVE");
});

test("a gate comment that is not a HOP message is no verdict and names no head", () => {
  const heading = seen("1", 1, `## Review — BLOCK\n\nHead SHA: \`${HEAD}\` (branch: \`b\`)\n\nVerdict: BLOCK`, "github-actions");
  assert.equal(reviewClassOf(heading), "", "a `## Review —` heading from the gate's account is not a verdict");
  assert.equal(heading.head, "", "a `Head SHA:` line is not a head");
  assert.equal(reviewClassOf(seen("2", 2, "## validator INCONCLUSIVE — no BLOCK\n\nx", "github-actions")), "");
});

test("the HOP timers: a new ASK wakes at once; a quiet owner's claim wakes at the ASK's takeover time, not before", () => {
  const T = 3600;
  const opts = { nowEpoch: 0, landMin: 10, selfSession: "", me: "d", tMin: 60 };
  const events = new Set(["ask", "release", "claimable", "reserved-lapsed", "comment"]);
  const thread = [
    seen("1", 1, hm("RCA", "a", "x")),
    seen("2", 2, hm("SPIKE", "a", "Tests the RCA above.", { stance: "supports" })),
    seen("3", 3, hm("PLAN", "a", "x")),
    seen("4", 4, hm("CLAIM", "c", "x")),
    seen("5", 120, hm("ASK", "d", "where does it stand?", { to: ["c"], takeover: "1970-01-01T01:02Z" })),
  ];
  const at = (epoch: number) => {
    const s = emptySnap();
    s.commentLog = thread;
    s.observedEpoch = epoch;
    return s;
  };
  assert.equal(hopTimer(at(200), at(120 + T - 1), events, { ...opts, nowEpoch: 120 + T - 1 }), null, "before the takeover time");
  assert.equal(hopTimer(at(200), at(120 + T), events, { ...opts, nowEpoch: 120 + T })?.kind, "claimable", "at the takeover time");
  assert.equal(hopTimer(at(120 + T), at(120 + T + 300), events, { ...opts, nowEpoch: 120 + T + 300 }), null, "once, not again");
  const asked = emptySnap();
  asked.commentLog = [seen("9", 50, hm("ASK", "x", "will you take it?", { to: ["d"] }))];
  assert.equal(hopTimer(emptySnap(), asked, events, { ...opts, nowEpoch: 60 })?.kind, "ask");
  assert.equal(armNotable(asked, { ...opts, nowEpoch: 60, events }), true, "an unanswered ASK already needs the agent at arm");
});

test("newItems: a re-read of the owned set adds exactly the items the watch lacks", () => {
  const item = (key: string) => parseItem(key)!;
  const armed = [item("opencharly/.github#491"), item("opencharly/.github#467")];
  // The arm's search lagged the PR opened seconds before it; the next read returns it.
  const reread = [item("opencharly/charly#1612"), item("opencharly/.github#491"), item("opencharly/.github#467")];
  assert.deepEqual(newItems(armed, reread).map((i) => i.key), ["opencharly/charly#1612"]);
  assert.deepEqual(newItems(reread, armed), []);
  assert.deepEqual(newItems(armed, []), []);
});

// The owned set holds a closed issue while an answer is owed or awaited on it.
// CLOSED is the act of closing, so such a thread stays watched.
function closedIssue() {
  const s = emptySnap();
  s.state = "closed";
  return s;
}

test("an issue closed before the seed fires no CLOSED event", () => {
  assert.equal(watchEvent(closedIssue(), closedIssue(), new Set(["closed"]), { nowEpoch: 3000, landMin: 5 } as never), null);
});

test("an issue that closes after the seed fires CLOSED", () => {
  const open = closedIssue();
  open.state = "open";
  assert.equal(watchEvent(open, closedIssue(), new Set(["closed"]), { nowEpoch: 3000, landMin: 5 } as never), "closed");
});

test("a first arm still reports an item that is already closed", () => {
  assert.equal(armNotable(closedIssue(), { nowEpoch: 3000, landMin: 5 }), true);
  assert.equal(armNotable(closedIssue(), { nowEpoch: 3000, landMin: 5, events: new Set(["comment"]) }), false);
});

test("an item is asked in the shape of its kind, and in both only while its kind is unknown", () => {
  const it = parseItem("o/r#1")!;
  const shapes = (q: string) => [/pullRequest\(number: \$n0\)/.test(q), /issue\(number: \$n0\)/.test(q)];
  assert.deepEqual(shapes(itemQuery({ ...it, isPr: false }, 0)), [false, true]);
  assert.deepEqual(shapes(itemQuery({ ...it, isPr: true }, 0)), [true, false]);
  assert.deepEqual(shapes(itemQuery(it, 0)), [true, true]);
});

test("a watch learns each item's kind from its first read, and keeps an unread item unknown", async () => {
  const [a, b, c] = ["o/r#1", "o/r#2", "o/r#3"].map((k) => parseItem(k)!);
  const snaps = snapshotsFrom([a, b, c], { i0: { issue: { state: "OPEN" } }, i1: { pullRequest: { state: "OPEN" } }, i2: {} }, { workflow: "w", check: "c" });
  assert.deepEqual(withKinds([a, b, c], snaps).map((i) => i.isPr), [false, true, undefined]);
});

test("after its first read, a watch of an issue asks for the issue alone", async () => {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  const asked: any[] = [];
  let updated = 0;
  globalThis.fetch = (async (_: any, init: any) => {
    asked.push(JSON.parse(init.body));
    const state = updated++ === 0 ? "OPEN" : "CLOSED";
    return new Response(JSON.stringify({ data: { i0: { issue: { state, stateReason: "COMPLETED", updatedAt: "2026-12-25T17:00:00Z", body: "", comments: { nodes: [] } } } } }), { status: 200 });
  }) as typeof fetch;
  try {
    const res = await runWatch([parseItem("o/r#1")!], { events: new Set(["closed"]), intervalSec: 0.01, landMin: 10, selfSession: "", me: "", tMin: 60, workflow: "w", check: "c", timeoutSec: 0 });
    assert.equal(res.fire?.event, "closed");
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(asked.map((q) => q.query.includes("pullRequest(")), [true, false]);
  assert.equal("check" in asked[1].variables, false, "a query with no pull request must not declare a variable it does not use");
});

/** Watches one issue, which closes at the fourth read, while each read of the owned set answers what `grow` says. */
async function watchWith(grow: (n: number) => void, reads: { polls: number; notices: string[] }) {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  let grown = 0;
  globalThis.fetch = (async () => {
    const state = ++reads.polls < 4 ? "OPEN" : "CLOSED";
    return new Response(JSON.stringify({ data: { i0: { issue: { state, stateReason: "COMPLETED", updatedAt: "2026-12-25T17:00:00Z", body: "", comments: { nodes: [] } } } } }), { status: 200 });
  }) as typeof fetch;
  try {
    return await runWatch([parseItem("o/r#1")!], {
      events: new Set(["closed"]), intervalSec: 0.01, landMin: 10, selfSession: "", me: "", tMin: 60, workflow: "w", check: "c", timeoutSec: 0,
      onNotice: (l) => reads.notices.push(l),
      grow: async () => {
        grow(++grown);
        return [];
      },
    });
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("one failed read of the owned set is told, and the watch goes on", async () => {
  const reads = { polls: 0, notices: [] as string[] };
  const res = await watchWith((n) => {
    if (n !== 2) throw new Error(`dropped ${n}`);
  }, reads);
  assert.equal(res.fire?.event, "closed", "two failures with a read between them do not end the watch");
  assert.equal(res.growError, undefined);
  assert.deepEqual(reads.notices.map((l) => /dropped \d/.exec(l)?.[0]), ["dropped 1", "dropped 3"]);
});

test("a read of the owned set that fails twice in a row ends the watch", async () => {
  const reads = { polls: 0, notices: [] as string[] };
  const res = await watchWith((n) => {
    throw new Error(`dropped ${n}`);
  }, reads);
  assert.equal(res.growError?.message, "dropped 2");
  assert.equal(reads.polls, 2, "the poll after the first failure still ran");
});

/**
 * Watches o/r#1, which stays open, while the owned set names o/r#2 as `named` says and the reads of
 * o/r#2 answer what `second` says: a response, or a throw.
 */
async function watchNewItem(named: (n: number) => boolean, second: (n: number) => Response | void, notices: string[] = []) {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  let [grown, reads] = [0, 0];
  globalThis.fetch = (async (_: any, init: any) => {
    const refused = JSON.parse(init.body).variables.n0 === 2 ? second(++reads) : undefined;
    return refused ?? new Response(JSON.stringify({ data: { i0: { issue: { state: "OPEN", updatedAt: "2026-12-25T17:00:00Z", body: "", comments: { nodes: [] } } } } }), { status: 200 });
  }) as typeof fetch;
  try {
    return await runWatch([parseItem("o/r#1")!], {
      events: new Set(["closed"]), intervalSec: 0.01, landMin: 10, selfSession: "", me: "", tMin: 60, workflow: "w", check: "c", timeoutSec: 20,
      onNotice: (l) => notices.push(l),
      grow: async () => (named(++grown) ? [parseItem("o/r#2")!] : []),
    });
  } finally {
    globalThis.fetch = realFetch;
  }
}
const dropped = () => {
  throw new Error("dropped");
};
const joinedKeys = (res: Awaited<ReturnType<typeof runWatch>>) => res.joined?.map((r) => r.item.key);

test("an item the owned set names once is not forgotten when its first read fails", async () => {
  assert.deepEqual(joinedKeys(await watchNewItem((n) => n === 1, (n) => (n === 1 ? dropped() : undefined))), ["o/r#2"]);
});

test("an item the owned set names again before its first read succeeds joins once", async () => {
  assert.deepEqual(joinedKeys(await watchNewItem(() => true, (n) => (n === 1 ? dropped() : undefined))), ["o/r#2"]);
});

test("an item of the owned set whose first read keeps failing ends the watch", async () => {
  const notices: string[] = [];
  const res = await watchNewItem(() => true, dropped, notices);
  assert.match(res.growError?.message ?? "", /dropped/);
  assert.match(notices.join("\n"), /^gh watch: .* or an item it added could not be seeded; .*dropped/);
  assert.equal(notices.length, 1);
});

test("an item the owned set names once is not forgotten when its first read meets a rate limit", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const limited = () => new Response(JSON.stringify({ message: "API rate limit exceeded" }), { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000)) } });
  let running = true;
  const watch = watchNewItem((n) => n === 1, (n) => (n === 1 ? limited() : undefined)).finally(() => (running = false));
  while (running) {
    t.mock.timers.tick(1000);
    await new Promise((r) => setImmediate(r));
  }
  assert.deepEqual(joinedKeys(await watch), ["o/r#2"]);
});
