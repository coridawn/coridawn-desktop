/**
 * Normalizes CRLF / lone CR to LF before validation and offset mapping so
 * client UTF-16 positions agree with PostgreSQL UTF-8 byte offsets.
 */
export function normalizeSqlNewlines(raw: string): string {
  return raw.replace(/\r\n?/g, "\n");
}

/**
 * Converts a UTF-8 byte position (as reported by PostgreSQL `cursorposition`
 * or libpg-query AST `location`) to a JavaScript UTF-16 string index.
 */
export function utf8ByteOffsetToUtf16Index(
  text: string,
  byteOffset: number,
  oneBased = true,
): number {
  const targetBytes = Math.max(0, oneBased ? byteOffset - 1 : byteOffset);
  let bytesSoFar = 0;
  let i = 0;
  while (i < text.length && bytesSoFar < targetBytes) {
    const code = text.codePointAt(i) ?? 0;
    const utf8Len =
      code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
    if (bytesSoFar + utf8Len > targetBytes) break;
    bytesSoFar += utf8Len;
    i += code > 0xffff ? 2 : 1;
  }
  return i;
}

/**
 * Converts a Unicode codepoint position (as reported by PostgreSQL wire protocol
 * `Position` field `P`) to a JavaScript UTF-16 string index, handling surrogate pairs.
 */
export function codepointOffsetToUtf16Index(
  text: string,
  codepointOffset: number,
  oneBased = true,
): number {
  const target = Math.max(0, oneBased ? codepointOffset - 1 : codepointOffset);
  let count = 0;
  let i = 0;
  while (i < text.length && count < target) {
    const code = text.codePointAt(i) ?? 0;
    i += code > 0xffff ? 2 : 1;
    count += 1;
  }
  return i;
}

export function offsetToLineColumn(
  text: string,
  offset: number,
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, text.length));
  const prefix = text.slice(0, clamped);
  const lines = prefix.split("\n");
  const line = lines.length;
  const column = (lines[lines.length - 1]?.length ?? 0) + 1;
  return { line, column };
}

export function lineColumnToOffset(
  text: string,
  line: number,
  column: number,
): number {
  const targetLine = Math.max(1, line);
  const targetCol = Math.max(1, column);
  const lines = text.split("\n");
  let offset = 0;
  for (let i = 0; i < Math.min(targetLine - 1, lines.length); i++) {
    offset += (lines[i]?.length ?? 0) + 1;
  }
  const lineLen = lines[targetLine - 1]?.length ?? 0;
  return offset + Math.min(targetCol - 1, lineLen);
}
