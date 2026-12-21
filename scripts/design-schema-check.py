#!/usr/bin/env python3
"""design-schema-check.py — DESIGN.cue's @owner(spec) definitions equal the pinned contract schema,
or lead it with a tracked row.

DESIGN.cue marks the definitions the contract module implements with `@owner(spec)`; spec/schema/*.cue
declares them under the same name at the pinned spec commit. This leg reads that commit from the
index and its object store (the location scripts/design-module-store.sh states), parses the
top-level field names and requiredness of every definition on both sides, and fails when:

  * an @owner(spec) definition differs from the same-named spec/schema definition in its top-level
    field names or requiredness, or has none, and design/schema-baseline.tsv has no row for it;
  * a baseline row names a definition spec/schema declares as DESIGN.cue does, or one DESIGN.cue does
    not mark @owner(spec) — the baseline only shrinks.

DESIGN leads the contract, so a definition changes there first; its row names the issue that brings
the contract to it.

Usage:
  design-schema-check.py <root>                 -- print FAIL lines; exit 1 on a finding
  design-schema-check.py --emit-baseline <root> -- print the baseline for the current tree
  design-schema-check.py --self-test <root>     -- mutated copies must fail for their reason
"""
import os
import re
import subprocess
import sys

BASELINE = "design/schema-baseline.tsv"

BASELINE_HEADER = """# design/schema-baseline.tsv — the DESIGN.cue @owner(spec) definitions that lead the pinned contract schema.
#
# `scripts/design-schema-check.py` compares every DESIGN.cue definition marked `@owner(spec)` with the
# same-named definition of spec/schema/*.cue at the pinned spec commit (field names and
# requiredness). DESIGN leads the contract: a definition the contract does not declare, or declares
# with other fields, is recorded here as a census row naming the issue that brings the contract to
# it; the gate is green while a row covers the definition and red otherwise. The file can only shrink:
#   * a definition that leads spec/schema and has no row is a finding;
#   * a row whose definition spec/schema declares as DESIGN.cue does, or which DESIGN.cue does not
#     mark @owner(spec), is a finding — lower it in the change that brings the contract to it.
#
# A row is definition, issue: the `#Name` DESIGN.cue defines and the full `owner/repo#n` of its
# tracker. The header is the one this script emits with `--emit-baseline`.
"""


def owner_spec_units(design):
    """Top-level definitions of DESIGN.cue marked @owner(spec): name -> definition text."""
    lines = design.splitlines()
    starts = []
    for i, line in enumerate(lines):
        m = re.match(r"^(?:#([A-Za-z0-9]+)|_[A-Za-z0-9_]*):", line)
        if m:
            starts.append((i, m.group(1)))
    units = {}
    for k, (i, name) in enumerate(starts):
        end = starts[k + 1][0] if k + 1 < len(starts) else len(lines)
        block = "\n".join(lines[i:end])
        if name and re.search(r"@owner\(\s*spec\s*\)", block):
            units[name] = block
    return units


def mask_depth1(block):
    """The block with strings, comments and anything nested inside braces past depth 1 blanked."""
    out = []
    depth = 0
    i = 0
    n = len(block)
    in_str = False
    while i < n:
        c = block[i]
        if in_str:
            if c == "\\" and i + 1 < n:
                out.append(" ")
                out.append(" ")
                i += 2
                continue
            if c == '"':
                in_str = False
                out.append(" ")
                i += 1
                continue
            out.append("\n" if c == "\n" else " ")
            i += 1
            continue
        if c == '"':
            in_str = True
            out.append(" ")
            i += 1
            continue
        if c == "/" and i + 1 < n and block[i + 1] == "/":
            while i < n and block[i] != "\n":
                out.append(" ")
                i += 1
            continue
        if c == "{":
            depth += 1
            out.append(" " if depth > 1 else c)
            i += 1
            continue
        if c == "}":
            depth -= 1
            out.append(" " if depth >= 1 or depth < 0 else c)
            i += 1
            continue
        out.append(c if depth == 1 or depth == 0 else " ")
        i += 1
    return "".join(out)


