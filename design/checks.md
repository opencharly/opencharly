# The design check

What compares `DESIGN.md` with `DESIGN.cue`, and the ledgers it reads. The design itself is
[`DESIGN.md`](../DESIGN.md), which states what must be true; this page states how that is checked
and how the design is changed. A `§` number or a `D-…` id on this page is `DESIGN.md`'s.

## Appendix A — the checks

### A.1 What is checked, and why

`DESIGN.md` and `DESIGN.cue` state the same design twice: once in prose and tables for readers,
once as schema for machines. Two statements of one thing drift unless something compares them.
The design check is that comparison. It runs locally and on demand — there is no CI gate — and a
change to `DESIGN.md`, `DESIGN.cue`, `GRIEVANCES.md` or the check itself lands only with its output on
the final committed tree pasted into the PR body. It relies on the pinned CUE v0.18.0, on
`git` — the schema-pattern gate (A.11) and the citation control (A.13)
read the pinned modules through the tree's own index — and on `python3`, which the ledger's
definition-shape walk (`scripts/design-shape-check.py`) already needs. No other toolchain is
needed, and in particular no Go.

`DESIGN.cue`, beside `DESIGN.md`, is the single copy of the schema: the authoring schema of
Part III and the core↔plugin protocol of §4. It is written with the patterns of §10.1.
When implemented, its definitions move into their owning modules (§10.2, §3.1). Any document can be
validated with `cue vet -d '#Document' DESIGN.cue charly.yml`, the local document included, once each
`null` is taken out of it (D-DEF-5).

| File | Role |
|---|---|
| `DESIGN.md` | the design, normative |
| `DESIGN.cue` | the schema, the single copy |
| `scripts/design-check.sh` | runs every control below, in order; the one command to run |
| `scripts/design-cue.sh` | provides the pinned CUE v0.18.0 |
| `scripts/design-consistency.sh` | compares DESIGN.md with DESIGN.cue |
| `scripts/design-examples.sh` | validates every example and every negative case |
| `scripts/design-dpat.sh` | checks the schema patterns (D-PAT-1, D-SCH-1) in `DESIGN.cue` and every pinned plugin CUE module, on the half of each the pinned CUE text decides (A.11) |
| `design/dpat-baseline.tsv` | the FROZEN census of the schema-pattern violations that gate tolerates, and the issue that retires it (A.11) |
| `design/dpat-admission.tsv` | the known schema-pattern debt that enters the census later than the baseline, with WHY it cannot be retired yet and the issue that retires it (A.11) |
| `design/example/load.cue` | the loader's view of a document (§11.1 stage 3, D-LOAD-5), in CUE |
| `design/example/rules.cue` | the §12.4 rules that a single document can show, in CUE |
| `design/negative/*.yaml` | one document per rule that breaks exactly that rule |
| `design/dulling-disposition.md` | the ledger's readable face, generated (A.10) |
| `scripts/design-disposition.sh` | renders `design/dulling-disposition.md` from the ledger |
| `design/parity.tsv` | the parity ledger: every current capability and the mechanism that absorbs it (A.7) |
| `scripts/design-ledger.sh` | checks the capability ledger: coverage, verdicts, citations, and the disposition table's currency (A.8, A.10) |
| `scripts/design-cite.sh` | resolves every citation into a pinned module AT THE PIN: the path exists there, a named construct is declared there, and a line range still holds the construct and the bytes its row was affirmed against (A.13) |
| `design/cite-baseline.tsv` | the construct and the digest of every line citation into a pinned module, recorded when the row was affirmed (A.13) |
| `design/dulling.tsv` | the capability ledger: every current capability, and whether the target form lands it whole (A.8) |
| `design/dulling-admission.tsv` | the new-capability paths of the capability ledger (A.8) |
| `scripts/design-contract.sh` | compares `DESIGN.cue`'s method and role tables with the pinned contract's, and checks every shape it names is declared there or a baseline row (A.14) |
| `design/method-shape-baseline.tsv` | the method-table shapes the pinned spec schema does not declare yet, each with its tracker issue; a row leaves when the contract follows (A.14) |
| `scripts/design-schema-check.py` | compares every `DESIGN.cue` definition marked `@owner(spec)` with the same-named pinned `spec/schema/*.cue` definition's fields and requiredness, and checks the spec-owned definitions the schema does not declare yet are baseline rows (A.15) |
| `design/schema-baseline.tsv` | the `DESIGN.cue` `@owner(spec)` definitions that lead the pinned spec schema, each with its tracker issue; a row leaves when the contract follows (A.15) |

**Pins are not this check's.** The umbrella tracks the branch each `.gitmodules` entry declares
(D-REF-10). Appendix ids are stable and are never renumbered.

### A.2 `scripts/design-check.sh`

```bash
bash scripts/design-check.sh
```

Runs in the repository root, in order, and stops at the first failure: the toolchain (A.3), the
consistency check (A.4), the example check (A.5), the ledger check (A.8), the citation control
(A.13), the schema-pattern gate (A.11) and the contract control (A.14). It has no logic of its own;
each control lives in exactly one script, and no check writes to the repository. The committed
negative cases (A.5) and the `--self-test` mutations of the ledger check (A.8), of the citation
control (A.13), of the schema-pattern gate (A.11) and of the contract control (A.14) are the proof
that each check can fail.

**The gate has a caller.** A control that nothing runs enforces nothing, so the umbrella's
pre-push hook (`hooks/pre-push`) runs this command for a push whose commits change one of the
surfaces these seven controls read, and refuses the push on a finding. Which pushes those are is
defined once, in `scripts/design-gate-inputs.sh`; `scripts/check-design-gate.mjs` asserts that
the caller is wired and FIRES it, because an unwired gate runs only when somebody remembers
it. The command above stays runnable at any time.

### A.3 `scripts/design-cue.sh` — the toolchain

Prints the path of a CUE v0.18.0 binary; every other script obtains `cue` through it. It uses `cue`
from `PATH` only if `cue version` reports exactly `v0.18.0`. Otherwise it downloads the release
archive for the host platform into `$XDG_CACHE_HOME/charly/tool/cue/v0.18.0/`, verifies its sha256
against a table pinned in the script (the digests GitHub publishes for the release assets), checks
that the unpacked binary reports `v0.18.0`, and publishes it into the cache with an atomic rename.
A digest or version mismatch fails; there is no fallback to another version.

v0.18.0 is pinned because the schema uses language v0.18.0: strict embedding with the `...`
spread (S6), and errors reported through hidden fields, which let a package-level vet check the
schema's own tables.

### A.4 `scripts/design-consistency.sh` — DESIGN.md ↔ DESIGN.cue

Each check below names, on failure, the file, the line, and both disagreeing sides.

