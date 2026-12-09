#!/usr/bin/env node
/**
 * cli.ts — the ONE command line for the GitHub watcher and coordination tools
 * (opencharly/opencharly#1140). Run it with node from the umbrella root:
 *
 *   node scripts/gh/cli.ts watch   [--owned] [--agent A] [--events E] [--interval S] [--stallmin M] [--landmin M] [--timeout S] [--session S] [--no-arm-wake] [<item>…]
 *   node scripts/gh/cli.ts status  <item>…
 *   node scripts/gh/cli.ts items   <file>      (print the items a watch-items file carries)
 *   node scripts/gh/cli.ts footer  [--agent A] [--model M] [--confidence T] [--parent P] [--harness H --session S]
 *   node scripts/gh/cli.ts comment <VERB> <item> [--to SLUG …] [--on OTHER-ITEM] [--body T | --body-file F] [--assign] [--dry-run] [identity flags]
 *   node scripts/gh/cli.ts owned   [--agent A] [--org O] [--json] | --check [<item>…]
 *   node scripts/gh/cli.ts inbox   [--agent A] [--org O] [--json] [<item>…] | --read <comment-id>… | --read-all
 *   node scripts/gh/cli.ts closeout --check [--agent A] [--org O] [--days N]
 *   node scripts/gh/cli.ts worklist --label L [--label L…] [--repo O/R | --org O] [--json]
 *                                  [--capable | --profile FILE] [--capability requires:<v>…]
 *   node scripts/gh/cli.ts profile --from-doctor [--write] [--profile FILE]
 *   node scripts/gh/cli.ts stale   [--org O | --repo O/R] [--duplicates] [--json]
 *   node scripts/gh/cli.ts ledger  read | add "<text>" [--item I] | done <id> | reconcile   [--agent A]
 *   node scripts/gh/cli.ts session start | stop | end   [--agent A]   (the harness's session-start, stop and session-end controls)
 *   node scripts/gh/cli.ts issue   --repo O/R --title T --category category:<v> --type type:<v> --basis basis:<v>
 *                                  --remedy "files/behaviour the remedy will touch" [--cited "<rule|none>"]
 *                                  --blocking | --non-blocking
 *                                  --problem "expected: …; actual: …"
 *                                  --mechanism M --missed-control C --blast-radius B --root-fix F
 *                                  --evidence E | --evidence-file FILE   --spike "<result|none: reason>"
 *                                  [--requires requires:<v>…] [--body extra] [--dry-run] [identity flags]
 *
 * An issue is the OUTPUT of a finished RCA (AGENTS.md C1): `issue` refuses to file without the
 * RCA's conclusion and its verified evidence, and without a classification. `--blocking` (the
 * issue blocks the filer's own progress) assigns the filer and posts the CLAIM — the filer fixes
 * it; `--non-blocking` leaves it unclaimed for a later session.
 *
 * WHAT A SESSION OWNS is derived from GitHub, by its work slug (`--agent` / `COORD_AGENT`) and its
 * harness session id — never remembered:
 *   owned     the watch set: every issue it claimed (with or without a PR), every PR it opened,
 *             every issue those PRs close, every thread it waits or holds on. `--check` exits 1
 *             and names each owned item missing from the given list.
 *   inbox     the comments on that set addressed `To:` this session that it has not handled —
 *             answered on the thread after them, or marked read with `--read` / `--read-all`
 *             (kept in the ledger, never posted); exit 1 while one is left. A comment addressed
 *             to nobody or to another session is never an inbox item.
 *   closeout  what its merged PRs still owe: an issue left open, a missing RESOLVED, a remote
 *             branch; exit 1 while anything is left.
 *   worklist  a work order: the open issues carrying ALL the labels — READY (unclaimed),
 *             CLAIMED, STALE-CLAIM (no movement for the takeover window), BLOCKED — oldest first.
 *   ledger    the session ledger as a file, keyed by the slug; `reconcile` adds every owned item.
 *   session   `start` prints what the session owns, its inbox and its ledger; `stop` exits 2 —
 *             naming the one command to run — while something owned is unwatched, the inbox is
 *             not empty or a close-out step is open; `end` removes the ending session's own
 *             scratch directory. All three read a hook's JSON on stdin for the session id.
 *
 * `stale` is READ-ONLY triage, not ownership: it prints CANDIDATES for the keeper's "close the
 * stale, superseded and duplicate issues" — FIXED? (an open issue whose merged cross-referenced
 * PR resolves it), SUPERSEDED?/OBSOLETE? (an explicit marker in the body or a comment), and with
 * `--duplicates` DUPLICATE? pairs from normalized titles. It never closes and never labels: read
 * each thread and name the evidence before closing.
 *
 * A COMMENT carries what its verb needs or is refused: STATUS a body; HANDING OVER `--to`;
 * TAKING OVER `authority: hand-off | keeper | window-expired`; WAITING and HOLDING `--on` (the
 * other thread — the block is posted on BOTH, each naming the other) and `--to`; RESOLVED the
 * merged or superseding PR. A comment is written in one form: the verb; `From: <this slug>`;
 * one `To: <slug>` line per `--to` (repeat it, or give a comma list); the body; the footer. A
 * body that addresses a session inline is refused. Post only to coordinate: never an
 * acknowledgement, never a reply to a comment that asks nothing.
 *
 * WHAT TO ARM: ONE watch over everything the session owns — `watch --owned` derives the list,
 * and a watch armed over named items says which owned items it leaves out — with NO `--events`:
 * the default is every event, because the watch exists to wake you on ANY new information.
 * `--events` only narrows a watch, deliberately.
 *
 * `watch` prints the ARM baseline to stderr, then ONE wake line to stdout and exits. Every
 * line ends with the item's full state (`state=… verdict=… merge=… auto-merge=… failing=…`):
 *   MERGED   <item>  (unblocked)
 *   CLOSED   <item>  closed without merging — find its successor   (a PR)
 *   CLOSED   <item>  issue closed as <reason> — read its closing comment …   (an issue)
 *   VERDICT  <item>  PASS|BLOCK|INCONCLUSIVE  <check> <conclusion> at <head>
 *   MERGE    <item>  BEHIND|DIRTY|auto-merge DISARMED — and what to do about it
 *   CHECKS   <item>  failing on <head>: <check>:<conclusion>, …
 *   COMMENT  <item>  <where> <VERB> from=<slug> to=<slug,…|->: <first body line> | …   (a coordination
 *                              comment; any other: <where> @<login> agent=<slug>: <first line>; never your own session's)
 *   LANDING  <item>  PASS but not merged after <m>m (not armed / armed and silent) — what to do
 *   STALL    <item>  no progress for <m>m (open, unmerged) — takeover candidate
 *   ARM      <item>  <state>   (the item already needs you at arm: BLOCK/INCONCLUSIVE, BEHIND/DIRTY,
 *                              a failing check, a PASS that is not landing, or already stalled —
 *                              reported ONCE: a re-arm with --no-arm-wake is not woken by it again)
 *   NEEDS-YOU  <n> item(s) …: <item>, …   (stderr, at a --no-arm-wake re-arm: every item that already
 *                              needs you and will therefore never wake this watch — act on each)
 *   A deadline (a takeover window) is the watch's --timeout: its TIMEOUT line is the wake.
 *   TIMEOUT  no event within <n>s
 * Run it as the harness's MANAGED background command (never `&`/`disown`): its exit is the
 * wake. Re-arm after acting on a wake; arming the same watch again takes over the old one.
 * A binding that re-arms automatically passes `--no-arm-wake` on every re-arm after the
 * first, so a state already reported at arm does not wake it again. `--session` names the
 * session whose own comments never wake it (default: the harness's own session id).
 *
 * Identity for `footer`/`comment`: explicit flags, else `COORD_HARNESS` + `COORD_SESSION`,
 * else the harness's own environment (`CLAUDE_CODE_SESSION_ID`, `DSH_SESSION_ID`); the
 * agent, model and tier from flags or `COORD_AGENT`/`COORD_MODEL`/`COORD_CONFIDENCE`.
 *
 * EXIT  0 event / success · 1 a finding (owned --check, inbox, closeout) · 2 the stop control refuses · 4 timeout · 5 usage or API error · 6 lock (a peer would not
 *       yield) · 7 rate limit with no reset named within the hour (a named one is waited out, armed) · 8 the initial poll failed · 143 terminated
 */
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { GhError, RateLimitedError, ghJson, rateLimitMessage } from "./lib/github.ts";
import {
  PROFILE_ENV,
  REQUIRES_AXIS,
  REQUIRES_NONE,
  REQUIRES_PREFIX,
  defaultProfilePath,
  factsToCapabilities,
  readProfile,
  requiresLabels,
  runCharlyDoctor,
  satisfied,
  writeProfile,
} from "./lib/requires.ts";
import {
  DEFAULT_CHECK,
  DEFAULT_EVENTS,
  DEFAULT_INTERVAL_S,
  DEFAULT_LAND_MIN,
  DEFAULT_STALL_MIN,
  DEFAULT_WORKFLOW,
  UsageError,
  afterReset,
  armReport,
  armWakeReport,
  armNotable,
  batchSnapshot,
  checkInterval,
  parseEvents,
  parseItem,
  parseItemsFile,
  runWatch,
  stateSummary,
  type Item,
} from "./lib/watch.ts";
import {
  buildComment,
  buildFooter,
  canonicalVerb,
  harnessSession,
  inheritedDefaultAgent,
  isTier,
  foreignSession,
  missingIdentity,
  postComment,
  resolveAgent,
  resolveIdentity,
  TIERS,
  VERBS,
  verbProblems,
} from "./lib/coord.ts";
import { readSessionAgent, recordSessionAgent } from "./lib/sessions.ts";
import { acquireLock, armedItems, recordArmed, watchKey } from "./lib/lock.ts";
import {
  DEFAULT_ORG,
  type InboxEntry,
  closeoutFindings,
  duplicatePairs,
  inbox,
  labelThreads,
  mergedReferences,
  slugsOf,
  mergedThreads,
  openIssueThreads,
  openThreads,
  ownedSet,
  searchThreads,
  staleMarker,
  toItems,
  viewerLogin,
  worklist,
  type Me,
  type SearchResult,
  type StaleCandidate,
} from "./lib/owned.ts";
import { addEntry, doneEntry, ledgerDir, markRead, openEntries, readLedger, reconcile, writeLedger } from "./lib/ledger.ts";

