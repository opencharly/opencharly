#!/usr/bin/env node
// check-pi-worker.mjs — regression gate for the pi worker wrapper (scripts/pi-worker.mjs).
//
// The wrapper is the ONE way another harness starts a charly pi worker. Its failure modes are
// silent: a child without --approve is not charly; an inherited CLAUDE_CODE_SESSION_ID makes the
// child speak as its parent; a missing --exclude-tools leaves the watcher and keeper prompt in a
// one-shot run; and a JSON run that errored can still exit 0 unless the wrapper reads stopReason.
//
// This gate proves the shipped wrapper, not a copy:
//   1. STATIC — the argv, the env sanitation, the preflight and the stdout discipline are present,
//      each assertion proven by a mutation on a staged copy (--self-test).
//   2. FIRED — a fake `pi` records argv/env and emits a JSONL stream; the wrapper is executed and
//      its stdout, exit code, report.md and events.jsonl are asserted for success, a failed exit,
//      an error stopReason, an empty report and a timeout.
//
// Usage: node scripts/check-pi-worker.mjs [--root <dir>] [--self-test]
// exit 0 clean · 1 finding

import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { useTempRoot } from "./lib/temp-root.mjs";

useTempRoot("check-pi-worker");

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const rootIdx = argv.indexOf("--root");
const root = rootIdx === -1 ? resolve(here, "..") : resolve(argv[rootIdx + 1]);
const REL = "scripts/pi-worker.mjs";

let failures = 0;
const fail = (m) => {
  failures += 1;
  console.error(`  FAIL  ${m}`);
};
const ok = (m) => console.log(`  PASS  ${m}`);
const eq = (got, want, m) =>
  got === want ? ok(m) : fail(`${m} (want ${JSON.stringify(want)} got ${JSON.stringify(got)})`);

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

/** The static properties. Exported so --self-test can prove each one discriminates. */
function staticFindings(src) {
  const code = stripComments(src);
  const out = [];
  const need = (re, msg) => {
    if (!re.test(code)) out.push(msg);
  };
  need(/"--approve"/, "passes --approve (a bare pi -p skips .pi, the gates and the skill corpus)");
  need(/"--mode", "json", "-p"/, "runs the JSON print envelope (--mode json -p)");
  need(/"--session-id"/, "names the child session (--session-id)");
  need(/"--charly-subagent"/, "marks the child as a subagent (--charly-subagent)");
  need(/"--charly-agent"/, "passes the child slug (--charly-agent)");
  need(/"--exclude-tools"/, "applies the worker tool profile (--exclude-tools)");
  for (const t of ["question", "watch_arm", "charly_worktree_create", "charly_worktree_remove"])
    if (!code.includes(t)) out.push(`excludes ${t} in the worker profile`);
  for (const k of ["CLAUDE_CODE_SESSION_ID", "DSH_SESSION_ID", "COORD_AGENT", "COORD_SESSION"])
    if (!code.includes(k)) out.push(`sanitises the inherited environment (${k})`);
  if (!/COORD_HARNESS\s*=\s*"pi"/.test(code)) out.push("sets COORD_HARNESS=pi");
  if (!/\.pi\/SUBAGENT\.md/.test(code)) out.push("preflights .pi/SUBAGENT.md");
  if (!/\.pi\/extensions\/subagent\.ts/.test(code)) out.push("preflights the subagent extension");
  if (!/\.claude\/hooks\/pre-commit-gate\.sh/.test(code)) out.push("preflights the commit gate script");
  if (!/process\.stdout\.write/.test(code)) out.push("writes only the final assistant text to stdout");
  if (!/stopReason/.test(code)) out.push("reads the assistant stopReason (JSON mode does not set a nonzero exit)");
  if (!/--offline/.test(code) || !/\.pi\/git\/github\.com\/opencharly\/marketplace/.test(code))
    out.push("uses --offline when the package cache exists");
  if (!/cacheIsAtPin/.test(code))
    out.push("uses --offline only when the cached corpus is at the tag this tree pins");
  return out;
}

