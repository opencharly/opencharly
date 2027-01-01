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
