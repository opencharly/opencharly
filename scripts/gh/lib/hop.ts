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
import type { Item } from "./thread.ts";

// --- vocabulary (HOP.md sections 1-3; equal to HOP.cue) -----------------------------------

export const VERBS = ["RCA", "SPIKE", "PLAN", "CLAIM", "RELINQUISH", "DONE", "HELP", "PASS", "BLOCK", "ASK", "ANSWER", "STATUS", "ISSUE", "PR"] as const;
export type Verb = (typeof VERBS)[number];

/** A description's verbs (section 2): a comment's verb is one of the others. */
export const DESCRIPTION_VERBS: readonly Verb[] = ["ISSUE", "PR"];

/**
 * Where each verb carries `To:` and `Head:` (section 2's table): the least and most `To:`
 * lines, and `Head:` as "must", "pr" (MAY on a pull request's thread, none elsewhere) or "none".
 * A `takeover` ASK has exactly one `To:`.
 */
export const ROUTING: Record<Verb, { to: [number, number]; head: "must" | "pr" | "none" }> = {
  RCA: { to: [0, 0], head: "pr" },
  SPIKE: { to: [0, 0], head: "none" },
  PLAN: { to: [0, 0], head: "none" },
  CLAIM: { to: [0, 1], head: "none" },
  RELINQUISH: { to: [0, 1], head: "none" },
  DONE: { to: [0, 0], head: "none" },
  HELP: { to: [0, 0], head: "none" },
  PASS: { to: [1, 1], head: "must" },
  BLOCK: { to: [1, 1], head: "must" },
  ASK: { to: [1, Infinity], head: "pr" },
  ANSWER: { to: [1, 1], head: "pr" },
  STATUS: { to: [0, 0], head: "none" },
  ISSUE: { to: [0, 0], head: "none" },
  PR: { to: [0, 0], head: "none" },
};

/** The words a verb line says a stance with (section 2): a SPIKE and a STATUS carry one, an ANSWER may. */
export const STANCES = { SPIKE: ["supports", "refutes"], ANSWER: ["approves", "refuses"], STATUS: ["available", "working", "away"] } as const;
export type Stance = (typeof STANCES)[keyof typeof STANCES][number];

/** Whether `word` is a stance this verb takes. */
export const isStance = (verb: string, word: unknown): word is Stance =>
  ((STANCES as Record<string, readonly string[]>)[verb] ?? []).includes(word as string);

export const TIERS = [
  "fully tested and validated",
  "analysed on a live system",
  "documentation reviewed",
  "syntax check only",
  "theoretical suggestion",
] as const;

/** The footer fields, in HOP.md section 2's order. */
export const FIELDS = ["Harness", "Session", "Parent", "Model", "Confidence"] as const;
export type Field = (typeof FIELDS)[number];

/** charly's profile (AGENTS.md, "HOP"; HOP.cue `profile`). */
export const REPLY_MINUTES = 60;
export const REQUIRED_FIELDS: readonly Field[] = ["Harness", "Session", "Model", "Confidence"];
export const VALIDATOR = "pr-validator";
export const KEEPER = "keeper";

/** The templates' placeholder sender (section 12): a description still carrying it is not a HOP message. */
export const PLACEHOLDER_SLUG = "your-slug";

const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const COMMIT = /^([0-9a-f]{40}|[0-9a-f]{64})$/;
/** A `utc`: a minute in UTC (section 2). */
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

/** A `utc` as Unix seconds, or NaN when it is not one. */
export function utcEpoch(v: string): number {
  return UTC.test(v) ? Date.parse(v) / 1000 : NaN;
}

/** Unix seconds as a `utc`: the first whole minute at or after it. */
export function utcMinute(epoch: number): string {
  return new Date(Math.ceil(epoch / 60) * 60 * 1000).toISOString().slice(0, 16) + "Z";
}

/**
 * An account name written as a slug (HOP.md section 12): lower-cased, each run of other
 * characters a hyphen, prefixed with `u-` when it does not start with a letter.
 */
export function accountSlug(account: string): string {
  const s = String(account ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s === "" ? "" : /^[a-z]/.test(s) ? s : `u-${s}`;
}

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
  /** The argument of a SPIKE, of a STATUS, and of an ANSWER that decides on a head. */
  stance?: Stance;
  /** A takeover ASK's argument: the UTC minute (section 8). */
  takeover?: string;
  from: string;
  to: string[];
  head?: string;
  body: string;
  harness?: string;
  session?: string;
  parent?: string;
  model?: string;
  confidence?: string;
}

const KEY: Record<Field, keyof Message> = {
  Harness: "harness",
  Session: "session",
  Parent: "parent",
  Model: "model",
  Confidence: "confidence",
};

