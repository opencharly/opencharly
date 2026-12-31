#!/usr/bin/env node
// check-opencode-hop.mjs — the gate of OpenCode's HOP binding (`.opencode/plugins/hop.ts`).
//
// The binding owns no protocol: four tools run one `scripts/gh/cli.ts` command in process and
// the fifth runs the shared watch engine. The layers:
//
//   0  STATIC — the plugin runs the shared CLI in process, spawns no shell, makes no GitHub
//      request of its own, and carries no verb table, no grammar and no judge of its own.
//   A  the real module is a V2 definition with BOTH loader entry points, and `setup()` registers
//      exactly the five tools, each with a when-to-use description.
//   B  the derived slug is a HOP slug (HOP.md section 1) whatever opencode's own slug and
//      session id carry.
//   C  the handlers run against a LOCAL server standing in for GitHub's API
//      (`GITHUB_API_URL`) — the real request and parse path: `hop_header` returns `From:` and the
//      footer with the live OpenCode session; `hop_build` writes a PR description with its trailer
//      block; `hop_message` refuses a CLAIM without a PLAN and builds a valid ASK; `hop_due` reads
//      the derivation. Nothing is posted.
//   D  LIVE (LIVE_OPENCODE=1): the REAL `opencode` binary loads the binding with its shared lib
//      from a throwaway project that has no marketplace checkout, against REAL GitHub:
//      `hop_message` builds a real ASK on a long-merged pull request as a DRY RUN (a gate never
//      posts a real message, and a dry run is a real call that does not write), and `hop_watch`
//      returns MERGED for it (read-only). GitHub is never stood in for (C9). Skipped visibly
//      when unset or without a GitHub credential; the model's decision to call a tool is
//      stochastic, so the load assertions are hard and the tool-call ones live-or-skip.
//   --self-test mutates the plugin, one rule at a time, and the gate must go RED.
//
// Usage: node scripts/check-opencode-hop.mjs [--root <dir>] [--self-test]
// exit 0 clean · 1 finding

import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LIVE_MERGED_LINE, LIVE_MERGED_PR, hasGithubCredential, judgeLiveCall } from "./lib/live-github.mjs";
import { useTempRoot } from "./lib/temp-root.mjs";

useTempRoot("check-opencode-hop");

const here = dirname(fileURLToPath(import.meta.url));
const argOf = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i !== -1 && i + 1 < process.argv.length ? process.argv[i + 1] : dflt;
};
const root = resolve(argOf("--root", resolve(here, "..")));
const REL = ".opencode/plugins/hop.ts";
const pluginPath = join(root, REL);

let failures = 0;
const ok = (cond, m) => {
  if (cond) console.log(`  PASS  ${m}`);
  else {
    failures += 1;
    console.error(`  FAIL  ${m}`);
  }
};

if (process.argv.includes("--self-test")) {
  const original = readFileSync(pluginPath, "utf8");
  const mutations = [
    ["a shell spawn", (s) => s.replace('import { readFileSync } from "node:fs";', 'import { readFileSync } from "node:fs";\nimport { spawnSync } from "node:child_process";')],
    ["a private verb table", (s) => s.replace("export const HARNESS", 'export const MY_VERBS = ["CLAIM", "PLAN"];\nexport const HARNESS')],
    ["the CLI is not run in process", (s) => s.replace('import { main } from "../../scripts/gh/cli.ts";', 'const main = async (..._a: any[]) => 0;')],
    ["a slug outside HOP's grammar", (s) => s.replace("return accountSlug(s);", "return accountSlug(s).replace(/-/g, \"_\");")],
    ["a call for help without its fields", (s) => s.replace('for (const k of ["wants", "needs"])', "for (const k of [])")],
    ["a tool lost", (s) => s.replace('name: "hop_due"', 'name: "hop_due_gone"')],
  ];
  let bad = 0;
  for (const [name, mutate] of mutations) {
    const stage = mkdtempSync(join(tmpdir(), "check-opencode-hop-"));
    for (const rel of [".opencode", "scripts/gh"]) cpSync(join(root, rel), join(stage, rel), { recursive: true });
    const mutated = mutate(original);
    if (mutated === original) {
      bad += 1;
      console.error(`  FAIL  mutation '${name}' did not APPLY (its anchor is gone)`);
    } else {
      writeFileSync(join(stage, REL), mutated);
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--root", stage], { encoding: "utf8" });
      if (r.status === 0) {
        bad += 1;
        console.error(`  FAIL  mutation '${name}' did NOT turn the gate red`);
      } else console.log(`  PASS  mutation '${name}' is caught`);
    }
    rmSync(stage, { recursive: true, force: true });
  }
  if (bad) {
    console.error(`check-opencode-hop --self-test: FAIL (${bad})`);
    process.exit(1);
  }
  console.log("check-opencode-hop --self-test: OK (every arm is live)");
  process.exit(0);
}

