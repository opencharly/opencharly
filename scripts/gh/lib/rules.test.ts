import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fences } from "./markdown.ts";
import { RULES_BUDGET, RULES_PROMPT, RULES_TABLE, contextRows, rulesProblems, sectionsOf, signOffNote, tablesOf, takeRow, type ContextRow } from "./rules.ts";
import { designRowId, guardedPath } from "./prcheck.ts";

const HEAD = "file\tpath\ttake";
const read = (rel: string) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");
const table = () => contextRows(read("scripts/gh/validator/context.tsv"));

test("the table names each file, where it stands, and what is taken", () => {
  assert.deepEqual(contextRows(`# a comment\n${HEAD}\na.md\tdocs/a.md\tOne; Two, three\n`), [
    { file: "a.md", path: "docs/a.md", take: ["One", "Two, three"] },
  ]);
  assert.throws(() => contextRows(`file\tpath\n`), /the header is not/);
  assert.throws(() => contextRows(`${HEAD}\n`), /no row/);
  assert.throws(() => contextRows(`${HEAD}\na.md\tdocs/a.md\t \n`), /row 1 has not three filled cells/);
  assert.throws(() => contextRows(`${HEAD}\na.md\tdocs/a.md\n`), /row 1 has not three filled cells/);
});

const TEXT = `# Title
intro
## One
first
### Inside
- **Kept.** yes
- **Dropped here.** no
  its second line
- **Kept too.** yes
\`\`\`sh
# One more, a comment in a fence
- **Dropped here.** in a fence
\`\`\`
### Aside
gone
#### Deeper
gone too
## Two
second
## Three
third
`;

test("a section is taken with what is under it", () => {
  assert.equal(sectionsOf(TEXT, ["One", "Three"]), TEXT.slice(TEXT.indexOf("## One"), TEXT.indexOf("## Two")) + "## Three\nthird\n");
  assert.equal(sectionsOf(TEXT, ["Title"]), TEXT);
  assert.equal(sectionsOf("## One\n### Two\na\n### Three\nb\n", ["One", "Two"]), "## One\n### Two\na\n### Three\nb\n", "a named heading inside a taken section ends nothing");
});

test("a name that matches no heading is refused, never skipped", () => {
  assert.throws(() => sectionsOf(TEXT, ["One", "Renamed"]), /no heading begins with: Renamed/);
  assert.throws(() => sectionsOf(TEXT, ["One more"]), /no heading begins with: One more/, "a comment in a fence is no heading");
});

const DESIGN = `# D
why
## 1. A
prose
| D-A-1 | the row |

an example
| k | v |
\`\`\`
| D-<AREA>-<n> | a row in an example |
\`\`\`
## 2. B
more prose
## 3. C
context
| D-C-1 | cited |
`;

test("a named section with nothing under it is refused", () => {
  assert.throws(() => sectionsOf("## Rules\n\n## Next\nx\n", ["Rules"]), /nothing stands under: Rules/);
  assert.equal(sectionsOf("## Rules\n### Sub\nx\n", ["Rules"]), "## Rules\n### Sub\nx\n");
});

test("a row that takes nothing, and a second file of one name, are refused", () => {
  const table = (...rows: string[]) => ["file\tpath\ttake", ...rows, ""].join("\n");
  assert.throws(() => contextRows(table("A.md\tA.md\t;")), /row 1 takes nothing/);
  assert.throws(() => contextRows(table("A.md\tA.md\twhole", "A.md\tB.md\twhole")), /row 2 gives a second file the name A\.md/);
  assert.throws(() => contextRows(table("prompt.md\tA.md\twhole")), /row 1 gives a second file the name prompt\.md/);
});

