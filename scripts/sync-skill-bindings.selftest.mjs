// sync-skill-bindings.selftest.mjs — prove every arm of the binding derivation can FAIL.
//
// A gate that cannot fail proves nothing, so each arm below builds a fixture, applies ONE mutation,
// and asserts that the REAL entry point (a subprocess, so `--check`'s exit code and message are the
// ones under test) goes RED carrying its own reason. The control arm asserts the pristine fixture is
// green, and the idempotence arm asserts that a second write is a no-op — "the generator is idempotent
// or it is wrong".
//
// The fixtures are temp trees, never this checkout: the self-test must be runnable on a tree whose
// submodules are not materialised (a session worktree), where the real corpus is absent.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { useTempRoot } from "./lib/temp-root.mjs";

useTempRoot("sync-skill-bindings.selftest");

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, "sync-skill-bindings.mjs");

/** A minimal but REAL fixture: two families, three skills (one name repeated across a third family in
 *  the collision arm), a farm with the correct entries, opencode. */
function fixture(dir) {
  mkdirSync(join(dir, "marketplace", "alpha", "skills", "one"), { recursive: true });
  mkdirSync(join(dir, "marketplace", "alpha", "skills", "two"), { recursive: true });
  mkdirSync(join(dir, "marketplace", "beta", "skills", "three"), { recursive: true });
  mkdirSync(join(dir, "marketplace", "beta", "agents"), { recursive: true });
  for (const p of [["alpha", "skills", "one"], ["alpha", "skills", "two"], ["beta", "skills", "three"]]) {
    writeFileSync(join(dir, "marketplace", ...p, "SKILL.md"), `---\nname: ${p[2]}\ndescription: |-\n  fixture\n---\n\nbody\n`);
  }
  writeFileSync(join(dir, "marketplace", "beta", "agents", "helper.md"), "---\nname: helper\ndescription: |-\n  fixture\n---\n\nbody\n");
  mkdirSync(join(dir, ".dsh", "skills"), { recursive: true });
  for (const [name, target] of [["one", "alpha"], ["two", "alpha"], ["three", "beta"]]) {
    symlinkSync(`../../marketplace/${target}/skills/${name}`, join(dir, ".dsh", "skills", name));
  }
  writeFileSync(join(dir, "opencode.json"), JSON.stringify({ skills: { paths: ["marketplace"] } }, null, 2) + "\n");
  mkdirSync(join(dir, "marketplace", ".claude-plugin"), { recursive: true });
  writeFileSync(join(dir, "marketplace", ".claude-plugin", "marketplace.json"), JSON.stringify({ name: "charly-plugins", plugins: [{ name: "charly-beta" }, { name: "charly-alpha" }] }, null, 2) + "\n");
  mkdirSync(join(dir, ".claude"), { recursive: true });
  writeFileSync(join(dir, ".claude", "settings.json"), CLAUDE_SETTINGS);
  return dir;
}

/** The fixture's `.claude/settings.json`: the derived pair in byte order, one OTHER marketplace's key
 *  that the derivation must preserve, and a sibling block that a rewrite must not touch. */
const CLAUDE_SETTINGS = `{
  "permissions": { "allow": ["Bash(git -C *)"] },
  "enabledPlugins": {
    "charly-alpha@charly-plugins": true,
    "charly-beta@charly-plugins": true,
    "other-tool@claude-plugins-official": false
  },
  "extraKnownMarketplaces": {}
}
`;

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

