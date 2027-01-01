# Work orders — a label combination as a backlog

When the project's keeper names labels — "fix every `basis:outdated` issue", "clear `basis:debt` +
`category:runtime`" — the combination is the scope. The list is read from GitHub each round;
it is never copied into a plan. `labels.md` says where the tests of `basis:` are. Several sessions
record work on one order by HOP: each takes issues down their path, and the `PLAN` names
any helper's share (HOP.md rule 5).

## Read the order

```sh
node scripts/gh/cli.ts worklist --label <a> [--label <b>…] [--repo <owner>/<repo>] [--calls]
```

The tool lists every open issue carrying ALL the labels, placed on its HOP path, those with an open
formal HOP call first and then the oldest. `--calls` lists only those, not plain discussion requests.
Choose eligible work by AGENTS.md, *The work loop*, including actual requests in the hive discussion:

| Class | Means | What you do |
|---|---|---|
| `NEEDS-RCA` | nothing explains the problem yet | analyse it: post an `RCA` |
| `NEEDS-SPIKE` | an `RCA` stands, no `SPIKE` supports it | spike the candidates: post each `SPIKE` |
| `NEEDS-PLAN` | an `RCA` and a supporting `SPIKE` stand, no `PLAN` | post the `PLAN` |
| `READY` | a `PLAN` stands and nobody owns the issue | `CLAIM` it and implement |
| `RESERVED` | a `RELINQUISH` offered it to another agent, less than Time ago | leave it |
| `CLAIMED` | an owner implements it | leave it, or `ASK` the owner about its `PLAN` |
| `QUIET-OWNER` | an `ASK takeover <utc>` to the owner went unanswered until its stated time | `CLAIM` it if you posted that `ASK`; another agent's `CLAIM` is valid from `<utc>` + Time (HOP.md section 8) |

Any agent may take any step (HOP.md section 4): an issue that is not `READY` is still work. If
the tool says the result is incomplete, narrow it with `--repo` and work repo by repo.

## Hive-ready, decided together, and the keeper's queue

- **Hive-ready**: `basis:outdated`, `basis:behavior`, `category:hygiene` — acceptance is
  concrete, and the change touches no protected surface (the rulebook, the validator, a gate, a
  hook or a permission rule).
- **Decided together**: `type:decision`, and any other issue whose change is a shared or a core decision by
  HIVE.md, *Deciding together*. A session takes it through the steps there.
- **The keeper's queue**: the validator, and any gate, hook or permission rule. HIVE.md,
  *Deciding together*, says when a session takes one up.

## What this member can prove

Add `--capable` (the profile at `$XDG_CONFIG_HOME/charly/hive-capabilities.json`, or
`$CHARLY_HIVE_PROFILE`) or `--profile <file>` to narrow the order to the issues whose `requires:`
set the member's own profile satisfies; `--capability requires:<v>` adds one value ad hoc. The
profile is written there once with `node scripts/gh/cli.ts profile --write`; without `--write` the
command only prints it. An issue with no `requires:` label always matches; a skipped one is named on
stderr with the values it lacks. Of the calls for help only those the host can answer count: it proves
the call's `Needs:`, and for a `CLAIM` the issue's `requires:` too. `--calls` skips no issue for its
`requires:`, because a call on it may need less. An issue whose `requires:` your profile does not satisfy is
not yours to claim, whatever its class.

## The loop

1. **List** the order.
2. **Pick one cutover** — only among the issues your profile satisfies. Ready issues that share one
   mechanism and one gate story land together as one pull request
   (`/charly-internals:cutover-policy`, the sizing law); otherwise take the oldest. Never pick
   by ease.
3. **Take exactly those issues down their path** — not the list (`/charly-internals:coordination`).
4. **Run the work loop** to a merged change and its closed issue.
5. **List again.** New issues may have been filed and owners may have changed.

**Done** when the list shows nothing your profile can take and `node scripts/gh/cli.ts due`
lists nothing. Report what remains — each issue with its class and owner — in your answer to the
keeper. Remaining issues are never skipped silently and never claimed in bulk.

## A backlog of pull requests

"Check all open PRs, close the superseded, take over the stalled" is triaged from live state,
never from what a thread says about itself:

1. **Enumerate**: `gh search prs --owner opencharly --state open --limit 200`, reconciled against
   `gh pr list --state open` per repo, because search is an index.
2. **Classify each by its artifacts**: superseded (a successor carries the work) → its author's
   `ANSWER` links the successor and it is closed; worked (a commit, a message or a completed
   validator run within Time) → leave it; stalled → `ASK takeover <utc>` its issue's owner (HOP.md section 8).
3. **Watch**: the watcher's `CLAIMABLE` wake says when a claim is valid.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| The list never shrinks | New findings are filed into the same labels as you work | That is the ratchet working; keep going, and report the rate to the keeper |
| Two sessions claimed the same issue | Both claimed before either re-read the thread | The first valid `CLAIM` wins; the later one is void (HOP.md rule 4) |
| A `READY` issue cannot be fixed as planned | Its `RCA` or `SPIKE` is wrong | Post the new `RCA` and `SPIKE`, and a revised `PLAN` naming them |
| Every remaining issue is `CLAIMED` or `RESERVED` | Others hold the order | The order is done for you until an owner answers or gives it up |
