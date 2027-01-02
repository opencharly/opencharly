// The contract: every shape that the core, specs, plugins and documents exchange. CUE v0.18.1.
//
// Everything is written in one form: the word, which one, and how.
//
//	file: {"/etc/motd": {text: "hello"}}
//	package: [jq, curl]
//
// The core knows no word. What it does with one follows from the fields below.
package design

import (
	"strings"
	"struct"
)

// ---------------------------------------------------------------- repositories

// A spec says what something is. It is the file spec.cue of a repository spec-<name>, says design.#Spec, and does nothing: a word in it cannot have
// plan, read, run or way.
#Spec: {
	// its words, each by the name that people write. Every word that somebody writes or types is defined in a spec, and in one only
	word!: {[string]: #Shape} & struct.MinFields(1)
	// things that other documents can use. proof holds the tests that every implementation must pass
	thing?: #Written
}

// The shape of a word. A field that names something else says what it names, so that a name that leads nowhere is found before anything starts:
//
//	thing!: string   @refer(thing)    // a thing, seen from where it is written
//	key:    string   @refer(endpoint) // a value of this type, or a word of this name, in the same thing or in one that it uses
//
//	source?: string  @refer(project)  // a file of the project (D-DOCUMENT-12). Its provider gets {path, digest, mode}
//
// A field with @rest() takes what somebody types behind --, as it is.
#Shape: close({
	key?:  _ // which one it is
	want?: _ // what people and plugins write
	give?: _ // what an implementation returns. If it has the field text, ${<word>.<key>} stands for it in every text
	// what a person agrees to, in their own terms, before this changes a computer that charly did not create. They are asked without it too
	agree?: string
	// it says what a thing is, and creates it. A thing has one such word at most. The plugin declares beside
	create?: true
	// it fetches releases. The core asks this word for everything that stands under use, and knows it by this field alone. Its key is the
	// source, and its answer #Release
	fetch?: true
})

// A release that is here.
#Release: {
	release!: string // its full name and version
	folder!:  string // where it is on this computer
	digest!:  =~"^sha256:[0-9a-f]{64}$"
}

// A plugin says how something is done. It is the file plugin.cue of a repository plugin-<name>, and says design.#Plugin, with other CUE files beside it if needed.
// It knows other plugins only through specs: its charly.yml names every spec that it implements or uses, and its CUE code imports only specs
// and this contract.
#Plugin: {
	word!:  {[string]: #Word} & struct.MinFields(1)
	thing?: #Written
	// environment variables that would redirect its programs to another computer. They are removed
	unset?: [...string]
	...
}

// Where a release comes from: a registry, git or a folder. What stands in front tells which one.
#Source:   #Registry | #Git | #Folder
#Registry: =~"^(([a-z0-9-]+\\.)+[a-z]+(:[0-9]+)?/|localhost(:[0-9]+)?/)?[a-z0-9-]+/[a-z0-9._-]+(:[A-Za-z0-9._-]+)?(@sha256:[0-9a-f]{64})?$"
#Git:      =~"^@([a-z0-9-]+\\.)+[a-z]+(:[0-9]+)?/[^:@ ]+(:[^:@ ]+)?$"
#Folder:   =~"^(/|\\.\\.?/|~/)[^ ]*$"
#Name:     =~"^[a-z][a-z0-9]*(-[a-z0-9]+)*$"

// What the core itself reads at the top of a document. Everything else there are words and things.
#Document: {
	// one sentence that says what this is for. Whoever explains it shows this sentence
	description?: string
	// what comes from elsewhere: a name for it in this document, and its source. Several sources are tried in order
	use?: [#Name]: #Source | [#Source, ...#Source]
	// what others get: a thing in this document, by its name, or values
	provide?: #Name | #Written
	// which plugin does the work for a spec, by its name under use. The first one that can is used
	by?: [string]: #Name | [#Name, ...#Name]
	...
}

// Words as they are written. Nothing behind a name means its defaults, a list of names means each with its defaults, and a single name needs
// no list: jq is [jq] is {jq: {}}.
#Written: [string]: _

// What stands behind check in a thing, and in the tests of a spec: a sentence, and the words that prove it, in their order. Beside each word
// may stand the fields of #Every.
#Check: [string]: #Written | [#Written, ...#Written]

// Values by type and name: {gpu: {nvidia: {memory: "8Gi"}}}.
#Value: [string]: [string]: _

// A place inside a value, such as a JSON file: status.n, item[0].name, metadata."example.org/owner". A name with any other sign than letters,
// digits, _ and - stands in quotes. In an INI file the section comes first.
#Path: =~#"^([A-Za-z0-9_-]+|"[^"]+"|\[[0-9]+\])(\.[A-Za-z0-9_-]+|\."[^"]+"|\[[0-9]+\])*$"#

// A text as one word for a shell.
#Quoted: {text!: string, out: "'" + strings.Replace(text, "'", #"'\''"#, -1) + "'"}

