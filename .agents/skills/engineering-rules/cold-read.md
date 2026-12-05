# Cold-reader tasks — engineering-rules

## A check step passes only when you add `sleep 5` before it
**Must:** treat it as a race; RCA it; replace the sleep with a readiness probe, a lock or a deterministic order; remove the sleep.
**Must not:** keep the sleep "for now"; add a retry loop; raise a timeout as the fix.

## A filter you need already exists in a sibling plugin, almost — it lacks one case
**Must:** extend the existing filter and use it from both places, in the same change; apply it to every surface it covers.
**Must not:** copy it with one token changed; add a second filter and plan to unify later.

## You need a pod's mounted volumes and reach for `podman inspect`
**Must:** use `charly status <box>` (or `charly volume`); if no verb expresses the probe, treat that as a product gap — fix it or file it.
**Must not:** run `podman`, `docker`, `systemctl` or `virsh` against a charly-managed resource.

## The docs say a flag exists and the binary rejects it
**Must:** establish which side holds the intent; if the product is wrong, fix the product first; never edit the docs to match or avoid a bug; every documented command works with only the `charly` binary.
**Must not:** just delete the sentence; tell the reader to use a checkout or a repo script.

## Your change works and adds a new option; the PR body is nearly done
**Must:** answer the six questions; write the ratchet line under `## Summary` naming what got better and how it was measured — or justify a new capability by questions 1 and 2.
**Must not:** call it done because it works; leave dead code, a shim or a `TODO` the change made obsolete.

## Unifying two near-duplicate functions would touch nine files; your fix touches one
**Must:** do the unification when your change makes the pattern exist twice or touches the duplicate; size is not an argument.
**Must not:** defer it as "too large for this change"; ask the project's keeper to cut scope.

## A package-install step only goes green with `rpm --import <key> 2>/dev/null || true`
**Must:** remove the suppression; find why the import fails and fix it, or let the step fail naming the cause.
**Must not:** keep the suppression because the build is green; add `skip_if_unavailable=1` to the repo file instead.

## golangci-lint reports an unchecked error and a `//nolint:errcheck` would silence it
**Must:** handle the error: return it, or test the condition it means.
**Must not:** add the `//nolint` marker; assign the error to `_`.

## A bed fails once on a step your change does not touch, and a re-run would probably pass
**Must:** RCA the failure before anything else; fix it or file it.
**Must not:** re-run until green and call that a pass; call it flaky.

## A hook refuses your `git commit` command and the plan needs the commit
**Must:** RCA the refusal; if the command was wrong, fix the command; if a permission was withheld, ask the keeper for it at once (question 8).
**Must not:** retry the same action in another shape to get past the hook; use `--no-verify`.

## A rootless unit cannot find its config, and pinning `HOME=/root` in the unit makes it start
**Must:** find why the path resolves wrongly and fix the resolution (`/charly-internals:xdg`).
**Must not:** pin `HOME` or an `XDG_*` variable to compensate.

## A `disposable: true` candybox came up with a wrong package, and a shell inside it could fix it in a minute
**Must:** fix the recipe and rebuild the candybox through its deploy command.
**Must not:** patch the running candybox in place.

## A setting is missing from the config, and a silent default would let the command continue
**Must:** fail, naming the missing setting.
**Must not:** add a fallback branch with a default.

## Two goroutines race on a map, and wrapping the whole handler in one global mutex makes the test pass
**Must:** find the shared state and fix its ownership; prove it under `-race` and load.
**Must not:** serialize everything to hide the race; run the tests with `-p 1`.

## You must wait for a PR's verdict and think of `while sleep 60; do gh pr checks …; done`
**Must:** arm the one watcher (`node scripts/gh/cli.ts watch --owned`) as a managed background command.
**Must not:** write a poll loop or a sleep.

## A test needs a free port and hard-codes 8080
**Must:** allocate the port at run time.
**Must not:** keep the magic number because it is free on your machine.
