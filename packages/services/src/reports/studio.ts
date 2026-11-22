import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { createSql, validateDbTarget, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { getEntitlements, requireFeature } from "../billing/entitlements";
import { getCpcSettings } from "../cpc/index";
import {
  REPORTING_DATASETS,
  type ReportingDatasetKey,
  type SavedReportRow,
  type StudioQueryResult,
  type VisualReportSpec,
} from "./studio-types";
import {
  REPORTING_SCHEMA_VIEWS,
  SQL_FUNCTIONS_CATALOG,
  SQL_KEYWORDS_CATALOG,
  SQL_SNIPPETS_CATALOG,
  type ReportingSchemaPayload,
  type ReportingViewSchema,
} from "./sql-schema";
import {
  findClosestMatch,
  MAX_SQL_LENGTH,
  runTier1Lint,
  type SqlDiagnostic,
} from "./sql-tier1-lint";
import type { SqlCostClass } from "./sql-status-reducer";
import {
  codepointOffsetToUtf16Index,
  normalizeSqlNewlines,
  offsetToLineColumn,
} from "./sql-utf8";

export * from "./studio-types";

const pgClient = createSql();
export const MAX_SQL_ROWS = 500;
export const SQL_TIMEOUT_MS = 5000;
export const PREVIEW_MAX_ROWS = 200;
export const PREVIEW_TIMEOUT_MS = 3000;
const MAX_EXPLAIN_COST = 250_000;

export interface StudioRunnerLimits {
  planName: string;
  planDisplayName: string;
  hasVisualAccess: boolean;
  hasSqlAccess: boolean;
  maxQueryLength: number;
  maxRows: number;
  timeoutMs: number;
  previewMaxRows: number;
  previewTimeoutMs: number;
}

export interface ValidateReportSqlResult {
  status: "valid" | "warning" | "error" | "blocked";
  diagnostics: SqlDiagnostic[];
  costClass: SqlCostClass | null;
  effectiveLimit: number | null;
  referencedViews: string[];
  normalizedSql: string;
  blockedReason?: string;
}

// Per-user validation sliding-window limiter (60 req/min)
const validateRateWindow = new Map<string, number[]>();
// Schema metadata cache (60s TTL, never caches row data)
const schemaCache = new Map<
  string,
  { expiresAt: number; payload: ReportingSchemaPayload }
>();
// Preview cache (60s TTL, keyed by companyId + sql hash)
const previewCache = new Map<
  string,
  { expiresAt: number; result: StudioQueryResult }
>();
// Active running backend PIDs for cancellation
const activeBackendPids = new Map<string, number>();

export async function getStudioRunnerLimits(
  companyId: string,
): Promise<StudioRunnerLimits> {
  const ent = await getEntitlements(companyId);
  return {
    planName: ent.planName,
    planDisplayName: ent.planDisplayName,
    hasVisualAccess: Boolean(ent.features.visual_report_studio),
    hasSqlAccess: Boolean(ent.features.sql_report_studio),
    maxQueryLength: MAX_SQL_LENGTH,
    maxRows: MAX_SQL_ROWS,
    timeoutMs: SQL_TIMEOUT_MS,
    previewMaxRows: PREVIEW_MAX_ROWS,
    previewTimeoutMs: PREVIEW_TIMEOUT_MS,
  };
}

export async function getReportingSchema(
  scope: Pick<ReportScope, "companyId" | "userId"> & { role?: string },
): Promise<ReportingSchemaPayload> {
  const cacheKey = `${scope.companyId}:${scope.userId}:${scope.role ?? ""}`;
  const cached = schemaCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const [ent, cpc] = await Promise.all([
    getEntitlements(scope.companyId),
    getCpcSettings({
      companyId: scope.companyId,
      userId: scope.userId,
      period: { key: "this_fy", from: "2026-04-01", to: "2027-03-31" },
    }).catch(() => ({ costProfitCentresEnabled: false })),
  ]);

  const allowCpc = Boolean(
    ent.features.cost_centres && cpc.costProfitCentresEnabled,
  );
  const allowBudgets = Boolean(
    ent.features.budgets && cpc.costProfitCentresEnabled,
  );

  const views = REPORTING_SCHEMA_VIEWS.filter((v) => {
    if (v.key === "cost_centres") return allowCpc;
    if (v.key === "budgets") return allowBudgets;
    return true;
  });

  const payload: ReportingSchemaPayload = {
    views,
    functions: SQL_FUNCTIONS_CATALOG,
    keywords: SQL_KEYWORDS_CATALOG,
    snippets: SQL_SNIPPETS_CATALOG,
    limits: {
      maxQueryLength: MAX_SQL_LENGTH,
      maxRows: MAX_SQL_ROWS,
      timeoutMs: SQL_TIMEOUT_MS,
      previewMaxRows: PREVIEW_MAX_ROWS,
      previewTimeoutMs: PREVIEW_TIMEOUT_MS,
    },
  };

  schemaCache.set(cacheKey, { expiresAt: Date.now() + 60_000, payload });
  if (schemaCache.size > 200) {
    const oldest = schemaCache.keys().next().value;
    if (oldest) schemaCache.delete(oldest);
  }
  return payload;
}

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

export function analyzeReportSql(
  rawSql: string,
  viewsCatalog: ReportingViewSchema[] = REPORTING_SCHEMA_VIEWS,
): {
  ok: boolean;
  cleanedSql: string;
  normalizedSql: string;
  diagnostics: SqlDiagnostic[];
  referencedViews: string[];
  error?: string;
} {
  const normalizedSql = normalizeSqlNewlines(rawSql);
  const diagnostics = runTier1Lint(normalizedSql, viewsCatalog);
  const trimmed = normalizedSql.trim();
  const withoutTrailingSemi = trimmed.endsWith(";")
    ? trimmed.slice(0, -1).trim()
    : trimmed;

  const allowedNames = new Set(viewsCatalog.map((v) => v.viewName));
  const allowedShort = new Set(viewsCatalog.map((v) => v.shortName));

  if (!trimmed) {
    return {
      ok: false,
      cleanedSql: "",
      normalizedSql,
      diagnostics: [
        {
          id: "empty-0",
          severity: "error",
          code: "SYNTAX",
          message: "SQL query cannot be empty.",
          from: 0,
          to: 0,
          line: 1,
          column: 1,
        },
      ],
      referencedViews: [],
      error: "SQL query cannot be empty.",
    };
  }

  // Enforce allowlist against active company views & guard rules
  const legacyCheck = validateGuardedSqlWithAllowlist(
    normalizedSql,
    allowedNames,
    allowedShort,
  );
  if (!legacyCheck.ok && !diagnostics.some((d) => d.severity === "error")) {
    diagnostics.unshift({
      id: "guard-0",
      severity: "error",
      code: legacyCheck.code ?? "SYNTAX",
      message: legacyCheck.error,
      from: 0,
      to: Math.min(normalizedSql.length, 40),
      line: 1,
      column: 1,
    });
  }

  const blocking = diagnostics.find((d) => d.severity === "error");
  const referencedViews = viewsCatalog
    .filter((v) => {
      const low = normalizedSql.toLowerCase();
      return low.includes(v.shortName.toLowerCase());
    })
    .map((v) => v.viewName);

  return {
    ok: !blocking && legacyCheck.ok,
    cleanedSql: withoutTrailingSemi,
    normalizedSql,
    diagnostics,
    referencedViews,
    error:
      blocking?.message ?? (legacyCheck.ok ? undefined : legacyCheck.error),
  };
}

function validateGuardedSqlWithAllowlist(
  rawSql: string,
  allowedViews: Set<string>,
  allowedShortViews: Set<string>,
):
  | {
      ok: true;
      cleanedSql: string;
    }
  | {
      ok: false;
      error: string;
      code?: SqlDiagnostic["code"];
    } {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    return { ok: false, error: "SQL query cannot be empty.", code: "SYNTAX" };
  }
  if (trimmed.length > MAX_SQL_LENGTH) {
    return {
      ok: false,
      error: `SQL query exceeds maximum length of ${MAX_SQL_LENGTH.toLocaleString()} characters.`,
      code: "TOO_LONG",
    };
  }

  const withoutTrailingSemi = trimmed.endsWith(";")
    ? trimmed.slice(0, -1).trim()
    : trimmed;

  const unscopedCheck = stripQuotedLiteralsAndIdentifiers(withoutTrailingSemi);

  if (/--|\/\*/.test(unscopedCheck)) {
    return {
      ok: false,
      error: "SQL comments (-- or /* */) are not permitted in Report Studio.",
      code: "FORBIDDEN_STATEMENT",
    };
  }

  if (unscopedCheck.includes(";")) {
    return {
      ok: false,
      error: "Only a single SELECT statement is allowed.",
      code: "MULTI_STATEMENT",
    };
  }

  const lower = unscopedCheck.toLowerCase();
  const firstWordMatch = /^\s*([a-z_][a-z0-9_]*)/.exec(lower);
  const firstWord = firstWordMatch?.[1] ?? "";
  if (firstWord !== "select" && firstWord !== "with") {
    return {
      ok: false,
      error:
        "Only read-only SELECT (or WITH ... SELECT) queries are permitted.",
      code: "FORBIDDEN_STATEMENT",
    };
  }

  for (const kw of FORBIDDEN_SQL_KEYWORDS) {
    const rx = new RegExp(`\\b${kw}\\b`, "i");
    if (rx.test(lower)) {
      return {
        ok: false,
        error: `Disallowed SQL keyword or function "${kw}".`,
        code: "FORBIDDEN_STATEMENT",
      };
    }
  }

  const cteNames = new Set<string>();
  const cteRx = /\b(?:with|,)\s+([a-z_][a-z0-9_]*)\s+as\s*\(/gi;
  let cteMatch: RegExpExecArray | null;
  while ((cteMatch = cteRx.exec(lower)) !== null) {
    if (cteMatch[1]) cteNames.add(cteMatch[1]);
  }

  const schemaPrefixRx = /\b([a-z_][a-z0-9_]*)\s*\.\s*([a-z_][a-z0-9_*]*)/gi;
  let schemaMatch: RegExpExecArray | null;
  while ((schemaMatch = schemaPrefixRx.exec(lower)) !== null) {
    const left = schemaMatch[1]!;
    if (FORBIDDEN_RAW_SCHEMAS.has(left)) {
      return {
        ok: false,
        error: `Access to schema "${left}" is not allowed; query reporting.rpt_* views only.`,
        code: "FORBIDDEN_SCHEMA",
      };
    }
  }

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
      const prefixBeforeFrom = lower.slice(
        Math.max(0, clauseMatch.index - 40),
        clauseMatch.index,
      );
      if (/\bextract\s*\([^)]*$/i.test(prefixBeforeFrom)) {
        continue;
      }
      sourceCount++;
      const allowed =
        allowedViews.has(target) ||
        allowedShortViews.has(target) ||
        cteNames.has(target);
      if (!allowed) {
        return {
          ok: false,
          error: `Table or view "${target}" is not available in your active reporting catalog.`,
          code: "UNKNOWN_VIEW",
        };
      }
    }
  }

  if (sourceCount === 0 && !/\bfrom\s*\(/.test(lower)) {
    return {
      ok: false,
      error: "Query must select from at least one reporting.rpt_* view.",
      code: "UNKNOWN_VIEW",
    };
  }

  return { ok: true, cleanedSql: withoutTrailingSemi };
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
  return validateGuardedSqlWithAllowlist(
    rawSql,
    ALLOWED_REPORTING_VIEWS,
    ALLOWED_SHORT_VIEWS,
  );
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

function mapPostgresErrorToDiagnostic(
  err: unknown,
  normalizedSql: string,
  viewsCatalog: ReportingViewSchema[],
  prefixByteOffset = 0,
): SqlDiagnostic {
  const root =
    (err as { cause?: unknown })?.cause &&
    typeof (err as { cause?: unknown }).cause === "object"
      ? (err as { cause: unknown }).cause
      : err;
  const pgErr = root as {
    message?: string;
    code?: string;
    position?: string | number;
  };
  const rawMsg = pgErr?.message ?? "";
  const rawPos = pgErr?.position ? Number(pgErr.position) : NaN;
  const utf16From = Number.isFinite(rawPos)
    ? codepointOffsetToUtf16Index(
        normalizedSql,
        Math.max(1, rawPos - prefixByteOffset),
        true,
      )
    : 0;
  const lc = offsetToLineColumn(normalizedSql, utf16From);

  // Extract token right at/around utf16From
  let tokEnd = utf16From;
  while (
    tokEnd < normalizedSql.length &&
    /[a-zA-Z0-9_.]/.test(normalizedSql[tokEnd] ?? "")
  ) {
    tokEnd++;
  }
  const tokenText = normalizedSql.slice(utf16From, tokEnd);

  // Column missing (42703)
  const colMatch = /column\s+"?([a-zA-Z0-9_]+)"?\s+does not exist/i.exec(
    rawMsg,
  );
  if (pgErr?.code === "42703" || colMatch) {
    const badCol = colMatch?.[1] ?? tokenText;
    const allCols = viewsCatalog.flatMap((v) => v.columns.map((c) => c.key));
    const closest = findClosestMatch(badCol, allCols, 2);
    return {
      id: `pg-col-${utf16From}`,
      severity: "error",
      code: "UNKNOWN_COLUMN",
      message: closest
        ? `Line ${lc.line}: I couldn't find column "${badCol}" — did you mean ${closest}?`
        : `Line ${lc.line}: Column "${badCol}" does not exist on the selected reporting view.`,
      from: utf16From,
      to: Math.max(utf16From + Math.max(1, badCol.length), tokEnd),
      line: lc.line,
      column: lc.column,
      quickFix: closest
        ? {
            label: closest,
            replacement: closest,
            from: utf16From,
            to: Math.max(utf16From + badCol.length, tokEnd),
          }
        : undefined,
    };
  }

  // Ambiguous column (42702)
  if (pgErr?.code === "42702" || /ambiguous/i.test(rawMsg)) {
    return {
      id: `pg-amb-${utf16From}`,
      severity: "error",
      code: "AMBIGUOUS_COLUMN",
      message: `Line ${lc.line}: Column reference is ambiguous across joined views — prefix with the view alias.`,
      from: utf16From,
      to: Math.max(utf16From + 1, tokEnd),
      line: lc.line,
      column: lc.column,
    };
  }

  // Missing view (42P01)
  if (pgErr?.code === "42P01") {
    return {
      id: `pg-view-${utf16From}`,
      severity: "error",
      code: "UNKNOWN_VIEW",
      message: `Line ${lc.line}: Referenced view is not available in reporting.* catalog.`,
      from: utf16From,
      to: Math.max(utf16From + 1, tokEnd),
      line: lc.line,
      column: lc.column,
    };
  }

  // Cancelling statement (57014)
  if (pgErr?.code === "57014" || /canceling statement/i.test(rawMsg)) {
    return {
      id: `pg-timeout-${utf16From}`,
      severity: "error",
      code: "COST_TOO_HIGH",
      message: "Query exceeded the execution timeout or was cancelled.",
      from: 0,
      to: Math.min(normalizedSql.length, 20),
      line: 1,
      column: 1,
    };
  }

  // Generic safe syntax message (never expose raw PG internals / SQLSTATE)
  const nearMatch = /syntax error at or near "([^"]+)"/i.exec(rawMsg);
  const nearTok = nearMatch?.[1] ?? tokenText;
  const closeKw = nearTok
    ? findClosestMatch(
        nearTok.toUpperCase(),
        [
          "SELECT",
          "FROM",
          "WHERE",
          "GROUP",
          "ORDER",
          "BY",
          "ASC",
          "DESC",
          "LIMIT",
        ],
        2,
      )
    : null;

  return {
    id: `pg-syn-${utf16From}`,
    severity: "error",
    code: "SYNTAX",
    message: closeKw
      ? `Line ${lc.line}: Try ${closeKw}?`
      : nearTok
        ? `Line ${lc.line}: Check SQL syntax near "${nearTok}".`
        : `Line ${lc.line}: Check SQL syntax.`,
    from: utf16From,
    to: Math.max(utf16From + Math.max(1, nearTok.length), tokEnd),
    line: lc.line,
    column: lc.column,
    quickFix:
      closeKw && nearTok
        ? {
            label: closeKw,
            replacement: closeKw,
            from: utf16From,
            to: Math.max(utf16From + nearTok.length, tokEnd),
          }
        : undefined,
  };
}

