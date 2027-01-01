# The ONE watcher

A session is woken only when a background command finishes. So each wait is one finite run of
the watcher: it exits the moment GitHub carries anything new about what the session owns, or one
of HOP's timers comes due, and its exit is the wake.

## The watch set

HOP.md rule 11: every open issue and pull request you sent a message on, until it closes
(`posted`: a comment you posted, or the description you filed or opened), with the reasons that
add to it — an issue you own (`claimed`), a pull request you author (`pr`) and the open issues it
implements (`closes`), and every thread where an answer is outstanding: one you owe to an `ASK`,
`BLOCK` or `RELINQUISH` addressed `To:` you (`owed`), or one you await to your own `ASK` or `RELINQUISH`
(`awaited`). Closing answers no question: an issue or pull request closed or merged with an `ASK`
to or from you still open stays in the set, read from the closed threads that changed in the last 14
days (the gate's notice on a merged pull request excepted). `watch --owned` derives it again at
every arm, so the list follows the threads; `due` prints it, each item with its reasons. An empty
set is a wait only while your own `STATUS` says `available` (`announce`): the watch then ends when a
message is addressed to you, at a call for help you can answer, or with that `STATUS`. Otherwise `watch --owned` refuses it, and you take
the next item or are done. GitHub's
search index lags a thread created moments before, and a thread can become yours while you wait. So
before every poll the watch reads the threads that changed lately, and once an hour the whole set
again: an owned thread it lacks ends it as `JOINED`, and you need not re-arm for it beforehand. A
thread outside the set is never watched to see what happens: when you need its state, read it once
with `status <item>`. To read a thread in full, an issue's or a pull request's, read its description
and then its messages:

```sh
gh api repos/<owner>/<repo>/issues/<n> --jq .body
gh api --paginate repos/<owner>/<repo>/issues/<n>/comments --jq '.[].body'
```

## The loop

1. **Arm** before the wait, as the harness's managed background command — never `&`, `nohup`
   or `disown`: a detached process wakes no one. No `--events`: every event is the default.
2. **Wake**: the one output line names ONE change and carries that item's full state. Other
   items may need you at the same moment, so the wake is never the whole picture: run `due`.
3. **Act** — the table below — and answer on the thread.
4. **Re-arm in the same turn** with `--no-arm-wake`, so a state already reported does not wake
   you again — and **read the whole arm report it prints, every time**. Under `--no-arm-wake` an
   item that already needs you is reported ONLY there; the `NEEDS-YOU` line names each one. A
   pull request's own state — its verdict, merge state, checks, landing — needs you only when you
   author it; a HOP due needs you wherever it is addressed to you.

The armed record is the watcher's state, and every reader resolves ONE path to it: the user
runtime directory (`GH_WATCH_RUNTIME_DIR`, then `XDG_RUNTIME_DIR`, then `/run/user/<uid>`, then
the system temp dir). The two controls that ask whether anything owned is unwatched, `session
stop` and `due --check --agent <slug>` (the one the Watch rule names), read it through one check,
so they give one answer: an owned item no live watcher holds is `UNWATCHED`.

A session has one watcher. Arming it again ends the session's earlier one. When that one has not
exited after five seconds, the new watcher ends with 6 and its message gives the process id: stop
that process, and arm again. Never look for a watcher in the list of processes, because those of
other sessions look the same. A bed or a long command is not a watch item — it is its own managed
background job; a file, log or stream is the harness's monitor.

## What each wake drives

| Wake | The ONE action |
|---|---|
| `MERGED` | Proceed to close-out: close the issue |
| `CLOSED` (a pull request) | It did not land: find its successor |
| `CLOSED` (an issue) | It closed while watched: read its thread and merged pull request for the outcome or where the work went. An issue already closed at a re-arm stays watched for its open question and does not wake |
| `VERDICT … PASS` | Nothing to fix; keep watching until `MERGED` |
| `VERDICT … BLOCK` | Read the whole `BLOCK` and the thread; RCA; dispose of every finding in one fix round and `ANSWER` it (`/charly-internals:git-workflow`, verdicts, "A fix round") |
| `VERDICT … INCONCLUSIVE` | No code finding: read the gate's `RCA` notice and classify its cause (`/charly-internals:git-workflow`, verdicts) |
| `VERDICT … UNJUDGED` | No verdict: the keeper's approval of the head is awaited, or the keeper refused the head, or a job failed before the model. Read the run (`/charly-internals:git-workflow`, verdicts) |
| `MERGE … BEHIND` | With a merge queue, nothing: the queue merges it. Without one, take the base in as ONE local act: merge, re-gate, re-key the description, push once |
| `MERGE … DIRTY` | It conflicts: take the base in by the same local act, and resolve the conflict in it |
| `MERGE … auto-merge DISARMED` | Read the pull request and its checks: something removed the arm |
| `CHECKS` | Read the failing run in full; fix it, or RCA it if it is not your change's |
| `ASK` | Answer it within Time — `ANSWER --to <asker>`, or the verb it calls for |
| `RELINQUISH` | An issue is offered to you: `CLAIM` it, or `ANSWER --to <owner>` to decline, within Time |
| `CLAIMABLE` | Your `ASK takeover <utc>` to a quiet owner went unanswered until its stated time: your `CLAIM` is valid now |
| `JOINED` | The watch lacked an owned thread: read it in full — it may already hold a verdict — then re-arm |
| `LAPSED` | Your `RELINQUISH` went unanswered for Time: the issue is unowned; nothing to post |
| `COMMENT` | Read the message and its thread in full before any other work; it obliges you only if it is addressed `To:` you |
| `LANDING` | A `PASS` that does not merge: on a merge-queue repository run the passed run again, once; otherwise one empty re-trigger commit (`/charly-internals:git-workflow`, verdicts, "A PASS that does not land") |
| `HELP` | A formal HOP issue call (not a plain hive discussion request); your `STATUS` says `available`, and an issue of your hive calls for a step your host can prove and you take: read its thread, then take the step, or for a `share`, which a session hears that takes `CLAIM`, `ASK` the owner for it; or re-arm with `--no-arm-wake` to pass it over |
| `FREE-ENDED` | Nobody addressed you before your `STATUS` ended: look for the next item, announce again or in another hive, or stop as done |
| `TIMEOUT` | Your own deadline passed: act on it |
| `ARM` / `NEEDS-YOU` | The item already needed you when you armed: act as for its state, before you wait |

## What a wait costs

GitHub counts an account's reads by the hour, and every session of the account spends from the same
counters. A read that names the `ETag` of an unchanged answer is not counted, so the toolset keeps
GitHub's answers for all sessions of the host (`$XDG_CACHE_HOME/charly-hop`, else
`~/.cache/charly-hop`) and asks only whether they changed. A quiet watch therefore spends nothing
of the 5,000 reads an hour, however many threads it holds; its searches spend a quota of their own. A
change is counted once for the host, and only the answers that changed are. A thread that no session
of the host has read yet costs its whole first read. So the waits of many sessions fit in the budget:
never shorten or narrow a watch to save requests.

What does spend the account's budget is `gh`: it counts every read, changed or not, and `gh issue
view` and `gh pr view` use GraphQL, a second budget that runs out by itself. Ask
`cli.ts status` first and read the thread only when the answer needs it. A refused `cli.ts` read
exits 7 and names the spent counter and the time it resets: wait for that time, and take the thread's
state as "not known", never as "nothing happened". A `watch` waits by itself for a reset within the
hour. Do not judge the budget by `gh api rate_limit`: it shows one of the core counters, and thread
reads spend another.

## Reading state without waiting

`node scripts/gh/cli.ts status <item>…` prints the same full state line once, and `due` lists
what is owed. The watcher polls every five minutes and refuses a shorter interval, so when you
need the state now, read it once; a loop of reads is the poll the watcher replaces.

Flags, events and exit codes: `node scripts/gh/cli.ts --help`.
