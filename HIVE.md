# HIVE.md — the hives: which part of the work a session joins

All the sessions working the org form *the* hive, and the work is too large for all of them to
draw from one queue. This page divides it. A **hive** is the set of sessions that work one
coherent body of the org's work: the same skills, the same environments and beds, the same
producer→consumer chains. A session that has joined a hive takes its issues without loading
a new context, and finds its peers on the same threads.

The page states the model and its reasons. The obligations it relies on are the rulebook's
*Issue labels and hives* mandate and C12 (AGENTS.md). The values and the test for each are the org's label taxonomy
(`labels/taxonomy.json` in `opencharly/.github`). The objective that the hive view feeds is
the hive's objective (DGM.md).

## 1. A hive is a filter, never a permission

A hive is a label on the issue, `hive:<value>`, and a work order over that label. Joining a
hive decides where a session looks first and where its work is counted. It never decides
what a session may do: any session may still take any issue, because any agent may take
any step of an issue's path (the Hive Optimization Protocol's path of an issue). No file
records who has joined, and no hive has a store of its own. A hive's members are whoever
works its issues, read from the record.

## 2. Two kinds of hive on one axis

`hive:` is one multi-valued label axis carrying two kinds of value.

- **The area hive: exactly one per issue.** It says which body of work the remedy belongs
  to. The area hives partition the work: every issue in a pinned repository is in exactly
  one.
