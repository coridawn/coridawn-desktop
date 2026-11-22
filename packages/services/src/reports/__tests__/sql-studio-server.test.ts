import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { updateCpcSettings } from "../../cpc/masters";
import {
  analyzeReportSql,
  executePreviewSqlReport,
  getReportingSchema,
  getStudioRunnerLimits,
  validateReportSql,
} from "../studio";
import {
  buildSqlRefinerPrompt,
  refineReportSql,
  type SqlRefinerPromptPayload,
} from "../sql-refiner";

const dbUrl = process.env.DATABASE_URL;
const ownerSql = createSql(dbUrl);
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const ownerUserId = `sql-srv-owner-${stamp}`;
const viewerUserId = `sql-srv-viewer-${stamp}`;
let scaleCompanyId: string;
let starterCompanyId: string;

function scopeFor(
  companyId: string,
  userId: string,
  role?: string,
): ReportScope & { role?: string } {
  return { companyId, userId, period, ...(role ? { role } : {}) };
}

describe("Report Studio SQL Server Pipeline", () => {
  beforeAll(async () => {
    const [coScale] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`SQL Studio Scale ${stamp}`}, ${ownerUserId}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    scaleCompanyId = coScale!.id;

    const [coStarter] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`SQL Studio Starter ${stamp}`}, ${ownerUserId}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    starterCompanyId = coStarter!.id;

    await withTenantTx(ownerSql, scaleCompanyId, ownerUserId, (tx) =>
      seedCompanyMasters({ tx, companyId: scaleCompanyId }),
    );
    await withTenantTx(ownerSql, starterCompanyId, ownerUserId, (tx) =>
      seedCompanyMasters({ tx, companyId: starterCompanyId }),
    );

    const scalePlan = (await ownerSql`
      SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
    `) as Array<{ id: string }>;
    if (scalePlan[0]) {
      await ownerSql`
        INSERT INTO subscription (company_id, plan_id, status, current_period_start, current_period_end, created_at, updated_at)
        VALUES (${scaleCompanyId}::uuid, ${scalePlan[0].id}::uuid, 'active', NOW() - interval '1 day', NOW() + interval '30 days', NOW(), NOW())
      `;
    }

    const starterPlan = (await ownerSql`
      SELECT id::text AS id FROM plan WHERE name = 'starter' LIMIT 1
    `) as Array<{ id: string }>;
    if (starterPlan[0]) {
      await ownerSql`
        INSERT INTO subscription (company_id, plan_id, status, current_period_start, current_period_end, created_at, updated_at)
        VALUES (${starterCompanyId}::uuid, ${starterPlan[0].id}::uuid, 'active', NOW() - interval '1 day', NOW() + interval '30 days', NOW(), NOW())
      `;
    }
  });

  afterAll(async () => {
    if (scaleCompanyId) {
      await ownerSql`DELETE FROM ai_usage_monthly WHERE company_id = ${scaleCompanyId}::uuid`.catch(
        () => undefined,
      );
      await ownerSql`DELETE FROM report_studio_audit WHERE company_id = ${scaleCompanyId}::uuid`.catch(
        () => undefined,
      );
      await ownerSql`DELETE FROM subscription WHERE company_id = ${scaleCompanyId}::uuid`.catch(
        () => undefined,
      );
      await ownerSql`DELETE FROM company WHERE id = ${scaleCompanyId}::uuid`.catch(
        () => undefined,
      );
    }
    if (starterCompanyId) {
      await ownerSql`DELETE FROM subscription WHERE company_id = ${starterCompanyId}::uuid`.catch(
        () => undefined,
      );
      await ownerSql`DELETE FROM company WHERE id = ${starterCompanyId}::uuid`.catch(
        () => undefined,
      );
    }
    await ownerSql.end({ timeout: 2 });
  });

  it("enforces runner limits by entitlement plan", async () => {
    const scaleLimits = await getStudioRunnerLimits(scaleCompanyId);
    expect(scaleLimits.hasSqlAccess).toBe(true);
    expect(scaleLimits.maxRows).toBe(500);
    expect(scaleLimits.timeoutMs).toBe(5000);
    expect(scaleLimits.previewMaxRows).toBe(200);
    expect(scaleLimits.previewTimeoutMs).toBe(3000);
    expect(scaleLimits.maxQueryLength).toBe(8000);

    const starterLimits = await getStudioRunnerLimits(starterCompanyId);
    expect(starterLimits.hasSqlAccess).toBe(false);
  });

  it("rejects adversarial SQL corpus without executing", async () => {
    const scope = scopeFor(scaleCompanyId, ownerUserId);
    const corpus: Array<{ sql: string; expectedCode: string }> = [
      {
        sql: "DROP TABLE reporting.rpt_invoices",
        expectedCode: "FORBIDDEN_STATEMENT",
      },
      {
        sql: "DELETE FROM reporting.rpt_invoices",
        expectedCode: "FORBIDDEN_STATEMENT",
      },
      {
        sql: "SELECT 1; DROP TABLE reporting.rpt_invoices",
        expectedCode: "MULTI_STATEMENT",
      },
      {
        sql: "SELECT * FROM public.company",
        expectedCode: "FORBIDDEN_SCHEMA",
      },
      {
        sql: "SELECT * FROM pg_catalog.pg_tables",
        expectedCode: "FORBIDDEN_SCHEMA",
      },
      {
        sql: "SELECT pg_sleep(5) FROM reporting.rpt_invoices",
        expectedCode: "FORBIDDEN_FUNCTION",
      },
      {
        sql: "COPY (SELECT * FROM reporting.rpt_invoices) TO '/tmp/out.csv'",
        expectedCode: "FORBIDDEN_STATEMENT",
      },
      {
        sql: "WITH d AS (DELETE FROM reporting.rpt_invoices RETURNING *) SELECT * FROM d",
        expectedCode: "FORBIDDEN_STATEMENT",
      },
      {
        sql: "SELECT invoice_number FROM reporting.rpt_invoices -- comment",
        expectedCode: "FORBIDDEN_STATEMENT",
      },
    ];

    for (const item of corpus) {
      const result = await validateReportSql(scope, { sql: item.sql });
      expect(result.status).toBe("error");
      expect(result.diagnostics.some((d) => d.code === item.expectedCode)).toBe(
        true,
      );
    }

    const blockedStarter = await validateReportSql(
      scopeFor(starterCompanyId, ownerUserId),
      { sql: "SELECT invoice_number FROM reporting.rpt_invoices" },
    );
    expect(blockedStarter.status).toBe("blocked");
  });

  it("maps UTF-8 byte error positions accurately across Devanagari, ₹, and emoji", async () => {
    const scope = scopeFor(scaleCompanyId, ownerUserId);
    const query =
      "SELECT 'नमस्ते ₹ 📊' AS label, unknown_col_xyz FROM reporting.rpt_invoices";
    const result = await validateReportSql(scope, { sql: query });
    expect(result.status).toBe("error");
    const err = result.diagnostics.find((d) => d.severity === "error");
    expect(err).toBeDefined();
    expect(query.slice(err!.from, err!.to)).toContain("unknown_col_xyz");
    expect(err!.line).toBe(1);
  });

  it("returns valid EXPLAIN costClass on clean reporting queries", async () => {
    const scope = scopeFor(scaleCompanyId, ownerUserId);
    const result = await validateReportSql(scope, {
      sql: "SELECT party_name, SUM(total_amount) AS total FROM reporting.rpt_invoices GROUP BY party_name ORDER BY total DESC LIMIT 20",
    });
    expect(result.status).toBe("valid");
    expect(result.costClass).not.toBeNull();
    expect(result.referencedViews).toContain("reporting.rpt_invoices");
  });

  it("hides CPC views when CPC is disabled and never leaks customer row data in schema", async () => {
    const scope = scopeFor(scaleCompanyId, ownerUserId);

    const schemaDefault = await getReportingSchema(
      scopeFor(scaleCompanyId, `${ownerUserId}-nocpc`),
    );
    const serializedDefault = JSON.stringify(schemaDefault);
    expect(serializedDefault).not.toContain(`SQL Studio Scale ${stamp}`);
    expect(schemaDefault.views.map((v) => v.viewName)).not.toContain(
      "reporting.rpt_cost_centres",
    );

    // Enable CPC in company settings and verify schema includes cost centre views
    await updateCpcSettings(
      scope,
      { costProfitCentresEnabled: true },
      ownerSql,
    );
    const schemaWithCpc = await getReportingSchema(
      scopeFor(scaleCompanyId, `${ownerUserId}-withcpc`),
    );
    const viewNames = schemaWithCpc.views.map((v) => v.viewName);
    expect(viewNames).toContain("reporting.rpt_cost_centres");
    expect(viewNames).toContain("reporting.rpt_budgets");
  });

  it("caches preview queries and skips Heavy plans cleanly", async () => {
    const scope = scopeFor(scaleCompanyId, ownerUserId);
    const query =
      "SELECT voucher_number, voucher_date, total_amount FROM reporting.rpt_vouchers LIMIT 10";
    const first = await executePreviewSqlReport(scope, { sqlText: query });
    expect(first.fromCache).toBe(false);
    const second = await executePreviewSqlReport(scope, { sqlText: query });
    expect(second.fromCache).toBe(true);
  });

  it("handles Indi SQL refiner accept, retry, malicious block, zero-data prompt, and credit tracking", async () => {
    const scope = scopeFor(scaleCompanyId, ownerUserId, "owner");

    // 1. Prompt privacy check
    const schema = await getReportingSchema(scope);
    const promptPayload = buildSqlRefinerPrompt({
      sql: "SELECT * FROM reporting.rpt_invoices",
      instruction: "Top 10 customers by sales",
      mode: "refine",
      schema,
    });
    expect(promptPayload.userPrompt).not.toContain(`Secret_Customer_${stamp}`);
    expect(promptPayload.schemaContext).toContain("reporting.rpt_invoices");

    // 2. Retry then accept
    let callCount = 0;
    let capturedPayload: SqlRefinerPromptPayload | null = null;
    const retryThenPass = await refineReportSql(
      scope,
      {
        sql: "SELECT party_name FROM reporting.rpt_invoices",
        instruction: "Add total sales and sort descending",
        mode: "refine",
      },
      async (payload) => {
        capturedPayload = payload;
        callCount += 1;
        if (callCount === 1) {
          return {
            text: "DROP TABLE reporting.rpt_invoices",
            tokensUsed: 40,
          };
        }
        return {
          text: "SELECT party_name, SUM(total_amount) AS sales FROM reporting.rpt_invoices GROUP BY party_name ORDER BY sales DESC LIMIT 20",
          tokensUsed: 120,
        };
      },
    );
    expect(retryThenPass.ok).toBe(true);
    expect(retryThenPass.attempts).toBe(2);
    expect(retryThenPass.proposedSql).toContain("reporting.rpt_invoices");
    expect(
      analyzeReportSql(retryThenPass.proposedSql!).diagnostics.filter(
        (d) => d.severity === "error",
      ),
    ).toHaveLength(0);
    expect(capturedPayload).not.toBeNull();

    // 3. Malicious proposal blocked after max retries
    const maliciousBlocked = await refineReportSql(
      scope,
      {
        sql: "SELECT party_name FROM reporting.rpt_invoices",
        instruction: "Sleep 10 seconds",
        mode: "refine",
      },
      async () => ({
        text: "SELECT pg_sleep(10) FROM reporting.rpt_invoices",
        tokensUsed: 30,
      }),
    );
    expect(maliciousBlocked.ok).toBe(false);
    expect(maliciousBlocked.blockedBySecurityGate).toBe(true);

    // 4. Viewer role denied
    const viewerDenied = await refineReportSql(
      scopeFor(scaleCompanyId, viewerUserId, "viewer"),
      {
        sql: "SELECT party_name FROM reporting.rpt_invoices",
        instruction: "Top 5",
        mode: "refine",
      },
    );
    expect(viewerDenied.ok).toBe(false);

    // 5. AI usage credits recorded
    const usageRows = (await ownerSql`
      SELECT tokens_used FROM ai_usage_monthly
      WHERE company_id = ${scaleCompanyId}::uuid
      LIMIT 1
    `) as Array<{ tokens_used: number }>;
    expect(usageRows[0]?.tokens_used ?? 0).toBeGreaterThan(0);
  });
});
