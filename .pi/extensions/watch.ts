/**
 * watch.ts — pi's WAKE BINDING for the harness-neutral watcher tooling.
 *
 * WHY IT EXISTS. A pi session is woken ONLY when a tool call returns. It has no
 * background-completion notification and no subagent (the `pi-subagents` package is
 * deliberately not installed), so a long wait — a PR's `charly/pr-validator` verdict, a
 * reviewer's BLOCK comment, a 40-minute C11 bed, an issue reply — is either hand-polled
 * (the C5 band-aid) or dropped. The sibling harnesses bind a watcher (opencode's
 * `pr-watch.ts` + `ctx.session.synthetic`); pi has nothing. This extension is that binding.
 *
 * IT IS DELIBERATELY THIN (C4). It contains NO watching logic: it SPAWNS the umbrella's
 * ONE watcher CLI and turns each line it prints into a user turn. All the real behaviour —
 * the verdict, the poll floor, the single-instance lock, the rate-limit back-off, the stall
 * alarm, the exit codes — lives in the shared tools every harness uses
 * (opencharly/opencharly#1140):
 *
 *   - `scripts/gh/cli.ts watch`             — PRs + issues (`scripts/gh/lib/watch.ts`)
 *   - `scripts/check-bed-watch.sh`           — C11 check beds (this repo's bed surface)
 *
 * WAKE DELIVERY. The watcher prints one line per event and exits.
 * `pi.sendUserMessage(text, {deliverAs:"followUp"})` delivers that line as a USER TURN, so
 * the agent acts on it in a fresh turn — the pi equivalent of opencode's
 * `ctx.session.synthetic`. The agent's own re-arm is
 * replaced by the extension re-arming the one-shot watcher on its exit (the re-arm
 * invariant, `.agents/skills/coordination/references/watch.md`).
 *
 * AUTO-ARM. On `session_start` the extension arms the watcher over two sets: what the session
 * OWNS on GitHub, derived by the engine (`watch --owned`) when the work slug is known
 * (`COORD_AGENT`), and the explicit items of `.pi/watch.items` (comment-only by default).
 * With no slug and no item it is INERT. C11 beds are
 * launched explicitly through the `watch_arm` tool — never auto-launched, because running a
 * `disposable: true` bed is a deliberate, evidence-producing act.
 *
 * `session_shutdown` kills every child (idempotent), so no watcher outlives the session.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Type } from "typebox";
import { STATE_EVENTS, parseItemsFile } from "../../scripts/gh/lib/watch.ts";

// ── the neutral tooling this binding drives (relative to the project root) ─────
/** The ONE GitHub watcher CLI (harness-neutral; this repo's `scripts/gh/`). */
const GH_WATCH_REL = "scripts/gh/cli.ts";
/** The C11 bed runner/reporter (harness-neutral; this repo's `scripts/`). */
const BED_WATCH_REL = "scripts/check-bed-watch.sh";
/** The pi GitHub watch list (comment-only = inert). */
const ITEMS_REL = ".pi/watch.items";

/** The watcher's poll interval and stall window (the watcher refuses a sub-300s interval). */
const INTERVAL = "300";
const STALL_MIN = "60";
// The delivered event set is the ENGINE's default — every event — so this binding passes no
// `--events`: a list kept here is the second copy that silently missed every event the engine
// gained after it was written (it never learned `merge`, `checks` or `landing`).

/** A child that exits this fast without printing a line is a FAILURE, not a quiet watch. */
const FAST_FAIL_MS = 5000;
/** Consecutive immediate failures tolerated before the binding gives up (no blind retry). */
const MAX_FAST_FAILURES = 3;

// ── module state ──────────────────────────────────────────────────────────────
let projectRoot = "";
let latestCtx: any = null;
let stopping = false;

