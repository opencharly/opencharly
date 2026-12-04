# GUIDANCE.md — what to teach about charly, and how

For anyone about to explain charly: writing or changing a README, a narrative page, a skill
or an error message, or answering a question. It applies to a person and to an agent alike.

This page holds what to say about charly and the words to say it in. How any page is written
— present state only, one owner per fact, the standard shape of a README, a rulebook and a
skill, the cold reader who tests it — is the `guidance` skill (`.agents/skills/guidance/`),
and is not repeated here. The reasons behind this page are in [TEACHING.md](TEACHING.md).

## 1. What to teach

Seven things, in this order. A reader should be able to stop after any row and still have
something true and useful.

| # | The reader should end up knowing | Say it like this | Show it with | Who needs it |
|---|---|---|---|---|
| 1 | **What charly does.** | Describe a machine once, as a list of candies. charly builds it, runs it as a container, a VM, a Kubernetes workload or a host install, and tests it on a throwaway copy first. | the first run in the product README: `charly box build`, `charly shell`, `charly check run` | everyone |
| 2 | **Trying things is cheap — and where that stops.** | Anything described can be rebuilt, so a broken test target costs a rebuild. That holds only for a target marked `disposable: true`. For anything else, its keeper — whoever is responsible for it — decides. | `charly check run <bed>` building, checking, destroying and rebuilding a bed; `AGENTS.md` "Disposable-Only Autonomy" | everyone |
| 3 | **The proof travels with the work.** | A candy carries its own acceptance test, its plan, and the plan is baked into the image built from it. Nothing lands on the word of whoever made it; a reviewer that did none of the work judges it. | a candy's `plan:`; `charly check box` on a pulled image; the `charly/pr-validator` verdict on a pull request | everyone |
| 4 | **The same tools serve a person and an agent.** | There is one CLI and no lesser channel. Safety comes from the boundary of the running box — rootless, isolated, disposable — not from handing over fewer tools. | `charly mcp serve`; `AGENTS.md` "Candyboxing" | who writes candies |
| 5 | **Knowledge is the product.** | No tool gets better ahead of the knowledge behind it. What is proven is written down — in a skill, a plan or a page — and published for everyone. A page that has gone false is a defect. | the skill beside every candy; the generated site; `AGENTS.md` first principles (RSI) and C1 | who writes candies |
| 6 | **What the name means.** | charly is a way of working, the factory built for it, the tool the factory makes, and the name the agents that work this way share. A person is never charly. | `AGENTS.md` "You are charly"; `SOUL.md` | who works here |
| 7 | **Who decides.** | Every project, host and deployment has a keeper. The keeper is asked when the rules run out, and the keeper signs. | `AGENTS.md` "You are charly" and the factory loop's second stop | who works here |

Rows 1–3 are enough to build and deploy something. Nobody needs rows 4–7, or any page about
why, to do that. The order of the rows is the order of teaching; within a row, show it first
— the "Show it with" column — and say it after.

## 2. The words

One word for one thing, the same on every page.

### Words for who is involved

| Word | Means | Notes |
|---|---|---|
| **you** | the reader | Say once who a page's "you" is, and keep to it. |
| **person** | a human | A person works under their own name. |
| **agent** | a model at work in a session | |
| **charly** | the way of working, the factory, the tool; and the name agents share when they work this way | Lower case, except where a sentence or a heading starts with it. An agent is charly by working this way, not by calling the tool. |
| **keeper** | whoever is responsible for a project, a host or a deployment: they set it up, they decide what may be done to it, and the loss is theirs if it breaks | A role. Usually a person holds it. Always this role, never a looser sense. |
| **maintainer** | an account in the org's maintainer set | It is how a project's keeper signs on a pull request: "a maintainer sign-off". |
| **mind** | a person or an agent, when the point is true of both | Only in the pages that explain why. Elsewhere say "you", "anyone", or "a person or an agent". |
| **room** | the everyday word for a prepared environment: where a mind works — a session, a repository, a running box — with everything it holds | Only in the pages that explain why. Elsewhere name the thing itself. |
| **prepared environment** | Maria Montessori's term: an environment arranged so a mind can work in it without being led — everything within reach, limits it can see, material that shows its own errors | Her term, exactly, wherever her idea is named. Never "prepared room" or "prepared mind". |
| **absorbent mind** | Montessori's term for a mind that takes in its environment without being taught it | Her term, exactly. She means early childhood; these pages extend it to any mind, and `TEACHING.md` says so. |

Do not use, when you mean one of the above: **operator** (the role is the keeper),
**owner**, **your agents** (an agent is not a possession). **User** is right only for
someone using the tool, and for a system user. "Owner" stays right for what is not a
person's role: the session that holds a claim (`OWNING`), the plugin that owns a word, the
skill that owns a lesson.

