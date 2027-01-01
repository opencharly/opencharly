# DGM.md — the hive's objective: coverage, width, cost, generality and self-improvement

The hive changes the rulebook, the skills and the HOP tooling — the program that does the
changing — and proves each change on the committed tree it will push (C11), and a runtime
change with a live `charly check run` on each affected `disposable: true` target. No other
page states what it is optimizing. This page states that: a demand grid built from the org's own issues,
the shares read from it, the process and self-improvement measures beside them, the archive
rule that keeps a failed candidate, and the recursion that makes the benchmark the hive's own.
*Coverage*, *width*, *clean*, *escape*, *recurrence* and *transfer* are defined here; they are
this page's words, not product words. The page adds no rule — every obligation it leans on is
cited by its ID in the rulebook (AGENTS.md), the Hive Optimization Protocol (HOP.md) or the
architecture (DESIGN.md) — and every hive term is the hive page's (HIVE.md).

## 1. The claim, stated once

The hive runs the loop of a Darwin Gödel machine — a proposer, a candidate proven in
isolation, a record with lineage — and has stricter safeguards than that literature's sandbox.
What that machine's result rests on is an objective that rewards **breadth over throughput**,
a **selection** step that prefers the least-served part of the work over the oldest item, and
an archive whose lineage shows which changes to the agent itself made it better. This page
gives the hive all three in the form it can have. It is not an autonomous DGM and not a
benchmark farm: the proposer is a session, the evaluator is the org's gate, and the selector
is the keeper's work order over the hives.

**Charly measures charly.** There is no external or held-out benchmark: the demand, the gate
that judges it and the record that counts it are all the hive's own. A fixed benchmark is the
one part of the machine the hive cannot have, so comparability comes from three things it
does have: a comparison inside one hive and one cell over the same window; recurrence counted
against the rule ids of one pinned rulebook; and the survivor filter, which counts only what
stays served.

The trade that makes it honest is the one a Gödel machine cannot make. Schmidhuber's machine
must *prove* a rewrite raises expected utility, which no real system computes; DGM replaces the
proof with a measured benchmark, and inherits reward hacking. The hive splits the question
instead: where it is reproducible, the gate is the proof (C11); where it is a value judgement
— what the product should be — only the keeper's signature decides (C3, K1/K2). That split is
why an agent may improve the hive and may not rewrite the constitution.

## 2. The parts, mapped once

| Part of the loop | In the hive | Owned by |
|---|---|---|
| proposal | an issue's RCA and its spike round (C1, C2) | the rulebook, *The work loop* |
| evaluation | the change-class gate on the committed tree the change will push, plus a fresh validator that never authored the change | C11; the rulebook's *What the validator checks* |
| archive and lineage | the record, never the code (*The archive is the record, not the code*); the trailers name who made each change (*Who improves the hive*) | C2, C6, HOP.md, *Attribution* |
| parent selection | the hive a session joins, then the issue inside it (*Selection*) | HIVE.md; the rulebook's *Issue labels and hives* mandate |
| objective | stated on this page; no other page owns it | this page |

## 3. The archive is the record, not the code

A losing candidate survives as a filed issue carrying its RCA and the `SPIKE` messages that
refuted it, and as `## Filed issues` in the pull request that landed instead. It survives in
the record only: not as a branch, a
commented-out path, a feature flag or a second code path. C6 deletes *code* in one
cutover, and the record is not code. Retrieval is a search of the record and a re-derivation
from it, not a population of runnable variants kept warm.

That is the one place this system is weaker than the machine it is modeled on, and the page
says so: a candidate that failed cannot be resumed, only rebuilt from what its record states.
C2 is what makes the record sufficient — the spike round is posted, not remembered — and HOP's
`SPIKE` outcome line (`Supports` or `Refutes`) makes a refuted candidate findable.

## 4. The demand grid and the hive view

