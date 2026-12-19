---
name: harness-dsh
description: |-
  The mechanisms a session running in the DeepSeek Harness (`dsh`) uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in the DeepSeek Harness (`dsh`).
---

# harness-dsh — the roles, in the DeepSeek Harness (`dsh`)

## When to load

When you run in the DeepSeek Harness (`dsh`) and the rulebook or a skill names a role: the question tool, a
managed background command, the session controls, a worker.

## Rules

The rules every harness shares, and the substitutes where a harness has no mechanism of its own,
are `/charly-internals:harness`. This skill only says which the DeepSeek Harness (`dsh`) mechanism fills each role.

| Role | In the DeepSeek Harness (`dsh`) |
|---|---|
| The rulebook | `AGENTS.md` |
| A skill `/charly-<family>:<skill>` | the catalog entry `<skill>` from the derived farm `.dsh/skills/` |
| Question for the keeper, with choices | none — post an `ASK --to keeper` on the issue, with the choices and your recommendation |
| Plan | none — HOP's `PLAN` on the issue |
| Managed background command | a background shell command; its completion wakes the session |
| Session id for the footer | `DSH_SESSION_ID` |
| Header, footer and trailer writer | `node scripts/gh/cli.ts comment` / `build` / `header` |
| Commit trailers | the `commit-msg` git hook (`./charly/bin/charly task hooks`) |
| Session-start control | none — run `node scripts/gh/cli.ts session start --agent <slug>` as the session's first command |
| Stop control | none — run `node scripts/gh/cli.ts session stop --agent <slug>` before ending a turn; exit 2 names what is still owed |
| Session-end control | none — remove the scratch the session made before it ends |
| Commit and push gates | the org plugin's pre-execute listener → `.claude/hooks/pre-commit-gate.sh`, `pre-push-gate.sh` |

Every harness may also read `marketplace/<family>/skills/<skill>/SKILL.md` directly, the common
fallback for loading a skill.
