// thread.test.ts — a thread as every reader of the toolset gets it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { closingKeys, inLanes, LANES, parseItem, readThread, searchThreads, SEARCH_LIMIT } from "./thread.ts";

const realFetch = globalThis.fetch;
let calls: string[] = [];

/** Answers REST paths from a table. */
function stub(table: Record<string, unknown>): void {
  calls = [];
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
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
  assert.deepEqual(closingKeys("Fixes https://github.com/o/x/issues/4.", "o/r"), ["o/x#4"], "an issue named by its address");
  assert.deepEqual(closingKeys("`Closes #1` and\n```\nCloses #2\n```\nCloses #3", "o/r"), ["o/r#3"], "GitHub reads no keyword in code");
  assert.deepEqual(closingKeys("~~~\nCloses #1\n```\n~~~\n``a ` b`` Closes #2, closes `x` #3", "o/r"), ["o/r#2"], "a tilde fence, and code spans of either length");
});

test("an issue is read whole: labels, comments, and a bot login without its suffix", async () => {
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
  });
  const t = await readThread(parseItem("o/r#5")!);
  assert.equal(t?.key, "o/r#5");
  assert.equal(t?.isPr, false);
  assert.deepEqual(t?.labels, ["category:governance"]);
  assert.equal(t?.comments[0].login, "github-actions");
  assert.equal(t?.comments[0].id, "1");
  assert.equal(t?.landed, false);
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
      pull_request: { merged_at: "2026-12-18T01:00:00Z" },
    },
    "/repos/o/r/issues/8/comments": [],
    "/repos/o/r/pulls/8": { head: { ref: "feat/x", sha: "abc", repo: { full_name: "o/r" } } },
    "/repos/o/r/git/matching-refs/heads/feat/x": [{ ref: "refs/heads/feat/x-2", object: { sha: "zzz" } }, { ref: "refs/heads/feat/x", object: { sha: "abc" } }],
    "/repos/o/r/issues/5": { number: 5, state: "open", title: "i", body: "", user: { login: "a" }, created_at: "2026-12-18T00:00:00Z", updated_at: "2026-12-18T00:00:00Z", labels: [{ name: "type:fix" }] },
    "/repos/o/r/issues/5/comments": [],
  });
  const t = await readThread(parseItem("o/r#8")!, { closes: true, headBranch: true });
  assert.equal(t?.isPr, true);
  assert.equal(t?.state, "merged");
  assert.equal(t?.headBranch, "feat/x");
  assert.deepEqual(t?.closes.map((c) => c.key), ["o/r#5"]);
  assert.deepEqual(t?.closes[0].labels, ["type:fix"]);
});

test("a pull request's description that closes a pull request names no issue", async () => {
  const pr = (number: number, body: string) => ({ number, state: "open", title: "pr", body, labels: [], pull_request: { merged_at: null } });
  stub({ "/repos/o/r/issues/8": pr(8, "Closes #9"), "/repos/o/r/issues/8/comments": [], "/repos/o/r/issues/9": pr(9, ""), "/repos/o/r/issues/9/comments": [] });
  assert.deepEqual((await readThread(parseItem("o/r#8")!, { closes: true }))?.closes, []);
});

test("a head branch the remote no longer holds at the PR's head is empty, and a missing number is null", async () => {
  stub({
    "/repos/o/r/issues/8": { number: 8, state: "closed", title: "pr", body: "", user: { login: "a" }, created_at: "2026-12-18T00:00:00Z", updated_at: "2026-12-18T00:00:00Z", labels: [], pull_request: {} },
    "/repos/o/r/issues/8/comments": [],
    "/repos/o/r/pulls/8": { head: { ref: "feat/x", sha: "abc", repo: { full_name: "o/r" } } },
    "/repos/o/r/git/matching-refs/heads/feat/x": [{ ref: "refs/heads/feat/x", object: { sha: "moved" } }, { ref: "refs/heads/feat/x-2", object: { sha: "abc" } }],
  });
  assert.equal((await readThread(parseItem("o/r#8")!, { headBranch: true }))?.headBranch, "");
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
  assert.equal((await readThread(parseItem("o/r#5")!, { landed: true }))?.landed, true);
});

test("a merged pull request that only mentions an issue, or an open one that closes it, does not land it", async () => {
  const by = (body: string, merged_at: string | null) => ({ event: "cross-referenced", source: { issue: { body, repository: { full_name: "o/r" }, pull_request: { merged_at } } } });
  stub({
    "/repos/o/r/issues/5": { number: 5, state: "open", title: "i", body: "", labels: [] },
    "/repos/o/r/issues/5/comments": [],
    "/repos/o/r/issues/5/timeline": [by("See #5", "2026-12-18T02:00:00Z"), by("Closes #5", null)],
  });
  assert.equal((await readThread(parseItem("o/r#5")!, { landed: true }))?.landed, false);
});

