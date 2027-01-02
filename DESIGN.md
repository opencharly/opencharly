# DESIGN.md: what charly is

**This document and `DESIGN.cue` define charly, and everything else follows them:** every spec and plugin, all code, every check, test and example,
every document, rule of work and skill. Whatever says or does something else is wrong, and it is changed, never the design to fit it. That something
exists, works, passes a check or has always been so is no reason against a rule. When the design changes, everything that it touches follows.

Each rule has an ID, applies to every spec and plugin whoever wrote it, and has no exceptions other than those stated here. `DESIGN.cue` is the
**contract**: it defines every shape, and its comments are as binding as the rules. If the two contradict each other, nothing is built on that point
until it is corrected.

Words that specs and plugins define appear here only as examples, in *italics* or in code. The core knows none of them.

## 1. The laws

**D-CHARLY-1 Everything is a plugin.** The core provides no word. Everything that somebody writes or types is made in two layers, and each has its own
repositories:
- A **spec** (`spec-<name>`) says what something is. It defines words: their shape, their documentation and their tests. Every word that somebody can
  write or type is defined in a spec, without exception, and in one spec only. It is written in CUE 0.18.1 and nothing else, so CUE's own tools can
  check, print and publish it. It does nothing.
- A **plugin** (`plugin-<name>`) says how something is done. It does the work for words of any number of specs. What it has besides is only for
  itself, and nobody else can use it.

**Plugins communicate only through specs.** Every plugin can use everything that any other plugin does, by using the spec that the other one
implements. It never names, imports or expects a particular plugin. So every plugin can be replaced by another one without changing anything else.

The two layers are independent, and the same name may exist in both: *`spec-file` defines what a file is, and `plugin-file` is one way to write one.*
The core's own names are only those in `DESIGN.cue`, the file names `charly.yml`, `plugin.cue` and `spec.cue`, its options (D-CMD-12), the variables
of D-STATE-6, and `ghcr.io`, where a release comes from if nothing else is said. **Beyond these it knows no word, no spec, no plugin, no system and no
program by name.** Whatever it has to know about one is a field that any other can have as well.

**D-CHARLY-2 Every change is planned.** Whatever charly changes is first written down as a plan, which is plain data. What is shown, what is done and what is recorded is the same plan. What a command does by itself, *such as a click*, is shown before and not recorded. What a person does by hand in a thing is theirs.

**D-CHARLY-3 A word is known by its properties.** What the core does with a word follows only from its fields. Two words that must be treated
differently differ in a field of the contract.
- **Whatever one word can do, every word can do:** use every other word, take and offer values, hold other words, be a place, be checked, and ask for
  consent.
- **Every word can be written wherever words can be written:** in a thing, a check, a task and a command, and in the plan of a plugin. It works in
  every kind of place, also in one that its author never heard of.
- **What several words need is solved once, for all:** in the contract, or in the spec of the value they share. So a spec exists only for what no
  other spec defines.

**D-CHARLY-4 CUE first.** Whatever CUE can express is written in CUE, once: every shape, default, limit, conversion and comparison. Other code does
only what CUE cannot do: start programs, access files, networks and terminals, lock, and measure time.

**D-CHARLY-5 The core changes only for everybody.** A new field or mechanism must be explainable without naming a word, and two plugins with different
purposes must need it. What only one kind of thing needs belongs in its spec, and how it is done belongs in the plugin.

**D-CHARLY-6 Code explains itself.** Every file of the core, and every program that a plugin brings, states at its top what it does that CUE cannot.

**D-CHARLY-7 A field describes the thing, not the work.** It says what somebody wants, never which option of which program achieves it.

**D-CHARLY-9 Nobody depends on a name that somebody else chose.** A plugin never compares the name of a thing, a system, a plugin or a word with a
name of its own. What differs is a value.

## 2. Terms

