# Six grievances
**Terms this page uses.** Core is the one binary, `charly`. A **plugin** is a folder that serves names an author writes; a **word** is such a name, such as `file`, and a
**release** is one plugin in one version, `<owner>/<name>@<version>`, that never changes. A **document** is the file an author writes: it names the releases it uses and its
**nodes**, each a named part that is one word with its **value** — something a word takes, with a **type** (itself a word) and a name. The **project** is the document in
the folder where charly is called, or the nearest folder around it, with the documents it uses. An **action** is one word with one **input** — a field by which a plugin
asks core for something only core knows, such as `begun`, `holds` or `other` — in one place, and a word's **plan** is the actions that make its node. Core reads documents,
asks words, compares, runs and records.

A word's **entry**, what the plugin that serves it writes for that word, has the **verbs** `plan`, `read` and `run` — what the node is made of, what is there, and changing
it — and which verbs a word has follows from what it has: an action has `read` and `run`, a command only `run`, and a type nothing but a schema — except the type of a secret, which also has `read` and `sealed: true` (it answers the secret itself and is never looked at in a check). Its **schema** (`key`, which thing it is;
`want`, how it shall be; `is`, what `read` answers), its **properties** (fields of the entry that are neither its schema, nor an input, nor a verb, by which core treats a
word in a certain way: a yes or no, or names of fields, types, values or a time) and its verbs state the rest. A **check** is a word with its value, looked at and required
to fit. A **place** is where programs run — the **machine**, a computer, a virtual machine or a container where charly itself runs, or the inside of a node — and a **way**
is how one gets into a place; the keys of a node and of a check, and `run`, the way every place has, are no word that is written, and are fixed for good. A **command** is a
word somebody types.

Every tool here exists because something in ordinary DevOps practice is worse than it needs to be. This page names six of them, states the status quo without strawmanning
it, and shows what OpenCharly does instead — with the mechanism, not the marketing.

The example is one project, a complete document on its own.

## 1. Every tool has a fixed vocabulary, and every target needs its own translator.
**The status quo.** A tool understands a fixed set of words built into it — Ansible's modules, a Containerfile's instructions, Kubernetes' resource types — so a concept it
lacks waits for a release, a fork or a wrapper. Each output adds its own translator: Containerfile to image, cloud-init to VM, unit file to service, manifest to cluster
object — N×M translations for N concerns and M targets.

**What OpenCharly does.** **Core knows no words.** Every word written in a document — `pod:`, `image:`, `file:`, `env:` — is served by a plugin; core fills defaults from
the word's schema, compares what `read` finds with what is wanted, and runs only what differs.

```yaml
project: shop
use: {pod: oc/pod@v1, image: oc/image@v1, file: oc/file@v1, env: oc/env@v1}  # a name per release
default: {pod: {run: [sleep, inf]}}       # fields for every node of a word that omits them
provide: {env: {MODE: test}}              # a value for all nodes
node:
  deb: {image: docker.io/library/debian:trixie-slim}
  web:
    pod: {image: deb}                     # the node's one word, with its value
    need: {env: {MODE: {}}}               # a value its word takes, by type and name
    file: [{path: /etc/greeting, text: "hello\n"}]  # content: one word's values
    check: [{file: {path: /etc/debian_version}, is: 'text: =~"^13"'}]  # a word that must fit
```

Content (`file:`) is a list of one word's values done inside a node; a check (`check:`) passes if all it is made of fits; `default` fills fields a node omits, `provide`
gives a value to all nodes, `need` asks by type and name. A word no release serves is an error, so what a project can say is the sum of its releases: another concept is
another plugin under `use:`, not a change to core. A word with `plan` resolves into the words it answers, until only actions are left, or, in a check, words that only look;
a plan is typed data, so what is shown, recorded and run is one plan.

**The honest limits.** A plugin is a dependency whose release you choose and update; a word is only as good as the plugin that serves it. An action says how a thing shall
be, never what shall be done.

## 2. Configuration is written per image, so two images share a piece of it only by copying it or inheriting everything.
**The status quo.** A Containerfile describes one image: two images needing the same three tools copy the steps or inherit a shared base image, a chain where an image has
one parent and gets everything in it. Multi-stage copies move output, not a package, its configuration and its service as one unit.

**What OpenCharly does.** The unit is a node's content, and **`include`** gives a node what others have — content, inner nodes (nodes written inside it), checks, needs and
values — and nothing else, so the included node's word stays behind. What is included stands once, before the node's own content: a package, its configuration and its
service are three words in one content list, written once and included by any node; a node whose word has an empty plan is content others include. Composition is a set, not
a chain. Values compose alike; and a document can `use` another document by a path below its folder, whose nodes join the using project with the values of whoever uses it.

**The honest limits.** Order matters: content is done in the order written, and two parts writing one file meet at run time. Two nodes wanting one thing differently
conflict; a shared thing is shared only when each wants the same and gives the same.

## 3. The same software has to be described again for every distribution.
**The status quo.** Installing one tool on two distributions is rarely one command with another package manager: names drift (`python-gobject` on Arch, `python3-gobject` on
Fedora), some packages exist in one ecosystem only, and init system, default user and filesystem layout differ. A team ends with two Containerfiles that diverge, shell
branches on `/etc/debian_version`, or Ansible or Chef.

