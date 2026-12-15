---
name: openai-dot
description: |-
  Topic skill for choosing and proving a Charly execution venue when working from an OpenAI Dot managed cloud computer. Distinguish local smoke evidence from checks that need an authorized compatible host.
---

# openai-dot — choose a venue that can prove the work

## When to load

Load when an OpenAI Dot is the starting venue for a Charly task and you must choose where a
command or its proof runs. This is venue guidance for a supported harness, not a harness adapter.

## Rules that never bend

1. **When selecting a venue,** identify the actual computer, the project or artifact available
   there, and the requested proof. **Done when** you can name the target and the access it has;
   a connected computer and an authenticated GitHub connector need not share a shell login.
2. **When a runtime is required,** check that its backend can perform the operation, not just
   that Doctor or a binary lists it. **Done when** the corresponding live operation works or
   the missing host facility is explicit; a client on PATH does not make its daemon usable.
3. **When only an OCI artifact smoke check works,** name exactly what was built and run, including
   any base substitution. **Done when** the result is reported as smoke evidence and every
   unexercised build, deploy or check-bed step remains unproved.
4. **When an isolated room needs external data,** use a permitted host fetch and give the room
   only the verified input it needs. **Done when** it can read the pinned bytes without
   receiving host credentials, an unrestricted request relay, or an accidental network grant.
5. **When the required proof needs facilities the venue cannot grant,** move the proof to an
   authorized compatible host or CI. **Done when** the released path is exercised there or the
   missing proof is called out; don't substitute a weaker result for the required check.
6. **When you author a HOP message, a description or a commit,** record the model that wrote it.
   **Done when** `--model` names the exact model the Dot exposes for this contribution, or, only
   if it exposes none, the registered `OpenAI (model not disclosed)`; never a model guessed
   from the product, the account's default or the routing.

## The procedure

1. **Separate access from capability.** Use the [computer and app guidance](https://learn.chatgpt.com/docs/dots/computers-and-apps)
   to choose the managed computer, an authorized desktop, or an available connector. For repository
   work that needs the shell, verify the shell's account separately; don't move a token between
   venues. Leave device authentication with the account holder. A command reached through a
   connected desktop runs on that desktop, not through cloud SSH. Check its active command
   permissions as well as the machine's features. If a necessary operation requires approval, use
   the platform's scoped approval route rather than treating a connection as unrestricted access.
2. **Classify the proof before running it.** Run `charly doctor` for host facts, then consult
   the gate for the change in `/charly-check:check`. If a daemon, VM venue, or device is required,
   confirm that the actual backend can start and perform the requested operation. If the
   launcher stops at a denied socket, missing device, unavailable cgroup or identity mapping,
   report that boundary and change venue rather than repeatedly installing clients.
3. **Report each stage separately.** In the project, `charly box validate` checks authoring;
   record its result separately from `charly box generate <box>`, which only emits build input.
   If a stage did not run, mark it untested; do not infer a validation result from generation.
   Neither command builds or deploys a room. If the authorized host can unpack a verified, architecture-matched OCI artifact and
   run a bounded shell assertion in an isolated root, record its digest, exact command, output
   and exit status using `/charly-internals:evidence`. For an approved desktop spike, use a
   disposable workspace or store, an isolated network and a read-only root. Mount only declared
   fixture inputs and an explicit scratch output, verify teardown, and leave the keeper's
   runtime store alone. A Bubblewrap assertion is not a native Charly deployment or gate; use `/charly-internals:bed-runs` on a capable venue for the complete check.
4. **Keep network boundaries meaningful.** For permitted external inputs, verify the downloaded
   bytes on the fetching side and mount just the input read-only. Report shared networking
   separately from an isolated room; reaching a proxy through the executor does not prove that
   the room has isolated egress. For Charly's network policy, follow `/charly-internals:egress`.
5. **Keep HOP on its own surface.** Use `/charly-internals:coordination` for ownership, messages
   and wake handling. Verify that a watch wakes the intended session; a connected computer or a
   process that writes stdout is not evidence that a different session will wake. Pass
   `--model` as rule 6 says, once: `AGENTS.md`, "Charly's profile", holds the registered form.

## Prove parity across two venues

1. **Match inputs, not versions.** Verify the digest of the same released executable and
   plugin bundle on both venues. Record which provider actually served each command; a
   source-built fallback is a different case. Reuse the same fixture bytes, architecture
   and immutable OCI base. Use independent scratch stores. Preserve non-secret runtime
   inputs required by the supported backend, such as the local user identity and runtime
   directory; do not copy credentials or reuse an ambient daemon for a clean test.
2. **Measure the same stages.** Pair valid and invalid authoring, generated recipes,
   configured metadata, and a deterministic host task. Compare exact outputs where stable;
   if a generated CalVer or scratch path varies, name the exact field you normalize and
   retain the raw evidence. Separately prove the built OCI manifest, config and layers,
   engine start, live exec and logs, the applicable Charly check, and teardown. A configured
   box inspection is not OCI inspection; a successful deploy registration is not a running
   workload. One room's smoke result is not concurrent isolation or cleanup evidence.
3. **Record where parity stops.** Label each paired stage matched, mismatched, blocked, or
   untested; keep hardware-specific exclusions separate from runtime gaps. A plugin's
   named Unix listener, an engine's management socket, a user's service bus, and a room's
   private network are separate boundaries. Test the one the operation needs. A verified
   patch on one venue or a successful unpack does not make the other venue pass. Use the
   authorized compatible venue for the missing proof; do not widen permissions or bypass
   a failed isolation or provider boundary to produce a matching result.

## When it goes wrong

| Symptom | Cause to check | The one action |
| --- | --- | --- |
| Doctor lists an engine but its daemon will not start | Discovery found the client rather than a working runtime | Route the runtime proof to a compatible host. |
| An OCI shell assertion prints the expected marker but a check bed never deploys | The assertion did not cover build or deployment | Report it as artifact smoke and run the actual gate on a capable venue. |
| A private room cannot fetch a public input | The room has no approved egress | Fetch the approved input on an authorized host and mount only the verified file read-only. |
| A GitHub connector writes comments but desktop Git authentication fails | Connector permission and shell login are distinct | Verify the shell's signed-in account on the authorized computer. |
| The connected desktop lists an engine but the command cannot access its socket or write | Machine capabilities differ from the active command permissions | Use only a permitted, scoped fixture and prove what actually starts. |
| A watch job exits with text and nothing resumes | The intended session has no supported wake route for that job | Use the supported watcher for that session under the coordination skill. |

## References

- Step 1: [OpenAI's computers and apps guide](https://learn.chatgpt.com/docs/dots/computers-and-apps) for venue access.
- Steps 2–3: `/charly-check:check`, `/charly-internals:bed-runs`, and `/charly-internals:evidence` for proof.
- Step 4: `/charly-internals:egress` for Charly's network policy.
- Step 5: `/charly-internals:coordination` for HOP obligations and watches.
