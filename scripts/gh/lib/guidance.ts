// The facts a guidance text states that a script can decide — what a name resolves to and what a file
// measures, never what a sentence means. One implementation: `check-guidance-facts.mjs` runs it over a
// tree, and `pr-check` over the guidance files a pull request changes.

import { leveled } from "./markdown.ts";

export const SKILL_LINES = 150;
export const REFERENCE_LINES = 200;
export const COLD_READ_TASKS = [3, 8];

/** A page these facts judge: anything under `.agents/`, and the root's Markdown. */
export function isGuidance(rel: string): boolean {
  return rel.endsWith(".md") && (rel.startsWith(".agents/") || !rel.includes("/"));
}

/** Every backticked `references/<file>.md` a skill's page names, with its line. Null when `rel` is no skill page. */
export function referencesOf(rel: string, text: string): { skill: string; refs: Array<{ line: number; ref: string }> } | null {
  const m = /^(\.agents\/skills\/[^/]+)\//.exec(rel);
  if (!m) return null;
  const refs: Array<{ line: number; ref: string }> = [];
  text.split("\n").forEach((l, i) => {
    for (const r of l.matchAll(/`(references\/[A-Za-z0-9._-]+\.md)`/g)) refs.push({ line: i + 1, ref: r[1] });
  });
  return { skill: m[1], refs };
}

