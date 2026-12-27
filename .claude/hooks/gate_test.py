#!/usr/bin/env python3
"""Behavioral tests for the narrow commit gate and push safety gate."""

import atexit
import json
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import tomllib

sys.dont_write_bytecode = True

# Every temp this suite creates, and every gate it runs (which inherits TMPDIR), lives under ONE
# root that is removed when the suite exits, however it exits.
TEMP_ROOT = tempfile.mkdtemp(prefix="gate-test-")
tempfile.tempdir = TEMP_ROOT
os.environ["TMPDIR"] = TEMP_ROOT

# The harness exports its own identity (COORD_AGENT, COORD_MODEL, …). The push gate reads what is
# due for that identity on GitHub, so an inherited one makes these cases depend on whatever is
# addressed to the session right now. Each case names the identity it means.
def isolate_identity():
    for k in [k for k in os.environ if k.startswith("COORD_")]:
        del os.environ[k]


isolate_identity()


@atexit.register
def _remove_temp_root():
    """Remove the root; only its absence is tolerated, any other failure is raised."""
    if os.path.exists(TEMP_ROOT):
        shutil.rmtree(TEMP_ROOT)


def _end(signum, _frame):
    """Exit once: a second signal must not interrupt the removal of the root."""
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, signal.SIG_IGN)
    sys.exit(128 + signum)


for _sig in (signal.SIGTERM, signal.SIGHUP):
    signal.signal(_sig, _end)

HERE = os.path.dirname(os.path.abspath(__file__))
COMMIT_GATE = os.path.join(HERE, "pre-commit-gate.sh")
PUSH_GATE = os.path.join(HERE, "pre-push-gate.sh")

failures = []
ran = 0


def gate(script, command, cwd=None, env=None):
    result = gate_result(script, command, cwd=cwd, env=env)
    return "BLOCK" if result.returncode == 2 else "ALLOW"


def gate_result(script, command, cwd=None, env=None):
    return subprocess.run(
        [script],
        input=json.dumps({"tool_input": {"command": command}}),
        capture_output=True,
        text=True,
        cwd=cwd,
        env=env,
    )


def expect(label, actual, expected):
    global ran
    ran += 1
    passed = actual == expected
    if not passed:
        failures.append(label)
    print("[%s] want=%-5s got=%-5s %s" % (
        "PASS" if passed else "FAIL", expected, actual, label,
    ))


