import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, test } from "node:test";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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

const due = () => ({ owned: [{ key: KEY, isPr: false, why: ["posted"], title: "an issue" }], dues: [], unread: [] as any[] });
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

test("a thread GitHub refuses leaves the run incomplete, and the last success where it was", async () => {
  stub({ comments: [] });
  const run = await runCheck(opts({ due: () => ({ ...due(), unread: [{ key: "opencharly/shut#1", why: "REST 403" }] }) }));
  assert.equal(run.code, 3);
  assert.deepEqual(run.result.incomplete, ["opencharly/shut#1: REST 403"]);
  assert.equal(run.result.lastSuccessAt, null);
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
  due: () => ({ owned: [{ key: KEY, isPr: true, why: ["posted"], title: "a pull request" }], dues: [], unread: [] }),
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
  const none = () => ({ owned: [], dues: [], unread: [] });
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

const dc = (id: number, body = "discussion item " + id) => ({
  id: "DC_" + id, databaseId: id, body, url: "https://github.com/" + REPO + "/discussions/9#discussioncomment-" + id,
  author: { login: "reviewer" }, createdAt: "2027-01-01T08:00:00Z", updatedAt: "2027-01-01T08:00:00Z", lastEditedAt: null,
  replies: { pageInfo: { hasPreviousPage: false, startCursor: null as string | null }, nodes: [] as any[] },
});
const before = (cursor: string) => ({ hasPreviousPage: true, startCursor: cursor as string | null });
const discussionItems = (run: { result: any }) =>
  run.result.new.filter((i: any) => i.id.startsWith("dc:")).map((i: any) => [i.id, i.kind, i.thread]);

/** A GraphQL stub with its own answer for each discussion query; every other read is the default world. */
function stubDiscussions(list: { number: number; title: string; updatedAt: string }[], answer: (query: string, variables: any) => unknown) {
  stub({ comments: [] });
  const fallback = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    if (new URL(String(input)).pathname !== "/graphql") return fallback(input, init);
    const { query, variables } = JSON.parse(String(init?.body ?? "{}"));
    const custom = answer(query, variables);
    if (custom !== undefined) return json({ data: custom });
    if (query.includes("discussions(")) return json({ data: { repository: { discussions: { nodes: list } } } });
    return json({ data: null, errors: [{ message: "unexpected query " + query }] });
  }) as typeof fetch;
}

test("every page of a discussion's comments is read", async () => {
  const hive = { number: 9, title: "hive:charly", updatedAt: "2027-01-01T08:00:00Z" };
  const asked: string[] = [];
  stubDiscussions([hive], (query, variables) => {
    if (!query.includes("discussion(number:")) return undefined;
    assert.equal(variables.n, 9);
    const cursor = /comments\(last:100, before:"([^"]+)"\)/.exec(query)?.[1] ?? "";
    asked.push(cursor);
    assert.ok(asked.length <= 3, "the comment cursor stops at the oldest page");
    const pages: Record<string, any> = {
      "": { pageInfo: before("c-new"), nodes: [dc(103)] },
      "c-new": { pageInfo: before("c-mid"), nodes: [dc(102)] },
      "c-mid": { pageInfo: { hasPreviousPage: false, startCursor: "c-old" }, nodes: [dc(101)] },
    };
    assert.ok(cursor in pages, "unknown comment cursor " + cursor);
    return { repository: { discussion: { ...hive, comments: pages[cursor] } } };
  });
  const run = await runCheck(opts());
  assert.equal(run.code, 0, JSON.stringify(run.result.incomplete));
  assert.deepEqual(asked, ["", "c-new", "c-mid"]);
  assert.deepEqual(discussionItems(run), [101, 102, 103].map((id) => ["dc:" + id, "discussion-comment", REPO + "#9"]));
});

