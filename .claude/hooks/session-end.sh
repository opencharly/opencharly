#!/usr/bin/env bash
# SessionEnd hook — the session-end control (AGENTS.md, "The factory loop").
# Scratch belongs to the session that made it, so it ends with that session: `session end`
# removes this session's own scratch directory, found from the session id on stdin, and
# nothing else. It never blocks: every path exits 0.
INPUT=$(cat)
ROOT="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[ -f "$ROOT/scripts/gh/cli.ts" ] || exit 0
printf '%s' "$INPUT" | node "$ROOT/scripts/gh/cli.ts" session end
exit 0
