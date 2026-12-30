import Decimal from "decimal.js";
import { computeLineDiscount, type DiscountType } from "@coridawn/contracts";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import {
  type BillAllocationInput,
  type VoucherLineInput,
  type VoucherType,
} from "@coridawn/kernel/client";

ensureMoneyDecimalConfig();

/**
 * The eight money events a small business records, in the owner's words. Each
 * one maps to a kernel voucher type; the mapping lives here so the form, the
 * Add menu and the command palette can never disagree about what a flow posts.
 */
export const FLOW_IDS = [
  "sale",
  "purchase",
  "money-in",
  "money-out",
  "adjustment",
  "transfer",
  "sale-return",
  "purchase-return",
] as const;

export type FlowId = (typeof FLOW_IDS)[number];

export interface EntryFlow {
  id: FlowId;
  /** What the Add menu says. */
  label: string;
  /** What the entries list and the document header say. */
  noun: string;
  voucherType: VoucherType;
  /** The question the form asks first, in plain words. */
  prompt: string;
  party: "customer" | "supplier" | "none";
  /** Which way money moves through a cash or bank account, if at all. */
  cash: "in" | "out" | "none";
  /** Creates a new bill reference the party can be settled against later. */
  createsBill: boolean;
  /** Allocates against bills that are already open. */
  settlesBills: boolean;
  /** Has an editable line-items grid rather than free debit/credit lines. */
  hasItems: boolean;
  hint: string;
}

export const ENTRY_FLOWS: readonly EntryFlow[] = [
  {
    id: "sale",
    label: "Add sale",
    noun: "Sale",
    voucherType: "sales",
    prompt: "Who did you sell to?",
    party: "customer",
    cash: "none",
    createsBill: true,
    settlesBills: false,
    hasItems: true,
    hint: "The customer owes you the total until they pay.",
  },
  {
    id: "purchase",
    label: "Add purchase",
    noun: "Purchase",
    voucherType: "purchase",
    prompt: "Who did you buy from?",
    party: "supplier",
    cash: "none",
    createsBill: true,
    settlesBills: false,
    hasItems: true,
    hint: "You owe the supplier the total until you pay.",
  },
  {
    id: "money-in",
    label: "Money in",
    noun: "Receipt",
    voucherType: "receipt",
    prompt: "Who paid you?",
    party: "customer",
    cash: "in",
    createsBill: false,
    settlesBills: true,
    hasItems: false,
    hint: "Settle an open sale, take an advance, or leave it on account.",
  },
  {
    id: "money-out",
    label: "Money out",
    noun: "Payment",
    voucherType: "payment",
    prompt: "Who did you pay?",
    party: "supplier",
    cash: "out",
    createsBill: false,
    settlesBills: true,
    hasItems: false,
    hint: "Settle an open purchase, pay an advance, or leave it on account.",
  },
  {
    id: "adjustment",
    label: "Adjustment",
    noun: "Adjustment",
    voucherType: "journal",
    prompt: "What needs correcting?",
    party: "none",
    cash: "none",
    createsBill: false,
    settlesBills: false,
    hasItems: false,
    hint: "Free debit and credit lines. They must balance before you can post.",
  },
  {
    id: "transfer",
    label: "Cash and bank transfer",
    noun: "Transfer",
    voucherType: "contra",
    prompt: "Where is the money moving from and to?",
    party: "none",
    cash: "out",
    createsBill: false,
    settlesBills: false,
    hasItems: false,
    hint: "Between your own cash and bank accounts. No party, no income.",
  },
  {
    id: "sale-return",
    label: "Sale return",
    noun: "Sale return",
    voucherType: "credit_note",
    prompt: "Which customer is returning goods?",
    party: "customer",
    cash: "none",
    createsBill: true,
    settlesBills: false,
    hasItems: true,
    hint: "Reduces what the customer owes and reduces your sales.",
  },
  {
    id: "purchase-return",
    label: "Purchase return",
    noun: "Purchase return",
    voucherType: "debit_note",
    prompt: "Which supplier are you returning goods to?",
    party: "supplier",
    cash: "none",
    createsBill: true,
    settlesBills: false,
    hasItems: true,
    hint: "Reduces what you owe and reduces your purchases.",
  },
] as const;

export function flowById(id: string | undefined): EntryFlow {
  return ENTRY_FLOWS.find((f) => f.id === id) ?? ENTRY_FLOWS[0]!;
}

export function isFlowId(value: string): value is FlowId {
  return (FLOW_IDS as readonly string[]).includes(value);
}

export interface FlowPostingSpec {
  readonly voucherType: VoucherType;
  readonly partyGroupKey: "sundry_debtors" | "sundry_creditors" | null;
  readonly partySide: "debit" | "credit" | null;
  readonly valueGroupKey: "sales_accounts" | "purchase_accounts" | null;
  readonly preferredLedgerNames: readonly string[];
  readonly discountLedgerName: "Discount Allowed" | "Discount Received" | null;
  readonly discountSide: "debit" | "credit" | null;
}

/**
 * Canonical posting map per entry flow / voucher type. Prevents income/expense
 * defaults from ever picking alphabetical non-revenue ledgers such as "Discount Received".
 */
