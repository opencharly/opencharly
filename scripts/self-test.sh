#!/usr/bin/env bash
# self-test.sh — the umbrella's OWN committed builders' self-tests, in ONE place.
#
# WHY THIS FILE EXISTS. The builders below are plain shell, and their --self-test
# runs need no charly binary, no project and no submodule: measured on a light session
# worktree, they all pass standalone in seconds (measured 2026-10-24). The GATES list at
# the end runs the node gates' self-tests under the same rule — a gate whose self-test
# cannot fail is invalid, so its arms are exercised with every commit. The set used to exist only
# as the TEXT of the `self-test` task in charly.yml, so the commit gate could reach it
# only through `charly task self-test` — which needs the binary and a loadable
# project, and therefore could not run at all in a fresh session worktree (AGENTS.md
# U2 mandates one for every session). The consequence was measured: a fresh
# worktree could not commit (opencharly/opencharly#498).
#
# ONE OWNER (C4). The task (charly.yml) and the commit gate
# (hooks/pre-commit-gate.sh) both call THIS file, so the set of judged builders is
# declared once and cannot drift between the two callers.
#
# The set is a list, not five hard-coded lines, so a builder is added or removed in
# one place — and the runner names each builder as it runs it, so a pasted transcript
# says WHICH builder failed.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BUILDERS=(
  scripts/ff-evidence.sh
  scripts/ff-body.sh
  scripts/sync-dispatcher.sh
  scripts/init-submodules.sh
  scripts/measure-clone.sh
  scripts/pin-grep.sh
)

for builder in "${BUILDERS[@]}"; do
  echo "self-test: $builder --self-test"
  bash "$builder" --self-test
done

# The node gates' self-tests. Each one asserts its own arms (a fixture tree per arm), so a
# gate whose rule silently stopped firing fails HERE, with every commit.
GATES=(
  scripts/check-code-rules.mjs
  scripts/check-retired-names.mjs
  scripts/check-live-boundaries.mjs
)

for gate in "${GATES[@]}"; do
  echo "self-test: node $gate --self-test"
  node "$ROOT/$gate" --self-test
done

# The session CLI's own unit tests. lock.ts resolves the runtime directory every process of the
# user shares; the test proves the watcher's environment and the stop hook's resolve one path.
echo "self-test: node --test scripts/gh/lib/lock.test.ts"
node --test "$ROOT/scripts/gh/lib/lock.test.ts"

# What a host can prove. requires.test.ts gives a root and programs of its own, so each fact is
# judged on any host.
echo "self-test: node --test scripts/gh/lib/requires.test.ts"
node --test "$ROOT/scripts/gh/lib/requires.test.ts"

# The watcher's landing judgement. watch.test.ts proves a queued PR is progress (the queue runs
# the checks) and that the state summary names the queue, so no session is woken to re-trigger a
# PR the queue is already merging.
echo "self-test: node --test scripts/gh/lib/watch.test.ts"
node --test "$ROOT/scripts/gh/lib/watch.test.ts"

# The reads behind the owned set. owned.test.ts proves a message is judged over REST alone, and
# that a waiting watch asks only for the threads that changed, so it leaves the shared GraphQL
# budget to the other sessions.
echo "self-test: node --test scripts/gh/lib/owned.test.ts"
node --test "$ROOT/scripts/gh/lib/owned.test.ts"
