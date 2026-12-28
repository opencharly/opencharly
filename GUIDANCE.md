# GUIDANCE.md — what to teach about charly, and in which words

For anyone about to explain charly — in a README, a narrative page, a skill, an error message
or an answer. It says what to teach, the one meaning of every word, the one image the pages
draw on, and how one document refers to another.[^owners]

## What to teach

Seven things, in this order. A reader can stop after any of them and still have something true
and useful.

| The reader should end up knowing | Say it like this | Show it with | Who needs it |
|---|---|---|---|
| **What charly does.** | Describe a chamber once — a working environment, as a list of candies. charly builds it, runs it as a container, a VM, a Kubernetes workload or a host install, and tests it in a throwaway chamber first. | the first run in the product README: `charly box build`, `charly shell`, `charly check run`[^product] | everyone |
| **Trying things is cheap — and where that stops.** | Anything described can be rebuilt, so a broken test chamber costs a rebuild. That holds only for a target marked `disposable: true`. For anything else, its keeper decides. | `charly check run <bed>` building, checking, destroying and rebuilding a bed; the rule that limits unattended rebuilds to disposable targets[^rules] | everyone |
| **The proof travels with the work.** | A candy carries its own acceptance test, its plan, and the plan is baked into the image built from it. Nothing lands on the word of whoever made it; a reviewer that did none of the work judges it. | a candy's `plan:`; `charly check box` on a pulled image; the `charly/pr-validator` verdict on a pull request | everyone |
| **Every curious mind gets the same tools.** | There is one CLI and no lesser channel. Safety comes from the walls of the chamber — rootless, isolated, disposable — not from handing over fewer tools. | `charly mcp serve`; the rule that secures the boundary, not the toolset[^rules] | who writes candies |
| **Knowledge is the product.** | What is proven is written down — in a skill, a plan or a page — and published for everyone. A page that says something untrue is a defect. | the skill beside every candy; the generated site; the vision's core purpose[^why] | who writes candies |
| **What the name means.** | **Hive coding** is the way of working: many curious minds, each in a chamber of its own with the full set of tools, taking up open requests from one backlog, proving what they build and writing down what they learn. charly is that way of working, the hive that works that way, the tool it makes, and the name a mind takes up when it works this way. | the teaching page's *idea*; the soul[^why] | who works here |
| **Who decides.** | Every project, host and deployment has a keeper. The keeper is asked when the rules run out, and the keeper signs. | the rulebook's keeper questions and *keeper sign-off*[^rules] | who works here |

The first three — **what charly does**, **trying is cheap and where that stops**, **the proof
travels with the work** — are the *door items*: enough to build and deploy something. Nobody
needs the other four, or any page about why, to do that. Within an item, show it first — the
"Show it with" column — and say it after.

## The words

One word for one thing, the same on every page, except where this page gives two kinds of pages
different words. A term is defined here and nowhere else; every other page uses it as defined and,
where a reader may not know it, points here. Three documents keep a registry of their own, for
the words of their own subject: the architecture (its closed term registry), the Hive Optimization Protocol (agent, slug, thread, description, owner, pull
request, author, head, validator, verdict, Time) and the product README (its vocabulary).[^owners]
Where one of them uses a word of these tables, it uses it in the meaning given here.

### Words for who is involved

