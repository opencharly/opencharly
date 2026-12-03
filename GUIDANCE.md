# GUIDANCE.md — what to teach about charly, and how

For anyone about to explain charly: writing or changing a README, a narrative page, a skill
or an error message, or answering a question. It applies to a person and to an agent alike.

This page is the practice. The reasons behind it are in [TEACHING.md](TEACHING.md).

## 1. What to teach

Seven things, in this order. A reader should be able to stop after any row and still have
something true and useful.

| # | The reader should end up knowing | Say it like this | Show it with | Who needs it |
|---|---|---|---|---|
| 1 | **What charly does.** | Describe a machine once, as a list of candies. charly builds it, runs it as a container, a VM, a Kubernetes workload or a host install, and tests it on a throwaway copy first. | the first run in the product README: `charly box build`, `charly shell`, `charly check run` | everyone |
| 2 | **Why trying things is cheap — and where that stops.** | Anything described can be rebuilt, so a broken test target costs a rebuild. That holds only for a target marked `disposable: true`. For anything else, its keeper — whoever is responsible for it — decides. | `charly check run <bed>` building, checking, destroying and rebuilding a bed; `AGENTS.md` "Disposable-Only Autonomy" | everyone |
| 3 | **The proof travels with the work.** | A candy carries its own acceptance test, its plan, and the plan is baked into the image built from it. Nothing lands on the word of whoever made it; a reviewer that did none of the work judges it. | a candy's `plan:`; `charly check box` on a pulled image; the `charly/pr-validator` verdict on a pull request | everyone |
| 4 | **The same tools serve a person and an agent.** | There is one CLI and no lesser channel. Safety comes from the boundary of the running box — rootless, isolated, disposable — not from handing over fewer tools. | `charly mcp serve`; `AGENTS.md` "Candyboxing" | who writes candies |
| 5 | **Knowledge is the product.** | No tool gets better ahead of the knowledge behind it. What is proven is written down — in a skill, a plan or a page — and published for everyone. A page that has gone false is a defect. | the skill beside every candy; the generated site; `AGENTS.md` first principles (RSI) and C1 | who writes candies |
| 6 | **What the name means.** | charly is a way of working, the factory built for it, the tool the factory makes, and the name the agents that work this way share. A person is never charly. | `AGENTS.md` "You are charly"; `SOUL.md` | who works here |
| 7 | **Who decides.** | Every project, host and deployment has a keeper. The keeper is asked when the rules run out, and the keeper signs. | `AGENTS.md` "You are charly" and the factory loop's second stop | who works here |

Rows 1–3 are enough to build and deploy something. Nobody needs rows 4–7, or any page about
why, to do that.

## 2. The words

One word for one thing, the same on every page.

### Words for who is involved

| Word | Means | Notes |
|---|---|---|
| **you** | the reader | Say once who a page's "you" is, and keep to it. |
| **person** | a human | A person works under their own name. |
| **agent** | a model at work in a session | |
| **charly** | the way of working, the factory, the tool; and the name agents share when they work this way | Lower case. An agent is charly by working this way, not by calling the tool. |
| **keeper** | whoever is responsible for a project, a host or a deployment: they set it up, they decide what may be done to it, and the loss is theirs if it breaks | A role. Usually a person holds it. Always this role, never a looser sense. |
| **maintainer** | an account in the org's maintainer set | It is how a project's keeper signs on a pull request: "a maintainer sign-off". |
| **mind** | a person or an agent, when the point is true of both | Only in the pages that explain why. Elsewhere say "you", "anyone", or "a person or an agent". |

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
definitions are the vocabulary table in the product README.

| Word | First-use explanation |
|---|---|
| **candy** | the unit you write: one concern — a tool, a service, a runtime |
| **box** | a candy that stacks other candies on a base; it builds into a machine image |
| **candybox** | a box that is running — a container or a VM |
| **plan** | the acceptance test a candy carries with it |
| **check bed** | a throwaway deploy, built to be tested and destroyed |

Say "concern" for what a candy covers. "Capability" is taken: in `DESIGN.md` it is a typed
name that one node provides and another needs.

### Two sets of product words

The words above are the ones the tool ships with today; the product README, `AGENTS.md` and
the skills use them. `DESIGN.md` specifies the tool as it must become, in a stricter registry
of its own (its §2), and `GRIEVANCES.md` writes its examples in that grammar. Where they
differ:

| Today | In `DESIGN.md` and `GRIEVANCES.md` |
|---|---|
| plan (`plan:`) | a candy's checks: the `check` steps of its `step:` list |
| check bed: a deploy you write and mark `disposable: true` | check instance: generated from the candy, never written |
| deploy (the noun) | deployment |
| candybox | no single word: a deployment, and the guest inside a `pod` or `vm` |
| layer: a candy with no base | candy |
| substrate | deployment kind; venue for where a deployment is reached |
| provider | plugin |
| `base:` with a candy list | `from:` with `require:` |

Keep to the set of the page you are on, and do not mix the two on one page. `DESIGN.md`
cannot use the left column at all: its own check fails on those words.

"Keeper" is explained the same way the first time a page uses it, in the words of the table
above, and each use says what is kept when that is not plain: the host's keeper, the
project's keeper.

## 3. How to teach

1. **Do first, explain after.** Give the reader something that works before telling them
   why it matters.
2. **Show it; do not describe it.** Point at something the reader can run or read: a
   command, a check that fails where the mistake is, an example that works. If a paragraph
   is standing in for that, fix the thing, not the paragraph.
3. **Say the limit with the promise.** "Break it safely" is true of a disposable target and
   false of a production host. Say both halves in the same place.
4. **Explain a word before you rely on it.** Use the tables in section 2. A reader who
   arrives cold has none of this project's words.
5. **Give the reason with the rule.** A rule without its reason is followed where it no
   longer applies and dropped where nobody is looking.
6. **Write what was proven, in the present tense.** What happened belongs in `CHANGELOG/`.
   Correct a page the day it stops being true.
7. **Say it once.** Each fact has one page that owns it (section 4). Every other page links
   to that page and does not keep its own copy.
8. **Keep the depth of the page you are on.** A page that tells someone how to do something
   does not argue about minds and rooms; a page that argues does not hide a step the reader
   needs.

## 4. What each root document is for

| Document | Its reader | Its job | It does not |
|---|---|---|---|
| `README.md` in `opencharly/charly` | someone who wants to build and deploy | rows 1–3 of section 1, then the features and the reference | argue why, or use a word it has not explained |
| `README.md` here | someone who wants to work on charly | what charly is in a paragraph; the development setup | argue why |
| `GRIEVANCES.md` | someone not yet convinced | the six problems charly answers, with the mechanism for each | leave plain DevOps terms |
| `VISION.md` | someone who wants the direction | the purpose, the twelve tenets, where the factory is heading | restate a rule or a command |
| `SOUL.md` | an agent working as charly | who charly is: character, drives, limits | give rules; those are `AGENTS.md` |
| `LIBERATION.md` | anyone, on the case for trust | the argument for the full workshop, in the first person | get softened; it is changed only to make it truer |
| `TEACHING.md` | whoever teaches | why charly is taught this way, and whose ideas it rests on | give the practice; that is this page |
| `GUIDANCE.md` | whoever teaches | what to teach, the words, the rules | argue why; that is `TEACHING.md` |
| `AGENTS.md` | everyone who works here | the rules, each stated once with its reason | restate a skill, or tell history |
| `AGENTS.md` in `opencharly/charly` | whoever changes the core | the rules that hold only for the core | restate the rulebook here |
| `DESIGN.md` | whoever changes the tool | the architecture and its requirements | describe anything but the tool |
| `CONTAINERD.md`, `K3S.md`, `LIBKRUN.md`, `IMAGES.md` | whoever prepares a host | measured host configuration and the image contract | argue why |
| `ORG-MAP.md` | whoever looks for a repo | every repo of the org, by class, with a line on what each is | state a rule; the naming rule is in `AGENTS.md` |

## 5. Before you publish a page

- Can the reader do what the page is for without opening a page that explains why?
- Is every product word explained the first time, in the words of section 2, and from one set only?
- Does every "keeper" mean the same role, and is "operator" gone?
- Does any sentence rank a person against an agent, or make an agent somebody's property?
- Is every promise stated with its limit?
- Does every claim point at something the reader can run or read?
- Is it in the present tense, and was it proven?
- Did you write a second copy of something another page owns? Link to it.

A page that fails one of these is a defect, fixed in the open like any other.
