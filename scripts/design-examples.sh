#!/usr/bin/env bash
# design-examples.sh — validate every example of DESIGN.md and GRIEVANCES.md and every negative case against
# DESIGN.cue with CUE v0.18.0 (design/checks.md, D-PAT-4).
#
# Examples. Every ```yaml block in DESIGN.md and GRIEVANCES.md is preceded by a marker line:
#   <!-- example: <id> -->               a complete document
#   <!-- example: <id> context -->       part of the shared project context (also validated alone)
#   <!-- example: <id> uses-context -->  a fragment of the shared project
#   <!-- example: <id> labels -->        an artifact's decoded labels, validated by cue vet -d '#Labels' alone
# A DESIGN.md marker ends with ` owner=<word>` before its `-->`, the example's owner (D-REPO-4);
# design-consistency.sh checks it, and this script reads past it.
# An unmarked block, a ```yml fence or an indented yaml fence fails the check, so no example
# escapes validation. DESIGN.md's context blocks and every uses-context block of a document form
# that document's project, validated as one document (so project-wide rules see all of it). Each document must pass
#   1. shape, as the loader checks it (§11.2 rule 3): each node against the one definition its
#      kind key selects —  cue vet -c DESIGN.cue load.cue -l '"doc"' <doc>
#   2. the same verdict from the root union —  cue vet -d '#Document' DESIGN.cue <doc>
#      (proves the user-facing command and the loader dispatch agree)
#   3. design/example/rules.cue: an empty `violation` list (the §12.4 rules whose "Design check"
#      column says rules.cue)
#
# Negatives. Each design/negative/*.yaml starts with header comments:
#   # rule: D-…            the rule it breaks (a DESIGN.cue tag or a §12.4 rule)
#   # expect: <text>       text the failure output must contain
#   # def: #Reply          optional; the definition to validate against (default #Document)
# A §12.4 rule (D-VAL-*) is checked through rules.cue, and the case must pass the schema so it
# isolates that rule; a protocol case (# def:) with
# `cue vet -d <def>`; any other through the loader dispatch, and the root union must reject it
# too. A case that passes, or fails without its expected text, fails the check.
#
# Usage: bash scripts/design-examples.sh   (run in the repository root)
set -euo pipefail

root="$PWD" # the repository root it runs in
cue="$(bash "$root/scripts/design-cue.sh")"
schema="$root/DESIGN.cue"
load="$root/design/example/load.cue"
rules="$root/design/example/rules.cue"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fail=0
bad() { echo "FAIL $*"; fail=1; }

# shape <doc>: the loader's view (§11.2): the node definitions its kind keys select, then the steps
# dispatched by their intent and verb keys (D-LOAD-5). Prints the diagnostics; fails on any.
shape() {
	local out disp rc=0
	out="$("$cue" vet -c "$schema" "$load" -l '"doc"' "$1" 2>&1)" || rc=1
	[[ -z "$out" ]] || echo "$out"
	if ! disp="$("$cue" export "$schema" "$load" -l '"doc"' "$1" -e dispatch 2>&1)"; then
		echo "$disp"
		return 1
	fi
	if [[ "$(tr -d ' \n' <<<"$disp")" != "[]" ]]; then
		echo "$disp"
		rc=1
	fi
	return "$rc"
}

# plain <doc> <out>: the document without its `null`s, because each clears a value and is none itself
# (D-DEF-5). "Any value" in the place of each `null` first shows that its key is a field or an entry of
# a map. A `null` where a node stands, or in a list, stays, so the schema refuses it. One inside an
# `#Opaque` value goes too, which changes no verdict: such a value admits anything. A document without a
# `null`, or one CUE cannot read, stays as it is. Prints the diagnostics; fails on any.
fields="$("$cue" export "$schema" "$load" "$rules" -e '{document: _directiveSet, node: _candyFieldSet, body: _deployFieldSet, kind: {for k, _ in #KindAlt {(k): _innerTable[k] != _|_}}}')"
plain() {
	cp "$1" "$2"
	rm -f "$work/key.cue"
	"$cue" export "$1" --out json > "$work/written.json" 2>/dev/null || return 0
	python3 - "$fields" "$work" "$2" <<'PY' || return 1
import json, sys
field, work, out = json.loads(sys.argv[1]), sys.argv[2], sys.argv[3]
ANY = object()

def read(v, at, drop):
    """at: the kind of mapping v is — `document`, `node`, `body`, or None below a field."""
    if isinstance(v, list):
        return [read(x, None, drop) for x in v]
    if not isinstance(v, dict):
        return v
    known = field.get(at, {})
    if at == "node":  # beside its kind key a node has no other field; without one it is a candy
        known = [k for k in field["kind"] if v.get(k) is not None] or known
    got = {}
    for k, x in v.items():
        inner = at is not None and k not in known
        if x is None and not inner:
            if not drop:
                got[k] = ANY
            continue
        below = "node" if inner else "body" if at == "node" and field["kind"].get(k) else None
        got[k] = read(x, below, drop)
    return got

def cue(v):
    if v is ANY:
        return "_"
    if isinstance(v, dict):
        return "{" + ", ".join(text(k) + ": " + cue(x) for k, x in v.items()) + "}"
    if isinstance(v, list):
        return "[" + ", ".join(map(cue, v)) + "]"
    return text(v)

def text(v):
    return json.dumps(v, ensure_ascii=False)

doc = json.load(open(work + "/written.json"))
rest = read(doc, "document", True)
if rest != doc:
    open(work + "/key.cue", "w").write("package design\ndoc: " + cue(read(doc, "document", False)) + "\n")
    open(out, "w").write(text(rest))
PY
	[[ ! -f "$work/key.cue" ]] || "$cue" vet -c=false "$schema" "$load" "$work/key.cue" 2>&1
}