function stageFakePi(dir) {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  const fake = join(bin, "pi");
  writeFileSync(
    fake,
    `#!/usr/bin/env bash
printf '%s\\n' "$@" > "$FAKE_ARGS"
env | sort > "$FAKE_ENV"
if [ -n "$FAKE_SLEEP" ]; then exec sleep "$FAKE_SLEEP"; fi
printf '%s\\n' '{"type":"session","id":"fake-session","cwd":"/tmp"}'
if [ -z "$FAKE_EMPTY" ]; then
  printf '%s\\n' "{\\"type\\":\\"message_end\\",\\"message\\":{\\"role\\":\\"assistant\\",\\"content\\":[{\\"type\\":\\"text\\",\\"text\\":\\"FAKE-REPORT\\"}],\\"stopReason\\":\\"${"${FAKE_STOP:-stop}"}\\"}}"
fi
printf '%s\\n' '{"type":"agent_settled","aborted":false}'
exit "${"${FAKE_EXIT:-0}"}"
`,
    "utf8",
  );
  chmodSync(fake, 0o755);
  return bin;
}

function runWorker(env, args) {
  const r = spawnSync(process.execPath, [join(root, REL), ...args], {
    cwd: root,
    env: { ...process.env, ...env, PATH: `${env.FAKE_BIN}:${process.env.PATH}` },
    encoding: "utf8",
    timeout: 20000,
  });
  return { code: r.status, out: r.stdout ?? "", err: r.stderr ?? "" };
}

