#!/usr/bin/env python3
"""design-contract.py — the judge behind design-contract.sh (design/checks.md A.14).

Reads DESIGN.cue, the pinned spec protocol schema (`#MethodTable`, `_role`), the declared
`#Name:` definitions of the pinned spec schema, and design/method-shape-baseline.tsv.
"""

import re
import sys

ROW = re.compile(r"^\s*([a-z_]+):\s*\{(.*)\}\s*(?://.*)?$")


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
                if len(parts) < 2 or not parts[1].strip():
                    raise SystemExit("design-contract: malformed baseline row: %r" % line)
                rows[parts[0].lstrip("#")] = parts[1]
    except FileNotFoundError:
        pass
    return rows


def judge(design_text, contract_text, declared_text, baseline_path):
    """Return the list of findings (empty when the control passes)."""
    findings = []
    d_methods = parse_design(design_text)
    c_methods = parse_contract(contract_text)
    if not d_methods:
        return ["DESIGN.cue _method table parsed no rows"]
    if not c_methods:
        return ["the pinned protocol schema #MethodTable parsed no rows"]

    baseline = read_baseline(baseline_path)
    absent = set(d_methods) - set(c_methods)
    for name in sorted(absent):
        if "method:" + name not in baseline:
            findings.append("method %r is in DESIGN.cue _method and absent from the contract's #MethodTable (add the contract row, or add a baseline row `method:%s` with its tracker issue)" % (name, name))
    for key in sorted(k for k in baseline if k.startswith("method:")):
        if key[len("method:"):] not in absent:
            findings.append("baseline row %s: the contract's #MethodTable carries the method now, or DESIGN.cue no longer has it — remove the row" % key)
    for name in sorted(set(c_methods) - set(d_methods)):
        findings.append("method %r is in the contract's #MethodTable and absent from DESIGN.cue _method" % name)
    for name in sorted(set(d_methods) & set(c_methods)):
        if d_methods[name]["role"] != c_methods[name]["role"]:
            findings.append("method %r role: DESIGN.cue %r, contract %r" % (name, d_methods[name]["role"], c_methods[name]["role"]))
        if d_methods[name]["stream"] != c_methods[name]["stream"]:
            findings.append("method %r stream: DESIGN.cue %s, contract %s" % (name, d_methods[name]["stream"], c_methods[name]["stream"]))
        for side in ("input", "output"):
            if d_methods[name][side] != c_methods[name][side]:
                findings.append("method %r %s: DESIGN.cue #%s, contract #%s" % (name, side, d_methods[name][side], c_methods[name][side]))

    d_roles = role_words(design_text, "_role: {")
    c_roles = role_words(declared_text, "_role: {")
    if d_roles != c_roles:
        findings.append("roles: DESIGN.cue %s, contract %s" % (sorted(d_roles), sorted(c_roles)))

    declared = declared_names(declared_text)
    named = {}
    for name, row in d_methods.items():
        named.setdefault(row["input"], name)
        named.setdefault(row["output"], name)
    missing = {n for n in named if n not in declared}
    for n in sorted(missing - set(baseline)):
        findings.append("method %r names #%s, which the pinned spec schema declares nowhere (add it, or add a baseline row with its tracker issue)" % (named[n], n))
    for n in sorted(k for k in baseline if not k.startswith("method:") and k not in missing):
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
        trackers = {"CheckInput": "spec#715", "BuildInput": "spec#713", "BuildOutput": "spec#713", "VenueOutput": "spec#649"}
        seen = []
        for name, row in d_methods.items():
            for n in (row["input"], row["output"]):
                if n not in declared and n not in seen:
                    seen.append(n)
        print("# design/method-shape-baseline.tsv — the method-table shapes the pinned spec schema does not declare yet.")
        print("#")
        print("# design-contract.sh (design/checks.md A.14) reads this file: a name here may be undeclared;")
        print("# any OTHER undeclared name fails, and a row whose shape the schema now declares fails (remove it).")
        print("# Rows leave as their tracker issues land; this file only shrinks. One row: name<TAB>tracker.")
        for n in sorted(seen):
            print("#%s\t%s" % (n, trackers.get(n, "spec#721")))
        return 0

    findings = judge(design_text, contract_text, declared_text, baseline_path)
    if findings:
        for f in findings:
            print("FAIL design-contract: " + f)
        print("design-contract: FAILED (%d finding(s))" % len(findings))
        return 1
    d = parse_design(design_text)
    print("PASS design-contract: %d method rows, %d roles; every method name the schema does not declare is a baseline row" % (len(d), len(role_words(design_text, "_role: {"))))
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
    # 2b. a method DESIGN.cue states and the contract lacks is admitted only by its tracked baseline row,
    # and a row for a method the contract carries (or DESIGN.cue dropped) is stale
    if mut != contract_text:
        with open(tmp, "w", encoding="utf-8") as fh:
            for n, t in base.items():
                fh.write("#%s\t%s\n" % (n, t))
            fh.write("method:audit\ttest#1\n")
        fail += expect_pass("a tracked method row admits a method the contract lacks", design_text, mut, declared_text)
        fail += expect_fail("a method row for a method the contract carries fails", design_text, contract_text, declared_text, "baseline row method:audit")
        with open(tmp, "w", encoding="utf-8") as fh:
            for n, t in base.items():
                fh.write("#%s\t%s\n" % (n, t))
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
    try:
        import os
        os.remove(tmp)
    except OSError:
        pass
    print("design-contract self-test: %s" % ("OK" if fail == 0 else "%d failure(s)" % fail))
    return 0 if fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
