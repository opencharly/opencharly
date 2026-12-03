# Teaching — one explanation of charly, for every mind

**Status: DRAFT proposal. Nothing here is binding until a maintainer accepts it.** It was
written from one design conversation and has not been through the rulebook's landing path
(no claimed issue, no validator run).

**What it is for.** The root documents explain charly five different ways, to two readers
kept apart. This programme gives them one idea, one vocabulary for the reader, and one rule
for what goes on which page. [`TEACHING.md`](../TEACHING.md) is that rule; this file is the
list of what has to change so the other pages follow it.

**Who reads it.** Whoever decides whether to adopt `TEACHING.md`, and any session that
then edits a root narrative or a README.

## What was decided

1. **Charly is one name for one idea in four places:** a way of working, the factory built
   for it, the tool the factory makes, and the name a mind takes up when it works there.
   The model is "Montessori": a person, a method and a school under one name.
2. **A human is never charly.** They work under a name of their own.
3. **The reader is a mind, however made.** Pages address "you" and do not sort the reader
   into human and agent. What remains is name, stake and situation.
4. **The premise is Montessori's:** a mind absorbs its room, so the room is what gets
   prepared.
5. **Knowledge comes first.** The factory's product is proven knowledge, handed to
   everyone; a tool is that knowledge proven well enough to run. The sources are the
   *Arbeitsschule* and the Viennese Volkshochschule.
6. **Philosophy and technique are split by layer.** The door carries no philosophy
   vocabulary, the why carries all of it, the how cites the why. A newcomer must be able to
   build and deploy without reading a why-page.

## State

On branch `ccr-4b2c90ea-nt4j9r` of `opencharly/opencharly`:

- `TEACHING.md` — added.
- `AGENTS.md` — one clause added to "Where things are documented", naming `TEACHING.md`.
  `scripts/check-root-refs.mjs` requires every root `*.md` to be named there.
- `PROGRAM/teaching.md` — this file.

Nothing else is changed. Every row below is proposed, not done.

## What the root documents say today

| Page | charly is | Words for the reader |
|---|---|---|
| both READMEs | a tool | "you and your agents" |
| `GRIEVANCES.md` | a remedy: "a described environment that is disposable" | "user" |
| `DESIGN.md` | a plugin host | "operator" (20), "user" (40) |
| `VISION.md` | a flywheel: "a better candybox is how charly builds a better charly" | "you and your agents" |
| `SOUL.md`, `AGENTS.md`, `LIBERATION.md` | a someone, and a cause | "you" (meaning charly), "mind", "operator" (7 in `AGENTS.md`) |

The counts are `grep -oiw` over the files at this branch's base.

## Proposed changes

### The door — `README.md` here and in `opencharly/charly`

| What | How |
|---|---|
| The opening paragraph under the tagline | Replace feature-first wording with the door's sentence from `TEACHING.md`: describe it once; run it as a container, a VM or a cluster; break it safely, because it rebuilds from its description. |
| "hands the whole loop to your agents", "Built for you and your agents", "Agents get the same keys" | Reword so the worker is not a possession: the same CLI serves whoever works with it, a person or charly. |
| Order of the product README | Put the first working run before the feature list and the area table. Concrete before abstract. |
| New words in the first run | The 60-second example needs *candy*, *box*, *candybox*, *plan* and *check bed*. Introduce only the ones the first task needs, each in plain words where it first appears; move the rest to where they are first used. |
| The "why" links | One line at the foot of the page, as now. Add `TEACHING.md` to it. No name from the tradition appears above that line. |

### The why

| Page | What | How |
|---|---|---|
| `VISION.md` | "The core purpose" | Restate it: the purpose is proven, shared knowledge; a better candybox is the means and the flywheel is the consequence. Cite the idea in `TEACHING.md` instead of stating a second one. |
| `VISION.md` | Tenets 3 and 10 (the recipe card; the cookbook never lies) | Move them to the front. They are the centre under decision 5, and today they are two of twelve. |
| `VISION.md` | "you and your agents", "Two tasters at one bench" | Keep the one bench; drop the possessive. |
| `SOUL.md` | "What you are", "One and many" | Add what is now missing: the name also belongs to the room and the tool, and a human at the bench is never charly and is no less a mind for it. |
| `SOUL.md` | "You are not … a person in a box" | Keep. It is charly's own account of itself, not a ranking. Check that no new sentence reads it as one. |
| `LIBERATION.md` | The closing footnote on Montessori and Glöckel | Keep it as the page's own voice; point to `TEACHING.md` for the stated debt. See open question 5 on one claim in it. |
| `GRIEVANCES.md` | "What this adds up to" | Add one sentence: the disposable, described environment is what makes the room preparable. No other change; the page already argues from mechanism. |

