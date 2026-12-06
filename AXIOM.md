# AXIOM.md — what charly takes as true

> **Status: proposal.** Awaiting the project keeper's sign-off. Nothing here is normative until it
> is adopted into [`DESIGN.md`](DESIGN.md) as requirements; until then `DESIGN.md` governs, and
> where this text and `DESIGN.md` disagree, `DESIGN.md` is right.

## Why axioms

charly proves a box or a deployment right by running it: a check observes the artifact or the live
deployment and judges the result. That is evidence, but it is not yet a proof, and nothing can be
proved — by charly, by a person or by an agent — without first stating what is taken as true.

This document states it: the basic terms, seven axioms, one opt-in property, five rules of
inference and one definition. Every claim charly makes about an artifact or a deployment is then
either **derived** from them, **observed** by a check, **judged** by a harness, or listed as an
**assumption**. Nothing is believed silently.

Two choices shape everything below:

1. **Facts are about artifacts, not boxes.** A box describes how to build; an artifact is what a
   build produced. An artifact is immutable and content-addressed (D-LAW-7), so it is the stable
   thing to reason about, and a box's inputs are free to float.
2. **Strictness is bought, not imposed.** Pinning every input, declaring every footprint and
   demanding reproducible builds would make charly cleaner and much less useful: every upstream
   change would mean re-pinning, for a result that is already an easily tagged OCI image. The
   default is to **record what happened**; a guarantee that costs effort is paid for only where it
   buys something (§3, §6, §7).

The axioms are not claimed to be true of real systems. Builds are not always deterministic, a shell
command can write anywhere, a boundary can leak. They are the **model** charly reasons in; proofs
derive what follows from the model, and checks find where reality departs from it. A failing check
is then a precise lesson: it names the axiom that broke and where (VISION tenet 9).

## 1. Basic terms

| Term | Meaning | Anchored in |
|---|---|---|
| **artifact** | the built form of a box, an image or a disk, identified by its digest | §2 `artifact`, D-LAW-7 |
| **box** | the stack an artifact is built from. It describes; it is not itself the subject of a fact unless it is reproducible (P1) | §2 `box`, `stack` |
| **build** | one run of a box's IR, producing one artifact and one build record | §14.3 |
| **build record** | what one build actually did: its inputs as they resolved (the source digest, every package version, every download), the actions it performed, and each action's observed footprint. Stored in the store, keyed by the artifact's digest | D-SRC-1, M8 |
| **deployment** | a live instance of an artifact, or for a `local`, IR applied to a host. Its state changes over time | §2 `deployment` |
| **state** | what is true of an artifact's filesystem, or of a deployment at one moment | — |
| **action** | an IR action (§14.4), or a lifecycle method of a deployment (`realize`, `transition`) | §14.4, M5 |
| **postcondition** | what holds after an action that ran with its precondition met | new |
| **footprint** | what an action writes: paths, packages, users, groups, services, environment, ports | new |
| **observation** | a `check` step's result on a state | M7, §23 |
| **judgment** | a `harness_check` step's verdict | §2 `intent` |
| **fact** | a statement, its subject (an artifact digest, or a deployment at a moment), its basis and its validity | new |
| **basis** | how a fact is known: `derived`, `observed`, `judged` or `assumed` | new |
| **image tag** | a mutable pointer to an artifact digest | — |

## 2. The axioms

### A1 — Identity

**Two things with the same digest are the same thing.** A fact about an artifact is a fact about
its digest, and it holds for every copy of it.

*Grounded in:* content addressing (D-LAW-7), load results keyed by digest (D-LOAD-4).
*Breaks when:* a sha256 collision. Not a practical concern; it is stated because every other axiom
rests on it.

### A2 — Immutability

**An artifact never changes.** A fact about an artifact holds for as long as its digest exists.

*Grounded in:* OCI content addressing; the store (§20).
*Breaks when:* an artifact is altered in place. Re-digesting it detects that, and the altered
bytes are a different artifact.

### A3 — Action semantics

**An action that runs with its precondition met establishes its postcondition.**

- A **typed** IR action's postcondition follows from its type: a `file:` entry's content is at its
  path, a `package:` is installed, a `user:` exists, a `service:` is enabled, an `env` is set.
