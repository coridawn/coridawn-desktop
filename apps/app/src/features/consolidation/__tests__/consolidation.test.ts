import { describe, expect, it } from "vitest";
import { buildIntercompanyEliminations } from "../elimination";
import { buildConsolidatedStatements } from "../consolidated-reports";

describe("multi-entity consolidation & IC eliminations", () => {
  it("drafts balanced inter-company eliminations and consolidates TB, P&L, and BS", () => {
    const elims = buildIntercompanyEliminations(
      "2026-03-31",
      [
        {
          pairId: "ic-ar-ap-1",
          category: "intercompany_ar_ap",
          fromEntityId: "ent-mh",
          toEntityId: "ent-ka",
          fromAccountCode: "IC_AR",
          fromAmount: "50000.00",
          toAccountCode: "IC_AP",
          toAmount: "50000.00",
        },
        {
          pairId: "ic-sales-1",
          category: "intercompany_sales_purchase",
          fromEntityId: "ent-mh",
          toEntityId: "ent-ka",
          fromAccountCode: "IC_SALES",
          fromAmount: "100000.00",
          toAccountCode: "IC_PURCHASE",
          toAmount: "100000.00",
        },
      ],
      [
        {
          itemLabel: "Batch-A Inventory",
          sellerEntityId: "ent-mh",
          buyerEntityId: "ent-ka",
          closingInventoryValueAtTransferPrice: "20000.00",
          sellerGrossMarginPct: "25", // unrealized profit = 5000
          cogsAccountCode: "COGS",
          inventoryAccountCode: "INV",
        },
      ],
    );

    expect(elims.mismatches).toEqual([]);
    expect(elims.drafts).toHaveLength(3);
    expect(
      elims.drafts.every((d) => d.status === "draft" && d.isBalanced),
    ).toBe(true);
    expect(elims.totalEliminatedAmount).toBe("155000.00");

    const consolidated = buildConsolidatedStatements(
      "2026-03-31",
      [
        {
          entityId: "ent-mh",
          entityName: "Coridawn MH",
          gstin: "27SYNTH0000A1Z5",
          lines: [
            {
              accountCode: "CASH",
              accountName: "Cash",
              classification: "asset",
              debitBalance: "200000.00",
              creditBalance: "0.00",
            },
            {
              accountCode: "IC_AR",
              accountName: "IC Receivable",
              classification: "asset",
              debitBalance: "50000.00",
              creditBalance: "0.00",
            },
            {
              accountCode: "EQUITY",
              accountName: "Share Capital",
              classification: "equity",
              debitBalance: "0.00",
              creditBalance: "150000.00",
            },
            {
              accountCode: "IC_SALES",
              accountName: "IC Sales",
              classification: "revenue",
              debitBalance: "0.00",
              creditBalance: "100000.00",
            },
          ],
        },
        {
          entityId: "ent-ka",
          entityName: "Coridawn KA",
          gstin: "29SYNTH0000B1Z4",
          lines: [
            {
              accountCode: "INV",
              accountName: "Inventory",
              classification: "asset",
              debitBalance: "20000.00",
              creditBalance: "0.00",
            },
            {
              accountCode: "SALES",
              accountName: "External Sales",
              classification: "revenue",
              debitBalance: "0.00",
              creditBalance: "70000.00",
            },
            {
              accountCode: "COGS",
              accountName: "COGS",
              classification: "cogs",
              debitBalance: "100000.00",
              creditBalance: "0.00",
            },
            {
              accountCode: "IC_PURCHASE",
              accountName: "IC Purchase",
              classification: "cogs",
              debitBalance: "100000.00",
              creditBalance: "0.00",
            },
            {
              accountCode: "IC_AP",
              accountName: "IC Payable",
              classification: "liability",
              debitBalance: "0.00",
              creditBalance: "50000.00",
            },
            {
              accountCode: "EQUITY",
              accountName: "Share Capital",
              classification: "equity",
              debitBalance: "0.00",
              creditBalance: "100000.00",
            },
          ],
        },
      ],
      elims.drafts,
    );

    expect(consolidated.trialBalance.isBalanced).toBe(true);
    expect(consolidated.balanceSheet.isBalanced).toBe(true);
    // IC Sales eliminated; only external sales of 70,000 remain
    expect(consolidated.profitAndLoss.revenue).toBe("70000.00");
    // COGS = 100k + 100k (IC_PURCHASE) - 100k (elim) + 5k (unrealized profit) = 105k
    expect(consolidated.profitAndLoss.cogs).toBe("105000.00");
    expect(consolidated.profitAndLoss.netProfit).toBe("-35000.00");
    // Assets = 200k cash + 15k inventory (20k - 5k unrealized) + 0 IC_AR = 215k
    expect(consolidated.balanceSheet.totalAssets).toBe("215000.00");
  });

  it("surfaces mismatch alert when inter-company balances are asymmetric", () => {
    const res = buildIntercompanyEliminations("2026-03-31", [
      {
        pairId: "ic-mismatch",
        category: "intercompany_ar_ap",
        fromEntityId: "ent-a",
        toEntityId: "ent-b",
        fromAccountCode: "IC_AR",
        fromAmount: "50000.00",
        toAccountCode: "IC_AP",
        toAmount: "45000.00",
      },
    ]);

    expect(res.mismatches).toHaveLength(1);
    expect(res.mismatches[0]?.difference).toBe("5000.00");
    expect(res.totalEliminatedAmount).toBe("45000.00");
  });
});
