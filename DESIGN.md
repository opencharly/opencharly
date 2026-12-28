# DESIGN.md — OpenCharly architecture

> **Status: normative, and ahead.** This document and its schema `DESIGN.cue` define how charly, its
> contract module `spec`, its author library `sdk`, every plugin and every candy repository work.
> They lead, and code, configuration and documentation catch up with them (D-LAW-11). Read these laws first:
> D-LAW-2 (what is dead), D-LAW-11 (what binds), D-LAW-12 (how a rule is cited) and D-LAW-13 (when
> the design changes).

## 1. Purpose and laws

charly is a **plugin host**. Core reads a project, links and validates it, routes calls, binds
capabilities and stores results, and nothing else. Every word an author writes beyond the
directives — every kind of node, every verb a step performs, every capability type, every driver,
every command — is served by a **plugin** over one protocol. What charly can do is
the sum of its built-in plugins and of those a document declares, and a new capability is a new row of an existing
mechanism, served by a plugin, never a change to core.

The first-party plugins are one instance of that architecture: they compose **candies** into
**boxes**, build boxes into **artifacts**, bring them to life as **deployments** (pods, VMs,
Kubernetes clusters, configured hosts and agent workloads), and prove each result with the **checks** its
candies carry. Every example in this document uses a first-party word; none of them is a rule
about that word.

This document specifies the **wireframe and the schema**: what an author, a plugin writer and a
keeper can observe — the documents, the plugin protocol, the model, the names and the guarantees
the running system gives. It never specifies how a module achieves any of it: the structure of the
code, code rules, tools, scripts, gates and CI are the rulebook's and the skills' (D-LAW-9). Its words are the registry of §2, which
is stricter than the product README, the description of the shipped tool: where the README uses
another word for one of these terms, that word usually stands under "Not" in §2, beside the term
that replaces it. The name charly also stands for more than this software; what else it names is
[`GUIDANCE.md`](GUIDANCE.md)'s, and none of that is specified here. Where a requirement turns on
who answers for something, the word is **keeper**: a role,
held by whoever is responsible for a project, a host or a deployment. They
set it up, they decide what may be done to it, and the loss is theirs if it breaks. Each use says
what is kept: the design, a project, a host, a cluster.

The document follows the architecture. **Part I** is the plugin architecture: what core is, what a
plugin is, how the two talk, how plugins reach each other, how a plugin is built and declared, and
how capabilities wire plugins and nodes together. **Part II** is the schema foundation every
plugin's words are written in. **Part III** is what authors write with the first-party words, and
**Part IV** is the runtime, the command line and the repositories. What checks this document
against its schema is described in [`design/checks.md`](design/checks.md).

| ID | Law | Owner |
|---|---|---|
| D-LAW-1 | **One concept, one name, one form.** No synonyms, aliases, re-exports, fallback branches, dual code paths, or a second authored way to write one statement. | org |
| D-LAW-2 | **Nothing dead.** Dead is code or documentation of a first-party word (one written without a namespace, D-PLUG-7), or of a field, a method or an operation of one, that this design does not name, and it is deleted; one that a change takes out of the design is dead with that change. A namespaced word, a shape this design states only as `#Opaque`, which the module of its plugin defines (S10), such as the arguments of a command or the messages of an api, and the way a module is built (D-LAW-9) are not this design's to name, so none of them is dead for being absent from it. What the design does name is never dead: where no code serves it or no document writes it yet, the code or the document is still to be written, and use is never the test of whether it belongs here. | org |
| D-LAW-3 | **Core is a plugin host.** It reads, links, validates, routes, solves and stores. Every concrete kind, verb, capability type, driver and behaviour lives in a plugin (§3.1). | org |
| D-LAW-4 | **Schema first.** Every shape has one CUE definition written with the patterns of §10.1; parsing and validation derive from it. | org |
| D-LAW-5 | **Fail loud at the source.** No hidden default in code, no degrade path, no self-healing, no blind retry or sleep. A default exists only where the schema declares it. A wait is a declared readiness condition with a deadline. | org |
| D-LAW-6 | **Authored files are input; state is output.** charly writes authored files only through the commands whose purpose is editing them (D-CLI-2). Derived state lives in the state root (§20). | org |
| D-LAW-7 | **Content addressing.** Cache keys and artifact names are digests of all inputs, never paths, clocks or mutable names. | org |

The laws fix a **shape**. The principles below decide a **proposal** — they are how a change to this
document is judged, and a change that needs an exception to one of them is redesigned rather than amended.

| # | Principle | Rules out |
|---|---|---|
| P1 | **Mechanism, not instance** | a rule for one deployment kind where one rule serves all: the Server-Side-Apply field manager is an *instance* of `D-NEST-4`, and a version floor an instance of the grants mechanism (§9) |
| P2 | **One term, many instances** | a term split: `namespace` and `tenancy` would be two names for one mechanism — a named scope (§2) |
| P3 | **Derived, never authored** | a redundant field or term: a venue already carries its scope, and a revision is a digest, not a node (§14) |
| P4 | **No foreign concept** | a foreign system's own vocabulary: no `kubectl` subcommand, no `helm` flag, no foreign system's kind set copied as charly kinds |

### 1.1 The model: mechanisms

charly is built from the mechanisms below. Every capability it has is an **instance** of exactly one of them — a row
of that mechanism's table in `DESIGN.cue` — and every later section of this document belongs to one
of them. An engine, a hypervisor, a cluster tool, a recorder or an application is a row of an existing
mechanism, served by the plugin of its word; it is never a kind, a verb, a command group or a mechanism
of its own. This is P1 and P2 applied to the whole
system, and it is what keeps the target small while losing no capability.

| # | Mechanism | The one concept | Its table | Sections |
|---|---|---|---|---|
| M1 | Content → IR | a candy's content compiles to the IR's actions; managers, builders, operating systems and inits are data nodes | `#Content`, `#ActionAlt` | §14.4, §16 |
| M2 | Artifact | `build(start, IR, form)` produces an image or a disk, by one builder | `#ArtifactRef`, the `build` method | §14.2, §14.3 |
| M3 | Deployment = kind × driver | every deployment kind is a row of the deployment-kind table and has the subsystem of its word; what drives a kind — and every other pluggable subsystem (an engine, a hypervisor, a cluster tool, an agent runtime, a secret backend, or a kind that is its own driver) — is a row of the driver table, served by the plugin of its word and chosen by the local document: the kind's plugin owns the node, the driver's plugin drives it; a deployment is created where it is written or connected through a venue | `_deploymentKind`, `_driver` | §17.1, §17.6 |
| M4 | Need → grant | one table of capability types, each row stating what a need and a provide of it carry and whether it is a leasable host resource; capacity (cpu, memory, storage) is a need like any other; a deployment gets nothing it does not need, and its driver decides how a need is granted; core leases the resource at the stricter of the need's request and the mode the driver's row imposes (D-HW-8) | `_capability` | §8, §9 |
| M5 | Lifecycle and state | realize, one `transition` to a target state (running, stopped, absent), capture with a scope, restore — the methods the deployment's driver serves; leases on every held resource | `_method`, `#GrantItem` | §14.3, §17.3, §9.2 |
| M6 | Venue | one table of venues; `connect:` writes one, the deployment's driver's `venue` method returns it resolved, and every interaction is one access it serves | `#VenueAlt`, `_access` | §17.7 |
| M7 | Observation | a step observes one fact or speaks one protocol, and matchers judge the result; a screen is one `display` protocol whatever transports it | `#FactVerbAlt`, `#ProtocolVerbAlt` | §23 |
| M8 | Store | one content-addressed store; every fetched or built thing is an entry, every consumer reads a view; a plugin reaches it, its own state and its secrets through one `get` and one `put`, and lists and deletes the entries of a store whose row says so (D-PROTO-20); core answers a secret from the selected secret driver, or from the host file a `use:` entry names with `src` (D-SEC-1) | `_method` | §20 |

Above the mechanisms, and adding none, sit **workflows** (`pipeline`, §15.1), which sequence
steps — a gate over deployments and an agent loop over a run among them — and **authoring** (projects,
imports, plugins, skills), which supplies the rows.

Every shape is written once and generically. A collection of what a node **defines** is a map from
a name to an entry (S5), even when the entry is empty, so it can gain an attribute without a second
form; a collection of what it **refers to** is a list. An attribute that applies to more than one
instance — `exclusive`, a phase, a capture scope — belongs to the generic shape, never to one type.
A capability's strength is not an attribute at all: it is the key the capability is written under,
`need:` or `use:` (D-CAP-1).

Every vocabulary is a table keyed by word, and its word list is derived from it; every table, union
and derived shape has one spelling.

| ID | Law | Owner |
|---|---|---|
| D-LAW-8 | **Mechanism, not instance.** A capability is a row of one of the mechanisms of §1.1. A new engine, hypervisor, cluster tool, recorder or application adds a row (a driver, a need, a grant, a verb input, a data node), served by the plugin of its word where the row is a word (D-LAW-10), never a kind, verb, command group, role or mechanism of its own; a capability that fits no row amends a mechanism, here, first. | org |
| D-LAW-9 | **Wireframe and schema, never implementation.** This document and `DESIGN.cue` state what can be observed from outside a module. A statement about how a module is built — its packages, types, libraries, code rules, generators, scripts, gates or tests — is not part of the design. | org |
| D-LAW-10 | **One word, one plugin.** Every word — a kind, a verb, a command, a capability type, a driver — is served by the plugin of that name, in the repository `plugin-<word>`, or for a plugin outside the first-party set `plugin-<namespace>` (D-PLUG-1, §3.1); core's own words (D-CORE-2) are no plugin's. A role word is core's as the role of a key, and a key word that spells one (the driver `kind`, `driver:kind`, D-ROLE-6) is the word of the plugin that serves it. An api is not a word: it is what a plugin offers other plugins (§5). | org |
| D-LAW-11 | **What binds.** A requirement (`D-<AREA>-<n>`), in every sentence, and a row of the mechanisms, the principles and the schema patterns (`M`, `P`, `S`) state behaviour; a definition of `DESIGN.cue` states shape. Everything else — prose, other tables, examples — explains, and what is only explained is owed a requirement when an implementation depends on it, never guessed. One exception stands until it is emptied: a sentence outside every requirement that says what must, may or must never hold, and that no requirement says yet, binds until a requirement does; each is owed its requirement, and no change adds one. Where code, configuration or documentation differs from what binds, it is the one that changes. | org |
| D-LAW-12 | **One rule, one home, one ID.** A rule is stated once, and every other place cites it by ID: a requirement's, a mechanism's, a principle's or a pattern's, or the name of a term, a definition or an example. No place repeats a rule's words or cites it by a section number or a position; a quotation beside the rule's ID is a citation, not a repetition, and a rule still waiting for its requirement (D-LAW-11) is cited by the name of its heading. An ID is never renumbered, and a removed one is never used again. The repetitions and section numbers left in this document, in `DESIGN.cue` and in `design/` are owed this change, and no change adds one. | org |
| D-LAW-13 | **Changing the design is the last option.** What is needed is built with the design as it stands. What the design demands changes only when a review of all of it, and a spike of each way to meet the need with what it already has, show that no way works without violating it. The change is then the best lasting one: the simplest that serves every such need, never the one case, in the form D-LAW-8 gives. It lands first and alone, with a keeper sign-off. Two statements of the design that disagree are no shorter way: nobody picks one in code, and the same review finds the reading the rest of the design supports, which stands, so that only the statement against it is corrected; where it finds none, the keeper of the design decides. A change that says nothing this document does not say already — a rule or an explanation given its requirement (D-LAW-11), a rule its one home, a citation its ID (D-LAW-12) — needs the sign-off and no such proof. | org |

## 2. Vocabulary — the closed term registry

These are the only terms for these concepts in code, schema, CLI, labels and documentation.
The "Not" column lists words banned outright: none appears in this document outside this
table, nor in any schema, code or CLI word, in the singular or the plural. A registered term has one meaning; a second meaning gets its own term.

