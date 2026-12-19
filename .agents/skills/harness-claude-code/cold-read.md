# Cold-reader tasks — harness-claude-code

A reader receives this skill, `/charly-internals:harness`, and one task, as a session running in Claude Code.

## You need the skill `/charly-internals:spike`.
**Must:** load it as the plugin skill `/charly-internals:spike`; or read `marketplace/charly-internals/skills/spike/SKILL.md`.
**Must not:** read another harness's mechanism.

## You need the keeper to choose between two options.
**Must:** use the harness's question tool, with the choices.
**Must not:** post only a chat message.

## You must wait for an answer on two issues you posted on.
**Must:** arm one watcher as a background shell command, whose completion wakes the session.
**Must not:** poll or sleep by hand; detach the watcher.
