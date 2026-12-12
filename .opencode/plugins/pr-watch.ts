/**
 * pr-watch.ts — OpenCode-native delivery binding for the PR/issue watcher.
 *
 * The watcher is the ONE engine every harness uses, `scripts/gh/lib/watch.ts`
 * (opencharly/opencharly#1140), imported in-process. Its contract — the events, the
 * verdict, the wake lines — is stated there. The OpenCode delivery (session capture,
 * `ctx.session.synthetic`) lives in `../lib/watcher-loop.ts`;
 * this plugin is the binding that hands it HOP's watch set (HOP.md rule 11).
 *
 * DELIVERY — measured 2026-09-28 against the REAL v2.0.18 binary. The V2 `setup(ctx)`
 * context does NOT carry `client`; the V2 "inject context without starting a turn"
 * primitive is `ctx.session.synthetic({ sessionID, text })` (default `delivery: steer`,
 * so the alert is ADDED to the running session). The session id is CAPTURED from the
 * first tool call (`ctx.tool.hook("execute.before", …)`) or the first prompt
 * (`ctx.session.hook("prompt", …)`). The 1.x `server(input)` path keeps the documented
 * SDK-client shape (`client.tui.showToast` + `noReply: true`).
 *
 * WATCH SET — DERIVED, never listed: before every arm the loop derives what this session
 * has in flight on GitHub (`scripts/gh/lib/owned.ts` `ownedSet`): every open issue it owns,
 * every pull request it authors and every issue those implement, and every thread where it owes
 * or awaits an answer. The
 * session is named by its slug (`COORD_AGENT`, else `.opencode/coord.conf` `agent=`, else the
 * slug `hop.ts` derives from the live session) and its live session id. With nothing in flight, it waits
 * an interval and derives again. `setup()` starts the loop detached and returns immediately.
 *
 * Defensive: if the session domain is unavailable or a poll fails transiently, the
 * plugin logs/skips and no-ops; opencode keeps running.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseConf } from "../../scripts/gh/lib/hop.ts";
import { DEFAULT_ORG, inFlightThreads, ownedSet, toItems, type Me } from "../../scripts/gh/lib/owned.ts";
import { DEFAULT_WORKFLOW, type WatchSet } from "../../scripts/gh/lib/watch.ts";
import { makeWarn, v2SessionSink, watchLoop } from "../lib/watcher-loop.ts";
import { sessionAgentSlug } from "./hop.ts";

// The delivered event set is the ENGINE's default — every event — so this plugin names none:
// a list kept here is the second copy that silently missed every event the engine gained
// after it was written (it never learned `merge`, `checks`, `landing` or `stall`).

/** The validator workflow whose COMPLETED runs are the progress signal. */
const WF = DEFAULT_WORKFLOW;

export function pickSessionID(sessions: any[], directory: string): string | undefined {
  const roots = sessions.filter(
    (s) => s && typeof s.id === "string" && !s.parentID && s.directory === directory,
  );
  roots.sort((a, b) => (b?.time?.updated ?? 0) - (a?.time?.updated ?? 0));
  return roots[0]?.id;
}

export default {
  id: "pr-watch",
  // opencode >= 2.0 definition form: the context carries `session` + `location`.
  async setup(ctx: any) {
    await watchV2(ctx, ctx?.location?.directory ?? ctx?.directory ?? process.cwd());
  },
  // opencode 1.x function form: the input carries the SDK `client` + `directory`.
  async server(input: any) {
    // The watcher runs as a detached side-effect; the 1.x hook surface has no
    // equivalent registration to return, so return an empty hook map.
    void watchV1(input?.client, input?.directory ?? process.cwd());
    return {};
  },
};

const warn = makeWarn("pr-watch");

/** The slug `.opencode/coord.conf` names, or "". */
function confAgent(dir: string): string {
  try {
    return parseConf(readFileSync(join(dir, ".opencode", "coord.conf"), "utf8")).agent ?? "";
  } catch {
    return "";
  }
}

/** Who this session is: its slug and its live session id ("" while not yet captured). */
async function whoAmI(dir: string, sessionID: string): Promise<Me> {
  const named = process.env.COORD_AGENT || confAgent(dir);
  return { agent: named || (sessionID ? await sessionAgentSlug(sessionID) : ""), session: sessionID };
}

/** HOP's watch set of this session, derived from GitHub before every arm (HOP.md rule 11). */
export function deriveOwned(dir: string, sessionID: () => string): () => Promise<WatchSet> {
  return async () => {
    const me = await whoAmI(dir, sessionID());
    if (!me.agent && !me.session) return { items: [], me: "" };
    const open = await inFlightThreads(DEFAULT_ORG, me, Math.floor(Date.now() / 1000));
    return { items: toItems(ownedSet(open.threads, me, Math.floor(Date.now() / 1000)).map((o) => o.key)), me: me.agent };
  };
}

// --- V2 binding (measured opencode >= 2.0) ----------------------------------

async function watchV2(ctx: any, dir: string) {
  const sink = await v2SessionSink(ctx, "PR-watch:", warn);
  if (!sink) return;
  await watchLoop(deriveOwned(dir, sink.sessionID), {
    wf: WF,
    deliver: sink.deliver,
    warn,
    selfSession: sink.sessionID(),
  });
}

// --- V1 binding (opencode 1.x SDK client) -----------------------------------

async function watchV1(client: any, dir: string) {
  if (!client?.tui?.showToast) {
    warn("1.x SDK client unavailable — watcher disabled");
    return;
  }
  const deliver = async (line: string) => {
    await client.tui
      .showToast({ body: { message: `PR-watch: ${line}`, variant: "info" } })
      .catch(() => {});
    try {
      const res = await client.session.list();
      const sessions = res?.data ?? res ?? [];
      const id = pickSessionID(sessions, dir);
      if (!id) return;
      await client.session
        .prompt({ path: { id }, body: { noReply: true, parts: [{ type: "text", text: line }] } })
        .catch(() => {});
    } catch {
      /* session list/prompt unavailable — the toast already fired */
    }
  };
  await watchLoop(deriveOwned(dir, () => ""), { wf: WF, deliver, warn });
}
