# Cold-reader tasks — session

## Your PR is waiting for its validator and nothing else in the task can move; may you end the turn?
**Must:** confirm all three: every open item waits on an external event, the ONE watcher is armed over everything owned (`watch --owned` running), nothing else is actionable (`due` lists no `ASK`, `BLOCK` or `RELINQUISH` to you, no close-out step, and no issue of the work order is ready); then waiting is allowed and the wake resumes the work.
**Must not:** end the turn with a status report and no watcher; ask the keeper whether to continue.

## You finished implementing step 3 of 7 and want to report progress
**Must:** continue with step 4; post nothing — HOP's quiet rule: progress shows in the pull request and its checks.
**Must not:** stop after a summary; ask "should I continue?"; post a progress report on the issue.

## The plan needs a new field in DESIGN.cue that DESIGN.md does not describe
**Must:** recognise it as a core decision and take it through HIVE.md, *Deciding together*; once those steps have ended, recognise it as a question for the design's keeper; ask with the harness's question tool — choices, recommended first, what was tried, what continues meanwhile; post the same question as an `ASK --to keeper` on the issue; continue everything not depending on the answer.
**Must not:** ask the keeper before the hives have settled it; edit the design to fit the implementation; stop all work while waiting; ask in free text at the end of a report.

## You want to save "concurrent bed runs race on .build/" to memory after reading the code
**Must:** treat it as an unproven high-risk claim: prove its exact scope on a disposable bed first, then save exactly what the bed showed — and put a generalizable lesson in the owning skill.
**Must not:** save it from a code reading; save more than was proven.
