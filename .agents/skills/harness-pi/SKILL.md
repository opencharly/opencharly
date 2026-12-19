---
name: harness-pi
description: |-
  The mechanisms a session running in pi uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in pi.
---

# harness-pi — the roles, in pi

## When to load

When you run in pi and the rulebook or a skill names a role: the question tool, a managed
background command, the session controls, a worker.

## Rules

1. **The rules every harness shares are `/charly-internals:harness`.** This skill names only the
   pi mechanism for each role. Where it has none, the generic skill's substitute applies.

## The procedure

1. **Find the role** and use its mechanism:

   | Role | In pi |
   |---|---|
   | The rulebook | `AGENTS.md` plus `.pi/APPEND_SYSTEM.md` |
   | A skill `/charly-<family>:<skill>` | the `charly_load_skills` tool, or the marketplace pi package |
   | Question for the keeper, with choices | the `question` tool |
   | Plan | none — HOP's `PLAN` on the issue |
   | Managed background command | `.pi/extensions/watch.ts` runs it and delivers its line as a user turn |
   | Session id for the footer | `PI_SESSION_ID` (exported to the bash tool; also the session manager) — and `COORD_HARNESS` + `COORD_SESSION` override it |
   | Header, footer and trailer writer | `node scripts/gh/cli.ts comment` / `build` / `header` (the pi branch reads `PI_SESSION_ID`/`PI_MODEL`) |
   | Commit trailers | the `commit-msg` git hook (`./charly/bin/charly task hooks`) |
   | Session-start control | none — run `node scripts/gh/cli.ts session start --agent <slug>` as the session's first command |
   | Stop control | none — run `node scripts/gh/cli.ts session stop --agent <slug>` before ending a turn; exit 2 names what is still owed |
   | Session-end control | none — remove the scratch the session made before it ends |
   | Commit and push gates | `.pi/extensions/charly-gates.ts` |

2. **Delegate:**

   For **pi**, the worker is `node scripts/pi-worker.mjs --slug <slug> --parent <parent>
   [--agent <role>] [--standalone] ...`. It starts a fresh `pi -p` at the umbrella root with
   `--approve`, `.pi/SUBAGENT.md`, the worker tool profile and JSON evidence; `--standalone` keeps the
   full toolset. The wrapper sanitises the inherited harness session id and gives the child its own
   `COORD_*` identity. A direct `pi -p` without the wrapper is still a worker by contract, but the
   wrapper is the only one that guarantees the trust, profile and identity.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| A worker carries the parent's identity or a narrowed toolset | It was started as a bare `pi -p` | Start it with `node scripts/pi-worker.mjs` |
| A role has no mechanism here | pi supplies none for it | Use the substitute in `/charly-internals:harness` |

## References

This skill has no reference files.
