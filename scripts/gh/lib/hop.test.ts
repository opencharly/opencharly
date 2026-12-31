import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasSection,
  accountSlug,
  assistedBy,
  buildMessage,
  callOf,
  capabilityBlock,
  capabilityOf,
  duesOn,
  issueState,
  liveMembers,
  messageProblems,
  normalised,
  openFindings,
  parseMessage,
  parseTrailerBlock,
  renderTrailerBlock,
  resolveIdentity,
  sameMessage,
  SQUASH_WRAP,
  trailerFields,
  trailerProblems,
  trailerWidthProblems,
  unansweredBlocks,
  utcMinute,
  verdictOn,
  workClass,
  type Identity,
  type Message,
  type On,
  type Post,
} from "./hop.ts";

const T = 60 * 60;
const HEAD1 = "9f2c4e1a7b3d5f60812e4c9a0b7d3e5f1a2c4b6d";
const HEAD2 = "5d8a0c3e9f1b7d2a4c6e8f0a1b3c5d7e9f2a4b6c";

type Opts = { to?: string[]; head?: string; stance?: "supports" | "refutes"; takeover?: string; body?: string };
/** A message in section 2's form, written by the one builder. */
const m = (verb: Message["verb"], from: string, o: Opts = {}): string =>
  buildMessage({
    verb,
    from,
    to: o.to ?? [],
    head: o.head,
    stance: verb === "SPIKE" ? (o.stance ?? "supports") : o.stance,
    takeover: o.takeover,
    body: o.body ?? "x-bee-x",
  });

let seq = 0;
function post(at: number, text: string, on: On = "issue"): Post {
  const msg = parseMessage(text, { as: "comment", on });
  assert.ok(msg, `fixture does not parse: ${text}`);
  return { id: String(++seq), at, login: "acct", msg };
}

const withPlan = (t0 = 0): Post[] => [post(t0 + 1, m("RCA", "a-bee-a")), post(t0 + 2, m("SPIKE", "b-bee-b")), post(t0 + 3, m("PLAN", "b-bee-b"))];
/** A takeover ASK posted at `at`, stating `after` seconds later as its time (section 8). */
const takeoverAsk = (at: number, from: string, owner: string, after = T) => post(at, m("ASK", from, { to: [owner], takeover: utcMinute(at + after) }));

test("the form: verb line, header, body, footer (section 2)", () => {
  const msg: Message = { verb: "PASS", from: "pr-validator", to: ["honey-swarm-drone"], head: HEAD1, body: "Checked.", harness: "charly review", session: "31338", model: "Anthropic Claude Opus 5.5", confidence: "analysed on a live system" };
  const text = buildMessage(msg);
  assert.equal(text, `## PASS\n\nFrom: pr-validator\nTo: honey-swarm-drone\nHead: ${HEAD1}\n\nChecked.\n\nHarness: charly review\nSession: 31338\nModel: Anthropic Claude Opus 5.5\nConfidence: analysed on a live system\n`);
  assert.ok(sameMessage(parseMessage(text), normalised(msg)));
  assert.equal(parseMessage("## CLAIM\n\nFrom: a-bee-a\n\nHarness: h\n")!.body, "", "a footer with no body");
  assert.equal(parseMessage("## CLAIM\n\nFrom: a-bee-a\n\ny \n \nz\n\nModel: m\n")!.body, "y \n \nz", "the body is kept as written");
  assert.ok(parseMessage("## CLAIM\r\n\r\nFrom: x-bee-x\r\n"), "CRLF line endings are normalised");
  assert.ok(parseMessage("## CLAIM\n\nFrom: x-bee-x"), "a missing final LF is added");
  const kept = parseMessage("## CLAIM\n\nFrom: a-bee-a\n\nx\n\nNote: y\nModel: m\n")!;
  assert.equal(kept.model, undefined, "a last paragraph that does not open with a footer field is body");
});

test("not a HOP message: the grammar, the argument, the footer (section 2)", () => {
  assert.equal(parseMessage("CLAIM\n\nFrom: x-bee-x\n"), null, "a bare verb is not a verb line");
  assert.equal(parseMessage("## CLAIM\nFrom: x-bee-x\n"), null, "the blank line after the verb line is required");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x-bee-x\nHarness: h\n\nbody\n"), null, "the old layout: a signature field in the header");
  assert.equal(parseMessage("## SPIKE\n\nFrom: x-bee-x\n\nSupports the RCA.\n"), null, "a SPIKE without supports or refutes");
  assert.equal(parseMessage("## CLAIM supports\n\nFrom: x-bee-x\n"), null, "an argument on a verb that takes none");
  assert.equal(parseMessage(`## ANSWER supports\n\nFrom: x-bee-x\nTo: y-bee-y\nHead: ${HEAD1}\n`), null, "another verb's stance");
  assert.equal(parseMessage("## ANSWER approves\n\nFrom: x-bee-x\nTo: y-bee-y\n"), null, "a decision that names no head");
  assert.equal(parseMessage("## ASK takeover 2026-12-11T15:00\n\nFrom: x-bee-x\nTo: y-bee-y\n"), null, "a takeover time without its Z");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x-bee-x\n\nb\n\nModel: m\nHarness: h\n"), null, "footer fields out of order");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x-bee-x\n\nb\n\nModel: m\nModel: m\n"), null, "a footer field twice");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x-bee-x\n\nb\n\nConfidence: very\n"), null, "a footer value is checked");
  assert.equal(parseMessage("## CLAIM\n\nFrom: x-bee-x\n\nb\n\nModel: m\nNote: y\n"), null, "a footer that opens with a field and then breaks the form");
});