1. **Tables.** A table whose content mirrors the schema is preceded by a marker:

   ```text
   <!-- schema: <source> [<source> …] [col=N] -->
   ```

   The table's column `N` (default 1) must list, as backticked words, exactly the names of the
   sources, in both directions. A source is a struct definition such as `#Os` (its field names), a
   word list such as `_kindWord`, or `keys(` a tag table `)` such as `keys(#ActionAlt)` (its tags). Field names come from
   `cue exp gengotypes`, the CUE CLI's Go type export, whose Go structs carry every field, optional ones
   included, as `json` tags; the CUE language itself cannot enumerate optional fields. A marker
   with no table under it fails; marker-shaped lines inside fenced code are illustrations and
   are skipped. An unmarked table fails too when its backticked first column contains every name
   of a source of three or more names (any struct definition, word list or tag table of
   DESIGN.cue) and those names are more than half of the column's words, so a table cannot
   mirror the schema, with or without words of its own, without being checked. A table that
   names words of many sources mirrors none of them.
2. **Word lists and references.** The word lists in `DESIGN.cue` that mirror definitions —
   `_candyField`, `_deployField`, `_directiveWord` — equal the fields of those definitions; the
   verb tables `#FactVerbAlt` and `#ProtocolVerbAlt` share no word (D-VERB-6); and
   every kind list of an `@ref` attribute or a type-table `ref` list (S9) in `DESIGN.cue` equals a `want:` list of
   `design/example/rules.cue`, in both directions, so the executable reference rule cannot drift
   from the schema. The reference kinds `DESIGN.md` states in prose are compared with the same
   attributes by `scripts/design-ref-prose.py`: the (field, kinds) pairs of D-VAL-2's clauses
   equal the `@ref` attributes' pairs, each `from:` clause with a subject kind states the `from`
   kinds of that kind's `create` definition (or `#Candy`'s), every row of §14.1's `from:` table
   (each label of a merged row) names exactly that kind's `from` kinds, and every backticked
   `field[?|!]: #Ref @ref(kinds)` example in `DESIGN.md` equals an `@ref` attribute for that
   field, requiredness and kind list. The leg's own arms run on every run: five mutated copies of
   `DESIGN.md`/`DESIGN.cue` — a D-VAL-2 `from:` clause dropping a kind, a D-VAL-2 clause deleted,
   a §14.1 row's `from:` kinds written as `—`, a stale inline `@ref` example, an `@ref` attribute
   losing a kind — must each fail for its own reason, or the check fails.
3. **Rules.** Every `// D-…` tag in `DESIGN.cue` names a requirement of `DESIGN.md` and has a
   negative case. Every negative case names a tag or a §12.4 rule. The rules `rules.cue` emits are
   exactly the §12.4 rules whose "Design check" column says `rules.cue`; each has a negative case,
   and the one owner a §12.4 rule names, every requirement row's `Owner` cell and every example marker's
   `owner=` is one owner word — `org`, `core`, `spec`, `sdk` or the plugin of a word (D-REPO-4); a
   requirement row in a table without an `Owner` column fails. The owner words of a §22 command are
   read from the command table's own rows, never from its requirement rows. The leg runs its own arms on every
   run: five mutated copies of DESIGN.md — an owner that is no owner word, an example marker without
   `owner=`, a §12.4 owner in the `plugin-` spelling, a table without an `Owner` column, a §12.4 rule
   with two owners — must each
   fail for its own reason, or the check fails. The check proves traceability — a tag, a case and an expected error that belong
   together — not that the tagged line is the whole enforcement; that is what review of the tag
   and the case's expected text is for.
4. **Identifiers.** Requirement IDs are unique and rise per area in order of appearance; a
   retired requirement leaves a gap, and its id is not reused. Every ID mentioned in DESIGN.md, DESIGN.cue and the `design/` files —
   ranges `D-X-a..b` included, the parity ledger `design/parity.tsv` (A.7) and the capability
   ledgers `design/dulling.tsv` and `design/dulling-admission.tsv` (A.8) among them — is defined
   in `DESIGN.md`, and every `§` reference in DESIGN.md, DESIGN.cue and in a ledger's requirement
   column (`home` in A.7, `guideline` in A.8) names a section.
5. **Words.** No "Not" term of the §2 registry, nor its plural, appears outside §2, in this
   document or in DESIGN.cue (only the text is matched, never a file path). A backticked protocol
   method is spelled as its word list spells it. Every key in DESIGN.cue — fields, tag-table
   keys, word lists — is singular: a key ending in `s` must be one of the singular nouns and
   predicates listed in D-NAME-1. Every schema-pattern reference `S<n>` in DESIGN.md and
   DESIGN.cue names a pattern §10.1 defines. No prose states the size of a set: a number word
   before a set noun, or an id range from a set's first row, fails in DESIGN.md and DESIGN.cue
   (A.6). Kind
   words, directives and the field names of node-bearing bodies are disjoint (D-SCH-6). Every
   backticked definition or word-list name (`#…`, `_…`) outside a code block names a definition
   of `DESIGN.cue`, so prose cannot cite a shape the schema no longer has.
6. **Patterns (D-PAT-1).** `DESIGN.cue` contains no `close(`, no `matchN`, no forbidden field
   written as `?: _|_`, and exactly one open struct `{...}` — the `#Opaque` definition. Every other
   line that uses `#Opaque` marks itself `// S10`, so no first-party word is left untyped
   (D-KIND-5).
7. **Table shape.** Every row of every table in `DESIGN.md` carries its
   header's cell count and ends with `|`, so a stray cell cannot silently misalign a normative
   table.
8. **Grammar (§10.1).** `cue vet DESIGN.cue` passes as a package, so the schema's own table
   invariants hold (one default driver per subsystem, D-DRV-1). No word is written beside a word union
   (`or(_xWord) | "w"`); every default word of a word union is a row of its table; no inline enum has
   three or more words (S3); no `@go(` attribute appears (D-LAW-9); no definition ends in a retired
   suffix (D-NAME-4); every vocabulary table names an `@vocab` owner that is `core`, `registry`
   or a word (§3.1); every field name, tag-table key and word is snake_case (D-NAME-2); no
   inline struct declares a named field besides its S4 tag, at any depth (S1, C1); and no row of a
   typed row table writes an inline struct with fields into a shape slot (S11).

### A.5 `scripts/design-examples.sh` — examples and negative cases

**Examples.** Every fenced YAML block of `DESIGN.md` starts with ```` ```yaml ```` at the start
of a line and is preceded by a marker naming it:

```text
<!-- example: <id> -->               a complete document
<!-- example: <id> context -->       part of the shared project
<!-- example: <id> uses-context -->  a fragment of the shared project
<!-- example: <id> labels -->        an artifact's decoded labels, validated against #Labels
```

A YAML block with no marker, a ```` ```yml ```` fence and an indented YAML fence each fail the
check, so no example escapes validation; example IDs are unique. A `labels` example is validated by `cue vet -d '#Labels'`
alone. Each `alone` and `context`
example is a document of its own. The `context` blocks (the imports of §18.2 and the plugins of
§7) and every `uses-context` block together form **one** project, validated as one document —
so a name defined twice across examples is caught as in a real project. `GRIEVANCES.md` is read by
the same check under the same markers. Its examples are complete documents, each a `charly.yml` that
imports what it uses, so each is validated alone and none can drift from the design; a
`uses-context` block there would join the `context` blocks of `DESIGN.md` as a second project.
Every document is extracted into a temporary directory — no copy is kept — and must
pass each stage below, in order. A document with a `null` is first read as D-DEF-5 says: each key that
holds one must be a field or an entry of a map, and the stages get the document without it. In an
`#Opaque` value a `null` stays:

