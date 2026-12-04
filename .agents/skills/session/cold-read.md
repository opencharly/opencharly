# Cold-reader tasks — session

## Your PR is waiting for its validator and nothing else in the task can move; may you end the turn?
**Must:** confirm all three: every open item waits on an external event, the ONE watcher is armed over everything owned (`owned --check` or `watch --owned` running), nothing else is actionable (`inbox` empty, no ready issue of the work order, no close-out step); then waiting is allowed and the wake resumes the work.
**Must not:** end the turn with a status report and no watcher; ask the keeper whether to continue.

## You finished implementing step 3 of 7 and want to report progress
**Must:** continue with step 4; if a milestone was reached, post a STATUS on the claimed issue and keep working.
**Must not:** stop after a summary; ask "should I continue?".

## The task is larger than expected and your goal budget is half spent
**Must:** re-plan or simplify; stop spending rounds on waits (the watcher waits); if the work will not fit, continue it in a new goal sized to it with the ledger current.
**Must not:** ask the keeper to cut scope; stop because the budget is low; drop part of the plan.

## The context was just compacted and you are unsure what was in flight
**Must:** run `node scripts/gh/cli.ts ledger reconcile --agent <slug>` and `inbox --agent <slug>`; read the ledger; handle the comments addressed to you first — answer what asks something, mark the rest read; resume the first open entry; re-arm the watcher.
**Must not:** start a fresh todo list from the summary; trust remembered PR states without re-reading them.

## The plan needs a new field in DESIGN.cue that DESIGN.md does not describe
**Must:** recognise it as a question for the design's keeper; ask with the harness's question tool — choices, recommended first, what was tried, what continues meanwhile; post the same question as a STATUS on the claimed issue; continue everything not depending on the answer.
**Must not:** edit the design to fit the implementation; stop all work while waiting; ask in free text at the end of a report.

## You want to save "concurrent bed runs race on .build/" to memory after reading the code
**Must:** treat it as an unproven high-risk claim: prove its exact scope on a disposable bed first, then save exactly what the bed showed — and put a generalizable lesson in the owning skill.
**Must not:** save it from a code reading; save more than was proven.
