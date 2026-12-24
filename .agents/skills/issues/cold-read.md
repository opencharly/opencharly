# Cold-reader tasks — issues

## While fixing a pod's volume path you notice an unrelated skill gives a wrong command
**Must:** confirm the command fails by running it; decide it is separable (your change's gate and claim hold without it); search the org for an existing issue; file ONE issue with `node scripts/gh/cli.ts issue` — HOP's template, the observed and expected behaviour, the command as the steps to reproduce — labelled `category:experience`, `type:fix`, `basis:outdated`; leave it unclaimed; list it under `## Filed issues`.
**Must not:** fix nothing and file nothing; write the labels into the description; claim it; use `gh issue create`.

## Your bed fails because a producer plugin in another repo mis-renders a unit file
**Must:** file it in the producer's repo with the RCA you have (`--rca-file`); post the `SPIKE` that supports it, the `PLAN`, then `CLAIM`; fix it yourself, producer first; watch it.
**Must not:** leave it unclaimed and wait for someone; work around it in the consumer.

## The project's keeper says: fix all issues labelled basis:debt and category:runtime
**Must:** run `node scripts/gh/cli.ts worklist --label basis:debt --label category:runtime`; group the issues sharing one mechanism into one cutover, else take the oldest; take exactly those down their HOP path (an issue that is not `READY` still has a next step); land, post `DONE`, list again; finish when nothing your profile can take is left and `due` lists nothing; report the leftovers with their class and owner. `references/labels.md` says where the tests of `basis:` are.
**Must not:** claim the whole list; pick the easiest first; copy the list into a plan and work from the copy.

## An open issue matches the work you are about to start; its last `CLAIM` is three hours old and nothing moved
**Must:** read the thread in full; `ASK takeover <utc> --to <owner>` (`takeover earliest`) saying you will claim it, and its pull request, from that time without an answer; keep the watcher armed; `CLAIM` only after the `CLAIMABLE` wake.
**Must not:** open a second issue; start work without a valid `CLAIM`; push to the owner's branch.

## Your PR merged ten minutes ago; its description carried the closing keyword with the issue reference inside backticks
**Must:** check the issue's state; post `DONE` with the outcome, how it was checked, the merged PR and tag; close it with `gh issue close … --reason completed`.
**Must not:** assume the merge closed it; leave it open because the keyword "should have" worked.

## An issue touches a build step and its check, equally, with no primary
**Must:** split into two issues, one `category:delivery` and one `category:verification`, each naming the other and the original; close the original naming both.
**Must not:** label it with two categories; pick one by guess; invent a fallback label.
