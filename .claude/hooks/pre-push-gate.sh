#!/usr/bin/env bash
# PreToolUse(Bash) gate for `git push` — a DISCIPLINE BACKSTOP, not a security
# boundary (GitHub branch protection is the authority). It blocks (exit 2) a
# push that:
#   - force-pushes (--force / --force-with-lease / -f) — forbidden on EVERY
#     branch in EVERY repo (main only fast-forwards, tags are add-only),
#   - bypasses hooks (--no-verify, or a core.hooksPath override), or
#   - targets `main` directly (main advances ONLY via an agent-validated PR
#     merge). A bare `git push` with no refspec is left to the server-side
#     branch protection, the authoritative block.
#   - would update work while an ASK, a BLOCK or a RELINQUISH addressed `To:` this
#     session is unanswered (HOP.md rules 10 and 13; project rulebook, HOP): they
#     are listed and the push waits until each is answered. The notice that closed a pull
#     request, whose answer links the successor this push opens (rule 15), a message addressed
#     to nobody, and any other verb never hold a push. It applies where the umbrella's GitHub
#     toolset is present and the session is known. GitHub being unreachable never
#     blocks a push; GitHub refusing the session those messages does, because nobody then
#     knows whether one is unanswered.
#   Local `git commit --amend` is NOT gated — amending a branch is a normal
#   authoring action, legal until the branch's first push. What IS gated is the
#   FORCE-PUSH a later amend would need to deliver, forbidden on every branch
#   (a pushed branch advances only by adding commits).
# It also blocks `gh pr create`, `gh pr edit` and `gh pr new`: they give a pull request a
# description nothing judged, over GraphQL, whose budget every session of the account shares.
# `node scripts/gh/cli.ts pr create` and `pr edit` judge it first and send it over REST.
# Shares git-command parsing with pre-commit-gate via gitcmd.py; obfuscation is
# out of scope by construction (see gitcmd.py / /charly-internals:harness).
#
# Fast path: only a command that mentions a git push, or `pr` then create/edit/new (however `gh`
# is quoted before it), reaches the analyzer.

INPUT=$(cat)
case "$INPUT" in
  *git*push*|*gh*pr*|*pr*create*|*pr*edit*|*pr*new*) ;;
  *) exit 0 ;;
esac

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The analyzer has its own deadline, shorter than the harness timeout: a harness that kills a
# hook lets the command run, while this deadline ends in the status check below.
timeout 570 python3 -B - "$INPUT" "$HERE" <<'PY'
import json, os, re, subprocess, sys
sys.path.insert(0, sys.argv[2])
from gitcmd import (commands, git_invocations, hooks_path_override, is_force_refspec,
                    mentions_subcommand, refspec_dst)

event = json.loads(sys.argv[1])
cmd = event["tool_input"]["command"]
if not isinstance(cmd, str):
    raise TypeError("the hook event's tool_input.command is not a string")


def block(msg):
    sys.stderr.write("pre-push-gate BLOCKED: " + msg + "\n")
    sys.exit(2)


FORCE = "force-push is forbidden on every branch in every repo (project rulebook: main only " \
        "fast-forwards, tags are add-only). Remove --force / --force-with-lease / -f, " \
        "and any leading `+` on a refspec (`+feat/x` forces feat/x)."
NOVERIFY = "`git push --no-verify` bypasses hooks — forbidden."
HOOKSPATH = "`git -c core.hooksPath=...` bypasses the project's git hooks — the config " \
            "spelling of --no-verify; forbidden (project rulebook: never bypass hooks)."
TOMAIN = "direct push to `main` is forbidden — `main` advances ONLY via an agent-validated " \
         "PR merge (project rulebook / git-workflow). Push a `feat/` branch and open a PR."

def toolset():
    """The umbrella root and its HOP command line, or ("", "") where the toolset is absent."""
    root = os.environ.get("CLAUDE_PROJECT_DIR") or ""
    if not root:
        top = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True)
        root = top.stdout.strip() if top.returncode == 0 else ""
    cli = os.path.join(root, "scripts", "gh", "cli.ts")
    return (root, cli) if root and os.path.isfile(cli) else ("", "")


GH_PR = "gh pr create, edit and new are refused: they give a pull request a description nothing judged, over " \
        "GraphQL, whose budget every session shares. Run, from the umbrella root, `node scripts/gh/cli.ts pr create " \
        "--worktree <worktree> --title T --body-file F` or `… pr edit <owner>/<repo>#<n> --worktree <worktree> " \
        "--body-file F`: it runs pr-check, then sends the description over REST (git-workflow skill, the push step). " \
        "A label goes with `gh api repos/<owner>/<repo>/issues/<n>/labels -f 'labels[]=<name>'`."


