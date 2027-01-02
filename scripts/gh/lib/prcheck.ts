/**
 * prcheck.ts — the facts of a pull request a script decides without reading for meaning.
 *
 * `node scripts/gh/cli.ts pr-check` runs it for the author before a push and for the gate
 * before the model. Every shape it vets is HOP.cue's (`#PlanConformance`, `#Dependency`,
 * `#Label`, the profile's description sections); every other fact is decided against an
 * artifact — DESIGN.md, the diff, the threads. It never matches words in prose (GUIDANCE.md,
 * *Who judges a page*): a fact a reader must judge stays the reader's.
 */
import { fences, prose } from "./markdown.ts";
import { CLOSING } from "./thread.ts";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasSection, issueState, KEEPER, parseMessage, parseTrailerBlock, REQUIRED_FIELDS, sectionText, spikeSupports, trailerProblems, unansweredBlocks, type Post } from "./hop.ts";

/** Whether a PLAN gives the agent a share (HOP.md section 5 step 1). No grammar writes a share, so it
 * is read as plans write it: the slug as a whole word in the `Shares` section, which runs to the next
 * heading or the `Labels:` line, or elsewhere named as the holder, `<slug>'s share` or `share of|to|for
 * <slug>`. A line that only asks the agent for a part gives none. */
