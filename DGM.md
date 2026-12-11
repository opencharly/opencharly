# DGM.md — the hive's objective: coverage, width, cost and generality

The hive changes the rulebook, the skills and the HOP tooling — the program that
does the changing — and proves each change on an instance it builds and removes. No other
page states what it is optimizing. This page states that: a demand grid built from the
org's own issues, three shares read from it, the archive rule that keeps a failed
candidate, and the recursion that makes the benchmark the hive's own. *Coverage*, *width*
and *clean* are defined here; they are this page's words, not product words. The page adds
no rule — every obligation it leans on is cited by its ID in `AGENTS.md`, `HOP.md` or
`DESIGN.md`.

## 1. The claim, stated once

The hive runs the loop of a Darwin Gödel machine — a proposer, a candidate proven in
isolation, a record with lineage — and has stricter safeguards than that literature's
sandbox. What it lacks are the two parts that machine's result actually rests on: an
objective that rewards **breadth over throughput**, and a **selection** step that prefers
the least-served part of the work over the oldest item. It is not an autonomous DGM and not
a benchmark farm: the proposer is a session, the evaluator is the org's gate, and the
selector is the keeper's work order.

The trade that makes it honest is the one a Gödel machine cannot make. Schmidhuber's machine
must *prove* a rewrite raises expected utility, which no real system computes; DGM replaces
the proof with a measured benchmark, and inherits reward hacking. The hive splits the
question instead: where it is reproducible, the gate is the proof (C11); where it is a value
judgement — what the product should be — only the keeper's signature decides (C3, K1/K2).
That split is why an agent may improve the hive and may not rewrite the constitution.

## 2. The four parts, mapped once

| Part of the loop | In the hive | Owned by |
|---|---|---|
| proposal | an issue's RCA and its spike round (C1, C2) | `AGENTS.md`, *The factory loop* |
| evaluation | the change-class gate on an instance the hive destroys after the run, plus a fresh validator that never authored the change | C11, D-CHK-2, S1–S4 |
| archive and lineage | the record, never the code (§3) | C2, C6, D-LAW-2 |
| parent selection | the work order — `worklist` order, still **oldest first** | `scripts/gh/lib/owned.ts`, `worklist` |
| objective | stated on this page; no other page owns it | this page |

## 3. The archive is the record, not the code

A losing candidate survives as a filed issue carrying its RCA and the `### Spike` round
that killed it, as a row in `design/`'s parity or dulling ledger, and as `## Filed issues`
in the pull request that landed instead. It survives in the record only: not as a branch, a
commented-out path, a feature flag or a second code path. `D-LAW-2` and C6 delete *code* in
one cutover, and the record is not code. Retrieval is a search of the record and a
re-derivation from it, not a population of runnable variants kept warm.

That is the one place this system is weaker than the machine it is modeled on, and the page
says so: a candidate that failed cannot be resumed, only rebuilt from what its record
states. C2 is what makes the record sufficient — the spike round is pasted, not remembered.

## 4. The demand grid

A **request** is an issue on the three closed axes the org's label taxonomy defines. Its
**cell** is its `category:` value — six, owned by that taxonomy — crossed with its repo's
class under the Repo classes rule: the bare core and contract repos, or a repo whose prefix
names its class (`distro-`, `charly-`/`pkg-`, `layer-`, `plugin-`, `pod-`, `vm-`, `box-`,
`cloud-`). The classification is mechanical, so a rename cannot silently move the grid. Only
**populated** cells are scored, and their count is reported with the score: an empty cell is
neither covered nor uncovered, and a shrinking populated count is a finding, not a gain.

An issue is **served** when a merged pull request closes it, nothing reopens it afterwards,
and no merged revert names it. Duplicate issues are collapsed before counting, so a repeated
symptom is one demand, not several.

## 5. Coverage, width, cost and generality

For each cell, `d` is the issues filed in it and `s` the served ones. Over the whole grid:

- **Coverage = Σs / Σd** — the share of known demand that is served.
- **Width = cells with s/d ≥ ½, over populated cells** — the share of the demand *space*
  under control.
- **Clean rate = clean / s** — the share of served issues got right the first time. An issue
  is **clean** when all four hold: **every repository** that carries a pull request aimed at
  it carries exactly one, and every one merged — a cross-repo remedy is one pull request in
  each repository, and a repository that needed a second attempt disqualifies the issue; no
  `BLOCK` precedes the `PASS` in any of them; nothing reopens the issue; and its thread
  carries no `RELEASE`, no `CLAIM` that HOP voided and no claim from a quiet owner (HOP.md
  sections 7 and 8). The path's own messages — `RCA`, `SPIKE`, `PLAN`, one `CLAIM`, `DONE` —
  are the normal record and do not count against it.
- **Generality = G** — the credit a fix earns for serving several requests at once. For each
  served issue, `k` is the number of served issues that the same merged pull request also
  served; the issue's credit is `2 − 1/k`, and `G` is the mean of that credit over the served
  issues, in [1,2). A solo fix earns 1; a group of `k` issues scores `2k − 1` instead of `k`.
- **Score = Coverage × Width × Clean rate × G**, in [0,2], read as the probability that a
  random request is served, in a cell under control, served first time, by a fix as general
  as the wave's.

