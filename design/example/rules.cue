// rules.cue — the whole-document rules of DESIGN §12.4 whose "Design check" column says
// `rules.cue` (that column is the one list; design-consistency.sh checks this file emits exactly
// those rules). Run together with load.cue (it shares `doc`,
// `_node`, `_kindOf` and `_deployFieldSet`):
//
//   cue export DESIGN.cue design/example/load.cue design/example/rules.cue -l '"doc"' example.yaml -e violation
//
// It is the executable specification of those rules until core and the build plugin implement
// them. Reach: top-level nodes and the candies one level inside them; references are walked
// through up to three dotted segments; a namespaced reference is checked to its namespace.
package design

import (
	"list"
	"strings"
)

_ns: {for k, _ in *doc.import | {} {(k): true}}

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
	for c in _candies for f, nd in c.value if f == "need" || f == "use" for t, m in nd if t == "harness" for a, _ in m {
		{node: c.at, field: "\(f).harness", ref: a, want: ["harness"]}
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

// D-VAL-16 (D-PLUG-4): every kind and verb word a document writes is owned by a plugin it
// declares. One row per word: `target` is the owner §3.1 names, under the repository §7 gives it;
// `current` is every repository that serves the word today, measured from each repository's
// `plugin.providers` manifest on 2026-11-23 (a kind and the deploy target that realizes it are two
// repositories today). A document passes by declaring the target, or every current repository.
// The `current` column shrinks to the target as opencharly/opencharly#1251 consolidates the
// repositories. A word with no row (its target repository is not named in §7) is not checked.
_pluginOwner: {
	candy: {target: "opencharly/plugin-build", current: ["opencharly/plugin-candy-kind"]}
	box: {target: "opencharly/plugin-build", current: ["opencharly/plugin-candy-kind", "opencharly/plugin-build"]}
	os: {target: "opencharly/plugin-build", current: ["opencharly/plugin-distro"]}
	source: {target: "opencharly/plugin-build", current: ["opencharly/plugin-distro"]}
	init: {target: "opencharly/plugin-build", current: ["opencharly/plugin-init"]}
	builder: {target: "opencharly/plugin-build", current: ["opencharly/plugin-builder"]}
	pod: {target: "opencharly/plugin-container", current: ["opencharly/plugin-substrate", "opencharly/plugin-deploy-pod"]}
	vm: {target: "opencharly/plugin-machine", current: ["opencharly/plugin-substrate", "opencharly/plugin-deploy-vm"]}
	local: {target: "opencharly/plugin-machine", current: ["opencharly/plugin-substrate", "opencharly/plugin-deploy-local"]}
	kubernetes: {target: "opencharly/plugin-kubernetes", current: ["opencharly/plugin-substrate", "opencharly/plugin-kube"]}
	command: {target: "opencharly/plugin-check", current: ["opencharly/plugin-command"]}
	file: {target: "opencharly/plugin-check", current: ["opencharly/plugin-file"]}
	package: {target: "opencharly/plugin-check", current: ["opencharly/plugin-package"]}
	service: {target: "opencharly/plugin-check", current: ["opencharly/plugin-service"]}
	process: {target: "opencharly/plugin-check", current: ["opencharly/plugin-process"]}
	port: {target: "opencharly/plugin-check", current: ["opencharly/plugin-port"]}
	user: {target: "opencharly/plugin-check", current: ["opencharly/plugin-user"]}
	group: {target: "opencharly/plugin-check", current: ["opencharly/plugin-unix-group"]}
	mount: {target: "opencharly/plugin-check", current: ["opencharly/plugin-mount"]}
	kernel_param: {target: "opencharly/plugin-check", current: ["opencharly/plugin-kernel-param"]}
	dns: {target: "opencharly/plugin-check", current: ["opencharly/plugin-dns"]}
	interface: {target: "opencharly/plugin-check", current: ["opencharly/plugin-interface"]}
	http: {target: "opencharly/plugin-check", current: ["opencharly/plugin-http"]}
	kube: {target: "opencharly/plugin-kubernetes", current: ["opencharly/plugin-kube"]}
}

_declared: {for _, r in *doc.plugin | {} for f, v in r if f == "repo" {(v): true}}

// The words a plugin candy of this document serves itself (its manifest, §4.1): a plugin's own
// repository uses its words without declaring itself.
_servedHere: {for n, v in _node if v.module != _|_ for f, p in v if f == "provide" for role, ws in p if role == "kind" || role == "verb" for w, _ in ws {(w): true}}

// The words a document writes, each with the first place it is written: top-level nodes (a candy
// with `from:` is a box), placed inner nodes, inner candies, and the verbs of every step.
_written: [
	for n, _ in _node {{word: _refKind[n], at: n}},
	for x in _inner if x.key != _|_ {{word: x.key, at: x.at}},
	for c in _candies {{word: "candy", at: c.at}},
	for n, l in _stepList for i, e in l for k, _ in e.value if _verbSet[k] != _|_ {{word: k, at: "\(n).step.\(i)"}},
]
_writtenWord: {for w in _written {(w.word): true}}
_unowned: {
	for word, _ in _writtenWord if _pluginOwner[word] != _|_ if _servedHere[word] == _|_
	let o = _pluginOwner[word]
	if _declared[o.target] == _|_
	if len([for r in o.current if _declared[r] == _|_ {r}]) > 0 {
		(word): {at: [for w in _written if w.word == word {w.at}][0], owner: o}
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
	// D-VAL-19: a source a box, pod or vm starts from names an `os`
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
	// D-VAL-16: a written word's owning plugin is declared in `plugin:`
	for w, u in _unowned {
		{rule: "D-VAL-16", node: u.at, message: "writes the word \(w), but plugin: declares neither \(u.owner.target) nor \(strings.Join(u.owner.current, " and "))"}
	},
]
