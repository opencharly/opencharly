---
name: harness-claude-code
description: |-
  The mechanisms a session running in Claude Code uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in Claude Code.
---

# harness-claude-code — the roles, in Claude Code

## When to load

When you run in Claude Code and the rulebook or a skill names a role: the question tool, a
managed background command, the session controls, a worker.

## Rules

The rules every harness shares, and the substitutes where a harness has no mechanism of its own,
are `/charly-internals:harness`. This skill only says which Claude Code mechanism fills each role.

| Role | In Claude Code |
|---|---|
| The rulebook | `AGENTS.md`, loaded as project instructions |
| A skill `/charly-<family>:<skill>` | the plugin skill of that name (`.claude/settings.json` `enabledPlugins` plus a project-scope install) |
| Question for the keeper, with choices | the harness's question tool |
| Plan | plan mode, as a draft |
| Managed background command | a background shell command; its completion wakes the session |
| Session id for the footer | `CLAUDE_CODE_SESSION_ID` |
| Header, footer and trailer writer | `node scripts/gh/cli.ts comment` / `build` / `header` |
| Commit trailers | the `commit-msg` git hook (`./charly/bin/charly task hooks`) |
| Session-start control | the `SessionStart` hook → `session start` |
| Stop control | the `Stop` hook → `session stop` |
| Session-end control | the `SessionEnd` hook → `session end` |
| Commit and push gates | `PreToolUse` hooks → `.claude/hooks/pre-commit-gate.sh`, `pre-push-gate.sh` |
| A worker with fresh context | a sub-agent from an agent definition, or a team teammate |
| A scripted fan-out | a workflow (`.claude/workflows/*.js`) |
| Seeing and stopping a worker | the task list; stop by task id |

Every harness may also read `marketplace/<family>/skills/<skill>/SKILL.md` directly, the common
fallback for loading a skill.

## Proving the corpus loads

Ask a fresh session which skills it has:

```sh
claude -p "List the skills available to you whose name contains ':'"
```

Claude Code loads a plugin only with BOTH halves: enablement in `.claude/settings.json` and
a project-scope install record (`claude plugin install <plugin>@<marketplace> --scope
project`). A merged corpus change reaches a session only after
`claude plugin update <plugin>@<marketplace> --scope project`.

## Delegating

Claude Code specifics that decide whether a delegation works:

- A worker's background children end when the worker returns; a job that outlives a turn
  belongs to the persistent session.
- A worker inherits every tool when its definition names none. A tool allow-list in an agent
  definition is the anti-pattern: the boundary is the disposable target and the gates, not a
  narrowed toolset.
- A permission denial ends a worker's turn, and its explanation does not reach the parent. A
  worker that will attempt a gated action writes its result to its durable channel — the PR
  or issue comment — first.
- An idle notice from a teammate is a turn boundary, not a stall.
- Agent teams are opt-in per session through the harness's own experimental switch; the
  committed configuration does not enable them.
