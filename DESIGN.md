# DESIGN.md — OpenCharly architecture

> **Status: normative.** This document and its schema `DESIGN.cue` define how charly, its
> contract module `spec`, its author library `sdk`, every plugin and every candy repository work.
> Code, configuration or documentation that diverges from them is a defect. A deviation amends
> them first, with a keeper sign-off.
>
> Requirements carry stable IDs (`D-<AREA>-<n>`); every sentence of a requirement is binding. A
> rule is stated in exactly one place; other places cite its ID.
>
> `bash scripts/design-check.sh` proves that this document, `DESIGN.cue` and every example agree
> (Appendix A).

## 1. Purpose and laws

charly is a **plugin host**. Core reads a project, links and validates it, routes calls, binds
capabilities and stores results, and nothing else. Every word an author writes beyond the
directives — every kind of node, every verb a step performs, every capability type, every command
beyond core's own — is served by a **plugin** over one protocol. What charly can do is the sum of
the plugins a project declares, and a new capability is a new plugin or a new row, never a change
to core.

The first-party plugins are one instance of that architecture: they compose **candies** into
**boxes**, build boxes into **artifacts**, bring them to life as **deployments** (pods, VMs,
Kubernetes clusters, configured hosts and agent workloads), and prove each result with the **checks** its
candies carry. Every example in this document uses a first-party word; none of them is a rule
about that word.

This document specifies the software and the documents it reads, as they must be when the work is
done; the shipped tool does not implement every part of it. Its words are the registry of §2, which
is stricter than the product README, the description of the shipped tool: where the README uses
another word for one of these terms, that word usually stands under "Not" in §2, beside the term
that replaces it. The name charly also stands for a way of working, for the factory that builds this software
and for the agents that work that way ([`GUIDANCE.md`](GUIDANCE.md)); none of that is specified
here. Where a requirement turns on who answers for something, the word is **keeper**: a role,
held by a person or an agent — whoever is responsible for a project, a host or a deployment: they
set it up, they decide what may be done to it, and the loss is theirs if it breaks. Each use says
what is kept: the design, a project, a host, a cluster.

The document follows the architecture. **Part I** is the plugin architecture: what core is, what a
plugin is, how the two talk, how plugins reach each other, how a plugin is built and declared, and
how capabilities wire plugins and nodes together. **Part II** is the schema foundation every
plugin's words are written in. **Part III** is what authors write with the first-party words, and
**Part IV** is the runtime, the command line and the repositories.

| ID | Law |
|---|---|
| D-LAW-1 | **One concept, one name, one form.** No synonyms, aliases, re-exports, fallback branches, dual code paths, or a second authored way to write one statement. A repository reference is one concept whose authored surface is field-scoped: an `import:` writes the manifest string for a GitHub repository and the map for any other host or a `{path}`; a pin writes the string; a `plugin:` entry and a `repo:` field write the map, so each import, pin and field has one authored surface (D-REF-3, D-VAL-24). |
| D-LAW-2 | **Nothing dead.** A kind, field, verb, command, definition or plugin with no authored use and no caller does not exist. |
| D-LAW-3 | **Core is a plugin host.** It reads, links, validates, routes, solves and stores. Every concrete kind, verb, capability type and behaviour lives in a plugin (§3.1). |
| D-LAW-4 | **Schema first.** Every shape has one CUE definition written with the patterns of §10.1; parsing, validation and Go code derive from it. |
| D-LAW-5 | **Fail loud at the source.** No hidden default in code, no degrade path, no self-healing, no blind retry or sleep. A default exists only where the schema declares it. A wait is a declared readiness condition with a deadline. |
| D-LAW-6 | **Authored files are input; state is output.** charly writes authored files only through the commands whose purpose is editing them (D-CLI-2). Derived state lives in the state root (§20). |
| D-LAW-7 | **Content addressing.** Cache keys and artifact names are digests of all inputs, never paths, clocks or mutable names. |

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
of them. An engine, a hypervisor, a cluster tool, a recorder or an application is data in a row; it is
never a kind, a verb, a command group or a plugin of its own. This is P1 and P2 applied to the whole
system, and it is what keeps the target small while losing no capability.

| # | Mechanism | The one concept | Its table | Sections |
|---|---|---|---|---|
| M1 | Content → IR | a candy's content compiles to the IR's actions; managers, builders, operating systems and inits are data nodes | `#Content`, `#ActionAlt` | §14.4, §16 |
| M2 | Artifact | `build(start, IR, form)` produces an image or a disk, by one builder | `#ArtifactRef`, the `build` method | §14.2, §14.3 |
| M3 | Deployment = kind × driver | every deployment kind is a row of the deployment-kind table; what drives a kind — and every other pluggable subsystem (an engine, a hypervisor, a cluster tool, an agent runtime, a secret backend) — is a row of the driver table chosen by the local document; a deployment is created where it is written or connected through a venue | `_deploymentKind`, `_driver` | §17.1, §17.6 |
| M4 | Need → grant | one table of capability types, each row stating what a need and a provide of it carry and whether it is a leasable host resource; capacity (cpu, memory, storage) is a need like any other; a deployment gets nothing it does not need, and its kind decides how — and at which lease — a need is granted | `_capability` | §8, §9 |
| M5 | Lifecycle and state | realize, one `transition` to a target state (running, stopped, absent), capture with a scope, restore; leases on every held resource | `_method`, `#GrantItem` | §14.3, §17.3, §9.2 |
| M6 | Venue | one table of venues; `connect:` writes one, a kind's `venue` method returns it resolved, and every interaction is one access it serves | `#VenueAlt`, `_access` | §17.7 |
| M7 | Observation | a step observes one fact or speaks one protocol, and matchers judge the result; a screen is one `display` protocol whatever transports it | `#FactVerbAlt`, `#ProtocolVerbAlt` | §23 |
| M8 | Store | one content-addressed store; every fetched or built thing is an entry, every consumer reads a view; a plugin reaches it, its own state and its secrets through one `get` and one `put` | `_hostMethod` | §20 |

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
and derived shape is spelled one way, so generation maps each to exactly one Go shape (§13).

| ID | Law |
|---|---|
| D-LAW-8 | **Mechanism, not instance.** A capability is a row of one of the mechanisms of §1.1. A new engine, hypervisor, cluster tool, recorder or application adds a row (a driver, a need, a grant, a verb input, a data node), never a kind, verb, command group, role or plugin of its own; a capability that fits no row amends a mechanism, here, first. |

## 2. Vocabulary — the closed term registry

These are the only terms for these concepts in code, schema, CLI, labels and documentation.
The "Not" column lists words banned outright: none appears in this document outside this
table, nor in any schema, code or CLI word (`scripts/design-consistency.sh` enforces it, plural
forms included). A registered term has one meaning; a second meaning gets its own term.

| Term | Meaning | Not |
|---|---|---|
| **document** | one `charly.yml` file | — |
| **project** | the documents under one root `charly.yml` with `repo:` | workspace |
| **directive** | a reserved top-level key of the root document: `repo`, `plugin`, `import`, `discover` | — |
| **node** | a named entry in a document, or a named mapping inside a body | entity |
| **identity** | a node's dotted path: `<name>[.<inner>…]` in its project; prefixed with `<namespace>.` when reached through an import | — |
| **kind** | a registered word that, as a key of a node, selects the node's schema and owning plugin | class |
| **candy** | a node with no kind key: a unit of content | layer, metalayer |
| **box** | a candy with `from:`: a stack of candies on a starting point | image-candy, template |
| **stack** | the ordered content of a box: its `from:` chain, then `require:`d candies, inner candies and own fields (D-CANDY-2) | — |
| **source** | a `source:` node: an external starting point with an origin and an `os` | base image |
| **origin** | how a source starts: `oci`, `disk`, `iso` or `bootstrap` | — |
| **os** | an `os:` node: an operating system's family, version, package manager, inits and boot content | distro |
| **artifact** | the built form of a box: an **image** (OCI) or a **disk** | — |
| **form** | which artifact a deployment needs: image for `pod` and Kubernetes workloads; for `vm`, the form its hypervisor boots — a disk, a root drive with the `os` kernel, or an image (§14.2) | — |
| **volume** | a `volume` node: a named store of bytes with its own lifecycle, which deployments mount (§17.8) | — |
| **mount** | a deployment's use of a volume at a guest path; a candy declares a **mount point** (§17.8) | — |
| **instance** | a deployment `from:` another deployment (D-DEP-9) | — |
| **check instance** | the ephemeral deployment `check-<entry>` that `charly check run` generates from one entry of a candy's `on:`, realizes, checks and removes (§16.7) | bed, roster |
| **local document** | the machine's own `charly.yml`, the one place its host fields and host-bound values are written (§20) | — |
| **default** | what applies where nothing more specific names a value: a `default` field or map entry (§14.5) | — |
| **capture** | a box whose `from:` names a deployment: that deployment's checked state | snapshot, golden image |
| **deployment** | a node of a deployment kind: `pod`, `vm`, `kubernetes`, `local`, `agent` | fleet, member |
| **host** | a machine charly applies to or runs on, reached by a `connect:` (the shell of the one charly runs on, ssh, or an IP-KVM) | — |
| **guest** | the system inside a `pod` (container) or `vm` | — |
| **venue** | where a deployment is reached: a container, ssh, the host shell, an IP-KVM, or the cluster API; every interaction is one **access** it serves (§17.7) | substrate |
| **access** | one kind of interaction a venue serves: `exec`, `copy`, `log`, `console`, `display`, `forward`, `power` (§17.7) | — |
| **driver** | a row of the driver table: the engine, hypervisor, cluster tool, agent runtime or secret backend that drives one pluggable subsystem, chosen by the local document (§17.6) | — |
| **isolation** | the boundary a deployment runs behind, beyond the kind's own: `microvm`, a guest kernel of its own (§9.1) | — |
| **restore** | returning a deployment to a capture it took (§17.3) | revert, rollback |
| **workload** | a `pod`, `vm` or `agent` inside a `kubernetes` node | — |
| **inner node** | a node written inside another node's body | child |
| **alongside node** | a node written beside a `pod` or `vm` kind key | peer |
| **step** | one entry of a `step:` list: one intent, its verb, modifiers | plan, feature |
| **intent** | a step's kind of work: `run`, `check`, `harness_run`, `harness_check` | — |
| **pipeline** | a `pipeline` node: the one workflow kind, a named set of stages run in the host venue (§15.1) | task |
| **stage** | one entry of a pipeline: steps, another pipeline, deployments to check, candies to check, or a question to the project's keeper | — |
| **phase** | what a check observes: `artifact` (the built artifact, in an instance that runs nothing), `ready` (a realized deployment, as the readiness condition its realization waits on, D-LAW-5) or `deployment` (a realized deployment once it is ready) (§16.5) | — |
| **verb** | the operation a step performs or observes: a **fact verb** (`command`, `file`, …) or a **protocol verb** (`http`, `display`, …) (§23) | probe |
| **operation** | one of a multi-operation verb's choices (`kube: {node: …}`) | — |
| **modifier** | a step field shared by every verb (`id`, `timeout`, `retry`, …) | — |
| **matcher** | a comparison applied to a result (`{contains: …}`) | — |
| **IR** | the ordered install actions a stack compiles to (§14.4) | emit plan |
| **action** | one IR entry | step kind |
| **capability** | a type and a name (`env: API_KEY`, `gpu: nvidia`, `api: image_load`), one row of the capability table (§8); a **host capability** is one of the types a host gives a deployment through its kind's grant (§9) | — |
| **provide** | a `provide:` entry: the node SETS the capability | — |
| **need** | a `need:` entry: the capability MUST be set, or the load fails; a need of a leasable type is also `exclusive` or not | `optional need`, `required need` |
| **use** | a `use:` entry: the capability CAN be set; when nothing sets it, the node has its `default:` or goes without | — |
| **binding** | one need or use paired with the one provide the solver chose; it is state, never authored (D-CAP-4) | — |
| **endpoint** | a provided port with its transport, and the protocol, path and host name it is reached by | — |
| **grant** | what a deployment kind gives a deployment to bind a need or use of a **host** capability (§9.1's matrix), or what an identity gives to bind an **authority** capability (§9.1's second instance). One verb for both, because authority **is** the grant of a need (D-AUDIT-2) | — |
| **lease** | a `shared` or `exclusive` hold on a host resource by a live deployment; its mode is the stricter of the need's request and the grant's mechanism (D-HW-8) | reservation |
| **plugin** | a candy with `module:`: the code that serves words | provider, kit |
| **role** | one of the typed plugin services, a row of `_role` (§4.2) | seam |
| **method** | one RPC of a role, of the plugin service or of the host service (§4) | — |
| **call** | one core→plugin request: a call header plus one method's input, answered by one reply (§4.5) | invoke, op |
| **host service** | the closed service core gives each plugin (§4.6) | host build seam |
| **registry** | the words of a load and the plugin that owns each | — |
| **tag table** | the definition that holds the alternatives of a key-tagged union, keyed by tag (S4) | — |
| **vocabulary table** | a table keyed by word whose rows carry each word's data; its word list is derived from it (S3) | — |
| **image registry** | an OCI distribution endpoint, with an optional namespace path under it, that images are pulled from and pushed to; the effective `image_registry` of a document's `default:` is where a box is published (D-CANDY-10) | — |
| **manifest** | a plugin candy's `provide:` of role words | — |
| **repository reference** | an `import:` or `plugin:` entry: `{repo, release, digest}`; an `import:` writes the manifest string for a GitHub repository, the map for any other host, or `{path}` for a directory; a pin writes the string; a `plugin:` entry and a `repo:` field write the map (D-REF-3, D-VAL-24) | — |
| **namespace** | a named scope: the name an `import:` binds a repository reference to, a deployment's scope. It is the FIRST SEGMENT of every namespaced reference (D-REF-1) | `import alias`, `import namespace` (the bare word also names a command and an ssh configuration entry, and neither of those is a scope) |
| **parameter** | the capability type of a value a node takes from whoever references it (§8); a candy's parameter is a bounded choice (`one_of`), never a substitution | — |
| **transition** | moving a deployment to a target state — `running`, `stopped` or `absent` — the one lifecycle method beside `realize` (§4.2) | — |
| **audit record** | an append-only record of a mutation or an authority decision and its outcome (D-AUDIT) | — (a log is a legitimate method word, so it is not banned; the record's own synonyms are not yet in use) |
| **release** | a repository's CalVer tag `vYYYY.DDD.HHMM` | — |
| **requirement** | a normative rule of this document, identified `D-<AREA>-<n>` | — |
| **digest** | a sha256 content address | — |

### 2.1 Naming rules

| ID | Requirement |
|---|---|
| D-NAME-1 | Every authored key is singular: kind words, verb words, operation names, directives, field names, capability types, namespaces, protocol words. A list-valued field is still singular (`package:`, `step:`). Keys ending in `s` that are singular nouns, names or predicates: `os`, `kubernetes`, `dbus`, `dns`, `bus`, `status`, `exit_status`, `process`, `progress`, `run_as`, `address`, `access`, `contains`, `matches`, `equals`, `creates`, `unless`, `harness`, `focus`, `ingress`, `artifact_min_bytes`, `artifact_min_dimensions`, `caps`, `fps`, `settings`. |
| D-NAME-2 | **Who chose a name decides its case.** A word charly or a plugin defines — a field, a kind, verb, intent, operation, capability-type, enum or driver word — is snake_case (`#Word`: `kernel_param`, `harness_check`, `on_failure`). A name the user chooses — a node, a namespace, an endpoint, a secret, a volume, a parameter — is kebab-case (`#Name`), and a top-level node's name never starts with `check-`, the prefix reserved for a check instance (D-CHK-2). Neither admits the other's separator, so a schema word never collides with a node name. Environment variable names keep their own case. |
| D-NAME-3 | A name says what the thing is in the user's terms. A tool name or an external system's own identifier appears only as a row value — a driver's `tool`, a word's `native` (`vhost_net: {native: "/dev/vhost-net"}`) — never as a word. |
| D-NAME-4 | One term per concept everywhere: CLI, schema, Go identifiers, labels, documentation (§2). A definition's name says its shape (§13), by a closed set of suffixes: a value (`#Os`), a tag table (`#SourceAlt`), a fragment (`#StepFields`), a row schema (`#DriverRow`), a unique list (`#RefSet`), a verb input (`#FileCheck`), a protocol message (`#BuildInput`, `#BuildOutput`); a vocabulary table (`_phase`) and its derived words (`_phaseWord`); a derived definition internal to the schema (`_#Body`). |

---

# Part I — Plugins: the architecture

## 3. Core, sdk, spec and plugins

OpenCharly is made of the kinds of module below, and each has one job:

- **`spec`** is the contract: the CUE definitions of the document envelope, the protocol, the IR,
  persisted state and the label contract, and the Go generated from them. It holds no mechanism.
- **`sdk`** is what a plugin is built with: the one entrypoint `Serve`, the role interfaces, the
  typed host client, the conformance harness and the shared mechanisms every plugin would
  otherwise write twice. It holds no domain.
- **core** (the `charly` module) is the plugin host: the loader, the registry, the solver, the
  stage driver, the transport and the host service. It holds no domain word.
- **plugins** hold every domain: each plugin owns a set of words end to end, in its own
  repository, with its own CUE module and its own release.

```
spec  ←  sdk  ←  charly (core)
              ←  plugins
```

The arrows are the whole import graph. A plugin never imports core and never imports another
plugin; it reaches core through the host service (§4.6) and other plugins through core (§5).

| ID | Requirement |
|---|---|
| D-MOD-1 | The import graph is exactly the arrows above; plugins never import core; core reaches plugins compiled into the binary only through the generated registry. |
| D-MOD-2 | Every type, function and constant is defined in exactly one module; re-exports and aliases do not exist. |
| D-SPEC-1 | `spec` contains the §10.2 packages and the code generated from them; no mechanism, no hand-written logic beyond behaviour methods on generated types. |
| D-SDK-1 | `sdk` contains `Serve` (the one plugin entrypoint, D-PROTO-1), the role interfaces, the typed host client, the protocol conformance harness (§4.7), and the shared mechanisms: executors (shell, ssh, container), the store (§20), locks, readiness waits, matchers, repository fetching, CalVer, check sessions and recording. |
| D-SDK-2 | `sdk` contains no domain logic or domain type; each package owns one mechanism, has no package-level mutable state, and has tests that fail without it. |
| D-CORE-1 | Core consists of: the CLI shell and its commands (§3.1), the loader and linker (§11–§12), its defaults resolver (D-DEF-3) included, the registry, one gRPC transport, schema composition and validation, the capability solver (§8), the stage driver (§14.3), the venue accesses (§17.7), leases, the store instance (built on the sdk store, §20) and its registry view, the protocol and host service (§4.3–§4.6), and the MCP server. |
| D-CORE-2 | Core contains no domain data and no kind, verb or capability-type word. Its words are the directives, the intents, the phases, the modifiers and step-level matchers, the role words, and the command words §3.1 assigns to it. |
| D-CORE-3 | Core uses no package-level singletons, no `os.Setenv`, no re-execution of its own binary and no fallback branch. |
| D-CORE-4 | Which plugins a release binary embeds is packaging data (`release.yml`), an optimization only: an embedded plugin runs only when a project declares that exact module, release and digest. |
| D-PLUG-1 | One concept is one plugin; a plugin owns its words end to end: schema, migration, validation, behaviour, steps and documentation. |
| D-PLUG-2 | Plugins that differ only in data are one plugin plus data nodes. |
| D-PLUG-3 | A plugin's release is stamped from its repository tag at build time. |

### 3.1 Ownership

Every concept and every word has exactly one owner. Other sections cite this table and never
restate it. The rows below core's own are the first-party plugin set: an instance of the
architecture, not a part of it. A new plugin adds rows; it never changes core's.

| Concept or word | Owner |
|---|---|
| directives, intents, phases, modifiers and step-level matchers, node tree, linking and the defaults chain (D-DEF-3), the namespace table and name resolution (D-LOAD-6), registry, solver, leases, the store instance and its read-only image-registry view (D-STORE-10), the venue accesses (§17.7), the protocol (§4.3–§4.6), the host service, deployment locks, the role words, the MCP server | core |
| the `box` and deployment commands of §22, `migrate`, `registry`, `version`, `help`, `mcp serve` (which of them write authored files is D-CLI-2) | core |
| the candy body, boxes, sources, the IR and its actions, artifact builds through the one builder (§14.3), the `os`, `init` and `builder` kinds | build plugin |
| `pod` (and its grants, its venue, its captures, the container-engine driver rows `podman`, `docker`, `containerd`) | container plugin |
| `vm`, `local` (and their grants, venues, captures, firmware, the hypervisor driver rows `libvirt`, `qemu`, `krun`, `firecracker`) | machine plugin |
| `kubernetes` (clusters, workloads, the cluster driver rows `kind`, `k3s`, the `kube` protocol verb, the `helm:` manager) | kubernetes plugin |
| the fact verbs and the `http` protocol verb (§23), the phases each verb observes (D-VERB-7), `instrument`, the `check` command | check plugin |
| the `display`, `cdp`, `dbus` and `mcp` protocol verbs | desktop plugin |
| the `harness` kind, the `pipeline` kind (the one workflow kind, §15.1), the `agent`, `tui`, `pipeline` and `review` commands, the `harness` capability type, the binding of `mcp` endpoints, and the agent-runtime driver rows `pi`, `tmux` | agent plugin |
| `packaging`, the `secret`, `config`, `cache`, `clean`, `doctor`, `preempt`, `alias`, `release-package`, `local-install` and `audit` commands, the `env` and `secret` capability types, and the secret-backend driver rows `secret_service`, `gpg`, `file` | operations plugin |
| the `skill`, `hook`, `marketplace` and `doc` kinds, the `doc generate` and `marketplace generate` commands | documentation plugin |
| the capability table (`_capability`): the host capability types `gpu`, `device`, `cpu`, `memory`, `storage`, `isolation`, `privilege`, `driver_api`, and the `endpoint`, `network` and `parameter` types | `spec` (envelope), granted by each deployment kind's `grant` |
| every other word: an application's commands and checks, a site's own kinds | its non-first-party plugin, under its namespace (D-PLUG-7) |
| which init runs services | the `os` node (container init for `pod`, system init for `vm`) |
| a `<manager>:` package prefix | build-time managers (`npm`, `cargo`, `pip`, `aur`, `flatpak`): a `builder` node, run in its own `box`, which `build_with:` selects when several builders serve the manager; apply-time managers (`helm`): the deployment kind |

## 4. Plugin contract and the core↔plugin protocol

Everything charly does beyond reading, linking, validating, routing, solving and storing is served
by a plugin (D-LAW-3). This section is the complete contract between core and a plugin: how a
plugin is declared, started and identified, which methods it serves, what every message looks
like, and what a plugin may ask of core. The messages are defined in `spec/protocol` (`DESIGN.cue`,
protocol part); this section names them and never restates their fields.

### 4.1 Declaration

A plugin is a candy with `module:` (the Go module serving it), at the root of its own repository —
exactly one per repository. Its `provide:` of role words is its **manifest**, the only declaration
of what it serves. A project uses a plugin by naming its repository in `plugin:` (§7).

<!-- example: plugin-candy -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

plugin-check:
    description: The check command and the fact verbs.
    module: github.com/opencharly/plugin-check
    provide:
        subcommand: {check: {}}
        verb: {command: {}, file: {}, package: {}, service: {}, process: {}, port: {}, http: {}}
    step:
        - check: the check command answers
          command: charly check --help
```

The manifest says what the plugin **serves**. What it **reaches** — another plugin's api, a word it
relies on — is written beside it: under `need:` what it cannot work without, under `use:` what it
works with when it is there (§5, §8).

A plugin release publishes, all addressed by digest, the plugin candy, its CUE module
(every schema it owns: kind bodies and state, verb inputs and observations, capability types, api
messages, command arguments, migrations), and one binary per platform. The CUE module is **data**:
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
| `kind` | a kind word; `kind:candy` is reserved for the candy (the node with no kind key) | `validate`, `resolve`, `migrate`; the candy adds `build` (an artifact from a start artifact and an IR); deployment kinds add `realize`, `transition` (to the state running, stopped or absent), `status`, `log`, `venue`, `capture`, `restore`, `grant`, `admit`, `activate` |
| `verb` | a verb word | `check` |
| `subcommand` | a CLI word | `run` (a bidirectional terminal stream) |
| `type` | a capability type | `bind`, `unbind` |
| `api` | an api name | `call` (the api's messages are a tag table in the owning module, tagged by the api's own method keys) |

Registry keys are `<role>:<word>[:<parent>]`; `<parent>` appears only for a command nested under
another plugin's subcommand. A schema is never a method: it is read from the CUE module.

| ID | Requirement |
|---|---|
| D-ROLE-1 | The role table and the method table are the whole plugin contract. An optional method is one the plugin leaves out of `describe` for a key; core never calls it, and an authored use that needs it is a validation error. There are no capability flags. |
| D-ROLE-2 | Every method has one input and one output definition in the method table; word payloads inside them are defined by the owning module. A request carries exactly one method key; there is no string operation selector and no multiplexed method. |
| D-ROLE-3 | A verb is something an author writes in a step; a plugin reaches another plugin only through an `api` method, by `Host.call`. |
| D-ROLE-4 | A registry key has exactly one owner; a duplicate is a load error naming both. |
| D-ROLE-5 | A verb performs exactly one observation per `check` call, including the comparisons inside its own input (applied with the sdk matchers). Core applies the step's modifiers (D-VERB-3) and its step-level `stdout`, `stderr` and `exit_status` matchers, once, for every verb. |
| D-ROLE-6 | A registry key is `<role>:<word>[:<parent>]` whose role is a row of `_role`. |

### 4.3 Process model and transport

| ID | Requirement |
|---|---|
| D-PROTO-1 | One transport: gRPC with the generated services **`Plugin`** (served by the plugin: one RPC per method of the method table, plus `describe` and `shutdown`) and **`Host`** (served by core, §4.6). Messages are the generated types of `spec/protocol`; word payloads travel as JSON. |
| D-PROTO-2 | An out-of-process plugin is started by core as `<binary> serve` with an **empty environment** plus only these variables: `CHARLY_PLUGIN_SOCKET` (where it serves `Plugin`) and `CHARLY_HOST_SOCKET` (where core serves `Host` for this plugin only). Both are Unix sockets in the runtime root, mode `0600`. Nothing else is inherited: not the working directory, not credentials, not the terminal. |
| D-PROTO-3 | A plugin compiled into the binary runs the same generated server over an in-memory listener; the call path, validation and permissions are identical (D-CORE-4). |
| D-PROTO-4 | A plugin process is started on the first call to one of its keys within an invocation, serves concurrent calls, and is stopped with `shutdown` when the invocation ends. It keeps no state of its own between calls: persistent records and content go through `put`. If it exits during a call, that call fails with `unavailable` naming the plugin; core does not restart it within the invocation. |

### 4.4 Handshake

1. Core starts the plugin and calls `describe`.
2. The reply (`#DescribeOutput`) names the module, the release (absent under a repository override, D-REF-9), the
   source, schema and manifest digests, and the methods implemented per key.
3. Core verifies: the module equals the `module:` of the plugin candy in the declared repository;
   for a `{repo, release, digest}` declaration the release equals it and the source digest equals
   the declared digest, for an overridden repository (D-REF-9) the source digest equals the digest
   of its working tree; the schema digest equals the fetched CUE module; the manifest digest equals the
   plugin candy's `provide:`; every listed key is in the manifest (D-PROTO-5). Any difference
   fails the load, naming the plugin and the differing field.

There is no version negotiation. Compatibility is the validation of every message (D-PROTO-6): a
plugin built against a different protocol shape fails at its first message, naming the field.

| ID | Requirement |
|---|---|
| D-PROTO-5 | The methods `describe` lists for a key are methods of that key's role in the method table. |

### 4.5 Calls

Every call is a `#Request`: a call header (call id, registry key, project digest, remaining
deadline, cancellation grace) and exactly one method key holding that method's input. Every
answer is a `#Reply`: the method's output under its method key, or an `#Error`.

| ID | Requirement |
|---|---|
| D-PROTO-6 | Both sides validate every message on receipt against its definition: the protocol part for the envelope, the owning module for word payloads. A message that does not validate is answered with `invalid`, naming the definition and field; it is never coerced. |
| D-PROTO-7 | Errors are `#Error` values with one code of `_errorCode`, a message, and the identity and `file:line` they concern. The gRPC status carries the same code. Core reports errors as received and never repeats a call that failed; `unavailable` and `deadline` fail the operation. Re-running a `check` under its `retry` modifier is observation, not a repeated call (D-VERB-3). |
| D-PROTO-8 | Every call carries a deadline: the step's `timeout` (declared default `60s`), or the deadline the command's argument definition declares. On deadline or cancellation (Ctrl-C, a failed sibling), core cancels the call; the plugin stops its work, releases what it holds, and answers `cancelled` or `deadline`. Cancelling is one sequence: core asks the work to stop, waits the call's `grace` (declared default `10s`, the stop timeout podman gives a container), and then ends whatever is left; the call returns by its deadline plus its grace, and nothing the work leaves behind holds it past that. |
| D-PROTO-9 | Plugin methods are safe to call concurrently for different identities. Locking is core's alone (D-DEP-4). |
| D-PROTO-10 | A long-running method is one whose row carries `stream: true` (the table below). It streams `#Stream` messages on the call: output chunks, terminal resizes, and the exit status. Progress goes through `Host.report` as `#Event`s. A plugin's stdout and stderr are not part of the protocol: core writes them to the invocation log. |
| D-PROTO-11 | Core calls the methods in the stage order of §11.1 and §14.3; a plugin never calls another plugin directly (D-ROLE-3). |

The streaming methods are the rows `stream: true` marks, in `_method` and `_hostMethod`:

<!-- schema: _streamMethodWord _streamHostMethodWord -->
| Method | Side | Streams |
|---|---|---|
| `realize` | plugin | the output of creating or connecting the deployment |
| `capture` | plugin | the output of taking the capture |
| `restore` | plugin | the output of restoring a capture |
| `log` | plugin | the deployment's log output |
| `run` | plugin | a bidirectional terminal: input, output, resizes and the exit status |
| `venue_exec` | host | the command's input, output and exit status |

### 4.6 The host service

The host service is the only thing a plugin can reach besides the engine its own deployment kind
drives. It is closed: adding a method amends this document.

<!-- schema: _hostMethodWord -->
| Method | Gives | Permitted when |
|---|---|---|
| `venue_exec` | runs a command in a deployment's venue, through the sdk executor for its `#VenueOutput` (following `via` for a nested venue); streams I/O and returns the exit status | the call being served operates on that deployment or a node inside it, or the step runs `on: {host: {}}` (the host venue) |
| `get` | one entry by its key (`#StoreKey`), returned keyed by its store (`#StoreValue`): `content` by digest from the content-addressed store (D-STORE-3); `state`, a record of a deployment (D-DEP-5) in the shape the calling kind's module defines; `secret`, a secret's value; `config`, the caller's section of the local document (D-STORE-2) | `content`: always. `state`: the caller's plugin owns that deployment's kind, under the lock core holds (D-DEP-4). `secret`: the secret is bound to the deployment the call operates on (D-CAP-4), or the caller created it. `config`: always |
| `put` | writes a value named by its store (`#PutInput`) and returns its digest: `content`, a content-addressed entry (immutable, no key); `state` at its key, a deployment's record; `secret` at its key, a secret the caller generates for a deployment it owns (an ssh key for its venue), in the configured backend. `config` is read only | `content`: always. `state` and `secret`: the caller's plugin owns that deployment's kind |
| `project` | the resolved value of a node (§12.3) | the node is in the call's project |
| `call` | an `api` method of another plugin | the caller's plugin candy lists that api in `need:` (D-CAP-5) |
| `report` | events, progress, diagnostics | always |
| `state_commit` | commits a deployment's state atomically — the transaction a `put` cannot be | the caller's plugin owns that deployment's kind |
| `audit_append` | appends one audit record (D-AUDIT) | always |

Every store `get` and `put` reach is one row of the store table (`_store`, S11): the key that names
an entry, the value it holds, whether its key is the digest of its value, and whether a plugin
writes it. `#StoreKey`, `#StoreValue` and `#PutInput` are derived from its rows.

<!-- schema: _storeWord -->
| Store | Key | Value | Written by `put` |
|---|---|---|---|
| `content` | its digest (D-STORE-3) | bytes, addressed by their digest and immutable | yes, without a key |
| `state` | `#StateKey`: a deployment and a record name | the record the calling kind's module defines (S10, D-DEP-5) | yes |
| `secret` | the secret's name | bytes | yes |
| `config` | none (`{}`) | the caller's own section of the local document (S10, D-STORE-2) | no: read only |

| ID | Requirement |
|---|---|
| D-PROTO-12 | Every host request carries the `call_id` of the core call it serves; core derives the caller's plugin from the socket the request arrives on and its permissions from that call, never from anything the plugin asserts. A request outside its permission is answered `denied`. |
| D-PROTO-13 | A plugin reaches secrets, state, the store, the project and other plugins only through the host service, and venues of deployments other kinds own only through `venue_exec`. A deployment kind drives its own engine — the container engine, the hypervisor, the cluster API — directly, at the endpoint its `config` store entry names (`get`, §4.6). |

### 4.7 Conformance

`sdk` ships the in-memory test harness: it hosts a plugin behind the real host service over
temporary roots, replays the plugin's own steps, and runs the protocol conformance suite (handshake
mismatch, invalid message, deadline, cancellation, denied host request, concurrent calls). Every
plugin repository runs it in CI (§25).

