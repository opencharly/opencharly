#!/usr/bin/env python3
"""design-ref-prose.py — the reference kinds DESIGN.md states in prose equal DESIGN.cue's @ref attributes.

DESIGN.md states which kinds a reference field admits in three prose places — the D-VAL-2 row,
§14.1's `from:` table and the inline `@ref(...)` examples of §10.1 (S9) — while DESIGN.cue states
them as `@ref(<kinds>)` attributes on the fields. The consistency check compared the attributes
with `design/example/rules.cue` only, so prose and schema could disagree indefinitely (the
pre-amendment DESIGN.md said `from:` of a pod or vm names a box or source while `#MachineFields`
declared `@ref(box, source, pod, vm)`).

Three controls, all read from DESIGN.cue (`@ref` attributes; `_deploymentKind` maps a kind to
its `create` definition):
  1. D-VAL-2 names exactly the (field, kinds) pairs of the @ref attributes, and each `from:` clause
     with a subject kind ("`from:` of a `pod` or `vm` ...") states the `from` kinds of that kind's
     create definition (or of #Candy for "a candy").
  2. Every row of §14.1's `from:` table (each label of a merged row) names exactly the `from` kinds
     of that kind's create definition; a kind with no `from` attribute names none ("—").
  3. Every backticked `field[?|!]: #Ref @ref(kinds)` example in DESIGN.md equals an @ref attribute
     of DESIGN.cue for that field, requiredness and kind list.

Usage:
  design-ref-prose.py <DESIGN.md> <DESIGN.cue>              -- print FAIL lines; exit 1 on a finding
  design-ref-prose.py --self-test <DESIGN.md> <DESIGN.cue>  -- mutated copies must fail for their reason
"""
import re
import sys

# prose plural of a kind word (a clause says "candies" or "boxes" for the kind candy / box)
PLURAL = {"candies": "candy", "boxes": "box"}
# @ref attributes whose field is a dynamic key, named by the prose's own word instead
FALLBACK_FIELD = {"OsInit": "inits", "BuilderManager": "box"}


def clean(word):
    word = word.strip("`").strip(".,;:()[]{}")
    if word.endswith("'s"):
        word = word[:-2]
    return word


def norm_word(word):
    word = clean(word)
    return PLURAL.get(word, word)


def parse_ref_attrs(schema):
    """Every @ref attribute of DESIGN.cue: line, definition, field, requiredness ('?'/'!'), kinds."""
    attrs = []
    defname = ""
    for ln, line in enumerate(schema.splitlines(), 1):
        m = re.match(r"^#([A-Za-z0-9]+):", line)
        if m:
            defname = m.group(1)
        code = re.sub(r"//.*", "", line)
        for am in re.finditer(r"@ref\(([^)]*)\)", code):
            kinds = frozenset(k.strip() for k in am.group(1).split(",") if k.strip())
            before = code[:am.start()]
            keys = re.findall(r"(?<![A-Za-z0-9_])([a-z_][a-z0-9_]*)\s*([?!]?)\s*:(?!:)", before)
            if keys:
                field, req = keys[-1][0], keys[-1][1]
            else:
                field, req = FALLBACK_FIELD.get(defname, "?"), "?"
            attrs.append({"line": ln, "def": defname, "field": field, "req": req, "kinds": kinds})
    return attrs


def parse_deployment_kinds(schema):
    """kind word -> its `create` definition name, from `_deploymentKind`."""
    kinds = {}
    m = re.search(r"^_deploymentKind: \{$(.*?)^\} @vocab", schema, re.M | re.S)
    if not m:
        return kinds
    for line in m.group(1).splitlines():
        mm = re.match(r"\s*([a-z_]+):\s*\{.*create:\s*#([A-Za-z0-9]+)", line)
        if mm:
            kinds[mm.group(1)] = mm.group(2)
    return kinds


def tokenize(clause):
    return [(m.group(0), m.group(0).startswith("`")) for m in re.finditer(r"`[^`]*`|\S+", clause)]


def strip_subject_spans(toks, kindset):
    """Drop 'of a/an <kind> (or <kind>)*' subject phrases; return (tokens, [subject kind sets])."""
    out, subjects = [], []
    i = 0
    while i < len(toks):
        t, backticked = toks[i]
        if not backticked and clean(t) == "of" and i + 1 < len(toks) and not toks[i + 1][1] and clean(toks[i + 1][0]) in ("a", "an", "each"):
            j = i + 2
            consumed = set()
            while j < len(toks):
                tj, bj = toks[j]
                if not bj and clean(tj) == "or":
                    j += 1
                    continue
                nw = norm_word(tj)
                if nw in kindset:
                    consumed.add(nw)
                    j += 1
                    continue
                break
            if consumed:
                subjects.append(frozenset(consumed))
                i = j
                continue
            i += 1
            continue
        out.append(toks[i])
        i += 1
    return out, subjects


