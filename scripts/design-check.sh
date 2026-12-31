#!/usr/bin/env bash
# design-check.sh — the full DESIGN.md ↔ DESIGN.cue validation (design/checks.md).
# Runs each control in order and stops at the first failure; it has no logic of its own.
#
#   1 design-cue.sh     the CUE v0.18.1 toolchain (pinned, digest-verified)
#   2 design-rules.sh   the rules of DESIGN.md: every cited id exists and every rule is defined
#                       once, every example fits its shape, DESIGN.cue names no plugin's word
#                       (D-CHARLY-1 to D-CHARLY-4)
#   3 design-rules.sh --self-test   mutates copies of a valid fixture and proves each refusal of
#                       control 2 fires: the text's form, a cited id, a repeated rule, an example
#                       outside its shape, a served word in DESIGN.cue, a missing word source
#
# Usage: bash scripts/design-check.sh   (run in the repository root; no check writes to it)
set -euo pipefail

root="$PWD" # the repository root it runs in
step() { printf '\n== %s\n' "$*"; }

step "1/3 toolchain"
cue="$(bash "$root/scripts/design-cue.sh")"
"$cue" version | sed -n 1p

step "2/3 the rules of DESIGN.md and DESIGN.cue"
bash "$root/scripts/design-rules.sh" "$root"

step "3/3 the rules' own refusals (self-test)"
bash "$root/scripts/design-rules.sh" --self-test "$root"

printf '\ndesign-check: all controls pass\n'
