#!/usr/bin/env node
// check-validator-rule-map.mjs — the validator enforces ONLY what the rulebook states.
//
// Why it exists. The org validator (`charly/pr-validator`) reads its
// rulebook from the `AI_REVIEW_PROMPT` org variable, committed as `action-review/rulebook/rulebook.md`.
// AGENTS.md "What the validator checks" maps every validator check to the rule it enforces and
// to the skill section that states its full criteria. When the two drift, the validator BLOCKs
// on an obligation no agent could have read before the push. That is the validator instructing
// instead of enforcing. This gate makes that drift non-silent:
//
//   1. the check ids the committed rulebook defines == the ids the AGENTS.md table lists;
//   2. every skill a table row cites resolves to a SKILL.md in the marketplace corpus;
//   3. every rule section of AGENTS.md has a row in the "### Coverage" table, every row names a
//      section that exists, a validator check the rulebook defines, a mechanical control, or
//      `keeper loop` — so no rule is held by nothing;
//   4. the committed rulebook == the LIVE org variable (C9: run against the real variable, or
//      SKIP visibly when `gh` is not authenticated, never a mock). ONE difference is REPORTED
//      rather than failed: a live variable that equals the rulebook at the umbrella's PREVIOUS
//      `action-review` pin. That is the producer-first window — the pin has advanced to a merged
//      rulebook and the variable has not yet been re-synced — so it is a re-sync
//      pending, the way a `behind` pin passes and is reported. Its mirror is REPORTED too: a
//      live variable that equals the rulebook at `action-review`'s current `main` (read through
//      `gh`, like the variable). The producer merged and the variable was re-synced, but no
//      pin wave (AGENTS.md Part II #3) has advanced the umbrella's pin yet: the pin is `behind`, which `verify`
//      reports for a pin the change did not move. Any other difference (a second advance with
//      no re-sync, a hand-edited variable, a drifted committed copy) still FAILS.
//
// A surface that is not checked out (`action-review/`, `marketplace/` in a session worktree)
// SKIPS visibly; a silent pass is forbidden.
//
// Usage: node scripts/check-validator-rule-map.mjs [--root <dir>] [--self-test]
// exit 0 clean · 1 finding

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const rootIdx = argv.indexOf("--root");
const root = rootIdx === -1 ? resolve(here, "..") : resolve(argv[rootIdx + 1]);

let failures = 0;
const fail = (m) => {
  failures += 1;
  console.error(`  FAIL  ${m}`);
};
const ok = (m) => console.log(`  PASS  ${m}`);
const skip = (m) => console.log(`  SKIP  ${m}`);
const report = (m, why) => console.log(`  PASS  ${m} (REPORTED: ${why})`);

const CHECK_ID = "(?:S\\d|L\\d|C\\d+)";

/** The ids in the first column of the AGENTS.md "What the validator checks" table. */
export function tableIds(agents) {
  const start = agents.indexOf("\n## What the validator checks\n");
  if (start === -1) return null;
  const ends = [agents.indexOf("\n## ", start + 1), agents.indexOf("\n### ", start + 1)].filter((i) => i !== -1);
  const section = agents.slice(start, ends.length ? Math.min(...ends) : undefined);
  const ids = [];
  const rows = [];
  for (const line of section.split("\n")) {
    const m = line.match(/^\| ([^|]+?) \|/);
    if (!m || m[1] === "Check" || /^-+$/.test(m[1])) continue;
    rows.push(line);
    const range = m[1].match(/^([A-Z]+)(\d+)–\1(\d+)$/);
    if (range) {
      for (let n = Number(range[2]); n <= Number(range[3]); n += 1) ids.push(`${range[1]}${n}`);
    } else {
      ids.push(m[1]);
    }
  }
  return { ids, rows };
}

/** Sections that carry no rule of their own: an index, a table, a container heading. */
const NOT_A_RULE = new Set(["Skill Dispatcher", "What the validator checks", "Coverage", "Mandates"]);

/** Expand a cell of check ids — `C1–C12`, `L1, L3` — to single ids; null when a token is not an id. */
export function expandIds(cell) {
  const out = [];
  for (const tok of cell.split(",").map((t) => t.trim()).filter(Boolean)) {
    const range = tok.match(/^([A-Z])(\d+)–\1(\d+)$/);
    if (range) for (let n = Number(range[2]); n <= Number(range[3]); n += 1) out.push(`${range[1]}${n}`);
    else if (new RegExp(`^${CHECK_ID}$`).test(tok)) out.push(tok);
    else return null;
  }
  return out;
}

