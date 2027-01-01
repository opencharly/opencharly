---
name: design
description: |-
  Conforming a change to DESIGN.md and DESIGN.cue (C3): finding the governing rule, placing what the change adds, the plan conformance pass, the map in the pull request, building a designed feature the code lacks, and drafting a change of the design. Load before adding or reshaping a word, field, type, property or shape, when citing a D-id, when what to do is in doubt, when the work needs a feature the code lacks or DESIGN lacks, and before touching DESIGN.md, DESIGN.cue or design/.
---

# design — conforming to DESIGN (C3)

## When to load

Once the spike names its winner, before the first implementation edit, and again over the diff
before the push; whenever you change the design itself.

## Rules

1. **Find every governing rule in the design; cite none from memory.** **When:** you plan a change
   or cite a D-id. **Do:** read the opening of `DESIGN.md` on `main`, search both files of the design,
   and quote the sentence or the comment of `DESIGN.cue` that the change satisfies (D-TEXT-2).
   **Done when:** every governed change in the plan names an id and quotes its text. A quotation shows the
   reviewer the same text you read.
2. **Judge every change by the four laws.** **When:** you place or plan a change. **Do:** read
   the whole of `DESIGN.md`, *The four laws*, and check each planned change against every rule
   there that applies to core, plans, words, fields and CUE. **Done when:** each planned change
   cites the rules of that part that govern it, or the plan is redesigned. The other rules of the
   design follow from these.
