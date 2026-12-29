# `.dsh/` — the DSH harness config at the umbrella root

The rulebook's U5 (`AGENTS.md`): every harness's configuration lives at this repo's root and
nowhere else, and authored content is not harness config. This directory is DSH's
repo-local arm, alongside `.claude/`, `.opencode/`, `.codex/`, `.pi/` and
`opencode.json`.

| Path | What it is |
|---|---|
| `skills/` | **The C0 skill-corpus binding — DERIVED, never hand-made.** DSH's `dsh-skill-filesystem` scans `<projectRoot>/.dsh/skills` at rank 100 and discovers only depth-1 `<name>/SKILL.md` bundles. The `opencharly/marketplace` corpus is three levels deep (`marketplace/<family>/skills/<name>/SKILL.md`), so each corpus skill is bound as a flat symlink `<name> -> ../../marketplace/<family>/skills/<name>`. `scripts/sync-skill-bindings.mjs` writes that farm from the corpus; `charly task ff` runs it as part of the pin advance, and `check-harness-config` asserts the artifact IS that derivation. The farm follows the `marketplace` gitlink — no generated copy and no second pin — and adding a family costs nobody a hand-made entry. |
| `README.md` | This signpost. |

## Goal budget — the round cap is a per-goal decision (RCA, 2026-10-08)

A goal's round budget is the `maxGoalRounds` passed at creation. **Measured from the harness
source:** `dsh-goal`'s `Config.defaultMaxGoalRounds` is **256**, and `dsh-goal-round-driver`
blocks **hard** the moment `roundsStarted >= maxGoalRounds` — `{code: "round-limit"}`, phase
`blocked`, goal **disarmed** — with **no warning phase before the cap**. There is no project
patch file (below), so the only bindable knobs are the per-goal parameter and the host
profile's `defaultMaxGoalRounds`.

**RCA (measured on this repo's own campaign).** A 76-issue, multi-cluster campaign was created
with `max_goal_rounds: 40` — 6.4× *below* the harness default — for an objective needing
roughly 150–250 owner turns. It reached `round-limit` and disarmed mid-flight with the project's keeper
never asked: **the cap was mis-sized by the agent, and no rule required asking before it ran
out.** The work itself was unharmed (its threads carried it), and the root fix is
guidance rather than configuration — the mechanism already had a sane default.

**The rule (`/charly-internals:session`, the goal budget):** size the cap to the objective's projected owner-turns
and never below the default without a stated reason. A budget is never a reason to stop: running
low is a signal to re-plan or simplify, and the work loop ends only when the work is fully
solved and upstreamed or on a truly new question for the keeper.
Sizing a campaign: one owner turn per PR per verdict round, plus one bed per runtime change.

## Skill addressing

A skill is `/charly-<family>:<skill>` in the rulebook; in DSH it is the catalog entry the
farm exposes as `<skill>`, and its body is `marketplace/<family>/skills/<skill>/SKILL.md`.
A harness that cannot resolve the `/charly-…` form reads that path directly — so the path is
the fallback, never a second copy.

The binding is guarded by DERIVATION rather than by coverage arithmetic.
`scripts/check-harness-config.mjs` (HC-DSH) asserts the farm IS what
`scripts/sync-skill-bindings.mjs --check --only farm` derives — one derivation, so a family
added upstream and never bound fails at `task verify` time instead of loading silently as
zero skills. The collision rule is the farm's alone: a flat, name-keyed farm cannot hold two
same-named skills, so the generator hard-fails on one rather than shadowing either. HC-WATCH
asserts that no harness keeps a static watch item list: the watch set is HOP's, derived from
GitHub at every arm (`node scripts/gh/cli.ts watch --owned`).

## What the `opencharly/dsh-opencharly` plugin provides

DSH has no repository-level extension point for these, so they come from a plugin installed in
the host's DSH profile (`~/.dsh/profiles/<profile>/package.json`), and its README says how each
works. A profile without it runs without them.

| Provided | What it does | Proven in a live session |
|---|---|---|
| **The git gates** | Runs this repo's commit and push gates on every `bash` call, and refuses a command with the gate's own text. A gate that crashes holds the command. | yes |
| **The session controls** | Runs `session-start.sh` when a session starts and `stop-gate.sh` when a turn ends. A blocked stop holds once. | yes |
| **The SOUL** | Puts `SOUL.md` into the system prompt, byte for byte. | yes |
| **The goal re-arm** | Re-arms an active goal when you speak, because DSH disarms a goal in every new agent. | yes |

The plugin runs the gates through DSH's `dsh-hooks-claude-code` bridge with its own hook file. Do
not mount that bridge a second time on `.claude/settings.json`: its `Bash` matcher matches no DSH
tool.

## Waiting

The session arms its own watcher, as a DSH background job: DSH opens a new turn in an idle
session when a job it started ends. When to arm it, with which command, and what to do at each
wake is `/charly-internals:coordination`. To wait for one check bed, run
`scripts/check-bed-watch.sh <bed>` as a background job the same way.

In `dsh headless` nothing wakes: the process exits after one answer, and its jobs end with it.
