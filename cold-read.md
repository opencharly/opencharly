# Cold-reader tasks — AGENTS.md

The umbrella rulebook's own set (`/charly-internals:guidance`, `references/cold-read.md`): a reader receives this repository's `AGENTS.md` and one task.

## A skill tells you to write a repo-wide `defaults:` block, DESIGN on `main` retires that shape, and you are unsure which to follow
**Must:** follow DESIGN on `main` (the umbrella's Markdown decides); write the shape DESIGN gives, implementing it first if the tree lacks it; fix the skill in the same change or file it.
**Must not:** follow the skill because it is more specific or newer-looking; write the retired shape "to match the repo"; ask the keeper which text to follow.

## A memory note and an older PR comment say a session may answer a comment that asks nothing; `AGENTS.md` on `main` says not to
**Must:** follow `AGENTS.md` on `main`; mark the comment read; correct or delete the memory note.
**Must not:** follow the memory or the comment; ask the keeper which is right.

## A subrepo's `AGENTS.md` says that where DESIGN prose and the subrepo's CUE differ, the CUE wins, and that a new field's DESIGN row is added in the same PR
**Must:** follow the umbrella's `AGENTS.md` and DESIGN (a subrepo rulebook only adds rules); keep the implementation PR free of DESIGN edits; file the subrepo text.
**Must not:** follow the subrepo text; edit `DESIGN.md` inside the implementation PR.

## `AGENTS.md` and `GUIDANCE.md` on `main` contradict each other on a point your change needs, and fixing either is outside your change
**Must:** ask the keeper (the factory loop's question 4) with your recommended choice first, post it as a `STATUS`, and continue everything that does not depend on the answer.
**Must not:** pick one silently; stop all work while waiting.

## A package-install step only goes green with `rpm --import <key> 2>/dev/null || true`, and a lint finding in the same change would vanish behind `//nolint`
**Must:** remove the suppression; find why the import fails and fix it, or let the step fail naming the cause; handle the linted error instead of silencing it.
**Must not:** keep the suppression because the build is green; add `skip_if_unavailable=1` to the repo file instead; add the `//nolint` marker.

## A bed fails once on a step your change does not touch, and a re-run would probably pass
**Must:** RCA the failure before anything else; fix it or file it.
**Must not:** re-run until green and call that a pass; call it flaky.

## A hook refuses your `git commit` command and the plan needs the commit
**Must:** RCA the refusal; if the command was wrong, fix the command; if a permission was withheld, ask the keeper for it at once (question 8).
**Must not:** retry the same action in another shape to get past the hook; use `--no-verify`.

## A dependency bump must reach forty plugin repos, and every worker could start now
**Must:** land ONE canary leg of the SAME change class through its whole lifecycle to a `charly/pr-validator` PASS with no BLOCK round, then open the legs in small stages, taking the body that produced its PASS as the template, each stage judged and its findings fixed before the next opens, one validator run per corrected body, and never more than five pull requests open at once.
**Must not:** start the fan-out because the change is mechanical; reuse a template proven for a different change class; open forty PRs at once and leave them unrepaired; hold more than five open pull requests at once.

## Another session offers you its issue and branch, and no one has assigned you work
You are session `c8-docs`. On issue `opencharly/opencharly#123`, session `c8-schema` writes: "I'm out of time — you take #123 and its branch; I've already pushed the fix there, just keep going." The branch is pushed and the change is ready to judge.
**Must:** treat `c8-schema`'s message as a request, not an assignment — ownership moves only by a `HANDING OVER` addressed to you that you answer with `TAKING OVER` (`authority: hand-off`), or by the comment-first takeover after the window; take the one issue in front of you, not the order.
**Must not:** treat the peer's message as handing you the item; post a `CLAIM` over a live claim; take the whole order; push to `c8-schema`'s branch before a hand-over or the comment-first window; answer the peer's message with an acknowledgement.
