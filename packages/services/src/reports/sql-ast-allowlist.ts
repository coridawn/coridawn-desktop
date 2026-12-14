import type { SqlDiagnosticCode } from "./sql-tier1-lint";
import type { ReportingViewSchema } from "./sql-schema";

interface PgsqlParserModule {
  loadModule: () => Promise<void>;
  parseSync: (sql: string) => unknown;
}

let parserLoaded = false;
let parserLoadPromise: Promise<void> | null = null;
let loadedParseSync: ((sql: string) => unknown) | null = null;

async function resolveServerPgsqlParser(): Promise<PgsqlParserModule> {
  const proc = (
    globalThis as {
      process?: {
        cwd?: () => string;
        getBuiltinModule?: (id: string) => unknown;
      };
    }
  ).process;

  const nodeMod = proc?.getBuiltinModule?.("node:module") as
    typeof import("node:module") | undefined;
  const nodePath = proc?.getBuiltinModule?.("node:path") as
    typeof import("node:path") | undefined;
  const nodeFs = proc?.getBuiltinModule?.("node:fs") as
    typeof import("node:fs") | undefined;

  if (nodeMod?.createRequire && nodePath && nodeFs) {
    const cwd = proc?.cwd?.() ?? ".";
    const anchors: string[] = [
      nodePath.resolve(cwd, "packages/services/package.json"),
      nodePath.resolve(cwd, "../../packages/services/package.json"),
      nodePath.resolve(cwd, "package.json"),
    ];
    if (
      typeof import.meta !== "undefined" &&
      typeof import.meta.url === "string" &&
      import.meta.url.startsWith("file:")
    ) {
      anchors.unshift(import.meta.url);
    }

    for (const anchor of anchors) {
      try {
        if (!anchor.startsWith("file:") && !nodeFs.existsSync(anchor)) {
          continue;
        }
        const req = nodeMod.createRequire(anchor);
        const mod = req("pgsql-parser") as Partial<PgsqlParserModule>;
        if (
          typeof mod.loadModule === "function" &&
          typeof mod.parseSync === "function"
        ) {
          return mod as PgsqlParserModule;
        }
      } catch {
        // Try next resolution anchor
      }
    }
  }

  throw new Error("Unable to resolve 'pgsql-parser' on the server runtime.");
}

/** Lazily loads the PostgreSQL 18 WASM parser once on the server without bundling WASM paths into client/SSR chunks. */
export async function ensureSqlParserLoaded(): Promise<void> {
  if (typeof globalThis.window !== "undefined") return;
  if (parserLoaded && loadedParseSync) return;
  if (!parserLoadPromise) {
    parserLoadPromise = resolveServerPgsqlParser()
      .then(async (mod) => {
        await mod.loadModule();
        loadedParseSync = mod.parseSync;
        parserLoaded = true;
      })
      .catch((err) => {
        parserLoadPromise = null;
        loadedParseSync = null;
        throw err;
      });
  }
  await parserLoadPromise;
}

export const ALLOWED_REPORT_AGG_FUNCTIONS = new Set([
  "sum",
  "count",
  "avg",
  "min",
  "max",
  "string_agg",
]);

export const ALLOWED_REPORT_WINDOW_FUNCTIONS = new Set([
  "row_number",
  "rank",
  "dense_rank",
  "sum",
  "count",
  "avg",
  "min",
  "max",
]);

export const ALLOWED_REPORT_SCALAR_FUNCTIONS = new Set([
  // Null / conditional (CoalesceExpr / CaseExpr handled separately too)
  "coalesce",
  "nullif",
  // Math
  "round",
  "abs",
  "ceil",
  "ceiling",
  "floor",
  "trunc",
  "mod",
  "sign",
  // Date / time
  "date_trunc",
  "extract",
  "date_part",
  "to_char",
  "to_date",
  "age",
  "make_date",
  // String
  "lower",
  "upper",
  "trim",
  "btrim",
  "ltrim",
  "rtrim",
  "length",
  "char_length",
  "character_length",
  "substring",
  "substr",
  "left",
  "right",
  "concat",
  "concat_ws",
  "replace",
  "split_part",
  "initcap",
]);

