// DESIGN.cue — the contract and schema of DESIGN.md, CUE v0.18.1. Core checks everything that crosses it against these shapes and knows nothing else about any plugin.
// What the shapes mean and what happens stands in DESIGN.md. It is written in the CUE language v0.18.1.
// What depends on which words there are cannot be said here, so core checks that: whether a word exists, whether its value fits
// it, and that a node, an element of content and a check have exactly one.
// @go(…) is for the generated Go only: a name, a type, a pointer, or - where there shall be no Go type. It means nothing else.
package charly

import "struct"

// Limits that core keeps by itself: how long a program may take that names no time, how long one that is asked to end may
// take for it, how often is looked again where something is waited for, and how many bytes a secret has at least.
#Limit: {program: "10m", end: "5s", again: "200ms", slowest: "10s", secret: 8} @go(-)

// The name of a plugin: where it lies, and what it is called, such as ghcr.io/opencharly/pod or oc/pod. The first part is a
// registry if it has a dot or a port, or is localhost; otherwise the plugin lies in ghcr.io, and oc/pod and ghcr.io/oc/pod are one.
#PluginName: =~"^\(_plugin)$"
_plugin:     "(([a-z0-9-]+([.][a-z0-9-]+)+(:[0-9]+)?|[a-z0-9-]+:[0-9]+|localhost)/([a-z0-9-]+/)*|([a-z0-9-]+/)+)[a-z][a-z0-9]*(-[a-z0-9]+)*"

// A release of a plugin: its name and its version, such as ghcr.io/opencharly/pod@v0.2026365.1200. Where a release is recorded, a folder that stands
// in for one can stand too, as <name>@<path>, so those fields are plain texts.
#Release: =~"^\(_plugin)@v[0-9]+([.+-][0-9A-Za-z]+)*$"

// What a use of a document names: a release, or another document by its path, which never leads out of the folder.
#Import: #Release | (=~"^[.]/." & !~"(^|/)[.][.](/|$)")

// The digest of some bytes: their SHA-256.
#Digest: =~"^[0-9a-f]{64}$"

// What stands for a secret wherever it is written down: its type, its name and a hash. A text in such brackets that has not this form is a text.
#Mark: =~"^\(_mark)$"
_mark: "⟦[a-z0-9_]+ [^ ⟦⟧]+ [0-9a-f]{16}⟧"

// A name of a node or a use.
#NodeName: #Name & !="machine"

// A name of a value: a text without spaces, line breaks and the brackets of a mark.
#ValueName: =~"^[^\\s⟦⟧]+$" & !="nearest"

// A name of a node or a project. Core joins such names with -- , so none has it inside.
#Name: =~"^[a-z][a-z0-9]*(-[a-z0-9]+)*$"

// A name of a word.
#WordName: =~"^[a-z][a-z0-9]*(_[a-z0-9]+)*$"

// A size, such as 512Mi or 8Gi.
#Size: =~"^[0-9]+(Ki|Mi|Gi|Ti)$"

// A time, such as 10s or 1h30m.
#Time: =~"^([0-9]+(ms|s|m|h))+$"

// One word with its value.
#One: {[string]: _} & struct.MinFields(1) & struct.MaxFields(1) @go(-)