export const POSTING_LEDGER_MAP: Record<FlowId, FlowPostingSpec> = {
  sale: {
    voucherType: "sales",
    partyGroupKey: "sundry_debtors",
    partySide: "debit",
    valueGroupKey: "sales_accounts",
    preferredLedgerNames: ["Sales Account", "Sales"],
    discountLedgerName: "Discount Allowed",
    discountSide: "debit",
  },
  purchase: {
    voucherType: "purchase",
    partyGroupKey: "sundry_creditors",
    partySide: "credit",
    valueGroupKey: "purchase_accounts",
    preferredLedgerNames: ["Purchase Account", "Purchases", "Purchase"],
    discountLedgerName: "Discount Received",
    discountSide: "credit",
  },
  "sale-return": {
    voucherType: "credit_note",
    partyGroupKey: "sundry_debtors",
    partySide: "credit",
    valueGroupKey: "sales_accounts",
    preferredLedgerNames: ["Sales Return", "Sales Account", "Sales"],
    discountLedgerName: "Discount Allowed",
    discountSide: "credit",
  },
  "purchase-return": {
    voucherType: "debit_note",
    partyGroupKey: "sundry_creditors",
    partySide: "debit",
    valueGroupKey: "purchase_accounts",
    preferredLedgerNames: ["Purchase Return", "Purchase Account", "Purchases"],
    discountLedgerName: "Discount Received",
    discountSide: "debit",
  },
  "money-in": {
    voucherType: "receipt",
    partyGroupKey: "sundry_debtors",
    partySide: "credit",
    valueGroupKey: null,
    preferredLedgerNames: ["Cash"],
    discountLedgerName: null,
    discountSide: null,
  },
  "money-out": {
    voucherType: "payment",
    partyGroupKey: "sundry_creditors",
    partySide: "debit",
    valueGroupKey: null,
    preferredLedgerNames: ["Cash"],
    discountLedgerName: null,
    discountSide: null,
  },
  transfer: {
    voucherType: "contra",
    partyGroupKey: null,
    partySide: null,
    valueGroupKey: null,
    preferredLedgerNames: ["Cash"],
    discountLedgerName: null,
    discountSide: null,
  },
  adjustment: {
    voucherType: "journal",
    partyGroupKey: null,
    partySide: null,
    valueGroupKey: null,
    preferredLedgerNames: [],
    discountLedgerName: null,
    discountSide: null,
  },
};

export interface FlowLedgerCandidate {
  id: string;
  name: string;
  code?: string | null;
  isParty?: boolean;
  reservedKey?: string | null;
  nature?: string | null;
}

export interface DefaultFlowLedgerOptions {
  supplyType?: string | null;
  isImport?: boolean | null;
  supplierCountry?: string | null;
  supplierGstRegistrationType?: string | null;
  billOfEntryNumber?: string | null;
}

const EXCLUDED_DEFAULT_VALUE_LEDGER_RE =
  /\b(discount|round\s*off|bank\s*charges)\b/i;

const IMPORT_PURCHASE_CODE_RE =
  /(?:^|[_-])PUR_IMPORT(?:$|[_-])|(?:^|[_-])IMPORT(?:$|[_-])/i;
const IMPORT_PURCHASE_NAME_RE = /\bimports?\b/i;
const RETURN_PURCHASE_CODE_RE = /(?:^|[_-])PUR_RET(?:$|[_-])/i;
const RETURN_PURCHASE_NAME_RE = /\bpurchase\s*returns?\b/i;
const EXPORT_SALES_NAME_RE = /\b(export|exempt)\s*sales?\b/i;
const RETURN_SALES_NAME_RE = /\bsales?\s*returns?\b/i;

/**
 * Returns true when a ledger represents an Import Purchases account (e.g. code PUR_IMPORT
 * or name containing "Import" / "Imports"). Never auto-select for domestic Indian purchases.
 */
export function isImportPurchaseLedger(
  account: Pick<FlowLedgerCandidate, "name" | "code"> | null | undefined,
): boolean {
  if (!account) return false;
  if (account.code && IMPORT_PURCHASE_CODE_RE.test(account.code)) return true;
  return IMPORT_PURCHASE_NAME_RE.test(account.name);
}

/**
 * Returns true when a ledger represents a Purchase Return account.
 */
export function isReturnPurchaseLedger(
  account: Pick<FlowLedgerCandidate, "name" | "code"> | null | undefined,
): boolean {
  if (!account) return false;
  if (account.code && RETURN_PURCHASE_CODE_RE.test(account.code)) return true;
  return RETURN_PURCHASE_NAME_RE.test(account.name);
}

/**
 * Returns true ONLY when the transaction is genuinely an import of goods/services into India.
 */
export function isGenuineImportTransaction(
  ctx?: DefaultFlowLedgerOptions | null,
): boolean {
  if (!ctx) return false;
  if (ctx.isImport === true) return true;
  const st = ctx.supplyType?.trim().toUpperCase();
  if (st === "IMPORT" || st === "IMPORT_GOODS" || st === "IMPORT_SERVICES") {
    return true;
  }
  const country = ctx.supplierCountry?.trim().toUpperCase();
  if (country && country !== "IN" && country !== "INDIA") {
    return true;
  }
  const regType = ctx.supplierGstRegistrationType?.trim().toLowerCase();
  if (
    regType === "overseas" ||
    regType === "foreign" ||
    regType === "non_resident"
  ) {
    return true;
  }
  if (ctx.billOfEntryNumber && ctx.billOfEntryNumber.trim().length > 0) {
    return true;
  }
  return false;
}

/**
 * Resolves the safe default revenue/purchase ledger for a flow using POSTING_LEDGER_MAP.
 * Never selects parties, duties & taxes, discount ledgers, or round-off ledgers.
 * Strictly scopes Import Purchase ledgers to genuine import transactions only.
 */
