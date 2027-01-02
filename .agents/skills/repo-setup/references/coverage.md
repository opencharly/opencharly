# What holds each rule

The umbrella `AGENTS.md` states the rules, and its section *What the validator checks* says what each
id of the validator holds. This page says what holds each rule section, the validator among it. A
section that is added, renamed or removed changes its row here in the same pull request.

Every rule section of `AGENTS.md` is held somewhere. It is held by a validator check (what a
diff, a body and a thread can show), by a mechanical control (a gate, a hook, a tool that
refuses), or, where neither can observe it, by the keeper watching the session. A mechanical
control holds code, configuration and the design; prose is held by a reader (GUIDANCE.md,
*Who judges a page*). The Validator column names the gate check that holds the rule, which for a
mandate can differ from the rule ids its parenthesis in AGENTS.md says it enforces.

| Rule | Validator | Mechanical control |
|---|---|---|
| The work loop | — | the stop and session-start controls (`node scripts/gh/cli.ts session`) |
| C0. Skills first | — | the keeper; work that breaks a skill rule is a finding under the rule that skill serves |
| The ground-truth rules C1–C12 | C1–C12 | `charly task verify`; the commit and push hooks (C12); `scripts/check-code-rules.mjs` in the commit hook (C5); `pr-check`'s sign-off decision over the guarded surfaces (C12) |
| HOP | L3 | `node scripts/gh/cli.ts comment` (it refuses a message HOP would ignore); `scripts/check-hop.mjs`; the stop control (`node scripts/gh/cli.ts due --check`) for the watch |
| Commit, push, land | L1, L2, C1, C11, C12 | the commit and push hooks; the org ruleset; `node scripts/gh/cli.ts pr-check`, run by the push hooks, by `cli.ts pr create` and `pr edit`, and by the gate; the push gate (`due`: an unanswered `ASK`, `BLOCK` or `RELINQUISH` holds the push); `charly task toolchain`, `charly task pins-touched` and the design gates for the change chain; `due --check` for close-out; for a gate repair, the keeper sign-off, the `CHARLY_VERSION` or `RULES_COMMIT` override and `workflow-checks` |
| AI attribution (Fedora policy compliant) | L1, L3 | the `commit-msg` hook (`node scripts/gh/cli.ts header --apply`), which also judges the author's address; `pr-check` and the push hook, for the commits that GitHub does not have yet; `node scripts/gh/cli.ts header` |
| What the validator checks | — | `node scripts/gh/cli.ts pr-check` refuses a change that leaves the validator without a rule it is given; the tests of `scripts/gh/lib/rules.ts` |
| Charly CLI discipline | C5, C7 | — |
| Forward-only toolchains and dependencies | C5, C6, C11 | `charly task toolchain` in `charly task verify`; `--touched` in the commit hook |
| Agent Driven Evaluation (ADE) | C8 | `charly box validate` |
| Secure the environment, not the toolset | C5, C11 | — |
| Disposable-Only Autonomy | C11, C12 | — |
| Deployments | C3, C8 | — |
| Delegation | C1, C8 | — |
| Mass changes across repos | C1, C8, C11, C12 | — |
| Repo classes and naming | C4, C6 | — |
| Issue labels and hives | L1 | `node scripts/gh/cli.ts issue`; the label audit of `opencharly/.github`; `node scripts/gh/cli.ts worklist --label hive:<h>` |
| Memory hygiene | — | the keeper |
| U1 Never edit inside a submodule | C12 | `charly task verify` (a modified submodule fails) |
| U2 Edit in a session worktree | C10, C12 | `charly task worktree` |
| U3 Pins follow their branch | C11, C12 | `charly task verify` (a moved pin behind fails) |
| U4 Read the subrepo's rulebook first | — | the keeper; the validator is given that repository's `AGENTS.md` |
| U5 Harness config and skills live where they belong | C4 | `scripts/sync-skill-bindings.mjs --check`; `scripts/check-harness-config.mjs` |
