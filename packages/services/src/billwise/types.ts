import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
} from "@coridawn/contracts/money";

ensureMoneyDecimalConfig();

export type BillRefKind = "new" | "opening" | "advance";
export type BillRefStatus = "open" | "closed" | "cancelled";
export type BillAllocType =
  "new_ref" | "against_ref" | "advance" | "on_account";
export type BalanceSide = "Dr" | "Cr";

export interface BillRuleExpectation {
  ledgerRole: "customer" | "supplier";
  voucherType:
    | "sales"
    | "purchase"
    | "receipt"
    | "payment"
    | "credit_note"
    | "debit_note"
    | "journal_dr"
    | "journal_cr";
  allocType: BillAllocType;
  side: BalanceSide;
}

/**
 * Canonical sign-rule matrix (Phase 1.3):
 * - Customer (receivable, natural Dr):
 *   invoice = new_ref Dr, receipt = against_ref Cr, credit_note = against_ref Cr,
 *   debit-side adjustment = against_ref Dr.
 * - Supplier (payable, natural Cr):
 *   bill = new_ref Cr, payment = against_ref Dr, debit_note = against_ref Dr,
 *   credit-side adjustment = against_ref Cr.
 */
export const BILLWISE_SIGN_RULES: BillRuleExpectation[] = [
  {
    ledgerRole: "customer",
    voucherType: "sales",
    allocType: "new_ref",
    side: "Dr",
  },
  {
    ledgerRole: "customer",
    voucherType: "receipt",
    allocType: "against_ref",
    side: "Cr",
  },
  {
    ledgerRole: "customer",
    voucherType: "credit_note",
    allocType: "against_ref",
    side: "Cr",
  },
  {
    ledgerRole: "customer",
    voucherType: "journal_dr",
    allocType: "against_ref",
    side: "Dr",
  },
  {
    ledgerRole: "supplier",
    voucherType: "purchase",
    allocType: "new_ref",
    side: "Cr",
  },
  {
    ledgerRole: "supplier",
    voucherType: "payment",
    allocType: "against_ref",
    side: "Dr",
  },
  {
    ledgerRole: "supplier",
    voucherType: "debit_note",
    allocType: "against_ref",
    side: "Dr",
  },
  {
    ledgerRole: "supplier",
    voucherType: "journal_cr",
    allocType: "against_ref",
    side: "Cr",
  },
];

export function resolveRuleSide(
  ledgerRole: "customer" | "supplier",
  voucherType: BillRuleExpectation["voucherType"],
): BillRuleExpectation {
  const found = BILLWISE_SIGN_RULES.find(
    (r) => r.ledgerRole === ledgerRole && r.voucherType === voucherType,
  );
  if (!found) {
    throw new Error(
      `Unsupported bill-wise rule for ${ledgerRole} / ${voucherType}`,
    );
  }
  return found;
}

export function decimalToPaise(raw: string | number | Decimal): number {
  const dec = raw instanceof Decimal ? raw : D(String(raw || "0"));
  return parseInt(formatFixed(dec.times(100), 0), 10);
}

export function paiseToDecimalString(paise: number): string {
  return formatMoney(D(paise).div(100));
}

export function signedPaise(side: BalanceSide, paise: number): number {
  return side === "Dr" ? paise : -paise;
}

/**
 * Parses Indian shorthand & grouped amounts ("50k", "1.2L", "1,00,000.50", "₹25,000")
 * into exact paise without floats where possible.
 */
export function parseIndianAmountToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "").trim();
  if (!cleaned) return null;
  const suffixMatch = /^(-?\d+(?:\.\d+)?)\s*(k|l|lac|lakh|cr|crore)?$/i.exec(
    cleaned,
  );
  if (!suffixMatch) return null;
  let dec = new Decimal(suffixMatch[1]!);
  const unit = (suffixMatch[2] ?? "").toLowerCase();
  if (unit === "k") dec = dec.times(1_000);
  else if (unit === "l" || unit === "lac" || unit === "lakh")
    dec = dec.times(100_000);
  else if (unit === "cr" || unit === "crore") dec = dec.times(10_000_000);
  return parseInt(formatFixed(dec.times(100), 0), 10);
}

