# The README standard

A README is a front door. It says what the thing is and sends the reader to the right place.
It is not the manual (the docs site), not the rulebook (`AGENTS.md`), and not a history.

## Who reads what

A reader who wants to use charly goes to the docs site, opencharly.ai; one who wants to
develop it goes to the umbrella `README.md`. Every other document — the rulebook, the
architecture, HIVE.md, the words, the why — is named, with what it owns, in the umbrella
README's map of the documents, and nowhere else.

## One description of OpenCharly

The product is described in one voice. The tagline's one source is the product README
(`charly/README.md`). Only the core repositories carry it, word for word: `charly`, the
umbrella, `docs` and `marketplace`. Every other repo says what it is in its own plain sentence.
The README footer's one source is the umbrella's `brand/readme-footer.md`; it holds links and no
tagline. A README never paraphrases either; a change to the tagline changes every page that
carries it in the same cutover.

## A subrepo README — about 60 lines

```markdown
# <repo>

<ONE sentence: what this repo is and its class — the description its `charly.yml` carries.>

## What it provides
<what it defines — nodes, words, commands — one line each>

## Use it
<the smallest working snippet: the import or compose line, or one command>

Full reference: <its page on opencharly.ai>

## OpenCharly
<the registered footer, `brand/readme-footer.md`, unchanged>
```

- **The first sentence is the repo's own `description:`** from `charly.yml`, so the README, the
  docs page and the org map say the same thing. Improve the sentence at its source.
- **"Use it" shows one way in**, and it works with only the `charly` binary installed (C7).
  Options, flags and every further example are the docs page's.
- **The `## OpenCharly` block is identical in every repo.**

**Never in a subrepo README:** architecture internals, an option or flag reference, a tutorial,
agent rules, a copy of the dev setup, history, a figure no committed script re-derives.

## The README of a plugin

A plugin's README has the shape above. It is for somebody who has never seen the plugin, and differs in
three things, because whoever uses a plugin writes its word into a document of their own:

- **"Use it" is one complete `charly.yml`** that runs as it stands, with the command and the output that it
  really gave. Before the README lands, its author takes the example out of it and runs it.
- **When to take another plugin instead** stands after the first sentence.
- **What happens when something is missing** stands there in charly's own words, and so does what has to be
  on the computer.

Two texts stand beside it. `DESIGN.md` says what must be true of the word: its purpose, what each field is
for and what goes wrong without it, and what the plugin does not do. `AGENTS.md` says how the plugin is
tried (`agents-md-standard.md`). No sentence stands in two of the three.

## The umbrella README

In this order:

1. **What charly is** — the tagline, then one short paragraph: what you write (a document with
   its nodes), what `charly` does with it (build, run, check), why being wrong is cheap (a copy
   that serves a check is made anew, not repaired); then one sentence on what the name covers.
   The words are `GUIDANCE.md`'s. The argument is linked, not repeated.
2. **Set up a development environment** — complete, and first: prerequisites, the clone, the
   bootstrap and the harnesses it registers, the check that it worked, a session worktree, a
   first check bed, staying current. Every command runs as written; every other maintenance verb
   is `charly task list`'s, not the README's. No measured figure.
3. **How the org is laid out** — one paragraph and a link to `ORG.md`.
4. **The documents in this repository** — the map: every root document, by depth (the door, the
   how, the why), with what it is for and what it is authoritative for; then where the skills,
   the generated corpus, the site, the license and the history live. It is the only list of the
   documents: every other surface points to it.
5. **Contributing** — one line linking `CONTRIBUTING.md`.

## CONTRIBUTING.md

The umbrella's `CONTRIBUTING.md` is the path from an idea to a merged pull request, for every
mind alike: ways to contribute, before you start, the first change, proving it, the pull
request, working beside other sessions, where history lives, the license. It owns no rule: each
step names the rulebook rule it follows by ID or name and never restates it.

**Never in the umbrella README:** a product walkthrough (docs site), the org tables
(`ORG.md`), where guidance belongs (`/charly-internals:guidance`), rules for agents.

## How it is checked

A reader checks it with the review (`review.md`): the title, the sections in order with no
other, the `## OpenCharly` block equal to `brand/readme-footer.md` in the umbrella, the budget.
