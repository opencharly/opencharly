# The former DESIGN.md

**This is the design before `DESIGN.md` at the root.** It holds for a repository that has no `cue.mod/` yet, until it is turned, and is deleted with the last of them.

This text and `DESIGN.cue` say how charly must be. Where code, a document, a skill or an older text says otherwise, that one is wrong.
Each rule has an ID, holds for every plugin whoever wrote it, and has no exception but those that this text names. Nobody can grant one. If
the two files say different things, that is an error in them, and nothing is built on it until it is corrected.

`DESIGN.cue` holds every shape, written here as `#Name`, with a comment on each field; the comments bind like the rules. This text says
what happens. Words that plugins serve appear here only in examples, which stand in italics or are marked. Core knows none of them. A
code such as `conflict` in brackets is the code of the error (`#Code`).

## 1. The four laws

**D-CHARLY-1 Everything is a plugin.** Every word that somebody can write or type is served by a plugin. Core serves none: none stands in
its code, shapes, tests, messages or tables.
- Core's own are only the names in `DESIGN.cue`, four options (D-CMD-1), the files, folders and variables that this text names, the program `true` and the number 127 (D-STEP-7), the registry `ghcr.io` and the module of the contract (D-PLUGIN-2, D-PLUGIN-3).
- Where a word that a plugin serves (D-TEXT-4) is also a name in `DESIGN.cue`, the design says so here: `build`, `check`, `doc`, `status`, `user`.
- The plugins that are packed with the binary, and the first document of a machine, which uses them (D-PLACE-6), are data and no
  part of core.

**D-CHARLY-2 Every change is part of a plan.** Whatever charly makes, wherever it reaches, is an action in the plan of a node. A plan is
typed data; what is shown, what is recorded and what is run is the same plan.
- Besides, charly changes only documents, what core keeps for itself (D-STATE-1), and a place where secrets are kept, when a person
  gives one there (D-CMD-4).
- What a person does by hand inside a node, in a shell for example, is that person's and not charly's.

**D-CHARLY-3 A word is known by its properties.** What core does with a word follows from the entry that its plugin wrote. Two words that
must be treated differently differ in a property of `#Word`, or in which verbs they have. Core holds no list of words and treats none in
a special way. It does not know the name of a field inside `key`, `want`, `is` or a value either; where one matters, a property names it.

**D-CHARLY-4 CUE first.** What CUE can express is written in CUE, once: every shape, default, limit, translation, comparison and check.
- CUE's own packages, such as `encoding/json`, are part of CUE.
- Whatever crosses between core, plugins and documents has been checked against a closed shape.
- Other code only does what CUE cannot, such as starting programs, talking to a registry and a terminal, keeping files, and locking.
- Code that repeats something CUE knows is generated from it or deleted.

**What follows from the laws**

**D-CHARLY-5 Core changes only for a property that every word can have.** If something needs a change of core, the contract lacks a
property. It is added only if all of this holds; otherwise the thing is not built:
- it says one thing that core does, never what the word is, and can be explained without naming a word;
- it is yes or no, or names fields, types, values or a time;
- two plugins that serve different things need it, whoever wrote them; the change names both, somebody uses or waits for each, and both were run with it (D-TEXT-1);
- it fits every rule here as it stands, such as that each action is told to the person (D-RUN-3): a rule that would have to give way is changed first, by itself.

The same holds for every other shape, except `#Node` and `#Check`, whose keys are fixed (D-DOCUMENT-1). `#Read` and `#Run`, moreover, only
have what core itself keeps, what leads into a place or to who typed the command, what core reaches to load a release, and what core does
with words.

**D-CHARLY-6 Handwritten code says why.** Whoever adds or changes something handwritten in core, or in what generates its code, says in a comment there what in it CUE cannot do. Handwritten is everything in core, and in what builds it, that is neither CUE nor generated. A plugin that brings a program says the same in the comment of the word that runs it. That Go was
easier is no reason. A change that is silent about it is refused.

**D-CHARLY-7 A field describes the thing, not the work.**
- A schema names each of its fields, at any depth. Free names stand only where they are the author's own, such as those of variables or
  labels, or where a value that the word takes picks one of them (D-VALUE-9).
- No field is there for arguments or options of a program that the word itself chose, because nobody could see what they mean. The value
  of a field stands in an argument only as what the field describes, such as a path or a port, and never picks what the program does. (A
  whole program that somebody writes stands only where D-WORD-6 and D-CMD-4 allow it.)
- A text in another language, such as a configuration, belongs to the thing. Its word passes it on, does not read it to decide something,
  and never uses it to set how a program works that the word itself starts.
- What a value is for is said by a field in it or by its type, never by a part of its name.

**D-CHARLY-8 A field does not hide several words.** It does if the thing would be another kind of thing with one of its values than with another. This shows in one of three ways: other programs make it; a field that must be there with one value means nothing with another; or the value names a kind that another system tells apart, such as `kind: "Deployment"` beside a text for a cluster. The same holds for the choice which of several fields is
there. Each then becomes a word of its own, and the field names one of them (D-WORD-11). A command whose field says which of several
things it shall do is several commands. None of these hides a word:
- a field that switches on a part of the same thing, whose own settings stand in one structure (`tls: {cert: …}`), as long as all other fields mean the same with and without it, and that part could not stand alone;
- forms of one content, such as `text` and `source`, as long as the same programs make the thing from each and all other fields mean the same;
- conditions of one thing between which `run` moves it, such as `running` and `stopped`.

*So `mount`, `restart: "always"` and `tls` are fields of one word; `kind: "job"` beside `kind: "daemon"` is two words.*

**D-CHARLY-9 A plugin does not know the names of others either.** No entry, of a command either, and no program or argument that it runs, compares a name or a
description that somebody else chose with anything that the plugin itself wrote, or looks it up there. It asks for a property, a field or
an answer.
- This holds for the name of a word, a type, a release, a use, a node, a project or a value, also after it was handed on.
- The value of a type is never compared with a text or a number in an entry, also not with one of the type's own schema, except a number
  that is an amount, with an amount that an author wrote.
- No entry does something else because a yes or no in a value, or the one of several fields that is there, says which one something is
  (`podman: true`), nor because a value is there at all that says nothing else, such as one of a type `is_database`. A yes or no may say what holds for the value whoever provides it (`readonly`).
- An entry refuses a value only if it cannot pass it on, such as a text with a line break, if it holds only elsewhere (D-VALUE-7), or if nothing is filled in for it (D-VALUE-9).
- An entry may look up a name only in a table that stands in the value of its own word, as somebody wrote it in a node (D-VALUE-9), or, if the name itself stands in that value, in what it takes of a type (`given.image[want.image]`). A table in a value that the word takes, or in the plugin, is none of these.
- A command may set a field that somebody else's word has, because it is refused where there is none (D-CMD-3). That a word has a field
  says only that this field can be set there, never what the word is.
- Only `take` lists names, and those are of values that a node of the same release provides (D-PLUGIN-9).

## 2. The parts

| Name | Is |
|---|---|
| **core** | the one binary, `charly`. It reads documents, asks words, compares, runs and records |
| **contract** | `DESIGN.cue`: the shapes of everything that crosses between core, plugins and documents |
| **word** | a name with one entry in one plugin, such as `file` |
| **entry** | what a plugin writes for a word, in the shape `#Word`; `read`, `plan` and `run` are its verbs |
| **schema** | what may be written, in CUE: the types, limits and defaults of the fields; for a word its `key`, `want` and `is` |
| **property** | a field of `#Word` that is neither schema, input nor verb; by it core treats a word in a certain way. The inputs `begun`, `holds` and `other` act like one where an entry declares them |
| **plugin** | a folder with a file `plugin.cue`. It serves words, and may bring nodes and files |
| **release** | a plugin in one version, `<owner>/<name>@<version>`. It never changes. A **registry** is where it was published |
| **document** | a file `charly.yml`, in the shape `#Document`: which releases it uses, and its nodes |
| **project** | the document in the folder where charly is called, or in the nearest folder around it, with the documents that it uses |
| **node** | a named part of a document: one word with its value, and what stands beside that word |
| **content** | words written as lists beside the word of a node; they are done inside it |
| **action** | one word with one input in one place. A plan is made of them |
| **copy** | a node that is run once more under another name (`as`), to try something on it. A **temporary** one goes when the command ends |
| **thing** | what an action makes or changes in the world, such as one file or one container. An action is *undone* and a node *goes* when what they made is taken away, or is brought back to what it was before |
| **run** | the verb that changes something; also one step `run: {node: …}`, in which core makes a node with those inside it and what they use, or takes it away. A command can have several |
| **value** | something that is provided under a type and a name, and taken by a word |
| **lease** | an action that only records who has something |
| **mark** | a text that stands for a secret wherever the secret itself must not stand |
| **place** | where programs run: the machine, or the **inside** of a node |
| **way** | how one gets into a place: a list of arguments around the inner one |
| **machine** | where charly itself runs: a computer, a virtual machine or a container |
| **box** | a node whose inside is closed off from the place where it stands, such as a container or a virtual machine. An **engine** is what makes such things, for example `podman` |
| **command** | a word that somebody types |
| **step** | one thing that an entry asks core to do, such as starting a program (`#Step`) |
| **check** | a word with its value that is looked at and must fit (section 10) |
| **settled** | looked up once and used from then on, such as what a tag means |
| **built** | made once from content and handed on as a value, such as an image |
| **state** | what core recorded about the nodes that it made |
| **store** | bytes that core keeps under their **digest**, the SHA-256 of the content in hexadecimal digits |

## 3. A document

```yaml
project: shop
use:                          # a name chosen here: a release, or a document by its path
  pod: oc/pod@v1
  image: oc/image@v1
  file: oc/file@v1
  env: oc/env@v1
default:                      # by word: fields for every node of that word that does not write them
  pod: {run: [sleep, inf]}
provide: {env: {MODE: test}}  # a value for all nodes
node:
  deb:
    image: docker.io/library/debian:trixie-slim
  web:
    pod: {image: deb}         # the one word of this node, with its value
    need: {env: {MODE: {}}}   # a key that every node can have
    file:                     # a word with a list: content
      - {path: /etc/greeting, text: "hello\n"}
    check:                    # words too: something that no action has made
      - file: {path: /etc/debian_version}
        is: 'text: =~"^13"'
```

*Example: a container with one file, one variable and one check. `pod`, `image`, `file` and `env` are served by plugins.*

**D-DOCUMENT-1 A node has exactly one word, with its value.** Beside it stand the keys of `#Node`, and content: any word with a list of
values. So nothing in a value can be mistaken for something else, whatever its fields are called.
- The value of a node's word is never a list, and always written: a word without fields has `{}`.
- Content is done in the order in which it is written, one word's list after the other. Who needs files, then packages, then files again,
  includes two parts (D-DOCUMENT-6), and so does who needs content with the word that the node itself has.
- The keys of `#Node` and `#Check`, and `run`, the way that every place has, are no names of words that are written. These keys are fixed
  for good, also against D-CHARLY-5 and D-PLUGIN-5, so no later core takes a name from a word. Only a command, which nobody writes there, may be called like a key.
- `description` says to people what the node or the check is for. Charly says that of a check with its result, and does nothing else with it.

**D-DOCUMENT-2 A value has the fields of `key` and `want` of its word, side by side.** No name stands in both. If a word declares only one of
the two, that one may also be something without fields, such as a text or a number, or a list if the word is never that of a node, and the value is then that alone. A field that
the word does not have is an error, at any depth.

**D-DOCUMENT-3 A word is looked up where it was written**: in a document among the releases that this document uses, in a plugin first in
itself and then among those that it uses. The name of a use does not matter for this. If two releases serve the word, the author writes `<use>.<word>`; the bare word is a `conflict` that names both. A word that is named with its release (D-WORD-12) is never written here (`invalid`). Types under `need` and `provide` are words too, so their releases are
used as well.

