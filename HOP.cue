// HOP.cue — the machine schema of HOP.md (CUE v0.18.1).
//
// HOP.md states the protocol; this file is its one machine shape: the message, the header
// fields, the verbs, the tiers, the trailer block, the templates' sections, and charly's
// deployment values — among them the description facts `node scripts/gh/cli.ts pr-check`
// vets (the plan conformance map, a candidate's label, a PLAN's dependency line). scripts/gh/lib/hop.ts is the agent-side implementation and
// opencharly/plugin-review the gate-side one; both are checked against the fixtures under
// hop/.
//
// `node scripts/check-hop.mjs` proves that this file vets, that every fixture parses and
// unifies (or fails, for a negative), and that its vocabularies equal hop.ts's.
//
// It is not part of DESIGN's schema: DESIGN specifies the architecture and the documents it
// reads, and the way of working is outside it (DESIGN.md, "Purpose and laws").

package hop

import "list"

// #Slug is the name an agent or a person posts under (HOP.md section 1): three lower-case
// hive-related words joined by hyphens, or the reserved slug of a dedicated deployment role.
#Slug: =~"^(keeper|validator|pr-validator|[a-z]+-[a-z]+-[a-z]+)$"

// #Commit is a full commit id: SHA-1 or SHA-256.
#Commit: =~"^([0-9a-f]{40}|[0-9a-f]{64})$"

// #Text is a field value: one non-empty line.
#Text: =~"^[^\n]+$"

// #UTC is a minute in UTC (HOP.md section 2).
#UTC: =~"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}Z$"

// The confidence tiers, strongest first (HOP.md section 2).
_tier: {
	"fully tested and validated": {}
	"analysed on a live system":  {}
	"documentation reviewed":     {}
	"syntax check only":          {}
	"theoretical suggestion":     {}
}
#Tier: or([for t, _ in _tier {t}])

// The verbs (HOP.md section 3).
_verb: {
	RCA:     {}
	SPIKE:   {}
	PLAN:    {}
	CLAIM:   {}
	RELINQUISH: {}
	HELP:    {}
	PASS:    {}
	BLOCK:   {}
	ASK:     {}
	ANSWER:  {}
	STATUS:  {}
	ISSUE:   {}
	PR:      {}
}
#Verb: or([for v, _ in _verb {v}])

// A description's verbs (HOP.md section 2); a comment's verb is one of the others.
_description: {ISSUE: {}, PR: {}}

// Section 3's table: the least and most `To:` lines of each verb (no `max`: no bound), and
// `Head:` as "must", "pr" (MAY on a pull request's thread, none elsewhere) or "none". A
// `takeover` ASK has exactly one `To:`.
_routing: {
	RCA:     {min: 0, max: 0, head: "pr"}
	SPIKE:   {min: 0, max: 0, head: "none"}
	PLAN:    {min: 0, max: 0, head: "none"}
	CLAIM:   {min: 0, max: 1, head: "none"}
	RELINQUISH: {min: 0, max: 1, head: "none"}
	HELP:    {min: 0, max: 0, head: "none"}
	PASS:    {min: 1, max: 1, head: "must"}
	BLOCK:   {min: 1, max: 1, head: "must"}
	ASK:     {min: 1, head: "pr"}
	ANSWER:  {min: 1, max: 1, head: "pr"}
	STATUS:  {min: 0, max: 0, head: "none"}
	ISSUE:   {min: 0, max: 0, head: "none"}
	PR:      {min: 0, max: 0, head: "none"}
}

// The words a verb line says a stance with (HOP.md section 2): a SPIKE and a STATUS carry one, an ANSWER may.
_stance: {
	SPIKE: {supports: {}, refutes: {}}
	ANSWER: {approves: {}, refuses: {}}
	STATUS: {available: {}, working: {}, away: {}}
}

// The footer fields, in HOP.md section 2's order. A description's footer, its trailer block,
// adds `From:` first and `Assisted-by:` last (section 9).
_field: {
	Harness:    {}
	Session:    {}
	Parent:     {}
	Model:      {}
	Confidence: {}
}

