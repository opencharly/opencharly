// answers.test.ts — the answers a host keeps, and what the client does with them.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { answerFile, answersDir, KEEP_DAYS, keepAnswer, keptAnswer, markRead, removeUnread } from "./answers.ts";
import { ghJson, quotaLeft } from "./github.ts";

const DAY_MS = 86_400_000;
const realFetch = globalThis.fetch;
const NAMES = ["XDG_CACHE_HOME", "GITHUB_TOKEN", "GH_TOKEN"];
const before = NAMES.map((name) => [name, process.env[name]] as const);
let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "answers-"));
  process.env.XDG_CACHE_HOME = root;
  delete process.env.GITHUB_TOKEN;
  process.env.GH_TOKEN = "token-a";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  rmSync(root, { recursive: true, force: true });
  for (const [name, value] of before) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

/** GitHub with one document at every path: `now` is what it holds. Returns what each request named. */
function github(now: () => string, headers: Record<string, string> = {}): Array<string | null> {
  const named: Array<string | null> = [];
  globalThis.fetch = (async (_: any, init: any) => {
    const etag = `"${now()}"`;
    const asked = init.headers["If-None-Match"] ?? null;
    named.push(asked);
    return asked === etag ? new Response(null, { status: 304, headers }) : new Response(JSON.stringify(now()), { status: 200, headers: { etag, ...headers } });
  }) as typeof fetch;
  return named;
}

test("a second read names the answer the first one got, and returns it when nothing changed", async () => {
  const named = github(() => "one");
  assert.equal(await ghJson("/x"), "one");
  assert.equal(await ghJson("/x"), "one");
  assert.deepEqual(named, [null, '"one"']);
});

test("a read returns what GitHub has now, never an older answer", async () => {
  let doc = "one";
  const named = github(() => doc);
  await ghJson("/x");
  doc = "two";
  assert.equal(await ghJson("/x"), "two");
  assert.equal(await ghJson("/x"), "two");
  assert.deepEqual(named, [null, '"one"', '"two"']);
});

test("another token never gets the answer of the first", async () => {
  const named = github(() => "one");
  await ghJson("/x");
  process.env.GH_TOKEN = "token-b";
  await ghJson("/x");
  assert.deepEqual(named, [null, null]);
});

test("an answer without an ETag is not kept, and a write names none", async () => {
  globalThis.fetch = (async () => new Response("[]", { status: 200 })) as typeof fetch;
  await ghJson("/search/issues?q=x");
  assert.equal(existsSync(answersDir()), false);
  const named = github(() => "one");
  await ghJson("/x");
  await ghJson("/x", { method: "POST", body: {} });
  assert.deepEqual(named, [null, null]);
});

test("the answers are private to the user, and no token or path is in a name", async () => {
  github(() => "one");
  await ghJson("/repos/o/secret");
  assert.equal(statSync(answersDir()).mode & 0o777, 0o700);
  const [name] = readdirSync(answersDir());
  assert.equal(statSync(join(answersDir(), name)).mode & 0o777, 0o600);
  assert.match(name, /^[0-9a-f]{64}\.json$/);
});

test("an answer a crash cut short counts as none", async () => {
  const file = answerFile("t", "u");
  await keepAnswer(file, { etag: "e", body: "b" });
  assert.deepEqual(await keptAnswer(file), { etag: "e", body: "b" });
  for (const text of ["", '{"etag":"e"', '{"etag":"e"}']) {
    writeFileSync(file, text);
    assert.equal(await keptAnswer(file), null, JSON.stringify(text));
  }
});

test("an answer nobody read for KEEP_DAYS is removed, and a read keeps it", async () => {
  const now = Date.now();
  const [read, unread] = [answerFile("t", "read"), answerFile("t", "unread")];
  for (const file of [read, unread]) {
    await keepAnswer(file, { etag: "e", body: "b" });
    const old = new Date(now - (KEEP_DAYS + 1) * DAY_MS);
    utimesSync(file, old, old);
  }
  await markRead(read, now);
  await removeUnread(answersDir(), now);
  assert.deepEqual([existsSync(read), existsSync(unread)], [true, false]);
});

test("the client itself keeps what it reads and removes what nobody read", async () => {
  github(() => "one");
  await ghJson("/read");
  const [name] = readdirSync(answersDir());
  const old = new Date(Date.now() - (KEEP_DAYS - 1) * DAY_MS);
  utimesSync(join(answersDir(), name), old, old);
  await ghJson("/read");
  assert.ok(Date.now() - statSync(join(answersDir(), name)).mtimeMs < DAY_MS, "a read of an unchanged answer notes that it is in use");

  // A directory is swept once in a process, by the first answer it keeps: this one is new to it.
  process.env.XDG_CACHE_HOME = join(root, "other");
  const unread = answerFile("t", "unread");
  mkdirSync(answersDir(), { recursive: true });
  writeFileSync(unread, "{}");
  const gone = new Date(Date.now() - (KEEP_DAYS + 1) * DAY_MS);
  utimesSync(unread, gone, gone);
  await ghJson("/read");
  assert.equal(existsSync(unread), false);
});

test("quotaLeft is the least any core counter has left, until that counter resets", async () => {
  const now = Math.floor(Date.now() / 1000);
  const answer = (left: number, resetAt: number, resource = "core") => github(() => "one", { "x-ratelimit-remaining": String(left), "x-ratelimit-reset": String(resetAt), "x-ratelimit-resource": resource });
  answer(4000, now + 100);
  await ghJson("/pulls");
  answer(150, now + 50);
  await ghJson("/issues");
  answer(3, now + 10, "search");
  await ghJson("/search");
  assert.equal(quotaLeft(now), 150);
  answer(4999, now + 3600);
  await ghJson("/issues");
  assert.equal(quotaLeft(now + 60), 4000, "the counter that was low has reset");
});

test("a relative XDG_CACHE_HOME counts as unset", () => {
  assert.equal(answersDir({ XDG_CACHE_HOME: "cache" }), answersDir({}));
  assert.equal(answersDir({ XDG_CACHE_HOME: "/c" }), "/c/charly-hop");
});
