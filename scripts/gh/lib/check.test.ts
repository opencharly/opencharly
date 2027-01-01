import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "./check.ts";

const realFetch = globalThis.fetch;
const SLUG = "amber-comb-worker";
const REPO = "opencharly/opencharly";
const KEY = REPO + "#7";

interface World {
  comments: any[];
  fail?: string;
  discussions?: any[];
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function stub(world: World) {
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = new URL(String(input));
    const path = url.pathname;
    if (world.fail && path.includes(world.fail)) return json({ message: "boom" }, 500);
    if (path === "/graphql") {
      const q = JSON.parse(String(init?.body ?? "{}")).query as string;
      if (q.includes("discussions(")) return json({ data: { repository: { discussions: { nodes: world.discussions ?? [] } } } });
      const d = (world.discussions ?? [])[0];
      return json({ data: { repository: { discussion: d ? { ...d, comments: { pageInfo: { hasPreviousPage: false }, nodes: d.comments } } : null } } });
    }
    if (path === "/repos/" + REPO + "/issues/comments") return json([]);
    if (path === "/repos/" + REPO + "/issues/7/comments") return json(world.comments);
    if (path === "/repos/" + REPO + "/issues/7/timeline") return json([]);
    if (path === "/repos/" + REPO + "/issues/7") return json({ number: 7, title: "an issue", state: "open", html_url: "https://github.com/" + KEY });
    return json({ message: "unexpected " + path }, 404);
  }) as typeof fetch;
}

const comment = (id: number, body: string) => ({ id, body, html_url: "https://github.com/" + KEY + "#issuecomment-" + id, user: { login: "aitrawog" }, created_at: "2027-01-01T08:00:00Z", updated_at: "2027-01-01T08:00:00Z" });
const hop = (verb: string, from: string, to: string) => "## " + verb + "\n\nFrom: " + from + "\nTo: " + to + "\n\ntext\n";

let dir: string;
beforeEach(() => {
  process.env.GH_TOKEN = "test-token";
  dir = mkdtempSync(join(tmpdir(), "check-test-"));
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const due = () => ({ owned: [{ key: KEY, isPr: false, why: ["posted"], title: "an issue" }], dues: [] });
const opts = (extra: Record<string, unknown> = {}) => ({ agent: SLUG, repo: REPO, state: join(dir, "state.json"), due, ...extra });

test("the first run reports every item once, and the next run reports nothing new", async () => {
  const world = { comments: [comment(1, hop("ASK", "other-bee-bee", SLUG))] };
  stub(world);
  const first = await runCheck(opts());
  assert.equal(first.code, 0);
  assert.equal(first.result.new.length, 1);
  assert.equal(first.result.new[0].change, "new");
  assert.equal(first.result.new[0].addressedToMe, true);
  stub(world);
  const second = await runCheck(opts());
  assert.equal(second.code, 0);
  assert.deepEqual(second.result.new, []);
});

test("an edited comment is reported once, as edited", async () => {
  stub({ comments: [comment(1, "before")] });
  await runCheck(opts());
  stub({ comments: [comment(1, "after")] });
  const edited = await runCheck(opts());
  assert.equal(edited.result.new.length, 1);
  assert.equal(edited.result.new[0].change, "edited");
  stub({ comments: [comment(1, "after")] });
  assert.deepEqual((await runCheck(opts())).result.new, []);
});

test("a corrupt state rescans, and reports every current item with reconcile", async () => {
  stub({ comments: [comment(1, "a"), comment(2, "b")] });
  await runCheck(opts());
  writeFileSync(join(dir, "state.json"), "{not json");
  stub({ comments: [comment(1, "a"), comment(2, "b")] });
  const again = await runCheck(opts());
  assert.equal(again.result.new.length, 2);
  assert.ok(again.result.alerts.some((a: any) => a.type === "STATE_CORRUPT"));
  assert.ok(again.result.new.every((i: any) => i.reconcile === true));
});

test("a failed read exits 3, keeps the last success, and the next complete run reports the items again", async () => {
  stub({ comments: [comment(1, "a")] });
  const first = await runCheck(opts());
  const success = first.result.lastSuccessAt;
  stub({ comments: [comment(1, "a"), comment(2, "b")], fail: "/issues/7/comments" });
  const failed = await runCheck(opts());
  assert.equal(failed.code, 3);
  assert.equal(failed.result.ok, false);
  assert.equal(JSON.parse(readFileSync(join(dir, "state.json"), "utf8")).lastSuccessAt, success);
  stub({ comments: [comment(1, "a"), comment(2, "b")] });
  const next = await runCheck(opts());
  assert.equal(next.code, 0);
  assert.ok(next.result.new.some((i: any) => i.id === "ic:2"));
});

test("a dry run writes no state", async () => {
  stub({ comments: [comment(1, "a")] });
  const dry = await runCheck(opts({ dryRun: true }));
  assert.equal(dry.result.new.length, 1);
  assert.equal(existsSync(join(dir, "state.json")), false);
});

test("a stale alert is raised when the last success is older than twice the interval", async () => {
  let t = Date.parse("2027-01-01T08:00:00Z");
  stub({ comments: [comment(1, "a")] });
  await runCheck(opts({ now: () => t }));
  t += 31 * 60_000;
  stub({ comments: [comment(1, "a")] });
  const late = await runCheck(opts({ now: () => t, intervalMin: 15 }));
  assert.ok(late.result.alerts.some((a: any) => a.type === "STALE"));
});

test("a second run is refused while the lock is held", async () => {
  writeFileSync(join(dir, "state.json.lock"), String(process.pid));
  stub({ comments: [] });
  const refused = await runCheck(opts());
  assert.equal(refused.code, 5);
});

test("the hive discussion is read, and its comments are items", async () => {
  stub({ comments: [], discussions: [{ number: 9, title: "hive:charly", updatedAt: "2027-01-01T08:00:00Z", comments: [{ id: "x", databaseId: 55, body: "## STATUS working\n\nFrom: " + SLUG, url: "u", createdAt: "2027-01-01T08:00:00Z", updatedAt: "2027-01-01T08:00:00Z", replies: { nodes: [] } }] }] });
  const run = await runCheck(opts());
  assert.equal(run.code, 0);
  assert.ok(run.result.new.some((i: any) => i.id === "dc:55"));
});

const T0 = Date.parse("2027-01-01T08:00:00Z");
const at = (min: number) => () => T0 + min * 60_000;
const H1 = "a".repeat(40);
const H2 = "b".repeat(40);
const B1 = "c".repeat(40);
const B2 = "d".repeat(40);
const saved = () => JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));