| Term | Meaning |
|---|---|
| **core** | the program `charly` |
| **word** | a name that a spec defines, *such as `file`* |
| **provider** | the plugin that does the work for a word in a particular place |
| **release** | a published version of a repository, or a folder used in its place |
| **document** | a file `charly.yml` |
| **project** | the document in the current folder, or in the nearest folder above it |
| **thing** | a named part of a document, *such as `web`* |
| **layer** | a thing without a word that creates it. Other things use it |
| **group** | things that stand side by side under one name |
| **item** | one piece of work in a plan |
| **record** | what charly wrote down about a thing it created |
| **way** | how a program gets inside a thing |

## 3. Documents

```yaml
use:                                     # what comes from other repositories
  debian: opencharly/distro-debian       # a name of your own, and where it comes from
on: web                                  # what charly check tests
greeting:                                # a layer: it says what it needs, and not where it runs
  package: python3                       # a program to install
  default:                               # gives way to everything else
    env:                                 # environment variables
      NAME: world                        # used if nobody sets a value
  service:                               # programs that keep running
    greeter:                             # a name of your choice
      run: python3  -m http.server 8000  # the command line
  check:                                 # what must be true
    python is installed:                 # a sentence
      command: python3 --version         # and what proves it
web:                                     # a thing. The name is yours
  pod:                                   # what it is: a container
    from: debian                         # the system it starts from, from above
  use: greeting                          # the layer it is made of, from this document
  env:                                   # environment variables
    NAME: charly                         # overrides the default of the layer
  provide:                               # what others can use
    endpoint:                            # something that can be reached
      page:                              # a name of your choice
        port: 8000                       # the port inside
  publish: page                          # reachable from this computer
```

**D-DOCUMENT-17 One form for everything:** the word, which one, and how. Documents, commands, plans, values and records all use it. Three short forms
are the same thing written shorter: nothing behind a name means its defaults (*`cluster:`*), a list of names means each with its defaults, and a
single name behind a word needs no list (*`package: jq`*). If what says which one has several fields, they stand beside the others, and a single text
is the first of them: *`command: jq --version` means `command: {run: jq --version}`*. Where the same word is needed twice, the words stand in a list,
and are done in its order.

**D-DOCUMENT-22 Indentation says what stands inside what.** At most one word creates a thing (`create` in its spec), *such as `pod` or `vm`*. Next to
it stand the words that are put into the thing, and the things inside it, to any depth.
- **Things at the same level stand side by side.** They are created at the same time, unless one uses the other.
- **A thing without a word that creates it** is a **group** if there are things in it, and otherwise a **layer**. The name of a group means everything
  in it.
- The work in a thing is done in the order in which it is written, after that of everything the thing uses. Whatever must be done before that stands
  in a layer of its own.

**D-DOCUMENT-21 Everything unknown is an error:** a word that nobody defines, a field that a word does not have, and a name that leads nowhere. A word
that is almost right is reported as a typing mistake, never taken for the name of a thing. What is written for another system does not count here.
Each field that names something says what it names (`@refer` in its shape), so every such name is followed before anything starts.

**D-DOCUMENT-26 `use` at the top of a document names everything that comes from elsewhere:** a name of its author's choice, and where it comes from.
Everywhere else in the document only that name is written. It counts only in this document.

| Source | Meaning |
|---|---|
| `opencharly/layer-store:v2027.1.2` | this version, from `ghcr.io` unless another registry stands in front. A digest may stand behind it |
| `opencharly/layer-store` | the version that the nearest document names: one that uses this one, the one of this computer, or the one that ships with charly. If none does, the newest |
| `@github.com/acme/layer-shop:main` | a tag, branch or commit in git. A branch means its latest commit, which is recorded. Without a network it is the recorded one, and charly says so |
| `~/src/layer-shop` | a folder. It also begins with `/`, `./` or `../`. It is used in place of the release it contains in the whole project |

- `provide` at the top of a document says what others get: one thing in it, by its name, or values. The values of this computer's document are for
  every project on it.
- In the project of a release, that release means the folder of the project.
- `use`, `provide` and `by` are the only words that the core itself reads, because without them no plugin could be found. Their shape is `#Document`.

**D-DOCUMENT-19 Several sources are tried in order.** This applies to releases, images, disks and files alike. Only a source that is missing or
unreachable is skipped. Content that differs from what was expected is an error.

