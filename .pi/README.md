# Pi project config (`.pi/`)

Project-local configuration for [pi](https://pi.dev) sessions at the umbrella root
(`opencharly/opencharly`). pi loads `AGENTS.md` as context and the OpenCharly skill corpus
as a pi PACKAGE (`git:github.com/opencharly/marketplace` in `settings.json`), installed at
startup after project trust. The pi↔rulebook binding is `APPEND_SYSTEM.md`.

**Scope.** This is the minimum a pi session needs to FOLLOW the rulebook — the git gates,
the skill corpus, and the GitHub PR / comment watcher surface. It is deliberately not a
general tool catalogue. Every package in `settings.json` was verified to load with **zero**
startup warnings (`pi --approve`).

| Path | Purpose |
|---|---|
| `settings.json` | The marketplace skill corpus as a pi package (pinned to the corpus tag this tree's `marketplace` submodule records), plus the five project extensions. |
| `extensions/charly-gates.ts` | The git gates (`pre-commit`/`pre-push`), SOUL + condensed-rule injection, and the `charly_load_skills` / worktree tools. |
| `extensions/github-pr-status.ts` | `gh_pr_status` — a one-shot read of each PR's state and verdict, through the shared engine. |
| `extensions/watch.ts` | The wake binding: arms the ONE watcher (`node scripts/gh/cli.ts watch` from `.pi/watch.items`, `scripts/check-bed-watch.sh` for C11 beds) and delivers every event as a user turn. |
| `watch.items` | The pi GitHub watch list — comment-only, so the watcher is INERT until armed. |
| `extensions/question.ts` | The `question` tool — asks the project's keeper and BLOCKS for the answer (builtin `ctx.ui.select`/`input`; a headless session gets a clear no-UI result). |
| `extensions/subagent.ts` | The worker contract: registers `--charly-subagent`/`--charly-agent` and appends `SUBAGENT.md` to every print/json run (or a flagged session). |
| `SUBAGENT.md` | The headless worker contract (scope, profiles, evidence, no unrequested actions). |
| `APPEND_SYSTEM.md` | The pi↔rulebook binding (skill addressing, gates, watcher discipline, coordination, plan discipline). |
| `ledger/` | The config catch-up ledger — **the DIRECTORY is tracked** (via `.gitkeep`) and its **CONTENT is git-ignored**, so a fresh clone has the home but no stale ledger. Same class as the root `plan/` dir. The keeper's directive of 2026-10-07, reversing the earlier tracked-content rule. |

## Workers (`pi -p`)

Any harness with a shell starts a charly pi worker through ONE command:

```sh
node scripts/pi-worker.mjs --slug <child-slug> --parent <parent-slug> \
  [--agent <role>] [--worktree <abs>] [--model <id>] [--thinking <level>] \
  [--standalone] [--brief <file|->] -- "<task>"
```

The wrapper runs at the umbrella root, passes `--approve` (without it pi skips `.pi`, the gates and
the skill corpus in print mode), names the child's own `COORD_*` identity, and never inherits the
parent's `CLAUDE_CODE_SESSION_ID`/`DSH_SESSION_ID`. It prints only the final assistant text; the
JSONL stream, the task and the report stay in `/var/tmp/charly-pi/<slug>/<session-id>/`.

- **Worker (default):** `question`, `watch_arm`, `charly_worktree_create` and
  `charly_worktree_remove` are excluded. The child edits and commits locally; the parent lands.
- **`--standalone`:** the full toolset; the contract runs `session start`/`stop`.
- **`--agent <role>`:** appends `.agents/agents/<role>.md` (frontmatter stripped).
- **Headless guard:** a print/json run cannot be woken, so `watch.ts` does not auto-arm and
  `watch_arm` refuses. A wait is reported as a blocker.
- **Footer:** the one writer is `node scripts/gh/cli.ts footer --confidence "<tier>"`; the pi
  branch in `scripts/gh/lib/coord.ts` reads `PI_SESSION_ID`/`PI_MODEL`, and the wrapper also sets
  `COORD_*`.

## Session worktrees — cheap by construction

A session worktree exists so that several sessions can work from the same umbrella at once. It
carries the MUTABLE half of a session — working tree, index, branch, and its own
`charly/bin/charly` — so no session can disturb another's checkout. It must never carry a
private COPY of the immutable half. MEASURED on this clone (2026-10-06, umbrella tree `9501fb0`):

| Step | Cost |
|---|---|
| `git worktree add`, nothing materialized | **0.019 s · 3.8 MB** — the superproject's objects are shared (`commondir: ../..`), metadata is 5 files |
| `git submodule update --init --recursive` (the former default) | **~0.86 s per module → ~6 min · 376 MB** of worktree-PRIVATE module objects, plus ~230 MB of checkouts |
| `submodule update --init --reference .git/modules/<path> <path>` (the default now) | **0.5–0.8 s per module · 1 MB**, borrowed through an `alternates` file |
| the NESTED level of a materialized module (`charly`'s six `box/*` twins) | **9.0 MB** — 5.2 MB of working trees plus 3.8 MB of blobless object stores, MEASURED in a real .pi worktree (2026-10-26); the post-condition the umbrella's own gate asserts (opencharly/opencharly#710); the whole graph is still never cloned |
| the per-worktree binary (`charly/scripts/bootstrap-charly.sh`) | ~1m20s · **54 MB** (size MEASURED 2026-10-26 in a real .pi worktree; the table's other rows are measured on 2026-10-06, when the `charly` pin was `c5ea6c91` — the pin has since advanced to `f1f85d19` and the binary tracks the pin, so its size moves with it) — required and never shared (C10, plus concurrent sessions) |

So `charly_worktree_create` materializes **only `charly` and `marketplace`** — the modules the
harness's own tools and gates read — and any other module is named explicitly through the tool's
`modules` argument, which **adds** to that set. `charly` can never be dropped from it: the build
step runs `charly/scripts/bootstrap-charly.sh`. A materialized module also carries its **own
nested level** — `charly`'s six `box/*` twins — materialized by the umbrella's own initializer
(`scripts/init-submodules.sh`, re-rooted at the module), because the umbrella's gate now ASSERTS
that post-condition (opencharly/opencharly#710). The currency report cannot SEE the absence: a
twin's currency is judged from the twin's REMOTE alone and the report never asks whether the
checkout EXISTS, so while that remote has not moved the twin reads `cur` and the report exits 0
— MEASURED in the reproduced defect state: `0 of 411 pin(s) NOT current [411 cur]`
(2026-10-26) —
the same verdict the healthy tree prints. The checkout is needed only to CLASSIFY a twin whose remote HAS
moved, and only then does the report print
`differs (no checkout of box/cachyos to judge ancestry)` — the twin's class left UNDETERMINED,
because without the checkout the report cannot say whether the difference is `behind`, `unmerged`
or `not-on-the-served-line`; the state itself names the reason it cannot, and at the VERDICT
level the twin counts as not-current, exactly as a real divergence does. The gate asserts the
post-condition itself, precisely because the report cannot. An
UNINITIALIZED module at the umbrella level stays a NOTICE — its pin is still audited from the
index — and every commit-time gate here passes with the rest of the graph left unmaterialized:
`hooks/pre-commit`, `charly task pin-check`, `charly task self-test`, and every
`scripts/check-*.mjs` gate.

Materialize one later (no need to recreate the worktree):

```bash
git -C <umbrella>/.worktrees/<slug> submodule update --init \
  --reference <umbrella>/.git/modules/<path> -- <path>
```

Reap on landing: `charly_worktree_remove <slug>`; `charly task prune --param SLUG=<slug>` reaps
the worktrees and branches whose PR already merged, scoped to that slug (dry run by default).
A whole-clone dry run measured 13 worktrees + 2 branches on 2026-10-06; a scoped run reports
only the slug's own work.

Two measured NEGATIVES, recorded so they are not re-proposed:

- `submodule.alternateLocation=superproject` does **not** engage for a linked worktree — 0
  `alternates` files created, 16 MB vs 23 MB (noise). Only an explicit `--reference` works.
- `--depth 1` **does** resolve the recorded gitlink (exit 0, `shallow` present, 4 MB vs 7 MB), but
  a shallow submodule cannot serve the history-reading a cutover may need, for a ~3 MB saving on
  a small repo. Not used.

## Watching GitHub (and C11 beds)

The harness-independent watcher tooling is the ONE watcher every harness uses,
`node scripts/gh/cli.ts watch` (opencharly/opencharly#1140), plus the bed runner
`scripts/check-bed-watch.sh`. `extensions/watch.ts` is pi's thin
wake binding: it spawns those scripts and turns each event line into a user turn
(`pi.sendUserMessage`), because pi has no background-completion notification. GitHub scopes
are armed from `.pi/watch.items`; an C11 bed is armed with the `watch_arm` tool. See
`APPEND_SYSTEM.md`.

## The package pin tracks the corpus pin

The marketplace is a pi PACKAGE, and a package is a CACHE: pi checks the git ref out under
`.pi/git/github.com/opencharly/` and lists whatever that ref carries, so a corpus landing stays
invisible to pi until the pin in `settings.json` moves (`/charly-internals:marketplace`,
"Per-harness vendoring — the corpus is a CACHE, not a live source"). The pin must therefore be the
nearest tag of the corpus THIS TREE pins — `git -C marketplace describe --tags --abbrev=0 HEAD` —
and `scripts/check-harness-config.mjs` fails when it is not. MEASURED before that check existed:
the pin sat at `v2026.278.1917` while the submodule had advanced to `v2026.329.1509`, so pi's own
`/skill:` listing was the 278 corpus while the rest of the tree read the 329 one, and two
dispatcher-routed skills were absent from THAT listing — `design` and `generate-podcast`.
`design` was still listed from this repo's own `.agents/skills/`, so only `generate-podcast` was
unlisted everywhere: reachable through `charly_load_skills`, which reads
`marketplace/<family>/skills/<skill>/SKILL.md` directly, but unaddressable as a pi skill.
The two paths must read the SAME corpus, which is what the pin check holds.

## Trust

pi asks before loading project-local extensions and `.pi` resources. Trust once with `/trust`
(interactive) or `--approve`/`-a` (non-interactive).
