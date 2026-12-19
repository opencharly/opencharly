---
name: harness-claude-code
description: |-
  The mechanisms a session running in Claude Code uses for the roles the rulebook names: loading skills, asking the keeper, the watcher, the session id and the HOP tools, the session controls, the gates and workers. Load it when you run in Claude Code.
---

# harness-claude-code — the roles, in Claude Code

## When to load

When you run in Claude Code and the rulebook or a skill names a role: the question tool, a managed
background command, the session controls, a worker.

## Rules

1. **The rules every harness shares are `/charly-internals:harness`.** This skill names only the
   Claude Code mechanism for each role. Where it has none, the generic skill's substitute applies.

## The procedure

1. **Find the role** and use its mechanism:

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

2. **Prove the corpus loads** after any change to a marketplace, a plugin's enablement or the
   settings — a fresh session's own answer is the proof:

   Ask a fresh session which skills it has:

   ```sh
   claude -p "List the skills available to you whose name contains ':'"
   ```

   Claude Code loads a plugin only with BOTH halves: enablement in `.claude/settings.json` and
   a project-scope install record (`claude plugin install <plugin>@<marketplace> --scope
   project`). A merged corpus change reaches a session only after
   `claude plugin update <plugin>@<marketplace> --scope project`.

3. **Delegate:**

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

4. **End a session clean.** `session end` (the `SessionEnd` hook) removes only the per-session
   scratch directory Claude Code creates (`<tmp>/claude-<uid>/<project>/<session id>/`). `<tmp>`
   is `CLAUDE_CODE_TMPDIR` when it is set and the system temp directory otherwise; on the shared
   host the host's keeper sets it in the session launcher to a directory on disk, a host setting
   no repository file carries. At every stop, `session scratch` (the Stop hook
   `scratch-report.sh`) names this session's scratch directory when it holds more than 1 GiB, as a
   hook `systemMessage`. It only reports; the session itself moves its large files to disk or
   deletes them.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| A `/charly-…` skill is unknown | The plugin is enabled but not installed at project scope, or the corpus is older than the tree pins | Step 2: prove the corpus loads; install or update the plugin at project scope |
| A role has no mechanism here | Claude Code supplies none for it | Use the substitute in `/charly-internals:harness` |

## References

This skill has no reference files.
