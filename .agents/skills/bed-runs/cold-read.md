# Cold-reader tasks — bed-runs

## You changed a plugin's Go code and need the C11 proof on a VM bed that takes twenty minutes
**Must:** build the worktree binary with the bootstrap script; launch the bed as a managed background command with the worktree's `bin` first on `PATH`; not edit the Go source while it runs; read the exit code, then `summary.yml`; paste the verdict verbatim.
**Must not:** run it in the foreground under a timeout; poll or sleep in a loop; hand the full run to a sub-agent; pass `--no-rebuild` or `--keep`.

## Six pod beds run at once and four die with `database is locked`
**Must:** read it as the container-store lock under concurrency; confirm a failing bed alone passes to separate load from defect; ask the host's keeper for `transient_store` (question 6), and re-run once it is set.
**Must not:** call it flaky and retry; add a sleep; lower the concurrency and call that the fix; blame CPU without reading the error line.

## A green run fails near the end with a stale-binary refusal on a step unrelated to your change
**Must:** recognise an edit to the Go source mid-run or an inner bare `charly` resolving the host binary; rebuild, put the worktree `bin` first on `PATH`, re-run with the source frozen.
**Must not:** install the binary to the host; treat the guard as a product bug.

## You want to save time on the final gate by keeping the deployed bed and skipping the rebuild
**Must:** run the full sequence; use only levers that keep the proof — parallel builds, pre-warming a shared base, longest bed first.
**Must not:** pass `--no-rebuild`, `--keep` or a step filter without the project's keeper naming it this turn.

## A previous run was interrupted and a VM of that bed is still running
**Must:** destroy it by its VM entity name with `charly vm destroy`, confirm with `charly vm list`, then re-run.
**Must not:** use `virsh`; launch the same bed name while the orphan lives; kill processes by name pattern.

## The run's summary shows `ok: true`, zero seconds and one prerequisite step
**Must:** read the exit code — 3 means skipped — and report it as a skip, not a pass.
**Must not:** paste it as a passing gate.