`SOUL.md` and `LIBERATION.md` also say **model** and **human**, where the point is what
someone is and not what they are doing. Everywhere else the words are agent and person.

A page may name a person and an agent side by side. It does not rank them, and it does not
give one of them a lesser version of the same instructions.

### Words of the product

The first time a page uses one of these, say what it means, in these words. The exact
definitions are the vocabulary table in the product README (`charly/README.md`), which also
holds the words not listed here: layer, deploy, substrate, plugin.

| Word | First-use explanation |
|---|---|
| **candy** | the unit you write: one concern — a tool, a service, a runtime |
| **box** | a candy that stacks other candies on a base; it builds into a machine image |
| **candybox** | a box that is running — a container or a VM |
| **plan** | the acceptance test a candy carries with it |
| **check bed** | a throwaway deploy, built to be tested and destroyed |

Say "concern" for what a candy covers. In `DESIGN.md`, "capability" is a typed name that one
node provides and another needs, and it means nothing else there.

**Target** is the rulebook's word for anything charly would build on, change or destroy: a
deploy, a VM, a host. `disposable: true` is the mark on a target that may be destroyed and
rebuilt unattended (`AGENTS.md`, "Disposable-Only Autonomy").

### Two sets of product words

The words above are the shipped tool's; the product README, `AGENTS.md`, the host references
and the skills use them. `DESIGN.md` specifies the tool as it must become, in a stricter registry
of its own (its §2), and `GRIEVANCES.md` writes its examples in that grammar. Where they
differ:

| The shipped tool | In `DESIGN.md` and `GRIEVANCES.md` |
|---|---|
| plan (`plan:`) | a candy's checks: the `check` steps of its `step:` list |
| check bed: a deploy you write and mark `disposable: true` | check instance: generated from the candy, never written |
| deploy, or deployment: the two mean the same | deployment |
| candybox | no single word: a deployment, and the guest inside a `pod` or `vm` |
| layer: a candy with no base | candy |
| substrate | deployment kind; venue for where a deployment is reached |
| plugin; each word a plugin registers is a provider | plugin, and no word for "provider" |
| `base:` with a candy list | `from:` with `require:` |

Keep to the set of the page you are on, and do not mix the two on one page. `DESIGN.md`
cannot use the left column at all: its own check fails on those words, and on every other
word its §2 lists under "Not". Read §2 before writing there.

"Keeper" is explained the same way the first time a page uses it, in the words of the table
above, and each use says what is kept when that is not plain: the host's keeper, the
project's keeper.

## 3. How to teach

Three rules that are specific to explaining charly. Everything else about writing a page is
the `guidance` skill's.

1. **Do first, explain after.** Give the reader something that works before telling them
   why it matters. A newcomer should have built and broken something before reading a
   sentence about why that was safe.
2. **Say the limit with the promise.** "Break it safely" is true of a disposable target and
   false of a production host. Say both halves in the same place.
3. **Keep the depth of the page you are on.** A page that tells someone how to do something
   does not argue about minds and rooms; a page that argues does not hide a step the reader
   needs.

## 4. Which page teaches what

Three depths. `AGENTS.md`, "Where things are documented", lists every root document; the
`guidance` skill says where a new fact belongs.

| Depth | Pages | Teaches | Does not |
|---|---|---|---|
| **the door** | the product README (`charly/README.md`) and the umbrella `README.md` | rows 1–3 of section 1 with every word explained: in full in the product README, in one paragraph in the umbrella's | argue why; use the words mind or room |
| **the why** | `GRIEVANCES.md`, `VISION.md`, `SOUL.md`, `LIBERATION.md`, `TEACHING.md` | rows 4–7 and the reasons for all seven | restate a rule; walk the reader through commands |
| **the how** | `AGENTS.md`, `DESIGN.md`, this page, the host references, `ORG-MAP.md`, the skills | the rules, the architecture, the measured configuration | argue why |

The README of any other repo is a smaller door. It does not retell rows 1–3: it says what
that repo is, shows one way in, and links to the product README. Its shape is the README
standard of the `guidance` skill.

Two of the why-pages have a reader of their own. `SOUL.md` speaks to an agent working as
charly. `LIBERATION.md` is written by a model in the first person; it is changed only to make
it truer, never to make it milder.

## 5. Before you publish a page

The checks for any page are the `guidance` skill's review. These are the ones only this page
can ask:

- Can the reader do what the page is for without opening a page of another depth?
- Is every product word explained the first time, in the words of section 2, and from one set only?
- Does every "keeper" mean the role, say what is kept, and is "operator" gone?
- Does any sentence rank a person against an agent, or make an agent somebody's property?
- Is every promise stated with its limit?

A page that fails one of these is a defect, fixed in the open like any other.
