import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { FULL_READ_S, INDEX_LAG_S, callsFor, helpWanted, inFlightThreads, ownedGrowth, ownedItems } from "./owned.ts";

const realFetch = globalThis.fetch;
beforeEach(() => {
  process.env.GH_TOKEN = "test-token";
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Answers every search with the given issues and every other read with `comments`, and keeps the search each one asked for. */
function stubSearch(items: unknown[], fail: () => boolean = () => false, comments: unknown[] = []): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    if (url.pathname !== "/search/issues") return new Response(JSON.stringify(comments), { status: 200 });
    asked.push(url.searchParams.get("q")!);
    if (fail()) return new Response(JSON.stringify({ message: "Server Error" }), { status: 500 });
    return new Response(JSON.stringify({ total_count: items.length, incomplete_results: false, items }), { status: 200 });
  }) as typeof fetch;
  return asked;
}

/** The searches a query that names no kind becomes. */
const bothKinds = (q: string) => [`${q} is:issue`, `${q} is:pr`];
const at = (epoch: number) => new Date(epoch * 1000).toISOString().slice(0, 19) + "Z";
const ARMED = Date.parse("2026-12-25T17:00:00Z") / 1000;

test("between two whole reads, a waiting watch asks only for the threads that changed since the first", async () => {
  const asked = stubSearch([]);
  const grown = ownedGrowth("o", { agent: "me-bee-bee", session: "" }, ARMED);
  await grown(ARMED + 300);
  await grown(ARMED + FULL_READ_S - 1);
  const changed = `org:o "me-bee-bee" in:body,comments updated:>=${at(ARMED - INDEX_LAG_S)}`;
  assert.deepEqual(asked, [changed, changed].flatMap(bothKinds));
});

test("the owned set is read whole again when the last whole read is FULL_READ_S old", async () => {
  const asked = stubSearch([]);
  const grown = ownedGrowth("o", { agent: "me-bee-bee", session: "" }, ARMED);
  const whole = ARMED + FULL_READ_S;
  await grown(whole);
  await grown(whole + 300);
  assert.deepEqual(asked.slice(0, 2), bothKinds('org:o is:open "me-bee-bee" in:body,comments'));
  for (const q of asked.slice(2, 4)) assert.match(q, /^org:o is:closed "me-bee-bee" /);
  assert.deepEqual(asked.slice(4), bothKinds(`org:o "me-bee-bee" in:body,comments updated:>=${at(whole - INDEX_LAG_S)}`));
});

test("a whole read that failed is due again at the next poll", async () => {
  let failing = true;
  const asked = stubSearch([], () => failing);
  const grown = ownedGrowth("o", { agent: "me-bee-bee", session: "" }, ARMED);
  await assert.rejects(grown(ARMED + FULL_READ_S));
  failing = false;
  await grown(ARMED + FULL_READ_S + 300);
  assert.equal(asked[1], asked[0]);
});

test("a thread with a new ASK to the session joins the set", async () => {
  const body = "## ASK\n\nFrom: peer-bee-worker\nTo: me-bee-bee\n\nWill you?\n\nHarness: Claude Code\nSession: s\nModel: Anthropic Claude\nConfidence: documentation reviewed\n";
  const thread = { number: 7, title: "t", body: "", state: "open", created_at: at(ARMED - 9000), updated_at: at(ARMED + 100), user: { login: "peer-bee-worker" }, labels: [], repository_url: "https://api.github.com/repos/o/r" };
  stubSearch([thread], undefined, [{ id: 1, user: { login: "peer-bee-worker" }, body, created_at: at(ARMED + 100) }]);
  const items = await ownedGrowth("o", { agent: "me-bee-bee", session: "" }, ARMED)(ARMED + 300);
  assert.deepEqual(items.map((i) => i.key), ["o/r#7"]);
});

test("the threads GitHub refuses are named, open and closed ones, and a waiting watch hears of them at each read", async () => {
  const thread = (number: number) => ({ number, title: "t", body: "", state: "open", created_at: at(ARMED), updated_at: at(ARMED), user: { login: "x" }, labels: [], repository_url: "https://api.github.com/repos/o/shut" });
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    if (url.pathname !== "/search/issues") return new Response('{"message":"not enabled"}', { status: 403 });
    const q = url.searchParams.get("q")!;
    const items = q.endsWith("is:pr") ? [] : [thread(q.includes("is:closed") ? 2 : 1)];
    return new Response(JSON.stringify({ total_count: items.length, incomplete_results: false, items }));
  }) as typeof fetch;
  const me = { agent: "me-bee-bee", session: "" };
  assert.deepEqual((await inFlightThreads("o", me, ARMED)).unread.map((u) => u.key), ["o/shut#1", "o/shut#2"]);
  const heard: string[][] = [];
  const grown = ownedGrowth("o", me, ARMED, {}, (unread) => heard.push(unread.map((u) => u.key)));
  assert.deepEqual(await grown(ARMED + 300), []);
  await grown(ARMED + FULL_READ_S);
  assert.deepEqual(heard, [["o/shut#1"], ["o/shut#1", "o/shut#2"]]);
});

test("an owned item says in the watch whether it is settled", () => {
  const owned = [
    { key: "o/r#1", isPr: true, why: [], title: "", settled: true },
    { key: "o/r#2", isPr: false, why: [], title: "" },
  ];
  assert.deepEqual(ownedItems(owned).map((i) => [i.key, i.settled ?? false]), [["o/r#1", true], ["o/r#2", false]]);
});

test("a member is offered the calls it can answer, never its own, and a share needs CLAIM", () => {
  const call = (from: string, wants: string, needs = ["requires:kvm"]) => ({ from, wants, needs, until: "2026-12-25T20:00Z", text: "x" }) as any;
  const entries = [{ key: "a/b#1", calls: [call("me", "SPIKE"), call("y", "SPIKE"), call("y", "share"), call("y", "SPIKE", ["requires:arm64"])] }] as any;
  const offered = (takes: string[]) => callsFor(entries, { slug: "me", proves: ["requires:kvm"], takes } as any).map((c) => `${c.key} ${c.from} ${c.wants}`);
  assert.deepEqual(offered(["SPIKE"]), ["a/b#1 y SPIKE"]);
  assert.deepEqual(offered(["CLAIM"]), ["a/b#1 y share"]);
  assert.deepEqual(offered(["RCA"]), []);
});

test("a session whose STATUS has ended hears no call, and asks GitHub for none", async () => {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  let asked = 0;
  globalThis.fetch = (async () => {
    asked++;
    return new Response(JSON.stringify({ total_count: 7, incomplete_results: true, items: [] }), { status: 200 });
  }) as typeof fetch;
  try {
    const at = Date.parse("2026-01-01T10:00:00Z") / 1000;
    const free = { slug: "me", hive: "hive:deploy", until: "2026-01-01T10:00Z", expiresAt: at, proves: [], takes: ["SPIKE"] } as any;
    assert.deepEqual((await helpWanted("a", free, at)).calls, []);
    assert.equal(asked, 0);
    assert.equal((await helpWanted("a", free, at - 60)).found.truncated, true, "and it says when the search was incomplete");
    assert.equal(asked > 0, true, "before that minute it asks");
  } finally {
    globalThis.fetch = realFetch;
  }
});
