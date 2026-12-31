#!/usr/bin/env python3
"""design-contract.py — the judge behind design-contract.sh (design/checks.md A.14).

Reads DESIGN.cue, the pinned spec schema package (its `method` table, its `_role` table and its
declared `#Name:` definitions) and design/method-shape-baseline.tsv.
"""

import os
import re
import sys

ROW = re.compile(r"^\s*([a-z_]+):\s*\{(.*)\}\s*(?://.*)?$")
TRACKER = re.compile(r"^([a-z0-9_.-]+/)?[a-z0-9_.-]+#[0-9]+$")


def block(text, opener):
    """The lines of the `opener` block (e.g. `_method: {`) up to its closing `}` at column 0."""
    lines = text.splitlines()
    out, inside = [], False
    for line in lines:
        if not inside:
            if line.startswith(opener):
                inside = True
                rest = line[len(opener):].strip()
                if rest.startswith("}"):
                    return out
                if rest:
                    out.append(rest)
            continue
        if line.startswith("}"):
            break
        out.append(line)
    if not inside:
        raise SystemExit("design-contract: block %r not found" % opener)
    return out


DESIGN_TABLE = "_method: {"
CONTRACT_TABLE = "method: {"


def parse_table(text, opener):
    """The rows of a method table; DESIGN.cue and the contract write them in one form."""
    rows = {}
    for line in block(text, opener):
        m = ROW.match(line)
        if not m:
            continue
        name, body = m.group(1), m.group(2)
        role = re.search(r'role:\s*"([a-z]+)"', body)
        inp = re.search(r"input:\s*#([A-Za-z_]+)", body)
        outp = re.search(r"output:\s*#([A-Za-z_]+)", body)
        if not (role and inp and outp):
            continue
        rows[name] = {
            "role": role.group(1),
            "input": inp.group(1),
            "output": outp.group(1),
            "stream": re.search(r"stream:\s*true", body) is not None,
        }
    return rows


def role_words(text, opener):
    for line in text.splitlines():
        if line.startswith(opener):
            body = line[len(opener):]
            return set(re.findall(r"([a-z_]+):\s*\{", body))
    raise SystemExit("design-contract: table %r not found" % opener)


def declared_names(text):
    return set(re.findall(r"(?m)^#([A-Za-z_][A-Za-z0-9_]*):", text))


def read_baseline(path):
    rows = {}
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.rstrip("\n")
                if not line or line == "#" or line.startswith("# "):
                    continue
                parts = line.split("\t")
                if len(parts) < 2 or not TRACKER.match(parts[1].strip()):
                    raise SystemExit("design-contract: malformed baseline row (key<TAB>tracker, the tracker an issue such as spec#721): %r" % line)
                rows[parts[0].lstrip("#")] = parts[1]
    except FileNotFoundError:
        pass
    return rows


def baseline_text(design_text, contract_text, path):
    """The baseline for this table and contract: the file's own header, which has no second copy, then the rows."""
    header = []
    try:
        with open(path, encoding="utf-8") as fh:
            header = [line for line in fh if line == "#\n" or line.startswith("# ")]
    except FileNotFoundError:
        pass
    return "".join(header) + "".join("%s\t%s\n" % row for row in baseline_rows(design_text, contract_text, read_baseline(path)))


def split_baseline(baseline):
    """The baseline's three row kinds: DESIGN-ahead roles, DESIGN-ahead method rows, undeclared shapes."""
    roles = {k[len("role:"):] for k in baseline if k.startswith("role:")}
    methods = {k[len("method:"):] for k in baseline if k.startswith("method:")}
    shapes = {k for k in baseline if not k.startswith(("role:", "method:"))}
    return roles, methods, shapes


def row_diffs(name, d_row, c_row):
    out = []
    if d_row["role"] != c_row["role"]:
        out.append("method %r role: DESIGN.cue %r, contract %r" % (name, d_row["role"], c_row["role"]))
    if d_row["stream"] != c_row["stream"]:
        out.append("method %r stream: DESIGN.cue %s, contract %s" % (name, d_row["stream"], c_row["stream"]))
    for side in ("input", "output"):
        if d_row[side] != c_row[side]:
            out.append("method %r %s: DESIGN.cue #%s, contract #%s" % (name, side, d_row[side], c_row[side]))
    return out