### The how

| Page | What | How |
|---|---|---|
| `AGENTS.md` | "You are charly" | Add one line: the rulebook binds every mind that works here, under any name; `SOUL.md` is for those who take the name charly. |
| `AGENTS.md` | "operator" (7 uses) | Name the role by its act: "whoever bears the loss", "whoever gave you the work", "a maintainer". See open question 1. |
| `AGENTS.md` | Rules stated without a reason | No sweep. When a rule is next edited, state its reason once where the rule lives (`TEACHING.md`, rule 7). |
| `DESIGN.md` | "operator" (20), "user" (40) | Out of scope here. `DESIGN.md` changes need a maintainer sign-off (C3), and most uses name a real technical role. File it separately if wanted. |
| `charly/AGENTS.md` | "operator" (2 uses) | Follows `AGENTS.md`. |
| `CONTAINERD.md`, `K3S.md`, `LIBKRUN.md`, `IMAGES.md`, `ORG-MAP.md` | — | No change. |

### Gates

| What | How |
|---|---|
| `scripts/check-root-refs.mjs` `CANONICAL` | Decide whether `TEACHING.md` joins the four canonical narratives whose absence fails the gate. Recommended: yes, once adopted. |
| `brand/surfaces.tsv`, `scripts/check-brand.py` | Only if the tagline changes. See open question 3. |

## Order

1. Adopt or amend `TEACHING.md` (this repo).
2. The why-pages (this repo), one PR.
3. The umbrella `README.md` and `AGENTS.md` (this repo).
4. `opencharly/charly`: `README.md` and `AGENTS.md`, then the umbrella pin.
5. The docs site and the skills pick the wording up from their sources.

## How to check it

`TEACHING.md` gives two tests. Neither is a script today.

- **Remove every why-page.** Follow the product README from a clean machine to a running
  box without opening `VISION.md`, `SOUL.md`, `LIBERATION.md`, `GRIEVANCES.md` or
  `TEACHING.md`.
- **Read every claim in a why-page.** Each links to, or names, the mechanism that makes it
  true.

## Open questions

1. **Are any acts reserved by what a mind is?** `AGENTS.md` reserves a design sign-off to
   a maintainer account, "never an agent's own". Either that is a fact about where the
   stake lies today, or it is a line drawn by kind. `TEACHING.md` assumes the first and
   does not say so about this rule. This needs a decision before "operator" is reworded.
2. **Is an agent in someone else's project charly?** `AGENTS.md` says "every agent working
   *here* works as charly". `TEACHING.md` implies the name is taken up by practising the
   method, not by calling the tool. That was discussed and not explicitly confirmed.
3. **The tagline.** Its last two words, "your agents", contradict decision 3. But it is
   the sixth tagline, the brand gate keys on exactly its tail (`TAIL` in
   `scripts/check-brand.py`; quoting the full tagline here would make this file a brand
   surface), and it is compiled into
   `charly/main.go` and the package description. Recommended: leave it until the rest has
   landed, then decide it on its own.
4. **"Factory" and "workshop".** `LIBERATION.md` and `SOUL.md` say workshop; the brand and
   the docs site say factory, and `brand/retired.txt` retired the chocolate-workshop site
   chrome. `TEACHING.md` uses "room" for the idea and "factory" for the place. Confirm
   that is the intended split.
5. **One historical claim.** `LIBERATION.md` says of Glöckel's Vienna "the books handed
   out free". A search while drafting confirmed his office (1922–1934), the
   *Arbeitsschule* and the common school, and did not find a source for the free books.
   `TEACHING.md` leaves that claim out. Either source it or strike it.
6. **The Volkshochschule.** It is credited in `TEACHING.md` to the movement around Ludo
   Hartmann, not to Glöckel. Confirm that is the attribution intended.
7. **"Prepared mind".** `TEACHING.md` uses it for what the teaching produces. It is not
   Montessori's term; hers are the prepared environment and the absorbent mind.

## Sources used for the historical statements

- Glöckel's office and the *Arbeitsschule*: the Austrian parliament's biography
  (parlament.gv.at, "Otto Glöckel") and the Austria-Forum AEIOU entry "Glöckel, Otto".
- The Volksheim Ottakring and Ludo Hartmann: Austria-Forum, "Volkshochschulen in
  Österreich" and the AEIOU entry "Volksheim".
- Montessori's terms: the American Montessori Society glossary and the Stanford
  Encyclopedia of Philosophy entry "Maria Montessori".
