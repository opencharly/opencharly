#!/usr/bin/env node
// check-gh-tools.mjs — the gate of the ONE HOP and watcher toolset (`scripts/gh/`) every
// harness uses.
//
// What it proves, each against the SHIPPED code:
//   A. THE CONTRACT, as pure functions of `scripts/gh/lib/`: the item grammar, the event set,
//      the refused poll floor, the verdict classifier (PASS / BLOCK / INCONCLUSIVE / PENDING)
//      read from `pr-validator`'s HOP messages and trusted only from the gate's account, what
//      makes a verdict NEW, HOP's timers, the wake lines, and the identity rules. HOP's grammar
//      and state machine are proven by `hop.test.ts` and `check-hop.mjs`; this layer proves the
//      watcher and the CLI use them.
//   B. THE CLI, end to end, as a real child process against a real local HTTP server that plays
//      GitHub's REST API (`GITHUB_API_URL`), its conditional reads and its quota included:
//        * the watcher: a BLOCK already on the head wakes at arm, and `--no-arm-wake` suppresses
//          it; a REST RE-RUN fires VERDICT; a run completing after arm fires, one in flight does
//          not; BEHIND / DIRTY wake MERGE; a PASS that does not land wakes LANDING; a failing
//          sibling check wakes CHECKS; another session's HOP message — on the PR or an issue it
//          closes — wakes COMMENT, this session's own never does; MERGED at arm, TIMEOUT (4), a
//          sub-floor interval (5), a rate limit (7), a failed initial poll (8), and a second
//          watch of the same items replacing the first (143);
//        * `comment` judges a message against the live thread and posts only a valid one;
//          `issue` writes HOP's issue template with its labels; `header` writes the trailer
//          block, and `header --apply` is the commit-msg hook; `due` derives what needs the
//          session; `worklist` places a work order on its HOP path and narrows it by
//          capability; `grid` reads a wave and what serves it; `profile` keeps the facts of the host the taxonomy labels; the session controls.
//
// Usage: node scripts/check-gh-tools.mjs [--root <dir>] [--self-test] [--fail-fast] [--section <name>] [--broken <file>]
// exit 0 clean · 1 finding

import { contextRows } from "./gh/lib/rules.ts";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inLanes } from "./lib/lanes.mjs";
import { useTempRoot } from "./lib/temp-root.mjs";
import { readProfile } from "./gh/lib/requires.ts";
import { GIT_LOCATION_VARS } from "./gh/lib/sessions.ts";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const rootIdx = argv.indexOf("--root");
const root = rootIdx === -1 ? resolve(here, "..") : resolve(argv[rootIdx + 1]);

// A git hook names its own repository in these variables, and `git -C <dir>` obeys them first: with them
// the cases below would write to that repository. No case and no child gets them.
for (const name of GIT_LOCATION_VARS) delete process.env[name];

// Every temp this gate creates, and every process it spawns, lives under one root removed on
// every exit (scripts/lib/temp-root.mjs).
useTempRoot("check-gh-tools");
// Every case starts the CLI, and a start spends most of its CPU on compiling TypeScript. The children
// share one compile cache, which is keyed by path and content, so a mutated file is compiled anew.
process.env.NODE_COMPILE_CACHE ??= mkdtempSync(join(tmpdir(), "compile-cache-"));

// --fail-fast: exit RED at the first failure. The self-test's mutation arms only have to prove
// the gate goes RED, so they stop there.
// --section <name>: run that section alone. An arm names the one that catches it.
const failFast = argv.includes("--fail-fast");
// --broken <file>: the file an arm broke; the unit suite beside it runs first.
const suiteFirst = argv.includes("--broken") ? join(root, argv[argv.indexOf("--broken") + 1].replace(/\.ts$/, ".test.ts")) : null;
const failed = [];
// The last child the suite ran and how many cases ended since: a red case prints both, because one
// red run is often all the evidence there is. Several cases can judge one run, and a case can judge
// none, so the count helps a reader place the run and does not prove it is the case's own.
let lastRun = null;
let casesSince = 0;
const TAIL = 2000;
const tail = (text) => (text.length > TAIL ? `… ${text.slice(-TAIL)}` : text);
const describeRun = (run, since) =>
  [
    `    last child run, ${since} case(s) earlier: ${run.name}`,
    `    exit ${run.code}${run.signal ? ` (${run.signal})` : ""} after ${run.elapsedMs} ms${run.guardExpired ? ", killed by the test harness guard, not a watcher TIMEOUT" : ""}`,
    `    stdout: ${JSON.stringify(tail(run.out))}`,
    `    stderr: ${JSON.stringify(tail(run.err))}`,
  ].join("\n");
// A red run ends with its failed cases: whoever runs this gate may show only the end of its output.
const endRed = () => {
  console.error(`check-gh-tools: ${failed.length} finding(s)`);
  for (const m of failed) console.error(`  FAILED: ${m}`);
  process.exit(1);
};
const fail = (m) => {
  failed.push(m.length > 160 ? `${m.slice(0, 160)}…` : m);
  console.error(`  FAIL  ${m}`);
  if (lastRun) console.error(describeRun(lastRun, casesSince));
  casesSince += 1;
  if (failFast) endRed();
};
const ok = (m) => {
  console.log(`  PASS  ${m}`);
  casesSince += 1;
};
/**
 * The end of a child: its exit, its output and how long it took, recorded for a red case. It waits
 * for `close`, not `exit`: at `exit` the last output can still be in the pipe, so a run that said the
 * right thing reads as one that did not. The guard bounds that wait too: it closes the pipes, which a
 * descendant of the killed child may still hold.
 */
function settle(child, name, { timeoutMs = 0, onErr = null } = {}) {
  return new Promise((resolveRun) => {
    const started = performance.now();
    const run = { name, out: "", err: "", said: "", guardExpired: false };
    child.stdout?.on("data", (d) => {
      run.out += d;
      run.said += d;
    });
    child.stderr?.on("data", (d) => {
      run.err += d;
      run.said += d;
      onErr?.(run.err);
    });
    const expire = () => {
      run.guardExpired = child.kill("SIGKILL");
      child.stdout?.destroy();
      child.stderr?.destroy();
    };
    const t = timeoutMs ? setTimeout(expire, timeoutMs) : null;
    child.on("close", (code, signal) => {
      clearTimeout(t);
      Object.assign(run, { code: code ?? (signal ? 128 : -1), signal, elapsedMs: Math.round(performance.now() - started) });
      lastRun = run;
      casesSince = 0;
      resolveRun(run);
    });
  });
}
const expect = (cond, m) => (cond ? ok(m) : fail(m));
const eq = (got, want, m) =>
  got === want ? ok(m) : fail(`${m} (want ${JSON.stringify(want)} got ${JSON.stringify(got)})`);

// IMPORT_SPEC is a relative module specifier written in a source file.
const IMPORT_SPEC = /\b(?:from|import)\s*["'](\.{1,2}\/[^"']+)["']|\bimport\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g;

// stageFiles is the toolset the self-test stages: every module reachable through the relative
// imports of scripts/gh/cli.ts and of the test suites the gate runs (scripts/gh/lib/*.test.ts),
// the package manifest, and the repository data files the gate and its tests read by path.
// The module set is READ from the import graph, never kept beside it: an import added to
// cli.ts or a suite is staged without an edit here.
function stageFiles(root) {
  const seen = new Set();
  const queue = [
    "scripts/gh/cli.ts",
    ...readdirSync(join(root, "scripts/gh/lib"))
      .filter((f) => f.endsWith(".test.ts"))
      .map((f) => `scripts/gh/lib/${f}`),
  ];
  while (queue.length) {
    const rel = queue.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const text = readFileSync(join(root, rel), "utf8");
    for (const m of text.matchAll(IMPORT_SPEC)) {
      const target = join(dirname(rel), m[1] ?? m[2]);
      if (target.startsWith("scripts/gh/")) queue.push(target);
    }
  }
  seen.add("scripts/gh/package.json");
  for (const data of [
    // grid.test.ts reads the pinned set and the class table it must cover.
    ".gitmodules",
    "ORG.md",
    // pr-check vets HOP.cue's shapes with the pinned CUE binary.
    "HOP.cue",
    "scripts/design-cue.sh",
    // The cases of the push gate and of the update round run the hooks as the harness and git do.
    ".claude/hooks/pre-push-gate.sh",
    ".claude/hooks/gitcmd.py",
    "hooks/pr-check-push",
    // rules.test.ts reads what the validator is given: the table, the prompt and every file it names.
    "scripts/gh/validator/prompt.md",
    "scripts/gh/validator/context.tsv",
    ...contextRows(readFileSync(join(root, "scripts/gh/validator/context.tsv"), "utf8")).map((r) => r.path).filter((p) => !p.startsWith("<")),
  ]) seen.add(data);
  return [...seen].sort();
}

