# The README standard

A README is a front door. It says what the thing is and sends the reader to the right place.
It is not the manual (the docs site), not the rulebook (`AGENTS.md`), and not a history.

## Who reads what

| The reader wants to | Goes to |
|---|---|
| use charly | the docs site, opencharly.ai |
| develop charly | the umbrella `README.md` — the dev setup |
| know the rules for a change | the umbrella `AGENTS.md` |
| know why the project exists | `VISION.md`, `GRIEVANCES.md` |
| know the architecture | `DESIGN.md` |

## One description of OpenCharly

The product is described in one voice. The tagline lives once, in the umbrella's
`brand/surfaces.tsv`; every README that carries it is a row there, and
`scripts/check-brand.py` holds each surface to the exact text. A README never paraphrases it.

## A subrepo README — about 60 lines

```markdown
# <repo>

<ONE sentence: what this repo is and its class — the description its `charly.yml` carries.>

## What it provides
<the entities it defines — candies, kinds, verbs, commands — one line each>

## Use it
<the smallest working snippet: the import or compose line, or one command>

Full reference: <its page on opencharly.ai>

## OpenCharly
<the tagline, exactly as registered>

- Documentation: https://opencharly.ai
- Development happens in the [opencharly/opencharly](https://github.com/opencharly/opencharly)
  umbrella: its README is the dev setup, its `AGENTS.md` is the rulebook.
- Issues: file them in this repository, through the org issue form.
```

- **The first sentence is the repo's own `description:`** from `charly.yml`, so the README, the
  docs page and the org map say the same thing. Improve the sentence at its source.
- **"Use it" shows one way in**, and it works with only the `charly` binary installed (C7).
  Options, flags and every further example are the docs page's.
- **The `## OpenCharly` block is identical in every repo.**

**Never in a subrepo README:** architecture internals, an option or flag reference, a tutorial,
agent rules, a copy of the dev setup, history, a figure no committed script re-derives.

## The umbrella README

In this order:

1. **What charly is** — the tagline, then one short paragraph: what you write (candies, boxes),
   what `charly` does with it (build, run, deploy, evaluate), why being wrong is cheap
   (disposable candyboxes). The argument is linked, not repeated.
2. **Set up a charly dev environment** — complete, and first: prerequisites, the clone, the
   bootstrap, the check that it worked, a session worktree, a first check bed, staying current,
   the maintenance verbs, enabling an agent harness. Every command runs as written.
3. **How the org is laid out** — one paragraph and a link to `ORG-MAP.md`.
4. **Where to go next** — the docs site, `AGENTS.md`, `DESIGN.md`, `VISION.md`, `SOUL.md`,
   `CHANGELOG/`.

**Never in the umbrella README:** a product walkthrough (docs site), the org tables
(`ORG-MAP.md`), where guidance belongs (`/charly-internals:guidance`), rules for agents.

## The gate

`node scripts/check-readme-shape.mjs [<repo-root>]`: the sections in order, the first sentence
equal to the `charly.yml` description, the `## OpenCharly` block equal to the registered one,
no forbidden section, the budget.