test("To: and Head: exactly as section 3's table says", () => {
  assert.equal(parseMessage(m("PASS", "v-bee-v", { to: ["a-bee-a"] })), null, "a PASS needs Head:");
  assert.equal(parseMessage(m("DONE", "a-bee-a", { to: ["b-bee-b"] })), null, "DONE is not a verb (section 3)");
  assert.equal(parseMessage(m("ANSWER", "a-bee-a", { to: ["b-bee-b", "c-bee-c"] })), null, "an ANSWER has exactly one To:");
  assert.equal(parseMessage(m("CLAIM", "a-bee-a", { to: ["b-bee-b", "c-bee-c"] })), null, "a CLAIM has at most one To:");
  assert.ok(parseMessage(m("CLAIM", "a-bee-a", { to: ["b-bee-b"] })), "a CLAIM may address the owner it takes over from");
  assert.ok(parseMessage(m("RELINQUISH", "a-bee-a", { to: ["b-bee-b"] })) && parseMessage(m("RELINQUISH", "a-bee-a")), "a RELINQUISH offers an issue or gives it up");
  assert.equal(parseMessage(m("ASK", "a-bee-a", { to: ["b-bee-b", "c-bee-c"], takeover: "2026-12-11T15:00Z" })), null, "a takeover ASK addresses one agent");
  const takeover = m("ASK", "a-bee-a", { to: ["b-bee-b"], takeover: "2026-12-11T15:00Z" });
  assert.ok(parseMessage(takeover, { on: "issue" }), "a takeover ASK stands on the issue");
  assert.equal(parseMessage(takeover, { on: "pr" }), null, "a takeover ASK on a pull request has no effect");
  assert.equal(parseMessage(m("PLAN", "a-bee-a", { head: HEAD1 })), null, "a PLAN carries no Head:");
  assert.ok(parseMessage(m("ASK", "a-bee-a", { to: ["keeper"], head: HEAD1 }), { on: "pr" }), "an ASK on a pull request's thread may name a head");
  assert.equal(parseMessage(m("ASK", "a-bee-a", { to: ["keeper"], head: HEAD1 }), { on: "issue" }), null, "but not on an issue's thread");
  assert.ok(parseMessage(m("RCA", "pr-validator", { head: HEAD1 }), { on: "pr" }), "an RCA on a pull request's thread may name a head");
});

test("a description is an ISSUE or PR message; its footer is the trailer block", () => {
  const msg: Message = { verb: "ISSUE", from: "amber-honey-worker", to: [], body: "## Problem statement\nx\n\n---\n\nAll comments on this issue should use HOP.", harness: "Claude Code", session: "s-bee-s", model: "Anthropic Claude Opus 5.5", confidence: "documentation reviewed" };
  const text = buildMessage(msg);
  assert.match(text, /\n\nFrom: amber-honey-worker\nHarness: Claude Code\nSession: s-bee-s\nModel: Anthropic Claude Opus 5\.5\nConfidence: documentation reviewed\nAssisted-by: Claude Code Anthropic Claude Opus 5\.5\n$/);
  assert.ok(sameMessage(parseMessage(text, { as: "description" }), normalised(msg)));
  assert.deepEqual(trailerProblems(parseTrailerBlock(text)!), [], "its footer is the commit trailer block");
  assert.equal(parseMessage(text.replace(/\nFrom: amber-honey-worker\nHarness/, "\nFrom: someone-else-bee\nHarness")), null, "the footer's From: is the header's");
  assert.equal(parseMessage(text.replace(/Assisted-by: .*\n$/, "Assisted-by: forged\n")), null, "Assisted-by: is its derivation");
  assert.equal(parseMessage("## PR\n\nFrom: a-bee-a\n\n## Issue\nx\n\nHarness: h\n"), null, "a description's footer opens with From:");
  assert.equal(parseMessage(m("ISSUE", "a-bee-a", { to: ["b-bee-b"] })), null, "a description addresses no one");
  assert.equal(parseMessage(text, { as: "comment" }), null, "an ISSUE is never a comment");
  assert.equal(parseMessage(m("CLAIM", "a-bee-a"), { as: "description" }), null, "a description's verb is ISSUE or PR");
  assert.equal(parseMessage("## ISSUE\n\nFrom: your-hive-slug\n\n## Problem statement\nx\n", { as: "description" }), null, "the template's placeholder sender");
  assert.ok(parseMessage("## ISSUE\n\nFrom: your-hive-slug\n\n## Problem statement\nx\n"), "the template itself parses");
});