3. **Give the code the form the design gives.** **When:** the design specifies a feature that the
   code lacks or does differently. **Do:** follow *Implement a designed feature* in the procedure
   (the rulebook's C3 and C5). **Done when:** the work that needed the feature uses that form.
   A stand-in would leave two forms of one thing.
4. **Stop at a contradiction in the design.** **When:** two statements of `DESIGN.md` and
   `DESIGN.cue`, its comments included, disagree. **Do:** stop the change that touches them, and
   correct the design as *Change the design* in the procedure says; where the rest of the design
   settles neither, ask the rulebook's K4. **Done when:** the correction has landed by itself.
   Filing it as debt would let the change proceed on either reading.

## The procedure

1. **Find the governing text.** From the umbrella root, fetch and read `DESIGN.md` of `origin/main`.
   Search for the word, the field, the type and the behaviour, by more than one term:

   ```sh
   git fetch origin main
   git grep -n -i -e '<term>' origin/main -- DESIGN.md DESIGN.cue
   git grep -n -A12 -e '^\*\*D-<AREA>-<n> ' origin/main -- DESIGN.md
   ```

   Read each rule found whole, with its conditions. The design's *The parts* defines its terms.
   In a plugin's repository, search that repository's root `DESIGN.md` too, where it has one, and
   read it with the umbrella's design.

2. **Place what the change adds.** Say in plain words what somebody wants of it. Look for a word
   or a type that plugins already serve for it (D-WORD-14). Then find the matching line in the
   table of `DESIGN.md`, *Where something new belongs*, and write what that line says:
   - for a word, read `DESIGN.md`, *A word*, to choose its verbs, and D-WORD-1, D-CHARLY-7 and
     D-CHARLY-8 for its entry and its fields;
   - for a field of an existing word, read D-CHARLY-7, D-CHARLY-8, D-WORD-3 and D-WORD-14;
   - for a type, read D-VALUE-1 and D-VALUE-8;
   - for another engine or another word that does what an existing one does, read D-WORD-13 and
     D-VALUE-9;
   - name the plugin and its repository by D-TEXT-4.

   If the plan changes core or adds a property of the contract, judge it by D-CHARLY-5,
   D-CHARLY-6 and D-PLUGIN-5. If the design cannot carry the need after a redesign, go to
   *Change the design*.

3. **Run the plan conformance pass**, before the first implementation edit: one row per planned
   change (each word, field, type, property, shape, and every change of core), with its governing
   requirement and sentence.

   ```
   ### Plan conformance
   **Winning candidate:** (<label>) — <the candidate the supporting `SPIKE`'s **Winner:** names>
   | Planned change | Governing requirement | Disposition |
   |---|---|---|
   | <what will exist, in the design's vocabulary> | <D-id> | conforms — "<the quoted sentence it satisfies>" |
   | <lines the diff leaves alone that still diverge> | <D-id> | debt filed <owner>/<repo>#<n> — <why the gap is separable> |
   ```

   A row for a line the diff adds or rewrites is `conforms` only; `debt filed` is for
   untouched code that diverges, filed as `basis:debt` and left as it is (`/charly-internals:issues`). A deletion
   needs no row of its own: check that it removes nothing the design requires. A row with no
   governing rule stops the pass: go back to placing it, or to *Change the design*.

   Write the winning candidate line, then, instead of the table:
   - `No DESIGN-governed surface — <reason>`, only when the diff touches nothing the design governs;
   - `Design change — <reason>`, for the pull request that changes the design.

   The shape is `HOP.cue`'s `#PlanConformance`, which `pr-check` vets.

4. **Implement a designed feature**, when the plan needs one that the code lacks or does differently:
   1. Search for its issue; claim it, or the slice its owner agrees to, or file it and claim it as
      the blocker it is (`/charly-internals:issues`).
   2. List the legs in the order of the rulebook's *The change chain*. Skip a leg only when the
      feature has nothing in it.
   3. Land each leg as its own change through this procedure (`/charly-internals:git-workflow`,
      producer-first order).
   4. Resume the work that needed it, on the shape the design gives. Work that does not depend on
      the feature continues meanwhile.

5. **Implement**, then read the map in the issue's `PLAN` back against the diff before the push.
   Judge every quoted rule with all its conditions against the complete diff, the manifest as well
   as the code, and add a row for every surface the diff touches that the plan did not name. The
   description's `## Rulebook compliance` carries the map as it reads against the diff.

6. **Change the design** only under D-TEXT-1, in a pull request of its own that merges before the
   code that depends on it (the rulebook's C3):
   1. Spike each way to meet the need with the design as it stands (`/charly-internals:spike`).
      Name who fails without the change. Read all of `DESIGN.md` and `DESIGN.cue` yourself.
   2. Settle it with those it affects (HIVE.md, *Deciding together*).
   3. Draft the change by reading the whole of *How this text is used* in `DESIGN.md`:
      D-TEXT-1, D-TEXT-2, D-TEXT-3 and D-TEXT-4. Where a shape changes, edit `DESIGN.cue`, its field comments,
      and the prose and examples of `DESIGN.md` in the same pull request. For a correction of a
      contradiction, read the rest of the design and correct the statement that the rest speaks
      against.
   4. Keep the change to that need, and run the design check on the final tree:

      ```sh
      ./charly/bin/charly task design-check      # or: bash scripts/design-check.sh
      ```

      Paste its output and exit code; `design/checks.md` lists what it decides.
   5. Write `Design change — <reason>` in the plan conformance map, directly after the winning
      candidate line, and ask for the keeper's sign-off of the exact head
      (`/charly-internals:coordination`, the keeper's approval, and the rulebook's K1).
   6. Once the design change has merged, implement the code with this procedure from its start.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| A comment, skill or test shows a form other than the design's | The other text is wrong | Follow the design; fix the text or file it (`/charly-internals:issues`) |
| No rule names the thing you plan | The search used the thing's own name | Search by what it does, and place it by `DESIGN.md`, *Where something new belongs* |
| The plan changes core for one word | The need is placed in the wrong place | Read D-CHARLY-5 and place the need again |
| The plan works only if the design changes | Not every way with the design was tried, or the design lacks the functionality | Try them first; if each is refuted, *Change the design* |
| Code is planned, claimed or written on a design change still in review | The open change was read as if it were `main` | Stop (D-TEXT-1); plan on `DESIGN.md` of `main` |
| The body linter refuses the map | A disposition outside the two, a debt row with no issue, or a missing winning candidate | Fix the map; file the debt and list it under `## Filed issues` |
| A mechanical edit rewrites a line that diverges from the design | The rewritten line takes the design's form, and that form is not implemented yet | *Implement a designed feature* first, or land both together as the rulebook's *The change chain* allows |
| A map row quotes a rule whose condition lives outside the changed code | The pass read the quoted sentence, not the rule's own condition against the whole diff | Judge every rule's condition against the complete diff before the push |
| The design check fails on a change of the design | The change breaks a control of `design/checks.md` | Correct what the failing control names, and run the check again |

## References

None. The design is `DESIGN.md` and `DESIGN.cue`; its checks are in `design/checks.md`.