def parse_dval2(md, kindset, fieldset):
    """D-VAL-2's clauses as (set of (field, kinds) pairs, [from-subject clauses], findings)."""
    row = None
    for line in md.splitlines():
        if line.startswith("| D-VAL-2 |"):
            row = line.split("|")[2].strip()
            break
    if not row:
        return None, [], ["DESIGN.md: no D-VAL-2 requirement row"]
    pairs, subject_clauses, problems = set(), [], []
    for cl in re.split(r";|, and |\. (?=[A-Z])", row):
        cl = cl.strip()
        if not cl:
            continue
        toks, subjects = strip_subject_spans(tokenize(cl), kindset)
        filtered = []
        for idx, (t, bt) in enumerate(toks):
            if bt and idx + 1 < len(toks) and toks[idx + 1][0].endswith("'s"):
                continue  # a backticked subject before a possessive noun (`os` node's)
            if t.endswith("'s"):
                continue  # a possessive subject
            filtered.append((t, bt))
        fields, first_seen = [], False
        for idx, (t, bt) in enumerate(filtered):
            if not bt:
                continue
            w0 = t.strip("`").split()[0].rstrip(":")
            if w0 not in fieldset:
                continue
            is_kind = w0 in kindset
            poss_prev = idx > 0 and toks[idx - 1][0].endswith("'s")
            if not first_seen:
                fields.append((idx, w0))
                first_seen = True
            elif not is_kind or poss_prev:
                fields.append((idx, w0))
        if not fields:
            for idx, (t, bt) in enumerate(filtered):
                if not bt and clean(t) == "inits":
                    fields.append((idx, "inits"))
                    break
        kinds = frozenset(norm_word(t) for t, _ in filtered[fields[-1][0] + 1:] if norm_word(t) in kindset) if fields else frozenset()
        if not fields:
            if any(norm_word(t) in kindset for t, _ in filtered):
                problems.append("DESIGN.md: D-VAL-2 clause names kinds but no reference field: " + cl)
            continue
        if not kinds:
            problems.append("DESIGN.md: D-VAL-2 clause names no kind of a field: " + cl)
            continue
        for _, f in fields:
            pairs.add((f, kinds))
        if subjects and fields[0][1] == "from":
            subject_clauses.append((subjects[0], kinds, cl))
    return pairs, subject_clauses, problems


def check(md, schema):
    attrs = parse_ref_attrs(schema)
    kindset = set()
    for a in attrs:
        kindset |= set(a["kinds"])
    fieldset = {a["field"] for a in attrs}
    findings = []

    # control 1: D-VAL-2 <-> @ref attributes
    pairs, subject_clauses, problems = parse_dval2(md, kindset, fieldset)
    findings += problems
    exp = {(a["field"], a["kinds"]) for a in attrs}
    for f, k in sorted(exp - (pairs or set())):
        findings.append("DESIGN.md: D-VAL-2 states no clause for field `%s` with kinds %s (DESIGN.cue)" % (f, sorted(k)))
    for f, k in sorted((pairs or set()) - exp):
        findings.append("DESIGN.md: D-VAL-2 states field `%s` with kinds %s, which no @ref attribute in DESIGN.cue declares" % (f, sorted(k)))
    dkinds = parse_deployment_kinds(schema)
    attr_by = {(a["def"], a["field"]): a for a in attrs}
    for subj, ks, cl in subject_clauses:
        defs = set()
        for s in subj:
            if s in dkinds:
                defs.add(dkinds[s])
            elif s == "candy":
                defs |= {a["def"] for a in attrs if a["def"].lower() == "candy" and a["field"] == "from"}
            else:
                defs.add("?")
        if "?" in defs or not defs:
            continue
        exp_sets = {attr_by[(d, "from")]["kinds"] for d in defs if (d, "from") in attr_by}
        if exp_sets and ks not in exp_sets:
            findings.append("DESIGN.md: D-VAL-2 `from:` clause for %s gives kinds %s; DESIGN.cue declares %s :: %s"
                            % (sorted(subj), sorted(ks), [sorted(x) for x in exp_sets], cl))

    # control 2: §14.1 `from:` table <-> each kind's `from` @ref kinds
    lines = md.splitlines()
    start = next((i for i, l in enumerate(lines) if l.startswith("### 14.1 ")), None)
    if start is None:
        findings.append("DESIGN.md: no §14.1 heading")
    else:
        rows = []
        for l in lines[start + 1:]:
            if l.startswith("| ") and not l.startswith("|---"):
                rows.append([c.strip() for c in l.strip().strip("|").split("|")])
            elif rows and l.startswith("###"):
                break
            elif rows and not l.startswith("|"):
                break
        for cells in rows:
            if cells[0] == "Node" or len(cells) < 2:
                continue
            labels = [norm_word(w) for w in re.findall(r"`[^`]*`|\b[a-z]+\b", cells[0]) if norm_word(w) in dkinds or norm_word(w) == "box"]
            if not labels:
                continue
            if re.fullmatch(r"[—–-]", cells[1].strip()):
                got = frozenset()
            else:
                got = frozenset(norm_word(w) for w in re.findall(r"`[^`]*`|\b[a-z]+\b", cells[1]) if norm_word(w) in kindset)
            for lab in labels:
                a = attr_by.get(("Candy", "from")) if lab == "box" else attr_by.get((dkinds[lab], "from"))
                expected = a["kinds"] if a else frozenset()
                if got != expected:
                    findings.append("DESIGN.md: §14.1 row `%s` (%s) gives `from:` kinds %s; DESIGN.cue declares %s"
                                    % (cells[0], lab, sorted(got), sorted(expected)))

    # control 3: inline @ref examples in DESIGN.md <-> @ref attributes
    triples = {(a["field"], a["req"], a["kinds"]) for a in attrs}
    for m in re.finditer(r"`([^`]*@ref\([^`]*)`", md):
        for ex in re.finditer(r"([a-z_][a-z0-9_]*)\s*([?!]?)\s*:\s*#Ref\s+@ref\(([^)]*)\)", m.group(1)):
            field, req, kl = ex.group(1), ex.group(2), ex.group(3)
            ks = frozenset(k.strip() for k in kl.split(",") if k.strip())
            if (field, req, ks) not in triples:
                ln = md[:m.start()].count("\n") + 1
                findings.append("DESIGN.md:%d: example `%s%s: #Ref @ref(%s)` matches no @ref attribute of DESIGN.cue (field `%s`, %s, kinds %s)"
                                % (ln, field, req, kl, field, "required" if req == "!" else "optional", sorted(ks)))
    return findings


