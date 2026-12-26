import Decimal from "decimal.js";
import {
  allocateExactToTarget,
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  largestRemainderAllocate,
  parseSafeDecimal,
  round2,
  roundTo,
} from "@coridawn/contracts/money";
import {
  computeLineDiscount,
  type DiscountType,
  type GstRegistrationType,
  type GstSupplyType,
  type ItemTaxSlabInput,
} from "@coridawn/contracts";
import { resolveRateSlabForUnitPrice } from "../stock/hierarchy";

ensureMoneyDecimalConfig();

export interface DocumentComputeLineInput {
  key: string;
  itemId?: string | null;
  description: string;
  hsnSac?: string;
  qty: string | number;
  unit?: string;
  rate: string | number;
  discountPct?: string | number;
  discountAmt?: string | number;
  discountType?: DiscountType | null;
  discountValue?: string | number | null;
  freeQty?: string | number | null;
  taxRateId?: string | null;
  taxRatePct?: string | number;
  cessRatePct?: string | number;
  cessPerUnitPaise?: number;
  taxCalculationType?: "on_value" | "on_item_rate_slab";
  rateSlabs?: ItemTaxSlabInput[];
  taxRateLabel?: string;
  isTaxInclusive?: boolean;
  accountId?: string;
}

export interface DocumentComputeInput {
  documentType?:
    | "sale"
    | "purchase"
    | "sale-return"
    | "purchase-return"
    | "money-in"
    | "money-out"
    | "transfer"
    | "adjustment";
  supplierStateCode: string; // 2-digit GST state code
  placeOfSupplyStateCode: string; // 2-digit GST state code
  customerGstin?: string | null;
  supplyType?: GstSupplyType;
  supplierRegistrationType?: GstRegistrationType | null;
  recipientRegistrationType?: GstRegistrationType | null;
  isReverseCharge?: boolean;
  taxInclusive?: boolean;
  documentDiscount?: string | number;
  charges?: string | number;
  tdsRate?: string | number;
  tcsRate?: string | number;
  roundOffOverride?: string | number | null;
  lines: DocumentComputeLineInput[];
  availableTaxRates?: Array<{
    id: string;
    rate: string | number;
    label?: string;
  }>;
  ledgerAccounts?: {
    partyAccountId?: string;
    partyName?: string;
    salesAccountId?: string;
    purchaseAccountId?: string;
    names?: Record<string, string>;
  };
}

export interface ComputedLine {
  key: string;
  description: string;
  hsnSac: string;
  qty: string;
  unit: string;
  rate: string;
  grossAmount: string;
  lineDiscount: string;
  allocatedDocDiscount: string;
  taxableValue: string;
  taxRatePct: string;
  taxRateLabel: string;
  cgstRate: string;
  cgstAmount: string;
  sgstRate: string;
  sgstAmount: string;
  igstRate: string;
  igstAmount: string;
  cessRate: string;
  cessAmount: string;
  lineTotal: string;
}

export interface ComputedHsnSummary {
  hsnSac: string;
  taxableAmount: string;
  taxRatePct: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  totalTax: string;
}

export interface ComputedJournalLine {
  accountId: string;
  ledgerName: string;
  debit: string;
  credit: string;
  role: "party" | "value" | "tax" | "round_off" | "other";
}

export interface DocumentComputedOutput {
  lines: ComputedLine[];
  totals: {
    subtotal: string;
    lineDiscountTotal: string;
    docDiscountTotal: string;
    totalDiscount: string;
    taxableAmount: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    totalTax: string;
    charges: string;
    tcsAmount: string;
    tdsAmount: string;
    rcmTax?: string;
    roundOff: string;
    grandTotal: string;
    amountInWords: string;
  };
  taxSummaryByHsn: ComputedHsnSummary[];
  journal: ComputedJournalLine[];
  warnings: string[];
}

function toD(val: string | number | null | undefined): Decimal {
  return parseSafeDecimal(val, 0);
}

function fmt(d: Decimal, dp: number = 2): string {
  return formatFixed(d, dp);
}

/**
 * Converts a numeric amount into words using the Indian numbering system.
 */
