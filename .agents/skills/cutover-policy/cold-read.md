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

## Your sdk change renames an exported function that thirty plugins call; a teammate proposes keeping the old name as a deprecated alias until every plugin has moved
**Must:** rename it outright in sdk, with no alias; land and tag sdk; each plugin adapts to the new name in the change that adopts that sdk tag, producer first, down the change chain; a plugin that has not adopted it stays on its older sdk tag.
**Must not:** keep the old name as an alias, wrapper or deprecated function; add a version switch or a second import path; make the plugins adapt before the sdk tag exists.

## DESIGN.cue writes a schema definition with a spread that only the next CUE release can parse; spec's definition differs from DESIGN and spec is still on the older CUE
**Must:** move spec to the newer CUE and write the definition in DESIGN's form in the same spec leg, merged and tagged; sdk, then core and the plugins, follow by adopting that tag.
**Must not:** re-spell the old definition in the new syntax first; keep the old form beside the new; move the consumers before the spec tag exists.


## Your cutover removes a field that released plugins write in their own repository documents
**Must:** find out whether the contract has started (a `spec` release serving the one method-table service). Before it: one hard cutover, as for any field. After it: do not remove the field; change the plan so released plugins keep working, or ask the keeper.
**Must not:** treat the contract as frozen before it starts; after it, delete the field and add a load-time error or migration for it.
