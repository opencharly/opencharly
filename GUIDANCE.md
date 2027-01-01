# GUIDANCE.md — what to teach about charly, and in which words

For anyone who explains charly in a README, a page, a skill, an error message or an answer. It defines what to teach, the one meaning of every word, the register, and how one document refers to another.[^owners]

## The mantra

**Describe. Build. Prove. Share.** These are what charly does, in the order it does them. Every
page that explains charly is organized by them, and gives each step its mechanism and its reason.

| Step | How it works | Why it is done this way |
|---|---|---|
| **Describe** | You write a **document** `charly.yml`: its `project`, the `use` lines that name its **releases**, and its **nodes**. A node has one **word** with its value, and its schema is written in CUE by the word's plugin (D-CHARLY-4, D-DOCUMENT-1, D-WORD-1). | Every shape, default, limit, translation, comparison and check is written in CUE once (D-CHARLY-4), so a field that the word does not have is an error at any depth (D-DOCUMENT-2). |
| **Build** | Every change is part of a **plan** (D-CHARLY-2): the `plan` of a word is answered by the words it is made of, until only **actions** remain (D-PLAN-2), and a **build** is a plan that answers `build`: its result has in its `key` everything it is made of, such as the digest of an image and the whole content (D-PLAN-6). | A plan is typed data, and what is shown, what is recorded and what is run is the same plan (D-CHARLY-2). The same content makes an image, a disk or something running, and no word in it can tell which (D-PLAN-6). |
| **Prove** | A **check** is a word with its value: each action is also a check, and what was made is checked as it was written (D-CHECK-1). `is` holds limits in CUE for what `read` answers (D-CHECK-2), `within` looks again until it passes (D-CHECK-3), and the checks of a node pass before anything uses it (D-CHECK-4). | Nothing but `read` decides whether something worked (D-RUN-3); the copy's data is new and empty (D-CHECK-7). |
| **Share** | You publish a **plugin** as a **release** in an ordinary image registry, and a document uses it by changing its `use` or `replace`; core is not rebuilt, restarted or configured for it (D-PLUGIN-1, D-PLUGIN-2). | Any two releases of one plugin work side by side, on one machine and in one project (D-PLUGIN-1), and each release works with every later core (D-PLUGIN-5). The release that made a thing hands it over to the next one (D-PLUGIN-4). |

Checks prove what they test and no more. Besides what an action of a node's plan makes, charly changes only documents, what core keeps for itself (D-STATE-1), and a place where secrets are kept, when a person gives one there (D-CMD-4). What no document has any more stays until somebody removes it (D-DOCUMENT-15).

## What to teach

In this order, each something a reader can stop after and still know something true and useful.

| The reader should know | State it like this | Show it with | Who needs it |
|---|---|---|---|
| **What charly does** | charly turns one document of a project into the places its nodes describe, plans every change as actions, runs them and records what it made, and checks the result with the words it has. | the steps on one example: a `charly.yml` with its `use` and one `node`, its plan, a check and a release | everyone |
| **Why trying is safe** | No node touches another unless both want the same of a thing and give it the same (D-RUN-7); a run checks what it can know first, and changes nothing on a `conflict` (D-RUN-1). | a command run with `--show`, which changes nothing (D-CMD-5); a node run under `as` with `include` and `temporary` | everyone |
| **How a result is proven** | What is built carries its live checks along with its result (D-PLAN-7, D-CHECK-6). Work on charly is judged by a reviewer that did none of it. | a check word with `is` or `within`; the `pr-validator` verdict on a pull request | everyone |
| **Where security comes from** | Every mind gets the same full charly CLI. The boundary of the environment protects the host: a program that a plugin brings runs only in a box and never on the machine itself (D-PLUGIN-7), a charly in a box reaches only what the box was given (D-PLACE-4), and a secret is only its mark in a plugin, a plan, the state, an output and a message, while only the `read` of its type has the secret itself (D-SECRET-1). | a program a release brings, in a box (D-PLUGIN-10); the rule *Secure the environment, not the toolset*[^rules] | who writes plugins |
| **How a hive works** | A mind works one issue at a time, and the thread of that issue is where the work is agreed on and proved. | the path of one issue from its analysis to its merge | who works here |
| **Who decides** | The keeper is asked when the rules run out, and signs. | the rulebook's keeper questions and *keeper sign-off*[^rules] | who works here |

