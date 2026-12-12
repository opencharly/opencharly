#!/usr/bin/env node
// check-toolchain.mjs — the forward-only control (AGENTS.md, "Forward-only toolchains and
// dependencies"): every pinned Go module and every pinned toolchain file names the release
// toolchain.cue names, and an older one is never kept beside it.
//
// WHAT IT READS. The tree's own pin set from the INDEX (`git ls-files --stage`, mode 160000),
// each pin read from its module store at the pinned commit (scripts/design-module-store.sh
// decides where the store is), never from a checkout. Per pin it reads:
//   - every go.mod outside a testdata/ directory: its `go` directive (axis `go`), its
//     `cuelang.org/go` requirement (axis `cue`), and its YAML library (axis `yaml`: a
//     `gopkg.in/yaml.v3` requirement, or the manifest's module at another version);
//   - spec's cue.mod/module.cue language version and cuetoolchain.Version (axis `cue`);
//   - .github's lint pins: lint.yml's `version:` and pr-validator.yml's GOLANGCI_LINT_VERSION
//     default (axis `golangci_lint`), and every `go-version:` pin (axis `go`).
// From the umbrella's own index it reads scripts/design-cue.sh's VERSION and the version lines
// of DESIGN.cue and HOP.cue (axis `cue`).
//
// THE BASELINE. toolchain-baseline.tsv records the drift the tree carries while a forward wave
// is in flight: one row per (path, file, axis, found). The census fails on a finding the
// baseline does not hold (new drift) and on a row whose drift is gone (the module moved: the row
// is removed in that change, so the baseline only counts down). `--write-baseline` writes the
// rows the census finds; a row is never added by hand.
//
// THE ADVANCE. `--advance` asks upstream for the latest release of each axis — Go from
// https://go.dev/dl/?mode=json (the first stable release), cuelang.org/go and the YAML module from
// the Go module proxy's @latest, golangci-lint from its GitHub releases — and rewrites
// toolchain.cue's `current` values. It is the only step that reads the network; the census never
// does, so its verdict depends on the tree alone. A newer major of the YAML module (a new module
// path) is reported for a person to move, never rewritten.
//
// Usage: node scripts/check-toolchain.mjs [--root DIR] [--touched BASE] [--write-baseline] [--advance] [--self-test]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i === -1 ? null : argv[i + 1] ?? "";
};
const ROOT = resolve(flag("--root") ?? join(here, ".."));
const BASELINE = join(ROOT, "scripts", "toolchain-baseline.tsv");

/** The findings of one go.mod's text against the manifest: [axis, found] pairs. */
export function scanGoMod(text, m) {
  const out = [];
  const go = text.match(/^go (\S+)\s*$/m)?.[1];
  if (go !== m.go) out.push(["go", go ?? "absent"]);
  const cue = text.match(/^\s*(?:require\s+)?cuelang\.org\/go (v\S+)/m)?.[1];
  if (cue && cue !== m.cue) out.push(["cue", cue]);
  if (/^\s*(?:require\s+)?gopkg\.in\/yaml\.v3 /m.test(text)) out.push(["yaml", "gopkg.in/yaml.v3"]);
  const esc = m.yaml.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const y = text.match(new RegExp(`^\\s*(?:require\\s+)?${esc} (v\\S+)`, "m"))?.[1];
  if (y && y !== m.yaml.version) out.push(["yaml", `${m.yaml.path}@${y}`]);
  return out;
}

/** Compare findings with the baseline rows (both `path\tfile\taxis\tfound`); return failures. */
export function judge(findings, baseline, inScope = () => true) {
  const fail = [];
  const base = new Set(baseline);
  const found = new Set(findings);
  for (const f of findings) if (!base.has(f)) fail.push(`new drift (not in the baseline): ${f.replaceAll("\t", "  ")}`);
  for (const b of baseline) {
    if (inScope(b.split("\t")[0]) && !found.has(b)) fail.push(`stale baseline row (its drift is gone — remove it): ${b.replaceAll("\t", "  ")}`);
  }
  return fail;
}

function git(args, opts = {}) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, ...opts });
}

function manifest() {
  const cue = execFileSync("bash", [join(ROOT, "scripts", "design-cue.sh")], { cwd: ROOT, encoding: "utf8" }).trim();
  return JSON.parse(execFileSync(cue, ["export", join(ROOT, "toolchain.cue"), "-e", "current", "--out", "json"], { cwd: ROOT, encoding: "utf8" }));
}

function store(path) {
  const out = execFileSync("bash", ["-c", `source "${join(ROOT, "scripts", "design-module-store.sh")}" && design_module_store "$1" "$2"`, "_", ROOT, path], { encoding: "utf8" }).trim();
  if (!out || !existsSync(out)) throw new Error(`${path} is pinned and has no repository at ${out || "(none)"} — run \`git submodule update --init -- ':(literal)${path}'\`; the census cannot read the pin it judges`);
  return out;
}

