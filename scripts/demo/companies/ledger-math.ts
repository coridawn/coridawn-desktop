import type { IsoDate } from "../../../packages/contracts/src/index";
import { addDaysIso, daysInCalendarMonth } from "../framework/clock";
import {
  MoneyDecimal,
  type DemoGeneratedVoucher,
  type DemoGstBreakdown,
  type DemoLedgerLine,
  type DemoTdsDetail,
} from "./types";

export interface DemoMonthWindow {
  index: number;
  monthKey: string;
  year: number;
  month: number;
  firstDay: IsoDate;
  lastDay: IsoDate;
  daysInMonth: number;
}

export function fmtMoney(value: MoneyDecimal | string | number): string {
  return new MoneyDecimal(value)
    .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP)
    .toFixed(2);
}

export function fmtQty(value: MoneyDecimal | string | number): string {
  return new MoneyDecimal(value)
    .toDecimalPlaces(4, MoneyDecimal.ROUND_HALF_UP)
    .toFixed(4);
}

export function addMoney(a: string, b: string): string {
  return fmtMoney(new MoneyDecimal(a).plus(b));
}

export function subMoney(a: string, b: string): string {
  return fmtMoney(new MoneyDecimal(a).minus(b));
}

export function mulMoney(qty: string | number, rate: string | number): string {
  return fmtMoney(new MoneyDecimal(qty).times(rate));
}

/**
 * Computes an exact N-month trailing window ending on `asOf` (inclusive).
 * Default is 18 months so both Prior FY and Current FY comparisons are populated.
 */
export function buildTrailingMonthWindows(
  asOf: IsoDate,
  monthCount = 18,
): DemoMonthWindow[] {
  if (!Number.isInteger(monthCount) || monthCount < 1 || monthCount > 36) {
    throw new Error(`Invalid monthCount "${monthCount}". Expected 1..36.`);
  }
  const endYear = Number(asOf.slice(0, 4));
  const endMonth = Number(asOf.slice(5, 7));

  const windows: DemoMonthWindow[] = [];
  for (let offset = monthCount - 1; offset >= 0; offset -= 1) {
    const absoluteMonth = endYear * 12 + (endMonth - 1) - offset;
    const year = Math.floor(absoluteMonth / 12);
    const month = (absoluteMonth % 12) + 1;
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;
    const totalDays = daysInCalendarMonth(year, month);
    const firstDay = `${monthKey}-01` as IsoDate;
    const rawLastDay =
      `${monthKey}-${String(totalDays).padStart(2, "0")}` as IsoDate;
    const lastDay = rawLastDay > asOf ? asOf : rawLastDay;
    windows.push({
      index: monthCount - 1 - offset,
      monthKey,
      year,
      month,
      firstDay,
      lastDay,
      daysInMonth: totalDays,
    });
  }
  return windows;
}

export function pickDayInMonth(
  window: DemoMonthWindow,
  preferredDay: number,
): IsoDate {
  const maxDay = Number(window.lastDay.slice(8, 10));
  const day = Math.max(1, Math.min(preferredDay, maxDay));
  return `${window.monthKey}-${String(day).padStart(2, "0")}` as IsoDate;
}

export function computeGstBreakdown(params: {
  supplyType: "b2b" | "b2c" | "rcm" | "exempt";
  supplierStateCode: string;
  placeOfSupplyStateCode: string;
  hsnSac: string;
  gstRatePercent: string;
  taxableValue: string;
}): DemoGstBreakdown {
  const taxable = new MoneyDecimal(params.taxableValue).toDecimalPlaces(
    2,
    MoneyDecimal.ROUND_HALF_UP,
  );
  const rate = new MoneyDecimal(params.gstRatePercent);
  const isInterState =
    params.supplierStateCode !== params.placeOfSupplyStateCode;

  if (params.supplyType === "exempt" || rate.isZero()) {
    return {
      ...params,
      isInterState,
      taxableValue: fmtMoney(taxable),
      cgst: "0.00",
      sgst: "0.00",
      igst: "0.00",
      totalTax: "0.00",
      totalInvoiceValue: fmtMoney(taxable),
    };
  }

  const totalTax = taxable
    .times(rate)
    .div(100)
    .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP);

  let cgst = "0.00";
  let sgst = "0.00";
  let igst = "0.00";

  if (isInterState) {
    igst = fmtMoney(totalTax);
  } else {
    const half = totalTax.div(2).toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP);
    // Assign any odd paisa to SGST so CGST + SGST === totalTax exactly.
    cgst = fmtMoney(half);
    sgst = fmtMoney(totalTax.minus(half));
  }

  return {
    ...params,
    isInterState,
    taxableValue: fmtMoney(taxable),
    cgst,
    sgst,
    igst,
    totalTax: fmtMoney(totalTax),
    totalInvoiceValue: fmtMoney(taxable.plus(totalTax)),
  };
}