// ── --self-test: stage the toolset, mutate one rule at a time, the gate must go RED ─────
if (argv.includes("--self-test")) {
  const files = stageFiles(root);
  const original = new Map(files.map((p) => [p, readFileSync(join(root, p), "utf8")]));
  const W = "scripts/gh/lib/watch.ts";
  const H = "scripts/gh/lib/hop.ts";
  const A = "scripts/gh/lib/author.ts";
  const O = "scripts/gh/lib/owned.ts";
  const TH = "scripts/gh/lib/thread.ts";
  const CLI = "scripts/gh/cli.ts";
  const P = "scripts/gh/lib/prcheck.ts";
  const G = "scripts/gh/lib/guidance.ts";
  const R = "scripts/gh/lib/rules.ts";
  const SE = "scripts/gh/lib/sessions.ts";
  // An arm: its name, the section that catches it, the file it breaks, and how.
  const mutations = [
    ["a retry-after is not read", "watcher", "scripts/gh/lib/github.ts", (s) => s.replace('res.headers.has("retry-after")\n    ? now', 'false\n    ? now')],
    ["a read does not name the answer it has", "watcher", "scripts/gh/lib/github.ts", (s) => s.replace('if (kept) headers["If-None-Match"] = kept.etag;', "")],
    ["a session control waits out an outage", "session", CLI, (s) => s.replace("readDue(flags, me, err, { once: true })", "readDue(flags, me, err)")],
    ["an answer is never kept", "watcher", "scripts/gh/lib/github.ts", (s) => s.replace("await keepAnswer(file, { etag, body });", "")],
    ["a filed issue owes a close", "due", "scripts/gh/lib/owned.ts", (s) => s.replace("if (filed.has(issue.key)) continue;", "")],
    ["a network error drops its cause", "comment", "scripts/gh/lib/github.ts", (s) => s.replace('const why = [err?.cause?.code, err?.cause?.message].filter(Boolean).join(" ");', 'const why = "";')],
    ["a failed read leaves the other lanes reading", "contract", TH, (s) => s.replace("next = list.length;", "")],
    ["charly sweeps the watcher's lock", "contract", "scripts/gh/lib/lock.ts", (s) => s.replace("`gh-watch-lock-", "`charly-gh-watch-lock-")],
    ["charly sweeps the watcher's record", "contract", "scripts/gh/lib/lock.ts", (s) => s.replaceAll("gh-watch-armed-", "charly-gh-watch-armed-")],
    ["a missing token sends anonymous requests", "watcher", "scripts/gh/lib/github.ts", (s) => s.replace("if (!cachedToken) throw", "if (false) throw")],
    // the session records
    ["a hook's GIT_DIR moves the session records", "contract", SE, (s) => s.replace(", env: foreignRepoEnv(env) }).trim();", " }).trim();")],
    // the watcher
    ["a re-run is invisible (#628)", "contract", W, (s) => s.replace("if (cur.checkRunId !== seed.checkRunId) return true;", "")],
    ["the floor is clamped, not refused", "contract", W, (s) => s.replace("throw new UsageError(`interval ${n}s is below", "return POLL_FLOOR; throw new UsageError(`interval ${n}s is below")],
    ["a red check with no verdict reads as BLOCK", "contract", W, (s) => s.replace('return "UNJUDGED";', 'return "BLOCK";')],
    ["a red check with no verdict does not need its author at arm", "contract", W, (s) => s.replace(' || cls === "UNJUDGED")) return true;', ")) return true;")],
    ["INCONCLUSIVE reads as BLOCK", "contract", W, (s) => s.replace('return c.msg.verb === "RCA" ? "INCONCLUSIVE" : "";', 'return "";')],
    ["a verdict from another account counts", "contract", W, (s) => s.replace("if (!c.login.startsWith(VALIDATOR_AUTHOR)) return \"\";", "")],
    ["the verdict ignores its head", "watcher", W, (s) => s.replace(".filter((c) => c.head === s.headOid)", "")],
    ["a gate heading that is not a HOP message is read as a verdict", "contract", W, (s) => s.replace('if (!c.msg || c.msg.from !== VALIDATOR) return "";', 'if (!c.msg) return /BLOCK/.test(c.first) ? "BLOCK" : ""; if (c.msg.from !== VALIDATOR) return "";')],
    ["an in-flight run fires", "contract", W, (s) => s.replace('if (cls === "PENDING" || cls === "NONE") return false;', 'if (cls === "NONE") return false;')],
    ["--no-arm-wake ignored", "watcher", W, (s) => s.replace("opts.armWake !== false &&", "true &&")],
    ["a named reset is not waited out", "watcher", W, (s) => s.replace("if (err.resetAt <= 0 || left > MAX_RESET_WAIT_S) return false;", "return false;")],
    ["the deadline waits a whole interval", "watcher", W, (s) => s.replace("Math.max(0, Math.min(wait * 1000, leftMs))", "wait * 1000")],
    ["ARM printed only at the end", "watcher", W, (s) => s.replace("opts.onArm?.(reports);", "")],
    ["a BEHIND or DIRTY PR never wakes (#624)", "contract", W, (s) => s.replace('const AUTHOR_MERGE_STATES = new Set(["behind", "dirty"]);', "const AUTHOR_MERGE_STATES = new Set<string>([]);")],
    ["the merge state is never read", "watcher", W, (s) => s.replace("s.mergeState = lower(pr.mergeable_state);", 's.mergeState = "";')],
    ["a failing sibling check is never collected", "watcher", W, (s) => s.replace("s.failingChecks.push(`${c.name}:${conclusion}`);", ";")],
    ["the issues a PR closes are not read", "watcher", W, (s) => s.replace("for (const c of closed.comments) s.commentLog.push(seenComment(closed.key, c));", "")],
    ["this session's own messages wake it", "contract", W, (s) => s.replace("&& !(selfSession && c.session === selfSession)", "")],
    ["an UNKNOWN merge state fires LANDING", "contract", W, (s) => s.replace('if (!cur.mergeState || cur.mergeState === "unknown") return "";', "")],
    ["a PASS that never lands never wakes (#309)", "contract", W, (s) => s.replace("if (opts.nowEpoch - cur.checkCompletedEpoch < opts.landMin * 60) return \"\";", "return \"\";")],
    ["the default is a narrow event set again", "contract", W, (s) => s.replace('export const DEFAULT_EVENTS = EVENT_NAMES.join(",");', 'export const DEFAULT_EVENTS = "verdict,merged,closed";')],
    ["an issue's close reads as a PR's (#1423)", "contract", W, (s) => s.replace('if (isPr) return "closed without merging', 'if (true) return "closed without merging')],
    ["the issue's state reason is never read (#1423)", "contract", TH, (s) => s.replace('String(issue.state_reason ?? "")', '""')],
    ["the arm wake ignores the event selection (#1434)", "contract", W, (s) => s.replace("const wants = (e: WatchEventName) => !opts.events || opts.events.has(e);", "const wants = (_e: WatchEventName) => true;")],
    ["a peer's BLOCK needs this session", "contract", W, (s) => s.replace("const authors = !opts.me || authoredBy(snap, opts.me);", "const authors = true;")],
    ["a new ASK never wakes", "contract", W, (s) => s.replace('if (d.kind === "ask" || d.kind === "relinquish") return d;', "")],
    ["a quiet owner's claim wakes before its stated time", "contract", W, (s) => s.replace("if (d.at <= opts.nowEpoch) return d;", "return d;")],
    // HOP's state machine and attribution
    ["a CLAIM over a live owner counts", "contract", H, (s) => s.replace("if (st.owner && !st.takeovers.some(", "if (false && !st.takeovers.some(")],
    ["a reservation is not honoured", "contract", H, (s) => s.replace("if (!st.owner && st.reservation && st.reservation.to !== m.from) {", "if (false) {")],
    ["another agent claims at the stated time, not Time later", "contract", H, (s) => s.replace("p.at >= k.at + (k.asker === m.from ? 0 : t)", "p.at >= k.at")],
    ["a takeover ASK states no time", "contract", H, (s) => s.replace("utcEpoch(m.takeover) >= p.at + t)", "true)")],
    ["a name that is no slug is recorded", "trailer", CLI, (s) => s.replace("if (name && !isSlug(name)) throw", "if (false) throw")],
    ["a recorded name that is no slug holds its session", "trailer", SE, (s) => s.replace("agent: isSlug(parsed?.agent) ? parsed.agent : undefined", "agent: str(parsed?.agent)")],
    ["a reserved slug is recorded as the session's", "trailer", CLI, (s) => s.replace("const own = agent === KEEPER || agent === VALIDATOR ? (rec.agent ?? \"\") : agent;", "const own = agent;")],
    ["Assisted-by is not checked", "contract", H, (s) => s.replace("if (t[\"Assisted-by\"] !== want) out.push(", "if (false) out.push(")],
    ["the To: table is not checked", "contract", H, (s) => s.replace("const [lo, hi] = m.takeover ? [1, 1] : r.to;", "const [lo, hi] = [0, Infinity];")],
    ["a header may name a session the hooks do not know", "contract", H, (s) => s.replace("return !args.harness || args.harness === own.harness ? own.session : \"\";", "return \"\";")],
    ["a pi child reports its parent's session (#1549)", "contract", H, (s) => s.replace('if ((env.PI_CODING_AGENT === "true" || env.AI_AGENT === "pi") && env.PI_SESSION_ID)', "if (false)")],
    // the grid
    ["the grid counts pull requests as issues", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace("!i.pull_request && ", "")],
    ["the grid reads no wave", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace("i.created_at >= since && ", "")],
    ["the grid takes an issue filed after the wave", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace(" && i.created_at < until", "")],
    ["the grid judges an issue without its pull requests' comments", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace("pr.comments = await commentsOf(pr.repo, pr.number)", "pr.comments = []")],
    ["the grid misses a reopening", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace('timeline.some((e) => e.event === "reopened")', "false")],
    ["the grid judges an issue without its comments", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace("issue.comments = await commentsOf(issue.repo, issue.number);", "")],
    ["a pull request in an unreadable repository ends the grid", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace(" && e.source.issue.repository)", ")")],
    ["the grid counts a BLOCK by another account as the gate's", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace('reviewClassOf({ login: c.author, msg: m }) === "BLOCK"', 'm.verb === "BLOCK"')],
    ["the grid matches a hand-over on the poster's login, not the agent slug", "grid", "scripts/gh/lib/grid.ts", (s) => s.replace("m.to.includes(x.m!.from)", "m.to.includes(x.c.author)")],
    // STATUS and the hives' threads
    ["an ended STATUS is still a membership", "members", H, (s) => s.replace('m.stance !== "away" && m.expiresAt > nowEpoch', 'm.stance !== "away"')],
    ["a reply on a hive's thread is a STATUS", "members", "scripts/gh/lib/members.ts", (s) => s.replace(".filter((c) => !c.parent_id)", "")],
    ["a later discussion of the same title is the hive's", "members", "scripts/gh/lib/members.ts", (s) => s.replace("d.number < kept.number", "d.number > kept.number")],
    ["a GraphQL refusal reads as posted", "members", "scripts/gh/lib/members.ts", (s) => s.replace("res.errors?.length || !res.data", "!res.data")],
    ["a STATUS stands on an issue", "members", CLI, (s) => s.replace('if (verb === "STATUS") throw', "if (false) throw")],
    ["an ended call for help is listed", "members", "scripts/gh/lib/owned.ts", (s) => s.replace("c.expiresAt > nowEpoch && (!proves", "(!proves")],
    ["a call the host cannot prove wakes it", "members", "scripts/gh/lib/owned.ts", (s) => s.replace("provable(e.requires, c, me.proves ?? [])", "true")],
    ["a call for a CLAIM forgets what the issue requires", "members", "scripts/gh/lib/owned.ts", (s) => s.replace('...(c.wants === "CLAIM" ? requires : [])', "")],
    ["a first arm waits over a call that stands", "members", CLI, (s) => s.replace('if (calls.length && flags["no-arm-wake"] !== "1") return EXIT.OK;', "")],
    ["a call names a label that does not exist", "members", CLI, (s) => s.replace('if (verb === "HELP") await refuseUnknownLabels', 'if (false) await refuseUnknownLabels')],
    ["a call for a step it does not take wakes it", "members", "scripts/gh/lib/owned.ts", (s) => s.replace('me.takes?.includes(c.wants === "share" ? "CLAIM" : c.wants)', "true")],
    ["a call is hidden by the requires: of its issue", "members", CLI, (s) => s.replace('filterRequested && flags.calls !== "1"', "filterRequested")],
    ["a waiting session hears no call", "members", W, (s) => s.replace("if (await opts.wanted?.())", "if (false)")],
    ["any session calls for help on an owned issue", "members", H, (s) => s.replace("else if (st.owner && m.from !== st.owner) rule(p, false, `the issue is owned by ${st.owner}, and", "else if (false) rule(p, false, `the issue is owned by ${st.owner}, and")],
    ["a working session waits over nothing", "members", "scripts/gh/lib/members.ts", (s) => s.replace('m.slug === slug && m.stance === "available"', "m.slug === slug")],
    ["a free session's wait does not end with its STATUS", "members", CLI, (s) => s.replace("timeoutSec: wait.sec,", "timeoutSec: 90,")],
    // the derivation
    ["an issue the session owns is not watched", "due", O, (s) => s.replace('.owner === slug) add(t, "claimed");', '.owner === slug) {}')],
    ["a thread that owes the session's answer is not watched", "due", O, (s) => s.replace('.some((d) => d.kind !== "reserved-lapsed" && d.kind !== "claimable")) add(t, "owed");', '.some(() => false)) add(t, "owed");')],
    ["a thread awaiting another's answer is not watched", "due", O, (s) => s.replace('if (awaiting(t, slug, nowEpoch, tMin)) add(t, "awaited");', "")],
    ["the issues an own PR implements are not owned", "due", O, (s) => s.replace('for (const c of t.closes) if (c.state === "open") add(c, "closes");', "")],
    ["a landed PR's open issue owes nothing", "due", O, (s) => s.replace('if (issue.state === "open") out.push(', "if (false) out.push(")],
    ["a remote branch left is ignored", "due", O, (s) => s.replace("if (pr.headBranch) out.push(", "if (false) out.push(")],
    ["a peer's merged PR is judged", "due", O, (s) => s.replace(' || pr.state !== "merged" || !authored(pr, me)) continue;', ' || pr.state !== "merged") continue;')],
    ["the work order is not oldest first", "due", O, (s) => s.replace(" || a.createdEpoch - b.createdEpoch);", " || b.createdEpoch - a.createdEpoch);")],
    ["the judge lets an invalid CLAIM through", "comment", O, (s) => s.replace("if (ruling && !ruling.valid) return { problems:", "if (false) return { problems:")],
    ["a verdict from the PR's author passes", "comment", O, (s) => s.replace("if (PR_VERBS.has(msg.verb) && authored(thread, {", "if (false && authored(thread, {")],
    // the CLI
    ["an --owned watcher's marker does not cover the owned set", "due", CLI, (s) => s.replace("return ownedMarks(me).some((m) => covered.has(m)) ? [] : owned.filter(", "return false ? [] : owned.filter(")],
    ["a watcher that does not exit is not named", "watcher", CLI, (s) => s.replace("if (typeof release === \"number\") {", "if (!release) {")],
    ["a rate limit is not exit 7", "watcher", CLI, (s) => s.replace("      return EXIT.RATE;\n    }\n    if (res.seedError)", "      return EXIT.OK;\n    }\n    if (res.seedError)")],
    ["a silent re-arm hides what already needs the session", "watcher", CLI, (s) => s.replace("if (needs.length) err(", "if (false) err(")],
    ["the stop control ignores unwatched owned items", "session", CLI, (s) => s.replace("const missing = unwatchedOf(state.owned, me);", "const missing: typeof state.owned = [];")],
    ["the stop control ignores what is due", "session", CLI, (s) => s.replace("if (due.length) problems.push(", "if (false) problems.push(")],
    ["the stop control can loop", "session", CLI, (s) => s.replace("if (hook.stop_hook_active === true) return EXIT.OK;", "")],
    ["a session control does not wait for its input", "session", CLI, (s) => s.replace("  const text = await Promise.race([", '  let text = "";\n  try {\n    text = readFileSync(0, "utf8");\n  } catch {}\n  if (deadline) return text ? JSON.parse(text) : {};\n  await Promise.race([')],
    ["a session control waits for its input without a deadline", "session", CLI, (s) => s.replace("        process.stdin.destroy();\n        reject(", "        void (")],
    ["the stop control traps a session when GitHub is down", "session", CLI, (s) => s.replace("      out(why);\n      return EXIT.OK;", "      throw e;")],
    ["the stop control lets a session go whose requests GitHub refuses", "session", CLI, (s) => s.replace("if (!refusedByGitHub(e)) {", "if (true) {")],
    ["the stop control loops on a refusal of GitHub's", "session", CLI, (s) => s.replace('if (action === "start" || hook.stop_hook_active === true) {', 'if (action === "start") {')],
    ["a search names no kind", "due", "scripts/gh/lib/thread.ts", (s) => s.replace("named ? [query] : KINDS.map((kind) => `${query} ${kind}`)", "[query]")],
    ["the CLI drops Node's own options behind a proxy", "watcher", CLI, (s) => s.replace("...process.execArgv, ", "")],
    ["a waiting watch passes over a thread GitHub refuses", "session", CLI, (s) => s.replace("shut.length > 0 || ", "")],
    ["a thread refused at arm ends each wait", "session", CLI, (s) => s.replace("for (const u of open.unread) refused.add(u.key);", "")],
    ["a watch calls refused threads nothing to watch", "session", CLI, (s) => s.replace("refused.size\n", "false\n")],
    ["due passes over a merged pull request GitHub refuses", "due", CLI, (s) => s.replace("[...open.unread, ...merged.unread]", "[...open.unread]")],
    ["due names a refused thread twice", "due", CLI, (s) => s.replace("[...new Map([...open.unread, ...merged.unread].map((u) => [u.key, u])).values()]", "[...open.unread, ...merged.unread]")],
    ["an incomplete work order reads as whole", "due", CLI, (s) => s.replace("if (r.unread.length) err(", "if (false) err(")],
    ["due calls a thread GitHub refuses nothing due", "due", CLI, (s) => s.replace("!unwatched.length && !unread.length", "!unwatched.length")],
    ["due does not say which thread it could not read", "due", CLI, (s) => s.replace("for (const line of notRead(r)) err(line);", "")],
    ["due --check passes over a thread GitHub refuses", "due", CLI, (s) => s.replace("unwatched.length || unread.length)", "unwatched.length)")],
    ["due --owed passes over a thread GitHub refuses", "due", CLI, (s) => s.replace("if (owed) return unread.length ? EXIT.BLOCK : EXIT.OK;", "if (owed) return EXIT.OK;")],
    ["due --owed takes a refusal for an outage", "due", CLI, (s) => s.replace("if (!owed || !refusedByGitHub(e)) throw e;", "throw e;")],
    ["the push hook lets a push go that GitHub's refusal left unjudged", "due", ".claude/hooks/pre-push-gate.sh", (s) => s.replace("if res.returncode == 2:", "if False:")],
    ["session start passes over a thread GitHub refuses", "session", CLI, (s) => s.replace("if (state.unread.length) out(", "if (false) out(")],
    ["the stop control passes over a thread GitHub refuses", "session", CLI, (s) => s.replace("if (state.unread.length) problems", "if (false) problems")],
    ["the CLI ignores the environment's proxy", "watcher", CLI, (s) => s.replace("if ((process.env.HTTPS_PROXY || process.env.https_proxy)", "if (false")],
    ["a watch records nothing", "session", CLI, (s) => s.replace("const forget = recordArmed(its.map((i) => i.key));", "const forget = () => {};")],
    ["a read watch keeps the owned marker", "session", CLI, (s) => s.replace("const forget = recordArmed(its.map((i) => i.key));", "const forget = recordArmed([...marks, ...its.map((i) => i.key)]);")],
    ["a watch never reads its owned set again", "session", CLI, (s) => s.replace("      grow,\n", "")],
    ["pr-check never vets the plan conformance map", "contract", P, (s) => s.replace('const why = vet(map.rows ? "#MapTable" : "#MapOneLine", map);', 'const why = "";')],
    ["pr-check does not say which plan row is wrong", "contract", P, (s) => s.replace('vet(map.rows ? "#MapTable" : "#MapOneLine", map)', 'vet("#PlanConformance", map)')],
    ["pr-check accepts any pasted stat", "contract", P, (s) => s.replace("if (f && f.additions + f.deletions !== Number(m[2]))", "if (false)")],
    ["pr-check asks no SPIKE for its winner", "contract", P, (s) => s.replace("spikes.length && !won.length", "false")],
    ["pr-check never compares the winners", "contract", P, (s) => s.replace("!winners.includes(String(map.winner))", "false")],
    ["pr-check reads no winner in the PLAN", "contract", P, (s) => s.replace("planned.length ? planned : won", "won")],
    ["pr-check reads one winner alone in the PLAN", "contract", P, (s) => s.replace('"Winning candidate");', '"Winning candidate").slice(0, 1);')],
    ["pr-check takes a planned winner without a SPIKE", "contract", P, (s) => s.replace("else if (!own &&", "else if (false &&")],
    ["pr-check forgets a spike in the issue's description", "contract", P, (s) => s.replace("!own && !described", "!own")],
    ["pr-check compares a map only where a SPIKE message won", "contract", P, (s) => s.replace("if (winners.length &&", "if (won.length &&")],
    ["pr-check reads a pasted label", "contract", P, (s) => s.replace("fenced[i] ? [] : (l.match(label)", "false ? [] : (l.match(label)")],
    ["pr-check reads a SPIKE newer than the PLAN", "contract", P, (s) => s.replace("(!st.plan || p.at <= st.plan.at)", "true")],
    ["pr-check never reads the citations", "contract", P, (s) => s.replace("out.push(...citationProblems(", "[].push(...citationProblems(")],
    ["a plan row needs no ID", "contract", "HOP.cue", (s) => s.replace('=~#"\\bD-[A-Z]+-[0-9]+"# & ', "")],
    ["a plan row cites a section number beside its ID", "contract", "HOP.cue", (s) => s.replace(' & =~#"^([^"“§]|"[^"]*"|“[^”]*”)*$"#', "")],
    ["pr-check never checks a section's required lines", "contract", P, (s) => s.replace("if (!lines.some((l) => l.startsWith(p))) out.push", "if (false) out.push")],
    ["pr-check calls an issue it cannot find a missing line", "contract", P, (s) => s.replace("if (!named) out.push(", "if (!f.issue) out.push(")],
    ["pr-check reads only a Closes issue", "contract", P, (s) => s.replace("(?:Closes|Implements)", "(?:Closes)")],
    ["pr-check never reads HOP's notice", "contract", P, (s) => s.replace("if (footerLine(f.body) !== f.footer) out.push(", "if (false) out.push(")],
    ["pr-check accepts a design change beside code", "contract", P, (s) => s.replace("...mixedDesignProblems(f.files, f.repo), ", "")],
    ["pr-check lets a repository without an AGENTS.md pass", "prCheck", P, (s) => s.replace("missing.length && !only ?", "false ?")],
    ["pr-check refuses the change that adds the AGENTS.md", "prCheck", P, (s) => s.replace("missing.length && !only ?", "missing.length ?")],
    ["pr-check lets code pass that uses an archived repository", "prCheck", CLI, (s) => s.replace("changesCode(files) ? await archivedUsed() : []", "[]")],
    ["pr-check reads no go.mod", "prCheck", CLI, (s) => s.replace("/(^|\\/)go\\.mod$/.test(x)", "false")],
    ["pr-check does not read the repository's own DESIGN.md", "prCheck", CLI, (s) => s.replace('ownMain.get("DESIGN.md") ?? ""', '""')],
    ["pr-check judges a design change against its own design", "prCheck", CLI, (s) => s.replace('const design = [await fileAt(UMBRELLA, "DESIGN.md", flags.ref ?? "main"), ownMain.get("DESIGN.md") ?? ""].join("\\n\\n");', 'const design = it ? await fileAt(UMBRELLA, "DESIGN.md", "main") : execFileSync("git", ["-C", flags.worktree, "show", `${head}:DESIGN.md`], { encoding: "utf8" });')],
    ["pr-check before the pull request opens takes the issue from elsewhere", "prCheck", CLI, (s) => s.replace("const named = implementedIssue(bodyText);", 'const named = it ? implementedIssue(bodyText) : "acme/widget#9";')],
    ["pr-check --ref reads main all the same", "prCheckTexts", CLI, (s) => s.replace('"DESIGN.md", flags.ref ?? "main"', '"DESIGN.md", "main"')],
    ["a push of the approved head itself is refused", "contract", P, (s) => s.replace("if (!f.pushed || f.pushed === f.head) return null;", "if (!f.pushed) return null;")],
    ["a skill's sections are not judged", "contract", G, (s) => s.replace("...(sections ? sectionProblems(rel, text) : [])", "")],
    // the validator's rules
    ["the rules are read from the branch, not the commit it names", "rules", CLI, (s) => s.replace("fileAt(UMBRELLA, path, sha)", 'fileAt(UMBRELLA, path, flags.ref ?? "main")')],
    ["the pull request's own rules are read at its head", "rules", CLI, (s) => s.replace("fileAt(repo, own, pull.base.repo.default_branch)", 'fileAt(repo, own, "feat/x")')],
    ["a missing rule file is skipped", "rules", CLI, (s) => s.replace("if (own !== null && e instanceof GhError && e.status === 404) continue;", "if (e instanceof GhError && e.status === 404) continue;")],
    ["a repository with no rules of its own fails", "rules", CLI, (s) => s.replace("if (own !== null && e instanceof GhError && e.status === 404) continue;", "")],
    ["the umbrella's AGENTS.md is given twice", "rules", CLI, (s) => s.replace("if (own !== null && repo === UMBRELLA) continue;", "")],
    ["an empty prompt is accepted", "rules", CLI, (s) => s.replace('if (prompt.trim() === "") throw', "if (false) throw")],
    ["a design change is given the tables only", "rules", CLI, (s) => s.replace("takeRow(row, text, cited, wholeDesign)", "takeRow(row, text, cited, false)")],
    ["the cited sections are not given", "rules", CLI, (s) => s.replace("takeRow(row, text, cited, wholeDesign)", "takeRow(row, text, new Set(), wholeDesign)")],
    ["an empty rule file is accepted", "contract", R, (s) => s.replace('if (text.trim() === "") throw', "if (false) throw")],
    ["a renamed heading drops its rules in silence", "contract", R, (s) => s.replace("if (unused.size) throw", "if (false) throw")],
    ["a change may leave the validator without a rule", "prCheckTexts", CLI, (s) => s.replace("guidance.push(...(await rulesProblems(", "[].push(...(await rulesProblems(")],
    ["an emptied section drops its rules in silence", "contract", R, (s) => s.replace("if (empty.size) throw", "if (false) throw")],
    ["a table row may take nothing", "contract", R, (s) => s.replace("if (!row.take.length) throw", "if (false) throw")],
    ["a second file may overwrite the first", "contract", R, (s) => s.replace("if (names.has(row.file)) throw", "if (false) throw")],
    ["a moved file leaves no trace in GitHub's list", "prCheck", CLI, (s) => s.replace('...(f.status === "renamed" ? { from: f.previous_filename } : {}), ', "")],
    ["a moved file leaves no trace in a local diff", "contract", P, (s) => s.replace("...(paths.length > 1 ? { from: paths[0] } : {}), ", "")],
    ["a file moved out of a guarded place needs no sign-off", "contract", P, (s) => s.replace("const guarded = guardedFiles(f.repo, f.files);", "const guarded = guardedFiles(f.repo, f.files.map((x) => ({ ...x, from: undefined })));")],
    ["an ASK to the keeper makes no head wait", "contract", P, (s) => s.replace("if (!guarded.length && !keeperAsked(f.body, f.prPosts, f.head)) return {};", "if (!guarded.length) return {};")],
    ["an ASK to another agent makes a head wait", "contract", P, (s) => s.replace('p.msg?.verb === "ASK" && p.msg.to.includes(KEEPER) && p.msg.head === head', 'p.msg?.verb === "ASK" && p.msg.head === head')],
    ["an ASK about another head makes a head wait", "contract", P, (s) => s.replace('p.msg.to.includes(KEEPER) && p.msg.head === head', 'p.msg.to.includes(KEEPER)')],
    ["any message to the keeper makes a head wait", "contract", P, (s) => s.replace('p.msg?.verb === "ASK" && p.msg.to.includes(KEEPER) && p.msg.head === head', 'p.msg?.to.includes(KEEPER) && p.msg.head === head')],
    ["anyone's ASK makes a head wait", "contract", P, (s) => s.replace(" && p.msg.from === descriptionAuthor(body)", "")],
    ["an approval on no listed path is voided unnoticed", "contract", P, (s) => s.replace("guardedFiles(f.repo, f.files).length && !keeperAsked(f.body, f.prPosts, f.pushed)) return null;", "guardedFiles(f.repo, f.files).length) return null;")],
    ["an answer on a change that needs no approval stops its next push", "contract", P, (s) => s.replace("  if (!guardedFiles(f.repo, f.files).length && !keeperAsked(f.body, f.prPosts, f.pushed)) return null;\n", "")],
    ["an ASK older than the approval opens the way for a push", "contract", P, (s) => s.replace("keeperAsked(f.body, since, f.head)", "keeperAsked(f.body, f.prPosts, f.head)")],
    ["rules writes into a directory that holds files", "rules", CLI, (s) => s.replace("if (existsSync(flags.out) && readdirSync(flags.out).length) throw", "if (false) throw")],
    ["the repository is named as the caller typed it", "rules", CLI, (s) => s.replace("const repo = pull.base.repo.full_name;", "const repo = `${it.owner}/${it.repo}`;")],
    ["anyone's ANSWER is an approval", "contract", P, (s) => s.replace("p.msg.from === KEEPER && p.msg.head === head);", "p.msg.head === head);")],
    ["an unclosed fence hides the rules after it", "contract", "scripts/gh/lib/markdown.ts", (s) => s.replace("if (open) throw", "if (false) throw")],
    ["an older branch is held to its own table", "contract", R, (s) => s.replace("(changed.includes(path) ? head(path) : main(path))", "head(path)")],
    ["a fence ends at a mark with text", "contract", "scripts/gh/lib/markdown.ts", (s) => s.replace('m[2].trim() === "" && ', "")],
    ["a requirement inside a fence drops in silence", "contract", R, (s) => s.replace("if (id && fenced) throw", "if (false) throw")],
    ["any account's approval reads as the keeper's sign-off", "rules", P, (s) => s.replace("findLast((p) => keepers?.includes(p.login) ?? true)", "findLast(() => true)")],
    ["a second title inside a skill's rules is accepted", "contract", G, (s) => s.replace("l.level === 1 || l.level === 2", "l.level === 2")],
    ["a file drops out of the validator's table", "contract", "scripts/gh/validator/context.tsv", (s) => s.replace(/^HOP\.md\t.*\n/m, "")],
    ["rules drops a second pull request in silence", "rules", CLI, (s) => s.replace("if (pos.length !== 1 || !flags.out) throw", "if (!flags.out) throw")],
    ["rules accepts a flag it does not know", "rules", CLI, (s) => s.replace('onlyFlags(flags, COMMAND_FLAGS["rules"]);', "")],
    ["a sign-off is stated without a keeper set", "rules", CLI, (s) => s.replace("if (!keepers.length) throw", "if (false) throw")],
    ["a sign-off is stated from an unread thread", "rules", CLI, (s) => s.replace("if (!thread) throw new Error(`${it.key} could not be read`);\n  const approval", "const approval")],
    ["rules ignores --body-file", "rules", CLI, (s) => s.replace('const body = flags["body-file"] ? readFileSync(flags["body-file"], "utf8") : (pull.body ?? "");', 'const body = pull.body ?? "";')],
    ["another repository's DESIGN.md reads as the design", "rules", CLI, (s) => s.replace("repo === UMBRELLA && ", "")],
    ["another repository's change is held to the validator's table", "prCheckTexts", CLI, (s) => s.replace("if (repo === UMBRELLA) {", "if (true) {")],
    ["the validator's table is read at main, not at --ref", "prCheckTexts", CLI, (s) => s.replace("return await fileAt(UMBRELLA, path, flags.ref ??", "return await fileAt(UMBRELLA, path, null ??")],
    ["a file the table names and nobody has stops pr-check", "prCheckTexts", CLI, (s) => s.replace("e.status === 404) return null; throw e; }\n    };\n    guidance", "false) return null; throw e; }\n    };\n    guidance")],
    ["a guarded file moved away is not announced", "prCheckTexts", CLI, (s) => s.replace("guardedFiles(repo, files)", "guardedFiles(repo, files.map((f) => ({ ...f, from: undefined })))")],
    ["a description's other fence ends one", "contract", P, (s) => s.replace("fences(lines).fenced.map((f) => !f)", "((o) => lines.map((l) => { const m = /^\\s*(```|~~~)/.test(l); const i = o || m; if (m) o = !o; return !i; }))(false)")],
    ["code moved over the design is a design change", "contract", P, (s) => s.replace("!files.some(isCodeFile)", "!files.some((f) => isCodeFile({ ...f, from: undefined }))")],
    ["a list item's fence is no fence", "contract", "scripts/gh/lib/markdown.ts", (s) => s.replace("(fence ? line : line.replace(", "(true ? line : line.replace(")],
    ["design text moved to another page counts as a design change", "contract", P, (s) => s.replace("pathsOf(files).some(isDesignPath) && !files.some(isCodeFile)", "pathsOf(files).some(isDesignPath)")],
    ["a repository's rules that cannot be read are dropped", "rules", CLI, (s) => s.replace("if (own !== null && e instanceof GhError && e.status === 404) continue;", "if (own !== null) continue;")],
    ["rules ignores --ref", "rules", CLI, (s) => s.replace('commits/${encodeURIComponent(flags.ref ?? "main")}', "commits/main")],
    ["an edited table is not judged", "contract", R, (s) => s.replace("p === RULES_TABLE || ", "")],
    ["main's own fault stops every change", "contract", R, (s) => s.replace("if (!changed.some((p) => p === RULES_TABLE", "if (false && !changed.some((p) => p === RULES_TABLE")],
    ["every path beside a design change lands beside it", "contract", P, (s) => s.replace("const code = files.filter(isCodeFile).flatMap(codePaths);", "const code = pathsOf(files);")],
    ["a heading named inside a taken section ends it", "contract", R, (s) => s.replace("name !== undefined && !taken", "name !== undefined")],
    ["a list marker in a fence ends it", "contract", "scripts/gh/lib/markdown.ts", (s) => s.replace("(fence ? line : line.replace(", "(false ? line : line.replace(")],
    ["only the first hundred files of a pull request are read", "prCheck", CLI, (s) => s.replace("if (part.length < 100) return files;", "return files;")],
    ["a file GitHub does not give reads as missing", "prCheck", CLI, (s) => s.replace("e.status === 404) return false; throw e; }", "true) return false; throw e; }")],
    ["a tilde fence is no fence", "contract", "scripts/gh/lib/markdown.ts", (s) => s.replace("(`{3,}|~{3,})", "(`{3,})")],
    ["pr-check names the repository as it was typed", "prCheck", CLI, (s) => s.replace("if (opened) repo = ", "if (false) repo = ")],
    ["the rules may grow without limit", "contract", R, (s) => s.replace("if (bytes > RULES_BUDGET)", "if (false)")],
    ["the limit counts the design's tables only", "contract", R, (s) => s.replace("return takeRow(row, t, new Set(), true);", "return takeRow(row, t, new Set(), false);")],
    ["the limit counts every file whole", "contract", R, (s) => s.replace("return takeRow(row, t, new Set(), true);", "return t;")],
    ["the limit counts characters, not bytes", "contract", R, (s) => s.replace("bytes += Buffer.byteLength(part(text));", "bytes += part(text).length;")],
    ["the check no longer reads the design's tables", "contract", R, (s) => s.replace("takeRow(row, t, new Set(), false); //", "//")],
    ["pr-check never asks a '!' subject for its breaking-change line", "contract", P, (s) => s.replace("if (breakingSubject(f.title)) {", "if (false) {")],
    // the facts decided before the push and before the model (opencharly/opencharly#2135)
    ["pr-check never reads a filed issue's labels", "contract", P, (s) => s.replace("out.push(...filedProblems(f.filed));", "")],
    ["pr-check never asks for the keeper's sign-off", "contract", P, (s) => s.replace("if (problem) out.push(problem);", "")],
    ["an awaited sign-off passes the gate", "prCheck", CLI, (s) => s.replace("return problems.length ? EXIT.FINDING : awaited ? EXIT.AWAITED : EXIT.OK;", "return problems.length ? EXIT.FINDING : EXIT.OK;")],
    ["an awaited sign-off is a finding", "prCheck", CLI, (s) => s.replace("findings: problems.map(asFinding), awaited }", "findings: [...problems, ...(awaited ? [awaited] : [])].map(asFinding), awaited }")],
    ["a push may void the keeper's approval", "prCheck", P, (s) => s.replace("if (voided) out.push(voided);", "")],
    ["a push never learns the head it replaces", "prCheck", CLI, (s) => s.replace("(await ghJson<{ head: { sha: string } }>(`/repos/${repo}/pulls/${roundKey.num}`)).head.sha", "null")],
    ["the fix of a blocked head needs the keeper's word", "contract", P, (s) => s.replace('if (since.some((p) => p.msg?.verb === "BLOCK" && p.msg.head === f.pushed)) return null;', "")],
    ["an ASK naming the new head changes nothing", "contract", P, (s) => s.replace("if (keeperAsked(f.body, since, f.head)) return null;", "")],
    ["a sign-off on another head counts", "contract", P, (s) => s.replace("p.msg.from === KEEPER && p.msg.head === head);", "p.msg.from === KEEPER);")],
    ["a sign-off from any account counts", "contract", P, (s) => s.replace("if (onHead.length) return { problem", "if (onHead.length) return {}; if (onHead.length) return { problem")],
    ["any ANSWER of the keeper's is a sign-off", "contract", P, (s) => s.replace("p.msg?.stance !== undefined && p.msg.from === KEEPER", "p.msg?.from === KEEPER").replace('if (said?.msg!.stance === "approves") return {};', "if (said) return {};")],
    ["the keeper's no is a sign-off", "contract", P, (s) => s.replace('if (said?.msg!.stance === "approves") return {};', "if (said) return {};")],
    ["the keeper's first decision counts, not the latest", "contract", P, (s) => s.replace("decisionsOf(posts, head).findLast(", "decisionsOf(posts, head).find(")],
    ["anyone withdraws the keeper's sign-off", "contract", P, (s) => s.replace("const said = keeperDecision(f.prPosts, f.head, f.keepers);", "const said = keeperDecision(f.prPosts, f.head, null);")],
    ["a push after the keeper's no is refused", "contract", P, (s) => s.replace('return said?.msg!.stance === "approves" ? said : undefined;', "return said;")],
    ["a decision needs no head", "contract", "scripts/gh/lib/hop.ts", (s) => s.replace('(r.head === "must" || decides) && !m.head', 'r.head === "must" && !m.head')],
    ["an ANSWER takes a SPIKE's stance", "contract", "scripts/gh/lib/hop.ts", (s) => s.replace("((STANCES as Record<string, readonly string[]>)[verb] ?? []).includes(word as string)", "Object.values(STANCES).flat().includes(word as never)")],
    ["a CUE file at the umbrella's root is not guarded", "contract", P, (s) => s.replace("if (repo === UMBRELLA_REPO && /^[^/]+\\.cue$/.test(path)) return true;", "")],
    ["a root Markdown file is not guarded", "contract", P, (s) => s.replace("if (/^[^/]+\\.md$/.test(path)) return true;", "")],
    ["the generated dispatcher is guarded again", "contract", P, (s) => s.replace(' && !(generated && p === "DISPATCHER.md")', "")],
    ["a change that edits the generator beside it needs no sign-off", "contract", P, (s) => s.replace(" && !files.some(editsGenerator)", "")],
    ["a refresh of the sources is guarded", "contract", P, (s) => s.replace(" && movesReleaseTagsOnly(f));", " && false);")],
    ["any change of a project's document passes as a refresh", "contract", P, (s) => s.replace('return side("+") !== "" && side("-") === side("+");', "return true;")],
    ["a document that moved passes as a refresh", "contract", P, (s) => s.replace("if (f.patch === undefined || f.from) return false;", "if (f.patch === undefined) return false;")],
    ["a diff without a line passes as a refresh", "contract", P, (s) => s.replace('return side("+") !== "" && ', "return ")],
    ["a generator from another organization passes as a refresh", "contract", P, (s) => s.replace("(@github\\.com\\/opencharly\\/[", "(@github\\.com\\/[")],
    ["a tag with more behind the release passes as one", "contract", P, (s) => s.replace("(?![\\w.-])/g;", "/g;")],
    ["the header of a local diff is read as a change", "contract", P, (s) => s.replace("f.patch.slice(f.patch.search(/^@@ /m)).split", "f.patch.split")],
    ["a release tag in the generator's own files passes as a refresh", "contract", P, (s) => s.replace("!(/(^|\\/)charly\\.yml$/.test(f.filename) && movesReleaseTagsOnly(f))", "!movesReleaseTagsOnly(f)")],
    ["another repository's DISPATCHER.md is not guarded", "contract", P, (s) => s.replace('repo === "opencharly/marketplace" && !files', "!files")],
    ["pr-check accepts a winning SPIKE with no exit code", "contract", P, (s) => s.replace("if (own && !f.files.every(isDoc) &&", "if (false &&")],
    ["pr-check asks another share's SPIKE for the exit code", "contract", P, (s) => s.replace("won.findLast((p) => spikeWinner(p.msg!.body) === map?.winner)", "won.at(-1)")],
    ["pr-check asks the oldest SPIKE of a winner for the exit code", "contract", P, (s) => s.replace("won.findLast((p) => spikeWinner", "won.find((p) => spikeWinner")],
    ["pr-check takes a winner from a refuting SPIKE", "contract", P, (s) => s.replace('p.msg!.stance === "supports" && spikeWinner', "spikeWinner")],
    ["pr-check judges the umbrella's pages by its own commands", "prCheckTexts", CLI, (s) => s.replace("commandFlagsOf(await readAtHead(CLI_FILE))", "COMMAND_FLAGS")],
    ["a file of any repository adds commands", "prCheckTexts", CLI, (s) => s.replace("repo === UMBRELLA && touched.includes(CLI_FILE)", "touched.includes(CLI_FILE)")],
    ["a branch behind main brings back a command main has removed", "prCheck", CLI, (s) => s.replace(" && touched.includes(CLI_FILE)", "")],
    ["pr-check judges no guidance page", "prCheck", CLI, (s) => s.replace("const problems = [...prProblems(facts, cueVet(cue, schema)), ...signed, ...guidance];", "const problems = [...prProblems(facts, cueVet(cue, schema)), ...signed];")],
    ["pr-check judges a page the change deleted", "prCheck", G, (s) => s.replace("    if (!(await exists(rel))) continue; // deleted by the change: nothing left to judge\n", "")],
    ["pr-check never asks a Markdown change for its cold read", "contract", P, (s) => s.replace("if (md && verification !== null && !verification.some((l) => l.startsWith(\"- Cold read:\"))) {", "if (false) {")],
    ["an .mdx page is not a Markdown documentation page", "contract", P, (s) => s.replace("const MD_PAGE = /\\.mdx?$/i;", "const MD_PAGE = /\\.md$/i;")],
    ["a sub-agent signs as its parent", "trailer", CLI, (s) => s.replace("if (parent && child && child !== parent && child !== KEEPER && child !== VALIDATOR) {", "if (false) {")],
    ["a sub-agent may name any parent", "trailer", CLI, (s) => s.replace("if (rec.agent && rec.agent !== parent) {\n      throw new UsageError(", "if (false) {\n      throw new UsageError(")],
    ["session refuses --model", "trailer", CLI, (s) => s.replace('"session": ["agent", "model", "parent", "session", "org", "over"],', '"session": ["agent", "session", "org", "over"],')],
    ["a command refuses a flag its table lists", "comment", CLI, (s) => s.replace('onlyFlags(flags, COMMAND_FLAGS["comment"]);', 'onlyFlags(flags, COMMAND_FLAGS["comment"].filter((f) => f !== "to"));')],
    ["the guarded notice breaks pr-check --json", "prCheck", CLI, (s) => s.replace("err(`pr-check: this change is guarded", "out(`pr-check: this change is guarded")],
    ["pr sends a description with a finding", "prCheck", CLI, (s) => s.replace("if (judged !== EXIT.OK) {", "if (false) {")],
    ["pr edit judges an update round under the pull request's old title", "prCheck", CLI, (s) => s.replace("local(repo, flags.title || pr.title,", "local(repo, pr.title,")],
    ["pr edit judges a pushed head under the pull request's old title", "prCheck", CLI, (s) => s.replace("const title = flags.title ?? opened!.title;", "const title = opened ? opened.title : flags.title;")],
    ["pr edit takes any other pushed head for an update round", "prCheck", CLI, (s) => s.replace('spawnSync("git", ["-C", top, "merge-base", "--is-ancestor", pr.head.sha, head]).status === 0', "true")],
    ["pr edit takes the pushed head itself for an update round", "prCheck", CLI, (s) => s.replace("pr.head.sha !== head && spawnSync", "spawnSync")],
    ["pr edit labels an update round as not yet opened", "prCheck", CLI, (s) => s.replace("flags.pr ? `${repo}#${flags.pr} (update round: the commits about to be pushed)` : ", "")],
    ["pr edit takes another repository's same-named branch for the worktree's", "prCheck", CLI, (s) => s.replace("judged = repo === own && ", "judged = ")],
    ["pr edit takes another branch for the worktree's", "prCheck", CLI, (s) => s.replace("pr.head.ref === branch && ahead", "ahead")],
    ["pr edit judges an update round against the pushed head", "prCheck", CLI, (s) => s.replace("pr.head.ref === branch && ahead", "false")],
    ["pr edit drops the new title", "prCheck", CLI, (s) => s.replace("...(flags.title ? { title: flags.title } : {})", "")],
    ["pr create opens every pull request into main", "prCheck", CLI, (s) => s.replace("head: branch, base, body", 'head: branch, base: "main", body')],
    ["pr judges every branch against main", "prCheck", CLI, (s) => s.replace('"--base", `origin/${into}`, ', "")],
    ["pr sends what a second read of the file gives", "prCheck", CLI, (s) => s.replace("head: branch, base, body", 'head: branch, base, body: readFileSync(flags["body-file"], "utf8")')],
    ["pr create never opens a draft", "prCheck", CLI, (s) => s.replace('draft: flags.draft === "1" }', "draft: false }")],
    ["the dispatch switch serves a command COMMAND_FLAGS does not name", "contract", CLI, (s) => s.replace('case "grid":', 'case "grids":')],
    ["pr-check --push judges nothing", "prCheck", CLI, (s) => s.replace('if (flags.push === "1") return await prCheckPush(pos[0] ?? "", out, err);', 'if (flags.push === "1") return EXIT.OK;')],
    ["the push hook does not read what is owed", "due", ".claude/hooks/pre-push-gate.sh", (s) => s.replace('"due", "--owed", "--json"', '"parse", "--json"')],
    ["the notice that closed a pull request holds the successor's push", "due", CLI, (s) => s.replace("obligations(res.threads, [], me, now, true)", "obligations(res.threads, [], me, now)")],
    ["a closing notice is never due", "due", O, (s) => s.replace("(push && t.isPr", "(t.isPr")],
    ["the owed read skips the closed threads", "due", O, (s) => s.replace("await searchThreads(`org:${org} is:closed ${addressed} updated:>=${daysBefore(nowEpoch, CLOSED_DAYS)}`, {}, opts),", "{ threads: [], truncated: false, total: 0 },")],
    ["a search GitHub cut short is reported as complete", "due", TH, (s) => s.replace("cutShort ||= r.incomplete_results === true;", "")],
    ["a thread is read by its first page alone", "due", TH, (s) => s.replace("if (got.length < 100) return all;", "return all;")],
    ["a pull request in the merge queue reads as outside it", "watcher", W, (s) => s.replace('=== "added_to_merge_queue";', '=== "";')],
    ["pr-check --push skips the pull request's thread", "prCheck", CLI, (s) => s.replace(', "--pr", String(pr.number)]', "]")],
    ["the push hook judges the platform's notice", "prCheck", CLI, (s) => s.replace("ownText(pr.body)", '(pr.body ?? "")')],
    ["the gate's run overlooks the platform's notice", "prCheck", CLI, (s) => s.replace('(opened!.body ?? "")', "pr!.body")],
    ["an unreadable update-round thread passes", "prCheck", CLI, (s) => s.replace("if (roundKey && !round) throw new Error(`${roundKey.key} could not be read`);", "")],
    ["pr-check --json gives the text form", "prCheck", CLI, (s) => s.replace('if (flags.json === "1") {\n    out(JSON.stringify({ item: what', 'if (false) {\n    out(JSON.stringify({ item: what')],
    ["the CLI exits before its pipe took the output", "comment", CLI, (s) => s.replace('process.stdout.write("", () => process.stderr.write("", () => process.exit(code)))', "process.exit(code)")],
    ["a truncated search is reported as complete", "due", CLI, (s) => s.replace("if (r.truncated) err(", "if (false) err(")],
    ["the third label axis is optional", "issue", CLI, (s) => s.replace('export const AXES = ["category", "type", "basis"] as const;', 'export const AXES = ["category", "type"] as const;')],
    ["a watch never names the owned items it omits", "due", CLI, (s) => s.replace("else for (const m of missing) err(", "else for (const m of [] as typeof missing) err(")],
    ["due --check ignores the armed record", "due", CLI, (s) => s.replace('const unwatched = flags.check === "1" ? unwatchedOf(owned, me) : [];', "const unwatched: typeof owned = [];")],
    ["the hook takes any author", "trailer", CLI, (s) => s.replace("const problems = author ? [author] : applyTrailers(", "const problems = applyTrailers(")],
    ["the hook keeps a foreign signature", "trailer", CLI, (s) => s.replace('const { text } = withoutForeign(readFileSync(file, "utf8"));', 'const text = readFileSync(file, "utf8");')],
    ["the hook takes a signature out in silence", "trailer", CLI, (s) => s.replace("if (taken.length && !problems.length) err(", "if (false) err(")],
    ["an author nobody could judge passes", "trailer", CLI, (s) => s.replace("return `the main branch in this clone does not", "return null && `the main branch in this clone does not")],
    ["a new account cannot commit", "trailer", A, (s) => s.replace("if (!addresses.length || addresses.includes(mine)) return null;", "if (addresses.includes(mine)) return null;")],
    ["pr-check never reads who signs a commit", "prCheck", CLI, (s) => s.replace("...signed, ...guidance];", "...guidance];")],
    ["pr-check judges the commits of an opened pull request", "prCheck", CLI, (s) => s.replace("it ? [] : await signatureProblems(", "await signatureProblems(")],
    ["pr-check judges a person's commits", "prCheck", CLI, (s) => s.replace("harnessSession(process.env).session ? await commitProblems(worktree, range) : []", "await commitProblems(worktree, range)")],
    ["pr-check judges what GitHub has of a branch without a pull request", "prCheck", CLI, (s) => s.replace("pushed: pushed ?? (await pushedTip(repo, flags.worktree))", "pushed")],
    ["an update round judges the pushed head's commits", "prCheck", CLI, (s) => s.replace("pushed: pushed ?? (await pushedTip(repo, flags.worktree))", "pushed: await pushedTip(repo, flags.worktree)")],
    ["what the clone tracks of its remote is judged", "prCheck", A, (s) => s.replace('"--not", "--remotes", ', '"--not", ')],
    ["an update round is judged against main alone", "prCheck", CLI, (s) => s.replace('"--base", `origin/${pr.base.ref}`, ', "")],
    ["a first push is not judged", "prCheck", CLI, (s) => s.replace("if (signed.length) rc = Math.max(rc, EXIT.FINDING);", "")],
    ["a later push judges what GitHub has", "prCheck", CLI, (s) => s.replace("pushed: remoteSha ?? null, tip: localSha", "pushed: null, tip: localSha")],
    ["any commit of the account shows its address", "trailer", A, (s) => s.replace('commits.filter((c) => c.committer?.login === "web-flow").map(', "commits.map(")],
    ["the hook accepts a missing tier", "trailer", CLI, (s) => s.replace("if (!isTier(confidence)) {", "if (false) {")],
    ["the hook keeps a legacy Agent:", "trailer", CLI, (s) => s.replace("for (const k of LEGACY_TRAILERS) {", "for (const k of [] as string[]) {")],
    ["a person's commit gets trailers", "trailer", CLI, (s) => s.replace("if (!harnessSession(process.env).session) return EXIT.OK;", "")],
    ["an issue may carry a label outside the taxonomy", "issue", CLI, (s) => s.replace('  await refuseUnknownLabels(flags.repo.split("/")[0], labels);\n', "")],
    ["an issue file may leave its section empty", "issue", CLI, (s) => s.replace("if (flags[key] && !hasSection(msg.body, heading))", "if (false)")],
    ["an issue without the HOP notice", "issue", CLI, (s) => s.replace("parts.push(`---\\n\\nAll comments on this issue should use [HOP](${SPEC_URL}).`);", "")],
    ["session end keeps the scratch", "session", CLI, (s) => s.replace("    rmSync(dir, { recursive: true, force: true });\n    out(`session end: removed", "    out(`session end: removed")],
    ["session scratch never reports", "session", CLI, (s) => s.replace("if (!dir || bytes <= over) return EXIT.OK;", "return EXIT.OK;")],
    ["session controls ignore CLAUDE_CODE_TMPDIR", "session", CLI, (s) => s.replace("env.CLAUDE_CODE_TMPDIR || tmpdir()", "tmpdir()")],
    ["session end takes any session id", "session", CLI, (s) => s.replace("if (!SESSION_ID.test(sessionId) || !existsSync(base)) return null;", "if (!existsSync(base)) return null;")],
    // the lock and the requires axis
    ["no takeover", "session", "scripts/gh/lib/lock.ts", (s) => s.replace('process.kill(holder, "SIGTERM");', "void holder;")],
    ["a dead watcher's record still covers", "session", "scripts/gh/lib/lock.ts", (s) => s.replace("if (!alive(Number(m[1]))) {\n      rmSync(join(dir, name), { force: true });\n      continue;\n    }", "")],
    ["the watch key ignores the session", "contract", "scripts/gh/lib/lock.ts", (s) => s.replace("[who.agent, who.session, ...watching,", "[who.agent || who.session, ...watching,")],
    ["a profile carries a label the taxonomy does not have", "due", CLI, (s) => s.replace("hostCapabilities().filter((label) => known.has(label))", "hostCapabilities()")],
    ["capability matching ignores a requirement", "due", "scripts/gh/lib/requires.ts", (s) => s.replace("const missing = required.filter((r) => r !== REQUIRES_NONE && !have.has(r));", "const missing = [];")],
  ];
  // Every arm runs its section against its OWN staged copy: each gate run owns its local GitHub (port 0)
  // and its lock directory, so the runs share nothing. Each section an arm names also runs on the
  // unmutated copy: that is green, or an arm that is red there proves nothing.
  const tmp = mkdtempSync(join(tmpdir(), "check-gh-tools-st-"));
  const controls = new Map();
  const stageCopy = (name, file, text) => {
    const dir = join(tmp, String(name).replace(/[^a-z0-9]+/gi, "-"));
    for (const [p, t] of original) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), p === file ? text : t);
    }
    return dir;
  };
  // Node keys a compiled module by its path, so every copy would compile the whole toolset again. A
  // portable cache is keyed by the path from the cache itself: each copy carries the one the
  // unmutated copy has filled, and compiles only the file its mutation broke.
  const CACHE = ".compile-cache";
  const compiled = (dir) => ({ ...process.env, NODE_COMPILE_CACHE: join(dir, CACHE), NODE_COMPILE_CACHE_PORTABLE: "1" });
  // A break that does not load turns every case red and proves nothing about its rule.
  const loads = (dir, path) =>
    new Promise((done) => spawn(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(path)})`], { stdio: "ignore", env: compiled(dir) }).on("close", (code) => done(code === 0)));
  const runGate = (dir, section, file = null) =>
    settle(spawn(process.execPath, [fileURLToPath(import.meta.url), "--root", dir, "--fail-fast", "--section", section, ...(file ? ["--broken", file] : [])], { stdio: ["ignore", "ignore", "pipe"], env: compiled(dir) }), dir);
  const unmutated = stageCopy("unmutated", null, null);
  controls.set("contract", await runGate(unmutated, "contract"));
  const filled = join(tmp, "filled");
  cpSync(join(unmutated, CACHE), filled, { recursive: true });
  const runArm = async ([name, section, file, mutate]) => {
    const mutated = mutate(original.get(file));
    if (mutated === original.get(file)) return { name, applied: false };
    const dir = stageCopy(name, file, mutated);
    cpSync(filled, join(dir, CACHE), { recursive: true });
    if (file.endsWith(".ts") && !(await loads(dir, join(dir, file)))) return { name, loads: false };
    return { ...(await runGate(dir, section, file)), name, section };
  };
  // Why an arm proves nothing about its rule, or null. `control` is its section's run without a mutation.
  const armProblem = (r, control) =>
    r.applied === false ? `mutation '${r.name}' did not APPLY (its anchor is gone)`
    : r.loads === false ? `mutation '${r.name}' does not LOAD, so any case turns red on it`
    : r.code === 0 ? `mutation '${r.name}' did NOT turn the section ${r.section} red`
    : control?.code !== 0 ? `mutation '${r.name}' proves nothing: the section ${r.section} is not GREEN without it`
    : null;
  // A probe is a run that must be refused, and the refusal.
  const green = { code: 0 };
  const red = { name: "probe", section: "contract", code: 1 };
  const probes = [
    ["a mutation that changes nothing", /did not APPLY/, async () => armProblem(await runArm(["probe same", "contract", W, (s) => s]), green)],
    ["a mutation that does not load", /does not LOAD/, async () => armProblem(await runArm(["probe load", "contract", W, (s) => `${s}\n}{`]), green)],
    ["a mutation no case catches", /did NOT turn the section contract red/, async () => armProblem(await runArm(["probe harmless", "contract", W, (s) => `${s}\n// harmless\n`]), green)],
    ["an arm whose section is red without a mutation", /proves nothing/, async () => armProblem(red, { code: 1 })],
    ["an arm whose section never ran without a mutation", /proves nothing/, async () => armProblem(red, undefined)],
    ["a section name that does not exist", /--section takes one of .*, not no-such-section/, async () => {
      const r = await runGate(unmutated, "no-such-section");
      return r.code === 0 ? null : r.err;
    }],
  ];
  const probed = new Array(probes.length);
  const sections = [...new Set(mutations.map(([, section]) => section))];
  const results = new Array(mutations.length);
  await inLanes([
    ...sections.filter((section) => !controls.has(section)).map((section) => async () => void controls.set(section, await runGate(unmutated, section))),
    ...probes.map(([, , probe], i) => async () => void (probed[i] = await probe())),
    ...mutations.map((arm, i) => async () => void (results[i] = await runArm(arm))),
  ]);
  rmSync(tmp, { recursive: true, force: true });
  let stFails = 0;
  for (const [i, [what, refusal]] of probes.entries()) {
    if (refusal.test(probed[i] ?? "")) console.log(`  PASS  the self-test refuses ${what}`);
    else {
      stFails += 1;
      console.error(`  FAIL  the self-test does not refuse ${what}: ${probed[i] ?? "it was accepted"}`);
    }
  }
  for (const [section, run] of controls) {
    if (run.code === 0) console.log(`  PASS  the unmutated staged copy is GREEN: ${section}`);
    else {
      stFails += 1;
      console.error(`  FAIL  the unmutated staged copy is not green: ${section}\n${tail(run.err)}`);
    }
  }
  // A red case of a real gate run says what its child did: this arm makes a rate-limited watch exit 0.
  const evident = results.find((r) => r.name === "a rate limit is not exit 7");
  if (/  FAIL  a rate limit whose reset .*\n    last child run, 0 case\(s\) earlier: watch .*\n    exit 0 after \d+ ms\n    stdout: .*\n    stderr: .*RATE-LIMITED/.test(evident?.err ?? ""))
    console.log("  PASS  a red case prints the child run it judged");
  else {
    stFails += 1;
    console.error(`  FAIL  a red case does not print the child run it judged\n${tail(evident?.err ?? "")}`);
  }
  if (/\ncheck-gh-tools: 1 finding\(s\)\n  FAILED: a rate limit whose reset .*\n$/.test(evident?.err ?? "")) console.log("  PASS  a red run ends with its failed case");
  else {
    stFails += 1;
    console.error(`  FAIL  a red run does not end with its failed case\n${tail(evident?.err ?? "")}`);
  }
  for (const r of results) {
    const problem = armProblem(r, controls.get(r.section));
    if (problem === null) console.log(`  PASS  mutation '${r.name}' is caught`);
    else {
      stFails += 1;
      console.error(`  FAIL  ${problem}`);
    }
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
const T = await lib("thread.ts");
const H = await lib("hop.ts");
const S = await lib("sessions.ts");
const L = await lib("lock.ts");
const CLI = join(root, "scripts/gh/cli.ts");

// A full commit id: HOP's verdicts name one (HOP.md section 2).
const H1 = "a1".repeat(20);
const H2 = "b2".repeat(20);
const h12 = (h) => h.slice(0, 12);
// A message in HOP.md section 2's form, written by the one builder; a SPIKE supports.
const sid = (v) => (/^[a-z]$/.test(v) ? `${v}-bee-${v}` : v === "peer" ? "peer-bee-worker" : v);
const msg = (verb, from, o = {}) =>
  H.buildMessage({ verb, from: sid(from), to: (o.to ?? []).map(sid), head: o.head, stance: verb === "SPIKE" ? (o.stance ?? "supports") : o.stance, takeover: o.takeover, session: o.session, body: o.body ?? "x" });

// ── the local GitHub ───────────────────────────────────────────────────────────────
// A fixture supplies its own harness identity; an outer Codex session is not fixture input. Nor is the
// host's proxy: this GitHub is local, and behind a proxy each child run starts Node twice.
for (const k of Object.keys(process.env)) {
  if (k.startsWith("COORD_") || k === "CODEX_SESSION_ID" || k === "CODEX_THREAD_ID" || /^https?_proxy$/i.test(k)) delete process.env[k];
}
process.env.GITHUB_TOKEN = "test-token";
/**
 * What a scripted item is at its n-th read, by its number; null leaves the number to the fixture threads.
 * Another script starts its count again.
 */
let scenario = null;
let scripted = null;
/** How often each number was read under the script, and the issues its pull request closes. */
const reads = new Map();
const linkedNow = new Set();
/** The workflow runs and check runs of a head, and the rules of the base branch. */
const checksAt = new Map();
let branchRules = [];
/** The issues the repository lists, whatever their thread. */
let filed = [];
/** The hives' discussions, the comments on each, and the GraphQL requests sent for them. */
const hives = [];
const graphql = [];
/** What the hives' discussions answer instead of their list, and a GraphQL answer instead of its own; null when they answer. */
let hivesDown = null;
let graphqlSays = null;
let refuseHivePost = false;
let saidId = 0;
const said = (body, secondsAgo) => ({ id: ++saidId, parent_id: null, user: { login: "tester" }, body, created_at: new Date(Date.now() - secondsAgo * 1000).toISOString() });
/** Every read GitHub would count against the account's hourly quota: one that was not `304 Not Modified`. */
const charged = [];
let search = () => [];
/** The issues whose comments GitHub refuses, as it does in a repository the token has no access to. */
const shut = new Set();
// The closed threads a search for work in flight reads beside the open ones (empty unless a case sets them).
let closedThreads = [];
let thread = null;
/** The umbrella's DESIGN.md as the local GitHub serves it: the rows a description's map cites. */
const designDoc = [
  "| D-DEMO-5 | D-DEMO-5 holds in code: no `sleep` outside the sdk readiness waits, no retry loop, no suppressed error; a gate enforces it. |",
  "| D-DEMO-1 | Comments describe present code; history is the default branch's `git log`. |",
  "| D-DEMO-2 | Live boundaries are tested against the real service or skipped visibly. |",
].join("\n");
/** `main`'s table of the validator's rules, as the local GitHub serves it beside a prompt. */
const rulesTable = "file\tpath\ttake\nDESIGN.md\tDESIGN.md\ttables\n";
/** What the platform of a Claude Code cloud session adds below a text it passes on to GitHub. */
const platformNotice = "\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_";
const contentsReads = [];
/** The open pull requests the local GitHub serves for any `pulls?state=open&head=` read. */
let openPulls = [];
/** Whether the repositories of the local GitHub lack their AGENTS.md on the default branch. */
let noAgentsFile = false;
/** The files the local GitHub serves, by `<owner>/<repo>/<path>?ref=<ref>`, when a case names them. */
let servedFiles = {};
/** The pull requests the local GitHub serves by number (`pulls/<n>`): their title and head. */
let pullsByNumber = {};
/** The files of the pull requests served by number (`pulls/<n>/files`), or null when a case names none. */
let pullFiles = null;
const searches = [];
const posts = [];
const created = [];
/** The branch acme/widget has as its default. */
let defaultBranch = "main";
/** Each pull request opened or edited: where the request went, and its fields. */
const sent = [];
const assigned = [];
const writes = [];
const anonymous = [];
/** The threads the local GitHub holds, by `acme/widget#<n>`: the ones a search returned, and the ones a script made. */
const served = new Map();
const keep = (n) => {
  served.set(`${n.repository?.nameWithOwner ?? "acme/widget"}#${n.number}`, n);
  for (const c of n.closingIssuesReferences?.nodes ?? []) keep(c);
};
/** The thread a case names, with the issues it closes. */
const threadNodes = () => (thread ? [thread, ...(thread.closingIssuesReferences?.nodes ?? [])] : []);
/** A fixture thread as REST gives an issue or a pull request. GitHub derives what a pull request closes from its description. */
function restBody(n) {
  const closes = (n.closingIssuesReferences?.nodes ?? []).map((c) => `Closes #${c.number}`).join("\n");
  if (!closes) return n.body ?? "";
  const footer = (n.body ?? "").search(/\n\nFrom: [^]*$/); // the trailer block stays the last paragraph
  const at = footer === -1 ? (n.body ?? "").length : footer;
  return `${(n.body ?? "").slice(0, at)}\n\n${closes}${(n.body ?? "").slice(at)}`;
}
const restItem = (n) => ({
  number: n.number, title: n.title, body: restBody(n),
  state: String(n.state).toLowerCase() === "open" ? "open" : "closed", state_reason: n.stateReason ?? null,
  user: { login: n.author?.login ?? "" }, created_at: n.createdAt, updated_at: n.updatedAt, closed_at: n.closedAt ?? null,
  labels: (n.labels?.nodes ?? []).map((l) => ({ name: l.name })),
  repository_url: `http://localhost/repos/${n.repository?.nameWithOwner ?? "acme/widget"}`,
  ...(n.__typename === "PullRequest" ? { pull_request: { merged_at: n.merged ? "2026-01-01T00:00:00Z" : null } } : {}),
});
/** The thread a script makes of number `num`: an issue, or a pull request with its merge state and checks. */
function scriptedThread(num, s) {
  if (s.issue) return node("Issue", num, s.issue);
  const lower = (v) => String(v ?? "").toLowerCase();
  const suite = { id: 1 };
  checksAt.set(s.head ?? H1, {
    workflow_runs: [{ name: "charly/pr-validator", check_suite_id: suite.id, status: lower(s.suite ?? "COMPLETED") }],
    check_runs: [
      ...(s.siblings ?? []).map((c, i) => ({ id: 900 + i, name: c.name, status: lower(c.status), conclusion: lower(c.conclusion), check_suite: suite })),
      ...(s.run ? [{ id: s.run.id, name: "validate / validate", status: lower(s.run.status), conclusion: s.run.conclusion ? lower(s.run.conclusion) : null, check_suite: suite,
        started_at: s.run.started ?? "2026-01-01T00:00:00Z", completed_at: s.run.completed ?? (s.run.status === "COMPLETED" ? new Date().toISOString() : null) }] : []),
    ],
  });
  const stamped = (list, from) => list.map((c, i) => ({ databaseId: from + i, createdAt: "2026-01-01T00:00:00Z", ...c, ...(c.id ? { databaseId: c.id } : {}) }));
  for (const l of s.linked ?? []) linkedNow.add(l.number);
  return {
    ...node("PullRequest", num, {
      body: s.prBody, merged: !!s.merged, state: s.merged ? "MERGED" : "OPEN", headOid: s.head, comments: stamped(s.comments ?? [], 100),
      closes: (s.linked ?? []).map((l) => node("Issue", l.number, { comments: stamped(l.comments, 500) })),
    }),
    mergeState: lower(s.mergeState ?? (s.mergeable === "CONFLICTING" ? "DIRTY" : "CLEAN")), autoMerge: !!s.autoMerge, queueEvents: s.queueEvents ?? [],
  };
}
let authorsOnMain = [];
let branchOnGitHub = null;
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const searching = req.url.startsWith("/search/");
    const json = (o, status = 200, headers = {}) => {
      const text = JSON.stringify(o);
      // GitHub gives a read its `ETag`, a search none, and answers a read that names the current one with no body.
      const etag = req.method === "GET" && status === 200 && !searching ? `W/"${createHash("sha256").update(text).digest("hex")}"` : null;
      const same = etag !== null && req.headers["if-none-match"] === etag;
      if (req.method === "GET" && !searching && !same) charged.push(req.url);
      res.writeHead(same ? 304 : status, { "content-type": "application/json", "x-ratelimit-resource": searching ? "search" : "core", "x-ratelimit-remaining": "4999", "x-ratelimit-reset": "1893456000", ...(etag ? { etag } : {}), ...headers });
      res.end(same ? undefined : text);
    };
    // One hourly budget holds every GraphQL query of the account, changed or not: only what REST cannot do
    // spends it, opening a hive's discussion and writing on one.
    if (req.url === "/graphql") {
      const { query, variables: v } = JSON.parse(body);
      graphql.push(query.match(/createDiscussion|addDiscussionComment|discussionCategories/)?.[0] ?? "other");
      if (graphqlSays) return json(graphqlSays);
      if (graphql.at(-1) === "discussionCategories") return json({ data: { repository: { id: "R", discussionCategories: { nodes: [{ id: "C", name: "General" }] } } } });
      if (graphql.at(-1) === "createDiscussion") {
        hives.push({ number: 90 + hives.length, title: v.title, node_id: `D${hives.length}`, html_url: "https://github.com/d", comments: [] });
        return json({ data: { createDiscussion: { discussion: { number: hives.at(-1).number, id: hives.at(-1).node_id, url: "https://github.com/d" } } } });
      }
      if (graphql.at(-1) === "addDiscussionComment") {
        if (refuseHivePost) return json({ data: { addDiscussionComment: null }, errors: [{ message: "Resource not accessible" }] });
        hives.find((h) => h.node_id === v.id).comments.push(said(v.body, 0));
        return json({ data: { addDiscussionComment: { comment: { url: "https://github.com/d#discussioncomment-1" } } } });
      }
      fail(`a command sent a GraphQL request: ${body.slice(0, 200)}`);
    }
    if (req.method === "GET" && /^\/repos\/opencharly\/opencharly\/discussions(\/|\?)/.test(req.url)) {
      if (hivesDown) return json(hivesDown.body, hivesDown.http, hivesDown.headers);
      const of = req.url.match(/discussions\/(\d+)\/comments\?/)?.[1];
      return json(of ? hives.find((h) => String(h.number) === of).comments : hives.map(({ comments: _c, ...h }) => h));
    }
    if (!req.headers.authorization) anonymous.push(req.url);
    if (shut.has(Number(req.url.match(/\/issues\/(\d+)\/comments\?/)?.[1]))) return json({ message: "not enabled for this session" }, 403);
    if (req.method === "GET" && /\/contents\//.test(req.url)) contentsReads.push(req.url);
    if (req.method !== "GET") writes.push(`${req.method} ${req.url}`);
    if (req.method === "GET" && req.url.startsWith("/search/issues?")) {
      const qs = new URLSearchParams(req.url.slice("/search/issues?".length));
      const q = qs.get("q") ?? "";
      searches.push(q);
      // GitHub refuses a search without a kind to an app's token.
      const kind = q.match(/(?:^| )is:(issue|pr)(?= |$)/)?.[1];
      if (!kind) return json({ message: "Query must include 'is:issue' or 'is:pull-request'" }, 422);
      const found = /\bis:closed\b/.test(q) ? closedThreads : search(q);
      if (found.http) return json(found.body ?? {}, found.http, found.headers ?? {});
      found.forEach(keep);
      const nodes = Object.assign(found.filter((n) => (n.__typename === "PullRequest") === (kind === "pr")), { total: found.total, incomplete: found.incomplete });
      const page = Number(qs.get("page"));
      const per = Number(qs.get("per_page"));
      return json({ total_count: nodes.total ?? nodes.length, incomplete_results: !!nodes.incomplete, items: nodes.slice((page - 1) * per, page * per).map(restItem) });
    }
    if (/\/issues\/\d+\/assignees$/.test(req.url)) {
      assigned.push({ method: req.method, url: req.url, assignees: JSON.parse(body).assignees });
      return json({}, req.method === "POST" ? 201 : 200);
    }
    if (req.method === "POST" && /\/comments$/.test(req.url)) {
      posts.push(JSON.parse(body).body);
      return json({ html_url: "https://github.com/acme/widget/issues/1#issuecomment-9" }, 201);
    }
    if ((req.method === "POST" && /\/pulls$/.test(req.url)) || (req.method === "PATCH" && /\/pulls\/\d+$/.test(req.url))) {
      sent.push({ to: `${req.method} ${req.url}`, ...JSON.parse(body) });
      return json({ html_url: "https://github.com/acme/widget/pull/12" }, req.method === "POST" ? 201 : 200);
    }
    if (req.method === "POST" && /\/issues$/.test(req.url)) {
      const payload = JSON.parse(body);
      created.push(payload);
      if (payload.title === "reject") return json({ message: "Validation Failed", errors: [{ resource: "Issue", field: "labels" }] }, 422);
      return json({ html_url: "https://github.com/acme/widget/issues/7", number: 7 }, 201);
    }
    // The org's label taxonomy: the closed set the labels of an issue and of a work order are judged against.
    if (req.method === "GET" && /^\/repos\/[^/]+\/\.github\/contents\/labels\/taxonomy\.json$/.test(req.url)) {
      const tax = {
        labels: ["basis:debt", "basis:behavior", "basis:missing", "type:fix", "category:runtime", "requires:kvm", "requires:podman", "requires:amd64", "requires:arm64", "hive:deploy", "hive:security"].map((name) => ({ name })),
        retired: [{ name: "bug", replacement: "type:fix", reason: "Retired: renamed." }, { name: "basis:old", replacement: null, reason: "Retired: split into behavior and debt." }],
      };
      return json({ content: Buffer.from(JSON.stringify(tax)).toString("base64") });
    }
    if (req.method === "GET" && /\/labels\/[^/]+$/.test(req.url)) {
      const name = decodeURIComponent(req.url.split("/labels/")[1]);
      return name === "basis:missing" ? json({ message: "Not Found" }, 404) : json({ name });
    }
    if (req.method === "GET" && /^\/repos\/opencharly\/opencharly\/contents\/DESIGN\.md\?ref=main$/.test(req.url)) {
      return json({ content: Buffer.from(designDoc).toString("base64"), encoding: "base64" });
    }
    const given = { "context.tsv": rulesTable, "prompt.md": "You judge.\n" }[req.url.match(/^\/repos\/opencharly\/opencharly\/contents\/scripts\/gh\/validator\/([a-z.]+)\?ref=main$/)?.[1]];
    if (req.method === "GET" && given) return json({ content: Buffer.from(given).toString("base64"), encoding: "base64" });
    const asked = req.method === "GET" && req.url.match(/^\/repos\/([^/]+\/[^/]+)\/contents\/(.+)$/);
    if (asked && servedFiles[`${asked[1]}/${asked[2]}`] !== undefined) {
      if (servedFiles[`${asked[1]}/${asked[2]}`] === null) return json({ message: "Forbidden" }, 403); // a file GitHub does not give
      return json({ encoding: "base64", content: Buffer.from(servedFiles[`${asked[1]}/${asked[2]}`]).toString("base64") });
    }
    // Every repository has its AGENTS.md (the rulebook), unless a case takes it away.
    if (asked && /^AGENTS\.md\?ref=(?!trunk)/.test(asked[2]) && !(noAgentsFile && asked[2].endsWith("?ref=HEAD"))) return json({ encoding: "base64", content: Buffer.from("# agent rules\n").toString("base64") });
    // The account of the credential, and its commits on the umbrella's main: none is a new account, null a refusal.
    if (req.method === "GET" && req.url === "/user") return authorsOnMain ? json({ login: "me" }) : json({ message: "Resource not accessible by integration" }, 403);
    if (req.method === "GET" && req.url === "/repos/opencharly/opencharly/commits?author=me&per_page=100") return json(authorsOnMain.map((email) => ({ committer: { login: email.startsWith("direct") ? "me" : "web-flow" }, commit: { author: { email } } })));
    if (req.method === "GET" && req.url === "/repos/opencharly/opencharly/commits/main") return json({ sha: "5".repeat(40) });
    if (req.method === "GET" && req.url === "/repos/opencharly/opencharly/commits/v1") return json({ sha: "6".repeat(40) });
    if (req.method === "GET" && req.url === "/repos/acme/widget") return json({ default_branch: defaultBranch });
    // What stands at a commit: the files that a case serves there. And of two repositories one is archived.
    const tree = req.method === "GET" && req.url.match(/^\/repos\/([^/]+\/[^/]+)\/git\/trees\/([0-9a-f]+)\?recursive=1$/);
    if (tree) return json({ tree: Object.keys(servedFiles).filter((k) => k.startsWith(`${tree[1]}/`) && k.endsWith(`?ref=${tree[2]}`)).map((k) => ({ path: k.slice(tree[1].length + 1, k.indexOf("?")) })) });
    if (req.method === "GET" && /^\/repos\/acme\/(given-up|alive)$/.test(req.url)) return json({ archived: req.url.endsWith("given-up") });
    // A pull request a case names by number (`pullsByNumber`) is served before the thread fixture
    // below, which answers every other number of acme/widget and of the umbrella; any other
    // repository's is not found.
    if (req.method === "GET" && /^\/repos\/[^/]+\/[^/]+\/pulls\/\d+$/.test(req.url)) {
      const [, , owner, name, , num] = req.url.split("/");
      const pr = pullsByNumber[num];
      // GitHub answers any spelling of a repository, and names it by its own.
      if (pr) return json({ base: { ref: "main", repo: { full_name: `${owner}/${name}`.toLowerCase() } }, ...pr });
    }
    if (pullFiles && req.method === "GET" && /^\/repos\/[^/]+\/[^/]+\/pulls\/\d+\/files\?/.test(req.url)) {
      const page = Number(new URL(req.url, "http://x").searchParams.get("page"));
      return json(pullFiles.slice((page - 1) * 100, page * 100));
    }
    if (req.method === "GET" && /^\/repos\/acme\/widget\/issues\?state=all&since=/.test(req.url)) return json(filed.map(restItem));
    // A thread and what belongs to it: the one a case names (`thread`), a scripted one, or one a search returned.
    {
      const m = /^\/repos\/(?:acme\/widget|opencharly\/opencharly)\/(issues|pulls)\/(\d+)(?:\/(comments|timeline|reviews))?(?:\?(.*))?$/i.exec(req.url);
      if (req.method === "GET" && m) {
        const [, kind, id, sub, qs] = m;
        const num = Number(id);
        if (scenario !== scripted) {
          scripted = scenario;
          for (const memory of [reads, linkedNow, checksAt]) memory.clear();
        }
        const named = threadNodes().find((n) => n.number === num);
        if (!named && scenario && kind === "issues" && !sub && !linkedNow.has(num)) {
          reads.set(num, (reads.get(num) ?? 0) + 1);
          const s = scenario(reads.get(num), num);
          if (s?.http) return json(s.body ?? {}, s.http, s.headers ?? {});
          if (s) keep(scriptedThread(num, s));
        }
        const n = named ?? served.get(`acme/widget#${num}`);
        if (!n) return json({ message: "Not Found" }, 404);
        const query = new URLSearchParams(qs ?? "");
        const page = Number(query.get("page"));
        const per = Number(query.get("per_page"));
        const paged = (rows) => json(rows.slice((page - 1) * per, page * per));
        if (sub === "comments") return paged((n.comments?.nodes ?? []).map((c) => ({ id: c.databaseId, user: { login: c.author?.login ?? "" }, body: c.body, created_at: c.createdAt })));
        if (sub === "reviews") return paged([]);
        if (sub === "timeline") {
          const merged = (n.closedByPullRequestsReferences?.nodes ?? []).filter((r) => r.merged);
          return paged(n.timeline ?? [
            ...merged.map(() => ({ event: "cross-referenced", source: { issue: { body: `Closes #${n.number}`, repository: { full_name: "acme/widget" }, pull_request: { merged_at: "2026-01-01T00:00:00Z" } } } })),
            ...(n.queueEvents ?? []).map((event) => ({ event })),
          ]);
        }
        if (kind === "issues") return json(restItem(n));
        return json({
          merged: !!n.merged, mergeable_state: n.mergeState ?? "clean", auto_merge: n.autoMerge ? {} : null, base: { ref: "main" },
          head: { ref: n.headRef?.name ?? "", sha: n.headRefOid, repo: n.headRef ? { full_name: "acme/widget" } : null },
        });
      }
    }
    if (req.method === "GET" && /^\/repos\/acme\/widget\/rules\/branches\/main\?/.test(req.url)) return json(branchRules);
    {
      const m = /^\/repos\/acme\/widget\/(?:actions\/runs\?head_sha=([0-9a-f]+)&|commits\/([0-9a-f]+)\/check-runs\?)/.exec(req.url);
      if (req.method === "GET" && m) return json(checksAt.get(m[1] ?? m[2]) ?? { workflow_runs: [], check_runs: [] });
      const b = /^\/repos\/(?:acme\/widget|opencharly\/opencharly)\/git\/matching-refs\/heads\/(.+)$/.exec(req.url);
      if (req.method === "GET" && b && branchOnGitHub) return json([branchOnGitHub]);
      const at = b && [...threadNodes(), ...served.values()].find((n) => n.headRef?.name === b[1]);
      if (req.method === "GET" && b) return json(at ? [{ ref: `refs/heads/${b[1]}`, object: { sha: at.headRef.target.oid } }] : []);
    }
    if (req.method === "GET" && /^\/repos\/[^/]+\/[^/]+\/pulls\?state=open&head=/.test(req.url)) return json(openPulls);
    if (/\/user$/.test(req.url)) return json({ login: "tester" });
    return json({ message: "not found" }, 404);
  });
});
server.keepAliveTimeout = 0; // never closes an idle connection: a write sent at that moment would be lost
await new Promise((r) => server.listen(0, "127.0.0.1", r));
process.env.GITHUB_API_URL = `http://127.0.0.1:${server.address().port}`;
{
  // Node announces in this header when it will close an idle connection.
  const closesAfter = (await fetch(`${process.env.GITHUB_API_URL}/user`, { headers: { authorization: "token test" } })).headers.get("keep-alive");
  expect(closesAfter === null, `the test server announces no end of an idle connection [${closesAfter}]`);
}
const runtime = mkdtempSync(join(tmpdir(), "check-gh-tools-rt-"));
process.env.XDG_CACHE_HOME = join(runtime, "cache");

