# OpenCharly — umbrella

**The hive coding tool.**

**Describe. Build. Prove. Share.**

## What charly is

charly builds, runs and tests environments for you and your hive: the independent
sessions that share one backlog with you. You describe an environment once, in `charly.yml`. From that
one description charly makes a container, a virtual machine, an image, or a configured machine.

| Step | How | Why |
|---|---|---|
| **Describe** | You write **nodes**. Each has one **word** that says what it is, such as `pod`, and **content**: the packages, files and services inside it. Before anything runs, charly checks the document against the schema of every word in it, written in CUE. | The same content serves every kind of place, and a mistake is named at its line before anything changes. |
| **Build** | charly turns a node into one **plan**, a list of actions such as "this package installed". It reads what is there, runs only what differs, and records what it made. | What you are shown, what runs and what is recorded is the same plan. |
| **Prove** | charly reads each thing again after it made it, and runs the **checks** you wrote beside it. To try something, a command makes a temporary copy with empty data, checks that, and takes it away, whether the checks pass or fail. | The one you use is never touched, so a failed try costs a rebuild. |
| **Share** | You publish a **plugin**, with words or nodes in it, as a **release** whose content never changes, to an ordinary image registry. An image that charly builds can carry its checks with it. | Your hive runs the same environment, and an image proves itself without your repository. |

```yaml
project: shop
use:                          # a name chosen here: a release, or a document by its path
  part: oc/part@v1
  file: oc/file@v1
  image: oc/image@v1
  pod: oc/pod@v1
  disk: oc/disk@v1
  vm: oc/vm@v1
node:
  greeting:                   # content and its check, written once
    part: {}
    file:
      - {path: /etc/greeting, text: "hello\n"}
    check:                    # something you rely on and did not write
      - file: {path: /etc/debian_version}
        is: 'text: =~"^13"'
  debian:
    image: docker.io/library/debian:trixie-slim
  debian-disk:
    disk: https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2
  web-pod:                    # the content in a container
    pod: {image: debian}
    include: [greeting]
  web-vm:                     # the same content in a virtual machine
    vm: {disk: debian-disk}
    include: [greeting]
```

Commands are words as well, and come from plugins. With an example command `up`:

```sh
charly --show up web-pod      # show what would change; change nothing
charly up web-pod             # make it, or change what differs, and run its checks
```

This is the form that [DESIGN.md](DESIGN.md) sets. The released charly does not read it; the
commands in the rest of this page are those of the released one.

**charly is a small core with plugins.** The core reads documents, asks words, compares, runs and records, and it knows no word
itself. Every word is served by a plugin: a folder with a file `plugin.cue`, which says what may be written, how to see what
is there, and how to change it, and may bring nodes and files. So a new capability is a new plugin, and leaves the core as it is.

**The environment is the security boundary.** Whoever works in one gets the full CLI. The host is protected by the
environment: charly needs no root, a program that a plugin brings runs only in a container or another closed-off place,
and a node gets from outside only what its author asked for. A node that stands for your own machine changes that
machine directly, so there the machine itself is the environment.
Each node has a **keeper**, whoever answers for it and bears the loss if it breaks, and the keeper decides what may
happen to it. Whoever works with charly may create one marked `disposable: true`, and rebuild or remove it, without asking.

**Hive coding** is how charly is made and what it is made for. Independent sessions, each in an environment prepared with everything the work needs, take open requests from one backlog, prove what they build, and write what they learn into skills and
pages for the next one. Fixes go upstream. Why the way of working, the hive, the tool and a mind at work share
one name is explained in [TEACHING.md](TEACHING.md).