interface GhState {
  proc: ChildProcess | null;
  /**
   * ARM GENERATION — bumped on every arm (and BEFORE a restart kills the running one). An exit
   * from a superseded generation says nothing about the current arm and is ignored. Without it,
   * the exit handler of an already-stopped child cleared the LIVE arm's slot, counted the
   * deliberate SIGTERM as an immediate failure, and re-armed a DUPLICATE — whose
   * `watch_lock --takeover` then TERMed the live watcher (silent exit 143: no stdout, no stderr)
   * → three “fast failures” in a row → `WATCHER FATAL … last stderr: (none)`, the re-arm loop
   * stopped for good, and a stray watcher kept holding the lock.
   */
  gen: number;
  items: string[];
  /**
   * Items whose STATE event fired — never re-armed until a restart (`watch_arm` with
   * `action: "restart"`). A state event fires from the arm baseline (`runWatch` checks it
   * before anything else, and `--no-arm-wake` does not suppress it), so re-arming an item still
   * in that state re-fires it at once: a hot-loop of wakes and API requests. WHICH events are
   * state events is the engine's own `STATE_EVENTS`; this binding names none of them, because a
   * hand-kept list misses every state event the engine gains after it was written. */
  retired: Set<string>;
  fastFailures: number;
  startedAt: number;
  lastErr: string;
  /**
   * The last NEEDS-YOU line delivered. A re-arm passes --no-arm-wake, so an item that already
   * needs the session is reported only on the watcher's stderr; the line is delivered as a turn
   * when it changes, never again for the same set (no re-arm loop).
   */
  lastNeeds: string;
  rearmTimer: ReturnType<typeof setTimeout> | null;
}
const gh: GhState = {
  proc: null,
  gen: 0,
  items: [],
  retired: new Set(),
  fastFailures: 0,
  startedAt: 0,
  lastErr: "",
  lastNeeds: "",
  rearmTimer: null,
};

interface BedRun {
  bed: string;
  proc: ChildProcess;
  sawLine: boolean;
}
const beds = new Map<string, BedRun>();

// ── pure helpers (asserted statically by scripts/check-pi-watch.mjs) ───────────

/** The event token of a watcher line (`MERGED`, `COMMENT`, …), upper-cased. */
export function watcherEvent(line: string): string {
  return (line.trim().split(/\s+/)[0] ?? "").toUpperCase();
}

/** The item token of a watcher line (`owner/repo#num`), or "". */
export function watcherItem(line: string): string {
  return line.trim().split(/\s+/)[1] ?? "";
}

// ── delivery + child plumbing ─────────────────────────────────────────────────

/** Deliver one watcher line as a user turn (the pi wake primitive). */
function deliver(pi: ExtensionAPI, text: string): void {
  try {
    const idle = latestCtx && typeof latestCtx.isIdle === "function" ? latestCtx.isIdle() : false;
    if (idle) pi.sendUserMessage(text);
    else pi.sendUserMessage(text, { deliverAs: "followUp" });
  } catch {
    try {
      pi.sendUserMessage(text, { deliverAs: "followUp" });
    } catch {
      /* the session is gone — nothing to wake */
    }
  }
}

/** Split a child stream into lines and hand each to `onLine` (blank lines dropped). */
function readLines(stream: NodeJS.ReadableStream | null, onLine: (line: string) => void): void {
  if (!stream) return;
  let buf = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk: string) => {
    buf += chunk;
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, "");
      buf = buf.slice(idx + 1);
      if (line.trim()) onLine(line);
    }
  });
}

/** Notify in the UI when there is one; never throw. */
function note(ctx: any, msg: string): void {
  try {
    if (ctx?.hasUI) ctx.ui?.notify?.(msg, "info");
  } catch {
    /* no UI */
  }
}

/** Read `.pi/watch.items` (absent/comment-only => inert). */
async function readItems(): Promise<string[]> {
  try {
    return parseItemsFile(await readFile(join(projectRoot, ITEMS_REL), "utf8"));
  } catch {
    return [];
  }
}

// ── GitHub watcher lifecycle ───────────────────────────────────────────────────

function clearRearm(): void {
  if (gh.rearmTimer) {
    clearTimeout(gh.rearmTimer);
    gh.rearmTimer = null;
  }
}

/** Handle one watcher event line: de-duplicate STATE fires, then deliver. */
function handleGhLine(pi: ExtensionAPI, line: string): void {
  const ev = watcherEvent(line);
  const item = watcherItem(line);
  // A STATE event ends the watch for its item, exactly as the engine's own continuous loop
  // drops it (`watchStream`); the set of state events is the engine's, imported, never restated.
  //
  // NO retired-item guard here, and its absence is a MEASURED decision, not an omission
  // (opencharly/opencharly#1310). The engine's continuous loop already drops a retired item
  // (`open = open.filter(...)` in `watchStream`), and this binding's child is the ONE-SHOT `watch`
  // — `runWatch` returns a single fire, so a child prints at most one line and is gone before its
  // item could be retired behind its back. A guard here would be an unreachable arm, which
  // CONC(a) blocks and C6 removes.
  if (STATE_EVENTS.has(ev.toLowerCase())) gh.retired.add(item);
  deliver(pi, `WATCHER ${line.trim()}`);
}

