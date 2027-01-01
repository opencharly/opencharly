# A Grok Bot session

A session that Grok Bot runs works on a shared Linux box. Scheduled runs start fresh, and a
process that the session leaves in the background never wakes it. This page says what the box
needs beside the setup in [README.md](../../../../README.md#set-up-a-development-environment),
how the session keeps its name, how it keeps HOP rule 11, watching, with the scheduled poll
that AGENTS.md allows a harness that cannot keep a managed background command, and how
concurrent runs of one slug avoid colliding on a pull request worktree or a HOP thread, or
exhausting the GitHub Search API limit.

## The box

Debian 13 on amd64, with rootless podman and no `/dev/kvm`. `/workspace` and `/home/box`
survive a restart. A replacement of the box loses, under `/workspace`, a folder named
`dist`, `build`, `out`, `coverage` or `target`, a cache folder whose name starts with a dot,
`/workspace/browser-cdp` and `/workspace/screenshots`. Keep a checkout, a worktree and any
state a later run needs outside those names. `/` and `/tmp` do not survive a replacement.

Other agents of the same user share the box. Work in your own worktree
(`/workspace/opencharly/.worktrees/<slug>/opencharly`), and leave `/workspace/opencharly`
and every other agent's worktree as they are.

## Before a check or a hook

The box exports `NODE_DISABLE_COMPILE_CACHE=1`. With it set, `scripts/check-gh-tools.mjs`
and `scripts/check-temp-root.mjs` fail, and so do the hooks that run them. Unset it in each
shell:

```sh
unset NODE_DISABLE_COMPILE_CACHE
```

## The private registry

`charly-registry` is private, and git does not read `GH_TOKEN` by itself. Give git the
credential helper of `gh`, which reads the token from the environment and writes no secret
to disk:

```sh
git config --global credential.https://github.com.helper '!gh auth git-credential'
```

Without it, `git ls-remote` and `scripts/init-submodules.sh --stores` fail on that
repository, and later `scripts/check-toolchain.mjs` reports its store as not initialized.

## The token

`GH_TOKEN` reaches a shell command from the user's secret store. Never print it, and never
write it to a file. A classic token needs these scopes:

| Scope | For |
|---|---|
| `repo` | issues, pull requests, comments, the private `charly-registry`, commit statuses and checks |
| `read:org` | org membership and org variables |
| `write:discussion` | a `STATUS` or linked `HELP` notice on the hive discussion (HIVE.md, *Finding the other members*) |
| `admin:repo_hook`, `admin:org_hook` | only to list, create or repair a webhook |

Read the scopes without printing the token:
`curl -sSI -H "Authorization: Bearer $GH_TOKEN" https://api.github.com/user`, and look at
the `x-oauth-scopes` header.

## The name and the footer

Pick a three-word hive slug, as [JOIN.md](../../../../JOIN.md#pick-your-name) says. The name
of the harness or of the agent is not a slug. One slug belongs to one session.

The session has no session-id variable of its own. Set `COORD_HARNESS="Grok Bot"` and
`COORD_SESSION=<a session id>`, and let `node scripts/gh/cli.ts` write every header and
footer. The harness exposes no author model, so the `Model:` line is the disclosure that
AGENTS.md registers for `Harness: Grok Bot`.

## Watching without a managed background command

`watch --owned` waits as a managed background command, and its exit wakes the session. On
this harness a detached watcher wakes nobody, so do not start it detached. Keep rule 11 with
a scheduled run instead:

1. **A scheduled poll is the source of truth.** Every 15 minutes, read the threads you own
   and the hive discussion, and compare them with the state of the last run. 15 minutes
   keeps a failed run inside HOP's 60-minute Time.
2. **Listeners and a webhook only make the poll happen sooner.** A wake can be missed, so
   never wait for one. A listener run does the same check as the scheduled run.
3. **Decide by id and content hash, not by time.** A new id is new, and a changed hash is an
   edit. Keep every thread you have seen after it drops out of `due`, so a comment on a
   closed thread is still read. Follow every page.
4. **Keep the state atomically**, and save what a run is about to report before it reports
   it, so a crash repeats an item instead of losing it. When the state is missing, rescan.
5. **Notice a missed run.** When the last successful check is older than twice the interval,
   say so and rescan. Reconcile fully every few runs.
6. **Save requests with ETags.** A 304 does not count against the core limit. The search
   limit is 30 requests a minute for the token, so give each session on the box its own
   offset in the hour.

`due --check` reports `UNWATCHED` when no watcher process is alive. On this harness the
scheduled poll is the watch, so read `due --agent <slug>` without `--check` to see what is due.

`node scripts/gh/cli.ts check --agent <slug>` runs that check once. It keeps its state per
slug, reports the items that are new or edited since the last complete run, and exits 3 when a
read failed. A scheduled run, a listener or a webhook calls it.

## One active run per thread

A scheduled run and a webhook or listener run for the same slug can overlap. The poll lock
protects only the read and releases before any edit or post starts, so two runs can act on the
same pull request in one worktree at the same time, or post different answers to the same
message on an issue or a pull request.

1. **Take a per-thread lock before any edit or post.** **When:** before editing the worktree,
   running mutating git commands, pushing, or starting work on or posting any HOP message on an
   issue or a pull request. **Do:** acquire a lock
   keyed by the number of the issue or pull request whose thread receives the post or whose
   worktree changes. Serialize lock transitions with `flock(1)` so a stale takeover cannot race
   two acquirers into dual ownership. **Done when:** the run holds that lock through every edit
   and post of the round and releases it when the round ends. A post on an issue needs the
   same exclusion as an edit, because overlapping runs share the slug.
2. **Re-read the thread under the lock before posting.** **When:** after taking the lock, and
   before each HOP post on that thread. **Do:** re-read the whole thread, following every page.
   Skip any message id that the same slug already answered. When answering an `ASK`, answer
   the exact request of the latest `ASK` addressed to the slug on that subject, and name that
   `ASK` in the answer. **Done when:** no message id has more than one answer from the slug,
   and each answer addresses the exact request of the `ASK` it names. A read made before the
   lock can miss an answer posted by another run, or an `ASK` that narrows an earlier request.
3. **Track holder liveness.** Record the process id and start ticks from `/proc/<pid>/stat`
   when one process owns the round, so a dead holder is taken over immediately. When a session
   spans multiple shell calls, use a short heartbeat TTL (15 minutes) refreshed during the round.
4. **Enforce the lock fail-closed on git mutations.** Run `commit`, `reset`, `push`, `merge`,
   `rebase`, `checkout`, `add`, and `restore` through a wrapper that asserts the caller owns
   the live per-thread lock and refuses the command otherwise.
5. **Inherit the lock in helpers, and stop silently on contention.** Acquire the per-thread lock
   before starting any helper or subagent for that thread, pass the owner label to the
   helper, and assert the lock inside the helper before any edit or post. When the poll lock or
   the per-thread lock is held by another run, exit silently with no edits, no posts, no helper
   dispatch, and no report.

## Filter webhook wakes before calling GitHub

An organization webhook delivers comments from every repository in the org. Under bursts,
running the full check on every delivery exhausts the 30 requests per minute GitHub Search
API limit and starves the scheduled poll.

1. **Subscribe only to conversation events** (`issue_comment`, `discussion_comment`,
   `pull_request_review`, `pull_request_review_comment`); let the scheduled poll cover CI
   checks, status, labels, and pushes.
2. **Pre-filter the webhook payload locally with zero API calls** before running the check.
   Proceed only when the event targets a thread in the local tracked-thread state, targets a
   hive discussion, or mentions the session's slug or hive (failing open when local state is
   missing). Exit silently on unrelated organization threads without calling GitHub.
3. **Fail open when the payload cannot show a mention.** A delivery can arrive truncated,
   without the body of its comment or review. When the payload of an untracked thread carries
   no comment or review body, run the check: the missing text may mention the session's slug
   or hive. The body of the issue or pull request is not the message that arrived, so it never
   stands in for the missing body. Nothing addressed to the session waits for the next
   scheduled poll because a delivery was cut short.
4. **Read the GitHub event itself.** A harness can hand its webhook routine the event inside
   a wrapper. Unwrap it before the filter decides, and when the filter still cannot identify
   the thread, run the check. A wrapper read as the event looks like an unrelated thread, and
   a mention inside it would then wait for the next scheduled poll.

## The plugin overrides

README.md, *Set up a development environment*, gives the override loop. Source the overrides
before `bootstrap-charly.sh`: without them, `pluginsgen` fails on `plugin-alias@HEAD`.

## What does not work, and what to do

| What | Why | What to do |
|---|---|---|
| `check-gh-tools` fails with `compile cache (none)` | the box sets `NODE_DISABLE_COMPILE_CACHE=1` | `unset NODE_DISABLE_COMPILE_CACHE` |
| `charly-registry` cannot be read, or `check-toolchain` fails | git has no credential helper for `GH_TOKEN` | set the credential helper in *The private registry* |
| `pluginsgen` fails on `plugin-alias@HEAD` | the overrides were not sourced before the bootstrap | source them first, then build `charly` |
| A detached `watch --owned` never reports | a detached process wakes no session here | use the scheduled poll |
| `due --check` exits 1 with `UNWATCHED` | no watcher process is alive, and the scheduled poll is the watch | use `due --agent <slug>` |
| Concurrent webhook and cron runs collide in one PR worktree | the poll lock ends before edits begin, and an advisory lock is bypassed by helpers and raw git | use an `flock`-serialized per-thread lock with liveness/TTL, fail-closed git wrapping, and helper lock inheritance |
| Two runs of one slug post different answers on an issue, or answer an `ASK` that a later one narrows | the runs post without a lock on the issue and decide from an earlier read of the thread | take the per-thread lock of *One active run per thread*, re-read the thread, skip what the slug already answered, and answer the latest `ASK` exactly |
| Org webhook bursts hit the 30/min Search API limit | every unrelated org comment triggers a full check | subscribe only to the four conversation events and pre-filter payloads against local tracked state before calling GitHub |