test("every table is kept under its heading, and a section with a cited row is kept whole", () => {
  assert.equal(tablesOf(DESIGN, new Set()), "## 1. A\n\n| D-A-1 | the row |\n\n| k | v |\n\n\n## 3. C\n\n| D-C-1 | cited |\n");
  const cited = tablesOf(DESIGN, new Set(["D-C-1"]));
  assert.match(cited, /## 3\. C\ncontext\n\| D-C-1/);
  assert.doesNotMatch(cited, /an example|more prose/);
  assert.throws(() => tablesOf("# T\nprose\n", new Set()), /no table/);
});

test("a fence ends at a bare mark of its own kind, so no example hides a rule", () => {
  const marks = (t: string) => fences(t.split("\n")).fenced.map((f) => (f ? "x" : ".")).join("");
  assert.equal(marks("a\n```md\n```yaml\nb\n```\nc"), ".xxxx.", "a mark with text is content inside a fence");
  assert.equal(marks("~~~\n```\n~~~\nc"), "xxx.");
  assert.equal(marks("````\n```\n````\nc"), "xxx.");
  assert.equal(marks("- ```sh\n  y\n  ```\nc"), "xxx.", "a list item's own fence");
  assert.equal(marks("- 1. ```\n     ```\nc"), "xx.", "a list in a list");
  assert.equal(marks("```\n- ```\n```\nc"), "xxx.", "a list marker inside a fence is content");
  assert.equal(marks("~~~ a`b\nx\n~~~\nc"), "xxx.", "only a backtick mark is an inline span");
  assert.equal(marks("```a``` b\nc"), "..", "an inline code span opens nothing");
  assert.equal(marks("- x\n    ```sh\n    y\n    ```  \nc"), ".xxx.");
  const shown = "## A\n```md\n```yaml\nx: 1\n```\n| D-A-1 | x |\n";
  assert.equal(tablesOf(shown, new Set()), "## A\n\n| D-A-1 | x |\n");
  assert.deepEqual(fences("~~~\na\n```\n~~~\n```sh\nb\n\nc\n```\n```\n```".split("\n")).blocks, ["a\n```", "b\n\nc", ""], "the text of each fence");
  assert.throws(() => tablesOf("## A\n```\n| D-A-1 | x |\n```\n| D-A-2 | y |\n", new Set()), /the requirement D-A-1 stands inside a code fence/);
});

test("a section that holds only a comment or a rule line has nothing under it", () => {
  assert.throws(() => sectionsOf("## Rules\n<!-- moved -->\n---\n## B\nx\n", ["Rules"]), /nothing stands under: Rules/);
});

test("the prompt ends with what a script read about the keeper's sign-off", () => {
  assert.match(signOffNote("a".repeat(40), { id: 7, login: "k1" }), /The head you judge is `a{40}`\. The keeper signed it off: comment 7, by @k1\.\n$/);
  assert.match(signOffNote("a".repeat(40), undefined), /The keeper has not signed it off\.\n$/);
  // The prompt tells the validator to decide the last item of C12's list, and where the fact stands.
  assert.match(read(RULES_PROMPT), /any other security machinery, is yours to decide[\s\S]*The end of this prompt says whether that happened/);
});

test("a fence that never closes is refused: it would hide every row and rule after it", () => {
  assert.throws(() => tablesOf("## A\n| D-A-1 | x |\n```\n## B\n| k | v |\n", new Set()), /opened and never closed/);
  assert.throws(() => sectionsOf("## Rules\nx\n~~~\n", ["Rules"]), /opened and never closed/);
});

test("a design change is given the whole design; an empty file is refused by its path", () => {
  const row: ContextRow = { file: "DESIGN.md", path: "DESIGN.md", take: ["tables"] };
  assert.equal(takeRow(row, DESIGN, new Set(), true), DESIGN);
  assert.notEqual(takeRow(row, DESIGN, new Set(), false), DESIGN);
  assert.equal(takeRow({ ...row, take: ["whole"] }, "x\n", new Set(), false), "x\n");
  assert.throws(() => takeRow({ ...row, take: ["whole"] }, " \n", new Set(), false), /^Error: DESIGN\.md is empty/);
  assert.throws(() => takeRow({ ...row, take: ["Renamed"] }, DESIGN, new Set(), false), /^Error: DESIGN\.md: no heading/);
});

const nothing = async (): Promise<null> => null;

test("the tree gives the validator everything the table names, every DESIGN row among it, within the budget", async () => {
  assert.deepEqual(await rulesProblems([RULES_TABLE, RULES_PROMPT, ...table().map((r) => r.path)], async (p) => read(p), nothing), []);
  const design = table().find((r) => r.file === "DESIGN.md")!;
  const ids = (t: string) => t.split("\n").map(designRowId).filter((id) => id !== null);
  assert.ok(ids(read(design.path)).length >= 50);
  assert.deepEqual(ids(takeRow(design, read(design.path), new Set(), false)), ids(read(design.path)));
});

test("a change that would leave the validator without a rule is a finding, and no other change is", async () => {
  const tree: Record<string, string> = {
    [RULES_TABLE]: "file\tpath\ttake\nA.md\tA.md\tRules\nr.md\t<repository>/AGENTS.md\twhole\n",
    [RULES_PROMPT]: "You judge.\n",
    "A.md": "## Rules\nhold\n",
  };
  const judge = (changed: string[], head: Record<string, string | null> = {}, main: Record<string, string | null> = {}) =>
    rulesProblems(changed, async (p) => ({ ...tree, ...head })[p] ?? null, async (p) => ({ ...tree, ...main })[p] ?? null);
  assert.deepEqual(await judge(["A.md", RULES_TABLE, RULES_PROMPT]), []);
  assert.deepEqual(await judge(["A.md"], { "A.md": "## Renamed\nhold\n" }), ["the validator would be given its rules from this change: A.md: no heading begins with: Rules"]);
  assert.deepEqual(await judge(["B.md"], { "A.md": "## Renamed\nhold\n" }), [], "the change does not touch what is given");
  assert.deepEqual(await judge(["A.md"], { "A.md": null }), ["A.md is missing, and the validator is given it"]);
  assert.deepEqual(await judge(["A.md"], { "A.md": "## Rules\n\n## More\nx\n" }), ["the validator would be given its rules from this change: A.md: nothing stands under: Rules"]);
  assert.deepEqual(await judge([RULES_PROMPT], { [RULES_PROMPT]: "\n" }), [`the validator would be given its rules from this change: ${RULES_PROMPT} is empty`]);
  assert.match((await judge([RULES_TABLE], { [RULES_TABLE]: "x\n" })).join(), /^context\.tsv: the header/);
  assert.match((await judge([RULES_TABLE], { [RULES_TABLE]: null })).join(), /context\.tsv is deleted or moved/);
  const fault = { "A.md": "## Renamed\nhold\n" };
  assert.deepEqual(await judge(["B.md"], fault, fault), [], "a fault main has already is no other change's");
  assert.deepEqual(await judge([RULES_TABLE], { [RULES_TABLE]: tree[RULES_TABLE].replace("Rules", "Gone") }), ["the validator would be given its rules from this change: A.md: no heading begins with: Gone"]);
  assert.match((await judge([RULES_PROMPT], { [RULES_PROMPT]: "x".repeat(RULES_BUDGET) })).join(), /over the 524288/);
  // An older branch is held to main's table: one it does not have, or one with a newer row.
  const older = { [RULES_TABLE]: null, [RULES_PROMPT]: null };
  assert.deepEqual(await judge(["A.md"], older), []);
  assert.match((await judge(["A.md"], { ...older, "A.md": "## Renamed\nhold\n" })).join(), /no heading begins with: Rules/);
  assert.match((await judge(["A.md"], { ...older, "A.md": null })).join(), /^A\.md is missing/);
  const newer = { [RULES_TABLE]: `${tree[RULES_TABLE]}C.md\tC.md\tProcedure\n`, "C.md": "## Procedure\ndo\n" };
  assert.deepEqual(await judge(["C.md"], { "C.md": "## Steps\ndo\n" }, newer), ["the validator would be given its rules from this change: C.md: no heading begins with: Procedure"]);
  assert.deepEqual(await judge(["A.md"], {}, newer), [], "a file the branch does not have yet is read on main");
  assert.deepEqual(await judge(["B.md"], {}, { [RULES_TABLE]: null }), [], "nothing is given where no table is");
  assert.match((await judge(["A.md"], { "A.md": "## Rules\n" + "x".repeat(RULES_BUDGET) })).join(), /^the rules the validator is given take up to \d+ bytes, over the 524288/);
  assert.match((await judge(["A.md"], { "A.md": "## Rules\n" + "é".repeat(RULES_BUDGET / 2) })).join(), /over the 524288/, "bytes count, not characters");
  assert.deepEqual(await judge(["A.md"], { "A.md": `## Rules\nhold\n\n## More\n${"x".repeat(RULES_BUDGET)}\n` }), [], "a section that is not taken does not count");
  const room = RULES_BUDGET - Buffer.byteLength(tree["A.md"]);
  assert.deepEqual(await judge([RULES_PROMPT], { [RULES_PROMPT]: "x".repeat(room) }), [], "the limit itself is allowed");
  assert.match((await judge([RULES_PROMPT], { [RULES_PROMPT]: "x".repeat(room + 1) })).join(), /take up to 524289 bytes/);
  assert.match((await judge(["A.md"], {}, { [RULES_PROMPT]: "x".repeat(room + 1) })).join(), /over the 524288/, "the whole set counts, not only the file that changed");
  assert.equal((await judge(["A.md", RULES_PROMPT], { "A.md": null, [RULES_PROMPT]: "x".repeat(RULES_BUDGET + 1) })).length, 2, "the size is reported beside another fault");
  // A design change is given the whole design, so the whole of it counts, and its tables are still read.
  const design = { [RULES_TABLE]: "file\tpath\ttake\nDESIGN.md\tDESIGN.md\ttables\n" };
  const row = "## One\n\n| Id | Rule | Owner |\n|---|---|---|\n| D-LAW-1 | hold | org |\n";
  assert.deepEqual(await judge(["DESIGN.md"], { "DESIGN.md": row }, design), []);
  assert.match((await judge(["DESIGN.md"], { "DESIGN.md": `${row}\n${"x".repeat(RULES_BUDGET)}\n` }, design)).join(), /over the 524288 .*DESIGN\.md counts whole\), or a part scripts\/gh\/validator\/context\.tsv takes$/);
  assert.match((await judge(["DESIGN.md"], { "DESIGN.md": `${row}\n\`\`\`\n| D-LAW-2 | hold | org |\n\`\`\`\n` }, design)).join(), /D-LAW-2 stands inside a code fence/);
});