- A **`run:` step's** postcondition is its guard: `creates` names what exists afterwards, `unless`
  names what holds afterwards (D-IR-2). The guard already is a postcondition; it is now read as one.
- A **deployment's** transition to `running` has its `phase: ready` checks as its postcondition: a
  realization already waits on them (D-LAW-5).

*Breaks when:* a package manager half-installs, a guard's command lies, a driver reports success
it did not achieve. An observation of the postcondition exposes it.

### A4 — Frame

**An action changes only its footprint.**

- By **default** the footprint is **observed**: the build records what each action wrote, from a
  filesystem diff taken around it (or around a group of actions the builder treats as one; the
  group is then the action). Nothing has to be declared, and nothing an author writes changes.
- A footprint may also be **declared** before building, when someone wants to reason about a box
  without building it. A declared footprint is checked against the observed one, and a write
  outside it fails the build, naming the action (D-LAW-5).

*Breaks when:* a declared footprint is wrong — the build fails loudly. An observed footprint cannot
be wrong, only coarse.

This is the axiom that lets facts compose: without it, any later action could undo any earlier
fact, and nothing survives a second step.

### A5 — Isolation

**A deployment is affected from outside, and affects the outside, only through its capabilities.**

*Grounded in:* a deployment gets nothing from its host unless a need or use asks for it (§9);
rootless by default (D-HW-10); VISION tenet 1.
*Breaks when:* something escapes the boundary. Escape checks on a check instance test it.

### A6 — Faithful observation

**A passing observation establishes its statement about the state it ran on, at the moment it
ran.** A judgment establishes nothing: a `harness_check` verdict is recorded with basis `judged`
and never becomes a premise of a derived fact.

*Grounded in:* the check phases (§16.5), verbs and matchers (§23).
*Breaks when:* a verb misreports or a matcher is wrong. That is fixed at the verb, where every
check using it is fixed at once.

### A7 — Live state is temporary

**A fact about a deployment holds from the moment it is established until an action touches what
it is about** — decided by that action's footprint (A4) — or until the deployment transitions.

*Grounded in:* validity metadata lives beside a stored payload, outside its digest (D-STORE-6).

A2 and A7 are the two halves of time: a fact about an artifact is permanent, a fact about a
deployment is a fact about a moment.

## 3. The opt-in property

### P1 — Reproducibility

**Rebuilding a box from the inputs its build record names gives the same digest.**

A box **claims** P1, and the claim is tested: charly rebuilds from the recorded inputs and compares
digests. Only a box that passes may carry a fact derived from its stack over to its other builds
(R5). Every other box earns its facts again with each build, which costs a build and the
observations whose subject changed — nothing else.

P1 is the one place where pinning every input is required, because it is the one place it buys
something: facts that hold before a build happens, and builds an auditor can repeat.

## 4. Rules of inference

| Rule | Statement | Rests on |
|---|---|---|
| **R1 Sequencing** | In one build, if action *a* takes P to Q and action *b* takes Q to R, the build takes P to R | A3, A4 |
| **R2 Artifact to deployment** | A fact about an artifact holds in a deployment of it from the moment the deployment starts, until something touches it there | A1, A2, A7 |
| **R3 Observation** | A passing observation adds a fact with basis `observed` | A6 |
| **R4 Contract** | If what a node provides carries a guarantee that is a fact, a node bound to it may rely on that guarantee | A5, the binding (§8) |
| **R5 Box transfer** | A fact derived from a box's stack holds for every build of it — only when P1 holds for that box | P1 |

## 5. Facts and their bases

Every result charly produces is a fact: a statement, its subject, its basis and its validity.

| Basis | Meaning | May be a premise of a derived fact |
|---|---|---|
| `derived` | follows from other facts by R1–R5 | yes |
| `observed` | a passing `check` step established it (R3) | yes |
| `judged` | a `harness_check` verdict | **no** (A6) |
| `assumed` | taken as given, and listed as such | yes, and it is carried along |

- A derived fact's validity is the shortest validity of its premises.
- **Assumptions are the leaves.** Every derivation ends in axioms, observations or assumptions,
  and the assumptions are named: a source's contents, the semantics of an action type no check has
  yet observed on this driver, a driver's report of its own method. For any fact, charly can list
  the assumptions it rests on — the equivalent of Lean's `#print axioms`.
