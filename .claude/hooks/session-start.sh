#!/usr/bin/env bash
# SessionStart hook — the session-start control (AGENTS.md, "The factory loop").
# It prints what this session owns on GitHub and everything due — an unanswered ASK or
# BLOCK, a RELEASE to answer, landed work's DONE — so a fresh, resumed or compacted session
# reads its threads and re-arms its watcher before it works. It informs and never blocks:
# every path exits 0.
INPUT=$(cat)
ROOT="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[ -f "$ROOT/scripts/gh/cli.ts" ] || exit 0
printf '%s' "$INPUT" | node "$ROOT/scripts/gh/cli.ts" session start
exit 0
