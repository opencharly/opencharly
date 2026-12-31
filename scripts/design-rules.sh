#!/usr/bin/env bash
# design-rules.sh — the controls of DESIGN.md and DESIGN.cue: the checks that hold for the four
# laws (everything is a plugin; every change is part of a plan; a word is known by its
# properties; CUE first). Every rule is a bold `**D-<AREA>-<n>` definition; a text without them
# fails, there is no other form.
#
#   1 cited rules      every cited rule id exists, and every rule is defined once
#   2 examples         every ```yaml block fits #Document, every ```cue block fits #Plugin
#   3 word blind       DESIGN.cue names no definition or key after a word a plugin serves
#                      (D-CHARLY-1, D-TEXT-4). The words come from the plugin repositories the
#                      tree pins (.gitmodules: plugin-<word>), and the core names allowed to
#                      share one are the list DESIGN.md itself states in D-CHARLY-1
#
# Usage: bash scripts/design-rules.sh [root]              (uses scripts/design-cue.sh for the pinned cue)
#        bash scripts/design-rules.sh --self-test [root]  (mutates copies; proves each refusal fires)
set -euo pipefail

self_test=0
if [ "${1:-}" = "--self-test" ]; then
	self_test=1
	shift
fi
here="$(cd "$(dirname "$0")" && pwd)"
root="${1:-$(cd "$here/.." && pwd)}"

# cue prints the path of the pinned CUE binary (scripts/design-cue.sh).
cue_bin() { bash "$here/design-cue.sh"; }

# checks <root> <cue> — run the four refusals against the tree at <root>; exits non-zero on the
# first one that fires. Prints one line per control that passes.
checks() {
	local r="$1" cue="$2"
	local md="$r/DESIGN.md" cue_file="$r/DESIGN.cue"
	local work
	work="$(mktemp -d)"
	trap 'rm -rf "$work"' RETURN

	if [ ! -f "$md" ] || ! grep -q '^\*\*D-CHARLY-1 ' "$md" 2>/dev/null; then
		echo "design-rules: DESIGN.md states no **D-CHARLY-1 rule; it is not in the rules' form" >&2
		return 1
	fi

	# 1 cited rules: definitions are `**D-AREA-n ...` at the start of a line; citations are any D-AREA-n.
	python3 - "$md" "$cue_file" <<'PY' || return 1
import re, sys
md, cu = sys.argv[1], sys.argv[2]
t = open(md).read()
defs = re.findall(r'^\*\*D-([A-Z]+)-([0-9]+) ', t, re.M)
ids = [f"D-{a}-{b}" for a, b in defs]
bad = []
seen = {}
for i in ids:
    seen[i] = seen.get(i, 0) + 1
for i, n in sorted(seen.items()):
    if n > 1:
        bad.append(f"rule {i} is defined {n} times")
cited = set(re.findall(r'\bD-[A-Z]+-[0-9]+\b', t))
cited |= set(re.findall(r'\bD-[A-Z]+-[0-9]+\b', open(cu).read()))
for i in sorted(cited - set(ids)):
    bad.append(f"cited rule {i} is not defined")
if bad:
    print("design-rules: rules: " + "; ".join(bad))
    sys.exit(1)
print(f"design-rules: {len(ids)} rules defined once; {len(cited)} cited ids all exist")
PY

	# 2 examples: each fenced yaml block is a document (#Document), each fenced cue block a plugin (#Plugin).
	mkdir -p "$work/yaml" "$work/pkg"
	python3 - "$md" "$work" <<'PY' || return 1
import os, re, sys
md, w = sys.argv[1], sys.argv[2]
t = open(md).read()
blocks = re.findall(r'```(yaml|cue)\n(.*?)```', t, re.S)
yaml_n = cue_n = 0
for kind, body in blocks:
    if kind == 'yaml':
        yaml_n += 1
        open(os.path.join(w, "yaml", f"ex{yaml_n}.yaml"), 'w').write(body)
    else:
        cue_n += 1
        lines = body.split('\n')
        if not lines[0].startswith('package '):
            sys.exit(f"design-rules: example {cue_n} has no package line")
        rest = lines[1:]
        imports = [l for l in rest if l.startswith('import ')]
        rest = [l for l in rest if not l.startswith('import ')]
        out = ['package charly', ''] + imports + ['', '_x: #Plugin & {'] + ['\t' + l for l in rest] + ['}']
        open(os.path.join(w, "pkg", f"p{cue_n}.cue"), 'w').write('\n'.join(out) + '\n')
PY
	cp "$cue_file" "$work/pkg/DESIGN.cue"
	for f in "$work"/yaml/ex*.yaml; do
		[ -e "$f" ] || continue
		"$cue" vet -c -d '#Document' "$cue_file" "$f" || { echo "design-rules: an example does not fit #Document (${f##*/})"; return 1; }
	done
	if ls "$work"/pkg/p*.cue >/dev/null 2>&1; then
		(cd "$work/pkg" && "$cue" vet -c .) || { echo "design-rules: a cue example does not fit #Plugin"; return 1; }
	fi
	echo "design-rules: examples fit the shapes ($(ls "$work"/yaml/ex*.yaml 2>/dev/null | wc -l | tr -d ' ') document(s), $(ls "$work"/pkg/p*.cue 2>/dev/null | wc -l | tr -d ' ') plugin(s))"

	# 3 word blind: DESIGN.cue names no definition or key after a word a plugin serves, beyond
	# the core names DESIGN.md's D-CHARLY-1 lists. The words are the plugin repositories the
	# tree pins (.gitmodules: plugin-<word>, D-TEXT-4).
	python3 - "$cue_file" "$md" "$r/.gitmodules" <<'PY' || return 1
import re, sys
cu, md, gm = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    subs = re.findall(r'^\[submodule "plugin-([^"]+)"\]', open(gm).read(), re.M)
except FileNotFoundError:
    sys.exit("design-rules: no .gitmodules at the root; the plugin repositories are how the words a plugin serves are known")
if not subs:
    sys.exit("design-rules: .gitmodules names no plugin-<word> repository; the served words cannot be derived")
def norm(s):
    # a definition is CamelCase and a key snake_case; a repository name uses '-'
    return s.replace('-', '').replace('_', '').lower()
words = {norm(s) for s in subs}
m = re.search(r'the design says so here:((?: `[a-z0-9_]+`[,.;]?)+)', open(md).read())
core = {norm(c) for c in re.findall(r'`([a-z0-9_]+)`', m.group(1))} if m else set()
t = open(cu).read()
bad = []
for d in sorted(set(re.findall(r'^#([A-Za-z0-9_]+):', t, re.M))):
    if norm(d) in words and norm(d) not in core:
        bad.append(f"definition #{d}")
for k in sorted(set(re.findall(r'^\s*([a-z][a-z0-9_]*)\??!?:', t, re.M))):
    if norm(k) in words and norm(k) not in core:
        bad.append(f"key {k}")
if bad:
    hint = "" if m else " (DESIGN.md's D-CHARLY-1 names no core list: add 'the design says so here: `…`')"
    print("design-rules: DESIGN.cue names a plugin's word: " + ", ".join(bad) + hint)
    sys.exit(1)
print(f"design-rules: DESIGN.cue names no plugin's word ({len(words)} served word(s) from {len(subs)} plugin repositorie(s), {len(core)} core name(s))")
PY
}