**D-DOCUMENT-27 `${type.name}` stands for a value in every text,** of every word: *`curl ${endpoint.page}/health`*. It works for each type that has a
text form (`text` in its spec), so a secret has none. The name of a word with `substitute` needs no type: *`${VERSION}`, defined with `var`*. It
applies to the thing in which the value is valid and everything inside it. A name with a dot that does not exist is an error, and anything else, *such
as `${HOME}`*, is left for the program. What exists only while a thing runs, *such as an address*, can be used in what the thing is given when it
starts, *such as `env`*, and not in an image that is built before.

**D-DOCUMENT-23 A name means the nearest thing:** next to it, then further out, then under `use` at the top. `outer.inner` is a thing inside a thing.
A name that is also a word is an error where both could be meant.

**D-DOCUMENT-24 The nearest setting wins, field by field:** what is typed; the thing; what it is an instance of; what it uses; what it is built on;
the `default` of all these, in the same order; the document; this computer; and finally the defaults of the spec. Names add up, because each is a
field of its own: *`package: jq` in a layer and `package: curl` in the thing install both*. A list inside a field is replaced as a whole. Two equally
near settings that differ are an error. Whether something is missing is judged on the result, so an instance says only what differs, and takes
something away with `present: false`.

**D-DOCUMENT-9 A project is identified by its folder name.** Two folders with the same name cannot be used at the same time.

**D-DOCUMENT-10 An error names the file, the line, the word and the field,** in the terms of the person who wrote it, and suggests what was probably
meant. YAML is only a notation for plain data, so anchors, type tags and two documents in one file are errors. A document with an error changes
nothing. Things that already exist can still be inspected and removed.

**D-DOCUMENT-25 Names are singular.** Things are written in `kebab-case`, words and fields in `snake_case`, and verbs in their base form. *The
repository of `run_as` is `plugin-run-as`, and typed, both are right.* A name explains itself without knowing its history.

**D-DOCUMENT-12 A path of the project stays inside the project.**

**D-DOCUMENT-14 Nothing starts or disappears by itself.** charly acts when somebody calls it. What no document names any more stays until somebody
removes it, and charly says so. What shall happen later or repeatedly is written in the document (*`schedule`*).

## 4. Specs and plugins

**D-WORD-18 A spec defines, a plugin implements.** A spec defines a word with `key` (which one), `want` (what people write) and `give` (what an
implementation returns). A release is found by the words in its `spec.cue` or `plugin.cue`, never by its name. A plugin names the specs it implements
or uses under `use` in its `charly.yml`, or imports them. It implements the words of these that its `plugin.cue` has as well.
- A name means the word of the spec, in documents and in plugins. If two specs in use define the same word, that is an error which names both. What a
  plugin has for itself it calls `<plugin>.<name>`: *`file` is the word, and `file.put` is a step of `plugin-file`*.
- An implementation names the options it supports and does not repeat their shape. Any other option is refused before anything starts.
- A spec follows from what people need. It names no provider, and no field exists for the sake of one.
- A spec brings tests, and every implementation must pass them, in every kind of place. They are run without being named, in the things that the
  plugin itself names for its tests, so the programs it needs are there. What an implementation does not claim, *such as `/dev/null` for a plugin that
  only knows graphics cards*, is not checked there, and the document of that plugin tests what it does claim. Only a spec that is nothing but a value
  has no tests.

**D-WORD-19 `by` says which plugin does the work** for a spec, or for one of its words: *`package: apt`*, where `apt` stands under `use` of the same
document. The nearest setting wins (D-DOCUMENT-24), and the document that ships with charly has one for every word that is work. If it names several,
the first one that can do the work here is used: *`kubernetes` only inside a cluster, `systemd` only where it runs*. What none of them claims goes to
the next setting further away: *on Debian `apt` installs `nginx`, and `npm` what has `registry: npm`*. If none can, the error says why, and who else
could. A thing keeps the provider it was created with.

**D-WORD-20 A word of a spec is either a value or work.** If the word that creates the thing takes this type, it is a value: *a pod takes `service`
and starts it itself*. Otherwise it is work, and goes to the provider. Typed as a command, it goes to the provider as well.

**D-WORD-2 The core asks a word four questions,** and nothing else:

