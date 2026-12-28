// DESIGN.cue — the schema of DESIGN.md (design/checks.md), CUE v0.18.0. The single copy.
//
//   Part 1  authoring schema (DESIGN Part III)   validate: cue vet -d '#Document' DESIGN.cue charly.yml
//   Part 2  the local document (DESIGN §20)      one #Document schema (§20)
//   Part 3  core↔plugin protocol (DESIGN §4)     validate: cue vet -d '#Request' DESIGN.cue request.yaml
//
// Written with the schema patterns of DESIGN §10.1 and nothing else:
//   S1  closed definition       #Endpoint: {port!: #Port, path?: #AbsPath}   (closed, recursively)
//   S2  named scalar            #Name: =~"…"; with one reserved word, #Port | "auto"
//   S3  vocabulary table        _x: {word: {row}} @vocab(owner); _xWord: [for w, _ in _x {w}]
//   S4  key-tagged union        #XAlt: {a: {a!: #Payload, #XFields}}   #X: or([for _, a in #XAlt {a}])
//                               one entry may be the default, selected when no tag is written; a choice the value
//                               itself decides is the same table, its row names never written
//   S5  named collection        {[#Name]: #T} for what a node defines; a list for what it refers to
//   S6  shared fragment         #XFields: {…} embedded in S1/S4 definitions
//   S7  conditional field       if from != _|_ {#BoxFields}
//   S8  reserved-name pattern   [#InnerNodeName]: T
//   S9  reference field         from?: #Ref @ref(source, box); a typed-row table states `ref: [...]`
//   S10 foreign payload         config?: #Opaque // S10
//   S11 typed row table         #XRow + _x: {[w]: #XRow}; derived shapes are comprehensions over it
//
// Every struct with named fields is a named definition; an inline struct declares at most one named
// field, its S4 tag, and otherwise only embeddings, patterns and comprehensions (DESIGN §10.1).
// Every concept is defined once; an instance is a row or a word of its table (D-LAW-8).
//   M1 content → IR      #Content, #ActionAlt               M5 lifecycle and state  _method transition, capture, restore
//   M2 artifact          #ArtifactRef, _method.build        M6 venue                #VenueAlt, _access
//   M3 kind × driver     _deploymentKind, _driver           M7 observation          #FactVerbAlt, #ProtocolVerbAlt
//   M4 need → grant      _capability                        M8 store                _store, _method get, put, list, delete
// A derivation has exactly one spelling per form (DESIGN D-PAT-5):
//   D1 word list      _xWord: [for w, _ in _x {w}]
//   D2 row subset     _qWord: [for w, r in _x if <row predicate> {w}]
//   D3 row grouping   _yX: {for k, _ in _y {(k): [for w, r in _x if <row predicate on k> {w}]}}
//   D4 tag union      #X: or([for _, a in #XAlt {a}])
//   D5 word union     or(_xWord), or(_yX[k]); a default is `*"w" | or(_xWord)` with w a row of _x
//   D6 row selection  or([for v in r.<field> {T[v]}]) inside a definition derived from the rows of r
// and a fragment is composed by spreading it (`#XFields...`, language v0.18.0 strict embedding).
// A `// D-…` comment marks the line that enforces that requirement; every tag has a negative case
// in design/negative/. Rules a single document cannot express are indexed in DESIGN §12.4.
package design

import (
	"list"
	"strings"
	"struct"
)

// ════════════════════════════════════════════════════════════════ Part 1 — authoring

// ── S2 named scalars ─────────────────────────────────────────────────────────
#Name:        =~"^[a-z][a-z0-9]*(-[a-z0-9]+)*$" @owner(spec) // D-NEST-4: a user name, never `--`
#Word:        =~"^[a-z][a-z0-9]*(_[a-z0-9]+)*$" @owner(spec) // D-NAME-2: a schema word
#Ref:         =~"^[a-z][a-z0-9]*(-[a-z0-9]+)*(\\.[a-z][a-z0-9]*(-[a-z0-9]+)*)*$" @owner(spec)
#Label:       =~"^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$" @owner(spec) // an external system's DNS label
#Text:        string & !="" @owner(spec)
#Count:       int & >0 @owner(spec)
#Account:     =~"^[^-$:\\s][^:\\s]*$" @owner(spec) // D-NAME-2: an account a system already has: never an option of a command, never a `${NAME}`
#AccountNumber: int & >=0 @owner(spec) // D-VERB-11: the number of a user or a group in a check; `root` has 0
#Line:        int & >=1 @owner(core)
#Fraction:    number & >=0 & <=1 @owner(core)
#Port:        int & >0 & <65536 @owner(spec)
_hostPattern: "[a-z0-9]([a-z0-9.-]*[a-z0-9])?" @owner(spec)
#Hostname:    =~"^\(_hostPattern)$" @owner(spec)
#Address:     =~"^\(_hostPattern):[0-9]+$" @owner(core)
#ImageRegistry: =~"^\(_hostPattern)(:[0-9]+)?(/[a-z0-9._-]+)*$" @owner(core) // D-CANDY-10: a registry host, its port, and an optional namespace path
#Url:         =~"^[a-z][a-z0-9+.-]*://[^ ]+$" @owner(spec)
// D-REF-3: a repository's name where no tag or rev is written: `owner/name` on GitHub,
// `host/owner/name` on any other host.
#Repo: =~"^([a-z0-9-]+\\.[a-z0-9.-]+/)?[A-Za-z0-9-]+/[A-Za-z0-9_.-]+$" & !~"^github\\.com/" @owner(core)
#Module:      =~"^[a-z0-9.-]+(/[A-Za-z0-9_.-]+)+$" @owner(spec)
#Release:     =~"^v[0-9]{4}\\.[0-9]{3}\\.[0-9]{4}$" @owner(spec) // the CalVer form of a release's tag (D-REF-11)
#Rev:         =~"^[0-9a-f]{40}$" @owner(core) // D-REF-11: a commit of a repository
#PluginResolution: {repo!: #Repo, rev!: #Rev, tag!: #Release} @owner(core) // D-CORE-4, D-STORE-5: the recorded resolution of a package-carried plugin
#RepositoryTag: =~"^[A-Za-z0-9_][A-Za-z0-9._/+-]*$" & !~"^[0-9a-f]{40}$" & !~"\\.\\.|//|[/.]$" @owner(core) // D-REF-11
#Digest:      =~"^sha256:[0-9a-f]{64}$" @owner(spec)
#Base64:      =~"^[A-Za-z0-9+/]*={0,2}$" @owner(core) // binary data on the JSON wire
#Sha256:      =~"^[0-9a-f]{64}$" @owner(spec)
#ImageRef:    =~"^[a-z0-9.-]+(:[0-9]+)?/[a-z0-9._/-]+(:[A-Za-z0-9._-]+)?(@sha256:[0-9a-f]{64})?$" @owner(source)
#ImageTag:    =~"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$" @owner(candy)
#RuleId:      =~"^D-[A-Z]+-[0-9]+$" @owner(core)
#Size:        =~"^[0-9]+(Ki|Mi|Gi|Ti)$" @owner(spec)
#Duration:    =~"^[0-9]+(ms|s|m|h)$" @owner(spec)
#Timestamp:   =~"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?Z$" @owner(audit)
#Cron:        =~"^(\\S+\\s+){4}\\S+$" @owner(pipeline)
#EnvName:     =~"^[A-Za-z_][A-Za-z0-9_]*$" @owner(spec)
#HeaderName:  =~"^[A-Za-z0-9-]+$" @owner(spec)
#FileMode:    =~"^0[0-7]{3}$" @owner(spec)
#AbsPath:     =~"^(/|\\$\\{[A-Z_][A-Z0-9_]*\\})([^$]|\\$\\{[A-Z_][A-Z0-9_]*\\})*$" @owner(spec) // D-SCH-7: an absolute path, which may name `${NAME}` variables.
// D-SCH-7: a guest path — where a mount lands in the box — is a literal absolute path, or relative to
// the home of the box's user (`~/`), which its `os` decides (`base_user`).
#GuestPath:   =~"^(/|~/)[^$]*$" @owner(spec)
// D-STORE-13: a host path is a literal absolute path, or relative to a root token or to `~/`.
#HostPath:    =~"^(/|~/|\\$(CHARLY_(CONFIG|DATA|STATE|CACHE)_HOME|CHARLY_RUNTIME_DIR|XDG_(CONFIG|DATA|STATE|CACHE)_HOME|XDG_RUNTIME_DIR)(/|$))[^$]*$" @owner(core)
#Directory:   =~"^/" @owner(core) // a directory of the host, or of the venue a volume is realized in (D-VOL-8): a literal absolute path, any `$` in it a character of its name
#RelPath:     =~"^[^/$~][^$]*$" & !~"(^|/)\\.\\.(/|$)" @owner(spec) // D-SCH-7: below the root of a repository; in a node, a file of it
#VolumePath:  =~"^[^/$~][^$]*$" & !~"(^|/)\\.\\.(/|$)" @owner(spec) // D-SCH-7: below the root of the volume a pull fills
#ScalarAlt: {text: string, num: number, flag: bool} @owner(spec)
#Scalar:    or([for _, a in #ScalarAlt {a}])
#InitNeutral: string & !~"%[a-zA-Z(]" @owner(spec) // D-CANDY-3
// A package is an OS package name, or `<manager>:<locator>` for a non-OS manager (§3.1); the
// locator is whatever that manager installs from (a name, or a URL).
#OsPackage:      =~"^[^: ]+$" @owner(spec)
#ManagerLocator: =~"^[a-z][a-z0-9_]*:[^ ]+$" @owner(spec) // D-IR-7: whether the manager has a builder is checked at load
#PackageAlt: {os: #OsPackage, locator: #ManagerLocator} @owner(spec)
#Package:    or([for _, a in #PackageAlt {a}])

// Lists of references and of plain values (S5): unique items.
#RefSet:  [...#Ref] & list.UniqueItems() @owner(spec) // D-REF-1: a list of node references, never a repository reference
#NameSet: [...#Name] & list.UniqueItems() @owner(spec)
#TextSet: [...#Text] & list.UniqueItems() @owner(spec)

// The one open value: a field whose schema another system or plugin owns (S10, D-PAT-1), and in
// `spec` the placeholder of a struct core composes (D-SCH-12).
#Opaque: {...} @owner(org)

// ── S3 vocabulary tables ─────────────────────────────────────────────────────
// Every closed set of words is a table keyed by word; its rows carry the word's data, and its word
// list is derived. `@vocab` names who owns the set (§3.1): `core`, or a word whose plugin owns it; those are closed sets
// that owner fixes; `registry` is composed from the loaded plugins. An external system's
// own identifier for a word is its row's `native` (D-NAME-3).
#NativeRow: {native?: #Text} @owner(org)

