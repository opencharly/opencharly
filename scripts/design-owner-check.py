#!/usr/bin/env python3
"""design-owner-check.py — every top-level definition of DESIGN.cue names its owner (D-REPO-4).

An owner is @owner(<word>) or the definition's @vocab(<word>) (registry -> core), written once.
A derived word list or map (D-PAT-5 forms D1-D3) states none and takes its source table's.
Owners are the words of the DESIGN.md Owner column: org, core, spec, sdk and a plugin's word.

Usage: design-owner-check.py <DESIGN.cue> <owners-file>   (owners-file: one owner word per line)
"""
import re
import sys

# A derived list or map is a pure grouping (`for k, _ in`) of its table's words, and takes that
# table's owner. A `_#` map (e.g. `_#Body: {for k, r in _deploymentKind {…}}`) computes its rows, not
# a word list, and its name matches `_#...` rather than `_x`, so D-REPO-4 requires it to state its
# owner like any other definition; the two forms are distinguished exactly by that.
DERIVED_LIST = re.compile(r'^_[A-Za-z]*Word: \[for w, _ in ([_#][A-Za-z0-9]+) \{w\}')
DERIVED_FILTERED = re.compile(r'^_[A-Za-z]*Word: \[for w, r in ([_#][A-Za-z0-9]+) if ')
DERIVED_MAP = re.compile(r'^_[A-Za-z]+: \{for k, _ in ([_#][A-Za-z0-9]+) \{')
# D-PAT-5 D4: a union over a tag table's arms is derived from that table
DERIVED_UNION = re.compile(r'or\(\[for _, a in ([_#][A-Za-z0-9]+) \{a\}\]\)')


def units(lines):
    """Each top-level definition: (name, first line no, [lines])."""
    i = 0
    while i < len(lines):
        m = re.match(r'^((?:_#|_|#)[A-Za-z0-9_]+):', lines[i])
        if not m:
            i += 1
            continue
        start, depth, started = i, 0, False
        j = i
        while j < len(lines):
            code = split_comment(lines[j])[0]
            for ch in code:
                if ch in '{[':
                    depth += 1
                    started = True
                elif ch in '}]':
                    depth -= 1
            if started and depth <= 0:
                break
            if not started:
                break
            j += 1
        j = min(j, len(lines) - 1)
        yield m.group(1), start + 1, lines[start:j + 1]
        i = j + 1


def split_comment(line):
    """(code, comment): the first // outside a string starts a CUE comment."""
    q = 0; i = 0
    while i < len(line) - 1:
        c = line[i]
        if c == '\\': i += 2; continue
        if c == '"': q ^= 1
        elif c == '/' and line[i + 1] == '/' and q == 0: return line[:i], line[i:]
        i += 1
    return line, ''


def code_of(unit):
    return '\n'.join(split_comment(l)[0] for l in unit)


def owner_of(unit):
    text = code_of(unit)
    m = re.search(r'@owner\(([a-z0-9-]+)\)', text)
    if m:
        return m.group(1), '@owner'
    m = re.search(r'@vocab\(([a-z_-]+)\)', text)
    if m:
        return ('core' if m.group(1) == 'registry' else m.group(1)), '@vocab'
    return None, None


