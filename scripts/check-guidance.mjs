#!/usr/bin/env node
// check-guidance.mjs — the standards for guidance, as checks.
//
// The standards are stated in `.agents/skills/guidance/` and mandated by AGENTS.md ("Present
// state only"). Each check holds one of them over a repo's TRACKED files:
//
//   present-state   guidance prose describes what IS: no dates, incident narratives or
//                   history verbs. The PR body is the only home of history.
//   skill-shape     a skill has the fixed sections in order, stays inside its budgets, lists
//                   exactly the references it ships, and carries its cold-reader tasks; an
//                   agent definition stays inside its budget.
//   agents-md       a SUBREPO's AGENTS.md has the standard shape and restates no org rule.
//   readme          a README is a front door: the fixed sections, the registered footer.
//
//   audit           the four checks over the umbrella and every materialized submodule, as one
//                   findings row per repo — the measure of what is left to conform.
//
// Usage: node scripts/check-guidance.mjs [present-state|skill-shape|agents-md|readme|all|audit]
//                                        [--root <repo>] [--umbrella <dir>] [--only <skill,…>]
//                                        [--report] [--self-test]
//   --root      the repo to judge (default: the current directory)
//   --umbrella  the umbrella checkout that carries the registered README footer
//               (default: --root); a root that IS the umbrella is judged by the umbrella's
//               own README rule and skips agents-md, which is a subrepo's standard
//   --only      judge only the named skills (skill-shape)
//   --report    print the findings and exit 0 — the audit of a repo not yet conformed
// exit 0 clean · 1 finding · 2 usage
//
// The file set is the library's (`scripts/lib/tracked-tree.mjs`): this gate narrows what it
// judges and does not re-answer the walk.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { gitFixture, readTextFile, trackedFiles } from "./lib/tracked-tree.mjs";

export const SKILL_SECTIONS = ["When to load", "Rules that never bend", "The procedure", "When it goes wrong", "References"];
export const BUDGET = { skill: 150, reference: 200, agent: 150, agentsMd: 150, subrepoReadme: 90, umbrellaReadme: 220 };
export const MAX_RULES = 10;
export const README_SECTIONS = ["What it provides", "Use it", "OpenCharly"];
export const UMBRELLA_README_SECTIONS = ["What charly is", "Set up a development environment", "How the org is laid out", "Where to go next"];
export const AGENTS_MD_HEADER = "The org rulebook is the umbrella `AGENTS.md`";
export const AGENTS_MD_FIRST = "C0 for this repo";
export const AGENTS_MD_LAST = ["The gate", "Where things are documented"];
export const README_FOOTER = "brand/readme-footer.md";
/**
 * The coordination labels, read from the ONE implementation that owns them
 * (`scripts/gh/lib/coord.ts`): this gate only asks whether a subrepo rulebook restates them.
 */
