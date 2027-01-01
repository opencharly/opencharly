# Six grievances

Every tool here exists because something in ordinary DevOps practice is worse than it needs to be.
This document names six of those things, states the status quo without strawmanning it, and shows
what OpenCharly does instead — with the mechanism, not the marketing.

The vision says where the project is going.[^vision] This page says which problems it starts from.

The first grievance comes first because every later answer is written in its terms: what a **word**
is, who serves it, and the **plan** that every document becomes. From the second grievance on, the
examples build **one project**, step by step: your own `charly.yml`, which grows by a few lines in
each section. A line marked `# new in §N` is the part that section adds and explains; everything else
was explained before.

The examples are written in the form that charly's design sets.[^design] The released charly does
not read this form. Each example is a complete document, and releases are written
`@v1` for short.

---

## 1. Every tool has a fixed vocabulary, and every target needs its own translator.

### The status quo

A configuration tool understands a fixed set of words, compiled into it. Ansible has its modules,
a Containerfile its instructions, Kubernetes its resource kinds. A concept the tool does not have
waits for a release that adds it, for a fork, or for a wrapper script that hides it from the tool.

And each output has its own translator. A Containerfile is translated into an image, a cloud-init
file into a configured VM, a unit file into a running service, a manifest into a cluster object.
Describe one concern for three targets and you write it three times, in three vocabularies, and
the three copies drift. With N concerns and M targets you maintain N×M translations.

None of this is careless design. It is what you get when the tool owns the words and every target
owns its own translation.

### What OpenCharly does

**The core knows no words.** What you write in a `charly.yml` to name a thing (`pod:`, `vm:`, `file:`)
is a **word**, and every word is served by a **plugin**: a folder with a file `plugin.cue`, which says
what may be written there, how to see what is there, and how to change it, and which may bring nodes
and files. The core, charly itself, reads your
document, asks the words, compares what is there with what you want, runs only what differs, and
records what it made. It has a few keys of its own, such as `use:`, `include:` and `check:`, which this
page explains where it first needs them. Everything else is a plugin's.

Your document names the plugins it uses under `use:`, each as a **release** whose content never
changes. A word that none of them serves is an error at the line it is written on. So what a project
can say is exactly the sum of its plugins: a new concept is a new plugin, not a change to the core.

A document describes **nodes**. A node has a name and exactly one word with its value. Beside it can
stand **content**: words with a list, each entry one thing that shall be inside the node. This document
describes some tools and nothing else. Save it as `tools/charly.yml`:

```yaml
project: tools
use:
  part: oc/part@v1
  package: oc/package@v1
node:
  search-tools:
    description: Two command-line search tools.
    part: {}
    package:
      - {name: ripgrep}
      - {name: jq}
```

`search-tools` is the node. Its word, `part`, makes nothing by itself: it is there to hold content that
other nodes use. Its content is two packages.

**Everything becomes one plan.** A word such as `package` is answered by the words it is made of, and
those by theirs, until only **actions** are left. An action is one thing and how it shall be: this
package installed, this file with this text, this container running. On a Debian system, `search-tools`
becomes two of them:

```text
apt  ripgrep
apt  jq
```

An action can look whether its thing is already as wanted, make or change it, and take it away again.
The plan is what charly shows you, what it runs and what it records, and the three are always the same.

The same content goes into every kind of place. The word of a node makes the place, a container for
example, and its content is done inside, whatever place that is. So N concerns and M targets cost
N + M, not N × M: a new target is one more word, and a new concern is one more piece of content.

### The honest limits

A plugin is a dependency whose version you can choose, pin and update, like any other. A word is only
as good as the plugin that serves it, and using a plugin means trusting it where you use it. And an
action says how a thing shall be, never what shall be done. That rules out some imperative tricks on
purpose: a script that sets up five things has to become five actions, so that the plan shows them.

---

