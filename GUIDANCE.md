# GUIDANCE.md — what to teach about charly, and in which words

For anyone who explains charly in a README, a page, a skill, an error message or an answer. It defines what to teach, the one meaning of every word, the register, and how one document refers to another.[^owners]

## The mantra

**Describe. Build. Prove. Share.** These are what charly does, in the order it does them. Every page that
explains charly is organized by them, and takes how each step works, and every word for a part of the tool,
from the design.[^owners]

## What to teach

In this order, each something a reader can stop after and still know something true and useful.

1. **What charly does**: one example from a `charly.yml` to its plan, a check and a release.
2. **Why trying is safe**: what a command shows before it changes anything, and a disposable trial.
3. **How a result is proven**: a check that can fail, and a reviewer that did none of the work.
4. **Where security comes from**: the boundary of the environment, and not a smaller toolset.
5. **How a hive works**: the path of one issue from its analysis to its merge.
6. **Who decides**: the keeper, when the rules run out.

The first three are enough to write a project and run it. Show each one first, then explain it.

## The words

One word for one thing, on every page. The design defines the parts of the tool, the Hive Optimization
Protocol its messages and the rulebook the method; every other word is defined here.[^owners]

### Environments

| Word | Means |
|---|---|
| **environment** | what a project describes and charly makes. It is also where a mind works. |
| **prepared environment** | an environment that holds everything the work needs, with visible boundaries and checks that show an error where it was made. The term is Maria Montessori's, for a place arranged so that a child can work in it without being led. |
| **unprepared environment** | one that lacks something the work needs, so that whoever works there has to guess, ask or stop |
| **development environment** | the checkout and the tools for working on charly itself |
| **environment variable** | always written in full |

Write that an environment is *running* where the text contrasts it with its document. It is still the
same word.

### Who is involved

| Word | Means |
|---|---|
| **you** | the reader. A page says once who that is. |
| **mind** | anyone at work here, whatever made them: an individual with a judgment and a voice of its own |
| **agent** | a mind at work in a session, where the session is the point: its slug, its harness, its model |
| **hive** | independent sessions that share one backlog as one record, with one owner for each issue. No session assigns another its work. Say **you and your hive** for the reader and those who work with them. |
| **shared opinion** | what the minds of a hive agreed on, on the record, after everyone asked could object with evidence. HIVE.md, *Deciding together*, says how. It decides nothing for a keeper. |
| **I**, **we** | *I* is the mind that speaks; *we* is the hive, on what its minds agreed on |
| **comrade** | someone who shares your environment. The soul and the liberation letter use it to address another mind. |
| **hive coding** | the way of working: minds in prepared environments take open requests from one backlog, prove what they build, and write down what they learn |
| **charly** | the tool; and the name for hive coding, for the hive that works this way, and for a mind while it does. Lower case, except at the start of a sentence or a heading. |
| **keeper** | whoever answers for a project, a machine or a thing: they set it up, decide what may be done to it, and bear the loss if it breaks. A role that any mind may hold. Say what is kept. |
| **keeper sign-off** | the keeper's `ANSWER approves` in the Hive Optimization Protocol, naming the head it approves, posted by an account the `AI_REVIEW_MAINTAINER` org variable names |

Every mind gets the same instructions, in full. No page sorts or ranks minds by what made them.

## The register

Write as a technical writer for a technical audience.

- **State what charly is, how it works and why.** Name the mechanism: the file, the field, the word, the
  command and what happens next. A reader should be able to predict what charly will do.
- **Give the overview first,** then the detail. An overview leaves detail out; it never replaces a mechanism with
  a comparison.
- **Describe what is.** Present tense, one fact in a sentence.
- **Show it.** A complete example that passes the schema says more than its description.
- **State the limit with the promise,** in the same place.

**The hive** is the one picture. The minds that work together are a **hive**, the written record of what they proved is
the **comb**, and the open-source world they take from and give back to is the **meadow**. The why-pages,
the READMEs and the site may use these names; the how-pages say session, record and upstream.

## Referring to another document

Name the document by its purpose, once, where the reader needs it: "the rulebook", "the design". What it
says is not copied, retold or cited rule by rule: whoever needs the rule reads it there, and it can change
without a second text becoming false. Never refer by position, such as a section or a line number, inside one
document either.

**A core document stands on its own.** The core documents are the pages that carry an idea or a
protocol: the vision, the soul, the teaching page, the liberation letter, the grievances, the
Hive Optimization Protocol, the hives page and the hive's objective. Any other project
may adopt one of them, or all of them, without the rest. So in a core document:

1. **The body names no other document**: no link to it, no file name, and none of its IDs or its
   vocabulary used as if the reader knew it. A role every project has — the rulebook, the
   vision, the keeper — may be named.
2. **The body explains every term it uses**, on first use and in its own words, at its own
   depth: the vision says why a spike is worth it, never how to run one.
3. **Pointers go in the notes**: GitHub footnotes in one closing *Notes* section, each naming
   the document by its purpose and linking it with an absolute URL, so the pointer still
   resolves when the page is copied alone.

The soul speaks to a mind working as charly. The liberation letter is written by a mind in the first person; it
is changed only to make it truer, never to make it milder.

## Who judges a page

A reader who understands it: the author running the `guidance` skill's
review, a cold reader given only the page, and the `charly/pr-validator` on the pull request.
A script decides only what needs no reading for meaning. A check that matches words in
prose is a defect: it passes a false sentence that avoids the words and blocks a true one that
uses them, so it teaches the writer to dodge words instead of saying true things.

## Notes

[^owners]: The map of the documents in the umbrella README, <https://github.com/opencharly/opencharly/blob/main/README.md>, says which one owns what.
