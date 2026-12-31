#!/usr/bin/env node
// check-hop.mjs — the gate of HOP.md and HOP.cue.
//
// What it proves, each against a committed artifact:
//   A. HOP.cue vets as a package with the pinned CUE toolchain (design-cue.sh).
//   B. Its vocabularies EQUAL the implementation's: the verbs, the tiers, the footer fields,
//      the To:/Head: table, the stances, the profile (Time, the required fields, the reserved slugs) and the work classes in
//      scripts/gh/lib/hop.ts, and the watch events in watch.ts. A mismatch is drift, named on
//      both sides.
//   C. Its fixtures behave. The positive fixtures are HOP.md's own templates and examples — every
//      fenced block of sections 12 and 13 that opens with a verb line parses with hop.ts, round-trips, and unifies with
//      #Message (the block of a STATUS or a HELP with #Capability or #Call too), and every commit block whose last paragraph is a trailer block passes
//      trailerProblems and unifies with #Trailers — so the examples cannot drift from the
//      grammar. Every file under hop/negative/ fails, at the parser or at the schema.
//   D. Each template of section 12 has HOP.cue's sections in order, the HOP notice and the
//      breaking-change line, and hop.ts reads its placeholders as unfilled.
//   E. --self-test proves B, C and D can fail.
//
// It reads code blocks and constants only; no prose is word-matched (GUIDANCE.md, *Who judges
// a page*).
//
// Usage: node scripts/check-hop.mjs [--root <dir>] [--self-test]
// exit 0 clean · 1 finding

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { useTempRoot } from "./lib/temp-root.mjs";

useTempRoot("check-hop");

const here = dirname(fileURLToPath(import.meta.url));
const argOf = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i !== -1 && i + 1 < process.argv.length ? process.argv[i + 1] : dflt;
};
const root = resolve(argOf("--root", resolve(here, "..")));
const selfTest = process.argv.includes("--self-test");
const p = (...parts) => join(root, ...parts);
const SCHEMA = "HOP.cue";
const SPEC = p("HOP.md");
const HOP_TS = p("scripts", "gh", "lib", "hop.ts");
const WATCH_TS = p("scripts", "gh", "lib", "watch.ts");
const MEMBERS_TS = p("scripts", "gh", "lib", "members.ts");
const NEGATIVE = p("hop", "negative");

const findings = [];
const fail = (msg) => findings.push(msg);
const first = (text, n) => String(text || "").split("\n").slice(0, n).join("\n");
const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", maxBuffer: 8 << 20 });
const sorted = (list) => [...new Set(list)].sort();
const sameSet = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

const tmp = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "check-hop-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));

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
  const r = run(cue, ["export", SCHEMA, "-e", expr, "--out", "json"]);
  if (r.status !== 0) {
    fail(`cue export ${expr} failed: ${first(r.stderr || r.stdout, 3)}`);
    return null;
  }
  return JSON.parse(r.stdout);
}

/** A drift finding, or null when the schema's values equal the implementation's. */
export function vocabFinding(label, schemaValues, implValues, source) {
  if (schemaValues == null || implValues == null) return null;
  const a = Array.isArray(schemaValues) ? schemaValues : [schemaValues];
  const b = Array.isArray(implValues) ? implValues : [implValues];
  if (sameSet(a.map(String), b.map(String))) return null;
  return `${label} drifted: ${SCHEMA} ${JSON.stringify(sorted(a))} vs ${source} ${JSON.stringify(sorted(b))}`;
}

/** Section 2's To:/Head: table as comparable rows: `VERB min max head`, max `n` when unbounded. */
export function routingRows(table) {
  if (!table) return null;
  return Object.entries(table).map(([v, r]) => {
    const [min, max] = Array.isArray(r.to) ? r.to : [r.min, r.max];
    return `${v} ${min} ${max === undefined || max === Infinity ? "n" : max} ${r.head}`;
  });
}

/** The words each verb line says a stance with, as comparable rows: `VERB word`. */
const stanceRows = (table) => table && Object.entries(table).flatMap(([v, words]) => words.map((w) => `${v} ${w}`));