**D-DOCUMENT-4 A name of a node means the one that stands beside it**, then one beside what it stands in, and so on outwards to the document. This holds for a name in its value, content and checks alike. Of a name with a dot, the first part is found this way, and the rest must stand in what was found. Its own inner nodes cannot be named there, because each of them uses the node in which it stands. After those comes
`<use>.<node>`, and `machine.<node>` for one of the machine's document. One inside another is `<outer>.<inner>`. A command names
nodes as the project's own document does.
- A use that leads to another document and a node that stands directly in this one cannot have the same name.
- A use of a release and a node can: `<name>.<x>` is what stands in that node, and only if nothing there has that name, what the
  release brings.
- Neither such a use nor such a node can be called `machine`, nor can a project, except that of the machine's own document. In that document,
  `machine.<node>` is the same as `<node>`.

**D-DOCUMENT-5 A document can use others**, by the path of the file below its own folder (`./shop/charly.yml`, never with `..`; the file
may have any name). Each is read with its own uses, names and `default`; its `project` does not count.
- Its nodes belong to the project that uses it, and are named by the whole way there: `<use>.<use>.<node>`. So one that is
  reached in two ways is there twice, each with the values of whoever uses it.
- Run from its own folder, it is a project of its own, with other nodes.

**D-DOCUMENT-6 `include` gives a node what others have**: their content, inner nodes, checks, needs and values, and nothing else, such as
their word.
- All that is included comes before all of its own, each once, in the order written, also through several nodes. What a command includes
  comes after what the document says, and also before all of its own. A circle is `invalid`, and the error names all in it.
- What is included stands here, so an included node can have content that makes no sense in itself. But the words, nodes and files that something included names are found from where that was written, and the `default` there counts for them. What is included takes values from where it stands now. Only if it names an inner node that is included with it, the one here is meant; the same holds in a copy.
- Of two values or needs with one type and name, the later one counts. Two inner nodes with one name are a `conflict`.

**D-DOCUMENT-7 The fields of a node's word are merged once, before the word sees them**: what a command sets, which counts for this run only,
over the node, over `default`, over the defaults in the word's schema.
- Structures merge by field; everything else is replaced. `null`, which is a value of no field and `invalid` anywhere else, takes away what the weaker ones say, and
  then the default in the schema counts. So who writes another one of several forms of a field, such as `text` instead of `source`, sets
  the other to `null`.
- `default` has one line for each word, however a node writes its name; the same word of another release has its own. It is for nodes, not
  for content, and for those of its own document. A node that a command wrote counts as one of the project's own.
- A text that a command sets is read like a typed one (D-CMD-2); for files D-DOCUMENT-12 holds.

**D-DOCUMENT-8 `replace` leads a use elsewhere**, for everybody in this project who uses it. *So a plugin is tried before it is
published: its release leads to its folder.*
- By the name of a plugin, as its uses write it but without the version (`oc/pod: acme/pod@v2`, or a folder such as `./pod`, seen from that of the document), all
  its releases lead to the other one. That one then has its things, its types and their values, and hands them back when the line goes;
  the old one only takes away what does not fit the new one (D-PLUGIN-4).
- By a release (`oc/pod@v1: oc/pod@v2`), only that one leads elsewhere. This comes first, also beside a line for the plugin.
- What a line leads to is not replaced again, whichever kind of line it is.
- Nodes that a release brings have the name of the one that it leads to, so what is tried makes its own.
- A folder is recorded as `<name>@<whole path of the folder>`, with the name of the plugin for which it stands in, and is read as it is
  now, whenever it is used.
- Only the project's own document can replace; for a line in one that it uses, charly says that it does not count. It does not reach
  the machine's document, which has a `replace` of its own, nor what a release took with CUE's own `import` (D-WORD-13), nor another
  project: for that one, a thing which the other plugin made is somebody else's.

**D-DOCUMENT-9 A project belongs to one folder of a machine**: the one from which something of it was recorded first. A second folder with the
same name is a `conflict` for every command as long as the first one still has a document of that project.

**D-DOCUMENT-10 An error about something written names file, line, node and field**, with the names that the author used. Nothing is guessed,
corrected or left out: a text that looks like a number needs its quotes, except as the name of a field.
- YAML is only a way to write plain data. What refers (`&`, `*`), names a type (`!!`) or is a whole number with a 0 in front like `010`, which readers take differently, is an error, and so are two documents in one file. What else a value without quotes is decides CUE's reader: `yes`, `on`, `12:30` and a date are texts, `1_000` and `0o17` are numbers.
- Everything wrong with what is written in a node is told together, one in each line, as `invalid`. What is missing comes after that: a
  node that is named and does not exist is `not_found`, a value `unmet`.

**D-DOCUMENT-11 Names.** Projects, nodes and plugins are `kebab-case` (`#Name`); words and fields `snake_case`, also when they are typed; all
in the singular. A size is written `8Gi` (`#Size`), a time `10s` (`#Time`).

**D-DOCUMENT-12 A field that takes a file of the project names it by its path below the folder of the document**; in a node that a command writes, or a field that it sets, below that of the project.
- The word says whether a field takes a file or a folder, and the other one is `invalid`. A file arrives with its rights only as part of a
  folder (D-WORD-10); a word for single files has a field for them.
- A folder of the machine is a node of the machine's document, whose word provides it, and a field names it like any other node, with the
  path inside beside it. *Example: `music: {folder: /srv/music}` there, whose plan only provides a `mount`, so nothing goes with the
  node; and `mount: {machine.music: /music}` in a pod, as for a volume that charly made.*
- A device is a value that the machine's document provides, asked for under `need`. So a project runs on every machine that has them.

**D-DOCUMENT-13 A value stands whole in a field.** Nothing is replaced inside a text, except the mark of a secret, which only a word can put
there (D-SECRET-1). A word that builds a text out of values, such as one for configuration files, has a field for each of them.

**D-DOCUMENT-14 Nothing runs, goes or starts anew by itself**, also not when the computer starts, unless a node says so with a program that the system starts (D-WORD-6). A command names a node, and it is run with those inside it, with what they use,
and so on, except D-PLAN-5 and D-RUN-11. Nothing else is run but the node of a release that a word needs (D-PLUGIN-9).
- A thing that must be made anew when another one changes has that one's value in its own `key` or `want`, or takes it (D-RUN-2).
- A node under a new name is a new node.

**D-DOCUMENT-15 What no document has any more stays until somebody removes it.** Such a node is `left`: it can be entered, checked and
removed, and not run (`invalid`).
- One that a command wrote (D-CMD-10) is not `left`, nor is a copy as long as its original is neither.
- A node that was only made for another one and is not used any more stays too. Either goes only when a step removes it by its name (`gone`), with those inside it.
- After each run charly names the nodes of both kinds in this project (D-CMD-6).
- A command that tidies up takes only nodes of its own project that no command ever named (`named` is false), that none outside of what it takes uses and that stand in none that was named, and temporary ones that were left behind. It is asked like for every removal (D-RUN-16).

**D-DOCUMENT-16 An error stops as little as it can.** One in a node stops running that node, what it stands in, and what needs or includes it. One in the document itself stops running all its nodes: only such a document does not load. What is there can still be looked at, entered, checked and removed, as it is recorded.
- Errors of the document: it does not have the shape `#Document`, except inside of one of its nodes; it is no YAML that D-DOCUMENT-10 allows,
  or has a key twice, wherever it stands; a node has the name of a use that leads to another document; it uses something that
  cannot be loaded, or itself in a circle; under `default` or `provide` stands a word that no use serves or that two serve, or two
  lines for one word; under `replace` stand two lines for one plugin, or one for a plugin that nothing uses and no state names (one for
  a release that is no longer used is only said).
- Errors of a node: it does not have the shape `#Node`; it has no word, two, or one that no use serves; an error in the value of
  a word, under `default` too; a type under its `need` or `provide` that no use serves; a circle of nodes. Who does not need that node is
  not told.
- An error in a value under `provide` is one when the value is taken.
- While the document of the project has an error, only the commands of the machine's document are there (D-PLACE-6). When such a command is done, the document is read once more, and if it still has an error, the command ends with that one (its own, if it has one, is told before that); so one that repairs it ends well; `left` is false, because nobody can say; and if the name of the project cannot be read, it is the one of this
  folder (D-DOCUMENT-9).

## 4. A word

A word is one entry in `plugin.cue`, in the shape `#Word`. The author of a document writes `key` and `want`. The entry answers with
`plan`, `read` and `run`.

```cue
package file

// A text file.
word: file: {
	key: path!:   =~"^/"      // which one it is
	want?: text!: string      // how it shall be; absent when it shall be gone
	got: _                    // what the steps answered; core fills it
	read: {
		do: [{look: {read: ["sh", "-c", "[ -d \"$1\" ] && exit 45; [ -e \"$1\" ] || exit 44; cat \"$1\"", "-", key.path], rc: 0 | 44 | 45}}]
		if got.look.rc == 0 {is: {if got.look.out != _|_ {text: got.look.out}}} // no out: that is no text
		if got.look.rc == 45 {error: {code: "conflict", message: "\(key.path) is a folder"}}
	}
	run: do: [
		if want == _|_ {gone: run: ["rm", "-f", key.path]},
		if want != _|_ {write: {run: ["sh", "-c", "cat > \"$1\"", "-", key.path], stdin: want.text}},
	]
}
```

*Example: a plugin with one word. It has no program, and core has no line about files. A real one also has a field for the rights of the file, and writes the new content beside the old file first.*

**The three verbs** (D-WORD-2).

| Verb | Question | The world |
|---|---|---|
| `plan` | what is this made of? | is not touched, not even looked at |
| `read` | what is there now? | is looked at |
| `run` | do it | is changed |

**What a word is follows from what it has.** Any other combination is an error; `#Has` lists them all.

| It has | So it is | Where it is used |
|---|---|---|
| `plan` | something made of other words | as a node, as content, in a check |
| `plan` and `read` | the same, with a name whose meaning is settled first (D-PLAN-9) | the same |
| `read` and `run` | an action: it is compared first, and run only if something differs | in plans, as content, in a check; never as a node |
| `read` | something to look at | in a check |
| `run` | a command | typed, or run by another command |
| `way` | a place | in the answer of a plan |
| nothing but a schema | the type of a value | under `need`, `provide`, `take` and `refer`, and as a way (D-PLACE-3) |
| a schema and `read`, with `sealed` | the type of a secret | under `need`, `provide`, `take` and `refer`; never in a check |

A word of the first four kinds can be the type of a value too. *Example: `image` as a node says which one is meant, and whoever uses it fetches it, and as a type how
an image is named.*

**D-WORD-1 A word is one entry, `#Word`, in one file `plugin.cue`.** Its schema is what may be written; the comments on it are its
documentation: what a word is and does stands there and nowhere else, also which programs it starts that must be there already. Help, reference pages, completion and schemas for editors are made
from it by plugins. What CUE hides, such as `_x` and `let`, is for the entry itself, and a definition such as `#Pod` also for others
that take over its fields (D-WORD-13); core looks at none of them.

**D-WORD-2 `plan` looks at nothing, `read` changes nothing, and only `run` changes something.** This holds for the entries of a word and
for the steps of the same names. Core asks a word nothing else, and offers it nothing else; only a place is also asked for its way in
(section 9).

**D-WORD-3 `key` says which thing it is, `want` how it shall be.** Each word with `read` has a `key`; an action has both.
- What somebody writes always has `want`, except in a check with `is`; it is `{}` at least, which core adds. Only core leaves it away, and
  then the thing shall be gone. No field says that. So making, changing, removing and bringing back what was there (D-RUN-2) are one entry.
- That something shall not be there cannot be written, because charly takes away only what it made. When there is nothing left to take away, `run` is not called, except after a run that was cut short, for a word that asks for `begun` (D-RUN-4).

