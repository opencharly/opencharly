#!/usr/bin/env node
// check-skill-references.mjs — every backticked `references/<file>.md` path in a skill's pages
// names a file of that skill. The docs generator resolves such a path as the skill's own child
// page and fails the whole build on one that is not there, so a reference to another skill's
// page is written as that skill and the step in words, never as its file path.
//
// --self-test proves the check fails on a planted dangling path.
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function pages(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return pages(p);
    return e.name.endsWith(".md") ? [p] : [];
  });
}

export function dangling(skillsDir) {
  const found = [];
  for (const e of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const skill = join(skillsDir, e.name);
    for (const page of pages(skill)) {
      readFileSync(page, "utf8").split("\n").forEach((line, i) => {
        for (const m of line.matchAll(/`(references\/[A-Za-z0-9._-]+\.md)`/g)) {
          if (!existsSync(join(skill, m[1]))) found.push(`${relative(skillsDir, page)}:${i + 1}: ${m[1]}`);
        }
      });
    }
  }
  return found;
}

function selfTest() {
  const tmp = mkdtempSync(join(tmpdir(), "skill-refs-"));
  try {
    mkdirSync(join(tmp, "a", "references"), { recursive: true });
    writeFileSync(join(tmp, "a", "references", "real.md"), "x\n");
    writeFileSync(join(tmp, "a", "SKILL.md"), "see `references/real.md`\n");
    if (dangling(tmp).length !== 0) throw new Error("a resolving path was reported");
    writeFileSync(join(tmp, "a", "SKILL.md"), "see `references/other.md`\n");
    const got = dangling(tmp);
    if (got.length !== 1) throw new Error(`planted dangling path not reported: ${JSON.stringify(got)}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log("check-skill-references --self-test: OK");
}

if (process.argv.includes("--self-test")) {
  selfTest();
} else {
  const found = dangling(join(ROOT, ".agents", "skills"));
  for (const f of found) console.error(`FAIL ${f} names no file of its skill`);
  if (found.length) process.exit(1);
  console.log("OK  every skill reference path names a file of its skill");
}
