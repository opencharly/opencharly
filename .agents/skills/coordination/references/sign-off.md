# The keeper's approval

HOP.md rule 14 lets a deployment require an approval before a pull request lands; charly requires
the keeper's for a change to any guarded surface: AGENTS.md C12 holds the one list, the design and
the security machinery included. The keeper is a role: whoever is responsible for what the change touches,
whatever kind of mind they are.

## What makes it valid

- **It is an `ANSWER approves` `From: keeper` naming the `Head:`**, replying to your
  `ASK To: keeper`. It applies only to that head: a new head needs a new approval.
- **The keeper's no is an `ANSWER refuses` naming the `Head:`.** The latest of the two on a head
  counts, so a no after a yes withdraws it. An `ANSWER` with neither word decides nothing about
  a head, whatever its body says: do not take it for an approval.
- **The keeper's yes to a decision that changes no guarded file** is a plain `ANSWER` on the issue (HIVE.md,
  *Deciding together*). It answers a question and approves no head; the rule for the account holds for it too.
- **The posting ACCOUNT makes the decision valid** (HOP.md section 11). The account must be in the
  keeper set, the `AI_REVIEW_MAINTAINER` org variable
  (`gh variable get AI_REVIEW_MAINTAINER --org opencharly`). Verify it by the comment's author,
  never by its `From:` or its body. An account joins the set when the org's keeper adds it.
- **A decision is the keeper's act.** Whoever posts it does so as the keeper or at the keeper's
  explicit direction, and says which. No account decides for another, and no agent posts a
  decision the keeper did not give. This prints the message to post on the pull request, with
  `refuses` in place of `approves` for a no. Do not write its first lines by hand: a message with a
  slip in them is no HOP message, and an earlier yes then stands.

  ```sh
  node scripts/gh/cli.ts build ANSWER approves --from keeper --to <author> --head <sha> --body-file <file>
  ```
- **An approval never replaces the review.** The validator judges an approved change in full.
- **No approval waives a hard rule.** A bed exemption, a skipped gate or a C-rule violation is
  not approval-waivable from any account.

## When and how

1. **Ask for every head of a guarded change**, as an `ASK --to keeper --head <sha>` on the pull
   request, naming what it changes: directly after you open the pull request, and before the push of
   each later head. Then ask with the harness's question tool, which waits for the answer. Do not
   wait for the check.

   `pr-check` knows some guarded paths by itself. For any other gate the run waits only when it finds
   this `ASK` from the slug in the description's `From:`, and it looks once, early in the run. When
   the `ASK` comes too late, the review runs without the approval: ask all the same, and answer a
   `BLOCK` as always. A question about anything else carries no `--head`, because naming the head
   makes it wait.
2. **The approval names a head**, so it can only exist once the head does. The run that a push
   starts finds none: its check is red, its `contract` job says that the approval is awaited, and
   no `BLOCK` is posted, so nothing is owed on the thread and no round is spent. When the run also
   has a finding, that finding is a `BLOCK` as always.
3. **When the keeper has refused the head**, the next run of the check is red and names the `ANSWER`,
   the merge queue's own run included. Fix what the `ANSWER` says and ask for the new head as in
   step 1, on any path.
4. **Once the keeper has approved the head**: cite the approval in the description by its author
   and URL, then re-run that run exactly once
   (`/charly-internals:git-workflow`, verdicts, "A body-only fix").

**Keep an approved head.** The push hook refuses a push that replaces a head the keeper has approved. It
passes in two cases:

- **A `BLOCK` of that head came after the approval.** Push the fix, and ask as in step 1.
- **You asked first.** The change cannot land as it is (the base conflicts, or the branch is
  `BEHIND` and there is no merge queue) or would do harm once landed. Commit, post step 1's `ASK`
  before the push, with `--head <new sha>` and the reason, then push without waiting for the
  answer. No second `ASK` follows. An `ASK` that names the old head opens nothing.

Anything else, a typo or an improvement, goes into a change of its own.

Everything that does not depend on the approval continues meanwhile. For a change of DESIGN, C3 says which
code stops.
