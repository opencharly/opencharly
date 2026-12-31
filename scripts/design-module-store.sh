#!/usr/bin/env bash
# design-module-store.sh — WHERE a pinned module's object store is: ONE definition.
#
# scripts/check-toolchain.mjs reads a pinned module's repository from the object store AT THE
# PINNED COMMIT, never from the checkout: a checkout can be stale, dirty or absent, and a census
# that judged it would be judging a tree nobody ships. The store is not always
# `<git-common-dir>/modules/<path>`: a plain clone keeps it there, and a LINKED WORKTREE (the
# shape AGENTS.md U2 mandates for every session) keeps its submodule repositories under
# `<git-common-dir>/worktrees/<name>/modules/<path>`, where a pin advanced inside that worktree
# is fetched. An unreadable pin fails loud, naming the pin it judges.
#
# design_module_store <root> <path> — print the repository GIT uses for the submodule at <path>,
# which is where a fetch from any worktree of this clone lands. GIT is asked, so the answer
# follows the clone's own layout instead of a layout assumed here. When no checkout exists (a
# light tree, which is a normal session shape) git cannot answer for the path, and the plain
# clone's store is the answer — and if that store is absent too, the caller's existing loud
# refusal still names it.
#
# Sourced, not executed: it defines the resolver and runs nothing.
# design_module_has_checkout <root> <path> — does this clone hold a CHECKOUT of the submodule
# at <path>? This is the ONE place that decides it: design_module_store branches on the same
# question, and a second copy of the test would drift from it. A path with no checkout is read
# from the clone's shared store, whose tag map can predate a tag (opencharly/opencharly#980).
design_module_has_checkout() {
	[ -e "$1/$2/.git" ]
}

design_module_store() {
	local root="$1" path="$2" store=""
	if design_module_has_checkout "$root" "$path"; then
		store=$(git -C "$root/$path" rev-parse --path-format=absolute --git-dir 2>/dev/null) || store=""
		if [ -n "$store" ]; then
			printf '%s\n' "$store"
			return 0
		fi
	fi
	store=$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
	[ -n "$store" ] || return 1
	printf '%s\n' "$store/modules/$path"
}
