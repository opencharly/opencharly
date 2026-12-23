import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fences } from "./markdown.ts";
import { RULES_BUDGET, RULES_PROMPT, RULES_TABLE, contextRows, rulesProblems, sectionsOf, signOffNote, tablesOf, takeRow, type ContextRow } from "./rules.ts";
import { designRowId, guardedPath } from "./prcheck.ts";

const HEAD = "file\tpath\ttake\tleave out";
const read = (rel: string) => readFileSync(new URL(`../../../${rel}`, import.meta.url), "utf8");
const table = () => contextRows(read("scripts/gh/validator/context.tsv"));

test("the table names each file, where it stands, what is taken and what is left out", () => {
  assert.deepEqual(contextRows(`# a comment\n${HEAD}\na.md\tdocs/a.md\tOne; Two, three\t-\n`), [
    { file: "a.md", path: "docs/a.md", take: ["One", "Two, three"], leaveOut: [] },
  ]);
  assert.throws(() => contextRows(`file\tpath\n`), /the header is not/);
  assert.throws(() => contextRows(`${HEAD}\n`), /no row/);
  assert.throws(() => contextRows(`${HEAD}\na.md\tdocs/a.md\t \t-\n`), /row 1 has not four filled cells/);
  assert.throws(() => contextRows(`${HEAD}\na.md\tdocs/a.md\twhole\n`), /row 1 has not four filled cells/);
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

test("a section is taken with what is under it, without the parts to leave out", () => {
  assert.equal(
    sectionsOf(TEXT, ["One", "Three"], ["Dropped here", "Aside"]),
    "## One\nfirst\n### Inside\n- **Kept.** yes\n- **Kept too.** yes\n```sh\n# One more, a comment in a fence\n- **Dropped here.** in a fence\n```\n## Three\nthird\n",
  );
});

test("what follows an item left out is kept: text at the margin, and a section after an omitted one", () => {
  assert.equal(sectionsOf("## A\n- **No.** x\n\n  more\n\nafter\n### B\nb\n### C\nc\n", ["A"], ["No", "B"]), "## A\nafter\n### C\nc\n");
});

test("a name that matches no heading and no item is refused, never skipped", () => {
  assert.throws(() => sectionsOf(TEXT, ["One", "Renamed"], []), /no heading or bullet begins with: Renamed/);
  assert.throws(() => sectionsOf(TEXT, ["One"], ["Gone"]), /no heading or bullet begins with: Gone/);
  // An item outside what is taken is not one that was left out.
  assert.throws(() => sectionsOf(TEXT, ["Two"], ["Dropped here"]), /no heading or bullet begins with: Dropped here/);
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

test("a named section with nothing under it is refused, and an item is left out by a dash or a number", () => {
  assert.throws(() => sectionsOf("## Rules\n\n## Next\nx\n", ["Rules"], []), /nothing stands under: Rules/);
  assert.throws(() => sectionsOf("## Rules\n- **Gone.** x\n", ["Rules"], ["Gone"]), /nothing stands under: Rules/);
  assert.equal(sectionsOf("## Rules\n### Sub\nx\n", ["Rules"], []), "## Rules\n### Sub\nx\n");
  assert.equal(sectionsOf("## A\n1. **Keep.** x\n2. **Run it.** y\n   z\n\nafter\n", ["A"], ["Run it"]), "## A\n1. **Keep.** x\nafter\n");
});

test("a row that takes nothing, and a second file of one name, are refused", () => {
  const table = (...rows: string[]) => ["file\tpath\ttake\tleave out", ...rows, ""].join("\n");
  assert.throws(() => contextRows(table("A.md\tA.md\t-\t-")), /row 1 takes nothing/);
  assert.throws(() => contextRows(table("A.md\tA.md\twhole\t-", "A.md\tB.md\twhole\t-")), /row 2 gives a second file the name A\.md/);
  assert.throws(() => contextRows(table("prompt.md\tA.md\twhole\t-")), /row 1 gives a second file the name prompt\.md/);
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
  assert.equal(marks("```a``` b\nc"), "..", "an inline code span opens nothing");
  assert.equal(marks("- x\n    ```sh\n    y\n    ```  \nc"), ".xxx.");
  const shown = "## A\n```md\n```yaml\nx: 1\n```\n| D-A-1 | x |\n";
  assert.equal(tablesOf(shown, new Set()), "## A\n\n| D-A-1 | x |\n");
  assert.deepEqual(fences("~~~\na\n```\n~~~\n```sh\nb\n\nc\n```\n```\n```".split("\n")).blocks, ["a\n```", "b\n\nc", ""], "the text of each fence");
  assert.throws(() => tablesOf("## A\n```\n| D-A-1 | x |\n```\n| D-A-2 | y |\n", new Set()), /the requirement D-A-1 stands inside a code fence/);
});

test("a section that holds only a comment or a rule line has nothing under it", () => {
  assert.throws(() => sectionsOf("## Rules\n<!-- moved -->\n---\n## B\nx\n", ["Rules"], []), /nothing stands under: Rules/);
});

test("the prompt ends with what a script read about the keeper's sign-off", () => {
  assert.match(signOffNote("a".repeat(40), { id: 7, login: "k1" }), /The head you judge is `a{40}`\. The keeper signed it off: comment 7, by @k1\.\n$/);
  assert.match(signOffNote("a".repeat(40), undefined), /The keeper has not signed it off\.\n$/);
  // The prompt tells the validator to decide the last item of C12's list, and where the fact stands.
  assert.match(read(RULES_PROMPT), /any other security machinery, is yours to decide[\s\S]*The end of this prompt says whether that happened/);
});

test("a fence that never closes is refused: it would hide every row and rule after it", () => {
  assert.throws(() => tablesOf("## A\n| D-A-1 | x |\n```\n## B\n| k | v |\n", new Set()), /opened and never closed/);
  assert.throws(() => sectionsOf("## Rules\nx\n~~~\n", ["Rules"], []), /opened and never closed/);
});

test("a design change is given the whole design; an empty file is refused by its path", () => {
  const row: ContextRow = { file: "DESIGN.md", path: "DESIGN.md", take: ["tables"], leaveOut: [] };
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
  assert.ok(ids(read(design.path)).length > 200);
  assert.deepEqual(ids(takeRow(design, read(design.path), new Set(), false)), ids(read(design.path)));
});

test("a change that would leave the validator without a rule is a finding, and no other change is", async () => {
  const tree: Record<string, string> = {
    [RULES_TABLE]: "file\tpath\ttake\tleave out\nA.md\tA.md\tRules\t-\nr.md\t<repository>/AGENTS.md\twhole\t-\n",
    [RULES_PROMPT]: "You judge.\n",
    "A.md": "## Rules\nhold\n",
  };
  const judge = (changed: string[], head: Record<string, string | null> = {}, main: Record<string, string | null> = {}) =>
    rulesProblems(changed, async (p) => ({ ...tree, ...head })[p] ?? null, async (p) => ({ ...tree, ...main })[p] ?? null);
  assert.deepEqual(await judge(["A.md", RULES_TABLE, RULES_PROMPT]), []);
  assert.deepEqual(await judge(["A.md"], { "A.md": "## Renamed\nhold\n" }), ["the validator would be given its rules from this change: A.md: no heading or bullet begins with: Rules"]);
  assert.deepEqual(await judge(["B.md"], { "A.md": "## Renamed\nhold\n" }), [], "the change does not touch what is given");
  assert.deepEqual(await judge(["A.md"], { "A.md": null }), ["A.md is missing, and the validator is given it"]);
  assert.deepEqual(await judge(["A.md"], { "A.md": "## Rules\n\n## More\nx\n" }), ["the validator would be given its rules from this change: A.md: nothing stands under: Rules"]);
  assert.deepEqual(await judge([RULES_PROMPT], { [RULES_PROMPT]: "\n" }), [`the validator would be given its rules from this change: ${RULES_PROMPT} is empty`]);
  assert.match((await judge([RULES_TABLE], { [RULES_TABLE]: "x\n" })).join(), /^context\.tsv: the header/);
  assert.match((await judge([RULES_TABLE], { [RULES_TABLE]: null })).join(), /context\.tsv is deleted or moved/);
  // An older branch is held to main's table: one it does not have, or one with a newer row.
  const older = { [RULES_TABLE]: null, [RULES_PROMPT]: null };
  assert.deepEqual(await judge(["A.md"], older), []);
  assert.match((await judge(["A.md"], { ...older, "A.md": "## Renamed\nhold\n" })).join(), /no heading or bullet begins with: Rules/);
  assert.match((await judge(["A.md"], { ...older, "A.md": null })).join(), /^A\.md is missing/);
  const newer = { [RULES_TABLE]: `${tree[RULES_TABLE]}C.md\tC.md\tProcedure\t-\n`, "C.md": "## Procedure\ndo\n" };
  assert.deepEqual(await judge(["C.md"], { "C.md": "## Steps\ndo\n" }, newer), ["the validator would be given its rules from this change: C.md: no heading or bullet begins with: Procedure"]);
  assert.deepEqual(await judge(["A.md"], {}, newer), [], "a file the branch does not have yet is read on main");
  assert.deepEqual(await judge(["B.md"], {}, { [RULES_TABLE]: null }), [], "nothing is given where no table is");
  assert.match((await judge(["A.md"], { "A.md": "## Rules\n" + "x".repeat(RULES_BUDGET) })).join(), /^the rules the validator is given take \d+ bytes, over the 276480/);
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

test("the validator is given the judged lines of the description's self-audit, not what pr-check decides", () => {
  const row = table().find((r) => r.file === "pr-body.md")!;
  const text = takeRow(row, read(row.path), new Set(), false);
  assert.match(text, /`Implements` for one/);
  assert.match(text, /the title matches the diff/);
  assert.doesNotMatch(text, /\*\*Run `pr-check`\*\*/);
});

test("the prompt ranks each file by who may change it: the guarded ones are core, every other is guidance", () => {
  const ranks = read(RULES_PROMPT).split("## Which rule wins")[1].split("\n## ")[0];
  const [, core, guidance] = ranks.split("\n- **");
  const named = (part: string) => new Set([...part.matchAll(/`([A-Za-z-]+\.md)`/g)].map((m) => m[1]));
  const guarded = (r: ContextRow) => (r.path.startsWith("<repository>/") ? guardedPath("acme/widget", r.path.slice("<repository>/".length)) : guardedPath("opencharly/opencharly", r.path));
  assert.deepEqual([...named(core), ...named(guidance)].sort(), table().map((r) => r.file).sort(), "the prompt names the files the table gives, each once, and no other");
  for (const r of table()) {
    assert.equal(named(core).has(r.file), guarded(r), `${r.file} is named as core exactly when it is guarded`);
    assert.equal(named(guidance).has(r.file), !guarded(r), `${r.file} is named as guidance exactly when it is not guarded`);
  }
  // The ids a finding may name, beside AGENTS.md's own, are defined where the validator can read them.
  for (const id of ["S1", "S2", "S3", "S4", "L1", "L2", "L3"]) assert.match(read(RULES_PROMPT), new RegExp(`^- \\*\\*${id} — `, "m"));
  assert.ok(guardedPath("opencharly/opencharly", RULES_PROMPT) && guardedPath("opencharly/opencharly", RULES_TABLE));
});
