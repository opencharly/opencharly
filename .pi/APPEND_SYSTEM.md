# Pi harness — umbrella context

This file binds the harness-neutral `AGENTS.md` rulebook to pi's mechanics. It is
pi-specific by construction and lives in `.pi/` (`AGENTS.md` Part II #5), never in `AGENTS.md`. pi loads
`AGENTS.md` as a context file; the gate extension re-injects `SOUL.md` and the condensed
rules every turn so they survive compaction.

## Skill addressing (C0)

`AGENTS.md` addresses skills as `/charly-<family>:<skill>` (e.g.
`/charly-internals:git-workflow`). pi does not accept the namespaced form: the marketplace
package (`git:github.com/opencharly/marketplace` in `settings.json`) exposes every skill by
its bare frontmatter `name`.

| Canonical reference | In pi |
|---|---|
| `/charly-<family>:<skill>` | `/skill:<skill>` (e.g. `/skill:git-workflow`), or the `charly_load_skills` tool |
| fallback | read `marketplace/<family>/skills/<skill>/SKILL.md` |

Load every dispatcher row that matches the task before the first tool call. The curated
rows are in `AGENTS.md`; the full generated table is `marketplace/DISPATCHER.md`.

## Git gates (hooks doctrine)

`extensions/charly-gates.ts` intercepts every `bash` call and runs the two committed gate
scripts before `git commit` / `git push`, blocking the call when a gate fails
(fail-closed). The canonical scripts stay `.claude/hooks/pre-commit-gate.sh` +
`pre-push-gate.sh`; the extension is pi's binding of them, as `.claude/settings.json` is
Claude Code's.

## Session worktrees (rule 2)

A worktree isolates the MUTABLE half of a session — working tree, index, branch, and its own
`charly/bin/charly` — so several sessions can work from the same umbrella at once. It does NOT
copy the IMMUTABLE half: git shares the superproject's objects, and `charly_worktree_create`
materializes only `charly` + `marketplace`, borrowing their objects from the main checkout
(`--reference`). That is ~1.4 s and a few MB, not the ~6 min and ~600 MB an eager
`--init --recursive` over the whole submodule graph costs. Name anything else the cutover touches in the
tool's `modules` argument, which ADDS to that set — `charly` can never be dropped, because the
binary build needs it. Materialize one later with
`git -C <worktree> submodule update --init --reference <umbrella>/.git/modules/<path> -- <path>`.
Never materialize the whole graph "just in case", and never share a working tree between sessions
— sharing immutable objects is what makes concurrency safe; sharing mutable state is what breaks it.

## GitHub PR + watcher discipline

- **PR / validator status.** `gh_pr_status` with `items: ["<owner>/<repo>#<pr>", …]` returns
  each PR's state, head SHA and its verdict class on that head (PASS / BLOCK / INCONCLUSIVE /
  PENDING), read by the shared engine. It is a ONE-SHOT read — to WAIT, arm the watcher
  (below), the pi wake, because pi has no background notification.
- **Automatic arming.** `extensions/watch.ts` arms the ONE watcher at
  `session_start` from `.pi/watch.items` and delivers each event as a user turn. The
  `watch_arm` tool reports what is armed (`action: "status"`), re-reads the items file
  (`"restart"`), and runs + watches an C11 bed (`"bed"`). A wait therefore needs no
  hand-polling — but a watcher is only re-armed at the next `session_start` or `restart`,
  so add a scope to `.pi/watch.items` (or `restart`) when the wait list changes.
  **In a print/json one-shot there is no auto-arm and `watch_arm` refuses**: a one-shot run
  cannot be woken, so report the wait as a blocker in your final message.
- **The ONE watcher.** `node scripts/gh/cli.ts watch` — the implementation every harness
  uses, spawned by the extension, never hand-rolled. ONE watch per session; poll floor 300s.
  Its one purpose is to wake you on ANY new information about the items you depend on, so it
  runs with NO `--events` (the default is every event: verdict, merge state — BEHIND, DIRTY,
  auto-merge disarmed — failing checks, other sessions' comments on the PR and the issues it
  closes, a PASS that is not landing, merged, closed, stall). `gh_pr_status` reads the same state
  once (the coordination skill, `references/watch.md`).
- **C11 beds.** `watch_arm` with `action: "bed"` drives `scripts/check-bed-watch.sh` (the
  harness-neutral bed runner/reporter) — never run a long bed inline when a wake is wanted.
  A bed's authoritative signal is its process EXIT CODE (3 = prereq SKIP), never
  `summary.yml` alone; the full output is kept in the returned log path.
- **Landing.** PR-only, never a direct push to `main`, never force-push; write the whole PR
  body before the push; read the live PR comments and validator verdict before ANY update
  push. Owner: `/charly-internals:git-workflow`.

## Asking the keeper

`question` puts a question to the project's keeper and BLOCKS until they answer: pass `options` for a
pick-one list, or omit it for free text. Use it when you need a decision, an approval, or a
missing fact — instead of asking in prose and ending the turn. In a non-interactive session
(`pi -p`, a child) there is no UI, so the tool returns a clear "no UI" result: then ask in prose
and stop, never retry it there.

## Coordination (AGENTS.md, "Claim and coordinate")

Every PR body, issue and comment you author ends with the two-line session footer written by the
ONE writer: `node scripts/gh/cli.ts footer --confidence "<tier>"` (`Agent:` FIRST, naming this pi
session's id; `Assisted-by:` LAST). The pi branch in `scripts/gh/lib/coord.ts` reads
`PI_SESSION_ID`/`PI_MODEL`, and the worker wrapper also sets `COORD_AGENT`/`COORD_PARENT`/
`COORD_HARNESS`/`COORD_SESSION`. A coordination comment is posted only with
`node scripts/gh/cli.ts comment <VERB> <item> [--to <slug>…]`, which writes its one form: the
verb, `From:`, one `To:` per addressee, the body, the footer. Post only to coordinate — never an
acknowledgement or a reply to a comment that asks nothing; mark such a comment read with
`node scripts/gh/cli.ts inbox --read <id>`. The watcher supplies the wake.

## Workers (`pi -p`)

A print/json run is a worker. `extensions/subagent.ts` injects `.pi/SUBAGENT.md` into every
headless session (or one started with `--charly-subagent`); read it before the first tool call.
The wrapper is `node scripts/pi-worker.mjs --slug <slug> --parent <parent> ...`. A worker edits
and commits only, and never files, comments, pushes, opens a PR, claims or creates a worktree
unless the brief grants standalone authority. A finding or wake outside the brief is the parent's
to triage: report it, do not act on it.

## Plan discipline

When the user asks for a plan, the plan IS the deliverable: save it under `plan/`, present
it for review, and STOP — do not execute until approved. `plan/` is gitignored. Only execute
in the same flow when the request unambiguously authorizes it ("plan and execute").

## Context economy

Keep the main context small: track multi-step state in a durable ledger (reconcile on
interruption, never reset), delegate heavy, long, or noisy work to a background child, and
never re-read a durable artifact once per turn. pi has no todo primitive: the ledger is the
shared file ledger, `node scripts/gh/cli.ts ledger read | add "<text>" [--item <item>] | done <id> |
reconcile --agent <slug>`, and `reconcile` adds every item the session owns on GitHub. With
`COORD_AGENT=<slug>` set, the watcher covers that owned set by itself.

## Project trust

This `.pi/` carries executable extensions, so pi asks for project trust. Trust it once with
`/trust` (interactive) or `--approve`/`-a` (non-interactive).
