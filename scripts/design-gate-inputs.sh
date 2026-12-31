#!/usr/bin/env bash
# design-gate-inputs.sh — the DESIGN gate's COMMIT-CARRIED INPUTS: ONE definition.
#
# `bash scripts/design-check.sh` runs the two controls of DESIGN.md and DESIGN.cue
# (design/checks.md): the pinned CUE v0.18.1 toolchain (design-cue.sh) and design-rules.sh —
# every cited rule id exists and every rule is defined once, every example fits its shape, and
# DESIGN.cue names no definition or key after a word a plugin serves. Each control reads a
# surface that a commit can change, and those surfaces are what this file names:
#
#   1. the NORMATIVE PAIR — DESIGN.md and DESIGN.cue, at the repository root. design-rules.sh
#      reads the rules and examples of DESIGN.md and the shapes of DESIGN.cue. Beside them,
#      GRIEVANCES.md, a page whose examples the design check has read.
#   2. the DESIGN TREE — design/: the controls' table that the check reads and the design's
#      own files.
#   3. the CONTROLS THEMSELVES — scripts/design-*.sh. A change to a control changes
#      what is enforced, so it is in the class by construction; a control that could
#      be edited without the gate re-reading it would let the gate be widened or
#      narrowed in the dark.
#   4. EVERY PINNED MODULE. Every mode-160000 entry of the index is in the class, so a pin
#      move still runs the design gate. A gitlink is a MODE, not a name, so the caller
#      measures the gitlink paths and this file asks only whether one moved — the same split
#      scripts/pin-contract-inputs.sh uses, for the same reason.
#
# A diff that touches NONE of them cannot violate the gate, whatever the diff is.
#
# WHY THE CLASS IS THIS BROAD, AND WHY IT IS NOT WIDER. A gate that ran on every
# commit would be a wall between a contributor and their own work, and a gate that ran
# on TOO LITTLE would read green over a tree it never looked at — the defect that made
# this file exist, because until it did, NOTHING in the tree ran `design-check.sh` at
# all. So the class is DERIVED FROM WHAT THE CONTROLS READ (the same discipline as
# scripts/pin-contract-inputs.sh, opencharly/opencharly#661) rather than from what a
# contributor would guess.
#
# ONE definition, ONE reader: hooks/pre-push runs the gate for a push whose commits
# touch one of these inputs, and scripts/check-design-gate.mjs fires that decision so
# a leg that stops running cannot pass unnoticed. A second, narrower copy of this
# rule is how the shipped class comes to be wrong.
#
# Sourced, not executed: it defines the list and the tests, and runs nothing.

# The root files: the NORMATIVE pair — DESIGN.md is the document, DESIGN.cue the single copy
# of the schema — and GRIEVANCES.md, a page whose examples the design check has read.
DESIGN_GATE_ROOT_FILES=(DESIGN.md DESIGN.cue GRIEVANCES.md)

# The design tree: the controls' table and the design's own files under design/. A prefix, not
# a list — a new file is in the class the moment it is committed, with nothing to remember.
DESIGN_GATE_TREE_PREFIX="design/"

# The controls: every script that decides what the gate enforces.
DESIGN_GATE_CONTROL_PREFIX="scripts/design-"

# design_gate_is_root_file <path> — is this path one of the root inputs the controls read?
design_gate_is_root_file() {
  local path="$1" f
  for f in "${DESIGN_GATE_ROOT_FILES[@]}"; do
    if [ "$path" = "$f" ]; then
      return 0
    fi
  done
  return 1
}

# design_gate_is_in_class <path> — is this path — a FILE, not a gitlink — an input the
# design controls read?
design_gate_is_in_class() {
  local path="$1"
  case "$path" in
    "$DESIGN_GATE_TREE_PREFIX"*) return 0 ;;
    "$DESIGN_GATE_CONTROL_PREFIX"*) return 0 ;;
  esac
  design_gate_is_root_file "$path"
}

# design_gate_touches_input <changed-paths> <gitlink-paths> — do the commits this push
# publishes touch a commit-carried input of the design gate? Both arguments are
# NEWLINE-SEPARATED path lists: the commits' changed paths, and the subset of them
# that are gitlinks. The gitlink list is the caller's own measure, because a gitlink
# is what a path's index entry says (mode 160000), not what the path is called.
#
# Exits 0 when the push touches an input, 1 when it touches none.
design_gate_touches_input() {
  local changed="$1" gitlinks="$2" path
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    if design_gate_is_in_class "$path"; then
      return 0
    fi
  done <<< "$changed"
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    if grep -qxF -- "$path" <<< "$changed"; then
      return 0
    fi
  done <<< "$gitlinks"
  return 1
}
