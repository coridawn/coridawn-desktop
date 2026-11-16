/**
 * Normalizes incremental streamed Markdown before rendering with `react-markdown` + `remark-gfm`.
 * Repairs glued headings (`###Key` -> `\n\n### Key`), inline horizontal rules (`--- ###`),
 * and single-line pipe tables while never altering currency amounts or invoice `#123` codes.
 */
export function normalizeStreamingMarkdown(raw: string): string {
  if (!raw || typeof raw !== "string") return "";
  let out = raw.replace(/\r\n/g, "\n");

  out = out.replace(/([^\n])[ \t]*---[ \t]+(?=#{2,6}\b)/g, "$1\n\n---\n\n");
  out = out.replace(/([^\n#\s])[ \t]*(#{2,6}(?=[^\s#\n]))/g, "$1\n\n$2");
  out = out.replace(/([^\n#\s])[ \t]+(#{2,6}\s+)/g, "$1\n\n$2");
  out = out.replace(/(^|\n)(#{2,6})([^\s#\n])/g, "$1$2 $3");

  if (/\|[ \t]*:?-{2,}/.test(out)) {
    out = out.replace(
      /([^\n|])[ \t]+(\|[^|\n]+\|(?:[^|\n]*\|)*[ \t]*\|[ \t]*:?-{2,})/g,
      "$1\n\n$2",
    );
    out = out.replace(/\|[ \t]*(\|[ \t]*:?-{2,})/g, "|\n$1");
    out = out.replace(/(:?-{2,}[ \t]*\|)[ \t]*(\|)/g, "$1\n$2");
    out = out
      .split("\n")
      .map((line) => {
        if (/^\s*\|.*\|\s*\|\s*[^-\s|]/.test(line)) {
          return line.replace(/\|[ \t]+\|[ \t]+(?=[^-\n|])/g, "|\n| ");
        }
        return line;
      })
      .join("\n");
  }

  return out;
}