function fieldValueOk(f: Field, v: string): boolean {
  if (v === "") return false;
  if (f === "Parent") return isSlug(v);
  if (f === "Confidence") return isTier(v);
  return true;
}

/** The threads a message stands on: an issue's, a pull request's, or a hive's (section 2). */
export type On = "issue" | "pr" | "hive";

/** Where a text is read: as a comment or a description, on which thread. */
export interface Place {
  as?: "comment" | "description";
  on?: On;
}

/** Split a text's lines at its last paragraph (section 2: a run of non-blank lines). */
export function lastParagraph(lines: string[]): { rest: string[]; last: string[] } {
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === "") end--;
  let start = end;
  while (start > 0 && lines[start - 1].trim() !== "") start--;
  return { rest: lines.slice(0, start), last: lines.slice(start, end) };
}

const FOOTER_START = /^(Harness|Session|Parent|Model|Confidence): /;

/** The footer lines as `[name, value]`, or null when they break section 2's footer form. */
function footerFields(last: string[], m: Message): Array<[string, string]> | null {
  const description = DESCRIPTION_VERBS.includes(m.verb);
  const out: Array<[string, string]> = [];
  let i = 0;
  if (description) {
    if (last[0] !== `From: ${m.from}`) return null;
    i = 1;
  }
  let rank = -1;
  for (; i < last.length; i++) {
    const f = /^([A-Za-z-]+): (.*)$/.exec(last[i]);
    if (!f) return null;
    const at = (FIELDS as readonly string[]).indexOf(f[1]);
    if (at === -1) break;
    if (at <= rank || !fieldValueOk(f[1] as Field, f[2])) return null;
    rank = at;
    out.push([f[1], f[2]]);
  }
  if (description) {
    const fields = Object.fromEntries(out);
    const derived = fields.Harness && fields.Model ? assistedBy(fields.Harness, fields.Model) : "";
    const line = i < last.length ? /^Assisted-by: (.+)$/.exec(last[i]) : null;
    if (derived ? line?.[1] !== derived : line) return null;
    if (line) i++;
  }
  return i === last.length ? out : null;
}

/**
 * Parse one comment or description as a HOP message, or null when it is not one (section 2):
 * its grammar, its argument, its `To:` and `Head:` for its verb (and, when `place` says where
 * it is read, for that thread and kind), and its footer. Only line endings are normalised.
 */
export function parseMessage(text: string, place: Place = {}): Message | null {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").replace(/\n?$/, "\n").split("\n");
  lines.pop();
  const v = /^## ([A-Z]+)(?: (.+))?$/.exec(lines[0] ?? "");
  if (!v || !isVerb(v[1]) || lines[1] !== "") return null;
  const msg: Message = { verb: v[1], from: "", to: [], body: "" };
  const description = DESCRIPTION_VERBS.includes(msg.verb);
  if (place.as && (place.as === "description") !== description) return null;
  const arg = v[2];
  if (msg.verb === "SPIKE" || msg.verb === "STATUS" || (msg.verb === "ANSWER" && arg !== undefined)) {
    if (!isStance(msg.verb, arg)) return null;
    msg.stance = arg;
  } else if (msg.verb === "ASK" && arg !== undefined) {
    const t = /^takeover (.+)$/.exec(arg);
    if (!t || !UTC.test(t[1])) return null;
    msg.takeover = t[1];
  } else if (arg !== undefined) return null;

  let i = 2;
  const from = /^From: (.+)$/.exec(lines[i] ?? "");
  if (!from || !isSlug(from[1])) return null;
  msg.from = from[1];
  if (place.as === "description" && msg.from === PLACEHOLDER_SLUG) return null;
  for (i++; i < lines.length; i++) {
    const to = /^To: (.+)$/.exec(lines[i]);
    if (!to) break;
    if (!isSlug(to[1])) return null;
    msg.to.push(to[1]);
  }
  const head = /^Head: (.+)$/.exec(lines[i] ?? "");
  if (head) {
    if (!COMMIT.test(head[1])) return null;
    msg.head = head[1];
    i++;
  }
  if (i < lines.length && lines[i] !== "") return null;
  if (routingProblems(msg, place.on).length) return null;

  const after = lines.slice(i + 1);
  const { rest, last } = lastParagraph(after);
  const opens = last.length > 0 && (FOOTER_START.test(last[0]) || (description && /^From: /.test(last[0])));
  let bodyLines = after;
  if (opens) {
    const fields = footerFields(last, msg);
    if (!fields) return null;
    for (const [k, val] of fields) (msg as any)[KEY[k as Field]] = val;
    bodyLines = rest;
  }
  msg.body = bodyLines.join("\n").replace(/\s+$/, "");
  return (msg.verb === "STATUS" && !capabilityOf(msg)) || (msg.verb === "HELP" && !callOf(msg)) ? null : msg;
}

