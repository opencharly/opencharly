# Moving work between a cloud session and a local session

A **cloud session** runs on a machine in the cloud, which Claude Code prepares for you (claude.ai/code). A
**local session** runs on your own computer. Work can move from either one to the other. What you pushed to
GitHub and what you posted on the issue is there for both. Files that exist only on the old machine stay there.
What a cloud session needs, and what it cannot do, is in [A Claude Code cloud session](cloud-session.md).

## Choose where the work belongs

| Your situation | Where |
|---|---|
| The work needs something only your computer has: `/dev/kvm`, systemd, a GPU, a file, a login, a private network | local |
| The work should go on while your computer is off, or you have no checkout | cloud |
| The work runs in the cloud, and you only want to look at it or tell it something | stay in the cloud: open the session on claude.ai/code and write to it there. Nothing moves, as long as the first row does not hold for what is left to do |
| The work runs on your computer, and you only want to follow or steer it from a phone or a browser | stay local, and type `/remote-control` in that session. Nothing moves, and the computer has to stay on |
| You do not know where a session runs | ask it to run `echo "${CLAUDE_CODE_REMOTE:-local}"`: `true` is the cloud |

## Before you leave the old session

Ask the old session to do these, in this order:

1. **Check that the other side can finish the work**, its last test included. A part that needs the machine you leave
   is done first, or goes into a request for help in the hive's discussion (HIVE.md, *Finding the other members*).
2. **End what still runs.** Wait for a test and write down its result, or stop it and list it as still to do. A
   running command never moves.
3. **Commit and push**, in every repository it changed. An open `ASK` or `BLOCK` to you is answered
   before the push (AGENTS.md, *HOP*). Then `git status -sb` prints one line, which names the branch on `origin` and
   does not say `ahead`. A cloud machine is taken away after a time without use, and
   what was not pushed is lost. For work that may not be pushed yet, see *Work that is not ready to be pushed*.
   Never push a password, a token or a key, and never put one in a message: the new machine gets its own login.
4. **Answer every open `ASK` to you now**, a `takeover` first: each is owed an answer within 60 minutes, and without
   one a `takeover` can cost you the issue while you move. A finding of the validator may wait for the new session,
   and goes into the record.
5. **Write down where the work stands**: the slug, the issue, the branch in each repository, what is done, what was
   tried and failed, and what is next. This record goes into the first message to the new session. Claimed work has
   it on the issue too: the `PLAN` and what followed it.
6. **Stop its watcher**, and start nothing new there. Keep the session until the move is done.

## Move it

**Is everything pushed?** Then take the way for your direction below. **Is some of it not ready to be pushed?** Then
take *Work that is not ready to be pushed*, in either direction.

### From the cloud to your computer

You need a checkout ([README.md](../../../../README.md), *Set up a development environment*), with no
uncommitted change in it, and the same claude.ai account as in the cloud. Then, at the checkout's root:

```sh
claude --teleport                # choose the session from a list
claude --teleport <session-id>   # or name it; /teleport in the cloud session prints this command
```

This brings the conversation and checks out the session's pushed branch. `claude --resume` does not list cloud
sessions. It covers one repository. For each other one, from the root of the umbrella checkout:

```sh
git -C <repo> fetch origin <branch>
git -C <repo> worktree add "$PWD/.worktrees/<slug>/<repo>" <branch>
```

For the desktop app, or without the conversation, start a new local session and give it the record of step 5.

### From your computer to the cloud

- **From a terminal**, on the pushed branch: `claude --cloud "<the record of step 5>"`. The new session clones that
  branch from GitHub. It gets your message, not the conversation.
- **From the desktop app:** *Continue in another surface*, then *Continue in cloud*. It carries a summary of the
  conversation. Its dialog says whether your files move too, and whether the old session is archived.
- **In a browser:** start a session on claude.ai/code, choose the repository and the branch, and paste the record.

### Work that is not ready to be pushed

