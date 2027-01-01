import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CORE_REPOS,
  PRODUCT_REPOS,
  commentsOf,
  currentWave,
  isServed,
  judgeIssue,
  judgeThread,
  parsePinnedRepos,
  repoClass,
  summarise,
  type GridComment,
  type GridIssue,
} from "./grid.ts";

const c = (body: string, author = "someone", createdAt = "2026-12-10T00:00:00Z"): GridComment => ({ body, author, createdAt });
const pr = (over: Partial<GridIssue["pullRequests"][number]> = {}) => ({
  repo: "opencharly/charly", number: 1, title: "fix: a thing", mergedAt: "2026-12-10T00:00:00Z",
  comments: [] as GridComment[], ...over,
});
const issue = (over: Partial<GridIssue> = {}): GridIssue => ({
  repo: "opencharly/charly", number: 10, category: "runtime", state: "CLOSED",
  createdAt: "2026-12-09T00:00:00Z", closedAt: "2026-12-10T00:00:00Z", reopened: false,
  pullRequests: [pr()], comments: [], ...over,
});

test("every pinned repository takes exactly one class, and the core and product sets match ORG.md", () => {
  const root = new URL("../../../", import.meta.url).pathname;
  const repos = parsePinnedRepos(readFileSync(`${root}/.gitmodules`, "utf8"));
  assert.ok(repos.length > 250, `expected the pinned set, got ${repos.length}`);
  const classes = new Map<string, number>();
  for (const r of repos) classes.set(repoClass(r), (classes.get(repoClass(r)) ?? 0) + 1);
  const org = readFileSync(`${root}/ORG.md`, "utf8");
  for (const name of CORE_REPOS) assert.ok(org.includes(`[${name}](https://github.com/opencharly/${name})`), `${name} is not the core table's`);
  for (const name of PRODUCT_REPOS) {
    const shown = name === ".github" ? "[.github]" : `[${name}]`;
    assert.ok(org.includes(shown), `${name} is not in ORG.md`);
  }
  const unlisted = repos.filter((r) => !org.includes(`(https://github.com/${r})`));
  assert.deepEqual(unlisted, [], `pinned repositories with no row in ORG.md: ${unlisted}`);
  assert.equal(repoClass("opencharly/opencharly"), "umbrella");
  assert.equal(repoClass("opencharly/plugin-vnc"), "plugin");
  assert.equal(repoClass("opencharly/layer-cue"), "layer");
  assert.equal(repoClass("opencharly/charly-fedora"), "package");
  assert.equal(repoClass("opencharly/asset-foo"), "data");
  // A pinned bare name that is neither core nor the umbrella must be one of the product
  // table's: an untabled name would silently join the product class above, so the test
  // names every one it finds.
  const PREFIXES = ["distro-", "charly-", "pkg-", "layer-", "plugin-", "pod-", "vm-", "box-", "cloud-", "asset-"];
  const bare = repos.map((r) => r.split("/")[1]).filter((n) => n !== "opencharly" && !PREFIXES.some((p) => n.startsWith(p)));
  const untabled = bare.filter((n) => !CORE_REPOS.has(n) && !PRODUCT_REPOS.has(n));
  assert.deepEqual(untabled, [], `pinned bare names outside the core and product tables: ${untabled}`);
});

test("the pinned set drops the .git suffix and keeps owner/repo", () => {
  const repos = parsePinnedRepos('[submodule "charly"]\n\tpath = charly\n\turl = https://github.com/opencharly/charly.git\n');
  assert.deepEqual(repos, ["opencharly/charly"]);
});

test("a merged aimed pull request serves the issue; a reopen or a revert does not", () => {
  assert.equal(isServed(issue()), true);
  assert.equal(isServed(issue({ reopened: true })), false);
  assert.equal(isServed(issue({ pullRequests: [pr({ mergedAt: null })] })), false);
  assert.equal(isServed(issue({ pullRequests: [pr({ title: "Revert \"fix: a thing\"" })] })), false);
  assert.equal(isServed(issue({ pullRequests: [pr({ title: "chore(pins): advance sdk" })] })), false);
});

test("a BLOCK by the gate's account disqualifies the round; a BLOCK by another account or slug does not", () => {
  const block = (author: string, from = "pr-validator") =>
    judgeThread([c(`## BLOCK\n\nFrom: ${from}\nTo: somebody-bee-bee\nHead: 0123456789abcdef0123456789abcdef01234567\n\n1. **C1 — x**\n`, author)]);
  assert.equal(block("github-actions").blocked, true, "the gate posts its verdict from the gate's account");
  assert.equal(block("github-actions[bot]").blocked, true, "a bot suffix on the gate's account is the same account");
  assert.equal(block("some-agent").blocked, false, "From: pr-validator on another account is not the gate's verdict");
  assert.equal(block("github-actions", "some-agent").blocked, false, "the gate's account with another From: is not a verdict");
});

