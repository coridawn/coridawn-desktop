import Decimal from "decimal.js";

Decimal.set({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpPos: 40,
  toExpNeg: -20,
});

const MONEY = Decimal.ROUND_HALF_UP;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** Format Decimal with explicit ROUND_HALF_UP and fixed decimal places (Money Law I19). */
export function formatStatutoryDecimal(value: Decimal, dp = 2): string {
  const rounded = value.toDecimalPlaces(dp, MONEY);
  const normalized = rounded.isZero() ? new Decimal(0) : rounded;
  const raw = normalized.toString();
  if (dp <= 0) return raw;
  const [whole = "0", frac = ""] = raw.split(".");
  return `${whole}.${frac.padEnd(dp, "0").slice(0, dp)}`;
}

export type StatutoryTaxKind = "tds" | "tcs";
export type StatutoryRegime = "ita1961" | "ita2025";
export type ThresholdKind =
  | "per_payment"
  | "per_month"
  | "annual_aggregate"
  | "single_and_aggregate";
export type VerificationStatus = "official-source-verified" | "pending-source";

export const ITA_2025_EFFECTIVE_DATE = "2026-04-01";
export const SECTION_206C_1H_REPEAL_DATE = "2025-04-01";
export const SEC_194Q_TURNOVER_THRESHOLD = "100000000.00"; // Rs 10 crore

export type TdsTcsRule = {
  code: string;
  kind: StatutoryTaxKind;
  regime: StatutoryRegime;
  legacySection: string;
  ita1961Ref: string;
  newActRef: string;
  /** NULL until loaded from the official CBDT/incometax.gov.in code table (DEC-01). */
  paymentCode: string | null;
  nature: string;
  label: string;
  thresholdKind: ThresholdKind;
  ratePercent: string;
  otherPayeeRatePercent?: string;
  noPanRatePercent: string;
  singleThreshold: string;
  annualThreshold: string;
  monthlyThreshold?: string;
  /** True when Sec. 194Q applies only on the excess over threshold. */
  deductOnExcessOnly?: boolean;
  /** Buyer turnover gate (e.g. > Rs 10 crore for 194Q). */
  turnoverGate?: string | null;
  /** True for 194C/194H/194I/194J/194A; false for 194IB/194M. */
  smallPayerExemptible: boolean;
  defaultLedgerName: {
    purchase: string;
    sale: string;
  };
  isRepealed?: boolean;
  effectiveFrom: string;
  effectiveTo?: string | null;
  lastVerified: string | null;
  sourceUrl: string;
  verificationStatus: VerificationStatus;
  status: "AI-VERIFIED" | "ENGINEERING-VERIFIED";
  note?: string;
};

/**
 * Resolve statutory tax regime by voucher date (DEC-01):
 * - Dates before 2026-04-01 use ITA 1961 sections
 * - Dates on/after 2026-04-01 use ITA 2025 Sec. 393 (TDS) / Sec. 394 (TCS)
 */
export function resolveStatutoryRegimeForDate(
  dateIso?: string | null,
): StatutoryRegime {
  const effectiveDate = dateIso?.trim() || ITA_2025_EFFECTIVE_DATE;
  return effectiveDate < ITA_2025_EFFECTIVE_DATE ? "ita1961" : "ita2025";
}

/**
 * Resolve Indian Financial Year bounds (YYYY-04-01 .. (YYYY+1)-03-31) for an ISO date.
 */