def self_test(md, schema):
    """Mutated copies of DESIGN.md and DESIGN.cue must each fail for their own reason."""
    cases = [
        ("a D-VAL-2 from: clause drops a kind",
         lambda m, s: m.replace("or a `pod` or `vm` (an instance", "(an instance"),
         "DESIGN.md", "gives kinds"),
        ("a D-VAL-2 clause is deleted",
         lambda m, s: m.replace("`from:` of a `volume` a source, box or `volume`; ", ""),
         "DESIGN.md", "states no clause for field `from`"),
        ("a §14.1 row's from: kinds become —",
         lambda m, s: m.replace("| `kubernetes` | a created `kubernetes` node (an instance, D-DEP-9; an instance of a connected cluster is an error, D-VAL-21) |",
                                "| `kubernetes` | — |"),
         "DESIGN.md", "§14.1 row"),
        ("S9's inline @ref example is stale",
         lambda m, s: m.replace("`from?: #Ref @ref(source, box, pod, vm)`", "`from?: #Ref @ref(box, source)`"),
         "DESIGN.md", "matches no @ref attribute"),
        ("an @ref attribute loses a kind",
         lambda m, s: s.replace("from!:   #Ref @ref(box, source)", "from!:   #Ref @ref(box)"),
         "DESIGN.cue", "D-VAL-2 states field `from` with kinds"),
    ]
    ok = True
    base = check(md, schema)
    if base:
        print("FAIL self-test: the unmutated DESIGN.md/DESIGN.cue does not pass: " + "; ".join(base))
        return False
    for name, mutate, which, want in cases:
        m2 = mutate(md, schema) if which == "DESIGN.md" else md
        s2 = mutate(md, schema) if which == "DESIGN.cue" else schema
        if m2 == md and s2 == schema:
            print("FAIL self-test: %r mutated nothing" % name)
            ok = False
            continue
        out = check(m2, s2)
        if not any(want in b for b in out):
            print("FAIL self-test: %r did not fail with %r; got %s" % (name, want, out))
            ok = False
            continue
        print("  self-test %-44s fails as designed" % name)
    return ok


def main(argv):
    if len(argv) == 4 and argv[1] == "--self-test":
        return 0 if self_test(open(argv[2]).read(), open(argv[3]).read()) else 1
    if len(argv) != 3:
        print("usage: design-ref-prose.py <DESIGN.md> <DESIGN.cue> | --self-test <DESIGN.md> <DESIGN.cue>", file=sys.stderr)
        return 2
    findings = check(open(argv[1]).read(), open(argv[2]).read())
    for f in findings:
        print("FAIL " + f)
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
