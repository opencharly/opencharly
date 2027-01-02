#!/usr/bin/env node
/**
 * cli.ts — the ONE command line for HOP on GitHub (HOP.md): posting messages, filing issues,
 * the attribution trailers, what a session owes, and the watcher. Run it with node from the
 * umbrella root:
 *
 *   node scripts/gh/cli.ts comment <VERB> <item> [supports|refutes | approves|refuses | takeover YYYY-MM-DDTHH:MMZ|earliest] [--to SLUG …] [--head SHA] [--body T | --body-file F] [--dry-run] [identity flags]
 *   node scripts/gh/cli.ts comment HELP <item> --wants RCA|SPIKE|PLAN|CLAIM|share --needs requires:<v>[,…] --body T [--dry-run] [identity flags]
 *   node scripts/gh/cli.ts issue   --repo O/R --title T --category category:<v> --type type:<v> --basis basis:<v>
 *                                  --problem "<what happens, and what should happen instead>"
 *                                  --observed O --expected E [--steps S] [--inputs I] [--impact X]
 *                                  [--rca-file F] [--spike-file F] [--remedies R]
 *                                  [--requires requires:<v>…]   (optional: omit it unless the proof was checked)
 *                                  [--dry-run] [identity flags]
 *   node scripts/gh/cli.ts header  [identity flags]  |  --apply <commit-msg-file>
 *   node scripts/gh/cli.ts build   <VERB> [argument] [--to SLUG …] [--head SHA] --body-file F [--from SLUG | identity flags]
 *   node scripts/gh/cli.ts parse   [--file F] [--as comment|description] [--on issue|pr]
 *   node scripts/gh/cli.ts slug    <account>
 *   node scripts/gh/cli.ts announce available|working|away --hive H [--on O/R#N] [--knows F,…] [--takes RCA,…]
 *                                  [--profile FILE] [--body T] [--dry-run] [identity flags]
 *   node scripts/gh/cli.ts members --hive H [--capability requires:<v>…] [--json]
 *   node scripts/gh/cli.ts due     [--agent A] [--org O] [--days N] [--check | --owed] [--json]
 *   node scripts/gh/cli.ts check   [--agent A] [--hive H] [--repo O/R] [--interval M] [--reconcile] [--dry-run] [--state F]
 *   node scripts/gh/cli.ts worklist --label L [--label L…] [--repo O/R | --org O] [--json]
 *                                  [--calls] [--capable | --profile FILE] [--capability requires:<v>…]
 *   node scripts/gh/cli.ts watch   [--owned] [--agent A] [--events E] [--interval S] [--landmin M] [--timeout S] [--session S] [--no-arm-wake] [<item>…]
 *   node scripts/gh/cli.ts status  <item>…
 *   node scripts/gh/cli.ts pr-check <pr> [--body-file F] [--title T] [--json] [--ref REV]
 *   node scripts/gh/cli.ts pr-check --push <remote-url>      (the git pre-push hooks: refs on stdin)
 *   node scripts/gh/cli.ts pr-check --body-file F --repo O/R --worktree DIR --title SUBJECT [--base REF]   (before the first push)
 *   node scripts/gh/cli.ts pr create --title T --body-file F [--draft] [--worktree D]
 *   node scripts/gh/cli.ts pr edit <pr> --body-file F [--title T] [--worktree D]
 *   node scripts/gh/cli.ts rules   <pr> --out DIR [--ref REV] [--body-file F]
 *   node scripts/gh/cli.ts profile [--write] [--profile FILE]
 *   node scripts/gh/cli.ts session start | stop | end | scratch   [--agent A]   (the harness's session controls)
 *   node scripts/gh/cli.ts grid    [--wave YYYY-Www | --since DATE --until DATE] [--json]
 *                                  (DGM.md §5: d, s, coverage, width and the clean rate over the pinned repositories)
 *
 * Identity flags: --agent, --harness, --session, --model, --confidence, --parent. A session
 * passes --agent and --model ONCE: they are recorded against its harness session id
 * (lib/sessions.ts), so every later command — and the commit-msg hook — resolves them.
 * --no-model (comment, announce, build) writes an automation's message, which runs no model and so
 * carries no Model: (HOP.md section 9); every other required footer field stays required.
 *
 * comment   writes one HOP message (HOP.md section 2) — its header, the body, and this session's
 *           signature fields as its footer — after judging it against the thread as it stands
 *           (lib/hop.ts): a To: or Head: the verb does not take, a takeover time earlier than Time from
 *           now, a CLAIM without a PLAN, on an owned or reserved issue, a RELINQUISH from a
 *           non-owner, a PLAN over an owner, a SPIKE without an RCA, a HELP for a step nobody may take
 *           now, a verdict from the pull request's author, an ANSWER that leaves a finding of the BLOCK
 *           open — each is refused with its rule. The words after the item are the verb line's argument:
 *           supports|refutes for a SPIKE, approves|refuses for an ANSWER that decides on a head
 *           (rule 14), takeover <utc>|earliest for an ASK (section 8). An issue's assignee
 *           mirrors its owner. CLAIM, PLAN, RELINQUISH and HELP belong on the issue; PASS and BLOCK
 *           on the pull request.
 * issue     files an issue whose description is an ISSUE message in HOP's issue template
 *           (section 12): the verb line, From:, the sections, the HOP line and this session's
 *           trailer block as its footer; the three label axes and any requires: values become
 *           labels, never body text.
 * header    prints this session's From: and its footer: what its messages carry.
 * build     prints one checked message without posting it — a description (ISSUE, PR) or a
 *           comment another tool posts; --from writes a person's or a transcribed one, unsigned.
 * parse     prints a text as a HOP message in JSON, or exits 1 when it is not one; --as
 *           comment|description and --on issue|pr say where it is read; a PR adds `implements`.
 * slug      prints an account name written as a slug (HOP.md section 12): the `From:` of a
 *           description transcribed from a form, or of a person's pull request. --apply is the commit-msg hook: it fills From:,
 *           Harness:, Session:, Parent: and Model:, derives Assisted-by:, takes out a foreign
 *           signature, refuses a commit without a Confidence: tier, with a legacy Agent: trailer or
 *           with an author for whom GitHub adds Co-authored-by: (lib/author.ts), and leaves a
 *           commit made without an agent session alone.
 * due       what needs this session (lib/owned.ts `obligations`): an unanswered ASK or BLOCK, a
 *           RELINQUISH to answer, a claim that became valid, a lapsed reservation, an issue
 *           or a branch that landed work still owes. --check exits 1 while any is due, and also
 *           names every owned item no live watcher on this host covers (UNWATCHED). --owed reads
 *           only the threads that address the session, and lists what is due there: the push
 *           hook's question.
 * pr-check  the facts of a pull request a script decides without reading for meaning
 *           (lib/prcheck.ts): the description's sections, its plan conformance map against
 *           HOP.cue's #PlanConformance and against DESIGN.md, the trailer block and its tier
 *           against the diff, a pasted diff --stat, the issue's PLAN, CLAIM and SPIKE winner, an
 *           unanswered BLOCK, a PLAN's Depends on: lines. In an agent session it also judges who signs the
 *           commits that GitHub does not have yet (lib/author.ts); --push does so for a branch with no
 *           pull request too. --body-file judges a description not
 *           yet pushed; before the first push, the worktree's committed diff stands for the
 *           pull request's. --ref names the commit of `main` DESIGN.md is read at. Exits 1 with one
 *           line per finding, and 3 when there is none and the head still awaits the keeper's approval
 *           (C12): a guarded path changed, or the author's ASK to the keeper names the head.
 * pr        gives a pull request its description, and prints its URL. pr-check judges the file first,
 *           and a finding exits 1 and sends nothing. It is all REST, which answers when the GraphQL
 *           budget of `gh pr` is spent. --worktree names the worktree of the pull request (default: the
 *           working directory). `create` opens the pull request of its branch into the repository's
 *           default branch; push the branch before it. `edit` replaces the description, and the title when --title gives one; a
 *           worktree ahead of the pushed head has it judged against the commits about to be pushed.
 * rules     what the PR validator is given for a pull request: its system prompt (`prompt.md`) and the
 *           rules, cut to the parts scripts/gh/validator/context.tsv names, written to DIR. All of it is
 *           read from this repository at REV (`main` by default; the gate names a commit of it), never
 *           from the working tree or the pull request; the target repository's AGENTS.md, when it has
 *           one, comes from its default branch. The prompt ends with the head and whether the keeper
 *           signed it off, by an account AI_REVIEW_MAINTAINER lists; it must list one. Prints the commit, and each file
 *           with its bytes and digest, as JSON. Fails on a missing or empty file or heading.
 * worklist  a work order: the open issues carrying ALL the labels, each on its HOP path —
 *           the ones with a call for help first, each call on a HELP line under its issue; --calls lists
 *           only those; with a profile only the calls it can answer count and are shown —
 *           NEEDS-RCA, NEEDS-SPIKE, NEEDS-PLAN, READY, RESERVED, CLAIMED, QUIET-OWNER.
 *
 * announce  a STATUS on the hive's discussion (lib/members.ts), opening the discussion when the hive
 *           has none. Proves: comes from the host's profile (`profile --write`, or --profile), never
 *           from words typed here. A STATUS stands for the Bound (24 hours) after it is posted.
 * members   the hive's members now: each sender's latest STATUS within the Bound, `away`
 *           ones left out. --capability keeps those that prove every label named.
 *
 * WHAT TO ARM: ONE watch over every open thread the session sent a message on — `watch --owned`
 * derives the set — with NO `--events`: the default is every event. It refuses an empty set,
 * except while the session's own STATUS says `available`: then it waits for a message addressed
 * to the session or a call for help it can answer, until that STATUS ends. `watch` prints the ARM baseline to stderr,
 * then ONE wake line to stdout and exits. Every line ends with the item's full state:
 *   MERGED   <item>  (unblocked)
 *   CLOSED   <item>  closed without merging — find its successor   (a PR)
 *   CLOSED   <item>  issue closed as <reason> — read its closing comment …   (an issue)
 *   VERDICT  <item>  PASS|BLOCK|INCONCLUSIVE|UNJUDGED  <check> <conclusion> at <head>
 *   MERGE    <item>  BEHIND|DIRTY|auto-merge DISARMED — and what to do about it
 *   CHECKS   <item>  failing on <head>: <check>:<conclusion>, …
 *   ASK      <item>  <thread>: ASK from <slug>: <first line> (due <time>)
 *   RELINQUISH <item>  <thread>: <slug> offers this issue: CLAIM or ANSWER (due <time>)
 *   CLAIMABLE <item> <thread>: <owner> has not answered: a CLAIM is valid from <the ASK's takeover time>
 *   LAPSED   <item>  <thread>: <slug> did not answer the RELINQUISH
 *   COMMENT  <item>  <where> <VERB> from=<slug> to=<slug,…|-> [head=<sha>]: <first line> | …
 *   LANDING  <item>  PASS but not merged after <m>m (not armed / armed and silent) — what to do
 *   ARM      <item>  <state>   (the baseline; an item that already needs you wakes once at arm)
 *   NEEDS-YOU  <n> item(s) …: <item>, …   (stderr, at a --no-arm-wake re-arm)
 *   HELP     <item>  from=<slug> wants=<step> needs=<labels> until=<time>: <first line>   (the STATUS says available)
 *   UNREAD   <item>  GitHub refuses this session a thread that began to name it
 *   FREE-ENDED  <hive>  the STATUS of a session with nothing in flight has ended
 *   TIMEOUT  no event within <n>s
 * Run it as the harness's MANAGED background command (never `&`/`disown`): its exit is the
 * wake. Re-arm after acting on a wake; arming the same watch again takes over the old one.
 *
 * EXIT  0 event / success · 1 a finding (due --check) · 2 the stop control refuses, or GitHub refuses what `due --owed` reads · 3 the keeper's approval is awaited (pr-check) · 4 timeout · 5 usage or API error ·
 *       6 this session's earlier watcher did not exit · 7 rate limit with no reset named within the hour · 8 the initial poll failed, or the owned set could not be read at two polls in a row · 143 terminated
 */