**D-WORD-4 `read` answers what it saw, from the thing itself.** It does not get `want`.
- It answers under `is`, in the fields of `want`, everything that `run` can change. So what `run` says for the thing although nobody wrote it, such as the rights of a file, is a field too, with a default or with one value only: then the plan shows it, and another release that says otherwise changes what is there.
- What is only decided while it runs, such as which version a package manager picks, is a field without a default, which may be missing. If nobody writes it, each will do, and the plan does not show it.
- What a program or the system fills in by itself, such as the host name of a container, is a field only if an author shall be able to say it. What `run` would change without a field for it, such as the owner of a file that it replaces, it keeps as it was.
- A trace that `run` left behind beside the thing is not the thing (for a lease it is all there is). A label on the thing is part of it,
  but only for what cannot be seen on it otherwise: a copy of `want` in a label would always fit, and prove nothing.
- Without `is`, the thing is not there. Neither is one that is only there because something else needs it, such as a package that another
  one pulled in, if the system itself keeps that apart.
- It answers what is there also where `want` would not allow it, such as other rights: then the thing differs.
- What it cannot describe it leaves out, such as a content that is no text (D-STEP-8), and then the thing differs. If something is there
  that `run` could not replace, such as a folder where a file shall be, it refuses with `error`.
- What `is` has beyond `want`, for `run` to know, the word declares by name under `is?`; any other field there is an error of the plugin.
  Such a field is not part of `was`, so what was there can be brought back with `was` as `want`.
- A word that has only `read` declares what it answers under `want`, for the checks, except one that is `sealed`.
- What only follows from who runs it, such as the owner of a new file, is no field; the comment on the word says so.

**D-WORD-5 Core compares.** It fills in the defaults of `want`; then the thing fits if `is` has each field of `want` with that value,
structures field by field.
- An optional field that nobody writes is not compared. If one was written before and is not any more, the action wants something else than
  what is recorded, and `run` makes the thing as if the field had never been written. A word for which that means nothing gives the field a
  default.
- What must be exact, such as the set of all variables, is one text or list.
- Only `want` is compared with what is there. So if a word takes something from `given` that can be seen on the thing, the word that plans it puts that into `want`. A value that cannot be seen stands in `given` only; for it D-RUN-2 holds.
- *A condition is a field as well: with `want: fresh: true` and a `read` that answers `fresh: false` for a certificate that ends within thirty days, it is made anew in time.* This is no `ok: true`: it says something about the thing, not whether it is as wanted.

**D-WORD-6 An action says how a thing shall be, never what shall be done.** It does not remember that it ran. It has no field for
- a program that makes the thing or tests it, wherever that comes from and in whatever form, such as a containerfile or a script for the
  first start;
- a text that lists other things to be made, such as a file that describes several containers or a document of another charly;
- a folder with such files, or with those of a service or a user of the system;
- a package or an archive that somebody made for this node and whose scripts do such things.

Each of those is an action of its own, so that the plan shows it. Whoever writes such a text into a field that takes any text breaks this rule too, and a word that computes one plans those things as actions instead. Four things are allowed:
- A program that the thing itself consists of, such as that of a service, is a field like any other. It changes only data of its own (for a
  charly in a box, D-PLACE-4 says what that is), and what it needs to exist is made by actions of the node.
- That program may be charly itself, for a computer that shall start its nodes with it, or for a run at a certain time. It does what a person who types the command
  could do, and what it makes stands in the plans of that command. What needs a person to agree is refused there (D-RUN-16).
- A word that has only `read` may run a program that somebody writes, to look; whoever writes one that changes something breaks D-WORD-2.
- A document for a charly that stands in a box is a file of that box (D-PLACE-4), because what it makes is the work of that charly.

**D-WORD-7 `key` has what says which thing it is, and nothing else.** To that always belong:
- what can be seen neither on the thing nor on a label that `run` can put on it, so that something else is another thing (except a value
  that it takes: D-RUN-2). *Example: the size of a disk whose format cannot tell it*;
- the whole content of something built (D-PLAN-6);
- the place where it is, if that is not the one where the node stands. *Example: the cluster in which an object lies.*

A key that can be written in two ways, such as a path that leads through a link, is two things for core. The word refuses what its schema
can tell; otherwise whoever writes it sees to it that a thing has one name.
A word that can stand twice in one node has a field that tells its things apart, because both get the same `node`.

**D-WORD-8 Evaluating an entry has no effect, and the same input gives the same answer.** Core evaluates it anew after each answer, and
takes the steps of `do` one by one. What depends on an answer that is not there yet is undecided and waits, without stopping what stands
before it (the command `cue` calls such a list incomplete). If something is still undecided when no step is left, that is an error of the
plugin. Undecided never means that nothing is there.
- *Only `x == _|_` does not wait: CUE finds it true as long as `x` is missing, and also if `x` is wrong in itself. So a step that asks this stands later in the list than the one that answers `x`, and an entry that calculates something does not ask this of its own mistakes.*
- *`error`, `value` and `is` stand in no list: there, ask for the answer first (`if got.look.rc != _|_ if got.look.out == _|_`).*
- *Asking it of an input that core gives from the start, such as `want`, or `is` in `plan` and `run`, is always right.*

**D-WORD-9 `refer` says that a field names something else.** Such a field stands at the top of `key` or `want`. The names in it are found
once, when the document is planned, from where their author wrote them. With **`value`** it names nodes:
- as one text, or as the fields of a structure: `mount: {db-data: /var/lib}` names `db-data`. One name twice, with something different
  beside it, is an error. The name is always one of a node, never one under `need`.
- Each of these nodes provides one value of that type; what its author wrote comes before what its plan answers. None is `unmet`; several
  from the same of the two are a `conflict`.
- Each word that lists the type under `take: "asked"` gets it under `given`, by the name that was written, and under `with` what stands
  beside the name. If a need has the same name and means something else, that is a `conflict`.
- A plan passes such a field on as it is, and the word that gets it declares `refer` for it again. A name that a plan puts there itself must
  stand in its own `given`, because a plan cannot name a node.

**D-WORD-10 A field can name a file or a folder**: `refer` with **`file`** or **`folder`**, as one text, a list, or a structure with one in
each field. It is one of the project, or of the release if a node of a plugin wrote it; what a command gives to another one is taken as if
it were typed (D-CMD-2).
- The word finds in place of the name the digest of the content, for `stdin: {stored: …}`. A digest that a plan or a command passes on in
  such a field stays that digest.
- A folder arrives as one tar file with sorted, relative paths, modes and links, no owner and the time zero, so the same content gives the
  same digest. Links in it stay links. A single file is followed where a link leads, but not out of the folder of the document or release
  that names it (`invalid`).
- *Example: a word for files has a field `source` beside `text`.*

**D-WORD-11 A field can name a word**: `refer` with **`word`**. It is one text, and the word must accept as its value what stands after
`word:` in the entry, such as `{image: "any"}`; `true` allows each one.
- The field then holds `<release>#<word>`. The plan uses it only as the name of an action, `{(want.word): …}`, and never compares it.
- What else differs with it is data, one text for each field, and stands in a field of its own beside it; the word that uses it has a field
  for each case. *Example: the value `manager` says beside its `word` which `family` of systems this is, and `package` has a field `called`,
  with a name for each family.*

**D-WORD-12 A plugin uses the releases of all the words that it serves**, also of the types under `take` and `refer`, and of the ways that it
asks for (D-PLACE-3); one that is missing is found when the release is loaded. Releases may use each other in a circle.
- What is only the type of a value names no node, because a value does not use anything.
- A name of a word that somebody else wrote, in a document or in a value, was found where it was written, so the plugin that uses it does
  not use that word.
- Where a step or a plan takes the name of a word, `<release>#<word>` names one it does not use. It only comes from a value, a
  document, the state or what was typed or read, and is never written into a plugin.

**D-WORD-13 What several words must have alike stands in definitions of one plugin**, such as for every engine for pods: the fields (`#Pod`), which of them name something (`#Refer`), what they take (`#Take`), and in the comments what each means, and by which plugin the types are, which everybody who takes them
has to use from there.
- All use them, and may add what is their own: `#Mine: {pod.#Pod..., name?: string}`, `take: {pod.#Take..., device: "asked"}`. The three
  dots allow new fields, and a definition closes the result again.
- The others fetch the release with CUE's own `import`, which names the module with its first number, `ghcr.io/oc/pod@v0`. So `plugin.cue`
  can have both: CUE's `import` for definitions, at the top, and the field `use` for words.
- That is part of the release as it was published, and allows no circle. So a new field in `#Pod` reaches the others with a new release of
  each. Until then each of them refuses it, so it is optional and has no default: nobody meets it who does not write it.

**D-WORD-14 One thing has one action, and one kind of value one type.** What an action of another plugin already makes as it is wanted, a
word plans with that one, and brings no second one for it. Its author looks for one first, and the comment on the word names the one that comes nearest and why it does not do, or says that none was found. That comment is enough, until somebody names one that would do. *Example: a word for timers plans the file of a timer with `file`.*
- Words that only look may overlap, because nothing is made twice.
- An action of its own is right where no other can make the thing as it is wanted. If what is missing is only a field, that word gets it.
- A plugin that takes the place of another one (D-DOCUMENT-8) is no second one.
- Core cannot find such a second one, because it knows two things as one only by D-RUN-5: what the other one made is somebody else's to it,
  which is a `conflict` on the machine.

### Steps

`read` and `run` do their work in `do`, a list of steps. Each element holds one step under a name of its own; a name that stands there twice
is an error of the plugin.

**D-STEP-1 Steps run one after the other**, in the order of the list. What a step answered stands in `got.<name>`, in the shape `#Answer`,
for the steps after it and for the answer. So a step that depends on another stands in the list itself under an `if`:
`if got.look.rc == 0 {more: …}`. `read` and `run` do not see each other's answers.
- An answer without anything in it, such as that of `say`, is `{}`, so `got.<name>` is there once the step is done.
- What an entry answers under `is`, `value` and `rc` counts when no step is left; an `error` counts as soon as it is decided, and nothing more is done.

**D-STEP-2 A step has one of `say`, `plan`, `read` and `run`.** The value of `read` and `run` is a list, which is a program with its
arguments, or one of the things under `#Read` and `#Run`. In the entry `read` it is only a program or a way (`#Look`), and in the `run` of an action only a program (`#Action`): an action never runs a node, a word or a command. It may also `say` what somebody should know although it worked, such as that a program had to be ended by force.
- `plan` answers as `value` the list of `#State` of all nodes that a run would go through, in its order, whether it would change them or not.
  In each stands first what would go, as `leaving`. With `forget` it answers the nodes as they are recorded, because nothing of them would
  go.
- `run: {node: …}` answers the `#State` of that node, and nothing if the node goes, also if data of it stays.

**D-STEP-3 Only core starts programs**, in the place where the word stands or the one named under `in`: a place that came with a value or a
state, or, in a command, also a node by its id, which is `not_found` if it was never made or has no inside.
- A plugin never writes a place itself: core takes only one that it gave to this word. A step never makes one, and one in a place that nobody
  can enter now is `unavailable`.
- The plugin gives a list of arguments, and core splits nothing.
- No step starts charly itself on the machine, because `run: word` does what a command does; a charly in a box is a program like any other.

**D-STEP-4 Who runs a program, and with what.** On the machine a program runs as whoever called charly, in that person's environment and in
the folder of the project; every program that core starts on the machine for a step with `in: "machine.<node>"` starts in the folder where charly was called. `user` can only be that person there, otherwise it is `unmet`; more rights on the machine are a place of their own, whose
way gives them. Elsewhere it runs as the place decides, or as `user`, a name or a number as that place knows it. A word names a `user` only if an author said which; that somebody may do there what it does, such as install a package, is for the place to see to.
- What a program does, and with which server or computer, never depends on a variable or a setting of that person, except as whom that server
  knows them, their login. A word that needs such a server says which one, or takes it as a value, and starts the program so that nothing
  else leads it elsewhere. A setting of the system, such as where its package manager gets packages, is no setting of a person.
- Only a path, and the way to the services that run for that person, such as their keyring, come from the environment. A path that only the
  machine knows, such as one below the home folder, is found by a shell in the step, and the `key` has the name.

**D-STEP-5 The `run` of an action starts programs only, and changes only the thing that its `key` names, with what belongs to it.**
- To it belongs what has no use without it and goes when it goes, such as the files of a package, other packages that it pulls in, whatever they are,
  what the scripts in a package do when it is installed, as far as that has no use without it, such as a user that only its programs use, and what a package manager or an engine itself records as part
  of the thing.
