import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildMessage, parseMessage, type Message, type Post } from "./hop.ts";
import { addedCode, archivedProblems, asFinding, breakingSubject, citationProblems, changesCode, cueVet, descriptionAuthor, designRowId, filedKeys, footerLine, githubProducer, gitlinkMove, guardedFiles, guardedPath, implementedIssue, isDesignChange, localDiff, localProducerDocs, mixedDesignProblems, namedRepos, ownTextProblems, prProblems, producerFilesDoc, remoteProducerDocs, signOff, statProblems, submoduleUrl, voidedApproval, type DiffFile, type PrFacts } from "./prcheck.ts";
import { GIT_LOCATION_VARS } from "./sessions.ts";

// A git hook names its own repository in these variables, and the cases below would write to it.
for (const name of GIT_LOCATION_VARS) delete process.env[name];

// The schema is HOP.cue, vetted by the pinned CUE binary — the same pair pr-check uses.
const cue = execFileSync("bash", [new URL("../../design-cue.sh", import.meta.url).pathname], { encoding: "utf8" }).trim().split("\n").pop()!;
// The cases vary one part of a description, so most of what they vet is the same value again. CUE
// answers each value once; `check-gh-tools.mjs --self-test` runs this suite for more than a hundred arms.
const askCue = cueVet(cue, new URL("../../../HOP.cue", import.meta.url).pathname);
const answers = new Map<string, string>();
const vet: typeof askCue = (definition, value) => {
  const key = `${definition} ${JSON.stringify(value)}`;
  const answer = answers.get(key) ?? askCue(definition, value);
  answers.set(key, answer);
  return answer;
};

const DESIGN = [
  '| D-DEMO-5 | D-DEMO-5 holds in code: no `sleep` outside the sdk readiness waits, no retry loop, no suppressed error; a gate enforces it. |',
  '| D-DEMO-1 | Comments describe present code; history is the default branch\'s `git log`. |',
  '| D-DEMO-2 | Live boundaries are tested against the real service or skipped visibly. |',
].join("\n");

let n = 0;
const post = (text: string, at: number): Post => ({ id: String(++n), at, login: "bot", msg: parseMessage(text, { as: "comment" }) });
/** A message in HOP.md section 2's form, written by the one builder; a SPIKE supports. */
const msg = (verb: Message["verb"], from: string, body: string, to: string[] = [], head?: string) =>
  buildMessage({ verb, from, to, head, body, stance: verb === "SPIKE" ? "supports" : undefined });

const MAP = [
  "**Winning candidate:** (a) — one checker",
  "",
  "| Planned change | Governing requirement | Disposition |",
  "|---|---|---|",
  '| the check fails on any finding | D-DEMO-5 — "no retry loop, no suppressed error" | conforms — a failed read is a failure |',
  '| its comments | D-DEMO-1 — "Comments describe present code" | conforms — no history in a comment |',
  '| its live read | D-DEMO-2 — "Live boundaries are tested against the real service" | conforms — it reads GitHub |',
].join("\n");
const FOOTER = "All comments on this pull request should use [HOP](https://github.com/opencharly/opencharly/blob/main/HOP.md).";
const TRAILERS = "From: author-x-bee\nHarness: Claude Code\nSession: s1\nModel: Anthropic Claude Opus 5.5\nConfidence: analysed on a live system\nAssisted-by: Claude Code Anthropic Claude Opus 5.5";
const body = (o: { map?: string; trailers?: string; verification?: string; changes?: string; footer?: string } = {}) =>
  [
    "## PR\n\nFrom: author-x-bee",
    "## Issue\nCloses acme/widget#1.",
    "## Problem statement\nThe check passed on a finding.\n- Observed behaviour: exit 0\n- Expected behaviour: exit 1",
    "## Root cause analysis\nThe exit status was dropped.",
    "## Spike\nSupports the root cause analysis: with the status kept, the check exits 1.",
    `## Changes\n${o.changes ?? "One checker."}`,
    `## Verification\n${o.verification ?? "- Gate: ran.\n- Changed path ran live: yes.\n- Cold read: one reader, every task passed."}`,
    `## Rulebook compliance\n- C3 — the map.\n\n### Plan conformance\n${o.map ?? MAP}`,
    "## Change classification\n- Change class: tooling.",
    "---",
    o.footer ?? FOOTER,
    o.trailers ?? TRAILERS,
  ].join("\n\n");

const issuePosts = (spikeBody = "Tests the RCA above.\n\n**Winner:** (a)\n\n```\n$ make check; echo rc=$?\nrc=0\n```", plan = "The plan.") => [
  post(msg("RCA", "author-x-bee", "Cause."), 1),
  post(msg("SPIKE", "author-x-bee", spikeBody), 2),
  post(msg("PLAN", "author-x-bee", plan), 3),
  post(msg("CLAIM", "author-x-bee", "Implementing."), 4),
];
const facts = (o: Partial<PrFacts> = {}): PrFacts => ({
  body: body(),
  files: [{ filename: "scripts/x.ts", additions: 3, deletions: 1 }],
  design: DESIGN,
  ownTexts: { main: ["AGENTS.md", "DESIGN.md"], head: ["AGENTS.md", "DESIGN.md"] },
  archived: [],
  issue: { key: "acme/widget#1", body: "## Problem statement\nx", posts: issuePosts() },
  prPosts: [],
  dependencies: {},
  sections: ["## Issue", "## Problem statement", "## Root cause analysis", "## Spike", "## Changes", "## Verification", "## Rulebook compliance", "## Change classification"],
  lines: { "## Verification": ["- Gate:", "- Changed path ran live:"], "## Change classification": ["- Change class:"] },
  title: "feat(gh): one checker",
  footer: FOOTER,
  breaking: { heading: "## Changes", prefix: "- Breaking change:" },
  repo: "acme/widget",
  head: "a".repeat(40),
  filed: [],
  keepers: null,
  pushed: null,
  ...o,
});
const only = (f: PrFacts) => prProblems(f, vet);

test("a description in the shape, on a claimed issue with its winner, has no finding", () => {
  assert.deepEqual(only(facts()), []);
});

test("a description without its problem statement, root cause analysis or spike has a finding for each", () => {
  for (const h of ["## Problem statement", "## Root cause analysis", "## Spike"]) {
    const absent = body().replace(new RegExp(`${h}\\n[\\s\\S]*?\\n\\n(?=## )`), "");
    assert.deepEqual(only(facts({ body: absent })), [`L1: no ${h} section`]);
    const commentOnly = body().replace(new RegExp(`(${h}\\n)[\\s\\S]*?\\n\\n(?=## )`), "$1<!-- fill me -->\n\n");
    assert.deepEqual(only(facts({ body: commentOnly })), [`L1: no ${h} section`]);
  }
});

test("the implemented issue is the one ## Issue names, by Closes or by Implements", () => {
  assert.equal(implementedIssue("## Issue\nCloses acme/widget#1\n\n## Changes\n- x"), "acme/widget#1");
  assert.equal(implementedIssue("## Issue\nImplements acme/widget#7, by its PLAN.\n\n## Changes\n- x"), "acme/widget#7");
  assert.equal(implementedIssue("## Issue\nNo issue.\n\n## Changes\nCloses acme/widget#9"), null);
  assert.equal(implementedIssue("## Changes\n- x"), null);
});

test("a section without a line the profile requires is a finding, naming the line", () => {
  const got = only(facts({ body: body({ verification: "- Gate: ran." }) }));
  assert.deepEqual(got, ["L1: ## Verification has no '- Changed path ran live:' line"]);
});

