---
name: harness-codex
description: |-
  The mechanisms a session running in Codex uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in Codex.
---

# harness-codex — the roles, in Codex

## When to load

When you run in Codex and the rulebook or a skill names a role: the question tool, a managed
background command, the session controls, a worker.

## Rules

1. **The rules every harness shares are `/charly-internals:harness`.** This skill names only the
   Codex mechanism for each role. Where it has none, the generic skill's substitute applies.

## The procedure

1. **Find the role** and use its mechanism:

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

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| A skill name does not resolve | Codex loads no plugin skills | Read `marketplace/<family>/skills/<skill>/SKILL.md` by path |
| A role has no mechanism here | Codex supplies none for it | Use the substitute in `/charly-internals:harness` |

## References

This skill has no reference files.
