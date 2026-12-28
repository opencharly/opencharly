# Issue labels — three required axes, and the optional `requires:` set

The four other optional axes — `hive:`, `rule:`, `design:` and `origin:` — are in
`optional-axes.md`.

Every issue in the org carries exactly one `category:`, one `type:` and one `basis:`, and any
number of `requires:` values. The sets are closed and identical in every repository.

| Axis | It says | Values |
|---|---|---|
| `category:` | which capability the remedy changes or exercises | `runtime`, `delivery`, `verification`, `experience`, `governance`, `hygiene` |
| `type:` | what the remedy is | `fix`, `feat`, `chore`, `docs`, `spec`, `decision`, `repo` |
| `basis:` | what the issue is measured against | `behavior`, `rulebook`, `outdated`, `request`, `debt` |
| `requires:` | what the host of the fresh C11 proof needs | hardware, privilege, deployment kind (what a box or a candy is deployed as, such as `vm` or `kubernetes`), engine, VM backend or host distro; `none` says "checked, needs nothing"; leaving the axis out declares no environment |

There are no severity, priority, size, status, session or owner labels: urgency and state are the
issue text, its open or closed state, its assignee and its HOP messages.

## Read the tests before you decide

The table above is an index, never the test. Each value's test is in
`dotgithub/labels/taxonomy.json`, a yes/no question that a reviewer can answer from the issue's
text. `dotgithub/README.md`, *Issue-label taxonomy*, has the command that prints one axis; run it in
`dotgithub/`, once each for `category`, `type` and `basis`, and for `requires` when the proof needs
a special host.

The three required axes share one test, `remedy`. Read it first: it says what stands for the remedy
before anyone knows it, and it settles the cases that several tests seem to fit, whatever a label's
own test says.

## What the tests leave to you

- The primary action wins; the files an issue names are evidence.
- A violation belongs to the code or text that violates, never to the document it violates.
- A correction that changes only declarations of the machine-checked contract is `type:spec`, also
  when it corrects a violation of DESIGN.
- Prose that breaks a rule of the rulebook is `category:experience`, `type:fix`, `basis:rulebook`
  (`category:governance` when the prose is the rulebook's own); prose that contradicts DESIGN or the
  tree is `basis:outdated`.
- A change to the rulebook's own policy is `category:governance`, `basis:rulebook`.
- A new repository is `basis:request`, or `basis:rulebook` when a cited rule of the rulebook
  demands it.

## Which issues a host can take

A member's profile is the set of `requires:` values its own host provides, produced once with
`node scripts/gh/cli.ts profile --write`.
`worklist --capable` (or `--profile <file>`) keeps only the issues whose `requires:` set the profile
satisfies; an issue whose set it does not satisfy is not claimed. A call for help on such an issue may
still be one the host can answer: `--calls` lists those.

## Under-specified and split

- **Under-specified**: no category fits, or the issue names no file, no failing artifact and no
  requested addition, or presents two conflicting controls without choosing one. It is not
  labelled; add the reproducing step, the artifact or the file first.
- **Split**: two deliverables are co-equal with no primary. File one issue per half, each
  naming the original (`Split from #N`); the second names the first (`Sibling: #N`), and a
  comment on the first names the second. Close the original as not planned with a comment
  naming both. The halves do not overlap. Work that a `PLAN` finds to have parts that stand alone
  (`/charly-internals:cutover-policy`) is split the same way, into as many issues, each with its own
  labels and `requires:` and each naming the original; the comment that closes it names them all. Give each the root cause analysis and the spike of its part when you file it
  (`--rca-file`, `--spike-file`) and post its `PLAN`, because nothing on the closed original counts for
  it. `CLAIM` the part you start on and leave the others unclaimed. On each one that can start at once,
  post a `HELP` that wants its `CLAIM` (`/charly-internals:coordination`); a part that still waits for
  others gets its `HELP` from you when they have all landed. A call nobody answers ends by itself: take that part when yours has landed. Split an issue another session owns only with its
  owner, on the thread.

## Checking labels

```sh
labels.sh validate                     # the taxonomy's disjoint values, axes and renames[]
labels.sh explain <issue>              # the derived values and the deciding rule
labels.sh audit --org --state open     # missing, doubled and unknown labels, with the issues
labels.sh migrate --all --dry-run      # the renames[] wave, planned per repo
```

(`opencharly/.github` `scripts/labels.sh`.) Changing the taxonomy itself is a change to
`opencharly/.github` and runs that repo's held-out cold-reader round.
