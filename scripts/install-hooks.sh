#!/usr/bin/env bash
# install-hooks.sh — install this clone's git hooks: the umbrella's own gates, and HOP's
# commit-msg hook for every module store, so every subrepo session worktree carries it.
#
#   umbrella      core.hooksPath hooks       pre-commit, pre-push, commit-msg
#   module store  core.hooksPath <clone>/hooks/hop   commit-msg alone (HOP.md section 9)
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
    git --git-dir="$store" config core.hooksPath "$clone/hooks/hop"
    n=$((n + 1))
  done < <(find "$common/modules" -name HEAD -type f -not -path '*/refs/*' -not -path '*/logs/*' -print0)
fi
echo "core.hooksPath = $clone/hooks/hop on $n module store(s) — commit-msg is live in every subrepo worktree"
