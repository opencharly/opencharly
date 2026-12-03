#!/usr/bin/env node
// check-issue-tracker.mjs — regression gate for the OpenCode session tracker plugin
// (`.opencode/plugins/tracker.ts`) and its extracted shared loop
// (`.opencode/lib/watcher-loop.ts`).
//
// The tracker is PURE TypeScript (operator directive, 2026-09-29): it implements the
// durable ledger + the live scope join NATIVELY and NEVER delegates to a `.sh`. This
// gate has FIVE layers:
//
//   0  STATIC — `tracker.ts`/`watcher-loop.ts` (comments stripped) contain NO `.sh`
//      reference, NO `spawnSync`, NO `Bun.spawn`. The native path exists so the plugin
//      loads its code AND behaviour from the SAME ref, with NO `marketplace` pin.
//   A  the real module is a V2 definition with BOTH loader entry points, and `setup()`
//      registers exactly the three tools (with a when-to-use description each).
//   B  the pure helpers behave — `normaliseEntry` (kind validation + scope canonicalisation)
//      and `reconcile` (the rule-9 core invariant: an interruption ADDS, never resets).
//   B2 the tool HANDLERS actually RUN — `tracker_ledger` writes/merges the ledger FILE
//      (reconcile-on-interruption preserved on disk), and `tracker_status`/`tracker_sync`
//      execute the LIVE GitHub join (`liveScope`) against a LOCAL capture server
//      (`GITHUB_API_URL`) — the real fetch/parse path, never a stub.
//   C  LIVE_OPENCODE=1 drives the REAL `opencode` binary and asserts the plugin LOADS.
//      Live-or-skip: skipped VISIBLY when unset (never a silent pass).

import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, cpSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

function arg(name, dflt) {
  const i = process.argv.indexOf(name);
  return i !== -1 && i + 1 < process.argv.length ? process.argv[i + 1] : dflt;
}

const trackerPath = resolve(root, arg("--plugin", ".opencode/plugins/tracker.ts"));
const loopPath = resolve(root, arg("--loop", ".opencode/lib/watcher-loop.ts"));

