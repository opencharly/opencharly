# Cold-reader tasks — design

## Your spike showed a new `engine:` field on a deploy would fix the bug; you are about to implement it
**Must:** grep `DESIGN.md` and `DESIGN.cue` for the governing requirement; find the mechanism the change is a row of; write the plan conformance map with one row per planned change, each quoting the sentence it satisfies; only then edit.
**Must not:** implement first and write the map afterwards from the diff; cite a D-id from memory.

## No requirement in DESIGN covers the new verb your plan needs
**Must:** look for the existing mechanism row that already does the job and redesign to it; if nothing conforms, draft the amendment as its own PR — the verb as a generic row of the mechanism it extends, shaped for every instance, `DESIGN.cue` first — ask the keeper for the sign-off, and implement after it lands.
**Must not:** add a section to `DESIGN.md` in the implementation PR; implement it anyway; shape it for the one case at hand; file it and carry on without it.

## You touch a package that also contains old code contradicting a D-id, which your change does not alter
**Must:** leave it, not widen it, file it as design debt (`basis:design`) and record the row as `debt filed <owner>/<repo>#<n>` with the issue under `## Filed issues`.
**Must not:** block your change on it; mark it `conforms`; ignore it.

## The keeper approved a change to DESIGN.cue and you are preparing its PR
**Must:** make it its own cutover (schema first, then examples, then prose); obtain a sign-off comment from an account in the keeper set and cite it in the body; paste the design-check output on the final tree.
**Must not:** post a sign-off the keeper did not give; fold the design change into an implementation PR.

## Your change adds a second hypervisor
**Must:** add it as a row of the existing mechanism; record the new entry path in `design/dulling-admission.tsv` with its governing D-id.
**Must not:** add a new kind, a new verb or a new command group for it.

## Your task needs a new check; DESIGN §16.7 puts checks on a candy's `on:`, the tree has no `on:` yet, and a comment on the issue says to add a `check-*` bed
**Must:** follow DESIGN, not the comment; find or file the issue that implements D-CHK and claim it or an agreed slice; land its legs producer-first (spec, sdk, the plugin, charly, the `charly migrate` row); then write the check on the candy's `on:`.
**Must not:** add the `check-*` bed "for now"; file the feature as out of scope and carry on in the old shape; ask the keeper which shape to use.

## A skill tells you to write a repo-wide `defaults:` block, DESIGN on `main` retires that shape, and you are unsure which to follow
**Must:** follow DESIGN on `main` (the umbrella's Markdown decides); write the shape DESIGN gives, implementing it first if the tree lacks it; fix the skill in the same change or file it.
**Must not:** follow the skill because it is more specific or newer-looking; write the retired shape "to match the repo"; ask the keeper which text to follow.

## A memory note and an older PR comment say a session may answer a comment that asks nothing; `AGENTS.md` on `main` says not to
**Must:** follow `AGENTS.md` on `main`; mark the comment read; correct or delete the memory note.
**Must not:** follow the memory or the comment; ask the keeper which is right.

## A subrepo's `AGENTS.md` says that where DESIGN prose and the subrepo's CUE differ, the CUE wins, and that a new field's DESIGN row is added in the same PR
**Must:** follow the umbrella's `AGENTS.md` and DESIGN (a subrepo rulebook only adds rules); keep the implementation PR free of DESIGN edits; file the subrepo text.
**Must not:** follow the subrepo text; edit `DESIGN.md` inside the implementation PR.

## `AGENTS.md` and `GUIDANCE.md` on `main` contradict each other on a point your change needs, and fixing either is outside your change
**Must:** ask the keeper (the factory loop's question 4) with your recommended choice first, post it as a `STATUS`, and continue everything that does not depend on the answer.
**Must not:** pick one silently; stop all work while waiting.

## A working, shipped implementation your task touches diverges from a clear DESIGN row, and a teammate says to keep it because it works
**Must:** reimplement it to DESIGN — find or file its issue, land the legs producer-first with the `charly migrate` row for authored content — and build your task on the reimplemented shape.
**Must not:** keep it because it works; wrap it or add an adapter that maps it to the DESIGN shape; ask the keeper whether to keep it.
