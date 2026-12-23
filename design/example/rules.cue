// rules.cue — the whole-document rules of DESIGN §12.4 whose "Design check" column says
// `rules.cue` (that column is the one list; design-consistency.sh checks this file emits exactly
// those rules). Run together with load.cue (it shares `doc`,
// `_node`, `_kindOf` and `_deployFieldSet`):
//
//   cue export DESIGN.cue design/example/load.cue design/example/rules.cue -l '"doc"' example.yaml -e violation
//
// It is the executable specification of those rules until core and `plugin-box` implement
// them. Reach: top-level nodes and the candies one level inside them; references are walked
// through up to three dotted segments; a namespaced reference is checked to its namespace.
package design

import (
	"list"
	"strings"
)

_ns: {for k, _ in *doc.import | {} {(k): true}}

// The entries of `plugin:` under a first-party word, and the repository each names (D-VAL-38).
_firstPartyEntry: {for w, _ in {_builtInWord, _driver} for k, ref in *doc.plugin | {} if k == strings.Replace(w, "_", "-", -1) {(k): strings.Split(_pinOf[ref], "@")[0]}}

// What only the local document writes (D-DOC-2), where a repository's document writes it: the host fields, and of every
// kind body, top-level, inner or beside, a pinned `port`, a mount's `host` and a volume's. A `default:` is no such body.
_hostBound: [
	if doc.repo != _|_ for w, d in _directive if d.host if doc[w] != _|_ {w},
	if doc.repo != _|_ for b in _hostBody for f, m in b.value if f == "publish" || f == "mount" for n, e in m if (e & {...}) != _|_ for g, v in e if (f == "publish" && g == "port" && (v & int) != _|_) || (f == "mount" && g == "host") {"\(b.at).\(f).\(n).\(g)"},
	if doc.repo != _|_ for b in _hostBody if b.kind == "volume" for f, _ in b.value if f == "host" {"\(b.at).host"},
]
_hostBody: [
	for n, v in _node for k, b in v if _deploymentKind[k] != _|_ {{at: "\(n).\(k)", kind: k, value: b}},
	for x in _inner if x.key != _|_ for k, b in x.value if k == x.key {{at: x.at, kind: k, value: b}},
]

// The kind a reference sees: "box" for a candy with `from:`.
_refKind: {for n, v in _node {(n): [if _kindOf[n] == "candy" for f, _ in v if f == "from" {"box"}, _kindOf[n]][0]}}

_candyFieldSet: {for f in _candyField {(f): true}}

// The candies of the document: top level, and one level inside top-level candies and local
// bodies — each with its path and value.
_candies: [
	for n, v in _node if _kindOf[n] == "candy" {{at: n, value: v}},
	for n, v in _node if _kindOf[n] == "candy" for k, x in v if _candyFieldSet[k] == _|_ {{at: "\(n).\(k)", value: x}},
	for n, v in _node for k, b in v if k == "local" for name, x in b
	if _deployFieldSet[name] == _|_ if [for t, _ in x if _deploymentKind[t] != _|_ {t}] == [] {{at: "\(n).\(name)", value: x}},
]

