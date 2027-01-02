# DESIGN.md: what charly is

**This text holds for every repository that has a `cue.mod/`, and for the umbrella and `opencharly/.github`.** Every other repository keeps to the design before this one,
`design/former/DESIGN.md` with `design/former/DESIGN.cue`, until it is turned; so does the umbrella's own `charly.yml`. No new repository and no new plugin is begun by that one.

This text and `DESIGN.cue` say how charly must be. Where code, a document, a skill or an older text says otherwise, that one is wrong.
Each rule has an ID, holds for every plugin whoever wrote it, and has no exception but those that this text names. If the two files say
different things, that is an error in them, and nothing is built on it until it is corrected.

`DESIGN.cue` is the contract: it holds every shape, with a comment on each field that binds like a rule. This text says what happens.
Words that plugins serve appear here only as examples, in *italics* or in code that is marked as an example. Core knows none of them.

## 1. The four laws

**D-CHARLY-1 Everything is a plugin.** Every word that somebody can write or type is served by a plugin. Core serves none, and none
stands in its code, messages or tables. Each word has one plugin, and each plugin has a repository of its own, `plugin-<word>`.
- Core's own are only: the names in `DESIGN.cue`, the options `--show`, `--yes` and `-C`, a line with a `/` in its name (D-DOCUMENT-18),
  the file names `charly.yml` and `plugin.cue`, the folders of D-STATE-6, the host `ghcr.io`, the owner of the plugins that come with charly
  (`opencharly/`), and `local`, the name of what stands in this computer's document.

**D-CHARLY-2 Every change is part of a plan.** Whatever charly makes, wherever it reaches, stands in the plan of a thing. A plan is plain
data; what is shown, what is recorded and what is done is the same plan.
- What a person does by hand inside a thing, in a shell for example, is that person's and not charly's.
- What a command does by itself, *such as a click*, is shown before like a plan, and is not recorded, as it belongs to no thing.

**D-CHARLY-3 A word is known by its properties.** What core does with a word follows from the entry that its plugin wrote. Two words that
must be treated differently differ in a field of `#Word`, or in which questions they answer. Every word may do everything that the
contract can say, and may ask every other word.

**D-CHARLY-4 CUE first.** What CUE can express is written in CUE, once: every shape, default, limit, translation and comparison. Other
code only does what CUE cannot: starting programs, reading files, talking to a registry and a terminal, locking, and laying one value over
another.

**What follows from the laws**

**D-CHARLY-5 Core changes only for something that every word can have.** It says one thing that core does and can be explained without naming
a word. Two plugins that serve different things need it, and both were run with it. Otherwise it is not built.

**D-CHARLY-6 Handwritten code says why.** At the head of each file of core, and of each program that a plugin brings, stands what in it CUE
cannot do.

**D-CHARLY-7 A field describes the thing, not the work.** Its name says what it is for. No field is there for the options of a program that
the word itself chose. What is a kind of its own is a word of its own, and not a value of a field (`kind: job`).

**D-CHARLY-9 A plugin decides nothing by a name that somebody else chose.** It asks the words that it needs, and takes the types that it lists. But it
never compares the name of a thing, a system, a release or a word that was handed to it with something that it wrote itself. What differs is a
value, and the word that does the work is named there. *So what installs packages, and what runs containers, is said once where it is true.*

## 2. The parts

| Name | Is |
|---|---|
| **core** | the one binary, `charly` |
| **contract** | `DESIGN.cue`: the shapes of all that core, plugins and documents say to each other |
| **word** | a name with one entry in one plugin, *such as `file`* |
| **plugin** | a folder with a file `plugin.cue`. It serves the word that it is called after, and words that belong to that one |
| **release** | a plugin or content in one version, or in a folder |
| **document** | a file `charly.yml` |
| **project** | the document in the folder where charly is called, or in the nearest folder around it |
| **thing** | a part of a document with a name of its own, *such as `web`*. What is indented below it belongs to it |
| **layer** | a thing that no word makes: content that others use, and that does not know where it will stand |
| **to make a thing** | the one word in it that says what it is, *such as `pod` or `vm`*, makes it. A thing without one is a layer |
| **type** | a word that says what a value is, *such as `gpu`* |
| **instance** | the same thing once more, under a name of its own (D-VALUE-10) |
| **this computer** | the one on which the charly runs that was called. In a container or a machine in which somebody calls charly it is that one |
| **item** | one piece of work (`#Item`). A plan is a list of items |
| **way** | how a program gets into a thing |
| **record** | what charly wrote down about a thing that it made |