_directive: {repo: {}, plugin: {}, import: {}, discover: {}, default: {}, driver: {}, resource: {}, local_install: {}, section: {}, port_range: {}} @vocab(core)
_directiveWord: [for w, _ in _directive {w}]
_intent: {run: {}, check: {}, harness_check: {}, harness_run: {}} @vocab(core)
_intentWord: [for w, _ in _intent {w}]
// A check's phase: what it observes (§16.5). `artifact`: the built artifact, in an instance of its
// image; `ready`: a realized deployment, as the readiness condition its realization waits on
// (D-LAW-5); `deployment`: a realized deployment, once it is ready.
_phase: {artifact: {}, ready: {}, deployment: {}} @vocab(core)
_phaseWord: [for w, _ in _phase {w}]
_scope: {system: {}, user: {}} @vocab(core)
_scopeWord: [for w, _ in _scope {w}]
#ScopeWord: or(_scopeWord) @owner(core)
_form: {image: {}, disk: {}, volume: {}} @vocab(core) // `volume`: a filesystem tree a volume is filled from (D-VOL-7)
_formWord: [for w, _ in _form {w}]
_capture: {filesystem: {}, process: {}} @vocab(core)
_captureWord: [for w, _ in _capture {w}]
#CaptureWord: or(_captureWord) @owner(core)
_leaseMode: {shared: {}, exclusive: {}} @vocab(core)
_leaseModeWord: [for w, _ in _leaseMode {w}]
#LeaseModeWord: or(_leaseModeWord) @owner(core)
// D-HW-12: how far a lease's claim has progressed, written to the state root before and after every ownership change.
_leaseProgress: {planned: {}, cleared: {}, held: {}, ending: {}} @vocab(core)
_leaseProgressWord: [for w, _ in _leaseProgress {w}]
_leaseOutcome: {success: {}, failure: {}} @vocab(core)
_leaseOutcomeWord: [for w, _ in _leaseOutcome {w}]
// D-VOL-3: the backing a volume node is stored on — the engine's own volume, a host directory, or an
// encrypted store.
_volumeBacking: {volume: {}, bind: {}, encrypted: {}} @vocab(core)
_volumeBackingWord: [for w, _ in _volumeBacking {w}]
#VolumeBackingWord: or(_volumeBackingWord) @owner(core)
_transport: {tcp: {}, udp: {}} @vocab(core)
_transportWord: [for w, _ in _transport {w}]
_protocol: {http: {}, mcp: {}, grpc: {}} @vocab(core)
_protocolWord: [for w, _ in _protocol {w}]
#ProtocolWord: or(_protocolWord) @owner(core)
// D-FLOW-1: what follows a stage that failed.
_onError: {fail: {}, continue: {}, skip: {}} @vocab(pipeline)
_onErrorWord: [for w, _ in _onError {w}]
// An ask's outcome: the words a run settles on when its gate is answered (D-FLOW-3).
_answer: {granted: {}, refused: {}, cancelled: {}} @vocab(pipeline)
_answerWord: [for w, _ in _answer {w}]
_updateGate: {full: {}, restart_only: {}, skip: {}} @vocab(core)
_updateGateWord: [for w, _ in _updateGate {w}]
_severity: {error: {}, warning: {}} @vocab(core)
_severityWord: [for w, _ in _severity {w}]
// A node's state; a `transition` targets a state whose row is a `target` (§4.2). `paused` is a run
// waiting for the answer to its ask (D-FLOW-3): it is entered by asking and left by answering, never
// commanded, so its row is no target.
#StateRow: {target: *false | bool} @owner(core)
_state: [#Word]: #StateRow
_state: {absent: {target: true}, stopped: {target: true}, running: {target: true}, failed: {}, paused: {}} @vocab(core)
_stateWord: [for w, _ in _state {w}]
_targetStateWord: [for w, r in _state if r.target {w}]
// What a venue serves (§17.7); a venue lacking one refuses it (D-VENUE-2).
_access: {exec: {}, copy: {}, log: {}, console: {}, display: {}, forward: {}} @vocab(core)
_accessWord: [for w, _ in _access {w}]
// A plugin reaches each access through a method of its name; `display` through the endpoint the venue output carries (D-VENUE-5).
_accessWay: {for w in _accessWord if w != "display" {(w): w & or(_methodWord)}} @owner(core)
// Every pluggable subsystem whose driver the local document chooses (D-DRV-1), and the `driver`
// methods its drivers serve (§4.2). A deployment kind's subsystem is the subsystem of its word.
// D-DRV-1: a subsystem's `default` selects one of its own drivers (the selection form of §14.5).
#SubsystemRow: {default!: #DriverWord, method!: [...or(_driverMethodWord)] & list.UniqueItems()} @owner(core)
_lifecycleMethod: ["realize", "transition", "status", "admit", "activate", "log", "copy", "console", "venue", "capture", "restore", "grant"] @owner(core)
_subsystem: [#Word]: #SubsystemRow
_subsystem: {
	pod:        {default: "podman", method: _lifecycleMethod}
	vm:         {default: "libvirt", method: _lifecycleMethod}
	kubernetes: {default: "kind", method: _lifecycleMethod}
	local:      {default: "local", method: _lifecycleMethod}
	agent:      {default: "pi", method: _lifecycleMethod}
	volume:     {default: "volume", method: ["realize", "transition", "status"]}
	secret:     {default: "secret_service", method: ["read", "write", "enumerate", "erase"]}
} @vocab(core)
_subsystemWord: [for w, _ in _subsystem {w}]
// Every deployment kind is driven: its word names a subsystem (M3); a kind with none fails `cue vet`.
_kindSubsystem: {for k, _ in _deploymentKind {(k): k & or(_subsystemWord)}}

// Every manager word and the time its work is done (D-IR-7).
_managerTime: {build: {}, apply: {}} @vocab(core)
_managerTimeWord: [for w, _ in _managerTime {w}]
#ManagerRow: {time!: or(_managerTimeWord)} @owner(core)
_manager: [#Word]: #ManagerRow
_manager: {
	npm:     {time: "build"}
	cargo:   {time: "build"}
	pip:     {time: "build"}
	aur:     {time: "build"}
	flatpak: {time: "build"}
	pixi:    {time: "build"}
	mise:    {time: "build"}
	helm:    {time: "apply"}
} @vocab(registry)
_managerWord: [for w, _ in _manager {w}]
_buildManagerWord: [for w, r in _manager if r.time == "build" {w}]
#BuildManager: or(_buildManagerWord) @owner(core)
_packageManager: {dnf: {}, apt: {}, pacman: {}, zypper: {}} @vocab(registry)
_packageManagerWord: [for w, _ in _packageManager {w}]
#PackageManager: or(_packageManagerWord) @owner(core)
_serviceFormat: {systemd: {}, supervisord: {}} @vocab(init)
// a file observation's node type: the artifact phase can see the files an image carries
_fileType: {file: {}, directory: {}, symlink: {}} @vocab(file)
_fileTypeWord: [for w, _ in _fileType {w}]
_serviceFormatWord: [for w, _ in _serviceFormat {w}]
_initRole: {container: {}, system: {}} @vocab(os)
_initRoleWord: [for w, _ in _initRole {w}]
_restart: {always: {}, on_failure: {}, never: {}} @vocab(core)
_restartWord: [for w, _ in _restart {w}]
_platform: [#Word]: #NativeRow
_platform: {amd64: {native: "linux/amd64"}, arm64: {native: "linux/arm64"}} @vocab(candy)
_platformWord: [for w, _ in _platform {w}]
_firmware: {uefi: {}, bios: {}, uefi_secure: {}} @vocab(os)
_firmwareWord: [for w, _ in _firmware {w}]
// D-REC-1: the recorder words — what an `instrument:` entry records; the check run calls the
// `record` api with the deployment venue's resolved `#VenueOutput` (D-VENUE-5).
_recorder: {display: {}, console: {}, log: {}} @vocab(core)
_recorderWord: [for w, _ in _recorder {w}]
_requestMethod: [#Word]: #NativeRow
_requestMethod: {get: {native: "GET"}, post: {native: "POST"}, put: {native: "PUT"}, delete: {native: "DELETE"}, head: {native: "HEAD"}} @vocab(http)
_requestMethodWord: [for w, _ in _requestMethod {w}]
_bus: {session: {}, system: {}} @vocab(dbus)
_busWord: [for w, _ in _bus {w}]
_packageFormat: {rpm: {}, deb: {}, pac: {}} @vocab(core)
_packageFormatWord: [for w, _ in _packageFormat {w}]
_skillCategory: {development: {}, commands: {}, kind: {}, images: {}} @vocab(core)
_skillCategoryWord: [for w, _ in _skillCategory {w}]
#SkillCategoryWord: or(_skillCategoryWord) @owner(core)
_profile: {developer: {}, user: {}, container: {}} @vocab(marketplace)
_profileWord: [for w, _ in _profile {w}]
_hookEvent: [#Word]: #NativeRow
_hookEvent: {
	session_start:      {native: "SessionStart"}
	user_prompt_submit: {native: "UserPromptSubmit"}
	pre_tool_use:       {native: "PreToolUse"}
	post_tool_use:      {native: "PostToolUse"}
	stop:               {native: "Stop"}
} @vocab(hook)
_hookEventWord: [for w, _ in _hookEvent {w}]
// One page for each skill (`recipe`), command (`cli`), candy, box and plugin; `registry` is one page of all words that plugins serve.
_docProjection: {recipe: {}, cli: {}, registry: {}, candy: {}, box: {}, plugin: {}} @vocab(doc)
_docProjectionWord: [for w, _ in _docProjection {w}]

// M4: the host words a need may name (§9).
_gpu: {nvidia: {}, amd: {}, intel: {}} @vocab(gpu) // `gpu: {}` names no vendor: any GPU (D-HW-9)
_gpuWord: [for w, _ in _gpu {w}]
_device: [#Word]: #NativeRow
_device: {
	kvm:       {native: "/dev/kvm"}
	render:    {native: "/dev/dri"}
	fuse:      {native: "/dev/fuse"}
	tun:       {native: "/dev/net/tun"}
	vhost_net: {native: "/dev/vhost-net"}
	vsock:     {native: "/dev/vsock"}
	hwrng:     {native: "/dev/hwrng"}
	kfd:       {native: "/dev/kfd"}
} @vocab(device)
_deviceWord: [for w, _ in _device {w}]
_isolation: {microvm: {}, userns: {}} @vocab(core)
_isolationWord: [for w, _ in _isolation {w}]
#IsolationWord: or(_isolationWord) @owner(core)
_privilege: {rootful: {}} @vocab(privilege)
_privilegeWord: [for w, _ in _privilege {w}]
// D-HW-15: what a deployment reaches beyond loopback and the networks bound to it.
_outbound: {internet: {}} @vocab(core)
_outboundWord: [for w, _ in _outbound {w}]
#OutboundWord: or(_outboundWord) @owner(core)
_memory: {ram: {}, shm: {}} @vocab(memory)
_memoryWord: [for w, _ in _memory {w}]
_cpu: {core: {}} @vocab(cpu)
_cpuWord: [for w, _ in _cpu {w}]
_storage: {root: {}} @vocab(storage)
_storageWord: [for w, _ in _storage {w}]

// M3: the driver table (D-DRV-1, D-DRV-3).
#DriverRow: {
	subsystem!: or(_subsystemWord)
	form?:      [...or(_formWord)] & list.UniqueItems()
	access?:    [...or(_accessWord)] & list.UniqueItems()
	capture?:   [...or(_captureWord)] & list.UniqueItems()
	grant?:     {[or(_leasableWord)]: or(_leaseModeWord)}
	outbound?:  [...#OutboundWord] & list.UniqueItems() // D-HW-15: the reach it can grant
	bind?:      [...or(_appliedWord)] & list.UniqueItems()  // D-CAP-9: the bound types it applies
	network_share?: [...or(_subsystemWord)] & list.UniqueItems() // D-CAP-9: the subsystems whose networks it shares
	tool?:      #Text
} @owner(core)
_driver: [#Word]: #DriverRow
_driver: {
	podman:         {subsystem: "pod", bind: ["env", "secret", "network"], network_share: ["pod"], tool: "podman", form: ["image"], access: ["exec", "copy", "log", "console", "forward"], capture: ["filesystem", "process"], grant: {gpu: "shared", device: "shared"}, outbound: ["internet"]}
	docker:         {subsystem: "pod", bind: ["env", "secret", "network"], network_share: ["pod"], tool: "docker", form: ["image"], access: ["exec", "copy", "log", "console", "forward"], capture: ["filesystem"], grant: {gpu: "shared", device: "shared"}, outbound: ["internet"]}
	containerd:     {subsystem: "pod", bind: ["env", "secret", "network"], network_share: ["pod"], form: ["image"], access: ["exec", "copy", "log", "console", "forward"], capture: ["filesystem"], grant: {gpu: "shared", device: "shared"}, outbound: ["internet"]}
	bubblewrap:     {subsystem: "pod", bind: ["env", "secret"], tool: "bwrap", form: ["image"], access: ["exec", "log", "console"]}
	libvirt:        {subsystem: "vm", bind: ["env", "secret", "network"], network_share: ["vm"], tool: "virsh", form: ["disk"], access: ["exec", "copy", "log", "console", "display", "forward"], capture: ["filesystem", "process"], grant: {gpu: "exclusive", device: "exclusive"}, outbound: ["internet"]}
	qemu:           {subsystem: "vm", bind: ["env", "secret", "network"], network_share: ["vm"], form: ["disk"], access: ["exec", "copy", "log", "console", "display", "forward"], capture: ["filesystem"], grant: {gpu: "exclusive", device: "exclusive"}, outbound: ["internet"]}
	krun:           {subsystem: "vm", bind: ["env", "secret"], form: ["image"], access: ["copy", "log", "console", "forward"], capture: ["filesystem"], grant: {gpu: "shared"}, outbound: ["internet"]}
	kind:           {subsystem: "kubernetes", bind: ["env", "secret", "network"], network_share: ["kubernetes"], tool: "kind", access: ["exec", "copy", "log", "forward"], capture: ["filesystem"], outbound: ["internet"]}
	k3s:            {subsystem: "kubernetes", bind: ["env", "secret", "network"], network_share: ["kubernetes"], tool: "k3s", access: ["exec", "copy", "log", "forward"], capture: ["filesystem"], outbound: ["internet"]}
	pi:             {subsystem: "agent", bind: ["env", "secret"], tool: "pi", form: ["image"], access: ["exec", "console"], outbound: ["internet"]}
	tmux:           {subsystem: "agent", bind: ["env", "secret"], tool: "tmux", form: ["image"], access: ["exec", "console"], outbound: ["internet"]}
	secret_service: {subsystem: "secret"}
	gpg:            {subsystem: "secret", tool: "gpg"}
	file:           {subsystem: "secret"}
	local:          {subsystem: "local", bind: ["env", "secret"], outbound: ["internet"]}
	volume:         {subsystem: "volume"}
} @vocab(registry)
_driverWord: [for w, _ in _driver {w}]
#DriverWord: or(_driverWord) @owner(core)
_subsystemDriver: {for k, _ in _subsystem {(k): [for w, r in _driver if r.subsystem == k {w}]}}
// D-DRV-1: a subsystem's default is one of its own drivers; a package-level `cue vet DESIGN.cue` checks it.
_subsystemDefault: {for k, r in _subsystem {(k): r.default & or(_subsystemDriver[k])}} @owner(core)

// ── S4 tag tables ────────────────────────────────────────────────────────────
// Every kind word and the node it selects (§15): the data and workflow kinds, then every deployment
// kind a top-level node may be (its row's `top` is not empty).
#KindAlt: {
	source:      {source!: #Source}
	os:          {os!: #Os}
	init:        {init!: #Init}
	builder:     {builder!: #Builder}
	harness:     {harness!: #Harness}
	pipeline:    {pipeline!: #Pipeline}
	skill:       {skill!: #Skill}
	hook:        {hook!: #Hook}
	marketplace: {marketplace!: #Marketplace}
	doc:         {doc!: #Doc}
	for k, r in _deploymentKind if len(r.top) > 0 {(k): _#TopNode[k]}
} @owner(core)
// A top-level node (§11.2 rule 3): the candy is the default entry, selected when no kind key is
// written; it admits no kind key. Registry key `kind:candy` is reserved for it (§4.2).
#NodeAlt: {
	candy: #Candy
	#KindAlt...
} @owner(core)
#Node: or([for _, a in #NodeAlt {a}])

// D-VERB-7: each verb arm declares the phases it can observe, and the first is a check's phase
// unless the check writes another.
#ArtifactPhase:   {phase: *"artifact" | or(_phaseWord)} @owner(spec) // D-VERB-7
#DeploymentPhase: {phase: *"deployment" | "ready"} @owner(core) // D-VERB-7
// M7 — every check verb and its input (§23), in the fact-verb and protocol-verb tables. A fact verb observes the state
// of the system its venue reaches; a protocol verb speaks one generic protocol to an endpoint.
#FactVerbAlt: {
	command:      {command!: #CommandCheck, #ArtifactPhase...}
	file:         {file!: #FileCheck, #ArtifactPhase...}
	package:      {package!: #PackageCheck, #ArtifactPhase...}
	service:      {service!: #ServiceCheck, #ArtifactPhase...}
	process:      {process!: #ProcessCheck, #ArtifactPhase...}
	port: {
		port!: #PortCheck
		if port.endpoint == _|_ {#ArtifactPhase...}
		if port.endpoint != _|_ {#DeploymentPhase...} // D-VERB-10
	}
	user:         {user!: #UserCheck, #ArtifactPhase...}
	group:        {group!: #GroupCheck, #ArtifactPhase...}
	mount:        {mount!: #MountCheck, #ArtifactPhase...}
	kernel_param: {kernel_param!: #KernelParamCheck, #ArtifactPhase...}
	dns:          {dns!: #DnsCheck, #ArtifactPhase...}
	interface:    {interface!: #InterfaceCheck, #ArtifactPhase...}
} @owner(core)
#ProtocolVerbAlt: {
	http:    {http!: #HttpCheck, #DeploymentPhase...}
	kube:    {kube!: #KubeCheck, #DeploymentPhase...}
	cdp:     {cdp!: #CdpCheck, #DeploymentPhase...}
	dbus:    {dbus!: #DbusCheck, #DeploymentPhase...}
	mcp:     {mcp!: #McpCheck, #DeploymentPhase...}
	display: {display!: #DisplayCheck, #DeploymentPhase...}
} @owner(core)
#VerbAlt: {#FactVerbAlt..., #ProtocolVerbAlt...} @owner(core) // D-VERB-6: a verb is a fact or a protocol, nothing else
#Verb: or([for _, a in #VerbAlt {a}])

// Field names of the bodies that can hold named nodes. Optional fields cannot be enumerated
// inside CUE, so these lists are written out; each names exactly the fields of its definitions.
_candyField: ["description", "from", "step", "on", "require", "need", "use", "provide", "package", "os_override", "file", "package_repo", "path_append", "var", "service", "user", "mount", "export", "alias", "module", "packaging", "default", "platform", "build_with", "entrypoint", "tag", "capture"] @owner(core)
_deployField: ["description", "step", "disposable", "preemptible", "resume", "update_gate", "concurrency", "instrument", "ephemeral", "need", "use", "provide", "require", "create", "connect", "from", "publish", "mount", "placement", "node", "config", "env", "builder_image", "default", "admission_policy", "kubeconfig_context", "storage", "ingress", "kubeconfig", "kubevirt", "label", "annotation", "type", "host", "lease", "external", "pull"] @owner(core)

_kindWord: [for w, _ in #KindAlt {w}]
_verbWord: [for w, _ in #VerbAlt {w}]
_reserved: strings.Join(list.Concat([_kindWord, _deploymentKindWord]), "|") @owner(core)

// D-SCH-6: node names never collide with kind words, directives or body field names (S8).
#TopName:        #Name & !~"^(\(strings.Join(_directiveWord, "|"))|\(_reserved))$" & !~"^check-" @owner(core) // D-CHK-2: `check-` is the reserved prefix of a check instance (D-NAME-2)
#InnerCandyName: #Name & !~"^(\(strings.Join(_candyField, "|"))|\(_reserved))$" @owner(core)
#InnerNodeName:  #Name & !~"^(\(strings.Join(_deployField, "|"))|\(_reserved))$" @owner(core)
// A namespace is a named scope (§2) and the first segment of a namespaced reference (D-REF-1).
// D-KIND-4: a namespace is never a kind word or a directive, so a plugin's kind cannot shadow a
// first-party one.
#Namespace: #TopName @owner(core)

// ── document (§11.2) ─────────────────────────────────────────────────────────
// One schema for a repository's document and the local document (§20). The host fields — driver,
// resource, local_install, section, port_range — are written only in the local
// document (§12.4).
// D-DEF-5: `null` is a value of no shape, so a document is checked without it.
#Document: {
	repo?:     #Repo
	plugin?:   #PluginSet // D-PLUG-4
	import?:   {[#Namespace]: #ImportRef}
	discover?: [...#RelPath] & list.UniqueItems() // D-LOAD-7
	default?:  #DocumentDefault // the document's step of the defaults chain (§14.5)
	driver?:          #Driver
	resource?:        {[#Name]: #Resource} // the host resources a lease may take (D-HW-4)
	local_install?:   bool                         // the switch of D-STORE-9
	section?:         {[#Name]: #Opaque}          // S10: each plugin's own section, under its own schema
	port_range:       *_defaultPortRange | #PortRange // where derived and `auto` ports are leased from; the schema default is the last step of D-DEF-3 (§17.1, D-PUB-3)
	[#TopName]: #Node
} @owner(core)

// D-REF-3: the one written form of a repository at a tag or a rev: `@<host>/<owner>/<name>:<tag or rev>`.
// Forty hexadecimal digits are a rev, anything else is a tag (D-REF-11).
#RepositoryRef: =~"^@[a-z0-9-]+\\.[a-z0-9.-]+/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+:[A-Za-z0-9_][A-Za-z0-9._/+-]*$" & !~"\\.\\.|//|[/.]$" @owner(core)
#ImportRef: or([#RepositoryRef, {path!: #Text}]) @owner(core)
// D-PLUG-4: a `plugin:` entry is a repository reference. Its key is the plugin's word, the
// repository's name after `plugin-` (D-PLUG-1), so one plugin has one key in every document.
#PluginSet: {[#Name]~(K, _): #RepositoryRef & =~"/plugin-\(K):"} @owner(core) // D-PLUG-4


// ════ M1 — content: what a candy installs; an `os_override` overrides the same shape ════
// D-IR-6: an OS package carries nothing; a manager package may carry its plugin's config.
// D-IR-5: a manager's attributes are that config, never fields of the package entry itself.
// A package is named, once: a bare name for an OS package or a manager package, or a mapping for
// a manager package that carries its manager's config (D-IR-6). The set is a block list of names.
#PackageEntryAlt: {name: #Package, managed: #ManagedPackage} @owner(spec)
#PackageSet: [...or([for _, a in #PackageEntryAlt {a}])] // D-CANDY-2: names, never a map
#ManagedPackage: {name!: #ManagerLocator, #ManagerPackage...} @owner(spec)
#ManagerPackage: {config?: #Opaque} @owner(spec) // S10: the owning manager plugin's config
#Content: {
	package?:      #PackageSet
	_packageName: {for i, e in *package | [] {if (e & string) != _|_ {(e): i}, if (e & string) == _|_ {(e.name): i}}} // each name once
	package_repo?: {[#Name]: #PackageRepo}
	file?:         {[#AbsPath]: #File}
	path_append?:  [...#AbsPath]
	// var: a candy's declared variables. A `${NAME}` in a step, a path or a download URL
	// resolves from var union the names charly supplies (D-SCH-7), and the same map rides the candy's
	// metadata so a check instance's runner can supply it to a `check:` step.
	var?: {[=~"^[A-Z_][A-Z0-9_]*$" & !~"^(HOME|USER|UID|GID|ARCH|BUILD_ARCH)$"]: string} // D-SCH-7: never a name charly supplies
	service?:      {[#Name]: #Service}
	user?:         {[#Name]: #User}
	mount?:        {[#Name]: #MountPoint}
	export?:       {[#Name]: #Export}
} @owner(candy)
#CandyFields: {
	description!: #Text // D-KIND-3
	step?:        [...#Step]
	on?:          [...#CheckOn] & list.UniqueItems() // D-CHK-1: the deployments its checks run on, each realized as a check instance (D-CHK-2)
	require?:     #RefSet @ref(candy) // D-CANDY-2: candies only, by reference
	need?:        #CandyNeed
	use?:         #CandyUse
	provide?:     #Provide
	#Content...
	os_override?: {[#Name]: #Content} // per `os` family or node (D-SRC-2)
	alias?:       {[#Name]: #Alias}   // D-CANDY-12: host names for commands of a deployment of the box
	module?:      #Module             // a plugin candy (§4.1)
	packaging?:   #Packaging
	default?:     #NodeDefault        // what applies to the deployments made from a box that composes it (§14.5)
} @owner(candy)
// The native-package metadata of charly's own packages (D-CANDY-6), which `plugin-release-package` reads.
#Packaging: {
	name!:    #Name
	format!:  [...or(_packageFormatWord)] & list.UniqueItems()
	depend?:  {[or(_packageFormatWord)]: #NameSet} // what core itself needs, per package format
	variant?: {[#Name]: #PackagingVariant}         // D-CANDY-6
} @owner(spec)
// A variant is one package of the family (D-CANDY-6). The variant keyed by the packaging `name`
// is the package of that name; every other variant `<v>` is the package `<name>-<v>`. `plugin`
// names the plugins the variant ships beside the binary; `depend` names the others whose packages
// it brings (a built-in plugin, which the binary carries, D-PLUG-11). Both name a plugin by its WORD, never by its
// `plugin-<word>` file, which the packaging derives from the word (D-PLUG-1). The variant's
// packages are `depend` of its format, plus the union of the `package:` of every plugin either
// list names: never a transcribed list.
#PackagingVariant: {
	plugin?: #NameSet
	depend?: #NameSet
} @owner(spec)

// Box build settings: declared only on a box.
#BoxFields: {
	platform?:   [...or(_platformWord)] & list.UniqueItems()
	build_with?: {[#BuildManager]: #Ref} @ref(builder) // D-IR-7: only a build-time manager has a builder
	entrypoint?: [...#Text]
	tag?:        #ImageTag
	capture?:    #CaptureWord // D-CAPTURE-4: what a capture takes
} @owner(candy)

#Candy: { // D-HW-5, D-SCH-5: closed — no raw runtime settings, no removed field
	#CandyFields...
	from?: #Ref @ref(source, box, pod, vm) // a box is a candy with `from:`
	if from != _|_ {#BoxFields...} // D-CANDY-1
	[#InnerCandyName]: #InnerCandy
} @owner(candy)
#InnerCandy: { // D-CANDY-2: no `from` — an inner candy never starts a stack
	#CandyFields...
	[#InnerCandyName]: #InnerCandy
} @owner(candy)

#PackageRepo: {url!: #Url, gpgkey?: #Url} @owner(spec)
// D-VOL-1: a mount point a candy declares — the guest path, the lease mode a writer takes, whether this
// box writes it, and how its volume is filled. Which volume it mounts, and where that volume is stored,
// is the deployment's.
#MountPoint: {
	path!:    #GuestPath
	lease:    *"exclusive" | #LeaseModeWord // D-VOL-6: one writer unless the box declares concurrent writers safe
	writable: *true | bool
	pull?:    [...#Pull] // D-PULL-1
} @owner(candy)
#Export: {path!: #AbsPath, mode?: #FileMode} @owner(candy)
// D-CANDY-12: the command a host alias runs inside the deployment; absent, the alias's own name.
#Alias: {command?: #Name} @owner(spec)
// A download, pinned where it carries a `sha256`: a disk source, an iso source, a downloaded or extracted file.
#Download: {url!: #Url, sha256?: #Sha256} @owner(spec)

// D-IR-8: whose the file is: `scope`, or an `owner` by name, never both (D-VAL-33).
#FileFields: {mode?: #FileMode, scope?: #ScopeWord, owner?: #Account, linux_capability?: #NameSet} @owner(spec)
#FileAlt: { // D-IR-4
	content:  {content!: string, #FileFields...}
	copy:     {copy!: #RelPath, #FileFields...} // D-SCH-7
	dir:      {dir!: true, #FileFields...}
	link:     {link!: #AbsPath, #FileFields...}
	download: {download!: #Download, #FileFields...}
	extract:  {extract!: #Download, #FileFields...}
} @owner(spec)
#File: or([for _, a in #FileAlt {a}])

#Service: {
	exec?:        #InitNeutral
	user?:        #Name
	restart:      *"always" | or(_restartWord)
	after?:       #NameSet
	env?:         {[#EnvName]: #InitNeutral}
	working_dir?: #AbsPath
	skill_dir?:   #AbsPath // the skill tree this harness reads when a step names no skill; a skill installs there (§15)
	agent_dir?:   #AbsPath // the agent-definition tree this harness reads; an agent definition installs there (§15)
	scope:        *"system" | or(_scopeWord)
	stop_timeout?: #Duration // how long a stop waits before the process is killed
} @owner(spec)
#User: {uid?: #Count, group?: #NameSet, shell?: #AbsPath} @owner(spec)

// ════ M4 — capabilities: one table of types; a need and a provide are rows of it (§8, §9) ════
// A capability type: what its entries are keyed by, what a need entry and a provide entry add,
// whether it is a leasable host resource, and — for a type whose keys name nodes — the kinds they
// may name (`ref`, S9). Only a leasable type's entry is
// `exclusive` or not (D-HW-8), so `exclusive` on any other type is not a field.
#CapabilityRow: {
	key!:     _
	need?:    _
	provide?: _
	use?:     _ // what a `use:` entry carries: its need entry's fields, and a `default` where the type has a value
	lease:    *false | bool
	ref?:     [...string]
} @owner(spec)
// D-SEC-2: a secret reaches the venue as a variable its name gives, so an entry names no venue path.
// What a `use:` entry carries is the host file the value is read from instead of the selected secret driver.
// A file the host lacks leaves the use unbound (D-CAP-1).
#SecretUse: {
	src?: #HostPath // D-STORE-13
} @owner(secret)
// D-CAP-7: a type says what a node is given, never where it runs; nesting is tree position (D-NEST-7).
_capability: [#Word]: #CapabilityRow
_capability: {
	env:        {key: #EnvName, need: {}, use: #EnvUse, provide: #EnvProvide}
	parameter:  {key: #Name, need: #ParameterNeed, use: #ParameterUse, provide: #ParameterProvide} // D-SCH-9
	secret:     {key: #Name, need: {}, use: #SecretUse}
	endpoint:   {key: #Name, need: #EndpointNeed, use: #EndpointNeed, provide: #Endpoint}
	network:    {key: #Name, need: {}, use: {}, provide: {}}
	harness:    {key: #Ref, need: {}, use: {}, ref: ["harness"]}
	gpu:        {key: or(_gpuWord), need: #GpuNeed, use: #GpuNeed, lease: true}
	device:     {key: or(_deviceWord), need: {}, use: {}, lease: true}
	cpu:        {key: or(_cpuWord), need: #CountNeed, use: #CountNeed, lease: true}
	memory:     {key: or(_memoryWord), need: #SizeNeed, use: #SizeNeed, lease: true}
	storage:    {key: or(_storageWord), need: #SizeNeed, use: #SizeNeed, lease: true}
	isolation:  {key: #IsolationWord, need: {}, use: {}} // D-HW-7: a boundary is a need, never a runtime setting
	privilege:  {key: or(_privilegeWord), need: {}, use: {}}
	outbound:   {key: #OutboundWord, need: {}, use: {}} // D-HW-15: reach beyond the bound networks is a need or a use
	driver_api: {key: #DriverWord, need: {}, use: {}}
	for _, r in _pluginRoleWord {(r): {key: #Word, need: {}, use: {}, provide: {}}}
	host: {key: #ServedRow, need: {}, use: {}} // D-ROLE-7: what a command asks core for
} @vocab(registry)
_capabilityWord: [for w, _ in _capability {w}]
// The capability types that are solved at load and bound at realize (the heading *When a binding is made*), what one binding of each carries, and whether a
// driver applies it (D-CAP-9); one that no driver applies is recorded in the deployment's state. A secret's
// binding holds its name and never its value (D-SEC-1).
#BoundRow: {applied: *false | bool, bound!: _} @owner(core)
#BoundTable: {[or(_capabilityWord)]: #BoundRow} @owner(core) // a row of a type that is no capability word is an error
_bound: #BoundTable
_bound: {env: {applied: true, bound: #BoundEnv}, secret: {applied: true, bound: {}}, endpoint: {bound: #Endpoint}, network: {applied: true, bound: {}}, harness: {bound: {}}} @vocab(registry)
#BoundEnv:      {value!: #InitNeutral} @owner(core)
_appliedWord: [for w, r in _bound if r.applied {w}]
// D-CAP-4: one binding of a type — the name of the need or use and what the type owner's `bind` returned. A secret's holds its name
// and never its value (D-SEC-1); an `endpoint` or `harness` binding is recorded and applied by no driver.
#BindingFields: {name!: #Text} @owner(core)
#BindingAlt: {for t, r in _bound {(t): {(t)!: r.bound, #BindingFields...}}} @owner(core)
#Binding: or([for _, a in #BindingAlt {a}])
_leasableWord: [for w, r in _capability if r.lease {w}]
// D-CAP-1: a capability's strength is the key it is written under — `need:` MUST be set, `use:` CAN
// be set — never a field of the entry. Only a `use:` entry carries a `default`.
#LeaseFields: {exclusive: *false | bool} @owner(spec) // D-HW-8
#Need: {for t, c in _capability if c.need != _|_ {
	(t)?: {[c.key]: {c.need..., if c.lease {#LeaseFields...}}}
}} @owner(core)
#Use: {for t, c in _capability if c.use != _|_ {
	(t)?: {[c.key]: {c.use..., if c.lease {#LeaseFields...}}}
}} @owner(core)
#Provide: {for t, c in _capability if c.provide != _|_ {(t)?: {[c.key]: c.provide}}} @owner(core)
#EnvProvide: {value!: #InitNeutral} @owner(env) // D-CANDY-3
// A parameter: a value a node takes from whoever references it. A candy's is a bounded choice,
// never a substitution (D-SCH-9); a pipeline's is any text.
#ParameterNeed:    {description?: #Text, one_of?: #TextSet} @owner(spec)
#ParameterUse:     {#ParameterNeed..., default?: #Text} @owner(spec)
#ParameterProvide: {value!: #Text} @owner(parameter)
#EnvUse:           {default?: #InitNeutral} @owner(env)
// D-SCH-9: a candy's parameter is a bounded choice, so its entry carries `one_of`.
#CandyParameterNeed: {#ParameterNeed..., one_of!: #TextSet} @owner(candy)
#CandyParameterUse:  {#ParameterUse..., one_of!: #TextSet} @owner(candy)
#CandyNeed: {#Need..., parameter?: {[#Name]: #CandyParameterNeed}} @owner(candy) // D-SCH-9
#CandyUse:  {#Use..., parameter?: {[#Name]: #CandyParameterUse}} @owner(candy) // D-SCH-9
#EndpointNeed: {protocol!: #ProtocolWord} @owner(endpoint)
#CountNeed: {count!: #Count} @owner(cpu)
#SizeNeed: {size!: #Size} @owner(spec)
#GpuNeed: {memory?: #Size} @owner(gpu) // D-HW-11: the device memory a deployment needs on the card
// An endpoint the content serves: its port and transport, and the protocol, path and host name it
// is reached by. The five together are its address, and endpoints may share a port (D-CAP-8). A
// deployment publishes endpoints by name, one publication per shared port (D-VAL-13).
#Endpoint: {
	port!:     #Port
	transport: *"tcp" | or(_transportWord)
	protocol?: or(_protocolWord)
	path?:     #AbsPath
	host?:     #Hostname
} @owner(spec)
// An endpoint resolved where a check runs (D-VERB-8): its address with the `host` and `port`
// that reach it there.
#ResolvedEndpoint: {#Endpoint..., host!: #Hostname} @owner(spec)

// ── steps (§11.2 rule 5, §23) ─────────────────────────────────────────────────
// D-VERB-3: a matcher is exactly one comparison (S4); `not` and `json` compose any matcher.
#MatcherAlt: {
	equals:   {equals!: #Scalar}
	contains: {contains!: #Text}
	matches:  {matches!: #Text}
	not:      {not!: #Matcher}
	json:     {json!: #JsonMatch}
	lt:       {lt!: number}
	le:       {le!: number}
	gt:       {gt!: number}
	ge:       {ge!: number}
} @owner(core)
#Matcher: or([for _, a in #MatcherAlt {a}])
#AddressAlt:    {one: #Matcher, list: [...#Matcher]} @owner(core)
#AddressChecks: or([for _, a in #AddressAlt {a}]) // one comparison or a list of required addresses
#JsonMatch: {path!: #Text, match?: #Matcher} @owner(core) // no `match`: the path exists

#StepFields: {
	id?:     #Name
	run_as?: #Account
	timeout: *"60s" | #Duration
} @owner(core)
// The one repetition model of a check and a stage: until a deadline, for a bounded attempt count, or
// until the tries stall — `stall` tries in a row whose score, the number of checks a try passed, beats
// no earlier try's — each try `interval` apart (D-VERB-3, D-FLOW-2).
#Retry: {
	until?:   #Duration
	attempt?: #Count // D-FLOW-2
	stall?:   #Count // D-FLOW-2: end after this many tries in a row that pass no more checks than the best before them
	interval: *"2s" | #Duration
} @owner(core)
// Where a check runs: the venue of the deployment it belongs to (the default), the host charly
// runs on, or another node's venue — a box's is the check instance realized from it (D-CHK-2). A
// candy's `on:` is a list of these: the entries its checks run on (D-CHK-1).
#CheckOnAlt: {
	host: {host!: {}}
	node: {node!: #Ref @ref(box, pod, vm, local, kubernetes)}
} @owner(spec)
#CheckOn: or([for _, a in #CheckOnAlt {a}])
// A check step without its verb: the loader unifies it with the one verb arm the step names.
#CheckFields: {
	check!: #Text
	#StepFields...
	retry?:      #Retry
	on?:         #CheckOn
	if on != _|_ {phase: "deployment"} // D-VERB-7
	exit_status: *0 | int
	stdout?:     #Matcher
	stderr?:     #Matcher
	expect_non_zero?: bool // the command must FAIL: assert any non-zero exit
	skip_exit?:  int        // the code that means "ran nothing", so the step is skipped rather than failed
} @owner(core)
// D-IR-2: an install step declares its idempotence: `creates` or `unless`.
#GuardAlt: {
	creates: {creates!: #AbsPath}
	unless:  {unless!: #Text}
} @owner(spec)
#Guard: or([for _, a in #GuardAlt {a}])
// A run step does one thing: it runs a command, or it renders a document. Exactly one, never both.
// D-IR-8: who runs it: `scope`, or a `run_as` by name, never both (D-VAL-33). A check takes no `scope`.
#RunFields: {guard!: #Guard, background?: bool, scope?: #ScopeWord, #StepFields...} @owner(core)
// D-VERB-5: a run step either runs a command or renders a document, and the arms below enumerate the
// choice so it is enforced rather than described.
#RunCommand: {run!: #Text, command!: #Text, #RunFields...} @owner(core)
#RunRender:  {run!: #Text, render!: #Render, #RunFields...} @owner(core)
// The document a run step renders: the schema it is checked against, the value the schema shapes, and
// where it is written. `config` is S10's open struct because the value map is the schema's, not ours.
#RenderFields: {
	config!:  #Opaque   // the value map, shaped by the schema or filled into the skeleton // S10: the fields are that document's
	out!:     #AbsPath  // where the rendered document is written
	var?:     {[#Name]: #Text} // the substitutions the render is given, by name
	format?:  *"yaml" | "json" // the document format
	strict?:  bool      // fail the step when the document does not satisfy its source
	report?:  #Opaque   // the report the render emits // S10: the report format is the renderer's
} @owner(core)
// A render starts from a SCHEMA or from a SKELETON, never both: the same choice, made once.
#RenderAlt: {
	schema:   {schema!: #Text, #RenderFields...}      // a document checked against a schema
	skeleton: {skeleton!: #AbsPath, #RenderFields...} // a file the render fills in
} @owner(core)
#Render: or([for _, a in #RenderAlt {a}])
// What a harness is shown besides the deployment's state: the venue accesses it may read.
// A per-call model override: the harness node carries the default, a step may narrow it for one call.
// What a run may reuse: the directory it keeps, the key that identifies a result, and the field of the
// reply the key is read from.
#AgentCache: {path!: #HostPath, key!: #Text, field?: #Text} @owner(spec) // D-STORE-13: a host directory
#Llm: {base_url?: #Text, model?: #Text, timeout?: #Duration, request?: #Opaque} @owner(spec) // S10: the request body is the model server's shape
// the media types a harness is shown; the external identifier is the row's native (D-NAME-3)
_imageType: [#Word]: #NativeRow
_imageType: {png: {native: "image/png"}, jpeg: {native: "image/jpeg"}, webp: {native: "image/webp"}, gif: {native: "image/gif"}} @vocab(core)
_imageTypeWord: [for w, _ in _imageType {w}]
#HarnessStepFields: {
	harness?:  #Ref @ref(harness)
	evidence?: [...or(_accessWord)] & list.UniqueItems()
	artifact?: #AbsPath // the image the harness is shown; a judgement about a screen is still a harness step
	image?:    [...#AbsPath] // further images shown beside `artifact`
	mime?:     or(_imageTypeWord) // what the images are
	expect?:   #Matcher // what the reply must match, in the one matcher vocabulary
	llm?:      #Llm // this call's model and request knobs, where they differ from the harness node's
	skill?:    #RefSet @ref(skill) // the skills the run is given
	tool?:     [...#Text] // the tools it may call
	output?:   {[#Name]: #Opaque} // the reply contract, per output name // S10: the shape is the caller's
	turn?: #Count // the turn ceiling for this run
	cache?:    #AgentCache // reuse of a committed result between runs
	checkout?: [...#Repo] // the repositories placed before the run
	#StepFields...
} @owner(core)

// D-VERB-5, D-VERB-1: one step alternative per intent (`_intent`): `run` carries its `command` and
// `guard`; a check carries exactly one verb; the harness intents carry no verb. The loader selects
// the alternative by the intent key (D-LOAD-5).
#StepAlt: {
	run:           or([#RunCommand, #RunRender]) // D-VERB-7: an install action has no phase
	check:         {#CheckFields..., #Verb...}
	harness_check: {harness_check!: #Text, #HarnessStepFields..., #DeploymentPhase...}
	harness_run:   {harness_run!: #Text, #HarnessStepFields...}
} @owner(core)
#Step: or([for _, a in #StepAlt {a}])

// ── the OCI label contract (§16.6) ────────────────────────────────────────────
// D-CANDY-8: an artifact carries one label per concern: each field below is the label
// `ai.opencharly.<field>`, and its value is the JSON encoding of that concern's authoring definition,
// so the contract restates no shape (D-SCH-1).
// D-CANDY-9: a label step is a check, never an install step.
#LabelStepAlt: {
	check:         #StepAlt.check
	harness_check: #StepAlt.harness_check
} @owner(spec)
#LabelStep: or([for _, a in #LabelStepAlt {a}])
// The declared mount points the artifact carries, read from labels alone (D-CANDY-4).
#LabelMount: {name!: #Name, path!: #GuestPath, lease?: or(_leaseModeWord), writable?: bool} @owner(spec)
// A skill the stack's composed chain carries: `name` is the `skill:` node's key, its identity in the
// project, and the rest is that node's `#Skill` value.
#LabelSkill: {name!: #Name, #SkillFields...} @owner(spec)
#Labels: {
	box!:     #Ref            // the box's identity (D-NEST-4)
	rev?:     #Rev            // the rev of the project it was built from: its reference's, or the commit of the command's checkout when that has no changes; none otherwise, nor under an override (D-REF-9)
	tag?:     #RepositoryTag  // the tag that rev was reached by, when it was reached by one
	os!:      #Ref            // the `os` node its content was resolved against (§16.4)
	service?: {[#Name]: #Service}
	need?:    #Need
	use?:     #Use
	provide?: #Provide
	step?:    [...#LabelStep]
	mount?:   [...#LabelMount]
	alias?:   {[#Name]: #Alias}
	skill?:   [...#LabelSkill]
} @owner(spec)
// One entry of `step` in a box's and a deployment's resolved value: a check of the stack and the node that wrote it.
#ResolvedCheck: {node!: #Ref, step!: #LabelStep} @owner(core) // D-DEP-10
// D-DEP-8: a deployment's checks observe the deployment.
#DeploymentStepAlt: {
	run:           #StepAlt.run
	check:         {#StepAlt.check..., #DeploymentPhase...}
	harness_check: #StepAlt.harness_check
	harness_run:   #StepAlt.harness_run
} @owner(spec)
#DeploymentStep: or([for _, a in #DeploymentStepAlt {a}])

// The verb inputs (S1), one definition per verb, named #<Verb>Check; an operation table is
// #<Verb>CheckAlt (D-VERB-4). A fact verb's input is the thing it identifies, whether that thing is
// `present` (exists and is active: installed, running, mounted, resolvable, up, listening), and a
// matcher per attribute it observes (D-ROLE-5).
#PresenceFields: {present: *true | bool} @owner(spec)
#CommandCheck:     #Text @owner(command)
#FileCheck:        {path!: #AbsPath, #PresenceFields..., content?: #Matcher, mode?: #FileMode, owner?: #Text, group_of?: #Text, sha256?: #Matcher, size?: #Matcher, link_target?: #Matcher, filetype?: or(_fileTypeWord)} @owner(file)
#PackageCheck: {name!: #OsPackage, #PresenceFields..., version?: #Matcher, package_map?: {[#Name]: #OsPackage}} @owner(package) // D-VERB-2
// `package_map` is the per-OS name override the check resolves BEFORE reading the package, so one
// authored check spans operating systems whose package names differ (`openssh` here, `openssh-server` there).
#ServiceCheck:     {name!: #Text, #PresenceFields..., enabled?: bool, scope?: *"system" | #ScopeWord, none_failed?: bool, ignore?: #TextSet} @owner(service)
#ProcessCheck:     {name!: #Text, #PresenceFields...} @owner(process)
// D-VERB-10: a port that a program listens on where the check runs, or an endpoint the stack provides.
#PortCheckAlt: {
	port:     {port!: #Port, #PresenceFields...}
	endpoint: {endpoint!: #Name, #PresenceFields...}
} @owner(port)
#PortCheck: or([for _, a in #PortCheckAlt {a}])
#UserCheck:        {name!: #Text, #PresenceFields..., uid?: #AccountNumber, gid?: #AccountNumber, group?: #TextSet, not_group?: #TextSet, home?: #AbsPath, shell?: #AbsPath, linger?: bool} @owner(user)
#GroupCheck:       {name!: #Text, #PresenceFields..., gid?: #AccountNumber, user?: #TextSet} @owner(group)
#MountCheck:       {path!: #AbsPath, #PresenceFields..., fstype?: #Matcher, writable?: bool, opt?: #TextSet, source?: #Text} @owner(mount)
#KernelParamCheck: {name!: #Text, #PresenceFields..., value?: #Matcher} @owner(kernel-param)
#DnsCheck:         {name!: #Hostname, #PresenceFields..., address?: #AddressChecks, server?: #Text} @owner(dns)
#InterfaceCheck:   {name!: #Text, #PresenceFields..., address?: #AddressChecks, mtu?: #Matcher} @owner(interface)
// D-VERB-8: an http check reaches a URL, or a provided endpoint by its name: the endpoint form takes
// its scheme, host, port and path from that endpoint where the check runs, never from the author.
#HttpRequestFields: {
	request_method: *"get" | or(_requestMethodWord)
	status?:        int
	body?:          #Matcher
	header?:        {[#HeaderName]: #Matcher}
	request_body?:  #Text
	allow_insecure?: bool
	follow_redirect?: bool
	ca_file?:       #AbsPath
} @owner(http)
#HttpCheckAlt: {
	url:      {url!: #Url, #HttpRequestFields...}
	endpoint: {endpoint!: #Name, #HttpRequestFields...}
} @owner(http)
#HttpCheck: or([for _, a in #HttpCheckAlt {a}])

// D-VERB-4: one operation key per multi-operation verb; a wait is the `retry` modifier.
// D-VERB-4: the cluster check's operations are observations. A wait is the `retry` modifier and a
// transition is a run step; what remains is the node list, a pod list, any resource the API serves
// (an ingress, a storage pool, a service, a VirtualMachine, a DataVolume ...) and a raw read.
#KubeCheckAlt: {
	node:     {node!: #KubeCheckNode}
	pod:      {pod!: #KubeCheckPod}
	resource: {resource!: #KubeCheckResource}
	raw:      {raw!: #KubeCheckRaw}
} @owner(kube)
#KubeCheck: or([for _, a in #KubeCheckAlt {a}])
#KubeCheckNode:     {count?: #Count} @owner(kube)
#KubeCheckResource: {kind!: #Text, name!: #Text, namespace?: #Label, ready: *true | bool, value?: #Matcher} @owner(kube)
#KubeCheckRaw:      {path!: #Text, value?: #Matcher} @owner(kube)
#KubeCheckPod:      {namespace?: #Label} @owner(kube)
#CdpCheckAlt: {
	status:     {status!: #CdpCheckEndpoint}
	tab:        {tab!: #CdpCheckEndpoint}
	text:       {text!: #CdpCheckText}
	screenshot: {screenshot!: #CdpCheckScreenshot}
} @owner(cdp)
#CdpCheck: or([for _, a in #CdpCheckAlt {a}])
// D-CAP-8: the browser is reached by the name of the endpoint the stack provides for it. D-VERB-1: a
// `url` is loaded in a page of the check's own, which is gone when the check ends; no open tab changes.
#CdpCheckEndpoint:   {endpoint!: #Name} @owner(cdp)
#CdpCheckText:       {endpoint!: #Name, url!: #Url} @owner(cdp)
#CdpCheckScreenshot: {endpoint!: #Name, url?: #Url} @owner(cdp)
#DbusCheckAlt: {
	name:     {name!: #DbusCheckName}
	property: {property!: #DbusCheckProperty}
} @owner(dbus)
#DbusCheck: or([for _, a in #DbusCheckAlt {a}])
// `name` absent lists the bus's names; present asserts that name owns the bus (D-NAME-1).
#DbusCheckName:     {bus: *"session" | or(_busWord), name?: #Text} @owner(dbus)
#DbusCheckProperty: {bus: *"session" | or(_busWord), service!: #Text, path!: #AbsPath, interface!: #Text, name!: #Text} @owner(dbus)
#McpCheckAlt: {
	ping: {ping!: #McpCheckEndpoint}
	tool: {tool!: #McpCheckTool}
	call: {call!: #McpCheckCall}
} @owner(mcp)
#McpCheck: or([for _, a in #McpCheckAlt {a}])
#McpCheckEndpoint: {endpoint!: #Name} @owner(mcp)
// `name` absent lists the server's tools; present asserts that tool exists (D-NAME-1: a list-valued
// observation keeps its singular key).
#McpCheckTool: {endpoint!: #Name, name?: #Text} @owner(mcp)
#McpCheckCall: {endpoint!: #Name, tool!: #Text, config?: #Opaque} @owner(mcp) // S10: the tool's own input
// One observation of a screen, over whatever display transport the venue serves (VNC, SPICE, a
// compositor, an IP-KVM): what it shows or holds. A recording is `instrument`; a judgement about a
// screen is a `harness_check` whose `evidence` includes `display`. D-VERB-1: no operation presses a key,
// moves a window or starts a program; an action on a screen is the command of a `run:` step.
// D-VERB-4: one operation key per arm. These are the operations authored documents dispatch
// through the display check; a compositor-specific operation stays with the compositor that owns it.
#DisplayCheckAlt: {
	status:     {status!: {}}
	screenshot: {screenshot!: #DisplayScreenshot}
	window:     {window!: #DisplayWindow}
	clipboard:  {clipboard!: {}}
	surface:    {surface!: #DisplaySurface}
	screen:     {screen!: #DisplayScreen}
} @owner(display)
#DisplayCheck: or([for _, a in #DisplayCheckAlt {a}])
#DisplayWindow:  {app_id?: #Text, title?: #Text} @owner(display)
#DisplayScreenshot: {
	artifact?:            #AbsPath
	artifact_min_bytes?:  #Count
	artifact_min_dimensions?: #Text
	artifact_not_uniform?:    bool
	artifact_contains_text?:  #Text
} @owner(display)
// The compositor's own surfaces, named as CONCEPTS rather than as one compositor's operations: a
// layer-shell surface (a bar, a background, an overlay, a launcher) and an output. The operation
// that lists them is the compositor's; what the design asserts is the surface itself.
#DisplaySurface:  {name?: #Text, #PresenceFields..., width?: #Count, height?: #Count} @owner(display)
#DisplayScreen:   {name?: #Text, #PresenceFields..., width?: #Count, height?: #Count} @owner(display)


// ════ data nodes: sources, operating systems, inits, builders (§15, §16) ════
#SourceFields: {description!: #Text, os?: #Ref @ref(os)} @owner(source) // §16.3: required where a box, pod, vm or agent starts from it (D-VAL-19)
// D-SRC-1: exactly one origin.
#SourceAlt: {
	oci:       {oci!: #ImageRef, #SourceFields...}
	disk:      {disk!: #Download, #SourceFields...}
	iso:       {iso!: #SourceIso, #SourceFields...}
	bootstrap: {bootstrap!: #SourceBootstrap, #SourceFields...}
} @owner(source)
#Source: or([for _, a in #SourceAlt {a}])
#SourceIso: {#Download..., config?: #Opaque} @owner(source) // S10: the installer's own answer file
#SourceBootstrap: {builder!: #Ref @ref(builder), package?: #PackageSet} @owner(source)

#Os: {
	description!:     #Text
	family!:          #Name
	version?:         #Text
	package_manager!: #PackageManager
	init!:            #OsInit // D-CANDY-3: the os owns the init
	boot?:            #Boot
	// §16.4: the os of the stack's source owns every CONVERSION -- the build vocabulary below is
	// that ownership made checkable (batch 53).
	inherit?:         [...#Name] // the os words whose vocabulary this one extends
	inherit_package?: [...#Package] // the packages every build of this os gets
	bootstrap?:       #OsBootstrap // how a root filesystem of this os is made
	workaround?:      #Text // a known defect of this os, and what the build does about it
	format?:          {[#PackageManager]: #OsFormat} // the per-manager format render
	base_user?:       #Name // the account an image of this os adopts
	bootstrapper?:    #OsBootstrapper // the from-scratch tools this os can be bootstrapped with
	bootloader?:      #Name // the bootloader an installer of this os writes
	disk_layout?:     #OsDiskLayout // the partitions an installer of this os creates
	installer?:       #OsInstaller // what an unattended install of this os reads
} @owner(os)
#OsBootstrap:    {install?: #Text, package?: [...#Package], cache_mount?: [...#AbsPath]} @owner(os) // the command that fills the root, what it installs, what it caches between runs
#OsFormat:       {validate?: [...#Text], local_package?: [...#Package]} @owner(os) // the rules a rendered unit must pass, and the packages only this os can supply
#OsBootstrapper: {pacstrap?: #Text, debootstrap?: #Text} @owner(os) // the from-scratch tool, by the family that has one
#OsDiskLayout:   {efi?: #AbsPath, root?: #AbsPath, swap?: #AbsPath} @owner(os) // the partitions an installer writes
#OsInstaller:    {answer?: #AbsPath, volume?: #Name} @owner(os) // the answer file an unattended install reads, and the volume it is served on
#OsInit: {for r, _ in _initRole {(r)!: #Ref @ref(init)}} @owner(os)
// The boot content of the disk form: the firmware it boots under (§14.2).
#Boot: {firmware: *"uefi" | or(_firmwareWord)} @owner(os)
// Vocabulary data (D-KIND-2). One renderer per unit format serves every init.
#Init: {
	description!: #Text
	format!:      or(_serviceFormatWord)
	unit_dir?:    #AbsPath
	entrypoint?:  [...#Text]
} @owner(init)
// One builder implementation serves every row: a root-filesystem bootstrap (its command fills
// /rootfs), or a build-time manager's packages. A manager row always runs in its box; a bootstrap
// runs in its box when it names one, and on the build host otherwise. Each payload names its box.
#BuilderFields: {description!: #Text} @owner(builder)
#BuilderAlt: { // D-PLUG-2: a builder row does exactly one thing
	bootstrap: {bootstrap!: #BuilderBootstrap, #BuilderFields...}
	manager:   {manager!: #BuilderManager, #BuilderFields...}
} @owner(builder)
#Builder: or([for _, a in #BuilderAlt {a}])
#BuilderBootstrap: {command!: #Text, box?: #Ref @ref(box)} @owner(builder)
// The authored shape: one entry per manager word, each naming the box that provides it.
#BuilderManager:   {[#BuildManager]: #Ref @ref(box)} @owner(builder)

// ════ workflow, harness and documentation kinds (§15) ════
// What a harness may do to the surface it drives (D-VERB-5, D-HW-5): a read-only one observes, a bounded one
// acts inside what its `tool` list allows, and an unrestricted one needs the acknowledgement below.
_permission: {standard: {}, bounded: {}, unrestricted: {}} @vocab(core)
_permissionWord: [for w, _ in _permission {w}]
#PermissionWord: or(_permissionWord) @owner(core)
#Harness: {
	description!: #Text
	argv!:        [...#Text]
	model?:       #Text
	need?:        #Need
	use?:         #Use
	tool?:        [...#Text] // the tools this harness may call by default; a step's own `tool` narrows it, as `llm` does
	permission:   *"standard" | #PermissionWord // what this harness may do to the surface it drives: `standard` observes only, so it is the default
	prompt_via:   *"argv" | "file" // how the prompt reaches the CLI: on its argv, or through a file it reads
	version_command?: [...#Text]   // how the CLI reports its own version
	timeout?:     #Duration
	env?:         {[#EnvName]: #Text}
	working_dir?: #HostPath // D-STORE-13: the harness runs on the host
	output_format?: #Text          // the shape the tool's own output is parsed as (e.g. a line-delimited stream)
	progress?:    #HarnessProgress // how often progress is sampled, and how long with none ends the run
} @owner(harness)
// The one workflow kind (D-FLOW-1): a named set of stages run in the host venue. A named host
// routine is a pipeline of one stage; a gate over deployments and an agent loop over a run are pipelines.
#Pipeline: {
	description!: #Text
	need?:        #Need // a parameter it MUST be given
	use?:         #Use  // a parameter it CAN be given, with its default
	schedule?:    #Schedule
	stage!:       {[#Name]: #Stage}
} @owner(pipeline)
// §15.1: a due cron starts the one runner, charly pipeline run <name>; it never starts a second engine.
#Schedule: {cron!: #Cron} @owner(pipeline)
#StageFields: {
	after?:      #NameSet
	when?:       {[#Name]: #Matcher} // the stage runs when every named parameter matches
	timeout?:    #Duration
	retry?:      #Retry
	on_error:    *"fail" | or(_onErrorWord)
	lane?:       #Lane
	concurrency: *1 | #Count // how many lanes, deployments or candies run at once
} @owner(pipeline)
#Lane: {over!: #Name} @owner(pipeline) // run once per item of the list a parameter holds
#StageAlt: { // D-FLOW-1: a stage does exactly one thing
	step:     {step!: [...#DeploymentStep], #StageFields...} // D-FLOW-1: a stage observes the host venue
	pipeline: {pipeline!: #Ref @ref(pipeline), #StageFields...}
	deployment: {deployment!: #RefSet @ref(pod, vm, local, kubernetes), #StageFields...} // realize each, run its checks
	candy:    {candy!: #RefSet @ref(candy, box), #StageFields...} // D-CHK-3: check each candy on its `on:` entries
	ask:      {ask!: #StageAsk, #StageFields...}
} @owner(pipeline)
#Stage: or([for _, a in #StageAlt {a}])
// D-FLOW-3: an ask carries its answer channel, so a question with no channel is not an ask.
#StageAsk: {prompt!: #Text, answer!: #Answer} @owner(pipeline)
// D-FLOW-3: what an ask is answered with — the response contract (`expect`), and the outcome its
// silence takes (`unanswered`, `refused` by default).
#Answer: {expect?: #Matcher, unanswered: *"refused" | or(_answerWord)} @owner(pipeline)

// A documentation node's monikers, file paths and corpus metadata are authored (D-KIND-6): nothing
// derives them from a node key or a fixed path. A skill's or an agent definition's moniker is its file's
// frontmatter `name`.
#SkillFields: { // a `skill` node's fields, which the label carries too
	description!: #Text
	location!:    #RelPath // D-KIND-6: the repository-relative path of its file: `<moniker>/SKILL.md`, or `<moniker>.md` when `agent:` is set, below any directory (D-VAL-27, §15)
	family!:      #Name
	category:     *"development" | or(_skillCategoryWord)
	trigger?:     #TextSet
	agent?:       #SkillAgent
	owner?:       #Ref @ref(candy, box) // the candy whose composed chain carries the skill's file and its `skill` label (§16.6)
} @owner(spec)
#Skill: {#SkillFields...} @owner(skill)
#SkillAgent: {model: *"inherit" | #Text, tool?: #TextSet} @owner(spec)
#Hook: {
	description!: #Text
	location!:    #RelPath // D-KIND-6: the repository-relative path of the hook's script (§15)
	event!:       or(_hookEventWord)
	matcher?:     #Text
	when?:        #Matcher // the extra settings.json condition the emitted hook carries
	mode?:        #FileMode // the mode of the file the hook is emitted as
	wire:         *true | bool // false emits the script WITHOUT wiring it into the harness's settings: an auxiliary script
} @owner(hook)
#Marketplace: {
	description!: #Text
	caption!:     #Text  // D-KIND-6: the words a harness shows for the marketplace
	imprint!:     #Name  // D-KIND-6: the name its corpus is distributed under to the harnesses' installers
	keeper!:      #Text  // D-KIND-6: who answers for the corpus, its keeper (§1)
	codebase!:    #Repo  // D-KIND-6: the repository the corpus is published in, which the harnesses' installers fetch (D-REF-3)
	homepage?:    #Url   // D-KIND-6: the page a harness links for the marketplace
	license!:     #Text  // D-KIND-6: the license the corpus is published under
	family!:      {[#Name]: #MarketplaceFamily}
	settings?:    #MarketplaceSettings
} @owner(marketplace)
#MarketplaceSettings: {enabled_family?: #NameSet} @owner(marketplace) // the families a harness enables, by key
// One entry of a family's `.mcp.json`: a server the harness starts, or one it reaches.
#McpCommandFields: {arg?: [...#Text], env?: {[#EnvName]: #Text}} @owner(marketplace)
#McpServerAlt: {
	command: {command!: #Text, #McpCommandFields...}
	url:     {url!: #Url}
} @owner(marketplace)
#McpServer: or([for _, a in #McpServerAlt {a}]) // D-LAW-1
// A grader needs a liveness signal as well as a deadline: the interval it is sampled at, and the window
// without progress that ends the run.
#HarnessProgress: {interval?: #Duration, no_improvement?: #Duration} @owner(harness)
#MarketplaceFamily: {
	bundle!:      #Name // D-KIND-6: the family as a harness installs it: the first segment of `/<bundle>:<moniker>`
	caption?:     #Text // the words a harness shows for the family
	category:     *"development" | #SkillCategoryWord
	mcp_server?:  {[#Name]: #McpServer} // the MCP servers the family ships to a harness
	description?: #Text
	keyword?:     #TextSet
	profile?:     [...or(_profileWord)] & list.UniqueItems()
} @owner(marketplace)
#Doc: {
	description!: #Text
	projection:   *_docProjectionWord | [...or(_docProjectionWord)] & list.UniqueItems()
	landing?:     #RelPath            // D-KIND-8: the file of the home page
	document?:    {[#Name]: #RelPath} // D-KIND-8: the file of each page it adds, by the page's name
} @owner(doc)

// ════ M3 — deployments (§17) ════
#DeploymentFields: { // D-DRV-2: no driver field — the driver is the local document's
	description!: #Text
	step?:        [...#DeploymentStep]
	disposable:   *false | bool
	preemptible:  *false | bool
	resume:       *"always" | "on_success" // D-HW-4: when a preemptible holder a lease stopped is started again
	update_gate:  *"full" | or(_updateGateWord)
	concurrency:  *1 | #Count // how many alongside nodes realize at once (D-NEST-5)
	instrument?:  {[#Name]: #Instrument} // recordings attached to the run
	ephemeral?:   #Ephemeral
	need?:        #Need
	use?:         #Use
	provide?:     #Provide // what it sets for its box and the nodes inside it (D-CAP-3)
} @owner(core)
#Instrument: {record!: or(_recorderWord)} @owner(core) // D-REC-1: one recording attached to a deployment's run
#Ephemeral: {ttl!: #Duration} @owner(core)
// A mount (D-VOL-2): how a pod or vm mounts one volume. Its key is a declared mount point, or any name
// with its own `path`. `name` mounts that volume node; without it the mount realizes an implicit
// inner node, which `type` and `host` configure.
#Mount: {
	path?:     #GuestPath
	name?:     #Ref @ref(volume) // D-VOL-2: one without a dot may name no node yet
	writable?: bool
	type?:     or(_volumeBackingWord)
	host?:     #HostPath
} @owner(spec)
// A publication: the host side of one provided endpoint. A number pins the port, `auto` leases a
// free one at realization, and an absent port is derived from the deployment's identity (§17.1).
#Publication: { // D-PUB-1
	port?:   #Port | "auto"
	address: *"127.0.0.1" | #Hostname
} @owner(core)
#PortRange: {from!: #Port, to!: #Port} @owner(spec)
_defaultPortRange: #PortRange & {from: 40000, to: 49999} @owner(core) // port_range where the local document sets none (§17.1)
// When a cluster pulls a workload's image: each word's `native` is the cluster's own policy name
// (D-NAME-3).
_pullPolicy: [#Word]: #NativeRow
_pullPolicy: {always: {native: "Always"}, if_missing: {native: "IfNotPresent"}, never: {native: "Never"}} @vocab(core) // D-NAME-3
_pullPolicyWord: [for w, _ in _pullPolicy {w}]
// Where a cluster places a workload (D-DEP-1): every field is the workload's own, so a cluster's
// `default:` can supply it where the workload names none (§14.5).
#Placement: {
	namespace?:     #Name
	node_selector?: {[#Name]: #Text}
	priority?:      #Name
	toleration?:    [...#Opaque] // S10: a toleration is a foreign Kubernetes payload, so its shape stays the owning system's
	pull_policy?:   or(_pullPolicyWord)
	pull_secret?:   [...#Name]
	storage?:      #Name // the storage provisioner the workload's claims use
	instancetype?:  #Name // a KubeVirt guest's instancetype
	preference?:    #Name // a KubeVirt guest's preference
} @owner(core)
// D-DEF-2: the node form of a default — a partial of the fields a pod or vm writes. A box's, a candy's, a
// cluster's and a document's `default:` all have this one shape.
#NodeDefault: {
	// §14.5/D-DEF-6: the entry default covers what the map's @covers marking names (S9).
	publish?:     {[#Name]: #Publication} @covers(provide=endpoint)
	mount?:       {[#Name]: #Mount} @covers(declare=mount)
	placement?:   #Placement
	need?:        #Need
	use?:         #Use
	instrument?:  {[#Name]: #Instrument}
	update_gate?: or(_updateGateWord)
	concurrency?: #Count
} @owner(core)
// D-DEF-2: a document's `default:` is the node form plus the one document-level host-bound value,
// the registry its boxes are published to (D-CANDY-10); the local document's overrides the project's.
#DocumentDefault: {
	#NodeDefault...
	image_registry?: #ImageRegistry // D-CANDY-10
} @owner(core)
// A volume node: the volume itself, with its own lifecycle (§17.8). `from` fills it once, `pull` fills
// what is missing; an `external` volume is mounted, never created, filled or removed.
#VolumeFields: { // D-VOL-5
	from?:    #Ref @ref(source, box, volume) // optional — without it the volume starts empty (§17.8)
	type:     *"bind" | #VolumeBackingWord // D-VOL-3: a directory under the data root unless placed otherwise
	host?:    #HostPath
	config?:  #Opaque // S10: the backing's own options
	lease?:   #LeaseModeWord // D-VOL-6: only tightens the mount points' lease; no default
	external: *false | bool
	pull?:    [...#Pull]
} @owner(volume)
// D-PULL-1: one pull: a download, a tool's command, or a pinned source placed under a sub-path.
#PullAlt: {
	url:     {url!: #Url, #PullUrlFields...}
	command: {command!: #Text, #PullCommandFields...} // D-IR-2: a command pull carries its guard
	source:  {source!: #Ref @ref(source), #PullSourceFields...}
} @owner(spec)
#Pull: or([for _, a in #PullAlt {a}])
#PullUrlFields: {to?: #VolumePath, sha256?: #Sha256, secret?: #Name, extract: *false | bool} @owner(spec)
#PullSourceFields: {to?: #VolumePath} @owner(spec)
#PullCommandFields: {guard!: #Guard, after?: #NameSet, background: *false | bool, timeout: *"60s" | #Duration, run_as?: #Account} @owner(spec)
// What a deployment kind takes inside its body: `require:` candies (D-DEP-2).
#ContentFields: {require?: #RefSet @ref(candy)} @owner(candy) // D-DEP-2

// The fields a node of each kind writes to create it where it is written (D-DEP-6). A pod and a vm
// are created from a box or a source and publish the endpoints it provides (D-VAL-13).
#MachineFields: { // D-DEP-1, D-DEP-7: pod and vm share one field set; publishing and mounting belong to them only
	from!:     #Ref @ref(box, source, pod, vm) // from a pod or vm, it is an instance of that deployment (§17.1)
	publish?:  {[#Name]: #Publication} @covers(provide=endpoint) // §14.5/D-DEF-6: its entry default covers the provided endpoints (S9)
	mount:     *{default: {}} | {[#Name]: #Mount} @covers(declare=mount) // D-VOL-2, §14.5/D-DEF-6: covers the candies' declared mount points; the schema default mounts every one
	placement?: #Placement             // D-DEP-1: where a cluster it is a guest of places it
	config?:  #Opaque // D-HW-5: what the BOUND driver's plugin understands, which this document never types // S10
} @owner(core)
#KubernetesFields: {
	from?: #Ref @ref(kubernetes) // D-DEP-9: an instance of another created cluster
	node?: {[#Name]: #ClusterNode}
	// The cluster's own policy, and the defaults it supplies to its workloads (D-DEF-2).
	default?:            #NodeDefault     // e.g. a workload's placement where it names none
	admission_policy?:   [...#Name]       // the policy names the cluster enforces on admission
	kubeconfig_context?: #Name            // the context this cluster's kubeconfig selects
	storage?:            #ClusterStorage  // the default storage the cluster provisions from
	ingress?:            #ClusterIngress  // the reach path a workload's service takes
	kubeconfig?:         #HostPath // the kubeconfig FILE this cluster is reached through; `kubeconfig_context` selects a context inside it
	kubevirt?:           #ClusterKubeVirt // the KubeVirt platform this cluster offers a guest `vm` written inside it
	label?:              {[#Name]: #Text} // a label the cluster adds to every object it applies
	annotation?:         {[#Name]: #Text} // an annotation the cluster adds to every object it applies
} @owner(kubernetes)
#ClusterStorage: {name?: #Name} @owner(kubernetes) // the storage provisioner a claim gets when it names none
#ClusterIngress: {name?: #Name, issuer?: #Name} @owner(kubernetes) // the ingress provisioner, and the cert issuer that signs for it
#ClusterKubeVirt: { // the platform a KubeVirt guest -- a `vm` written inside a `kubernetes` body -- resolves its cluster side from
	enabled?:             bool   // whether KubeVirt is available here; the cluster's keeper does the install
	cdi?:                 bool   // whether CDI is installed -- a data-volume boot needs it
	cdi_namespace?:       #Name
	emulation?:           bool   // run software emulation on a node without /dev/kvm
	volume_snapshot?:     #Name  // the policy a VirtualMachineSnapshot resolves through
	virtctl?:             #Text  // the virtctl release the cluster's keeper installs
} @owner(kubernetes)
#ClusterNode: {
	control_plane: *false | bool
	image?:        #Ref @ref(source, box) // D-SRC-3: this node's image, a source or box of the load, where it differs from the deployment's `from:`
	port?:         #ClusterPort // an extra port the cluster maps into the node -- the ingress/NodePort reach path
} @owner(kubernetes)
// A port the cluster maps into a node: the container port and the host port the reach path publishes.
#ClusterPort: {container!: #Port, host: *0 | #Port} @owner(kubernetes)
#LocalFields: {
	builder_image?: #Ref @ref(box, source) // D-SRC-3: the box or source the host build runs in
	env?:           {[#EnvName]: #Text}
} @owner(local)
#AgentFields: {
	from!:   #Ref @ref(box, source) // the agent is deployed from a box, like any machine
	config?: #Opaque                // S10: the agent runtime's own configuration
} @owner(agent)

// M3, G6: one row per deployment kind (D-DEP-1, D-NEST-2). `create` is what creating it takes;
// `connect` the venues it may be reached through instead (D-DEP-6); `top` how a top-level or
// alongside node of it is placed — created, connected or either (D-NEST-6); an inner node is always
// created where it is written. `admit` is what its body holds inside it, `beside` what may stand
// beside it, and `content` whether it takes `require:` candies. `host` is what an inner node of the
// kind needs from the deployment it is written in: written inside one, it is that deployment's need,
// derived from tree position and never authored (D-NEST-7).
_placement: {create: {}, connect: {}} @vocab(core)
_placementWord: [for w, _ in _placement {w}]
// How a plugin runs (D-CORE-4): the copy the release binary carries, in the core process, or as a binary of its own.
_pluginRun: {in_process: {}, binary: {}} @vocab(core)
_pluginRunWord: [for w, _ in _pluginRun {w}]
#DeploymentKindRow: {
	create!:  _
	connect:  [...or(_venueWord)]
	top:      [...or(_placementWord)] & list.UniqueItems()
	admit:    [...string]
	beside:   [...string]
	drive:    [...or(admit)] // D-DRV-1: those it admits whose inner nodes its own driver drives
	content:  *false | bool
	host?:    #Need // D-NEST-7: host capabilities only
	// A connected deployment that ALSO carries the fields its kind defines for creating it: a local
	// deployment installs onto the host it reached, so its install gates are not a create-only matter.
	connect_create: *false | bool
} @owner(core)
// D-NEST-7: what a container engine and a hypervisor need from the deployment they run in. An
// inner `kubernetes` is always created, so it runs its nodes on a container engine there.
#EngineHost:      {device: #EngineDevice, isolation: {userns: _}} @owner(spec)
#EngineDevice:    {fuse: _, tun: _} @owner(spec)
_#HypervisorHost: {device: {kvm: _, vhost_net: _}} @owner(vm)
_deploymentKind: [#Word]: #DeploymentKindRow
_deploymentKind: {
	pod:        {create: #MachineFields, top: ["create"], admit: ["pod", "vm", "local", "kubernetes", "agent", "volume"], beside: ["pod", "vm", "local"], host: #EngineHost}
	vm:         {create: #MachineFields, top: ["create"], admit: ["pod", "vm", "local", "kubernetes", "agent", "volume"], beside: ["pod", "vm", "local"], host: _#HypervisorHost}
	kubernetes: {create: #KubernetesFields, connect: ["kube"], top: ["create", "connect"], admit: ["pod", "vm", "agent"], drive: ["pod", "vm"], host: #EngineHost}
	local:      {create: #LocalFields, connect: ["shell", "ssh", "kvm"], top: ["connect"], admit: ["candy", "kubernetes"], content: true, connect_create: true}
	agent:      {create: #AgentFields, top: []}
	volume:     {create: #VolumeFields, top: ["create"]} // §17.8
} @vocab(registry)
// The deployment kinds (§2, §17.1).
_deploymentKindWord: [for w, _ in _deploymentKind {w}]

// The body every placement of a kind shares, and its placements: created where written (the
// default entry, with the kind's fields) or connected (`connect:`, with them only where the row
// sets `connect_create`).
_#Body: {for k, r in _deploymentKind {(k): {
	#DeploymentFields...
	if r.content {#ContentFields...}
	if len(r.admit) > 0 {[#InnerNodeName]: or([for a in r.admit {_#InnerNode[a]}])} // D-NEST-2
}}} @owner(core)
_#Placed: {for k, r in _deploymentKind {(k): {
	create: {_#Body[k]..., r.create...}
	if len(r.connect) > 0 {
		connect: {_#Body[k]..., connect!: or([for v in r.connect {#VenueAlt[v]}]), if r.connect_create {r.create...}} // D-DEP-6
	}
}}} @owner(core)
// A node inside a body is created there (D-NEST-6); a top-level or alongside node is
// placed as its row's `top` says, and a node that admits nodes beside it holds them.
_#InnerNode: {
	candy: #InnerCandy
	for k, _ in _deploymentKind {(k): {(k)!: _#Placed[k].create}}
} @owner(core)
_#TopBody: {for k, r in _deploymentKind if len(r.top) > 0 {(k): or([for p in r.top {_#Placed[k][p]}])}} @owner(core) // D-NEST-6
_#BesideNode: {for k, _ in _#TopBody {(k): {(k)!: _#TopBody[k]}}} @owner(core)
_#TopNode: {for k, r in _deploymentKind if len(r.top) > 0 {(k): {
	(k)!: _#TopBody[k]
	if len(r.beside) > 0 {[#InnerNodeName]: or([for b in r.beside {_#BesideNode[b]}])}
}}} @owner(core)

// ════════════════════════════════════════════════════════════════ Part 2 — the local document (§20)
// What the host's keeper sets is the local document's host fields (#Document, §20), never a second shape.
// D-STORE-15: how this machine builds, each setting in the section of the plugin that acts on it. A
// repository's document never carries it, and a plugin's schema default applies where a field is absent (D-DEF-3).
#BoxSection: {concurrency?: #Count} @owner(box) // how many boxes build at once
#CandySection: {
	action_concurrency?:       #Count | "auto"     // how many IR actions of one build run at once; `auto` is the host's CPU count, at most `action_concurrency_limit`
	action_concurrency_limit?: #Count              // the ceiling `auto` takes
	context_ignore?:           #TextSet            // paths kept out of every build context, beside the plugin's own
	cache?:                    or(_buildCacheWord) // where the build cache is kept between builds
	daemon?:                   #Opaque             // S10: the build daemon's own settings
} @owner(candy)
_buildCache: {image: {}, registry: {}, ci: {}, none: {}} @vocab(candy) // `ci`: the CI runner's own cache, which `plugin-candy` maps to its daemon's backend (D-NAME-3)
_buildCacheWord: [for w, _ in _buildCache {w}]
// D-STORE-16: `plugin-clean`'s own section of the local document — what `charly clean` keeps.
#CleanSection: {
	retention?: #Retention
	budget?:    #Size
} @owner(clean)
#Retention: {
	image?:     #Count // the newest tags of each box kept
	check_run?: #Count // the newest check-run records of each check instance kept
} @owner(clean)
// D-DRV-1: one driver per subsystem, a word of that subsystem's rows of the driver table.
#Driver: {for s, d in _subsystemDefault {(s): *d | or(_subsystemDriver[s])}} @owner(core)
// A leasable host resource: written as the need it satisfies, with that need's attributes giving
// the resource's capacity (a gpu's vendor, a memory's size).
#ResourceAlt: {for t, c in _capability if c.lease {(t): {(t)!: c.key, c.need...}}} @owner(core)
#Resource: or([for _, a in #ResourceAlt {a}])

// ════════════════════════════════════════════════════════════════ Part 3 — protocol (§4)
// Moves to spec/protocol when implemented. A word payload (a kind's body, a verb's input, a
// subcommand's arguments, an api's messages, a driver's state and grants) is #Opaque here because the
// owning plugin's CUE module defines it (S10); it is validated against that definition on receipt.

// A role is served by a plugin, or by core (`host`, one key: `host:core`).
#RoleRow: {core: *false | bool} @owner(core)
_role: [#Word]: #RoleRow
_role: {kind: {}, driver: {}, verb: {}, subcommand: {}, type: {}, api: {}, host: {core: true}} @vocab(core)
_roleWord: [for w, _ in _role {w}]
_pluginRoleWord: [for w, r in _role if !r.core {w}]
// D-ROLE-6: a registry key is `<role>:<word>`, the word with the namespace of its plugin where it has one (D-PLUG-7).
// A key word is the word without it, because a plugin does not know the namespace it is bound under.
#KeyWord: =~"^[a-z][a-z0-9_]*$" @owner(core)
#Key:     =~"^((\(strings.Join(_pluginRoleWord, "|"))):([a-z][a-z0-9-]*[.])?|host:)[a-z][a-z0-9_]*$" @owner(core)
#CallId: =~"^[0-9a-f]{32}$" @owner(core)

// ── the audit record (§20.1): one append-only record per mutation and per authority decision ──
_auditEvent: {mutate: {}, authorize: {}, admit: {}, activate: {}, teardown: {}} @vocab(core)
_auditEventWord: [for w, _ in _auditEvent {w}]
#AuditEventWord: or(_auditEventWord) @owner(core)
_auditOutcome: {ok: {}, refused: {}, failed: {}} @vocab(core)
_auditOutcomeWord: [for w, _ in _auditOutcome {w}]
#AuditOutcomeWord: or(_auditOutcomeWord) @owner(core)
_detailCode: {reason: {}, path: {}, field: {}, ref: {}, count: {}, duration: {}} @vocab(core)
_detailCodeWord: [for w, _ in _detailCode {w}]
#AuditEvent: {
	at!:        #Timestamp
	event!:     #AuditEventWord
	outcome!:   #AuditOutcomeWord
	identity!:  #Ref       // who acted (D-AUDIT-2)
	target?:    #Ref       // what was acted on
	action?:    #Word      // a charly verb or mutation word (D-AUDIT-5)
	namespace?: #Namespace // where it held
	revision?:  #Digest
	detail?:    [...#AuditDetail] & list.MaxItems(32)
} @owner(audit)
#AuditDetail: {
	code!:  or(_detailCodeWord)
	text!:  #Text
	value?: #Redacted
} @owner(spec)
// A record says a value was there without holding it (D-AUDIT-3).
#Redacted: {redacted!: true} @owner(spec)

// What a kind observes. A revision is a digest (P3): admitted (validated, no effect), then active.
#StatusOutput: {
	state!:    or(_stateWord)
	revision?: #Digest
	admitted?: #Digest
	message?:  #Text
} @owner(core)

// ── messages shared by several methods ────────────────────────────────────────
#Resolved: {kind!: #Word, digest!: #Digest, value!: #Opaque} @owner(core) // S10
#NodeInput: {
	identity!:  #Ref
	body!:      #Opaque // S10
	reference!: {[#Ref]: #Resolved} // each node reference as the body writes it, and the resolved value of the node it links to (§12.3)
} @owner(core)
// D-ROLE-8: what a kind's `validate` receives: the linked node, and what the kind's rules over the whole load (§12.4) need.
// Core derives all of it from the load. No node in it comes with its resolved value: validation comes first (§11.1).
#ValidateInput: {
	identity!:  #Ref // its name in the load
	body!:      #Opaque // S10
	reference!: {[#Ref]: #Ref} // each node reference as the body writes it, and the name in the load of the node it links to
	repo_root!: #Directory // the repository root of the document that defines the node
	node!:      {[#Ref]: #KindNode} // every other node of the load, whichever plugin serves its kind, by its name in the load
	stack!:     {[#Ref]: [...#Ref]} // every stack of the load, and the candies it composes, by the same names
} @owner(core)
// A node as another node's rule sees it (D-ROLE-8): never its directory, because a rule opens only files of its own node (D-PROTO-13).
#KindNodeFields: {
	identity!:       #Ref // in its own project: its foreign names derive from it (D-NEST-4)
	kind!:           #Word // the word of its registry key: `candy` for a candy or box (§4.2)
	body!:           #Opaque // S10: as validation sees it (§12.1 step 4)
	reference!:      {[#Ref]: #Ref} // each node reference as the body writes it, and the name in the load of the node it links to
	image_registry?: #ImageRegistry // the effective one of that document, absent where there is none (D-CANDY-10)
} @owner(core)
#KindNode: {#KindNodeFields...} @owner(core)
#ArtifactRef: {form!: or(_formWord), digest!: #Digest} @owner(spec)
#Done: {} @owner(core)

// The IR (§14.4): one action, tagged by its kind; each action is the content entry it installs.
#ActionAlt: {
	package:      {package!: #ActionPackage, #ActionFields...}
	package_repo: {package_repo!: #ActionPackageRepo, #ActionFields...}
	file:         {file!: #ActionFile, #ActionFields...}
	service:      {service!: #ActionService, #ActionFields...}
	user:         {user!: #ActionUser, #ActionFields...}
	env:          {env!: #ActionEnv, #ActionFields...}
	command:      {command!: #ActionCommand, #ActionFields...}
} @owner(spec)
#ActionFields: {scope: *"system" | or(_scopeWord)} @owner(spec)
#Action: or([for _, a in #ActionAlt {a}])
#FileEffectAlt: { // D-IR-9
	content:  #FileAlt.content
	copy:     {copy!: #Digest, #FileFields...}
	dir:      #FileAlt.dir
	link:     #FileAlt.link
	download: #FileAlt.download
	extract:  #FileAlt.extract
} @owner(spec)
#FileEffect: or([for _, a in #FileEffectAlt {a}])
#ActionPackage:     {name!: #Package, #ManagerPackage...} @owner(spec)
#ActionPackageRepo: {name!: #Name, #PackageRepo...} @owner(spec)
#ActionFile:        {path!: #AbsPath, #FileEffect...} @owner(spec)
#ActionService:     {name!: #Name, #Service...} @owner(spec)
#ActionUser:        {name!: #Name, #User...} @owner(spec)
#ActionEnv:         {name!: #EnvName, value!: #InitNeutral, append: *false | bool} @owner(spec) // `append`: after what the variable holds
#ActionCommand:     {command!: #Text, guard!: #Guard, run_as?: #Account} @owner(spec)

// ── M6 venues: one table; `connect:` writes an arm, a driver's `venue` returns it resolved ──
// D-VENUE-2: a resolved venue declares what it serves (a created deployment's from its driver row, an
// inner `local`'s its parent's, a connected one's from `_connectAccess`, `script`'s D-VENUE-3's); a lacking access is
// refused, never emulated. `via` is the venue it is reached through.
#SecretFields: {secret?: #Name} @owner(spec)
#VenueAlt: {
	container: {container!: #VenueContainer}
	ssh:       {ssh!: #VenueSsh}
	shell:     {shell!: {}}
	kvm:       {kvm!: #VenueKvm}
	kube:      {kube!: #VenueKube}
	script:    {script!: {}} // D-VENUE-3
} @owner(core)
_venueWord: [for w, _ in #VenueAlt {w}]
// D-VENUE-2: what a connected venue serves, one row per venue alternative a `connect:` may write. A
// connected deployment's resolved `access` is its alternative's row; a created one's is its driver row's
// (a `pod`'s without `exec` under `isolation: microvm`); an inner `local` serves its parent's venue.
_connectAccess: [or(_venueWord)]: [...or(_accessWord)] & list.UniqueItems()
_connectAccess: {
	shell: ["exec", "copy", "log", "forward"]
	ssh:   ["exec", "copy", "log", "forward"]
	kvm:   ["console", "display"]
	kube:  ["exec", "copy", "log", "forward"]
} @vocab(core)
// Every venue a deployment kind may connect through has its access row; one without fails `cue vet`.
_connectAccessWord: [for w, _ in _connectAccess {w}]
_connectVenue: {for _, r in _deploymentKind for v in r.connect {(v): v & or(_connectAccessWord)}} @owner(core)
#VenueContainer: {driver!: or(_subsystemDriver.pod), name!: #Text, namespace: *"default" | #Label, isolation?: #IsolationWord} @owner(core)
#VenueSsh:       {host!: #Hostname, port: *22 | #Port, user?: #Account, option?: {[#SshOption]: #Text}, #SecretFields...} @owner(core) // D-VENUE-4
#SshOption:      =~"^[A-Z][A-Za-z0-9]*$" @owner(core) // an ssh client option keyword (ssh_config(5)), passed as `-o <option>=<value>`
#VenueKvm:       {address!: #Address, #SecretFields...} @owner(core)
#VenueKube:      {context!: #Text, namespace: *"default" | #Label} @owner(core)
// D-VENUE-5: a venue serving `display` carries its resolved display endpoint: the listener's
// `address` or `socket`, and the name of the secret holding its ticket (`secret`), never the
// value (D-SEC-1).
#VenueDisplayAlt: {
	address: {address!: #Address, #SecretFields...}
	socket:  {socket!: #AbsPath, #SecretFields...}
} @owner(core)
#VenueDisplay: or([for _, a in #VenueDisplayAlt {a}])
#VenueFields: {
	via?:    #VenueOutput
	access!: [...or(_accessWord)] & list.UniqueItems()
	if access != _|_ {
		if list.Contains(access, "display") {display!: #VenueDisplay} // D-VENUE-5
	}
} @owner(core)
// The resolved venues: every venue alternative with what it serves.
#VenueOutputAlt: {for k, a in #VenueAlt {(k): {a..., #VenueFields...}}} @owner(core)
#VenueOutput: or([for _, a in #VenueOutputAlt {a}])

// ── the method table: every method, the role that serves it, its input and output ──
// D-ROLE-1, D-ROLE-2. A `stream` method also carries a stream (D-PROTO-10).
#CallRow: {input!: _, output!: _, stream: *false | bool} @owner(core)
// D-ROLE-7: who may ask core for a row; a row with several words takes any of them.
_permit: {always: {}, project_node: {}, own_deployment: {}, served_command: {}} @vocab(core)
_permitWord: [for w, _ in _permit {w}]
#MethodRow: {#CallRow..., role!: or(_roleWord), permit: [...or(_permitWord)]} @owner(core)
_servedMethodWord: [for w, r in _method if list.Contains(r.permit, "served_command") {w}]
_servedStoreWord: [for w, r in _store if list.Contains(r.permit, "served_command") {w}]
#ServedRowAlt: {method: or(_servedMethodWord), store: or(_servedStoreWord)} @owner(core)
#ServedRow: or([for _, a in #ServedRowAlt {a}])
_method: [#Word]: #MethodRow
_method: {
	validate:   {role: "kind", input: #ValidateInput, output: #ValidateOutput, permit: ["project_node"]}
	resolve:    {role: "kind", input: #NodeInput, output: #ResolveOutput, permit: ["project_node"]}
	migrate:    {role: "kind", input: #MigrateInput, output: #MigrateOutput, permit: ["served_command"]}
	build:      {role: "kind", input: #BuildInput, output: #BuildOutput, permit: ["served_command"]}
	realize:    {role: "driver", input: #RealizeInput, output: #RealizeOutput, stream: true, permit: ["served_command"]}
	transition: {role: "driver", input: #TransitionInput, output: #Done, permit: ["served_command"]}
	status:     {role: "driver", input: #NodeInput, output: #StatusOutput, permit: ["project_node"]}
	admit:      {role: "driver", input: #AdmitInput, output: #AdmitOutput}
	activate:   {role: "driver", input: #ActivateInput, output: #Done}
	log:        {role: "driver", input: #LogInput, output: #Done, stream: true, permit: ["project_node"]}
	copy:       {role: "driver", input: #CopyInput, output: #Done, stream: true, permit: ["served_command"]}
	console:    {role: "driver", input: #NodeInput, output: #Done, stream: true, permit: ["served_command"]}
	venue:      {role: "driver", input: #NodeInput, output: #VenueOutput, permit: ["project_node"]}
	capture:    {role: "driver", input: #CaptureInput, output: #CaptureOutput, stream: true, permit: ["served_command"]}
	restore:    {role: "driver", input: #RestoreInput, output: #Done, stream: true, permit: ["served_command"]}
	grant:      {role: "driver", input: #GrantInput, output: #GrantOutput}
	read:       {role: "driver", input: #SecretKey, output: #SecretValue} // the secret subsystem: a secret's value
	write:      {role: "driver", input: #SecretWrite, output: #Done}
	enumerate:  {role: "driver", input: #EnumerateInput, output: #NameList} // D-PROTO-20: the names of the secrets it keeps for charly
	erase:      {role: "driver", input: #SecretKey, output: #Done}
	check:      {role: "verb", input: #CheckInput, output: #CheckOutput}
	run:        {role: "subcommand", input: #RunInput, output: #Done, stream: true, permit: ["served_command"]} // D-PROTO-25
	bind:       {role: "type", input: #BindInput, output: #BindOutput}
	unbind:     {role: "type", input: #UnbindInput, output: #Done}
	call:       {role: "api", input: #CallInput, output: #CallOutput}
	// the rows core serves (§4.6): a plugin reaches core with them as it reaches any other plugin
	exec:   {role: "host", input: #ExecInput, output: #ExecOutput, stream: true, permit: ["own_deployment", "served_command"]}
	forward: {role: "host", input: #ForwardInput, output: #ForwardOutput, permit: ["own_deployment", "served_command"]}
	get:          {role: "host", input: #StoreKey, output: #StoreValue}
	put:          {role: "host", input: #PutInput, output: #PutOutput}
	list:         {role: "host", input: #ListInput, output: #NameList} // D-PROTO-20
	delete:       {role: "host", input: #DeleteInput, output: #Done}
	project:      {role: "host", input: #ProjectInput, output: #Resolved, permit: ["project_node"]}
	report:       {role: "host", input: #Event, output: #Done, permit: ["always"]}
	commit: {role: "host", input: #CommitInput, output: #Done, permit: ["own_deployment"]} // the transaction `put` cannot be
	audit: {role: "host", input: #AuditInput, output: #Done, permit: ["always"]}
	step: {role: "host", input: #StepInput, output: #StepOutput, permit: ["served_command"]} // D-PROTO-15: core runs a command's steps
	closure: {role: "host", input: #ClosureInput, output: #ClosureOutput, permit: ["always"]} // D-PLUG-6
	lease:   {role: "host", input: #LeaseInput, output: #LeaseOutput, permit: ["served_command"]} // D-HW-4
} @vocab(core)
_methodWord: [for w, _ in _method {w}]
_driverMethodWord: _roleMethod.driver @owner(core)
#SecretKey:   {name!: #Name} @owner(core)
#SecretValue: {value!: #Base64} @owner(core) // a secret's value, never stored or written out
#SecretWrite: {name!: #Name, value!: #Base64} @owner(core)
#EnumerateInput: {} @owner(core) // D-PROTO-20: every name, so nothing selects some
_stepOutcome: {passed: {}, failed: {}, skipped: {}} @vocab(core) // D-PROTO-15: how one step of a `step` request ended
_stepOutcomeWord: [for w, _ in _stepOutcome {w}]
_roleMethod: {for k, _ in _role {(k): [for w, r in _method if r.role == k {w}]}}
_streamMethodWord: [for w, r in _method if r.stream {w}] // D-PROTO-10
#Method: or(_methodWord) @owner(core)

#ValidateOutput: {diagnostic: [...#Diagnostic]} @owner(core)
#ResolveOutput:  {value!: #Opaque, digest!: #Digest} @owner(core) // S10
// D-SCH-5: `release` is what the document's entry gave, absent for a built-in plugin; `referrer` is every node that references this one.
#MigrateInput:   {identity!: #Ref, body!: #Opaque, tag?: #RepositoryTag, rev?: #Rev, referrer: [...#KindNode]} @owner(core) // S10
#MigrateOutput:  {body!: #Opaque, change: [...#Text], absorb: [...#Ref]} @owner(core) // S10; `absorb`: the referrers this body takes over, which core removes
// D-FORM-2; os, init: the values of the box's os and of the init it has for this form.
#BuildInput: {
	identity!:   #Ref
	start!:      #ArtifactRef
	ir!:         [...#Action]
	form!:       or(_formWord)
	os!:         #Opaque // S10
	init!:       #Opaque // S10
	entrypoint?: [...#Text]
	label!:      #Labels
} @owner(core)
// D-ROLE-7: the caller's own arguments; core derives the rest of the method's input.
#NodeRequest:       {identity!: #Ref} @owner(core)
#BuildRequest:      {identity!: #Ref, form!: or(_formWord)} @owner(core)
#TransitionRequest: {identity!: #Ref, to!: or(_targetStateWord)} @owner(core)
#CopyRequest:       {identity!: #Ref, #CopyFields...} @owner(core)
#LogRequest:        {identity!: #Ref, follow: *false | bool} @owner(core)
#CaptureRequest:    {identity!: #Ref, capture: *"filesystem" | or(_captureWord)} @owner(core)
#RestoreRequest:    {identity!: #Ref, from!: #Ref} @owner(core) // `from`: a capture of the deployment it returns to (D-CAPTURE-5)
#BuildOutput:    {artifact!: #ArtifactRef} @owner(core)
// D-DRV-1: the one driver row selected by the realizing keeper; not authored.
#SelectedDriverAlt: {
	for s, words in _subsystemDriver {(s): {(s)!: or(words)}}
} @owner(core)
#SelectedDriver: or([for _, a in #SelectedDriverAlt {a}])
// §14.3: what a realization runs, the same input for `admit` and `realize` (S6); its digest is the revision.
#RealizationFields: {#NodeInput..., artifact?: #ArtifactRef, ir?: [...#Action], parent?: #VenueOutput, driver?: #SelectedDriver, binding!: [...#Binding], volume?: {[#Name]: #VolumePlace}} @owner(core) // D-CAP-9: the bindings core derived, in the one input admit and realize receive; D-VOL-8: the place of each volume it mounts, by the name of the mount
#RealizeInput:   {#RealizationFields...} @owner(core)
// D-VOL-8: a deployment is entered through its venue; a volume has a place instead.
#RealizeOutputAlt: {
	venue:  {venue!: #VenueOutput}
	volume: {volume!: #VolumePlace}
} @owner(core)
#RealizeOutput: or([for _, a in #RealizeOutputAlt {a}])
#VolumePlaceAlt: {
	directory:     {directory!: #Directory}
	engine_volume: {engine_volume!: #Text}
} @owner(core)
#VolumePlace: or([for _, a in #VolumePlaceAlt {a}])
// M5: one method moves a deployment to a target state — running, stopped, or absent (destroyed).
#TransitionInput: {#NodeInput..., to!: or(_targetStateWord)} @owner(core)
// §14.3: a realization is admitted (validated without effect; its revision is returned), then realized, then its
// revision made active once its ready checks pass.
#AdmitInput:    {#RealizationFields...} @owner(core)
#AdmitOutput:   {revision!: #Digest, diagnostic: [...#Diagnostic]} @owner(core)
#ActivateInput: {identity!: #Ref, revision!: #Digest} @owner(core)
// D-VENUE-1: a copy goes one way, and its files travel on the call's stream as one tar archive.
#CopyFieldsAlt: {
	into: {into!: #AbsPath}
	from: {from!: #AbsPath}
} @owner(core)
#CopyFields: or([for _, a in #CopyFieldsAlt {a}])
#CopyInput:     {#NodeInput..., #CopyFields...} @owner(core)
#LogInput:      {#NodeInput..., follow: *false | bool} @owner(core)
// M5: a capture takes the deployment's filesystem, or also its processes; restore returns a
// deployment to a capture it took.
#CaptureInput:  {#NodeInput..., capture: *"filesystem" | or(_captureWord)} @owner(core)
#CaptureOutput: {artifact!: #ArtifactRef, process?: #Digest} @owner(core)
#RestoreInput:  {#NodeInput..., artifact!: #ArtifactRef, process?: #Digest} @owner(core)
#GrantInput:    {#NodeInput..., need?: #Need, use?: #Use} @owner(core)
#GrantOutput:   {item: [...#GrantItem]} @owner(core)
// D-VERB-9: a check's verb receives the phase it observes (D-VERB-7), the observed os words most
// specific first (the `package_map` key domain), a host-side TCP dial ceiling with its declared
// default, and the stack's provided endpoints resolved where the check runs (D-VERB-8).
#CheckInput: {
	config!:      #Opaque & struct.MinFields(1) & struct.MaxFields(1) // S10: the verb's word without its namespace, and what the check writes for it
	venue!:       #VenueOutput
	run_as?:      #Account
	phase!:       or(_phaseWord)
	os?:          [...#Name]
	dial_timeout: *"3s" | #Duration
	endpoint?:    {[#Name]: #ResolvedEndpoint}
} @owner(core)
#RunInput: {
	config!:    #Opaque    // S10: the arguments, in the form D-CLI-8 gives them
	directory!: #Directory // the working directory, or the one `-C` names
	repo_root?: #Directory // the root of the call's project; absent when the command runs outside one
	format: *"text" | "json" // D-CLI-4: the form of what the command prints
} @owner(core) // D-PROTO-16
#BindInput:     {need!: #BindNeed, provide?: #BindProvide, deployment!: #Ref} @owner(core) // D-CAP-4: no `provide` where no node provides it
#BindNeed:      {type!: #Word, name!: #Text, config!: #Opaque} @owner(core) // S10
#BindProvide:   {node!: #Ref, config!: #Opaque} @owner(core) // S10, D-CAP-4: the providing node, and its entry under `provide:`
#BindOutput:    {binding!: #Binding} @owner(core) // D-CAP-4: what the type owner returns, recorded as state
#UnbindInput:   {binding!: #Binding, deployment!: #Ref} @owner(core) // D-CAP-4: the binding it recorded, and its deployment
#CallInput:     {request!: #Opaque} @owner(core) // S10
#CallOutput:    {reply!: #Opaque} @owner(core) // S10
// One granted item. A grant that holds a host resource names it and the lease mode its mechanism
// imposes (its driver row's `grant`); core leases it at the stricter of that mode and the need's
// request (D-HW-8).
#GrantItem: {
	need!:  #Text
	grant!: #Opaque // S10: the driver's own grant record
	lease?: #Lease
} @owner(core)
#Lease: {resource!: #Name, mode!: or(_leaseModeWord)} @owner(core)
// The `grant` store (§4.6, D-VAL-31): a deployment's host needs and uses against its driver. Every entry names the
// node that wrote the need or use (D-HW-2).
#GrantKey:      {identity!: #Ref} @owner(core)
#PublicationSet: {[#Name]: #Address} @owner(core)
#GrantReported: {#GrantItem..., node!: #Ref} @owner(core)
#GrantNamed:    {need!: #Text, node!: #Ref} @owner(core) // `need` names a need or a use, as in a `#GrantItem`
#GrantReport:   {item: [...#GrantReported], unbound: [...#GrantNamed], unmet: [...#GrantNamed]} @owner(core)

// D-ROLE-5: one observation; core applies the step's modifiers and step-level matchers.
#CheckOutput: {exit_status?: int, stdout?: string, stderr?: string, observed?: #Opaque} @owner(core) // S10

// D-PROTO-1: the plugin service's control methods beside the role methods.
_pluginMethod: [#Word]: #CallRow
_pluginMethod: {
	describe: {input: #Done, output: #DescribeOutput}
	shutdown: {input: #Done, output: #Done}
} @vocab(core)
_pluginMethodWord: [for w, _ in _pluginMethod {w}]
#PluginRequestAlt: {for m, r in _pluginMethod {(m): {(m)!: r.input}}} @owner(core)
#PluginRequest: or([for _, a in #PluginRequestAlt {a}])

// D-PROTO-5: the methods a plugin reports per key are methods of that key's role.
#DescribeOutput: {
	module!: #Module
	// per role, per word of that role: the methods served, each a method of that role
	method!: {for _, w in _pluginRoleWord {(w)?: {[#KeyWord]: [...or(_roleMethod[w])] & list.UniqueItems()}}}
} @owner(core)

// D-PROTO-8: the deadline of a command, in its definition (#CommandRow); never an argument of the call.
#CommandDeadline: {deadline!: #Duration & !~"^0+(ms|s|m|h)$"} @owner(spec)

// D-CLI-8: what a command plugin defines for its word: the one command it is, or its subcommands.
#CommandAlt:   {row: #CommandRow, table: #CommandTable} @owner(spec)
#Command:      or([for _, a in #CommandAlt {a}])
#CommandTable: {[#CommandPath]: #CommandRow} @owner(spec)
#CommandPath:  =~"^[a-z][a-z0-9-]*( [a-z][a-z0-9-]*)*$" @owner(spec) // the words typed after the command word
#CommandRow: {
	#CommandDeadline...
	mutates:     *false | bool
	interactive: *false | bool // gets each key of its terminal as typed
	argument!:   #Opaque // S10: a closed definition of the plugin, with a field for each argument
	place?:      [_, ...] & [...#ArgumentName] & list.UniqueItems() // the arguments typed by place, in this order
	rest?:       #ArgumentName // the list that takes every word after those, as typed
} @owner(spec)
#ArgumentName: =~"^[a-z][a-z0-9]*(_[a-z0-9]+)*$" @owner(spec)
// D-PROTO-25: one command of the call, as the store `command` reports it.
#CommandReport: {
	word!:        #KeyWord
	namespace?:   #Name
	path?:        #CommandPath
	summary!:     #Text // of the word
	description!: #Text // of this command
	argument!:    #Opaque // S10: the JSON Schema core derives from the definition
	place?:       [...#ArgumentName]
	rest?:        #ArgumentName
	deadline!:    #Duration
	mutates!:     bool
} @owner(core)

// D-PROTO-8: every call carries its deadline, and the grace its cancellation allows.
#CallHeader: {
	call_id!:  #CallId
	key!:      #Key
	project!:  #Digest
	deadline!: #Duration
	grace:     #Duration | *"10s"
} @owner(core)
#RequestFields: {header!: #CallHeader} @owner(core) // D-PROTO-12
// A request: the call header plus one key — the method — holding that method's input (S4).
#RequestAlt: {for m, r in _method {(m): {(m)!: r.input, #RequestFields...}}} @owner(core)
#Request: or([for _, a in #RequestAlt {a}])
// D-ROLE-7: the request that starts each kind or driver method a plugin may start.
_callerRequest: {
	validate:   #NodeRequest
	resolve:    #NodeRequest
	migrate:    #NodeRequest
	build:      #BuildRequest
	realize:    #NodeRequest
	transition: #TransitionRequest
	status:     #NodeRequest
	log:        #LogRequest
	copy:       #CopyRequest
	console:    #NodeRequest
	venue:      #NodeRequest
	capture:    #CaptureRequest
	restore:    #RestoreRequest
} @owner(core)
#CallerRequestAlt: {for m, r in _callerRequest {(m): {(m)!: r, #RequestFields...}}} @owner(core)
#CallerRequest: or([for _, a in #CallerRequestAlt {a}])

// D-PROTO-7: a reply holds exactly one of the method's output or an error.
#ReplyAlt: {
	for m, r in _method {(m): {(m)!: r.output}}
	error: {error!: #Error}
} @owner(core)
#Reply: or([for _, a in #ReplyAlt {a}])

_errorCode: {invalid: {}, not_found: {}, unmet: {}, conflict: {}, unavailable: {}, denied: {}, cancelled: {}, deadline: {}, internal: {}} @vocab(core)
_errorCodeWord: [for w, _ in _errorCode {w}]
#Error: {
	code!:       or(_errorCodeWord)
	message!:    #Text
	identity?:   #Ref
	position?:   #Position
	diagnostic?: [...#Diagnostic]
	request?:    #CallId
	detail?:     [...#AuditDetail] & list.MaxItems(32)
} @owner(core)
#Position: {file!: #Text, line!: #Line} @owner(core)
#Diagnostic: {
	severity!: or(_severityWord)
	message!:  #Text
	identity?: #Ref
	position?: #Position
	rule?:     #RuleId
} @owner(core)

// D-PROTO-10: the stream of a `stream` method, tagged by kind.
_stream: {stdin: {}, stdout: {}, stderr: {}} @vocab(core)
_streamWord: [for w, _ in _stream {w}]
#StreamAlt: {
	chunk:  {chunk!: #StreamChunk}
	resize: {resize!: #StreamResize}
	exit:   {exit!: #StreamExit}
} @owner(core)
#Stream: or([for _, a in #StreamAlt {a}])
#StreamChunk:  {stream!: or(_streamWord), data!: #Base64} @owner(core)
#StreamResize: {height!: #Count, width!: #Count} @owner(core)
#StreamExit:   {exit_status!: int} @owner(core)

// ── the host service (§4.6) ────────────────────────────────────────────────────
// D-PROTO-13: the closed set of host methods, with their inputs and outputs. M8: one `get` and one
// `put` reach every store a plugin may use. A store is a row: the key that names an entry, the value
// it holds, whether core gives an entry its key (`addressed`: the digest of its value, or for an
// artifact what D-PROTO-22 says), whether a plugin writes it, and whether a plugin may `list` its keys
// and `delete` an entry (`list`, D-PROTO-20).
#StoreRow: {key!: _, value!: _, addressed: *false | bool, put: *true | bool, list: *false | bool, permit!: [...or(_permitWord)]} @owner(core)
_store: [#Word]: #StoreRow
_store: {
	content: {key: #Digest, value: #Base64, addressed: true, permit: ["always"]} // the content-addressed store (§4.6)
	artifact: {key: #Digest, value: #Directory, addressed: true, permit: ["always"]} // D-PROTO-22: a built image or disk, as the directory that holds it
	state:   {key: #StateKey, value: #Opaque, permit: ["own_deployment"]}                // S10: the record the calling plugin's module defines (D-DEP-5)
	secret:  {key: #Name, value: #Base64, list: true, permit: ["own_deployment", "served_command"]}
	record:  {key: #Name, value: #Opaque, list: true, permit: ["always"]}        // S10: the calling plugin's own records, keyed within it // D-PROTO-14
	config:  {key: {}, value: #Opaque, put: false, permit: ["always"]}           // S10: the caller's own section, under its own schema (D-STORE-2)
	grant:   {key: #GrantKey, value: #GrantReport, put: false, permit: ["project_node"]} // D-HW-2, D-HW-3: what a node's driver grants and what it cannot
	publication: {key: #GrantKey, value: #PublicationSet, put: false, permit: ["project_node"]} // D-PUB-4: the addresses a deployment is reached at
	document: {key: {}, value: [...#DocumentReport], put: false, permit: ["always"]} // D-PROTO-17: the places of nodes and repository references
	node:     {key: #NodeKey, value: #NodeSet, put: false, permit: ["served_command"]}   // D-PROTO-21: the nodes of the whole load, by kind, and their files
	command:  {key: {}, value: [...#CommandReport], put: false, permit: ["served_command"]} // D-PROTO-25: every command of the call
	release:  {key: #Repo, value: #Release, put: false, permit: ["always"]}          // D-PROTO-18: a repository's newest CalVer release
	host_path: {key: #HostPath, value: #Directory, put: false, permit: ["always"]}   // D-PROTO-24: the directory a host path stands for
	local_document: {key: {}, value: #LocalDocument, permit: ["served_command"]}             // D-PROTO-19: the machine's own document, whole
	plugin_package: {key: {}, value: #PluginPackageSet, put: false, permit: ["served_command"]} // D-PROTO-23: the OS packages the plugins need on this host
} @vocab(core)
_storeWord: [for w, _ in _store {w}]
#StoreKeyAlt: {for s, r in _store {(s): {(s)!: r.key}}} @owner(core)
#StoreKey: or([for _, a in #StoreKeyAlt {a}])
#StoreValueAlt: {for s, r in _store {(s): {(s)!: r.value}}} @owner(core)
#StoreValue: or([for _, a in #StoreValueAlt {a}])
// A put names its store by the value it writes, and its key unless the store is addressed; every
// put returns the digest of its value, `local_document` that of its `content` and `artifact` its key.
#PutInputAlt: {for s, r in _store if r.put {(s): {(s)!: r.value, if !r.addressed {key!: r.key}}}} @owner(core) // D-PROTO-13
#PutInput: or([for _, a in #PutInputAlt {a}])
// D-PROTO-20: `list` names a store, `delete` an entry of one, by the key a `get` names it by.
_listStoreWord: [for w, r in _store if r.list {w}]
#ListInput: {store!: or(_listStoreWord)} @owner(core)
#NameList: {name: [...#Name] & list.UniqueItems()} @owner(core)
#DeleteInputAlt: {for s, r in _store if r.list {(s): {(s)!: r.key}}} @owner(core)
#DeleteInput: or([for _, a in #DeleteInputAlt {a}])
#StateKey: {identity!: #Ref, name!: #Name} @owner(core)
// D-PROTO-19: `read` is the digest of the content a `get` found, and the `put` made from that `get` carries it back.
#LocalDocument: {content!: #Base64, read!: #Digest} @owner(core)
// D-PROTO-17: one document of the call's project. A refused document has `error` and the nodes read from it, and no
// `reference`, because only the schema says what a reference is.
#DocumentReportFields: {file!: #RelPath, node!: [...#NodePlace]} @owner(core)
#DocumentReportAlt: {
	reference: {reference!: [...#ReferencePlace], #DocumentReportFields...}
	error:     {error!: #Error, #DocumentReportFields...}
} @owner(core)
#DocumentReport: or([for _, a in #DocumentReportAlt {a}])
// D-PROTO-21: the nodes of the asked kinds, by their name in the load; `file` has each file of its repository that a
// node names, by its path below that repository's root, and the digest its content has in the store.
#NodeKey:  {kind!: [#Word, ...#Word] & list.UniqueItems()} @owner(core)
#NodeSet:  {[#Ref]: #LoadNode} @owner(core)
#LoadNode: {
	#KindNodeFields...
	file!: {[#RelPath]: #Digest}
	repo!: #Repo // the repository of its project
	rev?:  #Rev  // the rev its project was reached at; none for the call's project, one reached by a path, and an override (D-REF-9)
} @owner(core)
// D-PROTO-23: what each plugin needs of the host, by the plugin's repository.
#PluginPackageSet: {[#Repo]: #PluginPackage} @owner(core)
#PluginPackage: {package!: [...#OsPackage] & list.UniqueItems()} @owner(core)
#PlaceFields: {line!: #Line, column!: #Line} @owner(core) // both count from 1
#NodePlace:   {name!: #Ref, kind?: #Word, #PlaceFields...} @owner(core) // `name` is the node's identity and `kind` the kind word written; a candy has none (D-KIND-1)
#ReferencePlaceFields: {repo!: #Repo, override?: #Directory, #PlaceFields...} @owner(core) // `override` stands beside the tag or rev as written (D-REF-9)
#ReferencePlaceAlt: {
	tag: {tag!: #RepositoryTag, #ReferencePlaceFields...}
	rev: {rev!: #Rev, #ReferencePlaceFields...}
} @owner(core)
#ReferencePlace: or([for _, a in #ReferencePlaceAlt {a}])
_hostMethodWord: _roleMethod.host @owner(core)
#HostMethod: or(_hostMethodWord) @owner(core) // D-PROTO-13: the closed set core serves
// D-VENUE-5: without an `identity`, `exec` and `forward` act in the venue core resolved for the `check` the request serves.
#ExecInput:     {identity?: #Ref, command!: [...#Text], run_as?: #Account} @owner(core)
#ExecOutput:    {exit_status!: int} @owner(core)
#ForwardInput:  {identity?: #Ref, host: *"127.0.0.1" | #Hostname, port!: #Port} @owner(core)
#ForwardOutput: {address!: #Address} @owner(core)
#PutOutput:        {digest!: #Digest} @owner(core)
#ProjectInput:     {identity!: #Ref} @owner(core)
#CommitInput: {identity!: #Ref, revision!: #Digest, record!: [...#StateRecord]} @owner(core)
#StateRecord:      {name!: #Name, value!: _store.state.value} @owner(core) // the value a `put` to the state store writes
#AuditInput: {event!: #AuditEvent} @owner(audit)
// D-PROTO-15; `env`: the variables a stage gives the steps.
#StepInput:   {node!: #Ref, step!: [...#Step], env?: {[#EnvName]: #Text}} @owner(core)
#StepOutput:  {result!: [...#StepVerdict]} @owner(core)
// `step` is the step's position in the request, counted from 1.
#StepVerdict:  {step!: #Count, outcome!: or(_stepOutcomeWord), message?: #Text, observed?: #CheckOutput, error?: #Error} @owner(core) // `error`: its call ended in one and not in a verdict (D-FLOW-1)
// D-HW-12: the durable record core keeps in the state root (D-DEP-5), one per leased resource of a claim: who
// claims the resource at which mode, which process owns the claim, how far it has progressed, and the running
// holders it means to stop (listed before any is stopped).
#LeaseProcess: {id!: int, started!: #Text, boot!: #Text} @owner(core)
#LeaseState:   {claimant!: #Name, resource!: #Name, mode!: or(_leaseModeWord), process!: #LeaseProcess, progress!: or(_leaseProgressWord), outcome?: or(_leaseOutcomeWord), holder!: [...#Ref]} @owner(core)
// D-PLUG-6: one entry per (repository, rev) of the plugin closure, and one, with an empty `via`, per built-in
// plugin the project uses outside it; `override` stands in the place of `rev` and `tag` (D-REF-9).
#ClosureInput: {} @owner(core)
#ClosureOutput: {plugin!: [...#ClosurePlugin]} @owner(core)
#ClosurePlugin: {word!: #Name, repo!: #Repo, rev?: #Rev, tag?: [...#RepositoryTag] & list.UniqueItems(), override?: #Text, via!: [...[...#Name]], provide!: [...#Key], used!: bool, run!: or(_pluginRunWord)} @owner(core)
// D-HW-4: the lease records core holds (D-HW-12), recovered and ended through one host method. `recover` runs
// recovery (D-HW-13) and `end` is the named end of the one claimant it names (D-HW-14), the only key that holds a
// claimant. The answer is the records that remain (for `recover` every record, for `end` the claimant's), each
// stranded one with the reason core derived, the holders the call resumed, and every holder it reported without
// touching, left or held back, with the reason. The request carries no resource, process or holder: core
// derives them.
#LeaseRecover:   {recover!: {}} @owner(core)
#LeaseEndInput:  {claimant!: #Name} @owner(core)
#LeaseEnd:       {end!: #LeaseEndInput} @owner(core)
#LeaseInputAlt:  {recover: #LeaseRecover, end: #LeaseEnd} @owner(core)
#LeaseInput:     or([for _, a in #LeaseInputAlt {a}])
#LeaseOutput:    {lease: [...#LeaseReport], resumed: [...#Ref], left: [...#LeaseLeft]} @owner(core)
#LeaseReport:    {state!: #LeaseState, stranded?: #Text} @owner(core) // `stranded` is the reason, derived when reported (D-HW-13)
#LeaseLeft:      {claimant!: #Name, holder!: #Ref, reason!: #Text} @owner(core)

#Event: {
	call_id!:  #CallId
	identity?: #Ref
	activity!: #Word
	message!:  #Text
	progress?: #Fraction
} @owner(core)
