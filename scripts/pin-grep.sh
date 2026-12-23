#!/usr/bin/env bash
# pin-grep.sh — search the pinned commit of EVERY repository the umbrella pins.
#
# A submodule without a checkout is an empty directory. `git -C <repo> grep` there answers for the
# umbrella and finds nothing, and `git submodule foreach` and `git grep --recurse-submodules` skip
# it, all without a word. This command reads each repository's object store at the commit the index
# pins, and searches nothing until every one of them can be read.
#
# Usage: bash scripts/pin-grep.sh <git grep arguments> [-- <pathspec>...]
#        bash scripts/pin-grep.sh -nE 'proc\.Bind\(' -- '*.go'
#        bash scripts/pin-grep.sh --self-test
# stdout: what git grep prints, each file as <repository>/<file>
# stderr: how many repositories were read
# exit 0 a match · 1 no match in any repository · 2 or more: the search is not complete
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/design-module-store.sh
. "$HERE/design-module-store.sh"

# pin_grep <root> <git grep arguments...>
pin_grep() {
	local root="$1" path sha store i rc found=1
	local -a args=() paths=() pins=() stores=() shas=()
	shift
	while (($#)) && [[ $1 != -- ]]; do args+=("$1"); shift; done
	paths=("$@")
	while read -r _ sha _ path; do
		store=$(design_module_store "$root" "$path")
		if ! git --git-dir "$store" cat-file -e "$sha^{tree}" 2>/dev/null; then
			printf 'pin-grep: %s is pinned at %s and %s does not have that commit; nothing was searched. Fetch it: git submodule update --init -- %q\n' "$path" "$sha" "$store" ":(literal)$path" >&2
			return 2
		fi
		pins+=("$path") stores+=("$store") shas+=("$sha")
	done < <(git -C "$root" ls-files --stage | grep '^160000 ')
	if ((${#pins[@]} == 0)); then
		printf 'pin-grep: %s pins no repository — nothing was searched\n' "$root" >&2
		return 2
	fi
	for i in "${!pins[@]}"; do
		rc=0
		git --git-dir "${stores[i]}" grep ${args[@]+"${args[@]}"} "${shas[i]}" ${paths[@]+"${paths[@]}"} \
			| awk -v from="${shas[i]}:" -v to="${pins[i]}/" 'index($0, from) == 1 { $0 = to substr($0, length(from) + 1) } { print }' || rc=$?
		case $rc in
			0) found=0 ;;
			1) ;;
			*) printf 'pin-grep: the search failed in %s (exit %s) and is not complete\n' "${pins[i]}" "$rc" >&2; return "$rc" ;;
		esac
	done
	printf 'pin-grep: read %s pinned repositories\n' "${#pins[@]}" >&2
	return "$found"
}

self_test() {
	local work r rc out failed=0
	work=$(mktemp -d)
	# shellcheck disable=SC2064 # expanded now: `work` is gone when the trap runs
	trap "rm -rf -- $(printf %q "$work")" EXIT
	export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_ALLOW_PROTOCOL=file
	export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
	for r in one two up; do git init -q -b main "$work/$r"; done
	for r in one two; do
		echo needle >"$work/$r/f"
		git -C "$work/$r" add f && git -C "$work/$r" commit -qm f
		git -C "$work/up" submodule --quiet add "$work/$r" "$r"
	done
	git -C "$work/up" commit -qm pins
	# `two` keeps its store and loses its checkout, as `git submodule deinit` leaves it.
	git -C "$work/up" submodule --quiet deinit -f two

	arm() { # <name> <wanted exit code> <wanted stdout> <a word of stderr> <arguments...>
		local name="$1" want="$2" text="$3" word="$4"
		shift 4
		rc=0
		out=$(pin_grep "$work/up" "$@" 2>"$work/err") || rc=$?
		if [[ $rc == "$want" && $out == "$text" ]] && grep -qF -- "$word" "$work/err"; then
			echo "  PASS  $name"
		else
			echo "  FAIL  $name: exit $rc, want $want"; printf '%s\n' "$out"; cat "$work/err"; failed=1
		fi
	}
	arm "a repository without a checkout is searched" 0 $'one/f:1:needle\ntwo/f:1:needle' "read 2 pinned" -n needle
	arm "a pathspec applies in every repository" 1 "" "read 2 pinned" -n needle -- '*.go'
	arm "no match exits 1 and names what was read" 1 "" "read 2 pinned" absent
	arm "a pattern git grep refuses fails the search" 128 "" "not complete" -E '('
	mv "$work/up/.git/modules/two" "$work/gone"
	arm "a repository that cannot be read stops the search before any match" 2 "" "two is pinned at" needle
	return "$failed"
}

if [[ ${1:-} == --self-test ]]; then
	self_test
elif (($# == 0)); then
	grep -E '^# (Usage|       bash)' "${BASH_SOURCE[0]}" | sed 's/^# //' >&2
	exit 2
else
	pin_grep "$(cd "$HERE/.." && pwd)" "$@"
fi