## 3. What people write

```yaml
opencharly/layer-python: v2026.338.1017       # what was published elsewhere | its version

debian:                                       # a thing. Its name is free
  source: {oci: docker.io/library/debian:trixie-slim}   # a word: where it comes from
  os: {family: [debian-13, debian], package_manager: apt}

web:
  box:                                        # a word: it says what this is
    from: debian                              # the name from above
  package: [nginx]                            # a word with a list of names
  use:                                        # a word
    layer-python: {}                          # from the first line
```
*Example. `source`, `os`, `box`, `package` and `use` are served by plugins.*

**D-DOCUMENT-17 Everything is written in one form: the word, which one, and how.** `file: {/etc/motd: {text: hello}}`. Documents, what is typed,
the answers of plugins, plans and records all have it.
- A word whose `key` is one text is written with that as a name. If one has no more to say, a list of names is enough (`package: [nginx]`, also below *`need`, `use`, `provide` and `default`*),
  and for a single one the name alone (`gpu: nvidia`). If the `key` has fields, or there is none, they stand beside those of `want`, and one
  text alone is the first of them.
- A word with `below` holds words. If one of them comes twice, they stand in a list, and are done in its order.

**D-DOCUMENT-22 A thing has at most one word that makes it.** Two are an error. Beside it stand words that are put into it, in the order in which
they are written, things that stand in it, and nothing else. A thing without such a word is content that others use, and stands only in the document itself.
- A name that no plugin serves is the name of a thing. One that differs from a word by one letter that is missing, too many, wrong or swapped with the next, one with nothing below it, and one inside of a
  thing that no word makes are errors, so that a misspelt word never becomes a thing in silence.

**D-DOCUMENT-21 What nobody understands is an error.** So is a field that the word does not have, at any depth; and a name that leads nowhere.
What nobody takes: D-VALUE-6. What a thing could use and nobody provides is no error: charly says it each time.
- What stands below another word is planned only if that one takes it. *So what a layer says for another system counts for nothing here, and no mistake of it stops anybody.*

**D-DOCUMENT-18 A line whose name has a `/` says where something comes from**: a plugin (`…/plugin-<word>`) or content. Behind it stands a version, which a registry has;
`@<where git finds it>:<tag, commit or branch>`, its source; a folder (`./mine`); or another release that takes its place (`acme/plugin-pod@v2`).
- A version or a source counts for this document. A folder or another release counts in the whole project, so a change is tried where it is used.
- The plugins that come with charly need no line. Two lines that end alike are an error. A version has no zero in front of a number. A branch means the commit at its end, which is looked
  up each time and recorded; without a way there it is the one of the last time, and charly says so.

**D-DOCUMENT-19 Whatever comes from elsewhere may have several origins, as a list, and they are tried in the order in which they are written**: what stands in such a line, the thing
under `from`, the places of an image (`localhost` means that it is built here), the addresses of a file. charly says each time why it goes on to the next one, and what it took stays.
- Only what is not there or cannot be reached is passed over. What is there and is not what it was is an error, and never a reason to take the next one.

**D-DOCUMENT-20 A text that is used in several places stands once** and is written `${NAME}` there (*the word `var`*). It counts in the thing in which it is written and in those inside, before
anybody reads them. So two contents may have the same name for two things.

**D-DOCUMENT-23 The name of a thing means the one that stands nearest**: beside it, then further out, then what was published elsewhere under
that name. `outer.inner` is a thing in a thing. What was published and brings a thing that is called like it, or like the end of its name,
needs no second name: `pod-ollama` brings `ollama`.