export function runSelfTest() {
  const base = mkdtempSync(join(tmpdir(), "sync-skill-bindings-"));
  const arms = [];
  const newFixture = (name) => fixture(mkdtempSync(join(base, `${name}-`)));
  const green = (name, args, out) => arm(name, true, run(args), /\bclean\b|done/, out);
  const red = (name, args, want) => arm(name, false, run(args), want);

  const results = [];
  function arm(name, expectGreen, r, want, note) {
    const output = `${r.stdout}${r.stderr}`;
    const ok = expectGreen ? r.status === 0 && want.test(output) : r.status === 1 && want.test(output);
    results.push({ name, ok, status: r.status, first: output.split("\n").find((l) => want.test(l)) ?? output.split("\n")[0], note });
  }

  // ---- control: the pristine fixture is a fixed point -------------------------
  {
    const d = newFixture("control");
    green("control: a correct tree is clean", ["--root", d, "--check"], "the pristine fixture");
  }

  // ---- the farm --------------------------------------------------------------
  {
    const d = newFixture("farm-missing");
    unlinkSync(join(d, ".dsh", "skills", "two"));
    red("farm: a missing entry is stale", ["--root", d, "--check"], /\.dsh\/skills.*STALE/);
  }
  {
    const d = newFixture("farm-extra");
    symlinkSync("../../marketplace/alpha/skills/one", join(d, ".dsh", "skills", "zzz-stale"));
    red("farm: an entry the corpus does not carry is stale", ["--root", d, "--check"], /\.dsh\/skills.*STALE/);
  }
  {
    const d = newFixture("farm-retarget");
    unlinkSync(join(d, ".dsh", "skills", "three"));
    symlinkSync("../../marketplace/alpha/skills/one", join(d, ".dsh", "skills", "three"));
    red("farm: a wrong symlink target is stale", ["--root", d, "--check"], /\.dsh\/skills.*STALE/);
  }
  {
    const d = newFixture("farm-nonsymlink");
    unlinkSync(join(d, ".dsh", "skills", "one"));
    writeFileSync(join(d, ".dsh", "skills", "one"), "not a symlink\n");
    red("farm: a non-symlink entry is stale, not silently shadowed", ["--root", d, "--check"], /\.dsh\/skills.*STALE/);
  }
  {
    const d = newFixture("farm-collision");
    mkdirSync(join(d, "marketplace", "gamma", "skills", "one"), { recursive: true });
    writeFileSync(join(d, "marketplace", "gamma", "skills", "one", "SKILL.md"), "---\nname: one\n---\n\nx\n");
    red("corpus: a name collision across families is a HARD failure", ["--root", d, "--check"], /collisions/);
  }

  // ---- the Claude plugin set -------------------------------------------------
  const settings = (d) => join(d, ".claude", "settings.json");
  const editSettings = (d, from, to) => {
    const t = readFileSync(settings(d), "utf8");
    if (!t.includes(from)) throw new Error(`fixture anchor missing: ${from}`);
    writeFileSync(settings(d), t.replace(from, to));
  };
  {
    const d = newFixture("claude-missing");
    editSettings(d, `    "charly-beta@charly-plugins": true,\n`, "");
    red("claude: a catalog plugin missing from enabledPlugins is stale (the 26-of-44 drift)", ["--root", d, "--check", "--only", "claude"], /settings\.json enabledPlugins.*STALE.*1 to enable/);
  }
  {
    const d = newFixture("claude-extra");
    editSettings(d, `"charly-beta@charly-plugins": true,`, `"charly-beta@charly-plugins": true,\n    "charly-gone@charly-plugins": true,`);
    red("claude: a key the catalog does not carry is stale", ["--root", d, "--check", "--only", "claude"], /settings\.json enabledPlugins.*STALE.*not in the catalog/);
  }
  {
    const d = newFixture("claude-disabled");
    editSettings(d, `"charly-alpha@charly-plugins": true`, `"charly-alpha@charly-plugins": false`);
    red("claude: a catalog plugin set to false is stale", ["--root", d, "--check", "--only", "claude"], /settings\.json enabledPlugins.*STALE.*not `true`/);
  }
  {
    const d = newFixture("claude-order");
    editSettings(d, `    "charly-alpha@charly-plugins": true,\n    "charly-beta@charly-plugins": true,`, `    "charly-beta@charly-plugins": true,\n    "charly-alpha@charly-plugins": true,`);
    red("claude: an out-of-byte-order set is stale", ["--root", d, "--check", "--only", "claude"], /settings\.json enabledPlugins.*STALE.*order only/);
  }
  {
    // The WRITE half: a stale set is rewritten to the derivation, the other marketplace's key keeps its
    // written value, and nothing outside the object moves. This is the arm that fails if the rewrite
    // drops a foreign key or reformats the file.
    const d = newFixture("claude-write");
    editSettings(d, `    "charly-beta@charly-plugins": true,\n`, "");
    const w = run(["--root", d, "--only", "claude"]);
    const after = readFileSync(settings(d), "utf8");
    const ok = w.status === 0 && after === CLAUDE_SETTINGS;
    results.push({
      name: "claude: the write restores the derivation, keeps the foreign key's value, and moves nothing else",
      ok,
      status: w.status,
      first: ok ? "byte-identical to the pristine fixture" : after.split("\n").slice(2, 7).join(" | "),
      note: "the rewrite is a byte-range edit of enabledPlugins only",
    });
  }
  {
    const d = newFixture("claude-catalog-absent");
    rmSync(join(d, "marketplace", ".claude-plugin"), { recursive: true, force: true });
    const before = readFileSync(settings(d), "utf8");
    const w = run(["--root", d, "--only", "claude"]);
    const strict = run(["--root", d, "--only", "claude", "--require-corpus"]);
    const out = `${w.stdout}${w.stderr}`;
    const ok = w.status === 0 && /carries no catalog/.test(out) && readFileSync(settings(d), "utf8") === before
      && strict.status === 1 && /FAIL: marketplace\/ carries no catalog/.test(`${strict.stdout}${strict.stderr}`);
    results.push({
      name: "claude: no catalog SKIPS visibly and writes nothing, and --require-corpus turns that into a FAILURE",
      ok,
      status: w.status,
      first: out.split("\n").find((l) => l.trim()) ?? "(no output)",
      note: `--require-corpus rc=${strict.status}`,
    });
  }

  // ---- the single-root reference --------------------------------------------
  {
    const d = newFixture("opencode-absent");
    writeFileSync(join(d, "opencode.json"), JSON.stringify({ skills: { paths: ["elsewhere"] } }, null, 2) + "\n");
    red("opencode: a paths list that does not name the corpus root fails", ["--root", d, "--check"], /must name the corpus root/);
  }

  // ---- the pi package pin: the THIRD surface a pin wave moves -----------------
  // `charly task ff` advanced the corpus and re-derived two of the three surfaces that name it, so
  // every wave reddened `check-harness-config` after its own derive step reported success
  // (opencharly/opencharly#1344). These arms pin the derivation, and the skip that keeps a session
  // worktree (an EMPTY `marketplace/`) green without pretending the pin was verified.
  const tagCorpus = (d, tag) => {
    const g = (args) => spawnSync("git", ["-C", join(d, "marketplace"), ...args], { encoding: "utf8" });
    g(["init", "-q"]);
    g(["config", "user.email", "fixture@example.com"]);
    g(["config", "user.name", "fixture"]);
    g(["add", "-A"]);
    g(["commit", "-q", "-m", "fixture"]);
    g(["tag", tag]);
    return tag;
  };
  const writePi = (d, ref) => {
    mkdirSync(join(d, ".pi"), { recursive: true });
    writeFileSync(
      join(d, ".pi", "settings.json"),
      JSON.stringify({ packages: [`git:github.com/opencharly/marketplace@${ref}`] }, null, 2) + "\n",
    );
  };
  {
    const d = newFixture("pi-stale");
    const tag = tagCorpus(d, "v2026.001.0001");
    writePi(d, "v1999.001.0001");
    const before = readFileSync(join(d, ".pi", "settings.json"), "utf8");
    red(
      "pi: a package pin that is not the corpus tag this tree carries is stale",
      ["--root", d, "--check", "--only", "pi"],
      /\.pi\/settings\.json.*STALE/,
    );
    // A CHECK MUST NOT MUTATE: the failed check above must leave the file exactly as it found it.
    const untouched = readFileSync(join(d, ".pi", "settings.json"), "utf8") === before;
    results.push({
      name: "pi: --check reports the stale pin and does NOT write it (a gate does not repair)",
      ok: untouched,
      status: untouched ? 0 : 1,
      first: untouched ? "byte-identical after the failed check" : "the check rewrote the file",
      note: "the defect the first version of syncPi shipped",
    });
    const w = run(["--root", d, "--only", "pi"]);
    const after = JSON.parse(readFileSync(join(d, ".pi", "settings.json"), "utf8")).packages[0];
    const again = run(["--root", d, "--check", "--only", "pi"]);
    results.push({
      name: "pi: the write moves the pin to the corpus tag, and the next check is clean",
      ok: w.status === 0 && after === `git:github.com/opencharly/marketplace@${tag}` && again.status === 0,
      status: w.status,
      first: after,
      note: `corpus tag ${tag}`,
    });
  }
  {
    const d = newFixture("pi-no-checkout");
    writePi(d, "v2026.001.0001");
    const r = run(["--root", d, "--check", "--only", "pi"]);
    const out = `${r.stdout}${r.stderr}`;
    results.push({
      name: "pi: a marketplace that is not a checkout SKIPS visibly and writes nothing",
      ok: r.status === 0 && /SKIPPED \(marketplace\/ is not checked out/.test(out),
      status: r.status,
      first: out.split("\n").find((l) => /SKIPPED/.test(l)) ?? out.split("\n")[0],
      note: "a session worktree's empty corpus — a skip, never a silent pass",
    });
  }

  // ---- the corpus-absent case: a clean, VISIBLE SKIP, never a crash ----------
  // The verdict here moved from FAIL (exit 1) to SKIP (exit 0) when the guard learned the difference
  // between a missing corpus and an empty one: the harness-config gate SKIPS on a tree without the
  // corpus (U2) and turns RED on a tree whose corpus reads as zero, so a writer that
  // failed where the gate skips would put the two arms back into disagreement — which is the defect
  // (opencharly/opencharly#508), not a detail of it. The anti-crash property asserted here is unchanged.
  {
    const d = mkdtempSync(join(base, "nocorpus-"));
    mkdirSync(join(d, ".git"), { recursive: true });
    writeFileSync(join(d, "opencode.json"), JSON.stringify({ skills: { paths: ["marketplace"] } }) + "\n");
    const r = run(["--check", "--only", "farm", "--root", d]);
    const out = `${r.stdout}${r.stderr}`;
    const clean = r.status === 0 && /carries no skills/.test(out) && !/ENOENT/.test(out) && !/node:fs/.test(out);
    results.push({
      name: "corpus absent: --only farm SKIPS VISIBLY rather than crashing, and agrees with the gate",
      ok: clean,
      status: r.status,
      first: out.split("\n").find((l) => l.trim()) ?? "(no output)",
      note: "the one guard the gate shares",
    });
  }

  // ---- --require-corpus: the SAME absent corpus, now a FAILURE ---------------
  // The wave's derive step passes this flag, because its contract is "the bump advanced the corpus,
  // so the bindings are re-derived" — a SKIP there leaves stale bindings behind a step that still
  // reports [pass] (measured on an unmaterialized session worktree: 45 entries where 46 were due,
  // caught only later by the pin gate). The default keeps the skip-visible verdict this suite pins
  // above, so the two callers get the two verdicts they each need; this arm is the one that fails
  // without the flag's branch in `corpusRootOrSkip`.
  {
    const d = mkdtempSync(join(base, "require-corpus-"));
    mkdirSync(join(d, ".git"), { recursive: true });
    writeFileSync(join(d, "opencode.json"), JSON.stringify({ skills: { paths: ["marketplace"] } }) + "\n");
    const strict = run(["--require-corpus", "--root", d]);
    const lax = run(["--check", "--root", d]);
    const strictOut = `${strict.stdout}${strict.stderr}`;
    const laxOut = `${lax.stdout}${lax.stderr}`;
    const strictFails = strict.status === 1 && /FAIL: marketplace\/ carries no/.test(strictOut) && /git submodule update --init marketplace/.test(strictOut);
    const laxSkips = lax.status === 0 && /carries no/.test(laxOut);
    results.push({
      name: "corpus absent: --require-corpus FAILS with the remedy named, while the default still SKIPS green",
      ok: strictFails && laxSkips,
      status: strict.status,
      first: strictOut.split("\n").find((l) => l.trim()) ?? "(no output)",
      note: `--require-corpus rc=${strict.status}, default --check rc=${lax.status}`,
    });
  }

  // ---- the corpus PRESENT but EMPTY: the case this defect shipped through -----
  // `git worktree add` creates the submodule MOUNT POINT, so every session worktree (U2)
  // has `marketplace/` present and EMPTY — and before this arm existed that was indistinguishable
  // from a corpus, so the writer derived ZERO skills and published it: 353 farm entries deleted,
  // `exit=0 done`. This arm is the one that fails without the
  // guard: existence is not materialisation.
  {
    const d = newFixture("corpus-empty");
    const farmBefore = readdirSync(join(d, ".dsh", "skills")).sort().join(",");
    rmSync(join(d, "marketplace"), { recursive: true, force: true });
    mkdirSync(join(d, "marketplace"), { recursive: true });
    const w = run(["--root", d]);
    const c = run(["--root", d, "--check"]);
    const farmAfter = readdirSync(join(d, ".dsh", "skills")).sort().join(",");
    const skipped = w.status === 0 && /carries no skills/.test(`${w.stdout}${w.stderr}`);
    const checkSkipped = c.status === 0 && /carries no skills/.test(`${c.stdout}${c.stderr}`);
    const intact = farmBefore === farmAfter;
    results.push({
      name: "corpus present but EMPTY: the writer SKIPS visibly and writes NOTHING, and --check agrees",
      ok: skipped && checkSkipped && intact,
      status: w.status,
      first: skipped ? "SKIP: marketplace/ is not materialised" : `the writer did not skip (rc=${w.status})`,
      note: `--check rc=${c.status}; farm byte-identical: ${intact}`,
    });
  }

  // ---- family directories WITHOUT skill files: the farm has no input ----------
  // This is the shape a checkout takes when the corpus's family directories are present and its skill
  // FILES are not — a partial fixture, or a tree whose corpus was never populated. The flat farm has
  // zero skills and must SKIP — because a farm derivation with no input would otherwise declare all
  // 353 entries stale, or delete them.
  {
    const d = newFixture("families-no-skills");
    const farmBefore = readdirSync(join(d, ".dsh", "skills")).sort().join(",");
    for (const fam of readdirSync(join(d, "marketplace"))) {
      const sk = join(d, "marketplace", fam, "skills");
      if (!existsSync(sk)) continue;
      for (const name of readdirSync(sk)) rmSync(join(sk, name, "SKILL.md"), { force: true });
    }
    const w = run(["--root", d]);
    const out = `${w.stdout}${w.stderr}`;
    const farmAfter = readdirSync(join(d, ".dsh", "skills")).sort().join(",");
    const farmSkipped = /carries no skills/.test(out);
    const intact = farmBefore === farmAfter;
    results.push({
      name: "family dirs but NO skill files: the farm SKIPS and deletes nothing",
      ok: w.status === 0 && farmSkipped && intact,
      status: w.status,
      first: farmSkipped ? "SKIP: marketplace/ carries no skills" : `no skip seen (rc=${w.status})`,
      note: `farm byte-identical: ${intact}`,
    });
  }

  // ---- idempotence: the write mode is a fixed point --------------------------
  {
    const d = newFixture("idempotent");
    const first = run(["--root", d]);
    const second = run(["--root", d]);
    const third = run(["--root", d, "--check"]);
    const ok = first.status === 0 && second.status === 0 && third.status === 0
      && /unchanged \(3 entries\)/.test(second.stdout);
    results.push({
      name: "idempotence: a write run twice changes nothing the second time",
      ok,
      status: second.status,
      first: second.stdout.split("\n").find((l) => /unchanged/.test(l)) ?? "(no line)",
      note: `check-after-write rc=${third.status}`,
    });
  }

  // ---- the real corpus, when it is materialised ------------------------------
  {
    const r = run(["--check"]);
    const output = `${r.stdout}${r.stderr}`;
    // The SKIP test goes FIRST: a tree whose corpus is unmaterialised also prints `clean` (every half
    // skipped, so nothing was stale), and testing `clean` first reported a skipped run as a verified
    // fixed point — a control that skips must say so.
    if (/carries no (skills|catalog)/.test(output)) {
      results.push({ name: "this checkout: SKIPPED — marketplace/ is not materialised", ok: true, status: r.status, first: "NOTICE skipped", note: "the same precondition the gate guards" });
    } else if (r.status === 0 && /clean/.test(output)) {
      results.push({ name: "this checkout: the derivation is already a fixed point", ok: true, status: 0, first: "sync-skill-bindings: clean", note: "the real corpus" });
    } else {
      results.push({ name: "this checkout: the derivation is already a fixed point", ok: false, status: r.status, first: output.split("\n")[0], note: "run without --check to fix" });
    }
  }

  const failed = results.filter((r) => !r.ok);
  for (const r of results) {
    console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  (rc=${r.status})  ${r.note ?? ""}`);
    if (!r.ok) console.log(`      saw: ${r.first}`);
  }
  console.log(`sync-skill-bindings --self-test: ${results.length - failed.length}/${results.length} arms live and correct`);
  if (failed.length) console.log(`FAIL: ${failed.length} arm(s) did not discriminate`);
  if (existsSync(base)) rmSync(base, { recursive: true, force: true });
  return failed.length === 0;
}