export function getIndianFyBounds(dateIso: string): {
  fyStart: string;
  fyEnd: string;
  monthStart: string;
  monthEnd: string;
} {
  const clean = dateIso.slice(0, 10);
  const [yStr = "2026", mStr = "04"] = clean.split("-");
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const fyStartYear = m >= 4 ? y : y - 1;
  const fyEndYear = fyStartYear + 1;
  const monthStart = `${yStr}-${mStr}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthEnd = `${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}`;
  return {
    fyStart: `${fyStartYear}-04-01`,
    fyEnd: `${fyEndYear}-03-31`,
    monthStart,
    monthEnd,
  };
}

/**
 * Seeded DEC-01 statutory rules covering FY 2025-26 (ITA 1961) and FY 2026-27+ (ITA 2025).
 * Payment codes are kept NULL and verificationStatus = 'pending-source' until loaded
 * directly from official CBDT/incometax.gov.in PDFs (DEC-01).
 */
export const TDS_TCS_RULES: readonly TdsTcsRule[] = [
  {
    code: "194C_IND",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194C",
    ita1961Ref: "Sec. 194C (Individual / HUF) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 6(i) ITA 2025",
    paymentCode: null,
    nature: "Payments to Contractors (Individual / HUF)",
    label: "194C — Contractors (Individual / HUF) (1%)",
    thresholdKind: "single_and_aggregate",
    ratePercent: "1.00",
    noPanRatePercent: "20.00",
    singleThreshold: "30000.00",
    annualThreshold: "100000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194C_OTH",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194C",
    ita1961Ref: "Sec. 194C (Company / Firm / Others) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 6(i) ITA 2025",
    paymentCode: null,
    nature: "Payments to Contractors (Company / Firm / Others)",
    label: "194C — Contractors (Company / Firm / Others) (2%)",
    thresholdKind: "single_and_aggregate",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "30000.00",
    annualThreshold: "100000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194J_TECH",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194J(1)(a)/(b)",
    ita1961Ref: "Sec. 194J(1)(a) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 6(iii) ITA 2025",
    paymentCode: null,
    nature: "Technical Services / Call Centre / Film Royalty",
    label: "194J — Technical Services / Call Centre / Film Royalty (2%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "50000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.tdscpc.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194J_PROF",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194J(1)(a)/(ba)",
    ita1961Ref: "Sec. 194J(1)(b) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 6(iii) ITA 2025",
    paymentCode: null,
    nature: "Professional Fees / Non-Tech Royalty / Director Fees",
    label: "194J — Professional Fees / Non-Tech Royalty / Director Fees (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "50000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.tdscpc.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194H",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194H",
    ita1961Ref: "Sec. 194H ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 1 ITA 2025",
    paymentCode: null,
    nature: "Commission or Brokerage",
    label: "194H — Commission or Brokerage (2%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194I_PM",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194I(a)",
    ita1961Ref: "Sec. 194I(a) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 2 ITA 2025",
    paymentCode: null,
    nature: "Rent of Plant, Machinery or Equipment",
    label: "194I(a) — Rent: Plant, Machinery or Equipment (2%)",
    thresholdKind: "per_month",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    monthlyThreshold: "50000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.tdscpc.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194I_LB",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194I(b)",
    ita1961Ref: "Sec. 194I(b) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 2 ITA 2025",
    paymentCode: null,
    nature: "Rent of Land, Building or Furniture",
    label: "194I(b) — Rent: Land, Building or Furniture (10%)",
    thresholdKind: "per_month",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    monthlyThreshold: "50000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.tdscpc.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194IB",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194-IB",
    ita1961Ref: "Sec. 194-IB ITA 1961",
    newActRef: "Sec. 393(1) Rent by Specified Ind/HUF ITA 2025",
    paymentCode: null,
    nature: "Rent Paid by Individual / HUF (Non-Tax Audit)",
    label: "194IB — Rent by Individuals/HUF > ₹50,000/month (2%)",
    thresholdKind: "per_month",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    monthlyThreshold: "50000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194M",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194M",
    ita1961Ref: "Sec. 194M ITA 1961",
    newActRef: "Sec. 393(1) Contract/Prof by Ind/HUF ITA 2025",
    paymentCode: null,
    nature: "Contract / Commission / Professional Fees by Non-Audit Ind/HUF",
    label: "194M — Contract / Fees by Individuals/HUF > ₹50L (2%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "5000000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194Q",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194Q",
    ita1961Ref: "Sec. 194Q ITA 1961",
    newActRef: "Sec. 393(1) Purchase of Goods ITA 2025",
    paymentCode: null,
    nature: "Purchase of Goods > ₹50 Lakh",
    label: "194Q — Purchase of Goods > ₹50L (0.1%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "0.10",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "5000000.00",
    deductOnExcessOnly: true,
    turnoverGate: SEC_194Q_TURNOVER_THRESHOLD,
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
    note: "Applies on purchase sums exceeding ₹50 lakh per seller per FY when buyer prior-FY turnover > ₹10 Cr; no-PAN cap 5%.",
  },
  {
    code: "194T",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194T",
    ita1961Ref: "Sec. 194T ITA 1961",
    newActRef: "Sec. 393(3) Partner Payments ITA 2025",
    paymentCode: null,
    nature: "Payments to Partners (Salary, Remuneration, Commission, Bonus, Interest)",
    label: "194T — Payments to Firm Partners > ₹20,000 (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194O",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194O",
    ita1961Ref: "Sec. 194O ITA 1961",
    newActRef: "Sec. 393(1) E-Commerce Operator ITA 2025",
    paymentCode: null,
    nature: "E-Commerce Operator Payment",
    label: "194O — E-Commerce Operator Payment (0.1%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "0.10",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "500000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194A",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194A",
    ita1961Ref: "Sec. 194A (Others) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 5 ITA 2025",
    paymentCode: null,
    nature: "Interest Other than Securities (Non-Bank)",
    label: "194A — Interest Other than Securities (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "10000.00",
    smallPayerExemptible: true,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194A_BANK",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194A(1)(i)",
    ita1961Ref: "Sec. 194A(1)(i) Bank Interest (Non-Senior) ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 5 (Bank) ITA 2025",
    paymentCode: null,
    nature: "Bank / Co-op / Post Office Interest (Non-Senior)",
    label: "194A — Bank / Co-op Interest Non-Senior (> ₹50,000) (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "50000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194A_SENIOR",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194A(1)(i)",
    ita1961Ref: "Sec. 194A(1)(i) Senior Citizen Bank Interest ITA 1961",
    newActRef: "Sec. 393(1) Table Sl. No. 5 (Senior) ITA 2025",
    paymentCode: null,
    nature: "Bank / Co-op / Post Office Interest (Senior Citizen)",
    label: "194A — Bank Interest Senior Citizen (> ₹1,00,000) (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "100000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "193",
    kind: "tds",
    regime: "ita2025",
    legacySection: "193",
    ita1961Ref: "Sec. 193 ITA 1961",
    newActRef: "Sec. 393(1) Interest on Securities ITA 2025",
    paymentCode: null,
    nature: "Interest on Securities",
    label: "193 — Interest on Securities > ₹10,000 (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "10000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194",
    ita1961Ref: "Sec. 194 (Dividends) ITA 1961",
    newActRef: "Sec. 393(1) Dividends ITA 2025",
    paymentCode: null,
    nature: "Dividends",
    label: "194 — Dividends > ₹10,000 (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "10000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194B",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194B",
    ita1961Ref: "Sec. 194B ITA 1961",
    newActRef: "Sec. 393(1) Winnings from Lottery / Games ITA 2025",
    paymentCode: null,
    nature: "Winnings from Lottery / Crossword Puzzle / Card Game",
    label: "194B — Winnings > ₹10,000 per transaction (30%)",
    thresholdKind: "per_payment",
    ratePercent: "30.00",
    noPanRatePercent: "30.00",
    singleThreshold: "10000.00",
    annualThreshold: "0.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194D_IND",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194D",
    ita1961Ref: "Sec. 194D (Ind/HUF) ITA 1961",
    newActRef: "Sec. 393(1) ITA 2025",
    paymentCode: null,
    nature: "Insurance Commission (Individual/HUF)",
    label: "194D — Insurance Commission (Individual/HUF) (2%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.tdscpc.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194D_OTH",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194D",
    ita1961Ref: "Sec. 194D (Company/Others) ITA 1961",
    newActRef: "Sec. 393(1) ITA 2025",
    paymentCode: null,
    nature: "Insurance Commission (Company/Others)",
    label: "194D — Insurance Commission (Company/Others) (10%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "10.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.tdscpc.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194G",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194G",
    ita1961Ref: "Sec. 194G ITA 1961",
    newActRef: "Sec. 393(1) Lottery Commission ITA 2025",
    paymentCode: null,
    nature: "Commission on Sale of Lottery Tickets",
    label: "194G — Lottery Ticket Commission > ₹20,000 (2%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "20000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "194DA",
    kind: "tds",
    regime: "ita2025",
    legacySection: "194DA",
    ita1961Ref: "Sec. 194DA ITA 1961",
    newActRef: "Sec. 393(1) ITA 2025",
    paymentCode: null,
    nature: "Life Insurance Policy Payouts",
    label: "194DA — Life Insurance Policy Payouts (2%)",
    thresholdKind: "annual_aggregate",
    ratePercent: "2.00",
    noPanRatePercent: "20.00",
    singleThreshold: "0.00",
    annualThreshold: "100000.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TDS Payable", sale: "TDS Receivable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_SCRAP",
    kind: "tcs",
    regime: "ita2025",
    legacySection: "206C(1)",
    ita1961Ref: "Sec. 206C(1) ITA 1961",
    newActRef: "Sec. 394 ITA 2025",
    paymentCode: null,
    nature: "TCS on Scrap / Waste",
    label: "206C(1) / Sec. 394 — TCS on Scrap / Waste (1%)",
    thresholdKind: "per_payment",
    ratePercent: "1.00",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_TIMBER",
    kind: "tcs",
    regime: "ita2025",
    legacySection: "206C(1)",
    ita1961Ref: "Sec. 206C(1) ITA 1961",
    newActRef: "Sec. 394 ITA 2025",
    paymentCode: null,
    nature: "TCS on Timber (Forest Lease)",
    label: "206C(1) / Sec. 394 — TCS on Timber (Forest Lease) (2.5%)",
    thresholdKind: "per_payment",
    ratePercent: "2.50",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_LIQ",
    kind: "tcs",
    regime: "ita2025",
    legacySection: "206C(1)",
    ita1961Ref: "Sec. 206C(1) ITA 1961",
    newActRef: "Sec. 394 ITA 2025",
    paymentCode: null,
    nature: "TCS on Alcoholic Liquor",
    label: "206C(1) / Sec. 394 — TCS on Alcoholic Liquor (1%)",
    thresholdKind: "per_payment",
    ratePercent: "1.00",
    noPanRatePercent: "5.00",
    singleThreshold: "0.00",
    annualThreshold: "0.00",
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    effectiveFrom: "2025-04-01",
    effectiveTo: null,
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
  },
  {
    code: "206C_1H",
    kind: "tcs",
    regime: "ita1961",
    legacySection: "206C(1H)",
    ita1961Ref: "Sec. 206C(1H) ITA 1961 (Withdrawn w.e.f. 2025-04-01)",
    newActRef: "Withdrawn Finance Act 2025 (w.e.f. 01-04-2025)",
    paymentCode: null,
    nature: "TCS on Sale of Goods > ₹50 Lakh",
    label: "206C(1H) — Sale of Goods (WITHDRAWN w.e.f. 1 Apr 2025)",
    thresholdKind: "annual_aggregate",
    ratePercent: "0.10",
    noPanRatePercent: "1.00",
    singleThreshold: "0.00",
    annualThreshold: "5000000.00",
    deductOnExcessOnly: true,
    smallPayerExemptible: false,
    defaultLedgerName: { purchase: "TCS Receivable", sale: "TCS Payable" },
    isRepealed: true,
    effectiveFrom: "2020-10-01",
    effectiveTo: "2025-03-31",
    lastVerified: null,
    sourceUrl: "https://www.incometax.gov.in/",
    verificationStatus: "pending-source",
    status: "AI-VERIFIED",
    note: "Omitted by Finance Act 2025 w.e.f. 01-04-2025; inactive for dates on/after 2025-04-01.",
  },
];

export function findTdsTcsRule(
  code: string | null | undefined,
  dateIso?: string | null,
): TdsTcsRule | null {
  if (!code) return null;
  const hit = TDS_TCS_RULES.find((r) => r.code === code) ?? null;
  if (!hit) return null;
  const regime = resolveStatutoryRegimeForDate(dateIso);
  return {
    ...hit,
    regime,
  };
}

export function isHigherRate206AbApplicable(dateIso?: string | null): boolean {
  const effective = dateIso?.trim() || ITA_2025_EFFECTIVE_DATE;
  return effective < SECTION_206C_1H_REPEAL_DATE;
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

export interface Sec197CertificateInput {
  certificateNumber: string;
  lowerRatePercent: string;
  maxAmount?: string | null;
  utilizedAmount?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
}

export type ComputedStatutoryTax = {
  rule: TdsTcsRule | null;
  regime: StatutoryRegime;
  sectionCode: string;
  legacySection: string;
  statutoryRef: string;
  paymentCode: string | null;
  verificationStatus: VerificationStatus;
  kind: StatutoryTaxKind;
  baseAmount: string;
  taxableBase: string;
  ratePercent: string;
  taxAmount: string;
  thresholdCrossed: boolean;
  exemptReason: string | null;
  panMissing: boolean;
  partyPan: string | null;
  sec197Applied: boolean;
  sec197CertificateNo: string | null;
  warning: string | null;
};

export function computeTdsOrTcs(args: {
  kind: StatutoryTaxKind;
  sectionCode?: string | null;
  date?: string | null;
  baseAmount: string;
  overrideRatePercent?: string | null;
  partyPan?: string | null;
  partyGstin?: string | null;
  /** Prior posted taxable amount for same (company, party PAN/ledger, section, FY). */
  cumulativeFyPaid?: string | null;
  /** Prior tax already deducted for same (company, party PAN/ledger, section, FY). */
  priorFyTaxDeducted?: string | null;
  /** Prior posted taxable amount in same calendar month (YYYY-MM) for per_month rules. */
  cumulativeMonthPaid?: string | null;
  /** Prior tax already deducted in same calendar month (YYYY-MM) for per_month rules. */
  priorMonthTaxDeducted?: string | null;
  /** Payer prior-FY turnover in INR (required > Rs 10 Cr for 194Q). */
  payerPriorFyTurnover?: string | null;
  /** Individual/HUF small-payer exemption active on tenant (exempts 194C/H/I/J/A only). */
  smallPayerExempt?: boolean;
  /** Sec. 197 Lower/Nil Deduction Certificate. */
  sec197Certificate?: Sec197CertificateInput | null;
  /** Default true: check statutory thresholds & gates per DEC-01. */
  enforceThresholds?: boolean;
}): ComputedStatutoryTax {
  const effectiveDate = args.date?.trim() || ITA_2025_EFFECTIVE_DATE;
  const regime = resolveStatutoryRegimeForDate(effectiveDate);
  const base = new Decimal(args.baseAmount || "0");
  const partyPan = resolvePartyPan({
    pan: args.partyPan,
    gstin: args.partyGstin,
  });
  const panMissing = !partyPan;
  const rule = findTdsTcsRule(args.sectionCode, effectiveDate);
  const statutoryRefForRule = (r: TdsTcsRule | null) =>
    r
      ? regime === "ita1961"
        ? r.ita1961Ref
        : r.newActRef
      : "Custom statutory rate";

  const zeroResult = (opts: {
    warning?: string | null;
    exemptReason?: string | null;
    thresholdCrossed?: boolean;
  }): ComputedStatutoryTax => ({
    rule,
    regime,
    sectionCode: rule?.code ?? args.sectionCode ?? "",
    legacySection: rule?.legacySection ?? args.sectionCode ?? "",
    statutoryRef: rule ? statutoryRefForRule(rule) : "",
    paymentCode: rule?.paymentCode ?? null,
    verificationStatus: rule?.verificationStatus ?? "pending-source",
    kind: args.kind,
    baseAmount: formatStatutoryDecimal(base),
    taxableBase: "0.00",
    ratePercent: "0.00",
    taxAmount: "0.00",
    thresholdCrossed: opts.thresholdCrossed ?? false,
    exemptReason: opts.exemptReason ?? null,
    panMissing: false,
    partyPan,
    sec197Applied: false,
    sec197CertificateNo: null,
    warning: opts.warning ?? null,
  });

  if (base.lte(0) || (!rule && !args.overrideRatePercent)) {
    return zeroResult({});
  }

  // 1. Repealed / effective-to guard (e.g. 206C(1H) withdrawn w.e.f. 2025-04-01)
  const isRepealedOnDate =
    Boolean(rule?.isRepealed) &&
    (!rule?.effectiveTo || effectiveDate > rule.effectiveTo);
  if (isRepealedOnDate) {
    return zeroResult({
      warning:
        rule?.note ??
        "Omitted by Finance Act 2025 w.e.f. 1 April 2025; no collection applies.",
      exemptReason: "section_withdrawn",
    });
  }

  // 2. Small-payer exemption for Individual/HUF (DEC-01: applies to 194C/H/I/J/A; NOT 194IB/194M)
  if (args.smallPayerExempt && rule?.smallPayerExemptible) {
    return zeroResult({
      exemptReason: "small_payer_exempt",
      warning: `Small-payer exemption applied for ${rule.legacySection} (prior-FY turnover below threshold).`,
    });
  }

  // 3. 194Q turnover gate (> Rs 10 crore prior FY turnover)
  if (
    rule?.turnoverGate &&
    args.payerPriorFyTurnover !== undefined &&
    args.payerPriorFyTurnover !== null &&
    args.payerPriorFyTurnover !== ""
  ) {
    const turnover = new Decimal(args.payerPriorFyTurnover);
    const gate = new Decimal(rule.turnoverGate);
    if (turnover.lte(gate)) {
      return zeroResult({
        exemptReason: "turnover_below_194q_gate",
        warning: `${rule.legacySection} skipped: payer prior-FY turnover (₹${formatStatutoryDecimal(turnover)}) does not exceed ₹10 crore.`,
      });
    }
  }

  // 4. Determine effective rate (Override -> valid Sec 197 LDC -> Missing PAN -> Rule rate)
  let effectiveRate = new Decimal(0);
  let warning: string | null = null;
  let sec197Applied = false;
  let sec197CertificateNo: string | null = null;
  let ldcRemainingCap: Decimal | null = null;
  let normalRate = new Decimal(
    rule ? (panMissing ? rule.noPanRatePercent : rule.ratePercent) : "0",
  );

  if (
    args.overrideRatePercent !== undefined &&
    args.overrideRatePercent !== null &&
    args.overrideRatePercent !== ""
  ) {
    effectiveRate = new Decimal(args.overrideRatePercent);
    normalRate = effectiveRate;
  } else if (rule) {
    effectiveRate = normalRate;

    // Honour Sec. 197 lower/nil deduction certificate when PAN is present and date in validity
    const cert = args.sec197Certificate;
    if (cert && !panMissing) {
      const validStart = !cert.validFrom || effectiveDate >= cert.validFrom;
      const validEnd = !cert.validTo || effectiveDate <= cert.validTo;
      if (validStart && validEnd) {
        if (cert.maxAmount) {
          const cap = new Decimal(cert.maxAmount);
          const used = new Decimal(cert.utilizedAmount || "0");
          const rem = cap.minus(used);
          if (rem.gt(0)) {
            ldcRemainingCap = rem;
            effectiveRate = new Decimal(cert.lowerRatePercent);
            sec197Applied = true;
            sec197CertificateNo = cert.certificateNumber;
          }
        } else {
          effectiveRate = new Decimal(cert.lowerRatePercent);
          sec197Applied = true;
          sec197CertificateNo = cert.certificateNumber;
        }
      }
    }

    if (!sec197Applied && panMissing) {
      warning = `Party PAN missing — higher rate (${formatStatutoryDecimal(effectiveRate)}%) applied under Sec. 206AA / ITA 2025.`;
    }
  }

  // 5. Evaluate statutory threshold & cumulative deduction logic (DEC-01)
  const enforce = args.enforceThresholds !== false;
  let taxableBase: Decimal;
  let taxAmount: Decimal;
  let thresholdCrossed = true;

  const computeTaxWithOptionalLdc = (
    targetBase: Decimal,
    rate: Decimal,
  ): Decimal => {
    if (targetBase.lte(0)) return new Decimal(0);
    if (!sec197Applied || ldcRemainingCap === null) {
      return targetBase.times(rate).dividedBy(100).toDecimalPlaces(2, MONEY);
    }
    const coveredBase = Decimal.min(targetBase, ldcRemainingCap);
    const excessBase = Decimal.max(new Decimal(0), targetBase.minus(coveredBase));
    return coveredBase
      .times(rate)
      .dividedBy(100)
      .plus(excessBase.times(normalRate).dividedBy(100))
      .toDecimalPlaces(2, MONEY);
  };

  if (rule && enforce) {
    const prevFy = new Decimal(args.cumulativeFyPaid || "0");
    const prevFyTax = new Decimal(args.priorFyTaxDeducted || "0");
    const nextFyCum = prevFy.plus(base);

    const prevMonth = new Decimal(args.cumulativeMonthPaid || "0");
    const prevMonthTax = new Decimal(args.priorMonthTaxDeducted || "0");
    const nextMonthCum = prevMonth.plus(base);

    if (rule.thresholdKind === "per_payment") {
      const limit = new Decimal(rule.singleThreshold || rule.annualThreshold || "0");
      if (limit.gt(0) && base.lte(limit)) {
        thresholdCrossed = false;
        taxableBase = new Decimal(0);
        taxAmount = new Decimal(0);
      } else {
        taxableBase = base;
        taxAmount = computeTaxWithOptionalLdc(base, effectiveRate);
      }
    } else if (rule.thresholdKind === "per_month") {
      const limit = new Decimal(
        rule.monthlyThreshold ?? rule.annualThreshold ?? "0",
      );
      if (limit.gt(0) && nextMonthCum.lte(limit)) {
        thresholdCrossed = false;
        taxableBase = new Decimal(0);
        taxAmount = new Decimal(0);
      } else if (limit.gt(0) && prevMonth.lte(limit)) {
        // Crossed monthly limit during this payment: deduct on full cumulative month
        taxableBase = nextMonthCum;
        const totalMonthTax = computeTaxWithOptionalLdc(
          nextMonthCum,
          effectiveRate,
        );
        taxAmount = Decimal.max(
          new Decimal(0),
          totalMonthTax.minus(prevMonthTax),
        ).toDecimalPlaces(2, MONEY);
      } else {
        taxableBase = base;
        taxAmount = computeTaxWithOptionalLdc(base, effectiveRate);
      }
    } else if (rule.thresholdKind === "single_and_aggregate") {
      const singleLim = new Decimal(rule.singleThreshold || "0");
      const aggLim = new Decimal(rule.annualThreshold || "0");
      const singleHit = singleLim.gt(0) && base.gt(singleLim);
      const aggHit = aggLim.gt(0) && nextFyCum.gt(aggLim);

      if (!singleHit && !aggHit) {
        thresholdCrossed = false;
        taxableBase = new Decimal(0);
        taxAmount = new Decimal(0);
      } else if (aggHit && prevFy.lte(aggLim)) {
        // Annual aggregate threshold crossed on this voucher: deduct on whole cumulative FY minus prior tax!
        taxableBase = nextFyCum;
        const totalCumTax = computeTaxWithOptionalLdc(
          nextFyCum,
          effectiveRate,
        );
        taxAmount = Decimal.max(
          new Decimal(0),
          totalCumTax.minus(prevFyTax),
        ).toDecimalPlaces(2, MONEY);
      } else {
        // Either single > 30k (while agg <= 1L) OR agg already crossed earlier
        taxableBase = base;
        taxAmount = computeTaxWithOptionalLdc(base, effectiveRate);
      }
    } else {
      // annual_aggregate (194A, 194H, 194J, 194T, 194D, 194Q, 194M)
      const aggLim = new Decimal(rule.annualThreshold || "0");
      if (rule.deductOnExcessOnly) {
        // 194Q / 206C(1H): tax applies strictly on sum exceeding Rs 50,00,000
        if (nextFyCum.lte(aggLim)) {
          thresholdCrossed = false;
          taxableBase = new Decimal(0);
          taxAmount = new Decimal(0);
        } else {
          const priorExceeded = Decimal.max(prevFy, aggLim);
          taxableBase = nextFyCum.minus(priorExceeded);
          taxAmount = computeTaxWithOptionalLdc(taxableBase, effectiveRate);
        }
      } else if (aggLim.gt(0) && nextFyCum.lte(aggLim)) {
        thresholdCrossed = false;
        taxableBase = new Decimal(0);
        taxAmount = new Decimal(0);
      } else if (aggLim.gt(0) && prevFy.lte(aggLim)) {
        // Annual threshold crossed on this payment: catch-up on whole cumulative FY minus prior tax
        taxableBase = nextFyCum;
        const totalCumTax = computeTaxWithOptionalLdc(
          nextFyCum,
          effectiveRate,
        );
        taxAmount = Decimal.max(
          new Decimal(0),
          totalCumTax.minus(prevFyTax),
        ).toDecimalPlaces(2, MONEY);
      } else {
        taxableBase = base;
        taxAmount = computeTaxWithOptionalLdc(base, effectiveRate);
      }
    }
  } else {
    taxableBase = base;
    taxAmount = computeTaxWithOptionalLdc(base, effectiveRate);
  }

  return {
    rule,
    regime,
    sectionCode: rule?.code ?? args.sectionCode ?? "CUSTOM",
    legacySection: rule?.legacySection ?? args.sectionCode ?? "CUSTOM",
    statutoryRef: statutoryRefForRule(rule),
    paymentCode: rule?.paymentCode ?? null,
    verificationStatus: rule?.verificationStatus ?? "pending-source",
    kind: args.kind,
    baseAmount: formatStatutoryDecimal(base),
    taxableBase: formatStatutoryDecimal(taxableBase),
    ratePercent: thresholdCrossed
      ? formatStatutoryDecimal(effectiveRate)
      : "0.00",
    taxAmount: formatStatutoryDecimal(taxAmount),
    thresholdCrossed,
    exemptReason: null,
    panMissing,
    partyPan,
    sec197Applied,
    sec197CertificateNo,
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
 * CGST Act Sec. 8(a) & Sec. 15(2)(c) composite supply rule.
 */
export function computeChargeGst(
  charge: ChargeGstInput,
  principalLines: PrincipalTaxLineInput[],
  isInterState: boolean,
): ComputedChargeTax {
  const amt = new Decimal(charge.amount || "0").toDecimalPlaces(2, MONEY);
  if (amt.lte(0) || charge.gstHandling === "none") {
    return {
      taxableAmount: formatStatutoryDecimal(amt),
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
      taxableAmount: formatStatutoryDecimal(amt),
      effectiveRatePercent: formatStatutoryDecimal(effectiveRate),
      cgst: "0.00",
      sgst: "0.00",
      igst: formatStatutoryDecimal(totalTax),
      totalTax: formatStatutoryDecimal(totalTax),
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
    taxableAmount: formatStatutoryDecimal(amt),
    effectiveRatePercent: formatStatutoryDecimal(effectiveRate),
    cgst: formatStatutoryDecimal(cgst),
    sgst: formatStatutoryDecimal(sgst),
    igst: "0.00",
    totalTax: formatStatutoryDecimal(combinedIntraTax),
  };
}