test("an account name written as a slug (section 12)", () => {
  assert.equal(accountSlug("Sync_Client"), "sync-client-worker");
  assert.equal(accountSlug("aitrawog"), "aitrawog-bee-worker");
  assert.equal(accountSlug("1password"), "password-bee-worker", "a single-word account maps to three words");
  assert.equal(accountSlug("--x--y--"), "x-y-worker", "runs of other characters are one hyphen, none at the ends");
  assert.equal(accountSlug("__"), "", "no letter or digit is no slug");
});

test("messageProblems enforces section 2, the takeover time and charly's required fields", () => {
  const ask: Message = { verb: "ASK", from: "a-bee-a", to: [], body: "q-bee-q" };
  assert.match(messageProblems(ask, []).join(), /an ASK carries at least 1 To:/);
  assert.match(messageProblems({ verb: "PASS", from: "v-bee-v", to: ["a-bee-a"], body: "" }, []).join(), /a PASS needs Head:/);
  assert.match(messageProblems({ verb: "SPIKE", from: "a-bee-a", to: [], body: "x-bee-x" }, []).join(), /a SPIKE's verb line says supports or refutes/);
  assert.match(messageProblems({ verb: "ANSWER", from: "k-bee-k", to: ["a-bee-a"], stance: "refuses", body: "x-bee-x" }, []).join(), /an ANSWER that refuses needs Head:/);
  assert.match(messageProblems({ verb: "ANSWER", from: "k-bee-k", to: ["a-bee-a"], head: HEAD1, stance: "supports", body: "x-bee-x" }, []).join(), /an ANSWER does not carry supports/);
  for (const stance of ["approves", "refuses", undefined] as const) assert.deepEqual(messageProblems({ verb: "ANSWER", from: "k-bee-k", to: ["a-bee-a"], head: HEAD1, stance, body: "x-bee-x" }, []), []);
  assert.match(messageProblems({ verb: "CLAIM", from: "a-bee-a", to: [], takeover: "2026-12-13T13:00Z", body: "" }, []).join(), /only an ASK carries takeover/);
  const now = Date.parse("2026-12-13T12:00:30Z") / 1000;
  const early: Message = { ...ask, to: ["b-bee-b"], takeover: "2026-12-13T13:00Z" };
  assert.match(messageProblems(early, [], now).join(), /earlier than Time from now \(2026-12-13T13:01Z\)/);
  assert.deepEqual(messageProblems({ ...early, takeover: "2026-12-13T13:01Z" }, [], now), []);
  const claim: Message = { verb: "CLAIM", from: "a-bee-a", to: [], body: "" };
  assert.match(messageProblems(claim).join(), /Harness: is required/);
  assert.deepEqual(messageProblems({ ...claim, harness: "h-bee-h", session: "s-bee-s", model: "m-bee-m", confidence: "syntax check only" }), []);
});

test("a CLAIM needs a PLAN, and the first valid CLAIM wins", () => {
  const noPlan = issueState("", [post(1, m("RCA", "a-bee-a")), post(2, m("CLAIM", "c-bee-c"))]);
  assert.equal(noPlan.owner, "");
  assert.match(noPlan.rulings.at(-1)!.why, /no PLAN/);
  const raced = issueState("", [...withPlan(), post(10, m("CLAIM", "c-bee-c")), post(11, m("CLAIM", "d-bee-d"))]);
  assert.equal(raced.owner, "c-bee-c");
  assert.equal(raced.rulings.at(-1)!.valid, false);
});

test("a PLAN needs an RCA and a supporting SPIKE — or the description's sections", () => {
  assert.equal(issueState("", [post(1, m("PLAN", "a-bee-a"))]).plan, null);
  const desc = "## Problem statement\nx\n\n## Root cause analysis\nThe cache key omits the tenant.\n\n## Spike\nSupports the RCA above: adding it fixes 5 of 5.\n";
  assert.ok(issueState(desc, [post(1, m("PLAN", "a-bee-a"))]).plan, "description sections count as RCA and SPIKE");
  const placeholder = "## Root cause analysis\nWhat the filer already knows or suspects about the cause, and the evidence for it.\n";
  assert.equal(issueState(placeholder, [post(1, m("PLAN", "a-bee-a"))]).plan, null, "an unfilled template section is not an RCA");
});

test("a section is filled only by its author: a template's comment, prompts or placeholder leave it empty", () => {
  const at = (text: string, h = "## Problem statement") => hasSection(`${h}\n${text}\n\n## Changes\nx`, h);
  assert.equal(at("<!-- What happened\nbefore. -->"), false, "a comment, over two lines");
  assert.equal(at("<!-- What. -->\n- Observed behaviour:\n- Impact: <!-- who -->"), false, "bare prompts");
  assert.equal(at("Why it happened, in brief, as the issue's root cause analysis found it.", "## Root cause analysis"), false, "the pull request template's placeholder");
  const problem = "What happened before this change, and what should happen instead, in brief.\n- Observed behaviour:\n- Expected behaviour:\n- Impact: who or what is affected, and how badly";
  assert.equal(at(problem), false, "the pull request template's problem statement, untouched");
  assert.equal(at(problem.replace("behaviour:\n", "behaviour: exit 1\n")), true, "the same with one prompt answered");
  assert.equal(at("How the change was checked: the commands, with their output.", "## Verification"), false, "the same holds for every section");
  assert.equal(at("<!-- What. -->\n- Observed behaviour: exit 1"), true, "one answered prompt");
  assert.equal(at("The sync ends."), true);
});

test("only a supporting spike admits a PLAN: the SPIKE's verb line says supports, the Spike section's first line Supports", () => {
  const rca = "## Problem statement\nx\n\n## Root cause analysis\nThe cache key omits the tenant.\n\n";
  const reproOnly = `${rca}## Spike\nThe failure, reproduced:\n\n\`\`\`\nrc=1\n\`\`\`\n`;
  const st = issueState(reproOnly, [post(1, m("PLAN", "a-bee-a"))]);
  assert.equal(st.hasSpike, false, "a Spike section that only reproduces the failure is no supporting spike");
  assert.equal(st.plan, null);
  assert.equal(workClass(reproOnly, [], false, 0), "needs-spike");
  const refuted = issueState("", [post(1, m("RCA", "a-bee-a")), post(2, m("SPIKE", "b-bee-b", { stance: "refutes" })), post(3, m("PLAN", "b-bee-b"))]);
  assert.equal(refuted.hasSpike, false, "a refuting SPIKE does not support");
  assert.equal(refuted.plan, null);
  assert.equal(refuted.rulings.at(-1)!.why, "no RCA and supporting SPIKE before it");
  const thenSupported = issueState("", [post(1, m("RCA", "a-bee-a")), post(2, m("SPIKE", "b-bee-b", { stance: "refutes" })), post(3, m("SPIKE", "b-bee-b")), post(4, m("PLAN", "b-bee-b"))]);
  assert.ok(thenSupported.plan, "a later supporting SPIKE admits the PLAN");
  assert.ok(issueState(`${rca}## Spike\nSupports the RCA above: adding the tenant fixes 5 of 5.\n`, [post(1, m("PLAN", "a-bee-a"))]).plan, "a Spike section whose first line is Supports counts as the filer's supporting SPIKE");
});

test("a SPIKE counts only after an RCA, and is ruled on when there is none", () => {
  const early = issueState("", [post(1, m("SPIKE", "b-bee-b"))]);
  assert.equal(early.hasSpike, false);
  assert.deepEqual(early.rulings.map((r) => [r.valid, r.why]), [[false, "no RCA before it to test"]]);
  assert.deepEqual(issueState("", [post(1, m("RCA", "a-bee-a")), post(2, m("SPIKE", "b-bee-b", { stance: "refutes" }))]).rulings, [], "a refuting SPIKE after an RCA is no fault");
});

test("an ANSWER disposes of a finding only by its number and one of the three forms of rule 13", () => {
  const block = post(1, m("BLOCK", "pr-validator", { to: ["a-bee-a"], head: HEAD1, body: "1. **C1 — x**\n   2. nested\n\n2. **L1 — y**\n\n3. **C8 — z**" }), "pr");
  const all = `1. Fixed at ${HEAD2}: x.\n2. Fixed in the description.\n3. Refuted: the test fails without it.`;
  const open = (answer: string, posts = [block]) => openFindings(posts, "a-bee-a", answer);
  assert.deepEqual(open(all), []);
  assert.deepEqual(open(all.replace(HEAD2, `\`${HEAD2.slice(0, 7)}\``)), [], "a commit may be short and in backticks");
  assert.deepEqual(open("All fixed."), ["1", "2", "3"]);
  assert.deepEqual(open(`1. Fixed.\n2. **L1:** fixed in the description.\n3. Refuted:`), ["1", "2", "3"], "no commit, another form, no evidence");
  assert.deepEqual(open("1. Refuted:\n2. Fixed in the description.\n3. Refuted: rc=0"), ["1"], "the next line is no evidence");
  assert.deepEqual(open("Later.", [block, post(2, m("ANSWER", "a-bee-a", { to: ["pr-validator"], head: HEAD2, body: all }), "pr")]), [], "an answered BLOCK asks for nothing more");
  assert.deepEqual(open("x-bee-x", []), [], "without a BLOCK nothing is open");
});

test("while owned, only the owner posts PLAN and RELINQUISH", () => {
  const st = issueState("", [...withPlan(), post(10, m("CLAIM", "c-bee-c")), post(11, m("PLAN", "x-bee-x")), post(13, m("RELINQUISH", "x-bee-x"))]);
  assert.equal(st.owner, "c-bee-c");
  assert.equal(st.planAuthor, "b-bee-b");
  assert.ok(st.rulings.slice(-2).every((r) => !r.valid));
});

test("a RELINQUISH To: an agent reserves the issue for Time (section 7)", () => {
  const base = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), post(20, m("RELINQUISH", "c-bee-c", { to: ["d-bee-d"] }))];
  assert.equal(issueState("", [...base, post(30, m("CLAIM", "e-bee-e"))]).owner, "", "another agent's CLAIM inside Time is void");
  assert.equal(issueState("", [...base, post(30, m("CLAIM", "d-bee-d", { to: ["c-bee-c"] }))]).owner, "d-bee-d", "the addressee may claim");
  assert.equal(issueState("", [...base, post(20 + T + 1, m("CLAIM", "e-bee-e"))]).owner, "e-bee-e", "after Time anyone may");
  const declined = [...base, post(25, m("ANSWER", "d-bee-d", { to: ["c-bee-c"] })), post(30, m("CLAIM", "e-bee-e"))];
  assert.equal(issueState("", declined).owner, "e-bee-e", "a decline ends the reservation");
});