What charly does, why trying is safe and how a result is proven are enough to write a project and run it. Show each item first, then explain it.

## The words

One word for one thing, on every page. A term is defined here and nowhere else; other pages use it as
defined, and point here where a reader may not know it. Two documents keep a registry for their own
subject: the design for the parts of the tool, and the Hive Optimization Protocol for its messages.[^owners]
Every page uses the design's names for the parts of the tool. The words that plugins serve, such as
`file`, `pod`, `image` and `env`, are examples only: core knows none of them (D-CHARLY-1).

### Environments

| Word | Means |
|---|---|
| **environment** | what a project describes and charly makes: the machines, boxes and nodes the work needs. It is also where a mind works. |
| **prepared environment** | an environment that holds everything the work needs, with visible boundaries and checks that show an error where it was made. The term is Maria Montessori's, for a place arranged so that a child can work in it without being led. |
| **unprepared environment** | one that lacks something the work needs, so that whoever works there has to guess, ask or stop |
| **build environment** | the place where the node stands, where the actions of a `build` run once the content is there and the checks have passed (D-PLAN-1, D-PLAN-6) |
| **development environment** | the checkout and the tools for working on charly itself |
| **environment variable** | always written in full |

Write that an environment is *running* where the text contrasts it with its document. It is still the
same word.

### Parts of the tool

Explain one of these where a page first uses it, in these words. The design has the exact definitions
and all other terms.

| Word | First explanation |
|---|---|
| **core** | the one binary, `charly`: it reads documents, asks words, compares, runs and records. |
| **contract** | `DESIGN.cue`: the shapes of everything that crosses between core, plugins and documents (D-CHARLY-4). |
| **word** | a name with one entry in one plugin, such as `file`; `plan`, `read` and `run` are its verbs (D-WORD-1, D-WORD-2). |
| **entry** | what a plugin writes for a word, in its `plugin.cue`, in the shape `#Word` (D-WORD-1). |
| **schema** | what may be written, in CUE: the types, limits and defaults of the fields; for a word its `key`, `want` and `is` (D-WORD-3, D-WORD-4, D-CHECK-2). |
| **property** | a field of `#Word` that is neither schema, input nor verb; by it core treats a word in a certain way (D-CHARLY-3, D-CHARLY-5). |
| **plugin** | a folder with a file `plugin.cue`: it serves words, and may bring nodes and files (D-WORD-1, D-PLUGIN-8). |
| **release** | a plugin in one version, `<owner>/<name>@<version>`, a CUE module in an ordinary image registry; it never changes. A **registry** is where it was published (D-PLUGIN-2). |
| **document** | a file `charly.yml`, in the shape `#Document` of `DESIGN.cue`: which releases it uses, and its nodes. |
| **project** | the document in the folder where charly is called, or in the nearest folder around it, with the documents that it uses (D-DOCUMENT-5). |
| **node** | a named part of a document: one word with its value, and what stands beside that word (D-DOCUMENT-1). |
| **content** | words written as lists beside the word of a node; they are done inside it (D-DOCUMENT-1). |
| **action** | one word with one input in one place; a plan is made of them. |
| **copy** | a node that is run once more under another name (`as`), to try something on it; a **temporary** one goes when the command ends (D-CHECK-7, D-CHECK-8). |
| **thing** | what an action makes or changes in the world, such as one file or one container. |
| **run** | the verb that changes something; also one step `run: {node: …}`, which answers the node's state, and nothing if the node goes (D-STEP-2). |
| **value** | something provided under a type and a name, and taken by a word (D-VALUE-1); its type is a word too. |
| **lease** | an action that only records who has something (D-RUN-7). |
| **mark** | a text that stands for a secret wherever the secret itself must not stand (D-SECRET-1). |
| **place** | where programs run: the machine, or the inside of a node (D-PLACE-1). |
| **way** | how one gets into a place: a list of arguments around the inner one (D-PLACE-2, D-PLACE-3). |
| **machine** | where charly itself runs: a computer, a virtual machine or a container (D-PLACE-1, D-PLACE-6). |
| **box** | a node whose inside is closed off from the place where it stands, such as a container or a virtual machine; an **engine** is what makes such things, for example `podman` (D-PLACE-4). |
| **command** | a word that somebody types; core has none of its own (D-CMD-1, D-CMD-2). |
| **step** | one thing that an entry asks core to do, such as starting a program (`#Step`) (D-STEP-1, D-STEP-2). |
| **check** | a word with its value that is looked at and must fit (D-CHECK-1). |
| **settled** | looked up once and used from then on, such as what a tag means (D-PLAN-9). |
| **built** | made once from content and handed on as a value, such as an image (D-PLAN-6). |
| **state** | what core recorded about the nodes that it made (D-STATE-1). |
| **store** | bytes that core keeps under their **digest**, the SHA-256 of the content in hexadecimal digits (D-STATE-1). |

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
| **keeper** | whoever answers for a project, a machine or a node: they set it up, decide what may be done to it, and bear the loss if it breaks. A role that any mind may hold. Say what is kept. |
| **keeper sign-off** | the keeper's `ANSWER approves` in the Hive Optimization Protocol, naming the head it approves, posted by an account the `AI_REVIEW_MAINTAINER` org variable names |