test("every page of a discussion comment's replies is read as discussion replies", async () => {
  const hive = { number: 9, title: "hive:charly", updatedAt: "2027-01-01T08:00:00Z" };
  const parent = dc(200);
  parent.replies = { pageInfo: before("r-new"), nodes: [dc(203, "for " + SLUG)] as any[] };
  const asked: string[] = [];
  stubDiscussions([hive], (query, variables) => {
    const declared = /^(query)[(]([^)]*)[)]/.exec(query)?.[2] ?? "";
    for (const key of Object.keys(variables ?? {})) {
      assert.ok(declared.includes("$" + key + ":"), "the query does not declare variable " + key);
    }
    if (query.includes("discussion(number:")) {
      return { repository: { discussion: { ...hive, comments: { pageInfo: { hasPreviousPage: false }, nodes: [parent] } } } };
    }
    const m = /node\(id:"DC_200"\).*replies\(last:100, before:"([^"]+)"\)/.exec(query);
    if (!m) return undefined;
    asked.push(m[1]);
    assert.ok(asked.length <= 2, "the reply cursor stops at the oldest page");
    if (m[1] === "r-new") return { node: { replies: { pageInfo: before("r-mid"), nodes: [dc(202)] } } };
    assert.equal(m[1], "r-mid");
    return { node: { replies: { pageInfo: { hasPreviousPage: false, startCursor: "r-old" }, nodes: [dc(201)] } } };
  });
  const run = await runCheck(opts());
  assert.equal(run.code, 0, JSON.stringify(run.result.incomplete));
  assert.deepEqual(asked, ["r-new", "r-mid"]);
  assert.deepEqual(discussionItems(run), [
    ["dc:200", "discussion-comment", REPO + "#9"],
    ["dc:201", "discussion-reply", REPO + "#9"],
    ["dc:202", "discussion-reply", REPO + "#9"],
    ["dc:203", "discussion-reply", REPO + "#9"],
  ]);
});

test("every page of the discussion list is read", async () => {
  const discussions = [
    { number: 20, title: "another topic", updatedAt: "2027-01-01T08:02:00Z" },
    { number: 21, title: "a second topic", updatedAt: "2027-01-01T08:01:00Z" },
    { number: 9, title: "hive:charly", updatedAt: "2027-01-01T08:00:00Z" },
  ];
  const asked: (string | null)[] = [];
  stubDiscussions(discussions, (query, variables) => {
    if (query.includes("discussions(")) {
      const index = variables.after == null ? 0 : discussions.findIndex((d) => "d-" + d.number === variables.after) + 1;
      asked.push(variables.after);
      assert.ok(asked.length <= 3, "the discussion cursor stops at the last page");
      return { repository: { discussions: {
        pageInfo: { hasNextPage: index < discussions.length - 1, endCursor: "d-" + discussions[index].number },
        nodes: [discussions[index]],
      } } };
    }
    const d = discussions.find((x) => x.number === variables.n);
    if (d && query.includes("discussion(number:")) {
      return { repository: { discussion: { ...d, comments: { pageInfo: { hasPreviousPage: false }, nodes: [dc(300 + d.number, "for " + SLUG)] } } } };
    }
    return undefined;
  });
  const run = await runCheck(opts());
  assert.equal(run.code, 0, JSON.stringify(run.result.incomplete));
  assert.deepEqual(asked, [null, "d-20", "d-21"]);
  assert.deepEqual(discussionItems(run), discussions.map((d) => ["dc:" + (300 + d.number), "discussion-comment", REPO + "#" + d.number]));
});

test("another discussion reports only items naming the slug, and is read again when it changes", async () => {
  const d = { number: 30, title: "another topic", updatedAt: "2027-01-01T08:00:00Z" };
  let comments = [dc(401, "unrelated"), dc(402, "for " + SLUG)];
  let reads = 0;
  const install = () => stubDiscussions([d], (query) => {
    if (!query.includes("discussion(number:")) return undefined;
    reads++;
    return { repository: { discussion: { ...d, comments: { pageInfo: { hasPreviousPage: false }, nodes: comments } } } };
  });
  install();
  const first = await runCheck(opts({ now: at(0) }));
  assert.equal(first.code, 0, JSON.stringify(first.result.incomplete));
  assert.deepEqual(discussionItems(first), [["dc:402", "discussion-comment", REPO + "#30"]]);
  install();
  assert.deepEqual(discussionItems(await runCheck(opts({ now: at(1) }))), []);
  assert.equal(reads, 1);
  d.updatedAt = "2027-01-01T08:01:30Z";
  comments = [...comments, dc(403, SLUG + " again")];
  install();
  assert.deepEqual(discussionItems(await runCheck(opts({ now: at(2) }))), [["dc:403", "discussion-comment", REPO + "#30"]]);
  assert.equal(reads, 2);
});

