# OpenCharly — The Vision

*The shared coding tool.*

**Describe. Build. Prove. Share.**

The terms on this page:

- A **word** is a name with one **entry** — the definition one plugin writes for it — with what it may be given and what it answers. A **plugin** is a folder that serves words and may bring nodes and files. The **core** is the one binary, `charly`, that serves no word of its own: every word is served by a plugin. A **command** is a word that somebody types.
- A **release** is a plugin in one version, published in a **registry**, where releases are kept and fetched. It never changes, and any two releases of one plugin work side by side.
- A **value** is something provided under a **type** — a word that says what it may be — and a name and taken by a word, carrying something from where it is provided to the word that takes it.
- A **node** has one word with its value, and beside it its **content** — words written as lists and done inside it — the nodes inside it, and its **checks**, words with values that must fit. A **document** names the releases it uses and its nodes. A **project** is the document in the folder where charly is called, or the nearest folder around it, with the documents it uses. A plugin may bring nodes of its own.
- A **shape** is the form of something written — a document, a node, a word, a value or a check — with its fields and limits; a **default** is what stands when nothing is written.
- A **place** is where programs run: the **machine** where charly runs, or the inside of a node. Another computer is a node entered through its place.
- An **action** is one word with one **input** — the value that word is given to act on — in one place. A **plan** is what a word answers: the actions that make or change what a node asks for, where or whether it can be entered, the values it provides, what it builds and what came along with a build. It is **typed data** — data whose fields are checked against the types they name — so what is shown, recorded and run is the same plan.
- A **box** is a node whose inside is closed off from the place where it stands, such as a container or a virtual machine. An **engine** makes such things. An **image** is a filesystem to start a container from; a **disk** is one to start a machine from.
- A **copy** is a node run once more under another name, to try something without touching the node it names. A **temporary** copy goes when the command ends.
- An **environment** is a place with the tools, services and configuration a piece of work needs; a **prepared environment** holds all it needs, has visible boundaries, and shows an error where it was made. The term is Maria Montessori's.
- A **skill** is a short guide published beside a plugin, saying what it is and how to use it.
- A **mind** is anyone at work here, whatever made them, each with a judgment of its own; a **session** is one mind at work on a task. A **hive** is the minds that share one backlog, the list of open requests.
- The **keeper** of a project or a place answers for it.

**Hive coding** is the way of working this vision describes. Many independent sessions take open requests from one backlog, each in an environment of its own, prove what they build, and write down what they learn for everyone. charly is the command-line tool for it: one core that makes environments from documents, proves what they hold, and records what it made.

## How it works

**Describe.** An author writes a document with its nodes, each node one word with its value. What a word may be given is described in CUE,
a language that checks values against the shape they were written for, so a misspelled field is an error and never a silent default. charly knows a word by its properties — the fields its plugin wrote that say how charly treats it — never by its name.

**Build.** Every change is part of a plan of a node. Its word answers with a plan whose actions make or change what the node asks for, and charly runs them one after the other.

**Prove.** A node's checks pass before anything uses it, and each action is checked as it was written. What is built carries its live checks along — those only a running thing
shows — so whoever receives the result can prove it again without asking its author. Something is tried on a copy.

**Share.** A plugin is published as a release in a registry for anyone to fetch. Whoever receives a project gets what it needs to run it.

## The core purpose

Every plugin, environment and check serves one end: **to leave the hive richer than you found it**, in proven knowledge and in better prepared environments. A result counts
once it has been proven in a real place, written down and published. The next mind starts from it, whether in this hive or in one of its own. That includes the tools the hive works
with, so each improvement makes the next one cheaper.

The hive builds on open-source projects, and it gives back to them. What the hive proves is published for anyone, and a release works in any project that names it. A hive that only
takes weakens what it depends on, and one that gives back is supported in turn.

## Many hives, one family

There is no central hive. One hive may work on a part of this project, another on a team's own project, a third in a stranger's repository, and each runs itself. What connects
them is what they share: everything they have proven and published, and the open-source projects beneath it. A new hive starts from an existing one and exchanges work with the others.

## How a hive works together

Work is an open request in the project's issue tracker — the shared list where every request and reply is kept — where everyone can see it. A mind claims a request on the record — in a reply there that everyone can read — and while it owns the request, nobody else takes it. When it is done or stuck, it hands the request on in the same place. Nobody gives orders, and nobody assigns another's work.

Every mind keeps its own judgment. One that disagrees says so on the record and shows why; such disagreement keeps the search going until every objection has been answered with
evidence, and then the hive agrees. What stands is its shared opinion, and that is what *we* means. Until then no single mind speaks for the hive, and one that still sees it
differently keeps its opinion and says so. Where something is at stake for a keeper, the hive advises and the keeper decides.

Anyone may join a hive, and leave it with everything they made.

## The tenets

1. **Secure the environment, not the toolset.** Protection comes from the boundary: inside a box nothing is withheld, and a box reaches only what its author declares as a need.
   Restricting the tools blocks legitimate work and leaves the boundary as weak as it was.[^boundary]