/** This pi session's id — the one the footer writer uses (`ctx.sessionManager.getSessionId()`). */
function sessionId(): string {
  return String(latestCtx?.sessionManager?.getSessionId?.() ?? "").trim();
}

/** The session's work slug: with it, the engine derives the owned set itself. */
export function workSlug(env: Record<string, string | undefined> = process.env): string {
  return String(env.COORD_AGENT ?? "").trim();
}

/** Arm (or re-arm) the one-shot watcher over the owned set and the items not yet terminal. */
function armGh(pi: ExtensionAPI): void {
  if (stopping) return;
  const active = gh.items.filter((i) => !gh.retired.has(i));
  const slug = workSlug();
  if (active.length === 0 && !slug) return;

  const script = join(projectRoot, GH_WATCH_REL);
  if (!existsSync(script)) {
    note(latestCtx, `watch: ${GH_WATCH_REL} not found — this checkout predates the shared watcher`);
    return;
  }

  const args = [
    script,
    "watch",
    "--interval",
    INTERVAL,
    "--stallmin",
    STALL_MIN,
    // This session's own comments never wake it: name the session the footer writer names.
    ...(sessionId() ? ["--session", sessionId()] : []),
    // A verdict already on the head wakes the FIRST arm only; a re-arm must not re-report it.
    ...(gh.gen > 0 ? ["--no-arm-wake"] : []),
    // Everything the session owns, derived from GitHub by the engine — never a remembered list.
    ...(slug ? ["--owned", "--agent", slug] : []),
    ...active,
  ];
  const gen = ++gh.gen;
  const proc = spawn("node", args, { cwd: projectRoot, env: process.env });
  gh.proc = proc;
  gh.startedAt = Date.now();
  gh.lastErr = "";
  let sawLine = false;

  readLines(proc.stdout, (line) => {
    if (gen !== gh.gen) return; // a superseded arm never delivers
    sawLine = true;
    handleGhLine(pi, line);
  });
  readLines(proc.stderr, (line) => {
    if (gen !== gh.gen) return;
    const text = line.trim();
    if (text.startsWith("NEEDS-YOU") && text !== gh.lastNeeds) {
      gh.lastNeeds = text;
      deliver(pi, text);
      return;
    }
    gh.lastErr = text;
  });

  proc.on("error", (err) => {
    if (gen !== gh.gen) return;
    gh.lastErr = String(err);
  });
  proc.on("exit", (code) => {
    // A SUPERSEDED arm (a restart bumped the generation before killing it) is not a failure
    // and must not re-arm — its successor is already running.
    if (gen !== gh.gen) return;
    if (gh.proc === proc) gh.proc = null;
    if (stopping) return;
    // Exit 6 = the watcher could not take over the watch lock: a PEER holds it. That is the
    // single-instance guard working, never a failure of this arm (and never a FATAL) — but this
    // session's own delivery is not running, so back off and say so.
    if (code === 6) {
      note(latestCtx, "watch: another watcher holds the lock (exit 6) — retrying in 60s");
      clearRearm();
      gh.rearmTimer = setTimeout(() => armGh(pi), 60000);
      return;
    }
    // A rate limit (7) or a usage error (5) is terminal: never blind-retry it (C5).
    if (code === 7 || code === 5) {
      deliver(
        pi,
        `WATCHER FATAL — the GitHub watcher stopped (exit ${code}): ${gh.lastErr || "see stderr"}`,
      );
      return;
    }
    const fast = Date.now() - gh.startedAt < FAST_FAIL_MS && !sawLine;
    gh.fastFailures = fast ? gh.fastFailures + 1 : 0;
    if (gh.fastFailures >= MAX_FAST_FAILURES) {
      deliver(
        pi,
        `WATCHER FATAL — the GitHub watcher failed ${MAX_FAST_FAILURES} times immediately; last stderr: ${
          gh.lastErr || "(none)"
        }`,
      );
      return;
    }
    const delay = fast ? 15000 : 2000;
    clearRearm();
    gh.rearmTimer = setTimeout(() => armGh(pi), delay);
  });
}

