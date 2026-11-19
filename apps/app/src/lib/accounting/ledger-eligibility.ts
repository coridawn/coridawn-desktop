import type { FlowAccount } from "@indisoftpro/services/transactions";
import type { FlowId } from "@indisoftpro/services/transactions";

export type MoneyInPurpose =
  | "all"
  | "customer_receipt"
  | "capital_introduced"
  | "loan_received"
  | "other_income"
  | "refund";

export type MoneyOutPurpose =
  | "all"
  | "supplier_payment"
  | "drawings"
  | "expense"
  | "loan_repayment"
  | "other";

export type CounterLedgerPurpose = MoneyInPurpose | MoneyOutPurpose;

export interface LedgerEligibilityOptions {
  flowId: FlowId;
  purpose?: CounterLedgerPurpose;
  /** Target cash/bank ledger ID to exclude from counter-ledger choices */
  excludeAccountId?: string | null;
}

export interface EligibleLedger extends FlowAccount {
  section: string;
  sectionOrder: number;
  supportsBillAllocation: boolean;
}

const CASH_BANK_KEYS = new Set([
  "cash_in_hand",
  "bank_accounts",
  "bank_od_occ",
]);

const TAX_CONTROL_KEYS = new Set(["duties_taxes"]);

const CAPITAL_KEYS = new Set(["capital_account", "reserves_surplus"]);
const LOAN_LIABILITY_KEYS = new Set([
  "loans_liability",
  "secured_loans",
  "unsecured_loans",
]);
const LOAN_ASSET_KEYS = new Set(["loans_advances_asset", "deposits_asset"]);
const INCOME_KEYS = new Set([
  "indirect_income",
  "direct_income",
  "sales_accounts",
]);
const EXPENSE_KEYS = new Set([
  "indirect_expenses",
  "direct_expenses",
  "purchase_accounts",
]);

function isCashOrBank(a: FlowAccount): boolean {
  return Boolean(a.reservedKey && CASH_BANK_KEYS.has(a.reservedKey));
}

function isCapitalAccount(a: FlowAccount): boolean {
  return (
    (a.reservedKey !== null && CAPITAL_KEYS.has(a.reservedKey)) ||
    a.nature === "equity"
  );
}

function isLoanAccount(a: FlowAccount): boolean {
  return (
    (a.reservedKey !== null &&
      (LOAN_LIABILITY_KEYS.has(a.reservedKey) ||
        LOAN_ASSET_KEYS.has(a.reservedKey))) ||
    (a.groupName?.toLowerCase().includes("loan") ?? false)
  );
}

function isIncomeAccount(a: FlowAccount): boolean {
  return (
    (a.reservedKey !== null && INCOME_KEYS.has(a.reservedKey)) ||
    a.nature === "income"
  );
}

function isExpenseAccount(a: FlowAccount): boolean {
  return (
    (a.reservedKey !== null && EXPENSE_KEYS.has(a.reservedKey)) ||
    a.nature === "expense"
  );
}

export function isDebtorParty(a: FlowAccount): boolean {
  return Boolean(
    (a.isParty && a.partyType === "debtor") ||
    a.reservedKey === "sundry_debtors",
  );
}

export function isCreditorParty(a: FlowAccount): boolean {
  return Boolean(
    (a.isParty && a.partyType === "creditor") ||
    a.reservedKey === "sundry_creditors",
  );
}