function prWorld() {
  const decision = (from: string, stance: string, head: string) =>
    "## ANSWER " + stance + "\n\nFrom: " + from + "\nTo: " + SLUG + "\nHead: " + head + "\n\ntext\n";
  return {
    comments: [
      comment(1, decision("keeper", "approves", H1)),
      comment(2, decision("other-bee-bee", "approves", H1)),
    ],
    pr: {
      number: 7, state: "open", merged: false, draft: false, mergeable: true, mergeable_state: "clean",
      html_url: "https://github.com/" + REPO + "/pull/7",
      head: { sha: H1 }, base: { ref: "main" },
    },
    reviews: [1, 2].map((i) => ({
      id: i, body: "review " + i, state: "COMMENTED", commit_id: H1,
      html_url: "https://github.com/" + REPO + "/pull/7#pullrequestreview-" + i,
      user: { login: "reviewer" }, submitted_at: "2027-01-01T08:00:00Z",
    })) as any[],
    inline: [{
      id: 10, body: "inline remark", path: "file.ts",
      html_url: "https://github.com/" + REPO + "/pull/7#discussion_r10",
      user: { login: "reviewer" }, created_at: "2027-01-01T08:00:00Z", updated_at: "2027-01-01T08:00:00Z",
    }],
    checks: [{ name: "build", status: "in_progress", conclusion: null as string | null }],
    compare: { behind_by: 0, base_commit: { sha: B1 } },
  };
}

function stubPr(world: ReturnType<typeof prWorld>) {
  const base = "/repos/" + REPO;
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    const path = url.pathname;
    const page = Number(url.searchParams.get("page") ?? "1");
    const paged = (rows: any[]) => json(rows.slice((page - 1) * 100, page * 100));
    if (path === "/graphql") return json({ data: { repository: { discussions: { nodes: [] } } } });
    if (path === base + "/issues/comments") return json([]);
    if (path === base + "/issues/7") return json({ number: 7, title: "a pull request", state: world.pr.state, html_url: world.pr.html_url, pull_request: {} });
    if (path === base + "/issues/7/comments") return paged(world.comments);
    if (path === base + "/issues/7/timeline") return json([{ id: 90, event: "assigned", actor: { login: "reviewer" }, created_at: "2027-01-01T08:00:00Z" }]);
    if (path === base + "/pulls/7") return json(world.pr);
    if (path === base + "/pulls/7/reviews") return paged(world.reviews);
    if (path === base + "/pulls/7/comments") return paged(world.inline);
    if (path === base + "/commits/" + world.pr.head.sha + "/check-runs") return json({ check_runs: world.checks });
    if (path === base + "/compare/main..." + world.pr.head.sha) return json(world.compare);
    return json({ message: "unexpected " + path }, 404);
  }) as typeof fetch;
}