if [ "$self_test" = 0 ]; then
	checks "$root" "$(cue_bin)"
	exit 0
fi

# --self-test: each refusal is exercised on a mutated copy of a small valid fixture, and one
# unmutated copy must pass. An arm is red unless the check exits non-zero AND names the refusal
# it expects, so deleting one refusal makes its own arm fail (another refusal's message, or no
# failure at all).
cue="$(cue_bin)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fails=0
arm() {
	local name="$1" want="$2" expect="$3" r="$4" out rc last
	out="$(checks "$r" "$cue" 2>&1)" && rc=0 || rc=$?
	last="${out##*$'\n'}"
	if [ "$want" = pass ] && [ "$rc" = 0 ]; then
		echo "  PASS  $name"
	elif [ "$want" = fail ] && [ "$rc" != 0 ] && [[ "$out" == *"$expect"* ]]; then
		echo "  PASS  $name -> $last"
	else
		echo "  FAIL  $name (want $want naming '$expect', rc=$rc): $last" >&2
		fails=$((fails + 1))
	fi
}
fixture() {
	local r="$1"
	mkdir -p "$r"
	cat >"$r/DESIGN.md" <<'MD'
**D-CHARLY-1 Everything is a plugin.** Every word is a plugin's.
- Where a word that a plugin serves (D-CHARLY-2) is also a name in `DESIGN.cue`, the design says so here: `build`.

**D-CHARLY-2 A word is known by its properties.** Text.

```yaml
name: ok
```
MD
	cat >"$r/DESIGN.cue" <<'CUE'
package charly

#Document: {
	name?: string
}
#Plugin: {
	name?: string
}
#Check: {
	name?: string
}
build?: string
CUE
	printf '[submodule "plugin-build"]\n\tpath = plugin-build\n\n[submodule "plugin-candy"]\n\tpath = plugin-candy\n' >"$r/.gitmodules"
}

