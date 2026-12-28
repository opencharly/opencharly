// The one reader of a Markdown text's headings, fences and code spans.

/**
 * Which lines of a Markdown text stand in a code fence, its two marks included; the text of each
 * fence, without its marks; and whether the last fence is still open. A fence may open behind a list
 * marker, and ends at a bare mark of its own kind and at least its length: a mark followed by text is
 * content there. A backtick mark whose text holds a backtick opens nothing.
 */
export function fences(lines: string[]): { fenced: boolean[]; blocks: string[]; open: boolean } {
  const blocks: string[][] = [];
  let fence = "";
  const fenced = lines.map((line) => {
    const m = (fence ? line : line.replace(/^\s*(?:(?:[-*+]|\d+[.)])\s+)+/, "")).match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (m && m[2].trim() === "" && m[1].startsWith(fence)) fence = "";
      else blocks[blocks.length - 1].push(line);
      return true;
    }
    if (!m || (m[1][0] === "`" && m[2].includes("`"))) return false;
    fence = m[1];
    blocks.push([]);
    return true;
  });
  return { fenced, blocks: blocks.map((b) => b.join("\n")), open: fence !== "" };
}

/** The lines of a Markdown text with its code taken out: a mark stands for a fenced line and for a code span. */
export function prose(lines: string[]): string[] {
  const { fenced } = fences(lines);
  return lines.map((line, i) => (fenced[i] ? "\uFFFC" : line.replace(/(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/g, "\uFFFC")));
}

/**
 * Each line of a Markdown text, with its heading level (0 for none); a fenced line has none. A fence that
 * never closes throws.
 */
export function* leveled(text: string): Generator<{ line: string; level: number; title: string; fenced: boolean }> {
  const lines = text.split("\n");
  const { fenced, open } = fences(lines);
  for (const [i, line] of lines.entries()) {
    const m = fenced[i] ? null : line.match(/^(#{1,6}) (.*)$/);
    yield { line, level: m ? m[1].length : 0, title: m ? m[2] : "", fenced: fenced[i] };
  }
  if (open) throw new Error("a code fence is opened and never closed, so everything after it reads as an example");
}