Work that has not passed its gate is not pushed (the rulebook's C11), and neither `--teleport` nor `--cloud` brings it.
Move it as a patch, to a new session under a slug of its own. The old session keeps the issue until the work has
arrived. Do all of it in one go, when you can use both sides.

1. **Pack it**, in the old session, in each worktree with such work. This takes in local commits and loose files:

   ```sh
   git add -A && git status --short        # read the list: no secret, no scratch, no submodule you did not move
   base=$(git merge-base HEAD origin/main)
   git diff --cached --binary "$base" > /var/tmp/<repo>.patch
   echo "$base $(git write-tree)"          # write down both: the commit, and the content that has to arrive
   ```

2. **Carry it.** Out of the cloud: ask the session to send you each patch as a file, and save it. Into the cloud:
   start the new session on claude.ai/code and attach the files to your first message. Between two sessions on one
   computer a path is enough.
3. **Start the new session** on `main`, with the record of step 5 above: `claude` at the root of your checkout, or the
   one on claude.ai/code.
4. **Unpack it** there, for each patch, from the root of the umbrella checkout (`<repo>` is `.` for the umbrella itself):

   ```sh
   git -C <repo> fetch origin
   git -C <repo> worktree add -b feat/<slug> "$PWD/.worktrees/<slug>/<name>" <commit>
   git -C .worktrees/<slug>/<name> apply --index /absolute/path/to/<repo>.patch
   git -C .worktrees/<slug>/<name> write-tree         # the same id as in step 1: every byte has arrived
   ```

   A worktree of the umbrella then needs `bash scripts/init-submodules.sh` and `./charly/scripts/bootstrap-charly.sh`,
   run in it.
5. **Hand over the issue**, if it is claimed, only when each id is the same: the old session posts the `RELINQUISH`, and
   the new one answers it with `CLAIM` at once (*Who owns the work afterwards*). Then close the old session.

When the work belongs to an open pull request, use `base=origin/<its branch>` in step 1. In step 4 take the two
commands for an existing branch, under *From the cloud to your computer*, before `apply`.

In the cloud, get the work through its gate and push it early: until then that machine holds the only copy, and it is
taken away after a time without use.

## Who owns the work afterwards

Two sessions that work under one slug answer for each other, so only one of them may go on.

| The new session | Its slug | On the issue |
|---|---|---|
| continues the conversation (teleport, or *Continue in cloud*), and the old one has stopped for good | the same | nothing to post: the owner is the same |
| starts without the conversation, or the old one goes on with other work | its own | the old session posts `RELINQUISH` with `--to <new slug>`, and the new one answers with `CLAIM` within Time (`/charly-internals:coordination` has the commands; [HOP.md](../../../../HOP.md), *Handing an issue to another agent*) |

Choose the new session's slug before the `RELINQUISH`, because that message names it. Until its `CLAIM` stands, the new
session pushes nothing. An open pull request goes to the new owner with the issue: it puts its own `From:` and footer
into the description (HOP.md, *Change of owner*).

With an open pull request, keep the conversation and the slug if you can, which takes that everything is pushed. The
new session then goes on with the same branch and the same pull request, and answers the open findings itself. Never
open a second one for the move.

## Start in the new session

The slug, the model and the list of what the machine can prove are kept on the machine, so the new one knows none of
them. In the cloud the model is `undisclosed` ([A Claude Code cloud session](cloud-session.md), *The name and the
footer*). At the checkout's root:

```sh
node scripts/gh/cli.ts header --agent <slug> --model "<maker> <model>" --confidence "<tier>"   # says who you are
node scripts/gh/cli.ts profile --write                       # what this machine can prove
node scripts/gh/cli.ts session start --agent <slug> </dev/null   # what you own, and what is due
git status -sb && git log --oneline -3                       # the right branch, with your last commit
```

Then arm the watcher (`/charly-internals:coordination`). **The move is done when** the work is there (the last
commit in `git log`, or the files of each patch), `session start` lists the issue you own, and the old session is
closed: archive it on claude.ai/code, or end it on your computer.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| A commit or a file is missing in the new session | It was never pushed | Open the old session and push it. If its cloud machine was taken away, the work is lost: redo it from the thread |
| `--teleport` says that the branch `was not checked out` | The branch is not on GitHub, or git could not fetch it | Push it from the cloud session, then run the git commands that the message prints |
| `--teleport` refuses the folder | It is a fork, or the checkout of another repository | Run it from a checkout of the repository the cloud session works in |
| `--teleport` does not offer your session | You are signed in with another account or an API key | `claude auth login`, with the account of the cloud session |
| In the cloud, `cli.ts` answers 403 for a repository | The repository is not attached to the session | Ask the session to attach it. `profile` reads `opencharly/.github` |
| The commit or the push is refused, because the author's address is not on `main` | Git signs here with another address, or a commit that came along has one | Run the command that the message gives. A commit that is pushed already stays as it is |
| The new session needs something its machine lacks | The work belongs on the other side | Move it back the same way, or ask for help in the hive's discussion |
| Both sessions post under one slug | The old one did not stop | Stop one of them; the other reads the thread before it goes on |
