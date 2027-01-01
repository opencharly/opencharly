import assert from "node:assert/strict";
import { test } from "node:test";
import { armNotable, batchSnapshot, classify, emptySnap, formatWake, hopTimer, landingState, mergeChange, newItems, observeChecks, passSuperseded, reviewClassOf, runWatch, seenComment, stateSummary, watchEvent, type CommentSeen } from "./watch.ts";
import { buildMessage, type Message } from "./hop.ts";
import { RateLimitedError } from "./github.ts";
import { parseItem } from "./thread.ts";

// A PASSed, open, mergeable PR whose verdict completed a while ago: the shape landingState
// judges. The merge-queue entry is the only variable the cases below add.
function passSnap() {
  const s = emptySnap();
  s.isPr = true;
  s.state = "open";
  s.merged = false;
  s.mergeState = "clean";
  s.autoMerge = true;
  s.headOid = "abc";
  s.checkRunId = "42";
  s.checkStatus = "completed";
  s.checkConclusion = "success";
  s.checkCompletedEpoch = 1000;
  s.observedEpoch = 2000;
  return s;
}

const HEAD = "0123456789abcdef0123456789abcdef01234567";

/** A message in HOP.md section 2's form, written by the one builder. */
const hm = (verb: Message["verb"], from: string, body: string, o: { to?: string[]; head?: string; stance?: "supports" | "refutes"; takeover?: string } = {}) =>
  buildMessage({ verb, from, to: o.to ?? [], head: o.head, stance: o.stance, takeover: o.takeover, body });

// A comment log entry as the watcher records it: the HOP message it parsed, and when.
function seen(id: string, at: number, text: string, login = "acct", where = "#1"): CommentSeen {
  return seenComment(where, { id, login, createdEpoch: at, body: text });
}

// A validator verdict on HEAD, posted by the gate's account.
function verdict(id: string, cls: string): CommentSeen {
  return seen(id, Number(id), hm(cls as Message["verb"], "pr-validator", "x-bee-x", { to: ["honey-swarm-drone"], head: HEAD }), "github-actions");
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
  queued.queued = true;
  assert.equal(landingState(queued, { nowEpoch: 3000, landMin: 5 }), "");
});
test("the queue entry is what suppresses the landing alarm", () => {
  // CONTROL: the identical snapshot with no entry still wakes, so the guard — not the rest of
  // the shape — is what clears it. Without this, the first case could pass for the wrong reason.
  assert.equal(landingState(passSnap(), { nowEpoch: 3000, landMin: 5 }), "armed-clean");
});

test("the state summary says that a pull request is queued", () => {
  const queued = passSnap();
  queued.queued = true;
  assert.match(stateSummary(queued), /queue=queued/);
});

const OPTS = { workflow: "charly/pr-validator", check: "validate / validate" };
const run = (id: number, o: object = {}) => ({ id, name: OPTS.check, status: "completed", conclusion: "failure", check_suite: { id: 1 }, started_at: `2026-12-08T14:4${id}:00Z`, completed_at: "2026-12-08T15:00:00Z", ...o });

test("the verdict is the newest check of the validator's own workflow", () => {
  const s = emptySnap();
  const runs = [{ name: OPTS.workflow, check_suite_id: 1, status: "completed" }, { name: "other", check_suite_id: 2, status: "completed" }];
  observeChecks(s, runs, [run(1), run(3, { conclusion: "success" }), run(2), run(4, { check_suite: { id: 2 } })], OPTS);
  assert.deepEqual([s.checkRunId, s.checkConclusion, s.suiteStatus], ["3", "success", "completed"]);
  assert.deepEqual(s.failingChecks, ["validate / validate:failure"], "the same name in another workflow is a sibling check");
});