test("a lock left by a process that has exited is recovered by the next run", async () => {
  const child = spawnSync(process.execPath, ["-e", ""], { encoding: "utf8" });
  assert.equal(child.status, 0);
  assert.ok(child.pid > 0);
  assert.throws(() => process.kill(child.pid, 0), { code: "ESRCH" });
  const lockPath = join(dir, "state.json.lock");
  writeFileSync(lockPath, String(child.pid));
  stub({ comments: [comment(1, "a")] });
  const base = globalThis.fetch;
  const held: string[] = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    held.push(readFileSync(lockPath, "utf8"));
    return base(input, init);
  }) as typeof fetch;
  const run = await runCheck(opts());
  assert.equal(run.code, 0, JSON.stringify(run.result));
  assert.ok(held.length > 0);
  assert.ok(held.every((pid) => pid === String(process.pid)));
  assert.deepEqual(run.result.new.map((i: any) => i.id), ["ic:1"]);
  assert.equal(existsSync(lockPath), false);
});

test("a lock file with an empty or invalid pid is recovered as stale", async () => {
  const lockPath = join(dir, "state.json.lock");
  for (const content of ["", "  \n", "not a pid", "0", "-1", "1.5"]) {
    writeFileSync(lockPath, content);
    stub({ comments: [] });
    const base = globalThis.fetch;
    let holder = "";
    globalThis.fetch = (async (input: any, init?: any) => {
      holder = readFileSync(lockPath, "utf8");
      return base(input, init);
    }) as typeof fetch;
    const run = await runCheck(opts());
    assert.equal(run.code, 0, JSON.stringify({ content, result: run.result }));
    assert.equal(holder, String(process.pid), JSON.stringify(content));
    assert.equal(existsSync(lockPath), false);
  }
  writeFileSync(lockPath, String(process.pid));
  stub({ comments: [] });
  const refused = await runCheck(opts());
  assert.equal(refused.code, 5);
  assert.equal(readFileSync(lockPath, "utf8"), String(process.pid));
});

test("a closed thread is kept for 14 days after the check first sees it closed, then dropped", async () => {
  let state = "closed";
  const install = () => {
    stub({ comments: [] });
    const base = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      if (new URL(String(input)).pathname === "/repos/" + REPO + "/issues/7") {
        return json({ number: 7, title: "an issue", state, html_url: "https://github.com/" + KEY });
      }
      return base(input, init);
    }) as typeof fetch;
  };
  const none = () => ({ owned: [], dues: [], unread: [] });
  const day = 24 * 60;
  const step = async (minutes: number, o: Record<string, unknown> = { due: none }) => {
    install();
    const run = await runCheck(opts({ ...o, now: at(minutes) }));
    assert.equal(run.code, 0, JSON.stringify(run.result.incomplete));
    return run;
  };

  await step(0, {});
  assert.equal(saved().tracked[KEY].closedAt, new Date(T0).toISOString());
  state = "open";
  await step(1);
  state = "closed";
  assert.equal(saved().tracked[KEY].closedAt, null);
  await step(2);
  assert.equal(saved().tracked[KEY].closedAt, new Date(T0 + 2 * 60_000).toISOString());

  const boundary = await step(2 + 14 * day);
  assert.deepEqual(boundary.result.threads[KEY].why, ["remembered"]);
  assert.equal(saved().tracked[KEY].done, undefined);

  const expired = await step(2 + 14 * day + 1);
  assert.equal(saved().tracked[KEY].done, true);
  assert.ok(expired.result.threads[KEY]);

  const after = await step(2 + 14 * day + 2);
  assert.equal(after.result.threads[KEY], undefined);
});

test("the timeline reports only the events the check tracks", async () => {
  stub({ comments: [] });
  const base = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    if (new URL(String(input)).pathname === "/repos/" + REPO + "/issues/7/timeline") {
      return json([
        { id: 1, event: "labeled", actor: { login: "reviewer" }, created_at: "2027-01-01T08:00:00Z" },
        { id: 2, event: "closed", actor: { login: "reviewer" }, created_at: "2027-01-01T08:00:00Z" },
      ]);
    }
    return base(input, init);
  }) as typeof fetch;
  const run = await runCheck(opts());
  assert.equal(run.code, 0, JSON.stringify(run.result.incomplete));
  assert.deepEqual(run.result.new.map((i: any) => [i.kind, i.event]), [["timeline", "closed"]]);
});

