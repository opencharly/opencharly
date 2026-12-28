# What the org configures by itself

`opencharly/.github` is the one source of the landing gate: `scripts/org-ruleset.sh` (`apply`, `verify`).

## The rulesets

- **Two org rulesets from one payload builder.** Ruleset A targets every active non-fork repo
  whose default branch is `main`, on `refs/heads/main`. Ruleset B targets the active forks, on
  their default branch, with the same rules.
- **The rules**: the `workflows` rule requiring
  `opencharly/.github/.github/workflows/org-wide-pr-validator-required.yml`; one required status
  check, `validate / validate`, with the branch required to be up to date; no non-fast-forward
  push, no deletion, no creation.
- **The only bypass actor** is the `charly-auto-merge` GitHub App, for the protected-`main`
  writes only it makes: creating `main` for a new repo and the fork sync. Nobody else
  has a bypass, and there is no review rule: the validator is the gate.
- **Per-repo settings with no org default**, which `apply` sets from the script's one
  `repo_settings()` table: `allow_auto_merge`, `delete_branch_on_merge`, update-branch
  disabled, and the squash title and body (`PR_TITLE`, `PR_BODY`).
- `verify` fails, naming the repo, when a fork is missing from ruleset B or a repo lacks the
  settings.

## The checks before the model

The required workflow runs a repository's deterministic checks first; no model reads a change one
of them refuses. `ci/classes.yml` (read from `main`, never from the pull request) puts a
repository in exactly one class:

| Class | Repositories | Checks |
|---|---|---|
| plugin, package | `plugin-`, `charly-`, `pkg-` | `go`, `config` |
| config-only | `layer-`, `pod-`, `distro-`, `vm-`, `box-`, `cloud-`, `asset-` | `config` |
| core, product | the names the file lists, as in `ORG.md` | `go`, `config` |
| corpus | `marketplace` | `go`, `config` with the corpus proof |
| fork | GitHub's fork flag | none: a fork runs its upstream's workflows |

`go` is build, vet, gofmt and test of every Go module outside `testdata/`; `config` is `charly box
validate`. The corpus proof, a step of the `config` job, runs `charly marketplace generate` and
fails when a generated file, a skill page or `DISPATCHER.md`, differs from the commit. It calls no
script of the marketplace, whose tree holds the generator (`tools/marketplace-cli/`) and the refs
list, and without a `charly.yml` it fails. Any other check runs where its subject exists. Every
repository also runs the description contract and its declared golangci-lint, by the base branch's
configuration and by the pull request's own where that differs. So a wanted loosening lands alone first.

## The landing chain

1. A pull request is opened or pushed → the required workflow runs in the target repo, calls
   the reusable `pr-validator.yml`, and produces `validate / validate`.
2. On a PASS the same workflow enables native auto-merge, squash.
3. The merge is a `push` to the default branch, on which the repo's `tag-on-merge` caller invokes
   the org's reusable workflow, one run per repository at a time. It tags the merge commit
   `v<YYYY.DDD.HHMM>`. Every repo's squash settings make that commit carry the PR title and body
   (`squash_merge_commit_title=PR_TITLE`, `…_message=PR_BODY`, set by `scripts/org-ruleset.sh`);
   nothing is written to `main` after the merge. The Go-module repos — `sdk`, `spec`, `plugin-gh`,
   root modules with an external Go-module consumer — are tagged in Go's form `v0.<YYYYDDD>.<HHMM>`;
   every other repo gets the plain `v<YYYY>.<DDD>.<HHMM>`. A `plugin-` repo whose module is a
   SUBDIRECTORY additionally gets `candy/<repo>/v0.<YYYYDDD>.<HHMM>` (`plugin-gh`'s module is at the
   root, so it does not). Each run tags every untagged merge of the last 24 hours
   (`SWEEP_WINDOW_HOURS`), so a merge-queue batch is tagged by its one run, and a merge without a
   tag after its run finished is a finding.
