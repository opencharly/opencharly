#!/usr/bin/env node
// check-pi-watch.mjs — regression gate for the pi wake binding
// (`.pi/extensions/watch.ts`) and its armed-items file (`.pi/watch.items`), mirroring
// check-pi-gates.mjs and check-pr-watch.mjs: static assertions over the SHIPPED code
// (comments stripped), each proven to FAIL by a mutation.
//
// Why it exists (T3/C5/C11). The pi extension is the ONLY thing that turns a
// harness-neutral watcher event into a pi user turn — pi has no background-completion
// notification, so without it every wait is hand-polled or dropped. The properties this
// gate pins, each a real defect class:
//
//   1. IT DELEGATES — it must spawn the harness-neutral tools
//      (`scripts/gh/cli.ts watch`, the ONE watcher, and `scripts/check-bed-watch.sh`) and contain NO
//      hand-rolled poll loop (`setInterval` / `while(true)` / `for(;;)` / `pollOnce`). A
//      re-implementation is the C4 duplication this check forbids.
//   2. IT WAKES — delivery is `pi.sendUserMessage(..., {deliverAs:"followUp"})`, and the
//      GitHub watcher is AUTO-ARMED from `.pi/watch.items` at `session_start` — except in
//      `print`/`json`, where a one-shot cannot be woken and the guard must not arm.
//   3. IT RE-ARMS — the one-shot watcher is re-armed on its exit (the re-arm invariant);
//      a rate limit (exit 7) or a usage error (exit 5) is terminal, never blind-retried.
//   4. IT CLEANS UP — `session_shutdown` kills every child.
//   5. SHIPPED INERT — `.pi/watch.items` is comment-only, and the extension is listed in
//      `.pi/settings.json` (an unwired extension is the defect this catches).
//   6. LIVE (`LIVE_PI=1`) — the REAL `pi` runtime loads the extension with its shared-lib
//      import, against REAL GitHub: it watches a real PR that merged long ago (a state that
//      never changes, read-only), and the `MERGED` state event must retire the item — ONE
//      watcher start and ONE wake in the 20 s window. A binding that re-armed a state-event
//      item would start the watcher every few seconds (the hot-loop opencharly#1163 fixed).
//      The starts are counted by one line added after the shebang of the scratch copy of
//      `cli.ts`; GitHub is never stood in for (C9, opencharly/opencharly#1170). With
//      `LIVE_PI` unset, or with no GitHub credential, the layer SKIPS visibly; with
//      `LIVE_PI=1` and no `pi` on PATH it FAILS — a live run that was asked for did not
//      happen.
//
// Usage: node scripts/check-pi-watch.mjs [--root <dir>] [--self-test]
// exit 0 clean · 1 finding

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseTypeScript } from "./lib/ts-syntax.mjs";
import { LIVE_MERGED_PR, hasGithubCredential } from "./lib/live-github.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const rootIdx = argv.indexOf("--root");
const root = rootIdx === -1 ? resolve(here, "..") : resolve(argv[rootIdx + 1]);

const REL_EXT = ".pi/extensions/watch.ts";
const REL_ITEMS = ".pi/watch.items";
const REL_SETTINGS = ".pi/settings.json";

/** Strip line/block comments so the assertions read CODE, not commentary. */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

let failures = 0;
const fail = (m) => {
  failures += 1;
  console.error(`  FAIL  ${m}`);
};
const ok = (m) => console.log(`  PASS  ${m}`);