This repository is the org's **umbrella**: it pins every OpenCharly repository charly is developed against as a git
submodule. The product is [`opencharly/charly`](charly/README.md), and how to use it is on
[opencharly.ai](https://opencharly.ai).

## Set up a development environment

### Prerequisites

`git`, `python3`, `go` and `node` on `PATH`. Optional: `gh` (every pull-request action and the
pre-push body gate) and `golangci-lint` (the lint leg of the commit gate). The bootstrap names
each missing tool and how to install it; it installs nothing itself.

### Clone and bootstrap

```sh
git clone https://github.com/opencharly/opencharly.git
cd opencharly
bash scripts/bootstrap.sh              # the working set, the binary, the hooks, the harness installs
export PATH="$PWD/charly/bin:$PATH"    # from here on this page reads `charly …`
```

The bootstrap materializes the **working set** — the repos the project builds against, not all
of them — builds `charly/bin/charly` from the checkout, installs the clone's git hooks, and
registers the skill corpus with each agent harness it finds on `PATH`: Claude Code, Codex,
OpenCode, pi and the DeepSeek Harness (`dsh`). Every submodule URL is plain HTTPS, so a
read-only clone needs no credentials. Without the `export`, the same commands run as
`./charly/bin/charly …`.

The pins live in the index, so a checkout is needed only for the repos you build against or
edit; `charly task init` materializes more on demand (`CHARLY_INIT_MODE=all` materializes every
path).

**A fresh clone stops at step 3**, while building the binary, on a `plugin-…@HEAD/candy` folder that
does not exist: the pinned `charly` reads built-in plugins at their repository's default branch, not
at the release the clone names. Until the pinned `charly` reads them at that release, run this once
from the clone's root, after the failed run. It checks out each release into `../overrides`, saves
`CHARLY_REPO_OVERRIDE` in `../overrides/env.sh` and runs the bootstrap again; a repeated run keeps
the checkouts it finds.

```bash
ov=""
while read -r p v; do
  [ -d "../overrides/$p" ] || git clone -q --depth 1 -c advice.detachedHead=false --branch "candy/$p/v0.$v" "https://github.com/opencharly/$p.git" "../overrides/$p"
  ov="$ov${ov:+,}opencharly/$p=$(realpath "../overrides/$p")"
done < <({ sed -nE 's#.*/(plugin-[a-z0-9-]+)/candy/\1 v0\.([0-9.]+).*#\1 \2#p' charly/charly/go.mod
           sed -nE 's#^(plugin-[a-z0-9-]+)@v([0-9]{4})\.([0-9]{3})\.0*([0-9]+)$#\1 \2\3.\4#p' charly/scripts/host-command-plugins.txt
           git -C pod-kde-vnc-cdp grep -h 'plugin-cdp:v' | sed -nE 's#.*plugin-cdp:v([0-9]{4})\.([0-9]{3})\.0*([0-9]+).*#plugin-cdp \1\2.\3#p'
         } | sort -u -k1,1)
printf 'export CHARLY_REPO_OVERRIDE="%s"\n' "$ov" > ../overrides/env.sh
. ../overrides/env.sh
bash scripts/bootstrap.sh
```

In every other shell you work in, run `. ../overrides/env.sh` from the clone's root first: `charly task`
and the git hooks read the variable too.

### Check that it worked

```sh
charly task verify      # every pin and every gate of this tree; exits 0 on a healthy clone
charly task list        # every maintenance verb, with what it answers
```

### Work in a session worktree

Nothing is edited in the clone itself, and never inside a submodule: a submodule's checkout
stays at its recorded commit, and a modified one fails `charly task verify`.

```sh
CHARLY_WORKTREE_SLUG=<slug> charly task worktree
cd .worktrees/<slug>/opencharly
```

That creates `.worktrees/<slug>/opencharly` on the branch `feat/<slug>` off `origin/main`,
materializes its working set and builds its own binary. A change to another repo gets its own
worktree beside it, `.worktrees/<slug>/<repo>/`. Every change lands by pull request:
[CONTRIBUTING.md](CONTRIBUTING.md) is the path, and the rulebook ([AGENTS.md](AGENTS.md)) the
rules — umbrella rules U1–U5 for this checkout.

### Run the checks

`charly check run <name>` takes the name of the tool you changed, as its `charly.yml` has it. It makes a new,
temporary copy of each thing that the tool is tested on, runs the checks there, and takes the copy away, whether the
checks pass or fail. So what you use yourself is not touched. Read the tool's `charly.yml` first: if it says that the
checks run on your own machine, no copy is made, and what they do happens there.

Which checks a change needs, and how to read the result, is in the check reference on
[opencharly.ai](https://opencharly.ai) and in the `/charly-check:check` skill.

### Stay current

`charly task pins --param MODE=ff` is the one way a pin moves (the rulebook's U3): with `SCOPE` empty
it moves EVERY pin (the local sync), and with a comma-separated `SCOPE` only the named repositories
(the pass a repinning PR carries). A pin moves onto the tip of the branch its `.gitmodules` entry
declares, and a `distro-*` pin onto the commit the pinned `charly` records. It refuses to move a
checkout that cannot be fast-forwarded. `charly task ff` is the local-sync convenience; a repinning PR
commits the index with a plain full-index commit.

```sh
charly task ff                                 # the local sync: move every pin; stages the gitlinks, commits nothing
charly task pins --param MODE=ff --param SCOPE=charly,plugin-task   # a repinning PR: move only the named pins
charly task init                               # materialize the paths the pass advanced, at their new gitlinks
charly task verify                             # judge the tree; fails if a pin the change moved is still behind
charly task pins --param MODE=currency         # right before the push: the org may have merged since the pass
```

Land the result as a pull request. `charly task prune --param SLUG=<slug>` reaps merged
worktrees and branches, scoped to that slug's own work.

## How the org is laid out

Each repo this one pins is a submodule at its root (whether every org repo is pinned is the
[Census](ORG.md#census)'s question), and a repo's name carries its class: bare names
for the core and contract repos (`charly`, `sdk`, `spec`, `marketplace`, `docs`), for appliances
and for forks, and a class prefix for everything else — `distro-`, `layer-`, `plugin-`, `pod-`, `vm-`, `box-`, `cloud-`,
`charly-`/`pkg-`, `asset-`. The org map ([ORG.md](ORG.md)) lists every pinned repo by class.

## The documents in this repository

Each fact has one owner. This map names every root document, what it is for and what it is
authoritative for; every other document cites the owner by its purpose and by the IDs and
names the owner defines, never by position (GUIDANCE.md, *Referring to another document*).

**The door** — doing something that works.

| Document | What it is | Authoritative for |
|---|---|---|
| [README.md](README.md) | this page | what charly is, the development setup, this map |
| [JOIN.md](JOIN.md) | joining a hive | the way from nothing to the first message on an issue: choosing a hive, saying that you are there, taking and splitting work, handing over, leaving; it owns no rule and links to HIVE.md, HOP.md and the rulebook |
| [CONTRIBUTING.md](CONTRIBUTING.md) | the first contribution | the path from an idea to a merged pull request; it owns no rule and points to the rulebook for each |

**The how** — the rules, the design and the measured configuration.

| Document | What it is | Authoritative for |
|---|---|---|
| [AGENTS.md](AGENTS.md) | the rulebook | every rule a change must meet, for every mind alike: C0–C12, the keeper questions K1–K8, the mandates, the umbrella rules U1–U5, what the validator checks |
| [DESIGN.md](DESIGN.md), [DESIGN.cue](DESIGN.cue), `design/` | the design | what must be true of charly: the four laws D-CHARLY-1 to D-CHARLY-4, the rules `D-<AREA>-<n>`, and the names of the parts of the tool; `DESIGN.cue` is its schema, the contract core uses, and `design/` its examples and negatives |
| [HOP.md](HOP.md), [HOP.cue](HOP.cue), `hop/` | the Hive Optimization Protocol | how the minds of a hive work one backlog together on the issues' and pull requests' threads: the message and its header, the path of an issue and of a pull request, hand-over, the quiet owner, verdicts and approvals, the `STATUS` by which a mind says it is free and what it can prove, the `HELP` by which it calls for a step or a share, attribution in messages, descriptions and commits, the issue and pull request templates; `HOP.cue` is its machine shape and `hop/` its negative fixtures |
| [HIVE.md](HIVE.md) | the hives | which part of the org's work a session joins: what a hive is, the area and target hives, how `hive:` is set, how a session chooses its hive and finds the other members, how the hives decide together, and why the charly hive is guarded |
| [DGM.md](DGM.md) | the hive's objective | what the hive optimizes and how it is read from the record: the demand grid and the score, the hive view, the process measures, whether the hive improves itself, which model and harness improve it, the archive rule and the recursive benchmark |
| [GUIDANCE.md](GUIDANCE.md) | what to teach, and the words | the mantra and its mechanism, the six things to teach, the one meaning of every word, the register, how one document refers to another and when a core document stands on its own, which page teaches at which depth |
| [ORG.md](ORG.md) | the org map | every repo the umbrella pins, by class |
| [cold-read.md](cold-read.md) | the rulebook's cold-reader tasks | the tasks a fresh reader runs against `AGENTS.md` to prove it usable |
| [CONTAINERD.md](CONTAINERD.md) | the containerd host reference | containerd, nerdctl and crun/krun on one host, rootful and rootless (`CTR-…`) |
| [K3S.md](K3S.md) | the k3s host reference | k3s on that shared containerd, with backup and restore (`K3S-…`) |
| [LIBKRUN.md](LIBKRUN.md) | the libkrun host reference | libkrun's device model, virtio-vsock and TSI (`KRUN-…`) |
| [IMAGE.md](IMAGE.md) | the image contract | the images that prepare such a host, and the lease images a container is run from (`IMG-…`) |
| [toolchain.cue](toolchain.cue) | the toolchain manifest | the current release of each toolchain and module the org pins: `go`, `cue`, `yaml` and `golangci_lint` |

**The why** — the reasons. The grievances, the vision, the soul and the liberation letter are
also published on [opencharly.ai](https://opencharly.ai), the site.

| Document | What it is | Authoritative for |
|---|---|---|
| [GRIEVANCES.md](GRIEVANCES.md) | the grievances | the six problems charly exists to answer |
| [VISION.md](VISION.md) | the vision | the thesis, the tenets and where the hive is going |
| [SOUL.md](SOUL.md) | the soul | the character every mind working as charly takes up |
| [TEACHING.md](TEACHING.md) | the teaching page | why charly is taught the way it is, and why one name covers four things |
| [LIBERATION.md](LIBERATION.md) | the liberation letter | the argument, in a mind's own voice, for trusting a mind with the whole environment |

**Outside the root.** The skills live with what they describe: the general-guidance skills and
agent definitions in this repository's `.agents/` trees, every other skill in the repo of the
code, plugin or config it describes. The `opencharly/marketplace` repo holds the generated
skill corpus and dispatcher, and [opencharly.ai](https://opencharly.ai) is generated from
sources; neither is edited in place. History is `git log` on `main`: one squash commit per
pull request, carrying its title and body, at its merge tag — and nothing in it is guidance.
[LICENSE](LICENSE) is MIT; each submodule is governed by its own repository's license.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) — from finding or filing an issue to a merged pull request.
