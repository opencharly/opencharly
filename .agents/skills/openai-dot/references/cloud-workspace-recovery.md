# Recover a Dot cloud workspace

## Before yielding

- **When** a Charly step leaves code, build evidence, or an artifact exclusively in cloud scratch.
- **Do** keep authorized code and its exact commit in the project repository, and user deliverables in Library or their requested destination. Record the test command, result, input identity, and next command in the owning issue or PR when shareable, or in your private resume record for unpublished work. Treat local worktrees and build cache as reconstructible. Do not copy credentials or unrelated data.
- **Done when** the next turn can find and verify the exact checkpoint without relying on the running computer.

## After reconnecting

- Compare kernel boot identity and the exact working-tree or artifact digest with the checkpoint. For Git, record `git rev-parse HEAD HEAD^{tree}` and check `git status --porcelain`; a matching commit does not include uncommitted changes. Compare a file's SHA-256 or an OCI artifact's manifest digest, not a mutable name. Same-boot reattachment can preserve files, including temporary files; matching markers alone do not prove a test or a complete tree survived. A changed boot identity establishes a new kernel, not why it started or which bytes survived. Older workspace contents can survive while newer writes are absent.
- If content differs or evidence is lost, recover the pinned input and rerun the missing smoke tests and whatever the actual change gate requires. Report the exact recovered revision, what was missing, and what the rerun proved. If the exact checkpoint cannot be recovered, state what is missing and do not reuse prior gate evidence on a different tree.

## Check availability without changing it

Use the passive environment status check; do not attach merely to check uptime. An offline observation without a reported reason is not proof of suspension or stop. On an offline-to-online transition, report only the observed bounds; polling can miss short transitions. Recover work only when needed. [OpenAI's snapshot guidance](https://learn.chatgpt.com/docs/enterprise/dots-security#a-familiar-cloud-environment) documents possible snapshot preservation, not the capture interval or a guarantee for the latest writes.

## Check user services on managed cloud

Do not infer a service manager from the presence of the `systemctl` binary. Check whether `systemctl --user is-system-running` reports `offline`. Test a short transient service with `systemd-run --user --wait --collect --pipe /usr/bin/true` only when service startup is in scope. Use a disposable absolute `XDG_RUNTIME_DIR` with mode 0700 to separate writable runtime storage from bus availability. A static `systemd-analyze --user verify <unit-file>` pass proves unit validity, not startup. With a writable scratch runtime, a valid unit can pass verification and an invalid executable is rejected even when the live user bus returns `Operation not permitted`.

If the bus is unavailable or refused, stop that launch path. Do not prescribe enabling units or lingering on this host. For a service needed only while doing active work, use its regular foreground command or an approved foreground supervisor with no control listener. Check a real readiness signal, successful or failed exit, any claimed restart, and explicit cleanup. The supervisor itself provides no background wake or restart across a new kernel. A separate authorized wake can start a new supervisor and restore a verified checkpoint in fresh scratch. Treat that as recovery after the wake, not boot-time startup or service continuity between wakes.
