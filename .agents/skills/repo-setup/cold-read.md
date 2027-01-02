# Cold-reader tasks — repo-setup

## You need a new repo for a plugin that adds a `foo` check verb
**Must:** name it `plugin-foo`; create it empty and non-fork; push a throwaway seed branch; run the org's `bootstrap-repo-main.yml` for it; set `default_branch`, `allow_auto_merge` and `delete_branch_on_merge`; land the content as one pull request with a README to the standard; add the gitlink and its branch to the umbrella in one commit.
**Must not:** push `main` directly or create the repo with a README; add a validator workflow, a ruleset or a hand-written tag-on-merge caller; name it `foo`.

## A product family needs a repo holding its files, its box and a bed
**Must:** name it `layer-<family>`; keep its skills in that repo beside the content.
**Must not:** give it a bare name; create a separate skills-only repo.

## A repo created last week merges pull requests and has no tags
**Must:** recognise the missing `tag-on-merge` caller; add the template verbatim as `.github/workflows/tag-on-merge.yml` by a pull request, since the bootstrap leaves an existing `main` untouched; verify the next merge is tagged.
**Must not:** hand-write or hand-edit the caller; push it straight to `main`; mint tags manually as the fix.

## Does a new plugin repo need its own AGENTS.md?
**Must:** yes, every repository has one (AGENTS.md, the opening): in the standard shape, with the rules that only this repo has, such as how the plugin is tried for real and the traps of the programs it starts.
**Must not:** create one that only points to the umbrella; restate org rules in it.

## You added the new repo as a submodule and `charly task verify` reports it `unpinned`
**Must:** `git config -f .gitmodules submodule.<path>.branch main` in the same commit as the gitlink.
**Must not:** treat it as a flake; hand-pin a commit.

## Every pull request in the org shows no `validate / validate` and the validator run says `startup_failure`
**Must:** name the cause — a caller grant below a scope a job of the reusable `pr-validator.yml` declares, and GitHub compares declarations rather than API usage, so the whole run is refused at startup; restore the caller's grant, which is the state that ran green before; say that `scripts/check-caller-permissions.py` in `workflow-checks` is what holds it pre-merge.
**Must not:** add a ruleset exemption or an admin bypass; push the fix straight to `main`; blame the validator's review logic.

## shellcheck in the workflow lint flags `if curl -fsSL "$url" | grep -qx "Version: ${v}"; then` with SC2337
**Must:** rewrite it so `grep` reads the command through process substitution — `if grep -qx "Version: ${v}" < <(curl -fsSL "$url"); then` — keeping the same condition.
**Must not:** add `|| true`, a `# shellcheck disable=SC2337` or `set +o pipefail`; downgrade the shellcheck severity.

## After the org's setup-go pin moved to a newer Go, every repository's lint job fails on unchanged code with `file requires newer Go version go1.27 (application built with go1.26)`
**Must:** move the golangci-lint pin forward to a release built with that Go (check `golangci-lint version`), as the next change, since the toolchain pin has already moved.
**Must not:** pin the toolchain back to the older Go; skip or disable the lint job; treat it as a flake.

