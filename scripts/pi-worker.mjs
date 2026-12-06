#!/usr/bin/env node
// pi-worker.mjs — the ONE one-shot invocation surface for a pi worker.
//
// A worker is a fresh `pi -p` session started by another harness. This wrapper supplies the four
// things a bare `pi -p` cannot: project trust (`--approve`), the child's own coordination identity,
// the worker/standalone tool profile, and an evidence report the parent can trust. It runs at the
// umbrella root (the worker's project root), never inside a pinned repo.
//
// Usage:
//   node scripts/pi-worker.mjs --slug <slug> --parent <parent-slug> [options] -- "<task>"
//   node scripts/pi-worker.mjs --slug <slug> --parent <parent-slug> --agent <role> --brief <file>
//
// Options:
//   --agent <name>       append .agents/agents/<name>.md (a named role; frontmatter stripped)
//   --worktree <abs>     the absolute worktree the brief names (default: the umbrella root)
//   --model <id>         pi model id/provider:id; also becomes COORD_MODEL
//   --thinking <level>   pi thinking level (off|minimal|low|medium|high|xhigh|max)
//   --standalone         the full session profile (no worker tool exclusions)
//   --brief <file|->     the task, from a file or stdin (otherwise the positional task)
//   --timeout <seconds>  SIGTERM the child at the deadline, SIGKILL 5s later (exit 124)
//   --online             do not pass --offline (the default is offline when the package cache exists)
//   --help               this text
//
// Exit: the child's own code, 1 on a failed/aborted/empty final report, 2 on a usage or preflight
// error, 124 on timeout. Evidence: <run-root>/<slug>/<session-id>/{events.jsonl,report.md,task.md}.
// The final assistant text is the ONLY thing written to stdout.

import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.CHARLY_PI_ROOT ? resolve(process.env.CHARLY_PI_ROOT) : resolve(HERE, "..");
const RUN_ROOT = process.env.CHARLY_PI_RUN_ROOT || "/var/tmp/charly-pi";

const REQUIRED = [
  "AGENTS.md",
  "SOUL.md",
  ".pi/settings.json",
  ".pi/SUBAGENT.md",
  ".pi/extensions/subagent.ts",
  "marketplace/DISPATCHER.md",
  ".claude/hooks/pre-commit-gate.sh",
  ".claude/hooks/pre-push-gate.sh",
];

function usage(message) {
  if (message) console.error(`pi-worker: ${message}`);
  console.error(
    "usage: node scripts/pi-worker.mjs --slug <slug> --parent <parent-slug> " +
      "[--agent <role>] [--worktree <abs>] [--model <id>] [--thinking <level>] [--standalone] " +
      "[--brief <file|->] [--timeout <seconds>] [--online] -- \"<task>\"",
  );
  process.exit(2);
}

function parse(argv) {
  const opts = { standalone: false, online: false, task: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      opts.task.push(...argv.slice(i + 1));
      break;
    }
    if (a === "--standalone") opts.standalone = true;
    else if (a === "--online") opts.online = true;
    else if (a === "--help" || a === "-h") {
      console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("// Usage:")[1].split("// Exit:")[0]);
      process.exit(0);
    } else if (a.startsWith("--")) {
      const key = a.slice(2);
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) usage(`--${key} needs a value`);
      opts[key] = value;
      i++;
    } else opts.task.push(a);
  }
  return opts;
}

function stripFrontmatter(text) {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
}

const opts = parse(process.argv.slice(2));
if (!opts.slug) usage("--slug is required");
if (!/^[a-z0-9][a-z0-9-]*$/.test(opts.slug)) usage(`--slug '${opts.slug}' is not lower-case kebab ([a-z0-9][a-z0-9-]*)`);
if (!opts.parent) usage("--parent is required (the session footer names it)");

const worktree = opts.worktree ? resolve(opts.worktree) : ROOT;
if (opts.worktree && !isAbsolute(opts.worktree)) usage("--worktree must be absolute");
if (!existsSync(worktree)) usage(`--worktree does not exist: ${worktree}`);

