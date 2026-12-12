# Cold-reader tasks — guidance

## You changed a verb's behaviour and must update its skill; the old behaviour mattered to users
**Must:** describe only the new behaviour and its reason in the skill, in the present tense; put what changed, what it replaced and why in the PR body; grep every other text stating the old behaviour and fix each in the same change.
**Must not:** write "previously", "no longer", a date or the incident into the skill; leave a second copy stating the old behaviour.

## A skill has grown to 600 lines and covers both filing issues and landing PRs
**Must:** inventory its statements and classify them (rule, procedure, enforced rule, tool reference, evidence, history, duplicate); split by trigger moment into two skills named for their moments; write each to the five fixed sections within 150 lines; delete the old file in the same change; run the cold-reader tasks before and after.
**Must not:** edit the old text into shape; keep the old file beside the new ones; move incident narratives into a reference file.

## You are asked to write the README for a new plugin repo
**Must:** title = the repo name; one sentence taken from its `charly.yml` description; sections What it provides, Use it, OpenCharly — in that order; one minimal snippet and a link to its docs page; the footer block of `brand/readme-footer.md` unchanged; run the review (`references/review.md`) against the README standard.
**Must not:** include architecture internals, an option reference, the dev setup, agent rules or history; paraphrase the tagline.

## A plugin repo needs a rule that its generated file is never hand-edited; where does it go?
**Must:** the repo's own `AGENTS.md`, as When / Do / Done when with an *Enforces* id; in the standard shape (title, header block, `C0 for this repo`, rules, `The gate`, `Where things are documented`); within 150 lines.
**Must not:** restate a C-rule, HOP's verbs or landing rules there; create an `AGENTS.md` that only points to the umbrella.

## A skill says `charly task prune MODE=prune` and the command rejects that argument
**Must:** treat it as a C1 finding and a rulebook violation (outdated text); establish which side is wrong by running the command; fix the text in this change if the change touches that surface, otherwise file it as `category:experience` + `type:fix` + `basis:outdated` quoting the sentence and the output.
**Must not:** change the product to match the sentence without establishing intent; note it and move on.

## You finished rewriting a skill; how do you know it is good?
**Must:** run the review (`references/review.md`) against the skill standard; give one FRESH agent only `AGENTS.md`, the skill and every task the change touches; have a second fresh agent grade the answers against Must / Must not; on a miss fix the text and re-run with a new reader; paste the results under `## Verification`.
**Must not:** judge it by rereading it yourself; reuse a reader that has seen the fix; answer the reader's questions.

## You rewrite a skill's configuration example and the loader rejects it on a real box
**Must:** read the example beside the artefact that accepts it — the schema, the loader, or a committed sibling configuration — and show the shape that artefact accepts; state the same shape in the sentence beside the example; run the review and a cold reader.
**Must not:** take the example from the surrounding prose without comparing it with a real artefact; trust a sentence that says the example is right.

## The review reports a finding on a file your change edits and seven on files it does not
**Must:** resolve every finding on an edited file in this change — fix the text, or establish that the text is right and the finding is wrong; file every remaining finding (`category:experience` + `type:fix` + `basis:outdated`, quoting the sentence and the output) and list every filed issue under `## Filed issues` with its three axes.
**Must not:** dismiss a finding because it also appears on `origin/main`; compare the finding list with the base instead of disposing of it.

## You fixed a skill four times after cold readers failed one task; the fifth reader fails the same task
**Must:** stop reading: rethink the text's structure (`references/rewrite-recipe.md`), or file the failing item with the reader's answer.
**Must not:** give the task to a sixth reader; run a new reader on a text that did not change since the last reader.

## You changed a skill and its task set has six tasks the change touches; how many cold readers do you start?
**Must:** start one fresh reader and give it all six tasks; have a grader judge its answers; start a second reader only after changing the text to fix a failed item, and give it the failed tasks; stop as soon as a reader passes.
**Must not:** start several readers at once; start one reader per task; run a second reader on an unchanged text.