function classifyForMoneyIn(a: FlowAccount): {
  section: string;
  sectionOrder: number;
  matchesPurpose: (p: MoneyInPurpose) => boolean;
} {
  if (isDebtorParty(a)) {
    return {
      section: "Customers",
      sectionOrder: 1,
      matchesPurpose: (p) => p === "all" || p === "customer_receipt",
    };
  }
  if (isCapitalAccount(a)) {
    return {
      section: "Capital & Owner",
      sectionOrder: 2,
      matchesPurpose: (p) => p === "all" || p === "capital_introduced",
    };
  }
  if (isLoanAccount(a)) {
    return {
      section: "Loans & Advances",
      sectionOrder: 3,
      matchesPurpose: (p) => p === "all" || p === "loan_received",
    };
  }
  if (isIncomeAccount(a)) {
    return {
      section: "Other Income",
      sectionOrder: 4,
      matchesPurpose: (p) => p === "all" || p === "other_income",
    };
  }
  if (isCreditorParty(a)) {
    return {
      section: "Suppliers (Refunds)",
      sectionOrder: 5,
      matchesPurpose: (p) => p === "all" || p === "refund",
    };
  }
  return {
    section: "Other Ledgers",
    sectionOrder: 6,
    matchesPurpose: (p) =>
      p === "all" || p === "refund" || p === "other_income",
  };
}

function classifyForMoneyOut(a: FlowAccount): {
  section: string;
  sectionOrder: number;
  matchesPurpose: (p: MoneyOutPurpose) => boolean;
} {
  if (isCreditorParty(a)) {
    return {
      section: "Suppliers",
      sectionOrder: 1,
      matchesPurpose: (p) => p === "all" || p === "supplier_payment",
    };
  }
  if (isCapitalAccount(a)) {
    return {
      section: "Capital & Drawings",
      sectionOrder: 2,
      matchesPurpose: (p) => p === "all" || p === "drawings",
    };
  }
  if (isExpenseAccount(a)) {
    return {
      section: "Expenses",
      sectionOrder: 3,
      matchesPurpose: (p) => p === "all" || p === "expense",
    };
  }
  if (isLoanAccount(a)) {
    return {
      section: "Loans & Advances",
      sectionOrder: 4,
      matchesPurpose: (p) => p === "all" || p === "loan_repayment",
    };
  }
  if (isDebtorParty(a)) {
    return {
      section: "Customers (Refunds)",
      sectionOrder: 5,
      matchesPurpose: (p) => p === "all" || p === "other",
    };
  }
  return {
    section: "Other Ledgers",
    sectionOrder: 6,
    matchesPurpose: (p) => p === "all" || p === "other",
  };
}

/**
 * Central ledger eligibility policy across all voucher flows.
 * - Sale / Sale return: Sundry Debtors (plus Owner capital if needed for drawings/proprietor billing)
 * - Purchase / Purchase return: Sundry Creditors
 * - Money-in (Receipt): Customers first, then Capital & Owner, Loans & Advances, Other Income, Suppliers (Refunds), Other Ledgers
 * - Money-out (Payment): Suppliers first, then Capital & Drawings, Expenses, Loans & Advances, Customers (Refunds), Other Ledgers
 * - Excludes target cash/bank ledger and GST tax control accounts from receipt/payment counter-ledger lists.
 */
export function getEligibleCounterLedgers(
  accounts: readonly FlowAccount[],
  options: LedgerEligibilityOptions,
): EligibleLedger[] {
  const { flowId, purpose = "all", excludeAccountId } = options;
  const result: EligibleLedger[] = [];

  for (const a of accounts) {
    if (excludeAccountId && a.id === excludeAccountId) continue;

    if (flowId === "sale" || flowId === "sale-return") {
      if (isDebtorParty(a)) {
        result.push({
          ...a,
          section: "Customers",
          sectionOrder: 1,
          supportsBillAllocation: true,
        });
      }
      continue;
    }

    if (flowId === "purchase" || flowId === "purchase-return") {
      if (isCreditorParty(a)) {
        result.push({
          ...a,
          section: "Suppliers",
          sectionOrder: 1,
          supportsBillAllocation: true,
        });
      }
      continue;
    }

    if (flowId === "money-in") {
      if (isCashOrBank(a)) continue;
      if (a.reservedKey && TAX_CONTROL_KEYS.has(a.reservedKey)) continue;
      const cls = classifyForMoneyIn(a);
      if (!cls.matchesPurpose(purpose as MoneyInPurpose)) continue;
      result.push({
        ...a,
        section: cls.section,
        sectionOrder: cls.sectionOrder,
        supportsBillAllocation: isDebtorParty(a) || isCreditorParty(a),
      });
      continue;
    }

    if (flowId === "money-out") {
      if (isCashOrBank(a)) continue;
      const cls = classifyForMoneyOut(a);
      if (!cls.matchesPurpose(purpose as MoneyOutPurpose)) continue;
      result.push({
        ...a,
        section: cls.section,
        sectionOrder: cls.sectionOrder,
        supportsBillAllocation: isCreditorParty(a) || isDebtorParty(a),
      });
      continue;
    }

    // Transfer / Adjustment: any ledger (except excluded self)
    result.push({
      ...a,
      section: a.groupName ?? "Ledgers",
      sectionOrder: 1,
      supportsBillAllocation: isDebtorParty(a) || isCreditorParty(a),
    });
  }

  result.sort((a, b) => {
    if (a.sectionOrder !== b.sectionOrder)
      return a.sectionOrder - b.sectionOrder;
    return a.name.localeCompare(b.name);
  });

  return result;
}

