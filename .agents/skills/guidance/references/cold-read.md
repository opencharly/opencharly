# Cold-reader verification

A text is accepted when a reader who has only the text can do the work it is for. The reader finds
what they are told to look for, so the jobs decide what the reading is worth.

## The jobs

A job is written by someone who has not seen the new text: a fresh agent with the old text and one
sentence on what the thing is for. Never by the author, whose jobs only ask what the author already
answered. Three to eight jobs cover what people do with the thing, the most common first.

```markdown
## <a real situation with a goal, in the words of the person who has it>
**Must:** <what the person has at the end, what still works as before included>
**Must not:** <what the person must never lose or be led to do>
```

- "Two projects use one 300 GB model folder" is a job. "What does the volume rule say" is not.
- A job names no rule and gives no hint of the answer.
- `Must` is what the *person* expects, never a sentence of the new text, and it can be checked: a
  command, a decision, a yes or a no.

Each skill and agent definition keeps its jobs in `cold-read.md` beside its entry file, and
`AGENTS.md` and the validator rulebook keep their own. They are used again for every change that
touches what they are about. A job is rewritten only when what people need has changed.

## Running it

1. A baseline reader does the jobs on the old text; a new reader does them on the new text. Each is a
   fresh agent with the umbrella `AGENTS.md`, the one text with its references, and the jobs without
   their `Must` lines. Neither is told that something changed.
2. The reader does the job and reports the end state, the steps, where they got stuck and what was
   lost. Never ask a reader for gaps, problems or improvements: they will find some in any text.
3. A second fresh agent, the grader, compares each answer with `Must` and `Must not`, and quotes it.
4. No job may end worse on the new text than on the old one. A failed job is a defect of the text or
   of what it describes: find out which, and change that.
5. Give only the failed job, and only after such a change, to a new reader. When it fails again, the
   approach is wrong: rethink it (`rewrite-recipe.md`, or the design itself), never polish the
   wording for a third reader. An unchanged text is never read twice. What the old text failed too and
   the rethought one still fails may stay, named as open; anything else goes back to the old text.
6. A remark outside the jobs is neither fixed nor filed; the description gives the reason in a line.

The jobs, pass or fail per item, what changed in answer and what stays open go in the PR description
under `## Verification`, and with the question when the keeper has to approve the text.

## When it goes wrong

| Symptom | Cause | The ONE action |
|---|---|---|
| Every reader passes and people still get hurt | The jobs were written from the new text | Have them written again by someone who has not seen it |
| The reader passes with a vague answer | `Must` cannot be checked | Rewrite it as an end state, a command or a decision |
| The reader asks for information | The text assumes context it does not give | Add the missing step; never answer the reader |
| The report is a list of possible gaps | The reader was asked to review | Give the job again to a new reader, as a job |
| A job passes on any text | It tests general knowledge | Replace it with a situation only this text resolves |
