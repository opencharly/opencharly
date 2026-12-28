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
//   script that creates a temp without `useTempRoot`, and a gate that leaks must each be
//   reported, and a red gate with the end of its output.
// exit 0 clean · 1 finding

import { spawn } from "node:child_process";
import { closeSync, existsSync, fstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { useTempRoot } from "./lib/temp-root.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const LIB = join(here, "lib", "temp-root.mjs");

/** The gates that keep their temps under one root, each as `charly task verify` runs it. */
const GATES = [
  ["node", "scripts/check-gh-tools.mjs"],
  ["python3", ".claude/hooks/gate_test.py"],
];

// This check runs gates for minutes, so it keeps its own temps under one root too.
useTempRoot("check-temp-root");

/** Run `argv` with TMPDIR set to `dir` and its stdout and stderr written to the file `out`; resolve
 *  with its exit code. `term` sends SIGTERM once the child prints READY, and writes no file. The
 *  child is ended with this process. */
function run(argv, dir, out, { cwd = root, term = false } = {}) {
  return new Promise((done) => {
    const child = spawn(argv[0], argv.slice(1), { cwd, env: { ...process.env, TMPDIR: dir }, stdio: term ? ["ignore", "pipe", "ignore"] : ["ignore", out, out] });
    const stop = () => child.kill();
    process.on("exit", stop);
    let said = "";
    child.stdout?.on("data", (d) => {
      said += d;
      if (said.includes("READY")) child.kill("SIGTERM");
    });
    child.on("exit", (code, signal) => {
      process.off("exit", stop);
      done(code ?? (signal ? 128 : -1));
    });
  });
}

/** The end of the file `out`: its last 10 lines, read from no more than its last 2000 bytes. */
function tail(out) {
  const { size } = fstatSync(out);
  const end = Buffer.alloc(Math.min(size, 2000));
  readSync(out, end, 0, end.length, size - end.length);
  return end.toString().trimEnd().split("\n").slice(-10).join("\n");
}

/** What a run of `argv` leaves in a fresh TMPDIR, its exit code and the end of its output. */
async function leaves(argv, opts) {
  const probe = mkdtempSync(join(tmpdir(), "check-temp-root-probe-"));
  const dir = join(probe, "tmp");
  mkdirSync(dir);
  const out = openSync(join(probe, "out"), "w+");
  try {
    const code = await run(argv, dir, out, opts);
    return { code, said: tail(out), left: readdirSync(dir) };
  } finally {
    closeSync(out);
    rmSync(probe, { recursive: true, force: true });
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

/** C. Each gate in `gates`, run from the umbrella root. A red gate is reported with the end of its
 *  output, which names the case that failed. */
async function gateFindings(gates) {
  const findings = [];
  for (const argv of gates) {
    const r = await leaves(argv);
    if (r.code !== 0) findings.push(`${argv.join(" ")} exits ${r.code} — the gate itself is red\n${r.said}`);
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
    const scripts = join(scratch, "gates");
    mkdirSync(scripts);
    const leaky = join(scripts, "leaky.mjs");
    writeFileSync(leaky, `import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; mkdtempSync(join(tmpdir(), "leak-"));\n`);
    const clean = join(scripts, "clean.mjs");
    writeFileSync(clean, `import { useTempRoot } from ${JSON.stringify(pathToFileURL(LIB).href)};\nuseTempRoot("clean");\n` + readFileSync(leaky, "utf8"));
    const s = scriptFindings(scripts);
    expect(s.length === 1 && s[0].includes("leaky.mjs"), `a script that creates a temp without useTempRoot is RED, and one with it is not (${s.join("; ") || "no finding"})`);
    const b = await gateFindings([["node", leaky]]);
    expect(b.length === 1 && /leaves leak-/.test(b[0]), `a gate that leaks a temp is RED (${b.join("; ") || "no finding"})`);
    expect((await gateFindings([["node", clean]])).length === 0, "the same gate on useTempRoot is GREEN");
    // A gate that fails must be reported with the end of what it said on both streams, and no more.
    const red = join(scratch, "red.mjs");
    const says = async (body) => {
      writeFileSync(red, `${body}\nprocess.exitCode = 1;\n`);
      const [finding, ...more] = await gateFindings([["node", red]]);
      return more.length === 0 && finding?.includes("exits 1") ? finding.slice(finding.indexOf("\n") + 1) : "";
    };
    const both = await says(`console.log("FAILED: a case"); console.error("a stack trace");`);
    expect(both === "FAILED: a case\na stack trace", `a gate that fails is RED, with its stdout and stderr (${JSON.stringify(both)})`);
    const lines = await says(`for (let i = 1; i <= 50; i += 1) console.log("line " + i);`);
    expect(lines.startsWith("line 41\n") && lines.endsWith("\nline 50"), "of 50 lines the finding has the last 10");
    for (const stream of ["log", "error"]) {
      const long = await says(`console.${stream}("start" + "x".repeat(1e6) + "end");`);
      expect(long.length > 0 && Buffer.byteLength(long) <= 2000 && long.endsWith("xend"), `of one line of 1000008 bytes on console.${stream} it has the last 2000 bytes at most (${Buffer.byteLength(long)})`);
    }
    // A gate is over when its process is, though something it started still holds its output: that
    // child writes a file when it ends, and the file must not be there yet.
    const ended = join(scratch, "ended");
    const held = await says(`import { spawn } from "node:child_process"; const c = spawn("sh", ["-c", 'sleep 20; : > "$0"', ${JSON.stringify(ended)}], { stdio: "inherit", detached: true }); console.log("group " + c.pid); c.unref();`);
    const waited = existsSync(ended);
    const group = /^group (\d+)$/.exec(held)?.[1];
    if (group && !waited) process.kill(-Number(group));
    expect(Boolean(group) && !waited, `a gate is judged when it ends, while a child of it still holds its output (${held})`);
    // This check, ended while a gate runs, leaves nothing either. The gate ends it.
    const copy = join(scratch, "scripts");
    mkdirSync(join(copy, "lib"), { recursive: true });
    writeFileSync(join(copy, "lib", "temp-root.mjs"), readFileSync(LIB));
    const ender = join(scratch, "ender.mjs");
    writeFileSync(ender, 'process.kill(process.ppid, "SIGTERM"); setTimeout(() => {}, 20000);');
    const gates = /const GATES = \[\n[^]*?\n\];/;
    const own = readFileSync(fileURLToPath(import.meta.url), "utf8");
    writeFileSync(join(copy, "check.mjs"), own.replace(gates, `const GATES = [${JSON.stringify(["node", ender])}];`));
    const ending = await leaves(["node", join(copy, "check.mjs")]);
    expect(ending.code === 143 && ending.left.length === 0, `this check, ended while a gate runs, leaves nothing (exit ${ending.code}, ${ending.left.join(", ") || "nothing left"})`);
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
