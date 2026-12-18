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
// It reads `.agents/` and the root's `*.md`. --self-test plants each defect and proves it is reported.
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { COMMAND_FLAGS } from "./gh/cli.ts";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const SKILL_LINES = 150;
const REFERENCE_LINES = 200;
const COLD_READ_TASKS = [3, 8];

function pages(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return pages(p);
    return e.name.endsWith(".md") ? [p] : [];
  });
}

/** Rule 1: every backticked `references/<file>.md` in a skill's pages names a file of that skill. */
export function dangling(skillsDir) {
  const found = [];
  for (const e of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const skill = join(skillsDir, e.name);
    for (const page of pages(skill)) {
      readFileSync(page, "utf8").split("\n").forEach((line, i) => {
        for (const m of line.matchAll(/`(references\/[A-Za-z0-9._-]+\.md)`/g)) {
          if (!existsSync(join(skill, m[1]))) found.push(`${relative(skillsDir, page)}:${i + 1}: ${m[1]} names no file of its skill`);
        }
      });
    }
  }
  return found;
}

/** Rule 2: the line and task budgets of a skill's pages. `rel` is the path the finding names. */
export function budgetProblems(rel, text) {
  const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  if (/(^|\/)SKILL\.md$/.test(rel) && lines > SKILL_LINES) return [`${rel}: ${lines} lines, over the SKILL.md budget of ${SKILL_LINES}`];
  if (/\/references\/[^/]+\.md$/.test(rel) && lines > REFERENCE_LINES) return [`${rel}: ${lines} lines, over the reference budget of ${REFERENCE_LINES}`];
  // A cold-read set is the root's `cold-read.md` or one beside a skill's SKILL.md; a reference page
  // that happens to be named cold-read.md (the guidance skill's standard) is a reference, not a set.
  if (rel === "cold-read.md" || /(^|\/)skills\/[^/]+\/cold-read\.md$/.test(rel)) {
    const tasks = text.split("\n").filter((l) => /^## /.test(l)).length;
    if (tasks < COLD_READ_TASKS[0] || tasks > COLD_READ_TASKS[1]) return [`${rel}: ${tasks} cold-read tasks, outside ${COLD_READ_TASKS[0]}–${COLD_READ_TASKS[1]}`];
  }
  return [];
}

/** Rule 3: every `cli.ts <command> … --<flag>` names a dispatched command and a flag it accepts. */
export function cliProblems(rel, text, commandFlags = COMMAND_FLAGS) {
  const found = [];
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(/cli\.ts ([a-z][\w-]*)([^`|]*)/g)) {
      const [, cmd, rest] = m;
      if (cmd === "help") continue;
      const accepted = commandFlags[cmd];
      if (!accepted) {
        found.push(`${rel}:${i + 1}: cli.ts ${cmd} is not a command`);
        continue;
      }
      for (const f of rest.matchAll(/(?:^|\s)--([a-z][\w-]*)/g)) {
        if (!accepted.includes(f[1])) found.push(`${rel}:${i + 1}: cli.ts ${cmd} takes no --${f[1]}`);
      }
    }
  });
  return found;
}

/** Every finding over a tree: its skills' pages, its agent definitions and its root Markdown. */
export function problems(root) {
  const found = [];
  const skills = join(root, ".agents", "skills");
  if (existsSync(skills)) found.push(...dangling(skills).map((f) => `.agents/skills/${f}`));
  const files = [
    ...(existsSync(join(root, ".agents")) ? pages(join(root, ".agents")) : []),
    ...readdirSync(root).filter((f) => f.endsWith(".md")).map((f) => join(root, f)),
  ];
  for (const f of files) {
    const rel = relative(root, f);
    const text = readFileSync(f, "utf8");
    found.push(...budgetProblems(rel, text), ...cliProblems(rel, text));
  }
  return found;
}

/** The findings on the files a commit stages: a finding names its file first (`<path>:` or `<path>: `). */
export function onlyStaged(found, staged) {
  return found.filter((f) => staged.some((p) => f.startsWith(`${p}:`)));
}

function selfTest() {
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
    if (problems(tmp).length !== 0) throw new Error(`a clean tree was reported: ${JSON.stringify(problems(tmp))}`);
    writeFileSync(join(skill, "SKILL.md"), "see `references/other.md`\n");
    expectReported("a dangling reference", problems(tmp), /references\/other\.md names no file/);
    writeFileSync(join(skill, "SKILL.md"), "x\n".repeat(SKILL_LINES + 1));
    expectReported("a SKILL.md over budget", problems(tmp), /over the SKILL\.md budget/);
    writeFileSync(join(skill, "SKILL.md"), "x\n");
    writeFileSync(join(skill, "references", "real.md"), "x\n".repeat(REFERENCE_LINES + 1));
    expectReported("a reference over budget", problems(tmp), /over the reference budget/);
    writeFileSync(join(skill, "references", "real.md"), "x\n");
    writeFileSync(join(skill, "cold-read.md"), "## one\n## two\n");
    expectReported("a cold-read set under its floor", problems(tmp), /2 cold-read tasks/);
    writeFileSync(join(skill, "cold-read.md"), "## one\n## two\n## three\n");
    writeFileSync(join(skill, "references", "cold-read.md"), "## a\n".repeat(9));
    if (problems(tmp).length !== 0) throw new Error(`a reference page named cold-read.md was read as a set: ${JSON.stringify(problems(tmp))}`);
    rmSync(join(skill, "references", "cold-read.md"));
    writeFileSync(join(tmp, "AGENTS.md"), "run `node scripts/gh/cli.ts issue --blocking`, then `cli.ts nosuch`\n");
    expectReported("a flag the command does not take", problems(tmp), /cli\.ts issue takes no --blocking/);
    expectReported("a command cli.ts does not dispatch", problems(tmp), /cli\.ts nosuch is not a command/);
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
  selfTest();
} else {
  let found = problems(ROOT);
  if (process.argv.includes("--staged")) {
    const staged = execFileSync("git", ["-C", ROOT, "diff", "--cached", "--name-only"], { encoding: "utf8" }).split("\n").filter(Boolean);
    found = onlyStaged(found, staged);
  }
  for (const f of found) console.error(`FAIL ${f}`);
  if (found.length) process.exit(1);
  console.log("OK  every guidance fact the check decides holds: references, budgets, cli.ts commands and flags");
}