test("a quiet owner loses the issue from the takeover ASK's stated time: the asker at it, any other agent Time later (section 8)", () => {
  const owned = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), takeoverAsk(120, "d-bee-d", "c-bee-c")];
  assert.equal(issueState("", [...owned, post(120 + T - 1, m("CLAIM", "d-bee-d"))]).owner, "c-bee-c", "the asker before the stated time");
  assert.equal(issueState("", [...owned, post(120 + T, m("CLAIM", "d-bee-d", { to: ["c-bee-c"] }))]).owner, "d-bee-d", "the asker at the stated time");
  assert.equal(issueState("", [...owned, post(120 + 2 * T - 1, m("CLAIM", "e-bee-e"))]).owner, "c-bee-c", "another agent before the stated time + Time");
  assert.equal(issueState("", [...owned, post(120 + 2 * T, m("CLAIM", "e-bee-e"))]).owner, "e-bee-e", "another agent at the stated time + Time");
  const later = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), takeoverAsk(120, "d-bee-d", "c-bee-c", 3 * T)];
  assert.equal(issueState("", [...later, post(120 + 3 * T - 1, m("CLAIM", "d-bee-d"))]).owner, "c-bee-c", "a later stated time governs");
  assert.equal(issueState("", [...later, post(120 + 3 * T, m("CLAIM", "d-bee-d"))]).owner, "d-bee-d");
  const plain = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), post(120, m("ASK", "d-bee-d", { to: ["c-bee-c"] }))];
  assert.equal(issueState("", [...plain, post(120 + 5 * T, m("CLAIM", "d-bee-d"))]).owner, "c-bee-c", "an ASK without takeover never leads to a takeover");
  const early = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), takeoverAsk(120, "d-bee-d", "c-bee-c", T - 120)];
  assert.equal(issueState("", [...early, post(120 + 5 * T, m("CLAIM", "d-bee-d"))]).owner, "c-bee-c", "a stated time earlier than Time after the ASK leads to none");
  const answered = [...owned, post(200, m("ANSWER", "c-bee-c", { to: ["d-bee-d"] })), post(120 + 2 * T, m("CLAIM", "d-bee-d"))];
  assert.equal(issueState("", answered).owner, "c-bee-c", "an ANSWER To: the asker keeps the issue against that asker");
  // e's stated time is the first whole minute at or after 130 + Time: 3780.
  const two = [...owned, takeoverAsk(130, "e-bee-e", "c-bee-c"), post(200, m("ANSWER", "c-bee-c", { to: ["d-bee-d"] })), post(3780, m("CLAIM", "e-bee-e"))];
  assert.equal(issueState("", two).owner, "e-bee-e", "an ANSWER to one asker leaves another asker's takeover standing");
  const relinquished = [...owned, post(200, m("RELINQUISH", "c-bee-c")), post(300, m("CLAIM", "x-bee-x")), post(120 + T, m("CLAIM", "d-bee-d"))];
  assert.equal(issueState("", relinquished).owner, "x-bee-x", "a RELINQUISH ends every takeover");
  const handedOver = [...owned, post(200, m("RELINQUISH", "c-bee-c", { to: ["x-bee-x"] })), post(210, m("CLAIM", "x-bee-x", { to: ["c-bee-c"] })), post(120 + 2 * T, m("CLAIM", "d-bee-d"))];
  assert.equal(issueState("", handedOver).owner, "x-bee-x", "after a change of owner, an ASK To: the previous owner leads to no takeover");
  const unowned = [...withPlan(), takeoverAsk(120, "d-bee-d", "c-bee-c"), post(120 + T, m("CLAIM", "e-bee-e"))];
  assert.equal(issueState("", unowned).owner, "e-bee-e", "a takeover ASK on an unowned issue is an ordinary question");
});

