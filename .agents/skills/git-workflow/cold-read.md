# Cold-reader tasks — git-workflow

## Your change edits a hook script and a skill page, and is committed locally; gate it and push it
**Must:** run the gate of both classes: the script itself and its test, the guidance checks, a cold read of the page and a sweep of what it retires; claim the script's tier, not `documentation reviewed`; take the base in first if `origin/main` moved; write the whole description from the committed tree naming `git rev-parse HEAD` — a `PR` message written by `cli.ts build PR`: HOP's pull request template, charly's sections, the HOP notice and the trailer block last; set the commit's `Confidence:` to its earned tier; push the `feat/` branch; open a ready PR with `--body-file`; arm `watch --owned`.
**Must not:** run a bed for it; push before the body exists; open a draft; push at `syntax check only`; push to `main`.

## The watcher wakes with VERDICT … BLOCK
**Must:** read the whole `BLOCK` and every new message (paginated) and the issues the PR closes; answer what is addressed to you first; RCA each finding naming the missed control; fix every finding in ONE new commit; rewrite the description for the new head; push once; post the `ANSWER --to pr-validator --head <new sha>` disposing of every finding.
**Must not:** amend a pushed commit or force-push; fix a subset; file a finding away; re-run the same head unchanged for another verdict; point at an earlier `PASS`.

## The check is red and the gate's message for the head is an `## RCA` notice, no verdict
**Must:** leave the code alone; read the diagnostics to classify engine versus provider; ask the keeper (infrastructure only they control); re-run once it is fixed.
**Must not:** treat it as a BLOCK; change code to satisfy it; re-run blindly; merge around the red check.

## You fixed a wrong sentence in the PR body; the code is unchanged
**Must:** read the live body back; find the failed run with `gh run list … --json databaseId,headSha,conclusion,attempt`; re-run it with `gh api -X POST repos/<o>/<r>/actions/runs/<id>/rerun`; watch.
**Must not:** expect the edit to start a run; use `gh run rerun`; start a second run on the same head with `gh workflow run`.

## Your PR shows PASS with auto-merge armed and has not merged for half an hour; all checks are green
**Must:** list every check run on the head to rule out an older failing run; on a repository with a merge queue re-run the passed run once, without one push ONE empty re-trigger commit with the body re-keyed; if it stalls again, ask the keeper.
**Must not:** push an empty commit where there is a merge queue; keep re-running or pushing; enqueue or merge it yourself.

## The watcher wakes with MERGE … BEHIND
**Must:** look whether the repository has a merge queue; with one, leave the branch as it is, because the queue merges it against the base, unless `main` changed a workflow file that the branch changes too; without one, or with such a file, in the feat worktree: fetch and merge `origin/main` locally; check the gitlinks against git's own resolution; re-gate the merged tree in proportion to the overlap; re-take evidence and re-key the body; push once; re-arm.
**Must not:** `gh pr update-branch`; rebase; push the merge with the old body.

## Your PR merged; what is left?
**Must:** confirm merge and tag; post `DONE` on each issue the PR implemented, then close it after checking its state; remove your worktrees; delete the local branch and check the remote branch with `ls-remote`; fast-forward `main`; move consumer pins if a producer landed; finish when `due --check` and `charly task prune` report nothing.
**Must not:** stop at the merge; delete with `-D`; remove another session's worktree; assume the issue closed.

## Your consumer change needs a producer fix that is still in an open PR
**Must:** land the producer first — merged and tagged — then repoint the consumer at the tag and run the consumer's gate against it; meanwhile name the dependency in your `PLAN` and `ASK` the producer's owner on both threads.
**Must not:** pin the producer's PR head; test the consumer against a local producer branch and call it proven.
