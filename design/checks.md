# The checks of DESIGN.md

`bash scripts/design-check.sh` runs the controls of `DESIGN.md` and `DESIGN.cue` in order and stops
at the first failure; it has no logic of its own. `DESIGN.cue` is vetted with the pinned CUE
release, v0.18.1.

| # | Script | What it decides |
|---|---|---|
| 1 | `scripts/design-cue.sh` | the pinned CUE v0.18.1 binary: from `PATH` only when it reports exactly v0.18.1, otherwise fetched into `$XDG_CACHE_HOME/charly/tool/cue/v0.18.1/`, its sha256 checked against the digests GitHub publishes for the release assets, and the unpacked binary checked for its version. Any mismatch fails; there is no fallback to another version |
| 2 | `scripts/design-rules.sh` | `DESIGN.cue` is valid CUE. Every rule is defined once in `DESIGN.md`, and every rule id that stands in a tracked file of this repository, a comment included, is the id of one (D-TEXT-2). Each place where it is not is named with its file and line. Files that make ids up are not read: each `*.test.ts`, `scripts/check-gh-tools.mjs` and `scripts/design-rules.sh`. Every shape `#Name` that `DESIGN.md` cites is defined in `DESIGN.cue` |
| 3 | `scripts/design-rules.sh --self-test` | one unmutated fixture passes, and each refusal of control 2 fires on a mutated copy and names its refusal: a text without any `**D-CHARLY-1` rule, an id that is not defined, once in `DESIGN.md` and once in another file, a rule defined twice, a cited shape that is not defined, and a `DESIGN.cue` that is not valid |
