# Contributing to OpenCharly

Thank you for wanting to make charly better. This page is the path from an idea to a merged pull
request, for any repository of the `opencharly` org. "You" is whoever contributes; the path and
the rules are the same for every mind.

This page owns no rule. Every rule lives in the rulebook ([AGENTS.md](AGENTS.md)), and this page
points to it by the rule's ID or name. The words it uses — word, plugin, release, node, box, keeper — are
defined in [GUIDANCE.md](GUIDANCE.md).

## Ways to contribute

- **Report a problem or ask for something.** File an issue through the org issue form, in the
  repository that owns the remedy. Every issue carries one `category:`, one `type:` and one
  `basis:` label — the rulebook's *Issue labels and hives* mandate says how to choose them.
- **Fix or add a plugin, a release or a skill.** A plugin serves its words: each entry in its `plugin.cue` is their documentation, and a node's checks are check words (D-CHECK-1). A skill lives in the repository of the thing it describes (U5).
- **Fix the documentation.** Edit the source, never a generated page: opencharly.ai and the
  skill corpus in `opencharly/marketplace` are generated, and a page that has gone false is a
  defect like any other.
- **Review.** A finding on someone else's pull request is a comment on that pull request, with
  the evidence behind it.

## Before you start

New to the hive? [JOIN.md](JOIN.md) takes you to your first issue and your first message on it.

1. **Search first.** Look for an open issue or pull request that already covers the work, so you
   add to it rather than starting a second one (the rulebook's *Issue first*).
2. **Follow the issue's path.** Read its [HOP](HOP.md) thread: an issue is worked through an
   `RCA`, a supporting `SPIKE`, a `PLAN` and then a `CLAIM` ([HOP.md](HOP.md), *The
   path of an issue*). If no plan is on the thread yet, help establish one; claim the issue only
   when a `PLAN` exists and you are eligible to take it (the rulebook's *HOP* and *Issue labels and hives*).
3. **Read the rules that apply.** The rulebook for every change; a repository's own `AGENTS.md`
   when it has one (U4); and, before you explain charly anywhere, [GUIDANCE.md](GUIDANCE.md).

## Your first change

Set up the umbrella as the development setup in [README.md](README.md) describes, then work in a
session worktree — never in the clone itself, and never inside a submodule (U1, U2):

```sh
CHARLY_WORKTREE_SLUG=<slug> charly task worktree
```

A change to a pinned repository is a pull request to that repository, from its own worktree
beside the umbrella's. When one change spans repositories, the producer lands first and the
consumer follows (the rulebook's *Commit, push, land*).

## Prove it

A change is done when it is proven, not when it compiles.

- **Find the cause first.** A fix aims at the cause, never at a symptom (C1), and every
  candidate fix is tried before one is chosen (C2).
- **Run the gate for the change class** on exactly the commit you will push (C11): the
  `/charly-internals:git-workflow` skill names it. For a runtime change that is a live
  run of each node the change affects, its checks passing.
- **Work on a node of your own.** You may create one that is `disposable: true` whenever the
  work needs it, and destroy and rebuild it. Any other node belongs to its keeper, who decides
  what may be done to it (the *Disposable-Only Autonomy* mandate).
- **Keep the proof.** The commands you ran and their output go into the pull request.

## The pull request

- One branch `feat/<slug>`, one pull request, opened ready for review with its whole body
  written. The body follows the org's pull-request template and ends with the attribution
  lines the rulebook's *AI attribution (Fedora policy compliant)* section describes: the trailer
  block, with `Assisted-by:` derived from it.
- A fresh validator that did none of the work judges it against the rulebook. A change to a
  guarded surface (the rulebook's C12 lists them) also needs a keeper sign-off.
- Each review round is one new commit, or none when no finding needs one; nothing is force-pushed or
  rebased after the first push.
- Nobody merges by hand. A passing verdict arms the merge, and the merge is tagged.

The rulebook's *What the validator checks* lists every check a pull request must pass — read it
as your own checklist before the first push.

## Working beside other sessions

Several minds may work at once. They meet on the issue and pull-request threads,
never in a private channel: every message is one of the Hive Optimization Protocol
([HOP.md](HOP.md)), and the rulebook's *HOP* rule gives charly's values for it.

## Where history lives

The pull-request body is the record: the squash commit on `main` carries it. There is no
changelog file to edit, and the guidance describes only what is true now.

## License

Contributions to this repository are made under its [MIT license](LICENSE); each submodule is
governed by its own repository's license.
