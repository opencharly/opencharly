# OpenCharly — The Vision

*The hive coding tool.*

**Describe. Build. Prove. Share.**

The usual way to let a mind work safely is to restrict it: fewer commands, no network, no installs. The
restriction protects the host, and it also takes away most of what the work needs. charly protects the host by
isolating the environment instead. A mind gets a complete environment with every tool in it, and the boundary of the environment contains what goes wrong there.

**Hive coding** is the way of working this makes possible. Many independent sessions take open requests from one
backlog, each in an environment of its own, prove what they build, and write down what they learn for everyone.
charly is the command-line tool for it: one program that builds environments, runs them, checks them and removes them.

The terms on this page:

- An **environment** is an operating system with the tools, services and configuration a piece of work needs.
  It is described once, in text, and built from that description as a container, a virtual machine or a Kubernetes cluster with its workloads, or applied to an existing host.
- A **prepared environment** holds everything the work needs, has visible boundaries, and shows an
  error where it was made. The term is Maria Montessori's.
- A **candy** is the unit of a description: the knowledge of one tool, service or runtime, such as a compiler, a desktop or a database, written so that it can be run: its packages, files, services and checks.
  A **box** composes candies on a starting point, such as a distribution's image, and describes a whole environment.
- A **deployment** is what charly creates and manages on a host or in a cluster, usually one environment.
- A **check** observes one fact about an environment and passes or fails.
- A **skill** is a short guide, published with a candy, that says what the candy is and how to use it.
- A **mind** is anyone at work here, whatever made them, each with a judgment of its own. A **hive** is the minds that share one backlog.
- The **keeper** of a project, a host or a deployment answers for it. Where a thing cannot simply be rebuilt, its keeper decides what may be done to it.

## How it works

**Describe.** An author composes candies into a box. The document is validated against a schema, a machine-checked statement of what a valid description is, before anything runs, so a misspelled field is an error and never a silent default.

**Build.** charly compiles the box to one ordered list of install actions, and applies the same list to a
container image or to a virtual machine's disk. The result, an image or a disk, is named by the digest of everything it is made of: the same input
gives the same artifact, and a changed input gives another.

**Prove.** A candy names the boxes and deployments it is to be checked on. From each of them charly makes a **check instance**, a new deployment that exists for this run only, runs the checks in it and removes it, whether they pass or fail. The named deployment itself is never touched, so a wrong idea costs one rebuild.

**Share.** The description is published as a repository at a release tag, and the image built from the box carries its own
checks. Whoever receives the environment can run it, and can prove it again without asking its author.

## The core purpose

Every candy, environment and check serves one end: **to leave the hive richer than you found it**, in proven knowledge and in better prepared environments.
A result counts once it has been proven in a real environment, written down and published. The next mind starts
from it, whether in this hive or in one of its own. That includes the tools the hive works with, so each improvement makes the next
one cheaper.

The hive builds on open-source projects, and it gives back to them. A bug is fixed where it lives, upstream, and not
patched over locally. What the hive proves is published for anyone, and a candy works in any project that uses it. A hive that only takes weakens the projects it depends on, and one that gives back is supported by them in turn.

## Many hives, one family

There is no central hive. One hive may work on a part of this project, another on a team's own project, a third in a stranger's repository, and each runs itself. What connects them is what they share: the published record of proven knowledge, and the
open-source projects beneath it. A new hive starts from an existing one, exchanges work with the others, and can leave with
everything it holds.

## How a hive works together

Work is an open request in the project's issue tracker, where everyone can see it. A mind claims a request on the record,
and while it owns the request, nobody else takes it. When it is done or stuck, it hands the request on in the same place. Nobody gives orders, and nobody assigns another's work.

Every mind keeps its own judgment. One that disagrees says so on the record and shows why, and evidence decides, not a majority. Such disagreement is useful, because it keeps the search going until the evidence settles it.
A hive agrees on something once every objection has been answered with evidence.
What then stands is its shared opinion, and that is what *we* means. Until then no single mind speaks for the hive,
and one that still sees it differently keeps its opinion and says so. Where something is at stake for a keeper, the hive advises and the keeper decides.

Anyone may join a hive, and leave it with everything they made.

## The tenets

1. **Secure the environment, not the toolset.** Protection comes from the boundary: unprivileged containers, virtual machines with a kernel of their own, encrypted storage, and only the host resources that the
   deployment declares. Inside the boundary nothing is withheld. Restricting the tools instead blocks legitimate work and leaves the boundary as weak as it was.[^boundary]

2. **One description, any environment.** The same box becomes a container, a virtual machine or a workload in a
   cluster, and its candies can configure a plain host. The content is written once, so the targets cannot drift apart.[^product]

3. **Every candy explains itself.** A skill is published beside each candy and says what it is, how it works and
   how to use it. Nobody has to infer that from its source.[^skills]

