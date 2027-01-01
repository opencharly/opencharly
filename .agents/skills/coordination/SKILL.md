---
name: coordination
description: |-
  Working by HOP (HOP.md) on GitHub: posting any HOP message — RCA, SPIKE, PLAN, CLAIM, RELINQUISH, HELP, PASS, BLOCK, ASK, ANSWER — on an issue or a pull request, saying with a STATUS on a hive's discussion that you are free and what you can do, finding a hive's members, writing an ISSUE or PR description, taking an issue down its path, handing it over, claiming from a quiet owner with a takeover time, asking for the keeper's approval, signing what you write with the footer and the trailer block, and the ONE watcher with HOP's timers. Load before any message, before every wait, and at every wake.
---

# coordination — HOP on GitHub

## When to load

Before you post anything on an issue or a pull request, before every wait, at every wake, and
whenever `node scripts/gh/cli.ts due` lists something.

## Rules

1. **HOP.md is the protocol.** Its grammar, verbs, paths, rules, hand-over, quiet-owner claim,
   approvals and attribution decide; this skill is only how charly does them on GitHub. Where
   the two disagree, HOP.md on `main` wins and this skill is fixed.
2. **Every message goes through `cli.ts comment`, a `STATUS` through `cli.ts announce`; every description through `cli.ts build` or
   `issue`.** They write HOP.md section 2's form — the verb line, the header, the body, the
   footer — and `comment` refuses a message HOP would ignore — a `To:` or `Head:` the verb does
   not take; a `CLAIM` without a `PLAN`, over a live owner or a reservation; a
   `RELINQUISH` from a non-owner; a `PLAN` over an owner; a `SPIKE` without an `RCA`; a
   verdict from the pull request's author — and an `ANSWER` that leaves a finding of the `BLOCK`
   open, each with the rule that refuses it. A message is never edited or deleted: post
   a new one (HOP.md rule 1).
3. **Your slug is the session's, never the checkout's.** Pass `--agent <slug>` and
   `--model "<provider and full model name>"` once; they are recorded against the harness
   session id (a harness that exposes no author model passes the disclosure `AGENTS.md`'s *HOP*
   registers for it), and every command and the `commit-msg`
   hook resolve them from there. A
   `COORD_AGENT` pinned in a project settings file is every session's default, so the tools
   refuse it as an identity.
4. **Only `To:` addresses an agent** (HOP.md section 2). A slug in the body obliges no one.
5. **Answer what is addressed to you, and nothing else** (HOP.md rules 9 and 10). No
   acknowledgements and no progress reports: each one wakes every watcher on the thread.
6. **One watcher** (AGENTS.md, *HOP*: Watch; `references/watch.md`) — over a closed thread too
   while an answer is outstanding on it. At each wake, read the woken thread in full before any
   other step. A hand-rolled poll or a `sleep` is a C5 workaround.
7. **An approval is an `ANSWER approves`, `From: keeper`, naming the `Head:`, posted by an ACCOUNT
   in the keeper set** (`references/sign-off.md`). Its body decides nothing, and its `From:` alone
   proves nothing. An agent never answers `To:` itself as the keeper.

## The procedure

1. **Identify yourself, once.**

   ```sh
   node scripts/gh/cli.ts header --agent <slug> --model "<maker> <model>" --confidence "<tier>"
   ```

2. **Take an issue down its path** (HOP.md section 4). Each step is one message, posted when its
   predecessor is on the thread; any agent may take any step.

   ```sh
   node scripts/gh/cli.ts comment RCA   <owner>/<repo>#<n> --body-file rca.md     --confidence "<tier>"
   node scripts/gh/cli.ts comment SPIKE <owner>/<repo>#<n> supports --body-file spike.md --confidence "<tier>"
   node scripts/gh/cli.ts comment PLAN  <owner>/<repo>#<n> --body-file plan.md    --confidence "<tier>"
   node scripts/gh/cli.ts comment CLAIM <owner>/<repo>#<n> --body "Implementing the PLAN above." --confidence "<tier>"
   ```

   An `RCA` carries the steps, inputs, versions, and the observed and expected behaviour; a
   `SPIKE` says `supports` or `refutes` on its verb line, by HOP.md rule 2's three conditions;
   the `PLAN` names them by link and carries the C3 conformance map
   (`/charly-internals:design`), the helpers' shares, any dependency on another item, and the
   issue's labels as the remedy decides them (`/charly-internals:issues`, optional axes). When the
   change binds others, they are asked before it is settled (`references/deciding.md`). A valid
   `CLAIM` assigns you; then arm the watcher.
3. **Open the pull request** (HOP.md section 5) with a `PR` description in the pull request
   template, written by `cli.ts build PR --body-file <sections.md>`, which opens it with `## PR`
   and `From:` and ends it with your trailer block (`/charly-internals:git-workflow`, pr-body). The
   description is your standing request for a verdict: post nothing to ask for one.
