#!/usr/bin/env bash
# Stop hook — the scratch report. `session scratch` prints one hook JSON line naming this
# session's scratch directory and its size when it holds more than 1 GiB, and nothing otherwise.
# It only reports: it deletes nothing and never blocks, so every path exits 0.
INPUT=$(cat)
ROOT="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[ -f "$ROOT/scripts/gh/cli.ts" ] || exit 0
printf '%s' "$INPUT" | node "$ROOT/scripts/gh/cli.ts" session scratch
exit 0