// Everything core knows about a plugin.
#Plugin: {
	use?:    {[#NodeName]: #Release} @go(,type=map[string]string) // other releases whose words it uses, under names chosen here
	word?:   {[#WordName]: #Word}    @go(,type=map[string]any)    // the words that it serves; the comment on each says what it is and does
	node?:   {[#NodeName]: #Node}    @go(,type=map[string]Node)   // its nodes, written like those of a document
}

// A word is one piece of CUE. The first part says what may be written, the last part what it answers.
#Word: {
	@go(-)
	key?:  _ // which one it is; every word with read has it
	want?: _ // how it shall be; for run absent only when it shall be gone, for a check with is not there at all; of a word that has only read, what it answers

	// What core gives it. An entry declares what it uses, for example got: _ ; what it does not declare it does not get. What can be absent is declared with ?, so is?: _ and want?: …; with is: _ the question is == _|_ would never be true
	is?: _ // to plan and run: what read answered; absent, when it is not there. Fields that want has not are named here, such as is?: {id!: string, ...}, with ... because those of want come too; what is not named is an error, and _ names none
	got?: [string]: #Answer // what the steps answered, by their names
	node?: string // to plan: the name of the node, which no other node in this state has: letters, digits, - and _
	given?: [string]: [string]: #Given // to plan, read and run: the values that the word takes, and only those, by type and name, with {} for a type that is asked for and has none; the nearest one has the name nearest
	content?: [...{word: string, release: string, digest?: string, key?: _, want?: _, given?: [string]: [string]: #Given}] // to plan: the actions inside the node, in their order, for the key of what is built; release: that of the word; digest: of what is in it, where it is a folder; given: what it is given, without place
	carry?:   #Carry                                                                                                       // to plan: what goes along with what is built here
	other?:   [...{key?: _, want?: _}]                                                                                     // to run: always there, as a list: each other thing of the same word in the same place, as this run wants it, otherwise as it is recorded; what goes counts as long as it is there
	holds?:   bool                                                                                                         // to run: always there; true when what is there must stay: it is data or holds some, a node that is not run now stands in it, or somebody else made it. The word then keeps that, or refuses. A word with data or inside that does not ask for it is not run on such a thing

	begun?: bool // to run: always there; true when it was run on this thing before and cut short, so what is there may be half done, or something was left beside it. A word that asks for it is then also run when the thing shall go and is not there

	take?: [string]:  "asked" | "nearest" | [string, ...string] // values it is given, by type: those that the node asks for under need, or that a field with refer in the value of this word names; the nearest one of any name; or these names
	refer?: [string]: #Refer                                    // fields of key or want that name something else
	typed?:  [...string]   // fields that are typed without their name, in this order
	within?: #Time         // how long it may take until it is as wanted: after run, and in a check that names no time
	data:    *false | bool // it is there to keep something that no action made, such as a volume: it goes only when that is asked for
	inside:  *false | bool // it makes a place, a box: an inside that is closed off from the place where it stands, and goes with it, also what its programs wrote in it
	outside: *false | bool // stands elsewhere, or its run works in another place: it is undone also when its place goes
	sealed:  *false | bool // its value is never shown or recorded; is of its read is that text, and it has no want
	local:   *false | bool // its value is about the inside of something, and goes no further in; who gets it depends on who provides it (D-VALUE-4)

	// What it answers. With error it refuses, and nothing more is done: error: {code: "conflict", message: "…"}
	plan?: #Plan                                                                                                                                                                                                         // what it is made of
	read?: {do?: [...#One & {[string]: #Look}] @go(,type=[]map[string]Look), is?: _, error?: #Refusal @go(,type=*Error)}                                                                                                 // is not given want
	run?:  {do?: [...#One & {[string]: #Step & matchN(1, [{say!: _}, {plan!: _}, {read!: _}, {run!: _}]) & #sorts}] @go(,type=[]map[string]Step), value?: _, rc?: int & >=0 & <=255, error?: #Refusal @go(,type=*Error)} // value and rc: only of a command: what it found out, and what it ends with
	way?:  {run!: #Way, [!="run"]: #Way}                                                                                                                                                                                 // the ways in: run, for a program; every other one has the name of a word, a type whose value says what is asked of it
}

// What an entry may have together. Core puts in its name and what it has: true for each field that is there, and for each property that is true.
#Has: {
	@go(-)
	name!:    string
	key!:     bool
	want!:    bool
	plan!:    bool
	read!:    bool
	run!:     bool
	way!:     bool
	data!:    bool
	inside!:  bool
	outside!: bool
	sealed!:  bool
	local!:   bool
	other!:   bool
	holds!:   bool
	begun!:   bool
	within!:  bool
	typed!:   bool
	take!:    bool
	refer!:   bool
	names!:   bool // refer has a field with value
	// the keys of #Node and #Check, and run; all are fixed for good
	let taken = "^(include|description|need|provide|check|adopt|disposable|node|is|not|live|within|in|run)$"
	let refused = {
		"a word that is written cannot be called like a field of every node or check": name =~ taken && !(run && !read)
		"a word says at least one thing":                                              !(key || want || plan || read || run || way)
		"a word with way does not say how its inside shall be":                        way && want
		"only a word with read and run can ask for other, holds or begun":             (other || holds || begun) && !(read && run)
		"a word with way says under key which place it is":                             way && !key
		"a word with way is only a place":                                             way && (plan || read || run)
		"a way and a sealed type get nothing but their key":                           (way || sealed) && (take || refer)
		"only a word with read says within which time it is as wanted":                within && !read
		"only a command is typed":                                                     typed && !(run && !read)
		"a word with run has no plan":                                                 run && plan
		"a word with read says under key which thing it is":                           read && !key
		"only a word with read or way says under key which thing it is":               key && !(read || way)
		"a word that has only read says under want what it answers":                   read && !run && !plan && !sealed && !want
		"a word with read and run says under want how the thing shall be":             read && run && !want
		"only a word with read and run can have data, inside or outside":              (data || inside || outside) && !(read && run)
		"a word with plan, run or way cannot be local":                                local && (plan || run || way)
		"only the type of a value with read can be sealed":                            sealed && (plan || run || way || !read)
		"a word without plan, read or run takes nothing":                              take && !(plan || read || run)
		"what only is the type of a value names no node":                              names && !(plan || read || run)
		"a word that makes a place keeps nothing beyond it":                           data && inside
		"a sealed type has no want, because an author would write the secret there":   sealed && want
	}
	for why, is in refused if is {(why): error(why)}
}

// name: what its provider calls it, and always nearest for the nearest one; value: in the shape of its type, for a secret its mark; with: what the field that names it says beside it; place: where it stands, for in; {} where the word stands itself (not [], which is the machine); missing only in content, where it does not matter
#Given: {name: string, value: _, with?: _, place?: _}

// What a field names. value: a node that provides one value of this type; file: a file; folder: a folder with all in it, as a tar file; word: any one, or one that
// accepts this sample as its value
#Refer: {value: string} | {file: true} | {folder: true} | {word: true | {...}}
#Plan: {
	do?:      [...#One]                   @go(,type=[]map[string]any)          // makes it, where the node stands
	build?:   [...#One]                   @go(,type=[]map[string]any)          // done once the content is there and the checks have passed; then what do made is taken away. A word that has this builds something
	place?:   #One                        @go(,type=map[string]any)            // where the inside is
	provide?: {[string]: [#ValueName]: _} @go(,type=map[string]map[string]any) // values, by type and name
	closed?:  true                                                             // instead of place: nobody can get in for now: what is inside stays as it was recorded
	carry?:   #Carry                                                           // what came along with something that was built elsewhere; core trusts none of it
	error?:   #Refusal                    @go(,type=*Error)                    // it cannot be made like this
	if closed != _|_ {place?: _|_, build?: _|_}
}

// A way in. Core gives run what shall run inside, as argv, and every other way what is asked of it, as want; tty, always there, true when
// input and output both are a terminal; and user, always there, "" when the step names none and in every place but the innermost one. A way
// that has no field user cannot change it, so a step that names one is unmet there. The word answers command, the arguments that do it from one
// place further out, or error, when this way cannot do it.
#Way: {argv?: [...string], want?: _, tty?: bool, user?: string, command?: [...string], error?: #Refusal @go(,type=*Error)}

// What a step answered.
#Answer: {
	rc?:     int     @go(,optional=nillable)             // what the program or the command ended with, 0 if a command says nothing; 127 for one that the machine does not have; missing if nothing was started, and when a command ends with an error; after a signal 128 and its number, as a shell counts
	out?:    string  @go(,optional=nillable)             // exactly what was written to the output, also the last line break; missing when that was no text, which is what is valid UTF-8, and with attach, each or store
	err?:    string  @go(,optional=nillable)             // what a program wrote to the error output, always as a text; missing with attach; a command has none
	stored?: #Digest @go(,type=string,optional=nillable) // the digest of the output in the store, with store: true; then there is no out
	value?:  _       @go(,optional=nillable)             // what a word or core answered; core hands it on as CUE, because Go cannot tell null from nothing
	error?:  #Error  @go(,optional=nillable)             // with try: true, also beside an rc that was not expected, and in what --json prints; core sets the code, and it is not checked again
}

// code: which kind of error it is, for whoever acts on it; message: one sentence that says what is wrong and with what.
#Error: {code!: #Code, message!: string}

// What a word can answer instead: it refuses. The codes plugin and internal are said by core alone.
#Refusal: #Error & {code!: !="plugin" & !="internal"} @go(-)

// A step of the entry read.
#Look: {
	read!: [string, ...string] | {way!: #One} @go(,type=any) // a program that changes nothing, or what another way of the place under in gives
	#how...
	in?: #Place | {}
}

// A step: one of say, plan, read and run.
#Step: {
	say?:  string                                     // a line for who typed the command
	plan?: *#NodeRun | #NodeGone       @go(,type=any) // the value is the list of #State that it would have; what would go stands first in act, as leaving
	read?: [string, ...string] | #Read                // a program that changes nothing, or something that core has or can reach
	run?:  [string, ...string] | #Run                 // a program, or something that core does
	#how...
	attach?: bool                                      // connected to who typed the command; without it what is said comes back as out
	each?:   #One            @go(,type=map[string]any) // a word that gets every line as if it were typed after it; its value goes back as a line, its rc ends the command. What it says is said by the command that has this step; the step itself has no out
	beside?: "wait" | "stop"                           // the next steps do not wait for it; at the end the command waits for it, or stops it
}

// Only a program has a place, input and a limit of its own; how a word may end can be said too.
#sorts: {
	each?:   _
	attach?: _
	say?:    _
	plan?:   _
	read?:   _
	run?:    _
	beside?: _
	if (read & {...}) != _|_ if (read & {way!: _, ...}) == _|_ {beside?: error(_not)}
	if (run & {...}) != _|_ if (run & ({document!: _, ...} | {store!: _, ...})) != _|_ {beside?: error(_not)}
	if say != _|_ {#plain, attach?: error(_not), each?: error(_not), beside?: error(_not), try?: error(_not), rc?: error(_not)}
	if plan != _|_ {#plain, attach?: error(_not), each?: error(_not), rc?: error(_not)}
	if each != _|_ {attach?: false | error(_not), store?: error(_not), stdin?: error(_not)}
	if (attach & true) != _|_ {store?: error(_not), beside?: error("only one program at a time is connected to who typed the command")}
	if beside != _|_ {try?: false | error(_not), store?: false | error(_not)}
	if (beside & "stop") != _|_ if (run & {node!: _, ...}) != _|_ {beside: error("a run of a node is only cut short when the command fails, so it is waited for")}
	if (read & {...}) != _|_ if (read & {way!: _, ...}) == _|_ {
		#plain
		attach?: false | error(_not)
		rc?:     error(_not)
		if (read & {input!: _, ...}) == _|_ {each?: error(_not)}
	}
	if (run & {...}) != _|_ if (run & {way!: _, ...}) == _|_ {
		#plain
		each?: error(_not)
		if (run & ({word!: _, ...} | {node!: _, ...})) == _|_ {attach?: false | error(_not)}
		if (run & {word!: _, ...}) == _|_ {rc?: error(_not)}
	}
	...
} @go(-)
_not:   "a step of this kind cannot have this"
#plain: {stdin?: error(_not), in?: error(_not), user?: error(_not), store?: error(_not), limit?: error(_not), ...} @go(-)

// The entry run of an action, which is a word with read and run. Core checks it against this too: each step starts one program.
#Action: {do?: [...{[string]: {say?: string, read?: [string, ...string], run?: [string, ...string], #how..., in?: #Place | {}}}], value?: error("only a command answers a value"), rc?: error("only a command answers rc"), ...} @go(-)
#how: {
	stdin?: string | {stored: string}                // the input: a text, or the bytes with this digest in the store (no #Digest here, because a word is also checked while its field still has the name of the file); without it the input is empty
	in?:    string | #Place | {}                     // where: a place that came with a value or a state; for a command also a node that is there, by its id; without it or with {}, where the word stands
	user?:  string                                   // without it, who the place chooses
	rc?:    int                       @go(,type=any) // a number or a limit: how a program may end, for example 0 | 1; without it 0
	try?:   bool                                     // an error is answered as error and does not end the word, which then says it or acts on it
	store?: bool                                     // the output is kept in the store, and stored is its digest
	limit?: #Time                                    // how long a program may take; without it #Limit.program, or without end where it has attach, each or beside
}

// The way from the machine to a place, from outside to inside. The machine itself is []. release is the one whose way is used;
// two places are the same if plugin, word and key are. word is its name alone, and key says which one, as the plan answered it.
// {closed: <node>} stands last, and only there, in the place of a value whose node nobody can enter now: a step in it is unavailable.
#Place: [...{word!: string, release!: string, key?: _, made?: bool} | {closed!: string}] @go(,type=[]any) // made: the node made this place with an action that says inside; false or missing: it only enters it (D-RUN-6)

// What core itself can read, and what it answers.
#Read: {way!: #One @go(,type=map[string]any)} | // what another way of the place under in gives
	{state!: {}} |       // [...#State]: every node of this project that is in the state, also one of which only data is left; those of the machine's document only where that is the project; in no order that counts
	{word!: {}} |        // #Words: what can be written and typed here
	{document!: {}} |    // [...#Written]: the project's own document with the name "", then those it uses, and those that these use, as <use>.<use>
	{store!: {}} |       // [...{digest: #Digest, size: int}], size in bytes: the bytes that core keeps
	{version!: string} | // [...string]: the versions of a plugin that its registry has, the newest first
	{check!: string} |   // [...#Passed]: looks at every check that is recorded for the node with this id
	{input!: {}}         // string | null: a line of who typed the command, or of what is piped into it, without attach too; null when nothing comes any more, and in a command that another one runs without attach
#Words: {
	use: [string]: {release: string, word: [string]: { // by the name of the use, or machine.<use>, and the word
		doc:   string      // the comment on it in its plugin
		does:  [...string] // which of plan, read, run and way it has
		key?:  string      // its schema, as CUE with comments
		want?: string
		field: [...string] // the names in key and want
		typed: [...string]
	}}
	release: [string]: {        // every release that these lead to, by its name and version, those among them that only another one imports
		digest?: string         // of what lies in the registry; missing for a folder that stands in for a release
		use: [string]: string // the release that each of its own uses leads to here
		node:   [string]: _      // the nodes that it brings, as they are written there
	}
	node:  string // the keys of every node, as CUE with comments
	check: string // the same for a check
}

// name: "" for the project's own, otherwise that of the use; digest: of its text; value: what it says.
#Written: {name: string, digest: string, value: _}
#Passed:  {check: string, description?: string, passed: bool, error?: #Error} // check: as it was written, in one line; error: why it did not pass

// What core itself can run.
#Run: {word!: #One @go(,type=map[string]any)} | // a command, with its value
	{way!: #One @go(,type=map[string]any)} |                            // another way of the place under in
	*#NodeRun |
	#NodeGone |
	{store!: keep!: [...#Digest]} |                                     // the store shall hold these digests, what a state names, and no others; answers nothing, like document
	{document!: {name: *"" | string, digest!: #Digest | "", value!: _}} // how that document shall be, instead of the one with that digest; "" when there is none yet
#NodeRun: {
	node!:      string                                    // which one, by its name or id; with body its new name
	set?:       {[string]: _}                             // fields of its word, stronger than what is written; a value that is no structure cannot be set
	include?:   [...string]                               // nodes that it includes beside those that are written; like set, for this run only; what a copy is made with, it keeps
	as?:        #NodeName                                 // a copy under this name: one that a node in the document could have beside its own nodes and uses
	temporary?: bool                                      // gone when the command ends, with what was made for it
	fresh?:     bool                                      // what names mean is settled again; with plan and with --show this is only answered, not kept
	body?:      #Node           @go(,type=map[string]any) // the node itself; only when no document has it
	changed?:   "keep" | "undo"                           // for what was there before charly changed it, was changed by somebody again since, and is wanted no more: keep it as it is now, or bring back what was there first
	if body != _|_ {as?: _|_, node!: #NodeName}
}

// node: which one, by its name or id.
#NodeGone: {node!: string, gone!: true, data?: bool, changed?: "keep" | "undo"} | // taken away, with those inside it; data: also what holds data
	{node!: string, forget!: true} // changed: as in #NodeRun. forget: only out of the state, with what stands in it: nobody takes it away any more

// A document.
#Document: {
	project!: #Name                                                                                 // one name, one folder on this machine; machine is the one of the machine's own document, and of no other
	use?:     {[#NodeName]: #Import}                                   @go(,type=map[string]string) // a release, or another document by its path, which starts with ./
	replace?: {[#PluginName | #Release]: #Release | =~"^([.][.]?)?/."} @go(,type=map[string]string) // a plugin, by its name without a version, or one release of it, by another release or by a folder; for everybody who uses it; only what the project's own document says counts
	default?: [string]: _ // by word, as it is written in a node: fields that its nodes have where they do not write them; one line for each word
	provide?: {[string]: [#ValueName]: _} @go(,type=map[string]map[string]any) // values for all its nodes; those of the machine's document are for every project
	node?:    {[#NodeName]: #Node}        @go(,type=map[string]Node) // its nodes, by name
}

// A node has exactly one word with its value, which is never a list; content, which is words with a list; and:
#Node: {
	include?:     [...string] // nodes whose content, nodes, checks, needs and values it has too
	description?: string      // for whoever reads it
	need?: [string]: [#ValueName]: #Need // values, by type and name
	provide?:    {[string]: [#ValueName]: _} @go(,type=map[string]map[string]any) // values for others, by type and name
	node?:       {[#NodeName]: #Node}        @go(,type=map[string]Node)           // nodes inside
	check?:      [...{#Check..., ...}]                                            // each one word with its value, and what #Check has
	adopt?:      bool                                                             // may take over what is there
	disposable?: bool                                                             // may be taken away without asking somebody
	...
}

// A value that is needed: the nearest of that name, or as these fields say
#Need: {
	from?:     string // that of another node, which is made first
	name?:     string // one that is called something else there
	optional?: bool   // it may be missing
	default?:  _      // what it is, when nobody provides it; not for a type that is sealed
	if default != _|_ {optional?: false}
}

// What a check can say beside its word. What is not written counts as false, or is not there.
#Check: {
	description?: string // what it proves, for people; charly says it with the result
	is?:     _      // limits for what read answers: a text holds CUE, in a structure each text is that text
	not?:    bool   // passes when it does not fit
	live?:   bool   // only where the node runs, not where it is built
	within?: #Time  // how long it may take until it passes
	in?:     string // the node to look from, which is made first; without it, the node itself
}

// What core records, and answers where a step asks for it. Lists and yes or no are always there; only what has a ? can be missing.
#Value: {
	type!:    string                // the word that is its type
	name!:    string                // what it is called where it stands here: of one that a node provides, as it is called there; of one that a word got, as it asked for it, also if it is called otherwise there; of one that is taken as the nearest: nearest
	value!:   _                     // checked against the schema of its type, defaults filled in
	release!: string                // the release that owns the type
	with?:    _                     // what stands beside its name in the field that names it
	key?:     _                     // only of a secret, whose value is its mark: the key by which it is read again
	place?:   #Place @go(,type=any) // where it stands; missing where that is the place in which it is used
}
#Act: {
	word!:    string         // its name alone
	release!: string         // the release that serves the word; the one that takes it away again
	id!:      string @go(ID) // plugin, word, key and place as one text: the same for the same thing. Nobody takes it apart
	status!: "" | // planned: not recorded yet, or now wanted otherwise than it is recorded
		"intended" | // begun
		"applied" |  // made by charly, and as wanted, also when nothing had to be done
		"held" |     // stays only because it holds data: its node was removed, or has another one now. A node in which every action is held was removed
		"found" |    // was there before; never taken away
		"leaving"    // being taken away
	adopt:  *false | bool                // what is there may be taken over
	key?:   _                            // which thing
	want?:  _                            // how it shall be
	place?: #Place        @go(,type=any) // where it is done
	was?:   _                            // what read answered before charly changed something that was there
	given?: [...#Value]                  // the values that the word took
}

// A check as it was planned, so that it can be looked at again without the document.
#Checked: {
	// description, not, live, within, in and is stand here as in #Check, already checked
	what!:   #Act      // as its author wrote it; status is "" here and under do, because a check is not recorded as made
	do?:     [...#Act] // what it is made of
	description?: string
	not?:    bool
	live?:   bool
	within?: #Time
	in?:     string
	is?:     string    // the limits as CUE, written out by core where they were a structure
}
#State: {
	id!:        string        @go(ID)                 // <node>, <outer>.<inner>, <use>.<node>, machine.<node>, <release>.<node>, or <copy>.<one of these> for what was copied with it; one of the machine's document always has machine. before it here, also in use; a step can name a node by it
	set:        {[string]: _}                         // what the last command set; it counted for that run only. For a copy: what was set when it was made, which counts whenever it is run
	include:    [...string]                           // for a copy: what was included for it
	from?:      string                                // of a copy: the node it is a copy of
	body?:      _                                     // the node itself, where a command wrote it and no document has it; its words as <release>#<word>
	temporary:  *false | bool                         // goes when the command ends that made it; one that is there after its command was left because charly was killed, or because taking it away failed
	left:       *false | bool                         // no document has it any more, and it is neither written by a command nor a copy of one that is not left itself: it can be entered, checked and taken away, and not run
	closed:     *false | bool                         // nobody could get in when it was run last
	named:      *false | bool                         // a command ran it by its name (run: node, also of one that this command ran), and be it only to start it again; to look at it, enter it or plan it does not count; one that is false was only made for another node, or stands in one that was named. D-DOCUMENT-15 says what follows for a command that tidies up. If true, its name is asked for too when the node around it goes
	disposable: *false | bool                         // as its author wrote it when it was run last
	act:        [...#Act]                             // in the order in which they are done
	build:      [...#Act]                             // only in a plan: of something that is built; once that is done, they stand in act
	place?:     #Place        @go(,type=any)          // the way inside
	maker?:     string                                // the id of the action that makes the place
	given:      [...#Value]                           // more than what its words take: all that it needs and what it refers to, and each other secret whose mark stands in what was made or checked, so that it can be read again
	missing:    [...string]                           // what it needs, can be without, and nobody provides: "<type> <name>"
	made:       [...#Value]                           // what its plan provides
	provide:    [...#Value]                           // what its author provides
	along:      [...#Value]                           // what came along with the nodes that it refers to
	uses:       [...string]                           // the nodes that it uses itself, by their id, also the one in which it stands; what those use stands in theirs
	check:      [...#Checked]                         // what is looked at in it, those of its author and those that came along; of something built only once all have passed
	carry?:     #Carry        @go(,optional=nillable) // of something built: what goes along with it
}

// What goes along with a value that was made out of a node, called carry on its way and along where it arrived: what its author needs and nothing in it took, what its author provides, and its checks with live.
#Carry: {
	need?: [string]: [string]: #Need & {from?: error("what goes along does not know that node"), ...} @go(,type=any) // by <release>#<type> and name
	provide?: [...#Value]                                                                          // for whoever uses it
	check?:   [...#Checked & {in?: error("what goes along does not know that node"), live!: true}] // looked at where it runs
}

// Why something did not work.
#Code: "invalid" | // what was written or typed is wrong, also a word that nobody imports
	"not_found" |   // a node, file or release that is named does not exist (a release that is needed to take something away: conflict)
	"unmet" |       // a value or a program that is needed is missing
	"conflict" |    // somebody else has it or changed it, two want it differently, data would be lost, or nobody agreed
	"unavailable" | // something outside, such as a registry, does not answer, a place cannot be entered now, or charly itself can write nothing
	"timeout" |     // it took too long, or who typed the command ended it
	"failed" |      // a program ended as it should not, a check did not pass, or a thing is not as wanted after run
	"plugin" |      // a plugin breaks the contract
	"internal"      // core breaks it