1. **The loader's view** (`design/example/load.cue`), as §11.1 stage 3 and D-LOAD-5 specify: the
   directives are checked against the envelope, beside the data (a value selected out of a
   definition keeps its closedness under language v0.18.0); each top-level node is unified with
   the one entry of `#NodeAlt` its kind key selects (the candy when it has none); each inner or
   beside node with the one entry its kind key selects in what its parent's row admits (`admit`,
   `beside` of `_deploymentKind`); each step of a top-level node or of its kind body with the one
   `#StepAlt` entry its intent selects — a check with its fields and the one verb arm it names,
   never the whole verb union, so the diagnostic names the wrong field. More than one kind key, a node a body does not admit, and a step with no
   intent, more than one intent or the wrong number of verbs are reported as "exactly one of …".
   Diagnostics therefore name the field that is wrong in the alternative the author chose.
   Deeper nodes and their steps are unified through their parent's definition: the dispatch
   stops at that depth, and the negative cases below
   it assert the field CUE reports. The loader in core dispatches at every depth.
2. **The root union.** `cue vet -d '#Document'` must give the same verdict. This proves that the
   one-line command of A.1 and the loader's view agree, and it covers nested nodes completely.
3. **Whole-document rules** (`design/example/rules.cue`): the §12.4 rules whose "Design check"
   column says `rules.cue` (A.4 check 3 keeps the two in step), over top-level nodes and the
   candies one level inside them; references are walked through up
   to three dotted segments, and a namespaced reference to its namespace. The check fails
   on any entry in the resulting `violation` list and prints each with its node.

**Negative cases.** Each `design/negative/*.yaml` is a minimal document that breaks exactly one
rule, with a header:

```text
# rule: D-…        the rule it breaks: a DESIGN.cue tag or a §12.4 rule
# expect: <text>   text the failure must contain
# def: #Request    optional: validate against this definition instead (protocol messages)
```

A §12.4 case must pass the schema and be rejected by `rules.cue` with a violation of its rule, so it
isolates that rule. A protocol case must be
rejected by `cue vet -d <def>`. Any other case must be rejected by the loader's view and by the
root union. In every case the output must contain the expected text, so a case rejected for an
incidental reason — not the rule it claims — fails the check.

### A.6 Changing the design

D-LAW-13 says when the design changes at all; this section says how.

A design change whose decision is **contested** gets its RFC **before** the amendment: the contested
call is argued and settled first, and `DESIGN.md` is amended once it is — never the reverse.

A change is made in this order, in one change: `DESIGN.cue` first, then the examples and negative
cases, then the prose, then `bash scripts/design-check.sh` until it passes. A new rule the schema
enforces gets a tag and a negative case; a new rule it cannot express gets a §12.4 row naming its
owner and where it is proven, and its negative case.

**Adding a row touches no prose.** A set that can grow — mechanisms, kinds, roles, intents, phases,
channels, verbs, checks, stages — is its table, and the prose names the set and points at its table;
it never states the set's size or spans its ids ("<n> mechanisms", `M1`–`M<n>`). A row added or
removed therefore changes its table and nothing else. "One" and "both" are not sizes: "one" states
that a concept has a single form (D-LAW-1), and "both" names the two sides of a law that admits
exactly two ("created or connected, never both", D-DEP-6). A.4 check 5 enforces it.

### A.7 `design/parity.tsv` — the parity ledger

The target loses no capability, and the ledger is the proof. One row per word a product plugin's
manifest declares, per subcommand whose disposition differs from its group, and per runtime capability
of the measured host documents, each naming the mechanism of §1.1 that absorbs it, the DESIGN home
(a requirement or a section, resolved by A.4 check 4), the target form, and the evidence. A
disposition is `kept`, `renamed`, `merged` (into a row of a mechanism), `non-first-party` (a
namespaced word, D-PLUG-7) or `retired` (with its replacement, if it has one, and the requirement or
keeper decision that leaves it out of the design). The `mechanism` column is the id of a mechanism
(D-LAW-8), or `workflow` or `authoring` for what sits on top of them;
`scripts/design-consistency.sh` enforces it. The ledger is written in **current** vocabulary on
purpose: the design's vocabulary binds the design, and the ledger's job is to name what exists today.

The ledger is the check, not the structure: a capability with no home amends a mechanism of §1.1, first
(D-LAW-8); it never gains a special case.

### A.8 `design/dulling.tsv` — the capability ledger

`design/parity.tsv` (A.7) proves *where* a capability lands. It cannot ask *whether* it lands whole:
a `merged` disposition says which row absorbs a word, never that the row keeps every operation,
guarantee and freedom the word has today. The capability ledger asks the second question, and is
the standing evidence that the target loses a capability only where the document says so.

`design/dulling.tsv` has **one row per `design/parity.tsv` capability, in parity order**, and
seven columns beside the capability:

| Column | Holds |
|---|---|
| `today` | what the capability does on the current tree, and the artifact that shows it |
| `guideline` | the requirement that governs it (`D-…`) or the section (`§…`), or `—` |
| `target_form` | what the target design allows for it |
| `verdict` | `sharp`, `dulled`, `forbidden` or `unknown` |
| `dulling` | the one clause that blunts it, quoted; `—` when the row is `sharp` |
| `evidence` | the `DESIGN.md` requirement or section that carries the rule (`D-…`/`§…`, never a line), the `DESIGN.cue` definition the row names (where it names one), and the path that shows today — a path of a pinned module, optionally narrowed to a construct by NAME (`<path>:<definition name>`, which a pin advance cannot falsify) or to a line range (A.13) |
| `action` | `none`, `amend <id or §>`, `accept retirement` or `verify live` |

A **verdict** is `sharp` when every operation, guarantee and freedom survives — a rename, a merge
into a row, or a re-homing under a namespace is sharp when the union is preserved — `dulled` when
the target form is weaker: an operation gone, a guarantee narrower, a freedom withdrawn, or the
capability reachable only as a row of a closed table where today it needed no amendment. It is
`forbidden` when the target has no form for it, and `unknown` when `DESIGN.md` does not govern
it or today's surface could not be evidenced.

`design/dulling-admission.tsv` carries the other half: one row per way a **new** capability enters
the system — a kind, a verb, an operation, a driver row, a capability type, a stage — and whether
that path can be taken without amending `DESIGN.md`. It uses the same verdict vocabulary.

`scripts/design-ledger.sh` is the check, and A.2 runs it. It fails, naming the file and the row,
when the ledger does not cover `design/parity.tsv` exactly (one row per capability, in parity order,
no duplicate, no extra), when a verdict or an action is outside its enum, when a row is short or
has an empty cell, when a row cites `DESIGN.md` or `DESIGN.cue` by line rather than naming the requirement, section or
definition (a line drifts on every edit of `DESIGN.md`; a name cannot), when a cited requirement
or section is not one `DESIGN.md` defines, when a row names a definition that `DESIGN.cue` does
not define or defines more than once, or when a row names a definition its `evidence` does not cite.
A name a row cites as `<pinned path>:<definition name>` is a different claim and belongs to a different
control: it says "the pinned module declares this construct", so `scripts/design-cite.sh` resolves it
at the pin (A.13), and it is not required to be a definition of `DESIGN.cue` — §10.2 moves a
definition into its owning module, and a control demanding both homes would forbid the target the
design is aiming at.