// ── references: {node, field, ref, want} — mirrors the @ref attributes of DESIGN.cue ──────
// Every clause iterates the fields that are present and never looks up one that may be absent.
_refs: [
	for n, v in _node if _kindOf[n] == "candy" for f, r in v if f == "from" {
		{node: n, field: "from", ref: r, want: ["source", "box", "pod", "vm"]}
	},
	for c in _candies for f, l in c.value if f == "require" for r in l {
		{node: c.at, field: "require", ref: r, want: ["candy"]}
	},
	for n, v in _node if _kindOf[n] == "candy" for f, m in v if f == "build_with" for _, r in m {
		{node: n, field: "build_with", ref: r, want: ["builder"]}
	},
	for n, v in _node for k, b in v if k == "pod" || k == "vm" for f, r in b if f == "from" {
		{node: n, field: "\(k).from", ref: r, want: ["box", "source", "pod", "vm"]}
	},
	for n, v in _node for k, b in v if k == "pod" || k == "vm" for an, x in b if _deployFieldSet[an] == _|_ for kk, ab in x if kk == "agent" for f, r in ab if f == "from" {
		{node: "\(n).\(an)", field: "agent.from", ref: r, want: ["box", "source"]}
	},
	for n, v in _node for k, b in v if k == "kubernetes" for f, r in b if f == "from" {
		{node: n, field: "kubernetes.from", ref: r, want: ["kubernetes"]}
	},
	for n, v in _node for k, b in v if k == "kubernetes" for f, m in b if f == "node" for cn, x in m for g, r in x if g == "image" {
		{node: n, field: "kubernetes.node.\(cn).image", ref: r, want: ["box", "source"]}
	},
	for n, v in _node for k, b in v if k == "local" for f, o in b if f == "install_opt" for g, r in o if g == "builder_image" {
		{node: n, field: "local.install_opt.builder_image", ref: r, want: ["box", "source"]}
	},
	for n, v in _node for k, b in v if k == "volume" for f, r in b if f == "from" {
		{node: n, field: "volume.from", ref: r, want: ["source", "box", "volume"]}
	},
	for c in _candies for f, m in c.value if f == "mount" for mp, x in m for g, l in x if g == "pull" for e in l for h, r in e if h == "source" {
		{node: c.at, field: "mount.\(mp).pull.source", ref: r, want: ["source"]}
	},
	for n, v in _node for k, b in v if k == "local" for f, l in b if f == "require" for r in l {
		{node: n, field: "\(k).require", ref: r, want: ["candy"]}
	},
	for n, v in _node for k, b in v if k == "source" for f, r in b if f == "os" {
		{node: n, field: "source.os", ref: r, want: ["os"]}
	},
	for n, v in _node for k, b in v if k == "source" for f, o in b if f == "bootstrap" for g, r in o if g == "builder" {
		{node: n, field: "source.bootstrap.builder", ref: r, want: ["builder"]}
	},
	for n, v in _node for k, b in v if k == "os" for f, m in b if f == "init" for role, r in m {
		{node: n, field: "os.init.\(role)", ref: r, want: ["init"]}
	},
	for c in _holders for f, nd in c.value if f == "need" || f == "use" for t, m in nd if t == "harness" for a, _ in m {
		{node: c.at, field: "\(f).harness", ref: a, want: ["harness"]}
	},
	for x in _stepAt for f, r in x.value if f == "harness" {
		{node: x.at, field: "\(x.field).harness", ref: r, want: ["harness"]}
	},
	for x in _stepAt for f, l in x.value if f == "skill" for r in l {
		{node: x.at, field: "\(x.field).skill", ref: r, want: ["skill"]}
	},
	for n, v in _node for k, b in v if k == "skill" for f, r in b if f == "owner" {
		{node: n, field: "skill.owner", ref: r, want: ["candy"]}
	},
	for n, v in _node for k, b in v if k == "builder" for arm, p in b if arm == "bootstrap" for _f, r in p if _f == "box" {
		{node: n, field: "builder.bootstrap.box", ref: r, want: ["box"]}
	},
	for n, v in _node for k, b in v if k == "builder" for arm, p in b if arm == "manager" for w, r in p {
		{node: n, field: "builder.manager.\(w)", ref: r, want: ["box"]}
	},
	for n, v in _node for k, b in v if k == "pipeline" for f, st in b if f == "stage" for sn, x in st for g, l in x if g == "deployment" for r in l {
		{node: n, field: "pipeline.stage.\(sn).deployment", ref: r, want: ["pod", "vm", "local", "kubernetes"]}
	},
	for n, v in _node for k, b in v if k == "pipeline" for f, st in b if f == "stage" for sn, x in st for g, r in x if g == "pipeline" {
		{node: n, field: "pipeline.stage.\(sn).pipeline", ref: r, want: ["pipeline"]}
	},
	for n, l in _stepList for i, e in l let st = e.value for f, o in st if f == "on" for g, r in o if g == "node" {
		{node: n, field: "step.\(i).on.node", ref: r, want: ["box", "pod", "vm", "local", "kubernetes"]}
	},
	for c in _candies for f, l in c.value if f == "on" for i, o in l for g, r in o if g == "node" {
		{node: c.at, field: "on.\(i).node", ref: r, want: ["box", "pod", "vm", "local", "kubernetes"]}
	},
	for n, v in _node for k, b in v if k == "pipeline" for f, st in b if f == "stage" for sn, x in st for g, l in x if g == "candy" for r in l {
		{node: n, field: "pipeline.stage.\(sn).candy", ref: r, want: ["candy", "box"]}
	},
]

