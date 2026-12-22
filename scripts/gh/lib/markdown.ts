// The one reader of a Markdown text's headings and fences.

/** Each line of a Markdown text, with its heading level (0 for none); a fenced line has none. A fence that never closes throws. */
export function* leveled(text: string): Generator<{ line: string; level: number; title: string; fenced: boolean }> {
  let fence = "";
  for (const line of text.split("\n")) {
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1] ?? "";
    const inside = fence !== "";
    if (!inside && mark) fence = mark;
    else if (inside && mark.startsWith(fence)) fence = "";
    const fenced = inside || mark !== "";
    const m = fenced ? null : line.match(/^(#{1,6}) (.*)$/);
    yield { line, level: m ? m[1].length : 0, title: m ? m[2] : "", fenced };
  }
  if (fence) throw new Error("a code fence is opened and never closed, so everything after it reads as an example");
}
