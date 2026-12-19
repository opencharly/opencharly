---
name: harness-codex
description: |-
  The mechanisms a session running in Codex uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in Codex.
---

# harness-codex — the roles, in Codex

## When to load

When you run in Codex and the rulebook or a skill names a role: the question tool, a
managed background command, the session controls, a worker.

## Rules

The rules every harness shares, and the substitutes where a harness has no mechanism of its own,
are `/charly-internals:harness`. This skill only says which Codex mechanism fills each role.

| Role | In Codex |
|---|---|
| The rulebook | `AGENTS.md` as project instructions; the session-start hook adds `SOUL.md` and `.codex/instructions.md` |
| A skill `/charly-<family>:<skill>` | read `marketplace/<family>/skills/<skill>/SKILL.md` |
| Question for the keeper, with choices | none — post an `ASK --to keeper` on the issue, with the choices and your recommendation |
| Plan | none — HOP's `PLAN` on the issue |
| Managed background command | a background shell command; its completion wakes the session |
| Session id for the footer | `CODEX_SESSION_ID`, else `CODEX_THREAD_ID` |
| Header, footer and trailer writer | `node scripts/gh/cli.ts comment` / `build` / `header` |
| Commit trailers | the `commit-msg` git hook (`./charly/bin/charly task hooks`) |
| Session-start control | none — run `node scripts/gh/cli.ts session start --agent <slug>` as the session's first command |
| Stop control | none — run `node scripts/gh/cli.ts session stop --agent <slug>` before ending a turn; exit 2 names what is still owed |
| Session-end control | none — remove the scratch the session made before it ends |
| Commit and push gates | `PreToolUse` hooks → `.claude/hooks/pre-commit-gate.sh`, `pre-push-gate.sh` |
| A worker with fresh context | a fresh agent thread with a role file (`.codex/agents/`) |
| A scripted fan-out | none |
| Seeing and stopping a worker | none |

Every harness may also read `marketplace/<family>/skills/<skill>/SKILL.md` directly, the common
fallback for loading a skill.
