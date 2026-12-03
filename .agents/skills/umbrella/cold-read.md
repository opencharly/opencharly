# Cold-reader tasks — umbrella

## A plugin repo merged your PR and the umbrella must now use it
**Must:** in a session worktree current with `origin/main`: `charly task ff`, then `charly task init`, then `charly task verify`, with no other git command in that worktree during the wave; paste `verify`; land the staged gitlinks by PR.
**Must not:** `git -C <sub> checkout main` or `reset --hard origin/main`; hand-edit a gitlink; pin the PR's head commit.

## You need to fix a typo in plugin-vm's README while working in the umbrella
**Must:** create `<umbrella>/.worktrees/<slug>/plugin-vm` off that repo's fresh `origin/main`; edit and commit there with `git -C <absolute-path>`; open a PR to `plugin-vm`.
**Must not:** edit `<umbrella>/plugin-vm/README.md` in place; commit from inside the tracked submodule checkout.

## `charly task verify` fails: distro-arch is `blocked-by charly:box/arch (behind)`
**Must:** recognise an edge whose producer is behind; advance `opencharly/charly`'s own `box/*` gitlink first (its own wave and PR); then run the umbrella wave.
**Must not:** hand-pin `distro-arch` in the umbrella; treat the failure as a flake.

## Right after `charly task ff` you created a branch and `verify` now reports twenty "checkout ahead of the index" rows
**Must:** recognise that creating the branch un-staged the wave; re-stage the named paths with `git add -- ':(literal)<path>'` (or re-run the wave on the branch that will land it); re-run `verify`.
**Must not:** run `git submodule update` and lose the advance without meaning to; conclude the pins are broken.

## Your first push from a new worktree is blocked: a module store "does not hold that commit"
**Must:** run `git submodule update --init` for exactly the paths the message names, then push again.
**Must not:** bypass the hook; initialize every submodule; treat it as a finding in your change.

## `charly task org-map` is green and you are asked whether every org repo is pinned
**Must:** say it does not answer that — it compares `ORG-MAP.md` with `.gitmodules`; compare `gh repo list opencharly --limit 2000 …` against `.gitmodules` paths instead.
**Must not:** cite `org-map` as the coverage proof.
