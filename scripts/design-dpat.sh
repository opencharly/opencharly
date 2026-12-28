#!/usr/bin/env bash
# design-dpat.sh — the schema-pattern gate over DESIGN.cue and every pinned plugin CUE module.
#
# §10.1 states the patterns and design/checks.md A.11 describes this gate. This script is the control
# for D-PAT-1 and D-PAT-2, over the half of each that the pinned CUE text decides:
#
#   D-PAT-1  no `close(` call, no field written `f?: _|_`, no open struct except the `#Opaque`
#            definition, every use of `#Opaque` marks itself `// S10` or is a placeholder of spec
#            (D-SCH-12), and no union is written out alternative by alternative: a `|` disjunction
#            outside an `or(...)` is a violation, except a default with the one alternative beside it
#            (S3) and the named scalar with one reserved word S2 permits (`#Port | "auto"`).
#   D-PAT-2  one name, one home: a top-level definition is declared in exactly one pinned module,
#            so no module restates a definition another module already owns (D-SCH-1, D-SCH-2).
#
# WHAT THE GATE DOES NOT DECIDE, and does not pretend to (design/checks.md A.11 states the same split):
# D-PAT-2's OWNERSHIP half — whether the one home is the plugin that owns the word — needs the
# word-to-owner registry the loader builds from each plugin's `describe`, which is Go, not the
# pinned CUE text; its COMPOSITION half — that core derives the document schema from that registry
# (§10.3) — is the loader's runtime behaviour. D-PAT-3 — whether a choice is a key the author writes
# and whether a collection with identities is a map — is a design fact no line of text decides. So this
# control judges the FORM, and the design prose names the rest.
#
# WHAT IT READS. `DESIGN.cue` from the working tree, and the tree's own pin set, from the INDEX
# (`git ls-files --stage`), so the schema judged is the schema that ships: `spec` and every
# `plugin-*` gitlink. A pinned repository is read
# from its own object store, `<git-common-dir>/modules/<path>`, at the pinned commit — never from a
# checkout, which can be stale, dirty, or absent (a session worktree materializes no gitlink).
# Every `.cue` file in the pinned tree is in scope except a `vendor/` tree, which mirrors another
# system's published schema (the egress vendoring pipeline) instead of a shape of charly's own; the
# run reports how many files it left out, so the boundary is visible rather than silent.
#
# THE CENSUS. The tree carries known violations today — the §10.1 rewrite is D-PAT-1..4 — and a
# gate that is red on landing enforces nothing, so `design/dpat-baseline.tsv` records them as a
# census: one row per (file, rule, symbol) with the count of occurrences. The check tolerates
# exactly what the census records, reports each tolerated violation as known and names the issue
# that retires the census, and FAILS on anything else:
#   * MORE occurrences of a construct than its count — a new violation;
#   * FEWER — the census overstates the debt, so it is lowered in the change that fixes it. That
#     is what makes "the census must reach zero" true instead of aspirational: the last row
#     deleted leaves a plain check with nothing to tolerate.
#
# `design/dpat-baseline.tsv` is FROZEN: it may only shrink, and the check holds it to that by comparing
# it with itself at the merge base (DPAT_BASE, default origin/main). New known debt enters through
# `design/dpat-admission.tsv`, one row per (file, rule, symbol) with WHY it cannot be retired yet
# and the ISSUE that retires it; the check merges the two into one census. That is how a pin
# advance that surfaces an upstream shape — spec#402's `os:`/`source:` defs mirrored by
# plugin-distro's parity-guarded schema, or a value union `or()` cannot express (spec#385) —
# enters with its reason on the record instead of being blessed in the dark or blocking the pin.
# An admission row that no finding needs, a key present in BOTH files, and a row with no why or
# no issue are each findings.
# The line a violation sits on is NOT part of a row's key: an edit that shifts a known violation
# must not turn the gate red, and a new violation landing on a tolerated line must not be blessed.
#
# RULES, in the order a run reports them:
#   close    a `close(` call
#   absence  a field written `f?: _|_`, on one line or wrapped onto the next
#   open     an open struct that is not the `#Opaque` definition
#   opaque   a `#Opaque` use whose line does not mark itself `// S10`, other than a placeholder: a
#            definition of spec/schema/placeholder.cue whose whole value is `#Opaque` (D-SCH-12)
#   dup      a top-level definition name declared in a second pinned module (D-PAT-2)
#   union    a `|` disjunction outside `or(...)`, other than a default with its one
#            alternative or a named scalar with one reserved word (D-PAT-1)
#
# Comments and string literals are removed before a line is judged, so a schema that MENTIONS
# `close()` in prose is not a violation. Usage:
#
#   bash scripts/design-dpat.sh [<root>]        check the tree (exit 1 on any finding)
#   bash scripts/design-dpat.sh --self-test     prove every rule and both census directions fail
#   DPAT_BASE=<ref> bash scripts/design-dpat.sh  judge the frozen census against <ref>'s merge base
#                                                (default origin/main)
#   bash scripts/design-dpat.sh --emit-census   print the census these pins produce
#   bash scripts/design-dpat.sh -v              also list every known violation
set -uo pipefail

SELF=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$SELF/.." && pwd)
MODE=check
VERBOSE=0
for arg in "$@"; do
	case "$arg" in
	--self-test) MODE=self-test ;;
	--emit-census) MODE=emit ;;
	-v | --verbose) VERBOSE=1 ;;
	-*) printf 'design-dpat: unknown option %s\n' "$arg" >&2; exit 2 ;;
	*) ROOT=$(cd "$arg" && pwd) || exit 2 ;;
	esac
done
BASELINE="$ROOT/design/dpat-baseline.tsv"
ADMISSION="$ROOT/design/dpat-admission.tsv"
# The pinned module's object store, resolved the way GIT resolves it: a linked worktree keeps its
# submodule repositories under `<git-common-dir>/worktrees/<name>/modules/<path>`, so a store
# assumed to be `<git-common-dir>/modules/<path>` cannot read a pin advanced inside a session
# worktree (scripts/design-module-store.sh states the measurement).
. "$SELF/design-module-store.sh"

# ── the rule catalogue ─────────────────────────────────────────────────────────────────────────
# ONE place per rule: the id the census records, the pattern it enforces, and the sentence a report
# prints with it. RULES is the one list a run counts and --emit-census prints, so adding a rule is a
# case here and nothing else.
RULES="close absence open opaque dup union"
rule_text() {
	case "$1" in
	close) printf '%s' 'a close() call — write the shape as a definition (#Name: {...}); CUE closes a definition recursively, so close() is never written (§10.1 S1)' ;;
	absence) printf '%s' 'a field written f?: _|_ — a union whose alternatives differ only by an absent field never resolves; tag the alternatives in one table and derive the union (§10.1 S4)' ;;
	open) printf '%s' 'an open struct that is not the #Opaque definition — declare the shape as a closed definition; only #Opaque is open (§10.1 S10)' ;;
	opaque) printf '%s' 'a #Opaque use with no // S10 marker — mark the line, or type the field (D-KIND-5)' ;;
	dup) printf '%s' 'a definition name with a second home — one name is one S1 definition in its owning module; import the one definition instead of restating it (D-PAT-2, D-SCH-1, D-SCH-2)' ;;
	union) printf '%s' 'a union written out alternative by alternative — derive it from one tag table (S4) or one vocabulary table (S3); only a default with its one alternative (S3) and a named scalar with one reserved word (S2) are written inline (D-PAT-1)' ;;
	*) printf 'an unknown rule %s' "$1" ;;
	esac
}

# catalogue — "id=sentence" per rule, in RULES order. The one thing a caller passes when it needs
# the sentences; a rule added to RULES and rule_text is in every report with no further case.
catalogue() {
	local r
	for r in $RULES; do
		printf '%s=%s\n' "$r" "$(rule_text "$r")"
	done
}

# ── the pins ───────────────────────────────────────────────────────────────────────────────────
# pins <root> — "<path>\t<commit>" for every pinned plugin module of the tree, read from the index.
pins() {
	git -C "$1" ls-files --stage | awk -F'\t' '
		$1 ~ /^160000 / {
			split($1, meta, " ")
			if (meta[3] != "0") next
			if ($2 != "spec" && $2 !~ /^plugin-/) next
			printf "%s\t%s\n", $2, meta[2]
		}'
}

# ── the file stream ────────────────────────────────────────────────────────────────────────────
# Both readers below produce ONE stream of "@@FILE<TAB><display path>" markers followed by file
# content; the awk scanner is the only thing that judges it, so the fixture reader and the pin
# reader cannot drift apart in what they check. The counters are globals so the run can report the
# boundary: IN_SCOPE files judged, SKIPPED files a `vendor/` tree took out of scope.
#
# EVERY file body goes through `awk '1'`, which costs one process per file and buys the property
# the stream's grammar needs: the marker that opens a file starts a LINE. A blob with no trailing
# newline would otherwise glue the next file's marker onto its own last line — the scanner would
# not see the marker, and every line of the next file would be judged under the PREVIOUS file's
# name, silently. That is a smaller scan reporting success over a file it never attributed, the
# exact failure the loud-read and blind-run guards exist to prevent; measured on the pins, two of
# the in-scope files sat behind a blob without a final newline.
IN_SCOPE=0
SKIPPED=0
MODULES=0

