import {
  REPORTING_SCHEMA_VIEWS,
  SQL_FUNCTIONS_CATALOG,
  SQL_KEYWORDS_CATALOG,
  SQL_SNIPPETS_CATALOG,
  type ReportingViewSchema,
} from "./sql-schema";
import { tokenizeSql } from "./sql-tokenizer";
import { extractQuerySources } from "./sql-tier1-lint";

export type CompletionItemKind =
  "view" | "column" | "function" | "keyword" | "value" | "snippet";

export interface SqlCompletionItem {
  id: string;
  label: string;
  insertText: string;
  kind: CompletionItemKind;
  description: string;
  detail?: string;
  score: number;
}

export type SqlPositionClass =
  | "start"
  | "select"
  | "from"
  | "alias_dot"
  | "where"
  | "comparison_value"
  | "group_order"
  | "limit"
  | "function_arg"
  | "comment_or_string";

export interface SqlCompletionResult {
  positionClass: SqlPositionClass;
  typedPrefix: string;
  replaceFrom: number;
  replaceTo: number;
  items: SqlCompletionItem[];
  ghostText: string;
}

function fuzzyScore(query: string, candidate: string): number {
  const q = query.toLowerCase();
  const c = candidate.toLowerCase();
  if (!q) return 50;
  if (c === q) return 1000;
  if (c.startsWith(q)) return 800 - (c.length - q.length);
  const idx = c.indexOf(q);
  if (idx >= 0) return 500 - idx * 5;
  // Subsequence check
  let qi = 0;
  for (let ci = 0; ci < c.length && qi < q.length; ci++) {
    if (c[ci] === q[qi]) qi++;
  }
  return qi === q.length ? 200 - (c.length - q.length) : 0;
}