## 2. Configuration is written per image, so two images share a piece of it only by copying it or inheriting everything.

### The status quo

A Containerfile describes exactly one image. When two images need the same three tools, you either
copy those install steps into both files, or you build a shared base image and make both inherit
from it.

Each way out costs something. A shared base image is a chain, not a set: an image has one parent and
gets everything in it, whether it needs it or not. A multi-stage `COPY --from` moves build output
well, but not "a package, its configuration and its service" as one unit. A shell script that both
images run hides what it installs from the build cache, from the linter and from anyone asking what
is in the image. And templating with Jinja, Helm or `envsubst` means you now maintain a program that
writes your configuration, whose mistakes show up when it renders rather than when you build.

None of these is wrong. They are what you do when the unit of configuration is the image rather than
the concern.

### What OpenCharly does

The unit is a piece of content, and **`include:`** gives a node what other nodes have: their packages,
files and services, the nodes inside them, their checks, and the values they need and provide. Their word
stays behind.

This is where your own project starts. Its `charly.yml` stands beside the folder `tools` from §1:

```yaml
project: my-project # new in §2
use: # new in §2
  tools: ./tools/charly.yml # new in §2
  image: oc/image@v1 # new in §2
  pod: oc/pod@v1 # new in §2
  package: oc/package@v1 # new in §2
  apt: oc/apt@v1 # new in §2
node: # new in §2
  debian: # new in §2
    image: docker.io/library/debian:trixie-slim # new in §2
    provide: {manager: {apt: {word: apt, family: debian}}} # new in §2
  my-pod: # new in §2
    description: A Debian container with the search tools. # new in §2
    pod: {image: debian} # new in §2
    include: [tools.search-tools] # new in §2
```

**`use:`** names what the project builds on, under names you choose: a release of a plugin, or another
document by its path. A dotted name walks into it: `tools.search-tools` is the node from §1.

`debian` is a node that stands for an image, and the line `provide:` says which package manager that
image has; §3 explains it. `package` stands under `use:` because `manager` belongs to that plugin.
`my-pod` is a container made from that image. What it includes is done
inside it, once, before its own content, in the order of the list.

Any node may include any set of pieces, in any combination, without one piece knowing the other
exists. Composition is a set, not a chain. To share a piece beyond your project, publish it as a
release: a plugin can bring nodes as well as words, and others name them in the same way.

#### When to write content and when to include it

Write the package or the file directly in the node when nobody else needs it. Move it into a node of
its own as soon as a second node wants the same, or when a concern is more than one thing, such as a
package with its configuration and its user, so that it is written once and shared. When in doubt,
start in the node. Moving it later changes no line of the content itself.

### The honest limits

Order still matters, and two pieces can disagree. If both want the same file with different text, charly
finds that before it changes anything and names both. Two packages that do not get along are found only
when the second one is installed. This buys you composability, not commutativity.

---

## 3. The same software has to be described again for every distribution.

### The status quo

Installing the same tool on two Linux distributions is rarely the same command with a different
package manager. `pacman -S ripgrep` and `dnf install ripgrep` happen to agree, but package names
often drift (`python-gobject` on Arch is `python3-gobject` on Fedora), some packages exist in only
one ecosystem, and the init system, the default user and the filesystem layout differ underneath.

A team that supports two distributions usually ends up with one of three things: two Containerfiles
that slowly diverge, shell scripts full of `if [ -f /etc/debian_version ]` branches, or a
configuration-management layer such as Ansible or Chef. The last is the honest solution — but it is
a large dependency to take on when the real problem is "the package has a different name over
there".

### What OpenCharly does

**What differs from system to system is a value.** A concern is described once, and only what differs
is written per distribution. No plugin asks which system it is on. Whoever describes a system says so
once, with **`provide:`**, and every word inside that system that asks for it gets it.