/**
 * The mention scan stops at a full page whose last comment is older than its horizon.
 * Each call puts a mention on the second page, after 100 unrelated comments aged as given.
 */
function olderMentionWorld() {
  const base = "/repos/" + REPO;
  const world = { now: T0, pages: [] as number[], mentions: new Map<number, any>() };
  const install = (minutes: number, mention?: { thread: number; ageMin: number }) => {
    world.now = T0 + minutes * 60_000;
    world.pages = [];
    const iso = (ageMin: number) => new Date(world.now - ageMin * 60_000).toISOString();
    const filler = Array.from({ length: 100 }, (_, i) => ({
      ...comment(2000 + i, "unrelated"), issue_url: "https://api.github.com" + base + "/issues/90", updated_at: iso(180),
    }));
    if (mention) {
      world.mentions.set(mention.thread, {
        ...comment(mention.thread, "for " + SLUG),
        issue_url: "https://api.github.com" + base + "/issues/" + mention.thread,
        updated_at: iso(mention.ageMin),
      });
    }
    const list = [...filler, ...(mention ? [world.mentions.get(mention.thread)] : [])];
    globalThis.fetch = (async (input: any) => {
      const url = new URL(String(input));
      const path = url.pathname;
      const page = Number(url.searchParams.get("page") ?? "1");
      if (path === "/graphql") return json({ data: { repository: { discussions: { nodes: [] } } } });
      if (path === base + "/issues/comments") {
        world.pages.push(page);
        return json(list.slice((page - 1) * 100, page * 100));
      }
      const m = new RegExp("^" + base + "/issues/(\\d+)(/comments|/timeline)?$").exec(path);
      if (m) {
        const n = Number(m[1]);
        if (!m[2]) return json({ number: n, title: "thread " + n, state: "open", html_url: "https://github.com/" + REPO + "/issues/" + n });
        if (m[2] === "/comments") return json(world.mentions.has(n) ? [world.mentions.get(n)] : []);
        return json([]);
      }
      return json({ message: "unexpected " + path }, 404);
    }) as typeof fetch;
  };
  const step = async (minutes: number, mention?: { thread: number; ageMin: number }, extra: Record<string, unknown> = {}) => {
    install(minutes, mention);
    const run = await runCheck(opts({ due: () => ({ owned: [], dues: [], unread: [] }), now: at(minutes), ...extra }));
    assert.equal(run.code, 0, JSON.stringify(run.result.incomplete));
    return run;
  };
  return { world, step };
}

test("every fourth run reconciles and scans back past the last success", async () => {
  const { world, step } = olderMentionWorld();
  const first = await step(0);
  assert.equal(first.result.reconcile, true);

  const second = await step(1, { thread: 31, ageMin: 240 });
  assert.equal(second.result.reconcile, false);
  assert.deepEqual(world.pages, [1]);
  assert.equal(second.result.threads[REPO + "#31"], undefined);

  const third = await step(2, { thread: 31, ageMin: 240 });
  assert.equal(third.result.reconcile, false);
  assert.equal(third.result.threads[REPO + "#31"], undefined);

  const fourth = await step(3, { thread: 31, ageMin: 240 });
  assert.equal(fourth.result.reconcile, true);
  assert.deepEqual(world.pages, [1, 2]);
  assert.deepEqual(fourth.result.threads[REPO + "#31"].why, ["mentions-slug"]);
  assert.ok(fourth.result.new.some((i: any) => i.id === "ic:31"));
  assert.equal(saved().lastReconcileAt, new Date(T0 + 3 * 60_000).toISOString());

  const flags: boolean[] = [];
  for (let minutes = 4; minutes <= 7; minutes++) flags.push((await step(minutes)).result.reconcile);
  assert.deepEqual(flags, [false, false, false, true]);
});