export function resolveDefaultFlowLedger(
  accounts: readonly FlowLedgerCandidate[],
  flowId: FlowId,
  opts?: DefaultFlowLedgerOptions | null,
): string {
  const spec = POSTING_LEDGER_MAP[flowId];
  const isImport = isGenuineImportTransaction(opts);

  const eligibleBase = accounts.filter(
    (a) =>
      !a.isParty &&
      a.reservedKey !== "duties_taxes" &&
      !EXCLUDED_DEFAULT_VALUE_LEDGER_RE.test(a.name),
  );

  // Guard import / return / export ledgers strictly by flow & import status
  const eligible = eligibleBase.filter((a) => {
    if (flowId === "purchase") {
      if (isReturnPurchaseLedger(a)) return false;
      if (!isImport && isImportPurchaseLedger(a)) return false;
    } else if (flowId === "purchase-return") {
      if (!isImport && isImportPurchaseLedger(a)) return false;
    } else if (flowId === "sale") {
      if (RETURN_SALES_NAME_RE.test(a.name)) return false;
      if (EXPORT_SALES_NAME_RE.test(a.name)) return false;
    }
    return true;
  });

  if (!spec.valueGroupKey) {
    return eligible[0]?.id ?? eligibleBase[0]?.id ?? accounts[0]?.id ?? "";
  }

  const inGroup = eligible.filter((a) => a.reservedKey === spec.valueGroupKey);
  const wantNature =
    spec.valueGroupKey === "sales_accounts" ? "income" : "expense";

  if (flowId === "purchase" && isImport) {
    const importInGroup = inGroup.find((a) => isImportPurchaseLedger(a));
    if (importInGroup) return importInGroup.id;
    const importAny = eligible.find((a) => isImportPurchaseLedger(a));
    if (importAny) return importAny.id;
  }

  if (flowId === "purchase" && !isImport) {
    const pur01 = inGroup.find((a) => a.code?.toUpperCase() === "PUR01");
    if (pur01) return pur01.id;
  }

  for (const preferred of spec.preferredLedgerNames) {
    const matchInGroup = inGroup.find(
      (a) => a.name.trim().toLowerCase() === preferred.toLowerCase(),
    );
    if (matchInGroup) return matchInGroup.id;
  }
  if (inGroup[0]) return inGroup[0].id;

  for (const preferred of spec.preferredLedgerNames) {
    const matchAny = eligible.find(
      (a) => a.name.trim().toLowerCase() === preferred.toLowerCase(),
    );
    if (matchAny) return matchAny.id;
  }

  const byNature = eligible.find((a) => a.nature === wantNature);
  if (byNature) return byNature.id;

  return (
    eligible.find((a) => !a.isParty)?.id ??
    eligibleBase.find((a) => !a.isParty)?.id ??
    accounts.find((a) => !a.isParty)?.id ??
    accounts[0]?.id ??
    ""
  );
}

export function resolveDiscountLedgerId(
  accounts: readonly FlowLedgerCandidate[],
  flowId: FlowId,
): string | null {
  const targetName = POSTING_LEDGER_MAP[flowId].discountLedgerName;
  if (!targetName) return null;
  const match = accounts.find(
    (a) =>
      !a.isParty && a.name.trim().toLowerCase() === targetName.toLowerCase(),
  );
  return match?.id ?? null;
}

export interface FlowCostCentreAllocationInput {
  costCategoryId?: string | null;
  costCentreId: string;
  costCentreName?: string | null;
  amountPaise?: number | null;
  amount?: string | null;
  percent?: string | number | null;
  shareBasis?: "amount" | "percent" | "equal" | "derived";
  source?: "user" | "rule" | "default" | "suggestion";
  postingType?: "REAL" | "STATISTICAL";
}

export type ItcEligibilityKind =
  "eligible" | "ineligible_17_5" | "capital_goods" | "input_services";

export interface FlowPostingLineMeta {
  kind: "item" | "journal" | "charge" | "party" | "cash" | "tax" | "other";
  index?: number;
  lineKey?: string | null;
  stockItemId?: string | null;
  explicitProfitCentreId?: string | null;
  explicitProfitCentreSource?:
    "user" | "rule" | "default" | "suggestion" | null;
  explicitCostAllocations?: FlowCostCentreAllocationInput[];
  templateId?: string | null;
  internalOrderId?: string | null;
  costCategoryValues?: Record<string, string> | null;
  godownId?: string | null;
  itcEligibility?: ItcEligibilityKind | null;
  tdsSection?: string | null;
  tdsRate?: string | null;
  discountAmount?: string | null;
  discountPercent?: string | null;
  discountType?: DiscountType | null;
  discountValue?: string | null;
  freeQty?: string | null;
  postingType?: "REAL" | "STATISTICAL" | null;
}

/** One row of the line-items grid. Money is a decimal string throughout. */
export interface FlowLine {
  key: string;
  /** The income or expense ledger this row lands in. */
  accountId: string;
  description: string;
  quantity: string;
  rate: string;
  /** Discount as an amount, not a percentage, so totals stay exact. */
  discount: string;
  discountPercent?: string | null;
  discountType?: DiscountType | null;
  discountValue?: string | null;
  freeQty?: string | null;
  stockItemId: string | null;
  taxRateId: string | null;
  hsnSac?: string | null;
  gstRate?: string | null;
  itcEligibility?: ItcEligibilityKind | null;
  tdsSection?: string | null;
  tdsRate?: string | null;
  profitCentreId?: string | null;
  profitCentreSource?: "user" | "rule" | "default" | "suggestion" | null;
  costCentreAllocations?: FlowCostCentreAllocationInput[];
  postingType?: "REAL" | "STATISTICAL" | null;
  templateId?: string | null;
  internalOrderId?: string | null;
  costCategoryValues?: Record<string, string> | null;
  batchName?: string | null;
  serialNumber?: string | null;
  manufacturingDate?: string | null;
  expiryDate?: string | null;
  godownId?: string | null;
  godownOverridden?: boolean;
  uomId?: string | null;
  unitSymbol?: string | null;
  conversionFactor?: string | null;
  sourceVoucherId?: string | null;
  sourceOrderLineId?: string | null;
  sourceGrnLineId?: string | null;
  sourceChallanLineId?: string | null;
  isServiceLine?: boolean | null;
  /** DEC-13: Explicit confirmation required for zero-rate manual purchase lines. */
  isFreeOfCost?: boolean;
}

export function emptyLine(accountId: string, key: string): FlowLine {
  return {
    key,
    accountId,
    description: "",
    quantity: "1",
    rate: "0.00",
    discount: "0.00",
    stockItemId: null,
    taxRateId: null,
  };
}

export function isBlankFlowLine(line: FlowLine): boolean {
  if (line.stockItemId || line.description.trim()) return false;

  try {
    return (
      new Decimal(line.quantity || "1").equals(1) &&
      new Decimal(line.rate || "0").isZero() &&
      new Decimal(line.discount || "0").isZero()
    );
  } catch {
    return false;
  }
}

