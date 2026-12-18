#!/usr/bin/env python3
"""design-contract.py — the judge behind design-contract.sh (design/checks.md A.14).

Reads DESIGN.cue, the pinned spec protocol schema (`#MethodTable`, `_role`), the declared
`#Name:` definitions of the pinned spec schema, and design/method-shape-baseline.tsv.
"""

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


def parse_design(text):
    rows = {}
    for line in block(text, "_method: {"):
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


def parse_contract(text):
    rows = {}
    for line in block(text, "#MethodTable: {"):
        m = ROW.match(line)
        if not m:
            continue
        name, body = m.group(1), m.group(2)
        role = re.search(r'role:\s*"([a-z]+)"', body)
        inp = re.search(r'input:\s*"#([A-Za-z_]+)"', body)
        outp = re.search(r'output:\s*"#([A-Za-z_]+)"', body)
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


def judge(design_text, contract_text, declared_text, baseline_path):
    """Return the list of findings (empty when the control passes).

    DESIGN leads and the contract follows (C3): a role or a method row DESIGN.cue states ahead of
    the pinned contract passes only with its baseline row (`role:<word>`, `method:<word>`) naming
    its tracker, and that row fails once the contract matches. A contract ahead of DESIGN, or one
    that drifts from it without such a row, always fails.
    """
    findings = []
    baseline = read_baseline(baseline_path)
    ahead_roles, ahead_methods, shapes = split_baseline(baseline)
    d_methods = parse_design(design_text)
    c_methods = parse_contract(contract_text)
    if not d_methods:
        return ["DESIGN.cue _method table parsed no rows"]
    if not c_methods:
        return ["the pinned protocol schema #MethodTable parsed no rows"]

    for name in sorted(set(d_methods) - set(c_methods)):
        if name not in ahead_methods:
            findings.append("method %r is in DESIGN.cue _method and absent from the contract's #MethodTable (add it to the contract, or add a baseline row method:%s with its tracker issue)" % (name, name))
    for name in sorted(set(c_methods) - set(d_methods)):
        findings.append("method %r is in the contract's #MethodTable and absent from DESIGN.cue _method" % name)
    for name in sorted(set(d_methods) & set(c_methods)):
        diffs = row_diffs(name, d_methods[name], c_methods[name])
        if diffs and name not in ahead_methods:
            findings.extend(diffs)
        if not diffs and name in ahead_methods:
            findings.append("baseline row method:%s: the contract states the row as DESIGN.cue does now — remove the row" % name)
    for name in sorted(ahead_methods - set(d_methods)):
        findings.append("baseline row method:%s: DESIGN.cue _method has no such row — remove the row" % name)

    d_roles = role_words(design_text, "_role: {")
    c_roles = role_words(declared_text, "_role: {")
    if (d_roles - c_roles - ahead_roles) or (c_roles - d_roles):
        findings.append("roles: DESIGN.cue %s, contract %s" % (sorted(d_roles), sorted(c_roles)))
    for role in sorted(ahead_roles & c_roles):
        findings.append("baseline row role:%s: the contract serves the role now — remove the row" % role)
    for role in sorted(ahead_roles - d_roles):
        findings.append("baseline row role:%s: DESIGN.cue _role has no such role — remove the row" % role)

    declared = declared_names(declared_text)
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