test("a stale alert forces the next run to reconcile", async () => {
  const { world, step } = olderMentionWorld();
  await step(0);
  const onTime = await step(30, { thread: 32, ageMin: 240 });
  assert.equal(onTime.result.reconcile, false);
  assert.deepEqual(onTime.result.alerts, []);
  const late = await step(30 + 31, { thread: 32, ageMin: 240 });
  assert.deepEqual(late.result.alerts.map((a: any) => a.type), ["STALE"]);
  assert.equal(late.result.reconcile, true);
  assert.deepEqual(world.pages, [1, 2]);
  assert.deepEqual(late.result.threads[REPO + "#32"].why, ["mentions-slug"]);

  // The fourth run is the periodic reconciliation; the fifth is neither periodic nor stale.
  await step(62);
  const next = await step(63);
  assert.equal(next.result.reconcile, false);
});

test("reconcile on request scans back past the last success", async () => {
  const { world, step } = olderMentionWorld();
  await step(0);
  const asked = await step(1, { thread: 33, ageMin: 240 }, { reconcile: true });
  assert.equal(asked.result.reconcile, true);
  assert.deepEqual(world.pages, [1, 2]);
  assert.deepEqual(asked.result.threads[REPO + "#33"].why, ["mentions-slug"]);
});

function cliCheck(args: string[]) {
  // A lock held by this test stops a check that passes the argument checks before it reads GitHub.
  const lockPath = join(dir, "cli-state.json.lock");
  writeFileSync(lockPath, String(process.pid));
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("../cli.ts", import.meta.url)), "check", ...args, "--agent", SLUG, "--state", join(dir, "cli-state.json")], {
    encoding: "utf8",
    timeout: 30_000,
    env: { PATH: process.env.PATH, HOME: dir, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir, XDG_STATE_HOME: dir, TMPDIR: dir, GH_STATE_DIR: dir, GH_TOKEN: "test-token", GITHUB_API_URL: "http://127.0.0.1:9" },
  });
  assert.equal(result.error, undefined);
  assert.equal(readFileSync(lockPath, "utf8"), String(process.pid));
  assert.equal(existsSync(join(dir, "cli-state.json")), false);
  return { code: result.status, stdout: result.stdout, stderr: result.stderr.trim() };
}

test("check refuses a positional argument", () => {
  const refused = cliCheck(["extra"]);
  assert.deepEqual(refused, { code: 5, stdout: "", stderr: "gh check: check takes no positional argument (got 'extra')" });
});

test("check refuses an interval that is not a number of minutes above 0", () => {
  for (const value of ["0", "-1", "abc", ""]) {
    const args = ["--interval", value];
    const refused = cliCheck(args);
    assert.deepEqual(refused, { code: 5, stdout: "", stderr: "gh check: check --interval takes a number of minutes above 0" }, value);
  }
  for (const value of ["15", "0.5"]) {
    const accepted = cliCheck(["--interval", value]);
    assert.equal(accepted.code, 5);
    assert.equal(JSON.parse(accepted.stdout).error, "another check run holds " + join(dir, "cli-state.json.lock"));
    assert.equal(accepted.stderr, "");
  }
});

test("runCheck without state keeps each slug's state in the default state directory", async () => {
  const previous = process.env.GH_STATE_DIR;
  const stateRoot = join(dir, "default-state");
  process.env.GH_STATE_DIR = stateRoot;
  try {
    const path = join(stateRoot, "check", SLUG + ".json");
    const other = "other-bee-bee";
    const defaults = (agent = SLUG) => ({ agent, due: () => ({ owned: [], dues: [], unread: [] }), repo: REPO });
    stub({ comments: [], discussions: [{ number: 9, title: "hive:charly", updatedAt: new Date().toISOString(), comments: [dc(501)] }] });
    const first = await runCheck(defaults());
    assert.equal(first.code, 0, JSON.stringify(first.result.incomplete));
    assert.equal(first.result.state, path);
    assert.deepEqual(first.result.new.map((i: any) => i.id), ["dc:501"]);
    assert.equal(JSON.parse(readFileSync(path, "utf8")).runs, 1);

    const second = await runCheck(defaults());
    assert.equal(second.code, 0, JSON.stringify(second.result.incomplete));
    assert.equal(second.result.state, path);
    assert.deepEqual(second.result.new, []);
    assert.deepEqual(second.result.alerts, []);
    assert.equal(JSON.parse(readFileSync(path, "utf8")).runs, 2);

    const separate = await runCheck(defaults(other));
    assert.equal(separate.code, 0, JSON.stringify(separate.result.incomplete));
    assert.equal(separate.result.state, join(stateRoot, "check", other + ".json"));
    assert.equal(JSON.parse(readFileSync(separate.result.state, "utf8")).slug, other);

    const explicit = await runCheck({ ...defaults(), state: join(dir, "explicit.json") });
    assert.equal(explicit.code, 0, JSON.stringify(explicit.result.incomplete));
    assert.equal(explicit.result.state, join(dir, "explicit.json"));
    assert.equal(JSON.parse(readFileSync(path, "utf8")).runs, 2);
    assert.equal(existsSync(path + ".lock"), false);
  } finally {
    if (previous === undefined) delete process.env.GH_STATE_DIR;
    else process.env.GH_STATE_DIR = previous;
  }
});