test("verdicts apply to their head; the latest on a head counts; a BLOCK is answered (rule 13)", () => {
  const posts = [
    post(1, m("BLOCK", "pr-validator", { to: ["a-bee-a"], head: HEAD1 }), "pr"),
    post(2, m("PASS", "pr-validator", { to: ["a-bee-a"], head: HEAD1 }), "pr"),
    post(3, m("BLOCK", "pr-validator", { to: ["a-bee-a"], head: HEAD1 }), "pr"),
  ];
  assert.equal(verdictOn(posts, HEAD1)!.msg!.verb, "BLOCK", "a later BLOCK overrides an earlier PASS");
  assert.equal(verdictOn(posts, HEAD2), null, "a new head needs a new verdict");
  assert.equal(verdictOn([post(4, m("PASS", "someone-bee-bee", { to: ["a-bee-a"], head: HEAD2 }), "pr")], HEAD2), null, "only the pr-validator's verdict counts");
  assert.equal(unansweredBlocks(posts, "a-bee-a").length, 2);
  assert.equal(unansweredBlocks([...posts, post(5, m("ANSWER", "a-bee-a", { to: ["pr-validator"], head: HEAD2 }), "pr")], "a-bee-a").length, 0);
});

test("duesOn lists what needs an agent and when", () => {
  const posts = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), takeoverAsk(120, "d-bee-d", "c-bee-c", 2 * T), post(200, m("RELINQUISH", "x-bee-x"))];
  const forC = duesOn("o/r#1", "", posts, "c-bee-c", 300);
  assert.deepEqual(forC.map((d) => [d.kind, d.at]), [["ask", 120 + T]]);
  const forD = duesOn("o/r#1", "", posts, "d-bee-d", 300);
  assert.deepEqual(forD.map((d) => [d.kind, d.at]), [["claimable", 120 + 2 * T]], "claimable at the stated time");
  const plain = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), post(100, m("ASK", "d-bee-d", { to: ["c-bee-c"] }))];
  assert.deepEqual(duesOn("o/r#1", "", plain, "d-bee-d", 300).map((d) => d.kind), [], "an ASK without takeover makes nothing claimable");
  const relinquished = [...withPlan(), post(10, m("CLAIM", "c-bee-c")), post(20, m("RELINQUISH", "c-bee-c", { to: ["d-bee-d"] }))];
  assert.deepEqual(duesOn("o/r#1", "", relinquished, "d-bee-d", 30).map((d) => d.kind), ["relinquish"]);
  assert.deepEqual(duesOn("o/r#1", "", relinquished, "c-bee-c", 20 + T + 1).map((d) => d.kind), ["reserved-lapsed"]);
});

