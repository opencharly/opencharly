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
 * the verdict, the poll floor, the single-instance lock, the rate-limit back-off, HOP's
 * timers (an ASK or a RELINQUISH to answer, a claim that became valid), the exit codes — lives in
 * the shared tools every harness uses:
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
 * AUTO-ARM. On `session_start` the extension arms the watcher over what the session OWNS on
 * GitHub — HOP's watch set (HOP.md rule 11), derived by the engine (`watch --owned`) from the
 * session's slug (`COORD_AGENT`, else the slug the session recorded against its pi session
 * id). A session with neither is INERT. C11 beds are
 * launched explicitly through the `watch_arm` tool — never auto-launched, because running a
 * `disposable: true` bed is a deliberate, evidence-producing act.
 *
 * `session_shutdown` kills every child (idempotent), so no watcher outlives the session.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Type } from "typebox";

// ── the neutral tooling this binding drives (relative to the project root) ─────
/** The ONE GitHub watcher CLI (harness-neutral; this repo's `scripts/gh/`). */
const GH_WATCH_REL = "scripts/gh/cli.ts";
/** The C11 bed runner/reporter (harness-neutral; this repo's `scripts/`). */
const BED_WATCH_REL = "scripts/check-bed-watch.sh";
/** The watcher's poll interval (the watcher refuses a sub-300s interval). */
const INTERVAL = "300";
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

// ── GitHub watcher lifecycle ───────────────────────────────────────────────────

function clearRearm(): void {
  if (gh.rearmTimer) {
    clearTimeout(gh.rearmTimer);
    gh.rearmTimer = null;
  }
}

/**
 * Handle one watcher event line: deliver it. A merged or closed item leaves the owned set the
 * engine derives at the next arm (the watch set holds open threads only), so nothing here keeps
 * a list of finished items.
 */
function handleGhLine(pi: ExtensionAPI, line: string): void {
  deliver(pi, `WATCHER ${line.trim()}`);
}

/** This pi session's id — the one the header writer uses (`ctx.sessionManager.getSessionId()`). */
function sessionId(): string {
  return String(latestCtx?.sessionManager?.getSessionId?.() ?? "").trim();
}

/** The session's work slug when the environment names it; else the CLI resolves the recorded one. */
export function workSlug(env: Record<string, string | undefined> = process.env): string {
  return String(env.COORD_AGENT ?? "").trim();
}

/** Arm (or re-arm) the one-shot watcher over the session's owned set (HOP.md rule 11). */
function armGh(pi: ExtensionAPI): void {
  if (stopping) return;
  const slug = workSlug();
  if (!slug && !sessionId()) return;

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
    // This session's own messages never wake it: name the session its header names.
    ...(sessionId() ? ["--session", sessionId()] : []),
    // A verdict already on the head wakes the FIRST arm only; a re-arm must not re-report it.
    ...(gh.gen > 0 ? ["--no-arm-wake"] : []),
    // Everything the session owns, derived from GitHub by the engine — never a remembered list.
    "--owned",
    ...(slug ? ["--agent", slug] : []),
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

/** (Re)start the watcher from scratch, re-deriving the owned set. */
async function restartGh(pi: ExtensionAPI): Promise<string> {
  clearRearm();
  // Supersede the running arm BEFORE killing it. This bump is load-bearing, not decorative:
  // `armGh` may return WITHOUT arming (no identity), so without it the killed child's exit
  // would still match the current generation and be counted as a fast failure.
  gh.gen++;
  if (gh.proc) {
    gh.proc.kill("SIGTERM");
    gh.proc = null;
  }
  gh.fastFailures = 0;
  armGh(pi);
  return workSlug() || sessionId()
    ? `GitHub watcher armed on everything ${workSlug() ? `\`${workSlug()}\`` : "this session"} owns`
    : "no slug (COORD_AGENT) and no pi session id — no GitHub watch armed.";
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
        "- GitHub (PRs + issues): auto-armed at session start over everything the session owns (HOP.md rule 11): every open issue and pull request it posted a HOP message on, every pull request it authors.\n" +
        "- C11 beds: `watch_arm` with `action: \"bed\"` (runs `charly check run <bed>` and wakes\n" +
        "  you with its exit code + newest `summary.yml`); never run a bed inline when a wake is\n" +
        "  wanted.\n" +
        "- `watch_arm` with `action: \"status\"` shows what is armed; `\"restart\"` re-derives\n" +
        "  the owned set.\n\n" +
        "In a print/json one-shot the watcher is disabled (a one-shot cannot be woken); report the\n" +
        "wait as a blocker in your final message.\n\n" +
        "Every comment on an issue or pull request is a HOP message (HOP.md), written with\n" +
        "`node scripts/gh/cli.ts comment`. A wake adds to what the threads already carry; read the\n" +
        "whole thread before acting (HOP.md rule 11).\n",
    };
  });

  pi.on("session_start", async (_event, ctx) => {
    projectRoot = ctx.cwd;
    latestCtx = ctx;
    stopping = false;
    // A one-shot print/json run cannot be woken: the watcher's exit is its only wake, and a
    // watcher failure delivered as a user turn makes a worker do unrequested work (S5, #1546).
    if (ctx.mode === "print" || ctx.mode === "json") return;
    if (workSlug() || sessionId()) {
      armGh(pi);
      note(ctx, `watch: GitHub watcher armed on everything ${workSlug() ? `\`${workSlug()}\`` : "this session"} owns`);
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
      "event as a user turn. `action: \"status\"` reports what is armed; `\"restart\"` re-derives " +
      "the owned set (GitHub PRs/issues) and re-arms; `\"bed\"` runs `charly check run <bed>` " +
      "in the background through `scripts/check-bed-watch.sh` and wakes you with its exit code " +
      "and newest summary.yml. Use it whenever you would otherwise wait for a PR, an issue " +
      "reply, a validator verdict, or an C11 bed.",
    promptSnippet: "Arm a background watcher (GitHub, or an C11 bed)",
    promptGuidelines: [
      "Whenever you must wait for a PR, an issue reply, a validator verdict, or an C11 bed, ensure a watcher is armed — never hand-poll (C5).",
      "GitHub watching is auto-armed over the session's owned set (HOP.md rule 11); to watch an issue or pull request, post a HOP message on it — the set follows the threads — then call watch_arm action=restart.",
      "For an C11 bed, call watch_arm action=bed with the bed name instead of running `charly check run` inline — its completion arrives as a wake.",
      "A wake adds to what the threads carry; read the whole thread, act, and the extension re-arms the watcher itself.",
    ],
    parameters: Type.Object({
      action: StringEnum(["status", "restart", "bed"] as const, {
        description: "status = report armed watchers; restart = re-derive the owned set; bed = run+watch an C11 bed",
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
      const lines = [
        `project:  ${projectRoot}`,
        `GitHub:   ${workSlug() || sessionId() ? `the owned set of ${workSlug() || "this session"}` : "inert (no slug, no pi session id)"}`,
        `  armed:  ${gh.proc ? "yes (this session's arm is tracked)" : gh.rearmTimer ? "re-arm pending" : "no — this session tracks no arm"}`,
        `beds:     ${beds.size === 0 ? "none" : [...beds.keys()].join(", ")}`,
      ];
      return { content: [{ type: "text", text: lines.join("\n") }], details: {} };
    },
  });
}
