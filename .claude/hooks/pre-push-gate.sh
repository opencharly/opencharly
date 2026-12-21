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
#   - would update work while an ASK, a BLOCK or a RELEASE addressed `To:` this
#     session is unanswered (HOP.md rules 10 and 13; project rulebook, HOP): they
#     are listed and the push waits until each is answered. A message addressed to nobody, and
#     any other verb, never holds a push. It applies where the umbrella's GitHub
#     toolset is present and the session is known; GitHub being unreachable never
#     blocks a push.
#   - would give a pull request a description the org gate refuses: `gh pr create` and
#     `gh pr edit` with `--body-file F` run `node scripts/gh/cli.ts pr-check --draft F`, the
#     same check the gate decides before its model, for the pull request the command names
#     and in the directory a `cd` before it moves to; a finding holds the command. A
#     check that cannot be decided holds it too, as it fails the gate, and so does a command
#     that names no single pull request, or that is not the one plain form the gate judges:
#     optional `cd <dir> &&` steps, then gh pr create/edit with literal words and the flags gh
#     defines for it. Anything else around gh is the shell's, read before gh runs.
#   Local `git commit --amend` is NOT gated — amending a branch is a normal
#   authoring action, legal until the branch's first push. What IS gated is the
#   FORCE-PUSH a later amend would need to deliver, forbidden on every branch
#   (a pushed branch advances only by adding commits).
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
import json, os, re, shlex, subprocess, sys
sys.path.insert(0, sys.argv[2])
from gitcmd import (git_invocations, hooks_path_override, is_force_refspec,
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


UNJUDGED = "a pull request's description is given with --body-file, so the gate's pr-check judges it " \
           "before it is given (git-workflow skill, the push step): write it to a file and pass --body-file."
PLAIN_FORM = "cd <worktree> && gh pr edit <number> --repo <owner/repo> --body-file <file>"
HELD = "the command runs gh pr create/edit in a form the gate does not judge — {why}. The gate judges one " \
       "plain form: optional `cd <dir> &&` steps, then gh pr create/edit with literal words and the flags gh " \
       "defines for it. Write the description to a file first, then run, as its own command: " + PLAIN_FORM + "."

# Every flag `gh pr create` / `gh pr edit` defines (gh 2.107 --help, with the inherited --repo and
# --help): the long flags that take a value, the boolean ones, and each short flag's long name.
VALUED = {
    "create": {"--assignee", "--attach", "--base", "--body", "--body-file", "--head", "--label", "--milestone",
               "--project", "--recover", "--reviewer", "--template", "--title", "--repo"},
    "edit": {"--add-assignee", "--add-label", "--add-project", "--add-reviewer", "--attach", "--base", "--body",
             "--body-file", "--milestone", "--remove-assignee", "--remove-label", "--remove-project",
             "--remove-reviewer", "--title", "--repo"},
}
BOOLEAN = {
    "create": {"--draft", "--dry-run", "--editor", "--fill", "--fill-first", "--fill-verbose",
               "--no-maintainer-edit", "--web", "--help"},
    "edit": {"--remove-milestone", "--help"},
}
SHORT = {
    "create": {"-a": "--assignee", "-B": "--base", "-b": "--body", "-F": "--body-file", "-d": "--draft",
               "-e": "--editor", "-f": "--fill", "-H": "--head", "-l": "--label", "-m": "--milestone",
               "-p": "--project", "-r": "--reviewer", "-T": "--template", "-t": "--title", "-w": "--web",
               "-R": "--repo", "-h": "--help"},
    "edit": {"-B": "--base", "-b": "--body", "-F": "--body-file", "-m": "--milestone", "-t": "--title",
             "-R": "--repo", "-h": "--help"},
}


def literal(command):
    """Why the command is not literal shell words, or "" when it is. Outside quotes a word holds only
    plain characters; `&&` separates. Single quotes make everything literal. In double quotes a `$`, a
    backtick or a backslash is the shell's. A backslash-newline continues the line, as in bash."""
    quote, k = None, 0
    while k < len(command):
        c = command[k]
        if quote == "'":
            quote = None if c == "'" else quote
        elif c == "\\" and command[k + 1:k + 2] == "\n":
            k += 1  # a line continuation, outside single quotes
        elif quote == '"':
            if c in "$`\\":
                return f"`{c}` inside double quotes, which the shell expands"
            quote = None if c == '"' else quote
        elif c in "'\"":
            quote = c
        elif c == "&" and command[k:k + 2] == "&&":
            k += 1
        elif c in "$`\\()<>|;&#*?[]{}~\n\r":
            return f"`{c!s}` outside quotes, which the shell reads".replace("`\n`", "a newline").replace("`\r`", "a carriage return")
        k += 1
    return ""


def joined(command):
    """The command as bash reads its words: each line continuation removed — a backslash-newline
    outside single quotes is deleted; inside single quotes it stays, as literal text — and each
    comment dropped up to its newline, so a backslash inside a comment continues no line."""
    out, quote, k = [], None, 0
    while k < len(command):
        c = command[k]
        if quote is None and c == "#" and (k == 0 or command[k - 1] in " \t\r\n;&|()<>"):
            end = command.find("\n", k)
            k = len(command) if end < 0 else end
            continue
        if quote != "'" and c == "\\" and command[k + 1:k + 2] == "\n":
            k += 2
            continue
        if quote == "'":
            quote = None if c == "'" else quote
        elif c == "\\":
            out.append(command[k:k + 2])
            k += 2
            continue
        elif c in "'\"":
            quote = None if quote == c else (c if quote is None else quote)
        out.append(c)
        k += 1
    return "".join(out)


def pr_descriptions(command):
    """The `gh pr create` / `gh pr edit` the command runs, when it gives a description: its body file,
    the target the command names (title, --repo, the edited pull request, the created one's --head) and
    the directory its `cd` steps move to. A command that runs gh pr create/edit in any other form is held."""
    # The lexer reads the words as bash does after it removes each line continuation; literal()
    # reads the raw command, so nothing the removal hides goes unchecked.
    lexer = shlex.shlex(joined(command), posix=True, punctuation_chars=";&|()<>\n")
    lexer.whitespace = " \t\r"
    lexer.whitespace_split = True
    lexer.commenters = ""
    tokens = list(lexer)
    # The command runs gh pr create/edit/new when a simple command holds `gh pr` and the first word
    # after `pr` that is not a flag is the subcommand (before it, `gh pr` takes only -R/--repo with a
    # value): `gh pr -R a/b view 5 --jq edit` runs view. The read fails closed: wherever `gh` stands
    # in the command — after a keyword (`then`, `do`, `!`, `{`), an assignment or any command that may
    # run its arguments (`env`, `timeout`, `xargs`) — it counts, unless the command's first word is
    # one that never runs its arguments: `echo gh pr edit 5` runs echo.
    sep = lambda t: bool(t) and set(t) <= set(";&|()<>\n")
    commands, start = [], 0
    for k, t in enumerate(tokens + [";"]):
        if sep(t):
            commands.append(tokens[start:k])
            start = k + 1
    subs = {"create", "edit", "new"}
    keywords = {"!", "{", "}", "case", "do", "done", "elif", "else", "esac", "fi", "if", "in", "then", "until", "while"}
    quiet = {"echo", "git", "grep", "printf", "rg"}
    is_gh = lambda t: t == "gh" or t.endswith("/gh") or t == "\\gh"
    def runs_pr(words):
        k = 0
        while k < len(words) and (words[k] in keywords or re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", words[k])):
            k += 1
        if k < len(words) and words[k] in quiet:
            return False
        for g in range(k, len(words)):
            if is_gh(words[g]) and words[g + 1:g + 2] == ["pr"]:
                m = g + 2
                while m < len(words) and words[m].startswith("-"):
                    m += 2 if words[m] in ("-R", "--repo") else 1
                if m < len(words) and words[m] in subs:
                    return True
        return False
    runs = any(runs_pr(words) for words in commands)
    if not runs:
        return []
    why = literal(command)
    if why:
        block(HELD.format(why=why))
    i, moved = 0, None
    while tokens[i:i + 1] == ["cd"]:
        if len(tokens) < i + 3 or tokens[i + 2] != "&&" or tokens[i + 1].startswith("-"):
            block(HELD.format(why="a `cd` that is not `cd <dir> &&`"))
        moved = os.path.join(moved, tokens[i + 1]) if moved else tokens[i + 1]
        i += 3
    if tokens[i:i + 2] != ["gh", "pr"] or tokens[i + 2:i + 3] not in (["create"], ["edit"], ["new"]):
        block(HELD.format(why="it runs another command or word before or around gh pr create/edit"))
    # `gh pr new` is gh's alias of `gh pr create`.
    sub, args = ("create" if tokens[i + 2] == "new" else tokens[i + 2]), tokens[i + 3:]
    if "&&" in args:
        block(HELD.format(why="another command follows gh pr create/edit"))
    body, target, positional, helped, j = None, {}, [], False, 0
    while j < len(args):
        t = args[j]
        if t.startswith("--"):
            flag, eq, value = t.partition("=")
        elif t.startswith("-") and t != "-":
            if t not in SHORT[sub]:
                block(HELD.format(why=f"`{t}` is not a flag gh pr {sub} defines as written (a short flag takes its value as the next word)"))
            flag, eq, value = SHORT[sub][t], "", ""
        else:
            positional.append(t)
            j += 1
            continue
        if flag in BOOLEAN[sub]:
            if eq and value not in ("true", "false"):
                block(HELD.format(why=f"`{t}` gives a boolean flag a value other than true or false"))
            helped = helped or (flag == "--help" and value != "false")
        elif flag in VALUED[sub]:
            if not eq:
                if j + 1 >= len(args):
                    block(HELD.format(why=f"{flag} takes a value and has none"))
                j += 1
                value = args[j]
            if flag in ("--body", "--recover") or (flag == "--body-file" and value == "-"):
                block(UNJUDGED)
            if flag == "--body-file":
                body = value
            elif flag in ("--title", "--repo", "--head"):
                target[flag] = value
        else:
            block(HELD.format(why=f"`{t}` is not a flag gh pr {sub} defines"))
        j += 1
    if helped:
        return []
    if sub == "create" and positional:
        block(HELD.format(why="gh pr create takes no positional argument, yet one is given"))
    if len(positional) > 1:
        block(HELD.format(why="more than one pull request is named: " + ", ".join(positional)))
    if sub == "edit" and positional:
        m = re.match(r"^(?:https://github\.com/([\w.-]+/[\w.-]+)/pull/)?(\d+)/?$", positional[0])
        if m:
            target["--pr"] = m.group(2)
            if m.group(1):
                target["--repo"] = m.group(1)  # gh edits the URL's pull request, whatever --repo says
        else:
            target["--head"] = positional[0]
    if body:
        return [(body, target, moved)]
    if sub == "create":
        block(UNJUDGED)
    return []


try:
    descriptions = pr_descriptions(cmd)
except ValueError:
    # The same rule as for a push: an untokenizable command that plausibly gives a pull request a
    # description is held, never read as "no description".
    if re.search(r"\bgh\b[^\n]*\bpr\b[^\n]*\b(create|edit)\b", cmd):
        block("cannot parse this command — an unbalanced or unquoted quote — so the gate cannot judge "
              "the description it gives. Balance the quotes and run gh pr create/edit as its own command.")
    descriptions = []
if descriptions:
    root, cli = toolset()
    if cli:
        for body, target, moved in descriptions:
            cwd = os.path.join(event.get("cwd") or os.getcwd(), moved or ".")
            cwd = os.path.normpath(cwd)
            path = body if os.path.isabs(body) else os.path.join(cwd, body)
            args = ["node", cli, "pr-check", "--draft", path, "--worktree", cwd]
            for flag in ("--title", "--repo", "--pr", "--head"):
                if target.get(flag):
                    args += [flag, target[flag]]
            res = subprocess.run(args, capture_output=True, text=True, timeout=120)
            if res.returncode == 1:
                block("the description breaks the contract the org gate decides before its model — fix "
                      "each finding, then run the command again (node scripts/gh/cli.ts pr-check --draft "
                      + body + "):\n" + res.stdout.strip())
            if res.returncode != 0:
                block("pr-check could not decide the description (exit %d), as the gate could not: %s"
                      % (res.returncode, (res.stderr or res.stdout).strip()))

try:
    invocations = git_invocations(cmd, "push")
except ValueError:
    # An UNBALANCED or UNQUOTED quote (shlex cannot tokenize it) — never treat as
    # "no push". FAIL CLOSED: if a `git … push` is plausibly present, block; no
    # fallback re-parse. (Returning "no command" here is how a gate stops gating.)
    if mentions_subcommand(cmd, "push"):
        block("cannot parse this command — an unbalanced or unquoted quote — so the gate "
              "cannot verify the push. Balance the quotes and run the push as its own command.")
    sys.exit(0)

for globs, args in invocations:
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
    """The ASKs, BLOCKs and RELEASEs addressed to this session it has not answered, or "" when none, unknown or unreadable.
    `due --owed` reads them over REST alone, so a spent GraphQL quota does not make them unknown."""
    root, cli = toolset()
    session = event.get("session_id") or ""
    if not cli or not (session or os.environ.get("COORD_AGENT")):
        return ""
    args = ["node", cli, "due", "--owed", "--json"] + (["--session", session] if session else [])
    try:
        res = subprocess.run(args, capture_output=True, text=True, timeout=25)
        dues = json.loads(res.stdout).get("dues", []) if res.returncode == 0 else []
    except Exception:
        return ""
    # Only what HOP says must be answered holds a push; GitHub unreachable or a usage error lets it through.
    owed = [d for d in dues if d.get("kind") in ("ask", "block", "release")]
    return "\n".join(f"{d['kind'].upper()}  {d['key']}  {d['what']}" for d in owed)


if invocations:
    unread = unhandled()
    if unread:
        block("messages addressed to this session are unanswered — read each thread in full and answer "
              "each with ANSWER, or the verb it calls for (node scripts/gh/cli.ts comment …), before pushing "
              "(HOP.md rules 10 and 13; project rulebook, HOP):\n" + unread)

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
