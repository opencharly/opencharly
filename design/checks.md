# The checks of DESIGN.md

`bash scripts/design-check.sh` runs the controls of `DESIGN.md` and `DESIGN.cue` in order and stops
at the first failure; it has no logic of its own. Both files are written under the pinned CUE
release, v0.18.1 (D-TEXT-3).

| # | Script | What it decides |
|---|---|---|
| 1 | `scripts/design-cue.sh` | the pinned CUE v0.18.1 binary: from `PATH` only when it reports exactly v0.18.1, otherwise fetched into `$XDG_CACHE_HOME/charly/tool/cue/v0.18.1/`, its sha256 checked against the digests GitHub publishes for the release assets, and the unpacked binary checked for its version. Any mismatch fails; there is no fallback to another version |
| 2 | `scripts/design-rules.sh` | the rules of the new text: every cited rule id exists and every rule is defined once; every ```yaml example fits `#Document` and every ```cue example fits `#Plugin`; `DESIGN.cue` names no definition or key after a word a plugin serves, beyond its own core vocabulary (D-CHARLY-3, D-CHARLY-4) |

The examples of the text also run live with the plugins they name (D-TEXT-3); that is done by the
tests of the contract and its plugins, not by the tests of core, and not by this gate.

The controls that served the previous text (consistency, ledger, citation, schema patterns,
contract method table) are no longer part of the gate.
