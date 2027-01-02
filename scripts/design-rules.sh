#!/usr/bin/env bash
# design-rules.sh — the controls of DESIGN.md and DESIGN.cue that a script can decide. Every rule
# is a bold `**D-<AREA>-<n>` definition; a text without them fails, there is no other form.
#
#   1 rules      every cited rule id exists, and every rule is defined once
#   2 contract   DESIGN.cue is valid CUE
#   3 shapes     every `#Name` the text cites is defined in DESIGN.cue
#
# That the examples run is the work of the tests of the plugins they name (D-TEXT-3), and that core
# holds no word is checked in core's own repository (D-CHARLY-1).
#
# Usage: bash scripts/design-rules.sh [root]              (uses scripts/design-cue.sh for the pinned cue)
#        bash scripts/design-rules.sh --self-test         (mutates copies; proves each refusal fires)
set -euo pipefail

self_test=0
if [ "${1:-}" = "--self-test" ]; then
	self_test=1
	shift
fi
here="$(cd "$(dirname "$0")" && pwd)"
root="${1:-$(cd "$here/.." && pwd)}"

# checks <root> <cue> — run the controls against the tree at <root>; exits non-zero on the first
# one that refuses. Prints one line per control that passes.
checks() {
	local md="$1/DESIGN.md" cue_file="$1/DESIGN.cue" cue="$2"
	if ! grep -q '^\*\*D-CHARLY-1 ' "$md" 2>/dev/null; then
		echo "design-rules: DESIGN.md states no **D-CHARLY-1 rule; it is not in the rules' form" >&2
		return 1
	fi
	"$cue" vet -c=false "$cue_file" || { echo "design-rules: DESIGN.cue is not valid CUE"; return 1; }
	echo "design-rules: DESIGN.cue is valid"
	python3 - "$md" "$cue_file" <<'PY' || return 1
import re, sys
t, c = (open(f).read() for f in sys.argv[1:3])
ids = re.findall(r'^\*\*(D-[A-Z]+-[0-9]+) ', t, re.M)
cited = set(re.findall(r'\bD-[A-Z]+-[0-9]+\b', t + c))
names = set(re.findall(r'`(#[A-Z][A-Za-z]*)', t))
defined = set(re.findall(r'^(#[A-Za-z]+):', c, re.M))
bad = [f"rule {i} is defined {ids.count(i)} times" for i in sorted(set(ids)) if ids.count(i) > 1]
bad += [f"cited rule {i} is not defined" for i in sorted(cited - set(ids))]
bad += [f"the shape {n} is not defined in DESIGN.cue" for n in sorted(names - defined)]
if bad:
    sys.exit("design-rules: " + "; ".join(bad))
print(f"design-rules: {len(ids)} rules defined once; {len(cited)} cited ids and {len(names)} cited shapes all exist")
PY
}

cue="$(bash "$here/design-cue.sh")"
if [ "$self_test" = 0 ]; then
	checks "$root" "$cue"
	exit 0
fi

# --self-test: one unmutated copy of a small valid fixture passes, and each refusal is exercised on a
# mutated one. An arm is red unless the check exits non-zero AND names the refusal it expects, so
# deleting one refusal makes its own arm fail.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fails=0
arm() {
	local name="$1" want="$2" expect="$3" out rc
	out="$(checks "$work" "$cue" 2>&1)" && rc=0 || rc=$?
	if { [ "$want" = pass ] && [ "$rc" = 0 ]; } || { [ "$want" = fail ] && [ "$rc" != 0 ] && [[ "$out" == *"$expect"* ]]; }; then
		echo "  PASS  $name"
	else
		echo "  FAIL  $name (want $want naming '$expect', rc=$rc): ${out##*$'\n'}" >&2
		fails=$((fails + 1))
	fi
}
fixture() {
	printf '**D-CHARLY-1 Everything is a plugin.** See `#Word` and D-CHARLY-2.\n\n**D-CHARLY-2 Every change is part of a plan.** Text.\n' >"$work/DESIGN.md"
	printf 'package contract\n\n#Word: {\n\tkey?: string\n}\n' >"$work/DESIGN.cue"
}

fixture
arm "a valid pair passes" pass "-"
printf 'A text with no rule at all.\n' >"$work/DESIGN.md"
arm "a DESIGN.md without any **D-CHARLY-1 rule fails on its form" fail "states no **D-CHARLY-1 rule"
fixture
printf '\nA citation of D-NONE-9 stands here.\n' >>"$work/DESIGN.md"
arm "a cited rule that is not defined fails" fail "cited rule D-NONE-9 is not defined"
fixture
printf '\n**D-CHARLY-2 Again.** Text.\n' >>"$work/DESIGN.md"
arm "a rule defined twice fails" fail "rule D-CHARLY-2 is defined 2 times"
fixture
printf '\nThe shape `#Nothing` stands here.\n' >>"$work/DESIGN.md"
arm "a cited shape that is not defined fails" fail "the shape #Nothing is not defined"
fixture
printf 'x: "a" & 1\n' >>"$work/DESIGN.cue"
arm "a DESIGN.cue that is not valid fails" fail "DESIGN.cue is not valid CUE"

if [ "$fails" != 0 ]; then
	echo "design-rules --self-test: FAILED ($fails arm(s))" >&2
	exit 1
fi
echo "design-rules --self-test: OK (every refusal fires)"