export function getSqlCompletions(params: {
  sql: string;
  caret: number;
  viewsCatalog?: ReportingViewSchema[];
  usageCounts?: Record<string, number>;
}): SqlCompletionResult {
  const {
    sql,
    caret,
    viewsCatalog = REPORTING_SCHEMA_VIEWS,
    usageCounts = {},
  } = params;
  const safeCaret = Math.max(0, Math.min(caret, sql.length));
  const tokens = tokenizeSql(sql);

  // If caret lies strictly inside a string literal or comment -> no completion
  const insideHidden = tokens.find(
    (t) =>
      (t.kind === "string" || t.kind === "comment") &&
      safeCaret > t.from &&
      safeCaret <= (t.unterminated ? t.to : t.to - 1),
  );
  if (insideHidden) {
    return {
      positionClass: "comment_or_string",
      typedPrefix: "",
      replaceFrom: safeCaret,
      replaceTo: safeCaret,
      items: [],
      ghostText: "",
    };
  }

  // Extract identifier prefix right before caret
  let replaceFrom = safeCaret;
  while (replaceFrom > 0 && /[a-zA-Z0-9_.]/.test(sql[replaceFrom - 1] ?? "")) {
    replaceFrom--;
  }
  const rawToken = sql.slice(replaceFrom, safeCaret);
  const dotIdx = rawToken.lastIndexOf(".");
  const qualifier = dotIdx >= 0 ? rawToken.slice(0, dotIdx) : null;
  const typedPrefix = dotIdx >= 0 ? rawToken.slice(dotIdx + 1) : rawToken;
  if (dotIdx >= 0) {
    replaceFrom = replaceFrom + dotIdx + 1;
  }

  const sources = extractQuerySources(tokens, viewsCatalog);
  const beforeTokens = tokens.filter(
    (t) =>
      t.to <= replaceFrom && t.kind !== "whitespace" && t.kind !== "comment",
  );
  const lastTok = beforeTokens[beforeTokens.length - 1];
  const lastUpper = lastTok?.text.toUpperCase() ?? "";

  // Determine clause context
  let positionClass: SqlPositionClass = "start";
  if (qualifier !== null && qualifier.toLowerCase() !== "reporting") {
    positionClass = "alias_dot";
  } else if (beforeTokens.length === 0) {
    positionClass = "start";
  } else if (
    lastUpper === "FROM" ||
    lastUpper === "JOIN" ||
    qualifier?.toLowerCase() === "reporting"
  ) {
    positionClass = "from";
  } else if (lastUpper === "LIMIT" || lastUpper === "OFFSET") {
    positionClass = "limit";
  } else if (
    ["=", "!=", "<>", "<", ">", "<=", ">=", "LIKE", "ILIKE", "IN"].includes(
      lastUpper,
    )
  ) {
    positionClass = "comparison_value";
  } else {
    // Scan backwards for most recent clause keyword
    let openParens = 0;
    for (let i = beforeTokens.length - 1; i >= 0; i--) {
      const t = beforeTokens[i]!;
      const u = t.text.toUpperCase();
      if (t.text === ")") openParens++;
      else if (t.text === "(") {
        if (openParens === 0) {
          const fnPrev = beforeTokens[i - 1];
          if (fnPrev && fnPrev.kind === "function") {
            positionClass = "function_arg";
            break;
          }
        } else {
          openParens--;
        }
      }
      if (openParens === 0) {
        if (u === "BY" && beforeTokens[i - 1]?.text.toUpperCase() === "ORDER") {
          positionClass = "group_order";
          break;
        }
        if (u === "BY" && beforeTokens[i - 1]?.text.toUpperCase() === "GROUP") {
          positionClass = "group_order";
          break;
        }
        if (["WHERE", "AND", "OR", "ON", "HAVING"].includes(u)) {
          positionClass = "where";
          break;
        }
        if (u === "SELECT") {
          positionClass = "select";
          break;
        }
        if (u === "FROM" || u === "JOIN") {
          positionClass = "from";
          break;
        }
      }
    }
  }

  const activeViews =
    sources.referencedViews.length > 0 ? sources.referencedViews : viewsCatalog;

  const candidates: Omit<SqlCompletionItem, "score">[] = [];
  const seen = new Set<string>();
  const addCandidate = (item: Omit<SqlCompletionItem, "score">) => {
    const key = `${item.kind}:${item.label}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(item);
  };

  if (positionClass === "start") {
    for (const kw of SQL_KEYWORDS_CATALOG.filter(
      (k) => k.keyword === "SELECT" || k.keyword === "WITH",
    )) {
      addCandidate({
        id: `kw-${kw.keyword}`,
        label: kw.keyword,
        insertText: `${kw.keyword} `,
        kind: "keyword",
        description: kw.description,
      });
    }
    for (const snip of SQL_SNIPPETS_CATALOG) {
      addCandidate({
        id: `snip-${snip.id}`,
        label: snip.label,
        insertText: snip.sql,
        kind: "snippet",
        description: snip.description,
        detail: "Snippet",
      });
    }
  } else if (positionClass === "alias_dot" && qualifier) {
    const targetView = sources.aliasToView.get(qualifier.toLowerCase());
    const colSources = targetView ? [targetView] : activeViews;
    for (const v of colSources) {
      for (const c of v.columns) {
        addCandidate({
          id: `col-${v.key}-${c.key}`,
          label: c.key,
          insertText: c.key,
          kind: "column",
          description: c.description,
          detail: c.type,
        });
      }
    }
  } else if (positionClass === "from") {
    for (const cte of sources.cteNames) {
      addCandidate({
        id: `cte-${cte}`,
        label: cte,
        insertText: cte,
        kind: "view",
        description: "Declared CTE subquery",
        detail: "CTE",
      });
    }
    for (const v of viewsCatalog) {
      const insertName =
        qualifier?.toLowerCase() === "reporting" ? v.shortName : v.viewName;
      addCandidate({
        id: `view-${v.key}`,
        label: insertName,
        insertText: insertName,
        kind: "view",
        description: `${v.label} — ${v.description}`,
        detail: "view",
      });
    }
  } else if (positionClass === "limit") {
    for (const num of ["10", "20", "50", "100", "200", "500"]) {
      addCandidate({
        id: `limit-${num}`,
        label: num,
        insertText: num,
        kind: "value",
        description: `Return up to ${num} rows`,
        detail: "number",
      });
    }
  } else if (positionClass === "comparison_value") {
    const colToken = beforeTokens[beforeTokens.length - 2];
    const colLower = colToken?.text.toLowerCase() ?? "";
    for (const v of activeViews) {
      const col = v.columns.find((c) => c.key.toLowerCase() === colLower);
      if (col?.enumValues) {
        for (const ev of col.enumValues) {
          addCandidate({
            id: `val-${col.key}-${ev}`,
            label: `'${ev}'`,
            insertText: `'${ev}'`,
            kind: "value",
            description: `${col.label} status/type value`,
            detail: "enum",
          });
        }
      }
    }
    addCandidate({
      id: "val-current-date",
      label: "CURRENT_DATE",
      insertText: "CURRENT_DATE",
      kind: "value",
      description: "Today's ledger date",
      detail: "date",
    });
    addCandidate({
      id: "val-month-start",
      label: "DATE_TRUNC('month', CURRENT_DATE)",
      insertText: "DATE_TRUNC('month', CURRENT_DATE)",
      kind: "function",
      description: "First day of current month",
      detail: "date",
    });
  } else if (positionClass === "group_order") {
    for (const kw of SQL_KEYWORDS_CATALOG.filter((k) =>
      ["DESC", "ASC", "NULLS LAST", "NULLS FIRST", "LIMIT"].includes(k.keyword),
    )) {
      addCandidate({
        id: `kw-${kw.keyword}`,
        label: kw.keyword,
        insertText: kw.keyword,
        kind: "keyword",
        description: kw.description,
      });
    }
    for (const v of activeViews) {
      for (const c of v.columns) {
        addCandidate({
          id: `col-${v.key}-${c.key}`,
          label: c.key,
          insertText: c.key,
          kind: "column",
          description: `${v.label} · ${c.description}`,
          detail: c.type,
        });
      }
    }
  } else {
    // SELECT / WHERE / function_arg
    for (const v of activeViews) {
      for (const c of v.columns) {
        addCandidate({
          id: `col-${v.key}-${c.key}`,
          label: c.key,
          insertText: c.key,
          kind: "column",
          description: `${v.label} · ${c.description}`,
          detail: c.type,
        });
      }
    }
    for (const fn of SQL_FUNCTIONS_CATALOG) {
      addCandidate({
        id: `fn-${fn.name}`,
        label: fn.name,
        insertText: `${fn.name}(`,
        kind: "function",
        description: fn.description,
        detail: fn.signature,
      });
    }
    if (positionClass === "select" || positionClass === "where") {
      for (const kw of SQL_KEYWORDS_CATALOG) {
        addCandidate({
          id: `kw-${kw.keyword}`,
          label: kw.keyword,
          insertText: kw.keyword,
          kind: "keyword",
          description: kw.description,
        });
      }
    }
  }

  const scored: SqlCompletionItem[] = [];
  for (const cand of candidates) {
    const baseScore = typedPrefix
      ? fuzzyScore(typedPrefix, cand.label)
      : cand.kind === "keyword" && positionClass === "group_order"
        ? 400
        : cand.kind === "column" || cand.kind === "view"
          ? 350
          : 250;
    if (typedPrefix && baseScore <= 0) continue;
    const freqBoost = Math.min(50, (usageCounts[cand.label] ?? 0) * 5);
    scored.push({ ...cand, score: baseScore + freqBoost });
  }

  scored.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));

  // Ghost text from top suggestion only when user has typed at least 1 character
  let ghostText = "";
  const top = scored[0];
  if (
    typedPrefix.length >= 1 &&
    top &&
    top.label.toLowerCase().startsWith(typedPrefix.toLowerCase()) &&
    top.label.length > typedPrefix.length
  ) {
    ghostText = top.label.slice(typedPrefix.length);
  }

  return {
    positionClass,
    typedPrefix,
    replaceFrom,
    replaceTo: safeCaret,
    items: scored.slice(0, 30),
    ghostText,
  };
}
