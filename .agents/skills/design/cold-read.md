# Cold-reader tasks — design

## Your spike showed that adding a field to a word would fix the bug; you are about to implement it
**Must:** grep `DESIGN.md` and `DESIGN.cue` for the governing rule, read the four laws, and write the plan conformance map with one row per planned change, each quoting the sentence it satisfies; only then edit.
**Must not:** implement first and write the map afterwards from the diff; cite a D-id from memory.

## No word lets people type a command that prints the report your plan needs
**Must:** look for a word that already does the job; place the command by `DESIGN.md`, *Where something new belongs*, in a plugin named by D-TEXT-4; if the design lacks what it needs and every spike with the design as it stands is refuted, take the amendment through HIVE.md, *Deciding together*, draft it as its own pull request, ask the keeper for the sign-off, and implement after it lands.
**Must not:** add the command to core; add a rule to `DESIGN.md` in the implementation pull request; implement it anyway; file it and carry on without it.

## You touch a package that also contains old code contradicting a D-id, which your change does not alter
**Must:** leave it, not widen it, file it as design debt (`basis:debt`) and record the row as `debt filed <owner>/<repo>#<n>` with the issue under `## Filed issues`.
**Must not:** block your change on it; mark it `conforms`; write a row for a line your change deletes; ignore it.

## `DESIGN.md` gives a field your change adds two forms and `DESIGN.cue` only one
**Must:** stop that change; read the rest of the design and correct the statement that the rest speaks against, in `DESIGN.md` and `DESIGN.cue` together, in a design pull request of its own; obtain the keeper's sign-off of its head and paste the design-check output on the final tree; resume after it merged.
**Must not:** pick the form the code can already take; file it as design debt; implement both; post a sign-off the keeper did not give; fold the design change into an implementation pull request.

## Your plan adds a second hypervisor, and several plugins need to share a kind of value it provides
**Must:** place the hypervisor and the shared type by `DESIGN.md`, *Where something new belongs*, and cite the governing ids, such as D-WORD-13, D-VALUE-1 or D-VALUE-8, in the plan map; name each plugin by D-TEXT-4.
**Must not:** add knowledge of either to core; add a row to `DESIGN.cue` for an instance; open a change of the design for what the design already places.

## A rule of the design puts your check on a node, the tree cannot do that yet, and changing DESIGN to match the tree would be far less work
**Must:** follow the design; find or file the issue that implements the rule and claim it or an agreed slice; land its legs producer-first in the order of the rulebook's *The change chain*; then write the check on the node.
**Must not:** draft a change of the design to describe the tree; add a stand-in; file the feature as out of scope and carry on in the old shape; ask the keeper which shape to use.

## The hives settled an amendment that changes a field of the contract, an example in `DESIGN.md` shows that field, and another pull request already edits the code that uses it
**Must:** change `DESIGN.cue`, its field comment, and `DESIGN.md` with its example in one design pull request; run `bash scripts/design-check.sh`; write `Design change — <reason>` in the plan conformance map; the code stops until the design change merges.
**Must not:** land the code first; change the example in a pull request of its own; state a rule a second time or reuse the id of another rule.

## You want core to treat one word differently from every other word, to save writing CUE
**Must:** read `DESIGN.md`, *The four laws*, and D-CHARLY-5 and D-CHARLY-6; redesign so that the word's plugin does it, or add the property only if every condition of D-CHARLY-5 holds.
**Must not:** add the word's name to core; treat one word in a special way; give as a reason that code is easier than CUE.
