#!/usr/bin/env bash
set -euo pipefail

# ff-body.sh — build the wave PR's body + the evidence file, so the
# body's size cap is enforced by TESTED code, not by an untestable inline workflow
# block.
#
# WHY THIS IS ITS OWN SCRIPT: the wave PR's body was once built inline in the (since
# removed) `.github/workflows/sync.yml` as a large `printf`/`echo` block. That block had a
# real defect: the org-wide ruleset cutover advanced 393 pins in one sync (measured
# 2026-09-22) — the body exceeded GitHub's body limit, and `gh pr create` failed "Body is
# too long". Extracting the builder here makes the bounding + the hard guard + the
# evidence-file assembly exerciseable in-tree (`--self-test`), exactly as
# `ff-evidence.sh` is.
#
# The fast-forward is now run BY HAND (`charly task ff` + a PR); nothing schedules
# it. BOTH identity lines are therefore caller-supplied — FF_AGENT carries rule 7's
# `Agent:` line (`` `<slug>` · <Harness> session `<session-id>` ``, the text after `Agent: `
# in the first line `node scripts/gh/cli.ts footer` prints) and FF_ASSISTED_BY the `Assisted-by:` footer — so the
# run that opens the PR records its own identity, never a canned one. Rule 7 fixes their
# order: `Agent:` FIRST, `Assisted-by:` LAST, ADJACENT — which is exactly what the body
# linter asserts (`pr_body_lint.py`'s footer check requires the `Agent:` line to be the line
# DIRECTLY above the trailer). The trailer is also the ONE source of the attribution tier the
# `## Change classification` section reports, so the section and the footer cannot disagree.
#
# Modes:
#   <root> <moved-file> <producer-log> <pin-check-log> <out-body> <out-evidence>
#                                       build the body + evidence from real inputs.
#   --self-test                         exercise the bounding + guard on fixtures.
#
# Bounds (all overridable): PRODUCER_MAX (default 200), FF_EVIDENCE_MAX_BYTES
# (default 50000, passed to ff-evidence.sh for the per-pin table — a fallback
# guard only; the FULL table renders at fleet scale). GITHUB_BODY_MAX overrides the
# platform cap the hard guard enforces; the cap ITSELF is the ONE number in
# `scripts/lib/pr-body-cap` — the same file the umbrella's body/diff gate reads
# (R2), so the two cannot drift apart.
#
# NO separate moved-path list is emitted: the per-pin evidence table names every moved
# path AND carries its proof, so a second list is redundant bytes. The table is inlined
# in the body — never "see the artifact" — because a pointer is a promise, not pasted
# output (the validator BLOCKed exactly that).

PRODUCER_MAX="${PRODUCER_MAX:-200}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PR_BODY_CAP_FILE="$SCRIPT_DIR/lib/pr-body-cap"

# The ONE cap. It is read from the file, never written here: a second copy of the
# number in this script is a second cap, and the two would disagree the first time
# one of them is changed.
#
# The RULE is the cap file's, stated there and implemented here and in
# `scripts/check-pr-body-diff.mjs`: a line whose first non-blank character is `#` is
# a comment, a blank line is blank, everything else is a content line, and the file
# holds EXACTLY ONE content line — which, with its surrounding whitespace removed, is
# a positive integer and nothing else. A second content line is not a second reading
# of the cap, it is a cap that cannot be read, and it fails loud here exactly as it
# fails loud in the JS reader. The two readers used to disagree on the same file
# (opencharly/opencharly#720): this one took the FIRST content line, the other
# concatenated them all, so a cap file with two numbers read 65536 here and
# 6553665537 there. `scripts/check-pr-body-cap.mjs` runs both against the same file
# and proves they agree.
PR_BODY_CAP_LINES=""
if [ -r "$PR_BODY_CAP_FILE" ]; then
  PR_BODY_CAP_LINES="$(awk '
    /^[[:space:]]*#/ { next }
    { gsub(/^[[:space:]]+/, ""); gsub(/[[:space:]]+$/, "") }
    $0 == "" { next }
    { print }
  ' "$PR_BODY_CAP_FILE" 2>/dev/null || true)"
  # The cap file is THERE, and it does not hold exactly one content line: that is a
  # DIFFERENT defect from a cap file that is not there at all, and it is named as
  # one. A cap file that is missing keeps the refusal it has always had, word for
  # word, because the published record for opencharly/opencharly#719 pastes that
  # message.
  PR_BODY_CAP_COUNT="$(printf '%s\n' "$PR_BODY_CAP_LINES" | grep -c . || true)"
  PR_BODY_CAP_COUNT="${PR_BODY_CAP_COUNT:-0}"
  if [ "$PR_BODY_CAP_COUNT" -ne 1 ]; then
    echo "::error::the PR body's size cap in ${PR_BODY_CAP_FILE} is not exactly one line — the ONE cap is ${PR_BODY_CAP_COUNT} content line(s) and the rule is exactly one" >&2
    exit 1
  fi
fi
PR_BODY_CAP_BYTES="$PR_BODY_CAP_LINES"
case "$PR_BODY_CAP_BYTES" in
  '' | *[!0-9]*)
    echo "::error::the PR body's size cap cannot be read from ${PR_BODY_CAP_FILE} — the ONE cap is missing or is not a number ('${PR_BODY_CAP_BYTES}')" >&2
    exit 1
    ;;
esac
if [ "$PR_BODY_CAP_BYTES" -le 0 ]; then
  echo "::error::the PR body's size cap in ${PR_BODY_CAP_FILE} is not a positive integer (${PR_BODY_CAP_BYTES})" >&2
  exit 1
fi
# The EFFECTIVE cap: the platform's, unless the caller overrides it for a tighter
# local policy or a fixture.
GITHUB_BODY_MAX="${GITHUB_BODY_MAX:-$PR_BODY_CAP_BYTES}"

# producer_log_excerpt <max-lines> reads the producer log on stdin and prints at
# most <max-lines> lines VERBATIM. It deliberately parses NOTHING: the retired
# scripts/sync-gitlinks.sh emitted `  <path> -> <sha>` per pin and the current
# `charly task ff` (verb:git-submodules ff) emits a `pinned N pin_map
# entr(y|ies) (…; P moved) after rolling R leaf submodule(s) to their
# default-branch HEAD (RM moved) and advancing A leaf pin(s) in the index
# (AM moved); T pin(s) moved` summary, but coupling this builder to either
# incidental format is what broke after the Taskfile→task cutover — the old
# per-pin-only grep matched nothing against the new shape and the body read
# "MISSING from producer log — investigate" for every moved pin (measured). The
# AUTHORITATIVE per-pin proof is the index-derived table ff-evidence.sh
# emits below (`staged-gitlink` vs remote default-branch HEAD); this excerpt is
# only the producer's own raw output, pasted as-is so no form is silently
# dropped. The bound is applied HERE (via
# `sed -n`), never by piping into `head` — this harness ignores SIGPIPE, so a
# caller-side `head` would let an early-exiting reader flood the log with broken-
# pipe write errors. ONE implementation the live path and the self-test both call.
producer_log_excerpt() {
  sed -n "1,${1:-200}p"
}