def check(text, owners):
    """The findings for one DESIGN.cue text."""
    lines = text.split('\n')
    units_of, first_line = {}, {}
    for name, ln, unit in units(lines):
        units_of.setdefault(name, []).append(unit)
        first_line.setdefault(name, ln)
    found, bad = {}, []
    for name, unitlist in units_of.items():
        ln = first_line[name]
        has_owner = any('@owner(' in code_of(u) for u in unitlist)
        has_vocab = any('@vocab(' in code_of(u) for u in unitlist)
        if has_owner and has_vocab:
            bad.append(f'DESIGN.cue:{ln}: {name} states its owner twice, with @owner and @vocab (D-REPO-4)')
            found[name] = None
            continue
        words = {w for w in (owner_of(u)[0] for u in unitlist) if w is not None}
        if len(words) > 1:
            bad.append(f'DESIGN.cue:{ln}: {name} names two owners, {sorted(words)} (D-REPO-4)')
            found[name] = None
            continue
        found[name] = words.pop() if words else None
    for name, unitlist in units_of.items():
        ln = first_line[name]
        source = None
        for rx in (DERIVED_LIST, DERIVED_FILTERED, DERIVED_MAP):
            m = rx.match(unitlist[0][0])
            if m:
                source = m.group(1)
                break
        if source is None:
            m = DERIVED_UNION.search(code_of(unitlist[0]))
            if m:
                source = m.group(1)
        owner = found.get(name)
        if source is not None:
            src = found.get(source)
            if owner is not None:
                bad.append(f'DESIGN.cue:{ln}: {name} is derived from {source} and must state no owner, but states {owner} (D-REPO-4)')
            elif src is None:
                bad.append(f'DESIGN.cue:{ln}: {name} is derived from {source}, which states no owner')
            continue
        if owner is None:
            bad.append(f'DESIGN.cue:{ln}: {name} names no owner; add @owner(<org|core|spec|sdk|a plugin word>) (D-REPO-4)')
        elif owner not in owners:
            bad.append(f'DESIGN.cue:{ln}: {name} names owner {owner!r}, which is not an owner word (D-REPO-4)')
    return bad


FIXTURE = (
    '#Name: =~"x" @owner(spec)\n'
    '_v: {a: {}} @vocab(core)\n'
    '_vWord: [for w, _ in _v {w}]\n'
    '_kWord: [for w, _ in #Alt {w}]\n'
    '#Alt: {a: {}} @owner(org)\n'
    '_#Internal: {a: {}} @owner(core)\n'
)
OWNERS_FIXTURE = {'org', 'core', 'spec', 'sdk', 'vm'}


def self_test():
    arms = 0
    cases = {
        'a definition with no owner': (FIXTURE.replace(' @owner(spec)', ''), 'names no owner', ' #Name: =~"x" @owner(spec)'),
        'an owner that is no owner word': (FIXTURE.replace('@owner(spec)', '@owner(nonsense)'), 'is not an owner word', None),
        'a derived list whose source states no owner': (FIXTURE.replace('_v: {a: {}} @vocab(core)', '_v: {a: {}}'), 'which states no owner', None),
        'a definition stating its owner twice': (FIXTURE.replace('_v: {a: {}} @vocab(core)', '_v: {a: {}} @vocab(core) @owner(core)'), 'states its owner twice', None),
        'a _# definition with no owner': (FIXTURE.replace('_#Internal: {a: {}} @owner(core)', '_#Internal: {a: {}}'), 'names no owner', None),
        'a derived list that states an owner': (FIXTURE.replace('_vWord: [for w, _ in _v {w}]', '_vWord: [for w, _ in _v {w}] @owner(core)'), 'must state no owner', None),
    }
    ok = True
    base = check(FIXTURE, OWNERS_FIXTURE)
    if base:
        print('FAIL self-test: the unmutated fixture does not pass: ' + '; '.join(base))
        return False
    for name, (text, want, _) in cases.items():
        arms += 1
        out = check(text, OWNERS_FIXTURE)
        if text == FIXTURE:
            print(f'FAIL self-test: {name!r} mutated nothing'); ok = False; continue
        if not any(want in b for b in out):
            print(f'FAIL self-test: {name!r} did not fail with "{want}"; got {out}'); ok = False; continue
        print(f'  self-test {name:<44} fails as designed')
    return ok


def main(argv):
    if len(argv) == 2 and argv[1] == '--self-test':
        return 0 if self_test() else 1
    if len(argv) != 3:
        print('usage: design-owner-check.py <DESIGN.cue> <owners-file> | --self-test', file=sys.stderr)
        return 2
    owners = {l.strip() for l in open(argv[2]) if l.strip()}
    bad = check(open(argv[1]).read(), owners)
    for b in bad:
        print('FAIL ' + b)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