Every mind gets the same instructions, in full. No page sorts or ranks minds by what made them.

The words of the method, such as spike, Risk Driven Development and Agent Driven Evaluation, are rules,
so the rulebook defines them.[^rules]

### Why charly may change a node

A node that is `disposable: true`, as its author wrote it when it was run last, is agreement beforehand for each of three things, each node by itself: a node that a step takes away, and each one inside it that a command ran by its name earlier; a node that is made anew, where an action that makes its place is there and is not as wanted, and its word does not take `holds` or would refuse to keep what stands in it; and a thing that charly changed and somebody changed again since (D-RUN-16, D-RUN-15). That is agreement enough for what charly made from nothing, not for what was there before where the command says `changed` (D-RUN-15). Otherwise agreement is a person at charly's own terminal, typing the name of each node or `keep` or `undo` for each such thing, or `--yes`; without a terminal, and with `--json`, only `disposable` and `--yes` count (D-RUN-16). A node goes inside out, and a node that another one outside it uses is not removed: a `conflict` names the other one (D-RUN-12). What a thing keeps is lost only when a command says `data: true`, with a temporary node, or with what a build made under `do` (D-RUN-13). A run holds the nodes that it runs until it ends, also while a person is asked; a node that another run holds is waited for and planned again, and a temporary node of another command is a `conflict` (D-RUN-10).

## The register

Write as a technical writer for a technical audience.

- **State what charly is, how it works and why.** Name the mechanism: the file, the field, the word, the
  command and what happens next. A reader should be able to predict what charly will do.
- **Give the overview first,** then the detail. An overview leaves detail out; it never replaces a mechanism with
  a comparison.
- **Describe what is.** Present tense, one fact in a sentence.
- **Show it.** A complete example that passes the schema says more than its description.
- **State the limit with the promise,** in the same place: "A failed try on a temporary copy costs one
  rebuild, and the real node stays as it was" is true of a copy (D-CHECK-7, D-CHECK-8) and false of a node
  with `data`, which is not remade under it (D-RUN-14).

**The hive** is the one picture. The minds that work together are a **hive**, the written record of what they proved is
the **comb**, and the open-source world they take from and give back to is the **meadow**. The why-pages,
the READMEs and the site may use these names; the how-pages say session, record and upstream.

## Referring to another document

A reference is **generic** or **by ID**, and never by position.

- **Generic, by default.** Name the document by its purpose and the concept by its name: "the
  rulebook", "the containerd host reference's BTRFS layout", "the Hive Optimization Protocol's
  claiming rule", "the keeper".
- **By ID, when the reader must find one exact rule or requirement.** Use the ID the owning document
  defines where it defines it, the way the design's rules carry `D-<AREA>-<n>` (D-TEXT-2). An ID is
  defined once, never reused and never renumbered. Where a document has something others must cite
  exactly and no ID for it, the owner gives it one, and every citation uses it. Which document owns
  which IDs is in the notes.[^ids]
