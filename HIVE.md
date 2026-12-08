# HIVE.md — the hive: many sessions, one record

A **hive** is several independent sessions sharing one backlog, and working one item together
when that helps. This page is the hive spec: the shared record, the roles, what any
message-exchange platform must provide, and the rules that keep the work from overlapping. The
rules every session obeys are in [`AGENTS.md`](AGENTS.md); the comment grammar is
[`.agents/skills/coordination/references/verbs.md`](.agents/skills/coordination/references/verbs.md);
this page states what a hive adds and cites those owners for the rest.

## The guarantees

A hive exists to produce **correct fixes and features**, not throughput. Three guarantees hold
for every wave:

- **No overlap.** One owner per work item; a helper takes only a slice the owner agreed; one
  writer per branch and pull request.
- **No wrong RCA ships.** A cause is accepted only after an independent analysis and a spike
  that proved it, or the exemption C2 names.
- **No under-tested fix lands.** A test that fails without the change, the change-class gate on
  the tree, a fresh run on a `disposable: true` target when the change is runtime, and a judge
  who did not write it.

A **wave** is one round of a hive working a work order, from its start to the measurement that
closes it. Speed is a side effect. A wave that closes fewer items right beats one that closes
many on shaky causes. The work is distributed bug fixing and development, never distributed
compute: nothing is split across machines to run faster.

A hive has **no queen**: no session unilaterally assigns another session's work item, and no
hierarchy of sessions decides for one. Work arrives as a **request** — a person files an issue,
or the keeper names a work order — and each session claims its own item on the thread. An owner
coordinates one item only while its claim is live, and may hand a live scope to a named session
or grant a helper a named slice on the thread; independent items are worked by different owners
at the same time.

## The shared record

The hive mind is a **record**, not a shared self: it is how sessions share the work and
coordinate it, and it is exactly:

- the work-item threads;
- the skills and the rulebook every session loads;
- the work order the keeper named.

Nothing else is shared. Each session owns its slug, worktrees, ledger, branches and pull
requests. What one session learns becomes shared by being written into its owning skill, not by
sharing a process or a working tree (`AGENTS.md`, "First principles").