| Question | Meaning | Words that answer it |
|---|---|---|
| `plan` | what is this made of? | words that are made of other words, and those that create things |
| `read` | how is it now? | words that can be checked |
| `run` | make it so | with `read`: actions. Without `read`: commands |
| `way` | how does a program get inside? | places |

**D-WORD-3 `want` decides.** Without it, the thing shall not exist. Creating, changing and removing are therefore one word.

**D-WORD-21 Five fields belong to every word,** and no word defines them itself: `present: false` says that it shall not exist, in a document as in a
check; `description` says what it is for, and is shown if it is missing; `within` says how long it may take; `here` lets it happen on the computer
where charly was called; `priority` decides between two that want it differently (`#Every`).

**D-WORD-22 A word without its key shows everything there is of it, and changes nothing.** *`charly secret` shows the names of all secrets, `charly cache` everything that was downloaded, and `charly down` what could be removed.*

**D-WORD-4 `read` reports the real state,** in the fields of `want`, for everything that `run` can change. The core compares both. It fits if every wanted field has the wanted value.

**D-WORD-8 Answers are only computed.** The same question always gets the same answer, so the core can ask again at any time. What depends on an answer that is not there yet waits for it.

**D-WORD-15 What is done once is not repeated.** A command written in a document can say how to tell that it is done, and how to undo it. Otherwise it
leaves a mark of its own.

**D-WORD-23 Nothing exists twice.** Shapes and functions that several plugins share are defined in a spec or in the contract. The CUE code of a plugin
imports only these two and CUE's own packages.

## 5. Work

**D-STEP-15 A plan is a list of steps.** The steps are done in order, and the items of one step at the same time. The answers are available to the
steps that follow. After a failure, only items marked `always` are done. An item marked `meanwhile` goes on while everything after it is done, in the
same plan as in the same sentence of a check, *such as a recording*. Then it is stopped as charly stops every program (D-STEP-14), and only after that
is it known whether it succeeded.

**D-STEP-3 Only the core starts programs:** as the person who called charly, in the folder of the project, or inside a thing through its way. Checks
end after a minute unless they say otherwise.

**D-STEP-6 A program must succeed.** Exit codes other than 0 are errors unless the item allows them. If one program feeds another and fails, both
fail.

**D-STEP-13 A program that a plugin brings runs only in a box,** an image built from the plugin's own document. On this computer itself, only programs
run that are already installed there. A missing one is reported together with the package that contains it.

**D-STEP-14 A program ends with everything it started.** When its time is over, or charly is stopped, the core stops all of it, and nothing goes on
unnoticed. What is marked `always` is still done.

**D-STEP-16 Error messages never contain secrets.** They show what a program wrote to its error output, unless the item is marked `confidential`, and
never what it wrote to its output.

## 6. Values

**D-VALUE-12 Things exchange only values.** A value has a type and a name. `need` requires one, `use` takes one if it exists, and `provide` offers one
to others. A missing value under `need` is an error that says what it is for.

**D-VALUE-13 The nearest value is used:** of the thing itself, what it uses, what surrounds it, and this computer. Two equally near ones are an error,
unless `use` names one of them.

**D-VALUE-6 A word receives only the types it lists in `take`.** A value that somebody wrote and nothing takes is an error at a thing, and a notice at
a layer, because layers are used in different places.

**D-VALUE-11 A layer never says where it runs.** It names no provider, no engine and no init system: whoever creates the place decides that. So the
same layer works in a container, a virtual machine, a cluster and on a computer.

**D-VALUE-10 The name of a thing under `use` means that thing.** A layer becomes part of the thing. Anything that runs is started first, and its
checks must be true before what uses it starts. Without checks it is enough that it runs. It stays a thing of its own, and everything it provides can
be used: by its name alone, or as `web.page` if there are several. Two things that use each other are an error. *`from` with a thing of the same kind
creates another instance of it, independent of the first.* Behind `from` stands a system or something that runs, and never a layer, because a layer
does not say what it is.

**D-SECRET-7 charly never sees a secret.** It knows only the program that prints it, and connects that program to the one that reads it. The first one
runs on the computer where charly was called. A secret is never part of a plan, a record, a message, a command line or an image. If it changes, what
uses it is created again.

