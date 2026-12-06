/**
 * coord.ts — the ONE coordination toolset: the closed verb grammar, the coordination comment
 * and its header, the two-line session footer, the session identity, and posting.
 *
 * A coordination comment has one form, written only by `buildComment` (AGENTS.md "Claim and
 * coordinate"):
 *
 *     STATUS
 *
 *     From: `<my-slug>`
 *     To: `<slug1>`
 *     To: `<slug2>`
 *
 *     <body>
 *
 *     *Agent: `<my-slug>` · <Harness> session `<session-id>`*
 *     *Assisted-by: <Harness> <Provider Model> (<confidence>)*
 *
 * The footer's first line is the shape `marketplace/scripts/pr_body_lint.py`'s SESSION_LINE
 * accepts.
 */
import { ghJson } from "./github.ts";
import type { Item } from "./watch.ts";

export const TIERS = [
  "fully tested and validated",
  "analysed on a live system",
  "documentation reviewed",
  "syntax check only",
  "theoretical suggestion",
];

export const VERBS = [
  "CLAIM",
  "OWNING",
  "HANDING OVER",
  "TAKING OVER",
  "WAITING",
  "HOLDING",
  "CLEARED",
  "STATUS",
  "RESOLVED",
];

export function isTier(value: unknown): value is string {
  return typeof value === "string" && TIERS.includes(value);
}

/**
 * Canonicalise a verb: upper-case, `-`/`_` → space, runs of spaces collapsed, trimmed.
 * Returns the canonical label, or "" when it is not one of the closed set.
 */
export function canonicalVerb(verb: unknown): string {
  const canon = String(verb ?? "")
    .toUpperCase()
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return VERBS.includes(canon) ? canon : "";
}

/** A session identity: the work slug, the harness and its session id, the model and tier. */
export interface Identity {
  agent: string;
  session: string;
  harness: string;
  model: string;
  confidence: string;
  /** The parent slug, for a subagent. */
  parent?: string;
}

/** The two-line session footer, `Agent:` FIRST and `Assisted-by:` LAST. */
export function buildFooter(id: Identity): string {
  const sub = id.parent ? ` (subagent of \`${id.parent}\`)` : "";
  return (
    `*Agent: \`${id.agent}\`${sub} · ${id.harness} session \`${id.session}\`*\n` +
    `*Assisted-by: ${id.harness} ${id.model} (${id.confidence})*`
  );
}