function classifyExplainCost(totalCost: number): SqlCostClass {
  if (totalCost < 100) return "Light";
  if (totalCost < 5_000) return "Moderate";
  return "Heavy";
}

export async function validateReportSql(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: { sql: string },
): Promise<ValidateReportSqlResult> {
  const limits = await getStudioRunnerLimits(scope.companyId);
  if (!limits.hasSqlAccess) {
    return {
      status: "blocked",
      diagnostics: [
        {
          id: "not-entitled",
          severity: "error",
          code: "NOT_ENTITLED",
          message: "Guarded SQL Studio requires an active Scale plan.",
          from: 0,
          to: 0,
          line: 1,
          column: 1,
        },
      ],
      costClass: null,
      effectiveLimit: null,
      referencedViews: [],
      normalizedSql: normalizeSqlNewlines(input.sql),
      blockedReason: "Upgrade to Scale to validate and run custom SQL queries.",
    };
  }

  // Sliding-window per-user rate limit (60 validations / min)
  const rlKey = `${scope.companyId}:${scope.userId}`;
  const now = Date.now();
  const prevHits = (validateRateWindow.get(rlKey) ?? []).filter(
    (ts) => now - ts < 60_000,
  );
  if (prevHits.length >= 60) {
    return {
      status: "blocked",
      diagnostics: [
        {
          id: "rate-limit",
          severity: "error",
          code: "NO_PERMISSION",
          message:
            "Validation rate limit reached. Pause briefly before checking again.",
          from: 0,
          to: 0,
          line: 1,
          column: 1,
        },
      ],
      costClass: null,
      effectiveLimit: limits.maxRows,
      referencedViews: [],
      normalizedSql: normalizeSqlNewlines(input.sql),
      blockedReason: "Rate limit exceeded (60 checks/min).",
    };
  }
  prevHits.push(now);
  validateRateWindow.set(rlKey, prevHits);

  const schema = await getReportingSchema(scope);
  const analysis = analyzeReportSql(input.sql, schema.views);
  if (!analysis.ok) {
    return {
      status: "error",
      diagnostics: analysis.diagnostics,
      costClass: null,
      effectiveLimit: limits.maxRows,
      referencedViews: analysis.referencedViews,
      normalizedSql: analysis.normalizedSql,
    };
  }

  const explainKeyword = "EXPLAIN (FORMAT JSON) ";
  const explainPrefix = "SELECT * FROM (";
  const wrapped = `${explainPrefix}${analysis.cleanedSql}) AS _rpt LIMIT ${limits.maxRows}`;

  try {
    const totalCost = await withTenantTx(
      getSafeReadSqlClient(),
      scope.companyId,
      scope.userId,
      async (tx) => {
        await tx.execute(sql.raw("SET TRANSACTION READ ONLY"));
        await tx.execute(
          sql.raw(`SET LOCAL statement_timeout = '${limits.timeoutMs}ms'`),
        );
        await tx.execute(sql.raw("SET LOCAL search_path = reporting, public"));

        const explainRows = await tx.execute<{
          "QUERY PLAN": Array<{ Plan?: { "Total Cost"?: number } }>;
        }>(sql.raw(`${explainKeyword}${wrapped}`));

        return Number(
          explainRows[0]?.["QUERY PLAN"]?.[0]?.Plan?.["Total Cost"] ?? 0,
        );
      },
    );

    if (Number.isFinite(totalCost) && totalCost > MAX_EXPLAIN_COST) {
      return {
        status: "error",
        diagnostics: [
          ...analysis.diagnostics,
          {
            id: "cost-too-high",
            severity: "error",
            code: "COST_TOO_HIGH",
            message: `Query cost (${Math.round(totalCost)}) exceeds safe ceiling (${MAX_EXPLAIN_COST.toLocaleString()}). Add filters or a smaller LIMIT.`,
            from: 0,
            to: Math.min(analysis.normalizedSql.length, 20),
            line: 1,
            column: 1,
          },
        ],
        costClass: "Heavy",
        effectiveLimit: limits.maxRows,
        referencedViews: analysis.referencedViews,
        normalizedSql: analysis.normalizedSql,
      };
    }

    const costClass = classifyExplainCost(totalCost);
    const hasWarning = analysis.diagnostics.some(
      (d) => d.severity === "warning",
    );
    return {
      status: hasWarning ? "warning" : "valid",
      diagnostics: analysis.diagnostics,
      costClass,
      effectiveLimit: limits.maxRows,
      referencedViews: analysis.referencedViews,
      normalizedSql: analysis.normalizedSql,
    };
  } catch (err) {
    const mapped = mapPostgresErrorToDiagnostic(
      err,
      analysis.normalizedSql,
      schema.views,
      explainKeyword.length + explainPrefix.length,
    );
    return {
      status: "error",
      diagnostics: [
        mapped,
        ...analysis.diagnostics.filter((d) => d.severity !== "error"),
      ],
      costClass: null,
      effectiveLimit: limits.maxRows,
      referencedViews: analysis.referencedViews,
      normalizedSql: analysis.normalizedSql,
    };
  }
}

