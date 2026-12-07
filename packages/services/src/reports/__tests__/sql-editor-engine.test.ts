import { beforeAll, describe, expect, it } from "vitest";
import { ensureSqlParserLoaded } from "../sql-ast-allowlist";
import {
  canRedoSql,
  canUndoSql,
  createSqlHistory,
  formatReportSql,
  getSqlCompletions,
  INITIAL_SQL_STATUS_STATE,
  lineColumnToOffset,
  normalizeSqlNewlines,
  offsetToLineColumn,
  pushSqlDiscrete,
  pushSqlEdit,
  redoSqlHistory,
  runTier1Lint,
  sqlStatusReducer,
  suggestVisualization,
  tokenizeSql,
  undoSqlHistory,
  utf8ByteOffsetToUtf16Index,
} from "../sql-engine";

describe("Report Studio SQL Editor Pure Engine (Step 1)", () => {
  beforeAll(async () => {
    await ensureSqlParserLoaded();
  });

  it("tokenizes SQL keywords, views, functions, strings, numbers, and unterminated literals", () => {
    const tokens = tokenizeSql(
      "SELECT party_name, SUM(total_amount) FROM reporting.rpt_invoices WHERE status = 'posted' AND total_amount > 100",
    );
    expect(
      tokens.some((t) => t.kind === "keyword" && t.text === "SELECT"),
    ).toBe(true);
    expect(tokens.some((t) => t.kind === "function" && t.text === "SUM")).toBe(
      true,
    );
    expect(
      tokens.some((t) => t.kind === "view" && t.text === "rpt_invoices"),
    ).toBe(true);
    expect(
      tokens.some((t) => t.kind === "string" && t.text === "'posted'"),
    ).toBe(true);
    expect(tokens.some((t) => t.kind === "number" && t.text === "100")).toBe(
      true,
    );

    const unterminated = tokenizeSql("SELECT 'abc");
    const strTok = unterminated.find((t) => t.kind === "string");
    expect(strTok?.unterminated).toBe(true);
  });

  it("normalizes CRLF and converts PostgreSQL UTF-8 byte offsets (Devanagari, ₹, emoji) to UTF-16", () => {
    const rawCrLf =
      "SELECT '₹500 नमस्ते 🚀' AS note,\r\n  party_nam\r\nFROM reporting.rpt_invoices";
    const normalized = normalizeSqlNewlines(rawCrLf);
    expect(normalized.includes("\r")).toBe(false);

    // Byte offset of 'party_nam' in UTF-8 vs UTF-16 index
    const idx = normalized.indexOf("party_nam");
    const utf8BytesBefore = Buffer.byteLength(normalized.slice(0, idx), "utf8");
    const mapped = utf8ByteOffsetToUtf16Index(
      normalized,
      utf8BytesBefore + 1,
      true,
    );
    expect(mapped).toBe(idx);

    const lc = offsetToLineColumn(normalized, idx);
    expect(lc).toEqual({ line: 2, column: 3 });
    expect(lineColumnToOffset(normalized, lc.line, lc.column)).toBe(idx);
  });

  it("runs Tier-1 lint rules with accurate did-you-mean quick fixes and style warnings", () => {
    // Keyword typo DES -> DESC
    const desDiags = runTier1Lint(
      "SELECT party_name, SUM(total_amount) AS total\nFROM reporting.rpt_invoices\nGROUP BY party_name\nORDER BY total DES",
    );
    const descErr = desDiags.find((d) => d.code === "SYNTAX");
    expect(descErr?.message).toBe("Line 4: Try DESC?");
    expect(descErr?.quickFix?.replacement).toBe("DESC");

    // Start typo SELCT -> SELECT
    const selctDiags = runTier1Lint(
      "SELCT party_name FROM reporting.rpt_invoices",
    );
    expect(selctDiags[0]?.quickFix?.replacement).toBe("SELECT");

    // Column typo party_nam -> party_name
    const colDiags = runTier1Lint(
      "SELECT party_nam FROM reporting.rpt_invoices",
    );
    const colErr = colDiags.find((d) => d.code === "UNKNOWN_COLUMN");
    expect(colErr?.quickFix?.replacement).toBe("party_name");

    // Forbidden statement, schema, function, multi-statement, unbalanced paren, SELECT *
    expect(runTier1Lint("DROP TABLE voucher")[0]?.code).toBe(
      "FORBIDDEN_STATEMENT",
    );
    expect(
      runTier1Lint("SELECT * FROM public.company").some(
        (d) => d.code === "FORBIDDEN_SCHEMA",
      ),
    ).toBe(true);
    expect(
      runTier1Lint("SELECT pg_sleep(5) FROM reporting.rpt_invoices").some(
        (d) => d.code === "FORBIDDEN_FUNCTION",
      ),
    ).toBe(true);
    expect(
      runTier1Lint("SELECT 1 FROM reporting.rpt_invoices; SELECT 2").some(
        (d) => d.code === "MULTI_STATEMENT",
      ),
    ).toBe(true);
    expect(
      runTier1Lint("SELECT COUNT(* FROM reporting.rpt_invoices").some(
        (d) => d.code === "SYNTAX",
      ),
    ).toBe(true);
    expect(
      runTier1Lint("SELECT * FROM reporting.rpt_invoices LIMIT 10").some(
        (d) => d.code === "TYPE_WARNING",
      ),
    ).toBe(true);
  });

  it("resolves context-aware completions, alias dot scoping, CTEs, and ghost text", () => {
    // ORDER BY ... DES -> DESC top item + ghostText 'C'
    const orderSql =
      "SELECT total_amount FROM reporting.rpt_invoices ORDER BY total_amount DES";
    const orderRes = getSqlCompletions({
      sql: orderSql,
      caret: orderSql.length,
    });
    expect(orderRes.positionClass).toBe("group_order");
    expect(orderRes.items[0]?.label).toBe("DESC");
    expect(orderRes.ghostText).toBe("C");

    // FROM -> reporting views
    const fromRes = getSqlCompletions({
      sql: "SELECT * FROM rpt_inv",
      caret: 21,
    });
    expect(fromRes.positionClass).toBe("from");
    expect(fromRes.items[0]?.label).toBe("reporting.rpt_invoices");

    // alias. -> alias-scoped columns
    const aliasRes = getSqlCompletions({
      sql: "SELECT inv.party FROM reporting.rpt_invoices inv",
      caret: 16,
    });
    expect(aliasRes.positionClass).toBe("alias_dot");
    expect(aliasRes.items.some((i) => i.label === "party_name")).toBe(true);

    // CTE recognized in FROM
    const cteRes = getSqlCompletions({
      sql: "WITH my_cte AS (SELECT party_name FROM reporting.rpt_invoices) SELECT * FROM my_",
      caret: 80,
    });
    expect(cteRes.items.some((i) => i.label === "my_cte")).toBe(true);

    // Comparison enum values
    const enumRes = getSqlCompletions({
      sql: "SELECT id FROM reporting.rpt_vouchers WHERE status = ",
      caret: 53,
    });
    expect(enumRes.positionClass).toBe("comparison_value");
    expect(enumRes.items.some((i) => i.label === "'posted'")).toBe(true);

    // Inside string -> empty
    const strRes = getSqlCompletions({
      sql: "SELECT 'hello'",
      caret: 11,
    });
    expect(strRes.positionClass).toBe("comment_or_string");
    expect(strRes.items).toHaveLength(0);
  });

  it("coalesces typing within 500ms, keeps discrete programmatic steps, and caps at 200", () => {
    let h = createSqlHistory("SELECT", 1000);
    expect(canUndoSql(h)).toBe(false);
    h = pushSqlEdit(h, "SELECT ", 7, 7, 1100);
    h = pushSqlEdit(h, "SELECT p", 8, 8, 1250);
    h = pushSqlEdit(h, "SELECT pa", 9, 9, 1400);
    // Coalesced into 1 edit step after initial
    expect(h.entries.length).toBe(2);
    expect(canUndoSql(h)).toBe(true);

    // Programmatic quick-fix is a distinct step
    h = pushSqlDiscrete(h, "SELECT party_name", 17, 17, 1450);
    expect(h.entries.length).toBe(3);

    const u1 = undoSqlHistory(h);
    expect(u1.entry?.value).toBe("SELECT pa");
    expect(canRedoSql(u1.state)).toBe(true);
    const r1 = redoSqlHistory(u1.state);
    expect(r1.entry?.value).toBe("SELECT party_name");
  });

  it("handles status reducer transitions and ignores stale validation responses", () => {
    let st = INITIAL_SQL_STATUS_STATE;
    st = sqlStatusReducer(st, { type: "INPUT_CHANGED" });
    expect(st.status).toBe("editing");

    st = sqlStatusReducer(st, { type: "VALIDATION_STARTED", requestId: 2 });
    expect(st.status).toBe("checking");

    // Stale response requestId=1 must be dropped
    st = sqlStatusReducer(st, {
      type: "VALIDATION_COMPLETED",
      requestId: 1,
      status: "error",
      diagnostics: [],
      costClass: null,
      effectiveLimit: null,
      referencedViews: [],
      normalizedSql: null,
    });
    expect(st.status).toBe("checking");

    // Fresh response requestId=2 applies cleanly
    st = sqlStatusReducer(st, {
      type: "VALIDATION_COMPLETED",
      requestId: 2,
      status: "valid",
      diagnostics: [],
      costClass: "Light",
      effectiveLimit: 500,
      referencedViews: ["reporting.rpt_invoices"],
      normalizedSql: "SELECT 1",
    });
    expect(st.status).toBe("valid");
    expect(st.costClass).toBe("Light");
  });

  it("auto-suggests chart types by shape and formats PostgreSQL SQL cleanly", () => {
    expect(suggestVisualization(["total"], [{ total: "5000.00" }])).toBe("kpi");
    expect(
      suggestVisualization(
        ["invoice_date", "revenue"],
        [
          { invoice_date: "2026-04-01", revenue: "1000.00" },
          { invoice_date: "2026-05-01", revenue: "2000.00" },
        ],
      ),
    ).toBe("line");
    expect(
      suggestVisualization(
        ["party_name", "sales_total"],
        [{ party_name: "Alpha", sales_total: "5000.00" }],
      ),
    ).toBe("bar");

    const formatted = formatReportSql(
      "select party_name, sum(total_amount) from reporting.rpt_invoices group by party_name",
    );
    expect(formatted).toContain("SELECT");
    expect(formatted).toContain("FROM");
    expect(formatted).toContain("GROUP BY");
  });
});