**D-DOCUMENT-24 The nearer one counts**, field by field: what is typed or said with `with`; the thing; the one of which it is another instance;
what it uses; what it is built on; the `default` of all these, in the same order; the `default` of the document, for the
words that the thing has; the defaults of the plugin. Lists are replaced whole. `null` takes
away what stands further off, and is an error where nothing does. The words that stand below a word count in the same way. Two things that are
equally near and say one field in two ways are an error, unless it is said nearer.
- Names add up, as each is a field of its own, *such as the rights that a container needs*. What a thing says about itself
  alone, such as its description, does not count for what uses it (`own`).

**D-DOCUMENT-9 A project belongs to one folder.** A second folder with the same name is refused as long as the first one is there. That name is
part of the name of each thing (D-RUN-5).

**D-DOCUMENT-10 An error names file, line, word and field**, in the words of the author, and the name that was probably meant. Nothing is guessed.
- Who writes or types a word or a field that there was before is told what to do today: the plugin that took its place says so (`former`).
- What is used and says nothing for this one, such as content for another system, is named.
- A document with an error makes nothing. What is there can still be looked at and taken away.
- YAML is only a way to write plain data. Anchors, types, numbers without an end and two documents in one file are errors.

**D-DOCUMENT-25 Names.** Things are `kebab-case`, words and fields `snake_case`; the repository of `run_as` is called `plugin-run-as`, and typed both may be used. Names are singular, unless what they name is called in the plural.

**D-DOCUMENT-12 A field that names a file of the project** names it by its path below the folder of its document (`file` in `#Word`). Such a field
names nothing outside of that folder.

**D-DOCUMENT-14 Nothing is made, removed or started anew by itself**, unless its author wrote at that very thing that it shall, *such as `ephemeral` or `schedule`*. A command names a thing, and that one is made with what it uses and with the
things in it. What no document names any more stays until somebody removes it, and charly says so.

## 4. Words

**D-WORD-2 Four questions.** `plan`: what is this made of? It starts nothing. `read`: how is it now? It changes nothing. `run`: make it so.
`way`: how does a program get in there? Core asks a word nothing else.

| It answers | So it is |
|---|---|
| `plan` | something made of other words, or something that is said about a thing |
| `read` and `run` | an action: it is looked at first, and `run` is asked only if something differs |
| `read` | something to look at |
| `run` | a command, which is typed, run by another one, or done in a test |
| `way` | a place |
| nothing | a type that says only which form its values have |

**D-WORD-3 `key` says which thing it is, `want` how it shall be.** Without `want` it shall be gone. So making, changing and removing are one entry.

**D-WORD-4 `read` answers from the thing itself**, in the fields of `want`, all that `run` can change. Without `is` it is not there. What cannot be seen
on the thing may stand on it as a label.

**D-WORD-5 Core compares.** It fits if each field that is wanted is there with that value.

**D-WORD-8 An entry only computes.** It gives the same answer to the same question. Core asks again after each item, and what depends on an
answer that is not there yet waits.

**D-WORD-16 Nothing stands in two plugins.** There are three ways to use what another one has, each for one thing.
- What it *does* is asked: every word may use every other word. *So each word that compares an output asks `matching`.*
- What it *defines*, such as a shape, is imported as CUE does (`import "ghcr.io/opencharly/plugin-engine:engine"`). Core finds it by the same lines as the plugin itself.
- What every program of this computer has to know, core tells it (D-STATE-6).

**D-WORD-17 One thing has one action.** What another word already makes is planned with that one.

**D-WORD-15 What is done once is not done again.** A command that somebody writes into a document can say by what one sees that it is done, and how it is taken back. *So
`run` has `creates`, `unless` and `uninstall`; without the first two it leaves a mark of its own.*

## 5. What a word can ask for

**D-STEP-15 The plan of a word is a list (`do`), and is done in its order.** Each element holds items under names of their own, and those of one element are done at the same time. What an
item answered stands in `got` under its name. If one fails, only those that say `always` are done after it, and then the whole fails.

**D-STEP-3 Only core starts programs**, where the word stands, or where the item says. On this computer they run as whoever called charly, and in the folder of the
project. On which computer a program works is said by the word, and never by a variable of that person (`unset`).
- One that only looks is ended after a minute, and sooner if the time is up in which something may become true (`within`). Another one is ended after its `limit`.
- An error says what a program wrote to its error output, and never what it printed, because that may be a secret. Of a line that somebody wrote
  for a thing that has secrets, only the number with which it ended is told (`quiet`).

