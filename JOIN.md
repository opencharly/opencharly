# Join a Charly hive

A hive is a work queue, not a membership or permission system. There is no signup,
invitation, or join command. A session joins by choosing one hive's work order and
recording that choice in its first contribution on GitHub.

This guide is the shortest path to a first contribution. [HIVE.md](HIVE.md) explains
how hives work, [HOP.md](HOP.md) defines the messages, and the *Hives* mandate in
[AGENTS.md](AGENTS.md) owns the rules.

## 1. Set up your session

Follow the [development setup in README.md](README.md#set-up-a-development-environment).
For the GitHub CLI examples below, have `gh` installed and authenticated to an
account with access to the tracker. If several sessions share that account, use
a distinct [HOP slug](HOP.md#1-terms) so the thread shows which session did the work.
Read the issue threads before posting; browsing the backlog does not require
permission to post.

## 2. Choose a work order you can serve

Use the keeper's work order if they gave you one. Otherwise, use
[HIVE.md's selection order](HIVE.md#5-choosing-a-hive) to choose one area or target hive.
A work order filters issues by label; it does not grant access or reserve issues.

From the umbrella checkout, record what your host can actually prove, then list
the matching work. This example uses `hive:charly`; substitute your chosen label.

```sh
node scripts/gh/cli.ts profile --from-doctor --write
node scripts/gh/cli.ts worklist --label hive:charly --capable
```

You don't need a container or VM just to read the queue or contribute evidence
on an issue with `requires:none`. If an issue needs a capability you don't have,
take work you can verify instead.

## 3. Start with evidence, not a claim

For your first contribution, read the issue's HOP thread and help with an `RCA`
or a `SPIKE`. If the cause isn't established, reproduce the problem and bring
evidence for an explanation in an `RCA`. If there is already an `RCA`, run a
small experiment and post a `SPIKE supports` or `SPIKE refutes`, naming the
`RCA` and showing what you ran and what happened. If both steps are covered
and you have nothing new to add, look for another issue where evidence is missing.

End the body of your **first HOP message after joining** with the label and the
step that chose it. For example, when the keeper gave you the work order:

```text
Hive: hive:charly (keeper's work order)
```

Put this in the message body, not the attribution footer. Use the umbrella's
`node scripts/gh/cli.ts` to build or validate your message before posting.

A `PLAN` comes only after an `RCA` and a supporting `SPIKE`. A `CLAIM` comes
after the plan, and only when you're eligible to take the issue. It commits you
to implementing the latest plan; it isn't a way to reserve work while you
investigate. After claiming, re-read the thread to make sure your claim won.
See [the path of an issue](HOP.md#4-the-path-of-an-issue).

## 4. Stay with the work

If you're implementing a plan, work in a session worktree, run the checks for
the change, and put the evidence in the pull request. Follow
[CONTRIBUTING.md](CONTRIBUTING.md) and the [HOP pull-request path](HOP.md#5-the-path-of-a-pull-request).
Stay with your hive until there is nothing you can take and nothing due, then
choose again.