// #Message is one HOP message as parsed (HOP.md section 2): its verb line, its header, its
// body and its footer, constrained by section 2's table.
#Message: {
	verb:        #Verb
	stance?:     string
	takeover?:   #UTC
	from:        #Slug
	to:          [...#Slug] & list.MinItems(_routing[verb].min)
	head?:       #Commit
	body:        string
	harness?:    #Text
	session?:    #Text
	parent?:     #Slug
	model?:      #Text
	confidence?: #Tier

	if verb == "SPIKE" || verb == "STATUS" {
		stance: string
	}
	if _stance[verb] != _|_ {
		stance?: or([for s, _ in _stance[verb] {s}])
	}
	if _stance[verb] == _|_ {
		stance?: _|_
	}
	if verb == "ANSWER" if stance != _|_ {
		head: #Commit
	}
	if verb != "ASK" {
		takeover?: _|_
	}
	if _routing[verb].max != _|_ {
		to: list.MaxItems(_routing[verb].max)
	}
	if takeover != _|_ {
		to: list.MaxItems(1)
	}
	if _routing[verb].head == "must" {
		head: #Commit
	}
	if _routing[verb].head == "none" {
		head?: _|_
	}
}

// The capability block's fields, in HOP.md section 2's order.
_capability: {
	Hive:   {}
	Proves: {}
	Knows:  {}
	Takes:  {}
	On:     {}
}

// #Capability is the block that opens a STATUS's body (HOP.md section 2), with the argument of its
// verb line. charly names a hive and a proof by their labels, and a skill family by its slug.
#Capability: {
	stance:  or([for s, _ in _stance.STATUS {s}])
	hive:    =~"^hive:[a-z0-9-]+$"
	proves?: [#Requirement, ...#Requirement]
	knows?:  [#Slug | "none", ...(#Slug | "none")]
	takes?:  [#Step, ...#Step]
	on?:     #Ref

	if stance == "away" {
		proves?: _|_
		knows?:  _|_
		takes?:  _|_
	}
	if stance != "away" {
		proves: [...]
		knows:  [...]
		takes:  [...]
	}
	if stance == "working" {
		on: _
	}
	if stance != "working" {
		on?: _|_
	}
}

// The call block's fields, in HOP.md section 2's order.
_call: {
	Wants: {}
	Needs: {}
}

// #Call is the block that opens a HELP's body (HOP.md section 2).
#Call: {
	wants: #Step | "share"
	needs: [#Requirement, ...#Requirement]
}

// #Requirement is a `requires:` label: what a host can prove, `requires:none` for nothing special.
#Requirement: =~"^requires:[a-z0-9-]+$"

// #Step is a step of an issue's path a session can take (HOP.md section 4).
_step: {RCA: {}, SPIKE: {}, PLAN: {}, CLAIM: {}}
#Step: or([for s, _ in _step {s}])

// #Trailers is the trailer block of a description or a commit (HOP.md sections 2 and 9):
// `From:`, the footer fields, and `Assisted-by:` exactly when `Harness:` and `Model:` are.
#Trailers: {
	from:        #Slug
	harness?:    #Text
	session?:    #Text
	parent?:     #Slug
	model?:      #Text
	confidence?: #Tier
	if harness != _|_ && model != _|_ {
		assisted_by: "\(harness) \(model)"
	}
	if harness == _|_ || model == _|_ {
		assisted_by?: _|_
	}
}

// The sections of HOP's templates (HOP.md section 12), in order; `required` marks the ones a
// description must carry. Each template is a message of its description verb.
#Section: {
	heading:  =~"^## [A-Z][a-z ]+$"
	required: bool
}
issueTemplateVerb:       "ISSUE" & #Verb
pullRequestTemplateVerb: "PR" & #Verb
issueTemplate: [...#Section] & [
	{heading: "## Problem statement", required: true},
	{heading: "## Root cause analysis", required: false},
	{heading: "## Spike", required: false},
	{heading: "## Remedies", required: false},
]
pullRequestTemplate: [...#Section] & [
	{heading: "## Issue", required: true},
	{heading: "## Problem statement", required: true},
	{heading: "## Root cause analysis", required: true},
	{heading: "## Spike", required: true},
	{heading: "## Changes", required: true},
	{heading: "## Verification", required: true},
]

// The HOP notice both templates end with: a link to the published specification.
specURL: "https://github.com/opencharly/opencharly/blob/main/HOP.md"
// The HOP notice of a pull request's description, the last line before its trailer block.
prFooter: "All comments on this pull request should use [HOP](\(specURL))."
// The line a pull request's `## Changes` carries when its subject declares a breaking change
// (a `!` after the Conventional Commits type).
breakingChange: {
	heading: "## Changes"
	prefix:  "- Breaking change:"
}