- Everything else is a thing of its own, also if one program makes several of them at once: whatever some other node could need, enter or have
  without this thing, such as a container, a service, a user or a database. What a program would make or start along with it and what is a
  thing of its own, such as the service of a package, `run` keeps from happening, so that another action makes it.
- Another word that it needs stands beside it in the plan, and a node that it needs is named by the word that plans it (`refer`).
- A fetched thing that others can use too, such as an image, is one of its own: whoever uses it plans the action that fetches it.
- A step may make a file or folder to help itself, for its own user only, if the same step removes it before it ends, and with a secret in it only in memory, such as below `/dev/shm`.
- The new form of a file, written beside it and then put in its place, is no such help: it may hold a secret. It has the rights of the thing before anything is in it, and always the same name, so that the next run writes over what one that was cut short left. Its word asks for `begun`, so that this also goes when the thing is not wanted any more (D-RUN-4).

**D-STEP-6 A program must end with 0, otherwise it has `failed`.** So must a command that a step runs, with one difference: if the step has neither `rc` nor `try`, the command that ran it ends there with the same number, without an error, and its `value` is not printed. If a command answers an `error`, its `value` and `rc` do not count.
- A step that expects something else writes under `rc` what is allowed, such as `0 | 1` or `int`. `rc` is only for a program, also through a
  way, or a command.
- Any error ends the word and goes on as its error, unless the step says `try: true`: then it stands under `error` in the answer, for another number than expected beside the `rc`. `try` is not
  for a step that runs `beside`. That a person ended the command is never caught.

**D-STEP-7 A program that is not there is something else than one that failed.**
- One that ends with 127, or that the machine does not have, does not exist there, which is `unmet`, unless `rc` allows 127, as `int` does; the answer then has 127 under `rc` either way.
- If a program in a place does not end with 0, core finds out whether one can get in there at all, by running `true` in it; if `true` does not exist there, core still got in. If core cannot get in, that is `unavailable`, whatever `rc` allows.
- If the machine does not have the program of a way, such as `ssh`, that is `unavailable`, whatever `rc` allows.

**D-STEP-8 Output comes back as `out`, exactly as it was written.**
- If it is no text, there is no `out`. An entry that can go on without it asks for that (`got.look.out != _|_`); for any other one it is `invalid`.
- With `attach`, `each` and `store` there is never an `out`, because the output went elsewhere.
- What a program writes to its error output comes back as `err`, always as a text: what is none in it is replaced by `\uFFFD`. With `attach` there is none, because both outputs went to who typed the command.
- With `store: true` the output goes to the store, whatever it is, and `stored` is its digest. `stdin` takes a text, or `{stored: <digest>}`, which is `not_found` if the store does not have it.

**D-STEP-9 A program that takes longer than its `limit` is ended**: `timeout`. If it names none, `#Limit.program` counts. It is asked to end
(`SIGTERM`), and is ended if it does not (`#Limit.end`). A program without a `limit` of its own has none at all if it is connected by `attach` or `each`, or runs `beside` others. When a command ends, or is ended from outside, which is a `timeout` too, every program that it started ends the same way. From outside means by Ctrl-C, by closing the terminal, or by a signal that asks it to end. So whoever wants a limit for a whole command starts it with one, as in `timeout 1h charly …`.
- While a program is connected by `attach`, Ctrl-C is for that program. Only if it ends by that does the command end too.

**D-STEP-10 `attach: true` connects a step to who typed the command**: output, terminal and, if it has no `stdin`, input. Without it, and with
`--json`, nothing is connected, and what is said, also by core about actions (D-RUN-3), comes back as `out`. It is a terminal only if input and
output both are one, so a pipe on either side works as with any program. The terminal is afterwards as it was, however the program ended. With `--json`, what a program with `attach` writes, to either output, counts as said, so it stands in the `out` of the whole answer.

**D-STEP-11 `each` gives every line of output to a word.** It stands beside a program, a way or the reading of input, and names one word with
its value; that word gets the lines one after the other as its first field under `typed`, without the line break (`\n` or `\r\n`), as `input`
answers it too, also a last one that has none.
- Its `value` goes back to the program as a line, a text as it is and everything else as JSON; a mark stays a mark. Beside input there is no
  program, so it goes to the output at once.
- An `rc`, whatever it is, or an error ends the command at once, with that `rc` and without a `value`, and the other programs that it started
  end too.
- Such a step has no `attach`, `store` or `stdin`.

**D-STEP-12 `beside` lets the next steps start while this one runs.** It is for a program, a way, a command or a run of a node; its answer is
`{}`, and it has no `attach`; what a run of a node says there goes where the command itself says something. At the end the command waits for it (`wait`), or stops it (`stop`, not for a run of a node, which is only cut short when the command fails). *Example: a command
that makes four nodes at the same time has four steps with `beside: "wait"`.*
- An error in one of them ends none of the others: it is the command's once those with `wait` have ended, before what the command answers
  itself, and of several the one whose step stands first. How a program ends that was stopped does not count.
- If the command itself fails, it waits for none and ends them all as in D-STEP-9; a run of a node is then finished by running it again
  (D-RUN-4).
- Runs beside each other that need the same node have it one after the other: the first makes it, and the next finds it there.

## 5. Plugins and releases

**D-PLUGIN-1 Any plugin can be added, replaced or removed at any time, in any release**, by changing `use` or `replace`. Core is not
rebuilt, restarted or configured for it. Those that come with charly are found, checked, loaded and replaced like all others; that a copy of
them is in the binary, so that they work without a network, is the only difference. Any two releases of one plugin work side by side, on one
machine and in one project.

**D-PLUGIN-2 A release is a CUE module in an ordinary image registry**, `<host>/<owner>/<name>`. It holds `plugin.cue`, the files that it brings,
and `cue.mod/module.cue` as CUE wants it, with the module's name and a version of the language, `v0.18.1` or later.
- The first part of the name is a host if it has a dot or a port, or is `localhost`. Without a host it is `ghcr.io`; both ways of writing it
  name one plugin, and what core writes and answers leaves `ghcr.io/` out.
- Versions are those of CUE, such as `v0.2026364.1`; examples here write `v1`. A folder that stands in for a release counts as newer than each
  release.
- Core reads it with the logins that CUE's own library finds, which are those of `cue login`, docker and podman, and names the registry if
  they do not suffice (`unavailable`). It settles the digest when it first uses it, and refuses another content under the same name
  (`conflict`): what was published never changes. The first use on a machine trusts the registry; `read: word` answers the digest, so two machines can be compared.

**D-PLUGIN-3 CUE's own tools check and publish a release.** So that they check it against the contract, `check.cue` beside `plugin.cue` holds
`charly.#Plugin` and imports the contract, the module `opencharly.dev/charly@v0`; core never reads that file. Both files begin with the same
`package` line. `plugin.cue` may import the contract too, for shapes such as `#Size` and `#Time`; it then gets the one that core has, from no
registry.

**D-PLUGIN-4 The release that made a thing hands it over to the next one.** The state names it. When another release takes over, it gets the recorded input, `key`, `want`, `given` and `was`, with its own defaults filled in where they say nothing, to read and compare, and from then on it is
the one that takes the thing away.
- If that input does not fit its schema, the old release first takes the thing away, or brings back what was there before, also one that `replace` leads elsewhere, and is used for
  nothing else. (The old one is the one that made the thing, whichever is newer.)
- If the input does not fit and the thing holds data, or the old release was a folder, which is there only as it is now, that is a `conflict`, and nothing is touched. The same holds for a folder that was changed since, if its `key` has another form now: whoever wants the thing gone first brings the
  old form back, or uses `forget` (D-RUN-17).
- If a release that is needed to take something away does not exist any more, that is a `conflict` too.
- No release reads an old form beside its own, neither here, nor in a document, nor in a label that an older one wrote. Whoever changes a form
  brings a command that rewrites it (D-CMD-9).

**D-PLUGIN-5 The contract only grows.** A property is added, never removed or given another meaning. So each release works with every later core.
An earlier core refuses to load one with a property that it does not know, or that names a later contract in its `cue.mod/module.cue` than this
core has, before it does anything with it; it names the property and says that charly may be older (`plugin`).

**D-PLUGIN-6 A plugin computes, and touches nothing itself.** What it asks to be run can be seen with `--show`, as far as D-CMD-5 says. Using
a plugin means trusting it with the places in which it is used: no sandbox can tell a good command line from a bad one.

**D-PLUGIN-7 A program that a plugin brings runs only in a box**: a node of its release, or one whose author includes that node; and never on the
machine itself.
- A program is everything that is executed and comes with the release, whether as a file, in a field, as an argument, through `stdin`, or
  because a step fetches one that the release chose. Text that another language runs, as after `python3 -c` or `awk`, is one.
- What a step writes out as arguments is none as long as it only starts programs that are there already. It may be one command line of a shell
  that starts and connects them, turns what it gets on `stdin` into their arguments, asks whether something is there, gives a program inside a place an argument or a variable that it takes no other way (D-SECRET-2), puts an output into a file
  beside the thing and then in its place, says how they ended, and passes on that they shall end.
- A pattern or a template that only picks something from an output, as for `sed`, `jq` or `--format`, is an argument, and right only where CUE cannot read that output.
- A word gets no path to the files of its release: they reach a place only as content of a node.
- If a program of the release is cut short and something of it goes on, that ends at the latest when its box goes; what shall go on running is an action.

**D-PLUGIN-8 A plugin may bring nodes**, under `node`, written like those of a document, with the uses of the plugin. Others name them as
`<use>.<node>`.
- What the word of such a node makes on the machine, or on another computer that is only entered, has at least one action that says `inside` or
  `data`, or it makes nothing there. What it has as content stands in a place that is made with an action that says `inside`, by its own node or
  one around it. Core refuses anything else (`plugin`). What a node of a document includes counts here as written by its author, so it may also stand on the machine. This finds a mistake, and does not guard
  against somebody who means harm (D-PLUGIN-6).
- What it needs comes from the project's own document, and then from the machine's, whichever plugin uses the release.
- Each such node is there once in a project for each release, as `<release>.<node>`; for a command of the machine's document, in the machine's.
  So another release starts with an empty one, and data that shall last belongs into a node of a document. One of a release that nothing uses
  any more is `left` (D-DOCUMENT-15).

**D-PLUGIN-9 A word can have a node of its release made for it.** When it takes a value by its name that nobody provides, and one node of its own
release does (several are a `conflict`), a run makes that node first, and so does a command that starts; that is told on the error output, so that it does not mix with what the command answers. Where nothing is made, because something is only settled (D-PLAN-9), asked for (D-CHECK-5) or shown, the value is `unmet` if that
node is not there; with `--show`, the node is only shown, and so is what uses it.

**D-PLUGIN-10 A word whose work needs a library that CUE does not have brings a program for it, in a box (D-PLUGIN-7).** Its CUE decides; the program does only what needs the library, and the word runs it as any program: with the request on `stdin` and the answer in what it wrote (D-STEP-5). Both are JSON, and the Go types of both are generated from the word's own CUE shapes, never written beside them.
- The program comes with the release as content of a node (D-PLUGIN-7), built when the release is made; the machine builds nothing.
- What two such programs would both write, and CUE cannot do, lies in the repository `go-sdk`: its root is a module with a basis that needs nothing but the Go standard library, and each outside library has a folder that is a Go module of its own (`opencharly.dev/go-sdk/<folder>`), which a program that needs that library adds alone. Core uses none of it, and a program in another language does not need it.
- Nothing in `go-sdk` repeats what CUE decides: shapes, defaults, limits and names come from the plugin's CUE.

