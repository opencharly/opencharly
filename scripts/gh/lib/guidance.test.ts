import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMMAND_FLAGS } from "../cli.ts";
import { CLI_FILE, SKILL_SECTIONS, commandFlagsOf, pageProblems } from "./guidance.ts";

const page = (sections: string[]) => sections.map((h) => `## ${h}\ntext\n`).join("\n");
const judge = async (rel: string, text: string, sections: boolean) => (await pageProblems(rel, text, () => true, {}, sections)).map((f) => f.what);
const SKILL = ".agents/skills/a/SKILL.md";

test("a skill has the standard's five sections in order, where the standard is asked for", async () => {
  assert.deepEqual(await judge(SKILL, page(SKILL_SECTIONS), true), []);
  const renamed = page(SKILL_SECTIONS.map((h) => (h === "Rules" ? "Rules that never bend" : h)));
  assert.match((await judge(SKILL, renamed, true))[0], /its sections are When to load, Rules that never bend/);
  assert.equal((await judge(SKILL, page([...SKILL_SECTIONS, "More"]), true)).length, 1);
  assert.equal((await judge(SKILL, page([...SKILL_SECTIONS].reverse()), true)).length, 1);
  const titled = `# a — a skill\n${page(SKILL_SECTIONS)}`;
  assert.deepEqual(await judge(SKILL, titled, true), []);
  // A second title inside the rules would end them there.
  assert.match((await judge(SKILL, titled.replace("## Rules\ntext\n", "## Rules\ntext\n# More rules\ntext\n"), true))[0], /Rules, # More rules, The procedure/);
  assert.deepEqual(await judge(SKILL, renamed, false), []);
});

test("a heading in a fence of either mark, or in a fence within a longer one, and a page that is no SKILL.md have no section to hold", async () => {
  assert.deepEqual(await judge(SKILL, `${page(SKILL_SECTIONS)}\n\`\`\`md\n## An example\n\`\`\`\n`, true), []);
  assert.deepEqual(await judge(SKILL, `${page(SKILL_SECTIONS)}\n~~~\n## An example\n~~~\n`, true), []);
  assert.deepEqual(await judge(SKILL, `${page(SKILL_SECTIONS)}\n\`\`\`\`md\n\`\`\`\n## An example\n\`\`\`\n\`\`\`\`\n`, true), []);
  assert.deepEqual(await judge(".agents/skills/a/references/x.md", "## Any\n", true), []);
  assert.match((await judge(SKILL, `${page(SKILL_SECTIONS)}\n\`\`\`\n`, true)).join(), /opened and never closed/);
});

test("the command table is read from the text of cli.ts", () => {
  const source = readFileSync(new URL(`../../../${CLI_FILE}`, import.meta.url), "utf8");
  assert.deepEqual(commandFlagsOf(source), COMMAND_FLAGS, "the text states what the tool refuses others by");
  assert.throws(() => commandFlagsOf("export const x = 1;\n"), /no command table can be read/);
  assert.throws(() => commandFlagsOf(source.replace('  "slug": [],', '  "slug": NONE,')), /cannot be read: "\\"slug\\": NONE,"/, "a line that is no row is never skipped");
});

test("a command is one the table names, never a name every object has", async () => {
  assert.deepEqual((await pageProblems("PAGE.md", "`cli.ts constructor --x`\n", () => true, { due: [] }, false)).map((f) => f.what), ["PAGE.md:1: cli.ts constructor is not a command"]);
});