A **request** is an issue on the closed axes the org's label taxonomy defines. Its **cell** is
its `category:` value crossed with the class of its deciding repository at close (the issue's
own until its `PLAN`, then the one the remedy lands in; HIVE.md, *Setting `hive:`*) under the *Repo
classes and naming* mandate: the bare core and contract repos, a repo whose prefix names its
class, or — each as a class of its own, as the org map's class table names them — the umbrella
and the product-and-tooling repositories. The
classification is mechanical, so a rename or a relabel cannot silently move the grid. Only
**populated** cells are scored, and their count is reported with the score: an empty cell is
neither covered nor uncovered, and a shrinking populated count is a finding, not a gain. A
closed issue's cell is read from its labels at close: set from the issue alone at filing, and
re-derived from the remedy by whoever posted its `PLAN`.

An issue is **served** when a merged pull request closes it, nothing reopens it afterwards, and
no merged revert names it. A pull request names the issues it serves by a closing keyword or
by a timeline cross-reference; the closing link alone is the weaker signal (*Reading the grid*). Duplicate
issues are collapsed before counting — a duplicate is closed with GitHub's duplicate reason —
so a repeated symptom is one demand, not several.

**The hive view** reads the same served set per hive (HIVE.md): for each hive, area and target
alike, its demand, its coverage, its width over the hive's own cells, its clean rate, its
generality and its sessions. The area hives partition the issues of pinned repositories; the
target hives overlap by design, so their counts are never summed. An issue whose deciding
repository at close is unpinned has no area hive and is reported in its own **unpinned**
bucket. **Hive width** is
the share of populated hives with coverage of at least one half — breadth over the supported
distros, backends and kinds of place (a pod, a VM, a Kubernetes workload). A **starved hive** has open demand and no serving session over
the last four waves; it is reported to the keeper, and for a target hive it usually names a
missing environment (K6).

## 5. Coverage, width, cost and generality

A **wave** is the window a read is taken over: by default one ISO week in UTC, or any window
the reader names. For each cell, `d` is the issues filed in it during the wave and `s` those of
them served when the read is taken. Over the whole grid:

- **Coverage = Σs / Σd** — the share of known demand that is served.
- **Width = cells with s/d ≥ ½, over populated cells** — the share of the demand *space* under
  control.
- **Clean rate = clean / s** — the share of served issues got right the first time. An issue is
  **clean** when all of these hold: **every repository** that carries a pull request aimed at it
  carries exactly one, and every one merged — a cross-repo remedy is one pull request in each
  repository, and a repository that needed a second attempt disqualifies the issue; no `BLOCK`
  precedes the `PASS` in any of them; nothing reopens the issue; no **escape** names it;
  and its thread carries no bare `RELINQUISH`, no `CLAIM` that HOP voided and no claim from a
  quiet owner (HOP.md, *Handing an issue to another agent* and *Claiming an issue from a quiet owner*). A `RELINQUISH` `To:` an agent that the agent `CLAIM`ed
  within Time is a hand-over, the protocol working as designed, and does not count against it; an
  addressed `RELINQUISH` declined or left to expire counts as a bare one. A successor pull request
  the new owner opens under HOP's *Change of owner* rule replaces its predecessor and is no
  second attempt; a successor opened under HOP's *Successors* rule, after the round limit
  `AI_REVIEW_AUTO_CLOSE_AFTER`, is one.
  The path's own messages — `RCA`, `SPIKE`, `PLAN`, `CLAIM`, `HELP`, `ASK`, `ANSWER` — are the
  normal record and do not count against it.
- **Generality = G** — the credit a fix earns for serving several requests at once. For each
  served issue, `k` is the number of served issues its merged pull request served, the issue
  itself included (for a cross-repo remedy, the largest `k` among its pull requests); the
  issue's credit is `2 − 1/k`, and `G` is the mean of that credit over the served issues, in
  [1,2). A solo fix earns 1; a group of `k` issues scores `2k − 1` instead of `k`.
- **Score = Coverage × Width × Clean rate × G**, in [0,2). Its first three factors are shares
  whose product reads as the chance that a random request is served, in a cell under control,
  first time; `G` then credits how general the wave's fixes were.

Four terms, and each is meaningless alone. Closing everything in one category gives coverage
and a width of one cell; touching every cell gives the shape of width and no coverage; a hive
that reaches the same coverage through five pull requests and six BLOCK rounds per issue has a
clean rate near zero; and a wave of one-issue fixes has `G` at 1. No term moves by volume, by
breadth without depth, by brute force, or by a link to an issue that does not stay served.

