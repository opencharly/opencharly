#!/usr/bin/env bash
# install-hooks.sh — install this clone's git hooks: the umbrella's own gates, and for every module
# store HOP's commit-msg hook and the org gate's contract before a push, so every subrepo session
# worktree carries them.
#
#   umbrella      core.hooksPath hooks              pre-commit, pre-push, commit-msg
#   module store  core.hooksPath <clone>/hooks/hop  commit-msg (HOP.md section 9) and pre-push (pr-check)
#
# Setting `core.hooksPath` in a repository's own config is configuration, not the per-command
# `git -c core.hooksPath=…` bypass `.claude/hooks/gitcmd.py` refuses (AGENTS.md C12). The store
# path names the MAIN clone, so it outlives every session worktree. Idempotent; it changes
# nothing else.
#
# Usage: bash scripts/install-hooks.sh [<any directory inside the clone>]
set -euo pipefail
start="${1:-$PWD}"
common="$(git -C "$start" rev-parse --path-format=absolute --git-common-dir)"
clone="$(dirname "$common")"
git -C "$clone" config core.hooksPath hooks
echo "core.hooksPath = hooks — the umbrella's pre-commit, pre-push and commit-msg are live"
n=0
if [ -d "$common/modules" ]; then
  while IFS= read -r -d '' head; do
    store="$(dirname "$head")"
    [ -f "$store/config" ] || continue
    # The file, not the repository: git refuses to open a store whose submodule was retired, because
    # its core.worktree names a directory that is gone.
    git config --file "$store/config" core.hooksPath "$clone/hooks/hop"
    n=$((n + 1))
  done < <(find "$common/modules" -name HEAD -type f -not -path '*/refs/*' -not -path '*/logs/*' -print0)
fi
echo "core.hooksPath = $clone/hooks/hop on $n module store(s) — commit-msg and pre-push are live in every subrepo worktree"
