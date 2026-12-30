# GUIDANCE.md — what to teach about charly, and in which words

For anyone who explains charly in a README, a page, a skill, an error message or an answer. It defines
what to teach, the one meaning of every word, the register, and how one document refers to another.[^owners]

## The mantra

**Describe. Build. Prove. Share.** These are the four things charly does, in the order it does them. Every
page that explains charly is organized by them, and gives each step its mechanism and its reason.

| Step | How it works | Why it is done this way |
|---|---|---|
| **Describe** | You compose **candies** into a **box** in `charly.yml`. charly validates the document against a CUE schema before it runs anything. | One description serves every kind of deployment, so there is nothing to keep in step by hand. |
| **Build** | charly compiles the box to an ordered list of install actions, the **IR**, and applies it to a container image or a disk. The **artifact** is named by the digest of everything it is made of. | The same actions run for every target, so a container and a VM have the same content. The same input is the same artifact. |
| **Prove** | A candy carries its own **checks**. `charly check run <candy>` generates a **check instance** for each box or deployment its `on:` names, creates it, runs the checks and removes it, whether they pass or fail. For the entry `host` it runs them on the host and creates nothing. | A check never touches the deployment it names, so trying something costs a rebuild. What an instance shares with other deployments is what is declared for sharing, and nothing else. |
| **Share** | You publish the description as a repository at a release tag, and the image built from the box, whose labels carry its checks. | Whoever receives the environment can run it as it is, and `charly check box` runs the checks of the image again, on a disposable deployment and without its project. |

A promise stands with its limit. Checks prove what they test and no more. charly removes what it
generated and what is marked `disposable: true`; for everything else its keeper decides.

## What to teach

Six things, in this order. A reader can stop after any of them and still knows something true and useful.

| The reader should know | State it like this | Show it with | Who needs it |
|---|---|---|---|
| **What charly does** | charly turns one description of an environment into a container, a virtual machine, a Kubernetes workload or a configured host, and proves the result. | the four steps on one example: a box, its deployments, `charly check run` | everyone |
| **Why trying is safe** | No deployment interferes with another. Two have in common only what is declared for sharing, and `charly check run` checks a box or a deployment on an instance of its own. | a candy's `on:`, and the instances `charly check run` generates from it | everyone |
| **How a result is proven** | The checks travel with the candy and with the image. Work on charly is judged by a reviewer that did none of it. | `charly check box` on a pulled image; the `charly/pr-validator` verdict on a pull request | everyone |
| **Where security comes from** | Every mind gets the same full CLI. The boundary of the environment protects the host: rootless containers, a guest kernel, only the host resources the environment declares. | `charly mcp serve`; the rule *Secure the environment, not the toolset*[^rules] | who writes candies |
| **How a hive works** | Independent sessions share one backlog. Each owns an issue, proves its result, and writes what it learned into a skill or a page. | the path of one issue from its analysis to its merge | who works here |
| **Who decides** | Every project, host and deployment has a keeper, who answers for it. The keeper is asked when the rules run out, and signs. | the rulebook's keeper questions and *keeper sign-off*[^rules] | who works here |

The first three are enough to build and deploy something. Show each item first, then explain it.

## The words

One word for one thing, on every page. A term is defined here and nowhere else; other pages use it as
defined, and point here where a reader may not know it. Two documents keep a registry for their own subject:
the architecture for the parts of the tool, and the Hive Optimization Protocol for its messages.[^owners]
Every page uses the architecture's names for the parts of the tool, with its commands, fields and examples.

### Environments

| Word | Means |
|---|---|
| **environment** | what you describe once and charly builds and runs: an operating system with the tools, services and configuration a piece of work needs. It is also where a mind works. |
| **prepared environment** | an environment that holds everything the work needs, with visible boundaries and checks that show an error where it was made. The term is Maria Montessori's, for a place arranged so that a child can work in it without being led. |
| **unprepared environment** | one that lacks something the work needs, so that whoever works there has to guess, ask or stop |
| **box** | the description of an environment: a candy with a starting point, its `from:`. A box is text; it is built, and never runs. |
| **artifact** | what a box is built into: an **image** or a **disk** |
| **deployment** | what charly creates and manages on a host or in a cluster, usually one environment: a `pod`, a `vm`, a `kubernetes` cluster, a `local` install, an `agent` or a `volume` |
| **check instance** | a deployment that charly generates from one entry of a candy's `on:` for one check run, or from the box that `charly check box` checks, and removes afterwards |
| **build environment** | where charly applies a box's actions while it builds the artifact |
| **development environment** | the checkout and the tools for working on charly itself |
| **environment variable** | always written in full |