def judge(design_text, contract_text, baseline_path):
    """Return the list of findings (empty when the control passes).

    DESIGN leads and the contract follows (C3): a role or a method row DESIGN.cue states ahead of
    the pinned contract, or a method it has dropped, passes only with its baseline row (`role:<word>`,
    `method:<word>`) naming its tracker, and that row fails once the contract matches. Every other
    difference fails.
    """
    findings = []
    baseline = read_baseline(baseline_path)
    ahead_roles, ahead_methods, shapes = split_baseline(baseline)
    d_methods = parse_table(design_text, DESIGN_TABLE)
    c_methods = parse_table(contract_text, CONTRACT_TABLE)
    if not d_methods:
        return ["DESIGN.cue _method table parsed no rows"]
    if not c_methods:
        return ["the pinned spec schema's method table parsed no rows"]

    for name in sorted(set(d_methods) - set(c_methods)):
        if name not in ahead_methods:
            findings.append("method %r is in DESIGN.cue _method and absent from the contract's method table (add the contract row, or add a baseline row `method:%s` with its tracker issue)" % (name, name))
    for name in sorted(set(c_methods) - set(d_methods) - ahead_methods):
        findings.append("method %r is in the contract's method table and absent from DESIGN.cue _method (if DESIGN dropped it, add a baseline row `method:%s` with the tracker issue that drops it from the contract)" % (name, name))
    for name in sorted(set(d_methods) & set(c_methods)):
        diffs = row_diffs(name, d_methods[name], c_methods[name])
        if diffs and name not in ahead_methods:
            findings.extend(diffs)
        if not diffs and name in ahead_methods:
            findings.append("baseline row method:%s: the contract states the row as DESIGN.cue does now — remove the row" % name)
    for name in sorted(ahead_methods - set(d_methods) - set(c_methods)):
        findings.append("baseline row method:%s: neither DESIGN.cue nor the contract has the method — remove the row" % name)

    d_roles = role_words(design_text, "_role: {")
    c_roles = role_words(contract_text, "_role: {")
    if (d_roles - c_roles - ahead_roles) or (c_roles - d_roles):
        findings.append("roles: DESIGN.cue %s, contract %s" % (sorted(d_roles), sorted(c_roles)))
    for role in sorted(ahead_roles & c_roles):
        findings.append("baseline row role:%s: the contract serves the role now — remove the row" % role)
    for role in sorted(ahead_roles - d_roles):
        findings.append("baseline row role:%s: DESIGN.cue _role has no such role — remove the row" % role)

    declared = declared_names(contract_text)
    named = {}
    for name, row in d_methods.items():
        named.setdefault(row["input"], name)
        named.setdefault(row["output"], name)
    missing = {n for n in named if n not in declared}
    for n in sorted(missing - shapes):
        findings.append("method %r names #%s, which the pinned spec schema declares nowhere (add it, or add a baseline row with its tracker issue)" % (named[n], n))
    for n in sorted(shapes - missing):
        findings.append("baseline row #%s: the pinned spec schema declares it now — remove the row" % n)
    return findings


def baseline_rows(design_text, contract_text, known):
    """The baseline's rows for this table and contract, as (key, tracker): the tracker `known` holds,
    or the placeholder TRACKER, which read_baseline refuses until an issue stands there."""
    declared = declared_names(contract_text)
    d_methods = parse_table(design_text, DESIGN_TABLE)
    c_methods = parse_table(contract_text, CONTRACT_TABLE)
    roles = role_words(design_text, "_role: {") - role_words(contract_text, "_role: {")
    methods = {n for n in d_methods.keys() | c_methods.keys() if d_methods.get(n) != c_methods.get(n)}
    shapes = {n for row in d_methods.values() for n in (row["input"], row["output"]) if n not in declared}
    keys = ["role:" + r for r in sorted(roles)] + ["method:" + m for m in sorted(methods)] + ["#" + n for n in sorted(shapes)]
    return [(k, known.get(k.lstrip("#"), "TRACKER")) for k in keys]


def main(argv):
    mode = argv[1]
    design_path, contract_path, baseline_path = argv[2:5]
    with open(design_path, encoding="utf-8") as fh:
        design_text = fh.read()
    with open(contract_path, encoding="utf-8") as fh:
        contract_text = fh.read()

    if mode == "--self-test":
        return self_test(design_text, contract_text, baseline_path)
    if mode == "--emit-baseline":
        print(baseline_text(design_text, contract_text, baseline_path), end="")
        return 0

    findings = judge(design_text, contract_text, baseline_path)
    if findings:
        for f in findings:
            print("FAIL design-contract: " + f)
        print("design-contract: FAILED (%d finding(s))" % len(findings))
        return 1
    d = parse_table(design_text, DESIGN_TABLE)
    ahead_roles, ahead_methods, _ = split_baseline(read_baseline(baseline_path))
    print("PASS design-contract: %d method rows, %d roles (%d role(s) and %d method row(s) in which the contract does not follow DESIGN yet, each a baseline row); every method name the schema does not declare is a baseline row" % (len(d), len(role_words(design_text, "_role: {")), len(ahead_roles), len(ahead_methods)))
    return 0


