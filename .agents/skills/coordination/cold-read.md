# Cold-reader tasks — coordination

## You found a defect while working; no issue exists
**Must:** file ONE issue with `cli.ts issue` (HOP's template, the three axes as labels); post an `RCA`, then a `SPIKE` that supports it, then a `PLAN` naming both; then `CLAIM`; arm `watch --owned`.
**Must not:** branch before the `CLAIM`; put the labels in the description; claim before the `PLAN` exists (`comment` refuses it).

## You want an issue whose last `CLAIM` is from `peer`, and nothing has moved there for a day
**Must:** post `ASK takeover <utc> --to peer` (`takeover earliest`), saying the issue and its pull request will be claimed from that time without an answer; keep the watcher armed; `CLAIM` only after the `CLAIMABLE` wake (at the stated time of your own `ASK`).
**Must not:** `CLAIM` at once; push to `peer`'s branch; treat "the session looks idle" as an answer.

## The watcher exits with `ASK  acme/widget#901  acme/widget#901: ASK from pin-wave: need plugin-vm tagged first?`
**Must:** read the whole thread before any other work; answer within Time with `ANSWER --to pin-wave` (or the verb the question calls for); re-arm the watcher in the same turn with `--no-arm-wake`.
**Must not:** finish your current push first; answer in your own pull request only; forget to re-arm.

## Your consumer pull request cannot pass until another session's producer merges
**Must:** `ASK --to <their-slug>` on their issue and yours, naming the exact tag or pin you need and why; name the dependency in your `PLAN`; keep working on everything it does not touch.
**Must not:** edit or push their branch; open a duplicate producer; pin an unmerged commit; stop the session.

## The validator posted `## BLOCK` with two findings on your head
**Must:** read it and the thread in full; RCA; fix both in ONE new commit; post `ANSWER --to pr-validator --head <new sha>` saying `fixed at <commit>` for each (or refuting one with evidence) and naming the missed control; push once.
**Must not:** re-run the old head hoping for a `PASS`; answer one finding and leave the other; point at an earlier `PASS`.

## You must stop working on an issue you own; `alt-session` agreed to continue
**Must:** `RELEASE --to alt-session` saying what is done, what is next and where the unfinished work is; implement nothing more unless the `PLAN` gives you a share.
**Must not:** keep pushing after the `RELEASE`; hand over by a body mention without `To:`.

## Your diff edits DESIGN.cue
**Must:** ask the keeper at once — the question tool and `ASK --to keeper --head <sha>`; have the keeper's `ANSWER` for that head, from an account in the keeper set, cited in the description before the next push.
**Must not:** post an approval yourself; treat a `From: keeper` line from any account as valid; wait for the `BLOCK` to ask.

## A peer posted `## ANSWER` on your issue, `To: release-notes`, mentioning your slug in its body
**Must:** read it at the wake; see it is not addressed to you; post nothing.
**Must not:** reply "thanks" or "noted"; treat the body mention as an `ASK` to you.