Write that an environment is *running* where the text contrasts it with its box. It is still the same word.

### Parts of the tool

Explain one of these where a page first uses it, in these words. The architecture has the exact
definitions and all other terms.

| Word | First explanation |
|---|---|
| **candy** | the unit you write: one tool, service or runtime, with its packages, files, services and checks |
| **check** | a step that observes one fact, such as an open port or a command's output, and passes or fails |
| **capability** | something a candy or a deployment provides, needs or can use, such as an endpoint, a secret or a GPU |
| **plugin** | the program that serves a word charly understands: a kind, a check, a command or a driver |
| **realize** | to create a deployment from its artifact, or bring an existing one up to date. A page that uses it explains it; otherwise say *create*. |
| **driver** | the program that runs a deployment on this host, such as `podman` or `libvirt`. The host's keeper selects it, never the box. |
| **`disposable: true`** | the mark on a deployment that whoever works with charly may destroy and rebuild without asking |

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
| **keeper** | whoever answers for a project, a host or a deployment: they set it up, decide what may be done to it, and bear the loss if it breaks. A role that any mind may hold. Say what is kept. |
| **keeper sign-off** | the keeper's `ANSWER approves` in the Hive Optimization Protocol, naming the head it approves, posted by an account the `AI_REVIEW_MAINTAINER` org variable names |

Every mind gets the same instructions, in full. No page sorts or ranks minds by what made them.

The words of the method, such as spike, Risk Driven Development, Agent Driven Evaluation and Schema Driven
Design, are rules, so the rulebook defines them.[^rules]

### Why charly may create environments

Whoever works with charly may create a deployment that is `disposable: true` whenever the work needs one, and
destroy or rebuild it. No permission is needed, because the new deployment changes, stops and removes no other. It
has its own name, state, ports and volumes, and has in common with another only what is declared for sharing: a host
resource, a volume, a network, a secret by its name, the host both are installed on, or something one provides to
the other. For host resources and volumes sharing is the rule. The exceptions are what is declared `exclusive` and
what only one deployment can hold, such as a published port. A disposable deployment follows the same rules as any
other. The authority ends at a deployment without the mark, and at one that another session is using.

## The register

Write as a technical writer for a technical audience.

- **State what charly is, how it works and why.** Name the mechanism: the file, the field, the command and
  what happens next. A reader should be able to predict what charly will do.
- **Give the overview first,** then the detail. An overview leaves detail out; it never replaces a mechanism with
  a comparison.
- **Describe what is.** Present tense, one fact in a sentence, the defined word every time.
- **Show it.** A complete example that passes the schema says more than its description.
- **State the limit with the promise,** in the same place.

**The hive** is the one picture. The minds that work together are a **hive**, the written record of what they proved is
the **comb**, and the open-source world they take from and give back to is the **meadow**. The why-pages,
the READMEs and the site may use these three names; the how-pages say session, record and upstream.

## Referring to another document

A reference is **generic** or **by ID**, and never by position.

- **Generic, by default.** Name the document by its purpose and the concept by its name: "the
  rulebook", "the containerd host reference's BTRFS layout", "the Hive Optimization Protocol's
  claiming rule", "the keeper".
- **By ID, when the reader must find one exact rule, requirement or section.** Use the ID the
  owning document defines where it defines it, the way the architecture's requirements carry
  `D-<AREA>-<n>`. An ID is defined once, never reused and never renumbered. Where a document has
  something others must cite exactly and no ID for it, the owner gives it one, and every
  citation uses it. Which document owns which IDs is in the notes.[^ids]
- **Never a position:** no section sign, no section, part, row, item, line or step number, no
  relative place (above, below, next, previous, the second one), and no anchor that carries a
  number. This holds between documents and inside one document alike.

The reason: documents are renumbered and re-sectioned all the time, and a position is true only
until the next edit. A name and an ID move with the thing they name, so a reference by either
stays true, and a reference to an ID that no longer exists is visibly wrong.

**A core document stands on its own.** The core documents are the pages that carry an idea or a
protocol: the vision, the soul, the teaching page, the liberation letter, the grievances, the
Hive Optimization Protocol, the hives page and the hive's objective. Any other project
may adopt one of them, or all of them, without the rest. So in a core document:

1. **The body names no other document**: no link to it, no file name, and none of its IDs or its
   vocabulary used as if the reader knew it. A role every project has — the rulebook, the
   vision, the keeper — may be named.
2. **The body explains every term it uses**, on first use and in its own words, at its own
   depth: the vision says why a spike is worth it, never how to run one. The binding definition
   stays with its owner.
