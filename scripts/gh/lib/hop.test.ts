import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assistedBy,
  buildMessage,
  duesOn,
  issueState,
  messageProblems,
  parseMessage,
  parseTrailerBlock,
  renderTrailerBlock,
  SQUASH_WRAP,
  trailerFields,
  trailerProblems,
  trailerWidthProblems,
  unansweredBlocks,
  verdictOn,
  workClass,
  type Identity,
  type Message,
  type Post,
} from "./hop.ts";

const T = 60 * 60;
const HEAD1 = "9f2c4e1a7b3d5f60812e4c9a0b7d3e5f1a2c4b6d";
const HEAD2 = "5d8a0c3e9f1b7d2a4c6e8f0a1b3c5d7e9f2a4b6c";

let seq = 0;
function post(at: number, text: string): Post {
  const msg = parseMessage(text);
  assert.ok(msg, `fixture does not parse: ${text}`);
  return { id: String(++seq), at, login: "acct", msg };
}
const m = (verb: string, from: string, opts: { to?: string[]; head?: string; body?: string } = {}) =>
  [`## ${verb}`, "", `From: ${from}`, ...(opts.to ?? []).map((t) => `To: ${t}`), ...(opts.head ? [`Head: ${opts.head}`] : []), "", opts.body ?? (verb === "SPIKE" ? "Supports the RCA above." : "x")].join("\n");

const withPlan = (t0 = 0): Post[] => [post(t0 + 1, m("RCA", "a")), post(t0 + 2, m("SPIKE", "b")), post(t0 + 3, m("PLAN", "b"))];

test("the grammar: a message round-trips, and a comment outside it is not a message", () => {
  const msg: Message = { verb: "BLOCK", from: "pr-validator", to: ["sync-client"], head: HEAD1, harness: "charly review", body: "1. finding" };
  assert.deepEqual(parseMessage(buildMessage(msg)), msg);
  assert.equal(parseMessage("CLAIM\n\nFrom: x\n"), null, "a bare verb is not a verb line");
  assert.equal(parseMessage("## CLAIM\nFrom: x\n"), null, "the blank line after the verb line is required");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x\nHead: zz\n"), null, "Head: is a commit id");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x\nModel: a\nModel: b\n"), null, "a field appears at most once");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x\nModel: a\nTo: y\n"), null, "To: lines come before the optional fields");
  assert.ok(parseMessage("## CLAIM\r\n\r\nFrom: x\r\n"), "CRLF line endings are normalised");
});