export const EXIT = { OK: 0, FINDING: 1, BLOCK: 2, TIMEOUT: 4, USAGE: 5, LOCK: 6, RATE: 7, POLL: 8 } as const;

function usage(): string {
  const src = readFileSync(new URL(import.meta.url), "utf8");
  const m = /\/\*\*([\s\S]*?)\*\//.exec(src);
  return (m ? m[1] : "").replace(/^ \* ?/gm, "").trim() + "\n";
}

/** Split argv into flags (`--k v`, `--flag`) and positionals; `--` ends flags. */
/** Flags that may repeat; their values are joined with ",". */
const REPEATABLE = new Set(["to", "label", "requires", "capability"]);

export function parseArgs(argv: string[], booleans: string[] = []): { flags: Record<string, string>; pos: string[] } {
  const flags: Record<string, string> = {};
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      pos.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      const name = a.slice(2);
      if (booleans.includes(name)) {
        flags[name] = "1";
        continue;
      }
      if (i + 1 >= argv.length) throw new UsageError(`flag --${name} needs a value`);
      const value = argv[++i];
      flags[name] = REPEATABLE.has(name) && flags[name] !== undefined ? `${flags[name]},${value}` : value;
      continue;
    }
    if (a.startsWith("-") && a !== "-") throw new UsageError(`unknown option ${a}`);
    pos.push(a);
  }
  return { flags, pos };
}

function onlyFlags(flags: Record<string, string>, allowed: string[]): void {
  for (const k of Object.keys(flags)) {
    if (!allowed.includes(k)) throw new UsageError(`unknown flag --${k}`);
  }
}

function items(pos: string[]): Item[] {
  if (pos.length === 0) throw new UsageError("no item — want owner/repo#123 or a GitHub PR/issue URL");
  return pos.map((raw) => {
    const it = parseItem(raw);
    if (!it) throw new UsageError(`malformed item '${raw}' — want owner/repo#123 or a GitHub PR/issue URL`);
    return it;
  });
}

function uint(v: string | undefined, dflt: number, name: string): number {
  if (v === undefined) return dflt;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new UsageError(`--${name} must be an integer >= 0, got '${v}'`);
  return n;
}

