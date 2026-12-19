---
name: harness
description: |-
  The rules every agent harness shares, and the harness-neutral substitute where a harness has no mechanism for a role the rulebook names. Each supported harness's own mechanisms are its harness skill. Load before you touch harness configuration or a hook, and when a role has no mechanism in your harness.
---

# harness — one rulebook, several harnesses

## When to load

When `AGENTS.md` or a skill names a ROLE ("the question tool", "a managed background
command", "the commit-msg hook") and you need the mechanism on the harness you run in; when a skill, a
tool or a gate is missing; and before you touch any harness configuration or hook.

## Rules

1. **A missing mechanism never excuses the rule.** Where a harness lacks one, the substitute in
   substitutes below carry it. A gap is a harness defect to fix or file, never
   permission to skip.
2. **The supported harnesses are Claude Code, Codex, OpenCode, pi and the DeepSeek Harness (`dsh`)**, and their
   configuration lives only at the umbrella root — `.claude/`, `.codex/`, `.dsh/`,
   `.opencode/`, `.pi/`, `opencode.json` — because a session's configuration resolves from its
   project root and sessions root at the umbrella. No pinned repo carries a copy.
3. **A harness file binds the rulebook to mechanics; it never restates a rule.** A rule lives
   in `AGENTS.md`, its HOW in a skill, and the harness file says which tool does it here.
4. **Skills come from the pinned corpus**, by `/charly-<family>:<skill>` or by reading
   `marketplace/<family>/skills/<skill>/SKILL.md`, the family without its `charly-` prefix:
   `/charly-internals:spike` is `marketplace/internals/skills/spike/SKILL.md`. Every binding
   from a harness to the corpus is derived (`node scripts/sync-skill-bindings.mjs`), never hand-kept.
5. **A skill that does not load is a silent capability loss.** Only a fresh session's own
   answer proves the corpus loads; a settings file or a plugin listing does not.
6. **Hooks enforce what a script decides**: hook bypass, force-push, a direct push to `main`,
   an untokenizable command, the session controls, an unanswered message before a push, the
   commit gate's code rules and lint, and the org gate's `pr-check` before a push and on
   `gh pr create` / `gh pr edit --body-file`. What a reader must judge — whether prose is true,
   whether a proof proves — is judged by a cold reader, by agents and by the validator, never by
   a hook's word pattern.
7. **A refusal by a hook, a permission layer or a classifier is a blocking finding.** Never
   reshape the command, wrap it in a script or retry it another way (a gate that could not
   READ the command — a parse failure — is different: write the command plainly) — and never let it shrink
   the plan or the fix. RCA it; when it withheld a permission, ask the keeper for that
   permission at once (the rulebook's question to the keeper on a refused action), and do
   everything that does not depend on the answer meanwhile.
8. **A worker's project root is its working directory.** Start it at the umbrella root and
   drive every repo by absolute path, or it loads none of the umbrella's configuration.
9. **A change to a hook, a gate or a permission rule is a change to security machinery**, a
   guarded surface of AGENTS.md C12: it needs a keeper sign-off (`/charly-internals:coordination`).
10. **A gate's self-test never inherits the harness identity, the session's record or live
    GitHub state.** A harness exports its own session id (`CLAUDE_CODE_SESSION_ID`,
    `COORD_HARNESS` + `COORD_SESSION`, `DSH_SESSION_ID`) and usually `COORD_AGENT`/`COORD_MODEL`,
    and the tools and gates read them, so a suite that keeps the session's environment judges
    this session's slug and whatever GitHub holds for it right now. Each suite drops every
    identity variable before its identity-sensitive cases (`isolateIdentity()` in
    `scripts/check-gh-tools.mjs`, `isolate_identity()` in `.claude/hooks/gate_test.py`, the
    COORD_ loop in `scripts/check-opencode-hop.mjs`), points the session record into the run's
    own temporary root (`GH_STATE_DIR`), and each case names the identity it means — none, or a
    KNOWN one the case sets itself, so the assertion is judged the same way where a harness
    exports a session and where none does. Without it, a test that asserts behaviour with no
    identity fails in every session that exports one, a push-gate case passes or fails with the
    session's own `ASK`s, and a binding that reads the ambient session for a call carrying none passes
    the suite in CI while it fails under every agent whose harness exports an id.

## The procedure

1. **Find the role in your harness's skill** — `/charly-internals:harness-claude-code`,
   `harness-codex`, `harness-dsh`, `harness-opencode` or `harness-pi` — and use its mechanism.
   Where your harness has none, use the substitute below.
2. **Prove the corpus loads**, after any change to a marketplace, a plugin's enablement or a
   harness file — and before concluding that a dispatcher row is wrong. Ask a FRESH session
   which skills it has; your harness's skill says how.
3. **Change configuration at the root**, then run the gates:

   ```sh
   node scripts/sync-skill-bindings.mjs      # re-derive every harness's corpus binding
   node scripts/check-harness-config.mjs     # every surface parses and stays wired
   python3 .claude/hooks/gate_test.py        # the gates still block what they exist for
   ```

4. **Add a mechanism once, bind it everywhere.** A tool every harness needs is written
   harness-neutral under `scripts/` (the GitHub toolset is `scripts/gh/`), and each harness
   gets a thin binding to it — never a second implementation.

5. **Where your harness has no mechanism for a role,** use its substitute:

   - **Question for the keeper** → post the question as an `ASK --to keeper` on the issue, with the
     choices and the recommendation; the watcher wakes the session on the answer. This is also the
     durable copy on every harness.
   - **Plan** → the plan is never a harness feature. It is HOP's `PLAN` on the issue — the `RCA`
     and supporting `SPIKE` it relies on, the approach, the helpers' shares, the DESIGN
     requirements it conforms to. A harness with a plan mode drafts there and still posts it.
   - **Session-start control** → run `node scripts/gh/cli.ts session start --agent <slug>` as the
     first command of the session.
   - **Stop control** → run `node scripts/gh/cli.ts session stop --agent <slug>` before ending a
     turn; exit 2 names what is still owed.
   - **Session-end control** → before the session ends, remove the scratch it made. `session end`
     removes only the per-session scratch directory Claude Code creates
     (`<tmp>/claude-<uid>/<project>/<session id>/`). `<tmp>` is `CLAUDE_CODE_TMPDIR` when it is
     set and the system temp directory otherwise; on the shared host the host's keeper sets it in
     the session launcher to a directory on disk, a host setting no repository file carries.
   - **Scratch report** → at every stop, `session scratch` (the Stop hook `scratch-report.sh`)
     names this session's scratch directory when it holds more than 1 GiB, as a hook
     `systemMessage`. It only reports; the session itself moves its large files to disk or deletes them.


   Every harness has the clone-level git hooks as well (`./charly/bin/charly task hooks`): they
   run for every commit and push, whoever issues it.

   A session arms ONE watcher over every issue and pull request it posted on, with your harness's mechanism for it. A watcher is a MANAGED background command, never a detached one: started with the harness's own
   background mechanism, so its exit is delivered as a wake. A watcher detached from that mechanism
   keeps running and never tells anyone — it records the verdict it saw and the session goes on
   believing it is unwatched.

   **A work slug belongs to ONE session.** Two sessions sharing a slug is a defect in how the slug
   resolves, never a state to work in: it merges two sessions' owned sets, what is due to each and
   their claims into one. A watcher's lock is therefore keyed on the session as well as on the watch, so
   two sessions never take over each other's watcher by SIGTERM.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| `Unknown skill` for a `/charly-…` name | The corpus is not registered in this session (usual for a worker) | Read `marketplace/<family>/skills/<skill>/SKILL.md` by path |
| A dispatcher row names a skill no session lists | The harness holds an older corpus than the tree pins | Step 2; move the plugin or package pin, then re-derive |
| A tool call is refused | A permission layer, a classifier or a safety check withheld the action | Rule 7: no retry in another shape; ask the keeper for the permission now, with the question tool, and post the same on the claimed issue |
| You are about to drop a step, or choose a smaller fix, because a gate refused | A refusal is not a way out | Restore the step; ask for the permission; the plan and the best fix stand |
| A worker is denied what the main session may do | It was rooted in a pinned repo, which carries no configuration | Start it at the umbrella root; use `git -C <absolute-path>` |
| A gate reports it cannot parse a command | The command carries quoting the gate cannot tokenize, or a heredoc naming a git verb | Run the git command on its own, with its message in a file (`-F <file>`) |
| A hook's own `git` command answers for the wrong repository | git exports `GIT_DIR`, `GIT_INDEX_FILE` and `GIT_WORK_TREE` of the repository it writes to into every hook it runs, and a child `git` inherits them | Clear git's repository-location variables before a hook's tooling runs `git` about another repository (`stateDir` in `scripts/gh/lib/sessions.ts`) |
| The stop control refuses | Something owned is unwatched, unanswered, or owes its `DONE` | Act on what it prints (`/charly-internals:session`) |
| The question tool reports no interface | A headless session | Post the question as an `ASK --to keeper` on the issue; the watcher wakes you on the answer |
| `check-harness-config` fails after a pin wave | A new corpus family is not bound | `node scripts/sync-skill-bindings.mjs`, in the same commit |

## References

This skill has no reference files.
