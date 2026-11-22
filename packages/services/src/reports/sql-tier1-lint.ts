import { REPORTING_SCHEMA_VIEWS, type ReportingViewSchema } from "./sql-schema";
import { tokenizeSql, type SqlToken } from "./sql-tokenizer";
import { normalizeSqlNewlines, offsetToLineColumn } from "./sql-utf8";

export type SqlDiagnosticSeverity = "error" | "warning" | "info";

export type SqlDiagnosticCode =
  | "SYNTAX"
  | "UNKNOWN_VIEW"
  | "UNKNOWN_COLUMN"
  | "AMBIGUOUS_COLUMN"
  | "FORBIDDEN_STATEMENT"
  | "FORBIDDEN_FUNCTION"
  | "FORBIDDEN_SCHEMA"
  | "MULTI_STATEMENT"
  | "TOO_LONG"
  | "COST_TOO_HIGH"
  | "NOT_ENTITLED"
  | "NO_PERMISSION"
  | "TYPE_WARNING"
  | "LIMIT_APPLIED";

export interface SqlQuickFix {
  label: string;
  replacement: string;
  from: number;
  to: number;
}

export interface SqlDiagnostic {
  id: string;
  severity: SqlDiagnosticSeverity;
  code: SqlDiagnosticCode;
  message: string;
  hint?: string;
  from: number;
  to: number;
  line: number;
  column: number;
  quickFix?: SqlQuickFix;
}

export const MAX_SQL_LENGTH = 8_000;
export const MAX_DECORATIONS = 50;

const FORBIDDEN_STATEMENTS = new Set([
  "INSERT",
  "UPDATE",
  "DELETE",
  "DROP",
  "ALTER",
  "TRUNCATE",
  "CREATE",
  "REPLACE",
  "GRANT",
  "REVOKE",
  "COPY",
  "CALL",
  "DO",
  "EXECUTE",
  "PREPARE",
  "DEALLOCATE",
  "SET",
  "RESET",
  "SHOW",
  "BEGIN",
  "COMMIT",
  "ROLLBACK",
  "SAVEPOINT",
  "LOCK",
  "VACUUM",
  "ANALYZE",
  "CLUSTER",
  "COMMENT",
  "EXPLAIN",
  "LISTEN",
  "NOTIFY",
  "LOAD",
  "IMPORT",
  "MERGE",
]);

const FORBIDDEN_FUNCTIONS = new Set([
  "pg_sleep",
  "set_config",
  "current_setting",
  "txid_current",
  "pg_read_file",
  "pg_read_binary_file",
  "pg_ls_dir",
  "dblink",
  "lo_import",
  "lo_export",
]);

const FORBIDDEN_SCHEMAS = new Set([
  "public",
  "pg_catalog",
  "information_schema",
  "pg_toast",
  "pg_temp",
  "auth",
]);

const COMMON_SQL_WORDS = [
  "SELECT",
  "FROM",
  "WHERE",
  "GROUP",
  "ORDER",
  "BY",
  "HAVING",
  "LIMIT",
  "OFFSET",
  "WITH",
  "AS",
  "JOIN",
  "LEFT",
  "INNER",
  "RIGHT",
  "ON",
  "AND",
  "OR",
  "NOT",
  "IN",
  "BETWEEN",
  "LIKE",
  "ILIKE",
  "IS",
  "NULL",
  "ASC",
  "DESC",
  "NULLS",
  "FIRST",
  "LAST",
  "DISTINCT",
  "CASE",
  "WHEN",
  "THEN",
  "ELSE",
  "END",
];

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]!;
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j]!, dp[j - 1]!);
      }
      prev = tmp;
    }
  }
  return dp[n]!;
}