/** A slug as it may appear in a header line: the characters a session slug or `keeper` uses. */
const SLUG = "[A-Za-z0-9._-]+";
/** One header line: `From:` or `To:`, then one slug — or, for `To:`, a comma list — each optionally in backticks. */
const ONE = `\`?${SLUG}\`?`;
const HEADER_LINE = new RegExp(`^(From|To):\\s*(${ONE}(?:\\s*,\\s*${ONE})*)\\s*$`, "i");
/** A body that writes the `Other side:` line the writer appends for `--on`. */
const OTHER_SIDE = /^Other side:/im;
/** A body that addresses a slug itself instead of through a `To:` line. */
const INLINE_ADDRESS = /\*\*To `[^`]+`|^To `[^`]+`:/im;

/** Who a coordination comment is from and for. */
export interface Header {
  verb: string;
  /** The `From:` slug ("" when the comment has no header). */
  from: string;
  /** Every `To:` slug, in order (empty when it is addressed to nobody). */
  to: string[];
}

/**
 * The header of a coordination comment: the verb on its first non-blank line, then the
 * `From:` and `To:` lines that follow it (blank lines between them are skipped). Matching is
 * case-insensitive, so a comment that names one addressee as `to: <slug>` reads the same way.
 */
export function parseHeader(body: string): Header {
  const lines = String(body ?? "").split("\n").map((s) => s.trim());
  const start = lines.findIndex((s) => s.length > 0);
  const out: Header = { verb: parseVerb(body), from: "", to: [] };
  if (start === -1) return out;
  for (const line of lines.slice(start + 1)) {
    if (line === "") continue;
    const m = HEADER_LINE.exec(line);
    if (!m) break;
    const slugs = m[2].split(",").map((x) => x.trim().replace(/`/g, ""));
    if (m[1].toLowerCase() === "from") out.from = slugs[0];
    else out.to.push(...slugs);
  }
  return out;
}

/** The first line of a comment's body: what follows its header, or "" when it has none. */
export function bodyLine(body: string): string {
  const lines = String(body ?? "").split("\n").map((s) => s.trim());
  const start = lines.findIndex((s) => s.length > 0);
  for (const line of lines.slice(start + 1)) {
    if (line === "" || HEADER_LINE.test(line)) continue;
    return line.startsWith("*Agent:") ? "" : line;
  }
  return "";
}

/**
 * A coordination comment: the verb alone on the first line; `From:` this session's slug; one
 * `To:` line per addressee; the body; the footer. Blank lines separate the three blocks.
 */
export function buildComment(verb: string, body: string | undefined, id: Identity, opts: { to?: string[] } = {}): string {
  const header = [`From: \`${id.agent}\``, ...(opts.to ?? []).map((t) => `To: \`${t}\``)].join("\n");
  const parts = [verb, header];
  if (body) parts.push(body);
  parts.push(buildFooter(id));
  return parts.join("\n\n");
}

/**
 * What a verb's comment must carry, checked before it is posted. Returns the problems, empty
 * when the comment is well-formed. `on` is the OTHER thread of a wait or a hold.
 */
export function verbProblems(verb: string, c: { body?: string; to?: string[]; on?: string }): string[] {
  const body = (c.body ?? "").trim();
  const to = c.to ?? [];
  const out: string[] = [];
  for (const t of to) if (!new RegExp(`^${SLUG}$`).test(t)) out.push(`--to '${t}' is not a slug`);
  if (OTHER_SIDE.test(body)) {
    out.push("the body writes an 'Other side:' line — the writer appends it from --on, once per thread");
  }
  if (INLINE_ADDRESS.test(body)) {
    out.push("the body addresses a session inline — name each addressee with --to, which writes its `To:` line");
  }
  const needTo = (who: string) => {
    if (to.length === 0) out.push(`${verb} needs --to <slug>: ${who}`);
  };
  const needBody = (what: string) => {
    if (!body) out.push(`${verb} needs a body: ${what}`);
  };
  switch (verb) {
    case "CLAIM":
      break;
    case "OWNING":
    case "CLEARED":
      break;
    case "STATUS":
      needBody("what the addressees need to know or do — the plan after a claim, an answer, a request");
      break;
    case "HANDING OVER":
      needTo("the session that receives the scope");
      needBody("the state and the next step");
      break;
    case "TAKING OVER":
      needTo("the session whose scope you take");
      if (!/authority:\s*(hand-off|operator|window-expired)/i.test(body)) {
        out.push("TAKING OVER needs 'authority: hand-off | operator | window-expired' in its body");
      }
      break;
    case "WAITING":
    case "HOLDING":
      if (!c.on) out.push(`${verb} needs --on <item>: the other thread — a block is posted on both sides`);
      needTo(verb === "WAITING" ? "the session you wait for" : "the session you hold up");
      needBody(verb === "WAITING" ? "what you need and what unblocks it" : "what you hold and when it clears");
      break;
    case "RESOLVED":
      if (!/#\d+|\/pull\/\d+/.test(body)) out.push("RESOLVED needs the merged or superseding PR in its body");
      break;
  }
  return out;
}

/** The first-line verb predicate, derived from `VERBS`. */
export const VERB_RE = new RegExp(`^(${VERBS.map((v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i");

/** The `Agent:` footer parser: the slug, the authority key. */
export const AGENT_RE = /Agent:\s*`([^`]+)`/;

/** The `Agent:` slug found in a comment body, or "". */
export function parseAgent(body: string): string {
  const m = AGENT_RE.exec(String(body ?? ""));
  return m ? m[1] : "";
}

/** The canonical verb a comment body opens with, or "". */
export function parseVerb(body: string): string {
  const first =
    String(body ?? "")
      .split("\n")
      .map((s) => s.trim())
      .find((s) => s.length > 0) ?? "";
  if (!VERB_RE.test(first)) return "";
  return VERBS.find((v) => first.toUpperCase().startsWith(v)) ?? "";
}

/**
 * The harness's OWN session, read from its environment when the caller names neither the
 * harness nor the session. Both halves come from ONE source or neither does, so a named
 * harness never borrows another harness's session id. OpenCode and pi pass their id in
 * process; a session started by a plugin may export `COORD_HARNESS` + `COORD_SESSION`.
 */
export function harnessSession(env: Record<string, string | undefined>): { harness: string; session: string } {
  if (env.COORD_HARNESS && env.COORD_SESSION) return { harness: env.COORD_HARNESS, session: env.COORD_SESSION };
  // A pi process exports its own session to the shell tools. It must win over an inherited
  // CLAUDE_CODE_SESSION_ID/DSH_SESSION_ID: a pi child spawned by another harness otherwise
  // attributes its footer, owned set and inbox to its parent (opencharly/opencharly#1549).
  if ((env.PI_CODING_AGENT === "true" || env.AI_AGENT === "pi") && env.PI_SESSION_ID)
    return { harness: "pi", session: env.PI_SESSION_ID };
  if (env.CLAUDE_CODE_SESSION_ID) return { harness: "Claude Code", session: env.CLAUDE_CODE_SESSION_ID };
  if (env.DSH_SESSION_ID) return { harness: "DeepSeek Harness", session: env.DSH_SESSION_ID };
  return { harness: "", session: "" };
}

/**
 * Resolve the footer identity. Precedence, highest first: explicit args, then a live
 * in-process session id, then `COORD_*` env and the harness's own environment, then a
 * config file's values. The session id is never taken from a different source than its
 * harness.
 */
export function resolveIdentity(
  args: Partial<Identity>,
  env: Record<string, string | undefined>,
  conf: Record<string, string> = {},
  live?: { harness: string; session: string },
): Identity {
  const pick = (...vals: Array<string | undefined>) => vals.find((v) => typeof v === "string" && v !== "") ?? "";
  let harness = pick(args.harness);
  let session = pick(args.session);
  if (!harness && !session) {
    const own = live?.session ? live : harnessSession(env);
    harness = own.harness || pick(conf.harness);
    session = own.session || pick(conf.session);
  } else if (!session && live?.session && (!harness || harness === live.harness)) {
    session = live.session;
    harness = harness || live.harness;
  }
  return {
    agent: pick(args.agent, env.COORD_AGENT, conf.agent),
    session,
    harness,
    // A pi session's model is exported to its shell tools; use it when no explicit model is
    // named, so the `Assisted-by:` line carries the model that actually ran (not a guess).
    model: pick(
      args.model,
      env.COORD_MODEL,
      env.PI_CODING_AGENT === "true" || env.AI_AGENT === "pi" ? env.PI_MODEL : undefined,
      conf.model,
    ),
    confidence: pick(args.confidence, env.COORD_CONFIDENCE, conf.confidence),
    parent: pick(args.parent, env.COORD_PARENT, conf.parent) || undefined,
  };
}

/** What may name a session's work slug, and what may not. */
export interface AgentSources {
  /** `--agent` on the command line — the session's own word. */
  arg?: string;
  /** The slug this harness session registered earlier, keyed by its session id. */
  recorded?: string;
  /** `COORD_AGENT` from the process environment. */
  env?: string;
  /**
   * The slug a PROJECT-SCOPED settings file pins for every session rooted at that directory.
   * It is never an identity: it is the checkout's default, and a session that inherits it
   * answers for whichever session happened to write it.
   */
  projectDefault?: string;
}

/**
 * The session's work slug, or `""` when it has none.
 *
 * The slug is the session's OWN word, so it is resolved in that order: the flag, then the
 * record this session registered, then the process environment. The one entry that is never
 * used as an identity is the checkout-wide default a project settings file pins — inheriting it
 * is what makes two sessions on one checkout answer for each other.
 */
export function resolveAgent(s: AgentSources): string {
  const pick = (...vals: Array<string | undefined>) => vals.find((v) => typeof v === "string" && v !== "") ?? "";
  if (s.arg) return s.arg;
  if (s.recorded) return s.recorded;
  const fromEnv = pick(s.env);
  if (fromEnv && fromEnv !== s.projectDefault) return fromEnv;
  return "";
}

/** True when the only slug on offer is the checkout's pinned default, which no session may inherit. */
export function inheritedDefaultAgent(s: AgentSources): string {
  if (s.arg || s.recorded) return "";
  const fromEnv = s.env ?? "";
  return fromEnv && fromEnv === s.projectDefault ? fromEnv : "";
}

/**
 * The harness's own session id when an explicit `--session` names a DIFFERENT one for that same
 * harness, else "". The hooks know a session only by the id its harness exports, so a footer
 * naming any other id is never recognised as the session's own: its answers stay unanswered
 * and its owned set reads as someone else's.
 */
export function foreignSession(
  args: Partial<Identity>,
  env: Record<string, string | undefined>,
  live?: { harness: string; session: string },
): string {
  const own = live?.session ? live : harnessSession(env);
  if (!own.session || !args.session || args.session === own.session) return "";
  return !args.harness || args.harness === own.harness ? own.session : "";
}

/** The identity fields still missing, in a fixed order. */
export function missingIdentity(id: Identity): string[] {
  return (["agent", "session", "harness", "model", "confidence"] as const).filter((k) => !id[k]);
}

/** Parse a `key=value` config file (`#` comments and blank lines ignored). */
export function parseConf(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i === -1) continue;
    const key = line.slice(0, i).trim();
    if (key) out[key] = line.slice(i + 1).trim();
  }
  return out;
}

/** Post a comment on an issue or PR and return its URL; `assign` also assigns the poster. */
export async function postComment(
  item: Item,
  body: string,
  opts: { assign?: boolean; signal?: AbortSignal } = {},
): Promise<string> {
  const res = await ghJson<{ html_url?: string }>(`/repos/${item.owner}/${item.repo}/issues/${item.num}/comments`, {
    method: "POST",
    body: { body },
    signal: opts.signal,
  });
  if (opts.assign) {
    const me = await ghJson<{ login?: string }>("/user", { signal: opts.signal });
    if (me?.login) {
      await ghJson(`/repos/${item.owner}/${item.repo}/issues/${item.num}/assignees`, {
        method: "POST",
        body: { assignees: [me.login] },
        signal: opts.signal,
      });
    }
  }
  return String(res?.html_url ?? "");
}
