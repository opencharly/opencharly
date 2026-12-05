# Cold-reader tasks — design

## Your spike showed a new `engine:` field on a deploy would fix the bug; you are about to implement it
**Must:** grep `DESIGN.md` and `DESIGN.cue` for the governing requirement; find the mechanism the change is a row of; write the plan conformance map with one row per planned change, each quoting the sentence it satisfies; only then edit.
**Must not:** implement first and write the map afterwards from the diff; cite a D-id from memory.

## No requirement in DESIGN covers the new verb your plan needs
**Must:** look for the existing mechanism row that already does the job and redesign to it; if nothing conforms, stop that part and ask the keeper.
**Must not:** add a section to `DESIGN.md` in the same PR; implement it anyway; declare a design change to pass the gate.

## You touch a package that also contains old code contradicting a D-id, which your change does not alter
**Must:** leave it, not widen it, file it as design debt (`basis:debt`) and record the row as `debt filed <owner>/<repo>#<n>` with the issue under `## Filed issues`.
**Must not:** block your change on it; mark it `conforms`; ignore it; call a DESIGN-cited live defect or a deliberate DESIGN amendment debt — apply the basis tests in `/charly-internals:issues` (`references/labels.md`).

## The keeper approved a change to DESIGN.cue and you are preparing its PR
**Must:** make it its own cutover (schema first, then examples, then prose); obtain a sign-off comment from an account in the keeper set and cite it in the body; paste the design-check output on the final tree.
**Must not:** post a sign-off the keeper did not give; fold the design change into an implementation PR.

## Your change adds a second hypervisor
**Must:** add it as a row of the existing mechanism; record the new entry path in `design/dulling-admission.tsv` with its governing D-id.
**Must not:** add a new kind, a new verb or a new command group for it.