| Term | Meaning | Not |
|---|---|---|
| **document** | one `charly.yml` file | — |
| **project** | a root `charly.yml` with `repo:` and the documents its `discover:` reaches (D-LOAD-7) | workspace |
| **directive** | a reserved top-level key of the root document (`_directive`) | — |
| **node** | a named entry in a document, or a named mapping inside a body | entity |
| **identity** | a node's dotted path: `<name>[.<inner>…]` in its project; prefixed with `<namespace>.` for each import it is reached through | — |
| **kind** | a registered word that, as a key of a node, selects the node's schema and owning plugin | class |
| **candy** | a node with no kind key: a unit of content | layer, metalayer |
| **box** | a candy with `from:`: a stack of candies on a starting point | image-candy, template |
| **stack** | the ordered content of a box: its `from:` chain, then `require:`d candies, inner candies and own fields (D-CANDY-2) | — |
| **source** | a `source:` node: an external starting point with an origin and an `os` | base image |
| **origin** | how a source starts: `oci`, `disk`, `iso` or `bootstrap` | — |
| **os** | an `os:` node: an operating system's family, version, package manager, inits and boot content | distro |
| **artifact** | the built form of a box: an **image** (OCI) or a **disk** | — |
| **form** | which artifact a deployment needs: image for `pod` and Kubernetes workloads; for `vm`, the form its hypervisor boots — a disk or an image (§14.2) | — |
| **volume** | a `volume` node: a named store of bytes with its own lifecycle, which deployments mount (§17.8) | — |
| **mount** | a deployment's use of a volume at a guest path; a candy declares a **mount point** (§17.8) | — |
| **instance** | a deployment `from:` another deployment (D-DEP-9) | — |
| **check instance** | the ephemeral deployment `check-<entry>` that `charly check run` generates from one entry of a candy's `on:`, realizes, checks and removes (§16.7) | bed, roster |
| **local document** | the machine's own `charly.yml`, the one place its host fields and host-bound values are written (§20) | — |
| **default** | what applies where nothing more specific names a value: a `default` field or map entry (§14.5) | — |
| **capture** | a box whose `from:` names a deployment: that deployment's checked state | snapshot, golden image |
| **deployment** | a node of a deployment kind: `pod`, `vm`, `kubernetes`, `local`, `agent`, `volume` | fleet, member |
| **host** | a machine charly applies to or runs on, reached by a `connect:` (the shell of the one charly runs on, ssh, or an IP-KVM) | — |
| **guest** | the system inside a `pod` (container) or `vm` | — |
| **venue** | where a deployment is reached: a container, ssh, the host shell, an IP-KVM, or the cluster API; every interaction is one **access** it serves (§17.7) | substrate |
| **access** | one kind of interaction a venue serves: `exec`, `copy`, `log`, `console`, `display`, `forward` (§17.7) | — |
| **driver** | a row of the driver table: the engine, hypervisor, cluster tool, agent runtime or secret backend that drives one pluggable subsystem, or a deployment kind that is its own driver (`local`, `volume`), served by the plugin of its word and chosen by the local document (§17.6) | — |
| **isolation** | the boundary a deployment runs behind, beyond the kind's own: `microvm`, a guest kernel of its own (§9.1) | — |
| **outbound** | what a deployment reaches beyond loopback and the networks bound to it: `internet`, every address its host reaches (§9.1, D-HW-15) | — |
| **restore** | returning a deployment to a capture it took (§17.3) | revert, rollback |
| **workload** | a `pod`, `vm` or `agent` inside a `kubernetes` node | — |
| **inner node** | a node written inside another node's body | child |
| **alongside node** | a node written beside a `pod` or `vm` kind key | peer |
| **step** | one entry of a `step:` list: one intent, what that intent carries (D-VERB-5), modifiers | plan, feature |
| **intent** | a step's kind of work: `run`, `check`, `harness_run`, `harness_check` | — |
| **pipeline** | a `pipeline` node: the one workflow kind, a named set of stages run in the host venue (§15.1) | task |
| **stage** | one entry of a pipeline: steps, another pipeline, deployments to check, candies to check, or a question to the project's keeper | — |
| **phase** | what a check observes: `artifact` (the built artifact, in an instance of its image), `ready` (a realized deployment, as the readiness condition its realization waits on, D-LAW-5) or `deployment` (a realized deployment once it is ready) (§16.5) | — |
| **verb** | the observation a check makes: a **fact verb** (`command`, `file`, …) or a **protocol verb** (`http`, `display`, …) (D-VERB-6) | probe |
| **operation** | one of a multi-operation verb's choices (`kube: {node: …}`) | — |
| **modifier** | a step field shared by every verb (`id`, `timeout`, `retry`, …) | — |
| **matcher** | a comparison applied to a result (`{contains: …}`) | — |
| **IR** | the ordered install actions a stack compiles to (§14.4) | emit plan |
| **action** | one IR entry | step kind |
| **capability** | a type and a name (`env: API_KEY`, `gpu: nvidia`, `api: image_load`), one row of the capability table (§8); a **host capability** is one of the types a host gives a deployment through its driver's grant (§9) | — |
| **provide** | a `provide:` entry: the node SETS the capability | — |
| **need** | a `need:` entry: the capability MUST be set (D-CAP-1); a need of a leasable type is also `exclusive` or not | `optional need`, `required need` |
| **use** | a `use:` entry: the capability CAN be set; when nothing sets it, the node has its `default:` or goes without | — |
| **binding** | one need or use, with the one provide the solver chose where a node provides it, plus what the type owner's `bind` returned for it; it is state, never authored (D-CAP-4) | — |
| **endpoint** | a provided port with its transport, and the protocol, path and host name it is reached by | — |
| **grant** | what a deployment's driver gives it to bind a need or use of a **host** capability (§9.1's matrix), or what an identity gives to bind an **authority** capability (§9.1's second instance). One verb for both, because authority **is** the grant of a need (D-AUDIT-2) | — |
| **lease** | a `shared` or `exclusive` hold on a host resource by a live deployment, kept as a durable record in the state root until it ends (D-HW-12); its mode is the stricter of the need's request and the grant's mechanism (D-HW-8) | reservation |
| **plugin** | a candy with `module:`: the code that serves words | provider, kit |
| **role** | one group of method-table rows, served by a plugin or, for `host`, by core; a row of `_role` (§4.2) | seam |
| **method** | one row of the method table: one RPC, served by a plugin's role or by core (§4.2) | — |
| **call** | one request: a call header plus one method's input, answered by one reply, sent by core to a plugin or by a plugin to core (§4.5) | invoke, op |
| **host service** | the methods of role `host`, which core serves to every plugin (§4.6) | host build seam |
| **registry** | the words of a load and the plugin that owns each | — |
| **tag table** | the definition that holds the alternatives of a key-tagged union, keyed by tag (S4) | — |
| **vocabulary table** | a table keyed by word whose rows carry each word's data; its word list is derived from it (S3) | — |
| **image registry** | an OCI distribution endpoint, with an optional namespace path under it, that images are pulled from and pushed to; the effective `image_registry` of a document's `default:` is where a box is published (D-CANDY-10) | — |
| **manifest** | a plugin candy's `provide:` of role words | — |
| **built-in plugin** | a plugin the release binary carries (D-PLUG-11) | `embedded plugin`, `compiled-in plugin`, `in-process plugin` |
| **on-demand plugin** | a plugin the release binary does not carry, which a document declares (D-PLUG-11) | — |
| **repository reference** | a repository at a tag or a rev, in one written form (D-REF-3): an `import:` or `plugin:` entry | — |
| **remote node name** | a node of another repository as the command line takes it, by its repository and its tag or rev (D-REF-7) | — |
| **rev** | a commit of a repository, by its forty hexadecimal digits: what a tag resolves to and what runs (D-REF-11) | — |
| **plugin closure** | the plugins that the declarations of a project, its imports and those plugins themselves bring in (D-PLUG-4) | — |
| **moniker** | the name a harness knows a skill or an agent definition by: the `name` field of the frontmatter of the file at its `location` | — |
| **bundle** | a marketplace family as a harness installs it: the first segment of `/<bundle>:<moniker>`, by which a harness reaches a skill | — |
| **location** | a skill's, an agent definition's or a hook's file: its repository-relative path | — |
| **caption** | the words a harness shows for a marketplace or one of its families | — |
| **imprint** | the name a marketplace's corpus is distributed under to the harnesses' installers | — |
| **namespace** | a named scope: the name an `import:` binds a repository reference to, a deployment's scope. It is the FIRST SEGMENT of every namespaced reference (D-REF-1) | `import alias`, `import namespace` (the bare word also names a command and an ssh configuration entry, and neither of those is a scope) |
| **parameter** | the capability type of a value a node takes from whoever references it (§8); a candy's parameter is a bounded choice (`one_of`), never a substitution | — |
| **transition** | moving a deployment to a target state — `running`, `stopped` or `absent` (§4.2) | — |
| **audit record** | an append-only record of a mutation or an authority decision and its outcome (D-AUDIT) | — (a log is a legitimate method word, so it is not banned; the record's own synonyms are not yet in use) |
| **release** | a repository's CalVer tag `vYYYY.DDD.HHMM` | — |
| **requirement** | a normative rule of this document, identified `D-<AREA>-<n>` | — |
| **digest** | a sha256 content address | — |

### 2.1 Naming rules

| ID | Requirement | Owner |
|---|---|---|
| D-NAME-1 | Every authored key is singular: kind words, verb words, operation names, directives, field names, capability types, namespaces, protocol words. A list-valued field is still singular (`package:`, `step:`). Keys ending in `s` that are singular nouns, names or predicates: `os`, `alias`, `kubernetes`, `dbus`, `dns`, `bus`, `status`, `exit_status`, `process`, `progress`, `run_as`, `address`, `access`, `contains`, `matches`, `equals`, `creates`, `mutates`, `unless`, `harness`, `focus`, `ingress`, `artifact_min_bytes`, `artifact_min_dimensions`, `caps`, `fps`, `settings`, `userns`. | org |
| D-NAME-2 | **Who chose a name decides its case.** A word charly or a plugin defines — a field, a kind, verb, intent, operation, capability-type, enum or driver word — is snake_case (`#Word`: `kernel_param`, `harness_check`, `on_failure`). A name the user chooses — a node, an import's namespace, an endpoint, a secret, a volume, a parameter — is kebab-case (`#Name`), and a top-level node's name never starts with `check-`, the prefix reserved for a check instance (D-CHK-2). Neither admits the other's separator, so a schema word never collides with a node name. A name that another system gave keeps that system's form. An account a step runs as, a file belongs to or an ssh venue is entered with is an `#Account`: no space and no colon, and neither a hyphen nor a `$` at its start, so it is never read as an option or taken for a `${NAME}`. A tool of an MCP server (`read_file`) and what D-VERB-11 lists is any text that is not empty. Environment variable names keep their own case. | org |
| D-NAME-3 | A name says what the thing is in the user's terms. A tool name or an external system's own identifier appears only as a row value — a driver's `tool`, a word's `native` (`vhost_net: {native: "/dev/vhost-net"}`) — never as a word, except a driver word, which names the engine, hypervisor, cluster tool, agent runtime or secret backend it drives (`podman`, `kind`, `gpg`, D-DRV-1), or the kind that is its own driver (`local`, `volume`). | org |
| D-NAME-4 | One term per concept everywhere: CLI, schema, labels, documentation (§2). A definition's name says its shape, by a closed set of suffixes: a value (`#Os`), a tag table (`#SourceAlt`), a fragment (`#StepFields`), a row schema (`#DriverRow`), a unique list (`#RefSet`), a verb input (`#FileCheck`), a protocol message (`#BuildInput`, `#BuildOutput`), and what core finds by a word and its role (D-SCH-10); a vocabulary table (`_phase`) and its derived words (`_phaseWord`); a derived definition internal to the schema (`_#Body`). | org |

---

# Part I — Plugins: the architecture

## 3. Core, sdk, spec and plugins

OpenCharly is made of the kinds of module below, and each has one job:

- **`spec`** is the contract: the CUE definitions of the document envelope, the protocol, the IR,
  persisted state and the label contract. It holds no mechanism.
- **`sdk`** is what a plugin is built with. It holds no domain.
- **core** (the `charly` module) is the plugin host: the loader, the registry, the solver, the
  stage sequencer, the transport and the host service. It holds no domain word.
- **plugins** hold every domain: each plugin owns one word end to end, in its own repository,
  `plugin-<word>`, with its own CUE module and its own release.

```
spec  ←  sdk  ←  charly (core)
              ←  plugins
```

A plugin reaches core through the host service (§4.6) and other plugins through core (§5).

| ID | Requirement | Owner |
|---|---|---|
| D-MOD-1 | The import graph is exactly the arrows above: a plugin never imports core and never imports another plugin, except the CUE definition of the messages of an api it calls (D-API-1), and core imports no plugin. A release puts core and the built-in plugins (D-PLUG-11) together into one binary, which changes nothing between them. | org |
| D-CORE-2 | Core contains no domain data and no plugin's word. Its own words are the directives, the intents, the phases, the modifiers and step-level matchers, and the role words. | core |
| D-CORE-4 | A built-in plugin is a plugin like any other, in its own repository and with its own release. The copy the binary carries is that plugin at the one rev it was built from. It runs in the core process, for a reference to that rev and for a word or an api that nothing declares (D-PLUG-8), and never in place of another rev, which runs as D-PLUG-4 says. The binary carries, for each built-in plugin, its candy, CUE module and repository document, and the rev and the CalVer tag it was built from as a resolution already recorded (D-STORE-5), so an entry at that rev or that tag runs without asking any host. The package ships the same candy, CUE module and repository document with a plugin beside the binary (D-CANDY-6); its resolution is recorded the same way, and it runs only for such an entry. The recorded plugin resolution (`#PluginResolution`) contains its repository, full rev and CalVer tag. A plugin's `module:` and the words it provides are read from its candy, in the binary or in the package, never repeated in the resolution. | core |
| D-CORE-5 | **What belongs to core.** A function is core's when no word names it and plugins of different words need it done once for all of them; everything else is a plugin's. So beyond its own words (D-CORE-2) core offers no kind, verb, command, capability type or driver. | core |
| D-PLUG-1 | A plugin serves exactly one word, end to end — schema, migration, validation, behaviour, steps and documentation — and its repository is `plugin-<word>`, with each `_` of the word written `-`. A command's subcommands belong to its plugin, and a word that names more than one role (`mcp` is a verb and a command; `local` is a kind and its own driver) is one plugin. A word of a plugin outside the first-party set is bound under that plugin's namespace (D-PLUG-7), and the repository is `plugin-<namespace>`. | org |
| D-PLUG-2 | A variation that is data is a node or a row of an existing word, never a new word and never a new plugin. A driver is not such a variation: it is a word of the driver table, served by the plugin of its word (D-LAW-10, D-DRV-1). | org |

### 3.1 Ownership

Every concept and every word has exactly one owner, and the owner of a word follows from its name:
the plugin of that word (D-PLUG-1). No table lists the words and their plugins; the manifests do
(§4.1), and core's registry is built from them.

What D-CORE-5 gives core is: loading (§11), the directives, intents, phases, modifiers and step-level matchers,
the role words, the node tree, linking and the defaults chain (D-DEF-3), the namespace table and
name resolution (D-LOAD-6), the registry, the capability solver, leases, the store and its
read-only image-registry view (D-STORE-10), the venue accesses (§17.7), the protocol
(§4.3–§4.6), the host service and deployment locks. Every command, `box`, `deploy`, `migrate`,
`registry`, `version`, `help` and `mcp` included, is a word, served by its plugin over the host
service.

## 4. Plugin contract and the core↔plugin protocol

Everything charly does beyond reading, linking, validating, routing, solving and storing is served
by a plugin (D-LAW-3). This section is the complete contract between core and a plugin: how a
plugin is declared, started and identified, which methods it serves, what every message looks
like, and what a plugin may ask of core. The messages are defined in `spec/protocol` (`DESIGN.cue`,
protocol part); this section names them and never restates their fields.

### 4.1 Declaration

A plugin is a candy with `module:` (the Go module serving it), at the root of its own repository —
exactly one per repository. Its `provide:` of role words is its **manifest**, the only declaration
of what it serves. Which plugin serves a word a
project writes is D-PLUG-8's to say.

<!-- example: plugin-candy owner=core -->
```yaml
plugin:
    candy:   '@github.com/opencharly/plugin-candy:v2026.276.1100'
    command: '@github.com/opencharly/plugin-command:v2026.276.1100'

plugin-check:
    description: The check command.
    module: github.com/opencharly/plugin-check
    provide:
        subcommand: {check: {}}
    need:
        host: {step: {}, realize: {}, transition: {}}
    step:
        - check: the check command answers
          command: charly check --help
```

The manifest says what the plugin **serves**. What it **reaches** — another plugin's api, a word it
relies on, what its command asks core for (D-ROLE-7) — is written beside it: under `need:` what it cannot work without, under `use:` what it
works with when it is there (§5, §8).

A plugin release publishes the plugin candy, its CUE module
(every schema it owns: kind bodies and state, verb inputs and observations, capability types, a
driver's `config` and a non-first-party driver's row, api messages, command arguments, migrations),
its repository document, and one binary per platform, as one image (D-PLUG-10). The CUE module is **data**:
core reads schemas, `@ref` attributes, command grammars and documentation from it without starting
the plugin (D-LOAD-2).

A plugin candy also declares the OS packages the plugin needs in order to run: `package:` with its
per-OS `os_override:` (D-CANDY-6, §16.1).

### 4.2 Roles and methods

Every method, the role that serves it, its input and output, and whether it streams are one typed row table, `_method` (S11).

<!-- schema: _roleWord col=1 -->
<!-- schema: _methodWord col=3 -->
| Role | Serves | Methods |
|---|---|---|
| `kind` | a kind word; `kind:candy` is reserved for the candy (the node with no kind key) | `validate`, `resolve`, `migrate`; the candy adds `build` (an artifact from a start artifact and an IR) |
| `driver` | a driver word: a row of the driver table (§17.6) | the methods its subsystem lists (`_subsystem`): `realize`, `transition` (to the state running, stopped or absent), `status`, `log`, `copy`, `console`, `venue`, `capture`, `restore`, `grant`, `admit`, `activate` for a deployment subsystem, and only `realize`, `transition` and `status` for the volume subsystem, which has no venue; `read` and `write` of one secret's value, `enumerate` for the names of the secrets the driver keeps for charly, and `erase` for one secret, for the secret subsystem |
| `verb` | a verb word | `check` |
| `subcommand` | a CLI word | `run` (a stream, with a terminal or without one, D-PROTO-26) |
| `type` | a capability type | `bind`, `unbind` |
| `api` | an api name | `call` (the api's messages are a tag table in the owning module, tagged by the api's own method keys) |
| `host` | core, under the one key `host:core` | `exec`, `forward`, `get`, `put`, `list`, `delete`, `project`, `report`, `commit`, `audit`, `closure`, `step`, `lease` (§4.6) |

Registry keys are `<role>:<word>`. A schema is never a method: it is read from the CUE module. The table
is the one interface: core calls a plugin, a plugin calls core and a plugin calls another plugin
with a `#Request` and a `#Reply` (a plugin starts a kind or driver method of a node with a `#CallerRequest`, D-ROLE-7), and a new method is one new row. A deployment's `driver`
methods go to the driver its subsystem selects until a driver has realized it, and every later one to
the driver that realized it until it is `absent` (D-DRV-1), and core answers a `get` of a secret by
calling the selected secret driver's `read`, or for a `use:` entry with `src` by reading that host file
(D-SEC-1), a `put`, a `list` and a `delete` of secrets by calling the selected secret driver's `write`, `enumerate` and `erase`, and a `get` of a deployment's `grant` as D-VAL-31 states.

| ID | Requirement | Owner |
|---|---|---|
| D-ROLE-1 | The role table, the method table and the caller-request table (`_callerRequest` in `DESIGN.cue`) are the whole plugin contract. An optional method is one the plugin leaves out of `describe` for a key; core never calls it, and an authored use that needs it is a validation error. There are no capability flags. | core |
| D-ROLE-2 | Every method has one input and one output definition in the method table, and every kind or driver method a plugin may start also has one request definition, its row of the caller-request table (`_callerRequest` in `DESIGN.cue`), the one a plugin sends to start it (D-ROLE-7); word payloads inside them are defined by the owning module. A request carries exactly one method key; there is no string operation selector and no multiplexed method. | core |
| D-ROLE-3 | A verb is something an author writes in a step. A plugin reaches core and every other plugin only by sending core a request for one key and one method of the method table: a `#CallerRequest` holding the request definition of a kind or driver method of a node (D-ROLE-7), or a `#Request` holding the input of any other method. Core answers a `host` row, runs a plugin's request for a kind or driver method of a node in the call's project through its stage sequencer (D-ROLE-7) and relays every other request D-ROLE-7 permits to the key's owner. | core |
| D-ROLE-4 | A registry key has exactly one owner within a resolution scope — the project's, an imported project's own (D-REF-6), one plugin's own (D-PLUG-8), or the local document's (D-PLUG-5); a duplicate is a load error naming both. | core |
| D-ROLE-5 | A verb performs exactly one observation per `check` call, including the comparisons inside its own input (applied with the sdk matchers). Core applies the step's modifiers (D-VERB-3) and its step-level `stdout`, `stderr` and `exit_status` matchers, once, for every verb. | core |
| D-ROLE-6 | A registry key is `<role>:<word>` whose role is a row of `_role`. The word of a plugin outside the first-party set has its namespace there (`verb:strata.status`, D-PLUG-7); `describe` answers with the word alone. | core |
| D-ROLE-7 | **What a plugin may ask core for.** Every row a plugin may call states its permission as `permit`: a method in `_method`, and `get`, `put`, `list` and `delete` in the row of the store they name (`_store`). A row without one core alone calls. `always` permits every call. `project_node` permits a request that names a node of the call. `own_deployment` permits one that names a deployment whose kind or driver the caller's plugin serves, and for `exec` and `forward` also any it is written in. `served_command` permits one from the `run` of a command whose plugin candy lists the row under `need:` or `use:` (`host: {step: {}}`). A row with several words takes any of them. Beyond that, a `check` runs `exec` and `forward` in the venue it observes and reads the secret of its `display` (D-VENUE-5), and whatever the row of `secret` permits, a `get` reads only the secrets bound to the deployment the call is for (D-CAP-4), those the caller's plugin made for its deployments, those its candy lists as a need or use (D-CAP-10), and the one of the `display` of a venue core passes the call. Under `own_deployment` a `put` or `delete` of a secret reaches only one the caller's plugin made or a name no secret has, and a `list` is `denied`. An `api` key is permitted when the caller's candy lists the api (D-CAP-5), and the call of an api has the permission of the call it serves. The **nodes of a call** are those of its project, then those of the local document, as it stands after the call's own `put`, and while a check runs its check instance (D-CHK-2); of two with one name the project's is meant. No request names any other node. A plugin starts a kind or driver method with a `#CallerRequest` under the key of the node's kind: it holds the node and only the caller's own arguments, and core's stage sequencer derives the rest of the method's input, keeps the stage order and the deployment lock (§14.3, D-DEP-4) and calls the owner (D-DRV-1). A request that is not of its shape is answered `invalid`, and one that is not permitted `denied`, before anything runs. A new row states its permission and changes nothing here. | core |
| D-ROLE-8 | A kind's `validate` receives a `#ValidateInput`: the node, with its body and the name of the node each of its references links to, and what the kind's rules over the whole load (the heading *Rules the schema cannot express*) need — the repository root of the document that defines the node, every other node of the load, an inner one too and whichever plugin serves its kind, and every stack of the load with the candies it composes. The input names a node by one name, its **name in the load**: its identity in its own project, prefixed with the namespace of each import on the way there from the root document, by the shortest way and the first by name of equally short ones. The node's own `identity`, the names its references link to, the keys of `node` and `stack`, and the candies of a stack are such names, so the node a reference links to is found in `node`. Another node comes with its identity in its own project, its kind, its body as `#NodeInput`'s `body` is (linked, with the defaults applied, D-DEF-3), the name in the load of the node each of its references links to, and the effective `image_registry` of its document where there is one (D-CANDY-10); it never comes with a directory, because a rule opens no file of another node (D-PROTO-13). So a rule compares names and never resolves a reference itself. It reads of another node's body only the fields it needs and ignores every other. It holds the value of each to the value's own definition in `spec`, a `from` to `#Ref`, and never to a definition of the other plugin (D-MOD-1, D-SCH-11); a value that does not fit is an error naming both nodes, never skipped. Validation runs before resolution (the heading *Stages*), so no node of the input comes with its resolved value (the heading *Resolution*), and the host row `project`, which returns one, is not a path to it there. Core derives the input from the load and passes it with every call. | core |

### 4.3 Process model and transport

| ID | Requirement | Owner |
|---|---|---|
| D-PROTO-1 | One transport: gRPC with one generated service, one RPC per row of the method table plus `describe` and `shutdown`. Core and every plugin serve it: a plugin answers the rows of the roles it provides, and core answers the `host` rows, runs a plugin's request to start a kind or driver method through its stage sequencer (D-ROLE-7) and relays every other request D-ROLE-7 permits to its key's owner (D-ROLE-3). Messages are the generated types of `spec/protocol`; word payloads travel as JSON. | core |
| D-PROTO-2 | An out-of-process plugin is started by core as `<binary> serve` with an **empty environment** plus only these variables: `CHARLY_PLUGIN_SOCKET` (the number of the plugin's own end of the pair on which it serves the method-table service) and `CHARLY_HOST_SOCKET` (the number of the plugin's own end of the pair on which it reaches the host service core serves for this plugin only). Each descriptor is one end of its own connected pair of sockets: core creates both pairs before it starts the plugin, keeps the other end of each (it calls the plugin on the first and serves the host service on the second), and the plugin inherits its end, so no endpoint has a name in the filesystem. Nothing else is inherited: not a descriptor beyond those two and the standard streams (their output is written by core to the invocation log, D-PROTO-10), not the working directory, not credentials, not the terminal. | core |
| D-PROTO-3 | A built-in plugin is called, validated and permitted exactly as a fetched one is, and has no way into core that a fetched one lacks. | core |
| D-PROTO-4 | A plugin process is started on the first call to one of its keys within an invocation, serves concurrent calls, and is stopped with `shutdown` when the invocation ends, by the sequence of a cancelled call (D-PROTO-8). It keeps no state of its own between calls: persistent records and content go through `put`. If it exits during a call, that call fails with `unavailable` naming the plugin; core does not restart it within the invocation. The copy of a built-in plugin has no process of its own and lives as long as core does (D-CORE-4). | core |

### 4.4 Handshake

1. Core starts the plugin and calls `describe`.
2. The reply (`#DescribeOutput`) names the module and the methods implemented per key.
3. Core verifies that the module equals the `module:` of the plugin candy at the rev it started, and
   that every listed key is in that candy's manifest (D-PROTO-5). A difference fails the load, naming
   the plugin and the differing field.

There is no version negotiation. Compatibility is the validation of every message (D-PROTO-6): a
plugin built against a different protocol shape fails at its first message, naming the field.
D-PLUG-9 says which plugin keeps working on its own pins and which fails when repinned.

| ID | Requirement | Owner |
|---|---|---|
| D-PROTO-5 | The methods `describe` lists for a key are methods of that key's role in the method table. The reply names the module and the methods per key, and nothing else. | core |

### 4.5 Calls

Every call is a `#Request`: a call header (call id, registry key, project digest, remaining
deadline, cancellation grace) and exactly one method key holding that method's input; a plugin's request to start a kind or
driver method of a node holds the method's request shape under that key instead and is a `#CallerRequest` (D-ROLE-7). Every
answer is a `#Reply`: the method's output under its method key, or an `#Error`.

| ID | Requirement | Owner |
|---|---|---|
| D-PROTO-6 | Both sides validate every message on receipt against its definition: the protocol part for the envelope, the owning module for word payloads. A message that does not validate is answered with `invalid`, naming the definition and field; it is never coerced. | core |
| D-PROTO-7 | Errors are `#Error` values with one code of `_errorCode`, a message, and the identity and `file:line` they concern. The gRPC status carries the same code. Core reports errors as received and never repeats a call that failed; `unavailable` and `deadline` fail the operation. Re-running a `check` under its `retry` modifier is observation, not a repeated call (D-VERB-3). | core |
| D-PROTO-8 | Every call carries a deadline: the step's `timeout` (declared default `60s`), or the one the command's definition declares (`#CommandDeadline`, D-CLI-8): required, above zero, without a default; a call made on its behalf never has more than what is left of it. On deadline or cancellation (Ctrl-C, except where it is a key (D-PROTO-26), a signal to charly, a closed window, a failed sibling other than a stage, lane, deployment or candy of a pipeline, D-FLOW-1), core cancels the call; the plugin stops its work, releases what it holds, and answers `cancelled` or `deadline`. Cancelling is one sequence: core asks the work to stop, waits the call's `grace` (declared default `10s`, the stop timeout podman gives a container), and then ends whatever is left; the call returns by its deadline plus its grace, and nothing the work leaves behind holds it past that. | core |
| D-PROTO-9 | Plugin methods are safe to call concurrently for different identities. Locking is core's alone (D-DEP-4). | core |
| D-PROTO-10 | A long-running method is one whose row carries `stream: true` (the table below). It streams `#Stream` messages on the call: output chunks, terminal resizes, and the exit status. Progress goes through `report` as `#Event`s. A plugin's stdout and stderr are not part of the protocol: core writes them to the invocation log. | core |
| D-PROTO-11 | Core calls the methods in the stage order of §11.1 and §14.3; a plugin never calls another plugin directly (D-ROLE-3). | core |

The streaming methods are the rows `stream: true` marks in `_method`:

<!-- schema: _streamMethodWord -->
| Method | Side | Streams |
|---|---|---|
| `realize` | plugin | the output of creating or connecting the deployment |
| `capture` | plugin | the output of taking the capture |
| `restore` | plugin | the output of restoring a capture |
| `log` | plugin | the deployment's log output |
| `copy` | plugin | the files, as one tar archive: to the plugin for `into`, from it for `from` |
| `console` | plugin | a bidirectional terminal on the deployment's console |
| `run` | plugin | the command's input, output and exit status, and the resizes of its terminal (D-PROTO-26) |
| `exec` | core | the command's input, output and exit status, and the resizes of its terminal (D-PROTO-26) |

### 4.6 The host service

Besides the engine its own driver drives and the project's files below a directory its request
gives it (D-PROTO-13), a plugin reaches only core: the rows of the host service below, which core
answers, and other plugins' keys, which core relays (§5). Who may ask for a row is D-ROLE-7's to say. The host
service is closed: adding a method amends this document.

<!-- schema: _hostMethodWord -->
| Method | Gives |
|---|---|
| `exec` | runs a command, following `via` into a nested venue: in the venue of the `check` it serves (D-VENUE-5) or, with an `identity`, in that deployment's; streams I/O and returns the exit status |
| `forward` | gives the address of a port of that venue (D-VENUE-5); the venue is chosen as for `exec` |
| `get` | one entry of a store by its key (`#StoreKey`), returned keyed by its store (`#StoreValue`); the store table below has the stores |
| `put` | writes a value named by its store (`#PutInput`), with the key the store table below gives (`{}` for `local_document`) or without one, and returns its digest, for `local_document` that of the content (D-PROTO-19) and for `artifact` its key (D-PROTO-22); a `secret` is one the caller generates for a deployment it owns (an ssh key for its venue) or the command `secret` stores (D-SEC-4), through the selected secret driver (D-SEC-1) |
| `list` | the names of the entries of a store (`#ListInput`, D-PROTO-20) |
| `delete` | removes one entry, named by its store and key as in a `get` (`#DeleteInput`, D-PROTO-20) |
| `project` | the resolved value of a node (§12.3) |
| `report` | events, progress, diagnostics |
| `commit` | commits a deployment's state atomically — the transaction a `put` cannot be |
| `audit` | appends one audit record (D-AUDIT) |
| `step` | runs authored steps against a node (`#StepInput`): core resolves the node's venue output and each check's `#CheckInput` (D-VERB-9), calls the verb and kind owners in stage order, applies each step's modifiers and matchers once (D-ROLE-5), and returns one `#StepVerdict` per step |
| `closure` | the plugin closure of the call's project (D-PLUG-4) as core resolved it, and every built-in plugin the project uses outside it, as a list with one entry per plugin (`#ClosureOutput`, D-PLUG-6): the plugin's word and repository, its rev and the tags its declarations write — or, under a repository override, the path (D-REF-9) — every path of declarations that brought it in, the registry keys it provides, whether the project uses it (D-PLUG-6), and how it runs, in the core process (D-CORE-4), as the binary shipped beside charly (D-CANDY-6), as that of a pulled image or as one built on the host (D-PLUG-4); the request is empty |
| `lease` | the lease records core holds (`#LeaseOutput`, D-HW-12); the request is one key of `#LeaseInput`: `recover` runs recovery (D-HW-13) and answers for every record on the host, and `end` is the named end of the one claimant it names (D-HW-14), the only key that holds a claimant, and answers for that claimant's records; the answer is the records that remain (each stranded one with its reason), the holders the call resumed, and every holder it reported without touching, left or held back, each with its reason, which stands even when the record that listed it was dropped (`charly preempt status` sends `recover`, `charly preempt resume <claimant>` sends `end`) |

Every store `get` and `put` reach is one row of the store table (`_store`, S11): the key that names
an entry, the value it holds, whether core gives an entry its key (the digest of its value, or for an
artifact what D-PROTO-22 says), whether a plugin writes it, and whether a plugin lists and deletes its entries. `#StoreKey`, `#StoreValue`, `#PutInput`
and `#DeleteInput` are derived from its rows.

<!-- schema: _storeWord -->
| Store | Key | Value | Written by `put` | Listed and deleted |
|---|---|---|---|---|
| `content` | its digest (D-STORE-3) | bytes, addressed by their digest and immutable | yes, without a key | no |
| `artifact` | the `digest` of its `#ArtifactRef` | the directory that holds it (D-PROTO-22) | yes, without a key | no |
| `state` | `#StateKey`: a deployment and a record name | the record the calling plugin's module defines (S10, D-DEP-5) | yes | no |
| `secret` | the secret's name | bytes | yes | yes |
| `record` | a name within the calling plugin (D-PROTO-14) | the record the calling plugin's module defines | yes | yes |
| `config` | none (`{}`) | the caller's own section of the local document (S10, D-STORE-2) | no: read only | no |
| `grant` | `#GrantKey`: a deployment | `#GrantReport`: each item granted, each use left unbound and each need unmet, every one with the node that wrote it (D-HW-2, D-HW-3) | no: read only | no |
| `publication` | `#GrantKey`: a deployment | `#PublicationSet`: each published endpoint and its address (D-PUB-4) | no: read only | no |
| `document` | none (`{}`) | one `#DocumentReport` per document of the call's project (D-PROTO-17) | no: read only | no |
| `node` | `#NodeKey`: the kinds asked for | `#NodeSet`: the nodes of these kinds in the whole load, each with the digests of its files (D-PROTO-21) | no: read only | no |
| `command` | none (`{}`) | one `#CommandReport` per command of the call (D-PROTO-25) | no: read only | no |
| `release` | a repository's name (D-REF-3) | its newest CalVer release (D-PROTO-18) | no: read only | no |
| `host_path` | a host path (D-STORE-13) | the absolute path it stands for on this host (D-PROTO-24) | no: read only | no |
| `local_document` | none (`{}`) | `#LocalDocument`: the local document (D-PROTO-19) | yes | no |
| `plugin_package` | none (`{}`) | the `#PluginPackageSet`: by its repository, the OS packages each plugin needs on this host (D-PROTO-23) | no: read only | no |

| ID | Requirement | Owner |
|---|---|---|
| D-PROTO-12 | Every request a plugin sends carries the `call_id` of the core call it serves; core derives the caller's plugin from the connection the request arrives on and its permissions from that call, never from anything the plugin asserts. A request outside its permission is answered `denied`. | core |
| D-PROTO-13 | A plugin reaches secrets, state, the store, the local document (D-PROTO-19) and what core resolved of the project only through the host service, other plugins only through core (D-ROLE-3), and venues of deployments other plugins drive only through `exec`, `forward` and the resolved venue output core passes them (D-VENUE-5). A deployment's driver drives its own engine — the container engine, the hypervisor, the cluster API — directly, at the endpoint its `config` store entry names (`get`, §4.6). A plugin opens the project's files itself only below a directory its request gives it: the repository root of the node it validates (D-ROLE-8), where it only reads the files that node's rules check, and the directories of a command (D-PROTO-16). | core |
| D-PROTO-14 | A `record` entry belongs to the plugin that writes it: its key is a name within that plugin, so no plugin reads or writes another's, and it lives in the state root (§20). | core |
| D-PROTO-15 | A subcommand that runs authored steps — `check`, `pipeline` — has core run them through the `step` row: the request names a node of the call, the authored steps and the variables a stage gives them (`env`, D-FLOW-2), and core builds every `#CheckInput`, calls the owners and applies the modifiers and matchers; a plugin never supplies a venue, a phase, an operating system, an endpoint or a `#CheckInput`, and never sends a `check` row to a verb (D-ROLE-3). A cancellation stops the steps still to run, and the result names the steps that did not. | core |
| D-PROTO-16 | A command learns where it runs from its `run` request (`#RunInput`), whether it is built in or fetched: `directory` is the working directory, or the one `-C` names, and `repo_root` is the root of the call's project (the heading *Parse rules*), absent when the command runs outside a project. `-C <directory>` is an option of `charly` itself, for every command: the command runs as if it were typed in that directory, which is relative to the working directory. A relative path in the command's arguments is relative to `directory`. A command that edits authored files (D-CLI-2) edits those below `repo_root`; `box new project <directory>` creates a project's root document in the directory it names, and needs no project. A command that needs a project and is given none is an error naming `directory`. A plugin never uses the working directory of the process it runs in (D-PROTO-2, D-PROTO-3). | core |
| D-PROTO-17 | A command that has to know where the project's documents write a node or a repository reference reads the `document` store and never searches for documents itself. The answer has one entry per document of the call's own project, none of an imported one: its path below `repo_root`; each node, an inner one too, by its identity (`web.db`) and its kind word, if it has one; and each repository reference to a tag or a rev, as its repository and that tag or rev, with the absolute path of a repository override beside it (D-REF-9). A document that is not refused has all its references in the answer, also one whose repository does not have that tag or rev. An `import:` of a `{path}` is not in it, and neither is a value that is not of D-REF-3's form. A node's place is where its key starts and a reference's is where its value starts, an opening quote included; lines and columns count from 1, columns in characters. The store answers whether or not the project loads, and only inside one. A document is refused when it is not YAML, when Parse refuses it, or when it writes a word whose schema core cannot have: the plugin that serves the word cannot be fetched or started, or an import that cannot be read leaves open which one serves it (D-PLUG-8). Its entry has the error, no `reference`, and every node Parse could name, which is none when it is not YAML. No other error of the load refuses a document: every other one is answered in full. | core |
| D-PROTO-18 | A command that has to know a repository's newest release (D-REF-11) reads the `release` store and never asks a host itself; it is `denied` for a repository that no document of the project names, in a reference or in a field (D-REF-3), leaving refused ones out (D-PROTO-17). Core asks the repository's host when the request arrives, with the credentials it resolves references with, and never answers from an earlier answer or an override. When the host does not say which releases the repository has, because it cannot be reached, refuses access or knows no such repository, the error is `unavailable`; a repository without a CalVer release is `not_found`. | core |
| D-PROTO-19 | A command that D-DOC-4 names reads the whole local document, and writes it, only through the `local_document` store. A `get` answers its bytes as they stand, whether they load or not, and their digest as `read`; a missing document is the same as an empty one: zero bytes, without an error. A `put` holds the whole new document and the `read` of the `get` it was made from, and returns the digest of the new content, which is the `read` of a next `put`. Core compares and writes in one step that no other `put` comes between. When the document no longer has the digest in `read`, core answers `conflict` and writes nothing; the command then reads the document again and makes its change in what it finds. When the stages up to Validate (the heading *Stages*) find an error in the new document, core answers `invalid` with the diagnostics and writes nothing, whether or not the document it replaces has one. Any of these commands may replace a document that does not load by one that does; `charly migrate` rewrites the fields a schema no longer has (D-SCH-5). A reader finds the document as it was before a `put` or as it is after it, never a part of it. | core |
| D-PROTO-20 | A plugin lists the names of the entries of a store and deletes one with `list` and `delete`, in the stores `secret` and `record`. Core answers `list` with every name once, in the order of the names, and no value; a store without an entry answers none. Of `record` it answers the names of the calling plugin's own entries, and `delete` removes only one of those (D-PROTO-14); of `secret`, the names of those the selected secret driver keeps for charly, whichever plugin or person stored them. `delete` names its entry as a `get` does (`{"secret": "openai-key"}`). A `delete` of a name the store does not have is answered `not_found`, and after a `delete` the store has no entry of that name until one is written again. Every secret driver serves `read`, `write`, `enumerate` and `erase`. It marks in its backend what it keeps for charly, and reads, names, changes and removes no other entry: a `read` or an `erase` of a name it keeps no secret under is answered `not_found`, and a `write` adds charly's own entry beside another application's. Where its backend is locked or does not answer, the driver answers `unavailable`, and never a part of the names. | core |
| D-PROTO-21 | A command that has to know the nodes of the whole load, those of the projects it imports included, reads the `node` store (`#NodeSet`). The key names the kinds it asks for, each as the field `kind` of an entry has it: the word without its namespace (D-PLUG-7), and `candy` for a candy or box. The answer has every node of these kinds, an inner one too, of the call's project and of every project it imports, directly or through another, by its name in the load (D-ROLE-8), and none of the local document. A kind without a node adds nothing. Each entry (`#LoadNode`) has what a rule sees of another node (`#KindNode`, D-ROLE-8), the `repo` of its project and the `rev` that project was reached at, if any, and under `file` the files of its repository that the node names (D-SCH-7), each by its path below the repository's root and the digest of its content. With each come the files below a `references/` directory next to it, where there is one. Core puts each content in the store (D-STORE-3). The command gets it there by its digest (`content`) and opens none of these files itself, in its own project or another. The answer is complete or it is the error `invalid`, with the diagnostics: outside a project; when the stages up to Validate (the heading *Stages*) find an error; when a word asked for is a kind in no project of the load; and when a file an entry would have is not there, is a directory, or is reached by a symbolic link that leads out of the repository. | core |
| D-PROTO-22 | **A built artifact is handed over as a directory.** A plugin whose engine reads or makes a whole image or disk, such as a driver in `realize` and `capture` or the candy in `build`, gets it from core and gives it to core through the `artifact` store. `content` is for what fits in a message, such as a copied file. The key is the `digest` of its `#ArtifactRef`, a digest of all its inputs (D-LAW-7): for an artifact that `build` makes, the one D-FORM-2 gives; for a fetched one, the digest it was fetched by (D-STORE-5); for a capture, that of its image manifest, because nothing builds it and what it holds is its only input. The value is a directory of the host: an OCI Image Layout whose index names this one artifact, for one platform. The artifact of a disk holds the disk as one blob, uncompressed, so an engine opens that file as it is. The processes of a capture (D-CAPTURE-4) are handed over the same way, in a directory and under a digest of their own. **A `get` answers a view core made (D-STORE-3)**, the same directory each time. It is there as long as the store holds the artifact, and `charly clean` keeps the artifact of every deployment that state records (D-DEP-5, D-STORE-7), so an engine can read it after the call and after a restart of the host. Its files are read-only, and no account but the user charly runs as and root can open them. Neither the plugin nor its engine changes or deletes it: what a machine writes goes to its own disk (D-STORE-12). A digest the store does not hold is `not_found`. **A `put` names a directory the plugin made and has finished writing**, and returns the key of the artifact, which core derives from the call the `put` is made in (D-PROTO-12) and, for a capture, from the directory. Core copies the artifact into the store and checks every blob against the digest the directory gives it. It takes in the whole artifact or nothing: a directory that holds no artifact, more than one, or a part of one, a blob that is not what its digest says, and a symbolic link are each `invalid`. The plugin removes its directory after the answer, whatever that is. A box has the artifact its `build` put into the store only once its artifact checks have passed (the heading *Checks: artifact, ready and deployment*). | core |
| D-PROTO-23 | A command that has to know the OS packages plugins need on the host reads the `plugin_package` store and never a plugin's candy. The answer has an entry, by its repository, for each plugin D-STORE-9 names, in a project and outside one: the packages (D-CANDY-6) that every rev of it that runs, or its override, declares (D-PLUG-8, D-REF-9), each once, and an empty list where it needs none. It says what the plugins need, never what the host has. The answer is complete or an error: `invalid`, with the diagnostics, when the project or local document does not load; `unavailable`, naming the plugin, when its candy cannot be had. | core |
| D-PROTO-24 | A plugin starts without an environment (D-PROTO-2), so it learns the place of a host path (D-STORE-13) on charly's host only from the `host_path` store. Core answers the absolute path of the host it runs on that its resolver gives, so a moved root moves for core and every plugin alike; a path it cannot resolve is `unavailable`. The answer says nothing about what is there, and grants no access. | core |
| D-PROTO-25 | A plugin that offers charly's commands to somebody, such as `help` and `mcp`, reads the store `command` and starts one with `run`, and never runs the charly binary. The answer has one entry (`#CommandReport`) for each command of the call, those of the built-in plugins and those of the call's project, ordered by namespace, word and path. `summary` is the doc comment of the word's definition and `description` that of the command's row, which for a `#CommandRow` are one text; `argument` is the JSON Schema core derives from the definition, with the doc comment and the default of each argument. A plugin's `run` names the command by the key of its request, with the namespace of a command that has one (`subcommand:strata.status`, D-PLUG-7), and gives its `config` and `directory`. It is a call like one typed: core checks the `config` against the definition (D-CLI-8), fills in `repo_root`, gives the command the rights of its own plugin and none of the caller's, and ends it with the call that asked for it (D-PROTO-8). It runs under the lock of the command that started it, as every method does (D-DEP-4), and takes the one it needs itself where that command has none. So a candy of a plugin outside the first-party set (D-PLUG-7) that lists the row `run` under `host` is a load error, as D-DOC-4 says of `local_document`. | core |
| D-PROTO-26 | **A terminal is announced first.** A `run` or an `exec` has a terminal when its first `#Stream` message is a `resize`, which gives the size of the window; each later `resize` gives a new size. With any other first message, or with none, it has no terminal, and a later `resize` ends the call with `invalid`. An `exec` that has a first message sends it in the message that carries its request. Whoever starts a `run` sends the first message at once, an empty chunk of `stdin` where there is neither a terminal nor any input yet. A command somebody types has a terminal where charly's own input and output are both one, with a size above zero. A program that an `exec` runs in a terminal has one output: its errors too come as chunks of `stdout`. A command that hands its terminal on or draws its own screen, as `shell`, `cmd`, `console` and `tui` do, says `interactive: true` in its row (D-CLI-8). Where it has a terminal, it gets each key at once as a chunk of `stdin`, Ctrl-C too, core shows none of them, and what it writes is passed on unchanged. When the call ends, core leaves the terminal as it found it. | core |

### 4.7 Conformance

A plugin conforms to the protocol: it refuses a handshake mismatch and an invalid message, honours a
deadline and a cancellation, takes a denied host request as the answer, and serves concurrent
calls.

## 5. How plugins interact

A plugin talks only to **core**, with the one request of the method table in both directions: a `#Request` holding the method's input, or, to start a kind or driver method of a node, a `#CallerRequest` holding the method's request shape (D-ROLE-7).
Everything else — another plugin, a deployment's venue, a secret, a stored artifact — is reached
through core. Each channel below carries one kind of traffic:

| Channel | Direction | Carries | Declared by |
|---|---|---|---|
| request | core → plugin, plugin → core (→ plugin) | one method of the method table for one key (§4.5): core calls in stage order (D-PROTO-11), answers a `host` row itself, runs a plugin's request to start a kind or driver method through its stage sequencer (D-ROLE-7) and relays every other request D-ROLE-7 permits to the key's owner | the callee's manifest; a plugin's request is permitted by D-ROLE-7 |
| binding | core → plugin | a need or use and its provide, if any, passed to `bind` of the owner of the capability type (D-CAP-4), which returns the binding | the type owner's manifest; the nodes' `provide:`, `need:` and `use:` |

A verb is not a channel: a verb is a word an author writes in a step, and only core calls it
(D-ROLE-3). A nested deployment is not a channel either: core hands the parent's venue to the inner
node's driver as the `parent` input of `realize` (§14.3), so the parent's plugins and the inner node's
plugins never meet.

An api is a plugin's service to other plugins. The plugin that owns it provides it in its manifest;
a plugin that calls it needs or uses it:

<!-- example: plugin-api-owner owner=core -->
```yaml
plugin:
    candy:   '@github.com/opencharly/plugin-candy:v2026.276.1100'
    check:   '@github.com/opencharly/plugin-check:v2026.276.1100'
    command: '@github.com/opencharly/plugin-command:v2026.276.1100'

plugin-podman:
    description: The podman driver of the pod subsystem, and the image_load api.
    module: github.com/opencharly/plugin-podman
    provide:
        driver: {podman: {}}
        api: {image_load: {}}
    step:
        - check: the charly binary answers
          command: charly --help
```

<!-- example: plugin-api-caller owner=core -->
```yaml
plugin:
    candy:   '@github.com/opencharly/plugin-candy:v2026.276.1100'
    check:   '@github.com/opencharly/plugin-check:v2026.276.1100'
    command: '@github.com/opencharly/plugin-command:v2026.276.1100'

plugin-k3s:
    description: The k3s driver of the kubernetes subsystem.
    module: github.com/opencharly/plugin-k3s
    provide:
        driver: {k3s: {}}
    need:
        api: {image_load: {}}
    use:
        api: {image_sign: {}}
    step:
        - check: the charly binary answers
          command: charly --help
```

`plugin-k3s` cannot load a box's image into a cluster it drives without `image_load`, so it needs
it: when neither its plugin closure nor a built-in plugin provides `image_load` (D-PLUG-8), the load
fails, naming the missing api. It signs what it loads when a plugin that offers `image_sign` is declared, so it uses
`image_sign`: without one it loads unsigned images, and `charly box validate` reports the use as
unbound.

An api call travels like this: the caller sends core a `#Request` for the api's key and its `call` method; core
checks that the caller needs or uses that api and finds the binding; core sends a role call to the
api's owner with a call header of its own; the owner's reply is relayed unchanged. Both messages are
validated against the owner's CUE module on the way (D-PROTO-6), so the caller and the owner share
the api's definition.

| ID | Requirement | Owner |
|---|---|---|
| D-API-1 | An api is owned by exactly one plugin, that of a word (D-PLUG-1), which lists it in `provide: api`. Its messages are a tag table in the owner's CUE module keyed by the api's method keys (§4.2); a caller imports that definition and never copies it (D-SCH-2). | core |
| D-API-2 | A request for an api the caller lists under `use:` and nothing provides is answered `unmet`, naming the api, and never reaches a plugin; the caller then proceeds without it. A caller that lists the api under `need:` never receives `unmet`, because the load fails first (D-CAP-1). | core |

## 6. Building a plugin

A plugin is designed from the words it adds, outward. Each step below names the rule it applies,
so a plugin that follows them is correct by construction.

**1. Decide whether it is a word at all.** A new word is a new plugin, `plugin-<word>` (D-PLUG-1).
Most new capability is a **row** of an existing mechanism. An engine, a hypervisor or a cluster
tool is a driver row, and its word is served by the plugin of that word (D-DRV-1). A resource is a
capability row of an existing type, and an operating system or a builder is a data node; neither
is a word of its own (D-LAW-8, D-KIND-2, D-PLUG-2).

**2. Choose a role for each word.** The role is decided by what the word does, never by where it
is used:

| The word adds… | Role | The plugin writes |
|---|---|---|
| a kind of node | `kind` | the body schema, `validate`, `resolve`, `migrate`; a deployment kind adds its row of the deployment-kind table (§17.1), and its lifecycle is served by its driver (`driver`, D-DRV-1) |
| an observation a step makes | `verb` | the input schema, the phases it observes (D-VERB-7), and `check`: one observation per call (D-ROLE-5) |
| a command word | `subcommand` | the command definition (D-CLI-8): the arguments, the deadline, `mutates` and `interactive` of each command, and `run` |
| a driver of a subsystem | `driver` | the methods its subsystem lists (§4.2), reading its row of the driver table (§17.6) |
| a capability type | `type` | the type's row of the capability table, `bind` and `unbind` (§8) |
| a service other plugins call | `api` | the message tag table and `call` (§5) |

A behaviour that fits no role is a field of an existing word, an api of the plugin that owns the
concept, or a gap in this document — never a role of its own written in code (D-ROLE-1).

**3. Write the schema first.** Every word's shape is a CUE definition in the plugin's own CUE
module, written with the patterns of §10.1 (D-PAT-1, D-PAT-2). A field that names a node is an `@ref` field
(S9); a field another system defines is `config` (S10). The definitions' doc comments are the
plugin's documentation (D-SCH-4).

**4. Keep no state of its own.** The plugin starts with an empty environment (D-PROTO-2) and keeps
nothing between calls: its records, its content and its secrets go through the host service's
`get` and `put`, and its commands through the venue accesses (§4.6, D-PROTO-4).

**5. Declare what it reaches.** The plugin candy's manifest lists every word it serves; its
`need:` and `use:` list every api and word it relies on (§5). The OS packages it needs to run are
its `package:` (D-CANDY-6).

**6. Prove it.** The plugin candy's checks are its acceptance (D-VAL-1); it conforms to the protocol (§4.7); a deployment kind is proven by deployments of it whose checks pass, and
every box it can realize runs in every form it claims (D-DEP-1).

**7. Release it.** A tag publishes the release's image: the binary of each platform, with the candy,
the CUE module and the repository document. A project adopts it by adding it to `plugin:` (D-PLUG-4), by
declaring a plugin whose own document declares it (the plugin closure, D-PLUG-4) or, declaring neither,
with the charly release that carries it (D-CORE-4); `charly box reconcile` moves a CalVer tag (D-REF-5).

## 7. Declaring plugins in a project

<!-- example: plugins context owner=core -->
```yaml
plugin:
    vm:         '@github.com/opencharly/plugin-vm:v2026.276.1100'
    pod:        '@github.com/opencharly/plugin-pod:v2026.276.1100'
    kubernetes: '@github.com/opencharly/plugin-kubernetes:v2026.276.1100'
    pipeline:   '@github.com/opencharly/plugin-pipeline:v2026.276.1100'
    doc:        '@github.com/opencharly/plugin-doc:3f1c0a9d2b4e6f8091a2b3c4d5e6f708192a3b4c'
```

These are the entries of D-PLUG-4: `doc` is written at a rev, the others at a tag (D-REF-3). `vm`
brings what its own repository document declares — `candy`, `check`, `local`, `volume`, `port`, `gpu`
and the rest — and `candy` brings `os`, `source` and `builder` in turn: the **plugin closure**
(D-PLUG-4).

A project without an entry (D-PLUG-4), whose words resolve by the last step of D-PLUG-8:

<!-- example: built-in-words owner=core -->
```yaml
greeter:
    description: Prints a greeting.
    package: [cowsay]
    step:
        - check: the greeting is printed
          command: cowsay hello
```

| ID | Requirement | Owner |
|---|---|---|
| D-PLUG-4 | A project declares in `plugin:` every plugin whose version it chooses and every on-demand plugin it uses that no other declaration brings in (D-PLUG-11), each entry keyed by the repository's name after `plugin-` (D-PLUG-1) and written as a repository reference (D-REF-3). Its **plugin closure** is every plugin that it and every project of its `import:` closure declare and, recursively, every plugin the `plugin:` of such a plugin's own repository document declares at its rev. The registry is exactly the words of the plugin closure, of the built-in plugins and of the project's own plugin candy (D-VAL-16); each served by the one plugin D-PLUG-8 gives; a word the registry lacks is an error at its `file:line`. The rev that runs is the one D-PLUG-8 gives, and no other is ever put in its place: one that cannot be had or does not start is an error naming the plugin and its tag or rev. The copy that came with charly serves it only as D-CORE-4 says; otherwise core pulls the plugin's image under its rev (D-PLUG-10) and starts the binary of the host platform; an image without that platform is a load error naming the plugin, the rev and the platform. A rev whose image the registry does not serve, because it has none or denies it, such as one of an unmerged branch, is built on the host from the tree at that rev, as a plugin under a repository override is (D-REF-9); so is the project's own plugin candy, from the project's tree. A binary is fetched in no other form. | core |
| D-PLUG-5 | charly needs no project. Outside one, a command and a word resolve as D-PLUG-8 says, with the local document, its imports left out, in the place of a project: a host's keeper chooses a version there, and the built-in plugin serves whatever that leaves open. A word the local document writes, a driver it selects included, resolves that way inside a project too: the host writes it, and no project does. | core |
| D-PLUG-6 | `charly box validate` reports the plugins of a project: its plugin closure as a tree — every plugin, the rev it runs at and the tags its declarations write, the path of declarations that brought it in, the words it provides, whether each is used, and how it runs — and, with no such path, every built-in plugin the project uses outside its closure. A plugin the project's own `plugin:` declares whose words and apis are never used is an error, unless it serves a command, which is used by typing it. A plugin the closure brings in is never unused: its declarer uses it. Core computes the closure (`closure`, §4.6); the command only formats it. | core |
| D-PLUG-7 | A word of a plugin outside the first-party set — a kind, verb, command, type or driver — and an api it offers are written under the plugin's namespace (D-PLUG-1; `strata.status`, `qdrant.collection`), so it never shadows a first-party word; a bare word no first-party plugin owns is an error naming the plugin that does. | core |
| D-PLUG-8 | Each plugin resolves its own `plugin:` as an imported project resolves its own names (D-REF-6): the revs it reaches that way serve its own calls, whatever the project declares. One plugin may run at several revs at once, each `(repo, rev)` a plugin of its own (D-PROTO-4); entries that reach one `(repo, rev)` by different tags or paths are one plugin. A word a project's own documents write, and a command typed in it, resolve to the project's own plugin candy that serves it; when there is none, to the project's own `plugin:` entry for the word's repository; when there is none, to the one rev its plugin closure reaches; and when that reaches none, to the built-in plugin. Every imported project and every plugin applies this to itself. An api a plugin calls resolves as a word does, by the repository of the plugin that owns it (D-API-1). A word whose repository the closure reaches at two revs and the project does not declare is a load error naming the word, the plugin, and both revs with their paths, resolved by declaring that plugin. | core |
| D-PLUG-9 | Plugins are two populations. An **existing** plugin, unchanged on the releases it was built for, keeps working as is at the release it is tagged with, except for how core starts it (D-PROTO-2). Core routes every call to the rev D-PLUG-8 gives and reads no plugin's version; the rev a document's entry resolves to is the same whatever core's own release. A **new or updated** plugin, whose repository a change edits, follows every rule strictly: it pins the newest release of everything (D-REF-10), has one form and no compatibility path (D-LAW-1), and fails at its first message when it is repinned to a release it does not support (D-PROTO-6). Core and every plugin share one contract with no version: the protocol messages (D-PROTO-1), the host method and store tables (`_method`, `_store`) and the schema of a plugin repository's own documents; no release changes it so that an existing plugin stops working on its own pins. How core starts a plugin (D-PROTO-2) is not part of it: every plugin starts as D-PROTO-2 says, with no second start (D-LAW-1). A plugin whose start is not D-PROTO-2's does not complete the handshake (the heading *Handshake*) on the inherited endpoints, so the call that starts it fails as D-PROTO-4 says when the plugin exits (`unavailable`), and ends by its deadline plus its grace (D-PROTO-8) when the plugin does not answer. A change to its repository makes it an updated plugin, which starts as D-PROTO-2 says. The contract starts with the first `spec` release that serves the one method-table service (D-PROTO-1): a plugin released before it is not on the contract, and moves onto it as an updated plugin in one hard cutover. DESIGN is not part of that contract: it changes as D-LAW-13 says, and every new and updated plugin follows the latest DESIGN. | core |
| D-PLUG-10 | A plugin's release is published as one multi-platform OCI image at the image reference of its repository — `<host>/<owner>/<name>`, with `ghcr.io` as the host of a repository on GitHub, derived from the repository and never from a document's `image_registry` — under four tags: its rev, its CalVer tag, `main` and `latest`. A rev is published once, and a further CalVer tag of it names the same image, so the rev and the CalVer tag never move; `main` and `latest` name the newest release. | org |
| D-PLUG-11 | **Built in or on demand.** A first-party plugin is **built in** when it serves a kind, the candy, a verb, a command, a capability type or the driver a subsystem has by default (D-DRV-1), or when a built-in plugin cannot work without it; every other plugin is **on demand**. A release binary carries every built-in plugin and no other. Where one built-in plugin declares another, it does so at the rev or the CalVer tag of the copy the binary carries; where it declares none, it gets that copy (D-PLUG-8). So every first-party command and every such word is served without a project, a declaration or a fetch. Being built in never overrides the version a document declares (D-PLUG-8). | org |

## 8. Capabilities: provide, need and use

Every node has an **interface**: the capabilities it sets and the capabilities it takes from
outside. A capability is a type and a name, and a node relates to one by exactly one of the keys below, with
the same syntax for every type:

| Key | Says | When nothing provides it |
|---|---|---|
| `provide:` | this node SETS it | — |
| `need:` | it MUST be set | an error, naming what it looked for (D-CAP-1) |
| `use:` | it CAN be set | the node has its `default:` where the type has one, or goes without |

```text
provide: {<type>: {<name>: <attributes>}}
need:    {<type>: {<name>: <attributes>}}
use:     {<type>: {<name>: <attributes>}}
```

Every type is one row of the capability table (`_capability`, S11): what its entries are keyed by,
what a need entry and a provide entry of it carry, the shape of a `use:` entry's `default:` where the
type has one, whether it is a leasable host resource, and — for a type whose keys name nodes — the
kinds they may name. `#Need`, `#Use` and `#Provide` are derived from the rows. The key is an entry's
whole strength: no entry carries an `optional` flag, a `need:` entry carries no `default:`, and an
entry of a leasable type is `exclusive` or not under either key (`#LeaseFields`, D-HW-8). `require:`
is composition (D-CANDY-2), not a capability.

**A need is never a place.** `need:` and `use:` say what a node must or can be *given* to run: a
value, an endpoint or a secret another node provides, or a resource of the host it runs on. Where a
node runs is said by where it is written (§17.2): a deployment that runs inside another deployment
is written inside its body, never declared as a need, and what it requires from its parent follows
from that position (D-NEST-7). There is no capability for "runs a container" or "runs a VM".

<!-- example: provide-need uses-context owner=core -->
```yaml
search-agent:
    description: A workstation that serves a search MCP endpoint and runs a GPU-backed agent.
    require: [devtool.sshd]
    provide:
        env: {SEARCH_URL: {value: "http://127.0.0.1:8811/mcp"}}
        endpoint: {search: {port: 8811, protocol: mcp, path: /mcp}}
    need:
        env: {OPENAI_API_KEY: {}}
        secret: {openai-key: {}}
        gpu: {nvidia: {exclusive: true}}
    use:
        env: {SEARCH_LOG_LEVEL: {default: info}}
        endpoint: {docs: {protocol: mcp}}
    step:
        - check: the search endpoint listens
          port: {port: 8811}

search-box:
    description: The search agent's box.
    from: arch.arch-image
    require: [search-agent]

search-pod:
    pod:
        description: The search agent as a pod, with its key and a verbose log.
        from: search-box
        provide:
            env: {OPENAI_API_KEY: {value: from-the-keeper}, SEARCH_LOG_LEVEL: {value: debug}}
        disposable: true
```

`OPENAI_API_KEY` must be set, and the pod sets it. `SEARCH_LOG_LEVEL` can be set: the pod sets it
to `debug`, and a deployment that does not set it gets `info`. `SEARCH_URL` is set by the agent
itself, for every node that needs or uses it. The `docs` endpoint is registered when a node in the
deployment provides it, and the agent runs without it otherwise.

### 8.1 Types

<!-- schema: #Need -->
| Type | Names | Provided by |
|---|---|---|
| `env` | environment variable names | a node's `provide:` |
| `parameter` | parameter names, each `{description, one_of}`; a candy's carries `one_of` (D-SCH-9) | the `provide:` of the node that references it; a pipeline's, the invocation that runs it |
| `secret` | secret names | the selected secret driver, or the host file a `use:` entry names with `src` (D-SEC-1) |
| `endpoint` | endpoint names, each `{protocol}` | a node's `provide:`, wired by the endpoint's protocol (MCP registration for `mcp`) |
| `network` | network names | a node's `provide:` |
| `harness` | `harness` nodes | the named `harness` node |
| `gpu` | `nvidia`, `amd`, `intel`, each optionally `{memory}` (the device memory needed, D-HW-11); leasable; `gpu: {}` names no vendor and takes any GPU | the deployment's driver's grant (§9) |
| `device` | `kvm`, `render`, `fuse`, `tun`, `vhost_net`, `vsock`, `hwrng`, `kfd`; leasable | the deployment's driver's grant (§9) |
| `cpu` | `core`, each `{count}`; leasable | the deployment's driver's grant (§9) |
| `memory` | `ram`, `shm`, each `{size}`; leasable | the deployment's driver's grant (§9) |
| `storage` | `root`, each `{size}`; leasable | the deployment's driver's grant (§9) |
| `isolation` | `microvm`, `userns` | the deployment's driver's grant (§9) |
| `privilege` | `rootful` | the deployment's driver's grant (§9) |
| `outbound` | `internet` | the deployment's driver's grant (§9) |
| `driver_api` | driver words (`_driverWord`) | the deployment's driver's grant (§9) |
| `kind`, `driver`, `verb`, `subcommand`, `type` | role words | a plugin manifest, through the registry |
| `host` | host methods and stores that permit `served_command` (D-ROLE-7) | core |
| `api` | api names | a plugin manifest, through the registry (§5) |

`use:` takes the same types; an `env` or `parameter` entry under `use:` may carry a `default:`.

<!-- schema: #Provide -->
| Provide type | Names |
|---|---|
| `env` | environment variables, each `{value}` |
| `parameter` | parameters, each `{value}` |
| `endpoint` | served endpoints, each `{port, transport, protocol, path, host}` |
| `network` | networks it provides |
| `kind` | kind words (a plugin manifest) |
| `driver` | driver words (a plugin manifest) |
| `verb` | verb words (a plugin manifest) |
| `subcommand` | subcommand words (a plugin manifest) |
| `type` | capability types (a plugin manifest) |
| `api` | api names (a plugin manifest) |

### 8.2 Which provide binds

Where a node, the registry or a grant provides a capability, a need or use of it is bound by the one provide of the
same type and name it can see. It sees:

1. the provides of its own stack — the `from:` chain, the `require:`d candies and the inner
   candies (D-CANDY-2);
2. the provides of the nodes that contain it: the box's deployment, and every deployment around
   that one (§17.2);
3. the provides of its alongside nodes, the other nodes beside the same node, and of the node it stands beside (§17.2);
4. the registry, for role words and apis (§5);
5. its driver's grant, for host capabilities (§9).

A provide is fixed: nothing replaces it. A capability a deployment should be able to change is a
`use:` with a `default:`, never a provide that something later overrides.

### 8.3 When a binding is made

The type decides, never the author:

| Type | Bound | Effect |
|---|---|---|
| `parameter` | at build, for a candy's; when the pipeline starts, for a pipeline's | a candy's selects content and is part of the artifact's digest (D-FORM-2) |
| role words, `api` | at load | the registry routes the word (§11.1) |
| the types of the table below | solved at load, bound at realize | the type owner's `bind` returns the binding before `admit` (D-CAP-4) |
| host capabilities | at grant | the deployment's driver's `grant` (§9.1) |

The types that bind at realize, and what a binding of each carries:

<!-- schema: keys(#BindingAlt) -->
| Type | A binding carries |
|---|---|
| `env` | its value |
| `secret` | its name, never its value (D-SEC-1) |
| `endpoint` | its address, the shape of D-CAP-8 |
| `network` | nothing beyond its name |
| `harness` | nothing beyond its name |

The types a driver applies (D-CAP-9); core records a binding of any other type and no driver applies it:

<!-- schema: _appliedWord -->
| Type |
|---|
| `env` |
| `secret` |
| `network` |

The first table above says what a **binding** (`#Binding`) of each type carries. Core derives the bindings of a
realization and passes them in its one input (§14.3), and records every
binding in the deployment's state (D-DEP-5). A binding ends when core moves its
deployment to `absent`, and when in a later realization the need or use has another provide, gains or loses
its provide, or goes without: core calls the type owner's `unbind` with the binding it recorded (D-CAP-4, which also has the realization that fails), for the move to `absent` before
it calls the driver's `transition`, and for a replaced binding once that realization's `admit` has passed, before its `realize`.

| ID | Requirement | Owner |
|---|---|---|
| D-CAP-1 | A capability's strength is the key it is written under: a `need:` must be bound, and when it is not the deployment stops at the time its type binds (the heading *When a binding is made*); a `use:` that nothing sets is bound to its `default:` where it has one, and otherwise goes without. No entry carries a strength of its own, and a `need:` entry carries no `default:`. | core |
| D-CAP-2 | Each capability type is one row of the capability table and has exactly one owner (§3.1): the plugin of its word (D-LAW-10), which defines it and binds it through its `type` role; a host capability is provided by the deployment's driver's `grant`, and an `endpoint` also by publishing; the role words are core's (D-CORE-2) and provided by its registry. | core |
| D-CAP-3 | One solver binds every need and use, by the visibility and at the time that the headings *Which provide binds* and *When a binding is made* give. Two visible provides of one capability are an error naming both, and so are two uses of one capability in one deployment (D-CAP-6) with different `default:`s where nothing provides it. An unbound need is an error naming what was searched; an unbound use is recorded, with its node, in the deployment's state. | core |
| D-CAP-4 | Bindings are state, returned by the type's `bind`, applied by the deployment's driver and ended by the type's `unbind` (the heading *When a binding is made*), both of the plugin that serves the need or use (D-REF-6); they never appear in an authored file. `bind` is given (`#BindInput`) the entry under `need:` or `use:` and, as `provide`, the node that provides the capability with its entry under `provide:`, both resolved (D-DEF-3); the entry is `{}` for a type whose providing node writes none. Without a providing node there is no `provide`: the binding is then that of a `use:` with its `default:`, which stands in its entry, or of a secret (D-SEC-1). A use that goes without (D-CAP-1) has no binding, and `bind` is not called for it. Where a realization fails before its `admit` has passed, core calls `unbind` with each binding it made that the deployment's state did not have before this realization, and the state keeps the bindings it had. | core |
| D-CAP-5 | A plugin calls another plugin's api only when its candy lists that api under `need:` or `use:` (D-API-2). | core |
| D-CAP-6 | The needs and uses of a deployment are the union of those of the deployment, its box and all their candies, and the host needs its inner nodes derive (D-NEST-7). Where one of them needs what another uses, the deployment needs it. | core |
| D-CAP-7 | A capability says what a node is given, never where it runs: no capability type names a kind of deployment or a nesting of one. A deployment inside another is expressed by tree position alone (D-NEST-1), and the host capabilities it requires of its parent are derived from it (D-NEST-7). | core |
| D-CAP-8 | An endpoint's address is its port, transport, protocol, host and path together. Several endpoints may share a port and transport, told apart by their `path` or `host` — a server that answers `/hello` and `/api` on one port provides two endpoints — and two endpoints of one stack never share a whole address (D-VAL-15). A check reaches a provided endpoint by its name (D-VERB-8, D-VERB-10), never by restating its address. Its `bind` answers `invalid` unless the provide states the `protocol` that the need or use states. | endpoint |
| D-CAP-9 | A driver applies every binding of its realization input whose type its row lists under `bind`, and no driver applies the other types, which core records (D-CAP-4); a use of a type its row omits goes without (D-CAP-1), and D-VAL-32 states what core refuses. A `network` binding is shared between two deployments only when the rows of both drivers list the other's subsystem under `network_share` and apply `network`, and a row with no `network_share` shares with none; the node that provides it is realized before the nodes that use it and removed after them, and the driver of the node that provides the network creates it when that node is realized and removes it when that node is `absent`, and the driver of a node that needs or uses it attaches it. | core |
| D-CAP-10 | A plugin candy lists under `need:` or `use:` the secrets its own calls read, such as the token of the service it speaks to. The host serves them by `get secret` to every call that plugin serves, from the selected secret driver, or from the host file a `use:` entry names with `src` (D-SEC-1); a call that needs a secret neither holds fails naming it. | core |

## 9. Host capabilities

A deployment runs **rootless** unless its stack needs `privilege: rootful`: a `pod` on the engine's
rootless mode as the box's user, a `vm` under the user's own hypervisor session, a `local` as the
user it connects as. Nothing is privileged by default, and no runtime setting widens it (D-HW-10).

A deployment gets nothing from its host unless a need or use in its stack asks for it. A `pod`, a
`vm` or a `kubernetes` workload therefore reaches no network but loopback and the networks bound to
its needs and uses (§8.1, §8.3) unless its stack needs or uses `outbound`. A `local` and an `agent`
run on a host whose network charly does not confine, so their reach is the host's, and their
`outbound` grant only verifies that the host reaches the internet (D-HW-15). The need
or use says **what**; the deployment's driver's `grant` decides **how**, as the minimal grant for that
deployment. A host capability under `need:` that the host cannot grant stops the
deployment before anything is realized; one under `use:` is granted when the host can, and the
deployment runs without it otherwise. `use: {gpu: {}}` is content that runs without a GPU and takes
any the host can lease (D-HW-9).

<!-- example: host-need owner=core -->
```yaml
plugin:
    candy:     '@github.com/opencharly/plugin-candy:v2026.276.1100'
    check:     '@github.com/opencharly/plugin-check:v2026.276.1100'
    command:   '@github.com/opencharly/plugin-command:v2026.276.1100'
    cpu:       '@github.com/opencharly/plugin-cpu:v2026.276.1100'
    endpoint:  '@github.com/opencharly/plugin-endpoint:v2026.276.1100'
    env:       '@github.com/opencharly/plugin-env:v2026.276.1100'
    gpu:       '@github.com/opencharly/plugin-gpu:v2026.276.1100'
    memory:    '@github.com/opencharly/plugin-memory:v2026.276.1100'
    outbound:  '@github.com/opencharly/plugin-outbound:v2026.276.1100'
    parameter: '@github.com/opencharly/plugin-parameter:v2026.276.1100'
    privilege: '@github.com/opencharly/plugin-privilege:v2026.276.1100'
    secret:    '@github.com/opencharly/plugin-secret:v2026.276.1100'

package-fetch:
    description: A tool that downloads packages, so it reaches the internet; without the need, its pod reaches only loopback and the networks bound to it.
    package: [curl]
    need:
        outbound: {internet: {}}
    step:
        - check: curl runs
          command: curl --version

gpu-stream:
    description: Video encoding that runs on the CPU and uses a shared GPU when the host has one.
    package: [gst-plugins-good]
    need:
        memory: {shm: {size: 1Gi}}
    use:
        gpu: {}
    step:
        - check: GStreamer is installed
          command: gst-inspect-1.0 --version

lab-signing:
    description: Signs artefacts with a key kept on the host.
    use:
        secret:
            lab-signing-key: {src: ~/.ssh/id_ed25519}
    step:
        - check: the key arrived when the host had one
          command: printenv LAB_SIGNING_KEY >/dev/null || true
```

The boundary a deployment runs behind is a need too — never a runtime setting (D-HW-7):

<!-- example: boundary-need owner=core -->
```yaml
plugin:
    candy:     '@github.com/opencharly/plugin-candy:v2026.276.1100'
    check:     '@github.com/opencharly/plugin-check:v2026.276.1100'
    command:   '@github.com/opencharly/plugin-command:v2026.276.1100'
    isolation: '@github.com/opencharly/plugin-isolation:v2026.276.1100'
    privilege: '@github.com/opencharly/plugin-privilege:v2026.276.1100'

browser-sandbox:
    description: A browser whose own sandbox runs in user namespaces, never unconfined.
    package: [chromium]
    need:
        isolation: {userns: {}}
    step:
        - check: the browser renders a page headless
          command: chromium --headless --dump-dom about:blank

untrusted-build:
    description: A toolchain for untrusted code, run behind a guest kernel of its own.
    package: [make]
    need:
        isolation: {microvm: {}}
    step:
        - check: make runs
          command: make --version

checkpoint-ready:
    description: The checkpoint tool a process capture needs, on a rootful engine.
    package: [criu]
    need:
        privilege: {rootful: {}}
    step:
        - check: the host can suspend seccomp for a checkpoint
          command: criu check --unprivileged --feature seccomp_suspend
```

### 9.1 Grants

A grant is one shape with an instance per capability family. The matrix below is the **host** instance: a host
capability on the left, the deployment kinds across the top, each cell the mechanism by which the drivers
of that kind's subsystem grant it where their row admits it, at the lease mode the row gives (D-DRV-3, D-HW-8, D-HW-15). The **authority**
instance is the same table with an authority capability on the left and the identities that may
grant it across the top. Every instance uses one verb, `grant`, and one record (D-AUDIT-2); none is a
second concept.

| Host capability | `pod` | `vm` | `local` | `kubernetes` workload |
|---|---|---|---|---|
| `device: X` | that device node | the device passed through; `kvm` and `vhost_net` through the nested-virtualization CPU mode | verified present | device-plugin request; `kvm` through KubeVirt nested virtualization |
| `gpu` | the GPU through CDI | the GPU through VFIO passthrough, or a paravirtual GPU; under `isolation: microvm`, see D-HW-7 | verified | a resource request |
| `driver_api: D` | the API socket of driver D mounted | the socket forwarded through ssh | verified reachable | — |
| `isolation: userns` | a seccomp profile that admits user-namespace sandboxes and the user-namespace capabilities and unmasked `/proc` they mount, nothing wider (never unconfined) | nothing: the guest has its own kernel | verified unprivileged user namespaces | the same profile in the pod security context |
| `isolation: microvm` | the microVM runtime of the engine: the container gets a guest kernel of its own, and its venue serves no `exec` | nothing: the guest already has its own kernel | — | the microVM RuntimeClass |
| `outbound: internet` | the engine's network that reaches every address the host reaches | a NAT NIC on the host's network | verified reachable | an egress NetworkPolicy rule that admits every address |
| `privilege: rootful` | the engine's rootful mode, preflighted against the driver (D-HW-6) | — | verified root access | a privileged security context |
| `memory: shm` | `/dev/shm` of that size | a guest tmpfs of that size | verified free | a memory-backed `emptyDir` |
| `memory: ram`, `cpu: core` | the engine's memory and CPU limits, leased from the host's capacity | the guest's memory and vCPUs, leased from the host's capacity | verified free | resource requests and limits |
| `storage: root` | the container's writable storage quota | the root disk of that size | verified free | an ephemeral-storage request |

| ID | Requirement | Owner |
|---|---|---|
| D-HW-1 | Nothing is granted without a need or use; detection only answers whether the host can grant one. | core |
| D-HW-2 | The grant of a deployment covers the host capabilities it needs and uses (D-CAP-6); `charly status` shows a deployment's granted items, unbound uses and the node that named each, as the `grant` store reports them (§4.6), and `charly box inspect` shows a box's needs and uses from its resolved value (§12.3), which a plugin reads through `project`. | core |
| D-HW-3 | A host need the host cannot grant fails before anything is realized (D-CAP-3). `charly doctor <node>` reports every host need and use of the node: of a deployment against the host, as the `grant` store reports them (§4.6, D-VAL-31), so a plugin command never calls the `grant` method itself (D-ROLE-7); of a box or a candy, the needs and uses of its resolved value (§12.3), which a plugin reads through `project`, as `charly box inspect` does. | core |
| D-HW-4 | A lease names the concrete host resource the solver chose — one listed in the local document's `resource:`, written as the need it satisfies with that need's attributes as its capacity (`{memory: ram, size: 64Gi}`) — and only it is granted; a `preemptible` holder yields to a non-preemptible request and is started again as its `resume` says (D-HW-13). Core serves the lease records through the host `lease` method (§4.6); `charly preempt` only formats what core answered. | core |
| D-HW-5 | No candy, box or deployment carries raw runtime settings (capability lists, security options, device paths, libvirt XML); a grant that no host capability type expresses is added as a new type by its plugin. **One exception, and it is S10's.** A `pod` or `vm` body may carry `config:`, whose fields the OWNING driver's plugin defines and this document never types — holding only what the vehicle's own shape needs and no grant expresses (a domain definition, a machine type, a firmware; a KubeVirt guest's instancetype and preference are its `placement`'s, never `config:`'s). A `config:` never names a driver (D-DRV-2), never restates a grant or a size (D-HW-4), and never carries a capability list, a security option or a device path, which stay needs and capability types. Two consequences are deliberate, not oversights: because D-DRV-2 keeps the driver out of the document, `config:` is validated against the schema the BOUND driver's plugin defines before anything is realized and fails naming that driver when its plugin defines none — so this check happens at preflight rather than at authoring time as D-IR-6 otherwise requires; and a document that carries `config:` is portable only across drivers whose plugins define a config schema, which narrows D-DRV-2's "a box runs unchanged under every driver of its kind" to payload-free documents. | core |
| D-HW-6 | A driver grants a versioned host capability only after a **preflight** of the version it needs: its own (a kernel for `isolation`, a driver's API for `driver_api`) or the server's (a cluster's API version). The rule is stated on the capability, so every driver follows it. | core |
| D-HW-7 | `isolation` (`microvm`, `userns`) and `privilege` are host capabilities like any other: a driver grants each by its mechanism (a runtime, a RuntimeClass, a seccomp profile) and preflights it (D-HW-6). Under `isolation: microvm` a leased GPU is not grantable — `device: render` is granted as a paravirtual GPU — and the venue's accesses are D-VENUE-2's. | core |
| D-HW-8 | Every need or use entry of a leasable type (a `_capability` row with `lease: true`: `gpu`, `device`, `cpu`, `memory`, `storage`) is `exclusive: true` or shares by default; no other type has the field. A grant that holds a host resource returns the lease mode its mechanism imposes, declared by the driver row (D-DRV-3), `shared` where the row names none — `exclusive` where it takes the resource from the host (VFIO passthrough, a passed-through device, a published host port), `shared` where the resource stays the host's (CDI, a paravirtual GPU, a device node) — and core leases the resource at the stricter of the two. On one resource, `shared` leases coexist and an `exclusive` lease coexists with none; a conflicting request fails before realization naming the holder, unless the holder is `preemptible` (D-HW-4). | core |
| D-HW-9 | A `gpu` need or use that names no vendor (`gpu: {}`) is satisfied by any GPU the local document lists as leasable, at the lease mode its grant's mechanism imposes (D-HW-8); the solver chooses the GPU and the lease names it (D-HW-4). | gpu |
| D-HW-10 | A deployment is rootless unless a need in its stack is `privilege: rootful`: its driver's grant runs it in the driver's rootless mode — a rootless engine, the user's own hypervisor session, the user a `local` connects as — with the box's workload as the box's user, and no other field, setting or default makes it privileged (D-HW-5). | privilege |
| D-HW-11 | A `gpu` need may name the device `memory` it needs. The grant leases that capacity on the card at the need's lease mode, and realization waits for it as a declared readiness condition (D-LAW-5); no deployment measures free device memory by script. | gpu |
| D-HW-12 | A lease is held as a durable record in the state root (D-DEP-5), one record per leased resource of a claim. Core writes it before any ownership change and advances it after each, under the lease lock of the resource: one lock per leased resource, kept in the state root beside the record. A claimant takes the lease locks of its resources in the order of the resource names; a lock already taken fails the claim at once naming the process that holds it, as D-DEP-4 does for a deployment. The lease locks and the deployment lock of a holder that is stopped or resumed are taken by core inside the claimant's command, beyond the one deployment lock D-DEP-4 gives the command, in this order: the command's deployment lock, the lease locks, the holder's deployment lock; `charly preempt status` and `charly preempt resume` take the lease locks of the records they examine and the deployment lock of each holder they resume. A record names the claimant (the deployment that holds the lease), the resource, the lease mode, the process that last advanced it (its id, its start time and the boot it started in) and its progress: `planned` (no holder has been stopped yet), `cleared` (the listed holders are stopped, the claim is not yet granted), `held`, or `ending`; an ending lease also records its `outcome`, `success` or `failure`, when the process that ends the lease knows it. It lists each running holder the claim means to stop, recorded before any holder is stopped (a holder already stopped is never listed, and a holder that holds several of the claim's resources is listed in the record of the first of them in name order). A claim that stops no holder writes its record at `held`. A record never states a progress ahead of the change that has happened, and it counts as a lease on its resource, for the conflict check of D-HW-8, until it is dropped. A lease lasts while its claimant is running: it ends when the claimant stops, or when the claim is refused after its record was written. The process that stops the claimant or refuses the claim ends it: it writes `ending` on every record of the claim, with the outcome, before it resumes the first holder, and the records of one claim end together. Recovery ends a lease whose process is dead and whose progress is not `held`, or whose progress is `held`, whose process is dead and whose claimant is not running (D-HW-13). | core |
| D-HW-13 | When a lease ends normally, the process that ends it resumes each holder the claim stopped as the holder's `resume` says: `always` after any end, `on_success` only when the record's `outcome` is `success`; a holder that is held back (D-HW-14) keeps the record, and a holder in an unexpected state is left (D-HW-14) as it is in recovery. Recovery runs under the same locks (D-HW-12), before core grants a lease and when `charly preempt status` is asked. It leaves a record as it is when its process is alive (D-HW-14), when a lease lock of its resource is held by a live process, or when its progress is `held` and its claimant is running. Recovery ends a record it acts on by writing `ending`, keeping the `outcome` the record already has or none, then resumes. A crash or an uncertain outcome is not a success, so a record with no `outcome` of `success` leaves a holder whose `resume` is `on_success` stopped and reported; an operator starts a left holder with its own command. By progress: a `planned` record is dropped only when every holder it lists is still running, so none was stopped; if a listed holder is not running, it may have been stopped by the lease before the crash or by its operator and core cannot tell which, so the record is kept and that holder is reported, never resumed and never read as success; in a `cleared` record the lease stopped the listed holders, so recovery resumes each listed holder that is stopped as its `resume` says and reports and leaves a listed holder in any other state; a `held` or `ending` record ends the same way, idempotently. Each listed holder ends resumed, left (reported and not touched) or held back (D-HW-14); the record is dropped once every listed holder is resumed or left (a `planned` record is dropped only as stated above), and is otherwise kept. A record kept for doubt about its process, for a `planned` record with a holder that is not running, or for a held-back holder is `stranded`, which is not a progress but the name of such a record; a record recovery leaves for a live process, a held lease lock or a running `held` claimant is not `stranded`. `charly preempt status` reports each with its reason, which core derives when it reports and does not store. | core |
| D-HW-14 | Core refuses to resume rather than resume on a guess. A process is dead only when its id and start time match no live process of the boot it started in, or the boot differs, and alive only when they match a live process of that boot; any other doubt, including an unreadable process table, is neither and keeps the record `stranded`. A listed holder is resumed only when it is in the state its record's progress expects: in `planned` the record does not say which holders the lease had stopped, so no holder is resumed; in `cleared`, `held` and `ending` the expected state is `stopped`, the state the lease left it in. A holder in any other state, a running holder included, may have been changed by its operator, so it is left and reported. A stopped holder is held back, not left, while a lease of another claim holds a resource its own needs name, in a mode that conflicts with them by D-HW-8: it stays stopped, is reported with the reason, and its record is kept `stranded` so that a later recovery or a named end tries again; the records of the claim being ended never hold a holder back. A `stranded` record is ended by name (`charly preempt resume <claimant>`), which applies to every `stranded` record of that claimant, and the operator's naming replaces the test that its process is dead (a claimant with no `stranded` record is answered with its records as they are and nothing resumed or left): it applies D-HW-13's rule for the record's progress and every refusal of this requirement, resumes a listed holder that is stopped and whose `resume` is `always`, or `on_success` when the record's `outcome` is `success`, leaves and reports any other, and drops the record when every listed holder is resumed or left; of a `planned` record it resumes nothing, reports each listed holder that is not running and drops the record. A record whose process is alive is left to that process: neither recovery nor a named end ends it. No record that is not `stranded` (one left for a live process, a held lease lock or a running `held` claimant) is ended by name. Core names no driver mode: the card's own reconciliation, and whether its resource can be bound again after a resume, is the `gpu` type's grant (D-HW-9) at the next claim. | core |
| D-HW-15 | A `pod`, a `vm` or a `kubernetes` workload reaches no network but loopback and the networks bound to its needs and uses (D-CAP-9) unless its stack needs or uses `outbound`. Its driver grants `outbound` by its mechanism (the heading *Grants*) when its row lists the word (D-DRV-3); a driver whose row does not (`bubblewrap`) cannot, so a need is unmet (D-HW-3, D-DRV-2) and a use goes without (D-CAP-1). What reaches the deployment, the accesses of its venue and its published ports, works without `outbound`. A `local` reaches what the host it connects to reaches, and an `agent` what the machine it runs on reaches; charly confines neither, so their `outbound` grant only verifies that the host reaches the internet, by the `local` driver or the agent's runtime, whose row lists the word. When `charly migrate` moves a document whose entry resolved to a rev before this rule, the owning kind's `migrate` (D-SCH-5) adds `use: {outbound: {internet: {}}}` to each of its deployments that states no `outbound`, so each keeps the reach it had wherever its driver can grant it; a document whose entry resolved to a rev with this rule, or that reaches none (D-SCH-5), is never changed. | outbound |

### 9.2 Leases

Exclusivity is one generic rule for every held resource, never an attribute of one type (D-HW-8).
A need says what it needs, and `exclusive: true` only when the workload must hold the resource alone
even where sharing is possible; the grant's mechanism says whether sharing is possible at all. A
CUDA candy needs an NVIDIA GPU and says nothing more: as a `pod` the GPU is granted through CDI and
stays the host's, so any number of such pods share it; as a `vm` it is passed through with VFIO,
which takes it from the host, so that VM holds it alone. The same rule decides a passed-through USB
device, a published host port, a writable mount or a share of the host's memory and CPUs, and the
same box gets the right lease on every kind and driver.

<!-- example: leases uses-context owner=core -->
```yaml
cuda-runtime:
    description: The CUDA runtime, checked against the GPU it is granted.
    package: [cuda-toolkit]
    need:
        gpu: {nvidia: {}}
    step:
        - check: the granted GPU answers
          phase: deployment
          command: nvidia-smi -L

cuda-box:
    description: An Arch box with the CUDA runtime.
    from: arch.arch-image
    require: [cuda-runtime]

train-a:
    pod: {description: A training pod on a shared lease of the GPU., from: cuda-box, disposable: true}
train-b:
    pod: {description: A second training pod sharing the same GPU at the same time., from: cuda-box, disposable: true}
gpu-vm:
    vm: {description: A VM that holds the GPU alone through VFIO passthrough., from: cuda-box, disposable: true, preemptible: true, resume: on_success}
```

---

# Part II — The foundation: schema, parsing, validation, generation

## 10. Schema

### 10.1 The schema patterns

Every shape in charly — authored, sent between processes, or stored — is written with these CUE
patterns and nothing else. They come first: the authoring language is designed so every
statement is one of them. A statement that cannot be written with them is redesigned; the schema
is never bent.

| # | Pattern | CUE form | Used for |
|---|---|---|---|
| S1 | **Closed definition** | `#Endpoint: {port!: #Port, path?: #AbsPath}` | every struct with named fields. A definition is closed by CUE, recursively; `close()` is never written. A field it does not declare is a `field not allowed` error, and nothing extends it once it is written: a literal or another definition unified with it, and an embedding beside further fields, each report that same error. Fields several definitions share are spread into each (S6), never added by extension. An inline struct declares at most one named field, its S4 tag; everything else is a named definition. |
| S2 | **Named scalar** | `#Name`, `#Word`, `#Port`, `#Size`, `#Base64`; with one reserved word, `#Port \| "auto"` | every constrained scalar; never an inline constraint at the use site. A value that is either the scalar or ONE reserved word is the named scalar or-ed with that word, written inline (`port: 8080` or `port: auto`, D-PUB-1): exactly two alternatives, one named-scalar reference and one quoted word; a second word makes it a closed set of words, which is S3 |
| S3 | **Vocabulary table** | `_phase: {artifact: {}, ready: {}, deployment: {}} @vocab(core)`, `_phaseWord: [for w, _ in _phase {w}]`, used as `or(_phaseWord)` | every closed set of words. The table is keyed by word and its rows carry the word's data (`#NativeRow`, `#ManagerRow`, …); the word list is derived and the enum is `or()` of it. `@vocab` names the owner (§3.1): `core` or a plugin owner for a set that owner fixes, `registry` for a set composed from the loaded plugins. The only inline unions are a default with the one alternative beside it — `*false \| bool`, `*"argv" \| "file"`, `*_defaultPortRange \| #PortRange`, a map's empty default entry `*{default: {}} \| {[#Name]: T}` — and S2's named scalar with one reserved word. A list takes no empty default: an open list is empty until it is filled. |
| S4 | **Key-tagged union** | `#SourceAlt: {oci: {oci!: #ImageRef, #SourceFields...}, …}`, `#Source: or([for _, a in #SourceAlt {a}])` | every "exactly one of". The alternatives live in one tag table whose keys are the tags — the keys the author writes — and the union is derived from it. One entry may be the default, selected when no tag is written; it admits none of the tags. A choice the value itself decides — a string, a number or a boolean; one value or a list of them; one of several named scalars or definitions — is a table of the same form whose row names are never written: `#ScalarAlt: {text: string, num: number, flag: bool}`, `#Scalar: or([for _, a in #ScalarAlt {a}])`. A row name is never one CUE predeclares: in `string: string` the value names the row itself and admits anything. |
| S5 | **Named collection** | `service?: {[#Name]: #Service}` | everything a node defines with a body of its own, keyed by its name, even when its entry is empty (`user: {app: {}}`); a list holds only references (`#RefSet`), plain values — package names among them (`#PackageSet`), where a manager package with config is a mapping that names itself — or ordered data |
| S6 | **Shared shape, spread into each definition** | `#StepFields: {id?: #Name, …}` — the fields several definitions have in common, stated once and spread into each definition that has them (`{#StepFields..., timeout?: #Duration}`); the enclosing definition closes the result | fields shared by several definitions. The spread is the one way in, and it is not an extension: measured on the pinned CUE, an embedding beside further fields, a unification with a literal and a unification with another definition each report `field not allowed`, while a spread composes the closed definition's fields and the result still refuses an undeclared one — and only an open definition admits a field nobody declared. Closure therefore wins: every definition is closed and complete as the spread leaves it, and a plugin spreads the shared definition it imports rather than restating its fields (D-SCH-2). The fields the arms of an S4 table have in common are spread into each arm (S6), and the union stays derived from its tag table (S4). Never a validator. |
| S7 | **Conditional field** | `if from != _\|_ {#BoxFields}` | fields declared only when another field is present; closedness rejects them otherwise. It adds fields to one concept (a box is a candy, §2); it never defines a second one. |
| S8 | **Reserved-name pattern** | `[#InnerNodeName]: …` where `#InnerNodeName` excludes field names and kind words | bodies that hold named inner or beside nodes; what a body admits is its kind's row in `_deploymentKind` (`admit`, `beside`), never a hand-written table |
| S9 | **Reference field** | `from?: #Ref @ref(source, box, pod, vm)`, `publish?: {[#Name]: #Publication} @covers(provide=endpoint)` | every field that names a node; the attribute lists the kinds it may name (`box` = a candy with `from:`). A field derived from a typed row table (`_capability`) takes its kinds from its row's `ref` list instead, because a derived field carries no attribute. Core reads both to link the project (§11.1 stage 4). The one cover marking (`@covers(<kind>=<name>)`) says what declaration a named-entry map's entry default expands over (§14.5, D-DEF-6) — `@covers(provide=endpoint)` the effective provides of a capability type, `@covers(declare=mount)` the entries the composed candies declare under that map name — and is read from the schema's generated table, never as a word in core (D-CORE-2). |
| S10 | **Foreign-owned payload** | `config?: #Opaque` (a manager package's config) — `#Opaque` is the ONE open struct (§4) | a shape whose **fields** the owning system defines: a manager's config, an installer's answer file, a plugin's own records; an authored one is always named `config`. A foreign system's word lives *inside* one and never becomes an authored key of charly's own (D-IR-5) — the boundary between charly's words and another system's. |
| S11 | **Typed row table** | `#DriverRow: {…}`, `_driver: [#Word]: #DriverRow`, `_driver: {podman: {…}, …}` | a table whose rows carry several attributes: drivers, capability types, deployment kinds, methods. Every shape it determines — `#Driver`, `#Need`, `#Provide`, a kind's bodies, `#Request` — is a comprehension over it, so a new row is the whole change. A row is data its row schema (`#DriverRow`, …) types: a shape slot (a field the row schema types `_` — `key`, `need`, `provide`, `create`, `input`, `output`, `value`) holds a named definition, a named scalar, a word union or `{}`, never an inline struct with fields; its other fields hold words, lists of words and maps of words (`grant: {gpu: "shared"}`). |

| Never | Why |
|---|---|
| an open struct anywhere except the one `#Opaque` definition, which marks a field another plugin's schema owns or, in `spec`, a shape core composes (D-SCH-12) | typos pass silently |
| `close()`, or a forbidden field written as `f?: _\|_` | closedness already rejects an undeclared field, with a message that names it; `_\|_` reports no field name, and a definition closes its own literals recursively |
| a struct with named fields written inline, other than an S4 arm's tag | it has no name to be referred to by; name it |
| a word list, union or shared shape spelled any other way than S3, S4 and S6 spell it | one shape has one spelling (D-LAW-1) |
| a definition extended to acquire a field — another definition unified with it, a literal unified with it, or a closed definition embedded beside further fields | each reports `field not allowed` on the pinned CUE, and only an open definition admits a field nobody declared (§10.1, S6) |
| a union written out alternative by alternative, or one whose alternatives differ only by the absence of a field | the tags cannot be read by tools, and a missing required field is incomplete, not false, so such a union never resolves |
| looking up a field that may be absent where a pattern constraint matches it | the lookup is incomplete, not bottom; iterate the fields that are present instead |
| a list of differently shaped items | every item becomes a union; use S5 |
| a validator (`matchN`, a count, a comparison) embedded in a struct literal | it re-opens the closed struct, and an "exactly one of" belongs in S4 |
| a scalar shorthand for a struct | a second authored form (D-LAW-1) |

| ID | Requirement | Owner |
|---|---|---|
| D-PAT-1 | Every schema uses only the patterns of §10.1 and nothing from the "never" table. | org |
| D-PAT-2 | Each kind, verb and capability type, and a driver's `config` (and a non-first-party driver's row), is one S1 definition in its owning plugin's CUE module; core composes the document schema from the registry with the same patterns (§10.3). A definition has one home: nothing restates a definition another module owns. | org |
| D-PAT-3 | The authoring language follows the patterns: a choice is a key the author writes (S4) — the candy is the default node, selected when no kind key is written — a collection with identities is a map (S5), and no two concepts are told apart by a missing field. | org |
| D-PAT-4 | Every rule about an authored document or a protocol message is either enforced by the schema — tagged with its ID at its enforcing line, with at least one negative case that fails with its expected error — or indexed in §12.4 with where it is proven. A rule that a requirement states and core checks is not repeated in §12.4. Rules about schemas themselves have no negative case. | org |
| D-PAT-5 | Each derived shape has one spelling; every list comprehension takes one of these forms: **D1** the word list of a table, `_phaseWord: [for w, _ in _phase {w}]`; **D2** a named subset of its rows by a row predicate, `_leasableWord: [for w, r in _capability if r.lease {w}]`; **D3** a named grouping of its rows by another table's words, `_subsystemDriver: {for k, _ in _subsystem {(k): [for w, r in _driver if r.subsystem == k {w}]}}`; **D4** the union of a tag table, `#Source: or([for _, a in #SourceAlt {a}])`; **D5** a union over a named word list, `or(_driverWord)` or `or(_subsystemDriver[s])`, whose default (`*"always" \| or(_restartWord)`) is a row of that table; **D6** inside a definition derived from a table's rows, the union one row selects, `or([for v in r.connect {#VenueAlt[v]}])`. A filter is always a named D2 or D3 list, never written inline in a union. A shared shape is composed by spreading it, `{#XFields..., …}`, and the enclosing definition closes the result. | org |

### 10.2 Where shapes are defined

`spec`, the contract, defines what core and plugins share: the document envelope, the plugin
protocol, the IR, persisted state, the local document's host fields and the label contract. A
word's own shapes — its kind body, verb input, capability type, driver `config` (and a
non-first-party driver's row), api messages, command arguments and kind state — are defined by its
plugin.

| ID | Requirement | Owner |
|---|---|---|
| D-SCH-1 | Every authored, transmitted or persisted shape is defined once, in CUE. Nothing restates a schema rule outside the schema. | org |
| D-SCH-2 | Schemas are CUE packages in CUE modules: `spec` is one module, every plugin repository is one. A plugin package imports the `spec` packages it uses and never copies a definition. | org |
| D-SCH-3 | A word's schema lives in the CUE module of the plugin that owns the word (§3.1); core holds none. A definition several modules use is no plugin's (D-SCH-11). | org |
| D-SCH-4 | A definition's doc comments are its documentation; reference docs, CLI help and MCP tool descriptions are generated from them. | org |
| D-SCH-5 | No schema version stamp exists. Compatibility is CUE unification against the schema of the rev that serves a document's word (D-PLUG-8, D-SCH-3, D-SCH-8), and no version, digest or stamp decides whether one part fits another; a removed field is reported by the loader as not a field of its kind, naming the nearest declared field (the heading *Parse rules*), and `charly migrate` rewrites it through the owning kind's `migrate`. That call is the one exception to D-PLUG-8: it goes to the newest release of the kind's plugin (D-REF-11), which is given the tag or rev the document's entry resolves the word by, none for a built-in plugin, and every node that references this one, and answers with the new body and the referrers it took over. Core writes every file. A document is migrated before `charly box reconcile` moves its entries (D-REF-5). A directive has no owning kind: for one of another form in a project, the loader's error names the line and shows the form to write, and a person corrects it before `charly migrate` can run there. A node whose word is no registered kind is read as a candy (the heading *Parse rules*), and a person corrects that word too. The local document no person corrects (D-DOC-4): `migrate` gets it whether it loads or not (D-PROTO-19) and rewrites its directives itself. When a rule changes what a document that omits a field means, `migrate` writes the field that keeps the old meaning into a document whose entry resolved to a rev before the rule (D-HW-15). A word for whose plugin a document reaches no entry has the meaning of the built-in plugin that serves it: `migrate` adds nothing for it, and a document that has to keep one meaning declares the plugin. | org |
| D-SCH-6 | Kind words, directives, and the field names of every body that can hold nodes are disjoint sets. | spec |
| D-SCH-7 | Every path an author writes is absolute, or below a root that its field fixes. An absolute path starts with `/`, or with a `${NAME}` whose value does. An absolute path, a download URL and an `env` value may name `${NAME}`, which charly substitutes as it does in a step: a `var` of the candy, or a name charly supplies — `HOME`, `USER`, `UID` and `GID` of the venue's user, `ARCH` (`amd64`, `arm64` or `arm`) and `BUILD_ARCH` (as `uname -m` prints it) of its processor. Nothing is read from the environment charly runs in. A mount's guest path (`#GuestPath`) names no variable: it is absolute, or starts with `~/`, the home of the box's user, which its `os` decides (`base_user`), so a candy composed on several operating systems names it once. A path below a root names no variable and never leaves the root: it is a `#RelPath` below the root of a repository, and a `#VolumePath` below that of the volume a pull fills (`to`, D-PULL-1). Where the field names a file of the repository, such as the `copy` of a `file:` entry or the `location` of a skill, the root is the repository root of the document that defines the node, whichever folder the document is in and whichever project composes the node. | spec |
| D-SCH-8 | A plugin's CUE module is the one in the image or the tree of the rev it runs at, or beside the copy the binary carries (D-CORE-4), composed offline (D-LOAD-4); a version written in the module's own requirement file never selects it. | core |
| D-SCH-9 | A candy's `parameter` is a bounded choice: its entry carries `one_of`, and its value selects content and is never text substituted into it. A pipeline's `parameter` is any text. | spec |
| D-SCH-10 | Core finds what a plugin defines for a word, or for an api, by a name: `#`, the word with each part between underscores or hyphens capitalized and joined, and a suffix. The namespace of a word (D-PLUG-7) is no part of it. The suffix says the role. A verb's input ends as `#KernelParamCheck` does, the row of a capability type in `Type`, the command definition of a subcommand (D-CLI-8) in `Subcommand`, the message tag table of an api in `Api`, the row of a deployment kind in `Kind`, and the row of a driver outside the first-party set in `Driver`. A kind that is no deployment kind has its node body, with no suffix (`#Pipeline`, and `#Source` with every origin a source can have); a deployment kind has only its row, from which core derives the body. The rows of the tables `_capability` and `_deploymentKind` are these definitions: each is its plugin's, and core composes the table by spreading each row into it (S6). Only the rows of `_capability` for the role words, such as `verb`, are core's. A plugin whose module lacks one of these for a word or an api of its manifest is a load error naming the word and the missing definition. Three more are optional: the accesses a verb needs of its venue (D-VENUE-2), whose name ends in `Access`, a driver's `config`, whose name ends in `Config`, and a plugin's section of the local document, whose name ends as `#CleanSection` does; without one the plugin takes none. A definition that a row names, such as a type's `need`, has whatever name its plugin gives it. | org |
| D-SCH-11 | A definition that only one plugin's module refers to is that plugin's, unless it is a value of no word, such as a list of node references (`#RefSet`), which is `spec`'s. One that several modules refer to is no plugin's. Its owner is core where it is a shape of what D-CORE-5 gives core, such as a deployment's lifecycle, and `spec` otherwise; under either owner it stands in `spec`, which every plugin imports (D-SCH-2). Two references do not count: core's composition of the document schema (the heading *Composition at runtime*), and a caller's import of an api's messages, which stay their owner's (D-API-1). Where a kind's body and another definition have fields in common, those fields are a shared shape in `spec` (S6) and the body stays its plugin's. A word list another module uses has a named scalar with the owner of its table, `#ScopeWord: or(_scopeWord)`, because no CUE package reads another's hidden name. | org |
| D-SCH-12 | A shape that core composes from the registry does not exist yet when a plugin's module is written. So `spec` declares a placeholder, a definition with the shape's own name, and a plugin's definition refers to it by that name. Its value says only where the shape stands: `#Opaque` for a struct (`#Need`, `#Use`, `#Provide`, `#Step`, `#LabelStep`, `#DeploymentStep`) and `#Word` for a word (`#BuildManager`, `#PackageManager`, `#DriverWord`). `#InnerCandyName`, the name of a candy inside a candy, is the pattern of a field name and stands beside the candy's own fields. Its value is a `#Name` that matches no name: one that matched every name would match `description` too and demand a candy there, and the plugin's module could not be evaluated without core. Evaluated without core, that module therefore admits no inner candy. Beyond its value a placeholder states no rule of the shape: the rules have one home, the composition (D-PAT-2), so core owns the shape. `spec` says which of its definitions are placeholders, so core never infers one from its value. When core composes the document schema it puts the composed shape in the place of every reference to a placeholder, at every depth, and a placeholder that is left is an error naming it; the validation of a document then holds each value to the composed shape. | org |

### 10.3 Composition at runtime

1. A plugin's CUE module comes from the image or the tree of its rev (D-SCH-8), that of the
   copy the binary carries from the binary (D-CORE-4).
2. For each resolution scope (D-ROLE-4), core builds one CUE instance, the document schema of that
   scope, from the `spec` packages, the package of every plugin whose words that scope's registry
   holds, and the shapes core composes. A package's names stay its own in that instance, and a name
   written through an import means the imported package's definition, except that a placeholder
   means the shape composed for it (D-SCH-12). The packages are not linked by their imports alone,
   because a composed shape uses the plugins' definitions and is used by them, and CUE refuses
   imports in a circle.
3. From that scope's registry, core derives with the schema patterns (S1 to S11) the tag tables `#NodeAlt` (the
   candy plus every kind's node definition) and `#StepAlt` (every intent and verb), the unions
   derived from them, the shapes that D-SCH-12 names, and the other S8 name scalars.
4. The digest of each document schema is part of every load key (D-LOAD-4).

## 11. Parsing

The loader is schema-first: every schema is available as data before anything is parsed, so the
loader knows which keys are fields and which fields are references before it reads a body, and
never infers meaning from the shape of a value. YAML is decoded into CUE values with source
positions; every diagnostic carries its `file:line`.

### 11.1 Stages

| # | Stage | Input → output | Owner |
|---|---|---|---|
| 1 | Read | the project root, its `discover:` documents (D-LOAD-7) and its `import:` closure (each fetched into the store at its rev, a `{path}` read where it is) → documents, and the **namespace table** (`import:` key → the repository reference or the `{path}` it binds) — established FIRST, because a namespaced reference resolves through it and nothing else (D-LOAD-6) | core |
| 2 | Register | the `plugin:` declarations that give the plugin closure (D-PLUG-4) → each `(repo, rev)`'s manifest and CUE module, fetched into the store and read as data, and those of the built-in plugins → the registry, one scope per project, an imported one included (D-REF-6), and one per plugin (D-PLUG-8) | core |
| 3 | Parse | documents + registry → node tree, each node dispatched to its definition by its tags (§11.2, D-LOAD-5) | core |
| 4 | Link | node tree + the `@ref` attributes and type-table `ref` lists of the composed schema (S9) → the reference graph, checked and topologically ordered, and every node's fields resolved along the defaults chain (§12.1, D-DEF-3) | core |
| 5 | Validate | linked nodes + composed schema → diagnostics (§12.2) | core + kind plugins |
| 6 | Resolve | linked nodes, in reference order → resolved project (§12.3) | kind plugins + core solver |

Stages 1–5 execute no command and expand no variable; the only plugin code they run is the
`validate` method of the kinds in use, whose plugins start with the handshake of §4.4.

### 11.2 Parse rules

1. **Root.** The project root is the nearest directory, from the working directory or `-C`, whose
   `charly.yml` has `repo:`.
2. **Document.** A mapping. Directives are legal only in the root document; every other key is a
   node name. A name defined twice in a project is an error naming the document each is defined in. The root's `import:`
   map produces the **namespace table**: its keys are the namespaces, each binding one repository
   reference or one `{path}` (D-LOAD-6), and that table is what the **first segment** of a namespaced reference
   resolves through, in every document of the project.
3. **Node.** A mapping that contains one kind word is a node of that kind: the word is its kind
   key, and every other key beside it is an alongside node (legal only beside `pod` or `vm`).
   A mapping with no kind word is a candy (the default entry of `#NodeAlt`).
4. **Body.** Each key of a body is a field its schema declares, or the name of an inner node whose
   value is a node (rule 3) the body's nesting table admits (§17.2). Anything else is an error
   naming the nearest declared field.
5. **Step.** Dispatched by its intent key, and a check by its verb key (D-VERB-5).
6. **Output.** An immutable node tree; every body is handed on with its inner and alongside nodes
   removed, so each kind's body schema sees only its own fields, and the kind's nesting
   definition (§17.2) sees only the inner and alongside nodes.

### 11.3 What the loader never does

- merge another file into a project document — machine-wide settings are the local document's
  (§20);
- apply deployment state to the project;
- rewrite bytes before parsing;
- classify a key by the shape of its value;
- consult a word list not derived from the registry.

## 12. Linking, validation and resolution

### 12.1 Linking

1. Every field marked `@ref`, and every key of a type-table field whose row has a `ref` list (S9), contributes an edge from its node to the node it names; a dotted
   name walks into inner nodes, and a namespaced name resolves through its import.
2. Core checks every edge against the kinds the attribute admits (D-VAL-2) and the whole graph
   for cycles (D-VAL-3).
3. The graph orders validation and resolution: a node is handled after every node it references.
4. In that order, core resolves every node's fields along the defaults chain (§14.5, D-DEF-3), so
   validation, resolution and every plugin call see resolved values and never a `default:` to apply.

### 12.2 Validation

1. Each node is unified with the one definition its tags select (D-LOAD-5); each `provide:`/
   `need:` entry with its capability type.
2. Each kind in use runs `validate`, with the input D-ROLE-8 gives it, for the rules §12.4 assigns to it;
   `validate` returns diagnostics and never mutates.
3. All diagnostics of a load are reported together, each with identity and `file:line`.

### 12.3 Resolution

1. In reference order, each kind's `resolve`, given the node with its defaults already applied (§12.1), returns the node's resolved value and digest.
2. The solver finds what each need and use is bound to (D-CAP-3).
3. The resolved project is a table: identity → (kind, resolved value, digest).

### 12.4 Rules the schema cannot express

`DESIGN.cue` enforces the rest. The rules below need the whole project, the registry
or plugin data. The last column says where the design check (`design/checks.md`) proves a rule on the
examples: `rules.cue`, or `—` when it needs what the examples do not carry, and it is proven by its
owner's tests.

| ID | Rule | Owner | Design check |
|---|---|---|---|
| D-VAL-1 | A `check:` step is optional: a candy with content and no check is valid, and no loader, validator or build rejects it for having none. A candy's checks, when it has them, are its acceptance; a candy without them is proven only by the checks of the stacks that compose it. | candy | — |
| D-VAL-2 | Every reference names a node of a kind its `@ref` attribute admits, and the attribute is the one list of those kinds: `from:` of a candy names a source, box, `pod` or `vm` (a capture); `from:` of a `pod` or `vm` a box, a source, or a `pod` or `vm` (an instance, D-DEP-9); `from:` of a `kubernetes` a `kubernetes` node; `from:` of an `agent` a box or source; `from:` of a `volume` a source, box or `volume`; a pull entry's `source:` a source; the `name` of a mount a `volume`, or no node yet as D-VOL-2 says; a cluster node's `image` and a host build's `builder_image` a box or source; `require:` candies; a source's `os:` an `os` node; an `os` node's inits `init` nodes; a bootstrap `builder` a `builder` node; a builder's `box` boxes; `build_with` `builder` nodes; `harness` references `harness` nodes; a stage's `deployment` names `pod`, `vm`, `local` or `kubernetes` nodes; a check's `on: {node}` and each `node` of a candy's `on:` name a box or a `pod`, `vm`, `local` or `kubernetes` node; a stage's `candy` names candies or boxes, and a stage's `pipeline` a `pipeline` node; a skill's `owner` a candy or box; the `skill` of a harness step names `skill` nodes. A namespaced reference resolves through its import. | core | `rules.cue` **Its proof is split:** this row is the **local** half, proven by `rules.cue` and fired only for a reference that is not namespaced; the **namespaced** half is proven by core's tests because the examples carry no second repository. |
| D-VAL-3 | References form no cycle. | core | — |
| D-VAL-4 | Namespaces and top-level node names are disjoint. | core | `rules.cue` |
| D-VAL-6 | A deployment's form is one the `os` at the end of its box's `from:` chain gives (D-FORM-1); the error names the deployment and the `os`. | core | — |
| D-VAL-8 | A candy has substance: content of its own, `from:`, `require:` or an inner node. A mapping that holds only a `description` is never a node, so a misspelled field cannot pass as an inner candy. | candy | `rules.cue` |
| D-VAL-13 | Every `publish` key names a provided `endpoint` of the deployment's stack; the guest side is that endpoint's own port. Publishing an endpoint publishes its port, so endpoints that share a guest port and transport share one publication: several of them published to one host port are that one publication, and published to two different host ports are an error naming both. | core | — |
| D-VAL-14 | A node names a capability at most once: under `need:` or under `use:`, never both (D-CAP-1). | core | `rules.cue` |
| D-VAL-15 | Two endpoints of one stack never have the same address — the same port, transport, protocol, host and path (D-CAP-8); the error names both. | core | `rules.cue` |
| D-VAL-16 | Every kind, verb, capability-type and driver word a document writes is served by a plugin of its plugin closure, by a built-in plugin, or by the project's own plugin candy (D-PLUG-4); the error names the word and the plugin that owns it. | core | `rules.cue` |
| D-VAL-17 | A `mount` entry whose key names no declared mount point states its `path`; a `name` mount carries no `type` or `host`; a mount without a `name` and a `volume` node written in the same deployment never share a name, because both would be realized as `<deployment>--<name>` (the heading *Name and lifetime*). The error names the deployment and the mount. | mount | — |
| D-VAL-18 | Two mounts that take a writer's lease on one volume whose lease is `exclusive` (D-VOL-6) are an error naming both deployments, except where one deployment is written in the other and mounts the volume through it (D-VOL-8); there a writable mount of a volume that the other mounts read-only is an error naming both deployments; a volume node whose `lease: shared` meets a mount point that declares `exclusive` is an error naming the node and the box; distinct volumes placed at one host path are an error naming both volumes and the path. | volume | — |
| D-VAL-19 | A source that a box, `pod`, `vm` or `agent` starts from names an `os` (D-SRC-2); only a volume may start from a source without one. | source | `rules.cue` |
| D-VAL-20 | Each `node` of a candy's `on:` names a top-level node charly creates: a box, or a `pod`, `vm` or `kubernetes` node written without `connect:`. A connected node — a top-level `local` among them — or an inner node is an error naming the candy and the entry (D-CHK-1). | check | `rules.cue` |
| D-VAL-21 | A `kubernetes` node's `from:` names a `kubernetes` node created where it is written: an instance of a connected cluster is an error naming both nodes (D-DEP-9). | kubernetes | `rules.cue` |
| D-VAL-22 | A source whose `oci` repository — its reference without tag or digest — is the published repository of a box of the load (D-CANDY-10) is an error naming the source and the box: a box's own image is built from its recipe, never pulled back through a source (D-SRC-3). `rules.cue` proves it against the `image_registry` of the document's own `default:`; the `source` kind checks it at load against the effective value each box comes with (D-ROLE-8), which the local document may override. | source | `rules.cue` |
| D-VAL-23 | A node that declares `packaging` declares nothing else but its `description`: it holds the metadata of charly's own packages and installs nothing (D-CANDY-11). | release-package | `rules.cue` |
| D-VAL-24 | A repository reference that is not of D-REF-3's form is rejected with an error naming it, and one whose tag or rev the repository does not have with an error naming the repository and the tag or rev. | core | — |
| D-VAL-25 | A word a document writes resolves to one rev of its plugin, as D-PLUG-8 says. | core | `rules.cue` |
| D-VAL-26 | Every `${NAME}` in a path, a download URL or an `env` value is a `var` of its candy or a name charly supplies (D-SCH-7), and the path it gives is absolute. | candy | — |
| D-VAL-27 | A skill's file exists: for every `skill:` node, an agent definition included, whose `owner:` candy a stack composes, the file at its `location` exists under the repository root of the document that defines the node, no two skills a stack composes share a moniker, nor two of its agent definitions, and every file under the `references/` directory beside it is a `<stem>.md` file. The file of any `skill:` node, whether or not a stack composes its owner, carries the moniker as `name`, a `#Name`, in its frontmatter where the file exists, and the `location` of every one ends in its moniker: `<moniker>/SKILL.md`, or `<moniker>.md` for an agent definition. So a rule knows another node's moniker from its `location` and opens no file of it. The error names the node and its owner, and for a shared moniker both nodes and their owners. The `skill` kind checks it from the nodes of its kind and the stacks core gives its `validate` (D-ROLE-8). | skill | — |
| D-VAL-28 | Each family of a marketplace installs as its own `bundle`; the error names the families that share one. | marketplace | `rules.cue` |
| D-VAL-29 | Within one project, each skill of a `family` has its own moniker among the family's skills, and each agent definition among its agent definitions; the error names both nodes. The `skill` kind checks it from the nodes of its kind that core gives its `validate` (D-ROLE-8). Two projects of a load, such as one repository at two revs (D-REF-6), may each have a skill with the same family and moniker: what holds for two skills of one stack is D-VAL-27's to say, and for two of one corpus D-KIND-7's. | skill | — |
| D-VAL-31 | A `get` of the `grant` store is answered for a realized deployment from the items its driver granted (D-DEP-5), and for a deployment that is not realized — never realized, or `absent` — with the report of the preflight `grant` of the driver D-DRV-1 selects, which has no effect and takes no lease (D-HW-1); one of a box or a candy is `denied`. Of the needs and uses of the deployment (D-CAP-6), each that the driver's answer holds no item for is an `unbound` entry when it is a use and an `unmet` entry when it is a need. A deployment whose subsystem lists no `grant` method (a volume, §4.2) is answered with an empty report: nothing is granted to it. | core | — |
| D-VAL-32 | A deployment's need of an applied type (D-CAP-9) that its driver's row omits under `bind`, and a need of a `network` that the rows of the two drivers do not allow to be shared, are unmet needs, and a node that provides `network` on a row that omits `network` is a refused provide; core refuses each after `bind` and before `admit`, an unmet need with the error D-CAP-3 names for an unbound need and a refused provide with an error naming the node, the type and the row. | core | — |
| D-VAL-33 | A `run:` step or a `file:` entry writes a `scope` or names an account, never both: one that writes `scope` writes no `run_as` and no `owner` (D-IR-8); the error names the node and the step or the file. | core | `rules.cue` |

The other requirements that need the whole load are stated where their concept lives and checked
by core: a name defined twice (§11.2 rule 2), a word the registry lacks (D-PLUG-4), a
declared plugin that nothing uses (D-PLUG-6), a registry key with two owners (D-ROLE-4), and a non-first-party kind without its
namespace (D-KIND-1). None of them can be shown by a single example document.

| ID | Requirement | Owner |
|---|---|---|
| D-LOAD-1 | §11–§12 are the only way a project is read. | core |
| D-LOAD-2 | Field-versus-node classification uses only the schema. | core |
| D-LOAD-3 | Validation is the composed CUE pass plus §12.4; every load validates every step. | core |
| D-LOAD-4 | A load result is a store entry keyed by the digests of all documents, imports and schemas, of every file that a rule of the load reads (D-VAL-27), and the revs of the plugins of its plugin closure and of the built-in plugins it uses. | core |
| D-LOAD-5 | Every key-tagged union (S4) is resolved by dispatch on the tag keys the author wrote — a node by its kind key, an inner node by its kind key within what its parent's kind row admits, a step by its intent and a check by its verb, a file by its effect — and unified only with the alternative they select. No tag (where the table has no default), or two tags, is reported as "exactly one of: <tags>" at its `file:line`; the loader never reports the failures of alternatives the author did not choose. | core |
| D-LOAD-6 | A **namespace** is a key of the `import:` map of its project's root document. A reference resolves in the project whose document writes it, whichever document that is, as D-REF-1 and D-REF-2 say; the Read stage establishes the namespace table first. | core |
| D-LOAD-7 | An entry of `discover:` names a directory of the project, by its path from the project root. Every `charly.yml` in it or below it, at any depth, is one document of the project, however many entries reach it; a symbolic link is not followed. A directory other than the project root whose own `charly.yml` has `repo:` is the root of another project, and nothing in or below it is read. An entry that reaches no document is an error naming it. | core |

---

# Part III — What authors write

## 14. The model

| Concept | Written as | Definition |
|---|---|---|
| candy | a node with no kind key | content: packages, files, services, environment, steps, capabilities |
| source | `source:` node | an external starting point: one origin plus the `os` it provides |
| box | a candy with `from:` | a stack: the `from:` chain, then `require:`d candies, inner candies and own fields |
| artifact | produced, never written | a box's built form: image or disk (§14.2) |
| deployment | `pod:`, `vm:`, `kubernetes:` or `local:` node | a box or source brought to life (`pod`, `vm`), a cluster (`kubernetes`), or candies applied to a host (`local`) |
| capture | a box whose `from:` names a deployment | the deployment's state after its runtime checks pass |
| IR | compiled, never written | the ordered actions a stack compiles to (§14.4) |

### 14.1 `from:`

`from:` names the starting point of a stack, by one node name.

<!-- schema: _deploymentKindWord -->
| Node | `from:` names | Meaning |
|---|---|---|
| box | a source, a box, or a `pod` or `vm` | start the stack there; from a deployment it is a capture |
| `pod`, `vm` | a box, a source, or another `pod` or `vm` | run that box's artifact (a candy without `from:` has no starting point and is not admissible, D-VAL-2); from a deployment it is an **instance** of it (§17.1) |
| `kubernetes` | a created `kubernetes` node (an instance, D-DEP-9; an instance of a connected cluster is an error, D-VAL-21) | a cluster created or connected where it is written |
| `local` | — | candies are applied to a host |
| `agent` | a box or a source | an agent workload: deployed, started, stopped and observed like any other (§17.1) |
| `volume` | a source, a box or a `volume` (optional) | the content the volume starts with: an artifact, a box's content at the mount's path, or a clone; without `from:` it starts empty (D-VOL-7) |

### 14.2 One box, every form

A box is target-neutral; the deployment decides which form is built. The `os` of the stack's
source owns every conversion.

<!-- schema: keys(#SourceAlt) -->
| Origin of the stack's source | Image form (`pod`, workloads) | Disk form (`vm`) |
|---|---|---|
| `oci`, `bootstrap` | the IR applied on the image | the image plus the os's boot content, converted to a disk |
| `disk`, `iso` | the root filesystem exported from the disk, plus the IR | the disk (an `iso` installed first), the IR applied in a disposable build VM |
| a capture of a pod deployment | the committed image | as `oci` |
| a capture of a vm deployment | as `disk` | the captured disk |

A hypervisor driver (§17.6) decides how the disk form boots: `libvirt` and `qemu` boot the disk with
its bootloader, and `krun` boots the image form itself, so a `vm` on `krun` consumes an image. The form a
deployment needs is therefore a property of its driver row, never of its document.

| ID | Requirement | Owner |
|---|---|---|
| D-FORM-1 | Every `os` gives a box its image; one that states `boot` gives it a disk too. Core checks that this includes the form the deployment's driver row declares (D-FORM-3, D-VAL-6). | box |
| D-FORM-2 | Every artifact that `build` makes is content-addressed by the digest of its input, which holds everything the artifact is made of (D-LAW-7): its start artifact, its IR, its form, the values of its `os` and of the init its `os` names for that form, and the box's `entrypoint` and labels (D-CANDY-8). `build` reads nothing else that changes the artifact. | box |
| D-FORM-3 | The form a deployment consumes is the one its driver row declares (D-DRV-3): a disk or an image. A box is never written per driver. | core |

### 14.3 Realizing: one function

```
build(start artifact, IR, form, …)         → artifact         (kind:candy, `plugin-candy`)
grant(node, needs and uses)                → granted items    (the deployment's driver)
bind(need or use, its provide if any)      → binding          (the capability type's owner)
admit(node, artifact | IR, parent, volume places, bindings) → revision       (the deployment's driver)
realize(node, artifact | IR, parent, volume places, bindings) → running venue, or a volume's place (the deployment's driver)
activate(node, revision)                   → active revision  (the deployment's driver)
capture(deployment, scope)                 → artifact         (the deployment's driver)
restore(deployment, artifact)              → running venue    (the deployment's driver)
```

- **build** gets everything the artifact is made of (D-FORM-2), and applies the IR on the start artifact in a disposable build environment of the form
  (an isolated filesystem for an image, a VM for a disk) and produces a store entry (M8). For
  the image form, the artifact is an OCI filesystem image. Its consumer requires the artifact's
  form and metadata, not a particular producer. A dependent build reads the store
  entry, never a public registry. A change to the `os` boot content restarts the guest it is
  applied in before anything further is applied, whether that guest is the disposable build
  environment of a disk or a running `vm` deployment an inner `local` node applies the IR to; no
  action asks for it;
- **grant**, **bind**, **admit**, **realize** and **activate** are one realization, in that order, for a
  deployment's first realization and for every later one (`charly update`) alike. `grant` grants the
  host capabilities its needs and uses ask for (§9.1), and an ungrantable need stops it before any effect
  (D-HW-3). `bind` returns the binding of each need and use that has one (D-CAP-4) and
  has no effect on the deployment; core records each binding in the deployment's state (D-CAP-4). `admit` validates what the realization would run — the node, its artifact or IR, its parent
  venue, the places of the volumes it mounts (D-VOL-8), its bindings and the selected driver, the one input `admit` and `realize` both receive — without any effect, and
  returns its **revision**, the digest of that input (D-LAW-7), with diagnostics: an error diagnostic
  stops the realization before any effect. `realize` then brings that same input to life, and
  `activate` makes its revision the deployment's active one once its `ready` checks pass (§16.5).
  `status` reports the active `revision`, and the `admitted` one while it is not yet active; `commit`
  records the deployment's state at a revision. A driver that leaves `admit` and `activate` out of
  `describe` (D-ROLE-1) realizes in one step, and core records as its revision the digest of the input
  it realized. Core's stage sequencer alone calls `grant`, `bind`, `admit` and `activate`, and `unbind` when D-CAP-4 says (D-ROLE-7);
- **realize** brings a deployment to life from an artifact (`pod`, `vm`), or applies the IR live
  through the parent's venue (`local`, and inner `local` nodes of a running
  deployment); a nested deployment receives its parent's venue. A `kubernetes` cluster's
  workloads are its inner `pod` and `vm` nodes, realized the same way in the cluster's venue, so
  every deployment kind and form consumes the one IR;

- **capture** takes a deployment's state as an artifact (a container commit, or a copy-on-write
  disk state), and with scope `process` its running processes too (D-CAPTURE-4);
- **restore** returns a deployment to a capture it took, in place (D-CAPTURE-5).

The stage sequencer in core runs these methods for every command, in reference order, under the
deployment lock (D-DEP-4); no command has a private path.

### 14.4 The IR

<!-- schema: keys(#ActionAlt) -->
| Action | Produced by | Scope |
|---|---|---|
| `package` | `package:` (OS manager, or a `<manager>:` prefix, §3.1), with a manager package's own `config` (`#Opaque`, D-IR-6) | system |
| `package_repo` | `package_repo:` | system |
| `file` | `file:` (a map keyed by absolute path, D-SCH-7, one effect per entry) | system, user, or the account `owner` names (D-IR-8) |
| `service` | `service:` (a map keyed by service name) | system or user |
| `user` | `user:` (a map keyed by user name) | system |
| `env` | `provide: env`, `path_append:` | user |
| `command` | a `run:` step | system, user, or the account `run_as` names (D-IR-8) |

| ID | Requirement | Owner |
|---|---|---|
| D-IR-1 | The IR is the only representation of what gets installed: it is compiled once from a stack and consumed unchanged by every deployment kind and form — the image form a `pod` runs, the disk or image form a `vm`'s driver row declares (D-FORM-3), the live host of a `local` node, and the inner `pod` and `vm` of a `kubernetes` cluster; no deployment kind or form has its own action or step vocabulary, and build mode and apply mode consume the same IR. | spec |
| D-IR-2 | Every action is idempotent and declares its reverse (or that it has none); a `run:` step declares its idempotence with a `guard` (`creates` or `unless`). Teardown in apply mode replays recorded reverses. | spec |
| D-IR-3 | Every action has golden tests: IR in; rendered build fragment and applied effect out. | spec |
| D-IR-4 | A `file:` entry has exactly one effect — `content`, `copy`, `dir`, `link`, `download` or `extract` — and a `download` or `extract` that carries a `sha256` is verified against it, and one that carries none resolves as D-STORE-5 says. | spec |
| D-IR-5 | A foreign system enters the IR only as a **manager word** (`_managerWord`), a **venue** (`#VenueAlt`) or a **deployment kind**, and its own command line never becomes charly vocabulary: no foreign subcommand, flag or chart-CLI string is an authored field, a verb word or an intent (§2). | spec |
| D-IR-6 | An action for a manager that declares a config carries it as its `config` (`#Opaque`, S10), validated against the owning plugin's schema at **authoring** time, never at execution. | spec |
| D-IR-7 | A manager word's **work is done at its time**: a build-time manager's package is built by a `builder` node, so a `build_with` key must be a build-time manager (`#BuildManager`); an apply-time manager's package is applied by the deployment's driver, in its `realize`. A body may **declare** a package of any manager. One whose manager no plugin serves, or that is build-time and has no `builder` node in the load, is a load error naming the node, the package and the manager. | spec |
| D-IR-8 | **Which account a step runs as, and whose a file is.** A `run:` step and a `file:` entry take `scope:`. With `user`, the step runs as the venue's user, the one `${USER}` names (D-SCH-7): the box's user in a box, and on a host the user charly runs or connects as (D-HW-10). The file is that user's, and so is every directory created for it. With `system`, the step runs as root and the file is root's. Instead of `scope:`, a step names an account with `run_as` and a file with `owner` (D-VAL-33). A candy's `run:` step or file that writes no `scope` and names no account is `system`. Every other command that runs in a venue and names no account, such as a check, a `run:` step of a deployment or a pipeline, or a `command` pull, runs as the venue's user. The missing directories above a file that is `system` or has an `owner` are created as root's. An image build and a live install follow this one rule. In the IR, an account named by `run_as` or `owner` takes precedence over the action's `scope`. Root is the venue's root and makes no deployment privileged (D-HW-10). | spec |
| D-IR-9 | **A copied file is its content.** When core compiles a stack, it reads every file the stack copies from a repository — the one a `copy` names (D-SCH-7), and each file of a `skill:` node the stack composes, its `references/` included (the heading *Kinds and directives*) — and puts its content in the store (D-STORE-3). The `file` action holds the digest of that content as its `copy`, never a path, and a plugin that applies the IR gets the content by that digest (the heading *The host service*). So the IR is complete without the repository, and a changed file changes the digest of the IR (D-FORM-2). It is an error, naming the node and the path, when no file is there, when a directory is, and when a symbolic link leads out of the repository. | core |

### 14.5 Defaults

A **default** is what applies where nothing more specific names a value, and it is written `default`
and nothing else. The one primitive takes the forms below, with one meaning:

| Form | Written on | Its content |
|---|---|---|
| value | a `use:` entry, a pipeline parameter, a command argument | a value of the entry's own type |
| selection | the owner of a named set (a subsystem's drivers) | one key of that set |
| node | a candy or box, a `kubernetes` cluster, a document | a partial of the fields a `pod` or `vm` writes, in their shape (`#NodeDefault`); a document's adds `image_registry`, where its boxes are published (`#DocumentDefault`, D-CANDY-10) |

Inside any map of named entries — `publish:`, `mount:` — the key `default` is the entry default: its
fields apply to every entry that does not name them, and, in a map the schema marks as covering a
declaration, to every declared entry as well: `publish:` covers the endpoints the composed stack
provides (§8.2), `mount:` the mount points its candies declare (D-VOL-1). A declared entry the map
does not itself name is created carrying the entry default's fields alone, and the declaration
supplies what the entry does not — an endpoint's `port`, a mount point's `path` (D-DEF-6). The
schema's own default of a `pod` or `vm` `mount:` is `{default: {}}`, so every declared mount point is
mounted unless a deployment clears its entry with `null`; `publish:` has no such default, because
publishing opens a port and mounting does not. The
marking is schema data, read by the one resolver (D-DEF-3), so the resolver names no kind, verb or
capability word (D-CORE-2). `default` is therefore never a user's name.

A deployment's value for a field is resolved once, before any plugin sees it (D-DEF-3), most specific first: a command-line
flag or environment override; the deployment's own field; the `default:` of the nodes it is written in,
nearest first (a cluster for its workloads); its `from:` origin — a box's `default:`, or for an instance
the deployment it is `from:` (D-DEP-9); the `default:` of the candies the box composes, nearest first;
the local document's `default:`; the project document's `default:`; and last the schema's own default.
Maps merge per key, lists of named entries per name, and any other value is replaced; an explicit
`null` clears what a less specific step supplied.

<!-- example: defaults uses-context owner=core -->
```yaml
def-web-box:
    description: A web server whose deployments publish its page by default.
    from: arch.arch-image
    provide:
        endpoint:
            page: {port: 8080, protocol: http}
    mount:
        cache: {path: /var/cache/web}
    default:
        publish:
            default: {}
def-web:
    pod:
        description: A deployment that takes every default and pins nothing.
        from: def-web-box
def-web-private:
    pod:
        description: The same page without its cache, on no port of the host.
        from: def-web-box
        publish: null
        mount: {cache: null}
```

| ID | Requirement | Owner |
|---|---|---|
| D-DEF-1 | A default is written `default`, and only so: no `<word>_default`, `default_<word>`, `defaults` block, boolean default flag or positional default exists. It reaches every schema and protocol shape, authored or not: a `defaults` map, a `has_default` flag beside a `default`, and a `default` word in a closed set standing for the absent value are each that same forbidden spelling, and the absent field is the default. A foreign system's own notion that only shares the word — git's default branch — is not a default, and is named for what it is (D-NAME-3). | core |
| D-DEF-2 | A node `default:` is a `#NodeDefault`: a partial of the fields a `pod` or `vm` writes; a document's is a `#DocumentDefault`, which adds the one document-level host-bound value, `image_registry` (D-CANDY-10). It never defaults identity or authorization — `from`, `connect`, `disposable`, `preemptible`, `ephemeral` — and a value the governed node cannot write itself is a policy of its owner, never a default. A box's own fields — its platform, user, tag, candies — are never defaulted: a repository shares them through a base box or candy its boxes compose (`from:`, `require:`), never through a document `default:`. | core |
| D-DEF-3 | Every field is resolved in the order above, once, before any plugin sees the node; a plugin receives resolved values and keeps no precedence chain of its own. Resolution merges the node's own fields with each step's `default:` partial by the composed schema's shape — maps per key, lists of named entries per name, any other value replaced, an explicit `null` clearing (D-DEF-5) — and names no kind, verb or capability word (D-CORE-2). It is core's (D-LAW-3), not a behaviour of a kind. | core |
| D-DEF-4 | The key `default` in a map of named entries is that map's entry default; it is reserved, and no user name may be `default`. | core |
| D-DEF-5 | An explicit `null` clears the value a less specific step supplied, the schema's own default included, for any field and any entry of a map. No shape names it: core takes it out before it checks a node against the schema. At any other key, an inner node's included, it is an error; what an `#Opaque` value holds stays as written. | core |
| D-DEF-6 | An entry default expands over the declarations its map covers (§14.5): every declared name the map does not itself name becomes an entry carrying the default's fields alone. The covered set is schema data — the field's cover marking (S9) — so the expansion is part of that resolution (D-DEF-3), changes no field's precedence, and adds no second merge. One rule serves every map and every declaration kind; a map the schema does not mark covers nothing and keeps its own entries alone. | core |

## 15. Kinds and directives

<!-- schema: _kindWord -->
| Kind | What it is |
|---|---|
| *(no key)* | candy; a box when it has `from:` (registry key `kind:candy`, reserved) |
| `source` | an external starting point (§16.3) |
| `os` | an operating system (§16.4) |
| `pod` | a container deployment, driven by the configured container engine |
| `vm` | a virtual machine deployment |
| `local` | candies applied to a host |
| `kubernetes` | a cluster, created or existing |
| `volume` | a volume: a named store of bytes with its own lifecycle, mounted by deployments (§17.8) |
| `init` | an init system's service rendering |
| `builder` | a builder: bootstraps a root filesystem or builds a language manager's packages |
| `harness` | an AI CLI invocation used by `harness_run`/`harness_check` |
| `pipeline` | the one workflow kind: a named set of stages run in the host venue (§15.1) |
| `skill`, `hook`, `marketplace`, `doc` | harness and documentation inputs |

Directives: `repo`, `plugin`, `import`, `discover`, `default`; the local document also takes `driver`, `resource`, `local_install`, `section`, `port_range`.

| ID | Requirement | Owner |
|---|---|---|
| D-KIND-1 | The table above is the complete first-party kind set; `candy` is never a kind word. Any other kind is a word of a non-first-party plugin (D-PLUG-7), which D-KIND-4 keeps from shadowing a first-party one. | core |
| D-KIND-2 | Vocabulary data — operating systems, inits, builders — is nodes in the repositories that own it, each piece with exactly one owning node. | org |
| D-KIND-3 | Every node has `description:`. A node's key is only its name, its identity; prose never goes into a key. A step is the inverse: its intent value is its description and `id:` its identity. | spec |
| D-KIND-4 | A namespace is never a kind word or a directive (`#Namespace`), so the namespace table and the kind set stay disjoint (D-VAL-4) and a plugin's kind can never shadow a first-party one. | spec |
| D-KIND-5 | Every first-party kind and verb has a typed definition in `DESIGN.cue`; `#Opaque` appears only at S10 sites (the heading *The schema patterns*) and, in `spec`, as the placeholder of a shape core composes (D-SCH-12). | spec |
| D-KIND-6 | A documentation node's monikers, file paths and corpus metadata are authored, never derived: a skill's or a hook's `location`, a skill's or an agent definition's moniker in its file's frontmatter, a marketplace family's `bundle`, and the marketplace's `caption`, `imprint`, `keeper`, `codebase`, `homepage` and `license`. None is derived from a node's key or a fixed path, so none is a foreign name (D-NEST-4). | doc |
| D-KIND-7 | **What a marketplace publishes.** The corpus of a marketplace is every `skill:` node of the project that holds the marketplace node and of the projects that project's own `import:` names, each in the `family` it names. A project that only an imported project imports adds nothing, so an imported repository is published only at a rev that this `import:` names, whichever other revs the load holds (D-REF-6). When two skills of the corpus, or two of its agent definitions, share a family and a moniker, `charly marketplace generate` ends in an error naming both nodes and writes nothing. Where the two stand in different projects, that alone is no error of the load (D-VAL-29). | marketplace |
| D-KIND-8 | **What a documentation site shows.** `charly doc generate <directory>` writes the generated pages of a site below that directory. It shows the call's project, those of its imports that a marketplace publishes from (D-KIND-7), and every command of the call. The `doc` nodes of the call's project name in `projection` the reference pages. Those of all these projects name the files of the other pages: `landing` the home page, and each entry of `document` a page of that name. Two files for one page are an error naming both nodes, and so is a page in whose place a file stands that the command did not generate; after an error it has changed nothing. It removes the generated pages that it no longer makes, and changes no other file. | doc |

The documentation kinds, each typed. A documentation node's monikers, file paths and corpus metadata are authored, never derived from a node's key or a fixed path (D-KIND-6):
- **The node key** is the node's identity in its project, what a reference names (D-KIND-3).
- **`location`** is the repository-relative path of the node's file: a skill's `SKILL.md`, with its `references/` files beside it, an agent definition's file when `agent:` is set, or a hook's script. The file's text is never written in the node, and a hook's script is emitted as it stands, with its `mode`: the node never names the script's language, which is the file's own.
- **A skill's or an agent definition's moniker** is the `name` field of its file's frontmatter, and the author gives the skill's directory, or the agent definition's file, the same name (D-VAL-27). A harness reaches a skill as `/<bundle>:<moniker>`, and an agent definition by its moniker among its bundle's agent definitions, apart from the skills.
- **The marketplace node** carries what its corpus says about itself, and each family's `bundle`. Its **corpus** is what D-KIND-7 says.

A skill's file is content of the stack that composes the candy its `owner:` names: the file and its `references/` files compile to `file:` actions that copy them into the skill tree of each harness service the stack composes (its `skill_dir`), as `<skill_dir>/<moniker>/SKILL.md` with its `references/` beside it, an agent definition's file into each such service's `agent_dir` as `<agent_dir>/<moniker>.md`, and the skill is carried in the stack's `skill` label (§16.6). Where a stack composes the owner and the file does not exist at its `location`, that is a validation error naming the node and its owner (D-VAL-27). Whether a shared `/<bundle>:<moniker>` is an error is said by D-VAL-28, D-VAL-29 and D-KIND-7:

<!-- example: typed-kinds uses-context owner=spec -->
```yaml
deploy-skill:
    skill:
        description: How to bring a box to life with `charly deploy add`.
        location: .agents/skills/deploy/SKILL.md
        family: core
        trigger: [charly deploy add]
        owner: charly

guard-push:
    hook:
        description: Refuses a force-push before it reaches the remote.
        location: .agents/hooks/guard-push.sh
        event: pre_tool_use
        matcher: Bash
        when: {contains: "git push"}
        mode: "0755"

run-helper:
    hook:
        description: A helper script the harness never calls; a command runs it by path.
        location: .agents/hooks/run-helper.sh
        event: pre_tool_use
        matcher: Bash
        mode: "0755"
        wire: false

site:
    doc:
        description: The generated half of the documentation site.
        projection: [registry, recipe]
        landing: README.md
        document: {soul: SOUL.md}

opencharly:
    marketplace:
        description: The skill corpus published to the agent harnesses.
        caption: OpenCharly
        imprint: opencharly-marketplace
        keeper: aitrawog
        codebase: opencharly/marketplace
        homepage: https://github.com/opencharly/charly
        license: MIT
        settings:
            enabled_family: [core, build]
        family:
            core:
                bundle: charly-core
                caption: OpenCharly Core
                description: "Bring boxes to life."
                keyword: [deploy]
                mcp_server:
                    charly: {command: charly, arg: [mcp, serve]}

```

### 15.1 Workflows

`pipeline` is the one workflow kind. A routine of the host — a repository's verification, a release,
an agent-driven evaluation — is a pipeline; a routine with one step list is a pipeline of one stage.
`charly pipeline run <name>` runs one, and it is the one runner a declared `schedule:` fires: a
`cron:` an author writes starts that same run, never a second runner or engine. Installing, listing
and removing the schedule, and firing it before its time, are `charly pipeline schedule …` — CLI
maintenance over a pipeline the project declares, never an authored word.

<!-- example: workflow uses-context owner=pipeline -->
```yaml
nightly:
    pipeline:
        description: The nightly gate, every deployment checked, two at a time.
        schedule: {cron: "0 3 * * *"}
        stage:
            checks:
                deployment: [web-shell-pod, web-shell-vm]
                concurrency: 2

reviewer:
    harness:
        description: The review harness, a coding agent's command line.
        argv: [claude, --print]
        tool: [git, gh]
        permission: bounded
        prompt_via: file
        version_command: [claude, --version]
        timeout: 25m
        env: {CLAUDE_NO_UPDATE: "1"}
        working_dir: $CHARLY_CACHE_HOME/review
        output_format: stream-json
        progress: {interval: 30s, no_improvement: 10m}
        need:
            env: {ANTHROPIC_API_KEY: {}}

verify:
    pipeline:
        description: The repository's verification, as a pipeline of one stage.
        stage:
            tree:
                step:
                    - check: the working tree is clean
                      command: git diff --quiet

release:
    pipeline:
        description: Verify, check every deployment two at a time, review, then ask before publishing.
        need:
            parameter: {tag: {description: "The release to publish."}}
        use:
            parameter: {deployment: {description: "The deployments to check, one per line.", default: web-shell-pod}}
        stage:
            verify:
                pipeline: verify
            deployment:
                after: [verify]
                lane: {over: deployment}
                concurrency: 2
                step:
                    - check: the deployment passes its checks live
                      command: charly check live "$LANE_ITEM"
            review:
                after: [deployment]
                step:
                    - harness_run: the reviewer drafts the release note
                      harness: reviewer
                      skill: [release-notes]
                      tool: [git, gh]
                      turn: 12
                      cache: {path: $CHARLY_CACHE_HOME/review-cache, key: sha, field: commit}
                      checkout: [opencharly/charly]
                      output: {summary: {}}
                    - harness_check: the change is ready to publish
                      harness: reviewer
            publish:
                after: [review]
                timeout: 24h
                ask:
                    prompt: Publish this release?
                    answer:
                        expect: {equals: "yes"}
                        unanswered: refused
            announce:
                after: [publish]
                step:
                    - run: the release is announced
                      command: ./announce.sh
                      guard: {creates: /tmp/release-announced}
```

A loop is a stage repeated under `retry:` (D-FLOW-2), and it needs no word of its own. An agent
that works until a candy's checks pass is a pipeline whose one stage runs a round — a `harness_run`
step that changes the tree, then a `candy:` stage that checks the candy on its check instances
(D-CHK-3) — and repeats the round until the checks pass or the tries stall. Each round reads what
the previous one left failing from `RETRY_RESULT`, and is judged by the checks the run started
with. The same bound ends any repetition whose tries make measurable progress, an agent's or not:
a set of deployments re-checked while each try passes more of their checks.

<!-- example: workflow-rounds uses-context owner=pipeline -->
```yaml
coder:
    harness:
        description: The repair harness, a coding agent that edits the working tree.
        argv: [claude, --print]
        tool: [git]
        permission: bounded
        version_command: [claude, --version]
        timeout: 30m
        progress: {interval: 5m, no_improvement: 30m}
        need:
            env: {ANTHROPIC_API_KEY: {}}

shell-search-repair:
    pipeline:
        description: The coder edits the tree until shell-search passes on its check instances, or three rounds in a row pass no more of its checks.
        stage:
            round:
                pipeline: shell-search-round
                retry: {stall: 3}

shell-search-round:
    pipeline:
        description: One round — the coder edits the tree, then shell-search is checked on its check instances.
        stage:
            edit:
                step:
                    - harness_run: make the checks that RETRY_RESULT lists as failed pass, by changing the candy's content and never its checks
                      harness: coder
            score:
                after: [edit]
                candy: [shell-search]

slow-start:
    pipeline:
        description: Re-check two deployments while each try passes more of their checks, and stop once two tries in a row pass no more.
        stage:
            converge:
                deployment: [web-shell-pod, web-shell-vm]
                retry: {stall: 2, interval: 30s}
```

| ID | Requirement | Owner |
|---|---|---|
| D-FLOW-1 | A pipeline is a named set of stages run in the host venue, ordered by `after:`, which names other stages of it and forms no cycle; a stage starts as soon as those are over, so stages that wait for nothing run together; `lane:` and `when:` name its parameters. A stage does exactly one thing (`#StageAlt`) — runs steps, runs another pipeline, realizes deployments and runs their checks, checks candies on their check instances (D-CHK-3), or asks the project's keeper — and may run once per item of the list a parameter holds (`lane:`), with at most `concurrency:` lanes, deployments or candies at once. A stage's steps observe the host venue, so their checks are deployment checks (§16.5). A pipeline's parameters are its needs and uses (§8), and a step reads each as an environment variable, named as D-SEC-2 says. A stage's condition is a matcher per parameter (`when:`), never an expression, and a stage whose condition does not match is skipped, which is no failure: it is over, as if it had passed. Where a step fails, no later `run:` or `harness_run:` of its lane starts, or of its stage when that has no lanes, because it may build on what failed, and the later `check:` and `harness_check:` steps still run and count (D-FLOW-2). A step whose call ends in an error and not in a verdict (D-PROTO-7) is a failed step, and neither its stage nor a stage around it gets a further try (D-FLOW-2). A stage's `timeout:` bounds all its lanes and tries together: when it ends, nothing more of the stage starts, what still runs is cancelled (D-PROTO-8) and the stage fails, whatever an inner pipeline makes of it; only a stage that is itself an ask takes its `unanswered:` outcome instead (D-FLOW-3). A failed step, lane, deployment or candy fails the stage, and the other lanes, deployments and candies still run, those not yet started included. A `pipeline:` stage fails when the run of that pipeline fails. What follows a stage whose last try failed is its `on_error:`, which acts on the run of the pipeline that names the stage: with `fail` the run fails and starts no other stage, which it reports as not started, and the stages that have started run to their own end, their tries included, except an ask that waits (D-FLOW-3); with `continue` the run fails too, and goes on as if the stage had passed; with `skip` the failure is reported and does not fail the run, which goes on as if the stage had been skipped. A gate over deployments, an agent loop over a run and an approval are stages, never fields of their own. That one runner is what a declared `schedule:` fires: a due `cron:` starts `charly pipeline run <name>`, never a second runner or engine, and maintaining the schedule is CLI maintenance. An ask is a stage whose answer is part of the flow (D-FLOW-3). | pipeline |
| D-FLOW-2 | A stage's `retry:` (`#Retry`) is the only repetition of a stage: it re-runs the stage while the stage fails, until a deadline (`until:`), for a declared, bounded count (`attempt:`), or until the tries **stall** (`stall:`) — that many tries in a row whose **score**, the number of checks the try passed, beats no earlier try's. A score never exceeds the number of checks the stage runs, so a stall bounds every repetition that declares it. Each try after the first is given the previous try's verdicts — every check it ran, by `id`, and whether it passed — in the file `RETRY_RESULT` names, as a lane's step reads its item as `LANE_ITEM`. A try realizes from the tree as it stands when the try starts and is judged by the checks the run loaded when it started, so no try changes the checks that judge it. The stage's result is its last try's. A repetition never repeats a failed plugin call (D-PROTO-7) and is never blind (D-LAW-5). | pipeline |
| D-FLOW-3 | An ask is answered. `#StageAsk` carries an answer channel (`#Answer`): the response contract (`expect:`, a matcher, D-VERB-3) a response must satisfy to be `granted`, and the outcome that applies when nobody answers (`unanswered:`, `refused` by default). While an ask waits the run is `paused`: the stages that do not wait for the ask still start and end, and when an `on_error: fail` ends the run, or the run of a pipeline around it, or the `timeout:` of a stage around it ends, the ask settles on `cancelled`. `charly pipeline resume <name>` answers it and, where more than one ask waits, names the one it answers by the stages that lead to it from the pipeline the run was started for, each with its `LANE_ITEM` where it has lanes. It is given a response or one of the words `refused` and `cancelled`, which are never a response: a response that satisfies `expect:`, or any where there is none, settles the ask on `granted`, which carries the run on; one that does not is an error of the command naming `expect:`, and the ask waits on; a word settles the ask on itself, which fails the stage under its `on_error:`. `paused` is a state, never a `transition` target, because a run is paused by asking and resumes by answering; `resume` answers a gate and is never a step verb (D-VERB-1). | pipeline |

## 16. Candies, boxes, sources and operating systems

### 16.1 The candy body

<!-- schema: #Candy #BoxFields -->
| Field | Meaning |
|---|---|
| `description` | what the candy is and what its steps prove (required) |
| `from` | boxes only: the starting point (§14.1) |
| `step` | the candy's steps |
| `on` | the entries its checks run on — boxes, `pod`, `vm` and created `kubernetes` nodes, or `host` — each realized as a check instance by `charly check run` (D-CHK-1) |
| `require` | candies this one is built from, by reference: each a whole concern with its own packages, files, services, per-OS names and checks (D-CANDY-2) |
| `need` | capabilities that MUST be set (§8); a `parameter` it needs is a bounded choice (D-SCH-9) |
| `use` | capabilities that CAN be set (§8); a `parameter` it uses is a bounded choice with a default |
| `provide` | capabilities it sets (§8), among them `env` for its own content and the parameters of the candy it is `from:` |
| `package` | the packages this candy installs itself, a list of names (`#PackageSet`): an OS package name, or a `<manager>:<locator>`; a manager package with config is written `{name, config}` (D-IR-6); on a plugin candy, the OS packages the plugin needs in order to run (D-CANDY-6) |
| `os_override` | the same content fields (`#Content`) per `os` family or `os` node name; which keys match, and how, is said by D-SRC-2 |
| `file` | files by absolute path (D-SCH-7), one effect each |
| `package_repo` | package repositories by name |
| `path_append` | directories appended to `PATH`, after what it holds |
| `var` | a candy's declared variables, `NAME` (an uppercase identifier) to value; a `${NAME}` in a step, a path or a download URL is substituted from `var` ∪ the names charly supplies (D-SCH-7), and the same map rides the candy's metadata so a check instance's runner can supply it |
| `service` | services by name |
| `user` | users by name |
| `mount` | mount points by name, each with its guest `path`, the `lease` mode a writer takes, whether this box writes it, and how its volume is filled (`pull`) (D-VOL-1) |
| `export` | files a deployment hands back to the host that runs charly, by name |
| `alias` | names a host may install for commands of a deployment of the box, by name (D-CANDY-12) |
| `module` | makes the candy a plugin (§4.1) |
| `packaging` | native-package metadata for charly's own packages, owned by `plugin-release-package`. It declares only the packages core needs, and one `variant` per package of the family, whose `plugin` and `depend` are those of D-CANDY-6 |
| `default` | what applies to the deployments made from a box that composes this candy, where they name nothing (§14.5) |
| `platform` | boxes only: target platforms |
| `build_with` | boxes only: the `builder` node that builds each build-time manager's packages, when the project has more than one for that manager |
| `entrypoint` | boxes only: the image entrypoint |
| `tag` | boxes only: the image tag |
| `capture` | boxes only, on a capture: `filesystem` or `process` (D-CAPTURE-4) |

#### `package:` or `require:`

Both put software into a box, at different sizes, and each has one job:

- **`package:` installs packages and nothing else** — a list of names the package manager installs.
  It is right when installing the package is the whole concern: one name on every operating system
  the candy targets, no file, service or user of its own, and no other node that needs the same.
- **`require:` composes another candy**, and with it everything that candy carries — its packages,
  files, services and users, its per-OS names under `os_override:`, and its checks. It is right as
  soon as the concern is more than a package name (it brings configuration, a service, or a name that
  differs between operating systems), or when more than one node needs it, so it is written once.

A concern starts as a `package:` line and becomes a candy the moment a second node, a file, a service
or a per-OS name joins it; a candy is never restated as the packages it installs (D-CANDY-2).

<!-- example: require-or-package uses-context owner=candy -->
```yaml
jq-tools:
    description: A box that needs jq and the shared SSH server.
    from: arch.arch-image
    package:
        - jq
    require:
        - devtool.sshd
```

`jq` is one package with one name everywhere, so the box names it. The SSH server is a package, its
configuration, a service and its checks, shared by many boxes, so it is a candy the box requires.

A candy whose application has a command line names it for the host:

<!-- example: host-alias uses-context owner=alias -->
```yaml
ollama-host:
    description: A model server whose command line is reachable from the host.
    from: arch.arch-image
    package: [ollama]
    alias:
        ollama: {}
        ollama-run: {command: ollama}
```

| ID | Requirement | Owner |
|---|---|---|
| D-CANDY-1 | The candy definition is the only gate on candy fields; fields marked "boxes only" are an error on a candy without `from:`. | candy |
| D-CANDY-2 | `require:` holds only candy references, and `package:` only package names: a concern that is more than a package to install is a candy, required by reference, never restated as packages. A box's stack is, in order: its `from:` chain, its `require:`d candies, its inner candies, its own fields. A candy enters a stack once, however many ways reach it: at the first place that order gives it, and after every candy it requires. Candies one list names follow each other as they are written. A candy the stack reaches at several revs enters at the rev of the import through which the box's own `require:` names it; when that names the candy at no rev or at more than one, or when the box's `from:` already carries it at another rev, that is a load error naming both paths. An inner candy (a keyless node inside the body) defines content in place and never has `from:`. | candy |
| D-CANDY-3 | A candy never names an init system: service strings and environment values are init-neutral (no `%`-specifiers). A service without `exec` is the one its name already has a definition for, from a package or a `file:` of the stack, which is where a setting only one init system knows belongs; an init that finds none is an error naming the service. One with `exec` is installed under its name too, so it takes the place of a package's service of that name, and never runs beside it. Two candies of a stack that give one name an `exec` are an error naming both. Every service a stack declares is switched on. The init comes from the `os` (D-SRC-2). | candy |
| D-CANDY-4 | An artifact's labels carry its stack's resolved checks, provides, needs and uses, so a pulled artifact can be checked without its project (§16.6). To deploy another project's box, `deploy add` takes it from its repository (D-REF-8). | candy |
| D-CANDY-5 | A candy has no authored version: its digest addresses its content, and its human-readable coordinate is its repository at a tag or a rev (D-REF-11). | candy |
| D-CANDY-6 | On a plugin candy (§4.1), `package:` and `os_override:` declare the OS packages the plugin needs in order to run, resolved against the `os` family of the host that runs it. That family is what the host's system says of itself: its own name, then the names of the systems it derives from, nearest first, and the first that is a key of the `os_override:` applies. The `packaging:` metadata that builds charly's own native packages declares only what core needs (`depend`). Each `variant` is one package of the family, and its packages are that `depend` plus the union of the `package:` of the plugins it ships beside the binary (`plugin`) and of the others it names (`depend`, such as a built-in plugin, which the binary carries, D-PLUG-11), never a transcribed list. Reporting and installing them on a host is D-STORE-9. | candy |
| D-CANDY-7 | Every capability type that §8's type tables define appears in the OCI label contract: a check of an artifact without its project knows what its stack needs, uses and provides from the labels alone. | spec |

### 16.2 Examples

The packaging of charly itself (D-CANDY-6). The variant keyed by the packaging `name` is the package `charly`, and `cloud` is `charly-cloud`, a lighter package for a cloud session. `charly` ships two on-demand plugins beside the binary, and both variants name the built-in plugins whose OS packages they bring. Each variant's packages are the format's `depend` plus the union of those plugins' own `package:`:

<!-- example: packaging-variant uses-context owner=release-package -->
```yaml
charly-packaging:
    description: The charly CLI and its native packages.
    packaging:
        name: charly
        format: [deb, rpm, pac]
        depend:
            deb: [git, ca-certificates]
            rpm: [git, ca-certificates]
        variant:
            charly: {plugin: [docker, qemu], depend: [doctor, clean, secret, vm]}
            cloud: {depend: [doctor, clean, secret]}
```

A candy, and a box built on the Arch source of the `arch` repository (imported as in §18.2):

<!-- example: manager-install owner=candy -->
```yaml
plugin:
    candy:   '@github.com/opencharly/plugin-candy:v2026.276.1100'
    check:   '@github.com/opencharly/plugin-check:v2026.276.1100'
    command: '@github.com/opencharly/plugin-command:v2026.276.1100'

labtools-charts:
    description: The charts the lab cluster installs, declared where content is declared.
    package:
        - name: "helm:labtools-charts/monitoring"
          config:
              release: web-pushgateway
              namespace: web
              version: 2.5.0
              wait: 5m
              values:
                  replicaCount: 2
    step:
        - check: the release is installed in its namespace
          command: helm list --namespace web --filter web-pushgateway
```

<!-- example: sized-runtime uses-context owner=core -->
```yaml
runtime-sizes:
    description: A runtime whose size is one of its declared choices.
    from: arch.arch-image
    need:
        parameter: {size: {one_of: [small, medium, large]}}
    package: [ripgrep]
    step:
        - check: the tools are present
          command: command -v ripgrep
```

<!-- example: sized-runtime-use uses-context owner=core -->
```yaml
web-tools:
    pod:
        description: The web tier's tool image, at the medium size.
        from: runtime-sizes
        provide:
            parameter: {size: {value: medium}}
```


<!-- example: agent-workload uses-context owner=agent -->
```yaml
review-agent:
    pod:
        description: A box that hosts one review agent.
        from: runtime-sizes
        provide:
            parameter: {size: {value: large}}
        need:
            harness: {review: {}}
            env: {ANTHROPIC_API_KEY: {}}
        reviewer:
            agent:
                description: The review agent itself.
                from: runtime-sizes
                config:
                    mode: {structured: {}}
                    model: {name: claude-sonnet-4-6, fallback: none}
                    tools: {policy: read_only}
```


<!-- example: venue-scope uses-context owner=core -->
```yaml
lab-app:
    kubernetes:
        description: An app in the lab cluster's own scope.
        connect: {kube: {context: lab}}
        web:
            pod:
                description: The app's workload in that cluster.
                from: arch.arch-image
        step:
            - check: the workload runs in the cluster's own scope
              kube: {pod: {namespace: lab-app}}
```

<!-- example: candy-and-box uses-context owner=candy -->
```yaml
redis:
    description: A Redis-compatible server on 127.0.0.1:6379 that answers PING.
    os_override:
        arch:
            package: [valkey]
        debian:
            package: [redis]
    file:
        /var/lib/redis: {dir: true, owner: redis}
    service:
        redis:
            exec: /usr/bin/redis-server --bind 127.0.0.1 --port 6379 --dir /var/lib/redis
            user: redis
    provide:
        endpoint: {redis: {port: 6379}}
    step:
        - check: redis answers PING
          phase: deployment
          command: redis-cli -p 6379 ping
          stdout: {equals: PONG}
          retry: {until: 30s}

motd-shell:
    description: An Arch shell with a login banner.
    from: arch.arch-image
    motd:
        description: Shows the shell's purpose at login.
        file:
            /etc/motd: {content: "motd-shell: an Arch shell"}
            /etc/issue: {copy: file/issue}
            ${HOME}/.hushlogin: {content: "", scope: user}
        step:
            - check: the banner is installed
              file: {path: /etc/motd, content: {contains: motd-shell}}
```

### 16.3 Sources

A source has exactly one origin and names its `os` node. The nodes of the `arch` repository:

<!-- example: os-repository owner=os -->
```yaml
plugin:
    builder: '@github.com/opencharly/plugin-builder:v2026.276.1100'
    candy:   '@github.com/opencharly/plugin-candy:v2026.276.1100'
    init:    '@github.com/opencharly/plugin-init:v2026.276.1100'
    os:      '@github.com/opencharly/plugin-os:v2026.276.1100'
    source:  '@github.com/opencharly/plugin-source:v2026.276.1100'

arch-image:
    source:
        description: The official Arch Linux container image.
        oci: docker.io/library/archlinux:base
        os: arch

arch-cloud:
    source:
        description: The official Arch Linux cloud image.
        disk:
            url: https://geo.mirror.pkgbuild.com/images/v20260701.551070/Arch-Linux-x86_64-cloudimg-20260701.551070.qcow2
            sha256: a99844dda491606f81f463ce96851ae03d90ca8fa727671cac2da86a07a7cd61
        os: arch

arch-root:
    source:
        description: An Arch root filesystem bootstrapped with pacstrap.
        bootstrap:
            builder: pacstrap
            package: [base]
        os: arch

arch:
    os:
        description: Arch Linux, rolling.
        family: arch
        package_manager: pacman
        init: {container: supervisord, system: systemd}
        boot: {} # so a `vm` can start from a box of this os (D-FORM-1)

pacstrap:
    builder:
        description: Bootstraps an Arch root filesystem with pacstrap.
        bootstrap:
            command: pacstrap -c -G -M /rootfs base

arch-build-box:
    from: arch-image
    description: The Arch base a language-manager build runs in.

pixi-env:
    builder:
        description: Provides the pixi environment a pixi-managed build runs in.
        manager:
            pixi: arch-build-box

mise-env:
    builder:
        description: Provides the mise toolchain and the pixi environment a build runs in.
        manager:
            mise: arch-build-box
            pixi: arch-build-box

supervisord:
    init:
        description: supervisord as the container init.
        format: supervisord

systemd:
    init:
        description: systemd as the system init.
        format: systemd
```

| ID | Requirement | Owner |
|---|---|---|
| D-SRC-1 | A source has exactly one origin. A `disk` or `iso` origin that carries a `sha256` is verified against it; an `oci` origin is a tag or a digest. An `oci`, `disk` or `iso` origin that carries neither digest nor `sha256` resolves to a digest recorded in state (D-STORE-5). | source |
| D-SRC-2 | `os:` names an `os` node; the `os` fixes the package manager, the `os_override:` keys that match, both inits, and every form conversion. The keys that match are, most specific first, the node's own name, its `family`, and the words it `inherit`s, in their order, each followed by those the `os` node of that name adds in the same way; all of them apply to the candy's own content: a list adds to it, and of two entries with one name the most specific stands. What a plugin needs on the host that runs it follows D-CANDY-6 instead, because a host names what it derives from and inherits nothing. A source that only fills a volume — an artifact of the `volume` form — names no `os`. | source |
| D-SRC-3 | A source's `oci` origin is the only image reference a document writes. Every other field that names what runs — the `from:` of a box, a deployment or an agent, a cluster node's `image`, a host build's `builder_image` — names what it starts from in the load: a box or a source, a deployment a box captures, or the deployment a deployment is an instance of, so every image a deployment or a check instance (D-CHK-2) runs is built from a recipe in the load or is an upstream source (D-SRC-1). A raw image reference in any of those fields is an error naming the field, and a source never names a box's own published image (D-VAL-22). | source |

### 16.4 Operating systems

<!-- schema: #Os -->
| Field | Meaning |
|---|---|
| `description` | the operating system |
| `family` | the family name `os_override:` keys match after the node's own name |
| `version` | the OS version, e.g. `"43"` |
| `package_manager` | the OS package manager |
| `init` | the `init` node of each role (`_initRole`): `container` runs services in a `pod`, `system` in a `vm` or on a host |
| `boot` | the disk form's boot: its `firmware` (default `uefi`); without it the `os` gives no disk (D-FORM-1) |
| `inherit` | the `os` words whose vocabulary this one extends |
| `inherit_package` | the packages every build of this os gets |
| `bootstrap` | how a root filesystem of this os is made: the `install` command, the `package` it installs, and the `cache_mount` kept between runs |
| `workaround` | a known defect of this os, and what the build does about it |
| `format` | the per-package-manager unit render: the `validate` rules a rendered unit must pass, and the `local_package` only this os can supply |
| `base_user` | the account an image of this os adopts rather than creates |
| `bootstrapper` | the from-scratch tool this os has, by the family that has one: `pacstrap` or `debootstrap` |
| `bootloader` | the bootloader an installer of this os writes |
| `disk_layout` | the partitions an installer of this os creates: `efi`, `root` and `swap` |
| `installer` | what an unattended install reads: the `answer` file and the `volume` it is served on |

### 16.5 Checks: artifact, ready and deployment

A check observes either the artifact a box builds or a deployment brought to life from it, and its
**phase** says which:

| | `artifact` | `ready` | `deployment` |
|---|---|---|---|
| Observes | the built artifact | a realized deployment | a realized deployment |
| Runs in | an instance of the artifact in a disposable container: it starts the init and services the content declares, binds no capability, publishes no port and reaches no other node; destroyed afterwards | the deployment's venue | the deployment's venue, the host's, or another node's (`on:`) |
| Sees | files, packages, users, groups, the artifact's own binaries, and the running state of the init and services the content declares | everything a deployment has | everything the artifact has, plus running services, bound capabilities, published ports, the network and granted host capabilities |
| Runs | at the end of `charly box build`, before core records the artifact as the box's; `charly check box` runs them on an existing artifact | during `realize`, until it passes or its `retry` deadline ends: realization waits on it (D-LAW-5) | after the deployment is ready, in every command that realizes it |
| Failing means | the box has no new artifact | the realization fails | the command fails; in a pipeline, the stage (D-FLOW-1) |

<!-- example: check-phases uses-context owner=check -->
```yaml
web-server:
    description: A web server whose page is in the artifact and is served once it runs.
    package: [python3]
    file:
        /srv/web/index.html: {content: hello}
    service:
        web-server: {exec: python3 -m http.server 8080 --directory /srv/web}
    provide:
        endpoint:
            page: {port: 8080, protocol: http, path: /index.html}
            listing: {port: 8080, protocol: http, path: /}
    step:
        - check: the page is in the artifact
          file: {path: /srv/web/index.html, content: {contains: hello}}
        - check: python runs in the artifact
          command: python3 --version
        - check: the server listens before the deployment counts as up
          phase: ready
          port: {port: 8080}
          retry: {until: 30s}
        - check: the server answers at the page endpoint
          http: {endpoint: page, body: {contains: hello}}
        - check: the host reaches the published page
          on: {host: {}}
          port: {endpoint: page}
        - check: the server refuses a POST with a body and redirects nothing
          http: {url: "http://127.0.0.1:8080/", request_method: post, request_body: "ping", follow_redirect: false, status: 501}
        - check: the page is served to a client in the guest
          phase: deployment
          command: curl -fsS http://127.0.0.1:8080/
```

The `file` check and the first `command` check write no phase and observe the artifact. The first `port`
check is the readiness condition, so it says `ready`. An `http` check and a `port` check of an endpoint
never observe an artifact, so without a phase they observe the deployment. The second `port` check runs
on the host, so it connects to the port the endpoint is published at (D-VERB-10), which a check instance
leases by itself (D-CHK-2). The last `command` check asks the deployed server, so it says `deployment`. The two endpoints share port 8080 and are told
apart by their paths (D-CAP-8), and the first `http` check names the `page` endpoint instead of
restating its address (D-VERB-8).

The verb is called for one check with `#CheckInput`: its `config`, the one key that says which verb
and with which input (`{"command": "echo hi"}`), the deployment's resolved `venue`, and the context
core resolves for the run (D-VERB-9) — the phase it observes (`phase`), the observed `os` words (D-SRC-2)
that `package_map` resolves against, the host-side dial ceiling (`dial_timeout`, default `3s`), and the stack's provided
endpoints (`endpoint`), each resolved where the check runs (D-VERB-8). A verb interacts with the
deployment only through its venue's accesses (D-VENUE-1), each as D-VENUE-5 states. An operation a
verb performs on another plugin is an api the verb's candy lists under `need:` or `use:` (D-VERB-6).

A deployment that has no artifact — a `local` or an inner `local` node — runs the
artifact checks of its candies in its venue right after the IR is applied, then its ready and
deployment checks. The instance an artifact check runs in
is a `pod` core generates from the box's image, as D-CHK-2's is generated, with nothing bound or published.

### 16.6 The OCI label contract

What a box resolved is written into its artifact's labels when it is built, so the artifact can be
checked with nothing but itself: `charly check box` reads these labels and nothing else
(D-CANDY-4). There is one label per concern: the word
`<word>` of the table is the OCI label `ai.opencharly.<word>`, and its value is the JSON encoding of
the definition the concern is authored in — the label contract adds no shape of its own (D-SCH-1).

<!-- schema: #Labels -->
| Label | Value |
|---|---|
| `box` | the box's identity (D-NEST-4) |
| `rev` | the rev of the project it was built from (D-REF-11): the one its reference resolved to, or the commit of the checkout the command runs in when that has no changes; none otherwise, and none under a repository override (D-REF-9) |
| `tag` | the tag that rev was reached by, when it was reached by one |
| `os` | the `os` node its content was resolved against (§16.4) |
| `service` | its services, as `service:` writes them (`#Service`) |
| `need` | the union of its stack's needs (`#Need`, D-CAP-6) |
| `use` | the union of its stack's uses (`#Use`) |
| `provide` | its stack's provides (`#Provide`) |
| `step` | its stack's checks, each with its phase written out (`#LabelStep`) |
| `mount` | its declared mount points: name, guest path, `lease` and `writable` (`#LabelMount`) |
| `alias` | the host names its stack declares, as `alias:` writes them (`#Alias`) |
| `skill` | its stack's skills, each its `skill:` node's name and `#Skill` value (`#LabelSkill`) |

The labels of a box built from a web-server candy, decoded, each under its word:

<!-- example: labels labels owner=spec -->
```yaml
box: web-shell
rev: 3f1c0a9d2b4e6f8091a2b3c4d5e6f708192a3b4c
tag: v2026.276.1200
os: arch.arch
service:
    web-server:
        exec: python3 -m http.server 8080 --directory /srv/web
provide:
    endpoint:
        web:
            port: 8080
            protocol: http
            path: /
use:
    gpu: {}
step:
    - check: the page is in the artifact
      phase: artifact
      file:
          path: /srv/web/index.html
          content:
              contains: hello
    - check: the server answers
      phase: deployment
      http:
          endpoint: web
          body:
              contains: hello
mount:
    - name: models
      path: /models
      lease: shared
skill:
    - name: deploy-skill
      description: How to bring a box to life with `charly deploy add`.
      location: .agents/skills/deploy/SKILL.md
      family: core
      trigger: [charly deploy add]
      owner: charly
```

| ID | Requirement | Owner |
|---|---|---|
| D-CANDY-8 | An artifact carries exactly the labels of the `#Labels` table, each the OCI label `ai.opencharly.<word>` of its word and each value the JSON encoding of that concern's authoring definition; a concern the stack does not have has no label, and no other `ai.opencharly.` label exists. The `mount` label carries the declared mount points (`#LabelMount`), each entry carrying the name, guest path, `lease` and `writable`. The `skill` label carries the stack's skills (`#LabelSkill`), each its node's name and `#Skill` value, for the skills whose `owner:` candy the stack composes. | spec |
| D-CANDY-9 | A label carries checks only (`#LabelStep`): the install steps are already in the artifact. The build writes every check's phase out, the default of D-VERB-7 included, so reading a label needs neither the project nor the defaults. | spec |
| D-CANDY-10 | A box's image is published as `<image_registry>/<foreign name>:<tag>`: the effective `image_registry` (a registry host, its port, and an optional namespace path), the box's D-NEST-4 foreign name, and its `tag`. The effective `image_registry` is resolved by the one function of D-DEF-3 along §14.5's chain: the local document's `default:` overrides the project document's, so a repository declares where it publishes and a machine may redirect it. Its **published repository** is that reference without the tag. Nothing else names where a box is published, and with no effective `image_registry` no box is published. | box |
| D-CANDY-11 | charly's own packaging is one node, `charly-packaging`, in the `opencharly/charly` repository and released with the charly it packages: its `description` and its `packaging` (D-VAL-23), so a candy that installs charly installs it by package name from a package repository and never restates the metadata. No other node declares `packaging`. | release-package |
| D-CANDY-12 | A candy's `alias:` maps a name to a command of a deployment of a box that composes it, the name itself where no `command` is written; the names of a stack merge per key. Installing one is an explicit act on a host: `charly alias` writes a wrapper that runs that command through `charly cmd <deployment>`. No build and no deployment installs one. | alias |

### 16.7 Check instances

A candy's checks run on the deployments its `on:` names, and on nothing else. Each entry is a
`#CheckOn`: a box, realized on its own; a `pod`, a `vm` or a created `kubernetes` node, together
with its inner and beside nodes; or `host`, which realizes nothing and runs the checks in the host
venue. `charly check run <candy>` turns every entry into a **check instance** — an ordinary
deployment it generates, realizes, checks and removes — so a check never runs against, changes or
removes the deployment it names, and no repository writes a deployment for its checks alone.

The instance of an entry `<entry>` is the node `check-<entry>`, generated as if it were written:

| Entry | The generated node |
|---|---|
| a box | `check-<entry>: {<kind>: {from: <entry>, ephemeral: {ttl: <run>}, publish: {default: {port: auto}}}}`, where `<kind>` is `pod` |
| a `pod` or `vm` | `check-<entry>: {<kind>: {from: <entry>, ephemeral: {ttl: <run>}, publish: {default: {port: auto}}}}`, an instance of the entry (D-DEP-9) |
| a created `kubernetes` | `check-<entry>: {kubernetes: {from: <entry>, ephemeral: {ttl: <run>}, default: {publish: {default: {port: auto}}}}}`, an instance of the cluster with its workloads; the cluster's `default:` makes each workload publish `auto` (D-DEP-9, D-DEF-2) |
| `host` | none: the checks run in the host venue |

`<run>` is the run's own deadline. `check-` is a reserved prefix: no top-level name a document writes
starts with it (D-NAME-2), so a check instance never shares an identity, a foreign name (D-NEST-4) or
an implicit volume with a node a document writes, and its name stays a valid DNS label wherever the
foreign name lands. `charly migrate` turns a hand-written `check-*` deployment into an `on:` entry of
the candy it checks, naming the deployment or box it ran.

<!-- example: check-instances uses-context owner=check -->
```yaml
shell-search:
    description: Ripgrep in the shell, checked on the box alone, as a pod and as a VM.
    require: [devtool.ripgrep]
    on:
        - node: web-shell
        - node: web-shell-pod
        - node: web-shell-vm
    step:
        - check: ripgrep runs
          command: rg --version
        - check: sshd answers in the VM guest
          on: {node: web-shell-vm}
          port: {port: 22}

candy-checks:
    pipeline:
        description: Every candy's checks, on their check instances, two candies at a time.
        stage:
            candies:
                candy: [shell-search, web-server]
                concurrency: 2
```

`charly check run shell-search` realizes `check-web-shell` as a pod from the box,
`check-web-shell-pod` and `check-web-shell-vm` as instances of the two deployments, runs the first
check in all three and the second only in `check-web-shell-vm`, and removes all three whether the
checks pass or fail.

| ID | Requirement | Owner |
|---|---|---|
| D-CHK-1 | A candy's `on:` names the deployments its checks run on, each a `#CheckOn`: a box, realized as a `pod`; a `pod`, a `vm` or a created `kubernetes` node, with its inner and beside nodes; or `host`, which realizes nothing. A connected node (`connect:`) is refused, because charly does not realize it, and so is an inner node (D-VAL-20). `on:` is optional (D-VAL-1): a candy without it is checked by the stacks that compose it. | check |
| D-CHK-2 | `charly check run` takes a candy and nothing else; a check of a deployment that exists is `charly check live`. `charly check run <candy>` generates, for each entry of its `on:`, the check instance `check-<entry>` of the table above, realizes it, runs the candy's checks in it, and removes it whether they pass or fail. The instance is written to no document and recorded only in state (D-DOC-4); it is `ephemeral`, so disposable (D-DEP-3), and the identity-bound values of the deployment it is `from:` — a pinned published `port`, the implicit volume nodes — are its own, never inherited (D-DEP-9). A named volume it mounts is the entry's, under that volume's own lease (D-VOL-6). | check |
| D-CHK-3 | A check step without `on:` runs in the root of each entry's check instance; a step whose `on:` names a node runs only in the check instance of the entry that is that node or holds it as an inner or beside node, in that node's venue there. Checking several candies is a pipeline stage that names them (`candy:`, D-FLOW-1), at most `concurrency:` candies at once; there is no other set of checks. | check |
| D-CHK-4 | A check instance installs the build under test. A package that one of its candies installs and that the `charly-packaging` node of the running charly's release names — its `name`, or `<name>-<variant>` (D-CANDY-6) — is built from the running binary by `release-package`, run in that node's own project, and installed in place of the repository's copy; the repository stays configured, so the package's dependencies come from it. Every other package, and every package outside a check instance, comes from its repository. | check |

## 17. Deployments

### 17.1 Deployment kinds

<!-- schema: _deploymentKindWord -->
| Kind | Takes | Realization | Venue |
|---|---|---|---|
| `pod` | `from:` a box, a source or a deployment, `publish:`, `mount:` | the image form, run by the configured container engine | `container` |
| `vm` | `from:` a box, a source or a deployment, `publish:`, `mount:` | the form its hypervisor boots, copy-on-write | `ssh` |
| `kubernetes` | `node:` to create a cluster where it is written, by the configured cluster driver, `from:` another created cluster to create an instance of it (D-DEP-9), or `connect: {kube}` to an existing one; `default:`, `admission_policy:`, `kubeconfig_context:`, `storage:` and `ingress:` set its policy | a cluster; workloads are inner nodes | `kube` |
| `local` | `require:` candies; at top level, `connect:` to its host through `shell`, `ssh` or `kvm` | the IR applied to that host | `shell`, `ssh` or `kvm` |
| `agent` | `from:` a box or a source, the runtime's own `config` | a workload, deployed and observed like any other | that of the machine it is written in |
| `volume` | `type`, `host`, `config`, `lease`, `external`, an optional `from:` and `pull:` | a store of bytes on its backing, filled once (§17.8) | none: it is mounted, never entered |

Each kind is one row of `_deploymentKind` (S11): `create` is what creating it takes, `connect` the
venues it may be reached through instead, `top` how a top-level or beside node of it is placed,
`admit` what its body holds, `beside` what may stand beside it, `drive` the kinds it admits whose
inner nodes its own driver drives (D-DRV-1), `content` whether it takes `require:`, and `host` the host
capabilities an inner node of the kind needs from the deployment it is written in (D-NEST-7). Every
body and placement is derived from the rows; a new kind is a row.

Every deployment kind takes these fields:

<!-- schema: #DeploymentFields -->
| Field | Meaning |
|---|---|
| `description` | what the deployment is |
| `step` | its steps; its checks are deployment checks (D-DEP-8) |
| `disposable` | `true`: charly may destroy, recreate or reverse it without asking (default `false`, D-DEP-3) |
| `preemptible` | `true`: a non-preemptible lease may stop it (default `false`, D-HW-4) |
| `resume` | when a preemptible holder a lease stopped is started again: `always` after any end (the default), or `on_success` only when the lease's recorded outcome is `success`; a crash or an uncertain outcome is not a success (D-HW-4, D-HW-13); only a `preemptible` deployment is ever stopped by a lease, so the field has no effect on another |
| `update_gate` | which checks re-verify it after `charly update` (default `full`) |
| `concurrency` | how many beside nodes realize at once (default `1`) |
| `instrument` | recordings attached to the run, by name: `display`, `console` or `log` |
| `ephemeral` | a time to live |
| `need` | capabilities that MUST be set, including host capabilities (§9) |
| `use` | capabilities that CAN be set (§8) |
| `provide` | capabilities it sets for its box and the nodes inside it (§8.2) |

`pod` and `vm` are created with these (D-DEP-1, D-DEP-7):

<!-- schema: #MachineFields -->
| Field | Meaning |
|---|---|
| `from` | the box or source it runs, or the deployment it is an instance of (D-DEP-9) |
| `publish` | the host side of each provided `endpoint` it publishes, by the endpoint's name: a pinned `port`, `auto`, or none to derive one, and the `address` (D-VAL-13, D-PUB-1) |
| `mount` | how it mounts each volume: a declared mount point or any name with its own `path`, onto a named `volume` node or an implicit inner one (§17.8) |
| `placement` | where a cluster it is a guest of places it — namespace, node selector, priority, tolerations, pull policy (`always`, `if_missing` or `never`, each written for the cluster as its own policy name, D-NAME-3) and secrets, storage, KubeVirt instancetype and preference; the cluster's `default:` applies where it names none (D-DEP-1) |
| `config` | what the **bound** driver's plugin understands — a domain definition, a machine type, a firmware (D-HW-5, S10). This document never types it, it never names a driver (D-DRV-2), and it never restates a grant or a size (D-HW-4) |

Sizing is a need (§8): `cpu: {core: {count: 2}}`, `memory: {ram: {size: 2Gi}}`,
`storage: {root: {size: 20Gi}}`, leased like any other host resource (§9.2); a network is a
capability one deployment provides and another needs. A deployment is created where it is written,
with its kind's `create` fields, or connected through one venue of `#VenueAlt` its row admits
(`connect:`) — one or the other, and D-DEP-6 says which fields each takes.

| ID | Requirement | Owner |
|---|---|---|
| D-DEP-1 | `pod` and `vm` are written identically: the same `from:`, fields, inner nodes and captures. A pattern that works on one and not the other is a defect in the plugins, never a documented limitation; what differs between them is driver data (D-DRV-3) and the `os` boot content (§16.4). A workload that is a guest of a cluster says where it lands: its own `placement`, with the cluster's `default:` applying where it names none (§14.5) — so the placement of a `vm` written inside a `kubernetes` body is the `vm`'s to state, not only the cluster's. | spec |
| D-DEP-2 | A `pod`, `vm` or `kubernetes` deployment takes no `require:`; content comes from the box, or from an inner `local` node applied to the running venue. | spec |
| D-DEP-3 | `disposable: true` is the only authorization for unattended destroy, rebuild, or apply-and-reverse; inner nodes inherit it and cannot widen it. An `ephemeral` deployment — one that must be removed when its time to live ends — is disposable by that declaration; nothing else implies `disposable`. A check instance is `ephemeral` (D-CHK-2), so it is disposable whatever the deployment it is `from:` declares, and that authorization never reaches the deployment it is `from:`. | core |
| D-DEP-4 | Core holds a deployment's lock for the whole of every command that mutates it (its definition declares `mutates: true`, D-CLI-8); every method the command calls runs under that one lock, and a second mutator fails immediately naming the holder. | core |
| D-DEP-5 | Realized state (resolved ports and images, bindings, the items its driver granted, leases, reverse records, the driver's own records) lives in the state root (§20), written through `put` with a `state` key. | core |
| D-DEP-6 | A deployment is either created where it is written — the default, with its kind's `create` fields — or connected (`connect:`), never both. A connected node takes none of its kind's `create` fields, unless the kind's row sets `connect_create`: a `local` installs on the host it reached, so it takes them. Which of the two a kind admits at top level is its row's `top`, and an inner node is always created. | spec |
| D-DEP-7 | Publishing and mounting belong to `pod` and `vm`; a `default:` may supply them, never carry a second meaning (§14.5). Sizing and networks are needs of any deployment (§8). | spec |
| D-DEP-8 | A deployment's checks are deployment checks (§16.5). | check |
| D-DEP-9 | A `pod` or `vm` whose `from:` names another `pod` or `vm`, and a created `kubernetes` whose `from:` names another created `kubernetes`, is an **instance** of it: the source's body is its origin step of the defaults chain (§14.5), inner and beside nodes included, but its identity-bound values — a pinned published `port`, the implicit volume nodes, and the names a cluster derives from its identity (its kube context, its nodes' foreign names) — are its own. A connected cluster has no instance (D-VAL-21). A box deployed more than once is several deployments; there is no other instance form. | core |
| D-DEP-10 | The resolved value (§12.3) of a box and of a deployment carries under `step` the checks of its stack, in the stack's order (D-CANDY-2), each a `#ResolvedCheck`: the check as a label carries it, its phase written out (D-CANDY-9), and the node that wrote it, as a grant's entries name theirs (D-HW-2); a deployment's adds its own checks after them, those of its `step` as the defaults chain resolves it, an instance's chain holding the deployment it is `from:` (D-DEF-3, D-DEP-9). A command reads a node's checks there, through `project` (§4.6), and composes nothing; `charly check box` reads an artifact's from its labels (D-CANDY-4). | core |
| D-DEP-11 | **What ran runs again.** Core records the state a command last moved a deployment to (D-DEP-5). When the host starts, before anyone logs in, its service manager runs `charly start` once, without a name: every deployment recorded as `running` is started, under its lock (D-DEP-4) and after the volumes it mounts (D-VOL-8), and every other is left as it is; an `ephemeral` one is not started. That run is a service of the host, installed as every other service of a host is, with the first deployment core realizes there, and removed with the last; no engine that charly drives on the host starts a deployment by itself; a workload in a cluster is the cluster's to start. Where the host has no service manager, or it starts nothing of the user's before a login, the command that realizes the deployment says that it will not run again by itself. One that cannot start, such as one whose encrypted volume has a key that cannot be read, is an error naming it, and the others start all the same. | core |
| D-DEP-12 | **A stop ends.** A `transition` to `stopped` or `absent` first asks the deployment to end, and waits for the longest `stop_timeout` of its stack's services, or `90s` where none states one. What still runs then is ended by force, and the command says so. A stopped deployment keeps its filesystem, and `running` starts it again with it. | core |

**Publishing.** A deployment publishes any number of the endpoints its stack provides, each to its own
host port, so any number of deployments may serve the same guest port. Each `publish` entry is a
`#Publication`: a number pins the port, `auto` leases a free one at every realization, and an entry
with no port derives one that is stable for the deployment — its identity hashed into the local
document's `port_range`, probed in order on a collision and recorded in state (D-DEP-5) — so twenty
pods that all serve `8080` each get their own localhost port with nothing written. A published host
port is a lease (D-HW-8): two deployments holding one address and port are refused, naming both.

<!-- example: publish-ports uses-context owner=core -->
```yaml
pub-web-box:
    description: A web server that serves its page and an admin endpoint.
    from: arch.arch-image
    provide:
        endpoint:
            page: {port: 8080, protocol: http}
            admin: {port: 9090, protocol: http}
    default:
        publish: {page: {}, admin: {}}
pub-web-a:
    pod:
        description: One deployment, with its page pinned on a known port.
        from: pub-web-box
        publish: {page: {port: 41235}}
pub-web-b:
    pod:
        description: An instance of the first; both ports derived, so they never clash.
        from: pub-web-a
pub-web-scratch:
    pod:
        description: A deployment that takes fresh free ports at every start.
        from: pub-web-box
        publish: {page: {port: auto}, admin: {port: auto}}
```

| ID | Requirement | Owner |
|---|---|---|
| D-PUB-1 | A `publish` entry names a provided endpoint and carries a `#Publication`: an optional `port` (a number or `auto`) and an `address`, `127.0.0.1` by default. D-VAL-13 applies to the entries after the defaults chain is applied. | core |
| D-PUB-2 | A published host port is leased (D-HW-8) at the address it binds: a second holder of one address and port is refused, naming both deployments. | core |
| D-PUB-3 | An entry without a port takes one derived from the deployment's identity (D-NEST-4) within `port_range`, stable across realizations and recorded in state; `auto` leases any free port of `port_range` at each realization and never one another deployment's pinned or derived port names. `port_range` is `40000`–`49999` unless the local document sets one (the schema's default, D-DEF-3). | core |
| D-PUB-4 | A check, a document or a test reaches an endpoint by its name (D-VERB-8, D-VERB-10), never by a host port; `charly status` shows each deployment's resolved `endpoint → address:port`, which the `publication` store answers from state: a pinned or a derived one also while the deployment is stopped, because it stays the same, the one of an `auto` port only while it runs, and none for a deployment that is not realized. | endpoint |

### 17.2 Nesting: where a node is written is what it means

- **Inside** a body, a named node is part of that node: content composed into it, or a
  deployment realized inside its venue, or a volume, which is realized where that node runs, not inside it (D-VOL-8).
- **Beside** a `pod` or `vm` kind key, a named node is an alongside node: its own root, sharing
  the parent's lifecycle and nothing else; a network is shared as D-CAP-9 states.

What a body admits and what may stand beside a node are its kind's row in `_deploymentKind`
(`admit`, `beside`); the loader reads them from there. A row that admits `candy` takes a keyless
inner node as a candy; every other body, and the place beside a node, admits no keyless node.

<!-- schema: _deploymentKindWord -->
| Written inside a… | Admits | Meaning |
|---|---|---|
| candy or box | candies | content composed into it |
| `pod` or `vm` | `pod`, `vm` | a container on the guest's engine, a VM on the guest's hypervisor |
| `pod` or `vm` | `local` (without `connect`) | candies applied live inside the running guest |
| `pod` or `vm` | `kubernetes`, created | a cluster on the guest |
| `pod` or `vm` | `volume` | a volume whose lifetime is the deployment's: realized with it and removed with it (§17.8) |
| `volume` | nothing | a volume holds bytes, never a node |
| a machine (`pod`, `vm`, `agent`), or a `kubernetes` body | `agent` | an agent workload, deployed onto that machine |
| `local` | candies, `kubernetes`, created | content applied to the host; a cluster on it |
| `kubernetes` | `pod`, `vm`, `agent` | a workload, a KubeVirt VM, or an agent, in the cluster |
| beside a `pod` or `vm` | `pod`, `vm`, `local` (with `connect`) | an alongside root |

A top-level node's place is the host: a top-level `kubernetes` that creates its cluster runs it on
the host through the configured cluster driver; a top-level `local` connects to its host explicitly.

**The position is the declaration.** A node written inside a `pod` or `vm` needs something from it
to run: a container engine needs `/dev/fuse`, `/dev/net/tun` and user-namespace sandboxes, a
hypervisor needs `/dev/kvm` and `/dev/vhost-net`. That is the `host` of the inner kind's row, and it
becomes a need of the parent, granted by the parent's driver like any other host need (§9.1). Nobody
writes it: a pod with a VM written inside it gets `/dev/kvm` and nothing wider, and the same pod
without one does not.

<!-- schema: _deploymentKindWord -->
| Written inside a `pod` or `vm` | The parent's derived need |
|---|---|
| `pod`, `kubernetes` | `device: {fuse, tun}`, `isolation: {userns}` |
| `vm` | `device: {kvm, vhost_net}` |
| `local`, `agent`, `volume` | nothing |

| ID | Requirement | Owner |
|---|---|---|
| D-NEST-1 | Tree position is the only expression of nesting. | core |
| D-NEST-2 | Each kind's row declares what its body admits and what may stand beside it; anything else is an error naming both. Core holds no nesting table. | core |
| D-NEST-3 | `from:` and `require:` name what a node is built from; they never place a node. | core |
| D-NEST-4 | A node's identity is its dotted path as it is written, a beside node's too (`web.proxy`); every foreign name (container, domain, unit, ssh alias, kube context) is the identity with each dot replaced by `--`. A node name never contains `--`, so foreign names never collide. A skill's moniker and a family's bundle are authored, never derived from an identity, so neither is one of these foreign names (D-KIND-6). | core |
| D-NEST-5 | Inner nodes are realized after their parent and destroyed before it, except an inner volume, which is realized before it and destroyed after it (D-VOL-8); alongside nodes follow the parent's lifecycle as their own roots, `concurrency:` at a time, except where D-CAP-9 orders them. A nested deployment is realized through its parent's venue. | core |
| D-NEST-6 | A node inside another node is created there — an inner `local` applies to its parent, an inner `kubernetes` creates its cluster on it — and never connects; a top-level or beside node is placed as its kind's row's `top` admits (a `local` always connects). | core |
| D-NEST-7 | A node written inside a `pod` or `vm` adds the `host` of its kind's row to its parent's needs, and only there; it is derived from tree position, never authored, and granted by the parent's driver as any host need (§9.1, D-HW-1). A deployment needs nothing to be nested in, and an author never writes a capability to nest one. | core |

### 17.3 Captures

A capture is a box whose `from:` names a deployment (§14.1): the deployment's state after its
checks pass. `instrument:` attaches recordings while a deployment's checks run. Core sets `CHARLY_BIN`, the path of the running charly binary, `CHARLY_VERSION`, its release, and the bound secrets (D-SEC-2)
in the environment of every `exec` a check asks for, and a `command` is run by `sh -c`; so a check states that an installed charly is the build under test (D-CHK-4).

Each `instrument:` entry names by its key one recording whose `record:` says what it records —
`display`, `console` or `log` (`_recorder`). The check run that runs a deployment's
checks owns each recording: it reads the deployment venue's resolved `#VenueOutput` from its
driver's `venue` row (D-ROLE-7) and starts the recording through the `record` api (D-API-1) with
that typed value (D-VENUE-5) before the first check, and stops and finalizes it when the checks
pass, fail or are cancelled, leaving the artifact and its evidence under the run's state; the
recording is given no host path, and no recording outlives its run. A `record: display` recording
reads the venue's `#VenueDisplay` endpoint — its `address` or `socket` and the secret's name,
never the secret's value (D-SEC-1) — and, for it, a venue whose `access` lacks `display` is
refused by name (D-VENUE-2). The `console` and `log` recordings carry no display
requirement.

| ID | Requirement | Owner |
|---|---|---|
| D-CAPTURE-1 | A capture is taken after its deployment's checks pass; the captured artifact is immutable and outlives the deployment. | core |
| D-CAPTURE-2 | Realizing a node that starts from a capture realizes the captured deployment first if the artifact does not exist. | core |
| D-CAPTURE-3 | A capture is deleted only when nothing in state references it. | core |
| D-CAPTURE-4 | A capture takes the filesystem, or with `capture: process` also the running processes, where the deployment's driver row declares process capture. | core |
| D-CAPTURE-5 | `restore` returns a deployment to a capture it took, in place and under its lock: its filesystem, and its processes when the capture holds them. It is the one way back to a known state; a kind or a driver has no second one. A `kubernetes` deployment captures and restores its cluster state. | restore |
| D-REC-1 | `instrument:` attaches one recording per entry to a deployment's run, named by its key and recording `display`, `console` or `log` (`#Instrument`); the check run reads the deployment venue's resolved `#VenueOutput` from its driver's `venue` row (D-ROLE-7) and starts the recording through the `record` api (D-API-1) with that typed value (D-VENUE-5) before the first check, stops and finalizes it on pass, failed check or cancellation, and leaves the artifact and its evidence under the run's state; the recording is given no host path, and no recording outlives its run. A `record: display` recording requires the venue's `#VenueDisplay` endpoint — its `address` or `socket` and the secret's name, never its value (D-SEC-1) — and a venue whose `access` lacks `display` is refused by name (D-VENUE-2) for it; the `console` and `log` recordings carry no display requirement. | check |

### 17.4 Examples

The examples from here on assume the `import:` block of §18.2 and the `plugin:` block of §7.

One box as a pod and as a VM — written identically:

<!-- example: namespaced-reference uses-context owner=core -->
```yaml
namespaced-build-host:
    pod:
        description: A build host whose box is reached through a namespace.
        from: arch.arch-image
```

<!-- example: pod-and-vm uses-context owner=spec -->
```yaml
web-shell:
    description: An Arch shell with search tools and an SSH server.
    from: arch.arch-image
    require: [devtool.ripgrep, devtool.sshd]

web-shell-pod:
    pod:
        description: The shell as a rootless pod.
        from: web-shell
        publish: {ssh: {}}
        disposable: true
        step:
            - check: sshd listens
              port: {port: 22}

web-shell-vm:
    vm:
        description: The same shell as a VM.
        from: web-shell
        publish: {ssh: {}}
        config: {machine: q35, firmware: {loader: /usr/share/OVMF/OVMF_CODE.fd}, video: {model: virtio}}
        need: {cpu: {core: {count: 2}}, memory: {ram: {size: 2Gi}}}
        disposable: true
        step:
            - check: sshd listens
              port: {port: 22}
```

Deployments inside deployments — a VM written inside a pod, and a pod inside that VM. The pod's
`/dev/kvm` and the VM's user-namespace sandboxes are derived from where the nodes are written
(D-NEST-7); nothing in the document asks for them:

<!-- example: nested-deployment uses-context owner=core -->
```yaml
sandbox-box:
    description: An Arch box with a container engine and a hypervisor.
    from: arch.arch-image
    package:
        - podman
        - qemu-base

sandbox-pod:
    pod:
        description: A rootless pod with a VM inside it.
        from: sandbox-box
        disposable: true
        guest-vm:
            vm:
                description: A VM on the pod's hypervisor, with a rootless pod on its engine.
                from: sandbox-box
                need:
                    memory:
                        ram:
                            size: 2Gi
                worker:
                    pod:
                        description: A rootless pod inside the VM inside the pod.
                        from: sandbox-box
                        step:
                            - check: the innermost pod runs Arch
                              command: cat /etc/os-release
                              stdout:
                                  contains: ID=arch
```

The evaluation pattern — install once, check, capture, start every lane from the capture:

<!-- example: capture-lanes uses-context owner=core -->
```yaml
cachyos-install:
    description: The CachyOS system installed from its ISO, with the charly guest candy.
    from: cachyos.cachyos-iso
    require: [charly.guest]

cachyos-base:
    vm:
        description: Boots the CachyOS install and checks it before it is captured.
        from: cachyos-install
        disposable: true
        step:
            - check: the guest is CachyOS
              command: cat /etc/os-release
              stdout: {contains: ID=cachyos}
              retry: {until: 300s}

cachyos-checked:
    description: The checked CachyOS install; every evaluation lane starts here.
    from: cachyos-base

cachyos-lane-edge:
    vm:
        description: An evaluation lane booted from the checked capture.
        from: cachyos-checked
        disposable: true
        step:
            - check: the lane boots
              command: uname -n
              stdout: {matches: .+}
```

Starting from charly-generated state — the same pattern for pods and VMs, and across them:

<!-- example: capture-cross uses-context owner=core -->
```yaml
dev-pod:
    pod:
        description: The shell as a pod, with its package cache warmed at runtime.
        from: dev-box
        disposable: true
        warmup:
            local:
                description: Warms the package cache inside the running pod.
                require: [devtool.dnf-makecache]

dev-pod-warm:
    description: Capture of the warmed pod.
    from: dev-pod

dev-vm:
    vm:
        description: The shell as a VM, with the same warm-up.
        from: dev-box
        disposable: true
        warmup:
            local:
                description: Warms the package cache inside the running VM.
                require: [devtool.dnf-makecache]

dev-vm-warm:
    description: Capture of the warmed VM.
    from: dev-vm

pod-from-pod:
    pod: {description: A pod from the pod capture., from: dev-pod-warm, disposable: true}
vm-from-pod:
    vm: {description: A VM from the pod capture., from: dev-pod-warm, disposable: true}
vm-from-vm:
    vm: {description: A VM from the VM capture., from: dev-vm-warm, disposable: true}
pod-from-vm:
    pod: {description: A pod from the VM capture., from: dev-vm-warm, disposable: true}

dev-box:
    description: An Arch shell for development.
    from: arch.arch-image
    require: [devtool.ripgrep]
```

Capturing processes as well as the filesystem — a warmed worker that every lane restores to, on a
rootful engine whose runtime restores checkpoints (D-CAPTURE-4, D-CAPTURE-5):

<!-- example: process-capture uses-context owner=core -->
```yaml
warm-worker:
    pod:
        description: A worker whose warmed-up processes are captured.
        from: dev-box
        disposable: true
        need:
            privilege: {rootful: {}}
        step:
            - check: the worker answers
              http: {url: "http://127.0.0.1:8080/health", status: 200}
              retry: {until: 60s}

warm-worker-ready:
    description: Capture of the warmed worker, its processes included.
    from: warm-worker
    capture: process
```

```bash
charly restore warm-worker warm-worker-ready   # back to the warmed state, processes included
```

### 17.5 One example per deployment kind

**pod** — a box built on another box:

<!-- example: deploy-pod uses-context owner=pod -->
```yaml
overlay-app:
    description: The demo app box with ripgrep added.
    from: demo.app
    require: [devtool.ripgrep]

overlay-pod:
    pod:
        description: A box built on another box, run as a pod and rebuilt fresh.
        from: overlay-app
        disposable: true
        step:
            - check: ripgrep runs inside the pod
              command: rg --version
              stdout: {matches: "^ripgrep [0-9]"}
            - check: charly reports the pod as running
              command: ${CHARLY_BIN} status --format json
              on: {host: {}}
              stdout: {contains: '"kind": "pod"'}
              timeout: 300s
```

**vm** — a VM whose guest runs a cluster:

<!-- example: deploy-vm uses-context owner=vm -->
```yaml
k3s-vm:
    vm:
        description: A cluster created inside a disposable VM.
        from: arch.arch-cloud
        need: {cpu: {core: {count: 2}}, memory: {ram: {size: 2Gi}}}
        disposable: true
        step:
            - check: the guest is Arch
              command: cat /etc/os-release
              stdout: {contains: ID=arch}
        cluster:
            kubernetes:
                description: A single-node cluster in the guest.
                step:
                    - check: one node becomes ready
                      kube: {node: {count: 1}}
                      retry: {until: 300s}
                    - check: coredns is ready
                      kube: {resource: {kind: deployment, namespace: kube-system, name: coredns}}
                      retry: {until: 180s}
                    - check: the coredns pods are listed
                      kube: {pod: {namespace: kube-system}}
                    - check: the default storage pool exists
                      kube: {resource: {kind: storageclass, name: local-path}}
                    - check: the Traefik service publishes an address
                      kube: {resource: {kind: service, namespace: kube-system, name: traefik, value: {contains: 10.0.0.1}}}
                    - check: the API serves the node list on a raw path
                      kube: {raw: {path: /api/v1/nodes}}
```

The `kube` steps run against the cluster of the node they are written in; its kube context is
derived from its identity (D-NEST-4).

**local** — candies applied to the host:

<!-- example: deploy-local uses-context owner=local -->
```yaml
host-tools:
    local:
        description: Command-line tools applied to this host and reversed again.
        connect: {shell: {}}
        require: [devtool.ripgrep]
        disposable: true
        env: {HOST_GATE: "1"}
        builder_image: arch.arch-image
        step:
            - check: ripgrep runs on the host
              command: rg --version
```

**kubernetes** — a cluster created on the host by the configured cluster driver, with a workload inside:

<!-- example: deploy-kubernetes uses-context owner=kubernetes -->
```yaml
kind-node-image:
    source:
        description: The kind project's node image, a pinned third-party upstream the cluster's nodes run.
        oci: docker.io/kindest/node:v1.31.0

kind-workload:
    kubernetes:
        description: A box deployed as a workload into a disposable cluster.
        node:
            control: {control_plane: true}
            worker: {image: kind-node-image, port: {container: 30080, host: 30080}}
        admission_policy: [restricted]
        kubeconfig_context: kind-demo
        storage: {name: local-path}
        ingress: {name: traefik, issuer: letsencrypt}
        kubeconfig: $CHARLY_DATA_HOME/kube/demo.kubeconfig
        kubevirt: {enabled: true, cdi: true, emulation: false}
        default:
            placement: {namespace: demo, pull_policy: if_missing, pull_secret: [lab-registry], priority: batch, node_selector: {os: linux}, toleration: [{key: dedicated, operator: Equal, value: lab, effect: NoSchedule}]}
        label: {team: lab}
        annotation: {owner: charly}
        disposable: true
        app:
            pod:
                description: The workload under test.
                from: demo.app
        guest:
            vm:
                description: The same box as a KubeVirt guest, placed on the nodes the guest names.
                from: demo.app
                placement: {node_selector: {os: linux}, instancetype: lab-medium}
                config: {firmware: {bootloader: efi}}
                need: {cpu: {core: {count: 2}}, memory: {ram: {size: 4Gi}}}
                disposable: true
                step:
                    - check: the guest runs on a node the guest's own selector admits
                      kube: {resource: {kind: virtualmachineinstance, namespace: demo, name: kind-workload-guest}}
        step:
            - check: the cluster has a ready node
              kube: {node: {count: 1}}
              retry: {until: 180s}
            - check: the workload is scheduled
              kube: {pod: {namespace: default}}
              stdout: {contains: kind-workload-app}
```

### 17.6 Drivers

A driver is what drives one pluggable subsystem: the container engine of `pod`, the hypervisor of
`vm`, the cluster tool of `kubernetes`, the runtime of `agent`, the backend that holds secrets. It is
chosen by the local document's `driver:` (§20), so the same box runs unchanged on every
machine. Every driver is one row of the driver table (`_driver`, S11): its subsystem, the forms it consumes, the accesses its venue serves, the captures it
takes, the `outbound` reach it can grant (D-HW-15), the lease mode each grant it makes imposes, the bound types it applies and the subsystems whose networks it shares (D-CAP-9), and its tool. It is served by the plugin of its
word (D-LAW-10), which answers the `driver` methods its subsystem lists (§4.2): a deployment
subsystem's lifecycle, and the reading, writing, naming and erasing of secrets. Every deployment kind has the
subsystem of its word; `local` and `volume` each have one driver of that word, served by the plugin
of the kind, and a volume's backing stays its node's `type` (§17.8).

<!-- schema: _driverWord -->
| Driver | Subsystem | Default |
|---|---|---|
| `podman` | `pod` | the default |
| `docker` | `pod` | |
| `containerd` | `pod` | |
| `bubblewrap` | `pod` | |
| `libvirt` | `vm` | the default |
| `qemu` | `vm` | |
| `krun` | `vm` | |
| `kind` | `kubernetes` | the default |
| `k3s` | `kubernetes` | |
| `pi` | `agent` | the default |
| `tmux` | `agent` | |
| `secret_service` | `secret` | the default |
| `gpg` | `secret` | |
| `file` | `secret` | |
| `local` | `local` | the default |
| `volume` | `volume` | the default |

The `bubblewrap` row realizes an architecture-matched OCI image verified by digest, as an
unprivileged user in private mount, process and network namespaces. The image root is
read-only. Host paths are visible only through declared, granted mounts; writable volume
mounts take the lease required by D-VOL-6. Scratch belongs to the realization. The venue
serves `exec`, `log` and `console`. The row grants no host networking, host sockets, devices,
nested user namespaces, rootful privilege, capture or other venue access. It admits no effective
`publish` entries after defaults (§14.5). An unavailable need or access is refused before a
workload starts. The row does not build the image or fall back to another driver.

<!-- example: bubblewrap-local-driver owner=core -->
```yaml
plugin:
    bubblewrap: '@github.com/opencharly/plugin-bubblewrap:v2026.276.1100'
driver:
    pod: bubblewrap
```

The plugin of a driver word declares the `driver` role in its manifest, as every plugin declares
what it serves (§4.1):

<!-- example: driver-plugin owner=core -->
```yaml
plugin:
    candy: '@github.com/opencharly/plugin-candy:v2026.276.1100'

plugin-containerd:
    description: The containerd driver of the pod subsystem.
    module: github.com/opencharly/plugin-containerd
    provide:
        driver: {containerd: {}}
```

<!-- example: local-document owner=core -->
```yaml
plugin:
    volume:     '@github.com/opencharly/plugin-volume:v2026.276.1100'
    containerd: '@github.com/opencharly/plugin-containerd:v2026.276.1100'
    qemu:       '@github.com/opencharly/plugin-qemu:v2026.276.1100'
    kind:       '@github.com/opencharly/plugin-kind:v2026.276.1100'
    gpg:        '@github.com/opencharly/plugin-gpg:v2026.276.1100'
driver:
    pod: containerd
    vm: qemu
    kubernetes: kind
    secret: gpg
resource:
    rtx: {gpu: nvidia}
    host-ram: {memory: ram, size: 64Gi}
local_install: false
port_range: {from: 40000, to: 49999}
default:
    mount:
        default: {type: bind}
models:
    volume:
        description: The model store on this machine's large disk.
        type: bind
        host: /srv/models
```

| ID | Requirement | Owner |
|---|---|---|
| D-DRV-1 | Every subsystem (`_subsystem`) takes its driver from the local document's `driver:` (`#Driver`): one word among that subsystem's rows of the driver table, defaulting to the subsystem row's `default` — one of its own drivers, so a subsystem has exactly one default. A driver is a row served by the plugin of its word (D-LAW-10), never a field or command of its own, and a kind only where its word already names one (`local`, `volume`, D-PLUG-1). A driver of a plugin outside the first-party set is written in the local document's `driver:` under its plugin's namespace (`openshell.openshell`, D-PLUG-7), and its row is the one its plugin's CUE module declares, added to the driver table from the registry beside the first-party rows `_driver` holds. Until a driver has realized a deployment, every `driver` method of it — a preflight `grant`, `admit`, `realize`, a `status` or `venue` of a deployment never realized — goes to the driver its subsystem selects: core resolves the keeper's selection before any effects, calls that driver's plugin, and passes the selection — the subsystem and its driver word — as internal `#SelectedDriver` input to `admit` and `realize`. The authored node cannot supply or override it. The driver of an inner node whose kind is under `drive` in the row of the kind it is written in is the driver of that outer node: a `pod` or `vm` inside a `kubernetes` node is driven by that cluster's driver, which grants as the column *`kubernetes` workload* of the table under *Grants* says. Every other inner node, an `agent` there included, has the driver its own subsystem selects. Every later `driver` method of the deployment, a re-realization by `update` included, goes to the driver that realized it, recorded with its state, through its owned realized venue (D-DEP-5, D-VENUE-2), never to a newly selected one; once the deployment is `absent`, its next realization takes the selection again. | core |
| D-DRV-2 | No authored document selects a driver: only the local document does (D-DRV-1), and a `driver_api` need names the API a box speaks to, never the driver that runs it. A box runs unchanged under every driver of its kind; a need its driver cannot grant is an unmet need (D-HW-3). | core |
| D-DRV-3 | A driver row declares what it gives: the form it consumes (§14.2), the accesses the venue of a deployment it creates serves (§17.7, D-VENUE-2), the capture scopes it supports (D-CAPTURE-4), the `outbound` reach it can grant (D-HW-15), the lease mode each grant of a host resource imposes (D-HW-8), the bound types it applies and the subsystems whose networks it shares (D-CAP-9); it grants `isolation` and `privilege` by its mechanism (§9.1, D-HW-7). The driver's plugin serves the methods its subsystem lists, each optional as D-ROLE-1 states, and reads its row; a difference between two drivers is a row value, never a code branch outside the row. | core |

### 17.7 Venues

A desktop that is ready when its display answers, and a workstation reached through an IP-KVM,
which serves `display` and `console` but no `exec`. A check only looks at the screen; what
changes it is a `run:` step of the deployment, and a check then observes the effect (D-VERB-1). The
workstation has no `exec`, so it runs no `run:` step: its keys and pointer are reached with
`charly display`:

<!-- example: display-venue uses-context owner=display -->
```yaml
desk-session:
    description: A Wayland desktop session, ready once its display answers.
    package: [sway, foot, wl-clipboard]
    step:
        - check: the compositor's display answers
          phase: ready
          display: {screenshot: {}}
          retry: {until: 60s}
        - check: the terminal window is open
          display: {window: {app_id: foot}}
        - check: a screenshot of the desktop is not blank
          display: {screenshot: {artifact: /tmp/desktop.png, artifact_min_bytes: 4096, artifact_not_uniform: true}}
        - check: the shell prompt is on screen
          display: {screenshot: {artifact: /tmp/prompt.png, artifact_contains_text: "user@host"}}
        - check: the display is up
          display: {status: {}}
        - check: the bar's surface is on screen at a known size
          display: {surface: {name: omarchy-bar, present: true, width: 1280, height: 32}}
        - check: the primary output is 1280x800
          display: {screen: {name: eDP-1, width: 1280, height: 800}}

desk-box:
    description: The demo app box with the desktop session added.
    from: demo.app
    require: [desk-session]

desk:
    pod:
        description: The desktop session, with one line on its clipboard.
        from: desk-box
        disposable: true
        step:
            - run: a line is copied to the clipboard
              command: wl-copy "echo hello"
              guard: {unless: 'wl-paste --no-newline | grep -qx "echo hello"'}
            - check: the clipboard holds the copied line
              display: {clipboard: {}}
              stdout: {contains: "echo hello"}

lab-workstation:
    local:
        description: The lab workstation, observed through its IP-KVM.
        connect: {kvm: {address: 10.0.0.42:443, secret: lab-kvm}}
        step:
            - harness_check: a login screen is shown
              evidence: [display]
              artifact: /tmp/login.png
              image: [/tmp/login-zoom.png]
              mime: png
              expect: {contains: "Sign in"}
              llm: {model: lab-vision, request: {temperature: 0}}
```

<!-- example: protocol-verbs owner=core -->
```yaml
plugin:
    candy: '@github.com/opencharly/plugin-candy:v2026.276.1100'
    cdp:   '@github.com/opencharly/plugin-cdp:v2026.276.1100'
    dbus:  '@github.com/opencharly/plugin-dbus:v2026.276.1100'
    mcp:   '@github.com/opencharly/plugin-mcp:v2026.276.1100'

browser-venue:
    description: A browser venue, its tool server and its session bus.
    package: [curl]
    step:
        - check: the browser is up
          cdp: {status: {endpoint: browser}}
        - check: the browser lists its tabs
          cdp: {tab: {endpoint: browser}}
        - check: the page renders the greeting
          cdp: {text: {endpoint: browser, url: "http://127.0.0.1:8080/"}}
        - check: the tool server answers
          mcp: {ping: {endpoint: toolkit}}
        - check: the tool server lists its tools
          mcp: {tool: {endpoint: toolkit}}
        - check: the named tool is served
          mcp: {tool: {endpoint: toolkit, name: read_file}}
        - check: the filesystem tool answers a call
          mcp: {call: {endpoint: toolkit, tool: read_file, config: {path: /etc/hostname}}}
        - check: the session bus lists its names
          dbus: {name: {bus: session}}
        - check: the session's own name owns the bus
          dbus: {name: {bus: session, name: org.charly.Tools}}
```

Every venue is one alternative of `#VenueAlt`: `container`, `ssh`, `shell`, `kvm`, `kube` and `script` (D-VENUE-3).
`connect:` writes one; the deployment's driver's `venue` method returns it resolved, with `via` (the venue it is reached
through) and `access` — what it serves: a created deployment's is its driver row's (D-DRV-3), a `pod`'s without `exec` under
`isolation: microvm` (§9.1), an inner `local`, which applies
to its parent (D-NEST-6), serves its parent's venue, and a connected deployment's is the row of the venue alternative its `connect:` names (`_connectAccess`):
`shell` serves `exec`, `copy`, `log` and `forward`; `ssh` `exec`, `copy`, `log` and `forward`; `kvm` `console`
and `display`; `kube` `exec`, `copy`, `log` and `forward`. An `ssh` venue carries its client
options as `option`, keyword to value (`option: {StrictHostKeyChecking: accept-new}`). Every interaction with a deployment
is one access: `exec` (a shell, a command, a step), `copy`, `log`, `console`, `display` (a screen over
VNC or SPICE, its keys and its pointer) and `forward` (a port). The deployment commands of
§22 are these accesses, for every kind and every driver alike.

The resolved venue output carries what its accesses need (D-VENUE-5): a venue serving `display`
carries `display` — the listener's `address` or `socket`, and the name of the secret holding its
ticket, never its value (D-SEC-1).

| ID | Requirement | Owner |
|---|---|---|
| D-VENUE-1 | An interaction with a deployment is one access of its venue, reached through the one deployment command set (§22) or as D-VENUE-5 states; no kind, driver or application has an interaction path of its own. | core |
| D-VENUE-2 | A venue declares the accesses it serves (`#VenueFields`): a created deployment's driver row (D-DRV-3), a `pod`'s without `exec` under `isolation: microvm` (§9.1), an inner `local` its parent's venue (D-NEST-6), the `script` venue `exec` and `copy` (D-VENUE-3), or for a connected deployment the row of its venue alternative (`_connectAccess`); nothing is discovered at run time, and no driver widens or narrows a connected venue's row. An access it lacks — a microVM venue serves no `exec` — is refused naming the venue, never emulated, and a step whose verb needs it is a load error. | core |
| D-VENUE-3 | The `script` venue serves `exec` and `copy` by **recording** them, in order, into one POSIX shell script instead of performing them; nothing it records runs where the command runs. No kind lists it under `connect:`: a command run with `--emit` (D-CLI-6) makes it the root parent venue of the deployments it realizes, so every driver renders through its own `realize`. A read that `realize` needs becomes a guarded shell conditional (D-IR-2), and a read with no guarded form fails the emit, naming the step. The script uses the driver D-DRV-1 selects and needs on its target only that driver row's `tool` and the `os`'s package manager, never charly; a driver whose row has no `tool` fails the emit, naming the driver. A publication entry with `auto` (D-PUB-3) fails the emit, naming the entry: a script runs without charly and records nothing, so it cannot lease a port that stays stable and recorded in state; a literal host port emits as written, and so does a port derived from the deployment's identity: it is computed at emit time, and the script states the `port_range` it is derived from, since that range is the emitting host's (D-PUB-3). | core |
| D-VENUE-4 | An `ssh` venue's `option` entries are ssh client options, each an ssh_config keyword and its value, passed as `-o <keyword>=<value>`. A venue carries no raw argument list: every other connection detail is a field of its arm. | core |
| D-VENUE-5 | A resolved venue output carries what its accesses need (`#VenueOutput`): a venue serving `display` carries `display` (`#VenueDisplay`) — the listener's `address` or `socket`, and the name of the secret holding its ticket, never its value (D-SEC-1); `exec` and `forward` (a port of the venue, on its loopback or on the `host` the request names, as a host-reachable address until the call being served ends; in a `shell` venue it is that address itself) are performed by core, and `copy`, `log` and `console` by the driver's method of that name: a plugin asks core for `exec` and `forward` with the host method of that name, which without an `identity` acts in the venue core resolved for the `check` it serves (D-VERB-9). An access the `access` list lacks is refused naming the venue (D-VENUE-2). | core |
| D-VENUE-6 | **What `copy` and `console` promise.** `copy` changes nothing but the files and never starts a deployment. `into` names a directory that is there, in which the archive is unpacked; `from` names a file or a directory, the one top entry of the archive. What is not there is `not_found`. A driver that reaches the files only while the deployment runs, or only through a program that it does not have, answers `unavailable` and names what is missing. A caller leaves a `console` by ending its call, and the deployment runs on. The command `console` does so at a key it names when it begins. | core |

### 17.8 Volumes and mounts

A **volume** is a node of its own, kind `volume`: a named store of bytes with its own lifecycle. No
deployment owns a volume. A deployment **mounts** it, and how long it lives follows from where its node
is written, by the nesting rules of §17.2. The candy declares only what its content needs: a **mount
point**, which is the guest path, the lease mode a writer takes, whether this box writes it, and how a
volume mounted there is filled. Which volume a deployment mounts there, and where that volume is stored,
belongs to the deployment.

<!-- schema: #MountPoint -->
| Field | Meaning |
|---|---|
| `path` | the guest path the volume is mounted at: absolute, or `~/` for the home of the box's user (D-SCH-7) |
| `lease` | the lease a writer takes: `exclusive` (default; one writer, such as a database) or `shared` (concurrent writers are safe, as for a model store or a download cache) (D-VOL-6) |
| `writable` | `false`: this box only reads it, and the mount is read-only (default `true`) |
| `pull` | what fills a volume mounted here, in order (D-PULL-1) |

<!-- schema: #Mount -->
| Field | Meaning |
|---|---|
| `path` | the guest path, for a mount the box does not declare |
| `name` | the `volume` node it mounts |
| `writable` | read-only when `false`; a reader never conflicts with a writer (D-VOL-6) |
| `type` | the backing of the implicit inner node, when `name` is absent |
| `host` | where the implicit inner node is stored on this host, when `name` is absent |

<!-- schema: #VolumeFields -->
| Field | Meaning |
|---|---|
| `from` | optional: an `oci` source, a box, or another volume, whose content it starts with (D-VOL-7) |
| `type` | the backing: `bind` (default; a directory of the host), `volume` (engine-managed) or `encrypted` |
| `host` | where it is stored on this host; derived from its name when absent |
| `config` | the backing's own options (S10) |
| `lease` | optional, and only `exclusive` takes effect: every writer of the volume then takes an exclusive lease; `shared` against a mount point that declares `exclusive` is refused (D-VOL-6, D-VAL-18) |
| `external` | `true`: it exists already, and is mounted, never created, filled or removed |
| `pull` | what fills it, in order (D-PULL-1) |

**What is shared.** What a mount point holds decides whether it is shared, and the box is the only
one who knows it. **Reusable content** — models, download and build caches — is safe for concurrent
writers and worth sharing, because a second deployment, or a second instance of the first (D-DEP-9),
then finds it already filled: its mount point declares `lease: shared`, and its candy's `default:`
names the volume (`mount: {<key>: {name: <volume>}}`), so every deployment of every box that names it
mounts one store. **Instance state** — a database, configuration, user files — is never shared: its
mount point declares nothing, so its lease is `exclusive`, and with no name each deployment mounts an
implicit inner volume of its own. A volume is shared by its name, never by its mount path, so two
boxes share one store whatever path each mounts it at. Where a volume lives is the host's (§20).

**Name and lifetime.** A volume's realized name `R` is its node's foreign name (D-NEST-4), so the name
format never depends on how the volume is used:

| The volume node | `R` | Lifetime | Mounted by |
|---|---|---|---|
| implicit, inner to a deployment: what a mount without `name` realizes | `<deployment>--<mount>` | realized with the deployment and removed with it (D-NEST-5) | that deployment |
| written inside a `pod` or `vm` body | `<deployment>--<name>` | the same | that deployment, when its `mount:` names it (D-VOL-2), and through that mount each one written inside it (D-VOL-8) |
| top-level, written or generated for a `name` | `<name>` | its own: removed only by `charly volume remove` | every deployment on the host whose mount names it, and through its mount each one written inside it (D-VOL-8) |

A mount is realized by the deployment's driver: a bind or engine-volume mount in a `pod`, a virtiofs share in a `vm`, a claim in a cluster. Two deployments that name one volume share it, and neither owns it: the node alone holds the bytes,
the backing and the lifetime, and removing either deployment, or both, never deletes it. Every backing
stores a volume under `R` and nowhere else: the engine volume `charly-R`, a `bind` at `host` or
`$CHARLY_DATA_HOME/volume/R`, and an `encrypted` store whose cipher is at `host` or
`$CHARLY_DATA_HOME/volume/R` and whose plaintext is at `$CHARLY_RUNTIME_DIR/volume/R`.

<!-- example: volume-contract uses-context owner=volume -->
```yaml
vol-share-models:
    description: A model store every deployment of every composing box shares, filled at first start.
    mount:
        models:
            path: /models
            lease: shared
            pull:
                - url: https://example.org/models/base.safetensors
                  to: checkpoints/base.safetensors
                  sha256: "9f2c4e6a8b0d1f3e5a7c9b1d3f5e7a9c0b2d4f6e8a1c3e5b7d9f0a2c4e6b8d0f"
                - command: model-tool fetch default
                  guard: {creates: /models/default/ready}
    default:
        mount:
            models: {name: vol-shared-models}
    step:
        - check: the model store is mounted
          file: {path: /models}
vol-share-box:
    description: A box that carries the model store and its own database.
    from: arch.arch-image
    require: [vol-share-models]
    mount:
        db: {path: /var/lib/db}
        history: {path: ~/.history}
```

<!-- example: volume-placement uses-context owner=volume -->
```yaml
vol-shared-models:
    volume:
        description: The model store, bound on this host's large disk.
        type: bind
        host: $CHARLY_DATA_HOME/models
vol-share-one:
    pod:
        description: One deployment; its database is an implicit volume, its models the named one.
        from: vol-share-box
        mount:
            db: {type: encrypted}
vol-share-two:
    pod:
        description: A second deployment. It reads the model store, keeps its own database, and names a volume that `deploy add` writes.
        from: vol-share-box
        mount:
            models: {writable: false}
            history: {name: vol-shared-history}
vol-share-machine:
    vm:
        description: A machine with a volume of its own, which goes with it; it mounts the volume, and so its two pods can.
        from: arch.arch-image
        site: {volume: {description: The files the two pods share.}}
        mount:
            site: {path: /srv/site, name: vol-share-machine.site}
        web:
            pod:
                description: Serves the files.
                from: arch.arch-image
                mount: {site: {path: /srv, name: vol-share-machine.site, writable: false}}
        job:
            pod:
                description: Writes the files.
                from: arch.arch-image
                mount: {site: {path: /out, name: vol-share-machine.site}}
```

**Filling.** A volume is filled by its `from:` once, at its first realization, and then by its `pull`
list, in order, wherever an entry is not yet satisfied. An `url` pull is the common case: charly
downloads it through the store (D-STORE-3), verifies it when `sha256` pins it — and otherwise records the
digest it got, as it does for a mutable tag (D-STORE-5) — and places it at `to` without overwriting. A
`command` pull runs a tool of the box, in the venue of a deployment that mounts the volume writable, after
the services its `after` names are running, and is skipped while its guard holds. A `source` pull places its
artifact under `to`. Pulls only ever add. They run under the volume node's lock (D-DEP-4): the
first writer fills it, and every other mount — every reader among them — waits on the volume's
readiness (D-LAW-5).

| ID | Requirement | Owner |
|---|---|---|
| D-VOL-1 | A candy declares mount points: a guest `path`, the `lease` mode a writer takes, whether this box writes, and how a volume mounted there is filled. It never names, places or shares a volume; that is the deployment's (D-VOL-2). | volume |
| D-VOL-2 | A deployment's `mount:` maps a declared mount point, or any name with its own `path`, to a volume: the `volume` node its `name` references, looked up in the call (D-ROLE-7), where a name without a dot that names no node yet is the top-level volume `deploy add` writes (D-DOC-4), or else an implicit inner node configured by `type` and `host`. A `name` mount carries no `type` or `host`, because a volume's backing is its node's. A declared mount point the map names no entry for is mounted on an implicit inner node (the schema's own default of `mount:`, the heading *Defaults*). | volume |
| D-VOL-3 | A volume's realized name is its node's D-NEST-4 foreign name, and it maps to storage by one rule for every backing — the engine volume `charly-<name>`, `$CHARLY_DATA_HOME/volume/<name>`, and for an encrypted volume the plaintext at `$CHARLY_RUNTIME_DIR/volume/<name>`. No volume name or path says how the volume is used. | volume |
| D-VOL-4 | Filling a volume — `from:` and `pull` — is no-clobber and serialized under the volume node's lock; a later configuration never overwrites files already present. | volume |
| D-VOL-5 | A `volume` node has its own lifecycle (M5). Removing a deployment removes its inner volume nodes and nothing else; `charly volume remove` refuses a node a configured deployment mounts, and never removes an `external` one. | volume |
| D-VOL-6 | A writable mount takes a lease on its volume in the strictest mode declared for it: `exclusive` when any mount point of a box that mounts it, or the volume node itself, says `exclusive`, otherwise `shared`. `exclusive` admits one writer; a `writable: false` mount takes a reader's lease that conflicts with no one. A volume node that writes `lease: shared` while a mount point of a box that mounts it declares `exclusive` is not resolved but refused (D-VAL-18). A read-only mount is enforced by the backing, never only declared; a conflict is a lease refusal naming both deployments (D-HW-8). A deployment that mounts a volume through the one it is written in (D-VOL-8) takes its lease as any other, never conflicts with that one, and cannot write where that one only reads (D-VAL-18). | volume |
| D-VOL-7 | A volume's `from:` is optional: without it the volume starts empty; with it the volume starts as an `oci` source's artifact, a box's content at the mount's guest path, or a clone of another volume. A box's own content at a declared mount point is the implicit volume's `from:` by default. | volume |
| D-VOL-8 | A volume has no venue: its driver's `realize` answers its place (`#VolumePlace`), the directory that holds its files (for an encrypted volume one within its plaintext, so it is missing whenever that is not mounted) or the name its engine or cluster keeps it under. Every other deployment's driver answers a venue, and core refuses an answer that does not fit the subsystem. Core realizes the volumes a deployment mounts after its `bind` and before its `admit`, sets them running before every start it makes of it, and stops or removes none while it runs. It gives the deployment's driver their places, by mount name, in the input of `admit` and `realize`; that driver never derives one, nor creates a missing one. A volume written inside a deployment is realized where that deployment itself runs: on the host, or in its parent's venue, which the volume's driver then gets as `parent`; it reads the roots of D-STORE-1 there through `exec`, as the user `exec` runs as. A deployment mounts a volume realized where it runs, or one that the deployment it is written in mounts: its place is then the directory where that one has it mounted. Core refuses any other before `admit`, naming the deployment and the volume. | volume |
| D-PULL-1 | A `pull` entry is one row of `#PullAlt`: `url` (a download, optionally pinned by `sha256`, credentialed by a `secret` the deployment uses, optionally `extract`ed), `command` (a tool of the box, with its `guard`, the services it waits `after`, and `background` to let the deployment become ready before it completes) or `source` (a source placed under `to`). A new way to fill a volume is a row. | volume |

## 18. Names, references and fetching

### 18.1 Name forms

| Form | Example | Resolves to | Allowed in |
|---|---|---|---|
| short name | `redis`, `k3s-vm.cluster` | a node of this project, on the command line one of the call (D-REF-2); dots walk into inner nodes | documents and CLI |
| namespaced name | `devtool.ripgrep` | the node of the repository the `import:` binds to that namespace | documents and CLI |
| repository reference | `@github.com/opencharly/devtool:main` | the repository at that tag or rev (D-REF-3) | an `import:` or `plugin:` entry |
| remote node name | `opencharly/arch@v2026.276.1200:workstation` | the node in that repository at that tag or rev (D-REF-7) | CLI only |

| ID | Requirement | Owner |
|---|---|---|
| D-REF-1 | A document names a node by its short or its namespaced name, on every reference field alike; the command line also takes the form of D-REF-7. A dotted name's first segment is a namespace if one with that name exists, otherwise a node of this project (D-VAL-4). An `import:` or `plugin:` entry writes a repository reference, not a node reference (D-REF-3), and no reference field takes one: a node of another repository is reached by the namespace of the `import:` that names the repository. | core |
| D-REF-2 | A short name in a document names a node of its project, and one on the command line a node of the call (D-ROLE-7), in a project and outside one. Any other is an error, unless the requirement of its field says what it names (D-VOL-2): there is no search path, no catalog and no fallback. | core |

### 18.2 Imports

<!-- example: imports context owner=core -->
```yaml
repo: example/lab
import:
    arch: '@github.com/opencharly/arch:v2026.276.1200'
    devtool: '@github.com/opencharly/devtool:main'
    charly: '@github.com/opencharly/charly:v2026.276.1200'
    cachyos: '@github.com/opencharly/cachyos:latest'
    lab: '@gitlab.com/example/shared:3f1c0a9d2b4e6f8091a2b3c4d5e6f708192a3b4c'
    demo:
        path: ../demo
```

| ID | Requirement | Owner |
|---|---|---|
| D-REF-3 | A repository reference is written in one form, `'@<host>/<owner>/<name>:<tag or rev>'`, for every host and in every document: the value of an `import:` or `plugin:` entry. An `import:` may instead name a directory as `{path}`; a `plugin:` entry may not, because a document never says where a developer's working tree is (D-REF-9). Where a repository is named without a tag or a rev — a document's `repo:`, a harness's `checkout:`, a marketplace's `codebase:` and the CLI (D-REF-7) — its name is `<owner>/<name>` on GitHub and `<host>/<owner>/<name>` on any other host. | core |
| D-REF-4 | A namespace names its repository, in the singular; its recommended form is the repository's own name. | core |
| D-REF-5 | `charly box reconcile` moves a repository reference at a CalVer tag older than the newest release its host lists when the command runs (D-PROTO-18) to that release, is the only command that does, and prints the diff. Repository names as arguments limit it to those repositories. It asks only for repositories written at a CalVer tag. These are errors before it asks for any release: a refused document (D-PROTO-17), with or without arguments; an override (D-REF-9) of a repository it would ask for; and an argument that no reference at a CalVer tag names. A release it cannot learn is an error too. After an error it writes nothing. It moves nothing else: a rev, a branch, `latest`, any other tag and an image reference stand as their author wrote them. | core |
| D-REF-6 | An imported project resolves its own names through its own imports, which the importer does not see, and its words through its own `plugin:`, as D-PLUG-8 says for every project: a word is served by the plugin of the project that writes it, wherever its node is built or realized. A node is parsed, validated and resolved in the scope of the project that defines it, and what is built or realized from it, its words excepted, in the scope of the node that is built or realized. A project reached at a tag or a rev has no `{path}` import: one that has is a load error naming it. One load may hold a repository at several revs, each its own project; entries that reach one rev by different tags are one project. | core |

### 18.3 References on the command line

```bash
charly box build web-shell                                            # short name
charly box build arch.workstation                                     # namespaced
charly box build opencharly/arch@v2026.276.1200:workstation           # a released repository on GitHub
charly box build gitlab.com/example/lab@v2026.276.1200:web-shell      # a released repository on another host
charly box build opencharly/arch:workstation                          # the tag `latest`; prints the rev
charly box build opencharly/arch@main:workstation                     # a branch; prints the rev
```

| ID | Requirement | Owner |
|---|---|---|
| D-REF-7 | A remote node name is `<repo>[@<tag or rev>]:<name>`, with `<repo>` a repository's name (D-REF-3). Without `@…` the tag is `latest`. Every resolution prints the repository, the tag and the rev it used. | core |
| D-REF-8 | A remote node name is accepted wherever the CLI takes a node; there is no `--repo` flag. | core |
| D-REF-9 | `CHARLY_REPO_OVERRIDE` is the one way to run, from a working tree, a repository that documents name at a tag or a rev, for test and development; a branch or a commit is what a document names itself (D-REF-11): comma-separated `<repo>=<path>` pairs, `<repo>` a repository's name (D-REF-3) and `<path>` that of a working tree. In that invocation every reference to the repository resolves to that tree, whatever tag or rev it names, and so does every word its built-in plugin would serve (D-PLUG-8); it declares nothing, so a word nothing serves without it stays an error (D-PLUG-4). A plugin of the repository is built on the host, never the copy the binary carries (D-CORE-4), takes its plugin candy, CUE module and repository document from that tree, and runs as one plugin wherever it is named. What is recorded and reported for it is the path: a working tree has no rev, and none is made up for it. `charly box reconcile` refuses to write a reference to the repository, and `charly box validate` reports it (D-PLUG-6). No document writes it: a `charly.yml` reads the same with and without it. | core |
| D-REF-10 | A pin is what a tree records of another repository: a submodule's commit, a repository reference's tag or rev, a module requirement on an `opencharly` module, a workflow's reusable reference. When a change edits a repository, every pin of that repository moves to its producer's newest release, or names a tag that follows it (`latest` or the producer's default branch), and a release that appears while the change is open is adopted before it lands. The one exception is an umbrella repository, which only tracks the repositories it pins: a change to it moves only the submodule pins it changes, each to the tip of its declared branch, and a pin that equals another pin follows that one. A repository no change edits keeps its pins, and D-PLUG-9 says which plugins keep working at the release they are tagged with. A pin is never held below its producer's newest release because something fails there: the failure is fixed at its owner (D-LAW-5). A gate checks this, with no exemption list. | org |
| D-REF-11 | Every repository is addressed by a **tag** or a **rev**, and nothing else. A rev is a commit, forty hexadecimal digits; anything else is a tag: a git tag, CalVer or any other, or a branch, and where a git tag and a branch share the name the git tag is meant; a name in the CalVer form is only ever a git tag. `latest` is the repository's newest CalVer release, and an error when it has none. A tag resolves to a rev; the rev is what is fetched, runs, is recorded in state and is printed. A tag that need not resolve again (D-STORE-5) asks no host; a host that is asked and does not answer is an error. Core asks a git host and an image registry with the access the user's own git and container logins give; without one that suffices, the error names the repository. | core |

## 19. A complete project

Its plugin closure holds the plugin of every word it writes, so none is left to the last step of D-PLUG-8.

<!-- example: complete-project owner=org -->
```yaml
repo: example/hello
plugin:
    candy:    '@github.com/opencharly/plugin-candy:v2026.276.1100'
    check:    '@github.com/opencharly/plugin-check:v2026.276.1100'
    command:  '@github.com/opencharly/plugin-command:v2026.276.1100'
    cpu:      '@github.com/opencharly/plugin-cpu:v2026.276.1100'
    endpoint: '@github.com/opencharly/plugin-endpoint:v2026.276.1100'
    http:     '@github.com/opencharly/plugin-http:v2026.276.1100'
    init:     '@github.com/opencharly/plugin-init:v2026.276.1100'
    local:    '@github.com/opencharly/plugin-local:v2026.276.1100'
    memory:   '@github.com/opencharly/plugin-memory:v2026.276.1100'
    os:       '@github.com/opencharly/plugin-os:v2026.276.1100'
    pod:      '@github.com/opencharly/plugin-pod:v2026.276.1100'
    service:  '@github.com/opencharly/plugin-service:v2026.276.1100'
    source:   '@github.com/opencharly/plugin-source:v2026.276.1100'
    vm:       '@github.com/opencharly/plugin-vm:v2026.276.1100'

fedora-43:
    os:
        description: Fedora Linux 43.
        family: fedora
        version: "43"
        package_manager: dnf
        init: {container: supervisord, system: systemd}
        inherit: [fedora]
        inherit_package: [glibc-langpack-en]
        bootstrap: {install: "dnf --installroot=/rootfs -y", package: [systemd], cache_mount: [/var/cache/dnf]}
        workaround: "dnf5 leaves a partial metadata cache when a mirror flakes; the build re-runs it once"
        format: {dnf: {validate: ["systemd-analyze verify"], local_package: [charly-repo]}}
        base_user: user
        bootstrapper: {pacstrap: /usr/bin/pacstrap}
        bootloader: grub2
        disk_layout: {efi: /dev/sda1, root: /dev/sda2, swap: /dev/sda3}
        installer: {answer: /etc/charly/answers.toml, volume: oemdrv}

supervisord:
    init:
        description: supervisord as the container init.
        format: supervisord

systemd:
    init:
        description: systemd as the system init.
        format: systemd

fedora-43-image:
    source:
        description: The official Fedora 43 container image.
        oci: registry.fedoraproject.org/fedora:43
        os: fedora-43

hello-web:
    description: A tiny web server on port 8080 that serves a greeting.
    package: [python3]
    file:
        /srv/hello/index.html: {content: hello from charly}
    service:
        hello-web:
            exec: python3 -m http.server 8080 --directory /srv/hello
    provide:
        endpoint: {http: {port: 8080, protocol: http}}
    on:
        - node: hello-pod
        - node: hello-vm
    step:
        - check: the page is served
          http: {url: "http://127.0.0.1:8080/", body: {contains: hello from charly}}
          retry: {until: 30s}

hello-box:
    description: Fedora 43 with the hello web server; runs as a pod and as a VM.
    from: fedora-43-image
    require: [hello-web]

hello-pod:
    pod:
        description: The hello box as a rootless pod, its page published on a port derived for it.
        from: hello-box
        publish: {http: {}}
        disposable: true
        step:
            - check: the page answers on the published port
              http: {endpoint: http, body: {contains: hello from charly}}
              on: {host: {}}

hello-pod-checked:
    description: Capture of hello-pod after its checks pass.
    from: hello-pod

hello-pod-copy:
    pod:
        description: A second pod started from the capture.
        from: hello-pod-checked
        publish: {http: {}}
        disposable: true

hello-vm:
    vm:
        description: The same hello box as a VM.
        from: hello-box
        publish: {http: {}}
        need: {cpu: {core: {count: 2}}, memory: {ram: {size: 2Gi}}}
        disposable: true
        step:
            - check: the service runs in the guest
              service: {name: hello-web}

hello-vm-checked:
    description: Capture of hello-vm after its checks pass.
    from: hello-vm

hello-vm-next:
    vm:
        description: A VM from the capture, with jq added to the running guest.
        from: hello-vm-checked
        disposable: true
        extra:
            local:
                description: Adds jq to the running guest.
                jq:
                    description: The jq JSON processor.
                    package: [jq]
                    step:
                        - check: jq runs
                          command: jq --version
```

```bash
charly box validate                 # the plugins, their words, and how each runs (D-PLUG-6)
charly check run hello-web          # realizes check-hello-pod and check-hello-vm, checks, removes them
charly deploy add hello-vm-next     # realizes and captures hello-vm first if needed
```

---

# Part IV — Runtime, CLI and repositories

## 20. Store, state and configuration

| ID | Requirement | Owner |
|---|---|---|
| D-STORE-1 | Every charly-owned path is resolved from these roots, and the plugin host and every plugin it serves resolve the same ones, a plugin by asking core (D-PROTO-24): configuration `$XDG_CONFIG_HOME/charly` with search path `$XDG_CONFIG_DIRS/charly`, data `$XDG_DATA_HOME/charly` with search path `$XDG_DATA_DIRS/charly`, state `$XDG_STATE_HOME/charly`, cache `$XDG_CACHE_HOME/charly` (the compatibility override `CHARLY_CACHE_DIR`, used verbatim), runtime `$XDG_RUNTIME_DIR/charly`. The roots follow the XDG Base Directory semantics; an empty or relative XDG variable takes the specification's default, and an unset `XDG_RUNTIME_DIR` falls back to the state root. Each XDG input has a charly-only override — `CHARLY_CONFIG_HOME`, `CHARLY_CONFIG_DIRS`, `CHARLY_DATA_HOME`, `CHARLY_DATA_DIRS`, `CHARLY_STATE_HOME`, `CHARLY_CACHE_HOME` and `CHARLY_RUNTIME_DIR` — which takes precedence for charly over its XDG input. The `CHARLY_*_HOME` and `CHARLY_*_DIR` overrides name a COMPLETE charly root (an absolute path, not an XDG base); the `CHARLY_*_DIRS` overrides name a colon-separated list of COMPLETE charly directories (not XDG bases). A relative or empty value is invalid and is ignored, so the XDG input's default applies; when both cache overrides are set, `CHARLY_CACHE_HOME` wins. It additionally honours `CHARLY_REPO_CACHE` (decided by the design's keeper, 2026-11-20 — no CHARLY_ variable is dropped): when set, it names the remote-repo `repos` directory verbatim; it is a path-naming compatibility override, never a root override, and it never moves any other root. | core |
| D-STORE-2 | The local document's host fields hold only what the host's keeper sets — one driver per subsystem (D-DRV-1), the leasable host resources (D-HW-4), whether the OS packages a plugin needs may be installed on the host (D-STORE-9), the ports charly may lease (`port_range`), and each plugin's own section, keyed by its word, under its own schema (D-STORE-15, D-STORE-16). | core |
| D-STORE-3 | One content-addressed store holds every cached item: fetched repositories, CUE modules, plugin binaries, load results, the content of copied files (D-IR-9) and artifacts. Its on-disk form IS an OCI Image Layout, and no other on-disk cache format exists: a store tree is that layout and nothing else — no `.lock`, no `locks/`, and no sidecar file of any kind. A view is a derived, hardlinked reconstruction of an entry for a consumer that needs real files; it is not a second store and holds no content of its own. The payload/validity split that keeps a resolution record out of the payload's digest is D-STORE-6. Entries are immutable, keyed by input digest, published by atomic rename; reads take no lock. | core |
| D-STORE-4 | The key of a plugin binary built on the host (D-PLUG-4, D-REF-9) covers its module source, `go.sum`, the toolchain and the platform; the key of a pulled binary is its plugin's repository and rev and the platform. | core |
| D-STORE-5 | A tag resolves to a rev, and an image tag or a download that carries no `sha256` to a digest, before anything reaches the store, and state records what it resolved to. A CalVer tag never resolves again; everything else resolves again only on `--refresh`, an option of every command. | core |
| D-STORE-6 | Stored payloads contain no timestamps or absolute paths unless they are inputs. Validity metadata — which necessarily carries a resolution time — lives in the entry's config blob, deliberately outside the payload digest, and that split is a requirement rather than a compromise: never "fix" it by stripping the validity record or by polluting a payload with it. | core |
| D-STORE-7 | `charly clean` keeps what state references and what a running command uses, and evicts the rest down to its section's `budget`; locks die with their holder. It never touches the data root (D-STORE-12). | core |
| D-STORE-9 | `local_install` is `false` by default, so charly installs nothing on the host that runs it unless the host's keeper enables it. `charly local-install` (§22) is the one command that installs OS packages on that host: those (D-CANDY-6) of every plugin of the plugin closures of the call's project, its own plugin candy included, and of the local document (D-PLUG-4, D-PLUG-5), and of every built-in plugin that serves any command, a word they write, an api one of these plugins calls or a driver the host selects (D-PLUG-8, D-DRV-1); it refuses while `local_install` is `false`, unless `--local-install` enables the install for that invocation. While the switch is `false` every other path reports the missing packages of the same plugins (`charly doctor`) or fails naming them — never installs. | local-install |
| D-STORE-10 | The store is served, read-only, as an image registry to what pulls images by itself, such as a cluster's nodes; a driver brings an image to its own engine as D-PROTO-22 says. A built image reaches a cluster through that view or by delivery into the engine store the cluster reads. The registry is a view of store entries (D-STORE-3), never a second copy, and nothing it serves is fetched again from a public registry. | core |
| D-STORE-12 | `$XDG_DATA_HOME/charly` holds durable user data that cannot be re-derived — SSH keys, VM disks and per-VM state, bind and encrypted volumes (`volume/`, D-VOL-3); an encrypted volume's plaintext is a mount in the runtime root, never stored. It never holds a cached item: a built image or artifact remains the cache store's (D-STORE-3, D-STORE-10), and `charly clean` never evicts the data root (D-STORE-7). | core |
| D-STORE-13 | A host path a document writes is a literal absolute path, or a path relative to `~/` or to a root token — `$CHARLY_CONFIG_HOME`, `$CHARLY_DATA_HOME`, `$CHARLY_STATE_HOME`, `$CHARLY_CACHE_HOME`, `$CHARLY_RUNTIME_DIR` for charly's own roots, `$XDG_CONFIG_HOME`, `$XDG_DATA_HOME`, `$XDG_STATE_HOME`, `$XDG_CACHE_HOME`, `$XDG_RUNTIME_DIR` for another application's — and one function expands it through the resolver (D-STORE-1), so a relocated root moves every path written against it. | core |
| D-STORE-14 | A repository's document writes a host path — a field the schema types `#HostPath` — only in the token or `~/` form; a literal absolute host path is the local document's alone. A guest path, and a step's path in the venue it runs in, is not a host path. | core |
| D-STORE-15 | How this machine builds stands in the section of the plugin that acts on it: `box` holds `concurrency` — how many boxes build at once; `candy` holds `action_concurrency` — how many IR actions of one build run at once, `auto` taking the host's CPU count up to `action_concurrency_limit`; `context_ignore` — paths kept out of every build context; `cache` — where the build cache is kept between builds: in the `image`, in an image `registry`, in the CI runner's own cache (`ci`, D-NAME-3), or `none`; and `daemon` — the build daemon's own settings (S10). A repository's document carries none of them (D-DOC-2): a build tunable is the machine's, never the project's. | box |
| D-STORE-16 | The section of `clean` (`#CleanSection`) holds what `charly clean` keeps: `retention.image` — the newest tags of each box — `retention.check_run` — the newest check-run records of each check instance — and `budget`, the size of the store. Pruning is `charly clean`'s alone, and a repository's document carries none of it (D-DOC-2). | clean |

**The local document.** The machine's own `$CHARLY_CONFIG_HOME/charly.yml` is a `#Document` like any
repository's: it `import:`s the repositories it deploys from and declares this machine's deployments and
volumes as its own nodes, and it never merges into a project document (§11.3). Its top-level host fields —
`driver`, `resource`, `local_install`, `section`, `port_range` — and every **host-bound**
field — a published port, a mount's or volume's `host`, a `connect:`, the `image_registry` boxes are
published to — are written there, or under a `default:`, and nowhere else.

| ID | Requirement | Owner |
|---|---|---|
| D-DOC-1 | A repository's `charly.yml` and the local document are one schema, `#Document`; there is no separate configuration shape. | core |
| D-DOC-2 | A host field, and a host-bound field outside a `default:`, appear only in the local document; in a repository's document they are an error naming the field and the two places it may go. | core |
| D-DOC-3 | The local document references repositories through `import:` and never merges into a project document. | core |
| D-DOC-4 | The local document's writers are exactly `charly deploy add`, `charly deploy del`, `charly config` (with `config setup`) and `charly migrate`, and no person writes it; D-CLI-2 refers here for them, and D-PROTO-19 says how they reach it. A candy of a plugin outside the first-party set (D-PLUG-7) that lists `local_document` is a load error naming the candy and the row. `deploy add` writes the deployment — its `description`, taken from the box, and its `from:`, or for a `local` its `connect:` and its `require:`, with the `import:` of each repository these name — and the placement of every volume it mounts that is not yet placed: for an implicit inner volume, the mount's `host` at `$CHARLY_DATA_HOME/volume/<deployment>--<mount>`; for one mounted by a name without a dot, its top-level `volume` node with `description` and `host` at `$CHARLY_DATA_HOME/volume/<name>`, which every later deployment naming it reuses; for a dotted name, whose node is there already, nothing. Each `host` is written in root-token form (D-STORE-13). `charly deploy add <name> <box>` writes the box as a `pod`, or as the kind `--kind` names, and takes a box of the project or a remote node name (D-REF-7), whose `import:` keeps the tag as it was given: a deployment at `latest` moves to the newest release with `charly update <name> --refresh`, its volumes kept. Given a box or a connection for a name that is already a node of the call (D-ROLE-7), `deploy add` is an error naming that node and its document, and writes nothing; given the name alone, it realizes the node that is there and writes no deployment. `config` sets a host field (D-STORE-2), changes a placement or tightens a lease; `migrate` writes the same shape from an earlier document, keeping each volume's current directory. Realized values — derived and `auto` ports, resolved images, leases — live in state (D-DEP-5) and are never written into a document. | core |

### 20.1 The audit record

The audit record is an append-only record of every action and its outcome, with a read path of its
own; a log is neither. Records live in the state root (D-DEP-5), so they inherit its durability.

| ID | Requirement | Owner |
|---|---|---|
| D-AUDIT-1 | Every mutation and every authority decision appends **exactly one** record. A decision that leaves no record is unverifiable, which is why this is a requirement and not an option. | audit |
| D-AUDIT-2 | A record names **who** acted, in `identity:`, and a mutation and an authority decision use the **same** field — authority is the grant of a need (§8), not a separate concept. | audit |
| D-AUDIT-3 | A record never holds a secret value. A value that must be referenced is `#Redacted`, because an audit that holds a secret is a leak with a timestamp. | audit |
| D-AUDIT-4 | A record is **append-only**: `audit` writes one, and no method of the method table mutates or deletes one. | audit |
| D-AUDIT-5 | A record's `action:` is a charly verb or mutation word, never a foreign system's own verb (D-IR-5). | audit |

## 21. Secrets, trust, concurrency

A secret travels one way. A node names it under `need:` or `use:`. Its value is kept by the
selected secret driver (D-SEC-1), which the `secret` command manages, or in a host file that a `use:` entry names
with `src`. When the deployment is realized, the type's `bind` returns the binding; how it reaches the venue is D-CAP-9 and D-SEC-2. Software that wants a file writes one from the secret's environment variable (D-SEC-2) when it starts.
The secrets a plugin's own calls read are served to the plugin by `get secret`, and reach no venue
(D-CAP-10).

| ID | Requirement | Owner |
|---|---|---|
| D-SEC-1 | A secret's value comes from the secret driver the local document selects (D-DRV-1), or from the host file a `use:` entry names with `src`. It never enters the content store, artifacts, labels, IR, state or output, nor a unit, manifest or script charly writes. | secret |
| D-SEC-2 | A deployment's running software and the steps that run in its venue receive a bound secret as the environment variable its name gives: in upper case, each `-` written `_` (`openai-key` is `OPENAI_KEY`). No two capabilities of one deployment name the same variable. | secret |
| D-SEC-3 | A secret is bound at realize (§8.3): no build step, artifact or box receives one. A secret under `need:` that has no value stops the deployment before anything is realized, naming it; one under `use:` stays unbound (D-CAP-1, D-CAP-3). A changed value reaches a deployment when it is realized again. | secret |
| D-SEC-4 | The command `secret` stores a secret under a name, replacing the value it had, lists the names and deletes one, in the selected secret driver (D-DRV-1), through `put`, `list` and `delete` (§4.6). It sends no `get` of a secret and prints no value, not even one it generated (D-SEC-1): whoever has to read one reads it with the backend's own program. Selecting another secret driver moves no secret: the host's keeper stores each again, and deletes the old ones while the old driver is selected. A deployment that already runs keeps the value it was realized with (D-SEC-3). A candy of a plugin outside the first-party set that lists the row `secret` under `host` is a load error, as D-DOC-4 says of `local_document`. | secret |
| D-CONC-1 | Any number of sessions run concurrently; shared data is content-addressed or lock-guarded; races are fixed at their cause. | org |

## 22. Command line

| Group | Commands |
|---|---|
| boxes | `box build <box> [--form image\|disk] [--emit]`, `box validate`, `box new`, `box pull`, `box push`, `box inspect`, `box list`, `box load <box> <deployment>`, `box merge`, `box reconcile`, `box set`, `box add-candy`, `box rm-candy`, `box write`, `box cat` |
| candy | `candy set`, `candy add-<fmt>`, `candy params` |
| deployments (every kind) | `deploy add [--emit]`, `deploy del`, `update`, `start`, `stop`, `restart`, `restore`, `status`, `log`, `shell`, `cmd`, `cp`, `console`, `display`, `forward`, `service`, `volume` |
| vm | `vm clone`, `vm import`, `vm import-container-disk` (the authored-file writers; the VM surface itself is §17.6) |
| checks | `check box`, `check step`, `check live`, `check harness`, `check run`, `check list`, `check report`, `check note`, `check stop`, `check scope`, `check last-tag`, `check self-evaluate`, `check list-harness` |
| agents | `agent …` (runtime, session, run, followup, steer, dispatch, delegate, team, federation, terminal, incident, rca, recover), `tui` |
| project | `pipeline`, `migrate`, `doc generate`, `marketplace generate`, `review`, `release-package` |
| hive coordination | `hop …` |
| host | `secret`, `config` (`config setup` writes), `cache`, `clean`, `doctor`, `local-install [--local-install]`, `preempt`, `alias`, `audit`, `registry`, `mcp serve`, `version`, `help`, `udev install` |

A capture needs no command: building a capture box realizes and checks the captured deployment if
needed, then captures it. The interaction commands — `shell`, `cmd`, `cp`, `log`, `console`,
`display`, `forward` — are the venue accesses of §17.7; `start`, `stop`, `restart` and
`deploy del` are the one `transition` method, to `running`, `stopped`, both in turn, and `absent`;
`restore` is the method of D-CAPTURE-5. `pipeline` runs a pipeline (`run`), answers the gate it
waits on (`resume`), and installs, lists, removes or fires its `schedule:` (`schedule`), all under
the one command group the table names.

| ID | Requirement | Owner |
|---|---|---|
| D-CLI-1 | A command is typed as its word with each `_` written `-`. One command per operation, valid for every deployment kind and every driver; no kind- or driver-specific command groups (an application's commands: D-CLI-3). | core |
| D-CLI-2 | Only `box new`, `box set`, `box add-candy`, `box rm-candy`, `box write`, `box reconcile`, `candy set`, `candy add-<fmt>`, `candy params`, `udev install`, `vm clone`, `vm import`, `vm import-container-disk` and `migrate` write a repository's authored files; only the commands D-DOC-4 names write the local document; and each prints what it changed. | core |
| D-CLI-3 | Tools inside a deployment are reached with `charly cmd <deployment> <tool>`, and an application's own commands under its plugin's namespace (D-PLUG-7); there are no first-party per-application commands. | cmd |
| D-CLI-4 | Every command supports `--format json`; help and MCP tools are generated from the same command definitions. | core |
| D-CLI-5 | Every command works with only the `charly` binary installed, for projects whose plugins run at released revs (D-PLUG-4); the OS packages a plugin declares (D-CANDY-6) are the one further requirement, met by the host's own package manager or by `charly local-install` under D-STORE-9. | core |
| D-CLI-6 | `--emit` renders what a command would perform instead of performing it, and prints it: `box build --emit` prints the box's build input, and `deploy add --emit` prints the POSIX script that realizes the deployments through the `script` venue (D-VENUE-3). A command run with `--emit` changes nothing where it runs. | core |
| D-CLI-7 | The `hop` watch reads the authoritative tracker independently of notifications. A notification only prompts that read; it is not a message, a verdict or an approval. A watched session can recover its distinct unacknowledged results after interruption and does not receive an acknowledged result again. | hop |
| D-CLI-8 | **One definition per command.** A command plugin defines for its word one `#Command`: a `#CommandRow` where the word is a command itself (`status`), or a `#CommandTable` where it has subcommands, with one row for each, keyed by the words typed after it (`build`, `new project`). A row has the `deadline` (D-PROTO-8), `mutates` (D-DEP-4), `interactive` (D-PROTO-26) and `argument`, a closed definition with a field for each argument: a required one must be typed, a default fills in one that is not, and a bool is `false` until it is typed, as an option without a value. A command that mutates locks the deployment that the first argument in `place` names, where that is a reference (S9). `place` names the arguments typed by place, in order, no required one after an optional one. The last of them may be a list, which takes every further word that is no option. Otherwise `rest` may name a list that takes, after them, every word as it is typed, options included, as `charly cmd <deployment> <tool> …` needs. Every other argument is an option, `--` and its name with each `_` written `-`; a list is typed as the option once for each value. Before `rest` begins, a word that starts with `-` is always an option. The doc comments of the definition, its rows and its arguments are the help (D-SCH-4), and none is missing. Core reads the command line by the definition, each word as the type of its argument, and starts no command that the definition does not have or whose arguments it refuses. The `config` of `run` holds the arguments by name, defaults included: directly for a `#CommandRow`, and under the key of the row for a `#CommandTable`. `format` is the form `--format` asks for (D-CLI-4). An option with the name of one that charly itself has (`charly --help` lists them), a missing doc comment, and a `place` or `rest` that breaks these rules are load errors naming the command and the argument. | core |

## 23. Verbs

A verb is a fact verb or a protocol verb, and each has its own table in `DESIGN.cue`. A **fact verb** observes
the state of the system its venue reaches; a **protocol verb** speaks one generic protocol to an
endpoint. Nothing else is a first-party verb.

<!-- schema: keys(#FactVerbAlt) -->
<!-- schema: keys(#ProtocolVerbAlt) col=2 -->
| Fact verbs | Protocol verbs |
|---|---|
| `command`, `file`, `package`, `service`, `process`, `port`, `user`, `group`, `mount`, `kernel_param`, `dns`, `interface` | `http`, `kube`, `display`, `cdp`, `dbus`, `mcp` |

Fact verbs observe what the content declared and what the system has. Every fact verb's input
names the thing it identifies, whether it is `present` (default `true`: it exists and is active —
installed, running, mounted, resolvable, up, listening), and a matcher for each attribute it observes:

<!-- example: fact-verbs owner=core -->
```yaml
plugin:
    candy:        '@github.com/opencharly/plugin-candy:v2026.276.1100'
    check:        '@github.com/opencharly/plugin-check:v2026.276.1100'
    command:      '@github.com/opencharly/plugin-command:v2026.276.1100'
    dns:          '@github.com/opencharly/plugin-dns:v2026.276.1100'
    file:         '@github.com/opencharly/plugin-file:v2026.276.1100'
    group:        '@github.com/opencharly/plugin-group:v2026.276.1100'
    interface:    '@github.com/opencharly/plugin-interface:v2026.276.1100'
    kernel-param: '@github.com/opencharly/plugin-kernel-param:v2026.276.1100'
    mount:        '@github.com/opencharly/plugin-mount:v2026.276.1100'
    service:      '@github.com/opencharly/plugin-service:v2026.276.1100'
    user:         '@github.com/opencharly/plugin-user:v2026.276.1100'

sshd-account:
    description: The SSH server's account, its group, and the host facts it relies on.
    package: [openssh-server]
    user:
        sshd: {group: [sshd]}
    step:
        - check: the sshd account exists with its own group, home, shell and linger
          user: {name: sshd, gid: 74, home: /run/sshd, shell: /usr/sbin/nologin, not_group: [wheel], linger: false}
        - check: the sshd group holds the account
          group: {name: sshd, gid: 74, user: [sshd]}
        - check: root has the number 0
          user: {name: root, uid: 0, gid: 0}
        - check: the loopback interface is up with a known MTU and both of its addresses
          interface: {name: lo, mtu: {equals: 65536}, address: [{equals: 127.0.0.1}, {contains: "::1"}]}
        - check: localhost resolves to every address it must
          dns: {name: localhost, server: 127.0.0.53, address: [{equals: 127.0.0.1}, {matches: "^::1$"}]}
        - check: the guest does not forward packets
          kernel_param: {name: net.ipv4.ip_forward, value: {equals: "0"}}
        - check: the socket backlog is at least 128 and below the ceiling
          kernel_param: {name: net.core.somaxconn, value: {ge: 128}}
        - check: the socket backlog is above 64
          kernel_param: {name: net.core.somaxconn, value: {gt: 64}}
        - check: the socket backlog is below 8192
          kernel_param: {name: net.core.somaxconn, value: {le: 8192}}
        - check: the maximum backlog is under 65536
          kernel_param: {name: net.core.somaxconn, value: {lt: 65536}}
        - check: the root filesystem is mounted from a known source with known options
          mount: {path: /, source: /dev/vda1, opt: [rw, relatime]}
        - check: the timezone link resolves into the zoneinfo tree
          file: {path: /etc/localtime, filetype: symlink, link_target: {contains: zoneinfo}}
        - check: the sshd config is the pinned one and belongs to root
          file: {path: /etc/ssh/sshd_config, sha256: {matches: "^[0-9a-f]{64}$"}, group_of: root}
        - check: the recorded session is a real capture and not an empty file
          file: {path: /tmp/session.mp4, size: {ge: 1048576}}
        - check: the sshd config rejects an unknown option
          command: sshd -t -f /etc/ssh/sshd_config.nonexistent
          expect_non_zero: true
        - check: the sshd configuration test needs no work
          command: sshd -t -f /etc/ssh/sshd_config
          skip_exit: 0
        - run: the host key directory is created if it is not there
          command: install -d -m 0755 /etc/ssh/keys
          guard: {creates: /etc/ssh/keys}
        - run: a one-shot host key refresh runs in the background
          command: ssh-keygen -A
          background: true
          guard: {unless: "test -f /etc/ssh/ssh_host_ed25519_key"}
        - run: the release manifest is rendered from its schema
          render: {schema: "#Release", config: {version: "2026.311.0226", channels: [stable]}, var: {channel: stable}, out: /tmp/release.yaml, format: yaml, strict: true, report: {kind: summary}}
          guard: {creates: /tmp/release.yaml}
        - run: the release announcement is filled into its skeleton
          render: {skeleton: /etc/charly/entry.tmpl, config: {version: "2026.311.0226"}, var: {channel: stable}, out: /tmp/entry.md}
          guard: {creates: /tmp/entry.md}
        - check: the rendered entry does not mention an internal host
          file: {path: /tmp/entry.md, content: {not: {contains: "10.0.0.42"}}}
        - check: the ssh daemon is enabled and the machine is otherwise healthy
          service: {name: sshd, scope: system, none_failed: true, ignore: [getty@tty1]}
        - check: the ssh daemon is enabled in the artifact before a box has it
          phase: artifact
          service: {name: sshd, scope: system}
```

| ID | Requirement | Owner |
|---|---|---|
| D-VERB-1 | A verb observes and never changes state: a state change is a field (§14.4), and the one step that changes state is a `run:` step (D-VERB-5). Which verbs exist is D-VERB-6. | core |
| D-VERB-2 | A verb shares its name with the field whose state it checks (`package`, `service`, `file`). The verb `package` asks the operating system only: a package of another manager (`pixi:numpy`, `helm:…`) is checked with a `command` that runs what it installed, by its full path unless its directory is on `PATH` (`path_append`). The documentation of the manager's plugin names that directory (D-PLUG-1). | core |
| D-VERB-3 | Step modifiers are defined once in `spec`: every step takes `id`, `run_as` and `timeout` (default `60s`); a `run:` step adds `scope` (D-IR-8); checks add `phase` (D-VERB-7), `retry` (`#Retry`: re-run the check while its result does not match, until a deadline, for a bounded number of attempts or until the tries stall, `interval` apart, default `2s` — the same repetition a stage takes, D-FLOW-2), `on` (where the check runs: by default its deployment's venue, `{host: {}}` the host's, or `{node: …}` another node's — a box's is its check instance, D-CHK-3), `exit_status` (default `0`), `stdout` and `stderr`. A matcher is exactly one comparison; `not` negates one and `json` applies one at a JSON path. The step vocabulary is one for every deployment kind and form: no step is specific to one kind, and a deployment check's `phase` is the deployment lifecycle (D-VERB-7), not a variant of the kind. | spec |
| D-VERB-4 | A verb with several operations takes one operation key (`kube: {resource: …}`), never a `method:` string; operation inputs use plain field names, and a wait is the `retry` modifier, never an operation. | core |
| D-VERB-5 | A step has exactly one intent, and the step table (`#StepAlt`) has one alternative per intent. A `run` step carries its `guard` and exactly one of its `command` or its `render` block, and no verb (D-VERB-1, D-IR-2); a `check` step carries exactly one verb (`#Verb`); `harness_run` and `harness_check` carry none, and a `harness_check` names the venue accesses it may read as `evidence`. | spec |
| D-VERB-6 | A verb is a fact verb or a protocol verb (`#FactVerbAlt`, `#ProtocolVerbAlt`), never both. An application's own checks are `http` with JSON-path matchers, `command`, or a namespaced verb of its non-first-party plugin (D-PLUG-7); a plugin's internal operation is an `api` method (D-ROLE-3), never a verb. | core |
| D-VERB-7 | Only a check has a phase (§16.5). Each verb declares the phases it can observe, and the form of its input may narrow them. A fact verb observes `artifact`, `ready` and `deployment`, because the artifact's instance starts the init and services it declares. A protocol verb observes `ready` and `deployment` only, and so does a `port` check of an endpoint (D-VERB-10). A check that writes no phase has `artifact` when it can observe one and `deployment` otherwise; a check with `on:` or of a deployment's own `step:` never has `artifact` (D-DEP-8), and a `harness_check` observes a deployment. A phase the check cannot observe is a load error. | core |
| D-VERB-8 | An `http` check names either a `url` or an `endpoint` its stack provides. A `url` is reached, and a `ca_file` read, from where the check runs, as the program there would. The endpoint form takes the scheme from the endpoint's `protocol`, and the host, port and path from its address, resolved where the check runs and reached as D-VERB-9 says — the published host port when the check runs on the host, which for a check instance is the port its `auto` publication leased (D-CHK-2) — so the address is written once, where the endpoint is provided (D-CAP-8). | http |
| D-VERB-9 | A verb's `check` receives `#CheckInput`. Its `config` holds exactly one key: the verb's word without its namespace (D-PLUG-7). The key's value is what the check writes for the verb, with the defaults of its schema filled in, and the verb's definition describes this value alone (D-SCH-10). So `command: echo hi` is sent as `{"command": "echo hi"}`, `port: {port: 8080}` as `{"port": {"port": 8080, "present": true}}`, and `strata.status: {}` as `{"status": {}}`. No step modifier is in `config`: `phase` and `run_as` stand beside it, and core applies the others itself (D-ROLE-5). A plugin answers `invalid` to a key that is not the word of the verb called (D-PROTO-6). Beside `config` and the resolved `venue`, `#CheckInput` carries the context core resolves for the run: the check's `phase` (D-VERB-7); the observed OS words `os`, most specific first (D-SRC-2), which `package_map` resolves against; the host-side TCP dial ceiling `dial_timeout` (declared default `3s`); and `endpoint`, the stack's provided endpoints each resolved where the check runs (`#ResolvedEndpoint`, D-VERB-8, D-CAP-8); its port is one of the venue the check runs in, and a verb reaches every port of that venue by `forward` (D-VENUE-5). | core |
| D-VERB-10 | A `port` check names exactly one of a `port` and an `endpoint` its stack provides, and `present`, true by default, says whether the check expects a program there. With `port` it observes whether a program listens on that TCP port where the check runs, on any address, loopback alone included. With `endpoint` it opens one TCP connection to the endpoint and watches it for at most `dial_timeout`: a program is there when the connection carries a byte from it or is still open when the time ends, and none is there when the connection is refused, does not come about in that time, or closes without a byte. The last is how a forwarder answers when no program is behind it, so a program that closes every connection at once is not found this way. The endpoint is resolved and reached as D-VERB-8 says; a check on the host therefore uses its published port. The check is an error, whatever `present` says, when the stack does not provide the endpoint, when the endpoint's `transport` is not `tcp`, or when only a published port would reach it and it is not published. The `endpoint` form observes `ready` and `deployment` only, as an `http` check does (D-VERB-7). | port |
| D-VERB-11 | What a check writes for its verb (D-VERB-9) names each user, group, service and interface as the system calls it, also in a list, and as the owner or the group of a file. Such a name is one another system gave (D-NAME-2: `getty@tty1`, `eth0.10`). The number of a user or a group there is 0 or more (`#AccountNumber`), because `root` has 0. | spec |

## 24. Repositories

| ID | Requirement | Owner |
|---|---|---|
| D-REPO-1 | A repository is a unit of ownership and release, never a unit of content; one word's plugin lives in one repository, `plugin-<word>`; candies of one family share a repository. | org |
| D-REPO-2 | Vocabulary data nodes live in the repository of the operating system or domain that owns them. | org |
| D-REPO-3 | Example plugins live in one examples repository and never ship in a release. | org |
| D-REPO-4 | Every requirement of this document, every example and every definition of `DESIGN.cue` names one owner, the module whose design it is: `org` for what binds every repository, `core`, `spec`, `sdk`, or the word of the plugin that owns it, spelled as in its repository's name (`kernel-param`, D-PLUG-1). A requirement's owner is its table's `Owner` cell, an example's is the `owner=` of its marker, a negative case's is the owner of the requirement it tests, and a definition's is written once: its `@vocab` on a vocabulary table (`registry` being `core`), its `@owner` on any other. A definition that is a shape of a word's own body takes that word (D-SCH-3), unless another module uses it too (D-SCH-11); a requirement's owner applies only where no word names the shape. A derived word list, map or union (D-PAT-5) states none and takes its source's owner. | org |
| D-REPO-5 | A data repository holds what one pipeline publishes and nothing else: output derived from its inputs, validated against the schema of the plugin that derives it, and never authored by hand. Its only reader is that pipeline, which takes its last output as the input of its next run. | org |
