# OpenCharly — umbrella

**The hive coding tool.**

**Describe. Build. Prove. Share.**

## What charly is

charly turns one document of a project into the **environment** its nodes describe: the machines,
boxes and nodes the work needs. It plans every change as **actions**, runs them, records what it
made, and checks the result with the **words** it has; it serves you and your hive, the independent
sessions that share one backlog with you. From that one document it makes what the words it names
serve: a container, a virtual machine, a file, a package, a workload in a Kubernetes cluster, or
something on the machine itself.

| Step | How | Why |
|---|---|---|
| **Describe** | You write a **document** `charly.yml`: its `project`, the `use` lines that name its **releases**, and its **nodes**. A node has one **word** with its value, **content** as lists of words, and **checks**; the schema of each word is written in CUE by the plugin that serves it, and the **contract** `DESIGN.cue` holds the shapes of everything that crosses between core, plugins and documents (D-CHARLY-4, D-DOCUMENT-1, D-WORD-1). | Every shape, default, limit, translation, comparison and check is written in CUE once (D-CHARLY-4), so a field that the word does not have is an error at any depth (D-DOCUMENT-2), and core serves no word (D-CHARLY-1). |
| **Build** | Every change is part of a **plan** of a node (D-CHARLY-2): the `plan` of a word is answered by the words it is made of, until only **actions** remain (D-PLAN-2). An action is one word with one input in one place, and a **build** is a plan that answers `build`, whose result has in its `key` everything it is made of, such as the digest of an image and the whole content (D-PLAN-6). | A plan is typed data, and what is shown, what is recorded and what is run is the same plan (D-CHARLY-2). The same content makes an image, a disk or something running, and no word in it can tell which (D-PLAN-6). |
| **Prove** | A **check** is a word with its value that is looked at and must fit: each action is also a check, and what was made is checked as it was written (D-CHECK-1). `is` holds limits in CUE for what `read` answers (D-CHECK-2), `within` looks again until it passes (D-CHECK-3), and the checks of a node pass before anything uses it (D-CHECK-4). A **temporary** **copy** runs a node under another name (`as`) and goes when the command ends (D-CHECK-7, D-CHECK-8). | Nothing but `read` decides whether something worked (D-RUN-3). A copy's data is new and empty (D-CHECK-7), so a failed try costs one rebuild and the node it names stays as it was. |
| **Share** | You publish a **plugin** as a **release**: a CUE module in an ordinary image registry, `<host>/<owner>/<name>`, whose content never changes. A document uses it by changing its `use` or `replace`, and core is not rebuilt, restarted or configured for it (D-PLUGIN-1, D-PLUGIN-2). | Any two releases of one plugin work side by side, on one machine and in one project (D-PLUGIN-1), and each release works with every later core (D-PLUGIN-5). The release that made a thing hands it over to the next one (D-PLUGIN-4). |

```yaml
project: shop
use:                          # a name chosen here: a release, or a document by its path
  pod: oc/pod@v1
  image: oc/image@v1
  file: oc/file@v1
  env: oc/env@v1
default:                      # by word: fields for every node of that word that does not write them
  pod: {run: [sleep, inf]}
provide: {env: {MODE: test}}  # a value for all nodes
node:
  deb:
    image: docker.io/library/debian:trixie-slim
  web:
    pod: {image: deb}         # the one word of this node, with its value
    need: {env: {MODE: {}}}   # a key that every node can have
    file:                     # a word with a list: content
      - {path: /etc/greeting, text: "hello\n"}
    check:                    # words too: something that no action has made
      - file: {path: /etc/debian_version}
        is: 'text: =~"^13"'
```

`pod`, `image`, `file` and `env` are words that plugins serve; core knows none of them (D-CHARLY-1). `web` is a node
whose word `pod` makes a **box** — a node whose inside is closed off from the place where it stands — through an
**engine**, such as `podman` (D-PLACE-4). Its content is a `file` word with a list of values, done inside it, and its
`check` is a **check**: a word with its value that is looked at and must fit; `file` reads `/etc/debian_version` and
fits when the text matches `^13` (D-CHECK-1, D-CHECK-2).

**Core reads documents, asks words, compares, runs and records**: it reads the document,
asks each word through the entry's `plan`, `read` and `run` (D-WORD-2), compares the plan with what
is there, runs only what differs, and records what it made in the state (D-RUN-2, D-STATE-1). A
command is a word that somebody types, served by a plugin like every other word (D-CMD-1); with the
example command `up` from DESIGN.md:

```sh
charly --show up web              # show the plan of web and its actions; changes nothing (D-CMD-5)
charly up web                     # read what is there, run only what differs, record what it made
```

A **temporary** **copy** runs a node under another name (`as`) to try something on it and goes when the command ends,
with data new and empty, so the node it names stays as it was (D-CHECK-7, D-CHECK-8). charly changes only documents,
what core keeps for itself and a place where a person gives a secret, and only as a plan says (D-CHARLY-2, D-STATE-1);
what no document has any more stays until somebody removes it (D-DOCUMENT-15).

**Every word is served by a plugin** (D-CHARLY-1): a folder with a file `plugin.cue`. A **release** is a plugin in one
version, a CUE module in an ordinary image registry that never changes (D-PLUGIN-2); core is not rebuilt, restarted or
configured to use one (D-PLUGIN-1). A word is known by its properties: two words that must be treated differently differ
in a property of the word or in which of the verbs `plan`, `read` and `run` they have, and core holds no list of words
(D-CHARLY-3). **CUE first** (D-CHARLY-4): what CUE can express is written in CUE once, and the **contract** `DESIGN.cue`
holds the shapes of everything that crosses between core, plugins and documents. A new word is a new plugin, and
core stays as it is. The design is [DESIGN.md](DESIGN.md).

**The environment is the security boundary.** Whoever works in one gets the full `charly` CLI. The host is protected by
the environment: a program that a plugin brings runs only in a box and never on the machine itself (D-PLUGIN-7), a
charly in a box reaches only what the box was given (D-PLACE-4), and outside the `read` of its type a secret is only its
mark (D-SECRET-1). Every project, machine and node has a **keeper**, whoever answers for it and bears the loss if it
breaks, and the keeper decides what may happen to it. Whoever works with charly may create a node marked `disposable: true`
and take it away or rebuild it without asking (D-RUN-16).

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

### Run the checks of a node

`charly check run <candy>` builds fresh, runs the checks of the node it names on a temporary copy, which
goes when the command ends whether they pass or fail, and leaves the node itself as it was. Which nodes a
change needs checked, and how to read the result: the check reference on [opencharly.ai](https://opencharly.ai)
and the `/charly-check:check` skill.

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