// The project paths a dotted reference may name: top-level nodes, their inner nodes, and the
// nodes inside the bodies that have a nesting table (load.cue `_innerTable`), up to three segments.
_has: {
	for n, v in _node {
		(n): true
		if _kindOf[n] == "candy" for k, _ in v if _candyFieldSet[k] == _|_ {"\(n).\(k)": true}
		for k, b in v if _innerTable[k] != _|_ for name, x in b if _deployFieldSet[name] == _|_ {
			"\(n).\(name)": true
			for kk, bb in x if _innerTable[kk] != _|_ for name2, _ in bb if _deployFieldSet[name2] == _|_ {"\(n).\(name).\(name2)": true}
		}
	}
}

_check: [for x in _refs {
	let seg = strings.Split(x.ref, ".")
	x & {
		namespaced: _ns[seg[0]] != _|_
		found:      _has[x.ref] != _|_
		kind:       *"" | string
		if found && len(seg) == 1 {kind: _refKind[x.ref]}
	}
}]

// The endpoints each candy provides, with their address (D-CAP-8): port, transport (default
// tcp), protocol, host and path; an absent field contributes an empty segment.
_endpoints: [
	for c in _candies for f, p in c.value if f == "provide" for t, m in p if t == "endpoint" for ep, e in m {
		at:   c.at
		name: ep
		key: strings.Join([for k in ["port", "transport", "protocol", "host", "path"] {
			[for g, v in e if g == k {"\(v)"}, if k == "transport" {"tcp"}, ""][0]
		}], " ")
	},
]

// D-VAL-16 (D-PLUG-4): every kind, verb, capability-type and driver word a document writes is served by a built-in
// plugin (D-PLUG-11) or by a plugin of its plugin closure: the plugin of that word, `plugin-<word>` with each `_` written `-` (D-PLUG-1). A box is a
// candy with `from:`, so its word is the candy's.
_pluginOf: {for w, _ in _writtenWord {
	(w): "opencharly/plugin-" + strings.Replace([if w == "box" {"candy"}, w][0], "_", "-", -1)
}}