Eight rules keep the number honest:

1. A cell counts once and an issue counts once; duplicates are collapsed.
2. A served issue needs a survivor, not a close, and `k` counts served issues only — a link to
   an issue that reopens, reverts or never closed earns nothing.
3. Only demand enters the score, and the populated-cell count is reported beside it, so a
   narrowing demand space cannot pass as gain.
4. A cell that covered demand last wave keeps its coverage, or the loss is the keeper's to
   accept (K1/K2). The grid reports the drop; it cannot prove no request remains.
5. A served issue with no verdict message is not clean — the gate is the witness, not an
   assumption.
6. No measured value — a coverage, a wave's counts — is written into this page. A baseline
   belongs to the pull request that takes it, and the record is the squash commits on `main`.
7. An **escape** is a fix the gate passed that proved wrong: its issue reopens or a merged
   revert names it after the `PASS`, or an `origin:regression` issue names its pull request. The
   issue leaves `s`; the escape is counted in the wave in which the reopen, the revert or the
   regression issue happened, and against the validator (the process vector).
8. Labels at close decide a closed issue's cell and hives; a relabel after close is reported
   as a hygiene count, never folded into the grid silently.

## 5a. The process vector — read beside the score, never in it

Each row is a ratio over one wave, read per hive and overall. None is a factor of the score,
because each can be moved without serving anyone; the column beside it says how, and what
guards it.

