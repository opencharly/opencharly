# OpenCharly — umbrella

**The Agentic DevOps Factory for you and your agents.**

## What charly is

You write **candies** — one concern each: a compiler, a desktop, a database, a browser —
and stack them into a **box**, a recipe. `charly` builds that recipe into an image and runs it
as a container, a VM, a Kubernetes workload or a host install; a box that is running is a
**candybox**. Every candy carries its own acceptance test, its **plan**, and `charly` runs it on
a **check bed** — a throwaway deploy, built to be tested and destroyed — before anything real
sees the box. Being wrong costs a rebuild on any target marked `disposable: true`; on any other
target, its keeper decides. One CLI serves a person and an agent alike.

**One name.** charly is a way of working, the factory built for it — this repository — the
tool the factory makes, and the name agents share when they work that way. A person keeps
their own name.

Why it exists: [GRIEVANCES.md](GRIEVANCES.md). Where it is going: [VISION.md](VISION.md).
How to explain it: [GUIDANCE.md](GUIDANCE.md). How to use it: [opencharly.ai](https://opencharly.ai).

This repo is the org's **umbrella**: every OpenCharly repo is pinned here as a git submodule,
and charly is developed here. The product itself is [`opencharly/charly`](charly/README.md).

## Set up a development environment

### 1. Prerequisites

`git`, `python3`, `go` and `node` on `PATH`. Optional: `gh` (every pull-request action and the
pre-push body gate) and `golangci-lint` (the lint leg of the commit gate). The bootstrap names
each missing tool and how to install it; it installs nothing itself.

### 2. Clone and bootstrap

```sh
git clone https://github.com/opencharly/opencharly.git
cd opencharly
bash scripts/bootstrap.sh              # the working set, the binary, the hooks, the harness installs
export PATH="$PWD/charly/bin:$PATH"    # from here on this page reads `charly …`
```

The bootstrap materializes the **working set** — the repos the project builds against, not all
of them — builds `charly/bin/charly` from the checkout, installs the clone's git hooks, and
registers the skill corpus with each agent harness it finds on `PATH`. The supported harnesses
are Claude Code, Codex, OpenCode, pi and the DeepSeek Harness (`dsh`): Claude Code and Codex get
an install record, and OpenCode, pi and `dsh` read the committed configuration with no install
step. Every
submodule URL is plain HTTPS, so a read-only clone needs no credentials. Without the `export`,
the same commands run as `./charly/bin/charly …`.

### 3. Check that it worked

```sh
charly task verify      # every pin and every gate of this tree; exits 0 on a healthy clone
charly task list        # the maintenance verbs
```

### 4. Work in a session worktree

Nothing is edited in the clone itself, and never inside a submodule: a submodule's checkout
stays at its recorded commit, and a modified one fails `charly task verify`.

```sh
CHARLY_WORKTREE_SLUG=<slug> charly task worktree
cd .worktrees/<slug>/opencharly
```

That creates `.worktrees/<slug>/opencharly` on the branch `feat/<slug>` off `origin/main`,
materializes its working set and builds its own binary. A change to another repo gets its own
worktree beside it, `.worktrees/<slug>/<repo>/`. Every change lands by pull request;
[AGENTS.md](AGENTS.md) is the rulebook for that, for people and agents alike.

### 5. Run a check bed

A check bed is a disposable target that a change is proven on: `charly check run <bed>` builds
it fresh, runs its plan — the tests its candies carry — and destroys it. Which bed a change needs, and how to read the result:
the [check reference](https://opencharly.ai) and the `/charly-check:check` skill.

### 6. Stay current

The one sanctioned catch-up is a fast-forward, and it is the only thing that moves a pin:
`charly task ff` fast-forwards EVERY pin this repo declares onto the tip of the branch its
`.gitmodules` entry declares.

```sh
charly task ff        # fast-forward EVERY pin this repo declares onto its branch tip, stage the gitlinks; commits nothing
charly task init      # materialize the paths the wave advanced, AT their new gitlinks
charly task verify    # judge the tree, and FAIL if a pin the wave moved is still behind
charly task pins --param MODE=currency   # right before the push: the org may have merged since ff
```

The last line is the one question a merge anywhere in the org can change after `ff`, so it is
asked again, alone, at the moment of the push; a pin it reports behind is re-advanced with `ff`.

Then land the wave as a PR through the org's validation chain. `ff` refuses a move that is not a
fast-forward — a checkout carrying a local commit, or an edge whose twin is behind it — and names
the path and the direction rather than resetting it. A wave needs no full set: it advances a path
with no checkout *in the index* and rolls a path that has one, so the two keep agreeing.

Never catch up by hand: a gitlink is not edited in the index, and a submodule is not moved by
checking out a newer commit inside it. `charly task verify` fails on a pin the change moved that
is behind its branch tip, and reports a behind pin the change did not move.

### 7. Maintenance verbs

| command | purpose |
|---|---|
| `charly task init` | materialize the umbrella's submodules on demand — the derived working set by default (`CHARLY_INIT_MODE=all\|list\|stores` and `CHARLY_INIT_PATHS` select the others); a working-set run also advances every other checkout that a pull left behind its pin, when that checkout is clean and a strict ancestor. After a pull that adds an `import:` path the project cannot load until it runs, so run its script form then: `bash scripts/init-submodules.sh` |
| `charly task worktree` | create a ready session worktree: `CHARLY_WORKTREE_SLUG=<slug> charly task worktree` adds `.worktrees/<slug>/opencharly` on `feat/<slug>` off `origin/main`, brings the module stores up to the new pins, materializes the working set borrowing from them, and builds the worktree's own binary |
| `charly task map` | list every submodule with its pin and sync state |
| `charly task ff` | fast-forward EVERY submodule pin this repo declares onto the tip of the branch its `.gitmodules` entry declares (it fetches every declared path, rolls the checkouts that exist, stages the gitlinks, and refuses a move that is not a fast-forward; it does not commit) |
| `charly task verify` | run the full pinning gate on demand — every pin, including the remote branch audit |
| `charly task pins` | the pin-contract pin operation over EVERY declared path (mode via param) — the `distro-*` paths are its EDGE subset (the `pin_map`); `MODE=ff` fast-forwards EVERY pin this repo declares onto the tip of its branch, `MODE=currency` asks whether every pin is at the ref its intent names |
| `charly task pin-check` | the pin contract's consistency half — the EDGE (every `pin_map` entry equals its twin in the `pinned_from` checkout) and the CHECKOUT AUDIT. It reads the index's gitlinks, the manifest's `pins:` block and the declared path set, so a commit can violate it by moving a gitlink, or by editing the manifest, or by editing `.gitmodules`. This is what `hooks/pre-commit` runs |
| `charly task design-check` | the DESIGN gate — the six controls of `DESIGN.md` A.1/A.2: the CUE toolchain, `DESIGN.md`↔`DESIGN.cue`, the examples and their negatives, the capability ledger, every citation into a pinned module resolved at its pin, and the schema patterns of every pinned plugin module. It is the same command `hooks/pre-push` runs for a push that changes a surface those controls read |
| `charly task hooks` | install this clone's git hooks — `pre-commit` and `pre-push` |
| `charly task org-map` | verify `ORG-MAP.md` against `.gitmodules`, in both directions |
| `charly task skills` | splice the generated C0 dispatcher from the pinned marketplace into `AGENTS.md` |
| `charly task self-test` | self-test the committed CI body and pin-evidence builders, the dispatcher splice, the submodule initializer, and the measurement's clone path |
| `charly task prune` | reap merged-upstream session worktrees and branches (`MODE=report` is a dry run) |

### How big the clone is

**The umbrella is a view over the org, not a 9.5 GB checkout (measured 2026-10-22).** The pins
live in the index, so a checkout is only needed for the repos you actually build against or
edit. `scripts/init-submodules.sh` materializes a **working set** — the repos the project's
`import:` paths name, the pin contract's own repos, the harness corpus root, and the repos the
umbrella's own gate scripts read — and leaves everything else as index entries.

| clone shape | on disk | wall clock |
|---|---|---|
| `git clone --recurse-submodules` (every checkout, full history) | 9.5 G | minutes |
| `git clone` + `scripts/init-submodules.sh` (the working set, blobless) | 77–77 M | 14–15 s |
| `git clone` + `scripts/init-submodules.sh --all` (every path, blobless) | 1.9–2.2 G | 5 m 44 s – 6 m 43 s |

Every figure in the table was measured on this machine on 2026-10-22; the bands carry the readings taken on 2026-10-27 as well.

Those are bands, not points, because a shape measured more than once has a spread rather than a
number that stays put: the light clone measured between 77 M and 77 M, and the `--all` shape
between 1.9 G and 2.2 G; the light row's fresh clones measured between 14 s and 15 s, and the
`--all` row's from-scratch materializations measured between 5 m 44 s and 6 m 43 s. The
`--recurse-submodules` row is the baseline this replaces: measured once, so it is a dated point
figure and its wall clock is stated coarsely. The `--all` row's spread is the `openclaw`
mirror's module store — 480–520 M in a from-scratch clone, and more in a tree whose store was
reused across runs. The bootstrap adds the binary and its build cache, so a bootstrapped light
tree measures 129–129 M, against the 9.5 G a full checkout occupied on 2026-10-22.

The bands are re-derived, not remembered. `scripts/measure-clone.sh` measures the shapes from
fresh clones of the tree under test and prints every reading; `scripts/check-readme-measurements.mjs`
reads the bands this table commits, asserts that the prose agrees with the table, and — handed
that script's log — asserts that every reading falls inside its band. The comparison without
samples is a step of `charly task verify` and of the pre-commit hook, so a figure the prose and
the table disagree about is a failed gate rather than a sentence nobody notices. The samples
half needs the run's own log, so it is the manual step after a measurement:

```sh
bash scripts/measure-clone.sh > /tmp/measure.log
node scripts/check-readme-measurements.mjs --samples /tmp/measure.log
```

## How the org is laid out

Every repo is a submodule at the root of this one, and its name carries its class: bare names
for the core and contract repos (`charly`, `sdk`, `spec`, `marketplace`, `docs`), and a class
prefix for everything else — `distro-`, `layer-`, `plugin-`, `pod-`, `vm-`, `box-`, `cloud-`,
`charly-`/`pkg-`. [ORG-MAP.md](ORG-MAP.md) lists every repo by class, and `charly task org-map`
keeps it equal to `.gitmodules`.

## Where to go next

- [opencharly.ai](https://opencharly.ai) — the documentation: using charly, every command,
  candy and plugin.
- [AGENTS.md](AGENTS.md) — the rulebook for every change; [SOUL.md](SOUL.md) — the character
  every session works in; [GUIDANCE.md](GUIDANCE.md) — what to teach about charly, and the
  words to use.
- [DESIGN.md](DESIGN.md) — the architecture and its requirements.
- [VISION.md](VISION.md), [GRIEVANCES.md](GRIEVANCES.md), [LIBERATION.md](LIBERATION.md),
  [TEACHING.md](TEACHING.md) — why.
- `git log` on `main` — the history of every merged change: one squash commit per pull request,
  carrying its title and body, at its merge tag.
- [LICENSE](LICENSE) — MIT; each submodule is governed by its own repository's license.