def main(argv):
    mode = argv[1]
    design_path, contract_path, declared_path, baseline_path = argv[2:6]
    with open(design_path, encoding="utf-8") as fh:
        design_text = fh.read()
    with open(contract_path, encoding="utf-8") as fh:
        contract_text = fh.read()
    with open(declared_path, encoding="utf-8") as fh:
        declared_text = fh.read()

    if mode == "--self-test":
        return self_test(design_text, contract_text, declared_text, baseline_path)
    if mode == "--emit-baseline":
        declared = declared_names(declared_text)
        d_methods = parse_design(design_text)
        c_methods = parse_contract(contract_text)
        known = read_baseline(baseline_path)
        trackers = {"CheckInput": "spec#715", "BuildInput": "spec#713", "BuildOutput": "spec#713", "VenueOutput": "spec#649"}
        seen = []
        for name, row in d_methods.items():
            for n in (row["input"], row["output"]):
                if n not in declared and n not in seen:
                    seen.append(n)
        ahead_roles = sorted(role_words(design_text, "_role: {") - role_words(declared_text, "_role: {"))
        ahead_methods = sorted(n for n in d_methods if n not in c_methods or row_diffs(n, d_methods[n], c_methods[n]))
        print("# design/method-shape-baseline.tsv — what DESIGN.cue's method table states ahead of the pinned spec contract.")
        print("#")
        print("# design-contract.sh (design/checks.md A.14) reads this file. DESIGN leads and the contract follows (C3):")
        print("# a `role:<word>` row admits a role DESIGN.cue states and the contract does not serve yet; a `method:<word>`")
        print("# row admits a method row DESIGN.cue states that the contract lacks or states otherwise; a `#Name` row admits")
        print("# an input or output shape the spec schema does not declare yet. Anything else that differs fails, and a")
        print("# row whose entry the contract now matches fails (remove it). Rows leave as their tracker issues land; this")
        print("# file only shrinks. One row: key<TAB>tracker.")
        for r in ahead_roles:
            print("role:%s\t%s" % (r, known.get("role:" + r, "TRACKER")))
        for m in ahead_methods:
            print("method:%s\t%s" % (m, known.get("method:" + m, "TRACKER")))
        for n in sorted(seen):
            print("#%s\t%s" % (n, known.get(n, trackers.get(n, "spec#721"))))
        return 0

    findings = judge(design_text, contract_text, declared_text, baseline_path)
    if findings:
        for f in findings:
            print("FAIL design-contract: " + f)
        print("design-contract: FAILED (%d finding(s))" % len(findings))
        return 1
    d = parse_design(design_text)
    ahead_roles, ahead_methods, _ = split_baseline(read_baseline(baseline_path))
    print("PASS design-contract: %d method rows, %d roles (%d role(s) and %d method row(s) DESIGN states ahead of the contract, each a baseline row); every method name the schema does not declare is a baseline row" % (len(d), len(role_words(design_text, "_role: {")), len(ahead_roles), len(ahead_methods)))
    return 0