import { CLI_FILE, commandFlagsOf, guidanceProblems } from "./lib/guidance.ts";
import { RULES_PROMPT, RULES_TABLE, contextRows, rulesProblems, signOffNote, takeRow } from "./lib/rules.ts";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { text as readText } from "node:stream/consumers";
import { pathToFileURL } from "node:url";
import { GhError, RateLimitedError, ghJson, rateLimitMessage, refusedByGitHub } from "./lib/github.ts";
import {
  PROFILE_ENV,
  REQUIRES_NONE,
  REQUIRES_PREFIX,
  defaultProfilePath,
  hostCapabilities,
  readProfile,
  requiresLabels,
  satisfied,
  writeProfile,
} from "./lib/requires.ts";
import {
  DEFAULT_CHECK,
  DEFAULT_EVENTS,
  DEFAULT_INTERVAL_S,
  DEFAULT_LAND_MIN,
  DEFAULT_WORKFLOW,
  UsageError,
  afterReset,
  armReport,
  armWakeReport,
  armNotable,
  batchSnapshot,
  checkInterval,
  parseEvents,
  runWatch,
  stateSummary,
} from "./lib/watch.ts";
import { branchTip, ownText, parseItem, readThread, type Item, type ReadOptions, type SearchResult } from "./lib/thread.ts";
import {
  FIELDS,
  LEGACY_TRAILERS,
  REPLY_MINUTES,
  REQUIRED_FIELDS,
  STANCES,
  STATUS_HOURS,
  TAKES,
  WANTS,
  TIERS,
  VERBS,
  buildMessage,
  callBlock,
  capabilityBlock,
  foreignSession,
  harnessSession,
  hasSection,
  inheritedDefaultAgent,
  accountSlug,
  isSlug,
  isTier,
  isVerb,
  lastParagraph,
  parseTrailerBlock,
  messageFrom,
  messageProblems,
  utcMinute,
  mirrorAssignee,
  parseMessage,
  isStance,
  missingIdentity,
  postComment,
  renderTrailerBlock,
  KEEPER,
  resolveAgent,
  resolveIdentity,
  trailerFields,
  trailerWidthProblems,
  VALIDATOR,
  type Call,
  type Capability,
  type Field,
  type Identity,
  type Place,
  type Stance,
  type Member,
} from "./lib/hop.ts";
import { availableAs, freeWait, hiveThreads, membersOf, openHive, postOnHive } from "./lib/members.ts";
import { currentWave, readGrid } from "./lib/grid.ts";
import { authorProblem, commitProblems, withoutForeign } from "./lib/author.ts";
import { runCheck } from "./lib/check.ts";
import { readSession, recordSession, stateDir } from "./lib/sessions.ts";
import { acquireLock, armedItems, recordArmed, watchKey } from "./lib/lock.ts";
import {
  DEFAULT_ORG,
  helpWanted,
  labelThreads,
  mergedThreads,
  obligations,
  inFlightThreads,
  owedThreads,
  ownedGrowth,
  ownedItems,
  ownedSet,
  postsOf,
  prepareMessage,
  worklist,
  type HelpCall,
  type Me,
  type Obligation,
} from "./lib/owned.ts";
import {
  addedCode, asFinding, changesCode, citedIds, cueVet, descriptionAuthor, filedKeys, gitlinkMove, guardedFiles, implementedIssue, isDesignChange, keeperApproval, keeperSet, localDiff, localProducerDocs, namedRepos, pathsOf, prProblems, remoteProducerDocs, signOff,
  type DiffFile, type PrFacts,
} from "./lib/prcheck.ts";

export const EXIT = { OK: 0, FINDING: 1, BLOCK: 2, AWAITED: 3, TIMEOUT: 4, USAGE: 5, LOCK: 6, RATE: 7, POLL: 8 } as const;

function usage(): string {
  const src = readFileSync(new URL(import.meta.url), "utf8");
  const m = /\/\*\*([\s\S]*?)\*\//.exec(src);
  return (m ? m[1] : "").replace(/^ \* ?/gm, "").trim() + "\n";
}

/** Flags that may repeat; their values are joined with ",". */
const REPEATABLE = new Set(["to", "label", "requires", "capability"]);

/** Split argv into flags (`--k v`, `--flag`) and positionals; `--` ends flags. */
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

function onlyFlags(flags: Record<string, string>, allowed: readonly string[]): void {
  for (const k of Object.keys(flags)) if (!allowed.includes(k)) throw new UsageError(`unknown flag --${k}`);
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

const nowEpoch = () => Math.floor(Date.now() / 1000);

// --- identity -------------------------------------------------------------------------------

const IDENTITY_FLAGS = ["agent", "model", "confidence", "parent", "harness", "session", "no-model"];

/**
 * Each command's accepted flags: the ONE list `onlyFlags` refuses others against, and the one the
 * guidance facts read to decide that a `cli.ts <command> --<flag>` a text names exists
 * (scripts/gh/lib/guidance.ts, run by pr-check and scripts/check-guidance-facts.mjs). pr-check reads
 * it as text from an umbrella pull request that changes this file (`commandFlagsOf`), so each command
 * keeps to one line.
 */
export const COMMAND_FLAGS: Record<string, readonly string[]> = {
  "comment": [...IDENTITY_FLAGS, "body", "body-file", "dry-run", "to", "head", "wants", "needs"],
  "issue": [...IDENTITY_FLAGS, "repo", "title", "category", "type", "basis", "requires", "dry-run", "problem", "observed", "expected", "steps", "inputs", "impact", "rca-file", "spike-file", "remedies"],
  "header": [...IDENTITY_FLAGS, "apply"],
  "build": [...IDENTITY_FLAGS, "from", "to", "head", "body-file"],
  "slug": [],
  "parse": ["file", "as", "on"],
  "announce": [...IDENTITY_FLAGS, "hive", "on", "knows", "takes", "profile", "body", "dry-run"],
  "members": ["hive", "capability", "json"],
  "due": ["agent", "session", "org", "days", "check", "json", "owed"],
  "check": ["agent", "session", "hive", "repo", "interval", "reconcile", "dry-run", "state"],
  "worklist": ["label", "repo", "org", "json", "capable", "profile", "capability", "calls"],
  "profile": ["write", "profile"],
  "watch": ["events", "interval", "landmin", "timeout", "session", "workflow", "check", "no-arm-wake", "owned", "agent", "org"],
  "pr-check": ["body-file", "repo", "worktree", "base", "json", "title", "push", "pr", "ref"],
  "pr": ["title", "body-file", "draft", "worktree"],
  "rules": ["out", "ref", "body-file"],
  "status": ["workflow", "check"],
  "session": ["agent", "model", "parent", "session", "org", "over"],
  "grid": ["wave", "since", "until", "json"],
};

/**
 * The slug this CHECKOUT pins for every session rooted in it — `.claude/settings.local.json` or
 * `.claude/settings.json`, `env.COORD_AGENT`. Claude Code applies that env block to every session
 * whose project root is the directory, so the value is a checkout default and never a session's
 * identity. The search climbs from `CLAUDE_PROJECT_DIR` and from the working directory.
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

/** The (harness, session) pair a command runs as. */
function sessionPair(flags: Record<string, string>): [string, string] {
  const own = harnessSession(process.env);
  return [flags.harness || own.harness, flags.session || own.session];
}

/** What this harness session recorded about itself (`{}` outside a git clone). */
function recorded(harness: string, session: string) {
  try {
    return readSession(stateDir(), harness, session);
  } catch {
    return {};
  }
}

/** Record the slug, model and parent named on this command against the session. */
function remember(harness: string, session: string, flags: Record<string, string>, agent: string): void {
  try {
    recordSession(stateDir(), harness, session, { agent, model: flags.model, parent: flags.parent });
  } catch {
    /* no git directory to record in: the flags carry it for this command */
  }
}

/**
 * The session's slug — the flag, its record, the environment — never the checkout's default. The
 * record keeps the slug the session works as: a reserved slug (`keeper`, `pr-validator`) names the
 * one message it is passed for, and the recorded slug stays the session's own.
 */
function agentFor(flags: Record<string, string>): string {
  // Refused here, before anything is recorded: HOP refuses a message from such a name.
  for (const [by, name] of [["--agent", flags.agent], ["--parent", flags.parent], ["COORD_AGENT", process.env.COORD_AGENT], ["COORD_PARENT", process.env.COORD_PARENT]]) {
    if (name && !isSlug(name)) throw new UsageError(`${by} '${name}' is not a slug: pass three lower-case words joined by hyphens, such as ${accountSlug(name)} (HOP.md section 1)`);
  }
  const [harness, session] = sessionPair(flags);
  const rec = recorded(harness, session);
  // A SUB-AGENT shares its parent's harness session, so the session's record is the PARENT's. A
  // stated parent (--parent or COORD_PARENT) with a slug of its own (--agent or COORD_AGENT) is that
  // sub-agent: it signs as itself, with Parent: naming the parent (HOP.md section 9), and never
  // rewrites the record, which stays the parent's. Its parent is the session's own slug.
  const parent = flags.parent || process.env.COORD_PARENT || "";
  const child = flags.agent || process.env.COORD_AGENT || "";
  if (parent && child && child !== parent && child !== KEEPER && child !== VALIDATOR) {
    if (rec.agent && rec.agent !== parent) {
      throw new UsageError(
        `harness session ${session} acts as '${rec.agent}', so a sub-agent it starts names --parent '${rec.agent}', not '${parent}'`,
      );
    }
    return child;
  }
  // ONE harness session, ONE slug. Two processes that share a harness session id (a background
  // agent, a shell of the same session) share its environment too, so a second slug passed as
  // --agent would silently take the record over and every hook would resolve the wrong identity.
  // A second slug gets its own harness session; a reserved slug (keeper, pr-validator) is the one
  // message it is passed for and never changes the record.
  if (flags.agent && flags.agent !== KEEPER && flags.agent !== VALIDATOR && rec.agent && flags.agent !== rec.agent) {
    throw new UsageError(
      `harness session ${session} already acts as '${rec.agent}': one harness session carries one slug, so '${flags.agent}' cannot take it over. ` +
        `Run as '${rec.agent}', or start your own harness session so '${flags.agent}' has its own id`,
    );
  }
  const agent = resolveAgent({ arg: flags.agent, recorded: rec.agent, env: process.env.COORD_AGENT, projectDefault: projectDefaultAgent() });
  const own = agent === KEEPER || agent === VALIDATOR ? (rec.agent ?? "") : agent;
  if ((own && own !== rec.agent) || (flags.model && flags.model !== rec.model) || (flags.parent && flags.parent !== rec.parent)) {
    remember(harness, session, flags, own);
  }
  return agent;
}

/** The identity a message, a description or a commit is written with; every field resolved or refused. */
function identityFrom(flags: Record<string, string>, opts: { needConfidence?: boolean } = {}): Identity {
  const own = foreignSession(flags, process.env);
  if (own) {
    throw new UsageError(`--session '${flags.session}' is not this harness's session '${own}' — the header names the session the hooks know; drop --session`);
  }
  const [harness, session] = sessionPair(flags);
  const inherited = inheritedDefaultAgent({ arg: flags.agent, recorded: recorded(harness, session).agent, env: process.env.COORD_AGENT, projectDefault: projectDefaultAgent() });
  if (inherited) {
    throw new UsageError(
      `COORD_AGENT '${inherited}' is the slug this checkout pins for every session rooted in it, so it is not this session's identity. ` +
        `Pass --agent <your-slug> once: the session remembers it, and every later command and hook resolves it from the harness session id`,
    );
  }
  const agent = agentFor(flags);
  const id = resolveIdentity({ ...flags, agent }, process.env, recorded(harness, session));
  // An automation that runs no model writes no Model: (HOP.md section 9).
  if (flags["no-model"] === "1") id.model = "";
  const missing = missingIdentity(id).filter((m) => (m !== "confidence" || opts.needConfidence !== false) && !(m === "model" && flags["no-model"] === "1"));
  if (missing.length) {
    throw new UsageError(
      `missing ${missing.map((m) => "--" + m).join(", ")} — pass the flags once (--agent and --model are remembered for the session), set COORD_*, or run inside a harness that exports its session`,
    );
  }
  if (id.confidence && !isTier(id.confidence)) throw new UsageError(`invalid --confidence '${id.confidence}' — one of: ${TIERS.join(" | ")}`);
  return id;
}

/** Who is asking: the work slug and the harness session. */
function meFrom(flags: Record<string, string>): Me {
  return { agent: agentFor(flags), session: flags.session ?? harnessSession(process.env).session };
}

function requireMe(flags: Record<string, string>): Me {
  const me = meFrom(flags);
  if (!me.agent && !me.session) {
    throw new UsageError("no session identity — pass --agent <slug> once, or run inside a harness that exports its session id");
  }
  return me;
}

/** The markers an `--owned` watch records: the session's owned set, by its slug and by its id. */
function ownedMarks(me: Me): string[] {
  return [me.agent ? `owned:agent:${me.agent}` : "", me.session ? `owned:session:${me.session}` : ""].filter(Boolean);
}

/** The owned items no live watcher on this host covers: neither its armed record nor its owned marker. */
function unwatchedOf<T extends { key: string }>(owned: T[], me: Me): T[] {
  const covered = armedItems();
  return ownedMarks(me).some((m) => covered.has(m)) ? [] : owned.filter((o) => !covered.has(o.key));
}

/** Each thread of a search that GitHub refuses to this token, on a line of its own. */
const notRead = (r: Pick<SearchResult, "unread">): string[] => r.unread.map((u) => `not read: ${u.key}: ${u.why}`);

/** What to do about them: no waiting and no narrower search brings them back. */
const GIVE_ACCESS = "give this session access to their repositories and ask again";

const unreadLine = (key: string): string => `UNREAD  ${key}  GitHub refuses it, so what it asks is not known: ${GIVE_ACCESS}`;

/** A search that stopped at its page limit is a WINDOW, and so is one with threads GitHub refuses: say so, loudly. */
function noteIncomplete(what: string, r: SearchResult, err: (s: string) => void): void {
  for (const line of notRead(r)) err(line);
  if (r.unread.length) err(`gh: ${what}: GitHub refuses ${r.unread.length} thread(s) — the result is INCOMPLETE; ${GIVE_ACCESS}`);
  if (r.truncated) err(`gh: ${what} read ${r.threads.length + r.unread.length} of ${r.total} matches — the result is INCOMPLETE; narrow it with --repo or --org`);
}

// --- comment --------------------------------------------------------------------------------

/** The values of a flag that takes a list. */
const listFlag = (v: string | undefined): string[] => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** The `requires:` labels a flag lists. */
function requiresFlag(flags: Record<string, string>, key: string): string[] {
  const labels = listFlag(flags[key]);
  for (const v of labels) if (!v.startsWith(REQUIRES_PREFIX) || v === REQUIRES_PREFIX) throw new UsageError(`--${key} must be '${REQUIRES_PREFIX}<value>', got '${v}'`);
  return labels;
}

async function cmdComment(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["dry-run", "no-model"]);
  onlyFlags(flags, COMMAND_FLAGS["comment"]);
  if (pos.length < 2) throw new UsageError("comment takes <VERB> <item> [argument]");
  const verb = pos[0].toUpperCase();
  if (!isVerb(verb)) throw new UsageError(`invalid verb '${pos[0]}' — one of: ${VERBS.join(", ")} (HOP.md section 3)`);
  const [item] = items([pos[1]]);
  const text = flags["body-file"] ? readFileSync(flags["body-file"], "utf8") : (flags.body ?? "");
  const to = listFlag(flags.to);
  const id = identityFrom(flags);
  const now = nowEpoch();
  if (verb === "HELP") await refuseUnknownLabels(item.owner, listFlag(flags.needs));
  const body = verb === "HELP" ? [callBlock(callFlags(flags)), text.trim()].filter(Boolean).join("\n\n") : text;
  if (verb !== "HELP") for (const f of ["wants", "needs"]) if (flags[f] !== undefined) throw new UsageError(`--${f} belongs to a HELP`);
  const msg = messageFrom(id, verb, body, { to, head: flags.head, ...verbArgument(verb, pos.slice(2), now) });
  const thread = await readThread(item);
  if (!thread) throw new UsageError(`${item.key} is neither an issue nor a pull request`);
  const { problems, prepared } = prepareMessage(thread, msg, now, requiredFor(flags));
  if (!prepared) throw new UsageError(problems.join("; "));
  if (flags["dry-run"]) {
    out(prepared.text);
    return EXIT.OK;
  }
  out(await postComment(item, prepared.text));
  // The assignee mirrors the owner: the account posts for the session; the record decides.
  if (verb === "CLAIM" && prepared.ownerAfter === id.agent) await mirrorAssignee(item, true);
  if (verb === "RELINQUISH" && prepared.ownerAfter === "") await mirrorAssignee(item, false);
  if (verb === "CLAIM" || verb === "ASK") out(`watch it: node scripts/gh/cli.ts watch --owned`);
  return EXIT.OK;
}