**D-STEP-6 A program must end with 0**, or with a number that `rc` names. `any` is only for one whose every end is an answer; one that never ended has none. If a program
that feeds another one fails, the one that reads is ended, so that it never takes a part for the whole.

**D-STEP-13 A program that a plugin brings as a file runs only in a box**, an image that is built from the plugin's own `charly.yml`, in the network of the thing that it asks about. It never
runs on this computer itself. There only programs run that this computer has; the plugin names each of them, and one that is missing is an error that says which
package brings it.

**D-STEP-14 When charly is stopped, its programs are asked to end**, with all that they started. What says `always` is done all the same.

## 6. Values

**D-VALUE-12 A value has a type and a name**, and is the only way in which something gets from one thing into another. The word of its type says what
it is, where it stands.
- `need`: it must be there, or nothing is made, and the error names it. `use`: it is taken if it is there; charly says what a thing goes without.
  `provide`: it is set here, for others, and for the thing itself if that says nothing else.
- These three and `default` are answers of `plan`; the words that say them are plugins like all others.

**D-VALUE-13 The nearest one counts**: the thing itself, what it uses, what stands around it and beside it, this computer's document. Then the plugin of
the type looks itself, *such as for a graphics card*. Two that are equally near are an error, unless `use` names one of them.
- Searching ends at the first thing around into which one can get: a system, a folder or an address that is true outside is not true in there.
- A thing that is only used and not there now is not made for a value that is only used.

**D-VALUE-6 A word gets only the types that it lists under `take`.** What nobody takes is never left out in silence:
- What a thing needs, and no word in it takes, goes along to what is built on it. Where somebody can get in and nothing takes it, it is an error.
- What is said at a thing, and nothing in it does anything with, is an error.
- What a layer says so is told, and charly goes on: a layer is for more than one sort of place, *and what a container loses without a mount stays on the disk of a machine.*

**D-VALUE-11 A word says what shall be, and the word that makes the place says how.** A layer, and every word in it, holds no choice that belongs to a place: it names no
init system, no engine and no way in; only who writes the place itself may (*`init` at `pod`*). A service, a variable, a secret, a folder, a port, a card is told as a value, in one neutral form, and who makes the place takes it
and carries it out with what there is. So the same text holds in a container, a machine, a cluster and on this computer, and a new sort of place changes no layer.
- *What starts the services: one alone is the program of the container itself, several are started by supervisord, on a whole system it is systemd. `pod` and `box` decide
  that, and `init` at them says it otherwise; a machine and a computer have theirs already.*
- *What runs a container or a machine is named once for a computer or a cluster, under `engine` and `hypervisor`. `pod` and `vm` tell it the same in one shape, and it refuses
  what it cannot do, by its name.*
- What several words that make places do alike stands once, in the plugin of the value, and not in each of them.

**D-VALUE-10 The name of another thing under `use` means that thing.** Content is put in here, before one's own. What is made by itself is made first, and
what shall be true in it has to be true before. `from` the same sort of thing makes another instance of it, with all that stands in it; who changes
something in an inner thing names the word that makes that one again. Two instances never meet: each has
its own name, and all that is computed from it.

**D-SECRET-7 A secret goes from the program that prints it straight into the one that reads it.** It stands in no plan, record, message or command line, and in nothing that is
built: who uses the result brings it.
charly knows only which program prints it, and that one runs on the computer where charly was called. If it prints something else one day, what uses it is made anew.
- A word never answers what a program printed if that may be a secret: it says that it is something else.
- What a command says only to who typed it (`private`) is offered to nobody else, *such as an agent that works through charly*.

## 7. Plugins

**D-PLUGIN-1 Any plugin can be replaced at any time, in any version.** Those that come with charly are found, checked and replaced like all others. Two
versions of one plugin work side by side.

**D-PLUGIN-2 A release is a CUE module in an ordinary registry**, published with CUE's own tool. It holds `plugin.cue`, `charly.yml`, or both. What was published never
changes: another content under the same version is refused.
- The `charly.yml` beside `plugin.cue` says which other plugins it needs and in which version, and holds the boxes for its own programs, as every document does.