**What OpenCharly does.** **What differs from system to system is a value.** A node's author, its word's plan or a document provides it, and a word that lists it takes it.
No word asks which system it is on or looks which of several programs is there: it starts the same programs everywhere. The nearest value counts: first what the node itself
provides, then what it refers to (a node that a `refer` field in its word's value names), then the same two for each node further out, one after the other, then the document of the node, the one that uses it, and the machine's.
The machine has a document whose values are for every project. A package word takes a nearest `manager` whose value names the word that installs packages here; `family`
picks a field an author wrote, and `called` holds the package name for each family. A `local` type is about the inside and goes no further in: a container gets its image's,
never the machine's.

**The honest limits.** A package on one distribution only remains a per-distribution problem, and a word shelling out to `systemctl` writes for one init; common cases are
values.

## 4. A container and a VM of the same system are described in different tools that drift apart.
**The status quo.** Most teams describe one environment in several tools: a container image in a Containerfile, a VM in a Packer template, cloud-init file or golden image,
a host in an Ansible playbook. Three languages, three definitions of done, different owners — so container and VM drift. "Just use containers" stops at a different kernel,
nested virtualization, a device that will not pass, or a systemd not worth fighting inside one.

**What OpenCharly does.** **A box is a node whose inside is closed off from the place where it stands**, such as a container or a virtual machine. The box's one word says
which box it is — `pod`, `vm`, each its own plugin — and the same content, checks and values stand beside it either way. A way's value is plain data, the arguments and
command that lead one place further out. An **engine** makes boxes here, such as `podman`, and the document names it in a value; another engine is another plugin with the
same fields, named by a value, one line under `provide`. `build` in a plan holds the actions that follow where the node stands, once what the build needs is there; the result is something **built** — an image, a disk, a running thing — whose `key` holds everything it is made of, so no word inside can tell which it is.

**The honest limits.** A VM has a kernel and a boot sequence a container does not; the description is portable, and charly keeps the difference in a word and a value.

## 5. Isolation is opt-in, and running anything nested means handing over root.
**The status quo.** **Containers run as root because it is easier.** Running them without root takes user-ID mapping, subordinate UID ranges and storage drivers that
differ, and images assume UID 0, so isolation is thinner than it looks. **Nesting does not really work.** A container building containers — CI is the usual case — gets
`--privileged` or the host's Docker socket, a root shell on the host; a VM inside a container or the reverse gets "don't".

**What OpenCharly does.** **Charly itself needs no root.** It needs one binary and one folder it can write to: no service, no other program, nothing in the places
it enters. On the machine a program runs as whoever called charly, in that person's environment and project folder. A program a plugin brings runs only in a box, never on
the machine itself. **Nesting is where you write it.** A node written inside another runs inside its place — core has no rule about boxes in boxes — so a box inside a box
is two ways inwards from the machine. A charly inside a box is the same binary with its own **state** there — what core recorded about the nodes it made — reaching only
what the box holds: **the boundary is what the box is given.** No sandbox can tell a good command line from a bad one, so using a plugin means trusting it where it is used;
core enforces that a box's own program — a program that runs in it because making things there is what the box is for — stays in the box, and that a node reaches nothing
from outside but what its author writes as a need, such as a device or a right.

**The honest limits.** Nesting needs the ways and the engine to carry it; some device classes cannot pass through, and a value naming a path or a device holds only where it
stands. A workload that needs more rights on the machine gets them only by a place of their own, whose way gives them — a device is a value the machine's document provides,
asked for under `need`; and the ordinary shape is simply a node inside another node.

## 6. The tests stay behind in the repository when the image ships.
**The status quo.** In most pipelines tests and the thing they test live apart: unit tests on a laptop, acceptance tests in a CI pipeline that builds its own copy, live
checks in a smoke script or against a staging host. So the image CI tested and the image you ship are often built separately, and an image pulled from a registry says
nothing of how to verify it: the proof did not travel with it.

**What OpenCharly does.** **The checks are part of the node, and the proof travels with what is built.** A check stands beside the node's word under `check:`. `is` holds
limits the value alone cannot say, for what the word's `read` answers; `not` passes when it does not fit; `within` looks again until it passes, for a time at most; `in`
looks from another node. A `live: true` check is for what only a running thing shows. The checks of a node pass before anything uses it (a node uses another when it refers to it,
names it, takes a value `from` it, looks `in` it, stands in it, or takes a value it provides) — before `build`, before the nodes inside it, before those that refer to it — and are looked at every run, unless the node is **closed** — nobody can get in, so its checks
are not looked at — or a build is found with the result and the same checks (apart from the `live: true` ones) already passed. A word that builds can put what came along —
its author's needs that neither the content nor the node's own word took, the values its author provides, and its `live` checks — into the result as `carry`, and the word
that fetches it answers `carry` again. A command asks for the checks of a node and gets the recorded answer of the last run that began, making nothing; to test without
touching it, a command runs a **copy** — the node under another name — with what is tested under `include` and `temporary`, and a temporary copy goes when the command ends.

**The honest limits.** A check is only as good as the word declaring it: a thin node ships thin proof. A check at build time and a `live: true` check on something running
see different things, so a real gate needs both; a copy proves the description, not the system in production.

## What this adds up to
Each grievance is survivable alone. Together they produce an environment written in one tool's fixed words, translated per target, copied between images, rewritten per
distribution, described twice for containers and VMs, and whose proof does not travel with it — an environment only one mind can rebuild.

The six answers compose into one property: **an environment that can be rebuilt from its description**. You can destroy it because you can rebuild it, and hand it over in
full because its worst failure costs a rebuild; and what one mind learned about building it is something anyone can run, not a habit in one head.

## Notes
This page stands on its own. These notes point to where charly says more: the vision,[^vision] the architecture,[^design] the skills[^skills] and the site.[^site]

[^vision]: The vision, <https://github.com/opencharly/opencharly/blob/main/VISION.md>.
[^design]: The architecture, its schema and its check, <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>.
[^skills]: The skill corpus, <https://github.com/opencharly/marketplace>.
[^site]: The site, <https://opencharly.ai>.