Four terms, and each is meaningless alone. Closing everything in one category gives coverage
and a width of one cell; touching every cell gives the shape of width and no coverage; a hive
that reaches the same coverage through five pull requests and six BLOCK rounds per issue has
a clean rate near zero; and a wave of one-issue fixes has `G` at 1, so the score is the
product of the three shares. No term moves by volume, by breadth without depth, by brute
force, or by a link to an issue that does not stay served.

`G` rises by the *share* of the wave that generalized: one multi-issue fix among a hundred
moves it a little, a wave of them moves it toward double. That is the point — the hive is
being measured on how much of its work forecloses a class of request, not on a single
spectacular change.

Read beside the score, not in it: the per-cell table of `d`, `s` and each cell's coverage,
the **members** that served it — distinct `From:` slugs in the trailer blocks of the squash
commits on `main` — and the raw cost that makes the clean rate legible: mean attempts per
repository (1.0 when nothing is retried), mean repositories per served issue (the cross-repo
fan-out, informational), mean issues per merged pull request (`k`), mean `BLOCK`s per merged
pull request, mean messages per served issue, and the median days from opened to
merged. Member count is not a factor in the score, because it rewards splitting one cell
across sessions.

Six rules keep the number honest:

1. A cell counts once and an issue counts once; duplicates are collapsed.
2. A served issue needs a survivor, not a close, and `k` counts served issues only — a link
   to an issue that reopens, reverts or never closed earns nothing.
3. Only demand enters the score, and the populated-cell count is reported beside it, so a
   narrowing demand space cannot pass as gain.
4. A cell that covered demand last wave keeps its coverage, or the loss is the keeper's to
   accept (K1/K2). The grid reports the drop; it cannot prove no request remains.
5. A served issue with no verdict message is not clean — the gate is the witness, not an
   assumption.
6. No measured value — a coverage, a wave's counts — is written into this page. A baseline
   belongs to the pull request that takes it, and the record is the squash commits on `main`
   (D-CODE-4).

## 6. Reading the grid

The grid is a read, not a store: every field it needs is one GitHub already returns, and this
page names them. The cell needs the issue's `category:` label and its repository's name. The
served condition needs the issue's state, its timeline's `reopened` and `cross-referenced`
events, and each pull request's state. The clean rate adds each HOP message's verb and the
`PASS` and `BLOCK` messages on each pull request, judged by HOP's state machine
(`scripts/gh/lib/hop.ts`). Generality groups the served issues by the pull request that served
them, and `k` is a group's size. Members come from the `From:` trailer of each squash commit on
`main`.

The read is per repository, not by search: the search API caps a query at 1 000 results and is
rate-limited across every session working the org, while a repository's issues paginate
without a cap. GitHub's closing link is the weaker signal — it is recorded only when a pull
request's body uses a closing keyword — so the timeline's cross-reference is what names an
attempt.

The org's GitHub binding of HOP (`scripts/gh`) reads most of these fields
today. A `charly` verb that computes the grid is requested rather than assumed: a recipe that
needs `gh`, `node` and a checkout is not a command this product's reader can run, and C7 puts
the fix in the product, not in a page.

## 7. The benchmark is the hive's own

DGM holds its benchmark fixed so the candidate cannot grade itself: that is what makes its
result comparable, and it is why its benchmark cannot grow. This hive does the opposite on
purpose: the grid is the demand its own sessions filed, the proof that a cell is served is its
own gate, and the `verification` row of the grid is literally *how much of what charly does,
charly can prove*. A check, a bed, a plan or a probe lands as a request like any other,
so **the benchmark grows with the hive** — this is VISION.md's factory-in-the-loop
evaluation, and tenet 12's "the evaluation verdict deciding the next one".

An endogenous benchmark is only worth what guards it. Three do, and each answers a failure
DGM measured:

- **the survivor filter** (§5) — a closed issue is not a solved one; a fabricated close does
  not count.
- **the gate on an instance of its own** — the change is judged by the checks loaded when
  the run started, "so no try changes the checks that judge it" (D-FLOW-2), and the required
  workflow is defined in `opencharly/.github` — another repository than the one under review.
- **the fresh validator** — a context that never authored the change, re-deriving every
  claim from the pull request, the tree and the rulebook (S1–S4). It is why a rewritten
  detection rule cannot pay: the reviewer's instructions come from `main`, not from the diff.

## 8. Selection: which request next

`worklist` returns the ready set oldest first (`scripts/gh/lib/owned.ts`, `worklist`), and
the work order inherits that. A queue by age is the one place the hive ignores what the grid
knows.
The ordering the score implies is: the populated cell with the lowest coverage first, then
the issue in it whose RCA names a `mechanism` shared by the most open issues — one root fix
serves all of them — then the oldest, with a fraction of the work spent outside the cells
the last waves touched, so breadth cannot starve.

That ordering is not in force. It changes the work order, which the rulebook reserves to the
keeper, so it is requested rather than assumed: this page states what the objective implies,
and the rulebook states what a session must do.

## 9. Limits

This page adds no verb, kind, plugin, store, service or persisted metrics file. The grid is
a view computed at read time from records that already exist, which is `D-LAW-6` and the
design principle *Derived, never authored* — a metrics file with no reader is dead on arrival.
It records no measured result of a wave, because such a value goes stale and the record of a
wave belongs to the pull request that takes it (D-CODE-4). A cell regression is reported, not
adjudicated: whether a class of request may be dropped is a keeper's question (K1/K2), and a
counter cannot answer it.