def gives_pull_request(command):
    """Whether the command runs `gh pr create`, `edit` or `new`, other than with --help as its only argument
    (elsewhere it can be the value of a flag: `gh pr edit 5 --title -h` edits).

    The two words after `gh` that are not flags decide. Before the second, `gh` takes only -R/--repo with a
    value: `gh -R a/b pr edit 5` runs edit, and `gh pr -R a/b view 5 --jq edit` runs view. The read fails
    closed: wherever `gh` stands in the command, after a keyword (`then`, `do`, `!`, `{`), an assignment or
    any command that may run its arguments (`env`, `timeout`, `xargs`), it counts, unless the command's
    first word is one that never runs its arguments: `echo gh pr edit 5` runs echo."""
    keywords = {"!", "{", "}", "case", "do", "done", "elif", "else", "esac", "fi", "if", "in", "then", "until", "while"}
    quiet = {"echo", "git", "grep", "printf", "rg"}
    for line, _, _ in commands(command):
        k = 0
        while k < len(line) and (line[k] in keywords or re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", line[k])):
            k += 1
        if line[k:k + 1] and line[k] in quiet:
            continue
        for g in range(k, len(line)):
            if line[g] in ("gh", "\\gh") or line[g].endswith("/gh"):
                words, m = [], g + 1
                while m < len(line) and len(words) < 2:
                    if line[m].startswith("-"):
                        m += 2 if line[m] in ("-R", "--repo") else 1
                    else:
                        words.append(line[m])
                        m += 1
                if words[:1] == ["pr"] and words[1:] and words[1] in ("create", "edit", "new") and line[m:] not in (["-h"], ["--help"]):
                    return True
    return False


try:
    held = gives_pull_request(cmd)
except ValueError:
    # The same rule as for a push: an untokenizable command that plausibly gives a pull request a
    # description is held, never read as "no description".
    held = re.search(r"\bgh\b[^\n]*\bpr\b[^\n]*\b(create|edit|new)\b", cmd)
if held:
    block(GH_PR)

try:
    invocations = git_invocations(cmd, "push")
except ValueError:
    # The command cannot be read (gitcmd.py: a quote, a substitution or a here-document
    # never ends) — never treat as "no push". FAIL CLOSED: if a `git … push` is plausibly present, block; no
    # fallback re-parse. (Returning "no command" here is how a gate stops gating.)
    if mentions_subcommand(cmd, "push"):
        block("cannot parse this command — a quote, a substitution or a here-document never ends — so the "
              "gate cannot verify the push. Run the push as its own command.")
    sys.exit(0)

for _, globs, args in invocations:
    if hooks_path_override(globs):
        block(HOOKSPATH)
    for t in args:
        if t in ("--force", "--force-with-lease") or t.startswith("--force-with-lease=") \
                or re.match(r'^-[a-z]*f[a-z]*$', t):
            block(FORCE)
        if t == "--no-verify":
            block(NOVERIFY)
    # The first non-flag arg is the remote; each later one is a refspec. A leading
    # `+` on the refspec is a FORCE update (`git push origin +feat/x`) — forbidden
    # on every branch, exactly like --force. Otherwise its destination is the part
    # after the last ':'; `main` / `refs/heads/main` are forbidden destinations.
    # Bounded to THIS invocation's segment, so `git push feat/x && git log main`
    # never trips.
    non_flags = [t for t in args if not t.startswith("-")]
    for spec in non_flags[1:]:
        if is_force_refspec(spec):
            block(FORCE)
        if refspec_dst(spec) in ("main", "refs/heads/main"):
            block(TOMAIN)


def unhandled():
    """Why this session may not push yet, or "": the ASKs, BLOCKs and RELINQUISHes addressed to it that it has not answered,
    which `due --owed` reads, or GitHub's refusal to let it read them."""
    root, cli = toolset()
    session = event.get("session_id") or ""
    if not cli or not (session or os.environ.get("COORD_AGENT")):
        return ""
    args = ["node", cli, "due", "--owed", "--json"] + (["--session", session] if session else [])
    try:
        res = subprocess.run(args, capture_output=True, text=True, timeout=25)
        if res.returncode == 2:
            return ("GitHub refuses this session the messages addressed to it, so nobody knows whether one is unanswered. "
                    "Find the cause and repair it before pushing (project rulebook, C1):\n" + res.stderr.strip())
        dues = json.loads(res.stdout).get("dues", []) if res.returncode == 0 else []
    except Exception:
        return ""
    # Only what HOP says must be answered holds a push; GitHub unreachable or a usage error lets it through.
    owed = [d for d in dues if d.get("kind") in ("ask", "block", "relinquish")]
    if not owed:
        return ""
    return ("messages addressed to this session are unanswered — read each thread in full and answer "
            "each with ANSWER, or the verb it calls for (node scripts/gh/cli.ts comment …), before pushing "
            "(HOP.md rules 10 and 13; project rulebook, HOP):\n"
            + "\n".join(f"{d['kind'].upper()}  {d['key']}  {d['what']}" for d in owed))


if invocations:
    why = unhandled()
    if why:
        block(why)

sys.exit(0)
PY
status=$?
# A PreToolUse hook blocks only on exit 2: an analyzer that fails (an exception, a syntax error, no
# python3) must hold the command, never let it run unjudged.
case "$status" in
  0|2) exit "$status" ;;
  124)
    echo "pre-push-gate BLOCKED: the gate did not finish within its own 570 s deadline, so it has not judged this command." >&2
    exit 2 ;;
esac
echo "pre-push-gate BLOCKED: the gate's own analyzer failed (exit $status), so it cannot judge this command; fix the gate (.claude/hooks/pre-push-gate.sh)." >&2
exit 2
