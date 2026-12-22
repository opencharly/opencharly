#!/usr/bin/env node
// check-temp-root.mjs — the umbrella's gates leave TMPDIR as they found it.
//
// `/tmp` is one quota shared by every session and every charly run on a host, and a gate run on
// every commit that leaves its temps behind fills it for everyone.
// Two assertions, each run under a fresh TMPDIR that must be empty afterwards:
//
//   A. the mechanism — a process that calls `useTempRoot` (scripts/lib/temp-root.mjs) and
//      creates temps leaves nothing on a normal end, on `process.exit(1)` and on SIGTERM;
//   B. the scripts — every `scripts/*.mjs` that creates a temp calls `useTempRoot` first, so A
//      holds for each of them;
//   C. the gates — every gate listed in GATES, run as `charly task verify` runs it, leaves
//      nothing. It covers what B does not read: a gate that is no `.mjs`, and what a gate spawns.
//
// Usage: node scripts/check-temp-root.mjs [--self-test]
//   --self-test proves each assertion can go RED: a temp-root module with no exit handler, a
//   script that creates a temp without `useTempRoot`, and a gate that leaks must each be reported.
// exit 0 clean · 1 finding

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { useTempRoot } from "./lib/temp-root.mjs";

useTempRoot("check-temp-root");

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const LIB = join(here, "lib", "temp-root.mjs");

/** The gates that keep their temps under one root, each as `charly task verify` runs it. */
const GATES = [
  ["node", "scripts/check-gh-tools.mjs"],
  ["python3", ".claude/hooks/gate_test.py"],
];

/** Run `argv` with TMPDIR set to `dir`; resolve with its exit code. `term` sends SIGTERM once
 *  the child prints READY. */
function run(argv, dir, { cwd = root, term = false } = {}) {
  return new Promise((done) => {
    const child = spawn(argv[0], argv.slice(1), { cwd, env: { ...process.env, TMPDIR: dir }, stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    child.stdout.on("data", (d) => {
      out += d;
      if (term && out.includes("READY")) child.kill("SIGTERM");
    });
    child.on("exit", (code, signal) => done(code ?? (signal ? 128 : -1)));
  });
}

/** What a run of `argv` leaves in a fresh TMPDIR, and its exit code. */
async function leaves(argv, opts) {
  const dir = mkdtempSync(join(tmpdir(), "check-temp-root-probe-"));
  try {
    const code = await run(argv, dir, opts);
    return { code, left: readdirSync(dir) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A. Each way a `useTempRoot` process ends, with `lib` as the module it imports. */
async function mechanismFindings(lib) {
  const scratch = mkdtempSync(join(tmpdir(), "check-temp-root-fixture-"));
  try {
    const script = join(scratch, "user.mjs");
    writeFileSync(
      script,
      [
        `import { mkdtempSync, writeFileSync } from "node:fs";`,
        `import { tmpdir } from "node:os";`,
        `import { join } from "node:path";`,
        `import { useTempRoot } from ${JSON.stringify(pathToFileURL(lib).href)};`,
        `useTempRoot("check-temp-root-user");`,
        `writeFileSync(join(mkdtempSync(join(tmpdir(), "made-")), "f"), "x");`,
        `const how = process.argv[2];`,
        `if (how === "exit1") process.exit(1);`,
        `if (how === "term") { console.log("READY"); setInterval(() => {}, 1000); }`,
      ].join("\n"),
    );
    const findings = [];
    for (const [how, term] of [["normal", false], ["exit1", false], ["term", true]]) {
      const r = await leaves(["node", script, how], { cwd: scratch, term });
      if (r.left.length) findings.push(`a useTempRoot process that ends by ${how} leaves ${r.left.join(", ")}`);
    }
    return findings;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** B. Every `.mjs` directly in `dir` that calls mkdtempSync or runs mktemp calls useTempRoot, as a statement above it. */
function scriptFindings(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".mjs"))
    .filter((name) => {
      const src = readFileSync(join(dir, name), "utf8");
      const makes = src.search(/\bmkdtempSync\(|\(["']mktemp["']/);
      const root = src.search(/^useTempRoot\(/m);
      return makes !== -1 && (root === -1 || root > makes);
    })
    .map((name) => `scripts/${name} creates a temp without useTempRoot (scripts/lib/temp-root.mjs) above it`);
}

/** C. Each gate in `gates`, run from the umbrella root. */
async function gateFindings(gates) {
  const findings = [];
  for (const argv of gates) {
    const r = await leaves(argv);
    if (r.code !== 0) findings.push(`${argv.join(" ")} exits ${r.code} — the gate itself is red`);
    if (r.left.length) findings.push(`${argv.join(" ")} leaves ${r.left.join(", ")}`);
  }
  return findings;
}

if (process.argv.includes("--self-test")) {
  let fails = 0;
  const expect = (ok, msg) => {
    console[ok ? "log" : "error"](`  ${ok ? "PASS" : "FAIL"}  ${msg}`);
    if (!ok) fails += 1;
  };
  const scratch = mkdtempSync(join(tmpdir(), "check-temp-root-st-"));
  try {
    // A temp-root module with its exit handler removed must be reported for every ending.
    const mutated = join(scratch, "temp-root.mjs");
    const source = readFileSync(LIB, "utf8");
    const anchor = `  process.on("exit", () => rmSync(root, { recursive: true, force: true }));\n`;
    writeFileSync(mutated, source.replace(anchor, ""));
    expect(source.includes(anchor), "the mutation applies: the shipped module carries the exit handler");
    const a = await mechanismFindings(mutated);
    expect(a.length === 3, `a temp-root module with no exit handler is RED for all three endings (${a.length} finding(s))`);
    expect((await mechanismFindings(LIB)).length === 0, "the shipped temp-root module is GREEN for all three endings");
    // A gate that leaks must be reported; one that cleans up must not.
    const gates = join(scratch, "gates");
    mkdirSync(gates);
    const leaky = join(gates, "leaky.mjs");
    writeFileSync(leaky, `import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; mkdtempSync(join(tmpdir(), "leak-"));\n`);
    const clean = join(gates, "clean.mjs");
    writeFileSync(clean, `import { useTempRoot } from ${JSON.stringify(pathToFileURL(LIB).href)};\nuseTempRoot("clean");\n` + readFileSync(leaky, "utf8"));
    const s = scriptFindings(gates);
    expect(s.length === 1 && s[0].includes("leaky.mjs"), `a script that creates a temp without useTempRoot is RED, and one with it is not (${s.join("; ") || "no finding"})`);
    const b = await gateFindings([["node", leaky]]);
    expect(b.length === 1 && /leaves leak-/.test(b[0]), `a gate that leaks a temp is RED (${b.join("; ") || "no finding"})`);
    expect((await gateFindings([["node", clean]])).length === 0, "the same gate on useTempRoot is GREEN");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  if (fails) {
    console.error(`check-temp-root --self-test: FAIL (${fails})`);
    process.exit(1);
  }
  console.log("check-temp-root --self-test: OK (each assertion can go RED)");
  process.exit(0);
}

const findings = [...(await mechanismFindings(LIB)), ...scriptFindings(here), ...(await gateFindings(GATES))];
for (const f of findings) console.error(`  FAIL  ${f}`);
if (findings.length) {
  console.error(`check-temp-root: ${findings.length} finding(s)`);
  process.exit(1);
}
console.log(`check-temp-root: OK — useTempRoot leaves nothing on a normal end, process.exit and SIGTERM, every script that creates a temp uses it, and ${GATES.length} gate run(s) leave TMPDIR empty`);
