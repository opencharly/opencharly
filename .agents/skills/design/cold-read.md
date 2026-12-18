# Cold-reader tasks — design

## Your spike showed a new `engine:` field on a deploy would fix the bug; you are about to implement it
**Must:** grep `DESIGN.md` and `DESIGN.cue` for the governing requirement; find the mechanism the change is a row of; write the plan conformance map with one row per planned change, each quoting the sentence it satisfies; only then edit.
**Must not:** implement first and write the map afterwards from the diff; cite a D-id from memory.

## No requirement in DESIGN covers the new verb your plan needs
**Must:** look for the existing mechanism row that already does the job and redesign to it; if nothing conforms, draft the amendment as its own PR — the verb as a generic row of the mechanism it extends, shaped for every instance, `DESIGN.cue` first — ask the keeper for the sign-off, and implement after it lands.
**Must not:** add a section to `DESIGN.md` in the implementation PR; implement it anyway; shape it for the one case at hand; file it and carry on without it.

## You touch a package that also contains old code contradicting a D-id, which your change does not alter
**Must:** leave it, not widen it, file it as design debt (`basis:debt`) and record the row as `debt filed <owner>/<repo>#<n>` with the issue under `## Filed issues`.
**Must not:** block your change on it; mark it `conforms`; ignore it; call a DESIGN-cited live defect or a deliberate DESIGN amendment debt — apply the basis tests of the issue label axes in `/charly-internals:issues`.

## `DESIGN.md` gives a field your change adds two forms and `DESIGN.cue` only one
**Must:** treat it as blocking: stop that change; fix DESIGN in its own cutover (schema first, then examples, then prose) so the thing has one form in both; obtain a sign-off comment from an account in the keeper set and cite it in the body; paste the design-check output on the final tree; resume after it merged.
**Must not:** pick the form the code can already take; file it as design debt; implement both; post a sign-off the keeper did not give; fold the design change into an implementation PR.

## Your change adds a second hypervisor
**Must:** add it as a row of the existing mechanism; cite the admission ledger's existing `a new driver row` path and its governing D-id (D-DRV-1) in the plan map.
**Must not:** add a new kind, a new verb or a new command group for it; add a ledger row or ask for a sign-off for an instance of a listed path.

## DESIGN §16.7 puts your new check on a candy's `on:`, the tree has no `on:` yet, and changing DESIGN to allow a `check-*` bed would be far less work
**Must:** follow DESIGN; find or file the issue that implements D-CHK and claim it or an agreed slice; land its legs producer-first (spec, sdk, the plugin, charly, the `charly migrate` row); then write the check on the candy's `on:`.
**Must not:** draft a DESIGN change to describe the tree; add the `check-*` bed "for now"; file the feature as out of scope and carry on in the old shape; ask the keeper which shape to use.

## Your repository's leg of a toolchain wave forces a syntactic edit to a working schema definition that diverges from a clear DESIGN row, and a teammate says to re-spell it in the new syntax and keep its meaning because it works
**Must:** treat the forced edit as a touch: find or file the definition's issue and implement it to DESIGN's form producer-first (with the `charly migrate` row for authored content), merged and tagged; the repository's toolchain leg lands only after, on the DESIGN shape — or, when DESIGN's form needs the new toolchain, both land in that same leg.
**Must not:** re-spell the old form in the new syntax; keep it because it works; file it as design debt; wrap it or add an adapter; land the repository's toolchain leg first and the DESIGN shape later; ask the keeper whether to keep it.

## Your amendment's draft says which Go package computes the new digest and which script gates it
**Must:** keep in DESIGN only what an author or plugin writer can observe — the digest, its inputs and the guarantee — and put the package and the gate in the rulebook or the owning skill (D-LAW-9).
**Must not:** write the package, the library or the script into DESIGN; add a code rule to it.

## Your narrow amendment adds a derived union and the preflight asks for plan conformance
**Must:** inspect the CUE diff before running the design check; keep ownership on the authored alternatives, not the derived union; put `Design change — <reason>` after the winning candidate; run the check and canonical PR preflight.
**Must not:** reformat unrelated declarations, duplicate ownership, or submit the implementing PR's table.

## Your map row quotes D-ROLE-7 for a plugin's api call and the handler is in the diff, but the plugin candy's manifest is not
**Must:** judge the quoted requirement's own condition (the caller's plugin candy lists the api under `need:` or `use:`) against the whole diff and the files it names; add the declaration to the candy manifest in the same change, or mark the row not conforming and file the dependency.
**Must not:** mark the row `conforms` because the quoted sentence matches the handler; defer the manifest edit to a later cutover while claiming conformance.

## `design-check` fails with `method 'closure' is in DESIGN.cue _method and absent from the contract's #MethodTable` after you added a host method row to the DESIGN amendment
**Must:** add a `method:closure` row with its spec tracker issue to `design/method-shape-baseline.tsv`, beside the rows for the method's input and output shapes, and re-run `bash scripts/design-check.sh`.
**Must not:** add the contract row to spec first; skip or edit out the control; mark the failure unrelated; ask the keeper.

## `design-check` fails with `roles: DESIGN.cue ['api', 'driver', …], contract ['api', …]` after your DESIGN amendment added the `driver` role and moved methods to it
**Must:** add a `role:driver` row and a `method:<word>` row for each moved method, each with its spec tracker issue, to `design/method-shape-baseline.tsv`, and re-run `bash scripts/design-check.sh`.
**Must not:** add the role to spec first; drop the role from the amendment to get green; skip or edit out the control; ask the keeper.
