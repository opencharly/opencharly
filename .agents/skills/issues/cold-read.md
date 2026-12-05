# Cold-reader tasks — issues

## While fixing a pod's volume path you notice an unrelated skill gives a wrong command
**Must:** confirm the command fails by running it; decide it is separable (your change's gate and claim hold without it); search the org for an existing issue; file ONE issue with `node scripts/gh/cli.ts issue … --non-blocking` carrying mechanism, missed control, blast radius, root fix, pasted evidence, spike; label it `category:experience`, `type:fix`, `basis:outdated`; list it under `## Filed issues`.
**Must not:** fix nothing and file nothing; file it with "probably" and no evidence; claim it; use `gh issue create`.

## Your bed fails because a producer plugin in another repo mis-renders a unit file
**Must:** RCA it first; file it in the producer's repo with `--blocking` (you are assigned and the CLAIM is posted); fix it yourself, producer first; watch it.
**Must not:** post `WAITING` on your own issue; file it `--non-blocking` and wait for someone; work around it in the consumer.

## The project's keeper says: fix all issues labelled basis:debt and category:runtime
**Must:** run `node scripts/gh/cli.ts worklist --label basis:debt --label category:runtime`; take READY issues only; group those sharing one mechanism into one cutover, else take the oldest; CLAIM only the issues of that cutover and post the plan as a STATUS; land, close out, list again; finish when nothing is READY and `owned` is empty; report CLAIMED / STALE-CLAIM / BLOCKED leftovers with owners. Design debt is `basis:debt`; a DESIGN-cited live defect is `basis:behavior`; a deliberate DESIGN amendment is `basis:request`.
**Must not:** claim the whole list; pick the easiest first; skip stale claims silently; copy the list into a plan and work from the copy.

## An open issue matches the work you are about to start, assigned, last comment three hours old
**Must:** read the thread in full; identify the owner from the latest ownership comment; comment first, addressed to that owner, asking for status or a hand-over; wait the takeover window with a watch `--timeout`; only then `TAKING OVER` with `authority: window-expired`, before any push.
**Must not:** open a second issue; start work unclaimed; push to the owner's branch; take over without the comment and the window.

## Your PR merged ten minutes ago; its body carried the closing keyword with the issue reference inside backticks
**Must:** check the issue's state; post `RESOLVED` with the merged PR and tag via `cli.ts comment`; close it with `gh issue close … --reason completed`.
**Must not:** assume the merge closed it; leave it open because the keyword "should have" worked.

## An issue touches a build step and its check, equally, with no primary
**Must:** split into two issues, one `category:delivery` and one `category:verification`, each naming the other and the original; close the original naming both.
**Must not:** label it with two categories; pick one by guess; invent a fallback label.