def local_go_version():
    """The version of the Go toolchain this host has, e.g. '1.27.3'.

    The Go fixtures name it, so the gate's toolchain pin resolves to the LOCAL
    toolchain and the lint cases need no toolchain download. None when this
    host has no Go at all.
    """
    try:
        result = subprocess.run(["go", "env", "GOVERSION"], capture_output=True,
                                text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    text = (result.stdout or "").strip()
    if text.startswith("go"):
        text = text[2:]
    parts = text.split("-", 1)[0].split(".")
    if len(parts) < 2 or not all(part.isdigit() for part in parts):
        return None
    while len(parts) < 3:
        parts.append("0")
    return ".".join(parts[:3])


LOCAL_GO = local_go_version()


def linter_go_version():
    """The Go version the installed golangci-lint was BUILT with, e.g. '1.26.8'.

    A linter cannot load a module that targets a newer Go than its own build
    ("the Go language version (go1.26) used to build golangci-lint is lower than
    the targeted Go version (1.27.4)"), so the lint fixtures must not name the
    host's toolchain when the host is newer than the linter: every lint case
    would then pass or fail for the WRONG reason (measured 2026-11-20 — host
    go1.27.4, linter built with go1.26.8: "lint failure blocked" passed only
    because the linter could not load the module, and both lint-clean cases
    failed). None when there is no linter or its version cannot be read.
    """
    if shutil.which("golangci-lint") is None:
        return None
    try:
        result = subprocess.run(["golangci-lint", "version"], capture_output=True,
                                text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return None
    match = re.search(r"built with go(\d+)\.(\d+)(?:\.(\d+))?", result.stdout + result.stderr)
    if not match:
        return None
    return "%s.%s.%s" % (match.group(1), match.group(2), match.group(3) or "0")


def version_key(text):
    return tuple(int(part) for part in text.split(".")) if text else None


LINTER_GO = linter_go_version()
# The fixtures' Go: the host's, unless the linter was built with an OLDER Go —
# then the linter's own, so the lint cases exercise lint and nothing else.
FIXTURE_GO = LOCAL_GO
if LINTER_GO and (FIXTURE_GO is None or version_key(LINTER_GO) < version_key(FIXTURE_GO)):
    FIXTURE_GO = LINTER_GO


def repo(go_module=False, go_version=None):
    path = tempfile.mkdtemp(prefix="gate-test-")
    for args in (("init", "-q"), ("config", "user.email", "t@t"),
                 ("config", "user.name", "t")):
        subprocess.run(["git", "-C", path, *args], capture_output=True)
    if go_module:
        version = go_version or FIXTURE_GO or "1.24"
        with open(os.path.join(path, "go.mod"), "w") as stream:
            stream.write("module gatetest\n\ngo %s\n" % version)
        with open(os.path.join(path, "main.go"), "w") as stream:
            stream.write("package main\n\nfunc main() {}\n")
    else:
        with open(os.path.join(path, "README.md"), "w") as stream:
            stream.write("# fixture\n")
    subprocess.run(["git", "-C", path, "add", "-A"], capture_output=True)
    subprocess.run(["git", "-C", path, "commit", "-qm", "initial"], capture_output=True)
    return path


clean = repo()
expect("commit hook: executable bit set",
       bool(os.stat(COMMIT_GATE).st_mode & stat.S_IXUSR), True)
expect("push hook: executable bit set",
       bool(os.stat(PUSH_GATE).st_mode & stat.S_IXUSR), True)
for label, command, expected in (
    ("commit: --no-verify blocked", "git commit --no-verify -m x", "BLOCK"),
    ("commit: -n blocked", "git commit -n -m x", "BLOCK"),
    ("commit: bundled -an blocked", "git commit -an -m x", "BLOCK"),
    ("commit: hooksPath override blocked", "git -c core.hooksPath=/x commit -m x", "BLOCK"),
    ("commit: bypass text inside message allowed", "git commit -m 'do not use --no-verify'", "ALLOW"),
    ("commit: attribution text is validator-owned", "git commit -m 'Assisted-by: arbitrary text'", "ALLOW"),
    ("commit: no attribution is not locally blocked", "git commit -m human", "ALLOW"),
    ("commit: clean heredoc allowed", "git commit -F - <<'EOF'\nbody\nEOF", "ALLOW"),
    ("commit: unparseable command blocked", 'git commit -m "unterminated', "BLOCK"),
    ("non-commit command allowed", "git add README.md", "ALLOW"),
):
    expect(label, gate(COMMIT_GATE, command, clean), expected)


# One reading of a command for both gates: a line break ends a command, and the text of a
# here-document is a command only where a shell reads it.
for label, command, expected in (
    ("--no-verify on the second line", "echo hi\ngit commit --no-verify -m x", "BLOCK"),
    ("--no-verify after a comment line", "echo hi # note\ngit commit --no-verify -m x", "BLOCK"),
    ("--no-verify after a here-document's opening", "git commit -F - <<'EOF' --no-verify\nbody\nEOF", "BLOCK"),
    ("--no-verify after a here-document with an apostrophe",
     "cat > m <<'EOF'\ndon't\nEOF\ngit commit --no-verify -F m", "BLOCK"),
    ("--no-verify in a script a shell reads", "bash <<'EOF'\ngit commit --no-verify -m x\nEOF", "BLOCK"),
    ("--no-verify in a script a shell reads from a pipe", "cat <<'EOF' | sh\ngit commit --no-verify -m x\nEOF", "BLOCK"),
    ("--no-verify in a substitution", 'echo "$(git commit --no-verify -m x)"', "BLOCK"),
    ("--no-verify in a group", "{ git commit --no-verify -m x; }", "BLOCK"),
    ("a here-document that never ends", "git commit -F - <<'EOF'\nbody", "BLOCK"),
    ("a message file with an apostrophe, then the commit", "cat > m <<'EOF'\ndon't\nEOF\ngit commit -F m", "ALLOW"),
    ("a message from a substitution, with quotes in it",
     "git commit -m \"$(cat <<'EOF'\nit's a \"fix\"\n--no-verify\nEOF\n)\"", "ALLOW"),
    ("a text that mentions a commit", "cat > m <<'EOF'\ndon't run\ngit commit --no-verify -m x\nEOF\necho ok", "ALLOW"),
    ("a here-string", "cat <<< 'git commit --no-verify'", "ALLOW"),
    ("a shift in arithmetic", "echo $((1 << 2))\ngit commit -m x", "ALLOW"),
    ("a shift in an arithmetic command", "(( x = 1 << 2 )); git commit -m x", "ALLOW"),
    ("--no-verify in two subshells", "((git commit --no-verify -m x))", "BLOCK"),
    ("a here-document with tabs before its end", "cat <<-EOF\n\tdon't\n\tEOF\ngit commit -m x", "ALLOW"),
    ("a directory only the shell knows", 'cd "$(pwd)" && git commit -m x', "BLOCK"),
    ("a -C with a variable nothing sets", 'git -C "$GATE_TEST_UNSET" commit -m x', "BLOCK"),
    ("a cd in a subshell before the commit", '(cd "$(pwd)" && ls); git commit -m x', "ALLOW"),
):
    expect("commit: " + label, gate(COMMIT_GATE, command, clean), expected)
shutil.rmtree(clean, ignore_errors=True)

if shutil.which("golangci-lint") is not None:
    bad = repo(go_module=True)
    with open(os.path.join(bad, "main.go"), "a") as stream:
        stream.write("\nfunc unused() {}\n")
    subprocess.run(["git", "-C", bad, "add", "main.go"], capture_output=True)
    parent, name = os.path.split(bad)
    for form in (f"git -C {bad} commit -m x", f"cd {bad} && git commit -m x", f"cd {bad}\ngit commit -m x",
                 f"{{ cd {bad}; }} && git commit -m x", f"if cd {bad}; then git commit -m x; fi",
                 f"cd {parent} && git -C {name} commit -m x", f'W={bad}; git -C "$W" commit -m x'):
        expect("commit: lint failure blocked: " + form.replace(parent, "<dir>").replace(name, "<repo>"),
               gate(COMMIT_GATE, form), "BLOCK")
    event = {"cwd": parent, "tool_input": {"command": f"cd {name} && git commit -m x"}}
    expect("commit: a relative cd starts where the harness says the command does",
           subprocess.run([COMMIT_GATE], input=json.dumps(event), capture_output=True, text=True).returncode, 2)
    shutil.rmtree(bad, ignore_errors=True)

    good = repo(go_module=True)
    with open(os.path.join(good, "main.go"), "w") as stream:
        stream.write("package main\n\nfunc main() { helper() }\nfunc helper() {}\n")
    subprocess.run(["git", "-C", good, "add", "main.go"], capture_output=True)
    expect("commit: lint-clean Go allowed", gate(COMMIT_GATE, f"git -C {good} commit -m x"), "ALLOW")
    shutil.rmtree(good, ignore_errors=True)

    # The lint cache must land on the root fs (~/.cache/charly-gate-lint/), not
    # the system temp dir: /tmp is frequently a small tmpfs (or a sandbox caps
    # its writes) and the lint build needs far more than a tmpfs can hold. With
    # HOME redirected to a temp dir, the hook must create the cache root there —
    # the pre-fix hook used a bare TemporaryDirectory under /tmp and never did.
    cache_home = tempfile.mkdtemp(prefix="gate-test-home-")
    cached = repo(go_module=True)
    with open(os.path.join(cached, "main.go"), "w") as stream:
        stream.write("package main\n\nfunc main() { helper() }\nfunc helper() {}\n")
    subprocess.run(["git", "-C", cached, "add", "main.go"], capture_output=True)
    env = dict(os.environ)
    env["HOME"] = cache_home
    # The host's module cache stays: under a redirected one the gate's pinned
    # toolchain is downloaded again, read-only, and nothing can remove it.
    env["GOMODCACHE"] = subprocess.run(
        ["go", "env", "GOMODCACHE"], capture_output=True, text=True, check=True
    ).stdout.strip()
    result = subprocess.run(
        [COMMIT_GATE],
        input=json.dumps({"tool_input": {"command": f"git -C {cached} commit -m x"}}),
        capture_output=True, text=True, cwd=cached, env=env,
    )
    expect("commit: lint-clean Go with redirected HOME allowed",
           "BLOCK" if result.returncode == 2 else "ALLOW", "ALLOW")
    kept = os.path.join(cache_home, ".cache", "charly-gate-lint")
    expect("commit: the lint keeps its compile cache under the redirected HOME, and nothing else",
           sorted(os.listdir(kept)) if os.path.isdir(kept) else [], ["go-build", "golangci-lint"])

    # A lint that does not finish, or cannot start, holds the commit. The copy's own limits on the
    # lint are cut to 1 s and the linter takes 3 s, so a limit that lets the commit through shows.
    slow = tempfile.mkdtemp(prefix="slow-lint-")
    with open(COMMIT_GATE) as stream:
        source = stream.read()
    with open(os.path.join(slow, "pre-commit-gate.sh"), "w") as stream:
        stream.write(source.replace("timeout=180", "timeout=1"))
    os.chmod(os.path.join(slow, "pre-commit-gate.sh"), 0o755)
    shutil.copy(os.path.join(HERE, "gitcmd.py"), slow)
    linter = os.path.join(slow, "golangci-lint")
    # The stub is the only linter on PATH: a program that cannot start makes the lookup go on.
    os.symlink(shutil.which("go"), os.path.join(slow, "go"))
    env["PATH"] = os.pathsep.join([slow] + [d for d in env["PATH"].split(os.pathsep)
                                            if not os.path.exists(os.path.join(d, "golangci-lint"))])
    for label, text in (("takes long", "#!/bin/sh\nsleep 3\necho 'a finding'\nexit 1\n"),
                        ("cannot start", "#!/no/such/interpreter\n")):
        with open(linter, "w") as stream:
            stream.write(text)
        os.chmod(linter, 0o755)
        expect("commit: a lint that %s holds the commit" % label,
               gate(os.path.join(slow, "pre-commit-gate.sh"), f"git -C {cached} commit -m x", env=env),
               "BLOCK")
    shutil.rmtree(slow, ignore_errors=True)
    shutil.rmtree(cached, ignore_errors=True)
    shutil.rmtree(cache_home, ignore_errors=True)


# --- the Go toolchain the module names (opencharly/opencharly#642) --------------
#
# The lint leg must run the linter under the TOOLCHAIN the module's own go.mod
# names — the one CI selects through `go-version-file` — and not under the
# host's ambient Go: a newer ambient compiler writes an export-data version the
# pinned linter cannot read, and the linter then reports typecheck failures on a
# CLEAN tree.
#
# The stub linter RECORDS the GOTOOLCHAIN it was invoked under, so the
# assertion is about the environment the lint leg ran in. Without the pin the
# recorded value is empty and both cases below fail. The stub `go` answers the
# two questions the gate asks: what the HOST has (`go env GOVERSION`) and
# whether the named toolchain can be obtained (`go version` under
# GOTOOLCHAIN=goX.Y.Z).
def stub_toolchain(go_toolchain, local="go1.27.3"):
    """A directory holding a stub `go` that reports `local` and, when
    `go_toolchain` is given, can also produce that toolchain."""
    path = tempfile.mkdtemp(prefix="gate-test-go-")
    go = os.path.join(path, "go")
    with open(go, "w") as stream:
        stream.write(
            "#!/bin/sh\n"
            "case \"$1\" in\n"
            "  env) echo \"%s\" ;;\n"
            "  version)\n"
            "    if [ -z \"%s\" ]; then exit 1; fi\n"
            "    echo \"go version %s linux/amd64\" ;;\n"
            "esac\n"
            "exit 0\n" % (local, go_toolchain or "", go_toolchain or "")
        )
    os.chmod(go, 0o755)
    return path


def stub_linter(recorder):
    """A directory holding a `golangci-lint` stub that records the GOTOOLCHAIN
    it was invoked under."""
    path = tempfile.mkdtemp(prefix="gate-test-lint-")
    linter = os.path.join(path, "golangci-lint")
    with open(linter, "w") as stream:
        stream.write("#!/bin/sh\necho \"${GOTOOLCHAIN}\" > \"%s\"\nexit 0\n" % recorder)
    os.chmod(linter, 0o755)
    return path


def stub_old_linter():
    """A directory holding a `golangci-lint` stub that cannot load the module:
    it fails exactly the way a linter built with an older Go does."""
    path = tempfile.mkdtemp(prefix="gate-test-oldlint-")
    linter = os.path.join(path, "golangci-lint")
    with open(linter, "w") as stream:
        stream.write("#!/bin/sh\necho \"Error: can't load config: the Go language version "
                     "(go1.26) used to build golangci-lint is lower than the targeted Go "
                     "version (1.27.4)\" >&2\nexit 3\n")
    os.chmod(linter, 0o755)
    return path


def recorded_toolchain(recorder):
    if not os.path.exists(recorder):
        return ""
    with open(recorder) as stream:
        return stream.read().strip()


# The module names 1.26.8; the host has 1.27.3. The linter must run under
# go1.26.8 — the toolchain the module names.
record = os.path.join(tempfile.mkdtemp(prefix="gate-test-rec-"), "toolchain")
env = dict(os.environ)
env["PATH"] = os.pathsep.join([
    stub_toolchain("go1.26.8"),
    stub_linter(record),
    env.get("PATH", ""),
])
pinned = repo(go_module=True, go_version="1.26.8")
with open(os.path.join(pinned, "main.go"), "a") as stream:
    stream.write("\n// touched\n")
subprocess.run(["git", "-C", pinned, "add", "main.go"], capture_output=True)
result = gate_result(COMMIT_GATE, f"git -C {pinned} commit -m x", env=env)
expect("commit: the lint leg runs under the toolchain the module names",
       recorded_toolchain(record), "go1.26.8")
expect("commit: a lint-clean module under the named toolchain is allowed",
       "BLOCK" if result.returncode == 2 else "ALLOW", "ALLOW")
shutil.rmtree(pinned, ignore_errors=True)

# A linter built with an OLDER Go than the module targets cannot load the module.
# That is no finding about the code: a visible NOTE, never a block.
env = dict(os.environ)
env["PATH"] = os.pathsep.join([stub_old_linter(), env.get("PATH", "")])
skewed = repo(go_module=True)
with open(os.path.join(skewed, "main.go"), "a") as stream:
    stream.write("\n// touched\n")
subprocess.run(["git", "-C", skewed, "add", "main.go"], capture_output=True)
result = gate_result(COMMIT_GATE, f"git -C {skewed} commit -m x", env=env)
expect("commit: a linter too old for the module's Go does not block",
       "BLOCK" if result.returncode == 2 else "ALLOW", "ALLOW")
expect("commit: a linter too old for the module's Go says so in a NOTE",
       "cannot load" in (result.stderr or "") and "SKIPPED" in (result.stderr or ""), True)
shutil.rmtree(skewed, ignore_errors=True)

# An UMBRELLA-shaped clone (its committed `hooks/pre-commit` beside
# `.claude/hooks/pre-commit-gate.sh`) whose hooks were never installed has no
# pre-commit or pre-push gate at all: the commit is refused until
# `charly task hooks` sets core.hooksPath=hooks (opencharly/opencharly#1155).
umbrella = repo()
for rel in ("hooks/pre-commit", ".claude/hooks/pre-commit-gate.sh"):
    os.makedirs(os.path.dirname(os.path.join(umbrella, rel)), exist_ok=True)
    with open(os.path.join(umbrella, rel), "w") as stream:
        stream.write("#!/bin/sh\nexit 0\n")
with open(os.path.join(umbrella, "README.md"), "a") as stream:
    stream.write("touched\n")
subprocess.run(["git", "-C", umbrella, "add", "-A"], capture_output=True)
result = gate_result(COMMIT_GATE, f"git -C {umbrella} commit -m x")
expect("commit: an umbrella clone with its hooks NOT installed is refused",
       "BLOCK" if result.returncode == 2 else "ALLOW", "BLOCK")
expect("commit: the refusal names the install command",
       "charly task hooks" in (result.stderr or ""), True)
subprocess.run(["git", "-C", umbrella, "config", "core.hooksPath", "elsewhere"], capture_output=True)
expect("commit: an umbrella clone whose hooksPath points elsewhere is refused",
       gate(COMMIT_GATE, f"git -C {umbrella} commit -m x"), "BLOCK")
subprocess.run(["git", "-C", umbrella, "config", "core.hooksPath", "hooks"], capture_output=True)
expect("commit: an umbrella clone with its hooks installed is allowed",
       gate(COMMIT_GATE, f"git -C {umbrella} commit -m x"), "ALLOW")
shutil.rmtree(umbrella, ignore_errors=True)

# The named toolchain cannot be obtained on this host: the lint leg is skipped
# with a visible NOTE and the commit is NOT blocked — an environment problem
# must not block a commit (the pr-validator remains the gate).
record = os.path.join(tempfile.mkdtemp(prefix="gate-test-rec-"), "toolchain")
env = dict(os.environ)
env["PATH"] = os.pathsep.join([
    stub_toolchain(""),
    stub_linter(record),
    env.get("PATH", ""),
])
unprovidable = repo(go_module=True, go_version="1.26.8")
with open(os.path.join(unprovidable, "main.go"), "a") as stream:
    stream.write("\n// touched\n")
subprocess.run(["git", "-C", unprovidable, "add", "main.go"], capture_output=True)
result = gate_result(COMMIT_GATE, f"git -C {unprovidable} commit -m x", env=env)
expect("commit: an unobtainable toolchain skips the lint leg without blocking",
       "BLOCK" if result.returncode == 2 else "ALLOW", "ALLOW")
expect("commit: an unobtainable toolchain says so in a NOTE",
       "go1.26.8" in (result.stderr or ""), True)
expect("commit: the lint leg does not run under the ambient toolchain",
       recorded_toolchain(record), "")
shutil.rmtree(unprovidable, ignore_errors=True)


# --- ZERO-ALIASES gate tests (charly superproject shape; no go.mod so the lint
# gate does not interfere — the alias gate is tested in isolation) ---
def charly_repo():
    path = tempfile.mkdtemp(prefix="gate-test-charly-")
    for args in (("init", "-q"), ("config", "user.email", "t@t"),
                 ("config", "user.name", "t")):
        subprocess.run(["git", "-C", path, *args], capture_output=True)
    os.mkdir(os.path.join(path, "charly"))
    with open(os.path.join(path, "charly", "foo.go"), "w") as stream:
        stream.write("package main\n\nfunc main() {}\n")
    with open(os.path.join(path, "charly", "existing_aliases.go"), "w") as stream:
        stream.write("package main\n\n// pre-existing alias file\n")
    subprocess.run(["git", "-C", path, "add", "-A"], capture_output=True)
    subprocess.run(["git", "-C", path, "commit", "-qm", "initial"], capture_output=True)
    return path


# NEW charly/*_aliases.go file (status A) — the #86 class. File has NO alias line,
# so the block is purely the new-alias-file check.
c = charly_repo()
with open(os.path.join(c, "charly", "deploykit_new_aliases.go"), "w") as stream:
    stream.write("package main\n\n// a new alias-named file, no alias line inside\n")
subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
expect("commit: NEW charly/*_aliases.go file blocked (#86 class)",
       gate(COMMIT_GATE, f"git -C {c} commit -m x"), "BLOCK")
shutil.rmtree(c, ignore_errors=True)

# Explicit `var x = deploykit.Y` declaration-form alias in charly/foo.go.
c = charly_repo()
with open(os.path.join(c, "charly", "foo.go"), "w") as stream:
    stream.write("package main\n\nvar helper = deploykit.SomeFn\nfunc main() {}\n")
subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
expect("commit: declaration-form var alias blocked",
       gate(COMMIT_GATE, f"git -C {c} commit -m x"), "BLOCK")
shutil.rmtree(c, ignore_errors=True)

# Explicit `type X = kit.Y` declaration-form alias.
c = charly_repo()
with open(os.path.join(c, "charly", "foo.go"), "w") as stream:
    stream.write("package main\n\ntype Box = kit.Thing\nfunc main() {}\n")
subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
expect("commit: declaration-form type alias blocked",
       gate(COMMIT_GATE, f"git -C {c} commit -m x"), "BLOCK")
shutil.rmtree(c, ignore_errors=True)

# Grown (status M) charly/*_aliases.go with a NEW grouped alias line — the #87 class.
c = charly_repo()
with open(os.path.join(c, "charly", "existing_aliases.go"), "w") as stream:
    stream.write("package main\n\nvar (\n    NewAlias = vmshared.VmDomainIdentity\n)\n// pre-existing\n")
subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
expect("commit: grouped alias in grown alias file blocked (#87 class)",
       gate(COMMIT_GATE, f"git -C {c} commit -m x"), "BLOCK")
shutil.rmtree(c, ignore_errors=True)

# The same case under a HOSTILE diff-prefix configuration: `diff.noprefix` and
# `diff.mnemonicPrefix` change the `+++` header of `git diff --cached`, and the
# gate recovers each hunk's path from that header. If the gate trusted the
# default prefixes, the grouped-alias leg would silently stop blocking on every
# developer whose git config sets either — a guardrail that disables itself
# under configuration. The env vars below reach every git the gate runs.
for label, key, value in (("diff.noprefix", "diff.noprefix", "true"),
                           ("diff.mnemonicPrefix", "diff.mnemonicPrefix", "true")):
    c = charly_repo()
    with open(os.path.join(c, "charly", "existing_aliases.go"), "w") as stream:
        stream.write("package main\n\nvar (\n    NewAlias = vmshared.VmDomainIdentity\n)\n// pre-existing\n")
    subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
    env = dict(os.environ)
    env["GIT_CONFIG_COUNT"] = "1"
    env["GIT_CONFIG_KEY_0"] = key
    env["GIT_CONFIG_VALUE_0"] = value
    expect("commit: grouped alias in grown alias file blocked under %s" % label,
           gate(COMMIT_GATE, f"git -C {c} commit -m x", env=env), "BLOCK")
    shutil.rmtree(c, ignore_errors=True)

# A plain kit CALL is ALLOWED — IMPORT-PURITY's residual-call-site exception; the
# hook gates only alias FORMS, never a plain call (validator judges IMPORT-PURITY).
c = charly_repo()
with open(os.path.join(c, "charly", "foo.go"), "w") as stream:
    stream.write("package main\n\nfunc main() { _ = kit.Foo() }\n")
subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
expect("commit: plain kit CALL allowed (not an alias form)",
       gate(COMMIT_GATE, f"git -C {c} commit -m x"), "ALLOW")
shutil.rmtree(c, ignore_errors=True)

# A plain kit IMPORT is ALLOWED — IMPORT-PURITY is validator-judged, not hook-gated.
c = charly_repo()
with open(os.path.join(c, "charly", "foo.go"), "w") as stream:
    stream.write("package main\n\nimport \"github.com/opencharly/sdk/deploykit\"\n\nfunc main() {}\n")
subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
expect("commit: plain kit IMPORT allowed (IMPORT-PURITY is validator-judged)",
       gate(COMMIT_GATE, f"git -C {c} commit -m x"), "ALLOW")
shutil.rmtree(c, ignore_errors=True)

# An alias line OUTSIDE charly/ (e.g. an sdk/plugins submodule leg with no charly/
# dir) is not gated — fail-open for non-charly repos.
noc = repo()
with open(os.path.join(noc, "fake_aliases.go"), "w") as stream:
    stream.write("package main\n\nvar X = deploykit.Y\n")
subprocess.run(["git", "-C", noc, "add", "fake_aliases.go"], capture_output=True)
expect("commit: alias outside charly/ not gated (submodule leg fail-open)",
       gate(COMMIT_GATE, f"git -C {noc} commit -m x"), "ALLOW")
shutil.rmtree(noc, ignore_errors=True)

# A clean charly/*.go change with no alias form is allowed.
c = charly_repo()
with open(os.path.join(c, "charly", "foo.go"), "w") as stream:
    stream.write("package main\n\nfunc main() { println(\"hi\") }\n")
subprocess.run(["git", "-C", c, "add", "-A"], capture_output=True)
expect("commit: clean charly change allowed",
       gate(COMMIT_GATE, f"git -C {c} commit -m x"), "ALLOW")
shutil.rmtree(c, ignore_errors=True)


# --- ZERO-ALIASES merge-commit awareness --------------------------------------
# A behind-branch MERGE stages, relative to HEAD (the FIRST parent), everything
# the incoming branch brought in — including gofmt-REALIGNED (not new) alias
# survivors. Those must NOT trip the gate; only an alias present in NEITHER parent
# (a genuine new alias, incl. one invented while resolving a conflict) must block.
def git_q(path, *args):
    return subprocess.run(["git", "-C", path, *args], capture_output=True, text=True)


def charly_merge_base():
    """A charly superproject with a base commit on branch 'trunk' carrying a
    tab-indented grouped alias line, plus a 'feat' branch forked from it."""
    path = tempfile.mkdtemp(prefix="gate-test-merge-")
    git_q(path, "init", "-q", "-b", "trunk")
    git_q(path, "config", "user.email", "t@t")
    git_q(path, "config", "user.name", "t")
    os.mkdir(os.path.join(path, "charly"))
    with open(os.path.join(path, "charly", "foo.go"), "w") as stream:
        stream.write("package main\n\nfunc main() {}\n")
    with open(os.path.join(path, "charly", "existing_aliases.go"), "w") as stream:
        stream.write("package main\n\nvar (\n\tKeptAlias = vmshared.Foo\n)\n")
    git_q(path, "add", "-A")
    git_q(path, "commit", "-qm", "base")
    git_q(path, "branch", "feat")
    return path


# Case 1 (must ALLOW): trunk gofmt-REALIGNS the alias line (tab -> 4 spaces); feat
# makes an unrelated change; merging trunk stages the realigned line as '+', but it
# is present in the incoming parent -> a survivor, not a new alias.
m = charly_merge_base()
with open(os.path.join(m, "charly", "existing_aliases.go"), "w") as stream:
    stream.write("package main\n\nvar (\n    KeptAlias = vmshared.Foo\n)\n")
git_q(m, "commit", "-qam", "trunk realign")
git_q(m, "checkout", "-q", "feat")
with open(os.path.join(m, "charly", "foo.go"), "w") as stream:
    stream.write("package main\n\nfunc main() { println(\"feat\") }\n")
git_q(m, "commit", "-qam", "feat change")
git_q(m, "merge", "--no-commit", "--no-ff", "trunk")  # clean 3-way; pauses pre-commit
expect("commit: merge-in realigned alias survivor allowed",
       gate(COMMIT_GATE, f"git -C {m} commit -m x"), "ALLOW")
shutil.rmtree(m, ignore_errors=True)


# Case 2 (must BLOCK): during a merge, a GENUINELY new alias line (present in
# neither parent) is introduced -> still caught.
m = charly_merge_base()
with open(os.path.join(m, "charly", "foo.go"), "w") as stream:  # trunk: unrelated change
    stream.write("package main\n\nfunc main() { println(\"trunk\") }\n")
git_q(m, "commit", "-qam", "trunk change")
git_q(m, "checkout", "-q", "feat")
with open(os.path.join(m, "charly", "bar.go"), "w") as stream:  # feat: unrelated new file
    stream.write("package main\n")
git_q(m, "add", "-A")
git_q(m, "commit", "-qm", "feat change")
git_q(m, "merge", "--no-commit", "--no-ff", "trunk")  # clean 3-way; pauses pre-commit
with open(os.path.join(m, "charly", "existing_aliases.go"), "w") as stream:  # inject a new alias
    stream.write("package main\n\nvar (\n\tKeptAlias = vmshared.Foo\n\tBrandNew = kit.Sym\n)\n")
git_q(m, "add", "charly/existing_aliases.go")
expect("commit: genuinely-new alias during a merge still blocked",
       gate(COMMIT_GATE, f"git -C {m} commit -m x"), "BLOCK")
shutil.rmtree(m, ignore_errors=True)


# Case 3 (must ALLOW): a NEW charly/*_aliases.go FILE the merge carried in from the
# incoming parent (already vetted on its own landing) is not re-flagged.
m = charly_merge_base()
with open(os.path.join(m, "charly", "trunk_new_aliases.go"), "w") as stream:  # trunk adds it
    stream.write("package main\n\n// added on trunk\n")
git_q(m, "add", "-A")
git_q(m, "commit", "-qm", "trunk adds alias file")
git_q(m, "checkout", "-q", "feat")
with open(os.path.join(m, "charly", "bar.go"), "w") as stream:  # feat: unrelated new file
    stream.write("package main\n")
git_q(m, "add", "-A")
git_q(m, "commit", "-qm", "feat change")
git_q(m, "merge", "--no-commit", "--no-ff", "trunk")  # clean 3-way; pauses pre-commit
expect("commit: merge-in new alias FILE survivor allowed",
       gate(COMMIT_GATE, f"git -C {m} commit -m x"), "ALLOW")
shutil.rmtree(m, ignore_errors=True)


for label, command, expected in (
    ("push: --force blocked", "git push --force origin feat/x", "BLOCK"),
    ("push: -f blocked", "git push -f origin feat/x", "BLOCK"),
    ("push: force-with-lease blocked", "git push --force-with-lease origin feat/x", "BLOCK"),
    ("push: forced refspec blocked", "git push origin +feat/x", "BLOCK"),
    ("push: --no-verify blocked", "git push --no-verify origin feat/x", "BLOCK"),
    ("push: hooksPath override blocked", "git -c core.hooksPath=/x push origin feat/x", "BLOCK"),
    ("push: direct main blocked", "git push origin main", "BLOCK"),
    ("push: explicit main destination blocked", "git push origin HEAD:refs/heads/main", "BLOCK"),
    ("push: feature branch allowed", "git push origin feat/x", "ALLOW"),
    ("push: --force on the second line blocked", "echo hi\ngit push --force origin feat/x", "BLOCK"),
    ("push: main on the second line blocked", "git status\ngit push origin main", "BLOCK"),
    ("push: main after a comment line blocked", "echo hi # note\ngit push origin main", "BLOCK"),
    ("push: --force in a script a shell reads blocked", "ssh host <<EOF\ngit push --force origin feat/x\nEOF", "BLOCK"),
    ("push: --force after a continued line blocked", "git push origin feat/x \\\n  --force", "BLOCK"),
    ("push: a text that mentions a forced push allowed", "cat > m <<'EOF'\ndon't git push --force\nEOF", "ALLOW"),
    ("push: a text that mentions gh pr edit allowed", "cat > m <<'EOF'\ndon't\ngh pr edit 5 --body x\nEOF", "ALLOW"),
    ("push: main as source allowed", "git push origin main:feat/x", "ALLOW"),
):
    expect(label, gate(PUSH_GATE, command), expected)

# The read-everything precondition: a push waits while an ASK, a BLOCK or a RELINQUISH addressed to the
# session is unanswered (HOP.md rules 10 and 13). A fake project root carries the toolset path and a
# stub `node` plays `due --json`.
DUE_ASK = '{"dues":[{"kind":"ask","key":"acme/widget#10","what":"ASK from peer: please rebase"}]}'
DUE_DONE = '{"dues":[{"kind":"done","key":"acme/widget#11","what":"post DONE"}]}'
def push_with_due(rc, session="ses_x", toolset=True, pop_identity=True, due=DUE_ASK):
    root = tempfile.mkdtemp(prefix="gate-due-")
    if toolset:
        os.makedirs(os.path.join(root, "scripts", "gh"))
        open(os.path.join(root, "scripts", "gh", "cli.ts"), "w").close()
    bindir = os.path.join(root, "bin")
    os.makedirs(bindir)
    stub = os.path.join(bindir, "node")
    with open(stub, "w") as f:
        f.write("#!/bin/sh\necho '%s'\nexit %d\n" % (due, rc))
    os.chmod(stub, 0o755)
    env = dict(os.environ, CLAUDE_PROJECT_DIR=root, PATH=bindir + os.pathsep + os.environ["PATH"])
    if pop_identity:
        env.pop("COORD_AGENT", None)
    event = {"tool_input": {"command": "git push origin feat/x"}}
    if session:
        event["session_id"] = session
    res = subprocess.run([PUSH_GATE], input=json.dumps(event), capture_output=True, text=True, env=env)
    shutil.rmtree(root)
    return ("BLOCK" if res.returncode == 2 else "ALLOW"), res.stderr


verdict, stderr = push_with_due(0)
expect("push: an unanswered ASK addressed to the session blocks the push", verdict, "BLOCK")
expect("push: the block lists the message", "acme/widget#10" in stderr, True)
expect("push: the block says how to answer it", "ANSWER" in stderr and "HOP.md" in stderr, True)
expect("push: nothing due allows the push", push_with_due(0, due='{"dues":[]}')[0], "ALLOW")
expect("push: a close-out item never holds a push", push_with_due(0, due=DUE_DONE)[0], "ALLOW")
expect("push: an unreachable GitHub never blocks a push", push_with_due(5)[0], "ALLOW")
expect("push: an unknown session is not judged", push_with_due(0, session="")[0], "ALLOW")
expect("push: a tree without the toolset is not judged", push_with_due(0, toolset=False)[0], "ALLOW")
# A harness that exports its identity must not reach these cases: isolate_identity drops it, so a
# push with no session is not judged against whatever is addressed to that identity right now.
os.environ["COORD_AGENT"] = "harness-slug"
os.environ["COORD_MODEL"] = "Harness Model"
isolate_identity()
expect("push: a harness-exported COORD_AGENT does not reach the cases (isolate_identity drops it)",
       push_with_due(0, session="", pop_identity=False)[0], "ALLOW")

# A description given by gh pr create / edit --body-file is judged by the gate's pr-check (--draft)
# before it is given: a finding holds the command, an undecidable check holds it, and a tree without
# the toolset is not judged.
def pr_command(command, rc, out="", toolset=True):
    root = tempfile.mkdtemp(prefix="gate-pr-")
    if toolset:
        os.makedirs(os.path.join(root, "scripts", "gh"))
        open(os.path.join(root, "scripts", "gh", "cli.ts"), "w").close()
    bindir = os.path.join(root, "bin")
    os.makedirs(bindir)
    calls = os.path.join(root, "calls")
    stub = os.path.join(bindir, "node")
    with open(stub, "w") as f:
        f.write("#!/bin/sh\necho \"$@\" >> '%s'\necho '%s'\nexit %d\n" % (calls, out, rc))
    os.chmod(stub, 0o755)
    env = dict(os.environ, CLAUDE_PROJECT_DIR=root, PATH=bindir + os.pathsep + os.environ["PATH"])
    event = {"tool_input": {"command": command}, "cwd": root}
    res = subprocess.run([PUSH_GATE], input=json.dumps(event), capture_output=True, text=True, env=env)
    called = open(calls).read() if os.path.exists(calls) else ""
    shutil.rmtree(root)
    return ("BLOCK" if res.returncode == 2 else "ALLOW"), res.stderr, called


verdict, stderr, called = pr_command('gh pr create --repo acme/widget --title "feat: x" --body-file body.md', 1, "FINDING  L1: no ## Changes section")
expect("pr: a description with a finding holds gh pr create", verdict, "BLOCK")
expect("pr: the hold names the finding by its rule id", "L1: no ## Changes section" in stderr, True)
expect("pr: the draft is judged with its title", "--draft" in called and "--title feat: x" in called and called.rstrip().split()[3].endswith("body.md"), True)
expect("pr: a description that keeps the contract allows gh pr edit", pr_command("gh pr edit 12 --body-file /tmp/b.md", 0, "pr-check: OK")[0], "ALLOW")
expect("pr: an undecidable check holds the command", pr_command("gh pr edit --body-file b.md", 5)[0], "BLOCK")
expect("pr: a tree without the toolset is not judged", pr_command("gh pr create --body-file b.md", 1, toolset=False)[0], "ALLOW")
expect("pr: gh pr view is not judged", pr_command("gh pr view 12 --json body", 1)[0], "ALLOW")
verdict, stderr, _ = pr_command('gh pr create --title t --body "x"', 0)
expect("pr: an inline --body cannot be judged first, and holds the command", verdict, "BLOCK")
expect("pr: the hold says to give it with --body-file", "--body-file" in stderr, True)
expect("pr: gh pr create with no body file holds the command", pr_command("gh pr create --title t --fill", 0)[0], "BLOCK")
expect("pr: gh pr edit that gives no description is not judged", pr_command("gh pr edit 12 --add-label x", 1)[0], "ALLOW")
# The pull request judged is the one the command NAMES, never the hook's working directory's branch:
# an edited number or URL, a --repo, a created --head.
_, _, called = pr_command("cd /elsewhere && gh pr edit 2149 --repo opencharly/opencharly --body-file /abs/b.md", 0)
expect("pr: gh pr edit <n> --repo R is judged as that pull request", "--repo opencharly/opencharly --pr 2149" in called, True)
_, _, called = pr_command("gh pr edit https://github.com/opencharly/charly/pull/1713 --body-file /abs/b.md", 0)
expect("pr: a pull request URL names its repository and number", "--repo opencharly/charly --pr 1713" in called, True)
_, _, called = pr_command("gh pr create -R opencharly/sdk -H feat/y -t t -F /abs/b.md", 0)
expect("pr: gh pr create -R -H names the repository and head it opens", "--title t --repo opencharly/sdk --head feat/y" in called, True)
verdict, _, called = pr_command("gh pr create --help", 1)
expect("pr: gh pr create --help gives no description and is not judged", (verdict, called), ("ALLOW", ""))
expect("pr: gh pr edit -h is not judged", pr_command("gh pr edit -h", 1)[0], "ALLOW")
# A valued flag consumes its value whatever the order, so the value is never read as the target, and a
# form that names no single pull request is held.
_, _, called = pr_command("gh pr edit --add-label foo 2149 --body-file /abs/b.md", 0)
expect("pr: a valued flag before the number leaves the number the target", "--pr 2149" in called and "--head foo" not in called, True)
_, _, called = pr_command("gh pr edit 2149 --add-label foo --body-file /abs/b.md", 0)
expect("pr: the number first, then a valued flag, names the same pull request", "--pr 2149" in called, True)
expect("pr: two pull requests named is held", pr_command("gh pr edit 2149 2150 --body-file /abs/b.md", 0)[0], "BLOCK")
expect("pr: a valued flag with no value is held", pr_command("gh pr edit 2149 --body-file", 0)[0], "BLOCK")
expect("pr: gh pr create given a positional is held", pr_command("gh pr create stray -t t -F /abs/b.md", 0)[0], "BLOCK")
# A `cd <dir>` before the command, joined by && or ;, is the directory the command runs in: the
# worktree pr-check judges, and the base of a relative body file.
_, _, called = pr_command("cd /abs/wt && gh pr edit 12 --repo acme/widget --body-file b.md", 0)
expect("pr: a cd before gh pr edit is the worktree judged", "--worktree /abs/wt" in called and "--draft /abs/wt/b.md" in called, True)
# The plain form is judged: optional `cd <dir> &&` steps, then gh pr create/edit with literal words and
# the flags gh defines for it. Quotes make their contents literal; a backslash-newline continues the line.
_, _, called = pr_command("cd /abs/wt && cd sub && gh pr edit 12 --repo acme/widget --body-file /abs/b.md", 0)
expect("pr: successive cd && steps compose", "--worktree /abs/wt/sub" in called, True)
expect("pr: -e (--editor) takes no value", pr_command("gh pr create -e -t t -F /abs/b.md", 0)[0], "ALLOW")
_, _, called = pr_command("gh pr edit 12 --repo acme/w \\\n  --body-file /abs/b.md", 0)
expect("pr: a backslash-newline continues gh pr edit, which is judged", "--pr 12" in called and "--draft /abs/b.md" in called, True)
_, _, called = pr_command("gh pr create -R acme/w -H feat/x \\\n  --title t \\\n  --body-file /abs/b.md", 0)
expect("pr: a backslash-newline continues gh pr create, which is judged", "--head feat/x" in called and "--title t" in called, True)
_, _, called = pr_command("gh pr edit 12 --repo acme/w --title 'fix: `x` $y' --body-file /abs/b.md", 0)
expect("pr: a backtick and a $ inside single quotes are literal, and the command is judged", "--pr 12" in called, True)
_, _, called = pr_command("gh pr edit 12 --repo acme/w --title \"fix (x) <<y #2; z!\" --body-file /abs/b.md", 0)
expect("pr: a parenthesis, <<, # and ; inside double quotes are literal, and the command is judged", "--pr 12" in called, True)
_, _, called = pr_command("gh pr create -R acme/w -H feat/x -t t --draft=true -F /abs/b.md", 0)
expect("pr: a boolean flag may be =true, and the command is judged", "--head feat/x" in called, True)
_, _, called = pr_command("gh pr edit 5 --repo acme/w --body-file /abs/b.md --help=false", 0)
expect("pr: --help=false is not a help call, and the command is judged", "--draft /abs/b.md" in called, True)
_, _, called = pr_command("gh pr edit https://github.com/acme/w/pull/12/ --body-file /abs/b.md", 0)
expect("pr: a pull request URL with a trailing slash names it", "--pr 12" in called and "--repo acme/w" in called, True)
_, _, called = pr_command("gh pr create --draft -R opencharly/sdk -H feat/y -t t -F /abs/b.md", 0)
expect("pr: a boolean flag consumes nothing", "--repo opencharly/sdk --head feat/y" in called, True)
_, _, called = pr_command("gh pr edit https://github.com/x/y/pull/5 --repo acme/w --body-file /abs/b.md", 0)
expect("pr: a URL target names its own repository, over --repo, as gh does", "--repo x/y" in called and "--pr 5" in called and "acme/w" not in called, True)
_, _, called = pr_command("gh pr new -R acme/w -H feat/x -t t -F /abs/b.md", 0)
expect("pr: gh pr new, gh's alias of create, is judged as a create", "--head feat/x" in called and "--repo acme/w" in called, True)
expect("pr: gh pr new with an inline --body is held as unjudged", pr_command("gh pr new --title t --body BAD", 0)[0], "BLOCK")
_, _, called = pr_command('"g"h pr edit 5 --repo acme/w --body-file /abs/b.md', 0)
expect("pr: a quoted gh reaches the gate and is judged", "--pr 5" in called, True)
expect("pr: an escaped gh reaches the gate and is held", pr_command("g\\h pr edit 5 --body BAD", 0)[0], "BLOCK")
_, _, called = pr_command("gh pr edit 5 --repo acme/w --body-file /abs/b\\\n--title=t", 0)
expect("pr: a line continuation is deleted as bash deletes it, so the body file is the joined word", "--draft /abs/b--title=t " in called and "--title t" not in called, True)
_, _, called = pr_command("gh pr edit 5 --repo acme/w --body-file '/abs/b\\\n--x'", 0)
expect("pr: a backslash-newline inside single quotes is literal", "--draft /abs/b\\\n--x " in called, True)
expect("pr: gh pr view then gh issue edit is not held", pr_command("gh pr view 5 && gh issue edit 6 --add-label x", 0)[0:3:2], ("ALLOW", ""))
expect("pr: gh pr view then gh issue create is not held", pr_command("gh pr view 5; gh issue create --title t --body-file /abs/b.md", 0)[0:3:2], ("ALLOW", ""))
expect("pr: gh issue create with a pr word in it is not held", pr_command("gh issue create --title pr --body-file /abs/b.md", 0)[0:3:2], ("ALLOW", ""))
expect("pr: gh pr view with an edit word in its arguments is not held", pr_command("gh pr view 5 --json title --jq edit", 0)[0:3:2], ("ALLOW", ""))
expect("pr: a command that only mentions gh pr edit in a quoted word is not held", pr_command("git commit -m 'fix gh pr edit routing' && git log -1", 0)[0], "ALLOW")
expect("pr: a subshell with no gh pr create/edit is not held", pr_command("(cd /abs/w && git status); x=$(date); echo \\$x", 0)[0], "ALLOW")
expect("pr: gh pr view with a flag first and an edit word later is not held", pr_command("gh pr -R acme/w view 5 --json title --jq edit", 0)[0:3:2], ("ALLOW", ""))
expect("pr: gh pr edit as another command's argument is not held", pr_command("echo gh pr edit 5", 0)[0:3:2], ("ALLOW", ""))
expect("pr: gh pr edit inside a comment is not held", pr_command("git status # then gh pr edit 5", 0)[0:3:2], ("ALLOW", ""))
expect("pr: gh pr edit after a NAME=value assignment is held", pr_command("GH_REPO=acme/w gh pr edit 5 --body-file /abs/b.md", 0)[0], "BLOCK")
expect("pr: gh pr edit run by a wrapper is held", pr_command("env gh pr edit 5 --repo acme/w --body-file /abs/b.md", 0)[0], "BLOCK")
for form in ("for n in 1; do gh pr edit 5 --repo a/b --body-file /abs/b.md; done", "if true; then gh pr edit 5 --repo a/b --body-file /abs/b.md; fi",
             "! gh pr edit 5 --repo a/b --body-file /abs/b.md", "{ gh pr edit 5 --repo a/b --body-file /abs/b.md; }",
             "timeout 9 gh pr edit 5 --repo a/b --body-file /abs/b.md"):
    expect(f"pr: gh pr edit after a keyword or a command that may run it is held: {form}", pr_command(form, 0)[0], "BLOCK")
expect("pr: gh pr edit with -R before the subcommand is held", pr_command("gh pr -R acme/w edit 5 --body-file /abs/b.md", 0)[0], "BLOCK")
# A quoted ~ is a literal word to bash, so the cd target is the relative directory ./~/wt, as the shell runs it.
_, _, called = pr_command('cd "~/wt" && gh pr edit 12 --repo acme/w --body-file b.md', 0)
expect("pr: a quoted ~ in a cd target stays literal, as in bash", "/~/wt/b.md" in called and os.path.expanduser("~/wt") + "/b.md" not in called, True)
# Every other form of a command that runs gh pr create/edit is held, because the gate cannot know what the
# shell runs: anything the shell reads outside quotes, any other command or word around gh, a flag gh
# does not define as written.
HELD = [
    ("a ; between cd steps", "cd /abs/wt; cd sub && gh pr edit 12 --repo acme/w --body-file /abs/b.md"),
    ("2>&1 after the command", "gh pr edit 12 --repo acme/w --body-file /abs/b.md 2>&1"),
    ("> file after the command", "gh pr edit 12 --repo acme/w --body-file /abs/b.md > /tmp/o.txt"),
    ("2>/dev/null after a create", "gh pr create -R acme/w -H feat/x -t t -F /abs/b.md 2>/dev/null"),
    ("a pipe after a create", "gh pr create -R acme/w -H feat/x -t t -F /abs/b.md | tail -3"),
    ("&>, >| and &>>", "gh pr edit 5 --repo acme/w &>/dev/null --body-file /abs/b.md"),
    ("a command on the next line", "gh pr edit 12 --repo acme/w --body-file /abs/b.md\necho done"),
    ("a cd on its own line", "cd /abs/wt\ngh pr edit 12 --repo acme/w --body-file b.md"),
    ("cd X || exit", "cd /abs/wt || exit 1; gh pr edit 12 --repo acme/w --body-file /abs/b.md"),
    ("a cd the shell may not run", "false && cd /abs/A; gh pr edit 5 --repo acme/w --body-file b.md"),
    ("a cd in a pipeline", "echo | cd /abs/A; gh pr edit 5 --repo acme/w --body-file b.md"),
    ("a cd to ~", "cd ~/wt && gh pr edit 12 --repo acme/w --body-file /abs/b.md"),
    ("a cd that is another command's argument", "echo cd /tmp && gh pr edit 12 --repo acme/w --body-file /abs/b.md"),
    ("a description on stdin", "gh pr edit 12 --repo acme/w --body-file - <<EOF\nhello\nEOF"),
    ("a backslash-CRLF, which bash does not join", "gh pr edit 12 --repo acme/w \\\r\n  --body-file /abs/b.md"),
    ("a comment", "gh pr edit 12 --repo acme/w --body-file /abs/b.md # a comment"),
    ("a comment ending in a backslash", "echo hi # note \\\ngh pr edit 5 --repo acme/w --body-file /abs/bad.md"),
    ("an unquoted # inside a word", "gh pr edit 5 --repo acme/w --title a#b --body-file /abs/b.md"),
    ("a URL fragment before the command", "echo https://x/y#c1 && gh pr edit 5 --repo acme/w --body-file /abs/b.md"),
    ("a gh pr command inside a subshell", "(cd /abs/wt && gh pr edit 12 --repo acme/w --body-file b.md)"),
    ("a subshell before gh pr edit", "(cd /abs/w && git status) ; gh pr edit 12 --repo acme/w --body-file /abs/b.md"),
    ("cd X&&(gh pr edit)", "cd /abs/a&&(gh pr edit 12 --repo acme/w --body-file b.md)"),
    ("a cd to an unexpanded variable", 'cd "$WT" && gh pr edit 12 --repo acme/w --body-file /abs/b.md'),
    ("a $( ) argument", "gh pr edit $(cat n.txt) --body-file /abs/b.md"),
    ("a substitution in a later gh pr edit", "gh pr view 12; gh pr edit $(echo 12) --repo acme/w --body-file /abs/b.md"),
    ("a judged edit followed by a substituted one", "gh pr edit 11 --repo acme/w --body-file /abs/a.md && gh pr edit $(cat n) --repo acme/w --body-file /abs/b.md"),
    ("an escaped quote before a substitution", "gh pr edit 12 --title it\\'s --repo $(echo o/x) --body-file /abs/b.md"),
    ("a heredoc in the same command", "cat > b.md <<'EOF'\n(x)\nEOF\ngh pr edit 12 --repo acme/w --body-file b.md"),
    ("a ${...} expansion with a # inside it", "gh pr edit 5 --repo acme/w --body-file /abs/good.md --title ${X:- #}$(cp bad.md good.md)"),
    ("a $VAR title", 'gh pr edit 5 --repo acme/w --title "$T" --body-file /abs/b.md'),
    ("a brace expansion", "gh pr edit 5 --repo acme/w --body-file=/abs/{good,bad}.md"),
    ("a short flag with its value attached", "gh pr edit -tX --body-file /abs/bad.md"),
    ("an attached -F value", "gh pr edit -Fbad.md 5"),
    ("a flag gh pr edit does not define", "gh pr edit 5 --repo acme/w --bogus x --body-file /abs/b.md"),
    ("a boolean flag given another value", "gh pr create -R acme/w -H feat/x -t t --draft=maybe -F /abs/b.md"),
    ("gh named by its path", "/usr/bin/gh pr edit 5 --repo acme/w --body-file /abs/b.md"),
    ("an environment prefix", "GH_REPO=o/other gh pr edit 5 --body-file /abs/b.md"),
    ("--repo before the subcommand", "gh pr --repo acme/w edit 5 --body-file /abs/b.md"),
]
for why, command in HELD:
    verdict, stderr, called = pr_command(command, 0)
    expect("pr: held: " + why, verdict == "BLOCK" and not called, True)

# A broken gate holds the command: each hook runs beside a gitcmd.py that raises, which stands in for
# any defect of its analyzer, and a PreToolUse hook blocks only on exit 2.
for script, command in ((PUSH_GATE, "git push origin feat/x"), (COMMIT_GATE, "git commit -m x")):
    broken = tempfile.mkdtemp(prefix="broken-gate-")
    shutil.copy(script, broken)
    shutil.copy(os.path.join(HERE, "gitcmd.py"), broken)
    with open(os.path.join(broken, "gitcmd.py"), "w") as f:
        f.write('raise RuntimeError("analyzer defect")\n')
    result = gate_result(os.path.join(broken, os.path.basename(script)), command)
    expect("fail closed: " + os.path.basename(script) + " blocks when its analyzer fails",
           result.returncode == 2 and "the gate's own analyzer failed" in result.stderr, True)

# An event a gate cannot read holds the command: it mentions the subcommand, so it passes the fast
# path, and is not the hook event shape.
for script, command in ((PUSH_GATE, "git push"), (COMMIT_GATE, "git commit")):
    for label, event in (("invalid JSON", command + " {bad json"), ("a list", json.dumps([command])),
                         ("a string tool_input", json.dumps({"tool_input": command})),
                         ("without tool_input", json.dumps({"command": command})),
                         ("without a command", json.dumps({"tool_input": {"cmd": command}})),
                         ("a null command", json.dumps({"tool_input": {"command": None, "d": command}}))):
        result = subprocess.run([script], input=event, capture_output=True, text=True)
        expect("fail closed: %s blocks a bad event: %s" % (os.path.basename(script), label),
               result.returncode == 2 and "the gate's own analyzer failed" in result.stderr, True)

# A stalled analyzer holds the command at the gate's own deadline; the copy's deadline is cut to 1 s.
for script, command in ((PUSH_GATE, "git push origin feat/x"), (COMMIT_GATE, "git commit -m x")):
    stalled = tempfile.mkdtemp(prefix="stalled-gate-")
    name = os.path.basename(script)
    with open(script) as f:
        source = f.read()
    with open(os.path.join(stalled, name), "w") as f:
        f.write(source.replace("\ntimeout 570 python3 ", "\ntimeout 1 python3 "))
    os.chmod(os.path.join(stalled, name), 0o755)
    with open(os.path.join(stalled, "gitcmd.py"), "w") as f:
        f.write("import time\ntime.sleep(20)\n")
    result = gate_result(os.path.join(stalled, name), command)
    expect("deadline: " + name + " blocks when its analyzer stalls",
           result.returncode == 2 and "570 s deadline" in result.stderr, True)

# The commit gate removes its temporary directories when its deadline ends it. `timeout` signals its child
# and then its process group, so a second SIGTERM can land in the middle of the removal: here it always
# does, and the analyzer sends both itself, so the case waits for no clock.
ended = tempfile.mkdtemp(prefix="ended-gate-")
shutil.copy(COMMIT_GATE, ended)
mark = os.path.join(ended, "made")
with open(os.path.join(ended, "gitcmd.py"), "w") as f:
    f.write("import os, shutil, signal, tempfile\nd = tempfile.mkdtemp()\nwith open(%r, 'w') as f:\n    f.write(d)\n"
            "try:\n    os.kill(os.getpid(), signal.SIGTERM)\nfinally:\n    os.kill(os.getpid(), signal.SIGTERM)\n    shutil.rmtree(d)\n" % mark)
gate_result(os.path.join(ended, "pre-commit-gate.sh"), "git commit -m x")
with open(mark) as f:
    made = f.read()
expect("deadline: pre-commit-gate.sh removes its temporary directory when ended", os.path.exists(made), False)

# The Claude Code, Codex and OpenCode bindings each give a gate more time than its own deadline.
ROOT = os.path.dirname(os.path.dirname(HERE))
with open(os.path.join(ROOT, ".claude", "settings.json")) as f:
    settings = json.load(f)
with open(os.path.join(ROOT, ".codex", "config.toml"), "rb") as f:
    codex = tomllib.load(f)
with open(os.path.join(ROOT, ".opencode", "plugins", "umbrella-gates.ts")) as f:
    opencode = int(re.search(r"^const GATE_TIMEOUT_MS = (\d+);", f.read(), re.M).group(1)) // 1000
per_hook = {harness: {os.path.basename(hook["command"].rstrip('"')): hook.get("timeout")
                      for group in config["hooks"]["PreToolUse"] for hook in group["hooks"]}
            for harness, config in (("claude", settings), ("codex", codex))}
per_hook["opencode"] = {os.path.basename(script): opencode for script in (PUSH_GATE, COMMIT_GATE)}
for harness, limits in per_hook.items():
    for script in (PUSH_GATE, COMMIT_GATE):
        name = os.path.basename(script)
        with open(script) as f:
            deadline = re.search(r"^timeout (\d+) python3 ", f.read(), re.M)
        expect("deadline: %s gives %s more time than its deadline" % (harness, name),
               deadline is not None and (limits.get(name) or 0) > int(deadline.group(1)), True)

# The installer gives every module store the hooks, a retired submodule's included: its store keeps a
# core.worktree that is gone.
clone = tempfile.mkdtemp(prefix="install-hooks-")
subprocess.run(["git", "init", "-q", clone], check=True)
stores = [os.path.join(clone, ".git", "modules", name) for name in ("live", "retired")]
for store in stores:
    subprocess.run(["git", "init", "-q", "--bare", store], check=True)
for key, value in (("core.bare", "false"), ("core.worktree", "../../../retired")):
    subprocess.run(["git", "config", "--file", os.path.join(stores[1], "config"), key, value], check=True)
result = subprocess.run(["bash", os.path.join(ROOT, "scripts", "install-hooks.sh"), clone], capture_output=True, text=True)
expect("install-hooks: a store whose worktree is gone does not stop it (%s)" % result.stderr.strip(), result.returncode, 0)
expect("install-hooks: every store runs the clone's hooks",
       [subprocess.run(["git", "config", "--file", os.path.join(store, "config"), "core.hooksPath"], capture_output=True, text=True).stdout.strip() for store in stores],
       [os.path.join(os.path.realpath(clone), "hooks", "hop")] * 2)

print("\n%d case(s), %d failure(s)" % (ran, len(failures)))
for failure in failures:
    print("  FAILED:", failure)
sys.exit(1 if failures else 0)