function pins(touchedBase) {
  const all = git(["ls-files", "--stage"]).split("\n").filter((l) => l.startsWith("160000 ")).map((l) => {
    const [meta, path] = l.split("\t");
    return { path, sha: meta.split(" ")[1] };
  });
  if (touchedBase === null) return all;
  const before = new Map(git(["ls-tree", "-r", touchedBase]).split("\n").filter((l) => l.startsWith("160000 commit ")).map((l) => {
    const [meta, path] = l.split("\t");
    return [path, meta.split(" ")[2]];
  }));
  return all.filter((p) => before.get(p.path) !== p.sha);
}

function census(m, pinSet) {
  const findings = [];
  const add = (path, file, axis, found) => findings.push([path, file, axis, found].join("\t"));
  for (const { path, sha } of pinSet) {
    const gitDir = store(path);
    const g = (args) => execFileSync("git", ["--git-dir", gitDir, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
    try {
      g(["cat-file", "-e", sha]);
    } catch {
      throw new Error(`${path} is pinned at ${sha} and its repository does not have that commit — fetch it; the census cannot read the pin it judges`);
    }
    const files = g(["ls-tree", "-r", "--name-only", sha]).split("\n").filter(Boolean);
    for (const f of files.filter((f) => /(^|\/)go\.mod$/.test(f) && !/(^|\/)testdata\//.test(f))) {
      for (const [axis, found] of scanGoMod(g(["show", `${sha}:${f}`]), m)) add(path, f, axis, found);
    }
    const show = (f) => (files.includes(f) ? g(["show", `${sha}:${f}`]) : null);
    if (path === "spec") {
      const lang = show("cue.mod/module.cue")?.match(/version:\s*"(v[^"]+)"/)?.[1];
      if (lang && lang !== m.cue) add(path, "cue.mod/module.cue", "cue", lang);
      const cli = show("cuetoolchain/cuetoolchain.go")?.match(/^const Version = "(v[^"]+)"/m)?.[1];
      if (cli && cli !== m.cue) add(path, "cuetoolchain/cuetoolchain.go", "cue", cli);
    }
    if (path === "dotgithub") {
      for (const f of files.filter((f) => /^\.github\/workflows\/.*\.ya?ml$/.test(f))) {
        const text = show(f);
        for (const [, v] of text.matchAll(/^\s*go-version:\s*'?"?([0-9.]+)'?"?\s*$/gm)) if (v !== m.go) add(path, f, "go", v);
        for (const [, v] of text.matchAll(/^\s*version:\s*(v2\.[0-9.]+)\s*$/gm)) if (f.endsWith("lint.yml") && v !== m.golangci_lint) add(path, f, "golangci_lint", v);
        const def = text.match(/GOLANGCI_LINT_VERSION \|\| '(v[^']+)'/)?.[1];
        if (def && def !== m.golangci_lint) add(path, f, "golangci_lint", def);
        const tc = text.match(/GOLANGCI_LINT_GOTOOLCHAIN \|\| 'go([^']+)'/)?.[1];
        if (tc && tc !== m.go) add(path, f, "go", tc);
      }
    }
  }
  return findings;
}

function umbrella(m) {
  const findings = [];
  const show = (f) => git(["show", `:${f}`]);
  const v = show("scripts/design-cue.sh").match(/^readonly VERSION=(\S+)$/m)?.[1];
  if (v !== m.cue) findings.push([".", "scripts/design-cue.sh", "cue", v ?? "absent"].join("\t"));
  for (const f of ["DESIGN.cue", "HOP.cue"]) {
    const line = show(f).split("\n")[0];
    const lv = line.match(/CUE (v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z]+(?:\.[0-9]+)*)?)/)?.[1];
    if (lv !== m.cue) findings.push([".", f, "cue", lv ?? "absent"].join("\t"));
  }
  return findings;
}

async function latest() {
  const json = async (url) => {
    const r = await fetch(url, { headers: { "user-agent": "check-toolchain" } });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  };
  const go = (await json("https://go.dev/dl/?mode=json")).find((r) => r.stable).version.replace(/^go/, "");
  const cue = (await json("https://proxy.golang.org/cuelang.org/go/@latest")).Version;
  const m = manifest();
  const yaml = (await json(`https://proxy.golang.org/${m.yaml.path}/@latest`)).Version;
  const major = Number(m.yaml.path.match(/\/v([0-9]+)$/)?.[1] ?? 1);
  const next = m.yaml.path.replace(/\/v[0-9]+$/, `/v${major + 1}`);
  const nextReply = await fetch(`https://proxy.golang.org/${next}/@latest`, { headers: { "user-agent": "check-toolchain" } });
  const lint = (await json("https://api.github.com/repos/golangci/golangci-lint/releases/latest")).tag_name;
  return { go, cue, yaml, lint, nextMajor: nextReply.ok ? next : null };
}