/** Re-read the items file and (re)start the watcher from scratch. */
async function restartGh(pi: ExtensionAPI): Promise<string> {
  clearRearm();
  // Supersede the running arm BEFORE killing it. This bump is load-bearing, not decorative:
  // `armGh` may return WITHOUT arming (every item already terminal), so without it the killed
  // child's exit would still match the current generation and be counted as a fast failure.
  gh.gen++;
  if (gh.proc) {
    gh.proc.kill("SIGTERM");
    gh.proc = null;
  }
  gh.items = await readItems();
  gh.retired.clear();
  gh.fastFailures = 0;
  armGh(pi);
  const owned = workSlug() ? `everything \`${workSlug()}\` owns` : "";
  const listed = gh.items.length ? `${gh.items.length} listed item(s): ${gh.items.join(", ")}` : "";
  return owned || listed
    ? `GitHub watcher armed on ${[owned, listed].filter(Boolean).join(" and ")}`
    : `no work slug (COORD_AGENT) and ${ITEMS_REL} is empty/comment-only — no GitHub watch armed.`;
}

// ── C11 bed lifecycle (delegated to the neutral check-bed-watch.sh) ────────────

/** Launch one bed through the neutral watcher; its exit lines are delivered as wakes. */
function armBed(pi: ExtensionAPI, bed: string, timeout: number): string {
  if (beds.has(bed)) return `already watching bed '${bed}'`;
  const script = join(projectRoot, BED_WATCH_REL);
  if (!existsSync(script)) return `${BED_WATCH_REL} not found`;
  const charly = join(projectRoot, "charly", "bin", "charly");
  if (!existsSync(charly)) return `charly binary not built at ${charly}`;

  const args = [script, "--charly", charly];
  if (timeout > 0) args.push("--timeout", String(timeout));
  args.push(bed);

  const proc = spawn("bash", args, { cwd: projectRoot, env: process.env });
  const run: BedRun = { bed, proc, sawLine: false };
  beds.set(bed, run);

  readLines(proc.stdout, (line) => {
    run.sawLine = true;
    deliver(pi, `WATCHER ${line.trim()}`);
  });
  readLines(proc.stderr, () => {
    /* progress notices — the wake carries the outcome, not the chatter */
  });
  proc.on("exit", (code) => {
    beds.delete(bed);
    if (stopping) return;
    if (!run.sawLine) {
      deliver(pi, `WATCHER BED ${bed} FAILED TO REPORT (exit ${code ?? "?"})`);
    }
  });
  return `Bed '${bed}' launched; its completion line arrives as a wake.`;
}

// ── extension entry point ─────────────────────────────────────────────────────