// The plugin closure (D-PLUG-4, D-PLUG-8). `_pluginDocument` stands in for the documents core
// fetches: what the repository document of each plugin, at a release, declares in its own
// `plugin:`, as `<repo>@<release>`. A declared plugin brings its own document's plugins, recursively.
_pluginDocument: {
	"opencharly/plugin-vm@v2026.276.1100": ["opencharly/plugin-candy@v2026.276.1100", "opencharly/plugin-local@v2026.276.1100", "opencharly/plugin-display@v2026.276.1100", "opencharly/plugin-user@v2026.276.1100", "opencharly/plugin-group@v2026.276.1100", "opencharly/plugin-service@v2026.276.1100", "opencharly/plugin-mount@v2026.276.1100", "opencharly/plugin-volume@v2026.276.1100", "opencharly/plugin-port@v2026.276.1100", "opencharly/plugin-endpoint@v2026.276.1100", "opencharly/plugin-cpu@v2026.276.1100", "opencharly/plugin-memory@v2026.276.1100", "opencharly/plugin-gpu@v2026.276.1100", "opencharly/plugin-privilege@v2026.276.1100", "opencharly/plugin-kernel-param@v2026.276.1100", "opencharly/plugin-interface@v2026.276.1100", "opencharly/plugin-dns@v2026.276.1100", "opencharly/plugin-env@v2026.276.1100", "opencharly/plugin-secret@v2026.276.1100"]
	"opencharly/plugin-pod@v2026.276.1100": ["opencharly/plugin-candy@v2026.276.1100", "opencharly/plugin-mount@v2026.276.1100", "opencharly/plugin-volume@v2026.276.1100", "opencharly/plugin-port@v2026.276.1100", "opencharly/plugin-endpoint@v2026.276.1100", "opencharly/plugin-gpu@v2026.276.1100", "opencharly/plugin-privilege@v2026.276.1100"]
	"opencharly/plugin-kubernetes@v2026.276.1100": ["opencharly/plugin-pod@v2026.276.1100", "opencharly/plugin-kube@v2026.276.1100"]
	"opencharly/plugin-pipeline@v2026.276.1100": ["opencharly/plugin-agent@v2026.276.1100", "opencharly/plugin-harness@v2026.276.1100", "opencharly/plugin-mcp@v2026.276.1100", "opencharly/plugin-check@v2026.276.1100"]
	"opencharly/plugin-doc@3f1c0a9d2b4e6f8091a2b3c4d5e6f708192a3b4c": ["opencharly/plugin-skill@v2026.276.1100", "opencharly/plugin-hook@v2026.276.1100", "opencharly/plugin-marketplace@v2026.276.1100"]
	"opencharly/plugin-candy@v2026.276.1100": ["opencharly/plugin-os@v2026.276.1100", "opencharly/plugin-source@v2026.276.1100", "opencharly/plugin-builder@v2026.276.1100", "opencharly/plugin-file@v2026.276.1100", "opencharly/plugin-check@v2026.276.1100"]
	"opencharly/plugin-os@v2026.276.1100": ["opencharly/plugin-init@v2026.276.1100"]
	"opencharly/plugin-check@v2026.276.1100": ["opencharly/plugin-candy@v2026.276.1100", "opencharly/plugin-command@v2026.276.1100", "opencharly/plugin-http@v2026.276.1100"]
	"opencharly/plugin-display@v2026.276.1100": ["opencharly/plugin-cdp@v2026.276.1100", "opencharly/plugin-dbus@v2026.276.1100"]
	// an older release of pod whose document still pins an older command (design/negative/plugin-closure-ambiguous-word.yaml)
	"opencharly/plugin-pod@v2026.200.0900": ["opencharly/plugin-command@v2026.200.0900"]
}
// a plugin's closure: itself, and the closure of every plugin its document declares; a plugin no
// fixture document describes brings nothing
_closureOf: {for p, ds in _pluginDocument {(p): {
	(p): true
	for d in ds {(d): true}
	for d in ds if _pluginDocument[d] != _|_ {_closureOf[d]}
}}}
// a repository reference as `<repo>@<tag or rev>`, the repository by its name (D-REF-3). The examples
// carry no git repository, so a tag stands for its rev here; core compares revs (D-PLUG-8)
_pinOf: {for _, r in *doc.plugin | {} {(r): strings.Replace(strings.TrimPrefix(strings.TrimPrefix(r, "@github.com/"), "@"), ":", "@", 1)}}
_rootPlugin: {for _, p in _pinOf {(p): true}}
_closure: {
	for p, _ in _rootPlugin {(p): true}
	for p, _ in _rootPlugin if _closureOf[p] != _|_ {_closureOf[p]}
}
_rootRepo: {for _, p in _pinOf {(strings.Split(p, "@")[0]): true}}
// each repository of the closure, with what it is reached at
_releaseOf: {for p, _ in _closure {(strings.Split(p, "@")[0]): (strings.Split(p, "@")[1]): true}}
_declared: {for r, _ in _releaseOf {(r): true}}

// The words a plugin candy of this document serves itself (its manifest, §4.1): a plugin's own
// repository uses its words without declaring itself.
_servedHere: {for n, v in _node if v.module != _|_ for f, p in v if f == "provide" for role, ws in p if role == "kind" || role == "verb" || role == "type" || role == "driver" for w, _ in ws {(w): true}}