# ── extract ──────────────────────────────────────────────────────────────────
# The documents whose yaml blocks are examples. DESIGN.md holds the shared project's `context`
# blocks; every other document is a second project of its own uses-context blocks plus those
# context blocks (A.5), so its examples are held to this design without colliding with its names.
docs=(DESIGN.md GRIEVANCES.md)
# The definition a single-definition mode is validated against alone (A.5).
declare -A mode_def=([labels]='#Labels')

# extract <document> <dir>: writes <dir>/<id>.yaml, .mode and .line; reports unmarked blocks,
# bad fences and duplicate ids under the document's own name.
extract() {
	local src="$1" dir="$2"
	mkdir -p "$dir"
	awk -v out="$dir" -v src="$src" '
		function flush() { close(file) }
		# a fence that is not a yaml block (```text, ```bash, …) is skipped whole: markers shown in
		# it are illustrations, not markers
		/^[ \t]*```[ \t]*(yaml|yml)/ && !/^```yaml[ \t]*$/ && inblock == 0 && !other {
			printf "BADFENCE %s:%d\n", src, NR; next
		}
		/^```/ && !/^```yaml[ \t]*$/ && inblock == 0 { other = !other; next }
		other { next }
		/^<!-- example: / {
			line = $0; sub(/ owner=[a-z][a-z0-9-]*/, "", line)  # the owner is checked by design-consistency.sh (D-REPO-4)
			n = split(line, w, " "); id = w[3]; mode = (w[4] == "-->") ? "alone" : w[4]
			marked = NR; prev_nonblank = NR; next
		}
		/^```yaml[ \t]*$/ {
			if (marked != prev_nonblank) { printf "UNMARKED %s:%d\n", src, NR; inblock = 2; next }
			if (seen[id]++) { printf "DUPLICATE %s:%d %s\n", src, NR, id }
			file = out "/" id ".yaml"; printf "" > file
			print mode > (out "/" id ".mode"); close(out "/" id ".mode")
			printf "%d\n", NR > (out "/" id ".line"); close(out "/" id ".line")
			inblock = 1; next
		}
		/^```[ \t]*$/ && inblock { if (inblock == 1) flush(); inblock = 0; next }
		inblock == 1 { print > file }
		NF { prev_nonblank = NR }
	' "$root/$src" > "$dir/extract.log"
	while read -r kind where id; do
		case "$kind" in
		UNMARKED) bad "$where: a yaml block without an <!-- example: … --> marker" ;;
		BADFENCE) bad "$where: a yaml example starts with \`\`\`yaml at the start of a line" ;;
		DUPLICATE) bad "$where: example id '$id' is used twice" ;;
		esac
	done < "$dir/extract.log"
}

shopt -s nullglob
for src in "${docs[@]}"; do extract "$src" "$work/$src"; done

