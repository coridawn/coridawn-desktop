import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql } from "@indisoftpro/db";
import { setDemoCommunicationForceMock } from "../communication";
import { createReportQueries } from "../report-queries";
import { createStockValuation } from "../stock/valuation";
import { computeDemoFyWindows } from "../../../../scripts/demo/framework/clock";
import {
  DEMO_STARTER_SPEC,
  markDemoSeedCompleted,
  removeDemoCompany,
} from "../../../../scripts/demo/framework/safety";
import {
  seedStarterCompany,
  type StarterSeedResult,
} from "../../../../scripts/demo/starter/seed-starter";

const sql = createSql();
const reportQueries = createReportQueries();
const stockValuation = createStockValuation();

const AS_OF = "2026-11-21";
const SEED = 20250401;

describe("Demo Phase 7: Companion Starter Company (Sharma Tiffin & Catering)", () => {
  let result: StarterSeedResult;
  let scope: ReportScope;

  beforeAll(async () => {
    setDemoCommunicationForceMock(true);
    await removeDemoCompany(sql, DEMO_STARTER_SPEC);
    const fyWindow = computeDemoFyWindows(AS_OF);
    result = await seedStarterCompany(sql, DEMO_STARTER_SPEC, fyWindow, SEED);
    await markDemoSeedCompleted(sql, result.companyId, result.ownerUserId, {
      slug: DEMO_STARTER_SPEC.slug,
      asOf: AS_OF,
      seed: SEED,
    });
    scope = {
      companyId: result.companyId,
      userId: result.ownerUserId,
      period: {
        key: "custom",
        from: fyWindow.currentFy.startDate,
        to: AS_OF,
      },
    };
  }, 120_000);

  afterAll(async () => {
    await removeDemoCompany(sql, DEMO_STARTER_SPEC);
    await sql.end({ timeout: 5 });
  }, 60_000);

  it("provisions starter company with CPC disabled, composition GST, 15 items, 15 parties & balanced books", async () => {
    expect(result.itemCount).toBe(15);
    expect(result.partyCount).toBe(15);
    expect(result.voucherCount).toBeGreaterThanOrEqual(35);

    const compRows = await sql<
      {
        is_demo: boolean;
        cost_profit_centres_enabled: boolean;
        gst_registration_type: string;
      }[]
    >`
      SELECT is_demo, cost_profit_centres_enabled, gst_registration_type
      FROM company
      WHERE id = ${result.companyId}::uuid
    `;
    expect(compRows[0]?.is_demo).toBe(true);
    expect(compRows[0]?.cost_profit_centres_enabled).toBe(false);
    expect(compRows[0]?.gst_registration_type).toBe("composition");

    const tb = await reportQueries.getTrialBalance(scope, AS_OF);
    expect(tb.isBalanced).toBe(true);
    expect(tb.totalDebit).toBe(tb.totalCredit);

    const bs = await reportQueries.getBalanceSheet(scope, AS_OF);
    expect(bs.isBalanced).toBe(true);

    const rec = await stockValuation.reconcile(scope, { asOf: AS_OF });
    expect(rec.isBalanced).toBe(true);
    expect(rec.difference).toBe("0.00");
  });
});