test("a re-run is pending from the moment it is queued", () => {
  const s = emptySnap();
  s.isPr = true;
  observeChecks(s, [{ name: OPTS.workflow, check_suite_id: 1, status: "completed" }, { name: OPTS.workflow, check_suite_id: 5, status: "queued" }], [run(1)], OPTS);
  assert.equal(classify(s), "PENDING");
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
  const forged = seen("2", 2, hm("PASS", "pr-validator", "x-bee-x", { to: ["honey-swarm-drone"], head: HEAD }), "someone");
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
  const opts = { nowEpoch: 0, landMin: 10, selfSession: "", me: "d-bee-d", tMin: 60 };
  const events = new Set(["ask", "relinquish", "claimable", "reserved-lapsed", "comment"]);
  const thread = [
    seen("1", 1, hm("RCA", "a-bee-a", "x-bee-x")),
    seen("2", 2, hm("SPIKE", "a-bee-a", "Tests the RCA above.", { stance: "supports" })),
    seen("3", 3, hm("PLAN", "a-bee-a", "x-bee-x")),
    seen("4", 4, hm("CLAIM", "c-bee-c", "x-bee-x")),
    seen("5", 120, hm("ASK", "d-bee-d", "where does it stand?", { to: ["c-bee-c"], takeover: "1970-01-01T01:02Z" })),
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
  asked.commentLog = [seen("9", 50, hm("ASK", "x-bee-x", "will you take it?", { to: ["d-bee-d"] }))];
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

/** GitHub's REST answer for an issue with no comments. */
function issueAnswer(url: string, state: string): Response {
  const issue = { state, state_reason: "completed", title: "t-bee-t", body: "", labels: [], created_at: "2026-12-25T17:00:00Z", updated_at: "2026-12-25T17:00:00Z" };
  return new Response(JSON.stringify(isIssue(url) ? issue : []), { status: 200 });
}
const isIssue = (url: string) => /\/issues\/\d+$/.test(url);

/** Watches one issue, which closes at the fourth read, while each read of the owned set answers what `grow` says. */
async function watchWith(grow: (n: number) => void, reads: { polls: number; notices: string[] }) {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  let grown = 0;
  globalThis.fetch = (async (url: any) => {
    if (isIssue(String(url))) reads.polls++;
    return issueAnswer(String(url), reads.polls < 4 ? "open" : "closed");
  }) as typeof fetch;
  try {
    return await runWatch([parseItem("o/r#1")!], {
      events: new Set(["closed"]), intervalSec: 0.01, landMin: 10, selfSession: "", me: "", tMin: 60, workflow: "w-bee-w", check: "c-bee-c", timeoutSec: 0,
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
 * o/r#2 answer what `second` says, where it says anything.
 */
async function watchNewItem(named: (n: number) => boolean, second: (n: number) => Response | void, notices: string[] = []) {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  let [grown, reads] = [0, 0];
  globalThis.fetch = (async (url: any) => {
    const refused = /\/issues\/2$/.test(String(url)) ? second(++reads) : undefined;
    return refused ?? issueAnswer(String(url), "open");
  }) as typeof fetch;
  try {
    return await runWatch([parseItem("o/r#1")!], {
      events: new Set(["closed"]), intervalSec: 0.01, landMin: 10, selfSession: "", me: "", tMin: 60, workflow: "w-bee-w", check: "c-bee-c", timeoutSec: 20,
      onNotice: (l) => notices.push(l),
      grow: async () => (named(++grown) ? [parseItem("o/r#2")!] : []),
    });
  } finally {
    globalThis.fetch = realFetch;
  }
}
const dropped = () => new Response("dropped", { status: 500 });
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

/** Answers REST paths from a table, with `headers` on every answer. */
async function withGitHub<T>(table: Record<string, unknown>, run: () => Promise<T>, headers: Record<string, string> = {}): Promise<T> {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  globalThis.fetch = (async (url: any) => {
    const hit = table[new URL(String(url)).pathname];
    return new Response(JSON.stringify(hit ?? { message: "Not Found" }), { status: hit === undefined ? 404 : 200, headers });
  }) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("a pull request is observed with its reviews and with the descriptions and threads of the issues it closes", async () => {
  const comment = (id: number, body: string) => ({ id, user: { login: "acct" }, body, created_at: "2026-12-18T00:30:00Z" });
  const own = "## ASK\n\nFrom: amber-x-bee\nTo: amber-y-bee\n\nWhy?\n\nHarness: H\nSession: s-1\nModel: undisclosed\nConfidence: analysed on a live system\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_";
  const snaps = await withGitHub({
    "/repos/o/r/issues/8": { number: 8, state: "open", title: "pr", body: "Closes #5", labels: [], pull_request: { merged_at: null } },
    "/repos/o/r/issues/8/comments": [comment(1, "on the pull request")],
    "/repos/o/r/pulls/8": { head: { ref: "feat/x", sha: HEAD, repo: { full_name: "o/r" } }, base: { ref: "main" }, mergeable_state: "clean", auto_merge: null },
    "/repos/o/r/pulls/8/reviews": [{ id: 2, user: { login: "person" }, body: "please rename this", submitted_at: "2026-12-18T00:40:00Z" }, { id: 3, user: { login: "person" }, body: "", submitted_at: "2026-12-18T00:41:00Z" }, { id: 6, user: { login: "acct" }, body: own, submitted_at: "2026-12-18T00:42:00Z" }],
    "/repos/o/r/rules/branches/main": [],
    "/repos/o/r/actions/runs": { workflow_runs: [] },
    [`/repos/o/r/commits/${HEAD}/check-runs`]: { check_runs: [] },
    "/repos/o/r/issues/5": { number: 5, state: "open", title: "i-bee-i", body: "the issue", labels: [] },
    "/repos/o/r/issues/5/comments": [comment(4, "on the issue")],
  }, () => batchSnapshot([parseItem("o/r#8")!, parseItem("o/r#404")!], { workflow: "w-bee-w", check: "c-bee-c" }));
  const s = snaps.get("o/r#8")!;
  assert.deepEqual(s.descriptions, { "#8": "Closes #5", "o/r#5": "the issue" });
  assert.deepEqual(s.commentLog.map((c) => [c.where, c.id, c.login]), [["#8", "1", "acct"], ["#8 review", "2", "person"], ["#8 review", "6", "acct"], ["o/r#5", "4", "acct"]]);
  assert.deepEqual(s.commentLog.filter((c) => c.where === "#8 review").map((c) => [c.session, c.at]), [["", 1797554400], ["s-1", 1797554520]], "a review is its session's own below the platform's notice");
  assert.equal(snaps.get("o/r#404")?.state, "unknown", "an item GitHub does not have is unknown, and does not end the poll");
});

test("a watch backs off when GitHub's answers name a low quota", async () => {
  const notices: string[] = [];
  const stop = new AbortController();
  const quota = { "x-ratelimit-resource": "core", "x-ratelimit-remaining": "150", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 60) };
  await withGitHub({
    "/repos/o/r/issues/1": { number: 1, state: "open", title: "t-bee-t", body: "", labels: [] },
    "/repos/o/r/issues/1/comments": [],
  }, () => runWatch([parseItem("o/r#1")!], {
    events: new Set(["closed"]), intervalSec: 0.01, landMin: 10, selfSession: "", me: "", tMin: 60, workflow: "w-bee-w", check: "c-bee-c", timeoutSec: 30, signal: stop.signal,
    onNotice: (l) => {
      notices.push(l);
      stop.abort();
    },
  }), quota);
  assert.deepEqual(notices, ["RATE-LIMIT  core remaining=150 < 200 — backing off 0.02s"]);
});

/** Watches one open issue while the search for calls answers what `wanted` says. */
async function watchForCalls(wanted: () => boolean, notices: string[] = []) {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  globalThis.fetch = (async (url: any) => issueAnswer(String(url), "open")) as typeof fetch;
  try {
    return await runWatch([parseItem("o/r#1")!], {
      events: new Set(["closed"]), intervalSec: 0.01, landMin: 10, selfSession: "", me: "", tMin: 60, workflow: "w-bee-w", check: "c-bee-c", timeoutSec: 20,
      onNotice: (l) => notices.push(l),
      wanted: async () => wanted(),
    });
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("a rate limit on the search for calls is told, and the watch of the threads goes on", async () => {
  for (const reset of [0, Math.floor(Date.now() / 1000) + 7200, Math.floor(Date.now() / 1000) + 30]) {
    const notices: string[] = [];
    let asked = 0;
    const res = await watchForCalls(() => {
      if (++asked === 1) throw new RateLimitedError(reset, "search quota spent");
      return true;
    }, notices);
    assert.deepEqual([res.rateLimited, res.timedOut, res.wanted, asked], [undefined, false, true, 2], `a reset at ${reset}`);
    assert.match(notices.join("\n"), /calls for help could not be read; the watch asks again at the next poll: search quota spent/);
  }
});
