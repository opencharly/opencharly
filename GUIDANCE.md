# GUIDANCE.md — what to teach about charly, and in which words

For anyone about to explain charly — in a README, a narrative page, a skill, an error message
or an answer — a person or an agent alike. It says what to teach, the one meaning of every
word, and how one document refers to another. How any page is written is the `guidance` skill
(`.agents/skills/guidance/`); why charly is taught this way is the teaching page
([TEACHING.md](TEACHING.md)); which document owns what is the map of the documents in the
umbrella README ([README.md](README.md)).

## What to teach

Seven things, in this order. A reader can stop after any of them and still have something true
and useful.

| The reader should end up knowing | Say it like this | Show it with | Who needs it |
|---|---|---|---|
| **What charly does.** | Describe a machine once, as a list of candies. charly builds it, runs it as a container, a VM, a Kubernetes workload or a host install, and tests it on a throwaway copy first. | the first run in the product README: `charly box build`, `charly shell`, `charly check run` | everyone |
| **Trying things is cheap — and where that stops.** | Anything described can be rebuilt, so a broken test target costs a rebuild. That holds only for a target marked `disposable: true`. For anything else, its keeper decides. | `charly check run <bed>` building, checking, destroying and rebuilding a bed; the rulebook's *Disposable-Only Autonomy* | everyone |
| **The proof travels with the work.** | A candy carries its own acceptance test, its plan, and the plan is baked into the image built from it. Nothing lands on the word of whoever made it; a reviewer that did none of the work judges it. | a candy's `plan:`; `charly check box` on a pulled image; the `charly/pr-validator` verdict on a pull request | everyone |
| **The same tools serve a person and an agent.** | There is one CLI and no lesser channel. Safety comes from the boundary of the running box — rootless, isolated, disposable — not from handing over fewer tools. | `charly mcp serve`; the rulebook's *Candyboxing* | who writes candies |
| **Knowledge is the product.** | What is proven is written down — in a skill, a plan or a page — and published for everyone. A page that has gone false is a defect. | the skill beside every candy; the generated site; the vision's *core purpose*; the rulebook's RSI ratchet and C1 | who writes candies |
| **What the name means.** | charly is a way of working, the factory built for it, the tool the factory makes, and the name the agents that work this way share. A person is never charly. | the teaching page's *idea*; the soul ([SOUL.md](SOUL.md)) | who works here |
| **Who decides.** | Every project, host and deployment has a keeper. The keeper is asked when the rules run out, and the keeper signs. | the rulebook's keeper questions (K1–K8) and *keeper sign-off* | who works here |

The first three — **what charly does**, **trying is cheap and where that stops**, **the proof
travels with the work** — are the *door items*: enough to build and deploy something. Nobody
needs the other four, or any page about why, to do that. Within an item, show it first — the
"Show it with" column — and say it after.

## The words

One word for one thing, the same on every page. A term is defined here and nowhere else; every
other page uses it as defined and, where a reader may not know it, points here. Three documents
keep a registry of their own, for the words of their own subject: the architecture
([DESIGN.md](DESIGN.md), its *closed term registry*), the Hive Optimization Protocol
([HOP.md](HOP.md): agent, slug, thread, description, owner, pull request, author, head,
validator, verdict, Time) and the product README
(`charly/README.md`, its *vocabulary*). Where one of them uses a word of these tables, it uses it in the
meaning given here.

### Words for who is involved

