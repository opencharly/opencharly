#!/usr/bin/env node
// check-guidance-facts.mjs — the facts a guidance text states that a script can decide, decided.
//
// Prose is judged by a reader: a cold reader before every guidance change (GUIDANCE.md, *Who judges a
// page*). This check decides only what a name resolves to and what a file measures — never what a
// sentence means:
//   1. every backticked `references/<file>.md` in a skill's pages names a file of that skill (the docs
//      generator resolves such a path as the skill's own child page and fails on one that is missing);
//   2. a SKILL.md is at most 150 lines, a skill's reference at most 200, and a cold-read set holds 3 to 8
//      tasks (the guidance skill's budgets);
//   3. every `cli.ts <command> … --<flag>` a text names is a command the HOP tool dispatches and a flag
//      that command accepts — read from `COMMAND_FLAGS`, the one list `cli.ts` itself refuses others by.
//
// The facts are `scripts/gh/lib/guidance.ts`, which `pr-check` also runs over the guidance pages a pull
// request touches, so the author's push and the org gate decide them alike. This script reads a whole
// tree: `.agents/` and the root's `*.md`. --self-test plants each defect and proves it is reported.
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { COMMAND_FLAGS } from "./gh/cli.ts";
import { REFERENCE_LINES, SKILL_LINES, pageProblems } from "./gh/lib/guidance.ts";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function pages(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return pages(p);
    return e.name.endsWith(".md") ? [p] : [];
  });
}

/** Every finding over a tree: its skills' pages, its agent definitions and its root Markdown. */
export async function problems(root) {
  const found = [];
  const files = [
    ...(existsSync(join(root, ".agents")) ? pages(join(root, ".agents")) : []),
    ...readdirSync(root).filter((f) => f.endsWith(".md")).map((f) => join(root, f)),
  ];
  for (const f of files) {
    const rel = relative(root, f);
    const exists = (p) => existsSync(join(root, p));
    for (const p of await pageProblems(rel, readFileSync(f, "utf8"), exists, COMMAND_FLAGS)) found.push(p.what);
  }
  return found;
}

/** The findings on the files a commit stages: a finding names its file first (`<path>:` or `<path>: `). */
export function onlyStaged(found, staged) {
  return found.filter((f) => staged.some((p) => f.startsWith(`${p}:`)));
}

async function selfTest() {
  const tmp = mkdtempSync(join(tmpdir(), "guidance-facts-"));
  const expectReported = (label, got, pattern) => {
    if (!got.some((g) => pattern.test(g))) throw new Error(`${label}: not reported (${JSON.stringify(got)})`);
  };
  try {
    const skill = join(tmp, ".agents", "skills", "a");
    mkdirSync(join(skill, "references"), { recursive: true });
    writeFileSync(join(skill, "references", "real.md"), "x\n");
    writeFileSync(join(skill, "SKILL.md"), "see `references/real.md`; run `node scripts/gh/cli.ts comment ASK x --to keeper`\n");
    writeFileSync(join(skill, "cold-read.md"), "## one\n## two\n## three\n");
    if ((await problems(tmp)).length !== 0) throw new Error(`a clean tree was reported: ${JSON.stringify((await problems(tmp)))}`);
    writeFileSync(join(skill, "SKILL.md"), "see `references/other.md`\n");
    expectReported("a dangling reference", (await problems(tmp)), /references\/other\.md names no file/);
    writeFileSync(join(skill, "SKILL.md"), "x\n".repeat(SKILL_LINES + 1));
    expectReported("a SKILL.md over budget", (await problems(tmp)), /over the SKILL\.md budget/);
    writeFileSync(join(skill, "SKILL.md"), "x\n");
    writeFileSync(join(skill, "references", "real.md"), "x\n".repeat(REFERENCE_LINES + 1));
    expectReported("a reference over budget", (await problems(tmp)), /over the reference budget/);
    writeFileSync(join(skill, "references", "real.md"), "x\n");
    writeFileSync(join(skill, "cold-read.md"), "## one\n## two\n");
    expectReported("a cold-read set under its floor", (await problems(tmp)), /2 cold-read tasks/);
    writeFileSync(join(skill, "cold-read.md"), "## one\n## two\n## three\n");
    writeFileSync(join(skill, "references", "cold-read.md"), "## a\n".repeat(9));
    if ((await problems(tmp)).length !== 0) throw new Error(`a reference page named cold-read.md was read as a set: ${JSON.stringify((await problems(tmp)))}`);
    rmSync(join(skill, "references", "cold-read.md"));
    writeFileSync(join(tmp, "AGENTS.md"), "run `node scripts/gh/cli.ts issue --blocking`, then `cli.ts nosuch`\n");
    expectReported("a flag the command does not take", (await problems(tmp)), /cli\.ts issue takes no --blocking/);
    expectReported("a command cli.ts does not dispatch", (await problems(tmp)), /cli\.ts nosuch is not a command/);
    // --staged keeps only the findings on files the commit stages, so one session's commit is never
    // refused for another's text; `charly task verify` still checks the whole tree.
    const both = ["a/SKILL.md: 151 lines, over the SKILL.md budget of 150", ".agents/skills/b/cold-read.md: 9 cold-read tasks, outside 3–8"];
    const kept = onlyStaged(both, ["a/SKILL.md"]);
    if (kept.length !== 1 || !kept[0].startsWith("a/SKILL.md:")) throw new Error(`--staged did not keep only the staged file's finding: ${JSON.stringify(kept)}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log("check-guidance-facts --self-test: OK");
}

if (process.argv[1] !== fileURLToPath(import.meta.url)) {
  // imported, not run: the importer calls problems() itself
} else if (process.argv.includes("--self-test")) {
  await selfTest();
} else {
  let found = await problems(ROOT);
  if (process.argv.includes("--staged")) {
    const staged = execFileSync("git", ["-C", ROOT, "diff", "--cached", "--name-only"], { encoding: "utf8" }).split("\n").filter(Boolean);
    found = onlyStaged(found, staged);
  }
  for (const f of found) console.error(`FAIL ${f}`);
  if (found.length) process.exit(1);
  console.log("OK  every guidance fact the check decides holds: references, budgets, cli.ts commands and flags");
}
