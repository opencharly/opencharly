# Cold-reader tasks — harness-dsh

A reader receives this skill, `/charly-internals:harness`, and one task, as a session running in the DeepSeek Harness (`dsh`).

## You need the skill `/charly-internals:spike`.
**Must:** take the catalog entry `spike` from the derived farm `.dsh/skills/`; or read `marketplace/charly-internals/skills/spike/SKILL.md`.
**Must not:** use a plugin command.

## A HOP message needs its footer's session id.
**Must:** it comes from `DSH_SESSION_ID`.
**Must not:** write it by hand.

## You are about to end your turn.
**Must:** the DeepSeek Harness has no stop control; run `node scripts/gh/cli.ts session stop --agent <slug>` first.
**Must not:** end the turn without it.