# build_body <root> <moved-file> <producer-log> <pin-check-log> <out-body> <out-evidence>
# Prints nothing; writes both files. The per-pin table is produced by
# ff-evidence.sh (bounded for the body, full for the artifact via FF_EVIDENCE_OUT).
build_body() {
  local root="$1" moved_file="$2" producer_log="$3" pin_check_log="$4" out_body="$5" out_evidence="$6"
  local MOVED MOVED_TOTAL GITLINK_COUNT FILE_COUNT REMOVED_COUNT MOVED_DESC CLASS CLASS_DESC evidence_body evidence_full type_file

  PRODUCER_WARNINGS=$(grep -c '^WARNING' "$producer_log" 2>/dev/null || true)
  PRODUCER_WARNINGS=${PRODUCER_WARNINGS:-0}
  PRODUCER_FAILED=$(grep -cE '\[fail\]|step\(s\), [1-9][0-9]* failed' "$producer_log" 2>/dev/null || true)
  PRODUCER_FAILED=${PRODUCER_FAILED:-0}

  MOVED="$(cat "$moved_file")"
  MOVED_TOTAL=$(printf '%s\n' "$MOVED" | grep -c . || true); MOVED_TOTAL=${MOVED_TOTAL:-0}

  # The attribution tier is READ, never re-typed: it comes from the caller's Assisted-by
  # trailer — the ONE place the run states it — so the `## Change classification` tier line
  # and the footer cannot drift apart. Fail LOUD on an unset FF_ASSISTED_BY or a trailer
  # with no `(<tier>)`, BEFORE anything is written: the calling run then never gets a
  # complete body to open a PR with, so a manual run cannot ship an anonymous one.
  local FF_TIER
  FF_TIER="$(printf '%s' "${FF_ASSISTED_BY:?set FF_ASSISTED_BY to the Assisted-by footer for the run opening this PR}" \
    | sed -n 's/.*[[:space:]]*(\([^()]*\))[[:space:]]*$/\1/p')"
  if [ -z "$FF_TIER" ]; then
    echo "::error::FF_ASSISTED_BY carries no '(<confidence tier>)' — the Change classification tier line and the footer must agree; refusing to emit a body" >&2
    return 1
  fi

  # Rule 7's `Agent:` line is caller-supplied too, and fails LOUD when unset for the same
  # reason the tier guard does: a body emitted WITHOUT it violates the rulebook, and the run
  # that would have to notice is the run that forgot. Before this guard the builder shipped
  # only the Assisted-by trailer, so every body it rendered was missing the line and the
  # calling run had to add it by hand (measured: opencharly/opencharly#392, and the defect
  # filed as #395). ONE guard, here, before anything is written.
  if [ -z "${FF_AGENT:-}" ]; then
    echo "::error::FF_AGENT is unset — AGENTS.md rule 7 requires the 'Agent:' session line (work slug, harness and session id) on every agent-authored PR body, directly above the Assisted-by trailer; refusing to emit a body without it" >&2
    return 1
  fi

  # Full evidence for the caller's evidence file (a convenience copy — the BODY carries the
  # complete changed-path list via the per-pin table below, so that file is not the home of
  # the evidence and the body never points at it as if it were).
  {
    echo "== moved paths (${MOVED_TOTAL}) =="
    printf '%s\n' "$MOVED"
    echo
    echo "== producer resolution (full) =="
    producer_log_excerpt 400 < "$producer_log" 2>/dev/null || true
    echo
    echo "== pin check gate output =="
    cat "$pin_check_log" 2>/dev/null || true
  } > "$out_evidence"

  # Render the per-pin evidence section's BODY form ONCE, capturing the moved-path split from
  # the ONE place that classifies each path (ff-evidence.sh, by index mode 160000) — so
  # this builder's Summary count and Change-class line cannot disagree with the table below.
  # The full table is appended to the caller's evidence file by that same run (its
  # FF_EVIDENCE_OUT path); rendering it a SECOND time here (the old shape) would both
  # duplicate the network work and risk the two copies diverging.
  type_file="$(mktemp)"
  # The evidence builder's OWN status is checked HERE, not left to `errexit`: the self-test
  # calls this function as `build_body … || fail "…"`, and in that position bash disables
  # `errexit` for the WHOLE function body. A dependency that fails inside the builder is
  # therefore swallowed there, and the arm goes on to assert against a body that is missing
  # the dependency's output — a degradation that changes nothing the small arms assert, so
  # it would pass SILENTLY (opencharly/opencharly#679). The live path calls `build_body`
  # with no `||`, so `errexit` is on there; checking the status here keeps the two paths
  # identical and makes every arm's `|| fail` message point at the real cause.
  if ! evidence_body="$(printf '%s\n' "$MOVED" | FF_EVIDENCE_OUT="$out_evidence" FF_EVIDENCE_TYPE_OUT="$type_file" \
    bash "$SCRIPT_DIR/ff-evidence.sh" "$root" "$pin_check_log")"; then
    echo "::error::the evidence builder failed — a body that cannot decide must not claim it does not" >&2
    rm -f "$type_file"
    return 1
  fi
  GITLINK_COUNT=0; FILE_COUNT=0; REMOVED_COUNT=0
  # shellcheck disable=SC1090
  . "$type_file"
  rm -f "$type_file"

  # THE RACE, COUNTED FROM THE TABLE THE BODY SHIPS. The evidence builder flags a pin whose staged
  # commit is not the remote's default-branch HEAD with `!`, and that flag is recorded AT
  # TABLE-GENERATION TIME — so a body that claims every non-`distro-*` pin IS its HEAD contradicts its
  # own legend whenever the wave raced (measured: 3 of 25 rows on opencharly/opencharly#1348, up to 6
  # commits behind, and the org validator read the contradiction as a regression). Counting here, from
  # the same text, is what makes the prose and the table mechanically incapable of disagreeing
  # (opencharly/opencharly#1353).
  RACE_COUNT=$(printf '%s\n' "$evidence_body" | grep -cE '(^|[[:space:]])!$' || true)

  {
    echo "## Summary"
    echo
    echo "Gitlink sync: every umbrella submodule pin advanced to what **the pin contract** requires"
    echo "— \`charly\` to its own default-branch HEAD, \`distro-*\` to exactly the commits charly's"
    echo "own gitlinks pin, everything else to its own default branch — **as this run resolved it**."
    echo
    if [ "$RACE_COUNT" -gt 0 ]; then
      echo "**$RACE_COUNT of the $GITLINK_COUNT gitlink row(s) raced**: their repo's default branch advanced"
      echo "while this wave ran, so the staged commit is a strict ANCESTOR of that branch's HEAD and a"
      echo "DESCENDANT of the pin it replaces. AGENTS.md Part II #3 says a \`behind\` pin is REPORTED, not"
      echo "chased; \`charly task ff\` advances it on the next wave."
    else
      echo "No row raced: every staged pin still equals its repo's default-branch HEAD, so the"
      echo "\`!\` column of the table below is empty by measurement, not by assertion."
    fi
    echo
    # The moved/removed split is the ONE measurement of what KIND of diff this is, so
    # the count and the change class cannot disagree with the table below. A REMOVED
    # path is counted apart: it is neither a moved pin nor a carried file, and calling
    # it "moved" would claim a change the diff does not make.
    if [ "$FILE_COUNT" -gt 0 ]; then
      MOVED_DESC="**${GITLINK_COUNT}** gitlink(s) and **${FILE_COUNT}** non-gitlink changed path(s) moved"
    else
      MOVED_DESC="**${GITLINK_COUNT}** gitlink(s) moved"
    fi
    if [ "$REMOVED_COUNT" -gt 0 ]; then
      echo "${MOVED_DESC}, and **${REMOVED_COUNT}** path(s) removed. Every changed path is"
      echo "named in the complete per-pin evidence table below (no elision) — a moved path"
      echo "with its proof, a removed path with the fact that this diff deletes it."
    else
      echo "${MOVED_DESC}. Every one is named, with its proof, in the complete per-pin"
      echo "evidence table below (no elision)."
    fi
    echo
    echo "## Every changed path, named"
    echo
    echo "The **\`${MOVED_TOTAL}\`** changed paths are named in full — each moved gitlink with its"
    echo "\`staged-gitlink\` vs remote default-branch \`HEAD\` proof, each moved non-gitlink path with its"
    echo "staged blob, each removed path with the fact that this diff deletes it — in the complete"
    echo "per-pin evidence table in **How tested** below. That one table IS the changed-path list"
    echo "and the evidence: no separate list is emitted and no row is elided, so nothing points"
    echo "at a file for evidence that must be pasted here."
    echo
    echo "Each gitlink entry is a **submodule pointer**, not file content: the umbrella records which"
    echo "commit of each repo the snapshot means. The content behind every gitlink was reviewed and"
    echo "gated by that repo's own \`pr-validator\` before it was tagged. A non-gitlink path, when"
    echo "present, is an ordinary changed file carried on this same branch — named, not hidden."
    echo "A removed path, when present, is a path this diff DELETES — named with that fact, and"
    echo "never compared against a remote it has no staged pin for."
    echo "This PR cannot review submodule content and does not restate it."
    echo
    echo "## How tested"
    echo
    echo "**The producer that opened this PR**, pasted verbatim from the wave run"
    echo "(bounded to \`PRODUCER_MAX=${PRODUCER_MAX}\` lines — the producer's own words, never"
    echo "re-parsed against an incidental format). The AUTHORITATIVE per-pin proof is the"
    echo "complete \`staged-gitlink\` vs remote default-branch \`HEAD\` table that follows it."
    echo
    echo '```'
    # The producer's own output, pasted verbatim — NEVER re-parsed against an
    # incidental format. Coupling this to a shape is what broke after the
    # Taskfile→task cutover (the old per-pin-only grep matched nothing against the
    # `charly task ff` summary and the body read "MISSING … investigate" for every
    # pin). The producer excerpt is context; the index-derived table is the proof.
    producer_log_excerpt "$PRODUCER_MAX" < "$producer_log" 2>/dev/null
    echo '```'
    echo
    # The per-pin evidence section — the COMPLETE table (compact rows), inlined here in
    # the BODY, naming every changed path. Rendered ONCE above ($evidence_body); the full
    # table is also appended to the caller's evidence file by that same run.
    printf '%s\n' "$evidence_body"
    echo
    echo "## Change classification"
    echo
    # The change class is derived from the SAME three counts the table is built from, so
    # it cannot describe a diff the table does not show. A REMOVED path is a class of
    # its own: "gitlink-only — no file content" would be false for a removed file, and
    # a removed pin is not a moved pin.
    if [ "$FILE_COUNT" -eq 0 ] && [ "$REMOVED_COUNT" -eq 0 ]; then
      echo "- **Change class:** gitlink-only. No file content, no workflow, no script, no Go."
    else
      CLASS="gitlink sync"
      CLASS_DESC="The ${GITLINK_COUNT} gitlink(s) are submodule pointers (no file content)"
      if [ "$FILE_COUNT" -gt 0 ]; then
        CLASS="${CLASS} + ${FILE_COUNT} non-gitlink file change(s)"
        CLASS_DESC="${CLASS_DESC}; the ${FILE_COUNT} non-gitlink path(s) are ordinary files carried on this branch"
      fi
      if [ "$REMOVED_COUNT" -gt 0 ]; then
        CLASS="${CLASS} + ${REMOVED_COUNT} path removal(s)"
        CLASS_DESC="${CLASS_DESC}; the ${REMOVED_COUNT} removed path(s) are deleted by this diff"
      fi
      echo "- **Change class:** ${CLASS}. ${CLASS_DESC}."
    fi
    echo "- **Verification gate:** \`charly task verify\` — the full pinning gate — on"
    echo "  the final tree, plus the per-pin \`git ls-remote\` default-branch table above (rule 10:"
    echo "  that IS the gate for a diff that touches one of the pin contract's commit-carried"
    echo "  inputs — a gitlink, the manifest \`charly.yml\`, the declared path set \`.gitmodules\`)."
    echo "- **Attribution tier:** \`${FF_TIER}\` — read from this run's \`Assisted-by\` trailer, so"
    echo "  this line and the footer cannot disagree."
    echo "- **Breaking change + rollback:** none — a revert restores the previous snapshot."
    echo
    echo "## Rulebook compliance"
    echo
    echo "- **R0 skills:** the wave is owned by \`/charly-internals:git-workflow\`; this PR is"
    echo "  produced by \`charly task ff\`, the verb that skill names."
    echo "- **R1 RCA + warnings measured, not asserted:** the producer resolves each pin and"
    echo "  names any repo it cannot resolve rather than guessing. The pasted producer output"
    echo "  carries **${PRODUCER_WARNINGS}** \`WARNING:\` line(s) and **${PRODUCER_FAILED}** failed-step"
    echo "  line(s), counted from that output; each one is accounted for in this body, and a"
    echo "  warning or a failed step is never asserted away as zero."
    echo "- **R1 fix or file:** a defect found in THIS sync is fixed here; content behind a"
    echo "  moved gitlink belongs to its OWNING repo (which gated it before tagging)."
    echo "- **R2 no duplication:** the pin contract is asserted by \`charly task pin-check\` — the ONE"
    echo "  implementation \`charly task verify\` also composes."
    echo "- **R3 no workaround:** every non-\`distro-*\` pin **was** its owning repo's default-branch HEAD"
    echo "  when this run resolved it, and every \`distro-*\` pin is charly's own gitlink. The producer"
    echo "  never pins a PR branch, and no pin is hand-edited to close a gap after the fact."
    if [ "$RACE_COUNT" -gt 0 ]; then
      echo "  **$RACE_COUNT row(s) are flagged \`!\`** because that branch moved on during the wave: each is a"
      echo "  strict ANCESTOR of the branch HEAD now and a DESCENDANT of the pin it replaces, so no row pins"
      echo "  a PR branch and none rolls a pin back. Part II #3 reports a \`behind\` pin; it is never chased."
    else
      echo "  No row is flagged \`!\`: every staged pin still equals its default-branch HEAD."
    fi
    echo "- **R4 product before prose:** \`N/A — a gitlink sync changes no documentation and routes around no defect.\`"
    echo "- **R5 hard cutover + grep:** the pointers are replaced, not appended to."
    echo "- **R6 git safety:** a fresh branch per run; no force-push; no push to \`main\`."
    echo "- **R7 runtime gate:** \`charly task verify\` on the final tree — the wave"
    echo "  is hand-run in a HUMAN tree, where that gate's nested-submodule half is meaningful —"
    echo "  plus the per-pin \`git ls-remote\` default-branch evidence above; \`distro-*\` pins (when"
    echo "  any move) are additionally asserted by the pin contract. No generated artifact or OCI"
    echo "  label is emitted."
    echo "- **R8 live or skip:** the per-pin \`git ls-remote\` evidence runs against the real"
    echo "  GitHub remotes; no remote is mocked."
    echo "- **R9 binary == source:** \`N/A — no binary is built by this sync.\`"
    echo "- **R10 disposable + coverage:** the coverage is the per-pin \`git ls-remote\`"
    echo "  default-branch evidence above (it fails if a pin is a PR branch or a non-HEAD"
    echo "  commit); the pin contract additionally gates any moved \`distro-*\` pin."
    echo "- **R11 conform to DESIGN:** \`N/A — a pin wave moves gitlinks and touches no DESIGN"
    echo "  requirement (no field, shape, kind, verb, capability or mechanism).\`"
    echo "- **R12 spike before implementing:** \`N/A — a pin wave fixes and implements no behaviour; it"
    echo "  moves gitlinks to commits their owning repos already merged, each with its own R12 round.\`"
    echo "- **RDD / ADE / SDD:** RDD — the producer resolves refs from the real repos, not from"
    echo "  a doc. ADE — no candy. SDD — \`N/A\`, no schema/generated-code change."
    echo "- **Hard cutover:** one atomic commit; no deferred work in scope."
    echo "- **Disposable-only autonomy:** \`N/A — no destroy/rebuild.\`"
    echo
    echo "### Plan conformance"
    echo
    echo "**Winning candidate:** N/A — a pin wave moves gitlinks and touches no DESIGN requirement."
    echo
    echo "No DESIGN-governed surface — a pin wave moves gitlinks; no field, shape, kind, verb, capability or mechanism changes."
    echo
    echo "---"
    echo
    echo "## Attribution"
    echo
    echo "This body is emitted by the tested \`scripts/ff-body.sh\`"
    echo "from a manual \`charly task ff\` run; its \`--self-test\` runs in the pre-commit"
    echo "gate. \`FF_AGENT\` carries this run's \`Agent:\` line and \`FF_ASSISTED_BY\` the"
    echo "trailer beneath it: rule 7's one canonical order, \`Agent:\` first, trailer last."
    echo
    # BOTH are validated at the top of build_body — ONE guard each, not two — and the
    # Assisted-by trailer stays the FINAL line, with the Agent line directly above it: that
    # is the footer contract `marketplace/scripts/pr_body_lint.py` asserts.
    echo "*Agent: ${FF_AGENT}*"
    echo "*Assisted-by: ${FF_ASSISTED_BY}*"
  } > "$out_body"

  # HARD GUARD: GitHub rejects a body over the cap. Fail LOUD here, naming the size, so a
  # future unbounded section never reaches `gh pr create` as an opaque GraphQL error.
  local bytes
  bytes=$(wc -c < "$out_body")
  if [ "$bytes" -gt "$GITHUB_BODY_MAX" ]; then
    echo "::error::wave PR body is ${bytes} bytes (> ${GITHUB_BODY_MAX} GitHub cap) — bound the section that grew" >&2
    return 1
  fi
}

