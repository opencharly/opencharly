---
name: harness-dsh
description: |-
  The mechanisms a session running in the DeepSeek Harness (`dsh`) uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in the DeepSeek Harness (`dsh`).
---

# harness-dsh — the roles, in the DeepSeek Harness (`dsh`)

## When to load

When you run in the DeepSeek Harness (`dsh`) and the rulebook or a skill names a role: the question tool, a managed
background command, the session controls, a worker.

## Rules

1. **The rules every harness shares are `/charly-internals:harness`.** This skill names only the
   DeepSeek Harness mechanism for each role. Where it has none, the generic skill's substitute applies.

## The procedure

1. **Find the role** and use its mechanism:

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

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| A skill is missing from the catalog | The derived farm `.dsh/skills/` is older than the corpus | `node scripts/sync-skill-bindings.mjs`, then a fresh session |
| A role has no mechanism here | DeepSeek Harness supplies none for it | Use the substitute in `/charly-internals:harness` |

## References

This skill has no reference files.