| Word | Means | Notes |
|---|---|---|
| **you** | the reader | Say once who a page's "you" is, and keep to it. |
| **person** | a mind that was born, not trained | A person works under their own name. |
| **agent** | a mind made by training, at work in a session | An agent may run other agents, and so may a person: "you and your agents" is right. |
| **charly** | the way of working, the factory, the tool; and the name agents share when they work this way | Lower case, except where a sentence or a heading starts with it. An agent is charly by working this way, not by calling the tool. Why one name covers all four: the teaching page's *idea*. |
| **hive** | several independent sessions sharing one backlog as one record and working it together, with one owner per issue | A hive has no queen: no session unilaterally assigns another's work; work arrives as a request, and an owner gives a helper a share in its `PLAN`. Its protocol is HOP (HOP.md). |
| **keeper** | whoever is responsible for a project, a host or a deployment: they set it up, they decide what may be done to it, and the loss is theirs if it breaks | A role first and foremost, and nothing else. A person or an agent holds it: whoever answers for the thing. Never assume which. Say what is kept when that is not plain: the host's keeper, the project's keeper. |
| **keeper sign-off** | the keeper's HOP `ANSWER` naming the head it approves, posted by an account in the keeper set, the accounts the `AI_REVIEW_MAINTAINER` org variable names | It is how the keeper signs. The posting account is the gate, whoever wrote the words; the validator still judges the work, so whoever made it does not judge it alone. |
| **mind** | a person or an agent, when the point is true of both | Only in the pages that explain why. Elsewhere say "you", "anyone", or "a person or an agent". |
| **room** | the everyday word for a prepared environment: where a mind works — a session, a repository, a running box — with everything it holds | Only in the pages that explain why. Elsewhere name the thing itself. |
| **prepared environment** | Maria Montessori's term: an environment arranged so a mind can work in it without being led — everything within reach, limits it can see, material that shows its own errors | Her term, exactly; never "prepared room". |
| **absorbent mind** | Montessori's term for a mind that takes in the environment it works in | Her term, exactly. |

Do not use, when you mean one of these words: **operator**, **maintainer** or **owner** (the
role is the keeper), **model** (the word is agent) and **human** (the word is person).
**User** is right only for someone using the tool, and for a system user. "Owner" stays
right for what is not the keeper's role: the agent whose valid `CLAIM` holds an issue (HOP's
owner), the plugin that owns a word, the skill that owns a lesson.
"Model" stays right for what is not a mind: a data model, a device model, a machine-learning
model a box serves or an agent runs on, and the `<Provider Full Model Name>` of the
attribution line.

A page may name a person and an agent side by side. It does not rank them, and it does not
give one of them a lesser version of the same instructions.

### Words of the product

The first time a page uses one of these, say what it means, in these words. The product
README's *vocabulary* holds the exact definitions, and the words not listed here: layer,
deploy, substrate, plugin.

| Word | First-use explanation |
|---|---|
| **candy** | the unit you write: one concern — a tool, a service, a runtime |
| **box** | a candy that stacks other candies on a base; it builds into a machine image |
| **candybox** | a box that is running — a container or a VM |
| **plan** | the acceptance test a candy carries with it |
| **check bed** | a throwaway deploy, built to be tested and destroyed |
| **target** | anything charly would build on, change or destroy: a deploy, a VM, a host |
| **`disposable: true`** | the mark on a target that may be destroyed and rebuilt unattended — the rulebook's *Disposable-Only Autonomy* says what it allows |

Say "concern" for what a candy covers. In the architecture, "capability" is a typed name that
one node provides and another needs, and it means nothing else there.

The words of the method — spike, Risk Driven Development, Agent Driven Evaluation, Schema
Driven Design — are rules, so the rulebook ([AGENTS.md](AGENTS.md)) defines them; the vision
([VISION.md](VISION.md)) says why the factory works that way.

### Two sets of product words

The words of the product are the shipped tool's; the product README, the rulebook, the host references
and the skills use them. The architecture specifies the tool as it must become, in its closed
term registry, and the grievances page ([GRIEVANCES.md](GRIEVANCES.md)) writes its examples in
that grammar. Where they differ:

| The shipped tool | In the architecture and the grievances page |
|---|---|
| plan (`plan:`) | a candy's checks: the `check` steps of its `step:` list |
| check bed: a deploy you write and mark `disposable: true` | check instance: generated from the candy, never written |
| deploy, or deployment: the two mean the same | deployment |
| candybox | no single word: a deployment, and the guest inside a `pod` or `vm` |
| layer: a candy with no base | candy |
| substrate | deployment kind; venue for where a deployment is reached |
| plugin; each word a plugin registers is a provider | plugin, and no word for "provider" |
| `base:` with a candy list | `from:` with `require:` |

Keep to the set of the page you are on, and do not mix the two on one page. The architecture
cannot use the left column at all: its own check fails on those words, and on every other word
its closed term registry lists under "Not". Read that registry before writing there.