export default function (pi: ExtensionAPI) {
  pi.on("before_agent_start", async (event, _ctx) => {
    return {
      systemPrompt:
        event.systemPrompt +
        "\n\n## Waiting (pi wake binding)\n\n" +
        "Never hand-poll and never block a turn on a long wait. The `watch` extension arms the\n" +
        "harness-neutral watcher family and delivers every event as a user turn:\n\n" +
        "- GitHub (PRs + issues): auto-armed at session start over everything the session owns (with `COORD_AGENT` set) and the items of `.pi/watch.items`.\n" +
        "- C11 beds: `watch_arm` with `action: \"bed\"` (runs `charly check run <bed>` and wakes\n" +
        "  you with its exit code + newest `summary.yml`); never run a bed inline when a wake is\n" +
        "  wanted.\n" +
        "- `watch_arm` with `action: \"status\"` shows what is armed; `\"restart\"` re-reads the\n" +
        "  items file.\n\n" +
        "In a print/json one-shot the watcher is disabled (a one-shot cannot be woken); report the\n" +
        "wait as a blocker in your final message.\n\n" +
        "An `Agent:`/`Assisted-by:` footer and the CLAIM/OWNING/... grammar still apply to any\n" +
        "coordination comment. A wake is an ADDITION to the ledger, never a reset.\n",
    };
  });

  pi.on("session_start", async (_event, ctx) => {
    projectRoot = ctx.cwd;
    latestCtx = ctx;
    stopping = false;
    // A one-shot print/json run cannot be woken: the watcher's exit is its only wake, and a
    // watcher failure delivered as a user turn makes a worker do unrequested work (S5, #1546).
    if (ctx.mode === "print" || ctx.mode === "json") return;
    gh.items = await readItems();
    if (gh.items.length > 0 || workSlug()) {
      armGh(pi);
      note(ctx, `watch: GitHub watcher armed${workSlug() ? ` on everything \`${workSlug()}\` owns` : ""}${gh.items.length ? ` and ${gh.items.length} listed item(s)` : ""}`);
    }
  });

  pi.on("session_shutdown", async () => {
    stopping = true;
    clearRearm();
    try {
      gh.proc?.kill("SIGTERM");
    } catch {
      /* already gone */
    }
    for (const run of beds.values()) {
      try {
        run.proc.kill("SIGTERM");
      } catch {
        /* already gone */
      }
    }
    beds.clear();
  });

  pi.registerTool({
    name: "watch_arm",
    label: "Arm a background watcher",
    description:
      "Arm the harness-neutral watcher tooling for this pi session and receive every " +
      "event as a user turn. `action: \"status\"` reports what is armed; `\"restart\"` re-reads " +
      "`.pi/watch.items` (GitHub PRs/issues) and re-arms; `\"bed\"` runs `charly check run <bed>` " +
      "in the background through `scripts/check-bed-watch.sh` and wakes you with its exit code " +
      "and newest summary.yml. Use it whenever you would otherwise wait for a PR, an issue " +
      "reply, a validator verdict, or an C11 bed.",
    promptSnippet: "Arm a background watcher (GitHub, or an C11 bed)",
    promptGuidelines: [
      "Whenever you must wait for a PR, an issue reply, a validator verdict, or an C11 bed, ensure a watcher is armed — never hand-poll (C5).",
      "GitHub watching is auto-armed over the session's owned set (COORD_AGENT) and .pi/watch.items; to add an item the session does not own, add it to that file (owner/repo#num) and call watch_arm action=restart.",
      "For an C11 bed, call watch_arm action=bed with the bed name instead of running `charly check run` inline — its completion arrives as a wake.",
      "A wake is an ADDITION to the ledger, never a reset; re-arm explicitly only when the wake is a STALL takeover candidate.",
    ],
    parameters: Type.Object({
      action: StringEnum(["status", "restart", "bed"] as const, {
        description: "status = report armed watchers; restart = re-read .pi/watch.items; bed = run+watch an C11 bed",
      }),
      bed: Type.Optional(Type.String({ description: "the C11 bed name (for action=bed)" })),
      timeoutSeconds: Type.Optional(
        Type.Number({ description: "per-bed deadline in seconds (action=bed; default 0=none)" }),
      ),
    }),
    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      // A one-shot run has no later turn to wake into. Refuse plainly; a silent spawn would
      // leak a watcher or deliver a failure the caller never asked to act on (S5, #1546).
      if (ctx.mode === "print" || ctx.mode === "json") {
        return {
          content: [
            {
              type: "text",
              text:
                `watch_arm: a one-shot ${ctx.mode} session cannot be woken. Report the wait ` +
                `as a blocker in your final message instead of arming a watcher.`,
            },
          ],
          details: {},
        };
      }
      const action = params.action as string;
      if (action === "restart") {
        return { content: [{ type: "text", text: await restartGh(pi) }], details: {} };
      }
      if (action === "bed") {
        const bed = (params.bed as string | undefined)?.trim();
        if (!bed) {
          return { content: [{ type: "text", text: "watch_arm: `bed` is required for action=bed" }], details: {} };
        }
        const timeout = (params.timeoutSeconds as number | undefined) ?? 0;
        return { content: [{ type: "text", text: armBed(pi, bed, timeout) }], details: {} };
      }
      // The retired set is reported as what it IS. MEASURED (opencharly/opencharly#1310): the
      // explanation of a NON-EMPTY retired set was concatenated unconditionally, so an EMPTY set —
      // already rendered as `-` — carried the same sentence, three lines above `armed: yes`. That
      // pair reads as "the arm is gone", which is how it was read: a live, healthy arm was declared
      // dead to its reader, and killed and re-armed on the strength of it.
      const retired = [...gh.retired];
      const retiredLine =
        retired.length > 0
          ? `  retired: ${retired.join(", ")} (a state event fired — not re-armed; restart to re-watch)`
          : `  retired: - (nothing retired)`;
      const lines = [
        `project:  ${projectRoot}`,
        `GitHub:   ${gh.items.length === 0 ? "inert (.pi/watch.items empty/comment-only)" : `${gh.items.length} item(s)`}`,
        `  items:  ${gh.items.join(", ") || "-"}`,
        retiredLine,
        `  armed:  ${gh.proc ? "yes (this session's arm is tracked)" : gh.rearmTimer ? "re-arm pending" : "no — this session tracks no arm"}`,
        `beds:     ${beds.size === 0 ? "none" : [...beds.keys()].join(", ")}`,
      ];
      return { content: [{ type: "text", text: lines.join("\n") }], details: {} };
    },
  });
}