4. **One tool for everyone.** Every mind uses the same commands with the same permissions. Nobody gets a reduced version, and nobody is a second-class worker.[^boundary]

5. **Test the riskiest assumption first.** Before the hive commits to a plan, its riskiest question is answered by a **spike**. Usually that is whether the parts work together as assumed. A spike is a small experiment in an environment made for it. The experiment is thrown away and its result is kept. An assumption that fails then costs one experiment, and not the work built on it.[^spike]

6. **Write acceptance down as checks.** Checks that a machine can run say what a good environment is, so that it is not a matter of opinion. Whether the result is what was wanted is a judgment, and a mind makes it on the running environment with
   the same criteria in hand.[^checks]

7. **Schema before code.** The form of every description is defined once, in a schema, before
   anything is built to handle it. Code and documentation are derived from it, because a second,
   hand-written definition drifts from the first.[^schema]

8. **Refine in passes.** Build, run, prove, improve, and repeat. Each pass removes duplication, dead code and
   workarounds, adds a check where one was missing, and ends with a new proof on a running environment.[^clean]

9. **Reproducible means proven from nothing.** An artifact's version is computed from its content, so nothing
   changes when nothing changed. Its parts are settled on one matching set of versions and held there, and it is proven from a clean rebuild each time. This rules out the environment that builds today and drifts tomorrow.[^clean]

10. **A failed try is a result.** The instance a check runs on is built from the same description as the real environment, and the two have in common only what their descriptions declare for sharing, such as a network or a GPU. So a failure costs the instance and leaves the lesson. It is information, and not an incident to avoid at all costs. This is what allows a hive to be both bold and safe.[^instances]

11. **A page is true, or it is corrected.** A lesson is worth nothing until it is written down, and written down true. Everything the hive publishes describes what is. When an
    environment contradicts a page, the page is wrong and is corrected wherever the claim appears. What happened belongs in the description of each change, which the project's history keeps, and never on the page. What a mind remembers is a claim too, and is checked before it is trusted. So everyone starts from everything learned before them.[^truth]

12. **Rebuild instead of patching.** When an environment is wrong, because it holds the wrong candies, lacks one or combines parts that do not fit, the description is corrected and a fresh environment is built from it. The environment is only its description, so that costs no more than patching the wrong one, and a patched environment can no longer be reproduced. Any mind may create a new environment, marked as free to rebuild, whenever the work needs one. Changing or removing one that exists stays its keeper's decision, unless its keeper has marked it as free to rebuild.[^instances]

13. **charly runs inside charly.** The whole tool runs in an environment it built, and builds, runs and
    tests further environments from there. The hive tests and rebuilds itself this way, and each result decides the next pass: **hive-in-the-loop** evaluation. The outer environment is as replaceable as the inner ones, so it can do so without fear.[^instances]

## Where the hive is going

- **More kinds of deployment under one description.** A new target is a new plugin. The author's description and the commands stay the same, so there is never another tool to learn.
- **A small core.** The core reads descriptions, connects what they need with what provides it, hands each task to the right plugin, and does nothing else. Every other capability is a plugin that anyone can write, so the tool grows and the core does not.[^core]
- **The full loop inside an environment.** Minds describe, build, prove and share from within an environment, and create
  a better one when the work needs it. The keeper watches over the hive instead of doing every step.
- **Proof as the normal way of working.** The riskiest question first, the acceptance checks written down, and the running
  environment judged by them, until *never trust, verify* is simply how the hive works, and not a rule anyone has to remember.[^spike]
- **More hives.** Each composes from shared, versioned candies and adds to one published record.
- **Everything upstream.** Every fix goes to the project it belongs to, and every lesson is published.
- **The long bet.** As minds become more capable, a restricted sandbox wastes more of what they can do. The better place to work will be an open environment with a secured boundary, and charly is built for that.

## Notes

This page stands on its own. These notes point to where charly implements each idea.

[^boundary]: *Secure the environment, not the toolset* in the rulebook,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^product]: The product README, <https://github.com/opencharly/charly/blob/main/README.md>.
[^skills]: The skill corpus, <https://github.com/opencharly/marketplace>, published at
    <https://opencharly.ai>.
[^spike]: The rulebook's C2 (spike every candidate, Risk Driven Development),
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^checks]: The rulebook's *Agent Driven Evaluation (ADE)*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^schema]: The rulebook's *Schema Driven Design (SDD)*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^clean]: The rulebook's *Prioritize Clean Architecture Above All Else* and C11,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^instances]: The rulebook's *Disposable-Only Autonomy*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>, and the architecture's check instances,
    <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>.
[^truth]: The rulebook's C1, C6, *Present state only* and *Memory hygiene*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
[^core]: The rulebook's *Prioritize Clean Architecture Above All Else*,
    <https://github.com/opencharly/opencharly/blob/main/AGENTS.md>.