Both ledgers are written in **current** vocabulary, exactly as A.7 is: `DESIGN.md`'s terms (§2)
bind the design, and a ledger's job is to name what exists today. A capability therefore lands
`dulled` only with a quoted clause and a resolving citation, and its `action` either accepts the
trade or names the amendment it owes; a capability with no home still amends a mechanism of §1.1,
first (D-LAW-8). A capability `DESIGN.md` **retires** is recorded once, with its rule and its
count, in A.9 — and its row cites it.

### A.9 What the design retires, and why

A capability the target drops on purpose is a **decision**, and a decision belongs on this page
where it can be read and checked — not in a review thread. This section is that record. Every row
below has `accept retirement` in its ledger `action` and cites `§A.9`. A row that cites no requirement
cites a decision of the design's keeper, with its date.

| Capability | Retired by | Authored uses at retirement |
|---|---|---|
| `kind:agent-team` | D-KIND-1: the first-party kind set is closed, and a team is a workload the cluster kind already carries | 0 of 148 authored manifests |
| `kind:desktopentry` | D-KIND-1: it is not in the first-party kind set. Its content is a candy's `file:` (D-IR-4): a `file:` entry has exactly one effect, so an entry that both writes and registers is two entries | 0 of 148 |
| `kind:displaymanager` | D-KIND-1: it is not in the first-party kind set. Its content is a candy's `service:`: a candy's service names one unit's exec and user; a manager-specific render is the manager's own file | 0 of 148 |
| `kind:session` | D-KIND-1: it is not in the first-party kind set. Its content is a candy's `file:` and `service:` | 0 of 148 |
| `kind:theme` | D-KIND-1: it is not in the first-party kind set. Its content is a candy's `file:`, with its bytes written out | 0 of 148 |
| `verb:file-parity` | D-VERB-6: no arm of `#FactVerbAlt` or `#ProtocolVerbAlt` names it, so it is no first-party verb | 0 of 148 |
| `verb:module-pins` | D-VERB-6: no arm of `#FactVerbAlt` or `#ProtocolVerbAlt` names it, so it is no first-party verb | 0 of 148 |
| `verb:splice-region` | D-VERB-6: no arm of `#FactVerbAlt` or `#ProtocolVerbAlt` names it, so it is no first-party verb | 0 of 148 |
| `kind:android` | keeper decision 2026-11-27 (Android removed completely, including its device support); no replacement | 0 of 121 authored manifests |
| `deploy:android` | keeper decision 2026-11-27 (Android removed completely, including its device support); no replacement | 0 of 121 |
| `verb:adb` | keeper decision 2026-11-27 (Android removed completely); no replacement — the `adb:` venue arm and every typed device operation leave with it | 0 of 121 |
| `verb:appium` | keeper decision 2026-11-27 (Android removed completely); no replacement — the `appium:` protocol verb and its checks leave with it | 0 of 121 |
| `kind:jetkvm` | keeper decision 2026-11-27 (JetKVM removed); no replacement | 0 of 121 |
| `verb:jetkvm` | keeper decision 2026-11-27 (JetKVM removed); no replacement — the generic `display` verb and the `kvm` venue stay | 0 of 121 |
| `command:generate-podcast` | keeper decision 2026-12-13 (the podcast family is archived); no replacement — its plugin leaves with it | 0 of 259 |
| `command:firecracker` | keeper decision 2026-12-13 (the firecracker family is retired); no replacement — its plugin leaves with it | 0 of 180 |
| `deploy:firecracker` | keeper decision 2026-12-13 (the firecracker family is retired); no replacement — the `firecracker` driver row leaves and `vm` keeps its other drivers | 0 of 180 |
| `kind:firecracker` | keeper decision 2026-12-13 (the firecracker family is retired); no replacement — a microVM entity is not authored; `isolation: {microvm: {}}` stays | 0 of 180 |
| `step:plugin-tree` | keeper decision 2026-12-13 (the firecracker family is retired); no replacement — it was declared by the retired deploy plugin alone | 0 of 180 |
| `verb:firecracker` | keeper decision 2026-12-13 (the firecracker family is retired); no replacement — the driver it reported leaves | 0 of 180 |
| `step:apk-install` | keeper decision 2026-11-27 (Android removed completely); no replacement — the step leaves with the platform | 0 of 121 |
| `command:agent` | keeper decision 2026-12-28 (the design keeps what the core and the missing plugins need); an agent is reached with `cmd`, `shell` and `console`, as every deployment is (D-CLI-1) | not counted |
| `command:tui` | keeper decision 2026-12-28 (the design keeps what the core and the missing plugins need); no replacement | not counted |
| `command:merge:box` | keeper decision 2026-12-28 (the design keeps what the core and the missing plugins need); no replacement | not counted |
| `command:preempt` | keeper decision 2026-12-28 (the design keeps what the core and the missing plugins need); no replacement: a conflict names the holder, and whoever runs it stops it (D-HW-8) | not counted |

The count column is information for whoever migrates documents, never a test: a capability retires
because a requirement or a decision of the design's keeper leaves it out of the design, and one the
design specifies stays, used or not (D-LAW-2). The count is measured by grepping every authored
`.yml`/`.yaml` outside `docs/` and generated `.build/` trees for the capability's own key. Every row
records `accept retirement` in its ledger `action` and cites `§A.9` where a ledger row remains; a capability retired together with the module that
provided it has no ledger row left, and this section is its record.

A capability the target keeps but **narrows on purpose** is the same kind of decision, and this
section records those too:

| Narrowing | The rule that holds it | What it means for an author |
|---|---|---|
| a plugin's internal operation | D-VERB-6 — a plugin's internal operation is an `api` method reached by a request to its key, never a verb | the operation still exists, for plugins; an author does not call it as a step verb |
| a state-changing operation | D-VERB-1 — a verb observes and never changes state; a state change is a field (the heading *The IR*), and the one step that changes state is a `run:` step | the same action is a field on a node or a `run:` step's command, not a typed verb operation |
| a per-init rendering vocabulary | D-KIND-2 with the renderer rule — one renderer per unit format serves every init | a new init format is a renderer, not a vocabulary an author writes |
| a list of matchers on one assertion | D-VERB-3 — a matcher is exactly one comparison, and `not`/`json` compose any matcher | several comparisons are several steps, or one composed matcher |
| printing a secret's value | D-SEC-1 — a secret never enters the store, artifacts, labels, IR, state or output | there is no `get`: a value reaches a consumer as a `secret:` need, never as text on a terminal |
| an alternative loader | §3.1 — loading and linking are core's own | there is one loader, named once; a plugin does not swap it |
| a swappable repository-fetching backend | §18.3 — repository fetching is one mechanism, not a word | one implementation, not a registry word an author can swap |
| the switches of a `local` install | keeper decision 2026-12-23 (everything is allowed by default); no replacement | no switch keeps an install from changing repositories, running a step as root or starting services; a candy that does not fit the host is left out of its stack |
| writing a new secret into a running deployment | D-SEC-3 — a secret is bound when a deployment is realized | a new value needs the deployment realized again; there is no `check sync-credential` |
| copying a machine's deployments to another machine | no requirement keeps it | there is no `deploy export` and no `deploy import`; `deploy add` on the other machine writes the deployment there |
| taking over a deployment with a command of its own | no requirement keeps it | there is no `deploy adopt`; the author writes the deployment, and `deploy add` realizes it |
| deploying an image without its repository | D-DOC-6 — the box is one of the project or a remote node name | there is no `deploy from-box`; `deploy add` takes the box from its repository (D-REF-7) |
| switching a machine's power with a command of its own | D-DEP-12 — a stop ends by force what does not end when asked | there is no `power`: `start`, `stop` and `restart` do it for what charly runs, and a machine reached through an IP-KVM is observed and not switched |
| a second form of a marketplace family's MCP server | D-LAW-1 — one concept, one name, one form | `mcp_server` is the one field; a server that is started has `command` and `arg` in place of `argv` |
| an outcome of a harness step that counts as a pass, and a step that repeats itself | D-FLOW-2 — beside a stage's `retry:` nothing else repeats a stage | a step that is `failed` counts as failed, whatever the reason, and its stage repeats or ends |
| the input and output files of a pipeline | D-LAW-1 — one concept, one name, one form | a step's command names the files it reads and writes; the pipeline has no second list of them |
| each round's tree kept as a commit on a branch of its own | no requirement keeps it | a stage under `retry:` works on one tree; a pipeline that keeps each round commits it in a step |
| a run's own secret value in a check's text | no field, because a check's `command` can do it | the check's command makes a random value, stores it and reads it back, so no agent can know it beforehand |
| a raw runtime setting on a node | D-HW-5 — no candy, box or deployment carries raw runtime settings (capability lists, security options, device paths) | the setting is a capability type with a plugin behind it, never a free field |
| a driver's own command surface | D-DRV-1 — a driver is a row served by the plugin of its word, never a field or command of its own, and a kind only where its word already names one | a driver declares what it serves (`form`, `access`, `capture`), and its plugin answers the `driver` methods its subsystem lists (§4.2); any other operation it needs is a verb or a capability type, never a field on its row |
| a step that runs several verbs | D-VERB-5 — a `check` step has exactly one verb | several checks, one per verb; a shared `input` is a parameter and an `output` is a capture |
| a shared GitHub client that also writes issues and pull requests | no first-party word writes a pull request | fetching stays shared; an issue or pull-request operation is a plugin's OWN namespaced word (D-PLUG-7), never an arm of the shared mechanism |
| an image re-tag or a seeded volume in the authored model | D-CLI-2's writer list names what may write, and D-STORE-3 makes one content-addressed store the only cache | a re-tag is the store's own operation and a seed is a volume's own `from:` or `pull` (D-VOL-7), so neither is an authored field; what a document does write is a `vm` node, which its author writes with its `source:` |
| a second on-disk cache | D-STORE-3 — one content-addressed store holds every cached item, and no other on-disk cache | `clear`, `refresh` and `bypass` act on the STORE, so a cache command that managed a second disk cache has nothing to manage |
| a writer for a candy alone, and one that appends its packages | D-CLI-2 — `box set` writes a field of any node | `box set` writes the field, a list of packages included; `candy params` stays |
| a command that writes a `vm` node from a virtual machine or a disk that exists | D-CLI-2 lists no such writer | the author writes the node, with its `source:` |
| a list of the check runs that are over | no requirement keeps it | a check run is read with `check report` |
| a lease that takes a resource from a deployment that runs | D-HW-8 — a conflicting request names the holder, which charly never stops for it | whoever wants the resource stops the holder and starts it again; a deployment has no `preemptible` and no `resume` |
| capture, kill, list and send of an agent's terminal | D-CLI-1 allows no command for one kind alone | `console` attaches to it, and `stop` ends it |
| a note added to a finished check run, a list of the harnesses, and the commands that stop a check run, name its scope or its last tag, or evaluate it | no requirement keeps it | a check run is read with `check report` |
| a document that selects its driver | D-DRV-2 — no authored document names a driver; the local document's `driver:` word chooses it, and the same box runs under every driver of its kind | a vm's `config:` holds what the BOUND driver understands (D-HW-5), but which driver is bound is the host keeper's one word, never a field |
| a host driver mode set by a document | D-HW-9 — the host's keeper sets the mode of a card | readiness and the list of what is leasable are `charly doctor` and `status`; setting the host's driver mode is a host operation, never an authored field, and a dry run is `charly box inspect` |
| a second pipeline engine | D-FLOW-1 — `charly pipeline run <name>` is the only runner, and no subsystem row offers another | the engine is the PIPELINE KIND's own implementation, so no alternative engine can be provided and the engine's workflow surface does not enter the registry |
| a verb per command-line tool | a `builder` row does exactly one thing, and a command is a `run:` step with `run_as` | mise is PROVISIONED by a builder and INVOKED by a run step; there is no verb per tool, and the arbitrary subcommand a tool offers is the run step's command line |
| a manager's own settings named by the design | S10 — a manager package's `config` is `#Opaque`, the ONE open struct, because the owning manager plugin defines its fields | a helm release's `repo`, `release`, `namespace`, `wait` and `timeout` are the PLUGIN's keys inside `config`, so the design neither names nor type-checks them |
| a check of a manager's package, such as a Helm release's status or revision | D-VERB-2 and D-VERB-6 leave it to a `command` | the check is a `command` that runs the manager's own tool, with its `stdout` matched |
| an action that asks for a reboot | D-REAL-2 — the guest restarts by itself on a boot-content change, and D-IR-2 keeps every action reversible | a reboot is NOT a step: content that changes the boot makes the guest restart, so nothing has to ask, and an action that cannot declare its reverse is not one |
| a step that places a plugin's binary | section 20 — one content-addressed store, and every fetched or built thing is an entry core delivers | a plugin is a store entry, so no step puts its binary somewhere: the store does, and a deployment reads a view |
| a `group` kind | D-NEST-2 — a node written inside another is part of it, and a node beside it is an alongside root | a group is a TREE POSITION, not a kind: what it gathers are the nodes inside it, and there is no targetless node to name |
| a repository-wide default for box fields | D-DEF-2 — a document's `default:` is a partial of the fields a `pod` or `vm` writes, plus `image_registry`; a box's own fields are never defaulted | each box states its fields, or composes a shared base box or candy (`from:`, `require:`); the build and retention settings that rode in the same block are the machine's (D-STORE-15, D-STORE-16) |
| an umbrella maintenance verb in the authored model | D-FLOW-1 — every action is a named set of stages of a loaded project's pipeline | the umbrella's own maintenance verbs run where no project exists yet, so they are outside the authored model — the design describes documents, not the tool that materialises them |
| a project-declared host-resource token | D-HW-4 with D-HW-5 — a resource is one listed in the local document's `resource:`, and a raw vendor id is a raw runtime setting | the host's keeper lists its resources; a project names one of them by a closed name (`nvidia`, `amd`, `intel`) and never a vendor id |
| a second way back to a known state | D-CAPTURE-5 — it is the one way back to a known state; a kind or a driver has no second one | the capture is the only way back, and it is not a deployment's knob: no mode, consistency or force-stop setting per document |
| a file's text authored inside a node | a skill's and a hook's file is at the `location` the node authors (D-KIND-9), and its text is never authored in the node | an inline body is that rule's alternative, and it has none |
| a driver named by an authored document | D-DRV-2 — no authored document names a driver; the driver is the local document's | a deploy names its KIND, and which driver serves that kind is the machine's choice |
| a second path into a capture | D-CAPTURE-4 — a deployment names a driver whose row declares process capture | what a driver can capture is its ROW's, so a path the row does not declare is not a path a document can ask for |
| a runtime mode or a raw filesystem setting on a deployment | §9.1 grants only the engine's rootful mode, preflighted against the driver, and D-HW-5 bars raw settings | the mode is the driver's, not a four-word choice per document; a read-only root filesystem is a raw setting and has no field |
| an application's own interaction path | D-VENUE-1 — a venue access is one of `exec`, `copy`, `log`, `console`, `display`, `forward`, and no kind, driver or application has one of its own | a tunnel is `forward`, a terminal channel is `console`, and the operations a channel offers are the venue's, shared by everything that reaches it that way |
| a host's own settings in the authored model | D-VENUE-2 gives a venue only the accesses it serves, D-HW-5 bars a security option from every authored body, and D-STORE-2 holds each plugin's own section in the local document under its own schema | a host reached through an IP-KVM is declared as a venue (`#VenueKvm`: an address and a secret); its TLS trust and its console-installer recipes are the plugin's own records in the local document, and the install itself is the plugin's own namespaced word (D-PLUG-7), never a verb (D-VERB-1) |
| a KubeVirt guest's live migration, and a DataVolume of its own, as operations | D-VERB-1 — a verb observes and never changes state, and the one step that changes state is a `run:` step; D-SCH-13 — `migrate` names the schema reshape; D-ROLE-1 — the method table is the whole plugin contract, and every kind takes its methods from it | a KubeVirt guest is a `vm` written inside a `kubernetes` body: a migration and a DataVolume are READ with the `kube` verb's `resource` operation, the guest's disk is that `vm`'s `from:`, and neither is an operation of its own |
| a named routine's execution model — a `dir`, a `vars` map's `${VAR}` substitution, a `depends_on` closure, its staleness model, its `silent`/`interactive` flags and its platform filters | D-FLOW-1, D-FLOW-5, D-FLOW-6 — a routine is a pipeline of one stage: a stage's steps run in the host venue, ordered by `after:`, and a pipeline's parameters are its needs and uses (the heading *Capabilities: provide, need and use*) | a routine is a pipeline: order with `after:`, pass values as `need:`/`use:`, and write each command as a `run:` step; nothing skips on staleness and no document filters itself by platform |
| a check verb that resolves what a check would assert and prints it without running | §22 — the checks group names the check verbs, and a check runs; a box's resolved configuration is read with `box inspect` (D-HW-2) | the checks a box declares are read from its resolved configuration; a check runs |
| a lane driven by an earlier step's list, batched with a pause, under configurable item and index variable names | D-FLOW-5 — with `lane:` a stage runs once for each item of the list a parameter holds, and `concurrency:` bounds how many lanes, deployments or candies run at once | a lane iterates a parameter's list, `concurrency:` is the pool, and the step reads its item as `LANE_ITEM`; there is no pause between batches, no index variable and no configurable name |
| a guest's boot medium when it is a claim the cluster already holds, and a `clone` of one | D-SRC-1 — a source has exactly one origin; the term *source* — a source is an external starting point, one origin plus its `os`; D-DRV-2 — a box runs unchanged under every driver of its kind | a guest's disk is that `vm`'s `from:` — a source charly fetches, or a capture; a claim is the cluster's own storage rather than an origin, so it is read with the `kube` verb's `resource` operation (D-VERB-4) instead |
| a workload's raw `affinity` object | D-HW-5 — a `pod` or `vm` body has one field for its driver, `config:`, and it holds only what the vehicle's own shape needs, so a scheduling payload is not its to carry; the workload's `#Placement` holds the raw payloads as S10's open struct | a workload names its own `placement` (D-DEP-1), and a finer scheduling payload is written with the cluster it constrains, in that cluster's `default: {placement: …}` (§14.5, §17.1) |