/** The call block of a HELP, from its flags. */
function callFlags(flags: Record<string, string>): Call {
  if (!flags.wants || !flags.needs) throw new UsageError(`a HELP needs --wants <${WANTS.join(" | ")}> and --needs <requires: labels, or ${REQUIRES_NONE}>`);
  return { wants: flags.wants as Call["wants"], needs: listFlag(flags.needs) };
}

/**
 * The verb line's argument from the words after the item (HOP.md section 2): `supports` or
 * `refutes` for a SPIKE; `approves` or `refuses` for an ANSWER that decides on a head; `takeover <utc>` for an ASK, where `takeover earliest` is the first
 * whole minute after now + Time + one minute, so the time stays at least Time after the moment
 * the comment is posted (section 8).
 */
export function verbArgument(verb: string, words: string[], now: number): { stance?: Stance; takeover?: string } {
  const said = words.join(" ");
  if (verb === "STATUS") throw new UsageError("a STATUS stands on a hive's thread, not on an issue or a pull request: post it with `announce`");
  if (verb === "SPIKE") {
    if (!isStance(verb, said)) throw new UsageError("a SPIKE takes supports or refutes after the item (HOP.md section 2)");
    return { stance: said };
  }
  if (verb === "ANSWER" && words.length) {
    if (!isStance(verb, said)) throw new UsageError("an ANSWER takes nothing, or approves or refuses, after the item (HOP.md rule 14)");
    return { stance: said };
  }
  if (verb === "ASK" && words.length) {
    if (words.length !== 2 || words[0] !== "takeover") throw new UsageError("an ASK takes nothing, or takeover <YYYY-MM-DDTHH:MMZ | earliest>, after the item (HOP.md section 8)");
    return { takeover: words[1] === "earliest" ? utcMinute(now + REPLY_MINUTES * 60 + 60) : words[1] };
  }
  if (words.length) throw new UsageError(`a ${verb} takes no argument (HOP.md section 2), got '${said}'`);
  return {};
}

// --- announce and members --------------------------------------------------------------------

function hiveFlag(flags: Record<string, string>): string {
  if (!flags.hive) throw new UsageError("--hive is required: the hive's label, such as hive:charly");
  return flags.hive.startsWith("hive:") ? flags.hive : `hive:${flags.hive}`;
}

/** Post the session's STATUS on its hive's discussion, opening the discussion when the hive has none. */
async function cmdAnnounce(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["dry-run", "no-model"]);
  onlyFlags(flags, COMMAND_FLAGS["announce"]);
  if (pos.length !== 1 || !isStance("STATUS", pos[0])) throw new UsageError(`announce takes exactly one of ${STANCES.STATUS.join(", ")}`);
  const stance = pos[0];
  const hive = hiveFlag(flags);
  await refuseUnknownLabels(DEFAULT_ORG, [hive]);
  const id = identityFrom(flags);
  const now = nowEpoch();
  const block: Capability = { hive };
  if (stance !== "away") {
    const proves = readProfile(flags.profile || process.env[PROFILE_ENV] || defaultProfilePath());
    block.proves = proves.length ? proves : [`${REQUIRES_PREFIX}none`];
    block.knows = listFlag(flags.knows);
    block.takes = listFlag(flags.takes);
    if (!block.knows.length || !block.takes.length) throw new UsageError(`a STATUS ${stance} needs --knows <skill families> and --takes <${TAKES.join(",")}>`);
  }
  if (flags.on !== undefined) block.on = flags.on;
  const body = [capabilityBlock(block), (flags.body ?? "").trim()].filter(Boolean).join("\n\n");
  const msg = messageFrom(id, "STATUS", body, { stance });
  const problems = messageProblems(msg, requiredFor(flags), now, REPLY_MINUTES, "hive");
  if (problems.length) throw new UsageError(problems.join("; "));
  if (flags["dry-run"]) {
    out(buildMessage(msg));
    return EXIT.OK;
  }
  const thread = (await hiveThreads()).find((t) => t.hive === hive) ?? (await openHive(hive));
  out(await postOnHive(thread, buildMessage(msg)));
  return EXIT.OK;
}

/** List a hive's members now, each with what its STATUS states. */
async function cmdMembers(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["json"]);
  onlyFlags(flags, COMMAND_FLAGS["members"]);
  if (pos.length) throw new UsageError(`members takes no positional argument (got '${pos[0]}')`);
  const hive = hiveFlag(flags);
  const need = requiresFlag(flags, "capability");
  await refuseUnknownLabels(DEFAULT_ORG, [hive, ...need]);
  const { thread, members } = await membersOf(hive, nowEpoch());
  const listed = members.filter((m) => satisfied(need, m.proves ?? []).ok);
  if (flags.json === "1") {
    out(JSON.stringify({ hive, url: thread?.url ?? "", members: listed }));
    return EXIT.OK;
  }
  for (const m of listed) out(`${m.stance.toUpperCase().padEnd(9)}  ${m.slug}  until=${m.until}${m.on ? `  on=${m.on}` : ""}  takes=${m.takes!.join(",")}  proves=${m.proves!.join(",")}  knows=${m.knows!.join(",")}`);
  out(`${listed.length} of ${members.length} member(s) of ${hive} now${thread ? `  ${thread.url}` : " — it has no discussion yet; the first announce opens it"}`);
  return EXIT.OK;
}

// --- issue ----------------------------------------------------------------------------------

/** The label axes every issue carries exactly one value of. */
export const AXES = ["category", "type", "basis"] as const;

/** The specification the templates' footer links to (HOP.cue `specURL`). */
export const SPEC_URL = "https://github.com/opencharly/opencharly/blob/main/HOP.md";

/** HOP's issue description (HOP.md section 12): an ISSUE message — the filled sections, the HOP line, the trailer block as its footer. */
export function issueDescription(flags: Record<string, string>, id: Identity): string {
  const bullet = (label: string, key: string) => ((flags[key] ?? "").trim() ? [`- ${label}: ${flags[key].trim()}`] : []);
  const parts = [
    [
      "## Problem statement",
      flags.problem.trim(),
      ...bullet("Observed behaviour", "observed"),
      ...bullet("Expected behaviour", "expected"),
      ...bullet("Steps to reproduce", "steps"),
      ...bullet("Inputs, versions and environment", "inputs"),
      ...bullet("Impact", "impact"),
    ].join("\n"),
  ];
  const file = (k: string) => (flags[k] ? readFileSync(flags[k], "utf8").trim() : "");
  if (file("rca-file")) parts.push(`## Root cause analysis\n${file("rca-file")}`);
  if (file("spike-file")) parts.push(`## Spike\n${file("spike-file")}`);
  if ((flags.remedies ?? "").trim()) parts.push(`## Remedies\n${flags.remedies.trim()}`);
  parts.push(`---\n\nAll comments on this issue should use [HOP](${SPEC_URL}).`);
  checkedTrailerBlock(id); // refuses a trailer line a squash commit would split
  const msg = messageFrom(id, "ISSUE", parts.join("\n\n"));
  const problems = messageProblems(msg);
  // A section ends at the next heading, so a file that begins with one leaves its section empty, and no
  // SPIKE, PLAN or CLAIM after it would count.
  for (const [key, heading] of [["rca-file", "## Root cause analysis"], ["spike-file", "## Spike"]]) {
    if (flags[key] && !hasSection(msg.body, heading)) problems.push(`--${key}: ${flags[key]} leaves the section '${heading}' empty; the command writes that heading, so begin the file with the text below it`);
  }
  if (problems.length) throw new UsageError(problems.join("; "));
  return buildMessage(msg);
}

