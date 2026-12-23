// The one reader of a Markdown text's headings and fences.

/**
 * Which lines of a Markdown text stand in a code fence, its two marks included, and whether the last
 * fence is still open. A fence ends at a bare mark of its own kind and at least its length: a mark
 * followed by text is content there. A backtick mark whose text holds a backtick opens nothing.
 */
export function fences(lines: string[]): { fenced: boolean[]; open: boolean } {
  let fence = "";
  const fenced = lines.map((line) => {
    const m = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (m && m[2].trim() === "" && m[1].startsWith(fence)) fence = "";
      return true;
    }
    if (m && !(m[1][0] === "`" && m[2].includes("`"))) fence = m[1];
    return fence !== "";
  });
  return { fenced, open: fence !== "" };
}

/** Each line of a Markdown text, with its heading level (0 for none); a fenced line has none. A fence that never closes throws. */
export function* leveled(text: string): Generator<{ line: string; level: number; title: string; fenced: boolean }> {
  const lines = text.split("\n");
  const { fenced, open } = fences(lines);
  for (const [i, line] of lines.entries()) {
    const m = fenced[i] ? null : line.match(/^(#{1,6}) (.*)$/);
    yield { line, level: m ? m[1].length : 0, title: m ? m[2] : "", fenced: fenced[i] };
  }
  if (open) throw new Error("a code fence is opened and never closed, so everything after it reads as an example");
}