const prOpts = (min: number) => opts({
  due: () => ({ owned: [{ key: KEY, isPr: true, why: ["posted"], title: "a pull request" }], dues: [] }),
  now: at(min),
});

test("a pull request reports its reviews and inline comments, and matches keeper decisions to its head", async () => {
  const world = prWorld();
  // The second review is on the second page of the reviews list.
  world.reviews = [...Array.from({ length: 100 }, (_, i) => ({ ...world.reviews[0], id: 100 + i })), world.reviews[1]];
  world.comments.push(comment(3, "## ANSWER refuses\n\nFrom: keeper\nTo: " + SLUG + "\nHead: " + H2 + "\n\ntext\n"));
  stubPr(world);
  const first = await runCheck(prOpts(1));
  assert.equal(first.code, 0, JSON.stringify(first.result.incomplete));
  const items = first.result.new as any[];
  assert.equal(items.filter((i) => i.kind === "review").length, 101);
  const review = items.find((i) => i.id === "rv:2");
  assert.equal(review.kind, "review");
  assert.equal(review.state, "COMMENTED");
  assert.equal(review.commit, H1);
  const inline = items.find((i) => i.id === "rc:10");
  assert.equal(inline.kind, "review-comment");
  assert.equal(inline.path, "file.ts");
  assert.equal(items.find((i) => i.id === "ic:1").kind, "pr-comment");
  assert.ok(items.some((i) => i.kind === "timeline" && i.event === "assigned"));
  const snap = first.result.threads[KEY].pr;
  assert.equal(first.result.threads[KEY].isPr, true);
  assert.equal(snap.head, H1);
  assert.deepEqual(snap.pending, ["build"]);
  assert.equal(snap.checksDone, false);
  assert.deepEqual(snap.keeper.map((k: any) => [k.id, k.stance, k.head, k.matchesHead]), [
    ["ic:1", "approves", H1, true],
    ["ic:3", "refuses", H2, false],
  ]);
  assert.deepEqual(saved().snap[KEY], snap);

  stubPr(world);
  const unchanged = await runCheck(prOpts(2));
  assert.equal(unchanged.code, 0);
  assert.deepEqual(unchanged.result.new, []);

  world.reviews[100] = { ...world.reviews[100], state: "CHANGES_REQUESTED" };
  world.inline[0] = { ...world.inline[0], body: "revised inline remark" };
  stubPr(world);
  const edited = await runCheck(prOpts(3));
  assert.deepEqual(edited.result.new.map((i: any) => [i.id, i.change]).sort(), [["rc:10", "edited"], ["rv:2", "edited"]]);
});

test("a pull request reports head, check and base changes, and reports base drift once per head and base", async () => {
  const world = prWorld();
  stubPr(world);
  const first = await runCheck(prOpts(1));
  assert.equal(first.code, 0, JSON.stringify(first.result.incomplete));
  assert.equal(first.result.new.some((i: any) => i.kind === "pr-progress" || i.kind === "pr-drift"), false);

  world.pr.head.sha = H2;
  world.checks = [{ name: "build", status: "completed", conclusion: "failure" }];
  stubPr(world);
  const pushed = await runCheck(prOpts(2));
  const progress = pushed.result.new.filter((i: any) => i.kind === "pr-progress");
  assert.equal(progress.length, 1);
  assert.deepEqual(progress[0].changes, [
    "head aaaaaaaa -> bbbbbbbb",
    "failing checks [] -> [build]",
    "checks completed: false -> true",
  ]);
  assert.deepEqual(pushed.result.threads[KEY].pr.failed, ["build"]);
  assert.deepEqual(pushed.result.threads[KEY].pr.keeper.map((k: any) => k.matchesHead), [false]);

  world.pr.mergeable_state = "behind";
  world.compare = { behind_by: 2, base_commit: { sha: B2 } };
  stubPr(world);
  const drifted = await runCheck(prOpts(3));
  const drift = drifted.result.new.filter((i: any) => i.kind === "pr-drift");
  assert.equal(drift.length, 1);
  assert.equal(drift[0].excerpt, "behind=2 mergeable_state=behind");
  assert.deepEqual(drifted.result.new.find((i: any) => i.kind === "pr-progress").changes, [
    "mergeable_state clean -> behind",
    "behind base 0 -> 2",
    "base main moved cccccccc -> dddddddd",
  ]);

  stubPr(world);
  assert.deepEqual((await runCheck(prOpts(4))).result.new, []);

  world.compare = { behind_by: 3, base_commit: { sha: "e".repeat(40) } };
  stubPr(world);
  const again = await runCheck(prOpts(5));
  assert.deepEqual(again.result.new.filter((i: any) => i.kind === "pr-drift").map((i: any) => i.excerpt), ["behind=3 mergeable_state=behind"]);

  world.pr.state = "closed";
  world.pr.merged = true;
  world.pr.mergeable_state = "unknown";
  world.compare = { behind_by: 0, base_commit: { sha: world.compare.base_commit.sha } };
  stubPr(world);
  const merged = await runCheck(prOpts(6));
  assert.ok(merged.result.new.find((i: any) => i.kind === "pr-progress").changes.includes("state open -> closed (merged)"));
  assert.equal(merged.result.new.some((i: any) => i.kind === "pr-drift"), false);
});

