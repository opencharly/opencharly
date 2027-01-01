#!/usr/bin/env bash
# Stop hook — the stop control (AGENTS.md, "The work loop").
# A session may end its turn only when nothing it owns is unwatched, nothing addressed to it
# is unhandled, and nothing is left open after a merge. `session stop` exits 2 with the one command to run when that does
# not hold, and the harness hands that text back to the agent. Every other outcome —
# nothing owned, GitHub unreachable, no identity, the toolset absent — allows the stop.
# GitHub refusing the requests, or a thread of the session's, is no such outcome: nothing is checked there, so it exits 2.
INPUT=$(cat)
ROOT="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[ -f "$ROOT/scripts/gh/cli.ts" ] || exit 0
printf '%s' "$INPUT" | node "$ROOT/scripts/gh/cli.ts" session stop
[ $? -eq 2 ] && exit 2
exit 0