/** Resolves effective line discount amount (Decimal.js) and optional percent string. */
export function resolveLineDiscount(
  line: Pick<
    FlowLine,
    | "quantity"
    | "rate"
    | "discount"
    | "discountPercent"
    | "discountType"
    | "discountValue"
    | "freeQty"
  >,
): {
  discountAmount: Decimal;
  discountPercent: string | null;
} {
  const quantity = new Decimal(line.quantity || "0");
  const rate = new Decimal(line.rate || "0");
  const gross = quantity.times(rate);
  const rawPct =
    line.discountPercent !== undefined &&
    line.discountPercent !== null &&
    String(line.discountPercent).trim() !== ""
      ? String(line.discountPercent).trim()
      : null;

  if (line.discountType) {
    const res = computeLineDiscount({
      qty: line.quantity,
      rate: line.rate,
      discountType: line.discountType,
      discountValue:
        line.discountValue ?? line.discountPercent ?? line.discount,
      freeQty: line.freeQty ?? null,
    });
    return {
      discountAmount: new Decimal(res.discountAmount),
      discountPercent:
        line.discountType === "percent"
          ? (line.discountValue ?? rawPct)
          : res.effectiveDiscountPercent,
    };
  }

  const explicitDiscount = new Decimal(line.discount || "0");

  if (!explicitDiscount.isZero()) {
    return {
      discountAmount: explicitDiscount,
      discountPercent: rawPct,
    };
  }

  if (rawPct !== null) {
    const pct = new Decimal(rawPct);
    if (pct.gt(0)) {
      return {
        discountAmount: gross
          .times(pct)
          .div(100)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
        discountPercent: rawPct,
      };
    }
  }

  return {
    discountAmount: new Decimal(0),
    discountPercent: rawPct,
  };
}

/** Quantity × rate − discount, never through a float. */
export function lineAmount(line: FlowLine): Decimal {
  const quantity = new Decimal(line.quantity || "0");
  const rate = new Decimal(line.rate || "0");
  const { discountAmount } = resolveLineDiscount(line);
  return quantity.times(rate).minus(discountAmount);
}

export interface TaxComponent {
  /** Ledger name in the company's books, e.g. "Output CGST". */
  accountName: string;
  amount: string;
}

export interface FlowPosting {
  lines: VoucherLineInput[];
  lineMeta?: FlowPostingLineMeta[];
  total: string;
  /** Plain-language effect, one entry per ledger touched. */
  effect: BookEffect[];
}

export interface BookEffect {
  ledgerName: string;
  side: "debit" | "credit";
  amount: string;
  meaning: string;
}

export interface FlowAccounts {
  partyAccountId: string;
  partyName: string;
  /** False when receipt/payment counter-ledger is a non-party ledger (Capital, Loan, Income, Expense). */
  counterLedgerIsParty?: boolean;
  /** Cash or bank account for Money in / Money out / Transfer. */
  cashAccountId: string;
  cashAccountName: string;
  /** Destination account for a transfer. */
  toAccountId: string;
  toAccountName: string;
  names: Record<string, string>;
}

const MEANING: Record<string, { debit: string; credit: string }> = {
  "sale:party": {
    debit: "owes you this much more",
    credit: "owes you this much less",
  },
  "sale:value": { debit: "reduces your sales", credit: "increases your sales" },
  "sale:tax": {
    debit: "reduces tax you collected",
    credit: "is tax you collected and owe the government",
  },
  "purchase:party": {
    debit: "is owed this much less by you",
    credit: "is owed this much more by you",
  },
  "purchase:value": {
    debit: "increases your purchases",
    credit: "reduces your purchases",
  },
  "purchase:tax": {
    debit: "is tax you paid and can claim back",
    credit: "reduces tax you can claim back",
  },
  "money-in:party": {
    debit: "owes you this much more",
    credit: "owes you this much less",
  },
  "money-in:cash": {
    debit: "receives the money",
    credit: "pays the money out",
  },
  "money-out:party": {
    debit: "is owed this much less by you",
    credit: "is owed this much more by you",
  },
  "money-out:cash": {
    debit: "receives the money",
    credit: "pays the money out",
  },
  "transfer:cash": {
    debit: "receives the money",
    credit: "pays the money out",
  },
  "sale-return:party": {
    debit: "owes you this much more",
    credit: "owes you this much less",
  },
  "sale-return:value": {
    debit: "reduces your sales",
    credit: "increases your sales",
  },
  "sale-return:tax": {
    debit: "reduces tax you collected",
    credit: "is tax you collected and owe the government",
  },
  "purchase-return:party": {
    debit: "is owed this much less by you",
    credit: "is owed this much more by you",
  },
  "purchase-return:value": {
    debit: "increases your purchases",
    credit: "reduces your purchases",
  },
  "purchase-return:tax": {
    debit: "is tax you paid and can claim back",
    credit: "reduces tax you can claim back",
  },
  "adjustment:other": {
    debit: "is debited",
    credit: "is credited",
  },
};

function meaningFor(
  flow: EntryFlow,
  role: "party" | "cash" | "value" | "tax" | "other",
  side: "debit" | "credit",
): string {
  const key = role === "other" ? "adjustment:other" : `${flow.id}:${role}`;
  const entry = MEANING[key] ?? MEANING["adjustment:other"]!;
  return entry[side];
}

/**
 * A sale debits the customer; a sale return credits them back. A purchase
 * credits the supplier; a purchase return debits them. The value and tax lines
 * always sit on the opposite side.
 */
function partyIsDebit(flow: EntryFlow): boolean {
  return flow.id === "sale" || flow.id === "purchase-return";
}

export interface FlowCharge {
  chargeMasterId?: string | null;
  label: string;
  accountId: string;
  amount: string;
  gstHandling?: "follow_principal" | "sac_rate" | "none";
  sacCode?: string | null;
  gstRate?: string;
  cgst?: string;
  sgst?: string;
  igst?: string;
  affectsLandedCost?: boolean;
  landedCostBasis?: "value" | "qty" | "weight";
  costCentreId?: string | null;
  profitCentreId?: string | null;
  costCentreAllocations?: FlowCostCentreAllocationInput[];
}