fixture "$work/ok"
arm "a valid tree passes" pass "-" "$work/ok"

# The form arm isolates the form guard: no rule at all, and a DESIGN.cue and .gitmodules the
# other controls pass, so only the missing **D-CHARLY-1 line can fail.
mkdir -p "$work/form"
printf 'A text with no rule at all.\n' >"$work/form/DESIGN.md"
printf 'package charly\n\n#Document: {\n\tname?: string\n}\n#Plugin: {\n\tname?: string\n}\n' >"$work/form/DESIGN.cue"
printf '[submodule "plugin-candy"]\n\tpath = plugin-candy\n' >"$work/form/.gitmodules"
arm "a DESIGN.md without any **D-CHARLY-1 rule fails on its form" fail "states no **D-CHARLY-1 rule" "$work/form"

fixture "$work/missing"
printf '\nA citation of D-NONE-9 stands here.\n' >>"$work/missing/DESIGN.md"
arm "a cited rule that is not defined fails" fail "cited rule D-NONE-9 is not defined" "$work/missing"

fixture "$work/dup"
printf '\n**D-CHARLY-2 A word is known by its properties.** Again.\n' >>"$work/dup/DESIGN.md"
arm "a rule defined twice fails" fail "rule D-CHARLY-2 is defined 2 times" "$work/dup"

fixture "$work/badyaml"
printf '\n```yaml\nunknown_field: 1\n```\n' >>"$work/badyaml/DESIGN.md"
arm "a yaml example outside #Document fails" fail "does not fit #Document" "$work/badyaml"

fixture "$work/badcue"
printf '\n```cue\npackage charly\n\nx: 1\n```\n' >>"$work/badcue/DESIGN.md"
arm "a cue example outside #Plugin fails" fail "a cue example does not fit #Plugin" "$work/badcue"
fixture "$work/badpkg"
printf '\n```cue\nimport "list"\n\n#X: list\n```\n' >>"$work/badpkg/DESIGN.md"
arm "a cue example without a package line fails" fail "has no package line" "$work/badpkg"

fixture "$work/hyphen"
printf '\n[submodule "plugin-kernel-param"]\n\tpath = plugin-kernel-param\n' >>"$work/hyphen/.gitmodules"
printf '#KernelParam: { name?: string }\n' >>"$work/hyphen/DESIGN.cue"
arm "a CamelCase definition of a hyphenated served word fails" fail "names a plugin's word: definition #KernelParam" "$work/hyphen"

fixture "$work/hyphenkey"
printf '\n[submodule "plugin-kernel-param"]\n\tpath = plugin-kernel-param\n' >>"$work/hyphenkey/.gitmodules"
printf 'kernel_param?: string\n' >>"$work/hyphenkey/DESIGN.cue"
arm "a snake_case key of a hyphenated served word fails" fail "names a plugin's word: key kernel_param" "$work/hyphenkey"

fixture "$work/word"
printf 'candy?: string\n' >>"$work/word/DESIGN.cue"
arm "a key after a served word that D-CHARLY-1 does not list fails" fail "names a plugin's word: key candy" "$work/word"

fixture "$work/defword"
printf '#Candy: { name?: string }\n' >>"$work/defword/DESIGN.cue"
arm "a definition after a served word fails" fail "names a plugin's word: definition #Candy" "$work/defword"

fixture "$work/nolist"
sed -i 's/the design says so here: `build`\./the design says nothing of it./' "$work/nolist/DESIGN.md"
arm "a core name shared with a served word needs D-CHARLY-1's list" fail "names a plugin's word: key build" "$work/nolist"

fixture "$work/nomodules"
rm "$work/nomodules/.gitmodules"
arm "a tree without .gitmodules cannot derive the words" fail "no .gitmodules at the root" "$work/nomodules"

fixture "$work/emptymodules"
printf '[submodule "charly"]\n\tpath = charly\n' >"$work/emptymodules/.gitmodules"
arm "a .gitmodules with no plugin-<word> entry cannot derive the words" fail "names no plugin-<word> repository" "$work/emptymodules"

if [ "$fails" != 0 ]; then
	echo "design-rules --self-test: FAILED ($fails arm(s))" >&2
	exit 1
fi
echo "design-rules --self-test: OK (every refusal fires)"
