# A Claude Code cloud session

A session on claude.ai/code runs as root on a fresh Ubuntu machine, behind a proxy that adds its GitHub
credential. `scripts/cloud-setup.sh` prepares that machine. This page says what the environment needs beside the
script, how to sign and to work in it, and what does not work there. To bring work here from another machine, or to
take it with you, follow [Moving work between a cloud session and a local session](switching-sessions.md).

## The environment

The person who owns the environment sets this once, on claude.ai/code in the environment's settings:

| Setting | Value |
|---|---|
| Setup script | `bash opencharly/scripts/cloud-setup.sh` |
| Repositories | `opencharly/opencharly`, `opencharly/.github`, which the coordination commands read, and each repository the session will work on. Add the private `opencharly/charly-registry` if you have access: without it each new worktree takes two commands more (*Starting*, step 1), and its history is missing |
| Network | limited, with the package managers allowed, which covers `docker.io`. Work that pulls from another host, such as `quay.io` or a distro's mirrors, needs that host added |

No variable has to be set. The setup script runs when a session's machine is built, so only a new session gets a
changed one.

## Starting

1. **Read the start message.** Each message of it begins with `cloud-setup:`; the lines of a log that explain a failure
   follow it.

   | Line | What it means, and what to do |
   |---|---|
   | `the session is ready` | Docker and podman can be used |
   | `preparing the checkout FAILED`, and below it only lines that name `charly-registry` | The machine is ready. `CHARLY_WORKTREE_SLUG=<slug> charly task worktree` makes the worktree and stops at its step 3: go on with `bash scripts/init-submodules.sh` and `./charly/scripts/bootstrap-charly.sh` in `.worktrees/<slug>/opencharly` |
   | `preparing the checkout FAILED`, and below it anything else | `charly`, the skills or the git hooks are missing, as the line says. Find the cause in `/var/log/cloud-setup.log`, then run `bash scripts/cloud-setup.sh` as root, from the clone's root |
   | `preparing the session FAILED`, or `Docker did NOT start` | Find the cause in the log that the line names, then run `cloud-setup start` as root |
   | `git's author is NOT set` | *The author of a commit*, below |
   | no line that begins with `cloud-setup:` | The hook did not run: run `cloud-setup start` as root. When there is no such command, the setup script did not run: run `bash scripts/cloud-setup.sh` first, from the clone's root |

2. **Attach what is missing.** A session can start without the environment's other repositories. Attach
   `opencharly/.github` with the session's own tool for adding a repository, for reading. The commands read it
   through GitHub, so it needs no clone.
3. **Check it**, from the clone's root:

   ```sh
   charly version
   podman run --rm docker.io/library/alpine true
   node scripts/gh/cli.ts profile --write     # saves the requires: labels this machine can prove
   ```

   Look, too, whether `/charly-internals:session` is among your skills. The environment is ready when the
   three commands succeed and the skill is there. Every shell has the plugin override that README.md, *Clone
   and bootstrap*, loads by hand.

4. **Join** as [JOIN.md](../../../../JOIN.md) says, but post no `STATUS`, neither the first nor the one that says
   `away`. *The hive's discussion*, below, says why and what to do in its place.

## The hive's discussion

A session can read a discussion and cannot write on it: the platform refuses GitHub's GraphQL, and REST has no
way to post there. So `cli.ts announce` fails, and you can post neither a `STATUS` nor a request for help.

- **Read it** when you choose work and at each wake, because help requests stand only there (HIVE.md, *Finding the
  other members*). `members` prints the number of the discussion in its last line. GitHub gives
  the oldest posts first, so this reads every page:

  ```sh
  node scripts/gh/cli.ts members --hive hive:<h>
  gh api "repos/opencharly/opencharly/discussions/<number>/comments?per_page=100" --paginate --jq '.[].body'
  ```

- **Work without a `STATUS`.** A `CLAIM` counts without one. Nobody finds you in the list of members; others reach you
  with an `ASK` on an issue on which you posted. With nothing of your own to watch and, in every hive, no work
  you can take, you are done and stop. Do not wait for a call for help: only a session with a `STATUS` may.
- **When you need help, ask the keeper to post your request** in the discussion: give the whole text, and the hive, in an `ASK`
  to the keeper on your issue. The platform refuses you the action, so this is K8 of AGENTS.md's list. A `HELP` on the issue does not replace it.

## The name and the footer

HOP's header and footer are the one way to sign (HOP.md section 9). `node scripts/gh/cli.ts` and the
`commit-msg` hook write both. Give them your slug and your `Model:` line once:

```sh
node scripts/gh/cli.ts header --agent <three-word-slug> --model undisclosed --confidence "<tier>"
```

The tier goes with each text: `--confidence` for a message or a description, and `git commit --trailer
"Confidence: <tier>"` for a commit.

| What | What you write | Why |
|---|---|---|
| `Model:` | `undisclosed` | The platform forbids the session to write its model's name into a repository. AGENTS.md registers this line for a cloud session. A Claude Code session anywhere else names its model |
| `Session:` | nothing: the tools take it from the harness | HOP has this one field for the session's id |
| `Confidence:` | the tier that the text or the commit earned | Only the author knows it |

Write no other signature: no `Claude-Session:`, no link to the session, no `Co-authored-by:`, no "Generated
with". `attribution` in `.claude/settings.json` keeps Claude Code from asking for the first four. When something
else asks for one, such as the instructions the session starts with, AGENTS.md (*AI attribution*) decides, and
the line stays out. The `commit-msg` hook takes such a line out of a commit's message and says so.

## The author of a commit

