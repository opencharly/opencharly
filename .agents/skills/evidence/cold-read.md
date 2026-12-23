# Cold-reader tasks — evidence

## You ran the gate, then merged the base into your branch, and the body still shows the first run
**Must:** re-run the gate on the merged tree and replace the paste; put the new head and the command inside the fence; re-key every head reference in the body.
**Must not:** keep the old paste with a new label; argue the trees are equivalent without `git rev-parse <A>^{tree} <B>^{tree}`.

## Your sweep for a retired flag name returns nothing and you are about to write "no references remain"
**Must:** show the same pattern matching a known positive (the pre-change text); flatten line breaks or use a fragment that cannot wrap; state the scope; search every pinned repository with `scripts/pin-grep.sh`, because grep does not cross a gitlink, and paste how many it read; paste both results.
**Must not:** pipe the grep through `head`; use `git submodule foreach` or `git -C <repo> grep`, which pass over a repository without a checkout; report an empty result from a pattern never shown to match.

## You corrected a false sentence in a PR body with a script
**Must:** assert the anchor matched exactly once before writing; read the live body back from GitHub; grep it for the new text AND for the retracted text; sweep for paragraphs that describe what you changed.
**Must not:** trust the script's exit code; check only that the new sentence is present.

## `git log --oneline` shows `b920b01854` and the body needs the commit id
**Must:** paste the full 40 characters from `git rev-parse b920b01854`, or quote the prefix and say it is a prefix.
**Must not:** complete the id from memory or pattern; put a prefix under a fence labelled with a command that prints full ids.

## A CI step named "lint" is red on your PR and you believe it is unrelated to your change
**Must:** name the commands the step actually runs; show the run reached the stage that judges your change; reproduce that step's own order locally; RCA the failure.
**Must not:** conclude from a run that died in setup; re-run until green and call that an answer.

## Your new test asserts that a struct field holds the parent's name; the PR title says the command dispatches to the parent
**Must:** assert which capability was invoked; find every load-bearing line with `git grep`; revert each alone and require red, except a line that only passes on a library's error; paste both directions.
**Must not:** treat the stored-value assertion as the gate for the behaviour.

## The watcher dies with "GraphQL HTTP 502" once a session owns about 70 items; its self-test, which watches five items against a local stub, is green
**Must:** name the cause as the stub answering a query the real service refuses; make the stub refuse oversized queries the way GitHub does; show the new test red without the fix and green with it; prove the fix live against GitHub.
**Must not:** call it flaky and re-run; raise a timeout or add a retry; trust the green self-test as evidence the poll works at scale.