/** The line and task budgets of a skill's pages. */
export function budgetProblems(rel: string, text: string): string[] {
  const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  if (/(^|\/)SKILL\.md$/.test(rel) && lines > SKILL_LINES) return [`${rel}: ${lines} lines, over the SKILL.md budget of ${SKILL_LINES}`];
  if (/\/references\/[^/]+\.md$/.test(rel) && lines > REFERENCE_LINES) return [`${rel}: ${lines} lines, over the reference budget of ${REFERENCE_LINES}`];
  // A cold-read set is the root's `cold-read.md` or one beside a skill's SKILL.md; a reference page
  // that happens to be named cold-read.md (the guidance skill's standard) is a reference, not a set.
  if (rel === "cold-read.md" || /(^|\/)skills\/[^/]+\/cold-read\.md$/.test(rel)) {
    const tasks = text.split("\n").filter((l) => /^## /.test(l)).length;
    if (tasks < COLD_READ_TASKS[0] || tasks > COLD_READ_TASKS[1]) return [`${rel}: ${tasks} cold-read tasks, outside ${COLD_READ_TASKS[0]}–${COLD_READ_TASKS[1]}`];
  }
  return [];
}

/** The sections of a SKILL.md, in order (the guidance skill's standard). The validator is given the second. */
export const SKILL_SECTIONS = ["When to load", "Rules", "The procedure", "When it goes wrong", "References"];

/**
 * After its title a SKILL.md has the five sections, in order, and no other heading of level 1 or 2: one
 * more of either would end the section before it, and hide the rest of the rules from the validator. A
 * `## ` line inside a fence is an example.
 */
export function sectionProblems(rel: string, text: string): string[] {
  if (!/^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(rel)) return [];
  let found: string[];
  try {
    const heads = [...leveled(text)].filter((l) => l.level === 1 || l.level === 2);
    if (heads[0]?.level === 1) heads.shift();
    found = heads.map((l) => (l.level === 1 ? `# ${l.title.trim()}` : l.title.trim()));
  } catch (e) {
    return [`${rel}: ${(e as Error).message}`];
  }
  return found.join("|") === SKILL_SECTIONS.join("|") ? [] : [`${rel}: its sections are ${found.join(", ") || "none"}, not ${SKILL_SECTIONS.join(", ")}`];
}

/** The file whose command table the umbrella's texts are judged by. */
export const CLI_FILE = "scripts/gh/cli.ts";

/**
 * The command table a `cli.ts` source states, read as text: a pull request's own tools are never run to
 * judge it. The table is `COMMAND_FLAGS`, one command to a line. Throws when the source states none.
 */
export function commandFlagsOf(source: string): Record<string, readonly string[]> {
  const identity = /^const IDENTITY_FLAGS = (\[.*\]);$/m.exec(source)?.[1];
  const table = /^export const COMMAND_FLAGS\b.* = \{\n([\s\S]*?)^\};$/m.exec(source)?.[1];
  if (!identity || !table) throw new Error(`${CLI_FILE}: no command table can be read from it`);
  const rows = table.trimEnd().split("\n").map((line) => {
    const m = /^ {2}"([a-z][\w-]*)": (\[.*\]),$/.exec(line);
    if (!m) throw new Error(`${CLI_FILE}: this line of the command table cannot be read: ${JSON.stringify(line.trim())}`);
    return [m[1], JSON.parse(m[2].replace("...IDENTITY_FLAGS", identity.slice(1, -1))) as string[]] as const;
  });
  return Object.fromEntries(rows);
}

/** Every `cli.ts <command> … --<flag>` names a dispatched command and a flag it accepts. */
export function cliProblems(rel: string, text: string, commandFlags: Record<string, readonly string[]>): string[] {
  const found: string[] = [];
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(/cli\.ts ([a-z][\w-]*)([^`|]*)/g)) {
      const [, cmd, rest] = m;
      if (cmd === "help") continue;
      const accepted = Object.hasOwn(commandFlags, cmd) ? commandFlags[cmd] : null;
      if (!accepted) {
        found.push(`${rel}:${i + 1}: cli.ts ${cmd} is not a command`);
        continue;
      }
      for (const f of rest.matchAll(/(?:^|\s)--([a-z][\w-]*)/g)) {
        if (!accepted.includes(f[1])) found.push(`${rel}:${i + 1}: cli.ts ${cmd} takes no --${f[1]}`);
      }
    }
  });
  return found;
}

/** One finding: the id of the rule it enforces, and what it names. */
export interface GuidanceFinding { rule: "C1" | "C7"; what: string }

/**
 * Every finding on one guidance page, each named by the rule it enforces: a name the tree does not
 * resolve is text the tree contradicts (C1, *Present state only*), a command or flag the tool refuses
 * is a documented command that does not work (C7), and a budget is the guidance skill's review (C1,
 * *Present state only*). `exists` says whether a path is in the tree the page is read from. `sections`
 * asks for the five sections too: the umbrella's skills, whose `## Rules` the validator reads.
 */
export async function pageProblems(
  rel: string,
  text: string,
  exists: (rel: string) => boolean | Promise<boolean>,
  commandFlags: Record<string, readonly string[]>,
  sections: boolean,
): Promise<GuidanceFinding[]> {
  const out: GuidanceFinding[] = [
    ...[...budgetProblems(rel, text), ...(sections ? sectionProblems(rel, text) : [])].map((what) => ({ rule: "C1" as const, what })),
    ...cliProblems(rel, text, commandFlags).map((what) => ({ rule: "C7" as const, what })),
  ];
  const refs = referencesOf(rel, text);
  for (const r of refs?.refs ?? []) {
    if (!(await exists(`${refs!.skill}/${r.ref}`))) out.push({ rule: "C1", what: `${rel}:${r.line}: ${r.ref} names no file of its skill` });
  }
  return out;
}

/** The findings on the guidance pages a change touches, read at its head: what `pr-check` adds. */
export async function guidanceProblems(
  changed: string[],
  read: (rel: string) => Promise<string>,
  exists: (rel: string) => Promise<boolean>,
  commandFlags: Record<string, readonly string[]>,
  sections: boolean,
): Promise<string[]> {
  const out: string[] = [];
  for (const rel of changed.filter(isGuidance)) {
    if (!(await exists(rel))) continue; // deleted by the change: nothing left to judge
    for (const f of await pageProblems(rel, await read(rel), exists, commandFlags, sections)) out.push(`${f.rule}: ${f.what}`);
  }
  return out;
}