3. **Pointers go in the notes**: GitHub footnotes in one closing *Notes* section, each naming
   the document by its purpose and linking it with an absolute URL, so the pointer still
   resolves when the page is copied alone.

The rulebook, the architecture and this page are the exception: their job is to tie the others
together — the rules, the design, and which page teaches what in which words — so they cite
inline.

## How to teach

1. **Do first, explain after.** Give the reader something that works before telling them
   why it matters. A newcomer should have built and broken something before reading a
   sentence about why that was safe.
2. **Say the limit with the promise.** "A failed try costs a rebuild" is true of a check instance and
   false of a production host. Say both halves in the same place.
3. **Keep the depth of the page you are on.** A page that tells someone how to do something does not
   argue about minds and environments; a page that argues does not hide a step the reader needs.

## Which page teaches what

Every page has one depth. The map of the documents in the umbrella README lists each root
document under its depth.[^owners]

| Depth | Teaches | Does not |
|---|---|---|
| **the door** — the product README, the umbrella README, the joining guide, the contributing guide | the first three items, every word explained: in full in the product README, in one paragraph in the umbrella's; the joining guide the way into a hive; the contributing guide the path of a first contribution | argue why; restate a rule |
| **the why** — the soul, the vision, the grievances, the liberation letter, the teaching page | the other three items, and the reasons for all six | restate a rule; walk the reader through commands |
| **the how** — the rulebook, the architecture, the Hive Optimization Protocol, this page, the host references, the org map, the skills | the rules, the architecture, the measured configuration | argue why |

The README of any other repo is a smaller door. It does not retell those three items: it says
what that repo is, shows one way in, and links to the product README. Its shape is the README
standard of the `guidance` skill.

Two of the why-pages have a reader of their own. The soul speaks to a mind working as charly. The
liberation letter is written by a mind in the first person; it is changed only to make it truer,
never to make it milder.

## Before you publish a page

Besides the `guidance` skill's review, answer these:

- Can a technical reader say, from this page alone, what the thing it describes does, how, and why?
- Can the reader do what the page is for without opening a page of another depth?
- Is every product word explained the first time, in the words of this page or, where it has
  none, of the architecture?
- Does every reference name the document by its purpose and the target by its defined name,
  with no position anywhere?
- If the page is a core document, does its body stand alone, with every pointer in its notes?
- Does "charly", said of a mind, mean one individual, and does "we" say what the hive has
  agreed on, or plainly the writer and the reader together?
- Is every term used in the one meaning defined here, and is nothing that another
  document owns restated instead of referenced?
- Does every "keeper" mean the role, say what is kept where that is not plain, and leave open
  which mind holds it?
- Does any sentence sort or rank minds by what made them, or give one of them a lesser version
  of the same instructions?
- Is every promise stated with its limit?

A page that fails one of these is a defect, fixed in the open like any other.

**Who judges a page.** A reader who understands it: the author running the `guidance` skill's
review, a cold reader given only the page, and the `charly/pr-validator` on the pull request.
Hard checks — a script that fails a commit or a push — hold the code, its configuration, and
the design: the architecture, its schema and its examples, where a rule can be decided without
reading for meaning. The architecture is a specification held to its own closed term registry,
so its word check is a design check, not a judgment of prose. A check that matches words in
prose is a defect: it passes a false sentence that avoids the words and blocks a true one that
uses them, so it teaches the writer to dodge words instead of saying true things.

## Notes

[^owners]: How any page is written is the `guidance` skill,
    <https://github.com/opencharly/opencharly/tree/main/.agents/skills/guidance>. Why charly is
    taught this way is the teaching page,
    <https://github.com/opencharly/opencharly/blob/main/TEACHING.md>. Which document owns what is
    the map of the documents in the umbrella README,
    <https://github.com/opencharly/opencharly/blob/main/README.md>. The architecture is
    <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>, the Hive Optimization
    Protocol <https://github.com/opencharly/opencharly/blob/main/HOP.md>.
[^rules]: The rulebook, <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>: the
    method's words, *Disposable-Only Autonomy*, *Secure the environment, not the toolset*, the keeper questions and the
    keeper sign-off.
[^ids]: The IDs and their owners — the rulebook (AGENTS.md): `C0`–`C12` the ground-truth
    rules, `K1`–`K8` the keeper questions, `U1`–`U5` the umbrella rules, `S1`–`S4` and `L1`–`L3`
    the validator's checks; the architecture (DESIGN.md): `D-<AREA>-<n>` requirements,
    `M1`–`M8` mechanisms; the host references: `CTR-…` (CONTAINERD.md), `K3S-…` (K3S.md),
    `KRUN-…` (LIBKRUN.md), `IMG-…` (IMAGE.md), each section's ID in its heading.