async function cmdIssue(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["dry-run"]);
  onlyFlags(flags, COMMAND_FLAGS["issue"]);
  if (pos.length) throw new UsageError(`issue takes no positional argument (got '${pos[0]}')`);
  if (!/^[^/\s]+\/[^/\s]+$/.test(flags.repo ?? "")) throw new UsageError("--repo must be owner/repo");
  if (!(flags.title ?? "").trim()) throw new UsageError("--title is required");
  for (const axis of AXES) {
    const v = (flags[axis] ?? "").trim();
    if (!v.startsWith(`${axis}:`) || v === `${axis}:`) throw new UsageError(`--${axis} must be '${axis}:<value>', one value from the closed set`);
  }
  const requires = requiresFlag(flags, "requires");
  for (const k of ["problem", "observed", "expected"]) {
    if (!(flags[k] ?? "").trim()) throw new UsageError(`--${k} is required: the problem statement is the one required section (HOP.md section 12)`);
  }
  for (const k of ["rca-file", "spike-file"]) if (flags[k] && !existsSync(flags[k])) throw new UsageError(`--${k}: no such file: ${flags[k]}`);
  const id = identityFrom(flags);
  const body = issueDescription(flags, id);
  const labels = [...AXES.map((a) => flags[a].trim()), ...requires];
  await refuseUnknownLabels(flags.repo.split("/")[0], labels);
  if (flags["dry-run"]) {
    out(body);
    out(`labels: ${labels.join(", ")}`);
    return EXIT.OK;
  }
  // GitHub creates any label an issue names that the repo lacks, without the taxonomy's color and
  // description. Every label must already exist: `labels.sh sync` in opencharly/.github provisions them.
  const missingLabels: string[] = [];
  for (const name of labels) {
    try {
      await ghJson(`/repos/${flags.repo}/labels/${encodeURIComponent(name)}`);
    } catch (e: any) {
      if (!(e instanceof GhError) || !/404|not found/i.test(String(e.message))) throw e;
      missingLabels.push(name);
    }
  }
  if (missingLabels.length) {
    throw new UsageError(`${flags.repo} has no label ${missingLabels.join(", ")} — provision the taxonomy with labels.sh sync (opencharly/.github), then file again`);
  }
  const res = await ghJson<{ html_url?: string }>(`/repos/${flags.repo}/issues`, {
    method: "POST",
    body: { title: flags.title.trim(), body, labels },
  });
  out(String(res?.html_url ?? ""));
  return EXIT.OK;
}

// --- header: the message header, the trailer block, and the commit-msg hook ------------------

/** The trailer block a description ends with, refused when a squash commit would split a line of it. */
function checkedTrailerBlock(id: Identity): string {
  const wide = trailerWidthProblems(trailerFields(id));
  if (wide.length) throw new UsageError(wide.join("; "));
  return renderTrailerBlock(id);
}

/**
 * The commit-msg hook (HOP.md section 9, "Filling trailers with a git hook"): fill the HOP
 * trailers of the message in `file`, derive `Assisted-by:`, and refuse a commit without a
 * `Confidence:` tier or with a legacy trailer. A foreign signature is taken out (`lib/author.ts`).
 */
export function applyTrailers(file: string, env: Record<string, string | undefined>, flags: Record<string, string> = {}): string[] {
  const { text } = withoutForeign(readFileSync(file, "utf8"));
  const parsed = execFileSync("git", ["interpret-trailers", "--parse", "--no-divider"], { input: text, encoding: "utf8" });
  const current: Record<string, string> = {};
  for (const line of parsed.split("\n")) {
    const m = /^([A-Za-z][A-Za-z0-9-]*): (.*)$/.exec(line);
    if (m) current[m[1]] = m[2];
  }
  for (const k of LEGACY_TRAILERS) {
    if (k in current) return [`the commit carries a '${k}:' trailer — HOP names the author with From:, which this hook writes; delete the '${k}:' line`];
  }
  const confidence = current.Confidence || env.COORD_CONFIDENCE || "";
  if (!isTier(confidence)) {
    return [`Confidence: is ${confidence ? `'${confidence}', not a tier` : "missing"} — add it: git commit --trailer "Confidence: <tier>" (one of: ${TIERS.join(" | ")})`];
  }
  const id = identityFrom({ ...flags, confidence });
  const wide = trailerWidthProblems(trailerFields(id));
  if (wide.length) return wide;
  // Replace every HOP trailer in place of the old values, in HOP.md section 9's order, after any
  // other trailer the message carries; --no-divider keeps a `---` line part of the message.
  const hopKeys = new Set(["From", ...FIELDS, "Assisted-by"]);
  const { rest, last } = lastParagraph(text.replace(/\s+$/, "").split("\n"));
  const trailing = last.length > 0 && parseTrailerBlock(last.join("\n")) !== null;
  const keep = trailing ? last.filter((l) => !hopKeys.has(l.split(":")[0])) : null;
  const head = keep ? rest : [...rest, ...last, ""];
  const block = [...(keep ?? []), ...trailerFields(id).map(([k, v]) => `${k}: ${v}`)];
  writeFileSync(file, `${[...head, ...block].join("\n")}\n`);
  const check = execFileSync("git", ["interpret-trailers", "--parse", "--no-divider"], { input: readFileSync(file, "utf8"), encoding: "utf8" });
  return check.includes(`Assisted-by: `) ? [] : ["the trailer block was written but git does not read it as the message's last paragraph"];
}

/** What is wrong with the author of the commit that git is making, or null. */
async function commitAuthorProblem(): Promise<string | null> {
  const ident = execFileSync("git", ["var", "GIT_AUTHOR_IDENT"], { encoding: "utf8" });
  try {
    return await authorProblem(/<([^>]*)>/.exec(ident)?.[1] ?? "");
  } catch (e) {
    return `the main branch in this clone does not show the author's address, and GitHub could not be asked about it: ${(e as Error).message}`;
  }
}

async function cmdHeader(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv);
  onlyFlags(flags, COMMAND_FLAGS["header"]);
  if (pos.length) throw new UsageError(`header takes no positional argument (got '${pos[0]}')`);
  if (flags.apply) {
    if (!harnessSession(process.env).session) return EXIT.OK; // a person's commit is left alone
    const { taken } = withoutForeign(readFileSync(flags.apply, "utf8"));
    const author = await commitAuthorProblem();
    const problems = author ? [author] : applyTrailers(flags.apply, process.env, flags);
    for (const p of problems) err(`commit-msg (HOP.md section 9): ${p}`);
    if (taken.length && !problems.length) err(`commit-msg: took out ${taken.join(" and ")} — nothing but HOP's trailers signs (AGENTS.md, AI attribution)`);
    return problems.length ? EXIT.FINDING : EXIT.OK;
  }
  out(buildMessage(messageFrom(identityFrom(flags), "CLAIM", "")).split("\n").slice(2).join("\n").trimEnd());
  return EXIT.OK;
}

/** The footer fields a message must carry: charly's profile, without Model: for an automation that runs none (HOP.md section 9). */
function requiredFor(flags: Record<string, string>): readonly Field[] {
  return flags["no-model"] === "1" ? REQUIRED_FIELDS.filter((f) => f !== "Model") : REQUIRED_FIELDS;
}

// --- build and parse: the one writer and the one reader, for any caller ---------------------

/**
 * `build` prints one checked message without judging it against a thread or posting it: a
 * description (ISSUE, PR) or a comment another tool posts. `--from` writes a person's or a
 * transcribed message, with no footer; otherwise the session's identity signs it.
 */
function cmdBuild(argv: string[], out: (s: string) => void): number {
  const { flags, pos } = parseArgs(argv, ["no-model"]);
  onlyFlags(flags, COMMAND_FLAGS["build"]);
  if (pos.length < 1) throw new UsageError("build takes <VERB> [argument]");
  const verb = pos[0].toUpperCase();
  if (!isVerb(verb)) throw new UsageError(`invalid verb '${pos[0]}' — one of: ${VERBS.join(", ")} (HOP.md section 2)`);
  if (!flags["body-file"]) throw new UsageError("build needs --body-file");
  const body = readFileSync(flags["body-file"], "utf8");
  const to = listFlag(flags.to);
  const argument = verbArgument(verb, pos.slice(1), nowEpoch());
  const person = flags.from !== undefined;
  const id: Identity = person ? { agent: flags.from, harness: "", session: "", model: "", confidence: "" } : identityFrom(flags);
  if (!person) checkedTrailerBlock(id); // refuses a trailer line a squash commit would split
  const msg = messageFrom(id, verb, body, { to, head: flags.head, ...argument });
  const problems = messageProblems(msg, person ? [] : requiredFor(flags), nowEpoch());
  if (problems.length) throw new UsageError(problems.join("; "));
  out(buildMessage(msg).trimEnd());
  return EXIT.OK;
}

/** `slug` prints an account name written as a slug (HOP.md section 12), or exits 1 when none can be. */
function cmdSlug(argv: string[], out: (s: string) => void): number {
  const { flags, pos } = parseArgs(argv);
  onlyFlags(flags, COMMAND_FLAGS["slug"]);
  if (pos.length !== 1) throw new UsageError("slug takes <account>");
  const slug = accountSlug(pos[0]);
  if (!isSlug(slug)) return EXIT.FINDING;
  out(slug);
  return EXIT.OK;
}

/**
 * `parse` prints a text as a HOP message in JSON, or exits 1 when it is not one (HOP.md
 * section 2). `--as` and `--on` say where it is read; a PR adds the issues it implements.
 */
function cmdParse(argv: string[], out: (s: string) => void): number {
  const { flags, pos } = parseArgs(argv);
  onlyFlags(flags, COMMAND_FLAGS["parse"]);
  if (pos.length) throw new UsageError(`parse takes no positional argument (got '${pos[0]}')`);
  if (flags.as && flags.as !== "comment" && flags.as !== "description") throw new UsageError("--as is comment or description");
  if (flags.on && flags.on !== "issue" && flags.on !== "pr") throw new UsageError("--on is issue or pr");
  const text = readFileSync(flags.file ?? 0, "utf8");
  const msg = parseMessage(text, { as: flags.as as Place["as"], on: flags.on as Place["on"] });
  if (!msg) return EXIT.FINDING;
  const issue = msg.verb === "PR" ? implementedIssue(msg.body) : null;
  out(JSON.stringify(msg.verb === "PR" ? { ...msg, implements: issue ? [issue] : [] } : msg));
  return EXIT.OK;
}

// --- due ------------------------------------------------------------------------------------

const dueLine = (o: Obligation, now: number): string =>
  `DUE  ${o.kind.toUpperCase().padEnd(15)} ${o.key}  ${o.what}${o.at > now ? `  (from ${new Date(o.at * 1000).toISOString()})` : ""}`;

/** What needs the session now, and what is unwatched. */
async function readDue(flags: Record<string, string>, me: Me, err: (s: string) => void, opts: ReadOptions = {}) {
  const org = flags.org ?? DEFAULT_ORG;
  const now = nowEpoch();
  const open = await inFlightThreads(org, me, now, opts);
  const merged = await mergedThreads(org, me, uint(flags.days, 14, "days"), now, opts);
  noteIncomplete("the threads in flight", open, err);
  noteIncomplete("the merged pull requests", merged, err);
  // The closed threads and the merged pull requests overlap.
  const unread = [...new Map([...open.unread, ...merged.unread].map((u) => [u.key, u])).values()];
  return { now, owned: ownedSet(open.threads, me, now), dues: obligations(open.threads, merged.threads, me, now), unread };
}

// The push hook's question: what is due on the threads that address this session.
// The same judgment as `due` (obligations), over those threads read by their comments, with no
// merged pull request, so no close-out step comes out and no owned set is read.
async function readOwed(flags: Record<string, string>, me: Me, err: (s: string) => void) {
  const now = nowEpoch();
  const res = await owedThreads(flags.org ?? DEFAULT_ORG, me, now);
  noteIncomplete("the threads that address this session", res, err);
  return { now, owned: [] as ReturnType<typeof ownedSet>, dues: obligations(res.threads, [], me, now, true), unread: res.unread };
}

async function cmdDue(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["check", "json", "owed"]);
  onlyFlags(flags, COMMAND_FLAGS["due"]);
  if (pos.length) throw new UsageError(`due takes no positional argument (got '${pos[0]}')`);
  const me = requireMe(flags);
  const owed = flags.owed === "1";
  if (owed && flags.check === "1") throw new UsageError("due --owed answers what is owed, not what is watched: it takes no --check");
  let read;
  try {
    read = owed ? await readOwed(flags, me, err) : await readDue(flags, me, err);
  } catch (e: any) {
    if (!owed || !refusedByGitHub(e)) throw e;
    err(`gh due: ${e.message}`);
    return EXIT.BLOCK;
  }
  const { now, owned, dues, unread } = read;
  const unwatched = flags.check === "1" ? unwatchedOf(owned, me) : [];
  if (flags.json === "1") {
    out(JSON.stringify({ owned, dues, unwatched, unread }));
  } else {
    for (const o of owned) out(`OWNED  ${o.key}  ${o.why.join("+")}  ${o.title}`);
    for (const d of dues) out(dueLine(d, now));
    for (const u of unwatched) out(`UNWATCHED  ${u.key}  ${u.why.join("+")}`);
    for (const u of unread) out(unreadLine(u.key));
    if (!dues.length && !unwatched.length && !unread.length) out("OK  nothing is due");
  }
  if (owed) return unread.length ? EXIT.BLOCK : EXIT.OK;
  const dueNow = dues.filter((d) => d.at <= now);
  return flags.check === "1" && (dueNow.length || unwatched.length || unread.length) ? EXIT.FINDING : EXIT.OK;
}