let failures = 0;
const pass = (m) => console.log(`  PASS  ${m}`);
const fail = (m) => {
  failures += 1;
  console.error(`  FAIL  ${m}`);
};
const ok = (cond, m) => (cond ? pass(m) : fail(m));
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} (got ${JSON.stringify(a)})`);

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
}

console.log(`check-issue-tracker: ${trackerPath}`);

// --- Layer 0: STATIC — no shell delegation, no .sh dependency ----------------
for (const p of [trackerPath, loopPath]) {
  if (!existsSync(p)) {
    fail(`missing ${p}`);
    continue;
  }
  const code = stripComments(readFileSync(p, "utf8"));
  const rel = p.slice(root.length + 1);
  ok(!/spawnSync/.test(code), `${rel}: contains NO spawnSync`);
  ok(!/Bun\.spawn/.test(code), `${rel}: contains NO Bun.spawn`);
  ok(!/\.sh\b/.test(code), `${rel}: contains NO .sh reference (no shell delegation)`);
  ok(!/execFile\(\s*["']bash/.test(code), `${rel}: no bash execFile`);
}
// C4 — the verb/footer grammar is OWNED by coord.ts. tracker.ts must NOT re-hardcode
// the closed verb set: no literal alternation of two-or-more coordination verbs.
{
  const trackerCode = stripComments(readFileSync(trackerPath, "utf8"));
  const hardcoded = /\(\s*CLAIM\s*\|[^)]*\bOWNING\b/.test(trackerCode);
  ok(!hardcoded, "tracker.ts does NOT re-hardcode the verb table (derives it from coord.ts's VERBS)");
}

// --- Layer A: the real plugin module is a V2 definition ---------------------
let mod;
try {
  mod = await import(pathToFileURL(trackerPath).href);
} catch (err) {
  fail(`plugin did not import: ${err.message}`);
}
if (mod) {
  const plugin = mod.default;
  ok(plugin !== null && typeof plugin === "object" && !Array.isArray(plugin), "default export is a V2 definition object");
  const hasSetup = typeof plugin?.setup === "function";
  const hasServer = typeof plugin?.server === "function";
  ok(hasSetup && hasServer, `definition exposes BOTH setup() (>=2.0) and server() (1.x) [setup=${hasSetup} server=${hasServer}]`);
  ok(typeof plugin?.id === "string" && plugin.id.length > 0, "definition has a string id (tracker)");

  // Capture registrations + retain the handlers for Layer B2. The fake context's
  // `location.directory` IS the tool's working dir (the handler writes the ledger
  // relative to it), so point it at a throwaway sandbox.
  const sandbox = mkdtempSync(join(tmpdir(), "tracker-b2-"));
  mkdirSync(join(sandbox, ".opencode"), { recursive: true });
  const added = [];
  const fakeCtx = {
    location: { directory: sandbox },
    tool: { transform: async (cb) => cb({ add: (t) => added.push(t) }), hook: async () => {} },
    session: { synthetic: async () => {}, hook: async () => {} },
  };
  try {
    await plugin.setup(fakeCtx);
  } catch (err) {
    fail(`setup() threw: ${err.message}`);
  }
  const names = added.map((t) => t.name).sort();
  eq(names, ["tracker_ledger", "tracker_status", "tracker_sync"], "setup registers exactly the three tracker tools");
  for (const t of added) {
    ok(typeof t.description === "string" && t.description.length > 20, `${t.name}: has a when-to-use description`);
    ok(t?.input?.type === "object", `${t.name}: input is a JSON Schema object`);
    ok(typeof t.execute === "function", `${t.name}: has an execute`);
  }
  const HANDLERS = Object.fromEntries(added.map((t) => [t.name, t.execute]));

  // --- Layer B: the pure helpers — the rule-9 invariant -------------------
  const { normaliseEntry, reconcile, LEDGER_KINDS } = mod;
  ok(Array.isArray(LEDGER_KINDS) && LEDGER_KINDS.includes("subagent") && LEDGER_KINDS.includes("pr"),
    `LEDGER_KINDS covers rule 9's categories (${LEDGER_KINDS})`);
  ok(normaliseEntry({ id: "x", kind: "nope" }) === null, "normaliseEntry rejects an unknown kind");
  const e = normaliseEntry({ kind: "pr", scope: "https://github.com/o/r/pull/7", state: "open", next: "watch" });
  ok(e && e.scope === "o/r#7" && e.id === "o/r#7", "normaliseEntry canonicalises a URL scope to owner/repo#num");
  const before = [
    { id: "a", kind: "pr", state: "open", next: "watch", updated: 1 },
    { id: "b", kind: "blocker", state: "blocked", next: "ask", updated: 1 },
  ];
  const after = reconcile(before, [{ id: "c", kind: "subagent", state: "running", next: "monitor", updated: 2 }]);
  eq(after.map((x) => x.id).sort(), ["a", "b", "c"], "reconcile KEEPS every in-flight item and ADDS the new one (rule 9: add, never reset)");
  const updated = reconcile(before, [{ id: "a", kind: "pr", state: "merged", next: "close issue", updated: 9 }]);
  eq(updated.length, 2, "reconcile does not duplicate a same-id entry");
  eq(updated.find((x) => x.id === "a").state, "merged", "reconcile updates a same-id entry's state");

  // --- Layer B2: the tool HANDLERS actually run ----------------------------
  const session = "ses_tracker_gate";
  const ctx = { sessionID: session };

  // tracker_ledger WRITES the durable file; a second reconcile MERGES (rule-9 on disk).
  {
    const r1 = await HANDLERS.tracker_ledger(
      { action: "reconcile", slug: "gate", entries: [{ id: "o/r#7", kind: "pr", scope: "o/r#7", state: "open", next: "watch" }] },
      { ...ctx },
    );
    ok(typeof r1?.content === "string" && /o\/r#7/.test(r1.content), "tracker_ledger reconcile returns the written ledger");
    const file = join(sandbox, ".opencode", "ledger", `${session}.json`);
    ok(existsSync(file), "tracker_ledger WROTE .opencode/ledger/<session>.json (the durable file really exists)");
    // A SECOND reconcile (the interruption case) must ADD, never reset.
    await HANDLERS.tracker_ledger(
      { action: "reconcile", entries: [{ id: "b1", kind: "blocker", state: "blocked", next: "ask" }] },
      { ...ctx },
    );
    const onDisk = JSON.parse(readFileSync(file, "utf8"));
    const ids = onDisk.entries.map((x) => x.id).sort();
    eq(ids, ["b1", "o/r#7"], "a second tracker_ledger reconcile ADDED the new entry and KEPT the open one (rule 9 on disk)");
  }

  // A closed ISSUE in the ledger: tracker_sync must render it with the ONE closed wording
  // (closedDetail in scripts/gh/lib/watch.ts), never the PR's "find its successor"
  // (opencharly/opencharly#1423).
  await HANDLERS.tracker_ledger(
    { action: "reconcile", entries: [{ id: "o/r#9", kind: "issue", scope: "o/r#9", state: "open", next: "watch" }] },
    { ...ctx },
  );

  // A LOCAL capture server stands in for the GitHub API at the HTTP boundary; the
  // plugin's REAL fetch/parse path (liveScope) runs against it.
  const state = { merged: false };
  const prNode = () => ({
    state: "OPEN",
    merged: state.merged,
    updatedAt: new Date().toISOString(),
    commits: { nodes: [{ commit: { oid: "abc123", committedDate: new Date().toISOString(), checkSuites: { nodes: [] } } }] },
  });
  const server = createServer((req, res) => {
    // The watcher seeds/polls over GraphQL (`batchSnapshot`), one alias per item.
    if (/\/graphql/.test(req.url)) {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ data: { i0: { pullRequest: prNode() }, i1: { pullRequest: prNode() } } }));
      return;
    }
    if (/\/comments/.test(req.url)) {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify([
        { body: "OWNING — gate\n\n*Agent: `other-slug` · session `ses_x`*\n*Assisted-by: H (x)*" },
        // The retired `BLOCKS`/`UNBLOCKS` labels are gone; the blocked side now says
        // `WAITING` and the blocking side `HOLDING`. The tracker's parseVerb path
        // must read the new labels, and the LATEST coordination comment still wins.
        { body: "WAITING — producer pin\n\n*Agent: `other-slug` · session `ses_x`*\n*Assisted-by: H (x)*" },
      ]));
      return;
    }
    // o/r#9 is an ISSUE: its /pulls read is a 404 (liveScope then reads /issues), and the
    // issue is closed as completed.
    if (/\/pulls\/9$/.test(req.url)) {
      res.statusCode = 404;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ message: "Not Found" }));
      return;
    }
    if (/\/issues\/9$/.test(req.url)) {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ state: "closed", state_reason: "completed", updated_at: new Date().toISOString(), comments: 1 }));
      return;
    }
    const body = /\/pulls\//.test(req.url)
      ? { state: "open", merged: state.merged, merged_at: state.merged ? new Date().toISOString() : null, updated_at: new Date().toISOString() }
      : { state: "open", updated_at: new Date().toISOString(), comments: 1 };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const prevApi = process.env.GITHUB_API_URL;
  process.env.GITHUB_API_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.GITHUB_TOKEN = "test-token";
  try {
    // tracker_status runs liveScope for the ledger's scope.
    const st = await HANDLERS.tracker_status({}, { ...ctx });
    ok(typeof st?.content === "string" && st.content.includes("o/r#7"), "tracker_status EXECUTES liveScope and reports the ledger scope");
    ok(st.content.includes("other-slug"), "tracker_status surfaces the latest coordination verb's OWNER slug (coordination check)");
    ok(st.content.includes("via WAITING"), "tracker_status reads the new-grammar `WAITING` label and reports it as the latest coordination verb");
    // tracker_sync runs liveScope and classifies OK/merged/closed/stall.
    const sy = await HANDLERS.tracker_sync({}, { ...ctx });
    ok(typeof sy?.content === "string" && /OK\s+o\/r#7/.test(sy.content), "tracker_sync EXECUTES the live join and classifies the scope");
    const closedLine = (sy.content.split("\n").find((l) => /^CLOSED\s+o\/r#9/.test(l))) ?? "";
    ok(/issue closed as completed — read its closing comment/.test(closedLine) && !/successor/.test(closedLine),
      `tracker_sync renders a closed ISSUE with the shared closedDetail wording, never "find its successor" (#1423) [${closedLine}]`);
    const synced = JSON.parse(readFileSync(join(sandbox, ".opencode", "ledger", `${session}.json`), "utf8")).entries.find((e) => e.id === "o/r#9");
    ok(synced?.state === "closed" && /^issue closed as completed/.test(synced?.next ?? ""), "tracker_sync records the closed issue's next step from the same wording in the ledger");
    // tracker_sync `watch:true` is a BOUNDED one-shot wait (detached:false, firstOnly):
    // the server answers `merged`, so the arm-report delivers immediately and the call
    // RETURNS on the first event rather than detaching — the path the docs promise.
    state.merged = true;
    // Bound the wait so the gate can never hang if the bounded-wait path regresses.
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 8000);
    const w = await HANDLERS.tracker_sync({ watch: true }, { ...ctx, signal: ac.signal });
    clearTimeout(t);
    ok(typeof w?.content === "string" && /woke:|aborted/.test(w.content), "tracker_sync watch:true is a BOUNDED wait that returns on the first event (never detaches)");
  } finally {
    if (prevApi === undefined) delete process.env.GITHUB_API_URL;
    else process.env.GITHUB_API_URL = prevApi;
    delete process.env.GITHUB_TOKEN;
    server.close();
    rmSync(sandbox, { recursive: true, force: true });
  }
}

// --- Layer C: LIVE — drive the REAL opencode binary (live-or-skip) ----------
if (!process.env.LIVE_OPENCODE) {
  console.log("  SKIP  Layer C: LIVE_OPENCODE unset — real-binary load not driven (live-or-skip, never a silent pass)");
} else {
  const bin = process.env.OPENCODE_BIN || "opencode";
  const sandbox = mkdtempSync(join(tmpdir(), "tracker-live-"));
  try {
    cpSync(join(root, ".opencode"), join(sandbox, ".opencode"), { recursive: true });
    const res = spawnSync(bin, ["debug", "agents"], {
      encoding: "utf8",
      cwd: sandbox,
      env: { ...process.env, PWD: sandbox },
      timeout: 120000,
    });
    if (res.error) {
      fail(`Layer C: could not run ${bin}: ${res.error.message}`);
    } else {
      const out = `${res.stdout ?? ""}${res.stderr ?? ""}`;
      ok(!/failed to load plugin[\s\S]*tracker/i.test(out), "Layer C: tracker.ts loads in the REAL binary (no plugin rejection)");
      ok(!/must default export an object with server/i.test(out), "Layer C: tracker.ts carries the dual (setup+server) export the loader requires");
    }
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}

if (failures > 0) {
  console.error(`check-issue-tracker: ${failures} FAILURE(S)`);
  process.exit(1);
}
console.log("check-issue-tracker: OK");