# stream_pins <root> — the pinned modules. Fails LOUD when a pin cannot be read: a gate that
# silently judges fewer modules than it claims is the failure this control exists to prevent.
stream_pins() {
	local root="$1" path sha gitdir file
	while IFS=$'\t' read -r path sha; do
		[[ -n "$path" ]] || continue
		MODULES=$((MODULES + 1))
		gitdir=$(design_module_store "$root" "$path") || gitdir=""
		[[ -n "$gitdir" ]] || gitdir="$root/.git/modules/$path"
		if [[ ! -d "$gitdir" ]]; then
			printf 'design-dpat: %s is pinned and has no repository at %s — run `git submodule update --init %s`; the gate cannot read the schema it judges\n' \
				"$path" "$gitdir" "$path" >&2
			return 1
		fi
		if ! git --git-dir "$gitdir" cat-file -e "$sha" 2>/dev/null; then
			printf 'design-dpat: %s is pinned at %s and its repository does not have that commit — fetch it; the gate cannot read the schema it judges\n' \
				"$path" "$sha" >&2
			return 1
		fi
		while IFS= read -r file; do
			case "$file" in *.cue) ;; *) continue ;; esac
			emit_file "$path/$file" "$gitdir" "$sha" "$file"
		done < <(git --git-dir "$gitdir" ls-tree -r --name-only "$sha")
	done < <(pins "$root")
}

# stream_design <root> — the design's own schema (§10.1), from the working tree like every other
# step of design-check.sh, so an edit that is not staged is judged too. Appended after stream_pins,
# in the same shell, so IN_SCOPE counts it.
stream_design() {
	[[ -f "$1/DESIGN.cue" ]] || return 0
	IN_SCOPE=$((IN_SCOPE + 1))
	printf '@@FILE\tDESIGN.cue\n'
	awk '1' "$1/DESIGN.cue"
}

