"""Shared git-command inspection for the pre-commit and pre-push PreToolUse gates.

These gates are DISCIPLINE BACKSTOPS, not security boundaries: every change is
re-validated by a fresh pr-validator agent and by GitHub branch protection. This
parses the common, honest command forms and does NOT try to defeat deliberate
obfuscation (splitting the command word, generating it at runtime) — an infinite
regress no static parser wins, and the server's job.

`commands` is the ONE reading of a Bash command, for both gates. It ends a command
where bash does — at a separator or a line break outside quotes — so a git command
on its own line is seen, and no command's arguments bleed into the next. A quoted
argument is one word. A comment and the text of a here-document are no command,
except where a shell reads that text (`bash <<EOF`); a `$( )` substitution is a
command of its own.

It raises `ValueError` when the command cannot be read: a quote, a substitution or
a here-document that never ends. The caller MUST fail closed on it via
`mentions_subcommand` — returning "no command" there is how a gate silently stops
gating.
"""
import os
import re
import shlex

# git GLOBAL options that consume the NEXT token as their value. A subcommand's
# own options (commit's `-c <commit>`) sit AFTER the subcommand, so a scan that
# stops at the first non-option token never mistakes them for globals.
_VALUE_OPTS = {"-C", "-c", "--git-dir", "--work-tree", "--namespace",
               "--config-env", "--exec-path", "--super-prefix"}

# Shell keywords / command-modifier words a real `git` may hide behind.
_SKIP = {"if", "then", "elif", "else", "do", "while", "until", "!",
         "command", "exec", "nohup", "time", "nice", "ionice", "stdbuf",
         "setsid", "sudo", "doas", "env", "xargs", "builtin", "{"}
_ENV_ASSIGN = re.compile(r"^\w+=")

# Commands that run the text they read from a here-document.
_SHELLS = {"bash", "dash", "ksh", "sh", "ssh", "su", "zsh"}
_SEPARATORS = ";&|()<>\n"
# Stands in a word for a value only the shell knows, such as that of `$(pwd)`.
_UNKNOWN = "$?"


def is_separator(token):
    return token != "" and set(token) <= set(_SEPARATORS)


def words(command):
    """The words and separators of `command`. Raises ValueError if it cannot be read."""
    return _lex(_plain(command, 0, "")[0])


def _lex(text):
    lexer = shlex.shlex(text, posix=True, punctuation_chars=_SEPARATORS)
    lexer.whitespace = " \t\r"
    lexer.whitespace_split = True
    lexer.commenters = ""
    return list(lexer)


def _plain(s, k, end):
    """`s` from `k` up to the unquoted `end`, and the place after it, as text whose words shlex can
    read: line continuations, comments and here-documents are gone, and each `$( )` is a command
    of its own behind the rest."""
    out, substituted, documents, quote, line = [], [], [], None, 0
    while k < len(s):
        c, two = s[k], s[k:k + 2]
        if quote == "'":
            quote = None if c == "'" else quote
        elif two == "\\\n":
            k += 2
            continue
        elif c == "\\":
            out.append(two)
            k += 2
            continue
        elif (s.startswith("$((", k) or (two == "((" and not quote)) and "))" in s[k:]:
            # Arithmetic: its `<<` announces no here-document. Two subshells look the same, so it stays.
            stop = s.index("))", k) + 2
            out.append(s[k:stop])
            k = stop
            continue
        elif two == "$(":
            inner, k = _plain(s, k + 2, ")")
            substituted.append("\n(" + inner + ")\n")
            out.append(_UNKNOWN)
            continue
        elif quote == '"':
            quote = None if c == '"' else quote
        elif c in "'\"":
            quote = c
        elif c == end:
            break
        elif c == "(" and end:
            inner, k = _plain(s, k + 1, ")")
            out.append("(" + inner + ")")
            continue
        elif c == "#" and (k == 0 or s[k - 1] in " \t\r" + _SEPARATORS):
            k = s.find("\n", k) if "\n" in s[k:] else len(s)
            continue
        elif s.startswith("<<<", k):
            out.append("<<<")
            k += 3
            continue
        elif two == "<<":
            document, k = _delimiter(s, k + 2)
            documents.append(document)
            continue
        elif c == "\n" and documents:
            shell = any(os.path.basename(w) in _SHELLS for w in _lex("".join(out[line:])))
            k += 1
            for tabs, delimiter in documents:
                text, k = _document(s, k, tabs, delimiter)
                if shell:
                    out.append("\n" + _plain(text, 0, "")[0])
            documents = []
            out.append("\n")
            line = len(out)
            continue
        elif c == "\n":
            line = len(out)
        out.append(c)
        k += 1
    if quote or documents or (end and k >= len(s)):
        raise ValueError("a quote, a substitution or a here-document never ends")
    return "".join(out + substituted), k + 1


