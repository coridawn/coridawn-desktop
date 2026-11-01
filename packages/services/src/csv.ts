export interface ParsedTable {
  headers: string[];
  rows: string[][];
  delimiter: string;
  rowNumbers?: number[];
}

/** Normalises a header so punctuation and spaces do not affect matching. */
export function normaliseHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Minimal line-based CSV reader: quoted cells, escaped quotes and picked delimiter. */
export function parseDelimitedText(text: string): ParsedTable {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean
    .split(/\r?\n/)
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => line.trim() !== "");
  if (lines.length === 0) throw new Error("The file is empty.");

  const delimiters = [",", ";", "\t"];
  const header = lines[0]?.line;
  if (header === undefined) throw new Error("The file is empty.");
  const delimiter =
    delimiters
      .map((value) => ({
        value,
        count: countOutsideQuotes(header, value),
      }))
      .sort((a, b) => b.count - a.count)[0]?.value ?? ",";

  const table = lines.map(({ line }) => splitLine(line, delimiter));
  const headers = table[0]?.map((value) => value.trim()) ?? [];
  return {
    headers,
    rows: table.slice(1),
    delimiter,
    rowNumbers: lines.slice(1).map(({ number }) => number),
  };
}

function countOutsideQuotes(line: string, delimiter: string): number {
  let quoted = false;
  let count = 0;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') quoted = !quoted;
    else if (character === delimiter && !quoted) count += 1;
  }
  return count;
}

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      cells.push(cell);
      cell = "";
    } else {
      cell += character;
    }
  }
  cells.push(cell);
  return cells;
}
