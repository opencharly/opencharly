# Cold-reader tasks — design

## Your spike showed a new `engine:` field on a deploy would fix the bug; you are about to implement it
**Must:** grep `DESIGN.md` and `DESIGN.cue` for the governing requirement; find the mechanism the change is a row of; write the plan conformance map with one row per planned change, each quoting the sentence it satisfies; only then edit.
**Must not:** implement first and write the map afterwards from the diff; cite a D-id from memory.

## No requirement in DESIGN covers the new verb your plan needs
**Must:** look for the existing mechanism row that already does the job and redesign to it; if nothing conforms and a spike of each way with today's DESIGN is refuted (D-LAW-13), take the amendment through HIVE.md, *Deciding together*, and draft it as its own PR — the verb as a generic row of the mechanism it extends, shaped for every instance, `DESIGN.cue` first — ask the keeper for the sign-off, and implement after it lands.
**Must not:** add a section to `DESIGN.md` in the implementation PR; implement it anyway; shape it for the one case at hand; file it and carry on without it.

## You touch a package that also contains old code contradicting a D-id, which your change does not alter
**Must:** leave it, not widen it, file it as design debt (`basis:debt`) and record the row as `debt filed <owner>/<repo>#<n>` with the issue under `## Filed issues`.
**Must not:** block your change on it; mark it `conforms`; write a row for a line your change deletes; ignore it; call a DESIGN-cited live defect or a deliberate DESIGN amendment debt — apply the tests of `basis:` that `/charly-internals:issues` sends you to.

## `DESIGN.md` gives a field your change adds two forms and `DESIGN.cue` only one
**Must:** treat it as blocking: stop that change; read the rest of DESIGN for the form it supports and correct only the other statement (D-LAW-13); fix DESIGN in its own cutover (schema first, then examples, then prose) so the thing has one form in both; obtain a sign-off comment from an account in the keeper set and cite it in the body; paste the design-check output on the final tree; resume after it merged.
**Must not:** pick the form the code can already take; file it as design debt; implement both; post a sign-off the keeper did not give; fold the design change into an implementation PR.

## Your change adds a second first-party hypervisor
**Must:** add it as a row of the existing mechanism; cite the admission ledger's existing `a new driver row` path and its governing D-id (D-DRV-1) in the plan map; land its row in `DESIGN.cue`'s `_driver` first, as a design change the hives have settled (HIVE.md, *Deciding together*) and the keeper has signed.
**Must not:** add a new kind, a new verb or a new command group for it; add an admission-ledger row for an instance of a listed path; put the `DESIGN.cue` row into the implementing pull request.

## D-CHK-1 puts your new check on a candy's `on:`, the tree has no `on:` yet, and changing DESIGN to allow a `check-*` bed would be far less work
**Must:** follow DESIGN; find or file the issue that implements D-CHK and claim it or an agreed slice; land its legs producer-first (spec, sdk, the plugin, charly, the `charly migrate` row); then write the check on the candy's `on:`.
**Must not:** draft a DESIGN change to describe the tree; add the `check-*` bed "for now"; file the feature as out of scope and carry on in the old shape; ask the keeper which shape to use.

## Your approved amendment changes a field of a definition marked `@owner(spec)`, an example of `GRIEVANCES.md` shows that field, and the draft says which Go package computes it
**Must:** change `DESIGN.cue`, `DESIGN.md` and the example in one design pull request; add the definition's row to `design/schema-baseline.tsv` with the spec issue that brings the contract to it, which the umbrella pull request that adopts spec's release removes; keep only what an author or plugin writer can observe and put the package in the rulebook or the owning skill (D-LAW-9).
**Must not:** land spec first; change the example in a pull request of its own; write the package, the library or a script into DESIGN.

## A field of the `os` kind is read by no code and written by no document, and you want a smaller DESIGN
**Must:** leave it: what DESIGN names is never dead (D-LAW-2); the code or the document is what is missing.
**Must not:** remove it, or propose removing it, for lack of use; count its uses as a reason.
