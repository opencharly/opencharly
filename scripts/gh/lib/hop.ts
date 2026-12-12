/**
 * hop.ts — the ONE agent-side implementation of HOP.md: the message grammar, the header
 * fields and their trailer block, the session identity that fills them, and the state machine
 * that reads an issue's and its pull requests' threads.
 *
 * HOP.md states the protocol and HOP.cue its machine shape; `scripts/check-hop.mjs` proves
 * that the vocabularies below equal HOP.cue's and that every fixture under hop/ parses here.
 * Nothing in this file restates a rule's reason: HOP.md owns it, and each function names the
 * section it implements.
 */
import { ghJson } from "./github.ts";
import type { Item } from "./watch.ts";

// --- vocabulary (HOP.md sections 1-3; equal to HOP.cue) -----------------------------------

export const VERBS = ["RCA", "SPIKE", "PLAN", "CLAIM", "RELEASE", "DONE", "PASS", "BLOCK", "ASK", "ANSWER"] as const;
export type Verb = (typeof VERBS)[number];

export const TIERS = [
  "fully tested and validated",
  "analysed on a live system",
  "documentation reviewed",
  "syntax check only",
  "theoretical suggestion",
] as const;

/** The optional header fields, in HOP.md section 2's order. */
export const FIELDS = ["Harness", "Session", "Parent", "Model", "Confidence", "Head"] as const;
export type Field = (typeof FIELDS)[number];

/** charly's profile (AGENTS.md, "HOP"; HOP.cue `profile`). */
export const REPLY_MINUTES = 60;
export const REQUIRED_FIELDS: readonly Field[] = ["Harness", "Session", "Model", "Confidence"];
export const VALIDATOR = "pr-validator";
export const KEEPER = "keeper";

const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const COMMIT = /^([0-9a-f]{40}|[0-9a-f]{64})$/;

export function isSlug(v: unknown): v is string {
  return typeof v === "string" && SLUG.test(v);
}
export function isTier(v: unknown): v is string {
  return typeof v === "string" && (TIERS as readonly string[]).includes(v);
}
export function isVerb(v: unknown): v is Verb {
  return typeof v === "string" && (VERBS as readonly string[]).includes(v);
}

// --- the message (HOP.md section 2) --------------------------------------------------------

export interface Message {
  verb: Verb;
  from: string;
  to: string[];
  harness?: string;
  session?: string;
  parent?: string;
  model?: string;
  confidence?: string;
  head?: string;
  body: string;
}

const KEY: Record<Field, keyof Message> = {
  Harness: "harness",
  Session: "session",
  Parent: "parent",
  Model: "model",
  Confidence: "confidence",
  Head: "head",
};

function fieldValueOk(f: Field, v: string): boolean {
  if (v === "") return false;
  if (f === "Parent") return isSlug(v);
  if (f === "Confidence") return isTier(v);
  if (f === "Head") return COMMIT.test(v);
  return true;
}

/**
 * Parse one comment as a HOP message, or null when it does not match the grammar — HOP
 * ignores such a comment (section 2). Only line endings are normalised.
 */
export function parseMessage(text: string): Message | null {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const m = /^## ([A-Z]+)$/.exec(lines[0] ?? "");
  if (!m || !isVerb(m[1]) || lines[1] !== "") return null;
  const msg: Message = { verb: m[1], from: "", to: [], body: "" };
  let i = 2;
  const from = /^From: (.+)$/.exec(lines[i] ?? "");
  if (!from || !isSlug(from[1])) return null;
  msg.from = from[1];
  i++;
  for (; i < lines.length; i++) {
    const to = /^To: (.+)$/.exec(lines[i]);
    if (!to) break;
    if (!isSlug(to[1])) return null;
    msg.to.push(to[1]);
  }
  const seen = new Set<Field>();
  for (; i < lines.length && lines[i] !== ""; i++) {
    const f = /^([A-Z][a-z]+): (.*)$/.exec(lines[i]);
    if (!f || !(FIELDS as readonly string[]).includes(f[1])) return null;
    const field = f[1] as Field;
    if (seen.has(field) || !fieldValueOk(field, f[2])) return null;
    seen.add(field);
    (msg as any)[KEY[field]] = f[2];
  }
  if (i < lines.length) msg.body = lines.slice(i + 1).join("\n").replace(/\s+$/, "");
  return msg;
}