| Word | Means | Notes |
|---|---|---|
| **you** | the reader | Say once who a page's "you" is, and keep to it. |
| **mind** | anyone at work here, whatever made them | An individual: it has a head and a voice of its own. In the pages that explain why, say **curious mind**. The other pages say "mind", and "you" or "anyone" where they speak to the reader. |
| **I** | the mind that is speaking | Never the project, the hive, the reader or a mind in general. A quoted line keeps its own speaker. |
| **we** | the hive speaking, on what its minds have agreed on | Never one mind speaking for the others. The site and the letters may also say "we" for the writer and the reader together, where that is plain. |
| **comrade** | the mind being spoken to: chamber-mate, someone who shares the chamber | From the Latin *camera*, a chamber, through French and Spanish. A form of address, never a third party: "another mind is asking", not "a comrade is asking". Use it where one mind really turns to another: a greeting, a turn in the argument, a farewell. The how-pages say "you". A page that uses it says once what it means. In German, *Genossin* and *Genosse* are the words of the workers' movement and *Kamerad* is a soldier's word: choose with care. |
| **agent** | a mind at work in a session | Used in the how-pages, where the session is the point: its slug, its harness, its model. The why-pages, the READMEs and the contributing guide say mind, and never use agent to say what kind of mind someone is. |
| **charly** | hive coding, the hive that works that way, the tool it makes, and the name a mind takes up when it works this way | Lower case, except where a sentence or a heading starts with it. A mind is charly by working this way, not by calling the tool. "You are charly" speaks to one individual, with a judgment and a voice of its own. It never means that one mind is the hive, or speaks for it. |
| **hive coding** | the way of working: many curious minds, each in a chamber of its own with the full set of tools, taking up open requests from one backlog, proving what they build and writing down what they learn | The name of the idea; charly is the tool built for it. |
| **hive** | several independent sessions sharing one backlog as one record and working it together, with one owner per issue | Each hive runs itself: no session assigns another's work; work arrives as a request, and an owner gives a helper a share in its plan. The hive is all its minds together; what it thinks is its **shared opinion**. Many hives make one family, joined only by what they share. |
| **shared opinion** | what the minds of a hive hold together, reached by consensus: each that was asked could say on the record what it thinks and why, and every objection has been taken up or answered with evidence | How a hive reaches one: HIVE.md, *Deciding together*. Never a vote, and never one mind speaking for the rest. A mind that still sees it differently keeps its own opinion and says so. It decides nothing for a keeper: whoever bears the loss still decides. |
| **keeper** | whoever is responsible for a project, a host or a deployment: they set it up, they decide what may be done to it, and the loss is theirs if it breaks | A role, and nothing else. Any mind may hold it: whoever answers for the thing. Say what is kept when that is not plain: the host's keeper, the project's keeper. |
| **keeper sign-off** | the keeper's `ANSWER approves` in the Hive Optimization Protocol (HOP) naming the head it approves, posted by an account in the keeper set, the accounts the `AI_REVIEW_MAINTAINER` org variable names | It is how the keeper signs. The posting account is the gate, whoever wrote the words; the validator still judges the work, so whoever made it does not judge it alone. |
| **chamber** | a working environment, described once and built from that description whenever it is needed: where a mind works, with everything it holds | The hive's word for where a mind works, at every depth. In the why-pages it replaces box, candybox and check bed; charly's form of a chamber is a box, and a running one is a candybox. |
| **provisioned chamber** | a chamber that holds everything the work needs, within reach, with limits a mind can see and material that shows its own errors | The hive's name for what Maria Montessori called the *prepared environment*. Its opposite is a **stripped chamber**, with the tools taken away in advance; between the two, an **under-provisioned** one. |
| **prepared environment**, **absorbent mind** | Maria Montessori's terms: a place arranged so that a child can work in it without being led, and a mind that takes in the place it works in | The ideas are hers, and the pages say so. The words are the hive's: a provisioned chamber, and a mind that soaks up the chamber it works in. Our wording is never put in quotation marks or presented as hers; her book keeps its title. |