function diffDaysUtcExact(laterIso: string, earlierIso: string): number {
  const t1 = Date.parse(`${laterIso}T00:00:00Z`);
  const t2 = Date.parse(`${earlierIso}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return parseInt(formatFixed(D(t1 - t2).div(86_400_000), 0), 10);
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function addDaysToIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Parses Tally-style "Due Date, or Credit Days":
 * Accepts "30", "30d", "31-Mar-25", "31/03/2025", "2025-03-31".
 */
export function parseDueDateOrCreditDays(
  input: string,
  billDateIso: string,
): { dueDate: string; creditDays: number } | null {
  const raw = input.trim();
  if (!raw) return null;

  // Credit days: "30" or "30d"
  const daysMatch = /^(\d{1,4})(?:\s*d(?:ays?)?)?$/i.exec(raw);
  if (daysMatch) {
    const days = parseInt(daysMatch[1]!, 10);
    return { dueDate: addDaysToIso(billDateIso, days), creditDays: days };
  }

  // ISO: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const diff = diffDaysUtcExact(raw, billDateIso);
    return { dueDate: raw, creditDays: diff };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(raw);
  if (dmy) {
    const day = parseInt(dmy[1]!, 10);
    const month = parseInt(dmy[2]!, 10);
    let year = parseInt(dmy[3]!, 10);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const diff = diffDaysUtcExact(iso, billDateIso);
      return { dueDate: iso, creditDays: diff };
    }
  }

  // DD-MMM-YY or DD-MMM-YYYY (e.g. 31-Mar-25)
  const dmmmy = /^(\d{1,2})[-\s]([A-Za-z]{3})[-\s](\d{2,4})$/.exec(raw);
  if (dmmmy) {
    const day = parseInt(dmmmy[1]!, 10);
    const month = MONTHS[dmmmy[2]!.toLowerCase()];
    let year = parseInt(dmmmy[3]!, 10);
    if (year < 100) year += 2000;
    if (month && day >= 1 && day <= 31) {
      const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const diff = diffDaysUtcExact(iso, billDateIso);
      return { dueDate: iso, creditDays: diff };
    }
  }

  return null;
}

export interface OpenBillSummary {
  billRefId: string;
  ledgerId: string;
  refNo: string;
  refDate: string;
  dueDate: string | null;
  creditDays: number | null;
  naturalSide: BalanceSide;
  kind: BillRefKind;
  originalAmountPaise: number;
  settledAmountPaise: number;
  outstandingPaise: number;
  daysOverdue: number;
  status: BillRefStatus;
  sourceVoucherId: string | null;
}

export interface OpenCreditItem {
  id: string;
  kind: "advance" | "on_account" | "credit_note" | "debit_note";
  refNo: string;
  date: string;
  side: BalanceSide;
  availablePaise: number;
  voucherId: string | null;
  billRefId: string | null;
}

export interface SuggestedBillAllocation {
  billRefId: string;
  refNo: string;
  amountPaise: number;
  reason: string;
  confidence: "high" | "medium" | "low";
}

export interface BillWiseSettingsDto {
  companyId: string;
  defaultCreditDays: number;
  strictMode: boolean;
  overpaymentRouting: "advance" | "on_account";
  autoAllocateOldestFirst: boolean;
  writeOffTolerancePaise: number;
  writeOffAccountId: string | null;
  creditControlMode: "off" | "warn" | "block";
  msmeChecksEnabled: boolean;
  msmeMaxDaysWritten: number;
  msmeMaxDaysNoAgreement: number;
  reminderEnabled: boolean;
  reminderDaysBeforeDue: number;
}