That is the line under `debian` in §2. Its `manager` says two things: which word installs packages
there, `apt`, and to which **family** the system belongs, `debian`. The word `package` takes the nearest
such value. So the same piece of content becomes `apt` on Debian and `dnf` on Fedora, and the piece does
not say which.

When a package's name differs, the piece says so with one name for each family. Add this node to
`tools/charly.yml`:

```yaml
project: tools
use:
  part: oc/part@v1
  package: oc/package@v1
node:
  search-tools:
    description: Two command-line search tools.
    part: {}
    package:
      - {name: ripgrep}
      - {name: jq}
  python-gobject: # new in §3
    description: The GObject bindings for the system Python. # new in §3
    part: {} # new in §3
    package: # new in §3
      - called: # new in §3
          arch: python-gobject # new in §3
          fedora: python3-gobject # new in §3
          debian: python3-gi # new in §3
```

On a system of a family that has no name there, the word refuses and says so. It does not guess.

Your project now runs the same content on two distributions, and never thinks about the name again:

```yaml
project: my-project
use:
  tools: ./tools/charly.yml
  image: oc/image@v1
  pod: oc/pod@v1
  package: oc/package@v1
  apt: oc/apt@v1
  dnf: oc/dnf@v1 # new in §3
node:
  debian:
    image: docker.io/library/debian:trixie-slim
    provide: {manager: {apt: {word: apt, family: debian}}}
  fedora: # new in §3
    image: registry.fedoraproject.org/fedora:43 # new in §3
    provide: {manager: {dnf: {word: dnf, family: fedora}}} # new in §3
  my-pod:
    description: A Debian container with the search tools.
    pod: {image: debian}
    include: [tools.search-tools, tools.python-gobject] # new in §3
  my-fedora-pod: # new in §3
    description: The same content on Fedora. # new in §3
    pod: {image: fedora} # new in §3
    include: [tools.search-tools, tools.python-gobject] # new in §3
```

**Other differences follow the same rule.** Which init system runs the services, which processor is
there, where packages come from: each is a value that the description of the system provides, and the
word that needs it takes it.

### The honest limits

A package that exists on one distribution only is still a per-distribution problem, and a service whose
program calls `systemctl` itself is still written for one init. The claim is that the *common* cases are
absorbed, so what remains is small and explicit rather than diffuse.

---

## 4. A container and a VM of the same system are described in different tools that drift apart.

### The status quo

Most teams describe the same environment several times over, in different tools. A container image
is a Containerfile. A virtual machine is a Packer template, a cloud-init file, a Kickstart file, or a
golden image someone built by hand two years ago. A configured host is an Ansible playbook. That is
three languages, three ways of running them and three definitions of "done", usually owned by
different people — so the container and the VM drift apart, quietly, until something behaves
differently in one of them.

"Just use containers for everything" stops working the moment you need a different kernel, nested
virtualization, a device that will not pass through to a container, or a full systemd that is not
worth fighting inside one.

### What OpenCharly does

You describe what shall be inside once. The word of the node says what kind of place it is: `pod` for a
container, `vm` for a virtual machine. The content, the values and the checks beside it stay the same:

```yaml
project: my-project
use:
  tools: ./tools/charly.yml
  image: oc/image@v1
  pod: oc/pod@v1
  package: oc/package@v1
  apt: oc/apt@v1
  dnf: oc/dnf@v1
  disk: oc/disk@v1 # new in §4
  vm: oc/vm@v1 # new in §4
node:
  debian:
    image: docker.io/library/debian:trixie-slim
    provide: {manager: {apt: {word: apt, family: debian}}}
  fedora:
    image: registry.fedoraproject.org/fedora:43
    provide: {manager: {dnf: {word: dnf, family: fedora}}}
  debian-disk: # new in §4
    disk: https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2 # new in §4
    provide: {manager: {apt: {word: apt, family: debian}}} # new in §4
  my-pod:
    description: A Debian container with the search tools.
    pod: {image: debian}
    include: [tools.search-tools, tools.python-gobject]
  my-fedora-pod:
    description: The same content on Fedora.
    pod: {image: fedora}
    include: [tools.search-tools, tools.python-gobject]
  my-vm: # new in §4
    description: The same content in a virtual machine. # new in §4
    vm: {disk: debian-disk} # new in §4
    include: [tools.search-tools, tools.python-gobject] # new in §4
```