test("a pull request first seen after the first run reports its first snapshot", async () => {
  stub({ comments: [] });
  await runCheck(opts({ now: at(1) }));
  const world = prWorld();
  world.pr.mergeable_state = "dirty";
  world.pr.mergeable = false;
  stubPr(world);
  const next = await runCheck(prOpts(2));
  assert.equal(next.code, 0, JSON.stringify(next.result.incomplete));
  assert.deepEqual(next.result.new.filter((i: any) => i.kind === "pr-progress").map((i: any) => i.changes), [["first snapshot of this PR"]]);
  assert.deepEqual(next.result.new.filter((i: any) => i.kind === "pr-drift").map((i: any) => i.excerpt), ["behind=0 mergeable_state=dirty"]);
});

test("the recent comment scan tracks unowned threads that address or mention the slug", async () => {
  const base = "/repos/" + REPO;
  const recent = (id: number, n: number, body: string, minutesAgo = 10) => ({
    ...comment(id, body),
    issue_url: "https://api.github.com" + base + "/issues/" + n,
    html_url: "https://github.com/" + REPO + "/issues/" + n + "#issuecomment-" + id,
    updated_at: new Date(T0 - minutesAgo * 60_000).toISOString(),
  });
  // Addressed and mentioned comments sit on the second page of the scan.
  const filler = Array.from({ length: 100 }, (_, i) => recent(1000 + i, 8, "unrelated"));
  let list: any[] = [
    ...filler,
    recent(20, 8, "## ASK\n\nFrom: other-bee-bee\nTo: " + SLUG + "\n\nCould you look?\n"),
    recent(21, 9, "This question is for " + SLUG),
    recent(22, 10, hop("ASK", SLUG, "other-bee-bee").replace("text", "written by " + SLUG)),
    recent(23, 11, hop("ASK", "other-bee-bee", "third-bee-bee")),
    recent(24, 12, "old mention of " + SLUG, 16 * 24 * 60),
  ];
  // The slug addressing itself exercises the addressing condition alone.
  list.splice(104, 0, recent(26, 14, hop("ASK", SLUG, SLUG)));
  const scanned: string[] = [];
  const read: number[] = [];
  const install = () => {
    globalThis.fetch = (async (input: any) => {
      const url = new URL(String(input));
      const path = url.pathname;
      const page = Number(url.searchParams.get("page") ?? "1");
      if (path === "/graphql") return json({ data: { repository: { discussions: { nodes: [] } } } });
      if (path === base + "/issues/comments") {
        scanned.push(url.searchParams.get("sort") + "/" + url.searchParams.get("direction") + "/" + page);
        return json(list.slice((page - 1) * 100, page * 100));
      }
      const m = new RegExp("^" + base + "/issues/(\\d+)(/comments|/timeline)?$").exec(path);
      if (m) {
        const n = Number(m[1]);
        if (!m[2]) { read.push(n); return json({ number: n, title: "thread " + n, state: "open", html_url: "https://github.com/" + REPO + "/issues/" + n }); }
        if (m[2] === "/comments") return json(list.filter((c) => c.issue_url.endsWith("/" + n)));
        return json([]);
      }
      return json({ message: "unexpected " + path }, 404);
    }) as typeof fetch;
  };
  const none = () => ({ owned: [], dues: [] });
  install();
  const first = await runCheck(opts({ due: none, now: at(0) }));
  assert.equal(first.code, 0, JSON.stringify(first.result.incomplete));
  assert.deepEqual(scanned, ["updated/desc/1", "updated/desc/2"]);
  assert.deepEqual(read.sort((a, b) => a - b), [8, 9, 14]);
  assert.deepEqual(first.result.threads[REPO + "#8"].why, ["mentions-slug"]);
  assert.deepEqual(first.result.threads[REPO + "#9"].why, ["mentions-slug"]);
  const addressed = first.result.new.find((i: any) => i.id === "ic:20");
  assert.equal(addressed.addressedToMe, true);
  assert.ok(first.result.new.some((i: any) => i.id === "ic:21"));

  scanned.length = 0;
  list = [recent(25, 13, "another mention of " + SLUG)];
  install();
  const second = await runCheck(opts({ due: none, now: at(1) }));
  assert.deepEqual(second.result.threads[REPO + "#13"].why, ["mentions-slug"]);
  assert.deepEqual(second.result.threads[REPO + "#8"].why, ["remembered"]);
  assert.deepEqual(second.result.new.map((i: any) => i.id), ["ic:25"]);
});