test("a state file of another version is set aside, and the run rescans", async () => {
  const path = join(dir, "state.json");
  stub({ comments: [comment(1, "a"), comment(2, "b")] });
  await runCheck(opts({ now: at(0) }));
  const original = saved();
  for (const [n, version] of [2, "1", undefined].entries()) {
    const content = JSON.stringify({ ...original, version });
    writeFileSync(path, content);
    const now = (n + 1) * 2;
    const again = await runCheck(opts({ now: at(now) }));
    assert.equal(again.code, 0, JSON.stringify(again.result.incomplete));
    assert.deepEqual(again.result.alerts.map((a: any) => a.type), ["STATE_CORRUPT"], String(version));
    assert.deepEqual(again.result.new.map((i: any) => [i.id, i.reconcile]), [["ic:1", true], ["ic:2", true]]);
    assert.equal(readFileSync(path + ".corrupt-" + at(now)(), "utf8"), content);
    assert.equal(saved().version, 1);
    assert.equal(saved().runs, 1);
  }
});

interface CliGithub {
  /** Runs the CLI; without an identity it passes --agent SLUG and no --state. */
  check(args?: string[], identity?: string[], cli?: string): Promise<{ code: number | null; body: any; stdout: string; stderr: string }>;
  requests: string[];
  unexpected: string[];
  discussions: any[];
  repo: string;
  defaultState: string;
  addComment: boolean;
}

async function withCliGithub(body: (g: CliGithub) => Promise<void>): Promise<void> {
  const stateRoot = join(dir, "cli-default-state");
  const g = {
    requests: [] as string[],
    unexpected: [] as string[],
    discussions: [] as any[],
    repo: REPO,
    defaultState: join(stateRoot, "check", SLUG + ".json"),
    addComment: true,
  } as CliGithub;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;
    const send = (value: unknown, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(value));
    };
    g.requests.push(path);
    const now = new Date().toISOString();
    const mention = { ...comment(701, "for " + SLUG), issue_url: "https://api.github.com/repos/" + g.repo + "/issues/7", created_at: now, updated_at: now };
    if (path === "/search/issues") return send({ total_count: 0, incomplete_results: false, items: [] });
    if (path === "/graphql") {
      const { query, variables } = JSON.parse(raw || "{}");
      g.requests.push("graphql " + variables?.owner + "/" + variables?.name);
      if (query.includes("discussions(")) {
        return send({ data: { repository: { discussions: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: g.discussions.map(({ comments, ...d }) => d) } } } });
      }
      const d = g.discussions.find((x) => x.number === variables?.n);
      if (d && query.includes("discussion(number:")) {
        return send({ data: { repository: { discussion: { ...d, comments: { pageInfo: { hasPreviousPage: false }, nodes: d.comments } } } } });
      }
    }
    const base = "/repos/" + g.repo;
    if (path === base + "/issues/comments") return send(g.addComment ? [mention] : []);
    if (path === base + "/issues/7") return send({ number: 7, title: "an issue", state: "open", html_url: "https://github.com/" + g.repo + "/issues/7" });
    if (path === base + "/issues/7/comments") return send(g.addComment ? [mention] : []);
    if (path === base + "/issues/7/timeline") return send([]);
    // Another repository holds nothing, so a command that reads the wrong one reports other items.
    if (/^\/repos\/[^/]+\/[^/]+\/issues\/comments$/.test(path)) return send([]);
    g.unexpected.push(path);
    send({ message: "unexpected " + path }, 404);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  g.check = (args = [], identity = ["--agent", SLUG], cli = fileURLToPath(new URL("../cli.ts", import.meta.url))) =>
    new Promise((resolve, reject) => {
      const env: Record<string, string | undefined> = {
        PATH: process.env.PATH, HOME: dir, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir, XDG_STATE_HOME: dir,
        XDG_RUNTIME_DIR: dir, TMPDIR: dir, GH_STATE_DIR: stateRoot, GH_TOKEN: "test-token",
        GITHUB_API_URL: "http://127.0.0.1:" + address.port, COORD_HARNESS: "Grok Bot",
      };
      if (cli !== fileURLToPath(new URL("../cli.ts", import.meta.url))) delete env.GH_STATE_DIR;
      const child = spawn(process.execPath, [cli, "check", ...identity, ...args], { cwd: dir, env: env as NodeJS.ProcessEnv, timeout: 30_000 });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8").on("data", (s: string) => (stdout += s));
      child.stderr.setEncoding("utf8").on("data", (s: string) => (stderr += s));
      child.on("error", reject);
      child.on("close", (code, signal) => {
        if (signal) return reject(new Error("check ended with " + signal + ": " + stderr));
        let body: any = null;
        try { body = JSON.parse(stdout); } catch { /* a usage error prints no JSON */ }
        resolve({ code, body, stdout, stderr });
      });
    });
  try {
    await body(g);
    assert.deepEqual(g.unexpected, []);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

const completed = (r: { code: number | null; body: any; stdout: string; stderr: string }) => {
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.stderr, "");
  assert.deepEqual(r.body.incomplete, []);
  return r.body;
};