function coordinationLabels() {
  const src = readFileSync(new URL("./gh/lib/coord.ts", import.meta.url), "utf8");
  const body = (/export const VERBS = \[([\s\S]*?)\]/.exec(src) ?? [])[1] ?? "";
  return [...body.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/**
 * The history classes. A key names a CLASS of statement about the past, not one wording:
 * each is matched on prose with code spans, quoted words and fenced blocks removed, so a
 * text may MENTION a word it must not USE.
 */
export const HISTORY_KEYS = [
  ["a date", /\b20\d\d-\d\d-\d\d\b/],
  ["an incident report", /\b([Mm]easured|[Oo]bserved) (on|twice|three times)\b|\bMEASURED\b/],
  ["a history verb", /\b(formerly|previously|no longer|used to (be|do|have|run|live|read|carry)|until recently|has since|have since)\b/i],
  ["a past-tense change", /\b(was|were|has been|have been|got) (retired|superseded|replaced|removed|deleted|renamed|moved|dropped|introduced|added in)\b/i],
  ["an issue or PR as the reason", /\b[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+#\d+\b|\((?:see )?#\d+\)/],
  ["a moving 'now'", /\b(as of|at the time of writing|currently)\b/i],
  ["a plan, not the tree", /\bTODO\b|\bfor now\b|\bFIXME\b/],
];

const stripMentions = (line) =>
  line
    .replace(/`[^`]*`/g, "``")
    .replace(/"[^"\n]*"/g, '""')
    .replace(/“[^”\n]*”/g, '""');

/** The prose lines of a Markdown text: fenced blocks and HTML comments are not prose. */
export function proseLines(text) {
  const out = [];
  let fence = false;
  text.split("\n").forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return;
    }
    if (!fence && !/^\s*<!--.*-->\s*$/.test(line)) out.push({ n: i + 1, line });
  });
  return out;
}

/**
 * The sections that hold MEASURED figures a committed gate re-derives. A reading is data, and
 * its date is part of the datum — a figure with no date is the weaker statement — so the date
 * and the "measured on" form are allowed there and nowhere else. Every other class still binds.
 */
export const MEASURED_SECTIONS = { "README.md": ["How big the clone is"] };
const READING_KEYS = new Set(["a date", "an incident report"]);

/** The 1-based line numbers of a file's registered measured sections. */
export function measuredLines(rel, text) {
  const names = MEASURED_SECTIONS[rel] ?? [];
  const inside = new Set();
  let depth = 0;
  text.split("\n").forEach((line, i) => {
    const h = /^(#{1,6}) (.+)$/.exec(line);
    if (h) depth = names.includes(h[2].trim()) ? h[1].length : depth && h[1].length <= depth ? 0 : depth;
    if (depth) inside.add(i + 1);
  });
  return inside;
}

export function historyFindings(rel, text) {
  const out = [];
  const measured = measuredLines(rel, text);
  for (const { n, line } of proseLines(text)) {
    const bare = stripMentions(line);
    for (const [what, re] of HISTORY_KEYS) {
      if (measured.has(n) && READING_KEYS.has(what)) continue;
      if (re.test(bare)) {
        out.push(`${rel}:${n}: ${what} — guidance describes what IS; history belongs in the PR body: ${line.trim().slice(0, 100)}`);
        break;
      }
    }
  }
  return out;
}

/** The guidance files of a repo: its rulebook, its README, its skills and agent definitions. */
export function guidanceFiles(files) {
  return files.filter((f) => f === "AGENTS.md" || f === "README.md" || f === "ORG-MAP.md" || /^\.agents\/(skills|agents)\/.+\.md$/.test(f));
}

const h2s = (text) => proseLines(text).filter((l) => /^## /.test(l.line)).map((l) => l.line.slice(3).trim());
const lineCount = (text) => text.replace(/\n$/, "").split("\n").length;

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  const name = (/^name:\s*(.+)$/m.exec(m[1]) ?? [])[1]?.trim() ?? "";
  const description = /^description:\s*(\|-?\s*\n(?:[ \t]+.*\n?)+|.+)$/m.test(m[1]);
  return { name, description };
}

export function skillFindings(root, files, only = null) {
  const out = [];
  const skills = [...new Set(files.map((f) => (/^\.agents\/skills\/([^/]+)\//.exec(f) ?? [])[1]).filter(Boolean))].sort();
  for (const name of skills) {
    if (only && !only.includes(name)) continue;
    const dir = `.agents/skills/${name}`;
    const entry = `${dir}/SKILL.md`;
    const text = files.includes(entry) ? readTextFile(join(root, entry)) : null;
    if (text === null) {
      out.push(`${dir}: no SKILL.md`);
      continue;
    }
    const fm = frontmatter(text);
    if (!fm) out.push(`${entry}: no frontmatter`);
    else {
      if (fm.name !== name) out.push(`${entry}: frontmatter name '${fm.name}' is not the directory name '${name}'`);
      if (!fm.description) out.push(`${entry}: no description — it says when to load the skill`);
    }
    const got = h2s(text);
    if (JSON.stringify(got) !== JSON.stringify(SKILL_SECTIONS)) {
      out.push(`${entry}: sections are [${got.join(" | ")}] — the standard is exactly [${SKILL_SECTIONS.join(" | ")}], in this order`);
    }
    if (lineCount(text) > BUDGET.skill) out.push(`${entry}: ${lineCount(text)} lines — the budget is ${BUDGET.skill}: split by phase or cut`);
    const rulesBody = (/\n## Rules that never bend\n([\s\S]*?)\n## /.exec(text) ?? [])[1] ?? "";
    const rules = rulesBody.split("\n").filter((l) => /^\d+\. /.test(l)).length;
    if (rules === 0) out.push(`${entry}: "Rules that never bend" carries no numbered rule`);
    if (rules > MAX_RULES) out.push(`${entry}: ${rules} rules — at most ${MAX_RULES}, by priority`);
    if (!/\n\| *Symptom *\| *Cause *\| *The ONE action *\|/.test(text)) out.push(`${entry}: "When it goes wrong" has no Symptom | Cause | The ONE action table`);
    const refs = files.filter((f) => f.startsWith(`${dir}/references/`));
    for (const ref of refs) {
      const rel = ref.slice(dir.length + 1);
      const rt = readTextFile(join(root, ref)) ?? "";
      if (!text.includes(`\`${rel}\``)) out.push(`${entry}: ships ${rel} and never names it — a reference is loaded at the step that names it`);
      if (/^---\n/.test(rt)) out.push(`${ref}: a reference carries no frontmatter`);
      if (lineCount(rt) > BUDGET.reference) out.push(`${ref}: ${lineCount(rt)} lines — the budget is ${BUDGET.reference}`);
    }
    for (const m of text.matchAll(/`(references\/[A-Za-z0-9._-]+\.md)`/g)) {
      if (!files.includes(`${dir}/${m[1]}`)) out.push(`${entry}: names ${m[1]}, which does not exist`);
    }
    if (!files.includes(`${dir}/cold-read.md`)) out.push(`${dir}: no cold-read.md — every skill ships its cold-reader tasks`);
    else {
      const tasks = (readTextFile(join(root, `${dir}/cold-read.md`)) ?? "").split("\n").filter((l) => /^## /.test(l)).length;
      if (tasks < 3 || tasks > 8) out.push(`${dir}/cold-read.md: ${tasks} task(s) — three to eight`);
    }
  }
  if (!only) {
    for (const f of files.filter((x) => /^\.agents\/agents\/[^/]+\.md$/.test(x))) {
      const n = lineCount(readTextFile(join(root, f)) ?? "");
      if (n > BUDGET.agent) out.push(`${f}: ${n} lines — an agent definition's budget is ${BUDGET.agent}; it points to its skill`);
    }
  }
  return out;
}