**D-PLUGIN-11 The contract is one CUE file**, published like a plugin (`ghcr.io/opencharly/contract`) and packed into charly. An author checks a plugin against it with CUE's own tool:
beside `plugin.cue` stands `check.cue`, which says `contract.#Plugin`. Nothing is generated from it.

**D-PLUGIN-12 The release that made something takes it away**, and hands it over when another one is used. The record names it.
- The new one looks at what is there, in its own fields. What is as it shall be stays untouched, also if the former release called a field otherwise; but a field that
  is wanted no more and can still be seen is a difference.

**D-PLUGIN-5 The contract only grows.** A field is added, never removed or given another meaning. An earlier charly refuses a plugin with a field that it does not know, and
keeps such a field in a record as it is.

**D-PLUGIN-13 Using a plugin means trusting it** with the places where it is used.

## 8. Making and removing

**D-RUN-1 charly looks at everything that it can reach before it changes anything.** What is refused, what conflicts and what somebody has to agree to is found then.
`--show` does the same, changes nothing, and ends there; only the box of a plugin that is needed for looking is made.

**D-RUN-18 Each action is looked at when its turn comes.**

| What is there | Who made it | What happens |
|---|---|---|
| fits | charly | *kept* |
| fits | charly, for another thing | *shares* it: it goes with the last one |
| fits | somebody else | *found*, and never taken away |
| nothing | | *made* |
| differs | charly | *changed* |
| differs | somebody else, in a place that charly made, *such as a file of an image* | *changed*, and it stays as it is then when it is wanted no more |
| differs | somebody else | refused, and nothing is touched |
| another thing wants it otherwise | | refused, and the error names it; if both are written anew and want the same now, it is changed for both |

**D-RUN-3 Nothing but `read` decides whether something worked.** After `run` it must fit, and after something was taken away it must be gone, at once or `within` the time that is named. Only looking and fetching
are repeated. When all is done, all that was made is
looked at once more, so that two that fight are found.

**D-RUN-4 A run that ended anywhere is finished by running it again.** What charly will do is written down before it does it.
- A place that went off by itself, such as a machine after the power failed, is made right before anybody looks into it.

**D-RUN-5 Which thing an action means follows from its word, its key and its place.** Two that want one thing in two ways in one thing are an error,
unless one is meant nearer (`far`), *as for one version of a system*.

**D-RUN-9 What is wanted no more is taken away, last first**, before something new is made; but only when nothing that was made with it is there any more.

**D-RUN-10 Calls may run at the same time.** Each keeps others away from the things that it makes, and for a moment from a piece of work that several share.
Different things do not wait for each other.

**D-RUN-12 A thing goes inside out**, and not before those that use it, or something in it: until then it is refused, and the error names them. What stands in a place that charly made goes with that place.

**D-RUN-19 What nobody can make again is lost only when somebody agrees.** This holds for commands as well. What holds data (`data`) goes only when a command says so, or its author beforehand at that very thing, also when its thing goes. A
change that would lose something says what (`loses`), and is asked for before anything is touched. A place that is made anew (`anew`) takes along what stands in it, so
that is asked for too if something in there holds data.

**D-RUN-20 A thing goes only when somebody agrees**: a person at the terminal who types its name, `--yes`, or its author beforehand, with a word that stands at that thing itself
(`disposable`). What it uses or is built on agrees to nothing for it. The question names what stands in it and goes along.
Where nobody can answer, as in a script, and nobody agreed before, nothing goes, and the call ends with an error.
- What somebody changed by hand since charly made it is not lost, whoever agreed, and charly says so: *a file is laid aside under another name*.
- What was made only for this thing, and somebody else uses by now, stays, and nothing stops because of it.
- `forget` takes a thing out of the record and leaves all as it is: the way out when nobody knows any more how to take it away.

## 9. Places

**D-PLACE-2 A way is plain data.** It gets the arguments of a program and answers those that start it one place further out. So ways lead through each
other, to any depth.

**D-PLACE-4 charly is the same everywhere.** It needs its one binary and the folders of D-STATE-6: no service, no root, and nothing in the places that it
enters.