test("items left pending by an incomplete run are redelivered once by the next complete run", async () => {
  stub({ comments: [comment(1, "first")] });
  await runCheck(opts({ now: at(1) }));

  stub({ comments: [comment(1, "first"), comment(2, "second")], fail: "/issues/7/timeline" });
  const incomplete = await runCheck(opts({ now: at(2) }));
  assert.equal(incomplete.code, 3);
  assert.deepEqual(incomplete.result.new.map((i: any) => [i.id, i.change, i.redelivered]), [["ic:2", "new", undefined]]);
  assert.deepEqual(saved().pending.map((i: any) => i.id), ["ic:2"]);

  stub({ comments: [comment(1, "first"), comment(2, "second")], fail: "/issues/7/timeline" });
  const still = await runCheck(opts({ now: at(3) }));
  assert.equal(still.code, 3);
  assert.deepEqual(still.result.new.map((i: any) => [i.id, i.redelivered]), [["ic:2", true]]);

  stub({ comments: [comment(1, "first"), comment(2, "second")] });
  const next = await runCheck(opts({ now: at(4) }));
  assert.equal(next.code, 0);
  assert.deepEqual(next.result.new.map((i: any) => [i.id, i.change, i.redelivered]), [["ic:2", "new", true]]);
  assert.equal(saved().pending, null);

  stub({ comments: [comment(1, "first"), comment(2, "second")] });
  assert.deepEqual((await runCheck(opts({ now: at(5) }))).result.new, []);
});

test("items saved as pending before delivery are redelivered when the run stops before clearing them", async () => {
  stub({ comments: [] });
  await runCheck(opts({ now: at(1) }));
  const path = join(dir, "state.json");
  const snapshots: string[] = [];
  const rename = fs.renameSync;
  fs.renameSync = ((from: fs.PathLike, to: fs.PathLike) => {
    rename(from, to);
    if (String(to) === path) snapshots.push(readFileSync(path, "utf8"));
  }) as typeof fs.renameSync;
  syncBuiltinESMExports();
  try {
    stub({ comments: [comment(5, "delivery")] });
    const run = await runCheck(opts({ now: at(2) }));
    assert.equal(run.code, 0);
  } finally {
    fs.renameSync = rename;
    syncBuiltinESMExports();
  }
  assert.equal(snapshots.length, 2);
  const pending = JSON.parse(snapshots[0]);
  assert.deepEqual(pending.pending.map((i: any) => i.id), ["ic:5"]);
  assert.ok(pending.seen["ic:5"]);
  assert.equal(JSON.parse(snapshots[1]).pending, null);

  // Leave the state of the pending save, as a run that stops before clearing it does.
  writeFileSync(path, snapshots[0]);
  stub({ comments: [comment(5, "delivery")] });
  const dry = await runCheck(opts({ now: at(3), dryRun: true }));
  assert.deepEqual(dry.result.new.map((i: any) => [i.id, i.redelivered]), [["ic:5", true]]);
  assert.equal(readFileSync(path, "utf8"), snapshots[0]);
  const redelivered = await runCheck(opts({ now: at(3) }));
  assert.equal(redelivered.code, 0);
  assert.deepEqual(redelivered.result.new.map((i: any) => [i.id, i.redelivered]), [["ic:5", true]]);
  assert.equal(saved().pending, null);
  stub({ comments: [comment(5, "delivery")] });
  assert.deepEqual((await runCheck(opts({ now: at(4) }))).result.new, []);
});
