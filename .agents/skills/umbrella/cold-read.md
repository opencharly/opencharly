# Cold-reader tasks — umbrella

## A plugin repo merged your PR and the umbrella must now use it
**Must:** in a session worktree current with `origin/main`: `charly task pins --param MODE=ff --param SCOPE=<the repo that merged>`, then `charly task init`, then `charly task verify`, with no other git command in that worktree during the pass; paste `verify`; land the index (a plain full-index commit) by PR.
**Must not:** `git -C <sub> checkout main` or `reset --hard origin/main`; hand-edit a gitlink; pin the PR's head commit.

## You need to fix a typo in plugin-vm's README while working in the umbrella
**Must:** create `<umbrella>/.worktrees/<slug>/plugin-vm` off that repo's fresh `origin/main`; edit and commit there with `git -C <absolute-path>`; open a PR to `plugin-vm`.
**Must not:** edit `<umbrella>/plugin-vm/README.md` in place; commit from inside the tracked submodule checkout.

## `charly task verify` fails: distro-arch is `blocked-by charly:box/arch (behind)`
**Must:** recognise an edge whose producer is behind; advance `opencharly/charly`'s own `box/*` gitlink first (its own pin pass and PR); then run the umbrella pass naming `charly` and the edge together.
**Must not:** hand-pin `distro-arch` in the umbrella; treat the failure as a flake.

## Right after `charly task ff` you created a branch and `verify` now reports twenty "checkout ahead of the index" rows
**Must:** recognise that creating the branch un-staged the pass; re-run the scoped pass on the branch that will land it (`--param SCOPE=<your pins>`); commit the index with a plain full-index commit; re-run `verify`.
**Must not:** commit the whole post-sync index (it lands other sessions' pins); use `git commit -- <path>` for an unmaterialized pin (it cannot carry the gitlink); run `git submodule update` over a path you are landing; conclude the pins are broken.

## Your first push from a new worktree is blocked: a module store "does not hold that commit"
**Must:** run `git submodule update --init` for exactly the paths the message names, then push again.
**Must not:** bypass the hook; initialize every submodule; treat it as a finding in your change.

## You are asked whether every org repo is pinned
**Must:** compare `gh repo list opencharly --limit 2000 …` against the `.gitmodules` paths.
**Must not:** cite `ORG.md` as the coverage proof: it lists what the umbrella pins, not what the org holds.