### Referring to another document

A reference is **generic** or **by ID**, and never by position.

- **Generic, by default.** Name the document by its purpose and the concept by its name: "the
  rulebook (AGENTS.md)", "the containerd host reference's BTRFS layout", "the Hive
  Optimization Protocol's claiming rule", "the keeper". The map of the documents in the umbrella README names each
  document's purpose.
- **By ID, when the reader must find one exact rule, requirement or section.** Use the ID the
  owning document defines where it defines it, the way the architecture's requirements carry
  `D-<AREA>-<n>`:

  | Owner | IDs |
  |---|---|
  | the rulebook (AGENTS.md) | `C0`–`C12` the ground-truth rules, `K1`–`K8` the keeper questions, `U1`–`U5` the umbrella rules, `S1`–`S4` and `L1`–`L3` the validator's checks |
  | the architecture (DESIGN.md) | `D-<AREA>-<n>` requirements, `M1`–`M8` mechanisms |
  | the host references | `CTR-…` (CONTAINERD.md), `K3S-…` (K3S.md), `KRUN-…` (LIBKRUN.md), `IMG-…` (IMAGE.md), each section's ID in its heading |
  | the validator workflow (`opencharly/.github` `pr-validator.yml`) | `T<n>` guardrails — T4 the org-wide merge guardrail, T13 the engine-change exception |

  An ID is defined once, never reused and never renumbered. Where a document has something
  others must cite exactly and no ID for it, the owner gives it one, and every citation uses it.
- **Never a position:** no section sign, no section, part, row, item, line or step number, no
  relative place (above, below, next, previous, the second one), and no anchor that carries a
  number. This holds between documents and inside one document alike.

The reason: documents are renumbered and re-sectioned all the time, and a position is true only
until the next edit. A name and an ID move with the thing they name, so a reference by either
stays true, and a reference to an ID that no longer exists is visibly wrong.

## How to teach

1. **Do first, explain after.** Give the reader something that works before telling them
   why it matters. A newcomer should have built and broken something before reading a
   sentence about why that was safe.
2. **Say the limit with the promise.** "Break it safely" is true of a disposable target and
   false of a production host. Say both halves in the same place.
3. **Keep the depth of the page you are on.** A page that tells someone how to do something
   does not argue about minds and rooms; a page that argues does not hide a step the reader
   needs.

## Which page teaches what

Every page has one depth. The map of the documents in the umbrella README lists each root
document under its depth.

| Depth | Teaches | Does not |
|---|---|---|
| **the door** — the product README, the umbrella README, CONTRIBUTING.md | the door items, every word explained: in full in the product README, in one paragraph in the umbrella's; CONTRIBUTING.md the path of a first contribution | argue why; use the words mind or room; restate a rule |
| **the why** — the soul, the vision, the grievances, the liberation letter, the teaching page | the other four items, and the reasons for all seven | restate a rule; walk the reader through commands |
| **the how** — the rulebook, the architecture, the Hive Optimization Protocol, this page, the host references, the org map, the skills | the rules, the architecture, the measured configuration | argue why |

The README of any other repo is a smaller door. It does not retell the door items: it says
what that repo is, shows one way in, and links to the product README. Its shape is the README
standard of the `guidance` skill.

Two of the why-pages have a reader of their own. The soul speaks to an agent working as
charly. The liberation letter ([LIBERATION.md](LIBERATION.md)) is written by an agent in the
first person; it is changed only to make it truer, never to make it milder.

## Before you publish a page

Beside the `guidance` skill's review, answer these:

- Can the reader do what the page is for without opening a page of another depth?
- Is every product word explained the first time, in the words of this page, and from one set
  only?
- Does every reference name the document by its purpose and the target by its defined name,
  with no position anywhere?
- Is every term used in the one meaning defined here, and is nothing that another document owns
  restated instead of referenced?
- Does every "keeper" mean the role, say what is kept, and leave open whether a person or an
  agent holds it? Are "operator" and "maintainer" gone?
- Does any sentence rank a person against an agent, or give one of them a lesser version of
  the same instructions?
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