/** Write a message in the one form section 2 gives. */
export function buildMessage(m: Message): string {
  const head = [`## ${m.verb}`, "", `From: ${m.from}`, ...m.to.map((t) => `To: ${t}`)];
  for (const f of FIELDS) {
    const v = m[KEY[f]];
    if (typeof v === "string" && v !== "") head.push(`${f}: ${v}`);
  }
  const body = m.body.replace(/\s+$/, "");
  return body ? `${head.join("\n")}\n\n${body}\n` : `${head.join("\n")}\n`;
}

/** What a message lacks before it may be posted: section 2's rules plus charly's required fields. */
export function messageProblems(m: Message, required: readonly Field[] = REQUIRED_FIELDS): string[] {
  const out: string[] = [];
  if (!isSlug(m.from)) out.push(`From: '${m.from}' is not a slug`);
  for (const t of m.to) if (!isSlug(t)) out.push(`To: '${t}' is not a slug`);
  if (m.verb === "ASK" && m.to.length === 0) out.push("an ASK needs at least one To:");
  if (m.verb === "ANSWER" && m.to.length === 0) out.push("an ANSWER needs the To: it replies to");
  if ((m.verb === "PASS" || m.verb === "BLOCK") && (m.to.length !== 1 || !m.head)) {
    out.push(`a ${m.verb} needs exactly one To: (the author) and Head:`);
  }
  for (const f of FIELDS) {
    const v = m[KEY[f]];
    if (typeof v === "string" && !fieldValueOk(f, v)) out.push(`${f}: '${v}' is not valid`);
  }
  for (const f of required) if (!m[KEY[f]]) out.push(`${f}: is required here`);
  if (m.verb === "SPIKE" && !/^(Supports|Refutes)\b/.test(firstBodyLine(m))) {
    out.push("a SPIKE's first line begins with Supports or Refutes and names the RCA it tests (section 3)");
  }
  if (parseMessage(buildMessage(m)) === null) out.push("the message does not round-trip through the grammar");
  return out;
}

/** The first non-empty line of a text, trimmed. */
export function firstLine(text: string): string {
  return String(text ?? "").split("\n").map((s) => s.trim()).find((s) => s !== "") ?? "";
}

/** The first line of a message's body, for a wake line and a SPIKE's outcome. */
export function firstBodyLine(m: Message): string {
  return firstLine(m.body);
}

// --- identity -------------------------------------------------------------------------------

/** Who writes: the slug, the harness and its session, the model, the tier, a parent. */
export interface Identity {
  agent: string;
  harness: string;
  session: string;
  model: string;
  confidence: string;
  parent?: string;
}

/**
 * The harness's OWN session, read from its environment. Both halves come from one source or
 * neither does, so a named harness never borrows another harness's session id. A pi process
 * exports its own session to its shell tools and wins over an inherited one.
 */
export function harnessSession(env: Record<string, string | undefined>): { harness: string; session: string } {
  if (env.COORD_HARNESS && env.COORD_SESSION) return { harness: env.COORD_HARNESS, session: env.COORD_SESSION };
  if ((env.PI_CODING_AGENT === "true" || env.AI_AGENT === "pi") && env.PI_SESSION_ID)
    return { harness: "pi", session: env.PI_SESSION_ID };
  if (env.CLAUDE_CODE_SESSION_ID) return { harness: "Claude Code", session: env.CLAUDE_CODE_SESSION_ID };
  if (env.DSH_SESSION_ID) return { harness: "DeepSeek Harness", session: env.DSH_SESSION_ID };
  return { harness: "", session: "" };
}

/** What a session recorded about itself (`sessions.ts`): its slug, model and parent. */
export interface Recorded {
  agent?: string;
  model?: string;
  parent?: string;
}

/**
 * Resolve the identity, highest first: explicit args; the live in-process session; the
 * harness's environment and `COORD_*`; the session's own record; a config file.
 */
export function resolveIdentity(
  args: Partial<Identity>,
  env: Record<string, string | undefined>,
  rec: Recorded = {},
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
  const pi = env.PI_CODING_AGENT === "true" || env.AI_AGENT === "pi";
  return {
    agent: pick(args.agent, rec.agent, env.COORD_AGENT, conf.agent),
    harness,
    session,
    model: pick(args.model, env.COORD_MODEL, pi ? env.PI_MODEL : undefined, rec.model, conf.model),
    confidence: pick(args.confidence, env.COORD_CONFIDENCE, conf.confidence),
    parent: pick(args.parent, env.COORD_PARENT, rec.parent, conf.parent) || undefined,
  };
}

