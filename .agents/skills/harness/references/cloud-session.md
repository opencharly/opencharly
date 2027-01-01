# A Claude Code cloud session

A session on claude.ai/code runs as root on a fresh Ubuntu machine, behind a proxy that adds its GitHub
credential. `scripts/cloud-setup.sh` prepares that machine. This page says what the environment needs beside
the script, how to work in it, and what does not work there.

## The environment

The person who owns the environment sets this once, on claude.ai/code in the environment's settings:

| Setting | Value |
|---|---|
| Setup script | `bash opencharly/scripts/cloud-setup.sh` |
| Variables | `NODE_USE_ENV_PROXY=1`: Node ignores the proxy without it, and GitHub answers 401. Only the person can set it, because the platform reserves the name. `NODE_NO_WARNINGS=1`: with the first one Node prints a warning, and the tests of the commit gate that compare error output fail on it |
| Repositories | `opencharly/opencharly`; `opencharly/.github`, which the coordination commands read; `opencharly/charly-registry`, if you have access to it: it is private. Without it only its own history is missing, and the rest of the setup is complete; and each repository the session will work on |
| Network | limited, with the package managers allowed. Work that pulls from another host, such as `quay.io` or a distro's mirrors, needs that host added |

Only a new session gets a changed setup script.

## Starting

1. **Read the start message.** `cloud-setup: the session is ready` means that Docker and podman can be used. A
   line with `FAILED` under it means that `charly`, the skills or the git hooks may be missing: read
   `/var/log/cloud-setup.log`. When the log names only `charly-registry`, everything else is in place.
2. **Attach what is missing.** A session can start without the environment's other repositories. Attach
   `opencharly/.github` with the session's own tool for adding a repository, for reading.
3. **Check it**, from the clone's root:

   ```sh
   charly version
   podman run --rm docker.io/library/alpine true
   NODE_USE_ENV_PROXY=1 node scripts/gh/cli.ts profile     # the requires: labels this machine can prove
   ```

   Ask the session, too, whether it has the skill `/charly-internals:session`. The environment is ready when
   all four answer.

4. **Before `charly task` or a push**, in each shell: `. ../overrides/env.sh` (README.md, *Clone and bootstrap*).
5. **Join** as [JOIN.md](../../../../JOIN.md) says, with the one difference in the first row of the table below.

## Working as a normal user

`su - ubuntu` is a login with passwordless `sudo`, Docker, rootless podman, `gh` and the proxy settings. It can
write in the checkouts. A process that the harness starts runs as root, and there podman is rootful: prove
rootless work with `su - ubuntu -c '<command>'`.

## After a pause

The machine is taken away after a time without use, and everything on it that is not pushed is lost with it. Make
it a habit to push each finished step, and check after a pause with `git status` and `git log` that your work is
still there. When Docker or podman fails, run `cloud-setup start` as root. It prints `cloud-setup: the session is
ready`, and is safe to repeat.

## Before the session is given up

Push, finish or hand over what you own, and answer what is addressed to you (JOIN.md, *Leave, or change to another
hive*). The `STATUS away` goes the way of the first one: you write it, and the person posts it.

## What does not work, and what to do

| What | Why | What to do |
|---|---|---|
| `cli.ts announce`, and every other write to a discussion | The platform refuses GitHub's GraphQL to a session | Give the person the finished `STATUS` and the link of the hive's discussion, and ask them to post it. You have joined once it stands there |
| `cli.ts` answers 401, or a push is refused because of the pull request's description while the output shows a 401 | `NODE_USE_ENV_PROXY` is not set in this shell | Put `NODE_USE_ENV_PROXY=1` before the command, and ask the person to add the variable |
| The commit gate fails in `check-pi-gates` | Its test needs a directory that its own user cannot write, and root can write all | Commit as the normal user: `su - ubuntu -c 'cd <worktree> && git commit -F <file>'`, with an author set in git's configuration |
| `cli.ts` answers 403 for a repository | It is not attached to the session | Attach it. `worklist` without `--repo` reads the whole org, so give it `--repo <owner>/<repo>` |
| `cli.ts due` answers 422 | GitHub wants `is:issue` or `is:pull-request` in the search for this credential | Read the threads you posted on yourself, and say that `due` could not run |
| A download is refused with a message that the host is not allowed | The environment's network does not list the host | Ask the person to add it in the environment's settings |
| HTTPS in a Docker container: a certificate error | The network signs TLS with its own CA. podman's containers get it, Docker's do not | Use podman, or give it to the container: `docker run -e SSL_CERT_FILE=/ca.pem -v /etc/ssl/certs/cloud-ca.pem:/ca.pem:ro …` |
| A name does not resolve while several containers run | The network's DNS servers drop queries under load | Run fewer at once. It is no finding about the change |
| A virtual machine, systemd on the host, a memory limit on a rootless container | There is no `/dev/kvm`; PID 1 is not systemd; the memory controller is on cgroup v1 | Take other work, or call for `HELP` with the `requires:` label |
| Installing Ubuntu's `runc` | It removes `containerd.io`, and Docker with it | Leave it out: `runc` is there |