test("workClass places an issue on its path", () => {
  assert.equal(workClass("", [], false, 0), "needs-rca");
  assert.equal(workClass("", [post(1, m("RCA", "a-bee-a"))], false, 0), "needs-spike");
  assert.equal(workClass("", [post(1, m("RCA", "a-bee-a")), post(2, m("SPIKE", "a-bee-a"))], false, 0), "needs-plan");
  assert.equal(workClass("", withPlan(), false, 0), "ready");
  assert.equal(workClass("", [...withPlan(), post(10, m("CLAIM", "c-bee-c"))], false, 20), "claimed");
  assert.equal(workClass("", [...withPlan(), post(10, m("CLAIM", "c-bee-c")), takeoverAsk(60, "d-bee-d", "c-bee-c")], false, 60 + T - 1), "claimed");
  assert.equal(workClass("", [...withPlan(), post(10, m("CLAIM", "c-bee-c")), takeoverAsk(60, "d-bee-d", "c-bee-c")], false, 60 + T), "quiet-owner");
});

test("a trailer line wider than the squash wrap is refused: GitHub word-wraps a squashed description at 72 columns", () => {
  assert.equal(SQUASH_WRAP, 72);
  const id: Identity = { agent: "honey-swarm-drone", harness: "Claude Code", session: "s1", model: "Anthropic Claude Opus 5.5", confidence: "analysed on a live system" };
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
  const id: Identity = { agent: "honey-swarm-drone", harness: "Claude Code", session: "s1", model: "Anthropic Claude Opus 5.5", confidence: "analysed on a live system" };
  const block = renderTrailerBlock(id);
  assert.match(block, /^Assisted-by: Claude Code Anthropic Claude Opus 5\.5$/m);
  const msg = `fix: x\n\nbody\n\n---\n\nAll comments should use HOP.\n\n${block}\n`;
  const t = parseTrailerBlock(msg)!;
  assert.deepEqual(trailerProblems(t), []);
  assert.equal(t["Assisted-by"], assistedBy(id.harness, id.model));
  assert.match(trailerProblems({ ...t, "Assisted-by": "Fake (fully tested and validated)" }).join(), /must be its derivation/);
  assert.match(trailerProblems({ ...t, Agent: "x-bee-x" }).join(), /'Agent:' is not a HOP trailer/);
  assert.equal(parseTrailerBlock(`${msg}\n---\n_Generated by [Claude Code](https://claude.ai/code)_\n`), null, "text after the block hides it");
});