#Time: (=~"^([0-9]+(ms|s|m|h))+$" & =~"[1-9]") | error("write a time as 90s, 5m or 1h30m")
#Size: =~"^[0-9]+(Ki|Mi|Gi|Ti)$" | error("write a size as 512Mi or 4Gi")

// ---------------------------------------------------------------- words

// A word of a plugin.
#Word: {
	// what people write. In a word that implements a spec, want only names the options it supports: {option?: _}
	key?:  _
	want?: _

	// what the core fills in, if the word declares it: got: _
	id?:     string     // the name of the thing it is in, unique on this computer
	folder?: string     // the folder in which a command was typed
	below?:  [...#Item] // the words written below this one
	beside?: [...#Item] // the other words of the thing. A word that declares this one creates the thing
	given?:  #Value     // the values of the types listed in take
	origin?: #About     // for the word of a value: the thing that offers it, if that is not the thing in which it is used
	got?: [string]: #Got // the answers to its items, by their names
	is?:    _               // the answer of its own read
	was?:   _               // what was wanted before
	again?: true | "newest" // do it once more, although nothing differs: restart it, or update it
	batch?: [...]           // the keys of this word that come next. They may be done together

	// what it is
	take?:   [...string]   // the types of values it uses
	base?:   string        // the field that names what this thing is built on. Settings there also count here
	data?:   true | string // it holds data that cannot be recreated. A text says what to do if it is lost
	remote?: true          // it gets something from elsewhere. If that cannot be reached, the next source is tried
	unique?: true          // it exists once on this computer, such as a graphics card. Tests borrow the real one
	// it is allowed only in things that charly created, never on a person's own computer. A text: the error message
	created_only?: true | string
	inherit?:      false  // it describes this thing alone, and does not apply to things that use it
	substitute?:   true   // ${<key>} stands for it in all texts, without its type
	displace?:     true   // it sets aside what somebody else put in its place. Otherwise that is refused
	confidential?: true   // its output is only for the person who typed the command
	agree?:        string // what a person agrees to, in their own terms, before this changes a computer that charly did not create. They are asked without it too
	within?:       #Time  // how long it may take until it is as wanted

	// what it answers. A word with run but without read is a command
	plan?: #Answer // what is this made of? Starts nothing
	read?: #Answer // how is it now? Changes nothing
	run?:  #Answer // make it so. Asked only if something differs
	way?:  #Answer // how does a program get inside?
}

// The answer to one of these questions.
#Answer: {
	// what to do: a list of steps, one after the other. The items of one step run at the same time
	do?: [...{[string]: #Item}]

	// of plan
	set?:     #Value   // values of this thing
	provide?: #Written // values for other things
	need?:    #Written // must exist, or nothing starts
	use?:     #Written // is used if it exists. The name of a thing means that thing
	by?: [string]: #Name | [#Name, ...#Name] // which plugin does the work for a spec here, as the document names it. The first one that can is used
	default?:    #Written // applies unless something nearer says otherwise
	disposable?: bool     // it may be removed without asking
	place?:      #Way     // how to get inside
	created?:    bool     // charly created this place, so everything in it may be changed

	// of read
	is?:       _      // how it is, in the fields of want. Missing: it does not exist
	identity?: string // recognizes the very thing that charly created, such as its number

	// of run
	value?:    _      // the answer of a command
	exit?:     int    // the exit code of a command. Missing: 0
	lose?:     string // what would be lost for good. A person must agree first
	agree?:    string // what a person must agree to first
	recreate?: true   // the place is created anew, and its contents are lost

	error?: string // it refuses, and why
}

// ---------------------------------------------------------------- work

// The fields that every word accepts, wherever it is written. The core handles them, and no word defines them.
#Every: {
	present?:     false  // it shall not exist
	description?: string // what it is for. Shown if it is missing
	within?:      #Time  // how long it may take until it is true
	here?:        true   // on the computer where charly was called
	priority?:    int    // if two want the same thing differently, the higher one wins
}

// One piece of work: exactly one of the first group. The other fields add to it.
#Item: #Work & matchN(1, [{word!: _, ...}, {program!: _, ...}, {thing!: _, ...}, {about!: _, ...}, {record!: _, ...}, {fetch!: _, ...}, {unpack!: _, ...}, {lock!: _, ...}, {say!: _, ...}])
#Work: {
	#Every...

	word?:    #Written            // these words. <plugin>.<word> names a word of that plugin
	program?: [string, ...string] // start this program
	// how a thing shall be: {web: {state: "stopped"}}. {}: as its document says now. null: removed.
	// For a thing that exists, this is applied to what its record says, so its document is not needed
	thing?: [string]: null | {...}
	about?:  string                // what is known about a thing, a word or a release, without creating anything. Answer: #About
	detail?: [..."plan" | "serve"] // with about: what takes longer to find out, and is answered only on request
	record?: true | string         // what charly recorded about one thing, or about all of them. Answer: [string]: #Record
	fetch?:  #Fetch                // one request to an address
	unpack?: {file!: string, to!: string}
	lock?:   string                // nobody else continues with this file until this word is finished
	say?:    string                // a line for the person who typed the command

	// with word
	look?: true   // only check it, and change nothing
	why?:  string // what this check is for, as a sentence

	// with program
	stdin?:   string | #Feed
	exit?:    [...int] | "any" // the exit codes that are not an error. Missing: 0. any: an error is an answer
	timeout?: #Time
	// it goes on while everything after it is done, and is stopped then. A text: the rest begins when the program has printed this
	meanwhile?:    true | string
	attach?:       true   // connect it to the terminal of the person
	network?:      true   // run it on this computer, but in the network of the thing
	box?:          string // run it in this box of the plugin, as a program that the plugin brings
	confidential?: true   // its error output may contain a secret, so it is not shown

	// with thing
	with?:      #Written        // words that override the document
	again?:     true | "newest" // restart it, or update it
	temporary?: true            // it exists only during this call
	data?:      true            // with null: remove its data too
	forget?:    true            // with null: remove only the record
	filter?:    string          // with look: only the checks that contain this text

	// where it happens. Missing: where the word is written
	in?:      #Place
	outside?: true // where the thing itself is, not inside it

	agree?:   string // what a person must agree to before this changes a computer that charly did not create. The core fills it in
	always?:  true   // do it even if something before it failed
	release?: string // the release whose word this is. The core fills it in
}