const missing = REQUIRED.filter((p) => !existsSync(join(ROOT, p)));
if (missing.length > 0) usage(`missing project surface(s): ${missing.join(", ")}`);
const settings = JSON.parse(readFileSync(join(ROOT, ".pi/settings.json"), "utf8"));
if (!(Array.isArray(settings.extensions) ? settings.extensions : []).some((e) => String(e).includes("subagent.ts")))
  usage(".pi/settings.json does not register ./extensions/subagent.ts (the --charly-* flags would be unknown)");
const packagePin = (Array.isArray(settings.packages) ? settings.packages : [])
  .map((p) => /^git:github\.com\/opencharly\/marketplace@(.+)$/.exec(String(p)))
  .find(Boolean)?.[1];
const packageCache = join(ROOT, ".pi/git/github.com/opencharly/marketplace");
// `--offline` may only be used when the cached corpus IS the tag this tree pins. A stale cache
// (the main clone's cache can lag a moved pin) would silently serve an older skill corpus; letting
// pi reconcile online is slower and correct.
function cacheIsAtPin() {
  if (!packagePin || !existsSync(packageCache)) return false;
  const r = spawnSync("git", ["-C", packageCache, "describe", "--tags", "--abbrev=0", "HEAD"], { encoding: "utf8" });
  return r.status === 0 && r.stdout.trim() === packagePin;
}
if (!opts.online && !cacheIsAtPin())
  console.error("pi-worker: no package cache at the pinned corpus tag — running online for this child");

let task;
if (opts.brief) {
  if (opts.task.length > 0) usage("pass --brief or a positional task, not both");
  task = opts.brief === "-" ? readFileSync(0, "utf8") : readFileSync(resolve(opts.brief), "utf8");
} else {
  task = opts.task.join(" ").trim();
}
if (!task || !task.trim()) usage("a task is required (positional or --brief)");

let roleFile;
if (opts.agent) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(opts.agent)) usage(`--agent '${opts.agent}' is not a role name`);
  const role = join(ROOT, ".agents/agents", `${opts.agent}.md`);
  if (!existsSync(role)) usage(`unknown role '${opts.agent}': ${role} does not exist`);
  roleFile = join(RUN_ROOT, ".roles", `${opts.agent}-${process.pid}.md`);
  mkdirSync(dirname(roleFile), { recursive: true });
  writeFileSync(roleFile, stripFrontmatter(readFileSync(role, "utf8")), "utf8");
}