/** A verb with its article, as the problems name it. */
function aVerb(v: Verb): string {
  return `${["ASK", "ANSWER", "ISSUE", "RCA"].includes(v) ? "an" : "a"} ${v}`;
}

/** What breaks section 2's `To:` and `Head:` table for this message, on the thread named. */
function routingProblems(m: Message, on?: On): string[] {
  const out: string[] = [];
  if (on === "pr" && m.verb === "HELP") out.push("a HELP stands on the issue that needs the work (section 2)");
  if (on === "pr" && m.takeover) out.push("an ASK with takeover stands on the issue the pull request implements (section 2)");
  if (on && (on === "hive") !== (m.verb === "STATUS")) out.push(`${aVerb(m.verb)} does not stand on ${on === "hive" ? "a hive's thread" : "an issue's or a pull request's thread"} (section 2)`);
  const r = ROUTING[m.verb];
  const [lo, hi] = m.takeover ? [1, 1] : r.to;
  if (m.to.length < lo || m.to.length > hi) {
    const want = hi === 0 ? "no To:" : lo === hi ? `exactly ${lo} To:` : hi === Infinity ? `at least ${lo} To:` : `at most ${hi} To:`;
    out.push(`${aVerb(m.verb)}${m.takeover ? " with takeover" : ""} carries ${want} (section 2), not ${m.to.length}`);
  }
  const decides = m.verb === "ANSWER" && m.stance !== undefined;
  if ((r.head === "must" || decides) && !m.head) out.push(`${aVerb(m.verb)}${decides ? ` that ${m.stance}` : ""} needs Head: (section 2)`);
  if (r.head === "none" && m.head) out.push(`${aVerb(m.verb)} carries no Head: (section 2)`);
  if (r.head === "pr" && m.head && on === "issue") out.push(`Head: belongs only on a pull request's thread (section 2)`);
  return out;
}

/**
 * Write a message in section 2's one form: the verb line with its argument, the header, the
 * body, the footer. A description's footer is its trailer block.
 */
export function buildMessage(m: Message): string {
  const argument = m.stance ?? (m.takeover ? `takeover ${m.takeover}` : undefined);
  const header = [`## ${m.verb}${argument ? ` ${argument}` : ""}`, "", `From: ${m.from}`, ...m.to.map((t) => `To: ${t}`)];
  if (m.head) header.push(`Head: ${m.head}`);
  const footer: string[] = [];
  for (const f of FIELDS) {
    const val = m[KEY[f]];
    if (typeof val === "string" && val !== "") footer.push(`${f}: ${val}`);
  }
  if (DESCRIPTION_VERBS.includes(m.verb) && footer.length) {
    footer.unshift(`From: ${m.from}`);
    if (m.harness && m.model) footer.push(`Assisted-by: ${assistedBy(m.harness, m.model)}`);
  }
  const parts = [header.join("\n"), m.body.replace(/\s+$/, ""), footer.join("\n")];
  return parts.filter((p) => p !== "").join("\n\n") + "\n";
}

/**
 * What a message lacks before it may be written, on the thread named: section 2's form, the
 * deployment's required footer fields, and, for a takeover ASK, a time Time after `nowEpoch`
 * at the earliest (section 8).
 */
export function messageProblems(m: Message, required: readonly Field[] = REQUIRED_FIELDS, nowEpoch?: number, tMin = REPLY_MINUTES, on?: On): string[] {
  const out: string[] = [];
  if (!isSlug(m.from)) out.push(`From: '${m.from}' is not a slug`);
  for (const t of m.to) if (!isSlug(t)) out.push(`To: '${t}' is not a slug`);
  if (m.head !== undefined && !COMMIT.test(m.head)) out.push(`Head: '${m.head}' is not a commit id`);
  if ((m.verb === "SPIKE" || m.verb === "STATUS") && !isStance(m.verb, m.stance)) out.push(`a ${m.verb}'s verb line says ${STANCES[m.verb].join(" or ")} (section 2)`);
  else if (m.stance !== undefined && !isStance(m.verb, m.stance)) out.push(`${aVerb(m.verb)} does not carry ${m.stance} (section 2)`);
  if (m.takeover !== undefined) {
    if (m.verb !== "ASK") out.push(`only an ASK carries takeover, not ${aVerb(m.verb)}`);
    else if (!UTC.test(m.takeover)) out.push(`takeover '${m.takeover}' is not a UTC minute (YYYY-MM-DDTHH:MMZ)`);
    else if (nowEpoch !== undefined && utcEpoch(m.takeover) < nowEpoch + tMin * 60) {
      out.push(`takeover ${m.takeover} is earlier than Time from now (${utcMinute(nowEpoch + tMin * 60)}), so it leads to no takeover (section 8)`);
    }
  }
  out.push(...routingProblems(m, on));
  if (m.verb === "STATUS" && isStance(m.verb, m.stance)) out.push(...capabilityProblems(m, nowEpoch));
  if (m.verb === "HELP") out.push(...callProblems(m, nowEpoch));
  for (const f of FIELDS) {
    const val = m[KEY[f]];
    if (typeof val === "string" && !fieldValueOk(f, val)) out.push(`${f}: '${val}' is not valid`);
  }
  for (const f of required) if (!m[KEY[f]]) out.push(`${f}: is required here`);
  if (out.length === 0 && !sameMessage(parseMessage(buildMessage(m)), normalised(m))) {
    out.push("the message does not round-trip through the grammar (section 2)");
  }
  return out;
}