Each narrowing is a trade the document makes once and states once; a ledger row that records one says
`accept retirement` in its action and cites this section, so a reader can see the rule rather than a
lone `dulled`.

The same rule covers a **deliberate narrowing** that is not a retirement: an operation the design
routes elsewhere rather than drops. `D-VERB-6` is the largest — a plugin's internal operation is an
`api` method reached by a request to its key, never a verb, so the vendor-internal operation tables (`containerd`,
`libvirt`, `kubevirt`, ...) are not verbs the target owes. A row that records one of
those says so in its `dulling` cell and its `action` names `D-VERB-6`; this section does not list them
again, because the requirement itself is the home.

### A.10 `design/dulling-disposition.md` — the ledger's readable face

The capability ledger (A.8) is tab-separated fact, one row per capability; a reader who wants to know **what
happens to a capability** should not have to parse it. `design/dulling-disposition.md` is that
answer: one line per capability, naming its verdict, its action and, in plain words, what happens —
`kept whole`, `owes <the amendment>`, `retired (A.9)`, or `unsettled`.

It is **generated** by `scripts/design-disposition.sh` from the ledger and never edited by hand, so
the two cannot disagree by construction; `scripts/design-ledger.sh` regenerates it on every run and
fails when the committed copy differs. The table is therefore evidence, not a claim: a stale row is
a red gate, exactly as a stale citation is.

### A.11 `scripts/design-dpat.sh` — the schema-pattern gate

```bash
bash scripts/design-dpat.sh              # the control design-check.sh runs
bash scripts/design-dpat.sh --self-test  # mutate every rule and prove the check fails
bash scripts/design-dpat.sh --emit-census # print the census the current pins produce
```

The control judges the half of
each requirement that the pinned CUE text decides: D-PAT-1's never-table (no `close(` call, no field
written `f?: _|_`, no open struct except the `#Opaque` definition, every use of `#Opaque` marked
`// S10` unless it is a placeholder, the whole value of a definition in `spec/schema/placeholder.cue`
(D-SCH-12), and no union written out alternative by alternative: a `|` disjunction outside an
`or(...)` derivation is a violation, except a default with its one alternative (S3) and the named scalar
with one reserved word S2 permits); and D-SCH-1's one-home half (a top-level definition name is declared in exactly one pinned
module, so no module restates a definition another already owns — D-SCH-1, D-SCH-2). The control reads this
tree's own pin set from its index, so the schema it judges is the schema that ships, and it reads
each pinned module from that module's repository at the pinned commit — never from a checkout, which
can be stale, dirty or absent (a session worktree materializes no gitlink). A repository or a pinned
commit it cannot read is a failure that names the path and the remedy, never a smaller scan that
still reports success. `DESIGN.cue`, which `spec` restates by name and which is therefore no second home of a definition, and
every `.cue` file of every pinned `plugin-*` module and of `spec` are in scope
except a `vendor/` tree, which mirrors another system's published schema (the egress vendoring
pipeline) rather than a shape charly owns; the run reports how many files that boundary left out,
so the boundary is visible instead of silent.

