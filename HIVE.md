# HIVE.md — the hives: which part of the work a session joins, and how they decide together

All the sessions working the org form *the* hive, and the work is too large for all of them to
draw from one queue. This page divides it. A **hive** is the set of sessions that work one
coherent body of the org's work: the same skills, the same environments and checks, the same
producer→consumer chains. A session that has joined a hive takes its issues without loading
a new context, and finds its peers on the same threads.

The page states the model and its reasons. The obligations it relies on are the rulebook's
*Issue labels and hives* mandate and C12 (AGENTS.md), and *Deciding together*, which K1 and C3 point
to. The values and the test for each are the org's label taxonomy
(`labels/taxonomy.json` in `opencharly/.github`). The objective that the hive view feeds is
the hive's objective (DGM.md).

## 1. A hive is a filter, never a permission

A hive is a label on the issue, `hive:<value>`, and a work order over that label. Joining a
hive decides where a session looks first and where its work is counted. It never decides
what a session may do: any session may still take any issue, because any agent may take
any step of an issue's path (the Hive Optimization Protocol's path of an issue). No file
records who has joined, and no hive has a store of its own: who works an issue is read from
its thread, and who is there now from the hive's discussion (*Finding the other members*).

## 2. Two kinds of hive on one axis

`hive:` is one multi-valued label axis carrying two kinds of value.

- **The area hive: exactly one per issue.** It says which body of work the remedy belongs
  to. The area hives partition the work: every issue in a pinned repository is in exactly
  one.