def _delimiter(s, k):
    """The here-document announced before `k`: ((leading tabs are dropped, its last line), the place after)."""
    m = re.compile(r"""(-?)[ \t]*((?:'[^']*'|"[^"]*"|\\.|[^\s;&|()<>'"\\])+)""").match(s, k)
    if not m:
        raise ValueError("a here-document has no delimiter")
    return (bool(m[1]), "".join(shlex.split(m[2]))), m.end()


def _document(s, k, tabs, delimiter):
    """The text of a here-document that starts at `k`, and the place after its last line."""
    text = []
    while k < len(s):
        stop = s.find("\n", k) if "\n" in s[k:] else len(s)
        row = s[k:stop].lstrip("\t") if tabs else s[k:stop]
        if row == delimiter:
            return "".join(text), stop + (stop < len(s))
        text.append(row + "\n")
        k = stop + 1
    raise ValueError("a here-document never ends")


def _run(words):
    """The words from the command a simple command runs, behind keywords, modifiers and assignments."""
    i = 0
    while i < len(words) and (words[i] in _SKIP or _ENV_ASSIGN.match(words[i])):
        i += 1
    return words[i:]


def commands(command):
    """Every simple command of `command`, as (words, directory, variables): the directory its `cd`
    steps lead to, "" where it starts, and the variables assigned before it."""
    directory, outer, variables, current = "", [], dict(os.environ), []
    out = []
    for token in words(command) + [";"]:
        if not is_separator(token):
            current.append(token)
            continue
        if current:
            out.append((current, directory, dict(variables)))
            step = _run(current)
            if step[:1] == ["cd"]:
                target = next((w for w in step[1:] if w == "-" or not w.startswith("-")), "~")
                directory = os.path.join(directory, _UNKNOWN if target == "-" else expand(target, variables))
            assigned = current[1:] if current[0] == "export" else current
            if all(_ENV_ASSIGN.match(w) for w in assigned):
                for name, _, value in (w.partition("=") for w in assigned):
                    variables[name] = expand(value, variables)
        current = []
        for c in token:
            if c == "(":
                outer.append((directory, dict(variables)))
            elif c == ")" and outer:
                directory, variables = outer.pop()
    return out


def expand(word, variables):
    """`word` with its home directory and the variables known here; what only the shell knows keeps its `$`."""
    return re.sub(r"\$(?:(\w+)|\{(\w+)\})", lambda m: variables.get(m[1] or m[2], m[0]), os.path.expanduser(word))


def is_known(directory):
    return "$" not in directory and "`" not in directory


def git_invocations(cmd, subcommand):
    """Every `git [global-opts] <subcommand> [args]` in `cmd`, as a list of (directory, global_opts,
    args): the directory it runs in, its `-C` included. Raises ValueError if `cmd` cannot be read —
    the caller fails closed."""
    out = []
    for simple, directory, variables in commands(cmd):
        seg = _run(simple)
        if not seg or os.path.basename(seg[0]) != "git":
            continue
        i = 1
        globs = []
        while i < len(seg) and seg[i].startswith("-"):
            globs.append(seg[i])
            i += 1
            if globs[-1] in _VALUE_OPTS and i < len(seg) and not seg[i].startswith("-"):
                if globs[-1] == "-C":  # git takes the path only as a word of its own
                    directory = os.path.join(directory, expand(seg[i], variables))
                globs.append(seg[i])
                i += 1
        if i < len(seg) and seg[i] == subcommand:
            out.append((directory, globs, seg[i + 1:]))
    return out


def mentions_subcommand(cmd, subcommand):
    """Is a `git … <subcommand>` PLAUSIBLY present in a command that cannot
    be read? The fail-closed predicate BOTH gates consult after a ValueError —
    security-relevant, so it has exactly ONE definition (C4)."""
    pat = r'(?:^|[\s;&|(])git\b[^\n]*\b' + re.escape(subcommand) + r'\b'
    return re.search(pat, cmd.replace("\\\n", " ")) is not None


def is_force_refspec(spec):
    """A refspec forces when it leads with `+` (`git push origin +feat/x` is a
    force update of feat/x — the `+` prefixes the whole refspec, not the dst)."""
    return spec.startswith("+")


def refspec_dst(spec):
    """The destination ref a refspec writes: the part after the last ':', with a
    leading force marker stripped (a bare `+main` pushes to `main`)."""
    return spec.split(":")[-1].lstrip("+")


def hooks_path_override(globs):
    """True if the global options set core.hooksPath (the config spelling of
    --no-verify)."""
    return any("core.hookspath" in g.lower() for g in globs)