test("a bare RELINQUISH disqualifies; an addressed RELINQUISH answered by a CLAIM within Time does not", () => {
  const bare = c("## RELINQUISH\n\nFrom: a-bee-a\n\ndone\n", "a");
  assert.equal(judgeThread([bare]).bareRelinquish, true);
  const addressed = c("## RELINQUISH\n\nFrom: a-bee-a\nTo: b-bee-b\n\ndone\n", "aitrawog", "2026-12-10T00:00:00Z");
  const claim = c("## CLAIM\n\nFrom: b-bee-b\n\nmine\n", "aitrawog-dot", "2026-12-10T00:30:00Z");
  assert.equal(judgeThread([addressed, claim]).bareRelinquish, false, "the target is the agent slug From:, not the account");
  const other = c("## CLAIM\n\nFrom: c-bee-c\n\nmine\n", "b", "2026-12-10T00:30:00Z");
  assert.equal(judgeThread([addressed, other]).bareRelinquish, true, "an account named b whose From: is another agent was not addressed");
  const late = c("## CLAIM\n\nFrom: b-bee-b\n\nmine\n", "aitrawog-dot", "2026-12-10T02:00:00Z");
  assert.equal(judgeThread([addressed, late]).bareRelinquish, true);
  const declined = c("## ANSWER\n\nFrom: b-bee-b\n\nno\n", "aitrawog-dot", "2026-12-10T00:10:00Z");
  assert.equal(judgeThread([addressed, declined]).bareRelinquish, true);
});

test("a gate BLOCK on an aimed merged pull request makes the served issue not clean", () => {
  const block = c("## BLOCK\n\nFrom: pr-validator\nTo: somebody-bee-bee\nHead: 0123456789abcdef0123456789abcdef01234567\n\n1. **C1 — x**\n", "github-actions");
  const v = judgeIssue(issue({ pullRequests: [pr({ comments: [block] })] }));
  assert.equal(v.served, true);
  assert.equal(v.clean, false);
  assert.match(v.reasons.join(" "), /a BLOCK precedes the PASS in a round/);
});

test("an aimed pull request that did not merge disqualifies a served issue", () => {
  const v = judgeIssue(issue({ pullRequests: [pr(), pr({ repo: "opencharly/spec", number: 2, mergedAt: null })] }));
  assert.equal(v.served, true);
  assert.equal(v.clean, false);
  assert.match(v.reasons.join(" "), /did not merge/);
});

test("a second attempt in one repository disqualifies an issue", () => {
  const v = judgeIssue(issue({ pullRequests: [pr(), pr({ number: 2 })] }));
  assert.equal(v.served, true);
  assert.equal(v.clean, false);
  assert.match(v.reasons.join(" "), /second attempt/);
});

test("the summary folds cells and the shares", () => {
  const s = summarise([issue(), issue({ number: 11 }), issue({ number: 12, category: "delivery", pullRequests: [pr({ mergedAt: null })] })], "2026-12-08T00:00:00Z", "2026-12-15T00:00:00Z", 299);
  assert.deepEqual(s.cells["core×runtime"], { d: 2, s: 2 });
  assert.deepEqual(s.cells["core×delivery"], { d: 1, s: 0 });
  assert.equal(s.populated, 2);
  assert.equal(s.coverage, 0.667);
  assert.equal(s.width, 0.5);
  assert.equal(s.cleanRate, 1);
});

test("the current wave is a Monday-to-Monday ISO week in UTC", () => {
  const w = currentWave(new Date("2026-12-15T09:00:00Z"));
  assert.equal(w.since, "2026-12-14T00:00:00Z");
  assert.equal(w.until, "2026-12-21T00:00:00Z");
});

test("a comment of the grid is its author's text, without the platform's notice", async () => {
  const realFetch = globalThis.fetch;
  process.env.GH_TOKEN = "test-token";
  globalThis.fetch = (async () => new Response(JSON.stringify([{ id: 1, user: { login: "acct" }, body: "x\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_", created_at: "2026-12-10T00:00:00Z" }]))) as typeof fetch;
  try {
    assert.deepEqual(await commentsOf("o/r", 5), [c("x\n", "acct")]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