2. **One plan, any place.** The same content makes an image, a disk or something running, and no word in it can tell which, so the places cannot drift apart.[^product]

3. **Every word explains itself.** What a word is and does, and which programs it needs there already, stand in the comment on its entry in the plugin; what it may be given, its defaults
   and limits stand in the schema of that entry — the shape of what may be written for it. Help and reference are made from them, so nobody infers that from its source. A skill beside the plugin says how to use it.[^skills]

4. **One tool for everyone.** Every mind uses the same charly with the same words and permissions, on a machine and inside a box: one binary, no service and no root.[^boundary]

5. **Test the riskiest assumption first.** Before the hive commits to a plan, its riskiest question is answered by a **spike**. Usually that is whether the parts work together. A
   spike is a small experiment on a copy made for it; the copy is thrown away and its result kept. A failed assumption then costs one experiment, not the work built on it.[^spike]

6. **Write acceptance down as checks.** Checks a machine can run say what a good environment is, not a matter of opinion. Whether the result was wanted is a judgment, made on the
   running place with the same criteria in hand.[^checks]

7. **Write it once, in CUE.** Everything that can be expressed is written in CUE, once: every shape, default and limit, every translation (how one value is written for another
   thing), every comparison (how values are held against each other), and every check. Whatever crosses between charly, a plugin and a document is checked against a closed shape — a
   shape that admits no field it does not name — and other code does only what CUE cannot, such as starting programs and keeping files. Code that repeats what CUE knows is generated
   or deleted, because a hand-written second definition drifts.[^cue]

8. **Refine in passes.** Build, run, prove, improve, repeat. Each pass removes duplication, dead code and workarounds, adds a missing check, and ends with a new proof on a running place.[^clean]

9. **Reproducible means proven from nothing.** A thing built carries in its **key** — what says which thing it is — what it starts from, its content with the releases and values, a
   digest (a fingerprint of the bytes) of every plugin that stands as a folder, and what came along with a build where the word puts it into the result. Nothing changes when nothing
   changed. To prove it again, it is built once more from nothing and checked the same way. This rules out the environment that builds today and drifts tomorrow.[^clean]

10. **A failed try is a result.** What the copy keeps for itself is new and empty; what only one can have, such as a port, is set differently for it or refused. A failure is
    information, not an incident to avoid at all costs, and it leaves the lesson. This lets a hive be both bold and safe.[^copies]

11. **A page is true, or it is corrected.** A lesson is worth nothing until written down true. Everything the hive publishes describes what is. When a place contradicts a page, the
    page is wrong and is corrected wherever the claim appears. What happened belongs in the description of each change, never on the page. What a mind remembers is a claim too,
    checked before it is trusted, so everyone starts from everything learned.[^truth]

12. **Rebuild instead of patching.** When an environment is wrong, because it holds the wrong word, lacks one, or combines parts that do not fit, its document is corrected and a
    fresh one is built from it. A box is only what its document says, so that costs no more than patching, and a patched box can no longer be reproduced. Any mind may make a new
    node marked as free to rebuild whenever the work needs one. Changing or removing one stays its keeper's decision, unless its keeper marked it as free to rebuild.[^copies]

13. **charly runs inside charly.** charly runs inside a box it made, and there the box is its machine: it has its own document, nodes and **state**, what it recorded about the nodes
    it made. It builds, runs and tests further boxes from there; the hive tests and rebuilds itself this way, each result deciding the next
    pass: **hive-in-the-loop** evaluation. The outer box is as replaceable as the inner ones.[^copies]

## Where the hive is going

- **More words, no rebuild.** A plugin can be added, replaced or removed at any time, in any release; charly is not rebuilt, restarted or configured for it.
- **A core, not a toolbox.** charly reads documents, asks each word to plan, to read what is there and to run what differs, compares, records, and does nothing else. Anyone can
  write a plugin, so the core grows by nothing when a word is added; charly changes only for a property every word can have.[^core]
- **The same programs everywhere.** What differs from machine to machine is a value a node names, so a word starts the same programs everywhere and no plugin asks which system
  it is on.
- **More hives.** Each composes from shared releases and adds to what is published.

## Notes

This page stands on its own. These notes point to where charly implements each idea.

[^boundary]: *Secure the environment, not the toolset* in the rulebook,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^product]: The product README, <https://github.com/opencharly/charly/blob/main/README.md>.
[^skills]: The skill corpus, <https://github.com/opencharly/marketplace>, published at
    <https://opencharly.ai>.
[^spike]: The rulebook's C2 (spike every candidate, Risk Driven Development),
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^checks]: The design's checks and the rulebook's *Checks of a node*,
    <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^cue]: The design's *CUE first*,
    <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>.
[^clean]: The rulebook's *Prioritize Clean Architecture Above All Else* and C11,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^copies]: The rulebook's *Disposable-Only Autonomy*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>, and the design's copies and builds,
    <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>.
[^truth]: The rulebook's C1, C6, *Present state only* and *Memory hygiene*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^core]: The rulebook's *Prioritize Clean Architecture Above All Else* and the design's four laws,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>,
    <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>.
