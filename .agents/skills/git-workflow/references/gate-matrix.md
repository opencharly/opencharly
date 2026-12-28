# The gate for each change class

C11 asks for the gate that exercises the change; this table names it. A gate that cannot fail on the
change proves nothing, and a changed path no gate ran is unproven.

| Change class | The gate | Tier it earns |
|---|---|---|
| **Documentation**: Markdown, comments, a pin whose whole range is documentation | for the umbrella's pages `node scripts/check-guidance-facts.mjs` and `node scripts/check-harness-config.mjs`, the second also with `--self-test`; for `HOP.md` also `charly task hop-check`; the cold read of a changed Markdown page, and a sweep of every claim the change retires; no bed | `documentation reviewed` |
| **Design**: `DESIGN.md`, `DESIGN.cue` and `design/` | `charly task design-check`, which runs the schema against its examples and negative cases and checks the tables beside it, all but `retired-names.tsv`, whose check is `charly task retired-names`; for changed Markdown the gate of the row above as well | `fully tested and validated`; `documentation reviewed` when nothing but Markdown changed |
| **Hook, script or workflow** | run the changed script itself and its test (a prompt: an agent carries out a task with it); run a workflow's changed step on the text taken out of the workflow, or live | `fully tested and validated` |
| **Harness configuration** | the harness and binding checks, and one run of each changed validator | `fully tested and validated` |
| **Go library** with nothing to deploy (`spec`, `sdk`) | the module's own suite, with a test that executes the changed path. A behaviour only a consumer can show is proven on the consumer's pull request, which the body names | `fully tested and validated` |
| **Go code of `charly` or a plugin** | the module's suite, then a fresh `charly check run` of each bed whose kind the changed path serves; a change to a shared loader, resolver or schema runs every matching bed | `fully tested and validated` |
| **Candy, box, pod, VM or deployment configuration** | `charly box validate`, then a fresh bed whose stack holds the changed entity | `fully tested and validated` |

- **A mixed change takes the gate of every class in it**, and the tier of the heaviest.
- **In the umbrella, `./charly/bin/charly task verify` is part of the gate** when the change moves a pin or
  alters what a hook, a script, `charly.yml` or harness configuration does: it runs the checks of the
  tooling with their self-tests, and judges the pins. A moved pin needs nothing beyond it,
  whatever its commits change, because they were proven in their own repository
  (`/charly-internals:umbrella`). A change of pages (the documents at the root and the skills) or of
  comments alone does not take it: the commit hook and the documentation row hold every check of it that
  reads a page.
- **The class is what the changed line does.** A comment is documentation. A field in a YAML file is
  configuration, and a prompt an agent executes is a script, whatever the file's extension is.
- **The bed is named, fits the change and ran fresh.** The wrong bed, too few beds, a bed that never
  reaches the changed path, a dry run, or a rebuild in which the changed code did not run is not the gate.
- **Only a target marked `disposable: true` is destroyed or rebuilt for proof.** A name or a lifecycle
  word never marks one.
- **New behaviour ships the test or check that fails without it.**
- **A module with no bed proves that it has none**, on the head it pushes. Its suite is then the whole
  gate:

  ```sh
  git grep -nE '^[[:space:]]*disposable:' HEAD -- '*.yml' '*.yaml'; echo rc=$?   # rc=1: no target is marked
  ```

- **A part of the gate earns a lower tier.** The changed path ran live and the gate did not pass:
  `analysed on a live system`. Where the row asks for more than a suite, a compile, a unit test or a
  dry run alone is `syntax check only`, which is never pushed. Documentation has no part: every check
  passes, or it is not ready.

Which bed serves which kind, and how a bed is written: `/charly-check:check`. How to run one:
`/charly-internals:bed-runs`.