Other kinds of place work in the same way. Another computer that you reach by `ssh` is a node. So is the
machine you sit at, and there the content is done on the machine itself. A word can also **build**: it
does the content once, keeps the result as an image or a disk, and throws the place away. Nothing in the
content can tell which of these it is in.

Which engine runs the container is not in this document. It is a value too. The keeper of the machine
writes it once in the machine's own document (podman, for example, or another engine), and the same
project then runs there unchanged. The container is not the "real" form of your system and the virtual
machine is not a copy of it. Both are made from the same lines.

### The honest limits

A node that stands for your own machine changes real packages and services there, so try such a thing in
a virtual machine first. A VM has a kernel and a boot sequence a container does not. What is portable is
the *description*; the targets stay genuinely different, and charly's job is to make the difference
explicit and handled rather than duplicated across three toolchains.

---

## 5. Isolation is opt-in, and running anything nested means handing over root.

### The status quo

**Containers run as root because it is easier.** Running containers without root privileges is
possible, but it has real friction: user-ID mapping, subordinate UID ranges, storage drivers that
behave differently, and images that quietly assume they run as UID 0. So a lot of tooling still runs
its containers as root, and the isolation you think you have is thinner than it looks.

**Nesting does not really work.** When a container needs to build or run other containers — a CI
runner is the usual example — the common answers are `--privileged` or bind-mounting the host's
Docker socket into it. Both amount to handing the container a root shell on the host. Ask for a VM
inside a container, or a container inside a VM, and the usual answer is "don't".

So when you want an environment that you can hand over in full, and destroy and rebuild at any time,
the boundary is either too weak to trust or too rigid to nest.

### What OpenCharly does

**Root is never implicit.** charly itself needs one program file and one folder it can write to, and no
root. What it starts on your machine runs as you. More rights than that are something the author of a
node writes down, so they stand in the document where everybody can read them.

**Nesting is where you write it.** A node written *inside* another one runs inside it, and that position
is the whole declaration. Your project gets a container for an agent, a virtual machine inside that
container, and a container inside that virtual machine:

```yaml
project: my-project
use:
  tools: ./tools/charly.yml
  image: oc/image@v1
  pod: oc/pod@v1
  package: oc/package@v1
  apt: oc/apt@v1
  dnf: oc/dnf@v1
  disk: oc/disk@v1
  vm: oc/vm@v1
  device: oc/device@v1 # new in §5
node:
  debian:
    image: docker.io/library/debian:trixie-slim
    provide: {manager: {apt: {word: apt, family: debian}}}
  fedora:
    image: registry.fedoraproject.org/fedora:43
    provide: {manager: {dnf: {word: dnf, family: fedora}}}
  debian-disk:
    disk: https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2
    provide: {manager: {apt: {word: apt, family: debian}}}
  my-pod:
    description: A Debian container with the search tools.
    pod: {image: debian}
    include: [tools.search-tools, tools.python-gobject]
  my-fedora-pod:
    description: The same content on Fedora.
    pod: {image: fedora}
    include: [tools.search-tools, tools.python-gobject]
  my-vm:
    description: The same content in a virtual machine.
    vm: {disk: debian-disk}
    include: [tools.search-tools, tools.python-gobject]
  agent-sandbox: # new in §5
    description: A container an agent is handed, with a virtual machine inside it. # new in §5
    pod: {image: debian} # new in §5
    need: {device: {kvm: {}}} # new in §5
    provide: {device: {kvm: {}}} # new in §5
    include: [tools.search-tools] # new in §5
    package: # new in §5
      - {name: qemu-system-x86} # new in §5
    disposable: true # new in §5
    node: # new in §5
      guest: # new in §5
        vm: {disk: debian-disk} # new in §5
        package: # new in §5
          - {name: podman} # new in §5
        node: # new in §5
          worker: # new in §5
            pod: {image: debian} # new in §5
```