export function findClosestMatch(
  raw: string,
  candidates: string[],
  maxDist = 2,
): string | null {
  const lower = raw.toLowerCase();
  if (!lower) return null;
  let best: string | null = null;
  let bestScore = Infinity;

  for (const cand of candidates) {
    const cLower = cand.toLowerCase();
    if (cLower === lower) return cand;
    const dist = levenshtein(lower, cLower);
    if (dist <= maxDist) {
      // Favor prefix matches slightly on ties
      const prefixBonus = cLower.startsWith(lower) ? -0.5 : 0;
      const score = dist + prefixBonus;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }
  }
  return best;
}

export interface ExtractedSourceInfo {
  cteNames: Set<string>;
  referencedViews: ReportingViewSchema[];
  aliasToView: Map<string, ReportingViewSchema>;
  unknownViews: Array<{ name: string; token: SqlToken }>;
}

export function extractQuerySources(
  tokens: SqlToken[],
  viewsCatalog: ReportingViewSchema[],
): ExtractedSourceInfo {
  const nonWs = tokens.filter(
    (t) => t.kind !== "whitespace" && t.kind !== "comment",
  );
  const cteNames = new Set<string>();
  const referencedViews: ReportingViewSchema[] = [];
  const aliasToView = new Map<string, ReportingViewSchema>();
  const unknownViews: Array<{ name: string; token: SqlToken }> = [];

  const viewByAnyName = new Map<string, ReportingViewSchema>();
  for (const v of viewsCatalog) {
    viewByAnyName.set(v.viewName.toLowerCase(), v);
    viewByAnyName.set(v.shortName.toLowerCase(), v);
  }

  for (let i = 0; i < nonWs.length; i++) {
    const t = nonWs[i]!;
    const upper = t.text.toUpperCase();

    // CTE: WITH foo AS ( ... ) or , foo AS ( ... )
    if (upper === "WITH" || t.text === ",") {
      const next = nonWs[i + 1];
      const maybeAs = nonWs[i + 2];
      const maybeParen = nonWs[i + 3];
      if (
        next &&
        next.kind === "identifier" &&
        maybeAs?.text.toUpperCase() === "AS" &&
        maybeParen?.text === "("
      ) {
        cteNames.add(next.text.toLowerCase());
      }
    }

    // FROM or JOIN target (ignoring EXTRACT(... FROM ...))
    if (upper === "FROM" || upper === "JOIN") {
      // Check if inside EXTRACT( ... )
      const prev1 = nonWs[i - 1]?.text.toUpperCase();
      const prev2 = nonWs[i - 2]?.text.toUpperCase();
      if (
        prev2 === "EXTRACT" ||
        prev1 === "MONTH" ||
        prev1 === "YEAR" ||
        prev1 === "DAY"
      ) {
        continue;
      }

      const targetTok = nonWs[i + 1];
      if (!targetTok || targetTok.text === "(") continue;

      let fullName = targetTok.text;
      let endToken = targetTok;
      let afterIdx = i + 2;

      if (nonWs[i + 2]?.text === "." && nonWs[i + 3]) {
        fullName = `${targetTok.text}.${nonWs[i + 3]!.text}`;
        endToken = nonWs[i + 3]!;
        afterIdx = i + 4;
      }

      const lowerFull = fullName.toLowerCase();
      if (cteNames.has(lowerFull)) continue;

      const matchedView = viewByAnyName.get(lowerFull);
      if (matchedView) {
        if (!referencedViews.some((rv) => rv.key === matchedView.key)) {
          referencedViews.push(matchedView);
        }
        // Check optional alias: FROM reporting.rpt_invoices inv OR FROM reporting.rpt_invoices AS inv
        let aliasTok = nonWs[afterIdx];
        if (aliasTok?.text.toUpperCase() === "AS") {
          aliasTok = nonWs[afterIdx + 1];
        }
        if (
          aliasTok &&
          aliasTok.kind === "identifier" &&
          aliasTok.text !== "," &&
          aliasTok.text !== ")"
        ) {
          aliasToView.set(aliasTok.text.toLowerCase(), matchedView);
        }
        aliasToView.set(matchedView.shortName.toLowerCase(), matchedView);
      } else if (
        !lowerFull.startsWith("pg_") &&
        !FORBIDDEN_SCHEMAS.has(lowerFull.split(".")[0] ?? "")
      ) {
        unknownViews.push({
          name: fullName,
          token: {
            ...endToken,
            from: targetTok.from,
            to: endToken.to,
            text: fullName,
          },
        });
      }
    }
  }

  return { cteNames, referencedViews, aliasToView, unknownViews };
}