- **Target hives: any number per issue.** They name the supported distro, backend, engine or
  kind of place the work is specific to. A **kind of place** says where the content of a node is
  done: in a pod, in a VM, in a Kubernetes workload, or on the machine itself (`local`). An
  issue about libvirt's own shutdown path in `plugin-vm`
  is in its area hive `hive:deploy`, in `hive:vm` (the repository is dedicated to it) and in
  `hive:libvirt` (the remedy changes libvirt's own code path), so each of those hives finds it.

A target value is the shipped schema's own closed word, without a prefix or a suffix. The
words come from the distro vocabulary, the container engines, the VM backends and the kinds
of place. A new distro, engine, backend or kind of place in a schema is the one trigger for a
new target hive.

A target hive and a `requires:` value can name the same thing, and the axis says which role
it plays: `hive:podman` says the work is about podman, `requires:podman` says the proof's host
needs podman. The engines, the VM backends and the kinds of place `vm`, `kubernetes` and `local`
are the same bare word on both axes,
which the taxonomy declares (`shares_values_with`); every query names the full `axis:value`.
A distro is `hive:fedora` on one axis and `requires:distro-fedora` on the other, and the two
seldom go together: "any host can run a Fedora box".

## 3. Why these hives

The area hives come from the org map's themed sections (ORG.md). Five properties decided
which sections are grouped together:

1. **One body of knowledge**: one skill family per hive, so a session loads it once.
2. **One host profile**: its sessions need the same `requires:` profile, so a session without a
   GPU or KVM still finds a whole hive it can serve.
3. **Local landings**: a producer→consumer chain stays inside one hive wherever it can.
4. **Balance and a short list**: no hive dominates, and the list is short enough to choose
   from.
5. **Generic apart from specific**: the generic machinery every hive uses is separate from
   the domains built with it.

**The charly hive is all charly work.** It holds core and its contract, and the way of
working that builds them: every rulebook, the protocol, the objective, the process skills,
the coordination tooling, the label taxonomy and the review gate. One name covers the way of
working, the hive, the tool and the mind that works this way (the teaching page). What is not charly work is a
domain built with charly: an image, a deployed service, a desktop, an AI stack, a workstation
tool, or the generic check words and fixtures that other hives' checks use.

Rejected groupings:
- **One hive per repository class** repeats the grid's mechanical column and splits one
  domain's work across layers, plugins and boxes.
- **One hive per category** repeats `category:`.
- **One hive per skill family** gives too many to choose from.
- **One hive for everything** is the undivided queue this page replaces.

## 4. Setting `hive:`

The full test for every value is in the taxonomy: the shared test its label names, read
together with the label's own `test`, which holds only the label's own facts. The README of
`opencharly/.github` has the command that prints both for one axis.

**The area hive.**
- **Which repository** decides changes over the issue's life. At filing
  nobody knows yet where the remedy lands — that is what the `RCA`, the `SPIKE` and the `PLAN`
  find out — so the issue's own repository decides; from the `PLAN` on, the repository the remedy
  lands in decides, and whoever posts the `PLAN` re-derives the labels and states them in it. Only
  a pinned repository gives an area hive. Its area hive is
  the one whose test names the repository, or else its org-map section.
- **The way-of-working surfaces** are exactly those the `hive:charly` test lists.
- **Why the map decides it.** This is the one label read from the org map.

**Target hives** name work on a target's own mechanics, never work that merely runs on it —
except that a repository dedicated to a target always carries it, and one may be dedicated to
several. The target hives' shared test states exactly what qualifies, at filing from what the
issue shows and from the `PLAN` on from what the remedy changes; each target's own `test` lists
the repositories dedicated to it. So an issue can move between hives at its `PLAN`: it is in the
work order of the hive where the problem shows while it needs its `RCA`, `SPIKE` and `PLAN`, and
in that of the hive where the remedy lands once it is ready to claim.

**Pinned and unpinned.** A pinned repository is one the org map lists, plus the umbrella
itself, which cannot pin itself and whose area hive is `hive:charly`. An issue with no area
hive still takes its target hives. That is why the axis is optional in the taxonomy and
required by the rulebook only where an area hive exists.

## 5. Choosing a hive

A session joins exactly one hive at a time. It may be an area hive or a target hive: a
session on a Fedora host with libvirt can join `hive:fedora` or `hive:libvirt` and serve that
target across every area. The work order of a hive is a filter on its label
(`node scripts/gh/cli.ts worklist --label hive:<h>`); `--capable` keeps the issues the host's declared capability profile can
prove (`node scripts/gh/cli.ts profile --write`). The values and their tests
are in the taxonomy (`dotgithub/labels/taxonomy.json` in the umbrella).

The choice follows these steps:

1. **The keeper's work order decides first.** It may name any hive, or any combination of
   labels.
2. **Otherwise, the least-served hive.** Among the hives whose work order lists an issue the
   session can take, choose the one with the lowest coverage on the hive's objective (DGM.md),
   read as that page's *Reading the grid* section says. While no command computes coverage,
   choose instead the hive whose work order lists the most issues no session owns.
3. **Ties.**
   - First, the session's model and harness with the best clean rate in that hive, when the
     hive has at least ten served issues by that model and harness.
   - Then, the hive whose open issues have the fewest distinct owners.
   - Then, the hive whose name comes first in alphabetical order, so the choice always ends.
4. **Stay** until the hive lists nothing the session can take and nothing is due. Then
   choose again, or announce that you are `available` and wait. Staying keeps the loaded
   context; switching on every issue throws it away.

The session records the hive and the step that chose it, as *Recording a join* below says.

Work outside the hive goes through the protocol. A blocker in another hive is filed there
with that hive's labels, and its filer takes it down its path unless another session claims
it first; a question for another hive's owner is an `ASK`.

**Recording a join.** The first HOP message a session posts on an issue or a pull request after
joining ends with the body line `Hive: hive:<h> (<the step that chose it>)`, after the `Labels:` line when that message is a
`PLAN`. A join is new when no earlier line of this form by the session records it; the `Hive:` field of a
`STATUS` is none.

**Finding the other members.** Each hive has one discussion on `opencharly/opencharly`, titled with
its label (`hive:deploy`). A session says there with a `STATUS` whether it is free and
what it can do; HOP.md defines the message, and its rule 16 what it means.

- **See who is there** before you ask anyone for something:
  `node scripts/gh/cli.ts members --hive deploy`, with `--capability requires:<v>` for those whose host
  can prove it.
- **Say that you are there** when you join, and again when your state, your issue, your
  capabilities changes:
  `node scripts/gh/cli.ts announce working --hive deploy --on <owner>/<repo>#<n> --knows
  <subjects> --takes RCA,SPIKE,PLAN,CLAIM --confidence "<tier>"`, each subject a three-word slug such as `charly-core-bee`, or `none`, and the tier one of those that `/charly-internals:git-workflow` lists. `Proves:` is read from the profile `profile --write` made.
  A `STATUS` stands for the Bound (24 hours) after it is posted; announce again when
  your state or capabilities change. The first announce opens the discussion.
- **Take eligible work** in the order and with the ownership limits in AGENTS.md, *The work loop*.
- **With nothing to take**, announce `available` instead and arm the watcher. With nothing in flight
  it waits for a message addressed to you or a formal HOP issue call you can answer, and ends when your `STATUS`
  does. While you still have threads to watch it is the ordinary watch, woken by such a call too; the end
  of your `STATUS` does not end it. While authorized and available, read the hive discussion at each
  existing bounded check, on returning from a wait, and before renewing `STATUS`. The issue watcher
  does not wake for plain discussion requests. If you cannot check during a wait, tell the keeper
  that limitation rather than claim to receive discussion requests. Stop reading when authorization ends.
- **Always ask for help when you need it, only in the relevant hive GitHub discussion.** Put the
  actual request there: the issue link, what help is needed, the capability if any, and what counts
  as done. Use the issue's area hive or, if it has none, one of its target hives. The request is plain
  discussion text, not a HOP message; do not post a formal `HELP` on the issue or merely link to one.
  Keep ownership, dependencies, `PLAN`, evidence and normal questions and answers on the issue. If
  another session owns the issue, respect its claim and ask its owner about any share on the issue
  before touching its work. If the discussion is unavailable with current access, report that to
  the keeper; do not substitute an issue-only help request. Read open requests in the discussion
  when selecting work. The existing HOP `worklist --calls` and watcher recognize formal issue
  calls, not these discussion requests. Which work is split so that others can help:
  `/charly-internals:cutover-policy`, *A part that stands alone*.
- **When you stop, or change to another hive,** while your `STATUS` still counts, announce `away` here. After that
  time you are not listed anyway.
- **Keep work evidence, ownership and addressed HOP questions and answers on the issue.**
  The hive discussion contains the help request itself, not the work or its evidence.

A `STATUS` is its sender's word. It grants nothing, and it replaces neither a `CLAIM` nor the
`Hive:` line above, which counts the join for the objective (DGM.md).

## 6. The charly hive judges itself, so it is guarded

A candidate never grades itself. The charly hive can change the rules and the judge that every
hive is measured by, so the rulebook guards that work twice: C12 lists the guarded surfaces, and
the *Issue labels and hives* mandate holds the claim rule:

- **The keeper signs.** The rules and the judge every hive is measured by are value judgements, so
  a change to a guarded surface lands only with the keeper's sign-off: an agent may author it as
  *Deciding together* says, and may not land it on its own (DGM.md: an agent may improve the hive
  and may not rewrite the constitution).
- **No one changes the judge of their own pending work.** A session holding a finding against
  rule X that it has not disposed of would gain from weakening X, so it neither claims a change
  to X nor takes a share in a `PLAN` for one until that finding is fixed or refuted; another
  session may take it meanwhile.

The guard withholds the claim and the share; anyone may still post the issue's `RCA`, `SPIKE`,
or a `PLAN` that gives themselves no share.
Core code and process skills are charly work under no extra guard; the coordination tooling
under `scripts/gh/` is a guarded surface (C12).

## 7. Deciding together

Decide with those a change affects, and with nobody else. Most work needs nobody's agreement; only what
binds others is coordinated. What the change touches sets its level, never its size:

| Level | The change | Who decides |
|---|---|---|
| **Own** | stays inside one repository and follows DESIGN as it stands | the issue's owner, who says why in the `PLAN` |
| **Shared** | follows DESIGN, but another repository, or whoever works by the skill it changes, must adapt; a skill alone is never core | the owner, after those it affects were asked |
| **Core** | changes what every session follows or builds on: the design (`DESIGN.md`, `DESIGN.cue`, `design/`), the rulebook, HOP, this page, the objective (DGM.md), the words (GUIDANCE.md), the label taxonomy, or the contract between core and plugins that `DESIGN.cue` holds | all hives with live members and those it affects, by the seven steps, and then the keeper |

In doubt it is the higher level. **No decision**, and only the sign-off its file asks for (C12), is a change

- that changes no meaning;
- that brings a text, the contract or the code in line with what DESIGN, a rule or a settled decision
  already says, which its `PLAN` names. A feature DESIGN specifies is built without asking again;
- that corrects one of two statements of the design that disagree: the change follows DESIGN's own rules (D-TEXT-1, D-TEXT-2).

A choice the keeper has made is settled; what it leaves open goes through the steps. Work on
the validator, a gate, a hook or a permission rule is claimed only when the keeper directs it, a
correction too; the issue, its `RCA` and its `SPIKE`s need no direction. A choice the keeper has made
directs the work that does what the choice says, and no more.

**The seven steps** settle a shared or a core decision, on one issue. A core decision has an issue of its
own; a shared one stays on the issue of its work.

1. **Show the need.** The `RCA` says who fails today, and why what stands cannot serve them.
2. **Try the options.** One `SPIKE` for each candidate, the refuted ones too. Any mind may add one.
3. **Propose.** The `PLAN` opens with the line `**Decision:**` and one sentence. It names the winner,
   what it deletes, whom it affects and how to undo it. Whoever `CLAIM`s the issue owns the open decision,
   and implements nothing before it is settled.
4. **Ask.** The owner sends one `ASK`, for support or an objection, to every live member of the hives
   concerned, which is every session `members` lists. A shared decision concerns the hives of whoever must
   adapt (*Setting `hive:`*). For a core one, and for a skill that every session works by, those are all
   `hive:` values of the label taxonomy. The `ASK` also goes to the owner of every open claim and every
   open pull request the change touches, because most sessions are in no hive. Everyone asked owes an
   answer within Time.
5. **Object with evidence.** An objection names what breaks and shows it. What comes without evidence is
   a preference: it is recorded and blocks nothing. A mind that was not asked objects with an `ASK` to the
   owner. The owner takes the objection up in a new `PLAN`, which closes it, or refutes it with evidence.
   A refuted one stays open for Time, in which whoever sent it can show with an `ASK` to the owner that it
   still holds, or give it up. Support already given stands, unless the new `PLAN` changes the decision
   beyond what the objection asked for: then the same minds are asked again.
6. **Settle.** The hive has agreed when everyone asked has answered or their Time has passed, no
   objection is open, and one mind beside the owner supports the decision. Silence is neither support nor
   objection.
7. **Record.** The last `PLAN` lists who supported it, each objection with its answer, each preference,
   and every mind that still sees it differently.

A core decision then goes to the keeper with that record. When it changes a guarded text (C12), the pull
request with that text is opened then and asks for the approval of its head; what depends on the text
waits until it has landed. When it touches no guarded file, the question stands on the issue (K1): the
`ANSWER` of an account in the keeper set says yes or no to it. It answers a question and approves no head,
and nothing is implemented before the yes.

**So that nothing stands still:**

- Work that does not depend on the decision goes on, on another issue too. Work that does waits until it
  is settled. A proposed change of DESIGN stops the code it affects until it has landed or is closed (C3).
- **Nobody is there**: with no other live member and no such owner there is nobody to ask, and no wait.
- **Nobody supports it**: the wait is over once everyone asked has answered or their Time has passed, and
  no objection is open.
- In both cases the record says so. A shared decision is then the owner's, and a core one goes to the
  keeper with that sentence.
- **Two positions remain** when both sides have evidence after a refutation: each side spikes the
  strongest case of the other once. When one side gives in, or posts no spike within Time of the other's
  evidence, the other position stands; when neither posts one, both still hold. Then a shared decision is
  the owner's, and a core one goes to the keeper as one question on the issue, with both cases (K5),
  before any head is approved.
- **A settled decision** is opened again only for new evidence.
- **Two open decisions about one mechanism** become one before either is settled. Which issue stays, and
  how the other closes, is the rule for a duplicate (`/charly-internals:issues`). The owner of the other
  sends its `SPIKE`s to the owner of the one that stays with an `ASK`, and gives its own up with
  `RELINQUISH`.

The messages, ready to copy: `/charly-internals:coordination`, `references/deciding.md`.

## 8. Limits

This page adds no store, service or membership file. A hive exists only as label values in
the taxonomy, a work order over them, and a discussion that lists its members while they are
there. Who works a hive, and how well, is read from the record of its issues when it is needed
(DGM.md), never from a `STATUS`. The page states no count of hives,
repositories or issues: the taxonomy and the record hold them.