**`need:`** is how a node asks for something from outside. Here the author asks for the device `kvm`,
which a virtual machine needs, and nothing else. A right is asked for in the same way. If the machine does
not offer what a node needs, charly says so before it starts anything. `provide:` hands the device on to what runs inside. Everything that is not asked for
stays outside: the container gets no socket of an engine on your machine, and no folder of yours.

The core has no rule about containers in containers. It knows how to get into a place, and a place inside
a place is two steps instead of one. So this works to any depth that the kernel allows.

**The security model rests on this:** *secure the environment, not the toolset*. If the boundary is
enforced by the kernel, rootless and able to nest, you can hand any mind the entire toolset inside the
environment, instead of listing the commands it may run. Command allowlists fail because the interesting
attacks are compositions of ordinary commands. A boundary holds whichever commands are combined.

`disposable: true` belongs to the same idea. It says that this node may be taken away and made again
without asking anybody, because everything in it can be rebuilt from these lines.

### The honest limits

Rootless nesting needs kernel support — user namespaces, and KVM for VMs — and is not free: there are
performance costs, and some device classes cannot pass through. An engine inside a container may need
more from outside than one device, and its author has to write each of these needs down. Some workloads
genuinely need root, and they get it only where somebody wrote it. And no boundary judges a plugin for
you: its commands run where you use it.

---

## 6. The tests stay behind in the repository when the image ships.

### The status quo

In most pipelines the tests and the thing they test live in different places. Unit tests run on a
developer's laptop. Acceptance tests run in a CI pipeline that builds its own copy of the artifact.
Live checks — a smoke script, a staging host, an uptime probe — live somewhere else again, and each
has its own idea of what "pass" means.

Two problems follow. First, the image CI tested and the image you ship are often built separately,
so "it passed CI" is a claim about a build you are not actually running. Second, the checks live in
a file in the repository, not in the image: when you pull an image from a registry, nothing in it
tells you how to verify it, and you cannot re-verify it, because the proof did not travel with it.

### What OpenCharly does

The checks stand beside what they check, under **`check:`**, and they go wherever it goes. Your
project's last addition is a small web server:

```yaml
project: my-project
use:
  tools: ./tools/charly.yml
  image: oc/image@v1
  pod: oc/pod@v1
  apt: oc/apt@v1
  dnf: oc/dnf@v1
  disk: oc/disk@v1
  vm: oc/vm@v1
  package: oc/package@v1
  device: oc/device@v1
  file: oc/file@v1 # new in §6
  http: oc/http@v1 # new in §6
node:
  debian:
    image: docker.io/library/debian:trixie-slim
    provide: {manager: {apt: {word: apt, family: debian}}}
  fedora:
    image: registry.fedoraproject.org/fedora:43
    provide: {manager: {dnf: {word: dnf, family: fedora}}}
  debian-disk:
    disk: https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2
    provide: {manager: {apt: {word: apt, family: debian}}}
  my-pod:
    description: A Debian container with the search tools.
    pod: {image: debian}
    include: [tools.search-tools, tools.python-gobject]
  my-fedora-pod:
    description: The same content on Fedora.
    pod: {image: fedora}
    include: [tools.search-tools, tools.python-gobject]
  my-vm:
    description: The same content in a virtual machine.
    vm: {disk: debian-disk}
    include: [tools.search-tools, tools.python-gobject]
  agent-sandbox:
    description: A container an agent is handed, with a virtual machine inside it.
    pod: {image: debian}
    need: {device: {kvm: {}}}
    provide: {device: {kvm: {}}}
    include: [tools.search-tools]
    package:
      - {name: qemu-system-x86}
    disposable: true
    node:
      guest:
        vm: {disk: debian-disk}
        package:
          - {name: podman}
        node:
          worker:
            pod: {image: debian}
  python: # new in §6
    image: docker.io/library/python:3.13-slim # new in §6
  hello: # new in §6
    description: A web server with one page. # new in §6
    pod: # new in §6
      image: python # new in §6
      run: [python3, -m, http.server, "8080", --directory, /srv/hello] # new in §6
    file: # new in §6
      - {path: /srv/hello/index.html, text: "hello\n"} # new in §6
    check: # new in §6
      - description: The server answers with the page. # new in §6
        http: {port: 8080} # new in §6
        is: 'status: 200, body: =~"hello"' # new in §6
        within: 30s # new in §6
```