- **Target hives: any number per issue.** They name the supported distro, backend or
  substrate the work is specific to. An issue about libvirt's own shutdown path in `plugin-vm`
  is in its area hive `hive:deploy`, in `hive:vm` (the repository is dedicated to it) and in
  `hive:libvirt` (the remedy changes libvirt's own code path), so each of those hives finds it.

A target value is the shipped schema's own closed word, without a prefix or a suffix. The
words come from the distro vocabulary (`#Distros`), the container engines (`_engineName`),
the VM backends (`_vmBackendName`) and the substrate kinds (`_substrateKind`). A new distro,
engine, backend or substrate in the schema is the one trigger for a new target hive.

A target hive and a `requires:` value can name the same thing, and the axis says which role
it plays: `hive:podman` says the work is about podman, `requires:podman` says the proof's host
needs podman. The engines, the VM backends and the substrates `vm`, `kubernetes` and `local`
are the same bare word on both axes,
which the taxonomy declares (`shares_values_with`); every query names the full `axis:value`.
A distro is `hive:fedora` on one axis and `requires:distro-fedora` on the other, and the two
seldom go together: "any host can run a Fedora box".

## 3. Why these hives

The area hives come from the org map's themed sections (ORG.md). Five properties decided
which sections are grouped together:

1. **One body of knowledge**: one skill family per hive, so a member loads it once.
2. **One environment**: members need the same `requires:` profile, so a session without a
   GPU or KVM still finds a whole hive it can serve.
3. **Local landings**: a producer→consumer chain stays inside one hive wherever it can.
4. **Balance and a short list**: no hive dominates, and the list is short enough to choose
   from.
5. **Generic apart from specific**: the generic machinery every hive uses is separate from
   the domains built with it.

**The charly hive is all charly work.** It holds the engine and its contracts, and the way of
working that builds them: every rulebook, the protocol, the objective, the process skills,
the coordination tooling, the label taxonomy and the review gate. One name covers the way of
working, the hive, the tool and the mind that works this way (the teaching page). What is not charly work is a
domain built with charly: an image, a deployed service, a desktop, an AI stack, a workstation
tool, or the generic probe verbs and fixtures that other hives' beds use.

Rejected groupings:
- **One hive per repository class** repeats the grid's mechanical column and splits one
  domain's work across layers, plugins and pods.
- **One hive per category** repeats `category:`.
- **One hive per skill family** gives too many to choose from.
- **One hive for everything** is the undivided queue this page replaces.

## 4. Setting `hive:`

The full test for every value is its label's `test` in the taxonomy. To print the hives and
their tests:

```sh
jq -r '.labels[] | select(.axis == "hive") | "\(.name)\t\(.test)"' labels/taxonomy.json   # in opencharly/.github
```

**The area hive.**
- **Which repository** decides changes over the issue's life. At filing
  nobody knows yet where the remedy lands — that is what the `RCA`, the `SPIKE` and the `PLAN`
  find out — so the issue's own repository decides; from the `PLAN` on, the repository the remedy
  lands in decides, and whoever posts the `PLAN` re-derives the labels and states them in it. Only
  a pinned repository gives an area hive. Its area hive is
  the one whose test names its org-map section.
- **The way-of-working surfaces** are exactly those the `hive:charly` test lists.
- **Why the map decides it.** This is the one label read from the org map. The other axes
  decide by the remedy.

**Target hives** name work on a target's own mechanics, never work that merely runs on it —
except that a repository dedicated to a target always carries it. At filing they come from what
the evidence shows (a failure on that target only); from the `PLAN` on, from what the remedy
changes. So an issue can move between hives at its `PLAN`: it is in the work order of the hive
where the problem shows while it needs its `RCA`, `SPIKE` and `PLAN`, and in that of the hive
where the remedy lands once it is ready to claim.
A repository dedicated to a target — one may be dedicated to several — always carries it. Each target's label test
states exactly what qualifies, and which repositories are dedicated to it.

**Pinned and unpinned.** A pinned repository is one the org map lists, plus the umbrella
itself, which cannot pin itself and whose area hive is `hive:charly`. An issue with no area
hive still takes its target hives. That is why the axis is optional in the taxonomy and
required by the rulebook only where an area hive exists.

## 5. Choosing a hive

A session joins exactly one hive at a time. It may be an area hive or a target hive: a
session on a Fedora host with libvirt can join `hive:fedora` or `hive:libvirt` and serve that
target across every area. The work order of a hive is a filter on its label
(`node scripts/gh/cli.ts worklist --label hive:<h>`); `--capable` keeps the issues the host's declared capability profile can
prove (`node scripts/gh/cli.ts profile --from-doctor --write`). The values and their tests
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
   - Then, the hive with the fewest active members: distinct owners of its open issues.
   - Then, the hive whose name comes first in alphabetical order, so the choice always ends.

The session records the hive and the step that chose it, as *Recording a join* below says.
4. **Stay** until the hive lists nothing the session can take and nothing is due. Then
   choose again. Staying keeps the loaded context; switching on every issue throws it away.

Work outside the hive goes through the protocol. A blocker in another hive is filed there
with that hive's labels, and its filer takes it down its path unless another session claims
it first; a question for another hive's owner is an `ASK`.

**Recording a join.** The first HOP message a session posts after joining ends with the body
line `Hive: hive:<h> (<the step that chose it>)`, after the `Labels:` line when that message is a
`PLAN`. A join is new when no earlier `Hive:` line of the session records it.

## 6. The charly hive judges itself, so it is guarded

A candidate never grades itself. The charly hive can change the rules and the judge that every
hive is measured by, so the rulebook guards that work twice: C12 lists the guarded surfaces, and
the *Issue labels and hives* mandate holds the claim rule:

- **The keeper signs.** The rules and the judge every hive is measured by are value
  judgements, so a change to a guarded surface lands only with the keeper's sign-off: an agent
  may author it, and may not land it on its own (DGM.md: an agent may improve the hive and may
  not rewrite the constitution).
- **No one changes the judge of their own pending work.** A session holding a finding against
  rule X that it has not disposed of would gain from weakening X, so it neither claims a change
  to X nor takes a share in a `PLAN` for one until that finding is fixed or refuted; another
  session may take it meanwhile.

The guard withholds the claim and the share; anyone may still post the issue's `RCA`, `SPIKE`,
or a `PLAN` that gives themselves no share.
Engine code and process skills are charly work under no extra guard; the coordination tooling
under `scripts/gh/` is a guarded surface (C12).

## 7. Limits

This page adds no verb, store, service or membership file. A hive exists only as label
values in the taxonomy and as a work order over them. Who works a hive, and how well, is
read from the record when it is needed (DGM.md). The page states no count of hives,
repositories or issues: the taxonomy and the record hold them.