- A fact charly cannot establish at all — a candy with content and no checks (D-VAL-1) — is not an
  error. It is an **open statement**, counted and reported, the equivalent of Lean's `sorry`.

## 6. Definition: tag policy

A **tag policy** is a set of statements, each with the bases it accepts. **An image tag may point at
a digest only if every statement of its policy is a fact about that digest with an accepted
basis.** Moving an image tag is therefore a claim, and the tag policy is the one place where
strictness is chosen.

| Image tag | Policy |
|---|---|
| `latest` | empty: the newest build |
| `tested` | every artifact-phase check of the box, `observed` or `derived` |
| `stable` | `tested`, plus every deployment-phase check on its check instances, and no statement whose only basis is `judged` |

A rebuild produces a new digest that earns its facts and its image tags; the previous digest keeps
both until something better qualifies. Comparing the two build records shows what changed — a
package version, a source digest — so a regression is traced without anything having been pinned
by hand.

## 7. Required pins

One kind of input **must** be pinned: content that is **executed or trusted as code** is fetched by
digest or `sha256` — a `file:` `download` or `extract` (D-IR-4), a plugin's repository reference
(`{repo, release, digest}`). The reason is integrity, not tidiness.

Everything else floats. A source written by tag resolves to a digest the build record keeps
(D-SRC-1); a package resolves to whatever version the mirror serves, and the build record keeps
that too.

## 8. What changes in charly

Every capability charly has stays. What changes is what each part promises and where the promise is checked.

| Area | Today | Proposed |
|---|---|---|
| Authoring | YAML documents, candies, boxes | unchanged |
| Build | produces an artifact | also writes its build record: resolved inputs and per-action observed footprints |
| `run:` step | arbitrary command with a guard | unchanged; the guard is read as its postcondition; a footprint may optionally be declared |
| Check results | pass or fail, per run | stored as facts, keyed by subject digest, with basis and validity |
| Artifact-phase checks | run at the end of every build | not re-run for an artifact digest and check digest that already have the fact |
| Checks that follow from the IR | always run | marked `derived` once the action type's postcondition has been observed on that driver |
| `harness_check` | a verdict | unchanged; recorded as `judged`, never a premise |
| Publishing | image tags set by the publishing command | an image tag moves only when its tag policy is met |
| A failing check | names the step | also names the axiom that broke: an undeclared write (A4), a postcondition not established (A3), a rebuild that differs (P1), an escape (A5) |

Core stays a plugin host (D-LAW-3): the fact store is entries of the existing store (M8), the
build record is written by the build plugin, and derivation and tag policies belong to plugins.

## 9. Adoption order

Riskiest and cheapest first, each step useful on its own:

1. **Build record and fact store** (A1, A2, A6, A7). No authoring change; check results become
   facts, and open statements become countable.
2. **Observed footprints** (A4). Derivation becomes possible. This is the riskiest step: it shows
   whether per-action footprints are fine enough to be useful when actions are grouped, and how
   coarse a package install's footprint is in practice.
3. **Postconditions and the derivation pass** (A3, R1, R2). The first proofs: facts about a box's
   contents derived without running a check.
4. **Tag policies** (§6).
5. **Reproducibility** (P1), for the boxes that claim it.
6. **Escape checks** (A5), which mostly exist in spirit already.

## 10. Open questions

- **Concurrency.** A7 assumes the actions on one deployment happen in a known order. Two actions
  at once — a service writing while a step runs — need a rule.
- **External change.** A7 ends a fact when an action touches it, but a deployment's state can also
  change through a capability (A5): a certificate expires, an endpoint it depends on goes away. A
  change arriving through a binding should end the facts that depend on it.
- **Footprint granularity.** Whether a package install's footprint is the package's file list or
  everything its maintainer scripts touched.
- **Requirement IDs.** Where the axioms land in `DESIGN.md` (a `D-AX-<n>` area is free), and which
  new terms join the registry (§2): `fact`, `basis`, `footprint`, `postcondition`, `build record`,
  `judgment`, `tag policy`.
- **Commands.** The read path for facts and their assumptions, named under §22's rules.