// --- worklist and profile -------------------------------------------------------------------

/**
 * An issue and a work order name labels of the org's taxonomy (`labels/taxonomy.json` in the org's
 * `.github`). A repository may still hold a retired label, so an issue could get it; a work order
 * over it would read as "no work". It is refused by name instead.
 */
async function refuseUnknownLabels(org: string, labels: string[]): Promise<void> {
  const { known, retired: gone } = await taxonomyLabels(org);
  for (const l of labels) {
    if (known.has(l)) continue;
    const retired = gone.find((r) => r.name === l);
    if (retired) throw new UsageError(`the label '${l}' is retired${retired.replacement ? ` — use '${retired.replacement}'` : ""}. ${retired.reason}`);
    throw new UsageError(`no label '${l}' in ${org}'s taxonomy (${org}/.github labels/taxonomy.json)`);
  }
}

/** The labels of the org's taxonomy, and those it has retired. */
async function taxonomyLabels(org: string) {
  const file = await ghJson<{ content: string }>(`/repos/${org}/.github/contents/labels/taxonomy.json`);
  const tax = JSON.parse(Buffer.from(file.content, "base64").toString("utf8")) as {
    labels: Array<{ name: string }>;
    retired?: Array<{ name: string; replacement: string | null; reason: string }>;
  };
  return { known: new Set(tax.labels.map((l) => l.name)), retired: tax.retired ?? [] };
}

/** One call for help, as the work list and the watch print it. */
const callLine = (c: HelpCall): string => `HELP          ${c.key}  from=${c.from} wants=${c.wants} needs=${c.needs.join(",")} until=${c.until}: ${c.text}`;

async function cmdWorklist(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["json", "capable", "calls"]);
  onlyFlags(flags, COMMAND_FLAGS["worklist"]);
  const labels = listFlag(flags.label);
  if (pos.length) throw new UsageError(`worklist takes no positional argument (got '${pos[0]}')`);
  if (labels.length === 0) throw new UsageError("worklist needs at least one --label — a work order is a label combination");
  if (flags.repo && !/^[^/\s]+\/[^/\s]+$/.test(flags.repo)) throw new UsageError("--repo must be owner/repo");
  await refuseUnknownLabels(flags.repo ? flags.repo.split("/")[0] : flags.org ?? DEFAULT_ORG, labels);
  const res = await labelThreads(flags.repo ? `repo:${flags.repo}` : `org:${flags.org ?? DEFAULT_ORG}`, labels);
  noteIncomplete("the work order", res, err);
  // The capability filter: an issue matches iff every requires: label on it is in the declared set.
  const profilePath = flags.profile || (flags.capable === "1" ? process.env[PROFILE_ENV] || defaultProfilePath() : "");
  const capabilities = profilePath ? readProfile(profilePath) : [];
  const capabilityFlags = requiresFlag(flags, "capability");
  capabilities.push(...capabilityFlags);
  const filterRequested = Boolean(profilePath) || capabilityFlags.length > 0;
  let threads = res.threads;
  const skipped: Array<{ key: string; missing: string[] }> = [];
  // A call is matched by what it wants done (`provable`), not by the fresh proof its issue requires.
  if (filterRequested && flags.calls !== "1") {
    threads = [];
    for (const t of res.threads) {
      const verdict = satisfied(requiresLabels(t.labels), capabilities);
      if (verdict.ok) threads.push(t);
      else skipped.push({ key: t.key, missing: verdict.missing });
    }
    for (const s of skipped.slice(0, 10)) err(`SKIPPED  ${s.key}  needs ${s.missing.join(", ")}`);
    if (skipped.length > 10) err(`SKIPPED  ... ${skipped.length - 10} more`);
  }
  let entries = worklist(threads, nowEpoch(), REPLY_MINUTES, filterRequested ? capabilities : undefined);
  if (flags.calls === "1") entries = entries.filter((e) => e.calls.length > 0);
  if (flags.json === "1") {
    out(JSON.stringify(entries.map((e) => ({ ...e, missing: satisfied(e.requires, capabilities).missing }))));
    return EXIT.OK;
  }
  for (const e of entries) {
    out(`${e.cls.toUpperCase().padEnd(12)}  ${e.key}  ${e.owner ? "owner=" + e.owner + "  " : ""}${e.title}`);
    for (const c of e.calls) out(callLine({ ...c, key: e.key }));
  }
  const counts = [...new Set(entries.map((e) => e.cls))].map((c) => `${entries.filter((e) => e.cls === c).length} ${c}`);
  out(`${entries.length} open: ${counts.join(" · ") || "none"}${skipped.length ? ` · ${skipped.length} skipped (capability)` : ""}`);
  return EXIT.OK;
}

async function cmdProfile(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["write"]);
  onlyFlags(flags, COMMAND_FLAGS["profile"]);
  if (pos.length) throw new UsageError(`profile takes no positional argument (got '${pos[0]}')`);
  const { known } = await taxonomyLabels(DEFAULT_ORG);
  const capabilities = hostCapabilities().filter((label) => known.has(label));
  const path = flags.profile || process.env[PROFILE_ENV] || defaultProfilePath();
  if (flags.write === "1") {
    writeProfile(path, capabilities);
    out(`wrote ${path}`);
  }
  out(JSON.stringify({ capabilities }, null, 2));
  return EXIT.OK;
}

// --- watch and status -----------------------------------------------------------------------

