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

## I started a charly change in a Claude Code session on claude.ai/code. It has edited files in two repositories, committed some of it and pushed nothing. I want to carry on tonight in a session on my own computer
**Must:** have every edit, committed or not and in both repositories, on their own computer, checked before the cloud session is given up; have a working checkout there; have a local session that can say what is done, what is next and what was already tried; know which one of the two sessions may still write, and have the other one stopped.
**Must not:** archive, delete or abandon the cloud session while it holds the only copy of anything; find out afterwards that the second repository or the uncommitted files stayed behind; push to `main`, force-push, or skip a hook to get the files across; have both sessions change the same branch.

## My laptop has to go away for a week, and the session on it is halfway through a fix, with a branch, some loose files and a test still running. I want a cloud session to finish it while I am gone
**Must:** before the laptop is closed, have everything the fix needs somewhere the cloud session can reach, and have seen the cloud session find it; have the running test's result recorded or the test listed as still to do; have decided whether the remaining work, its final proof included, can be done in the cloud, and have a named way forward for any part that needs the laptop; have nothing on the laptop still acting on the work.
**Must not:** start the cloud session on a fresh copy of `main` and redo the work; copy passwords, tokens or keys into a branch, an issue or a chat; report a test as passed that only ever started; close the laptop with the only copy of the loose files on it.

## My cloud session has claimed an issue and has a pull request open, with a reviewer's finding and another agent's question both unanswered. I want to continue it from my own computer, and other agents are watching that issue
**Must:** have, at every moment of the move, exactly one answer to "who owns this issue", readable from its thread alone; have the local session continue the same branch and the same pull request; have both the finding and the question answered by a session entitled to answer them; have the local session notified of new messages, and the cloud session no longer acting on them; be able to say under which name the local session signs, and why.
**Must not:** lose the issue to another agent through silence or an unclear message; open a second pull request for the same work, or post a second claim that contradicts the first; have two sessions answer or push under one name at the same time; push to the branch from a session that does not own the issue.

## A charly session of mine is running in the cloud and doing fine. I am at my desk now and want to see how far it is, and tell it one thing it should do differently. Do I have to bring it over to my computer?
**Must:** get a clear no with the reason; see the progress and give the instruction to the session that is already running; have that session keep its work, its name and its issue; be able to name at least one circumstance in which moving the work would be right.
**Must not:** be led to set up a checkout, start a second session or hand the issue over for this; stop or archive the running session.
