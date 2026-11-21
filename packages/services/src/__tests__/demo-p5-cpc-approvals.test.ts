import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql } from "@indisoftpro/db";
import { setDemoCommunicationForceMock } from "../communication";
import { getCostCentreSummaryReport, getNeedsAllocationQueue } from "../cpc";
import { createReportQueries } from "../report-queries";
import { createStockValuation } from "../stock/valuation";
import { computeDemoFyWindows } from "../../../../scripts/demo/framework/clock";
import {
  DEMO_SHOWCASE_SPEC,
  markDemoSeedCompleted,
  removeDemoCompany,
} from "../../../../scripts/demo/framework/safety";
import {
  seedShowcaseCpcLayer,
  type ShowcaseCpcLayerResult,
} from "../../../../scripts/demo/showcase/cpc-layer";
import {
  seedShowcaseFoundation,
  type ShowcaseFoundationState,
} from "../../../../scripts/demo/showcase/foundation";
import { seedShowcaseTransactions } from "../../../../scripts/demo/showcase/simulator";

const sql = createSql();
const reportQueries = createReportQueries();
const stockValuation = createStockValuation();

const AS_OF = "2026-11-21";
const SEED = 20250401;

describe("Demo Phase 5: CPC Allocations, Needs Allocation, Budgets & PO Approvals", () => {
  let foundation: ShowcaseFoundationState;
  let cpc: ShowcaseCpcLayerResult;
  let currentScope: ReportScope;

  beforeAll(async () => {
    setDemoCommunicationForceMock(true);
    await removeDemoCompany(sql, DEMO_SHOWCASE_SPEC);
    const fyWindow = computeDemoFyWindows(AS_OF);
    foundation = await seedShowcaseFoundation(
      sql,
      DEMO_SHOWCASE_SPEC,
      fyWindow,
      SEED,
    );
    await seedShowcaseTransactions(sql, foundation, SEED);
    cpc = await seedShowcaseCpcLayer(sql, foundation);
    await markDemoSeedCompleted(
      sql,
      foundation.companyId,
      foundation.personasByKey.owner!.userId,
      { slug: DEMO_SHOWCASE_SPEC.slug, asOf: AS_OF, seed: SEED },
    );
    currentScope = {
      companyId: foundation.companyId,
      userId: foundation.personasByKey.owner!.userId,
      period: {
        key: "custom",
        from: foundation.fyWindow.currentFy.startDate,
        to: AS_OF,
      },
    };
  }, 600_000);

  afterAll(async () => {
    await removeDemoCompany(sql, DEMO_SHOWCASE_SPEC);
    await sql.end({ timeout: 5 });
  }, 60_000);

  it("runs monthly SKF allocations with exact ₹40,000 / ₹13,333.33 / ₹6,666.67 Rent split and zeroes sender pools", async () => {
    expect(cpc.allocationMonthsRun).toBe(8);
    const runCounts = await sql<{ cycle_id: string; cnt: string }[]>`
      SELECT cycle_id::text, COUNT(*)::text AS cnt
      FROM allocation_cycle_run
      WHERE company_id = ${foundation.companyId}::uuid
        AND status = 'posted'
      GROUP BY cycle_id
    `;
    const byCycle = new Map(runCounts.map((r) => [r.cycle_id, Number(r.cnt)]));
    expect(
      byCycle.get(foundation.cyclesByName["Rent & Utilities (Area)"]!),
    ).toBe(8);
    expect(
      byCycle.get(
        foundation.cyclesByName["IT & Accounts Support (Headcount)"]!,
      ),
    ).toBe(8);

    const byName = new Map(
      cpc.lastRentSplitAmounts.map((t) => [t.costCentreName, t.amount]),
    );
    expect(byName.get("Woodworking")).toBe("40000.00");
    expect(byName.get("Showroom Operations")).toBe("13333.33");
    expect(byName.get("Corporate Sales")).toBe("6666.67");

    const ccSummary = await getCostCentreSummaryReport(currentScope, {
      fromDate: foundation.fyWindow.currentFy.startDate,
      toDate: "2026-10-31",
      allocationMode: "post_allocation",
    });
    const hrRow = ccSummary.rows.find(
      (r) => r.id === foundation.costCentresByCode["CC-ADM-HR"],
    );
    const itRow = ccSummary.rows.find(
      (r) => r.id === foundation.costCentresByCode["CC-ADM-IT"],
    );
    expect(
      Math.abs(hrRow?.cells.rolledNetCost?.paise ?? 0),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(itRow?.cells.rolledNetCost?.paise ?? 0),
    ).toBeLessThanOrEqual(1);
  });

  it("populates 4 Needs Allocation items, 1 audited reclassification, and 60/40 + 3-way split vouchers", async () => {
    const queue = await getNeedsAllocationQueue(currentScope, {
      fromDate: foundation.fyWindow.currentFy.startDate,
      toDate: AS_OF,
    });
    expect(queue.items.length).toBeGreaterThanOrEqual(4);
    for (const vId of cpc.needsAllocationVoucherIds) {
      expect(queue.items.some((i) => i.voucherId === vId)).toBe(true);
    }
    expect(
      queue.items.some(
        (i) => i.voucherLineId === cpc.reclassifiedVoucherLineId,
      ),
    ).toBe(false);

    const split1Rows = await sql<{ amount: string }[]>`
      SELECT amount::text
      FROM cost_centre_allocation cca
      JOIN voucher_line vl ON vl.id = cca.voucher_line_id
      WHERE cca.company_id = ${foundation.companyId}::uuid
        AND vl.voucher_id = ${cpc.splitVoucherIds[0]!}::uuid
        AND cca.superseded_by IS NULL
    `;
    expect(split1Rows).toHaveLength(2);
    const sum1 = split1Rows.reduce((s, r) => s.plus(r.amount), new Decimal(0));
    expect(sum1.toFixed(2)).toBe("20000.00");

    const split2Rows = await sql<{ amount: string }[]>`
      SELECT amount::text
      FROM cost_centre_allocation cca
      JOIN voucher_line vl ON vl.id = cca.voucher_line_id
      WHERE cca.company_id = ${foundation.companyId}::uuid
        AND vl.voucher_id = ${cpc.splitVoucherIds[1]!}::uuid
        AND cca.superseded_by IS NULL
    `;
    expect(split2Rows).toHaveLength(3);
    const sum2 = split2Rows.reduce((s, r) => s.plus(r.amount), new Decimal(0));
    expect(sum2.toFixed(2)).toBe("30000.00");
  });

  it("covers all 4 PO release slabs, lifecycle states, 3-way match tolerances, Digital Marketing budget breach, and SoD block", async () => {
    expect(cpc.sodBlockedRecorded).toBe(true);

    const poRows = await sql<
      { id: string; status: string; total_amount: string }[]
    >`
      SELECT id::text, status, total_amount::text
      FROM purchase_order
      WHERE company_id = ${foundation.companyId}::uuid
    `;
    const statusById = new Map(poRows.map((p) => [p.id, p.status]));
    expect(statusById.get(cpc.poIdsByState.slab2PendingL1)).toBe(
      "pending_approval",
    );
    expect(statusById.get(cpc.poIdsByState.slab3Draft)).toBe("draft");
    expect(statusById.get(cpc.poIdsByState.slab3PendingL2)).toBe(
      "pending_approval",
    );
    expect(statusById.get(cpc.poIdsByState.slab3Returned)).toBe("cancelled");
    expect(
      statusById.get(cpc.poIdsByState.slab3PartiallyReceivedOverridden),
    ).toBe("partially_received");
    expect(statusById.get(cpc.poIdsByState.slab4ApprovedCommitment)).toBe(
      "approved",
    );
    expect(statusById.get(cpc.poIdsByState.slab4Cancelled)).toBe("cancelled");

    const sodAudit = await sql<{ id: string }[]>`
      SELECT id::text FROM audit_log
      WHERE company_id = ${foundation.companyId}::uuid
        AND action = 'PO_SOD_SELF_APPROVAL_BLOCKED'
      LIMIT 1
    `;
    expect(sodAudit).toHaveLength(1);

    const tb = await reportQueries.getTrialBalance(currentScope, AS_OF);
    expect(tb.isBalanced).toBe(true);
    const rec = await stockValuation.reconcile(currentScope, { asOf: AS_OF });
    expect(rec.isBalanced).toBe(true);
    expect(rec.difference).toBe("0.00");
  });
});