4. In a repository that carries the `merge queue` ruleset, the armed request puts the PR in the
   queue, which runs the required workflow on its own head (a `merge_group` run): the deterministic
   checks on the merged tree, then `certify`, which calls no model and passes only when the latest
   verdict is the gate's `PASS` for the head, the description, the rules and the keeper's sign-off. When
   one of the last three changed, `certify` fails and starts the validator's run on the pull request
   again. A queue entry is its own concurrency subject: the group of the required workflow ends in the
   pull request's number, or in `merge_group.head_ref`, because a `merge_group` run carries no pull
   request. Without that, the entries of a repository would cancel each other's runs and leave the queue.

## A caller may not grant less than a job of the reusable declares

GitHub compares the reusable's **declared** permissions with the caller's grant when the run
starts, never the API calls its jobs make. One scope above the grant fails the WHOLE run at
startup: zero jobs, no `validate / validate`, and nothing in the org can merge. The ruleset reads
the required workflow from `main`, so a pull request that lowers a grant is still judged by the
old caller, and only the next pull request finds out.

`scripts/check-caller-permissions.py` in `opencharly/.github` holds it before the merge, run by
`workflow-checks`. Lower a grant and the reusable's matching declaration in the same change. When
the gate is already down, restore the caller's grant first, then reduce both surfaces with their
own live proof.

## Changing what the validator enforces

The validator judges by the umbrella's `AGENTS.md`, `DESIGN.md`, `HOP.md` and the rules of its
skills, at the commit of `main` its verdict names on the line `Rules:`, and by the target
repository's own `AGENTS.md` from its default branch. A rule changes in the pull request that edits
its text, and is in force on the first review after the merge; no pin has to move. The merge queue
compares the texts too: it refuses a `PASS` given before one of them changed, and starts the review
again (step 4 above). A rule that blocks too much is taken back by a pull request that reverts it.

- **What the model is given:** `scripts/gh/validator/context.tsv` names each file and the parts taken from it, no others.
- **How it judges:** `scripts/gh/validator/prompt.md`, its system prompt, which also defines S1–S4 and L1–L3.
- **See it:** the command in `.agents/agents/pr-validator.md` writes both, as the gate does.
- **Whether a finished review used your umbrella rule:** the line `Rules: opencharly/opencharly@<commit> …` of its message names the commit it judged by. It did when, in a fetched umbrella checkout, `git merge-base --is-ancestor <your merge> <that commit>` exits 0.

A heading the table names is part of the gate: a rule set that cannot be read stops every review of
the org, the repair's own included. So `pr-check` refuses a change that renames or empties one, or
that takes the set over its budget, until the table follows in the same pull request. Were one on
`main` all the same, the keeper names an earlier commit of `main` for the repair (below).

## When the gate cannot judge its own repair

The required check is never repaired by weakening it. Three invariants decide the repair:

1. **The gate is the released engine and its released plugin bundle.** `Ensure charly`
   resolves the pinned release, fetches its digest-verified binary and its
   `charly-plugins-linux-amd64.tar.gz` into the job's own directory, puts that binary first
   on `PATH`, exports `CHARLY_PLUGIN_DIR`, and refuses a bundle without `plugin-review` as
   INFRA (`incomplete-bundle`). A charly installed on the runner is never run, and the gate builds
   no plugin on a runner: neither its Go toolchain nor its module egress is an input to a verdict.
2. **An infrastructure cause is INFRA, not a verdict.** `engine-build` (the welded plugin
   could not be built), `context-not-loaded` and `context-missing` (the engine did not load the
   rules it was given) and the asset classes set `inconclusive_infra=true` and do not count toward
   the round limit (`AI_REVIEW_AUTO_CLOSE_AFTER`); `engine_defective` still wins.
3. **The repair is a keeper act under the narrowest bootstrap.** The required caller reads
   `pr-validator.yml@main`, so a PR repairing it cannot be judged by its own text. Use a
   **repo-scoped** emergency `CHARLY_VERSION` on each repository a pull request of the repair is in:
   `opencharly/.github` for the workflow; for the engine `opencharly/plugin-review`, and `opencharly/charly`,
   whose release carries it. Its value is a published release that gave a verdict; the log of such a run names it, `engine_source=latest tag=…`:

   ```sh
   gh variable list --repo opencharly/.github          # record the current value
   gh variable set CHARLY_VERSION --repo opencharly/.github --body <published-tag>
   # rerun the required check on the repair head (REST rerun)
   gh variable delete CHARLY_VERSION --repo opencharly/.github   # once the latest release, which unset means, gives a verdict
   ```

   The PR body records the override and its removal. Never move the org pin, add a bypass actor, patch
   the fleet's on-PATH charly, or merge past a red required check with `--admin`.

   When the step `Give the engine the rules` names a file or heading, the rules on the umbrella's `main`
   are the broken input. The same commands then set and delete `RULES_COMMIT` on
   `opencharly/opencharly`, where that repair lands. Its value is the full id of a commit of `main` that
   gave a verdict, from the line `Rules:` of one; the gate refuses one that is not on `main`.

