#!/usr/bin/env bash
# design-contract.sh — the DESIGN.cue ↔ pinned contract control (design/checks.md A.14).
#
# DESIGN.cue §4 states the method table as CUE definitions (`_method`, `_role`); the contract
# restates the method table in `spec/protocol/schema/schema.cue` `#MethodTable`, with the input
# and output names as STRINGS, declares `_role` in `spec/schema/capability.cue` (exported as
# `roleWords`, which the protocol schema reads), and implements the shapes in `spec/schema/*.cue`. This
# control compares the two and checks the names against the schema package's declarations: 30 of
# the names DESIGN.cue's method table states are undeclared by the pinned spec schema and are
# recorded in `design/method-shape-baseline.tsv` until their tracker issues land.
#
# DESIGN leads and the contract follows (C3), so the baseline admits what DESIGN.cue states AHEAD
# of the pinned contract, each row naming the tracker issue that brings the contract up to it, and
# nothing else. This control judges two things at the pinned `spec` commit:
#   1 TABLE   every method word is in both tables with the same role, stream flag, input and
#             output, and both role word sets are equal. A role DESIGN.cue states and the contract
#             does not serve passes only with a `role:<word>` row; a method row DESIGN.cue states
#             that the contract lacks or states otherwise passes only with a `method:<word>` row.
#             A contract ahead of DESIGN (a role or a method DESIGN.cue does not state) always
#             fails, and a `role:`/`method:` row the contract now matches, or that names nothing
#             DESIGN.cue states, fails.
#   2 SHAPES  every `#Name` the DESIGN table names as an input or output is declared by the pinned
#             spec schema (`schema/*.cue`, `protocol/schema/*.cue`). A name the schema does not
#             declare yet is allowed only when `design/method-shape-baseline.tsv` carries it with
#             its tracker issue: a NEW undeclared name FAILS, and a baseline row whose name the
#             schema now declares FAILS.
# Every row is `key<TAB>tracker`, the tracker an issue (`spec#721`); the baseline only shrinks.
#
# Usage:
#   bash scripts/design-contract.sh                # the control design-check.sh runs (root = $PWD)
#   bash scripts/design-contract.sh --self-test    # mutate the table and the baseline, prove each arm fails
#   bash scripts/design-contract.sh --emit-baseline # print the baseline for the current pin and table
set -uo pipefail

SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/design-module-store.sh"

root="$PWD"
mode="check"
case "${1:-}" in
"" | check) ;;
--self-test | --emit-baseline) mode="$1" ;;
*) root="$1" ;;
esac
work="$(mktemp -d "${TMPDIR:-/tmp}/design-contract.XXXXXX")" || exit 2
trap 'rm -rf "$work"' EXIT

# The pinned spec commit, from the tree's INDEX like A.11/A.13; a pin that cannot be read is a
# loud failure, never a skip.
pin=$(git -C "$root" ls-files --stage -- spec | awk -F'\t' '$1 ~ /^160000 / {split($1, m, " "); if (m[3] == "0") { print m[2]; exit }}')
if [[ -z "${pin:-}" ]]; then
	echo "design-contract: spec is not pinned in the index — the control cannot read the contract it judges" >&2
	exit 2
fi
gitdir=$(design_module_store "$root" spec) || gitdir=""
[[ -n "$gitdir" ]] || gitdir="$root/.git/modules/spec"
if [[ ! -d "$gitdir" ]]; then
	echo "design-contract: spec is pinned and has no repository at $gitdir — run \`git submodule update --init spec\`; the control cannot read the contract it judges" >&2
	exit 2
fi
if ! git --git-dir "$gitdir" cat-file -e "$pin:protocol/schema/schema.cue" 2>/dev/null; then
	echo "design-contract: spec is pinned at $pin and its repository does not have that commit — fetch it; the control cannot read the contract it judges" >&2
	exit 2
fi

git --git-dir "$gitdir" show "$pin:protocol/schema/schema.cue" >"$work/protocol-schema.cue" || exit 2
: >"$work/spec-declared.txt"
while IFS= read -r f; do
	case "$f" in
	*.cue) git --git-dir "$gitdir" show "$pin:$f" >>"$work/spec-declared.txt" || exit 2 ;;
	esac
done < <(git --git-dir "$gitdir" ls-tree -r --name-only "$pin" -- schema protocol/schema)

args=("$root/DESIGN.cue" "$work/protocol-schema.cue" "$work/spec-declared.txt" "$root/design/method-shape-baseline.tsv")
case "$mode" in
check) python3 "$SELF/design-contract.py" check "${args[@]}" ;;
--self-test) python3 "$SELF/design-contract.py" --self-test "${args[@]}" ;;
--emit-baseline) python3 "$SELF/design-contract.py" --emit-baseline "${args[@]}" ;;
*)
	echo "design-contract: unknown argument: $mode" >&2
	exit 2
	;;
esac
