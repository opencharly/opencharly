#!/usr/bin/env bash
# design-rules.sh — the controls of the new DESIGN.md and DESIGN.cue: the checks that hold for
# the four laws (everything is a plugin; every change is part of a plan; a word is known by its
# properties; CUE first). They run only when DESIGN.md is written in the new rules (a bold
# `**D-<AREA>-<n>` definition); the old text is skipped and its own controls in
# design-check.sh still judge it.
#
#   1 cited rules      every cited rule id exists, and every rule is defined once
#   2 examples         every ```yaml block fits #Document, every ```cue block fits #Plugin
#   3 word blind       DESIGN.cue names no definition or key after a word a plugin serves,
#                      beyond the contract's own core vocabulary (D-CHARLY-3, D-CHARLY-4)
#
# Usage: bash scripts/design-rules.sh [root]   (uses scripts/design-cue.sh for the pinned cue)
set -euo pipefail

root="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
md="$root/DESIGN.md"
cue_file="$root/DESIGN.cue"

if ! grep -q '^\*\*D-CHARLY-1 ' "$md" 2>/dev/null; then
	echo "design-rules: old text, skipped"
	exit 0
fi
cue="$(bash "$root/scripts/design-cue.sh")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# 1 cited rules: definitions are `**D-AREA-n ...` at the start of a line; citations are any D-AREA-n.
python3 - "$md" "$cue_file" <<'PY'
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
python3 - "$md" "$work" <<'PY'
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
	"$cue" vet -c=false -d '#Document' "$cue_file" "$f" || { echo "design-rules: $f does not fit #Document"; exit 1; }
done
if ls "$work"/pkg/p*.cue >/dev/null 2>&1; then
	(cd "$work/pkg" && "$cue" vet -c=false .) || { echo "design-rules: a cue example does not fit #Plugin"; exit 1; }
fi
echo "design-rules: examples fit the shapes ($(ls "$work"/yaml/ex*.yaml 2>/dev/null | wc -l | tr -d ' ') document(s), $(ls "$work"/pkg/p*.cue 2>/dev/null | wc -l | tr -d ' ') plugin(s))"

# 3 word blind: DESIGN.cue names no definition or key after a word a plugin serves, beyond core's own.
python3 - "$cue_file" <<'PY'
import re, sys
words = set("""add agent agent_line answer apt attempt begin both both_line box brief bring broken brought built catalog check chroot clean cluster command commit conf container container_secret copy deploy device directory dnf document double endpoint engine env envfile extend file folder1 forget gently gpu here host http hypervisor image image_in init inside inside1 keep kind kube kube_pod lease leftover limited log logs loud machine made manager manifest migrate motd mount nests note overlay package pacman panel panel_line part patience pipeline place1 plan play pod podman port processor program progress publish published put qemu question register remote remove renew repo report restart rewrite room root rough running said schema script secret seed service share shell shout shouted size skill sleepy slow snapshot ssh start status stop systemd talk2 test thief together tree upload versions vm volume which workload""".split())
core = set("""check command document file forget inside keep made plan program secret status""".split())
core_defs = {"answer", "check", "document", "plan", "size"}
t = open(sys.argv[1]).read()
bad = []
for d in sorted(set(re.findall(r'^#([A-Za-z0-9_]+):', t, re.M))):
    if d.lower() in words and d.lower() not in core_defs:
        bad.append(f"definition #{d}")
for k in sorted(set(re.findall(r'^\s*([a-z][a-z0-9_]*)\??!?:', t, re.M))):
    if k in words and k not in core:
        bad.append(f"key {k}")
if bad:
    print("design-rules: DESIGN.cue names a plugin's word: " + ", ".join(bad))
    sys.exit(1)
print("design-rules: DESIGN.cue names no plugin's word (definitions and keys)")
PY