| Measure | Read from | Moved without serving by → guarded by |
|---|---|---|
| spikes per planned issue; refuted share | `SPIKE` messages before the valid `PLAN`; their outcome line | spiking for show → a band, not a target |
| plan churn | valid `PLAN`s per served issue (HOP's rulings) | — |
| protocol error rate | invalid rulings ÷ HOP messages (`issueState`) | — |
| hand-overs; quiet-owner claims | `RELINQUISH To:` followed by `CLAIM`; claims under HOP.md, *Claiming an issue from a quiet owner* | — |
| rounds per merged pull request | heads judged before the `PASS` (`Head:`) | — |
| finding persistence; fixed-versus-refuted share | the same rule id on the next head's `BLOCK`; the `ANSWER`'s numbered disposition lines | refuting everything → persistence and escapes rise |
| validator yield; escape rate | `origin:block` issues; escapes ÷ `PASS`es | a soft validator → escapes; a harsh one → rounds and refutations |
| `ASK` latency | the share answered within Time; the median, in units of Time | not asking → read beside the `ASK` count |
| Confidence calibration | per tier, the share whose first judged head passed; an inversion between tiers with at least ten each is a finding | over-claiming → calibration falls |
| stepping stones | served issues with an earlier closed-unmerged attempt in their timeline | — |
| demand composition | coverage per `basis:`, `type:`, `requires:` and `origin:` | serving only easy `debt` and `chore` shows in the composition |

## 5b. Is the hive improving itself?

The score says how well the hive serves; these say whether it gets better *because it changed
itself* — the recursion a Darwin Gödel machine is named for.

- A **meta-change** is a served `hive:charly` issue whose pull request changes a
  way-of-working surface (HIVE.md, *Setting `hive:`*). The rules it changes are the `rule:` values its
  `PLAN` added — the ones the remedy changes — not those the issue cited as violated at filing.
  For a meta-change landed in several pull requests, its merge is the last leg's.
- **Recurrence of rule X** after a meta-change M that changes X: take the twenty pull
  requests merged org-wide immediately after M and the twenty immediately before, M excluded.
  In each window count the `BLOCK` findings citing X (each finding once per pull request,
  however many heads repeat it) plus the issues labelled `rule:X` created between the window's
  first and last merge, and divide by twenty. Recurrence is the after-rate over the before-rate,
  and undefined when the before-rate is zero. Below one, the ratchet held; at or above one, the
  lesson did not take, and that is a C1 finding against M. The ids are
  read from the rulebook as it stood when the meta-change merged, so a rule deleted or
  weakened to make its findings vanish counts as unresolved, never as zero.
- **Self-defect inflow** = new `hive:charly` issues with `origin:block`, `origin:session` or
  `origin:automation`, per merged pull request: how often the hive's own program is found
  wrong. It is read beside the count of meta-changes, so fewer filings cannot pass as fewer
  defects.
- **Transfer** = the drop (one minus recurrence) measured on the pull requests of
  configurations other than the meta-change's author, divided by the drop on the author's own,
  each side counted in the same two windows; undefined when either side has fewer than ten
  pull requests or the author's drop is zero. A lesson that helps only its author is a local
  trick, not an improvement of the hive.
- **The guard surface**: every merged change to a guarded surface (the rulebook's C12
  lists them) carries the keeper's sign-off on its head, and no claim broke the
  *Issue labels and hives* mandate's claim rule. Both counts are zero, or the wave reports which.

A wave's **self-improvement claim** holds when, against the previous wave, the score did not
fall and self-defect inflow did not rise; recurrence is below one for every rule its
meta-changes targeted; transfer is above zero; and the guard counts are zero. A condition whose
measure is undefined leaves the claim unproven, never held, and a wave with no meta-change
makes no claim.

## 5c. Who improves the hive

Every message, description and commit carries the author's harness, model, session and
confidence (HOP.md, *Attribution*), so the record says which configuration did what.

- **Roles.** The implementer is the merged pull request's trailer block; the analyst, the
  experimenter and the planner are the headers of the `RCA`, `SPIKE` and `PLAN`; the validator
  is the verdict's `Model:`. A description with no trailer block is a person's. A pull request
  older than the protocol is read from its footer's `Assisted-by:` line, split by the supported harness names (U5). Calibration reads the tier of the pull request's
  description.
- **Per configuration** — model × harness, per hive and per role: volume, clean rate,
  first-head `PASS` rate, rounds, escapes, voided claims, `ASK` latency, `G`, the
  meta-changes landed with the recurrence and transfer they bought, calibration, and cost in
  messages per served issue and days from open to merge; sub-agents are grouped by `Parent:`.
- **The validator is its own population**: its yield, finding persistence and escapes per
  validator model, so a lenient validator cannot make its authors look good.

The table is read with five guards, because configurations are not assigned at random:

1. Compare inside one hive and one cell, then weigh by the wave's mix.
2. Give every rate its count `n` and a Wilson interval, and rank nothing below `n = 10`.
3. Report the share of descriptions whose trailers do not parse or do not derive.
4. A change of model under one harness, or of harness under one model, is read as a before and
   after on the same cells — the one controlled comparison the record gives.
5. Identity is never a factor of the score. Beyond the hive page's tie-break, which
   configuration to point at which hive is the keeper's work order.

## 6. Reading the grid

The grid is a read, not a store: every field it needs is one GitHub already returns, and this
page names them.

- The cell and the hives need the issue's labels (`category:`, `hive:`, and at close) and its
  repository's name; the composition needs `basis:`, `type:`, `requires:` and `origin:`;
  recurrence needs `rule:`; demand by DESIGN area needs `design:`.
- The served condition needs the issue's state and `state_reason`, its timeline's `reopened`,
  `cross-referenced`, `labeled` and `unlabeled` events, and each pull request's state,
  `merged_at` and changed files. A revert is a merged pull request whose title begins `Revert`
  and that cross-references the original. A pull request aimed at an issue is one that closes
  it or that its `PLAN` names as a leg; a pin advance that only follows a producer is none. An
  attempt on a cell is a pull request, merged or closed, that cross-references an issue in it.
  A populated hive has an issue filed in the wave. A hive's sessions are the slugs whose
  `Hive:` line joined it in the wave (HIVE.md, *Recording a join*) and the owners of its
  issues; a serving session is a `From:` slug on a served issue's merged pull request.
- The clean rate and the process vector need each HOP message — verb, `From:`, `To:`, `Head:`,
  the `SPIKE`'s stance on its verb line, the `ANSWER`'s disposition lines — judged by HOP's state machine
  (`scripts/gh/lib/hop.ts`), and every verdict: HOP's `## PASS` and `## BLOCK`, and before the
  protocol, the gate's `## Review — PASS|BLOCK` with its `Verdict:` line; a verdict counts only
  when the gate's account posted it (HOP.md, *Security*). Every comment's `created_at` and author
  login give the order, the Time clock and the account. A finding's rule id is the `N. **<id> —`
  that opens it.
- Attribution needs the trailer block of each description and each squash commit on `main`, and
  the footer of the descriptions written before the protocol.

The process measures start at the protocol's cutover, the label measures at the taxonomy's
merge, and the outcome measures read the whole history; an earlier issue without a label is
reported as unknown, never guessed.

The read is per repository, not by search: the search API caps a query at 1 000 results and is
rate-limited across every session working the org, while a repository's issues paginate without
a cap. GitHub's closing link is the weaker signal — it is recorded only when a pull request's
body uses a closing keyword — so the timeline's cross-reference is what names an attempt.

The org's GitHub binding of HOP (`scripts/gh`) reads most of these fields. A `charly` command
that computes the grid is requested rather than assumed: a recipe that needs `gh`, `node` and a
checkout is not a command this product's reader can run, and C7 puts the fix in the product,
not in a page.

## 7. The benchmark is the hive's own

DGM holds its benchmark fixed so the candidate cannot grade itself: that is what makes its
result comparable, and it is why its benchmark cannot grow. This hive does the opposite on
purpose: the grid is the demand its own sessions filed, the proof that a cell is served is its
own gate, and the `verification` row of the grid is literally *how much of what charly does,
charly can prove*. A check, a temporary copy, a plan or a probe lands as a request like any other, so
**the benchmark grows with the hive** — this is the vision's hive-in-the-loop evaluation,
where the result of each pass decides the next.

An endogenous benchmark is only worth what guards it. Four do, and each answers a failure DGM
measured:

- **the survivor filter** (*Coverage, width, cost and generality*) — a closed issue is not a solved one; a fabricated close does
  not count, and an escape costs the fix that caused it.
- **the gate on the committed tree** — the change is judged by the gate of its change class on
  the committed tree it will push, over everything the repository's own CI runs (C11), and the
  required workflow is defined in `opencharly/.github` — another repository than the one under
  review.
- **the fresh validator** — a context that never authored the change, re-deriving every claim
  from the pull request, the tree and the rulebook. It is why a rewritten detection
  rule cannot pay: the reviewer's instructions come from `main`, not from the diff.
- **the pinned rulebook and the keeper's signature** (*Is the hive improving itself?*) — recurrence is counted against the
  rules as they stood, and every change to the rules, the protocol, this objective or the judge
  carries the keeper's sign-off. Deleting the marker that detects a failure — the cheat DGM
  caught its own agent making — shows up as an unresolved rule, not as an improvement.

## 8. Selection: which request next

Selection is two-level. **First the hive**: a session joins one hive at a time, and the
keeper's work order decides; otherwise it joins the least-covered hive it can serve, as the
hive page computes it (HIVE.md, *Choosing a hive*) from this page's per-hive coverage. **Then the issue
inside it**: the ordering this objective implies weights a ready issue by its cell's uncovered
share (1 − coverage), divides by one plus the attempts on that cell over the last four waves —
so exploration does not starve, the role DGM's archive sampling plays — and multiplies by one
plus the open issues in the hive sharing one of its `design:` or `rule:` labels, so one root fix
serves all of them; the oldest breaks a tie. The three rules with the worst recurrence form a
proposed `hive:charly` work order against their owning skills.

The hive choice is in force through the rulebook's *Issue labels and hives* mandate. The in-hive ordering and the
proposed work order are not: `worklist` returns the issues with an open call for help first and then the
oldest (`scripts/gh/lib/owned.ts`, `worklist`), and changing the work order is the keeper's, so they are
requested rather than assumed.

## 9. Limits

This page adds no command, word, plugin, store, service or persisted metrics file. The grid, the
hive view and every measure beside them are a view computed at read time from records that
already exist, which is `D-STATE-1` (core keeps only the state, what was settled and the
store; everything else is seen by reading it) — a metrics file with no reader is dead on
arrival. It records no measured result of a wave,
because such a value goes stale and the record of a wave belongs to the pull request that takes
it. A cell or hive regression is reported, not adjudicated: whether a class of
request may be dropped is a keeper's question (K1/K2), and a counter cannot answer it.
