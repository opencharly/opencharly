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
#     session is unanswered (HOP.md rules 10 and 13; project rulebook, "Before
#     every update push: read everything, fix everything"): they are listed and
#     the push waits until each is answered. A message addressed to nobody, and
#     any other verb, never holds a push. It applies where the umbrella's GitHub
#     toolset is present and the session is known; GitHub being unreachable never
#     blocks a push.
#   - would give a pull request a description the org gate refuses: `gh pr create` and
#     `gh pr edit` with `--body-file F` run `node scripts/gh/cli.ts pr-check --draft F`, the
#     same check the gate decides before its model, for the pull request the command names
#     and in the directory a `cd` before it moves to; a finding holds the command. A
#     check that cannot be decided holds it too, as it fails the gate, and so does a command
#     that names no single pull request, or is not plain shell: a `$` expansion, a backtick, a
#     backslash escape, a subshell or a heredoc, which the shell resolves before gh runs.
#   Local `git commit --amend` is NOT gated — amending a branch is a normal
#   authoring action, legal until the branch's first push. What IS gated is the
#   FORCE-PUSH a later amend would need to deliver, forbidden on every branch
#   (a pushed branch advances only by adding commits).
# Shares git-command parsing with pre-commit-gate via gitcmd.py; obfuscation is
# out of scope by construction (see gitcmd.py / /charly-internals:harness).
#
# Fast path: only a git-push-mentioning command reaches the analyzer.

INPUT=$(cat)
case "$INPUT" in
  *git*push*|*gh*pr*) ;;
  *) exit 0 ;;
esac

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
python3 -B - "$INPUT" "$HERE" <<'PY'
import json, os, re, shlex, subprocess, sys
sys.path.insert(0, sys.argv[2])
from gitcmd import (git_invocations, hooks_path_override, is_force_refspec,
                    mentions_subcommand, refspec_dst)

try:
    event = json.loads(sys.argv[1])
    cmd = event.get("tool_input", {}).get("command", "")
except Exception:
    sys.exit(0)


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
AMBIGUOUS = "the command does not name one pull request the gate can judge — {why}. Name it once: " \
            "gh pr edit <number> --repo <owner/repo> --body-file <file>, or gh pr create --repo R --head B --body-file F."
UNPLAIN = "the command runs gh pr create/edit and has {what}, which the shell resolves before gh runs, so the " \
          "description it gives cannot be judged: write it to a file first, then run gh pr create/edit as its own " \
          "plain command (cd <worktree> && gh pr edit <number> --repo <owner/repo> --body-file <file>)."

# The flags of `gh pr create` / `gh pr edit` that take NO value. Every other flag consumes the next
# token as its value, whatever order the flags come in, so a value is never read as the target.
BOOLEAN_FLAGS = {
    "create": {"-d", "--draft", "-e", "--editor", "-f", "--fill", "--fill-first", "--fill-verbose",
               "-w", "--web", "--no-maintainer-edit", "--dry-run", "-h", "--help"},
    "edit": {"--remove-milestone", "-h", "--help"},
}


def plain(command):
    """The command as the gate reads it, and what in it the shell would resolve before gh runs.

    Bash's rules, applied once: a comment (`#` at the start of a word, outside quotes) runs to the end
    of its line and is dropped; `&>`, `&>>` and `>|` are redirections, written `>`/`>>` for the lexer.
    What the shell resolves first is any `$` expansion or backtick outside single quotes, a backslash
    escape, a subshell's parenthesis or a heredoc: the first one found is returned, or "" when the
    command is plain shell. Single quotes make everything literal; double quotes make a parenthesis,
    `<<` and `#` literal, but not a `$`, a backtick or a backslash."""
    out, what, quote, comment, k = [], "", None, False, 0
    while k < len(command):
        c = command[k]
        if comment:
            comment = c != "\n"
            if not comment:
                out.append(c)
            k += 1
            continue
        if quote == "'":
            quote = None if c == "'" else quote
        elif quote is None and c == "#" and (k == 0 or command[k - 1] in " \t\n;&|()<>"):
            comment = True
            k += 1
            continue
        elif quote is None and command.startswith(("&>>", "&>"), k):
            out.append(">>" if command.startswith("&>>", k) else ">")
            k += 3 if command.startswith("&>>", k) else 2
            continue
        elif quote is None and command.startswith(">|", k):
            out.append(">")
            k += 2
            continue
        elif c == "\\":
            what = what or "a backslash escape"
        elif c == "$":
            what = what or "a `$` expansion"
        elif c == "`":
            what = what or "a command substitution"
        elif c == '"':
            quote = None if quote == '"' else '"'
        elif quote is None and c == "'":
            quote = "'"
        elif quote is None and c in "()":
            what = what or "a subshell"
        elif quote is None and command.startswith("<<", k):
            what = what or "a heredoc"
        out.append(c)
        k += 1
    return "".join(out), what


