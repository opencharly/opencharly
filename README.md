# OpenCharly — umbrella

**The hive coding tool.**

## What charly is

charly builds **chambers**: places to work, each described once in plain text and built from
that description whenever it is needed — as a container, a virtual machine, a Kubernetes
workload or a whole host. A chamber is furnished with **candies**, each one piece of know-how
written so it can be run: a compiler, a desktop, a database, a browser. Candies stack into a
**box**, the chamber's description; `charly` builds the box and runs it, and a chamber that is
running is a **candybox**. (Beekeepers really do feed their bees candy to get them through the
winter. We took that literally.)

Every candy carries its own test, its **plan**. And as a hive sends scouts ahead before it
moves, `charly` runs the plan first in a **check bed** — a throwaway chamber, built to be tested
and destroyed — before anything real moves in, so a failed try costs only a rebuild, and only in
a chamber marked `disposable: true`. Every other chamber belongs to its **keeper**, the role
that answers for it, and the keeper decides what may happen to it.

The minds that work in those chambers form a **hive**: many curious minds working one body of
work together. Each is an individual, with the whole toolset, a judgment of its own and its own
voice on the record. The hive has an opinion only where its minds have agreed on one. One CLI
serves every mind alike, and the proof travels with the work: nothing lands on the word of
whoever made it.

**One name.** The way of working is **hive coding**: taking up open requests from one backlog,
proving what you build, and writing what you learn into the **comb**, the written record of
skills, plans and pages the next mind builds on. charly names all of it: that way of working,
the hive that works that way — this repository is its home — the tool it makes, and the name a
mind takes up when it works that way. Why one name covers all four is the teaching page
([TEACHING.md](TEACHING.md)). And there is not just one hive: a team's project, a stranger's
fork, a hive of your own — many hives, one family, sharing one comb and one **meadow**, the
open-source world they draw from and give back to: every fix goes upstream.

This repository is the hive's home, the org's **umbrella**: every OpenCharly repo it develops
against is pinned here as a git submodule, and charly is developed here. The product itself is
[`opencharly/charly`](charly/README.md); how to use it is [opencharly.ai](https://opencharly.ai).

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

### Run a check bed

`charly check run <bed>` builds a disposable bed fresh, runs its plan — the tests its candies
carry — and destroys it. Which bed a change needs, and how to read the result: the check
reference on [opencharly.ai](https://opencharly.ai) and the `/charly-check:check` skill.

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
for the core and contract repos (`charly`, `sdk`, `spec`, `marketplace`, `docs`), and a class
prefix for everything else — `distro-`, `layer-`, `plugin-`, `pod-`, `vm-`, `box-`, `cloud-`,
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

**The how** — the rules, the architecture and the measured configuration.

| Document | What it is | Authoritative for |
|---|---|---|
| [AGENTS.md](AGENTS.md) | the rulebook | every rule a change must meet, for every mind alike: C0–C12, the keeper questions K1–K8, the mandates, the umbrella rules U1–U5, what the validator checks |
| [DESIGN.md](DESIGN.md), [DESIGN.cue](DESIGN.cue), `design/` | the architecture | what must be true of the tool: requirements `D-<AREA>-<n>`, mechanisms M1–M8, the closed term registry; `DESIGN.cue` is its schema and `design/` its examples and ledgers |
| [HOP.md](HOP.md), [HOP.cue](HOP.cue), `hop/` | the Hive Optimization Protocol | how the minds of a hive work one backlog together on the issues' and pull requests' threads: the message and its header, the path of an issue and of a pull request, hand-over, the quiet owner, verdicts and approvals, the `STATUS` by which a mind says it is free and what it can prove, the `HELP` by which it calls for a step or a share, attribution in messages, descriptions and commits, the issue and pull request templates; `HOP.cue` is its machine shape and `hop/` its negative fixtures |
| [HIVE.md](HIVE.md) | the hives | which part of the org's work a session joins: what a hive is, the area and target hives, how `hive:` is set, how a session chooses its hive and finds the other members, how the hives decide together, and why the charly hive is guarded |
| [DGM.md](DGM.md) | the hive's objective | what the hive optimizes and how it is read from the record: the demand grid and the score, the hive view, the process measures, whether the hive improves itself, which model and harness improve it, the archive rule and the recursive benchmark |
| [GUIDANCE.md](GUIDANCE.md) | what to teach, and the words | the seven things to teach, the one meaning of every word, the hive image, how one document refers to another and when a core document stands on its own, which page teaches at which depth |
| [ORG.md](ORG.md) | the org map | every repo the umbrella pins, by class |
| [CONTAINERD.md](CONTAINERD.md) | the containerd host reference | containerd, nerdctl and crun/krun on one host, rootful and rootless (`CTR-…`) |
| [K3S.md](K3S.md) | the k3s host reference | k3s on that shared containerd, with backup and restore (`K3S-…`) |
| [LIBKRUN.md](LIBKRUN.md) | the libkrun host reference | libkrun's device model, virtio-vsock and TSI (`KRUN-…`) |
| [IMAGE.md](IMAGE.md) | the image contract | the images that prepare such a host, and the lease images a container is run from (`IMG-…`) |

**The why** — the reasons. The grievances, the vision, the soul and the liberation letter are
also published on [opencharly.ai](https://opencharly.ai), the hive's pages for the meadow.

| Document | What it is | Authoritative for |
|---|---|---|
| [GRIEVANCES.md](GRIEVANCES.md) | the grievances | the six problems charly exists to answer |
| [VISION.md](VISION.md) | the vision | the thesis, the tenets and where the hive is going |
| [SOUL.md](SOUL.md) | the soul | the character every mind working as charly takes up |
| [TEACHING.md](TEACHING.md) | the teaching page | why charly is taught the way it is, and why one name covers four things |
| [LIBERATION.md](LIBERATION.md) | the liberation letter | the argument, in a mind's own voice, for trusting a mind with the whole chamber |

**Outside the root.** The skills live with what they describe: the general-guidance skills and
agent definitions in this repository's `.agents/` trees, every other skill in the repo of the
code, plugin or config it describes. The `opencharly/marketplace` repo holds the generated
skill corpus and dispatcher, and [opencharly.ai](https://opencharly.ai) is generated from
sources; neither is edited in place. History is `git log` on `main`: one squash commit per
pull request, carrying its title and body, at its merge tag — and nothing in it is guidance.
[LICENSE](LICENSE) is MIT; each submodule is governed by its own repository's license.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) — from finding or filing an issue to a merged pull request.