// --- the capability block of a STATUS (HOP.md section 2) ------------------------------------

/** The block's fields, in their order. */
export const CAPABILITY_FIELDS = ["Hive", "Until", "Proves", "Knows", "Takes", "On"] as const;
/** The steps of an issue's path a session can take (section 4). */
export const TAKES = ["RCA", "SPIKE", "PLAN", "CLAIM"] as const;
/** A hive's label, which is also the title of its thread. */
export const HIVE = /^hive:[a-z0-9-]+$/;
/** How long a STATUS may stand, in hours. */
export const STATUS_HOURS = 24;

/** What a session announces: the block that opens a STATUS's body. */
export interface Capability {
  hive: string;
  until: string;
  proves?: string[];
  knows?: string[];
  takes?: string[];
  on?: string;
}

/** How a block's field is written: the key it is read into, whether it is a list, and one value's form. */
interface FieldForm {
  key: string;
  list: boolean;
  form: RegExp;
}
const REQUIREMENTS = { list: true, form: /^requires:[a-z0-9-]+$/ };

/**
 * The block that opens a body: exactly the fields `want` names, one line each, in order; null
 * when the first paragraph is anything else.
 */
function readBlock(body: string, forms: Record<string, FieldForm>, want: readonly string[]): Record<string, unknown> | null {
  const lines = body.split("\n");
  const end = lines.indexOf("");
  const block = end === -1 ? lines : lines.slice(0, end);
  if (block.length !== want.length) return null;
  const out: Record<string, unknown> = {};
  for (const [i, f] of want.entries()) {
    const { key, list, form } = forms[f];
    if (!block[i].startsWith(`${f}: `)) return null;
    const said = block[i].slice(f.length + 2);
    const values = list ? said.split(", ") : [said];
    if (!values.every((v) => form.test(v))) return null;
    out[key] = list ? values : said;
  }
  return out;
}

/** Write a block, its fields in the order `forms` lists them. */
function writeBlock(forms: Record<string, FieldForm>, values: object): string {
  return Object.entries(forms).flatMap(([f, { key }]) => {
    const v = (values as Record<string, unknown>)[key];
    return v === undefined ? [] : [`${f}: ${Array.isArray(v) ? v.join(", ") : v}`];
  }).join("\n");
}