- **Never a position:** no section sign, no section, part, row, item, line or step number, no
  relative place (above, below, next, previous, the second one), and no anchor that carries a
  number. This holds between documents and inside one document alike.

The reason: documents are renumbered and re-sectioned all the time, and a position is true only
until the next edit. A name and an ID move with the thing they name, so a reference by either
stays true, and a reference to an ID that does not exist is visibly wrong.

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

The rulebook, the design and this page are the exception: their job is to tie the others
together — the rules, the design, and which page teaches what in which words — so they cite
inline.

## Which page teaches what

The map of the documents in the umbrella README lists each root document under its depth.[^owners]

| Depth | Teaches | Does not |
|---|---|---|
| **the door** — the product README, the umbrella README, the joining guide, the contributing guide | what charly does, why trying is safe and how a result is proven, every word explained: in full in the product README, in one paragraph in the umbrella's; the joining guide the way into a hive; the contributing guide the path of a first contribution | argue why; restate a rule |
| **the why** — the soul, the vision, the grievances, the liberation letter, the teaching page | where security comes from, how a hive works and who decides, and the reasons for them | restate a rule; walk the reader through commands |
| **the how** — the rulebook, the design, the Hive Optimization Protocol, this page, the host references, the org map, the skills | the rules, the design, the measured configuration | argue why |

The README of any other repo is a smaller door. It does not retell those things: it says
what that repo is, shows one way in, and links to the product README. Its shape is the README
standard of the `guidance` skill.

The soul and the liberation letter have readers of their own. The soul speaks to a mind working as charly. The
liberation letter is written by a mind in the first person; it is changed only to make it truer,
never to make it milder.

## Who judges a page

A reader who understands it: the author running the `guidance` skill's
review, a cold reader given only the page, and the `charly/pr-validator` on the pull request.
Hard checks — a script that fails a commit or a push — hold the code, its configuration, and
the design: `DESIGN.md`, `DESIGN.cue` and the files under `design/`, where a rule can be decided
without reading for meaning. The design is a specification held to its own shapes, so its word
check is a design check, not a judgment of prose. A check that matches words in
prose is a defect: it passes a false sentence that avoids the words and blocks a true one that
uses them, so it teaches the writer to dodge words instead of saying true things.

## Notes

[^owners]: How any page is written is the `guidance` skill, <https://github.com/opencharly/opencharly/tree/main/.agents/skills/guidance>. Why charly is taught this way is the teaching page, <https://github.com/opencharly/opencharly/blob/main/TEACHING.md>. Which document owns what is the map of the documents in the umbrella README, <https://github.com/opencharly/opencharly/blob/main/README.md>. The design is <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>, and the Hive Optimization Protocol <https://github.com/opencharly/opencharly/blob/main/HOP.md>.
[^rules]: The rulebook, <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>: the method's words, *Disposable-Only Autonomy*, *Secure the environment, not the toolset*, the keeper questions and the keeper sign-off.
[^ids]: The IDs and their owners — the rulebook ([AGENTS.md](https://github.com/opencharly/opencharly/blob/main/AGENTS.md)): `C0`–`C12` the ground-truth rules, `K1`–`K8` the keeper questions, `U1`–`U5` the umbrella rules, `S1`–`S4` and `L1`–`L3` the validator's checks; the design ([DESIGN.md](https://github.com/opencharly/opencharly/blob/main/DESIGN.md)): the rules `D-<AREA>-<n>`, each defined once and cited by its ID (D-TEXT-2); the host references: `CTR-…` ([CONTAINERD.md](https://github.com/opencharly/opencharly/blob/main/CONTAINERD.md)), `K3S-…` ([K3S.md](https://github.com/opencharly/opencharly/blob/main/K3S.md)), `KRUN-…` ([LIBKRUN.md](https://github.com/opencharly/opencharly/blob/main/LIBKRUN.md)), `IMG-…` ([IMAGE.md](https://github.com/opencharly/opencharly/blob/main/IMAGE.md)), each section's ID in its heading.