const sessionId = `pi-${opts.slug}-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
const runDir = join(RUN_ROOT, opts.slug, sessionId);
mkdirSync(runDir, { recursive: true });

const header = [
  `Parent: ${opts.parent}`,
  `Session slug: ${opts.slug}`,
  `Worktree: ${worktree}`,
  `Role: ${opts.agent ?? "generic worker"}`,
  `Profile: ${opts.standalone ? "standalone" : "worker"}`,
  "",
  task.trim(),
  "",
].join("\n");
writeFileSync(join(runDir, "task.md"), header, "utf8");
if (roleFile) writeFileSync(join(runDir, "role.md"), readFileSync(roleFile, "utf8"), "utf8");

const env = { ...process.env };
for (const k of [
  "CLAUDE_CODE_SESSION_ID",
  "DSH_SESSION_ID",
  "COORD_AGENT",
  "COORD_PARENT",
  "COORD_HARNESS",
  "COORD_SESSION",
  "COORD_MODEL",
  "COORD_CONFIDENCE",
  "PI_CODING_AGENT",
  "AI_AGENT",
  "PI_SESSION_ID",
  "PI_SESSION_FILE",
  "PI_PROVIDER",
  "PI_MODEL",
  "PI_REASONING_LEVEL",
]) {
  delete env[k];
}
env.COORD_AGENT = opts.slug;
env.COORD_PARENT = opts.parent;
env.COORD_HARNESS = "pi";
env.COORD_SESSION = sessionId;
if (opts.model) env.COORD_MODEL = opts.model;
env.PI_SKIP_VERSION_CHECK = "1";

const args = ["--approve", "--mode", "json", "-p", "--session-id", sessionId, "--name", `pi-worker-${opts.slug}`];
if (opts.model) args.push("--model", opts.model);
if (opts.thinking) args.push("--thinking", opts.thinking);
if (roleFile) args.push("--append-system-prompt", roleFile);
args.push("--charly-subagent", opts.parent, "--charly-agent", opts.slug);
if (!opts.standalone) args.push("--exclude-tools", "question,watch_arm,charly_worktree_create,charly_worktree_remove");
if (!opts.online && cacheIsAtPin()) args.push("--offline");
args.push("--", header);

console.error(`pi-worker: ${opts.slug} (parent ${opts.parent}) -> ${runDir}`);
const child = spawn("pi", args, { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });

const events = createWriteStream(join(runDir, "events.jsonl"));
const stderrLog = createWriteStream(join(runDir, "stderr.log"));
const stderrTail = [];
let buf = "";
let session = "";
let lastAssistant = null;
let settled = null;

function handleLine(line) {
  events.write(line + "\n");
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return;
  }
  if (event.type === "session") session = String(event.id ?? session);
  if (event.type === "message_end" && event.message?.role === "assistant") lastAssistant = event.message;
  if (event.type === "agent_settled") settled = event;
}

child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).replace(/\r$/, "");
    buf = buf.slice(i + 1);
    if (line.trim()) handleLine(line);
  }
});
child.stderr.setEncoding("utf8");
child.stderr.on("data", (chunk) => {
  stderrLog.write(chunk);
  for (const line of chunk.split("\n")) {
    if (!line.trim()) continue;
    stderrTail.push(line);
    if (stderrTail.length > 40) stderrTail.shift();
  }
});

let timedOut = false;
let killer = null;
const timeout = opts.timeout ? Number(opts.timeout) : 0;
if (timeout > 0) {
  setTimeout(() => {
    timedOut = true;
    child.kill("SIGTERM");
    killer = setTimeout(() => child.kill("SIGKILL"), 5000);
  }, timeout * 1000);
}
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => child.kill("SIGTERM"));

child.on("error", (err) => {
  console.error(`pi-worker: could not start pi: ${err.message}`);
  events.end();
  stderrLog.end();
  process.exit(2);
});

child.on("close", (code, signal) => {
  if (buf.trim()) handleLine(buf.trim());
  if (killer) clearTimeout(killer);
  events.end();
  stderrLog.end();

  const content = lastAssistant?.content;
  const text = Array.isArray(content)
    ? content.filter((c) => c?.type === "text").map((c) => c.text).join("\n")
    : typeof content === "string"
      ? content
      : "";
  const stop = String(lastAssistant?.stopReason ?? "");
  const aborted = Boolean(settled?.aborted) || stop === "aborted";
  const badStop = ["error", "aborted", "length"].includes(stop);

  let exit = 0;
  if (timedOut) exit = 124;
  else if (code !== 0) exit = code ?? 1;
  else if (aborted || badStop) exit = 1;
  else if (!text.trim()) exit = 1;

  writeFileSync(
    join(runDir, "report.md"),
    [
      `# pi worker report`,
      ``,
      `- slug: \`${opts.slug}\``,
      `- parent: \`${opts.parent}\``,
      `- session: \`${session || sessionId}\``,
      `- profile: ${opts.standalone ? "standalone" : "worker"}`,
      `- stopReason: \`${stop || "(none)"}\`${aborted ? " (aborted)" : ""}`,
      `- exit: ${exit}${signal ? ` (signal ${signal})` : ""}`,
      ``,
      text || "(no final assistant text)",
      ``,
    ].join("\n"),
    "utf8",
  );

  if (exit !== 0) {
    console.error(`pi-worker: ${opts.slug} failed (exit ${exit}${signal ? `, signal ${signal}` : ""})`);
    for (const line of stderrTail.slice(-12)) console.error(`  ${line}`);
    if (timedOut) console.error(`pi-worker: timeout after ${timeout}s`);
    if (badStop) console.error(`pi-worker: the final assistant response stopReason was '${stop}'`);
    if (!timedOut && code === 0 && !text.trim()) console.error("pi-worker: the child produced no final report");
    console.error(`pi-worker: evidence ${runDir}`);
  }
  if (text.trim()) process.stdout.write(text.endsWith("\n") ? text : text + "\n");
  process.exit(exit);
});