# project <dir>: the document's project — DESIGN.md's context blocks, then the document's own
# context and uses-context blocks. A document other than DESIGN.md with no such block has no project:
# its examples are complete documents, each validated alone.
project() {
	local dir="$1" m
	if [[ "$dir" != "$work/DESIGN.md" ]] && ! grep -qxE 'context|uses-context' "$dir"/*.mode 2>/dev/null; then
		return 0
	fi
	: > "$dir/project.yaml"
	for m in "$work/DESIGN.md"/*.mode; do
		[[ "$(cat "$m")" == context ]] && cat "${m%.mode}.yaml" >> "$dir/project.yaml"
	done
	for m in "$dir"/*.mode; do
		[[ "$dir" != "$work/DESIGN.md" && "$(cat "$m")" == context ]] && cat "${m%.mode}.yaml" >> "$dir/project.yaml"
		[[ "$(cat "$m")" == uses-context ]] && cat "${m%.mode}.yaml" >> "$dir/project.yaml"
	done
	echo shared > "$dir/project.mode"
	echo "the shared project" > "$dir/project.line"
}

# ── validate examples ───────────────────────────────────────────────────────────
count=0
for src in "${docs[@]}"; do
	dir="$work/$src"
	project "$dir"
	for y in "$dir"/*.yaml; do
		id="$(basename "$y" .yaml)"
		[[ -f "$dir/$id.mode" ]] || continue
		mode="$(cat "$dir/$id.mode")"
		line="$(cat "$dir/$id.line")"
		doc="$y"
		case "$mode" in
		alone | context | shared) ;;
		uses-context) continue ;; # validated as part of its document's project
		*)
			if [[ -z "${mode_def[$mode]:-}" ]]; then
				bad "$src:$line: example '$id' has unknown mode '$mode'"
				continue
			fi
			count=$((count + 1))
			if ! out="$("$cue" vet -c -d "${mode_def[$mode]}" "$schema" "$doc" 2>&1)"; then
				bad "$src:$line: example '$id' does not validate:"
				echo "$out" | sed -n '1,20s/^/    /p'
			fi
			continue
			;;
		esac
		count=$((count + 1))
		if ! out="$(plain "$y" "$work/plain.yaml")"; then
			bad "$src:$line: example '$id' has a null where none may stand:"
			echo "$out" | sed -n '1,20s/^/    /p'
			continue
		fi
		doc="$work/plain.yaml"
		if ! out="$(shape "$doc")"; then
			bad "$src:$line: example '$id' does not validate:"
			echo "$out" | sed -n '1,20s/^/    /p'
			continue
		fi
		if ! out="$("$cue" vet -d '#Document' "$schema" "$doc" 2>&1)"; then
			bad "$src:$line: example '$id' passes the loader dispatch but not #Document:"
			echo "$out" | sed -n '1,20s/^/    /p'
			continue
		fi
		if ! v="$("$cue" export "$schema" "$load" "$rules" -l '"doc"' "$doc" -e violation 2>&1)"; then
			bad "$src:$line: example '$id': rules.cue failed:"
			echo "$v" | sed -n '1,20s/^/    /p'
		elif [[ "$v" != "[]" ]]; then
			bad "$src:$line: example '$id' breaks a whole-document rule:"
			echo "$v" | sed 's/^/    /'
		fi
	done
done
echo "examples: $count validated"

# ── negatives ─────────────────────────────────────────────────────────────────
ncount=0
for n in "$root"/design/negative/*.yaml; do
	name="$(basename "$n")"
	rule="$(sed -n '/^# rule: /{s///p;q;}' "$n")"
	expect="$(sed -n '/^# expect: /{s///p;q;}' "$n")"
	def="$(sed -n '/^# def: /{s///p;q;}' "$n")"
	def="${def:-#Document}"
	ncount=$((ncount + 1))
	if [[ -z "$rule" || -z "$expect" ]]; then
		bad "design/negative/$name: missing '# rule:' or '# expect:' header"
		continue
	fi
	if [[ "$def" == "#Document" ]] && ! out="$(plain "$n" "$work/plain.yaml")"; then
		if [[ "$rule" == D-VAL-* ]] || ! grep -qF -- "$expect" <<<"$out"; then
			bad "design/negative/$name ($rule): a null stands where none may, and the case expects '$expect':"
			echo "$out" | sed -n '1,12s/^/    /p'
		fi
		continue
	fi
	[[ "$def" != "#Document" ]] || n="$work/plain.yaml"
	if [[ "$rule" == D-VAL-* ]]; then
		# a §12.4 case breaks its whole-document rule and nothing else: the schema must accept it
		if ! out="$("$cue" vet -c -d '#Document' "$schema" "$n" 2>&1)"; then
			bad "design/negative/$name ($rule): also fails the schema, so it does not isolate its rule:"
			echo "$out" | sed -n '1,10s/^/    /p'
			continue
		fi
		if ! out="$("$cue" export "$schema" "$load" "$rules" -l '"doc"' "$n" -e violation 2>&1)"; then
			bad "design/negative/$name ($rule): rejected by the schema instead of by rules.cue:"
			echo "$out" | sed -n '1,10s/^/    /p'
			continue
		fi
		if ! grep -q "\"rule\": \"$rule\"" <<<"$out"; then
			bad "design/negative/$name: expected a $rule violation, got: $(tr -d '\n' <<<"$out")"
			continue
		fi
	elif [[ "$def" != "#Document" ]]; then
		if out="$("$cue" vet -d "$def" "$schema" "$n" 2>&1)"; then
			bad "design/negative/$name ($rule): accepted by $def, but must be rejected"
			continue
		fi
	else
		if out="$(shape "$n")"; then
			bad "design/negative/$name ($rule): accepted by the loader dispatch, but must be rejected"
			continue
		fi
		if "$cue" vet -d '#Document' "$schema" "$n" >/dev/null 2>&1; then
			bad "design/negative/$name ($rule): rejected by the loader dispatch but accepted by #Document"
			continue
		fi
	fi
	if ! grep -qF -- "$expect" <<<"$out"; then
		bad "design/negative/$name ($rule): rejected, but not with '$expect':"
		echo "$out" | sed -n '1,12s/^/    /p'
	fi
done
echo "negatives: $ncount checked"

exit "$fail"