# emit_file <display> <gitdir> <commit> <path in the tree> — one stream entry, or nothing when a
# `vendor/` tree puts the file out of scope.
emit_file() {
	local display="$1" gitdir="$2" commit="$3" file="$4"
	case "/$file/" in
	*/vendor/*)
		SKIPPED=$((SKIPPED + 1))
		return 0
		;;
	esac
	IN_SCOPE=$((IN_SCOPE + 1))
	printf '@@FILE\t%s\n' "$display"
	git --git-dir "$gitdir" show "$commit:$file" | awk '1'
}

# stream_dir <dir> — the same stream from a plain directory tree (the self-test's fixture).
stream_dir() {
	local dir="$1" file display
	while IFS= read -r file; do
		display="${file#"$dir"/}"
		case "$display" in *.cue) ;; *) continue ;; esac
		case "/$display/" in
		*/vendor/*)
			SKIPPED=$((SKIPPED + 1))
			continue
			;;
		esac
		IN_SCOPE=$((IN_SCOPE + 1))
		printf '@@FILE\t%s\n' "$display"
		awk '1' "$file"
	done < <(find "$dir" -type f -name '*.cue' | sort)
}

# ── the scanner ───────────────────────────────────────────────────────────────────────────────
# scan <defs-out> — read the stream on stdin, write "<file>\t<line>\t<rule>\t<symbol>" per finding,
# and one "<file>\t<line>\t<name>\t<module>" record per TOP-LEVEL definition to <defs-out>. The
# symbol is the offending line's code with comments and strings removed and whitespace collapsed:
# the census keys on it, so a violation is recognised by WHAT it says, not by where it sits. The
# definition records are the one thing a line-by-line judge cannot decide — one name, one home is a
# fact about the WHOLE pinned set — so they leave this pass and `finish_dup` decides them, over the
# same `strip` state machine, rather than a second reader that could drift from this one.
scan() {
	local defs="$1"
	awk -v defs="$defs" '
	BEGIN { FS = "\t"; file = ""; ln = 0; depth = 0; blk = 0; str = 0; pending = 0; orcount = 0 }
	function norm(s) { gsub(/[ \t]+/, " ", s); sub(/^ /, "", s); sub(/ $/, "", s); return s }
	function emit(rule, text) { printf "%s\t%d\t%s\t%s\n", file, ln, rule, text }
	# literal_default(pos) — is the single bare `|` at pos one of the two alternatives of a LITERAL
	# default (§10.1 S3)? The `*` alternative is a string, a number, true, false or a named value, or it is the
	# empty default entry of a map, `*{default: {}}`, with `{[#Name]: …}` as the other side. Any other
	# `*` on a DEFINITION or a struct is a shape choice, not a default, and stays a union. Positions
	# are shared between CODE and KEEP, so the test reads KEEP (which keeps the quoted words) at the
	# position CODE gave.
	function literal_default(pos,   l, r, lit) {
		lit = "\\*(\"[^\"]*\"|[0-9][0-9.eE+-]*|true|false|_?[a-z][A-Za-z0-9_]*)"
		l = substr(KEEP, 1, pos - 1); sub(/[ \t]+$/, "", l)
		r = substr(KEEP, pos + 1); sub(/^[ \t]+/, "", r)
		if (l ~ (lit "$")) return 1
		if (r ~ ("^" lit "([^A-Za-z0-9_\"]|$)")) return 1
		if (l ~ /\*\{default: \{\}\}$/ && r ~ /^\{\[#[A-Za-z_][A-Za-z0-9_]*\]:/) return 1
		return 0
	}

	# reserved_word(pos) — is the single bare `|` at pos the S2 form "a named scalar or ONE reserved
	# word" (`#Port | "auto"`, either order)? One side must be a whole named-definition reference
	# — the value starts there, after a `:`, `(` or `,` — and the other one quoted word or the
	# bare CUE `null` (the D-DEF-5 tri-state: `null` clears an inherited name). `#A & #B |
	# "x"` is not it (the left side is a conjunction), and neither is `int | "auto"` (an inline
	# constraint, which S2 forbids at the use site). Whether the definition is a SCALAR is not
	# decidable from one line; design/checks.md A.11 records that half.
	function reserved_word(pos,   l, r, named, word, start) {
		named = "#[A-Za-z_][A-Za-z0-9_]*"
		word = "(\"[^\" ]+\"|null)"
		start = "(^|[:(,])[ \t]*"
		l = substr(KEEP, 1, pos - 1); sub(/[ \t]+$/, "", l)
		r = substr(KEEP, pos + 1); sub(/^[ \t]+/, "", r)
		if (l ~ (start named "$") && r ~ ("^" word "([^A-Za-z0-9_\"]|$)")) return 1
		if (l ~ (start word "$") && r ~ ("^" named "([^A-Za-z0-9_]|$)")) return 1
		return 0
	}

	# interpolation(s, i) — the position after the `)` that closes a `\(` opened just before i
	function interpolation(s, i,   n, c, open, quoted) {
		n = length(s); open = 1; quoted = 0
		while (i <= n && open > 0) {
			c = substr(s, i, 1)
			if (quoted) { if (c == "\\") i += 1; else if (c == "\"") quoted = 0 }
			else if (c == "\"") quoted = 1
			else if (c == "(") open += 1
			else if (c == ")") open -= 1
			i += 1
		}
		return i
	}

	# strip(s) — the line as CODE with its comments and string literals blanked (positions
	# preserved), and in KEEP the same line with its comments dropped and its strings kept. Code
	# decides what a line SAYS, so a `close()` inside a comment or a string is not a call. KEEP is
	# what a report and the census name it BY, because a quoted label (a containerd plugin ID, an
	# "@go(...)" value) is the shape, and blanking it would merge two different findings into one.
	# The state (blk, str) carries across lines, so a /* ... */ block and a """ string are read as
	# what they are rather than as code.
	function strip(s,   out, kept, i, n, c, rest, j) {
		out = ""; kept = ""; i = 1; n = length(s)
		while (i <= n) {
			c = substr(s, i, 1)
			if (blk) {
				rest = substr(s, i)
				if (index(rest, "*/") == 0) { KEEP = kept; return out }
				i += index(rest, "*/") + 1
				blk = 0
				continue
			}
			if (str) {
				if (substr(s, i, 2) == "\\(") { j = interpolation(s, i + 2); while (i < j) { out = out " "; kept = kept substr(s, i, 1); i += 1 }; continue }
				if (c == "\\") { out = out "  "; kept = kept c substr(s, i + 1, 1); i += 2; continue }
				if (substr(s, i, 3) == "\"\"\"") { out = out "   "; kept = kept "\"\"\""; i += 3; str = 0; continue }
				if (c == "\"") { out = out " "; kept = kept c; i += 1; str = 0; continue }
				out = out " "; kept = kept c; i += 1; continue
			}
			if (substr(s, i, 2) == "//") break
			if (substr(s, i, 2) == "/*") { blk = 1; out = out "  "; i += 2; continue }
			if (substr(s, i, 3) == "\"\"\"") {
				out = out "   "; kept = kept "\"\"\""; i += 3; str = 1
				rest = substr(s, i)
				if (index(rest, "\"\"\"") > 0) { j = index(rest, "\"\"\""); kept = kept substr(rest, 1, j + 2); i += j + 2; str = 0 }
				continue
			}
			if (c == "\"") { out = out " "; kept = kept c; i += 1; str = 1; continue }
			out = out c; kept = kept c; i += 1
		}
		KEEP = kept
		return out
	}

	/^@@FILE\t/ { file = substr($0, 8); ln = 0; depth = 0; blk = 0; str = 0; pending = 0; next }

	{
		if (file == "") next
		ln += 1
		raw = $0
		code = strip(raw)

		# absence, wrapped: the field ends its line and _|_ is alone on the next one
		if (pending && code ~ /^[ \t]*_\|_/) {
			emit("absence", pendingkeep " _|_")
			pending = 0
		} else if (pending) {
			pending = 0
		}

		if (code ~ /(^|[^A-Za-z0-9_])close[ \t]*[(]/) emit("close", norm(KEEP))
		if (code ~ /\?[ \t]*:[ \t]*_\|_/) emit("absence", norm(KEEP))
		if (code ~ /\?[ \t]*:[ \t]*$/) { pending = 1; pendingkeep = norm(KEEP) }

		# a #Opaque use outside its own definition marks itself // S10, or is a placeholder: spec
		# declares those in one file, and a placeholder is nothing but #Opaque (D-KIND-5, D-SCH-12)
		placeholder = (file == "spec/schema/placeholder.cue" && code ~ /^#[A-Za-z0-9_]+[ \t]*:[ \t]*#Opaque[ \t]*(@go\([^)]*\))?[ \t]*$/)
		if (code ~ /#Opaque/ && code !~ /^[ \t]*#Opaque[ \t]*:/ && raw !~ /\/\/ *S10/ && !placeholder) emit("opaque", norm(KEEP))

		# a TOP-LEVEL definition is one that starts in column 1; a definition nested in a struct is
		# its parent shape, so it is not a home of its own. CODE has comments and strings
		# blanked, so a `#Name:` inside either is not a definition, and it still starts with `#Name:`
		# when the line carries a trailing comment or a quoted value.
		if (code ~ /^#[A-Za-z0-9_]+[ \t]*:/) {
			nm = code; sub(/[ \t]*:.*$/, "", nm)
			mod = file; sub(/\/.*$/, "", mod)
			printf "%s\t%d\t%s\t%s\n", file, ln, nm, mod > defs
		}

		# open structs and unions, in ONE pass over the delimiters of a line. A standalone ... is an
		# open struct when its innermost open delimiter is a brace no #Opaque definition opened (a
		# spread and an open list are not). A `|` is a union written out alternative by alternative
		# unless it is inside an or(...) call (a derivation, S4/S3), is half of `_|_` (bottom), or is
		# one of the two alternatives of a literal default (literal_default above).
		i = 1
		nbar = 0
		while (i <= length(code)) {
			c = substr(code, i, 1)
			if (c == "{" || c == "(" || c == "[") {
				depth += 1
				delim[depth] = c
				mark[depth] = (c == "{" && substr(code, 1, i - 1) ~ /#Opaque[ \t]*:[ \t]*$/)
				opener[depth] = norm(KEEP)
				isor[depth] = (c == "(" && substr(code, 1, i - 1) ~ /(^|[^A-Za-z0-9_])or[ \t]*$/)
				if (isor[depth]) orcount += 1
				i += 1
				continue
			}
			if (c == "}" || c == ")" || c == "]") {
				if (depth > 0) { if (isor[depth]) orcount -= 1; depth -= 1 }
				i += 1
				continue
			}
			if (substr(code, i, 3) == "...") {
				if (depth > 0 && delim[depth] == "{" && !mark[depth]) {
					prev = substr(code, 1, i - 1); sub(/[ \t]+$/, "", prev)
					pc = tolower(substr(prev, length(prev), 1))
					# the symbol is the line that OPENED the struct: a lone ... on its own line
					# names nothing, and the definition that admitted it is what a reader needs.
					if (!(pc ~ /[a-z0-9_#]/ || pc == "]" || pc == ")" || pc == "\"")) emit("open", opener[depth])
				}
				i += 3
				continue
			}
			# A `|` is a disjunction only when it stands ALONE. `_|_` is bottom (the arm below),
			# and `||` is the CUE logical OR: neither neighbour of a lone `|` is a `|`, so
			# `substr(code, i ± 1, 1) == "|"` names the operator exactly, without a second
			# exclusion that could drift from the first. Measured: the guard from spec 545c73a8
			# `provide != _|_ && (env_provide != _|_ || mcp_provide != _|_ || …)` carries TWO
			# `||` and ZERO disjunctions, and the old arm counted them as one.
			if (c == "|" && orcount == 0 &&
				substr(code, i - 1, 1) != "|" && substr(code, i + 1, 1) != "|" &&
				!(i > 1 && substr(code, i - 1, 1) == "_" && substr(code, i + 1, 1) == "_")) {
				nbar += 1
				barpos[nbar] = i
			}
			i += 1
		}
		left = 0
		for (k = 1; k <= nbar; k++) if (!(literal_default(barpos[k]) || (nbar == 1 && reserved_word(barpos[k])))) left += 1
		if (left > 0) emit("union", norm(KEEP))
	}
	'
}

# finish_dup <defs> — the whole-set rule: one name, one home (D-PAT-2). A name declared in two
# pinned MODULES is two shapes wearing one name, so it can no longer be one S1 definition in its
# owning module; every definition site of such a name is a finding, and the report names the other
# homes. A name declared twice inside ONE module is not a finding: CUE unifies the declarations
# into the one definition (a pattern constraint and the rows of the same map are written that way).
finish_dup() {
	awk -F'\t' '
	BEGIN { n = 0 }
	{
		if ($4 == "DESIGN.cue") next # spec restates its names by design
		n += 1
		d_file[n] = $1; d_line[n] = $2; d_name[n] = $3; d_mod[n] = $4
		if (!(($3 SUBSEP $4) in home)) { home[$3 SUBSEP $4] = 1; homes[$3] += 1 }
		if (!(($3 SUBSEP $1) in seenfile)) {
			seenfile[$3 SUBSEP $1] = 1
			fl_n[$3] += 1
			fl[$3 SUBSEP fl_n[$3]] = $1
		}
	}
	END {
		for (i = 1; i <= n; i++) {
			if (homes[d_name[i]] < 2) continue
			others = ""
			for (j = 1; j <= fl_n[d_name[i]]; j++) {
				if (fl[d_name[i] SUBSEP j] == d_file[i]) continue
				others = others (others == "" ? "" : ", ") fl[d_name[i] SUBSEP j]
			}
			printf "%s\t%d\tdup\t%s\talso defined in %s\n", d_file[i], d_line[i], d_name[i], others
		}
	}
	' "$1"
}

# ── the census ────────────────────────────────────────────────────────────────────────────────
# census <findings> <baseline> <admission> <fail-out> <known-out> — compare the findings with the
# census. The census is the FROZEN baseline plus the admissions, and both are one row per
# (file, rule, symbol) with a COUNT: the baseline may only shrink, and an admission carries the WHY
# it cannot be retired yet and the ISSUE that retires it. A finding within its count is KNOWN and is
# written to <known-out>; anything else, in either direction, is a FAIL line. A malformed row, a key
# present in both files, and an admission no finding needs are FAIL lines too.
census() {
	awk -F'\t' \
		-v fail="$4" -v known="$5" -v adm="${3:-}" \
		-v catalogue="$(catalogue)" '
	BEGIN {
		OFS = "\t"
		# the catalogue is the ONE place the sentence of a rule lives; here it is read back into
		# the map a failure message needs, so a rule added to RULES/rule_text needs no case here.
		n = split(catalogue, line, "\n")
		for (i = 1; i <= n; i++) {
			k = index(line[i], "=")
			if (k > 0) T[substr(line[i], 1, k - 1)] = substr(line[i], k + 1)
		}
		# the admission ledger: the ONLY way new known debt enters. Read here so the baseline pass
		# below can refuse a key that lives in both files — one row, one home.
		anc = 0
		if (adm != "") {
			while ((rc = (getline aline < adm)) > 0) {
				anc++
				if (aline ~ /^#/ || aline == "") continue
				split(aline, a, "\t")
				if (a[1] == "file" && a[2] == "rule" && a[3] == "symbol" && a[4] == "count") { ahdr = 1; continue }
				if (length(a) != 6 || a[4] !~ /^[0-9]+$/ || a[5] == "" || a[6] == "") {
					printf "FAIL design/dpat-admission.tsv:%d: a row is file, rule, symbol, count, why, issue; this row is not\n", anc > fail
					continue
				}
				if (a[6] !~ /#[0-9]+$/) {
					printf "FAIL design/dpat-admission.tsv:%d: the issue column names no owner/repo#<n>\n", anc > fail
					continue
				}
				ak = a[1] SUBSEP a[2] SUBSEP a[3]
				if (ak in awant) {
					printf "FAIL design/dpat-admission.tsv:%d: a second admission for %s %s in %s\n", anc, a[2], a[3], a[1] > fail
					continue
				}
				awant[ak] = a[4] + 0
				admitfile[ak] = a[1]; admitrule[ak] = a[2]; admitsym[ak] = a[3]; admitissue[ak] = a[6]
			}
			close(adm)
			if (anc > 0 && !ahdr) printf "FAIL design/dpat-admission.tsv: the documented header row (file, rule, symbol, count, why, issue) is missing\n" > fail
		}
	}
	function text(r) { return (r in T) ? T[r] : ("an unknown rule " r) }
	FNR == NR {
		if ($0 ~ /^#/ || $0 == "") next
		if ($1 == "file" && $2 == "rule" && $3 == "symbol" && $4 == "count") { hdr = 1; next }
		if (NF != 4 || $4 !~ /^[0-9]+$/) {
			printf "FAIL design/dpat-baseline.tsv:%d: a census row is file, rule, symbol, count; this row is not\n", FNR > fail
			next
		}
		k = $1 SUBSEP $2 SUBSEP $3
		if (k in want) {
			printf "FAIL design/dpat-baseline.tsv:%d: a second row for %s %s in %s\n", FNR, $2, $3, $1 > fail
			next
		}
		if (k in awant) {
			printf "FAIL design/dpat-baseline.tsv:%d: %s %s in %s is also admitted — one row, one home\n", FNR, $2, $3, $1 > fail
			next
		}
		want[k] = $4 + 0; wfile[k] = $1; wrule[k] = $2; wsym[k] = $3
		order[++n] = k
		next
	}
	{
		k = $1 SUBSEP $3 SUBSEP $4
		seen[k] += 1
		# within its count: KNOWN, and reported as such; beyond it: a new violation, with its line.
		# A fifth field says WHY (the other homes of a duplicated name); only `dup` writes one.
		if (seen[k] <= want[k] + 0) printf "%s\t%s\t%s\t%s\n", $1, $2, $3, $4 > known
		else if (seen[k] <= awant[k] + 0) printf "%s\t%s\t%s\t%s\n", $1, $2, $3, $4 > known
		else printf "FAIL %s:%s: %s: %s%s\n", $1, $2, $3, text($3), ($5 == "" ? "" : " — " $5) > fail
	}
	END {
		if (!hdr) printf "FAIL design/dpat-baseline.tsv: the documented header row (file, rule, symbol, count) is missing\n" > fail
		# the other direction: a row the tree no longer needs. An occurrence BEYOND its row was
		# already reported above, with its line, so this loop only reports the shortfall.
		for (i = 1; i <= n; i++) {
			k = order[i]
			if (seen[k] + 0 >= want[k]) continue
			printf "FAIL design/dpat-baseline.tsv: still records %d x %s \"%s\" in %s and the tree has %d — lower it, the census must reach zero\n", \
				want[k], wrule[k], wsym[k], wfile[k], seen[k] > fail
		}
		for (ak in awant) {
			if (seen[ak] + 0 >= awant[ak]) continue
			printf "FAIL design/dpat-admission.tsv: admits %d x %s \"%s\" in %s (%s) and the tree has %d — lower it or delete the admission\n", \
				awant[ak], admitrule[ak], admitsym[ak], admitfile[ak], admitissue[ak], seen[ak] + 0 > fail
		}
	}
	' "$2" "$1"
}

# frozen <base census> <census> <fail-out> — the FROZEN rule, enforced: the baseline may only
# shrink. Every row of <census> must exist in <base census> (the same file at the merge base), with a
# count no higher than it had there. A new row, or a raised count, is how a new violation would be
# blessed by editing the census instead of entering through the admission ledger with its why and
# its issue (opencharly/opencharly#1411). census() cannot see this: it judges the tree against the
# file as it stands, so an appended row reads exactly like an old one.
#
# The base is told apart by its NAME (FILENAME == ARGV[1]), never by FNR == NR: an empty base never
# advances NR, so FNR == NR would read every current row as base and judge nothing. The findings are
# APPENDED (>>): run_check has already written <fail-out>, and awk's `>` truncates it on first write.
frozen() {
	awk -F'\t' -v fail="$3" '
	function row() { return !($0 ~ /^#/ || $0 == "" || ($1 == "file" && $2 == "rule")) && NF == 4 }
	FILENAME == ARGV[1] { if (row()) base[$1 SUBSEP $2 SUBSEP $3] = $4 + 0; next }
	row() {
		k = $1 SUBSEP $2 SUBSEP $3
		if (!(k in base))
			printf "FAIL design/dpat-baseline.tsv:%d: %s \"%s\" in %s is not in the baseline at the merge base — the census is FROZEN; new known debt enters through design/dpat-admission.tsv with its why and its issue\n", FNR, $2, $3, $1 >> fail
		else if ($4 + 0 > base[k])
			printf "FAIL design/dpat-baseline.tsv:%d: raises %s \"%s\" in %s from %d to %d — the census is FROZEN; new known debt enters through design/dpat-admission.tsv with its why and its issue\n", FNR, $2, $3, $1, base[k], $4 >> fail
	}
	' "$1" "$2"
}

# gitlink_renames <base sha> — the submodules this change MOVED: a gitlink path the merge base has
# and the index does not, paired with a gitlink path the index has and the merge base does not,
# when the old commit is the new one or an ancestor of it in the new path's module store (a move
# may also advance the pin). One "old<TAB>new" line each. A moved module is the same module, so its
# census rows are the same debt under the new path, never new debt.
gitlink_renames() {
	local -A base=() cur=()
	local mode type sha path stage gitdir old new
	while read -r mode type sha path; do [[ $type == commit ]] && base[$path]=$sha; done < <(git -C "$ROOT" ls-tree -r "$1")
	while read -r mode sha stage path; do [[ $mode == 160000 ]] && cur[$path]=$sha; done < <(git -C "$ROOT" ls-files -s)
	for new in "${!cur[@]}"; do
		[[ -v base[$new] ]] && continue
		gitdir=$(design_module_store "$ROOT" "$new") || gitdir="$ROOT/.git/modules/$new"
		for old in "${!base[@]}"; do
			[[ -v cur[$old] ]] && continue
			if [[ ${base[$old]} == "${cur[$new]}" ]] || git --git-dir "$gitdir" merge-base --is-ancestor "${base[$old]}" "${cur[$new]}"; then
				printf '%s\t%s\n' "$old" "$new"
			fi
		done
	done
}

# renamed_census <renames> <census> — <census> with each moved module's path prefix rewritten to its
# new path, so the FROZEN comparison follows a moved module instead of reading it as new debt.
renamed_census() {
	awk -F'\t' 'BEGIN { OFS = "\t" }
	FILENAME == ARGV[1] { ren[$1] = $2; next }
	{ for (o in ren) if (index($1, o "/") == 1) { $1 = ren[o] substr($1, length(o) + 1); break } ; print }
	' "$1" "$2"
}

# emit_census <findings> — the census rows the current tree produces, in first-seen order.
emit_census() {
	awk -F'\t' '
	BEGIN { OFS = "\t" }
	{ k = $1 SUBSEP $3 SUBSEP $4; if (!(k in seen)) { seen[k] = 0; file[k] = $1; rule[k] = $3; sym[k] = $4; order[++n] = k } seen[k] += 1 }
	END { for (i = 1; i <= n; i++) { k = order[i]; print file[k], rule[k], sym[k], seen[k] } }
	' "$1"
}

# ── the baseline's header block ───────────────────────────────────────────────────────────────
# ONE owner of the census file's shape: the check validates it, --emit-census prints it, and the
# tracked-by line is carried over from the committed file so a regenerate preserves the record.
tracked_by() {
	[[ -f "$BASELINE" ]] || return 0
	grep -m1 -E '^# tracked-by: ' "$BASELINE" | sed 's/^# tracked-by: *//'
}

baseline_header() {
	cat <<'EOF'
# design/dpat-baseline.tsv — the schema-pattern violations the gate tolerates.
#
# `scripts/design-dpat.sh` checks DESIGN.cue and every pinned plugin CUE module against the §10.1 patterns and
# fails on each violation. It judges the half of each requirement that the pinned CUE text decides:
# D-PAT-1's never-table (`close(`, `f?: _|_`, an open struct that is not #Opaque, a #Opaque use with
# no `// S10` that is no placeholder of spec, a `|` disjunction outside `or(...)` other than a default
# with its one alternative or a named scalar with one reserved word) and D-PAT-2's one-name-one-home (a top-level definition declared in a
# second pinned module). The tree carries violations of both — rewriting them is
# opencharly/opencharly#945 — and a gate that is red on landing enforces nothing, so they are
# recorded here as a census: the gate is green on this tree, and red on every new violation.
# design/checks.md A.11 states
# which half of D-PAT-2, and that D-PAT-3, is NOT decidable from this text and why.
#
# A row is file, rule, symbol, count — the number of times that construct occurs in that file. A
# construct's symbol is its line's code with comments and strings removed and whitespace collapsed,
# so a row is recognised by WHAT the line says, never by where it sits: an edit that shifts a known
# violation must not turn the gate red, and a new violation landing on a tolerated line must not be
# blessed. The check fails in both directions:
#   * a construct occurring MORE often than its count is a new violation;
#   * a construct occurring LESS often means the census overstates the debt, so the row is lowered
#     in the change that fixes it. That is what makes "the census must reach zero" true: delete the
#     last row and the gate is a plain check with nothing to tolerate.
#
# `bash scripts/design-dpat.sh --emit-census` prints this file from the current pins; a regenerate
# is a reviewed diff, because every row it drops is a violation somebody fixed.
#
# THIS FILE IS FROZEN: it may only shrink. New known debt — a shape an upstream pin brings in that
# cannot be retired yet — enters through `design/dpat-admission.tsv`, one row per (file, rule,
# symbol) with the same COUNT and two columns this file does not have: WHY it cannot be retired,
# and the ISSUE that retires it. The check merges the two files into one census, refuses a key that
# lives in both, and refuses an admission the tree no longer needs. `--emit-census` prints only
# what THIS file records, so a new finding it reports is either fixed or admitted on the record.
EOF
	printf '# tracked-by: %s\n' "${1:-opencharly/opencharly#0 — filed before this gate landed}"
	printf 'file\trule\tsymbol\tcount\n'
}

# ── the check ────────────────────────────────────────────────────────────────────────────────
# reconcile_markers <stream> — the file count the readers reported (IN_SCOPE) must be the number of
# markers the scanner can SEE: a marker that does not start a line is invisible to it, and that
# file is judged under the name of the one before it. Prints the refusal and returns 1 on a
# mismatch, so "the gate judges every in-scope file" is a check rather than an assumption; the
# callers keep their own action (a FAIL line, or a refused census).
reconcile_markers() {
	local seen
	seen=$(grep -c '^@@FILE' "$1")
	if ((seen == IN_SCOPE)); then
		return 0
	fi
	printf 'the readers reported %s in-scope file(s) but only %s marker(s) start a line — a file whose marker is not at a line start is judged under the name of another file' \
		"$IN_SCOPE" "$seen"
	return 1
}

run_check() { # <stream file> <baseline> <admission> <fail-out> <known-out>
	: >"$4"
	: >"$5"
	if [[ ! -f "$2" ]]; then
		printf 'FAIL %s: the census is missing — the gate tolerates known violations only through it\n' "${2#"$ROOT"/}" >>"$4"
		return 0
	fi
	scan "$1.defs" <"$1" >"$1.findings"
	finish_dup "$1.defs" >>"$1.findings"
	census "$1.findings" "$2" "${3:-}" "$4" "$5"
	if ! why=$(reconcile_markers "$1"); then
		printf 'FAIL %s: %s\n' "${1##*/}" "$why" >>"$4"
	fi
	local issue
	issue=$(grep -m1 -E '^# tracked-by: ' "$2" | sed 's/^# tracked-by: *//')
	[[ -n "$issue" ]] || printf 'FAIL %s: no "# tracked-by: <owner>/<repo>#<n>" line — the census must name the issue that retires it\n' "${2#"$ROOT"/}" >>"$4"
}

summary() { # <known file> <issue>
	local total counts r n
	total=$(wc -l <"$1" | tr -d ' ')
	counts=""
	for r in $RULES; do
		n=$(awk -F'\t' -v r="$r" '$3 == r { n += 1 } END { print n + 0 }' "$1")
		counts="$counts${counts:+, }$r $n"
	done
	printf 'design-dpat: %s pinned modules, %s CUE files in scope, %s under a vendor/ tree (foreign mirrors, out of scope)\n' \
		"$MODULES" "$IN_SCOPE" "$SKIPPED"
	printf 'design-dpat: %s known violations (%s) — tracked by %s\n' \
		"$total" "$counts" "$2"
	if [[ -f "$ADMISSION" ]]; then
		local admitted issues
		admitted=$(awk -F'\t' '!/^#/ && $1 != "file" && NF >= 6 { n++ } END { print n + 0 }' "$ADMISSION")
		if [[ "$admitted" -gt 0 ]]; then
			issues=$(awk -F'\t' '!/^#/ && $1 != "file" && NF >= 6 { print $6 }' "$ADMISSION" | sort -u | paste -sd, -)
			printf 'design-dpat: %s known violation(s) admitted through design/dpat-admission.tsv — %s\n' "$admitted" "$issues"
		fi
	fi
}

# ── the self-test ────────────────────────────────────────────────────────────────────────────
# Prove the check can FAIL: a rule that cannot fail is not a control. Every case plants a
# violation (or bends the census) in an isolated fixture, runs the SAME scanner and the SAME census
# comparison, and asserts the run reports the finding. The clean fixture must pass first, or the
# harness — not the data — is broken.
self_test() {
	local cases=0
	work=$(mktemp -d)
	trap 'rm -rf "$work"' EXIT
	mkdir -p "$work/tree/fixture/schema" "$work/tree/other/schema" "$work/tree/vendor" "$work/b"
	IN_SCOPE=0
	SKIPPED=0
	MODULES=0

	# The fixture: every rule's tolerated form (a comment that mentions close(), strings that
	# contain `close(` and `|`, a spread, an open list, the #Opaque definition and a marked use, the
	# two-value literal defaults, and a derived union), in TWO modules so one-name-one-home has
	# something to judge. A fixture path's first component is its module, exactly as a pin's display
	# path (`<module>/<path inside the module>`) is.
	cat >"$work/tree/fixture/schema/ok.cue" <<'EOF'
package schema

// close() is what §10.1 rules out, and this comment proves a mention is not a call.
// a | b in a comment is not a union either.
#Endpoint: {
	port!:    #Port
	path?:    string
	probe?:   "a close( in a string is not a call"
	sep?:     "a|b in a string is not a union"
	fields?:  [#Field, ...#Field]
	spread?:  {#StepFields..., timeout?: string}
	config?:  #Opaque // S10
	readiness?: {
		ready: bool
	}
}
#Opaque: {...}
#StepFields: {
	id?: string
}
#Field: string
#Port: int
#Default: *false | bool
#Rows: *120 | (int & >0 & <=1000)
#Scoped: #Endpoint | *"any"
#Derived: or([for _, a in #Table {a}])
#DerivedWord: or(#WordList)
#Guarded: {
	x?: string
	y?: string
	if x != _|_ && (y != _|_ || x != _|_) {
		z: string
	}
}
EOF
	printf 'package schema\n\n#Other: {a: int}\n' >"$work/tree/other/schema/other.cue"
	# A blob with no trailing newline, and a module AFTER it: the marker that opens the next file
	# must still start a line, or that file would be judged under this one's name.
	printf '#Tail: {a: int}' >"$work/tree/fixture/schema/tail.cue"
	# A vendored foreign mirror: out of scope by the reader's documented boundary.
	printf '#Foreign: close({\n\tx?: int\n})\n' >"$work/tree/vendor/mirror.cue"

	baseline_header "opencharly/opencharly#0 — self-test fixture" >"$work/b/census.tsv"

	cases_up() {
		cases=$((cases + 1))
		IN_SCOPE=0
		SKIPPED=0
		stream_dir "$work/tree" >"$work/stream"
		run_check "$work/stream" "$work/b/census.tsv" "$work/b/admission.tsv" "$work/b/fail.$cases" "$work/b/known.$cases"
	}

	fail_like() { # fail_like <name> <pattern>
		if [[ ! -s "$work/b/fail.$cases" ]]; then
			printf 'FAIL self-test: %s did NOT fail the check\n' "$1"
			exit 1
		fi
		if ! grep -qE "$2" "$work/b/fail.$cases"; then
			printf 'FAIL self-test: %s failed for the wrong reason (no %s)\n' "$1" "$2"
			sed 's/^/  /' "$work/b/fail.$cases"
			exit 1
		fi
		printf '  self-test %-52s fails as designed\n' "$1"
	}
	pass_like() { # pass_like <name>
		if [[ -s "$work/b/fail.$cases" ]]; then
			printf 'FAIL self-test: %s was reported as a finding\n' "$1"
			sed 's/^/  /' "$work/b/fail.$cases"
			exit 1
		fi
		printf '  self-test %-52s passes as designed\n' "$1"
	}

	# the harness itself: the clean fixture must pass, or every case below proves nothing
	cases_up
	if [[ -s "$work/b/fail.$cases" ]]; then
		printf 'FAIL self-test: the clean fixture does not pass — the harness is broken, not the data\n'
		sed 's/^/  /' "$work/b/fail.$cases"
		exit 1
	fi
	printf '  self-test %-52s passes as designed\n' "the clean fixture"

	# ── every rule
	cat >>"$work/tree/fixture/schema/ok.cue" <<'EOF'

#Bad: close({
	x?: int
})
EOF
	cases_up
	fail_like "a close( call" 'ok.cue:[0-9]+: close:'
	head -n -3 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	cat >>"$work/tree/fixture/schema/ok.cue" <<'EOF'
#Absent: {a?: _|_, b: string}
EOF
	cases_up
	fail_like "a field written f?: _|_" 'ok.cue:[0-9]+: absence:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#Wrapped: {\n\ta?:\n\t\t_|_\n\tb: string\n}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "f?: on one line, _|_ on the next" 'ok.cue:[0-9]+: absence:'
	head -n -5 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#Open: {a: int, ...}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "an open struct that is not #Opaque" 'ok.cue:[0-9]+: open:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#Uses: {payload?: #Opaque}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a #Opaque use with no // S10 marker" 'ok.cue:[0-9]+: opaque:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# the marking is the difference: the same use WITH // S10 must pass
	printf '#Uses: {payload?: #Opaque // S10}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a #Opaque use marked // S10"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# a placeholder is a whole definition of spec's one placeholder file: not a field there, and not
	# the same definition in another file
	mkdir -p "$work/tree/spec/schema"
	printf '#Need: #Opaque\n#Step:  #Opaque @go(-)\n' >"$work/tree/spec/schema/placeholder.cue"
	cases_up
	pass_like "a placeholder of spec whose value is #Opaque"
	printf '#Need: {payload?: #Opaque}\n' >"$work/tree/spec/schema/placeholder.cue"
	cases_up
	fail_like "a #Opaque field in the placeholder file" 'placeholder.cue:1: opaque:'
	rm "$work/tree/spec/schema/placeholder.cue"
	printf '#Need: #Opaque\n' >"$work/tree/spec/schema/need.cue"
	cases_up
	fail_like "a definition that is #Opaque in another file" 'need.cue:1: opaque:'
	rm -r "$work/tree/spec"

	# ── DESIGN.cue is judged like a module, and restating its names is no duplicate (D-PAT-2)
	git init -q "$work/design"
	printf '#Endpoint: {a: int}\n' >"$work/design/DESIGN.cue"
	git -C "$work/design" add DESIGN.cue
	printf '#Three: "a" | "b" | "c"\n' >>"$work/design/DESIGN.cue" # not staged, and judged all the same
	(IN_SCOPE=0; stream_design "$work/design") >"$work/design.stream"
	cases_up
	if ! grep -q '^@@FILE.DESIGN.cue$' "$work/design.stream"; then
		printf 'FAIL self-test: DESIGN.cue was not read\n'
		exit 1
	fi
	printf '@@FILE\tfixture/schema/ep.cue\n#Endpoint: {a: int}\n' >>"$work/design.stream"
	scan "$work/design.defs" <"$work/design.stream" >"$work/design.findings"
	finish_dup "$work/design.defs" >>"$work/design.findings"
	cases_up
	if [[ "$(cut -f1,3 "$work/design.findings" | tr '\t' ' ')" != "DESIGN.cue union" ]]; then
		printf 'FAIL self-test: DESIGN.cue was not judged as written: %s\n' "$(cat "$work/design.findings")"
		exit 1
	fi

	# ── D-PAT-1: a union written out alternative by alternative
	printf '#Three: "a" | "b" | "c"\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a word union of three alternatives" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#Choice: (#Endpoint | #Field)\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a shape union of two definitions" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#TwoWords: "root" | "any"\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "two words with no literal default" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# a `*` on a DEFINITION is a choice of shape, not the S3 default, so it stays a union
	printf '#Dflt: (*#Candy | #Image)\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a default on a definition, not a literal" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# the must-PASS forms: S3 permits exactly a two-value LITERAL default, and a derivation is not
	# an inline union. Each is planted alone and must be silent, or the reader is over-eager.
	printf '#D1: *true | bool\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a literal default with a type (*true | bool)"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#Mounted: {mount: *{default: {}} | {[#Name]: #Field}}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a map's empty default entry beside the map (*{default: {}} | {[#Name]: T})"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#Mounted: {mount: *{default: {}} | #Field}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a struct default beside a definition" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# `||` is the logical OR, not a disjunction. The shape below is spec 545c73a8's own guard
	# (schema/candy.cue:56) — TWO `||` and ZERO unions — and the old reader counted the first
	# `|` of each pair as a union, a phantom finding that blocked a pin wave. It must be silent.
	printf '#BothAuthored: if provide != _|_ && (env_provide != _|_ || mcp_provide != _|_ || agent_provide != _|_) {\n\tbad: string\n}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a guard using || and _|_ (spec 545c73a8's shape)"
	head -n -3 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# …and the fix must not swallow a REAL union that shares the line with a `||`: the plant puts
	# `a | b` beside the operator, and the union must still be reported.
	printf '#Mixed: {a: "x" | "y", if a != _|_ || b != _|_ {c: int}}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a real union beside a || on one line" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#D2: *2 | (int & >0 & <=1000)\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a literal default with a constraint"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#D3: #Port | *"any"\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a literal default on the RIGHT of the union"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# S2's named scalar with ONE reserved word (opencharly/opencharly#1409): either order passes; a
	# second word, an inline constraint and a conjunction on the named side each stay a union.
	printf '#R1: {port?: #Port | "auto" @go(Port,type=*PublicationPort)}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a named scalar with one reserved word (#Port | \"auto\")"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"
	printf '#R2: {port?: "auto" | #Port}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "the reserved word on the LEFT (\"auto\" | #Port)"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"
	# S2 with the bare CUE null (D-DEF-5): null is the one reserved word; null PLUS a second
	# word still stays a union.
	printf '#R2N: {name?: #Name | null}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a bare null as the one reserved word (#Name | null)"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"
	printf '#R2X: {name?: #Name | null | "x"}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a named scalar with null AND a word" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"
	printf '#R3: {port?: #Port | "auto" | "off"}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a named scalar with TWO words (an S3 set)" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"
	printf '#R4: {port?: int | "auto"}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "an inline constraint with a word (no named scalar)" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"
	printf '#R5: {port?: #A & #B | "auto"}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a conjunction on the named side" 'ok.cue:[0-9]+: union:'
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#D4: or([for k, _ in #Table {k}])\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a union derived from one table (or([for ...]))"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	printf '#D5: {text: """\na | b\n"""}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a | inside a triple-quoted string"
	head -n -3 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# `_|_` is the absence idiom (a D-PAT-1 finding), and it must not ALSO be read as a union:
	# one construct, one rule, or a fix would leave a phantom row behind.
	printf '#Abs2: {a?: _|_, b: string}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "f?: _|_ is judged as absence" 'ok.cue:[0-9]+: absence:'
	if grep -q ' union: ' "$work/b/fail.$cases"; then
		printf 'FAIL self-test: f?: _|_ was ALSO read as a union\n'
		sed 's/^/  /' "$work/b/fail.$cases"
		exit 1
	fi
	printf '  self-test %-52s passes as designed\n' "_|_ is not read as a union"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# ── the stream's grammar: a blob with no trailing newline must not swallow the next marker.
	# `fixture/schema/tail.cue` has no final newline and `other/schema/other.cue` sorts after it, so
	# a violation planted in the second must be reported under the SECOND file's name.
	printf '\n#Leak: close({\n\ta?: int\n})\n' >>"$work/tree/other/schema/other.cue"
	cases_up
	fail_like "a file after one with no trailing newline" 'other/schema/other.cue:[0-9]+: close:'
	head -n -4 "$work/tree/other/schema/other.cue" >"$work/trim" && mv "$work/trim" "$work/tree/other/schema/other.cue"

	# the guard behind that grammar: a stream whose marker is NOT at a line start is refused,
	# rather than judging that file under the name of the one before it. The readers' file count and
	# the count the scanner can see must agree, so "the gate judges every in-scope file" is a check.
	printf '@@FILE\tfixture/schema/a.cue\n#A: {a: int}@@FILE\tfixture/schema/b.cue\n#B: close({\n})\n' >"$work/b/glued"
	cases=$((cases + 1))
	IN_SCOPE=2
	run_check "$work/b/glued" "$work/b/census.tsv" "$work/b/admission.tsv" "$work/b/fail.$cases" "$work/b/known.$cases"
	fail_like "a marker that does not start a line" 'marker\(s\) start a line'

	# ── D-PAT-2: one name, one home
	printf '#Shared: {a: int}\n' >>"$work/tree/fixture/schema/ok.cue"
	printf '\n#Shared: {b: int}\n' >>"$work/tree/other/schema/other.cue"
	cases_up
	fail_like "a definition name with a second home" 'other/schema/other.cue:[0-9]+: dup:'
	if ! grep -q 'also defined in fixture/schema/ok.cue' "$work/b/fail.$cases"; then
		printf 'FAIL self-test: the dup finding did not name the other home\n'
		sed 's/^/  /' "$work/b/fail.$cases"
		exit 1
	fi
	printf '  self-test %-52s names the other home\n' "the dup finding"
	head -n -1 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"
	head -n -2 "$work/tree/other/schema/other.cue" >"$work/trim" && mv "$work/trim" "$work/tree/other/schema/other.cue"

	# one MODULE declaring a name twice is one home (CUE unifies the declarations: a pattern
	# constraint and the rows of the same map are written that way, as spec does for its distros)
	printf '#Twice: [string]: string\n#Twice: {a: string}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "one name declared twice inside one module"
	head -n -2 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# a NESTED definition is its parent shape's business, so it is not a home of its own
	printf '\n#Holder: {\n\t#Endpoint: {b: int}\n}\n' >>"$work/tree/other/schema/other.cue"
	cases_up
	pass_like "a nested definition with a name another module owns"
	head -n -4 "$work/tree/other/schema/other.cue" >"$work/trim" && mv "$work/trim" "$work/tree/other/schema/other.cue"

	# a vendored mirror is out of scope, and the boundary is counted rather than silent
	cases_up
	if [[ "$SKIPPED" != 1 ]]; then
		printf 'FAIL self-test: the vendor/ boundary was not reported (SKIPPED=%s)\n' "$SKIPPED"
		exit 1
	fi
	printf '  self-test %-52s passes as designed\n' "a close( inside a vendor/ mirror"

	# ── the census, in both directions
	cat >>"$work/tree/fixture/schema/ok.cue" <<'EOF'

#Known: close({
	x?: int
})
EOF
	baseline_header "opencharly/opencharly#0 — self-test fixture" >"$work/b/census.tsv"
	printf 'fixture/schema/ok.cue\tclose\t#Known: close({\t1\n' >>"$work/b/census.tsv"
	cases_up
	pass_like "a violation the census records"
	if ! grep -q '^fixture/schema/ok.cue	.*	close	' "$work/b/known.$cases"; then
		printf 'FAIL self-test: a tolerated violation was not reported as known\n'
		exit 1
	fi
	printf '  self-test %-52s reported as known\n' "the tolerated violation"

	# a tolerated line and a new one: the second occurrence is a new violation
	printf '#Also: close({\n\ty?: int\n})\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	fail_like "a second violation of a tolerated construct" 'ok.cue:[0-9]+: close:'
	head -n -3 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# the census overstates the debt: a tolerated construct that is gone
	printf 'schema/gone.cue\tclose\t#Gone: close({\t1\n' >>"$work/b/census.tsv"
	cases_up
	fail_like "a census row the tree no longer needs" 'census must reach zero'
	sed -i '$d' "$work/b/census.tsv"

	# the line a violation sits on is not the key: shifting it must not turn the gate red
	printf '\n\n' >>"$work/tree/fixture/schema/ok.cue"
	printf '#Shifted: {a: int}\n' >>"$work/tree/fixture/schema/ok.cue"
	cases_up
	pass_like "a known violation whose line moved"
	head -n -3 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# a malformed census row is a finding, not a silent zero
	printf 'schema/ok.cue\tclose\n' >>"$work/b/census.tsv"
	cases_up
	fail_like "a census row with no count" 'a census row is file, rule, symbol, count'
	sed -i '$d' "$work/b/census.tsv"

	# a census with no tracked-by line names no owner for the debt
	{ printf 'file\trule\tsymbol\tcount\n'; printf 'fixture/schema/ok.cue\tclose\t#Known: close({\t1\n'; } >"$work/b/untracked.tsv"
	cases_up
	run_check "$work/stream" "$work/b/untracked.tsv" "$work/b/admission.tsv" "$work/b/fail.$cases" "$work/b/known.$cases"
	fail_like "a census that names no tracked issue" 'tracked-by'

	# a missing baseline is a finding: a check cannot silently run with no census
	cases_up
	run_check "$work/stream" "$work/b/absent.tsv" "$work/b/admission.tsv" "$work/b/fail.$cases" "$work/b/known.$cases"
	fail_like "no census file at all" 'the census is missing'

	# ── the admission ledger: the ONLY way new known debt enters, and it carries why + issue
	cat >>"$work/tree/fixture/schema/ok.cue" <<'EOF'

#Admitted: close({
	z?: int
})
EOF
	printf '# design/dpat-admission.tsv — self-test fixture\n#\n# fixture rows\nfile\trule\tsymbol\tcount\twhy\tissue\n' >"$work/b/admission.tsv"
	printf 'fixture/schema/ok.cue\tclose\t#Admitted: close({\t1\tthe shape lands at the pin and cannot be retired yet\tself-test/fixture#1\n' >>"$work/b/admission.tsv"
	cases_up
	pass_like "a violation the admission records"
	if ! grep -q '^fixture/schema/ok.cue	.*	close	' "$work/b/known.$cases"; then
		printf 'FAIL self-test: an admitted violation was not reported as known\n'
		exit 1
	fi

	# an admission with no issue names nobody who retires it
	printf 'fixture/schema/ok.cue\tclose\t#Admitted: close({\t1\tthe shape lands at the pin\t\n' >"$work/b/admission-bad.tsv"
	printf 'file\trule\tsymbol\tcount\twhy\tissue\n' >>"$work/b/admission-bad.tsv"
	cases_up
	run_check "$work/stream" "$work/b/census.tsv" "$work/b/admission-bad.tsv" "$work/b/fail.$cases" "$work/b/known.$cases"
	fail_like "an admission row with no issue" 'a row is file, rule, symbol, count, why, issue'

	# an admission whose debt the tree no longer carries must be deleted, not left standing
	printf 'fixture/schema/ok.cue\tclose\t#Gone: close({\t1\tdebt that was fixed\tself-test/fixture#2\n' >>"$work/b/admission.tsv"
	cases_up
	fail_like "an admission the tree no longer needs" 'delete the admission'
	sed -i '$d' "$work/b/admission.tsv"

	# a key in BOTH files has two homes: refuse it rather than count it twice
	printf 'fixture/schema/ok.cue\tclose\t#Admitted: close({\t1\n' >>"$work/b/census.tsv"
	cases_up
	fail_like "a key present in both the census and the admissions" 'one row, one home'
	sed -i '$d' "$work/b/census.tsv"

	# a census may not hold un-admitted new debt: the same key with the admission withdrawn fails
	mv "$work/b/admission.tsv" "$work/b/admission.off"
	cases_up
	fail_like "an admitted-looking finding with no admission row" 'ok.cue:[0-9]+: close:'
	mv "$work/b/admission.off" "$work/b/admission.tsv"

	# an admission file with rows but no header row cannot be read
	{ printf 'fixture/schema/ok.cue\tclose\t#Admitted: close({\t1\tthe shape lands at the pin and cannot be retired yet\tself-test/fixture#1\n'; } >"$work/b/admission-nohdr.tsv"
	cases_up
	run_check "$work/stream" "$work/b/census.tsv" "$work/b/admission-nohdr.tsv" "$work/b/fail.$cases" "$work/b/known.$cases"
	fail_like "an admission file with no header row" 'the documented header row'
	rm -f "$work/b/admission.tsv"
	head -n -3 "$work/tree/fixture/schema/ok.cue" >"$work/trim" && mv "$work/trim" "$work/tree/fixture/schema/ok.cue"

	# ── the FROZEN census: compared with itself at the merge base, it may only shrink (#1411)
	{ printf 'file\trule\tsymbol\tcount\n'; printf 'a.cue\tclose\t#A: close({\t2\n'; printf 'b.cue\tunion\tx?: 1 | 2\t1\n'; } >"$work/b/frozen-base.tsv"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-base.tsv" "$work/b/frozen-base.tsv" "$work/b/fail.$cases"
	pass_like "a census unchanged from its merge base"
	{ printf 'file\trule\tsymbol\tcount\n'; printf 'a.cue\tclose\t#A: close({\t1\n'; } >"$work/b/frozen-cur.tsv"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-base.tsv" "$work/b/frozen-cur.tsv" "$work/b/fail.$cases"
	pass_like "a census that shrank (a lower count, a row gone)"
	{ cat "$work/b/frozen-base.tsv"; printf 'c.cue\tclose\t#C: close({\t1\n'; } >"$work/b/frozen-cur.tsv"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-base.tsv" "$work/b/frozen-cur.tsv" "$work/b/fail.$cases"
	fail_like "a row appended to the frozen census" 'is not in the baseline at the merge base'
	{ printf 'file\trule\tsymbol\tcount\n'; printf 'a.cue\tclose\t#A: close({\t3\n'; } >"$work/b/frozen-cur.tsv"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-base.tsv" "$work/b/frozen-cur.tsv" "$work/b/fail.$cases"
	fail_like "a count raised in the frozen census" 'raises close .* from 2 to 3'

	# A module this change MOVED (its gitlink at a new path) keeps its census rows: the base is read
	# through the rename, so the moved rows are the same debt — and a row the move adds still fails.
	{ printf 'file\trule\tsymbol\tcount\n'; printf 'old-mod/s.cue\tunion\tm: "a" | "b"\t1\n'; } >"$work/b/frozen-mvbase.tsv"
	printf 'old-mod\tnew-mod\n' >"$work/b/renames.tsv"
	renamed_census "$work/b/renames.tsv" "$work/b/frozen-mvbase.tsv" >"$work/b/frozen-mvbase.renamed.tsv"
	{ printf 'file\trule\tsymbol\tcount\n'; printf 'new-mod/s.cue\tunion\tm: "a" | "b"\t1\n'; } >"$work/b/frozen-cur.tsv"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-mvbase.renamed.tsv" "$work/b/frozen-cur.tsv" "$work/b/fail.$cases"
	pass_like "a moved module's rows under its new path"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-mvbase.tsv" "$work/b/frozen-cur.tsv" "$work/b/fail.$cases"
	fail_like "the same rows judged WITHOUT the rename" 'is not in the baseline at the merge base'
	{ cat "$work/b/frozen-cur.tsv"; printf 'new-mod/t.cue\tclose\t#T: close({\t1\n'; } >"$work/b/frozen-cur2.tsv"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-mvbase.renamed.tsv" "$work/b/frozen-cur2.tsv" "$work/b/fail.$cases"
	fail_like "a row a moved module adds" 'is not in the baseline at the merge base'

	: >"$work/b/frozen-empty.tsv"
	cases=$((cases + 1)); : >"$work/b/fail.$cases"
	frozen "$work/b/frozen-empty.tsv" "$work/b/frozen-base.tsv" "$work/b/fail.$cases"
	fail_like "an EMPTY base census (every row is new)" 'is not in the baseline at the merge base'
	if [[ $(grep -c 'is not in the baseline at the merge base' "$work/b/fail.$cases") -ne 2 ]]; then
		printf 'FAIL self-test: an empty base did not judge BOTH current rows\n'
		exit 1
	fi
	{ printf 'file\trule\tsymbol\tcount\n'; printf 'c.cue\tclose\t#C: close({\t1\n'; } >"$work/b/frozen-cur.tsv"
	cases=$((cases + 1))
	printf 'FAIL fixture/schema/ok.cue:1: close: an earlier finding run_check wrote\n' >"$work/b/fail.$cases"
	frozen "$work/b/frozen-base.tsv" "$work/b/frozen-cur.tsv" "$work/b/fail.$cases"
	if ! grep -q 'an earlier finding run_check wrote' "$work/b/fail.$cases" || ! grep -q 'is not in the baseline at the merge base' "$work/b/fail.$cases"; then
		printf 'FAIL self-test: a frozen finding did not ADD to the findings already written\n'
		sed 's/^/  /' "$work/b/fail.$cases"
		exit 1
	fi
	printf '  self-test %-52s keeps both\n' "a tree finding and a frozen finding together"

	printf 'design-dpat: self-test passed (%s cases; every rule, both census directions, the frozen baseline, the admission ledger, and the boundary each fail when they must)\n' "$cases"
}

# ── the modes ────────────────────────────────────────────────────────────────────────────────
if [[ "$MODE" == self-test ]]; then
	self_test
	exit 0
fi

# scope — a run that judged no CUE file proves nothing, in either direction: a census printed over
# nothing would be committed as an empty allowlist, and a check over nothing would report green.
scope() {
	if ((MODULES == 0)); then
		printf 'design-dpat: this tree records no pinned plugin module (no `spec` or `plugin-*` gitlink in its index), so there is nothing to judge — a run over nothing is blind, not green\n' >&2
		return 1
	fi
	if ((IN_SCOPE == 0)); then
		printf 'design-dpat: the %s pinned modules hold no CUE file in scope, so there is nothing to judge — a run over nothing is blind, not green\n' "$MODULES" >&2
		return 1
	fi
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ "$MODE" == emit ]]; then
	stream_pins "$ROOT" >"$work/stream" || { printf 'design-dpat: the pins could not be read (above)\n' >&2; exit 2; }
	stream_design "$ROOT" >>"$work/stream"
	scope || exit 2
	if ! why=$(reconcile_markers "$work/stream"); then
		printf 'design-dpat: %s — refusing to print a census over files it cannot attribute\n' "$why" >&2
		exit 2
	fi
	scan "$work/defs" <"$work/stream" >"$work/findings"
	finish_dup "$work/defs" >>"$work/findings"
	baseline_header "$(tracked_by)"
	emit_census "$work/findings"
	exit 0
fi

if [[ ! -f "$BASELINE" ]]; then
	printf 'FAIL design/dpat-baseline.tsv: the census is missing — the gate tolerates known violations only through it\n'
	printf 'design-dpat: FAILED (1 finding)\n'
	exit 1
fi
stream_pins "$ROOT" >"$work/stream" || {
	printf 'design-dpat: FAILED — the schema of every pinned module could not be read, so this run proves nothing\n'
	exit 1
}
stream_design "$ROOT" >>"$work/stream"
scope || { printf 'design-dpat: FAILED — this run judged no schema\n'; exit 1; }
run_check "$work/stream" "$BASELINE" "$ADMISSION" "$work/fail" "$work/known"
# The FROZEN rule (#1411): the census is judged against ITSELF at the merge base with
# DPAT_BASE (default origin/main) — the same base the pre-push gate reads a PR against. A base that
# cannot be resolved is a finding: a ratchet with nothing to compare against holds nothing.
dpat_base=${DPAT_BASE:-origin/main}
if base_sha=$(git -C "$ROOT" merge-base HEAD "$dpat_base" 2>/dev/null); then
	if git -C "$ROOT" show "$base_sha:design/dpat-baseline.tsv" >"$work/base-census.tsv" 2>/dev/null; then
		gitlink_renames "$base_sha" >"$work/renames.tsv"
		renamed_census "$work/renames.tsv" "$work/base-census.tsv" >"$work/base-census.renamed.tsv"
		frozen "$work/base-census.renamed.tsv" "$BASELINE" "$work/fail"
	else
		printf 'FAIL design/dpat-baseline.tsv: the census does not exist at the merge base %s, so it cannot be compared — a census is FROZEN from the commit that first carries it\n' "${base_sha:0:12}" >>"$work/fail"
	fi
else
	printf 'FAIL design/dpat-baseline.tsv: no merge base with %s, so the FROZEN census cannot be compared — fetch it, or set DPAT_BASE to the branch this tree merges into\n' "$dpat_base" >>"$work/fail"
fi
if [[ -s "$work/fail" ]]; then
	# A finding is acted on only if the reader knows WHICH COMMIT was judged. The schema is read
	# from the index gitlinks, never from a checkout, so each failing module pin is named beside
	# its finding — a teammate once chased a design-dpat failure already fixed at the spec tip
	# (a phantom), because nothing said what had been read.
	# Every line opens with `FAIL `; the module is the path's first segment. A finding in the
	# umbrella's own files (design/…) names no pin, so it gets no line here.
	while IFS= read -r mod; do
		sha=$(pins "$ROOT" | awk -F'\t' -v m="$mod" '$1 == m { print $2 }')
		[[ -n "$sha" ]] && printf 'design-dpat: the finding(s) in %s are at %s@%s\n' "$mod" "$mod" "$sha"
	done < <(sed -n 's|^FAIL \([^/: ]*\)/.*|\1|p' "$work/fail" | sort -u)
	sed 's/^/  /' "$work/fail"
	printf 'design-dpat: FAILED (%s finding(s))\n' "$(wc -l <"$work/fail" | tr -d ' ')"
	exit 1
fi
if ((VERBOSE)); then
	issue=$(tracked_by)
	while IFS=$'\t' read -r file line rule symbol; do
		printf 'known %s:%s: %s "%s" — tracked by %s\n' "$file" "$line" "$rule" "$symbol" "$issue"
	done <"$work/known"
fi
# The pins the run READ, named: the schema is judged at the index's gitlinks, so this line is
# what tells a reader whether a finding belongs to the shipped pin or was already fixed upstream.
spec_pin=$(pins "$ROOT" | awk -F'\t' '$1 == "spec" { print $2 }')
printf 'design-dpat: judged the index pins — spec@%s, and each plugin pin at the gitlink the index records\n' "${spec_pin:-<none>}"
summary "$work/known" "$(tracked_by)"
printf 'design-dpat: no new violation, and the census matches the tree\n'
