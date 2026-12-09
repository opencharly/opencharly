#!/usr/bin/env node
// check-gh-tools.mjs — the gate of the ONE GitHub watcher and coordination toolset
// (`scripts/gh/`, opencharly/opencharly#1140) that every harness uses.
//
// What it proves, each against the SHIPPED code:
//   A. THE CONTRACT, as pure functions of `scripts/gh/lib/`: the item grammar, the event
//      set, the refused poll floor, the verdict classifier (PASS / BLOCK / INCONCLUSIVE /
//      PENDING), what makes a verdict NEW, the wake lines, the verb grammar, the footer
//      and the identity rules.
//   B. THE CLI, end to end, as a real child process against a real local HTTP server that
//      plays GitHub's GraphQL and REST APIs (`GITHUB_API_URL`):
//        * a BLOCK already on the head wakes at arm, and `--no-arm-wake` suppresses it;
//        * a REST RE-RUN — a NEW check run on the same head — fires VERDICT, whether it
//          BLOCKs again or PASSes (the defect of opencharly/marketplace#628);
//        * a run that completes after arm fires; a run that is only in flight does not;
//        * a PR that falls BEHIND or becomes DIRTY wakes MERGE (and at arm); a PASS that does not
//          land wakes LANDING; a sibling check failing wakes CHECKS; another session's comment —
//          on the PR or an issue it closes — wakes COMMENT, this session's own never does;
//        * MERGED at arm, TIMEOUT (4), a sub-floor interval (5), a rate limit (7), a failed
//          initial poll (8), and a second watch of the same items TAKING OVER the first
//          (the first exits 143);
//        * `status`, `footer`, `comment --dry-run`, a real `comment` POST, and `issue`
//          (all three axes + the problem statement, RCA, spike, remedy and citation are
//          mandatory; the form's section headings and the footer are emitted, and the label
//          axes never appear in the body — the optional `requires:` values are posted as
//          labels; an API label rejection surfaces as exit 5);
//        * `stale` prints READ-ONLY fixed/superseded/duplicate candidates and writes nothing;
//          `worklist` classifies a label combination and narrows it by capability, and
//          `profile --from-doctor` maps the doctor's hive facts to labels; `closeout` names
//          what a merge still owes.
//   C. THE OPENCODE BINDING: `coord_footer`, `coord_comment` (dry run and POST) and
//      `coord_watch` run in-process against the same server.
//   D. LIVE (LIVE_OPENCODE=1): the REAL `opencode` binary loads the binding with its shared
//      lib from a throwaway project that has no marketplace checkout, against REAL GitHub:
//      `coord_watch` returns MERGED for a real PR that merged long ago (read-only), and
//      `coord_comment` builds a real coordination comment as a DRY RUN — a gate never posts a
//      real comment, and a dry run is a real call that does not write, not a fake. GitHub is
//      never stood in for (C9, opencharly/opencharly#1170). Skipped visibly when unset or
//      without a GitHub credential.
//
// Usage: node scripts/check-gh-tools.mjs [--root <dir>] [--self-test] [--fail-fast]
// exit 0 clean · 1 finding

import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LIVE_MERGED_LINE, LIVE_MERGED_PR, hasGithubCredential, judgeLiveCall } from "./lib/live-github.mjs";
import { useTempRoot } from "./lib/temp-root.mjs";
import { readProfile } from "./gh/lib/requires.ts";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const rootIdx = argv.indexOf("--root");
const root = rootIdx === -1 ? resolve(here, "..") : resolve(argv[rootIdx + 1]);

// Every temp this gate creates, and every process it spawns, lives under one root removed on
// every exit (scripts/lib/temp-root.mjs).
useTempRoot("check-gh-tools");

// --fail-fast: exit RED at the first failure. The self-test's mutation arms only have to prove
// the gate goes RED, so they stop there instead of running the whole gate.
const failFast = argv.includes("--fail-fast");
let failures = 0;
const fail = (m) => {
  failures += 1;
  console.error(`  FAIL  ${m}`);
  if (failFast) process.exit(1);
};
const ok = (m) => console.log(`  PASS  ${m}`);
const expect = (cond, m) => (cond ? ok(m) : fail(m));
const eq = (got, want, m) =>
  got === want ? ok(m) : fail(`${m} (want ${JSON.stringify(want)} got ${JSON.stringify(got)})`);

// ── --self-test: stage the toolset, mutate one rule at a time, the gate must go RED ─────
if (argv.includes("--self-test")) {
  const files = [
    "scripts/gh/cli.ts",
    "scripts/gh/package.json",
    "scripts/gh/lib/github.ts",
    "scripts/gh/lib/watch.ts",
    "scripts/gh/lib/coord.ts",
    "scripts/gh/lib/lock.ts",
    "scripts/gh/lib/owned.ts",
    "scripts/gh/lib/ledger.ts",
    "scripts/gh/lib/sessions.ts",
    "scripts/gh/lib/requires.ts",
    ".opencode/plugins/coord.ts",
    // coord imports agent-progress's read-only store handle for the derived agent slug;
    // a staged copy without it fails to load, which would make every arm red for the
    // wrong reason.
    ".opencode/plugins/agent-progress.ts",
    ".opencode/package.json",
  ];
  const original = new Map(files.map((p) => [p, readFileSync(join(root, p), "utf8")]));
  const W = "scripts/gh/lib/watch.ts";
  const mutations = [
    ["a footer may name a session the hooks do not know", "scripts/gh/lib/coord.ts", (s) => s.replace("return !args.harness || args.harness === own.harness ? own.session : \"\";", "return \"\";")],
    ["a re-run is invisible (#628)", W, (s) => s.replace("if (cur.checkRunId !== seed.checkRunId) return true;", "")],
    ["the floor is clamped, not refused", W, (s) => s.replace("throw new UsageError(`interval ${n}s is below", "return POLL_FLOOR; throw new UsageError(`interval ${n}s is below")],
    ["INCONCLUSIVE reads as BLOCK", W, (s) => s.replace('return "INCONCLUSIVE";\n  const m', 'return "";\n  const m')],
    ["an in-flight run fires", W, (s) => s.replace('if (cls === "PENDING" || cls === "NONE") return false;', 'if (cls === "NONE") return false;')],
    ["--no-arm-wake ignored", W, (s) => s.replace("opts.armWake !== false &&", "true &&")],
    ["capability matching ignores a requirement", "scripts/gh/lib/requires.ts", (s) => s.replace("const missing = required.filter((r) => r !== REQUIRES_NONE && !have.has(r));", "const missing = [];")],
    ["a named reset is not waited out", "scripts/gh/lib/watch.ts", (s) => s.replace("if (err.resetAt <= 0 || left > MAX_RESET_WAIT_S) return false;", "return false;")],
    ["an --owned watcher's marker does not cover the owned set", "scripts/gh/cli.ts", (s) => s.replace("const whole = ownedMarks(me).some((m) => covered.has(m));", "const whole = false;")],
    ["NEEDS-YOU names a waited-on item's BLOCK", "scripts/gh/cli.ts", (s) => s.replace("events: known && !own ? waitedOn : events, own", "events, own")],
    ["a rate limit is not exit 7", "scripts/gh/cli.ts", (s) => s.replace("      return EXIT.RATE;\n    }\n    if (res.seedError)", "      return EXIT.OK;\n    }\n    if (res.seedError)")],
    ["the deadline waits a whole interval", W, (s) => s.replace("Math.max(0, Math.min(wait * 1000, leftMs))", "wait * 1000")],
    ["ARM printed only at the end", W, (s) => s.replace("opts.onArm?.(reports);", "")],
    ["a held thread reads as someone else's", "scripts/gh/cli.ts", (s) => s.replace(' || w === "holding")) ownKeys.add(o.key);', ')) ownKeys.add(o.key);')],
    ["a silent re-arm hides what already needs the session", "scripts/gh/cli.ts", (s) => s.replace("if (needs.length) {", "if (false) {")],
    ["no takeover", "scripts/gh/lib/lock.ts", (s) => s.replace('process.kill(holder, "SIGTERM");', "void holder;")],
    ["a BEHIND or DIRTY PR never wakes (#624)", W, (s) => s.replace('const AUTHOR_MERGE_STATES = new Set(["behind", "dirty"]);', 'const AUTHOR_MERGE_STATES = new Set<string>([]);')],
    ["the merge state is never read", W, (s) => s.replace("s.mergeState = lower(pr.mergeStateStatus);", 's.mergeState = "";')],
    ["a failing sibling check is never collected", W, (s) => s.replace("if (lower(r?.status) === \"completed\" && c && !PASSING_CONCLUSIONS.has(c)) s.failingChecks.push(`${r?.name}:${c}`);", "void c;")],
    ["the issues a PR closes are not read", W, (s) => s.replace("for (const c of iss?.comments?.nodes ?? []) s.commentLog.push(seenComment(where, c));", "void where;")],
    ["this session's own comments wake it", W, (s) => s.replace("&& !(selfSession && c.session === selfSession)", "")],
    ["an UNKNOWN merge state fires LANDING", W, (s) => s.replace('if (!cur.mergeState || cur.mergeState === "unknown") return "";', "")],
    ["stall re-fires on every re-arm (no transition)", W, (s) => s.replace("!isStalled(seed, seed.observedEpoch, opts.stallMin)", "true")],
    ["a PASS that never lands never wakes (#309)", W, (s) => s.replace("if (opts.nowEpoch - cur.checkCompletedEpoch < opts.landMin * 60) return \"\";", "return \"\";")],
    ["only a verdict wakes at arm", W, (s) => s.replace('(wants("merge") && AUTHOR_MERGE_STATES.has(snap.mergeState)) ||\n    (wants("checks") && snap.failingChecks.length > 0) ||\n    (wants("landing") && !!landingState(snap, opts))', "false")],
    ["the default is a narrow event set again", W, (s) => s.replace('export const DEFAULT_EVENTS = EVENT_NAMES.join(",");', 'export const DEFAULT_EVENTS = "verdict,merged,closed";')],
    ["an issue's close reads as a PR's (#1423)", W, (s) => s.replace('if (isPr) return "closed without merging', 'if (true) return "closed without merging')],
    ["the issue's state reason is never read (#1423)", W, (s) => s.replace("issue(number: $n${i}) { state stateReason updatedAt", "issue(number: $n${i}) { state updatedAt")],
    ["an own item raises STALL", "scripts/gh/lib/watch.ts", (s) => s.replace("    !opts.own &&\n", "").replace('wants("stall") && !opts.own &&', 'wants("stall") &&')],
    ["the arm wake ignores the event selection (#1434)", "scripts/gh/lib/watch.ts", (s) => s.replace("const wants = (e: WatchEventName) => !opts.events || opts.events.has(e);", "const wants = (_e: WatchEventName) => true;")],
    ["the stop control ignores unwatched owned items", "scripts/gh/cli.ts", (s) => s.replace("const missing = whole ? [] : state.owned.filter((o) => !covered.has(o.key));", "const missing: typeof state.owned = [];")],
    ["the stop control ignores unanswered comments", "scripts/gh/cli.ts", (s) => s.replace("if (state.unread.length) {\n    problems.push(", "if (false) {\n    problems.push(")],
    ["the stop control ignores an open close-out", "scripts/gh/cli.ts", (s) => s.replace("if (left.length) problems.push(", "if (false) problems.push(")],
    ["the stop control can loop", "scripts/gh/cli.ts", (s) => s.replace("if (hook.stop_hook_active === true) return EXIT.OK;", "")],
    ["the stop control traps a session when GitHub is down", "scripts/gh/cli.ts", (s) => s.replace("out(`session: GitHub could not be read (${e?.message ?? e}) — the check did not run`);\n    return EXIT.OK;", "throw e;")],
    ["a dead watcher's record still covers", "scripts/gh/lib/lock.ts", (s) => s.replace("if (!alive(Number(m[1]))) {\n      rmSync(join(dir, name), { force: true });\n      continue;\n    }", "")],
    ["a watch records nothing", "scripts/gh/cli.ts", (s) => s.replace("const forget = recordArmed([...marks, ...its.map((i) => i.key)]);", "const forget = () => {};")],
    ["the watch key ignores the session", "scripts/gh/lib/lock.ts", (s) => s.replace("[who.agent, who.session, ...watching,", "[who.agent || who.session, ...watching,")],
    ["a claimed issue with no PR is not owned", "scripts/gh/lib/owned.ts", (s) => s.replace('add(t, "claimed");', "void t;")],
    ["the issues an own PR closes are not owned", "scripts/gh/lib/owned.ts", (s) => s.replace('for (const c of t.closes) if (c.state === "open") add(c, "closes");', "")],
    ["a wait is never owned", "scripts/gh/lib/owned.ts", (s) => s.replace('if (block === "WAITING") add(t, "waiting");', "")],
    ["a handed-over scope stays owned", "scripts/gh/lib/owned.ts", (s) => s.replace("if (RELEASES.has(verb)) return null;", "")],
    ["a cleared wait still counts", "scripts/gh/lib/owned.ts", (s) => s.replace('if (verb === "CLEARED" || verb === "RESOLVED") return "";', "")],
    ["the inbox shows answered comments", "scripts/gh/lib/owned.ts", (s) => s.replace("t.comments.slice(lastMine + 1)", "t.comments")],
    ["the inbox lists a comment addressed to nobody", "scripts/gh/lib/owned.ts", (s) => s.replace("if (!h.to.some((t) => slugs.has(t))) continue;", "")],
    ["a read mark does not handle a comment", "scripts/gh/lib/owned.ts", (s) => s.replace("if (read.has(c.id)) continue;", "")],
    ["a To: line reads only its first slug", "scripts/gh/lib/coord.ts", (s) => s.replace("else out.to.push(...slugs);", "else out.to.push(slugs[0]);")],
    ["the header keeps only the first To:", "scripts/gh/lib/coord.ts", (s) => s.replace("else out.to.push(...slugs);", "else if (out.to.length === 0) out.to.push(...slugs);")],
    ["a body may write its own Other side: line", "scripts/gh/lib/coord.ts", (s) => s.replace("if (OTHER_SIDE.test(body)) {", "if (false) {")],
    ["a body may address a session inline", "scripts/gh/lib/coord.ts", (s) => s.replace("if (INLINE_ADDRESS.test(body)) {", "if (false) {")],
    ["the writer leaves out From:", "scripts/gh/lib/coord.ts", (s) => s.replace("const header = [`From: \\`${id.agent}\\``, ", "const header = [")],
    ["closeout ignores an issue left open", "scripts/gh/lib/owned.ts", (s) => s.replace('if (iss.state === "open") out.push({ key: iss.key, what: "issue-open"', 'if (false) out.push({ key: iss.key, what: "issue-open"')],
    ["closeout owes a RESOLVED on an issue closed before the PR existed", "scripts/gh/lib/owned.ts", (s) => s.replace("if (iss.state !== \"open\" && iss.closedEpoch > 0 && iss.closedEpoch < pr.createdEpoch) continue;", "")],
    ["closeout ignores a missing RESOLVED", "scripts/gh/lib/owned.ts", (s) => s.replace('if (!resolved) out.push(', "if (false) out.push(")],
    ["closeout ignores a remote branch left", "scripts/gh/lib/owned.ts", (s) => s.replace('if (pr.headBranch) out.push(', "if (false) out.push(")],
    ["closeout judges a peer's merged PR", "scripts/gh/lib/owned.ts", (s) => s.replace("if (!pr.isPr || !isMine(footerOf(pr.body), me)) continue;", "if (!pr.isPr) continue;")],
    ["a stale claim reads as a live one", "scripts/gh/lib/owned.ts", (s) => s.replace('else if (quietMin >= TAKEOVER_WINDOW_MIN) cls = "stale-claim";', "")],
    ["a waiting owner does not read as blocked", "scripts/gh/lib/owned.ts", (s) => s.replace('if (ownerVerbs.at(-1) === "WAITING") cls = "blocked";\n        else if', "if")],
    ["the work order is not oldest first", "scripts/gh/lib/owned.ts", (s) => s.replace(".sort((a, b) => a.createdEpoch - b.createdEpoch);", ";")],
    ["a truncated search is reported as complete", "scripts/gh/cli.ts", (s) => s.replace("if (r.truncated) err(", "if (false) err(")],
    ["a verb's requirements are not checked", "scripts/gh/lib/coord.ts", (s) => s.replace("  const out: string[] = [];\n  for (const t of to)", "  const out: string[] = [];\n  if (verb) return out;\n  for (const t of to)")],
    ["a block is posted on one thread only", "scripts/gh/cli.ts", (s) => s.replace("if (other) out(await postComment(other, paired));", "")],
    ["the third label axis is optional", "scripts/gh/cli.ts", (s) => s.replace('export const AXES = ["category", "type", "basis"] as const;', 'export const AXES = ["category", "type"] as const;')],
    ["a watch never names the owned items it omits", "scripts/gh/cli.ts", (s) => s.replace("else for (const m of missing) err(", "else for (const m of [] as typeof missing) err(")],
    ["reconcile closes an entry that left the owned set", "scripts/gh/lib/ledger.ts", (s) => s.replace("return { added, unowned };", 'for (const e of unowned) e.state = "done";\n  return { added, unowned };')],
    ["the ledger follows the working directory", "scripts/gh/lib/ledger.ts", (s) => s.replace("export function ledgerDir(cwd: string = TOOLSET_DIR,", "export function ledgerDir(cwd: string = process.cwd(),")],
    ["reconcile adds an owned item twice", "scripts/gh/lib/ledger.ts", (s) => s.replace("const added = owned.filter((o) => !open.has(o.key))", "const added = owned")],
    ["add collapses two steps on one item", "scripts/gh/lib/ledger.ts", (s) => s.replace("e.item === item && e.text === text", "e.item === item && (!!item || e.text === text)")],
    ["footer shape drifts", "scripts/gh/lib/coord.ts", (s) => s.replace(" · ${id.harness} session", " · session")],
    ["the V2 type pin is lost", ".opencode/package.json", (s) => s.replace('"@opencode-ai/plugin"', '"@opencode-ai/plugin-gone"')],
    ["session end keeps the scratch", "scripts/gh/cli.ts", (s) => s.replace("    rmSync(dir, { recursive: true, force: true });\n    out(`session end: removed", "    out(`session end: removed")],
    ["session scratch never reports", "scripts/gh/cli.ts", (s) => s.replace("if (!dir || bytes <= over) return EXIT.OK;", "return EXIT.OK;")],
    ["session controls ignore CLAUDE_CODE_TMPDIR", "scripts/gh/cli.ts", (s) => s.replace("env.CLAUDE_CODE_TMPDIR || tmpdir()", "tmpdir()")],
    ["session end takes any session id", "scripts/gh/cli.ts", (s) => s.replace("if (!SESSION_ID.test(sessionId) || !existsSync(base)) return null;", "if (!existsSync(base)) return null;")],
    ["an obsolete marker is never reported", "scripts/gh/lib/owned.ts", (s) => s.replace('  ["obsolete", /\\bobsolete\\b|\\bno longer (?:needed|exists|supported|applies|relevant)\\b/i],\n', "")],
    ["stale writes a comment", "scripts/gh/cli.ts", (s) => s.replace('  const duplicates = flags.duplicates === "1" ? duplicatePairs(open.threads) : [];', '  await ghJson("/repos/acme/widget/issues/1/comments", { method: "POST", body: {} });\n  const duplicates = flags.duplicates === "1" ? duplicatePairs(open.threads) : [];')],
  ];
  // Every arm runs the WHOLE gate against its OWN staged copy: each gate run owns its local
  // GitHub (port 0) and its lock directory, so the runs share nothing. The unmutated CONTROL
  // runs FIRST and ALONE: it is a full gate, and the fail-fast mutation arms below spawn one
  // full run each. A parallel batch starves the control under load, so the control owns the
  // machine before the arms start. The mutation arms then run in parallel; --fail-fast stops a
  // caught arm at its first FAIL.
  const tmp = mkdtempSync(join(tmpdir(), "check-gh-tools-st-"));
  const stageCopy = (name, file, text) => {
    const dir = join(tmp, String(name).replace(/[^a-z0-9]+/gi, "-"));
    for (const [p, t] of original) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), p === file ? text : t);
    }
    return dir;
  };
  // Every arm runs with --fail-fast: a mutated arm stops at its first FAIL, and the unmutated
  // arm (which has none) still runs the whole gate — so it also proves --fail-fast never exits
  // RED without a failure, which would make every mutation look caught.
  const runGate = (dir) =>
    new Promise((done) => {
      const args = [fileURLToPath(import.meta.url), "--root", dir, "--fail-fast"];
      const child = spawn(process.execPath, args, { stdio: "ignore" });
      child.on("exit", (code) => done(code));
    });
  const controlCode = await runGate(stageCopy("unmutated", null, null));
  const results = await Promise.all(
    mutations.map(async ([name, file, mutate]) => {
      const mutated = mutate(original.get(file));
      if (mutated === original.get(file)) return { name, applied: false };
      return { name, code: await runGate(stageCopy(name, file, mutated)) };
    }),
  );
  rmSync(tmp, { recursive: true, force: true });
  let stFails = 0;
  if (controlCode === 0) console.log("  PASS  the unmutated staged copy is GREEN");
  else {
    stFails += 1;
    console.error("  FAIL  the unmutated staged copy is not green");
  }
  for (const r of results) {
    if (r.applied === false) {
      stFails += 1;
      console.error(`  FAIL  mutation '${r.name}' did not APPLY (its anchor is gone)`);
    } else if (r.code === 0) {
      stFails += 1;
      console.error(`  FAIL  mutation '${r.name}' did NOT turn the gate red`);
    } else console.log(`  PASS  mutation '${r.name}' is caught`);
  }
  if (stFails) {
    console.error(`check-gh-tools --self-test: FAIL (${stFails})`);
    process.exit(1);
  }
  console.log("check-gh-tools --self-test: OK (every arm is live)");
  process.exit(0);
}