## 7. Releases

**D-PLUGIN-1 Every release can be replaced,** at any time and in any version, including those that ship with charly. Different versions work side by
side.

**D-PLUGIN-2 A release is a CUE module in an ordinary registry,** published with CUE's own tool as `ghcr.io/<owner>/<repository>@v<year>`. It never
changes after publication, so it is tried first: from its folder, which takes its place in every document (D-DOCUMENT-26). Every repository has
`cue.mod/module.cue`, with its name and the version of each release that it imports, and:

| Repository | Files |
|---|---|
| `spec-<name>` | `spec.cue`, CUE package `<name>` |
| `plugin-<name>` | `plugin.cue`, CUE package `<name>`, and `charly.yml` with the specs it implements and uses, and its tests |
| content | `charly.yml` |

**D-PLUGIN-11 The contract is published like a release,** as `ghcr.io/opencharly/design`. A `spec.cue` says `design.#Spec` and a `plugin.cue` says
`design.#Plugin`, so `cue vet -c=false .` checks each of them in its own folder, without charly and without another file.

**D-PLUGIN-5 The contract and the specs only grow** once they are published. A field is added, but never given another meaning. So a new charly works
with every release that was published before it, and an older one refuses a release that uses a field it does not know. If a field of a spec has to
get a better name, there is never a second way to write it: the old name stays only as an error that says the new one, *`txt?: error("it is called
text")`*, and what exists runs on untouched, with the release that created it (D-PLUGIN-12).

**D-PLUGIN-12 The record names every release that took part,** and these releases are kept before the first change, including those that are only
needed to remove it. A thing is therefore changed and removed by the same releases that created it, until somebody updates it: with another version in
the document, or by asking for the newest. So a source without a version means, for a thing that exists, the release in its record, and a newer one
cannot make its document wrong. A new release leaves whatever already is as wanted.

**D-PLUGIN-13 Using a plugin means trusting it.**

**D-PLUGIN-15 Built in is what a computer needs when nothing can be downloaded:** to fetch, to find out, to see what is wrong, to free space, and to
check a document. These work without a network, without free space and without any other plugin, and say what they would need for more: *`check` then
looks at what runs, and creates nothing to test it*. Which plugins they are is data in charly's own document (*the providers of `cache`, `help`,
`doctor`, `clean`, `validate` and `check`*). Every other plugin is downloaded when its word is first used.

**D-PLUGIN-16 Everything can describe itself.** One question (`about`) answers what a thing, a word or a release is, what it needs, what it provides
and who implements it, also for a release that no document names. *`charly help file` shows each field of `file` with its comment, and an example.*

## 8. Creating and removing

**D-RUN-21 How a thing shall be is said in one way,** by a person, a document or a plugin: its name, and the fields that differ (`{web: {state:
stopped}}`). For commands and plugins, `{}` means as its document says now, and `null` means removed.
- *Two commands use this. `up` creates a thing or brings it in line with its document, and runs it. `down` stops it and removes everything that can be
  recreated. Its data is kept, unless `--data` is given. It belongs to the name of the thing: the next thing of that name in the project takes it up
  again, and `status` says where it lies.*
- For a thing that exists, this works from its record. Its document, its secrets, its plugins and a network are not needed.
- The word that creates a thing defines its states. The core knows none.

**D-RUN-1 charly checks everything first.** Before it changes anything, it has read the state of everything it can reach, found every conflict and
asked for every consent. `--show` stops at this point.

**D-RUN-18 Nothing of somebody else is changed or lost.**

| State | Created by | What happens |
|---|---|---|
| as wanted | charly | it is kept |
| as wanted | charly, for another thing | both share it, and it is removed with the last one |
| as wanted | somebody else | it is used, and never removed |
| missing | | it is created |
| different | charly | it is changed |
| different | somebody else, in a place that charly created, *such as a file of an image* | it is changed, and stays when it is no longer wanted |
| different | somebody else, or changed by hand since | it is refused, or set aside by a word that can do so (`displace`) |
| wanted differently by another thing | | it is refused, and both are named |