```cue
package shout

use: {program: "oc/program@v1", pod: "oc/pod@v1", image: "oc/image@v1", file: "oc/file@v1"}

// Says a text loudly.
word: shout: {
	want?: text!: string
	take: program: ["shout"]                  // the value of the type program with this name
	given?: program: [string]: place: _
	typed: ["text"]
	run: do: [{loud: {run: ["sh", "/shout"], stdin: want.text, in: given.program.shout.place, attach: true}}]
}
node: {
	alpine: image: "docker.io/library/alpine:3.22"
	tools: {
		pod: {image: "alpine", run: ["sleep", "inf"]}
		file: [{path: "/shout", text: "tr a-z A-Z"}]
		provide: program: shout: {}
	}
}
```

*Example: a command whose program comes with the release and runs in a box. If a project provides a `program` named `shout`
itself, that one is used.*

## 6. Values

A value has a type, which is a word, and a name. It is the only way in which something gets from one node, or from the machine, into another.

**D-VALUE-1 A value is provided by the author of a node, by the plan of its word, or by a document for all nodes**: a project's for its own, the
machine's for every project. It is checked against the schema of its type.

**D-VALUE-2 A node *refers to* another one by a field with `refer` in the value of its own word.** What a node provides, whether its author or its plan says so, is for the nodes inside
it, for each node that refers to it, and for those inside that one. What its author provides is also for the node itself, its content and its
checks.
- What a field with `refer` names in content or in a check, only that word gets, and the node does not refer to it. Such a field in a check may also name the node of the check itself, for
  what the plan of that node provides, such as an address; that is no use of it, and in a copy it is the copy.
- `from` gives a node the one value that it names, also a `local` one.
- A node *uses* another one if it refers to it, if a word in it names it, if it takes a value `from` it, looks `in` it with a check or stands in
  it, or if one of its words takes a value that it provides as a node of a release (D-PLUGIN-9). Using alone gives no value.

**D-VALUE-3 The nearest value counts**: first what the node itself provides, then what it refers to, then the same two for each node further out, one after the other, then the document of the node, the one that uses it, and the machine's. In each of these, what an author wrote comes before what a plan answers. (For a node of a
release, D-PLUGIN-8 says which documents.)
- For `"nearest"`, what the author wrote under `need` comes before all of them.
- Two that are equally near and differ in what they say or where they stand are a `conflict`, also under one name.
- The word of a node gets what its author provides too, except what is `local` (D-VALUE-4), but a program that it starts in the inside which it is
  only about to make is `unavailable`.
- If nobody provides one: the `default` of the need, also for `"nearest"` if there is one need of that type; then, for a name that the word lists under `take`, a node of
  the word's own release (D-PLUGIN-9), and for `"nearest"` the defaults in the schema of the type; otherwise `unmet`.

**D-VALUE-4 A value of a type with `local: true` is about the inside of something, and goes no further in.** *Example: which package manager is
there. So a container has that of its image, never that of the machine, and whoever builds an image writes there which one it has.* Who gets it
depends on who provides it:

| Provided by | It is for |
|---|---|
| the author or the plan of a node | what stands directly in each node that refers to it, its content among it. *An image says so what is in the pods made of it* |
| the author of a node, moreover | what stands directly in that node itself, its content among it |
| the plan of a word | the nodes that stand directly in that node, not its content, which is planned before |
| a document, or the machine | what stands on the machine |

A node that enters the machine or another computer is a place of its own: there, and in the nodes directly in it, only those count that an author writes in that node, whatever the table says. Each word gets the value that counts
where it stands: the word of a pod itself, which stands on the machine, can get another one than its content.

**D-VALUE-5 `need` in a document says which values the node shall get**, by type and by the name under which this node wants it.
- `name` says what it is called where it is provided, if that is another name, also with `from`.
- `from` takes the value of another node, which is made first. If that one does not provide it, it is as if nobody did.
- `default` stands in for one that nobody provides, but not for a type that is `sealed` (`invalid`).
- `optional` allows it to be missing, and the state says so, but only for what the word takes as `"asked"`. Beside `default` it is an error.
- A need that the author wrote and no word of the node takes is an error, also one with a `default` or `optional`, except in a build, where it goes
  along (D-PLAN-7).
- *Example: a variable for one pod alone is `need: env: MODE: {default: test}` in it.*

**D-VALUE-6 A plugin gets only what its word lists under `take`.** This holds for each word: the node's own, those in its plan, its content and its
checks, and commands.
- `"asked"` gives it those under `need`, and those which a field with `refer` in its own value names;
- `"nearest"` the nearest one of any name, under the name `nearest`;
- a list of names gives it these. If the node has a need with one of these names, that need says where the value comes from; the name in `given` stays.

The values of the last two must exist. All values stand in `given`, under the type as `take` names it, for `plan`, `read` and `run`, with `{}` for a type of
which there is none.

**D-VALUE-7 A value carries the place it stands in.** What the author of a node provides stands inside it; what its plan provides stands where the
node stands; if it has no inside, both stand there. What a document provides stands on the machine. *So a secret that shall be read inside a node is
one that its author provides.*
- A step runs a program there with `in: given.<type>.<name>.place`. That is how a word uses a tool or a cluster from somewhere else. `place` is `{}` if the word stands there itself, and for the default of a need. A list, also the empty one, which is the machine, means that the value stands somewhere else: `if (place & [...]) != _|_ {error: …}`.
- A value that says where something is, such as a path or a device, holds only where it stands: a word that would use it in another place without going there refuses it (`unmet`). Any other, such as the text of a variable or the name of a word, holds everywhere. An address says itself from where it holds. For a secret nobody has to ask, because core reads it where it stands.

**D-VALUE-8 A type belongs to its plugin, in all of its releases.** A value of one plugin is not taken for one of another plugin with a type of the
same name, unless that plugin takes its place (D-DOCUMENT-8). A word that takes one gets it checked and filled in by the release that it uses; what
does not fit there is `invalid`.

**D-VALUE-9 What differs from system to system is a value.** *Example: `package` takes the nearest `manager`, whose value names the word that
installs packages here.*
- No plugin asks which system it is on, or looks which of several programs is there to decide what to do: a word starts the same ones everywhere.
- A name in a value, such as `family`, only picks one of the fields that somebody filled in who wrote a node (D-CHARLY-9). If none is filled in for it, the word uses a field that stands for all others, or refuses with `unmet`.
- *A program for several processors is the same: a word that copies files has a field with a file for each, and takes the value that says which
  processor is here.*

### Secrets

The type of a secret has `sealed: true`, a `key` that says where the secret is, and `read`, which answers it under `is` as one text. It has no `want`. So that secrets can come from several sources, the `key` holds the program that prints it, and each source is a word whose plan provides values of that type.

**D-SECRET-1 A plugin, a plan, the state, an output and a message only have the mark of a secret**,
`⟦<type> <name> <hash>⟧`, with the name that its provider gave it. The hash is made of the plugin that serves the type, of the `key` and of the place
where it is read (D-VALUE-7), so another source is another mark.
- Only the `read` of its type has the secret itself; the `key` never holds it. So if that fails, nobody sees what its programs wrote or what it says:
  the error has its code, the type, the name and the `key`.
- A word gets the mark like any text and may put it into a longer one, but not change it: core would not find it any more.
- Nobody else writes a mark: in a document, a typed text, the text of a plugin or the output of a program it is an error (`plugin` for the last two,
  otherwise `invalid`), so nobody gets a secret by its name.
- A secret comes into being outside of charly: a person gives a new one to a program that is connected to the terminal (`attach`), such as that of a
  keyring, so charly never sees it. A password that somebody writes as a plain text is a text like any other, and charly does not notice it.

**D-SECRET-2 Core reads the secret itself when an action with its mark is compared, or when a program starts whose `stdin` has it.** It puts it in
place of the mark only there, as it is, without quotes or escapes.
- The mark must stand in the input of an action or of a word in a check, or in what a command took itself; so a word that takes any text, such as one for files, can write a secret. One that a command found in an answer or was told is an error, also in a node, a `set` or the value of another command.
- A mark in a command line is an error of the plugin (`plugin`), found when the program would start, also with `--show`. A program gets a secret through `stdin` or from a file. One that takes it only as an argument or a variable gets it from a shell in the place where it runs, which reads `stdin`; it can then be seen in that place, so this is only done inside a box.
- The `read` of a secret gets only its `key`, needs no other secret, and is done where the value stands: one that the author of a pod provides is read in
  the pod, one of the document on the machine.
- *Example: a word for files has a field that names a node which provides a secret (`refer`), so the file gets it, and nothing else in the node does.*

**D-SECRET-3 In what any program answers, core puts the mark in place of each secret that it has read for this command.** Among them are always those of
the action itself, as it is wanted now and as it is recorded, and, if it ran inside a node, each that the nodes there and around it have.
- It finds a secret also inside a longer text, and as JSON writes it, with `<`, `>` and `&` as they are or as `\u003c`; the longest one first, because
  one may be a part of another. In another form it does not, so `read` asks for the plain one.
- Those of the nodes in that place are read before the program starts. If one cannot be read, nothing is started there, unless it does not exist, or
  what reads it is not there yet (`unmet`): then it is read before the next program. The `read` of a secret itself waits for no other.
- To compare what `read` answers with what is wanted, core puts the secrets back on both sides, in memory only. So a secret that changed at its source makes the action differ, if `read` shows it, and a text that happens to be the same as a secret does not.
- A step that would store bytes with a secret in them is `invalid`.
- Three things cannot be hidden: a secret as it was before, where nothing wants it any more; what a program writes to the one who is connected to it (`attach`), at a terminal or through a pipe; and what a program
  outside of a node tells about its inside, if this command has not read the secret. So an engine gives a secret as a file and not as a variable, which
  it would show to everybody.

**D-SECRET-4 Where a mark is wanted and something else is there, no message says what**, because it may be the secret as it was before. `run` does not get
the innermost field in which that mark stands in `is` (a list is one field), but the others beside it.
- Something found there cannot be adopted, because what it was may not be recorded. In a place that charly made, it is written all the same, and what was
  there is not kept.
- A thing that only takes a secret and never shows it, such as the login of a database, cannot be compared: whoever changes that secret gives it another
  name in its source, so that it is another `key`.
- A secret that cannot be read, because its source is locked for example, stops a run and a removal. One that does not exist any more, which its `read`
  says with `not_found`, stops only the run.

**D-SECRET-5 Nothing that is built contains a secret**: an action in it with a mark in its input is an error, and so is one after which `read` answers a
mark. The need for one goes along with the result (D-PLAN-7).
Its author cannot provide one either (`invalid`): who uses the result provides it.

**D-SECRET-6 A secret shorter than `#Limit.secret` is `invalid`**, because it could not be hidden reliably.

## 7. Planning

`plan` answers in the shape `#Plan`, or refuses with `error`. All of it but `do` belongs to the node. Any word that the node's word is made of may answer
it, and each field at most one of them:

| Field | Is |
|---|---|
| `do` | the actions that make it, where the node stands |
| `place` | the word with a `way` by which one gets inside |
| `closed` | `true` instead of `place`: nobody can get in for now. *Example: a pod that shall be stopped* |
| `provide` | values, by type and name |
| `build` | actions that follow where the node stands, when the content is there and the checks have passed; then what `do` made is taken away |
| `carry` | what came along with something that was built elsewhere |

**D-PLAN-1 The order.** Core plans a node so: the nodes that it uses; its content; its own word, which sees the planned content; its checks; the nodes
inside it. It runs them so: the nodes that it uses, one after the other; what `do` holds; the content, inside the place; the checks; `build`; the nodes
inside, one after the other as they are written, each after those that it uses.
- So the first program of a pod starts before its content is there. What it needs from the start, such as its configuration, is built into its image, or is
  a field of its word, never content.
- Nodes that use each other or themselves in a circle are `invalid`, and the error names them.

**D-PLAN-2 A word with `plan` is replaced by the words that it answers, until only actions are left**, or, in a check, words that only look. A word that leads to itself is an error. As content
or in a check it answers `do` only, and an answer with more is `invalid`.

**D-PLAN-3 An action holds everything that its word is given**: two plans are the same if their data is the same. Nothing in a plan becomes known only while it runs; what is left open does not stand in it (D-WORD-4). Names, ports and paths that nobody wrote are computed from `node`, a name that core gives and that no other node in this state has.
- It is the project and the id of the node, with `--` for each dot (`<project>--<outer>--<inner>`), with letters, digits, `-` and `_`. In that of a node of a release, every other character becomes `_`, and two that come
  out the same are a `conflict`. A system that allows only shorter ones gets a part of it with a digest of the whole.
