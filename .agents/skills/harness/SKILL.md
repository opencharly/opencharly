---
name: harness
description: |-
  Which mechanism each agent harness (Claude Code, Codex, DeepSeek Harness, OpenCode, pi) uses for a role the rulebook names — loading skills, asking the keeper, the plan, a managed background command, the watcher, the header and footer fields and the commit-msg hook, the stop and session-start controls, the commit and push gates — and how harness configuration is kept. Load when a rule names a role and you need its mechanism, when a skill or a gate does not load, when work moves between a cloud session and a local one, and before changing harness configuration or a hook.
---

# harness — one rulebook, several harnesses

## When to load

When `AGENTS.md` or a skill names a ROLE ("the question tool", "a managed background
command", "the commit-msg hook") and you need the mechanism on the harness you run in; when a skill, a
tool or a gate is missing; when work moves between a cloud session and a local one; and before you
touch any harness configuration or hook.

## Rules

1. **A missing mechanism never excuses the rule.** Where a harness lacks one, the substitute in
   `references/roles.md` carries it. A gap is a harness defect to fix or file, never
   permission to skip.
2. **The supported harnesses are Claude Code, Codex, OpenCode, pi and the DeepSeek Harness (`dsh`)**, and their
   configuration lives only at the umbrella root — `.claude/`, `.codex/`, `.dsh/`,
   `.opencode/`, `.pi/`, `opencode.json` — because a session's configuration resolves from its
   project root and sessions root at the umbrella. No pinned repo carries a copy.
3. **A harness file binds the rulebook to mechanics; it never restates a rule.** A rule lives
   in `AGENTS.md`, its HOW in a skill, and the harness file says which tool does it here.
4. **Skills come from the pinned corpus**, by `/charly-<family>:<skill>` or by reading
   `marketplace/<family>/skills/<skill>/SKILL.md`. Every binding from a harness to the corpus
   is derived (`node scripts/sync-skill-bindings.mjs`), never hand-kept.
5. **A skill that does not load is a silent capability loss.** Only a fresh session's own
   answer proves the corpus loads; a settings file or a plugin listing does not.
6. **Hooks enforce what a script decides**: hook bypass, force-push, a direct push to `main`,
   an untokenizable command, the session controls, an unanswered message before a push, the
   commit gate's code rules and lint, and the org gate's `pr-check` before a push; they
   refuse `gh pr create`, `edit` and `new`, whose place `cli.ts pr` takes. What a reader must judge — whether prose is true,
   whether a proof proves — is judged by a cold reader, by agents and by the validator, never by
   a hook's word pattern. A harness that kills a hook at its timeout may run the command anyway, so
   each gate ends at its own deadline, and a harness binding's gate timeout must be longer than it.
7. **A refusal by a hook, a permission layer or a classifier is a blocking finding.** Never
   reshape the command, wrap it in a script or retry it another way (a gate that could not
   READ the command — a parse failure — is different: write the command plainly) — and never let it shrink
   the plan or the fix. RCA it; when it withheld a permission, ask the keeper for that
   permission at once (the rulebook's question to the keeper on a refused action), and do
   everything that does not depend on the answer meanwhile.
8. **A worker's project root is its working directory.** Start it at the umbrella root and
   drive every repo by absolute path, or it loads none of the umbrella's configuration.
9. **A change to a hook, a gate or a permission rule is a change to security machinery**, a
   guarded surface of AGENTS.md C12: it needs a keeper sign-off naming the head before it lands
   (`ASK --to keeper --head <sha>`, `/charly-internals:coordination`), and until the
   keeper's `ANSWER approves` names that head it does not land.
10. **A gate's self-test never inherits the harness identity, the session's record or live
    GitHub state.** A harness exports its own session id (`CLAUDE_CODE_SESSION_ID`,
    `COORD_HARNESS` + `COORD_SESSION`, `DSH_SESSION_ID`) and usually `COORD_AGENT`/`COORD_MODEL`,
    and the tools and gates read them, so a suite that keeps the session's environment judges
    this session's slug and whatever GitHub holds for it right now. Each suite drops every
    identity variable before its identity-sensitive cases (the `COORD_*` loop at the top of
    `scripts/check-gh-tools.mjs`, with each child run's session ids blanked;
    `isolate_identity()` in `.claude/hooks/gate_test.py`; the `COORD_*` loop in
    `scripts/check-opencode-hop.mjs`), points the session record into the run's
    own temporary root (`GH_STATE_DIR`), and each case names the identity it means — none, or a
    KNOWN one the case sets itself, so the assertion is judged the same way where a harness
    exports a session and where none does. Without it, a test that asserts behaviour with no
    identity fails in every session that exports one, a push-gate case passes or fails with the
    session's own `ASK`s, and a binding that reads the ambient session for a call carrying none passes
    the suite in CI while it fails under every agent whose harness exports an id.

11. **A playbook or skill a harness keeps outside the repository is not the record.**
    **When:** you add to or change such a playbook. **Do:** compare each changed statement
    with the repository. A statement that holds for every session on that harness, or on
    every harness, goes into the skill that owns that moment, or into the harness's own
    reference page, in the same piece of work, through an issue, a plan and a pull request.
    Only what is specific to one box or one bot stays local. **Done when:** every generic
    statement of the change is in the owning skill or harness page of a pull request from
    that piece of work. A lesson kept only outside the repository is lost to the next
    session. Keep a record of the playbook files, and of the comparison, at the last check.
    After every change to the playbook, and on every scheduled run, look for a file that
    changed since that record without a recorded comparison, and compare it before the work
    is done.
    The record includes every mirrored copy of the playbook and of its tooling, including
    standalone copies outside the skill folder. When you, or a scheduled run, edit any copy,
    synchronize the other copies in the same edit and preserve the newer authoritative
    content. If copies differ or a copy is missing, the check fails and names every copy
    involved, and you record no comparison until the copies agree, because an edit to a
    copy outside the record would otherwise skip the comparison.

## The procedure

1. **Find the role** in `references/roles.md` and use the mechanism in your harness's column.
2. **Prove the corpus loads**, after any change to a marketplace, a plugin's enablement or a
   harness file — and before concluding that a dispatcher row is wrong. Ask a FRESH session
   which skills it has; in Claude Code:

   ```sh
   claude -p "List the skills available to you whose name contains ':'"
   ```

   Claude Code loads a plugin only with BOTH halves: enablement in `.claude/settings.json` and
   a project-scope install record (`claude plugin install <plugin>@<marketplace> --scope
   project`). A merged corpus change reaches a session only after
   `claude plugin update <plugin>@<marketplace> --scope project`.
3. **Change configuration at the root**, then run the gates:

   ```sh
   node scripts/sync-skill-bindings.mjs      # re-derive every harness's corpus binding
   node scripts/check-harness-config.mjs     # every surface parses and stays wired
   python3 .claude/hooks/gate_test.py        # the gates still block what they exist for
   ```

4. **Add a mechanism once, bind it everywhere.** A tool every harness needs is written
   harness-neutral under `scripts/` (the GitHub toolset is `scripts/gh/`), and each harness
   gets a thin binding to it — never a second implementation.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| `Unknown skill` for a `/charly-…` name | The corpus is not registered in this session (usual for a worker) | Read `marketplace/<family>/skills/<skill>/SKILL.md` by path, and name that path in a worker's brief |
| A dispatcher row names a skill no session lists | The harness holds an older corpus than the tree pins | Step 2; move the plugin or package pin, then re-derive |
| A tool call is refused | A permission layer, a classifier or a safety check withheld the action | Rule 7: no retry in another shape; ask the keeper for the permission now, with the question tool, and post the same on the claimed issue |
| You are about to drop a step, or choose a smaller fix, because a gate refused | A refusal is not a way out | Restore the step; ask for the permission; the plan and the best fix stand |
| A worker is denied what the main session may do | It was rooted in a pinned repo, which carries no configuration | Start it at the umbrella root; use `git -C <absolute-path>` |
| A gate reports it cannot parse a command, or cannot tell the directory of a commit | A quote or a heredoc never ends, or only the shell knows the path | Run the git command on its own, with its path written out and its message in a file (`git -C <worktree> commit -F <file>`) |
| A hook's own `git` command answers for the wrong repository | git exports `GIT_DIR`, `GIT_INDEX_FILE` and `GIT_WORK_TREE` of the repository it writes to into every hook it runs, and a child `git` inherits them | Clear git's repository-location variables before a hook's tooling runs `git` about another repository (`stateDir` in `scripts/gh/lib/sessions.ts`) |
| The stop control refuses | Something owned is unwatched, unanswered, or still owes a close | Act on what it prints (`/charly-internals:session`) |
| The question tool reports no interface | A headless session | Post the question as an `ASK --to keeper` on the issue; the watcher wakes you on the answer |
| Someone asks to write a rule into a harness file because a harness seems to lack its hook | A harness file binds mechanics; it restates no rule | Say which hook already enforces the rule (rule 6 lists force-push and a direct push to `main`), check its wiring in `references/roles.md`, run `node scripts/check-harness-config.mjs` and `python3 .claude/hooks/gate_test.py`, and fix or file a real gap |
| `check-harness-config` fails after a pin wave | A new corpus family is not bound | `node scripts/sync-skill-bindings.mjs`, in the same commit |

## References

- `references/switching-sessions.md` — when work moves between a cloud session and a local one, in either direction.
- `references/roles.md` — step 1: every role and its mechanism per harness.
- `references/cloud-session.md` — before any work in a Claude Code cloud session, or when setting up its environment.
- `references/grok-bot.md` — before any work on a Grok Bot box, or when setting up its environment.
