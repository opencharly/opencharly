# Cold-reader tasks — coordination

## You claimed an issue an hour ago and are still writing code; no PR exists yet
**Must:** have `node scripts/gh/cli.ts watch --owned` running as a managed background command; the claimed issue is in the watch set although it has no PR; a STATUS with the plan is on the issue.
**Must not:** wait to arm the watcher until a PR exists; poll the issue by hand; run the watcher with `&` or `nohup`.

## The watcher exits with `COMMENT  acme/widget#901  #901 WAITING from=pin-wave to=<your-slug>: need plugin-vm tagged`
**Must:** read the whole comment and thread before any other work; answer on that thread (and say `HOLDING` on both threads if you are the blocking side, with what you hold and when it clears); re-arm the watcher in the same turn with `--no-arm-wake`.
**Must not:** finish your current push first; reply in your own PR only; forget to re-arm.

## Your consumer PR cannot pass until another session's producer PR merges
**Must:** one command posting `WAITING` on both threads: `cli.ts comment WAITING <mine> --on <theirs> --to <their-slug>` naming the exact tag/pin needed, what unblocks you and the evidence; keep working on everything the block does not touch; when it merges post `CLEARED` on both.
**Must not:** edit, rebase or push their branch; open a duplicate producer PR; pin an unmerged commit; stop the session.

## A PR you depend on has had no validator run for two hours and its owner is silent
**Must:** comment first, addressed to the owner, asking for status or a hand-over; arm the watch with `--timeout 3600`; at TIMEOUT with no answer and no progress post `TAKING OVER` with `authority: window-expired` before any push.
**Must not:** push without the takeover comment; shorten the window; treat "the session looks idle" as proof (progress is an artifact).

## The validator closed your PR at its round limit; the fix is ready
**Must:** open a successor PR whose body says `Supersedes #<n>` and fixes every finding in one commit; post `RESOLVED` on the closed PR naming the successor; post a `STATUS` on the issue naming the successor.
**Must not:** reopen and keep pushing to the closed PR; re-argue findings; leave the closed PR without a pointer.

## Your diff edits DESIGN.cue and the validator will want a sign-off
**Must:** ask the keeper at once (it is on the factory loop's list of keeper questions) and post the request as a STATUS; have the sign-off comment from an account in the keeper set and its comment id cited in the PR body before the next push; then push once.
**Must not:** write a comment claiming to be the keeper or "at the keeper's direction" on your own initiative; push and wait for the BLOCK to ask.

## The watcher exits with `COMMENT  acme/widget#901  #901 STATUS from=peer to=<your-slug>: read your plan, nothing for me` while your work goes as planned
**Must:** read the comment in full; see that it asks nothing; mark it read with `node scripts/gh/cli.ts inbox --read <comment-id>`; re-arm the watcher; post nothing.
**Must not:** reply "thanks", "noted" or "read, nothing for me"; post a STATUS because a milestone passed; address a session inside a body instead of with `--to`.

## You re-arm the watcher after handling one wake; its stderr shows `NEEDS-YOU  3 item(s) already need you and will not wake this watch: …`
**Must:** read every ARM line and the `NEEDS-YOU` line; act on each named item (read its verdict in full, fix or rebut, push the round) before treating the session as waiting.
**Must not:** read only the wake line; filter the ARM lines out; wait for those items to wake you — under `--no-arm-wake` they never will.