- For a port, of which there are few, the plan has a lease besides, so that two nodes with the same one are a `conflict` (D-RUN-7).

**D-PLAN-4 Without `place`, nothing can stand in a node** (with `closed`, D-PLAN-5 holds). Content, inner nodes and checks that look from it are an error when it is run, so all its checks have
`in`; a node that is only included may have them (D-DOCUMENT-6). A plan may have no `do`: others can include such a node, use it, and enter it if it has a `place`.

**D-PLAN-5 With `closed`, what is inside stays as it was recorded**, and its checks are not looked at. Nothing is run there, nor for its sake. What is written
differently, or not written any more, waits until somebody can get in, or goes with the place; charly says so. Others can still use what the node provides, but
no program starts in it (`unavailable`).

**D-PLAN-6 A build is a plan with `build`.** Its result has in its `key` everything of which it is made: what it starts from, such as the digest of an image, and
the whole `content`, with releases, values, and the digest of each plugin that is a folder; also `carry`, if the word puts that into the result.
- If everything in `build` is there, and the state of this node has the same checks (without those that are `live`), which it only has once all have passed, nothing is made and no check is
  looked at. To build the same once more, remove it and what uses it, and run it.
- What it was made from may have changed outside since; `fresh` finds that where a name is settled, and then the content is another one and is built.
- A word that gets `content` uses it for its `key` only and never asks which words are in it. The same content makes an image, a disk or something running, and no
  word in it can tell which.
- If anything fails after `do`, what that made goes, and nothing is handed on. In the end the state holds the actions of `build`, and what `do` made goes, in the next run if this one was cut short.
- A node that is built has no nodes inside.

**D-PLAN-7 What goes along with something built** is `carry`: the needs of its author that neither the content nor the node's own word took, what its author
provides, and its `live` checks. Core gives it to each node that refers to the result, to add to what it writes itself, so through something built from it too. The values rank like those of something that the node refers to, and stand inside the node that got them.
- The checks go only to a node that has an inside.
- What the node writes itself comes first. Two results that want one need otherwise are a `conflict`, unless the node writes that need itself. A carried need that
  nothing there takes is `unmet` in a node that has an inside, unless it is `optional` or has a `default`; a build passes it on, and any other node passes it over. It has no `from`, because whoever refers to the result does not know that node.
- In a build, the words that its plan names get, of what is `"asked"`, only what the node's own word took itself, so no need of the author, and no secret, gets into
  the result by the way. `"nearest"` and certain names hold as always.
- So that this also works for a result that is published, the word that builds gets `carry` and can put it into the result, and the word that fetches such a result
  answers it as `carry`.

**D-PLAN-8 What was fetched may ask, and gets nothing by itself.** `carry` in the answer of a plan was written by somebody else.
- A need in it is met only by what the node that refers to it writes under `need` itself, otherwise by its `default`; one that is neither `optional` nor met is
  `unmet` and names it.
- A value in it has no place and is no secret, and a check in it looks from the node itself.
- Of every plugin that it names some release must be used here, by a document or a plugin. That one takes the place of the one that is named, and what is written
  must fit it: the same release if it is used at all, otherwise the newest that a document uses, otherwise the newest that a plugin uses. Anything else is
  `invalid`.

**D-PLAN-9 Whatever can come to mean something else is settled once.** A word with `plan` and `read` is read when its key is first planned, and `plan` gets the answer
as `is`. *Example: the digest behind a tag.*
- It is read on the machine, wherever its node stands, or, with `in`, in the place of a value that it takes. Nothing is run for this: if the value stands in a node that
  is not there yet, that is `unmet`, and the error names what to run first.
- The answer is recorded for the key and the values that the word took, for all projects of this user, also by `--show`, so that what is shown is what is run; one
  without `is` is not. Each release keeps its own, and a new one takes over what another one of the plugin found last if it fits its form.
- It goes with the place in which it was read, and otherwise stays until a command says `fresh`, which settles all that this run plans again. With `--show`, and in a step with `plan`, that is only answered and not kept, so a run with `fresh` can find something else than was shown.

```cue
package pod

use: {podman: "oc/podman@v1", image: "oc/image@v1", volume: "oc/volume@v1"}

// What every engine must accept: run is the whole program with its arguments, and mount names nodes, with the path inside.
#Pod: {image!: string, run?: [...string], mount?: [string]: =~"^/", state: *"running" | "stopped"}
// What every engine must take: a variable for each env, and a file /run/secrets/<name> for each secret. The types are those of oc/image, oc/volume, oc/env and oc/secret.
#Take: {image: "asked", mount: "asked", env: "asked", secret: "asked"}
// Which of the fields name a node.
#Refer: {image: value: "image", mount: value: "mount"}
// A pod, run by the nearest engine.
word: pod: {
	want?: #Pod
	take: engine: "nearest"
	refer: #Refer
	given?: engine: nearest: value: word: string
	plan: do: [{(given.engine.nearest.value.word): want}]
}
// Which word runs pods here.
word: engine: {
	want?: word: *"podman" | string
	refer: word: word: {image: "any"}
	local: true
}
```

*Example: a node word that chooses nothing itself. The word `podman` uses `#Pod`, `#Take` and `#Refer`, and
answers `place`. Another engine is another plugin that does the same, and one line under `provide`.
What a value of a type looks like is said by the schema of the plugin that serves it, here `oc/image`, `oc/volume` and so on, in the release that is used: also how an image is named, and how another engine gets one that was built here.*

## 8. Running

**D-RUN-1 What can be known before is found before anything is changed.** Core first finds each need that is not met (`unmet`, with node, type and name), then reads
every action that does not stand inside something charly made. Nothing is changed if
- one of them is a `conflict`, or is refused by its word before its first step;
- any action wants a thing otherwise than another one of this run;
- something must be undone where nobody can get in (except D-PLAN-5);
- one of these reads ends with an error, unless this run changes something in that place before, or makes one that the read needs: then it waits for its turn.

What follows only from the answer of a later step is found when that comes.

**D-RUN-2 Then it takes the actions one after the other.** Each is read when its turn comes, after everything before it was run, and what happens follows from the answer:

| What is there | Who made it | What happens |
|---|---|---|
| fits | charly | nothing: *kept*. If the state says that it was only begun: `run` (D-RUN-4) |
| fits | somebody else | it is recorded as *found*, and never taken away |
| nothing | | `run`: *applied* |
| differs | charly, also if somebody changed it since | `run`: *applied*; if another node has it too, D-RUN-7 decides |
| differs | somebody else, in a place that charly made (with `data` or `inside`: D-RUN-14) | `run`: *applied*. What was there is recorded and brought back when the action goes; if it cannot be recorded, charly says so, and then the thing goes with the action |
| differs | somebody else, and the node says `adopt: true` | the same as in the row above; but what could not be brought back, because it does not fit the schema of `want`, is a `conflict` |
| differs | somebody else | `conflict`, and nothing is touched |

What charly made counts as different, whatever `read` answers, if it is now wanted otherwise than it is recorded, or was given something else (another `value`, or another
`with`; not another release or place of the same value). For a value that a word takes and that cannot be seen on the thing, this alone makes `run` start.

**D-RUN-3 Nothing but `read` decides whether something worked.** After `run`, it must answer what is wanted, at once or within the time that the word names under `within`;
otherwise the action has `failed`, and the error has what its last program wrote. An error of `read` ends that at once, as in a check, so what is only not there yet is answered without `is`.
- If anything was run in a node, all its actions but those of `build` are read once more before its checks, again within the time that the word names. One that does not fit any more was changed by a later one, and has
  `failed` too, so two that fight are found.
- Core says for each action what became of it, like a step with `say`, and names one that takes long already while it runs.

**D-RUN-4 A run that ended anywhere is finished by running it again.** There is no other repair. Before each `run` the state records the action as intended or, if it goes, as
leaving, with what was there first (`was`); afterwards as applied.
- What is recorded as intended or leaving counts as charly's and is run again, whatever `read` says, unless it shall go and is not there and its word does not ask for `begun`; also if a node that was going is wanted
  again. This holds for a thing with `data` too, also if its word has no `holds`: what charly only began is no `conflict`. A word for which something half done is different, or that leaves something beside the thing when it is cut short, asks for `begun`, which says so.
- If charly is killed after it recorded this and before the program started, a thing that somebody else makes just then counts as charly's; that is accepted.
- What cannot be recorded, because the disk is full for example, is not run (`unavailable`).
- If charly itself was killed, programs that it started may still go on: the next run does not wait for them and goes by what `read` answers.

**D-RUN-5 Which thing an action means follows from its plugin, its word, its key and its place.** The release does not matter, and a plugin that takes the place of another one
(D-DOCUMENT-8) has its things.
- Two actions that mean one thing are one, in the place of the first, if they want the same, defaults included, and were given the same (D-RUN-2), and otherwise a `conflict` that names both. If they come
  from two releases, the schema of the newer one first fills in what the older one does not say.
- If two ways lead to one place, a key names a place that can be reached from two, or another release writes the key of the same thing in another form, core takes them for two; whoever writes them sees to it that one thing is made through one
  of them.

**D-RUN-6 The last action of `do` whose word says `inside` makes the place of its node.** Charly made that place if this action was *applied* and nothing was there before. If no
action of `do` says it, the place was there already and is only entered.

**D-RUN-7 Nodes that want the same of a thing, and give it the same, share it**, and it goes with the last one. Each of them has recorded the same `was`. *Example: a lease has the
device as its key, and under `want` its holder, for which the plan passes on the name of its node; so a second holder is refused. The lease is held until its node goes or is run without it, also if what ran there ended by itself.*
- If a run wants it otherwise than it is recorded, core looks at what the documents say now for every other node of the project that shares it: if all want the same, it is changed
  for all, and otherwise, or if another project shares it, that is a `conflict`. For a node that no document has any more, what is recorded counts.
- A node whose document wants the thing no more has it until it is run, which is a `conflict` that names it; if the same run runs both, the thing is handed over.
- A thing that has `data` or an `inside` is never shared, which is a `conflict` too.
- What somebody else made is taken over only if each of them says `adopt`.

**D-RUN-8 A word that declares `other` gets each other thing of the same word in the same place when it is run**, of any project of this user, once, as a list, which is empty if there is none: as this run wants it, and
otherwise as it is recorded; what goes counts as long as it is there. It can refuse because of them. *Example: parts of a graphics card, whose sum has a limit.*
- If another release recorded one in a form that does not fit, that is a `conflict` which names it.
- No two of them run at the same time, so a word for whose program that is needed declares it too, even if it does not look at them.

**D-RUN-9 What the plan of a node has no more is undone last first, before anything new is made in that node.** Only if something that stays was made after it, and so may use it, does
it wait until that was looked at and, if needed, run; what stands in a node that is `closed` is not run, so nothing waits for it.
- What stood in a place that goes, goes with it, except what is `outside` (D-RUN-12), also what is recorded of the nodes in it; but a place in which a node stands that this run does not run is not made anew (D-RUN-11).
- The result of a build is undone at the end of the whole run, and only once no node still has what was made from it; until then it stays in the state, and each run of its node tries
  again.

**D-RUN-10 Runs may happen at the same time, and each holds the nodes that it runs.** It takes all of them before it reads their things: alone each one in which, by what is written and
recorded, something is to be done, together with others the rest. It takes them in one order for all, so that no two wait for each other; if it finds later that it needs one alone, it lets
all go and begins again.
- If one is taken, it says so and waits, and then plans again. A temporary node of another command is not waited for: it is a `conflict`.
- It holds them until this run ends, also while a person is asked (D-RUN-16); a temporary one until the command that made it ends. Against others, steps of one command that run `beside` each other share what the command holds, and so does a command that it runs; among themselves D-STEP-12 holds.
- What a charly that was killed held is free.
- Only runs, removals and `forget` take nodes, and what is only shown takes none: a shell in one does not keep it, and neither does a program of a release that runs in its box.
- A thing that several nodes share is read, changed and recorded by one run at a time.

