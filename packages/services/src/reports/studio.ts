import { sql } from "drizzle-orm";
import { createSql, validateDbTarget, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { requireFeature } from "../billing/entitlements";
import {
  REPORTING_DATASETS,
  type ReportingDatasetKey,
  type SavedReportRow,
  type StudioQueryResult,
  type VisualReportSpec,
} from "./studio-types";

export * from "./studio-types";

const pgClient = createSql();
const MAX_SQL_ROWS = 500;
const MAX_EXPLAIN_COST = 250_000;

function getSafeReadSqlClient() {
  const url = process.env.DATABASE_URL;
  if (!url) return pgClient;
  try {
    validateDbTarget(url);
    const { hostname, port, pathname } = new URL(url);
    return createSql(`postgres://app:app@${hostname}:${port}${pathname}`);
  } catch {
    return pgClient;
  }
}

const ALLOWED_REPORTING_VIEWS = new Set(
  REPORTING_DATASETS.map((d) => d.viewName),
);
const ALLOWED_SHORT_VIEWS = new Set(
  REPORTING_DATASETS.map((d) => d.viewName.replace(/^reporting\./, "")),
);

const FORBIDDEN_SQL_KEYWORDS = [
  "insert",
  "update",
  "delete",
  "drop",
  "alter",
  "truncate",
  "create",
  "replace",
  "grant",
  "revoke",
  "copy",
  "call",
  "do",
  "execute",
  "prepare",
  "deallocate",
  "set",
  "reset",
  "show",
  "begin",
  "commit",
  "rollback",
  "savepoint",
  "lock",
  "vacuum",
  "analyze",
  "cluster",
  "comment",
  "explain",
  "listen",
  "notify",
  "load",
  "import",
  "merge",
  "security",
  "dblink",
  "pg_sleep",
  "set_config",
  "current_setting",
  "txid_current",
  "pg_read_file",
  "pg_read_binary_file",
  "pg_ls_dir",
  "pg_catalog",
  "information_schema",
  "pg_roles",
  "pg_user",
  "pg_authid",
  "pg_stat_activity",
  "pg_settings",
  "lo_import",
  "lo_export",
];

const FORBIDDEN_RAW_SCHEMAS = new Set([
  "public",
  "pg_catalog",
  "information_schema",
  "pg_toast",
  "pg_temp",
  "auth",
]);

function stripQuotedLiteralsAndIdentifiers(query: string): string {
  // Replace single-quoted string literals and double-quoted identifiers with safe placeholders
  let out = "";
  let i = 0;
  while (i < query.length) {
    const ch = query[i]!;
    if (ch === "'") {
      out += " '' ";
      i++;
      while (i < query.length) {
        if (query[i] === "'" && query[i + 1] === "'") {
          i += 2;
        } else if (query[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }
    if (ch === '"') {
      let ident = "";
      i++;
      while (i < query.length) {
        if (query[i] === '"' && query[i + 1] === '"') {
          ident += '"';
          i += 2;
        } else if (query[i] === '"') {
          i++;
          break;
        } else {
          ident += query[i];
          i++;
        }
      }
      out += ` ${ident} `;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function validateGuardedSql(rawSql: string):
  | {
      ok: true;
      cleanedSql: string;
    }
  | {
      ok: false;
      error: string;
    } {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    return { ok: false, error: "SQL query cannot be empty." };
  }
  if (trimmed.length > 8_000) {
    return {
      ok: false,
      error: "SQL query exceeds maximum length of 8,000 characters.",
    };
  }

  // Strip a single optional trailing semicolon before inspection
  const withoutTrailingSemi = trimmed.endsWith(";")
    ? trimmed.slice(0, -1).trim()
    : trimmed;

  const unscopedCheck = stripQuotedLiteralsAndIdentifiers(withoutTrailingSemi);

  // Reject SQL comments outside literals to prevent token smuggling
  if (/--|\/\*/.test(unscopedCheck)) {
    return {
      ok: false,
      error: "SQL comments (-- or /* */) are not permitted in Report Studio.",
    };
  }

  // Reject any internal semicolon (multi-statement)
  if (unscopedCheck.includes(";")) {
    return {
      ok: false,
      error: "Only a single SELECT statement is allowed.",
    };
  }

  const lower = unscopedCheck.toLowerCase();

  // First keyword must strictly be SELECT or WITH
  const firstWordMatch = /^\s*([a-z_][a-z0-9_]*)/.exec(lower);
  const firstWord = firstWordMatch?.[1] ?? "";
  if (firstWord !== "select" && firstWord !== "with") {
    return {
      ok: false,
      error:
        "Only read-only SELECT (or WITH ... SELECT) queries are permitted.",
    };
  }

  // Reject forbidden keywords at word boundaries
  for (const kw of FORBIDDEN_SQL_KEYWORDS) {
    const rx = new RegExp(`\\b${kw}\\b`, "i");
    if (rx.test(lower)) {
      return {
        ok: false,
        error: `Disallowed SQL keyword or function "${kw}".`,
      };
    }
  }

  // Extract declared CTE aliases so FROM <cte> works alongside reporting.rpt_*
  const cteNames = new Set<string>();
  const cteRx = /\b(?:with|,)\s+([a-z_][a-z0-9_]*)\s+as\s*\(/gi;
  let cteMatch: RegExpExecArray | null;
  while ((cteMatch = cteRx.exec(lower)) !== null) {
    if (cteMatch[1]) cteNames.add(cteMatch[1]);
  }

  // Reject explicit disallowed schemas like public.user or pg_catalog.*
  const schemaPrefixRx = /\b([a-z_][a-z0-9_]*)\s*\.\s*([a-z_][a-z0-9_*]*)/gi;
  let schemaMatch: RegExpExecArray | null;
  while ((schemaMatch = schemaPrefixRx.exec(lower)) !== null) {
    const left = schemaMatch[1]!;
    if (FORBIDDEN_RAW_SCHEMAS.has(left)) {
      return {
        ok: false,
        error: `Access to schema "${left}" is not allowed; query reporting.rpt_* views only.`,
      };
    }
  }

  // Validate every FROM / JOIN clause targets only reporting.rpt_* views or declared CTEs
  const sourceClauseRx =
    /\b(?:from|join)\s+((?!\()(?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*(?:\s*(?:as\s+)?[a-z_][a-z0-9_]*)?(?:\s*,\s*(?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*(?:\s*(?:as\s+)?[a-z_][a-z0-9_]*)?)*)/gi;
  let clauseMatch: RegExpExecArray | null;
  let sourceCount = 0;
  while ((clauseMatch = sourceClauseRx.exec(lower)) !== null) {
    const listText = clauseMatch[1] ?? "";
    const parts = listText.split(",");
    for (const part of parts) {
      const targetMatch = /^\s*((?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*)/.exec(
        part,
      );
      const target = targetMatch?.[1];
      if (!target) continue;
      // EXTRACT(MONTH FROM date) uses FROM before column; skip EXTRACT( ... FROM )
      const prefixBeforeFrom = lower.slice(
        Math.max(0, clauseMatch.index - 40),
        clauseMatch.index,
      );
      if (/\bextract\s*\([^)]*$/i.test(prefixBeforeFrom)) {
        continue;
      }
      sourceCount++;
      const allowed =
        ALLOWED_REPORTING_VIEWS.has(target) ||
        ALLOWED_SHORT_VIEWS.has(target) ||
        cteNames.has(target);
      if (!allowed) {
        return {
          ok: false,
          error: `Table or view "${target}" is not in the reporting.* catalog. Use reporting.rpt_vouchers, reporting.rpt_invoices, reporting.rpt_bills, reporting.rpt_ledger_entries, reporting.rpt_parties, reporting.rpt_items_stock, reporting.rpt_cost_centres, or reporting.rpt_budgets.`,
        };
      }
    }
  }

  if (sourceCount === 0 && !/\bfrom\s*\(/.test(lower)) {
    return {
      ok: false,
      error: "Query must select from at least one reporting.rpt_* view.",
    };
  }

  return { ok: true, cleanedSql: withoutTrailingSemi };
}

function serializeCell(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === "bigint") return val.toString();
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return val;
}

function serializeRows(rows: Array<Record<string, unknown>>): {
  columns: string[];
  rows: Array<Record<string, unknown>>;
} {
  const colSet = new Set<string>();
  const normalized = rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      colSet.add(k);
      out[k] = serializeCell(v);
    }
    return out;
  });
  return { columns: Array.from(colSet), rows: normalized };
}

export async function recordStudioAudit(
  scope: Pick<ReportScope, "companyId" | "userId">,
  entry: {
    mode: "visual" | "sql" | "custom_card";
    queryText: string;
    rowCount: number;
    durationMs: number;
    status: "ok" | "rejected" | "error";
    errorMessage?: string;
  },
): Promise<void> {
  try {
    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        INSERT INTO report_studio_audit (
          company_id, user_id, mode, query_text, row_count, duration_ms, status, error_message
        )
        VALUES (
          ${scope.companyId}::uuid,
          ${scope.userId},
          ${entry.mode},
          ${entry.queryText.slice(0, 4000)},
          ${entry.rowCount},
          ${entry.durationMs},
          ${entry.status},
          ${entry.errorMessage ?? null}
        )
      `);
    });
  } catch {
    // Non-blocking audit best effort
  }
}

export async function runVisualReportQuery(
  scope: Pick<ReportScope, "companyId" | "userId">,
  spec: VisualReportSpec,
): Promise<StudioQueryResult> {
  await requireFeature(scope.companyId, "visual_report_studio");

  const dataset = REPORTING_DATASETS.find((d) => d.key === spec.datasetKey);
  if (!dataset) {
    throw new Error(`Unknown reporting dataset "${spec.datasetKey}".`);
  }
  const dimField = dataset.fields.find(
    (f) => f.key === spec.dimension && f.canGroupBy,
  );
  if (!dimField) {
    throw new Error(
      `Invalid group-by dimension "${spec.dimension}" for ${dataset.label}.`,
    );
  }
  const measureField = dataset.fields.find(
    (f) => f.key === spec.measureField && f.canMeasure,
  );
  if (!measureField) {
    throw new Error(
      `Invalid measure "${spec.measureField}" for ${dataset.label}.`,
    );
  }

  const measureFn = (
    ["sum", "count", "avg", "min", "max"].includes(spec.measureFn)
      ? spec.measureFn
      : "sum"
  ) as "sum" | "count" | "avg" | "min" | "max";

  const cap = Math.min(Math.max(spec.limit ?? 50, 1), 200);
  const start = Date.now();

  const viewSql = sql.raw(dataset.viewName);
  const dimExpr =
    dimField.type === "date"
      ? sql.raw(`TO_CHAR(${dimField.key}, 'YYYY-MM')`)
      : sql.raw(`COALESCE(${dimField.key}::text, 'Unspecified')`);

  const metricExpr =
    measureFn === "count"
      ? sql.raw(`COUNT(${measureField.key})::int`)
      : measureFn === "avg"
        ? sql.raw(`ROUND(AVG(${measureField.key})::numeric, 2)::text`)
        : measureFn === "min"
          ? sql.raw(`MIN(${measureField.key})::text`)
          : measureFn === "max"
            ? sql.raw(`MAX(${measureField.key})::text`)
            : sql.raw(
                `ROUND(COALESCE(SUM(${measureField.key}), 0)::numeric, 2)::text`,
              );

  const dateWhere =
    dataset.dateField && spec.fromDate && spec.toDate
      ? sql`${sql.raw(dataset.dateField)} >= ${spec.fromDate}::date AND ${sql.raw(dataset.dateField)} <= ${spec.toDate}::date`
      : sql`TRUE`;

  const resultRows = await withTenantTx(
    getSafeReadSqlClient(),
    scope.companyId,
    scope.userId,
    async (tx) => {
      await tx.execute(sql.raw("SET TRANSACTION READ ONLY"));
      await tx.execute(sql.raw("SET LOCAL statement_timeout = '5000ms'"));
      const raw = await tx.execute<Record<string, unknown>>(sql`
        SELECT
          ${dimExpr} AS dimension_label,
          ${metricExpr} AS metric_value,
          COUNT(*)::int AS record_count
        FROM ${viewSql}
        WHERE ${dateWhere}
        GROUP BY 1
        ORDER BY ${measureFn === "count" ? sql.raw("2 DESC") : sql.raw("SUM(" + (measureField.type === "numeric" ? measureField.key : "1") + ") DESC")}
        LIMIT ${cap}
      `);
      return Array.from(raw);
    },
  );

  const durationMs = Date.now() - start;
  const serialized = serializeRows(resultRows);

  await recordStudioAudit(scope, {
    mode: "visual",
    queryText: JSON.stringify(spec),
    rowCount: serialized.rows.length,
    durationMs,
    status: "ok",
  });

  return {
    columns: serialized.columns,
    rows: serialized.rows,
    rowCount: serialized.rows.length,
    durationMs,
  };
}

export async function executeGuardedSqlReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: { sqlText: string; limit?: number },
): Promise<StudioQueryResult> {
  await requireFeature(scope.companyId, "sql_report_studio");

  const start = Date.now();
  const validation = validateGuardedSql(input.sqlText);
  if (!validation.ok) {
    await recordStudioAudit(scope, {
      mode: "sql",
      queryText: input.sqlText,
      rowCount: 0,
      durationMs: Date.now() - start,
      status: "rejected",
      errorMessage: validation.error,
    });
    throw new Error(validation.error);
  }

  const limit = Math.min(Math.max(input.limit ?? 200, 1), MAX_SQL_ROWS);
  const safeWrappedQuery = `SELECT * FROM (${validation.cleanedSql}) AS _rpt LIMIT ${limit}`;

  try {
    const execResult = await withTenantTx(
      getSafeReadSqlClient(),
      scope.companyId,
      scope.userId,
      async (tx) => {
        await tx.execute(sql.raw("SET TRANSACTION READ ONLY"));
        await tx.execute(sql.raw("SET LOCAL statement_timeout = '5000ms'"));
        await tx.execute(sql.raw("SET LOCAL search_path = reporting, public"));

        // Cost check via EXPLAIN (FORMAT JSON) before execution
        const explainRows = await tx.execute<{
          "QUERY PLAN": Array<{ Plan?: { "Total Cost"?: number } }>;
        }>(sql.raw(`EXPLAIN (FORMAT JSON) ${safeWrappedQuery}`));

        const totalCost = Number(
          explainRows[0]?.["QUERY PLAN"]?.[0]?.Plan?.["Total Cost"] ?? 0,
        );
        if (Number.isFinite(totalCost) && totalCost > MAX_EXPLAIN_COST) {
          throw new Error(
            `Query plan cost (${Math.round(totalCost)}) exceeds safe limit (${MAX_EXPLAIN_COST}). Narrow filters or add a tighter LIMIT.`,
          );
        }

        const raw = await tx.execute<Record<string, unknown>>(
          sql.raw(safeWrappedQuery),
        );
        return {
          rows: Array.from(raw),
          estimatedCost: Math.round(totalCost),
        };
      },
    );

    const durationMs = Date.now() - start;
    const serialized = serializeRows(execResult.rows);

    await recordStudioAudit(scope, {
      mode: "sql",
      queryText: validation.cleanedSql,
      rowCount: serialized.rows.length,
      durationMs,
      status: "ok",
    });

    return {
      columns: serialized.columns,
      rows: serialized.rows,
      rowCount: serialized.rows.length,
      durationMs,
      estimatedCost: execResult.estimatedCost,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "SQL execution failed.";
    await recordStudioAudit(scope, {
      mode: "sql",
      queryText: validation.cleanedSql,
      rowCount: 0,
      durationMs: Date.now() - start,
      status: "error",
      errorMessage: msg,
    });
    throw err;
  }
}

export async function listSavedStudioReports(
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<SavedReportRow[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      name: string;
      description: string | null;
      mode: "visual" | "sql";
      dataset_key: ReportingDatasetKey | null;
      spec_json: VisualReportSpec | Record<string, unknown>;
      sql_query: string | null;
      is_shared: boolean;
      updated_at: string;
    }>(sql`
      SELECT
        id::text AS id,
        name,
        description,
        mode,
        dataset_key,
        spec_json,
        sql_query,
        is_shared,
        updated_at::text AS updated_at
      FROM saved_report
      WHERE company_id = ${scope.companyId}::uuid
        AND (is_shared = true OR created_by_user_id = ${scope.userId})
      ORDER BY updated_at DESC
      LIMIT 50
    `);

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      mode: r.mode,
      datasetKey: r.dataset_key,
      specJson: r.spec_json ?? {},
      sqlQuery: r.sql_query,
      isShared: Boolean(r.is_shared),
      updatedAt: r.updated_at,
    }));
  });
}

export async function saveStudioReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    name: string;
    description?: string | null;
    mode: "visual" | "sql";
    datasetKey?: ReportingDatasetKey | null;
    specJson?: VisualReportSpec | Record<string, unknown>;
    sqlQuery?: string | null;
    isShared?: boolean;
  },
): Promise<SavedReportRow> {
  if (input.mode === "sql") {
    await requireFeature(scope.companyId, "sql_report_studio");
    if (input.sqlQuery) {
      const check = validateGuardedSql(input.sqlQuery);
      if (!check.ok) throw new Error(check.error);
    }
  } else {
    await requireFeature(scope.companyId, "visual_report_studio");
  }

  const cleanName = input.name.trim();
  if (!cleanName) throw new Error("Report name is required.");

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx.execute<{
      id: string;
      name: string;
      description: string | null;
      mode: "visual" | "sql";
      dataset_key: ReportingDatasetKey | null;
      spec_json: VisualReportSpec | Record<string, unknown>;
      sql_query: string | null;
      is_shared: boolean;
      updated_at: string;
    }>(sql`
      INSERT INTO saved_report (
        company_id, created_by_user_id, name, description, mode,
        dataset_key, spec_json, sql_query, is_shared
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${cleanName},
        ${input.description?.trim() || null},
        ${input.mode},
        ${input.datasetKey ?? null},
        ${JSON.stringify(input.specJson ?? {})}::jsonb,
        ${input.sqlQuery?.trim() || null},
        ${Boolean(input.isShared)}
      )
      RETURNING
        id::text AS id,
        name,
        description,
        mode,
        dataset_key,
        spec_json,
        sql_query,
        is_shared,
        updated_at::text AS updated_at
    `);

    return {
      id: row!.id,
      name: row!.name,
      description: row!.description,
      mode: row!.mode,
      datasetKey: row!.dataset_key,
      specJson: row!.spec_json ?? {},
      sqlQuery: row!.sql_query,
      isShared: Boolean(row!.is_shared),
      updatedAt: row!.updated_at,
    };
  });
}

export async function deleteSavedStudioReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  reportId: string,
): Promise<void> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      DELETE FROM saved_report
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${reportId}::uuid
    `);
  });
}
