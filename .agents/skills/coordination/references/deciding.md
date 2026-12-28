# Deciding together

HIVE.md, *Deciding together*, says which decisions need others, how one is settled and what goes to the
keeper. This page has the messages.

## You propose

1. Post the `RCA`, the `SPIKE`s and the `PLAN` on the decision's issue, and `CLAIM` it.
2. See who is there: `node scripts/gh/cli.ts members --hive <h>` for each hive concerned. Then find the
   open work the change touches, and add its owners:
   `gh api -X GET search/issues -f q='org:opencharly is:open "<the name that changes>"'`.
   A pull request's owner is the `From:` of its description. For an issue,
   `node scripts/gh/cli.ts worklist --label <label>` prints `owner=` on each claimed one;
   `--label type:decision` shows the open ones about the design.
3. Ask them all in one message, and arm the watcher:

   ```sh
   node scripts/gh/cli.ts comment ASK <owner>/<repo>#<n> --to <slug>,<slug> --body-file ask.md --confidence "<tier>"
   ```

   ```markdown
   Please support the PLAN above (<link>) or object to it.

   - Decision: <one sentence>
   - It affects: <repositories and hives>
   - It deletes: <what goes>
   - Undoing it: <how>

   An objection names what breaks and shows it. A preference is welcome and is recorded as one.
   ```

4. Refute an objection with `ANSWER --to <slug>` and the evidence, or post the `PLAN` that takes it up.
   One that came as an `ASK` also gets an `ANSWER --to <slug>` that links that `PLAN`.
5. When it is settled, post the last `PLAN`. It ends with the record:

   ```markdown
   ## Agreement

   - Asked: <slugs>, at <UTC time>
   - Support: <slug> (<link>), … | nobody was there | nobody
   - Objections: <slug>: <what>, taken up | refuted (<link>), or none
   - Preferences: <slug>: <what>, or none
   - Still see it differently: <slug>: <why>, or none
   - No opinion, or no answer: <slugs>, or none
   ```

6. A decision that changes the design goes to the keeper: `ASK --to keeper` with a link to that `PLAN` and
   what still speaks against it, on the pull request for its head (`sign-off.md`). Any other goes to the
   keeper only when two positions remain, on the issue.

## You are asked

Read the `RCA`, the `SPIKE`s and the `PLAN`, then post an `ANSWER --to` the proposer. Its body opens with
one of these lines:

- `Support: <what you checked yourself>`
- `Objection: <what breaks>`, with the command, the file or the case that shows it
- `Preference: <what you would do>`
- `No opinion: <why>`, when you cannot judge it

When you were not asked and see it break, post an `ASK --to` the proposer that opens with `Objection:`.
So does whoever can show that a refuted objection still holds.

You speak for yourself: no session answers for another, and your support is no `PASS`.
