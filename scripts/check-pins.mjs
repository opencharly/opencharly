#!/usr/bin/env node
// check-pins.mjs — D-REF-10: every pin a change touches names its producer's newest release, or
// for a submodule the tip of its declared branch, as of the time of the change's head commit.
//
// TOUCHED. A pin is touched when the diff merge-base(base, head)..head changes its file; a diff
// that moves any gitlink or changes .gitmodules touches every gitlink of the head tree.
//
// WHAT IS A PIN. A gitlink; an `@github.com/<owner>/<repo>[/path]:<release or commit>` reference
// and the `{repo, release}` map in a YAML document; a `plugin-x@<release>` row of
// host-command-plugins.txt; a go.mod requirement on an `opencharly` module; an `opencharly`
// reusable workflow or action `uses:`. A `uses:` may name its producer's default branch instead of a
// release, which is always current; any other branch or ref there is stale. Elsewhere a reference
// that names a branch records no commit and is not a pin. A repository's reference to itself is not a pin of another
// repository. Documents under testdata/ and design/ are fixtures and examples, not the tree's pins.
//
// AS OF THE HEAD COMMIT. A release is the newest CalVer tag whose name is not later than the head
// commit's time; a branch tip is its last first-parent commit not later than that time. A producer
// that moves after the head was committed therefore changes no verdict.
//
// An edge (a `pin_map` row of charly.yml) is judged against its source's gitlink.
//
// There is no hold, allowlist or baseline: a pin that fails at its tip is fixed upstream.
//
// Exit: 0 every touched pin is current; 1 a pin is not; 2 a pin could not be judged.
// Usage: node scripts/check-pins.mjs [--root DIR] [--base REF] [--head REF] [--repo OWNER/NAME]
//                                    [--json] [--self-test]
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const argv = process.argv.slice(2);
const flag = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const BIG = { encoding: "utf8", maxBuffer: 1 << 27 };
const CONCURRENCY = 16;

// The sortable minute of a CalVer name: v2026.DDD.HHMM, or a module's v0.2026DDD.HHMM.
export function calver(tag) {
  const m = tag.match(/^v(\d{4})\.(\d{3})\.(\d{4})$/) ?? tag.match(/^v0\.(\d{4})(\d{3})\.(\d{1,4})$/);
  return m ? Number(m[1]) * 1e7 + Number(m[2]) * 1e4 + Number(m[3]) : null;
}
export function minuteOf(epochSeconds) {
  const d = new Date(epochSeconds * 1000);
  const day = Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000);
  return d.getUTCFullYear() * 1e7 + day * 1e4 + d.getUTCHours() * 100 + d.getUTCMinutes();
}

const skipped = (path) => /(^|\/)(testdata|design)\//.test(path);