4. **Answer each `BLOCK`** with one `ANSWER` disposing of every finding, and a new head when a finding
   needs a commit:

   ```sh
   node scripts/gh/cli.ts comment ANSWER <owner>/<repo>#<pr> --to pr-validator --head <sha> --body-file answer.md
   ```

   Each finding has a line that begins `N. Fixed at <commit>` or `N. Fixed in the description`, or
   `N. Refuted:` followed by the evidence (HOP.md rule 13). The `ANSWER` also names the missed control
   that the round's `RCA` found. An earlier `PASS` never answers a later `BLOCK`.
5. **Always ask for help when you need it.** Call for help on an issue you own or nobody owns, with a
   step you cannot take on this host, or that another session can do beside you (HOP.md rule 17);
   which work is split for that:
   `/charly-internals:cutover-policy`. Answer a call with the step itself, or with an `ASK` for a share.
   Link the original call in the discussion of the issue's area hive or, if none, one of its target hives,
   as HIVE.md, *Finding the other members*, explains.
   The flags write the call's block; `--needs` takes `requires:` labels, and `requires:none` when any host will do:

   ```sh
   node scripts/gh/cli.ts comment HELP <owner>/<repo>#<n> --wants SPIKE --needs requires:kvm --body "<what is wanted, and what counts as done>" --confidence "<tier>"
   node scripts/gh/cli.ts worklist --label hive:<h> --calls --capable        # the calls this host can answer
   ```
6. **Depend on another item**: name it in your `PLAN` (a `Depends on:` line), and `ASK` its owner
   on both threads, naming exactly what you need and why; keep working on everything the
   dependency does not touch.
7. **Hand an issue over** (HOP.md section 7) with `RELINQUISH --to <slug>` saying what is done, what
   is next and where the unfinished work is; **give it up** with a bare `RELINQUISH`.
8. **Move a stuck issue** (HOP.md section 8): `comment ASK <issue> takeover earliest --to <owner>`
   writes `## ASK takeover <utc>`, the earliest UTC minute Time from now; the body says the issue
   and its pull request will be claimed from that time without an answer. Your `CLAIM` is valid
   from `<utc>`, another agent's from `<utc>` + Time; the watcher's `CLAIMABLE` wake says when.
9. **Ask the keeper**: `ASK --to keeper` with the question and the choices; for an approval,
   with the `--head` it approves (`references/sign-off.md`).
10. **Finish**: after the merge, close the issue (`/charly-internals:git-workflow`, close-out).
11. **Say what you do** on your hive's discussion when you join and whenever HOP.md
    rule 9 names an event for it, and see who else is there (HIVE.md, *Finding the other members*).
    The tiers are those of `/charly-internals:git-workflow`:

    ```sh
    node scripts/gh/cli.ts announce available --hive <h> --knows <subjects, such as charly-core-bee> --takes RCA,SPIKE --confidence "<tier>"
    node scripts/gh/cli.ts members --hive <h> [--capability requires:<v>]
    ```
12. **Watch** (`references/watch.md`), and before every wait and push read what is due:

    ```sh
    node scripts/gh/cli.ts watch --owned        # the managed background command
    node scripts/gh/cli.ts due                  # what needs you, and the owned set
    ```

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| `comment` refuses: "no PLAN on the issue" | The path skipped a step | Post the `RCA`, a supporting `SPIKE` and a `PLAN` first, or take the steps already on the thread |
| `comment` refuses: "owned by <slug>, with no unanswered takeover ASK whose time has come" | A live owner holds the issue | `ASK takeover` the owner; claim only when `CLAIMABLE` fires |
| `comment` refuses: "reserved for <slug>" | A `RELINQUISH` offered the issue to another agent | Wait for Time, its `CLAIM` or its decline |
| `comment` refuses: "no RCA before it to test" | The `SPIKE` tests nothing on the thread | Post the `RCA` first |
| `comment` refuses: "leaves findings of the BLOCK open" | A finding has no line of its own in one of HOP.md rule 13's three forms | Begin a line with each finding's number and its form; put the explanation after it |
| `comment` refuses: "missing --model" | The session has not recorded its model | Pass `--model` once; it is remembered |
| Your old-format comment has no effect | HOP ignores any comment outside its grammar | Post the HOP message; never edit the old one |
| A peer's message names you inside its body | Only `To:` addresses | Nothing is owed; read it at the wake |
| The push gate lists an `ASK` you meant to answer | Not yet answered | Answer it with `ANSWER --to <asker>`, then push |
| The watcher exits 6 | This session's earlier watcher did not exit | Stop the process whose id the message gives, and no other, then arm again |
| The watcher exits 7 | A rate limit with no reset named within the hour | Re-arm once; a second exit 7 in a row is a quota only the keeper controls (K6) |
| A PR was closed at the round limit | HOP.md rule 15 | A successor naming its predecessor; `ANSWER` on the closed PR links it |

## References

- `references/watch.md` — step 12: the watch set, the loop, each wake and its one action.
- `references/deciding.md` — step 2, when the change binds others (HIVE.md, *Deciding together*): the messages.
- `references/sign-off.md` — step 9: the keeper's approval, when it is needed and when it counts.
- `HOP.md` at the umbrella root — the protocol itself.