FIELD = re.compile(r"(?<![A-Za-z0-9_.])([a-z_][A-Za-z0-9_]*)\s*([?!]?)\s*:(?!:)")


def fields_of(block):
    """Top-level fields of a definition: name -> True when required."""
    masked = mask_depth1(block)
    fields = {}
    for m in FIELD.finditer(masked):
        fields.setdefault(m.group(1), m.group(2) != "?")
    return fields


def spec_definitions(schema_texts):
    """spec/schema definitions: name -> (file, fields)."""
    defs = {}
    for filename, text in schema_texts:
        lines = text.splitlines()
        starts = []
        for i, line in enumerate(lines):
            m = re.match(r"^(?:#([A-Za-z0-9]+)|_[A-Za-z0-9_]*):", line)
            if m:
                starts.append((i, m.group(1)))
        for k, (i, name) in enumerate(starts):
            if not name:
                continue
            end = starts[k + 1][0] if k + 1 < len(starts) else len(lines)
            block = "\n".join(lines[i:end])
            defs.setdefault(name, (filename, fields_of(block)))
    return defs


def parse_baseline(text):
    """Rows of design/schema-baseline.tsv: [(name, issue)], plus format findings."""
    rows, findings = [], []
    for ln, raw in enumerate(text.splitlines(), 1):
        if not raw.strip() or raw.startswith("# ") or raw == "#":
            continue
        cols = raw.split("\t")
        if len(cols) != 2:
            findings.append("FAIL %s:%d: a row is definition, issue (two tab-separated columns), got %d" % (BASELINE, ln, len(cols)))
            continue
        name, issue = cols[0].strip(), cols[1].strip()
        if not re.match(r"^#[A-Za-z0-9]+$", name):
            findings.append("FAIL %s:%d: definition %r is not a #Name" % (BASELINE, ln, name))
            continue
        if not re.match(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+#[0-9]+$", issue):
            findings.append("FAIL %s:%d: issue %r is not an owner/repo#n tracker" % (BASELINE, ln, issue))
            continue
        rows.append((name, issue))
    return rows, findings


def check(design, schema_defs, baseline_text, pin):
    findings = []
    units = owner_spec_units(design)
    rows, problems = parse_baseline(baseline_text)
    findings += problems
    baseline = {}
    for name, issue in rows:
        if name in baseline:
            findings.append("FAIL %s: duplicate row for %s" % (BASELINE, name))
        baseline[name] = issue
    owned = {"#" + n for n in units}
    for name in sorted(owned - set(baseline)):
        if name[1:] not in schema_defs:
            findings.append(
                "FAIL DESIGN.cue:%s is @owner(spec) and neither declared in spec/schema at pin %s nor recorded in %s — file a tracker issue and add its row"
                % (name, pin[:12], BASELINE)
            )
    for name in sorted(owned & set(baseline)):
        if name[1:] in schema_defs and fields_of(units[name[1:]]) == schema_defs[name[1:]][1]:
            findings.append(
                "FAIL %s: row %s — spec/schema/%s declares %s as DESIGN.cue does; lower the row"
                % (BASELINE, name, schema_defs[name[1:]][0], name)
            )
    for name in sorted(set(baseline) - owned):
        findings.append(
            "FAIL %s: row %s is not an @owner(spec) definition of DESIGN.cue; lower the row" % (BASELINE, name)
        )
    for name in sorted(owned):
        key = name[1:]
        if key not in schema_defs or name in baseline:
            continue
        want = fields_of(units[key])
        filename, got = schema_defs[key]
        if want == got:
            continue
        only_design = sorted(set(want) - set(got))
        only_spec = sorted(set(got) - set(want))
        req = {k: ("DESIGN.cue required, spec/schema optional" if want[k] else "DESIGN.cue optional, spec/schema required") for k in want if k in got and want[k] != got[k]}
        parts = []
        if only_design:
            parts.append("fields only in DESIGN.cue: %s" % ", ".join(only_design))
        if only_spec:
            parts.append("fields only in spec/schema: %s" % ", ".join(only_spec))
        if req:
            parts.append("requiredness differs: %s" % "; ".join("%s (%s)" % (k, v) for k, v in sorted(req.items())))
        findings.append("FAIL DESIGN.cue:%s vs spec/schema/%s:%s — %s; record the lead in %s with its tracker issue, or fix the side that is wrong" % (name, filename, name, "; ".join(parts), BASELINE))
    return findings


def module_store(root, path):
    """The submodule store, asked of scripts/design-module-store.sh — the one definition of where it is."""
    script = os.path.join(root, "scripts", "design-module-store.sh")
    if not os.path.exists(script):
        return None
    r = subprocess.run(["bash", "-c", '. "$1"; design_module_store "$2" "$3"', "_", script, root, path], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 and r.stdout.strip() else None


def load_pinned_schema(root):
    """The pinned spec commit and its schema/*.cue texts: (pin, [(name, text)], findings)."""
    r = subprocess.run(["git", "-C", root, "ls-files", "--stage", "--", "spec"], capture_output=True, text=True)
    m = re.match(r"160000 ([0-9a-f]{40}) 0\tspec\s*$", r.stdout.strip()) if r.returncode == 0 else None
    if not m:
        return None, [], ["FAIL design-schema-check: the index records no gitlink for spec (git ls-files --stage -- spec)"]
    pin = m.group(1)
    store = module_store(root, "spec")
    if not store:
        return pin, [], ["FAIL design-schema-check: spec has no readable object store (scripts/design-module-store.sh)"]
    git = ["git", "--git-dir=" + store]
    if subprocess.run(git + ["cat-file", "-e", pin + "^{commit}"], capture_output=True).returncode != 0:
        return pin, [], ["FAIL design-schema-check: the spec store %s does not hold the pinned commit %s — run `charly task init`" % (store, pin)]
    tree = subprocess.run(git + ["ls-tree", "-r", "--name-only", pin, "schema/"], capture_output=True, text=True)
    if tree.returncode != 0:
        return pin, [], ["FAIL design-schema-check: cannot list schema/ at spec %s" % pin]
    texts = []
    for path in sorted(p for p in tree.stdout.splitlines() if p.endswith(".cue")):
        show = subprocess.run(git + ["show", "%s:%s" % (pin, path)], capture_output=True, text=True)
        if show.returncode != 0:
            return pin, [], ["FAIL design-schema-check: cannot read %s at spec %s" % (path, pin)]
        texts.append((path[len("schema/"):], show.stdout))
    return pin, texts, []


def run_check(root):
    design = open(os.path.join(root, "DESIGN.cue")).read()
    pin, texts, findings = load_pinned_schema(root)
    if findings:
        return pin or "?", findings
    baseline_path = os.path.join(root, BASELINE)
    baseline_text = open(baseline_path).read() if os.path.exists(baseline_path) else ""
    return pin, check(design, spec_definitions(texts), baseline_text, pin)


def emit_baseline(root):
    design = open(os.path.join(root, "DESIGN.cue")).read()
    pin, texts, problems = load_pinned_schema(root)
    if problems:
        for p in problems:
            print(p, file=sys.stderr)
        return 1
    defs = spec_definitions(texts)
    units = owner_spec_units(design)
    baseline_path = os.path.join(root, BASELINE)
    existing = {}
    if os.path.exists(baseline_path):
        rows, _ = parse_baseline(open(baseline_path).read())
        existing = {n: i for n, i in rows}
    sys.stdout.write(BASELINE_HEADER)
    for name in sorted(units):
        if name in defs and fields_of(units[name]) == defs[name][1]:
            continue
        row = "#" + name
        sys.stdout.write("%s\t%s\n" % (row, existing.get(row, "UNTRACKED")))
    return 0


def self_test(root):
    design = open(os.path.join(root, "DESIGN.cue")).read()
    pin, texts, problems = load_pinned_schema(root)
    if problems:
        print("FAIL self-test: cannot load the pinned spec schema: " + "; ".join(problems))
        return False
    defs = spec_definitions(texts)
    baseline_path = os.path.join(root, BASELINE)
    baseline_text = open(baseline_path).read() if os.path.exists(baseline_path) else ""
    ok = True
    base = check(design, defs, baseline_text, pin)
    if base:
        print("FAIL self-test: the unmutated DESIGN.cue, spec schema and baseline do not pass: " + "; ".join(base))
        return False
    units = owner_spec_units(design)
    paired = [k for k in sorted(units) if k in defs and defs[k][1] and fields_of(units[k]) == defs[k][1]]
    target = paired[0] if paired else None
    missing = sorted(n for n in units if n not in defs)
    if not target or not missing:
        print("FAIL self-test: the tree offers no matched pair or no baseline-covered definition to mutate")
        return False
    import copy
    cases = []

    defs_drop = copy.deepcopy(defs)
    fields = defs_drop[target][1]
    k0 = sorted(fields)[0]
    del fields[k0]
    cases.append(("a field dropped from the contract definition", design, defs_drop, baseline_text, "fields only in DESIGN.cue"))

    defs_req = copy.deepcopy(defs)
    defs_req[target][1][k0] = not defs_req[target][1][k0]
    cases.append(("a field's requiredness changed in the contract definition", design, defs_req, baseline_text, "requiredness differs"))

    design_new = design + "\n#ZzzUntracked: {a: #Text} @owner(spec)\n"
    cases.append(("a new @owner(spec) definition the contract does not declare", design_new, defs, baseline_text, "neither declared in spec/schema"))

    defs_has = copy.deepcopy(defs)
    defs_has[missing[0]] = ("baseline.cue", fields_of(units[missing[0]]))
    cases.append(("a baseline row the contract declares as DESIGN.cue does", design, defs_has, baseline_text, "as DESIGN.cue does"))

    # a definition DESIGN.cue changes first passes with its row, and only that definition does
    lead = baseline_text.rstrip("\n") + "\n#%s\topencharly/opencharly#1\n" % target
    if check(design, defs_drop, lead, pin):
        print("FAIL self-test: a definition that leads the contract, with its row, does not pass: %s" % check(design, defs_drop, lead, pin))
        ok = False
    else:
        print("  self-test %-58s passes as designed" % "a definition that leads the contract, with its row,")
    cases.append(("a row for a definition the contract already equals", design, defs, lead, "as DESIGN.cue does"))

    base_extra = baseline_text.rstrip("\n") + "\n#ZzzNotOwned\topencharly/opencharly#1\n"
    cases.append(("a baseline row DESIGN.cue does not mark @owner(spec)", design, defs, base_extra, "not an @owner(spec) definition"))

    for name, dsn, d, b, want in cases:
        out = check(dsn, d, b, pin)
        if not any(want in x for x in out):
            print("FAIL self-test: %r did not fail with %r; got %s" % (name, want, out))
            ok = False
            continue
        print("  self-test %-58s fails as designed" % name)
    return ok


def main(argv):
    if len(argv) == 3 and argv[1] == "--emit-baseline":
        return emit_baseline(argv[2])
    if len(argv) == 3 and argv[1] == "--self-test":
        return 0 if self_test(argv[2]) else 1
    if len(argv) == 2:
        pin, findings = run_check(argv[1])
        for f in findings:
            print(f)
        return 1 if findings else 0
    print("usage: design-schema-check.py <root> | --emit-baseline <root> | --self-test <root>", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