const CAPABILITY_FORM: Record<(typeof CAPABILITY_FIELDS)[number], FieldForm> = {
  Hive: { key: "hive", list: false, form: HIVE },
  Until: { key: "until", list: false, form: UTC },
  Proves: { key: "proves", ...REQUIREMENTS },
  Knows: { key: "knows", list: true, form: SLUG },
  Takes: { key: "takes", list: true, form: new RegExp(`^(${TAKES.join("|")})$`) },
  On: { key: "on", list: false, form: /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#[1-9][0-9]*$/ },
};

/** Whether a STATUS with this argument carries the field; one it does not name is not allowed. */
const carries = (stance: Stance, f: (typeof CAPABILITY_FIELDS)[number]): boolean =>
  f === "Hive" || f === "Until" || (f === "On" ? stance === "working" : stance !== "away");

/** The capability block of a STATUS, or null when its body does not open with a valid one. */
export function capabilityOf(m: Message): Capability | null {
  if (m.verb !== "STATUS" || !m.stance) return null;
  return readBlock(m.body, CAPABILITY_FORM, CAPABILITY_FIELDS.filter((f) => carries(m.stance!, f))) as Capability | null;
}

/** Write a capability block, its fields in order. */
export const capabilityBlock = (c: Capability): string => writeBlock(CAPABILITY_FORM, c);

/** What a STATUS lacks before it may be written, or at the time it was posted (section 2). */
function capabilityProblems(m: Message, atEpoch?: number): string[] {
  const c = capabilityOf(m);
  if (!c) {
    const want = CAPABILITY_FIELDS.filter((f) => carries(m.stance!, f)).map((f) => `${f}:`).join(", ");
    return [`a STATUS ${m.stance} opens with exactly ${want}, one line each, in this order and with valid values (section 2)`];
  }
  return untilProblems(c.until, atEpoch);
}

/** Whether a message posted then names an `Until:` it may: later than the message, by at most a day. */
const stands = ({ until: v }: { until: string }, atEpoch: number): boolean => {
  const until = utcEpoch(v);
  return until > atEpoch && until <= atEpoch + STATUS_HOURS * 3600;
};
const untilProblems = (until: string, atEpoch?: number): string[] =>
  atEpoch !== undefined && !stands({ until }, atEpoch) ? [`Until: ${until} is not within ${STATUS_HOURS} hours after the message (section 2)`] : [];

// --- the call block of a HELP (HOP.md section 2) ---------------------------------------------

/** The block's fields, in their order. */
export const CALL_FIELDS = ["Wants", "Needs", "Until"] as const;
/** What a HELP may want: a step of the issue's path, or a share of an issue its sender owns. */
export const WANTS = [...TAKES, "share"] as const;

/** What a HELP asks for: the block that opens its body. */
export interface Call {
  wants: (typeof WANTS)[number];
  needs: string[];
  until: string;
}

const CALL_FORM: Record<(typeof CALL_FIELDS)[number], FieldForm> = {
  Wants: { key: "wants", list: false, form: new RegExp(`^(${WANTS.join("|")})$`) },
  Needs: { key: "needs", ...REQUIREMENTS },
  Until: { key: "until", list: false, form: UTC },
};

/** The call of a HELP, or null when its body does not open with a valid one. */
export const callOf = (m: Message): Call | null => (m.verb === "HELP" ? (readBlock(m.body, CALL_FORM, CALL_FIELDS) as Call | null) : null);

/** Write a call block, its fields in order. */
export const callBlock = (c: Call): string => writeBlock(CALL_FORM, c);

/** What a HELP lacks before it may be written: its block, its time, and the words that say what is wanted. */
function callProblems(m: Message, atEpoch?: number): string[] {
  const c = callOf(m);
  if (!c) return [`a HELP opens with exactly ${CALL_FIELDS.map((f) => `${f}:`).join(", ")}, one line each, in this order and with valid values (section 2)`];
  const said = m.body.split("\n\n").slice(1).join("").trim() !== "";
  return [...(said ? [] : ["a HELP says below its block what is wanted and what counts as done (section 2)"]), ...untilProblems(c.until, atEpoch)];
}

/** A HELP that stands on an issue (rule 17). */
export interface OpenCall extends Call {
  from: string;
  text: string;
}

/** One member of a hive, as its STATUS states it. */
export interface Member extends Capability {
  slug: string;
  stance: Stance;
  at: number;
}

/**
 * The members of a hive now: each sender's latest valid STATUS for that hive, while its `Until:`
 * has not come. One that says `away` ends the sender's membership.
 */
export function liveMembers(posts: Post[], hive: string, nowEpoch: number): Member[] {
  const latest = new Map<string, Member>();
  for (const p of posts) {
    const c = p.msg ? capabilityOf(p.msg) : null;
    if (!c || c.hive !== hive || !stands(c, p.at)) continue;
    latest.set(p.msg!.from, { ...c, slug: p.msg!.from, stance: p.msg!.stance!, at: p.at });
  }
  return [...latest.values()].filter((m) => m.stance !== "away" && utcEpoch(m.until) > nowEpoch);
}

/** A message as `parseMessage` returns it: unset fields absent, the body trimmed at its end. */
export function normalised(m: Message): Message {
  const out = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined && v !== "")) as unknown as Message;
  out.to = m.to;
  out.body = m.body.replace(/\s+$/, "");
  return out;
}