// The pins one file records: {line, repo ("owner/name"), sub, pin, kind}.
export function filePins(path, text) {
  const out = [];
  const lineAt = (index) => text.slice(0, index).split("\n").length;
  const add = (index, kind, repo, pin, sub = "") => out.push({ line: lineAt(index), kind, repo, pin, sub });
  const base = path.slice(path.lastIndexOf("/") + 1);
  if (base === "go.mod") {
    for (const m of text.matchAll(/^[ \t]*(?:require[ \t]+)?github\.com\/opencharly\/([\w.-]+)((?:\/[\w.-]+)*)[ \t]+(v[\w.+-]+)[^\n]*$/gm)) {
      if (!m[0].includes("=>")) add(m.index, "module", `opencharly/${m[1]}`, m[3], m[2].slice(1));
    }
    return out;
  }
  if (base === "host-command-plugins.txt") {
    for (const m of text.matchAll(/^([\w.-]+)@(v\d{4}\.\d{3}\.\d{4})[ \t]*$/gm)) add(m.index, "reference", `opencharly/${m[1]}`, m[2]);
    return out;
  }
  if (!/\.ya?ml$/.test(base)) return out;
  const live = text.replace(/^([ \t]*)#[^\n]*$/gm, (line) => " ".repeat(line.length));
  const PIN = "(v\\d{4}\\.\\d{3}\\.\\d{4}|[0-9a-f]{40})(?![\\w.-])";
  for (const m of live.matchAll(new RegExp(`@github\\.com/([\\w.-]+/[\\w.-]+?)(?:/[\\w./-]+)?:${PIN}`, "g"))) add(m.index, "reference", m[1], m[2]);
  for (const m of live.matchAll(new RegExp(`\\brepo:[ \\t]*['"]?([\\w.-]+/[\\w.-]+)['"]?[ \\t]*[,\\n][ \\t]*release:[ \\t]*['"]?${PIN}`, "g"))) add(m.index, "reference", m[1], m[2]);
  for (const m of live.matchAll(/\buses:[ \t]*['"]?(opencharly\/[\w.-]+)(?:\/[\w./-]+)?@([\w./-]+)/g)) add(m.index, "workflow", m[1], m[2]);
  return out;
}

async function pool(items, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}

export async function judge({ root, base, head, ownRepo }) {
  const git = (...a) => execFileSync("git", ["-C", root, ...a], BIG);
  const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
  const headSha = git("rev-parse", "--verify", `${head}^{commit}`).trim();
  const mergeBase = git("merge-base", base, headSha).trim();
  const asOfEpoch = Number(git("show", "-s", "--format=%ct", headSha).trim());
  const asOf = minuteOf(asOfEpoch);
  const own = (ownRepo ?? tryGit("remote", "get-url", "origin")?.trim().match(/([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1] ?? "").toLowerCase();

  // --raw names each side's mode, so a moved gitlink is told from a file.
  const raw = git("diff", "--raw", "--no-renames", "-z", mergeBase, headSha).split("\0");
  const files = [];
  let gitlinksTouched = false;
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const [oldMode, newMode, , , status] = raw[i].slice(1).split(" ");
    const path = raw[i + 1];
    if (oldMode === "160000" || newMode === "160000" || path === ".gitmodules") gitlinksTouched = true;
    if (status !== "D" && newMode !== "160000" && !skipped(path)) files.push(path);
  }

  const findings = [], undecided = [];
  let count = 0;
  const cache = new Map();
  const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  const urlOf = (repo) => `https://github.com/${repo}.git`;
  const lsRemote = (url, ...refs) => once(`ls ${url} ${refs.join(" ")}`, async () => {
    const { stdout } = await run("git", ["ls-remote", url, ...refs], BIG);
    return stdout.split("\n").filter(Boolean).map((l) => l.split("\t"));
  });
  const defaultBranch = (url) => once(`default ${url}`, async () => {
    const { stdout } = await run("git", ["ls-remote", "--symref", url, "HEAD"], BIG);
    const branch = stdout.match(/^ref: refs\/heads\/(\S+)\tHEAD$/m)?.[1];
    if (!branch) throw new Error(`${url} names no default branch`);
    return branch;
  });
  const newestRelease = async (repo, sub, module) => {
    const prefix = sub ? `refs/tags/${sub}/` : "refs/tags/";
    const rows = await lsRemote(urlOf(repo), "refs/tags/*");
    const shas = new Map(rows.map(([sha, ref]) => [ref, sha]));
    let best = null;
    for (const [ref, sha] of shas) {
      if (ref.endsWith("^{}") || !ref.startsWith(prefix)) continue;
      const tag = ref.slice(prefix.length);
      const at = calver(tag);
      if (at === null || at > asOf || tag.startsWith("v0.") !== module) continue;
      if (!best || at > best.at) best = { at, tag, commit: shas.get(`${ref}^{}`) ?? sha };
    }
    if (!best) throw new Error(`${repo}${sub ? `/${sub}` : ""} serves no release at or before the head commit's time`);
    return best;
  };
  const scratch = mkdtempSync(join(tmpdir(), "check-pins-"));
  // The branch's last first-parent commit not later than the head commit. Commits only are fetched.
  const tipAsOf = (url, branch) => once(`tip ${url} ${branch}`, async () => {
    const [row] = await lsRemote(url, `refs/heads/${branch}`);
    if (!row) throw new Error(`${url} serves no branch ${branch}`);
    const dir = mkdtempSync(join(scratch, "r-"));
    await run("git", ["init", "-q", "--bare", dir]);
    await run("git", ["-C", dir, "fetch", "-q", "--no-tags", "--filter=tree:0", url, `refs/heads/${branch}`], BIG);
    const { stdout } = await run("git", ["-C", dir, "rev-list", "-1", "--first-parent", `--before=@${asOfEpoch}`, "FETCH_HEAD"], BIG);
    return { tip: stdout.trim(), served: row[0] };
  });

  const work = [];
  try {
    for (const path of files) {
      const text = tryGit("show", `${headSha}:${path}`);
      if (text === null) continue;
      for (const p of filePins(path, text)) {
        if (p.repo.toLowerCase() === own) continue;
        count++;
        work.push({ where: `${path}:${p.line}`, name: `${p.repo}${p.sub ? `/${p.sub}` : ""}`, pin: p.pin, check: async () => {
          if (p.kind === "workflow" && p.pin === await defaultBranch(urlOf(p.repo))) return null;
          const newest = await newestRelease(p.repo, p.sub, p.kind === "module");
          return p.pin === newest.tag || p.pin === newest.commit ? null : { want: newest.tag, fix: p.kind === "module" ? `go get github.com/${p.repo}${p.sub ? `/${p.sub}` : ""}@${newest.tag}` : p.kind === "workflow" ? `name ${newest.tag}` : "charly box reconcile" };
        } });
      }
    }

    if (gitlinksTouched) {
      const links = git("ls-tree", "-r", "-z", headSha).split("\0").filter((l) => l.startsWith("160000 "))
        .map((l) => ({ sha: l.split(/\s+/)[2], path: l.slice(l.indexOf("\t") + 1) }));
      const modules = new Map();
      for (const row of (tryGit("config", "--blob", `${headSha}:.gitmodules`, "--list") ?? "").split("\n")) {
        const m = row.match(/^submodule\.(.*)\.(path|url|branch)=(.*)$/);
        if (m) modules.set(m[1], { ...(modules.get(m[1]) ?? {}), [m[2]]: m[3] });
      }
      const byPath = new Map([...modules.values()].map((v) => [v.path, v]));
      const manifest = tryGit("show", `${headSha}:charly.yml`) ?? "";
      const source = manifest.match(/^[ \t]*pinned_from:[ \t]*(\S+)[ \t]*$/m)?.[1];
      const edges = new Map();
      for (const m of (manifest.match(/^([ \t]*)pin_map:\n((?:\1[ \t]+[^\n]*\n)+)/m)?.[2] ?? "").matchAll(/^[ \t]*([\w./-]+):[ \t]*([\w./-]+)[ \t]*$/gm)) edges.set(m[1], m[2]);
      for (const link of links) {
        count++;
        work.push({ where: link.path, name: link.path, pin: link.sha, check: async () => {
          const twin = edges.get(link.path);
          if (twin) {
            const from = links.find((l) => l.path === source);
            const url = byPath.get(source)?.url;
            if (!from || !url) throw new Error(`the edge's source ${source} is not a declared submodule`);
            const dir = await once(`tree ${url} ${from.sha}`, async () => {
              const d = mkdtempSync(join(scratch, "s-"));
              await run("git", ["init", "-q", "--bare", d]);
              await run("git", ["-C", d, "fetch", "-q", "--no-tags", "--depth=1", "--filter=blob:none", url, from.sha], BIG);
              return d;
            });
            const { stdout } = await run("git", ["-C", dir, "ls-tree", from.sha, "--", twin], BIG);
            const want = stdout.split(/\s+/)[2];
            if (!want) throw new Error(`${source} records no gitlink ${twin}`);
            return link.sha === want ? null : { want, fix: `advance ${source}, then charly task ff` };
          }
          const declared = byPath.get(link.path);
          if (!declared?.url) throw new Error("no .gitmodules entry names its url");
          const branch = declared.branch ?? "main";
          const [row] = await lsRemote(declared.url, `refs/heads/${branch}`);
          if (row?.[0] === link.sha) return null;
          const { tip } = await tipAsOf(declared.url, branch);
          return link.sha === tip ? null : { want: tip, fix: "charly task ff" };
        } });
      }
    }

    await pool(work, async (item) => {
      try {
        const stale = await item.check();
        if (stale) findings.push({ where: item.where, name: item.name, pin: item.pin, ...stale });
      } catch (error) {
        undecided.push({ where: item.where, name: item.name, pin: item.pin, why: String(error.stderr || error.message).trim().split("\n")[0] });
      }
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  const byWhere = (a, b) => a.where.localeCompare(b.where, "en", { numeric: true });
  return { head: headSha, asOf, pins: count, findings: findings.sort(byWhere), undecided: undecided.sort(byWhere) };
}

// The arms, on local repositories that stand in for the producers (git's url.insteadOf).
async function selfTest() {
  const root = mkdtempSync(join(tmpdir(), "check-pins-test-"));
  let failed = 0;
  const arm = (name, ok) => { console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}`); if (!ok) failed++; };
  try {
    const at = (day) => `2026-12-${day}T12:00:00Z`;
    const g = (dir, date, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", "-c", "protocol.file.allow=always", ...a],
      { ...BIG, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }).trim();
    const repo = (name) => { const d = join(root, "opencharly", `${name}.git`); mkdirSync(d, { recursive: true }); execFileSync("git", ["init", "-q", "-b", "main", d]); g(d, at("01"), "config", "uploadpack.allowFilter", "true"); g(d, at("01"), "config", "uploadpack.allowAnySHA1InWant", "true"); return d; };
    const commit = (d, day, file, text, ...tags) => { mkdirSync(join(d, file, ".."), { recursive: true }); writeFileSync(join(d, file), text); g(d, at(day), "add", "-A"); g(d, at(day), "commit", "-q", "-m", file); for (const t of tags) g(d, at(day), "tag", t); return g(d, at(day), "rev-parse", "HEAD"); };

    const lib = repo("lib");
    const old = commit(lib, "01", "a", "1", "v2026.335.1200", "v0.2026335.1200", "candy/x/v0.2026335.1200");
    const cur = commit(lib, "02", "a", "2", "v2026.336.1200", "v0.2026336.1200", "candy/x/v0.2026336.1200");
    const app = repo("app");
    commit(app, "01", "README", "app");
    const gitmodules = (name) => `[submodule "${name}"]\n\tpath = ${name}\n\turl = https://github.com/opencharly/${name}.git\n`;
    const link = (name, sha, day, extra = "") => { writeFileSync(join(app, ".gitmodules"), gitmodules(name) + extra); g(app, at(day), "add", ".gitmodules"); g(app, at(day), "update-index", "--add", "--cacheinfo", `160000,${sha},${name}`); g(app, at(day), "commit", "-q", "-m", "link"); };

    process.env.GIT_CONFIG_COUNT = "1";
    process.env.GIT_CONFIG_KEY_0 = `url.file://${root}/.insteadOf`;
    process.env.GIT_CONFIG_VALUE_0 = "https://github.com/";
    const verdict = () => judge({ root: app, base: "HEAD~1", head: "HEAD", ownRepo: "opencharly/app" });
    const names = (r) => r.findings.map((f) => f.where).join(" ");

    commit(app, "03", "charly.yml", "a: '@github.com/opencharly/lib/candy/x:v2026.336.1200'\n# '@github.com/opencharly/lib:v2026.335.1200'\nb: '@github.com/opencharly/lib:main'\n");
    let r = await verdict();
    arm("a newest reference passes; a comment and a branch are not pins", r.pins === 1 && r.findings.length === 0 && r.undecided.length === 0);
    commit(app, "03", "charly.yml", "a: '@github.com/opencharly/lib:v2026.335.1200'\nc: {repo: opencharly/lib, release: v2026.335.1200}\n");
    r = await verdict();
    arm("a stale reference and a stale {repo, release} map are found", names(r) === "charly.yml:1 charly.yml:2" && r.findings[0].want === "v2026.336.1200");
    commit(app, "03", "go.mod", "module x\n\nrequire (\n\tgithub.com/opencharly/lib v0.2026335.1200\n\tgithub.com/opencharly/lib/candy/x v0.2026336.1200 // indirect\n)\n\nreplace github.com/opencharly/lib => ../lib\n");
    r = await verdict();
    arm("a stale module requirement is found, a current nested one is not, a replace is no pin", r.pins === 2 && names(r) === "go.mod:4");
    commit(app, "03", "scripts/host-command-plugins.txt", "# list\nlib@v2026.335.1200\n");
    arm("a stale welded row is found", names(await verdict()) === "scripts/host-command-plugins.txt:2");
    commit(app, "03", ".github/workflows/ci.yml", `jobs:\n  a:\n    uses: opencharly/lib/.github/workflows/x.yml@${old}\n  b:\n    uses: actions/checkout@${old}\n`);
    r = await verdict();
    arm("a stale reusable-workflow commit is found, a third party's action is not judged", r.pins === 1 && names(r) === ".github/workflows/ci.yml:3");
    commit(app, "03", ".github/workflows/ci.yml", "jobs:\n  a:\n    uses: opencharly/lib/.github/workflows/x.yml@main\n  b:\n    uses: opencharly/lib/.github/workflows/x.yml@feat/x\n");
    r = await verdict();
    arm("a workflow on the producer's default branch is current, on another branch it is stale", r.pins === 2 && names(r) === ".github/workflows/ci.yml:5");
    commit(app, "03", "note.md", "no pins");
    r = await verdict();
    arm("a pin in an untouched file is not judged", r.pins === 0 && r.findings.length === 0);
    commit(app, "03", "testdata/charly.yml", "a: '@github.com/opencharly/lib:v2026.335.1200'\n");
    arm("a fixture's reference is not a pin of the tree", (await verdict()).pins === 0);
    link("lib", old, "03");
    r = await verdict();
    arm("a gitlink behind its branch tip fails", names(r) === "lib" && r.findings[0].want === cur);
    link("lib", cur, "03");
    commit(lib, "04", "a", "3", "v2026.338.1200");
    arm("a producer that moved after the head commit changes no verdict", (await verdict()).findings.length === 0);
    commit(app, "03", "charly.yml", "a: '@github.com/opencharly/lib:v2026.336.1200'\n");
    arm("a release tagged after the head commit changes no verdict", (await verdict()).findings.length === 0);
    link("lib", old, "05", "\tbranch = main\n");
    arm("the same gitlink fails once the head commit is later than the move", names(await verdict()) === "lib");
    commit(app, "05", "charly.yml", "a: '@github.com/opencharly/absent:v2026.336.1200'\n");
    r = await verdict();
    arm("a producer that cannot be read is undecided, never a pass", r.undecided.length === 1 && r.findings.length === 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  if (failed) { console.error(`check-pins: self-test FAILED (${failed})`); process.exit(1); }
  console.log("check-pins: self-test OK");
}

async function main() {
  if (argv.includes("--self-test")) return selfTest();
  const result = await judge({ root: resolve(flag("--root", ".")), base: flag("--base", "origin/main"), head: flag("--head", "HEAD"), ownRepo: flag("--repo") });
  if (argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else {
    for (const f of result.findings) console.log(`STALE      ${f.where}: ${f.name} pins ${f.pin}, newest is ${f.want} (${f.fix})`);
    for (const u of result.undecided) console.log(`UNDECIDED  ${u.where}: ${u.name} ${u.pin} — ${u.why}`);
    console.log(`check-pins: ${result.pins} touched pin(s) judged as of the head commit ${result.head}: ${result.findings.length} stale, ${result.undecided.length} undecided`);
  }
  process.exitCode = result.findings.length ? 1 : result.undecided.length ? 2 : 0;
}

await main().catch((error) => { console.error(`check-pins: ${error.stderr || error.message}`); process.exit(2); });
