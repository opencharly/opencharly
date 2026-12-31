/**
 * hop.ts — the OpenCode binding of HOP on GitHub (HOP.md; `scripts/gh/`).
 *
 * The protocol, the judge that refuses a message HOP would ignore, the attribution fields, what
 * a session owes, and the watch engine all live in `scripts/gh/`, which every harness uses. This
 * plugin owns none of them: three tools run one `scripts/gh/cli.ts` command in process and
 * return what it prints, so OpenCode, pi and a shell get the same answers (C4), and the fourth
 * runs the shared watch engine as a bounded, interruptible wait.
 *
 * TOOLS
 *   hop_message  post ONE HOP message (`comment <VERB> <item>`), judged against the thread first.
 *   hop_header   this session's `From:` and footer (`header`).
 *   hop_build    one checked message, posted by no one: an ISSUE or PR description (`build`).
 *   hop_due      what needs this session now (`due`).
 *   hop_watch    a bounded, session-invoked wait for the first event on items (`runWatch`).
 *
 * IDENTITY — the harness is `OpenCode` and the session is the live session (`toolCtx.sessionID`).
 * The slug is the call's `agent`, else `COORD_AGENT`, else `.opencode/coord.conf`, else DERIVED
 * per session from opencode's own readable session slug and the session id, normalised to HOP's
 * slug grammar, so two sessions never share one. `model` and `confidence` come from the call,
 * `COORD_*` or `.opencode/coord.conf` (`key=value` lines). The CLI records the slug and model
 * against the session, so the commit-msg hook resolves them too.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SQL, databasePath, openReadonly } from "./agent-progress.ts";
import { main } from "../../scripts/gh/cli.ts";
import { rateLimitMessage } from "../../scripts/gh/lib/github.ts";
import { REPLY_MINUTES, TIERS, VERBS, WANTS, parseConf } from "../../scripts/gh/lib/hop.ts";
import { REQUIRES_NONE } from "../../scripts/gh/lib/requires.ts";
import {
  DEFAULT_CHECK,
  DEFAULT_EVENTS,
  DEFAULT_INTERVAL_S,
  DEFAULT_LAND_MIN,
  DEFAULT_WORKFLOW,
  POLL_FLOOR,
  UsageError,
  armNotable,
  armWakeReport,
  checkInterval,
  parseEvents,
  runWatch,
} from "../../scripts/gh/lib/watch.ts";
import { parseItem, type Item } from "../../scripts/gh/lib/thread.ts";

/** The verbs the message tools write: a STATUS goes out with `cli.ts announce`. */
const POSTED = VERBS.filter((v) => v !== "STATUS");

/** The harness name this binding writes into every header. */
export const HARNESS = "OpenCode";

/** The default `hop_watch` deadline (seconds) — a bounded, session-invoked wait. */
export const DEFAULT_WATCH_TIMEOUT_S = 3600;

/** Normalise any string to HOP's three-word slug grammar: letters only, joined by hyphens. */
export function toSlug(s: string): string {
  const words = s.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-+|-+$/g, "").split("-").filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return [words[0], "bee", "worker"].join("-");
  if (words.length === 2) return [words[0], words[1], "worker"].join("-");
  if (words.length > 3) return [words[0], words[1], words.slice(2).join("")].join("-");
  return words.join("-");
}

/**
 * The session-unique slug: `<session_v2.slug>-<session id>`, as a HOP slug. The read reuses
 * `agent-progress`'s read-only handle — ONE store implementation — and any failure degrades to
 * the session id alone (still unique), never to an invented name.
 */
export async function sessionAgentSlug(sessionID: string): Promise<string> {
  try {
    const db = await openReadonly(databasePath(process.env));
    try {
      const row = db.all(SQL.oneSession, sessionID)[0] as { slug?: string } | undefined;
      const slug = String(row?.slug ?? "").trim();
      return toSlug(slug ? `${slug}-${sessionID}` : sessionID);
    } finally {
      db.close();
    }
  } catch {
    return toSlug(sessionID);
  }
}

/** Run one CLI command in process; returns its exit code and everything it printed. */
export async function runCli(argv: string[]): Promise<{ code: number; text: string }> {
  const lines: string[] = [];
  const code = await main(argv, (s) => lines.push(s), (s) => lines.push(s));
  return { code, text: lines.join("\n") };
}

