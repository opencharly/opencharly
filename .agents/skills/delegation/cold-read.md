# Cold-reader tasks — delegation

## Four independent cutovers of the plan remain, each with its own issue and repository
**Must:** hand each cutover to its own worker, one task each, each in its own worktree, with a complete brief; keep orchestrating, integrating and landing.
**Must not:** hand one worker a queue of tasks; delegate work that needs your judgment at each step.

## You are about to brief a worker to "run the repo's deploy.yml gate and paste it"
**Must:** replace the file name with its discovery command (list the repo's current workflows from upstream); verify the brief's premise against upstream before dispatch.
**Must not:** bake a workflow name, pin, tag or issue number into the brief.

## A worker has been re-briefed twice on one task and has pushed nothing
**Must:** stop it by its id and start a fresh worker with a clean brief; carry its findings over from durable notes.
**Must not:** send a third correction; judge it by turn count or idle notices alone.

## A worker reports "the move is additive, no callers affected" and proposes skipping the bed
**Must:** re-derive that claim yourself — grep the callers, read the named lines, run the bed for a behavioural claim — and record the check; require verbatim output.
**Must not:** accept the report as fact; let the worker change scope.

## A team worker finished its change; who pushes and opens the pull request?
**Must:** the orchestrator: it validates the change and the body, pushes once, reads the verdict in full; the worker commits in its worktree and hands it back.
**Must not:** let the worker push, open the PR or comment on threads; have the author validate its own work.

## A worker's PR merged an hour ago and the worker still shows as idle
**Must:** stop it by its id; start a fresh worker for any new task.
**Must not:** hand it a different task; leave it running.

## One change repeats across forty repos and the fan-out is about to start
**Must:** land ONE canary leg first — a repo of the SAME change class as the legs, through its whole lifecycle to a `charly/pr-validator` PASS with no BLOCK round — then cite its PR and tag in every later brief, take the body that produced its PASS as the template, and open the legs in small stages, each carried to a terminal verdict with its findings fixed before the next stage opens, never holding more than five pull requests open at once.
**Must not:** fan out before any single repo passed; reuse a body proven for a different change class; open forty PRs at once and leave them unrepaired; hold more than five open pull requests at once; dispatch a worker to a mass change when it cannot yet produce a PR the validator passes cleanly.