function check() {
  const extPath = join(root, REL_EXT);
  if (!existsSync(extPath)) {
    fail(`${REL_EXT} exists`);
    return;
  }
  const raw = readFileSync(extPath, "utf8");
  const code = stripComments(raw);

  // 0. PARSE. A regex gate cannot see an unparseable extension (C1).
  const parseErr = parseTypeScript(raw);
  if (parseErr) fail(`${REL_EXT} parses as TypeScript (${parseErr})`);

  // 1. delegates to the neutral tooling; contains no poll loop of its own.
  if (!/scripts\/gh\/cli\.ts/.test(code)) fail(`spawns the ONE watcher CLI scripts/gh/cli.ts`);
  if (!/--no-arm-wake/.test(code)) fail(`re-arms with --no-arm-wake, so a verdict reported at arm does not wake it again`);
  if (!/check-bed-watch\.sh/.test(code)) fail(`spawns the neutral scripts/check-bed-watch.sh`);
  for (const banned of ["setInterval", "while (true)", "while(true)", "for (;;)", "pollOnce"]) {
    if (code.includes(banned)) fail(`contains no hand-rolled poll loop (found '${banned}')`);
  }

  // 2. it wakes: sendUserMessage + auto-arm at session_start.
  if (!/sendUserMessage/.test(code)) fail(`delivers events via pi.sendUserMessage`);
  if (!/deliverAs\s*:\s*["'`]followUp["'`]/.test(code)) fail(`uses deliverAs "followUp" for a busy session`);
  if (!/pi\.on\(\s*["'`]session_start["'`]/.test(code)) fail(`arms the watcher at session_start`);
  if (!/armGh\(/.test(code)) fail(`arms the GitHub watcher (armGh)`);

  // 2a. HEADLESS GUARD. A one-shot print/json run cannot be woken, and a watcher failure delivered
  //     as a user turn makes a worker do unrequested work (S5, opencharly/opencharly#1546). Both
  //     the auto-arm and the watch_arm tool must refuse in those modes.
  if (!/ctx\.mode === "print" \|\| ctx\.mode === "json"/.test(code))
    fail(`guards the auto-arm and watch_arm against a one-shot print/json session (headless guard)`);
  if (!/cannot be woken/.test(code))
    fail(`names the one-shot session's inability to be woken instead of arming a watcher`);

  // 3. it re-arms on exit; a rate limit / usage error is terminal.
  if (!/proc\.on\(\s*["'`]exit["'`]/.test(code)) fail(`re-arms on the watcher's exit`);
  if (!/rearmTimer/.test(code)) fail(`schedules the re-arm (rearmTimer)`);
  // 3a. a silent re-arm still SHOWS what needs the session: the watcher's NEEDS-YOU stderr line
  //     is delivered as a turn when it changes, because under --no-arm-wake it never wakes.
  if (!/startsWith\(\s*["'`]NEEDS-YOU["'`]\s*\)[\s\S]{0,120}deliver\(pi/.test(code))
    fail(`delivers the watcher's NEEDS-YOU line (what a --no-arm-wake re-arm will not wake on)`);

  // 3b. ARM GENERATION (the defect of #408). A superseded arm's exit must never be counted as a
  //     failure and must never re-arm: an ALREADY-STOPPED child's exit used to clear the live
  //     arm's slot, re-arm a DUPLICATE, and the duplicate's `watch_lock --takeover` TERMed the
  //     live watcher (silent exit 143 — no stdout, no stderr) → three “fast failures” →
  //     `WATCHER FATAL … last stderr: (none)`, the re-arm loop stopped, and a stray watcher kept
  //     holding the lock. Also: a lock loss (exit 6) is a PEER, not a failure, and never a FATAL.
  if (!/gen\s*!==\s*gh\.gen/.test(code))
    fail(`ignores a SUPERSEDED arm's exit (the arm-generation guard)`);
  if (!/if\s*\(gh\.proc === proc\)\s*gh\.proc = null;/.test(code))
    fail(`clears the tracked slot only for its OWN child (a stale arm must not clear it)`);
  if (!/gh\.gen\+\+;/.test(code))
    fail(`supersedes the running arm BEFORE a restart kills it (armGh may return without arming)`);
  if (!/code === 6/.test(code)) fail(`treats a lock loss (exit 6) as a peer holder, not as a failure`);

  // 3c. STATE EVENTS RETIRE THEIR ITEM (the state-event hot-loop). A state event fires from the arm
  //     baseline, so re-arming an item still in that state re-fires it at once — every ~2s, a
  //     user turn and an API request each time. The set of state events is the ENGINE's own
  //     `STATE_EVENTS`: a list kept here misses every state event the engine gains after it.
  if (!/import\s*\{[^}]*\bSTATE_EVENTS\b[^}]*\}\s*from\s*["'`]\.\.\/\.\.\/scripts\/gh\/lib\/watch\.ts["'`]/.test(code))
    fail(`imports STATE_EVENTS from the shared engine (scripts/gh/lib/watch.ts)`);
  if (!/STATE_EVENTS\.has\(/.test(code)) fail(`retires an item on ANY engine state event (STATE_EVENTS.has)`);
  if (/\bev\s*[!=]==?\s*["'`][A-Z]+["'`]|["'`][A-Z]+["'`]\s*[!=]==?\s*ev\b/.test(code))
    fail(`names no watcher event by hand — every comparison of \`ev\` with a literal event is a second list (a hand-kept list is how a state event hot-looped)`);
  if (!/code\s*===\s*7/.test(code) || !/code\s*===\s*5/.test(code))
    fail(`treats a rate limit (7) / usage error (5) as terminal — never blind-retried`);

  // 3c'. THE EVENT SET IS THE ENGINE'S DEFAULT — EVERY EVENT (C4). A `--events` list kept here
  //      is the second copy that never learned `merge`, `checks` or `landing`, so a BEHIND PR
  //      woke no pi session (the stall of opencharly/opencharly#1398, opencharly/marketplace#624).
  //      And this session's own comments must never wake it: the child is told its session.
  if (/["'`]--events["'`]/.test(code)) fail(`passes no --events of its own (the engine's default — every event — applies)`);
  if (!/["'`]--session["'`]/.test(code) || !/getSessionId/.test(code))
    fail(`passes --session with the pi session id, so its own comments never wake it`);

  // 3d. THE STATUS LINE MAY NOT CONTRADICT ITS OWN FIELD (opencharly/opencharly#1310). MEASURED:
  //     `retired: - (a state event fired — not re-armed; restart to re-watch)` — the explanation of
  //     a NON-EMPTY retired set, concatenated unconditionally onto the EMPTY one, three lines above
  //     `armed: yes`. Read as a pair it says "the arm is gone": a live, healthy arm was declared dead
  //     to its reader and killed and re-armed on the strength of it.
  //
  //     ONE assertion, because ONE shape is the defect: the empty case must be NAMED. That also
  //     catches the old unconditional concatenation, which printed no such wording. An assertion
  //     matching the concatenation by regex was tried first and DELETED: the real shape closes the
  //     interpolation with `}` and the pattern expected `)`, so it could never match — a dead
  //     assertion in a file this change edits (CONC(a)), and one the mutation did not turn RED.
  if (!/nothing retired/.test(code))
    fail(`names the EMPTY retired set instead of leaving an unexplained '-'`);

  // 4. it cleans up.
  if (!/pi\.on\(\s*["'`]session_shutdown["'`]/.test(code)) fail(`kills its children in session_shutdown`);
  if (!/\.kill\(/.test(code)) fail(`kills the child processes`);

  // 5. the tool surface.
  if (!/name:\s*["'`]watch_arm["'`]/.test(code)) fail(`registers the watch_arm tool`);
  // THE ITEM GRAMMAR IS THE ENGINE'S (C4, opencharly/opencharly#1308). This assertion used to
  // REQUIRE the binding to carry its own `isGithubItem` — i.e. the gate pinned the duplicate.
  // MEASURED: that copy dropped `opencharly/opencharly/pull/1301#issuecomment-42` (the shape
  // `gh pr comment` PRINTS), a scheme-less `github.com/...` and a trailing-slash URL that the
  // engine accepts, while passing `#0` that the engine refuses. So the binding must IMPORT the
  // engine reader and own no acceptance set of its own.
  if (!/import\s*\{[^}]*\bparseItemsFile\b[^}]*\}\s*from\s*["'`]\.\.\/\.\.\/scripts\/gh\/lib\/watch\.ts["'`]/.test(code))
    fail(`imports the engine's item reader (parseItemsFile from scripts/gh/lib/watch.ts)`);
  // THE WATCH SET IS DERIVED. With a work slug the binding hands the engine `--owned`; it keeps
  // no list of what the session owns, because a remembered list is the one that goes stale.
  if (!/slug \? \["--owned", "--agent", slug\] : \[\]/.test(code)) fail(`arms over the derived owned set (watch --owned --agent <slug>) when the work slug is known`);
  if (!/if \(active\.length === 0 && !slug\) return;/.test(code)) fail(`arms on the owned set alone: no listed item is needed when the slug is known`);
  for (const bad of ["isGithubItem", "function parseItems"])
    if (new RegExp(`\\b${bad.replace(/ /g, "\\s+")}\\b`).test(code))
      fail(`owns no item grammar of its own (found '${bad}' — the engine's parseItemsFile/parseItem is the ONE home)`);

  // 6. shipped inert + wired.
  if (!existsSync(join(root, REL_ITEMS))) {
    fail(`${REL_ITEMS} exists`);
  } else {
    const active = readFileSync(join(root, REL_ITEMS), "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("#"));
    if (active.length > 0)
      fail(`${REL_ITEMS} ships INERT (comment-only) — found an armed item: ${active[0]}`);
  }
  if (!existsSync(join(root, REL_SETTINGS))) {
    fail(`${REL_SETTINGS} exists`);
  } else {
    const s = JSON.parse(readFileSync(join(root, REL_SETTINGS), "utf8"));
    const list = Array.isArray(s.extensions) ? s.extensions : [];
    if (!list.some((e) => String(e).includes("watch.ts")))
      fail(`${REL_SETTINGS} lists ./extensions/watch.ts (an unwired extension never loads)`);
  }

  if (failures === 0) ok(`${REL_EXT}: delegates, wakes, re-arms, cleans up, ships inert + wired`);
}

// ── --self-test: prove each assertion goes RED on a mutation ──────────────────
if (argv.includes("--self-test")) {
  const srcFiles = [REL_EXT, REL_ITEMS, REL_SETTINGS];
  const missing = srcFiles.filter((p) => !existsSync(join(root, p)));
  if (missing.length > 0) {
    console.error(`check-pi-watch --self-test: missing ${missing.join(", ")}`);
    process.exit(1);
  }
  const original = new Map(srcFiles.map((p) => [p, readFileSync(join(root, p), "utf8")]));
  const tmp = mkdtempSync(join(tmpdir(), "check-pi-watch-"));
  const stage = () => {
    for (const p of srcFiles) {
      const dst = join(tmp, p);
      mkdirSync(dirname(dst), { recursive: true });
      writeFileSync(dst, original.get(p), "utf8");
    }
  };
  const runGate = () =>
    spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--root", tmp], {
      encoding: "utf8",
    }).status;

  stage();
  if (runGate() !== 0) {
    console.error("  FAIL  the unmutated staged copy is not green");
    rmSync(tmp, { recursive: true, force: true });
    process.exit(1);
  }
  console.log("  PASS  the unmutated staged copy is GREEN");

  const ext = original.get(REL_EXT);
  const mutations = [
    ["unparseable", REL_EXT, () => ext + "\nconst broken = ;\n", "parses as TypeScript"],
    ["no shared watcher", REL_EXT, () => ext.replace(/scripts\/gh\/cli\.ts/g, "scripts/gh/DISABLED.ts"), "scripts/gh/cli.ts"],
    ["re-arm re-wakes", REL_EXT, () => ext.replace(/--no-arm-wake/g, "--arm-again"), "--no-arm-wake"],
    ["no bed watcher", REL_EXT, () => ext.replace(/check-bed-watch\.sh/g, "check-bed-DISABLED.sh"), "check-bed-watch.sh"],
    ["no delivery", REL_EXT, () => ext.replace(/sendUserMessage/g, "__no_send__"), "sendUserMessage"],
    ["NEEDS-YOU swallowed", REL_EXT, () => ext.replace('text.startsWith("NEEDS-YOU")', 'text.startsWith("__NEVER__")'), "NEEDS-YOU line"],
    ["poll loop", REL_EXT, () => ext + "\nsetInterval(() => {}, 1);\n", "poll loop"],
    ["no session_start", REL_EXT, () => ext.replace(/pi\.on\(\s*"session_start"/g, 'pi.on("session_start_DISABLED"'), "session_start"],
    ["no headless guard", REL_EXT, () => ext.replace(/ctx\.mode === "print" \|\| ctx\.mode === "json"/g, "false"), "headless guard"],
    ["no shutdown kill", REL_EXT, () => ext.replace(/pi\.on\(\s*"session_shutdown"/g, 'pi.on("session_shutdown_DISABLED"'), "session_shutdown"],
    ["blind retry", REL_EXT, () => ext.replace(/code === 7/g, "false === 7"), "rate limit"],
    ["no tool", REL_EXT, () => ext.replace(/name:\s*"watch_arm"/g, 'name: "watch_arm_DISABLED"'), "watch_arm"],
    ["no arm-generation guard", REL_EXT, () => ext.replace(/if \(gen !== gh\.gen\) return;/g, "if (false) return;"), "SUPERSEDED arm"],
    ["stale arm clears the live slot", REL_EXT, () => ext.replace(/if \(gh\.proc === proc\) gh\.proc = null;/, "gh.proc = null;"), "only for its OWN child"],
    ["no restart supersede", REL_EXT, () => ext.replace(/gh\.gen\+\+;/, ""), "supersedes the running arm"],
    ["state events kept by hand", REL_EXT, () => ext.replace(/STATE_EVENTS\.has\(ev\.toLowerCase\(\)\)/, 'ev === "STALL"'), "STATE_EVENTS.has"],
    ["a terminal event named by hand", REL_EXT, () => ext.replace(/if \(STATE_EVENTS\.has\(ev\.toLowerCase\(\)\)\) gh\.retired\.add\(item\);/, 'if (STATE_EVENTS.has(ev.toLowerCase()) && ev !== "MERGED") gh.retired.add(item);'), "names no watcher event by hand"],
    ["a private event list", REL_EXT, () => ext.replace(/"--stallmin",/, '"--events", "verdict,merged", "--stallmin",'), "passes no --events"],
    ["own comments wake it", REL_EXT, () => ext.replace(/\.\.\.\(sessionId\(\) \? \["--session", sessionId\(\)\] : \[\]\),/, ""), "passes --session"],
    ["no engine import", REL_EXT, () => ext.replace(/import \{[^}]*\bSTATE_EVENTS\b[^}]*\} from "\.\.\/\.\.\/scripts\/gh\/lib\/watch\.ts";\n/, ""), "imports STATE_EVENTS"],
    // THE ITEM GRAMMAR (opencharly/opencharly#1308): a private copy in the binding is the
    // duplication the gate now forbids — the mutation puts back the exact shape that shipped
    // (a local `isGithubItem` filter over the items lines).
    [
      "an empty retired set explained as if the arm were gone",
      REL_EXT,
      () =>
        ext.replace(
          '          : `  retired: - (nothing retired)`;',
          '          : `  retired: - (a state event fired — not re-armed; restart to re-watch)`;',
        ),
      "does not explain an EMPTY retired set",
    ],
    [
      "a private item grammar",
      REL_EXT,
      () =>
        ext.replace(
          "export function watcherEvent(",
          'export function isGithubItem(raw: string): boolean {\n  return /^[^/\\s#]+\\/[^/\\s#]+#[0-9]+$/.test(raw);\n}\n\nexport function watcherEvent(',
        ),
      "owns no item grammar",
    ],
    [
      "the engine reader is not imported",
      REL_EXT,
      () => ext.replace(/import \{ STATE_EVENTS, parseItemsFile \} from/, "import { STATE_EVENTS } from"),
      "imports the engine's item reader",
    ],
    ["the owned set is not watched", REL_EXT, () => ext.replace('...(slug ? ["--owned", "--agent", slug] : []),', ""), "arms over the derived owned set"],
    ["no arm without a listed item", REL_EXT, () => ext.replace("if (active.length === 0 && !slug) return;", "if (active.length === 0) return;"), "arms on the owned set alone"],
    ["lock loss is a failure", REL_EXT, () => ext.replace(/if \(code === 6\) \{/, "if (false) {"), "lock loss (exit 6)"],
    ["armed items", REL_ITEMS, () => "\nacme/widget#12\n", "ships INERT"],
    ["unwired", REL_SETTINGS, () => JSON.stringify({ extensions: ["./extensions/charly-gates.ts"] }), "lists ./extensions/watch.ts"],
  ];

  let stFails = 0;
  for (const [name, file, mutate, expect] of mutations) {
    stage();
    writeFileSync(join(tmp, file), mutate(), "utf8");
    if (runGate() === 0) {
      stFails += 1;
      console.error(`  FAIL  mutation '${name}' did NOT go red (expected a '${expect}' finding)`);
    } else {
      console.log(`  PASS  mutation '${name}' is caught`);
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  if (stFails) {
    console.error(`check-pi-watch --self-test: FAIL (${stFails})`);
    process.exit(1);
  }
  console.log("check-pi-watch --self-test: OK (every assertion is live)");
  process.exit(0);
}

check();

// ── 6. LIVE: the real pi runtime, real GitHub, a real merged PR, count the starts ──

async function live() {
  if (process.env.LIVE_PI !== "1") {
    console.log("  SKIP  live pi layer (set LIVE_PI=1 to run the real pi runtime end to end)");
    return;
  }
  if (spawnSync("sh", ["-c", "command -v pi"]).status !== 0) {
    fail("LIVE_PI=1 but no `pi` binary on PATH");
    return;
  }
  if (!hasGithubCredential()) {
    console.log("  SKIP  live pi layer: no GitHub credential (GITHUB_TOKEN, GH_TOKEN or a logged-in gh) for the real GitHub read");
    return;
  }
  const proj = mkdtempSync(join(tmpdir(), "check-pi-watch-live-"));
  try {
    mkdirSync(join(proj, ".pi/extensions"), { recursive: true });
    cpSync(join(root, "scripts/gh"), join(proj, "scripts/gh"), { recursive: true });
    cpSync(join(root, REL_EXT), join(proj, REL_EXT));
    writeFileSync(join(proj, REL_ITEMS), `${LIVE_MERGED_PR}\n`);
    // Count the watcher's starts: one statement right after the shebang (which must stay
    // line 1) of the SCRATCH copy. The CLI itself runs unchanged against real GitHub.
    const cli = join(proj, "scripts/gh/cli.ts");
    const starts = join(proj, "starts.txt");
    const [shebang, ...rest] = readFileSync(cli, "utf8").split("\n");
    writeFileSync(cli, [shebang, `import { appendFileSync as __count } from "node:fs"; __count(${JSON.stringify(starts)}, "start\\n");`, ...rest].join("\n"));
    const child = spawn("pi", ["--mode", "rpc", "--no-session", "--offline", "--no-extensions", "-e", join(proj, REL_EXT)], {
      cwd: proj,
      env: { ...process.env, GH_WATCH_RUNTIME_DIR: proj },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    // Longer than several re-arm delays (2 s each), far shorter than the 300 s poll floor:
    // a binding that re-arms a retired item starts the watcher many times here, a correct one ONCE.
    await new Promise((r) => setTimeout(r, 20000));
    child.kill("SIGTERM");
    await new Promise((r) => child.once("exit", r));
    const startCount = existsSync(starts) ? readFileSync(starts, "utf8").split("\n").filter(Boolean).length : 0;
    const wakes = (out.match(/"event":"send_user_message"/g) || []).length;
    const loadErr = /Cannot find module|ERR_MODULE_NOT_FOUND|Failed to load extension/i.exec(out);
    if (loadErr) fail(`real pi: the extension and its shared-lib import load (found '${loadErr[0]}')`);
    else ok("real pi: the extension and its shared-lib import load");
    if (startCount === 1 && wakes === 1) ok(`real pi: a real MERGED state event (${LIVE_MERGED_PR}) retires its item — 1 watcher start, 1 wake in 20 s`);
    else fail(`real pi: a real MERGED state event (${LIVE_MERGED_PR}) retires its item — expected 1 watcher start and 1 wake in 20 s, got ${startCount} and ${wakes} (a re-arm loop, or no watch at all)`);
  } finally {
    rmSync(proj, { recursive: true, force: true });
  }
}
await live();

if (failures) {
  console.error(`check-pi-watch: ${failures} finding(s)`);
  process.exit(1);
}
console.log("check-pi-watch: OK");