**What the gate decides, and what it does not.** D-PAT-2 demands more than the one home of D-SCH-1: it
must be the plugin that OWNS the word, and core must compose the document schema from the registry
(§10.3). Neither is decidable from the pinned CUE text — the word-to-owner mapping is built by the
loader from each plugin's `describe`, which is Go, and the composed instance exists only at runtime.
D-PAT-3 demands that a choice be a key the author writes and that a collection
with identities be a map (S5); a gate reading text sees the form of a derivation but not which
table it ranges over, nor whether the items of a list carry identity. So those halves are **not
gated**, and this section says so rather than letting the gate's name imply them — a control that
silently checks part of a rule while its name claims the whole is worse than an honest "ungated",
because it looks like coverage. They become decidable when the composed registry is readable by a
control: the loader emitting its registry, or the composed schema, as an artifact a control can
compare against the pinned modules, or each module declaring its own words in CUE. Until then the
census records the form, and opencharly/opencharly#945 carries the rest.

**The stream's grammar.** Every file body the control reads ends with a newline, so the marker that
opens a file always starts a line. A blob with no final newline would otherwise glue the next file's
marker onto its own last line: the scanner would not see that marker, and every line of the next
file would be judged under the previous file's name — a smaller scan quietly reporting success over
a file it never attributed. The self-test plants exactly that, and the run that follows a
no-trailing-newline blob in the pins is attributed to itself. The property is also checked rather
than assumed: every run, and `--emit-census` too, reconciles the file count the readers report with
the number of markers the scanner can see, and a marker that does not start a line fails the run.

**The census.** The tree carries violations of both requirements today — rewriting them is the
§10.1 work opencharly/opencharly#945 tracks — and a gate that is red on landing enforces nothing.
`design/dpat-baseline.tsv` therefore records them as a census: one row per file, rule and construct,
with the number of times that construct occurs. The control tolerates exactly what the census
records, reports each tolerated violation as known and names the issue that retires the census, and
fails on anything else:

- a construct occurring **more** often than its row records is a new violation, reported with its
  file and line;
- a construct occurring **less** often means the census overstates the debt, so its row is lowered in
  the change that fixes it. Delete the last row and the control is a plain check with nothing to
  tolerate, which is what makes "the census must reach zero" a mechanic instead of an intention.

A row does not record a line. The construct is a row's key — its line's code, with comments and
strings removed and whitespace collapsed — so an edit that shifts a known violation cannot turn the
gate red, and a new violation landing on a tolerated line cannot be blessed. `--emit-census` prints
the file from the current pins, and its diff is reviewed like any other, because every row it drops
is a violation somebody fixed.

**New known debt enters through the admission ledger, with its reason.** The census above is
FROZEN: it may only shrink, so a shape that a later pin brings in cannot be blessed by editing a
count. `design/dpat-admission.tsv` is the second half: one row per file, rule and symbol with the
same count, plus the WHY it cannot be retired yet and the ISSUE that retires it. The control merges
the two files into one census and fails on a row with no why or no issue, on a key present in both
(one row, one home), and on an admission the tree no longer carries. This is how a pin advance that
surfaces an upstream shape enters the record instead of being silently blessed or blocking the pin:
`spec`#402's `os:`/`source:` definitions, mirrored by plugin-distro's parity-guarded schema, are
unretirable until the composition this section describes exists; and the value union in `#Package`
is one of the four shapes CUE cannot derive (`opencharly/spec#385`). Every admitted row is reported
as known, and the run's summary names the issues, so the debt and its owner stay on the record.

**A duplicate row is retired by the composition, not by an edit here.** The one-home half is gated,
but its rows retire in the repository that owns each declaration, and only once the schemas compose
by import. Every pinned module's schema is compiled with nothing else in scope — the SDK compiles
the schema a plugin serves on its own, and the generator reads that same unit — and `spec` is the
only CUE module among the pins, so a consumer cannot cite the definition its owner declares: it can
only restate it. Those rows therefore retire with the composition §10.3 describes (D-SCH-2,
D-SCH-8), and the census keeps them until then rather than dropping a row over a tree that still
carries the construct. A persisted record is the same story one step worse: `spec` types the record
the ledger writes, and the egress schemas restate it in a shape of their own, so the fix there is a
unification and a decision about which side is right — never a deletion. `opencharly/spec#294`
carries the first units of that cutover, and `opencharly/opencharly#950` carries the rest.

### A.13 `scripts/design-cite.sh` — the citation control

```bash
bash scripts/design-cite.sh                # the control design-check.sh runs
bash scripts/design-cite.sh --self-test    # mutate every arm and prove the check fails
bash scripts/design-cite.sh --emit-baseline # print design/cite-baseline.tsv from the current pins
```

The ledgers of A.7 and A.8 cite the pinned source they reason about — `design/dulling.tsv` says *what shows today*
by pointing at a file of a pinned module. Those are claims about somebody else's commit, and this control
is what resolves them. The ledger check (A.8) refuses a `DESIGN.md` or `DESIGN.cue` line citation
because a line drifts on every edit of `DESIGN.md`; a citation into a pinned submodule drifts on
a schedule this repository does not control, so every one of them is opened at the pin. Without
that, a pin advance that moves a construct out from under a row leaves
`bash scripts/design-check.sh` green.

**The citation forms, each judged on what its own text decides (the list below, not a count).** A
citation names a path of a pinned module (`<module>/<path in that module>`), and its subject is one
of:

- **a path reference**, `<path>` alone — "this is the artifact that shows today". Judged: the path
  exists in the module's tree AT THE PINNED COMMIT, as a file or a directory. A path the pin does
  not carry is a failure, never a skip.
- **a name citation**, `<path>:<definition name>` — "this file declares this construct". Judged: the
  pinned file declares that name at the pin. A pin advance cannot falsify this form, because a
  name is not a position, and it is why A.8 offers it beside the line form, and why `DESIGN.md`
  is never cited by line.
- **a line citation**, `<path>:<a>` or `<path>:<a>-<b>` — "these lines are the artifact". Judged on
  three decidable facts: the range is inside the file at the pin (`1 <= a <= b <= <lines>`, and
  non-empty); the construct the range MOSTLY showed when the row was affirmed is still the one it
  mostly shows; and the BYTES at those lines are still the bytes the row was affirmed against.

**What the control decides, and what it does not.** It does not decide whether a cited range
contains what the row's PROSE means. The ledger states a line range's subject in prose only — a row
names a definition of `DESIGN.cue`, never a construct of a pinned module — so "the range contains
what the row claims" is not decidable from the ledger's own data, and a control that asserted it
would be asserting something it cannot know. That judgement is stated here rather than faked. What
the control does instead is make the judgement LOUD: `design/cite-baseline.tsv` records, for every
line citation, the construct that enclosed its range and a digest of its bytes at the pin, and a pin
advance that moves either one fails the run, naming the row, the pin, the construct it now shows and
the construct it was affirmed against. A row that wants its subject CHECKED, rather than merely
guarded, cites the construct by name.