export const MONEY_IN_PURPOSES: ReadonlyArray<{
  value: MoneyInPurpose;
  label: string;
}> = [
  { value: "all", label: "All ledgers" },
  { value: "customer_receipt", label: "Customer receipt" },
  { value: "capital_introduced", label: "Capital introduced" },
  { value: "loan_received", label: "Loan received" },
  { value: "other_income", label: "Other income" },
  { value: "refund", label: "Refund / Other" },
];

export const MONEY_OUT_PURPOSES: ReadonlyArray<{
  value: MoneyOutPurpose;
  label: string;
}> = [
  { value: "all", label: "All ledgers" },
  { value: "supplier_payment", label: "Supplier payment" },
  { value: "drawings", label: "Drawings / Capital" },
  { value: "expense", label: "Direct / Indirect expense" },
  { value: "loan_repayment", label: "Loan repayment" },
  { value: "other", label: "Other" },
];

/**
 * Human-readable hint shown on `/accounts` when creating a ledger under a group,
 * explaining which voucher pickers it will automatically appear in.
 */
export function describeLedgerPickerAvailability(
  group: {
    reservedKey?: string | null;
    nature?: string | null;
    isPartyGroup?: boolean;
    path?: string;
  } | null,
): string {
  if (!group)
    return "Choose an account group to see where this ledger will appear.";
  const key = group.reservedKey ?? "";
  const pathLower = (group.path ?? "").toLowerCase();

  if (key === "sundry_debtors" || pathLower.includes("sundry debtors")) {
    return "Will appear in: Sales Invoices, Credit Notes, Money-in (Customer receipt), and Customers directory.";
  }
  if (key === "sundry_creditors" || pathLower.includes("sundry creditors")) {
    return "Will appear in: Purchase Orders, GRNs, Purchase Bills, Debit Notes, Money-out (Supplier payment), and Suppliers directory.";
  }
  if (key === "capital_account" || group.nature === "equity") {
    return "Will appear in: Money-in (Capital introduced), Money-out (Drawings), and Journal adjustments.";
  }
  if (CASH_BANK_KEYS.has(key)) {
    return "Will appear in: Cash / Bank account selector across Money-in, Money-out, Transfers, and invoice settlements.";
  }
  if (LOAN_LIABILITY_KEYS.has(key) || LOAN_ASSET_KEYS.has(key)) {
    return "Will appear in: Money-in (Loan received), Money-out (Loan repayment), and Journal adjustments.";
  }
  if (group.nature === "income") {
    return "Will appear in: Sales line ledgers, Money-in (Other income), and Journal adjustments.";
  }
  if (group.nature === "expense") {
    return "Will appear in: Purchase line ledgers, Money-out (Expenses), and Journal adjustments.";
  }
  return "Will appear in: Money-in / Money-out (Other ledgers) and Journal adjustments.";
}
