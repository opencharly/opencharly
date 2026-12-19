---
name: harness-opencode
description: |-
  The mechanisms a session running in OpenCode uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in OpenCode.
---

# harness-opencode — the roles, in OpenCode

## When to load

When you run in OpenCode and the rulebook or a skill names a role: the question tool, a managed
background command, the session controls, a worker.

## Rules

1. **The rules every harness shares are `/charly-internals:harness`.** This skill names only the
   OpenCode mechanism for each role. Where it has none, the generic skill's substitute applies.

## The procedure

1. **Find the role** and use its mechanism:

   | Role | In OpenCode |
   |---|---|
   | The rulebook | `AGENTS.md` plus `.opencode/instructions.md` |
   | A skill `/charly-<family>:<skill>` | `skill({ name: "<skill>" })` — the bare name |
   | Question for the keeper, with choices | none — post an `ASK --to keeper` on the issue, with the choices and your recommendation |
   | Plan | none — HOP's `PLAN` on the issue |
   | Managed background command | the `hop_watch` tool, in process |
   | Session id for the footer | `OPENCODE_SESSION_ID`, present only when `OPENCODE` is set |
   | Header, footer and trailer writer | the `hop_message` / `hop_build` / `hop_header` tools |
   | Commit trailers | the `commit-msg` git hook (`./charly/bin/charly task hooks`) |
   | Session-start control | none — run `node scripts/gh/cli.ts session start --agent <slug>` as the session's first command |
   | Stop control | none — run `node scripts/gh/cli.ts session stop --agent <slug>` before ending a turn; exit 2 names what is still owed |
   | Session-end control | none — remove the scratch the session made before it ends |
   | Commit and push gates | `.opencode/plugins/umbrella-gates.ts` → `.claude/hooks/pre-commit-gate.sh`, `pre-push-gate.sh` |
   | A worker with fresh context | a child session (`.opencode/agent/`) |
   | A scripted fan-out | none |
   | Seeing and stopping a worker | the `agent_progress` and `agent_control` tools |

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| A wait does not wake the session | The watcher was started outside the `hop_watch` tool | Arm it with `hop_watch`, in process |
| A role has no mechanism here | OpenCode supplies none for it | Use the substitute in `/charly-internals:harness` |

## References

This skill has no reference files.