test("messageProblems enforces section 2 and charly's required fields", () => {
  const ask: Message = { verb: "ASK", from: "a", to: [], body: "q" };
  assert.match(messageProblems(ask, []).join(), /ASK needs at least one To/);
  const pass: Message = { verb: "PASS", from: "pr-validator", to: ["a"], body: "" };
  assert.match(messageProblems(pass, []).join(), /needs exactly one To: \(the author\) and Head:/);
  const claim: Message = { verb: "CLAIM", from: "a", to: [], body: "" };
  assert.match(messageProblems(claim).join(), /Harness: is required/);
  assert.deepEqual(messageProblems({ ...claim, harness: "h", session: "s", model: "m", confidence: "syntax check only" }), []);
  const spike: Message = { verb: "SPIKE", from: "a", to: [], body: "SPIKE (x#1, x#2). Supports the RCA above." };
  assert.match(messageProblems(spike, []).join(), /a SPIKE's first line begins with Supports or Refutes/);
  assert.deepEqual(messageProblems({ ...spike, body: "Supports the RCA above.\nCandidate: z." }, []), []);
  assert.deepEqual(messageProblems({ ...spike, body: "\nRefutes the RCA above." }, []), []);
  assert.match(messageProblems({ ...spike, body: "Supportsish" }, []).join(), /first line begins with Supports or Refutes/);
});

test("a CLAIM needs a PLAN, and the first valid CLAIM wins", () => {
  const noPlan = issueState("", [post(1, m("RCA", "a")), post(2, m("CLAIM", "c"))]);
  assert.equal(noPlan.owner, "");
  assert.match(noPlan.rulings.at(-1)!.why, /no PLAN/);
  const raced = issueState("", [...withPlan(), post(10, m("CLAIM", "c")), post(11, m("CLAIM", "d"))]);
  assert.equal(raced.owner, "c");
  assert.equal(raced.rulings.at(-1)!.valid, false);
});

test("a PLAN needs an RCA and a supporting SPIKE — or the description's sections", () => {
  assert.equal(issueState("", [post(1, m("PLAN", "a"))]).plan, null);
  const desc = "## Problem statement\nx\n\n## Root cause analysis\nThe cache key omits the tenant.\n\n## Spike\nSupports the RCA above: adding it fixes 5 of 5.\n";
  assert.ok(issueState(desc, [post(1, m("PLAN", "a"))]).plan, "description sections count as RCA and SPIKE");
  const placeholder = "## Root cause analysis\nWhat the filer already knows or suspects about the cause, and the evidence for it.\n";
  assert.equal(issueState(placeholder, [post(1, m("PLAN", "a"))]).plan, null, "an unfilled template section is not an RCA");
});

test("only a supporting spike admits a PLAN: its first line begins with Supports (section 3, rule 2)", () => {
  const rca = "## Problem statement\nx\n\n## Root cause analysis\nThe cache key omits the tenant.\n\n";
  const reproOnly = `${rca}## Spike\nThe failure, reproduced:\n\n\`\`\`\nrc=1\n\`\`\`\n`;
  const st = issueState(reproOnly, [post(1, m("PLAN", "a"))]);
  assert.equal(st.hasSpike, false, "a Spike section that only reproduces the failure is no supporting spike");
  assert.equal(st.plan, null);
  assert.equal(workClass(reproOnly, [], false, 0), "needs-spike");
  const refuted = issueState("", [post(1, m("RCA", "a")), post(2, m("SPIKE", "b", { body: "Refutes the RCA above.\nCandidate: z; rc=1 with and without it." })), post(3, m("PLAN", "b"))]);
  assert.equal(refuted.hasSpike, false, "a refuting SPIKE does not support");
  assert.equal(refuted.plan, null);
  assert.equal(refuted.rulings.at(-1)!.why, "no RCA and supporting SPIKE before it");
  const thenSupported = issueState("", [post(1, m("RCA", "a")), post(2, m("SPIKE", "b", { body: "Refutes the RCA above." })), post(3, m("SPIKE", "b", { body: "Supports the RCA above." })), post(4, m("PLAN", "b"))]);
  assert.ok(thenSupported.plan, "a later supporting SPIKE admits the PLAN");
  assert.ok(issueState(`${rca}## Spike\nSupports the RCA above: adding the tenant fixes 5 of 5.\n`, [post(1, m("PLAN", "a"))]).plan, "a Spike section whose first line is Supports counts as the filer's supporting SPIKE");
});

test("while owned, only the owner posts PLAN, RELEASE and DONE", () => {
  const st = issueState("", [...withPlan(), post(10, m("CLAIM", "c")), post(11, m("PLAN", "x")), post(12, m("DONE", "x")), post(13, m("RELEASE", "x"))]);
  assert.equal(st.owner, "c");
  assert.equal(st.planAuthor, "b");
  assert.ok(st.rulings.slice(-3).every((r) => !r.valid));
});

test("a RELEASE To: an agent reserves the issue for T (section 7)", () => {
  const base = [...withPlan(), post(10, m("CLAIM", "c")), post(20, m("RELEASE", "c", { to: ["d"] }))];
  assert.equal(issueState("", [...base, post(30, m("CLAIM", "e"))]).owner, "", "another agent's CLAIM inside T is void");
  assert.equal(issueState("", [...base, post(30, m("CLAIM", "d"))]).owner, "d", "the addressee may claim");
  assert.equal(issueState("", [...base, post(20 + T + 1, m("CLAIM", "e"))]).owner, "e", "after T anyone may");
  const declined = [...base, post(25, m("ANSWER", "d", { to: ["c"] })), post(30, m("CLAIM", "e"))];
  assert.equal(issueState("", declined).owner, "e", "a decline ends the reservation");
});

test("a quiet owner loses the issue at T (own ASK) or 2T (another agent's) (section 8)", () => {
  const owned = [...withPlan(), post(10, m("CLAIM", "c")), post(100, m("ASK", "d", { to: ["c"] }))];
  assert.equal(issueState("", [...owned, post(100 + T - 1, m("CLAIM", "d"))]).owner, "c", "before T");
  assert.equal(issueState("", [...owned, post(100 + T, m("CLAIM", "d"))]).owner, "d", "the asker at T");
  assert.equal(issueState("", [...owned, post(100 + T, m("CLAIM", "e"))]).owner, "c", "another agent at T");
  assert.equal(issueState("", [...owned, post(100 + 2 * T, m("CLAIM", "e"))]).owner, "e", "another agent at 2T");
  const answered = [...owned, post(200, m("ANSWER", "c", { to: ["d"] })), post(100 + 2 * T, m("CLAIM", "d"))];
  assert.equal(issueState("", answered).owner, "c", "an ANSWER keeps the issue");
});

test("verdicts apply to their head; the latest on a head counts; a BLOCK is answered (rule 13)", () => {
  const posts = [
    post(1, m("BLOCK", "pr-validator", { to: ["a"], head: HEAD1 })),
    post(2, m("PASS", "pr-validator", { to: ["a"], head: HEAD1 })),
    post(3, m("BLOCK", "pr-validator", { to: ["a"], head: HEAD1 })),
  ];
  assert.equal(verdictOn(posts, HEAD1)!.msg!.verb, "BLOCK", "a later BLOCK overrides an earlier PASS");
  assert.equal(verdictOn(posts, HEAD2), null, "a new head needs a new verdict");
  assert.equal(verdictOn([post(4, m("PASS", "someone", { to: ["a"], head: HEAD2 }))], HEAD2), null, "only the validator's verdict counts");
  assert.equal(unansweredBlocks(posts, "a").length, 2);
  assert.equal(unansweredBlocks([...posts, post(5, m("ANSWER", "a", { to: ["pr-validator"], head: HEAD2 }))], "a").length, 0);
});

test("duesOn lists what needs an agent and when", () => {
  const posts = [...withPlan(), post(10, m("CLAIM", "c")), post(100, m("ASK", "d", { to: ["c"] })), post(200, m("RELEASE", "x"))];
  const forC = duesOn("o/r#1", "", posts, "c", 300);
  assert.deepEqual(forC.map((d) => [d.kind, d.at]), [["ask", 100 + T]]);
  const forD = duesOn("o/r#1", "", posts, "d", 300);
  assert.deepEqual(forD.map((d) => [d.kind, d.at]), [["claimable", 100 + T]]);
  const released = [...withPlan(), post(10, m("CLAIM", "c")), post(20, m("RELEASE", "c", { to: ["d"] }))];
  assert.deepEqual(duesOn("o/r#1", "", released, "d", 30).map((d) => d.kind), ["release"]);
  assert.deepEqual(duesOn("o/r#1", "", released, "c", 20 + T + 1).map((d) => d.kind), ["reserved-lapsed"]);
});

test("workClass places an issue on its path", () => {
  assert.equal(workClass("", [], false, 0), "needs-rca");
  assert.equal(workClass("", [post(1, m("RCA", "a"))], false, 0), "needs-spike");
  assert.equal(workClass("", [post(1, m("RCA", "a")), post(2, m("SPIKE", "a"))], false, 0), "needs-plan");
  assert.equal(workClass("", withPlan(), false, 0), "ready");
  assert.equal(workClass("", [...withPlan(), post(10, m("CLAIM", "c"))], false, 20), "claimed");
  assert.equal(workClass("", [...withPlan(), post(10, m("CLAIM", "c")), post(20, m("ASK", "d", { to: ["c"] }))], false, 20 + 2 * T), "quiet-owner");
  assert.equal(workClass("", [...withPlan(), post(10, m("CLAIM", "c"))], true, 20), "done-missing");
});

test("a trailer line wider than the squash wrap is refused: GitHub word-wraps a squashed description at 72 columns", () => {
  assert.equal(SQUASH_WRAP, 72);
  const id: Identity = { agent: "sync-client", harness: "Claude Code", session: "s1", model: "Anthropic Claude Opus 5.5", confidence: "analysed on a live system" };
  assert.deepEqual(trailerWidthProblems(trailerFields(id)), []);
  for (const line of renderTrailerBlock(id).split("\n")) assert.ok(line.length <= SQUASH_WRAP, line);
  // "Assisted-by: " (13) + "Claude Code " (12) + a 48-character model = 73 columns: one past the wrap.
  const wide: Identity = { ...id, model: "Anthropic Claude Opus 5.5 Extended Thinking Prev" };
  const problems = trailerWidthProblems(trailerFields(wide));
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], /^Assisted-by: is 73 columns, wider than the 72/);
  const t = parseTrailerBlock(renderTrailerBlockUnchecked(wide))!;
  assert.match(trailerProblems(t).join("\n"), /Assisted-by: is 73 columns/);
  // exactly 72 is kept whole
  const edge: Identity = { ...id, model: "Anthropic Claude Opus 5.5 Extended Thinking Pre" };
  assert.deepEqual(trailerWidthProblems(trailerFields(edge)), []);
});

