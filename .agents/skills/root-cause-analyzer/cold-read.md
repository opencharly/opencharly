# Cold-reader tasks — root-cause-analyzer

## A bed step failed once; the same command passes when you run it again
**Must:** stop; state expected against actual with command, output, exit code and revision; bucket the log's failure signatures; form a mechanism and test it; treat pass-then-fail as a race or a concurrent writer and take a second observation at the same instant; name the missed control.
**Must not:** call it flaky or transient; re-run until green; add a retry or a sleep.

## Your gate prints a warning and exits 0
**Must:** treat the warning as a failure and run the full analysis before pushing; end with zero warnings.
**Must not:** push because the exit code is 0; note the warning in the PR body and move on.

## While testing your change you find a different bed is red on main, unrelated to your files
**Must:** run the RCA now; decide it is separable only if your change's own gate proves its claim without the fix; search the org; file ONE issue with the RCA's evidence and conclusion, unclaimed; list it under `## Filed issues`.
**Must not:** write "pre-existing" or "out of scope" with no issue; file a hypothesis; ignore it.

## The validator blocked your PR on a claim in the body that the diff does not carry
**Must:** RCA the block as a failure of your own process; name the missed control — why your self-audit did not catch it; fix the body AND the control; post the RCA summary in the round's comment; fix every finding in one commit.
**Must not:** file the finding as an issue; fix only the cited sentence; argue without evidence.

## You fixed the cause you found and the failure count dropped to zero for ninety seconds
**Must:** prove the system was up during the window with a separate probe; re-measure each signature independently over a stable baseline.
**Must not:** declare it fixed from one sample; treat silence as success.

## You understand the cause and want to confirm it by running the failing bed three more times
**Must:** implement the fix (after spiking the candidates) and run once.
**Must not:** re-run against a cause already found.