**D-RUN-11 Of a node that is only used, the nodes inside it are left alone**, also the others in the node around the one that a command names. Its content is its own, and is made with it.
- If a place would go because another one is wanted, such as one of another engine, and a node stands in it that this run does not run, that is a `conflict` that names it, whether the node around it was named or is only used, and also if the one inside is `left`. If the action that
  makes it must be run on what is there already, it counts as made anew, which is a `conflict` too, unless its word has `holds` and so decides itself (D-RUN-14).
- What charly recorded in a place whose action was run stays its own and is read again: what is still there is kept, what is not is made.

**D-RUN-12 A node goes inside out**: the nodes in it, its content, itself. What stands in a place that this node made goes with that place, except what its word calls `outside`, which is
undone first; an action whose `run` works in another place must call itself that.
- A node that another one outside it uses, as the state says (`uses`), is not removed: a `conflict` names the other one. So is it if something must be undone where nobody can get in, and
  nothing goes.
- A node that is written and was never made is no error; a name that nobody knows is `not_found`.

**D-RUN-13 What a thing keeps is lost only when a command says `data: true`, with a temporary node, or with what a build made under `do`.** A word whose thing is there to keep something that no action made, such as a volume, has `data`. A run never takes it.
- Without `data: true` the rest goes, and the data stays in the state as `held`, with its node and with what that uses (`uses`), which therefore cannot be removed before it; that is no error. So
  does data that a changed `key` left behind, and it goes with that node.
- If it stands in a place that would go, nothing goes: a `conflict` names it.
- A word that makes a place has `inside`, and not `data`: what programs write in there, and nowhere else, goes with the place, and nobody is asked. What shall stay is written to something
  with `data`. (What a charly in a box made is not seen from outside: D-PLACE-4.)

**D-RUN-14 Something that must stay is not remade under it.** An action with `data`, and one that makes a place in which another action with `data` stands, is not run on what is there
already. That is a `conflict`, unless charly only began it (D-RUN-4) or its entry has `holds`: it is then told that something must stay, which is this data or a node that this run does not
run, and it keeps that or refuses. What somebody else made, and whose word says `data` or `inside`, may hold more than `is` shows: with `adopt` it is taken over only by a word that has
`holds`, which is then true; otherwise it is a `conflict`, and nothing is touched.

**D-RUN-15 What charly changed and somebody changed again since goes or stays only when somebody agrees** (D-RUN-16). That is what was there before charly changed it (`was`), and what charly made and is not as it recorded any more: `changed: "keep"` leaves it as it is now, `changed: "undo"` brings back what was there first, or takes away what charly made from nothing. If what charly recorded is no longer there because the place was made anew, `was` is what is there then.
- One that is again as it was before is left alone.
- For what charly made from nothing, `--yes` or `disposable: true` is agreement enough to take it away; not so for what was there before, where the command says `changed`.

**D-RUN-16 Three things go or change only when somebody agrees**: a node that a step takes away, and each one inside it that a command ran by its name earlier (`named`); a node that is made anew, where an action that makes its place is there and is not as wanted, and its word does not take `holds` or would refuse to keep what stands in it; and a thing that charly changed and somebody changed again since (D-RUN-15). Agreement is a person at the terminal: by typing the name of each node, or `keep` or `undo` for each such thing; or it was given beforehand: `disposable: true` as the author wrote it when the node was run last, for each by itself, or `--yes`. Otherwise it is a `conflict`, and nothing is changed.
- Core asks at charly's own terminal, which is there if input and output both are one, whichever command wants it, with `attach` or without. Where there is none, and with `--json`, no person can be asked, and only `disposable` and `--yes` count.
- It asks one question after the other, only after every other `conflict` is ruled out; `--show` does not ask, and says that it will be asked.
- Running a node never asks, and a temporary one goes without asking. A node whose actions can only be changed in place is not asked: what it holds stays.

**D-RUN-17 `forget` takes a node and those inside it out of the state**, says what it leaves there, and touches nothing else. It asks like a removal, and like there a node that another one
outside it uses is a `conflict`; the other one is forgotten or changed first. It is the way out when a release that made something can no longer take it away, or does not exist any more.

## 9. Places

**D-PLACE-1 A place is a list of ways inwards from the machine**, each a word with `way`, its key, and whether the node made that place (`made`) or only enters it (D-RUN-6). The machine is the empty list. *Example: a pod in a virtual machine has two.*

**D-PLACE-2 A way is plain data.** The word gets as `argv` the list of arguments that shall run inside, and answers under `command` the list that does it from one place further out. Core asks
from the innermost outwards and starts the last one. *Example: `way: run: {argv: [...string], tty: bool, user: string, command: list.Concat([["podman", "exec", "-i"], [if tty {"-t"}],
[if user != "" {"--user=\(user)"}], [key.name], argv])}`.*
- Of its place, a way knows only its `key`; `tty` says whether it is connected to a terminal. Only the innermost one gets a `user`, everywhere else it is `""`; if a step names one and the way
  has no such field, that is `unmet`.
- It changes nothing, and answers `error` if it cannot do what is asked.
- Its command passes on terminal, streams and exit code, and ends the inner program when it is asked to end, as far as that needs nothing in the place, which may have no shell; so this works through any depth. It asks
  once and waits: core ends the outermost one after `#Limit.end`. Where the engine does not pass this on, a program that is cut short goes on there until the
  place goes; the comment of the word says so.

**D-PLACE-3 Every way but `run` is a word**, a type like that of a value. `run` is the way for programs, and every place has it. *Example: `way: {port: {port: 80}}` connects the streams of a step with
a port, `way: {log: {follow: true}}` shows what the first program of a container writes.* So a way means the same in every plugin.
- Whoever has it or asks for it uses that word. What is asked goes to it as `want`, checked and its defaults filled in by the release that the word with the way uses.
- A place that does not have it is `unmet`, and the error lists those it has.

**D-PLACE-4 Charly is the same everywhere.** It needs its one binary and one folder that it can write to: no service, no root, no other program, and nothing in the places that it enters. Core has no
rule about boxes in boxes.
- In a box, that box is its machine: it has its own nodes and state there, and they go with the box, whatever they hold, because the charly outside does not know them.
- Who runs something there is a person in that box, or its own program, if making things there is what the box is for, such as one that tests other projects; never a word outside for one of its own
  nodes. The box's own program makes nothing there that the project of the box tells it to make, because its plan would hide that. What the author of the box wants to have in it is content and inner nodes (D-WORD-6). A document for the charly in there is a file like any other: this one puts it there, and who is in the box runs it.
- A charly in a box reaches only what the box was given: what a node needs from outside, such as a device or a right, its author writes as a need.
- What a program in a box makes by itself stays in that box. So no box whose own program does something is given what makes things outside, such as the socket of an engine of the machine. One that only waits for steps may have it: a program that a step starts there for an action is that action, and its plan shows it.

**D-PLACE-5 Another computer is a node.** *Example: `remote: {host: …}` answers a place that is entered by `ssh`, and what shall be there is its content and its inner nodes.* The machine as a node of
its own is the same: a word with an empty plan and a place whose way adds nothing.

**D-PLACE-6 The machine has a document too**, `#Document` like any other, whose `project` is `machine`. A person writes it like any other (`-C`).
- What it provides is for every project, and each project can use its nodes as `machine.<node>`: there is one of each for all.
- Its commands work in every project whose own uses do not serve them, also when that project does not load, so that it can be repaired. Where no project is, it is the project.
- On a new machine core writes the one that is packed with the binary, which holds only uses, at the first call, also with `--show`. A newer binary changes nothing in it. Releases that it names and
  the store does not have are taken from the binary if they are packed there.
- As long as the machine's own does not load, the packed one stands in, and charly says so. Then planning a node is `invalid`, because the values of the machine are missing; what is there can still be
  entered, checked and removed.

## 10. Checks

**D-CHECK-1 A check is a word with its value**, like content: `{file: {path: /etc/a, text: a}}`. It passes if all that it is made of fits; a word with `plan` answers `do` there, and if that is empty, the
check is `invalid`, because it would always pass. So each action is also a check, and what was made is checked as it was written.

**D-CHECK-2 `is` is for what a value cannot say.** With it, the word gets only its `key`, and `is` holds limits in CUE for what `read` answers; `{}` asks only that it is there. Everything else is written
as the value.
- If `is` itself is a text, it holds CUE, without imports: `{http: {port: 80}, is: 'status: <400'}`; a text to compare with has quotes of its own there. Written as a structure (`is: {name: web}`), it holds
  values, and each text in it is that text.
- If a field has a limit and `read` did not answer that field, the check does not fit. `is` may also limit what the word declares under `is?`.
- Limits that neither schema can meet are an error. So is `is` beside a field of `want`, or beside a word that has no `read`.
- A word with `plan` and `read` is looked at anew too, and not taken from what was settled (D-PLAN-9).

**D-CHECK-3 How a check looks.**
- `not` passes when it does not fit.
- `within` looks again until it passes, for this long at most: first after `#Limit.again`, then each time after twice as long, up to `#Limit.slowest`; without it the time that the word itself names under `within` counts. With `not` it waits until it fits no more; the time of
  the word itself does not count then.
- `in` looks from another node, which is made first. It has the values of the node to which the check belongs; only those that are `local` are the ones of the content of the other node. So a server is not checked from a
  client that uses it, but the client itself has that check.
- An error of `read` ends the check at once and never passes, also not with `not`.

**D-CHECK-4 The checks of a node pass before anything uses it**: before `build`, before the nodes inside, before those that refer to it. They are looked at in every run (except D-PLAN-5 and D-PLAN-6). If one
fails, the run ends there with `failed`.

**D-CHECK-5 A command can ask for the checks of a node.** It gets the answer of every one that is recorded, which are those of the run that began last, and nothing is made for it. A run that D-RUN-1 refuses has not begun. `within` counts here too.
- A node that was never made is `not_found`; one whose place or node cannot be entered now has not passed, and is `unavailable`.
- Of something built, whose place went when it was done, a check passes as long as the result is there as it was made, because it passed before that was kept.

**D-CHECK-6 `live: true` is for what can only be seen on something that runs.** In a build it is not looked at, and goes along with the result; so it has no `in` there (`#Carry`).

**D-CHECK-7 Something is tested on a copy**: a command runs the node under another name (`as`), with what shall be tested under `include`, and `temporary`.
- Nodes that it uses, also those of the machine, are copied too if an action of theirs has `data`, or they use one that is copied. They are called `<copy>.<node>`, with the whole name, such as
  `test.machine.db`, and their data is new and empty. Anything else that a node provides, such as a folder of the machine, is the real one, and who shall not touch it in a test includes something else in its
  place. The nodes that it uses and that are not copied are the real ones, and are run like for any node.
- Of a used node that stands in others, the outermost is copied, with everything in it. The node that the command names cannot be copied if it stands in another or is a copy itself (`invalid`). A copy of a node that is only entered, such as
  another computer, stands in the same place as that node.
- If another node, or a use that leads to another document, has the name of the copy, or a node inside it the name of one that is copied for it, that is a `conflict`. What the author fixed and only one can have, such as a port, the command sets differently, or it is a `conflict` too. It can set this only for the node that it names; one that is copied with it and fixes such a thing is always a `conflict`.
- The copy keeps what was set and included when it was made. Run by its own name, what is set or included then counts beside that and for that run only, as for every node; making the same copy once more makes it
  what is said then.

**D-CHECK-8 A temporary copy goes when the command that made it ends**, with those that were copied for it, also if the command failed; other nodes that it used stay. A node of a document can be `temporary` only as
a copy.
- Before that, nobody else gets it, except a command that this one runs.
- One that is left because charly was killed, or because taking it away failed, which is then the error of the command, says so in the state, and the next run under its name takes it over. It stays if it is made
  again without `temporary`; `temporary` for one that was made without it is a `conflict`.

## 11. Commands

