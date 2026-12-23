// The rules the PR validator is given: which file, which of its parts, at one revision. The table is
// `scripts/gh/validator/context.tsv` and the system prompt `scripts/gh/validator/prompt.md`, both read at
// that revision too, so a pull request never supplies a rule it is judged by.

import { leveled } from "./markdown.ts";
import { designRowId } from "./prcheck.ts";

/** The table of what is given, and the system prompt. */
export const RULES_TABLE = "scripts/gh/validator/context.tsv";
export const RULES_PROMPT = "scripts/gh/validator/prompt.md";

/** The most the fixed set may hold: every file but the target repository's own and a design change's. */
export const RULES_BUDGET = 270 * 1024;

export interface ContextRow { file: string; path: string; take: string[]; leaveOut: string[] }

const list = (cell: string): string[] => (cell === "-" ? [] : cell.split("; ").map((s) => s.trim()).filter(Boolean));

/** The rows of context.tsv: comments and the header line are none. */
export function contextRows(tsv: string): ContextRow[] {
  const lines = tsv.split("\n").filter((l) => l !== "" && !l.startsWith("#"));
  const [header, ...rows] = lines.map((l) => l.split("\t"));
  if (header?.join("|") !== "file|path|take|leave out") throw new Error("context.tsv: the header is not file, path, take, leave out");
  if (!rows.length) throw new Error("context.tsv: no row");
  const names = new Set(["prompt.md"]);
  return rows.map((c, i) => {
    if (c.length !== 4 || c.some((x) => x.trim() === "")) throw new Error(`context.tsv: row ${i + 1} has not four filled cells`);
    const row = { file: c[0], path: c[1], take: list(c[2]), leaveOut: list(c[3]) };
    if (!row.take.length) throw new Error(`context.tsv: row ${i + 1} takes nothing`);
    if (names.has(row.file)) throw new Error(`context.tsv: row ${i + 1} gives a second file the name ${row.file}`);
    names.add(row.file);
    return row;
  });
}

const trimmed = (lines: string[]): string => lines.join("\n").trim() + "\n";

/**
 * The sections of a text under the named headings, a heading named by its first words, without the
 * parts to leave out: a heading, or a list item by its bold first words. A name that matches nothing
 * throws, and so does a named section with nothing under it: a renamed heading or an emptied section
 * never drops a rule in silence.
 */
export function sectionsOf(text: string, take: string[], leaveOut: string[]): string {
  const unused = new Set([...take, ...leaveOut]);
  const empty = new Set<string>(); // the headings taken with no text under them so far
  let current = "";
  const match = (names: string[], title: string) => {
    const n = names.find((x) => title.startsWith(x));
    if (n !== undefined) unused.delete(n);
    return n !== undefined;
  };
  const out: string[] = [];
  let taken = 0; // the level of the heading being taken, 0 for none
  let left = 0; // the level of the heading being left out
  let item = false; // inside a list item left out
  for (const { line, level, title, fenced } of leveled(text)) {
    if (level) {
      item = false;
      if (taken && level <= taken) taken = 0;
      if (left && level <= left) left = 0;
      if (match(take, title) && !taken) {
        taken = level;
        current = title;
        empty.add(title);
      }
      if (taken && match(leaveOut, title)) left = left || level;
    }
    if (!taken || left) continue;
    if (!fenced) {
      const lead = line.match(/^(?:-|\d+\.) \*\*(.*)$/)?.[1];
      if (lead !== undefined) item = match(leaveOut, lead);
      else if (line !== "" && !/^\s/.test(line)) item = false;
    }
    if (item) continue;
    out.push(line);
    if (!level && !/^\s*(<!--.*-->|-{3,})?\s*$/.test(line)) empty.delete(current);
  }
  if (unused.size) throw new Error(`no heading or bullet begins with: ${[...unused].join("; ")}`);
  if (empty.size) throw new Error(`nothing stands under: ${[...empty].join("; ")}`);
  return trimmed(out);
}

/**
 * Every table of a text under its headings, and the whole of each section that holds a cited row. A row
 * may point at a table without ids, so every table is kept. Outside the tables stand the explanation
 * and the examples, and the sentences that bind until a requirement says them (D-LAW-11): those are
 * given only with a cited row. A requirement row inside a code fence throws: it would read as an example.
 */
