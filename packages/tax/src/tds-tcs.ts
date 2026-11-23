import Decimal from "decimal.js";

const MONEY = Decimal.ROUND_HALF_UP;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export type StatutoryTaxKind = "tds" | "tcs";

export type TdsTcsRule = {
  code: string;
  kind: StatutoryTaxKind;
  legacySection: string;
  newActRef: string;
  label: string;
  ratePercent: string;
  noPanRatePercent: string;
  singleThreshold: string;
  annualThreshold: string;
  monthlyThreshold?: string;
  defaultLedgerName: {
    purchase: string;
    sale: string;
  };
  isRepealed?: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
  lastVerified: string;
  sourceUrl: string;
  status: "AI-VERIFIED" | "ENGINEERING-VERIFIED";
  note?: string;
};

/**
 * Verified Indian FY 2026-27 TDS/TCS rates (Income-tax Act, 2025 Sec. 393 & 394
 * with legacy Income-tax Act, 1961 Section references).
 */
export const TDS_TCS_RULES: readonly TdsTcsRule[] = [
  {
    code: "194C_IND",
    kind: "tds",
    legacySection: "194C",
    newActRef: "Sec. 393(1) Table Sl. No. 6(i) ITA 2025",
    label: "194C — Contractors (Individual / HUF) (1%)",
    ratePercent: "1.00",
    noPanRatePercent: "20.00",
    singleThreshold: "30000.00",
    annualThreshold: "100000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194C_OTH",
    kind: "tds",
    legacySection: "194C",
    newActRef: "Sec. 393(1) Table Sl. No. 6(i) ITA 2025",
    label: "194C — Contractors (Company / Firm / Others) (2%)",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "30000.00",
    annualThreshold: "100000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194J_TECH",
    kind: "tds",
    legacySection: "194J(1)(a)/(b)",
    newActRef: "Sec. 393(1) Table Sl. No. 6(iii) ITA 2025",
    label: "194J — Technical Services / Call Centre / Film Royalty (2%)",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "50000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.tdscpc.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194J_PROF",
    kind: "tds",
    legacySection: "194J(1)(a)/(ba)",
    newActRef: "Sec. 393(1) Table Sl. No. 6(iii) ITA 2025",
    label: "194J — Professional Fees / Non-Tech Royalty / Director Fees (10%)",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "50000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.tdscpc.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194H",
    kind: "tds",
    legacySection: "194H",
    newActRef: "Sec. 393(1) Table Sl. No. 1 ITA 2025",
    label: "194H — Commission or Brokerage (2%)",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194I_PM",
    kind: "tds",
    legacySection: "194I(a)",
    newActRef: "Sec. 393(1) Table Sl. No. 2 ITA 2025",
    label: "194I(a) — Rent: Plant, Machinery or Equipment (2%)",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    monthlyThreshold: "50000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.tdscpc.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194I_LB",
    kind: "tds",
    legacySection: "194I(b)",
    newActRef: "Sec. 393(1) Table Sl. No. 2 ITA 2025",
    label: "194I(b) — Rent: Land, Building or Furniture (10%)",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    monthlyThreshold: "50000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.tdscpc.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194Q",
    kind: "tds",
    legacySection: "194Q",
    newActRef: "Sec. 393(1) Purchase of Goods ITA 2025",
    label: "194Q — Purchase of Goods > ₹50L (0.1%)",
    ratePercent: "0.10",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "5000000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
    note: "Applies when buyer previous FY turnover > ₹10 Cr; no-PAN cap 5%.",
  },
  {
    code: "194O",
    kind: "tds",
    legacySection: "194O",
    newActRef: "Sec. 393(1) E-Commerce Operator ITA 2025",
    label: "194O — E-Commerce Operator Payment (0.1%)",
    ratePercent: "0.10",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "500000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194A",
    kind: "tds",
    legacySection: "194A",
    newActRef: "Sec. 393(1) Table Sl. No. 5 ITA 2025",
    label: "194A — Interest Other than Securities (10%)",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "10000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194D_IND",
    kind: "tds",
    legacySection: "194D",
    newActRef: "Sec. 393(1) ITA 2025",
    label: "194D — Insurance Commission (Individual/HUF) (2%)",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.tdscpc.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194D_OTH",
    kind: "tds",
    legacySection: "194D",
    newActRef: "Sec. 393(1) ITA 2025",
    label: "194D — Insurance Commission (Company/Others) (10%)",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.tdscpc.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "194DA",
    kind: "tds",
    legacySection: "194DA",
    newActRef: "Sec. 393(1) ITA 2025",
    label: "194DA — Life Insurance Policy Payouts (2%)",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "100000.00",
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_SCRAP",
    kind: "tcs",
    legacySection: "206C(1)",
    newActRef: "Sec. 394 ITA 2025",
    label: "206C(1) / Sec. 394 — TCS on Scrap / Waste (1%)",
    ratePercent: "1.00",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_TIMBER",
    kind: "tcs",
    legacySection: "206C(1)",
    newActRef: "Sec. 394 ITA 2025",
    label: "206C(1) / Sec. 394 — TCS on Timber (Forest Lease) (2.5%)",
    ratePercent: "2.50",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_LIQ",
    kind: "tcs",
    legacySection: "206C(1)",
    newActRef: "Sec. 394 ITA 2025",
    label: "206C(1) / Sec. 394 — TCS on Alcoholic Liquor (1%)",
    ratePercent: "1.00",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    effectiveFrom: "2026-04-01",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_1H",
    kind: "tcs",
    legacySection: "206C(1H)",
    newActRef: "Withdrawn Finance Act 2025 (w.e.f. 01-04-2025)",
    label: "206C(1H) — Sale of Goods (WITHDRAWN w.e.f. 1 Apr 2025)",
    ratePercent: "0.00",
    noPanRatePercent: "0.00",
    singleThreshold: "0.00",
    annualThreshold: "5000000.00",
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    isRepealed: true,
    effectiveFrom: "2020-10-01",
    effectiveTo: "2025-03-31",
    lastVerified: "2026-11-17",
    sourceUrl: "https://www.incometax.gov.in/",
    status: "AI-VERIFIED",
    note: "Omitted by Finance Act 2025 w.e.f. 01-04-2025; prefer 194Q on buyer side.",
  },
];