export function computeTdsDetail(params: {
  section: "194C" | "194J";
  deducteePan: string;
  baseAmount: string;
  ratePercent: string;
}): DemoTdsDetail {
  const base = new MoneyDecimal(params.baseAmount).toDecimalPlaces(
    2,
    MoneyDecimal.ROUND_HALF_UP,
  );
  const tds = base
    .times(params.ratePercent)
    .div(100)
    .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP);
  return {
    section: params.section,
    deducteePan: params.deducteePan,
    baseAmount: fmtMoney(base),
    ratePercent: params.ratePercent,
    tdsAmount: fmtMoney(tds),
    netPayable: fmtMoney(base.minus(tds)),
  };
}

/**
 * Verifies exact zero-sum balance on a list of ledger lines using Decimal.js.
 * Throws immediately if debits !== credits or if any line has negative values.
 */
export function assertBalancedLines(
  voucherNumber: string,
  lines: ReadonlyArray<DemoLedgerLine>,
): { totalDebit: string; totalCredit: string } {
  if (lines.length < 2) {
    throw new Error(
      `Voucher ${voucherNumber} must have at least 2 ledger lines (found ${lines.length}).`,
    );
  }
  let dr = new MoneyDecimal(0);
  let cr = new MoneyDecimal(0);
  for (const line of lines) {
    const lineDr = new MoneyDecimal(line.debit);
    const lineCr = new MoneyDecimal(line.credit);
    if (lineDr.lt(0) || lineCr.lt(0)) {
      throw new Error(
        `Voucher ${voucherNumber} contains negative line amount.`,
      );
    }
    if (lineDr.gt(0) && lineCr.gt(0)) {
      throw new Error(
        `Voucher ${voucherNumber} line "${line.accountName}" has both debit and credit.`,
      );
    }
    dr = dr.plus(lineDr);
    cr = cr.plus(lineCr);
  }
  const totalDebit = fmtMoney(dr);
  const totalCredit = fmtMoney(cr);
  if (totalDebit !== totalCredit) {
    throw new Error(
      `Zero-sum invariant failed for ${voucherNumber}: Dr ${totalDebit} != Cr ${totalCredit}`,
    );
  }
  return { totalDebit, totalCredit };
}

export function buildVoucherSummary(
  vouchers: ReadonlyArray<DemoGeneratedVoucher>,
) {
  let totalDebit = new MoneyDecimal(0);
  let totalCredit = new MoneyDecimal(0);
  let salesRevenue = new MoneyDecimal(0);
  let purchaseTotal = new MoneyDecimal(0);
  let gstCollected = new MoneyDecimal(0);
  let gstInput = new MoneyDecimal(0);
  let tdsDeducted = new MoneyDecimal(0);
  let draftCount = 0;

  for (const v of vouchers) {
    if (v.isDraft) draftCount += 1;
    totalDebit = totalDebit.plus(v.totalDebit);
    totalCredit = totalCredit.plus(v.totalCredit);

    if (v.voucherType === "sales" && !v.isDraft) {
      salesRevenue = salesRevenue.plus(v.gst?.taxableValue ?? v.totalDebit);
      if (v.gst) gstCollected = gstCollected.plus(v.gst.totalTax);
    } else if (v.voucherType === "credit_note" && !v.isDraft) {
      salesRevenue = salesRevenue.minus(v.gst?.taxableValue ?? v.totalDebit);
      if (v.gst) gstCollected = gstCollected.minus(v.gst.totalTax);
    } else if (v.voucherType === "purchase" && !v.isDraft) {
      purchaseTotal = purchaseTotal.plus(v.gst?.taxableValue ?? v.totalCredit);
      if (v.gst) gstInput = gstInput.plus(v.gst.totalTax);
    }
    if (v.tds && !v.isDraft) {
      tdsDeducted = tdsDeducted.plus(v.tds.tdsAmount);
    }
  }

  const totalDebitStr = fmtMoney(totalDebit);
  const totalCreditStr = fmtMoney(totalCredit);

  return {
    voucherCount: vouchers.length,
    draftCount,
    totalDebit: totalDebitStr,
    totalCredit: totalCreditStr,
    salesRevenue: fmtMoney(salesRevenue),
    purchaseTotal: fmtMoney(purchaseTotal),
    gstCollected: fmtMoney(gstCollected),
    gstInput: fmtMoney(gstInput),
    tdsDeducted: fmtMoney(tdsDeducted),
    isZeroSumBalanced: totalDebitStr === totalCreditStr,
  };
}

export function deterministicIrn(
  seedPrefix: string,
  voucherNumber: string,
): string {
  // Synthetic placeholder IRN (never a live NIC IRN).
  const raw = `${seedPrefix}:${voucherNumber}`.replace(/[^A-Za-z0-9]/g, "");
  return `MOCK-IRN-${raw.toUpperCase().padEnd(24, "0").slice(0, 24)}`;
}

export function addDaysClamped(
  baseDate: IsoDate,
  days: number,
  maxDate: IsoDate,
): IsoDate {
  const next = addDaysIso(baseDate, days);
  return next > maxDate ? maxDate : next;
}