test("a closed issue carries why it was closed", async () => {
  stub({
    "/repos/o/r/issues/5": { number: 5, state: "closed", state_reason: "not_planned", title: "i", body: "", labels: [] },
    "/repos/o/r/issues/5/comments": [],
  });
  assert.equal((await readThread(parseItem("o/r#5")!))?.stateReason, "not_planned");
});

test("a read takes only the parts it is asked for", async () => {
  stub({
    "/repos/o/r/issues/8": { number: 8, state: "open", title: "pr", body: "Closes #5", labels: [], pull_request: { merged_at: null } },
    "/repos/o/r/issues/8/comments": [],
  });
  await readThread(parseItem("o/r#8")!);
  assert.deepEqual(calls, ["/repos/o/r/issues/8", "/repos/o/r/issues/8/comments"]);
});

test("a search reads every page, and says when GitHub has more than it returns", async () => {
  const found = (n: number) => ({ number: n, state: "open", title: "", body: "", labels: [], repository_url: "https://api.github.com/repos/o/r" });
  const total = SEARCH_LIMIT + 1;
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    if (url.pathname !== "/search/issues") return new Response("[]");
    assert.deepEqual([url.searchParams.get("sort"), url.searchParams.get("order")], ["updated", "desc"], "what is cut off changed longest ago");
    const first = (Number(url.searchParams.get("page")) - 1) * 100;
    return new Response(JSON.stringify({ total_count: total, incomplete_results: false, items: Array.from({ length: 100 }, (_, i) => found(first + i + 1)) }));
  }) as typeof fetch;
  const r = await searchThreads("q is:issue");
  assert.deepEqual([r.threads.length, r.threads.at(-1)?.key, r.total, r.truncated], [SEARCH_LIMIT, `o/r#${SEARCH_LIMIT}`, total, true]);
});

test("a search that names no kind asks for each, and joins them newest change first", async () => {
  const asked: string[] = [];
  const found = (n: number, day: number) => ({ number: n, state: "open", title: "", body: "", labels: [], updated_at: `2026-12-0${day}T00:00:00Z`, repository_url: "https://api.github.com/repos/o/r" });
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    if (url.pathname !== "/search/issues") return new Response("[]");
    const q = url.searchParams.get("q")!;
    asked.push(q);
    // What GitHub answers an app's token: a search without a kind is refused.
    if (!/ is:(issue|pr)$/.test(q)) return new Response("{}", { status: 422 });
    const items = q.endsWith("is:issue") ? [found(1, 9), found(2, 3)] : [found(3, 5)];
    return new Response(JSON.stringify({ total_count: items.length, incomplete_results: false, items }));
  }) as typeof fetch;
  const r = await searchThreads("q");
  assert.deepEqual(asked, ["q is:issue", "q is:pr"]);
  assert.deepEqual([r.threads.map((t) => t.key), r.total, r.truncated], [["o/r#1", "o/r#3", "o/r#2"], 3, false]);
});

test("a thread the token may not read is missing from a search, and the others are there", async () => {
  const found = (repo: string) => ({ number: 1, state: "open", title: "", body: "", labels: [], repository_url: `https://api.github.com/repos/${repo}` });
  globalThis.fetch = (async (input: any) => {
    const url = new URL(String(input));
    if (url.pathname === "/search/issues") return new Response(JSON.stringify({ total_count: 2, incomplete_results: false, items: [found("o/shut"), found("o/r")] }));
    return url.pathname.startsWith("/repos/o/shut/") ? new Response('{"message":"not enabled"}', { status: 403 }) : new Response("[]");
  }) as typeof fetch;
  const r = await searchThreads("q is:issue");
  assert.deepEqual([r.threads.map((t) => t.key), r.total, r.truncated], [["o/r#1"], 2, true]);
});

test("lanes keep the order and never run more than LANES reads at once", async () => {
  let [running, most] = [0, 0];
  const out = await inLanes([...Array(50).keys()], async (n) => {
    most = Math.max(most, ++running);
    await new Promise((r) => setImmediate(r));
    running--;
    return n * 2;
  });
  assert.deepEqual(out, [...Array(50).keys()].map((n) => n * 2));
  assert.equal(most, LANES);
});