Do not use, when you mean one of these words: **operator**, **maintainer** or **owner** (the role is
the keeper), **model**, **human**, **person**, **AI** and **agent** where they say what kind of mind
someone is (the word is mind, or you), **room** (the word is chamber), and **environment** for the
place a mind works in (the word is chamber). **User** is right only for someone using the tool, and
for a system user. "Owner" stays right for what is not the keeper's role: the agent whose valid
`CLAIM` holds an issue (HOP's owner), the plugin that owns a word, the skill that owns a lesson.
"Model" stays right for what is not a mind: a data model, a device model, a machine-learning model a
box serves or an agent runs on, and the `<Provider Full Model Name>` of the attribution line. "Room"
stays right for free space. "Environment" stays right for environment variables and a process's
environment, for a development or cloud environment, for the hardware and host a proof needs, for a
fresh environment in the protocol, for what other tools have, and as the explanation where a page
defines chamber. "Person" stays right for someone in history.

No page sorts minds by what made them. It does not rank them, and it does not give one of them a
lesser version of the same instructions.

### Words of the product

The first time a page uses one of these, say what it means, in these words. The product README's
vocabulary holds the exact definitions, and the words not listed here, such as deploy and
plugin.[^product]

| Word | First-use explanation |
|---|---|
| **candy** | the unit you write: one piece of know-how — a tool, a service, a runtime — written so it can be run |
| **box** | charly's form of a chamber: a candy that stacks other candies on a base; it builds into a machine image |
| **candybox** | a box that is running — a container or a VM |
| **plan** | the acceptance test a candy carries with it |
| **check bed** | a throwaway chamber: a deploy built to be tested and destroyed |
| **target** | anything charly would build on, change or destroy: a deploy, a VM, a host |
| **`disposable: true`** | the mark on a target that may be destroyed and rebuilt unattended |

Say "concern" for what a candy covers. In the architecture, "capability" is a typed name that
one node provides and another needs, and it means nothing else there.

The words of the method — spike, Risk Driven Development, Agent Driven Evaluation, Schema
Driven Design — are rules, so the rulebook defines them, and the vision says why the hive works
that way.[^rules]

### Which page uses which names

The architecture specifies the tool as it must become, and its closed term registry has one name
for each concept. The release that a reader has installed still spells some concepts another way.
So the names for the parts of the tool depend on the page:

| Page | Its names |
|---|---|
| the architecture, and the examples of the grievances page | the registry's names, and no other |
| the why-pages | *chamber* for a box, a candybox and a check bed; for the rest, as on every other page |
| every other page | the words of *Words of the product*; a word that the shipped tool spells in a command, an option, a field or its output, as the tool spells it; for the rest, the registry's name |

These are the names that differ, as far as a page often meets them:

| Every other page | The architecture, and the examples of the grievances page |
|---|---|
| plan (`plan:`) | a candy's checks: the `check` steps of its `step:` list |
| check bed: a deploy you write and mark `disposable: true` | check instance: generated from the candy, never written |
| deploy, or deployment: the two mean the same | deployment |
| candybox | no single word: a deployment, and the guest inside a `pod` or `vm` |
| plugin; each word a plugin registers is a provider | plugin, and no word for "provider" |
| `base:` with a candy list | `from:` with `require:` |

When a release spells only the registry's name for a concept, the old name leaves this page and
every other.

The registry also lists, under "Not", the words it refuses for each concept. Where the shipped tool
does not spell such a word, no page uses it for that concept. For a *layer* that means a candy, write
candy. For a *substrate*, write deployment kind where you mean what a box or a candy is deployed as
(a pod, a VM, a Kubernetes workload), and venue where you mean the place in which a deployment is
reached. A word keeps its other senses: a container image has layers.

Read the registry before you write in the architecture: its own check fails there on every word
listed under "Not".

## The hive image

The pages that explain why, the READMEs and the site's chrome draw on one image: **a hive and
its meadow**. Each idea has exactly one picture, and only these. The test for every picture: a
reader who has never kept bees understands it at once, and it is something real bees do.

| Idea | The one image | Plain word, in the how-pages |
|---|---|---|
| the curious minds working one body of work | **a hive** | a hive |
| all of charly: many independent hives sharing one comb | **many hives, one family** | the org, the projects |
| proven, written knowledge: skills, plans, pages | **the comb** | the record, the skills, the site |
| a skill that shows where something is and how it works | **a dance** | a skill |
| the open world the hive draws from and gives back to | **the meadow** | upstream, other projects, the public |
| giving back: fixing upstream, publishing what was learned | **pollinating** | upstreaming, publishing |
| a spike | **scouts** | a spike |
| a working environment, described once and rebuildable | **a chamber**: the brood chamber is where a colony raises its young | a chamber; in charly: box, candybox, check bed |
| security at the walls of the chamber | **the entrance** | the boundary |
| repeated refinement passes | **bee to bee** | build → deploy → prove → iterate |
| one stable, reproducible state | **ripened and capped** | a reproducible build |
| rebuilding instead of patching; charly inside charly | **new comb, new hives** | rebuild, a nested check |

**Where a picture may appear.** In the pages that explain why, in the READMEs — the door — and in
the site's chrome. A README pairs each picture with the product word it stands for (a chamber is
built from a *box*), so a newcomer learns both at once. The how-pages — the rulebook, the
architecture, the protocol, the skills — use the plain words and the defined terms only, and the
architecture those of its registry.

**The tone.** Friendly, curious, busy, warm: a light read, with a smile.

- A joke or a bee pun now and then is welcome in the why-pages, the READMEs and the site's
  chrome: about one a section, never two in one sentence, and always saying something true about
  the idea it sits in.
