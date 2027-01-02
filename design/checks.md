# The checks of DESIGN.md

`bash scripts/design-check.sh` runs the controls of `DESIGN.md` and `DESIGN.cue` in order and stops
at the first failure; it has no logic of its own. `DESIGN.cue` is vetted with the pinned CUE
release, v0.18.1.

| # | Script | What it decides |
|---|---|---|
| 1 | `scripts/design-cue.sh` | the pinned CUE v0.18.1 binary: from `PATH` only when it reports exactly v0.18.1, otherwise fetched into `$XDG_CACHE_HOME/charly/tool/cue/v0.18.1/`, its sha256 checked against the digests GitHub publishes for the release assets, and the unpacked binary checked for its version. Any mismatch fails; there is no fallback to another version |
| 2 | `scripts/design-rules.sh` | `DESIGN.cue` is valid CUE. Every rule id that `DESIGN.md` or `DESIGN.cue` cites exists, and every rule is defined once (D-TEXT-2). Every shape `#Name` that `DESIGN.md` cites is defined in `DESIGN.cue` |
| 3 | `scripts/design-rules.sh --self-test` | one unmutated fixture passes, and each refusal of control 2 fires on a mutated copy and names its refusal: a text without any `**D-CHARLY-1` rule, a cited id that is not defined, a rule defined twice, a cited shape that is not defined, and a `DESIGN.cue` that is not valid |

Two things are checked elsewhere. Every example of the text is run with the plugins it names (D-TEXT-3), by the
tests of charly and its plugins. That core names no word is a check of core's own repository (D-CHARLY-1).

`design/former/` holds the design for the repositories that have no `cue.mod/` yet. No control reads it, and it is
deleted with the last of them.