export interface FlowStatutoryTax {
  kind: "tds" | "tcs";
  direction: "payable" | "receivable";
  sectionCode: string;
  statutoryRef: string;
  baseAmount: string;
  rate: string;
  taxAmount: string;
  panMissing: boolean;
  partyPan: string | null;
  accountId: string;
  isRcm?: boolean;
}

export interface BuildFlowArgs {
  flow: EntryFlow;
  accounts: FlowAccounts;
  /** Line items for the four flows that have a grid. */
  items: FlowLine[];
  /** Tax components resolved by the caller through TaxEngine. */
  tax: TaxComponent[];
  /**
   * Taxable amount per line key. When prices already include GST the engine
   * backs the tax out, and the value lines must carry that net amount.
   */
  netByLine?: Record<string, string>;
  /** Optional invoice-level cash discount posted separately to Discount Allowed/Received. */
  documentDiscount?: string | null;
  discountLedgerId?: string | null;
  isTaxInclusive?: boolean;
  charges?: FlowCharge[];
  tds?: FlowStatutoryTax | null;
  tdsLines?: FlowStatutoryTax[];
  tcs?: FlowStatutoryTax | null;
  isReverseCharge?: boolean;
  rcmPayableAccountId?: string | null;
  rcmItcDeferredAccountId?: string | null;
  /** DEC-04: Default 'on_payment' defers RCM Input ITC until cash payment of RCM tax. */
  rcmItcRecognition?: "on_payment" | "on_posting";
  /** Free debit/credit lines for Adjustment. */
  journal: Array<{
    accountId: string;
    debit: string;
    credit: string;
    profitCentreId?: string | null;
    profitCentreSource?: "user" | "rule" | "default" | "suggestion" | null;
    costCentreAllocations?: FlowCostCentreAllocationInput[];
    templateId?: string | null;
    internalOrderId?: string | null;
    costCategoryValues?: Record<string, string> | null;
    godownId?: string | null;
    itcEligibility?: ItcEligibilityKind | null;
    tdsSection?: string | null;
    tdsRate?: string | null;
    discountAmount?: string | null;
    discountPercent?: string | null;
    discountType?: DiscountType | null;
    discountValue?: string | null;
    freeQty?: string | null;
    narration?: string | null;
    postingType?: "REAL" | "STATISTICAL" | null;
  }>;
  /** Amount for Money in / Money out / Transfer. */
  amount: string;
  /** Bill reference for flows that create one; the voucher number when blank. */
  billName: string;
  dueDate: string | null;
  creditPeriodDays: number | null;
  /** Settlement allocations for Money in / Money out. */
  allocations: BillAllocationInput[];
  narration: string | null;
}

/**
 * Turns a guided flow into balanced kernel lines. Every amount is a decimal
 * string; the party line is the sum of the value lines plus tax, so the entry
 * balances by construction rather than by a rounding fudge.
 */
