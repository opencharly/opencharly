#!/usr/bin/env node
// check-issue-tracker.mjs — the gate for OpenCode's session tracker plugin
// (`.opencode/plugins/tracker.ts`).
//
// The tracker is a BINDING: it owns no ledger, no GitHub client and no ownership rule, and
// runs the shared toolset's commands (`scripts/gh/cli.ts`) in process. The layers:
//
//   0  STATIC — the plugin delegates to no shell (no `.sh`, `spawnSync`, `Bun.spawn`) and
//      carries no ledger store, no GitHub call and no verb table of its own.
//   A  the real module is a V2 definition with BOTH loader entry points, and `setup()`
//      registers exactly the three tools (with a when-to-use description each).
//   B  the pure helpers behave — the argv a ledger call becomes, and the identity flags.
//   B2 the tool HANDLERS run — `tracker_ledger` writes the SHARED ledger file (the one
//      `cli.ts ledger` reads) and an interruption adds to it; `tracker_status` and
//      `tracker_sync` run the ownership derivation against a LOCAL server standing in for
//      the GitHub API (`GITHUB_API_URL`) — the real request and parse path, never a stub.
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
for (const p of [trackerPath]) {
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
// C4 — the tracker is a binding. A ledger store, a GitHub request or a verb table inside it
// is a second implementation of something `scripts/gh/` owns.
{
  const trackerCode = stripComments(readFileSync(trackerPath, "utf8"));
  ok(!/\(\s*CLAIM\s*\|[^)]*\bOWNING\b/.test(trackerCode), "tracker.ts carries no verb table (coord.ts owns it)");
  ok(!/writeFile|readFile|mkdir/.test(trackerCode), "tracker.ts carries no ledger store (scripts/gh/lib/ledger.ts owns it)");
  ok(!/ghJson|ghGraphql|fetch\(/.test(trackerCode), "tracker.ts makes no GitHub request of its own (scripts/gh/lib/owned.ts owns the derivation)");
  ok(/from "\.\.\/\.\.\/scripts\/gh\/cli\.ts"/.test(trackerCode), "tracker.ts runs the shared CLI in process");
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

  // --- Layer B: the pure helpers ---------------------------------------------
  const { ledgerArgv, identityArgs } = mod;
  eq(ledgerArgv({}), ["ledger", "read"], "a ledger call with no action reads");
  eq(ledgerArgv({ action: "add", text: "watch the PR", item: "o/r#7" }), ["ledger", "add", "watch the PR", "--item", "o/r#7"], "`add` carries its text and its item");
  eq(ledgerArgv({ action: "done", id: 3 }), ["ledger", "done", "3"], "`done` carries the entry id");
  ok(typeof ledgerArgv({ action: "add" }) === "string", "`add` without text is refused with a message, never run");
  ok(typeof ledgerArgv({ action: "done" }) === "string", "`done` without an id is refused with a message, never run");
  ok(/unknown action 'replace'/.test(String(ledgerArgv({ action: "replace" }))), "there is NO `replace`: an interruption adds, nothing replaces the list");
  eq(identityArgs({ slug: "gate" }, { sessionID: "ses_1" }), ["--agent", "gate", "--session", "ses_1"], "the identity flags carry the slug and the harness session");
  eq(identityArgs({}, {}), [], "no slug and no session yield no identity flag (the CLI then reads COORD_AGENT)");

  // --- Layer B2: the tool HANDLERS actually run ----------------------------
  const session = "ses_tracker_gate";
  const ctx = { sessionID: session };
  const ledgerDir = join(sandbox, "ledger-store");
  const prev = {
    dir: process.env.GH_LEDGER_DIR,
    api: process.env.GITHUB_API_URL,
    token: process.env.GITHUB_TOKEN,
    // A live session exports its own harness identity; a suite that keeps it judges this
    // session's slug and ledger instead of the identity each case names (the harness skill's rule that a gate's self-test never inherits the harness identity).
    identity: Object.fromEntries(
      [
        "COORD_AGENT",
        "COORD_HARNESS",
        "COORD_SESSION",
        "CLAUDE_CODE_SESSION_ID",
        "DSH_SESSION_ID",
        // The pi harness marker and the session/model it exports to the shell tools. coord.ts
        // gives the pi identity top precedence, so a suite run inside a pi worker would otherwise
        // resolve that worker's ledger for the "no slug" case.
        "PI_CODING_AGENT",
        "AI_AGENT",
        "PI_SESSION_ID",
        "PI_SESSION_FILE",
        "PI_PROVIDER",
        "PI_MODEL",
        "PI_REASONING_LEVEL",
      ].map((k) => [k, process.env[k]]),
    ),
  };
  process.env.GH_LEDGER_DIR = ledgerDir;
  for (const k of Object.keys(prev.identity)) delete process.env[k];

  const mineF = "*Agent: `gate` · OpenCode session `ses_tracker_gate`*\n*Assisted-by: H (x)*";
  const peerF = "*Agent: `other-slug` · OpenCode session `ses_x`*\n*Assisted-by: H (x)*";
  const iso = new Date().toISOString();
  const cm = (id, body) => ({ databaseId: id, author: { login: "tester" }, body, createdAt: iso });
  const issue = (n, comments) => ({
    __typename: "Issue", number: n, title: `issue ${n}`, body: "", state: "OPEN", createdAt: iso, updatedAt: iso,
    author: { login: "tester" }, repository: { nameWithOwner: "o/r" },
    assignees: { nodes: [{ login: "tester" }] }, labels: { nodes: [] }, comments: { nodes: comments },
  });
  let open = [];
  const queries = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      let gql = {};
      try { gql = JSON.parse(raw || "{}"); } catch { /* a non-JSON body is answered as an empty query */ }
      const q = String(gql.query ?? "");
      if (/viewer \{/.test(q)) return res.end(JSON.stringify({ data: { viewer: { login: "tester" } } }));
      if (/search\(/.test(q)) {
        queries.push(String(gql.variables?.q ?? ""));
        const nodes = /is:merged/.test(String(gql.variables?.q ?? "")) ? [] : open;
        return res.end(JSON.stringify({ data: { search: { issueCount: nodes.length, pageInfo: { hasNextPage: false, endCursor: null }, nodes } } }));
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ message: `unexpected request ${req.method} ${req.url}` }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.GITHUB_API_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.GITHUB_TOKEN = "test-token";
  try {
    // tracker_ledger writes the SHARED ledger file, keyed by the slug.
    const r1 = await HANDLERS.tracker_ledger({ action: "add", slug: "gate", text: "watch the PR", item: "o/r#7" }, { ...ctx });
    ok(/^OPEN\s+1\s+o\/r#7\s+watch the PR/.test(r1?.content ?? ""), `tracker_ledger add returns the entry [${r1?.content}]`);
    const file = join(ledgerDir, "gate.json");
    ok(existsSync(file), "tracker_ledger wrote the shared ledger file, <ledger dir>/<slug>.json");
    ok(!existsSync(join(sandbox, ".opencode", "ledger")), "nothing is written to a ledger store of OpenCode's own");
    // The interruption case: a second add keeps the first.
    await HANDLERS.tracker_ledger({ action: "add", slug: "gate", text: "ask the keeper" }, { ...ctx });
    const onDisk = JSON.parse(readFileSync(file, "utf8"));
    eq(onDisk.entries.map((x) => x.text), ["watch the PR", "ask the keeper"], "a second add KEPT the open entry and ADDED the new one");
    // The CLI reads what the tool wrote: one ledger, two readers.
    const cli = spawnSync(process.execPath, [join(root, "scripts/gh/cli.ts"), "ledger", "read", "--agent", "gate"], { encoding: "utf8", env: { ...process.env } });
    ok(cli.status === 0 && /watch the PR/.test(cli.stdout) && /ask the keeper/.test(cli.stdout), "`cli.ts ledger read` prints the entries the tool wrote (one file, every harness)");
    const d = await HANDLERS.tracker_ledger({ action: "done", slug: "gate", id: 2 }, { ...ctx });
    ok(/^DONE\s+2/.test(d?.content ?? ""), "tracker_ledger done closes the entry by id");
    const rd = await HANDLERS.tracker_ledger({ slug: "gate" }, { ...ctx });
    ok(/watch the PR/.test(rd.content) && !/ask the keeper/.test(rd.content), "tracker_ledger read lists the open entries only");
    const bad = await HANDLERS.tracker_ledger({ action: "replace", slug: "gate" }, { ...ctx });
    ok(/unknown action/.test(bad.content) && JSON.parse(readFileSync(file, "utf8")).entries.length === 2, "a `replace` is refused and the file is untouched");
    // The earlier calls registered `gate` for the harness session, so a no-slug read on THAT
    // session correctly resolves `gate`: a session's slug is the session's. The no-identity
    // probe must use a session that has never registered a slug.
    const noId = await HANDLERS.tracker_ledger({ action: "read" }, { sessionID: "no-slug-session" });
    ok(/no session identity|needs --agent/.test(noId.content), `a call with no slug says what is missing, never guesses a ledger [${noId.content}]`);
    // THE SAME CALL, UNDER A PROCESS THAT CARRIES AN IDENTITY OF ITS OWN. The case above runs in an
    // environment with the identity variables cleared, so a binding that falls back to the process
    // would still refuse there for the wrong reason. This one keeps an ambient slug and an ambient
    // harness session set: a call that carries neither must STILL refuse, because the process's
    // identity is not the call's.
    {
      const prevAmbient = { slug: process.env.COORD_AGENT, ses: process.env.CLAUDE_CODE_SESSION_ID };
      process.env.COORD_AGENT = "some-other-session";
      process.env.CLAUDE_CODE_SESSION_ID = "ses_ambient_someone_else";
      try {
        const underAmbient = await HANDLERS.tracker_ledger({ action: "read" }, {});
        ok(/no session identity|needs --agent/.test(underAmbient.content),
          `a call with no identity refuses even when the process carries one [${underAmbient.content}]`);
        const statusUnderAmbient = await HANDLERS.tracker_status({}, {});
        ok(/no session identity|needs --agent/.test(statusUnderAmbient.content),
          `tracker_status refuses the same way under an ambient identity [${statusUnderAmbient.content}]`);
      } finally {
        if (prevAmbient.slug === undefined) delete process.env.COORD_AGENT; else process.env.COORD_AGENT = prevAmbient.slug;
        if (prevAmbient.ses === undefined) delete process.env.CLAUDE_CODE_SESSION_ID; else process.env.CLAUDE_CODE_SESSION_ID = prevAmbient.ses;
      }
    }

    // tracker_status: the owned set and the inbox, from the shared derivation.
    open = [issue(10, [cm(1, `CLAIM\n\nmine\n\n${mineF}`), cm(2, `STATUS\n\nFrom: \`other-slug\`\nTo: \`gate\`\n\nplease answer\n\n${peerF}`)])];
    const st = await HANDLERS.tracker_status({ slug: "gate" }, { ...ctx });
    ok(/OWNED\s+o\/r#10\s+claimed/.test(st.content), `tracker_status prints the owned set [${st.content}]`);
    ok(/TO-YOU\s+o\/r#10\s+STATUS from other-slug\s+\[2\]: please answer/.test(st.content), "tracker_status prints the comment addressed To: this session, with its verb, its sender and its id");
    ok(queries.some((q) => /is:open "gate" in:body,comments/.test(q)), "tracker_status ran the shared search keyed on the slug");
    // reconcile brings the owned item into the ledger.
    const rc = await HANDLERS.tracker_ledger({ action: "reconcile", slug: "gate" }, { ...ctx });
    ok(/ADDED\s+\d+\s+o\/r#10/.test(rc.content), "tracker_ledger reconcile adds an entry for an owned item the ledger lacked");
    ok(/NOT-OWNED\s+1\s+o\/r#7/.test(rc.content), "tracker_ledger reconcile reports an entry whose item is not owned, and leaves it open");

    // tracker_sync: the close-out check.
    open = [];
    const sy = await HANDLERS.tracker_sync({ slug: "gate" }, { ...ctx });
    ok(/OK\s+nothing landed by this session is left open/.test(sy.content), `tracker_sync runs the close-out check [${sy.content}]`);
    ok(queries.some((q) => /is:pr is:merged "gate"/.test(q)), "tracker_sync read the merged pull requests that name this session");
  } finally {
    for (const [k, v] of [["GH_LEDGER_DIR", prev.dir], ["GITHUB_API_URL", prev.api], ["GITHUB_TOKEN", prev.token]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    for (const [k, v] of Object.entries(prev.identity)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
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