export function numberToIndianWords(amount: string | number): string {
  const d = toD(amount);
  if (d.isZero()) return "Zero Rupees Only";

  const isNeg = d.isNegative();
  const absStr = formatMoney(d.abs());
  const [rupeesStr, paiseStr] = absStr.split(".");
  if ((rupeesStr?.length ?? 0) > 12) {
    return `${isNeg ? "Minus " : ""}Rupees ${absStr} Only`;
  }
  const integerPart = parseInt(rupeesStr ?? "0", 10);
  const paisePart = parseInt(paiseStr ?? "0", 10);

  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  function convertTwoDigits(n: number): string {
    if (n === 0) return "";
    if (n < 20) return ones[n]!;
    const t = Math.floor(n / 10);
    const o = n % 10;
    return (tens[t] + (o > 0 ? " " + ones[o] : "")).trim();
  }

  function convertThreeDigits(n: number): string {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    let res = "";
    if (h > 0) res += ones[h] + " Hundred";
    if (rem > 0) res += (res ? " " : "") + convertTwoDigits(rem);
    return res;
  }

  let words = "";
  let rem = integerPart;

  const crores = Math.floor(rem / 10000000);
  rem %= 10000000;
  if (crores > 0) {
    words += (words ? " " : "") + convertThreeDigits(crores) + " Crore";
  }

  const lakhs = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakhs > 0) {
    words += (words ? " " : "") + convertThreeDigits(lakhs) + " Lakh";
  }

  const thousands = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousands > 0) {
    words += (words ? " " : "") + convertThreeDigits(thousands) + " Thousand";
  }

  if (rem > 0) {
    words += (words ? " " : "") + convertThreeDigits(rem);
  }

  words = (words.trim() ? words.trim() + " Rupees" : "") || "Zero Rupees";

  if (paisePart > 0) {
    words += " and " + convertTwoDigits(paisePart) + " Paise";
  }

  words += " Only";
  return isNeg ? "Minus " + words : words;
}

/**
 * Pure calculation engine for Indian GST vouchers.
 * Single source of truth for Form view, Paper view, Books tab, PDF, and Server verification.
 */
