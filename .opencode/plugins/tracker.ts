/**
 * tracker.ts — OpenCode's binding of the session ledger and the ownership commands.
 *
 * OpenCode V2 exposes no todo primitive, so the session ledger (AGENTS.md "Agents, Workflows &
 * Teams") is the file-backed ledger of the shared toolset on this harness. This plugin owns
 * no ledger, no GitHub client and no ownership rule: every tool runs one command of
 * `scripts/gh/cli.ts` in process and returns what that command prints, so OpenCode, pi and
 * a shell see the same ledger file and the same answers (C4).
 *
 * TOOLS
 *   tracker_ledger  the session ledger: read | add | done | reconcile. `reconcile` adds an
 *                   open entry for every item the session owns on GitHub; nothing here
 *                   replaces the list, because an interruption is an addition.
 *   tracker_status  what the session owns on GitHub, and the comments there addressed To: it
 *                   that it has not handled — the watch set and the inbox.
 *   tracker_sync    what landed work still owes: resolved issues left open, threads without
 *                   their `RESOLVED`, merged branches left behind.
 *
 * WAITING is not this plugin's business: the one watcher is `coord_watch` (`pr-watch.ts`).
 *
 * IDENTITY — the work slug is the one this tool call carries: the `slug` input, else the slug
 * this session recorded, resolved from the harness session in the tool context. A call with
 * neither says what is missing; the process environment belongs to whatever runs the plugin, not
 * to the call, so it is never read here. The ledger is keyed by the slug, so a resumed session
 * finds its predecessor's ledger.
 */
import { main, EXIT } from "../../scripts/gh/cli.ts";

/** Run one CLI command in process; returns its exit code and everything it printed. */
export async function runCli(argv: string[]): Promise<{ code: number; text: string }> {
  const lines: string[] = [];
  const code = await main(argv, (s) => lines.push(s), (s) => lines.push(s));
  return { code, text: lines.join("\n") };
}

/** The identity flags of a tool call: the slug the caller named, and the harness session. */
export function identityArgs(input: Record<string, any>, toolCtx: any): string[] {
  const args: string[] = [];
  const slug = String(input?.slug ?? "").trim();
  if (slug) args.push("--agent", slug);
  const session = String(toolCtx?.sessionID ?? "").trim();
  if (session) args.push("--session", session);
  return args;
}

/**
 * What a tool call is missing when it carries no identity of its own, or "" when it has one.
 * `identityArgs` hands the CLI only the call's slug and session, so a call with neither would
 * otherwise let the CLI fall back to the process environment's harness session and answer for
 * another session's ledger. A binding tool call says what is missing instead.
 */
export function identityGap(input: Record<string, any>, toolCtx: any): string {
  if (String(input?.slug ?? "").trim()) return "";
  if (String(toolCtx?.sessionID ?? "").trim()) return "";
  return "no session identity — pass `slug` (this session's Agent: line), or run inside a harness that gives the tool its session id";
}

/** The `ledger` argv for one tool call, or a usage message when the call is malformed. */
export function ledgerArgv(input: Record<string, any>): string[] | string {
  const action = String(input?.action ?? "read").toLowerCase();
  switch (action) {
    case "read":
    case "reconcile":
      return ["ledger", action];
    case "add": {
      const text = String(input?.text ?? "").trim();
      if (!text) return "tracker_ledger: `add` needs `text` — the one next action of the entry";
      return input?.item ? ["ledger", "add", text, "--item", String(input.item)] : ["ledger", "add", text];
    }
    case "done":
      if (input?.id === undefined || input?.id === null || String(input.id).trim() === "") return "tracker_ledger: `done` needs the entry's `id`";
      return ["ledger", "done", String(input.id)];
    default:
      return `tracker_ledger: unknown action '${action}' — read | add | done | reconcile`;
  }
}

const SLUG = {
  type: "string",
  description:
    "this session's work slug (the `Agent:` line value); default: the slug this session " +
    "recorded, resolved from the harness session in the tool context",
};

export default {
  id: "tracker",

  async setup(ctx: any) {
    await ctx.tool.transform((draft: any) => {
      draft.add({
        name: "tracker_ledger",
        description:
          "The session ledger — the durable list of what this session has in flight, on a " +
          "harness with no todo primitive. `read` lists the open entries; `add` appends one " +
          "(with `item`, the GitHub item it tracks); `done` closes one by id; `reconcile` adds " +
          "an entry for every item the session owns on GitHub. Use it at session start, after " +
          "any interruption (an interruption ADDS entries, it never replaces the list), and " +
          "before any long-running operation.",
        input: {
          type: "object",
          properties: {
            action: { type: "string", description: "read | add | done | reconcile (default read)" },
            slug: SLUG,
            text: { type: "string", description: "add: the entry — what is in flight and its one next action" },
            item: { type: "string", description: "add: the GitHub item the entry tracks, in any item form (optional)" },
            id: { type: "number", description: "done: the id `read` prints for the entry" },
          },
        },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          const argv = ledgerArgv(input);
          if (typeof argv === "string") return { content: argv };
          const gap = identityGap(input, toolCtx);
          if (gap) return { content: `tracker_ledger: ${gap}` };
          const r = await runCli([...argv, ...identityArgs(input, toolCtx)]);
          return { content: r.text };
        },
      });

      draft.add({
        name: "tracker_status",
        description:
          "What does this session own on GitHub, and what is addressed to it? Prints the owned " +
          "set — every issue claimed or assigned, every pull request opened, the issues those " +
          "close, every thread it waits or holds on — and every comment there addressed To: " +
          "this session that it has not handled. Answer only what asks something; mark the " +
          "rest read with `node scripts/gh/cli.ts inbox --read <id>`. Use it at session start, " +
          "at every wake and before every push.",
        input: { type: "object", properties: { slug: SLUG } },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          const gap = identityGap(input, toolCtx);
          if (gap) return { content: `tracker_status: ${gap}` };
          const id = identityArgs(input, toolCtx);
          const owned = await runCli(["owned", ...id]);
          if (owned.code !== EXIT.OK) return { content: owned.text };
          const inbox = await runCli(["inbox", ...id]);
          return { content: `${owned.text || "OK  this session owns no open item"}\n\n${inbox.text}` };
        },
      });

      draft.add({
        name: "tracker_sync",
        description:
          "What does landed work still owe? Prints every close-out step left on GitHub for " +
          "this session's merged pull requests: a resolved issue still open, a claimed thread " +
          "without its `RESOLVED`, a merged branch left behind, an issue still assigned. Use it " +
          "after a merge and before declaring the work done; an empty result is the close-out's " +
          "done condition.",
        input: {
          type: "object",
          properties: {
            slug: SLUG,
            days: { type: "number", description: "how far back merged pull requests are read (default 14)" },
          },
        },
        execute: async (input: Record<string, any>, toolCtx: any) => {
          const gap = identityGap(input, toolCtx);
          if (gap) return { content: `tracker_sync: ${gap}` };
          const days = typeof input?.days === "number" && input.days > 0 ? ["--days", String(Math.floor(input.days))] : [];
          const r = await runCli(["closeout", "--check", ...days, ...identityArgs(input, toolCtx)]);
          return { content: r.text };
        },
      });
    });
  },

  // opencode 1.x function form: loads, but tool registration needs zod → no-op.
  async server(_input: any) {
    return {};
  },
};