test("the check command without --state keeps its state in GH_STATE_DIR, and --state overrides it", async () => {
  await withCliGithub(async (g) => {
    const first = completed(await g.check());
    assert.equal(first.slug, SLUG);
    assert.equal(first.state, g.defaultState);
    assert.deepEqual(first.new.map((i: any) => i.id), ["ic:701"]);
    assert.equal(JSON.parse(readFileSync(g.defaultState, "utf8")).runs, 1);

    const second = completed(await g.check());
    assert.equal(second.state, g.defaultState);
    assert.deepEqual(second.new, []);
    assert.deepEqual(second.alerts, []);
    assert.equal(JSON.parse(readFileSync(g.defaultState, "utf8")).runs, 2);

    const explicitPath = join(dir, "chosen.json");
    const explicit = completed(await g.check(["--state", explicitPath]));
    assert.equal(explicit.state, explicitPath);
    assert.deepEqual(explicit.new.map((i: any) => i.id), ["ic:701"]);
    assert.equal(JSON.parse(readFileSync(explicitPath, "utf8")).runs, 1);
    assert.equal(JSON.parse(readFileSync(g.defaultState, "utf8")).runs, 2);
  });
});

test("the check command without --state or GH_STATE_DIR keeps its state in the toolset's git directory", async () => {
  const repo = join(dir, "toolset");
  cpSync(fileURLToPath(new URL("..", import.meta.url)), join(repo, "scripts", "gh"), { recursive: true, filter: (p) => !p.endsWith(".test.ts") });
  const init = spawnSync("git", ["init", "-q", repo], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir } });
  assert.equal(init.status, 0, init.stderr);
  await withCliGithub(async (g) => {
    const cli = join(repo, "scripts", "gh", "cli.ts");
    const path = join(repo, ".git", "charly-hop", "check", SLUG + ".json");
    const first = completed(await g.check([], ["--agent", SLUG], cli));
    assert.equal(first.state, join(realpathSync(repo), ".git", "charly-hop", "check", SLUG + ".json"));
    assert.deepEqual(first.new.map((i: any) => i.id), ["ic:701"]);
    const second = completed(await g.check([], ["--agent", SLUG], cli));
    assert.deepEqual(second.new, []);
    assert.equal(JSON.parse(readFileSync(path, "utf8")).runs, 2);
  });
});

test("the check command refuses a session that has no slug", async () => {
  await withCliGithub(async (g) => {
    // requireMe accepts a session without a slug; check itself must refuse it.
    const refused = await g.check(["--dry-run"], ["--session", "session-without-a-slug"]);
    assert.equal(refused.code, 5, refused.stdout + refused.stderr);
    assert.equal(refused.stdout, "");
    assert.equal(refused.stderr.trim(), "gh check: check needs the session's slug — pass --agent <slug>");

    const nobody = await g.check(["--dry-run"], []);
    assert.equal(nobody.code, 5, nobody.stdout + nobody.stderr);
    assert.equal(nobody.stdout, "");
    assert.match(nobody.stderr, /no session identity — pass --agent <slug>/);
    assert.deepEqual(g.requests, []);
    assert.equal(existsSync(join(dir, "cli-default-state")), false);
  });
});