/**
 * Run the CLI as a real child process (the server lives in this process). No test reads or writes the clone's real session records.
 * The guard only ends a child that hangs: it counts the time a loaded host gives to others too, so no case may rely on it.
 */
function cli(args, { env = {}, timeoutMs = 300000, onErr = null, cwd = undefined, input = undefined, inputAfterMs = 0, entrypoint = CLI } = {}) {
  const child = spawn(process.execPath, [entrypoint, ...args], {
    cwd,
    env: { ...process.env, ALLOW_FAST_POLL: "1", GH_WATCH_RUNTIME_DIR: runtime, GH_STATE_DIR: join(runtime, "state"), CLAUDE_CODE_SESSION_ID: "", DSH_SESSION_ID: "", PI_SESSION_ID: "", ...env },
  });
  if (input !== undefined && inputAfterMs) setTimeout(() => child.stdin.end(input), inputAfterMs);
  else if (input !== undefined) child.stdin.end(input);
  return settle(child, args.join(" "), { timeoutMs, onErr });
}
/** A hook script's run on `input`. */
function runHook(script, args, input, opts) {
  const child = spawn("bash", [join(root, script), ...args], opts);
  child.stdin.end(input);
  return settle(child, [script, ...args].join(" "));
}
/**
 * A CLI run, and its readiness: `ready` resolves true the moment its stderr first matches
 * `pattern`, and false if it exits first — a declared condition, never a sleep.
 */
function cliReady(args, pattern, opts = {}) {
  let fire;
  const ready = new Promise((res) => (fire = res));
  const done = cli(args, { ...opts, onErr: (soFar) => pattern.test(soFar) && fire(true) });
  done.then(() => fire(false));
  return { ready, done };
}
const gate = { author: { login: "github-actions" } };
const blockComment = (head, to = "slug-x-bee") => ({ ...gate, body: msg("BLOCK", "pr-validator", { to: [to], head, body: "1. fix it" }) });
const inconclusiveComment = (head) => ({ ...gate, body: msg("RCA", "pr-validator", { head, body: "no review verdict was produced" }) });
// A watch that misses its event ends by its own deadline, which starts after the read at arm.
const watch = (...items) => ["watch", "--interval", "1", ...(items.includes("--timeout") ? [] : ["--timeout", "10"]), ...items];
/** A `cli.ts` that states a command table and nothing else. */
const tools = (...rows) => ['const IDENTITY_FLAGS = ["agent"];', "export const COMMAND_FLAGS: Record<string, readonly string[]> = {", '  "due": [...IDENTITY_FLAGS, "owed"],', ...rows, "};", ""].join("\n");

// ── B. the CLI, end to end ─────────────────────────────────────────────────────────
// What more than one section uses.
const idArgs = ["--agent", "slug-x-bee", "--harness", "OpenCode", "--session", "ses_x", "--model", "M", "--confidence", "documentation reviewed"];
const wideModel = "Anthropic Claude Opus 5.5 Extended Thinking Prev"; // Assisted-by: Claude Code <it> = 73 columns
const prBody = join(runtime, "pr-body.md");
writeFileSync(prBody, "## Issue\nCloses acme/widget#1.\n");
const iso = (s) => new Date(Date.now() - s * 1000).toISOString();
const cm = (id, body, at = iso(7200), login = "tester") => ({ databaseId: id, author: { login }, body, createdAt: at });
const node = (type, number, o = {}) => ({
  __typename: type, number, title: o.title ?? `t${number}`, body: o.body ?? "", state: o.state ?? "OPEN", merged: !!o.merged,
  createdAt: o.createdAt ?? "2026-01-01T00:00:00Z", updatedAt: new Date().toISOString(),
  author: { login: "tester" }, repository: { nameWithOwner: "acme/widget" },
  labels: { nodes: (o.labels ?? []).map((name) => ({ name })) },
  comments: { nodes: o.comments ?? [] },
  ...(type === "Issue" ? { closedByPullRequestsReferences: { nodes: o.landed ? [{ merged: true }] : [] } } : {}),
  ...(type === "PullRequest" ? { headRefOid: o.headOid ?? H1, headRef: o.headRef ? { name: o.headRef, target: { oid: o.refOid ?? H1 } } : null, closingIssuesReferences: { nodes: o.closes ?? [] } } : {}),
});
const planned = [cm(1, msg("RCA", "a")), cm(2, msg("SPIKE", "a")), cm(3, msg("PLAN", "a"))];
const meArgs = ["--agent", "slug-x-bee", "--session", "ses_x"];
const mineClaim = cm(10, msg("CLAIM", "slug-x-bee", { session: "ses_x" }));

/** The demand grid, read from the tracker: what was filed in the wave, and which of it a merged pull request serves. */
async function grid() {
  scenario = null;
  const tree = join(runtime, "grid");
  mkdirSync(tree);
  writeFileSync(join(tree, ".gitmodules"), '[submodule "w"]\n\turl = https://github.com/acme/widget.git\n');
  const pr = (number, o = {}) => ({ event: "cross-referenced", source: { issue: { number, title: o.title ?? "fix: x", repository: { full_name: "acme/widget" }, pull_request: { merged_at: o.merged === false ? null : "2026-01-02T12:00:00Z" }, ...(o.hidden ? { repository: undefined } : {}) } } });
  const issue = (number, timeline, o = {}) => ({ ...node("Issue", number, { state: "CLOSED", createdAt: "2026-01-02T00:00:00Z", labels: ["category:runtime"], ...o }), closedAt: "2026-01-03T00:00:00Z", timeline });
  const handedBack = [cm(1, msg("RELINQUISH", "a"), "2026-01-02T01:00:00Z")];
  const gateBlock = [cm(101, msg("BLOCK", "pr-validator", { to: ["slug-x-bee"], head: H1, body: "1. fix it" }), "2026-01-02T02:00:00Z", "github-actions")];
  const peerBlock = [cm(102, msg("BLOCK", "pr-validator", { to: ["slug-x-bee"], head: H1, body: "1. fix it" }), "2026-01-02T02:00:00Z", "some-agent")];
  // A hand-over answered within Time: the slug `b` CLAIMs, posted by the login `tester`.
  const handOver = [cm(103, msg("RELINQUISH", "a", { to: ["b"], body: "done" }), "2026-01-02T01:00:00Z"), cm(104, msg("CLAIM", "b", { body: "mine" }), "2026-01-02T01:30:00Z")];
  filed = [
    issue(1, [pr(11)]),
    issue(2, [pr(12)], { comments: handedBack }),
    issue(3, [pr(13, { merged: false })]),
    issue(4, [pr(14), { event: "reopened" }]),
    issue(5, [pr(15, { title: "chore(pins): x" })]),
    issue(6, [pr(16, { hidden: true })]),
    issue(7, [pr(17)], { createdAt: "2025-12-31T00:00:00Z" }),
    issue(9, [pr(19)], { createdAt: "2026-01-08T00:00:00Z" }),
    issue(10, [pr(20)]),
    issue(18, [pr(28)]),
    issue(19, [pr(29)]),
    issue(21, [pr(31)]),
    node("PullRequest", 8, { createdAt: "2026-01-02T00:00:00Z" }),
  ];
  filed.forEach(keep);
  for (const n of [11, 12]) keep(node("PullRequest", n));
  keep(node("PullRequest", 20, { comments: handedBack }));
  keep(node("PullRequest", 28, { comments: gateBlock }));
  keep(node("PullRequest", 29, { comments: peerBlock }));
  keep(node("PullRequest", 31, { comments: handOver }));
  const wave = ["grid", "--since", "2026-01-01", "--until", "2026-01-08"];
  let r = await cli([...wave, "--json"], { cwd: tree });
  const got = r.code === 0 ? JSON.parse(r.out) : {};
  expect(
    got.repos === 1 && got.issues === 10 && got.served === 6 && got.clean === 3 && JSON.stringify(got.cells) === '{"product×runtime":{"d":10,"s":6}}',
    `grid reads each pinned repository's issues of the wave and no pull request, serves an issue by a merged pull request aimed at it, and judges its comments (${JSON.stringify(got)})`,
  );
  charged.length = 0;
  r = await cli(wave, { cwd: tree });
  expect(r.code === 0 && /10 issues filed/.test(r.out) && /clean 3\/6/.test(r.out) && charged.length === 0, `a second read of an unchanged wave spends nothing (${charged.length} counted)`);
  filed = [];
}

const hiveStatus = (from, word, { hive = "hive:deploy", proves = "requires:kvm", on = "" } = {}) =>
  msg("STATUS", from, { stance: word, body: [`Hive: ${hive}`, `Proves: ${proves}`, "Knows: charly-vm-worker", "Takes: RCA, SPIKE", ...(on ? [`On: ${on}`] : [])].join("\n") });