**D-PLACE-6 This computer has a document too** (D-STATE-6). What it provides is for every project.

**D-PLACE-9 An inner thing is entered only through the outer ones**, also when somebody types its name alone. A place whose `way` answers nothing has nothing to enter: what stands
around it is asked, and where nothing does, this computer is meant.

## 10. Looking

**D-CHECK-11 Every word that can be read can be looked at.** An item with `look` is never changed. So what was made is checked as it was written.

**D-CHECK-12 What is looked at can be looked at again at any time**, and may take as long as `within` says; what is found later does not count. All that is not true is
told. Looks stand in groups, each under a sentence that says what shall be true, *as below `check`*; in one group, what comes after something that failed is left out. Who asked for it gets what came of each look.

**D-CHECK-9 A word that acts, *such as a click*, may stand in a test**, in its order. It is done only in a disposable thing.

**D-CHECK-13 Content is tried on a disposable instance of its own**, which goes again whether all was true or not, together with what was made only for it. *Where, it says under
`on`.* What that instance uses and was there before, and the folders of this computer that it names, are the real ones: charly names them before it begins.

**D-CHECK-10 Not checked is neither true nor false.** If something only fails because this computer lacks what it needs (`lacks`), that is said, and has an end of its own. *So
`charly check` ends with 0 if all is true, with 2 if something is not, with 1 if it could not look, and with 77 if only something was not checked.*
No word can say so about itself: only a `need` that nobody meets.

## 11. Commands

**D-CMD-12 Core has no command.** It has three options, which stand before the command: `--show`, `--yes` and `-C <folder>`. A command may use every word of every plugin: it
runs another command and gets its answer, makes and removes things, starts programs, and changes something by itself (D-CHARLY-2), but
nothing that somebody else made (D-RUN-18).

**D-CMD-2 What is typed is the same as what is written.** `charly up web db` is `up: [web, db]`, and `--data` is a field. An option of which there may be several is typed
several times. What one name does wrong does not keep the others.

**D-CMD-11 Only the answer of a command stands in the output.** All that charly tells meanwhile goes to the error output, so that another program can read the answer.

## 12. What is kept

**D-STATE-5 Core keeps records and releases, and nothing else.** One record for each thing that it made, which can be read as plain data. A record that is
damaged stops charly before it does anything.

**D-STATE-6 A person has five folders for charly, each for what its name says**, where programs of their system keep such things (XDG), or where a variable of that name leads. Nothing of
charly lies beside them. Only that person can open what charly makes there, and a folder of somebody else is refused.

| Name | What lies there | Without the name |
|---|---|---|
| `CHARLY_CONFIG_HOME` | this computer's document | `~/.config/charly` |
| `CHARLY_DATA_HOME` | what nobody can make again, *such as volumes and disks* | `~/.local/share/charly` |
| `CHARLY_STATE_HOME` | records and releases | `~/.local/state/charly` |
| `CHARLY_CACHE_HOME` | what can be fetched or made again | `~/.cache/charly` |
| `CHARLY_RUNTIME_DIR` | what goes when the computer is off | `$XDG_RUNTIME_DIR/charly` |

Every program that runs here gets them by these names, beside `CHARLY_BIN`, the charly that started it, and `CHARLY_VERSION`, and in its arguments and in documents `$CHARLY_DATA_HOME/…` stands for the folder itself. So no plugin works out where it lies, and
records are true after a folder has moved. What a program needs only for a moment goes with the call.

## 13. How this text is used

**D-TEXT-1 This text comes first.** It is changed, by itself, before any code that needs the change, and as long as such a change is open the code that it concerns stops. Only code that tries a change, and that nobody can take for a release, may
come before.

**D-TEXT-2 A rule is stated once**, and is cited by its ID, which is never used for another rule.

**D-TEXT-3 `DESIGN.cue` is the contract that core uses, not a copy of it.** Every example in this text is run.

**D-TEXT-5 Each plugin has a `README.md`, a `DESIGN.md` and an `AGENTS.md`.** The first says what it is for and shows it; the second says what must be true of its word and
of each field; the third says what somebody who changes it has to know. What is true for all stands here.