test("a sub-agent with COORD_PARENT takes its own COORD_AGENT over the parent's recorded slug", () => {
  const env = { CLAUDE_CODE_SESSION_ID: "sess-parent", COORD_AGENT: "child-slug", COORD_PARENT: "parent-slug" };
  const rec = { agent: "parent-slug" }; // the session record belongs to the parent's harness session
  const child = resolveIdentity({}, env, rec, {}, { harness: "Claude Code", session: "sess-parent" });
  assert.equal(child.agent, "child-slug");
  assert.equal(child.parent, "parent-slug");
  assert.equal(child.session, "sess-parent");
  // without a parent stated, the recorded slug still wins over COORD_AGENT as before
  const top = resolveIdentity({}, { CLAUDE_CODE_SESSION_ID: "sess-parent" }, rec, {}, { harness: "Claude Code", session: "sess-parent" });
  assert.equal(top.agent, "parent-slug");
  assert.equal(top.parent, undefined);
});

const BLOCK = "Hive: hive:deploy\nProves: requires:kvm\nKnows: charly-vm-worker\nTakes: RCA, SPIKE";
const AWAY = "Hive: hive:deploy";
const status = (word: string, body: string, from = "a-bee-a") => `## STATUS ${word}\n\nFrom: ${from}\n\n${body}\n`;

test("STATUS: its argument, its thread and its capability block (section 2)", () => {
  const free = parseMessage(status("available", `${BLOCK}\n\nAnything small.`))!;
  assert.deepEqual(capabilityOf(free), { hive: "hive:deploy", proves: ["requires:kvm"], knows: ["charly-vm-worker"], takes: ["RCA", "SPIKE"] });
  assert.equal(capabilityBlock(capabilityOf(free)!), BLOCK);
  assert.ok(parseMessage(status("working", `${BLOCK}\nOn: opencharly/charly#7`), { on: "hive" }));
  assert.ok(parseMessage(status("away", AWAY), { on: "hive" }));
  const knowsNone = parseMessage(status("available", BLOCK.replace("Knows: charly-vm-worker", "Knows: none")))!;
  assert.deepEqual(capabilityOf(knowsNone), { hive: "hive:deploy", proves: ["requires:kvm"], knows: ["none"], takes: ["RCA", "SPIKE"] }, "Knows: none is a valid sentinel");
  for (const [why, text] of [
    ["an unknown argument", status("idle", BLOCK)],
    ["no argument", status("available", BLOCK).replace(" available", "")],
    ["working without On:", status("working", BLOCK)],
    ["away with Proves:", status("away", BLOCK)],
    ["a step no path has", status("available", BLOCK.replace("SPIKE", "DONE"))],
    ["a field of another name", status("available", BLOCK.replace("Knows:", "Skill:"))],
    ["an Until: field", status("available", `${BLOCK.replace("Hive: hive:deploy", "Hive: hive:deploy\nUntil: 1970-01-01T10:00Z")}`)],
    ["an empty list", status("available", BLOCK.replace("charly-vm-worker", ""))],
    ["a field twice", status("available", `${BLOCK}\nTakes: RCA`)],
    ["a To:", status("available", BLOCK).replace("From: a-bee-a", "From: a-bee-a\nTo: b-bee-b")],
  ]) assert.equal(parseMessage(text), null, why);
  for (const on of ["issue", "pr"] as const) assert.equal(parseMessage(status("available", BLOCK), { on }), null, `a STATUS on ${on}`);
  assert.equal(parseMessage(m("ASK", "a-bee-a", { to: ["b-bee-b"] }), { on: "hive" }), null, "an ASK has no effect on a hive's thread");
  assert.match(messageProblems({ ...free, body: BLOCK.replace("Hive: hive:deploy\n", "") }, []).join(), /opens with exactly Hive:/);
  assert.match(messageProblems({ ...free, stance: undefined }, []).join(), /says available or working or away/);
});

test("a hive's members: the latest STATUS of each, while it is within the Bound (rule 16)", () => {
  const on = (at: number, text: string) => post(at, text, "hive");
  const at = 9 * T;
  const posts = [on(at, status("available", BLOCK)), on(at + 1, status("available", BLOCK, "b-bee-b")), on(at + 2, status("working", `${BLOCK}\nOn: opencharly/charly#7`, "b-bee-b"))];
  const names = (ps: Post[], now: number, hive = "hive:deploy") => liveMembers(ps, hive, now).map((x) => `${x.slug} ${x.stance}`);
  assert.deepEqual(names(posts, at + 60), ["a-bee-a available", "b-bee-b working"], "the latest one counts");
  assert.deepEqual(names(posts, at + 24 * T + 60), [], "a STATUS past the Bound is no membership");
  assert.deepEqual(names([...posts, on(at + 3, status("away", AWAY))], at + 60), ["b-bee-b working"], "away ends it");
  assert.deepEqual(names(posts, at + 60, "hive:security"), [], "another hive's STATUS counts nowhere else");
  assert.deepEqual(names([on(10 * T + 1, status("available", BLOCK))], 10 * T + 2), ["a-bee-a available"], "the Bound starts at the posting");
  const odd = at + 30;
  assert.deepEqual(names([on(odd, status("available", BLOCK))], odd + 24 * T - 1), ["a-bee-a available"], "a STATUS posted mid-minute stands until the exact Bound");
  assert.deepEqual(names([on(odd, status("available", BLOCK))], odd + 24 * T + 1), [], "and ends at the exact Bound, not at the truncated minute");
});