const lib = (p) => import(pathToFileURL(join(root, "scripts/gh/lib", p)).href);
const W = await lib("watch.ts");
const C = await lib("coord.ts");
const S = await lib("sessions.ts");
const L = await lib("lock.ts");
const CLI = join(root, "scripts/gh/cli.ts");

// ── A. the contract, as pure functions ─────────────────────────────────────────────
{
  eq(W.parseItem("acme/widget#7")?.key, "acme/widget#7", "parseItem accepts owner/repo#num");
  eq(W.parseItem("https://github.com/acme/widget/pull/7?x=1")?.key, "acme/widget#7", "parseItem accepts a PR URL with a query");
  eq(W.parseItem("acme/widget/issues/7/")?.key, "acme/widget#7", "parseItem accepts owner/repo/issues/num/");
  eq(W.parseItem("acme/widget#x"), null, "parseItem refuses a malformed item");
  let threw = false;
  try {
    W.parseEvents("merged,bogus");
  } catch (e) {
    threw = e instanceof W.UsageError;
  }
  expect(threw, "parseEvents refuses an unknown event (no silent ignore)");

  // The live layers' judge: a call with the result PASSes, a call without it FAILs, no call
  // SKIPs — and an output that merely ECHOES the result, with no call behind it, is NOT a pass.
  {
    const called = /tools\.coord_watch\(/;
    const line = `MERGED   ${LIVE_MERGED_PR}  (unblocked)`;
    eq(judgeLiveCall(`execute {"code":"return await tools.coord_watch({})"}\n${line}`, called, LIVE_MERGED_LINE), "PASS", "the live judge: a call with its result is a PASS");
    eq(judgeLiveCall('execute {"code":"return await tools.coord_watch({})"}\nTIMEOUT', called, LIVE_MERGED_LINE), "FAIL", "the live judge: a call without its result is a FAIL");
    eq(judgeLiveCall(`the tool would print: ${line}`, called, LIVE_MERGED_LINE), "SKIP", "the live judge: an echoed result with no call is NOT a pass");
  }
  eq([...W.parseEvents(undefined)].sort().join(","), [...W.EVENT_NAMES].sort().join(","), "the default events are EVERY event — a watch wakes on any new information");
  threw = false;
  try {
    W.checkInterval(60, {});
  } catch (e) {
    threw = e instanceof W.UsageError;
  }
  expect(threw, "checkInterval REFUSES a sub-floor interval (never clamps)");
  eq(W.checkInterval(1, { ALLOW_FAST_POLL: "1" }), 1, "ALLOW_FAST_POLL=1 admits a test interval");

  const nowS = Math.floor(Date.now() / 1000);
  const snap = (o) => ({
    isPr: true, state: "open", merged: false, mergeable: "mergeable", mergeState: "clean", autoMerge: false, commentLog: [],
    updatedEpoch: nowS, observedEpoch: nowS, headOid: "h1", checkRunId: "", checkStatus: "", checkConclusion: "", checkCompletedEpoch: 0,
    failingChecks: [], suiteStatus: "", reviewClass: "", stateReason: "", ...o,
  });
  const evOpts = { nowEpoch: nowS, stallMin: 60, landMin: 10, selfSession: "me-1" };
  const done = (id, concl, extra = {}) => snap({ checkRunId: id, checkStatus: "completed", checkConclusion: concl, suiteStatus: "completed", ...extra });
  eq(W.classify(done("1", "success")), "PASS", "classify: a successful check run is PASS");
  eq(W.classify(done("1", "failure")), "BLOCK", "classify: a failed check run is BLOCK");
  eq(W.classify(done("1", "failure", { reviewClass: "INCONCLUSIVE" })), "INCONCLUSIVE", "classify: a failed run with an INCONCLUSIVE comment for the head is INCONCLUSIVE");
  eq(W.classify(snap({ checkRunId: "1", checkStatus: "in_progress", suiteStatus: "in_progress" })), "PENDING", "classify: an in-flight run is PENDING");
  eq(W.classify(done("1", "failure", { suiteStatus: "queued" })), "PENDING", "classify: a queued re-run of the suite is PENDING");
  eq(W.parseReviewClass("## validator INCONCLUSIVE — not a BLOCK"), "INCONCLUSIVE", "parseReviewClass: INCONCLUSIVE is never read as BLOCK");
  eq(W.parseReviewClass("## Review — BLOCK"), "BLOCK", "parseReviewClass: a BLOCK review");
  expect(W.verdictIsNew(done("1", "failure"), done("2", "failure")), "verdictIsNew: a RE-RUN (new check run) that BLOCKs again is new (#628)");
  expect(!W.verdictIsNew(done("1", "failure"), done("1", "failure")), "verdictIsNew: the same final run is not new");
  expect(W.verdictIsNew(snap({ checkRunId: "1", checkStatus: "in_progress", suiteStatus: "in_progress" }), done("1", "success")), "verdictIsNew: a run completing after arm is new");
  expect(!W.verdictIsNew(done("1", "failure"), snap({ checkRunId: "2", checkStatus: "in_progress", suiteStatus: "in_progress" })), "verdictIsNew: a run only in flight is not a verdict");
  const it = W.parseItem("acme/widget#1");
  expect(/^VERDICT  acme\/widget#1  BLOCK  validate \/ validate failure at h1  https:\/\/github\.com\/acme\/widget\/pull\/1$/.test(
    W.formatWake(it, "verdict", done("1", "failure"), done("2", "failure"), { ...evOpts, check: W.DEFAULT_CHECK }).replace(/  state=.*(?=  https)/, "")),
  "formatWake: the VERDICT line carries the class, the check and the head");
  expect(/  state=open  verdict=BLOCK  merge=clean  auto-merge=off  https/.test(
    W.formatWake(it, "verdict", done("1", "failure"), done("2", "failure"), { ...evOpts, check: W.DEFAULT_CHECK })),
  "formatWake: every wake line carries the item's full state");

  // merge — the PR's merge state changed in a way that needs its author (opencharly/marketplace#624)
  const pass = (extra = {}) => done("1", "success", { checkCompletedEpoch: nowS - 60, ...extra });
  eq(W.watchEvent(pass(), pass({ mergeState: "behind" }), W.parseEvents(undefined), evOpts), "merge", "a PASSed PR that falls BEHIND its base wakes MERGE");
  eq(W.watchEvent(snap(), snap({ mergeState: "dirty" }), W.parseEvents(undefined), evOpts), "merge", "a PR that becomes DIRTY (conflicts) wakes MERGE");
  eq(W.watchEvent(pass({ autoMerge: true }), pass({ autoMerge: false }), W.parseEvents(undefined), evOpts), "merge", "an auto-merge arm that vanishes on an open PR wakes MERGE");
  eq(W.watchEvent(pass({ mergeState: "behind" }), pass({ mergeState: "behind" }), W.parseEvents(undefined), evOpts), null, "an unchanged BEHIND does not wake again (a delta, never a loop)");
  expect(/^MERGE    acme\/widget#1  BEHIND its base .*git merge origin\/main.*re-key the body/.test(
    W.formatWake(it, "merge", pass(), pass({ mergeState: "behind" }), { ...evOpts, check: W.DEFAULT_CHECK })),
  "the MERGE wake names BEHIND and its remedy (merge the base locally, re-key the body, push once)");

  // checks — a check run other than the verdict check newly failing on the head
  eq(W.watchEvent(snap(), snap({ failingChecks: ["ci / test:failure"] }), W.parseEvents(undefined), evOpts), "checks", "a sibling check newly failing on the head wakes CHECKS");
  eq(W.watchEvent(snap({ failingChecks: ["ci / test:failure"] }), snap({ failingChecks: ["ci / test:failure"] }), W.parseEvents(undefined), evOpts), null, "a check that was already failing does not wake again");
  expect(/^CHECKS   acme\/widget#1  failing on h1: ci \/ test:failure/.test(
    W.formatWake(it, "checks", snap(), snap({ failingChecks: ["ci / test:failure"] }), { ...evOpts, check: W.DEFAULT_CHECK })),
  "the CHECKS wake names the failing check and its conclusion");

  // The ARM-WAKE and the ARM baseline are two different reports, so each carries its own verb. A
  // wake printed in the baseline's shape is indistinguishable from a watcher that armed and is
  // still running.
  expect(/^ARM {6}acme\/widget#1 {2}/.test(W.armReport(it, snap())), "the arm BASELINE line carries the ARM verb");
  expect(
    /^WAKE {5}acme\/widget#1 {2}.*\(already needs you/.test(W.armWakeReport(it, snap())),
    "the ARM-WAKE line carries its own verb and says the item already needs the session",
  );
  eq(
    W.armWakeReport(it, snap()).startsWith("ARM"),
    false,
    "the ARM-WAKE line can never be mistaken for the arm baseline",
  );

  // comment — new comments and reviews, on the PR and on the issues it closes, never this session's own
  const c = (id, where, session, first = "STATUS — x") => ({ id, where, login: "aitrawog", agent: session ? "peer" : "", session, first });
  eq(W.watchEvent(snap(), snap({ commentLog: [c("1", "#1", "other-2")] }), W.parseEvents(undefined), evOpts), "comment", "another session's new comment on the PR wakes COMMENT");
  eq(W.watchEvent(snap(), snap({ commentLog: [c("1", "acme/widget#9", "other-2")] }), W.parseEvents(undefined), evOpts), "comment", "a new comment on an issue the PR closes wakes COMMENT");
  eq(W.watchEvent(snap(), snap({ commentLog: [c("1", "#1", "me-1")] }), W.parseEvents(undefined), evOpts), null, "this session's own comment never wakes it");
  eq(W.watchEvent(snap({ commentLog: [c("1", "#1", "other-2")] }), snap({ commentLog: [c("1", "#1", "other-2")] }), W.parseEvents(undefined), evOpts), null, "a comment already seen does not wake again");
  expect(/^COMMENT  acme\/widget#1  acme\/widget#9 @aitrawog agent=peer: STATUS — x/.test(
    W.formatWake(it, "comment", snap(), snap({ commentLog: [c("1", "acme/widget#9", "other-2")] }), { ...evOpts, check: W.DEFAULT_CHECK })),
  "the COMMENT wake names where, who, the posting agent and the first line");

  // closed — a PR's close and an ISSUE's close mean different things (opencharly/opencharly#1423)
  const issueSnap = (o) => snap({ isPr: false, mergeable: "", mergeState: "", ...o });
  eq(W.watchEvent(issueSnap(), issueSnap({ state: "closed", stateReason: "completed" }), W.parseEvents(undefined), evOpts), "closed", "an issue that closes wakes CLOSED");
  expect(/^CLOSED   acme\/widget#1  closed without merging — find its successor  .*\/pull\/1$/.test(
    W.formatWake(it, "closed", snap(), snap({ state: "closed" }), { ...evOpts, check: W.DEFAULT_CHECK })),
  "a PR closed unmerged wakes 'find its successor'");
  const issueClosed = W.formatWake(it, "closed", issueSnap(), issueSnap({ state: "closed", stateReason: "completed" }), { ...evOpts, check: W.DEFAULT_CHECK });
  expect(/^CLOSED   acme\/widget#1  issue closed as completed — read its closing comment/.test(issueClosed) && !/successor/.test(issueClosed) && /\/issues\/1$/.test(issueClosed),
    "an ISSUE closed as completed wakes with its state reason and the closing comment — never 'find its successor'");
  expect(/issue closed as not_planned — /.test(W.formatWake(it, "closed", issueSnap(), issueSnap({ state: "closed", stateReason: "not_planned" }), { ...evOpts, check: W.DEFAULT_CHECK })),
    "an issue closed as not planned names that reason");
  expect(/issue\(number: \$n\$\{i\}\) \{ state stateReason /.test(readFileSync(join(root, "scripts/gh/lib/watch.ts"), "utf8")),
    "the issue query reads stateReason, which the issue CLOSED wake renders");

  // landing — a PASS that is not merging within the bound (opencharly/.github#309)
  eq(W.landingState(pass({ checkCompletedEpoch: nowS - 11 * 60 }), evOpts), "not-armed", "a PASS never armed after the bound is not landing");
  eq(W.landingState(pass({ checkCompletedEpoch: nowS - 11 * 60, autoMerge: true }), evOpts), "armed-clean", "an armed CLEAN PASS not merged after the bound is not landing (#309)");
  eq(W.landingState(pass({ checkCompletedEpoch: nowS - 60, autoMerge: true }), evOpts), "", "a PASS inside the bound may still land");
  eq(W.landingState(pass({ checkCompletedEpoch: nowS - 11 * 60, mergeState: "behind" }), evOpts), "", "BEHIND is MERGE's, not LANDING's");
  eq(W.landingState(pass({ checkCompletedEpoch: nowS - 11 * 60, autoMerge: true, mergeState: "unknown" }), evOpts), "", "an UNKNOWN (not yet computed) merge state never fires LANDING");
  // landing and stall fire on the TRANSITION, judged at each observation's own time — an item
  // already there at arm is the ARM wake's, once; a re-arm never re-fires it (the own-quiet-issue loop).
  const landed = nowS - 11 * 60;
  eq(W.watchEvent(pass({ checkCompletedEpoch: landed, observedEpoch: nowS - 120 }), pass({ checkCompletedEpoch: landed }), W.parseEvents(undefined), evOpts), "landing", "a PASS that crosses the bound while watched wakes LANDING");
  eq(W.watchEvent(pass({ checkCompletedEpoch: landed }), pass({ checkCompletedEpoch: landed }), W.parseEvents(undefined), evOpts), null, "a PASS already past the bound at the last poll does not re-fire LANDING");
  const quietSince = nowS - 61 * 60;
  eq(W.watchEvent(snap({ updatedEpoch: quietSince, observedEpoch: nowS - 120 }), snap({ updatedEpoch: quietSince }), W.parseEvents(undefined), evOpts), "stall", "an item that crosses the stall window while watched wakes STALL");
  eq(W.watchEvent(snap({ updatedEpoch: quietSince }), snap({ updatedEpoch: quietSince }), W.parseEvents(undefined), evOpts), null, "an item already stalled does not re-fire STALL on a re-arm (no alarm without a clearing condition)");
  expect(W.armNotable(snap({ updatedEpoch: quietSince }), evOpts), "armNotable: an item already stalled at arm is reported once by the ARM wake");
  // the arm wake is the arm-time form of an EVENT: it honours the selection, and an item the
  // session owns never raises the takeover signal (opencharly/opencharly#1434)
  expect(!W.armNotable(snap({ updatedEpoch: quietSince }), { ...evOpts, events: W.parseEvents("merged") }), "armNotable: a quiet item does not end a watch narrowed to `merged` (#1434)");
  expect(!W.armNotable(done("1", "failure"), { ...evOpts, events: W.parseEvents("merged") }) && W.armNotable(done("1", "failure"), { ...evOpts, events: W.parseEvents("verdict") }),
    "armNotable: a BLOCK at arm wakes only a watch that selected `verdict`");
  expect(!W.armNotable(snap({ updatedEpoch: quietSince }), { ...evOpts, own: true }), "armNotable: a quiet item the session OWNS is not a takeover candidate");
  eq(W.watchEvent(snap({ updatedEpoch: quietSince, observedEpoch: nowS - 120 }), snap({ updatedEpoch: quietSince }), W.parseEvents(undefined), { ...evOpts, own: true }), null,
    "an item the session owns never raises STALL — a session cannot take over from itself");

  // arm — anything that already needs the author wakes at arm
  expect(W.armNotable(done("1", "failure"), evOpts) && !W.armNotable(pass(), evOpts), "armNotable: a BLOCK at arm needs action, a fresh PASS does not");
  expect(W.armNotable(pass({ mergeState: "behind" }), evOpts), "armNotable: a PASS that is already BEHIND at arm wakes (the stall of opencharly/opencharly#1398)");
  expect(W.armNotable(snap({ failingChecks: ["ci / test:failure"] }), evOpts), "armNotable: a failing check at arm wakes");
  expect(/^ARM {6}acme\/widget#1  state=open  verdict=PASS  merge=behind  auto-merge=armed  https/.test(W.armReport(it, pass({ mergeState: "behind", autoMerge: true }))),
    "the ARM line shows the merge state and the auto-merge arm, never a bare mergeable=");

  eq(C.canonicalVerb("taking_over"), "TAKING OVER", "canonicalVerb normalises a two-word verb");
  eq(C.canonicalVerb("BLOCKS"), "", "canonicalVerb refuses a word outside the closed set");

  // The watch lock key names WHO watches and what: a re-arm replaces this session's own watcher,
  // and two sessions that resolve the same work slug keep theirs instead of taking each other over.
  {
    const watch = { owned: true, items: [], events: ["comment"], workflow: "w", check: "c" };
    const me = { agent: "guidance-rebuild", session: "s-1" };
    const key = (who, w = watch) => L.watchKey(who, w);
    eq(key(me), key({ agent: "guidance-rebuild", session: "s-1" }), "watchKey: a re-arm by the same session replaces its own watcher");
    expect(key(me) !== key({ agent: "guidance-rebuild", session: "s-2" }),
      "watchKey: two sessions sharing one work slug never share a key, so neither takes the other's watcher over");
    expect(key(me) !== key({ agent: "another-slug", session: "s-1" }),
      "watchKey: one session id under another slug is another key");
    expect(key(me) !== key(me, { ...watch, owned: false, items: ["acme/widget#1"] }),
      "watchKey: the owned watch and a named list are different watches");
  }
  eq(
    C.buildFooter({ agent: "s", session: "x", harness: "OpenCode", model: "M", confidence: "documentation reviewed", parent: "lead" }),
    "*Agent: `s` (subagent of `lead`) · OpenCode session `x`*\n*Assisted-by: OpenCode M (documentation reviewed)*",
    "buildFooter: the canonical two-line session footer",
  );
  const own = C.resolveIdentity({}, { CLAUDE_CODE_SESSION_ID: "cc-1", DSH_SESSION_ID: "d-1" });
  eq(`${own.harness}/${own.session}`, "Claude Code/cc-1", "resolveIdentity reads the harness's own session from its environment");
  // A pi child under Claude Code inherits CLAUDE_CODE_SESSION_ID; its own PI_SESSION_ID must win,
  // or every footer/owned/inbox names the parent (opencharly/opencharly#1549).
  const piEnv = { CLAUDE_CODE_SESSION_ID: "cc-1", PI_CODING_AGENT: "true", PI_SESSION_ID: "pi-1", PI_MODEL: "pi-model" };
  const piOwn = C.resolveIdentity({}, piEnv);
  eq(`${piOwn.harness}/${piOwn.session}`, "pi/pi-1", "resolveIdentity prefers pi's own session over an inherited Claude Code id");
  eq(piOwn.model, "pi-model", "resolveIdentity uses PI_MODEL for the Assisted-by line");
  eq(C.foreignSession({ harness: "pi", session: "pi-1" }, piEnv), "", "foreignSession: the pi session's own id passes");
  eq(
    `${C.resolveIdentity({}, { AI_AGENT: "pi", PI_SESSION_ID: "pi-2" }).harness}`,
    "pi",
    "resolveIdentity reads AI_AGENT=pi as the same harness marker",
  );
  eq(
    C.buildFooter(C.resolveIdentity({ agent: "pi-live", confidence: "documentation reviewed" }, piEnv)),
    "*Agent: `pi-live` · pi session `pi-1`*\n*Assisted-by: pi pi-model (documentation reviewed)*",
    "the pi identity produces the canonical two-line footer through the ONE shared builder",
  );
  const named = C.resolveIdentity({ harness: "OpenCode" }, { CLAUDE_CODE_SESSION_ID: "cc-1" });
  eq(named.session, "", "resolveIdentity never lends one harness's session id to another");
  const ccEnv = { CLAUDE_CODE_SESSION_ID: "cc-1" };
  eq(C.foreignSession({ session: "session_01X" }, ccEnv), "cc-1", "foreignSession: a --session other than the harness's own is named");
  eq(C.foreignSession({ harness: "Claude Code", session: "session_01X" }, ccEnv), "cc-1", "foreignSession: the same harness named explicitly is still checked");
  eq(C.foreignSession({ session: "cc-1" }, ccEnv), "", "foreignSession: the harness's own id passes");
  eq(C.foreignSession({ harness: "OpenCode", session: "oc-9" }, ccEnv), "", "foreignSession: another harness's session is not judged by this one");
  eq(C.foreignSession({ session: "anything" }, {}), "", "foreignSession: with no harness session exported, any --session passes");

  // The AGENT half of the identity. The slug is the session's own word, so a slug the checkout
  // pins for everyone is never an identity — that is what makes two sessions on one checkout
  // answer for each other (`owned`, `inbox`, the footer, the Stop control).
  eq(C.resolveAgent({ arg: "a", recorded: "r", env: "e" }), "a", "resolveAgent: the flag is the session's own word and wins");
  eq(C.resolveAgent({ recorded: "r", env: "e" }), "r", "resolveAgent: a registered slug beats the environment");
  eq(C.resolveAgent({ env: "e", projectDefault: "p" }), "e", "resolveAgent: an env slug that is NOT the checkout default is used");
  eq(C.resolveAgent({ env: "p", projectDefault: "p" }), "", "resolveAgent: the checkout's pinned default is never an identity");
  eq(C.resolveAgent({ projectDefault: "p" }), "", "resolveAgent: with no slug source at all the session has none");
  eq(C.resolveAgent({ env: "p", projectDefault: "p", recorded: "r" }), "r", "resolveAgent: a registering session keeps working beside the checkout default");
  eq(C.inheritedDefaultAgent({ env: "p", projectDefault: "p" }), "p", "inheritedDefaultAgent names the slug a session may not inherit");
  eq(C.inheritedDefaultAgent({ env: "p", projectDefault: "p", arg: "a" }), "", "inheritedDefaultAgent: an explicit slug is never an inherited default");
  eq(C.inheritedDefaultAgent({ env: "e", projectDefault: "p" }), "", "inheritedDefaultAgent: an env slug of the session's own is not the default");

  // The session record: (harness, session id) -> slug. A regression here is silent otherwise — a
  // key that collides, a JSON shape that changes, a lost atomic rename or a record that never
  // lands would leave every hook resolving the wrong session with nothing to say so.
  {
    const dir = mkdtempSync(join(tmpdir(), "sessions-"));
    try {
      eq(S.readSessionAgent(dir, "Claude Code", "s1"), "", "readSessionAgent: an unregistered session has no slug");
      S.recordSessionAgent(dir, "Claude Code", "s1", "work-a");
      eq(S.readSessionAgent(dir, "Claude Code", "s1"), "work-a", "recordSessionAgent and readSessionAgent round-trip the slug on disk");
      S.recordSessionAgent(dir, "Claude Code", "s1", "work-b");
      eq(S.readSessionAgent(dir, "Claude Code", "s1"), "work-b", "a second record for one session replaces the first");
      eq(S.readSessionAgent(dir, "Claude Code", "s2"), "", "another session id on the same host sees no slug");
      eq(S.readSessionAgent(dir, "", "s1"), "", "no harness name reads no record");
      eq(S.readSessionAgent(dir, "Claude Code", ""), "", "no session id reads no record");
      eq(S.readSessionAgent(dir, "OpenCode", "s1"), "", "another harness with the same session id sees no slug");
      eq(S.sessionKey("Claude Code", "abc"), S.sessionKey("Claude Code", "abc"), "sessionKey is deterministic");
      expect(/^[A-Za-z0-9._-]+$/.test(S.sessionKey("Claude Code", "a/b:c")), "sessionKey is path-safe whatever the harness and session names carry");
      eq(S.sessionAgentPath(dir, "Claude Code", "abc"), join(dir, "sessions", S.sessionKey("Claude Code", "abc") + ".json"), "the record lives under sessions/ keyed by the same key");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // A green suite cannot see a copy-pasted assertion: the same input asserted twice passes twice.
  // So the arms are compared, not just run.
  const selfSrc = readFileSync(new URL(import.meta.url), "utf8");
  const agentArms = [...selfSrc.matchAll(/eq\(C\.(resolveAgent|inheritedDefaultAgent)\((\{[^)]*\})\)/g)].map(
    (m) => m[1] + m[2].replace(/\s+/g, ""),
  );
  eq(
    new Set(agentArms).size,
    agentArms.length,
    "no two resolver arms assert the same input — a duplicate proves nothing twice",
  );
}

// ── the local GitHub ───────────────────────────────────────────────────────────────
// Layers B and C talk to the LOCAL server below with a dummy token; layer E talks to REAL
// GitHub, so it gets the environment as it was BEFORE these overrides.
const REAL_ENV = { ...process.env };
// The harness exports its own coordination identity (COORD_AGENT, COORD_MODEL, …). These tests
// judge the identity rules themselves, so none of it is inherited: each test names the identity it
// means. REAL_ENV, taken above, keeps the live layer's environment as it was.
function isolateIdentity() {
  for (const k of Object.keys(process.env)) if (k.startsWith("COORD_")) delete process.env[k];
}
isolateIdentity();
process.env.GITHUB_TOKEN = "test-token";
let scenario = () => ({});
let gqlCalls = 0;
let search = () => [];
// Cross-referenced merged pull requests, keyed `owner/repo#num` — the stale verb's timeline read.
let timelines = {};
const searches = [];
const posts = [];
const created = [];
const assigned = [];
// Every write the CLI could make — a REST call that is not a GET, or a GraphQL mutation — so a
// read-only command can be asserted against the whole write surface, not just comments/creates.
const writes = [];
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = (o, status = 200, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", "x-ratelimit-remaining": "4999", "x-ratelimit-reset": "1893456000", ...headers });
      res.end(JSON.stringify(o));
    };
    if (req.url !== "/graphql" && req.method !== "GET") writes.push(`${req.method} ${req.url}`);
    if (req.url === "/graphql") {
      // The ownership derivation's two queries: who the account is, and one search.
      const gql = JSON.parse(body);
      if (/^\s*mutation\b/.test(gql.query)) writes.push("graphql mutation");
      if (/viewer \{/.test(gql.query)) return json({ data: { viewer: { login: "tester" } } });
      if (/search\(/.test(gql.query)) {
        searches.push(gql.variables.q);
        const nodes = search(gql.variables.q, gql.variables.after);
        return json({ data: { search: { issueCount: nodes.total ?? nodes.length, pageInfo: { hasNextPage: !!nodes.more, endCursor: nodes.more ? "next" : null }, nodes } } });
      }
      if (/timelineItems/.test(gql.query)) {
        const v = gql.variables ?? {};
        const key = `${v.owner}/${v.repo}#${v.num}`;
        const nodes = (timelines[key] ?? []).map((p) => ({
          source: { number: p.number, merged: true, mergedAt: p.mergedAt, repository: { nameWithOwner: p.repo ?? `${v.owner}/${v.repo}` } },
        }));
        return json({ data: { repository: { issue: { timelineItems: { nodes } } } } });
      }
      const s = scenario(++gqlCalls);
      if (s.http) return json(s.body ?? {}, s.http, s.headers ?? {});
      const names = [...JSON.parse(body).query.matchAll(/\bi(\d+):/g)].map((m) => m[1]);
      // GitHub answers a query too large to resolve in time with a bare 502; `maxAliases`
      // plays that limit, so a poll that does not chunk fails here as it fails live.
      if (s.maxAliases && names.length > s.maxAliases) return json({ message: "Bad Gateway" }, 502);
      const data = {};
      for (const n of names) {
        data[`i${n}`] = {
          pullRequest: {
            state: s.merged ? "MERGED" : "OPEN",
            merged: !!s.merged,
            mergeable: s.mergeable ?? "MERGEABLE",
            mergeStateStatus: s.mergeState ?? (s.mergeable === "CONFLICTING" ? "DIRTY" : "CLEAN"),
            autoMergeRequest: s.autoMerge ? { enabledAt: "2026-01-01T00:00:00Z" } : null,
            updatedAt: new Date().toISOString(),
            headRefOid: s.head ?? "h1",
            comments: { nodes: (s.comments ?? []).map((c, i) => ({ databaseId: c.id ?? 100 + i, ...c })) },
            reviews: { nodes: [] },
            closingIssuesReferences: { nodes: (s.linked ?? []).map((l) => ({
              number: l.number, repository: { nameWithOwner: "acme/widget" },
              comments: { nodes: l.comments.map((c, i) => ({ databaseId: c.id ?? 500 + i, ...c })) },
            })) },
            commits: {
              nodes: [{ commit: { oid: s.head ?? "h1", checkSuites: { nodes: [{
                status: (s.suite ?? "COMPLETED"),
                workflowRun: { workflow: { name: "charly/pr-validator" } },
                allRuns: { nodes: s.siblings ?? [] },
                checkRuns: { nodes: s.run ? [{ databaseId: s.run.id, status: s.run.status, conclusion: s.run.conclusion ?? null, startedAt: s.run.started ?? "2026-01-01T00:00:00Z", completedAt: s.run.completed ?? (s.run.status === "COMPLETED" ? new Date().toISOString() : null) }] : [] },
              }] } } }],
            },
          },
          issue: null,
        };
        if (s.issue) data[`i${n}`] = { pullRequest: null, issue: { state: s.issue.state, stateReason: s.issue.stateReason ?? null, updatedAt: s.issue.updatedAt, comments: { nodes: s.issue.comments ?? [] } } };
      }
      return json({ data });
    }
    if (req.method === "POST" && /\/issues\/\d+\/assignees$/.test(req.url)) {
      assigned.push({ url: req.url, assignees: JSON.parse(body).assignees });
      return json({}, 201);
    }
    if (req.method === "POST" && /\/comments$/.test(req.url)) {
      posts.push(JSON.parse(body).body);
      return json({ html_url: "https://github.com/acme/widget/issues/1#issuecomment-9" }, 201);
    }
    if (req.method === "POST" && /\/issues$/.test(req.url)) {
      const payload = JSON.parse(body);
      created.push(payload);
      if (payload.title === "reject") return json({ message: "Validation Failed", errors: [{ resource: "Issue", field: "labels" }] }, 422);
      return json({ html_url: "https://github.com/acme/widget/issues/7", number: 7 }, 201);
    }
    if (req.method === "GET" && /\/labels\/[^/]+$/.test(req.url)) {
      const name = decodeURIComponent(req.url.split("/labels/")[1]);
      return name === "basis:missing" ? json({ message: "Not Found" }, 404) : json({ name });
    }
    if (/\/user$/.test(req.url)) return json({ login: "tester" });
    return json({ message: "not found" }, 404);
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
process.env.GITHUB_API_URL = base;
const runtime = mkdtempSync(join(tmpdir(), "check-gh-tools-rt-"));

/** Run the CLI as a real child process, asynchronously (the server lives in this process). */
// Every command a test runs keeps its ledger in the run's runtime directory: no test reads or
// writes the real session ledger of the clone it runs in.
function cli(args, { env = {}, timeoutMs = 20000 } = {}) {
  return new Promise((resolveRun) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      env: { ...process.env, ALLOW_FAST_POLL: "1", GH_WATCH_RUNTIME_DIR: runtime, GH_LEDGER_DIR: join(runtime, "ledger"), CLAUDE_CODE_SESSION_ID: "", DSH_SESSION_ID: "", ...env },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const t = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("exit", (code, signal) => {
      clearTimeout(t);
      resolveRun({ code: code ?? (signal ? 128 : -1), out, err, child });
    });
    resolveRun.child = child;
  });
}
const blockComment = (head) => ({ author: { login: "github-actions" }, body: `## Review — BLOCK\n\nHead SHA: \`${head}\`` });
const inconclusiveComment = (head) => ({ author: { login: "github-actions" }, body: `## validator INCONCLUSIVE — no review verdict\n\nHead SHA: \`${head}\`` });
const watch = (...items) => ["watch", "--interval", "1", ...items];

// ── B. the CLI, end to end ─────────────────────────────────────────────────────────
try {
  const failed = { id: 11, status: "COMPLETED", conclusion: "FAILURE" };

  scenario = () => ({ run: failed, comments: [blockComment("h1")] });
  let r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=BLOCK/.test(r.out), "a BLOCK already on the head wakes at arm (WAKE … verdict=BLOCK, exit 0)");

  gqlCalls = 0;
  scenario = (n) => ({ run: n === 1 ? failed : { id: 12, status: "COMPLETED", conclusion: "FAILURE" }, comments: [blockComment("h1")] });
  r = await cli([...watch("--no-arm-wake", "acme/widget#1")]);
  expect(r.code === 0 && /^VERDICT  acme\/widget#1  BLOCK  /.test(r.out), "a RE-RUN that BLOCKs again fires VERDICT BLOCK (#628), and --no-arm-wake did not re-report the arm");
  expect(/^NEEDS-YOU  1 item\(s\) already need you and will not wake this watch: acme\/widget#1$/m.test(r.err), "a silent re-arm names, on one stderr line, every item that already needs the session (a BLOCK on the head)");
  gqlCalls = 0;
  r = await cli([...watch("--no-arm-wake", "acme/widget#1"), "--agent", "slug-x", "--session", "ses_x"]);
  expect(!/NEEDS-YOU/.test(r.err), "a BLOCK on a PR the session only waits on (it owns nothing) is its owner's work: NEEDS-YOU does not name it");

  gqlCalls = 0;
  scenario = (n) => ({ run: n === 1 ? failed : { id: 13, status: "COMPLETED", conclusion: "SUCCESS" } });
  r = await cli(watch("--no-arm-wake", "acme/widget#1"));
  expect(r.code === 0 && /^VERDICT  acme\/widget#1  PASS  /.test(r.out), "a RE-RUN that passes fires VERDICT PASS");

  gqlCalls = 0;
  scenario = (n) =>
    n === 1
      ? { run: { id: 21, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" }
      : { run: { id: 21, status: "COMPLETED", conclusion: "FAILURE" }, comments: [inconclusiveComment("h1")] };
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^VERDICT  acme\/widget#1  INCONCLUSIVE  /.test(r.out), "a run completing after arm fires; INCONCLUSIVE is its own class");

  scenario = () => ({ run: { id: 31, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" });
  r = await cli([...watch("--timeout", "2", "acme/widget#1")]);
  expect(r.code === 4 && /^TIMEOUT  no event within 2s/.test(r.out), "a run only in flight never fires; the watch times out (exit 4)");

  // The deadline holds at the REAL poll floor: a 2 s timeout under a 300 s interval must end in
  // about 2 s, not after a full interval (the engine used to check the deadline only after
  // sleeping the whole interval — measured: `--timeout 60` returned after 300 s).
  {
    const t0 = Date.now();
    r = await cli(["watch", "--timeout", "2", "acme/widget#1"], { env: { ALLOW_FAST_POLL: "" } });
    const secs = (Date.now() - t0) / 1000;
    expect(r.code === 4 && secs < 15, `a timeout shorter than the 300 s poll floor ends on time (exit ${r.code} after ${secs.toFixed(1)} s)`);
  }

  // The ARM baseline is on stderr WHILE the watch runs — a session must be able to see that it
  // is armed and on what. It used to be printed only when the watch ended (measured live on
  // opencharly/marketplace#630: a 10-minute watch showed nothing until it fired).
  {
    const child = spawn(process.execPath, [CLI, ...watch("--timeout", "8", "acme/widget#1")], {
      env: { ...process.env, ALLOW_FAST_POLL: "1", GH_WATCH_RUNTIME_DIR: runtime },
    });
    let errSoFar = "";
    child.stderr.on("data", (d) => (errSoFar += d));
    const exited = new Promise((res) => child.on("exit", res));
    await new Promise((res) => setTimeout(res, 2500));
    const armedWhileRunning = /^ARM {6}acme\/widget#1  state=open/m.test(errSoFar) && child.exitCode === null;
    child.kill("SIGTERM");
    await exited;
    expect(armedWhileRunning, "the ARM baseline is printed when the watch arms, while it is still running");
  }

  scenario = () => ({ merged: true });
  r = await cli(watch("--events", "merged,closed,stall", "acme/widget#1"));
  expect(r.code === 0 && /^MERGED   acme\/widget#1/.test(r.out), "MERGED fires from the arm baseline");

  // A PR that conflicts with its base gets no validator run at all, so a verdict watch
  // that only waited for one would wait forever (opencharly/opencharly#1145, measured).
  scenario = () => ({ mergeable: "CONFLICTING" });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=[A-Z]+  merge=dirty/.test(r.out), "a PR that is DIRTY at arm wakes at arm with its merge state (the default events)");
  r = await cli(["watch", "--interval", "1", "--timeout", "2", "--no-arm-wake", "acme/widget#1"]);
  expect(r.code === 4, "--no-arm-wake suppresses an arm-time DIRTY (a delta, so a re-arm never hot-loops)");
  gqlCalls = 0;
  scenario = (n) => ({ mergeable: n === 1 ? "MERGEABLE" : "CONFLICTING" });
  r = await cli(watch("--timeout", "10", "acme/widget#1"));
  expect(r.code === 0 && /^MERGE    acme\/widget#1  DIRTY/.test(r.out), "a conflict that appears after arm wakes MERGE DIRTY");
  scenario = () => ({ mergeable: "UNKNOWN", mergeState: "UNKNOWN" });
  r = await cli(watch("--timeout", "2", "acme/widget#1"));
  expect(r.code === 4, "an uncomputed merge state (UNKNOWN) never wakes; the watch times out (exit 4)");

  // THE STALL OF opencharly/opencharly#1398: a PASSed, armed PR that its base left BEHIND.
  const passed = { id: 31, status: "COMPLETED", conclusion: "SUCCESS" };
  scenario = () => ({ run: passed, autoMerge: true, mergeState: "BEHIND" });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=PASS  merge=behind  auto-merge=armed/.test(r.out), "a PASSed, armed PR that is already BEHIND wakes at arm (#1398)");
  gqlCalls = 0;
  scenario = (n) => ({ run: passed, autoMerge: true, mergeState: n === 1 ? "CLEAN" : "BEHIND" });
  r = await cli(watch("--timeout", "10", "acme/widget#1"));
  expect(r.code === 0 && /^MERGE    acme\/widget#1  BEHIND its base .*git merge origin\/main/.test(r.out), "a PASSed PR that falls BEHIND after arm wakes MERGE BEHIND with its remedy (opencharly/marketplace#624)");

  // A PASS that does not merge within the landing bound (opencharly/.github#309): reported at the
  // FIRST arm, and NOT again on a re-arm — an alarm the watcher cannot clear must not loop.
  scenario = () => ({ run: { ...passed, completed: "2026-01-01T00:00:00Z" }, autoMerge: true, mergeState: "CLEAN" });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=PASS  merge=clean  auto-merge=armed/.test(r.out), "an armed CLEAN PASS past the bound wakes the FIRST arm (opencharly/.github#309)");
  r = await cli(["watch", "--interval", "1", "--timeout", "3", "--no-arm-wake", "acme/widget#1"]);
  expect(r.code === 4, "a re-arm on the same not-landing PASS stays quiet (exit 4) — no wake loop");

  // A check run other than the verdict check failing on the head.
  gqlCalls = 0;
  scenario = (n) => ({ run: passed, siblings: n === 1 ? [] : [{ name: "ci / test", status: "COMPLETED", conclusion: "FAILURE" }] });
  r = await cli(watch("--timeout", "10", "acme/widget#1"));
  expect(r.code === 0 && /^CHECKS   acme\/widget#1  failing on h1: ci \/ test:failure/.test(r.out), "a sibling check failing after arm wakes CHECKS");

  // Comments: another session's comment on an issue the PR closes wakes; this session's own does not.
  const peer = { author: { login: "aitrawog" }, body: "STATUS\n\nFrom: `peer`\nTo: `me`\nTo: `third`\n\nmoved\n\n*Agent: `peer` · Claude Code session `other-2`*" };
  const mine = { author: { login: "aitrawog" }, body: "STATUS — mine\n\n*Agent: `me` · Claude Code session `me-1`*" };
  gqlCalls = 0;
  scenario = (n) => ({ run: passed, linked: [{ number: 9, comments: n === 1 ? [] : [{ id: 7, ...peer }] }] });
  r = await cli(watch("--timeout", "10", "--session", "me-1", "acme/widget#1"));
  expect(r.code === 0 && /^COMMENT  acme\/widget#1  acme\/widget#9 STATUS from=peer to=me,third: moved/.test(r.out), "another session's comment on an issue the PR closes wakes COMMENT with where, its verb, its sender, its addressees and its first body line");
  gqlCalls = 0;
  scenario = (n) => ({ run: passed, comments: n === 1 ? [] : [{ id: 8, ...mine }] });
  r = await cli(watch("--timeout", "3", "--session", "me-1", "acme/widget#1"));
  expect(r.code === 4, "this session's own comment never wakes it (the watch times out, exit 4)");

  r = await cli(["watch", "--interval", "60", "acme/widget#1"], { env: { ALLOW_FAST_POLL: "" } });
  expect(r.code === 5 && /below the 300s poll floor/.test(r.err), "a sub-floor interval is refused (exit 5)");

  scenario = () => ({ http: 429, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0" } });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 7 && /FATAL gh watch: RATE-LIMITED/.test(r.err), "a rate limit whose reset lies past the hour window is FATAL, never retried (exit 7)");

  // A rate limit that NAMES its reset within the hour is waited out ARMED: the watch sleeps to
  // the reset and goes on, so the session is never left unwatched by a limit it cannot change.
  gqlCalls = 0;
  scenario = (n) =>
    n === 1
      ? { http: 429, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 1) } }
      : { merged: true };
  r = await cli(watch("--events", "merged,closed,stall", "acme/widget#1"));
  expect(r.code === 0 && /^MERGED   acme\/widget#1/.test(r.out) && /RATE-LIMITED  \S+ — waiting \d+s for the reset at .*; the watch stays armed/.test(r.err),
    "a rate limit with a named reset within the hour is waited out, armed, and the watch then fires (exit 0)");

  scenario = () => ({ http: 500, body: { errors: [{ message: "boom" }] } });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 8 && /the initial poll failed/.test(r.err), "a failed initial poll exits 8");

  scenario = () => ({ maxAliases: 10, run: { id: 41, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" });
  r = await cli(watch("--timeout", "2", ...Array.from({ length: 60 }, (_, i) => `acme/widget#${i + 1}`)));
  expect(r.code === 4, "a watch over more items than one GraphQL query can carry polls them in chunks (no 502; it times out, exit 4)");

  scenario = () => ({ run: { id: 41, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" });
  const first = cli(watch("--timeout", "15", "acme/widget#9"));
  await new Promise((res) => setTimeout(res, 1500));
  const second = await cli(watch("--timeout", "2", "acme/widget#9"));
  const firstDone = await first;
  expect(firstDone.code === 143 && second.code === 4, `a second watch of the same items TAKES OVER the first (first exit ${firstDone.code}, second exit ${second.code})`);

  scenario = () => ({ run: failed, comments: [blockComment("h1")] });
  r = await cli(["status", "acme/widget#1"]);
  expect(r.code === 0 && /^STATUS   acme\/widget#1  state=open  verdict=BLOCK  merge=clean  auto-merge=off  check=completed\/failure/.test(r.out), "status reads the verdict AND the merge state on the head");

  // `items <file>` — the ONE reader for the watch-items grammar (opencharly/opencharly#1308).
  // Every harness binding used to carry its own copy of this acceptance set, and they had
  // drifted: the pi binding silently DROPPED `#issuecomment` URLs the engine accepts. The
  // verb exists so a binding that cannot import TypeScript uses the engine's reader too, and
  // it must PASS ITEM FORMS THROUGH VERBATIM — validation belongs to `watch`, by name, exit 5.
  {
    const { writeFileSync: wf, mkdtempSync: mkd } = await import("node:fs");
    const { tmpdir: tdir } = await import("node:os");
    const f = join(mkd(join(tdir(), "check-gh-tools-items-")), "items.txt");
    wf(
      f,
      "# a comment\nopencharly/opencharly#1301\n  opencharly/opencharly/pull/1301#issuecomment-42  \n",
      "utf8",
    );
    r = await cli(["items", f]);
    eq(
      r.out,
      "opencharly/opencharly#1301\nopencharly/opencharly/pull/1301#issuecomment-42\n",
      "`items <file>` prints the file's items verbatim (comments and blanks dropped, forms NOT filtered)",
    );
    r = await cli(["items"]);
    expect(r.code === 5, `\`items\` without a file is a usage error (exit ${r.code})`);
  }

  const idArgs = ["--agent", "slug-x", "--harness", "OpenCode", "--session", "ses_x", "--model", "M", "--confidence", "documentation reviewed"];
  r = await cli(["footer", ...idArgs]);
  eq(r.out, "*Agent: `slug-x` · OpenCode session `ses_x`*\n*Assisted-by: OpenCode M (documentation reviewed)*\n", "footer prints the session footer");
  r = await cli(["footer", "--agent", "a", "--model", "M", "--confidence", "documentation reviewed"], { env: { CLAUDE_CODE_SESSION_ID: "cc-9" } });
  expect(r.code === 0 && r.out.startsWith("*Agent: `a` · Claude Code session `cc-9`*"), "footer reads Claude Code's own session id");
  r = await cli(["footer", "--agent", "a", "--model", "M", "--confidence", "documentation reviewed"]);
  expect(r.code === 5 && /missing --session/.test(r.err), "footer refuses a footer with no session (exit 5)");
  r = await cli(["comment", "handing_over", "acme/widget#1", "--to", "peer", "--body", "hi", "--dry-run", ...idArgs]);
  eq(r.out, `HANDING OVER\n\nFrom: \`slug-x\`\nTo: \`peer\`\n\nhi\n\n*Agent: \`slug-x\` · OpenCode session \`ses_x\`*\n*Assisted-by: OpenCode M (documentation reviewed)*\n`, "comment --dry-run builds the verb, the From: and To: lines, the body and the footer");
  // every verb carries what it needs, or the comment is refused before anything is posted
  const refusals = [
    [["handing_over", "acme/widget#1", "--body", "hi"], /HANDING OVER needs --to/, "HANDING OVER without --to"],
    [["taking_over", "acme/widget#1", "--body", "mine now"], /authority: hand-off \| keeper \| window-expired/, "TAKING OVER without its authority"],
    [["WAITING", "acme/widget#1", "--body", "need the tag"], /WAITING needs --on/, "WAITING without the other thread"],
    [["HOLDING", "acme/widget#1", "--on", "acme/widget#2"], /HOLDING needs a body/, "HOLDING without saying what it holds"],
    [["RESOLVED", "acme/widget#1", "--body", "done"], /RESOLVED needs the merged or superseding PR/, "RESOLVED without the PR"],
    [["STATUS", "acme/widget#1"], /STATUS needs a body/, "STATUS without a body"],
    [["STATUS", "acme/widget#1", "--body", "**To `peer`:** done"], /addresses a session inline/, "a body that addresses a session inline"],
    [["WAITING", "acme/widget#1", "--on", "acme/widget#2", "--body", "need v1"], /WAITING needs --to/, "WAITING without the session it waits for"],
    [["taking_over", "acme/widget#1", "--body", "authority: keeper"], /TAKING OVER needs --to/, "TAKING OVER without the session whose scope it takes"],
    [["STATUS", "acme/widget#1", "--to", "not a slug", "--body", "x"], /is not a slug/, "an addressee that is not a slug"],
    [["WAITING", "acme/widget#1", "--on", "acme/widget#2", "--to", "peer", "--body", "need v1\n\nOther side: acme/widget#2"], /writes an 'Other side:' line/, "a body that writes the Other side: line itself"],
  ];
  for (const [argv, re, what] of refusals) {
    const before = posts.length;
    r = await cli(["comment", ...argv, ...idArgs]);
    expect(r.code === 5 && re.test(r.err) && posts.length === before, `comment refuses ${what} and posts nothing (exit 5)`);
  }
  // The TAKING OVER authority SET, proven by BEHAVIOUR rather than by the message text: an
  // authority in the set passes end-to-end, and an authority outside it is refused before
  // anything is posted. The refusal arms above match the message; these two fail if the set
  // changes.
  let authBefore = posts.length;
  r = await cli(["comment", "TAKING OVER", "acme/widget#1", "--to", "peer", "--body", "authority: keeper\nthe scope and why", "--dry-run", ...idArgs]);
  expect(r.code === 0 && /^TAKING OVER/.test(r.out), "comment ACCEPTS `authority: keeper` on a TAKING OVER (the keeper's word), exit 0");
  r = await cli(["comment", "TAKING OVER", "acme/widget#1", "--to", "peer", "--body", "authority: operator\nthe scope and why", ...idArgs]);
  expect(r.code === 5 && posts.length === authBefore, "comment REFUSES `authority: operator`, a word outside the closed set, exit 5, posting nothing");
  // a block is ONE act on BOTH threads, each comment naming the other side
  let pairBefore = posts.length;
  r = await cli(["comment", "WAITING", "acme/widget#1", "--on", "acme/widget#2", "--to", "peer", "--body", "need v1 tagged", ...idArgs]);
  expect(
    r.code === 0 && posts.length === pairBefore + 2 &&
      posts.at(-2).startsWith("WAITING\n\nFrom: `slug-x`\nTo: `peer`\n\nneed v1 tagged\n\nOther side: acme/widget#2") &&
      posts.at(-1).startsWith("WAITING\n\nFrom: `slug-x`\nTo: `peer`\n\nneed v1 tagged\n\nOther side: acme/widget#1") &&
      /watch it: node scripts\/gh\/cli\.ts watch --owned --agent slug-x/.test(r.out),
    "comment WAITING --on posts the block on BOTH threads, each naming the other, and prints the watch command",
  );
  r = await cli(["comment", "STATUS", "acme/widget#1", "--body", "posted", ...idArgs]);
  expect(r.code === 0 && /issuecomment-9/.test(r.out) && posts.at(-1)?.startsWith("STATUS\n\nFrom: `slug-x`\n\nposted\n\n*Agent:"), "comment POSTs the coordination comment and prints its URL");
  r = await cli(["comment", "STATUS", "acme/widget#1", "--to", "a", "--to", "b,keeper", "--body", "x", "--dry-run", ...idArgs]);
  expect(r.code === 0 && r.out.startsWith("STATUS\n\nFrom: `slug-x`\nTo: `a`\nTo: `b`\nTo: `keeper`\n\nx\n\n"), "comment writes one To: line per addressee, from repeated --to and from a comma list");
  r = await cli(["comment", "BLOCKS", "acme/widget#1", ...idArgs]);
  expect(r.code === 5 && /invalid verb/.test(r.err), "comment refuses a verb outside the closed set (exit 5)");

  // ── B2. `issue`: all three axes, the remedy, the RCA, the classification and the footer are mandatory ──
  const rcaArgs = [
    "--problem", "expected: the box builds; actual: mkdir fails with exit 1",
    "--mechanism", "the run: step writes before its parent exists",
    "--missed-control", "no check: step probes the parent",
    "--blast-radius", "every box composing candy x",
    "--root-fix", "create the parent in the same step",
    "--evidence", "$ charly box build x\nmkdir: cannot create directory '/opt/x/y': No such file or directory\nexit=1",
    "--spike", "none: reproduced directly by the build above",
  ];
  const issueBase = ["issue", "--repo", "acme/widget", "--title", "a defect", "--category", "category:runtime", "--type", "type:fix", "--basis", "basis:rulebook", "--remedy", "candy/x/charly.yml run: step", "--cited", "C8"];
  const issueArgs = [...issueBase, ...rcaArgs];
  r = await cli([...issueArgs, "--non-blocking", "--dry-run", ...idArgs]);
  expect(
    r.code === 0 &&
      r.out.includes("### Problem statement — expected vs actual\n\nexpected: the box builds") &&
      r.out.includes("### Problem statement — evidence (verified: commands with output, file:line, measurements)\n\n$ charly box build x") &&
      r.out.includes("### Problem statement — classification\n\nNon-blocking") &&
      r.out.includes("### Root cause analysis — mechanism\n\nthe run: step writes") &&
      r.out.includes("### Root cause analysis — missed control\n\nno check: step") &&
      r.out.includes("### Root cause analysis — blast radius\n\nevery box") &&
      r.out.includes("### Root cause analysis — root fix\n\ncreate the parent") &&
      r.out.includes("### Spike\n\nnone: reproduced") &&
      r.out.includes("### Remedy / files the remedy will touch\n\ncandy/x/charly.yml run: step") &&
      r.out.includes("### Cited DESIGN D-id, AGENTS.md rule or outdated file (or none)\n\nC8") &&
      !r.out.includes("### Category") &&
      !r.out.includes("### Type") &&
      !r.out.includes("### Basis") &&
      !r.out.includes("CLAIM") &&
      r.out.trimEnd().endsWith("*Assisted-by: OpenCode M (documentation reviewed)*"),
    "issue --dry-run emits the form's section headings and never repeats the label axes, then the session footer",
  );
  eq(created.length, 0, "issue --dry-run writes nothing");

  // non-blocking: created with both labels, and left UNCLAIMED (no comment, no assignee)
  let postsBefore = posts.length;
  let assignedBefore = assigned.length;
  r = await cli([...issueArgs, "--non-blocking", ...idArgs]);
  expect(
    r.code === 0 && r.out.includes("/issues/7") && created.at(-1)?.labels?.join(",") === "category:runtime,type:fix,basis:rulebook,requires:none" && created.at(-1)?.body?.includes("### Root cause analysis — root fix"),
    "issue --non-blocking POSTs all three axes as labels and the RCA body",
  );
  expect(posts.length === postsBefore && assigned.length === assignedBefore, "issue --non-blocking posts no CLAIM and assigns no one (left for a later session)");

  // requires: the optional multi-valued values go into the label set, and a value without the
  // axis prefix is refused.
  r = await cli([...issueArgs, "--requires", "requires:gpu-nvidia", "--requires", "requires:kvm", "--non-blocking", ...idArgs]);
  expect(
    r.code === 0 &&
      created.at(-1)?.labels?.join(",") === "category:runtime,type:fix,basis:rulebook,requires:gpu-nvidia,requires:kvm",
    "issue --requires posts every selected value",
  );
  r = await cli([...issueArgs, "--requires", "gpu-nvidia", "--non-blocking", ...idArgs]);
  expect(r.code === 5 && /--requires must be 'requires:<value>'/.test(r.err), "issue refuses a --requires without the axis prefix");

  // a label the repo lacks is refused before anything is written: GitHub would create it
  {
    const createdBefore = created.length;
    const missingArgs = issueArgs.map((a) => (a === "basis:rulebook" ? "basis:missing" : a));
    r = await cli([...missingArgs, "--non-blocking", ...idArgs]);
    expect(r.code === 5 && /has no label basis:missing — the wrapper never creates a label/.test(r.err) && created.length === createdBefore,
      "issue refuses a label the repo lacks and creates no issue, so no label is created out of band");
  }

  // blocking: created, then CLAIMED by the filer and assigned to it
  postsBefore = posts.length;
  assignedBefore = assigned.length;
  r = await cli([...issueArgs, "--blocking", ...idArgs]);
  expect(
    r.code === 0 && r.out.includes("/issues/7") && r.out.includes("issuecomment-9") && created.at(-1)?.body?.includes("### Problem statement — classification\n\nBlocking"),
    "issue --blocking creates the issue and prints the CLAIM comment's URL",
  );
  expect(
    posts.length === postsBefore + 1 && posts.at(-1)?.startsWith("CLAIM\n\n") && posts.at(-1)?.includes("*Agent: `slug-x`"),
    "issue --blocking posts a CLAIM with the session footer on the new issue",
  );
  expect(
    assigned.length === assignedBefore + 1 && /\/issues\/7\/assignees$/.test(assigned.at(-1).url) && assigned.at(-1).assignees.join(",") === "tester",
    "issue --blocking assigns the filer on the new issue",
  );

  // the classification is mandatory and exclusive
  r = await cli([...issueArgs, ...idArgs]);
  expect(r.code === 5 && /exactly one of --blocking \| --non-blocking/.test(r.err), "issue refuses without a classification (exit 5)");
  r = await cli([...issueArgs, "--blocking", "--non-blocking", ...idArgs]);
  expect(r.code === 5 && /exactly one of --blocking \| --non-blocking/.test(r.err), "issue refuses both classifications at once (exit 5)");

  // every RCA field is mandatory
  for (const field of ["problem", "mechanism", "missed-control", "blast-radius", "root-fix", "evidence", "spike"]) {
    const argv = [...issueBase, "--non-blocking"];
    for (let i = 0; i < rcaArgs.length; i += 2) if (rcaArgs[i] !== `--${field}`) argv.push(rcaArgs[i], rcaArgs[i + 1]);
    const before = created.length;
    r = await cli([...argv, ...idArgs]);
    expect(
      r.code === 5 && new RegExp(`full, verified RCA.*--${field}`).test(r.err) && created.length === before,
      `issue refuses without --${field} and creates nothing (exit 5)`,
    );
  }

  // evidence must carry an instrument's trace; a hypothesis is refused
  const noTrace = [...issueBase, "--non-blocking", ...rcaArgs.map((v, i) => (rcaArgs[i - 1] === "--evidence" ? "it probably fails because the dir seems missing" : v))];
  r = await cli([...noTrace, ...idArgs]);
  expect(r.code === 5 && /--evidence carries no verified trace/.test(r.err), "issue refuses evidence with no command, output or path:line (exit 5)");
  for (const [trace, label] of [
    ["see candy/x/charly.yml:42", "a path:line reference"],
    ["```\nexit=1\n```", "a fenced block"],
  ]) {
    const argv = [...issueBase, "--non-blocking", ...rcaArgs.map((v, i) => (rcaArgs[i - 1] === "--evidence" ? trace : v)), "--dry-run"];
    r = await cli([...argv, ...idArgs]);
    expect(r.code === 0, `issue accepts evidence carrying ${label}`);
  }

  // --evidence-file reads the pasted output; both forms at once are refused
  const evFile = join(mkdtempSync(join(tmpdir(), "check-gh-tools-ev-")), "evidence.md");
  writeFileSync(evFile, "$ grep -n x a.go\na.go:3: x\n");
  const fileArgv = [...issueBase, "--non-blocking", ...rcaArgs.filter((v, i) => v !== "--evidence" && rcaArgs[i - 1] !== "--evidence"), "--evidence-file", evFile];
  r = await cli([...fileArgv, "--dry-run", ...idArgs]);
  expect(r.code === 0 && r.out.includes("$ grep -n x a.go"), "issue --evidence-file reads the evidence from the file");
  r = await cli([...fileArgv, "--evidence", "$ x", "--dry-run", ...idArgs]);
  expect(r.code === 5 && /--evidence or --evidence-file, not both/.test(r.err), "issue refuses --evidence together with --evidence-file (exit 5)");

  r = await cli(["issue", "--repo", "acme/widget", "--title", "t", "--category", "category:runtime", "--type", "type:fix", "--basis", "basis:behavior", "--non-blocking", ...rcaArgs, ...idArgs]);
  expect(r.code === 5 && /--remedy is required/.test(r.err), "issue refuses without --remedy (exit 5)");
  r = await cli(["issue", "--repo", "acme/widget", "--title", "t", "--category", "runtime", "--type", "type:fix", "--basis", "basis:behavior", "--remedy", "x", "--non-blocking", ...rcaArgs, ...idArgs]);
  expect(r.code === 5 && /must be 'category:<value>'/.test(r.err), "issue refuses a category without its axis prefix (exit 5)");
  r = await cli(["issue", "--repo", "acme/widget", "--title", "reject", "--category", "category:runtime", "--type", "type:fix", "--basis", "basis:behavior", "--remedy", "x", "--non-blocking", ...rcaArgs, ...idArgs]);
  expect(r.code === 5 && /Validation Failed/.test(r.err), "issue surfaces an API label rejection as exit 5 (never a silent create)");
  r = await cli(["issue", "--repo", "acme/widget", "--title", "t", "--category", "category:runtime", "--type", "type:fix", "--remedy", "x", "--non-blocking", ...rcaArgs, ...idArgs]);
  expect(r.code === 5 && /--basis is required/.test(r.err), "issue refuses without --basis, the third axis (exit 5)");
  r = await cli(["issue", "--repo", "acme/widget", "--title", "t", "--category", "category:runtime", "--type", "type:fix", "--basis", "basis:debt", "--remedy", "x", "--cited", "none", "--non-blocking", "--dry-run", ...rcaArgs, ...idArgs]);
  expect(r.code === 0 && !r.out.includes("### Basis"), "issue accepts basis:debt without a citation and never writes the axis into the body");
  r = await cli(["issue", "--repo", "acme/widget", "--title", "t", "--category", "category:runtime", "--type", "type:fix", "--basis", "basis:design", "--remedy", "x", "--cited", "none", "--non-blocking", "--dry-run", ...rcaArgs, ...idArgs]);
  expect(r.code === 0 && !r.out.includes("### Basis"), "the design-basis value is citation-free in the CLI (the label's absence is the filing gate)");
  r = await cli(["issue", "--repo", "acme/widget", "--title", "t", "--category", "category:governance", "--type", "type:fix", "--basis", "basis:rulebook", "--remedy", "x", "--cited", "none", "--non-blocking", ...rcaArgs, ...idArgs]);
  expect(r.code === 5 && /--basis basis:rulebook needs --cited to name an AGENTS.md rule or mandate, or a skill/.test(r.err), "issue refuses basis:rulebook that cites no rule (exit 5)");

  // ── B2. what a session owns, derived from GitHub ─────────────────────────────────
  // Threads as GitHub's search returns them. `mine` is the session under test (slug-x /
  // ses_x); `peer` is another session on the same account.
  const foot = (agent, session) => `*Agent: \`${agent}\` · OpenCode session \`${session}\`*\n*Assisted-by: OpenCode M (documentation reviewed)*`;
  const mineF = foot("slug-x", "ses_x");
  const peerF = foot("peer", "ses_p");
  const cm = (id, body, at = "2026-01-01T00:00:00Z", login = "tester") => ({ databaseId: id, author: { login }, body, createdAt: at });
  const node = (type, number, o = {}) => ({
    __typename: type, number, title: o.title ?? `t${number}`, body: o.body ?? "", state: o.state ?? "OPEN", merged: !!o.merged,
    createdAt: o.createdAt ?? "2026-01-01T00:00:00Z", updatedAt: o.updatedAt ?? new Date().toISOString(), closedAt: o.closedAt ?? null,
    author: { login: "tester" }, repository: { nameWithOwner: "acme/widget" },
    assignees: { nodes: (o.assignees ?? []).map((login) => ({ login })) }, labels: { nodes: (o.labels ?? []).map((name) => ({ name })) },
    comments: { nodes: o.comments ?? [] },
    ...(type === "PullRequest" ? { headRef: o.headRef ? { name: o.headRef } : null, closingIssuesReferences: { nodes: o.closes ?? [] } } : {}),
  });
  const claimed = node("Issue", 10, { assignees: ["tester"], comments: [cm(1, `CLAIM\n\nmine\n\n${mineF}`), cm(2, `STATUS\n\nFrom: \`peer\`\nTo: \`slug-x\`\n\nplease rebase\n\n${peerF}`), cm(11, `STATUS\n\nFrom: \`peer\`\n\nprogress nobody needs to act on\n\n${peerF}`)] });
  const peers = node("Issue", 11, { assignees: ["tester"], comments: [cm(3, `CLAIM\n\ntheirs\n\n${peerF}`)] });
  const handed = node("Issue", 12, { assignees: ["tester"], comments: [cm(4, `CLAIM\n\nx\n\n${mineF}`), cm(5, `HANDING OVER\n\nFrom: \`slug-x\`\nTo: \`peer\`\n\ndone my part\n\n${mineF}`)] });
  const closedBy = node("Issue", 13, { comments: [cm(6, "a human asks a question", "2026-01-01T00:00:00Z", "someone")] });
  const myPr = node("PullRequest", 20, { body: `## Summary\n\n${mineF}`, closes: [closedBy], headRef: "feat/x", comments: [cm(7, `## Review — BLOCK\n\nfix it`, "2026-01-01T00:00:00Z", "github-actions")] });
  const waitedOn = node("PullRequest", 21, { body: `theirs\n\n${peerF}`, comments: [cm(8, `WAITING\n\nneed it\n\nOther side: acme/widget#20\n\n${mineF}`)] });
  const cleared = node("PullRequest", 22, { body: `theirs\n\n${peerF}`, comments: [cm(9, `WAITING\n\nneed it\n\n${mineF}`), cm(10, `CLEARED\n\nlanded\n\n${mineF}`)] });
  const openSet = [claimed, peers, handed, myPr, waitedOn, cleared];
  search = (q) => (/is:merged/.test(q) ? [] : /label:/.test(q) ? [] : openSet);
  const meArgs = ["--agent", "slug-x", "--session", "ses_x"];

  r = await cli(["owned", ...meArgs]);
  const ownedLines = r.out.trim().split("\n");
  expect(
    r.code === 0 &&
      ownedLines.length === 4 &&
      /^OWNED  acme\/widget#10  claimed  /.test(ownedLines[0]) &&
      /^OWNED  acme\/widget#13  closes  /.test(ownedLines[1]) &&
      /^OWNED  acme\/widget#20  pr  /.test(ownedLines[2]) &&
      /^OWNED  acme\/widget#21  waiting  /.test(ownedLines[3]),
    "owned derives the watch set: a claimed issue with no PR, the session's own PR, the issue that PR closes, and a thread it waits on",
  );
  expect(!/#11|#12|#22/.test(r.out), "owned leaves out a peer's claim, a scope this session handed over, and a wait it cleared");
  expect(searches.at(-1) === 'org:opencharly is:open "slug-x" in:body,comments sort:updated-desc', "owned reads the open threads that name this session's slug, in ONE search — the account is shared, so its threads are not the session's");
  r = await cli(["owned", "--check", "acme/widget#20", "acme/widget#10", ...meArgs]);
  expect(r.code === 1 && /^UNWATCHED  acme\/widget#13  closes/m.test(r.out) && /^UNWATCHED  acme\/widget#21  waiting/m.test(r.out) && !/#20 |#10 /.test(r.out),
    "owned --check names every owned item missing from the list and exits 1");
  r = await cli(["owned", "--check", "acme/widget#10", "acme/widget#13", "acme/widget#20", "acme/widget#21", ...meArgs]);
  expect(r.code === 0 && /^OK  all 4 owned/.test(r.out), "owned --check passes when the list covers the owned set");
  r = await cli(["owned"]);
  expect(r.code === 5 && /no session identity/.test(r.err), "owned refuses to guess whose set to derive (exit 5)");
  // A harness that exports its identity must not change that verdict: isolateIdentity drops it.
  process.env.COORD_AGENT = "harness-slug";
  process.env.COORD_MODEL = "Harness Model";
  isolateIdentity();
  r = await cli(["owned"]);
  expect(r.code === 5 && /no session identity/.test(r.err) && process.env.COORD_AGENT === undefined,
    "a harness-exported COORD_AGENT does not reach the identity tests (isolateIdentity drops it)");

  const inboxHome = mkdtempSync(join(tmpdir(), "check-gh-tools-inbox-"));
  const inb = (args) => cli(["inbox", ...args, ...meArgs], { env: { GH_LEDGER_DIR: inboxHome } });
  r = await inb([]);
  const inboxLines = r.out.trim().split("\n");
  expect(
    r.code === 1 && inboxLines.length === 1 && /^TO-YOU  acme\/widget#10  STATUS from peer  \[2\]: please rebase$/.test(inboxLines[0]),
    "inbox lists only the comment addressed To: this session — verb, sender, id and first body line — and exits 1",
  );
  expect(!/progress nobody|a human asks/.test(r.out), "inbox leaves out a comment addressed to nobody: it is read at the wake and needs no answer");
  expect(!/Review — BLOCK/.test(r.out), "inbox leaves the validator's verdict comment to the VERDICT event");
  r = await inb(["--read", "2"]);
  expect(r.code === 0 && /^READ  1 comment\(s\) marked read/.test(r.out), "inbox --read records the comment as read in the ledger");
  r = await inb([]);
  expect(r.code === 0 && /^OK  nothing addressed to this session is waiting/.test(r.out), "a read mark handles an addressed comment without posting anything");
  r = await inb(["--read", "2"]);
  expect(r.code === 0 && /^READ  0 comment\(s\) marked read/.test(r.out), "inbox --read is idempotent");
  rmSync(inboxHome, { recursive: true, force: true });
  const legacy = node("Issue", 10, { assignees: ["tester"], comments: [cm(1, `CLAIM\n\nmine\n\n${mineF}`), cm(12, `WAITING\nto: \`slug-x\`\n\nneed it\n\n${peerF}`)] });
  search = () => [legacy];
  r = await cli(["inbox", ...meArgs]);
  expect(r.code === 1 && /^TO-YOU  acme\/widget#10  WAITING from peer  \[12\]: need it$/m.test(r.out), "inbox reads a one-line `to:` addressee the same way as a `To:` line");
  const listed = node("Issue", 10, { assignees: ["tester"], comments: [cm(1, `CLAIM\n\nmine\n\n${mineF}`), cm(13, `STATUS\n\nto: \`other\`, \`slug-x\`\n\nboth of you\n\n${peerF}`)] });
  search = () => [listed];
  r = await cli(["inbox", ...meArgs]);
  expect(r.code === 1 && /^TO-YOU  acme\/widget#10  STATUS from peer  \[13\]: both of you$/m.test(r.out), "inbox reads a comma list of addressees on one to: line");
  search = () => [node("Issue", 10, { assignees: ["tester"], comments: [cm(1, `CLAIM\n\nmine\n\n${mineF}`), cm(2, `STATUS\n\nFrom: \`peer\`\nTo: \`slug-x\`\n\nq\n\n${peerF}`), cm(3, `STATUS\n\nFrom: \`slug-x\`\nTo: \`peer\`\n\nanswered\n\n${mineF}`)] })];
  r = await cli(["inbox", ...meArgs]);
  expect(r.code === 0 && /^OK  nothing addressed to this session is waiting/.test(r.out), "inbox is empty once this session has answered on the thread");

  // watch --owned arms over the derived set; a watch over named items says what it leaves out
  search = () => openSet;
  scenario = () => ({ merged: true });
  r = await cli(["watch", "--owned", "--interval", "1", "--timeout", "5", ...meArgs]);
  expect(r.code === 0 && /^MERGED/.test(r.out) && ["#10", "#13", "#20", "#21"].every((k) => r.err.includes(`acme/widget${k}`)),
    "watch --owned arms over every owned item");
  r = await cli(["watch", "--interval", "1", "--timeout", "5", "acme/widget#20", ...meArgs]);
  expect(/acme\/widget#10 is owned by this session and is NOT in this watch/.test(r.err), "a watch over named items names each owned item it leaves out");
  // a claimed issue is quiet while its code is written: it must not end the watch at arm
  search = () => [node("Issue", 10, { assignees: ["tester"], updatedAt: "2026-01-01T00:00:00Z", comments: [cm(1, `CLAIM\n\nmine\n\n${mineF}`)] })];
  scenario = () => ({ issue: { state: "OPEN", updatedAt: "2026-01-01T00:00:00Z" } });
  r = await cli(["watch", "--owned", "--interval", "1", "--timeout", "3", ...meArgs]);
  expect(r.code === 4 && /^TIMEOUT/.test(r.out), "watch --owned over a quiet claimed issue waits — its own quiet is not a stall (#1434)");
  // a thread the session HOLDS — it is the blocking side — is its own to clear, never a takeover candidate
  search = () => [node("Issue", 30, { updatedAt: "2026-01-01T00:00:00Z", comments: [cm(1, `HOLDING\n\nFrom: \`slug-x\`\nTo: \`peer\`\n\nmy verify is red\n\nOther side: acme/widget#31\n\n${mineF}`)] })];
  r = await cli(["watch", "--owned", "--interval", "1", "--timeout", "3", ...meArgs]);
  expect(r.code === 4 && /^TIMEOUT/.test(r.out) && !/NEEDS-YOU/.test(r.err), "watch --owned over a quiet thread the session holds waits — its own hold is not a stall");
  r = await cli(["watch", "--interval", "1", "--timeout", "3", "acme/widget#10"]);
  expect(r.code === 0 && /^WAKE {5}acme\/widget#10  state=open/.test(r.out), "the same quiet issue, watched as someone else's, wakes at arm as a takeover candidate");
  r = await cli(["watch", "--events", "merged", "--interval", "1", "--timeout", "3", "acme/widget#10"]);
  expect(r.code === 4, "a watch narrowed to `merged` is not ended by a quiet item (#1434)");
  scenario = () => ({});
  search = () => [];
  r = await cli(["watch", "--owned", ...meArgs]);
  expect(r.code === 5 && /nothing to watch/.test(r.err), "watch --owned with nothing owned and nothing named is refused (exit 5)");
  scenario = () => ({});

  // closeout — what a merged PR of this session still owes
  const stillOpen = node("Issue", 30, { comments: [] });
  const resolvedIssue = node("Issue", 31, { state: "CLOSED", comments: [cm(11, `RESOLVED\n\nmerged in #40\n\n${mineF}`)] });
  // GitHub links an issue a closing keyword precedes even when it closed long before ("the closed #33").
  const closedBefore = node("Issue", 33, { state: "CLOSED", closedAt: "2025-06-01T00:00:00Z" });
  const closedByPr = node("Issue", 34, { state: "CLOSED", closedAt: "2026-02-01T00:00:00Z" });
  const landed = node("PullRequest", 40, { merged: true, state: "MERGED", body: `x\n\n${mineF}`, closes: [stillOpen, resolvedIssue, closedBefore, closedByPr], headRef: "feat/landed" });
  const peerLanded = node("PullRequest", 41, { merged: true, state: "MERGED", body: `x\n\n${peerF}`, closes: [node("Issue", 32, {})], headRef: "feat/peer" });
  search = (q) => (/is:merged/.test(q) ? [landed, peerLanded] : [handed]);
  r = await cli(["closeout", "--check", ...meArgs]);
  expect(
    r.code === 1 &&
      /^CLOSE-OUT  acme\/widget#40  branch-left  remote branch feat\/landed still exists/m.test(r.out) &&
      /^CLOSE-OUT  acme\/widget#30  issue-open  resolved by merged acme\/widget#40 but still open/m.test(r.out) &&
      /^CLOSE-OUT  acme\/widget#30  resolved-missing/m.test(r.out) &&
      /^CLOSE-OUT  acme\/widget#12  still-assigned/m.test(r.out) &&
      /^CLOSE-OUT  acme\/widget#34  resolved-missing/m.test(r.out) &&
      !/#31|#32|#33|#41/.test(r.out) && /charly task prune/.test(r.out),
    "closeout --check names an issue left open, a missing RESOLVED, a remote branch left, and a released issue still assigned — and nothing of a peer's, nor an issue closed before the PR existed",
  );
  expect(/is:pr is:merged "slug-x" in:body merged:>=\d{4}-\d{2}-\d{2}/.test(searches.find((q) => /is:merged/.test(q)) ?? ""), "closeout reads the recently merged pull requests whose body names this session");
  search = (q) => (/is:merged/.test(q) ? [node("PullRequest", 40, { merged: true, state: "MERGED", body: `x\n\n${mineF}`, closes: [resolvedIssue] })] : []);
  r = await cli(["closeout", "--check", ...meArgs]);
  expect(r.code === 0 && /^OK  nothing landed by this session is left open/m.test(r.out), "closeout --check passes once the issue is closed, RESOLVED is posted and the branch is gone");
  r = await cli(["closeout", ...meArgs]);
  expect(r.code === 5 && /read-only/.test(r.err), "closeout without --check is refused: it never changes anything (exit 5)");

  // worklist — a label combination is a work order
  const old = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
  const wl = [
    node("Issue", 50, { createdAt: "2026-01-03T00:00:00Z", title: "ready one" }),
    node("Issue", 51, { createdAt: "2026-01-02T00:00:00Z", title: "live claim", assignees: ["tester"], comments: [cm(12, `CLAIM\n\nx\n\n${peerF}`)] }),
    node("Issue", 52, { createdAt: "2026-01-01T00:00:00Z", title: "stale claim", updatedAt: old, assignees: ["tester"], comments: [cm(13, `CLAIM\n\nx\n\n${peerF}`, old)] }),
    node("Issue", 53, { createdAt: "2026-01-04T00:00:00Z", title: "blocked", assignees: ["tester"], comments: [cm(14, `CLAIM\n\nx\n\n${peerF}`), cm(15, `WAITING\n\nneed y\n\n${peerF}`)] }),
  ];
  search = () => wl;
  r = await cli(["worklist", "--label", "basis:debt", "--label", "type:fix"]);
  const wlLines = r.out.trim().split("\n");
  expect(
    r.code === 0 && wlLines.length === 5 &&
      /^STALE-CLAIM  acme\/widget#52  owner=peer/.test(wlLines[0]) &&
      /^CLAIMED      acme\/widget#51  owner=peer/.test(wlLines[1]) &&
      /^READY        acme\/widget#50  quiet=/.test(wlLines[2]) &&
      /^BLOCKED      acme\/widget#53  owner=peer/.test(wlLines[3]) &&
      wlLines[4] === "4 open: 1 ready · 1 claimed · 1 stale-claim · 1 blocked",
    "worklist classifies a work order — ready, claimed, stale-claim, blocked — oldest first, with counts",
  );
  expect(searches.at(-1) === 'org:opencharly is:issue is:open label:"basis:debt" label:"type:fix" sort:created-asc', "worklist asks for the issues carrying ALL the labels");
  r = await cli(["worklist"]);
  expect(r.code === 5 && /at least one --label/.test(r.err), "worklist without a label is refused (exit 5)");
  const many = Object.assign([node("Issue", 60)], { more: true, total: 999 });
  search = () => many;
  r = await cli(["worklist", "--label", "type:fix"]);
  expect(/read \d+ of 999 matches — the result is INCOMPLETE/.test(r.err), "a search that stops at its page limit says the result is incomplete — never a silent window");

  // worklist --capability — an issue matches iff every requires: value on it is in the declared
  // set; an issue with none and requires:none always match. The values are the taxonomy's.
  search = () => [
    node("Issue", 54, { title: "universal" }),
    node("Issue", 55, { title: "amd64", labels: ["requires:amd64"] }),
    node("Issue", 56, { title: "gpu", labels: ["requires:gpu-nvidia"] }),
    node("Issue", 57, { title: "none", labels: ["requires:none"] }),
  ];
  r = await cli(["worklist", "--label", "type:fix", "--capability", "requires:amd64"]);
  expect(
    r.code === 0 && /#54\b/.test(r.out) && /#55\b/.test(r.out) && /#57\b/.test(r.out) && !/#56\b/.test(r.out),
    "worklist --capability keeps the subset and skips an issue needing hardware the member lacks",
  );
  expect(/^SKIPPED  acme\/widget#56  needs requires:gpu-nvidia/m.test(r.err), "worklist names a skipped issue and the atom it lacks");
  r = await cli(["worklist", "--label", "type:fix", "--capability", "requires:amd64", "--json"]);
  expect(JSON.parse(r.out).find((e) => e.key === "acme/widget#55")?.requires?.join(",") === "requires:amd64", "worklist --json carries each issue's requires set");
  r = await cli(["worklist", "--label", "type:fix", "--capability", "gpu-nvidia"]);
  expect(r.code === 5 && /--capability must be 'requires:<value>'/.test(r.err), "worklist refuses a --capability without the axis prefix");

  // profile --from-doctor — the doctor's hive facts become the requires: labels a member holds.
  const fakeBin = mkdtempSync(join(tmpdir(), "charly-bin-"));
  const fakeCharly = join(fakeBin, "charly");
  writeFileSync(
    fakeCharly,
    `#!/bin/sh\nprintf '%s' '{"hive":{"arch":"amd64","distro":"fedora","gpu":["nvidia"],"devices":["kvm","fuse"],"engines":["podman"],"vm_backends":["libvirt"],"vm":true,"local":true}}'\n`,
  );
  spawnSync("chmod", ["+x", fakeCharly]);
  r = await cli(["profile", "--from-doctor"], { env: { CHARLY_BIN: fakeCharly } });
  const caps = JSON.parse(r.out).capabilities;
  expect(
    r.code === 0 &&
      caps.includes("requires:amd64") && caps.includes("requires:distro-fedora") && caps.includes("requires:gpu-nvidia") &&
      caps.includes("requires:kvm") && caps.includes("requires:podman") && caps.includes("requires:libvirt") &&
      caps.includes("requires:vm") && caps.includes("requires:local") && !caps.includes("requires:fuse"),
    "profile --from-doctor maps the hive facts and emits no unlabeled device word",
  );
  // The WRITE path, not only stdout: the file must have exactly HIVE.cue's #CapabilityProfile
  // shape (`capabilities: [requires: …]`) and read back through the same reader.
  const wrote = join(fakeBin, "written-profile.json");
  r = await cli(["profile", "--from-doctor", "--write", "--profile", wrote], { env: { CHARLY_BIN: fakeCharly } });
  const written = JSON.parse(readFileSync(wrote, "utf8"));
  expect(
    r.code === 0 &&
      Object.keys(written).join(",") === "capabilities" &&
      Array.isArray(written.capabilities) &&
      written.capabilities.includes("requires:distro-fedora") &&
      written.capabilities.every((c) => c.startsWith("requires:")),
    "profile --write writes exactly the #CapabilityProfile shape (capabilities: [requires: …])",
  );
  expect(
    readProfile(wrote).join(",") === written.capabilities.join(","),
    "readProfile reads back the file writeProfile wrote",
  );
  const amdOnly = join(fakeBin, "amd-only.json");
  writeFileSync(amdOnly, JSON.stringify({ capabilities: ["requires:amd64"] }));
  r = await cli(["worklist", "--label", "type:fix", "--profile", amdOnly]);
  expect(r.code === 0 && /#55\b/.test(r.out) && !/#56\b/.test(r.out), "worklist --profile reads the profile file");
  // An EMPTY declared profile is still a filter: only the issues requiring nothing match, and the
  // ones requiring hardware are named. The safety property must hold on this reachable input.
  const emptyProfile = join(fakeBin, "empty-profile.json");
  writeFileSync(emptyProfile, JSON.stringify({ capabilities: [] }));
  r = await cli(["worklist", "--label", "type:fix", "--profile", emptyProfile]);
  expect(
    r.code === 0 && /#54\b/.test(r.out) && /#57\b/.test(r.out) && !/#55\b/.test(r.out) && !/#56\b/.test(r.out),
    "an empty declared profile narrows to the unlabelled and requires:none issues",
  );
  expect(/^SKIPPED  acme\/widget#55  needs requires:amd64/m.test(r.err), "an empty declared profile names the skipped issue");
  r = await cli(["profile", "--from-doctor"], { env: { CHARLY_BIN: join(fakeBin, "missing") } });
  expect(r.code === 5 && /doctor --json.*failed/.test(r.err), "profile --from-doctor fails visibly when charly is absent");

  // stale — READ-ONLY triage CANDIDATES: fixed, superseded/obsolete markers, near-duplicate titles
  const staleOpen = [
    node("Issue", 30, { title: "the widget cache is never invalidated on deploy", body: "superseded by #31" }),
    node("Issue", 31, { title: "the widget cache is never invalidated when a deploy finishes" }),
    node("Issue", 32, { title: "fix the widget cache invalidation on deploy", body: "nothing here" }),
    node("Issue", 33, { title: "an unrelated docs typo", body: "no markers here" }),
    node("Issue", 35, { title: "an old docs pointer in the release note", body: "obsolete — the file it points at no longer exists" }),
  ];
  const linkedIssue = node("Issue", 34, { title: "stale linked", body: "" });
  timelines["acme/widget#34"] = [{ number: 40, mergedAt: "2026-12-01T10:00:00Z" }];
  search = (q) => (/linked:pr/.test(q) ? [linkedIssue] : staleOpen);
  const staleWritesBefore = writes.length;
  r = await cli(["stale", "--org", "acme", "--duplicates"]);
  expect(r.code === 1 && /^FIXED\?\s+acme\/widget#34\s+← acme\/widget#40 \(merged 2026-12-01\)/m.test(r.out),
    "stale names an open issue whose merged cross-referenced PR resolves it — a candidate, never a verdict");
  expect(/^SUPERSEDED\?\s+acme\/widget#30\s+"superseded by #31"/m.test(r.out), "stale reports an explicit supersession marker from the issue body");
  expect(/^OBSOLETE\?\s+acme\/widget#35\s+"obsolete — the file it points at no longer exists"/m.test(r.out),
    "stale reports an explicit obsolete marker from the issue body");
  expect(/^DUPLICATE\?\s+acme\/widget#3[01] ↔ acme\/widget#3[01]\s+score=0\.83 containment=1\.00 shared=5/m.test(r.out),
    "stale --duplicates pairs near-identical titles; a shared title shape alone is never enough");
  expect(/READ-ONLY/.test(r.out) && writes.length === staleWritesBefore,
    "stale is read-only — no REST write and no GraphQL mutation");
  r = await cli(["stale", "--org", "acme", "--json"]);
  const staleJson = JSON.parse(r.out);
  expect(
    r.code === 1 &&
      staleJson.candidates.some((c) => c.kind === "fixed" && c.key === "acme/widget#34") &&
      staleJson.candidates.some((c) => c.kind === "superseded" && c.key === "acme/widget#30") &&
      staleJson.candidates.some((c) => c.kind === "obsolete" && c.key === "acme/widget#35") &&
      staleJson.duplicates.length === 0,
    "stale --json carries all three marker classes; the near-duplicate pass runs only with --duplicates",
  );
  timelines = {};

  // ledger — the session ledger as a file, keyed by the work slug
  {
    // The ledger belongs to the clone that holds the toolset, never to the working directory: a
    // command run from another repository's worktree reaches the same ledger and read marks.
    const home = mkdtempSync(join(tmpdir(), "check-gh-tools-ledgerdir-"));
    const toolset = join(home, "toolset");
    const other = join(home, "other");
    for (const d of [toolset, other]) {
      mkdirSync(d, { recursive: true });
      spawnSync("git", ["init", "-q", d]);
    }
    cpSync(join(root, "scripts/gh/lib/ledger.ts"), join(toolset, "ledger.ts"));
    const probe = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", `import { ledgerDir } from ${JSON.stringify(pathToFileURL(join(toolset, "ledger.ts")).href)}; process.stdout.write(ledgerDir(undefined, {}));`],
      { cwd: other, encoding: "utf8" },
    );
    const want = join(spawnSync("git", ["-C", toolset, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" }).stdout.trim(), "charly-ledger");
    eq(probe.stdout, want, "ledgerDir: the toolset's clone holds the ledger, whatever directory the command runs from");
    rmSync(home, { recursive: true, force: true });
  }
  const ledgerHome = mkdtempSync(join(tmpdir(), "check-gh-tools-ledger-"));
  const led = (args) => cli(["ledger", ...args, ...meArgs], { env: { GH_LEDGER_DIR: ledgerHome } });
  r = await led(["read"]);
  expect(r.code === 0 && /^OK  the ledger holds no open item/.test(r.out), "ledger read on a fresh ledger is empty");
  r = await led(["add", "run the bed on the merged tree"]);
  expect(r.code === 0 && /^OPEN  1  run the bed/.test(r.out), "ledger add appends an open entry");
  // Two plan steps on ONE item are two entries; the same step added twice is one.
  {
    const home = mkdtempSync(join(tmpdir(), "check-gh-tools-ledger-steps-"));
    const step = (args) => cli(["ledger", ...args, ...meArgs], { env: { GH_LEDGER_DIR: home } });
    await step(["add", "phase 1: open the PR", "--item", "o/r#7"]);
    const second = await step(["add", "phase 2: the rulebook switch", "--item", "o/r#7"]);
    await step(["add", "phase 2: the rulebook switch", "--item", "o/r#7"]);
    const all = await step(["read"]);
    expect(/^OPEN  2  o\/r#7  phase 2/.test(second.out) && (all.out.match(/^OPEN /gm) ?? []).length === 2,
      "ledger add keeps two different steps on one item as two entries, and a repeated add as one");
    rmSync(home, { recursive: true, force: true });
  }
  search = () => openSet;
  r = await led(["reconcile"]);
  expect(
    r.code === 0 && ["#10", "#13", "#20", "#21"].every((k) => new RegExp(`^ADDED  \\d+  acme/widget${k}  `, "m").test(r.out)) && /^OPEN  1  run the bed/m.test(r.out),
    "ledger reconcile adds every owned item and keeps what was there — an interruption is an addition",
  );
  r = await led(["reconcile"]);
  expect(r.code === 0 && !/^ADDED/m.test(r.out), "ledger reconcile adds an owned item once");
  r = await led(["done", "1"]);
  expect(r.code === 0 && /^DONE  1/.test(r.out), "ledger done closes an entry by id");
  search = () => [];
  r = await led(["reconcile"]);
  expect(r.code === 0 && /^NOT-OWNED  \d+  acme\/widget#20/m.test(r.out) && /^OPEN  \d+  acme\/widget#20/m.test(r.out),
    "ledger reconcile REPORTS an entry whose item left the owned set and keeps it open: a merged PR still owes its close-out");
  r = await cli(["ledger", "read", "--session", "ses_x"], { env: { GH_LEDGER_DIR: ledgerHome } });
  expect(r.code === 5 && /keyed by the work slug/.test(r.err), "ledger refuses a session with no slug (exit 5)");
  rmSync(ledgerHome, { recursive: true, force: true });

  // session start / stop — the harness's session-start and stop controls
  const hookIn = (args, input, env = {}) =>
    new Promise((done) => {
      const child = spawn(process.execPath, [CLI, "session", ...args], { env: { ...process.env, GH_WATCH_RUNTIME_DIR: runtime, GH_LEDGER_DIR: join(runtime, "ledger"), CLAUDE_CODE_SESSION_ID: "", CLAUDE_CODE_TMPDIR: "", DSH_SESSION_ID: "", ...env } });
      let out = "";
      let err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.on("exit", (code) => done({ code, out, err }));
      child.stdin.end(input);
    });
  const armedFile = join(runtime, `charly-gh-armed-${process.pid}.json`);
  search = (q) => (/is:merged/.test(q) ? [] : openSet);
  r = await hookIn(["start"], JSON.stringify({ session_id: "ses_x" }));
  expect(
    r.code === 0 && /^OWNED  acme\/widget#10  claimed/m.test(r.out) && /^TO-YOU  acme\/widget#10  STATUS from peer/m.test(r.out) &&
      !/acme\/widget#13  /.test(r.out.replace(/^OWNED.*$/gm, "")) &&
      /answer only what asks something of you, then: node scripts\/gh\/cli\.ts inbox --read-all/.test(r.out) &&
      /arm the watcher: node scripts\/gh\/cli\.ts watch --owned/.test(r.out),
    "session start reads the session id from the hook's JSON and prints what the session owns, its inbox and the watch command",
  );
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }));
  expect(r.code === 2 && /1 comment\(s\) addressed to you are not handled/.test(r.err) && /inbox --read-all/.test(r.err) && /owned item\(s\) are not watched \(acme\/widget#10, acme\/widget#13, acme\/widget#20, acme\/widget#21\)/.test(r.err),
    "session stop refuses (exit 2) while a comment addressed to the session is unhandled and owned items are unwatched, naming both commands");
  const quiet = [node("Issue", 10, { assignees: ["tester"], comments: [cm(1, `CLAIM\n\nmine\n\n${mineF}`)] })];
  search = (q) => (/is:merged/.test(q) ? [] : quiet);
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }));
  expect(r.code === 2 && /1 owned item\(s\) are not watched \(acme\/widget#10\)/.test(r.err) && !/addressed to you/.test(r.err), "session stop refuses while a claimed issue is unwatched");
  writeFileSync(armedFile, JSON.stringify(["acme/widget#10"]));
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }));
  expect(r.code === 0 && r.err === "", "session stop allows the stop once a live watcher is armed over everything owned — the session is WAITING");
  writeFileSync(join(runtime, "charly-gh-armed-999999999.json"), JSON.stringify(["acme/widget#10"]));
  rmSync(armedFile);
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }));
  expect(r.code === 2 && !existsSync(join(runtime, "charly-gh-armed-999999999.json")), "a record left by a watcher that is gone covers nothing, and is removed");
  // An --owned watch whose owned set is still being read (a rate limit holds it until GitHub's
  // named reset) records only its marker; the marker covers every owned item.
  writeFileSync(armedFile, JSON.stringify(["owned:session:ses_x"]));
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }));
  expect(r.code === 0 && r.err === "", "session stop counts a live --owned watcher's marker as watching every owned item");
  writeFileSync(armedFile, JSON.stringify(["owned:session:someone-else"]));
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }));
  expect(r.code === 2 && /1 owned item\(s\) are not watched/.test(r.err), "another session's marker covers nothing of this session's");
  rmSync(armedFile);
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x", stop_hook_active: true }));
  expect(r.code === 0, "session stop never refuses a stop that already results from its own refusal — it cannot loop");
  writeFileSync(armedFile, JSON.stringify(["acme/widget#10"]));
  search = (q) => (/is:merged/.test(q) ? [landed] : quiet);
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }), { COORD_AGENT: "slug-x" });
  expect(r.code === 2 && /close-out step\(s\) are open — node scripts\/gh\/cli\.ts closeout --check --agent slug-x/.test(r.err), "session stop refuses while a merged PR's close-out is open");
  rmSync(armedFile);
  r = await hookIn(["stop"], "", {});
  expect(r.code === 0 && /no identity/.test(r.out), "session stop with no identity has nothing to derive and allows the stop");
  r = await hookIn(["stop"], JSON.stringify({ session_id: "ses_x" }), { GITHUB_API_URL: "http://127.0.0.1:1" });
  expect(r.code === 0 && /GitHub could not be read/.test(r.out), "session stop never traps a session when GitHub is unreachable: it says the check did not run");
  // session end — removes the ending session's OWN scratch directory and nothing else
  {
    const tmpRoot = mkdtempSync(join(tmpdir(), "session-end-"));
    const scratchBase = join(tmpRoot, `claude-${process.getuid()}`);
    const mine = "0f1e2d3c-4b5a-4968-8776-655443322110";
    const other = "11111111-2222-4333-8444-555555555555";
    const twice = "99999999-8888-4777-8666-555555555555";
    const mk = (...p) => {
      mkdirSync(join(scratchBase, ...p), { recursive: true });
      writeFileSync(join(scratchBase, ...p, "note.txt"), "x");
    };
    mk("proj-a", mine, "scratchpad");
    mk("proj-a", other, "scratchpad");
    mk("proj-a", twice);
    mk("proj-b", twice);
    const end = (id) => hookIn(["end"], JSON.stringify({ session_id: id }), { TMPDIR: tmpRoot });
    r = await end(mine);
    expect(r.code === 0 && /^session end: removed .*proj-a\/0f1e2d3c-/m.test(r.out) && !existsSync(join(scratchBase, "proj-a", mine)) && existsSync(join(scratchBase, "proj-a", other, "scratchpad", "note.txt")),
      "session end removes the ending session's own scratch directory and leaves another session's untouched");
    rmSync(join(scratchBase, "proj-b"), { recursive: true, force: true });
    r = await end("../proj-a");
    expect(r.code === 0 && existsSync(join(scratchBase, "proj-a", other)), "session end refuses a session id that is not a UUID: it cannot select another directory");
    mk("proj-b", twice);
    r = await end(twice);
    expect(r.code === 0 && existsSync(join(scratchBase, "proj-a", twice)) && existsSync(join(scratchBase, "proj-b", twice)), "session end removes nothing when the session id matches more than one directory");
    // session scratch — reports this session's scratch over the threshold, and only reports
    writeFileSync(join(scratchBase, "proj-a", other, "scratchpad", "blob"), Buffer.alloc(64 * 1024, 1));
    const scratch = (id, over) => hookIn(["scratch", "--over", String(over)], JSON.stringify({ session_id: id }), { TMPDIR: tmpRoot });
    r = await scratch(other, 4096);
    let msg = "";
    try {
      msg = JSON.parse(r.out.trim()).systemMessage ?? "";
    } catch {}
    expect(r.code === 0 && msg.includes(join("proj-a", other)) && /GiB/.test(msg) && existsSync(join(scratchBase, "proj-a", other, "scratchpad", "blob")),
      "session scratch reports a scratch directory over its threshold as hook JSON, and deletes nothing");
    r = await scratch(other, 1024 * 1024 * 1024);
    expect(r.code === 0 && r.out.trim() === "", "session scratch prints nothing for a scratch directory under its threshold");
    // CLAUDE_CODE_TMPDIR moves the harness's temp root, and the session controls follow it
    const moved = mkdtempSync(join(tmpdir(), "session-moved-"));
    mkdirSync(join(moved, `claude-${process.getuid()}`, "proj-c", mine), { recursive: true });
    r = await hookIn(["end"], JSON.stringify({ session_id: mine }), { TMPDIR: tmpRoot, CLAUDE_CODE_TMPDIR: moved });
    expect(r.code === 0 && !existsSync(join(moved, `claude-${process.getuid()}`, "proj-c", mine)), "session end finds the scratch directory under CLAUDE_CODE_TMPDIR when the operator sets it");
    rmSync(moved, { recursive: true, force: true });
    rmSync(tmpRoot, { recursive: true, force: true });
  }
  // a watcher records what it is armed over, and removes the record when it exits
  search = (q) => (/is:merged/.test(q) ? [] : quiet);
  scenario = () => ({ issue: { state: "OPEN", updatedAt: new Date().toISOString() } });
  const armedDuring = [];
  const watching = cli(["watch", "--owned", "--interval", "1", "--timeout", "3", ...meArgs]);
  await new Promise((res) => setTimeout(res, 1500));
  for (const f of readdirSync(runtime)) if (/^charly-gh-armed-\d+\.json$/.test(f)) armedDuring.push(readFileSync(join(runtime, f), "utf8").trim());
  r = await watching;
  expect(armedDuring.includes('["owned:agent:slug-x","owned:session:ses_x","acme/widget#10"]') && !readdirSync(runtime).some((f) => /^charly-gh-armed-/.test(f)),
    "a running --owned watch records the items it is armed over and its owned-set marker, and removes the record on exit");
  scenario = () => ({});
  search = () => [];

  // ── C. the OpenCode binding, in process ──────────────────────────────────────────
  const plugin = (await import(pathToFileURL(join(root, ".opencode/plugins/coord.ts")).href)).default;
  const tools = {};
  await plugin.setup({
    location: { directory: mkdtempSync(join(tmpdir(), "check-gh-tools-oc-")) },
    tool: { transform: async (cb) => cb({ add: (t) => (tools[t.name] = t) }) },
  });
  expect(!!tools.coord_comment && !!tools.coord_footer && !!tools.coord_watch, "OpenCode registers coord_comment, coord_footer and coord_watch");
  expect(typeof plugin.server === "function" && typeof plugin.id === "string" && plugin.id.length > 0, "the coord definition has an id and BOTH setup() (>=2.0) and server() (1.x)");
  // The declared @opencode-ai/plugin version must carry the ./v2/promise export the
  // bindings type against: the declaration ALWAYS, the installed export when present.
  const pkgPath = join(root, ".opencode/package.json");
  if (!existsSync(pkgPath)) fail(".opencode/package.json is missing (the V2 type pin)");
  else {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    const declared = pkg?.dependencies?.["@opencode-ai/plugin"];
    expect(typeof declared === "string" && declared.length > 0 && pkg?.type === "module", `.opencode/package.json declares @opencode-ai/plugin (${declared}) and type=module`);
    const installed = join(root, ".opencode/node_modules/@opencode-ai/plugin/package.json");
    if (existsSync(installed)) {
      const ip = JSON.parse(readFileSync(installed, "utf8"));
      expect(!!ip?.exports?.["./v2/promise"], `the installed @opencode-ai/plugin ${ip.version} exports ./v2/promise`);
    } else console.log("  SKIP  the installed @opencode-ai/plugin is absent (run `bun install` in .opencode to assert its ./v2/promise export)");
  }
  const ftr = await tools.coord_footer.execute({ agent: "slug-x", model: "M", confidence: "documentation reviewed" }, { sessionID: "ses_live" });
  eq(ftr.content, "*Agent: `slug-x` · OpenCode session `ses_live`*\n*Assisted-by: OpenCode M (documentation reviewed)*", "coord_footer names the live OpenCode session");
  const dry = await tools.coord_comment.execute({ verb: "claim", item: "acme/widget#1", dryRun: true, agent: "a", model: "M", confidence: "documentation reviewed" }, { sessionID: "ses_live" });
  expect(/^CLAIM\n\nFrom: `a`\n\n\*Agent: `a` · OpenCode session `ses_live`\*/.test(dry.content), "coord_comment (dry run) builds the shared comment, From: line included");
  const toDry = await tools.coord_comment.execute({ verb: "status", item: "acme/widget#1", body: "need X", to: ["b", "c"], dryRun: true, agent: "a", model: "M", confidence: "documentation reviewed" }, { sessionID: "ses_live" });
  expect(toDry.content.startsWith("STATUS\n\nFrom: `a`\nTo: `b`\nTo: `c`\n\nneed X\n\n"), "coord_comment writes one To: line per addressee");
  const inline = await tools.coord_comment.execute({ verb: "status", item: "acme/widget#1", body: "**To `b`:** done", dryRun: true, agent: "a", model: "M", confidence: "documentation reviewed" }, { sessionID: "ses_live" });
  expect(/addresses a session inline/.test(inline.content), "coord_comment refuses what the CLI refuses — the same verb checks");

  // The agent slug is DERIVED per session — `<session_v2.slug>-<full session id>` — read
  // through agent-progress's read-only handle against a REAL database file, when no arg,
  // COORD_AGENT or conf names one. The fixture uses the store's real column set, so a
  // missing column cannot be mistaken for "no row" and silently pass the fallback arm.
  {
    const { DatabaseSync } = await import("node:sqlite");
    const dir = mkdtempSync(join(tmpdir(), "check-gh-tools-derive-"));
    const dbPath = join(dir, "opencode.db");
    try {
      const db = new DatabaseSync(dbPath);
      db.exec(`
        CREATE TABLE session_v2 (
          id TEXT PRIMARY KEY, project_id TEXT, workspace_id TEXT, parent_id TEXT,
          slug TEXT, title TEXT, directory TEXT, agent TEXT, model TEXT,
          idle_outcome TEXT, time_created INTEGER, time_updated INTEGER
        );
        CREATE TABLE session_message (
          id TEXT PRIMARY KEY, session_id TEXT, type TEXT, seq INTEGER,
          time_created INTEGER, data TEXT
        );
      `);
      db.prepare("INSERT INTO session_v2 (id,slug,title,parent_id,agent,model,idle_outcome,time_created,time_updated) VALUES (?,?,?,?,?,?,?,?,?)").run(
        "ses_live", "eager-orchid", "derive fixture", null, "general", "m", null, 1, 1,
      );
      db.close();
      const prev = process.env.OPENCODE_DB;
      process.env.OPENCODE_DB = dbPath;
      try {
        const derived = await tools.coord_footer.execute({ model: "M", confidence: "documentation reviewed" }, { sessionID: "ses_live" });
        eq(
          derived.content,
          "*Agent: `eager-orchid-ses_live` · OpenCode session `ses_live`*\n*Assisted-by: OpenCode M (documentation reviewed)*",
          "coord_footer derives `<session slug>-<session id>` when no agent is given",
        );
        const absent = await tools.coord_footer.execute({ model: "M", confidence: "documentation reviewed" }, { sessionID: "ses_absent" });
        expect(/^\*Agent: `ses_absent` ·/.test(absent.content), "coord_footer degrades to the bare session id when the store has no row (never invents a slug)");
        const explicit = await tools.coord_footer.execute({ agent: "work-slug", model: "M", confidence: "documentation reviewed" }, { sessionID: "ses_live" });
        expect(/^\*Agent: `work-slug` ·/.test(explicit.content), "an explicit agent still wins over the derived default");
      } finally {
        if (prev === undefined) delete process.env.OPENCODE_DB;
        else process.env.OPENCODE_DB = prev;
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  process.env.ALLOW_FAST_POLL = "1";
  scenario = () => ({ run: failed, comments: [blockComment("h1")] });
  // The arm is immediate; the 30s bound is the failure path, sized for the verify's and
  // the self-test's load. A 5s bound is red under load for a reason unrelated to the test.
  const w = await tools.coord_watch.execute({ items: ["acme/widget#1"], interval: 1, timeout: 30 }, {});
  expect(/^WAKE {5}acme\/widget#1  state=open  verdict=BLOCK/m.test(w.content), "coord_watch runs the shared engine (a BLOCK at arm wakes)");
  delete process.env.ALLOW_FAST_POLL;

  // ── D. LIVE: the REAL opencode binary, the shared lib, REAL GitHub ─────────────────
  // A throwaway project carries `.opencode/plugins/coord.ts` AND `scripts/gh/` (the
  // binding imports the shared lib by relative path) and NO `marketplace/`, so a pass
  // proves the binding depends on no shell script and no submodule pin. The model's
  // decision to call a tool is stochastic: the load/no-reload assertions are HARD, the
  // tool-call ones live-or-skip.
  const realCredential = hasGithubCredential(REAL_ENV);
  if (process.env.LIVE_OPENCODE !== "1") {
    console.log("  SKIP  live opencode layer (set LIVE_OPENCODE=1 to run the real binary end to end)");
  } else if (spawnSync("sh", ["-c", "command -v opencode"]).status !== 0) {
    fail("LIVE_OPENCODE=1 but no `opencode` binary on PATH");
  } else if (!realCredential) {
    console.log("  SKIP  live opencode layer: no GitHub credential (GITHUB_TOKEN, GH_TOKEN or a logged-in gh) for the real GitHub read");
  } else {
    const proj = mkdtempSync(join(tmpdir(), "check-gh-tools-live-"));
    try {
      mkdirSync(join(proj, ".opencode/plugins"), { recursive: true });
      cpSync(join(root, ".opencode/plugins/coord.ts"), join(proj, ".opencode/plugins/coord.ts"));
      // coord imports the read-only store handle from its sibling plugin (the derived
      // agent slug), so the throwaway project carries that module too.
      cpSync(join(root, ".opencode/plugins/agent-progress.ts"), join(proj, ".opencode/plugins/agent-progress.ts"));
      cpSync(join(root, "scripts/gh"), join(proj, "scripts/gh"), { recursive: true });
      expect(!existsSync(join(proj, "marketplace")), "real opencode: the throwaway project has NO marketplace checkout");
      // The DEFAULT agent with a plain request. A custom "test runner" agent that was told to
      // run a snippet made the model call no tool at all — every run of this layer skipped,
      // so it proved nothing about the tool path (measured; opencharly/opencharly#1170).
      writeFileSync(
        join(proj, ".opencode/coord.conf"),
        "agent=coord-live\nharness=OpenCode\nmodel=DeepSeek V4.1 Flash\nconfidence=documentation reviewed\n",
      );
      spawnSync("git", ["init", "-q"], { cwd: proj });
      const model = process.env.COORD_LIVE_MODEL ?? "ollama-cloud/deepseek-v4-pro";
      const opencode = (snippet) =>
        new Promise((done) => {
          const child = spawn("opencode", ["run", "--standalone", "--auto", "--model", model, snippet], {
            cwd: proj,
            // opencode takes its project directory from PWD, not from the process cwd: with the
            // gate's own PWD inherited, the binding read the umbrella worktree's .opencode/ and
            // never saw the throwaway project's coord.conf (measured).
            env: { ...REAL_ENV, PWD: proj },
          });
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
      for (let attempt = 1; attempt <= 3 && !/tools\.coord_comment\(/.test(text); attempt++) {
        text += await opencode(
          `Call the coord_comment tool with verb "STATUS", item "${LIVE_MERGED_PR}", body "live dry run", dryRun true (it posts nothing), and report the exact text it returns.`,
        );
      }
      if (process.env.COORD_LIVE_DEBUG) writeFileSync(process.env.COORD_LIVE_DEBUG, text);
      expect(!/failed to load plugin|must default export|Cannot find module|ERR_MODULE_NOT_FOUND/i.test(text), "real opencode: the binding and its shared lib loaded (no load error)");
      expect(!/\breload\b/i.test(text), "real opencode: no server reload during coord_comment");
      // PASS / FAIL / SKIP by the one shared judge (layer A tests it): PASS needs the model's own
      // execute trace of the tool AND its expected output — an echoed footer with no call is not a pass.
      const commentVerdict = judgeLiveCall(text, /tools\.coord_comment\(/, /STATUS[\s\S]*\*Agent: `coord-live` · OpenCode session `ses_[A-Za-z0-9]+`\*/);
      if (commentVerdict === "PASS") ok("real opencode: coord_comment (dry run) built the verb and the footer with the LIVE session id");
      else if (commentVerdict === "FAIL") fail("real opencode: coord_comment was called but did not return the verb and the live-session footer");
      else console.log(`  SKIP  real opencode: the model (${model}) did not invoke coord_comment — layers B and C prove the executor`);

      let wtext = "";
      // Retry only while the model has not called the tool at all; once it has, its result decides.
      for (let attempt = 1; attempt <= 3 && !/tools\.coord_watch\(/.test(wtext); attempt++) {
        wtext += await opencode(
          `Call the coord_watch tool with items ["${LIVE_MERGED_PR}"], events "merged", timeout 60, and report the exact line it returns.`,
        );
      }
      expect(!/\breload\b/i.test(wtext), "real opencode: no server reload during coord_watch");
      const watchVerdict = judgeLiveCall(wtext, /tools\.coord_watch\(/, LIVE_MERGED_LINE);
      if (watchVerdict === "PASS") ok("real opencode: coord_watch read REAL GitHub and returned the MERGED wake line");
      else if (watchVerdict === "FAIL") fail(`real opencode: coord_watch was called on ${LIVE_MERGED_PR} but returned no MERGED wake line`);
      else console.log(`  SKIP  real opencode: the model (${model}) did not invoke coord_watch — layers B and C prove the executor`);
    } finally {
      rmSync(proj, { recursive: true, force: true });
    }
  }
} finally {
  server.close();
  rmSync(runtime, { recursive: true, force: true });
}

if (failures) {
  console.error(`check-gh-tools: ${failures} finding(s)`);
  process.exit(1);
}
console.log("check-gh-tools: OK");
process.exit(0);