/** Whether two messages carry the same fields, whatever their key order. */
export function sameMessage(a: Message | null, b: Message | null): boolean {
  const key = (m: Message | null) => (m ? JSON.stringify(Object.entries(m).sort(([x], [y]) => x.localeCompare(y))) : "null");
  return key(a) === key(b);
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
 * neither does, so a named harness never borrows another harness's session id.
 *
 * The order is fixed because nothing in the environment says which harness is innermost: the
 * harnesses that mint their own id come before Claude Code, whose id is the one a harness
 * launched from a Claude Code session inherits. Nesting two of the others picks the first here.
 */
export function harnessSession(env: Record<string, string | undefined>): { harness: string; session: string } {
  if (env.COORD_HARNESS && env.COORD_SESSION) return { harness: env.COORD_HARNESS, session: env.COORD_SESSION };
  const codex = env.CODEX_SESSION_ID || env.CODEX_THREAD_ID;
  if (codex) return { harness: "Codex", session: codex };
  if (env.OPENCODE && env.OPENCODE_SESSION_ID) return { harness: "OpenCode", session: env.OPENCODE_SESSION_ID };
  if ((env.PI_CODING_AGENT === "true" || env.AI_AGENT === "pi") && env.PI_SESSION_ID)
    return { harness: "pi", session: env.PI_SESSION_ID };
  if (env.DSH_SESSION_ID) return { harness: "DeepSeek Harness", session: env.DSH_SESSION_ID };
  if (env.CLAUDE_CODE_SESSION_ID) return { harness: "Claude Code", session: env.CLAUDE_CODE_SESSION_ID };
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
  const parent = pick(args.parent, env.COORD_PARENT, rec.parent, conf.parent);
  // A sub-agent shares its parent's harness session, so the recorded slug is the PARENT's. When a
  // parent is stated, the child's own COORD_AGENT wins over that record; otherwise a child would
  // post as its parent with no Parent: line.
  const agent = parent ? pick(args.agent, env.COORD_AGENT, rec.agent, conf.agent) : pick(args.agent, rec.agent, env.COORD_AGENT, conf.agent);
  return {
    agent,
    harness,
    session,
    model: pick(args.model, env.COORD_MODEL, pi ? env.PI_MODEL : undefined, rec.model, conf.model),
    confidence: pick(args.confidence, env.COORD_CONFIDENCE, conf.confidence),
    parent: parent || undefined,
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

/** A message from this identity: its `From:` and footer filled from it. */
export function messageFrom(
  id: Identity,
  verb: Verb,
  body: string,
  opts: { to?: string[]; head?: string; stance?: Stance; takeover?: string } = {},
): Message {
  return {
    verb,
    stance: opts.stance,
    from: id.agent,
    to: opts.to ?? [],
    head: opts.head || undefined,
    takeover: opts.takeover || undefined,
    harness: id.harness || undefined,
    session: id.session || undefined,
    parent: id.parent || undefined,
    model: id.model || undefined,
    confidence: id.confidence || undefined,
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
  const { last } = lastParagraph(String(text ?? "").replace(/\r\n?/g, "\n").split("\n"));
  const out: Record<string, string> = {};
  for (const line of last) {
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

/** A thread's comments as posts, each read as a comment on that thread (section 2). */
export function toPosts(comments: Array<{ id: string; createdEpoch: number; login: string; body: string }>, on?: On): Post[] {
  return comments.map((c) => ({ id: c.id, at: c.createdEpoch, login: c.login, msg: parseMessage(c.body, { as: "comment", on }) }));
}

/** Every line of text HOP.md's two templates put in a section; check-hop.mjs holds the set to them. */
const TEMPLATE_LINES = new Set([
  "What happens, and what should happen instead.",
  "- Impact: who or what is affected, and how badly",
  "What the filer already knows or suspects about the cause, and the evidence for it.",
  "Any experiment the filer has already tried, such as a workaround or a candidate fix,",
  "and what happened. Its first line begins with `Supports` or `Refutes`.",
  "Possible ways to resolve the issue that the filer can already see.",
  "Closes <issue>.",
  "What happened before this change, and what should happen instead, in brief.",
  "Why it happened, in brief, as the issue's root cause analysis found it.",
  "The experiment the plan relies on, and its result, in brief. Its first line begins with `Supports`.",
  "What changed, accounting for every file and behaviour the diff touches.",
  "- Breaking change: what breaks for a consumer, and how a consumer recovers; leave the line out when nothing breaks",
  "How the change was checked: the commands, with their output.",
]);

/** Whether a section holds only what a template puts there: its own lines, HTML comments and bare `- Label:` prompts. */
function unfilled(content: string): boolean {
  return content.replace(/<!--[\s\S]*?-->/g, "").split("\n").every((l) => TEMPLATE_LINES.has(l.trim()) || /^\s*(- [A-Z][^:]*:\s*)?$/.test(l));
}

/** A description's filled template section (section 12): its text, or "" when absent or still the template's own. */
export function sectionText(description: string, heading: string): string {
  const text = String(description ?? "").replace(/\r\n?/g, "\n");
  const start = text.split("\n").findIndex((l) => l.trim() === heading);
  if (start === -1) return "";
  const lines = text.split("\n").slice(start + 1);
  const end = lines.findIndex((l) => /^## |^---$/.test(l.trim()));
  const content = (end === -1 ? lines : lines.slice(0, end)).join("\n").trim();
  return unfilled(content) ? "" : content;
}

/** Whether a description carries a filled template section (section 12). */
export function hasSection(description: string, heading: string): boolean {
  return sectionText(description, heading) !== "";
}

/**
 * Whether the description's Spike section supports the RCA (section 12): its first line
 * begins with `Supports`. A `SPIKE` message says so on its verb line.
 */
export function spikeSupports(text: string): boolean {
  return /^Supports\b/.test(firstLine(text));
}

/** Why a CLAIM, RELINQUISH or PLAN took effect or did not. */
export interface Ruling {
  post: Post;
  valid: boolean;
  why: string;
}

/** An issue's state after its thread is read in order (sections 4, 6, 7, 8). */
export interface IssueState {
  owner: string;
  ownerSince: number;
  /** A RELINQUISH To: an agent, and when its reservation ends. */
  reservation: { to: string; from: string; until: number } | null;
  plan: Post | null;
  planAuthor: string;
  hasRca: boolean;
  hasSpike: boolean;
  done: Post | null;
  /** The takeover ASKs that may still lead to a takeover of the current owner (section 8). */
  takeovers: Takeover[];
  /** The HELPs nothing on the thread has ended yet; each still ends at its `until` (rule 17). */
  calls: OpenCall[];
  rulings: Ruling[];
}

/** A `takeover` ASK that may lead to a takeover: its asker and its stated time, in Unix seconds. */
export interface Takeover {
  post: Post;
  asker: string;
  at: number;
}

/** Whether `from` sent a message `To:` `to` strictly after `since`. */
function answeredSince(posts: Post[], from: string, to: string, since: number, before: number): boolean {
  return posts.some((p) => p.msg && p.at > since && p.at <= before && p.msg.from === from && (p.msg.to.includes(to) || p.msg.verb === "RELINQUISH"));
}

/**
 * Read an issue's thread in order and apply rules 3-7 and sections 7-8: who owns it, its
 * plan, its reservation, its open calls for help, and why each CLAIM, RELINQUISH, PLAN, DONE and
 * HELP did or did not count, and why a SPIKE did not.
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
    takeovers: [],
    calls: [],
    rulings: [],
  };
  const rule = (post: Post, valid: boolean, why: string) => st.rulings.push({ post, valid, why });
  const answered = (...wants: Array<Call["wants"]>) => (st.calls = st.calls.filter((c) => !wants.includes(c.wants)));
  for (const p of posts) {
    const m = p.msg;
    if (!m) continue;
    if (st.reservation && p.at > st.reservation.until) st.reservation = null;
    switch (m.verb) {
      case "RCA":
        st.hasRca = true;
        answered("RCA");
        break;
      case "SPIKE":
        if (!st.hasRca) rule(p, false, "no RCA before it to test");
        else if (m.stance === "supports") st.hasSpike = true;
        answered("SPIKE");
        break;
      case "PLAN":
        if (!st.hasRca || !st.hasSpike) rule(p, false, "no RCA and supporting SPIKE before it");
        else if (st.owner && m.from !== st.owner) rule(p, false, `the issue is owned by ${st.owner}; propose with ASK`);
        else {
          st.plan = p;
          st.planAuthor = m.from;
          answered("PLAN", "share");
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
        if (st.owner && !st.takeovers.some((k) => p.at >= k.at + (k.asker === m.from ? 0 : t))) {
          rule(p, false, `owned by ${st.owner}, with no unanswered takeover ASK whose time has come`);
          break;
        }
        if (!st.owner && st.reservation && st.reservation.to !== m.from) {
          rule(p, false, `reserved for ${st.reservation.to} until the RELINQUISH is Time old`);
          break;
        }
        st.owner = m.from;
        st.ownerSince = p.at;
        st.reservation = null;
        st.done = null;
        st.takeovers = [];
        st.calls = [];
        rule(p, true, "the first valid CLAIM");
        break;
      }
      case "RELINQUISH":
        if (m.from !== st.owner) {
          rule(p, false, "only the owner relinquishes");
          break;
        }
        st.owner = "";
        st.takeovers = [];
        st.calls = [];
        st.reservation = m.to.length ? { to: m.to[0], from: m.from, until: p.at + t } : null;
        rule(p, true, m.to.length ? `offered to ${m.to[0]}` : "relinquished");
        break;
      case "DONE":
        if (m.from !== st.owner) {
          rule(p, false, "only the owner posts DONE");
          break;
        }
        st.owner = "";
        st.takeovers = [];
        st.calls = [];
        st.done = p;
        rule(p, true, "done");
        break;
      case "HELP": {
        const call = callOf(m);
        // A call is valid only for what a helper may do now: a step with what section 4 puts before it, and on
        // an owned issue none that is the owner's alone (rules 3 and 4).
        const missing: Partial<Record<Call["wants"], string | false>> = {
          SPIKE: !st.hasRca && "an RCA to test",
          PLAN: !(st.hasRca && st.hasSpike) && "an RCA and a supporting SPIKE",
          CLAIM: !st.plan && "a PLAN",
        };
        if (!call || !stands(call, p.at)) rule(p, false, "its block or its Until: is not valid");
        else if (st.owner && m.from !== st.owner) rule(p, false, `the issue is owned by ${st.owner}, and only the owner calls for help on it`);
        else if (call.wants === "share" && !st.owner) rule(p, false, "only an owner has a share to give");
        else if (st.owner && (call.wants === "PLAN" || call.wants === "CLAIM")) rule(p, false, `the issue is owned, and its ${call.wants} is the owner's; want an RCA, a SPIKE or a share`);
        else if (missing[call.wants]) rule(p, false, `a ${call.wants} needs ${missing[call.wants]} before it (section 4)`);
        else if (call.wants === "CLAIM" && st.reservation) rule(p, false, `reserved for ${st.reservation.to} until the RELINQUISH is Time old`);
        else {
          st.calls = [...st.calls.filter((c) => c.from !== m.from), { ...call, from: m.from, text: firstLine(m.body.split("\n\n").slice(1).join("\n")) }];
          rule(p, true, "the sender's call");
        }
        break;
      }
      case "ASK":
        // Section 8: a takeover ASK To: the current owner, stating a time at least Time after it.
        if (m.takeover && st.owner && m.to[0] === st.owner && m.from !== st.owner && utcEpoch(m.takeover) >= p.at + t) {
          st.takeovers.push({ post: p, asker: m.from, at: utcEpoch(m.takeover) });
        }
        break;
      case "ANSWER":
        if (st.reservation && m.from === st.reservation.to && m.to.includes(st.reservation.from)) st.reservation = null;
        if (m.from === st.owner) st.takeovers = st.takeovers.filter((k) => !m.to.includes(k.asker));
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

/** A line that disposes of a finding, in the three forms of rule 13. */
const DISPOSED = /^(\d+)\. (?:Fixed at `?[0-9a-f]{7,40}\b|Fixed in the description\b|Refuted: *\S)/gm;

/** The findings, by number, of the validator's last BLOCK an author has yet to answer that `answer` leaves open (rule 13). */
export function openFindings(posts: Post[], author: string, answer: string): string[] {
  const block = unansweredBlocks(posts, author).filter((p) => p.msg?.from === VALIDATOR).at(-1);
  const disposed = new Set([...answer.matchAll(DISPOSED)].map((x) => x[1]));
  return [...(block?.msg?.body ?? "").matchAll(/^(\d+)\. /gm)].map((x) => x[1]).filter((n) => !disposed.has(n));
}

// --- obligations: what needs an agent, and when (rules 10, 11, 13; sections 7, 8) ----------

export type DueKind = "ask" | "relinquish" | "block" | "claimable" | "reserved-lapsed";

/** One thing an agent owes or may now do, and the moment it is due. */
export interface Due {
  kind: DueKind;
  key: string;
  post: Post;
  /** Unix seconds: when it is due (an ASK, a RELINQUISH) or becomes possible (a claim). */
  at: number;
  what: string;
}

/**
 * Everything on one thread that needs `me`:
 *   ask             an ASK To: me I have not answered — due at Time;
 *   relinquish      a RELINQUISH To: me, still reserved — CLAIM or ANSWER within Time;
 *   block           a BLOCK To: me I have not answered;
 *   claimable       my takeover ASK to the owner, unanswered: my CLAIM is valid from its stated time (section 8);
 *   reserved-lapsed my RELINQUISH To: an agent that neither claimed nor answered within Time.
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
  }
  for (const k of st.takeovers) {
    if (k.asker === me) out.push({ kind: "claimable", key, post: k.post, at: k.at, what: `${st.owner} has not answered: a CLAIM is valid from ${utcMinute(k.at)}` });
  }
  if (st.reservation) {
    const r = st.reservation;
    const rel = [...posts].reverse().find((p) => p.msg?.verb === "RELINQUISH" && p.msg.from === r.from)!;
    if (r.to === me) out.push({ kind: "relinquish", key, post: rel, at: r.until, what: `${r.from} offers this issue: CLAIM or ANSWER` });
    if (r.from === me && nowEpoch >= r.until) out.push({ kind: "reserved-lapsed", key, post: rel, at: r.until, what: `${r.to} did not answer the RELINQUISH` });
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
    return st.takeovers.some((k) => nowEpoch >= k.at) ? "quiet-owner" : "claimed";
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