const renderTrailerBlockUnchecked = (id: Identity) => trailerFields(id).map(([k, v]) => `${k}: ${v}`).join("\n");

test("the trailer block: Assisted-by is derived, Agent: is refused, a --- line is no divider", () => {
  const id: Identity = { agent: "sync-client", harness: "Claude Code", session: "s1", model: "Anthropic Claude Opus 5.5", confidence: "analysed on a live system" };
  const block = renderTrailerBlock(id);
  assert.match(block, /^Assisted-by: Claude Code Anthropic Claude Opus 5\.5$/m);
  const msg = `fix: x\n\nbody\n\n---\n\nAll comments should use HOP.\n\n${block}\n`;
  const t = parseTrailerBlock(msg)!;
  assert.deepEqual(trailerProblems(t), []);
  assert.equal(t["Assisted-by"], assistedBy(id.harness, id.model));
  assert.match(trailerProblems({ ...t, "Assisted-by": "Fake (fully tested and validated)" }).join(), /must be its derivation/);
  assert.match(trailerProblems({ ...t, Agent: "x" }).join(), /'Agent:' is not a HOP trailer/);
  assert.equal(parseTrailerBlock(`${msg}\n---\n_Generated by [Claude Code](https://claude.ai/code)_\n`), null, "text after the block hides it");
});
