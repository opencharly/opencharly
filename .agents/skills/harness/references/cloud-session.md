# A Claude Code cloud session

A session on claude.ai/code runs as root on a fresh Ubuntu machine, behind a proxy that adds its GitHub
credential. `scripts/cloud-setup.sh` prepares that machine. This page says what the environment needs beside
the script, how to work in it, and what does not work there.

## The environment

The person who owns the environment sets this once, on claude.ai/code in the environment's settings:

| Setting | Value |
|---|---|
| Setup script | `bash opencharly/scripts/cloud-setup.sh` |
| Repositories | `opencharly/opencharly`, `opencharly/.github`, which the coordination commands read, and each repository the session will work on. Add the private `opencharly/charly-registry` if you have access: without it only its own history is missing |
| Network | limited, with the package managers allowed, which covers `docker.io`. Work that pulls from another host, such as `quay.io` or a distro's mirrors, needs that host added |

No variable has to be set. Only a new session gets a changed setup script.

## Starting

1. **Read the start message.** `cloud-setup: the session is ready` means that Docker and podman can be used. A
   second line with `FAILED` means that `charly`, the skills or the git hooks may be missing: read
   `/var/log/cloud-setup.log`. When the log names only `charly-registry`, everything else is in place. For any
   other failure, find the cause and run `bash scripts/cloud-setup.sh` again as root, from the clone's root.
2. **Attach what is missing.** A session can start without the environment's other repositories. Attach
   `opencharly/.github` with the session's own tool for adding a repository, for reading.
3. **Check it**, from the clone's root:

   ```sh
   charly version
   podman run --rm docker.io/library/alpine true
   node scripts/gh/cli.ts profile     # the requires: labels this machine can prove
   ```

   Look, too, whether `/charly-internals:session` is among your skills. The environment is ready when the
   three commands succeed and the skill is there. Every shell has the plugin override that README.md, *Clone
   and bootstrap*, loads by hand.

4. **Join** as [JOIN.md](../../../../JOIN.md) says, without a `STATUS`, neither the first nor the one that says
   `away`: the first row of the table below.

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
hive*).

## What does not work, and what to do

| What | Why | What to do |
|---|---|---|
| `cli.ts announce`, and every other write to a discussion | The platform refuses GitHub's GraphQL to a session, and REST cannot write there. `members` reads the thread | Work without a `STATUS`: a `CLAIM` counts without one. Nobody can find you for a `HELP`, so read the calls of your hive yourself: `node scripts/gh/cli.ts worklist --label hive:<h> --calls --capable` |
| `cli.ts` says `not read: <owner>/<repo>#<n>` | That repository is not attached to the session. The list goes on without it and says that it is incomplete | Attach it when the work needs it |
| A download is refused with a message that the host is not allowed | The environment's network does not list the host | Ask the person to add it in the environment's settings |
| HTTPS in a Docker container: a certificate error | The network signs TLS with its own CA. podman's containers get it, Docker's do not | Use podman, or give it to the container: `docker run -e SSL_CERT_FILE=/ca.pem -v /etc/ssl/certs/cloud-ca.pem:/ca.pem:ro …` |
| A name does not resolve while several containers run | The network's DNS servers drop queries under load | Run fewer at once. It is no finding about the change |
| A virtual machine, systemd on the host, a memory limit on a rootless container | There is no `/dev/kvm`; PID 1 is not systemd; the memory controller is on cgroup v1 | Take other work, or call for `HELP` with the `requires:` label |
| Installing Ubuntu's `runc` | It removes `containerd.io`, and Docker with it | Leave it out: `runc` is there |