export function buildFlowLines(args: BuildFlowArgs): FlowPosting {
  const { flow, accounts, items, tax, journal, amount, allocations } = args;
  const lines: VoucherLineInput[] = [];
  const lineMeta: FlowPostingLineMeta[] = [];
  const effect: BookEffect[] = [];

  const push = (
    accountId: string,
    debit: Decimal,
    credit: Decimal,
    role: "party" | "cash" | "value" | "tax" | "other",
    billAllocations: BillAllocationInput[] = [],
    lineNarration: string | null = null,
    meta?: FlowPostingLineMeta,
  ) => {
    if (debit.isZero() && credit.isZero()) return;
    const side = debit.greaterThan(0) ? "debit" : "credit";
    const value = side === "debit" ? debit : credit;
    const resolvedName =
      accounts.names[accountId] ||
      (role === "party" ? accounts.partyName || "Party Account" : "") ||
      (role === "cash" ? accounts.cashAccountName || "Cash / Bank" : "") ||
      (role === "tax" ? "Duties & Taxes (GST)" : "") ||
      (role === "value"
        ? flow.voucherType === "sales"
          ? "Sales Account"
          : "Purchase Account"
        : "") ||
      "Ledger Account";

    lines.push({
      accountId,
      debit: formatMoney(debit),
      credit: formatMoney(credit),
      ledgerName: resolvedName,
      isParty: role === "party",
      narration: lineNarration,
      billAllocations,
      ...(meta?.internalOrderId
        ? { internalOrderId: meta.internalOrderId }
        : {}),
      ...(meta?.costCategoryValues
        ? { costCategoryValues: meta.costCategoryValues }
        : {}),
      ...(meta?.godownId ? { godownId: meta.godownId } : {}),
      ...(meta?.itcEligibility ? { itcEligibility: meta.itcEligibility } : {}),
      ...(meta?.tdsSection ? { tdsSection: meta.tdsSection } : {}),
      ...(meta?.tdsRate != null ? { tdsRate: meta.tdsRate } : {}),
      ...(meta?.discountAmount != null
        ? { discountAmount: meta.discountAmount }
        : {}),
      ...(meta?.discountPercent != null
        ? { discountPercent: meta.discountPercent }
        : {}),
      ...(meta?.postingType ? { postingType: meta.postingType } : {}),
    });
    lineMeta.push(
      meta ?? {
        kind:
          role === "value"
            ? "item"
            : role === "party"
              ? "party"
              : role === "cash"
                ? "cash"
                : role === "tax"
                  ? "tax"
                  : "other",
      },
    );
    effect.push({
      ledgerName: resolvedName,
      side,
      amount: formatMoney(value),
      meaning: meaningFor(flow, role, side),
    });
  };

  const newBill = (): BillAllocationInput[] =>
    flow.createsBill && args.billName
      ? [
          {
            billType: "new_ref",
            billName: args.billName,
            amount: "0.00",
            dueDate: args.dueDate,
            creditPeriodDays: args.creditPeriodDays,
          },
        ]
      : [];

  const noteBillAllocations = (): BillAllocationInput[] => {
    if (
      (flow.id === "sale-return" || flow.id === "purchase-return") &&
      allocations.length > 0
    ) {
      return allocations.map((a) => ({ ...a }));
    }
    return newBill();
  };

  if (flow.id === "adjustment") {
    for (let jIdx = 0; jIdx < journal.length; jIdx++) {
      const row = journal[jIdx]!;
      push(
        row.accountId,
        new Decimal(row.debit || "0"),
        new Decimal(row.credit || "0"),
        "other",
        [],
        row.narration || args.narration,
        {
          kind: "journal",
          index: jIdx,
          explicitProfitCentreId: row.profitCentreId ?? null,
          explicitProfitCentreSource: row.profitCentreSource ?? null,
          explicitCostAllocations: row.costCentreAllocations,
          templateId: row.templateId ?? null,
          internalOrderId: row.internalOrderId ?? null,
          costCategoryValues: row.costCategoryValues ?? null,
          godownId: row.godownId ?? null,
          itcEligibility: row.itcEligibility ?? null,
          tdsSection: row.tdsSection ?? null,
          tdsRate: row.tdsRate ?? null,
          discountAmount: row.discountAmount ?? null,
          discountPercent: row.discountPercent ?? null,
          postingType: row.postingType ?? null,
        },
      );
    }
    return finish(lines, effect, undefined, lineMeta);
  }

  if (flow.id === "transfer") {
    const value = new Decimal(amount || "0");
    push(
      accounts.toAccountId,
      value,
      new Decimal(0),
      "cash",
      [],
      args.narration,
      { kind: "cash" },
    );
    push(
      accounts.cashAccountId,
      new Decimal(0),
      value,
      "cash",
      [],
      args.narration,
      { kind: "cash" },
    );
    return finish(lines, effect, undefined, lineMeta);
  }

  if (flow.settlesBills) {
    const value = new Decimal(amount || "0");
    const cashDebit = flow.cash === "in";
    const isPartyCounter = accounts.counterLedgerIsParty !== false;
    push(
      accounts.cashAccountId,
      cashDebit ? value : new Decimal(0),
      cashDebit ? new Decimal(0) : value,
      "cash",
      [],
      args.narration,
      { kind: "cash" },
    );
    push(
      accounts.partyAccountId,
      cashDebit ? new Decimal(0) : value,
      cashDebit ? value : new Decimal(0),
      isPartyCounter ? "party" : "other",
      isPartyCounter ? allocations : [],
      args.narration,
      { kind: isPartyCounter ? "party" : "other" },
    );
    return finish(lines, effect, undefined, lineMeta);
  }

  // Sale, purchase and their returns: value lines, optional doc discount, then tax, then the party.
  const debitValue = !partyIsDebit(flow);
  const useDocDiscountLedger =
    !args.isTaxInclusive &&
    Boolean(args.discountLedgerId) &&
    new Decimal(args.documentDiscount || "0").gt(0);
  let grossTotal = new Decimal(0);
  let netTotal = new Decimal(0);
  const bill = noteBillAllocations();
  for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
    const item = items[itemIdx]!;
    const preDoc = lineAmount(item);
    const postDoc =
      args.netByLine && item.key in args.netByLine
        ? new Decimal(args.netByLine[item.key]!)
        : preDoc;
    const effectiveValue = useDocDiscountLedger ? preDoc : postDoc;
    if (effectiveValue.isZero()) continue;
    grossTotal = grossTotal.plus(preDoc);
    netTotal = netTotal.plus(postDoc);
    const resolvedDisc = resolveLineDiscount(item);
    const lineDiscountAmtStr = resolvedDisc.discountAmount.gt(0)
      ? formatMoney(resolvedDisc.discountAmount)
      : null;
    push(
      item.accountId,
      debitValue ? effectiveValue : new Decimal(0),
      debitValue ? new Decimal(0) : effectiveValue,
      "value",
      [],
      item.description || args.narration,
      {
        kind: "item",
        index: itemIdx,
        lineKey: item.key,
        stockItemId: item.stockItemId,
        explicitProfitCentreId: item.profitCentreId ?? null,
        explicitProfitCentreSource: item.profitCentreSource ?? null,
        explicitCostAllocations: item.costCentreAllocations,
        templateId: item.templateId ?? null,
        internalOrderId: item.internalOrderId ?? null,
        costCategoryValues: item.costCategoryValues ?? null,
        godownId: item.godownId ?? null,
        itcEligibility: item.itcEligibility ?? null,
        tdsSection: item.tdsSection ?? null,
        tdsRate: item.tdsRate ?? null,
        discountAmount: lineDiscountAmtStr,
        discountPercent: resolvedDisc.discountPercent,
        postingType: item.postingType ?? null,
      },
    );
  }

  let valueTotal = useDocDiscountLedger ? netTotal : netTotal;
  if (useDocDiscountLedger && args.discountLedgerId) {
    const discountAmt = grossTotal.minus(netTotal);
    if (discountAmt.gt(0)) {
      push(
        args.discountLedgerId,
        debitValue ? new Decimal(0) : discountAmt,
        debitValue ? discountAmt : new Decimal(0),
        "other",
        [],
        args.narration || "Invoice discount",
        { kind: "other" },
      );
    } else {
      valueTotal = grossTotal;
    }
  }

  let chargesTotal = new Decimal(0);
  for (let chIdx = 0; chIdx < (args.charges ?? []).length; chIdx++) {
    const ch = args.charges![chIdx]!;
    const chAmt = new Decimal(ch.amount || "0");
    if (chAmt.isZero() || !ch.accountId) continue;
    chargesTotal = chargesTotal.plus(chAmt);
    const chExplicitAllocs =
      ch.costCentreAllocations ??
      (ch.costCentreId
        ? [
            {
              costCentreId: ch.costCentreId,
              shareBasis: "derived" as const,
              source: "user" as const,
            },
          ]
        : undefined);
    push(
      ch.accountId,
      debitValue ? chAmt : new Decimal(0),
      debitValue ? new Decimal(0) : chAmt,
      "other",
      [],
      ch.label || args.narration,
      {
        kind: "charge",
        index: chIdx,
        explicitProfitCentreId: ch.profitCentreId ?? null,
        explicitCostAllocations: chExplicitAllocs,
      },
    );
  }

  for (let jIdx = 0; jIdx < journal.length; jIdx++) {
    const row = journal[jIdx]!;
    const dr = new Decimal(row.debit || "0");
    const cr = new Decimal(row.credit || "0");
    if (dr.isZero() && cr.isZero()) continue;
    if (!row.accountId) continue;
    push(row.accountId, dr, cr, "other", [], row.narration || args.narration, {
      kind: "journal",
      index: jIdx,
      explicitProfitCentreId: row.profitCentreId ?? null,
      explicitProfitCentreSource: row.profitCentreSource ?? null,
      explicitCostAllocations: row.costCentreAllocations,
      templateId: row.templateId ?? null,
      internalOrderId: row.internalOrderId ?? null,
      costCategoryValues: row.costCategoryValues ?? null,
      godownId: row.godownId ?? null,
      itcEligibility: row.itcEligibility ?? null,
      tdsSection: row.tdsSection ?? null,
      tdsRate: row.tdsRate ?? null,
      discountAmount: row.discountAmount ?? null,
      discountPercent: row.discountPercent ?? null,
      postingType: row.postingType ?? null,
    });
    chargesTotal = chargesTotal.plus(debitValue ? dr.minus(cr) : cr.minus(dr));
  }

  let taxTotal = new Decimal(0);
  let rcmLiabilityTotal = new Decimal(0);
  const deferRcmItc =
    Boolean(args.isReverseCharge) &&
    (flow.id === "purchase" || flow.id === "purchase-return") &&
    args.rcmItcRecognition !== "on_posting";

  for (const component of tax) {
    const value = new Decimal(component.amount || "0");
    if (value.isZero()) continue;
    const isRoundOff = component.accountName.toLowerCase().includes("round");
    const isRcmTaxLine =
      !isRoundOff &&
      args.isReverseCharge &&
      (flow.id === "purchase" || flow.id === "purchase-return");

    const id =
      isRcmTaxLine && deferRcmItc
        ? (args.rcmItcDeferredAccountId ??
          accountIdByName(accounts.names, "RCM ITC Deferred") ??
          "rcm-itc-deferred")
        : accountIdByName(accounts.names, component.accountName);
    if (id === null) {
      throw new Error(
        `Required tax or rounding ledger "${component.accountName}" was not found. Refresh your chart of accounts.`,
      );
    }
    taxTotal = taxTotal.plus(value);
    if (isRcmTaxLine) {
      rcmLiabilityTotal = rcmLiabilityTotal.plus(value);
    }
    const isNegative = value.isNegative();
    const absValue = value.abs();
    const labelPrefix =
      isRcmTaxLine && deferRcmItc ? "RCM ITC Deferred" : undefined;
    if (debitValue) {
      // Normally debited (e.g. purchase / sale-return)
      if (isNegative) {
        push(id, new Decimal(0), absValue, "tax", [], labelPrefix);
      } else {
        push(id, absValue, new Decimal(0), "tax", [], labelPrefix);
      }
    } else {
      // Normally credited (e.g. sale / purchase-return)
      if (isNegative) {
        push(id, absValue, new Decimal(0), "tax", [], labelPrefix);
      } else {
        push(id, new Decimal(0), absValue, "tax", [], labelPrefix);
      }
    }
  }

  if (
    args.isReverseCharge &&
    (flow.id === "purchase" || flow.id === "purchase-return") &&
    rcmLiabilityTotal.gt(0)
  ) {
    if (!args.rcmPayableAccountId) {
      throw new Error(
        'Cannot post Reverse Charge (RCM) voucher because the "RCM Payable" ledger is missing.',
      );
    }
    const rcmDebit = flow.id === "purchase-return";
    push(
      args.rcmPayableAccountId,
      rcmDebit ? rcmLiabilityTotal : new Decimal(0),
      rcmDebit ? new Decimal(0) : rcmLiabilityTotal,
      "tax",
      [],
      "RCM GST Liability",
    );
  }

  const grossInvoiceTotal = valueTotal
    .plus(chargesTotal)
    .plus(taxTotal)
    .minus(rcmLiabilityTotal);

  let netPartyTotal = grossInvoiceTotal;
  const partyDebit = partyIsDebit(flow);
  const isReturnFlow =
    flow.id === "sale-return" || flow.id === "purchase-return";

  const allTdsItems: FlowStatutoryTax[] = [
    ...(args.tds ? [args.tds] : []),
    ...(args.tdsLines ?? []),
  ];
  for (const tdsItem of allTdsItems) {
    if (
      tdsItem &&
      new Decimal(tdsItem.taxAmount || "0").gt(0) &&
      tdsItem.accountId
    ) {
      const tdsAmt = new Decimal(tdsItem.taxAmount);
      netPartyTotal = Decimal.max(new Decimal(0), netPartyTotal.minus(tdsAmt));
      const tdsIsDebit = isReturnFlow
        ? tdsItem.direction !== "receivable"
        : tdsItem.direction === "receivable";
      push(
        tdsItem.accountId,
        tdsIsDebit ? tdsAmt : new Decimal(0),
        tdsIsDebit ? new Decimal(0) : tdsAmt,
        "tax",
        [],
        `TDS ${tdsItem.sectionCode} @ ${tdsItem.rate}%`,
      );
    }
  }

  if (
    args.tcs &&
    new Decimal(args.tcs.taxAmount || "0").gt(0) &&
    args.tcs.accountId
  ) {
    const tcsAmt = new Decimal(args.tcs.taxAmount);
    netPartyTotal = netPartyTotal.plus(tcsAmt);
    const tcsIsDebit = isReturnFlow
      ? args.tcs.direction !== "receivable"
      : args.tcs.direction === "receivable";
    push(
      args.tcs.accountId,
      tcsIsDebit ? tcsAmt : new Decimal(0),
      tcsIsDebit ? new Decimal(0) : tcsAmt,
      "tax",
      [],
      `TCS ${args.tcs.sectionCode} @ ${args.tcs.rate}%`,
    );
  }

  const allocTotal = bill.reduce(
    (sum, b) => sum.plus(new Decimal(b.amount || "0")),
    new Decimal(0),
  );
  if (bill.length === 1 && allocTotal.isZero()) {
    bill[0]!.amount = formatMoney(netPartyTotal);
  } else if (
    bill.length > 0 &&
    allocTotal.lt(netPartyTotal) &&
    flow.createsBill &&
    args.billName
  ) {
    bill.push({
      billType: "new_ref",
      billName: args.billName,
      amount: formatMoney(netPartyTotal.minus(allocTotal)),
      dueDate: args.dueDate,
      creditPeriodDays: args.creditPeriodDays,
    });
  }
  push(
    accounts.partyAccountId,
    partyDebit ? netPartyTotal : D(0),
    partyDebit ? D(0) : netPartyTotal,
    "party",
    bill,
    args.narration,
  );

  return finish(lines, effect, grossInvoiceTotal, lineMeta);
}