**D-RUN-3 Only `read` decides whether something worked.** After a change, the core reads again, and at the end everything once more.

**D-RUN-4 An interrupted run is completed by running it again.** What charly is about to do is recorded before it does it. A place that stopped by
itself, *such as a machine after a power failure*, is started before anybody looks into it.

**D-RUN-5 An action is identified by its word, its key and its place.** Two that want the same thing differently in one thing are an error, unless one
has a higher priority. What another word already creates is planned together with that one.

**D-RUN-10 Calls can run at the same time.** Each locks only what it changes, and nobody can remove what it uses meanwhile.

**D-RUN-12 Things are removed from the inside out,** and never while others use them: until then it is refused, and the error names them. What is no
longer wanted is removed in reverse order, before something new is created.

**D-RUN-19 Data is removed only on request.** A change that would lose data says what would be lost, and asks first. What stands inside a place goes
with it, in a container as on the disk of a machine: what shall stay is written under *`mount`*. So the same document keeps the same data in every
kind of place.

**D-RUN-20 A thing is removed without asking only if it is marked `disposable`** in its own document. Otherwise a person must agree, at the terminal
or with `--yes`. Its name and who created it never decide, and the mark counts for this thing alone, never for what it uses or what uses it.
- Nothing that was changed by hand is lost without notice: a single thing is left alone or set aside, *such as a file under another name*, and what
  was changed inside a place that is removed is listed first.
- What somebody else uses by now stays. Where nobody can answer, *such as in a script*, nothing is removed, and the call fails.
- `forget` removes only the record: the way out when nobody knows any more how to remove a thing.
- What charly creates for its own work carries the same mark, and is removed with it. What an interrupted call left behind is recognized by the mark
  and the record, never by a name.
- A computer whose own document says `disposable` may be changed in any way without asking.

## 9. Places

**D-PLACE-2 Ways can be combined.** A way is plain data, and leads from one place into the next, to any depth. An inner thing is entered only through
the outer ones.

**D-PLACE-10 A value is valid where it arrives.** If a thing uses a value of another one, the core asks the word of that type to say it anew for the
place of the user (`origin`). A text with `${…}` is filled in there as well. This holds for every type and every kind of place. *So whoever uses a
thing can reach it, side by side, one inside the other, or in different places: the plugin of `endpoint` finds the address, and where there is no
direct way, it opens one for this user alone, through every place in between, and closes it again. Nobody writes an address or a port for this.*

**D-PLACE-4 charly needs only its own program,** a shell, and git for content from git. It needs no service, no administrator rights, and nothing
inside the things it enters.

**D-PLACE-6 A computer has a document too.** Its settings apply to every project on it, unless the project says otherwise.

**D-PLACE-11 A person's own computer is changed only with consent.** That holds for every word, without exception, and everything is asked for at
once, before the first change. A word can say in a person's own terms what they agree to (`agree`); otherwise the question names the word and what it
changes. Words that make sense only in things created by charly are refused there (`created_only`), *so a person's computer is never restarted*.

## 10. Checking

**D-CHECK-14 Two questions are separate:** whether a document is written correctly, and whether it works. *`validate` answers the first and changes
nothing. `check` answers the second: for what runs, if it is named (`charly check web`), and otherwise for everything that `on` names, created anew
for the test.*

**D-CHECK-11 Everything that can be read can be checked,** with the same words that create it. Only what is written is compared, so a name alone asks
whether it is there.

**D-CHECK-12 A check is a sentence with the words that prove it,** done in their order, and it can be repeated at any time. After one that is not
true, the rest of its sentence is left out, and every other sentence is still checked. `within` says how long it may take to become true. A check
looks from inside the thing in which it is written. So one thing checks another by using it. `here` looks from the computer where charly was called,
and in a test that is the disposable one.

**D-CHECK-15 Every document is tested in isolation.** It names the things to test once, at its top, and a document with things must do so (*`on:
web`*). Each of them is created in a disposable computer of its own, checked, recreated on its data, and removed.
- Everything it uses and everything in it is in the same disposable computer. So things that check each other are tested together, as a group.
- Nothing of the real computer can be changed or reached from there. The project is visible read-only, downloads can be read (D-STATE-7), and
  something that exists only once, *such as a graphics card*, is lent if it is free (`unique`).