export async function cancelGuardedSqlQuery(
  scope: Pick<ReportScope, "companyId" | "userId">,
  requestId: string,
): Promise<{ cancelled: boolean }> {
  const key = `${scope.companyId}:${scope.userId}:${requestId}`;
  const pid = activeBackendPids.get(key);
  if (!pid) return { cancelled: false };
  try {
    await getSafeReadSqlClient()`SELECT pg_cancel_backend(${pid})`;
    return { cancelled: true };
  } catch {
    return { cancelled: false };
  }
}

export async function executePreviewSqlReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: { sqlText: string; requestId?: string },
): Promise<StudioQueryResult & { fromCache?: boolean }> {
  const val = await validateReportSql(scope, { sql: input.sqlText });
  if (val.status === "blocked" || val.status === "error") {
    throw new Error(
      val.diagnostics[0]?.message ?? val.blockedReason ?? "Invalid query.",
    );
  }
  if (val.costClass === "Heavy") {
    throw new Error(
      "Heavy query skipped in live preview — click Run to execute.",
    );
  }

  const hash = createHash("sha256")
    .update(`${scope.companyId}:${val.normalizedSql}`)
    .digest("hex");
  const cached = previewCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, fromCache: true };
  }

  const res = await executeGuardedSqlReport(scope, {
    sqlText: input.sqlText,
    limit: PREVIEW_MAX_ROWS,
    timeoutMs: PREVIEW_TIMEOUT_MS,
    requestId: input.requestId,
  });

  previewCache.set(hash, { expiresAt: Date.now() + 60_000, result: res });
  if (previewCache.size > 150) {
    const oldest = previewCache.keys().next().value;
    if (oldest) previewCache.delete(oldest);
  }
  return { ...res, fromCache: false };
}