// The words a document writes, each with the first place it is written: top-level nodes (a candy
// with `from:` is a box), placed inner nodes, inner candies, the verbs of every step and the capability types of every need,
// use and provide (the role words are core's), and the first-party driver words a local document selects.
_written: [
	for n, _ in _node {{word: _refKind[n], at: n}},
	for x in _inner if x.key != _|_ {{word: x.key, at: x.at}},
	for c in _candies {{word: "candy", at: c.at}},
	for n, l in _stepList for i, e in l for k, _ in e.value if _verbSet[k] != _|_ {{word: k, at: "\(n).step.\(i)"}},
	for h in _holders for f, m in h.value if f == "need" || f == "use" || f == "provide" for t, _ in m if !list.Contains(_roleWord, t) && t != "parameter" {{word: t, at: "\(h.at).\(f).\(t)"}},
	// the driver words a local document selects (D-DRV-1); this schema holds the first-party words only, so a
	// namespaced driver word of a non-first-party plugin (D-PLUG-7) enters only the schema core composes (§10.3)
	for s, d in *doc.driver | {} {{word: d, at: "driver.\(s)"}},
]
// every body that says what it needs: the candies, and every kind body, top-level or inner
_holders: [
	for c in _candies {c},
	for n, v in _node for k, b in v if #KindAlt[k] != _|_ {{at: n, value: b}},
	for x in _inner if x.key != _|_ for k, b in x.value if k == x.key {{at: x.at, value: b}},
]
_writtenWord: {for w in _written {(w.word): true}}
// The words the built-in plugins serve (D-PLUG-11): the candy and every kind, every verb, every capability type, and
// the default driver of every subsystem. A word outside it is an on-demand plugin's, which a document declares; no
// fixture has a plugin that is built in because another cannot work without it.
_builtInWord: {
	candy: true
	box:   true
	for w, _ in #KindAlt {(w): true}
	for w, _ in _deploymentKind {(w): true}
	for w, _ in #VerbAlt {(w): true}
	for w, _ in _capability {(w): true}
	for _, w in _subsystemDefault {(w): true}
}
_unowned: {
	for word, _ in _writtenWord if _builtInWord[word] == _|_ if _servedHere[word] == _|_ if _declared[_pluginOf[word]] == _|_ {
		(word): {at: [for w in _written if w.word == word {w.at}][0], owner: _pluginOf[word]}
	}
}
// D-VAL-25 (D-PLUG-8): a word the project writes whose plugin the closure reaches at more than one
// rev, and the project's own plugin: does not declare
_ambiguous: {
	for word, _ in _writtenWord if _servedHere[word] == _|_ if _rootRepo[_pluginOf[word]] == _|_
	if _releaseOf[_pluginOf[word]] != _|_ if len([for v, _ in _releaseOf[_pluginOf[word]] {v}]) > 1 {
		(word): {at: [for w in _written if w.word == word {w.at}][0], owner: _pluginOf[word], release: list.SortStrings([for v, _ in _releaseOf[_pluginOf[word]] {v}])}
	}
}

// The unnamespaced `node` entries of every candy's `on:` (D-CHK-1).
_onEntry: [for c in _candies for f, l in c.value if f == "on" for o in l for g, r in o if g == "node" if _ns[strings.Split(r, ".")[0]] == _|_ {{at: c.at, ref: r}}]

// D-CANDY-10: the published repository of each top-level box, from the document's own `default:`
// `image_registry`; a source's `oci` repository is its reference without tag or digest (D-VAL-22).
_registry: [for f, d in *doc.default | {} if f == "image_registry" {d}]
_published: {if len(_registry) == 1 for n, _ in _node if _refKind[n] == "box" {("\(_registry[0])/\(n)"): n}}
_ociRepo: {for n, v in _node for k, b in v if k == "source" for f, r in b if f == "oci" {
	let seg = strings.Split(strings.Split(r, "@")[0], "/")
	(n): strings.Join(list.Concat([list.Slice(seg, 0, len(seg)-1), [strings.Split(seg[len(seg)-1], ":")[0]]]), "/")
}}

// Every step, by the node and the place it is written at (D-VAL-2, D-VAL-33, D-VAL-37).
_stepAt: [
	for c in _candies for f, l in c.value if f == "step" for i, s in l {{at: c.at, field: "step.\(i)", value: s}},
	for n, l in _stepList for i, e in l if e.deployment {{at: n, field: "step.\(i)", value: e.value}},
	for n, v in _node for k, b in v if k == "pipeline" for f, st in b if f == "stage" for sn, x in st for g, l in x if g == "step" for i, s in l {{at: n, field: "stage.\(sn).step.\(i)", value: s}},
]