- A thing that only the tests use needs no mark `disposable`, because the computer it is in has it.
- Everything in a document must be covered. Only the document of a computer is exempt.

**D-CHECK-9 Words that act, *such as a click*, are allowed in tests only.** Where something real runs, a check that contains one is left out.

**D-CHECK-10 Not checked is a result of its own.** If a requirement is missing, a check has neither passed nor failed. Only that counts, and no word
can say it about itself. *`charly check` ends with 0 if everything passed, 2 if something failed, 1 if it could not check, and 77 if something was not
checked.* What a test cannot have, *such as a secret of a person*, its document replaces in the thing that is tested. Otherwise it is not checked.

## 11. Commands

**D-CMD-12 The core has no command.** It has four options, written before the command: `--show` shows what would be done and changes nothing, `--yes`
agrees to what would be asked, `--draft <file>` reads this file in place of the document of the project, and `-C <folder>` works in that folder.

**D-CMD-2 What is typed is what is written.** *`charly up web --memory=2Gi` is the word `up`, the thing `web`, and how: `memory: 2Gi`.* A word that
belongs to another is typed with a space or a dot: *`charly agent ask`*. An option with several values is typed once for each: *`--rule=first.md
--rule=second.md`*. If one of several names fails, the others are still done. What stands behind `--` is taken as it is, and goes to the field that
the spec marks for it (`@rest`): *`charly cmd web -- ls -l /srv`*.

**D-CMD-13 No two commands overlap.** What a command does is said in one sentence, and each of its options belongs to it alone.

**D-CMD-11 The output contains only the answer.** Everything else goes to the error output, so other programs can use the answer.

## 12. What is stored

**D-STATE-5 The core stores only records,** and the releases they name: one record for each thing, as plain data. Everything else that comes from
outside is stored by the plugin that fetched it. The word that fetches releases is found like every other one, by a field in its spec (`fetch`).

**D-STATE-6 charly uses five folders of the person,** and nothing beside them. Nobody else can open what charly puts there:

| Variable | Contents | Default |
|---|---|---|
| `CHARLY_CONFIG_HOME` | the document of this computer | `~/.config/charly` |
| `CHARLY_DATA_HOME` | data that cannot be recreated | `~/.local/share/charly` |
| `CHARLY_STATE_HOME` | records and their releases | `~/.local/state/charly` |
| `CHARLY_CACHE_HOME` | downloads, and what can be built again | `~/.cache/charly` |
| `CHARLY_RUNTIME_DIR` | what is valid only until the next start of the computer | `$XDG_RUNTIME_DIR/charly` |

Every program that charly starts on this computer receives these variables, `CHARLY_BIN` and `CHARLY_VERSION`. In a document, `$CHARLY_DATA_HOME/…`
stands for the folder itself, so records stay true when a folder is moved. A damaged record stops charly before it does anything.

**D-STATE-7 Downloads are stored once, by one plugin.** A test reads them and never changes them. What a test downloads is kept apart, and only
content that is verified by its digest is added to the rest.

## 13. This document

**D-TEXT-1 The design comes first.** It is changed on its own, before any code that depends on the change. As long as a change is open, the affected
code is not written. Only throwaway code that tries a change may come before it.

**D-TEXT-2 Every rule is stated once** and is cited by its ID. An ID is never reused. The IDs of this document begin with `D-`, and those of a plugin
with `P-` and its name.

**D-TEXT-3 Every example is tested, and every check enforces this document.** A check names the rule it enforces. If the two disagree, the check is
wrong, and a check that enforces no rule is removed. The contract is the one the core uses, not a copy.

**D-TEXT-5 Every repository has a `README.md` and an `AGENTS.md` of its own,** every spec and every plugin included, and every plugin also a
`DESIGN.md` of its own. The first explains what it is for, the second what somebody who changes it must know, and the third what must be true of what
this plugin does. This document holds only what is true for all: a sentence that is true for one spec or one plugin stands there, and not here.
Nothing that stands there overrides this document: it only adds to it.