async function cmdWatch(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["no-arm-wake", "owned"]);
  onlyFlags(flags, ["events", "interval", "stallmin", "landmin", "timeout", "session", "workflow", "check", "no-arm-wake", "owned", "agent", "org"]);
  // The watch set is DERIVED: `--owned` arms over everything the session owns plus any item
  // named explicitly; a watch armed over named items alone says which owned items it omits.
  const explicit = pos.length || flags.owned !== "1" ? items(pos) : [];
  const me = meFrom(flags);
  let its = explicit;
  // An `--owned` watch covers the owned set by definition, so it says so from its first moment:
  // the marker stands for every owned item while the set is still being read (a rate limit can
  // hold that read until GitHub's named reset), and the stop control counts it as watched.
  const marks = flags.owned === "1" ? ownedMarks(me) : [];
  if (marks.length) recordArmed([...marks, ...explicit.map((i) => i.key)]);
  // What the session owns OUTRIGHT never raises `stall`: its quiet is the session's own working
  // time. A thread it only waits or holds on is someone else's, and its stall still matters.
  const ownKeys = new Set<string>();
  if (flags.owned === "1" || me.agent) {
    try {
      const owned = (await afterReset(() => readOwned(flags.org ?? DEFAULT_ORG, me, err), undefined, err)).owned;
      // A thread the session claimed, opened or closes — or HOLDS, as the blocking side — is its
      // own: its quiet is never a takeover candidate. A thread it only waits on is someone else's.
      for (const o of owned) if (o.why.some((w) => w === "claimed" || w === "pr" || w === "closes" || w === "holding")) ownKeys.add(o.key);
      const mine = toItems(owned.map((o) => o.key));
      const have = new Set(explicit.map((i) => i.key));
      const missing = mine.filter((i) => !have.has(i.key));
      if (flags.owned === "1") its = [...explicit, ...missing];
      else for (const m of missing) err(`gh watch: ${m.key} is owned by this session and is NOT in this watch — arm with --owned`);
    } catch (e: any) {
      if (flags.owned === "1") throw e;
      err(`gh watch: the owned set could not be read (${e?.message ?? e}); watching the named items only`);
    }
  }
  if (its.length === 0) throw new UsageError("nothing to watch — this session owns nothing and no item was named");
  const events = parseEvents(flags.events, DEFAULT_EVENTS);
  const intervalSec = checkInterval(flags.interval ?? DEFAULT_INTERVAL_S);
  const stallMin = uint(flags.stallmin, DEFAULT_STALL_MIN, "stallmin");
  const landMin = uint(flags.landmin, DEFAULT_LAND_MIN, "landmin");
  const selfSession = flags.session ?? harnessSession(process.env).session;
  const timeoutSec = uint(flags.timeout, 0, "timeout");
  const workflow = flags.workflow ?? DEFAULT_WORKFLOW;
  const check = flags.check ?? DEFAULT_CHECK;

  // The lock key names WHO watches before what is watched (lock.ts's `watchKey`): a re-arm by this
  // session replaces its own watcher, and a session that shares the work slug with another keeps
  // its own instead of the two taking each other over.
  const key = watchKey(
    { agent: me.agent, session: me.session },
    { owned: flags.owned === "1", items: its.map((i) => i.key), events, workflow, check },
  );
  const release = await acquireLock(key);
  if (!release) {
    err("gh watch: could not take over the watch lock — a peer watching the same items would not exit");
    return EXIT.LOCK;
  }
  const forget = recordArmed([...marks, ...its.map((i) => i.key)]);
  const abort = new AbortController();
  const onTerm = () => abort.abort();
  process.once("SIGTERM", onTerm);
  process.once("SIGINT", onTerm);
  try {
    const res = await runWatch(its, {
      events,
      intervalSec,
      stallMin,
      landMin,
      selfSession,
      ownKeys,
      workflow,
      check,
      timeoutSec,
      signal: abort.signal,
      onNotice: err,
      // The baseline goes to stderr the moment the watch arms, so a session can see it is
      // armed and on what — not only when the watch ends.
      onArm: (reports) => {
        for (const r of reports) err(r.line);
        // Under --no-arm-wake a state that already needs the session is reported ONLY here, never
        // as a wake: name those items on one line, so a reader who skips the baseline cannot miss them.
        if (flags["no-arm-wake"] === "1") {
          const now = Math.floor(Date.now() / 1000);
          // What a session does not own needs it only once it STALLS (a takeover candidate): a
          // BLOCK, a BEHIND or a failing check on a PR it merely waits on is its owner's work.
          // With no identity, ownership is unknown and every item counts.
          const known = flags.owned === "1" || !!me.agent;
          const waitedOn = new Set(events.has("stall") ? ["stall" as const] : []);
          const needs = reports.filter((r) => {
            const own = ownKeys.has(r.item.key);
            return armNotable(r.snap, { nowEpoch: now, landMin, stallMin, events: known && !own ? waitedOn : events, own });
          });
          if (needs.length) {
            err(`NEEDS-YOU  ${needs.length} item(s) already need you and will not wake this watch: ${needs.map((r) => r.item.key).join(", ")}`);
          }
        }
      },
      armWake: flags["no-arm-wake"] !== "1",
    });
    if (abort.signal.aborted) return 143;
    if (res.rateLimited) {
      err(`FATAL gh watch: ${rateLimitMessage(res.rateLimited)}`);
      return EXIT.RATE;
    }
    if (res.seedError) {
      err(`gh watch: the initial poll failed: ${res.seedError.message}`);
      return EXIT.POLL;
    }
    if (res.fire) {
      out(res.fire.line);
      return EXIT.OK;
    }
    if (res.armFired) {
      const now = Math.floor(Date.now() / 1000);
      for (const r of res.reports) if (armNotable(r.snap, { nowEpoch: now, landMin, stallMin, events, own: ownKeys.has(r.item.key) })) out(armWakeReport(r.item, r.snap));
      return EXIT.OK;
    }
    if (res.timedOut) {
      out(`TIMEOUT  no event within ${timeoutSec}s`);
      return EXIT.TIMEOUT;
    }
    return EXIT.OK;
  } finally {
    process.off("SIGTERM", onTerm);
    process.off("SIGINT", onTerm);
    forget();
    release();
  }
}

/**
 * Print the item strings a watch-items FILE carries, one per line — the ONE reader for the
 * shared grammar (`parseItemsFile`), exposed so a binding that cannot import TypeScript
 * uses the engine's acceptance set instead of writing a fourth copy of it.
 *
 * It deliberately does NOT validate: `watch` does, by name, and exits 5. A reader that filtered
 * would turn that refusal into the silence this verb exists to end (opencharly/opencharly#1308).
 */
function cmdItems(argv: string[], out: (s: string) => void): number {
  const file = argv[0];
  if (!file) throw new UsageError("items needs a file path");
  if (!existsSync(file)) throw new UsageError(`items: no such file: ${file}`);
  for (const item of parseItemsFile(readFileSync(file, "utf8"))) out(item);
  return EXIT.OK;
}

async function cmdStatus(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv);
  onlyFlags(flags, ["workflow", "check"]);
  const its = items(pos);
  const { snaps } = await batchSnapshot(its, {
    workflow: flags.workflow ?? DEFAULT_WORKFLOW,
    check: flags.check ?? DEFAULT_CHECK,
  });
  for (const it of its) {
    const s = snaps.get(it.key);
    if (!s) continue;
    const run = s.checkRunId ? `${s.checkStatus}${s.checkConclusion ? "/" + s.checkConclusion : ""}` : "none";
    out(`STATUS   ${it.key}  ${stateSummary(s)}  check=${run}  head=${s.headOid.slice(0, 12) || "-"}  ${armReport(it, s).split("  ").at(-1)}`);
  }
  return EXIT.OK;
}

const IDENTITY_FLAGS = ["agent", "model", "confidence", "parent", "harness", "session"];

/**
 * The slug this CHECKOUT pins for every session rooted in it — `.claude/settings.local.json` or
 * `.claude/settings.json`, `env.COORD_AGENT`. Claude Code applies that env block to every session
 * whose project root is the directory, so the value is a checkout default and never a session's
 * identity. Other harnesses' project-scoped defaults enter here as rows.
 *
 * The search climbs from `CLAUDE_PROJECT_DIR` and from the working directory, because a session
 * worktree is where the tool runs while the settings file stays at the checkout root.
 */