```cue
package count

// Says how many nodes there are.
word: count: {
	want?: {}
	got:   _
	run: {do: [{all: read: state: {}}], value: len(got.all.value)}
}
```

*Example: a command. Typed as `charly count`, or run by another command with `run: word: count: {}`.*

**D-CMD-1 Core has no command.** It has four options, which stand before the command and hold for each one: `--show`, `--yes`, `--json` and `-C <folder>`, as if charly were called there. Without a command, or with
one that nobody serves, the error (`invalid`) names those that can be typed; those of the machine's document are called by their word too. Where two releases in one document have one word, it is typed as `<use>.<word>`. A word of the project comes before the same one of the machine, which is typed as `machine.<word>` or `machine.<use>.<word>`.

**D-CMD-2 What is typed becomes the `want` of the word, by its schema alone.** *Example: `charly up --fresh web db`; `--` means nothing special.*
- The fields under `typed` come in their order. Only the last one can be a list or a structure (`name=value`); it takes all the rest, options too once its first element is there; so options stand before the names in
  `charly down --data db-data`.
- All others are `--<field> <value>` or `--<field>=<value>`, for a list or a structure as often as needed, for anything else once; one for yes or no is `--<field>`, or `--<field>=false`. Anything deeper cannot be typed, and a word whose
  `want` has no fields gets nothing typed.
- A text stays one if the schema allows a text there; otherwise it is read as a number or as yes or no.
- A file in a field of the command itself is named from the folder where it is typed, and may lie anywhere.
- A command gets the values of the project, then those of the machine; for a node that it names in a field with `refer`, those that the documents plan for it now, also if it was never made: only a step in its place
  is then `unavailable`.

**D-CMD-3 A command can do exactly what the steps can do**, so everybody can write one that does what those of charly do. It does not judge which nodes can do something: it asks each one. *Example: to stop a node it
runs it with `set: {state: "stopped"}`, for whichever word has that field. Nodes that it uses are run too, so of several that use each other the user is stopped first, and one that somebody had stopped is started for it.*
- It is `invalid` if the word of the node has no such field or the schema refuses the value, or if that node's value is a text and has no fields; a refusal by the word itself has the code that the word chose.
- A step with `plan` asks without changing anything, and compares the documents with what is recorded, not with the things themselves. To tell a refusal from an error in the document, a command plans without `set`
  first.

**D-CMD-4 A command changes nothing itself.** Everything happens by running a node, also one that it writes (D-CMD-10), or by taking one away, but for documents and the store (D-CMD-8, D-STATE-4). *Example: publishing an
image is an action, with the name in the registry as its key.*
- What the programs that it starts make is seen by nobody else and gone when they end, such as a file to help themselves (D-STEP-5), and never a thing of its own, such as a container, which is a temporary node. What
  was there before it they do not change, stop or take away, also not for a moment.
- The exception is what a person does by hand (D-CHARLY-2): a step with `attach` that does what the person types or sends, in a node which that person named when typing, or where secrets are kept (D-SECRET-1). It is for
  looking, and for what stays that person's own: no document, plugin or description tells somebody to make with it what a node needs. *Examples: a shell; copying a file of that person into a node; giving a password to a
  keyring.*

**D-CMD-5 `--show` shows what any command would do and changes nothing**, neither the state nor what is in the store. Only what was settled and fetched for it is kept, and the first document of a new machine (D-PLACE-6).
- It shows for a node each action, whether it is new, as wanted, different or goes, and the programs that it would start; for a program its arguments, place, user and `stdin`, a secret as its mark; for a document its new text; for `forget` and `store` what
  would go.
- It compares each step with what is there now, not with what the shown steps before it would have changed. It reads what can be read, as a run does, and ends with the same `conflict`; the checks of a node are not looked
  at. Where nobody can look yet, it compares with what is recorded, and says so.
- Steps with `read` are done, except in a place that is not there yet: those are shown. One with `plan` is answered and shows nothing. What another command answered is known, as far as it did not depend on something that
  was only shown.
- If something depends on the answer of a step that was only shown, it says so; the rest of that entry is not shown, and what comes after it is.
- What a step says is said, and all that is shown counts as said, so no value is printed (D-CMD-6).

**D-CMD-6 What is said goes to the output, line by line.** Said is what steps say, and of a run of a node the lines about nodes, checks and what became of each action (D-RUN-3). Everything else that this text lets charly say, such as that it waits, that
the packed document stands in, or which nodes are left, goes to the error output, also with `--json`.
- A command that finds something out gives it as `value`, also beside an `rc`. Core prints it only if nothing was written to the output, by a program with `attach` either. A text is printed as it is, everything else as CUE, and one line break is added where none is at the end.
- `--json` prints only the whole answer, in the shape `#Answer`, the one that a step gets, with an `rc` of 0 if the command says none. What was said, also about actions, stands in `out`, and an error under `error` beside it.

**D-CMD-7 Charly ends with 0, with the `rc` that the command answers**, 0 to 255 (another one is `plugin`), or with 1 after an error, which it writes to the error output, with `--json` only into its answer. An `rc` alone is no error, and nothing is written for it.

**D-CMD-8 A command writes a document only as a value** with `run: document`, which names it as `read: document` does. Core writes the differences into the text: order and comments stay at everything that is still there, also under another name; what goes takes its comments with it. Core says which document it changed.
- If the document was changed since it was read, or would not load with what it uses (D-DOCUMENT-16), nothing is written; so what it uses is written first.
- With the name and the digest `""` it creates `charly.yml` in the folder where charly was called, the document of a new project, whatever stands further out; if that file is there, it is a `conflict`.
- Any other new document is an action like every file (`file`, with the text as its value), made before the one that uses it is written.
- The steps after it see the document as it is then. The command itself, and the name of the project, stay as they were at its start.

**D-CMD-9 Migration is a command like any other.** *Example: it runs a word of the new release, `<release>#<word>`, that gets the document and answers the new one.* A document can be read as a value also when it does not load; one
that is no YAML makes the step `invalid`; one that is used and does not exist is left out of the answer, so a command can repair that use too.

**D-CMD-10 A command can write a node that no document has** (`body`), beside those of the project, with a name without a dot; for a node that a document has, that is an error.
- The words in it are those that the plugin serves or uses, and each other one is written `<release>#<word>`; names of nodes are those of the project.
- It is then a node like any other of the project's own document, with its `default` and `provide`: the state holds it, and it can be run again by its name.
- If a document gets a node of that name later, that one counts from its next run on, and what the command wrote is dropped; what was made for the node stays its own. The same holds for another `body` under that name.

## 12. What is kept

**D-STATE-1 Core keeps three things.** Everything else is seen by reading it.
- The **state**: one entry in the shape `#State` for each node that was run, also one without any action, by project, and by `machine` for those of the machine's document.
- What was **settled**: the meaning of names (D-PLAN-9), the digest of releases and the folder of each project.
- The **store**: bytes under their digest.

**D-STATE-2 The state of a node lies on the machine of the outermost way of its place (D-PLACE-1)**: here, or on the other machine when that way only enters it (`made` is not true); never in a place that charly made, which goes with it. A machine that cannot be reached makes its nodes `unavailable`, never absent.
- On another machine the state lies in that user's folder for state there. That machine needs no charly, only a shell and that folder. Two people who enter it as the same user share the state, and their charlys hold its locks one at a time (D-RUN-10); another user has a state of their own. A charly reads only its own user's state there: what another's made is somebody else's, as what somebody made by hand is (D-RUN-14).
- A charly learns of such a place when it plans a node of the document there, and keeps it with what was settled here; what a name means there is settled there too.
- To a charly with another state, what is in it is somebody else's; so if a state is lost, what it named is only taken away by hand.
- A project that gets another name leaves its nodes under the old one, where a document with that name reaches them.
- An entry with something in it that this core does not know was written by a newer one, and is a `conflict` for every command that reads the state.

**D-STATE-3 Where it lies.** State, settled and store lie in the user's folder for state, `~/.local/state/charly`, and the machine's document in the one for configuration, `~/.config/charly/charly.yml`, or where the XDG variables
lead; or all in the one folder that `CHARLY_HOME` names. Only the user who runs charly can open them. Each file is there whole or as it was before, whenever charly is killed.
- Where the state lies on another machine (D-STATE-2), it lies in that folder there too. It is read and written through the way, with a shell; a lock there is let go when the connection ends.

**D-STATE-4 A command cleans the store by saying what it shall still hold** (`run: store: keep`). What the state of any project names stays all the same, releases too, and while another command runs, that is a `conflict`.

## 13. Errors

**D-ERR-1 An error has one of the codes of `#Code`, and a sentence that says what is wrong**, with what, and in which word and step. What a failed program wrote is in the sentence, except for a secret (D-SECRET-1, D-SECRET-4). An error is passed on as it is.
- Core gives the code for what it finds itself. Where a rule calls something an error and names no code, it is `invalid` if the author of a document or somebody typing did it, and `plugin` if a plugin did.
- What a plan or a step hands to another word may come from either: if that word's schema refuses it, that is `invalid`, and the sentence names the word that refused it and the one that planned it. No word has to check for another
  one.
- A word refuses something by answering `error`, with a code of its own choice, except `plugin` and `internal`, which only core says. If it does so before its first step, nothing is recorded.

**D-ERR-2 Nothing is tried again, replaced or left out in silence.** Charly tries no step again, and no entry does it either, be it with a loop in a shell or an option of a program; that a program waits until another one lets go of a
lock is no trying again. A person may. Only what a `read` answers is looked at again, also that something is not there, within the time that a word or a check names under `within`.

## 14. Where something new belongs

| You want | You write |
|---|---|
| something to be made or changed | a word with `read` and `run` |
| something made of other words | a word with `plan` |
| content that others include | a node whose word has an empty plan |
| something that others can stand in | a word whose `plan` answers `place`, one with `way`, and an action with `inside` that makes it |
| another way into it, such as for its log | a word without verbs, whose schema says what can be asked, and its name under `way` |
| another way to do the same, such as another engine for pods | a word that takes the same fields (D-WORD-13), and a value that names it (D-VALUE-9) |
| another source of something, such as of secrets | a word whose plan provides values of the type that others already take; for a secret, the `key` of that type is the program that prints it |
| a resource, a right | a type; the words that can use it take it |
| the address of another node, or anything else that is known only once it is planned | a type that the plan of that node's word provides, and a field with `refer` in the word that needs it, which names the node |
| something only one may have | a word with the thing as `key` and the holder under `want` |
| something that several share up to a limit | a word that declares `other` |
| something built | a word whose `plan` answers `build` and `provide` |
| something to look at in a check | a word with `read` |
| a command, a report, a workflow, a server | a word with `run` |
| real code | a program in a node of the release, and a word that runs it (D-PLUGIN-7, D-PLUGIN-10) |
| a new form of a document | a new release, and a word that turns the old one into it |

Core changes for none of them.

## 15. How this text is used

**D-TEXT-1 This text comes first.** It is changed, by itself, before any code that needs the change. While such a change is open, the code that it concerns stops. Only code that tries a change and is published nowhere may come before (D-CHARLY-5).

**D-TEXT-2 A rule is stated once**, first and in one sentence, then its conditions. It is cited by its ID, which is never used for another rule. A change first looks for a rule that can say it too.

**D-TEXT-3 `DESIGN.cue` is the contract that core uses, not a copy of it.** The Go types are generated from it by CUE's own tool, and the constants for its closed lists by a small one of ours, except where a comment there says that a
shape has none.
- They lose nothing that was answered, such as `rc: 0` or an empty `out`. Only `null` they cannot tell from nothing, and maps lose the order of fields, which counts for content, for inner nodes and for the keys of builds. So core keeps
  answers and nodes as CUE, and hands them on as CUE; the entries of a word are never turned into Go types, but asked as CUE.
- Every example in this text is run with the plugins that it names, and not by the tests of core.

**D-TEXT-4 A plugin serves one word that somebody writes in a document, one command, or one type of value that several plugins share**, with the types, actions and commands that belong to it. It is named after that word, with `-` instead of `_`, and so is its repository.