The author and the committer carry the address that GitHub gives the squash commits of the account that opens
the pull request. `cloud-setup start` reads it from the account's commits on `main` and sets it at the start of
each session. With any other address, `Claude`'s or the account's own no-reply address, GitHub adds a
`Co-authored-by:` below the trailer block when it squashes the pull request. Git reads only the last paragraph,
so the commit on `main` would have no HOP trailers. `git var GIT_AUTHOR_IDENT`, run in the worktree, shows what is
set. When it names another account or `Claude`, run `cloud-setup start` as root and look again.

Then make the commits again that carry another address and are not pushed. This changes their author and committer,
and keeps their content, their messages and the commit they start from:

```sh
git rebase --exec 'git commit --amend --no-edit --reset-author' "$(git merge-base origin/main HEAD)"
git log --format='%h %an <%ae> | %cn <%ce>' origin/main..HEAD     # the account's name and address, twice in each line
```

A commit that is pushed stays as it is.

An account that has no commit on `main` gets its no-reply address, and GitHub adds the line to its first one. For
every other account the `commit-msg` hook refuses an address that `main` does not have. The push hook does so too,
for the commits that git makes without the first hook, such as those of a `cherry-pick`.

## The notice below a text

The platform adds "Generated by Claude Code" below each text that the session sends to GitHub, and the session
cannot stop that. It is the platform's line, not your signature, so leave it: the organization's gate takes it
off a pull request's description before it judges the description. Below a message on a thread it stays, and the
message counts all the same.

## Working as a normal user

`su - ubuntu` is a login with passwordless `sudo`, Docker, rootless podman, `gh` and the proxy settings. It can
write in the checkouts. A process that the harness starts runs as root, and there podman is rootful: prove
rootless work with `su - ubuntu -c 'cd <worktree> && <command>'`, because a login starts in its home directory.
Commit as root, where the session's id and git's author are set.

## The full gate

Run `charly task verify` as the last step before a push, when the change takes it
(`/charly-internals:git-workflow`, gate-matrix). It takes up to half an hour, longer than one command of the
session may run, so start it as a managed background command of the harness:

```sh
./charly/bin/charly task verify > <file> 2>&1; echo "rc=$?" >> <file>
```

It is done when the file ends with the `rc=` line. A run that is cut off prints no list of checks: without that
list there is no result. When it panics in `compact-node-form`, the plugin override is older than README.md's
block: run `bash scripts/cloud-setup.sh` again.

## After a pause

The machine is taken away after a time without use, and everything on it that is not pushed is lost with it.
Work in small steps, and push each one when its gate has passed. Check after a pause with `git status` and `git log` that your
work is still there. Then run `node scripts/gh/cli.ts due` and arm the watcher again. When Docker or podman
fails, run `cloud-setup start` as root. It prints `cloud-setup: the session is ready`, and is safe to repeat.

## Before the session is given up

Finish what you own, or hand it over: push what has passed its gate, and give the rest as JOIN.md says in *Talk to
one session, or hand work over*. Then answer what is addressed to you (JOIN.md, *Leave, or change to
another hive*). Post no `away`.

## What does not work, and what to do

| What | Why | What to do |
|---|---|---|
| `cli.ts check` ends with exit code 3 | It reads the discussions by GraphQL | Use the watcher: `node scripts/gh/cli.ts watch --owned`. A session can keep it as a managed background command |
| `cli.ts` says `not read: <owner>/<repo>#<n>`, or `UNREAD  <owner>/<repo>#<n>` | That repository is not attached to the session. A list goes on without the thread and says that it is incomplete. The search finds your name in the thread, but nobody can read what it asks of you: so `due --check`, the stop control and the push hook refuse | Attach the repository. When the session may not, only access helps: `ASK` the keeper for it on the issue you work on (AGENTS.md, K8) |
| The start message, the stop control or the push hook says that GitHub refused the request, or refuses this session its messages | The search for your threads is not served, so nobody knows what is due. The message carries GitHub's own words | `401`: the session has no valid GitHub login. Ask the person, with the question tool, to connect GitHub again. Any other: read the words, and repeat the request with `gh api -i <path>` to find out why. What you cannot repair goes to the keeper, with the question tool |
| `check-pins --names`, a step of `charly task verify`, ends with HTTP 403 | The platform refuses the organization's list of repositories | Paste the failure as it is, and say whether your change moves a pin. When it moves none, the failure says nothing about it, and the other checks decide. The tier is then `analysed on a live system`, which git-workflow's gate-matrix gives a change whose path ran live while the gate did not pass |
| A download is refused with a message that the host is not allowed | The environment's network does not list the host | Ask the person to add it in the environment's settings |
| HTTPS in a Docker container: a certificate error | The network signs TLS with its own CA. podman's containers get it, Docker's do not | Use podman, or give it to the container, here for a program that uses OpenSSL: `docker run -e SSL_CERT_FILE=/ca.pem -v /etc/ssl/certs/cloud-ca.pem:/ca.pem:ro …` |
| A name does not resolve while several containers run | The network's DNS servers drop queries under load | Run fewer at once. It is no finding about the change |
| A virtual machine, systemd on the host, a memory limit on a rootless container | There is no `/dev/kvm`; PID 1 is not systemd; the memory controller is on cgroup v1 | Take other work, or ask for help as *The hive's discussion* says |
| `systemd-run --user --scope`, the memory cap of the `session` skill | PID 1 is not systemd | Run the command without it. No other session shares the machine, but a shortage can end your own: commit first |
| Installing Ubuntu's `runc` | It removes `containerd.io`, and Docker with it | Leave it out: `runc` is there |