export function hasShare(plan: string, slug: string): boolean {
  const name = slug.replace(/[^A-Za-z0-9-]/g, "");
  const listed = new RegExp(`(^|[^A-Za-z0-9-])${name}([^A-Za-z0-9-]|$)`);
  const holder = new RegExp(`(^|[^A-Za-z0-9-])${name}\`?['\u2019]s\\s+share\\b|\\bshare\\s+(of|to|for)\\s+\`?${name}([^A-Za-z0-9-]|$)`, "i");
  let inShares = false;
  return plan.split(/\r?\n/).some((line) => {
    if (/^\*{0,2}Shares\b/.test(line)) inShares = true;
    else if (/^(#|Labels:)/.test(line)) inShares = false;
    return inShares ? listed.test(line) : holder.test(line);
  });
}

/** One changed file of the diff. */
export interface DiffFile {
  filename: string;
  /** The path a moved file had before. */
  from?: string;
  additions: number;
  deletions: number;
  /** The file's unified-diff hunks (GitHub's `patch`, or `git diff -U0`); absent for a binary file. */
  patch?: string;
  /** For a gitlink move: the producer's changed files between the two commits are all documentation (resolved by the caller from the producer's diff). */
  producerDoc?: boolean;
}

/** The old and new commits of a submodule gitlink move, read from the diff's `Subproject commit` lines. */
export function gitlinkMove(f: DiffFile): { old: string; new: string } | null {
  const patch = f.patch ?? "";
  const minus = patch.match(/^-Subproject commit ([0-9a-f]{40})\s*$/m)?.[1];
  const plus = patch.match(/^\+Subproject commit ([0-9a-f]{40})\s*$/m)?.[1];
  if (minus && plus) return { old: minus, new: plus };
  const plain = [...patch.matchAll(/^Subproject commit ([0-9a-f]{40})\s*$/gm)].map((m) => m[1]);
  return plain.length >= 2 ? { old: plain[0], new: plain[plain.length - 1] } : null;
}

/**
 * The committed diff of a worktree against its base, as `git diff --numstat` gives it.
 *
 * `--diff-algorithm=myers` is PINNED, never left to the clone's `diff.algorithm`: the gate's facts
 * are GitHub's, which counts with Myers, so a clone configured for histogram would hand the author
 * one number and the gate another.
 */
export function localDiff(worktree: string, base: string): DiffFile[] {
  const range = `${base}...HEAD`;
  // `-z` names a rename by both its paths, as GitHub's file list does by `previous_filename` and
  // `filename`: the file is the destination, and its patch is the rename's own diff.
  const fields = execFileSync("git", ["-C", worktree, "diff", "--diff-algorithm=myers", "--numstat", "-z", range], { encoding: "utf8" }).split("\0");
  const files: DiffFile[] = [];
  for (let i = 0; i < fields.length && fields[i]; ) {
    const [a, d, path] = fields[i].split("\t");
    const paths = path === "" ? [fields[i + 1], fields[i + 2]] : [path];
    i += path === "" ? 3 : 1;
    const filename = paths[paths.length - 1];
    const patch = execFileSync("git", ["-C", worktree, "diff", "--diff-algorithm=myers", "-U0", range, "--", ...paths], { encoding: "utf8" });
    files.push({ filename, ...(paths.length > 1 ? { from: paths[0] } : {}), additions: Number(a) || 0, deletions: Number(d) || 0, patch });
  }
  return files;
}

/** Everything pr-check judges: read by the caller, decided here. */
export interface PrFacts {
  body: string;
  files: DiffFile[];
  /** The texts the map's citations are judged against: the umbrella's `DESIGN.md`, and the repository's own. */
  design: string;
  /** Which of the repository's own texts stand on its default branch, and which at the head. */
  ownTexts: { main: string[]; head: string[] };
  /** The archived repositories of the org that the code uses at the head. */
  archived: string[];
  /** The implemented issue's description and thread; null when the description names none. */
  issue: { key: string; body: string; posts: Post[] } | null;
  prPosts: Post[];
  /** The threads a PLAN's `Depends on:` lines name, by key. */
  dependencies: Record<string, Post[]>;
  /** The schema's values: HOP's and the profile's required sections, and the map's columns. */
  sections: string[];
  /** The profile's `descriptionLines`: under each heading, the prefixes its lines must carry. */
  lines: Record<string, string[]>;
  /** The pull request's subject: its title, or the subject an author names before the first push. */
  title: string;
  /** HOP.cue's `prFooter`: the HOP notice, the last line before the trailer block. */
  footer: string;
  /** HOP.cue's `breakingChange`: the line a `!` subject's description carries, under its heading. */
  breaking: { heading: string; prefix: string };
  /** The repository the pull request is opened on, `owner/repo`. */
  repo: string;
  /** The commit the description is judged at: the pull request's head, or the worktree's before the push. */
  head: string;
  /** Each bullet-leading `owner/repo#n` under `## Filed issues`, with its labels; null labels when it cannot be read. */
  filed: Array<{ key: string; labels: string[] | null }>;
  /** The accounts a keeper sign-off counts from (`AI_REVIEW_MAINTAINER`); null before the push, when no head is signable. */
  keepers: string[] | null;
  /** The head an update round is about to replace, the pull request's own on GitHub; null in every other run. */
  pushed: string | null;
}

/** Vets one JSON value against one HOP.cue definition; returns the first error line, or "". */
export type Vet = (definition: string, value: unknown) => string;

/** A vet with the pinned CUE binary over `schema` (HOP.cue). */
export function cueVet(cue: string, schema: string): Vet {
  return (definition, value) => {
    const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), "pr-check-"));
    try {
      const file = join(dir, "value.json");
      writeFileSync(file, JSON.stringify(value));
      const r = spawnSync(cue, ["vet", schema, file, "-d", definition], { encoding: "utf8" });
      if (r.error) throw r.error;
      return r.status === 0 ? "" : String(r.stderr || r.stdout).trim().split("\n")[0];
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

/**
 * The issue a description implements: the first `Closes <issue>` or `Implements <issue>` under
 * `## Issue` (HOP.md, the pull request template), or null when the section names none.
 */
export function implementedIssue(body: string): string | null {
  const lines = sectionLines(body, "## Issue") ?? [];
  for (const l of lines) {
    const m = l.match(/\b(?:Closes|Implements) ([\w.-]+\/[\w.-]+#\d+)/);
    if (m) return m[1];
  }
  return null;
}

/** The first section's body, by line bounds. Fenced examples neither open nor end a section. */
function sectionBounds(lines: string[], prose: boolean[], heading: string): { start: number; end: number } | null {
  const at = lines.findIndex((l, i) => prose[i] && l.trim() === heading);
  if (at === -1) return null;
  const level = heading.match(/^#+/)?.[0].length ?? 2;
  for (let i = at + 1; i < lines.length; i++) {
    if (!prose[i]) continue;
    const m = lines[i].match(/^(#+) /);
    if ((m && m[1].length <= level) || lines[i].trim() === "---") return { start: at + 1, end: i };
  }
  return { start: at + 1, end: lines.length };
}

/** The lines of the section under `heading` (`## X` or `### X`), up to the next of its level or higher. */
export function sectionLines(body: string, heading: string): string[] | null {
  const lines = String(body ?? "").replace(/\r\n?/g, "\n").split("\n");
  const bounds = sectionBounds(lines, fences(lines).fenced.map((f) => !f), heading);
  return bounds ? lines.slice(bounds.start, bounds.end) : null;
}

/** A closing keyword before an issue reference is a tracker action, not prose. The Issue section
 * declares the issues the change closes; the author must reverse incidental prose references. */
function closingKeywordProblems(body: string): string[] {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const issue = sectionBounds(lines, fences(lines).fenced.map((f) => !f), "## Issue");
  const out: string[] = [];
  for (const [i, line] of prose(lines).entries()) {
    if (issue && i >= issue.start && i < issue.end) continue;
    for (const m of line.matchAll(CLOSING)) out.push(`L1: closing keyword outside ## Issue at line ${i+1}: ${m[0]}`);
  }
  return out;
}

/** A table line's cells. */
function cells(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
}

/** `### Plan conformance` as the JSON `#PlanConformance` vets; null when the section is absent. */
export function planConformance(body: string): Record<string, unknown> | null {
  const lines = sectionLines(body, "### Plan conformance");
  if (!lines) return null;
  const out: Record<string, unknown> = {};
  const won = lines.find((l) => l.startsWith("**Winning candidate:**"));
  if (won) out.winner = won.replace("**Winning candidate:**", "").trim().split(/\s+/)[0];
  const table = lines.filter((l) => l.trim().startsWith("|"));
  if (table.length) {
    out.columns = cells(table[0]);
    out.rows = table.slice(2).map((l) => {
      const c = cells(l);
      return { change: c[0] ?? "", requirement: c.length > 2 ? c.slice(1, -1).join(" | ") : "", disposition: c[c.length - 1] ?? "" };
    });
  } else {
    const line = lines.find((l) => l.trim() !== "" && !l.startsWith("**Winning candidate:**"));
    if (line) out.oneLine = line.trim();
  }
  return out;
}

const D_ID = /\bD-[A-Z]+-\d+\b/g;
/** The D-ids a text cites. */
export const citedIds = (text: string): Set<string> => new Set(text.match(D_ID) ?? []);
/** The D-id whose row a line of DESIGN.md is — a table row `| D-… |` or a bold rule `**D-… …**` — or null. */
export const designRowId = (line: string): string | null => {
  const m = line.match(/^(?:\| (D-[A-Z]+-\d+) \||\*\*(D-[A-Z]+-\d+) )/);
  return m?.[1] ?? m?.[2] ?? null;
};
const norm = (s: string) => s.replace(/[`*_]/g, "").replace(/\s+/g, " ").trim();
const SHORTEST_FRAGMENT = 12;

/** Every D-id's rule text: a table row's line, or a bold rule with all below it, its tables and lists too, up to the next rule, heading or line that is bold as a whole. */
function designRules(design: string): Map<string, string> {
  const rules = new Map<string, string>();
  let open: string | null = null;
  for (const l of design.split("\n")) {
    const id = designRowId(l);
    if (id) {
      rules.set(id, l);
      open = l.startsWith("**") ? id : null;
    } else if (/^#|^\*\*[^*]+\*\*$/.test(l)) open = null;
    else if (open) rules.set(open, `${rules.get(open)}\n${l}`);
  }
  return rules;
}

const UMBRELLA_REPO = "opencharly/opencharly";

/** The texts a repository must have of its own (AGENTS.md): `AGENTS.md`, and a plugin's repository `DESIGN.md` too. */
export const ownTexts = (repo: string): string[] => ["AGENTS.md", ...(/\/plugin-[^/]+$/.test(repo) ? ["DESIGN.md"] : [])];

/**
 * The validator judges by the repository's own texts on its default branch beside the umbrella's, so a change of a
 * repository that lacks one is refused. The one exception is the change that only adds what is missing. No change takes one away; a branch that is
 * older than the text on the default branch takes nothing away.
 */
export function ownTextProblems(repo: string, files: DiffFile[], there: PrFacts["ownTexts"]): string[] {
  const missing = ownTexts(repo).filter((p) => !there.main.includes(p));
  const only = files.length > 0 && pathsOf(files).every((p) => missing.includes(p));
  return [
    ...(missing.length && !only ? [`C3: ${repo} has no ${missing.join(" and no ")} on its default branch — a pull request that only adds what is missing lands first`] : []),
    ...ownTexts(repo).filter((p) => pathsOf(files).includes(p) && !there.head.includes(p)).map((p) => `C3: this change takes ${p} away, and ${repo} must have it`),
  ];
}

/** Whether a change touches more than Markdown pages and comments. */
export const changesCode = (files: DiffFile[]): boolean => files.some((f) => !baseDoc(f));

/** The lines that a change adds to its code. */
export const addedCode = (files: DiffFile[]): string =>
  files.filter((f) => !baseDoc(f)).flatMap((f) => (f.patch ?? "").split("\n").filter((l) => l.startsWith("+")).map((l) => l.slice(1))).join("\n");

/** The repositories of `org` that a text names by their address, such as the modules that a `go.mod` requires. */
export const namedRepos = (org: string, text: string): string[] =>
  [...new Set([...text.matchAll(new RegExp(`github\\.com[/:]${org}/([A-Za-z0-9_.-]*[A-Za-z0-9_-])`, "g"))].map((m) => m[1].replace(/\.git$/, "")))].sort();

/** No code lands that uses a repository which the org has archived (AGENTS.md C6). Pages may still tell of it. */
export const archivedProblems = (repo: string, archived: string[]): string[] =>
  archived.map((r) => `C6: the code of ${repo} uses ${r}, which is archived — the change that takes it out lands first, or this one does it`);

/** The C3 citations: every D-id's row exists, and a quote placed right after its id is in that row. */
export function citationProblems(rows: Array<{ requirement: string }>, design: string): string[] {
  const out: string[] = [];
  const designRows = designRules(design);
  for (const r of rows) {
    for (const m of r.requirement.matchAll(D_ID)) {
      const row = designRows.get(m[0]);
      if (!row) {
        out.push(`C3: ${m[0]} has no row in DESIGN.md`);
        continue;
      }
      const q = r.requirement.slice((m.index ?? 0) + m[0].length).match(/^\s*[—–:-]\s*["“]([^"”]+)["”]/);
      if (!q) continue;
      for (const frag of q[1].split(/…|\.\.\./).map(norm).filter((f) => f.length >= SHORTEST_FRAGMENT)) {
        if (!norm(row).includes(frag)) out.push(`C3: ${m[0]}: the quoted "${frag}" is not in its row`);
      }
    }
  }
  return out;
}

/** The tiers no description ships at, and the one tier only an all-documentation diff may claim. */
const NEVER_SHIPPED = ["syntax check only", "theoretical suggestion"];
const DOCS_ONLY_TIER = "documentation reviewed";
/** The line-comment marker of a source file, by its extension; a type with none is never comment-only. */
const LINE_COMMENT: Record<string, string> = {
  go: "//", ts: "//", js: "//", mjs: "//", cjs: "//", cue: "//", rs: "//",
  sh: "#", bash: "#", py: "#", yml: "#", yaml: "#", toml: "#",
};

/** Whether every line the file's patch adds or removes is blank or a line comment. */
export function commentOnly(f: { filename: string; patch?: string }): boolean {
  const marker = LINE_COMMENT[f.filename.split(".").pop()?.toLowerCase() ?? ""];
  if (!marker || f.patch === undefined) return false;
  const changed = f.patch.split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l));
  return changed.length > 0 && changed.every((l) => {
    const t = l.slice(1).trim();
    return t === "" || t.startsWith(marker);
  });
}

/** Whether every file the producer changed between a gitlink move's commits is documentation by the same rule. */
export function producerFilesDoc(files: Array<{ filename: string; patch?: string }>): boolean {
  return files.length > 0 && files.every(baseDoc);
}

/** A Markdown page: `.md`, or an `.mdx` page (the docs site's pages are `.mdx`, docs/STYLE.md). */
const MD_PAGE = /\.mdx?$/i;

/** The base documentation rule: a Markdown page, or a change only to comments. */
const baseDoc = (f: { filename: string; patch?: string }) => MD_PAGE.test(f.filename) || commentOnly(f);

/** Documentation, as the tier table defines it: the base rule, or a gitlink move whose producer changed only documentation. */
const isDoc = (f: DiffFile) => baseDoc(f) || (gitlinkMove(f) !== null && f.producerDoc === true);

/** The producer's changed files between a gitlink move's two commits, from a submodule git store; null when it cannot be read. */
function gitDiffFiles(git: string[], from: string, to: string): Array<{ filename: string; patch?: string }> | null {
  const run = (args: string[]) => execFileSync("git", [...git, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  try {
    const names = run(["diff", "--name-only", from, to]).split("\n").filter(Boolean);
    if (names.length === 0) return null;
    return names.map((filename) => {
      if (MD_PAGE.test(filename)) return { filename };
      try {
        return { filename, patch: run(["diff", "-U0", from, to, "--", filename]) };
      } catch {
        return { filename };
      }
    });
  } catch {
    return null;
  }
}

/** Whether a gitlink move in the worktree changed only documentation: the producer's changed files between the two commits, read from the submodule's git store; null when that store cannot be read. */
export function localProducerDocs(worktree: string, path: string, move: { old: string; new: string }): boolean | null {
  const stores: string[][] = [["-C", join(worktree, path)]];
  try {
    const common = execFileSync("git", ["-C", worktree, "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (common) stores.push([`--git-dir=${join(common, "modules", path)}`]);
  } catch {
    /* no submodule store beside the worktree */
  }
  for (const git of stores) {
    const files = gitDiffFiles(git, move.old, move.new);
    if (files) return producerFilesDoc(files);
  }
  return null;
}

/** The submodule URL a `.gitmodules` file declares for a path. */
export function submoduleUrl(gitmodules: string, path: string): string | null {
  const sections: Array<{ path?: string; url?: string }> = [];
  let current: { path?: string; url?: string } | null = null;
  for (const raw of gitmodules.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^\[submodule\s+"[^"]+"\]$/.test(line)) {
      current = {};
      sections.push(current);
      continue;
    }
    const kv = line.match(/^(path|url)\s*=\s*(.+)$/);
    if (current && kv) current[kv[1] as "path" | "url"] = kv[2].trim();
  }
  return sections.find((s) => s.path === path)?.url ?? null;
}

/** The GitHub `owner/name` a repository URL names, or null for another host or form. */
export function githubProducer(url: string): string | null {
  const m = url.match(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** The reader a remote gitlink move's producer diff is resolved through. */
export interface ProducerReader {
  /** A file of a repository at a ref, as text. */
  file(repo: string, path: string, ref: string): Promise<string>;
  /** The files the producer's compare between two commits changed. */
  compare(producer: string, old: string, next: string): Promise<Array<{ filename: string; patch?: string }>>;
}

/** Whether a remote PR's gitlink move changed only documentation: the producer's compare files between the two commits; false when the producer or its diff cannot be read. */
export async function remoteProducerDocs(reader: ProducerReader, repo: string, ref: string, path: string, move: { old: string; new: string }): Promise<boolean> {
  try {
    const url = submoduleUrl(await reader.file(repo, ".gitmodules", ref), path);
    const producer = url ? githubProducer(url) : null;
    if (!producer) return false;
    const files = await reader.compare(producer, move.old, move.new);
    if (files.length >= 300) return false; // the compare API caps its file list; an unread move stays code
    return producerFilesDoc(files.map((f) => ({ filename: f.filename, patch: f.patch })));
  } catch {
    return false;
  }
}


/**
 * A pasted diff statistic carries the diff's own counts, in each form git prints: a `--stat` row
 * (`path | N +-`), a `--numstat` row (`adds<TAB>dels<TAB>path`), and a `--shortstat` total
 * (`N files changed, A insertions(+), D deletions(-)`), the total only when the command names no
 * pathspec, because a path-limited total counts a subset of the diff.
 */
export function statProblems(body: string, files: DiffFile[]): string[] {
  const out: string[] = [];
  for (const block of fences(String(body).split(/\r?\n/)).blocks) {
    if (/--numstat\b/.test(block)) {
      for (const m of block.matchAll(/^\s*(\d+)\t(\d+)\t(\S.*?)\s*$/gm)) {
        const f = files.find((x) => x.filename === m[3]);
        if (f && (f.additions !== Number(m[1]) || f.deletions !== Number(m[2]))) {
          out.push(`C8: the pasted numstat gives ${f.filename} +${m[1]} -${m[2]}; the diff has +${f.additions} -${f.deletions}`);
        }
      }
    }
    const short = block.match(/^\$?[^\n]*--shortstat\b[^\n]*$/m);
    if (short && !/\s--\s/.test(short[0])) {
      const t = block.match(/^\s*(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?\s*$/m);
      if (t) {
        const [n, a, d] = [Number(t[1]), Number(t[2] ?? 0), Number(t[3] ?? 0)];
        const fa = files.reduce((x, f) => x + f.additions, 0), fd = files.reduce((x, f) => x + f.deletions, 0);
        if (n !== files.length || a !== fa || d !== fd) {
          const fl = (k: number) => `${k} file${k === 1 ? "" : "s"}`;
          out.push(`C8: the pasted shortstat gives ${fl(n)}, +${a} -${d}; the diff has ${fl(files.length)}, +${fa} -${fd}`);
        }
      }
    }
    if (!/\bdiff --stat\b|\bshow --stat\b/.test(block)) continue;
    for (const m of block.matchAll(/^\s*(\S+)\s+\|\s+(\d+)\s+[+-]*\s*$/gm)) {
      // git abbreviates a long path as `.../tail`; any other path is matched exactly.
      const abbrev = m[1].startsWith(".../");
      const p = m[1].replace(/^\.\.\.\//, "");
      const f = files.find((x) => x.filename === p || (abbrev && x.filename.endsWith("/" + p)));
      if (f && f.additions + f.deletions !== Number(m[2])) out.push(`C8: the pasted stat gives ${f.filename} ${m[2]} lines; the diff has ${f.additions + f.deletions}`);
    }
  }
  return out;
}

/** The labels (HOP.cue's #Label) that the lines opening with `**<name>:**` lead with, pasted blocks aside. */
function labelsOf(body: string, name: string): string[] {
  const lines = String(body).replace(/\r\n?/g, "\n").split("\n");
  const { fenced } = fences(lines);
  const label = new RegExp(`^\\*\\*${name}:\\*\\*[ \\t]*(\\([a-z0-9]+\\))(?=[\\s.,;:]|$)`);
  return lines.flatMap((l, i) => (fenced[i] ? [] : (l.match(label)?.[1] ?? [])));
}

/** The label a SPIKE's `**Winner:**` line leads with, or null. */
export const spikeWinner = (body: string): string | null => labelsOf(body, "Winner")[0] ?? null;

/** The `Depends on:` lines of a PLAN, as item keys. */
export function dependencies(planBody: string): string[] {
  return [...String(planBody).matchAll(/^Depends on: ([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#\d+)/gm)].map((m) => m[1]);
}

/** The paragraph right before the trailer block, as one line; null when the description has none. */
export function footerLine(body: string): string | null {
  const paras = String(body ?? "").replace(/\r\n?/g, "\n").replace(/\s+$/, "").split(/\n\s*\n/);
  return paras.length >= 2 ? paras[paras.length - 2].trim() : null;
}

/** A line without its Markdown emphasis and its list bullet: `- **Breaking change:** x` reads `Breaking change: x`. */
const bareLine = (l: string) => l.replace(/[*_]/g, "").replace(/^\s*-\s*/, "").trim();

/** Whether a Conventional Commits subject declares a breaking change: a `!` right before its `:`. */
export function breakingSubject(title: string): boolean {
  return /^[a-z]+(?:\([^)]*\))?!:/.test(String(title).trim());
}

/** One finding as the gate posts it: the id of the rule it enforces, and what is wrong. */
export interface Finding {
  id: string;
  what: string;
}

/** A finding line (`<id>: <what>`) as its parts. */
export function asFinding(line: string): Finding {
  const at = line.indexOf(": ");
  if (at <= 0) throw new Error(`pr-check finding without a rule id: ${line}`);
  return { id: line.slice(0, at), what: line.slice(at + 2) };
}

/** The author a description names: its trailer block's `From:`, or null when it has none. */
export function descriptionAuthor(body: string): string | null {
  return parseTrailerBlock(body)?.From ?? null;
}

/** The paths a DESIGN change writes: the design text, its schema, its own checks and toolchain, and
 * the validator's reader of the design's rules (DESIGN.md D-LAW-13). */
const DESIGN_PATH = /^DESIGN\.(md|cue)$|^design\/|^scripts\/design-[^/]*\.sh$|^toolchain\.cue$|^scripts\/check-toolchain\.mjs$|^scripts\/gh\/lib\/rules(\.test)?\.ts$|^scripts\/gh\/validator\/(context\.tsv|prompt\.md)$/;

/** The gate-state censuses under design/: the controls' known debt. The change that fixes the
 * drift they record lowers them, so they do not make a pull request a design change (AGENTS.md C3). */
const DESIGN_STATE_PATH = /^design\/[^/]+-(baseline|admission|census)\.tsv$/;

/** Whether a path states the design or is its own checks and toolchain — a design change, not code (C3). */
const isDesignPath = (p: string): boolean => DESIGN_PATH.test(p) && !DESIGN_STATE_PATH.test(p);

/** The paths of a file that are code to the rule that keeps a design change and an implementation apart. */
const codePaths = (f: DiffFile): string[] => pathsOf([f]).filter((p) => !isDesignPath(p) && !DESIGN_STATE_PATH.test(p));

/** Whether a file is code to that rule. A comment-only change is documentation, not code (gate-matrix: a comment is documentation). */
const isCodeFile = (f: DiffFile): boolean => codePaths(f).length > 0 && !commentOnly(f);

/** Every path a diff touches: a moved file touches the path it leaves too. */
export const pathsOf = (files: DiffFile[]): string[] => files.flatMap((f) => (f.from ? [f.from, f.filename] : [f.filename]));

/** Whether a diff is a design change: it edits the design and holds no code. */
export const isDesignChange = (files: DiffFile[]): boolean =>
  pathsOf(files).some(isDesignPath) && !files.some(isCodeFile);

/**
 * A design change and an implementation are two changes, and the design lands first (AGENTS.md
 * C3). The design is the umbrella's: a plugin's own `DESIGN.md` lands with the code of its plugin.
 * A diff that edits the design beside code is refused, never judged: a gate that accepted it
 * would let code be written against a design that is not `main`'s. A gate-state census and a
 * comment-only change are neither: each moves with the change it follows.
 */
export function mixedDesignProblems(files: DiffFile[], repo = UMBRELLA_REPO): string[] {
  if (repo !== UMBRELLA_REPO) return [];
  const design = pathsOf(files).filter(isDesignPath);
  const code = files.filter(isCodeFile).flatMap(codePaths);
  if (design.length === 0 || code.length === 0) return [];
  return [
    `C3: this change edits the design (${design.join(", ")}) beside code (${code
      .slice(0, 3)
      .join(", ")}${code.length > 3 ? ", …" : ""}) — a pull request carries either a design change or code, never both; the design change lands first, in its own keeper-signed pull request`,
  ];
}

/**
 * The surfaces a change lands on only with the keeper's sign-off on its head (AGENTS.md, the one list):
 * any Markdown file in a repository's root (`guardedFiles` holds the one exception), any CUE file in the umbrella's, the design text, the umbrella's hooks and HOP
 * tooling, the label taxonomy and the review workflows of opencharly/.github, and every file of the
 * review engine's and HOP's plugins.
 */
export function guardedPath(repo: string, path: string): boolean {
  if (repo === "opencharly/plugin-review" || repo === "opencharly/plugin-hop") return true;
  if (/^[^/]+\.md$/.test(path)) return true;
  if (repo === UMBRELLA_REPO && /^[^/]+\.cue$/.test(path)) return true;
  if (repo === "opencharly/opencharly" && (isDesignPath(path) || /^(hooks|\.claude\/hooks|scripts\/gh)\//.test(path))) return true;
  if (repo === "opencharly/.github" && /^(labels\/taxonomy\.json|\.github\/workflows\/(pr-validator|org-wide-pr-validator-required)\.yml)$/.test(path)) return true;
  return false;
}

/**
 * The keeper's latest decision on `head` (HOP.md rule 14): an ANSWER that approves or refuses it, posted
 * by an account in the keeper set, or by any account where the set is not known.
 */
const keeperDecision = (posts: Post[], head: string, keepers: string[] | null): Post | undefined =>
  decisionsOf(posts, head).findLast((p) => keepers?.includes(p.login) ?? true);

/** The keeper's sign-off on `head`: their latest decision on it, when that approves. */
export const keeperApproval = (posts: Post[], head: string, keepers: string[] | null): Post | undefined => {
  const said = keeperDecision(posts, head, keepers);
  return said?.msg!.stance === "approves" ? said : undefined;
};

/** The accounts of the keeper set, as the org variable AI_REVIEW_MAINTAINER lists them. */
export const keeperSet = (variable: string): string[] => variable.split(/[\s,]+/).filter(Boolean);

/**
 * The ANSWERs From: keeper that approve or refuse `head`, whichever account posted them: no other verb
 * says a stance about a head.
 */
const decisionsOf = (posts: Post[], head: string): Post[] =>
  posts.filter((p) => p.msg?.stance !== undefined && p.msg.from === KEEPER && p.msg.head === head);

/**
 * Whether the author of the description asked the keeper about `head`: that is how an author says that
 * the head waits for the approval. Nobody else's question holds a change.
 */
const keeperAsked = (body: string, posts: Post[], head: string): boolean =>
  posts.some((p) => p.msg?.verb === "ASK" && p.msg.to.includes(KEEPER) && p.msg.head === head && p.msg.from === descriptionAuthor(body));

/** A reference to a repository of the org at a release; the group is the reference without its tag. */
const RELEASE_REF = /(@github\.com\/opencharly\/[\w./-]+):v\d+\.\d+\.\d+(?![\w.-])/g;

/** Whether the file's patch moves nothing but the release tags of the org's repositories. */
function movesReleaseTagsOnly(f: DiffFile): boolean {
  if (f.patch === undefined || f.from) return false;
  const lines = f.patch.slice(f.patch.search(/^@@ /m)).split("\n");
  const side = (sign: string) => lines.filter((l) => l.startsWith(sign)).map((l) => l.slice(1).replace(RELEASE_REF, "$1")).join("\n");
  return side("+") !== "" && side("-") === side("+");
}

/** Whether a file of the marketplace names or holds the generator, and this change does more to it than move a release. */
const editsGenerator = (f: DiffFile): boolean =>
  pathsOf([f]).some((p) => /^tools\/marketplace-cli\/|(^|\/)(charly\.yml|go\.work)$/.test(p)) &&
  !(/(^|\/)charly\.yml$/.test(f.filename) && movesReleaseTagsOnly(f));

/**
 * The guarded files of one change. The marketplace's `DISPATCHER.md` is generated, and the org's
 * required `config` check fails when the committed file is not the generator's output, so it is
 * not guarded. That proof is worth what the generator is worth, and the marketplace's own tree
 * names the generator: a change that edits it as well keeps the file guarded. A move to a release is no
 * such edit, because the producer landed what it released.
 */
export function guardedFiles(repo: string, files: DiffFile[]): string[] {
  const generated = repo === "opencharly/marketplace" && !files.some(editsGenerator);
  return pathsOf(files).filter((p) => guardedPath(repo, p) && !(generated && p === "DISPATCHER.md"));
}

/**
 * A guarded change carries the keeper's `ANSWER approves` naming its exact head, posted by an account
 * in the keeper set (HOP.md rule 14). So does a change whose author asked the keeper about the head:
 * no list of paths holds every gate, so the author says that this one waits. Decided on an
 * opened pull request only: before the push there is no head to sign, so `keepers` is null there and
 * nothing is decided.
 *
 * `problem` is a defect of the thread: an approval of this head from an account outside the keeper
 * set. `awaited` is no defect: the approval of this head does not exist yet, as after every push that
 * moves the head, or the keeper refused it. A refusal holds a change on any path. Each holds the landing.
 */
export function signOff(f: Pick<PrFacts, "repo" | "head" | "body" | "files" | "prPosts" | "keepers">): { problem?: string; awaited?: string } {
  if (f.keepers === null) return {};
  const said = keeperDecision(f.prPosts, f.head, f.keepers);
  if (said?.msg!.stance === "approves") return {};
  if (said) return { awaited: `C12: the keeper refused head ${f.head} (ANSWER ${said.id}): push a head that answers it and ask the keeper for that one, or wait for the keeper's ANSWER approves naming this one` };
  const guarded = guardedFiles(f.repo, f.files);
  if (!guarded.length && !keeperAsked(f.body, f.prPosts, f.head)) return {};
  const what = guarded.length ? `${guarded.slice(0, 3).join(", ")}${guarded.length > 3 ? ", …" : ""}` : "this change";
  const onHead = decisionsOf(f.prPosts, f.head).filter((p) => p.msg!.stance === "approves");
  if (onHead.length) return { problem: `C12: the ANSWER approves naming head ${f.head} for ${what} was posted by ${onHead.map((p) => p.login).join(", ")}, not by an account in AI_REVIEW_MAINTAINER` };
  return { awaited: `C12: ${guarded.length ? `a guarded change (${what})` : what} awaits the keeper's ANSWER approves naming head ${f.head}` };
}

/**
 * A push that would void the keeper's approval of the head it replaces, by accident. The approval
 * names one head, so the author says first that the head moves: with an `ASK To: keeper` naming the
 * new head, which that head owes anyway. A `BLOCK` of the approved head posted after the approval
 * needs no word: its fix is a new head. Null when nothing is lost, as when the keeper only answered a
 * question on a change that needs no approval.
 */
export function voidedApproval(f: Pick<PrFacts, "repo" | "head" | "body" | "files" | "prPosts" | "keepers" | "pushed">): string | null {
  if (!f.pushed || f.pushed === f.head) return null;
  if (!guardedFiles(f.repo, f.files).length && !keeperAsked(f.body, f.prPosts, f.pushed)) return null;
  const approval = keeperApproval(f.prPosts, f.pushed, f.keepers);
  if (!approval) return null;
  const since = f.prPosts.slice(f.prPosts.indexOf(approval) + 1);
  if (since.some((p) => p.msg?.verb === "BLOCK" && p.msg.head === f.pushed)) return null;
  if (keeperAsked(f.body, since, f.head)) return null;
  return `C12: the keeper approved head ${f.pushed} (ANSWER ${approval.id}), and this push replaces it with ${f.head}: the approval is void then. Keep the approved head, or first post an ASK To: keeper naming the new head and why it is needed`;
}

/** An exit code pasted beside a command's output, fenced or inline (`rc=0`, `exit 1`, `exit code 2`, `$?`). */
const EXIT_CODE = /\brc\s*[=:]\s*\d|\bexit(?:ed)?(?:\s+(?:code|status))?\s*[=:]?\s*\d|\$\?/i;

/** Each filed issue exists and carries exactly one value on each required label axis. */
export function filedProblems(filed: PrFacts["filed"]): string[] {
  const out: string[] = [];
  for (const i of filed) {
    if (i.labels === null) { out.push(`L1: ## Filed issues names ${i.key}, which cannot be read`); continue; }
    for (const axis of ["category:", "type:", "basis:"]) {
      const n = i.labels.filter((l) => l.startsWith(axis)).length;
      if (n !== 1) out.push(`L1: the filed issue ${i.key} carries ${n} ${axis} labels, not one`);
    }
  }
  return out;
}

/** The bullet-leading `owner/repo#n` items under `## Filed issues`. */
export function filedKeys(body: string): string[] {
  return (sectionLines(body, "## Filed issues") ?? []).map((l) => l.match(/^\s*[-*]\s+`?([\w.-]+\/[\w.-]+#\d+)/)?.[1]).filter((k): k is string => !!k);
}

/** Every decidable problem of one pull request. */
export function prProblems(f: PrFacts, vet: Vet): string[] {
  const out: string[] = [...mixedDesignProblems(f.files, f.repo), ...ownTextProblems(f.repo, f.files, f.ownTexts), ...archivedProblems(f.repo, f.archived)];
  out.push(...closingKeywordProblems(f.body));
  for (const h of f.sections) if (!hasSection(f.body, h)) out.push(`L1: no ${h} section`);
  for (const [h, prefixes] of Object.entries(f.lines)) {
    const lines = sectionLines(f.body, h);
    if (lines === null) continue;
    for (const p of prefixes) if (!lines.some((l) => l.startsWith(p))) out.push(`L1: ${h} has no '${p}' line`);
  }

  if (breakingSubject(f.title)) {
    const lines = sectionLines(f.body, f.breaking.heading) ?? [];
    if (!lines.some((l) => bareLine(l).startsWith(bareLine(f.breaking.prefix)))) {
      out.push(`L1: the subject declares a breaking change ('!'), and ${f.breaking.heading} has no '${f.breaking.prefix}' line`);
    }
  }

  const map = planConformance(f.body);
  if (!map) out.push("C3: no ### Plan conformance section");
  else {
    // The form that is there is vetted, so the first error names the row and its value.
    const why = vet(map.rows ? "#MapTable" : "#MapOneLine", map);
    if (why) out.push(`C3: ### Plan conformance does not match HOP.cue's #PlanConformance: ${why}`);
    if (Array.isArray(map.rows)) out.push(...citationProblems(map.rows as Array<{ requirement: string }>, f.design));
  }

  const desc = parseMessage(f.body, { as: "description" });
  if (desc?.verb !== "PR") out.push("L1: the description is not a PR message: it opens with `## PR`, a blank line and `From:`, and ends with its trailer block (HOP.md section 2)");
  const t = parseTrailerBlock(f.body);
  if (!t) out.push("L1: the description does not end with a trailer block");
  else {
    if (footerLine(f.body) !== f.footer) out.push(`L1: the line before the trailer block is not HOP's notice '${f.footer}'`);
    out.push(...trailerProblems(t).map((p) => `L1: ${p}`));
    // An automation that runs no model writes the L1 form: Harness, Session and Confidence, and no
    // Model (nor its derived Assisted-by). The validator's L3 remains the judge of who may do so.
    const automation = !t.AssistedBy && !!t.Harness && !!t.Session && !!t.Confidence;
    for (const k of REQUIRED_FIELDS) if (!(k in t) && !(k === "Model" && automation)) out.push(`L1: the trailer block has no ${k}:`);
    const tier = t.Confidence ?? "";
    if (NEVER_SHIPPED.includes(tier)) out.push(`L3: '${tier}' never ships`);
    const code = f.files.filter((x) => !isDoc(x));
    if (tier === DOCS_ONLY_TIER && code.length) out.push(`L3: '${DOCS_ONLY_TIER}' with a non-documentation file in the diff: ${code[0].filename}`);
  }

  out.push(...statProblems(f.body, f.files));
  out.push(...filedProblems(f.filed));
  const { problem } = signOff(f);
  if (problem) out.push(problem);
  const voided = voidedApproval(f);
  if (voided) out.push(voided);

  // Prose is judged by a reader, never by a script (GUIDANCE.md, *Who judges a page*): a change to
  // Markdown is read cold before it is pushed, and the description says what the reader found.
  const md = f.files.find((x) => MD_PAGE.test(x.filename));
  const verification = sectionLines(f.body, "## Verification");
  if (md && verification !== null && !verification.some((l) => l.startsWith("- Cold read:"))) {
    out.push(`L1: the diff changes Markdown (${md.filename}), and ## Verification has no '- Cold read:' line`);
  }

  for (const b of unansweredBlocks(f.prPosts, t?.From ?? "")) out.push(`C1: BLOCK ${b.id} has no ANSWER from ${t?.From}`);

  const named = implementedIssue(f.body);
  if (!named) out.push("L3: the description names no issue it implements");
  else if (!f.issue) out.push(`L3: ${named}, the issue the description names, does not exist or cannot be read`);
  else {
    const st = issueState(f.issue.body, f.issue.posts);
    if (!st.plan) out.push(`L3: ${f.issue.key} has no valid PLAN`);
    if ((!st.owner || st.owner !== t?.From) && !(st.plan && t?.From && hasShare(st.plan.msg!.body, t.From))) {
      out.push(`L3: ${f.issue.key} is not claimed by ${t?.From ?? "the author"}, and its latest PLAN names no share for them`);
    }
    const spikes = f.issue.posts.filter((p) => p.msg?.verb === "SPIKE" && (!st.plan || p.at <= st.plan.at));
    const won = spikes.filter((p) => p.msg!.stance === "supports" && spikeWinner(p.msg!.body) !== null);
    if (spikes.length && !won.length) out.push(`C2: no supporting SPIKE on ${f.issue.key} names its **Winner:** by its label`);
    // A PLAN whose shares have a candidate each names each of them. One that names none by its label
    // rests on the newest winning SPIKE.
    const planned = labelsOf(st.plan?.msg!.body ?? "", "Winning candidate");
    const winners = planned.length ? planned : won.slice(-1).map((p) => spikeWinner(p.msg!.body)!);
    const own = won.findLast((p) => spikeWinner(p.msg!.body) === map?.winner);
    // The Spike section of an issue's description has no form for its winner (HOP.md section 12).
    const described = spikeSupports(sectionText(f.issue.body, "## Spike"));
    if (winners.length && map?.winner !== undefined) {
      if (!winners.includes(String(map.winner))) out.push(`C2: the map's winning candidate ${map.winner} is not one the ${planned.length ? "latest PLAN" : "newest SPIKE"} on ${f.issue.key} names: ${winners.join(", ")}`);
      else if (!own && !described) out.push(`C2: no supporting SPIKE on ${f.issue.key} names ${map.winner} as its **Winner:**`);
    }
    // The winning SPIKE pastes what it ran with the exit code, unless the change is documentation,
    // which C2 exempts.
    if (own && !f.files.every(isDoc) && !EXIT_CODE.test(own.msg!.body)) {
      out.push(`C2: the winning SPIKE ${own.id} on ${f.issue.key} pastes no exit code beside its output`);
    }
    const author = t?.From ?? "";
    for (const dep of st.plan ? dependencies(st.plan.msg!.body) : []) {
      const asked = (posts: Post[]) => posts.some((p) => p.msg?.verb === "ASK" && p.msg.from === author);
      if (!asked(f.issue.posts) || !asked(f.dependencies[dep] ?? [])) out.push(`L3: the PLAN depends on ${dep}, and ${author} has no ASK about it on both threads`);
    }
  }
  return out;
}
