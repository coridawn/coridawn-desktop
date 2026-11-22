import { SQL_FUNCTIONS_CATALOG, SQL_KEYWORDS_CATALOG } from "./sql-schema";

export type SqlTokenKind =
  | "keyword"
  | "view"
  | "function"
  | "identifier"
  | "string"
  | "number"
  | "comment"
  | "operator"
  | "punctuation"
  | "whitespace";

export interface SqlToken {
  kind: SqlTokenKind;
  text: string;
  from: number;
  to: number;
  line: number;
  column: number;
  unterminated?: boolean;
}

const SINGLE_WORD_KEYWORDS = new Set<string>();
for (const entry of SQL_KEYWORDS_CATALOG) {
  for (const part of entry.keyword.split(/\s+/)) {
    SINGLE_WORD_KEYWORDS.add(part.toUpperCase());
  }
}
for (const extra of [
  "BY",
  "IS",
  "NULL",
  "NULLS",
  "FIRST",
  "LAST",
  "PARTITION",
  "GROUP",
  "ORDER",
  "LEFT",
  "INNER",
  "RIGHT",
  "FULL",
  "CROSS",
  "OUTER",
  "UNION",
  "ALL",
  "EXISTS",
  "CAST",
  "EXTRACT",
  "INTERVAL",
  "TRUE",
  "FALSE",
  "CURRENT_DATE",
  "CURRENT_TIMESTAMP",
  "DROP",
  "DELETE",
  "INSERT",
  "UPDATE",
  "ALTER",
  "TRUNCATE",
  "CREATE",
  "COPY",
  "SET",
  "DO",
  "INTO",
  "FOR",
]) {
  SINGLE_WORD_KEYWORDS.add(extra);
}

const KNOWN_FUNCTIONS = new Set(SQL_FUNCTIONS_CATALOG.map((f) => f.name));
const KNOWN_VIEWS = new Set([
  "reporting",
  "rpt_vouchers",
  "rpt_ledger_entries",
  "rpt_invoices",
  "rpt_bills",
  "rpt_parties",
  "rpt_items_stock",
  "rpt_cost_centres",
  "rpt_budgets",
]);

function isIdentStart(ch: string): boolean {
  return /[a-zA-Z_]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[a-zA-Z0-9_$]/.test(ch);
}

export function tokenizeSql(input: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (count: number) => {
    for (let k = 0; k < count && i < input.length; k++) {
      if (input[i] === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < input.length) {
    const start = i;
    const startLine = line;
    const startCol = col;
    const ch = input[i]!;

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j]!)) j++;
      const text = input.slice(i, j);
      advance(text.length);
      tokens.push({
        kind: "whitespace",
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Line comment --
    if (ch === "-" && input[i + 1] === "-") {
      let j = i + 2;
      while (j < input.length && input[j] !== "\n") j++;
      const text = input.slice(i, j);
      advance(text.length);
      tokens.push({
        kind: "comment",
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Block comment /* ... */
    if (ch === "/" && input[i + 1] === "*") {
      const endIdx = input.indexOf("*/", i + 2);
      const unterminated = endIdx === -1;
      const j = unterminated ? input.length : endIdx + 2;
      const text = input.slice(i, j);
      advance(text.length);
      tokens.push({
        kind: "comment",
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
        unterminated,
      });
      continue;
    }

    // Single-quoted string literal '...'
    if (ch === "'") {
      let j = i + 1;
      let closed = false;
      while (j < input.length) {
        if (input[j] === "'" && input[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (input[j] === "'") {
          j++;
          closed = true;
          break;
        }
        j++;
      }
      const text = input.slice(i, j);
      advance(text.length);
      tokens.push({
        kind: "string",
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
        unterminated: !closed,
      });
      continue;
    }

    // Double-quoted identifier "..."
    if (ch === '"') {
      let j = i + 1;
      let closed = false;
      while (j < input.length) {
        if (input[j] === '"' && input[j + 1] === '"') {
          j += 2;
          continue;
        }
        if (input[j] === '"') {
          j++;
          closed = true;
          break;
        }
        j++;
      }
      const text = input.slice(i, j);
      advance(text.length);
      tokens.push({
        kind: "identifier",
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
        unterminated: !closed,
      });
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /[0-9._]/.test(input[j]!)) j++;
      const text = input.slice(i, j);
      advance(text.length);
      tokens.push({
        kind: "number",
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Identifiers, keywords, functions, views
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < input.length && isIdentPart(input[j]!)) j++;
      const text = input.slice(i, j);
      const upper = text.toUpperCase();
      const lower = text.toLowerCase();

      // Check if followed by '(' (function invocation)
      let lookahead = j;
      while (lookahead < input.length && /\s/.test(input[lookahead]!)) {
        lookahead++;
      }
      const isCall = input[lookahead] === "(";

      let kind: SqlTokenKind = "identifier";
      if (KNOWN_VIEWS.has(lower)) {
        kind = "view";
      } else if (
        (isCall && KNOWN_FUNCTIONS.has(upper)) ||
        KNOWN_FUNCTIONS.has(upper)
      ) {
        kind = "function";
      } else if (SINGLE_WORD_KEYWORDS.has(upper)) {
        kind = "keyword";
      }

      advance(text.length);
      tokens.push({
        kind,
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Multi-char operators
    const two = input.slice(i, i + 2);
    if (
      two === "<>" ||
      two === "!=" ||
      two === "<=" ||
      two === ">=" ||
      two === "||" ||
      two === "::" ||
      two === "->"
    ) {
      const text = two === "->" && input[i + 2] === ">" ? "->>" : two;
      advance(text.length);
      tokens.push({
        kind: "operator",
        text,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    if ("=<>+-*/%".includes(ch)) {
      advance(1);
      tokens.push({
        kind: "operator",
        text: ch,
        from: start,
        to: i,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Punctuation or other single symbol
    advance(1);
    tokens.push({
      kind: "punctuation",
      text: ch,
      from: start,
      to: i,
      line: startLine,
      column: startCol,
    });
  }

  return tokens;
}

export function toCodeHighlightSegments(
  code: string,
): Array<{ text: string; kind: SqlTokenKind; from: number; to: number }> {
  return tokenizeSql(code).map((tok) => ({
    text: tok.text,
    kind: tok.kind,
    from: tok.from,
    to: tok.to,
  }));
}
