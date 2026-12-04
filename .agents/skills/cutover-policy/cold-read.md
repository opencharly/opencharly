# Cold-reader tasks — cutover-policy

## You must rename a YAML field that existing projects use
**Must:** one pull request that deletes the old field everywhere, adds the new one, adds one idempotent migration entry, makes the loader fail hard on the old field naming `charly migrate`, sweeps every reference by identifier and by claim, and carries a `!` subject with a breaking-change answer.
**Must not:** accept both spellings; add an alias or a silent rewrite at load; leave a clean-up for a later pull request.

## Halfway through a large cutover your context is nearly full
**Must:** compact and continue, or hand remaining units to workers with fresh context; keep it one cutover.
**Must not:** stop and propose a second session or a second plan; land the half that is done.

## You kept a dual-dispatch path while implementing, and the full gate just passed with it in place
**Must:** delete the transitional path and run the acceptance gate again on the final tree before pushing.
**Must not:** push on the earlier pass; remove the path after the gate.

## While doing a cutover you find three unrelated small doc mistakes in other skills
**Must:** check each is separable; file them (or add to an existing issue) so they land together as one themed batch; list them under `## Filed issues`.
**Must not:** open three small pull requests; fold unrelated fixes into this cutover; leave them unrecorded.

## A file moves from one repo's root to another's
**Must:** merge the add at the new home first (or land both in one pull request); the removing pull request names the add and waits on it on both threads.
**Must not:** merge the removal first; let any commit on any `main` hold the content nowhere.

## You are relocating the deploy runner into a plugin and unit tests are green
**Must:** list the original's behaviour per target class and lifecycle step; show the relocated code matches each; include a bed for every special class in the acceptance gate.
**Must not:** rely on unit tests and one generic bed.
