#!/usr/bin/env node
// check-hive.mjs — the gate of HIVE.md and HIVE.cue.
//
// What it proves, each against a committed artifact:
//   A. HIVE.cue vets as a package with the pinned CUE toolchain (design-cue.sh).
//   B. Its vocabularies still EQUAL the implementation's: the verb set and the confidence
//      tiers in scripts/gh/lib/coord.ts, the work-order classes in owned.ts, and the watch
//      events in watch.ts. A mismatch is drift, named on both sides.
//   C. Its fixtures behave: hive/example/message.yaml unifies with #Message,
//      hive/negative/unknown-verb.yaml fails for its unknown verb, and
//      hive/example/capability-profile.yaml unifies with #CapabilityProfile.
//   D. --self-test mutates the data and the expectation to prove B and C can fail.
//
// It reads machine data only: the CUE definition and the implementation's constants. No prose
// is word-matched (GUIDANCE.md, *Who judges a page*).
//
// Usage: node scripts/check-hive.mjs [--root <dir>] [--self-test]
// exit 0 clean · 1 finding

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

function arg(name, dflt) {
  const i = process.argv.indexOf(name);
  return i !== -1 && i + 1 < process.argv.length ? process.argv[i + 1] : dflt;
}

const root = resolve(arg("--root", resolve(here, "..")));
const selfTest = process.argv.includes("--self-test");

const p = (...parts) => join(root, ...parts);
const HIVE = "HIVE.cue";
const COORD = p("scripts", "gh", "lib", "coord.ts");
const OWNED = p("scripts", "gh", "lib", "owned.ts");
const WATCH = p("scripts", "gh", "lib", "watch.ts");
const EXAMPLE = p("hive", "example", "message.yaml");
const NEGATIVE = p("hive", "negative", "unknown-verb.yaml");
const PROFILE = p("hive", "example", "capability-profile.yaml");

const findings = [];
function fail(msg) {
  findings.push(msg);
}
function first(text, n) {
  return String(text || "")
    .split("\n")
    .slice(0, n)
    .join("\n");
}
function run(cmd, args) {
  return spawnSync(cmd, args, { cwd: root, encoding: "utf8", maxBuffer: 8 << 20 });
}
function quoted(match) {
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}
function sortedSet(list) {
  return [...new Set(list)].sort();
}
function sameSet(a, b) {
  return JSON.stringify(sortedSet(a)) === JSON.stringify(sortedSet(b));
}

function cueBinary() {
  const r = run("bash", [p("scripts", "design-cue.sh")]);
  const bin = String(r.stdout || "").trim().split("\n").pop();
  if (r.status !== 0 || !bin) {
    fail(`the pinned CUE toolchain is unavailable: ${first(r.stderr || r.stdout, 3)}`);
    return null;
  }
  return bin;
}

function cueExport(cue, expr) {
  const r = run(cue, ["export", HIVE, "-e", expr, "--out", "json"]);
  if (r.status !== 0) {
    fail(`cue export ${expr} failed: ${first(r.stderr || r.stdout, 3)}`);
    return null;
  }
  try {
    return JSON.parse(r.stdout);
  } catch {
    fail(`cue export ${expr} did not print JSON: ${first(r.stdout, 3)}`);
    return null;
  }
}

function schemaList(cue, expr, label) {
  const list = cueExport(cue, expr);
  if (list === null) return null;
  if (!Array.isArray(list) || list.length === 0) {
    fail(`${label}: the schema exported no values`);
    return null;
  }
  return list;
}

function vocabFinding(label, schemaValues, implValues, source) {
  if (!schemaValues || !implValues) return null;
  if (sameSet(schemaValues, implValues)) return null;
  return (
    `${label} drifted: schema ${JSON.stringify(sortedSet(schemaValues))} vs ` +
    `${source} ${JSON.stringify(sortedSet(implValues))}`
  );
}

function compare(label, schemaValues, implValues, source) {
  const finding = vocabFinding(label, schemaValues, implValues, source);
  if (finding) fail(finding);
}

function readSource(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    fail(`cannot read ${path}`);
    return null;
  }
}

function fixtureFindings(cue, def, file, mustPass, expected) {
  const r = run(cue, ["vet", "-d", def, HIVE, file]);
  const text = `${r.stdout || ""}${r.stderr || ""}`;
  if (mustPass) {
    return r.status === 0 ? [] : [`${file} must unify with ${def} but does not: ${first(text, 3)}`];
  }
  if (r.status === 0) return [`${file} must fail, but it unified with ${def}`];
  if (expected && !text.includes(expected)) {
    return [`${file} failed for an unexpected reason (wanted ${expected}): ${first(text, 3)}`];
  }
  return [];
}