# The FLEET scale: the number of submodules the umbrella declares, read from its own
# `.gitmodules`. `grep -c` exits 1 when it matches NOTHING, and under `set -e` that
# would abort the run BEFORE the floor guard could say anything — the count of a file
# with no submodule entry is 0, and the guard is what should judge that, not a bare
# exit status. The count and the guard are ONE implementation each, and the self-test
# exercises BOTH on a fixture with no entry at all.
fleet_count() {
  local n
  n="$(grep -c '^\[submodule ' "$1" || true)"
  printf '%s' "${n:-0}"
}

# The floor: a fixture below the fleet scale proves nothing about the real fleet, so
# the run must SAY so — naming the file and the floor — rather than quietly testing a
# smaller shape and reporting it as the real one.
fleet_floor_guard() {
  local gm="$1" n="$2" min="$3"
  [ "$n" -ge "$min" ] \
    || { echo "ff-body: $gm declares $n submodule(s) — below the fleet-scale floor of $min" >&2; exit 1; }
}

if [ "${1:-}" = "--self-test" ]; then
  fail() { echo "FAIL: ff-body self-test: $*" >&2; exit 1; }
  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  # The Assisted-by footer is caller-supplied (no workflow owns the wave any more), so
  # the self-test supplies a fixed fixture value for the build_body calls below.
  # THREE whitespace-separated identity tokens: squash_body.py's TRAILER — the ONE
  # Assisted-by grammar — is `<Harness> <Provider Full Model Name> (<confidence>)`, so the
  # fixture must be grammar-valid or the rendered body fails the body linter for a
  # fixture's sake. The tier is what the Change classification section reads back.
  export FF_ASSISTED_BY="Self-test Harness Fixture (fully tested and validated)"
  # Rule 7's `Agent:` line, caller-supplied the same way, so the ordering + tracking arms
  # below can name a value the fixture actually set rather than one that merely looks right.
  export FF_AGENT='`self-test-slug` · Self-test session `00000000-0000-0000-0000-000000000000`'
  # The cap the fixtures build under is the ONE cap, pinned: an ambient
  # GITHUB_BODY_MAX in the caller's shell must not decide whether the fleet-scale
  # fixture fits, so the self-test states the platform's cap itself. The arm that
  # needs a smaller cap sets its own, in a subshell.
  export GITHUB_BODY_MAX="$PR_BODY_CAP_BYTES"
  # Make the fixture a real git repo: ff-evidence.sh's staged_gitlink()/`git config`
  # run under `set -e`, and a non-repo would spew `fatal: not a git repository` per row.
  git -C "$tmp" init -q
  git -C "$tmp" config user.email t@t; git -C "$tmp" config user.name t

  # A FLEET-SCALE synthetic moved set — the umbrella's CURRENT full submodule count,
  # read from `.gitmodules` (a superset of what #297 actually moved), with realistic
  # long repo names and the umbrella's longest real path. The built body MUST carry the
  # COMPLETE compact table (every path, no elision) AND stay under the cap. This is the
  # case that broke the inline builder AND the bounded builder (#297, whose evidence
  # rows and path rows were truncated — the validator's "a pointer to an artifact is a
  # promise, not pasted output" BLOCK).
  #
  # The fixture is self-contained AND full width: a local repo supplies the remote HEAD
  # (`git ls-remote <local-path> HEAD` — no network), and every path's staged gitlink is
  # set EQUAL to it, so the fixture rows render exactly as the real fleet's
  # (`  <path>  <sha12>  <sha12>  =`) and the measured size IS the real worst case.
  moved="$tmp/moved"; producer="$tmp/producer"; pinlog="$tmp/pinlog"
  : > "$producer"; echo "charly task pin-check: OK — 6 distro pins equal charly's gitlinks" > "$pinlog"
  mkdir -p "$tmp/remote-src"; git -C "$tmp/remote-src" init -q
  git -C "$tmp/remote-src" config user.email t@t; git -C "$tmp/remote-src" config user.name t
  : > "$tmp/remote-src/f"; git -C "$tmp/remote-src" add f; git -C "$tmp/remote-src" commit -qm one
  RHEAD="$(git -C "$tmp/remote-src" rev-parse HEAD)"
  # The fleet scale is the LIVE submodule count, read from the umbrella's own
  # `.gitmodules` — DERIVED, never a hand-maintained literal. A literal is a claim
  # about a collection that grows every time a repo joins the org, and the fixture
  # exists to prove the body fits AT that scale; a fixture pinned to a number the org
  # has already outgrown would prove nothing.
  GITMODULES="$(cd "$SCRIPT_DIR/.." && pwd)/.gitmodules"
  [ -r "$GITMODULES" ] || { echo "ff-body: cannot read $GITMODULES" >&2; exit 1; }
  FLEET="$(fleet_count "$GITMODULES")"
  FLEET_MIN=100   # a fleet-scale fixture below this proves nothing about the real fleet
  fleet_floor_guard "$GITMODULES" "$FLEET" "$FLEET_MIN"
  : > "$tmp/.gitmodules"
  # This arm's producer log is deliberately the LONG per-pin form (the retired
  # scripts/sync-gitlinks.sh shape): it is the only producer log in the suite
  # that is LONGER than the excerpt's bound, so it is what proves the bound is
  # applied INSIDE the body — a one-line summary would never exercise it. The
  # builder is shape-agnostic by design, and this arm, with the small one below
  # it, is the coverage that says so.
  for i in $(seq 1 $((FLEET - 1))); do
    case $((i % 3)) in
      0) p="layer-$(printf 'a-segment-name-%03d' "$i")" ;;
      1) p="plugin-$(printf 'a-longer-segment-name-%03d' "$i")" ;;
      2) p="pod-$(printf 'another-segment-%03d' "$i")" ;;
    esac
    printf '%s\n' "$p" >> "$moved"
    printf '  %s -> %.12s\n' "$p" "$RHEAD" >> "$producer"
    printf '[submodule "%s"]\n\tpath = %s\n\turl = %s\n' "$p" "$p" "$tmp/remote-src" >> "$tmp/.gitmodules"
  done
  # The umbrella's longest real path (36 chars), to pin the worst-case row width.
  printf 'layer-check-cross-local-driver-layer\n' >> "$moved"
  printf '  layer-check-cross-local-driver-layer -> %.12s\n' "$RHEAD" >> "$producer"
  printf '[submodule "layer-check-cross-local-driver-layer"]\n\tpath = layer-check-cross-local-driver-layer\n\turl = %s\n' "$tmp/remote-src" >> "$tmp/.gitmodules"
  # Stage every gitlink EQUAL to RHEAD.
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    git -C "$tmp" update-index --add --cacheinfo "160000,${RHEAD},${p}"
  done < "$moved"
  build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body" "$tmp/ev" \
    || fail "fleet-scale (${FLEET}-pin) input must build under the cap, not trip the guard"
  bytes=$(wc -c < "$tmp/body")
  [ "$bytes" -lt "$PR_BODY_CAP_BYTES" ] || fail "fleet-scale body is ${bytes} bytes (>= ${PR_BODY_CAP_BYTES})"
  echo "ff-body self-test: fleet-scale (${FLEET}-pin) rendered body = ${bytes} bytes (< ${PR_BODY_CAP_BYTES})"
  grep -q "^\*\*${FLEET}\*\* gitlink(s) moved\." "$tmp/body" || fail "body must name the TRUE total (${FLEET})"
  grep -q 'legend: <path>  <staged-gitlink>  <remote-HEAD>  <flag>' "$tmp/body" || fail "body must carry the compact-table legend"
  # THE FIX: the BODY carries the COMPLETE table — no elision, every row full width.
  grep -q 'rows shown' "$tmp/body" && fail "the body must NOT elide evidence rows (it must carry the complete table)"
  ROW_RE='^  [^ ]+  [0-9a-f]{12}  [0-9a-f]{12}  [!=]$'
  [ "$(grep -cE "$ROW_RE" "$tmp/body")" -eq "$FLEET" ] \
    || fail "body must carry exactly ${FLEET} compact evidence rows (got $(grep -cE "$ROW_RE" "$tmp/body"))"
  # Every changed path is NAMED in the body — first, a middle one, and the longest.
  for p in $(sed -n "1p;212p;${FLEET}p" "$moved"); do
    grep -q "  ${p}  " "$tmp/body" || fail "changed path '${p}' must be named in the body"
  done
  # The caller's evidence file keeps a convenience copy of the full table (no longer its
  # reason to exist).
  grep -q "per-pin evidence table (full, all ${FLEET} rows)" "$tmp/ev" || fail "the evidence file must carry the full rendered table (all ${FLEET} rows)"
  [ "$(grep -cE "$ROW_RE" "$tmp/ev")" -eq "$FLEET" ] || fail "the evidence-file table must have exactly ${FLEET} rows"
  # No CI run artifact exists any more (the wave is hand-run), so the body must never
  # promise one; `sync-evidence` is the RETIRED artifact name a stale body could still
  # carry, kept here because forbidding it is the point.
  grep -q 'sync-evidence' "$tmp/body" "$tmp/ev" && fail "no file may name a 'sync-evidence' run artifact (the wave is hand-run; no workflow uploads one)"

  # The producer excerpt is carried VERBATIM for BOTH historical shapes — the
  # retired scripts/sync-gitlinks.sh per-pin form and the current `charly task ff`
  # summary. The retired builder grepped ONLY the per-pin form, so against the
  # current summary it emitted "MISSING from producer log — investigate" for every
  # pin and the excerpt silently lost the producer's own words (the regression this
  # arm now fails on).
  { echo p1; echo p2; } > "$moved"; printf '  p1 -> 1\n  p2 -> 2\n' > "$producer"
  # Pin the KIND: the fleet fixture above leaves p1/p2 unstaged, and the builder now
  # classifies a path by its index mode — an unstaged path is a plain FILE and would
  # (correctly) render a `(file)` row. This arm is about the producer excerpt, so stage
  # them as gitlinks, as the real sync's pins are.
  git -C "$tmp" update-index --add --cacheinfo "160000,${RHEAD},p1"
  git -C "$tmp" update-index --add --cacheinfo "160000,${RHEAD},p2"
  build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body2" "$tmp/ev2" || fail "small input must build"
  grep -q '^\*\*2\*\* gitlink(s) moved\.' "$tmp/body2" || fail "small body must name the true total (2)"
  grep -q 'p1 -> 1' "$tmp/body2" || fail "retired per-pin producer form must reach the body verbatim"
  grep -q 'p2 -> 2' "$tmp/body2" || fail "retired per-pin producer form must reach the body verbatim"
  # The small body still names its paths (in the table), and never truncates: no elision.
  grep -q '  p1  ' "$tmp/body2" || fail "small body must name p1 in the table"
  grep -q 'rows shown' "$tmp/body2" && fail "small body must never carry an elision notice"

  # THE CURRENT PRODUCER SHAPE — the summary the product prints today, rendered by
  # ONE definition so that no arm can carry a shape of its own.
  #
  # The STEP MESSAGE, read from the product's own source
  # (`candy/plugin-task/verbs.go:819` in the module the binary is built from —
  # `charly/charly/go.mod` at the umbrella's PINNED charly pins
  # `plugin-task v0.2026332.323`, and that version is the SENTINEL for the source
  # lines beside it: scripts/check-cited-plugin-task-version.mjs re-derives it from
  # that pin and fails when it moves, so these lines are re-read, not re-remembered)
  # and confirmed end
  # to end by a real pin wave on this repo (the umbrella's wave
  # PR #671, and the wave that advances this pin):
  #     pinned N pin_map entr(y|ies) (…; P moved) after rolling R leaf submodule(s)
  #     to their default-branch HEAD (RM moved) and advancing A leaf pin(s) in the
  #     index (AM moved); T pin(s) moved
  # — indented six spaces under its step line, exactly as the product renders a
  # step's message (`candy/plugin-task/cli.go:261`, formatStepLine — the retired
  # release cited a lower line number, and the retired one is gone).
  #
  # The HEADLINE is the task runner's own line (`candy/plugin-task/cli.go:210`),
  # and the release this pin compiles in carries its THIRD bucket — a step that
  # ran nothing is counted and disclosed:
  #     task %s: %d step(s), %d failed, %d skipped
  # The TWO-bucket headline this fixture used to render is the shape that
  # release RETIRED, and the fixture carried it while this script's own
  # self-test message claimed the arm covered "the current summary shape"
  # (opencharly/opencharly#678). The summary the product retired in
  # plugin-task#25 (the per-pin count) is likewise NOT this shape.
  #
  # The STEP MESSAGE's shape that THIS one replaced is retired too: the two-bucket
  # form counted INDEX WRITES, not the pins that MOVED (opencharly/plugin-task#53
  # measured 406 written against 4 moved on the live umbrella), and the expectations
  # below are the current form's OWN literals — so a definition that regressed to
  # the retired shape cannot pass this arm.
  #
  # The three groups PARTITION the paths the bump touched, and their moved counters
  # SUM to the total the product prints (its own invariant), so the fixture states a
  # coherent scenario: the three (touched, moved) pairs it is given, the pin_map
  # entries' names, and the total they sum to.
  #
  # The headline's step count is this fixture's own scenario (a one-step task);
  # the SHAPE under test is the summary line, which is what the product retired.
  producer_log_current() {
    local out="$1" rolled="$2" rolledMoved="$3" advanced="$4" advancedMoved="$5" \
      pinned="$6" pinnedMoved="$7" names="$8"
    local total=$((rolledMoved + advancedMoved + pinnedMoved))
    {
      printf 'task ff: 1 step(s), 0 failed, 0 skipped\n'
      printf '  [pass] run — fast-forward the pins\n'
      printf '      pinned %d pin_map entr(y|ies) (%s; %d moved) after rolling %d leaf submodule(s) to their default-branch HEAD (%d moved) and advancing %d leaf pin(s) in the index (%d moved); %d pin(s) moved\n' \
        "$pinned" "$names" "$pinnedMoved" "$rolled" "$rolledMoved" "$advanced" "$advancedMoved" "$total"
    } > "$out"
  }

  { echo p3; echo p4; } > "$moved"
  # The scenario the summary states: TWO paths moved — one ROLLED to its
  # default-branch HEAD and one ADVANCED in the index — and the two groups' moved
  # counters SUM to the total the product prints.
  producer_log_current "$producer" 1 1 1 1 0 0 "none"
  git -C "$tmp" update-index --add --cacheinfo "160000,${RHEAD},p3"
  git -C "$tmp" update-index --add --cacheinfo "160000,${RHEAD},p4"
  build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body4" "$tmp/ev4" || fail "task-summary producer must build"
  # The expectation is an INDEPENDENT literal, NOT the renderer's own template:
  # an assertion that greps the definition cannot fail when the definition
  # regresses — which is exactly how the retired shape survived here.
  grep -qF 'pin_map entr(y|ies) (none; 0 moved)' "$tmp/body4" || fail "the CURRENT producer summary must reach the body verbatim"
  grep -qF 'rolling 1 leaf submodule(s) to their default-branch HEAD (1 moved)' "$tmp/body4" || fail "the CURRENT producer summary must reach the body verbatim"
  grep -qF 'advancing 1 leaf pin(s) in the index (1 moved)' "$tmp/body4" || fail "the CURRENT producer summary must reach the body verbatim"
  grep -qF '; 2 pin(s) moved' "$tmp/body4" || fail "the CURRENT producer summary must reach the body verbatim"
  # The HEADLINE is its own shape, and the release this pin compiles in carries the
  # third bucket. The expectation is a CONCRETE instance of the product's current
  # line — a renderer that regressed to the two-bucket form would not produce it,
  # so this arm is what turns red when the fixture drifts back to the retired shape
  # (the same discrimination the step-message arm above carries).
  grep -qF 'task ff: 1 step(s), 0 failed, 0 skipped' "$tmp/body4" \
    || fail "the CURRENT producer HEADLINE must reach the body verbatim"
  # THE CONTRACT IS STATED AS THE WAVE SATISFIES IT (opencharly/opencharly#1353). The qualifier and the
  # past tense are what stop the body asserting an invariant its own `!` legend refutes — the sentence
  # the org validator read as a regression on opencharly/opencharly#1348.
  grep -qF 'as this run resolved it' "$tmp/body4" \
    || fail "the Summary must qualify the contract with \"as this run resolved it\""
  grep -qF '**was** its owning repo' "$tmp/body4" \
    || fail "R3 must state the pin contract in the past tense (the head at resolution, not an invariant)"
  grep -qF 'Part II #3' "$tmp/body4" \
    || fail "R3 must name the rule that reports a behind pin instead of chasing it"
  # AND THE VERB IT NAMES IS THE ONE THE TREE SHIPS. The pin-advance verb was renamed in a hard cutover
  # (opencharly/opencharly#1357); a body that sends the operator to the retired spelling is the R5 miss
  # this arm exists to catch — the earlier arms pinned the rule but not the verb, so a stale name in the
  # emitted sentence stayed green.
  grep -qF 'charly task ff' "$tmp/body4" \
    || fail "the raced sentence must name the pin-advance verb the tree ships (charly task ff)"
  # AND THE COUNT CANNOT DRIFT FROM THE TABLE: the stated race count is compared to the body's own
  # `!` rows, so a generator that counted differently from the table it rendered goes red here.
  races=$(grep -cE '(^|[[:space:]])!$' "$tmp/body4" || true)
  stated=$(sed -n 's/^\*\*\([0-9][0-9]*\) of the .* gitlink row(s) raced\*\*.*/\1/p' "$tmp/body4" | head -1)
  if [ "${races:-0}" -gt 0 ]; then
    [ "${stated:-0}" = "$races" ] \
      || fail "the stated race count (${stated:-none}) must equal the table's '!' rows ($races)"
  else
    grep -qF 'No row raced' "$tmp/body4" \
      || fail "a body whose table carries no '!' row must say so, not stay silent"
  fi
  grep -q 'MISSING from producer log' "$tmp/body4" && fail "the excerpt must never inject a MISSING line — the producer's words are pasted as-is"

  # THE MIXED LIST — the class the pre-fix builder got WRONG (measured: the real 45-gitlink
  # sync carried a hand-edited TOML file, and the builder reported "46 gitlink(s) moved", a hardcoded
  # `gitlink-only` class, and a false `!` against a remote that does not exist). A moved list
  # with BOTH a gitlink and a plain file must count the gitlink as a gitlink, name the file as
  # a file with NO `=`/`!` flag, and derive the change class from the split — never claim
  # `gitlink-only`.
  { echo p1; echo p5; } > "$moved"
  # The pin_map EDGE scenario: the one moved PIN is a pin_map entry, so its NAME
  # and its moved count are part of the shape.
  producer_log_current "$producer" 0 0 0 0 1 1 "p1"
  printf 'x\n' > "$tmp/p5"; git -C "$tmp" add p5
  # build_body must not LEAK its function-local names into the caller's scope. The
  # change-class names (`CLASS`/`CLASS_DESC`) are assigned inside build_body; declared
  # `local`, they die with the function. Assigned without it, they become GLOBALS — and
  # this self-test calls build_body eleven times in ONE shell, so a stale value left by
  # an earlier call is exactly what a later reader would pick up
  # (opencharly/opencharly#740). The names are unset first, so the arm observes THIS
  # call's scope and no earlier one.
  unset CLASS CLASS_DESC
  build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body7" "$tmp/ev7" || fail "mixed gitlink+file input must build"
  [ -z "${CLASS:-}" ] \
    || fail "build_body leaked CLASS into the caller's scope ('${CLASS}') — a function-local name must be declared local"
  [ -z "${CLASS_DESC:-}" ] \
    || fail "build_body leaked CLASS_DESC into the caller's scope ('${CLASS_DESC}') — a function-local name must be declared local"
  # The pin_map clause's NAMES are asserted too — the one part of the shape that
  # carries the paths, and the one the retired form's names had already lost.
  grep -qF 'pin_map entr(y|ies) (p1; 1 moved)' "$tmp/body7" || fail "the CURRENT producer summary must reach the body verbatim"
  grep -q '^\*\*1\*\* gitlink(s) and \*\*1\*\* non-gitlink changed path(s)' "$tmp/body7" \
    || fail "mixed body must separate the gitlink count from the non-gitlink count"
  grep -qE '^  p5  [0-9a-f]{12}  \(file\)$' "$tmp/body7" || fail "a non-gitlink path must render a (file) row"
  grep -qE '^  p5  [0-9a-f]{12}  \(file\)  [!=]$' "$tmp/body7" && fail "a non-gitlink path must NOT carry a mismatch flag"
  grep -qE '^  p1  [0-9a-f]{12}  ' "$tmp/body7" || fail "mixed body must still render the gitlink row"
  grep -q 'Change class:\*\* gitlink sync + 1 non-gitlink file change' "$tmp/body7" \
    || fail "mixed body must derive a non-gitlink-only change class from the split"
  grep -q 'Change class:\*\* gitlink-only' "$tmp/body7" && fail "mixed body must NOT claim gitlink-only"

  # THE REMOVED PATH — a diff that DELETES a pin. The body must NAME it, must NOT
  # compare it against a remote (it carries no staged pin to compare), and must not
  # count it as a moved gitlink: a removal is not a divergence and not a move.
  #
  # Its own fixture repo, because the state that matters is a path in HEAD and NOT in
  # the index — and this repo's index is the fleet fixture's. The remote is the local
  # repo the fleet arm built, so the arm never touches the network.
  remroot="$tmp/rem"
  mkdir -p "$remroot"
  git -C "$remroot" init -q
  git -C "$remroot" config user.email t@t; git -C "$remroot" config user.name t
  printf '[submodule "p1"]\n\tpath = p1\n\turl = %s\n[submodule "p9"]\n\tpath = p9\n\turl = %s\n' \
    "$tmp/remote-src" "$tmp/remote-src" > "$remroot/.gitmodules"
  git -C "$remroot" add .gitmodules
  git -C "$remroot" update-index --add --cacheinfo "160000,${RHEAD},p9"
  git -C "$remroot" commit -qm "record p9"
  # This diff DELETES p9 (it leaves the index) and MOVES p1 (it enters the index).
  git -C "$remroot" update-index --force-remove p9
  git -C "$remroot" update-index --add --cacheinfo "160000,${RHEAD},p1"
  { echo p1; echo p9; } > "$moved"
  build_body "$remroot" "$moved" "$producer" "$pinlog" "$tmp/body8" "$tmp/ev8" \
    || fail "a diff that removes a pin must build"
  grep -qE '^  p9  \(removed\)$' "$tmp/body8" || fail "a REMOVED path must render a (removed) row naming it"
  grep -qE '^  p9  [^ ]+  [^ ]+  [!=]$' "$tmp/body8" \
    && fail "a REMOVED path must NOT render a comparison row — it carries no staged pin to compare"
  grep -qE '^  p1  [0-9a-f]{12}  [0-9a-f]{12}  =$' "$tmp/body8" \
    || fail "a moved pin must still render its comparison row beside a removed one"
  grep -q '^\*\*1\*\* gitlink(s) moved, and \*\*1\*\* path(s) removed\.' "$tmp/body8" \
    || fail "the summary must count the removal apart from the moved pins (it must not call a deletion a move)"
  grep -q 'Change class:\*\* gitlink sync + 1 path removal(s)' "$tmp/body8" \
    || fail "the change class must name the removal"
  grep -q 'each removed path with the fact that this diff deletes it' "$tmp/body8" \
    || fail "the changed-path section must name the removed shape"

  # THE ACCEPTANCE SURFACE. AGENTS.md requires the body to carry `## Summary`,
  # `## How tested`, `## Rulebook compliance` and `## Change classification`, with the
  # italic trailer as the FINAL line; `marketplace/scripts/pr_body_lint.py` is that same
  # contract as a deterministic check. It FAILED this builder (12 findings, measured): the
  # heading read `## Harness rulebook compliance`, so `## Rulebook compliance` was "missing"
  # and every rule it must answer read as unanswered, and `## Change classification` carried
  # neither the verification gate nor the attribution tier. Assert the contract here.
  for want in "## Summary" "## How tested" "## Rulebook compliance" "## Change classification"; do
    grep -qxF "$want" "$tmp/body" || fail "body must carry the required heading '${want}'"
  done
  grep -qxF "### Plan conformance" "$tmp/body" \
    || fail "body must carry the R11 '### Plan conformance' block"
  grep -qF "No DESIGN-governed surface —" "$tmp/body" \
    || fail "the Plan conformance block must carry the no-DESIGN-surface line"
  grep -qxF "## Harness rulebook compliance" "$tmp/body" \
    && fail "the required heading is '## Rulebook compliance', never '## Harness rulebook compliance'"
  grep -q '^- \*\*Change class:\*\*' "$tmp/body" || fail "## Change classification must name the change class"
  grep -q '^- \*\*Verification gate:\*\*' "$tmp/body" || fail "## Change classification must name the verification gate"
  grep -q '^- \*\*Attribution tier:\*\*' "$tmp/body" || fail "## Change classification must name the attribution tier"
  # The tier line and the footer are ONE value, read from the trailer — never re-typed.
  grep -qF '**Attribution tier:** `fully tested and validated`' "$tmp/body" \
    || fail "the attribution tier must be read back from the Assisted-by trailer"
  tail -n 1 "$tmp/body" | grep -qE '^\*Assisted-by: .+ \(fully tested and validated\)\*$' \
    || fail "the italic Assisted-by trailer must be the FINAL line"

  # Rule 7's two-line footer: the `Agent:` line is present AND is the line DIRECTLY above the
  # trailer. Both halves are asserted — presence alone would pass a body that put the line
  # anywhere, and the adjacency is the part the body linter actually enforces
  # (`pr_body_lint.py`: "the `Agent:` line must directly precede the Assisted-by trailer").
  tail -n 2 "$tmp/body" | head -n 1 | grep -qxF '*Agent: `self-test-slug` · Self-test session `00000000-0000-0000-0000-000000000000`*' \
    || fail "the rule-7 Agent: line must directly precede the Assisted-by trailer"

  # Every ground-truth rule R0–R12 has its own `## Rulebook compliance` row. The org body
  # linter (`pr_body_lint.py`, default `--rules R0..R12`) and the validator's A1 both demand a
  # line per rule, and a renumbering that leaves a number with no row (the old R4 → R3 left R4
  # empty, opencharly/opencharly#448) must fail here rather than in a nightly wave PR.
  for r in R0 R1 R2 R3 R4 R5 R6 R7 R8 R9 R10 R11 R12; do
    grep -qE "^- \*\*${r} " "$tmp/body" || fail "the Rulebook compliance section has no ${r} row"
  done

  # ...and the rendered body must carry EXACTLY ONE literal `Assisted-by:` — the trailer
  # itself. The constructor the owning skill names as canonical
  # (`marketplace/scripts/squash_body.py`) fails LOUD on prose containing an `Assisted-by:`
  # trailer ("squash prose must not contain an Assisted-by trailer"), and that module is where
  # the org defines the ONE trailer grammar — so a SECOND occurrence in the body, whose natural
  # home is the Attribution prose directly above the trailer, would make this builder's output
  # unacceptable to it. MEASURED, not imagined: the first cut of this change put exactly such a
  # line there and nothing in the suite noticed. This arm is what would have.
  ab_count=$(grep -c 'Assisted-by:' "$tmp/body" || true)
  [ "$ab_count" -eq 1 ] \
    || fail "the rendered body must carry exactly one literal 'Assisted-by:' (the trailer); found ${ab_count}"

  # ...and an UNSET FF_AGENT must fail LOUD rather than emit a body with no Agent: line —
  # the exact defect this builder shipped (#395): #392's body carried the line only because
  # it was inserted by hand. A subshell with an explicit `unset`, so the arm cannot inherit
  # the export above.
  ( unset FF_AGENT; build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body8" "$tmp/ev8" ) 2>"$tmp/err8" \
    && fail "an unset FF_AGENT must fail loud, not emit a body with no Agent: line"
  grep -q 'FF_AGENT' "$tmp/err8" || fail "the Agent: guard must name the missing variable, on stderr"

  # ...and the Agent: line TRACKS its variable — not a literal that happens to match the
  # fixture (without this arm a hard-coded slug line passes every assertion above).
  ( FF_AGENT='`other-slug` · Self-test session `11111111-1111-1111-1111-111111111111`' \
      build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body9" "$tmp/ev9" )
  tail -n 2 "$tmp/body9" | head -n 1 | grep -qxF '*Agent: `other-slug` · Self-test session `11111111-1111-1111-1111-111111111111`*' \
    || fail "the Agent: line must track FF_AGENT, not a fixed literal"

  # The tier guard fails LOUD, before writing anything: a body whose tier line silently read
  # empty would be an attribution claim with nothing behind it. (A subshell, so the fixture
  # value cannot leak into the arms that follow.)
  ( FF_ASSISTED_BY="No Tier Harness" build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body5" "$tmp/ev5" ) 2>"$tmp/err5" \
    && fail "a trailer with no (tier) must fail loud, not emit a body with an empty tier"
  grep -q 'confidence tier' "$tmp/err5" || fail "the tier guard must say what is missing, on stderr"

  # ...and the tier line TRACKS the trailer — it is not a literal that happens to match the
  # fixture. A second run with a DIFFERENT tier must report THAT tier (without this arm a
  # hard-coded `fully tested and validated` passes every assertion above, since that is the
  # fixture's own tier — measured: the first version of this arm did not discriminate).
  ( FF_ASSISTED_BY="Self-test Harness Fixture (documentation reviewed)" \
      build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body6" "$tmp/ev6" )
  grep -qF '**Attribution tier:** `documentation reviewed`' "$tmp/body6" \
    || fail "the tier line must track the trailer's tier, not a fixed literal"

  # The HARD GUARD: a body over the cap must FAIL LOUD (never silently pass).
  # The smaller cap lives in a SUBSHELL: a variable assignment in front of a shell
  # FUNCTION outlives the call in bash, and a cap of 100 that leaked into the
  # fixtures below would decide their fate instead of the platform's cap.
  ( GITHUB_BODY_MAX=100 build_body "$tmp" "$moved" "$producer" "$pinlog" "$tmp/body3" "$tmp/ev3" 2>"$tmp/err" ) \
    && fail "over-cap body must trip the hard guard (non-zero)"
  grep -q '> 100 GitHub cap' "$tmp/err" || fail "guard must name the offending size/cap on stderr"

  # A FAILING evidence builder must fail the build LOUD. This arm is the one that makes
  # the guard above a claim rather than a hope: the self-test calls `build_body … ||
  # fail "…"`, and in that position bash disables `errexit` for the WHOLE function body,
  # so a dependency that fails inside the builder used to be SWALLOWED — the body
  # rendered with an empty evidence table, and the arm went on to assert against a
  # degraded body (opencharly/opencharly#679). The builder now checks the dependency's
  # status itself, so the live path and every arm behave identically.
  #
  # The dependency is broken WITHOUT touching the tree: the pin-check log is the
  # evidence builder's own input, and it `cat`s that log, so a MISSING one makes it
  # exit non-zero.
  ( build_body "$tmp" "$moved" "$producer" "$tmp/no-such-pin-check-log" "$tmp/body10" "$tmp/ev10" ) 2>"$tmp/err10" \
    && fail "a failing evidence builder must fail loud, not render a body with an empty evidence table"
  grep -q 'the evidence builder failed' "$tmp/err10" || fail "the evidence-builder guard must name the cause, on stderr"

  # The EMPTY `.gitmodules`: `grep -c` exits 1 when it matches NOTHING, and under
  # `set -e` that aborted the run BEFORE the floor guard could explain the
  # situation — the count of a file with no submodule entry is 0, and the GUARD is
  # what should judge that. This arm proves the count reaches 0 instead of
  # aborting, and that the guard's own message is the thing the reader sees.
  : > "$tmp/gitmodules-empty"
  ZERO_FLEET="$(fleet_count "$tmp/gitmodules-empty")" \
    || fail "the fleet count must not abort on a .gitmodules with no submodule entry"
  [ "$ZERO_FLEET" = "0" ] || fail "an empty .gitmodules must count as 0, not $ZERO_FLEET"
  ( fleet_floor_guard "$tmp/gitmodules-empty" "$ZERO_FLEET" 100 ) 2>"$tmp/err-fleet" \
    && fail "a fleet below the floor must trip the floor guard (non-zero)"
  grep -q 'below the fleet-scale floor' "$tmp/err-fleet" \
    || fail "the floor guard must name the floor, on stderr"

  echo "ff-body: self-test OK (fleet-scale BODY — the umbrella's live submodule count, read from .gitmodules — carries the COMPLETE compact evidence table — every path named, no elision — and stays under the ${PR_BODY_CAP_BYTES}-byte cap; the caller's evidence file keeps a convenience copy; neither names a CI run artifact; small input names its paths with no elision; the producer excerpt is verbatim for BOTH the historical per-pin form and the CURRENT summary shape (pinned N pin_map entr(y|ies) (…; P moved) after rolling R leaf submodule(s) to their default-branch HEAD (RM moved) and advancing A leaf pin(s) in the index (AM moved); T pin(s) moved); the body carries the four required sections, the Change classification's change class + verification gate + attribution tier, and rule 7's two-line footer — the Agent: line directly above the italic Assisted-by trailer as the FINAL line, and exactly ONE literal 'Assisted-by:' in the body so squash_body.py's prose contract holds; an unset FF_AGENT fails loud, and the Agent: line is shown to TRACK its variable rather than a literal; a trailer with no (tier) fails loud; over-cap trips the hard guard; a .gitmodules with no submodule entry counts as 0 and reaches the floor guard's own message instead of aborting on grep's exit status)"
  exit 0
fi

build_body "${1:?usage: ff-body.sh <root> <moved-file> <producer-log> <pin-check-log> <out-body> <out-evidence>}" \
  "${2:?moved-file}" "${3:?producer-log}" "${4:?pin-check-log}" "${5:?out-body}" "${6:?out-evidence}"