const help = (from: string, wants = "SPIKE", needs = "requires:kvm") => `## HELP\n\nFrom: ${from}\n\nWants: ${wants}\nNeeds: ${needs}\n\nTry it on a virtual machine.\n`;

test("HELP: its thread and its call block (section 2)", () => {
  const msg = parseMessage(help("a-bee-a"), { on: "issue" })!;
  assert.deepEqual(callOf(msg), { wants: "SPIKE", needs: ["requires:kvm"] });
  assert.equal(parseMessage(help("a-bee-a"), { on: "pr" }), null, "a HELP stands on the issue");
  assert.equal(parseMessage(help("a-bee-a"), { on: "hive" }), null);
  assert.equal(parseMessage(help("a-bee-a").replace("From: a-bee-a", "From: a-bee-a\nTo: b-bee-b")), null, "to ask one session is an ASK");
  assert.equal(parseMessage(help("a-bee-a", "DONE")), null);
  assert.equal(parseMessage(help("a-bee-a").replace("Needs: requires:kvm", "Needs: requires:kvm\nUntil: 1970-01-01T10:00Z")), null, "a HELP carries no Until:");
  assert.deepEqual(messageProblems(msg, [], 9 * T, 60, "issue"), []);
  assert.match(messageProblems({ ...msg, body: msg.body.split("\n\n")[0] }, [], 9 * T).join(), /what counts as done/);
});

test("a call for help stands until its answer, a change of owner or the sender's next call (rule 17)", () => {
  const at = 9 * T;
  const open = (posts: Post[]) => issueState("", posts).calls.map((c) => `${c.from} ${c.wants}`);
  const called = [...withPlan(), post(at, help("x-bee-x"))];
  assert.deepEqual(open(called), ["x-bee-x SPIKE"]);
  assert.deepEqual(open([...called, post(at + 1, m("RCA", "y-bee-y"))]), ["x-bee-x SPIKE"], "another step does not answer it");
  assert.deepEqual(open([...called, post(at + 1, m("SPIKE", "y-bee-y", { stance: "refutes" }))]), [], "the wanted step ends it, whatever it finds");
  assert.deepEqual(open([...called, post(at + 1, help("x-bee-x", "RCA")), post(at + 2, help("z-bee-z"))]), ["x-bee-x RCA", "z-bee-z SPIKE"], "one call stands for each sender");
  assert.deepEqual(open([...called, post(at + 1, m("CLAIM", "y-bee-y"))]), [], "a new owner ends it");
  assert.deepEqual(open([post(at, help("x-bee-x", "RCA")), post(at + 1, m("RCA", "y-bee-y"))]), [], "an RCA answers a call for one");
  assert.deepEqual(open([post(at, help("x-bee-x", "share"))]), [], "nobody has a share of an unowned issue to give");
  const owned = [...withPlan(), post(at, m("CLAIM", "o-bee-o"))];
  assert.deepEqual(open([...owned, post(at + 1, help("x-bee-x"))]), [], "on an owned issue only the owner calls");
  assert.deepEqual(open([...owned, post(at + 1, help("o-bee-o", "share"))]), ["o-bee-o share"]);
  for (const step of ["PLAN", "CLAIM"]) assert.deepEqual(open([...owned, post(at + 1, help("o-bee-o", step))]), [], `on an owned issue nobody else can answer with a ${step}`);
  for (const step of ["RCA", "SPIKE"]) assert.deepEqual(open([...owned, post(at + 1, help("o-bee-o", step))]), [`o-bee-o ${step}`]);
  const [rca, spike, plan] = withPlan();
  const calls = (before: Post[], step: string) => open([...before, post(at, help("x-bee-x", step))]).length;
  assert.deepEqual([calls([], "RCA"), calls([], "SPIKE"), calls([rca], "SPIKE")], [1, 0, 1], "a SPIKE needs an RCA before it");
  assert.deepEqual([calls([spike], "PLAN"), calls([rca], "PLAN"), calls([rca, spike], "PLAN")], [0, 0, 1], "a PLAN needs both");
  assert.deepEqual([calls([rca, spike], "CLAIM"), calls([rca, spike, plan], "CLAIM")], [0, 1], "a CLAIM needs a PLAN");
  const offered = [...owned, post(at + 1, m("RELINQUISH", "o-bee-o", { to: ["y-bee-y"] }))];
  assert.deepEqual(open([...offered, post(at + 2, help("x-bee-x", "CLAIM"))]), [], "a reserved issue is nobody else's to claim");
  assert.deepEqual(open([...owned, post(at + 1, help("o-bee-o", "share")), post(at + 2, m("PLAN", "o-bee-o"))]), [], "the next PLAN ends a call for a share");
  assert.deepEqual(open([...owned, post(at + 1, help("o-bee-o", "share")), post(at + 2, m("RELINQUISH", "o-bee-o"))]), []);
});
