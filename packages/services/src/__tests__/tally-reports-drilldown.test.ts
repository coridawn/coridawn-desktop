import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@coridawn/contracts";
import type { AccountGroupRow } from "../accounts";
import { buildCoaTreeWithRollups } from "../reports/coa-tree";
import {
  buildAprMarMonths,
  buildGroupBreadcrumb,
  buildHierarchicalBalanceSheetFromTree,
  buildRatioAnalysisFromFigures,
  buildTradingAndProfitLossFromTree,
} from "../reports/tally-reports";

describe("Workstream 5 — TallyPrime Reports & Multi-Level Grandchildren Drill-Down", () => {
  const sampleGroups: AccountGroupRow[] = [
    {
      id: "g-ca",
      name: "Current Assets",
      code: "CA",
      reservedKey: "current_assets",
      nature: "asset",
      parentId: null,
      path: "/CA",
      isPredefined: true,
      archivedAt: null,
      sortOrder: 1,
      ledgers: [],
    },
    {
      id: "g-sd",
      name: "Sundry Debtors",
      code: "SD",
      reservedKey: "sundry_debtors",
      nature: "asset",
      parentId: "g-ca",
      path: "/CA/SD",
      isPredefined: true,
      archivedAt: null,
      sortOrder: 1,
      ledgers: [],
    },
    {
      id: "g-north",
      name: "North Zone Debtors",
      code: "SD_N",
      reservedKey: null,
      nature: "asset",
      parentId: "g-sd",
      path: "/CA/SD/SD_N",
      isPredefined: false,
      archivedAt: null,
      sortOrder: 1,
      ledgers: [
        {
          id: "acc-acme",
          name: "Acme Corp",
          code: "ACME",
          groupId: "g-north",
          isArchived: false,
        } as AccountGroupRow["ledgers"][number],
      ],
    },
    {
      id: "g-cap",
      name: "Capital Account",
      code: "CAP",
      reservedKey: "capital_account",
      nature: "equity",
      parentId: null,
      path: "/CAP",
      isPredefined: true,
      archivedAt: null,
      sortOrder: 1,
      ledgers: [
        {
          id: "acc-cap",
          name: "Owner Capital",
          code: "CAP01",
          groupId: "g-cap",
          isArchived: false,
        } as AccountGroupRow["ledgers"][number],
      ],
    },
    {
      id: "g-sales",
      name: "Sales Accounts",
      code: "SALES",
      reservedKey: "sales_accounts",
      nature: "income",
      parentId: null,
      path: "/SALES",
      isPredefined: true,
      archivedAt: null,
      sortOrder: 1,
      ledgers: [
        {
          id: "acc-sales",
          name: "Sales Account",
          code: "SAL01",
          groupId: "g-sales",
          isArchived: false,
        } as AccountGroupRow["ledgers"][number],
      ],
    },
    {
      id: "g-pur",
      name: "Purchase Accounts",
      code: "PUR",
      reservedKey: "purchase_accounts",
      nature: "expense",
      parentId: null,
      path: "/PUR",
      isPredefined: true,
      archivedAt: null,
      sortOrder: 1,
      ledgers: [
        {
          id: "acc-pur",
          name: "Purchase Account",
          code: "PUR01",
          groupId: "g-pur",
          isArchived: false,
        } as AccountGroupRow["ledgers"][number],
      ],
    },
    {
      id: "g-ind",
      name: "Indirect Expenses",
      code: "IND_EXP",
      reservedKey: "indirect_expenses",
      nature: "expense",
      parentId: null,
      path: "/IND_EXP",
      isPredefined: true,
      archivedAt: null,
      sortOrder: 2,
      ledgers: [
        {
          id: "acc-rent",
          name: "Office Rent",
          code: "RENT",
          groupId: "g-ind",
          isArchived: false,
        } as AccountGroupRow["ledgers"][number],
      ],
    },
  ];

  const tbRows: TrialBalanceRow[] = [
    {
      accountId: "acc-acme",
      accountName: "Acme Corp",
      groupId: "g-north",
      groupName: "North Zone Debtors",
      nature: "asset",
      openingDr: "0.00",
      openingCr: "0.00",
      periodDr: "100000.00",
      periodCr: "0.00",
      closingDr: "100000.00",
      closingCr: "0.00",
    },
    {
      accountId: "acc-cap",
      accountName: "Owner Capital",
      groupId: "g-cap",
      groupName: "Capital Account",
      nature: "equity",
      openingDr: "0.00",
      openingCr: "70000.00",
      periodDr: "0.00",
      periodCr: "0.00",
      closingDr: "0.00",
      closingCr: "70000.00",
    },
    {
      accountId: "acc-sales",
      accountName: "Sales Account",
      groupId: "g-sales",
      groupName: "Sales Accounts",
      nature: "income",
      openingDr: "0.00",
      openingCr: "0.00",
      periodDr: "0.00",
      periodCr: "80000.00",
      closingDr: "0.00",
      closingCr: "80000.00",
    },
    {
      accountId: "acc-pur",
      accountName: "Purchase Account",
      groupId: "g-pur",
      groupName: "Purchase Accounts",
      nature: "expense",
      openingDr: "0.00",
      openingCr: "0.00",
      periodDr: "40000.00",
      periodCr: "0.00",
      closingDr: "40000.00",
      closingCr: "0.00",
    },
    {
      accountId: "acc-rent",
      accountName: "Office Rent",
      groupId: "g-ind",
      groupName: "Indirect Expenses",
      nature: "expense",
      openingDr: "0.00",
      openingCr: "0.00",
      periodDr: "10000.00",
      periodCr: "0.00",
      closingDr: "10000.00",
      closingCr: "0.00",
    },
  ];

  it("rolls up balances bottom-up through arbitrary grandchild groups & builds breadcrumbs", () => {
    const tree = buildCoaTreeWithRollups(sampleGroups, {
      trialBalanceRows: tbRows,
    });
    expect(tree.groupById["g-ca"]?.closingDr).toBe("100000.00");
    expect(tree.groupById["g-sd"]?.closingDr).toBe("100000.00");
    expect(tree.groupById["g-north"]?.closingDr).toBe("100000.00");

    const crumbs = buildGroupBreadcrumb(tree.groupById, "g-north");
    expect(crumbs.map((c) => c.label)).toEqual([
      "Current Assets",
      "Sundry Debtors",
      "North Zone Debtors",
    ]);
  });

  it("reconciles Trading Gross Profit -> P&L Net Profit -> Balance Sheet exactly", () => {
    const tree = buildCoaTreeWithRollups(sampleGroups, {
      trialBalanceRows: tbRows,
    });
    const pnl = buildTradingAndProfitLossFromTree(
      tree,
      "2026-04-01",
      "2027-03-31",
    );
    expect(pnl.grossProfit).toBe("40000.00"); // 80000 - 40000
    expect(pnl.netProfit).toBe("30000.00"); // 40000 - 10000

    const bs = buildHierarchicalBalanceSheetFromTree(
      tree,
      "2026-04-01",
      "2027-03-31",
      "0.00",
      pnl.netProfit,
    );
    expect(bs.totalAssets).toBe("100000.00");
    expect(bs.totalLiabilitiesAndEquity).toBe("100000.00"); // 70000 capital + 30000 net profit
    expect(bs.isBalanced).toBe(true);
    expect(bs.difference).toBe("0.00");
  });

  it("generates exact 12 Indian FY Apr-Mar months", () => {
    const months = buildAprMarMonths(2026);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({
      monthKey: "2026-04",
      label: "Apr 2026",
      from: "2026-04-01",
      to: "2026-04-30",
    });
    expect(months[11]).toEqual({
      monthKey: "2027-03",
      label: "Mar 2027",
      from: "2027-03-01",
      to: "2027-03-31",
    });
  });

  it("computes ratio analysis safely including zero denominators", () => {
    const rows = buildRatioAnalysisFromFigures({
      currentAssets: new Decimal("200000"),
      currentLiabilities: new Decimal("100000"),
      inventory: new Decimal("50000"),
      totalDebt: new Decimal("0"),
      equity: new Decimal("0"),
      revenue: new Decimal("500000"),
      grossProfit: new Decimal("150000"),
      netProfit: new Decimal("75000"),
    });
    expect(rows.find((r) => r.id === "current-ratio")?.value).toBe("2.00 : 1");
    expect(rows.find((r) => r.id === "quick-ratio")?.value).toBe("1.50 : 1");
    expect(rows.find((r) => r.id === "debt-equity")?.value).toBe("—");
    expect(rows.find((r) => r.id === "gross-profit-pct")?.value).toBe("30.00%");
    expect(rows.find((r) => r.id === "net-profit-pct")?.value).toBe("15.00%");
  });
});