function checkFixtures(cue) {
  for (const [def, file, mustPass, expected] of [
    ["#Message", EXAMPLE, true, ""],
    ["#Message", NEGATIVE, false, "APPROVE"],
    ["#CapabilityProfile", PROFILE, true, ""],
  ]) {
    if (!existsSync(file)) {
      fail(`${file} is missing`);
      continue;
    }
    for (const finding of fixtureFindings(cue, def, file, mustPass, expected)) fail(finding);
  }
}

function gate() {
  if (!existsSync(p(HIVE)) || !existsSync(p("HIVE.md"))) {
    fail(`HIVE.md and ${HIVE} are both required`);
    return;
  }
  const cue = cueBinary();
  if (!cue) return;

  const vet = run(cue, ["vet", HIVE]);
  if (vet.status !== 0) fail(`${HIVE} does not vet: ${first(vet.stderr || vet.stdout, 3)}`);

  const schemaVerbs = schemaList(cue, "[for v, _ in _verb {v}]", "verbs");
  const schemaTiers = schemaList(cue, "[for t, _ in _tier {t}]", "tiers");
  const schemaClasses = schemaList(cue, "[for c, _ in _workClass {c}]", "work classes");
  const schemaEvents = schemaList(cue, "[for e, _ in _watchEvent {e}]", "watch events");

  const coord = readSource(COORD);
  const owned = readSource(OWNED);
  const watch = readSource(WATCH);
  const implVerbs = coord && coord.match(/export const VERBS = \[([\s\S]*?)\];/);
  const implTiers = coord && coord.match(/export const TIERS = \[([\s\S]*?)\];/);
  const implClasses = owned && owned.match(/export type WorkClass = ([^;]+);/);
  const implEvents = watch && watch.match(/export const EVENT_NAMES = \[([\s\S]*?)\] as const;/);

  if (!implVerbs) fail(`${COORD}: no VERBS constant`);
  if (!implTiers) fail(`${COORD}: no TIERS constant`);
  if (!implClasses) fail(`${OWNED}: no WorkClass type`);
  if (!implEvents) fail(`${WATCH}: no EVENT_NAMES constant`);

  compare("the verb set", schemaVerbs, implVerbs && quoted(implVerbs), COORD);
  compare("the confidence tiers", schemaTiers, implTiers && quoted(implTiers), COORD);
  compare("the work-order classes", schemaClasses, implClasses && quoted(implClasses), OWNED);
  compare("the watch events", schemaEvents, implEvents && quoted(implEvents), WATCH);

  checkFixtures(cue);
}

function selfTestArms() {
  // B must be able to fail: a mutated vocabulary is a finding.
  const impl = ['CLAIM', 'OWNING', 'HANDING OVER', 'TAKING OVER', 'WAITING', 'HOLDING', 'CLEARED', 'STATUS', 'RESOLVED'];
  const mutated = impl.map((v) => (v === 'CLAIM' ? 'CLAIMX' : v));
  if (!vocabFinding("the verb set", impl, mutated, "self-test")) {
    fail("self-test: the drift arm did not fire");
  }

  // C must be able to fail in both directions: the negative fixture fails as the example
  // would, and the example passes where the negative is expected to.
  const cue = cueBinary();
  if (!cue) return;
  if (fixtureFindings(cue, "#Message", EXAMPLE, true, "").length !== 0) {
    fail("self-test: the example does not unify");
  }
  if (fixtureFindings(cue, "#Message", NEGATIVE, false, "APPROVE").length !== 0) {
    fail("self-test: the negative fixture did not fail for its verb");
  }
  if (fixtureFindings(cue, "#Message", NEGATIVE, true, "").length === 0) {
    fail("self-test: the fixture arm did not fire");
  }
  // The profile arm discriminates too: a message fixture must NOT unify with #CapabilityProfile.
  if (fixtureFindings(cue, "#CapabilityProfile", EXAMPLE, true, "").length === 0) {
    fail("self-test: the profile fixture arm did not fire");
  }
}

if (selfTest) selfTestArms();
else gate();

for (const finding of findings) console.error(`FAIL ${finding}`);
if (findings.length === 0) console.log("hive-check: clean");
process.exit(findings.length === 0 ? 0 : 1);
