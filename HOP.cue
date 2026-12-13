// HOP.cue — the machine schema of HOP.md (CUE v0.18.0).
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

// #Slug is an agent's name (HOP.md section 1).
#Slug: =~"^[a-z][a-z0-9]*(-[a-z0-9]+)*$"

// #Commit is a full commit id: SHA-1 or SHA-256.
#Commit: =~"^([0-9a-f]{40}|[0-9a-f]{64})$"

// #Text is a header value: one non-empty line.
#Text: =~"^[^\n]+$"

// The confidence tiers, strongest first (HOP.md section 2).
_tier: {
	"fully tested and validated": {}
	"analysed on a live system": {}
	"documentation reviewed": {}
	"syntax check only": {}
	"theoretical suggestion": {}
}
#Tier: or([for t, _ in _tier {t}])

// The ten verbs (HOP.md section 3).
_verb: {
	RCA: {}
	SPIKE: {}
	PLAN: {}
	CLAIM: {}
	RELEASE: {}
	DONE: {}
	PASS: {}
	BLOCK: {}
	ASK: {}
	ANSWER: {}
}
#Verb: or([for v, _ in _verb {v}])

// The verdict verbs: they name one head and address the author.
_verdict: {PASS: {}, BLOCK: {}}

// The header fields after `From:` and `To:`, in the order HOP.md section 2 lists them. The
// trailer block (section 9) writes them in this order too.
_field: {
	Harness: {}
	Session: {}
	Parent: {}
	Model: {}
	Confidence: {}
	Head: {}
}

// _headerFields are the fields a message's header carries, as parsed.
_headerFields: {
	from:        #Slug
	to?:         [...#Slug]
	harness?:    #Text
	session?:    #Text
	parent?:     #Slug
	model?:      #Text
	confidence?: #Tier
	head?:       #Commit
}

// #Header is a message's header as parsed.
#Header: {_headerFields}

// #Message is one HOP message as parsed: its verb, its header and its body.
#Message: {
	_headerFields
	verb: #Verb
	body: string

	if verb == "ASK" {
		to: [#Slug, ...#Slug]
	}
	if _verdict[verb] != _|_ {
		to:   [#Slug]
		head: #Commit
	}
}

// #Trailers is the trailer block of a description or a commit (HOP.md section 9): the
// header fields without `To:` and `Head:`, plus the derived `Assisted-by:`.
#Trailers: {
	from:        #Slug
	harness:     #Text
	session?:    #Text
	parent?:     #Slug
	model?:      #Text
	confidence?: #Tier
	if model != _|_ {
		assisted_by: "\(harness) \(model)"
	}
	assisted_by?: string
}

// The sections of HOP's templates (HOP.md section 12), in order; `required` marks the ones a
// description must carry.
#Section: {
	heading:  =~"^## [A-Z][a-z ]+$"
	required: bool
}
issueTemplate: [...#Section] & [
	{heading: "## Problem statement", required: true},
	{heading: "## Root cause analysis", required: false},
	{heading: "## Spike", required: false},
	{heading: "## Remedies", required: false},
]
pullRequestTemplate: [...#Section] & [
	{heading: "## Issue", required: true},
	{heading: "## Changes", required: true},
	{heading: "## Verification", required: true},
]

// The footer line both templates end with: a link to the published specification.
specURL: "https://github.com/opencharly/opencharly/blob/main/HOP.md"
// The footer line of a pull request's description, the last line before its trailer block.
prFooter: "All comments on this pull request should use [HOP](\(specURL))."
// The line a pull request's `## Changes` carries when its subject declares a breaking change
// (a `!` after the Conventional Commits type).
breakingChange: {
	heading: "## Changes"
	prefix:  "- Breaking change:"
}

// #Profile is a deployment's HOP values (HOP.md sections 1, 2, 6).
#Profile: {
	// T, in minutes.
	replyMinutes: int & >0
	// The header fields every message, description and commit of the deployment carries.
	requiredFields: [...or([for f, _ in _field {f}])]
	// The slugs the deployment reserves for its own roles.
	reserved: [string]: #Slug
	// The sections the deployment's pull request descriptions carry after HOP's template.
	descriptionSections: [...#Section]
	// The lines a section of the description must carry: under each heading, every listed
	// prefix opens one of the section's lines.
	descriptionLines: [=~"^## [A-Z][a-z ]+$"]: [...=~"^- [A-Z][a-z ]+:$"]
}

// charly's profile: the values AGENTS.md's HOP section states.
profile: #Profile & {
	replyMinutes: 60
	requiredFields: ["Harness", "Session", "Model", "Confidence"]
	reserved: {
		validator: "pr-validator"
		keeper:    "keeper"
	}
	descriptionSections: [
		{heading: "## Rulebook compliance", required: true},
		{heading: "## Change classification", required: true},
		{heading: "## Filed issues", required: false},
	]
	descriptionLines: {
		"## Verification": ["- Gate:", "- Changed path ran live:"]
		"## Change classification": ["- Change class:"]
	}
}

// The work classes `cli.ts worklist` prints for an issue, in the implementation's values.
_workClass: {
	"needs-rca": {}
	"needs-spike": {}
	"needs-plan": {}
	ready: {}
	reserved: {}
	claimed: {}
	"quiet-owner": {}
	"done-missing": {}
}
#WorkClass: or([for c, _ in _workClass {c}])

// The watch-event names the watcher engine emits.
_watchEvent: {
	merged: {}
	closed: {}
	merge: {}
	landing: {}
	checks: {}
	comment: {}
	verdict: {}
	ask: {}
	release: {}
	claimable: {}
	"reserved-lapsed": {}
}
#WatchEvent: or([for e, _ in _watchEvent {e}])

// #CapabilityProfile is what a session declares it can prove on its own host: the requires:
// labels it holds, from `charly doctor --json` or an explicit list.
#CapabilityProfile: {
	capabilities: [...=~"^requires:[a-z0-9-]+$"]
}

// --- charly's description facts: the shapes `node scripts/gh/cli.ts pr-check` vets ----------

// #Label names one candidate of a spike round: a SPIKE's `**Winner:**` line and a plan
// conformance map's `**Winning candidate:**` line both lead with it, so the two compare.
#Label: =~"^\\([a-z0-9]+\\)$"

// #Ref is an issue or pull request by its full name.
#Ref: =~"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+$"

// #Disposition is a map row's last column: conformance with its evidence, or a filed debt.
#Disposition: =~"^conforms — [^ ]" | =~"^debt filed [A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+ — [^ ]"

// mapColumns are the plan conformance table's header cells, in order.
mapColumns: ["Planned change", "Governing requirement", "Disposition"]

// #MapRow is one planned change, the requirement that governs it, and its disposition.
#MapRow: {
	change:      #Text
	requirement: #Text & =~"(D-[A-Z]+-[0-9]+|§[0-9]|A\\.[0-9])"
	disposition: #Text & #Disposition
}

// #PlanConformance is `### Plan conformance` (AGENTS.md, C3): the winning candidate, then
// either the table or one of the two one-line forms.
#PlanConformance: #MapTable | #MapOneLine
#MapTable: {
	winner:  #Label
	columns: mapColumns
	rows: [#MapRow, ...#MapRow]
}
#MapOneLine: {
	winner:  #Label
	oneLine: =~"^(No DESIGN-governed surface|Design change) — [^ ]"
}

// #Dependency is one line of a PLAN naming an item the plan waits for (HOP.md rule 10).
#Dependency: =~"^Depends on: [A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+"

