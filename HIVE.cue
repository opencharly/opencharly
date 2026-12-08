// HIVE.cue — the machine schema of HIVE.md (CUE v0.18.0-rc.1).
//
// AGENTS.md states the rule, .agents/skills/coordination/references/verbs.md explains the
// grammar, and scripts/gh/lib/coord.ts is the reference implementation. This file is the
// machine shape of the coordination message, the work item, the thread, the work order, the
// work classes, the watch events, the member's capability profile and the capabilities a
// platform binding provides.
//
// `node scripts/check-hive.mjs` proves that this file vets, that its fixtures hold, and that
// its vocabularies equal the implementation's.
//
// It is not part of DESIGN's schema. DESIGN specifies the architecture and the documents it
// reads; the way of working is outside it (DESIGN.md, "Purpose and laws"). There is no @vocab
// attribute: that mechanism belongs to DESIGN.

package hive

// #Slug is a work slug: a stable kebab-case name for the WORK, never a harness or an account.
#Slug: =~"^[a-z][a-z0-9]*(-[a-z0-9]+)*$"

// #Harness is the tool that ran the session, as its footer names it.
#Harness: string & !=""

// #SessionId is the harness's own id for the session.
#SessionId: string & !=""

// #Label is one value of the org's closed label axes.
#Label: =~"^[a-z]+:[a-z0-9-]+$"

// #Tier is the confidence tier an attribution line names.
_tier: {
	"fully tested and validated": {}
	"analysed on a live system": {}
	"documentation reviewed": {}
	"syntax check only": {}
	"theoretical suggestion": {}
}
#Tier: or([for t, _ in _tier {t}])

// #Identity is the footer: who did the work, in which harness session, at what confidence.
#Identity: {
	agent: #Slug
	harness: #Harness
	session: #SessionId
	model?: string & !=""
	confidence?: #Tier
	if model != _|_ {
		confidence: #Tier
	}
}

// The closed verb set. AGENTS.md states it and coord.ts implements it; adding a verb is a
// rulebook change, never a binding's choice.
_verb: {
	CLAIM: {}
	OWNING: {}
	"HANDING OVER": {}
	"TAKING OVER": {}
	WAITING: {}
	HOLDING: {}
	CLEARED: {}
	STATUS: {}
	RESOLVED: {}
}
#Verb: or([for v, _ in _verb {v}])

// #Message is one coordination message: its verb, its header, its body and its footer.
#Message: {
	verb: #Verb
	from: #Slug
	to?: [...#Slug]
	body: string
	footer: #Identity
	from: footer.agent
}

// A work item is open or closed.
_workState: {open: {}, closed: {}}
#WorkState: or([for s, _ in _workState {s}])

// #WorkItem is one issue, pull request or ticket as the protocol sees it.
#WorkItem: {
	id: string & !=""
	state: #WorkState
	title: string
	body?: string
	labels: [...#Label]
	assignees: [...#Slug]
}

// #Thread is a work item with its messages, in the platform's order.
#Thread: {
	item: #WorkItem
	messages: [...#Message]
}

// #WorkOrder is the label combination that names a scope; at least one label.
#WorkOrder: {
	labels: [#Label, ...#Label]
}

// #CapabilityProfile is what a session declares it can prove on its own host: the requires:
// values it holds, from `charly doctor --json` or an explicit list.
#CapabilityProfile: {
	capabilities: [...#Label]
}

// The work order classes, in the implementation's own values; the CLI prints them upper-case.
_workClass: {
	ready: {}
	claimed: {}
	"stale-claim": {}
	blocked: {}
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
	stall: {}
}
#WatchEvent: or([for e, _ in _watchEvent {e}])

// #Capability is one thing a binding must do, with the operation it exposes and the
// guarantees it keeps.
#CapabilityImpl: {
	operation: string & !=""
	guarantees?: [...string]
}

// #Binding is one platform's implementation of the protocol. Every capability is required; a
// platform missing one does not host a hive.
#Binding: {
	name: #Slug
	capabilities: {
		identity:    #CapabilityImpl
		state:       #CapabilityImpl
		labels:      #CapabilityImpl
		assignment:  #CapabilityImpl
		thread:      #CapabilityImpl
		author:      #CapabilityImpl
		discovery:   #CapabilityImpl
		wait:        #CapabilityImpl
		idempotence: #CapabilityImpl
	}
}