**Reading the pin, never a checkout.** The pin set comes from the tree's INDEX (`git ls-files
--stage`), and each module is read from its own object store at the pinned commit — the store
`scripts/design-module-store.sh` resolves, so this control does not carry a second copy of where a
linked worktree keeps its submodule repositories. A checkout beside the store is never consulted: it
can be stale, dirty or absent, and a gate that judges one judges the wrong tree.
A pin whose store or commit cannot be read is a failure that names the module and the remedy, never
a smaller scan that still reports success.

**A citation of a repository this tree does not pin is UNCHECKED, and says so.** A row may cite
`opencharly/<repo>@<commit>` beside a repository-relative path for a repository no gitlink carries.
A commit id is immutable, so such a citation cannot drift, and this tree does not hold the
repository to read it from; the run reports it as a note and never as a finding. A PINNED repository
cited that way IS a finding: the row must name the pin, because a commit named in prose can be any
commit. A citation into this repository's own files is checked for existence and range only — it
cannot drift under a third party's commit, because whoever moves those lines is editing this ledger
too.

**Reading a language, not counting characters.** The construct a range sits in is computed by blanking
comments and string literals before a bracket is counted, with the state of the constructs that span
lines carried from one line to the next — a CUE `"""` string, a Go `/* … */` comment, a Go raw
string, a rune literal. A brace inside any of them is text, not structure: counted as structure it runs
a declaration past its own closing brace, the walk then skips every declaration after it, and the
anchor is reported for a construct that was never computed. The self-test asserts the walk itself in
BOTH languages, over fixtures whose definitions carry a brace in each of those texts, and a walk
regressed to the naive form turns those cases red.

**The baseline is not an exemption.** `design/cite-baseline.tsv` records one row per line citation —
capability, path, lines, anchor, digest — and the check fails in BOTH directions: a line citation
absent from the file is a claim nobody affirmed, and a row whose citation the ledger no longer
carries overstates the record, so it is lowered in the change that re-anchored the row. The file can
therefore only shrink toward the rows that cite a name, and it can never bless a citation it does
not already record. `--emit-baseline` prints it from the current pins — the file's whole header
included, so `bash scripts/design-cite.sh --emit-baseline > design/cite-baseline.tsv` REPRODUCES the
committed artifact, and the check holds the committed header to the one the control emits. Its diff is
reviewed like any other, because every row it changes is a citation whose bytes moved and that nobody
re-read.

**What it reports and what it cannot decide.** A citation of an artifact the pin does not carry — a
wrong path, or a file renamed upstream — is a failure. A citation of a repository this tree does not
pin is reported as unchecked. An unnamed line range that still exists at the pin, but no longer
holds the construct the row meant, is the one failure the text cannot decide: it is found by
reading the pin, and its remedy is the name form. The self-test plants a real module store — a bare repository under
`<fixture>/.git/modules/<path>`, with the pins written into the fixture's own index — and a STALE
CHECKOUT beside it with different content. It proves, case by case: a range past the end of the
pinned file, a range whose start follows its end, a path the pin does not have, a citation that
identifies no file, a line citation of a directory, a pin advance that moves the construct under a
range, a pin advance that moves only the bytes, a definition name the pin does not declare, a line
citation missing from the census, a census row the ledger no longer cites, a pin the store cannot
read and a citation past the end of a file of this repository all fail; a correct fixture, a citation
inside a file of this repository, and the same citations one construct later pass, with the stale
checkout changing nothing either way; and the construct walk itself is asserted, because a string
literal carrying an unbalanced brace must not swallow the definition after it — a definition walk
that mis-spans reports the wrong anchor for every later line, and a walker whose quoting is wrong
therefore reads as a pass.

### A.14 `scripts/design-contract.sh` — the DESIGN.cue ↔ contract control

```bash
bash scripts/design-contract.sh                # the control design-check.sh runs
bash scripts/design-contract.sh --self-test    # mutate the table and the baseline, prove each arm fails
bash scripts/design-contract.sh --emit-baseline # print design/method-shape-baseline.tsv for the current pin
```

`DESIGN.cue` states the method table as CUE definitions (`_method`, `_role`, §4). The contract
states the same two tables and implements the shapes in its schema package (`schema/*.cue` and
`protocol/schema/*.cue` of `spec`). The control
judges the pinned `spec` commit (the index gitlink, from the module store like A.11/A.13): the
method words, role and stream flag of every row, each row's input and output name and the role
word set are equal in `DESIGN.cue` and the contract, except where DESIGN
leads (C3): a role `DESIGN.cue` states and the contract does not serve yet passes with a
`role:<word>` row in `design/method-shape-baseline.tsv`, and a method row the contract lacks, states
otherwise or still has after `DESIGN.cue` dropped it passes with a `method:<word>` row, each naming
its tracker issue. Every other difference fails. Every `#Name` a row names as its input or output is
declared by the pinned schema, or the baseline carries it with its tracker issue. A new undeclared
name fails, and a baseline row for an entry on which the two agree fails, so a row leaves as its
spec issue lands. `--emit-baseline` prints the file as it should stand: a row that is there keeps
its issue, and a new one has `TRACKER`. Print it to another file and move that into place, because
the script reads the issues from the baseline. In each new row, replace `TRACKER` with the `spec`
issue that brings the contract to the row; the control refuses the file until then.
`--self-test` mutates the shipped table and the baseline and proves each arm fails.

### A.15 `scripts/design-schema-check.py` — the DESIGN.cue ↔ pinned spec schema control

```bash
python3 scripts/design-schema-check.py "$PWD"                 # the leg design-consistency.sh runs (A.4)
python3 scripts/design-schema-check.py --self-test "$PWD"     # mutate DESIGN.cue, the schema and the baseline; prove each arm fails
python3 scripts/design-schema-check.py --emit-baseline "$PWD" # print design/schema-baseline.tsv for the current pin
```

`DESIGN.cue` marks the definitions the contract module implements `@owner(spec)`; `spec/schema/*.cue`
declares them under the same name. The control resolves the pinned `spec` commit from the index
(`git ls-files --stage -- spec`) and its object store through `scripts/design-module-store.sh`,
reads `spec/schema/*.cue` at that commit, and parses the top-level field names and requiredness of
every definition on both sides. DESIGN leads the contract, so a definition changes there first: one
that spec does not declare, or declares with other field names or requiredness, passes only with a
row in `design/schema-baseline.tsv` that names the issue bringing spec to it. A row whose definition
spec declares as `DESIGN.cue` does, or which `DESIGN.cue` does not mark `@owner(spec)`, fails, so a
row leaves as that issue lands. A missing store, pinned commit or schema file is a
failure naming the remedy, never a smaller scan. `--self-test` mutates copies of `DESIGN.cue`, the
schema and the baseline: each finding must fail for its reason, and a leading definition with its row
must pass. The core-owned shapes `spec/schema` flattens into `#Deploy`/`#Candy` (`#MachineFields` and
the `#Action*` IR) need an explicit pair map and are tracked by opencharly/opencharly#2068.