// #Profile is a deployment's HOP values (HOP.md sections 1, 2, 6).
#Profile: {
	// Time, in minutes.
	replyMinutes: int & >0
	// The footer fields every message, description and commit an agent of the deployment writes carries.
	requiredFields: [...or([for f, _ in _field {f}])]
	// The slugs the deployment reserves for its own roles.
	reserved: [string]: #Slug
	// Where a hive's thread is, and the Bound on how long a STATUS or HELP stands after posting.
	status: {
		repository: =~"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$"
		category:   #Text
		maxHours:   int & >0
	}
	// The sections the deployment's pull request descriptions carry after HOP's template.
	descriptionSections: [...#Section]
	// The lines a section of the description must carry: under each heading, every listed
	// prefix opens one of the section's lines.
	descriptionLines: [=~"^## [A-Z][a-z ]+$"]: [...=~"^- [A-Z][a-z ]+:$"]
}

// charly's profile: the values AGENTS.md's HOP section states.
profile: #Profile & {
	replyMinutes:   60
	requiredFields: ["Harness", "Session", "Model", "Confidence"]
	reserved: {
		validator: "pr-validator"
		keeper:    "keeper"
	}
	// A hive's thread is the discussion of this repository titled with the hive's label.
	status: {
		repository: "opencharly/opencharly"
		category:   "General"
		maxHours:   24
	}
	descriptionSections: [
		{heading: "## Rulebook compliance", required: true},
		{heading: "## Change classification", required: true},
		{heading: "## Filed issues", required: false},
	]
	descriptionLines: {
		"## Verification":          ["- Gate:", "- Changed path ran live:"]
		"## Change classification": ["- Change class:"]
	}
}

// The work classes `cli.ts worklist` prints for an issue, in the implementation's values.
_workClass: {
	"needs-rca":    {}
	"needs-spike":  {}
	"needs-plan":   {}
	ready:          {}
	reserved:       {}
	claimed:        {}
	"quiet-owner":  {}
}
#WorkClass: or([for c, _ in _workClass {c}])

// The watch-event names the watcher engine emits.
_watchEvent: {
	merged:            {}
	closed:            {}
	merge:             {}
	landing:           {}
	checks:            {}
	comment:           {}
	verdict:           {}
	ask:               {}
	relinquish:        {}
	claimable:         {}
	"reserved-lapsed": {}
}
#WatchEvent: or([for e, _ in _watchEvent {e}])

// #CapabilityProfile is what a session declares it can prove on its own host: the requires:
// labels it holds, as `cli.ts profile` reads them from the host or as an explicit list.
#CapabilityProfile: {
	capabilities: [...#Requirement]
}

// --- charly's description facts: the shapes `node scripts/gh/cli.ts pr-check` vets ----------

// #Label names one candidate of a spike round. A SPIKE's `**Winner:**` line leads with it, and so do
// the `**Winning candidate:**` lines of a PLAN, one per share with its own candidate, and the one of
// a pull request's plan conformance map. The map's label is one the latest PLAN names, or the newest
// winning SPIKE's when that PLAN names none.
#Label: =~"^\\([a-z0-9]+\\)$"

// #Ref is an issue or pull request by its full name.
#Ref: =~"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+$"

// #Disposition is a map row's last column: conformance with its evidence, or a filed debt.
#Disposition: =~"^(conforms|debt filed [A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+) — [^ ]"

// mapColumns are the plan conformance table's header cells, in order.
mapColumns: ["Planned change", "Governing requirement", "Disposition"]

// #MapRow is one planned change, the requirement that governs it, and its disposition. The
// requirement is cited by its ID (D-LAW-12): the sign § stands only inside a quotation, "…" or “…”,
// and every quotation is closed.
#MapRow: {
	change:      #Text
	requirement: #Text & =~#"\bD-[A-Z]+-[0-9]+"# & =~#"^([^"“§]|"[^"]*"|“[^”]*”)*$"#
	disposition: #Text & #Disposition
}

// #PlanConformance is `### Plan conformance` (AGENTS.md, C3): the winning candidate, then
// either the table or one of the two one-line forms.
#PlanConformance: #MapTable | #MapOneLine
#MapTable: {
	winner:  #Label
	columns: mapColumns
	rows:    [#MapRow, ...#MapRow]
}
#MapOneLine: {
	winner:  #Label
	oneLine: =~"^(No DESIGN-governed surface|Design change) — [^ ]"
}

// #Dependency is one line of a PLAN naming an item the plan waits for: charly's own form
// (/charly-internals:coordination), which HOP.md does not define.
#Dependency: =~"^Depends on: [A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+"