test("the check command passes --dry-run to the check", async () => {
  await withCliGithub(async (g) => {
    const dry = completed(await g.check(["--dry-run"]));
    assert.deepEqual(dry.new.map((i: any) => i.id), ["ic:701"]);
    assert.equal(existsSync(g.defaultState), false);

    completed(await g.check());
    const before = readFileSync(g.defaultState, "utf8");
    completed(await g.check(["--dry-run", "--reconcile"]));
    assert.equal(readFileSync(g.defaultState, "utf8"), before);

    completed(await g.check());
    assert.equal(JSON.parse(readFileSync(g.defaultState, "utf8")).runs, 2);
  });
});

test("the check command passes --reconcile to the check", async () => {
  await withCliGithub(async (g) => {
    assert.equal(completed(await g.check()).reconcile, true);
    const normal = completed(await g.check());
    assert.equal(normal.reconcile, false);
    const firstReconcile = JSON.parse(readFileSync(g.defaultState, "utf8")).lastReconcileAt;

    const reconciled = completed(await g.check(["--reconcile"]));
    assert.equal(reconciled.reconcile, true);
    const after = JSON.parse(readFileSync(g.defaultState, "utf8"));
    assert.equal(after.runs, 3);
    assert.equal(after.lastReconcileAt, reconciled.checkedAt);
    assert.ok(Date.parse(after.lastReconcileAt) >= Date.parse(firstReconcile));
  });
});

test("the check command passes --hive to the check", async () => {
  await withCliGithub(async (g) => {
    g.addComment = false;
    const updatedAt = new Date().toISOString();
    g.discussions.push(
      { number: 9, title: "hive:charly", updatedAt, comments: [dc(801, "charly hive")] },
      { number: 10, title: "hive:deploy", updatedAt, comments: [dc(802, "deploy hive")] },
    );
    const normal = completed(await g.check(["--dry-run"]));
    assert.deepEqual(normal.new.map((i: any) => i.id), ["dc:801"]);
    for (const hive of ["deploy", "hive:deploy"]) {
      const selected = completed(await g.check(["--dry-run", "--hive", hive]));
      assert.deepEqual(selected.new.map((i: any) => [i.id, i.discussion]), [["dc:802", "hive:deploy"]]);
    }
  });
});

test("the check command passes --repo to the check", async () => {
  await withCliGithub(async (g) => {
    g.repo = "example-owner/example-repo";
    const normal = completed(await g.check(["--dry-run"]));
    assert.deepEqual(normal.new, []);
    assert.ok(g.requests.includes("/repos/" + REPO + "/issues/comments"));
    assert.ok(!g.requests.includes("/repos/" + g.repo + "/issues/comments"));

    g.requests.length = 0;
    const selected = completed(await g.check(["--dry-run", "--repo", g.repo]));
    assert.deepEqual(selected.new.map((i: any) => [i.id, i.thread]), [["ic:701", g.repo + "#7"]]);
    assert.ok(g.requests.includes("/repos/" + g.repo + "/issues/comments"));
    assert.ok(g.requests.includes("graphql " + g.repo));
    assert.ok(!g.requests.some((r) => r.startsWith("/repos/" + REPO + "/")));
    assert.ok(!g.requests.includes("graphql " + REPO));
  });
});

test("the check command passes --interval to the check", async () => {
  await withCliGithub(async (g) => {
    completed(await g.check());
    const age = () => {
      const s = JSON.parse(readFileSync(g.defaultState, "utf8"));
      s.lastSuccessAt = new Date(Date.now() - 10 * 60_000).toISOString();
      writeFileSync(g.defaultState, JSON.stringify(s));
    };
    age();
    assert.deepEqual(completed(await g.check(["--dry-run"])).alerts, []);
    assert.deepEqual(completed(await g.check(["--dry-run", "--interval", "2"])).alerts.map((a: any) => a.type), ["STALE"]);
  });
});
