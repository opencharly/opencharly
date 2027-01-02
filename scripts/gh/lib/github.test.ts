// github.test.ts — what the one GitHub client does while GitHub serves no requests.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

import { ghJson, GhError, RateLimitedError, READ_DEADLINE_S, READ_INTERVAL_S, refusedByGitHub, resolveToken, untilServed } from "./github.ts";

/** A clock that only `pause` moves, and what was said. */
function clock() {
  let at = 0;
  const said: string[] = [];
  return { now: () => at, pause: async (ms: number) => { at += ms; }, say: (l: string) => { said.push(l); }, said, at: () => at };
}

/** A read that fails with each status in turn, then returns "served". */
function failing(...statuses: number[]) {
  const read = async () => {
    read.calls++;
    const status = statuses.shift();
    if (status !== undefined) throw new GhError(status, `answer ${status}`);
    return "served";
  };
  read.calls = 0;
  return read;
}

test("a read waits until GitHub serves it, and says so each time", async () => {
  const c = clock();
  const read = failing(503, 502, 504, 0);
  assert.equal(await untilServed(read, c.now, c.pause, c.say), "served");
  assert.equal(c.said.length, 4);
  assert.match(c.said[0], /waiting for GitHub .*answer 503/);
  assert.equal(c.at(), 4 * READ_INTERVAL_S * 1000);
});

test("an outage longer than the deadline stays a failure with its status", async () => {
  const c = clock();
  const read = failing(...Array(1000).fill(503));
  await assert.rejects(untilServed(read, c.now, c.pause, c.say), (e: any) =>
    e instanceof GhError && e.status === 503 && /did not serve the read within 120 s: answer 503/.test(e.message));
  assert.ok(c.at() <= READ_DEADLINE_S * 1000);
});

test("an answer about the request itself is never asked for again", async () => {
  for (const status of [401, 403, 404, 422, 500]) {
    const c = clock();
    const read = failing(status);
    await assert.rejects(untilServed(read, c.now, c.pause, c.say), (e: any) => e.status === status);
    assert.equal(read.calls, 1, `status ${status}`);
  }
});

test("a refusal is GitHub's answer to the request: no outage, no rate limit and no missing token is one", async () => {
  for (const status of [400, 401, 403, 404, 422]) assert.equal(refusedByGitHub(new GhError(status, "")), true, `status ${status}`);
  for (const status of [0, 500, 503]) assert.equal(refusedByGitHub(new GhError(status, "")), false, `status ${status}`);
  assert.equal(refusedByGitHub(new RateLimitedError(0, "")), false);
  const { GH_TOKEN, GITHUB_TOKEN, PATH } = process.env;
  try {
    for (const name of ["GH_TOKEN", "GITHUB_TOKEN"]) delete process.env[name];
    process.env.PATH = "/nonexistent"; // without a PATH at all, gh is still found in the system's default one
    await assert.rejects(resolveToken(), (e: any) => e.status === 401 && !refusedByGitHub(e));
  } finally {
    for (const [name, value] of Object.entries({ GH_TOKEN, GITHUB_TOKEN, PATH })) if (value !== undefined) process.env[name] = value;
  }
});

test("the client waits for a read and sends a write once", async () => {
  const seen: string[] = [];
  const server = createServer((req, res) => {
    seen.push(req.method ?? "");
    const down = req.method === "POST" || seen.length === 1;
    res.writeHead(down ? 503 : 200, { "Content-Type": "application/json" });
    res.end(down ? '{"message":"No server is currently available"}' : '{"title":"an issue"}');
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const before = { url: process.env.GITHUB_API_URL, token: process.env.GH_TOKEN };
  process.env.GITHUB_API_URL = `http://127.0.0.1:${(server.address() as any).port}`;
  process.env.GH_TOKEN = "test";
  try {
    assert.deepEqual(await ghJson("/repos/o/r/issues/1"), { title: "an issue" });
    assert.deepEqual(seen, ["GET", "GET"]);
    await assert.rejects(ghJson("/repos/o/r/issues/1/comments", { method: "POST", body: {} }), (e: any) => e.status === 503);
    assert.deepEqual(seen, ["GET", "GET", "POST"]);
  } finally {
    server.close();
    for (const [name, value] of [["GITHUB_API_URL", before.url], ["GH_TOKEN", before.token]] as const) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});
