// The contract, CUE v0.18.1: everything that core, plugins and documents say to each other. Core knows nothing else about any plugin.
//
// A document, what is typed, a plan, and what charly records are written in one form: word: which one: how.
//     file: {"/etc/motd": {text: "hello"}}      env: {TITLE: "shop"}      package: [jq, curl]
// A plugin is a folder plugin-<word> with a file plugin.cue that holds word: <word>: #Word, and other words that belong to it.
package contract

// Words as they are written. package: [jq] is short for package: {jq: {}}, and gpu: nvidia for gpu: {nvidia: {}}.
#Written: {[string]: _}

// Values, by type and name: {gpu: {nvidia: {memory: "8Gi"}}}. A type is a word like all others.
#Value: {[string]: {[string]: _}}

// One item of work: words, a program, or something that charly does itself. A plan is a list of these, and so is what charly records.
#Item: {
	word?:    #Written            // these words, of this plugin or of any other one; <plugin>.<word> is another word of that plugin
	program?: [string, ...string] // a program that charly starts
	make?:    string              // this thing shall be there
	gone?:    string              // this thing shall be gone
	check?:   string              // what shall be true in this thing is looked at again
	about?:   string              // what this thing says, without making it: #About; "" is the document itself. Of one that is there as it was made, and with look: true as it is written now
	state?:   true                // what charly recorded, by the name of each thing: {[string]: #Record}
	words?:   true                // every word that is served here, by its name: {[string]: #Served}
	say?:     string              // a line for who typed the command

	// with word
	look?:    true     // only looked at, never changed, when all else of its thing is done, wherever it stands in do. A program that only looks runs also under --show
	within?:  #Time    // how long it may take until it is so
	why?:     string   // the sentence that says what it is for
	far?:     int & >0 // it is meant so far off, among several such, as for a system (2) and for one version of it (1). If two want the same in different ways, the nearer one counts
	outside?: true     // where the thing itself stands, and not in it, such as the folder that is mounted
	here?:    true     // on the computer where charly was called, wherever the word stands: a file or a keyring of this person

	// with program
	stdin?:  string | #Feed   // what it reads: a text, or what another program prints, such as a secret: nobody else sees that
	rc?:     [...int] | "any" // with which numbers it may end; missing: 0. With another item only "any": that it failed is an answer then
	attach?: true             // connected to who typed the command
	limit?:  #Time            // it is ended after this time. Without it one that only looks is ended after a minute
	quiet?:  true             // what it writes to its error output may hold a secret: nobody is told more than with which number it ended
	net?:    true             // a program of this computer, in the network of the thing that in names, so that it reaches ports in there
	// a program that the plugin brings: the name of a box in the charly.yml beside plugin.cue. It runs in there, in the network of the
	// thing that in names, and never on this computer itself
	box?: string

	// with make and gone
	with?:   #Written // words that count nearer than all that is written. Of a thing that nobody wrote, they are all that it has
	data?:   true     // also what holds data
	forget?: true     // with gone: only out of what is recorded; what was made stays as it is
	only?:   string   // with check: just the looks that have this in their sentence or in their word
	along?:  true     // with gone: also what was made only because this one uses it, if it is disposable and nobody else does

	in?:      #Place // missing: where the one stands that says it
	release?: string // which plugin serves the word. Charly fills it in, so the one that made something also takes it away
	always?:  true   // it is done also if something before it failed. gone: if it is there

	// only in what is recorded
	id?:     string                              // the same for the same thing
	status?: "begun" | "made" | "found" | "held" // found: somebody else made it; held: it keeps data, and what it was made for is gone
	lacks?:  [...string]                         // a look: this is needed for it, and is not here
	over?:   true                                // it lies over something that was there before: when it is wanted no more, it stays as it is
	was?:    _                                   // what was wanted before
	of?:     string                              // it is wanted no more, and was made with this plan: it goes when nobody stands on that any more
}

#Feed: {program!: [string, ...string], in?: #Place, box?: string}

// A way from outside to inside: things by their names, or places that the plugin made itself, as place says them.
#Place: [...string | #Way]
#Way:   {word!: #Written, release?: string}

#Time: =~"^([0-9]+(ms|s|m|h))+$"

