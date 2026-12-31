# The checks of DESIGN.md

`bash scripts/design-check.sh` runs the controls of `DESIGN.md` and `DESIGN.cue` in order and stops
at the first failure; it has no logic of its own. Both files are written under the pinned CUE
release, v0.18.1 (D-TEXT-3).

| # | Script | What it decides |
|---|---|---|
| 1 | `scripts/design-cue.sh` | the pinned CUE v0.18.1 binary: from `PATH` only when it reports exactly v0.18.1, otherwise fetched into `$XDG_CACHE_HOME/charly/tool/cue/v0.18.1/`, its sha256 checked against the digests GitHub publishes for the release assets, and the unpacked binary checked for its version. Any mismatch fails; there is no fallback to another version |
| 2 | `scripts/design-rules.sh` | the rules of the text: every cited rule id exists and every rule is defined once; every ```yaml example fits `#Document` and every ```cue example fits `#Plugin`, with `-c` (concrete), and a cue example starts with its `package` line; `DESIGN.cue` names no definition or key after a word a plugin serves (D-CHARLY-1, D-TEXT-4). The served words are derived from the plugin repositories the tree pins (`.gitmodules`: `plugin-<word>`), and the core names that may share one are the list `DESIGN.md` states in D-CHARLY-1 |
| 3 | `scripts/design-rules.sh --self-test` | one unmutated fixture passes, and each refusal of control 2 fires on a mutated copy and names its refusal: the `**D-CHARLY-1` form (isolated, no rule at all), a cited id that is not defined, a rule defined twice, a yaml example outside `#Document`, a cue example outside `#Plugin`, a cue example without a `package` line, a CamelCase definition and a snake_case key after a word a plugin serves (one-word and hyphenated), a key and a definition after a served word, a core name whose D-CHARLY-1 list is missing, a tree without `.gitmodules`, and a `.gitmodules` with no `plugin-<word>` entry |

The examples of the text also run live with the plugins they name (D-TEXT-3); that is done by the
tests of the contract and its plugins, not by the tests of core, and not by this gate.