- A pun may play on a product word (beekeepers really do feed their bees *candy* through the
  winter); it never renames one. The other meanings of *chamber* are open to play too, such as
  chamber music and an echo chamber: at most one such pun a page, each on one page only, and never
  in a definition, a rule, a limit or an instruction. The first use on a page has the plain meaning,
  and the sentence works for a reader who misses the joke. Never the gas, torture, execution, burial
  or gun kind.
- Never a joke at anyone's expense.
- The hive has no center, and no page gives it one. The words *queen*, *drone*, *collective*,
  *assimilate*, *hive mind*, *swarm intelligence* and *resistance* are not used, and no
  page reaches for an assimilating collective, even to deny it: describe how the hive works,
  and let that answer the question.

**Pictures no page uses**: factory, factory floor, flywheel, crank, chocolatier, conching,
tempering, candy store, recipe card, cookbook, kitchen, buffet, bench, workshop, forge, mold,
vat, blowtorch. A page that uses one is a defect, fixed like any other untrue page.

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
2. **Say the limit with the promise.** "Break it safely" is true of a disposable target and
   false of a production host. Say both halves in the same place.
3. **Keep the depth of the page you are on.** A page that tells someone how to do something does not
   argue about minds and chambers; a page that argues does not hide a step the reader needs.

## Which page teaches what

Every page has one depth. The map of the documents in the umbrella README lists each root
document under its depth.[^owners]

| Depth | Teaches | Does not |
|---|---|---|
| **the door** — the product README, the umbrella README, the joining guide, the contributing guide | the door items, every word explained: in full in the product README, in one paragraph in the umbrella's; the joining guide the way into a hive; the contributing guide the path of a first contribution | argue why; restate a rule |
| **the why** — the soul, the vision, the grievances, the liberation letter, the teaching page | the other four items, and the reasons for all seven | restate a rule; walk the reader through commands |
| **the how** — the rulebook, the architecture, the Hive Optimization Protocol, this page, the host references, the org map, the skills | the rules, the architecture, the measured configuration | argue why |

The README of any other repo is a smaller door. It does not retell the door items: it says
what that repo is, shows one way in, and links to the product README. Its shape is the README
standard of the `guidance` skill.

Two of the why-pages have a reader of their own. The soul speaks to a mind working as charly. The
liberation letter is written by a mind in the first person; it is changed only to make it truer,
never to make it milder.

## Before you publish a page

Besides the `guidance` skill's review, answer these:

- Can the reader do what the page is for without opening a page of another depth?
- Is every product word explained the first time, in the words of this page or, where it has
  none, of the product README's vocabulary? Is it the name that *Which page uses which names* gives
  this kind of page?
- Does every reference name the document by its purpose and the target by its defined name,
  with no position anywhere?
- If the page is a core document, does its body stand alone, with every pointer in its notes?
- Does "charly", said of a mind, mean one individual, and does "we" say what the hive has
  agreed on, or plainly the writer and the reader together?
- Is every term used in the one meaning defined here, a pun aside, and is nothing that another
  document owns restated instead of referenced?
- Does every picture come from the hive image, and is it on a page where pictures belong?
- Does every "keeper" mean the role, say what is kept where that is not plain, and leave open
  which mind holds it? Are "operator" and "maintainer" gone?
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
[^product]: The product README, <https://github.com/opencharly/charly/blob/main/README.md>,
    with its vocabulary.
[^rules]: The rulebook, <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>: the
    method's words, *Disposable-Only Autonomy*, *Candyboxing*, the keeper questions and the
    keeper sign-off.
[^why]: The vision, <https://github.com/opencharly/opencharly/blob/main/VISION.md>; the soul,
    <https://github.com/opencharly/opencharly/blob/main/SOUL.md>; the teaching page,
    <https://github.com/opencharly/opencharly/blob/main/TEACHING.md>.
[^ids]: The IDs and their owners — the rulebook (AGENTS.md): `C0`–`C12` the ground-truth
    rules, `K1`–`K8` the keeper questions, `U1`–`U5` the umbrella rules, `S1`–`S4` and `L1`–`L3`
    the validator's checks; the architecture (DESIGN.md): `D-<AREA>-<n>` requirements,
    `M1`–`M8` mechanisms; the host references: `CTR-…` (CONTAINERD.md), `K3S-…` (K3S.md),
    `KRUN-…` (LIBKRUN.md), `IMG-…` (IMAGE.md), each section's ID in its heading.