def self_test(design_text, contract_text, baseline_path):
    base = read_baseline(baseline_path)
    tmp = baseline_path + ".selftest"
    with open(tmp, "w", encoding="utf-8") as fh:
        for n, t in base.items():
            fh.write("#%s\t%s\n" % (n, t))
    fail = 0

    def expect_pass(name, d, c, bl=tmp):
        f = judge(d, c, bl)
        if f:
            print("FAIL self-test %s: expected pass, got %s" % (name, f[:2]))
            return 1
        print("PASS self-test %s" % name)
        return 0

    def expect_fail(name, d, c, needle, bl=tmp):
        f = judge(d, c, bl)
        if not any(needle in x for x in f):
            print("FAIL self-test %s: expected a finding with %r, got %s" % (name, needle, f[:2]))
            return 1
        print("PASS self-test %s" % name)
        return 0

    fail += expect_pass("the shipped table and schema pass", design_text, contract_text)
    # 0b. a drifted role word in the schema package's own role table fails
    mut_decl = contract_text.replace("_role: {kind: {},", "_role: {kindx: {},", 1)
    if mut_decl == contract_text:
        print("FAIL self-test: fixture did not mutate the schema package's _role table")
        fail += 1
    else:
        fail += expect_fail("a drifted role in the schema package's _role table fails", design_text, mut_decl, "roles:")
    # 1. a drifted role in the contract: the check is the DESIGN.cue row role, flipped
    mut = design_text.replace('check:      {role: "verb"', 'check:      {role: "kind"', 1)
    if mut == design_text:
        print("FAIL self-test: fixture did not change the check row")
        fail += 1
    else:
        fail += expect_fail("a drifted role fails", mut, contract_text, "role:")
    # 2. a missing method row: drop the `report` row from the contract table text
    mut = re.sub(r"(?m)^\treport:\s*\{.*\n", "", contract_text, count=1)
    if mut == contract_text:
        print("FAIL self-test: fixture did not remove the report row")
        fail += 1
    else:
        fail += expect_fail("a missing method fails", design_text, mut, "method 'report'")
    def with_rows(*rows):
        """The shipped baseline plus `rows` (key, tracker), written to the self-test copy."""
        with open(tmp, "w", encoding="utf-8") as fh:
            for n, t in base.items():
                fh.write("%s\t%s\n" % (n if n.startswith(("role:", "method:")) else "#" + n, t))
            for n, t in rows:
                fh.write("%s\t%s\n" % (n, t))
        return tmp

    # 2b. a method DESIGN.cue states and the contract lacks is admitted only by its tracked baseline row,
    # and a row for a method the contract carries is stale
    if mut != contract_text:
        fail += expect_pass("a tracked method row admits a method the contract lacks", design_text, mut, with_rows(("method:report", "test#1")))
        fail += expect_fail("a method row for a method the contract carries fails", design_text, contract_text, "baseline row method:report", with_rows(("method:report", "test#1")))
        with_rows()
    # 3. a new undeclared shape name: rename an output in both tables to an undeclared name
    mut_d = design_text.replace("output: #CheckOutput", "output: #CheckOutputX", 1)
    mut_c = contract_text.replace("output: #CheckOutput", "output: #CheckOutputX", 1)
    fail += expect_fail("a new undeclared shape fails", mut_d, mut_c, "#CheckOutputX")
    # 4-5. a shape the schema does not declare fails without its baseline row and passes with it, and
    # a row for a shape the schema declares is stale
    undeclared = re.sub(r"(?m)^#CheckOutput:", "#CheckOutputGone:", contract_text)
    if undeclared == contract_text:
        print("FAIL self-test: fixture did not remove #CheckOutput from the schema")
        fail += 1
    else:
        fail += expect_fail("an undeclared shape without a baseline row fails", design_text, undeclared, "#CheckOutput", with_rows())
        fail += expect_pass("an undeclared shape with its baseline row passes", design_text, undeclared, with_rows(("#CheckOutput", "spec#1")))
        fail += expect_fail("a stale baseline row fails", design_text, contract_text, "baseline row #CheckOutput", with_rows(("#CheckOutput", "spec#1")))

    # 6-8. a role DESIGN.cue states ahead of the contract: it fails without its row, passes with it,
    # and its row fails once the contract serves the role
    ahead = design_text.replace("_role: {kind: {},", "_role: {kind: {}, selftestrole: {},", 1)
    if ahead == design_text:
        print("FAIL self-test: fixture did not add a role to DESIGN.cue's _role")
        fail += 1
    else:
        fail += expect_fail("a DESIGN-ahead role without a baseline row fails", ahead, contract_text, "roles:", with_rows())
        fail += expect_pass("a DESIGN-ahead role with its baseline row passes", ahead, contract_text, with_rows(("role:selftestrole", "spec#1")))
        served = contract_text.replace("_role: {kind: {},", "_role: {kind: {}, selftestrole: {},", 1)
        fail += expect_fail("a role row the contract now serves fails", ahead, served, "baseline row role:selftestrole", with_rows(("role:selftestrole", "spec#1")))
    fail += expect_fail("a role row DESIGN.cue does not state fails", design_text, contract_text, "baseline row role:selftestnone", with_rows(("role:selftestnone", "spec#1")))
    # 9. a role the contract serves and DESIGN.cue does not: the contract ahead of DESIGN always fails
    extra = contract_text.replace("_role: {kind: {},", "_role: {kind: {}, selftestextra: {},", 1)
    fail += expect_fail("a contract-ahead role fails, whatever the baseline", design_text, extra, "roles:", with_rows(("role:selftestextra", "spec#1")))
    # 10-11. a method row DESIGN.cue states otherwise than the contract (the check row's role flipped)
    # passes with its row (arm 1 proves it fails without one); a row naming no DESIGN method fails
    drift = design_text.replace('check:      {role: "verb"', 'check:      {role: "kind"', 1)
    fail += expect_pass("a DESIGN-ahead method row with its baseline row passes", drift, contract_text, with_rows(("method:check", "spec#1")))
    fail += expect_fail("a method row DESIGN.cue does not state fails", design_text, contract_text, "baseline row method:selftestnone", with_rows(("method:selftestnone", "spec#1")))
    # 12. a method the contract states and DESIGN.cue lacks: it fails without its row and passes with it, and the
    # row fails once the contract has dropped the method too
    lacking = re.sub(r"(?m)^\treport:\s*\{.*\n", "", design_text, count=1)
    if lacking == design_text:
        print("FAIL self-test: fixture did not remove the report row from DESIGN.cue's _method")
        fail += 1
    else:
        fail += expect_fail("a method DESIGN.cue lacks fails without a baseline row", lacking, contract_text, "absent from DESIGN.cue _method", with_rows())
        fail += expect_pass("a tracked method row admits a method DESIGN.cue dropped", lacking, contract_text, with_rows(("method:report", "spec#1")))
        fail += expect_fail("a row for a method both have dropped fails", lacking, mut, "neither DESIGN.cue nor the contract", with_rows(("method:report", "spec#1")))
    # 13. a row with no tracker issue is refused when the file is read
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write("role:selftestrole\tTRACKER\n")
    try:
        read_baseline(tmp)
        print("FAIL self-test a baseline row without a tracker issue: expected refusal, got none")
        fail += 1
    except SystemExit:
        print("PASS self-test a baseline row without a tracker issue is refused")
    # 14. the rows as they are printed: a new role, a new method, a changed one, a dropped one and a new shape carry
    # the placeholder, a known row keeps its tracker, and each kind is sorted
    new_role = re.sub(r"(?m)^\tforward:\s*\{.*\n", "", drift, count=1).replace("_role: {kind: {},", "_role: {kind: {}, selftestrole: {},", 1)
    behind = re.sub(r"(?m)^#CheckOutput:", "#CheckOutputGone:", re.sub(r"(?m)^\treport:\s*\{.*\n", "", contract_text, count=1))
    new = {"role:selftestrole": "TRACKER", "method:report": "TRACKER", "method:check": "TRACKER", "method:forward": "TRACKER", "#CheckOutput": "TRACKER"}
    known = {k: t for k, t in base.items() if k not in new and "#" + k not in new}
    want = {**{k if k.startswith(("role:", "method:")) else "#" + k: t for k, t in known.items()}, **new}
    want = [(k, want[k]) for kind in ("role:", "method:", "#") for k in sorted(want) if k.startswith(kind)]
    rows = baseline_rows(new_role, behind, known)
    if rows != want:
        print("FAIL self-test a new baseline row waits for its tracker issue: got %s, want %s" % (rows, want))
        fail += 1
    else:
        print("PASS self-test a new baseline row waits for its tracker issue")
    # 15. the printed baseline keeps every comment line of the file, whatever it says
    notes = ["# selftest: the first line\n", "#\n", "# selftest: the last line\n"]
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write("".join(notes) + "role:selftestrole\tspec#1\n")
    if not baseline_text(design_text, contract_text, tmp).startswith("".join(notes)):
        print("FAIL self-test the printed baseline does not keep the header of the file")
        fail += 1
    else:
        print("PASS self-test the printed baseline keeps the header of the file")
    try:
        os.remove(tmp)
    except OSError:
        pass
    print("design-contract self-test: %s" % ("OK" if fail == 0 else "%d failure(s)" % fail))
    return 0 if fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