/** STATUS on the hives' discussions: `announce`, `members`, and the wait of a session with nothing in flight. */
async function members() {
  scenario = null;
  const kvm = join(runtime, "kvm.json");
  writeFileSync(kvm, JSON.stringify({ capabilities: ["requires:kvm", "requires:amd64"] }));
  const free = ["announce", "available", "--hive", "hive:deploy", "--knows", "charly-vm-worker", "--takes", "RCA,SPIKE", "--profile", kvm, ...idArgs];
  hives.length = 0;
  graphql.length = 0;
  let r = await cli([...free, "--dry-run"]);
  const shown = r.out;
  expect(r.code === 0 && /^## STATUS available\n\nFrom: slug-x-bee\n\nHive: hive:deploy\nProves: requires:kvm, requires:amd64\nKnows: charly-vm-worker\nTakes: RCA, SPIKE\n\nHarness: /.test(shown) && graphql.length === 0, "announce --dry-run writes the STATUS, its Proves: from the host's profile, and posts nothing");
  const none = join(runtime, "none.json");
  writeFileSync(none, JSON.stringify({ capabilities: [] }));
    const lists = ["--knows", "charly-vm-worker", "--takes", "RCA", "--profile", kvm];
  for (const [what, args, says, opts] of [
    ["away writes only the hive", ["away"], /\n\nHive: hive:deploy\n\nHarness: /],
    ["working names the issue", ["working", "--on", "acme/widget#1", ...lists], /\nTakes: RCA\nOn: acme\/widget#1\n\nHarness: /],
    ["an empty profile proves nothing special", ["available", ...lists.slice(0, 4), "--profile", none], /\nProves: requires:none\n/],
    ["the text follows the block", ["available", ...lists, "--body", "Anything small."], /\nTakes: RCA\n\nAnything small\.\n\nHarness: /],
    ["the profile is the one the environment names", ["available", ...lists.slice(0, 4)], /\nProves: requires:none\n/, { env: { CHARLY_HIVE_PROFILE: none } }],
  ]) {
    r = await cli(["announce", ...args, "--hive", "deploy", ...idArgs, "--dry-run"], opts);
    expect(r.code === 0 && says.test(r.out), `announce: ${what}`);
  }
  r = await cli(["announce", "available", "--hive", "deploy", "--knows", "none", "--takes", "RCA", "--profile", kvm, ...idArgs, "--dry-run"]);
  expect(r.code === 0 && /Knows: none/.test(r.out), "announce accepts --knows none");
  r = await cli(["members", "--hive", "deploy"]);
  expect(r.code === 0 && /^0 of 0 member\(s\) of hive:deploy now — it has no discussion yet/m.test(r.out), "members of a hive with no discussion are none");
  r = await cli(free);
  expect(r.code === 0 && graphql.join() === "discussionCategories,createDiscussion,addDiscussionComment" && hives[0]?.title === "hive:deploy", "the first announce opens the hive's discussion and posts on it");
  hives.unshift({ number: 70, title: "Ideas", node_id: "I", html_url: "https://github.com/i", comments: [said(hiveStatus("peer-i", "available"), 60)] });
  graphql.length = 0;
  r = await cli(free);
  hives.shift();
  expect(r.code === 0 && graphql.join() === "addDiscussionComment", "a later announce costs one GraphQL request");
  hives[0].comments.push(said(hiveStatus("peer-a-bee", "working", { on: "acme/widget#1" }), 60), said(hiveStatus("peer-b-bee", "available"), 90000), { ...said(hiveStatus("peer-c-bee", "available"), 60), parent_id: 5 }, said("## STATUS idle\n\nFrom: peer-d-bee\n", 60), said(hiveStatus("peer-e-bee", "available", { proves: "requires:arm64" }), 60));
  hives.push({ number: 95, title: "hive:deploy", node_id: "D9", html_url: "https://github.com/later", comments: [said(hiveStatus("peer-f-bee", "available"), 60)] });
  graphql.length = 0;
  r = await cli(["members", "--hive", "hive:deploy"]);
  const names = r.out.split("\n").filter((l) => /^[A-Z]/.test(l)).map((l) => l.split(/\s+/)[1]).sort().join();
  expect(r.code === 0 && names === "peer-a-bee,peer-e-bee,slug-x-bee" && graphql.length === 0, `members lists each sender's live STATUS once, over REST: no ended one, no reply, no comment that is no STATUS, and the lowest discussion of a title (${names})`);
  expect(/^WORKING +peer-a-bee .* on=acme\/widget#1 /m.test(r.out) && /^3 of 3 member\(s\) .* https:\/\/github\.com\/d$/m.test(r.out), "members names the issue a working member is on, and the discussion");
  // GitHub lists comments in no promised order: the later STATUS counts, and of two in one second the one with the higher id.
  const old = said(hiveStatus("peer-g-bee", "available", { hive: "hive:security" }), 90), late = said(hiveStatus("peer-g-bee", "working", { hive: "hive:security", on: "acme/widget#2" }), 60);
  const first = said(hiveStatus("peer-h-bee", "available", { hive: "hive:security" }), 90), second = { ...said(hiveStatus("peer-h-bee", "working", { hive: "hive:security", on: "acme/widget#3" }), 90), created_at: first.created_at };
  hives.push({ number: 96, title: "hive:security", node_id: "D10", html_url: "https://github.com/s", comments: [late, old, second, first] });
  r = await cli(["members", "--hive", "hive:security", "--json"]);
  expect(JSON.parse(r.out).members.map((x) => `${x.slug} ${x.stance}`).sort().join() === "peer-g-bee working,peer-h-bee working", "the latest STATUS counts, whatever the order GitHub lists them in");
  hives.pop();
  r = await cli(["members", "--hive", "hive:deploy", "--capability", "requires:kvm", "--json"]);
  expect(r.code === 0 && JSON.parse(r.out).members.map((x) => x.slug).sort().join() === "peer-a-bee,slug-x-bee", "members --capability keeps the members that prove it");
  for (const [args, why, opts] of [
    [["announce", "idle", "--hive", "hive:deploy", ...idArgs], /exactly one of available, working, away/],
    [[...free.map((a) => (a === "available" ? "working" : a))], /opens with exactly .*On:/],
    [["announce", "available", "--hive", "hive:nowhere", ...idArgs], /no label 'hive:nowhere'/],
    [["comment", "STATUS", "acme/widget#1", ...idArgs], /post it with `announce`/],
    [[...free.slice(0, 2), "now", ...free.slice(2)], /exactly one of available/],
    [[...free, "--colour", "red"], /--colour/],
    [free.filter((a) => a !== "--model" && a !== "M"), /model/i, { env: { GH_STATE_DIR: join(runtime, "no-model") } }],
    [free.filter((a) => a !== "--knows" && a !== "charly-vm-worker"), /needs --knows/],
    [["members"], /--hive is required/],
    [["members", "--hive", "nowhere"], /no label 'hive:nowhere'/],
    [["members", "hive:deploy"], /no positional argument/],
    [["members", "--hive", "deploy", "--colour", "red"], /--colour/],
    [["members", "--hive", "deploy", "--capability", "hive:deploy"], /--capability must be 'requires:<value>'/],
  ]) {
    graphql.length = 0;
    r = await cli(args, opts);
    expect(r.code === 5 && why.test(r.err) && graphql.length === 0, `refused, and nothing posted: ${args.slice(0, 3).join(" ")} (${why.source})`);
  }
  refuseHivePost = true;
  r = await cli(free);
  refuseHivePost = false;
  expect(r.code === 5 && /Resource not accessible/.test(r.err), "a refusal GraphQL answers with 200 is a failure");

  graphqlSays = {};
  r = await cli(free);
  expect(r.code === 5 && /no data/.test(r.err), "a GraphQL answer without data is a failure");
  graphqlSays = { data: { repository: { id: "R", discussionCategories: { nodes: [] } } } };
  r = await cli([...free.map((a) => (a === "hive:deploy" ? "hive:security" : a))]);
  graphqlSays = null;
  expect(r.code === 5 && /has no discussion category 'General'/.test(r.err), "a repository without the category cannot open a hive's discussion");

  // The wait of a session with nothing in flight.
  const waitFor = (...more) => ["watch", "--owned", "--interval", "1", ...more, "--agent", "slug-x-bee", "--session", "ses_x"];
  search = () => [];
  hives.length = 0;
  // A STATUS stands until its exact Bound, so this live one keeps the wait open until the timeout.
  const ageToBound = 10;
  hives.push({ number: 80, title: "hive:security", node_id: "D8", html_url: "https://github.com/s", comments: [said(hiveStatus("slug-y-bee", "available", { hive: "hive:security" }), ageToBound)] });
  const ended = cli(["watch", "--owned", "--interval", "1", "--timeout", "3", "--agent", "slug-y-bee", "--session", "ses_y"], { timeoutMs: 90000 }).then((x) => ({ ...x, at: Date.now() }));
  // The same live STATUS, for a session that has a thread to watch.
  hives.at(-1).comments.push(said(hiveStatus("slug-w-bee", "available", { hive: "hive:security" }), ageToBound));
  keep(node("Issue", 77, { comments: planned }));
  const pastEnd = cli(["watch", "acme/widget#77", "--owned", "--interval", "1", "--no-arm-wake", "--timeout", "3", "--agent", "slug-w-bee", "--session", "ses_w"], { timeoutMs: 90000 }).then((x) => ({ ...x, at: Date.now() }));
  r = await cli(waitFor("--timeout", "2"));
  expect(r.code === 5 && /nothing to watch/.test(r.err), "a watch over nothing is refused");
  hives.push({ number: 90, title: "hive:deploy", node_id: "D0", html_url: "https://github.com/d", comments: [said(hiveStatus("slug-x-bee", "working", { on: "acme/widget#1" }), 60)] });
  r = await cli(waitFor("--timeout", "2"));
  expect(r.code === 5 && /nothing to watch/.test(r.err), "a session that says it is working has no such wait");
  hives[1].comments.push(said(hiveStatus("slug-x-bee", "available"), 30));
  hives.push({ number: 97, title: "Ideas", node_id: "I", html_url: "https://github.com/i", comments: [] });
  charged.length = 0;
  r = await cli(waitFor("--timeout", "2"), { timeoutMs: 90000 });
  expect(r.code === 4 && /FREE +hive:deploy/.test(r.err), "a session whose STATUS says available waits with nothing in flight");
  expect(charged.some((u) => /discussions\/90\/comments/.test(u)) && !charged.some((u) => /discussions\/97\/comments/.test(u)), "only the hives' discussions are read, no other of the repository");
  hives[0].comments.push(said(hiveStatus("slug-x-bee", "available", { hive: "hive:security" }), 5));
  r = await cli(waitFor("--timeout", "2"), { timeoutMs: 90000 });
  expect(/FREE +hive:security/.test(r.err), "of two hives, the wait follows the STATUS that ends last");
  hives[0].comments.pop();
  // The read of the hives waits out a rate limit like every other, and a re-arm replaces a watcher in that wait.
  const limited = (sec) => ({ http: 429, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + sec) } });
  hivesDown = limited(2);
  const near = cliReady(waitFor("--timeout", "2"), /RATE-LIMITED — waiting/, { timeoutMs: 90000 });
  await near.ready;
  hivesDown = null;
  r = await near.done;
  expect(r.code === 4 && /FREE +hive:deploy/.test(r.err), `a rate limit on the hives' discussions is waited out (exit ${r.code})`);
  hivesDown = limited(60);
  const held = cliReady(waitFor("--timeout", "2"), /RATE-LIMITED — waiting/, { timeoutMs: 90000 });
  const holding = await held.ready;
  hivesDown = null;
  const next = await cli(waitFor("--timeout", "2"), { timeoutMs: 90000 });
  r = await held.done;
  expect(holding && r.code === 143 && next.code === 4, `a re-arm replaces a watcher that waits there (exit ${r.code}, re-arm ${next.code})`);
  const asked = cliReady(waitFor("--timeout", "30"), /FREE +hive:deploy/);
  await asked.ready;
  search = (q) => /slug-y-bee/.test(q) ? [] : [node("Issue", 8, { comments: [cm(1, msg("ASK", "peer-a-bee", { to: ["slug-x-bee"], body: "Can you test this on kvm?" }), iso(1))] })];
  r = await asked.done;
  expect(r.code === 0 && /^JOINED +acme\/widget#8/m.test(r.out), "a message addressed to it ends the wait");
  // A call for help: posted, listed, and heard by a waiting session that can answer it.
  search = () => [];
  thread = node("Issue", 1, { comments: planned });
  const callFor = (needs, wants = "SPIKE") => ["comment", "HELP", "acme/widget#1", "--wants", wants, "--needs", needs, "--body", "Run it twice.", ...idArgs];
  r = await cli(callFor("requires:kvm"));
  expect(r.code === 0 && /^## HELP\n\nFrom: slug-x-bee\n\nWants: SPIKE\nNeeds: requires:kvm\n\nRun it twice\.\n/.test(posts.at(-1)), "comment HELP writes the call block from its flags");
  let count = posts.length;
  r = await cli(["comment", "HELP", "acme/widget#1", "--wants", "SPIKE", "--body", "Run it twice.", ...idArgs]);
  expect(r.code === 5 && /a HELP needs --wants .* --needs/.test(r.err) && posts.length === count, "a call that names no need is refused");
  r = await cli(["comment", "ASK", "acme/widget#1", "--to", "peer-a-bee", "--wants", "SPIKE", "--body", "Run it twice.", ...idArgs]);
  expect(r.code === 5 && /--wants belongs to a HELP/.test(r.err) && posts.length === count, "another verb takes no field of a call");
  r = await cli(callFor("requires:kvm", "share"));
  expect(r.code === 5 && /only an owner has a share/.test(r.err) && posts.length === count, "a share of an unowned issue is refused");
  r = await cli(callFor("requires:kmv"));
  expect(r.code === 5 && /requires:kmv/.test(r.err) && posts.length === count, `a call for a label nobody can prove is refused (${r.err})`);
  thread = node("Issue", 1, { comments: planned, state: "CLOSED" });
  r = await cli(callFor("requires:kvm"));
  expect(r.code === 5 && /ends when its issue closes/.test(r.err) && posts.length === count, `a call on a closed issue is refused (${r.err})`);
  thread = node("Issue", 1, { comments: [...planned, cm(4, msg("CLAIM", "peer-a-bee"))] });
  r = await cli(callFor("requires:kvm"));
  expect(r.code === 5 && /owned by peer-a-bee/.test(r.err) && posts.length === count, "a call on another session's issue is refused");
  const calling = (number, needs, wants = "SPIKE", hours = 2) => node("Issue", number, { labels: ["hive:deploy"], createdAt: `2026-01-0${number}T00:00:00Z`, comments: [...planned, cm(9, msg("HELP", "peer-a-bee", { body: `Wants: ${wants}\nNeeds: ${needs}\n\nRun it twice.` }), iso(3 * hours * 3600))] });
  // Its issue needs a cluster for the fresh proof; the call on it needs only kvm.
  const clustered = calling(5, "requires:kvm");
  clustered.labels.nodes.push({ name: "requires:kubernetes" });
  const order = [calling(1, "requires:kvm", "SPIKE", 9), calling(2, "requires:arm64"), calling(3, "requires:kvm")];
  thread = order[0];
  search = (q) => (/label:"hive:deploy"/.test(q) ? order : []);
  const keysOf = (out) => [...out.matchAll(/^[A-Z-]+ +acme\/widget#(\d) /gm)].map((x) => x[1]).join("");
  r = await cli(["worklist", "--label", "hive:deploy"]);
  expect(r.code === 0 && /^READY +acme\/widget#2 .*\nHELP +acme\/widget#2  from=peer-a-bee wants=SPIKE needs=requires:arm64 until=\S+Z: Run it twice\.$/m.test(r.out) && keysOf(r.out) === "22331", `worklist lists the issues that call for help first, and no call that has ended (${keysOf(r.out)})`);
  r = await cli(["worklist", "--label", "hive:deploy", "--profile", kvm]);
  expect(r.code === 0 && keysOf(r.out) === "3312", `a work list for a host puts first and shows only the calls that host can answer (${keysOf(r.out)})`);
  r = await cli(["worklist", "--label", "hive:deploy", "--calls", "--profile", kvm]);
  expect(r.code === 0 && keysOf(r.out) === "33", `worklist --calls lists the calls the host can prove (${keysOf(r.out)})`);
  search = (q) => (/label:"hive:deploy"/.test(q) ? [clustered] : []);
  r = await cli(["worklist", "--label", "hive:deploy", "--calls", "--profile", kvm]);
  expect(r.code === 0 && keysOf(r.out) === "55" && !/SKIPPED|skipped/.test(r.err + r.out), `a call is matched by its own needs, not by its issue's (${keysOf(r.out)})`);
  const claimable = calling(5, "requires:kvm", "CLAIM");
  claimable.labels.nodes.push({ name: "requires:kubernetes" });
  search = (q) => (/label:"hive:deploy"/.test(q) ? [claimable] : []);
  r = await cli(["worklist", "--label", "hive:deploy", "--calls", "--profile", kvm]);
  expect(r.code === 0 && keysOf(r.out) === "", `a call for a CLAIM is shown only to a host that proves what the issue requires (${keysOf(r.out)})`);
  search = () => [];
  const waiting = cliReady(waitFor("--timeout", "30"), /FREE +hive:deploy/);
  await waiting.ready;
  search = (q) => (/label:"hive:deploy"/.test(q) ? [calling(2, "requires:arm64"), calling(4, "requires:kvm", "PLAN")] : []);
  const deaf = cli(waitFor("--timeout", "3"));
  r = await waiting.done;
  expect(r.code === 143, `a re-arm replaces the wait (${r.code})`);
  r = await deaf;
  expect(r.code === 4, `a call it cannot prove, or for a step it does not take, wakes no one (${r.code})`);
  const hears = cliReady(waitFor("--timeout", "30"), /FREE +hive:deploy/);
  await hears.ready;
  search = (q) => (/label:"hive:deploy"/.test(q) ? order : []);
  r = await hears.done;
  expect(r.code === 0 && /^HELP +acme\/widget#3  from=peer-a-bee wants=SPIKE/m.test(r.out) && !/widget#[12]/.test(r.out), "a call it can answer ends the wait");
  r = await cli(waitFor("--timeout", "2"));
  expect(r.code === 0 && /^HELP +acme\/widget#3/m.test(r.out), `a first arm ends at once at a call that stands (${r.code})`);
  r = await cli(waitFor("--no-arm-wake", "--timeout", "2"));
  expect(r.code === 4 && /^HELP +acme\/widget#3/m.test(r.err), "a re-arm reports a call it has reported before and waits on");
  // With a thread to watch, a call wakes the free session too, and what cannot be read never ends that watch.
  const busy = (...more) => ["watch", "acme/widget#1", ...waitFor("--no-arm-wake", ...more).slice(1)];
  search = () => [];
  const both = cliReady(busy("--timeout", "30"), /FREE +hive:deploy/);
  await both.ready;
  search = (q) => (/label:"hive:deploy"/.test(q) ? order : []);
  r = await both.done;
  expect(r.code === 0 && /^HELP +acme\/widget#3/m.test(r.out), `a call wakes a free session that has threads to watch (${r.code})`);
  hivesDown = { http: 500, body: { message: "down" } };
  r = await cli(busy("--timeout", "2"));
  hivesDown = null;
  expect(r.code === 4 && /your STATUS could not be read/.test(r.err), `a STATUS that cannot be read does not end the watch of its threads (${r.code})`);
  search = (q) => (/label:"hive:deploy"/.test(q) ? Object.assign([], { incomplete: true, total: 7 }) : []);
  r = await cli(busy("--timeout", "2"));
  expect(r.code === 4 && /the calls for help read 0 of 7 matches — the result is INCOMPLETE/.test(r.err), `a search for calls that GitHub cut short is told (${r.err})`);
  search = (q) => (/label:"hive:deploy"/.test(q) ? { http: 500, body: { message: "down" } } : []);
  r = await cli(busy("--timeout", "3"));
  expect(r.code === 4 && /could not be read; the watch asks again at its first poll/.test(r.err) && /asks again at the next poll/.test(r.err), `calls that cannot be read do not end it (${r.code})`);

  r = await ended;
  expect(r.code === 4 && /^TIMEOUT/m.test(r.out), `a live STATUS keeps the wait open (${r.code}: ${r.out}${r.err})`);
  r = await pastEnd;
  expect(r.code === 4 && /^TIMEOUT/m.test(r.out), `a watch with threads and a live STATUS times out (${r.code}: ${r.out}${r.err})`);
  search = () => [];
  hives.length = 0;
}

/** The threads the `due` and `session` sections search: what the session owns, what is a peer's, what has landed. */
function threads() {
  const askedMe = node("Issue", 10, { comments: [...planned, mineClaim, cm(11, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "please rebase" }), iso(60))] });
  const myPr = node("PullRequest", 20, { body: "## Issue\nx\n\nFrom: slug-x-bee\nHarness: OpenCode", closes: [node("Issue", 13)], comments: [cm(12, msg("BLOCK", "pr-validator", { to: ["slug-x-bee"], head: H1 }), iso(30), "github-actions")] });
  const peersOnly = node("Issue", 11, { comments: [cm(13, msg("CLAIM", "peer-bee-worker"))] });
  // A merged PR's branch NAME can head something newer: the session's slug names its branch, so a
  // second PR reuses it, or the branch takes commits after the merge. GitHub resolves `headRef` by
  // name, so only the ref's own commit tells the merged head from what replaced it.
  const reusingPr = node("PullRequest", 36, { body: "## Issue\nx\n\nFrom: slug-x-bee\nHarness: OpenCode", headRef: "feat/y", headOid: H2, refOid: H2 });
  // A thread is the session's without a comment of its own: an issue it FILED (its description's
  // trailer block names it), and any thread where a message is addressed To: it.
  const filedByMe = node("Issue", 40, { body: "## Problem statement\nx\n\nFrom: slug-x-bee\nHarness: OpenCode", comments: [cm(40, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "which scope?" }), iso(60))] });
  const addressedToMe = node("Issue", 41, { body: "## Problem statement\nx\n\nFrom: peer-bee-worker\nHarness: OpenCode", comments: [cm(41, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "can you take the producer leg?" }), iso(60))] });
  const filedQuiet = node("Issue", 42, { body: "## Problem statement\nx\n\nFrom: slug-x-bee\nHarness: OpenCode" });
  // An ASK to the session on the second page of a long thread is owed as one on the first is.
  const longAsked = node("Issue", 46, { comments: [...Array.from({ length: 120 }, (_, i) => cm(2000 + i, `note ${i}`, iso(600))), cm(47, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "which tag?" }), iso(300))] });
  // Every open thread the session sent a message on is watched until it closes — a bare RCA, an
  // answered ASK and an unanswered one alike.
  const postedOnly = node("Issue", 43, { comments: [cm(43, msg("RCA", "slug-x-bee", { session: "ses_x" }))] });
  const awaitingPeer = node("Issue", 44, { comments: [cm(44, msg("ASK", "slug-x-bee", { session: "ses_x", to: ["peer-bee-worker"], body: "does #487 touch propose_basis?" }), iso(60))] });
  const answeredMine = node("Issue", 45, { comments: [cm(45, msg("ASK", "slug-x-bee", { session: "ses_x", to: ["peer-bee-worker"], body: "which leg first?" }), iso(120)), cm(46, msg("ANSWER", "peer-bee-worker", { to: ["slug-x-bee"], body: "the producer" }), iso(60))] });
  const open = [askedMe, myPr, peersOnly, reusingPr, filedByMe, addressedToMe, filedQuiet, postedOnly, awaitingPeer, answeredMine, longAsked];
  const landedIssue = node("Issue", 30, { landed: true, comments: [...planned, cm(14, msg("CLAIM", "slug-x-bee"))] });
  const landedPr = node("PullRequest", 31, { state: "MERGED", merged: true, body: "## Issue\nx\n\n## Filed issues\n- acme/widget#34 filed, not fixed\n\nFrom: slug-x-bee\nHarness: OpenCode", headRef: "feat/x", closes: [landedIssue, node("Issue", 34)] });
  const peersLanded = node("PullRequest", 32, { state: "MERGED", merged: true, body: "## Issue\nx\n\nFrom: peer-bee-worker\nHarness: OpenCode", headRef: "feat/peer", closes: [node("Issue", 33)] });
  const reusedLanded = node("PullRequest", 35, { state: "MERGED", merged: true, body: "## Issue\nx\n\nFrom: slug-x-bee\nHarness: OpenCode", headRef: "feat/y", headOid: H1, refOid: H2 });
  const advancedLanded = node("PullRequest", 37, { state: "MERGED", merged: true, body: "## Issue\nx\n\nFrom: slug-x-bee\nHarness: OpenCode", headRef: "feat/z", headOid: H1, refOid: H2 });
  return { open, landedPr, peersLanded, reusedLanded, advancedLanded };
}

/** What needs no CLI run: the pure functions, the unit suites, and the one list of commands. */
async function contract() {
  // HOP's state machine (claims, reservations, the quiet owner, verdicts, the trailer block) and
  // the watcher's timers are proven by the unit suites beside the code; the gate runs them on the
  // tree it judges, so a mutation of a rule they hold is caught here too.
  {
    const suites = readdirSync(join(root, "scripts/gh/lib")).filter((f) => f.endsWith(".test.ts")).map((f) => join(root, "scripts/gh/lib", f));
    // The suite beside the file an arm breaks most often catches it, so it runs before the others.
    const beside = suites.filter((f) => f === suiteFirst);
    for (const some of [beside, suites.filter((f) => f !== suiteFirst)]) {
      if (!some.length) continue;
      const t = spawnSync(process.execPath, ["--test", ...some], { encoding: "utf8" });
      expect(t.status === 0 && suites.length >= 3, `the unit suites pass (${some.length} suites; ${(t.stdout.match(/^ℹ (pass|fail) \d+/gm) ?? []).join(", ")})`);
    }
  }
  {
    // The self-test stages stageFiles(root): every suite under scripts/gh/lib and every module
    // named by a relative import of cli.ts or a suite must be in that set. The expectation is
    // read from the directory and the sources here, not from stageFiles, so a staged set that
    // drifts from the import graph fails this gate.
    const staged = new Set(stageFiles(root));
    const suitePaths = readdirSync(join(root, "scripts/gh/lib")).filter((f) => f.endsWith(".test.ts")).map((f) => `scripts/gh/lib/${f}`);
    const imported = new Set(suitePaths);
    for (const rel of ["scripts/gh/cli.ts", ...suitePaths]) {
      for (const m of readFileSync(join(root, rel), "utf8").matchAll(IMPORT_SPEC)) {
        const target = join(dirname(rel), m[1] ?? m[2]);
        if (target.startsWith("scripts/gh/")) imported.add(target);
      }
    }
    const missing = [...imported].filter((p) => !staged.has(p)).sort();
    expect(missing.length === 0, `the self-test staged set carries every suite and every relative import of cli.ts and the suites${missing.length ? ` (missing: ${missing.join(", ")})` : ""}`);
  }
  {
    eq(T.parseItem("acme/widget#7")?.key, "acme/widget#7", "parseItem accepts owner/repo#num");
    eq(T.parseItem("https://github.com/acme/widget/pull/7?x=1")?.key, "acme/widget#7", "parseItem accepts a PR URL with a query");
    eq(T.parseItem("acme/widget/issues/7/")?.key, "acme/widget#7", "parseItem accepts owner/repo/issues/num/");
    eq(T.parseItem("acme/widget#x"), null, "parseItem refuses a malformed item");
    let threw = false;
    try {
      W.parseEvents("merged,bogus");
    } catch (e) {
      threw = e instanceof W.UsageError;
    }
    expect(threw, "parseEvents refuses an unknown event (no silent ignore)");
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
      isPr: true, state: "open", merged: false, mergeState: "clean", autoMerge: false, commentLog: [], descriptions: {},
      observedEpoch: nowS, headOid: H1, checkRunId: "", checkStatus: "", checkConclusion: "", checkCompletedEpoch: 0,
      failingChecks: [], suiteStatus: "", reviewClass: "", stateReason: "", ...o,
    });
    const evOpts = { nowEpoch: nowS, landMin: 10, selfSession: "me-1", me: "", tMin: 60 };
    const done = (id, concl, extra = {}) => snap({ checkRunId: id, checkStatus: "completed", checkConclusion: concl, suiteStatus: "completed", ...extra });
    eq(W.classify(done("1", "success")), "PASS", "classify: a successful check run is PASS");
    eq(W.classify(done("1", "failure", { reviewClass: "BLOCK" })), "BLOCK", "classify: a failed check run whose validator message for the head is a BLOCK is BLOCK");
    eq(W.classify(done("1", "failure")), "UNJUDGED", "classify: a failed check run with no verdict for the head is UNJUDGED, never BLOCK");
    eq(W.classify(done("1", "failure", { reviewClass: "INCONCLUSIVE" })), "INCONCLUSIVE", "classify: a failed run whose validator message for the head is an RCA is INCONCLUSIVE");
    eq(W.classify(snap({ checkRunId: "1", checkStatus: "in_progress", suiteStatus: "in_progress" })), "PENDING", "classify: an in-flight run is PENDING");
    eq(W.classify(done("1", "failure", { suiteStatus: "queued" })), "PENDING", "classify: a queued re-run of the suite is PENDING");
    const seen = (id, text, login = "aitrawog", where = "#1") => {
      const m = H.parseMessage(text);
      return { id, where, login, at: Number(id), msg: m, session: m?.session ?? "", first: m ? H.firstBodyLine(m) : text };
    };
    eq(W.reviewClassOf(seen("1", msg("RCA", "pr-validator", { head: H1 }), "github-actions")), "INCONCLUSIVE", "reviewClassOf: the gate's RCA notice is INCONCLUSIVE, never BLOCK");
    eq(W.reviewClassOf(seen("1", msg("BLOCK", "pr-validator", { to: ["a"], head: H1 }), "github-actions")), "BLOCK", "reviewClassOf: a validator BLOCK");
    eq(W.reviewClassOf(seen("1", msg("PASS", "pr-validator", { to: ["a"], head: H1 }), "someone")), "", "reviewClassOf: a PASS posted by another account is no verdict (HOP.md section 11)");
    expect(W.verdictIsNew(done("1", "failure"), done("2", "failure")), "verdictIsNew: a RE-RUN (new check run) that BLOCKs again is new (#628)");
    expect(!W.verdictIsNew(done("1", "failure"), done("1", "failure")), "verdictIsNew: the same final run is not new");
    expect(W.verdictIsNew(snap({ checkRunId: "1", checkStatus: "in_progress", suiteStatus: "in_progress" }), done("1", "success")), "verdictIsNew: a run completing after arm is new");
    expect(!W.verdictIsNew(done("1", "failure"), snap({ checkRunId: "2", checkStatus: "in_progress", suiteStatus: "in_progress" })), "verdictIsNew: a run only in flight is not a verdict");
    const it = T.parseItem("acme/widget#1");
    expect(new RegExp(`^VERDICT  acme\\/widget#1  BLOCK  validate \\/ validate failure at ${h12(H1)}  https://github\\.com/acme/widget/pull/1$`).test(
      W.formatWake(it, "verdict", done("1", "failure"), done("2", "failure", { reviewClass: "BLOCK" }), { ...evOpts, check: W.DEFAULT_CHECK }).replace(/  state=.*(?=  https)/, "")),
    "formatWake: the VERDICT line carries the class, the check and the head");
    expect(/  state=open  verdict=BLOCK  merge=clean  auto-merge=off  https/.test(
      W.formatWake(it, "verdict", done("1", "failure"), done("2", "failure", { reviewClass: "BLOCK" }), { ...evOpts, check: W.DEFAULT_CHECK })),
    "formatWake: every wake line carries the item's full state");

    const pass = (extra = {}) => done("1", "success", { checkCompletedEpoch: nowS - 60, ...extra });
    eq(W.watchEvent(pass(), pass({ mergeState: "behind" }), W.parseEvents(undefined), evOpts), "merge", "a PASSed PR that falls BEHIND its base wakes MERGE");
    eq(W.watchEvent(snap(), snap({ mergeState: "dirty" }), W.parseEvents(undefined), evOpts), "merge", "a PR that becomes DIRTY (conflicts) wakes MERGE");
    eq(W.watchEvent(pass({ autoMerge: true }), pass({ autoMerge: false }), W.parseEvents(undefined), evOpts), "merge", "an auto-merge arm that vanishes on an open PR wakes MERGE");
    eq(W.watchEvent(pass({ mergeState: "behind" }), pass({ mergeState: "behind" }), W.parseEvents(undefined), evOpts), null, "an unchanged BEHIND does not wake again (a delta, never a loop)");
    expect(/^MERGE    acme\/widget#1  BEHIND its base .*git merge origin\/main.*re-key the body/.test(
      W.formatWake(it, "merge", pass(), pass({ mergeState: "behind" }), { ...evOpts, check: W.DEFAULT_CHECK })),
    "the MERGE wake names BEHIND and its remedy");
    eq(W.watchEvent(snap(), snap({ failingChecks: ["ci / test:failure"] }), W.parseEvents(undefined), evOpts), "checks", "a sibling check newly failing on the head wakes CHECKS");
    eq(W.watchEvent(snap({ failingChecks: ["ci / test:failure"] }), snap({ failingChecks: ["ci / test:failure"] }), W.parseEvents(undefined), evOpts), null, "a check that was already failing does not wake again");
    expect(/^ARM {6}acme\/widget#1 {2}/.test(W.armReport(it, snap())), "the arm BASELINE line carries the ARM verb");
    expect(/^WAKE {5}acme\/widget#1 {2}.*\(already needs you/.test(W.armWakeReport(it, snap())), "the ARM-WAKE line carries its own verb");

    // comment — another session's HOP message wakes, this session's own never does
    const peer = (id, where = "#1") => seen(id, msg("ASK", "peer-bee-worker", { to: ["me-bee-me", "third-bee-third"], session: "other-2", body: "moved" }), "aitrawog", where);
    const mine = (id) => seen(id, msg("ASK", "me-bee-me", { to: ["peer-bee-worker"], session: "me-1" }));
    eq(W.watchEvent(snap(), snap({ commentLog: [peer("1")] }), W.parseEvents(undefined), evOpts), "comment", "another session's new message on the PR wakes COMMENT");
    eq(W.watchEvent(snap(), snap({ commentLog: [peer("1", "acme/widget#9")] }), W.parseEvents(undefined), evOpts), "comment", "a new message on an issue the PR closes wakes COMMENT");
    eq(W.watchEvent(snap(), snap({ commentLog: [mine("1")] }), W.parseEvents(undefined), evOpts), null, "this session's own message never wakes it");
    eq(W.watchEvent(snap({ commentLog: [peer("1")] }), snap({ commentLog: [peer("1")] }), W.parseEvents(undefined), evOpts), null, "a message already seen does not wake again");
    expect(/^COMMENT  acme\/widget#1  acme\/widget#9 ASK from=peer-bee-worker to=me-bee-me,third-bee-third: moved/.test(
      W.formatWake(it, "comment", snap(), snap({ commentLog: [peer("1", "acme/widget#9")] }), { ...evOpts, check: W.DEFAULT_CHECK })),
    "the COMMENT wake names where, the verb, the sender, the addressees and the first body line");

    // HOP's timers: an ASK To: me wakes at once, as ASK
    const askMe = snap({ commentLog: [{ ...peer("1"), at: nowS - 60 }] });
    eq(W.watchEvent(snap(), askMe, W.parseEvents(undefined), { ...evOpts, me: "me-bee-me" }), "ask", "an ASK addressed To: this agent wakes ASK, not a bare COMMENT");
    expect(/^ASK      acme\/widget#1  #1: ASK from peer-bee-worker: moved/.test(W.formatWake(it, "ask", snap(), askMe, { ...evOpts, me: "me-bee-me", check: W.DEFAULT_CHECK })), "the ASK wake names the thread, the asker and the question");

    // closed — a PR's close and an ISSUE's close mean different things (#1423)
    const issueSnap = (o) => snap({ isPr: false, mergeState: "", ...o });
    eq(W.watchEvent(issueSnap(), issueSnap({ state: "closed", stateReason: "completed" }), W.parseEvents(undefined), evOpts), "closed", "an issue that closes wakes CLOSED");
    expect(/^CLOSED   acme\/widget#1  closed without merging — find its successor  .*\/pull\/1$/.test(
      W.formatWake(it, "closed", snap(), snap({ state: "closed" }), { ...evOpts, check: W.DEFAULT_CHECK })),
    "a PR closed unmerged wakes 'find its successor'");
    const issueClosed = W.formatWake(it, "closed", issueSnap(), issueSnap({ state: "closed", stateReason: "completed" }), { ...evOpts, check: W.DEFAULT_CHECK });
    expect(/^CLOSED   acme\/widget#1  issue closed as completed — read its closing comment/.test(issueClosed) && !/successor/.test(issueClosed),
      "an ISSUE closed as completed wakes with its state reason — never 'find its successor'");

    // landing — a PASS that is not merging within the bound (opencharly/.github#309)
    eq(W.landingState(pass({ checkCompletedEpoch: nowS - 11 * 60 }), evOpts), "not-armed", "a PASS never armed after the bound is not landing");
    eq(W.landingState(pass({ checkCompletedEpoch: nowS - 11 * 60, autoMerge: true }), evOpts), "armed-clean", "an armed CLEAN PASS not merged after the bound is not landing");
    eq(W.landingState(pass({ checkCompletedEpoch: nowS - 60, autoMerge: true }), evOpts), "", "a PASS inside the bound may still land");
    eq(W.landingState(pass({ checkCompletedEpoch: nowS - 11 * 60, autoMerge: true, mergeState: "unknown" }), evOpts), "", "an UNKNOWN merge state never fires LANDING");
    const landed = nowS - 11 * 60;
    eq(W.watchEvent(pass({ checkCompletedEpoch: landed, observedEpoch: nowS - 120 }), pass({ checkCompletedEpoch: landed }), W.parseEvents(undefined), evOpts), "landing", "a PASS that crosses the bound while watched wakes LANDING");
    eq(W.watchEvent(pass({ checkCompletedEpoch: landed }), pass({ checkCompletedEpoch: landed }), W.parseEvents(undefined), evOpts), null, "a PASS already past the bound does not re-fire LANDING");

    // A merged pull request watched only for an answer does not wake on its merge; a named one does.
    eq(W.watchEvent(pass({ merged: true }), pass({ merged: true }), W.parseEvents(undefined), evOpts), "merged", "a named merged pull request reports MERGED");
    eq(W.watchEvent(pass({ merged: true }), pass({ merged: true }), W.parseEvents(undefined), { ...evOpts, settled: true }), null, "a merged pull request kept for an answer does not wake on its merge");

    // arm — anything that already needs the author wakes at arm; a peer's PR state is the peer's
    expect(W.armNotable(done("1", "failure"), evOpts) && !W.armNotable(pass(), evOpts), "armNotable: a BLOCK at arm needs action, a fresh PASS does not");
    expect(W.armNotable(pass({ mergeState: "behind" }), evOpts), "armNotable: a PASS already BEHIND at arm wakes (#1398)");
    expect(!W.armNotable(done("1", "failure"), { ...evOpts, events: W.parseEvents("merged") }) && W.armNotable(done("1", "failure"), { ...evOpts, events: W.parseEvents("verdict") }),
      "armNotable: a BLOCK at arm wakes only a watch that selected `verdict` (#1434)");
    const authoredBy = (slug) => ({ "#1": `## Issue\nx\n\nFrom: ${slug}\nHarness: Claude Code` });
    expect(!W.armNotable(done("1", "failure", { descriptions: authoredBy("peer-bee-worker") }), { ...evOpts, me: "me-bee-me" }), "armNotable: a BLOCK on a PR another agent authors is that author's work, not this session's");
    expect(W.armNotable(done("1", "failure", { descriptions: authoredBy("me-bee-me") }), { ...evOpts, me: "me-bee-me" }), "armNotable: a BLOCK on this session's own PR needs it");
    expect(W.armNotable(snap({ commentLog: [peer("1")] }), { ...evOpts, me: "me-bee-me" }), "armNotable: an unanswered ASK To: this session needs it at arm");

    // the watch lock key names WHO watches and what
    {
      const watch = { owned: true, items: [], events: ["comment"], workflow: "w", check: "c" };
      const me = { agent: "guidance-rebuild", session: "s-1" };
      const key = (who, w = watch) => L.watchKey(who, w);
      eq(key(me), key({ agent: "guidance-rebuild", session: "s-1" }), "watchKey: a re-arm by the same session replaces its own watcher");
      expect(key(me) !== key({ agent: "guidance-rebuild", session: "s-2" }), "watchKey: two sessions sharing one slug never share a key");
      expect(key(me) !== key({ agent: "another-slug", session: "s-1" }), "watchKey: one session id under another slug is another key");
      expect(key(me) !== key(me, { ...watch, owned: false, items: ["acme/widget#1"] }), "watchKey: the owned watch and a named list are different watches");
    }

    // identity: the footer and the trailer block come from ONE resolver
    const own = H.resolveIdentity({}, { CLAUDE_CODE_SESSION_ID: "cc-1", DSH_SESSION_ID: "d-1" });
    eq(`${own.harness}/${own.session}`, "DeepSeek Harness/d-1", "resolveIdentity reads the INNERMOST harness's own session, never the inherited Claude Code id");
    const ccOwn = H.resolveIdentity({}, { CLAUDE_CODE_SESSION_ID: "cc-1" });
    eq(`${ccOwn.harness}/${ccOwn.session}`, "Claude Code/cc-1", "resolveIdentity still reads Claude Code when it is the only harness");
    const piEnv = { CLAUDE_CODE_SESSION_ID: "cc-1", PI_CODING_AGENT: "true", PI_SESSION_ID: "pi-1", PI_MODEL: "pi-model" };
    const piOwn = H.resolveIdentity({}, piEnv);
    eq(`${piOwn.harness}/${piOwn.session}`, "pi/pi-1", "resolveIdentity prefers pi's own session over an inherited Claude Code id (#1549)");
    eq(piOwn.model, "pi-model", "resolveIdentity uses PI_MODEL for Model:");
    eq(H.resolveIdentity({}, {}, { agent: "rec", model: "Rec Model" }).model, "Rec Model", "resolveIdentity reads the model the session recorded");
    eq(H.resolveIdentity({ harness: "OpenCode" }, { CLAUDE_CODE_SESSION_ID: "cc-1" }).session, "", "resolveIdentity never lends one harness's session id to another");
    const ccEnv = { CLAUDE_CODE_SESSION_ID: "cc-1" };
    eq(H.foreignSession({ session: "session_01X" }, ccEnv), "cc-1", "foreignSession: a --session other than the harness's own is named");
    eq(H.foreignSession({ session: "cc-1" }, ccEnv), "", "foreignSession: the harness's own id passes");
    eq(H.foreignSession({ harness: "OpenCode", session: "oc-9" }, ccEnv), "", "foreignSession: another harness's session is not judged by this one");
    eq(
      H.renderTrailerBlock(H.resolveIdentity({ agent: "pi-live", confidence: "documentation reviewed" }, piEnv)),
      "From: pi-live\nHarness: pi\nSession: pi-1\nModel: pi-model\nConfidence: documentation reviewed\nAssisted-by: pi pi-model",
      "the trailer block: From: and the footer fields in HOP.md section 2's order, Assisted-by derived last",
    );
    eq(H.resolveAgent({ arg: "a", recorded: "r", env: "e" }), "a", "resolveAgent: the flag is the session's own word and wins");
    eq(H.resolveAgent({ recorded: "r", env: "e" }), "r", "resolveAgent: a recorded slug beats the environment");
    eq(H.resolveAgent({ env: "e", projectDefault: "p" }), "e", "resolveAgent: an env slug that is NOT the checkout default is used");
    eq(H.resolveAgent({ env: "p", projectDefault: "p" }), "", "resolveAgent: the checkout's pinned default is never an identity");
    eq(H.inheritedDefaultAgent({ env: "p", projectDefault: "p" }), "p", "inheritedDefaultAgent names the slug a session may not inherit");
    eq(H.inheritedDefaultAgent({ env: "p", projectDefault: "p", arg: "a" }), "", "inheritedDefaultAgent: an explicit slug is never an inherited default");

    // the session record: (harness, session id) -> slug, model, parent
    {
      const dir = mkdtempSync(join(tmpdir(), "sessions-"));
      try {
        eq(JSON.stringify(S.readSession(dir, "Claude Code", "s1")), "{}", "readSession: an unrecorded session has no record");
        S.recordSession(dir, "Claude Code", "s1", { agent: "work-a-bee", model: "M" });
        eq(S.readSession(dir, "Claude Code", "s1").agent, "work-a-bee", "recordSession and readSession round-trip the slug");
        S.recordSession(dir, "Claude Code", "s1", { agent: "work-b-bee" });
        const r = S.readSession(dir, "Claude Code", "s1");
        eq(`${r.agent}/${r.model}`, "work-b-bee/M", "a second record replaces what it names and keeps the rest");
        eq(JSON.stringify(S.readSession(dir, "OpenCode", "s1")), "{}", "another harness with the same session id sees no record");
        expect(/^[A-Za-z0-9._-]+$/.test(S.sessionKey("Claude Code", "a/b:c")), "sessionKey is path-safe whatever the names carry");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  }
  // One list of commands: the dispatch switch serves exactly the commands COMMAND_FLAGS names, so the
  // guidance check (which reads COMMAND_FLAGS) and the dispatcher never disagree on what is a command.
  {
    const cliText = readFileSync(CLI, "utf8");
    const sw = cliText.slice(cliText.indexOf("switch (cmd)"), cliText.indexOf("default:", cliText.indexOf("switch (cmd)")));
    const dispatched = [...sw.matchAll(/case "(-{0,2}[a-z-]+)":/g)].map((m) => m[1]).filter((c) => !["help", "-h", "--help"].includes(c)).sort();
    const tabled = Object.keys((await import(pathToFileURL(CLI).href)).COMMAND_FLAGS).sort();
    expect(JSON.stringify(dispatched) === JSON.stringify(tabled), `the dispatch switch serves exactly COMMAND_FLAGS's commands (dispatched ${dispatched.join(",")}; tabled ${tabled.join(",")})`);
  }
}

/** The watcher over a thread: what wakes it, what does not, and the one lock. */
async function watcher() {
  const failed = { id: 11, status: "COMPLETED", conclusion: "FAILURE" };

  scenario = () => ({ run: failed, comments: [blockComment(H1)] });
  let r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=BLOCK/.test(r.out), "a BLOCK already on the head wakes at arm (WAKE … verdict=BLOCK, exit 0)");

  scenario = (n) => ({ run: n === 1 ? failed : { id: 12, status: "COMPLETED", conclusion: "FAILURE" }, comments: [blockComment(H1)] });
  r = await cli(watch("--no-arm-wake", "acme/widget#1"));
  expect(r.code === 0 && /^VERDICT  acme\/widget#1  BLOCK  /.test(r.out), "a RE-RUN that BLOCKs again fires VERDICT BLOCK (#628), and --no-arm-wake did not re-report the arm");
  expect(/^NEEDS-YOU  1 item\(s\) already need you and will not wake this watch: acme\/widget#1$/m.test(r.err), "a silent re-arm names every item that already needs the session");
  scenario = (n) => ({ run: n === 1 ? failed : { id: 12, status: "COMPLETED", conclusion: "FAILURE" }, comments: [blockComment(H1, "peer-bee-worker")], prBody: "## Issue\nx\n\nFrom: peer-bee-worker\nHarness: Claude Code" });
  r = await cli([...watch("--no-arm-wake", "acme/widget#1"), "--agent", "slug-x-bee", "--session", "ses_x"]);
  expect(!/NEEDS-YOU/.test(r.err), "a BLOCK on a PR another agent authors is that author's work: NEEDS-YOU does not name it");

  scenario = (n) => ({ run: n === 1 ? failed : { id: 13, status: "COMPLETED", conclusion: "SUCCESS" } });
  r = await cli(watch("--no-arm-wake", "acme/widget#1"));
  expect(r.code === 0 && /^VERDICT  acme\/widget#1  PASS  /.test(r.out), "a RE-RUN that passes fires VERDICT PASS");

  scenario = (n) =>
    n === 1 ? { run: { id: 21, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" } : { run: { id: 21, status: "COMPLETED", conclusion: "FAILURE" }, comments: [inconclusiveComment(H1)] };
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^VERDICT  acme\/widget#1  INCONCLUSIVE  /.test(r.out), "a run completing after arm fires; the gate's RCA notice makes it INCONCLUSIVE");

  {
    const heldChild = join(runtime, "guard-fixture.mjs");
    writeFileSync(heldChild, "setTimeout(() => {}, 6000);\n");
    const held = await cli([], { entrypoint: heldChild, timeoutMs: 200 });
    expect(held.guardExpired && held.signal === "SIGKILL" && held.code === 128 && !held.out.includes("TIMEOUT"),
      "test harness guard records its own SIGKILL, distinct from watcher TIMEOUT");
    expect(describeRun(held, 0).includes(`exit 128 (SIGKILL) after ${held.elapsedMs} ms, killed by the test harness guard, not a watcher TIMEOUT`),
      "a red case's evidence names the guard's own kill");
    const cached = join(runtime, "cache-fixture.mjs");
    writeFileSync(cached, 'import { getCompileCacheDir } from "node:module";\nprocess.stdout.write(getCompileCacheDir() ?? "none");\n');
    const cacheDir = (await cli([], { entrypoint: cached })).out;
    expect(cacheDir.startsWith(process.env.NODE_COMPILE_CACHE ?? "unset"), `a child of the suite uses the run's compile cache (${cacheDir})`);
    const long = join(runtime, "long-fixture.mjs");
    writeFileSync(long, 'process.stdout.write(`START${"x".repeat(5000)}END`);\n');
    const said = describeRun(await cli([], { entrypoint: long }), 3);
    expect(said.startsWith("    last child run, 3 case(s) earlier: ") && said.includes('xEND"') && !said.includes("START") && said.length < 2500,
      "a red case's evidence says how many cases ended since the run, and keeps only the end of a long output");
    // Its own child writes 300 ms after it exited, down the same pipe: a reader that stops at `exit` misses it.
    const late = join(runtime, "late-fixture.mjs");
    writeFileSync(late, 'import { spawn } from "node:child_process";\nspawn(process.execPath, ["-e", "setTimeout(() => console.log(\\"late\\"), 300)"], { stdio: ["ignore", "inherit", "ignore"], detached: true }).unref();\n');
    expect((await cli([], { entrypoint: late })).out === "late\n", "a run ends when its output does, not when its process exits");
    // The killed child's own child holds the pipe for 20 s more.
    const holder = join(runtime, "holder-fixture.mjs");
    writeFileSync(holder, 'import { spawn } from "node:child_process";\nspawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)"], { stdio: ["ignore", "inherit", "ignore"] });\nsetTimeout(() => {}, 20000);\n');
    const bounded = await cli([], { entrypoint: holder, timeoutMs: 2000 });
    expect(bounded.guardExpired && bounded.elapsedMs < 15000, `the harness guard ends a run whose descendant holds its output (${bounded.elapsedMs} ms)`);
  }

  scenario = () => ({ run: failed, comments: [inconclusiveComment(H2)] });
  r = await cli(["status", "acme/widget#1"]);
  expect(r.code === 0 && /verdict=UNJUDGED/.test(r.out), "a validator notice for an OLD head says nothing about the current one (HOP.md rule 13): the failed run reads UNJUDGED");

  scenario = () => ({ run: { id: 31, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" });
  r = await cli(watch("--timeout", "2", "acme/widget#1"));
  expect(r.code === 4 && !r.guardExpired && r.signal === null && /^TIMEOUT  no event within 2s/.test(r.out), "a run only in flight never fires; the watch times out (exit 4)");
  {
    const t0 = Date.now();
    r = await cli(["watch", "--timeout", "2", "acme/widget#1"], { env: { ALLOW_FAST_POLL: "" }, timeoutMs: 20000 });
    const secs = (Date.now() - t0) / 1000;
    expect(r.code === 4 && secs < 15, `a timeout shorter than the 300 s poll floor ends on time (exit ${r.code} after ${secs.toFixed(1)} s)`);
  }
  {
    const child = spawn(process.execPath, [CLI, ...watch("--timeout", "8", "acme/widget#1")], { env: { ...process.env, ALLOW_FAST_POLL: "1", GH_WATCH_RUNTIME_DIR: runtime } });
    // Ready when the ARM line arrives; the watch's own --timeout is the deadline (its exit).
    let errSoFar = "";
    const exited = settle(child, watch("--timeout", "8", "acme/widget#1").join(" "));
    const armedWhileRunning = await new Promise((res) => {
      child.stderr.on("data", (d) => {
        errSoFar += d;
        if (/^ARM {6}acme\/widget#1  state=open/m.test(errSoFar)) res(child.exitCode === null);
      });
      exited.then(() => res(false));
    });
    child.kill("SIGTERM");
    await exited;
    expect(armedWhileRunning, "the ARM baseline is printed when the watch arms, while it is still running");
  }
  {
    // The holder of this watch's lock is a process that ignores the signal.
    const key = L.watchKey({ agent: "slug-x-bee", session: "ses_x" }, { owned: false, items: ["acme/widget#1"], events: W.parseEvents(undefined), workflow: W.DEFAULT_WORKFLOW, check: W.DEFAULT_CHECK });
    const path = L.lockPath(key, { GH_WATCH_RUNTIME_DIR: runtime });
    const holder = spawn(process.execPath, ["-e", 'process.on("SIGTERM", () => {}); console.log("ready"); setInterval(() => {}, 1000);'], { stdio: ["ignore", "pipe", "ignore"] });
    await new Promise((res) => holder.stdout.once("data", res));
    writeFileSync(path, `${holder.pid}\n`);
    r = await cli([...watch("acme/widget#1"), "--agent", "slug-x-bee", "--session", "ses_x"]);
    holder.kill("SIGKILL");
    rmSync(path, { force: true });
    expect(r.code === 6 && r.err === `gh watch: this session's earlier watcher, process ${holder.pid}, did not exit; stop that process and arm again\n`,
      `an earlier watcher that does not exit is named by its process id (exit ${r.code})`);
  }

  scenario = () => ({ merged: true });
  r = await cli(watch("--events", "merged,closed", "acme/widget#1"));
  expect(r.code === 0 && /^MERGED   acme\/widget#1/.test(r.out), "MERGED fires from the arm baseline");
  scenario = () => ({ mergeable: "CONFLICTING" });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=[A-Z]+  merge=dirty/.test(r.out), "a PR that is DIRTY at arm wakes at arm with its merge state");
  r = await cli(["watch", "--interval", "1", "--timeout", "2", "--no-arm-wake", "acme/widget#1"]);
  expect(r.code === 4, "--no-arm-wake suppresses an arm-time DIRTY (a delta, so a re-arm never hot-loops)");
  scenario = (n) => ({ mergeable: n === 1 ? "MERGEABLE" : "CONFLICTING" });
  r = await cli(watch("--timeout", "10", "acme/widget#1"));
  expect(r.code === 0 && /^MERGE    acme\/widget#1  DIRTY/.test(r.out), "a conflict that appears after arm wakes MERGE DIRTY");
  scenario = () => ({ mergeable: "UNKNOWN", mergeState: "UNKNOWN" });
  r = await cli(watch("--timeout", "2", "acme/widget#1"));
  expect(r.code === 4, "an uncomputed merge state (UNKNOWN) never wakes");

  const passed = { id: 31, status: "COMPLETED", conclusion: "SUCCESS" };
  scenario = () => ({ run: passed, autoMerge: true, mergeState: "BEHIND" });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=PASS  merge=behind  auto-merge=armed/.test(r.out), "a PASSed, armed PR that is already BEHIND wakes at arm (#1398)");
  scenario = (n) => ({ run: passed, autoMerge: true, mergeState: n === 1 ? "CLEAN" : "BEHIND" });
  r = await cli(watch("--timeout", "10", "acme/widget#1"));
  expect(r.code === 0 && /^MERGE    acme\/widget#1  BEHIND its base .*git merge origin\/main/.test(r.out), "a PASSed PR that falls BEHIND after arm wakes MERGE BEHIND with its remedy");
  scenario = () => ({ run: { ...passed, completed: "2026-01-01T00:00:00Z" }, autoMerge: true, mergeState: "CLEAN" });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 0 && /^WAKE {5}acme\/widget#1  state=open  verdict=PASS  merge=clean  auto-merge=armed/.test(r.out), "an armed CLEAN PASS past the bound wakes the FIRST arm (#309)");
  r = await cli(["watch", "--interval", "1", "--timeout", "3", "--no-arm-wake", "acme/widget#1"]);
  expect(r.code === 4, "a re-arm on the same not-landing PASS stays quiet (exit 4) — no wake loop");
  scenario = (n) => ({ run: passed, siblings: n === 1 ? [] : [{ name: "ci / test", status: "COMPLETED", conclusion: "FAILURE" }] });
  r = await cli(watch("--timeout", "10", "acme/widget#1"));
  expect(r.code === 0 && new RegExp(`^CHECKS   acme\\/widget#1  failing on ${h12(H1)}: ci \\/ test:failure`).test(r.out), "a sibling check failing after arm wakes CHECKS");

  // messages: another session's HOP message on an issue the PR closes wakes; this session's own does not
  const peerMsg = { author: { login: "aitrawog" }, body: msg("ANSWER", "peer-bee-worker", { to: ["me-bee-me"], session: "other-2", body: "moved" }) };
  const mineMsg = { author: { login: "aitrawog" }, body: msg("ASK", "me-bee-me", { to: ["peer-bee-worker"], session: "me-1" }) };
  scenario = (n) => ({ run: passed, linked: [{ number: 9, comments: n === 1 ? [] : [{ id: 7, ...peerMsg }] }] });
  r = await cli(watch("--timeout", "10", "--session", "me-1", "acme/widget#1"));
  expect(r.code === 0 && /^COMMENT  acme\/widget#1  acme\/widget#9 ANSWER from=peer-bee-worker to=me-bee-me: moved/.test(r.out), "another session's HOP message on an issue the PR closes wakes COMMENT with where, its verb, its sender, its addressees and its first body line");
  scenario = (n) => ({ run: passed, comments: n === 1 ? [] : [{ id: 8, ...mineMsg }] });
  r = await cli(watch("--timeout", "3", "--session", "me-1", "acme/widget#1"));
  expect(r.code === 4, "this session's own message never wakes it (exit 4)");

  r = await cli(["watch", "--interval", "60", "acme/widget#1"], { env: { ALLOW_FAST_POLL: "" } });
  expect(r.code === 5 && /below the 300s poll floor/.test(r.err), "a sub-floor interval is refused (exit 5)");
  scenario = () => ({ http: 429, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0" } });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 7 && /FATAL gh watch: RATE-LIMITED/.test(r.err), "a rate limit whose reset lies past the hour window is FATAL (exit 7)");

  // A network that is reached through a proxy, as a cloud session's is: no option and no variable of Node's is needed.
  {
    const tunnels = [];
    const proxy = createServer().on("connect", (req, socket) => {
      tunnels.push(req.url);
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    });
    await new Promise((ready) => proxy.listen(0, "127.0.0.1", ready));
    for (const name of ["HTTPS_PROXY", "https_proxy"]) {
      tunnels.length = 0;
      const env = { HTTPS_PROXY: undefined, https_proxy: undefined, NO_PROXY: undefined, no_proxy: undefined, NODE_USE_ENV_PROXY: undefined, NODE_NO_WARNINGS: undefined, [name]: `http://127.0.0.1:${proxy.address().port}`, GITHUB_API_URL: "https://github.invalid" };
      r = await cli(["slug", "acme"], { env });
      expect(r.code === 0 && r.err === "", `a command behind ${name} prints no warning of Node's (${r.err.slice(0, 200)})`);
      r = await cli(["session", "stop"], { input: "{}", env: { ...env, COORD_AGENT: "slug-x-bee" } });
      expect(r.code === 0 && tunnels.length > 0 && tunnels.every((t) => t === "github.invalid:443"), `${name} carries the requests to GitHub (exit ${r.code}, tunnels ${tunnels.slice(0, 3)})`);
    }
    proxy.close();
    const probe = join(runtime, "probe.cjs");
    writeFileSync(probe, `require("node:fs").appendFileSync(${JSON.stringify(`${probe}.ran`)}, "x");`);
    spawnSync(process.execPath, ["--require", probe, CLI, "slug", "acme"], { env: { ...process.env, HTTPS_PROXY: "http://127.0.0.1:1" } });
    expect(readFileSync(`${probe}.ran`, "utf8") === "xx", "a command behind a proxy keeps the options Node was started with");
  }

  // No token is a failure, never an anonymous request: GitHub gives those 60 an hour per IP.
  const noGh = mkdtempSync(join(tmpdir(), "check-gh-tools-nogh-"));
  writeFileSync(join(noGh, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  r = await cli(["status", "acme/widget#1"], { env: { GITHUB_TOKEN: "", GH_TOKEN: "", PATH: noGh } });
  expect(r.code !== 0 && /no GitHub token/.test(r.err) && anonymous.length === 0, "with no token nothing is sent, and the command says why");
  scenario = (n) =>
    n === 1
      ? { http: 429, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 1) } }
      : { merged: true };
  r = await cli(watch("--events", "merged,closed", "acme/widget#1"));
  expect(r.code === 0 && /^MERGED   acme\/widget#1/.test(r.out) && /RATE-LIMITED — waiting \d+s for the reset/.test(r.err), "a rate limit with a named reset within the hour is waited out, armed");
  scenario = (n) => (n === 1 ? { http: 403, body: { message: "You have exceeded a secondary rate limit." }, headers: { "retry-after": "1" } } : { merged: true });
  r = await cli(watch("--events", "merged,closed", "acme/widget#1"));
  expect(r.code === 0 && /^MERGED   acme\/widget#1/.test(r.out) && / waiting \ds for the reset/.test(r.err), "a secondary limit with quota left is waited out for its retry-after, and not for the minute without one");
  scenario = () => ({ http: 403, body: { message: "rate limit" }, headers: { "x-ratelimit-remaining": "0" } });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 7 && /RATE-LIMITED — REST 403 \(resource=core remaining=0/.test(r.err), "a refused request names its resource and quota");
  scenario = () => ({ http: 500, body: { errors: [{ message: "boom" }] } });
  r = await cli(watch("acme/widget#1"));
  expect(r.code === 8 && /the initial poll failed/.test(r.err), "a failed initial poll exits 8");
  scenario = () => ({ run: { id: 41, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" });
  r = await cli(watch("--timeout", "2", ...Array.from({ length: 60 }, (_, i) => `acme/widget#${i + 1}`)));
  expect(r.code === 4, "a watch over 60 items polls them all");
  scenario = () => ({ run: { id: 41, status: "IN_PROGRESS" }, suite: "IN_PROGRESS" });
  const first = cliReady(watch("--timeout", "15", "acme/widget#9"), /^ARM /m);
  const firstArmed = await first.ready;
  const second = await cli(watch("--timeout", "2", "acme/widget#9"));
  const firstDone = await first.done;
  expect(firstArmed && firstDone.code === 143 && second.code === 4, `a second watch of the same items TAKES OVER the first (first exit ${firstDone.code}, second exit ${second.code})`);
  scenario = () => ({ run: failed, comments: [blockComment(H1)] });
  r = await cli(["status", "acme/widget#1"]);
  expect(r.code === 0 && /^STATUS   acme\/widget#1  state=open  verdict=BLOCK  merge=clean  auto-merge=off  check=completed\/failure/.test(r.out), "status reads the verdict AND the merge state on the head");
  // The queue is the base branch's rule, and the pull request's own events say whether it is in it.
  branchRules = [{ type: "merge_queue", parameters: { merge_method: "SQUASH" } }];
  for (const [queueEvents, queued] of [[["added_to_merge_queue"], true], [["added_to_merge_queue", "removed_from_merge_queue"], false]]) {
    scenario = () => ({ run: passed, autoMerge: true, queueEvents });
    r = await cli(["status", "acme/widget#1"]);
    expect(r.code === 0 && / merge-queue=SQUASH /.test(r.out) && / queue=queued /.test(r.out) === queued, `status shows a pull request ${queued ? "in" : "taken out of"} the merge queue (${r.out.trim()})`);
  }
  branchRules = [];

  // The quota. A thread that does not change is asked for again and never counted, by this watch or by
  // another session's: the answers are the host's, whoever read them first.
  scenario = null;
  thread = node("PullRequest", 1, { body: "## Issue\nx", closes: [node("Issue", 9, { comments: planned })], comments: [cm(70, "a note")] });
  await cli(["status", "acme/widget#1"]);
  const before = charged.length;
  r = await cli(watch("--timeout", "4", "--no-arm-wake", "acme/widget#1"));
  expect(r.code === 4 && charged.length === before, `a watch over a pull request that does not change is never charged (exit ${r.code}, charged ${JSON.stringify(charged.slice(before))})`);
  await cli(["status", "acme/widget#1"], { env: { XDG_CACHE_HOME: join(runtime, "another-host") } });
  expect(charged.length > before, "control: the same read on a host without those answers is charged");
  const known = charged.length;
  thread.comments.nodes.push(cm(71, "another note"));
  r = await cli(["status", "acme/widget#1"]);
  expect(r.code === 0 && charged.length === known + 1 && /\/issues\/1\/comments\?/.test(charged.at(-1)), `a new comment costs the one read that carries it (charged ${JSON.stringify(charged.slice(known))})`);
  thread = null;
}

/** header and build: the footer and the trailer block, and the commit-msg hook. */
async function trailer() {
  let r;
  r = await cli(["build", "PR", "--body-file", prBody, ...idArgs]);
  eq(r.out, "## PR\n\nFrom: slug-x-bee\n\n## Issue\nCloses acme/widget#1.\n\nFrom: slug-x-bee\nHarness: OpenCode\nSession: ses_x\nModel: M\nConfidence: documentation reviewed\nAssisted-by: OpenCode M\n", "build PR writes the description with its trailer block as its footer, Assisted-by derived");
  r = await cli(["build", "ANSWER", "refuses", "--to", "peer-bee-worker", "--head", "a".repeat(40), "--body-file", prBody, ...idArgs]);
  expect(r.code === 0 && r.out.startsWith("## ANSWER refuses\n\nFrom: slug-x-bee\nTo: peer-bee-worker\n"), `build writes an ANSWER's decision on its verb line (exit ${r.code}: ${r.err})`);
  r = await cli(["build", "ISSUE", "--from", "a-person-bee", "--body-file", prBody]);
  eq(r.out, "## ISSUE\n\nFrom: a-person-bee\n\n## Issue\nCloses acme/widget#1.\n", "build --from writes a person's description, with no footer");
  r = await cli(["header", "--confidence", "syntax check only"], { env: { CLAUDE_CODE_SESSION_ID: "cc-9", COORD_AGENT: "slug-x-bee", COORD_MODEL: "M" } });
  expect(r.code === 0 && r.out.includes("Harness: Claude Code\nSession: cc-9\n"), "header reads Claude Code's own session id");
  r = await cli(["header", "--agent", "slug-x-bee", "--model", "M", "--confidence", "documentation reviewed"]);
  expect(r.code === 5 && /missing --harness, --session/.test(r.err), "header refuses a block with no session (exit 5)");
  // A reserved slug names the one message it is passed for; the session's record keeps its own.
  const rs = { env: { CLAUDE_CODE_SESSION_ID: "cc-reserved", COORD_AGENT: "" } };
  await cli(["header", "--agent", "own-slug-bee", "--model", "M", "--confidence", "documentation reviewed"], rs);
  r = await cli(["header", "--agent", "keeper", "--model", "M", "--confidence", "documentation reviewed"], rs);
  expect(r.code === 0 && r.out.startsWith("From: keeper\n"), "a message passed --agent keeper is From: keeper");
  r = await cli(["header", "--model", "M", "--confidence", "documentation reviewed"], rs);
  expect(r.code === 0 && r.out.startsWith("From: own-slug-bee\n"), "a reserved slug is never recorded: the next command is the session's own slug again");
  // A name that is no slug is refused before it is recorded, and one that stands in a record holds no session to it.
  {
    const iso = mkdtempSync(join(tmpdir(), "no-slug-"));
    const ro = { env: { CLAUDE_CODE_SESSION_ID: "cc-none", COORD_AGENT: "", GH_STATE_DIR: iso } };
    const head = (...more) => cli(["header", ...more, "--model", "M", "--confidence", "documentation reviewed"], ro);
    try {
      r = await head("--agent", "two-words");
      expect(r.code === 5 && /'two-words' is not a slug: .*such as two-words-worker/.test(r.err), `a name that is no slug is refused, with one that is (exit ${r.code}: ${r.err.trim()})`);
      r = await head("--agent", "two-words-bee");
      expect(r.code === 0 && r.out.startsWith("From: two-words-bee\n"), `the refused name is not recorded (exit ${r.code}: ${r.err.trim()})`);
      const S = await lib("sessions.ts");
      writeFileSync(S.sessionPath(iso, "Claude Code", "cc-none"), JSON.stringify({ agent: "two-words", model: "M" }));
      r = await head("--agent", "own-slug-bee");
      expect(r.code === 0 && r.out.startsWith("From: own-slug-bee\n"), `a recorded name that is no slug holds no session to it (exit ${r.code}: ${r.err.trim()})`);
    } finally {
      rmSync(iso, { recursive: true, force: true });
    }
  }
  // ONE harness session, ONE slug. Two processes that share a harness session id share its
  // environment, so a second --agent would silently take the record over and every hook would
  // resolve the wrong identity.
  {
    const iso = mkdtempSync(join(tmpdir(), "one-slug-"));
    const ro = { env: { CLAUDE_CODE_SESSION_ID: "cc-one", COORD_AGENT: "", GH_STATE_DIR: iso } };
    try {
      r = await cli(["header", "--agent", "slug-one-bee", "--model", "M", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 0 && r.out.startsWith("From: slug-one-bee\n"), "the first slug of a harness session is recorded and used");
      r = await cli(["header", "--agent", "slug-two-bee", "--model", "M", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 5 && /already acts as 'slug-one-bee'/.test(r.err), "a second slug on a recorded harness session is refused (exit 5)");
      // The hooks pass --session, so the refusal must hold with it too: an explicit id names the SAME session.
      r = await cli(["header", "--agent", "slug-two-bee", "--harness", "Claude Code", "--session", "cc-one", "--model", "M", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 5 && /already acts as 'slug-one-bee'/.test(r.err), "the refusal holds when --session names the same session id");
      r = await cli(["header", "--model", "M", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 0 && r.out.startsWith("From: slug-one-bee\n"), "the refused takeover leaves the session's own slug in place");
      r = await cli(["header", "--agent", "keeper", "--model", "M", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 0 && r.out.startsWith("From: keeper\n"), "a reserved slug is still the one message it is passed for");
      // A SUB-AGENT shares its parent's harness session: naming its parent, it signs as itself with
      // Parent:, by the environment or by the flags, and the session's record stays the parent's.
      r = await cli(["header", "--confidence", "documentation reviewed"], { env: { ...ro.env, COORD_AGENT: "child-y-bee", COORD_PARENT: "slug-one-bee" } });
      expect(r.code === 0 && r.out.startsWith("From: child-y-bee\n") && /\nParent: slug-one-bee\n/.test(r.out), `a sub-agent named by COORD_AGENT and COORD_PARENT signs as itself with Parent: (exit ${r.code}: ${r.out.trim()} ${r.err.trim()})`);
      r = await cli(["header", "--agent", "child-y-bee", "--parent", "slug-one-bee", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 0 && r.out.startsWith("From: child-y-bee\n") && /\nParent: slug-one-bee\n/.test(r.out), `a sub-agent named by --agent and --parent signs as itself with Parent: (exit ${r.code}: ${r.out.trim()} ${r.err.trim()})`);
      r = await cli(["header", "--model", "M", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 0 && r.out.startsWith("From: slug-one-bee\n") && !/\nParent:/.test(r.out), "a sub-agent never rewrites the session's record: the parent still signs as itself, with no Parent:");
      r = await cli(["header", "--agent", "child-y-bee", "--parent", "other-z-bee", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 5 && /acts as 'slug-one-bee', so a sub-agent it starts names --parent 'slug-one-bee'/.test(r.err), "a sub-agent whose parent is not the session's own slug is refused (exit 5)");
      r = await cli(["session", "start", "--agent", "slug-one-bee", "--model", "M2"], { ...ro, input: "" });
      expect(r.code !== 5 && !/unknown flag/.test(r.err), `session takes --model like every command (exit ${r.code}: ${r.err.trim()})`);
      r = await cli(["header", "--confidence", "documentation reviewed"], ro);
      expect(r.code === 0 && /\nModel: M2\n/.test(r.out), "the --model session start was given is recorded for the session");
    } finally {
      rmSync(iso, { recursive: true, force: true });
    }
  }
  // A squash commit wraps a description at 72 columns: a wider trailer line would leave it with no trailer block.
  r = await cli(["build", "PR", "--body-file", prBody, "--agent", "wide-slug-bee", "--model", wideModel, "--confidence", "documentation reviewed"], { env: { CLAUDE_CODE_SESSION_ID: "cc-wide", COORD_AGENT: "" } });
  expect(r.code === 5 && r.out === "" && /Assisted-by: is 73 columns, wider than the 72/.test(r.err), "build refuses a trailer line wider than the squash wrap (exit 5), and prints no description");
  r = await cli(["build", "PR", "--body-file", prBody, "--agent", "wide-slug-bee", "--model", wideModel.slice(0, -1), "--confidence", "documentation reviewed"], { env: { CLAUDE_CODE_SESSION_ID: "cc-wide", COORD_AGENT: "" } });
  expect(r.code === 0 && r.out.endsWith("Assisted-by: Claude Code Anthropic Claude Opus 5.5 Extended Thinking Pre\n"), "a trailer line of exactly 72 columns is printed");
  // An automation that runs no model writes the L1 form: Harness, Session and Confidence, with no
  // Model and no Assisted-by (HOP.md section 9; the keeper's ruling on opencharly/opencharly#1790).
  {
    const autoBody = join(runtime, "auto-body.md");
    writeFileSync(autoBody, "## Changes\nx\n\nFrom: refresh-bee-worker\nHarness: GitHub Actions charly-refresh\nSession: run-1\nConfidence: analysed on a live system\n");
    r = await cli(["build", "PR", "--body-file", autoBody, "--no-model", "--agent", "refresh-bee-worker", "--harness", "GitHub Actions charly-refresh", "--session", "run-1", "--confidence", "analysed on a live system"]);
    expect(r.code === 0 && /Harness: GitHub Actions charly-refresh\nSession: run-1\nConfidence: analysed on a live system/.test(r.out) && !/Model:|Assisted-by:/.test(r.out), "build --no-model writes the automation block with no Model and no Assisted-by");
  }
  {
    const dir = mkdtempSync(join(tmpdir(), "commit-msg-"));
    const file = (name, text) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    const hookEnv = { CLAUDE_CODE_SESSION_ID: "cc-hook", COORD_AGENT: "hook-slug-bee", COORD_MODEL: "Provider Model" };
    const f1 = file("m1", "feat: x\n\nbody\n\n---\n\nAll comments should use HOP.\n\nFixes: acme/widget#3\nConfidence: analysed on a live system\nAssisted-by: Fake Model\n");
    r = await cli(["header", "--apply", f1], { env: hookEnv });
    const applied = readFileSync(f1, "utf8");
    const parsed = spawnSync("git", ["interpret-trailers", "--parse", "--no-divider"], { input: applied, encoding: "utf8" }).stdout;
    expect(
      r.code === 0 &&
        parsed === "Fixes: acme/widget#3\nFrom: hook-slug-bee\nHarness: Claude Code\nSession: cc-hook\nModel: Provider Model\nConfidence: analysed on a live system\nAssisted-by: Claude Code Provider Model\n",
      "header --apply fills the HOP trailers after another trailer, derives Assisted-by over a forged one, and git reads them past a --- line",
    );
    r = await cli(["header", "--apply", file("m2", "feat: y\n")], { env: hookEnv });
    expect(r.code === 1 && /Confidence: is missing/.test(r.err), "header --apply refuses a commit without a Confidence: tier (exit 1)");
    r = await cli(["header", "--apply", file("m3", "feat: z\n\nAgent: old\nConfidence: syntax check only\n")], { env: hookEnv });
    expect(r.code === 1 && /'Agent:' trailer/.test(r.err), "header --apply refuses a legacy Agent: trailer by name");
    const f5 = file("m5", "feat: w\n\nConfidence: syntax check only\n");
    r = await cli(["header", "--apply", f5], { env: { ...hookEnv, COORD_MODEL: wideModel } });
    expect(r.code === 1 && /Assisted-by: is 73 columns/.test(r.err) && readFileSync(f5, "utf8") === "feat: w\n\nConfidence: syntax check only\n", "header --apply refuses a trailer line wider than the squash wrap and leaves the message as it was");
    // Who signs a commit: the account's address on main, and no line beside HOP's trailers.
    const plain = "feat: s\n\nbody\n\nConfidence: syntax check only\n";
    const as = (address) => ({ ...hookEnv, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: address });
    const f6 = file("m6", `${plain}Co-authored-by: A <a@example.invalid>\n`);
    r = await cli(["header", "--apply", f6], { env: as("any@example.invalid") });
    expect(r.code === 0 && !/Co-authored-by/.test(readFileSync(f6, "utf8")) && /\nAssisted-by: [^\n]*\n$/.test(readFileSync(f6, "utf8")) && /took out Co-authored-by:/.test(r.err), `header --apply takes a foreign signature out and says so, and lets a new account commit (exit ${r.code}: ${r.err})`);
    authorsOnMain = ["direct@example.invalid", "account@example.invalid"];
    const f7 = file("m7", plain);
    r = await cli(["header", "--apply", f7], { env: as("other@example.invalid") });
    expect(r.code === 1 && /not the one that me's commits have on main/.test(r.err) && !/example\.invalid/.test(r.err) && readFileSync(f7, "utf8") === plain, `header --apply refuses an author address that main does not have, names no address and leaves the message as it was (exit ${r.code}: ${r.err})`);
    r = await cli(["header", "--apply", f7], { env: as("direct@example.invalid") });
    expect(r.code === 1, `header --apply takes no address of a commit that is not a squash commit (exit ${r.code}: ${r.err})`);
    r = await cli(["header", "--apply", f7], { env: as("account@example.invalid") });
    expect(r.code === 0, `header --apply takes the account's address on main (exit ${r.code}: ${r.err})`);
    authorsOnMain = null;
    r = await cli(["header", "--apply", file("m8", plain)], { env: as("other@example.invalid") });
    expect(r.code === 1 && /GitHub could not be asked about it/.test(r.err), `header --apply refuses an author it cannot judge, with the reason (exit ${r.code}: ${r.err})`);
    authorsOnMain = [];
    const f4 = file("m4", "fix: a person's commit\n");
    r = await cli(["header", "--apply", f4], { env: { CLAUDE_CODE_SESSION_ID: "" } });
    expect(r.code === 0 && readFileSync(f4, "utf8") === "fix: a person's commit\n", "header --apply leaves a commit made without an agent session alone");
    rmSync(dir, { recursive: true, force: true });
  }
}

/** comment: judged against the thread, then posted. */
async function comment() {
  scenario = null;
  let r;
  thread = node("Issue", 1, { comments: [cm(1, msg("RCA", "a"))] });
  let before = posts.length;
  r = await cli(["comment", "CLAIM", "acme/widget#1", ...idArgs]);
  expect(r.code === 5 && /no PLAN on the issue/.test(r.err) && posts.length === before, "comment refuses a CLAIM without a PLAN and posts nothing (HOP.md rule 4)");
  thread = node("Issue", 1, { comments: planned });
  r = await cli(["comment", "CLAIM", "acme/widget#1", "--body", "Implementing the PLAN above.", ...idArgs]);
  expect(
    r.code === 0 && posts.at(-1) === "## CLAIM\n\nFrom: slug-x-bee\n\nImplementing the PLAN above.\n\nHarness: OpenCode\nSession: ses_x\nModel: M\nConfidence: documentation reviewed\n" &&
      assigned.at(-1)?.method === "POST" && /watch it: node scripts\/gh\/cli\.ts watch --owned/.test(r.out),
    "comment posts a valid CLAIM in HOP's form, assigns the owner, and prints the watch command",
  );
  {
    // A thread longer than one page of comments: its PLAN sits on the second.
    const chatter = Array.from({ length: 120 }, (_, i) => cm(1000 + i, `note ${i}`));
    thread = node("Issue", 7, { comments: [...chatter, ...planned] });
    const n = posts.length;
    r = await cli(["comment", "CLAIM", "acme/widget#7", "--body", "Implementing the PLAN above.", ...idArgs]);
    expect(r.code === 0 && posts.length === n + 1, "comment reads the whole thread: a PLAN on its second page still admits the CLAIM");
  }
  {
    // An output far longer than the pipe arrives whole: the CLI exits only once the pipe took
    // it. `parse` of a long description is that output; cut off, it is not JSON. The preload
    // hands every stdout write over on a later turn, as a reader that has not taken the bytes
    // yet, so an exit without draining loses them however fast this process reads.
    const dir = mkdtempSync(join(tmpdir(), "gh-pipe-"));
    const file = join(dir, "pr.md");
    writeFileSync(file, `## PR\n\nFrom: author-x-bee\n\n## Issue\nCloses acme/widget#9.\n\n## Changes\n${"a long line of the description\n".repeat(100000)}\nFrom: author-x-bee\nHarness: h\nSession: s\nModel: m\nConfidence: theoretical suggestion\nAssisted-by: h m\n`);
    const deferred = join(dir, "deferred.mjs");
    writeFileSync(deferred, "const real = process.stdout.write.bind(process.stdout);\nprocess.stdout.write = (chunk, encoding, callback) => { setImmediate(() => real(chunk, encoding, callback)); return true; };\n");
    const r2 = spawnSync(process.execPath, ["--import", deferred, join(root, "scripts/gh/cli.ts"), "parse", "--as", "description", "--file", file], { encoding: "utf8", maxBuffer: 1 << 27 });
    let whole = false;
    try {
      JSON.parse(r2.stdout);
      whole = r2.stdout.length > 3_000_000;
    } catch {}
    expect(whole, `an output far longer than the pipe arrives whole (${r2.stdout.length} bytes)`);
    rmSync(dir, { recursive: true, force: true });
  }
  {
    // A request that gets no response names why: fetch's own message is only "fetch failed".
    const closed = createServer();
    await new Promise((done) => closed.listen(0, "127.0.0.1", done));
    const { port } = closed.address();
    await new Promise((done) => closed.close(done));
    const r3 = await cli(["session", "start", "--agent", "slug-x-bee"], { input: "", env: { GITHUB_API_URL: `http://127.0.0.1:${port}` } });
    expect(
      r3.out.includes("network error: fetch failed (ECONNREFUSED"),
      `a request that gets no response names its cause (${r3.out.trim().slice(-120)})`,
    );
  }
  thread = node("Issue", 1, { comments: [...planned, cm(4, msg("CLAIM", "peer-bee-worker"))] });
  before = posts.length;
  r = await cli(["comment", "CLAIM", "acme/widget#1", ...idArgs]);
  expect(r.code === 5 && /owned by peer/.test(r.err) && posts.length === before, "comment refuses a CLAIM over a live owner");
  r = await cli(["comment", "DONE", "acme/widget#1", "--body", "x", ...idArgs]);
  expect(r.code === 5 && /invalid verb 'DONE'/.test(r.err), "comment refuses the removed DONE verb (HOP.md section 3)");
  r = await cli(["comment", "ASK", "acme/widget#1", ...idArgs]);
  expect(r.code === 5 && /an ASK carries at least 1 To:/.test(r.err), "comment refuses an ASK with no To:");
  r = await cli(["comment", "ASK", "acme/widget#1", "--to", "peer-bee-worker", "--to", "keeper", "--body", "where does it stand?", "--dry-run", ...idArgs]);
  expect(r.code === 0 && r.out.startsWith("## ASK\n\nFrom: slug-x-bee\nTo: peer-bee-worker\nTo: keeper\n\nwhere does it stand?\n\nHarness: OpenCode"), "comment --dry-run writes one To: line per addressee, the footer last, and posts nothing");
  r = await cli(["comment", "ASK", "acme/widget#1", "--to", "peer-bee-worker", "--body", "q", "--dry-run", ...idArgs]);
  expect(r.code === 0, `comment --dry-run judges a message and posts nothing (exit ${r.code})`);
  r = await cli(["comment", "SPIKE", "acme/widget#1", "--body", "Tried z; rc=0 now.", "--dry-run", ...idArgs]);
  expect(r.code === 5 && /a SPIKE takes supports or refutes/.test(r.err), "comment refuses a SPIKE whose verb line states no stance");
  r = await cli(["comment", "SPIKE", "acme/widget#1", "refutes", "--body", "Tests the RCA above.\nCandidate: z.", "--dry-run", ...idArgs]);
  expect(r.code === 0 && r.out.startsWith("## SPIKE refutes\n\nFrom: slug-x-bee\n"), "comment writes a SPIKE's stance on its verb line");
  const spikeOnly = thread;
  thread = node("Issue", 1, { comments: [] });
  r = await cli(["comment", "SPIKE", "acme/widget#1", "supports", "--body", "Tried z; rc=0 now.", "--dry-run", ...idArgs]);
  expect(r.code === 5 && /no RCA before it to test/.test(r.err), "comment refuses a SPIKE on an issue without an RCA (HOP.md section 4)");
  const answerTo = (body) => cli(["comment", "ANSWER", "acme/widget#12", "--to", "pr-validator", "--head", "b".repeat(40), "--body", body, "--dry-run", ...idArgs]);
  thread = node("PullRequest", 12, { comments: [cm(5, blockComment("a".repeat(40)).body, iso(60), "github-actions")] });
  r = await answerTo("All fixed.");
  expect(r.code === 5 && /leaves findings of the BLOCK open: 1 /.test(r.err), "comment refuses an ANSWER that leaves a finding of the BLOCK open (HOP.md rule 13)");
  r = await answerTo(`1. Fixed at ${"b".repeat(40)}.`);
  expect(r.code === 0, `comment takes an ANSWER that disposes of every finding (exit ${r.code})`);
  const answer = (...args) => cli(["comment", "ANSWER", "acme/widget#12", ...args, "--head", "b".repeat(40), "--dry-run", ...idArgs]);
  r = await answer("--to", "peer-bee-worker", "--body", "The branch is free.");
  expect(r.code === 0, `comment takes an ANSWER to a peer while a finding of the BLOCK is open (exit ${r.code})`);
  r = await answer("approves", "--to", "pr-validator", "--body", "I read the change at this head.");
  expect(r.code === 0, `comment takes an ANSWER approves while a finding of the BLOCK is open (exit ${r.code})`);
  r = await cli(["comment", "ASK", "acme/widget#12", "--to", "pr-validator", "--body", "Which line?", "--dry-run", ...idArgs]);
  expect(r.code === 0, `comment takes an ASK to the validator while a finding of the BLOCK is open (exit ${r.code})`);
  thread = { ...thread, state: "CLOSED" };
  r = await answerTo("The work goes on in acme/widget#13.");
  expect(r.code === 0, `comment takes the ANSWER on a closed pull request that links its successor (exit ${r.code})`);
  thread = spikeOnly;
  r = await cli(["comment", "ANSWER", "acme/widget#1", "supports", "--to", "peer-bee-worker", "--body", "x", "--dry-run", ...idArgs]);
  expect(r.code === 5 && /an ANSWER takes nothing, or approves or refuses/.test(r.err), "comment refuses an ANSWER with another verb's stance");
  r = await cli(["comment", "CLAIM", "acme/widget#1", "--to", "peer-bee-worker", "--to", "keeper", "--dry-run", ...idArgs]);
  expect(r.code === 5 && /a CLAIM carries at most 1 To:/.test(r.err), "comment refuses a CLAIM with two To:");
  r = await cli(["comment", "ASK", "acme/widget#1", "takeover", "earliest", "--to", "peer-bee-worker", "--body", "x", "--dry-run", ...idArgs]);
  expect(r.code === 0 && /^## ASK takeover \d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z\n/.test(r.out), "comment ASK takeover earliest writes a UTC minute on the verb line");
  r = await cli(["comment", "ASK", "acme/widget#1", "takeover", "2020-01-01T00:00Z", "--to", "peer-bee-worker", "--body", "x", "--dry-run", ...idArgs]);
  expect(r.code === 5 && /earlier than Time from now/.test(r.err), "comment refuses a takeover time earlier than Time from now");
  r = await cli(["comment", "ISSUE", "acme/widget#1", "--body", "x", "--dry-run", ...idArgs]);
  expect(r.code === 5 && /is a description/.test(r.err), "comment refuses a description verb on a thread");
  const auto = ["--agent", "pr-validator", "--harness", "GitHub Actions", "--session", "run-1", "--confidence", "analysed on a live system"];
  r = await cli(["comment", "ASK", "acme/widget#1", "--to", "peer-bee-worker", "--body", "x", "--dry-run", ...auto]);
  expect(r.code === 5 && /missing --model/.test(r.err), "an automation's message without --no-model is refused: charly's profile requires Model:");
  r = await cli(["comment", "ASK", "acme/widget#1", "--to", "peer-bee-worker", "--body", "x", "--dry-run", "--no-model", ...auto]);
  expect(r.code === 0 && /\n\nHarness: GitHub Actions\nSession: run-1\nConfidence: analysed on a live system\n+$/.test(r.out) && !/Model:/.test(r.out), "comment --no-model writes an automation's message: Harness:, no Model: (HOP.md section 9)");
  r = await cli(["build", "ASK", "--to", "peer-bee-worker", "--body-file", prBody, "--no-model", ...auto]);
  expect(r.code === 0 && /\n\nHarness: GitHub Actions\nSession: run-1\nConfidence: analysed on a live system\n+$/.test(r.out) && !/Model:/.test(r.out), "build --no-model writes an automation's message: Harness:, no Model: (HOP.md section 9)");
  r = await cli(["build", "ASK", "--to", "peer-bee-worker", "--body-file", prBody, ...auto]);
  expect(r.code === 5 && /missing --model/.test(r.err), "build without --no-model refuses an automation's message with no Model:");
  r = await cli(["build", "PR", "--body-file", prBody, "--no-model", ...auto]);
  expect(r.code === 0 && /\n\nFrom: pr-validator\nHarness: GitHub Actions\nSession: run-1\nConfidence: analysed on a live system\n+$/.test(r.out) && !/Model:|Assisted-by:/.test(r.out), "build PR --no-model ends with a trailer block without Model: or Assisted-by:");
  r = await cli(["slug", "1Password_User"]);
  expect(r.code === 0 && r.out === "password-user-worker\n", "slug writes an account name as a slug (HOP.md section 12)");
  r = await cli(["comment", "PASS", "acme/widget#1", "--to", "peer-bee-worker", "--head", H1, ...idArgs]);
  expect(r.code === 5 && /judges a pull request head/.test(r.err), "comment refuses a verdict on an issue");
  thread = node("PullRequest", 2, { body: "## PR\n\nFrom: slug-x-bee\n\n## Issue\nx\n\nFrom: slug-x-bee\nHarness: OpenCode" });
  r = await cli(["comment", "BLOCK", "acme/widget#2", "--to", "peer-bee-worker", "--head", H1, "--body", "1. x", ...idArgs]);
  expect(r.code === 5 && /never one of the pull request's authors/.test(r.err), "comment refuses a verdict from the pull request's author");
  r = await cli(["comment", "CLAIM", "acme/widget#2", ...idArgs]);
  expect(r.code === 5 && /belongs on the issue/.test(r.err), "comment refuses an issue verb on a pull request");
  r = await cli(["comment", "APPROVE", "acme/widget#1", ...idArgs]);
  expect(r.code === 5 && /invalid verb/.test(r.err), "comment refuses a verb outside HOP's twelve");
}

/** pr-check: a description and its diff, pushed or not. */
async function prCheck() {
  let r;
  {
    // pr-check --json, the gate's form: the item, the head, the author and every finding by its rule
    // id, read from a real worktree's committed diff, the issue's thread and DESIGN.md at main.
    const wt = mkdtempSync(join(tmpdir(), "pr-check-wt-"));
    const ident = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
    const git = (...a) => execFileSync("git", ["-C", wt, ...a], { encoding: "utf8", env: { ...process.env, ...ident } }).trim();
    git("init", "-q", "-b", "main");
    git("remote", "add", "origin", "https://github.com/acme/widget.git");
    writeFileSync(join(wt, "README.md"), "x\n");
    git("add", "README.md");
    git("commit", "-q", "-m", "base");
    const base = git("rev-parse", "HEAD");
    mkdirSync(join(wt, "scripts"), { recursive: true });
    writeFileSync(join(wt, "scripts", "x.ts"), "export const x = 1;\n");
    git("add", "scripts/x.ts");
    git("commit", "-q", "-m", "code");
    const head = git("rev-parse", "HEAD");
    const row = (id, q) => `| the change | ${id} — "${q}" | conforms — it holds |`;
    const description = (rows) => [
      "## PR\n\nFrom: author-x-bee",
      "## Issue\nCloses acme/widget#9.",
      "## Problem statement\nThe check passed on a finding.\n- Observed behaviour: exit 0\n- Expected behaviour: exit 1",
      "## Root cause analysis\nThe exit status was dropped.",
      "## Spike\nSupports the root cause analysis: with the status kept, the check exits 1.",
      "## Changes\nOne script.",
      "## Verification\n- Gate: ran.\n- Changed path ran live: yes.\n- Cold read: passed.",
      `## Rulebook compliance\n- C3 — the map.\n\n### Plan conformance\n**Winning candidate:** (a) — one script\n\n| Planned change | Governing requirement | Disposition |\n|---|---|---|\n${rows.join("\n")}`,
      "## Change classification\n- Change class: tooling.",
      "---",
      "All comments on this pull request should use [HOP](https://github.com/opencharly/opencharly/blob/main/HOP.md).",
      "From: author-x-bee\nHarness: Claude Code\nSession: s1\nModel: Anthropic Claude Opus 5.5\nConfidence: analysed on a live system\nAssisted-by: Claude Code Anthropic Claude Opus 5.5",
    ].join("\n\n");
    thread = node("Issue", 9, { comments: [
      cm(1, msg("RCA", "author-x-bee")),
      cm(2, msg("SPIKE", "author-x-bee", { body: "Tests the RCA above.\n\n**Winner:** (a)\n\n`make check` printed ok (exit 0)." })),
      cm(3, msg("PLAN", "author-x-bee")),
      cm(4, msg("CLAIM", "author-x-bee")),
    ] });
    const run = async (rows) => {
      writeFileSync(join(wt, "body.md"), description(rows));
      return cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "acme/widget", "--worktree", wt, "--base", base, "--title", "feat(gh): one script", "--json"]);
    };
    const parsed = (out) => {
      try {
        return JSON.parse(out);
      } catch {
        return null;
      }
    };
    const d1 = row("D-DEMO-5", "no retry loop, no suppressed error");
    let pj = await run([d1, row("D-DEMO-90", "anything")]);
    let o = parsed(pj.out);
    expect(
      pj.code === 1 && o?.item === "acme/widget (not yet opened)" && o.head === head && o.author === "author-x-bee" &&
        JSON.stringify(o.findings) === JSON.stringify([{ id: "C3", what: "D-DEMO-90 has no row in DESIGN.md" }]),
      `pr-check --json gives the item, the head, the author and each finding by its rule id, and exits 1 on a finding (exit ${pj.code}: ${pj.out.trim()} ${pj.err.trim()})`,
    );
    // Before the pull request opens the issue is read from the description too.
    for (const [line, what] of [
      ["Part of acme/widget#9.", "the description names no issue it implements"],
      ["Closes acme/widget#10.", "acme/widget#10, the issue the description names, does not exist or cannot be read"],
    ]) {
      writeFileSync(join(wt, "other.md"), description([d1]).replace("Closes acme/widget#9.", line));
      const got = await cli(["pr-check", "--body-file", join(wt, "other.md"), "--repo", "acme/widget", "--worktree", wt, "--base", base, "--title", "feat(gh): one script", "--json"]);
      expect(
        got.code === 1 && JSON.stringify(parsed(got.out)?.findings) === JSON.stringify([{ id: "L3", what }]),
        `pr-check judges '${line}' by the description before its pull request opens (exit ${got.code}: ${got.out.trim()} ${got.err.trim()})`,
      );
    }
    pj = await run([d1, row("D-DEMO-1", "Comments describe present code"), row("D-DEMO-2", "Live boundaries are tested against the real service")]);
    // A commit that is not on GitHub yet is judged by who signs it, in an agent session.
    const mind = { CLAUDE_CODE_SESSION_ID: "cc-mind", COORD_AGENT: "author-x-bee", COORD_MODEL: "M" };
    const local = ["pr-check", "--body-file", join(wt, "body.md"), "--repo", "acme/widget", "--worktree", wt, "--base", base, "--title", "feat(gh): one script", "--json"];
    authorsOnMain = ["account@example.invalid"];
    o = parsed((await run([d1])).out);
    expect(o?.findings.length === 0, `pr-check leaves a person's commits alone (${JSON.stringify(o?.findings)})`);
    branchOnGitHub = { ref: "refs/heads/main", object: { sha: head } };
    o = parsed((await cli(local, { env: mind })).out);
    expect(o?.findings.length === 0, `pr-check leaves the commits that GitHub has of the branch alone, before the pull request opens (${JSON.stringify(o?.findings)})`);
    branchOnGitHub = null;
    o = parsed((await cli(local, { env: mind })).out);
    expect(o?.findings.length === 1 && o.findings[0].id === "L3" && /^commit [0-9a-f]+: the author's address is not the one/.test(o.findings[0].what), `pr-check names a commit here whose author's address main does not have (${JSON.stringify(o?.findings)})`);
    authorsOnMain = [];
    // An automation's block (HOP.md section 9, L1's automation example) carries no Model and no
    // Assisted-by; pr-check must not report the missing Model (opencharly/opencharly#1790).
    const autoDesc = description([d1]).replace(/Model: [^\n]*\n/, "").replace(/Assisted-by: [^\n]*\n?/, "");
    writeFileSync(join(wt, "auto.md"), autoDesc);
    {
      const pa = await cli(["pr-check", "--body-file", join(wt, "auto.md"), "--repo", "acme/widget", "--worktree", wt, "--base", base, "--title", "feat(gh): one script", "--json"]);
      let ao = null;
      try { ao = JSON.parse(pa.out); } catch {}
      const ws = JSON.stringify(ao?.findings ?? []);
      expect(!/the trailer block has no Model/.test(ws), `pr-check accepts an automation's trailer block with no Model (${ws})`);
    }

    o = parsed(pj.out);
    expect(
      pj.code === 0 && o?.author === "author-x-bee" && o.head === head && Array.isArray(o.findings) && o.findings.length === 0,
      `pr-check --json exits 0 with no findings on a description that keeps the contract (exit ${pj.code}: ${pj.out.trim()} ${pj.err.trim()})`,
    );
    // The hook mode: the git pre-push hooks hand over the refs; a branch with an open pull request is
    // judged in the local mode against its live description, so a push the gate would refuse is refused.
    git("update-ref", "refs/remotes/origin/main", base);
    const pushed = `refs/heads/feat/x ${head} refs/heads/feat/x ${"0".repeat(40)}\n`;
    const keeps = description([d1, row("D-DEMO-1", "Comments describe present code"), row("D-DEMO-2", "Live boundaries are tested against the real service")]);
    const hookRun = () => cli(["pr-check", "--push", "https://github.com/acme/widget.git"], { cwd: wt, input: pushed });
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: keeps }];
    // The pushed branch's open pull request is a thread of its own, closing the issue it implements.
    const issue9 = thread;
    thread = node("PullRequest", 12, { closes: [issue9] });
    let pp = await hookRun();
    expect(pp.code === 0 && /acme\/widget#12 — the pushed commits/.test(pp.out) && /pr-check: OK/.test(pp.out), `the hook mode passes refs whose open pull request keeps the contract (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    // The platform of a Claude Code cloud session adds a notice below a description. The gate takes it
    // off GitHub's text after the push, so before the push it is no finding, and other text still is.
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: keeps.trimEnd() + platformNotice }];
    pp = await hookRun();
    expect(pp.code === 0 && /pr-check: OK/.test(pp.out), `the hook mode judges the text without the platform's notice (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: `${keeps.trimEnd()}\n\nmore text${platformNotice}` }];
    pp = await hookRun();
    expect(pp.code === 1 && /FINDING  L1: /.test(pp.out), `the hook mode refuses other text below the trailer block (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: description([d1, row("D-DEMO-90", "anything")]) }];
    pp = await hookRun();
    expect(pp.code === 1 && /FINDING  C3: D-DEMO-90 has no row in DESIGN\.md/.test(pp.out), `the hook mode refuses refs whose open pull request breaks the contract, with the gate's rule id (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    // The pull request's thread is judged as the gate judges it: a BLOCK addressed to the author with no
    // ANSWER holds the push, so the next run cannot fail its contract check on it.
    thread = node("PullRequest", 12, { closes: [issue9], comments: [cm(51, blockComment(head, "author-x-bee").body, iso(60), "github-actions")] });
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: keeps }];
    pp = await hookRun();
    expect(pp.code === 1 && /FINDING  C1: BLOCK 51 has no ANSWER from author-x-bee/.test(pp.out), `the hook mode refuses refs whose open pull request holds a BLOCK with no ANSWER from its author (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    // A thread that cannot be read is no pass: with pull request 12's thread not served (the local
    // GitHub answers 404 for it), the hook mode exits non-zero and names the pull request.
    thread = issue9;
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: keeps }];
    pp = await hookRun();
    expect(pp.code !== 0 && /acme\/widget#12 could not be read/.test(`${pp.out}${pp.err}`), `the hook mode refuses refs whose open pull request's thread cannot be read (exit ${pp.code}: ${`${pp.out}${pp.err}`.trim().slice(0, 300)})`);
    // Every update round below names pull request 12, whose thread is read: it holds no BLOCK.
    thread = node("PullRequest", 12, { closes: [issue9] });
    openPulls = [];
    pp = await hookRun();
    expect(pp.code === 0 && /no open pull request/.test(pp.out), `the hook mode has nothing to judge on a branch with no pull request (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    // The first push is the last moment at which a commit can be made again.
    authorsOnMain = ["account@example.invalid"];
    const pushAs = (input) => cli(["pr-check", "--push", "https://github.com/acme/widget.git"], { cwd: wt, input, env: mind });
    pp = await pushAs(pushed);
    expect(pp.code === 1 && /FINDING  L3: commit [0-9a-f]+: the author's address is not the one/.test(pp.err), `the hook mode refuses a first push of a commit whose author's address main does not have (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    pp = await pushAs(`refs/heads/feat/x ${head} refs/heads/feat/x ${head}\n`);
    expect(pp.code === 0, `the hook mode leaves the commits that GitHub has alone (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: keeps }];
    pullsByNumber = { 12: { number: 12, title: "feat(gh): one script", head: { ref: "feat/x", sha: head } } };
    pp = await pushAs(pushed);
    expect(pp.code === 0 && /pr-check: OK/.test(pp.out), `an update round leaves the commits of the pushed head alone (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    // A repository's default branch may have another name, and a new repository has none on GitHub yet.
    git("update-ref", "-d", "refs/remotes/origin/main");
    git("update-ref", "refs/remotes/origin/stable", head);
    openPulls = [];
    pp = await pushAs(pushed);
    expect(pp.code === 0, `the hook mode leaves the commits of a default branch with another name alone (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    git("update-ref", "refs/remotes/origin/stable", base);
    openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "stable" }, body: keeps }];
    pp = await pushAs(pushed);
    expect(pp.code === 0 && /pr-check: OK/.test(pp.out), `an update round is judged against the pull request's own base (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    git("update-ref", "-d", "refs/remotes/origin/stable");
    openPulls = [];
    pp = await pushAs(pushed);
    expect(pp.code === 1 && (pp.err.match(/FINDING  L3/g) ?? []).length === 2, `the hook mode judges every commit of a new repository's first push (exit ${pp.code}: ${pp.out.trim()} ${pp.err.trim()})`);
    git("update-ref", "refs/remotes/origin/main", base);
    pullsByNumber = {};
    authorsOnMain = [];
    // The keeper approved the pull request's head, and the push replaces it: the hook refuses that until
    // the thread holds a BLOCK of the approved head, or an ASK to the keeper naming the new one.
    {
      writeFileSync(join(wt, "NOTES.md"), "x: 1\n");
      git("add", "NOTES.md");
      git("commit", "-q", "-m", "a guarded file");
      const next = git("rev-parse", "HEAD");
      openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: keeps }];
      pullsByNumber = { 12: { number: 12, title: "feat(gh): one script", head: { ref: "feat/x", sha: head } } };
      const approval = cm(71, msg("ANSWER", "keeper", { stance: "approves", to: ["author-x-bee"], head, body: "Approved." }), iso(90), "k1");
      const pushOver = async (...since) => {
        thread = node("PullRequest", 12, { closes: [issue9], comments: [approval, ...since] });
        const r = await cli(["pr-check", "--push", "https://github.com/acme/widget.git"], { cwd: wt, input: `refs/heads/feat/x ${next} refs/heads/feat/x ${head}\n` });
        return { code: r.code, said: `${r.out.trim()} ${r.err.trim()}` };
      };
      const lost = `FINDING  C12: the keeper approved head ${head} (ANSWER 71), and this push replaces it with ${next}`;
      let v = await pushOver();
      expect(v.code === 1 && v.said.includes(lost), `the hook mode refuses a push that voids the keeper's approval of the head it replaces (exit ${v.code}: ${v.said.slice(0, 400)})`);
      v = await pushOver(cm(72, msg("ASK", "author-x-bee", { to: ["keeper"], head: next, body: "Please approve this head: the base moved." }), iso(60), "author-x-bee"));
      expect(v.code === 0, `the hook mode passes it once an ASK to the keeper names the new head (exit ${v.code}: ${v.said.slice(0, 400)})`);
      v = await pushOver(cm(73, blockComment(head, "author-x-bee").body, iso(60), "github-actions"), cm(74, msg("ANSWER", "author-x-bee", { to: ["pr-validator"], head: next, body: "1. fixed." }), iso(30), "author-x-bee"));
      expect(v.code === 0, `the hook mode passes the fix of an approved head that was blocked since (exit ${v.code}: ${v.said.slice(0, 400)})`);
      git("reset", "-q", "--hard", head);
      openPulls = [];
      pullsByNumber = {};
      thread = node("PullRequest", 12, { closes: [issue9] });
    }
    // The gate's own run, on an opened pull request with the keeper set: a guarded change whose head no
    // keeper has approved yet exits 3 with no finding, and the approval of that head makes it 0.
    {
      const signedBy = (id, login, at, stance = "approves") => cm(id, msg("ANSWER", "keeper", { stance, to: ["author-x-bee"], head: at, body: "Approved." }), iso(60), login);
      const gateRun = async (comments, rows = null, file = { filename: "README.md" }, item = "acme/widget#12") => {
        rows ??= [d1, row("D-DEMO-1", "Comments describe present code"), row("D-DEMO-2", "Live boundaries are tested against the real service")];
        thread = node("PullRequest", 12, { closes: [issue9], comments });
        writeFileSync(join(wt, "gate.md"), description(rows));
        pullsByNumber = { 12: { number: 12, title: "feat(gh): one script", head: { ref: "feat/x", sha: head } } };
        pullFiles = [file].flat().map((f) => ({ status: "modified", additions: 1, deletions: 0, ...f }));
        const r = await cli(["pr-check", item, "--body-file", join(wt, "gate.md"), "--json"], { env: { AI_REVIEW_MAINTAINER: "k1,k2" } });
        return { code: r.code, o: parsed(r.out), said: `${r.out.trim()} ${r.err.trim()}`.slice(0, 400) };
      };
      let g = await gateRun([]);
      expect(g.code === 3 && g.o?.findings.length === 0 && g.o.awaited === `C12: a guarded change (README.md) awaits the keeper's ANSWER approves naming head ${head}`, `pr-check exits 3 with no finding while the keeper's approval of the head is awaited (exit ${g.code}: ${g.said})`);
      g = await gateRun([], null, { filename: "docs/readme.txt", status: "renamed", previous_filename: "README.md" });
      expect(g.code === 3 && /a guarded change \(README\.md\)/.test(g.o?.awaited ?? ""), `a guarded file moved elsewhere awaits the approval too (exit ${g.code}: ${g.said})`);
      g = await gateRun([], null, { filename: "scripts/gh/x.ts" }, "OpenCharly/opencharly#12");
      expect(g.code === 3 && /a guarded change \(scripts\/gh\/x\.ts\)/.test(g.o?.awaited ?? ""), `a repository's guarded paths hold however the caller spells its name (exit ${g.code}: ${g.said})`);
      g = await gateRun([], null, [...Array.from({ length: 100 }, (_, i) => ({ filename: `docs/${i}.txt` })), { filename: "README.md" }]);
      expect(g.code === 3 && /a guarded change \(README\.md\)/.test(g.o?.awaited ?? ""), `a guarded file after the first hundred is seen (exit ${g.code}: ${g.said})`);
      // The rules of the validator, on an opened pull request: read at its head over the API.
      const atHead = `opencharly/opencharly/DESIGN.md?ref=${head}`;
      for (const [text, code, said] of [["no row\n", 1, /would be given its rules from this change: DESIGN\.md: no table/], [undefined, 1, /DESIGN\.md is missing, and the validator is given it/], [null, 5, /403/]]) {
        servedFiles = text === undefined ? {} : { [atHead]: text };
        g = await gateRun([], null, { filename: "DESIGN.md" }, "opencharly/opencharly#12");
        expect(g.code === code && said.test(g.said), `a file the validator is given is judged at the pull request's head: ${said.source} (exit ${g.code}: ${g.said})`);
      }
      servedFiles = {};
      g = await gateRun([signedBy(61, "k1", "0".repeat(40))]);
      expect(g.code === 3 && g.o?.findings.length === 0, `an approval of an earlier head leaves the head's own awaited (exit ${g.code}: ${g.said})`);
      g = await gateRun([cm(63, msg("ASK", "author-x-bee", { to: ["keeper"], head, body: "May this gate land?" }), iso(60))], null, { filename: "scripts/check-x.mjs" });
      expect(g.code === 3 && g.o?.findings.length === 0 && g.o.awaited === `C12: this change awaits the keeper's ANSWER approves naming head ${head}`, `an ASK to the keeper naming the head makes a change on no list wait (exit ${g.code}: ${g.said})`);
      // The repository's own texts: an AGENTS.md everywhere, and a DESIGN.md, whose rules a map can cite, in a plugin.
      const src = { filename: "docs/readme.txt" };
      noAgentsFile = true;
      g = await gateRun([], null, src);
      expect(g.code === 1 && /acme\/widget has no AGENTS\.md on its default branch/.test(g.said), `a repository without an AGENTS.md is refused (exit ${g.code}: ${g.said})`);
      g = await gateRun([], null, { filename: "AGENTS.md" });
      expect(g.code === 3 && g.o?.findings.length === 0, `but not the change that only adds it (exit ${g.code}: ${g.said})`);
      noAgentsFile = false;
      servedFiles = { "acme/widget/DESIGN.md?ref=HEAD": "**D-DEMOWORD-1 The word makes one thing.**\n" };
      g = await gateRun([], [d1, row("D-DEMOWORD-1", "The word makes one thing")]);
      expect(g.code === 3 && g.o?.findings.length === 0, `a rule of the repository's own DESIGN.md can be cited (exit ${g.code}: ${g.said})`);
      // No code lands that uses an archived repository of the org; a page may tell of it, and one that leads nowhere is none.
      servedFiles = { [`acme/widget/cmd/go.mod?ref=${head}`]: "module x\nrequire (\n\tgithub.com/acme/given-up v1.0.0\n\tgithub.com/acme/alive v1.0.0\n\tgithub.com/acme/nowhere v1.0.0\n)\n" };
      g = await gateRun([], null, src);
      expect(g.code === 1 && g.o?.findings.length === 1 && /the code of acme\/widget uses acme\/given-up, which is archived/.test(g.said), `code that uses an archived repository is refused (exit ${g.code}: ${g.said})`);
      g = await gateRun([], null, { filename: "docs/page.md" });
      expect(!/is archived/.test(g.said), `a page lands in such a repository (exit ${g.code}: ${g.said})`);
      servedFiles = {};
      g = await gateRun([], [d1, row("D-DEMO-90", "anything")]);
      expect(g.code === 1 && g.o?.findings.length === 1 && g.o.findings[0].id === "C3" && !!g.o.awaited, `a finding beside an awaited approval exits 1, and names only the finding (exit ${g.code}: ${g.said})`);
      g = await gateRun([signedBy(64, "k1", head), signedBy(65, "k1", head, "refuses")]);
      expect(g.code === 3 && g.o?.findings.length === 0 && g.o.awaited.startsWith(`C12: the keeper refused head ${head} (ANSWER 65)`), `the keeper's no holds the head, also after a yes (exit ${g.code}: ${g.said})`);
      g = await gateRun([signedBy(62, "someone", head)]);
      expect(g.code === 1 && g.o?.findings[0]?.id === "C12", `an approval from an account outside the keeper set is a finding (exit ${g.code}: ${g.said})`);
      g = await gateRun([signedBy(63, "k2", head)]);
      expect(g.code === 0 && g.o?.findings.length === 0 && g.o.awaited === undefined, `the keeper's approval of the head passes (exit ${g.code}: ${g.said})`);
      // The gate judges the description GitHub holds, because that text becomes the commit on `main`.
      for (const [added, code] of [["", 0], [platformNotice, 1]]) {
        pullsByNumber = { 12: { ...pullsByNumber[12], body: keeps.trimEnd() + added } };
        const held = await cli(["pr-check", "acme/widget#12", "--json"], { env: { AI_REVIEW_MAINTAINER: "k1,k2" } });
        const ids = (parsed(held.out)?.findings ?? []).map((f) => f.id);
        expect(held.code === code && ids.includes("L1") === (code === 1), `the gate's run ${code ? "refuses a description that holds" : "passes a description without"} the platform's notice (exit ${held.code}: ${held.out.trim().slice(0, 400)} ${held.err.trim()})`);
      }
      // An opened pull request is judged by what GitHub has, and nobody may amend that.
      pullsByNumber = { 12: { ...pullsByNumber[12], body: keeps } };
      authorsOnMain = ["account@example.invalid"];
      const opened = await cli(["pr-check", "acme/widget#12", "--json"], { cwd: wt, env: { ...mind, AI_REVIEW_MAINTAINER: "k1,k2" } });
      expect(opened.code === 0 && parsed(opened.out)?.findings.length === 0, `pr-check leaves the commits of an opened pull request alone (exit ${opened.code}: ${opened.out.trim().slice(0, 400)} ${opened.err.trim()})`);
      authorsOnMain = [];
      pullFiles = null;
      pullsByNumber = {};
      thread = node("PullRequest", 12, { closes: [issue9] });
    }
    // `pr edit` and `pr create` give a description to GitHub only once pr-check passes it, over REST.
    {
      const pr = async (...args) => {
        sent.length = writes.length = 0;
        const r = await cli(["pr", ...args], { cwd: wt });
        return { code: r.code, said: `${r.out}${r.err}`.trim(), sent: [...sent], writes: [...writes] };
      };
      const text = readFileSync(join(wt, "body.md"), "utf8");
      const bad = join(wt, "bad.md");
      writeFileSync(bad, text.replace("## Changes", "## Change"));
      const pull = (ref, sha) => { pullsByNumber = { 12: { number: 12, title: "feat(gh): one script", head: { ref, sha } } }; };
      const refused = (r, code, said, what) => expect(r.code === code && said.test(r.said) && r.writes.length === 0, `${what} (exit ${r.code}, sent ${JSON.stringify(r.writes)}: ${r.said.slice(0, 300)})`);
      const remote = /GET \/repos\/acme\/widget\/pulls\/12\/files/;
      const edit = ["edit", "acme/widget#12", "--body-file", join(wt, "body.md")];
      const create = ["create", "--title", "feat(gh): one script", "--body-file", join(wt, "body.md")];

      // An UPDATE round: the worktree holds the pull request's branch ahead of its pushed head, so the
      // new description is judged against the commits about to be pushed, as the push hook judges them.
      pull("main", base);
      let r = await pr(...edit);
      expect(r.code === 0 && /pr-check: OK — acme\/widget#12 \(update round: the commits about to be pushed\) at /.test(r.said) && r.said.endsWith("https://github.com/acme/widget/pull/12"), `pr edit judges an update round against the worktree's commits, and prints the pull request (exit ${r.code}: ${r.said})`);
      expect(JSON.stringify(r.sent) === JSON.stringify([{ to: "PATCH /repos/acme/widget/pulls/12", body: text }]) && r.writes.length === 1, `pr edit sends the file's text in one REST request and leaves the title alone (${JSON.stringify(r.writes)})`);
      r = await pr(...edit, "--title", "feat(gh): another");
      expect(r.code === 0 && r.sent[0]?.title === "feat(gh): another", `pr edit gives the pull request a new title (exit ${r.code}: ${r.said})`);
      refused(await pr("edit", "acme/widget#12", "--body-file", bad), 1, /no ## Changes section[\s\S]*nothing was sent/, "pr edit sends nothing on a finding");
      refused(await pr(...edit, "--title", "feat(gh)!: one script"), 1, /declares a breaking change/, "pr edit judges the description under the new title");
      // Any other pull request is judged against its pushed head, whose files the local GitHub does not serve.
      const side = git("commit-tree", git("rev-parse", "HEAD^{tree}"), "-p", base, "-m", "a diverged pushed head");
      for (const [ref, sha, what] of [["feat/other", base, "of another branch"], ["main", side, "the worktree does not descend from"], ["main", head, "the worktree stands at"]]) {
        pull(ref, sha);
        refused(await pr(...edit), 5, remote, `pr edit judges a pull request ${what} against its pushed head`);
      }
      pull("main", base);
      refused(await pr("edit", "acme/other#12", "--body-file", join(wt, "body.md")), 5, /acme\/other#12 is not a pull request/, "a branch of the same name in another repository is not the worktree's");
      // At the pushed head, a new title is what the description is judged under too.
      pull("main", head);
      pullFiles = [{ filename: "scripts/x.ts", status: "modified", additions: 1, deletions: 0 }];
      refused(await pr(...edit, "--title", "feat(gh)!: one script"), 1, /declares a breaking change/, "pr edit judges a pushed head under the new title");
      pullFiles = null;
      pullsByNumber = {};

      git("checkout", "-q", "-b", "feat/new");
      r = await pr(...create);
      expect(r.code === 0 && JSON.stringify(r.sent) === JSON.stringify([{ to: "POST /repos/acme/widget/pulls", title: "feat(gh): one script", head: "feat/new", base: "main", body: text, draft: false }]) && r.writes.length === 1, `pr create opens the pull request of the worktree's branch in one REST request (exit ${r.code}: ${r.said}; ${JSON.stringify(r.writes)})`);
      r = await pr(...create, "--draft");
      expect(r.code === 0 && r.sent[0]?.draft === true, `pr create --draft opens a draft (exit ${r.code}: ${r.said})`);
      refused(await pr("create", "--title", "feat(gh): one script", "--body-file", bad), 1, /no ## Changes section[\s\S]*nothing was sent/, "pr create sends nothing on a finding");
      // A repository whose default branch has another name, and that has no `main`.
      defaultBranch = "trunk";
      git("update-ref", "refs/remotes/origin/trunk", base);
      git("update-ref", "-d", "refs/remotes/origin/main");
      r = await pr(...create);
      expect(r.code === 0 && r.sent[0]?.base === "trunk", `pr create opens into the default branch, and judges the commits since it (exit ${r.code}: ${r.said})`);
      git("update-ref", "refs/remotes/origin/main", base);
      git("update-ref", "-d", "refs/remotes/origin/trunk");
      defaultBranch = "main";
      // A pipe gives its text once. This one is gone as soon as it is open, so a second reading fails.
      const pipe = join(wt, "pipe");
      execFileSync("mkfifo", [pipe]);
      const writer = spawn("sh", ["-c", 'exec 3> "$2"; rm "$2"; cat "$1" >&3', "sh", join(wt, "body.md"), pipe], { stdio: "ignore" });
      r = await pr("create", "--title", "feat(gh): one script", "--body-file", pipe);
      writer.kill();
      rmSync(pipe, { force: true });
      expect(r.code === 0 && r.sent[0]?.body === text, `the text pr sends is the one it judged, read once (exit ${r.code}, ${r.sent[0]?.body?.length} characters: ${r.said})`);
      for (const [args, said] of [
        [["close"], /pr takes create or edit/], [[], /pr takes create or edit/], [["create", "--title", "t"], /pr create: --body-file is required/],
        [["create", "--body-file", bad], /pr create: --title is required/], [[...create, "acme/widget#12"], /pr create takes no pull request/],
        [["edit", "--body-file", bad], /pr edit: name one pull request/], [[...edit, "acme/widget#13"], /pr edit: name one pull request/],
        [[...edit, "--draft"], /pr edit takes no --draft/], [[...create, "--repo", "acme/other"], /unknown flag --repo/],
      ]) refused(await pr(...args), 5, said, `pr ${args.map((a) => a.replace(wt, "")).join(" ")} is refused`);
      // Run elsewhere, --worktree names the tree; a clone of no GitHub repository opens nothing.
      const away = await cli(["pr", ...create, "--worktree", wt], { cwd: root });
      expect(away.code === 0 && /acme\/widget \(not yet opened\) at /.test(away.out), `pr create --worktree judges and opens that tree's branch (exit ${away.code}: ${away.out} ${away.err})`);
      git("remote", "set-url", "origin", "https://example.invalid/acme/widget.git");
      refused(await pr(...create), 5, /is not a GitHub repository/, "pr create needs a GitHub repository");
      git("remote", "set-url", "origin", "https://github.com/acme/widget.git");
      git("checkout", "-q", "main");
      rmSync(bad);
    }
    // ONE UPDATE ROUND, THROUGH `pr edit` AND THE PUSH HOOK. The pull request's
    // pushed head carries the live description; a new commit changes the diff's stat; `pr edit`
    // judges the new description before it replaces the live one,
    // and the git push hook judges that live description against the commits being pushed. Each
    // refuses the stale description and passes the one written for the new head.
    {
      const withStat = (n) =>
        keeps.replace("## Changes\nOne script.", `## Changes\nOne script.\n\n\`\`\`\n$ git diff --stat origin/main...HEAD\n scripts/x.ts | ${n} ${"+".repeat(n)}\n\`\`\``);
      const edit = async (bodyFile) => {
        const r = await cli(["pr", "edit", "acme/widget#12", "--body-file", bodyFile], { cwd: wt });
        return { code: r.code, said: `${r.out}${r.err}` };
      };
      const pushHook = (from, to) =>
        runHook("hooks/pr-check-push", ["origin", "https://github.com/acme/widget.git"], `refs/heads/main ${to} refs/heads/main ${from}\n`, { cwd: wt, env: { ...process.env, GH_WATCH_RUNTIME_DIR: runtime, GH_STATE_DIR: join(runtime, "state") } });
      // The pushed state: head carries scripts/x.ts's one line, and the live description pastes it.
      const bodyA = join(wt, "body-a.md");
      const bodyB = join(wt, "body-b.md");
      writeFileSync(bodyA, withStat(1));
      openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: withStat(1) }];
      pullsByNumber = { 12: { number: 12, title: "feat(gh): one script", head: { ref: "main", sha: head } } };
      // The update: a new commit makes scripts/x.ts three lines, and the new description pastes 3.
      writeFileSync(join(wt, "scripts", "x.ts"), "export const x = 1;\nexport const y = 2;\nexport const z = 3;\n");
      git("add", "scripts/x.ts");
      git("commit", "-q", "-m", "update");
      const head2 = git("rev-parse", "HEAD");
      writeFileSync(bodyB, withStat(3));
      let g = await edit(bodyA);
      expect(g.code === 1 && /pasted stat gives scripts\/x\.ts 1 lines; the diff has 3/.test(g.said), `pr edit refuses an update round's stale description, judged against the commits about to be pushed (exit ${g.code}: ${g.said.trim().slice(0, 300)})`);
      g = await edit(bodyB);
      expect(g.code === 0, `pr edit passes the description written for the new head (exit ${g.code}: ${g.said.trim().slice(0, 300)})`);
      let h = await pushHook(head, head2);
      expect(h.code === 1 && /pasted stat gives scripts\/x\.ts 1 lines; the diff has 3/.test(h.said), `the push hook refuses the push while the live description is the stale one (exit ${h.code}: ${h.said.trim().slice(0, 300)})`);
      openPulls = [{ number: 12, title: "feat(gh): one script", base: { ref: "main" }, body: withStat(3) }]; // what pr edit gave it
      h = await pushHook(head, head2);
      expect(h.code === 0 && /pr-check: OK/.test(h.said), `the push hook passes the push once the edited description is live: one update round goes through both (exit ${h.code}: ${h.said.trim().slice(0, 300)})`);
      openPulls = [];
      pullsByNumber = {};
    }
    // The guidance pages the change touches are judged by the facts `charly task verify` decides
    // (scripts/gh/lib/guidance.ts), each by its rule; a page the change deletes is not judged.
    mkdirSync(join(wt, ".agents", "skills", "a", "references"), { recursive: true });
    writeFileSync(join(wt, ".agents", "skills", "a", "references", "real.md"), "the reference\n");
    writeFileSync(join(wt, ".agents", "skills", "a", "SKILL.md"), "see `references/real.md` and `references/gone.md`; run `node scripts/gh/cli.ts issue --blocking`\n");
    git("add", ".agents");
    git("rm", "-q", "README.md");
    git("commit", "-q", "-m", "guidance, and a page deleted");
    o = parsed((await run([d1, row("D-DEMO-1", "Comments describe present code"), row("D-DEMO-2", "Live boundaries are tested against the real service")])).out);
    const guidance = (o?.findings ?? []).filter((f) => f.id === "C1" || f.id === "C7").map((f) => `${f.id}: ${f.what}`);
    expect(
      JSON.stringify(guidance) === JSON.stringify([
        "C7: .agents/skills/a/SKILL.md:1: cli.ts issue takes no --blocking",
        "C1: .agents/skills/a/SKILL.md:1: references/gone.md names no file of its skill",
      ]),
      `pr-check judges the guidance pages the change touches, each finding by its rule, and skips a deleted page (${JSON.stringify(o?.findings)})`,
    );
    rmSync(wt, { recursive: true, force: true });
  }
}

/** pr-check: a change that has a design or the validator's own texts in it, and the tables both are read by. */
async function prCheckTexts() {
  {
    // An UNPUSHED design change with what moves with it and a gate-state census. It is
    // judged against main's DESIGN.md like every change: a row only its own commit holds is no row yet.
    const wt = mkdtempSync(join(tmpdir(), "pr-check-design-"));
    const ident = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
    const git = (...a) => execFileSync("git", ["-C", wt, ...a], { encoding: "utf8", env: { ...process.env, ...ident } }).trim();
    git("init", "-q", "-b", "main");
    writeFileSync(join(wt, "README.md"), "x\n");
    mkdirSync(join(wt, "scripts", "gh"), { recursive: true });
    writeFileSync(join(wt, "scripts", "gh", "cli.ts"), tools());
    git("add", "README.md", "scripts");
    git("commit", "-q", "-m", "base");
    const base = git("rev-parse", "HEAD");
    writeFileSync(join(wt, "DESIGN.md"), "| D-WORKTREE-7 | Only the worktree's own commit holds this row. |\n");
    mkdirSync(join(wt, "design"));
    writeFileSync(join(wt, "design", "schema-baseline.tsv"), "x\n");
    git("add", "DESIGN.md", "design");
    git("commit", "-q", "-m", "design");
    const head = git("rev-parse", "HEAD");
    const body = [
      "## PR\n\nFrom: slug-x-bee",
      "## Issue\nCloses acme/widget#9.",
      "## Problem statement\nThe check passed on a finding.\n- Observed behaviour: exit 0\n- Expected behaviour: exit 1",
      "## Root cause analysis\nThe exit status was dropped.",
      "## Spike\nSupports the root cause analysis: with the status kept, the check exits 1.",
      "## Changes\nOne design row.",
      "## Verification\n- Gate: ran.\n- Changed path ran live: no — prose only.\n- Cold read: passed.",
      "## Rulebook compliance\n- C3 — the map.\n\n### Plan conformance\n**Winning candidate:** (a)\n\n| Planned change | Governing requirement | Disposition |\n|---|---|---|\n| one row | D-WORKTREE-7 — \"Only the worktree's own commit holds this row\" | conforms — it holds |",
      "## Change classification\n- Change class: docs",
      "---\n\nAll comments on this pull request should use [HOP](https://github.com/opencharly/opencharly/blob/main/HOP.md).",
      "From: slug-x-bee\nHarness: Claude Code\nSession: ses_x\nModel: Anthropic Claude Sonnet 5.5\nConfidence: analysed on a live system\nAssisted-by: Claude Code Anthropic Claude Sonnet 5.5",
    ].join("\n\n");
    writeFileSync(join(wt, "body.md"), body);
    thread = node("Issue", 9, { comments: [cm(1, msg("RCA", "slug-x-bee", { session: "ses_x" })), cm(2, msg("SPIKE", "slug-x-bee", { session: "ses_x", body: "Tests the RCA above.\n\n**Winner:** (a)\n\n`make check` printed ok (exit 0)." })), cm(3, msg("PLAN", "slug-x-bee", { session: "ses_x" })), cm(4, msg("CLAIM", "slug-x-bee", { session: "ses_x" }))] });
    contentsReads.length = 0;
    const pj = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", base, "--title", "docs(design): one row", "--json"]);
    let o = null;
    try { o = JSON.parse(pj.out); } catch {}
    expect(
      pj.code === 1 && JSON.stringify(o?.findings) === JSON.stringify([{ id: "C3", what: "D-WORKTREE-7 has no row in DESIGN.md" }]),
      `pr-check judges a design change against main's DESIGN.md, never its own (exit ${pj.code}: ${pj.out.trim()} ${pj.err.trim()})`,
    );
    servedFiles = {
      [`opencharly/opencharly/DESIGN.md?ref=${"7".repeat(40)}`]: "| D-WORKTREE-7 | Only the worktree's own commit holds this row. |\n",
      [`opencharly/opencharly/scripts/gh/validator/context.tsv?ref=${"7".repeat(40)}`]: rulesTable,
      [`opencharly/opencharly/scripts/gh/validator/prompt.md?ref=${"7".repeat(40)}`]: "You judge.\n",
    };
    const named = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", base, "--title", "docs(design): one row", "--ref", "7".repeat(40), "--json"]);
    // The table at that commit names one file more, and the file is nowhere.
    servedFiles[`opencharly/opencharly/scripts/gh/validator/context.tsv?ref=${"7".repeat(40)}`] = `${rulesTable}NONE.md\tNONE.md\twhole\n`;
    const more = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", base, "--title", "docs(design): one row", "--ref", "7".repeat(40)]);
    servedFiles[`opencharly/opencharly/scripts/gh/validator/prompt.md?ref=${"7".repeat(40)}`] = null;
    const unread = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", base, "--title", "docs(design): one row", "--ref", "7".repeat(40)]);
    expect(unread.code === 5 && /403/.test(unread.err), `a file of main's that GitHub does not give stops pr-check: it is not missing (exit ${unread.code}: ${unread.out.trim()} ${unread.err.trim().slice(0, 300)})`);
    servedFiles = {};
    expect(more.code === 1 && /NONE\.md is missing, and the validator is given it/.test(more.out), `pr-check --ref reads the validator's table there too, and a file that is nowhere is a finding (exit ${more.code}: ${more.out.trim()} ${more.err.trim().slice(0, 300)})`);
    expect(named.code === 0, `pr-check --ref reads DESIGN.md at the commit it names (exit ${named.code}: ${named.out.trim()} ${named.err.trim()})`);
    writeFileSync(join(wt, "body.md"), body.replace(/\| Planned change[\s\S]*?it holds \|/, "Design change — one row the design lacked."));
    const oneLine = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", base, "--title", "docs(design): one row", "--json"]);
    expect(oneLine.code === 0, `the one-line form carries a design change's own rows (exit ${oneLine.code}: ${oneLine.out.trim()} ${oneLine.err.trim()})`);
    // The same change on a tree that gives the validator its rules, once with DESIGN.md whole and once
    // without the table of rows the validator is given: that one would stop every review of the org.
    mkdirSync(join(wt, "scripts", "gh", "validator"), { recursive: true });
    writeFileSync(join(wt, "scripts", "gh", "validator", "context.tsv"), rulesTable);
    writeFileSync(join(wt, "scripts", "gh", "validator", "prompt.md"), "You judge.\n");
    const rulesFindings = async (repo = "opencharly/opencharly", id = "C1") => {
      git("add", "DESIGN.md", "scripts");
      git("commit", "-q", "--allow-empty", "-m", "rules");
      const got = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", repo, "--worktree", wt, "--base", base, "--title", "docs(design): one row", "--json"]);
      try { return JSON.parse(got.out).findings.filter((f) => f.id === id).map((f) => f.what); } catch { return [got.out + got.err]; }
    };
    let gives = await rulesFindings();
    expect(gives.length === 0, `a tree that gives the validator every rule has no finding (${gives.join("; ")})`);
    writeFileSync(join(wt, "DESIGN.md"), "no row\n");
    gives = await rulesFindings();
    expect(gives.join() === "the validator would be given its rules from this change: DESIGN.md: no table", `a change that leaves the validator without a rule is a finding (${gives.join("; ")})`);
    gives = await rulesFindings("acme/widget");
    expect(gives.length === 0, `another repository's files give the validator nothing (${gives.join("; ")})`);
    // A page of the umbrella names the commands of the tools it lands with: the head's table decides, not the one of
    // the tools that run the check. A page of any other repository names the umbrella's commands.
    writeFileSync(join(wt, "scripts", "gh", "cli.ts"), tools('  "newcomer": [...IDENTITY_FLAGS, "hive"],'));
    writeFileSync(join(wt, "PAGE.md"), "`cli.ts newcomer --agent a --hive b`\n`cli.ts newcomer --colour`\n`cli.ts nobody`\n");
    git("add", "PAGE.md");
    gives = await rulesFindings(undefined, "C7");
    expect(gives.join("; ") === "PAGE.md:2: cli.ts newcomer takes no --colour; PAGE.md:3: cli.ts nobody is not a command", `a command and its page land in one change, and one the head does not have is a finding (${gives.join("; ")})`);
    const stale = git("rev-parse", "HEAD");
    writeFileSync(join(wt, "PAGE.md"), "`cli.ts newcomer --agent a`\n");
    git("add", "PAGE.md");
    git("commit", "-q", "-m", "a page alone");
    const alone = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", stale, "--title", "docs(design): one row", "--json"]);
    expect(/PAGE\.md:1: cli\.ts newcomer is not a command/.test(alone.out), `a page alone is judged by the tools that run the check, whatever table its branch holds (${alone.out.trim().slice(0, 300)})`);
    git("reset", "-q", "--hard", stale);
    gives = await rulesFindings("acme/widget", "C7");
    expect(gives.length === 3 && gives.every((w) => /is not a command$/.test(w)), `a file of another repository adds no command (${gives.join("; ")})`);
    git("reset", "-q", "--hard", head);
    // The same table, moved: the diff names the old path only as where the file came from.
    mkdirSync(join(wt, "scripts", "gh", "validator"), { recursive: true });
    writeFileSync(join(wt, "scripts", "gh", "validator", "context.tsv"), rulesTable);
    git("add", "scripts");
    git("commit", "-q", "-m", "table");
    const withTable = git("rev-parse", "HEAD");
    mkdirSync(join(wt, "docs"));
    git("mv", "scripts/gh/validator/context.tsv", "docs/rules.tsv");
    git("commit", "-q", "-m", "moved");
    const moved = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", withTable, "--title", "docs(design): one row", "--json"], { env: { AI_REVIEW_MAINTAINER: "k1" } });
    expect(/context\.tsv is deleted or moved/.test(moved.out), `moving the table away is a finding (exit ${moved.code}: ${moved.out.trim().slice(0, 300)})`);
    expect(/this change is guarded/.test(moved.err), `the author is told that a guarded file moved elsewhere needs the sign-off (${moved.err.trim().slice(0, 300)})`);
    git("reset", "-q", "--hard", head);
    writeFileSync(join(wt, "body.md"), body);
    // The same change with ONE code file beside the design is refused, and the design it is judged
    // against is main's: a gate must not let code be written to a local design.
    mkdirSync(join(wt, "scripts"), { recursive: true });
    writeFileSync(join(wt, "scripts", "x.ts"), "export const x = 1;\n");
    git("add", "scripts/x.ts");
    git("commit", "-q", "-m", "code");
    contentsReads.length = 0;
    const mixed = await cli(["pr-check", "--body-file", join(wt, "body.md"), "--repo", "opencharly/opencharly", "--worktree", wt, "--base", base, "--title", "docs(design): one row", "--json"]);
    let mo = null;
    try { mo = JSON.parse(mixed.out); } catch {}
    const mixedFindings = JSON.stringify(mo?.findings ?? []);
    expect(
      mixed.code === 1 && /a pull request carries either a design change or code, never both/.test(mixedFindings),
      `pr-check REFUSES a design change beside code (exit ${mixed.code}: ${mixed.out.trim()} ${mixed.err.trim()})`,
    );
    expect(
      contentsReads.some((u) => /opencharly\/opencharly\/contents\/DESIGN\.md\?ref=main$/.test(u)) && !contentsReads.some((u) => /DESIGN\.md\?ref=(?!main$)/.test(u)),
      `a mixed change is judged against main's design, never the worktree's (${contentsReads.join(" ")})`,
    );
    rmSync(wt, { recursive: true, force: true });
  }
}

/** rules: what the validator is given for a pull request. */
async function rules() {
  // rules: what the validator is given for a pull request, all of it at the one commit it names.
  const dir = mkdtempSync(join(tmpdir(), "rules-"));
  const sha = "5".repeat(40);
  const rule = (path) => `opencharly/opencharly/${path}?ref=${sha}`;
  const DESIGN = "# D\n## 1. A\nwhy a\n| D-DEMO-1 | one |\n## 2. B\nwhy b\n| D-DEMO-2 | two |\n";
  const all = {
    [rule("scripts/gh/validator/prompt.md")]: "You judge.\n",
    [rule("scripts/gh/validator/context.tsv")]: "file\tpath\ttake\nAGENTS.md\tAGENTS.md\tRules\nDESIGN.md\tDESIGN.md\ttables\nrepository.md\t<repository>/AGENTS.md\twhole\n",
    [rule("AGENTS.md")]: "# A\n## Rules\nhold\n### How\nwork\n## Else\nno\n",
    [rule("DESIGN.md")]: DESIGN,
    "acme/widget/AGENTS.md?ref=trunk": "the widget's rules\n",
  };
  const pull = { number: 12, body: "D-DEMO-2 governs it.", base: { repo: { full_name: "acme/widget", default_branch: "trunk" } }, head: { ref: "feat/x", sha: "b".repeat(40) } };
  const give = async (item, files = all, repo = "acme/widget", ...more) => {
    rmSync(dir, { recursive: true, force: true });
    servedFiles = files;
    pullsByNumber = { 12: { ...pull, base: { repo: { ...pull.base.repo, full_name: repo } } } };
    const r = await cli(["rules", item, "--out", dir, ...more], { env: { AI_REVIEW_MAINTAINER: "k1,k2" } });
    let o = null;
    try { o = JSON.parse(r.out); } catch {}
    const text = (name) => { try { return readFileSync(join(dir, name), "utf8"); } catch { return null; } };
    return { code: r.code, o, text, said: `${r.out.trim()} ${r.err.trim()}`.slice(0, 500) };
  };
  const without = (key, value) => { const f = { ...all }; if (value === undefined) delete f[key]; else f[key] = value; return f; };
  const NOTE = (said) => `You judge.\n\n## The keeper's sign-off, as a script read it\n\nThe head you judge is \`${"b".repeat(40)}\`. ${said}\n`;
  const names = (g) => (g.o?.files ?? []).map((f) => f.path.split("/").pop()).join(",");
  pullFiles = [{ filename: "x.go", additions: 1, deletions: 0 }];
  thread = node("PullRequest", 12);
  let g = await give("acme/widget#12");
  expect(
    g.code === 0 && g.o.rules === `opencharly/opencharly@${sha}` && names(g) === "AGENTS.md,DESIGN.md,repository.md" &&
      g.text("prompt.md") === NOTE("The keeper has not signed it off.") && g.text("AGENTS.md") === "## Rules\nhold\n### How\nwork\n" && g.text("repository.md") === "the widget's rules\n",
    `rules gives the prompt, the parts the table names and the repository's own rules, and names their commit (exit ${g.code}: ${g.said})`,
  );
  expect(g.text("DESIGN.md") === "## 1. A\n\n| D-DEMO-1 | one |\n\n## 2. B\nwhy b\n| D-DEMO-2 | two |\n", `rules gives every table of the design, and the section of a cited row whole (${JSON.stringify(g.text("DESIGN.md"))})`);
  expect(
    g.o?.reference_bytes === ["AGENTS.md", "DESIGN.md", "repository.md"].reduce((n, f) => n + Buffer.byteLength(g.text(f)), 0) && g.o.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256)),
    `rules counts the bytes it wrote, the prompt apart (${g.said})`,
  );
  // Only an ANSWER approves of the keeper's, on this head, by an account of the keeper set, is a sign-off.
  const signed = (login, head = "b".repeat(40), stance = "approves") => node("PullRequest", 12, { comments: [cm(77, msg("ANSWER", "keeper", { stance, to: ["slug-x-bee"], head, body: "I approve." }), iso(60), login)] });
  for (const [by, on, said, stance] of [["k1", undefined, "The keeper signed it off: comment 77, by @k1."], ["someone", undefined, "The keeper has not signed it off."], ["k1", "c".repeat(40), "The keeper has not signed it off."], ["k1", undefined, "The keeper has not signed it off.", "refuses"]]) {
    thread = signed(by, on, stance);
    g = await give("acme/widget#12");
    expect(g.code === 0 && g.text("prompt.md") === NOTE(said), `the prompt says what a script read of the sign-off: ${said} (by ${by}; exit ${g.code}: ${g.said} ${JSON.stringify(g.text("prompt.md"))})`);
  }
  thread = node("PullRequest", 12);
  g = await give("acme/widget#12", without("acme/widget/AGENTS.md?ref=trunk"));
  expect(g.code === 0 && names(g) === "AGENTS.md,DESIGN.md", `a repository with no AGENTS.md has no rules of its own to give (exit ${g.code}: ${g.said})`);
  g = await give("acme/widget#12", { ...all, "acme/widget/AGENTS.md?ref=trunk": null });
  expect(g.code === 5 && !existsSync(dir), `a repository's rules that GitHub does not give fail: they are not absent (exit ${g.code}: ${g.said})`);
  const at6 = Object.fromEntries(Object.entries(all).map(([k, v]) => [k.replace(sha, "6".repeat(40)), v.replace("hold", "hold as v1 says")]));
  g = await give("acme/widget#12", { ...all, ...at6, "acme/widget/AGENTS.md?ref=trunk": all["acme/widget/AGENTS.md?ref=trunk"] }, "acme/widget", "--ref", "v1");
  expect(g.code === 0 && g.o.rules === `opencharly/opencharly@${"6".repeat(40)}` && /hold as v1 says/.test(g.text("AGENTS.md")), `rules --ref gives the rules of the commit it names (exit ${g.code}: ${g.said})`);
  pull.body = null;
  g = await give("acme/widget#12");
  pull.body = "D-DEMO-2 governs it.";
  expect(g.code === 0 && !/why b/.test(g.text("DESIGN.md")), `a pull request with no description cites nothing (exit ${g.code}: ${g.said})`);
  g = await give("acme/widget#12", without(rule("AGENTS.md")));
  expect(g.code === 5 && g.o === null, `a rule file that is missing at the commit fails (exit ${g.code}: ${g.said})`);
  g = await give("acme/widget#12", without(rule("DESIGN.md")));
  expect(g.code === 5 && !existsSync(dir), `a failure after the first file leaves no file behind (exit ${g.code}: ${g.said})`);
  g = await give("acme/widget#12", without(rule("AGENTS.md"), "# A\n## Renamed\nhold\n"));
  expect(g.code === 5 && /AGENTS\.md: no heading begins with: Rules/.test(g.said), `a renamed heading fails (exit ${g.code}: ${g.said})`);
  g = await give("acme/widget#12", without(rule("scripts/gh/validator/prompt.md"), "\n"));
  expect(g.code === 5 && /prompt\.md is empty/.test(g.said), `an empty prompt fails (exit ${g.code}: ${g.said})`);
  pullFiles = [{ filename: "DESIGN.md", additions: 1, deletions: 0 }];
  // The local GitHub also holds the umbrella's AGENTS.md at the pull request's default branch: a second
  // copy of the first file, which is not given.
  g = await give("OpenCharly/opencharly#12", { ...all, "opencharly/opencharly/AGENTS.md?ref=trunk": "again\n" }, "opencharly/opencharly");
  expect(g.code === 0 && names(g) === "AGENTS.md,DESIGN.md" && g.text("DESIGN.md") === DESIGN, `a design change is given the whole design, and the umbrella's rules once (exit ${g.code}: ${g.said})`);
  g = await give("acme/widget#12", { ...all, "acme/widget/DESIGN.md?ref=trunk": "x\n" });
  expect(g.code === 0 && !/why a/.test(g.text("DESIGN.md")), `another repository's DESIGN.md is no design change (exit ${g.code}: ${g.said})`);
  writeFileSync(`${dir}.md`, "D-DEMO-1 governs it.");
  g = await give("acme/widget#12", all, "acme/widget", "--body-file", `${dir}.md`);
  rmSync(`${dir}.md`);
  expect(/why a/.test(g.text("DESIGN.md") ?? "") && !/why b/.test(g.text("DESIGN.md") ?? ""), `--body-file is the description the citations are read from (exit ${g.code}: ${g.said})`);
  thread = null;
  g = await give("acme/widget#12");
  expect(g.code === 5 && /acme\/widget#12 could not be read/.test(g.said), `a thread that cannot be read gives no statement about the sign-off (exit ${g.code}: ${g.said})`);
  thread = node("PullRequest", 12);
  rmSync(dir, { recursive: true, force: true });
  for (const env of [undefined, { AI_REVIEW_MAINTAINER: "" }]) {
    const none = await cli(["rules", "acme/widget#12", "--out", dir], { env });
    expect(none.code === 5 && /AI_REVIEW_MAINTAINER lists no account/.test(none.err), `rules without a keeper set fails: it could not tell a signed head (exit ${none.code}: ${none.err.trim().slice(0, 200)})`);
  }
  await give("acme/widget#12");
  const again = await cli(["rules", "acme/widget#12", "--out", dir], { env: { AI_REVIEW_MAINTAINER: "k1" } });
  expect(again.code === 5 && /is not empty/.test(again.err), `rules refuses a directory that holds files (exit ${again.code}: ${again.err.trim().slice(0, 200)})`);
  const bare = await cli(["rules", "acme/widget#12"]);
  expect(bare.code === 5 && /--out <dir>/.test(bare.err), `rules without --out is a usage error (exit ${bare.code}: ${bare.err.trim().slice(0, 200)})`);
  rmSync(dir, { recursive: true, force: true });
  for (const [more, said] of [[["acme/widget#13"], /name one pull request/], [["--bogus", "x"], /unknown flag --bogus/]]) {
    const r = await cli(["rules", "acme/widget#12", ...more, "--out", dir], { env: { AI_REVIEW_MAINTAINER: "k1" } });
    expect(r.code === 5 && said.test(r.err) && !existsSync(dir), `rules refuses ${more.join(" ")} (exit ${r.code}: ${r.err.trim().slice(0, 200)})`);
  }
  rmSync(dir, { recursive: true, force: true });
  servedFiles = {};
  pullsByNumber = {};
  pullFiles = null;
}

/** issue: HOP's issue template, the label axes as labels. */
async function issue() {
  let r;
  const issueBase = ["issue", "--repo", "acme/widget", "--title", "a defect", "--category", "category:runtime", "--type", "type:fix", "--basis", "basis:behavior",
    "--problem", "The box build fails.", "--observed", "mkdir exits 1", "--expected", "the box builds"];
  r = await cli([...issueBase, "--dry-run", ...idArgs]);
  expect(
    r.code === 0 &&
      r.out.startsWith("## ISSUE\n\nFrom: slug-x-bee\n\n## Problem statement\nThe box build fails.\n- Observed behaviour: mkdir exits 1\n- Expected behaviour: the box builds\n\n---\n\nAll comments on this issue should use [HOP](https://github.com/opencharly/opencharly/blob/main/HOP.md).\n\nFrom: slug-x-bee\n") &&
      !/## Root cause analysis|category:|### /.test(r.out.split("labels:")[0]) && r.out.endsWith("labels: category:runtime, type:fix, basis:behavior\n") && created.length === 0,
    "issue --dry-run writes an ISSUE message in HOP's template — the filled sections only, the HOP notice, the trailer block — never the label axes, and names no requires: label the filer did not pass",
  );
  {
    // The description an issue gets ends with the trailer block, so a line the squash would split is refused there too.
    const wideId = idArgs.map((a) => (a === "OpenCode" ? "Claude Code" : a === "M" ? wideModel : a));
    const before = created.length;
    r = await cli([...issueBase, "--dry-run", ...wideId]);
    expect(r.code === 5 && r.out === "" && /Assisted-by: is 73 columns, wider than the 72/.test(r.err), "issue --dry-run refuses a description whose trailer line is wider than the squash wrap (exit 5)");
    r = await cli([...issueBase, ...wideId]);
    expect(r.code === 5 && created.length === before && /Assisted-by: is 73 columns/.test(r.err), "issue refuses that description before it POSTs anything");
  }
  const rca = join(mkdtempSync(join(tmpdir(), "issue-rca-")), "rca.md");
  writeFileSync(rca, "The step writes before its parent exists.\n");
  r = await cli([...issueBase, "--rca-file", rca, "--requires", "requires:podman,requires:kvm", ...idArgs]);
  expect(
    r.code === 0 && created.at(-1)?.labels?.join(",") === "category:runtime,type:fix,basis:behavior,requires:podman,requires:kvm" && created.at(-1)?.body?.includes("## Root cause analysis\nThe step writes"),
    "issue POSTs the three axes and every requires: value as labels, and a given section in the body",
  );
  for (const [flag, heading] of [["--rca-file", "## Root cause analysis"], ["--spike-file", "## Spike"]]) {
    for (const [what, text] of [["that begins with the heading of its section", `${heading}\nSupports: the parent is made first.\n`], ["without text", "\n"]]) {
      writeFileSync(rca, text);
      const filed = created.length;
      r = await cli([...issueBase, flag, rca, ...idArgs]);
      expect(r.code === 5 && created.length === filed && r.err.includes(`${flag}: ${rca} leaves the section '${heading}' empty`), `issue refuses a ${flag} ${what}, before it POSTs anything (exit ${r.code}: ${r.err.trim().slice(0, 200)})`);
    }
  }
  writeFileSync(rca, "Supports: the parent is made first.\n\n### Output\nrc=0\n");
  r = await cli([...issueBase, "--spike-file", rca, "--dry-run", ...idArgs]);
  expect(r.code === 0 && r.out.includes("## Spike\nSupports: the parent is made first.\n\n### Output\nrc=0\n"), "issue takes a file whose own headings are smaller than the section's");
  r = await cli(issueBase.filter((a) => a !== "--observed" && a !== "mkdir exits 1").concat(idArgs));
  expect(r.code === 5 && /--observed is required/.test(r.err), "issue refuses a problem statement without its observed behaviour");
  r = await cli(issueBase.map((a) => (a === "basis:behavior" ? "basis:missing" : a)).concat(idArgs));
  expect(r.code === 5 && /has no label basis:missing/.test(r.err), "issue refuses a label the repo lacks, so no label is created out of band");
  for (const dry of [[], ["--dry-run"]]) {
    const filed = created.length;
    const how = dry.length ? "issue --dry-run" : "issue";
    r = await cli([...issueBase.map((a) => (a === "basis:behavior" ? "basis:old" : a)), ...dry, ...idArgs]);
    expect(r.code === 5 && r.out === "" && created.length === filed && /the label 'basis:old' is retired\. Retired: split into behavior and debt\./.test(r.err), `${how} refuses a retired label the repo still has, and says why it was retired (exit ${r.code}: ${r.err.trim().slice(0, 200)})`);
    r = await cli([...issueBase, "--requires", "requires:unheard", ...dry, ...idArgs]);
    expect(r.code === 5 && r.out === "" && created.length === filed && /no label 'requires:unheard' in acme's taxonomy/.test(r.err), `${how} refuses a label outside the taxonomy (exit ${r.code}: ${r.err.trim().slice(0, 200)})`);
  }
  r = await cli(issueBase.map((a) => (a === "a defect" ? "reject" : a)).concat(idArgs));
  expect(r.code === 5 && /Validation Failed/.test(r.err), "issue surfaces an API label rejection as exit 5");
  r = await cli(issueBase.filter((a) => a !== "--basis" && a !== "basis:behavior").concat(idArgs));
  expect(r.code === 5 && /--basis must be/.test(r.err), "issue refuses without the third axis");
}

/** due, worklist, profile: the derivation. */
async function due() {
  let r;
  [thread, scenario] = [null, null];
  const { open, landedPr, peersLanded, reusedLanded, advancedLanded } = threads();
  search = (q) => (/is:merged/.test(q) ? [landedPr, peersLanded, reusedLanded, advancedLanded] : /label:/.test(q) ? [] : open);
  r = await cli(["due", ...meArgs]);
  expect(
    /^OWNED  acme\/widget#10  claimed\+owed/m.test(r.out) && /^OWNED  acme\/widget#20  pr\+owed/m.test(r.out) && /^OWNED  acme\/widget#13  closes/m.test(r.out) && !/acme\/widget#11/.test(r.out),
    "due derives the watch set: an issue the session owns, its own PR, the issue that PR implements — never a peer's",
  );
  expect(/^DUE  ASK +acme\/widget#10  ASK from peer-bee-worker: please rebase/m.test(r.out) && /^DUE  BLOCK +acme\/widget#20/m.test(r.out), "due lists the unanswered ASK and BLOCK addressed to the session");
  expect(/^DUE  CLOSE +acme\/widget#30/m.test(r.out) && /^DUE  BRANCH +acme\/widget#31  delete the remote branch feat\/x/m.test(r.out),
    "due lists what landed work still owes: the open issue, the remote branch");
  expect(!/acme\/widget#3[23]/.test(r.out), "due never judges a peer's merged pull request");
  expect(!/acme\/widget#34/.test(r.out), "an issue the merged PR only filed is owed no close, whatever GitHub linked");
  expect(/^OWNED  acme\/widget#40  owed/m.test(r.out) && /^DUE  ASK +acme\/widget#40/m.test(r.out), "an ASK to the session on an issue it filed is watched and due, with no comment of its own on the thread");
  expect(/^OWNED  acme\/widget#41  owed/m.test(r.out) && /^DUE  ASK +acme\/widget#41/m.test(r.out), "an ASK addressed To: the session is watched and due on a thread it never posted on");
  expect(/^OWNED  acme\/widget#42  posted /m.test(r.out), "an open issue the session filed is watched until it closes, with nothing addressed to it");
  expect(/^OWNED  acme\/widget#43  posted /m.test(r.out), "an open thread the session posted a message on is watched until it closes");
  expect(/^OWNED  acme\/widget#44  awaited/m.test(r.out), "a thread where the session's ASK is unanswered is watched: it awaits the answer");
  expect(/^OWNED  acme\/widget#45  posted /m.test(r.out), "a thread whose ASK was answered stays watched while it is open");
  expect(/^DUE  ASK +acme\/widget#46/m.test(r.out), "due reads a searched thread whole: an ASK on its second page is due");
  expect(!/^DUE  BRANCH +acme\/widget#35/m.test(r.out), "due owes no deletion of a merged PR's branch name that now heads an open PR (deleting it would close #36)");
  expect(!/^DUE  BRANCH +acme\/widget#37/m.test(r.out), "due owes no deletion of a branch that took commits after its PR merged (deleting it would lose them)");
  expect(searches.some((q) => q === 'org:opencharly is:open "slug-x-bee" in:body,comments is:pr'), "due reads the open threads that name this session");
  // A closed issue stays watched while an ASK to or from the session is unanswered there.
  const closedAskedMe = node("Issue", 50, { state: "CLOSED", comments: [cm(50, msg("RCA", "slug-x-bee", { session: "ses_x" }), iso(120)), cm(51, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "which pin did you land?" }), iso(60))] });
  const closedAwaiting = node("Issue", 51, { state: "CLOSED", comments: [cm(52, msg("ASK", "slug-x-bee", { session: "ses_x", to: ["peer-bee-worker"], body: "is the producer tagged?" }), iso(120)), cm(53, msg("RCA", "slug-x-bee", { session: "ses_x" }), iso(110))] });
  const closedAnswered = node("Issue", 52, { state: "CLOSED", comments: [cm(54, msg("ASK", "slug-x-bee", { session: "ses_x", to: ["peer-bee-worker"], body: "tagged?" }), iso(120)), cm(55, msg("ANSWER", "peer-bee-worker", { to: ["slug-x-bee"], body: "yes" }), iso(60))] });
  const closedPostedOnly = node("Issue", 53, { state: "CLOSED", comments: [cm(56, msg("RCA", "slug-x-bee", { session: "ses_x" }), iso(60))] });
  // A merged pull request's gate notice (an ASK To: its author) ends with the merge: the close-out covers it.
  const mergedWithNotice = node("PullRequest", 54, { state: "MERGED", merged: true, body: "## Issue\nx\n\nFrom: slug-x-bee\nHarness: OpenCode", comments: [cm(57, msg("ASK", "pr-validator", { to: ["slug-x-bee"], body: "Auto-merge was NOT armed" }), iso(60))] });
  // A closed or merged pull request keeps the same rule; only the gate's notice on a merged one is moot.
  const closedPrAsked = node("PullRequest", 55, { state: "CLOSED", comments: [cm(58, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "where did this go?" }), iso(60))] });
  const mergedPrAsked = node("PullRequest", 56, { state: "MERGED", merged: true, comments: [cm(59, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "which tag?" }), iso(60))] });
  const closedPrAnswered = node("PullRequest", 57, { state: "CLOSED", comments: [cm(60, msg("ASK", "slug-x-bee", { session: "ses_x", to: ["peer-bee-worker"], body: "superseded?" }), iso(120)), cm(61, msg("ANSWER", "peer-bee-worker", { to: ["slug-x-bee"], body: "yes" }), iso(60))] });
  // The gate's closing notice asks for the successor's link, and the successor needs a push first (HOP.md rule 15).
  const closedAtLimit = node("PullRequest", 58, { state: "CLOSED", body: "## Issue\nx\n\nFrom: slug-x-bee\nHarness: OpenCode", comments: [cm(62, msg("ASK", "pr-validator", { to: ["slug-x-bee"], body: "Auto-closed: open a clean PR" }), iso(60))] });
  closedThreads = [closedAskedMe, closedAwaiting, closedAnswered, closedPostedOnly, mergedWithNotice, closedPrAsked, mergedPrAsked, closedPrAnswered, closedAtLimit];
  r = await cli(["due", ...meArgs]);
  expect(/^OWNED  acme\/widget#50  owed/m.test(r.out) && /^DUE  ASK +acme\/widget#50  ASK from peer-bee-worker: which pin did you land\?/m.test(r.out), "an ASK to the session on a CLOSED thread is watched and due: closing the issue does not answer it");
  expect(/^OWNED  acme\/widget#51  awaited/m.test(r.out), "a closed thread where the session's own ASK is unanswered is watched: it still awaits the answer");
  expect(!/acme\/widget#5[2347]/.test(r.out), "a closed thread with its ASK answered or only the session's own post, or a merged pull request's gate notice, is not watched");
  expect(/^OWNED  acme\/widget#55  owed/m.test(r.out) && /^DUE  ASK +acme\/widget#55/m.test(r.out), "a CLOSED pull request with an ASK to the session is watched and due");
  expect(/^OWNED  acme\/widget#56  owed/m.test(r.out) && /^DUE  ASK +acme\/widget#56/m.test(r.out), "a MERGED pull request with another agent's ASK to the session is watched and due");
  expect(/^OWNED  acme\/widget#58  owed/m.test(r.out) && /^DUE  ASK +acme\/widget#58/m.test(r.out), "the notice that closed a pull request is watched and due until its ANSWER links the successor");
  expect(searches.some((q) => /^org:opencharly is:closed "slug-x-bee" in:body,comments updated:>=\d{4}-\d{2}-\d{2} is:issue$/.test(q)), "due reads the closed threads that name this session, changed in the last CLOSED_DAYS days");
  // The push hook's read: `due --owed` judges the same threads for what is owed and nothing else.
  {
    const ro = await cli(["due", "--owed", ...meArgs]);
    expect(ro.code === 0 && /^DUE  ASK +acme\/widget#10/m.test(ro.out) && /^DUE  BLOCK +acme\/widget#20/m.test(ro.out) && /^DUE  ASK +acme\/widget#46/m.test(ro.out) && /^DUE  ASK +acme\/widget#50/m.test(ro.out) && /^DUE  ASK +acme\/widget#56/m.test(ro.out),
      `due --owed lists every unanswered ASK and BLOCK addressed to the session, open and closed threads alike (exit ${ro.code}: ${ro.out.trim().slice(0, 300)} ${ro.err.trim().slice(0, 200)})`);
    expect(/^DUE  ASK +acme\/widget#55/m.test(ro.out) && !/acme\/widget#58/.test(ro.out), "due --owed leaves out the notice that closed a pull request, so the successor's branch can be pushed, and keeps a peer's ASK there");
    expect(!/^DUE  (CLOSE|BRANCH)/m.test(ro.out) && !/^OWNED/m.test(ro.out), "due --owed lists only what is owed: no close-out step and no owned set");
    expect(searches.some((q) => q === 'org:opencharly is:open "To: slug-x-bee" in:comments is:issue') && searches.some((q) => /^org:opencharly is:closed "To: slug-x-bee" in:comments updated:>=\d{4}-\d{2}-\d{2} is:pr$/.test(q)),
      "due --owed searches the open and the recently closed threads whose comments address the session");
    // The hook itself, on a push.
    const pushed = () => runHook(".claude/hooks/pre-push-gate.sh", [], JSON.stringify({ tool_name: "Bash", tool_input: { command: "git push origin feat/x" }, session_id: "ses_x", cwd: root }), { cwd: root, env: { ...process.env, CLAUDE_PROJECT_DIR: root, GH_WATCH_RUNTIME_DIR: runtime, GH_STATE_DIR: join(runtime, "state"), COORD_AGENT: "slug-x-bee", CLAUDE_CODE_SESSION_ID: "" } });
    let hook = await pushed();
    expect(hook.code === 2 && /unanswered/.test(hook.said) && /ASK +acme\/widget#10/.test(hook.said),
      `the push hook holds a push on an unanswered ASK (exit ${hook.code}: ${hook.said.trim().slice(0, 300)})`);
    // What GitHub refuses may hold an ASK, so no reader takes it for nothing due.
    const all = search;
    search = (q) => (/is:merged/.test(q) ? [] : [node("Issue", 10, { comments: planned })]);
    closedThreads = [];
    hook = await pushed();
    expect(hook.code === 0, `the push hook lets a push go that owes nothing (exit ${hook.code}: ${hook.said.trim().slice(0, 300)})`);
    shut.add(10);
    r = await cli(["due", ...meArgs]);
    expect(r.code === 0 && /^UNREAD  acme\/widget#10 /m.test(r.out) && !/nothing is due/.test(r.out) && /^not read: acme\/widget#10: .*403/m.test(r.err), "due names a thread that GitHub refuses, and never says that nothing is due");
    r = await cli(["due", "--check", ...meArgs]);
    expect(r.code === 1, `due --check finds a thread that GitHub refuses (exit ${r.code})`);
    r = await cli(["due", "--owed", ...meArgs]);
    expect(r.code === 2, `due --owed exits 2 when GitHub refuses a thread that addresses the session (exit ${r.code})`);
    hook = await pushed();
    expect(hook.code === 2 && /refuses/.test(hook.said) && /acme\/widget#10/.test(hook.said), `the push hook holds a push while GitHub refuses a thread that addresses the session (exit ${hook.code})`);
    r = await cli(["worklist", "--label", "type:fix"]);
    expect(/the work order: GitHub refuses 1 thread\(s\) .* INCOMPLETE/.test(r.err), "a work order with a refused thread says that it is incomplete");
    // The closed search and the merged one both find a merged pull request.
    search = (q) => (/is:merged/.test(q) ? [landedPr] : []);
    shut.add(landedPr.number);
    r = await cli(["due", ...meArgs]);
    expect(r.out.match(/^UNREAD/gm)?.length === 1, "due names a merged pull request that GitHub refuses");
    closedThreads = [landedPr];
    r = await cli(["due", ...meArgs]);
    expect(r.out.match(/^UNREAD/gm)?.length === 1, "due names a refused thread once, when two searches find it");
    closedThreads = [];
    shut.clear();
    search = () => ({ http: 422, body: { message: "Query must include" } });
    hook = await pushed();
    expect(hook.code === 2 && /refuses/.test(hook.said) && /422/.test(hook.said), `the push hook holds a push while GitHub refuses its requests (exit ${hook.code})`);
    search = () => ({ http: 403, body: { message: "rate limit" }, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "9999999999" } });
    hook = await pushed();
    expect(hook.code === 0, `the push hook holds no push for a rate limit (exit ${hook.code})`);
    search = all;
  }
  closedThreads = [];
  r = await cli(["due", "--check", ...meArgs]);
  expect(r.code === 1 && /^UNWATCHED  acme\/widget#10/m.test(r.out) && /^UNWATCHED  acme\/widget#20/m.test(r.out),
    "due --check with no watcher armed exits 1 and names every owned item UNWATCHED");
  const dueArmed = join(runtime, `gh-watch-armed-${process.pid}.json`);
  writeFileSync(dueArmed, JSON.stringify(["acme/widget#10"]));
  r = await cli(["due", "--check", ...meArgs]);
  expect(r.code === 1 && /^UNWATCHED  acme\/widget#20/m.test(r.out) && !/^UNWATCHED  acme\/widget#10 /m.test(r.out),
    "due --check reads a live watcher's armed record: the item it holds is watched, the rest are named");
  writeFileSync(dueArmed, JSON.stringify(["owned:agent:slug-x-bee"]));
  r = await cli(["due", "--check", ...meArgs]);
  expect(!/^UNWATCHED/m.test(r.out), "due --check counts a live --owned watcher's marker as covering every owned item");
  rmSync(dueArmed);
  r = await cli(["due", "acme/widget#10", ...meArgs]);
  expect(r.code === 5 && /due takes no positional argument/.test(r.err), "due refuses an item argument (exit 5)");
  scenario = (_, num) => (num === 13 ? { merged: true } : null);
  r = await cli([...watch("--events", "merged,closed", "acme/widget#13"), ...meArgs]);
  expect(/acme\/widget#10 is owned by this session and is NOT in this watch/.test(r.err), "a watch over named items names each owned item it leaves out");
  scenario = null;
  r = await cli(["due"], { env: { CLAUDE_CODE_SESSION_ID: "" } });
  expect(r.code === 5 && /no session identity/.test(r.err), "due refuses to guess whose obligations to derive (exit 5)");

  const T = 3600;
  const wl = [
    node("Issue", 50, { createdAt: "2026-01-05T00:00:00Z", title: "ready", comments: planned }),
    node("Issue", 51, { createdAt: "2026-01-02T00:00:00Z", title: "claimed", comments: [...planned, cm(20, msg("CLAIM", "peer-bee-worker"))] }),
    node("Issue", 52, { createdAt: "2026-01-01T00:00:00Z", title: "quiet", comments: [...planned, cm(21, msg("CLAIM", "peer-bee-worker"), iso(3 * T)), cm(22, msg("ASK", "x", { to: ["peer-bee-worker"], takeover: H.utcMinute(Date.now() / 1000 - T - 60) }), iso(2 * T + 60))] }),
    node("Issue", 53, { createdAt: "2026-01-04T00:00:00Z", title: "fresh" }),
    node("Issue", 54, { createdAt: "2026-01-03T00:00:00Z", title: "landed", landed: true, comments: planned }),
  ];
  search = () => wl;
  r = await cli(["worklist", "--label", "basis:debt", "--label", "type:fix"]);
  const wlLines = r.out.trim().split("\n");
  expect(
    r.code === 0 && wlLines.length === 6 &&
      /^QUIET-OWNER   acme\/widget#52  owner=peer-bee-worker/.test(wlLines[0]) &&
      /^CLAIMED       acme\/widget#51  owner=peer-bee-worker/.test(wlLines[1]) &&
      /^READY         acme\/widget#54/.test(wlLines[2]) &&
      /^NEEDS-RCA     acme\/widget#53/.test(wlLines[3]) &&
      /^READY         acme\/widget#50/.test(wlLines[4]) &&
      /^5 open: /.test(wlLines[5]),
    "worklist places a work order on its HOP path, oldest first, with counts",
  );
  expect(searches.at(-1) === 'org:opencharly is:issue is:open label:"basis:debt" label:"type:fix"', "worklist asks for the issues carrying ALL the labels");
  r = await cli(["worklist"]);
  expect(r.code === 5 && /at least one --label/.test(r.err), "worklist without a label is refused (exit 5)");
  search = () => Object.assign([node("Issue", 60)], { total: 999 });
  r = await cli(["worklist", "--label", "type:fix"]);
  expect(/read \d+ of 999 matches — the result is INCOMPLETE/.test(r.err), "a search that returns fewer threads than match says the result is incomplete");
  search = () => Object.assign([node("Issue", 60)], { incomplete: true });
  r = await cli(["worklist", "--label", "type:fix"]);
  expect(/the result is INCOMPLETE/.test(r.err), "a search GitHub cut short says the result is incomplete");
  search = () => [
    node("Issue", 54, { title: "universal" }),
    node("Issue", 55, { title: "amd64", labels: ["requires:amd64"] }),
    node("Issue", 56, { title: "gpu", labels: ["requires:gpu-nvidia"] }),
    node("Issue", 57, { title: "none", labels: ["requires:none"] }),
  ];
  // A label the org's taxonomy does not define matches no issue anywhere: the order is refused by
  // name, never printed empty as if there were no work; a retired label names its replacement.
  const searchesBefore = searches.length;
  r = await cli(["worklist", "--label", "hive:nonexistent-xyz"]);
  expect(r.code === 5 && /no label 'hive:nonexistent-xyz' in opencharly's taxonomy/.test(r.err) && !/0 open/.test(r.out) && searches.length === searchesBefore, "worklist refuses a label outside the taxonomy by name, before it searches (exit 5)");
  r = await cli(["worklist", "--label", "type:fix", "--label", "bug"]);
  expect(r.code === 5 && /the label 'bug' is retired — use 'type:fix'\. Retired: renamed\./.test(r.err), "worklist refuses a retired label, names its replacement and says why it was retired");
  r = await cli(["worklist", "--label", "type:fix", "--capability", "requires:amd64"]);
  expect(r.code === 0 && /#54\b/.test(r.out) && /#55\b/.test(r.out) && /#57\b/.test(r.out) && !/#56\b/.test(r.out), "worklist --capability keeps the subset the member can prove");
  expect(/^SKIPPED  acme\/widget#56  needs requires:gpu-nvidia/m.test(r.err), "worklist names a skipped issue and the value it lacks");
  r = await cli(["worklist", "--label", "type:fix", "--capability", "gpu-nvidia"]);
  expect(r.code === 5 && /--capability must be 'requires:<value>'/.test(r.err), "worklist refuses a --capability without the axis prefix");
  r = await cli(["worklist", "--label", "type:fix", "--capability", "requires:"]);
  expect(r.code === 5 && /--capability must be 'requires:<value>'/.test(r.err), "worklist refuses a --capability that names no value");
  r = await cli(["profile"]);
  const arch = { x64: "requires:amd64", arm64: "requires:arm64" }[process.arch];
  const mine = JSON.parse(r.out).capabilities;
  expect(r.code === 0 && mine.includes(arch) && mine.every((label) => ["requires:amd64", "requires:arm64", "requires:kvm", "requires:podman"].includes(label)), `profile keeps the facts of the host that the taxonomy labels (exit ${r.code}: ${r.err.trim().slice(0, 200)})`);
  const profiles = mkdtempSync(join(tmpdir(), "profiles-"));
  const wrote = join(profiles, "written-profile.json");
  r = await cli(["profile", "--write", "--profile", wrote]);
  const written = JSON.parse(readFileSync(wrote, "utf8"));
  expect(r.code === 0 && Object.keys(written).join(",") === "capabilities" && readProfile(wrote).join(",") === mine.join(","), "profile --write writes HOP.cue's #CapabilityProfile shape and reads it back");
  const emptyProfile = join(profiles, "empty-profile.json");
  writeFileSync(emptyProfile, JSON.stringify({ capabilities: [] }));
  r = await cli(["worklist", "--label", "type:fix", "--profile", emptyProfile]);
  expect(r.code === 0 && /#54\b/.test(r.out) && /#57\b/.test(r.out) && !/#55\b/.test(r.out), "an empty declared profile narrows to the issues requiring nothing");
}

/** The session controls, and the watcher over what the session owns. */
async function session() {
  let r;
  [thread, scenario] = [null, null];
  const { open, landedPr } = threads();
  const hookIn = (args, input, env = {}) => cli(["session", ...args], { input, env: { CLAUDE_CODE_TMPDIR: "", ...env }, timeoutMs: 0 });
  const armedFile = join(runtime, `gh-watch-armed-${process.pid}.json`);
  const sid = (extra = {}) => JSON.stringify({ session_id: "ses_x", ...extra });
  search = (q) => (/is:merged/.test(q) ? [] : open);
  r = await hookIn(["start"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0 && /^OWNED  acme\/widget#10  claimed\+owed/m.test(r.out) && /^DUE  ASK +acme\/widget#10/m.test(r.out) && /arm the watcher: node scripts\/gh\/cli\.ts watch --owned/.test(r.out),
    "session start prints what the session owns, what is due, and the watch command");
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 2 && /thing\(s\) are due/.test(r.err) && /owned item\(s\) are not watched/.test(r.err), "session stop refuses (exit 2) while something is due and owned items are unwatched");
  const quiet = [node("Issue", 10, { comments: [...planned, mineClaim] })];
  search = (q) => (/is:merged/.test(q) ? [] : quiet);
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 2 && /1 owned item\(s\) are not watched \(acme\/widget#10\)/.test(r.err) && !/are due/.test(r.err), "session stop refuses while a claimed issue is unwatched");
  shut.add(10);
  r = await hookIn(["start"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0 && /^not read: acme\/widget#10/m.test(r.out) && !/nothing to watch/.test(r.out), "session start names a thread that GitHub refuses, and never says that there is nothing to watch");
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 2 && /1 thread\(s\) of this session could not be read/.test(r.err) && /not read: acme\/widget#10/.test(r.err), "session stop refuses (exit 2) while GitHub refuses a thread of the session's");
  r = await hookIn(["stop"], sid({ stop_hook_active: true }), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0, "a thread that GitHub refuses holds a session once, never in a loop");
  shut.clear();
  writeFileSync(armedFile, JSON.stringify(["acme/widget#10"]));
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0 && r.err === "", "session stop allows the stop once a live watcher covers everything owned and nothing is due — the session is WAITING");
  writeFileSync(join(runtime, "gh-watch-armed-999999999.json"), JSON.stringify(["acme/widget#10"]));
  rmSync(armedFile);
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 2 && !existsSync(join(runtime, "gh-watch-armed-999999999.json")), "a record left by a watcher that is gone covers nothing, and is removed");
  writeFileSync(armedFile, JSON.stringify(["owned:session:ses_x"]));
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0 && r.err === "", "session stop counts a live --owned watcher's marker as watching every owned item");
  writeFileSync(armedFile, JSON.stringify(["owned:session:someone-else"]));
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 2 && /1 owned item\(s\) are not watched/.test(r.err), "another session's marker covers nothing of this session's");
  rmSync(armedFile);
  r = await hookIn(["stop"], sid({ stop_hook_active: true }), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0, "session stop never refuses a stop that already results from its own refusal — it cannot loop");
  // A host under load starts the CLI before the hook's input is there. The pause only has to outlast a
  // start: where the start takes longer, the input is there first and the case passes.
  r = await cli(["session", "stop"], { input: sid({ stop_hook_active: true }), inputAfterMs: 1500, env: { COORD_AGENT: "slug-x-bee" } });
  expect(r.code === 0, "a session control waits for input that arrives late");
  r = await cli(["session", "stop"], { env: { COORD_AGENT: "slug-x-bee", GH_INPUT_DEADLINE_MS: "300" }, timeoutMs: 60000 });
  expect(!r.guardExpired && r.code === 5 && /the input on stdin did not end within 300 ms/.test(r.err), "a session control whose input never ends fails at its deadline and says so");
  writeFileSync(armedFile, JSON.stringify(["acme/widget#10"]));
  search = (q) => (/is:merged/.test(q) ? [landedPr] : quiet);
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 2 && /DUE  CLOSE +acme\/widget#30/.test(r.err), "session stop refuses while landed work still owes the issue close");
  rmSync(armedFile);
  r = await hookIn(["stop"], "", {});
  expect(r.code === 0 && /no identity/.test(r.out), "session stop with no identity has nothing to derive and allows the stop");
  // The guard is far below the time a read waits out an outage: the harness gives a hook a minute.
  r = await cli(["session", "stop"], { input: sid(), env: { COORD_AGENT: "slug-x-bee", GITHUB_API_URL: "http://127.0.0.1:1" }, timeoutMs: 20000 });
  expect(r.code === 0 && !r.guardExpired && /GitHub could not be read/.test(r.out), "session stop never traps a session when GitHub is unreachable, and says so at once");
  search = () => ({ http: 422, body: { message: "Query must include" } });
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 2 && /422/.test(r.err) && /GitHub refused the request/.test(r.err), "session stop refuses (exit 2) while GitHub refuses its requests: nothing of the work loop is checked then");
  r = await hookIn(["stop"], sid({ stop_hook_active: true }), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0 && /GitHub refused the request/.test(r.out), "a refusal of GitHub's holds a session once, never in a loop");
  r = await hookIn(["start"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0 && /GitHub refused the request/.test(r.out), "session start says that the session sees nothing of its own while GitHub refuses its requests");
  search = () => ({ http: 403, body: { message: "rate limit" }, headers: { "x-ratelimit-remaining": "0" } });
  r = await hookIn(["stop"], sid(), { COORD_AGENT: "slug-x-bee" });
  expect(r.code === 0 && /RATE|rate|REST 403/.test(r.out), "session stop never holds a session for a rate limit");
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
    expect(r.code === 0 && existsSync(join(scratchBase, "proj-a", other)), "session end refuses a session id that is not a UUID");
    mk("proj-b", twice);
    r = await end(twice);
    expect(r.code === 0 && existsSync(join(scratchBase, "proj-a", twice)) && existsSync(join(scratchBase, "proj-b", twice)), "session end removes nothing when the id matches more than one directory");
    writeFileSync(join(scratchBase, "proj-a", other, "scratchpad", "blob"), Buffer.alloc(64 * 1024, 1));
    const scratch = (id, over) => hookIn(["scratch", "--over", String(over)], JSON.stringify({ session_id: id }), { TMPDIR: tmpRoot });
    r = await scratch(other, 4096);
    let note = "";
    try {
      note = JSON.parse(r.out.trim()).systemMessage ?? "";
    } catch {}
    expect(r.code === 0 && note.includes(join("proj-a", other)) && existsSync(join(scratchBase, "proj-a", other, "scratchpad", "blob")), "session scratch reports a directory over its threshold and deletes nothing");
    r = await scratch(other, 1024 * 1024 * 1024);
    expect(r.code === 0 && r.out.trim() === "", "session scratch prints nothing under its threshold");
    const moved = mkdtempSync(join(tmpdir(), "session-moved-"));
    mkdirSync(join(moved, `claude-${process.getuid()}`, "proj-c", mine), { recursive: true });
    r = await hookIn(["end"], JSON.stringify({ session_id: mine }), { TMPDIR: tmpRoot, CLAUDE_CODE_TMPDIR: moved });
    expect(r.code === 0 && !existsSync(join(moved, `claude-${process.getuid()}`, "proj-c", mine)), "session end follows CLAUDE_CODE_TMPDIR");
    rmSync(moved, { recursive: true, force: true });
    rmSync(tmpRoot, { recursive: true, force: true });
  }
  // a watcher records what it is armed over, and removes the record when it exits
  // The record is sampled at the watch's SECOND read of the owned set: the first read is the arm,
  // and the record names the items it holds before any later read, however slowly the CLI starts.
  const armedDuring = [];
  let recordReads = 0;
  search = (q) => {
    if (/ is:issue$/.test(q) && ++recordReads === 2) {
      for (const f of readdirSync(runtime)) if (/^gh-watch-armed-\d+\.json$/.test(f)) armedDuring.push(readFileSync(join(runtime, f), "utf8").trim());
    }
    return /is:merged/.test(q) ? [] : quiet;
  };
  r = await cli(["watch", "--owned", "--interval", "1", "--timeout", "3", ...meArgs]);
  expect(armedDuring.includes('["acme/widget#10"]') && !readdirSync(runtime).some((f) => /^gh-watch-armed-/.test(f)),
    "a running --owned watch records the items it is armed over — once the set is read, no owned-set marker — and removes the record on exit");

  // GitHub's search index lags a new thread: the read at arm lacks it, a later read returns it.
  let reads = 0;
  const lagged = node("Issue", 11, { comments: [...planned, mineClaim] });
  search = (q) => (/is:merged/.test(q) ? [] : ++reads === 1 ? quiet : [...quiet, lagged]);
  r = await cli(["watch", "--owned", "--interval", "1", "--timeout", "5", ...meArgs]);
  expect(r.code === 0 && /^JOINED  acme\/widget#11 /m.test(r.out),
    "an owned thread missing from the set read at arm wakes the --owned watch as JOINED at the next read");

  // a thread that becomes the session's after the arm joins a waiting --owned watch, and wakes it
  const askedLater = cm(50, msg("ASK", "peer-bee-worker", { to: ["slug-x-bee"], body: "can you take this?" }), iso(30));
  const lateThread = node("Issue", 50, { body: "## Problem statement\nx\n\nFrom: peer-bee-worker\nHarness: OpenCode", comments: [askedLater] });
  // The thread becomes the session's after the arm's read — keyed to the read, not to a clock,
  // so a CLI that starts slowly under load still reads the set without it first.
  let lateReads = 0;
  search = (q) => (/is:merged/.test(q) ? [] : ++lateReads === 1 ? quiet : [...quiet, lateThread]);
  r = await cli(["watch", "--owned", "--no-arm-wake", "--interval", "1", "--timeout", "8", ...meArgs]);
  expect(r.code === 0 && /^JOINED  acme\/widget#50 /m.test(r.out),
    `a waiting --owned watch takes in a thread that became the session's after the arm, through an ASK addressed to it, and wakes as JOINED (exit ${r.code}: ${r.out.trim().split("\n").at(-1) ?? ""})`);

  // A thread GitHub refuses may hold an ASK: one that begins to name the session ends the wait.
  lateReads = 0;
  shut.add(50);
  r = await cli(["watch", "--owned", "--no-arm-wake", "--interval", "1", "--timeout", "8", ...meArgs]);
  expect(r.code === 0 && /^UNREAD  acme\/widget#50 /m.test(r.out), `a refused thread that begins to name the session wakes a waiting --owned watch (exit ${r.code}: ${r.out.trim().slice(0, 200)})`);
  lateReads = 1;
  r = await cli(["watch", "--owned", "--no-arm-wake", "--interval", "1", "--timeout", "3", ...meArgs]);
  expect(r.code === 4 && /^not read: acme\/widget#50/m.test(r.err), `a thread refused at arm is named there and does not end the wait (exit ${r.code})`);
  search = (q) => (/is:merged/.test(q) ? [] : [lateThread]);
  r = await cli(["watch", "--owned", "--interval", "1", "--timeout", "3", ...meArgs]);
  expect(r.code === 5 && /no thread of this session could be read/.test(r.err) && !/nothing to watch/.test(r.err), `a session whose every thread is refused is not told that it has nothing to watch (exit ${r.code})`);
  shut.clear();

  // The lock comes before the owned-set read, so a re-arm replaces a watcher that is still waiting.
  search = () => ({ http: 429, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 30) } });
  const waiting = cliReady(["watch", "--owned", "--interval", "1", "--timeout", "3", ...meArgs], /RATE-LIMITED/);
  const waitingForReset = await waiting.ready;
  search = (q) => (/is:merged/.test(q) ? [] : quiet);
  const rearm = await cli(["watch", "--owned", "--interval", "1", "--timeout", "2", ...meArgs]);
  const replaced = await waiting.done;
  expect(waitingForReset && replaced.code === 143 && rearm.code === 4, `a re-arm replaces a watcher waiting for a reset (waiting exit ${replaced.code}, re-arm exit ${rearm.code})`);
}

/** place: a run from a git hook writes to no repository but its own temporary ones. */
async function place() {
  const bait = mkdtempSync(join(tmpdir(), "bait-"));
  const git = (...a) => execFileSync("git", ["-C", bait, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "bait");
  const state = () => `${git("for-each-ref")}${readFileSync(join(bait, ".git", "config"), "utf8")}`;
  const before = state();
  const hook = { ...process.env, GIT_DIR: join(bait, ".git"), GIT_INDEX_FILE: join(bait, ".git", "index") };
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--section", "prCheck", "--root", root], { encoding: "utf8", env: hook });
  expect(r.status === 0 && state() === before, `the cases leave the repository of the hook that runs them alone (exit ${r.status}: ${tail(r.stderr)})`);
  rmSync(bait, { recursive: true, force: true });
}

// The sections share the local GitHub and what stands above them, and no result of one another: each runs alone.
const SECTIONS = { contract, watcher, trailer, comment, members, prCheck, prCheckTexts, rules, issue, grid, due, session, place };
const named = argv.includes("--section") ? argv[argv.indexOf("--section") + 1] : null;
if (named !== null && !SECTIONS[named]) throw new Error(`--section takes one of ${Object.keys(SECTIONS).join(", ")}, not ${named}`);
try {
  for (const [name, section] of Object.entries(SECTIONS)) {
    if (named !== null && name !== named) continue;
    served.clear(); // a section finds the same GitHub alone and after the others
    await section();
  }
} finally {
  server.close();
  rmSync(runtime, { recursive: true, force: true });
}

if (failed.length) endRed();
console.log("check-gh-tools: OK");
process.exit(0);