function check() {
  const file = join(root, REL);
  if (!existsSync(file)) {
    fail(`${REL} exists`);
    return;
  }
  const raw = readFileSync(file, "utf8");
  const parse = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (parse.status !== 0) fail(`${REL} parses (node --check): ${(parse.stderr || "").trim().split("\n")[0]}`);
  for (const f of staticFindings(raw)) fail(f);

  const tmp = mkdtempSync(join(tmpdir(), "check-pi-worker-"));
  try {
    const fakeBin = stageFakePi(tmp);
    const runRoot = join(tmp, "run");
    const argsFile = join(tmp, "args.txt");
    const envFile = join(tmp, "env.txt");
    const baseEnv = {
      FAKE_BIN: fakeBin,
      FAKE_ARGS: argsFile,
      FAKE_ENV: envFile,
      CHARLY_PI_RUN_ROOT: runRoot,
    };
    const baseArgs = ["--slug", "spike-worker", "--parent", "spike-parent"];
    const common = { ...baseEnv, CLAUDE_CODE_SESSION_ID: "parent-cc", DSH_SESSION_ID: "parent-dsh", COORD_AGENT: "parent-slug" };

    // 1. success
    let r = runWorker(common, [...baseArgs, "--model", "test/model", "--", "do the task"]);
    eq(r.code, 0, "a successful worker exits 0");
    if (!r.out.includes("FAKE-REPORT")) fail(`the final assistant text reaches stdout (got ${JSON.stringify(r.out)})`);
    else ok("the final assistant text reaches stdout");
    const args = readFileSync(argsFile, "utf8").split("\n");
    for (const a of ["--approve", "--mode", "json", "-p", "--session-id", "--charly-subagent", "--charly-agent", "--exclude-tools"])
      if (!args.includes(a)) fail(`the child argv carries ${a}`);
    ok("the child argv carries the envelope flags");
    const excluded = args[args.indexOf("--exclude-tools") + 1] ?? "";
    for (const t of ["question", "watch_arm", "charly_worktree_create", "charly_worktree_remove"])
      if (!excluded.includes(t)) fail(`the worker profile excludes ${t}`);
    ok("the worker profile excludes the interactive/self-worktree tools");
    const envText = readFileSync(envFile, "utf8");
    for (const k of ["CLAUDE_CODE_SESSION_ID", "DSH_SESSION_ID", "PI_SESSION_ID", "COORD_HARNESS=Claude Code"])
      if (new RegExp(`^${k}=`, "m").test(envText)) fail(`the child does not inherit ${k}`);
    for (const k of ["COORD_AGENT=spike-worker", "COORD_PARENT=spike-parent", "COORD_HARNESS=pi", "COORD_MODEL=test/model"])
      if (!envText.includes(k)) fail(`the child env carries ${k}`);
    if (!/^COORD_SESSION=pi-spike-worker-/m.test(envText)) fail("the child env carries its own pi session id");
    else ok("the child env carries its own identity");
    const runDir = join(runRoot, "spike-worker");
    const dirs = existsSync(runDir) ? spawnSync("find", [runDir, "-maxdepth", "1", "-type", "d"], { encoding: "utf8" }).stdout.trim().split("\n") : [];
    const ev = dirs.find((d) => existsSync(join(d, "events.jsonl")));
    if (!ev) fail("the run directory holds events.jsonl");
    else if (!readFileSync(join(ev, "report.md"), "utf8").includes("FAKE-REPORT")) fail("report.md holds the final report");
    else ok("the run directory holds events.jsonl and report.md");

    // 2. standalone profile
    rmSync(argsFile, { force: true });
    r = runWorker(common, [...baseArgs, "--standalone", "--", "do the task"]);
    eq(r.code, 0, "a standalone worker exits 0");
    if (readFileSync(argsFile, "utf8").split("\n").includes("--exclude-tools")) fail("--standalone keeps the full toolset (no --exclude-tools)");
    else ok("--standalone keeps the full toolset");

    // 3. role append
    rmSync(argsFile, { force: true });
    r = runWorker(common, [...baseArgs, "--agent", "root-cause-analyzer", "--", "find the cause"]);
    eq(r.code, 0, "a named-role worker exits 0");
    const roleArgs = readFileSync(argsFile, "utf8").split("\n");
    if (!roleArgs.includes("--append-system-prompt")) fail("a named role is appended (--append-system-prompt)");
    else ok("a named role is appended");

    // 4. failed child exit
    r = runWorker({ ...common, FAKE_EXIT: "7" }, [...baseArgs, "--", "fail"]);
    eq(r.code, 7, "a failed child exit is propagated");

    // 5. error stopReason
    r = runWorker({ ...common, FAKE_STOP: "error" }, [...baseArgs, "--", "error"]);
    eq(r.code, 1, "an error stopReason exits 1 even when JSON mode would exit 0");

    // 6. empty report
    r = runWorker({ ...common, FAKE_EMPTY: "1" }, [...baseArgs, "--", "empty"]);
    eq(r.code, 1, "an empty final report exits 1");

    // 7. timeout
    r = runWorker({ ...common, FAKE_SLEEP: "5" }, [...baseArgs, "--timeout", "1", "--", "slow"]);
    eq(r.code, 124, "a timeout exits 124");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  if (failures === 0) ok(`${REL}: envelope, identity, profiles, evidence and exit mapping hold`);
}

/**
 * FIRED: load the shipped subagent extension with a fake ExtensionAPI and prove the contract is
 * injected exactly when it should be — headless (print) or flagged, never a plain TUI session.
 */
async function fireSubagent() {
  const file = join(root, ".pi/extensions/subagent.ts");
  if (!existsSync(file)) {
    fail(".pi/extensions/subagent.ts exists");
    return;
  }
  const flags = new Map();
  const values = new Map();
  let handler;
  const mod = await import(pathToFileURL(file).href);
  mod.default({
    registerFlag: (name) => flags.set(name, true),
    getFlag: (name) => values.get(name),
    on: (event, fn) => {
      if (event === "before_agent_start") handler = fn;
    },
  });
  if (!flags.has("charly-subagent") || !flags.has("charly-agent"))
    fail("subagent.ts registers --charly-subagent and --charly-agent");
  else ok("subagent.ts registers --charly-subagent and --charly-agent");
  if (!handler) {
    fail("subagent.ts registers a before_agent_start handler");
    return;
  }

  values.set("charly-agent", "spike-worker");
  values.set("charly-subagent", "spike-parent");
  const headless = await handler({ systemPrompt: "BASE" }, { cwd: root, mode: "print" });
  if (!headless?.systemPrompt?.includes("Subagent mode")) fail("print mode injects the subagent contract");
  else if (!headless.systemPrompt.includes("slug `spike-worker`") || !headless.systemPrompt.includes("parent `spike-parent`"))
    fail("the injected contract names this session's slug and parent");
  else ok("print mode injects the contract with this session's identity");

  values.clear();
  const tui = await handler({ systemPrompt: "BASE" }, { cwd: root, mode: "tui" });
  if (tui !== undefined) fail("a plain TUI session without the flag is not a worker (no contract)");
  else ok("a plain TUI session without the flag is not a worker");

  values.set("charly-subagent", "spike-parent");
  const flagged = await handler({ systemPrompt: "BASE" }, { cwd: root, mode: "tui" });
  if (!flagged?.systemPrompt?.includes("Subagent mode")) fail("a flagged TUI session injects the contract");
  else ok("a flagged TUI session injects the contract");

  const empty = mkdtempSync(join(tmpdir(), "check-pi-worker-contract-"));
  try {
    values.set("charly-subagent", "spike-parent");
    const missing = await handler({ systemPrompt: "BASE" }, { cwd: empty, mode: "print" });
    if (!missing?.systemPrompt?.includes("is missing")) fail("a missing SUBAGENT.md is reported visibly");
    else ok("a missing SUBAGENT.md is reported visibly");
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
}

if (argv.includes("--self-test")) {
  const file = join(root, REL);
  if (!existsSync(file)) {
    console.error(`check-pi-worker --self-test: missing ${REL}`);
    process.exit(1);
  }
  const original = readFileSync(file, "utf8");
  const baseline = staticFindings(original);
  if (baseline.length > 0) {
    console.error(`check-pi-worker --self-test: the unmutated wrapper already has findings: ${baseline.join("; ")}`);
    process.exit(1);
  }
  console.log("  PASS  the unmutated wrapper is GREEN");
  const mutations = [
    ["no --approve", (s) => s.replace(/"--approve", /, ""), "--approve"],
    ["no --exclude-tools", (s) => s.replace(/if \(!opts\.standalone\) args\.push\("--exclude-tools"[^\n]*\n/, ""), "--exclude-tools"],
    ["no inherited-id deletion", (s) => s.replace(/"CLAUDE_CODE_SESSION_ID",\n/, ""), "CLAUDE_CODE_SESSION_ID"],
    ["no SUBAGENT preflight", (s) => s.replace(/"\.pi\/SUBAGENT\.md",\n/, ""), ".pi/SUBAGENT.md"],
    ["no cache-pin check", (s) => s.replace(/cacheIsAtPin/g, "__cache_ok__"), "cached corpus"],
    ["no stdout discipline", (s) => s.replace(/process\.stdout\.write/, "console.error"), "stdout"],
    ["no stopReason read", (s) => s.replace(/stopReason/g, "reason"), "stopReason"],
  ];
  let stFails = 0;
  for (const [name, mutate, expect] of mutations) {
    const mutated = mutate(original);
    if (mutated === original) {
      stFails++;
      console.error(`  FAIL  mutation '${name}' changed nothing`);
      continue;
    }
    const findings = staticFindings(mutated);
    if (!findings.some((f) => f.includes(expect))) {
      stFails++;
      console.error(`  FAIL  mutation '${name}' did not produce a finding naming ${expect} (got ${findings.join("; ") || "none"})`);
    } else console.log(`  PASS  mutation '${name}' is caught by its own assertion`);
  }
  if (stFails) process.exit(1);
  console.log("check-pi-worker --self-test: OK (every assertion is live)");
  process.exit(0);
}

await check();
await fireSubagent();
if (failures > 0) {
  console.error(`check-pi-worker: ${failures} finding(s)`);
  process.exit(1);
}
console.log("check-pi-worker: OK");
