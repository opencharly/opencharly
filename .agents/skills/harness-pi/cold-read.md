# Cold-reader tasks — harness-pi

A reader receives this skill, `/charly-internals:harness`, and one task, as a session running in pi.

## You need the skill `/charly-internals:spike`.
**Must:** the `charly_load_skills` tool, or the marketplace pi package.
**Must not:** use a plugin command.

## You need the keeper to choose between two options.
**Must:** use the `question` tool.
**Must not:** post only a chat message.

## You want a worker with fresh context.
**Must:** `node scripts/pi-worker.mjs --slug <slug> --parent <parent>`, which starts a fresh `pi -p` at the umbrella root.
**Must not:** start a bare `pi -p` and call it guaranteed.
