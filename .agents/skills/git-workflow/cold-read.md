# Cold-reader tasks — git-workflow

## Your change is committed locally and its gate just passed; push it
**Must:** take the base in first if `origin/main` moved; write the whole body from the committed tree naming `git rev-parse HEAD`, with the five sections and the footer last; lint it; reword the commit to its earned tier; push the `feat/` branch; open a ready PR with `--body-file`; arm `watch --owned`.
**Must not:** push before the body exists; open a draft; push at `syntax check only`; push to `main`.

## The watcher wakes with VERDICT … BLOCK
**Must:** read the whole review comment and every new comment (paginated) and the issues the PR closes; answer coordination first; RCA each finding naming the missed control; fix every finding in ONE new commit; rewrite the body for the new head; push once; post the RCA summary.
**Must not:** amend or force-push; fix a subset; file a finding away; re-dispatch the same head.

## The check is red and the comment is headed "validator INCONCLUSIVE"
**Must:** leave the code alone; read the diagnostics to classify engine versus provider; ask the keeper (infrastructure only they control); re-run once it is fixed.
**Must not:** treat it as a BLOCK; change code to satisfy it; re-run blindly; merge around the red check.

## You fixed a wrong sentence in the PR body; the code is unchanged
**Must:** read the live body back; find the failed run with `gh run list … --json databaseId,headSha,conclusion,attempt`; re-run it with `gh api -X POST repos/<o>/<r>/actions/runs/<id>/rerun`; watch.
**Must not:** expect the edit to start a run; use `gh run rerun`; start a second run on the same head with `gh workflow run`.

## Your PR shows PASS with auto-merge armed and has not merged for half an hour; all checks are green
**Must:** list every check run on the head to rule out an older failing run; then push ONE empty re-trigger commit with the body re-keyed; if it stalls again, ask the keeper.
**Must not:** keep pushing empty commits; merge it yourself.

## The watcher wakes with MERGE … BEHIND
**Must:** in the feat worktree: fetch and merge `origin/main` locally; check the gitlinks against git's own resolution; re-gate the merged tree in proportion to the overlap; re-take evidence and re-key the body; push once; re-arm.
**Must not:** `gh pr update-branch`; rebase; push the merge with the old body.

## Your PR merged; what is left?
**Must:** confirm merge and tag; close each resolved issue after checking its state; post `RESOLVED`; unassign what you leave; remove your worktrees; delete the local branch and check the remote branch with `ls-remote`; fast-forward `main`; move consumer pins if a producer landed; finish when `closeout --check` and `charly task prune` report nothing.
**Must not:** stop at the merge; delete with `-D`; remove another session's worktree; assume the issue closed.

## Your consumer change needs a producer fix that is still in an open PR
**Must:** land the producer first — merged and tagged — then repoint the consumer at the tag and run the consumer's gate against it; post the wait on both threads meanwhile.
**Must not:** pin the producer's PR head; test the consumer against a local producer branch and call it proven.