## 5. How plugins interact

A plugin talks only to **core**, which calls it, and to the **host service**, which it calls.
Everything else — another plugin, a deployment's venue, a secret, a stored artifact — is reached
through one of those. Each channel below carries one kind of traffic:

| Channel | Direction | Carries | Declared by |
|---|---|---|---|
| role call | core → plugin | one method of the method table for one registry key, in stage order (§4.5, D-PROTO-11) | the callee's manifest |
| host request | plugin → core | the store, state, secrets, project values, venue accesses, events, audit records (§4.6) | nothing: each request is permitted by the call it serves (D-PROTO-12) |
| api call | plugin → core → plugin | one message of another plugin's api, relayed by core through `Host.call` | the callee's `provide: api`; the caller's `need: api` or `use: api` |
| binding | core → plugin | a need or use paired with its provide, delivered by `bind` to the owner of the capability type (§8) | the type owner's manifest; the nodes' `provide:`, `need:` and `use:` |

A verb is not a channel: a verb is a word an author writes in a step, and only core calls it
(D-ROLE-3). A nested deployment is not a channel either: core hands the parent's venue to the inner
node's kind as the `parent` input of `realize` (§14.3), so the parent's kind and the inner node's kind
never meet.

An api is a plugin's service to other plugins. The plugin that owns it provides it in its manifest;
a plugin that calls it needs or uses it:

<!-- example: plugin-api-owner -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-check:     {repo: opencharly/plugin-check,     release: v2026.276.1100, digest: "sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

plugin-container:
    description: The pod kind, its venue, grants and captures, and the image_load api.
    module: github.com/opencharly/plugin-container
    provide:
        kind: {pod: {}}
        api: {image_load: {}}
    step:
        - check: the charly binary answers
          command: charly --help
```

<!-- example: plugin-api-caller -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-check:     {repo: opencharly/plugin-check,     release: v2026.276.1100, digest: "sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

plugin-kubernetes:
    description: Clusters and workloads, the kube protocol verb, and the helm manager.
    module: github.com/opencharly/plugin-kubernetes
    provide:
        kind: {kubernetes: {}}
        verb: {kube: {}}
    need:
        api: {image_load: {}}
    use:
        api: {image_sign: {}}
    step:
        - check: the charly binary answers
          command: charly --help
```

The kubernetes plugin cannot load a box's image into a cluster without `image_load`, so it needs
it: a project that declares the kubernetes plugin and no plugin providing `image_load` fails to
load, naming the missing api. It signs what it loads when a signing plugin is declared, so it uses
`image_sign`: without one it loads unsigned images, and `charly box validate` reports the use as
unbound.

An api call travels like this: the caller sends `Host.call` with the api key and its request; core
checks that the caller needs or uses that api and finds the binding; core sends a role call to the
api's owner with a call header of its own; the owner's reply is relayed unchanged. Both messages are
validated against the owner's CUE module on the way (D-PROTO-6), so the caller and the owner share
the api's definition, never a Go type.

| ID | Requirement |
|---|---|
| D-API-1 | An api is owned by exactly one plugin, which lists it in `provide: api`. Its messages are a tag table in the owner's CUE module keyed by the api's method keys (§4.2); a caller imports that definition and never copies it (D-SCH-2). |
| D-API-2 | `Host.call` for an api the caller lists under `use:` and nothing provides is answered `unmet`, naming the api, and never reaches a plugin; the caller then proceeds without it. A caller that lists the api under `need:` never receives `unmet`, because the load fails first (D-CAP-1). |

## 6. Building a plugin

A plugin is designed from the words it adds, outward. Each step below names the rule it applies,
so a plugin that follows them is correct by construction.

**1. Decide whether it is a plugin at all.** A plugin is one concept with behaviour (D-PLUG-1).
Most new capability is a **row**, not a plugin: an engine, a hypervisor or a cluster tool is a
driver row, a resource is a capability row, an operating system or a builder is a data node
(D-LAW-8, D-KIND-2). Two plugins that would differ only in data are one plugin plus data nodes
(D-PLUG-2).

**2. Choose a role for each word.** The role is decided by what the word does, never by where it
is used:

| The word adds… | Role | The plugin writes |
|---|---|---|
| a kind of node | `kind` | the body schema, `validate`, `resolve`, `migrate`; a deployment kind adds its lifecycle methods and its row of the deployment-kind table (§17.1) |
| an observation a step makes | `verb` | the input schema, the phases it observes (D-VERB-7), and `check`: one observation per call (D-ROLE-5) |
| a command word | `subcommand` | the argument definition, its deadline and `mutates`, and `run` |
| a capability type | `type` | the type's row of the capability table, `bind` and `unbind` (§8) |
| a service other plugins call | `api` | the message tag table and `call` (§5) |

A behaviour that fits no role is a field of an existing word, an api of the plugin that owns the
concept, or a gap in this document — never a sixth role written in code (D-ROLE-1).

**3. Write the schema first.** Every word's shape is a CUE definition in the plugin's own CUE
module, written with the patterns of §10.1 (D-PAT-1, D-PAT-2). A field that names a node is an `@ref` field
(S9); a field another system defines is `config` (S10). The definitions' doc comments are the
plugin's documentation (D-SCH-4).

**4. Generate, then implement.** The Go types, the role servers and the typed clients are
generated from the module (§13); hand-written Go adds behaviour methods only (D-GEN-3). The
entrypoint is `sdk.Serve` (D-PROTO-1), and every shared mechanism — an executor, the store, a
lock, a readiness wait, a matcher — comes from `sdk`, never a private copy (D-SDK-1, D-CODE-3).

**5. Keep no state of its own.** The plugin starts with an empty environment (D-PROTO-2) and keeps
nothing between calls: its records, its content and its secrets go through the host service's
`get` and `put`, and its commands through the venue accesses (§4.6, D-PROTO-4).

**6. Declare what it reaches.** The plugin candy's manifest lists every word it serves; its
`need:` and `use:` list every api and word it relies on (§5). The OS packages it needs to run are
its `package:` (D-CANDY-6).

**7. Prove it.** The plugin candy's checks are its acceptance (D-VAL-1); the repository runs the sdk
conformance harness (§4.7); a deployment kind is proven by deployments of it whose checks pass, and
every box it can realize runs in every form it claims (D-DEP-1).

**8. Release it.** A tag stamps the release (D-PLUG-3) and publishes the candy, the CUE module and
one binary per platform, by digest (§4.1). A project adopts it by adding it to `plugin:` (§7);
`charly box reconcile` writes the release and digest (D-REF-5).

## 7. Declaring plugins in a project

<!-- example: plugins context -->
```yaml
plugin:
    plugin-build:
        repo: opencharly/plugin-build
        release: v2026.276.1100
        digest: sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9
    plugin-container:
        repo: opencharly/plugin-container
        release: v2026.276.1100
        digest: sha256:8e2100d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9
    plugin-machine:
        repo: opencharly/plugin-machine
        release: v2026.276.1100
        digest: sha256:c04d00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9
    plugin-check:
        repo: opencharly/plugin-check
        release: v2026.276.1100
        digest: sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9
    plugin-kubernetes:
        repo: opencharly/plugin-kubernetes
        release: v2026.276.1100
        digest: sha256:6b1200d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9
```

| ID | Requirement |
|---|---|
| D-PLUG-4 | A project declares every plugin it uses in `plugin:`. The registry is exactly the words of the declared plugins of the project and its imports; an undeclared word is an error at its `file:line`. Placement never changes which plugin runs: a declared plugin runs in-process only on the exact match of D-CORE-4; otherwise it is fetched as a prebuilt binary for the host platform. A `plugin:` entry has one form, `{repo, release, digest}`; a plugin is built from a working tree only under a repository override (D-REF-9). |
| D-PLUG-5 | Commands that run without a project (`secret`, `config`, `doctor` without a node, `clean`, `cache`, `preempt`) use the `plugin:` list of the local document, or of the system configuration a native package installs. |
| D-PLUG-6 | `charly box validate` reports every declared plugin, the words it provides, whether each is used, and how it runs; a declared plugin whose words are never used is an error (D-LAW-2). |
| D-PLUG-7 | A word of a plugin outside the first-party set — kind, verb, command, type or api — is written under the namespace its project binds the plugin to (`strata.status`, `qdrant.collection`), so it never shadows a first-party word. |

## 8. Capabilities: provide, need and use

Every node has an **interface**: the capabilities it sets and the capabilities it takes from
outside. A capability is a type and a name, and a node relates to one by exactly one of the keys below, with
the same syntax for every type:

| Key | Says | When nothing provides it |
|---|---|---|
| `provide:` | this node SETS it | — |
| `need:` | it MUST be set | the load fails, naming what it looked for |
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

<!-- example: provide-need uses-context -->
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
| `parameter` | parameter names, each `{description, one_of}`; a candy's carries `one_of` (D-SCH-7) | the `provide:` of the node that references it; a pipeline's, the invocation that runs it |
| `secret` | secret names | the configured secret backend (D-SEC-1) |
| `endpoint` | endpoint names, each `{protocol}` | a node's `provide:`, wired by the endpoint's protocol (MCP registration for `mcp`) |
| `network` | network names | a node's `provide:` |
| `harness` | `harness` nodes | the named `harness` node |
| `gpu` | `nvidia`, `amd`, `intel`, each optionally `{memory}` (the device memory needed, D-HW-11); leasable; `gpu: {}` names no vendor and takes any GPU | the deployment kind's grant (§9) |
| `device` | `kvm`, `render`, `fuse`, `tun`, `vhost_net`, `vsock`, `hwrng`, `kfd`; leasable | the deployment kind's grant (§9) |
| `cpu` | `core`, each `{count}`; leasable | the deployment kind's grant (§9) |
| `memory` | `ram`, `shm`, each `{size}`; leasable | the deployment kind's grant (§9) |
| `storage` | `root`, each `{size}`; leasable | the deployment kind's grant (§9) |
| `isolation` | `microvm`, `userns` | the deployment kind's grant (§9) |
| `privilege` | `rootful` | the deployment kind's grant (§9) |
| `driver_api` | driver words (`_driverWord`) | the deployment kind's grant (§9) |
| `kind`, `verb`, `subcommand`, `type` | role words | a plugin manifest, through the registry |
| `api` | api names | a plugin manifest, through the registry (§5) |

`use:` takes the same types; an `env` or `parameter` entry under `use:` may carry a `default:`.

<!-- schema: #Provide -->
| Provide type | Names |
|---|---|
| `env` | environment variables, each `{value}` |
| `parameter` | parameters, each `{value}` |
| `endpoint` | served endpoints, each `{port, transport, protocol, path, host, listen}` |
| `terminal` | terminals its interactive programs are driven through, each `{argv, column, row, adapter, key, signal, persistence, transcript}` |
| `network` | networks it provides |
| `kind` | kind words (a plugin manifest) |
| `verb` | verb words (a plugin manifest) |
| `subcommand` | subcommand words (a plugin manifest) |
| `type` | capability types (a plugin manifest) |
| `api` | api names (a plugin manifest) |

### 8.2 Which provide binds

A need or use is bound by the one provide of the same type and name it can see. It sees:

1. the provides of its own stack — the `from:` chain, the `require:`d candies and the inner
   candies (D-CANDY-2);
2. the provides of the nodes that contain it: the box's deployment, and every deployment around
   that one (§17.2);
3. the provides of its alongside nodes (§17.2);
4. the registry, for role words and apis (§5);
5. its deployment kind's grant, for host capabilities (§9).

A provide is fixed: nothing replaces it. A capability a deployment should be able to change is a
`use:` with a `default:`, never a provide that something later overrides.

### 8.3 When a binding is made

The type decides, never the author:

| Type | Bound | Effect |
|---|---|---|
| `parameter` | at build, for a candy's; when the pipeline starts, for a pipeline's | a candy's selects content and is part of the artifact's digest (D-FORM-2) |
| role words, `api` | at load | the registry routes the word (§11.1) |
| `env`, `secret`, `endpoint`, `network`, `harness` | at realize | delivered by the type owner's `bind` |
| host capabilities | at grant | the deployment kind's `grant` (§9.1) |

| ID | Requirement |
|---|---|
| D-CAP-1 | A capability's strength is the key it is written under: a `need:` must be bound and fails the load when it is not; a `use:` is bound when a provide exists and takes its `default:`, or goes without, otherwise. No entry carries a strength of its own, and a `need:` entry carries no `default:`. |
| D-CAP-2 | Each capability type is one row of the capability table and has exactly one owner (§3.1): a plugin's types are bound through its `type` role; the host capability types, `endpoint` and `network` are defined in `spec` and provided by the deployment kind's `grant` and publishing; the role words are provided by core's registry. |
| D-CAP-3 | One solver binds every need and use, by the visibility of §8.2 and at the time of §8.3. Two visible provides of one capability are an error naming both. An unbound need is an error naming what was searched; an unbound use is recorded, with its node, in the deployment's state. |
| D-CAP-4 | Bindings are state, delivered by the type's `bind`; they never appear in an authored file. |
| D-CAP-5 | A plugin calls another plugin's api through `Host.call` only when its candy lists that api under `need:` or `use:` (D-API-2). |
| D-CAP-6 | The needs and uses of a deployment are the union of those of the deployment, its box and all their candies, and the host needs its inner nodes derive (D-NEST-7). Where one of them needs what another uses, the deployment needs it. |
| D-CAP-7 | A capability says what a node is given, never where it runs: no capability type names a kind of deployment or a nesting of one. A deployment inside another is expressed by tree position alone (D-NEST-1), and the host capabilities it requires of its parent are derived from it (D-NEST-7). |
| D-CAP-8 | An endpoint's address is its port, transport, protocol, host and path together. Several endpoints may share a port and transport, told apart by their `path` or `host` — a server that answers `/hello` and `/api` on one port provides two endpoints — and two endpoints of one stack never share a whole address (D-VAL-15). A check reaches a provided endpoint by its name (D-VERB-8), never by restating its address. |
| D-CAP-9 | A provided `endpoint` whose server listens only on its guest's loopback says `listen: loopback`, and the realized deployment relays it to the guest's interface on the same port and transport. Without it the server listens on the interface itself, and nothing is relayed. A candy never carries the relay as a field of its own. |
| D-CAP-10 | An interactive program of a candy's content that is driven through a terminal in its guest is a provided `terminal`: the command it runs (`argv`), its size, the protocol its output is read by, the keys and signals a caller may send, and how its session and transcript are kept. A candy never carries it as a field of its own. |

## 9. Host capabilities

A deployment runs **rootless** unless its stack needs `privilege: rootful`: a `pod` on the engine's
rootless mode as the box's user, a `vm` under the user's own hypervisor session, a `local` as the
user it connects as. Nothing is privileged by default, and no runtime setting widens it (D-HW-10).

A deployment gets nothing from its host unless a need or use in its stack asks for it. The need
or use says **what**; the deployment kind's `grant` decides **how**, as the minimal grant for that
kind, in tested code. A host capability under `need:` that the host cannot grant stops the
deployment before anything is realized; one under `use:` is granted when the host can, and the
deployment runs without it otherwise. `use: {gpu: {}}` is content that runs without a GPU and takes
shared access to any GPU the host has (D-HW-9).

<!-- example: host-need -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-check:     {repo: opencharly/plugin-check,     release: v2026.276.1100, digest: "sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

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
            lab-signing-key: {src: ~/.ssh/id_ed25519, dst: /run/lab/id_ed25519, optional: true}
    step:
        - check: the key is readable when the host had one
          command: test -r /run/lab/id_ed25519 || true
```

The boundary a deployment runs behind is a need too — never a runtime setting (D-HW-7):

<!-- example: boundary-need -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-check:     {repo: opencharly/plugin-check,     release: v2026.276.1100, digest: "sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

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
capability on the left, the deployment kinds that can grant it across the top. The **authority**
instance is the same table with an authority capability on the left and the identities that may
grant it across the top. Every instance uses one verb, `grant`, and one record (D-AUDIT-2); none is a
second concept.

| Host capability | `pod` | `vm` | `local` | `kubernetes` workload |
|---|---|---|---|---|
| `device: X` | that device node | the guest's virtio equivalent or passthrough; `kvm` and `vhost_net` through the nested-virtualization CPU mode | verified present | device-plugin request; `kvm` through KubeVirt nested virtualization |
| `gpu` | the GPU through CDI, a `shared` lease | the GPU through VFIO passthrough, an `exclusive` lease; under `isolation: microvm`, see D-HW-7 | verified, a `shared` lease | a resource request |
| `driver_api: D` | the API socket of driver D mounted | the socket forwarded through ssh | verified reachable | — |
| `isolation: userns` | a seccomp profile that admits user-namespace sandboxes and the user-namespace capabilities and unmasked `/proc` they mount, nothing wider (never unconfined) | nothing: the guest has its own kernel | verified unprivileged user namespaces | the same profile in the pod security context |
| `isolation: microvm` | the microVM runtime of the engine: the container gets a guest kernel of its own, and its venue serves no `exec` | nothing: the guest already has its own kernel | — | the microVM RuntimeClass |
| `privilege: rootful` | the engine's rootful mode, preflighted against the driver row | — | verified root access | a privileged security context |
| `memory: shm` | `/dev/shm` of that size | a guest tmpfs of that size | verified free | a memory-backed `emptyDir` |
| `memory: ram`, `cpu: core` | the engine's memory and CPU limits, leased from the host's capacity | the guest's memory and vCPUs, leased from the host's capacity | verified free | resource requests and limits |
| `storage: root` | the container's writable storage quota | the root disk of that size | verified free | an ephemeral-storage request |

| ID | Requirement |
|---|---|
| D-HW-1 | Nothing is granted without a need or use; detection only answers whether the host can grant one. |
| D-HW-2 | The grant of a deployment covers the host capabilities it needs and uses (D-CAP-6); `charly box inspect` and `charly status` show each granted item, each unbound use, and the node that named it. |
| D-HW-3 | A host need the host cannot grant fails before anything is realized (D-CAP-3); `charly doctor <node>` reports every host need and use against the host. |
| D-HW-4 | A lease names the concrete host resource the solver chose — one listed in the local document's `resource:`, written as the need it satisfies with that need's attributes as its capacity (`{memory: ram, size: 64Gi}`) — and only it is granted; a `preemptible` holder yields to a non-preemptible request. |
| D-HW-5 | No candy, box or deployment carries raw runtime settings (capability lists, security options, device paths, libvirt XML); a grant that no host capability type expresses is added as a new type by its plugin. **One exception, and it is S10's.** A `pod` or `vm` body may carry `config:` — the one open field, whose fields the OWNING driver's plugin defines and this document never types — holding only what the vehicle's own shape needs and no grant expresses (a domain definition, a machine type, a firmware; a KubeVirt guest's instancetype and preference are its `placement`'s, never `config:`'s). A `config:` never names a driver (D-DRV-2), never restates a grant or a size (D-HW-4), and never carries a capability list, a security option or a device path, which stay needs and capability types. Two consequences are deliberate, not oversights: because D-DRV-2 keeps the driver out of the document, `config:` is validated against the BOUND driver row's schema before anything is realized and fails naming that driver when its row declares none — so this check happens at preflight rather than at authoring time as D-IR-6 otherwise requires; and a document that carries `config:` is portable only across drivers whose rows declare a config schema, which narrows D-DRV-2's "a box runs unchanged under every driver of its kind" to payload-free documents. |
| D-HW-6 | A venue declares the capabilities **and the version** it grants, and every versioned host capability is asserted as a **preflight**: the kind's own version (a kernel for `isolation`, a driver's API for `driver_api`) or the server's (a cluster's API version). The rule is stated on the capability, so every deployment kind follows it. |
| D-HW-7 | `isolation` (`microvm`, `userns`) and `privilege` are host capabilities like any other: a kind grants each through its driver row (a runtime, a RuntimeClass, a seccomp profile) and preflights it (D-HW-6). Under `isolation: microvm` a leased GPU is not grantable — `device: render` is granted as a paravirtual GPU — and the venue's accesses are D-VENUE-2's. |
| D-HW-8 | Every need or use entry of a leasable type (a `_capability` row with `lease: true`: `gpu`, `device`, `cpu`, `memory`, `storage`) is `exclusive: true` or shares by default; no other type has the field. A grant that holds a host resource returns the lease mode its mechanism imposes, declared by the driver row (D-DRV-3) — `exclusive` where it takes the resource from the host (VFIO passthrough, a passed-through device, a published host port), `shared` where the resource stays the host's (CDI, a paravirtual GPU, a device node) — and core leases the resource at the stricter of the two. On one resource, `shared` leases coexist and an `exclusive` lease coexists with none; a conflicting request fails before realization naming the holder, unless the holder is `preemptible` (D-HW-4). |
| D-HW-9 | A `gpu` need or use that names no vendor (`gpu: {}`) is satisfied by any GPU the local document lists as leasable, at the lease mode its grant's mechanism imposes (D-HW-8); the solver chooses the GPU and the lease names it (D-HW-4). |
| D-HW-10 | A deployment is rootless unless a need in its stack is `privilege: rootful`: its kind's grant runs it on the driver's rootless mode — a rootless engine, the user's own hypervisor session, the user a `local` connects as — with the box's workload as the box's user, and no other field, setting or default makes it privileged (D-HW-5). |
| D-HW-11 | A `gpu` need may name the device `memory` it needs. The grant leases that capacity on the card at the need's lease mode, and realization waits for it as a declared readiness condition (D-LAW-5); no deployment measures free device memory by script. |

### 9.2 Leases

Exclusivity is one generic rule for every held resource, never an attribute of one type (D-HW-8).
A need says what it needs, and `exclusive: true` only when the workload must hold the resource alone
even where sharing is possible; the grant's mechanism says whether sharing is possible at all. A
CUDA candy needs an NVIDIA GPU and says nothing more: as a `pod` the GPU is granted through CDI and
stays the host's, so any number of such pods share it; as a `vm` it is passed through with VFIO,
which takes it from the host, so that VM holds it alone. The same rule decides a passed-through USB
device, a published host port, a writable mount or a share of the host's memory and CPUs, and the
same box gets the right lease on every kind and driver.

<!-- example: leases uses-context -->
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
    vm: {description: A VM that holds the GPU alone through VFIO passthrough., from: cuda-box, disposable: true, preemptible: true}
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
| S1 | **Closed definition** | `#Endpoint: {port!: #Port, path?: #AbsPath}` | every struct with named fields. A definition is closed by CUE, recursively; `close()` is never written. A field it does not declare is a `field not allowed` error, and nothing extends it once it is written: a literal or another definition unified with it, and an embedding beside further fields, each report that same error. The fields several definitions share reach the one-of struct by the generator's inlining (S6, §13), never by an extension. An inline struct declares at most one named field, its S4 tag; everything else is a named definition (§13, C1). |
| S2 | **Named scalar** | `#Name`, `#Word`, `#Port`, `#Size`, `#Base64`; with one reserved word, `#Port \| "auto"` | every constrained scalar; never an inline constraint at the use site. A value that is either the scalar or ONE reserved word is the named scalar or-ed with that word, written inline (`port: 8080` or `port: auto`, D-PUB-1): exactly two alternatives, one named-scalar reference and one quoted word; a second word makes it a closed set of words, which is S3 |
| S3 | **Vocabulary table** | `_phase: {artifact: {}, ready: {}, deployment: {}} @vocab(core)`, `_phaseWord: [for w, _ in _phase {w}]`, used as `or(_phaseWord)` | every closed set of words. The table is keyed by word and its rows carry the word's data (`#NativeRow`, `#ManagerRow`, …); the word list is derived and the enum is `or()` of it. `@vocab` names the owner (§3.1): `core` or a plugin owner for a set compiled into that owner, `registry` for a set composed from the loaded plugins. The only inline unions are a two-value literal default — `*false \| bool`, or a map's empty default entry beside the map, `*{default: {}} \| {[#Name]: T}` — and S2's named scalar with one reserved word. |
| S4 | **Key-tagged union** | `#SourceAlt: {oci: {oci!: #ImageRef, #SourceFields...}, …}`, `#Source: or([for _, a in #SourceAlt {a}])` | every "exactly one of". The alternatives live in one tag table whose keys are the tags — the keys the author writes — and the union is derived from it. One entry may be the default, selected when no tag is written; it admits none of the tags. |
| S5 | **Named collection** | `service?: {[#Name]: #Service}` | everything a node defines with a body of its own, keyed by its name, even when its entry is empty (`user: {app: {}}`); a list holds only references (`#RefSet`), plain values — package names among them (`#PackageSet`), where a manager package with config is a mapping that names itself — or ordered data |
| S6 | **Shared shape, inlined by the generator** | `#StepFields: {id?: #Name, …}` — the fields several definitions have in common, stated once and spread into each definition that has them (`{#StepFields..., timeout?: #Duration}`); the enclosing definition closes the result | fields shared by several definitions. The spread is the one way in, and it is not an extension: measured on the pinned CUE, an embedding beside further fields, a unification with a literal and a unification with another definition each report `field not allowed`, while a spread composes the closed definition's fields and the result still refuses an undeclared one — and only an open definition admits a field nobody declared. Closure therefore wins: every definition is closed and complete as the spread leaves it, and a plugin spreads the shared definition it imports rather than restating its fields (D-SCH-2). Where the arms of an S4 table have fields in common, the generator inlines them onto the one-of struct (§13, C4), and the union itself stays derived from its tag table (S4), because core's generator is what emits it. Never a validator. |
| S7 | **Conditional field** | `if from != _\|_ {#BoxFields}` | fields declared only when another field is present; closedness rejects them otherwise. It adds fields to one concept (a box is a candy, §2); it never defines a second one. |
| S8 | **Reserved-name pattern** | `[#InnerNodeName]: …` where `#InnerNodeName` excludes field names and kind words | bodies that hold named inner or beside nodes; what a body admits is its kind's row in `_deploymentKind` (`admit`, `beside`), never a hand-written table |
| S9 | **Reference field** | `from?: #Ref @ref(box, source)`, `publish?: {[#Name]: #Publication} @covers(provide=endpoint)` | every field that names a node; the attribute lists the kinds it may name (`box` = a candy with `from:`). A field derived from a typed row table (`_capability`) takes its kinds from its row's `ref` list instead, because a derived field carries no attribute. Core reads both to link the project (§11.1 stage 4). The one cover marking (`@covers(<kind>=<name>)`) says what declaration a named-entry map's entry default expands over (§14.5, D-DEF-6) — `@covers(provide=endpoint)` the effective provides of a capability type, `@covers(declare=mount)` the entries the composed candies declare under that map name — and is read from the schema's generated table, never as a word in core (D-CORE-2). |
| S10 | **Foreign-owned payload** | `config?: #Opaque` (a manager package's config) — `#Opaque` is the ONE open struct (§4) | a shape whose **fields** the owning system defines: a manager's config, an installer's answer file, a plugin's own records; an authored one is always named `config`. A foreign system's word lives *inside* one and never becomes an authored key of charly's own (D-IR-5) — the boundary between charly's words and another system's. |
| S11 | **Typed row table** | `#DriverRow: {…}`, `_driver: [#Word]: #DriverRow`, `_driver: {podman: {…}, …}` | a table whose rows carry several attributes: drivers, capability types, deployment kinds, methods. Every shape it determines — `#Driver`, `#Need`, `#Provide`, a kind's bodies, `#Request` — is a comprehension over it, so a new row is the whole change. A row is data its row schema (`#DriverRow`, …) types: a shape slot (a field the row schema types `_` — `key`, `need`, `provide`, `create`, `input`, `output`, `value`) holds a named definition, a named scalar, a word union or `{}`, never an inline struct with fields (§13, C1, C7); its other fields hold words, lists of words and maps of words (`grant: {gpu: "shared"}`). |

| Never | Why |
|---|---|
| an open struct anywhere except the one `#Opaque` definition, which marks a field another plugin's schema owns | typos pass silently |
| `close()`, or a forbidden field written as `f?: _\|_` | closedness already rejects an undeclared field, with a message that names it; `_\|_` reports no field name, and a definition closes its own literals recursively |
| a struct with named fields written inline, other than an S4 arm's tag | the generator cannot name it (§13, C1); name it |
| a word list, union or shared shape spelled any other way than S3, S4 and S6 spell it | generation maps each spelling to one Go shape (§13) |
| a definition extended to acquire a field — another definition unified with it, a literal unified with it, or a closed definition embedded beside further fields | each reports `field not allowed` on the pinned CUE, and only an open definition admits a field nobody declared (§10.1, S6) |
| a union written out alternative by alternative, or one whose alternatives differ only by the absence of a field | the tags cannot be read by tools, and a missing required field is incomplete, not false, so such a union never resolves |
| looking up a field that may be absent where a pattern constraint matches it | the lookup is incomplete, not bottom; iterate the fields that are present instead |
| a list of differently shaped items | every item becomes a union; use S5 |
| a validator (`matchN`, a count, a comparison) embedded in a struct literal | it re-opens the closed struct, and an "exactly one of" belongs in S4 |
| a scalar shorthand for a struct | a second authored form (D-LAW-1) |

| ID | Requirement |
|---|---|
| D-PAT-1 | Every schema uses only the patterns of §10.1 and nothing from the "never" table. |
| D-PAT-2 | Each kind, verb, origin and capability type is one S1 definition in its owning plugin's CUE module; core composes the document schema from the registry with the same patterns (§10.3). The §25 gate proves the one-home half — a top-level definition name is declared in exactly one pinned module, so nothing restates a definition another module owns — and records the rest as not decidable from the pinned CUE text (A.11). |
| D-PAT-3 | The authoring language follows the patterns: a choice is a key the author writes (S4) — the candy is the default node, selected when no kind key is written — a collection with identities is a map (S5), and no two concepts are told apart by a missing field. The §25 gate proves the form half — no union is written out alternative by alternative, except the two-value literal default S3 permits and the named scalar with one reserved word S2 permits — and records the derivation's source, whether such a word's named definition is a scalar, and the S5 half as not decidable from the pinned CUE text (A.11). |
| D-PAT-4 | Every rule about an authored document or a protocol message is either enforced by the schema — tagged with its ID at its enforcing line, with at least one negative case that fails with its expected error — or indexed in §12.4 with where it is proven. Rules about schemas themselves are proven by gates, not by negative cases: D-PAT-1 on `DESIGN.cue` by the design check (Appendix A.4 check 6), and D-PAT-1, D-PAT-2 and D-PAT-3 on every plugin CUE module by the §25 schema-pattern gate (Appendix A.11), each on the half of itself the pinned CUE text decides, with the other half named there as ungated. |

### 10.2 Where shapes are defined

| Shape | Defined in |
|---|---|
| document envelope, step fields, matchers, shared scalars, the capability types `spec` owns | `spec` package `envelope` |
| plugin protocol: method table, plugin service, host service, manifest | `spec` package `protocol` |
| IR, step results, diagnostics, events | `spec` packages `ir`, `result` |
| persisted state: deployment record, bindings, leases | `spec` package `state` |
| the local document's host fields and its driver rows (`#Document`, `#Driver`) | `spec` package `config` |
| OCI label contract | `spec` package `labels` |
| each kind's body, verb input, capability type, api message, command arguments, kind state | the owning plugin's CUE module (§3.1) |

| ID | Requirement |
|---|---|
| D-SCH-1 | Every authored, transmitted or persisted shape is defined once, in CUE. No hand-written Go struct mirrors a CUE definition, and no Go validator restates a schema rule. |
| D-SCH-2 | Schemas are CUE packages in CUE modules: `spec` is one module, every plugin repository is one. A plugin package imports the `spec` packages it uses and never copies a definition. |
| D-SCH-3 | A word's schema lives in the CUE module of the plugin that owns the word (§3.1); core holds none. |
| D-SCH-4 | A definition's doc comments are its documentation; reference docs, CLI help and MCP tool descriptions are generated from them. |
| D-SCH-5 | No schema version stamp exists. Compatibility is CUE unification against the current schema; a removed field is reported by the loader as not a field of its kind, naming the nearest declared field (§11.2 rule 4), and `charly migrate` rewrites it through the owning kind's `migrate`. |
| D-SCH-6 | Kind words, directives, and the field names of every body that can hold nodes are disjoint sets. |
| D-SCH-7 | Every path an author writes is a literal absolute path: it starts with `/` and contains no variable. The one exception is a mount's guest path (`#GuestPath`), which may instead start with `~/`: it is relative to the home of the box's user, which its `os` decides (`base_user`), so a candy composed on several operating systems names it once. |
| D-SCH-8 | A plugin's CUE module is fetched by the digest core recorded for it, never by a version named in the module's own requirement file: `cue mod` records a release version only and rejects a `@sha256:` requirement, so the digest is core's record. Core fetches the published module artifact by that digest, verifies the fetched module against it, and composes the instance from the fetched copy offline (§10.3, D-LOAD-4). |

### 10.3 Composition at runtime

1. A plugin's CUE module is published with each plugin release as an OCI artifact and fetched by
   the digest core recorded for it (D-SCH-8); the module's own requirement file names a release
   version and cannot name a digest. A plugin compiled into the binary embeds the same module.
2. Core builds one CUE instance from the `spec` packages and every registered plugin's package,
   linked by CUE imports.
3. From the registry, core derives with the patterns of §10.1 the tag tables `#NodeAlt` (the
   candy plus every kind's node definition) and `#StepAlt` (every intent and verb), the unions
   derived from them, and the S8 name scalars.
4. The digest of the composed schema is part of every load key (D-LOAD-4).

## 11. Parsing

The loader is schema-first: every schema is available as data before anything is parsed, so the
loader knows which keys are fields and which fields are references before it reads a body, and
never infers meaning from the shape of a value. YAML is decoded into CUE values with source
positions; every diagnostic carries its `file:line`.

### 11.1 Stages

| # | Stage | Input → output | Owner |
|---|---|---|---|
| 1 | Read | the project root, its `discover:` documents and its `import:` closure (each fetched into the store by digest) → documents, and the **namespace table** (`import:` key → the repository reference it binds, at its pinned release) — established FIRST, because a namespaced reference resolves through it and nothing else (D-LOAD-6) | core |
| 2 | Register | the `plugin:` declarations of the project and its imports → each plugin's manifest and CUE module, read as data → the registry | core |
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
   node name. A name defined twice in a project is an error naming both locations. The root's `import:`
   map produces the **namespace table**: its keys are the namespaces, each binding one repository
   reference (D-LOAD-6), and that table is what the **first segment** of a namespaced reference
   resolves through — the scope a reference resolves in is the document it is written in.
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
2. Each kind in use runs `validate` with its linked references for the rules §12.4 assigns to it;
   `validate` returns diagnostics and never mutates.
3. All diagnostics of a load are reported together, each with identity and `file:line`.

### 12.3 Resolution

1. In reference order, each kind's `resolve`, given the node with its defaults already applied (§12.1), returns the node's resolved value and digest.
2. The solver binds every `need:` (§8).
3. The resolved project is a table: identity → (kind, resolved value, digest).

### 12.4 Rules the schema cannot express

Everything else is enforced by `DESIGN.cue`. The rules below need the whole project, the registry
or plugin data. The last column says where the design check (Appendix A) proves a rule on the
examples: `rules.cue`, or `—` when it needs what the examples do not carry, and it is proven by its
owner's tests.

| ID | Rule | Owner | Design check |
|---|---|---|---|
| D-VAL-1 | A `check:` step is optional: a candy with content and no check is valid, and no loader, validator or build rejects it for having none. A candy's checks, when it has them, are its acceptance; a candy without them is proven only by the checks of the stacks that compose it. | build plugin | — |
| D-VAL-2 | Every reference names a node of a kind its `@ref` attribute admits: `from:` of a candy names a source, box, `pod` or `vm` (a capture); `from:` of a `pod` or `vm` a box or source; `from:` of a `kubernetes` a `kubernetes` node; a cluster node's `image` and a host build's `builder_image` a box or source; `require:` candies; a source's `os:` an `os` node; an `os` node's inits `init` nodes; a bootstrap `builder` a `builder` node; a builder's `box` boxes; `build_with` `builder` nodes; `harness` references `harness` nodes; a stage's `deployment` names `pod`, `vm`, `local` or `kubernetes` nodes; a check's `on: {node}` and each `node` of a candy's `on:` name a box or a `pod`, `vm`, `local` or `kubernetes` node; a stage's `candy` names candies or boxes, and a stage's `pipeline` a `pipeline` node. A namespaced reference resolves through its import. | core | `rules.cue` **Its proof is split:** this row is the **local** half, proven by `rules.cue` and fired only for a reference that is not namespaced; the **namespaced** half is D-VAL-9, proven by core's tests because the examples carry no second repository. |
| D-VAL-3 | References form no cycle. | core | — |
| D-VAL-4 | Namespaces and top-level node names are disjoint. | core | `rules.cue` |
| D-VAL-5 | One release per repository across a load, imports of imports included. | core | — |
| D-VAL-6 | A deployment's form is one the `os` at the end of its box's `from:` chain can produce (§14.2). | build plugin | — |
| D-VAL-7 | A deployment's host needs are kinds of need its deployment kind grants (§9.1). | container plugin, machine plugin, kubernetes plugin | — |
| D-VAL-8 | A candy has substance: content of its own, `from:`, `require:` or an inner node. A mapping that holds only a `description` is never a node, so a misspelled field cannot pass as an inner candy. | build plugin | `rules.cue` |
| D-VAL-9 | A namespaced reference resolves through the namespace its `import:` binds — the import's own repository reference, at its pinned release — and its resolution is **core-proven**, because the examples do not carry a second repository. | core | — |
| D-VAL-10 | An unnamespaced word that no first-party plugin owns is an error naming the plugin that does (D-PLUG-7). | core | — |
| D-VAL-11 | A `capture: process` capture names a deployment whose driver row declares process capture (D-CAPTURE-4). | container plugin, machine plugin | — |
| D-VAL-12 | A step's verb needs only accesses the venue of its deployment serves (D-VENUE-2): a `check` that runs in the guest needs `exec`. | core | — |
| D-VAL-13 | Every `publish` key names a provided `endpoint` of the deployment's stack; the guest side is that endpoint's own port. Publishing an endpoint publishes its port, so endpoints that share a guest port and transport share one publication: several of them published to one host port are that one publication, and published to two different host ports are an error naming both. | container plugin, machine plugin | — |
| D-VAL-14 | A node names a capability at most once: under `need:` or under `use:`, never both (D-CAP-1). | core | `rules.cue` |
| D-VAL-15 | Two endpoints of one stack never have the same address — the same port, transport, protocol, host and path (D-CAP-8); the error names both. | core | `rules.cue` |
| D-VAL-16 | Every kind and verb word a document writes is served by a plugin its `plugin:` declares, or by a plugin candy of the same document (D-PLUG-4); the error names the word and the plugin that owns it. | core | `rules.cue` |
| D-VAL-17 | A `mount` entry whose key names no declared mount point states its `path`; a `name` mount carries no `type` or `host`; a `name` and a guest-side `volume` node of one deployment never share a name. The error names the deployment and the mount. | container plugin, machine plugin | — |
| D-VAL-18 | Two mounts that take a writer's lease on one volume whose lease is `exclusive` (D-VOL-6) are an error naming both deployments; a volume node whose `lease: shared` meets a mount point that declares `exclusive` is an error naming the node and the box; distinct volumes placed at one host path are an error naming both volumes and the path. | container plugin, machine plugin | — |
| D-VAL-19 | A source that a box, `pod` or `vm` starts from names an `os` (D-SRC-2); only a volume may start from a source without one. | build plugin | `rules.cue` |
| D-VAL-20 | Each `node` of a candy's `on:` names a top-level node charly creates: a box, or a `pod`, `vm` or `kubernetes` node written without `connect:`. A connected node — a top-level `local` among them — or an inner node is an error naming the candy and the entry (D-CHK-1). | check plugin | `rules.cue` |
| D-VAL-21 | A `kubernetes` node's `from:` names a `kubernetes` node created where it is written: an instance of a connected cluster is an error naming both nodes (D-DEP-9). | kubernetes plugin | `rules.cue` |
| D-VAL-22 | A source whose `oci` repository — its reference without tag or digest — is the published repository of a box of the load (D-CANDY-10) is an error naming the source and the box: a box's own image is built from its recipe, never pulled back through a source (D-SRC-3). `rules.cue` proves it against the `image_registry` of the document's own `default:`; core checks it again at load against the effective value, when the local document overrides it. | build plugin | `rules.cue` |
| D-VAL-23 | A node that declares `packaging` declares nothing else but its `description`: it holds the metadata of charly's own packages and installs nothing (D-CANDY-11). | operations plugin | `rules.cue` |
| D-VAL-24 | The authored manifest string `'@github.com/<owner>/<name>:<tag>'` in an `import:` value for a GitHub repository or a `candy:` or `require:` pin parses to `{repo: <owner>/<name>, release: <tag>, digest: <the tag's verified tree digest>}`; a malformed string is rejected with an error naming it. | core | — |

The other requirements that need the whole load are stated where their concept lives and checked
by core: a name defined twice (§11.2 rule 2), an undeclared or unused plugin word (D-PLUG-4,
D-PLUG-6), a registry key with two owners (D-ROLE-4), and a non-first-party kind without its
namespace (D-KIND-1). None of them can be shown by a single example document.

| ID | Requirement |
|---|---|
| D-LOAD-1 | §11–§12 are the only way a project is read. |
| D-LOAD-2 | Field-versus-node classification uses only the schema. |
| D-LOAD-3 | Validation is the composed CUE pass plus §12.4; every load validates every step. |
| D-LOAD-4 | A load result is a store entry keyed by the digests of all documents, imports and schemas. |
| D-LOAD-5 | Every key-tagged union (S4) is resolved by dispatch on the tag keys the author wrote — a node by its kind key, an inner node by its kind key within what its parent's kind row admits, a step by its intent and a check by its verb, a file by its effect — and unified only with the alternative they select. No tag (where the table has no default), or two tags, is reported as "exactly one of: <tags>" at its `file:line`; the loader never reports the failures of alternatives the author did not choose. |
| D-LOAD-6 | A **namespace** is a key of the root document's `import:` map, and the scope a reference resolves in is the document it is written in — so a namespaced reference's first segment names an import of the root, never a node (§11.1's Read establishes the namespace table first). |

## 13. Code generation

| Output | Generated from |
|---|---|
| Go types of the leaf shapes: every S1 definition that is not an S4 arm, and the S2, S3 and S11 shapes | `cue exp gengotypes`, run in the owning module at the pinned CUE version |
| the S4 one-of struct and its exactly-one decoder | core's own generator, from the registry's tag tables (§10.3) |
| protocol messages, gRPC stubs | `spec/protocol` |
| typed role and api clients and servers (JSON on the wire) | the method table and each api definition |
| the plugin's embedded manifest and CUE module | the plugin candy and its CUE package |
| CLI grammar, MCP tool models | each command's argument definition |
| reference documentation | definition doc comments |

Every shape of §10.1 has exactly one Go mapping, so generation needs no per-type annotation and
the schema carries no `@go(…)` attribute. Names derive mechanically: a snake_case word becomes
CamelCase (`kernel_param` → `KernelParam`), and a definition drops its `#` (`#Os` → `Os`).

The split between those producers follows what each can see. `cue exp gengotypes` runs in one
module and types that module's own definitions; where a shape is decided by composition the type it
emits is not the shape — measured, a union and an open struct both come back as `map[string]any` —
and a type reached through a module import is named by an import path carrying the module's own
suffix (`…/schema@v0`), which Go cannot compile. Core holds the registry, so core emits the one-of
struct and its decoder, and the union stays derived from its tag table (S4) instead of being read
back off a value.

| # | Shape (§10.1) | Go |
|---|---|---|
| C1 | a named definition (S1, S6) | a named struct; every struct with named fields is a definition, so none is anonymous |
| C2 | a named scalar (S2) | a named type over its base type; `#Duration` → `time.Duration`, `#Base64` → `[]byte` (JSON's own base64), `#Opaque` → `json.RawMessage` |
| C3 | a vocabulary table (S3) | a typed word with `Valid()`; a `core` or plugin-owned table adds its constants, a `registry` table is read from the registry at runtime (D-GEN-5) |
| C4 | a key-tagged union (S4) | a one-of struct with one pointer per tag and a generated exactly-one decoder, emitted by core's generator from the registry's tag table; the fields the arms have in common are inlined onto it (S1, S6), and an arm's own fields live in its generated leaf type `X<Tag>` |
| C5 | the method tables (S11: `_method`, `_hostMethod`, `_pluginMethod`) | one Go interface per role, typed clients and servers, the request and reply one-ofs, and a stream for a `stream` row |
| C6 | a default (`*v \| T`) | nothing: Go decodes a value only after CUE has unified it, so defaults live in CUE alone |
| C7 | a typed row table (S11) | a row struct and the table's rows; each derived shape (`#Need`, `#Driver`, a kind's body) is generated from the rows, never read back from the evaluated comprehension |

| ID | Requirement |
|---|---|
| D-GEN-1 | Every output above comes from a pinned generation step, run by the same command in every module: `cue exp gengotypes` at the pinned CUE version for the leaf shapes, and core's own generator for the S4 one-of struct and its decoder, emitted from the registry when the instance is composed. The CUE tool is a pinned dependency, never an import. |
| D-GEN-2 | Generated files carry `// Code generated … DO NOT EDIT.`, are committed, and regenerate byte for byte; every repository gates on it. |
| D-GEN-3 | Hand-written Go adds behaviour only, as methods in separate files on generated types. |
| D-GEN-4 | Generated code is never post-processed by text substitution, with one exception, applied in one place and rewriting nothing else in the file: a type reached through a module import is generated with the module's own path suffix (`…/schema@v0`), which is not a Go import path, so the step that adopts the output strips exactly that suffix. |
| D-GEN-5 | Anything the runtime can read from the composed schema is read from it, never generated into Go lists. |
| D-GEN-6 | A wire payload is a generated Go type, encoded as JSON and validated against its definition on receipt. |
| D-GEN-7 | Each half of the mapping of §10.1 is produced by the tool that can see it, at the pinned CUE version: `cue exp gengotypes` where one module's own definitions are all there is to type, and charly's own generator, built on the CUE Go API, where the answer needs the whole registry — the S4 one-of struct and its exactly-one decoder. No other struct generator, no per-type annotation and no hand-written one-of stands in for either. |
| D-GEN-8 | Each shape has one spelling, and the design check rejects every list comprehension outside the forms below, so each spelling maps to exactly one Go shape: **D1** the word list of a table, `_phaseWord: [for w, _ in _phase {w}]`; **D2** a named subset of its rows by a row predicate, `_leasableWord: [for w, r in _capability if r.lease {w}]`; **D3** a named grouping of its rows by another table's words, `_subsystemDriver: {for k, _ in _subsystem {(k): [for w, r in _driver if r.subsystem == k {w}]}}`; **D4** the union of a tag table, `#Source: or([for _, a in #SourceAlt {a}])`; **D5** a union over a named word list, `or(_driverWord)` or `or(_subsystemDriver[s])`, whose default (`*"always" \| or(_restartWord)`) is a row of that table; **D6** inside a definition derived from a table's rows, the union one row selects, `or([for v in r.connect {#VenueAlt[v]}])`. A filter is always a named D2 or D3 list, never written inline in a union. A shared shape is composed by spreading it, `{#XFields..., …}`, and the enclosing definition closes the result. |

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
| `kubernetes`, `local` | — | a cluster is created or connected; candies are applied to a host |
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
its bootloader, `firecracker` boots a root drive beside the kernel the `os` provides in its `boot`
content, and `krun` boots the image form itself, so a `vm` on `krun` consumes an image. The form a
deployment needs is therefore a property of its driver row, never of its document.

| ID | Requirement |
|---|---|
| D-FORM-1 | A box is realizable in every form the `os` at the end of its `from:` chain can produce; an `os` that lacks the boot content or root-filesystem export for a form produces only the other (D-VAL-6). |
| D-FORM-2 | Every artifact is content-addressed by the digests of its start artifact and its IR (D-LAW-7). |
| D-FORM-3 | The form a deployment consumes is the one its driver row declares (D-DRV-3): a disk, a root drive with the `os` kernel, or an image. A box is never written per driver. |

### 14.3 Realizing: one function

```
build(start artifact, IR, form)            → artifact         (kind:candy, the build plugin)
realize(node, artifact | IR, parent venue) → running venue    (the deployment kind)
capture(deployment, scope)                 → artifact         (the deployment kind)
restore(deployment, artifact)              → running venue    (the deployment kind)
```

- **build** applies the IR on the start artifact in a disposable build environment of the form
  (a container for an image, a VM for a disk) and produces an artifact. One builder, BuildKit, builds
  every image; its output is a store entry (M8), and a dependent build reads the entry, never a
  public registry. A change to the `os` boot content restarts the disposable build environment of a
  disk; no action asks for it;
- **realize** brings a deployment to life from an artifact (`pod`, `vm`), or applies the IR live
  through the parent's venue (`local`, and inner `local` nodes of a running
  deployment); a nested deployment receives its parent's venue;
- **capture** takes a deployment's state as an artifact (a container commit, or a copy-on-write
  disk state), and with scope `process` its running processes too (D-CAPTURE-4);
- **restore** returns a deployment to a capture it took, in place (D-CAPTURE-5).

The stage driver in core runs these methods for every command, in reference order, under the
deployment lock (D-DEP-4); no command has a private path.

### 14.4 The IR

<!-- schema: keys(#ActionAlt) -->
| Action | Produced by | Scope |
|---|---|---|
| `package` | `package:` (OS manager, or a `<manager>:` prefix, §3.1), with a manager package's own `config` (`#Opaque`, D-IR-6) | system |
| `package_repo` | `package_repo:` | system |
| `file` | `file:` (a map keyed by literal absolute path, one effect per entry) | system |
| `service` | `service:` (a map keyed by service name) | system or user |
| `user` | `user:` (a map keyed by user name) | system |
| `env` | `provide: env`, `path_append:` | user |
| `command` | a `run:` step | as its `run_as` |

| ID | Requirement |
|---|---|
| D-IR-1 | The IR is the only representation of what gets installed; build mode and apply mode consume the same IR. |
| D-IR-2 | Every action is idempotent and declares its reverse (or that it has none); a `run:` step declares its idempotence with a `guard` (`creates` or `unless`). Teardown in apply mode replays recorded reverses. |
| D-IR-3 | Every action has golden tests: IR in; rendered build fragment and applied effect out. |
| D-IR-4 | A `file:` entry has exactly one effect — `content`, `copy`, `dir`, `link`, `download` or `extract` — and a `download` or `extract` is pinned by `sha256`. |
| D-IR-5 | A foreign system enters the IR only as a **manager word** (`_managerWord`), a **venue** (`#VenueAlt`) or a **deployment kind**, and its own command line never becomes charly vocabulary: no foreign subcommand, flag or chart-CLI string is an authored field, a verb word or an intent (§2). |
| D-IR-6 | An action for a manager that declares a config carries it as its `config` (`#Opaque`, S10), validated against the owning plugin's schema at **authoring** time, never at execution. |
| D-IR-7 | A manager word's **work is done at its time**: a build-time manager's package is built by a `builder` node, so a `build_with` key must be a build-time manager (`#BuildManager`); an apply-time manager's package is applied by the deployment kind. A body may **declare** a package of either time — `#PackageSet` is unscoped — because the time decides who does the work, never what may be written. |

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

A deployment's value for a field is resolved once, by one function in core's linker (D-DEF-3), most specific first: a command-line
flag or environment override; the deployment's own field; the `default:` of the nodes it is written in,
nearest first (a cluster for its workloads); its `from:` origin — a box's `default:`, or for an instance
the deployment it is `from:` (D-DEP-9); the `default:` of the candies the box composes, nearest first;
the local document's `default:`; the project document's `default:`; and last the schema's own default.
Maps merge per key, lists of named entries per name, and any other value is replaced; an explicit
`null` clears what a less specific step supplied.

<!-- example: defaults uses-context -->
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
```

| ID | Requirement |
|---|---|
| D-DEF-1 | A default is written `default`, and only so: no `<word>_default`, `default_<word>`, `defaults` block, boolean default flag or positional default exists. It reaches every schema and protocol shape, authored or not: a `defaults` map, a `has_default` flag beside a `default`, and a `default` word in a closed set standing for the absent value are each that same forbidden spelling, and the absent field is the default. A foreign system's own notion that only shares the word — git's default branch — is not a default, and is named for what it is (D-NAME-3). |
| D-DEF-2 | A node `default:` is a `#NodeDefault`: a partial of the fields a `pod` or `vm` writes; a document's is a `#DocumentDefault`, which adds the one document-level host-bound value, `image_registry` (D-CANDY-10). It never defaults identity or authorization — `from`, `connect`, `disposable`, `preemptible`, `ephemeral` — and a value the governed node cannot write itself is a policy of its owner, never a default. A box's own fields — its platform, user, tag, candies — are never defaulted: a repository shares them through a base box or candy its boxes compose (`from:`, `require:`), never through a document `default:`. |
| D-DEF-3 | One function, in core's linker, resolves every field in the order above before any plugin sees the node; a plugin receives resolved values and keeps no precedence chain of its own. The function is generic: it merges the node's own fields with each step's `default:` partial by the composed schema's shape — maps per key, lists of named entries per name, any other value replaced, an explicit `null` clearing (D-DEF-5) — and names no kind, verb or capability word (D-CORE-2). It is part of linking, which D-LAW-3 gives to core, not a concrete behaviour of a kind. |
| D-DEF-4 | The key `default` in a map of named entries is that map's entry default; it is reserved, and no user name may be `default`. |
| D-DEF-5 | An explicit `null` clears the value a less specific step supplied, for any field. |
| D-DEF-6 | An entry default expands over the declarations its map covers (§14.5): every declared name the map does not itself name becomes an entry carrying the default's fields alone. The covered set is schema data — the field's cover marking (S9), generated into the resolver's table — so the expansion is part of the one function (D-DEF-3), changes no field's precedence, and adds no second merge. One mechanism serves every map and every declaration kind; a map the schema does not mark covers nothing and keeps its own entries alone. |

## 15. Kinds and directives

<!-- schema: _kindWord -->
| Kind | What it is | Owner (§3.1) |
|---|---|---|
| *(no key)* | candy; a box when it has `from:` (registry key `kind:candy`, reserved) | build plugin |
| `source` | an external starting point (§16.3) | build plugin |
| `os` | an operating system (§16.4) | build plugin |
| `pod` | a container deployment, driven by the configured container engine | container plugin |
| `vm` | a virtual machine deployment | machine plugin |
| `local` | candies applied to a host | machine plugin |
| `kubernetes` | a cluster, created or existing | kubernetes plugin |
| `volume` | a volume: a named store of bytes with its own lifecycle, mounted by deployments (§17.8) | container plugin |
| `init` | an init system's service rendering | build plugin |
| `builder` | a builder: bootstraps a root filesystem or builds a language manager's packages | build plugin |
| `harness` | an AI CLI invocation used by `harness_run`/`harness_check` | agent plugin |
| `pipeline` | the one workflow kind: a named set of stages run in the host venue (§15.1) | agent plugin |
| `skill`, `hook`, `marketplace`, `doc` | harness and documentation inputs | documentation plugin |

Directives: `repo`, `plugin`, `import`, `discover`.

| ID | Requirement |
|---|---|
| D-KIND-1 | The table above is the complete first-party kind set; `candy` is never a kind word. Any other kind is a word of a non-first-party plugin (D-PLUG-7), which D-KIND-4 keeps from shadowing a first-party one. |
| D-KIND-2 | Vocabulary data — operating systems, inits, builders — is nodes in the repositories that own it, each piece with exactly one owning node. |
| D-KIND-3 | Every node has `description:`. A node's key is only its name, its identity; prose never goes into a key. A step is the inverse: its intent value is its description and `id:` its identity. |
| D-KIND-4 | A namespace is never a kind word or a directive (`#Namespace`), so the namespace table and the kind set stay disjoint (D-VAL-4) and a plugin's kind can never shadow a first-party one. |
| D-KIND-5 | Every first-party kind and verb has a typed definition in `DESIGN.cue`; `#Opaque` appears only at S10 sites (§10.1). |

The documentation kinds, each typed. A skill's and a hook's body is derived from the node's name — `.agents/skills/<name>/SKILL.md`, `.agents/hooks/<name>.<language>` — and never authored in the node:

<!-- example: typed-kinds uses-context -->
```yaml
deploy-skill:
    skill:
        description: How to bring a box to life with `charly deploy add`.
        family: core
        trigger: [charly deploy add]
        owner: charly

guard-push:
    hook:
        description: Refuses a force-push before it reaches the remote.
        event: pre_tool_use
        matcher: Bash
        when: {contains: "git push"}
        mode: "0755"

run-helper:
    hook:
        description: A helper script the harness never calls; a command runs it by path.
        event: pre_tool_use
        matcher: Bash
        mode: "0755"
        wire: false

site:
    doc:
        description: The generated half of the documentation site.
        projection: [registry, recipe]

corpus:
    marketplace:
        description: The skill corpus published to the agent harnesses.
        settings:
            enabled_plugin: [core, build]
        family:
            core:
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

An ask is answered. A run that reaches an `ask:` stage waits in `paused`, and
`charly pipeline resume <name>` supplies the answer; the ask's answer channel (`#Answer`) declares
the response contract (`expect:`, a matcher) a response must satisfy to be granted, and the outcome
that applies when nobody answers (`unanswered:`, `refused` by default). An answer settles the gate
on one of `_answer`'s outcome words: `granted` carries the run on, while `refused` and `cancelled`
fail the stage, which the stage's `on_error:` then governs like any other failure. `paused` is a
state, never a `transition` target — a run is paused by asking and resumes by answering — and
`resume` is a command on the pipeline, never a step verb, because a verb observes and never changes
state (D-VERB-1).

<!-- example: workflow uses-context -->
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

<!-- example: workflow-rounds uses-context -->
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

| ID | Requirement |
|---|---|
| D-FLOW-1 | A pipeline is a named set of stages run in the host venue, ordered by `after:`. A stage does exactly one thing (`#StageAlt`) — runs steps, runs another pipeline, realizes deployments and runs their checks, checks candies on their check instances (D-CHK-3), or asks the project's keeper — and may run once per item of the list a parameter holds (`lane:`), with at most `concurrency:` lanes or deployments at once. A stage's steps observe the host venue, so their checks are deployment checks (§16.5). A pipeline's parameters are its needs and uses (§8). A stage's condition is a matcher per parameter (`when:`), never an expression; a gate over deployments, an agent loop over a run and an approval are stages, never fields of their own. That one runner is what a declared `schedule:` fires: a due `cron:` starts `charly pipeline run <name>`, never a second runner or engine, and maintaining the schedule is CLI maintenance. An ask is a stage whose answer is part of the flow (D-FLOW-3). |
| D-FLOW-2 | A stage's `retry:` (`#Retry`) is the only repetition of a stage: it re-runs the stage while the stage fails, until a deadline (`until:`), for a declared, bounded count (`attempt:`), or until the tries **stall** (`stall:`) — that many tries in a row whose **score**, the number of checks the try passed, beats no earlier try's. A score never exceeds the number of checks the stage runs, so a stall bounds every repetition that declares it. Each try after the first is given the previous try's verdicts — every check it ran, by `id`, and whether it passed — in the file `RETRY_RESULT` names, as a lane's step reads its item as `LANE_ITEM`. A try realizes from the tree as it stands when the try starts and is judged by the checks the run loaded when it started, so no try changes the checks that judge it. The stage's result is its last try's. A repetition never repeats a failed plugin call (D-PROTO-7) and is never blind (D-LAW-5). |
| D-FLOW-3 | An ask is answered. `#StageAsk` carries an answer channel (`#Answer`): the response contract (`expect:`, a matcher, D-VERB-3) a response must satisfy to be `granted`, and the outcome that applies when nobody answers (`unanswered:`, `refused` by default). A run that reaches an ask waits in `paused`; `charly pipeline resume <name>` supplies the answer, which settles the gate on one of `_answer`'s outcome words — `granted` carries the run on, `refused` and `cancelled` fail the stage under its `on_error:`. `paused` is a state, never a `transition` target, because a run is paused by asking and resumes by answering; `resume` answers a gate and is never a step verb (D-VERB-1). |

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
| `need` | capabilities that MUST be set (§8); a `parameter` it needs is a bounded choice (D-SCH-7) |
| `use` | capabilities that CAN be set (§8); a `parameter` it uses is a bounded choice with a default |
| `provide` | capabilities it sets (§8), among them `env` for its own content and the parameters of the candy it is `from:` |
| `package` | the packages this candy installs itself, a list of names (`#PackageSet`): an OS package name, or a `<manager>:<locator>`; a manager package with config is written `{name, config}` (D-IR-6); on a plugin candy, the OS packages the plugin needs in order to run (D-CANDY-6) |
| `os_override` | the same content fields (`#Content`) per `os` family or `os` node name; the most specific key wins |
| `file` | files by literal absolute path, one effect each |
| `package_repo` | package repositories by name |
| `path_append` | directories appended to `PATH` |
| `var` | a candy's declared variables, `NAME` (an uppercase identifier) to value; a step's `${NAME}` is substituted from `var` ∪ the auto-exported set (§11), and the same map rides the candy's metadata so a check instance's runner can supply it |
| `service` | services by name |
| `user` | users by name |
| `mount` | mount points by name, each with its guest `path`, the `lease` mode a writer takes, whether this box writes it, and how its volume is filled (`pull`) (D-VOL-1) |
| `export` | files a deployment hands back to the host that runs charly, by name |
| `module` | makes the candy a plugin (§4.1) |
| `packaging` | native-package metadata for charly's own packages, owned by the operations plugin. It declares only the packages core needs, and one `variant` per package of the family, which names the plugins it ships (`plugin`) and the plugins it needs without shipping them (`depend`) (D-CANDY-6) |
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

<!-- example: require-or-package uses-context -->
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

| ID | Requirement |
|---|---|
| D-CANDY-1 | The candy definition is the only gate on candy fields; fields marked "boxes only" are an error on a candy without `from:`. |
| D-CANDY-2 | `require:` holds only candy references, and `package:` only package names: a concern that is more than a package to install is a candy, required by reference, never restated as packages. A box's stack is, in order: its `from:` chain, its `require:`d candies, its inner candies, its own fields. An inner candy (a keyless node inside the body) defines content in place and never has `from:`. |
| D-CANDY-3 | A candy never names an init system: service strings and environment values are init-neutral (no `%`-specifiers). The init comes from the `os` (§3.1). |
| D-CANDY-4 | An artifact's labels carry its stack's resolved checks, provides, needs and uses, so a pulled artifact can be checked and wired without its project (§16.6). |
| D-CANDY-5 | A candy has no authored version: its digest addresses its content, and its human-readable coordinate is its repository release. |
| D-CANDY-6 | On a plugin candy (§4.1), `package:` and `os_override:` declare the OS packages the plugin needs in order to run, resolved against the `os` family of the host that runs it. The `packaging:` metadata that builds charly's own native packages declares only what core needs (`depend`). Each `variant` is one package of the family, and its packages are that `depend` plus the union of the `package:` of the plugins it ships (`plugin`) and of the plugins it needs without shipping them (`depend`, such as a plugin compiled into core), never a transcribed list. Reporting and installing them on a host is D-STORE-9. |
| D-CANDY-7 | Every capability type that §8's type tables define appears in the OCI label contract, and the contract's **completeness gate is its proof**: a capability type the tables define but the labels cannot carry is a contract that cannot be honoured by `charly deploy from-box`, which reads labels and nothing else. |

### 16.2 Examples

The packaging of charly itself (D-CANDY-6). The variant keyed by the packaging `name` is the package `charly`, and `cloud` is `charly-cloud`, a lighter package for a cloud session. `cloud` ships three plugins and needs two compiled-in ones without shipping them. Each variant's packages are the format's `depend` plus the union of those plugins' own `package:`:

<!-- example: packaging-variant uses-context -->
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
            charly: {plugin: [plugin-doctor, plugin-clean, plugin-secrets, plugin-vm]}
            cloud: {plugin: [plugin-doctor, plugin-clean, plugin-secrets], depend: [plugin-refs, plugin-oci]}
```

A candy, and a box built on the Arch source of the `arch` repository (imported as in §18.2):

<!-- example: manager-install -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-check:     {repo: opencharly/plugin-check,     release: v2026.276.1100, digest: "sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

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

<!-- example: sized-runtime uses-context -->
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

<!-- example: sized-runtime-use uses-context -->
```yaml
web-tools:
    pod:
        description: The web tier's tool image, at the medium size.
        from: runtime-sizes
        provide:
            parameter: {size: {value: medium}}
```


<!-- example: agent-workload uses-context -->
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


<!-- example: venue-scope uses-context -->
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

<!-- example: candy-and-box uses-context -->
```yaml
redis:
    description: A Redis-compatible server on 127.0.0.1:6379 that answers PING.
    package: [redis]
    os_override:
        arch:
            package: [valkey]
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
        step:
            - check: the banner is installed
              file: {path: /etc/motd, content: {contains: motd-shell}}
```

### 16.3 Sources

A source has exactly one origin and names its `os` node. The nodes of the `arch` repository:

<!-- example: os-repository -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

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

| ID | Requirement |
|---|---|
| D-SRC-1 | A source has exactly one origin. A `disk` or `iso` origin is pinned by `sha256`; an `oci` origin is a tag or a digest, a tag resolves to a digest recorded in state (D-STORE-5), and `charly box reconcile` writes that digest back (D-REF-5). |
| D-SRC-2 | `os:` names an `os` node; the `os` fixes the package manager, the `os_override:` keys that match, both inits, and every form conversion. A source that only fills a volume — an artifact of the `volume` form — names no `os`. |
| D-SRC-3 | A source's `oci` origin is the only image reference a document writes. Every other field that names what runs — the `from:` of a box, a deployment or an agent, a cluster node's `image`, a host build's `builder_image` — names a box or a source of the load, so every image a deployment or a check instance (D-CHK-2) runs is built from a recipe in the load or is a pinned upstream source (D-SRC-1). A raw image reference in any of those fields is an error naming the field, and a source never names a box's own published image (D-VAL-22). |

### 16.4 Operating systems

<!-- schema: #Os -->
| Field | Meaning |
|---|---|
| `description` | the operating system |
| `family` | the family name `os_override:` keys match after the node's own name |
| `version` | the OS version, e.g. `"43"` |
| `package_manager` | the OS package manager |
| `init` | the `init` node of each role (`_initRole`): `container` runs services in a `pod`, `system` in a `vm` or on a host |
| `boot` | the disk form's boot: its `firmware` (default `uefi`), and the kernel, initrd and command line a microVM hypervisor boots beside a root drive (§14.2) |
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
| Runs | at the end of `charly box build`, before the artifact is stored; `charly check box` runs them on an existing artifact | during `realize`, until it passes or its `retry` deadline ends: realization waits on it (D-LAW-5) | after the deployment is ready, in every command that realizes it |
| Failing means | the artifact is not stored | the realization fails | the command fails |

<!-- example: check-phases uses-context -->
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
        - check: the server accepts a POST with a body and does not follow redirects
          http: {url: "http://127.0.0.1:8080/", request_method: post, request_body: "ping", follow_redirect: false, body: {contains: pong}}
        - check: the TLS endpoint answers with the local CA and a self-signed certificate
          http: {url: "https://127.0.0.1:8443/", allow_insecure: true, ca_file: /etc/ssl/local-ca.pem}
        - check: the page is served to a client in the guest
          phase: deployment
          command: curl -fsS http://127.0.0.1:8080/
```

The `file` and `command` checks observe the artifact; `port` and `http` can only observe a
deployment, so `http` writes no phase; the `port` check is the readiness condition, so it says
`ready`; the last `command` check needs the running server, so it says `deployment`. The two
endpoints share port 8080 and are told apart by their paths (D-CAP-8), and the first `http` check
names the `page` endpoint instead of restating its address (D-VERB-8).

A deployment that has no artifact — a `local` or an inner `local` node — runs the
artifact checks of its candies in its venue right after the IR is applied, then its ready and
deployment checks. The instance an artifact check runs in is provided by the plugin that builds the
form: a container from the image, or the disk's root filesystem with nothing booted.

### 16.6 The OCI label contract

What a box resolved is written into its artifact's labels when it is built, so the artifact can be
checked, wired and deployed with nothing but itself: `charly check box` and `charly deploy
from-box` read these labels and nothing else (D-CANDY-4). There is one label per concern: the word
`<word>` of the table is the OCI label `ai.opencharly.<word>`, and its value is the JSON encoding of
the definition the concern is authored in — the label contract adds no shape of its own (D-SCH-1).

<!-- schema: #Labels -->
| Label | Value |
|---|---|
| `box` | the box's identity (D-NEST-4) |
| `release` | the release of the project it was built from, when it has one (§18) |
| `os` | the `os` node its content was resolved against (§16.4) |
| `service` | its services, as `service:` writes them (`#Service`) |
| `need` | the union of its stack's needs (`#Need`, D-CAP-6) |
| `use` | the union of its stack's uses (`#Use`) |
| `provide` | its stack's provides (`#Provide`) |
| `step` | its stack's checks, each with its phase written out (`#LabelStep`) |
| `mount` | its declared mount points: name, guest path, `lease` and `writable` (`#LabelMount`) |

The labels of a box built from a web-server candy, decoded, each under its word:

<!-- example: labels labels -->
```yaml
box: web-shell
release: v2026.276.1200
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
```

| ID | Requirement |
|---|---|
| D-CANDY-8 | An artifact carries exactly the labels of the `#Labels` table, each the OCI label `ai.opencharly.<word>` of its word and each value the JSON encoding of that concern's authoring definition; a concern the stack does not have has no label, and no other `ai.opencharly.` label exists. The `mount` label carries the declared mount points (`#LabelMount`), each entry carrying the name, guest path, `lease` and `writable`. |
| D-CANDY-9 | A label carries checks only (`#LabelStep`): the install steps are already in the artifact. The build writes every check's phase out, the default of D-VERB-7 included, so reading a label needs neither the project nor the defaults. |
| D-CANDY-10 | A box's image is published as `<image_registry>/<foreign name>:<tag>`: the effective `image_registry` (a registry host, its port, and an optional namespace path), the box's D-NEST-4 foreign name, and its `tag`. The effective `image_registry` is resolved by the one function of D-DEF-3 along §14.5's chain: the local document's `default:` overrides the project document's, so a repository declares where it publishes and a machine may redirect it. Its **published repository** is that reference without the tag. Nothing else names where a box is published, and with no effective `image_registry` no box is published. |
| D-CANDY-11 | charly's own packaging is one node, `charly-packaging`, in the `opencharly/charly` repository and released with the charly it packages: its `description` and its `packaging` (D-VAL-23), so a candy that installs charly installs it by package name from a package repository and never restates the metadata. No other node declares `packaging`. |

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
| a box | `check-<entry>: {<kind>: {from: <entry>, ephemeral: {ttl: <run>}, publish: {default: {port: auto}}}}`, where `<kind>` is `pod` when the box's `os` produces the image form and `vm` otherwise (D-VAL-6) |
| a `pod` or `vm` | `check-<entry>: {<kind>: {from: <entry>, ephemeral: {ttl: <run>}, publish: {default: {port: auto}}}}`, an instance of the entry (D-DEP-9) |
| a created `kubernetes` | `check-<entry>: {kubernetes: {from: <entry>, ephemeral: {ttl: <run>}, default: {publish: {default: {port: auto}}}}}`, an instance of the cluster with its workloads; the cluster's `default:` makes each workload publish `auto` (D-DEP-9, D-DEF-2) |
| `host` | none: the checks run in the host venue |

`<run>` is the run's own deadline. `check-` is a reserved prefix: no top-level name a document writes
starts with it (D-NAME-2), so a check instance never shares an identity, a foreign name (D-NEST-4) or
an implicit volume with a node a document writes, and its name stays a valid DNS label wherever the
foreign name lands. `charly migrate` turns a hand-written `check-*` deployment into an `on:` entry of
the candy it checks, naming the deployment or box it ran.

<!-- example: check-instances uses-context -->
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

| ID | Requirement |
|---|---|
| D-CHK-1 | A candy's `on:` names the deployments its checks run on, each a `#CheckOn`: a box, realized in the form its `os` produces; a `pod`, a `vm` or a created `kubernetes` node, with its inner and beside nodes; or `host`, which realizes nothing. A connected node (`connect:`) is refused, because charly does not realize it (D-VAL-20). `on:` is optional (D-VAL-1): a candy without it is checked by the stacks that compose it. |
| D-CHK-2 | `charly check run` takes a candy and nothing else; a check of a deployment that exists is `charly check live`. `charly check run <candy>` generates, for each entry of its `on:`, the check instance `check-<entry>` of the table above, realizes it, runs the candy's checks in it, and removes it whether they pass or fail. The instance is written to no document and recorded only in state (D-DOC-4); it is `ephemeral`, so disposable (D-DEP-3), and the identity-bound values of the deployment it is `from:` — a pinned published `port`, the implicit volume nodes — are its own, never inherited (D-DEP-9). A named volume it mounts is the entry's, under that volume's own lease (D-VOL-6). |
| D-CHK-3 | A check step without `on:` runs in the root of each entry's check instance; a step whose `on:` names a node runs only in the check instance of the entry that is that node or holds it as an inner or beside node, in that node's venue there. Checking several candies is a pipeline stage that names them (`candy:`, D-FLOW-1), at most `concurrency:` candies at once; there is no other set of checks. |
| D-CHK-4 | A check instance installs the build under test. A package that one of its candies installs and that the `charly-packaging` node of the running charly's release names — its `name`, or `<name>-<variant>` (D-CANDY-6) — is built from the running binary by `release-package`, run in that node's own project, and installed in place of the repository's copy; the repository stays configured, so the package's dependencies come from it. Every other package, and every package outside a check instance, comes from its repository. |

## 17. Deployments

### 17.1 Deployment kinds

<!-- schema: _deploymentKindWord -->
| Kind | Takes | Realization | Venue |
|---|---|---|---|
| `pod` | `from:` a box, a source or a deployment, `publish:`, `mount:` | the image form, run by the configured container engine | `container` |
| `vm` | `from:` a box, a source or a deployment, `publish:`, `mount:` | the form its hypervisor boots, copy-on-write | `ssh` |
| `kubernetes` | `node:` to create a cluster where it is written, by the configured cluster driver, `from:` another created cluster to create an instance of it (D-DEP-9), or `connect: {kube}` to an existing one; `default:`, `admission_policy:`, `kubeconfig_context:`, `storage:` and `ingress:` set its policy | a cluster; workloads are inner nodes | `kube` |
| `local` | `require:` candies; at top level, `connect:` to its host through `shell`, `ssh` or `kvm` | the IR applied to that host | `shell`, `ssh` or `kvm` |
| `agent` | `from:` a box or a source, the runtime's own `config` | a workload, deployed and observed like any other | the machine it runs on |
| `volume` | `type`, `host`, `config`, `lease`, `external`, an optional `from:` and `pull:` | a store of bytes on its backing, filled once (§17.8) | none: it is mounted, never entered |

Each kind is one row of `_deploymentKind` (S11): `create` is what creating it takes, `connect` the
venues it may be reached through instead, `top` how a top-level or beside node of it is placed,
`admit` what its body holds, `beside` what may stand beside it, `content` whether it takes
`require:`, and `host` the host capabilities an inner node of the kind needs from the deployment it
is written in (D-NEST-7). Every body and placement is derived from the rows; a new kind is a row.

Every deployment kind takes these fields:

<!-- schema: #DeploymentFields -->
| Field | Meaning |
|---|---|
| `description` | what the deployment is |
| `step` | its steps; its checks are deployment checks (D-DEP-8) |
| `disposable` | `true`: charly may destroy, recreate or reverse it without asking (default `false`, D-DEP-3) |
| `preemptible` | `true`: a non-preemptible lease may stop it (default `false`, D-HW-4) |
| `update_gate` | which checks re-verify it after `charly update` (default `full`) |
| `concurrency` | how many beside nodes realize at once (default `1`) |
| `instrument` | recordings attached to the run, by name: `display`, `console`, `log` or `audio` |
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
| `config` | what the **bound** driver's plugin understands — a domain definition, a machine type, a firmware (D-HW-5, S10). It is the one open field: this document never types it, it never names a driver (D-DRV-2), and it never restates a grant or a size (D-HW-4) |

Sizing is a need (§8): `cpu: {core: {count: 2}}`, `memory: {ram: {size: 2Gi}}`,
`storage: {root: {size: 20Gi}}`, leased like any other host resource (§9.2); a network is a
capability one deployment provides and another needs. A deployment is created where it is written,
with its kind's `create` fields, or connected through one venue of `#VenueAlt` its row admits
(`connect:`) — never both (D-DEP-6).

| ID | Requirement |
|---|---|
| D-DEP-1 | `pod` and `vm` are written identically: the same `from:`, fields, inner nodes and captures. A pattern that works on one and not the other is a defect in the plugins, never a documented limitation; what differs between them is driver data (D-DRV-3) and the `os` boot content (§16.4). A workload that is a guest of a cluster says where it lands: its own `placement`, with the cluster's `default:` applying where it names none (§14.5) — so the placement of a `vm` written inside a `kubernetes` body is the `vm`'s to state, not only the cluster's. |
| D-DEP-2 | A `pod`, `vm` or `kubernetes` deployment takes no `require:`; content comes from the box, or from an inner `local` node applied to the running venue. |
| D-DEP-3 | `disposable: true` is the only authorization for unattended destroy, rebuild, or apply-and-reverse; inner nodes inherit it and cannot widen it. An `ephemeral` deployment — one that must be removed when its time to live ends — is disposable by that declaration; nothing else implies `disposable`. A check instance is `ephemeral` (D-CHK-2), so it is disposable whatever the deployment it is `from:` declares, and that authorization never reaches the deployment it is `from:`. |
| D-DEP-4 | Core holds a deployment's lock for the whole of every command that mutates it (its argument definition declares `mutates: true`); every method the command calls runs under that one lock, and a second mutator fails immediately naming the holder. |
| D-DEP-5 | Realized state (resolved ports and images, bindings, leases, reverse records, the kind's own records) lives in the state root (§20), written through `put` with a `state` key. |
| D-DEP-6 | A deployment is either created where it is written — the default, with its kind's `create` fields — or connected (`connect:`), never both; which a kind admits at top level is its row's `top`, and an inner node is always created. |
| D-DEP-7 | Publishing and mounting belong to `pod` and `vm`; a `default:` may supply them, never carry a second meaning (§14.5). Sizing and networks are needs of any deployment (§8). |
| D-DEP-8 | A deployment's checks are deployment checks (§16.5). |
| D-DEP-9 | A `pod` or `vm` whose `from:` names another `pod` or `vm`, and a created `kubernetes` whose `from:` names another created `kubernetes`, is an **instance** of it: the source's body is its origin step of the defaults chain (§14.5), inner and beside nodes included, but its identity-bound values — a pinned published `port`, the implicit volume nodes, and the names a cluster derives from its identity (its kube context, its nodes' foreign names) — are its own. A connected cluster has no instance (D-VAL-21). A box deployed more than once is several deployments; there is no other instance form. |

**Publishing.** A deployment publishes any number of the endpoints its stack provides, each to its own
host port, so any number of deployments may serve the same guest port. Each `publish` entry is a
`#Publication`: a number pins the port, `auto` leases a free one at every realization, and an entry
with no port derives one that is stable for the deployment — its identity hashed into the local
document's `port_range`, probed in order on a collision and recorded in state (D-DEP-5) — so twenty
pods that all serve `8080` each get their own localhost port with nothing written. A published host
port is a lease (D-HW-8): two deployments holding one address and port are refused, naming both.

<!-- example: publish-ports uses-context -->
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

| ID | Requirement |
|---|---|
| D-PUB-1 | A `publish` entry names a provided endpoint and carries a `#Publication`: an optional `port` (a number or `auto`) and an `address`, `127.0.0.1` by default. D-VAL-13 applies to the entries after the defaults chain is applied. |
| D-PUB-2 | A published host port is leased (D-HW-8) at the address it binds: a second holder of one address and port is refused, naming both deployments. |
| D-PUB-3 | An entry without a port takes one derived from the deployment's identity (D-NEST-4) within `port_range`, stable across realizations and recorded in state; `auto` leases any free port of `port_range` at each realization and never one another deployment's pinned or derived port names. `port_range` is `40000`–`49999` unless the local document sets one (the schema's default, D-DEF-3). |
| D-PUB-4 | A check, a document or a test reaches an endpoint by its name (D-VERB-8), never by a host port; `charly status` shows each deployment's resolved `endpoint → address:port` from state. |

### 17.2 Nesting: where a node is written is what it means

- **Inside** a body, a named node is part of that node: content composed into it, or a
  deployment realized inside its venue.
- **Beside** a `pod` or `vm` kind key, a named node is an alongside node: its own root, sharing
  the parent's lifecycle and network.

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
becomes a need of the parent, granted by the parent's kind like any other host need (§9.1). Nobody
writes it: a pod with a VM written inside it gets `/dev/kvm` and nothing wider, and the same pod
without one does not.

<!-- schema: _deploymentKindWord -->
| Written inside a `pod` or `vm` | The parent's derived need |
|---|---|
| `pod`, `kubernetes` | `device: {fuse, tun}`, `isolation: {userns}` |
| `vm` | `device: {kvm, vhost_net}` |
| `local`, `agent`, `volume` | nothing |

| ID | Requirement |
|---|---|
| D-NEST-1 | Tree position is the only expression of nesting; one loader function derives it and one walk reads it. |
| D-NEST-2 | Each kind's row declares what its body admits and what may stand beside it; anything else is an error naming both. Core holds no nesting table. |
| D-NEST-3 | `from:` and `require:` name what a node is built from; they never place a node. |
| D-NEST-4 | A node's identity is its dotted path; every foreign name (container, domain, unit, ssh alias, kube context) is the identity with each dot replaced by `--`. A node name never contains `--`, so foreign names never collide. |
| D-NEST-5 | Inner nodes are realized after their parent and destroyed before it; alongside nodes follow the parent's lifecycle as their own roots, `concurrency:` at a time. A nested deployment is realized through its parent's venue. |
| D-NEST-6 | A node inside another node is created there — an inner `local` applies to its parent, an inner `kubernetes` creates its cluster on it — and never connects; a top-level or beside node is placed as its kind's row's `top` admits (a `local` always connects). |
| D-NEST-7 | A node written inside a `pod` or `vm` adds the `host` of its kind's row to its parent's needs, and only there; it is derived from tree position, never authored, and granted by the parent's kind as any host need (§9.1, D-HW-1). A deployment needs nothing to be nested in, and an author never writes a capability to nest one. |

### 17.3 Captures

A capture is a box whose `from:` names a deployment (§14.1): the deployment's state after its
checks pass. `instrument:` attaches recordings while a deployment's checks run. Every check
receives `CHARLY_BIN`, the path of the running charly binary, and `CHARLY_VERSION`, its release, so a check states that an installed charly is the build under test (D-CHK-4).

| ID | Requirement |
|---|---|
| D-CAPTURE-1 | A capture is taken after its deployment's checks pass; the captured artifact is immutable and outlives the deployment. |
| D-CAPTURE-2 | Realizing a node that starts from a capture realizes the captured deployment first if the artifact does not exist. |
| D-CAPTURE-3 | A capture is deleted only when nothing in state references it. |
| D-CAPTURE-4 | A capture takes the filesystem, or with `capture: process` also the running processes, where the kind's driver row declares process capture (D-VAL-11) — a rootful container engine whose runtime restores checkpoints, or a microVM checkpointing inside its own guest. |
| D-CAPTURE-5 | `restore` returns a deployment to a capture it took, in place and under its lock: its filesystem, and its processes when the capture holds them. It is the one way back to a known state; a kind or a driver has no second one. A `kubernetes` deployment captures and restores its cluster state. |

### 17.4 Examples

The examples from here on assume the `import:` block of §18.2 and the `plugin:` block of §7.

One box as a pod and as a VM — written identically:

<!-- example: namespaced-reference uses-context -->
```yaml
namespaced-build-host:
    pod:
        description: A build host whose box is reached through a namespace.
        from: arch.arch-image
```

<!-- example: pod-and-vm uses-context -->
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

<!-- example: nested-deployment uses-context -->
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

<!-- example: capture-lanes uses-context -->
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

<!-- example: capture-cross uses-context -->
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

<!-- example: process-capture uses-context -->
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

<!-- example: deploy-pod uses-context -->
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

<!-- example: deploy-vm uses-context -->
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

<!-- example: deploy-local uses-context -->
```yaml
host-tools:
    local:
        description: Command-line tools applied to this host and reversed again.
        connect: {shell: {}}
        require: [devtool.ripgrep]
        disposable: true
        env: {HOST_GATE: "1"}
        install_opt: {allow_root_task: false, with_service: false, verify: true, builder_image: arch.arch-image}
        step:
            - check: ripgrep runs on the host
              command: rg --version
```

**kubernetes** — a cluster created on the host by the configured cluster driver, with a workload inside:

<!-- example: deploy-kubernetes uses-context -->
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
takes, the lease mode each grant it makes imposes, and its tool.

<!-- schema: _driverWord -->
| Driver | Subsystem | Default |
|---|---|---|
| `podman` | `pod` | the default |
| `docker` | `pod` | |
| `containerd` | `pod` | |
| `libvirt` | `vm` | the default |
| `qemu` | `vm` | |
| `krun` | `vm` | |
| `firecracker` | `vm` | |
| `kind` | `kubernetes` | the default |
| `k3s` | `kubernetes` | |
| `pi` | `agent` | the default |
| `tmux` | `agent` | |
| `secret_service` | `secret` | the default |
| `gpg` | `secret` | |
| `file` | `secret` | |

<!-- example: local-document -->
```yaml
driver:
    pod: containerd
    vm: firecracker
    kubernetes: k3s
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

| ID | Requirement |
|---|---|
| D-DRV-1 | Every subsystem (`_subsystem`) takes its driver from the local document's `driver:` (`#Driver`): one word among that subsystem's rows of the driver table, defaulting to the subsystem row's `default` — one of its own drivers, so a subsystem has exactly one default. A driver is a row, never a plugin, kind, field or command of its own. |
| D-DRV-2 | No authored document names a driver. A box runs unchanged under every driver of its kind; a need its driver cannot grant is an unmet need (D-HW-3). |
| D-DRV-3 | A driver row declares what it gives: the form it consumes (§14.2), the accesses its venue serves (§17.7), the capture scopes it supports (D-CAPTURE-4), the isolation and privilege it can grant (§9.1), and the lease mode each grant imposes (D-HW-8). The kind's methods read the row; a difference between two drivers is a row value, never a code branch outside the row. |

### 17.7 Venues

A desktop that is ready when its display answers, and a workstation reached through an IP-KVM,
which serves `display`, `console` and `power` but no `exec`:

<!-- example: display-venue uses-context -->
```yaml
desk-session:
    description: A Wayland desktop session, ready once its display answers.
    package: [sway, foot]
    step:
        - check: the compositor's display answers
          phase: ready
          display: {screenshot: {}}
          retry: {until: 60s}
        - check: the terminal window is open
          display: {window: {app_id: foot}}
        - check: the terminal has focus and its clipboard answers
          display: {focus: {target: initialtitle:foot}}
        - check: a screenshot of the desktop is not blank
          display: {screenshot: {artifact: /tmp/desktop.png, artifact_min_bytes: 4096, artifact_not_uniform: true}}
        - check: the shell prompt is on screen
          display: {screenshot: {artifact: /tmp/prompt.png, artifact_contains_text: "user@host"}}
        - check: a key press and a typed line reach the focused window
          display: {key: {key: Return}}
        - check: a line is typed into the terminal
          display: {type: {text: "echo hello"}}
        - check: the display is up
          display: {status: {}}
        - check: a right-click lands on the top-right corner
          display: {click: {x: 1280, y: 40, button: right}}
        - check: the pointer moves to the centre
          display: {mouse: {x: 640, y: 360, button: left}}
        - check: the clipboard answers and is then set
          display: {clipboard: {action: get}}
        - check: the clipboard holds the copied line
          display: {clipboard: {action: set, text: "echo hello"}}
        - check: a desktop notification is raised
          display: {exec: {command: "notify-send done"}}
        - check: the settings window is minimised
          display: {minimize: {target: initialtitle:Settings}}
        - check: the settings window is closed
          display: {close: {target: initialtitle:Settings}}
        - check: the bar's surface is on screen at a known size
          display: {surface: {name: omarchy-bar, present: true, width: 1280, height: 32}}
        - check: the primary output is 1280x800
          display: {screen: {name: eDP-1, width: 1280, height: 800}}

lab-workstation:
    local:
        description: The lab workstation, observed and powered through its IP-KVM.
        connect: {kvm: {address: 10.0.0.42:443, secret: lab-kvm}}
        step:
            - harness_check: a login screen is shown
              evidence: [display]
              artifact: /tmp/login.png
              image: [/tmp/login-zoom.png]
              mime: image/png
              expect: {contains: "Sign in"}
              llm: {model: lab-vision, request: {temperature: 0}}
              fail_on: [timeout, unparseable]
              redo: {on_fail: [timeout], max: 3, escalate_after: 2}
```

<!-- example: protocol-verbs -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

browser-venue:
    description: A browser venue, its tool server and its session bus.
    package: [curl]
    step:
        - check: the browser is up
          cdp: {status: {}}
        - check: the browser lists its tabs
          cdp: {tab: {}}
        - check: the browser opens the local page
          cdp: {open: {url: "http://127.0.0.1:8080/"}}
        - check: the page renders the greeting
          cdp: {text: {url: "http://127.0.0.1:8080/"}}
        - check: a screencast session starts
          cdp: {session: {action: start, fps: 5}}
        - check: the tool server answers
          mcp: {ping: {endpoint: toolkit}}
        - check: the tool server lists its tools
          mcp: {tool: {endpoint: toolkit}}
        - check: the named tool is served
          mcp: {tool: {endpoint: toolkit, name: read-file}}
        - check: the filesystem tool answers a call
          mcp: {call: {endpoint: toolkit, tool: read-file, config: {path: /etc/hostname}}}
        - check: the session bus lists its names
          dbus: {name: {bus: session}}
        - check: the session's own name owns the bus
          dbus: {name: {bus: session, name: org.charly.Tools}}
```

Every venue is one alternative of `#VenueAlt`: `container`, `ssh`, `shell`, `kvm` and `kube`.
`connect:` writes one; a kind's `venue` method returns it resolved, with `via` (the venue it is reached
through) and `access` — what it serves, read from its driver row. Every interaction with a deployment
is one access: `exec` (a shell, a command, a step), `copy`, `log`, `console`, `display` (a screen over
VNC or SPICE, its keys and its pointer), `forward` (a port) and `power`. The deployment commands of
§22 are these accesses, for every kind and every driver alike.

| ID | Requirement |
|---|---|
| D-VENUE-1 | An interaction with a deployment is one access of its venue, reached through the one deployment command set (§22) and `venue_exec`; no kind, driver or application has an interaction path of its own. |
| D-VENUE-2 | A venue declares the accesses it serves (`#VenueFields`). An access it lacks — a microVM venue serves no `exec` — is refused naming the venue, never emulated, and a step that needs it is a load error (D-VAL-12). |
| D-VENUE-3 | The `script` venue serves `exec` and `copy` by **recording** them, in order, into one POSIX shell script instead of performing them; nothing it records runs where the command runs. No kind lists it under `connect:`: a command run with `--emit` (D-CLI-6) makes it the root parent venue of the deployments it realizes, so every kind and driver renders through its own `realize`. A read that `realize` needs becomes a guarded shell conditional (D-IR-2), and a read with no guarded form fails the emit, naming the step. The script uses the driver D-DRV-1 selects and needs on its target only that driver row's `tool` and the `os`'s package manager, never charly. A publication entry with `auto` (D-PUB-3) fails the emit, naming the entry: a script runs without charly and records nothing, so it cannot lease a port that stays stable and recorded in state; a literal host port emits as written, and so does a port derived from the deployment's identity: it is computed at emit time, and the script states the `port_range` it was derived from, since that range is the emitting host's (D-PUB-3). |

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
| `name` | the top-level `volume` node it mounts; `null` clears a name a default supplied |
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
| written inside a `pod` or `vm` body | `<deployment>--<name>` | the same | that deployment and its inner nodes |
| top-level, written or generated for a `name` | `<name>` | its own: removed only by `charly volume remove`, or by `charly clean` retention once nothing mounts it | every deployment whose mount names it |

A mount is realized by the deployment's kind: a bind or engine-volume mount in a `pod`, a virtiofs share in a `vm`, a claim in a cluster. Two deployments that name one volume share it, and neither owns it: the node alone holds the bytes,
the backing and the lifetime, and removing either deployment, or both, never deletes it. Every backing
stores a volume under `R` and nowhere else: the engine volume `charly-R`, a `bind` at `host` or
`$CHARLY_DATA_HOME/volume/R`, and an `encrypted` store whose cipher is at `host` or
`$CHARLY_DATA_HOME/volume/R` and whose plaintext is at `$CHARLY_RUNTIME_DIR/volume/R`.

<!-- example: volume-contract uses-context -->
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

<!-- example: volume-placement uses-context -->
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
        description: A second deployment that reads the model store and keeps its own database.
        from: vol-share-box
        mount:
            models: {writable: false}
```

**Filling.** A volume is filled by its `from:` once, at its first realization, and then by its `pull`
list, in order, wherever an entry is not yet satisfied. An `url` pull is the common case: charly
downloads it through the store (D-STORE-3), verifies it when `sha256` pins it — and otherwise records the
digest it got, as it does for a mutable tag (D-STORE-5) — and places it at `to` without overwriting. A
`command` pull runs a tool of the box, in the venue of a deployment that mounts the volume writable, after
the services its `after` names are running, and is skipped while its guard holds. A `source` pull places a
pinned artifact under `to`. Pulls only ever add. They run under the volume node's lock (D-DEP-4): the
first writer fills it, and every other mount — every reader among them — waits on the volume's
readiness (D-LAW-5).

| ID | Requirement |
|---|---|
| D-VOL-1 | A candy declares mount points: a guest `path`, the `lease` mode a writer takes, whether this box writes, and how a volume mounted there is filled. It never names, places or shares a volume; that is the deployment's (D-VOL-2). |
| D-VOL-2 | A deployment's `mount:` maps a declared mount point, or any name with its own `path`, to a volume: a top-level `volume` node by `name`, or else an implicit inner node configured by `type` and `host`. A `name` mount carries no `type` or `host`, because a volume's backing is its node's. A declared mount point the map names no entry for is mounted on an implicit inner node (the schema default of `mount:`, §14.5). |
| D-VOL-3 | A volume's realized name is its node's D-NEST-4 foreign name, and one function maps it to storage for every backing — the engine volume `charly-<name>`, `$CHARLY_DATA_HOME/volume/<name>`, and for an encrypted volume the plaintext at `$CHARLY_RUNTIME_DIR/volume/<name>`. No volume name or path says how the volume is used. |
| D-VOL-4 | Filling a volume — `from:` and `pull` — is no-clobber and serialized under the volume node's lock; a later configuration never overwrites files already present. |
| D-VOL-5 | A `volume` node has its own lifecycle (M5). Removing a deployment removes its inner volume nodes and nothing else; `charly volume remove` refuses a node a configured deployment mounts, and never removes an `external` one. |
| D-VOL-6 | A writable mount takes a lease on its volume in the strictest mode declared for it: `exclusive` when any mount point of a box that mounts it, or the volume node itself, says `exclusive`, otherwise `shared`. `exclusive` admits one writer; a `writable: false` mount takes a reader's lease that conflicts with no one. A volume node that writes `lease: shared` while a mount point of a box that mounts it declares `exclusive` is not resolved but refused (D-VAL-18). A read-only mount is enforced by the backing, never only declared; a conflict is a lease refusal naming both deployments (D-HW-8). |
| D-VOL-7 | A volume's `from:` is optional: without it the volume starts empty; with it the volume starts as an `oci` source's artifact, a box's content at the mount's guest path, or a clone of another volume. A box's own content at a declared mount point is the implicit volume's `from:` by default. |
| D-PULL-1 | A `pull` entry is one row of `#PullAlt`: `url` (a download, optionally pinned by `sha256`, credentialed by a `secret` the deployment uses, optionally `extract`ed), `command` (a tool of the box, with its `guard`, the services it waits `after`, and `background` to let the deployment become ready before it completes) or `source` (a pinned source placed under `to`). A new way to fill a volume is a row. |

## 18. Names, references and fetching

### 18.1 Name forms

| Form | Example | Resolves to | Allowed in |
|---|---|---|---|
| short name | `redis`, `k3s-vm.cluster` | a node of this project; dots walk into inner nodes | documents and CLI |
| namespaced name | `devtool.ripgrep` | the node of the repository the `import:` binds to that namespace | documents and CLI |
| repository reference (CLI) | `opencharly/arch@v2026.276.1200:workstation` | the node in that repository at that release | CLI only |

| ID | Requirement |
|---|---|
| D-REF-1 | These are the only name forms; a dotted name's first segment is a namespace if one with that name exists, otherwise a node of this project (D-VAL-4). |
| D-REF-2 | A short name never resolves outside its project: no search path, no catalog, no fallback. Outside a project, a short name on the CLI is an error. |

### 18.2 Imports

<!-- example: imports context -->
```yaml
repo: example/lab
import:
    arch: '@github.com/opencharly/arch:v2026.276.1200'
    devtool: '@github.com/opencharly/devtool:v2026.276.1200'
    charly: '@github.com/opencharly/charly:v2026.276.1200'
    cachyos: '@github.com/opencharly/cachyos:v2026.276.1200'
    demo:
        path: ../demo
```

| ID | Requirement |
|---|---|
| D-REF-3 | A repository reference is `{repo, release, digest}`; an `import:` may instead name a directory as `{path}`. `repo` is `owner/name` for a repository on GitHub and `host/owner/name` for one on any other host, and this one form names a repository everywhere: a document's `repo:`, `import:` and `plugin:`, a harness's `checkout:` and the CLI (D-REF-7). `release` is a tag; `digest` is the sha256 of the release's tree, verified on every fetch. Its AUTHORED surface is field-scoped: an `import:` value is the manifest string `'@github.com/<owner>/<name>:<tag>'` for a GitHub repository, the map for a repository on any other host (whose `host/owner/name` form the string cannot carry), or the map's `path` arm for a `{path}`; a `candy:` or `require:` pin writes the string, and a `plugin:` entry and a `repo:` field write the map — one surface per statement, each parsed into the one reference (D-VAL-24). A `plugin:` entry has no `{path}`: a document never says where a developer's working tree is (D-REF-9). `repo` written as `github.com/owner/name` is not a second spelling of the map and is rejected. |
| D-REF-4 | A namespace names its repository, in the singular; its recommended form is the repository's own name. |
| D-REF-5 | `charly box reconcile` is the only writer of `release`, `digest` and the digests that pin `oci` origins; it prints the diff. |
| D-REF-6 | An imported project resolves its own names through its own imports, which the importer does not see. A released project's references are all `{repo, release, digest}`. |

### 18.3 References on the command line

```bash
charly box build web-shell                                            # short name
charly box build arch.workstation                                     # namespaced
charly box build opencharly/arch@v2026.276.1200:workstation           # a released repository on GitHub
charly box build gitlab.com/example/lab@v2026.276.1200:web-shell      # a released repository on another host
charly box build opencharly/arch:workstation                          # newest release; prints it and its digest
charly box build opencharly/arch@main:workstation                     # a branch, development only; prints the commit
```

| ID | Requirement |
|---|---|
| D-REF-7 | A CLI repository reference is `<repo>[@<release or branch>]:<name>`, with `<repo>` in the one form of D-REF-3. Without `@…` the newest release is used. Every resolution prints the repository, release or commit, and digest it used. |
| D-REF-8 | A repository reference is accepted wherever the CLI takes a node; there is no `--repo` flag. |
| D-REF-9 | `CHARLY_REPO_OVERRIDE` is the one way to run a repository from a working tree, for test and development: comma-separated `<repo>=<path>` pairs, `<repo>` in the form of D-REF-3. In that invocation every reference to the repository resolves to the tree at `<path>`, whatever release it names, and no digest is verified for it; `charly box reconcile` refuses to write a release or digest for it, and `charly box validate` reports it (D-PLUG-6). No document writes it: a `charly.yml` reads the same with and without it. |
| D-REF-10 | A pin is what a tree records of another repository: a submodule's commit, a repository reference's release, a module requirement on an `opencharly` module, a workflow's reusable reference. Every pin a change touches names its producer's newest release, or for a submodule the tip of its declared branch, as of the time of the change's head commit; a change that moves a submodule pin touches every submodule pin of its tree, and a pin that equals another pin is judged against that one. A pin is never held below this because something fails there: the failure is fixed at its owner and the pin advances (D-LAW-5). A pin no change touches is reported; a gate checks the rest, with no exemption list. |

## 19. A complete project

Everything it uses is declared in it, so a freshly installed `charly` runs it as is.

<!-- example: complete-project -->
```yaml
repo: example/hello
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-container: {repo: opencharly/plugin-container, release: v2026.276.1100, digest: "sha256:8e2100d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-machine:   {repo: opencharly/plugin-machine,   release: v2026.276.1100, digest: "sha256:c04d00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-check:     {repo: opencharly/plugin-check,     release: v2026.276.1100, digest: "sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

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
charly box validate                 # the declared plugins, their words, and how each runs
charly check run hello-web          # realizes check-hello-pod and check-hello-vm, checks, removes them
charly deploy add hello-vm-next     # realizes and captures hello-vm first if needed
```

---

# Part IV — Runtime, CLI and repositories

## 20. Store, state and configuration

| ID | Requirement |
|---|---|
| D-STORE-1 | The roots, resolved by ONE resolver on the contract surface — `spec/storeroot`, so the plugin host and every plugin it serves resolve the same trees from the same code, with `sdk/storekit` re-exporting it as its own API — configuration `$XDG_CONFIG_HOME/charly` with search path `$XDG_CONFIG_DIRS/charly`, data `$XDG_DATA_HOME/charly` with search path `$XDG_DATA_DIRS/charly`, state `$XDG_STATE_HOME/charly`, cache `$XDG_CACHE_HOME/charly` (the compatibility override `CHARLY_CACHE_DIR`, used verbatim), runtime `$XDG_RUNTIME_DIR/charly`. It implements the XDG Base Directory semantics of `github.com/adrg/xdg`; an empty or relative XDG variable takes the specification's default, and an unset `XDG_RUNTIME_DIR` falls back to the state root. Each XDG input has a charly-only override — `CHARLY_CONFIG_HOME`, `CHARLY_CONFIG_DIRS`, `CHARLY_DATA_HOME`, `CHARLY_DATA_DIRS`, `CHARLY_STATE_HOME`, `CHARLY_CACHE_HOME` and `CHARLY_RUNTIME_DIR` — which takes precedence for charly over its XDG input. The `CHARLY_*_HOME` and `CHARLY_*_DIR` overrides name a COMPLETE charly root (an absolute path, not an XDG base); the `CHARLY_*_DIRS` overrides name a colon-separated list of COMPLETE charly directories (not XDG bases). A relative or empty value is invalid and is ignored, so the XDG input's default applies; when both cache overrides are set, `CHARLY_CACHE_HOME` wins. It additionally honours `CHARLY_REPO_CACHE` (decided by the design's keeper, 2026-11-20 — no CHARLY_ variable is dropped): when set, it names the remote-repo `repos` directory verbatim; it is a path-naming compatibility override, never a root override, and it never moves any other root. |
| D-STORE-2 | The local document's host fields hold only what the host's keeper sets — one driver per subsystem (D-DRV-1), the leasable host resources (D-HW-4), the project-less `plugin:` list, whether the OS packages a plugin needs may be installed on the host (D-STORE-9), and each plugin's own section — under its own schema: the build plugin's `#BuildSection` (D-STORE-15) and the operations plugin's `#OperationsSection` (D-STORE-16) among them. |
| D-STORE-3 | One content-addressed store holds every cached item: fetched repositories, CUE modules, plugin binaries, load results and artifacts. Its on-disk form IS an OCI Image Layout, and no other on-disk cache format exists: a store tree is that layout and nothing else — no `.lock`, no `locks/`, and no sidecar file of any kind. A view is a derived, hardlinked reconstruction of an entry for a consumer that needs real files; it is not a second store and holds no content of its own. The payload/validity split that keeps a resolution record out of the payload's digest is D-STORE-6. Entries are immutable, keyed by input digest, published by atomic rename; reads take no lock. |
| D-STORE-4 | A plugin binary's key covers its module source, `go.sum`, the toolchain and the platform. |
| D-STORE-5 | A mutable name (a branch) resolves to a commit before it reaches the store; it re-resolves only on `--refresh`. |
| D-STORE-6 | Stored payloads contain no timestamps or absolute paths unless they are inputs. Validity metadata — which necessarily carries a resolution time — lives in the entry's config blob, deliberately outside the payload digest, and that split is a requirement rather than a compromise: never "fix" it by stripping the validity record or by polluting a payload with it. |
| D-STORE-7 | `charly clean` keeps what state references and evicts the rest within a size budget; locks die with their holder. It never touches the data root (D-STORE-12). |
| D-STORE-8 | Tests use injected roots — the resolver's `Resolver` type — and write nothing outside their temporary directory; the process-environment default is covered by one non-parallel or subprocess test. |
| D-STORE-9 | `local_install` is `false` by default, so charly installs nothing on the host that runs it unless the host's keeper enables it. `charly local-install` (§22) is the one command that installs the OS packages a declared plugin needs (D-CANDY-6) on that host; it refuses while `local_install` is `false`, unless `--local-install` enables the install for that invocation. While the switch is `false` every other path reports the missing packages (`charly doctor`) or fails naming them — never installs. |
| D-STORE-10 | The store is served, read-only, as an image registry to the deployments that pull images — a container engine, a cluster's nodes — and a built image reaches a cluster through that view or by delivery into the engine store the cluster reads. The registry is a view of store entries (D-STORE-3), never a second copy, and nothing it serves is fetched again from a public registry. |
| D-STORE-11 | The resolver is the only reader of the host's base-directory environment for charly-owned paths. Outside `spec/storeroot`, no code reads `HOME`, an `XDG_*` variable or a `CHARLY_*` root override, or builds `.config`, `.local/share`, `.local/state` or `.cache` into a charly path. A user-supplied `~`/`$HOME` expansion and a third-party application's own base directory are the named exceptions, each in the XDG gate's allowlist with its reason. |
| D-STORE-12 | `$XDG_DATA_HOME/charly` holds durable user data that cannot be re-derived — SSH keys, VM disks and per-VM state, bind and encrypted volumes (`volume/`, D-VOL-3); an encrypted volume's plaintext is a mount in the runtime root, never stored. It never holds a cached item: a built image or artifact remains the cache store's (D-STORE-3, D-STORE-10), and `charly clean` never evicts the data root (D-STORE-7). |

| D-STORE-13 | A host path a document writes is a literal absolute path, or a path relative to `~/` or to a root token — `$CHARLY_CONFIG_HOME`, `$CHARLY_DATA_HOME`, `$CHARLY_STATE_HOME`, `$CHARLY_CACHE_HOME`, `$CHARLY_RUNTIME_DIR` for charly's own roots, `$XDG_CONFIG_HOME`, `$XDG_DATA_HOME`, `$XDG_STATE_HOME`, `$XDG_CACHE_HOME`, `$XDG_RUNTIME_DIR` for another application's — and one function expands it through the resolver (D-STORE-1), so a relocated root moves every path written against it. |
| D-STORE-14 | A repository's document writes a host path — a field the schema types `#HostPath` — only in the token or `~/` form; a literal absolute host path is the local document's alone. A guest path, and a step's path in the venue it runs in, is not a host path. |
| D-STORE-15 | The build plugin's section of the local document (`#BuildSection`) holds how this machine builds: `concurrency` — how many boxes build at once; `action_concurrency` — how many IR actions of one build run at once, `auto` taking the host's CPU count up to `action_concurrency_limit`; `context_ignore` — paths kept out of every build context; `cache` — where the build cache is kept between builds: in the `image`, in an image `registry`, in the CI runner's own cache (`ci`, which the build plugin maps to its daemon's backend, D-NAME-3), or `none`; and `daemon` — the build daemon's own settings, which the build plugin types (S10). A repository's document carries none of them (D-DOC-2): a build tunable is the machine's, never the project's. |
| D-STORE-16 | The operations plugin's section of the local document (`#OperationsSection`) holds what `charly clean` keeps: `retention.image` — the newest tags of each box — and `retention.check_run` — the newest check-run records of each check instance. Every command that prunes reads that one section, and a repository's document carries none of it (D-DOC-2). |

**The local document.** The machine's own `$CHARLY_CONFIG_HOME/charly.yml` is a `#Document` like any
repository's: it `import:`s the repositories it deploys from and declares this machine's deployments and
volumes as its own nodes, and it never merges into a project document (§11.3). Its top-level host fields —
`driver`, `resource`, `local_install`, `section`, `port_range` — and every **host-bound**
field — a published port, a mount's or volume's `host`, a `connect:`, the `image_registry` boxes are
published to — are written there, or under a `default:`, and nowhere else.

| ID | Requirement |
|---|---|
| D-DOC-1 | A repository's `charly.yml` and the local document are one schema, `#Document`; there is no separate configuration shape. |
| D-DOC-2 | A host field, and a host-bound field outside a `default:`, appear only in the local document; in a repository's document they are an error naming the field and the two places it may go. |
| D-DOC-3 | The local document references repositories through `import:` and never merges into a project document. |
| D-DOC-4 | The local document's writers are exactly `charly deploy add`, `charly deploy del`, `charly deploy adopt`, `charly config` (with `config setup`) and `charly migrate`, and no person writes it; D-CLI-2 refers here for them. `deploy add` writes the deployment — its `description`, taken from the box, and its `from:` — and the placement of every volume it mounts that is not yet placed: for an implicit inner volume, the mount's `host` at `$CHARLY_DATA_HOME/volume/<deployment>--<mount>`; for a named one, its top-level `volume` node with `description` and `host` at `$CHARLY_DATA_HOME/volume/<name>`, which every later deployment naming it reuses. Each `host` is written in root-token form (D-STORE-13). `config` changes a placement or tightens a lease; `migrate` writes the same shape from an earlier document, keeping each volume's current directory. Realized values — derived and `auto` ports, resolved images, leases — live in state (D-DEP-5) and are never written into a document. |

### 20.1 The audit record

The audit record is an append-only record of every action and its outcome, with a read path of its
own; a log is neither. Records live in the state root (D-DEP-5), so they inherit its durability.

| ID | Requirement |
|---|---|
| D-AUDIT-1 | Every mutation and every authority decision appends **exactly one** record. A decision that leaves no record is unverifiable, which is why this is a requirement and not an option. |
| D-AUDIT-2 | A record names **who** acted, in `identity:`, and a mutation and an authority decision use the **same** field — authority is the grant of a need (§8), not a separate concept. |
| D-AUDIT-3 | A record never holds a secret value. A value that must be referenced is `#Redacted`, because an audit that holds a secret is a leak with a timestamp. |
| D-AUDIT-4 | A record is **append-only**: `audit_append` writes one, and no method of `_hostMethod` mutates or deletes one. |
| D-AUDIT-5 | A record's `action:` is a charly verb or mutation word, never a foreign system's own verb (D-IR-5). |

## 21. Secrets, trust, concurrency

| ID | Requirement |
|---|---|
| D-SEC-1 | Secrets come only from the configured backend; they never enter the store, artifacts, labels, IR, state or output. |
| D-CONC-1 | Any number of sessions run concurrently; shared data is content-addressed or lock-guarded; races are fixed at their cause. |

## 22. Command line

| Group | Commands |
|---|---|
| boxes | `box build <box> [--form image\|disk] [--emit]`, `box validate`, `box new`, `box pull`, `box push`, `box inspect`, `box list`, `box load <box> <deployment>`, `box merge`, `box reconcile`, `box set`, `box add-candy`, `box rm-candy`, `box write`, `box cat` |
| candy | `candy set`, `candy add-<fmt>`, `candy params` |
| deployments (every kind) | `deploy add [--emit]`, `deploy del`, `deploy adopt`, `deploy from-box`, `deploy export`, `deploy import`, `update`, `start`, `stop`, `restart`, `restore`, `status`, `log`, `shell`, `cmd`, `cp`, `console`, `display`, `forward`, `power`, `service`, `volume` |
| vm | `vm clone`, `vm import`, `vm import-container-disk` (the authored-file writers; the VM surface itself is §17.6) |
| checks | `check box`, `check step`, `check live`, `check harness`, `check run`, `check list`, `check report`, `check note`, `check stop`, `check scope`, `check last-tag`, `check self-evaluate`, `check list-harness`, `check sync-credential` |
| agents | `agent …` (runtime, session, run, followup, steer, dispatch, delegate, team, federation, terminal, incident, rca, recover), `tui` |
| project | `pipeline`, `migrate`, `doc generate`, `marketplace generate`, `review`, `release-package` |
| host | `secret`, `config` (`config setup` writes), `cache`, `clean`, `doctor`, `local-install [--local-install]`, `preempt`, `alias`, `audit`, `registry`, `mcp serve`, `version`, `help`, `udev install` |

A capture needs no command: building a capture box realizes and checks the captured deployment if
needed, then captures it. The interaction commands — `shell`, `cmd`, `cp`, `log`, `console`,
`display`, `forward`, `power` — are the venue accesses of §17.7; `start`, `stop`, `restart` and
`deploy del` are the one `transition` method, to `running`, `stopped`, both in turn, and `absent`;
`restore` is the method of D-CAPTURE-5. `pipeline` runs a pipeline (`run`), answers the gate it
waits on (`resume`), and installs, lists, removes or fires its `schedule:` (`schedule`), all under
the one command group the table names.

| ID | Requirement |
|---|---|
| D-CLI-1 | One command per operation, valid for every deployment kind and every driver; no kind- or driver-specific command groups (an application's commands: D-CLI-3). |
| D-CLI-2 | Only `box new`, `box set`, `box add-candy`, `box rm-candy`, `box write`, `box reconcile`, `candy set`, `candy add-<fmt>`, `candy params`, `udev install`, `vm clone`, `vm import`, `vm import-container-disk` and `migrate` write a repository's authored files; only the commands D-DOC-4 names write the local document; and each prints what it changed. |
| D-CLI-3 | Tools inside a deployment are reached with `charly cmd <deployment> <tool>`, and an application's own commands under its plugin's namespace (D-PLUG-7); there are no first-party per-application commands. |
| D-CLI-4 | Every command supports `--format json`; help and MCP tools are generated from the same command definitions. |
| D-CLI-5 | Every command works with only the `charly` binary installed, for projects whose plugins are released `{repo, release, digest}` references; the OS packages a plugin declares (D-CANDY-6) are the one further requirement, met by the host's own package manager or by `charly local-install` under D-STORE-9. |
| D-CLI-6 | `--emit` renders what a command would perform instead of performing it, and prints it: `box build --emit` prints the box's build input, and `deploy add --emit` prints the POSIX script that realizes the deployments through the `script` venue (D-VENUE-3). A command run with `--emit` changes nothing where it runs. |

## 23. Verbs

A verb is a fact verb or a protocol verb, and each has its own table in `DESIGN.cue`. A **fact verb** observes
the state of the system its venue reaches; a **protocol verb** speaks one generic protocol to an
endpoint. Nothing else is a first-party verb.

<!-- schema: keys(#FactVerbAlt) col=2 -->
<!-- schema: keys(#ProtocolVerbAlt) col=3 -->
| Owner (§3.1) | Fact verbs | Protocol verbs |
|---|---|---|
| check plugin | `command`, `file`, `package`, `service`, `process`, `port`, `user`, `group`, `mount`, `kernel_param`, `dns`, `interface` | `http` |
| kubernetes plugin | — | `kube` |
| desktop plugin | — | `display`, `cdp`, `dbus`, `mcp` |

Fact verbs observe what the content declared and what the system has. Every fact verb's input
names the thing it identifies, whether it is `present` (default `true`: it exists and is active —
installed, running, mounted, resolvable, up, listening), and a matcher for each attribute it observes:

<!-- example: fact-verbs -->
```yaml
plugin:
    plugin-build:     {repo: opencharly/plugin-build,     release: v2026.276.1100, digest: "sha256:1b7c00d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}
    plugin-check:     {repo: opencharly/plugin-check,     release: v2026.276.1100, digest: "sha256:5a9000d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9"}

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
          service: {name: sshd, scope: system, none_failed: true, ignore: [getty-tty1]}
        - check: the ssh daemon is enabled in the artifact before it is stored
          phase: artifact
          service: {name: sshd, scope: system}
```

| ID | Requirement |
|---|---|
| D-VERB-1 | A verb observes and never changes state: a state change is a field (§14.4), and the one step that changes state is a `run:` step (D-VERB-5). Which verbs exist is D-VERB-6. |
| D-VERB-2 | A verb shares its name with the field whose state it checks (`package`, `service`, `file`). |
| D-VERB-3 | Step modifiers are defined once in `spec`: every step takes `id`, `run_as` and `timeout` (default `60s`); checks add `phase` (D-VERB-7), `retry` (`#Retry`: re-run the check while its result does not match, until a deadline, for a bounded number of attempts or until the tries stall, `interval` apart, default `2s` — the same repetition a stage takes, D-FLOW-2), `on` (where the check runs: by default its deployment's venue, `{host: {}}` the host's, or `{node: …}` another node's — a box's is its check instance, D-CHK-3), `exit_status` (default `0`), `stdout` and `stderr`. A matcher is exactly one comparison; `not` negates one and `json` applies one at a JSON path. |
| D-VERB-4 | A verb with several operations takes one operation key (`kube: {resource: …}`), never a `method:` string; operation inputs use plain field names, and a wait is the `retry` modifier, never an operation. |
| D-VERB-5 | A step has exactly one intent, and the step table (`#StepAlt`) has one alternative per intent. A `run` step carries its `guard` and exactly one of its `command` or its `render` block, and no verb (D-VERB-1, D-IR-2); a `check` step carries exactly one verb (`#Verb`); `harness_run` and `harness_check` carry none, and a `harness_check` names the venue accesses it may read as `evidence`. |
| D-VERB-6 | A verb is a fact verb or a protocol verb (`#FactVerbAlt`, `#ProtocolVerbAlt`), never both. An application's own checks are `http` with JSON-path matchers, `command`, or a namespaced verb of its non-first-party plugin (D-PLUG-7); a plugin's internal operation is an `api` method (D-ROLE-3), never a verb. |
| D-VERB-7 | Only a check has a phase (§16.5). Each verb declares the phases it can observe: every fact verb observes an artifact and a deployment, because the artifact's instance starts the init and services it declares; only a protocol verb observes a deployment alone. A check's phase is `artifact` when its verb can observe one and `deployment` otherwise, unless the check writes `ready` or `deployment`; a `harness_check` observes a deployment. A phase the verb cannot observe is a load error. |
| D-VERB-8 | An `http` check names either a `url` or an `endpoint` its stack provides. The endpoint form takes the scheme from the endpoint's `protocol`, and the host, port and path from its address, resolved where the check runs — the published host port when the check runs outside the deployment, which for a check instance is the port its `auto` publication leased (D-CHK-2) — so the address is written once, where the endpoint is provided (D-CAP-8). |

## 24. Repositories

| ID | Requirement |
|---|---|
| D-REPO-1 | A repository is a unit of ownership and release, never a unit of content; one concept's plugin code lives in one repository; candies of one family share a repository. |
| D-REPO-2 | Vocabulary data nodes live in the repository of the operating system or domain that owns them. |
| D-REPO-3 | Example plugins live in one examples repository and never ship in a release. |

## 25. Code rules and enforcement

| ID | Requirement |
|---|---|
| D-CODE-1 | D-LAW-5 holds in code: no `sleep` outside the sdk readiness waits, no retry loop, no suppressed error; a gate enforces it. |
| D-CODE-2 | A replaced mechanism is deleted in the change that replaces it; no compatibility file remains. |
| D-CODE-3 | A mechanism is extracted on its second occurrence into the module §3 assigns it to. |
| D-CODE-4 | Comments describe present code; history is the default branch's `git log`: one squash commit per pull request, whose message is the pull request's title and body, at its merge tag. No repository keeps a `CHANGELOG/` directory. |
| D-CODE-5 | Live boundaries are tested against the real service or skipped visibly. |
| D-CODE-6 | A model reviews a change only after every deterministic check of the change has passed; the deterministic checks run in parallel, and a failed one is the change's verdict, with no model called. |

CI gates: the import graph (D-MOD-1, D-MOD-2); schema patterns on every plugin CUE module (D-PAT-1..3); no domain words in core (D-CORE-2); manifest ≡
`describe` (§4.4); typed protocol (D-ROLE-2, D-PROTO-6); protocol conformance in every plugin repository (§4.7); generation reproducibility (D-GEN-2); store roots
only via the contract resolver (D-STORE-1, D-STORE-11, D-STORE-12); test roots (D-STORE-8); no unused kinds or fields (D-LAW-2); the
deployment conformance check (every deployment kind: realize, venue exec, service start, port
binding, need grants, destroy, fresh rebuild; every box as both `pod` and `vm`). The design
check (Appendix A) is not a CI gate: it runs locally and on demand (A.1).

---

## Appendix A — `DESIGN.cue` and the design check

### A.1 What is checked, and why

This document and `DESIGN.cue` state the same design twice: once in prose and tables for readers,
once as schema for machines. Two statements of one thing drift unless something compares them.
The design check is that comparison. It runs locally and on demand — there is no CI gate — and a
change to `DESIGN.md`, `DESIGN.cue`, `GRIEVANCES.md` or the check itself lands only with its output on
the final committed tree pasted into the PR body. It relies on the pinned CUE v0.18.0, on
`git` — the schema-pattern gate (A.11) and the citation control (A.13)
read the pinned modules through the tree's own index — and on `python3`, which the ledger's
definition-shape walk (`scripts/design-shape-check.py`) already needs. No other toolchain is
needed, and in particular no Go.

`DESIGN.cue`, beside this document, is the single copy of the schema: the authoring schema of
Part III and the core↔plugin protocol of §4. It is written with the patterns of §10.1.
When implemented, its definitions move into their owning modules (§10.2, §3.1). Any document can be
validated with `cue vet -d '#Document' DESIGN.cue charly.yml`, the local document included.

| File | Role |
|---|---|
| `DESIGN.md` | the design, normative |
| `DESIGN.cue` | the schema, the single copy |
| `scripts/design-check.sh` | runs every control below, in order; the one command to run |
| `scripts/design-cue.sh` | provides the pinned CUE v0.18.0 |
| `scripts/design-consistency.sh` | compares DESIGN.md with DESIGN.cue |
| `scripts/design-examples.sh` | validates every example and every negative case |
| `scripts/design-dpat.sh` | checks the schema patterns (D-PAT-1, D-PAT-2, D-PAT-3) in every pinned plugin CUE module, on the half of each the pinned CUE text decides (A.11) |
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

**The pin-tag control is retired (A.12).** It asked whether every gitlink of the tree sat at a
release tag. The umbrella instead tracks the branch each `.gitmodules` entry declares: a recorded
gitlink behind the tip of that branch fails a change that touches it and is otherwise reported
(D-REF-10), and its remedy is the maintenance verb `ff`, which fast-forwards every checkout and
stages every gitlink. Appendix ids are stable and are never
renumbered, so the gap is deliberate.

### A.2 `scripts/design-check.sh`

```bash
bash scripts/design-check.sh
```

Runs in the repository root, in order, and stops at the first failure: the toolchain (A.3), the
consistency check (A.4), the example check (A.5), the ledger check (A.8), the citation control
(A.13) and the schema-pattern gate (A.11). It has no logic of its own;
each control lives in exactly one script, and no check writes to the repository. The committed
negative cases (A.5) and the `--self-test` mutations of the ledger check (A.8), of the citation
control (A.13) and of the schema-pattern gate (A.11) are the proof
that each check can fail.

**The gate has a caller.** A control that nothing runs enforces nothing, so the umbrella's
pre-push hook (`hooks/pre-push`) runs this command for a push whose commits change one of the
surfaces these six controls read, and refuses the push on a finding. Which pushes those are is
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
   `cue exp gengotypes`, the leaf-shape producer of §13, whose Go structs carry every field, optional ones
   included, as `json` tags; the CUE language itself cannot enumerate optional fields. A marker
   with no table under it fails; marker-shaped lines inside fenced code are illustrations and
   are skipped. An unmarked table fails too when its backticked first column contains every name
   of a source of three or more names (any struct definition, word list or tag table of
   DESIGN.cue) and those names are more than half of the column's words, so a table cannot
   mirror the schema, with or without words of its own, without being checked. A table that
   names words of many sources, such as the ownership table of §3.1, mirrors none of them.
2. **Word lists and references.** The word lists in `DESIGN.cue` that mirror definitions —
   `_candyField`, `_deployField`, `_directiveWord` — equal the fields of those definitions; the
   verb tables `#FactVerbAlt` and `#ProtocolVerbAlt` share no word (D-VERB-6); and
   every kind list of an `@ref` attribute or a type-table `ref` list (S9) in `DESIGN.cue` equals a `want:` list of
   `design/example/rules.cue`, in both directions, so the executable reference rule cannot drift
   from the schema.
3. **Rules.** Every `// D-…` tag in `DESIGN.cue` names a requirement of this document and has a
   negative case. Every negative case names a tag or a §12.4 rule. The rules `rules.cue` emits are
   exactly the §12.4 rules whose "Design check" column says `rules.cue`; each has a negative case,
   and every owner a §12.4 rule names is an owner in the §3.1 table. The check proves traceability — a tag, a case and an expected error that belong
   together — not that the tagged line is the whole enforcement; that is what review of the tag
   and the case's expected text is for.
4. **Identifiers.** Requirement IDs are unique and numbered `1..n` per area in order of
   appearance. Every ID mentioned in DESIGN.md, DESIGN.cue and the `design/` files —
   ranges `D-X-a..b` included, the parity ledger `design/parity.tsv` (A.7) and the capability
   ledgers `design/dulling.tsv` and `design/dulling-admission.tsv` (A.8) among them — is defined
   here, and every `§` reference in DESIGN.md, DESIGN.cue and in a ledger's requirement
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
7. **Table shape.** Every row of every table in this document carries its
   header's cell count and ends with `|`, so a stray cell cannot silently misalign a normative
   table.
8. **Grammar (§10.1, §13).** `cue vet DESIGN.cue` passes as a package, so the schema's own table
   invariants hold (one default driver per subsystem, D-DRV-1). Every list comprehension is one of
   the derivation forms of D-GEN-8, and no word is written beside a word union
   (`or(_xWord) | "w"`); every default word of a word union is a row of its table; no inline enum has
   three or more words (S3); no `@go(` attribute appears (§13); no definition ends in a retired
   suffix (D-NAME-4); every vocabulary table names an `@vocab` owner that is `core`, `registry`,
   `spec` or a §3.1 plugin; every field name, tag-table key and word is snake_case (D-NAME-2); no
   inline struct declares a named field besides its S4 tag, at any depth (S1, C1); and no row of a
   typed row table writes an inline struct with fields into a shape slot (S11).

### A.5 `scripts/design-examples.sh` — examples and negative cases

**Examples.** Every fenced YAML block of this document starts with ```` ```yaml ```` at the start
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
imports what it uses, so each is validated alone and none can drift from this design; a
`uses-context` block there would join the `context` blocks of this document as a second project.
Every document is extracted into a temporary directory — no copy is kept — and must
pass each stage below, in order:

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
   Deeper nodes and their steps are unified through their parent's definition: CUE cannot
   recurse over arbitrary data, so the dispatch stops at that depth, and the negative cases below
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

A design change whose decision is **contested** gets its RFC **before** the amendment: the contested
call is argued and settled first, and this document is amended once it is — never the reverse.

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
namespaced word, D-PLUG-7) or `retired` (with its replacement, or the zero-use count that makes it
dead, D-LAW-2). The `mechanism` column is the id of a §1.1 mechanism, or `workflow` or `authoring` for what
sits on top of them (§1.1); A.4 check 4 enforces it. The ledger is written in **current** vocabulary on purpose: §2's terms bind this
document, and the ledger's job is to name what exists today.

The ledger is the check, not the structure: a capability with no home amends a mechanism here, first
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
`forbidden` when the target has no form for it, and `unknown` when this document does not govern
it or today's surface could not be evidenced.

`design/dulling-admission.tsv` carries the other half: one row per way a **new** capability enters
the system — a kind, a verb, an operation, a driver row, a capability type, a stage — and whether
that path can be taken without amending this document. It uses the same verdict vocabulary.

`scripts/design-ledger.sh` is the check, and A.2 runs it. It fails, naming the file and the row,
when the ledger does not cover `design/parity.tsv` exactly (one row per capability, in parity order,
no duplicate, no extra), when a verdict or an action is outside its enum, when a row is short or
has an empty cell, when a row cites `DESIGN.md` or `DESIGN.cue` by line rather than naming the requirement, section or
definition (a line drifts on every edit of this document; a name cannot), when a cited requirement
or section is not one this document defines, when a row names a definition that `DESIGN.cue` does
not define or defines more than once, or when a row names a definition its `evidence` does not cite.
A name a row cites as `<pinned path>:<definition name>` is a different claim and belongs to a different
control: it says "the pinned module declares this construct", so `scripts/design-cite.sh` resolves it
at the pin (A.13), and it is not required to be a definition of `DESIGN.cue` — §10.2 moves a
definition into its owning module, and a control demanding both homes would forbid the target the
design is aiming at.

Both ledgers are written in **current** vocabulary, exactly as A.7 is: this document's terms (§2)
bind the design, and a ledger's job is to name what exists today. A capability therefore lands
`dulled` only with a quoted clause and a resolving citation, and its `action` either accepts the
trade or names the amendment it owes; a capability with no home still amends a mechanism here,
first (D-LAW-8). A capability this document **retires** is recorded once, with its rule and its
count, in A.9 — and its row cites it.

### A.9 What this document retires, and why

A capability the target drops on purpose is a **decision**, and a decision belongs in this document
where it can be read and checked — not in a review thread. This section is that record. Every row
below has `accept retirement` in its ledger `action` and cites `§A.9`. A row that cites no requirement
cites a decision of the design's keeper, with its date.

| Capability | Retired by | The count that makes it dead |
|---|---|---|
| `kind:agent-team` | D-KIND-1: the first-party kind set is closed, and a team is a workload the cluster kind already carries | 0 of 148 authored manifests |
| `kind:desktopentry` | D-IR-4: a `file:` entry has exactly one effect, so an entry that both writes and registers is two entries | 0 of 148 |
| `kind:displaymanager` | D-IR-4 with `service:`: a candy's service names one unit's exec and user; a manager-specific render is the manager's own file | 0 of 148 |
| `kind:session` | D-IR-4: the same one-effect rule; a session is files and a service, not a node | 0 of 148 |
| `kind:theme` | D-IR-4: a `file:` writes literal bytes, so a closed token vocabulary has no home | 0 of 148 |
| `verb:file-parity` | D-LAW-2: retired with zero authored uses, and no arm of `#FactVerbAlt`/`#ProtocolVerbAlt` remains | 0 of 148 |
| `verb:module-pins` | D-LAW-2: retired with zero authored uses, no verb arm remains | 0 of 148 |
| `verb:splice-region` | D-LAW-2: retired with zero authored uses, no verb arm remains | 0 of 148 |
| `kind:android` | keeper decision 2026-11-27 (Android removed completely, including its device support); no replacement | 0 of 121 authored manifests |
| `deploy:android` | keeper decision 2026-11-27 (Android removed completely, including its device support); no replacement | 0 of 121 |
| `verb:adb` | keeper decision 2026-11-27 (Android removed completely); no replacement — the `adb:` venue arm and every typed device operation leave with it | 0 of 121 |
| `verb:appium` | keeper decision 2026-11-27 (Android removed completely); no replacement — the `appium:` protocol verb and its checks leave with it | 0 of 121 |
| `kind:jetkvm` | keeper decision 2026-11-27 (JetKVM removed); no replacement | 0 of 121 |
| `verb:jetkvm` | keeper decision 2026-11-27 (JetKVM removed); no replacement — the generic `display` verb and the `kvm` venue stay | 0 of 121 |
| `step:apk-install` | keeper decision 2026-11-27 (Android removed completely); no replacement — the step leaves with the platform | 0 of 121 |

The count column is D-LAW-2's test, not a description: a capability retires when nothing authored
uses it. It is measured by grepping every authored `.yml`/`.yaml` outside `docs/` and
generated `.build/` trees for the capability's own key; a capability that gains a use is one this
document does not retire, and its ledger row must say so. Every row records `accept retirement` in its ledger `action`
and cites `§A.9` where a ledger row remains; a capability retired together with the module that
provided it has no ledger row left, and this section is its record.

A capability the target keeps but **narrows on purpose** is the same kind of decision, and this
section records those too:

| Narrowing | The rule that holds it | What it means for an author |
|---|---|---|
| a plugin's internal operation | D-VERB-6 — a plugin's internal operation is an `api` method reached by `Host.call`, never a verb | the operation still exists, for plugins; an author does not call it as a step verb |
| a state-changing operation | D-VERB-1 — a verb observes and never changes state; a state change is a field (§14.4), and the one step that changes state is a `run:` step | the same action is a field on a node or a `run:` step's command, not a typed verb operation |
| a per-init rendering vocabulary | D-KIND-2 with the renderer rule — one renderer per unit format serves every init | a new init format is a renderer, not a vocabulary an author writes |
| a list of matchers on one assertion | D-VERB-3 — a matcher is exactly one comparison, and `not`/`json` compose any matcher | several comparisons are several steps, or one composed matcher |
| printing a secret's value | D-SEC-1 — a secret never enters the store, artifacts, labels, IR, state or output | there is no `get`: a value reaches a consumer as a `secret:` need, never as text on a terminal |
| an alternative loader | D-CORE-1 — the loader and linker are core's own | there is one loader, named once; a plugin does not swap it |
| a swappable repository-fetching backend | D-SDK-1 — repository fetching is one shared `sdk` mechanism | one implementation, not a registry word an author can swap |
| a raw runtime setting on a node | D-HW-5 — no candy, box or deployment carries raw runtime settings (capability lists, security options, device paths) | the setting is a capability type with a plugin behind it, never a free field |
| a driver's own command surface | D-DRV-1 — a driver is a row, never a plugin, kind, field or command of its own | a driver declares what it serves (`form`, `access`, `capture`); the operations it needs are verbs and capability types, never fields on its row |
| a step that runs several verbs | D-VERB-1 — a check carries exactly one verb | several checks, one per verb; a shared `input` is a parameter and an `output` is a capture |
| a shared GitHub client that also writes issues and pull requests | D-SDK-1 lists the shared `sdk` mechanisms and a pull-request write is not among them, and D-SDK-2 bars domain logic from `sdk` | fetching stays shared; an issue or pull-request operation is a plugin's OWN namespaced word (D-PLUG-7), never an arm of the shared mechanism |
| an image re-tag or a seeded volume in the authored model | D-CLI-2's writer list names what may write, and D-STORE-3 makes one content-addressed store the only cache | a re-tag is the store's own operation and a seed is a volume's own `from:` or `pull` (D-VOL-7), so neither is an authored field; what a document does write is a kind:vm declaration, which D-CLI-2 already lists |
| a second on-disk cache | D-STORE-3 — one content-addressed store holds every cached item, and no other on-disk cache | `clear`, `refresh` and `bypass` act on the STORE, so a cache command that managed a second disk cache has nothing to manage |
| a udev rule manager | the `device` grant is a leasable capability type that declares what a node takes | the rules are the grant's, so no operation generates, installs or removes them separately |
| a parameter regeneration step | a `parameter:` field is a declaration, and D-CLI-2's writer list already names what may write | the value is declared where it is used, so nothing has to regenerate it afterwards |
| a document that selects its driver | D-DRV-2 — no authored document names a driver; the local document's `driver:` word chooses it, and the same box runs under every driver of its kind | a vm's `config:` holds what the BOUND driver understands (D-HW-5), but which driver is bound is the host keeper's one word, never a field |
| a host driver mode set by a document | D-HW-9 — the solver chooses the GPU and the lease names it, so the host's vfio/native mode is the host keeper's | readiness and the list of what is leasable are `charly doctor` and `status`; setting the host's driver mode is a host operation, never an authored field, and a dry run is `charly box inspect` |
| a second pipeline engine | D-FLOW-1 — `charly pipeline run <name>` is the only runner, and no subsystem row offers another | the engine is the PIPELINE KIND's own implementation, so no alternative engine can be provided and the engine's workflow surface does not enter the registry |
| a verb per command-line tool | a `builder` row does exactly one thing, and a command is a `run:` step with `run_as` | mise is PROVISIONED by a builder and INVOKED by a run step; there is no verb per tool, and the arbitrary subcommand a tool offers is the run step's command line |
| a manager's own settings named by the design | S10 — a manager package's `config` is `#Opaque`, the ONE open struct, because the owning manager plugin defines its fields | a helm release's `repo`, `release`, `namespace`, `wait` and `timeout` are the PLUGIN's keys inside `config`, so the design neither names nor type-checks them |
| an action that asks for a reboot | the build environment restarts by itself on a boot-content change, and D-IR-2 keeps every action reversible | a reboot is NOT a step: content that changes the boot makes the environment restart, so nothing has to ask, and an action that cannot declare its reverse is not one |
| a step that places a plugin's binary | section 20 — one content-addressed store, and every fetched or built thing is an entry core delivers | a plugin is a store entry, so no step puts its binary somewhere: the store does, and a deployment reads a view |
| a `group` kind | D-NEST-2 — a node written inside another is part of it, and a node beside it is an alongside root | a group is a TREE POSITION, not a kind: what it gathers are the nodes inside it, and there is no targetless node to name |
| a repository-wide default for box fields | D-DEF-2 — a document's `default:` is a partial of the fields a `pod` or `vm` writes, plus `image_registry`; a box's own fields are never defaulted | each box states its fields, or composes a shared base box or candy (`from:`, `require:`); the build and retention settings that rode in the same block are the machine's (D-STORE-15, D-STORE-16) |
| an umbrella maintenance verb in the authored model | D-FLOW-1 — every action is a named set of stages of a loaded project's pipeline | the umbrella's own maintenance verbs run where no project exists yet, so they are outside the authored model — the design describes documents, not the tool that materialises them |
| a project-declared host-resource token | D-HW-4 with D-HW-5 — a resource is one listed in the local document's `resource:`, and a raw vendor id is a raw runtime setting | the host's keeper lists its resources; a project names one of them by a closed name (`nvidia`, `amd`, `intel`) and never a vendor id |
| a second way back to a known state | D-CAPTURE-5 — it is the one way back to a known state; a kind or a driver has no second one | the capture is the only way back, and it is not a deployment's knob: no mode, consistency or force-stop setting per document |
| a body authored inside a node | a skill's and a hook's body is derived from the node's name (`.agents/skills/<name>/SKILL.md`) and never authored in the node | an inline body, a separate `skills:` tree and a split `references/` are all that derivation's alternatives, and it has none |
| a driver named by an authored document | D-DRV-2 — no authored document names a driver; the driver is the local document's | a deploy names its KIND, and which driver serves that kind is the machine's choice |
| a second path into a capture | D-VAL-11 — a deployment names a driver whose row declares process capture | what a driver can capture is its ROW's, so a path the row does not declare is not a path a document can ask for |
| a runtime mode or a raw filesystem setting on a deployment | §9.1 grants only the engine's rootful mode, preflighted against the driver row, and D-HW-5 bars raw settings | the mode is the driver's, not a four-word choice per document; a read-only root filesystem is a raw setting and has no field |
| an application's own interaction path | D-VENUE-1 — a venue access is one of `exec`, `copy`, `log`, `console`, `display`, `forward`, `power`, and no kind, driver or application has one of its own | a tunnel is `forward`, a terminal channel is `console`, and the operations a channel offers are the venue's, shared by everything that reaches it that way |
| a host's own settings in the authored model | D-VENUE-2 gives a venue only the accesses it serves, D-HW-5 bars a security option from every authored body, and D-STORE-2 holds each plugin's own section in the local document under its own schema | a host reached through an IP-KVM is declared as a venue (`#VenueKvm`: an address and a secret); its TLS trust and its console-installer recipes are the plugin's own records in the local document, and the install itself is the plugin's own namespaced word (D-PLUG-7), never a verb (D-VERB-1) |
| a KubeVirt guest's live migration, and a DataVolume of its own, as operations | D-VERB-1 — a verb observes and never changes state, and the one step that changes state is a `run:` step; D-SCH-5 — `migrate` names the schema reshape; D-ROLE-1 — the method table is the whole plugin contract, and every kind takes its methods from it | a KubeVirt guest is a `vm` written inside a `kubernetes` body: a migration and a DataVolume are READ with the `kube` verb's `resource` operation, the guest's disk is that `vm`'s `from:`, and neither is an operation of its own |
| a named routine's execution model — a `dir`, a `vars` map's `${VAR}` substitution, a `depends_on` closure, its staleness model, its `silent`/`interactive` flags and its platform filters | D-FLOW-1 — a routine is a pipeline of one stage: a stage's steps run in the host venue, ordered by `after:`, and a pipeline's parameters are its needs and uses (§8) | a routine is a pipeline: order with `after:`, pass values as `need:`/`use:`, and write each command as a `run:` step; nothing skips on staleness and no document filters itself by platform |
| a check verb that resolves what a check would assert and prints it without running | §22 — the checks group names the check verbs, and a check runs; a box's resolved configuration is read with `box inspect` (D-HW-2) | the checks a box declares are read from its resolved configuration; a check runs |
| a lane driven by an earlier step's list, batched with a pause, under configurable item and index variable names | D-FLOW-1 — a stage may run once per item of the list a parameter holds (`lane:`), with at most `concurrency:` lanes or deployments at once | a lane iterates a parameter's list, `concurrency:` is the pool, and the step reads its item as `LANE_ITEM`; there is no pause between batches, no index variable and no configurable name |
| a microVM's own host surface — the VMM release pin with its jailer posture, the containerd snapshotter with its devmapper device, the tap/CNI path with forwarding and the fireactions runner pool — and the extra drives and rate limiters a document named on the vehicle | D-DRV-1 — a driver is a row, never a plugin, kind, field or command of its own; D-HW-5 — no candy, box or deployment carries a capability list, a security option or a device path, and S10's `config:` reaches only a `pod` or `vm` body; D-STORE-2 — the local document's host fields hold what the host's keeper sets, each plugin's own section under its own schema | a `vm` names its own shape in `config:` and its sizes as needs; the machine that runs it is its keeper's, held in that driver plugin's section of the local document, installed through `charly local-install` (D-STORE-9) and reported by `charly doctor` (D-HW-3); a runner pool is a host service, so it is a candy's `service:` in a `local` deployment; and a drive for which the design defines no capability type is one its plugin adds (D-HW-5), never a device path in a document |
| a guest's boot medium when it is a claim the cluster already holds, and a `clone` of one | D-SRC-1 — a source has exactly one origin, and a `disk` or `iso` origin is pinned by `sha256`; §14's concept table — a source is an external starting point, one origin plus its `os`; D-DRV-2 with §14.2 — a box runs unchanged under every driver of its kind | a guest's disk is that `vm`'s `from:` — a source charly fetches and pins, or a capture; a claim is the cluster's own storage rather than an origin, so it is read with the `kube` verb's `resource` operation (§17.7) instead |
| a workload's raw `affinity` object | D-HW-5 — a `pod` or `vm` body has one open field, `config:`, and it holds only what the vehicle's own shape needs, so a scheduling payload is not its to carry; the workload's `#Placement` holds the raw payloads as S10's open struct | a workload names its own `placement` (D-DEP-1), and a finer scheduling payload is written with the cluster it constrains, in that cluster's `default: {placement: …}` (§14.5, §17.1) |

Each narrowing is a trade the document makes once and states once; a ledger row that records one says
`accept retirement` in its action and cites this section, so a reader can see the rule rather than a
lone `dulled`.

The same rule covers a **deliberate narrowing** that is not a retirement: an operation the design
routes elsewhere rather than drops. `D-VERB-6` is the largest — a plugin's internal operation is an
`api` method reached by `Host.call`, never a verb, so the vendor-internal operation tables (`containerd`,
`libvirt`, `kubevirt`, ...) are not verbs the target owes. A row that records one of
those says so in its `dulling` cell and its `action` names `D-VERB-6`; this section does not list them
again, because the requirement itself is the home.

### A.10 `design/dulling-disposition.md` — the ledger's readable face

The capability ledger (A.8) is 264 rows of tab-separated fact; a reader who wants to know **what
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

§25 names the schema patterns of every plugin CUE module as a gate. The control judges the half of
each requirement that the pinned CUE text decides: D-PAT-1's never-table (no `close(` call, no field
written `f?: _|_`, no open struct except the `#Opaque` definition, and every use of `#Opaque` marked
`// S10`); D-PAT-2's one-home half (a top-level definition name is declared in exactly one pinned
module, so no module restates a definition another already owns — D-SCH-1, D-SCH-2); and D-PAT-3's
form half (no union is written out alternative by alternative: a `|` disjunction outside an `or(...)`
derivation is a violation, except the two-value literal default S3 permits and the named scalar with one reserved word S2 permits). The control reads this
tree's own pin set from its index, so the schema it judges is the schema that ships, and it reads
each pinned module from that module's repository at the pinned commit — never from a checkout, which
can be stale, dirty or absent (a session worktree materializes no gitlink). A repository or a pinned
commit it cannot read is a failure that names the path and the remedy, never a smaller scan that
still reports success. Every `.cue` file of every pinned `plugin-*` module and of `spec` is in scope
except a `vendor/` tree, which mirrors another system's published schema (the egress vendoring
pipeline) rather than a shape charly owns; the run reports how many files that boundary left out,
so the boundary is visible instead of silent.

**What the gate decides, and what it does not.** D-PAT-2 demands more than one home: the one home
must be the plugin that OWNS the word, and core must compose the document schema from the registry
(§10.3). Neither is decidable from the pinned CUE text — the word-to-owner mapping is built by the
loader from each plugin's `describe`, which is Go, and the composed instance exists only at runtime.
D-PAT-3 demands that a derivation range over the registry's own definition and that a collection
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

**The census.** The tree carries violations of all three requirements today — rewriting them is the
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
because a line drifts on every edit of THIS document; a citation into a pinned submodule drifts on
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
  name is not a position, and it is why A.8 offers it beside the line form, and why this document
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