export function agentsMdFindings(root, files) {
  if (!files.includes("AGENTS.md")) return [];
  const text = readTextFile(join(root, "AGENTS.md")) ?? "";
  const out = [];
  const lines = text.split("\n");
  if (!/^# .+ — agent rules$/.test(lines[0] ?? "")) out.push("AGENTS.md:1: the title is `# <repo> — agent rules`");
  if (!text.includes(AGENTS_MD_HEADER)) out.push("AGENTS.md: the standard header is missing — the org rulebook governs, this file only adds");
  const got = h2s(text);
  if (got[0] !== AGENTS_MD_FIRST) out.push(`AGENTS.md: the first section is "${AGENTS_MD_FIRST}" — the skills a task here must load`);
  if (JSON.stringify(got.slice(-2)) !== JSON.stringify(AGENTS_MD_LAST)) out.push(`AGENTS.md: the last two sections are "${AGENTS_MD_LAST.join('" and "')}"`);
  if (got.length < 4) out.push("AGENTS.md: it states no rule of its own — a repo with none ships no AGENTS.md");
  lines.forEach((l, i) => {
    if (/\*\*C\d{1,2} — /.test(l)) out.push(`AGENTS.md:${i + 1}: restates a C-rule — cite its id, the org rulebook states it`);
  });
  const labels = coordinationLabels();
  const verbs = labels.filter((v) => text.includes(`\`${v}\``)).length;
  if (labels.length === 0) out.push("AGENTS.md: the coordination labels could not be read from scripts/gh/lib/coord.ts — the restatement check did not run");
  if (verbs >= 6) out.push("AGENTS.md: restates the coordination verbs — they are the org rulebook's");
  if (lineCount(text) > BUDGET.agentsMd) out.push(`AGENTS.md: ${lineCount(text)} lines — the budget is ${BUDGET.agentsMd}; the rest is skill content`);
  return out;
}

const norm = (s) => s.replace(/\s+/g, " ").trim();

export function readmeFindings(root, files, { umbrella, isUmbrella, name }) {
  const repo = name ?? basename(resolve(root));
  if (!files.includes("README.md")) return ["README.md: missing — every repo says what it is"];
  const text = readTextFile(join(root, "README.md")) ?? "";
  const out = [];
  const got = h2s(text);
  if (isUmbrella) {
    if (JSON.stringify(got) !== JSON.stringify(UMBRELLA_README_SECTIONS)) {
      out.push(`README.md: sections are [${got.join(" | ")}] — the umbrella README is exactly [${UMBRELLA_README_SECTIONS.join(" | ")}]`);
    }
    if (lineCount(text) > BUDGET.umbrellaReadme) out.push(`README.md: ${lineCount(text)} lines — the budget is ${BUDGET.umbrellaReadme}`);
    return out;
  }
  if ((text.split("\n")[0] ?? "").trim() !== `# ${repo}`) out.push(`README.md:1: the title is the repo's name, \`# ${repo}\``);
  if (JSON.stringify(got) !== JSON.stringify(README_SECTIONS)) {
    out.push(`README.md: sections are [${got.join(" | ")}] — the standard is exactly [${README_SECTIONS.join(" | ")}]`);
  }
  const footerPath = join(umbrella, README_FOOTER);
  if (!existsSync(footerPath)) out.push(`README.md: the registered footer ${README_FOOTER} is not readable under ${umbrella} — the comparison did not run`);
  else {
    const block = (/\n## OpenCharly\n([\s\S]*)$/.exec(text) ?? [])[1] ?? "";
    if (norm(block) !== norm(readFileSync(footerPath, "utf8"))) out.push(`README.md: the "OpenCharly" block is not the registered footer (${README_FOOTER})`);
  }
  if (lineCount(text) > BUDGET.subrepoReadme) out.push(`README.md: ${lineCount(text)} lines — the budget is ${BUDGET.subrepoReadme}; the reference is the docs page's`);
  return out;
}

export function run(check, root, opts = {}) {
  const files = trackedFiles(root);
  const isUmbrella = files.includes(".gitmodules") && files.includes("DESIGN.md");
  const umbrella = opts.umbrella ?? root;
  const out = [];
  if (check === "present-state" || check === "all") {
    for (const f of guidanceFiles(files)) {
      const text = readTextFile(join(root, f));
      if (text !== null) out.push(...historyFindings(f, text));
    }
  }
  if (check === "skill-shape" || check === "all") out.push(...skillFindings(root, files, opts.only ?? null));
  if ((check === "agents-md" || check === "all") && !isUmbrella) out.push(...agentsMdFindings(root, files));
  if (check === "readme" || check === "all") out.push(...readmeFindings(root, files, { umbrella, isUmbrella, name: opts.name }));
  return out;
}

const CHECKS = ["present-state", "skill-shape", "agents-md", "readme"];

/** The paths `.gitmodules` declares under `root`. */
function submodulePaths(root) {
  const res = spawnSync("git", ["-C", root, "config", "-f", ".gitmodules", "--get-regexp", "^submodule\\..*\\.path$"], { encoding: "utf8" });
  return res.status === 0 ? res.stdout.split("\n").map((l) => l.split(" ")[1]).filter(Boolean).sort() : [];
}

/**
 * One findings row per repo: the umbrella, then every submodule that is materialized. A path
 * with no checkout is counted and named, never judged — an audit over a light tree says how
 * much of the org it saw.
 */
export function audit(root) {
  const rows = [];
  const skipped = [];
  const judge = (name, dir) => {
    const counts = CHECKS.map((c) => run(c, dir, { umbrella: root }).length);
    rows.push({ name, counts, total: counts.reduce((a, b) => a + b, 0) });
  };
  judge(".", root);
  for (const p of submodulePaths(root)) {
    if (existsSync(join(root, p, ".git"))) judge(p, join(root, p));
    else skipped.push(p);
  }
  return { rows, skipped };
}

// ── self-test: every check must be able to fail ─────────────────────────────────────────
function selfTest() {
  let fails = 0;
  const made = [];
  const tree = (files) => {
    const d = gitFixture(files, "check-guidance-");
    made.push(d);
    return d;
  };
  const expect = (cond, what) => {
    if (cond) console.log(`  PASS  ${what}`);
    else {
      fails += 1;
      console.error(`  FAIL  ${what}`);
    }
  };
  const fires = (check, files, re, what, opts) => {
    const got = run(check, tree(files), opts);
    expect(got.some((g) => re.test(g)), `${what} (got: ${got.length ? got[0].slice(0, 90) : "nothing"})`);
  };
  const clean = (check, files, what, opts) => {
    const got = run(check, tree(files), opts);
    expect(got.length === 0, `${what}${got.length ? ` (got: ${got[0].slice(0, 110)})` : ""}`);
  };

  const skill = (body = {}) =>
    `---\nname: ${body.name ?? "demo"}\ndescription: |-\n  When to load it.\n---\n\n# demo — a moment\n\n` +
    (body.sections ?? SKILL_SECTIONS)
      .map((s) => `## ${s}\n\n${s === "Rules that never bend" ? (body.rules ?? "1. **One.** Because.\n") : s === "When it goes wrong" ? "| Symptom | Cause | The ONE action |\n|---|---|---|\n| a | b | c |\n" : s === "References" ? (body.refs ?? "- `references/a.md` — step 1.\n") : "Text.\n"}`)
      .join("\n") +
    (body.tail ?? "");
  const tasks = "## one\n**Must:** x\n\n## two\n**Must:** x\n\n## three\n**Must:** x\n";
  const good = { ".agents/skills/demo/SKILL.md": skill(), ".agents/skills/demo/references/a.md": "# A\n\nText.\n", ".agents/skills/demo/cold-read.md": tasks };

  // present-state
  clean("present-state", { "AGENTS.md": "# r — agent rules\n\nA body edit does not re-run the gate, because the ruleset acts only on push events.\n" }, "present-state: a present fact with its reason passes");
  clean("present-state", { "README.md": "# r\n\n## Set up\n\n### How big the clone is\n\nEvery figure was measured on this machine on 2026-10-22.\n" }, "present-state: a dated reading inside a registered measured section passes");
  fires("present-state", { "README.md": "# r\n\n## Set up\n\n### How big the clone is\n\nThe table formerly lived elsewhere.\n" }, /a history verb/, "present-state: a measured section still may not tell history");
  fires("present-state", { "README.md": "# r\n\n## Set up\n\n### How big the clone is\n\nx\n\n### Next\n\nThe mode shipped 2026-10-23.\n" }, /a date/, "present-state: the allowance ends at the next heading");
  fires("present-state", { "AGENTS.md": "# r — agent rules\n\n### How big the clone is\n\nMeasured on 2026-10-22.\n" }, /a date|an incident report/, "present-state: a file with no registered section gets no allowance");
  for (const [line, what] of [
    ["Measured on the wave of 20: five pins lagged.", "an incident report"],
    ["The mode shipped 2026-10-23.", "a date"],
    ["The label sweep was retired.", "a past-tense change"],
    ["The table formerly lived in the README.", "a history verb"],
    ["Narrowing it is how a PR sat BEHIND (opencharly/opencharly#1398).", "an issue as the reason"],
    ["As of this writing the mode is released.", "a moving 'now'"],
    ["TODO: describe the fallback.", "a plan, not the tree"],
  ]) {
    fires("present-state", { ".agents/skills/x/SKILL.md": `Fine.\n${line}\n` }, /guidance describes what IS/, `present-state: ${what} is flagged`);
  }
  clean("present-state", { "README.md": 'Never write "was retired", `no longer`, or "TODO".\n\n```\n2026-01-01 measured on the bed\n```\n' }, "present-state: a MENTION (quoted, code span, fence) is not a use");
  clean("present-state", { "notes/2026.001.0000.md": "The sweep was retired on 2026-01-01.\n", "scripts/x.mjs": "// formerly\n" }, "present-state: a non-guidance document and code are outside the guidance set");

  // skill-shape
  clean("skill-shape", good, "skill-shape: a conforming skill passes");
  fires("skill-shape", { ...good, ".agents/skills/demo/SKILL.md": skill({ sections: ["When to load", "The procedure", "Rules that never bend", "When it goes wrong", "References"] }) }, /sections are/, "skill-shape: sections out of order are flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/SKILL.md": skill({ tail: "\n## Cross-References\n\nx\n" }) }, /sections are/, "skill-shape: an extra section is flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/SKILL.md": skill({ name: "other" }) }, /is not the directory name/, "skill-shape: a name that is not the directory is flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/SKILL.md": skill({ rules: Array.from({ length: 11 }, (_, i) => `${i + 1}. **R.** x`).join("\n") + "\n" }) }, /11 rules/, "skill-shape: an eleventh rule is flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/SKILL.md": skill({ tail: "\nline\n".repeat(140) }) }, /the budget is 150/, "skill-shape: a SKILL.md over budget is flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/references/a.md": "x\n".repeat(201) }, /the budget is 200/, "skill-shape: a reference over budget is flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/references/b.md": "# B\n" }, /ships references\/b\.md and never names it/, "skill-shape: a reference nobody names is flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/SKILL.md": skill({ refs: "- `references/a.md` and `references/gone.md`.\n" }) }, /names references\/gone\.md, which does not exist/, "skill-shape: a named reference that does not exist is flagged");
  fires("skill-shape", { ".agents/skills/demo/SKILL.md": skill(), ".agents/skills/demo/references/a.md": "# A\n" }, /no cold-read\.md/, "skill-shape: a skill without cold-reader tasks is flagged");
  fires("skill-shape", { ...good, ".agents/skills/demo/cold-read.md": "## one\n" }, /1 task\(s\)/, "skill-shape: fewer than three cold-reader tasks is flagged");
  fires("skill-shape", { ...good, ".agents/agents/big.md": "x\n".repeat(151) }, /an agent definition's budget/, "skill-shape: an agent definition over budget is flagged");
  clean("skill-shape", { ...good, ".agents/skills/legacy/SKILL.md": "# old\n" }, "skill-shape: --only judges the named skills alone", { only: ["demo"] });

  // agents-md (a subrepo's)
  const agentsMd = `# demo — agent rules\n\n> ${AGENTS_MD_HEADER} (opencharly/opencharly). It governs this repo.\n\n## C0 for this repo\n\n- \`/charly-internals:go\`\n\n## The boundary law\n\n*Enforces: C4.* **When:** x **Do:** y **Done when:** z\n\n## The gate\n\n| Change class | Command |\n|---|---|\n| Go | \`go test ./...\` |\n\n## Where things are documented\n\n- README.md\n`;
  clean("agents-md", { "AGENTS.md": agentsMd }, "agents-md: a conforming subrepo AGENTS.md passes");
  fires("agents-md", { "AGENTS.md": agentsMd.replace("# demo — agent rules", "# AGENTS.md — demo") }, /the title is/, "agents-md: a non-standard title is flagged");
  fires("agents-md", { "AGENTS.md": agentsMd.replace(AGENTS_MD_HEADER, "See the umbrella") }, /standard header is missing/, "agents-md: a missing header is flagged");
  fires("agents-md", { "AGENTS.md": agentsMd + "\n- **C4 — No duplication.** restated\n" }, /restates a C-rule/, "agents-md: a restated C-rule is flagged");
  fires("agents-md", { "AGENTS.md": agentsMd + `\nOpen a comment with ${coordinationLabels().map((v) => `\`${v}\``).join(", ")}.\n` }, /restates the coordination verbs/, "agents-md: a restated verb set is flagged, against the labels the implementation owns");
  fires("agents-md", { "AGENTS.md": agentsMd.replace("## The boundary law\n\n*Enforces: C4.* **When:** x **Do:** y **Done when:** z\n\n", "") }, /states no rule of its own/, "agents-md: a pointer-only file is flagged");
  fires("agents-md", { "AGENTS.md": agentsMd + "\nline\n".repeat(140) }, /the budget is 150/, "agents-md: a file over budget is flagged");
  clean("agents-md", { "AGENTS.md": "# anything\n", ".gitmodules": "", "DESIGN.md": "# d\n" }, "agents-md: the umbrella's own rulebook is not a subrepo's");

  // readme
  const footer = "**The tagline.**\n\n- Documentation: https://opencharly.ai\n";
  const um = tree({ [README_FOOTER]: footer });
  const readme = (name, o = {}) => `# ${name}\n\nOne sentence.\n\n## What it provides\n\n- x\n\n## Use it\n\n\`charly x\`\n\n## OpenCharly\n\n${o.footer ?? footer}`;
  const sub = { umbrella: um, name: "demo" };
  clean("readme", { "README.md": readme("demo") }, "readme: a conforming subrepo README passes", sub);
  fires("readme", { "README.md": readme("other") }, /the title is the repo's name/, "readme: a title that is not the repo's name is flagged", sub);
  fires("readme", { "README.md": readme("demo").replace("## Use it", "## Usage") }, /sections are/, "readme: a non-standard section is flagged", sub);
  fires("readme", { "README.md": readme("demo", { footer: "**Another tagline.**\n" }) }, /not the registered footer/, "readme: a footer that is not the registered one is flagged", sub);
  fires("readme", { "README.md": readme("demo").replace("- x\n", "- x\n".repeat(90)) }, /the budget is 90/, "readme: a README over budget is flagged", sub);
  fires("readme", { "README.md": readme("demo") }, /is not readable/, "readme: an unreadable registered footer is reported, never passed", { umbrella: tree({ "x": "y" }), name: "demo" });
  const umb = `# OpenCharly\n\n${UMBRELLA_README_SECTIONS.map((s) => `## ${s}\n\nText.\n`).join("\n")}`;
  clean("readme", { "README.md": umb, ".gitmodules": "", "DESIGN.md": "# d\n" }, "readme: the umbrella README with its four sections passes");
  fires("readme", { "README.md": umb + "\n## The org map\n\nrows\n", ".gitmodules": "", "DESIGN.md": "# d\n" }, /the umbrella README is exactly/, "readme: an umbrella README carrying another section is flagged");
  fires("readme", { "AGENTS.md": "x\n" }, /README\.md: missing/, "readme: a repo without a README is flagged", sub);

  // audit — one row per repo, and an unmaterialized path is named as not judged
  {
    const u = tree({ "README.md": umb, ".gitmodules": '[submodule "sub"]\n\tpath = sub\n\turl = x\n[submodule "absent"]\n\tpath = absent\n\turl = y\n', "DESIGN.md": "# d\n", [README_FOOTER]: footer });
    const subDir = gitFixture({ "README.md": "# other\n\nx\n", ".agents/skills/a/SKILL.md": "The sweep was retired.\n" }, "check-guidance-sub-");
    made.push(subDir);
    spawnSync("cp", ["-r", subDir, join(u, "sub")]);
    const a = audit(u);
    const sub = a.rows.find((r) => r.name === "sub");
    expect(a.rows.length === 2 && a.rows[0].name === "." && a.rows[0].total === 0 && sub && sub.counts[0] === 1 && sub.counts[1] > 0 && sub.counts[3] > 0 && JSON.stringify(a.skipped) === '["absent"]',
      "audit: judges the umbrella and each materialized submodule, and names an unmaterialized path as not judged");
  }

  for (const d of made) rmSync(d, { recursive: true, force: true });
  console.log(fails ? `check-guidance --self-test: FAIL (${fails})` : "check-guidance --self-test: OK (every check can fail)");
  return fails ? 1 : 0;
}

// ── main ────────────────────────────────────────────────────────────────────────────────
function main(argv) {
  if (argv.includes("--self-test")) return selfTest();
  const flag = (n) => {
    const i = argv.indexOf(n);
    return i === -1 ? undefined : argv[i + 1];
  };
  const valued = ["--root", "--umbrella", "--only"];
  const pos = argv.filter((a, i) => !a.startsWith("--") && !valued.includes(argv[i - 1]));
  const check = pos[0] ?? "all";
  if (![...CHECKS, "all", "audit"].includes(check) || pos.length > 1) {
    console.error("usage: check-guidance.mjs [present-state|skill-shape|agents-md|readme|all|audit] [--root <repo>] [--umbrella <dir>] [--only a,b] [--report] [--self-test]");
    return 2;
  }
  const root = resolve(flag("--root") ?? ".");
  if (check === "audit") {
    const { rows, skipped } = audit(root);
    console.log(`| repo | ${CHECKS.join(" | ")} | total |`);
    console.log(`|---|${CHECKS.map(() => "---").join("|")}|---|`);
    for (const r of rows.filter((x) => x.total > 0)) console.log(`| ${r.name} | ${r.counts.join(" | ")} | ${r.total} |`);
    const clean = rows.filter((x) => x.total === 0).length;
    const sum = rows.reduce((a, r) => a + r.total, 0);
    console.log(`check-guidance audit: ${rows.length} repo(s) judged, ${clean} clean, ${sum} finding(s); ${skipped.length} declared path(s) not materialized and NOT judged`);
    return 0;
  }
  const findings = run(check, root, { umbrella: resolve(flag("--umbrella") ?? root), only: flag("--only")?.split(",") });
  for (const f of findings) console.log(`  FAIL  ${f}`);
  console.log(`check-guidance ${check}: ${findings.length ? `${findings.length} finding(s)` : "OK"} — ${root}`);
  return findings.length && !argv.includes("--report") ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) process.exit(main(process.argv.slice(2)));