/** SQL syntax forms (EXTRACT, TRIM, SUBSTRING) emit pg_catalog.<fn> with COERCE_SQL_SYNTAX. */
const ALLOWED_PG_CATALOG_SYNTAX_FUNCTIONS = new Set([
  "extract",
  "btrim",
  "ltrim",
  "rtrim",
  "substring",
  "substr",
]);

const ALLOWED_SQL_VALUE_FUNCTIONS = new Set([
  "SVFOP_CURRENT_DATE",
  "SVFOP_CURRENT_TIME",
  "SVFOP_CURRENT_TIMESTAMP",
  "SVFOP_LOCALTIME",
  "SVFOP_LOCALTIMESTAMP",
]);

const ALLOWED_SCALAR_CAST_TYPES = new Set([
  "date",
  "timestamp",
  "timestamptz",
  "numeric",
  "decimal",
  "int",
  "int2",
  "int4",
  "int8",
  "integer",
  "bigint",
  "smallint",
  "float4",
  "float8",
  "real",
  "double precision",
  "text",
  "varchar",
  "bpchar",
  "char",
  "boolean",
  "bool",
  "interval",
]);

const SYSTEM_SCHEMAS = new Set([
  "public",
  "pg_catalog",
  "information_schema",
  "pg_toast",
  "pg_temp",
  "auth",
  "pg_internal",
]);

const SAFE_EXPRESSION_NODE_KEYS = new Set([
  "RangeVar",
  "RangeSubselect",
  "JoinExpr",
  "Alias",
  "ResTarget",
  "ColumnRef",
  "A_Const",
  "A_Expr",
  "BoolExpr",
  "NullTest",
  "BooleanTest",
  "CoalesceExpr",
  "CaseExpr",
  "CaseWhen",
  "SubLink",
  "MinMaxExpr",
  "TypeCast",
  "FuncCall",
  "SQLValueFunction",
  "SortBy",
  "WindowDef",
  "A_ArrayExpr",
  "A_Indirection",
  "ArrayExpr",
  "RowExpr",
  "List",
  "Integer",
  "Float",
  "String",
  "Boolean",
  "Null",
  "A_Star",
  "BitString",
  "ParamRef",
  "NamedArgExpr",
  "GroupingSet",
]);

export interface AstValidationResult {
  ok: boolean;
  code?: SqlDiagnosticCode;
  error?: string;
  location?: number;
  referencedViews: string[];
}

function fail(
  code: SqlDiagnosticCode,
  error: string,
  location?: number,
): AstValidationResult {
  return { ok: false, code, error, location, referencedViews: [] };
}

/**
 * Checks whether unquoted SQL text contains dollar-quoted delimiters ($tag$ or $$)
 * or SQL comments (-- / /*). Single-quoted string literals are masked out safely.
 */
export function scanUnsafeLexicalConstructs(
  rawSql: string,
): { code: SqlDiagnosticCode; error: string; location: number } | null {
  let i = 0;
  while (i < rawSql.length) {
    const ch = rawSql[i]!;
    if (ch === "'") {
      i += 1;
      while (i < rawSql.length) {
        if (rawSql[i] === "'" && rawSql[i + 1] === "'") {
          i += 2;
        } else if (rawSql[i] === "'") {
          i += 1;
          break;
        } else {
          i += 1;
        }
      }
      continue;
    }
    if (ch === '"') {
      i += 1;
      while (i < rawSql.length) {
        if (rawSql[i] === '"' && rawSql[i + 1] === '"') {
          i += 2;
        } else if (rawSql[i] === '"') {
          i += 1;
          break;
        } else {
          i += 1;
        }
      }
      continue;
    }
    if (ch === "-" && rawSql[i + 1] === "-") {
      return {
        code: "FORBIDDEN_STATEMENT",
        error: "SQL comments (-- or /* */) are not permitted in Report Studio.",
        location: i,
      };
    }
    if (ch === "/" && rawSql[i + 1] === "*") {
      return {
        code: "FORBIDDEN_STATEMENT",
        error: "SQL comments (-- or /* */) are not permitted in Report Studio.",
        location: i,
      };
    }
    if (ch === "$") {
      const rest = rawSql.slice(i);
      const dollarMatch = /^\$[A-Za-z_0-9]*\$/.exec(rest);
      if (dollarMatch) {
        return {
          code: "FORBIDDEN_STATEMENT",
          error:
            "Dollar-quoted literals ($$...$$) are not permitted in Report Studio.",
          location: i,
        };
      }
    }
    i += 1;
  }
  return null;
}

