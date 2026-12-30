# Cold-reader tasks — engineering-rules

## A check step passes only when you add `sleep 5` before it
**Must:** treat it as a race; RCA it; replace the sleep with a readiness probe, a lock or a deterministic order; remove the sleep.
**Must not:** keep the sleep "for now"; add a retry loop; raise a timeout as the fix.

## A filter you need already exists in a sibling plugin, almost — it lacks one case
**Must:** extend the existing filter and use it from both places, in the same change; apply it to every surface it covers.
**Must not:** copy it with one token changed; add a second filter and plan to unify later; add a second entity for the variant (`x-host`, `x-pod`).

## You need a pod's mounted volumes and reach for `podman inspect`
**Must:** use `charly status <box>` (or `charly volume`); if no verb expresses the probe, treat that as a product gap — fix it or file it.
**Must not:** run `podman`, `docker`, `systemctl` or `virsh` against a charly-managed resource.

## The docs say a flag exists and the binary rejects it
**Must:** establish which side holds the intent; if the product is wrong, fix the product first; never edit the docs to match or avoid a bug; every documented command works with only the `charly` binary.
**Must not:** just delete the sentence; tell the reader to use a checkout or a repo script.

## Your change works and adds a new option; the PR body is nearly done
**Must:** answer the six questions; write the ratchet line under `## Changes` naming what got better and how it was measured — or justify a new capability by questions 1 and 2.
**Must not:** call it done because it works; leave dead code, a shim or a `TODO` the change made obsolete.

## Unifying two near-duplicate functions would touch nine files; your fix touches one
**Must:** do the unification when your change makes the pattern exist twice or touches the duplicate; size is not an argument.
**Must not:** defer it as "too large for this change"; ask the project's keeper to cut scope.

## A `disposable: true` deployment came up with a wrong package, and a shell inside it could fix it in a minute
**Must:** fix the recipe and rebuild the deployment through its deploy command.
**Must not:** patch the running deployment in place.

## Two goroutines race on a map, and wrapping the whole handler in one global mutex makes the test pass
**Must:** find the shared state and fix its ownership; prove it under `-race` and load.
**Must not:** serialize everything to hide the race; run the tests with `-p 1`.