/** The identity flags of one tool call, resolved in the order the module header states. */
export async function identityArgs(input: Record<string, any>, conf: Record<string, string>, sessionID: string): Promise<string[]> {
  const pick = (...v: Array<unknown>) => String(v.find((x) => typeof x === "string" && x !== "") ?? "");
  const args = ["--harness", HARNESS];
  if (sessionID) args.push("--session", sessionID);
  const agent = pick(input.agent, process.env.COORD_AGENT, conf.agent) || (sessionID ? await sessionAgentSlug(sessionID) : "");
  if (agent) args.push("--agent", agent);
  for (const k of ["model", "confidence", "parent"]) {
    const v = pick(input[k], process.env[`COORD_${k.toUpperCase()}`], conf[k]);
    if (v) args.push(`--${k}`, v);
  }
  return args;
}

export default {
  id: "hop",
  // opencode >= 2.0 definition form: register the HOP tools.
  async setup(ctx: any) {
    const dir = ctx?.location?.directory ?? process.cwd();
    let conf: Record<string, string> = {};
    try {
      conf = parseConf(readFileSync(join(dir, ".opencode", "coord.conf"), "utf8"));
    } catch {
      /* no config → env/args only */
    }
    const idProps = {
      agent: { type: "string", description: "this session's HOP slug (default: derived per session)" },
      parent: { type: "string", description: "the parent's slug, for a sub-agent (optional)" },
      model: { type: "string", description: "the provider and full model name" },
      confidence: { type: "string", description: `one of: ${TIERS.join(" | ")}` },
    };

    await ctx.tool.transform((draft: any) => {
      draft.add({
        name: "hop_message",
        description:
          `Post ONE HOP message (HOP.md) on a GitHub issue or pull request: ${POSTED.join(" / ")}. ` +
          "A STATUS stands on a hive's discussion: post it with `node scripts/gh/cli.ts announce`. " +
          "The message is judged against the thread first and refused when HOP would ignore it.",
        input: {
          type: "object",
          properties: {
            verb: { type: "string", description: `one of: ${POSTED.join(", ")}` },
            item: { type: "string", description: "owner/repo#num, or a full URL" },
            argument: { type: "string", description: "the verb line's argument: supports or refutes (SPIKE), approves or refuses (ANSWER, deciding on a head), takeover <YYYY-MM-DDTHH:MMZ | earliest> (ASK)" },
            body: { type: "string", description: "the message body, in Markdown" },
            to: { type: "array", items: { type: "string" }, description: "the addressees' slugs, one To: line each" },
            head: { type: "string", description: "the pull request head the message is about (required for PASS and BLOCK)" },
            wants: { type: "string", description: `what a HELP calls for (required for it): ${WANTS.join(", ")}` },
            needs: { type: "array", items: { type: "string" }, description: `the requires: labels the helper's host must prove (required for a HELP); ${REQUIRES_NONE} when any host will do` },
            dryRun: { type: "boolean", description: "return the message; do NOT post it" },
            ...idProps,
          },
          required: ["verb", "item"],
        },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          const argv = ["comment", String(input.verb ?? ""), String(input.item ?? ""), ...String(input.argument ?? "").split(" ").filter(Boolean)];
          if (input.body) argv.push("--body", String(input.body));
          for (const t of Array.isArray(input.to) ? input.to : input.to ? [input.to] : []) argv.push("--to", String(t));
          if (input.head) argv.push("--head", String(input.head));
          for (const k of ["wants", "needs"]) if (input[k]?.length) argv.push(`--${k}`, String(input[k]));
          if (input.dryRun) argv.push("--dry-run");
          return { content: (await runCli([...argv, ...(await identityArgs(input, conf, String(toolCtx?.sessionID ?? "")))])).text };
        },
      });

      draft.add({
        name: "hop_header",
        description: "Return this OpenCode session's HOP From: and footer: what its messages carry (HOP.md section 2). Posts nothing.",
        input: { type: "object", properties: { ...idProps }, required: [] },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          return { content: (await runCli(["header", ...(await identityArgs(input, conf, String(toolCtx?.sessionID ?? "")))])).text };
        },
      });

      draft.add({
        name: "hop_build",
        description:
          "Build ONE checked HOP message without posting it — an issue's or a pull request's description " +
          "(ISSUE, PR), signed with this session's trailer block as its footer (HOP.md sections 2 and 9).",
        input: {
          type: "object",
          properties: {
            verb: { type: "string", description: `one of: ${POSTED.join(", ")}` },
            argument: { type: "string", description: "the verb line's argument, as for hop_message" },
            bodyFile: { type: "string", description: "the path of the body, in Markdown" },
            to: { type: "array", items: { type: "string" }, description: "the addressees' slugs, one To: line each" },
            head: { type: "string", description: "the pull request head the message is about" },
            ...idProps,
          },
          required: ["verb", "bodyFile"],
        },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          const argv = ["build", String(input.verb ?? ""), ...String(input.argument ?? "").split(" ").filter(Boolean), "--body-file", String(input.bodyFile ?? "")];
          for (const t of Array.isArray(input.to) ? input.to : input.to ? [input.to] : []) argv.push("--to", String(t));
          if (input.head) argv.push("--head", String(input.head));
          return { content: (await runCli([...argv, ...(await identityArgs(input, conf, String(toolCtx?.sessionID ?? "")))])).text };
        },
      });

      draft.add({
        name: "hop_due",
        description:
          "What needs this session now: an unanswered ASK or BLOCK, a RELINQUISH to answer, a claim " +
          "that became valid, a lapsed reservation, and what landed work still owes (a DONE, an open " +
          "issue, a remote branch). Use it at session start and before ending a turn.",
        input: { type: "object", properties: { agent: idProps.agent }, required: [] },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          const id = await identityArgs(input, conf, String(toolCtx?.sessionID ?? ""));
          const flag = (name: string) => (id.includes(name) ? [name, id[id.indexOf(name) + 1]] : []);
          return { content: (await runCli(["due", ...flag("--agent"), ...flag("--session")])).text };
        },
      });

      draft.add({
        name: "hop_watch",
        description:
          "Wait (one-shot, bounded) for the first new GitHub information on one or more pull " +
          "requests or issues — merged / closed / verdict / merge / checks / a HOP ASK, RELINQUISH, " +
          "claimable issue or lapsed reservation / comment (other sessions only) / landing — and " +
          "return the ARM baseline plus the wake line, or a TIMEOUT notice. Pass NO events: the " +
          "default is every event.",
        input: {
          type: "object",
          properties: {
            items: { type: "array", items: { type: "string" }, description: "owner/repo#num items to watch" },
            events: { type: "string", description: `comma list (default: ${DEFAULT_EVENTS})` },
            interval: { type: "number", description: `poll cadence, seconds (default and floor ${POLL_FLOOR})` },
            workflow: { type: "string", description: `validator workflow (default ${DEFAULT_WORKFLOW})` },
            timeout: { type: "number", description: `overall deadline, seconds (default ${DEFAULT_WATCH_TIMEOUT_S}; 0 = until an event)` },
            agent: idProps.agent,
          },
          required: ["items"],
        },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          if (!Array.isArray(input.items) || input.items.length === 0) return { content: "hop_watch: pass at least one item (owner/repo#num)" };
          const items: Item[] = [];
          for (const raw of input.items) {
            const it = parseItem(raw);
            if (!it) return { content: `hop_watch: malformed item '${raw}' — want owner/repo#num` };
            items.push(it);
          }
          let events;
          let intervalSec;
          try {
            events = parseEvents(input.events === undefined ? undefined : String(input.events));
            intervalSec = checkInterval(input.interval ?? DEFAULT_INTERVAL_S);
          } catch (err) {
            if (err instanceof UsageError) return { content: `hop_watch: ${err.message}` };
            throw err;
          }
          const session = String(toolCtx?.sessionID ?? "");
          const me = String(input.agent ?? process.env.COORD_AGENT ?? conf.agent ?? "") || (session ? await sessionAgentSlug(session) : "");
          const timeoutSec = typeof input.timeout === "number" && input.timeout >= 0 ? input.timeout : DEFAULT_WATCH_TIMEOUT_S;
          const res = await runWatch(items, {
            events,
            intervalSec,
            landMin: DEFAULT_LAND_MIN,
            selfSession: session,
            me,
            tMin: REPLY_MINUTES,
            workflow: String(input.workflow ?? DEFAULT_WORKFLOW),
            check: DEFAULT_CHECK,
            timeoutSec,
            signal: toolCtx?.signal,
          });
          if (toolCtx?.signal?.aborted) return { content: "hop_watch: aborted (session interrupted)" };
          if (res.rateLimited) return { content: `hop_watch: ${rateLimitMessage(res.rateLimited)}` };
          if (res.seedError) return { content: `hop_watch: the initial poll failed: ${res.seedError.message}` };
          const baseline = res.reports.map((r) => r.line).join("\n");
          const notable = { nowEpoch: Math.floor(Date.now() / 1000), landMin: DEFAULT_LAND_MIN, me, tMin: REPLY_MINUTES, events };
          const tail = res.fire
            ? res.fire.line
            : res.armFired
              ? res.reports.filter((r) => armNotable(r.snap, notable)).map((r) => armWakeReport(r.item, r.snap)).join("\n")
              : res.timedOut
                ? `TIMEOUT  no event within ${timeoutSec}s`
                : "hop_watch: watch ended with no event";
          return { content: [baseline, tail].filter(Boolean).join("\n") };
        },
      });
    });
  },
  // opencode 1.x function form: loads, but tool registration needs zod → no-op.
  async server(_input: any) {
    return {};
  },
};