export function findTdsTcsRule(
  code: string | null | undefined,
): TdsTcsRule | null {
  if (!code) return null;
  return TDS_TCS_RULES.find((r) => r.code === code) ?? null;
}

export function isValidPan(pan: string | null | undefined): boolean {
  if (!pan) return false;
  return PAN_REGEX.test(pan.trim().toUpperCase());
}

/** Extract PAN from a 15-char GSTIN if valid, or validate standalone PAN. */
export function resolvePartyPan(args: {
  pan?: string | null;
  gstin?: string | null;
}): string | null {
  const direct = args.pan?.trim().toUpperCase();
  if (direct && PAN_REGEX.test(direct)) return direct;
  const g = args.gstin?.trim().toUpperCase();
  if (g && g.length === 15) {
    const embedded = g.slice(2, 12);
    if (PAN_REGEX.test(embedded)) return embedded;
  }
  return null;
}

export type ComputedStatutoryTax = {
  rule: TdsTcsRule | null;
  sectionCode: string;
  statutoryRef: string;
  kind: StatutoryTaxKind;
  baseAmount: string;
  ratePercent: string;
  taxAmount: string;
  panMissing: boolean;
  partyPan: string | null;
  warning: string | null;
};

export function computeTdsOrTcs(args: {
  kind: StatutoryTaxKind;
  sectionCode?: string | null;
  baseAmount: string;
  overrideRatePercent?: string | null;
  partyPan?: string | null;
  partyGstin?: string | null;
}): ComputedStatutoryTax {
  const base = new Decimal(args.baseAmount || "0");
  const partyPan = resolvePartyPan({
    pan: args.partyPan,
    gstin: args.partyGstin,
  });
  const panMissing = !partyPan;
  const rule = findTdsTcsRule(args.sectionCode);

  if (base.lte(0) || (!rule && !args.overrideRatePercent)) {
    return {
      rule,
      sectionCode: rule?.code ?? args.sectionCode ?? "",
      statutoryRef: rule?.newActRef ?? "",
      kind: args.kind,
      baseAmount: base.toFixed(2),
      ratePercent: "0.00",
      taxAmount: "0.00",
      panMissing: false,
      partyPan,
      warning: null,
    };
  }

  let effectiveRate: Decimal;
  let warning: string | null = null;
  if (rule?.isRepealed) {
    effectiveRate = new Decimal(0);
    warning = rule.note ?? "This section was withdrawn w.e.f. 1 April 2025.";
  } else if (
    args.overrideRatePercent !== undefined &&
    args.overrideRatePercent !== null &&
    args.overrideRatePercent !== ""
  ) {
    effectiveRate = new Decimal(args.overrideRatePercent);
  } else if (rule) {
    effectiveRate = new Decimal(
      panMissing ? rule.noPanRatePercent : rule.ratePercent,
    );
    if (panMissing) {
      warning = `Party PAN missing — higher rate (${effectiveRate.toFixed(2)}%) applied per Sec. 206AA / ITA 2025.`;
    }
  } else {
    effectiveRate = new Decimal(0);
  }

  const taxAmount = base
    .times(effectiveRate)
    .dividedBy(100)
    .toDecimalPlaces(2, MONEY);

  return {
    rule,
    sectionCode: rule?.code ?? args.sectionCode ?? "CUSTOM",
    statutoryRef: rule?.newActRef ?? "Custom statutory rate",
    kind: args.kind,
    baseAmount: base.toFixed(2),
    ratePercent: effectiveRate.toFixed(2),
    taxAmount: taxAmount.toFixed(2),
    panMissing,
    partyPan,
    warning,
  };
}