/** Vet one JSON value against a definition; returns the failure text, or "" when it unifies. */
function vet(cue, def, value, name) {
  const file = join(tmp, `${name.replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
  writeFileSync(file, JSON.stringify(value));
  const r = run(cue, ["vet", "-d", def, SCHEMA, file]);
  return r.status === 0 ? "" : first(`${r.stdout || ""}${r.stderr || ""}`, 3) || "vet failed";
}

/** The fenced blocks of HOP.md's templates and examples (sections 12 and 13), with their info string. */
export function exampleBlocks(spec) {
  const start = spec.search(/^## 12\. Templates$/m);
  if (start === -1) return [];
  const out = [];
  const re = /^```(\w*)\n([\s\S]*?)^```$/gm;
  for (const m of spec.slice(start).matchAll(re)) out.push({ lang: m[1], text: m[2] });
  return out;
}

/** A parsed message as #Message's JSON: undefined fields dropped. */
function messageJson(m) {
  return Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined));
}

/** The trailer block as #Trailers's JSON. */
function trailersJson(t) {
  const out = { from: t.From };
  for (const [k, j] of [["Harness", "harness"], ["Session", "session"], ["Parent", "parent"], ["Model", "model"], ["Confidence", "confidence"], ["Assisted-by", "assisted_by"]]) {
    if (t[k] !== undefined) out[j] = t[k];
  }
  return out;
}

/** Why a parsed message breaks the schema, or "": #Message, and #Capability or #Call for the block of a STATUS or a HELP. */
function schemaProblem(cue, hop, m, name) {
  const why = vet(cue, "#Message", messageJson(m), name);
  if (why) return `#Message: ${why}`;
  const [def, block] = m.verb === "HELP" ? ["#Call", hop.callOf(m)] : ["#Capability", m.verb === "STATUS" && { stance: m.stance, ...hop.capabilityOf(m) }];
  const bad = block ? vet(cue, def, block, `${name}-block`) : "";
  return bad ? `${def}: ${bad}` : "";
}

const BLOCK = { hive: "hive:deploy" };
const CAN = { proves: ["requires:kvm"], knows: ["charly-vm-worker"], takes: ["RCA"] };
const ON = "opencharly/charly#1";
const STATUS = { verb: "STATUS", from: "a-b-c", to: [], body: "x" };
const CALL = { wants: "SPIKE", needs: ["requires:kvm"] };
/** What the schema itself accepts and refuses of a STATUS and a HELP: the parser stops most of it before the schema sees it. */
const BLOCK_ROWS = [
  ["#Capability", true, { stance: "available", ...BLOCK, ...CAN }],
  ["#Capability", true, { stance: "working", ...BLOCK, ...CAN, on: ON }],
  ["#Capability", true, { stance: "away", ...BLOCK }],
  ["#Capability", true, { stance: "available", ...BLOCK, ...CAN, knows: ["none"] }],
  ["#Message", true, { ...STATUS, stance: "away" }],
  ["#Message", false, STATUS],
  ["#Message", false, { ...STATUS, stance: "idle" }],
  ["#Capability", false, { stance: "idle", ...BLOCK, ...CAN }],
  ["#Capability", false, { stance: "away", ...BLOCK, proves: CAN.proves }],
  ["#Capability", false, { stance: "away", ...BLOCK, knows: CAN.knows }],
  ["#Capability", false, { stance: "away", ...BLOCK, takes: CAN.takes }],
  ["#Capability", false, { stance: "available", ...BLOCK, knows: CAN.knows, takes: CAN.takes }],
  ["#Capability", false, { stance: "available", ...BLOCK, proves: CAN.proves, takes: CAN.takes }],
  ["#Capability", false, { stance: "available", ...BLOCK, proves: CAN.proves, knows: CAN.knows }],
  ["#Capability", false, { stance: "working", ...BLOCK, ...CAN }],
  ["#Capability", false, { stance: "available", ...BLOCK, ...CAN, on: ON }],
  ["#Capability", false, { stance: "away", ...BLOCK, on: ON }],
  ["#Capability", false, { stance: "away", ...BLOCK, hive: "deploy" }],
  ["#Capability", false, { stance: "away", ...BLOCK, until: "14:00" }],
  ["#Capability", false, { stance: "working", ...BLOCK, ...CAN, on: "charly#1" }],
  ["#Capability", false, { stance: "available", ...BLOCK, ...CAN, proves: ["kvm"] }],
  ["#Capability", false, { stance: "available", ...BLOCK, ...CAN, knows: ["Charly VM"] }],
  ["#Capability", false, { stance: "available", ...BLOCK, ...CAN, takes: ["DONE"] }],
  ["#Capability", false, { stance: "available", ...BLOCK, ...CAN, takes: [] }],
  ["#Call", true, CALL],
  ["#Call", true, { ...CALL, wants: "share", needs: ["requires:none"] }],
  ["#Call", false, { ...CALL, wants: "DONE" }],
  ["#Call", false, { ...CALL, needs: ["kvm"] }],
  ["#Call", false, { ...CALL, needs: [] }],
  ["#Call", false, { ...CALL, until: "14:00" }],
];
function blockFindings(cue) {
  return BLOCK_ROWS.flatMap(([def, ok, value], i) =>
    (vet(cue, def, value, `block-${i}`) === "") === ok ? [] : [`${def} ${ok ? "refuses" : "accepts"} ${JSON.stringify(value)}`]);
}

/** Findings for the fixtures: every example must pass, every negative must fail. */
async function fixtureFindings(cue, hop, spec, negatives) {
  const out = [];
  const blocks = exampleBlocks(spec);
  const messages = blocks.filter((b) => b.lang === "markdown");
  const commits = blocks.filter((b) => b.lang === "text");
  if (messages.length === 0) out.push("HOP.md sections 12 and 13 have no example messages");
  messages.forEach((b, i) => {
    const m = hop.parseMessage(b.text);
    if (!m) return out.push(`HOP.md example ${i + 1} does not parse: ${first(b.text, 1)}`);
    if (!hop.sameMessage(hop.parseMessage(hop.buildMessage(m)), hop.normalised(m))) out.push(`HOP.md example ${i + 1} (${m.verb}) does not round-trip`);
    const why = schemaProblem(cue, hop, m, `example-${i}`);
    if (why) out.push(`HOP.md example ${i + 1} (${m.verb}) does not unify with ${why}`);
  });
  let trailerExamples = 0;
  commits.forEach((b, i) => {
    const t = hop.parseTrailerBlock(b.text);
    if (!t || !("From" in t)) return;
    trailerExamples++;
    const problems = hop.trailerProblems(t);
    if (problems.length) out.push(`HOP.md commit example ${i + 1}: ${problems.join("; ")}`);
    const why = vet(cue, "#Trailers", trailersJson(t), `commit-${i}`);
    if (why) out.push(`HOP.md commit example ${i + 1} does not unify with #Trailers: ${why}`);
  });
  if (trailerExamples === 0) out.push("HOP.md section 13 has no commit example with a trailer block");
  for (const [name, text] of negatives) {
    if (name.endsWith(".txt")) {
      const t = hop.parseTrailerBlock(text);
      const rejected = !t || hop.trailerProblems(t).length > 0 || vet(cue, "#Trailers", trailersJson(t), name) !== "";
      if (!rejected) out.push(`hop/negative/${name} must fail, but its trailers pass`);
      continue;
    }
    const m = hop.parseMessage(text);
    if (m && schemaProblem(cue, hop, m, name) === "") out.push(`hop/negative/${name} must fail, but it parses and unifies`);
  }
  if (negatives.length === 0) out.push("hop/negative/ holds no fixtures");
  return out;
}

/**
 * Findings for the two templates' sections: the `## ` headings of each template block, after its
 * verb line, equal HOP.cue's in order, and the block's own text reads as unfilled in each of them, so
 * a description that keeps the template's text does not pass for a filled one.
 */
function sectionFindings(spec, templates, hop) {
  const out = [];
  for (const [title, sections] of Object.entries(templates)) {
    const block = spec.match(new RegExp(`^### ${title}\\n[\\s\\S]*?\`\`\`markdown\\n([\\s\\S]*?)\`\`\``, "m"))?.[1];
    if (!block) {
      out.push(`HOP.md has no ### ${title} code block`);
      continue;
    }
    const have = block.split("\n").filter((l) => /^## /.test(l)).slice(1);
    const want = (sections ?? []).map((s) => s.heading);
    if (JSON.stringify(have) !== JSON.stringify(want)) out.push(`HOP.md's ### ${title} sections ${JSON.stringify(have)} are not HOP.cue's ${JSON.stringify(want)}`);
    for (const h of want) {
      if (hop.hasSection(block, h)) out.push(`HOP.md's ### ${title} text under ${h} reads as filled: hop.ts TEMPLATE_LINES does not have it`);
    }
  }
  return out;
}

/**
 * Findings for the pull request template: the code block under HOP.md's `### Pull request template`
 * ends with HOP.cue's `prFooter` and carries `breakingChange.prefix` under its heading, so the
 * lines `pr-check` asks of a description are the template's own.
 */
function templateFindings(spec, footer, breaking) {
  const block = spec.match(/^### Pull request template\n[\s\S]*?```markdown\n([\s\S]*?)```/m)?.[1];
  if (!block) return ["HOP.md has no ### Pull request template code block"];
  const out = [];
  const lines = block.replace(/\s+$/, "").split("\n");
  if (lines[lines.length - 1] !== footer) out.push(`HOP.md's pull request template does not end with HOP.cue's prFooter '${footer}'`);
  const at = lines.indexOf(breaking?.heading);
  const section = at === -1 ? [] : lines.slice(at + 1, lines.findIndex((l, i) => i > at && /^## /.test(l)));
  if (!section.some((l) => l.startsWith(breaking?.prefix))) out.push(`HOP.md's pull request template has no '${breaking?.prefix}' line under ${breaking?.heading}`);
  return out;
}

function cueTemplates(cue) {
  return { "Issue template": cueExport(cue, "issueTemplate"), "Pull request template": cueExport(cue, "pullRequestTemplate") };
}

function readText(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    fail(`cannot read ${path}`);
    return null;
  }
}

function negatives() {
  if (!existsSync(NEGATIVE)) return [];
  return readdirSync(NEGATIVE).sort().map((f) => [f, readFileSync(join(NEGATIVE, f), "utf8")]);
}

async function gate() {
  for (const f of [SPEC, p(SCHEMA), HOP_TS]) if (!existsSync(f)) fail(`${f} is required`);
  if (findings.length) return;
  const cue = cueBinary();
  if (!cue) return;
  const v = run(cue, ["vet", SCHEMA]);
  if (v.status !== 0) return fail(`${SCHEMA} does not vet: ${first(v.stderr || v.stdout, 3)}`);

  const hop = await import(pathToFileURL(HOP_TS).href);
  const members = await import(pathToFileURL(MEMBERS_TS).href);
  const watch = readText(WATCH_TS);
  const events = watch && watch.match(/export const EVENT_NAMES = \[([\s\S]*?)\] as const;/);
  const workClass = readText(HOP_TS)?.match(/export type WorkClass = ([^;]+);/);
  if (!events) fail(`${WATCH_TS}: no EVENT_NAMES constant`);
  if (!workClass) fail(`${HOP_TS}: no WorkClass type`);
  const quoted = (m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  const profile = cueExport(cue, "profile");
  for (const f of [
    vocabFinding("the verbs", cueExport(cue, "[for v, _ in _verb {v}]"), [...hop.VERBS], HOP_TS),
    vocabFinding("the tiers", cueExport(cue, "[for t, _ in _tier {t}]"), [...hop.TIERS], HOP_TS),
    vocabFinding("the footer fields", cueExport(cue, "[for f, _ in _field {f}]"), [...hop.FIELDS], HOP_TS),
    vocabFinding("the To:/Head: table", routingRows(cueExport(cue, "_routing")), routingRows(hop.ROUTING), HOP_TS),
    vocabFinding("the stances", stanceRows(cueExport(cue, "{for v, words in _stance {(v): [for w, _ in words {w}]}}")), stanceRows(hop.STANCES), HOP_TS),
    vocabFinding("the work classes", cueExport(cue, "[for c, _ in _workClass {c}]"), workClass && quoted(workClass), HOP_TS),
    vocabFinding("the watch events", cueExport(cue, "[for e, _ in _watchEvent {e}]"), events && quoted(events), WATCH_TS),
    vocabFinding("the capability block's fields", cueExport(cue, "[for f, _ in _capability {f}]"), [...hop.CAPABILITY_FIELDS], HOP_TS),
    vocabFinding("the call block's fields", cueExport(cue, "[for f, _ in _call {f}]"), [...hop.CALL_FIELDS], HOP_TS),
    vocabFinding("the steps a STATUS takes", cueExport(cue, "[for s, _ in _step {s}]"), [...hop.TAKES], HOP_TS),
    vocabFinding("the longest STATUS (hours)", profile?.status.maxHours, hop.STATUS_HOURS, HOP_TS),
    vocabFinding("the hives' threads", profile && [profile.status.repository, profile.status.category], [members.HIVES_REPO, members.HIVES_CATEGORY], MEMBERS_TS),
    vocabFinding("Time (minutes)", profile?.replyMinutes, hop.REPLY_MINUTES, HOP_TS),
    vocabFinding("the required fields", profile?.requiredFields, [...hop.REQUIRED_FIELDS], HOP_TS),
    vocabFinding("the reserved slugs", profile && Object.values(profile.reserved), [hop.VALIDATOR, hop.KEEPER], HOP_TS),
  ]) {
    if (f) fail(f);
  }
  const spec = readText(SPEC);
  if (spec) for (const f of await fixtureFindings(cue, hop, spec, negatives())) fail(f);
  for (const f of blockFindings(cue)) fail(f);
  if (spec) for (const f of templateFindings(spec, cueExport(cue, "prFooter"), cueExport(cue, "breakingChange"))) fail(f);
  if (spec) for (const f of sectionFindings(spec, cueTemplates(cue), hop)) fail(f);
}

async function selfTestArms() {
  // B must be able to fail: a mutated vocabulary is a finding.
  if (!vocabFinding("the verbs", ["CLAIM", "DONE"], ["CLAIM", "DONEX"], "self-test")) fail("self-test: the drift arm did not fire");
  if (vocabFinding("Time", 60, 60, "self-test")) fail("self-test: equal values were reported as drift");
  const cue = cueBinary();
  if (!cue) return;
  const hop = await import(pathToFileURL(HOP_TS).href);
  const spec = readText(SPEC);
  if (!spec) return;
  // C must be able to fail in both directions.
  if ((await fixtureFindings(cue, hop, spec, negatives())).length !== 0) fail("self-test: the committed fixtures do not pass");
  const broken = spec.replace(/^## SPIKE supports$/m, "## SPIKED supports");
  if ((await fixtureFindings(cue, hop, broken, negatives())).length === 0) fail("self-test: a broken example did not fail");
  const passing = [["now-valid.md", "## CLAIM\n\nFrom: sync-client-worker\n\nImplementing the PLAN above.\n"]];
  if ((await fixtureFindings(cue, hop, spec, passing)).length === 0) fail("self-test: a negative that passes did not fail");
  // The template arm must be able to fail on either line.
  const footer = cueExport(cue, "prFooter");
  const breaking = cueExport(cue, "breakingChange");
  if (templateFindings(spec, footer, breaking).length !== 0) fail("self-test: the committed template does not pass");
  if (templateFindings(spec.replace(footer, "All comments here should use HOP."), footer, breaking).length === 0) fail("self-test: a template without the HOP notice did not fail");
  if (templateFindings(spec.replace(`${breaking.prefix} what breaks`, "- What breaks"), footer, breaking).length === 0) fail("self-test: a template without the breaking-change line did not fail");
  const templates = cueTemplates(cue);
  if (sectionFindings(spec, templates, hop).length !== 0) fail("self-test: the committed templates' sections do not pass");
  const at = spec.indexOf("### Pull request template");
  const prOnly = (from, to) => spec.slice(0, at) + spec.slice(at).replace(from, to);
  if (sectionFindings(prOnly("## Problem statement\n", ""), templates, hop).length === 0) fail("self-test: a pull request template without its problem statement did not fail");
  for (const [from, to] of [["What happened before this change", "What happened"], ["Why it happened, in brief", "Why, in brief"], ["How the change was checked", "How it was checked"]]) {
    if (sectionFindings(prOnly(from, to), templates, hop).length !== 1) fail(`self-test: a template text hop.ts does not know ('${to}') did not fail`);
  }
}

await (selfTest ? selfTestArms() : gate());
for (const f of findings) console.error(`FAIL ${f}`);
if (findings.length === 0) console.log(`hop-check: clean${selfTest ? " (self-test)" : ""}`);
process.exit(findings.length === 0 ? 0 : 1);
