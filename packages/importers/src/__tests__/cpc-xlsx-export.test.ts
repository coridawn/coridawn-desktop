import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { generateCpcAuditWorkbookBuffer } from "../cpc-xlsx-export";
import type {
  CpcReportResult,
  GlReconciliationResult,
  UnitEconomicsReport,
} from "@coridawn/services/cpc";

describe("CPC 9-Sheet CA/CMA Audit Workbook (.xlsx) Export", () => {
  it("generates all 9 worksheets with Indian formatting and non-double-counting =SUM() Grand Total formulas", async () => {
    const ccSummary: CpcReportResult = {
      reportId: "cc-summary",
      title: "Cost Centre Summary",
      subtitle: "2026-12-01 to 2026-12-14",
      allocationMode: "post_allocation",
      restrictedScope: false,
      columns: [
        { key: "name", label: "Cost Centre" },
        { key: "nodeType", label: "Level" },
        { key: "revenue", label: "Revenue", numeric: true },
        { key: "cogs", label: "COGS", numeric: true },
        { key: "rolledNetPnl", label: "Net Contribution", numeric: true },
      ],
      rows: [
        {
          id: "ops",
          nodeType: "GROUP_ROLLUP",
          cells: {
            name: { text: "Company Operations" },
            nodeType: { text: "Roll-up Group", value: "GROUP_ROLLUP" },
            revenue: { text: "₹11,400.00", value: "11400.00", paise: 1140000 },
            cogs: { text: "₹9,000.00", value: "9000.00", paise: 900000 },
            rolledNetPnl: {
              text: "₹2,400.00",
              value: "2400.00",
              paise: 240000,
            },
          },
        },
        {
          id: "sales",
          nodeType: "POSTING_CENTRE",
          cells: {
            name: { text: "  Paharganj Sales Team" },
            nodeType: { text: "Posting Centre", value: "POSTING_CENTRE" },
            revenue: { text: "₹11,400.00", value: "11400.00", paise: 1140000 },
            cogs: { text: "₹9,000.00", value: "9000.00", paise: 900000 },
            rolledNetPnl: {
              text: "₹2,400.00",
              value: "2400.00",
              paise: 240000,
            },
          },
        },
        {
          id: "proc",
          nodeType: "POSTING_CENTRE",
          cells: {
            name: { text: "  Procurement & Vendor Management" },
            nodeType: { text: "Posting Centre", value: "POSTING_CENTRE" },
            revenue: { text: "₹0.00", value: "0.00", paise: 0 },
            cogs: { text: "₹0.00", value: "0.00", paise: 0 },
            rolledNetPnl: { text: "₹0.00", value: "0.00", paise: 0 },
          },
        },
      ],
      footer: {
        name: { text: "Company Total (Non-Duplicated)" },
        nodeType: { text: "Consolidated" },
        revenue: { text: "₹11,400.00", value: "11400.00", paise: 1140000 },
        cogs: { text: "₹9,000.00", value: "9000.00", paise: 900000 },
        rolledNetPnl: { text: "₹2,400.00", value: "2400.00", paise: 240000 },
      },
      stats: [],
      notice: null,
    };

    const emptyRep = (
      reportId: CpcReportResult["reportId"],
      title: string,
    ): CpcReportResult => ({
      reportId,
      title,
      subtitle: "2026-12-01 to 2026-12-14",
      allocationMode: "post_allocation",
      restrictedScope: false,
      columns: [{ key: "name", label: "Name" }],
      rows: [],
      stats: [],
      notice: null,
    });

    const unitEconomics: UnitEconomicsReport = {
      fromDate: "2026-12-01",
      toDate: "2026-12-14",
      profitCentreId: null,
      profitCentreName: null,
      totals: {
        netQtySold: "40.00",
        netRevenue: "11400.00",
        netCogs: "9000.00",
        grossProfit: "2400.00",
        grossMarginPct: "21.05%",
        closingStockQty: "60.00",
        closingStockValue: "13500.00",
      },
      rows: [
        {
          profitCentreId: "pc1",
          profitCentreName: "Office & Facility Supplies",
          stockItemId: "si1",
          itemName: "A4 Copier Paper 75 GSM 500 Sheets",
          sku: "A4-75GSM",
          hsnCode: "4802",
          uom: "Ream",
          netQtySold: "40.00",
          netRevenue: "11400.00",
          avgSellingPrice: "285.00",
          netCogs: "9000.00",
          avgCostPerUnit: "225.00",
          grossProfit: "2400.00",
          grossProfitPerUnit: "60.00",
          grossMarginPct: "21.05%",
          closingStockQty: "60.00",
          closingStockValue: "13500.00",
          gmroi: "0.18",
        },
      ],
    };

    const reconciliation: GlReconciliationResult = {
      fromDate: "2026-12-01",
      toDate: "2026-12-14",
      glIncomePaise: 1140000,
      glIncome: "11400.00",
      glExpensePaise: 900000,
      glExpense: "9000.00",
      glNetProfitPaise: 240000,
      glNetProfit: "2400.00",
      cycleReclassNetPaise: 0,
      variancePaise: 0,
      variance: "0.00",
      reconciled: true,
      restrictedScope: false,
      checks: [],
      accountGroupRows: [],
      excludedSchedule: [
        {
          category: "INVENTORY_RECLASSIFICATION",
          label: "Inventory Reclassifications",
          description: "Perpetual inventory clearing pairs",
          voucherCount: 2,
          lineCount: 2,
          grossDebitPaise: 2250000,
          grossDebit: "22500.00",
          grossCreditPaise: 2250000,
          grossCredit: "22500.00",
          netMovementPaise: 0,
          netMovement: "0.00",
        },
      ],
      diagnostics: [],
    };

    const { filename, buffer } = await generateCpcAuditWorkbookBuffer({
      companyName: "Aarohan Traders",
      fromDate: "2026-12-01",
      toDate: "2026-12-14",
      pcPnl: emptyRep("pc-pnl", "Profit Centre P&L"),
      unitEconomics,
      ccSummary,
      ccPnl: emptyRep("cc-pnl", "Cost Centre P&L"),
      ccBreakupMgmt: emptyRep("cc-breakup", "CC Breakup Mgmt"),
      ccBreakupLedger: emptyRep("cc-breakup", "CC Breakup Ledger"),
      matrix: emptyRep("pc-cc-cross", "Matrix"),
      register: emptyRep("cc-voucher-register", "Register"),
      reconciliation,
    });

    expect(filename).toBe("coridawn-cpc-audit-2026-12-01-to-2026-12-14.xlsx");
    expect(buffer.length).toBeGreaterThan(1000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.worksheets.length).toBe(9);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Executive Summary",
      "Profit Centre P&L",
      "PC Unit Economics",
      "Cost Centre Summary",
      "Cost Centre P&L",
      "CC Breakup (Mgmt & Dr-Cr)",
      "CC x PC Matrix",
      "Enriched Voucher Register",
      "GL Reconciliation & Excluded",
    ]);

    // Verify Cost Centre Summary footer formula strictly sums POSTING_CENTRE rows (rows 6 & 7), excluding GROUP_ROLLUP row 5!
    const ccSheet = wb.getWorksheet("Cost Centre Summary")!;
    const footerRow = ccSheet.getRow(8);
    const revCellVal = footerRow.getCell(3).value as {
      formula?: string;
      result?: number;
    };
    expect(revCellVal.formula).toBe("SUM(C6,C7)");
    expect(revCellVal.result).toBe(11400);
    expect(footerRow.getCell(3).numFmt).toContain("₹");
  });
});