// Every step of the document that may carry a `retry`, and every stage in the same shape (D-VAL-37).
_stageAt: [for n, v in _node for k, b in v if k == "pipeline" for f, st in b if f == "stage" for sn, x in st {{
	at: n, field: "stage.\(sn)", value: x, name: sn
	sibling: [for s, _ in st if s != sn {s}]
	parameter: [for g, nd in b if g == "need" || g == "use" for t, p in nd if t == "parameter" for w, _ in p {w}]
}}]
// each name a stage writes, with what it may name
_stageName: [
	for s in _stageAt for f, l in s.value if f == "after" for w in l {{at: s.at, field: "\(s.field).after", name: w, what: "other stage", has: s.sibling}},
	for s in _stageAt for f, w in s.value if f == "lane" {{at: s.at, field: "\(s.field).lane", name: w.over, what: "parameter", has: s.parameter}},
	for s in _stageAt for f, m in s.value if f == "when" for w, _ in m {{at: s.at, field: "\(s.field).when", name: w, what: "parameter", has: s.parameter}},
]

// The stages of a pipeline that stand on a cycle, or behind one: what is left when, once per stage, every
// stage that waits only for settled ones is settled.
_stageWait: {for n, v in _node for k, b in v if k == "pipeline" {(n): {for sn, x in b.stage {(sn): [for f, l in x if f == "after" for w in l if b.stage[w] != _|_ {w}]}}}}
_stageSettled: {for n, after in _stageWait {(n): {
	"0": {}
	for i in list.Range(0, len(after), 1) {"\(i+1)": {for sn, l in after if len([for w in l if _stageSettled[n]["\(i)"][w] == _|_ {w}]) == 0 {(sn): true}}}
}}}
_stageCycle: {for n, after in _stageWait {(n): [for sn, _ in after if _stageSettled[n]["\(len(after))"][sn] == _|_ {sn}]}}

// The words each plugin candy provides, a word of two roles once (D-VAL-34).
_plugin: [for c in _candies if c.value.module != _|_ {{at: c.at, word: {for f, p in c.value if f == "provide" for role, ws in p if list.Contains(_roleWord, role) && role != "api" for w, _ in ws {(w): true}}}}]

// The source at the end of each node's `from:` chain, through boxes and instances (D-FORM-1).
_origin: {for n, v in _node {(n): [
	if _kindOf[n] == "source" {n},
	for f, r in v if f == "from" if _node[r] != _|_ {_origin[r]},
	for k, b in v if k == "pod" || k == "vm" for f, r in b if f == "from" if _node[r] != _|_ {_origin[r]},
	"",
][0]}}
_vmDriver: _driver[[for s, d in *doc.driver | {} if s == "vm" {d}, _subsystemDefault.vm][0]]

// What the venue of each top-level deployment serves: its driver row's accesses, or those of the venue it connects through.
_venueAccess: {for n, v in _node for k, b in v if _deploymentKind[k] != _|_ {(n): [
	for f, x in b if f == "connect" for w, _ in x {_connectAccess[w]},
	for s, d in *doc.driver | {} if s == k {*_driver[d].access | []},
	if _subsystemDefault[k] != _|_ {*_driver[_subsystemDefault[k]].access | []},
	[],
][0]}}
// The accesses each check of those deployments needs (D-VAL-12).
_needAccess: [for n, _ in _venueAccess for i, e in _stepList[n] if e.value.check != _|_ if e.value.on == _|_ for w, x in e.value if _verbSet[w] != _|_
	let named = [for a, fs in *_verbAccess[w] | {} if len(fs) == 0 || len([if (x & {...}) != _|_ for f, _ in x if list.Contains(fs, f) {f}]) > 0 {a}]
	for a in [if len(named) > 0 {named}, ["exec"]][0] {{at: n, step: i, verb: w, access: a}}]