export function computeDocument(
  input: DocumentComputeInput,
): DocumentComputedOutput {
  ensureMoneyDecimalConfig();
  const warnings: string[] = [];
  const docType = input.documentType || "sale";
  const supplyType: GstSupplyType = input.supplyType ?? "regular";
  const isExportOrSez =
    supplyType === "export_wp" ||
    supplyType === "export_wop" ||
    supplyType === "sez_wp" ||
    supplyType === "sez_wop";
  const isZeroRatedLut =
    supplyType === "export_wop" || supplyType === "sez_wop";
  const isInterState =
    isExportOrSez ||
    (Boolean(input.supplierStateCode) &&
      Boolean(input.placeOfSupplyStateCode) &&
      input.supplierStateCode !== input.placeOfSupplyStateCode);

  const isReverseCharge = Boolean(input.isReverseCharge);
  const isOutwardDoc = docType === "sale" || docType === "sale-return";
  const supplierReg = input.supplierRegistrationType ?? null;
  const taxDisabledByReg =
    (isOutwardDoc &&
      (supplierReg === "composition" || supplierReg === "unregistered")) ||
    (!isOutwardDoc &&
      !isReverseCharge &&
      (supplierReg === "composition" || supplierReg === "unregistered"));
  if (taxDisabledByReg) {
    warnings.push(
      supplierReg === "composition"
        ? "Composition dealer (CGST Act Sec. 10): 0% GST applies (Bill of Supply / no ITC)."
        : "Unregistered supplier: 0% forward GST applies.",
    );
  }
  const docDiscount = toD(input.documentDiscount);
  const charges = toD(input.charges);
  const isGlobalTaxInclusive = Boolean(input.taxInclusive);

  // 1. Calculate Gross and Line Discounts
  interface IntermediateLine {
    input: DocumentComputeLineInput;
    qty: Decimal;
    rate: Decimal;
    gross: Decimal;
    lineDiscount: Decimal;
    netBeforeDocDisc: Decimal;
    taxRatePct: Decimal;
    cessRatePct: Decimal;
    cessPerUnitRupees: Decimal;
    taxRateLabel: string;
    isTaxInclusive: boolean;
  }

  const intermediate: IntermediateLine[] = [];
  let sumGross = new Decimal(0);
  let sumNetBeforeDocDisc = new Decimal(0);

  for (const line of input.lines) {
    const rawQty =
      line.qty !== undefined && line.qty !== ""
        ? toD(line.qty)
        : new Decimal(1);
    const qty = rawQty.isNegative() ? new Decimal(0) : rawQty;
    const rate = toD(line.rate);
    const gross = qty.times(rate);

    let lineDiscount = new Decimal(0);
    if (line.discountType) {
      const computedDisc = computeLineDiscount({
        qty: qty.toString(),
        rate: rate.toString(),
        discountType: line.discountType,
        discountValue:
          line.discountValue !== undefined && line.discountValue !== null
            ? String(line.discountValue)
            : null,
        freeQty:
          line.freeQty !== undefined && line.freeQty !== null
            ? String(line.freeQty)
            : null,
      });
      lineDiscount = toD(computedDisc.discountAmount);
    } else if (line.discountAmt !== undefined && line.discountAmt !== "") {
      lineDiscount = toD(line.discountAmt);
    } else if (line.discountPct !== undefined && line.discountPct !== "") {
      lineDiscount = gross.times(toD(line.discountPct)).dividedBy(100);
    }
    if (lineDiscount.greaterThan(gross)) {
      lineDiscount = gross;
    }

    const netBeforeDocDisc = gross.minus(lineDiscount);

    // Resolve tax rate (supports rate-slab GST when configured)
    let taxRatePct = new Decimal(0);
    let taxRateLabel = "0% (Nil)";
    let slabCessPct: Decimal | null = null;

    if (
      line.taxCalculationType === "on_item_rate_slab" &&
      line.rateSlabs &&
      line.rateSlabs.length > 0
    ) {
      const unitRatePaise = parseInt(
        roundTo(rate.times(100), 0).toString(),
        10,
      );
      const matchedSlab = resolveRateSlabForUnitPrice(
        line.rateSlabs,
        unitRatePaise,
      );
      if (matchedSlab) {
        taxRatePct = toD(matchedSlab.gstRate);
        slabCessPct = toD(matchedSlab.cessRate);
        taxRateLabel = taxRatePct.isZero()
          ? "0% (Slab)"
          : `${fmt(taxRatePct, 0)}% GST (Slab)`;
      }
    }

    if (slabCessPct === null) {
      if (line.taxRatePct !== undefined && line.taxRatePct !== "") {
        taxRatePct = toD(line.taxRatePct);
        taxRateLabel = taxRatePct.isZero()
          ? "0% (Nil)"
          : `${fmt(taxRatePct, 0)}% GST`;
      } else if (line.taxRateId && input.availableTaxRates) {
        const found = input.availableTaxRates.find(
          (t) => t.id === line.taxRateId,
        );
        if (found) {
          taxRatePct = toD(found.rate);
          taxRateLabel =
            found.label ||
            (taxRatePct.isZero() ? "0% (Nil)" : `${fmt(taxRatePct, 0)}% GST`);
        }
      } else if (line.taxRateLabel) {
        taxRateLabel = line.taxRateLabel;
        const numMatch = line.taxRateLabel.match(/(\d+(\.\d+)?)/);
        if (numMatch && numMatch[1]) {
          taxRatePct = toD(numMatch[1]);
        }
      }
    }

    const isTaxInclusive =
      line.isTaxInclusive !== undefined
        ? line.isTaxInclusive
        : isGlobalTaxInclusive;

    const effRatePct =
      taxDisabledByReg || isZeroRatedLut ? new Decimal(0) : taxRatePct;
    const effCessPct =
      taxDisabledByReg || isZeroRatedLut
        ? new Decimal(0)
        : (slabCessPct ?? toD(line.cessRatePct ?? 0));
    const effCessPerUnit =
      taxDisabledByReg || isZeroRatedLut
        ? new Decimal(0)
        : new Decimal(line.cessPerUnitPaise ?? 0).dividedBy(100);

    sumGross = sumGross.plus(gross);
    sumNetBeforeDocDisc = sumNetBeforeDocDisc.plus(netBeforeDocDisc);

    intermediate.push({
      input: line,
      qty,
      rate,
      gross,
      lineDiscount,
      netBeforeDocDisc,
      taxRatePct: effRatePct,
      cessRatePct: effCessPct,
      cessPerUnitRupees: effCessPerUnit,
      taxRateLabel:
        effRatePct.isZero() && !taxRatePct.isZero()
          ? "0% (Bill of Supply / LUT)"
          : taxRateLabel,
      isTaxInclusive,
    });
  }

  // 2. Proportional Allocation of Document Discount via Largest-Remainder Method
  const remainingDocDisc = round2(
    docDiscount.greaterThan(sumNetBeforeDocDisc)
      ? sumNetBeforeDocDisc
      : docDiscount,
  );
  const allocatedDocDiscounts =
    sumNetBeforeDocDisc.greaterThan(0) && remainingDocDisc.greaterThan(0)
      ? largestRemainderAllocate(
          remainingDocDisc,
          intermediate.map((l) => l.netBeforeDocDisc),
          2,
        )
      : intermediate.map(() => D(0));

  type WorkingComputedLine = {
    item: IntermediateLine;
    allocatedDocDisc: Decimal;
    netAfterAllDisc: Decimal;
    perUnitCess: Decimal;
    netExPerUnitCess: Decimal;
    taxable: Decimal;
    cgstRate: Decimal;
    sgstRate: Decimal;
    igstRate: Decimal;
    cgst: Decimal;
    sgst: Decimal;
    igst: Decimal;
    adValoremCess: Decimal;
    cess: Decimal;
  };

  const workingLines: WorkingComputedLine[] = intermediate.map((item, i) => {
    const allocatedDocDisc = allocatedDocDiscounts[i] ?? D(0);
    const netAfterAllDisc = round2(
      item.netBeforeDocDisc.minus(allocatedDocDisc),
    );
    const perUnitCess = item.cessPerUnitRupees.gt(0)
      ? round2(item.qty.times(item.cessPerUnitRupees))
      : D(0);
    const netExPerUnitCess =
      item.isTaxInclusive && perUnitCess.gt(0)
        ? Decimal.max(0, netAfterAllDisc.minus(perUnitCess))
        : netAfterAllDisc;

    const totalLinePct = item.taxRatePct.plus(item.cessRatePct);
    const taxable =
      item.isTaxInclusive && !totalLinePct.isZero()
        ? round2(
            netExPerUnitCess.dividedBy(D(1).plus(totalLinePct.dividedBy(100))),
          )
        : round2(netExPerUnitCess);

    return {
      item,
      allocatedDocDisc,
      netAfterAllDisc,
      perUnitCess,
      netExPerUnitCess,
      taxable,
      cgstRate: isInterState ? D(0) : item.taxRatePct.dividedBy(2),
      sgstRate: isInterState ? D(0) : item.taxRatePct.dividedBy(2),
      igstRate: isInterState ? item.taxRatePct : D(0),
      cgst: D(0),
      sgst: D(0),
      igst: D(0),
      adValoremCess: D(0),
      cess: perUnitCess,
    };
  });

  // 2b. Reconcile inclusive base & per-rate bucket GST so line taxes equal rate-bucket GST
  const rateBuckets = new Map<string, WorkingComputedLine[]>();
  for (const wl of workingLines) {
    const key = `${formatMoney(wl.item.taxRatePct)}|${formatMoney(wl.item.cessRatePct)}|${wl.item.isTaxInclusive ? "1" : "0"}`;
    const list = rateBuckets.get(key) ?? [];
    list.push(wl);
    rateBuckets.set(key, list);
  }

  for (const bucketLines of rateBuckets.values()) {
    const sample = bucketLines[0]!;
    const totalPct = sample.item.taxRatePct.plus(sample.item.cessRatePct);
    if (sample.item.isTaxInclusive && !totalPct.isZero()) {
      const divisor = D(1).plus(totalPct.dividedBy(100));
      const bucketInclusive = bucketLines.reduce(
        (s, l) => s.plus(l.netExPerUnitCess),
        D(0),
      );
      const exactBases = bucketLines.map((l) =>
        l.netExPerUnitCess.dividedBy(divisor),
      );
      const targetBucketBase = round2(bucketInclusive.dividedBy(divisor));
      let prefixSum = D(0);
      for (let i = 0; i < bucketLines.length - 1; i += 1) {
        const b = round2(exactBases[i]!);
        bucketLines[i]!.taxable = b;
        prefixSum = prefixSum.plus(b);
      }
      bucketLines[bucketLines.length - 1]!.taxable = round2(
        targetBucketBase.minus(prefixSum),
      );
    }

    const bucketTaxable = bucketLines.reduce((s, l) => s.plus(l.taxable), D(0));

    if (!sample.item.cessRatePct.isZero()) {
      const exactCess = bucketLines.map((l) =>
        l.taxable.times(l.item.cessRatePct).dividedBy(100),
      );
      const targetCess = round2(
        bucketTaxable.times(sample.item.cessRatePct).dividedBy(100),
      );
      const allocCess = allocateExactToTarget(exactCess, targetCess, 2);
      for (let i = 0; i < bucketLines.length; i += 1) {
        bucketLines[i]!.adValoremCess = allocCess[i]!;
        bucketLines[i]!.cess = bucketLines[i]!.adValoremCess.plus(
          bucketLines[i]!.perUnitCess,
        );
      }
    }

    if (!sample.item.taxRatePct.isZero()) {
      if (isInterState) {
        const exactIgst = bucketLines.map((l) =>
          l.taxable.times(l.item.taxRatePct).dividedBy(100),
        );
        const targetIgst = round2(
          bucketTaxable.times(sample.item.taxRatePct).dividedBy(100),
        );
        const allocIgst = allocateExactToTarget(exactIgst, targetIgst, 2);
        for (let i = 0; i < bucketLines.length; i += 1) {
          bucketLines[i]!.igst = allocIgst[i]!;
        }
      } else {
        const halfRate = sample.item.taxRatePct.dividedBy(2);
        const exactHalf = bucketLines.map((l) =>
          l.taxable.times(halfRate).dividedBy(100),
        );
        const targetHalf = round2(bucketTaxable.times(halfRate).dividedBy(100));
        const allocHalf = allocateExactToTarget(exactHalf, targetHalf, 2);
        for (let i = 0; i < bucketLines.length; i += 1) {
          bucketLines[i]!.cgst = allocHalf[i]!;
          bucketLines[i]!.sgst = allocHalf[i]!;
        }
      }
    }

    if (
      sample.item.isTaxInclusive &&
      !totalPct.isZero() &&
      bucketLines.length > 0
    ) {
      const targetInclusive = round2(
        bucketLines.reduce((s, l) => s.plus(l.netAfterAllDisc), D(0)),
      );
      const computedBucketTotal = bucketLines.reduce(
        (s, l) =>
          s.plus(l.taxable).plus(l.cgst).plus(l.sgst).plus(l.igst).plus(l.cess),
        D(0),
      );
      const residual = round2(targetInclusive.minus(computedBucketTotal));
      if (!residual.isZero()) {
        const last = bucketLines[bucketLines.length - 1]!;
        last.taxable = round2(last.taxable.plus(residual));
      }
    }
  }

  const computedLines: ComputedLine[] = [];
  let totalTaxable = D(0);
  let totalCgst = D(0);
  let totalSgst = D(0);
  let totalIgst = D(0);
  let totalCess = D(0);

  const hsnMap = new Map<
    string,
    {
      hsnSac: string;
      taxableAmount: Decimal;
      taxRatePct: Decimal;
      cgstAmount: Decimal;
      sgstAmount: Decimal;
      igstAmount: Decimal;
      cessAmount: Decimal;
    }
  >();

  for (const wl of workingLines) {
    const {
      item,
      allocatedDocDisc,
      taxable,
      cgstRate,
      sgstRate,
      igstRate,
      cgst,
      sgst,
      igst,
      cess,
    } = wl;
    const lineTax = cgst.plus(sgst).plus(igst).plus(cess);
    const lineTotal = isReverseCharge ? taxable : taxable.plus(lineTax);

    totalTaxable = totalTaxable.plus(taxable);
    totalCgst = totalCgst.plus(cgst);
    totalSgst = totalSgst.plus(sgst);
    totalIgst = totalIgst.plus(igst);
    totalCess = totalCess.plus(cess);

    // Group by HSN
    const hsnCode = item.input.hsnSac || (item.input.description ? "—" : "");
    const hsnKey = `${hsnCode}_${formatMoney(item.taxRatePct)}`;
    const existing = hsnMap.get(hsnKey);
    if (existing) {
      existing.taxableAmount = existing.taxableAmount.plus(taxable);
      existing.cgstAmount = existing.cgstAmount.plus(cgst);
      existing.sgstAmount = existing.sgstAmount.plus(sgst);
      existing.igstAmount = existing.igstAmount.plus(igst);
      existing.cessAmount = existing.cessAmount.plus(cess);
    } else {
      hsnMap.set(hsnKey, {
        hsnSac: hsnCode,
        taxableAmount: taxable,
        taxRatePct: item.taxRatePct,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        cessAmount: cess,
      });
    }

    computedLines.push({
      key: item.input.key,
      description: item.input.description,
      hsnSac: item.input.hsnSac || "",
      qty: fmt(item.qty, item.qty.decimalPlaces() > 2 ? 4 : 2),
      unit: item.input.unit || "Nos",
      rate: fmt(item.rate, item.rate.decimalPlaces() > 2 ? 4 : 2),
      grossAmount: fmt(item.gross),
      lineDiscount: fmt(item.lineDiscount),
      allocatedDocDiscount: fmt(allocatedDocDisc),
      taxableValue: fmt(taxable),
      taxRatePct: fmt(item.taxRatePct),
      taxRateLabel: item.taxRateLabel,
      cgstRate: fmt(cgstRate),
      cgstAmount: fmt(cgst),
      sgstRate: fmt(sgstRate),
      sgstAmount: fmt(sgst),
      igstRate: fmt(igstRate),
      igstAmount: fmt(igst),
      cessRate: fmt(item.cessRatePct),
      cessAmount: fmt(cess),
      lineTotal: fmt(lineTotal),
    });
  }

  // 3. Totals and Round-Off
  const totalTax = totalCgst.plus(totalSgst).plus(totalIgst).plus(totalCess);
  if (isReverseCharge && totalTax.gt(0)) {
    warnings.push(
      `Reverse Charge Mechanism (RCM) applies: ₹${fmt(totalTax)} GST payable directly to Government by recipient.`,
    );
  }
  const counterpartyTax = isReverseCharge ? new Decimal(0) : totalTax;
  const unroundedGrand = totalTaxable.plus(counterpartyTax).plus(charges);

  const roundOff =
    input.roundOffOverride !== undefined && input.roundOffOverride !== null
      ? toD(input.roundOffOverride)
      : unroundedGrand.round().minus(unroundedGrand);

  const grandTotal = unroundedGrand.plus(roundOff);

  const totals = {
    subtotal: fmt(sumGross),
    lineDiscountTotal: fmt(
      intermediate.reduce((acc, l) => acc.plus(l.lineDiscount), new Decimal(0)),
    ),
    docDiscountTotal: fmt(remainingDocDisc),
    totalDiscount: fmt(
      intermediate
        .reduce((acc, l) => acc.plus(l.lineDiscount), new Decimal(0))
        .plus(remainingDocDisc),
    ),
    taxableAmount: fmt(totalTaxable),
    cgstTotal: fmt(totalCgst),
    sgstTotal: fmt(totalSgst),
    igstTotal: fmt(totalIgst),
    cessTotal: fmt(totalCess),
    totalTax: fmt(totalTax),
    charges: fmt(charges),
    tcsAmount: "0.00",
    tdsAmount: "0.00",
    rcmTax: isReverseCharge ? fmt(totalTax) : "0.00",
    roundOff: fmt(roundOff),
    grandTotal: fmt(grandTotal),
    amountInWords: numberToIndianWords(fmt(grandTotal)),
  };

  // 4. HSN Summary Array
  const taxSummaryByHsn: ComputedHsnSummary[] = Array.from(hsnMap.values()).map(
    (h) => ({
      hsnSac: h.hsnSac,
      taxableAmount: fmt(h.taxableAmount),
      taxRatePct: fmt(h.taxRatePct),
      cgstAmount: fmt(h.cgstAmount),
      sgstAmount: fmt(h.sgstAmount),
      igstAmount: fmt(h.igstAmount),
      cessAmount: fmt(h.cessAmount),
      totalTax: fmt(
        h.cgstAmount.plus(h.sgstAmount).plus(h.igstAmount).plus(h.cessAmount),
      ),
    }),
  );

  // 5. Double-Entry Journal Postings (To the Paisa)
  const journal: ComputedJournalLine[] = [];
  const partyAccountName =
    input.ledgerAccounts?.partyName ||
    (docType === "purchase" || docType === "purchase-return"
      ? "Sundry Creditors (Supplier)"
      : "Sundry Debtors (Customer)");
  const partyAccountId =
    input.ledgerAccounts?.partyAccountId || "party-ledger-id";
  const valueAccountId =
    docType === "purchase" || docType === "purchase-return"
      ? input.ledgerAccounts?.purchaseAccountId || "purchase-ledger-id"
      : input.ledgerAccounts?.salesAccountId || "sales-ledger-id";
  const valueAccountName =
    docType === "purchase" || docType === "purchase-return"
      ? "Purchase Account"
      : "Sales Account";
  const isItemVoucher =
    docType === "sale" ||
    docType === "purchase" ||
    docType === "sale-return" ||
    docType === "purchase-return";
  const isPartyDebit = docType === "sale" || docType === "purchase-return";
  const isPurchaseSide =
    docType === "purchase" || docType === "purchase-return";

  if (isItemVoucher) {
    // Party line (Customer Dr on Sale / Supplier Cr on Purchase; flipped on returns)
    journal.push({
      accountId: partyAccountId,
      ledgerName: partyAccountName,
      debit: isPartyDebit ? totals.grandTotal : "0.00",
      credit: isPartyDebit ? "0.00" : totals.grandTotal,
      role: "party",
    });

    // Taxable Value line (Sales Cr / Purchase Dr; flipped on returns)
    if (!totalTaxable.isZero()) {
      journal.push({
        accountId: valueAccountId,
        ledgerName: valueAccountName,
        debit: isPartyDebit ? "0.00" : totals.taxableAmount,
        credit: isPartyDebit ? totals.taxableAmount : "0.00",
        role: "value",
      });
    }

    // Charges line (Freight / Additional Charges)
    if (!charges.isZero()) {
      journal.push({
        accountId: "charges-id",
        ledgerName: "Additional Charges",
        debit: isPartyDebit ? "0.00" : totals.charges,
        credit: isPartyDebit ? totals.charges : "0.00",
        role: "other",
      });
    }

    // GST tax components (Output on sale side, Input on purchase side;
    // on sale-side RCM, buyer remits GST so seller's books do not post Output GST).
    const postGstLines = !isReverseCharge || isPurchaseSide;
    if (postGstLines) {
      const taxPrefix = isPurchaseSide ? "Input" : "Output";
      const taxIdPrefix = isPurchaseSide ? "input" : "output";
      const taxHeads: Array<{
        key: string;
        label: string;
        amt: Decimal;
        str: string;
      }> = [
        {
          key: "cgst",
          label: `${taxPrefix} CGST`,
          amt: totalCgst,
          str: totals.cgstTotal,
        },
        {
          key: "sgst",
          label: `${taxPrefix} SGST`,
          amt: totalSgst,
          str: totals.sgstTotal,
        },
        {
          key: "igst",
          label: `${taxPrefix} IGST`,
          amt: totalIgst,
          str: totals.igstTotal,
        },
        {
          key: "cess",
          label: `${taxPrefix} Cess`,
          amt: totalCess,
          str: totals.cessTotal,
        },
      ];
      for (const th of taxHeads) {
        if (th.amt.isZero()) continue;
        journal.push({
          accountId: `${taxIdPrefix}-${th.key}-id`,
          ledgerName: th.label,
          debit: isPartyDebit ? "0.00" : th.str,
          credit: isPartyDebit ? th.str : "0.00",
          role: "tax",
        });
      }
      if (isReverseCharge && isPurchaseSide && !totalTax.isZero()) {
        journal.push({
          accountId: "rcm-payable-id",
          ledgerName: "RCM Payable",
          debit: isPartyDebit ? totals.totalTax : "0.00",
          credit: isPartyDebit ? "0.00" : totals.totalTax,
          role: "tax",
        });
      }
    }

    // Round Off Ledger
    if (!roundOff.isZero()) {
      const roundPositive = roundOff.isPositive();
      const roundOnCredit = isPartyDebit ? roundPositive : !roundPositive;
      journal.push({
        accountId: "round-off-id",
        ledgerName: "Round Off",
        debit: roundOnCredit ? "0.00" : fmt(roundOff.abs()),
        credit: roundOnCredit ? fmt(roundOff.abs()) : "0.00",
        role: "round_off",
      });
    }
  }

  return {
    lines: computedLines,
    totals,
    taxSummaryByHsn,
    journal,
    warnings,
  };
}