/**
 * The rule sections of the rulebook: every heading between the factory loop and the acceptance
 * checklist that states a rule, and every numbered rule of Part II (as `Part II #n`).
 */
export function ruleSections(agents) {
  const lines = agents.split("\n");
  const from = lines.findIndex((l) => l === "## The factory loop");
  const to = lines.findIndex((l) => l === "## Acceptance checklist");
  if (from === -1 || to === -1 || to < from) return null;
  const out = [];
  for (const l of lines.slice(from, to)) {
    const m = l.match(/^#{2,3} (.+)$/);
    if (m && !NOT_A_RULE.has(m[1])) out.push(m[1]);
  }
  const part2 = lines.findIndex((l) => l.startsWith("# Part II"));
  if (part2 !== -1) {
    for (const l of lines.slice(part2 + 1)) {
      if (/^#{1,2} /.test(l)) break;
      const m = l.match(/^(\d+)\. \*\*/);
      if (m) out.push(`Part II #${m[1]}`);
    }
  }
  return out;
}

/** The rows of the "### Coverage" table: { rule, validator, control }. */
export function coverageRows(agents) {
  const start = agents.indexOf("\n### Coverage\n");
  if (start === -1) return null;
  const end = agents.indexOf("\n## ", start + 1);
  const rows = [];
  for (const line of agents.slice(start, end === -1 ? undefined : end).split("\n")) {
    const m = line.match(/^\| ([^|]+?) \| ([^|]+?) \| (.+?) \|$/);
    if (!m || m[1] === "Rule" || /^-+$/.test(m[1])) continue;
    rows.push({ rule: m[1], validator: m[2].trim(), control: m[3].trim() });
  }
  return rows;
}

/** Findings of the coverage table against the rule sections and the defined check ids. */
export function coverageFindings(agents, defined) {
  const sections = ruleSections(agents);
  if (sections === null) return ['AGENTS.md carries "## The factory loop" and "## Acceptance checklist", in that order — it does not'];
  const rows = coverageRows(agents);
  if (rows === null) return ['AGENTS.md has a "### Coverage" table under "## What the validator checks"'];
  const out = [];
  const named = rows.map((r) => r.rule);
  for (const s of sections) if (!named.includes(s)) out.push(`the rule section "${s}" has no coverage row: nothing is named that holds it`);
  for (const r of rows) {
    if (!sections.includes(r.rule)) out.push(`the coverage row "${r.rule}" names no rule section of this file`);
    if (named.indexOf(r.rule) !== named.lastIndexOf(r.rule) && named.indexOf(r.rule) === rows.indexOf(r)) out.push(`the coverage row "${r.rule}" appears twice`);
    const ids = r.validator === "—" ? [] : expandIds(r.validator);
    if (ids === null) out.push(`the coverage row "${r.rule}" has a validator cell that is not a list of check ids: ${r.validator}`);
    else if (defined) for (const id of ids) if (!defined.includes(id)) out.push(`the coverage row "${r.rule}" names ${id}, which the rulebook does not define`);
    if (r.validator === "—" && r.control === "—") out.push(`the coverage row "${r.rule}" names neither a check nor a control: say \`keeper loop\`, or name what holds it`);
  }
  return out;
}

/** The check ids the rulebook defines: a line that OPENS with `<ID> — `. */
export function promptIds(prompt) {
  const re = new RegExp(`^(${CHECK_ID}) — `, "gm");
  return [...prompt.matchAll(re)].map((m) => m[1]);
}

/**
 * How the live variable relates to the committed rulebook: "equal"; "pending" when it equals
 * the rulebook at the previous `action-review` pin (the producer-first window); "behind" when
 * it equals the rulebook at `action-review`'s current `main` (the pin awaits the pin wave);
 * else "differs".
 */
export function judgeLive(live, committed, previous, tip) {
  if (live === committed) return "equal";
  if (previous !== null && previous !== undefined && live === previous) return "pending";
  if (tip !== null && tip !== undefined && live === tip) return "behind";
  return "differs";
}

/** The rulebook at `action-review`'s current `main`, read through `gh`; null when unreadable. */
function producerTipPrompt() {
  const r = spawnSync("gh", ["api", "repos/opencharly/action-review/contents/rulebook/rulebook.md", "--jq", ".content"], { encoding: "utf8" });
  if (r.error || r.status !== 0) return null;
  return Buffer.from(r.stdout.replace(/\s+/g, ""), "base64").toString("utf8").replace(/\n+$/, "");
}

const git = (cwd, args) => {
  const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
};

/**
 * The rulebook at the umbrella's PREVIOUS `action-review` pin, or null when it cannot be read.
 * An index that moved the gitlink makes HEAD's gitlink the previous one; otherwise it is the
 * gitlink before the last commit that moved it (on a PR branch, the branch's own advance; on
 * `main`, the squash that landed it).
 */
export function previousPrompt(dir) {
  const index = git(dir, ["ls-files", "-s", "--", ":(literal)action-review"]);
  const indexLink = index ? index.split(/\s+/)[1] : null;
  const headLink = git(dir, ["rev-parse", "HEAD:action-review"]);
  let prev = null;
  if (indexLink && headLink && indexLink !== headLink) {
    prev = headLink;
  } else {
    const moved = git(dir, ["log", "-1", "--format=%H", "--", ":(literal)action-review"]);
    if (moved) prev = git(dir, ["rev-parse", `${moved}^:action-review`]);
  }
  if (!prev) return null;
  // The rulebook is the generated file `rulebook/rulebook.md`,
  // stripped of trailing newlines exactly as the live and committed sides are.
  const text = git(join(dir, "action-review"), ["show", `${prev}:rulebook/rulebook.md`]);
  return text === null ? null : { sha: prev, prompt: text.replace(/\n+$/, "") };
}

function check(dir) {
  const agentsPath = join(dir, "AGENTS.md");
  if (!existsSync(agentsPath)) {
    fail("AGENTS.md exists at the root");
    return;
  }
  const table = tableIds(readFileSync(agentsPath, "utf8"));
  if (!table || table.ids.length === 0) {
    fail('AGENTS.md has a "## What the validator checks" table with check ids');
    return;
  }
  const dupes = table.ids.filter((id, i) => table.ids.indexOf(id) !== i);
  dupes.length === 0
    ? ok(`the AGENTS.md table lists ${table.ids.length} distinct check ids`)
    : fail(`the AGENTS.md table lists a check id twice: ${dupes.join(", ")}`);

  // 1. rulebook ids == table ids
  const rulebookPath = join(dir, "action-review/rulebook/rulebook.md");
  let prompt = null;
  if (!existsSync(rulebookPath)) {
    skip("action-review/ is not checked out: the id comparison did not run (git submodule update --init action-review)");
  } else {
    prompt = readFileSync(rulebookPath, "utf8");
    if (prompt.trim() === "") {
      fail("action-review/rulebook/rulebook.md is empty");
    } else {
      const defined = promptIds(prompt);
      const missing = defined.filter((id) => !table.ids.includes(id));
      const extra = table.ids.filter((id) => !defined.includes(id));
      missing.length === 0
        ? ok(`every rulebook check id (${defined.length}) has an AGENTS.md row`)
        : fail(`rulebook checks with no AGENTS.md row: ${missing.join(", ")}`);
      extra.length === 0
        ? ok("every AGENTS.md row names a check the rulebook defines")
        : fail(`AGENTS.md rows naming no rulebook check: ${extra.join(", ")}`);
    }
  }

  // 2. every cited skill resolves in the corpus
  if (!existsSync(join(dir, "marketplace/DISPATCHER.md"))) {
    skip("marketplace/ is not checked out: the skill-reference check did not run");
  } else {
    const refs = [...new Set(table.rows.flatMap((r) => [...r.matchAll(/\/charly-([a-z0-9-]+):([a-z0-9-]+)/g)].map((m) => `${m[1]}:${m[2]}`)))];
    const dangling = refs.filter((r) => {
      const [fam, sk] = r.split(":");
      return !existsSync(join(dir, "marketplace", fam, "skills", sk, "SKILL.md"));
    });
    dangling.length === 0
      ? ok(`every skill the table cites (${refs.length}) resolves in the marketplace corpus`)
      : fail(`table cites skills with no SKILL.md: ${dangling.join(", ")}`);
  }

  // 3. every rule section is held by something
  {
    const agentsText = readFileSync(agentsPath, "utf8");
    const findings = coverageFindings(agentsText, prompt === null || prompt.trim() === "" ? null : promptIds(prompt));
    if (findings.length === 0) ok(`every rule section (${ruleSections(agentsText).length}) has a coverage row that names a check, a control or the keeper loop`);
    else for (const f of findings) fail(f);
  }

  // 4. committed rulebook == live org variable (C9: live or skip)
  if (prompt !== null && !argv.includes("--no-live")) {
    const gh = spawnSync("gh", ["variable", "get", "AI_REVIEW_PROMPT", "--org", "opencharly"], { encoding: "utf8" });
    if (gh.error || gh.status !== 0) {
      skip(`live AI_REVIEW_PROMPT not readable (gh unauthenticated or no org access): the committed-vs-live comparison did not run`);
    } else {
      // BOTH sides are stripped the same way: the live value comes back with the newline `gh`
      // prints, and the artifact ends with its own.
      const live = gh.stdout.replace(/\n+$/, "");
      const committedKey = prompt.replace(/\n+$/, "");
      const previous = live === committedKey ? null : previousPrompt(dir);
      const tip = live === committedKey || (previous && live === previous.prompt) ? null : producerTipPrompt();
      const verdict = judgeLive(live, committedKey, previous ? previous.prompt : null, tip);
      if (verdict === "equal") ok("the committed rulebook equals the live AI_REVIEW_PROMPT org variable");
      else if (verdict === "pending")
        report(
          `the live AI_REVIEW_PROMPT is the rulebook at the previous action-review pin ${previous.sha.slice(0, 12)}; ` +
            "set the org variable to the committed rulebook once this pin has merged",
          "re-sync pending",
        );
      else if (verdict === "behind")
        report(
          "the live AI_REVIEW_PROMPT is the rulebook at action-review's current main, past the umbrella's pin; " +
            "the pin is behind, and the pin wave (AGENTS.md Part II #3) advances it",
          "ff pending",
        );
      else
        fail(
          "the committed rulebook (action-review/rulebook/rulebook.md) differs from the live AI_REVIEW_PROMPT org variable, " +
            "and the live variable equals neither the rulebook at the previous action-review pin nor the rulebook at action-review's current main" +
            (tip === null ? " (action-review main's rulebook could not be read through gh, so that comparison did not run)" : ""),
        );
    }
  }
}

/** The artifact form the gate reads: plain text with one `<ID> — ` definition per id. */
function ruleText(ids) {
  return ids.map((id) => `${id} — x`).join("\n") + "\n";
}

function selfTest() {
  const row = (id) => `| ${id} | x | y | \`/charly-internals:engineering-rules\` |`;
  const COVERAGE = ["| The factory loop | — | the stop control |", "| A mandate | C1 | — |", "| Part II #1 | — | keeper loop |"];
  const agents = (ids, coverage = COVERAGE, extra = "") =>
    `# t\n\n## The factory loop\n\nx\n\n## What the validator checks\n\n| Check | Verifies | Enforces | Full criteria |\n|---|---|---|---|\n${ids.map(row).join("\n")}\n\n` +
    `### Coverage\n\n| Rule | Validator | Mechanical control |\n|---|---|---|\n${coverage.join("\n")}\n\n## Mandates\n\n### A mandate\n\nx\n${extra}\n## Acceptance checklist\n\nx\n\n# Part II — Umbrella rules\n\n1. **A rule.** x\n\n## Where things are documented\n`;
  const cases = [
    ["matching ids", ["S1–S2", "C1", "L3"], ["S1", "S2", "C1", "L3"], true],
    ["a rulebook check with no row", ["S1–S2", "C1"], ["S1", "S2", "C1", "L3"], false],
    ["a row naming no check", ["S1–S2", "C1", "C9"], ["S1", "S2", "C1"], false],
    ["a duplicated row", ["C1", "C1"], ["C1"], false],
  ];
  const swap = (i, row) => COVERAGE.map((r, k) => (k === i ? row : r));
  const base = [["S1–S2", "C1", "L3"], ["S1", "S2", "C1", "L3"]];
  for (const [name, coverage, extra] of [
    ["a rule section with no coverage row", COVERAGE.slice(0, 2), ""],
    ["a new mandate with no coverage row", COVERAGE, "\n### Another mandate\n\nx\n"],
    ["a coverage row naming no section", [...COVERAGE, "| A removed rule | C1 | — |"], ""],
    ["a coverage row naming an undefined check", swap(1, "| A mandate | C9 | — |"), ""],
    ["a coverage row held by nothing", swap(2, "| Part II #1 | — | — |"), ""],
    ["a coverage row whose validator cell is prose", swap(1, "| A mandate | the validator | — |"), ""],
  ]) cases.push([name, base[0], base[1], false, coverage, extra]);
  let bad = 0;
  for (const [name, tableIdsIn, ruleIds, green, coverage, extra] of cases) {
    const dir = mkdtempSync(join(tmpdir(), "check-validator-rule-map-"));
    try {
      writeFileSync(join(dir, "AGENTS.md"), agents(tableIdsIn, coverage, extra));
      mkdirSync(join(dir, "action-review/rulebook"), { recursive: true });
      writeFileSync(join(dir, "action-review/rulebook/rulebook.md"), ruleText(ruleIds));
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--root", dir, "--no-live"], { encoding: "utf8" });
      const gotGreen = r.status === 0;
      if (gotGreen === green) console.log(`  PASS  self-test '${name}' is ${green ? "GREEN" : "RED"}`);
      else {
        bad += 1;
        console.error(`  FAIL  self-test '${name}' expected ${green ? "GREEN" : "RED"}, got exit ${r.status}\n${r.stdout}${r.stderr}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // The live judgement, on its own: the window is REPORTED, everything else still decides.
  const judged = [
    ["live equals the committed rulebook", "B", "B", "A", "equal"],
    ["live is the previous pin's rulebook (re-sync pending)", "A", "B", "A", "pending"],
    ["live is the producer's current rulebook, past the pin (pin behind)", "C", "B", "A", "behind", "C"],
    ["live is neither the committed, the previous nor the producer's rulebook", "X", "B", "A", "differs", "C"],
    ["live differs and no previous pin is readable", "A", "B", null, "differs"],
    ["live differs and the producer's rulebook is unreadable", "C", "B", "A", "differs", null],
  ];
  for (const [name, live, committed, previous, want, tip = null] of judged) {
    const got = judgeLive(live, committed, previous, tip);
    if (got === want) console.log(`  PASS  self-test '${name}' is ${want}`);
    else {
      bad += 1;
      console.error(`  FAIL  self-test '${name}' expected ${want}, got ${got}`);
    }
  }

  // previousPrompt on a REAL git fixture: an umbrella whose action-review gitlink moved from a
  // first rulebook to a second, both in the index and in a commit.
  const fx = mkdtempSync(join(tmpdir(), "check-validator-rule-map-git-"));
  try {
    const run = (cwd, ...args) => {
      const r = spawnSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
      return r.stdout.trim();
    };
    const ar = join(fx, "action-review");
    mkdirSync(ar);
    run(ar, "init", "-q");
    mkdirSync(join(ar, "rulebook"));
    writeFileSync(join(ar, "rulebook/rulebook.md"), ruleText(["C1"]));
    run(ar, "add", "rulebook/rulebook.md");
    run(ar, "commit", "-qm", "one");
    const first = run(ar, "rev-parse", "HEAD");
    writeFileSync(join(ar, "rulebook/rulebook.md"), ruleText(["C1", "C2"]));
    run(ar, "commit", "-qam", "two");
    const second = run(ar, "rev-parse", "HEAD");
    run(fx, "init", "-q");
    writeFileSync(join(fx, "f"), "x\n");
    run(fx, "add", "f");
    run(fx, "update-index", "--add", "--cacheinfo", `160000,${first},action-review`);
    run(fx, "commit", "-qm", "pin one");
    const firstPrompt = ruleText(["C1"]).replace(/\n+$/, "");
    // the index moved the gitlink: HEAD's pin is the previous one
    run(fx, "update-index", "--cacheinfo", `160000,${second},action-review`);
    const fromIndex = previousPrompt(fx);
    // committed: the commit that moved the gitlink has the previous pin as its parent's
    run(fx, "commit", "-qm", "pin two");
    const fromCommit = previousPrompt(fx);
    for (const [name, got] of [
      ["previous pin read from an index that moved the gitlink", fromIndex],
      ["previous pin read from the commit that moved the gitlink", fromCommit],
    ]) {
      if (got && got.sha === first && got.prompt === firstPrompt) console.log(`  PASS  self-test '${name}'`);
      else {
        bad += 1;
        console.error(`  FAIL  self-test '${name}': got ${JSON.stringify(got)}`);
      }
    }
  } finally {
    rmSync(fx, { recursive: true, force: true });
  }

  console.log(`check-validator-rule-map --self-test: ${bad === 0 ? "OK" : `FAIL (${bad})`}`);
  process.exit(bad === 0 ? 0 : 1);
}

if (argv.includes("--self-test")) selfTest();
check(root);
console.log(`check-validator-rule-map: ${failures === 0 ? "OK" : `${failures} FAILURE(S)`}`);
process.exit(failures === 0 ? 0 : 1);