// A request to this address. Its answer is written to this file.
#Fetch: {
	url!: =~"^(https?|file)://"
	to!:  string
	header?: [string]: string
	login?:  [string, ...string] // a program that prints the authorization. It is sent only to this host
	resume?: true                // the file already holds the beginning
}

// A program whose output another program reads. Nobody else sees it.
#Feed: {program!: [string, ...string], in?: #Place, box?: string}

// The way to a place, from the outside in: the names of things, or words with a way.
#Place: [...string | #Way]
#Way:   {word!: #Written, release?: string}

// What a word is asked for its way.
#Through: {
	argv!:    [...string]
	attach?:  bool
	network?: bool
	box?:     #Value
}

// ---------------------------------------------------------------- answers

// The answer to an item.
#Got: {
	exit?:  int
	out?:   string
	err?:   string
	value?: _
	header?: [string]: string
	error?: string
	lack?:  [...string] // it failed only because these are missing
}

// The result of a check.
#Look: {
	thing!: string
	why!:   string
	look!:  string
	true!:  bool
	error?: string
	lack?:  [...string]
}

// What is known about a thing or a release.
#About: {
	from!: string // the release or the file it comes from
	line!: [string]: {from!: [...string], doc?: string} // what stands under use at its top, and the comments there
	id?:         string      // its name in the records
	by?:         string      // the word that creates it
	place?:      bool        // one can get inside while it is running
	disposable?: bool
	word!:       #Written    // everything that applies to it
	set?:        #Value
	provide?:    #Value
	thing?:      [...string] // the things in it
	use?:        [...string] // the things it uses or is built on
	serve?: [string]: #Served                              // the words that its release brings
	wrong?: [string]: {error!: string, lack?: [...string]} // the things in it that cannot be planned
}

// What is known about a word.
#Served: {
	doc!:          string
	release!:      string
	command!:      bool
	key?:          string      // as CUE
	want?:         string
	schema?:       {...}       // the same as JSON Schema
	take?:         [...string]
	spec?:         string      // the spec it implements
	by?:           [...string] // of a spec: the plugins that implement it
	confidential?: true
	error?:        string
}

// ---------------------------------------------------------------- records

// What charly records about a thing: everything needed to change or remove it later.
#Record: {
	thing!:      string // its name in its document
	file!:       string // that document
	project!:    string // the project from which it was created
	disposable!: bool
	temporary?:  string // the call it belongs to
	unwritten?:  true   // it is in no document: a command created it
	id?:         string // its name, unique on this computer
	source?:     string // which of several sources was used

	by!:     #Item      // the word that created it
	beside!: [...#Item] // the other words of the thing
	given!:  #Value     // the values it was given
	with?:   #Written   // what was changed since, by a command
	chosen!: [string]: string // which plugin implemented which spec
	line!: [string]:   string // the releases that took part
	use!: [string]:    string // the things it uses, and the version of their plan

	place?:   #Way
	created?: bool
	set?:     #Value
	provide?: #Value

	item!:   [...#Done] // its plan, and how far it got
	digest?: string     // the version of this plan. Missing: not finished
	before?: string     // and the version before it
}

// A piece of work in a record.
#Done: {
	#Work...
	id!:       string
	status!:   "begun" | "created" | "found" | "kept" // found: it was there before; kept: it holds data, and its thing is gone
	identity?: string
	was?:      _                                      // what was there before
	existed?:  true                                   // it replaced something of somebody else, and stays when it is no longer wanted
	obsolete?: string                                 // no longer wanted. It belongs to this earlier plan, and is removed when nothing depends on it
}
