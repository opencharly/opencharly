# A Grok Bot session

A session that Grok Bot runs works on a shared Linux box. Scheduled runs start fresh, and a
process that the session leaves in the background never wakes it. This page says what the box
needs beside the setup in [README.md](../../../../README.md#set-up-a-development-environment),
how the session keeps its name, and how it keeps HOP rule 11, watching, with the scheduled
poll that AGENTS.md allows a harness that cannot keep a managed background command.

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
| `write:discussion` | a `STATUS` on the hive discussion |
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
