import ExcelJS from "exceljs";
import { D, ensureMoneyDecimalConfig } from "@coridawn/contracts/money";
import type {
  CpcReportResult,
  GlReconciliationResult,
  UnitEconomicsReport,
} from "@coridawn/services/cpc";

ensureMoneyDecimalConfig();

const INR_NUM_FMT = '"₹"#,##,##0.00;-"₹"#,##,##0.00;"₹"0.00';
const QTY_NUM_FMT = "#,##0.00";

function colLetters(oneBasedIndex: number): string {
  let n = oneBasedIndex;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function toExcelNumber(decimalStr: string | undefined | null): number {
  if (!decimalStr) return 0;
  return D(decimalStr).toNumber();
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1E293B" },
  };
  row.alignment = { vertical: "middle", horizontal: "left" };
  row.height = 22;
}

function styleTitleBanner(
  sheet: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  colCount: number,
): number {
  const titleRow = sheet.addRow([title]);
  titleRow.font = { bold: true, size: 13, color: { argb: "FF0F172A" } };
  const subRow = sheet.addRow([subtitle]);
  subRow.font = { size: 10, color: { argb: "FF475569" } };
  sheet.addRow([]);
  if (colCount > 1) {
    sheet.mergeCells(1, 1, 1, colCount);
    sheet.mergeCells(2, 1, 2, colCount);
  }
  return 4; // Next row index where table header starts
}

function populateGenericReportSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  report: CpcReportResult,
  options?: {
    onlyLeafFormulas?: boolean;
  },
): ExcelJS.Worksheet {
  const safeName = sheetName.slice(0, 31);
  const sheet = wb.addWorksheet(safeName, {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  const colCount = Math.max(1, report.columns.length);
  styleTitleBanner(sheet, report.title, report.subtitle, colCount);

  const headerRow = sheet.addRow(report.columns.map((c) => c.label));
  styleHeaderRow(headerRow);
  report.columns.forEach((c, idx) => {
    const cell = headerRow.getCell(idx + 1);
    if (c.numeric) {
      cell.alignment = { vertical: "middle", horizontal: "right" };
    }
  });

  const postingExcelRowNumbers: number[] = [];

  for (const r of report.rows) {
    const vals = report.columns.map((c) => {
      const cell = r.cells[c.key];
      if (!cell) return "";
      if (c.numeric && cell.value !== undefined) {
        return toExcelNumber(cell.value);
      }
      return cell.text;
    });
    const exRow = sheet.addRow(vals);
    const isGroupRollup = r.nodeType === "GROUP_ROLLUP";
    if (isGroupRollup) {
      exRow.font = { bold: true, color: { argb: "FF1E293B" } };
      exRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF1F5F9" },
      };
    } else if (
      r.id !== "__gross_profit__" &&
      r.meta?.isComputedSummary !== true
    ) {
      postingExcelRowNumbers.push(exRow.number);
    }

    report.columns.forEach((c, idx) => {
      const cell = exRow.getCell(idx + 1);
      const gridCell = r.cells[c.key];
      if (c.numeric && gridCell?.value !== undefined) {
        cell.numFmt =
          c.key === "sharePercent" ||
          c.key === "margin" ||
          c.key === "variancePct"
            ? "@"
            : INR_NUM_FMT;
        cell.alignment = { vertical: "middle", horizontal: "right" };
      }
      if (gridCell?.strong) {
        cell.font = { bold: true };
      }
    });
  }

  if (report.footer) {
    const footerValues = report.columns.map((c, idx) => {
      const fCell = report.footer![c.key];
      if (!fCell) return "";
      if (
        c.numeric &&
        fCell.value !== undefined &&
        c.key !== "txnCount" &&
        c.key !== "sharePercent" &&
        c.key !== "margin" &&
        c.key !== "variancePct"
      ) {
        if (options?.onlyLeafFormulas && postingExcelRowNumbers.length > 0) {
          const colL = colLetters(idx + 1);
          const refs = postingExcelRowNumbers
            .map((rn) => `${colL}${rn}`)
            .join(",");
          return {
            formula: `SUM(${refs})`,
            result: toExcelNumber(fCell.value),
          };
        }
        return toExcelNumber(fCell.value);
      }
      return fCell.text;
    });
    const fRow = sheet.addRow(footerValues);
    fRow.font = { bold: true, color: { argb: "FF0F172A" } };
    fRow.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
    report.columns.forEach((c, idx) => {
      const cell = fRow.getCell(idx + 1);
      if (c.numeric) {
        cell.alignment = { vertical: "middle", horizontal: "right" };
        if (
          c.key !== "txnCount" &&
          c.key !== "sharePercent" &&
          c.key !== "margin" &&
          c.key !== "variancePct" &&
          report.footer![c.key]?.value !== undefined
        ) {
          cell.numFmt = INR_NUM_FMT;
        }
      }
    });
  }

  sheet.columns.forEach((col) => {
    col.width = Math.max(15, Math.min(34, (col.header?.length ?? 16) + 8));
  });
  return sheet;
}

export interface CpcAuditWorkbookInput {
  companyName: string;
  fromDate: string;
  toDate: string;
  pcPnl: CpcReportResult;
  unitEconomics: UnitEconomicsReport;
  ccSummary: CpcReportResult;
  ccPnl: CpcReportResult;
  ccBreakupMgmt: CpcReportResult;
  ccBreakupLedger: CpcReportResult;
  matrix: CpcReportResult;
  register: CpcReportResult;
  reconciliation: GlReconciliationResult;
}

/**
 * Generates a 9-sheet CA/CMA audit-grade Excel workbook (.xlsx) synchronized
 * 1:1 with the web reporting suite and non-double-counting Grand Total formulas.
 */
export async function generateCpcAuditWorkbookBuffer(
  input: CpcAuditWorkbookInput,
): Promise<{ filename: string; buffer: Buffer }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Coridawn Accounting";
  wb.created = new Date();

  // Sheet 1: Executive Summary
  const exec = wb.addWorksheet("Executive Summary");
  styleTitleBanner(
    exec,
    `${input.companyName} — Cost & Profit Centre Executive Audit Pack`,
    `Period: ${input.fromDate} to ${input.toDate}`,
    4,
  );
  const sumHdr = exec.addRow([
    "Audit Checkpoint",
    "Amount / Value",
    "Units / Status",
    "Notes",
  ]);
  styleHeaderRow(sumHdr);
  const pcTotRev = input.pcPnl.footer?.revenue?.value ?? "0.00";
  const pcTotCogs = input.pcPnl.footer?.directCost?.value ?? "0.00";
  const pcTotGp = input.pcPnl.footer?.grossProfit?.value ?? "0.00";
  const pcTotOpex = input.pcPnl.footer?.indirectExpense?.value ?? "0.00";
  const pcTotNet = input.pcPnl.footer?.netProfit?.value ?? "0.00";

  const summaryRows: Array<[string, number | string, string, string]> = [
    [
      "GL P&L Net Revenue",
      toExcelNumber(pcTotRev),
      "INR",
      "Strict Income Nature",
    ],
    [
      "GL Cost of Goods Sold (COGS)",
      toExcelNumber(pcTotCogs),
      "INR",
      "Inherited 1:1 from Sales",
    ],
    [
      "Gross Profit",
      toExcelNumber(pcTotGp),
      input.unitEconomics.totals.grossMarginPct,
      "Net Revenue - COGS",
    ],
    [
      "Operating & Departmental Expenses",
      toExcelNumber(pcTotOpex),
      "INR",
      "Excludes Inventory Reclass",
    ],
    [
      "Net Operating Profit / EBIT",
      toExcelNumber(pcTotNet),
      input.reconciliation.reconciled ? "Reconciled" : "Mismatch",
      "Matches GL Trial Balance",
    ],
    [
      "GL Reconciliation Variance",
      toExcelNumber(input.reconciliation.variance),
      input.reconciliation.reconciled ? "₹0.00 Diff" : "Check Needed",
      "SUM(Centres)+Unalloc vs GL",
    ],
    [
      "Closing Inventory Value",
      toExcelNumber(input.unitEconomics.totals.closingStockValue),
      `${input.unitEconomics.totals.closingStockQty} units`,
      "Perpetual Closing Stock",
    ],
  ];
  for (const sr of summaryRows) {
    const r = exec.addRow(sr);
    if (typeof sr[1] === "number") {
      r.getCell(2).numFmt = INR_NUM_FMT;
      r.getCell(2).alignment = { horizontal: "right" };
    }
  }
  exec.columns.forEach((c, i) => {
    c.width = [34, 18, 18, 36][i] ?? 20;
  });

  // Sheet 2: Profit Centre P&L
  populateGenericReportSheet(wb, "Profit Centre P&L", input.pcPnl);

  // Sheet 3: PC Unit Economics
  const ueSheet = wb.addWorksheet("PC Unit Economics", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  styleTitleBanner(
    ueSheet,
    "Profit Centre Unit Economics & Closing Inventory Valuation",
    `${input.fromDate} to ${input.toDate}`,
    12,
  );
  const ueHdr = ueSheet.addRow([
    "Profit Centre",
    "Stock Item",
    "SKU",
    "UOM",
    "Net Qty Sold",
    "Net Revenue",
    "Avg Selling Price",
    "Net COGS",
    "Avg Cost / Unit",
    "Gross Profit",
    "GP / Unit",
    "Gross Margin %",
    "Closing Qty",
    "Closing Stock Value",
  ]);
  styleHeaderRow(ueHdr);
  for (const u of input.unitEconomics.rows) {
    const row = ueSheet.addRow([
      u.profitCentreName,
      u.itemName,
      u.sku ?? "",
      u.uom ?? "",
      toExcelNumber(u.netQtySold),
      toExcelNumber(u.netRevenue),
      toExcelNumber(u.avgSellingPrice),
      toExcelNumber(u.netCogs),
      toExcelNumber(u.avgCostPerUnit),
      toExcelNumber(u.grossProfit),
      toExcelNumber(u.grossProfitPerUnit),
      u.grossMarginPct,
      toExcelNumber(u.closingStockQty),
      toExcelNumber(u.closingStockValue),
    ]);
    [5, 13].forEach((ci) => {
      row.getCell(ci).numFmt = QTY_NUM_FMT;
      row.getCell(ci).alignment = { horizontal: "right" };
    });
    [6, 7, 8, 9, 10, 11, 14].forEach((ci) => {
      row.getCell(ci).numFmt = INR_NUM_FMT;
      row.getCell(ci).alignment = { horizontal: "right" };
    });
  }
  ueSheet.columns.forEach((c) => {
    c.width = 18;
  });

  // Sheet 4: Cost Centre Summary (Grand Totals use =SUM() strictly across POSTING_CENTRE rows, never GROUP_ROLLUP)
  populateGenericReportSheet(wb, "Cost Centre Summary", input.ccSummary, {
    onlyLeafFormulas: true,
  });

  // Sheet 5: Cost Centre P&L
  populateGenericReportSheet(wb, "Cost Centre P&L", input.ccPnl);

  // Sheet 6: CC Breakup (Mgmt & Dr-Cr)
  const breakupSheet = populateGenericReportSheet(
    wb,
    "CC Breakup (Mgmt & Dr-Cr)",
    input.ccBreakupMgmt,
  );
  breakupSheet.addRow([]);
  const drCrTitle = breakupSheet.addRow([
    "Ledger Movement View (Dr / Cr Polarity)",
  ]);
  drCrTitle.font = { bold: true, size: 11 };
  const drCrHdr = breakupSheet.addRow(
    input.ccBreakupLedger.columns.map((c) => c.label),
  );
  styleHeaderRow(drCrHdr);
  for (const r of input.ccBreakupLedger.rows) {
    breakupSheet.addRow(
      input.ccBreakupLedger.columns.map((c) => r.cells[c.key]?.text ?? ""),
    );
  }

  // Sheet 7: CC x PC Matrix
  populateGenericReportSheet(wb, "CC x PC Matrix", input.matrix);

  // Sheet 8: Enriched Voucher Register
  populateGenericReportSheet(wb, "Enriched Voucher Register", input.register);

  // Sheet 9: GL Reconciliation & Excluded Schedule
  const recSheet = wb.addWorksheet("GL Reconciliation & Excluded", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  styleTitleBanner(
    recSheet,
    "Section A/B/C: GL Reconciliation & Excluded Movements Schedule",
    `${input.fromDate} to ${input.toDate}`,
    9,
  );
  const secAHdr = recSheet.addRow([
    "Account Group",
    "Ledger",
    "Nature",
    "GL Net P&L",
    "Allocated CC",
    "Unallocated CC",
    "Allocated PC",
    "Unallocated PC",
    "Variance",
  ]);
  styleHeaderRow(secAHdr);
  for (const a of input.reconciliation.accountGroupRows ?? []) {
    const r = recSheet.addRow([
      a.accountGroupName,
      a.accountName,
      a.nature,
      toExcelNumber(a.glNetPnl),
      toExcelNumber(a.allocatedCc),
      toExcelNumber(a.unallocatedCc),
      toExcelNumber(a.allocatedPc),
      toExcelNumber(a.unallocatedPc),
      toExcelNumber(a.variance),
    ]);
    [4, 5, 6, 7, 8, 9].forEach((ci) => {
      r.getCell(ci).numFmt = INR_NUM_FMT;
      r.getCell(ci).alignment = { horizontal: "right" };
    });
  }

  recSheet.addRow([]);
  const secBTitle = recSheet.addRow([
    "Section B — Excluded Inventory Reclassifications & Balance Sheet Schedule",
  ]);
  secBTitle.font = { bold: true, size: 11 };
  const secBHdr = recSheet.addRow([
    "Category",
    "Description",
    "Vouchers",
    "Lines",
    "Gross Debit",
    "Gross Credit",
    "Net Movement",
  ]);
  styleHeaderRow(secBHdr);
  for (const ex of input.reconciliation.excludedSchedule ?? []) {
    const r = recSheet.addRow([
      ex.label,
      ex.description,
      ex.voucherCount,
      ex.lineCount,
      toExcelNumber(ex.grossDebit),
      toExcelNumber(ex.grossCredit),
      toExcelNumber(ex.netMovement),
    ]);
    [5, 6, 7].forEach((ci) => {
      r.getCell(ci).numFmt = INR_NUM_FMT;
      r.getCell(ci).alignment = { horizontal: "right" };
    });
  }
  recSheet.columns.forEach((c) => {
    c.width = 20;
  });

  const rawBuffer = await wb.xlsx.writeBuffer();
  return {
    filename: `coridawn-cpc-audit-${input.fromDate}-to-${input.toDate}.xlsx`,
    buffer: Buffer.from(rawBuffer),
  };
}