export function runTier1Lint(
  rawSql: string,
  viewsCatalog: ReportingViewSchema[] = REPORTING_SCHEMA_VIEWS,
): SqlDiagnostic[] {
  const sql = normalizeSqlNewlines(rawSql);
  const diagnostics: SqlDiagnostic[] = [];
  const pushDiag = (
    d: Omit<SqlDiagnostic, "id" | "line" | "column"> & { id?: string },
  ) => {
    if (diagnostics.length >= MAX_DECORATIONS) return;
    const from = Math.max(0, Math.min(d.from, sql.length));
    const to = Math.max(
      from + 1,
      Math.min(d.to, Math.max(sql.length, from + 1)),
    );
    const lc = offsetToLineColumn(sql, from);
    diagnostics.push({
      ...d,
      id: d.id ?? `${d.code}-${from}-${to}-${diagnostics.length}`,
      from,
      to: Math.min(to, sql.length),
      line: lc.line,
      column: lc.column,
    });
  };

  if (sql.length > MAX_SQL_LENGTH) {
    pushDiag({
      severity: "error",
      code: "TOO_LONG",
      message: `Query is too long (${sql.length.toLocaleString()} / ${MAX_SQL_LENGTH.toLocaleString()} characters).`,
      hint: "Trim unnecessary filters or split into smaller queries.",
      from: MAX_SQL_LENGTH - 1,
      to: sql.length,
    });
  }

  const tokens = tokenizeSql(sql);
  const nonWs = tokens.filter((t) => t.kind !== "whitespace");
  const codeTokens = nonWs.filter((t) => t.kind !== "comment");

  if (codeTokens.length === 0) {
    return diagnostics;
  }

  // 1. Comments / unterminated strings & comments
  for (const tok of nonWs) {
    if (tok.kind === "comment") {
      if (tok.unterminated) {
        pushDiag({
          severity: "error",
          code: "SYNTAX",
          message: `Line ${tok.line}: Unterminated block comment`,
          hint: "Close the comment with */ or remove it.",
          from: tok.from,
          to: tok.to,
        });
      } else {
        pushDiag({
          severity: "error",
          code: "FORBIDDEN_STATEMENT",
          message: `Line ${tok.line}: SQL comments are not permitted in Report Studio`,
          from: tok.from,
          to: tok.to,
          quickFix: {
            label: "Remove comment",
            replacement: "",
            from: tok.from,
            to: tok.to,
          },
        });
      }
    } else if (tok.unterminated) {
      pushDiag({
        severity: "error",
        code: "SYNTAX",
        message:
          tok.kind === "string"
            ? `Line ${tok.line}: Unterminated text string`
            : `Line ${tok.line}: Unterminated quoted identifier`,
        hint:
          tok.kind === "string"
            ? "Add a closing single quote '."
            : 'Add a closing double quote ".',
        from: tok.from,
        to: tok.to,
      });
    }
  }

  // 2. Unbalanced parentheses
  const parenStack: SqlToken[] = [];
  for (const tok of codeTokens) {
    if (tok.text === "(") {
      parenStack.push(tok);
    } else if (tok.text === ")") {
      if (parenStack.length === 0) {
        pushDiag({
          severity: "error",
          code: "SYNTAX",
          message: `Line ${tok.line}: Unexpected closing parenthesis ")"`,
          from: tok.from,
          to: tok.to,
        });
      } else {
        parenStack.pop();
      }
    }
  }
  for (const unclosed of parenStack) {
    pushDiag({
      severity: "error",
      code: "SYNTAX",
      message: `Line ${unclosed.line}: Unclosed parenthesis "("`,
      from: unclosed.from,
      to: unclosed.to,
    });
  }

  // 3. Multi-statement semicolons
  const semicolons = codeTokens.filter((t) => t.text === ";");
  const lastTok = codeTokens[codeTokens.length - 1];
  for (const semi of semicolons) {
    if (semi !== lastTok) {
      pushDiag({
        severity: "error",
        code: "MULTI_STATEMENT",
        message: `Line ${semi.line}: Only a single SELECT statement is allowed`,
        from: semi.from,
        to: semi.to,
      });
    }
  }

  // 4. First token check (must start with SELECT or WITH; check typo e.g. SELCT -> SELECT)
  const first = codeTokens[0]!;
  const firstUpper = first.text.toUpperCase();
  if (FORBIDDEN_STATEMENTS.has(firstUpper)) {
    pushDiag({
      severity: "error",
      code: "FORBIDDEN_STATEMENT",
      message: `Line ${first.line}: Only read-only SELECT queries are allowed in Report Studio`,
      from: first.from,
      to: first.to,
    });
  } else if (firstUpper !== "SELECT" && firstUpper !== "WITH") {
    const closeStart = findClosestMatch(firstUpper, ["SELECT", "WITH"], 2);
    if (closeStart) {
      pushDiag({
        severity: "error",
        code: "SYNTAX",
        message: `Line ${first.line}: Try ${closeStart}?`,
        from: first.from,
        to: first.to,
        quickFix: {
          label: closeStart,
          replacement: closeStart,
          from: first.from,
          to: first.to,
        },
      });
    } else {
      pushDiag({
        severity: "error",
        code: "FORBIDDEN_STATEMENT",
        message: `Line ${first.line}: Query must begin with SELECT or WITH`,
        from: first.from,
        to: first.to,
      });
    }
  }

  // 5. Forbidden keywords, functions, and schemas anywhere in query
  for (let i = 0; i < codeTokens.length; i++) {
    const tok = codeTokens[i]!;
    const upper = tok.text.toUpperCase();
    const lower = tok.text.toLowerCase();

    if (i > 0 && FORBIDDEN_STATEMENTS.has(upper)) {
      pushDiag({
        severity: "error",
        code: "FORBIDDEN_STATEMENT",
        message: `Line ${tok.line}: "${upper}" statements are not allowed in Report Studio`,
        from: tok.from,
        to: tok.to,
      });
    }
    if (FORBIDDEN_FUNCTIONS.has(lower)) {
      pushDiag({
        severity: "error",
        code: "FORBIDDEN_FUNCTION",
        message: `Line ${tok.line}: Function "${tok.text}" is blocked for security`,
        from: tok.from,
        to: tok.to,
      });
    }
    if (
      FORBIDDEN_SCHEMAS.has(lower) ||
      lower.startsWith("pg_catalog") ||
      lower.startsWith("information_schema") ||
      (lower.startsWith("pg_") && tok.kind !== "string")
    ) {
      pushDiag({
        severity: "error",
        code: "FORBIDDEN_SCHEMA",
        message: `Line ${tok.line}: System schema or table "${tok.text}" is not accessible`,
        hint: "Use reporting.rpt_* views only.",
        from: tok.from,
        to: tok.to,
      });
    }
    if (upper === "INTO" && codeTokens[i - 1]?.text.toUpperCase() !== "MERGE") {
      pushDiag({
        severity: "error",
        code: "FORBIDDEN_STATEMENT",
        message: `Line ${tok.line}: SELECT INTO is not permitted`,
        from: tok.from,
        to: tok.to,
      });
    }
    if (upper === "FOR" && codeTokens[i + 1]?.text.toUpperCase() === "UPDATE") {
      pushDiag({
        severity: "error",
        code: "FORBIDDEN_STATEMENT",
        message: `Line ${tok.line}: Locking clauses (FOR UPDATE) are not permitted`,
        from: tok.from,
        to: codeTokens[i + 1]!.to,
      });
    }
  }

  // 6. Sources / Views & Unknown views
  const sources = extractQuerySources(tokens, viewsCatalog);
  const allViewNames = viewsCatalog.flatMap((v) => [v.viewName, v.shortName]);
  for (const unk of sources.unknownViews) {
    const suggestion = findClosestMatch(unk.name, allViewNames, 2);
    pushDiag({
      severity: "error",
      code: "UNKNOWN_VIEW",
      message: suggestion
        ? `Line ${unk.token.line}: Unknown view "${unk.name}" — Try ${suggestion}?`
        : `Line ${unk.token.line}: View "${unk.name}" is not in the reporting catalog`,
      from: unk.token.from,
      to: unk.token.to,
      quickFix: suggestion
        ? {
            label: suggestion,
            replacement: suggestion,
            from: unk.token.from,
            to: unk.token.to,
          }
        : undefined,
    });
  }

  // 7. Context-aware typo suggestions: e.g. ORDER BY x DES -> Try DESC?
  for (let i = 0; i < codeTokens.length; i++) {
    const tok = codeTokens[i]!;
    const upper = tok.text.toUpperCase();
    const prev = codeTokens[i - 1]?.text.toUpperCase();
    const prev2 = codeTokens[i - 2]?.text.toUpperCase();

    // After ORDER BY <col> <tok>: DES / ASSC / DECS -> DESC / ASC
    if (
      tok.kind === "identifier" &&
      i >= 3 &&
      (prev2 === "BY" ||
        codeTokens
          .slice(Math.max(0, i - 5), i)
          .some((p) => p.text.toUpperCase() === "ORDER"))
    ) {
      if (
        upper === "DES" ||
        upper === "DECS" ||
        upper === "DSCE" ||
        upper === "DESCENDING"
      ) {
        pushDiag({
          severity: "error",
          code: "SYNTAX",
          message: `Line ${tok.line}: Try DESC?`,
          from: tok.from,
          to: tok.to,
          quickFix: {
            label: "DESC",
            replacement: "DESC",
            from: tok.from,
            to: tok.to,
          },
        });
        continue;
      }
      if (upper === "ASCE" || upper === "ASSC" || upper === "ASCENDING") {
        pushDiag({
          severity: "error",
          code: "SYNTAX",
          message: `Line ${tok.line}: Try ASC?`,
          from: tok.from,
          to: tok.to,
          quickFix: {
            label: "ASC",
            replacement: "ASC",
            from: tok.from,
            to: tok.to,
          },
        });
        continue;
      }
    }

    // Misspelled clause keywords at top-level statement position
    if (
      tok.kind === "identifier" &&
      prev !== "." &&
      prev !== "AS" &&
      !sources.cteNames.has(tok.text.toLowerCase())
    ) {
      const clauseClose = findClosestMatch(
        upper,
        ["FROM", "WHERE", "GROUP", "ORDER", "HAVING", "LIMIT"],
        1,
      );
      if (
        clauseClose &&
        upper !== clauseClose &&
        !sources.referencedViews.some((v) =>
          v.columns.some((c) => c.key.toUpperCase() === upper),
        )
      ) {
        pushDiag({
          severity: "error",
          code: "SYNTAX",
          message: `Line ${tok.line}: Try ${clauseClose}?`,
          from: tok.from,
          to: tok.to,
          quickFix: {
            label: clauseClose,
            replacement: clauseClose,
            from: tok.from,
            to: tok.to,
          },
        });
      }
    }
  }

  // 8. Check unknown columns against active referenced views (when views resolved)
  if (sources.referencedViews.length > 0) {
    const validCols = new Set<string>();
    const declaredAliases = new Set<string>(sources.cteNames);
    for (const v of sources.referencedViews) {
      for (const c of v.columns) validCols.add(c.key.toLowerCase());
    }
    for (const alias of sources.aliasToView.keys()) {
      declaredAliases.add(alias);
    }
    // Also treat `AS col_alias` aliases as known
    for (let i = 0; i < codeTokens.length - 1; i++) {
      if (codeTokens[i]!.text.toUpperCase() === "AS") {
        declaredAliases.add(codeTokens[i + 1]!.text.toLowerCase());
      }
    }

    const colCandidates = Array.from(validCols);
    for (let i = 0; i < codeTokens.length; i++) {
      const tok = codeTokens[i]!;
      if (tok.kind !== "identifier") continue;
      const lower = tok.text.toLowerCase();
      const prev = codeTokens[i - 1]?.text.toUpperCase();
      const next = codeTokens[i + 1]?.text;
      if (
        prev === "AS" ||
        prev === "FROM" ||
        prev === "JOIN" ||
        next === "(" ||
        next === "." ||
        declaredAliases.has(lower) ||
        COMMON_SQL_WORDS.includes(tok.text.toUpperCase()) ||
        validCols.has(lower)
      ) {
        continue;
      }

      // If prefixed by alias., scope suggestions to that alias's view
      let scopeCols = colCandidates;
      if (codeTokens[i - 1]?.text === "." && codeTokens[i - 2]) {
        const prefixView = sources.aliasToView.get(
          codeTokens[i - 2]!.text.toLowerCase(),
        );
        if (prefixView) {
          scopeCols = prefixView.columns.map((c) => c.key.toLowerCase());
          if (scopeCols.includes(lower)) continue;
        }
      }

      const closeCol = findClosestMatch(lower, scopeCols, 2);
      if (closeCol) {
        pushDiag({
          severity: "error",
          code: "UNKNOWN_COLUMN",
          message: `Line ${tok.line}: Column "${tok.text}" not found — Try ${closeCol}?`,
          from: tok.from,
          to: tok.to,
          quickFix: {
            label: closeCol,
            replacement: closeCol,
            from: tok.from,
            to: tok.to,
          },
        });
      }
    }
  }

  // 9. Style warnings & informational notices
  for (let i = 0; i < codeTokens.length - 1; i++) {
    if (
      codeTokens[i]!.text.toUpperCase() === "SELECT" &&
      codeTokens[i + 1]!.text === "*"
    ) {
      const star = codeTokens[i + 1]!;
      pushDiag({
        severity: "warning",
        code: "TYPE_WARNING",
        message: "SELECT * returns every column — pick the ones you need",
        from: star.from,
        to: star.to,
      });
    }
  }

  const hasLimit = codeTokens.some((t) => t.text.toUpperCase() === "LIMIT");
  const hasOrderBy = codeTokens.some(
    (t, idx) =>
      t.text.toUpperCase() === "ORDER" &&
      codeTokens[idx + 1]?.text.toUpperCase() === "BY",
  );
  if (hasLimit && !hasOrderBy) {
    const limitTok = codeTokens.find((t) => t.text.toUpperCase() === "LIMIT")!;
    pushDiag({
      severity: "warning",
      code: "TYPE_WARNING",
      message: "LIMIT without ORDER BY may return rows in arbitrary order",
      from: limitTok.from,
      to: limitTok.to,
    });
  } else if (!hasLimit && diagnostics.every((d) => d.severity !== "error")) {
    pushDiag({
      severity: "info",
      code: "LIMIT_APPLIED",
      message: "An outer row limit will be applied automatically at runtime",
      from: codeTokens[0]!.from,
      to: codeTokens[0]!.to,
    });
  }

  return diagnostics;
}