**What was made needs no check of its own.** After charly has written the page, it reads it again, and the
run fails if the file is not as you wrote it. That holds for every action: whether it worked is decided by
looking at the thing, never by what the command that made it said.

**A check is for everything else**: something you did not write but rely on, such as that the server
answers. It uses the same words as the rest of the document. `http` looks, `is:` says what the answer has
to be, and `within:` gives it 30 seconds to get there. The checks of a node have to pass before anything
else may use the node.

The same checks answer three different questions. Commands are words too, so their names come from
plugins; these are examples:

```bash
charly up hello      # make it, or change what differs, and run its checks
charly check hello   # look again at the one that is running; nothing is made or changed
charly test hello    # make a fresh copy under another name, check that, and take it away again
```

The copy has new, empty data, and the node it was made from is not touched. So the full proof from nothing
can run at any time, also beside the one you use.

**The proof travels with what is built.** When a word builds an image, the checks that can only be seen on
something running go along with it, and so does what the image needs. Whoever makes a container from that
image gets them with it, and they run there, without your repository.

Unit tests keep their place, but the acceptance is the node's own checks; CI is where they run.

### The honest limits

A check is only as good as whoever wrote it: describe a thing without checks, and all that is proven is
that it was made as written. So before you rely on an image that somebody else built, read what its checks
cover: whoever published it can show you its document, and a run of a container from it names each check
that came along. It may carry few, or none. What can be seen while an image is built and what can be seen on something
running are different things, so a real gate needs both. A copy proves the description, and not the system
in production: that one is looked at with a check on the running node, which is a smaller, different claim.

---

## What this adds up to

Each grievance is survivable alone. Together they produce an environment written in one tool's fixed
words, translated separately for every target, copied between images, rewritten per distribution,
described twice for containers and VMs, running as root because nesting was too hard, and whose
proof does not travel with it — an environment nobody can reproduce, that only one mind can rebuild,
and that nobody dares hand over.

The six answers compose into one property: **an environment that can be rebuilt from its description**. You can
destroy it because you can rebuild it; you can rebuild it because the description is complete and
written in words that plugins serve, and becomes one plan; you can hand it over because it needs no root and
nests; and you can trust it because each piece it is composed of carries its own proof.

Two things follow from it. Nothing has to be withheld to keep such an environment safe: its worst
failure costs a rebuild, so it can be handed over in full, to any mind. And because the description carries
its own proof, what one mind learned about building it is something anyone can run, not a habit in
one head.

Where that leads is the vision's to say;[^vision] how it works is the architecture's,[^design]
the skills'[^skills] and the site's, [opencharly.ai](https://opencharly.ai).

## Notes

This page stands on its own. These notes point to where charly says more.

[^vision]: The vision, <https://github.com/opencharly/opencharly/blob/main/VISION.md>.
[^design]: The architecture, its schema and its check,
    <https://github.com/opencharly/opencharly/blob/main/DESIGN.md>.
[^skills]: The skill corpus, <https://github.com/opencharly/marketplace>.