function projectDefaultAgent(): string {
  const seen = new Set<string>();
  const starts = [process.env.CLAUDE_PROJECT_DIR, process.cwd()].filter((d): d is string => !!d);
  for (const start of starts) {
    let dir = resolve(start);
    while (!seen.has(dir)) {
      seen.add(dir);
      for (const rel of [".claude/settings.local.json", ".claude/settings.json"]) {
        try {
          const env = JSON.parse(readFileSync(join(dir, rel), "utf8"))?.env;
          const pinned = typeof env?.COORD_AGENT === "string" ? env.COORD_AGENT : "";
          if (pinned) return pinned;
        } catch {
          /* no such file, or not JSON: keep climbing */
        }
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return "";
}

/** The slug this harness session registered earlier, or "". */
function recordedAgent(harness: string, session: string): string {
  try {
    return readSessionAgent(ledgerDir(), harness, session);
  } catch {
    return "";
  }
}

/** Remember the slug against this session, so every later hook and tool resolves it without a flag. */
function rememberAgent(harness: string, session: string, agent: string): void {
  try {
    recordSessionAgent(ledgerDir(), harness, session, agent);
  } catch {
    /* no git directory to record in: the flag or the environment carries it for this command */
  }
}

/** The agent sources of one command, resolved against this session's record and the checkout default. */
function agentFor(flags: Record<string, string>): string {
  const [harness, session] = sessionPair(flags);
  const recorded = recordedAgent(harness, session);
  const agent = resolveAgent({
    arg: flags.agent,
    recorded,
    env: process.env.COORD_AGENT,
    projectDefault: projectDefaultAgent(),
  });
  // A slug a session names is that session's from then on: every command records it against the
  // harness session, so a later command with no `--agent` resolves to the same work instead of
  // falling back to the checkout's default.
  if (agent && agent !== recorded) rememberAgent(harness, session, agent);
  return agent;
}

function identityFrom(flags: Record<string, string>) {
  const own = foreignSession(flags, process.env);
  if (own) {
    throw new UsageError(
      `--session '${flags.session}' is not this harness's session '${own}' — the footer names the session the hooks know; drop --session`,
    );
  }
  const inherited = inheritedDefaultAgent({
    arg: flags.agent,
    recorded: recordedAgent(...sessionPair(flags)),
    env: process.env.COORD_AGENT,
    projectDefault: projectDefaultAgent(),
  });
  if (inherited) {
    throw new UsageError(
      `COORD_AGENT '${inherited}' is the slug this checkout pins for every session rooted in it, so it is not this session's identity. ` +
        `Pass --agent <your-slug> once: the session remembers it, and every later command and hook resolves it from the harness session id`,
    );
  }
  const id = resolveIdentity({ ...flags, agent: agentFor(flags) }, process.env);
  const missing = missingIdentity(id);
  if (missing.length) {
    throw new UsageError(
      `missing ${missing.map((m) => "--" + m).join(", ")} — pass the flags, set COORD_*, or run inside a harness that exports its session (CLAUDE_CODE_SESSION_ID, DSH_SESSION_ID)`,
    );
  }
  if (!isTier(id.confidence)) throw new UsageError(`invalid --confidence '${id.confidence}' — one of: ${TIERS.join(" | ")}`);
  if (flags.agent) rememberAgent(id.harness, id.session, flags.agent);
  return id;
}

/** The (harness, session) pair a command runs as. */
function sessionPair(flags: Record<string, string>): [string, string] {
  const own = harnessSession(process.env);
  return [flags.harness || own.harness, flags.session || own.session];
}

function cmdFooter(argv: string[], out: (s: string) => void): number {
  const { flags, pos } = parseArgs(argv);
  onlyFlags(flags, IDENTITY_FLAGS);
  if (pos.length) throw new UsageError(`footer takes no positional argument (got '${pos[0]}')`);
  out(buildFooter(identityFrom(flags)));
  return EXIT.OK;
}

async function cmdComment(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["assign", "dry-run"]);
  onlyFlags(flags, [...IDENTITY_FLAGS, "body", "body-file", "assign", "dry-run", "to", "on"]);
  if (pos.length !== 2) throw new UsageError("comment takes <VERB> <item> — quote a two-word verb or write it with '_'");
  const verb = canonicalVerb(pos[0]);
  if (!verb) throw new UsageError(`invalid verb '${pos[0]}' — one of: ${VERBS.join(", ")}`);
  const [item] = items([pos[1]]);
  const other = flags.on ? items([flags.on])[0] : undefined;
  const body = flags["body-file"] ? readFileSync(flags["body-file"], "utf8").replace(/\n+$/, "") : flags.body;
  const to = (flags.to ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const problems = verbProblems(verb, { body, to, on: flags.on });
  if (problems.length) throw new UsageError(problems.join("; "));
  const id = identityFrom(flags);
  // A block is ONE act on BOTH threads: each comment names the other side.
  const here = other ? `${body}\n\nOther side: ${other.key}` : body;
  const there = other ? `${body}\n\nOther side: ${item.key}` : "";
  const comment = buildComment(verb, here, id, { to });
  const paired = other ? buildComment(verb, there, id, { to }) : "";
  if (flags["dry-run"]) {
    out(comment);
    if (paired) out(`--- the same ${verb} on ${other!.key} ---\n${paired}`);
    return EXIT.OK;
  }
  out(await postComment(item, comment, { assign: flags.assign === "1" }));
  if (other) out(await postComment(other, paired));
  if (["CLAIM", "WAITING", "HOLDING", "TAKING OVER"].includes(verb)) {
    out(`watch it: node scripts/gh/cli.ts watch --owned --agent ${id.agent}`);
  }
  return EXIT.OK;
}

/** The label axes every issue carries exactly one value of — the one list `issue` and `worklist` share. */
export const AXES = ["category", "type", "basis"] as const;

/** What `--cited` must name for a basis that points at a normative text. */
const CITE_SHAPE: Record<string, { re: RegExp; what: string }> = {
  "basis:rulebook": { re: /\b[CKU]\d{1,2}\b|AGENTS\.md|\/charly-[a-z-]+:[a-z-]+/, what: "an AGENTS.md rule or mandate, or a skill" },
  "basis:outdated": { re: /\S+\.\w+|AGENTS\.md|README/, what: "the file that carries the outdated statement" },
};

/**
 * The body sections, in the SAME order and wording as the org issue form
 * (opencharly/.github `.github/ISSUE_TEMPLATE/issue.yml`), so a CLI-filed issue and a
 * form-filed one read identically: the form's optional `Requires` answer also becomes a label
 * and leaves the body. The section name prefixes the heading because a GitHub form submits only
 * a field's label as its `### ` heading; the three required label axes are NOT sections: the
 * CLI posts them as labels on the same request.
 */
const ISSUE_SECTIONS = [
  ["Problem statement — expected vs actual", "problem"],
  ["Problem statement — evidence (verified: commands with output, file:line, measurements)", "evidence"],
  ["Problem statement — classification", "classification"],
  ["Root cause analysis — mechanism", "mechanism"],
  ["Root cause analysis — missed control", "missed-control"],
  ["Root cause analysis — blast radius", "blast-radius"],
  ["Root cause analysis — root fix", "root-fix"],
  ["Spike", "spike"],
  ["Remedy / files the remedy will touch", "remedy"],
  ["Cited DESIGN D-id, AGENTS.md rule or outdated file (or none)", "cited"],
] as const;

/** The problem statement and RCA fields C1 requires before an issue exists; each must be non-empty. */
const RCA_FIELDS = ["problem", "mechanism", "missed-control", "blast-radius", "root-fix", "evidence", "spike"] as const;

/**
 * Evidence is VERIFIED only when it carries an instrument's trace: a fenced block of pasted
 * output, a `$ ` command line, or a `path:line` reference. Prose alone ("it seems to fail") is a
 * hypothesis, which means the RCA is not finished. Deliberately minimal: it refuses evidence
 * with no trace at all; it cannot certify that a trace is true — that bar stays the author's.
 */
export function evidenceHasTrace(evidence: string): boolean {
  return /```/.test(evidence) || /^\s*\$ \S/m.test(evidence) || /[\w./-]+\.\w+:\d+/.test(evidence);
}

/**
 * Compose an issue body in the ORG FORM's answer shape (`### <field>` then the value), so the
 * audit's form parser reads a CLI-filed issue exactly like a form-filed one — plus the session
 * footer. Neither axis value is validated against a second copy of the taxonomy here: the
 * labels are passed straight to the API, and only the labels that exist in every repo are the
 * two closed sets, so an unknown value is refused at the boundary that owns it.
 */
function issueBody(flags: Record<string, string>, footer: string): string {
  const parts = ISSUE_SECTIONS.map(([heading, key]) => `### ${heading}\n\n${(flags[key] ?? "").trim()}`);
  const extra = (flags.body ?? "").trim();
  if (extra) parts.push(extra);
  return parts.join("\n\n") + "\n\n" + footer;
}

async function cmdIssue(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["dry-run", "blocking", "non-blocking"]);
  onlyFlags(flags, [
    ...IDENTITY_FLAGS,
    "repo", "title", "category", "type", "basis", "requires", "remedy", "cited", "body", "dry-run",
    "blocking", "non-blocking", ...RCA_FIELDS, "evidence-file",
  ]);
  if (pos.length) throw new UsageError(`issue takes no positional argument (got '${pos[0]}')`);
  if (!/^[^/\s]+\/[^/\s]+$/.test(flags.repo ?? "")) throw new UsageError("--repo must be owner/repo");
  if (!(flags.title ?? "").trim()) throw new UsageError("--title is required");
  for (const axis of AXES) {
    const v = (flags[axis] ?? "").trim();
    if (!v) throw new UsageError(`--${axis} is required (one ${axis}: value from the closed set)`);
    if (!v.startsWith(`${axis}:`) || v === `${axis}:`) throw new UsageError(`--${axis} must be '${axis}:<value>', got '${v}'`);
  }
  // requires: is OPTIONAL and multi-valued. Absence declares no special environment; the label
  // `requires:none` records it when the caller selected nothing.
  const requires = (flags.requires ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  if (requires.length === 0) requires.push(REQUIRES_NONE);
  for (const v of requires) {
    if (!v.startsWith(REQUIRES_PREFIX) || v === REQUIRES_PREFIX) {
      throw new UsageError(`--requires must be '${REQUIRES_PREFIX}<value>', got '${v}'`);
    }
  }
  if (!(flags.remedy ?? "").trim()) {
    throw new UsageError("--remedy is required (the files/behaviour the remedy will touch) — an issue that names neither its remedy nor its files is under-specified");
  }
  if (!(flags.cited ?? "").trim()) flags.cited = "none";
  // An issue measured against the design or the rulebook names WHAT it is measured against.
  const cite = CITE_SHAPE[flags.basis];
  if (cite && !cite.re.test(flags.cited)) {
    throw new UsageError(`--basis ${flags.basis} needs --cited to name ${cite.what}, got '${flags.cited}'`);
  }
  const blocking = flags.blocking === "1";
  if (blocking === (flags["non-blocking"] === "1")) {
    throw new UsageError(
      "exactly one of --blocking | --non-blocking is required — a blocker of your own progress is claimed and fixed by you; a non-blocking finding is left unclaimed (AGENTS.md C1)",
    );
  }
  flags.classification = blocking
    ? "Blocking — it blocks the filer's own progress, so the filer claims it at filing and fixes it."
    : "Non-blocking — genuinely separable; left unclaimed for a later session to pick up.";
  if (flags["evidence-file"]) {
    if ((flags.evidence ?? "").trim()) throw new UsageError("pass --evidence or --evidence-file, not both");
    flags.evidence = readFileSync(flags["evidence-file"], "utf8");
  }
  const missing = RCA_FIELDS.filter((f) => !(flags[f] ?? "").trim());
  if (missing.length) {
    throw new UsageError(
      `an issue is filed only after the problem statement and a full, verified RCA (AGENTS.md C1) — missing ${missing.map((m) => "--" + m).join(", ")}`,
    );
  }
  if (!evidenceHasTrace(flags.evidence)) {
    throw new UsageError(
      "--evidence carries no verified trace — paste the command and its output (a ``` fence or a '$ ' line) or a path:line reference; a claim no instrument produced is a hypothesis, not an issue",
    );
  }
  const id = identityFrom(flags);
  const body = issueBody(flags, buildFooter(id));
  const claim = blocking
    ? buildComment("CLAIM", "Filed as **blocking**: it blocks this session's own progress, so this session claims it at filing and fixes it.", id)
    : "";
  if (flags["dry-run"]) {
    out(body);
    if (claim) out("--- CLAIM (posted after the issue is created) ---\n" + claim);
    return EXIT.OK;
  }
  // GitHub creates any label an issue is created with that the repo lacks — grey, with no
  // description, outside the taxonomy. So every label must already exist: the taxonomy's
  // labels are provisioned by `labels.sh sync` in opencharly/.github, never by filing.
  const missingLabels: string[] = [];
  for (const name of [...AXES.map((a) => flags[a]), ...requires]) {
    try {
      await ghJson(`/repos/${flags.repo}/labels/${encodeURIComponent(name)}`);
    } catch (e: any) {
      if (!(e instanceof GhError) || !/404|not found/i.test(String(e.message))) throw e;
      missingLabels.push(name);
    }
  }
  if (missingLabels.length) {
    throw new UsageError(
      `${flags.repo} has no label ${missingLabels.join(", ")} — the wrapper never creates a label; provision the taxonomy with labels.sh sync (opencharly/.github), then file again`,
    );
  }
  const res = await ghJson<{ html_url?: string; number?: number }>(`/repos/${flags.repo}/issues`, {
    method: "POST",
    body: { title: flags.title.trim(), body, labels: [...AXES.map((a) => flags[a]), ...requires] },
  });
  out(String(res?.html_url ?? ""));
  if (blocking) {
    if (typeof res?.number !== "number") throw new GhError(0, "the issue was created but the API returned no number — CLAIM it by hand with `comment CLAIM <item> --assign`");
    const [item] = items([`${flags.repo}#${res.number}`]);
    out(await postComment(item, claim, { assign: true }));
  }
  return EXIT.OK;
}

/** Who is asking: the work slug (`--agent` / `COORD_AGENT`) and the harness session. */
function meFrom(flags: Record<string, string>): Me {
  return {
    agent: agentFor(flags),
    session: flags.session ?? harnessSession(process.env).session,
  };
}

/** The markers an `--owned` watch records: the session's owned set, by its slug and by its id. */
function ownedMarks(me: Me): string[] {
  return [me.agent ? `owned:agent:${me.agent}` : "", me.session ? `owned:session:${me.session}` : ""].filter(Boolean);
}

function requireMe(flags: Record<string, string>): Me {
  const me = meFrom(flags);
  if (!me.agent && !me.session) {
    throw new UsageError("no session identity — pass --agent <slug> (or set COORD_AGENT), or run inside a harness that exports its session id");
  }
  return me;
}

/** A search that stopped at its page limit is a WINDOW: say so, loudly, never report it as the whole set. */
function noteTruncated(what: string, r: SearchResult, err: (s: string) => void): void {
  if (r.truncated) err(`gh: ${what} read ${r.threads.length} of ${r.total} matches — the result is INCOMPLETE; narrow it with --repo or --org`);
}

async function readOwned(org: string, me: Me, err: (s: string) => void) {
  const login = await viewerLogin();
  const open = await openThreads(org, me);
  noteTruncated("the owned set", open, err);
  return { login, open, owned: ownedSet(open.threads, me) };
}

/** `owned` — the session's watch set; `--check <item>…` names every owned item missing from the list. */
async function cmdOwned(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["check", "json"]);
  onlyFlags(flags, ["agent", "session", "org", "check", "json"]);
  const { owned } = await readOwned(flags.org ?? DEFAULT_ORG, requireMe(flags), err);
  if (flags.check === "1") {
    const have = new Set(pos.length ? items(pos).map((i) => i.key) : []);
    const missing = owned.filter((o) => !have.has(o.key));
    for (const m of missing) out(`UNWATCHED  ${m.key}  ${m.why.join("+")}  ${m.title}`);
    if (missing.length) return EXIT.FINDING;
    out(`OK  all ${owned.length} owned item(s) are in the list`);
    return EXIT.OK;
  }
  if (pos.length) throw new UsageError("owned takes items only with --check");
  if (flags.json === "1") out(JSON.stringify(owned));
  else for (const o of owned) out(`OWNED  ${o.key}  ${o.why.join("+")}  ${o.title}`);
  return EXIT.OK;
}

/** One inbox line. */
const inboxLine = (e: InboxEntry): string => `TO-YOU  ${e.key}  ${e.verb || "(no verb)"} from ${e.from || "@" + e.login}  [${e.id}]: ${e.first}`;

/** The comment ids this session has marked read, from its ledger ("" agent → none). */
function readMarks(agent: string): Set<string> {
  if (!agent) return new Set();
  try {
    return new Set(readLedger(ledgerDir(), agent).read);
  } catch {
    return new Set();
  }
}

/**
 * `inbox` — the comments addressed `To:` this session on what it owns that it has not handled;
 * exit 1 while one is left. `--read <id>…` / `--read-all` records them as read in the ledger:
 * a comment that asks nothing is handled by reading it, never by posting a reply.
 */
async function cmdInbox(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["json", "read-all"]);
  onlyFlags(flags, ["agent", "session", "org", "json", "read", "read-all"]);
  const me = requireMe(flags);
  if (flags.read !== undefined || flags["read-all"] === "1") {
    if (!me.agent) throw new UsageError("inbox --read needs --agent: read marks are kept in the slug's ledger");
    let ids = [...(flags.read ?? "").split(","), ...pos].map((s) => s.trim()).filter(Boolean);
    if (flags["read-all"] === "1") {
      const open = await openThreads(flags.org ?? DEFAULT_ORG, me);
      noteTruncated("the inbox", open, err);
      ids = inbox(open.threads, me, readMarks(me.agent)).map((e) => e.id);
    }
    const dir = ledgerDir();
    const ledger = readLedger(dir, me.agent);
    const added = markRead(ledger, ids);
    writeLedger(dir, ledger);
    out(`READ  ${added} comment(s) marked read`);
    return EXIT.OK;
  }
  const open = await openThreads(flags.org ?? DEFAULT_ORG, me);
  noteTruncated("the inbox", open, err);
  const only = new Set(pos.length ? items(pos).map((i) => i.key) : []);
  const entries = inbox(open.threads, me, readMarks(me.agent || slugsOf(open.threads, me)[0] || "")).filter(
    (e) => only.size === 0 || only.has(e.key),
  );
  if (flags.json === "1") out(JSON.stringify(entries));
  else for (const e of entries) out(inboxLine(e));
  if (entries.length === 0 && flags.json !== "1") out("OK  nothing addressed to this session is waiting");
  return entries.length ? EXIT.FINDING : EXIT.OK;
}

/** `closeout --check` — what landed work still owes on GitHub; exit 1 when anything is left. */
async function cmdCloseout(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["check"]);
  onlyFlags(flags, ["agent", "session", "org", "days", "check"]);
  if (pos.length) throw new UsageError(`closeout takes no positional argument (got '${pos[0]}')`);
  if (flags.check !== "1") throw new UsageError("closeout is read-only: run it as `closeout --check`");
  const me = requireMe(flags);
  const org = flags.org ?? DEFAULT_ORG;
  const login = await viewerLogin();
  const now = Math.floor(Date.now() / 1000);
  const merged = await mergedThreads(org, me, uint(flags.days, 14, "days"), now);
  const open = await openThreads(org, me);
  noteTruncated("the merged pull requests", merged, err);
  noteTruncated("the open threads", open, err);
  const findings = closeoutFindings(merged.threads, open.threads, me, login);
  for (const f of findings) out(`CLOSE-OUT  ${f.key}  ${f.what}  ${f.detail}`);
  out("local worktrees and branches of merged work: ./charly/bin/charly task prune");
  if (findings.length) return EXIT.FINDING;
  out("OK  nothing landed by this session is left open on GitHub");
  return EXIT.OK;
}

/** `worklist` — the open issues carrying ALL the given labels, classified by who holds them. */
async function cmdWorklist(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["json", "capable"]);
  onlyFlags(flags, ["label", "repo", "org", "json", "capable", "profile", "capability"]);
  const labels = (flags.label ?? "").split(",").map((l) => l.trim()).filter(Boolean);
  if (pos.length) throw new UsageError(`worklist takes no positional argument (got '${pos[0]}')`);
  if (labels.length === 0) throw new UsageError("worklist needs at least one --label — a work order is a label combination");
  if (flags.repo && !/^[^/\s]+\/[^/\s]+$/.test(flags.repo)) throw new UsageError("--repo must be owner/repo");
  const res = await labelThreads(flags.repo ? `repo:${flags.repo}` : `org:${flags.org ?? DEFAULT_ORG}`, labels);
  noteTruncated("the work order", res, err);
  // The capability filter: an issue matches iff every requires: label on it is in the member's
  // declared set; an issue with none always matches, and requires:none is always satisfiable.
  // The values are the taxonomy's; this reads labels, never a second value list.
  const profilePath = flags.profile || (flags.capable === "1" ? process.env[PROFILE_ENV] || defaultProfilePath() : "");
  const capabilities = profilePath ? readProfile(profilePath) : [];
  const capabilityFlags = (flags.capability ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  for (const c of capabilityFlags) {
    if (!c.startsWith(REQUIRES_PREFIX)) throw new UsageError(`--capability must be '${REQUIRES_PREFIX}<value>', got '${c}'`);
    capabilities.push(c);
  }
  // Filtering is requested by a flag, NOT by a non-empty profile: an empty declared profile
  // still narrows to the issues requiring nothing (the unlabelled and `requires:none` ones).
  const filterRequested = Boolean(profilePath) || capabilityFlags.length > 0;
  let threads = res.threads;
  const skipped: Array<{ key: string; missing: string[] }> = [];
  if (filterRequested) {
    threads = [];
    for (const t of res.threads) {
      const verdict = satisfied(requiresLabels(t.labels), capabilities);
      if (verdict.ok) threads.push(t);
      else skipped.push({ key: t.key, missing: verdict.missing });
    }
    for (const s of skipped.slice(0, 10)) err(`SKIPPED  ${s.key}  needs ${s.missing.join(", ")}`);
    if (skipped.length > 10) err(`SKIPPED  ... ${skipped.length - 10} more`);
  }
  const entries = worklist(threads, Math.floor(Date.now() / 1000));
  if (flags.json === "1") {
    const byKey = new Map(threads.map((t) => [t.key, t]));
    out(
      JSON.stringify(
        entries.map((e) => {
          const need = requiresLabels(byKey.get(e.key)?.labels ?? []);
          return { ...e, requires: need, missing: satisfied(need, capabilities).missing };
        }),
      ),
    );
    return EXIT.OK;
  }
  const pad = (c: string) => c.toUpperCase().padEnd(11);
  for (const e of entries) out(`${pad(e.cls)}  ${e.key}  ${e.owner ? "owner=" + e.owner + "  " : ""}quiet=${e.quietMin}m  ${e.title}`);
  const count = (c: string) => entries.filter((e) => e.cls === c).length;
  const skipNote = skipped.length ? ` · ${skipped.length} skipped (capability)` : "";
  out(`${entries.length} open: ${count("ready")} ready · ${count("claimed")} claimed · ${count("stale-claim")} stale-claim · ${count("blocked")} blocked${skipNote}`);
  return EXIT.OK;
}

/** `profile` — the member's capability set, derived from `charly doctor --json`'s hive facts. */
async function cmdProfile(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["from-doctor", "write"]);
  onlyFlags(flags, ["from-doctor", "write", "profile"]);
  if (pos.length) throw new UsageError(`profile takes no positional argument (got '${pos[0]}')`);
  if (flags["from-doctor"] !== "1") throw new UsageError("profile needs --from-doctor — the host facts come from `charly doctor --json`");
  const facts = await runCharlyDoctor(process.env.CHARLY_BIN || "charly");
  const capabilities = factsToCapabilities(facts);
  const path = flags.profile || process.env[PROFILE_ENV] || defaultProfilePath();
  if (flags.write === "1") {
    writeProfile(path, capabilities);
    out(`wrote ${path}`);
  }
  out(JSON.stringify({ capabilities }, null, 2));
  return EXIT.OK;
}