/** What may name a session's slug, and the one source that never may. */
export interface AgentSources {
  arg?: string;
  recorded?: string;
  env?: string;
  /** The slug a project-scoped settings file pins for every session on the checkout. */
  projectDefault?: string;
}

/** The session's slug — the flag, its record, the environment — never the checkout's default. */
export function resolveAgent(s: AgentSources): string {
  if (s.arg) return s.arg;
  if (s.recorded) return s.recorded;
  const fromEnv = s.env ?? "";
  return fromEnv && fromEnv !== s.projectDefault ? fromEnv : "";
}

/** The checkout's pinned default, when it is the only slug on offer (it is refused by name). */
export function inheritedDefaultAgent(s: AgentSources): string {
  if (s.arg || s.recorded) return "";
  const fromEnv = s.env ?? "";
  return fromEnv && fromEnv === s.projectDefault ? fromEnv : "";
}

/**
 * The harness's own session id when an explicit `--session` names a different one for that
 * harness, else "": the hooks know a session only by the id its harness exports.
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

/** The identity fields a message of this deployment still lacks, in a fixed order. */
export function missingIdentity(id: Identity): string[] {
  return (["agent", "harness", "session", "model", "confidence"] as const).filter((k) => !id[k]);
}

/** Parse a `key=value` config file (`#` comments and blank lines ignored). */
export function parseConf(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

/** A message from this identity: its header fields filled from it. */
export function messageFrom(id: Identity, verb: Verb, body: string, opts: { to?: string[]; head?: string } = {}): Message {
  return {
    verb,
    from: id.agent,
    to: opts.to ?? [],
    harness: id.harness || undefined,
    session: id.session || undefined,
    parent: id.parent || undefined,
    model: id.model || undefined,
    confidence: id.confidence || undefined,
    head: opts.head || undefined,
    body,
  };
}

// --- attribution: the trailer block (HOP.md section 9) -------------------------------------

/** The `Assisted-by:` value, derived and never written by hand. */
export function assistedBy(harness: string, model: string): string {
  return `${harness} ${model}`;
}

/** The trailer block's fields, in section 9's order, `Assisted-by:` derived last. */
export function trailerFields(id: Identity): Array<[string, string]> {
  const out: Array<[string, string]> = [["From", id.agent], ["Harness", id.harness]];
  if (id.session) out.push(["Session", id.session]);
  if (id.parent) out.push(["Parent", id.parent]);
  if (id.model) out.push(["Model", id.model]);
  if (id.confidence) out.push(["Confidence", id.confidence]);
  if (id.model) out.push(["Assisted-by", assistedBy(id.harness, id.model)]);
  return out;
}

/** The trailer block as text: one `Field: value` line per field. */
export function renderTrailerBlock(id: Identity): string {
  return trailerFields(id).map(([k, v]) => `${k}: ${v}`).join("\n");
}

/**
 * The column at which GitHub word-wraps a description it squashes into a commit message. A
 * trailer line wider than this is split onto a line git does not read as a trailer, so the
 * squash commit carries no trailer block.
 */
export const SQUASH_WRAP = 72;

/** Each trailer line wider than the squash wrap, named with its width. */
export function trailerWidthProblems(fields: Array<[string, string]>): string[] {
  return fields
    .map(([k, v]) => [k, `${k}: ${v}`.length] as const)
    .filter(([, w]) => w > SQUASH_WRAP)
    .map(([k, w]) => `${k}: is ${w} columns, wider than the ${SQUASH_WRAP} at which a squash commit wraps a description, which splits it off the trailer block`);
}

const TRAILER_LINE = /^([A-Za-z][A-Za-z0-9-]*): (.+)$/;

/**
 * The trailer block of a description or commit message: its last paragraph, when every line
 * of it is a `Key: value` trailer (a `---` line is part of the message, never a divider).
 */
export function parseTrailerBlock(text: string): Record<string, string> | null {
  const paras = String(text ?? "").replace(/\r\n?/g, "\n").replace(/\s+$/, "").split(/\n\s*\n/);
  const last = paras[paras.length - 1] ?? "";
  const out: Record<string, string> = {};
  for (const line of last.split("\n")) {
    const m = TRAILER_LINE.exec(line);
    if (!m) return null;
    out[m[1]] = m[2];
  }
  return Object.keys(out).length ? out : null;
}

/** The attribution trailers HOP replaced; a message carrying one is refused by name. */
export const LEGACY_TRAILERS = ["Agent"];

/** What a trailer block gets wrong: section 9's rules. */
export function trailerProblems(t: Record<string, string>): string[] {
  const out: string[] = [];
  for (const k of LEGACY_TRAILERS) if (k in t) out.push(`'${k}:' is not a HOP trailer — the block names the author with From:`);
  if (!isSlug(t.From ?? "")) out.push("From: is missing or not a slug");
  if (!t.Harness) out.push("Harness: is missing");
  if (t.Confidence !== undefined && !isTier(t.Confidence)) out.push(`Confidence: '${t.Confidence}' is not a tier`);
  if (t.Parent !== undefined && !isSlug(t.Parent)) out.push("Parent: is not a slug");
  if (t["Assisted-by"] !== undefined) {
    const want = t.Model ? assistedBy(t.Harness ?? "", t.Model) : "";
    if (t["Assisted-by"] !== want) out.push(`Assisted-by: must be its derivation '${want || "(needs Model:)"}'`);
  }
  out.push(...trailerWidthProblems(Object.entries(t)));
  return out;
}

// --- the record (HOP.md sections 4-8, 12) --------------------------------------------------

/** One comment on a thread, with its message when it is one. */
export interface Post {
  id: string;
  /** Unix seconds. */
  at: number;
  login: string;
  msg: Message | null;
}

export function toPosts(comments: Array<{ id: string; createdEpoch: number; login: string; body: string }>): Post[] {
  return comments.map((c) => ({ id: c.id, at: c.createdEpoch, login: c.login, msg: parseMessage(c.body) }));
}

/** The template placeholders a filer leaves when a section has nothing in it yet. */
const PLACEHOLDER: Record<string, string> = {
  "## Root cause analysis": "What the filer already knows or suspects about the cause, and the evidence for it.",
  "## Spike": "Any experiment the filer has already tried",
};

/** A description's filled template section (section 12): its text, or "" when absent or the placeholder. */
export function sectionText(description: string, heading: string): string {
  const text = String(description ?? "").replace(/\r\n?/g, "\n");
  const start = text.split("\n").findIndex((l) => l.trim() === heading);
  if (start === -1) return "";
  const lines = text.split("\n").slice(start + 1);
  const end = lines.findIndex((l) => /^## |^---$/.test(l.trim()));
  const content = (end === -1 ? lines : lines.slice(0, end)).join("\n").trim();
  const ph = PLACEHOLDER[heading];
  return ph && content.startsWith(ph) ? "" : content;
}

/** Whether a description carries a filled template section (section 12). */
export function hasSection(description: string, heading: string): boolean {
  return sectionText(description, heading) !== "";
}

/**
 * Whether a spike supports its RCA (section 3, rule 2): its first line begins with `Supports`.
 * The same test reads a `SPIKE` message's body and the description's Spike section, which
 * section 12 treats like a `SPIKE` from the filer.
 */
export function spikeSupports(text: string): boolean {
  return /^Supports\b/.test(firstLine(text));
}

/** Why a claim, release or plan took effect or did not. */
export interface Ruling {
  post: Post;
  valid: boolean;
  why: string;
}

/** An issue's state after its thread is read in order (sections 4, 6, 7, 8). */
export interface IssueState {
  owner: string;
  ownerSince: number;
  /** A RELEASE To: an agent, and when its reservation ends. */
  reservation: { to: string; from: string; until: number } | null;
  plan: Post | null;
  planAuthor: string;
  hasRca: boolean;
  hasSpike: boolean;
  done: Post | null;
  rulings: Ruling[];
}

/** Whether `from` sent a message `To:` `to` strictly after `since`. */
function answeredSince(posts: Post[], from: string, to: string, since: number, before: number): boolean {
  return posts.some((p) => p.msg && p.at > since && p.at <= before && p.msg.from === from && (p.msg.to.includes(to) || p.msg.verb === "RELEASE"));
}

/**
 * The quiet-owner test (section 8): an ASK To: the owner, unanswered by it since, at least T
 * old when the claimer posted it and 2T when another agent did. Returns the ASK, or null.
 */
export function quietOwnerAsk(posts: Post[], owner: string, claimer: string, at: number, tMin = REPLY_MINUTES): Post | null {
  const t = tMin * 60;
  for (const p of posts) {
    if (!p.msg || p.msg.verb !== "ASK" || p.at > at || !p.msg.to.includes(owner)) continue;
    if (answeredSince(posts, owner, p.msg.from, p.at, at)) continue;
    const age = at - p.at;
    if (age >= (p.msg.from === claimer ? t : 2 * t)) return p;
  }
  return null;
}

/**
 * Read an issue's thread in order and apply rules 3-7 and sections 7-8: who owns it, its
 * plan, its reservation, and why each CLAIM, RELEASE, PLAN and DONE did or did not count.
 */
export function issueState(description: string, posts: Post[], tMin = REPLY_MINUTES): IssueState {
  const t = tMin * 60;
  const st: IssueState = {
    owner: "",
    ownerSince: 0,
    reservation: null,
    plan: null,
    planAuthor: "",
    hasRca: hasSection(description, "## Root cause analysis"),
    hasSpike: spikeSupports(sectionText(description, "## Spike")),
    done: null,
    rulings: [],
  };
  const rule = (post: Post, valid: boolean, why: string) => st.rulings.push({ post, valid, why });
  for (const p of posts) {
    const m = p.msg;
    if (!m) continue;
    if (st.reservation && p.at > st.reservation.until) st.reservation = null;
    switch (m.verb) {
      case "RCA":
        st.hasRca = true;
        break;
      case "SPIKE":
        if (st.hasRca && spikeSupports(m.body)) st.hasSpike = true;
        break;
      case "PLAN":
        if (!st.hasRca || !st.hasSpike) rule(p, false, "no RCA and supporting SPIKE before it");
        else if (st.owner && m.from !== st.owner) rule(p, false, `the issue is owned by ${st.owner}; propose with ASK`);
        else {
          st.plan = p;
          st.planAuthor = m.from;
          rule(p, true, "the latest PLAN");
        }
        break;
      case "CLAIM": {
        if (!st.plan) {
          rule(p, false, "no PLAN on the issue");
          break;
        }
        if (st.owner === m.from) {
          rule(p, false, "a repeat of the owner's own claim");
          break;
        }
        if (st.owner) {
          const ask = quietOwnerAsk(posts, st.owner, m.from, p.at, tMin);
          if (!ask) {
            rule(p, false, `owned by ${st.owner}, with no unanswered ASK old enough`);
            break;
          }
        } else if (st.reservation && st.reservation.to !== m.from) {
          rule(p, false, `reserved for ${st.reservation.to} until the RELEASE is T old`);
          break;
        }
        st.owner = m.from;
        st.ownerSince = p.at;
        st.reservation = null;
        st.done = null;
        rule(p, true, "the first valid CLAIM");
        break;
      }
      case "RELEASE":
        if (m.from !== st.owner) {
          rule(p, false, "only the owner releases");
          break;
        }
        st.owner = "";
        st.reservation = m.to.length ? { to: m.to[0], from: m.from, until: p.at + t } : null;
        rule(p, true, m.to.length ? `offered to ${m.to[0]}` : "released");
        break;
      case "DONE":
        if (m.from !== st.owner) {
          rule(p, false, "only the owner posts DONE");
          break;
        }
        st.owner = "";
        st.done = p;
        rule(p, true, "done");
        break;
      case "ANSWER":
        if (st.reservation && m.from === st.reservation.to && m.to.includes(st.reservation.from)) st.reservation = null;
        break;
    }
  }
  return st;
}

/** The verdict on a pull request's current head (rule 13): the latest PASS or BLOCK naming it. */
export function verdictOn(posts: Post[], head: string, validator = VALIDATOR): Post | null {
  let out: Post | null = null;
  for (const p of posts) {
    if (p.msg && (p.msg.verb === "PASS" || p.msg.verb === "BLOCK") && p.msg.from === validator && p.msg.head === head) out = p;
  }
  return out;
}

/** The BLOCKs To: an author it has not answered since (rule 13). */
export function unansweredBlocks(posts: Post[], author: string): Post[] {
  return posts.filter(
    (p) => p.msg?.verb === "BLOCK" && p.msg.to.includes(author) && !answeredSince(posts, author, p.msg.from, p.at, Infinity),
  );
}

// --- obligations: what needs an agent, and when (rules 10, 11, 13; sections 7, 8) ----------

export type DueKind = "ask" | "release" | "block" | "claimable" | "reserved-lapsed";

/** One thing an agent owes or may now do, and the moment it is due. */
export interface Due {
  kind: DueKind;
  key: string;
  post: Post;
  /** Unix seconds: when it is due (an ASK, a RELEASE) or becomes possible (a claim). */
  at: number;
  what: string;
}

/**
 * Everything on one thread that needs `me`:
 *   ask             an ASK To: me I have not answered — due at T;
 *   release         a RELEASE To: me, still reserved — CLAIM or ANSWER within T;
 *   block           a BLOCK To: me I have not answered;
 *   claimable       my unanswered ASK to an owner, whose §8 claim becomes valid at T (or 2T);
 *   reserved-lapsed my RELEASE To: an agent that neither claimed nor answered within T.
 */
export function duesOn(key: string, description: string, posts: Post[], me: string, nowEpoch: number, tMin = REPLY_MINUTES): Due[] {
  const t = tMin * 60;
  const out: Due[] = [];
  const st = issueState(description, posts, tMin);
  for (const p of posts) {
    const m = p.msg;
    if (!m) continue;
    if (m.verb === "ASK" && m.to.includes(me) && !answeredSince(posts, me, m.from, p.at, Infinity)) {
      out.push({ kind: "ask", key, post: p, at: p.at + t, what: `ASK from ${m.from}: ${firstBodyLine(m)}` });
    }
    if (m.verb === "BLOCK" && m.to.includes(me) && !answeredSince(posts, me, m.from, p.at, Infinity)) {
      out.push({ kind: "block", key, post: p, at: p.at, what: `BLOCK from ${m.from} at ${m.head ?? "?"}` });
    }
    if (m.verb === "ASK" && m.from === me && st.owner && m.to.includes(st.owner) && st.owner !== me) {
      if (!answeredSince(posts, st.owner, me, p.at, Infinity)) {
        out.push({ kind: "claimable", key, post: p, at: p.at + t, what: `${st.owner} has not answered: a CLAIM is valid from T` });
      }
    }
  }
  if (st.reservation) {
    const r = st.reservation;
    const rel = [...posts].reverse().find((p) => p.msg?.verb === "RELEASE" && p.msg.from === r.from)!;
    if (r.to === me) out.push({ kind: "release", key, post: rel, at: r.until, what: `${r.from} offers this issue: CLAIM or ANSWER` });
    if (r.from === me && nowEpoch >= r.until) out.push({ kind: "reserved-lapsed", key, post: rel, at: r.until, what: `${r.to} did not answer the RELEASE` });
  }
  return out;
}

// --- the work classes of an issue (HOP.cue `_workClass`) -----------------------------------

export type WorkClass = "needs-rca" | "needs-spike" | "needs-plan" | "ready" | "reserved" | "claimed" | "quiet-owner" | "done-missing";

/** Where an issue stands on its path, for `worklist`. `landed` is true when a PR that closes it merged. */
export function workClass(description: string, posts: Post[], landed: boolean, nowEpoch: number, tMin = REPLY_MINUTES): WorkClass {
  const st = issueState(description, posts, tMin);
  if (landed && !st.done) return "done-missing";
  if (st.owner) {
    const asked = posts.find((p) => p.msg?.verb === "ASK" && p.msg.to.includes(st.owner) && quietOwnerAsk(posts, st.owner, p.msg.from, nowEpoch, tMin) === p);
    return asked ? "quiet-owner" : "claimed";
  }
  if (st.reservation && nowEpoch <= st.reservation.until) return "reserved";
  if (!st.hasRca) return "needs-rca";
  if (!st.hasSpike) return "needs-spike";
  if (!st.plan) return "needs-plan";
  return "ready";
}

// --- posting --------------------------------------------------------------------------------

/** Post a comment on an issue or pull request and return its URL. */
export async function postComment(item: Item, body: string, opts: { signal?: AbortSignal } = {}): Promise<string> {
  const res = await ghJson<{ html_url?: string }>(`/repos/${item.owner}/${item.repo}/issues/${item.num}/comments`, {
    method: "POST",
    body: { body },
    signal: opts.signal,
  });
  return String(res?.html_url ?? "");
}

/** Mirror the owner as the assignee (the account posts for the session; the record decides). */
export async function mirrorAssignee(item: Item, assign: boolean, opts: { signal?: AbortSignal } = {}): Promise<void> {
  const me = await ghJson<{ login?: string }>("/user", { signal: opts.signal });
  if (!me?.login) return;
  await ghJson(`/repos/${item.owner}/${item.repo}/issues/${item.num}/assignees`, {
    method: assign ? "POST" : "DELETE",
    body: { assignees: [me.login] },
    signal: opts.signal,
  });
}