export function tablesOf(text: string, cited: ReadonlySet<string>): string {
  const sections: Array<{ heading: string; lines: string[]; tables: string[]; cited: boolean }> = [{ heading: "", lines: [], tables: [], cited: false }];
  for (const { line, level, fenced } of leveled(text)) {
    if (level) {
      sections.push({ heading: line, lines: [], tables: [], cited: false });
      continue;
    }
    const s = sections[sections.length - 1];
    s.lines.push(line);
    const id = designRowId(line);
    if (id && fenced) throw new Error(`the requirement ${id} stands inside a code fence, so it reads as an example`);
    if (!fenced && line.startsWith("|")) {
      s.tables.push(line);
      if (id && cited.has(id)) s.cited = true;
    } else if (s.tables.length && s.tables[s.tables.length - 1] !== "") s.tables.push("");
  }
  const out: string[] = [];
  for (const s of sections) {
    if (s.cited) out.push(s.heading, ...s.lines);
    else if (s.tables.length) out.push(s.heading, "", ...s.tables, "");
  }
  if (!out.length) throw new Error("no table");
  return trimmed(out);
}

/** One row's file: the parts of `text` it takes. A design change is judged against the whole design. */
export function takeRow(row: ContextRow, text: string, cited: ReadonlySet<string>, wholeDesign: boolean): string {
  if (text.trim() === "") throw new Error(`${row.path} is empty`);
  try {
    if (row.take[0] === "whole" || (row.take[0] === "tables" && wholeDesign)) return text;
    return row.take[0] === "tables" ? tablesOf(text, cited) : sectionsOf(text, row.take, row.leaveOut);
  } catch (e) {
    throw new Error(`${row.path}: ${(e as Error).message}`);
  }
}

/**
 * What a change to a file the validator is given would break: an empty, moved or missing file, a heading
 * the table names that is gone or has nothing under it, a set over its budget. Each would stop the review
 * of every pull request of the org once it is on `main`, the repair's own included, so it is a finding on
 * the change.
 *
 * It judges what the change merges into: a file the change touches is read at its head, and every other
 * one on `main`. So an older branch is held to the table of today, and a change to the table to its own.
 * `changed` holds both paths of a file the change moves. A reader gives null for a file that is not there.
 */
export async function rulesProblems(changed: string[], head: (path: string) => Promise<string | null>, main: (path: string) => Promise<string | null>): Promise<string[]> {
  const read = (path: string) => (changed.includes(path) ? head(path) : main(path));
  const tsv = await read(RULES_TABLE);
  if (tsv === null) return changed.includes(RULES_TABLE) ? [`${RULES_TABLE} is deleted or moved, and the validator is given its rules by it`] : [];
  let rows: ContextRow[];
  try {
    rows = contextRows(tsv).filter((r) => !r.path.startsWith("<repository>/"));
  } catch (e) {
    return [(e as Error).message];
  }
  if (!changed.some((p) => p === RULES_TABLE || p === RULES_PROMPT || rows.some((r) => r.path === p))) return [];
  const out: string[] = [];
  let bytes = 0;
  const count = async (path: string, part: (text: string) => string) => {
    const text = await read(path);
    if (text === null) return void out.push(`${path} is missing, and the validator is given it`);
    try {
      bytes += Buffer.byteLength(part(text));
    } catch (e) {
      out.push(`the validator would be given its rules from this change: ${(e as Error).message}`);
    }
  };
  await count(RULES_PROMPT, (t) => {
    if (t.trim() === "") throw new Error(`${RULES_PROMPT} is empty`);
    return t;
  });
  for (const row of rows) await count(row.path, (t) => takeRow(row, t, new Set(), false));
  if (bytes > RULES_BUDGET) out.push(`the rules the validator is given take ${bytes} bytes, over the ${RULES_BUDGET} a call may spend on them: cut a text, or a part ${RULES_TABLE} takes`);
  return out;
}

/** The end of the prompt: what a script read about the keeper's sign-off, which no text of the pull request can claim. */
export const signOffNote = (head: string, approval: { id: string | number; login: string } | undefined): string =>
  `\n## The keeper's sign-off, as a script read it\n\nThe head you judge is \`${head}\`. ${approval ? `The keeper signed it off: comment ${approval.id}, by @${approval.login}.` : "The keeper has not signed it off."}\n`;