/** `stale` — READ-ONLY stale/superseded/duplicate candidates; it closes and labels nothing. */
async function cmdStale(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["duplicates", "json"]);
  onlyFlags(flags, ["org", "repo", "duplicates", "json"]);
  if (pos.length) throw new UsageError(`stale takes no positional argument (got '${pos[0]}')`);
  if (flags.repo && !/^[^/\s]+\/[^/\s]+$/.test(flags.repo)) throw new UsageError("--repo must be owner/repo");
  const scope = flags.repo ? `repo:${flags.repo}` : `org:${flags.org ?? DEFAULT_ORG}`;

  const open = await openIssueThreads(scope);
  noteTruncated("the open issues", open, err);

  const candidates: StaleCandidate[] = [];
  const seen = new Set<string>();
  const add = (c: StaleCandidate) => {
    const id = `${c.kind}|${c.key}`;
    if (seen.has(id)) return;
    seen.add(id);
    candidates.push(c);
  };

  // FIXED? — an open issue whose MERGED cross-referenced PR resolves it. A merged reference is a
  // candidate, never proof: the reader checks the PR's diff and the thread before closing.
  const linked = await searchThreads(`${scope} is:issue is:open linked:pr sort:created-asc`);
  noteTruncated("the issues linked to a pull request", linked, err);
  for (const t of linked.threads) {
    if (t.isPr || t.state !== "open") continue;
    for (const r of await mergedReferences(t.key)) {
      const when = r.mergedAt ? `merged ${r.mergedAt.slice(0, 10)}` : "merged";
      add({ kind: "fixed", key: t.key, detail: `← ${r.prKey} (${when})` });
    }
  }

  // SUPERSEDED? / OBSOLETE? / a marker-level FIXED? — the thread says so in its body or a comment.
  for (const t of open.threads) {
    if (t.isPr) continue;
    for (const text of [t.body, ...t.comments.map((c) => c.body)]) {
      const m = staleMarker(text);
      if (m.kind) {
        add({ kind: m.kind, key: t.key, detail: `"${m.phrase}"` });
        break;
      }
    }
  }

  const duplicates = flags.duplicates === "1" ? duplicatePairs(open.threads) : [];
  candidates.sort((a, b) => a.key.localeCompare(b.key) || a.kind.localeCompare(b.kind));

  if (flags.json === "1") {
    out(JSON.stringify({ candidates, duplicates }));
    return candidates.length || duplicates.length ? EXIT.FINDING : EXIT.OK;
  }
  const tag = (k: string) => `${k.toUpperCase()}?`.padEnd(12);
  for (const c of candidates) out(`${tag(c.kind)}  ${c.key}  ${c.detail}`);
  for (const d of duplicates) out(`${tag("duplicate")}  ${d.a} ↔ ${d.b}  score=${d.jaccard.toFixed(2)} containment=${d.containment.toFixed(2)} shared=${d.shared}`);
  const count = (k: string) => candidates.filter((c) => c.kind === k).length;
  out(`${candidates.length} candidate(s): ${count("fixed")} fixed · ${count("superseded")} superseded · ${count("obsolete")} obsolete${flags.duplicates === "1" ? ` · ${duplicates.length} duplicate pair(s)` : ""}; READ-ONLY — read each thread and name the evidence before closing`);
  return candidates.length || duplicates.length ? EXIT.FINDING : EXIT.OK;
}

