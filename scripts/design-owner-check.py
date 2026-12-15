#!/usr/bin/env python3
"""design-owner-check.py — every top-level definition of DESIGN.cue names its owner (D-REPO-4).

An owner is @owner(<word>) or the definition's @vocab(<word>) (registry -> core). A derived word list
or map (D-PAT-5 forms D1-D3) states none: it takes its source table's, and the two must agree.
Owners are the words of the DESIGN.md Owner column: org, core, spec, sdk and a plugin's word.

Usage: design-owner-check.py <DESIGN.cue> <owners-file>   (owners-file: one owner word per line)
"""
import re
import sys

DERIVED_LIST = re.compile(r'^_[A-Za-z]*Word: \[for w, _ in ([_#][A-Za-z0-9]+) \{w\}')
DERIVED_FILTERED = re.compile(r'^_[A-Za-z]*Word: \[for w, r in ([_#][A-Za-z0-9]+) if ')
DERIVED_MAP = re.compile(r'^_[A-Za-z]+: \{for k, _ in ([_#][A-Za-z0-9]+) \{')


def units(lines):
    """Each top-level definition: (name, first line no, [lines])."""
    i = 0
    while i < len(lines):
        m = re.match(r'^([#_][A-Za-z0-9_]+):', lines[i])
        if not m:
            i += 1
            continue
        start, depth, started = i, 0, False
        j = i
        while j < len(lines):
            code = lines[j].split('//')[0]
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


def main():
    cue, owners_file = sys.argv[1], sys.argv[2]
    owners = {l.strip() for l in open(owners_file) if l.strip()}
    lines = open(cue).read().split('\n')
    found = {name: owner_of(u)[0] for name, _, u in units(lines)}
    bad = []
    for name, ln, unit in units(lines):
        first = unit[0]
        source = None
        for rx in (DERIVED_LIST, DERIVED_FILTERED, DERIVED_MAP):
            m = rx.match(first)
            if m:
                source = m.group(1)
                break
        owner, how = owner_of(unit)
        if source is not None:
            src = found.get(source)
            if owner is not None and owner != src:
                bad.append(f'DESIGN.cue:{ln}: {name} is derived from {source} ({src}) but is owned {owner}')
            elif src is None:
                bad.append(f'DESIGN.cue:{ln}: {name} is derived from {source}, which states no owner')
            continue
        if owner is None:
            bad.append(f'DESIGN.cue:{ln}: {name} names no owner; add @owner(<org|core|spec|sdk|a plugin word>) (D-REPO-4)')
        elif owner not in owners:
            bad.append(f'DESIGN.cue:{ln}: {name} names owner {owner!r}, which is not an owner word (D-REPO-4)')
    for b in bad:
        print('FAIL ' + b)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
