export interface HighlightSegment {
  text: string;
  match: boolean;
}

/** Strips leading Command Palette mode prefixes (`>` actions or `/` quick jump). */
export function stripCommandPrefix(query: string): string {
  const trimmed = query.trimStart();
  if (trimmed.startsWith(">") || trimmed.startsWith("/")) {
    return trimmed.slice(1).trim();
  }
  return trimmed.trim();
}

/**
 * Splits `text` into contiguous non-matching and matching segments for inline
 * rendering inside a single inline span (preventing Flexbox word-gap splits).
 */
export function splitHighlightSegments(
  text: string,
  query: string,
): HighlightSegment[] {
  if (!text) return [];
  const q = stripCommandPrefix(query);
  if (!q) return [{ text, match: false }];

  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return [{ text, match: false }];

  const segments: HighlightSegment[] = [];
  if (idx > 0) {
    segments.push({ text: text.slice(0, idx), match: false });
  }
  segments.push({ text: text.slice(idx, idx + q.length), match: true });
  if (idx + q.length < text.length) {
    segments.push({ text: text.slice(idx + q.length), match: false });
  }
  return segments;
}