// One word: what people write, what charly fills in, what it is, and what it answers.
#Word: {
	// People write it. A key that is one text is written as the name; one with fields stands beside the fields of want.
	key?:  _ // key? in a command: it may be left out
	want?: _ // of a word with read and run it is want?, because run does not get it when the thing shall go. read still gets what was wanted

	// Charly fills it in, where the word declares it, such as got: _
	node?:   string           // the name of the thing in which it stands; no other thing on this computer has it
	folder?: string           // the folder in which somebody typed the command
	below?:  [...#Item]       // the words that stand under it, as they are written: only those that its plan takes are planned
	beside?: [...#Item]       // the words that stand beside it in its thing, planned. A word that declares this makes the thing
	given?:  #Value           // the values of the types that it takes. What the word that makes a thing provides is called here; for who uses that thing it is called like it
	got?:    {[string]: #Got} // what its items answered, by their names
	is?:     _                // what its read answered
	was?:    _                // what was wanted the last time
	also?:   [...]            // to run: the keys of the same word that are wanted right after this one, as this one is. They may be done in one go

	// What it is.
	take?:    [...string]        // the types of the values that it takes
	base?:    string             // the field that names the thing on which this one is built: what that one says counts here too. A list of them may stand there: they are tried in this order
	fetches?: true               // it gets something from elsewhere. If that cannot be had, the next way is tried
	file?:    [...string]        // the fields that name a file or a folder of the project: charly puts {path, digest, mode} in their place, mode 0755 or 0644
	data?:    true | string      // it keeps what nobody can make again. A text says what somebody can do when it is gone
	own?:     true               // it says something about this thing alone, such as what it is: it does not count for what uses this one
	former?:  {[string]: string} // words, and fields of this one, that there were before, and what somebody writes or types today instead
	fills?:   true               // what it says takes the place of ${<key>} in every other text of the thing in which it is written, and of those in it
	within?:  #Time              // how long it may take until it is as wanted. If read refuses, nothing is waited for
	private?: true               // what this command says is for who typed it: no word offers it to anybody else, such as a program

	// What it answers. A word with run and without read is a command.
	plan?: #Answer // what is this made of? Starts nothing
	read?: #Answer // how is it now? Changes nothing
	run?:  #Answer // make it so. It is asked only if something differs
	way?:  #Answer // how does a program get in there? Without a value nothing has to be entered: what stands around is asked
}

#Answer: {
	do?:         [...{[string]: #Item}] // what shall be done, one after the other, each under a name. Two names in one element are done at the same time
	is?:         _                      // of read: how it is, in the fields of want; missing: it is not there
	set?:        #Value                 // values for this thing. What a type is, its own word says here: word: gpu: plan: set: gpu: (key): …
	provide?:    #Written               // values for others, as they are written
	need?:       #Written               // must be there, or nothing starts
	use?:        #Written               // is taken if it is there. The name of a thing: that one is used
	default?:    #Written               // counts where nobody says it nearer
	disposable?: bool                   // the author agrees that this thing is taken away, and changed by tests, without asking
	place?:      #Way                   // how one gets into the thing: a word with way, and which one
	made?:       bool                   // charly made that place, so what was in it may be changed
	value?:      _                      // the answer of a command (a text is printed with an end of a line after it), or the whole program of a way, which gets want: #Through
	rc?:         int                    // with which number a command ends; missing: 0
	loses?:      string                 // of run: what would go that nobody can make again. Charly does it only when somebody agrees
	anew?:       true                   // of run: this place is made once more. What stands in it goes along, so charly asks if something in there holds data
	error?:      string                 // it refuses, in one sentence
}

// What a way is asked for: a program in there; or one of this computer in the network of the thing; or one in a box that the plugin
// brings, which is given as what that box provides.
#Through: {argv!: [...string], attach?: bool, net?: bool, box?: #Value}

// What a thing says about itself. id: its name in state; by: the word that makes it; place: one can get in when it runs; up: it is there; disposable: its author agrees that it goes; word: all that counts for it,
// as it is written, with what each word takes by itself; set: its values; provide: what others can have from it; thing: the things in it.
#About: {id: string, by: string, place: bool, up: bool, disposable: bool, word: #Written, set: #Value, provide: #Value, thing: [...string]}

// What an item answered. out and err: what a program wrote, to the letter, also the last end of a line. value: of a command its answer; of make and check what came of each look, also if it failed.
// lacks: it failed only because this is needed, and nobody has it.
#Got:  {rc?: int, out?: string, err?: string, value?: _, error?: string, lacks?: [...string]}
#Look: {thing: string, why: string, look: string, true: bool, error?: string, lacks?: [...string]}

// What is written down about one thing. Its name is <project>--<thing>, and --<thing in it> for each thing further in.
// A later charly may have written more into it: a field that this one does not know is no damage, and stays.
#Record: {
	thing!:      string                    // as it is called in its document
	file!:       string                    // the document in which it is written
	project!:    string                    // the document from which it was made
	nobody?:     true                      // wrote it: a command made it
	along?:      bool                      // nobody named it: it is there for another one
	disposable!: bool                      // its author agreed that it goes
	by?:         string                    // the word that made it
	way?:        string                    // which of the several things in the field that base names was taken
	place?:      #Way                      // how one gets in
	made?:       bool                      // charly made that place
	set?:        #Value                    // the values that it has
	provide?:    #Value                    // the values that others get
	use!:        {[string]: null | string} // the things that it uses, by their names here, each with now as it was then
	item!:       [...#Item]                // its plan
	now?:        string                    // a digest of the plan; missing: it was begun and not finished
	before?:     string                    // and then what now was before
}

// What the plugins here serve. key and want are CUE, as they stand in the plugin. error: it cannot be read, so nobody knows its other words.
#Served: {doc: string, command: bool, private?: true, plugin: string, key?: string, want?: string, error?: string}

#Plugin: {
	word!:  {[string]: #Word}
	// variables of the person that would lead its programs to another computer than the one that is meant: no program gets them
	unset?: [...string]
	... // and what else the author needs, such as definitions
}