export async function executeGuardedSqlReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    sqlText: string;
    limit?: number;
    timeoutMs?: number;
    requestId?: string;
  },
): Promise<StudioQueryResult> {
  await requireFeature(scope.companyId, "sql_report_studio");

  const start = Date.now();
  const schema = await getReportingSchema(scope);
  const analysis = analyzeReportSql(input.sqlText, schema.views);
  if (!analysis.ok) {
    await recordStudioAudit(scope, {
      mode: "sql",
      queryText: input.sqlText,
      rowCount: 0,
      durationMs: Date.now() - start,
      status: "rejected",
      errorMessage: analysis.error,
    });
    throw new Error(analysis.error ?? "Query rejected.");
  }

  const limit = Math.min(Math.max(input.limit ?? 200, 1), MAX_SQL_ROWS);
  const timeoutMs = Math.min(
    Math.max(input.timeoutMs ?? SQL_TIMEOUT_MS, 500),
    SQL_TIMEOUT_MS,
  );
  const safeWrappedQuery = `SELECT * FROM (${analysis.cleanedSql}) AS _rpt LIMIT ${limit}`;
  const pidKey = input.requestId
    ? `${scope.companyId}:${scope.userId}:${input.requestId}`
    : null;

  try {
    const execResult = await withTenantTx(
      getSafeReadSqlClient(),
      scope.companyId,
      scope.userId,
      async (tx) => {
        await tx.execute(sql.raw("SET TRANSACTION READ ONLY"));
        await tx.execute(
          sql.raw(`SET LOCAL statement_timeout = '${timeoutMs}ms'`),
        );
        await tx.execute(sql.raw("SET LOCAL search_path = reporting, public"));

        if (pidKey) {
          const [pidRow] = await tx.execute<{ pid: number }>(
            sql.raw("SELECT pg_backend_pid() AS pid"),
          );
          if (pidRow?.pid) activeBackendPids.set(pidKey, Number(pidRow.pid));
        }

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
      queryText: analysis.cleanedSql,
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
    const mapped = mapPostgresErrorToDiagnostic(
      err,
      analysis.normalizedSql,
      schema.views,
      "SELECT * FROM (".length,
    );
    await recordStudioAudit(scope, {
      mode: "sql",
      queryText: analysis.cleanedSql,
      rowCount: 0,
      durationMs: Date.now() - start,
      status: "error",
      errorMessage: mapped.message,
    });
    throw new Error(mapped.message, { cause: err });
  } finally {
    if (pidKey) activeBackendPids.delete(pidKey);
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
