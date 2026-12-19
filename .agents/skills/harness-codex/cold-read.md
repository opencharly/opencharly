# Cold-reader tasks — harness-codex

A reader receives this skill, `/charly-internals:harness`, and one task, as a session running in Codex.

## You need the skill `/charly-internals:spike`.
**Must:** read `marketplace/charly-internals/skills/spike/SKILL.md`.
**Must not:** use a plugin command.

## You need the keeper to choose between two options.
**Must:** Codex has no question tool; post an `ASK --to keeper` on the issue with the choices and your recommendation.
**Must not:** claim a question tool.

## You are about to end your turn.
**Must:** Codex has no stop control; run `node scripts/gh/cli.ts session stop --agent <slug>` first.
**Must not:** end the turn without it.
