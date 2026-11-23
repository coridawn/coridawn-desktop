import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { setDemoCommunicationForceMock } from "../communication";
import { getUserAllowedCentreScope } from "../cpc";
import { getPoReleaseStrategy } from "../procurement/release-strategy";
import { createReportQueries } from "../report-queries";
import { createStockValuation } from "../stock/valuation";
import { computeDemoFyWindows } from "../../../../scripts/demo/framework/clock";
import {
  DEMO_SHOWCASE_SPEC,
  markDemoSeedCompleted,
  removeDemoCompany,
} from "../../../../scripts/demo/framework/safety";
import {
  seedShowcaseFoundation,
  type ShowcaseFoundationState,
} from "../../../../scripts/demo/showcase/foundation";

const sql = createSql();
const reportQueries = createReportQueries();
const stockValuation = createStockValuation();

const AS_OF = "2026-11-21";
const SEED = 20250401;

describe("Demo Phase 3: Showcase Foundation & Opening Balance Sheet", () => {
  let state: ShowcaseFoundationState;
  let priorOpeningScope: ReportScope;

  beforeAll(async () => {
    setDemoCommunicationForceMock(true);
    await removeDemoCompany(sql, DEMO_SHOWCASE_SPEC);
    const fyWindow = computeDemoFyWindows(AS_OF);
    state = await seedShowcaseFoundation(
      sql,
      DEMO_SHOWCASE_SPEC,
      fyWindow,
      SEED,
    );
    await markDemoSeedCompleted(
      sql,
      state.companyId,
      state.personasByKey.owner!.userId,
      { slug: DEMO_SHOWCASE_SPEC.slug, asOf: AS_OF, seed: SEED },
    );
    priorOpeningScope = {
      companyId: state.companyId,
      userId: state.personasByKey.owner!.userId,
      period: {
        key: "custom",
        from: state.fyWindow.priorFy.startDate,
        to: state.fyWindow.priorFy.startDate,
      },
    };
  }, 240_000);

  afterAll(async () => {
    await removeDemoCompany(sql, DEMO_SHOWCASE_SPEC);
    await sql.end({ timeout: 5 });
  }, 120_000);

  it("provisions balanced opening Trial Balance & ₹97,80,000.00 Balance Sheet", async () => {
    const asOfOpening = state.fyWindow.priorFy.startDate;
    const tb = await reportQueries.getTrialBalance(
      priorOpeningScope,
      asOfOpening,
    );
    expect(tb.isBalanced).toBe(true);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(Number(tb.totalDebit)).toBeGreaterThan(0);

    const bs = await reportQueries.getBalanceSheet(
      priorOpeningScope,
      asOfOpening,
    );
    expect(bs.isBalanced).toBe(true);
    expect(bs.totalAssets).toBe("9780000.00");
    expect(bs.totalLiabilities).toBe("9780000.00");

    // Verify `Stock opening` nets to ₹0.00 after the opening offset
    const stockOpeningRow = tb.rows.find(
      (r) => r.accountName === "Stock opening",
    );
    if (stockOpeningRow) {
      expect(stockOpeningRow.closingDr).toBe("0.00");
      expect(stockOpeningRow.closingCr).toBe("0.00");
    }
  });

  it("reconciles ₹26,10,000.00 opening Stock Valuation with Stock-in-hand ledger", async () => {
    const rec = await stockValuation.reconcile(priorOpeningScope, {
      asOf: state.fyWindow.priorFy.startDate,
    });
    expect(rec.stockValue).toBe("2610000.00");
    expect(rec.ledgerBalance).toBe("2610000.00");
    expect(rec.difference).toBe("0.00");
    expect(rec.isBalanced).toBe(true);
  });

  it("matches opening Receivables (₹14,62,000 across 5 debtors / 7 bills) and Payables (₹9,40,000 across 5 creditors / 5 bills)", async () => {
    const asOfOpening = state.fyWindow.priorFy.startDate;
    const ar = await reportQueries.getReceivables(
      priorOpeningScope,
      asOfOpening,
    );
    expect(ar.total).toBe("1462000.00");
    expect(ar.rows.filter((r) => Number(r.totalDue) > 0)).toHaveLength(5);

    const ap = await reportQueries.getPayables(priorOpeningScope, asOfOpening);
    expect(ap.total).toBe("940000.00");
    expect(ap.rows.filter((r) => Number(r.totalDue) > 0)).toHaveLength(5);

    const billCounts = await sql<{ side: string; cnt: string }[]>`
      SELECT balance_type AS side, COUNT(*)::text AS cnt
      FROM account_opening_bill
      WHERE company_id = ${state.companyId}::uuid
      GROUP BY balance_type
    `;
    const drBills = Number(billCounts.find((r) => r.side === "Dr")?.cnt ?? 0);
    const crBills = Number(billCounts.find((r) => r.side === "Cr")?.cnt ?? 0);
    expect(drBills).toBe(7);
    expect(crBills).toBe(5);
  });

  it("enforces Devendra Sharma (prod_head) cost-centre scope to Production subtree only", async () => {
    expect(Object.keys(state.personasByKey)).toHaveLength(8);

    const memRows = await sql<{ cnt: string }[]>`
      SELECT COUNT(*)::text AS cnt
      FROM membership
      WHERE company_id = ${state.companyId}::uuid
        AND is_active = true
    `;
    expect(Number(memRows[0]!.cnt)).toBe(8);

    await withTenantTx(
      sql,
      state.companyId,
      state.personasByKey.prod_head!.userId,
      async (tx) => {
        const access = await getUserAllowedCentreScope(
          tx,
          state.companyId,
          state.personasByKey.prod_head!.userId,
          "cost_centre",
          "view",
        );
        expect(access.restricted).toBe(true);
        expect(access.allowedIds.size).toBe(11);
        for (const id of access.allowedIds) {
          const matchedCode = Object.entries(state.costCentresByCode).find(
            ([, cid]) => cid === id,
          )?.[0];
          expect(matchedCode?.startsWith("CC-PROD")).toBe(true);
        }
      },
    );
  });

  it("verifies master counts, party ledger invariants, CPC entities, and 4-slab PO release strategy", async () => {
    expect(Object.keys(state.godownsByKey)).toHaveLength(5);
    expect(Object.keys(state.stockGroupsByKey)).toHaveLength(10);
    expect(Object.keys(state.itemsBySku)).toHaveLength(123);

    const allItems = Object.values(state.itemsBySku);
    expect(allItems.filter((i) => i.isSerialWise)).toHaveLength(2);
    expect(allItems.filter((i) => i.isBatchWise)).toHaveLength(2);
    expect(allItems.filter((i) => i.itemType === "service")).toHaveLength(6);

    const bomRows = await sql<{ distinct_items: string }[]>`
      SELECT COUNT(DISTINCT parent_item_id)::text AS distinct_items
      FROM item_bom_line
      WHERE company_id = ${state.companyId}::uuid
    `;
    expect(Number(bomRows[0]!.distinct_items)).toBeGreaterThanOrEqual(5);

    const parties = Object.values(state.partiesByKey);
    expect(parties.filter((p) => p.side === "debtor")).toHaveLength(45);
    expect(parties.filter((p) => p.side === "creditor")).toHaveLength(20);

    // Zero non-party ledgers flagged is_party = true
    const badPartyLedgers = await sql<{ name: string }[]>`
      SELECT a.name
      FROM account a
      JOIN account_group g ON g.id = a.account_group_id
      WHERE a.company_id = ${state.companyId}::uuid
        AND a.is_party = true
        AND (g.reserved_key IS NULL OR g.reserved_key NOT IN ('sundry_debtors', 'sundry_creditors'))
    `;
    expect(badPartyLedgers).toHaveLength(0);

    // 12 custom + 1 Unassigned system profit centre; 26 dept + 5 project cost centres
    expect(Object.keys(state.profitCentresByCode)).toHaveLength(13);
    expect(Object.keys(state.costCentresByCode)).toHaveLength(31);
    expect(Object.keys(state.skfsByCode)).toHaveLength(4);
    expect(Object.keys(state.cyclesByName)).toHaveLength(2);
    expect(Object.keys(state.budgetsByKey)).toHaveLength(3);

    const poStrategy = await getPoReleaseStrategy(state.scope);
    expect(poStrategy.isActive).toBe(true);
    expect(poStrategy.allowSelfApproval).toBe(false);
    expect(poStrategy.slabs).toHaveLength(4);
  });

  it("rebuilds idempotently with identical deterministic business output and removes cleanly", async () => {
    const second = await seedShowcaseFoundation(
      sql,
      DEMO_SHOWCASE_SPEC,
      computeDemoFyWindows(AS_OF),
      SEED,
    );
    await markDemoSeedCompleted(
      sql,
      second.companyId,
      second.personasByKey.owner!.userId,
      { slug: DEMO_SHOWCASE_SPEC.slug, asOf: AS_OF, seed: SEED },
    );

    expect(second.companyId).toBe(state.companyId);
    expect(second.personasByKey.owner!.userId).toBe(
      state.personasByKey.owner!.userId,
    );
    expect(Object.keys(second.itemsBySku)).toHaveLength(123);

    const bsAfterRebuild = await reportQueries.getBalanceSheet(
      priorOpeningScope,
      second.fyWindow.priorFy.startDate,
    );
    expect(bsAfterRebuild.totalAssets).toBe("9780000.00");
    expect(bsAfterRebuild.isBalanced).toBe(true);

    // Clean remove leaves zero demo company/user rows
    const removed = await removeDemoCompany(sql, DEMO_SHOWCASE_SPEC);
    expect(removed.removedCompanyIds).toEqual([state.companyId]);
    expect(removed.removedUserCount).toBe(8);

    const remainingCompanies = await sql<{ cnt: string }[]>`
      SELECT COUNT(*)::text AS cnt
      FROM company
      WHERE id = ${state.companyId}::uuid
    `;
    const remainingUsers = await sql<{ cnt: string }[]>`
      SELECT COUNT(*)::text AS cnt
      FROM "user"
      WHERE LOWER(email) LIKE ${`%@${DEMO_SHOWCASE_SPEC.emailDomain}`}
    `;
    expect(Number(remainingCompanies[0]!.cnt)).toBe(0);
    expect(Number(remainingUsers[0]!.cnt)).toBe(0);
  }, 120_000);
});
