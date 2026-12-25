import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { closingKeys, FULL_READ_S, INDEX_LAG_S, ownedGrowth, ownedItems, readThread } from "./owned.ts";
import { parseItem } from "./watch.ts";

// `readThread` is what `comment` judges a new message against. It reads REST only: the GraphQL
// quota every session of the account shares must never decide whether a HOP message can be posted.

const realFetch = globalThis.fetch;
let calls: string[] = [];

/** Answers REST paths from a table; any GraphQL request fails the test. */
function stub(table: Record<string, unknown>): void {
  calls = [];
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    assert.notEqual(url.pathname, "/graphql", "readThread must not use GraphQL");
    const hit = table[url.pathname];
    if (hit === undefined) return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    return new Response(JSON.stringify(hit), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

beforeEach(() => {
  process.env.GH_TOKEN = "test-token";
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("closingKeys reads GitHub's closing keywords, with the description's own repository for #n", () => {
  const body = "## Issue\n\nCloses opencharly/plugin-distro#31 and fixes #7; implements #9, see #12.";
  assert.deepEqual(closingKeys(body, "opencharly/charly"), ["opencharly/plugin-distro#31", "opencharly/charly#7"]);
  assert.deepEqual(closingKeys("nothing here", "o/r"), []);
});

test("an issue is read whole over REST: labels, comments, and a bot login without its suffix", async () => {
  stub({
    "/repos/o/r/issues/5": {
      number: 5,
      state: "open",
      title: "t",
      body: "b",
      user: { login: "aitrawog" },
      created_at: "2026-12-18T00:00:00Z",
      updated_at: "2026-12-18T01:00:00Z",
      labels: [{ name: "category:governance" }],
    },
    "/repos/o/r/issues/5/comments": [
      { id: 1, user: { login: "github-actions[bot]" }, body: "x", created_at: "2026-12-18T00:30:00Z" },
    ],
    "/repos/o/r/issues/5/timeline": [],
  });
  const t = await readThread(parseItem("o/r#5")!);
  assert.equal(t?.key, "o/r#5");
  assert.equal(t?.isPr, false);
  assert.deepEqual(t?.labels, ["category:governance"]);
  assert.equal(t?.comments[0].login, "github-actions");
  assert.equal(t?.comments[0].id, "1");
  assert.equal(t?.landed, false);
  assert.ok(calls.every((c) => !c.endsWith("/graphql")));
});

test("a pull request carries its closed issues, merged state and head branch", async () => {
  stub({
    "/repos/o/r/issues/8": {
      number: 8,
      state: "closed",
      title: "pr",
      body: "Closes #5",
      user: { login: "aitrawog" },
      created_at: "2026-12-18T00:00:00Z",
      updated_at: "2026-12-18T01:00:00Z",
      labels: [],
      pull_request: {},
    },
    "/repos/o/r/issues/8/comments": [],
    "/repos/o/r/pulls/8": { merged: true, head: { ref: "feat/x", sha: "abc", repo: { full_name: "o/r" } } },
    "/repos/o/r/branches/feat%2Fx": { commit: { sha: "abc" } },
    "/repos/o/r/issues/5": { number: 5, state: "open", title: "i", body: "", user: { login: "a" }, created_at: "2026-12-18T00:00:00Z", updated_at: "2026-12-18T00:00:00Z", labels: [{ name: "type:fix" }] },
    "/repos/o/r/issues/5/comments": [],
    "/repos/o/r/issues/5/timeline": [],
  });
  const t = await readThread(parseItem("o/r#8")!);
  assert.equal(t?.isPr, true);
  assert.equal(t?.state, "merged");
  assert.equal(t?.headBranch, "feat/x");
  assert.deepEqual(t?.closes.map((c) => c.key), ["o/r#5"]);
  assert.deepEqual(t?.closes[0].labels, ["type:fix"]);
});

test("a head branch the remote no longer holds at the PR's head is empty, and a missing number is null", async () => {
  stub({
    "/repos/o/r/issues/8": { number: 8, state: "closed", title: "pr", body: "", user: { login: "a" }, created_at: "2026-12-18T00:00:00Z", updated_at: "2026-12-18T00:00:00Z", labels: [], pull_request: {} },
    "/repos/o/r/issues/8/comments": [],
    "/repos/o/r/pulls/8": { merged: false, head: { ref: "feat/x", sha: "abc", repo: { full_name: "o/r" } } },
    "/repos/o/r/branches/feat%2Fx": { commit: { sha: "moved" } },
  });
  assert.equal((await readThread(parseItem("o/r#8")!))?.headBranch, "");
  assert.equal(await readThread(parseItem("o/r#404")!), null);
});

test("an issue a merged pull request closes is landed", async () => {
  stub({
    "/repos/o/r/issues/5": { number: 5, state: "closed", title: "i", body: "", user: { login: "a" }, created_at: "2026-12-18T00:00:00Z", updated_at: "2026-12-18T00:00:00Z", labels: [] },
    "/repos/o/r/issues/5/comments": [],
    "/repos/o/r/issues/5/timeline": [
      { event: "cross-referenced", source: { issue: { body: "Closes #5", repository: { full_name: "o/r" }, pull_request: { merged_at: "2026-12-18T02:00:00Z" } } } },
    ],
  });
  assert.equal((await readThread(parseItem("o/r#5")!))?.landed, true);
});

/** Answers every GraphQL search with the given nodes, and keeps the search each one asked for. */
function stubSearch(nodes: unknown[], fail: () => boolean = () => false): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (_: any, init: any) => {
    asked.push(JSON.parse(init.body).variables.q);
    if (fail()) return new Response(JSON.stringify({ message: "Server Error" }), { status: 502 });
    const search = { issueCount: nodes.length, pageInfo: { hasNextPage: false, endCursor: null }, nodes };
    return new Response(JSON.stringify({ data: { search } }), { status: 200 });
  }) as typeof fetch;
  return asked;
}

const at = (epoch: number) => new Date(epoch * 1000).toISOString().slice(0, 19) + "Z";
const ARMED = Date.parse("2026-12-25T17:00:00Z") / 1000;

test("between two whole reads, a waiting watch asks only for the threads that changed since the first", async () => {
  const asked = stubSearch([]);
  const grown = ownedGrowth("o", { agent: "me", session: "" }, ARMED);
  await grown(ARMED + 300);
  await grown(ARMED + FULL_READ_S - 1);
  const changed = `org:o "me" in:body,comments updated:>=${at(ARMED - INDEX_LAG_S)} sort:updated-desc`;
  assert.deepEqual(asked, [changed, changed]);
});

test("the owned set is read whole again when the last whole read is FULL_READ_S old", async () => {
  const asked = stubSearch([]);
  const grown = ownedGrowth("o", { agent: "me", session: "" }, ARMED);
  const whole = ARMED + FULL_READ_S;
  await grown(whole);
  await grown(whole + 300);
  assert.equal(asked[0], 'org:o is:open "me" in:body,comments sort:updated-desc');
  assert.match(asked[1], /^org:o is:closed "me" /);
  assert.equal(asked[2], `org:o "me" in:body,comments updated:>=${at(whole - INDEX_LAG_S)} sort:updated-desc`);
  assert.equal(asked.length, 3);
});

test("a whole read that failed is due again at the next poll", async () => {
  let failing = true;
  const asked = stubSearch([], () => failing);
  const grown = ownedGrowth("o", { agent: "me", session: "" }, ARMED);
  await assert.rejects(grown(ARMED + FULL_READ_S));
  failing = false;
  await grown(ARMED + FULL_READ_S + 300);
  assert.equal(asked[1], asked[0]);
});

test("a thread with a new ASK to the session joins the set, with its kind", async () => {
  const body = "## ASK\n\nFrom: peer\nTo: me\n\nWill you?\n\nHarness: Claude Code\nSession: s\nModel: Anthropic Claude\nConfidence: documentation reviewed\n";
  stubSearch([
    {
      __typename: "Issue",
      number: 7,
      title: "t",
      body: "",
      state: "OPEN",
      createdAt: at(ARMED - 9000),
      updatedAt: at(ARMED + 100),
      author: { login: "peer" },
      repository: { nameWithOwner: "o/r" },
      labels: { nodes: [] },
      closedByPullRequestsReferences: { nodes: [] },
      comments: { totalCount: 1, pageInfo: { hasPreviousPage: false, startCursor: null }, nodes: [{ databaseId: 1, author: { login: "peer" }, body, createdAt: at(ARMED + 100) }] },
    },
  ]);
  const items = await ownedGrowth("o", { agent: "me", session: "" }, ARMED)(ARMED + 300);
  assert.deepEqual(items.map((i) => [i.key, i.isPr]), [["o/r#7", false]]);
});

test("an owned item carries its kind into the watch", () => {
  const owned = [
    { key: "o/r#1", isPr: true, why: [], title: "", settled: true },
    { key: "o/r#2", isPr: false, why: [], title: "" },
  ];
  assert.deepEqual(ownedItems(owned).map((i) => [i.key, i.isPr, i.settled ?? false]), [["o/r#1", true, true], ["o/r#2", false, false]]);
});