def pr_descriptions(command):
    """Each `gh pr create` / `gh pr edit` of the command that gives a description: its body file and
    the target the command names — title, --repo, the edited pull request, the created one's --head.

    A description given any other way — an inline --body, or a create with no --body-file — cannot be
    judged before it is given, and holds the command."""
    # A backslash-newline continues the line, as in bash. A newline separates commands as `;` does,
    # and a parenthesis is its own token, so `(gh pr edit …` is still seen as a gh pr command.
    command, what = plain(command.replace("\\\r\n", " ").replace("\\\n", " "))
    lexer = shlex.shlex(command, posix=True, punctuation_chars=";&|()\n")
    lexer.commenters = ""  # plain() has already dropped the comments, by bash's rule
    lexer.whitespace = " \t\r"
    lexer.whitespace_split = True
    tokens = list(lexer)
    sep = lambda t: bool(t) and set(t) <= set(";&|()\n")
    # The gate judges gh pr create/edit only in plain shell: anything the shell resolves first holds
    # the whole command, so no description is given that the gate did not read.
    gives = any(tokens[k] == "gh" and tokens[k + 1:k + 3] in (["pr", "create"], ["pr", "edit"]) for k in range(len(tokens)))
    if gives and what:
        block(UNPLAIN.format(what=what))
    # A `cd <dir>` followed by `;`, `&&`, `||` or a newline moves the directory the later commands run
    # in, so the pull request and the worktree a gh pr command means are read from there.
    found, i, moved = [], 0, None
    while i < len(tokens):
        starts = i == 0 or sep(tokens[i - 1])
        nxt = tokens[i + 2] if i + 2 < len(tokens) else ""
        if starts and tokens[i] == "cd" and i + 1 < len(tokens) and (
            i + 2 >= len(tokens) or (sep(nxt) and any(s in nxt for s in (";", "&&", "||", "\n")))
        ):
            arg = os.path.expanduser(tokens[i + 1])
            moved = os.path.join(moved, arg) if moved else arg
            i += 3
            continue
        if tokens[i] == "gh" and tokens[i + 1:i + 3] in (["pr", "create"], ["pr", "edit"]):
            sub = tokens[i + 2]
            create = sub == "create"
            j, body, target, positional, helped = i + 3, None, {}, [], False
            ends = None
            named = {"-t": "--title", "-R": "--repo", "-H": "--head"}
            while j < len(tokens) and not sep(tokens[j]):
                t = tokens[j]
                # A redirection and its target are the shell's, never an argument of gh: `2>&1`
                # (split into `2>`, `&`, `1`), `> file`, `2>/dev/null`, `>> file`, `< file`.
                redirect = re.match(r"^\d*(>>?|<<?)(\S*)$", t)
                if redirect:
                    j += 1
                    if not redirect.group(2) and j < len(tokens):
                        if tokens[j] == "&" and j + 1 < len(tokens) and tokens[j + 1].isdigit():
                            j += 2
                        elif not sep(tokens[j]):
                            j += 1
                    continue
                if not t.startswith("-") or t == "-":
                    positional.append(t)
                    j += 1
                    continue
                flag, eq, inline = t.partition("=")
                if flag in BOOLEAN_FLAGS[sub]:
                    helped = helped or flag in ("-h", "--help")
                    j += 1
                    continue
                if eq:
                    value = inline
                else:
                    if j + 1 >= len(tokens) or sep(tokens[j + 1]):
                        block(AMBIGUOUS.format(why=f"{flag} takes a value and has none"))
                    value, j = tokens[j + 1], j + 1
                if flag in ("--body", "-b"):
                    block(UNJUDGED)
                elif flag in ("--body-file", "-F"):
                    if value == "-":
                        block(UNJUDGED)
                    body = value
                elif flag in ("--title", "-t", "--repo", "-R", "--head", "-H"):
                    target[named.get(flag, flag)] = value
                j += 1
            if create and positional:
                block(AMBIGUOUS.format(why="gh pr create takes no positional argument, yet one is given"))
            if len(positional) > 1:
                block(AMBIGUOUS.format(why="more than one pull request is named: " + ", ".join(positional)))
            # `gh pr edit <number | url | branch>`: a number or a pull request URL names the pull request.
            if not create and positional:
                m = re.match(r"^(?:https://github\.com/([\w.-]+/[\w.-]+)/pull/)?(\d+)/?$", positional[0])
                if m:
                    target["--pr"] = m.group(2)
                    if m.group(1):
                        target.setdefault("--repo", m.group(1))
                else:
                    target["--head"] = positional[0]
            if helped:
                pass
            elif body:
                found.append((body, target, moved))
            elif create:
                block(UNJUDGED)
            i = j
        else:
            i += 1
    return found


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
            cwd = os.path.join(event.get("cwd") or os.getcwd(), os.path.expanduser(moved or "."))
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
    """The ASKs, BLOCKs and RELEASEs addressed to this session it has not answered, or "" when none, unknown or unreadable."""
    root, cli = toolset()
    session = event.get("session_id") or ""
    if not cli or not (session or os.environ.get("COORD_AGENT")):
        return ""
    args = ["node", cli, "due", "--json"] + (["--session", session] if session else [])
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
              "(HOP.md rules 10 and 13; project rulebook, \"Before every update push\"):\n" + unread)

sys.exit(0)
PY