test("a required line inside another section does not count for its own", () => {
  const b = body({ verification: "- Gate: ran." }).replace("- Change class: tooling.", "- Change class: tooling.\n- Changed path ran live: yes.");
  assert.match(only(facts({ body: b })).join("\n"), /## Verification has no '- Changed path ran live:' line/);
});

test("a bare `conforms` is refused by #PlanConformance", () => {
  const map = MAP.replace("conforms — a failed read is a failure", "conforms");
  assert.match(only(facts({ body: body({ map }) })).join("\n"), /C3: ### Plan conformance does not match HOP\.cue's #PlanConformance: rows\.0\.disposition: invalid value "conforms"/);
});

test("a two-column map is refused: it has no disposition column", () => {
  const map = ["**Winning candidate:** (a) — one", "", "| Planned change | Governing requirement |", "|---|---|", '| x | D-DEMO-5 — "no retry loop" |'].join("\n");
  assert.match(only(facts({ body: body({ map }) })).join("\n"), /C3: ### Plan conformance does not match/);
});

test("a row cites a requirement by its ID; a section number stands only inside a quotation", () => {
  const row = (requirement: string) => ({ change: "x", requirement, disposition: "conforms — y" });
  for (const ok of ["D-DEMO-5", 'D-DEMO-5 — "as §14.2 gives it"', "D-DEMO-5 — “as §14.2 gives it”"]) assert.equal(vet("#MapRow", row(ok)), "", ok);
  for (const no of ['§14.2 — "one box"', 'A.6 — "the order"', "the design", "XD-DEMO-5", "D-DEMO-5, §14.2", 'D-DEMO-5 — "one box" (§14.2)', 'D-DEMO-5 — "one box (§14.2)', "D-DEMO-5 — “one box (§14.2)"]) assert.match(vet("#MapRow", row(no)), /requirement/, no);
  const map = MAP.replace('D-DEMO-1 — "Comments describe present code"', "§14.2");
  assert.match(only(facts({ body: body({ map }) })).join("\n"), /C3: ### Plan conformance does not match HOP\.cue's #PlanConformance: rows\.1\.requirement: invalid value "§14\.2"/);
});

test("a winner without its label is refused", () => {
  const map = MAP.replace("**Winning candidate:** (a) — one checker", "**Winning candidate:** the one checker");
  assert.match(only(facts({ body: body({ map }) })).join("\n"), /C3: ### Plan conformance does not match/);
});

/** An issue with two rounds: the author's SPIKE, a newer one from another share, and the PLAN. */
const twoRounds = (own: string, other: string, plan: string, stance: "supports" | "refutes" = "supports") => facts({
  issue: {
    key: "acme/widget#1", body: "x",
    posts: [
      post(msg("RCA", "author-x-bee", "Cause."), 1),
      post(msg("SPIKE", "author-x-bee", own), 2),
      post(buildMessage({ verb: "SPIKE", from: "helper-y-bee", to: [], body: other, stance }), 3),
      post(msg("PLAN", "author-x-bee", plan), 4),
      post(msg("CLAIM", "author-x-bee", "Implementing."), 5),
    ],
  },
});
const A = "**Winner:** (a)\n\nIt passed (exit 0).", B = "**Winner:** (b)\n\nIt passed (exit 0).";
const untold = (spike: string) => spike.replace(" (exit 0)", "");
const planning = (...labels: string[]) => labels.map((l) => `**Winning candidate:** ${l} — a share`).join("\n");

test("a map names the candidate of its own share when the PLAN names one for each", () => {
  assert.deepEqual(only(twoRounds(A, B, planning("(b)", "(a)"))), []);
});

test("a map with a candidate the PLAN replaced is refused", () => {
  assert.deepEqual(only(twoRounds(A, B, planning("(b)"))), ["C2: the map's winning candidate (a) is not one the latest PLAN on acme/widget#1 names: (b)"]);
});

test("a PLAN that names no winner by its label rests on the newest winning SPIKE", () => {
  assert.deepEqual(only(twoRounds(B, A, "**Winning candidate:** the retry fix")), []);
  assert.deepEqual(only(twoRounds(A, B, "The plan.")), ["C2: the map's winning candidate (a) is not one the newest SPIKE on acme/widget#1 names: (b)"]);
});

test("the exit code is asked of the newest SPIKE that names the map's winner", () => {
  assert.deepEqual(only(twoRounds(A, untold(B), planning("(a)", "(b)"))), []);
  for (const f of [twoRounds(untold(A), B, planning("(a)", "(b)")), twoRounds(A, untold(A), planning("(a)"))]) {
    const own = f.issue!.posts.filter((p) => p.msg?.body.includes("**Winner:** (a)")).at(-1)!;
    assert.deepEqual(only(f), [`C2: the winning SPIKE ${own.id} on acme/widget#1 pastes no exit code beside its output`]);
  }
});

test("a planned winner that no supporting SPIKE names is refused", () => {
  assert.deepEqual(only(twoRounds(B, A, planning("(a)", "(b)"), "refutes")), ["C2: no supporting SPIKE on acme/widget#1 names (a) as its **Winner:**"]);
});

test("without a planned label, a refuting or unlabelled SPIKE does not hide the winner before it", () => {
  assert.deepEqual(only(twoRounds(A, B, "The plan.", "refutes")), []);
  assert.deepEqual(only(twoRounds(A, "**Winner:** the retry fix (exit 0)", "The plan.")), []);
});

test("a SPIKE newer than the PLAN decides nothing", () => {
  const f = twoRounds(A, A, "The plan.");
  f.issue!.posts.push(post(msg("SPIKE", "helper-y-bee", B), 6));
  assert.deepEqual(only(f), []);
});

test("a label is read before punctuation, and a pasted line names no planned winner", () => {
  assert.deepEqual(only(twoRounds(B, A.replace("(a)", "(a)."), "**Winning candidate:** (a), one share")), []);
  const pasted = `${planning("(b)")}\n\n\`\`\`\n${planning("(a)")}\n\`\`\``;
  assert.deepEqual(only(twoRounds(A, B, pasted)), ["C2: the map's winning candidate (a) is not one the latest PLAN on acme/widget#1 names: (b)"]);
});

test("a map without a winner is a finding of its form alone", () => {
  const f = facts({ body: body({ map: MAP.replace("**Winning candidate:** (a) — one checker\n\n", "") }) });
  assert.deepEqual(only(f).filter((p) => !p.startsWith("C3:")), []);
  assert.equal(only(f).length, 1);
});

test("the PLAN decides for an issue whose description holds the spike", () => {
  const described = (plan: string, ...spikes: string[]) => facts({
    issue: {
      key: "acme/widget#1", body: "## Root cause analysis\nCause.\n\n## Spike\nSupports the RCA: (a) works.",
      posts: [...spikes.map((s) => post(msg("SPIKE", "author-x-bee", s), 1)), post(msg("PLAN", "author-x-bee", plan), 2), post(msg("CLAIM", "author-x-bee", "Implementing."), 3)],
    },
  });
  assert.deepEqual(only(described(planning("(a)"))), []);
  assert.deepEqual(only(described("The plan.")), []);
  assert.deepEqual(only(described(planning("(b)", "(a)"), B)), []);
  assert.deepEqual(only(described(planning("(b)"))), ["C2: the map's winning candidate (a) is not one the latest PLAN on acme/widget#1 names: (b)"]);
});

test("a SPIKE that names no winner by its label is refused", () => {
  for (const line of ["It passed", "**Winner:** the retry fix", "**Winner:**\n\n(a) passed", "**Winner:** (a)b", "The **Winner:** (a)", "```\n**Winner:** (a)\n```"]) {
    const f = facts({ issue: { key: "acme/widget#1", body: "x", posts: issuePosts(`${line} (exit 0).`) } });
    assert.match(only(f).join("\n"), /C2: no supporting SPIKE on acme\/widget#1 names its \*\*Winner:\*\* by its label/, line);
  }
});

test("a cited D-id with no row, and a quote not in its row, are refused; a quote is read only right after its id", () => {
  const map = MAP.replace('D-DEMO-5 — "no retry loop, no suppressed error"', 'D-DEMO-90 — "anything", D-DEMO-5 — "no retry loop and no sleep anywhere"');
  const out = only(facts({ body: body({ map }) })).join("\n");
  assert.match(out, /C3: D-DEMO-90 has no row in DESIGN\.md/);
  assert.match(out, /C3: D-DEMO-5: the quoted "no retry loop and no sleep anywhere" is not in its row/);
  const straddle = MAP.replace('D-DEMO-5 — "no retry loop, no suppressed error"', 'D-DEMO-1 and D-DEMO-5 — "no retry loop, no suppressed error"');
  assert.deepEqual(only(facts({ body: body({ map: straddle }) })), []);
});

test("Assisted-by must be the derivation of Harness and Model (spec#609)", () => {
  const trailers = TRAILERS.replace("Assisted-by: Claude Code Anthropic Claude Opus 5.5", "Assisted-by: Claude Code Anthropic Claude Opus 5.5 (analysed on a live system)");
  assert.match(only(facts({ body: body({ trailers }) })).join("\n"), /L1: Assisted-by: must be its derivation/);
});

test("a trailer line wider than the 72 columns a squash wraps at is refused", () => {
  const model = "Anthropic Claude Opus 5.5 Extended Thinking Prev";
  const trailers = TRAILERS.replace("Model: Anthropic Claude Opus 5.5", `Model: ${model}`).replace("Assisted-by: Claude Code Anthropic Claude Opus 5.5", `Assisted-by: Claude Code ${model}`);
  assert.match(only(facts({ body: body({ trailers }) })).join("\n"), /L1: Assisted-by: is 73 columns, wider than the 72/);
  assert.deepEqual(only(facts({ body: body({}) })).filter((l) => /columns/.test(l)), []);
});

test("a change whose every changed line is a comment is documentation (the tier table: 'only docs, comments …')", () => {
  const trailers = TRAILERS.replace("Confidence: analysed on a live system", "Confidence: documentation reviewed");
  const goComment = { filename: "candy/x/engine_ops.go", additions: 1, deletions: 1, patch: "@@ -22 +22 @@\n-// the out-of-tree plugin-nerdctl serve\n+// the out-of-tree plugin-containerd serve" };
  assert.deepEqual(only(facts({ body: body({ trailers }), files: [goComment] })), [], "a comment-only Go change is documentation");
  const shComment = { filename: "scripts/x.sh", additions: 2, deletions: 0, patch: "@@ -3,0 +4,2 @@\n+# what the step reads\n+" };
  assert.deepEqual(only(facts({ body: body({ trailers }), files: [shComment] })), [], "a comment-only shell change is documentation");
  const goCode = { ...goComment, patch: "@@ -22 +22 @@\n-// a comment\n+x := 1 // a comment after code" };
  assert.match(only(facts({ body: body({ trailers }), files: [goCode] })).join("\n"), /L3: 'documentation reviewed' with a non-documentation file in the diff: candy\/x\/engine_ops\.go/, "a code line makes it code");
  assert.match(only(facts({ body: body({ trailers }), files: [{ ...goComment, patch: undefined }] })).join("\n"), /non-documentation file/, "no patch to read is code, never a guess");
  assert.match(only(facts({ body: body({ trailers }), files: [{ filename: "data/x.json", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-// x\n+// y" }] })).join("\n"), /non-documentation file/, "a file type with no line comment is code");
});

test("a gitlink move is documentation when the producer changed only documentation", () => {
  const trailers = TRAILERS.replace("Confidence: analysed on a live system", "Confidence: documentation reviewed");
  const oldS = "a".repeat(40), newS = "b".repeat(40);
  const patch = `@@ -1 +1 @@\n-Subproject commit ${oldS}\n+Subproject commit ${newS}`;
  const move = { filename: "docs", additions: 1, deletions: 1, patch };
  assert.deepEqual(gitlinkMove(move), { old: oldS, new: newS });
  assert.equal(gitlinkMove({ filename: "scripts/x.ts", patch: "@@ -1 +1 @@\n-a\n+b" }), null, "an ordinary file is no gitlink move");
  assert.equal(gitlinkMove({ ...move, patch: `Subproject commit ${oldS}\nSubproject commit ${newS}` })?.new, newS, "plain Subproject lines parse too");
  assert.deepEqual(only(facts({ body: body({ trailers }), files: [{ ...move, producerDoc: true }] })), [], "a docs-only gitlink move is documentation");
  assert.match(only(facts({ body: body({ trailers }), files: [{ ...move, producerDoc: false }] })).join("\n"), /non-documentation file in the diff: docs/, "a code move stays code");
  assert.match(only(facts({ body: body({ trailers }), files: [move] })).join("\n"), /non-documentation file in the diff: docs/, "an unresolved move stays code");
  assert.equal(producerFilesDoc([{ filename: "README.md" }, { filename: "guide/x.md" }]), true);
  assert.equal(producerFilesDoc([{ filename: "README.md" }, { filename: "a.go", patch: "@@ -1 +1 @@\n-var x\n+var y" }]), false);
  assert.equal(producerFilesDoc([{ filename: "a.go", patch: "@@ -1 +1 @@\n-// old\n+// new" }]), true, "comment-only producer change is documentation");
  assert.equal(producerFilesDoc([]), false, "an empty producer diff proves nothing");
});

test("a remote gitlink move's producer is resolved from .gitmodules and its compare files", async () => {
  const GM = `[submodule "spec"]\n\tpath = spec\n\turl = https://github.com/opencharly/spec.git\n[submodule "charly/box/arch"]\n\tpath = charly/box/arch\n\turl = git@github.com:opencharly/box-arch.git\n[submodule "ext"]\n\tpath = ext\n\turl = https://gitlab.com/x/y.git\n`;
  assert.equal(submoduleUrl(GM, "spec"), "https://github.com/opencharly/spec.git");
  assert.equal(submoduleUrl(GM, "charly/box/arch"), "git@github.com:opencharly/box-arch.git");
  assert.equal(submoduleUrl(GM, "absent"), null);
  assert.equal(githubProducer("https://github.com/opencharly/spec.git"), "opencharly/spec");
  assert.equal(githubProducer("git@github.com:opencharly/box-arch.git"), "opencharly/box-arch");
  assert.equal(githubProducer("ssh://git@github.com/opencharly/x"), "opencharly/x");
  assert.equal(githubProducer("https://gitlab.com/x/y.git"), null);
  const move = { old: "a".repeat(40), new: "b".repeat(40) };
  const reader = (gitmodules: string, files: Array<{ filename: string; patch?: string }>) => ({
    file: async () => gitmodules,
    compare: async (producer: string, old: string, next: string) => {
      assert.equal(producer, "opencharly/spec");
      assert.equal(old, move.old);
      assert.equal(next, move.new);
      return files;
    },
  });
  assert.equal(await remoteProducerDocs(reader(GM, [{ filename: "README.md" }]), "o/r", "h", "spec", move), true, "a docs-only producer diff is documentation");
  assert.equal(await remoteProducerDocs(reader(GM, [{ filename: "a.go", patch: "@@ -1 +1 @@\n-x\n+y" }]), "o/r", "h", "spec", move), false, "a code file is code");
  assert.equal(await remoteProducerDocs(reader(GM, []), "o/r", "h", "spec", move), false, "an empty compare proves nothing");
  assert.equal(await remoteProducerDocs(reader(GM, Array.from({ length: 300 }, (_, i) => ({ filename: `d${i}.md` }))), "o/r", "h", "spec", move), false, "a capped compare stays code");
  assert.equal(await remoteProducerDocs(reader(GM, [{ filename: "README.md" }]), "o/r", "h", "absent", move), false, "a path not in .gitmodules stays code");
  assert.equal(await remoteProducerDocs(reader(GM, [{ filename: "README.md" }]), "o/r", "h", "ext", move), false, "a non-GitHub submodule URL stays code");
  let called = false;
  const bad = { file: async () => { throw new Error("404"); }, compare: async () => { called = true; return []; } };
  assert.equal(await remoteProducerDocs(bad, "o/r", "h", "spec", move), false, "an unreadable .gitmodules stays code");
  assert.equal(called, false);
  const badCompare = { file: async () => GM, compare: async () => { throw new Error("rate"); } };
  assert.equal(await remoteProducerDocs(badCompare, "o/r", "h", "spec", move), false, "an unreadable compare stays code");
});

test("a local gitlink move's producer diff is read from the submodule git store", () => {
  const dir = mkdtempSync(join(tmpdir(), "prcheck-gitlink-"));
  try {
    const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
    const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", env }).trim();
    const sub = join(dir, "sub");
    mkdirSync(sub);
    git(sub, "init", "-q");
    writeFileSync(join(sub, "a.go"), "package a\n");
    git(sub, "add", "a.go"); git(sub, "commit", "-qm", "init");
    const a = git(sub, "rev-parse", "HEAD");
    writeFileSync(join(sub, "README.md"), "doc\n");
    git(sub, "add", "README.md"); git(sub, "commit", "-qm", "docs");
    const b = git(sub, "rev-parse", "HEAD");
    writeFileSync(join(sub, "a.go"), "package b\n");
    git(sub, "commit", "-qam", "code");
    const c = git(sub, "rev-parse", "HEAD");
    assert.equal(localProducerDocs(dir, "sub", { old: a, new: b }), true, "a docs-only move is documentation");
    assert.equal(localProducerDocs(dir, "sub", { old: b, new: c }), false, "a code change is code");
    assert.equal(localProducerDocs(dir, "missing", { old: a, new: b }), null, "an unreadable store resolves nothing");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("'documentation reviewed' is refused on a diff with a non-documentation file", () => {
  const trailers = TRAILERS.replace("Confidence: analysed on a live system", "Confidence: documentation reviewed");
  assert.match(only(facts({ body: body({ trailers }) })).join("\n"), /L3: 'documentation reviewed' with a non-documentation file in the diff: scripts\/x\.ts/);
  assert.deepEqual(only(facts({ body: body({ trailers }), files: [{ filename: "README.md", additions: 1, deletions: 0 }] })), []);
});

test("an .mdx page is a Markdown documentation page, and its change asks for the cold read", () => {
  const trailers = TRAILERS.replace("Confidence: analysed on a live system", "Confidence: documentation reviewed");
  const page = { filename: "src/content/docs/work/the-hive.mdx", additions: 4, deletions: 2 };
  assert.deepEqual(only(facts({ body: body({ trailers }), files: [page] })), [], "an .mdx page takes the documentation tier");
  assert.equal(producerFilesDoc([{ filename: "guide/x.mdx" }]), true, "a producer's .mdx page is documentation in a gitlink move");
  const noCold = body({ trailers: TRAILERS, verification: "- Gate: ran.\n- Changed path ran live: yes." });
  assert.match(
    only(facts({ body: noCold, files: [page] })).join("\n"),
    /L1: the diff changes Markdown \(src\/content\/docs\/work\/the-hive\.mdx\), and ## Verification has no '- Cold read:' line/,
    "a change to an .mdx page is a change to Markdown and asks for the cold read",
  );
  assert.match(
    only(facts({ body: body({ trailers }), files: [{ filename: "src/components/Thing.tsx", additions: 1, deletions: 0 }] })).join("\n"),
    /L3: 'documentation reviewed' with a non-documentation file in the diff: src\/components\/Thing\.tsx/,
    "a .tsx component stays code",
  );
});

test("a mark of the other kind inside a fence ends no fence, so the sections after it are read", () => {
  const shown = body().replace("## Changes", "~~~\n```\n~~~\n\n## Changes");
  assert.deepEqual(only(facts({ body: shown })), only(facts({ body: body() })));
});

test("a pasted diff --stat must match the diff (sdk#788); paths match exactly unless git abbreviated them", () => {
  const files = [
    { filename: "deploykit/need_envelope_fill_test.go", additions: 48, deletions: 0 },
    { filename: "candy/docs-sources/charly.yml", additions: 4, deletions: 4 },
  ];
  const pasted = (lines: string) => "```\n$ git diff --stat origin/main...HEAD\n" + lines + "\n```";
  assert.deepEqual(statProblems(pasted(" deploykit/need_envelope_fill_test.go | 50 +++++"), files), [
    "C8: the pasted stat gives deploykit/need_envelope_fill_test.go 50 lines; the diff has 48",
  ]);
  // The root charly.yml is another file than candy/docs-sources/charly.yml.
  assert.deepEqual(statProblems(pasted(" charly.yml                    | 124 +++---\n candy/docs-sources/charly.yml |   8 +--"), files), []);
  assert.equal(statProblems(pasted(" .../need_envelope_fill_test.go | 50 +++++"), files).length, 1);
  assert.equal(statProblems(pasted(" .../need_envelope_fill_test.go | 50 +++++").replaceAll("```", "~~~"), files).length, 1, "either kind of fence");
  assert.deepEqual(statProblems("```\n candy/docs-sources/charly.yml | 99 +\n1\t2\tcandy/docs-sources/charly.yml\n```", files), [], "a block that shows no stat command holds no statistic");
  assert.equal(statProblems(`- ${pasted(" .../need_envelope_fill_test.go | 50 +++++")}`, files).length, 1, "a list item's fence");
  assert.equal(statProblems(pasted(" .../need_envelope_fill_test.go | 50 +++++").replaceAll("\n", "\r\n"), files).length, 1, "a description written in the browser");
});

test("a pasted --numstat row and a --shortstat total must match the diff, as --stat does", () => {
  const files = [
    { filename: "scripts/auto-close-count_test.sh", additions: 28, deletions: 31 },
    { filename: "scripts/x.sh", additions: 5, deletions: 7 },
  ];
  const block = (cmd: string, lines: string) => "```\n$ " + cmd + "\n" + lines + "\n```";
  // a histogram diff's counts, against GitHub's Myers counts
  assert.deepEqual(statProblems(block("git diff --numstat origin/main...HEAD", "29\t32\tscripts/auto-close-count_test.sh\n5\t7\tscripts/x.sh"), files), [
    "C8: the pasted numstat gives scripts/auto-close-count_test.sh +29 -32; the diff has +28 -31",
  ]);
  assert.deepEqual(statProblems(block("git diff --numstat origin/main...HEAD", "28\t31\tscripts/auto-close-count_test.sh"), files), []);
  assert.deepEqual(statProblems(block("git diff --shortstat origin/main...HEAD", " 2 files changed, 34 insertions(+), 39 deletions(-)"), files), [
    "C8: the pasted shortstat gives 2 files, +34 -39; the diff has 2 files, +33 -38",
  ]);
  assert.deepEqual(statProblems(block("git diff --shortstat origin/main...HEAD", " 2 files changed, 33 insertions(+), 38 deletions(-)"), files), []);
  // a path-limited shortstat counts a subset of the diff, so its total is not the diff's
  assert.deepEqual(statProblems(block("git diff --shortstat origin/main...HEAD -- scripts/x.sh", " 1 file changed, 5 insertions(+), 7 deletions(-)"), files), []);
  // a total with no deletions omits that clause
  assert.deepEqual(statProblems(block("git diff --shortstat origin/main...HEAD", " 1 file changed, 4 insertions(+)"), [{ filename: "a.md", additions: 4, deletions: 0 }]), []);
});

test("an unanswered BLOCK is refused; an ANSWER after it answers it", () => {
  const block = post(msg("BLOCK", "pr-validator", "1. A finding.", ["author-x-bee"], "9f2c4e1a7b3d5f60812e4c9a0b7d3e5f1a2c4b6d"), 10);
  assert.match(only(facts({ prPosts: [block] })).join("\n"), /C1: BLOCK \d+ has no ANSWER from author-x-bee/);
  const answer = post(msg("ANSWER", "author-x-bee", "Fixed.", ["pr-validator"]), 11);
  assert.deepEqual(only(facts({ prPosts: [block, answer] })), []);
});

test("a PLAN's Depends on: needs the author's ASK on both threads", () => {
  const posts = issuePosts(undefined, "The plan.\n\nDepends on: acme/other#7");
  const f = facts({ issue: { key: "acme/widget#1", body: "x", posts }, dependencies: { "acme/other#7": [] } });
  assert.match(only(f).join("\n"), /L3: the PLAN depends on acme\/other#7/);
  const ask = (at: number) => post(msg("ASK", "author-x-bee", "When?", ["peer-bee-worker"]), at);
  const ok = facts({ issue: { key: "acme/widget#1", body: "x", posts: [...posts, ask(5)] }, dependencies: { "acme/other#7": [ask(6)] } });
  assert.deepEqual(only(ok), []);
});

test("a description that is not on an issue's path is refused", () => {
  const none = body().replace("Closes acme/widget#1.", "Part of acme/widget#1.");
  assert.deepEqual(only(facts({ issue: null, body: none })), ["L3: the description names no issue it implements"]);
  // A wrong number is told apart from a missing line.
  assert.deepEqual(only(facts({ issue: null })), ["L3: acme/widget#1, the issue the description names, does not exist or cannot be read"]);
  const unclaimed = issuePosts().slice(0, 3);
  assert.match(only(facts({ issue: { key: "acme/widget#1", body: "x", posts: unclaimed } })).join("\n"), /L3: acme\/widget#1 is not claimed by author-x-bee/);
});

test("a helper with a share in the latest PLAN opens a pull request without the claim; a mention is not a share", () => {
  const unclaimed = (plan: string) => facts({ issue: { key: "acme/widget#1", body: "x", posts: issuePosts(undefined, plan).slice(0, 3) } });
  for (const plan of ["The plan.\n\n**Shares**\n1. The check (`author-x-bee`).", "The plan.\n\nShares: `author-x-bee`, the tests.", "The plan.\n\nThe fixtures are author-x-bee's share.", "The plan.\n\nThe tests are the share of `author-x-bee`."]) {
    assert.deepEqual(only(unclaimed(plan)), [], plan);
  }
  for (const plan of ["The plan, after `author-x-bee` asked.", "Shares: none offered.\n\nLabels: type:fix\n\n`author-x-bee` reviews.", "Shares: `author-x-bee-2`, the tests.", "The plan.\n\n`vm-*` is peer's share; `distro-*` is asked of author-x-bee.", "The plan."]) {
    assert.match(only(unclaimed(plan)).join("\n"), /L3: acme\/widget#1 is not claimed by author-x-bee, and its latest PLAN names no share for them/, plan);
  }
});

test("every finding opens with the id of the rule it enforces, as the gate's BLOCK lines need", () => {
  const variants = [
    facts({ body: body({ map: "**Winning candidate:** (a) — x\n\nNo DESIGN-governed surface — a script." }) }),
    facts({ body: body({ verification: "- Gate: ran." }) }),
    facts({ body: body({ trailers: TRAILERS.replace("Confidence: analysed on a live system", "Confidence: theoretical suggestion") }) }),
    facts({ issue: null }),
    facts({ body: body() + "\n```\n$ git diff --stat origin/main...HEAD\n scripts/x.ts | 9 +++\n```" }),
  ];
  const ids = variants.flatMap((f) => only(f)).map((p) => asFinding(p).id);
  assert.ok(ids.length >= 5, `the variants raise findings: ${ids.join(", ")}`);
  for (const id of ids) assert.match(id, /^(L[1-3]|C(?:[0-9]|1[0-2]))$/, `a rulebook id: ${id}`);
  assert.deepEqual(asFinding("C3: D-X-1 has no row in DESIGN.md"), { id: "C3", what: "D-X-1 has no row in DESIGN.md" });
  assert.throws(() => asFinding("no id here"), /without a rule id/);
  assert.equal(descriptionAuthor(body()), "author-x-bee");
  assert.equal(descriptionAuthor("## Issue\nnothing"), null);
});

test("the line before the trailer block is HOP's notice (HOP.md, the pull request template)", () => {
  assert.equal(footerLine(body()), FOOTER);
  const missing = only(facts({ body: body({ footer: "" }).replace("\n\n\n\n", "\n\n") }));
  assert.deepEqual(missing, [`L1: the line before the trailer block is not HOP's notice '${FOOTER}'`]);
  const other = only(facts({ body: body({ footer: "All comments here should use HOP." }) }));
  assert.deepEqual(other, [`L1: the line before the trailer block is not HOP's notice '${FOOTER}'`]);
});

test("a '!' subject's description carries the breaking-change line under ## Changes", () => {
  assert.equal(breakingSubject("feat(gate)!: the validator checks the contract"), true);
  assert.equal(breakingSubject("refactor!: one path"), true);
  assert.equal(breakingSubject("feat(gate): no bang"), false);
  assert.equal(breakingSubject("fix: a title that says feat!: later"), false);
  const bang = "feat(gh)!: one checker";
  assert.deepEqual(only(facts({ title: bang })), ["L1: the subject declares a breaking change ('!'), and ## Changes has no '- Breaking change:' line"]);
  assert.deepEqual(only(facts({ title: bang, body: body({ changes: "One checker.\n- Breaking change: a consumer re-runs it." }) })), []);
  assert.deepEqual(only(facts({ body: body({ changes: "One checker." }) })), [], "no '!', no line owed");
  for (const written of ["- **Breaking change:** a consumer re-runs it.", "Breaking change: none for a consumer.", "- _Breaking change:_ x"]) {
    assert.deepEqual(only(facts({ title: bang, body: body({ changes: `One checker.\n${written}` }) })), [], `the line is read without its emphasis or bullet: ${written}`);
  }
  assert.deepEqual(only(facts({ title: bang, body: body({ changes: "One checker.\n- Breaking: x" }) })).length, 1, "another word is not the line");
});

test("the local diff counts with Myers, whatever the clone's diff.algorithm says", () => {
  // The gate's facts are GitHub's, which counts with Myers. A clone configured for histogram — this
  // host's setting — hands the author one number and the gate another. 200 lines drawn from
  // five repeated values, 40 rewritten and 10 inserted, is a rewrite the two algorithms align
  // differently; the numbers below are that difference, not a fixture detail.
  const dir = mkdtempSync(join(tmpdir(), "prcheck-myers-"));
  try {
    const run = (...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" });
    run("init", "-q", ".");
    run("config", "user.email", "test@example.com");
    run("config", "user.name", "test");
    run("config", "diff.algorithm", "histogram");
    const rewrite = (mutate: boolean) => {
      let seed = 7;
      const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
      const next = Array.from({ length: 200 }, (_, i) => `x${i % 5}`);
      if (mutate) {
        for (let k = 0; k < 40; k++) next[rnd(next.length)] = `y${rnd(3)}`;
        for (let k = 0; k < 10; k++) next.splice(rnd(next.length), 0, "z");
      }
      writeFileSync(join(dir, "f.txt"), next.join("\n") + "\n");
    };
    rewrite(false);
    run("add", ".");
    run("commit", "-qm", "base");
    rewrite(true);
    run("commit", "-qam", "rewrite");

    const [file] = localDiff(dir, "HEAD~1");
    assert.deepEqual([file.filename, file.additions, file.deletions], ["f.txt", 33, 23], "Myers is pinned");
    // The fixture discriminates: the clone's own algorithm sees the same rewrite as 124/114.
    const cloneSays = run("diff", "--numstat", "HEAD~1", "HEAD").split("\t").slice(0, 2).map(Number);
    assert.deepEqual(cloneSays, [124, 114], "the fixture must diverge, or the assertion above proves nothing");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("localDiff names a renamed file by its new path and the one it had, as GitHub's file list does", () => {
  const dir = mkdtempSync(join(tmpdir(), "prcheck-rename-"));
  try {
    const run = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8" });
    run("init", "-q", "-b", "main");
    run("config", "user.email", "test@example.com");
    run("config", "user.name", "test");
    writeFileSync(join(dir, "old.md"), "one\ntwo\nthree\nfour\n");
    writeFileSync(join(dir, "kept.txt"), "k\n");
    run("add", ".");
    run("commit", "-qm", "base");
    run("mv", "old.md", "new.md");
    writeFileSync(join(dir, "new.md"), "one\ntwo\nthree\nfour\nfive\n");
    writeFileSync(join(dir, "kept.txt"), "k\nl\n");
    run("commit", "-qam", "rename");
    const files = localDiff(dir, "HEAD~1").map((f) => [f.filename, f.from, f.additions, f.deletions, /^\+five$/m.test(f.patch ?? "")]);
    assert.deepEqual(files, [["kept.txt", undefined, 1, 0, false], ["new.md", "old.md", 1, 0, true]]);
    // The fixture discriminates: git itself reports the pair as one rename.
    assert.match(run("diff", "--numstat", "HEAD~1", "HEAD"), /old\.md => new\.md/, "the fixture must be a rename, or the assertion above proves nothing");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a gate-state census beside code is not a design change", () => {
  const f = facts({
    files: [
      { filename: "scripts/gh/lib/prcheck.ts", additions: 1, deletions: 0 },
      { filename: "design/dpat-baseline.tsv", additions: 0, deletions: 1 },
    ],
  });
  assert.deepEqual(prProblems(f, vet).filter((p) => p.startsWith("C3: this change edits the design")), []);
});

test("a gate-state census beside a design change is not code", () => {
  const f = facts({
    files: [
      { filename: "design/dulling.tsv", additions: 1, deletions: 1 },
      { filename: "design/cite-baseline.tsv", additions: 0, deletions: 1 },
    ],
  });
  assert.deepEqual(prProblems(f, vet).filter((p) => p.startsWith("C3: this change edits the design")), []);
});

const file = (filename: string) => ({ filename, additions: 1, deletions: 1 });
const mixed = (...names: string[]) =>
  prProblems(facts({ repo: "opencharly/opencharly", files: names.map(file) }), vet).filter((p) => p.startsWith("C3: this change edits the design"));

test("a Markdown page or a python helper beside a design change is code, and the design's own script is not", () => {
  assert.equal(mixed("DESIGN.cue", "GRIEVANCES.md").length, 1);
  assert.equal(mixed("DESIGN.cue", "README.md").length, 1);
  assert.equal(mixed("DESIGN.cue", "docs/GRIEVANCES.md").length, 1);
  assert.equal(mixed("DESIGN.md", "scripts/design-contract.py").length, 1);
  assert.deepEqual(mixed("DESIGN.md", "scripts/design-rules.sh"), []);
});

test("a design change is design text with its checks, toolchain and censuses, and nothing else", () => {
  const is = (...names: string[]) => isDesignChange(names.map(file));
  assert.equal(is("DESIGN.md", "DESIGN.cue", "scripts/design-rules.sh", "design/schema-baseline.tsv"), true);
  assert.equal(is("DESIGN.md"), true);
  assert.equal(is("DESIGN.md", "scripts/x.ts"), false);
  assert.equal(is("GRIEVANCES.md"), false);
  assert.equal(is("design/schema-baseline.tsv"), false);
  assert.equal(is(), false);
  assert.equal(isDesignChange([{ filename: "DESIGN.md", from: "scripts/x.ts", additions: 0, deletions: 0 }]), false, "code moved over the design is code");
  assert.equal(isDesignChange([{ filename: "GRIEVANCES.md", from: "DESIGN.md", additions: 0, deletions: 0 }]), false, "design text moved into another page is mixed: the old path is design, the new page is code");
});

test("DESIGN.md beside a census alone is a design change and nothing else", () => {
  const f = facts({
    files: [
      { filename: "DESIGN.md", additions: 1, deletions: 0 },
      { filename: "design/dpat-baseline.tsv", additions: 0, deletions: 1 },
    ],
  });
  assert.deepEqual(prProblems(f, vet).filter((p) => p.startsWith("C3: this change edits the design")), []);
});

test("DESIGN.md beside code is still refused", () => {
  const f = facts({
    repo: "opencharly/opencharly",
    files: [
      { filename: "DESIGN.md", additions: 1, deletions: 0 },
      { filename: "scripts/gh/lib/prcheck.ts", additions: 1, deletions: 0 },
    ],
  });
  assert.match(prProblems(f, vet).join("\n"), /C3: this change edits the design/);
});

// --- the facts decided before the push and before the model (opencharly/opencharly#2135) ---------

test("a filed issue carries exactly one category, type and basis, or it is a finding naming the axis", () => {
  const good = { key: "acme/widget#7", labels: ["category:governance", "type:fix", "basis:rulebook", "requires:none"] };
  assert.deepEqual(only(facts({ filed: [good] })), []);
  assert.deepEqual(only(facts({ filed: [{ key: "acme/widget#8", labels: ["category:governance", "basis:rulebook"] }] })), [
    "L1: the filed issue acme/widget#8 carries 0 type: labels, not one",
  ]);
  assert.deepEqual(only(facts({ filed: [{ key: "acme/widget#9", labels: ["category:governance", "type:fix", "basis:rulebook", "basis:debt"] }] })), [
    "L1: the filed issue acme/widget#9 carries 2 basis: labels, not one",
  ]);
  assert.deepEqual(only(facts({ filed: [{ key: "acme/widget#10", labels: null }] })), ["L1: ## Filed issues names acme/widget#10, which cannot be read"]);
});

test("the filed issues are the bullet-leading full references, never a reference inside an entry's prose", () => {
  const b = "## Filed issues\n- acme/widget#7 — `category:x` — follows spec#767.\n* `acme/other#3` — the second\nSee acme/widget#99 in passing.\n\n## Next";
  assert.deepEqual(filedKeys(b), ["acme/widget#7", "acme/other#3"]);
});

test("the guarded surfaces: any root Markdown, the design with the umbrella's other CUE, the umbrella's hooks and HOP tooling, the taxonomy and review workflows, the validator's repositories", () => {
  for (const [repo, path] of [
    ["acme/widget", "AGENTS.md"], ["acme/widget", "README.md"], ["opencharly/opencharly", "HOP.cue"],
    ["opencharly/opencharly", "design/dulling.tsv"], ["opencharly/opencharly", "hooks/pre-push"],
    ["opencharly/opencharly", ".claude/hooks/pre-push-gate.sh"], ["opencharly/opencharly", "scripts/gh/lib/prcheck.ts"],
    ["opencharly/.github", "labels/taxonomy.json"], ["opencharly/.github", ".github/workflows/pr-validator.yml"],
    ["opencharly/plugin-review", "main.go"],
    ["opencharly/plugin-hop", "candy/plugin-hop/rulings.go"],
  ]) assert.equal(guardedPath(repo, path), true, `${repo} ${path}`);
  for (const [repo, path] of [
    ["acme/widget", "docs/guide.md"], ["acme/widget", ".agents/skills/x/SKILL.md"], ["acme/widget", "schema/x.cue"], ["acme/widget", "schema.cue"],
    ["opencharly/opencharly", "design/dulling-admission.tsv"], ["acme/widget", "hooks/pre-push"], ["opencharly/.github", "scripts/x.sh"],
  ]) assert.equal(guardedPath(repo, path), false, `${repo} ${path}`);
});

test("the marketplace's generated DISPATCHER.md is not guarded, unless the change also edits its generator", () => {
  const mk = "opencharly/marketplace";
  const named = (...names: string[]): DiffFile[] => names.map((filename) => ({ filename, additions: 1, deletions: 1 }));
  const corpus = named("DISPATCHER.md", "tools/skills/cue/SKILL.md", "vm/.claude-plugin/plugin.json");
  const line = "  marketplace: '@github.com/opencharly/plugin-marketplace:v2026.361.1400'";
  const refs = (minus: string, plus: string): DiffFile => ({ filename: "charly.yml", additions: 1, deletions: 1, patch: `@@ -3 +3 @@ plugin:\n${minus && `-${minus}\n`}${plus && `+${plus}`}` });
  const release = refs(line, line.replace("1400", "1500"));
  const guarded = (...files: DiffFile[]) => guardedFiles(mk, [...corpus, ...files]);

  assert.deepEqual(guarded(), []);
  assert.deepEqual(guarded(release), [], "a refresh moves references to releases");
  assert.deepEqual(guarded({ ...release, filename: "candy/charly-marketplace/charly.yml" }), [], "wherever the list of sources stands");
  assert.deepEqual(guarded({ ...release, patch: `diff --git a/charly.yml b/charly.yml\n--- a/charly.yml\n+++ b/charly.yml\n${release.patch}` }), [], "a local diff has a header");
  assert.deepEqual(guarded(refs("  sdk: '@github.com/opencharly/sdk:v0.2026361.943'", "  sdk: '@github.com/opencharly/sdk:v0.2026362.141'")), [], "a tag of a Go module");
  assert.deepEqual(guarded({ ...release, patch: `${release.patch}\n@@ -9,2 +9,2 @@ import:\n   a: b\n-  x: '@github.com/opencharly/layer-x/candy/x:v2026.1.1'\n+  x: '@github.com/opencharly/layer-x/candy/x:v2026.2.2'` }), [], "every hunk is read, and a line that stays counts for nothing");

  for (const [what, file] of Object.entries<DiffFile>({
    "a branch": refs(line, line.replace("v2026.361.1400", "main")),
    "a tag that is no release": refs(line, line.replace("1400", "1400-rc1")),
    "a move between tags that are no releases": refs(line.replace("1400", "1400-rc1"), line.replace("1400", "1500-rc1")),
    "another repository": refs(line, line.replace("plugin-marketplace", "plugin-x")),
    "another organization": refs(line, line.replace("opencharly/", "acme/")),
    "a tag of another organization": refs(line.replace("opencharly/", "acme/"), line.replace("opencharly/", "acme/").replace("1400", "1500")),
    "text beside the tag": refs(line, `${line.replace("1400", "1500")} # x`),
    "another field": refs("    family: vm", "    family: tools"),
    "a new source": refs("", line),
    "a source less": refs(line, ""),
    "a second hunk with more than a tag": { ...release, patch: `${release.patch}\n@@ -9 +9 @@\n-    family: vm\n+    family: tools` },
    "a diff GitHub leaves out": named("charly.yml")[0],
    "a diff without a hunk": { ...release, patch: "" },
    "a renamed document": { ...release, from: "old/charly.yml" },
    "a document that moves away": { ...release, filename: "old.yml", from: "charly.yml" },
    "the generator's module": named("tools/marketplace-cli/go.mod")[0],
    "a release tag in the generator's own files": { ...release, filename: "tools/marketplace-cli/go.mod" },
    "a generator's file that moves away": { ...named("x/go.mod")[0], from: "tools/marketplace-cli/go.mod" },
    "the workspace": { ...release, filename: "go.work" },
  })) assert.deepEqual(guarded(file), ["DISPATCHER.md"], what);

  assert.deepEqual(guarded(release, ...named("AGENTS.md", "README.md")), ["AGENTS.md", "README.md"]);
  assert.deepEqual(guardedFiles("acme/widget", named("DISPATCHER.md")), ["DISPATCHER.md"]);
  assert.deepEqual(signOff(guardedFacts({ repo: mk, files: [...corpus, release] })), {});
  assert.match(signOff(guardedFacts({ repo: mk, files: [...corpus, refs(line, line.replace("v2026.361.1400", "main"))] })).awaited ?? "", /guarded change \(DISPATCHER\.md\)/);
});

const said = (stance: "approves" | "refuses" | undefined, login: string, head: string, at = 9, from = "keeper") =>
  ({ ...post(buildMessage({ verb: "ANSWER", from, to: ["author-x-bee"], head, body: "Approved.", stance }), at), login });
const signed = (login: string, head: string, at = 9) => said("approves", login, head, at);
const guardedFacts = (o: Partial<PrFacts> = {}) =>
  ({ repo: "acme/widget", head: "b".repeat(40), body: body(), files: [{ filename: "AGENTS.md", additions: 1, deletions: 1 }], prPosts: [], keepers: ["k1", "k2"], ...o }) as PrFacts;

test("a guarded change awaits the keeper's ANSWER approves naming its exact head, from an account in the keeper set", () => {
  const head = "b".repeat(40);
  const awaited = { awaited: `C12: a guarded change (AGENTS.md) awaits the keeper's ANSWER approves naming head ${head}` };
  assert.deepEqual(signOff(guardedFacts({ prPosts: [signed("k2", head)] })), {});
  assert.deepEqual(signOff(guardedFacts()), awaited);
  assert.deepEqual(signOff(guardedFacts({ prPosts: [signed("someone", head)] })), {
    problem: `C12: the ANSWER approves naming head ${head} for AGENTS.md was posted by someone, not by an account in AI_REVIEW_MAINTAINER`,
  });
  const hop = guardedFacts({ repo: "opencharly/plugin-hop", files: [{ filename: "candy/plugin-hop/rulings.go", additions: 1, deletions: 1 }] });
  assert.match(signOff(hop).awaited ?? "", /awaits the keeper's ANSWER approves naming head/);
  assert.deepEqual(signOff({ ...hop, prPosts: [signed("k2", head)] }), {});
  // An approval of an earlier head is the state after every fix round: the new head's is awaited.
  assert.deepEqual(signOff(guardedFacts({ prPosts: [signed("k1", "c".repeat(40))] })), awaited);
});

test("a file moved out of a guarded place is guarded, and a design file moved beside code is mixed", () => {
  const moved = { files: [{ filename: "tools/x.ts", from: "scripts/gh/x.ts", additions: 0, deletions: 0 }], repo: "opencharly/opencharly" };
  assert.match(signOff(guardedFacts(moved)).awaited ?? "", /a guarded change \(scripts\/gh\/x\.ts\)/);
  const old = "c".repeat(40);
  assert.match(voidedApproval(guardedFacts({ ...moved, pushed: old, prPosts: [signed("k1", old)] })) ?? "", /^C12: the keeper approved head/);
  const away = [{ filename: "docs/old.txt", from: "DESIGN.md", additions: 0, deletions: 0 }];
  assert.equal(isDesignChange(away), false);
  assert.equal(mixedDesignProblems(away).length, 1);
  assert.equal(mixedDesignProblems([{ filename: "DESIGN.md", from: "scripts/x.ts", additions: 0, deletions: 0 }]).length, 1, "code moved over the design");
  assert.equal(mixedDesignProblems(["DESIGN.md", "DESIGN.cue", "design/checks.md", "scripts/design-rules.sh", "toolchain.cue", "scripts/check-toolchain.mjs", "scripts/gh/lib/rules.ts", "scripts/gh/lib/rules.test.ts", "scripts/gh/validator/context.tsv", "scripts/gh/validator/prompt.md"].map((filename) => ({ filename, additions: 1, deletions: 0 }))).length, 0, "design-related checks and scripts, toolchain, the validator's rule reader and its prompt belong to the design change");
  assert.equal(isDesignChange([{ filename: "scripts/gh/validator/prompt.md", additions: 1, deletions: 0 }]), true, "the validator's prompt is part of the design change");
  assert.equal(mixedDesignProblems([{ filename: "scripts/gh/validator/context.tsv", additions: 1, deletions: 0 }, { filename: "scripts/gh/validator/prompt.md", additions: 1, deletions: 0 }, { filename: "scripts/gh/lib/rules.test.ts", additions: 1, deletions: 0 }]).length, 0, "the table, the prompt and the rules test move together as one design change");
  assert.equal(mixedDesignProblems([{ filename: "scripts/design-rules.sh", additions: 1, deletions: 0 }, { filename: "scripts/other.sh", additions: 1, deletions: 0 }]).length, 1);
  const comment = [{ filename: "DESIGN.md", additions: 1, deletions: 0 }, { filename: "HOP.cue", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-// HOP.cue — (CUE v0.18.0).\n+// HOP.cue — (CUE v0.18.1)." }];
  assert.equal(mixedDesignProblems(comment).length, 0, "a comment-only change is documentation, not code");
  const code = [{ filename: "DESIGN.md", additions: 1, deletions: 0 }, { filename: "HOP.cue", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-// HOP.cue\n+// HOP.cue\n@@ -2 +2 @@\n-verb: \"PASS\"\n+verb: \"PASSING\"" }];
  assert.equal(mixedDesignProblems(code).length, 1, "a non-comment change beside the design is code");
});

test("a bold rule paragraph is a design row for its id and its quote, and a table row still is", () => {
  const design = "**D-LAW-1 Everything that exists is a plugin.** A plugin is the only unit.\nIt carries its own words.\n\n**D-LAW-2 Every change is part of a plan.** Text.\n";
  assert.equal(designRowId(design.split("\n")[0]), "D-LAW-1");
  assert.equal(designRowId("| D-LAW-3 | a table row |"), "D-LAW-3");
  assert.equal(designRowId("**D-LAW-2 Every change is part of a plan.** Text."), "D-LAW-2");
  assert.equal(designRowId("prose naming D-LAW-1 mid-line"), null);
  assert.deepEqual(citationProblems([{ requirement: 'D-LAW-1 — "It carries its own words"' }, { requirement: 'D-LAW-2 — "Every change is part of a plan"' }], design), []);
  assert.deepEqual(citationProblems([{ requirement: 'D-LAW-1 — "a sentence no rule carries"' }], design), ['C3: D-LAW-1: the quoted "a sentence no rule carries" is not in its row']);
  assert.deepEqual(citationProblems([{ requirement: 'D-NONE-9 — "whatever"' }], design), ["C3: D-NONE-9 has no row in DESIGN.md"]);
  assert.deepEqual(citationProblems([{ requirement: 'D-LAW-3 — "a table row"' }], design + "\n| D-LAW-3 | a table row |\n"), []);
});

test("only the keeper's own ANSWER is an approval", () => {
  const head = "b".repeat(40);
  const peer = said("approves", "k1", head, 9, "peer-bee-worker");
  assert.match(signOff(guardedFacts({ prPosts: [peer] })).awaited ?? "", /awaits the keeper's ANSWER approves/);
  const asks = { ...post(msg("ASK", "keeper", "Why this head?", ["author-x-bee"], head), 9), login: "k1" };
  assert.match(signOff(guardedFacts({ prPosts: [asks] })).awaited ?? "", /awaits the keeper's ANSWER approves/);
});

test("the keeper's latest decision on the head counts, and an ANSWER that says neither word decides nothing", () => {
  const [head, other] = ["b".repeat(40), "c".repeat(40)];
  const of = (...prPosts: PrFacts["prPosts"]) => signOff(guardedFacts({ prPosts }));
  const refused = (id: string) => ({ awaited: `C12: the keeper refused head ${head} (ANSWER ${id}): push a head that answers it and ask the keeper for that one, or wait for the keeper's ANSWER approves naming this one` });
  const [yes, no, later] = [said("approves", "k1", head, 9), said("refuses", "k2", head, 10), said("approves", "k1", head, 11)];
  assert.deepEqual(of(no), refused(no.id));
  assert.deepEqual(of(yes, no), refused(no.id), "a no after a yes withdraws it");
  assert.deepEqual(of(yes, no, later), {}, "a yes after a no counts");
  assert.match(of(said(undefined, "k1", head)).awaited ?? "", /awaits the keeper's ANSWER approves/, "an answer whose text says Approved");
  assert.deepEqual(of(yes, said(undefined, "k1", head, 10)), {}, "an answer to a side question withdraws nothing");
  assert.deepEqual(of(yes, said("refuses", "k1", other, 10)), {}, "a no to another head");
  assert.deepEqual(of(yes, said("refuses", "someone", head, 10)), {}, "a no from an account outside the keeper set");
  assert.match(of(said("refuses", "someone", head)).awaited ?? "", /awaits the keeper's ANSWER approves/);
  assert.deepEqual(signOff(guardedFacts({ files: [{ filename: "src/x.ts", additions: 1, deletions: 0 }], prPosts: [no] })), refused(no.id), "a no holds a change on any path");
});

test("an ASK to the keeper naming the head makes a change on no list await the approval too", () => {
  const [head, other] = ["b".repeat(40), "c".repeat(40)];
  const ask = (to: string, h: string) => post(msg("ASK", "author-x-bee", "May this gate land?", [to], h), 8);
  const change = (...prPosts: PrFacts["prPosts"]) =>
    signOff(guardedFacts({ repo: "opencharly/opencharly", files: [{ filename: "scripts/check-x.mjs", additions: 1, deletions: 1 }], prPosts }));
  assert.deepEqual(change(ask("keeper", head)), { awaited: `C12: this change awaits the keeper's ANSWER approves naming head ${head}` });
  assert.deepEqual(change(ask("keeper", head), signed("k1", head)), {});
  assert.deepEqual(change(ask("keeper", head), signed("someone", head)), {
    problem: `C12: the ANSWER approves naming head ${head} for this change was posted by someone, not by an account in AI_REVIEW_MAINTAINER`,
  });
  assert.match(change(ask("keeper", head), signed("k1", other)).awaited ?? "", /awaits/, "an approval of another head ends no wait");
  assert.deepEqual(change(ask("keeper", other)), {}, "a question about another head");
  assert.deepEqual(change(ask("peer-bee-worker", head)), {}, "a question to another agent");
  assert.deepEqual(change(post(msg("ASK", "stranger-bee-bee", "Is this safe?", ["keeper"], head), 8)), {}, "somebody else's question");
  assert.deepEqual(change(post(msg("ANSWER", "author-x-bee", "Done.", ["keeper"], head), 8)), {}, "a message that asks nothing");
});

test("before the push no head is signable, and an unguarded change needs no sign-off", () => {
  assert.deepEqual(signOff(guardedFacts({ keepers: null })), {});
  assert.deepEqual(signOff(guardedFacts({ files: [{ filename: "src/x.ts", additions: 1, deletions: 0 }] })), {});
});

test("a push that replaces an approved head is refused, unless the head was blocked since or the keeper was asked about the new one", () => {
  const [old, next] = ["c".repeat(40), "b".repeat(40)];
  const ask = (to: string, head: string, at: number) => post(msg("ASK", "author-x-bee", "The base moved.", [to], head), at);
  const block = (head: string, at: number) => post(msg("BLOCK", "pr-validator", "1. **C1 — x**", ["author-x-bee"], head), at);
  const round = (prPosts: PrFacts["prPosts"], o: Partial<PrFacts> = {}) => voidedApproval(guardedFacts({ pushed: old, prPosts, keepers: null, ...o }));
  const refused = new RegExp(`^C12: the keeper approved head ${old} .* replaces it with ${next}`);
  assert.match(round([signed("k1", old)]) ?? "", refused);
  // A BLOCK older than the approval was known when the keeper approved; one after it needs a new head.
  assert.match(round([block(old, 5), signed("k1", old)]) ?? "", refused);
  assert.equal(round([signed("k1", old), block(old, 10)]), null);
  assert.match(round([signed("k1", old), block("d".repeat(40), 10)]) ?? "", refused);
  // The keeper is told of the new head, by its name.
  assert.equal(round([signed("k1", old), ask("keeper", next, 10)]), null);
  assert.match(round([signed("k1", old), ask("keeper", old, 10)]) ?? "", refused);
  assert.match(round([ask("keeper", next, 5), signed("k1", old)]) ?? "", refused, "asked before the approval");
  assert.match(round([signed("k1", old), ask("someone", next, 10)]) ?? "", refused);
  // On a path of no list the approval is one that the author asked for; any other answer is just an answer.
  const unlisted = { files: [{ filename: "scripts/check-x.mjs", additions: 1, deletions: 0 }] };
  assert.match(round([ask("keeper", old, 5), signed("k1", old)], unlisted) ?? "", refused);
  assert.equal(round([ask("keeper", old, 5), signed("k1", old), ask("keeper", next, 10)], unlisted), null);
  assert.equal(round([signed("k1", old)], unlisted), null);
  assert.equal(round([ask("keeper", next, 5), signed("k1", old)], unlisted), null, "the author asked about another head");
  assert.match(round([signed("k1", old), post(msg("ASK", "stranger-bee-bee", "And this one?", ["keeper"], next), 10)]) ?? "", refused, "somebody else's question");
  // A push after the keeper's no loses nothing, and an answer that says neither word gave nothing.
  assert.equal(round([signed("k1", old), said("refuses", "k1", old, 10)]), null);
  assert.equal(round([said(undefined, "k1", old)]), null);
  // Nothing is lost: no approval of the pushed head, no new head, no keeper's account, no update round.
  assert.equal(round([signed("k1", "d".repeat(40))]), null);
  assert.equal(round([signed("k1", old)], { pushed: next }), null);
  assert.equal(round([signed("someone", old)], { keepers: ["k1"] }), null);
  assert.equal(round([signed("k1", old)], { pushed: null }), null);
});

test("the winning SPIKE pastes an exit code beside its output, fenced or inline", () => {
  const winner = (b: string) => facts({ issue: { key: "acme/widget#1", body: "x", posts: issuePosts(b) } });
  const bare = winner("Tests the RCA above.\n\n**Winner:** (a)\n\nIt worked.");
  const spikeId = bare.issue!.posts.find((p) => p.msg?.verb === "SPIKE")!.id;
  assert.deepEqual(only(bare), [`C2: the winning SPIKE ${spikeId} on acme/widget#1 pastes no exit code beside its output`]);
  assert.deepEqual(only(winner("**Winner:** (a)\n\nThe test printed `ok x 0.1s` (exit 0).")), []);
  assert.deepEqual(only(winner("**Winner:** (a)\n\n```\nexit code 1 before, rc=0 after\n```")), []);
});

test("a documentation change is exempt from the SPIKE's exit code (C2), and a Markdown change carries its cold read", () => {
  const doc = [{ filename: "docs/guide.md", additions: 2, deletions: 1 }];
  const spike = { key: "acme/widget#1", body: "x", posts: issuePosts("**Winner:** (a)\n\nThe reader passed.") };
  assert.deepEqual(only(facts({ files: doc, issue: spike })), []);
  const cold = only(facts({ files: doc, issue: spike, body: body({ verification: "- Gate: ran.\n- Changed path ran live: yes." }) }));
  assert.deepEqual(cold, ["L1: the diff changes Markdown (docs/guide.md), and ## Verification has no '- Cold read:' line"]);
  assert.deepEqual(only(facts({ body: body({ verification: "- Gate: ran.\n- Changed path ran live: yes." }) })), []);
});

test("a section runs past a fenced paste whose lines begin with '#' or '---'", () => {
  const doc = [{ filename: "docs/guide.md", additions: 2, deletions: 1 }];
  const spike = { key: "acme/widget#1", body: "x", posts: issuePosts("**Winner:** (a)\n\nThe reader passed.") };
  const fenced = "- Gate: ran.\n- Changed path ran live: yes.\n\n```\n# rule: D-DEMO-5\n---\n## not a heading\n```\n\n- Cold read: one reader, every task passed.";
  assert.deepEqual(only(facts({ files: doc, issue: spike, body: body({ verification: fenced }) })), []);
});

test("prProblems refuses a sign-off from another account, and an awaited one is no finding", () => {
  const f = facts({ files: [{ filename: "AGENTS.md", additions: 1, deletions: 0 }], keepers: ["k1"] });
  assert.deepEqual(only(f), []);
  assert.deepEqual(only({ ...f, prPosts: [signed("someone", "a".repeat(40))] }), [
    `C12: the ANSWER approves naming head ${"a".repeat(40)} for AGENTS.md was posted by someone, not by an account in AI_REVIEW_MAINTAINER`,
  ]);
});

test("a trailer block out of HOP's order is no PR message", () => {
  const [from, harness, session, ...rest] = TRAILERS.split("\n");
  const swapped = facts({ body: body({ trailers: [from, session, harness, ...rest].join("\n") }) });
  assert.match(only(swapped).join("\n"), /L1: the description is not a PR message/);
});

test("the approved head itself is no push that voids its approval", () => {
  const head = "b".repeat(40);
  assert.equal(voidedApproval({ ...guardedFacts({ prPosts: [signed("k1", head)] }), pushed: head }), null);
});

test("a closing keyword outside Issue is a finding, not a second closure", () => {
  for (const [changes, references] of [
    ["I closed acme/widget#2570.", ["closed acme/widget#2570"]],
    ["This closes #2570.", ["closes #2570"]],
    ["Fixes acme/widget#2, resolves acme/widget#3.", ["Fixes acme/widget#2", "resolves acme/widget#3"]],
    ["CLOSES: #2570", ["CLOSES: #2570"]],
    ["Fixes https://github.com/acme/widget/issues/3.", ["Fixes https://github.com/acme/widget/issues/3"]],
    ["Fixes: acme/widget#2570", ["Fixes: acme/widget#2570"]],
  ] as const) {
    const findings = only(facts({ body: body({ changes }) }));
    assert.equal(findings.length, references.length, JSON.stringify(findings));
    for (const reference of references) {
      assert.ok(findings.some((f) => f.endsWith(reference)), JSON.stringify(findings));
    }
  }
});

test("a closing keyword in a literal example or after its issue reference is not a closure", () => {
  for (const changes of [
    "acme/widget#2570 was filed for it and is closed as not planned.",
    "Example: `closed acme/widget#2570`.",
    "Example: ``closed acme/widget#2570``.",
    "The word `close` #2570.",
    "Fixed `schema` acme/widget#2570.",
    "Example:\n\n```text\nCloses acme/widget#2570\n```",
  ]) assert.deepEqual(only(facts({ body: body({ changes }) })), []);
});

test("two explicit issue closures under Issue stay permitted", () => {
  const b = body().replace("Closes acme/widget#1.", "Closes acme/widget#1.\nCloses acme/widget#2.");
  assert.deepEqual(only(facts({ body: b })), []);
});

test("a rule is read whole, with its table and its lists, and ends at the next one", () => {
  const design = '**D-DEMO-1 One.** It says so.\n\n| What | Happens |\n|---|---|\n| fits | *kept*, as it is there |\n\n- A list below the table.\n\n**D-DEMO-2 Two.** Another one.\n\n**What follows from it**\n\nProse that belongs to no rule.\n';
  const quote = (id: string, q: string) => citationProblems([{ requirement: `${id} — "${q}"` }], design).length;
  for (const q of ["kept, as it is there", "A list below the table"]) assert.equal(quote("D-DEMO-1", q), 0, q);
  for (const q of ["Another one. And more", "Prose that belongs to no rule"]) assert.equal(quote("D-DEMO-2", q), 1, q);
});

test("a plugin's DESIGN.md lands with its code, and its plugin.cue is no guarded file", () => {
  const files = ["plugin.cue", "DESIGN.md", "README.md"].map((filename) => ({ filename, additions: 1, deletions: 0 }));
  assert.deepEqual(mixedDesignProblems(files, "opencharly/plugin-x"), []);
  assert.equal(mixedDesignProblems(files, "opencharly/opencharly").length, 1);
  assert.equal(guardedPath("opencharly/plugin-x", "plugin.cue"), false);
  assert.equal(guardedPath("opencharly/plugin-x", "DESIGN.md"), true);
  assert.equal(guardedPath("opencharly/opencharly", "DESIGN.cue"), true);
});

test("no code lands that uses an archived repository of the org", () => {
  const f = (filename: string, ...added: string[]) => ({ filename, additions: added.length, deletions: 1, patch: ["@@ -1 +1 @@", "-github.com/acme/old v1", ...added.map((l) => `+${l}`)].join("\n") });
  assert.deepEqual(namedRepos("acme", "require (\n\tgithub.com/acme/sdk v0.1.0 // indirect\n\tgithub.com/acme/spec/spec v2\n\tgithub.com/other/sdk v1\n)\nurl = git@github.com:acme/x.git\n\"@github.com/acme/layer-y:v1\""), ["layer-y", "sdk", "spec", "x"]);
  assert.equal(changesCode([f("README.md", "github.com/acme/sdk")]), false, "a page may tell of it");
  assert.equal(changesCode([f("README.md", "a"), f("main.go", "b")]), true);
  assert.equal(addedCode([f("README.md", "github.com/acme/sdk"), f("main.go", "x")]), "x", "what a change takes away, and a page, is no use of it");
  assert.equal(archivedProblems("acme/x", ["acme/sdk"]).length, 1);
  assert.deepEqual(archivedProblems("acme/x", []), []);
});

test("every repository must have an AGENTS.md, and a plugin's a DESIGN.md too", () => {
  const files = (...names: string[]) => names.map((filename) => ({ filename, additions: 1, deletions: 0 }));
  const on = (...main: string[]) => ({ main, head: main });
  const n = (repo: string, f: DiffFile[], t: { main: string[]; head: string[] }) => ownTextProblems(repo, f, t).length;
  assert.equal(n("opencharly/layer-x", files("charly.yml"), on("AGENTS.md")), 0);
  assert.equal(n("opencharly/layer-x", files("charly.yml"), on()), 1);
  assert.equal(n("opencharly/plugin-x", files("plugin.cue"), on("AGENTS.md")), 1);
  assert.equal(n("opencharly/plugin-x", files("plugin.cue"), on("AGENTS.md", "DESIGN.md")), 0);
  // The one exception: the change that only adds what is missing.
  assert.equal(n("opencharly/plugin-x", files("DESIGN.md"), { main: ["AGENTS.md"], head: ["AGENTS.md", "DESIGN.md"] }), 0);
  assert.equal(n("opencharly/plugin-x", files("AGENTS.md", "DESIGN.md"), { main: [], head: ["AGENTS.md", "DESIGN.md"] }), 0);
  assert.equal(n("opencharly/plugin-x", files("DESIGN.md", "plugin.cue"), { main: ["AGENTS.md"], head: ["AGENTS.md", "DESIGN.md"] }), 1);
  assert.equal(n("opencharly/layer-x", files("AGENTS.md"), { main: ["AGENTS.md"], head: [] }), 1, "no change takes it away");
  assert.equal(n("opencharly/layer-x", files("charly.yml"), { main: ["AGENTS.md"], head: [] }), 0, "a branch from before it takes nothing away");
});
