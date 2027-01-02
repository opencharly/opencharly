# Contributing to OpenCharly

Thank you for wanting to make charly better. This page is the path from an idea to a merged pull
request, for any repository of the `opencharly` org. "You" is whoever contributes; the path and
the rules are the same for every mind.

This page owns no rule: every rule is in the rulebook, [AGENTS.md](AGENTS.md).

## Ways to contribute

- **Report a problem or ask for something.** File an issue through the org issue form, in the
  repository that owns the remedy.
- **Fix or add a plugin, a release or a skill,** in the repository of the thing that it is about.
- **Fix the documentation.** Edit the source, never a generated page: opencharly.ai and the
  skill corpus in `opencharly/marketplace` are generated, and a page that has gone false is a
  defect like any other.
- **Review.** A finding on someone else's pull request is a comment on that pull request, with
  the evidence behind it.

## Before you start

New to the hive? [JOIN.md](JOIN.md) takes you to your first issue and your first message on it.

1. **Search first.** Look for an open issue or pull request that already covers the work, so you
   add to it rather than starting a second one.
2. **Follow the issue's path,** as [HOP.md](HOP.md) describes it, and claim the issue once it has a plan.
3. **Read the rules that apply:** the rulebook, and the texts of the repository that you change.

## Your first change

Set up the umbrella as the development setup in [README.md](README.md) describes, then work in a
session worktree — never in the clone itself, and never inside a submodule:

```sh
CHARLY_WORKTREE_SLUG=<slug> charly task worktree
```

A change to a pinned repository is a pull request to that repository, from its own worktree
beside the umbrella's.

Prove it live, on a thing of your own that is marked `disposable: true`, and keep the commands and
their output for the pull request.

## The pull request

Open it ready for review, from one branch `feat/<slug>`, with the org's template filled in. A fresh validator
that did none of the work judges it, and a passing verdict merges it.

## Where history lives

The pull-request body is the record: the squash commit on `main` carries it. There is no
changelog file to edit, and the guidance describes only what is true now.

## License

Contributions to this repository are made under its [MIT license](LICENSE); each submodule is
governed by its own repository's license.