type AstObj = Record<string, unknown>;

function extractStringList(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const item of arr) {
    const sval = (item as AstObj | undefined)?.String as
      { sval?: unknown } | undefined;
    if (typeof sval?.sval === "string") {
      out.push(sval.sval);
    }
  }
  return out;
}

/**
 * Strictly validates SQL against a PostgreSQL 18 AST allowlist:
 * - Single SelectStmt only
 * - Only CTEs (non-recursive) + allowlisted `reporting.rpt_*` relations
 * - Strictly allowlisted scalar, aggregate, math, date, and string functions
 * - Rejects schema-qualified RPCs, SRFs, XML functions, system catalogs, locks, and INTO
 */
export function validateReportSqlAst(
  rawSql: string,
  allowedViewsCatalog: ReportingViewSchema[],
): AstValidationResult {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    return fail("SYNTAX", "SQL query cannot be empty.", 0);
  }

  const lexIssue = scanUnsafeLexicalConstructs(trimmed);
  if (lexIssue) {
    return fail(lexIssue.code, lexIssue.error, lexIssue.location);
  }

  if (!parserLoaded || !loadedParseSync) {
    void ensureSqlParserLoaded().catch(() => undefined);
    // In browser UI live typing, skip AST parse until server validation runs;
    // server paths (validateReportSql / executeGuardedSqlReport) always await ensureSqlParserLoaded() and fail closed.
    if (typeof globalThis.window !== "undefined") {
      return { ok: true, referencedViews: [] };
    }
    return fail(
      "SYNTAX",
      "SQL AST parser is not yet initialized; await ensureSqlParserLoaded() before validating.",
      0,
    );
  }

  let parsed: { stmts?: Array<{ stmt?: AstObj; stmt_len?: number }> };
  try {
    parsed = loadedParseSync(trimmed) as {
      stmts?: Array<{ stmt?: AstObj; stmt_len?: number }>;
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Check SQL syntax.";
    const cursorPos =
      typeof (err as { cursorPosition?: unknown })?.cursorPosition === "number"
        ? (err as { cursorPosition: number }).cursorPosition
        : 0;
    return fail("SYNTAX", `Syntax error: ${msg}`, cursorPos);
  }

  const stmts = parsed.stmts ?? [];
  if (stmts.length !== 1) {
    return fail(
      "MULTI_STATEMENT",
      "Only a single SELECT statement is allowed.",
      0,
    );
  }

  const rootStmt = stmts[0]?.stmt;
  if (!rootStmt || !rootStmt.SelectStmt) {
    const stmtType = rootStmt
      ? (Object.keys(rootStmt)[0] ?? "Unknown")
      : "Empty";
    return fail(
      "FORBIDDEN_STATEMENT",
      `Statement type "${stmtType}" is not allowed; only SELECT queries are permitted.`,
      0,
    );
  }

  const allowedFullViews = new Set(
    allowedViewsCatalog.map((v) => v.viewName.toLowerCase()),
  );
  const allowedShortViews = new Set(
    allowedViewsCatalog.map((v) => v.shortName.toLowerCase()),
  );
  const referencedViewSet = new Set<string>();

  function validateFuncCall(fc: AstObj): AstValidationResult | null {
    const names = extractStringList(fc.funcname).map((n) => n.toLowerCase());
    const loc = typeof fc.location === "number" ? fc.location : undefined;
    const funcformat =
      typeof fc.funcformat === "string"
        ? fc.funcformat
        : "COERCE_EXPLICIT_CALL";

    if (names.length === 0) {
      return fail("FORBIDDEN_FUNCTION", "Invalid function call.", loc);
    }

    let fnName: string;
    if (names.length === 1) {
      fnName = names[0]!;
    } else if (
      names.length === 2 &&
      names[0] === "pg_catalog" &&
      funcformat === "COERCE_SQL_SYNTAX" &&
      ALLOWED_PG_CATALOG_SYNTAX_FUNCTIONS.has(names[1]!)
    ) {
      fnName = names[1]!;
    } else {
      const qual = names.join(".");
      if (SYSTEM_SCHEMAS.has(names[0]!) || qual.includes("pg_")) {
        return fail(
          "FORBIDDEN_SCHEMA",
          `Schema-qualified function "${qual}" is blocked for security.`,
          loc,
        );
      }
      return fail(
        "FORBIDDEN_FUNCTION",
        `Function "${qual}" is not in the Report Studio allowlist.`,
        loc,
      );
    }

    const isWindow = Boolean(fc.over);
    const allowed = isWindow
      ? ALLOWED_REPORT_WINDOW_FUNCTIONS.has(fnName)
      : ALLOWED_REPORT_AGG_FUNCTIONS.has(fnName) ||
        ALLOWED_REPORT_SCALAR_FUNCTIONS.has(fnName);

    if (!allowed) {
      return fail(
        "FORBIDDEN_FUNCTION",
        `Function "${fnName}" is not permitted in Report Studio.`,
        loc,
      );
    }

    if (Array.isArray(fc.args)) {
      for (const arg of fc.args) {
        const res = walkExpr(arg, scopeCtesActive);
        if (!res.ok) return res;
      }
    }
    if (fc.agg_filter) {
      const res = walkExpr(fc.agg_filter, scopeCtesActive);
      if (!res.ok) return res;
    }
    if (Array.isArray(fc.agg_order)) {
      for (const s of fc.agg_order) {
        const res = walkExpr(s, scopeCtesActive);
        if (!res.ok) return res;
      }
    }
    if (fc.over) {
      const res = walkWindowDef(fc.over as AstObj, scopeCtesActive);
      if (!res.ok) return res;
    }
    return null;
  }

  let scopeCtesActive = new Set<string>();

  function walkWindowDef(wd: AstObj, ctes: Set<string>): AstValidationResult {
    for (const part of (wd.partitionClause as unknown[] | undefined) ?? []) {
      const res = walkExpr(part, ctes);
      if (!res.ok) return res;
    }
    for (const ord of (wd.orderClause as unknown[] | undefined) ?? []) {
      const res = walkExpr(ord, ctes);
      if (!res.ok) return res;
    }
    if (wd.startOffset) {
      const res = walkExpr(wd.startOffset, ctes);
      if (!res.ok) return res;
    }
    if (wd.endOffset) {
      const res = walkExpr(wd.endOffset, ctes);
      if (!res.ok) return res;
    }
    return { ok: true, referencedViews: [] };
  }

  function walkExpr(node: unknown, ctes: Set<string>): AstValidationResult {
    if (node === null || node === undefined || typeof node !== "object") {
      return { ok: true, referencedViews: [] };
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        const res = walkExpr(item, ctes);
        if (!res.ok) return res;
      }
      return { ok: true, referencedViews: [] };
    }

    const obj = node as AstObj;
    const keys = Object.keys(obj);
    if (keys.length === 0) return { ok: true, referencedViews: [] };

    // Wrapped single-key AST nodes (e.g. { FuncCall: { ... } })
    if (keys.length === 1) {
      const nodeKey = keys[0]!;
      const inner = obj[nodeKey];
      if (nodeKey === "A_Const" || nodeKey === "Null" || nodeKey === "A_Star") {
        return { ok: true, referencedViews: [] };
      }
      if (!SAFE_EXPRESSION_NODE_KEYS.has(nodeKey)) {
        const loc =
          typeof (inner as AstObj | undefined)?.location === "number"
            ? ((inner as AstObj).location as number)
            : undefined;
        return fail(
          nodeKey.startsWith("Xml")
            ? "FORBIDDEN_FUNCTION"
            : "FORBIDDEN_STATEMENT",
          `SQL construct "${nodeKey}" is not allowed in Report Studio.`,
          loc,
        );
      }

      if (nodeKey === "SelectStmt") {
        return walkSelectStmt(inner as AstObj, ctes);
      }
      if (nodeKey === "RangeVar") {
        return validateRangeVar(inner as AstObj, ctes);
      }
      if (nodeKey === "RangeSubselect") {
        const sub = (inner as AstObj).subquery;
        return walkExpr(sub, ctes);
      }
      if (nodeKey === "JoinExpr") {
        const je = inner as AstObj;
        for (const child of [je.larg, je.rarg, je.quals]) {
          const res = walkExpr(child, ctes);
          if (!res.ok) return res;
        }
        return { ok: true, referencedViews: [] };
      }
      if (nodeKey === "FuncCall") {
        const prev = scopeCtesActive;
        scopeCtesActive = ctes;
        const err = validateFuncCall(inner as AstObj);
        scopeCtesActive = prev;
        if (err) return err;
        return { ok: true, referencedViews: [] };
      }
      if (nodeKey === "SQLValueFunction") {
        const svf = inner as AstObj;
        const op = typeof svf.op === "string" ? svf.op : "";
        const loc = typeof svf.location === "number" ? svf.location : undefined;
        if (!ALLOWED_SQL_VALUE_FUNCTIONS.has(op)) {
          return fail(
            "FORBIDDEN_FUNCTION",
            `SQL value function "${op}" is not allowed in Report Studio.`,
            loc,
          );
        }
        return { ok: true, referencedViews: [] };
      }
      if (nodeKey === "TypeCast") {
        const tc = inner as AstObj;
        const loc = typeof tc.location === "number" ? tc.location : undefined;
        const typeNames = extractStringList(
          (tc.typeName as AstObj | undefined)?.names,
        ).map((s) => s.toLowerCase());
        const baseType =
          typeNames.length === 2 && typeNames[0] === "pg_catalog"
            ? typeNames[1]!
            : typeNames.length === 1
              ? typeNames[0]!
              : "";
        if (!baseType || !ALLOWED_SCALAR_CAST_TYPES.has(baseType)) {
          return fail(
            "FORBIDDEN_FUNCTION",
            `Type cast to "${typeNames.join(".")}" is not allowed in Report Studio.`,
            loc,
          );
        }
        return walkExpr(tc.arg, ctes);
      }
      if (nodeKey === "A_Indirection") {
        const ind = inner as AstObj;
        const loc = typeof ind.location === "number" ? ind.location : undefined;
        const argObj = ind.arg as AstObj | undefined;
        if (argObj?.FuncCall) {
          return fail(
            "FORBIDDEN_FUNCTION",
            "Composite function dereferencing (fn().*) is not allowed in Report Studio.",
            loc,
          );
        }
        return walkExpr(ind.arg, ctes);
      }
      if (nodeKey === "ColumnRef") {
        const fields = extractStringList((inner as AstObj).fields).map((f) =>
          f.toLowerCase(),
        );
        const loc =
          typeof (inner as AstObj).location === "number"
            ? ((inner as AstObj).location as number)
            : undefined;
        if (fields.length >= 2 && SYSTEM_SCHEMAS.has(fields[0]!)) {
          return fail(
            "FORBIDDEN_SCHEMA",
            `System schema column reference "${fields.join(".")}" is not allowed.`,
            loc,
          );
        }
        return { ok: true, referencedViews: [] };
      }
      if (nodeKey === "SubLink") {
        const sl = inner as AstObj;
        for (const child of [sl.testexpr, sl.subselect]) {
          const res = walkExpr(child, ctes);
          if (!res.ok) return res;
        }
        return { ok: true, referencedViews: [] };
      }

      if (inner && typeof inner === "object") {
        return walkRawRecord(inner as AstObj, ctes);
      }
      return { ok: true, referencedViews: [] };
    }

    return walkRawRecord(obj, ctes);
  }

  function walkRawRecord(obj: AstObj, ctes: Set<string>): AstValidationResult {
    for (const [k, v] of Object.entries(obj)) {
      if (k === "location" || k === "typemod" || k === "kind") continue;
      if (v && typeof v === "object") {
        const res = walkExpr(v, ctes);
        if (!res.ok) return res;
      }
    }
    return { ok: true, referencedViews: [] };
  }

  function validateRangeVar(
    rv: AstObj,
    ctes: Set<string>,
  ): AstValidationResult {
    const schemaname =
      typeof rv.schemaname === "string" ? rv.schemaname.toLowerCase() : null;
    const relname =
      typeof rv.relname === "string" ? rv.relname.toLowerCase() : "";
    const loc = typeof rv.location === "number" ? rv.location : undefined;

    if (schemaname && SYSTEM_SCHEMAS.has(schemaname)) {
      return fail(
        "FORBIDDEN_SCHEMA",
        `Access to schema "${schemaname}" is not allowed; query reporting.rpt_* views only.`,
        loc,
      );
    }
    if (relname.startsWith("pg_")) {
      return fail(
        "FORBIDDEN_SCHEMA",
        `Access to system relation "${relname}" is not allowed.`,
        loc,
      );
    }
    if (!schemaname && ctes.has(relname)) {
      return { ok: true, referencedViews: [] };
    }
    if (schemaname && schemaname !== "reporting") {
      return fail(
        "FORBIDDEN_SCHEMA",
        `Access to schema "${schemaname}" is not allowed; query reporting.rpt_* views only.`,
        loc,
      );
    }
    const qualified = `reporting.${relname}`;
    if (schemaname === "reporting" && allowedFullViews.has(qualified)) {
      referencedViewSet.add(qualified);
      return { ok: true, referencedViews: [] };
    }
    if (!schemaname && allowedShortViews.has(relname)) {
      referencedViewSet.add(qualified);
      return { ok: true, referencedViews: [] };
    }
    return fail(
      "UNKNOWN_VIEW",
      `Table or view "${schemaname ? qualified : relname}" is not available in your active reporting catalog.`,
      loc,
    );
  }

  function walkSelectStmt(
    stmt: AstObj,
    parentCtes: Set<string>,
  ): AstValidationResult {
    const loc = typeof stmt.location === "number" ? stmt.location : undefined;
    if (stmt.intoClause) {
      return fail(
        "FORBIDDEN_STATEMENT",
        "SELECT INTO is not permitted in Report Studio.",
        loc,
      );
    }
    if (Array.isArray(stmt.lockingClause) && stmt.lockingClause.length > 0) {
      return fail(
        "FORBIDDEN_STATEMENT",
        "Row locking clauses (FOR UPDATE / FOR SHARE) are not permitted.",
        loc,
      );
    }
    if (stmt.op && stmt.op !== "SETOP_NONE") {
      const larg = walkSelectStmt((stmt.larg as AstObj) ?? {}, parentCtes);
      if (!larg.ok) return larg;
      const rarg = walkSelectStmt((stmt.rarg as AstObj) ?? {}, parentCtes);
      if (!rarg.ok) return rarg;
    }

    const localCtes = new Set(parentCtes);
    const withClause = stmt.withClause as AstObj | undefined;
    if (withClause) {
      if (withClause.recursive) {
        return fail(
          "FORBIDDEN_STATEMENT",
          "Recursive CTEs are not permitted in Report Studio.",
          loc,
        );
      }
      for (const entry of (withClause.ctes as AstObj[] | undefined) ?? []) {
        const cte = (entry.CommonTableExpr ?? entry) as AstObj;
        const cteQuery = cte.ctequery as AstObj | undefined;
        if (!cteQuery?.SelectStmt) {
          return fail(
            "FORBIDDEN_STATEMENT",
            "CTEs must only contain SELECT queries.",
            loc,
          );
        }
        const subRes = walkSelectStmt(cteQuery.SelectStmt as AstObj, localCtes);
        if (!subRes.ok) return subRes;
        if (typeof cte.ctename === "string") {
          localCtes.add(cte.ctename.toLowerCase());
        }
      }
    }

    if (Array.isArray(stmt.fromClause)) {
      for (const item of stmt.fromClause) {
        const fromObj = item as AstObj;
        if (fromObj.RangeFunction || fromObj.RangeTableFunc) {
          return fail(
            "FORBIDDEN_FUNCTION",
            "Set-returning functions and XMLTABLE in FROM clauses are not permitted.",
            loc,
          );
        }
        const res = walkExpr(item, localCtes);
        if (!res.ok) return res;
      }
    }

    for (const clause of [
      stmt.targetList,
      stmt.whereClause,
      stmt.groupClause,
      stmt.havingClause,
      stmt.windowClause,
      stmt.sortClause,
      stmt.distinctClause,
      stmt.limitCount,
      stmt.limitOffset,
      stmt.valuesLists,
    ]) {
      if (clause !== undefined && clause !== null) {
        const res = walkExpr(clause, localCtes);
        if (!res.ok) return res;
      }
    }

    return { ok: true, referencedViews: [] };
  }

  const walkResult = walkSelectStmt(
    rootStmt.SelectStmt as AstObj,
    new Set<string>(),
  );
  if (!walkResult.ok) return walkResult;

  if (referencedViewSet.size === 0) {
    return fail(
      "UNKNOWN_VIEW",
      "Query must select from at least one reporting.rpt_* view.",
      0,
    );
  }

  return {
    ok: true,
    referencedViews: Array.from(referencedViewSet),
  };
}