violation: [
	// D-VAL-8: a candy has substance
	for c in _candies
	let substance = [for k, _ in c.value if k != "description" && k != "step" && k != "on" {k}]
	if len(substance) == 0 {
		{rule: "D-VAL-8", node: c.at, message: "has no substance: no content, no `from`, no `require` and no inner node"}
	},
	// D-VAL-2
	for x in _check if !x.namespaced && !x.found {
		{rule: "D-VAL-2", node: x.node, message: "\(x.field): \(x.ref) does not resolve to a node"}
	},
	for x in _check if !x.namespaced && x.found && x.kind != "" && !list.Contains(x.want, x.kind) {
		{rule: "D-VAL-2", node: x.node, message: "\(x.field): \(x.ref) is a \(x.kind), want \(strings.Join(x.want, " or "))"}
	},
	// D-VAL-19: a source a box, pod, vm or agent starts from names an `os`
	for x in _check if !x.namespaced && x.found && x.kind == "source" && (x.field == "from" || x.field == "pod.from" || x.field == "vm.from" || x.field == "agent.from") if !strings.Contains(x.ref, ".")
	for k, b in _node[x.ref] if k == "source" if b.os == _|_ {
		{rule: "D-VAL-19", node: x.node, message: "\(x.field): starts from source \(x.ref), which names no `os`"}
	},
	// D-VAL-20: a candy's `on:` names a top-level node charly creates — never a connected or an inner one
	for x in _onEntry if strings.Contains(x.ref, ".") {
		{rule: "D-VAL-20", node: x.at, message: "on: \(x.ref) is an inner node; a check instance is realized from a top-level node"}
	},
	for x in _onEntry if !strings.Contains(x.ref, ".") && _node[x.ref] != _|_ for k, b in _node[x.ref] if _deploymentKind[k] != _|_ for h, _ in b if h == "connect" {
		{rule: "D-VAL-20", node: x.at, message: "on: \(x.ref) is a connected \(k); charly does not realize it, so it has no check instance"}
	},
	// D-VAL-21: a cluster instance is `from:` a created cluster, never a connected one
	for n, v in _node for k, b in v if k == "kubernetes" for f, r in b if f == "from" if !strings.Contains(r, ".") && _node[r] != _|_
	for kk, bb in _node[r] if kk == "kubernetes" for h, _ in bb if h == "connect" {
		{rule: "D-VAL-21", node: n, message: "kubernetes.from: \(r) is a connected cluster; only a cluster created where it is written has an instance"}
	},
	// D-VAL-22: a source never names a box's own published image
	for src, repo in _ociRepo if _published[repo] != _|_ {
		{rule: "D-VAL-22", node: src, message: "source.oci: \(repo) is the published repository of box \(_published[repo]); build the box instead of pulling it back"}
	},
	// D-VAL-23: a node that declares `packaging` declares nothing else but its description
	for c in _candies for f, _ in c.value if f == "packaging"
	let extra = [for k, _ in c.value if k != "description" && k != "packaging" {k}]
	if len(extra) > 0 {
		{rule: "D-VAL-23", node: c.at, message: "declares packaging and also \(extra[0]); a packaging node holds only its description and packaging"}
	},
	// D-VAL-4
	for a, _ in _ns if _node[a] != _|_ {
		{rule: "D-VAL-4", node: a, message: "namespace \(a) is also a top-level node name"}
	},
	// D-VAL-14: a node names a capability under `need:` or under `use:`, never both
	for c in _candies for f, nd in c.value if f == "need" for t, m in nd for name, _ in m
	for g, ud in c.value if g == "use" for u, um in ud if u == t for uname, _ in um if uname == name {
		{rule: "D-VAL-14", node: c.at, message: "names \(t) \(name) under both need: and use:"}
	},
	// D-VAL-15: two endpoints of one stack never share a whole address
	for i, a in _endpoints for j, b in _endpoints if i < j && a.at == b.at && a.key == b.key {
		{rule: "D-VAL-15", node: a.at, message: "endpoints \(a.name) and \(b.name) have the same address (\(a.key))"}
	},
	// D-VAL-16: a written word no built-in plugin serves has its owning plugin declared in `plugin:`
	for w, u in _unowned {
		{rule: "D-VAL-16", node: u.at, message: "writes the word \(w), but plugin: declares no \(u.owner)"}
	},
	// D-VAL-33: a run step and a file entry say their account at most once (D-IR-8)
	for x in _stepAt if x.value.run != _|_ for a, _ in x.value if a == "scope" for b, _ in x.value if b == "run_as" {
		{rule: "D-VAL-33", node: x.at, message: "\(x.field): writes both scope and run_as; a step says its account once"}
	},
	for c in _candies for f, m in c.value if f == "file" for path, e in m for a, _ in e if a == "scope" for b, _ in e if b == "owner" {
		{rule: "D-VAL-33", node: c.at, message: "file.\(path): writes both scope and owner; a file says its account once"}
	},
	// D-VAL-28: each family of a marketplace installs as its own bundle
	for n, v in _node for k, m in v if k == "marketplace" for fk, fam in m if fk == "family"
	for a, fa in fam for pa, p in fa if pa == "bundle" for b, fb in fam if a < b for pb, q in fb if pb == "bundle" && q == p {
		{rule: "D-VAL-28", node: n, message: "families \(a) and \(b) both install as bundle \(p)"}
	},
	for n, v in _node for k, m in v if k == "marketplace" for f, set in m if f == "settings" for g, l in set if g == "enabled_family" for x in l if m.family[x] == _|_ {
		{rule: "D-VAL-28", node: n, message: "settings.enabled_family names \(x), which is no family of the marketplace"}
	},
	// D-VAL-25: a written word's plugin is reached at one release, or declared by the project
	for w, u in _ambiguous {
		{rule: "D-VAL-25", node: u.at, message: "writes the word \(w), whose plugin \(u.owner) the plugin closure reaches at \(strings.Join(u.release, " and ")); declare it in plugin:"}
	},
	// D-VAL-6: a vm whose driver runs a disk starts from a source that has one, or whose os declares its boot content
	for n, v in _node if list.Contains(_vmDriver.form, "disk") for k, b in v if k == "vm" let s = _origin[n] if s != "" for _, x in _node[s] if x.disk == _|_ && x.iso == _|_ for f, o in x if f == "os" if _node[o] != _|_ if _node[o].os.boot == _|_ {
		{rule: "D-VAL-6", node: n, message: "runs a disk, and os \(o) of source \(s) declares no boot"}
	},
	// D-VAL-12: a check runs in a venue that serves what its verb needs
	for x in _needAccess if !list.Contains(_venueAccess[x.at], x.access) {
		{rule: "D-VAL-12", node: x.at, message: "step.\(x.step): \(x.verb) needs \(x.access), which the venue does not serve"}
	},
	// D-VAL-34: a plugin serves one word
	for p in _plugin let ws = [for w, _ in p.word {w}] if len(ws) != 1 {
		{rule: "D-VAL-34", node: p.at, message: "provides \(len(ws)) words (\(strings.Join(ws, ", "))); a plugin serves exactly one"}
	},
	// D-VAL-35: a package list names a package once
	for c in _candies for f, l in c.value if f == "package"
	let ps = [for e in l {[if (e & string) != _|_ {e}, e.name][0]}]
	for i, a in ps for j, b in ps if i < j && a == b {
		{rule: "D-VAL-35", node: c.at, message: "package: names \(a) twice"}
	},
	// D-VAL-36: a node inside a node and one beside it share no name
	for i, a in _placed for j, b in _placed if i < j && a.at == b.at {
		{rule: "D-VAL-36", node: a.at, message: "two nodes have this identity, one inside its node and one beside it"}
	},
	// D-VAL-37: the names a stage writes exist, its order has no cycle, and a retry has a bound
	for x in _stageName if !list.Contains(x.has, x.name) {
		{rule: "D-VAL-37", node: x.at, message: "\(x.field): \(x.name) is no \(x.what) of this pipeline"}
	},
	for n, l in _stageCycle if len(l) > 0 {
		{rule: "D-VAL-37", node: n, message: "after: the stages \(strings.Join(l, ", ")) wait for each other"}
	},
	for x in list.Concat([_stageAt, _stepAt]) for f, y in x.value if f == "retry" if len([for k, _ in y if k != "interval" {k}]) == 0 {
		{rule: "D-VAL-37", node: x.at, message: "\(x.field).retry: declares no until, attempt or stall"}
	},
	// D-VAL-38: a first-party word is served by its first-party repository
	for k, repo in _firstPartyEntry if repo != "opencharly/plugin-\(k)" {
		{rule: "D-VAL-38", node: "plugin.\(k)", message: "plugin.\(k): \(k) is a first-party word, served by opencharly/plugin-\(k), not by \(repo)"}
	},
	// D-VAL-39: what only the local document writes
	for f in _hostBound {
		{rule: "D-VAL-39", node: f, message: "\(f): only the local document writes it, or a default:"}
	},
]