async function cmdWatch(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["no-arm-wake", "owned"]);
  onlyFlags(flags, COMMAND_FLAGS["watch"]);
  const explicit = pos.length || flags.owned !== "1" ? items(pos) : [];
  const me = meFrom(flags);
  let its = explicit;
  const events = parseEvents(flags.events, DEFAULT_EVENTS);
  const intervalSec = checkInterval(flags.interval ?? DEFAULT_INTERVAL_S);
  const landMin = uint(flags.landmin, DEFAULT_LAND_MIN, "landmin");
  const selfSession = flags.session ?? harnessSession(process.env).session;
  const timeoutSec = uint(flags.timeout, 0, "timeout");
  const workflow = flags.workflow ?? DEFAULT_WORKFLOW;
  const check = flags.check ?? DEFAULT_CHECK;
  // The lock comes first: a re-arm must replace a watcher that is still reading the owned set,
  // which may be waiting out a rate limit. The owned watch's key names no item.
  const key = watchKey({ agent: me.agent, session: me.session }, { owned: flags.owned === "1", items: explicit.map((i) => i.key), events, workflow, check });
  const release = await acquireLock(key);
  if (typeof release === "number") {
    err(`gh watch: this session's earlier watcher, process ${release}, did not exit; stop that process and arm again`);
    return EXIT.LOCK;
  }
  const abort = new AbortController();
  const onTerm = () => abort.abort();
  process.once("SIGTERM", onTerm);
  process.once("SIGINT", onTerm);
  // While the owned set is still being read, the marker stands for every owned item; once it is
  // read, the record names only the items the watch holds, so the stop control sees an owned
  // item the read missed (the search index lags a new thread).
  const marks = flags.owned === "1" ? ownedMarks(me) : [];
  if (marks.length) recordArmed([...marks, ...explicit.map((i) => i.key)]);
  let armedEpoch = nowEpoch();
  const refused = new Set<string>();
  if (flags.owned === "1" || me.agent) {
    try {
      const open = await afterReset(
        () => {
          armedEpoch = nowEpoch();
          return inFlightThreads(flags.org ?? DEFAULT_ORG, me, armedEpoch, { signal: abort.signal });
        },
        abort.signal,
        err,
      );
      noteIncomplete("the owned set", open, err);
      for (const u of open.unread) refused.add(u.key);
      const mine = ownedItems(ownedSet(open.threads, me, nowEpoch()));
      const have = new Set(explicit.map((i) => i.key));
      const missing = mine.filter((i) => !have.has(i.key));
      if (flags.owned === "1") its = [...explicit, ...missing];
      else for (const m of missing) err(`gh watch: ${m.key} is owned by this session and is NOT in this watch — arm with --owned`);
    } catch (e: any) {
      if (abort.signal.aborted) return 143;
      if (flags.owned === "1") throw e;
      err(`gh watch: the owned set could not be read (${e?.message ?? e}); watching the named items only`);
    }
  }
  // A session that has announced itself available also waits for a call of its hive it can answer. With
  // nothing in flight that is the only wait there is, and it ends with the STATUS.
  const idle = its.length === 0;
  let free: Member | null = null;
  if (flags.owned === "1" && me.agent) {
    const read = () => availableAs(me.agent, nowEpoch(), { signal: abort.signal });
    try {
      free = await (idle ? afterReset(read, abort.signal, err) : read());
    } catch (e: any) {
      if (abort.signal.aborted) return 143;
      if (idle) throw e;
      err(`gh watch: your STATUS could not be read (${e?.message ?? e}); this watch does not end at a call for help`);
    }
  }
  if (idle && !free) {
    throw new UsageError(
      refused.size
        ? `no thread of this session could be read — ${GIVE_ACCESS}`
        : "nothing to watch — this session sent no message on an open issue or pull request, and owes or awaits no answer, and no item was named: there is nothing to wait for, so take the next item (`due`, then the work order's `worklist --capable`), or `announce available` and wait until your STATUS ends, or stop as done",
    );
  }
  const wait = freeWait(free, idle, timeoutSec, nowEpoch());
  const known = new Set<string>();
  const freshCalls = async (): Promise<HelpCall[]> => {
    if (!free) return [];
    const { calls, found } = await helpWanted(flags.org ?? DEFAULT_ORG, free, nowEpoch(), { signal: abort.signal });
    noteIncomplete("the calls for help", found, err);
    return calls.filter((c) => !known.has(callLine(c)) && known.add(callLine(c)));
  };
  if (free) {
    let calls: HelpCall[] = [];
    try {
      calls = await freshCalls();
    } catch (e: any) {
      if (abort.signal.aborted) return 143;
      err(`gh watch: the calls for help could not be read; the watch asks again at its first poll: ${e?.message ?? e}`);
    }
    err(`FREE     ${free.hive}  available until ${free.until}: this watch also ends at a call for help you can answer${idle ? `, at a message addressed to ${me.agent}, or then` : ""}`);
    for (const c of calls) (flags["no-arm-wake"] === "1" ? err : out)(callLine(c));
    if (calls.length && flags["no-arm-wake"] !== "1") return EXIT.OK;
  }
  const forget = recordArmed(its.map((i) => i.key));
  const org = flags.org ?? DEFAULT_ORG;
  // A thread GitHub refuses, and that did not name the session at arm, may hold an ASK: it ends the wait.
  let shut: string[] = [];
  const changed = ownedGrowth(org, me, armedEpoch, { signal: abort.signal }, (unread) => {
    shut = unread.map((u) => u.key).filter((k) => !refused.has(k));
  });
  let called: HelpCall[] = [];
  const grow = flags.owned === "1" ? () => changed(nowEpoch()) : undefined;
  const wanted = async () => shut.length > 0 || (called = await freshCalls()).length > 0;
  const notable = { landMin, me: me.agent, tMin: REPLY_MINUTES, events };
  try {
    const res = await runWatch(its, {
      events,
      intervalSec,
      landMin,
      selfSession,
      me: me.agent,
      tMin: REPLY_MINUTES,
      workflow,
      check,
      timeoutSec: wait.sec,
      signal: abort.signal,
      onNotice: err,
      onArm: (reports) => {
        for (const r of reports) err(r.line);
        if (flags["no-arm-wake"] === "1") {
          const needs = reports.filter((r) => armNotable(r.snap, { ...notable, nowEpoch: nowEpoch() }));
          if (needs.length) err(`NEEDS-YOU  ${needs.length} item(s) already need you and will not wake this watch: ${needs.map((r) => r.item.key).join(", ")}`);
        }
      },
      armWake: flags["no-arm-wake"] !== "1",
      grow,
      wanted,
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
    if (res.wanted) {
      for (const k of shut) out(unreadLine(k));
      for (const c of called) out(callLine(c));
      return EXIT.OK;
    }
    if (res.fire) {
      out(res.fire.line);
      return EXIT.OK;
    }
    if (res.growError) {
      err(`gh watch: the owned set could not be read again, or an item it added could not be seeded: ${res.growError.message}`);
      return EXIT.POLL;
    }
    if (res.joined?.length) {
      for (const r of res.joined) out(`JOINED  ${r.item.key}  owned, and missing from the set read at arm — read its thread in full, then re-arm\n${r.line}`);
      return EXIT.OK;
    }
    if (res.armFired) {
      for (const r of res.reports) if (armNotable(r.snap, { ...notable, nowEpoch: nowEpoch() })) out(armWakeReport(r.item, r.snap));
      return EXIT.OK;
    }
    if (res.timedOut && free && wait.ends) {
      out(`FREE-ENDED  ${free.hive}  nobody addressed ${me.agent} before ${free.until}: take the next item, announce again or in another hive, or stop as done`);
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

/** The pinned CUE binary (scripts/design-cue.sh), which pr-check vets HOP.cue's shapes with. */
function pinnedCue(): string {
  const script = new URL("../design-cue.sh", import.meta.url);
  const bin = execFileSync("bash", [script.pathname], { encoding: "utf8" }).trim().split("\n").pop() ?? "";
  if (!bin) throw new Error("scripts/design-cue.sh printed no CUE binary");
  return bin;
}

/** A file of a repository at a ref, as text. */
async function fileAt(repo: string, path: string, ref: string): Promise<string> {
  const f = await ghJson<{ content: string; encoding: string }>(`/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`);
  return Buffer.from(f.content, f.encoding as BufferEncoding).toString("utf8");
}

/**
 * pr-check --push <remote-url>: the same check, run by the git pre-push hooks over the refs git hands
 * them on stdin. For each branch pushed to GitHub that has an open pull request, the worktree's
 * committed diff is judged against the pull request's live description in the local mode — exactly
 * what the gate decides before its model, so a push the gate would refuse is refused here. A branch
 * with no pull request has nothing to judge yet: `pr create` judges the description it gives.
 */
/**
 * pr-check --push and `pr` judge BEFORE the gate. A keeper's sign-off is given on a head after it is
 * pushed (HOP.md rule 14), so neither decides it, whatever the environment holds: a new head can always
 * be published for its approval, and the gate refuses it until it is signed (C12).
 */
function beforeTheGate(): void {
  delete process.env.AI_REVIEW_MAINTAINER;
}

/** The `owner/repo` a GitHub remote URL names, or null. */
function githubRepo(url: string): string | null {
  const m = url.match(/github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** The open pull request whose head is `branch` on `repo`, or null. */
async function openPullOf(repo: string, branch: string): Promise<{ number: number; title: string; body: string | null; base: { ref: string } } | null> {
  const owner = repo.split("/")[0];
  const open = await ghJson<Array<{ number: number; title: string; body: string | null; base: { ref: string } }>>(
    `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`,
  );
  return open[0] ?? null;
}

/**
 * pr create | edit: judge the description by the rules the gate decides before its model, then give it
 * to GitHub over REST. Nothing is sent on a finding, or when the check cannot decide.
 */
async function cmdPr(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  beforeTheGate();
  const { flags, pos } = parseArgs(argv, ["draft"]);
  onlyFlags(flags, COMMAND_FLAGS["pr"]);
  const [verb, ...named] = pos;
  if (!["create", "edit"].includes(verb)) throw new UsageError("pr takes create or edit");
  if (!flags["body-file"]) throw new UsageError(`pr ${verb}: --body-file is required`);
  const git = (...a: string[]) => execFileSync("git", ["-C", flags.worktree ?? process.cwd(), ...a], { encoding: "utf8" }).trim();
  const top = git("rev-parse", "--show-toplevel");
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  const origin = git("remote", "get-url", "origin");
  const own = githubRepo(origin);
  // The file is read once, and the text sent is the text judged: a pipe gives it only once, and a file
  // can change meanwhile.
  const body = readFileSync(flags["body-file"], "utf8");
  const check = async (args: string[]): Promise<number> => {
    const dir = mkdtempSync(join(tmpdir(), "pr-body-"));
    try {
      writeFileSync(join(dir, "body.md"), body);
      return await cmdPrCheck([...args, "--body-file", join(dir, "body.md")], out, err);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const local = (repo: string, title: string, into: string, round: string[] = []) =>
    check(["--repo", repo, "--worktree", top, "--title", title, "--base", `origin/${into}`, ...round]);

  let judged: number;
  let request: { path: string; method: string; body: Record<string, unknown> };
  if (verb === "create") {
    if (named.length) throw new UsageError(`pr create takes no pull request (got '${named[0]}')`);
    if (!flags.title) throw new UsageError("pr create: --title is required");
    if (!own) throw new UsageError(`pr create: ${origin} is not a GitHub repository`);
    const { default_branch: base } = await ghJson<{ default_branch: string }>(`/repos/${own}`);
    judged = await local(own, flags.title, base);
    request = { path: `/repos/${own}/pulls`, method: "POST", body: { title: flags.title, head: branch, base, body, draft: flags.draft === "1" } };
  } else {
    if (named.length !== 1) throw new UsageError("pr edit: name one pull request");
    if (flags.draft) throw new UsageError("pr edit takes no --draft");
    const it = items(named)[0];
    const repo = `${it.owner}/${it.repo}`;
    const pr = await ghJson<{ title: string; base: { ref: string }; head: { ref: string; sha: string } }>(`/repos/${repo}/pulls/${it.num}`);
    // An UPDATE round's description is written for the commits about to be pushed (git-workflow, the
    // body before the push), so when the working tree is the pull request's own repository and branch,
    // and its head descends from the pushed head, the description is judged against the worktree's
    // committed diff — as the push hook judges it. Any other pull request is judged against its pushed
    // head: a branch name alone never makes a worktree the pull request's.
    const head = git("rev-parse", "HEAD");
    const ahead = pr.head.sha !== head && spawnSync("git", ["-C", top, "merge-base", "--is-ancestor", pr.head.sha, head]).status === 0;
    judged = repo === own && pr.head.ref === branch && ahead
      ? await local(repo, flags.title || pr.title, pr.base.ref, ["--pr", String(it.num)])
      : await check([it.key, "--title", flags.title || pr.title]);
    request = { path: `/repos/${repo}/pulls/${it.num}`, method: "PATCH", body: { body, ...(flags.title ? { title: flags.title } : {}) } };
  }
  if (judged !== EXIT.OK) {
    err(`pr ${verb}: the description breaks what the gate decides before its model, so nothing was sent`);
    return judged;
  }
  const res = await ghJson<{ html_url: string }>(request.path, { method: request.method, body: request.body });
  out(res.html_url);
  return EXIT.OK;
}

async function prCheckPush(url: string, out: (s: string) => void, err: (s: string) => void): Promise<number> {
  beforeTheGate();
  const repo = githubRepo(url);
  if (!repo) {
    out(`pr-check: ${url || "the remote"} is not a GitHub repository — nothing to judge`);
    return EXIT.OK;
  }
  const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const headSha = execFileSync("git", ["-C", top, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  let rc: number = EXIT.OK;
  for (const line of readFileSync(0, "utf8").split("\n")) {
    const [, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/);
    if (!remoteRef?.startsWith("refs/heads/") || /^0+$/.test(localSha ?? "")) continue;
    const branch = remoteRef.slice("refs/heads/".length);
    const pr = await openPullOf(repo, branch);
    if (!pr) {
      // After this push nobody may amend these commits, so who signs them is judged now.
      const signed = await signatureProblems(top, { pushed: remoteSha ?? null, tip: localSha });
      for (const p of signed) err(`FINDING  ${p}`);
      if (signed.length) rc = Math.max(rc, EXIT.FINDING);
      out(`pr-check: ${branch} has no open pull request on ${repo} — nothing else to judge before pr create`);
      continue;
    }
    if (localSha !== headSha) {
      err(`pr-check: the push sends ${localSha} for ${branch}, and the worktree's HEAD is ${headSha} — push the branch from the worktree that holds it, so the diff judged is the diff pushed`);
      rc = EXIT.USAGE;
      continue;
    }
    const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "pr-check-push-"));
    try {
      const file = join(dir, "body.md");
      // The gate takes a platform's notice off GitHub's text before it judges it, but only after this push.
      writeFileSync(file, ownText(pr.body));
      out(`pr-check: ${repo}#${pr.number} — the pushed commits against its live description`);
      const r = await cmdPrCheck(["--body-file", file, "--repo", repo, "--worktree", top, "--title", pr.title, "--base", `origin/${pr.base.ref}`, "--pr", String(pr.number)], out, err);
      rc = Math.max(rc, r);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return rc;
}

/** The repository that holds the rules. */
const UMBRELLA = "opencharly/opencharly";

/** The files a pull request changes, as GitHub lists them. */
async function pullFiles(repo: string, num: number): Promise<DiffFile[]> {
  const files: DiffFile[] = [];
  for (let page = 1; ; page++) {
    const part = await ghJson<Array<DiffFile & { status: string; previous_filename?: string }>>(`/repos/${repo}/pulls/${num}/files?per_page=100&page=${page}`);
    files.push(...part.map((f) => ({ filename: f.filename, ...(f.status === "renamed" ? { from: f.previous_filename } : {}), additions: f.additions, deletions: f.deletions, patch: f.patch })));
    if (part.length < 100) return files;
  }
}

async function cmdRules(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv);
  onlyFlags(flags, COMMAND_FLAGS["rules"]);
  if (pos.length !== 1 || !flags.out) throw new UsageError("rules: name one pull request and --out <dir>");
  const it = items(pos)[0];
  // With no account to look for, "not signed off" would be a guess stated as a fact.
  const keepers = keeperSet(process.env.AI_REVIEW_MAINTAINER ?? "");
  if (!keepers.length) throw new UsageError("rules: AI_REVIEW_MAINTAINER lists no account, so whether the keeper signed the head off cannot be read");
  if (existsSync(flags.out) && readdirSync(flags.out).length) throw new UsageError(`rules: ${flags.out} is not empty, and a file left there reads as a rule`);
  const pull = await ghJson<{ body: string | null; base: { repo: { full_name: string; default_branch: string } }; head: { sha: string } }>(`/repos/${it.owner}/${it.repo}/pulls/${it.num}`);
  const repo = pull.base.repo.full_name; // as GitHub spells it, whatever the caller typed
  const body = flags["body-file"] ? readFileSync(flags["body-file"], "utf8") : (pull.body ?? "");
  const cited = citedIds(body);
  const wholeDesign = repo === UMBRELLA && isDesignChange(await pullFiles(repo, it.num));
  const { sha } = await ghJson<{ sha: string }>(`/repos/${UMBRELLA}/commits/${encodeURIComponent(flags.ref ?? "main")}`);
  const at = (path: string) => fileAt(UMBRELLA, path, sha);
  const write = (name: string, text: string) => {
    const path = resolve(flags.out, name);
    writeFileSync(path, text);
    return { path, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") };
  };
  const prompt = await at(RULES_PROMPT);
  if (prompt.trim() === "") throw new Error(`${RULES_PROMPT} is empty`);
  const thread = await readThread(it);
  if (!thread) throw new Error(`${it.key} could not be read`);
  const approval = keeperApproval(postsOf(thread), pull.head.sha, keepers);
  const parts: Array<[string, string]> = [];
  for (const row of contextRows(await at(RULES_TABLE))) {
    const own = row.path.startsWith("<repository>/") ? row.path.slice("<repository>/".length) : null;
    if (own !== null && repo === UMBRELLA) continue; // its own AGENTS.md is the first file already
    let text: string;
    try {
      text = own === null ? await at(row.path) : await fileAt(repo, own, pull.base.repo.default_branch);
    } catch (e) {
      if (own !== null && e instanceof GhError && e.status === 404) continue; // a repository may have no rules of its own
      throw e;
    }
    parts.push([row.file, takeRow(row, text, cited, wholeDesign)]);
  }
  // Written once every part is there, so a failure leaves nothing a caller could take for the rules.
  mkdirSync(flags.out, { recursive: true });
  const files = parts.map(([name, text]) => write(name, text));
  out(JSON.stringify({ rules: `${UMBRELLA}@${sha}`, prompt: write("prompt.md", prompt.trimEnd() + "\n" + signOffNote(pull.head.sha, approval)), files, reference_bytes: files.reduce((n, f) => n + f.bytes, 0) }));
  return EXIT.OK;
}

/** What GitHub has of the branch checked out in `worktree`, or null. */
async function pushedTip(repo: string, worktree: string): Promise<string | null> {
  const branch = execFileSync("git", ["-C", worktree, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8" }).trim();
  if (branch === "HEAD") return null;
  return await branchTip(repo, branch);
}

/** Who signs the commits that GitHub does not have yet, judged for an agent session: a person's commits are left alone. */
const signatureProblems = async (worktree: string, range: Parameters<typeof commitProblems>[1]): Promise<string[]> =>
  harnessSession(process.env).session ? await commitProblems(worktree, range) : [];

async function cmdPrCheck(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["json", "push"]);
  onlyFlags(flags, COMMAND_FLAGS["pr-check"]);
  if (flags.push === "1") return await prCheckPush(pos[0] ?? "", out, err);
  // Before the first push there is no pull request: the description, the repository
  // and the worktree whose committed diff it describes are named instead.
  const local = pos.length === 0;
  if (local && !(flags["body-file"] && flags.repo && flags.worktree && flags.title)) {
    throw new UsageError("pr-check: name a pull request, or --body-file, --repo, --worktree and --title for one not yet opened");
  }
  const it = local ? null : items(pos)[0];
  let repo = it ? `${it.owner}/${it.repo}` : flags.repo;
  const pr = it ? await readThread(it) : null;
  // An update round names its open pull request: its thread is judged as the gate judges it, so an
  // ASK or BLOCK addressed to the author with no ANSWER holds the push. A thread that cannot be read
  // fails the check rather than passing it.
  const roundKey = !it && flags.pr ? parseItem(`${repo}#${flags.pr}`) : null;
  const round = roundKey ? await readThread(roundKey) : null;
  if (roundKey && !round) throw new Error(`${roundKey.key} could not be read`);
  if (it && (!pr || !pr.isPr)) throw new UsageError(`${it.key} is not a pull request`);
  const opened = it ? await ghJson<{ head: { sha: string }; title: string; body: string | null; base: { repo: { full_name: string; default_branch: string } } }>(`/repos/${repo}/pulls/${it.num}`) : null;
  if (opened) repo = opened.base.repo.full_name; // as GitHub spells it: the guarded paths are named by it
  const pushed = roundKey ? (await ghJson<{ head: { sha: string } }>(`/repos/${repo}/pulls/${roundKey.num}`)).head.sha : null;
  const head = opened ? opened.head.sha : execFileSync("git", ["-C", flags.worktree, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const title = flags.title ?? opened!.title;
  const files = it ? await pullFiles(repo, it.num) : localDiff(flags.worktree, flags.base ?? "origin/main");
  // A gitlink move's tier class is the producer's diff between the two commits: documentation when
  // every file it changed is documentation, code otherwise or when that diff cannot be read.
  const producerReader = {
    file: (r: string, p: string, ref: string) => fileAt(r, p, ref),
    compare: async (producer: string, old: string, next: string) =>
      (await ghJson<{ files?: Array<{ filename: string; patch?: string }> }>(`/repos/${producer}/compare/${old}...${next}`)).files ?? [],
  };
  for (const f of files) {
    const move = gitlinkMove(f);
    if (!move) continue;
    f.producerDoc = it
      ? await remoteProducerDocs(producerReader, repo, head, f.filename, move)
      : localProducerDocs(flags.worktree, f.filename, move) === true;
  }
  // The design every change is judged against is `main`'s, or the commit of it the gate names (--ref).
  // A design change cites the rows `main` has and takes the one-line form for the ones it adds.
  // The repository's own DESIGN.md, from its default branch, holds the rules of the word that it serves.
  const ownText = async (path: string) => {
    try { return await fileAt(repo, path, opened?.base.repo.default_branch ?? "HEAD"); }
    catch (e) { if (e instanceof GhError && e.status === 404) return null; throw e; }
  };
  const ownMain = new Map<string, string>();
  for (const path of ["AGENTS.md", "DESIGN.md"]) {
    const text = repo === UMBRELLA ? "" : await ownText(path); // the umbrella's are the ones everybody is given
    if (text !== null) ownMain.set(path, text);
  }
  const design = [await fileAt(UMBRELLA, "DESIGN.md", flags.ref ?? "main"), ownMain.get("DESIGN.md") ?? ""].join("\n\n");
  // The issue is the one the description's `## Issue` names, by `Closes` or `Implements`.
  const bodyText = flags["body-file"] ? readFileSync(flags["body-file"], "utf8") : (opened!.body ?? "");
  const named = implementedIssue(bodyText);
  const namedKey = named ? parseItem(named) : null;
  const issue = namedKey ? await readThread(namedKey) : null;
  const dependencies: PrFacts["dependencies"] = {};
  const cue = pinnedCue();
  const schema = new URL("../../HOP.cue", import.meta.url).pathname;
  const exported = (expr: string) => JSON.parse(execFileSync(cue, ["export", schema, "-e", expr, "--out", "json"], { encoding: "utf8" }));
  const sections = [...exported("pullRequestTemplate"), ...exported("profile.descriptionSections")]
    .filter((s: { required: boolean }) => s.required)
    .map((s: { heading: string }) => s.heading);
  const lines: PrFacts["lines"] = exported("profile.descriptionLines");
  const footer: string = exported("prFooter");
  const breaking: PrFacts["breaking"] = exported("breakingChange");
  // The keeper's sign-off (C12) is decided where the keeper set is configured: the gate passes the org
  // variable AI_REVIEW_MAINTAINER, and an opened pull request has a head to sign. An author's run before
  // the keeper has signed is not refused for it; it is told the sign-off is due.
  const guarded = guardedFiles(repo, files).length > 0;
  const keeperVar = process.env.AI_REVIEW_MAINTAINER;
  const keepers = it && keeperVar !== undefined ? keeperSet(keeperVar) : null;
  if (guarded && keepers === null) {
    err(`pr-check: this change is guarded — it lands only with the keeper's ANSWER approves naming its head; the gate decides that (C12) once the head is pushed`);
  }
  // Each filed issue, with its labels: a missing issue is a finding, any other failed read fails the check.
  const filed: PrFacts["filed"] = [];
  for (const key of filedKeys(bodyText)) {
    const k = parseItem(key)!;
    try {
      const got = await ghJson<{ labels: Array<{ name: string }> }>(`/repos/${k.owner}/${k.repo}/issues/${k.num}`);
      filed.push({ key, labels: got.labels.map((l) => l.name) });
    } catch (e) {
      if (e instanceof GhError && e.status === 404) filed.push({ key, labels: null });
      else throw e;
    }
  }
  const atHead = async (rel: string) => {
    if (!it) return spawnSync("git", ["-C", flags.worktree, "cat-file", "-e", `${head}:${rel}`]).status === 0;
    try { await ghJson(`/repos/${repo}/contents/${rel}?ref=${encodeURIComponent(head)}`); return true; }
    catch (e) { if (e instanceof GhError && e.status === 404) return false; throw e; }
  };
  const ownHead: string[] = [];
  for (const path of ["AGENTS.md", "DESIGN.md"]) if (await atHead(path)) ownHead.push(path);
  // What the code uses at the head: the modules of its go.mod files, and every address in a line that it adds.
  const archivedUsed = async (): Promise<string[]> => {
    const org = repo.split("/")[0];
    const paths = it
      ? (await ghJson<{ tree: Array<{ path: string }> }>(`/repos/${repo}/git/trees/${head}?recursive=1`)).tree.map((e) => e.path)
      : execFileSync("git", ["-C", flags.worktree, "ls-tree", "-r", "--name-only", head], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n");
    const texts = [addedCode(files)];
    for (const p of paths.filter((x) => /(^|\/)go\.mod$/.test(x)))
      texts.push(it ? await fileAt(repo, p, head) : execFileSync("git", ["-C", flags.worktree, "show", `${head}:${p}`], { encoding: "utf8" }));
    const gone: string[] = [];
    for (const name of namedRepos(org, texts.join("\n"))) {
      if (`${org}/${name}` === repo) continue;
      try { if ((await ghJson<{ archived: boolean }>(`/repos/${org}/${name}`)).archived) gone.push(`${org}/${name}`); }
      catch (e) { if (!(e instanceof GhError && e.status === 404)) throw e; } // an address that leads nowhere, such as an example
    }
    return gone;
  };
  const facts: PrFacts = {
    repo,
    ownTexts: { main: [...ownMain.keys()], head: ownHead },
    archived: changesCode(files) ? await archivedUsed() : [],
    head,
    filed,
    keepers,
    pushed,
    body: bodyText,
    files,
    design,
    issue: issue ? { key: issue.key, body: issue.body, posts: postsOf(issue) } : null,
    prPosts: pr ? postsOf(pr) : round ? postsOf(round) : [],
    dependencies,
    sections,
    lines,
    title,
    footer,
    breaking,
  };
  if (issue) {
    const plan = postsOf(issue).filter((p) => p.msg?.verb === "PLAN").pop();
    for (const m of String(plan?.msg?.body ?? "").matchAll(/^Depends on: (\S+#\d+)/gm)) {
      const dep = parseItem(m[1]);
      const t = dep ? await readThread(dep) : null;
      if (!t) throw new Error(`the PLAN's dependency ${m[1]} could not be read`);
      dependencies[t.key] = postsOf(t);
    }
  }
  // The guidance pages the change touches, judged by the same facts `charly task verify` decides.
  const touched = files.map((f) => f.filename);
  const readAtHead = async (rel: string) =>
    it ? fileAt(repo, rel, head) : execFileSync("git", ["-C", flags.worktree, "show", `${head}:${rel}`], { encoding: "utf8", maxBuffer: 1 << 26 });
  // A pull request of the umbrella that changes the tools may add a command and the text that names it, so its
  // pages are judged by the table of its head. Every other change is judged by the table of these tools.
  const commands = repo === UMBRELLA && touched.includes(CLI_FILE) ? commandFlagsOf(await readAtHead(CLI_FILE)) : COMMAND_FLAGS;
  const guidance = await guidanceProblems(touched, readAtHead, atHead, commands, repo === UMBRELLA);
  // The rules every review of the org is judged by are the umbrella's: a change must leave them whole.
  if (repo === UMBRELLA) {
    const onHead = async (path: string) => ((await atHead(path)) ? readAtHead(path) : null);
    const onMain = async (path: string) => {
      try { return await fileAt(UMBRELLA, path, flags.ref ?? "main"); }
      catch (e) { if (e instanceof GhError && e.status === 404) return null; throw e; }
    };
    guidance.push(...(await rulesProblems(pathsOf(files), onHead, onMain)).map((what) => `C1: ${what}`));
  }
  const signed = it ? [] : await signatureProblems(flags.worktree, { base: flags.base ?? "origin/main", pushed: pushed ?? (await pushedTip(repo, flags.worktree)) });
  const problems = [...prProblems(facts, cueVet(cue, schema)), ...signed, ...guidance];
  const what = it ? it.key : flags.pr ? `${repo}#${flags.pr} (update round: the commits about to be pushed)` : `${repo} (not yet opened)`;
  // An approval still awaited is a state of the check and never a finding: the change has no defect.
  const { awaited } = signOff(facts);
  // The gate's form: the facts its BLOCK is written from, so it parses no text of its own.
  if (flags.json === "1") {
    out(JSON.stringify({ item: what, head, author: descriptionAuthor(bodyText), findings: problems.map(asFinding), awaited }));
    return problems.length ? EXIT.FINDING : awaited ? EXIT.AWAITED : EXIT.OK;
  }
  for (const p of problems) out(`FINDING  ${p}`);
  if (awaited) out(`AWAITED  ${awaited}`);
  if (problems.length) {
    err(`pr-check: ${problems.length} finding(s) on ${what} at ${head}`);
    return EXIT.FINDING;
  }
  if (awaited) return EXIT.AWAITED;
  out(`pr-check: OK — ${what} at ${head}`);
  return EXIT.OK;
}

async function cmdStatus(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv);
  onlyFlags(flags, COMMAND_FLAGS["status"]);
  const its = items(pos);
  const snaps = await batchSnapshot(its, { workflow: flags.workflow ?? DEFAULT_WORKFLOW, check: flags.check ?? DEFAULT_CHECK });
  for (const it of its) {
    const s = snaps.get(it.key);
    if (!s) continue;
    const run = s.checkRunId ? `${s.checkStatus}${s.checkConclusion ? "/" + s.checkConclusion : ""}` : "none";
    out(`STATUS   ${it.key}  ${stateSummary(s)}  check=${run}  head=${s.headOid.slice(0, 12) || "-"}  ${armReport(it, s).split("  ").at(-1)}`);
  }
  return EXIT.OK;
}

// --- session controls -----------------------------------------------------------------------

/** How long a session control waits for the end of its input: half of the time a hook may take. */
const INPUT_DEADLINE_MS = 30_000;

/**
 * The JSON a hook sends on stdin, read to its end: on a loaded host it arrives late. A terminal, no
 * input and invalid JSON give an empty object; an input that does not end by the deadline is an error.
 */
async function readStdinJson(): Promise<Record<string, unknown>> {
  if (process.stdin.isTTY) return {};
  const deadline = Number(process.env.GH_INPUT_DEADLINE_MS || INPUT_DEADLINE_MS);
  let late: NodeJS.Timeout | undefined;
  const text = await Promise.race([
    readText(process.stdin),
    new Promise<never>((_, reject) => {
      late = setTimeout(() => {
        process.stdin.destroy();
        reject(new UsageError(`session: the input on stdin did not end within ${deadline} ms — end it, or give an empty one with </dev/null`));
      }, deadline);
    }),
  ]).finally(() => clearTimeout(late));
  try {
    return text.trim() ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The harness's per-user temp root, `<tmp>/claude-<uid>` (`CLAUDE_CODE_TMPDIR` moves `<tmp>`). */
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

/** The kinds of obligation that stop a session from ending its turn while due. */
const STOPS = new Set(["ask", "relinquish", "block", "close", "branch", "claimable", "reserved-lapsed"]);

/**
 * `session start` — what the session owns and what is due, so a fresh, resumed or compacted
 * session reads its threads first (HOP.md rule 11). Always exit 0: it informs.
 * `session stop` — the stop control. A session may end its turn only when nothing it owns is
 * unwatched and nothing is due; otherwise exit 2 with the one command to run. A hook's JSON on
 * stdin supplies the session id; a stop that is already this control's result is allowed, so
 * it cannot loop; GitHub being unreachable never traps a session. GitHub refusing the requests, or
 * one of the session's threads, exits 2 with the cause to repair: nothing was checked there.
 * `session end` — removes the ending session's own scratch directory. Never reads GitHub.
 * `session scratch` — reports a scratch directory over `--over` bytes as a hook JSON line.
 */
async function cmdSession(argv: string[], out: (s: string) => void, err: (s: string) => void): Promise<number> {
  const [action, ...rest] = argv;
  const { flags, pos } = parseArgs(rest);
  onlyFlags(flags, COMMAND_FLAGS["session"]);
  if (pos.length || !["start", "stop", "end", "scratch"].includes(action)) throw new UsageError("session takes start | stop | end | scratch");
  const hook = await readStdinJson();
  if (!flags.session && typeof hook.session_id === "string") flags.session = hook.session_id;
  if (action === "scratch") {
    const over = flags.over === undefined ? SCRATCH_REPORT_BYTES : Number(flags.over);
    if (!Number.isSafeInteger(over) || over < 0) throw new UsageError("session scratch --over takes a byte count");
    const dir = sessionScratchDir(flags.session ?? "");
    const bytes = dir ? treeBytes(dir) : 0;
    if (!dir || bytes <= over) return EXIT.OK;
    const gib = (n: number) => (n / 1024 ** 3).toFixed(1);
    out(JSON.stringify({
      systemMessage: `session scratch: ${dir} holds ${gib(bytes)} GiB (over ${gib(over)} GiB). Large artifacts — clones, binaries, rootfs and build trees — belong on disk under /var/tmp/<slug>/, and merged work's scratch is deleted (/charly-internals:session, Command hygiene).`,
    }));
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
  let state;
  try {
    state = await readDue(flags, me, err, { once: true });
  } catch (e: any) {
    if (e instanceof UsageError) throw e;
    const why = `session: GitHub could not be read (${e?.message ?? e}) — the check did not run`;
    // An outage or a rate limit passes, and never holds a session. A refusal stays until somebody repairs its
    // cause, and while it stands nothing of the work loop is checked: that is a finding, not a reason to stop.
    if (!refusedByGitHub(e)) {
      out(why);
      return EXIT.OK;
    }
    const finding = `${why}. GitHub refused the request, so this session sees no ASK, no BLOCK and no claim of its own. Find the cause and repair it before other work (AGENTS.md, C1)`;
    if (action === "start" || hook.stop_hook_active === true) {
      out(finding);
      return EXIT.OK;
    }
    err(finding);
    return EXIT.BLOCK;
  }
  const slug = me.agent ? ` --agent ${me.agent}` : "";
  if (action === "start") {
    for (const line of notRead(state)) out(line);
    if (state.unread.length) out(`what these threads ask of this session is not known: ${GIVE_ACCESS}`);
    else if (state.owned.length === 0) out("session: nothing to watch on GitHub — there is nothing to wait for: take the next ready issue of the work order (node scripts/gh/cli.ts worklist --capable), or, when it lists none, `announce available` and arm the watcher");
    for (const o of state.owned) out(`OWNED  ${o.key}  ${o.why.join("+")}  ${o.title}`);
    for (const d of state.dues) out(dueLine(d, state.now));
    if (state.dues.length) out(`read each thread in full before any other work (HOP.md rule 11); answer what is asked of you`);
    if (state.owned.length) out(`arm the watcher: node scripts/gh/cli.ts watch --owned${slug}`);
    return EXIT.OK;
  }
  if (hook.stop_hook_active === true) return EXIT.OK;
  const problems: string[] = [];
  const due = state.dues.filter((d) => STOPS.has(d.kind) && d.at <= state.now);
  if (due.length) problems.push(`${due.length} thing(s) are due — node scripts/gh/cli.ts due${slug}:\n${due.map((d) => `  ${dueLine(d, state.now)}`).join("\n")}`);
  if (state.owned.length) {
    const missing = unwatchedOf(state.owned, me);
    if (missing.length) {
      problems.push(`${missing.length} owned item(s) are not watched (${missing.map((m) => m.key).join(", ")}) — arm the watcher as a background command: node scripts/gh/cli.ts watch --owned${slug}`);
    }
  }
  if (state.unread.length) problems.push(`${state.unread.length} thread(s) of this session could not be read — ${GIVE_ACCESS}:\n${notRead(state).map((l) => `  ${l}`).join("\n")}`);
  if (problems.length === 0) return EXIT.OK;
  err("The session may not stop yet (AGENTS.md, The work loop):");
  for (const p of problems) err(`- ${p}`);
  return EXIT.BLOCK;
}

// --- grid -----------------------------------------------------------------------------------

/** `grid [--wave YYYY-Www | --since D --until D] [--json]` — DGM.md §5. */
async function cmdGrid(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["json"]);
  onlyFlags(flags, COMMAND_FLAGS["grid"]);
  if (pos.length) throw new UsageError(`grid takes no positional argument (got '${pos[0]}')`);
  let since: string;
  let until: string;
  if (flags.since !== undefined || flags.until !== undefined) {
    if (flags.since === undefined || flags.until === undefined) throw new UsageError("grid --since and --until go together");
    since = utcInstant(flags.since);
    until = utcInstant(flags.until);
  } else if (flags.wave !== undefined) {
    ({ since, until } = isoWeek(flags.wave));
  } else {
    ({ since, until } = currentWave());
  }
  const { summary } = await readGrid({ since, until, root: process.cwd() });
  if (flags.json === "1") {
    out(JSON.stringify(summary, null, 2));
    return EXIT.OK;
  }
  out(`wave ${summary.since} .. ${summary.until} — ${summary.repos} pinned repositories, ${summary.issues} issues filed`);
  for (const [cell, c] of Object.entries(summary.cells).sort(([a], [b]) => a.localeCompare(b))) {
    out(`  ${cell.padEnd(30)} d=${String(c.d).padStart(3)}  s=${String(c.s).padStart(3)}  ${(c.s / c.d).toFixed(2)}`);
  }
  out(
    `populated ${summary.populated}  coverage ${summary.coverage}  width ${summary.width}  clean ${summary.clean}/${summary.served} = ${summary.cleanRate}`,
  );
  return EXIT.OK;
}

/** A date or an instant, as an ISO instant in UTC. */
function utcInstant(v: string): string {
  const full = /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00Z` : v;
  if (Number.isNaN(Date.parse(full))) throw new UsageError(`not a date or instant: '${v}'`);
  return new Date(full).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** One ISO week in UTC (`YYYY-Www`), as its Monday 00:00Z .. the next Monday 00:00Z. */
function isoWeek(v: string): { since: string; until: string } {
  const m = /^(\d{4})-W(\d{2})$/.exec(v);
  if (!m) throw new UsageError(`--wave needs YYYY-Www (got '${v}')`);
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week < 1 || week > 53) throw new UsageError(`--wave week out of range: '${v}'`);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dow = (jan4.getUTCDay() + 6) % 7;
  const mondayW1 = new Date(jan4.getTime() - dow * 86400000);
  const monday = new Date(mondayW1.getTime() + (week - 1) * 7 * 86400000);
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  return { since: iso(monday), until: iso(new Date(monday.getTime() + 7 * 86400000)) };
}


// --- check ----------------------------------------------------------------------------------

/**
 * One run of the check for new HOP messages and pull request progress, for a harness that cannot
 * keep `watch` as a managed background command. It prints one JSON object and keeps its state per
 * slug (lib/check.ts).
 */
async function cmdCheck(argv: string[], out: (s: string) => void): Promise<number> {
  const { flags, pos } = parseArgs(argv, ["reconcile", "dry-run"]);
  onlyFlags(flags, COMMAND_FLAGS["check"]);
  if (pos.length) throw new UsageError(`check takes no positional argument (got '${pos[0]}')`);
  const me = requireMe(flags);
  if (!me.agent) throw new UsageError("check needs the session's slug — pass --agent <slug>");
  const interval = flags.interval === undefined ? undefined : Number(flags.interval);
  if (interval !== undefined && !(interval > 0)) throw new UsageError("check --interval takes a number of minutes above 0");
  const { code, result } = await runCheck({
    agent: me.agent,
    hive: flags.hive,
    repo: flags.repo,
    state: flags.state,
    intervalMin: interval,
    reconcile: flags.reconcile === "1",
    dryRun: flags["dry-run"] === "1",
  });
  out(JSON.stringify(result, null, 2));
  return code;
}

// --- main -----------------------------------------------------------------------------------

/** Run the CLI; returns the exit code. */
export async function main(
  argv: string[],
  out: (s: string) => void = (s) => process.stdout.write(s + "\n"),
  err: (s: string) => void = (s) => process.stderr.write(s + "\n"),
): Promise<number> {
  const [cmd, ...rest] = argv;
  try {
    switch (cmd) {
      case "comment":
        return await cmdComment(rest, out);
      case "issue":
        return await cmdIssue(rest, out);
      case "header":
        return await cmdHeader(rest, out, err);
      case "build":
        return cmdBuild(rest, out);
      case "parse":
        return cmdParse(rest, out);
      case "slug":
        return cmdSlug(rest, out);
      case "announce":
        return await cmdAnnounce(rest, out);
      case "members":
        return await cmdMembers(rest, out);
      case "due":
        return await cmdDue(rest, out, err);
      case "check":
        return await cmdCheck(rest, out);
      case "worklist":
        return await cmdWorklist(rest, out, err);
      case "watch":
        return await cmdWatch(rest, out, err);
      case "status":
        return await cmdStatus(rest, out);
      case "pr-check":
        return await cmdPrCheck(rest, out, err);
      case "pr":
        return await cmdPr(rest, out, err);
      case "rules":
        return await cmdRules(rest, out);
      case "profile":
        return await cmdProfile(rest, out);
      case "session":
        return await cmdSession(rest, out, err);
      case "grid":
        return await cmdGrid(rest, out);
      case "-h":
      case "--help":
      case "help":
        out(usage());
        return EXIT.OK;
      default:
        err(usage());
        err(`gh: unknown command '${cmd ?? ""}' — comment | issue | header | build | parse | slug | announce | members | due | check | worklist | watch | status | pr-check | pr | rules | profile | session | grid`);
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
  // Node's fetch takes the environment's proxy only when Node was started to do so. The process
  // replaces itself, so its id, its signals and its output stay the caller's.
  if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.execArgv.includes("--use-env-proxy")) {
    process.execve!(process.execPath, [process.execPath, "--use-env-proxy", "--disable-warning=UNDICI-EHPA", ...process.execArgv, ...process.argv.slice(1)]);
  }
  // A pipe takes its output asynchronously, and process.exit drops what it has not taken: both
  // streams drain first, so a reader gets every byte under the command's own exit code.
  main(process.argv.slice(2)).then((code) => process.stdout.write("", () => process.stderr.write("", () => process.exit(code))));
}