async function advance() {
  const l = await latest();
  const file = join(ROOT, "toolchain.cue");
  let text = readFileSync(file, "utf8");
  const set = (re, value) => {
    if (!re.test(text)) throw new Error(`toolchain.cue: ${re} matches no line — the manifest's shape changed; update the advance with it`);
    text = text.replace(re, (_, pre) => `${pre}"${value}"`);
  };
  set(/^(\tgo:\s+)"[^"]*"/m, l.go);
  set(/^(\tcue:\s+)"[^"]*"/m, l.cue);
  set(/^(\tyaml:\s+\{path: "[^"]*", version: )"[^"]*"/m, l.yaml);
  set(/^(\tgolangci_lint:\s+)"[^"]*"/m, l.lint);
  writeFileSync(file, text);
  console.log(`check-toolchain --advance: go ${l.go}, cue ${l.cue}, yaml ${l.yaml}, golangci-lint ${l.lint}`);
  if (l.nextMajor) console.log(`check-toolchain --advance: ${l.nextMajor} is published — a new major is a module-path cutover for a person to plan, not a rewrite`);
}

function readBaseline() {
  if (!existsSync(BASELINE)) return [];
  return readFileSync(BASELINE, "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
}

function selfTest() {
  const m = { go: "1.27.5", cue: "v0.18.0", yaml: { path: "go.yaml.in/yaml/v4", version: "v4.0.0" }, golangci_lint: "v2.16.0" };
  const cases = [
    ["a current module has no finding", scanGoMod("module x\n\ngo 1.27.5\n\nrequire (\n\tcuelang.org/go v0.18.0\n\tgo.yaml.in/yaml/v4 v4.0.0\n)\n", m).length === 0],
    ["a stale go directive is found", JSON.stringify(scanGoMod("module x\n\ngo 1.26.8\n", m)) === JSON.stringify([["go", "1.26.8"]])],
    ["a stale cuelang.org/go is found", scanGoMod("module x\n\ngo 1.27.5\nrequire cuelang.org/go v0.16.1\n", m).some(([a, f]) => a === "cue" && f === "v0.16.1")],
    ["gopkg.in/yaml.v3 is found", scanGoMod("module x\n\ngo 1.27.5\nrequire (\n\tgopkg.in/yaml.v3 v3.0.1\n)\n", m).some(([a, f]) => a === "yaml" && f === "gopkg.in/yaml.v3")],
    ["the manifest's YAML module at another version is found", scanGoMod("module x\n\ngo 1.27.5\nrequire go.yaml.in/yaml/v4 v4.0.0-rc.6\n", m).some(([a, f]) => a === "yaml" && f === "go.yaml.in/yaml/v4@v4.0.0-rc.6")],
    ["a finding the baseline holds passes", judge(["p\tgo.mod\tgo\t1.26.8"], ["p\tgo.mod\tgo\t1.26.8"]).length === 0],
    ["new drift fails", judge(["p\tgo.mod\tgo\t1.26.8"], []).length === 1],
    ["a stale baseline row fails", judge([], ["p\tgo.mod\tgo\t1.26.8"]).length === 1],
    ["a stale row outside the touched scope is not judged", judge([], ["p\tgo.mod\tgo\t1.26.8"], (p) => p !== "p").length === 0],
  ];
  let bad = 0;
  for (const [name, ok] of cases) {
    console.log(`${ok ? "  PASS" : "  FAIL"}  ${name}`);
    if (!ok) bad++;
  }
  console.log(bad ? `check-toolchain --self-test: ${bad} FAILED` : `check-toolchain --self-test: OK (${cases.length} cases)`);
  process.exit(bad ? 1 : 0);
}

if (argv.includes("--self-test")) selfTest();
else if (argv.includes("--advance")) await advance();
else {
  const m = manifest();
  const touched = flag("--touched");
  const pinSet = pins(touched);
  const findings = [...census(m, pinSet), ...umbrella(m)].sort();
  if (argv.includes("--write-baseline")) {
    const head = "# scripts/toolchain-baseline.tsv — the toolchain drift the tree carries while a forward wave is in flight, one row per\n# (path, file, axis, found). Written by `node scripts/check-toolchain.mjs --write-baseline`; it only counts down.\n";
    writeFileSync(BASELINE, head + findings.join("\n") + (findings.length ? "\n" : ""));
    console.log(`check-toolchain: wrote ${findings.length} baseline row(s)`);
    process.exit(0);
  }
  const scope = touched === null ? () => true : ((s) => (p) => p === "." || s.has(p))(new Set(pinSet.map((p) => p.path)));
  const fail = judge(findings, readBaseline(), scope);
  for (const f of fail) console.log(`FAIL ${f}`);
  const what = touched === null ? `${pinSet.length} pins` : `${pinSet.length} pin(s) moved since ${touched}`;
  console.log(fail.length ? `check-toolchain: ${fail.length} finding(s) (${what}; manifest go ${m.go}, cue ${m.cue}, yaml ${m.yaml.path}@${m.yaml.version}, golangci-lint ${m.golangci_lint})` : `check-toolchain: OK (${what}; ${findings.length} baseline row(s) still in flight)`);
  process.exit(fail.length ? 1 : 0);
}