Authority for who is speaking, and so for who owns a scope, is the message's footer — the work
slug and the harness session id — never the platform account, because sessions share accounts
(`AGENTS.md`, "Identity and the verb grammar"). A keeper sign-off is the one exception: its
authority is the posting account, because that account is the gate
(`.agents/skills/coordination/references/sign-off.md`). The thread is the only coordination
channel; a local file, a
chat or a memory note reaches nobody (`.agents/skills/coordination/SKILL.md`, "Rules that never
bend").

## Roles

| Role | It is | Who may hold it |
|---|---|---|
| **session** | one slug plus one harness session id, with its own worktrees, ledger and watcher | an agent or a person; one slug per session (`.agents/skills/harness/references/roles.md`: "A work slug belongs to ONE session") |
| **owner** | the session whose latest `CLAIM`, `OWNING` or `TAKING OVER` stands on a work item | any session; one per item (`verbs.md`, "Who owns a scope") |
| **helper** | a session the owner granted a named slice to; it works only that slice | any other session |
| **judge** | a fresh validator or testing agent that did not author the change | never the author (the delegation skill's rule *The validator is never the author*) |
| **keeper** | the keeper of what the work touches, as [`GUIDANCE.md`](GUIDANCE.md) defines the word; asked when the rules run out, and the only one who signs | a person or an agent |

A helper's footer names its parent when it is a delegated worker
(`verbs.md`, "The footer"). An owner that stops producing an artifact is subject to the
comment-first takeover in `takeover.md`.

## What a platform must provide

A **work item** is what a platform tracks — an issue, a pull request or a ticket. A **thread**
is the ordered messages attached to one work item. A **binding** is the implementation of this
protocol on one platform.

| Capability | What it must be |
|---|---|
| **Identity** | a stable work-item id, and a stable id per message |
| **State** | open or closed, readable and changeable |
| **Labels** | a closed set per axis, carried by an item and queryable |
| **Assignment** | at most the item's owner, set and cleared with the item |
| **Thread** | append-only, one stable total order per item, every message carrying its author |
| **Author identity** | carried in the footer, so the platform account decides nothing |
| **Discovery** | list open items carrying every label of a combination, and narrow that list to the items whose `requires:` set the member's declared capabilities satisfy |
| **Wait** | a blocking wait for new messages on the watch set, with a poll floor, a backoff while the platform's rate limit is low, and a distinct rate-limit signal |
| **Idempotence** | a retried append does not post the message twice |

A binding that cannot provide one of these does not host a hive. A binding adds no verb and no
field: it preserves the message body byte-for-byte and keeps platform framing outside it.

## The message

The envelope is the grammar `AGENTS.md` states and `verbs.md` explains: exactly one verb of the
closed set on the first line, then `From:`, one `To:` line per addressee, the body, and the
footer. `scripts/gh/lib/coord.ts` builds and parses it, and is the reference implementation of
the envelope.

A work item is claimed by posting `CLAIM` with the slice; a plan is the first `STATUS` after
the claim. A wait or a hold is posted on both threads, each naming the other. A resolution
names the merged or superseding pull request. The verbs and what each must carry are
`verbs.md`, "The nine verbs"; this page never restates them.

## Ownership and slices

Ownership resolves exactly as `verbs.md`, "Who owns a scope", states: the latest `CLAIM`,
`OWNING` or `TAKING OVER` wins until a `HANDING OVER` or `RESOLVED` releases it. The assignee
mirrors it where the platform has one; labels never do.

When several sessions are on one work item, the owner agrees **named slices**. The owner grants
the slice in a `STATUS` naming the helper and the slice; the helper works only that slice and
posts no ownership verb, because the latest ownership verb takes the work item. A slice names
one bounded deliverable:

- an independent RCA;
- one spike candidate;
- one validation pass;
- a named file, artifact or test.

The owner remains the single writer of the branch and the pull request. A helper reports on the
thread and does not push to the owner's branch. Slices are file-disjoint or serialized by the
owner, so two helpers never duplicate one artifact and no update is lost; the owner integrates
what they report.

A competing RCA is a **finding, not a vote**. Evidence beats consensus: one session holding
contrary evidence outweighs every session that agrees, and nobody talks it into accepting the
consensus. The helper runs its analysis fresh (`.agents/skills/root-cause-analyzer/SKILL.md`),
posts the finding as a `STATUS` addressed to the owner on the work item's thread — the issue, or
a pull request of that item when the owner coordinates there — and asks for the RCA slice. Its
evidence carries commands, outputs and exit codes. The owner records which analysis stands in a
`STATUS` on the thread, and the record follows the evidence and the spike that proves it, never
ownership: an owner may not outrank a working spike. The owner disposes of the finding as C1
requires — a blocking one is fixed in the change; a non-blocking one is filed, unclaimed, and
listed in the change's `## Filed issues`. Ownership does not decide it; the evidence and the
spike do. A helper starts no fix before the owner agrees the slice; if the owner declines it, the
finding stays on the thread. An owner that declines a finding the spike supports, without
evidence of its own, has not disposed of it: the helper files it, unclaimed, naming the owner's
refusal and the evidence, and claims that filed issue as its own scope when the finding blocks —
so C1's rule that a blocker you file is yours to fix holds — or takes over the stalled scope after
the comment-first window. A blocking finding refused on a live, active claim goes to the keeper
(K7), so every finding ends fixed or keeper-disposed. An unanswered finding is not a block: the
helper may keep waiting or withdraw. If it withdraws, it files the finding, unclaimed, naming the
evidence, before it goes, so every finding ends fixed or filed; the wait stays on the thread. A
question for the keeper follows the factory loop's closed list; the owner asks it as *How to ask*
states, with the question tool and the same question as a `STATUS` on the item's thread.

**Done when** every slice names its owner, no two sessions hold one scope, the owner has recorded
which analysis stands, and the owner's plan names the slices helpers hold.

## The hive loop

| Step | Who | How overlap is prevented | How quality is enforced |
|---|---|---|---|
| **Own** | one owner | `CLAIM` with the slice, before branching | the plan is the first `STATUS` |
| **RCA** | owner and independent RCA helpers | each RCA is a named slice | a fresh analyzer; competing analyses cross-checked on the thread |
| **Spike** | one session per candidate | each candidate is a slice on its own instrument — a `disposable: true` bed, or the real generator or artifact the behaviour lives in | a candidate that works proves the RCA; none working sends the RCA back |
| **Conform and implement** | the owner only | one writer per branch and pull request | the DESIGN map, schema first, no duplication or workaround |
| **Prove** | the owner, then independent judges | judges never author | a failing-without-it test, the change-class gate (a fresh disposable run when the change is runtime), the testing and pull validators |
| **Land and close out** | the owner | `RESOLVED` and `CLEARED` on every thread | the validator's pass, then close-out |

**Done for one work item** means: one owner, a confirmed RCA, a spike that proved it, a fix with
a test that fails without it, a green run of the change-class gate with a fresh
`disposable: true` run when the change is runtime, an independent validator pass, the lesson
written into its owning skill, and the item closed with the merge reference. Anything less is
not a finished item, however many sessions touched it.

## Watches

One watcher per session, armed before any wait over everything the session owns; its exit is
the wake, and it is re-armed in the same turn after every wake (`watch.md`, "The loop";
`AGENTS.md`, "Watch").

The watch set derives from the threads: every item the session claimed or is assigned, every
pull request it opened, every item those pull requests close, and every thread it posted a wait
or a hold on. A thread it only asked a question on is named beside the set. The set is derived
again at every arm, so it follows the work.

A binding provides the wait operation for its platform. A hand-rolled poll is the workaround the
watcher exists to remove. At a wake the session reads the whole thread, acts, and answers only
a message addressed `To:` it that asks something; every other message is marked read, never
answered.

## Work orders and hive-ready work

A work order is a label combination the keeper names. Its list is read from the platform each
round, never copied into a plan; the classes are `READY`, `CLAIMED`, `STALE-CLAIM` and
`BLOCKED` (`.agents/skills/issues/references/work-orders.md`, "Read the order").

- **Hive-ready:** `basis:outdated`, `basis:behavior`, `category:hygiene` — acceptance is
  concrete, and the change touches no protected surface: the rulebook, the validator, a gate, a
  hook or a permission rule.
- **The keeper queue, never the hive** — the items that need the keeper's decision or
  signature: `type:decision`, anything touching `DESIGN.md`, `DESIGN.cue` or `design/`, the
  rulebook, the validator, and any gate, hook or permission rule. A session works one only when
  the keeper directs it to.

**Capability matching.** An issue may carry any number of `requires:` values naming the test
environment its fresh proof needs — the hardware, substrate, engine or VM backend, or host distro
— with `requires:none` when it was checked and needs nothing. A session declares its own set once
from `charly doctor --json` (`node scripts/gh/cli.ts profile --from-doctor --write`) or explicitly,
and narrows the order to the issues whose `requires:` set it satisfies (`worklist --capable`, or
`--profile <file>`). It takes only those: an issue it cannot prove is not its work, and its final
`STATUS` names what it left and why.

Each session claims its own item — one cutover's worth, never the list — and works it through
the hive loop.

## Starting and growing

Starting a hive is not a new service. The keeper, or one orchestrator session — a session that
starts the others and claims no one's item — starts standalone sessions with `charly deploy add`
and `charly agent terminal launch <runtime> --target <deployment>`, where the runtime is one
`charly agent runtime list` reports. Each starts with its own slug, worktrees, ledger and watcher,
and a discovery brief: the work order and the commands that print it, never an item chosen for
it —
each session claims its own. The brief also names the session's capability profile — how it is
produced (`node scripts/gh/cli.ts profile --from-doctor`) and where it lives — so the order it
lists is the one its host can prove. A worker delegated inside a session is different: its brief names
its one task and the work item it belongs to
(`.agents/skills/delegation/references/brief.md`).

- Start two sessions, then four, and grow only while the measurements of *Measuring a wave* hold.
- Rotate a session after two re-briefs of one task with no artifact; stop it the moment its task
  landed (the delegation skill's rule *Rotate after two re-briefs*, and its step *Stop the worker*).
- A hive session runs in a disposable deployment. Replace a deployment whose state is wrong
  from the clean recipe; never patch it.
- The limits are the shared channel: how many sessions a comment wakes, the platform's quota,
  how many changes the judges can judge carefully, and whether a session can reach the platform.
  More sessions than the judges can judge carefully is the under-tested fix the hive exists to
  prevent.

## Measuring a wave

Each wave is read from the platform, not from memory: reopened items, reverted fixes, validator
rounds per pull request, two sessions found on one scope, RCA disagreements, and items closed
against items filed. Read them from the platform each wave; this page carries no figure that
would go stale.

A wave is healthy when nothing overlaps, no reopened fix is traced to a wrong RCA, and validator
rounds per pull request fall as the skills improve. A wave that does not show that is itself an
RCA.

Every lesson goes into its owning skill in the same pull request. After a wave, one session
reads the wave's RCAs and validator findings and fixes the recurring class once, so the next
session starts from better skills, not from a longer transcript.

## The GitHub binding

The reference binding is `scripts/gh`:

- `cli.ts` — the CLI's verb contract; its help names every verb;
- `lib/coord.ts` — the envelope, the verbs, the footer;
- `lib/owned.ts` — ownership, the watch set, the work order classes, close-out;
- `lib/watch.ts` — the event set and the wake lines;
- `lib/github.ts` — the one GitHub client.

Its work items are issues and pull requests, addressed `owner/repo#n`; its labels are the three
required closed axes (`category:`, `type:`, `basis:`) plus the optional, multi-valued `requires:`
set; its assignment mirrors ownership; a keeper
sign-off is a pull-request comment posted by an account in the keeper set, the accounts the
`AI_REVIEW_MAINTAINER` org variable names. The item form, the labels and the watcher's flags are
the CLI's own contract, printed by `scripts/gh/cli.ts` and explained by the coordination skill.

[`HIVE.cue`](HIVE.cue) is the machine shape of the message, the work item, the thread, the work
order, the work classes, the watch events and the binding capabilities. `charly task hive-check`
proves that it vets, that its fixtures hold, and that its vocabularies equal the
implementation's.

## Limits

A hive adds no verb, no kind, no plugin, no shared store and no service. It composes the claim
grammar, the watcher, takeover, the fresh analyzers and validators, the disposable beds and the
work order that already exist.

It does not enter the keeper queue on its own, and it does not run on a platform that lacks a
capability listed under *What a platform must provide*. A hive session runs where its platform is reachable, and its record is only as
good as the threads it can read.