function accountIdByName(
  names: Record<string, string>,
  name: string,
): string | null {
  const target = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!target) return null;
  for (const [id, ledgerName] of Object.entries(names)) {
    const curr = ledgerName.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (curr === target) return id;
  }
  return null;
}

function finish(
  lines: VoucherLineInput[],
  effect: BookEffect[],
  total?: Decimal,
  lineMeta?: FlowPostingLineMeta[],
): FlowPosting {
  const debit = lines.reduce((sum, l) => sum.plus(l.debit), D(0));
  return {
    lines,
    lineMeta,
    total: formatMoney(total ?? debit),
    effect,
  };
}

/** True when the entry can be posted: at least one line and debits equal credits. */
export function isBalanced(lines: VoucherLineInput[]): boolean {
  let debit = new Decimal(0);
  let credit = new Decimal(0);
  for (const line of lines) {
    debit = debit.plus(line.debit || "0");
    credit = credit.plus(line.credit || "0");
  }
  return debit.greaterThan(0) && debit.equals(credit);
}

/** dd/mm/yyyy plus N days, computed on the ISO string so no timezone can shift it. */
export function dueDateFrom(date: string, days: number | null): string | null {
  if (days === null || days < 0) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

const VOUCHER_TYPE_OR_ALIAS_TO_FLOW: Record<string, FlowId> = {
  sales: "sale",
  sale: "sale",
  purchases: "purchase",
  purchase: "purchase",
  receipt: "money-in",
  "money-in": "money-in",
  payment: "money-out",
  "money-out": "money-out",
  journal: "adjustment",
  adjustment: "adjustment",
  contra: "transfer",
  transfer: "transfer",
  credit_note: "sale-return",
  "sale-return": "sale-return",
  debit_note: "purchase-return",
  "purchase-return": "purchase-return",
};

export interface RcmPaymentFlowArgs {
  challanNo: string;
  challanDate: string;
  narration?: string | null;
  rcmPayableAccountId: string;
  electronicCashLedgerId: string;
  rcmItcDeferredAccountId: string;
  heads: Array<{
    headLabel: "CGST" | "SGST" | "IGST" | "Cess";
    inputAccountId: string;
    amount: string;
  }>;
  recognizeItc?: boolean;
}

/**
 * DEC-04: Builds balanced double-entry journal lines for `gst_payment` subtype when RCM tax
 * is paid via GST Electronic Cash Ledger (PMT-06):
 * 1) Dr RCM Payable / Cr GST Electronic Cash Ledger
 * 2) Dr Input CGST/SGST/IGST/Cess / Cr RCM ITC Deferred (recognizes ITC upon payment)
 */
export function buildRcmPaymentFlowLines(
  args: RcmPaymentFlowArgs,
): VoucherLineInput[] {
  const lines: VoucherLineInput[] = [];
  let totalCashPaid = new Decimal(0);
  const recognizeItc = args.recognizeItc !== false;
  const narr =
    args.narration?.trim() ||
    `RCM GST payment Challan ${args.challanNo} (${args.challanDate})`;

  for (const h of args.heads) {
    const amt = new Decimal(h.amount || "0").toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    if (amt.lte(0)) continue;
    totalCashPaid = totalCashPaid.plus(amt);
    if (recognizeItc) {
      lines.push({
        accountId: h.inputAccountId,
        debit: formatMoney(amt),
        credit: "0.00",
        narration: `Recognize Input ${h.headLabel} on RCM payment (${args.challanNo})`,
      });
    }
  }

  if (totalCashPaid.lte(0)) {
    throw new Error("Enter a positive RCM tax payment amount.");
  }

  const totalStr = formatMoney(totalCashPaid);
  lines.push({
    accountId: args.rcmPayableAccountId,
    debit: totalStr,
    credit: "0.00",
    narration: narr,
  });
  lines.push({
    accountId: args.electronicCashLedgerId,
    debit: "0.00",
    credit: totalStr,
    narration: narr,
  });

  if (recognizeItc) {
    lines.push({
      accountId: args.rcmItcDeferredAccountId,
      debit: "0.00",
      credit: totalStr,
      narration: `Clear RCM ITC Deferred on Challan ${args.challanNo}`,
    });
  }

  return lines;
}

/**
 * Maps a kernel `voucherType` or URL `flow`/`type` param into an EntryFlow definition. */
export function resolveEntryFlow(
  typeOrFlow: string | null | undefined,
): EntryFlow | null {
  if (!typeOrFlow) return null;
  const flowId = VOUCHER_TYPE_OR_ALIAS_TO_FLOW[typeOrFlow.trim().toLowerCase()];
  if (!flowId) return null;
  return ENTRY_FLOWS.find((f) => f.id === flowId) ?? null;
}