const stripComments = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");

// --- 0. static ------------------------------------------------------------------------------
const code = stripComments(readFileSync(pluginPath, "utf8"));
ok(/from "\.\.\/\.\.\/scripts\/gh\/cli\.ts"/.test(code) && /\bmain\(/.test(code), "the plugin runs the shared CLI in process (scripts/gh/cli.ts main)");
ok(!/spawnSync|Bun\.spawn|child_process|\.sh\b/.test(code), "the plugin spawns no shell");
ok(!/ghJson|fetch\(/.test(code), "the plugin makes no GitHub request of its own");
ok(!/\[\s*"(CLAIM|PLAN|RCA|ASK)"/.test(code) && !/parseMessage|buildMessage|issueState/.test(code), "the plugin carries no verb table, grammar or judge of its own");

// --- A. the definition ----------------------------------------------------------------------
const mod = await import(pathToFileURL(pluginPath).href);
const plugin = mod.default;
ok(typeof plugin?.setup === "function" && typeof plugin?.server === "function" && plugin?.id === "hop", "a V2 definition with id 'hop' and BOTH setup() and server()");
const HANDLERS = {};
const names = [];
await plugin.setup({
  location: { directory: mkdtempSync(join(tmpdir(), "check-opencode-hop-proj-")) },
  tool: {
    transform: async (fn) =>
      fn({
        add: (t) => {
          names.push(t.name);
          HANDLERS[t.name] = t.execute;
          ok(typeof t.description === "string" && t.description.length > 40, `${t.name}: has a when-to-use description`);
          const verb = t.input?.properties?.verb?.description;
          if (verb) ok(/\bASK\b/.test(verb) && !/\bSTATUS\b/.test(verb), `${t.name}: offers the verbs it can write, and STATUS is none of them`);
        },
      }),
  },
});
ok(JSON.stringify(names) === JSON.stringify(["hop_message", "hop_header", "hop_build", "hop_due", "hop_watch"]), `setup registers exactly hop_message, hop_header, hop_build, hop_due, hop_watch (got ${names.join(", ")})`);

// --- B. the derived slug ----------------------------------------------------------------------
const SLUG = /^(keeper|validator|pr-validator|[a-z]+-[a-z]+-[a-z]+)$/;
for (const raw of ["eager-orchid-ses_DE66902b9fA1", "ses_0abc", "Weird__Name--x"]) {
  ok(SLUG.test(mod.toSlug(raw)), `toSlug('${raw}') is a HOP slug (${mod.toSlug(raw)})`);
}

// --- C. the handlers, against a local GitHub ---------------------------------------------------
const REAL_ENV = { ...process.env };
for (const k of Object.keys(process.env)) if (k.startsWith("COORD_") || k === "CLAUDE_CODE_SESSION_ID" || k === "PI_SESSION_ID") delete process.env[k];
process.env.GH_STATE_DIR = mkdtempSync(join(tmpdir(), "check-opencode-hop-state-"));
process.env.XDG_CACHE_HOME = mkdtempSync(join(tmpdir(), "check-opencode-hop-cache-"));
const iso = new Date().toISOString();
const writes = [];
const server = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    res.setHeader("content-type", "application/json");
    if (req.method !== "GET") writes.push(`${req.method} ${req.url}`);
    if (/\/\.github\/contents\/labels\/taxonomy\.json$/.test(req.url)) {
      const labels = ["requires:kvm", "requires:amd64"].map((name) => ({ name }));
      return res.end(JSON.stringify({ content: Buffer.from(JSON.stringify({ labels })).toString("base64") }));
    }
    // A thread is read over REST: the issue and its comments, as REST gives them.
    if (req.method === "GET" && /^\/repos\/o\/r\/issues\/7(\?|$)/.test(req.url)) {
      return res.end(JSON.stringify({ number: 7, title: "t", body: "## Problem statement\nx\n", state: "open", created_at: iso, updated_at: iso, user: { login: "tester" }, labels: [] }));
    }
    if (req.method === "GET" && /^\/repos\/o\/r\/issues\/7\/comments/.test(req.url)) return res.end("[]");
    if (req.method === "GET" && req.url.startsWith("/search/issues?")) return res.end(JSON.stringify({ total_count: 0, incomplete_results: false, items: [] }));
    res.statusCode = 404;
    res.end(JSON.stringify({ message: `unexpected ${req.method} ${req.url}` }));
  });
});
server.keepAliveTimeout = 0; // never closes an idle connection: a write sent at that moment would be lost
await new Promise((r) => server.listen(0, "127.0.0.1", r));
process.env.GITHUB_API_URL = `http://127.0.0.1:${server.address().port}`;
{
  // Node announces in this header when it will close an idle connection.
  const closesAfter = (await fetch(`${process.env.GITHUB_API_URL}/user`, { headers: { authorization: "token test" } })).headers.get("keep-alive");
  ok(closesAfter === null, `the test server announces no end of an idle connection [${closesAfter}]`);
}
process.env.GITHUB_TOKEN = "test-token";
const ctx = { sessionID: "ses_opencode_gate" };
const id = { agent: "gate-slug-bee", model: "Provider Model", confidence: "documentation reviewed" };
try {
  const header = await HANDLERS.hop_header({ ...id }, ctx);
  ok(
    header.content.startsWith("From: gate-slug-bee\n\nHarness: OpenCode\nSession: ses_opencode_gate"),
    `hop_header returns From: and the footer of the live OpenCode session [${header.content.replace(/\n/g, " | ")}]`,
  );
  const bodyFile = join(mkdtempSync(join(tmpdir(), "opencode-hop-")), "pr.md");
  writeFileSync(bodyFile, "## Issue\nCloses o/r#7.\n");
  const pr = await HANDLERS.hop_build({ verb: "PR", bodyFile, ...id }, ctx);
  ok(
    pr.content.startsWith("## PR\n\nFrom: gate-slug-bee\n\n## Issue\n") && pr.content.trimEnd().endsWith("Assisted-by: OpenCode Provider Model"),
    `hop_build writes a PR description with its trailer block [${pr.content.replace(/\n/g, " | ")}]`,
  );
  const claim = await HANDLERS.hop_message({ verb: "CLAIM", item: "o/r#7", dryRun: true, ...id }, ctx);
  ok(/no PLAN on the issue/.test(claim.content), `hop_message refuses a CLAIM without a PLAN (HOP.md rule 4) [${claim.content}]`);
  const ask = await HANDLERS.hop_message({ verb: "ASK", item: "o/r#7", to: ["peer-bee-worker"], body: "where does it stand?", dryRun: true, ...id }, ctx);
  ok(ask.content.startsWith("## ASK\n\nFrom: gate-slug-bee\nTo: peer-bee-worker\n\nwhere does it stand?\n\nHarness: OpenCode\nSession: ses_opencode_gate"), `hop_message builds a HOP ASK [${ask.content.split("\n").slice(0, 7).join(" | ")}]`);
  const help = await HANDLERS.hop_message({ verb: "HELP", item: "o/r#7", wants: "RCA", needs: ["requires:kvm", "requires:amd64"], body: "Find the cause.", dryRun: true, ...id }, ctx);
  ok(/^## HELP\n\nFrom: gate-slug-bee\n\nWants: RCA\nNeeds: requires:kvm, requires:amd64\n\nFind the cause\.\n/.test(help.content), `hop_message builds a HELP with its call block [${help.content.split("\n").slice(0, 9).join(" | ")}]`);
  const due = await HANDLERS.hop_due({ agent: "gate-slug-bee" }, ctx);
  ok(/OK {2}nothing is due/.test(due.content), `hop_due runs the derivation [${due.content}]`);
  ok(writes.length === 0, `nothing was written to GitHub (dry runs and reads only) [${writes.join(", ")}]`);
} finally {
  server.close();
}

// --- D. LIVE: the real opencode binary, the shared lib, real GitHub ---------------------------
if (process.env.LIVE_OPENCODE !== "1") {
  console.log("  SKIP  live opencode layer (set LIVE_OPENCODE=1 to run the real binary end to end)");
} else if (spawnSync("sh", ["-c", "command -v opencode"]).status !== 0) {
  ok(false, "LIVE_OPENCODE=1 but no `opencode` binary on PATH");
} else if (!hasGithubCredential(REAL_ENV)) {
  console.log("  SKIP  live opencode layer: no GitHub credential (GITHUB_TOKEN, GH_TOKEN or a logged-in gh)");
} else {
  const proj = mkdtempSync(join(tmpdir(), "check-opencode-hop-live-"));
  try {
    mkdirSync(join(proj, ".opencode/plugins"), { recursive: true });
    for (const f of ["hop.ts", "agent-progress.ts"]) cpSync(join(root, ".opencode/plugins", f), join(proj, ".opencode/plugins", f));
    cpSync(join(root, "scripts/gh"), join(proj, "scripts/gh"), { recursive: true });
    ok(!existsSync(join(proj, "marketplace")), "real opencode: the throwaway project has NO marketplace checkout");
    writeFileSync(join(proj, ".opencode/coord.conf"), "agent=hop-live\nmodel=DeepSeek V4.1 Flash\nconfidence=documentation reviewed\n");
    spawnSync("git", ["init", "-q"], { cwd: proj });
    const model = process.env.COORD_LIVE_MODEL ?? "ollama-cloud/deepseek-v4-pro";
    const opencode = (prompt) =>
      new Promise((done) => {
        // opencode takes its project directory from PWD, not from the process cwd.
        const child = spawn("opencode", ["run", "--standalone", "--auto", "--model", model, prompt], { cwd: proj, env: { ...REAL_ENV, PWD: proj } });
        let text = "";
        child.stdout.on("data", (d) => (text += d));
        child.stderr.on("data", (d) => (text += d));
        const t = setTimeout(() => child.kill("SIGKILL"), 240000);
        child.on("exit", () => {
          clearTimeout(t);
          done(text);
        });
      });
    let text = "";
    for (let attempt = 1; attempt <= 3 && !/tools\.hop_message\(/.test(text); attempt++) {
      text += await opencode(`Call the hop_message tool with verb "ASK", item "${LIVE_MERGED_PR}", to ["keeper"], body "live dry run", dryRun true (it posts nothing), and report the exact text it returns.`);
    }
    ok(!/failed to load plugin|must default export|Cannot find module|ERR_MODULE_NOT_FOUND/i.test(text), "real opencode: the binding and its shared lib loaded (no load error)");
    ok(!/\breload\b/i.test(text), "real opencode: no server reload during hop_message");
    const v1 = judgeLiveCall(text, /tools\.hop_message\(/, /## ASK[\s\S]*From: hop-live[\s\S]*Harness: OpenCode[\s\S]*Session: ses_[A-Za-z0-9]+/);
    if (v1 === "PASS") ok(true, "real opencode: hop_message (dry run) built the ASK with the LIVE session id");
    else if (v1 === "FAIL") ok(false, "real opencode: hop_message was called but did not return the ASK with the live session");
    else console.log(`  SKIP  real opencode: the model (${model}) did not invoke hop_message — layer C proves the handler`);
    let wtext = "";
    for (let attempt = 1; attempt <= 3 && !/tools\.hop_watch\(/.test(wtext); attempt++) {
      wtext += await opencode(`Call the hop_watch tool with items ["${LIVE_MERGED_PR}"], events "merged", timeout 60, and report the exact line it returns.`);
    }
    ok(!/\breload\b/i.test(wtext), "real opencode: no server reload during hop_watch");
    const v2 = judgeLiveCall(wtext, /tools\.hop_watch\(/, LIVE_MERGED_LINE);
    if (v2 === "PASS") ok(true, "real opencode: hop_watch read REAL GitHub and returned the MERGED wake line");
    else if (v2 === "FAIL") ok(false, `real opencode: hop_watch was called on ${LIVE_MERGED_PR} but returned no MERGED wake line`);
    else console.log(`  SKIP  real opencode: the model (${model}) did not invoke hop_watch — layer C proves the handler`);
  } finally {
    rmSync(proj, { recursive: true, force: true });
  }
}

if (failures) {
  console.error(`check-opencode-hop: ${failures} FAILURE(S)`);
  process.exit(1);
}
console.log("check-opencode-hop: OK");