The repair PR carries a control that runs in an ordinary workflow (`workflow-checks`), so it is
proven even though the required gate cannot judge it: `scripts/ensure-charly_test.sh` runs the
shipped `Ensure charly` text against fixtures (the release's binary and bundle are fetched, an
installed charly never runs), and `scripts/inconclusive-class_test.sh` covers the INFRA classes. A
repair in a workflow is signed on the exact head (C12) before its run; that log carries the proof.

**Done when:** a fresh review on a repository that inherits the org default logs
`engine_source=latest` and the bundle fetch, and gives a `PASS` or a `BLOCK` with no host build (for
the rules: its `Rules:` names a commit with the repair); the control fails without the bundle and
passes on the merged tree; the blocked pull requests were re-run; the override is gone; and ONE RCA
issue names the missed control.

## Action versioning: a policy, not a reflex

A workflow's `uses:` names a major-version tag (`actions/checkout@v5`) or a full commit SHA, a
deliberate trade-off:

- a **version tag** follows the action's own fixes, at the cost of accepting its owner's releases;
- a **full SHA** cannot be retargeted, at the cost of a manual bump for every fix.

The repository that runs the org's action-runtime pin control requires the SHA form for its own
workflows. Elsewhere, a lint finding about `unpinned-uses` is a reason to DECIDE the repository's
policy (and, if needed, adopt the control), never to pin silently or as a drive-by.

## The fleet's module egress

The runner image ships **with no Go by design**; every job that runs `go` declares its
toolchain with `actions/setup-go`, and the validation gate builds nothing. The self-hosted
fleet's egress then refuses `proxy.golang.org`'s signed `storage.googleapis.com` redirect for
modules the runner cache does not hold. Go's COMMA `GOPROXY` list advances past an entry only
on HTTP 404/410 — every other status is terminal — so the default
`https://proxy.golang.org,direct` aborts and `direct` is never tried. The PIPE form
(`https://proxy.golang.org|direct`) falls through on ANY error and hands the module to its own
VCS, github.com, which the runners reach. Workflows that fetch modules declare it; a fleet-wide
runner `.env` carries it for the jobs that declare none. The egress itself is keeper
infrastructure.

## The fleet's Go caches

Every `actions/setup-go` step states its cache decision: `cache: false` on a fleet job,
`cache: ${{ runner.environment == 'github-hosted' }}` on a hosted one. A fleet machine's runners
share one persistent Go cache, so a restore untars an archive over files other jobs read, and two
restores at once leave modules half-extracted. The org's Go gate (`plugin-go.yml`) carries the
decision; `.github`'s `scripts/setup-go-cache_test.sh` checks it.

## Onboarding a fork

1. Add no repo ruleset and no validator workflow. Run `scripts/org-ruleset.sh apply`: ruleset B
   picks the fork up.
2. Add the tag-on-merge caller by a pull request carrying the template verbatim (the skill's
   procedure step 4); the reconciler's `scope=forks` report then shows it canonical.
3. Confirm the settings `apply` asserts.
4. Land one canary pull request: exactly one `validate / validate` run on its head, auto-merge
   armed, the merge, and the tag on the fork's default branch.
5. Sync from upstream through `sync-forks.yml`, which uses the App token; a user-token
   `gh repo sync` is a direct push and is refused. It never forces; a conflict is reported.

## Outside the gate, by design

| Kind | Example | Why |
|---|---|---|
| a vendored upstream on a non-`main` default branch | `pixelflux` | consumed as a pin, not a landing target |
| an artifact-branch sink | `omarchy-eval-artifacts` | a branch that receives published output |
| an archived repo | — | read-only: GitHub accepts no push and no pull request |