def self_test(design_text, contract_text, declared_text, baseline_path):
    base = read_baseline(baseline_path)
    tmp = baseline_path + ".selftest"
    with open(tmp, "w", encoding="utf-8") as fh:
        for n, t in base.items():
            fh.write("#%s\t%s\n" % (n, t))
    fail = 0

    def expect_pass(name, d, c, decl, bl=tmp):
        f = judge(d, c, decl, bl)
        if f:
            print("FAIL self-test %s: expected pass, got %s" % (name, f[:2]))
            return 1
        print("PASS self-test %s" % name)
        return 0

    def expect_fail(name, d, c, decl, needle, bl=tmp):
        f = judge(d, c, decl, bl)
        if not any(needle in x for x in f):
            print("FAIL self-test %s: expected a finding with %r, got %s" % (name, needle, f[:2]))
            return 1
        print("PASS self-test %s" % name)
        return 0

    fail += expect_pass("the shipped table and schema pass", design_text, contract_text, declared_text)
    # 0b. the schema package's own role table is what the check reads: a drifted role word there fails,
    # even though the protocol schema file carries no `_role: {` line (it lives in another schema file)
    mut_decl = declared_text.replace("_role: {kind: {}, verb:", "_role: {kind: {}, verbx:", 1)
    if mut_decl == declared_text:
        print("FAIL self-test: fixture did not mutate the schema package's _role table")
        fail += 1
    else:
        fail += expect_fail("a drifted role in the schema package's _role table fails", design_text, contract_text, mut_decl, "roles:")
    # 1. a drifted role in the contract: the check is the DESIGN.cue row role, flipped
    mut = design_text.replace('check:      {role: "verb"', 'check:      {role: "kind"', 1)
    if mut == design_text:
        print("FAIL self-test: fixture did not change the check row")
        fail += 1
    else:
        fail += expect_fail("a drifted role fails", mut, contract_text, declared_text, "role:")
    # 2. a missing method row: drop the `audit` row from the contract table text
    mut = re.sub(r"(?m)^\taudit: \{.*\n", "", contract_text, count=1)
    if mut == contract_text:
        print("FAIL self-test: fixture did not remove the audit row")
        fail += 1
    else:
        fail += expect_fail("a missing method fails", design_text, mut, declared_text, "method 'audit'")
    # 3. a new undeclared shape name: rename an output in both tables to an undeclared name
    mut_d = design_text.replace("output: #CheckOutput", "output: #CheckOutputX", 1)
    mut_c = contract_text.replace('output: "#CheckOutput"', 'output: "#CheckOutputX"', 1)
    fail += expect_fail("a new undeclared shape fails", mut_d, mut_c, declared_text, "#CheckOutputX")
    # 4. a baseline row that is no longer needed: declare a baseline name in the schema text
    if base:
        one = sorted(base)[0]
        decl = declared_text + "\n#%s: {}\n" % one
        fail += expect_fail("a stale baseline row fails", design_text, contract_text, decl, "baseline row #%s" % one)
        # 5. a missing baseline row for a known undeclared name: empty baseline
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write("")
        fail += expect_fail("a known undeclared name without a baseline row fails", design_text, contract_text, declared_text, "#%s" % one)

    def with_rows(*rows):
        """The shipped baseline plus `rows` (key, tracker), written to the self-test copy."""
        with open(tmp, "w", encoding="utf-8") as fh:
            for n, t in base.items():
                fh.write("%s\t%s\n" % (n if n.startswith(("role:", "method:")) else "#" + n, t))
            for n, t in rows:
                fh.write("%s\t%s\n" % (n, t))
        return tmp

    # 6-8. a role DESIGN.cue states ahead of the contract: it fails without its row, passes with it,
    # and its row fails once the contract serves the role
    ahead = design_text.replace("_role: {kind: {},", "_role: {kind: {}, selftestrole: {},", 1)
    if ahead == design_text:
        print("FAIL self-test: fixture did not add a role to DESIGN.cue's _role")
        fail += 1
    else:
        fail += expect_fail("a DESIGN-ahead role without a baseline row fails", ahead, contract_text, declared_text, "roles:", with_rows())
        fail += expect_pass("a DESIGN-ahead role with its baseline row passes", ahead, contract_text, declared_text, with_rows(("role:selftestrole", "spec#1")))
        served = declared_text.replace("_role: {kind: {},", "_role: {kind: {}, selftestrole: {},", 1)
        fail += expect_fail("a role row the contract now serves fails", ahead, contract_text, served, "baseline row role:selftestrole", with_rows(("role:selftestrole", "spec#1")))
    fail += expect_fail("a role row DESIGN.cue does not state fails", design_text, contract_text, declared_text, "baseline row role:selftestnone", with_rows(("role:selftestnone", "spec#1")))
    # 9. a role the contract serves and DESIGN.cue does not: the contract ahead of DESIGN always fails
    extra = declared_text.replace("_role: {kind: {},", "_role: {kind: {}, selftestextra: {},", 1)
    fail += expect_fail("a contract-ahead role fails, whatever the baseline", design_text, contract_text, extra, "roles:", with_rows(("role:selftestextra", "spec#1")))
    # 10-12. a method row DESIGN.cue states otherwise than the contract (the check row's role flipped)
    drift = design_text.replace('check:      {role: "verb"', 'check:      {role: "kind"', 1)
    fail += expect_pass("a DESIGN-ahead method row with its baseline row passes", drift, contract_text, declared_text, with_rows(("method:check", "spec#1")))
    fail += expect_fail("a method row the contract now states as DESIGN.cue does fails", design_text, contract_text, declared_text, "baseline row method:check", with_rows(("method:check", "spec#1")))
    fail += expect_fail("a method row DESIGN.cue does not state fails", design_text, contract_text, declared_text, "baseline row method:selftestnone", with_rows(("method:selftestnone", "spec#1")))
    # 13-14. a method DESIGN.cue states and the contract lacks: fails without its row, passes with it
    new_row = '\tselftestmethod: {role: "verb", input: #CheckInput, output: #CheckOutput}\n'
    added = re.sub(r'(?m)^(\tcheck:\s*\{role: "verb".*\n)', lambda m: m.group(1) + new_row, design_text, count=1)
    if added == design_text:
        print("FAIL self-test: fixture did not add a method row to DESIGN.cue's _method")
        fail += 1
    else:
        fail += expect_fail("a DESIGN-ahead method without a baseline row fails", added, contract_text, declared_text, "method 'selftestmethod'", with_rows())
        fail += expect_pass("a DESIGN-ahead method with its baseline row passes", added, contract_text, declared_text, with_rows(("method:selftestmethod", "spec#1")))
    # 15. a method the contract states and DESIGN.cue lacks: the contract ahead always fails
    lacking = re.sub(r"(?m)^\taudit:\s*\{.*\n", "", design_text, count=1)
    if lacking == design_text:
        print("FAIL self-test: fixture did not remove the audit row from DESIGN.cue's _method")
        fail += 1
    else:
        fail += expect_fail("a contract-ahead method fails, whatever the baseline", lacking, contract_text, declared_text, "absent from DESIGN.cue _method", with_rows(("method:audit", "spec#1")))
    # 16. a row with no tracker issue is refused when the file is read
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write("role:selftestrole\tTRACKER\n")
    try:
        read_baseline(tmp)
        print("FAIL self-test a baseline row without a tracker issue: expected refusal, got none")
        fail += 1
    except SystemExit:
        print("PASS self-test a baseline row without a tracker issue is refused")
    try:
        import os
        os.remove(tmp)
    except OSError:
        pass
    print("design-contract self-test: %s" % ("OK" if fail == 0 else "%d failure(s)" % fail))
    return 0 if fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
