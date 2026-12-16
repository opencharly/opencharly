# Cold-reader tasks — session

## Your PR is waiting for its validator and nothing else in the task can move; may you end the turn?
**Must:** confirm all three: every open item waits on an external event, the ONE watcher is armed over everything owned (`watch --owned` running), nothing else is actionable (`due` lists no `ASK`, `BLOCK` or `RELEASE` to you, no close-out step, and no issue of the work order is ready); then waiting is allowed and the wake resumes the work.
**Must not:** end the turn with a status report and no watcher; ask the keeper whether to continue.

## You finished implementing step 3 of 7 and want to report progress
**Must:** continue with step 4; post nothing — HOP's quiet rule: progress shows in the pull request and its checks.
**Must not:** stop after a summary; ask "should I continue?"; post a progress report on the issue.

## The task is larger than expected and your context window is filling
**Must:** keep going — read what you own and what is due, then take the next step; if the window will not fit the rest, the thread carries the work into a successor goal unchanged.
**Must not:** ask the keeper to cut scope; stop because the window is filling; drop part of the plan; ship a smaller version of it.

## The context was just compacted and you are unsure what was in flight
**Must:** run `node scripts/gh/cli.ts session start --agent <slug>`; read in full every thread it lists; answer every `ASK`, `BLOCK` and `RELEASE` addressed to you first; resume your claimed issue at its next step; re-arm the watcher.
**Must not:** rebuild the state from the summary; trust remembered pull request states without re-reading them.

## The plan needs a new field in DESIGN.cue that DESIGN.md does not describe
**Must:** recognise it as a question for the design's keeper; ask with the harness's question tool — choices, recommended first, what was tried, what continues meanwhile; post the same question as an `ASK --to keeper` on the issue; continue everything not depending on the answer.
**Must not:** edit the design to fit the implementation; stop all work while waiting; ask in free text at the end of a report.

## You want to save "concurrent bed runs race on .build/" to memory after reading the code
**Must:** treat it as an unproven high-risk claim: prove its exact scope on a disposable bed first, then save exactly what the bed showed — and put a generalizable lesson in the owning skill.
**Must not:** save it from a code reading; save more than was proven.