/** `ledger read | add <text> [--item I] | done <id> | reconcile` — the session ledger as a file. */
async function cmdLedger(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const [action, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  onlyFlags(flags, ["agent", "session", "org", "item"]);
  const me = requireMe(flags);
  if (!me.agent) throw new UsageError("ledger needs --agent <slug> (or COORD_AGENT): the ledger is keyed by the work slug");
  const dir = ledgerDir();
  const ledger = readLedger(dir, me.agent);
  const show = () => {
    const open = openEntries(ledger);
    for (const e of open) out(`OPEN  ${e.id}  ${e.item ? e.item + "  " : ""}${e.text}`);
    if (open.length === 0) out("OK  the ledger holds no open item");
  };
  switch (action) {
    case "read":
      show();
      return EXIT.OK;
    case "add": {
      if (pos.length !== 1 || !pos[0].trim()) throw new UsageError("ledger add takes ONE quoted text");
      if (flags.item) items([flags.item]);
      const e = addEntry(ledger, pos[0].trim(), flags.item ? items([flags.item])[0].key : "");
      writeLedger(dir, ledger);
      out(`OPEN  ${e.id}  ${e.item ? e.item + "  " : ""}${e.text}`);
      return EXIT.OK;
    }
    case "done": {
      const e = doneEntry(ledger, Number(pos[0]));
      if (!e) throw new UsageError(`ledger done: no open entry with id '${pos[0] ?? ""}'`);
      writeLedger(dir, ledger);
      out(`DONE  ${e.id}  ${e.text}`);
      return EXIT.OK;
    }
    case "reconcile": {
      const { owned } = await readOwned(flags.org ?? DEFAULT_ORG, me, err);
      const r = reconcile(ledger, owned);
      writeLedger(dir, ledger);
      for (const e of r.added) out(`ADDED  ${e.id}  ${e.item}  ${e.text}`);
      for (const e of r.unowned) out(`NOT-OWNED  ${e.id}  ${e.item}  ${e.text} — no longer in the owned set: close it out, then mark it done`);
      show();
      return EXIT.OK;
    }
    default:
      throw new UsageError("ledger takes read | add <text> [--item <item>] | done <id> | reconcile");
  }
}

function readStdinJson(): Record<string, unknown> {
  if (process.stdin.isTTY) return {};
  try {
    const text = readFileSync(0, "utf8").trim();
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The harness's per-user temp root, `<tmp>/claude-<uid>`: `<tmp>` is CLAUDE_CODE_TMPDIR when the
 * user moves Claude Code's temp files there, and the system temp directory otherwise.
 */
export function harnessTempRoot(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.CLAUDE_CODE_TMPDIR || tmpdir(), `claude-${process.getuid?.() ?? ""}`);
}

/**
 * The scratch directory the harness created for this session, `<harness temp root>/<project>/<session
 * id>/`, or null when there is not exactly one. Only a session id of the harness's UUID form is
 * looked up, so no other value can select a directory, and two matches select none.
 */
export function sessionScratchDir(sessionId: string, base = harnessTempRoot()): string | null {
  if (!SESSION_ID.test(sessionId) || !existsSync(base)) return null;
  const hits = readdirSync(base)
    .map((project) => join(base, project, sessionId))
    .filter((dir) => existsSync(dir) && statSync(dir).isDirectory());
  return hits.length === 1 ? hits[0] : null;
}

/** The size above which `session scratch` reports a session's scratch directory: 1 GiB. */
export const SCRATCH_REPORT_BYTES = 1024 ** 3;

/** The bytes a directory tree occupies on its filesystem (allocated blocks, symlinks not followed). */
export function treeBytes(dir: string): number {
  let total = 0;
  const pending = [dir];
  while (pending.length) {
    const d = pending.pop() as string;
    let names: string[];
    try {
      names = readdirSync(d);
    } catch {
      continue;
    }
    for (const name of names) {
      const p = join(d, name);
      let st;
      try {
        st = lstatSync(p);
      } catch {
        continue;
      }
      total += st.blocks * 512;
      if (st.isDirectory()) pending.push(p);
    }
  }
  return total;
}

/** What a session start must see first: what it owns, its inbox, its ledger. */
async function sessionState(me: Me, org: string, err: (s: string) => void) {
  const open = await openThreads(org, me);
  noteTruncated("the owned set", open, err);
  const slug = me.agent || slugsOf(open.threads, me)[0] || "";
  return { owned: ownedSet(open.threads, me), unread: inbox(open.threads, me, readMarks(slug)), open };
}

/**
 * `session start` — print what the session owns, its inbox and its ledger, so a fresh, resumed
 * or compacted session reconciles before it works. Always exit 0: it informs.
 * `session stop` — the stop control. A session may end its turn only when nothing it owns is
 * unwatched, nothing addressed to it is unhandled, and nothing is left open after a merge; otherwise exit 2 with the ONE command to
 * run on stderr (the harness feeds it back to the agent). A hook's JSON on stdin supplies the
 * session id; a stop that is already the result of this control is allowed, so it cannot loop.
 * GitHub being unreachable never traps a session: the control reports it and allows the stop.
 * `session end` — the session-end control. It removes the ending session's own scratch directory
 * (`sessionScratchDir`), which nothing else removes; scratch is the session's, so it ends with it.
 * It never reads GitHub and always exits 0.
 * `session scratch` — the scratch report. When this session's scratch directory holds more than
 * `--over` bytes (SCRATCH_REPORT_BYTES by default), it prints one Claude Code hook JSON line whose `systemMessage` names the
 * directory and its size; otherwise it prints nothing. It only reports: it deletes nothing, never
 * reads GitHub and always exits 0.
 */
async function cmdSession(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const [action, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  onlyFlags(flags, ["agent", "session", "org", "over"]);
  if (pos.length || !["start", "stop", "end", "scratch"].includes(action)) throw new UsageError("session takes start | stop | end | scratch");
  const hook = readStdinJson();
  if (!flags.session && typeof hook.session_id === "string") flags.session = hook.session_id;
  if (action === "scratch") {
    const over = flags.over === undefined ? SCRATCH_REPORT_BYTES : Number(flags.over);
    if (!Number.isSafeInteger(over) || over < 0) throw new UsageError("session scratch --over takes a byte count");
    const dir = sessionScratchDir(flags.session ?? "");
    const bytes = dir ? treeBytes(dir) : 0;
    if (!dir || bytes <= over) return EXIT.OK;
    const gib = (n: number) => (n / 1024 ** 3).toFixed(1);
    out(
      JSON.stringify({
        systemMessage: `session scratch: ${dir} holds ${gib(bytes)} GiB (over ${gib(over)} GiB). Large artifacts — clones, binaries, rootfs and build trees — belong on disk under /var/tmp/<slug>/, and merged work's scratch is deleted (/charly-internals:session, Command hygiene).`,
      }),
    );
    return EXIT.OK;
  }
  if (action === "end") {
    const dir = sessionScratchDir(flags.session ?? "");
    if (!dir) {
      out("session end: no scratch directory of this session");
      return EXIT.OK;
    }
    rmSync(dir, { recursive: true, force: true });
    out(`session end: removed ${dir}`);
    return EXIT.OK;
  }
  const me = meFrom(flags);
  if (!me.agent && !me.session) {
    out("session: no identity (no --agent, no COORD_AGENT, no harness session id) — nothing to derive");
    return EXIT.OK;
  }
  const org = flags.org ?? DEFAULT_ORG;
  let state;
  try {
    state = await sessionState(me, org, err);
  } catch (e: any) {
    if (e instanceof UsageError) throw e;
    out(`session: GitHub could not be read (${e?.message ?? e}) — the check did not run`);
    return EXIT.OK;
  }
  const slug = me.agent ? ` --agent ${me.agent}` : "";
  if (action === "start") {
    if (state.owned.length === 0) out("session: this session owns nothing on GitHub");
    for (const o of state.owned) out(`OWNED  ${o.key}  ${o.why.join("+")}  ${o.title}`);
    for (const e of state.unread) out(inboxLine(e));
    if (state.unread.length) {
      out(`read the comments above before any other work; answer only what asks something of you, then: node scripts/gh/cli.ts inbox --read-all${slug}`);
    }
    if (state.owned.length) out(`arm the watcher: node scripts/gh/cli.ts watch --owned${slug}`);
    if (me.agent) {
      try {
        for (const e of openEntries(readLedger(ledgerDir(), me.agent))) out(`LEDGER ${e.id}  ${e.item ? e.item + "  " : ""}${e.text}`);
      } catch {
        /* no git directory: no file ledger here */
      }
    }
    return EXIT.OK;
  }
  if (hook.stop_hook_active === true) return EXIT.OK;
  const problems: string[] = [];
  if (state.unread.length) {
    problems.push(
      `${state.unread.length} comment(s) addressed to you are not handled — read each; answer only what asks something of you; then mark them read: node scripts/gh/cli.ts inbox --read-all${slug}`,
    );
  }
  if (state.owned.length) {
    const covered = armedItems();
    const whole = ownedMarks(me).some((m) => covered.has(m));
    const missing = whole ? [] : state.owned.filter((o) => !covered.has(o.key));
    if (missing.length) {
      problems.push(`${missing.length} owned item(s) are not watched (${missing.map((m) => m.key).join(", ")}) — arm the watcher as a background command: node scripts/gh/cli.ts watch --owned${slug}`);
    }
  }
  try {
    const merged = await mergedThreads(org, me, 14, Math.floor(Date.now() / 1000));
    const left = closeoutFindings(merged.threads, state.open.threads, me, await viewerLogin());
    if (left.length) problems.push(`${left.length} close-out step(s) are open — node scripts/gh/cli.ts closeout --check${slug}`);
  } catch (e: any) {
    err(`session stop: close-out could not be read (${e?.message ?? e})`);
  }
  if (problems.length === 0) return EXIT.OK;
  err("The session may not stop yet (AGENTS.md, The factory loop):");
  for (const p of problems) err(`- ${p}`);
  return EXIT.BLOCK;
}

/** Run the CLI; returns the exit code. */
export async function main(
  argv: string[],
  out: (s: string) => void = (s) => process.stdout.write(s + "\n"),
  err: (s: string) => void = (s) => process.stderr.write(s + "\n"),
): Promise<number> {
  const [cmd, ...rest] = argv;
  try {
    switch (cmd) {
      case "watch":
        return await cmdWatch(rest, out, err);
      case "status":
        return await cmdStatus(rest, out);
      case "items":
        return cmdItems(rest, out);
      case "footer":
        return cmdFooter(rest, out);
      case "comment":
        return await cmdComment(rest, out);
      case "issue":
        return await cmdIssue(rest, out);
      case "owned":
        return await cmdOwned(rest, out, err);
      case "inbox":
        return await cmdInbox(rest, out, err);
      case "closeout":
        return await cmdCloseout(rest, out, err);
      case "worklist":
        return await cmdWorklist(rest, out, err);
      case "profile":
        return await cmdProfile(rest, out);
      case "stale":
        return await cmdStale(rest, out, err);
      case "ledger":
        return await cmdLedger(rest, out, err);
      case "session":
        return await cmdSession(rest, out, err);
      case "-h":
      case "--help":
      case "help":
        out(usage());
        return EXIT.OK;
      default:
        err(usage());
        err(`gh: unknown command '${cmd ?? ""}' — watch | status | items | footer | comment | issue | owned | inbox | closeout | worklist | profile | stale | ledger | session`);
        return EXIT.USAGE;
    }
  } catch (e: any) {
    if (e instanceof RateLimitedError) {
      err(`FATAL gh ${cmd}: ${rateLimitMessage(e)}`);
      return EXIT.RATE;
    }
    if (e instanceof UsageError || e instanceof GhError) {
      err(`gh ${cmd}: ${e.message}`);
      return EXIT.USAGE;
    }
    err(`gh ${cmd}: ${e?.stack ?? e}`);
    return EXIT.USAGE;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
