"use client";

import * as React from "react";

export function splitHighlightSegments(
  text: string,
  query: string,
): Array<{ text: string; match: boolean }> {
  const q = query.trim();
  if (!q) return [{ text, match: false }];

  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return [{ text, match: false }];

  const segments: Array<{ text: string; match: boolean }> = [];
  if (idx > 0) {
    segments.push({ text: text.slice(0, idx), match: false });
  }
  segments.push({
    text: text.slice(idx, idx + q.length),
    match: true,
  });
  if (idx + q.length < text.length) {
    segments.push({ text: text.slice(idx + q.length), match: false });
  }
  return segments;
}

export function HighlightMatch({
  text,
  query,
}: {
  text: string;
  query: string;
}): React.ReactElement {
  const segments = React.useMemo(
    () => splitHighlightSegments(text, query),
    [text, query],
  );
  return (
    <span className="inline">
      {segments.map((seg, i) =>
        seg.match ? (
          <mark
            key={i}
            className="inline bg-transparent font-semibold text-foreground"
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        ),
      )}
    </span>
  );
}