export type ChargeGstInput = {
  amount: string;
  gstHandling: "follow_principal" | "sac_rate" | "none";
  sacRatePercent?: string;
};

export type PrincipalTaxLineInput = {
  taxableValue: string;
  gstRatePercent: string;
};

export type ComputedChargeTax = {
  taxableAmount: string;
  effectiveRatePercent: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalTax: string;
};

/**
 * CGST Act Sec. 8(a) & Sec. 15(2)(c) composite supply rule:
 * - `follow_principal`: Ancillary charge inherits weighted average GST rate of principal items
 *   (or allocates proportionally across rate slabs so total GST matches composite invoice rate).
 * - `sac_rate`: Uses charge's own SAC rate.
 */
export function computeChargeGst(
  charge: ChargeGstInput,
  principalLines: PrincipalTaxLineInput[],
  isInterState: boolean,
): ComputedChargeTax {
  const amt = new Decimal(charge.amount || "0").toDecimalPlaces(2, MONEY);
  if (amt.lte(0) || charge.gstHandling === "none") {
    return {
      taxableAmount: amt.toFixed(2),
      effectiveRatePercent: "0.00",
      cgst: "0.00",
      sgst: "0.00",
      igst: "0.00",
      totalTax: "0.00",
    };
  }

  let totalTax = new Decimal(0);
  let effectiveRate = new Decimal(0);

  if (charge.gstHandling === "sac_rate") {
    effectiveRate = new Decimal(charge.sacRatePercent || "0");
    totalTax = amt
      .times(effectiveRate)
      .dividedBy(100)
      .toDecimalPlaces(2, MONEY);
  } else {
    const totalPrincipal = principalLines.reduce(
      (s, l) => s.plus(new Decimal(l.taxableValue || "0")),
      new Decimal(0),
    );
    if (totalPrincipal.gt(0)) {
      const weightedTax = principalLines.reduce((s, l) => {
        const lineTaxable = new Decimal(l.taxableValue || "0");
        const rate = new Decimal(l.gstRatePercent || "0");
        const share = amt.times(lineTaxable).dividedBy(totalPrincipal);
        return s.plus(share.times(rate).dividedBy(100));
      }, new Decimal(0));
      totalTax = weightedTax.toDecimalPlaces(2, MONEY);
      effectiveRate = totalTax
        .times(100)
        .dividedBy(amt)
        .toDecimalPlaces(2, MONEY);
    }
  }

  if (isInterState) {
    return {
      taxableAmount: amt.toFixed(2),
      effectiveRatePercent: effectiveRate.toFixed(2),
      cgst: "0.00",
      sgst: "0.00",
      igst: totalTax.toFixed(2),
      totalTax: totalTax.toFixed(2),
    };
  }

  const halfTax =
    charge.gstHandling === "sac_rate"
      ? amt
          .times(effectiveRate.dividedBy(2))
          .dividedBy(100)
          .toDecimalPlaces(2, MONEY)
      : totalTax.dividedBy(2).toDecimalPlaces(2, MONEY);
  const cgst = halfTax;
  const sgst = halfTax;
  const combinedIntraTax = cgst.plus(sgst);
  return {
    taxableAmount: amt.toFixed(2),
    effectiveRatePercent: effectiveRate.toFixed(2),
    cgst: cgst.toFixed(2),
    sgst: sgst.toFixed(2),
    igst: "0.00",
    totalTax: combinedIntraTax.toFixed(2),
  };
}
