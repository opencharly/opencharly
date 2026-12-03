---
name: issues
description: |-
  Finding, filing, claiming and closing an issue; the three label axes (category, type, basis); working a label-combination work order or a backlog batch. Load before starting non-trivial work, before filing anything, and when a merged PR must close its issue.
---

# issues — find, file, claim, close

## When to load

Before any non-trivial work (the issue comes before the branch), whenever a finding must be
filed, when the operator names a label combination to work through, and after a merge.

## Rules that never bend

1. **Search the org before you file or start.** An issue that fits your work is claimed, never
   duplicated; a second issue or an unclaimed start is duplicate work.
2. **An issue is the output of a finished RCA** (C1): verified evidence, the mechanism, the
   missed control, the blast radius, the root fix and the spike result. "Probably", "seems" and
   "I think" mean the RCA is not finished, so nothing is filed yet.
3. **A blocker is yours.** If the finding blocks YOUR progress, file it `--blocking`: you are
   assigned, the claim is posted, and you fix it — in this change, or producer-first in its
   repo. You never wait on your own issue.
4. **A separable finding is filed unclaimed** (`--non-blocking`) and listed under the PR body's
   `## Filed issues`. A filed issue is the only legal deferral; claiming what you will not start
   hides it from the session that would.
5. **A finding raised ON your PR is never filed away.** Fix it in the next round or rebut it on
   the thread with evidence.
6. **Exactly one value on each of three axes** — `category:`, `type:`, `basis:` — decided by the
   tests in `references/labels.md`, never by the repository's name. There is no fallback value:
   an issue that cannot be decided is improved or split, never guessed.
7. **Labels say what the work is, never who has it.** Ownership is the assignee plus the latest
   ownership comment on the thread (`/charly-internals:coordination`).
8. **Claim before you branch**, and post the plan as the first `STATUS` after the claim: the
   issue carries the plan for every harness and every later session.
9. **Close it yourself.** After the resolving PR merges, the issue is closed with the merge
   reference. An issue without a merged resolving PR is not resolved.
10. **A work order is worked one cutover at a time** (`references/work-orders.md`): never claim
    the list.

## The procedure

1. **Search.**

   ```sh
   gh search issues "<terms>" --owner opencharly --state open
   gh search prs    "<terms>" --owner opencharly --state open
   ```

2. **An issue exists.** Read it and its comments in full. No live owner → add your evidence and
   claim it. A live owner → coordinate on the thread: offer a named slice and claim only that,
   or follow the takeover rules (`/charly-internals:coordination`).

   ```sh
   node scripts/gh/cli.ts comment CLAIM <owner>/<repo>#<n> --assign --body "<the slice you take>"
   ```

3. **No issue exists.** Finish the RCA (`/charly-internals:root-cause-analyzer`), then file ONE
   issue in the repo that owns the remedy. The wrapper refuses a body without the RCA fields,
   without evidence that carries a command, its output or a `path:line`, and without the three
   axes:

   ```sh
   node scripts/gh/cli.ts issue --repo opencharly/<repo> --title "<the specific defect>" \
     --category category:<v> --type type:<v> --basis basis:<v> \
     --remedy "<files or behaviour the fix touches>" --cited "<the rule, D-id or file, or none>" \
     --blocking | --non-blocking \
     --mechanism "…" --missed-control "…" --blast-radius "…" --root-fix "…" \
     --evidence-file <pasted-commands-and-output.md> --spike "<the round's result | none: why>"
   ```

   `--dry-run` prints the body first. The org issue form is the same contract for a person.
4. **Post the plan and watch.** The first `STATUS` names the slice, the candidates, the chosen
   approach and the DESIGN requirements it conforms to. The claimed issue is in the watch set
   from this moment: `node scripts/gh/cli.ts watch --owned`.
5. **Reference it from the PR**: `Closes <owner>/<repo>#<n>` as plain text. A reference inside
   backticks is code to GitHub and closes nothing.
6. **Close it after the merge** — part of close-out (`/charly-internals:git-workflow`):

   ```sh
   gh issue view <n> --repo <owner>/<repo> --json state --jq .state     # still OPEN?
   node scripts/gh/cli.ts comment RESOLVED <owner>/<repo>#<n> --body "Merged in #<pr> (v<CalVer>)."
   gh issue close <n> --repo <owner>/<repo> --reason completed
   ```

A work order — "fix every issue labelled X and Y" — follows `references/work-orders.md`.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| The wrapper refuses: "missing --mechanism …" | The RCA is not finished | Finish the RCA; do not fill the fields with guesses |
| The wrapper refuses the evidence | It is prose with no trace | Paste the command and its output, or a `path:line` |
| The API rejects a label | The value is outside the closed set | Read `references/labels.md`; never invent a label |
| Two categories fit equally | Two co-equal deliverables | Split into two issues that name each other; close the original naming both |
| No axis can be decided | The issue names no file, artifact or requested addition | Add the reproducing step and the artifact, then label |
| The PR merged and the issue is still open | The closing keyword did not fire | Step 6 |
| An issue you filed blocks you and nobody takes it | It was filed `--non-blocking` | Claim it and fix it; a blocker is the filer's |
| A text contradicts the code | Outdated guidance | Decide which side is wrong; when it is the text, file `category:experience` + `type:fix` + `basis:outdated` — or fix it now if your change touches it |

## References

- `references/labels.md` — step 3: every value's test, the boundaries, the violation table.
- `references/work-orders.md` — a label combination or a backlog batch.
