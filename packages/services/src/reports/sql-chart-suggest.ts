import { format } from "sql-formatter";
import { REPORTING_SCHEMA_VIEWS, type ReportingViewSchema } from "./sql-schema";

export type ResultVizType =
  "table" | "line" | "bar" | "stacked_bar" | "donut" | "kpi";

function isNumericVal(val: unknown): boolean {
  if (typeof val === "number") return Number.isFinite(val);
  if (typeof val === "string") {
    return /^-?\d+(?:\.\d+)?$/.test(val.trim());
  }
  return false;
}

function isDateLikeCol(
  colName: string,
  rows: Array<Record<string, unknown>>,
): boolean {
  if (/date|month|week|day|period/i.test(colName)) return true;
  const sample = rows.find(
    (r) => r[colName] !== null && r[colName] !== undefined,
  )?.[colName];
  return (
    typeof sample === "string" && /^\d{4}-\d{2}(?:-\d{2})?/.test(sample.trim())
  );
}

/**
 * Infers the best default visualization from the shape of query output:
 * - Single row + 1 numeric metric => KPI
 * - Date column + >=1 numeric column => Line chart
 * - Text category + >=2 numeric columns => Stacked bar
 * - Text category + 1 numeric column => Bar chart
 * - Fallback => Table
 */
export function suggestVisualization(
  columns: string[],
  rows: Array<Record<string, unknown>>,
  viewsCatalog: ReportingViewSchema[] = REPORTING_SCHEMA_VIEWS,
): ResultVizType {
  if (rows.length === 0 || columns.length === 0) return "table";

  const colMeta = new Map<string, string>();
  for (const v of viewsCatalog) {
    for (const c of v.columns) {
      colMeta.set(c.key, c.type);
    }
  }

  const numericCols = columns.filter((col) =>
    rows.slice(0, 10).some((r) => isNumericVal(r[col])),
  );
  const dateCols = columns.filter(
    (col) => colMeta.get(col) === "date" || isDateLikeCol(col, rows),
  );
  const textCols = columns.filter(
    (col) => !numericCols.includes(col) && !dateCols.includes(col),
  );

  if (rows.length === 1 && numericCols.length === 1 && columns.length === 1) {
    return "kpi";
  }
  if (dateCols.length >= 1 && numericCols.length >= 1 && rows.length >= 2) {
    return "line";
  }
  if (textCols.length >= 1 && numericCols.length >= 2 && rows.length >= 2) {
    return "stacked_bar";
  }
  if (textCols.length >= 1 && numericCols.length >= 1) {
    return "bar";
  }
  return "table";
}

export function formatReportSql(rawSql: string): string {
  const trimmed = rawSql.trim();
  if (!trimmed) return "";
  try {
    return format(trimmed, {
      language: "postgresql",
      keywordCase: "upper",
      tabWidth: 2,
    });
  } catch {
    return rawSql;
  }
}