test("the validator is given every C-rule but C0, and each skill's rules", () => {
  const rows = table();
  const agents = rows.find((r) => r.file === "AGENTS.md")!;
  const text = takeRow(agents, read(agents.path), new Set(), false);
  for (let n = 1; n <= 12; n++) assert.match(text, new RegExp(`^- \\*\\*C${n} — `, "m"));
  assert.doesNotMatch(text, /^## C0\./m);
  // Every mandate and every umbrella rule: they are core, so none is left out.
  const all = read(agents.path);
  for (const part of ["## Mandates", "# The umbrella rules"]) {
    const bullets = all.split(`${part}\n`)[1].split(/\n#/)[0].match(/^- \*\*.*$/gm)!;
    assert.ok(bullets.length >= 5, part);
    for (const b of bullets) assert.ok(text.includes(b), b);
  }
  // Every rule of HOP: a heading set between two of them would end the section early.
  const hop = rows.find((r) => r.file === "HOP.md")!;
  const numbers = (t: string) => [...t.matchAll(/^(\d+)\. \*\*/gm)].map((m) => Number(m[1]));
  const given = numbers(takeRow(hop, read(hop.path), new Set(), false));
  assert.ok(given.length >= 10);
  assert.deepEqual(given, numbers(read(hop.path).split(/^## 6\. /m)[1].split(/^## 7\. /m)[0]));
  for (const r of rows.filter((x) => x.path.endsWith("/SKILL.md"))) assert.deepEqual(r.take, ["Rules"], r.path);
});

test("a page is taken in parts only where its headings are held: by the keeper, or as a skill's sections", () => {
  for (const r of table().filter((x) => !guardedPath("opencharly/opencharly", x.path) && !x.path.endsWith("/SKILL.md"))) assert.deepEqual(r.take, ["whole"], r.path);
});

test("the validator is given the target repository's own DESIGN.md, whole, when the repository has one", async () => {
  const row = table().find((r) => r.file === "repository-design.md")!;
  assert.deepEqual(row, { file: "repository-design.md", path: "<repository>/DESIGN.md", take: ["whole"] });
  // A repository without one skips the row: a plugin with no DESIGN.md of its own is no fault of the table.
  assert.deepEqual(await rulesProblems([row.path], async () => null, async () => null), []);
  // A word's rule stands there under its own D-id, and comes through whole.
  const design = "# DESIGN.md — plugin-word: the word `word`\n\n**D-WORDPLUG-1 The word does X.**\n";
  assert.equal(takeRow(row, design, new Set(), false), design);
});

test("the validator is told which of the two designs holds by the repository's own module file", () => {
  const row = (f: string) => table().find((r) => r.file === f);
  assert.equal(row("repository-module.md")?.path, "<repository>/cue.mod/module.cue");
  assert.equal(row("DESIGN-former.md")?.path, "design/former/DESIGN.md");
  const which = read(RULES_PROMPT).split("## Which design holds")[1].split("\n## ")[0];
  for (const f of ["repository-module.md", "DESIGN.md", "DESIGN-former.md"]) assert.ok(which.includes(`\`${f}\``), f);
});

test("the prompt ranks each file by who may change it: the guarded ones are core, every other is guidance", () => {
  // repository-module.md is a fact about the repository, and no rule: it says which design holds.
  const ruled = table().filter((r) => r.file !== "repository-module.md");
  const ranks = read(RULES_PROMPT).split("## Which rule wins")[1].split("\n## ")[0];
  const [, core, guidance] = ranks.split("\n- **");
  const named = (part: string) => new Set([...part.matchAll(/`([A-Za-z-]+\.md)`/g)].map((m) => m[1]));
  const guarded = (r: ContextRow) => (r.path.startsWith("<repository>/") ? guardedPath("acme/widget", r.path.slice("<repository>/".length)) : guardedPath("opencharly/opencharly", r.path));
  assert.deepEqual([...named(core), ...named(guidance)].sort(), ruled.map((r) => r.file).sort(), "the prompt names the files the table gives, each once, and no other");
  for (const r of ruled) {
    assert.equal(named(core).has(r.file), guarded(r), `${r.file} is named as core exactly when it is guarded`);
    assert.equal(named(guidance).has(r.file), !guarded(r), `${r.file} is named as guidance exactly when it is not guarded`);
  }
  // The ids a finding may name, beside AGENTS.md's own, are defined where the validator can read them.
  for (const id of ["S1", "S2", "S3", "S4", "L1", "L2", "L3"]) assert.match(read(RULES_PROMPT), new RegExp(`^- \\*\\*${id} — `, "m"));
  assert.ok(guardedPath("opencharly/opencharly", RULES_PROMPT) && guardedPath("opencharly/opencharly", RULES_TABLE));
});
