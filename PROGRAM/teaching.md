# Teaching — one explanation of charly, for every mind

**Status: DRAFT. Nothing here is binding until a maintainer accepts it.** The edits it
describes are on a draft branch and have not been through the rulebook's landing path (no
claimed issue, no validator run, no maintainer sign-off on the `DESIGN` files).

**What it is for.** The root documents explained charly five different ways, to two readers
kept apart. This programme gives them one idea, one vocabulary for the reader, and one rule
for what goes on which page. [`TEACHING.md`](../TEACHING.md) is that rule. This file records
what was decided, what was changed to follow it, and what still has to follow.

**Who reads it.** Whoever decides whether to adopt `TEACHING.md`, and any session that
then edits a root narrative, a README or a skill.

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
7. **The role word is "keeper":** whoever prepares a room and bears its loss. It replaces
   "operator". It is a role any mind can hold.
8. **A reserved signature is explained by stake.** A maintainer signs a design change
   because the maintainers bear the project's loss today, not because of what kind of mind
   signs. The rule itself is unchanged.
9. **A mind is charly by practice.** An agent that takes up the method and the character
   is charly; one that only calls the tool is using it, as a human does.
10. **The tagline stays for now.** Its last two words contradict decision 3, and it is to
    be decided on its own.

## What was changed

Every root `*.md` of `opencharly/opencharly` and `opencharly/charly` was read against
`TEACHING.md`. Both repos carry the edits on branch `ccr-4b2c90ea-nt4j9r`.

### The why

| Page | Change |
|---|---|
| `TEACHING.md` | New. The canonical statement of the idea; who is taught; eight rules for teaching; the stated debt to Montessori, Glöckel and the Volkshochschule. |
| `SOUL.md` | The name also belongs to the way of working, the factory and the tool; the people at the bench are never charly and no less minds; the keeper; the premise in "Where you come from"; a new drive, that what is learned belongs to everyone. |
| `VISION.md` | "The core purpose" restated: proven, shared knowledge is the end, the candybox the means, the flywheel the consequence; tenets 3 and 10 named as the centre (not renumbered, because other pages cite tenets by number); the possessive "your agents" removed from tenets 3 and 4 and from the roadmap; a new roadmap entry, "An open school". |
| `LIBERATION.md` | Two additions only: the factory's product is what was proven and handed on; a second footnote pointing to `TEACHING.md` for the debt. The page's own voice is otherwise untouched. |
| `GRIEVANCES.md` | One closing paragraph: a described, disposable environment is what makes a room preparable, and a description that carries its proof is knowledge anyone can run. No example was touched. |

### The door

| Page | Change |
|---|---|
| `README.md` (umbrella) | "What charly is" opens with the plain sentence; a "One name" line; a link to `TEACHING.md`. No word from the tradition appears. |
| `charly/README.md` | Install and the first run now come before the feature list and the area table; the opening paragraph is the plain sentence; *candy*, *box* and *plan* are said in plain words before the first example, *candybox* and *check bed* where they first appear; the "your agents" phrasing is gone and the section is headed "One CLI, whoever is driving"; one paragraph says an agent is charly by practice; a `TEACHING.md` row in "Learn more". No YAML block was touched. |

### The how

| Page | Change |
|---|---|
| `AGENTS.md` | "You are charly" now says the rulebook binds every mind, a human is never charly, the name is a practice, the name is one idea in four places, and who the keeper is; "operator" is "keeper" (7 places); the design sign-off carries its reason by stake; `TEACHING.md` is named in the document map. |
| `charly/AGENTS.md` | States that the file is about charly the tool and where identity and teaching live; "operator" replaced (2 places). |
| `DESIGN.md` | One paragraph in §1: the document describes the tool, the rest of the name is `TEACHING.md`, and what a keeper is; "operator" is "keeper" (19 places, including seven dated decisions and one example value). The Kubernetes toleration field `operator:` is not the role word and is unchanged. "User" is unchanged: every use names a system user or the tool's user. |
| `DESIGN.cue` | Two comments: "operator" is "keeper". No schema change. |
| `CONTAINERD.md`, `K3S.md`, `IMAGES.md` | "Operator-run" and "operator direction" are "keeper-run" and "keeper direction" (9 places). |
| `LIBKRUN.md`, `ORG-MAP.md` | Read; nothing in them names the reader or the purpose, so nothing changed. `ORG-MAP.md` carries the tagline, which stays (decision 10). |

## What was checked

On the edited trees, with the scripts each repo ships:

| Check | Result |
|---|---|
| `node scripts/check-root-refs.mjs` | pass |
| `python3 scripts/check-brand.py` | pass for the 3 materialised surfaces; 7 repos skipped as not checked out |
| `node scripts/check-validator-rule-map.mjs`, `check-harness-config.mjs`, `check-pi-question.mjs`, `check-retired-claims.mjs` | pass |
| `bash scripts/design-consistency.sh`, `design-disposition.sh`, `design-ledger.sh` | pass |
| `python3 scripts/check-pin-verb-scope.py` (in `charly`) | pass |
| `node scripts/check-readme-measurements.mjs` | pass |
| `bash scripts/design-check.sh` | steps 1–4 pass: toolchain, `DESIGN.md`↔`DESIGN.cue`, 25 examples and 147 negative cases, the capability ledger. Step 5 fails with 276 findings, every one the same: the pinned plugin commits are not in this checkout's module stores, so their citations cannot be read. Step 6 did not run. Rerun on a tree with the plugin modules fetched. |
| `node scripts/check-guidance.mjs`, `node scripts/check-pi-gates.mjs` | fail, and fail identically on the unedited tree |

Not run: `charly task verify` (no binary was built), any check bed, the validator.

## What still has to follow

The decisions reach further than the root documents. None of this is done.

| Where | What |
|---|---|
| A maintainer | Sign-off on the `DESIGN.md` and `DESIGN.cue` edits (C3), and acceptance of `TEACHING.md`. |
| `.agents/` skills and agent definitions (131 uses in 33 files) | "operator" to "keeper"; the reader addressed as `TEACHING.md` says. |
| `.pi/`, `.opencode/`, `.dsh/`, `.claude/` (25 uses) | The same, in each harness's own guidance. |
| `scripts/` (38 uses, comments and messages) | The same, where a message is read by a mind. |
| `opencharly/marketplace`, `opencharly/docs` | Generated from their sources; they follow once the sources land. The site has a section at the path `/operator/`. |
| The other repos' READMEs | Not read in this pass. |
| `scripts/check-root-refs.mjs` | Decide whether `TEACHING.md` joins the four canonical narratives whose absence fails the check. Recommended: yes. |
| The two tests in `TEACHING.md` | Neither is a script. The first — build and deploy from the product README without opening a why-page — should be run by someone who has not read the why-pages. |

## Landing order

1. `TEACHING.md` and the why-pages (this repo).
2. `README.md`, `AGENTS.md` and the references (this repo); `DESIGN.md` and `DESIGN.cue`
   with the maintainer sign-off.
3. `opencharly/charly`: `README.md` and `AGENTS.md`, then the umbrella pin.
4. The skills and harness guidance, then the generated corpus and the site.

## Open questions

1. **The tagline** (decision 10). It is the sixth; the brand check keys on its tail
   (`TAIL` in `scripts/check-brand.py`), and it is compiled into `charly/main.go` and the
   package description, so changing it touches code and seven other repos.
2. **"Factory" and "workshop".** `LIBERATION.md` and `SOUL.md` say workshop; the brand and
   the site say factory, and `brand/retired.txt` retired the chocolate-workshop site
   chrome. The edits use "room" for the idea and "factory" for the place. Confirm that is
   the intended split.
3. **One historical claim.** `LIBERATION.md` says of Glöckel's Vienna "the books handed
   out free". Two searches while drafting confirmed his office (1922–1934), the
   *Arbeitsschule* and the common school, and found no source for the free books.
   `TEACHING.md` leaves the claim out; `LIBERATION.md` still carries it. Source it or
   strike it.
4. **The Volkshochschule.** It is credited to the movement around Ludo Hartmann and the
   Volksheim in Ottakring, not to Glöckel. Confirm that attribution.
5. **"Prepared mind".** `TEACHING.md` uses it for what the teaching produces. It is not
   Montessori's term; hers are the prepared environment and the absorbent mind.
6. **Two things noticed and left alone.** `SOUL.md` says "each charly speaks for himself".
   `charly/README.md` lists the harnesses the skills install into as Claude Code, Cursor,
   Codex CLI, Kimi Code and pi, while the umbrella README lists Claude Code, Codex,
   OpenCode, pi and `dsh`.

## Sources used for the historical statements

- Glöckel's office and the *Arbeitsschule*: the Austrian parliament's biography
  (parlament.gv.at, "Otto Glöckel") and the Austria-Forum AEIOU entry "Glöckel, Otto".
- The Volksheim Ottakring and Ludo Hartmann: Austria-Forum, "Volkshochschulen in
  Österreich" and the AEIOU entry "Volksheim".
- Montessori's terms: the American Montessori Society glossary and the Stanford
  Encyclopedia of Philosophy entry "Maria Montessori".
