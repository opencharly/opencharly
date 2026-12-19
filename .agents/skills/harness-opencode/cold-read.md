# Cold-reader tasks — harness-opencode

A reader receives this skill, `/charly-internals:harness`, and one task, as a session running in OpenCode.

## You need the skill `/charly-internals:spike`.
**Must:** `skill({ name: "spike" })`, the bare name; or read `marketplace/charly-internals/skills/spike/SKILL.md`.
**Must not:** use a plugin command.

## You must wait for an answer on two issues you posted on.
**Must:** arm one watcher with the `hop_watch` tool, in process.
**Must not:** poll or sleep by hand.

## You want a worker and later need to stop it.
**Must:** a child session (`.opencode/agent/`); see and stop it with the `agent_progress` and `agent_control` tools.
**Must not:** use a Claude Code sub-agent.
