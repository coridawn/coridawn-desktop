import Decimal from "decimal.js";
import { tagList, tagText, type XmlNode } from "./xml";

/** Canonical entities the importer understands. Order is the commit order. */
export const ENTITY_ORDER = [
  "account_group",
  "unit",
  "currency",
  "stock_group",
  "stock_category",
  "godown",
  "cost_centre",
  "voucher_type",
  "account",
  "price_list",
  "stock_item",
  "voucher",
] as const;

export type EntityKind = (typeof ENTITY_ORDER)[number];

export const ENTITY_LABELS: Record<EntityKind, string> = {
  account_group: "Account groups",
  unit: "Units",
  currency: "Currencies",
  stock_group: "Stock groups",
  stock_category: "Stock categories",
  godown: "Godowns",
  cost_centre: "Cost centres",
  voucher_type: "Voucher types",
  account: "Ledgers & parties",
  price_list: "Price lists",
  stock_item: "Stock items",
  voucher: "Vouchers",
};

/** Tally XML collection names accepted from the bridge or an XML export file. */
export const ENTITY_ALIASES: Record<string, EntityKind> = {
  group: "account_group",
  groups: "account_group",
  account_group: "account_group",
  "list of groups": "account_group",
  ledger: "account",
  ledgers: "account",
  account: "account",
  "list of ledgers": "account",
  unit: "unit",
  units: "unit",
  "list of units": "unit",
  stockgroup: "stock_group",
  stockgroups: "stock_group",
  stock_group: "stock_group",
  "list of stock groups": "stock_group",
  stockcategory: "stock_category",
  stockcategories: "stock_category",
  stock_category: "stock_category",
  "list of stock categories": "stock_category",
  godown: "godown",
  godowns: "godown",
  "list of godowns": "godown",
  costcentre: "cost_centre",
  costcentres: "cost_centre",
  cost_centre: "cost_centre",
  "list of cost centres": "cost_centre",
  currency: "currency",
  currencies: "currency",
  "list of currencies": "currency",
  vouchertype: "voucher_type",
  vouchertypes: "voucher_type",
  voucher_type: "voucher_type",
  "list of voucher types": "voucher_type",
  stockitem: "stock_item",
  stockitems: "stock_item",
  stock_item: "stock_item",
  "list of stock items": "stock_item",
  pricelist: "price_list",
  pricelists: "price_list",
  price_list: "price_list",
  "list of price levels": "price_list",
  "list of price lists": "price_list",
  voucher: "voucher",
  vouchers: "voucher",
  daybook: "voucher",
  "day book": "voucher",
  "list of vouchers": "voucher",
};

export type ReasonCode =
  | "MISSING_NAME"
  | "UNKNOWN_PARENT_GROUP"
  | "UNBALANCED_VOUCHER"
  | "UNKNOWN_LEDGER"
  | "NO_LEDGER_LINES"
  | "NO_STOCK_ITEM"
  | "INVALID_DATE"
  | "DUPLICATE_SOURCE_KEY"
  | "MISSING_AMOUNT"
  | "UNSUPPORTED_ENTITY"
  | "MISSING_PARENT_UNIT"
  | "INVALID_NUMBER"
  | "MISSING_CURRENCY"
  | "UNKNOWN_VOUCHER_TYPE"
  | "INVALID_XML"
  | "UNMAPPED_GROUP"
  | "PARTY_GROUP_MISMATCH"
  | "NEGATIVE_OPENING_STOCK";

export const REASON_MESSAGES: Record<ReasonCode, string> = {
  MISSING_NAME: "Record has no name or Tally GUID, so it cannot be identified.",
  UNKNOWN_PARENT_GROUP:
    "The parent group in Tally is not present in the imported group set.",
  UNBALANCED_VOUCHER:
    "Debit total does not equal credit total after normalisation.",
  UNKNOWN_LEDGER:
    "A voucher line references a ledger that is not in the imported ledger set.",
  NO_LEDGER_LINES: "The voucher has no accounting entries.",
  NO_STOCK_ITEM:
    "An inventory line references a stock item that is not in the imported stock set.",
  INVALID_DATE: "The voucher date is missing or not in a Tally date format.",
  DUPLICATE_SOURCE_KEY: "Two different Tally records claim the same identity.",
  MISSING_AMOUNT: "A line has no parseable amount.",
  UNSUPPORTED_ENTITY:
    "The uploaded collection is not part of the migration contract.",
  MISSING_PARENT_UNIT:
    "A compound unit is missing its base or additional unit.",
  INVALID_NUMBER: "A numeric field cannot be parsed as a decimal value.",
  MISSING_CURRENCY: "A currency referenced by a master was not imported.",
  UNKNOWN_VOUCHER_TYPE:
    "The voucher type is not in the imported voucher-type set; the voucher was imported with its Tally type name.",
  INVALID_XML: "Tally XML could not be parsed.",
  UNMAPPED_GROUP:
    "The ledger or group could not be mapped to an account group. Assign a group in the review queue before committing.",
  PARTY_GROUP_MISMATCH:
    "Party role conflicts with the selected account group subtree (customers must sit under Sundry Debtors; suppliers under Sundry Creditors).",
  NEGATIVE_OPENING_STOCK:
    "Stock item has a negative opening quantity, which is prohibited under AS 2 and quarantined for review.",
};

// ---------------------------------------------------------------------------
// Predefined Tally group hierarchy
// Source: https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/
// (28 predefined groups: 15 primary, 13 subgroups; accessed 2026-10-28).
// ---------------------------------------------------------------------------

export interface PredefinedGroup {
  name: string;
  parent: string | null;
  nature: "asset" | "liability" | "equity" | "income" | "expense";
  normalBalance: "Dr" | "Cr";
  primary: boolean;
}

export const TALLY_PREDEFINED_GROUPS: readonly PredefinedGroup[] = [
  {
    name: "Branch/Divisions",
    parent: null,
    nature: "liability",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Capital Account",
    parent: null,
    nature: "equity",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Current Assets",
    parent: null,
    nature: "asset",
    normalBalance: "Dr",
    primary: true,
  },
  {
    name: "Current Liabilities",
    parent: null,
    nature: "liability",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Direct Expenses",
    parent: null,
    nature: "expense",
    normalBalance: "Dr",
    primary: true,
  },
  {
    name: "Direct Incomes",
    parent: null,
    nature: "income",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Fixed Assets",
    parent: null,
    nature: "asset",
    normalBalance: "Dr",
    primary: true,
  },
  {
    name: "Indirect Expenses",
    parent: null,
    nature: "expense",
    normalBalance: "Dr",
    primary: true,
  },
  {
    name: "Indirect Incomes",
    parent: null,
    nature: "income",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Investments",
    parent: null,
    nature: "asset",
    normalBalance: "Dr",
    primary: true,
  },
  {
    name: "Loans (Liability)",
    parent: null,
    nature: "liability",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Misc. Expenses (ASSET)",
    parent: null,
    nature: "asset",
    normalBalance: "Dr",
    primary: true,
  },
  {
    name: "Purchase Accounts",
    parent: null,
    nature: "expense",
    normalBalance: "Dr",
    primary: true,
  },
  {
    name: "Sales Accounts",
    parent: null,
    nature: "income",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Suspense A/c",
    parent: null,
    nature: "liability",
    normalBalance: "Cr",
    primary: true,
  },
  {
    name: "Bank Accounts",
    parent: "Current Assets",
    nature: "asset",
    normalBalance: "Dr",
    primary: false,
  },
  {
    name: "Bank OD A/c",
    parent: "Loans (Liability)",
    nature: "liability",
    normalBalance: "Cr",
    primary: false,
  },
  {
    name: "Cash-in-hand",
    parent: "Current Assets",
    nature: "asset",
    normalBalance: "Dr",
    primary: false,
  },
  {
    name: "Deposits (Asset)",
    parent: "Current Assets",
    nature: "asset",
    normalBalance: "Dr",
    primary: false,
  },
  {
    name: "Duties & Taxes",
    parent: "Current Liabilities",
    nature: "liability",
    normalBalance: "Cr",
    primary: false,
  },
  {
    name: "Loans & Advances (Asset)",
    parent: "Current Assets",
    nature: "asset",
    normalBalance: "Dr",
    primary: false,
  },
  {
    name: "Provisions",
    parent: "Current Liabilities",
    nature: "liability",
    normalBalance: "Cr",
    primary: false,
  },
  {
    name: "Reserves & Surplus",
    parent: "Capital Account",
    nature: "equity",
    normalBalance: "Cr",
    primary: false,
  },
  {
    name: "Secured Loans",
    parent: "Loans (Liability)",
    nature: "liability",
    normalBalance: "Cr",
    primary: false,
  },
  {
    name: "Stock-in-hand",
    parent: "Current Assets",
    nature: "asset",
    normalBalance: "Dr",
    primary: false,
  },
  {
    name: "Sundry Creditors",
    parent: "Current Liabilities",
    nature: "liability",
    normalBalance: "Cr",
    primary: false,
  },
  {
    name: "Sundry Debtors",
    parent: "Current Assets",
    nature: "asset",
    normalBalance: "Dr",
    primary: false,
  },
  {
    name: "Unsecured Loans",
    parent: "Loans (Liability)",
    nature: "liability",
    normalBalance: "Cr",
    primary: false,
  },
];

const GROUP_INDEX = new Map(
  TALLY_PREDEFINED_GROUPS.map((g) => [g.name.toLowerCase(), g]),
);

const GROUP_ALIASES: Record<string, string> = {
  "bank od a/c (bank occ accounts)": "Bank OD A/c",
  "bank occ a/c": "Bank OD A/c",
  "bank occ accounts": "Bank OD A/c",
  "bank o/d account": "Bank OD A/c",
  "cash in hand": "Cash-in-hand",
  cash: "Cash-in-hand",
  bank: "Bank Accounts",
  "stock in hand": "Stock-in-hand",
  "duties and taxes": "Duties & Taxes",
  taxes: "Duties & Taxes",
  "gst payable": "Duties & Taxes",
  debtors: "Sundry Debtors",
  customers: "Sundry Debtors",
  "accounts receivable": "Sundry Debtors",
  "trade receivables": "Sundry Debtors",
  creditors: "Sundry Creditors",
  suppliers: "Sundry Creditors",
  vendors: "Sundry Creditors",
  "accounts payable": "Sundry Creditors",
  "trade payables": "Sundry Creditors",
  "direct income": "Direct Incomes",
  "indirect income": "Indirect Incomes",
  "direct expense": "Direct Expenses",
  "indirect expense": "Indirect Expenses",
  sales: "Sales Accounts",
  "sales account": "Sales Accounts",
  purchase: "Purchase Accounts",
  purchases: "Purchase Accounts",
  "purchase account": "Purchase Accounts",
  "loans & advances": "Loans & Advances (Asset)",
  deposits: "Deposits (Asset)",
  suspense: "Suspense A/c",
  "reserves and surplus": "Reserves & Surplus",
  capital: "Capital Account",
  "statutory & tax payables": "Duties & Taxes",
  "input tax credit (gst)": "Current Assets",
};

export function normalizeGroupLookupKey(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (GROUP_INDEX.has(cleaned) || GROUP_ALIASES[cleaned]) return cleaned;
  // Support hierarchical path strings such as "Assets › Current Assets › Sundry Debtors"
  if (cleaned.includes("›") || cleaned.includes(">")) {
    const parts = cleaned
      .split(/[›>]/)
      .map((p) => p.trim())
      .filter(Boolean);
    const leaf = parts[parts.length - 1];
    if (leaf) return leaf;
  }
  return cleaned;
}

export function predefinedGroup(name: string): PredefinedGroup | undefined {
  const key = normalizeGroupLookupKey(name);
  const direct = GROUP_INDEX.get(key);
  if (direct) return direct;
  const canonical = GROUP_ALIASES[key];
  return canonical ? GROUP_INDEX.get(canonical.toLowerCase()) : undefined;
}

export function isPartnerGroup(
  name: string | null | undefined,
): "debtor" | "creditor" | null {
  if (!name) return null;
  const lower = name.trim().toLowerCase();
  if (lower === "sundry debtors") return "debtor";
  if (lower === "sundry creditors") return "creditor";
  return null;
}

// ---------------------------------------------------------------------------
// Numeric and date normalisation (all money stays a decimal string)
// ---------------------------------------------------------------------------

const NUMBER_CLEAN = /[^0-9+\-.,]/g;

/**
 * Parses a Tally number into a decimal string with 2 places for money or the
 * requested scale for quantities/rates. Accepts thousands separators, currency
 * symbols, trailing Dr/Cr, parentheses for negatives and unicode minus.
 */
export function parseNumber(
  raw: string | undefined | null,
  scale: 2 | 4 | 6 = 2,
): string | null {
  if (raw === undefined || raw === null) return null;
  let value = raw.replace(/\u2212/g, "-").trim();
  if (!value) return null;
  value = value.replace(/\s*(dr|cr)\.?$/i, "");
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1);
  }
  value = value.replace(/[₹$£€]/g, "").replace(NUMBER_CLEAN, "");
  // Indian grouping: 1,23,456.78 — commas are always thousands separators here.
  value = value.replace(/,/g, "");
  if (value === "" || value === "-" || value === "+" || value === ".")
    return null;
  try {
    const decimal = new Decimal(value);
    if (!decimal.isFinite()) return null;
    return (negative ? decimal.negated() : decimal).toFixed(scale);
  } catch {
    return null;
  }
}

/** Splits "10 nos" / "1.50 Kg" into quantity and unit symbol. */
export function parseQuantity(
  raw: string | undefined | null,
): { quantity: string; unit?: string } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(-?[\d.,]+)\s*(.*)$/);
  if (!match) return null;
  const quantity = parseNumber(match[1]!, 4);
  if (quantity === null) return null;
  const unit = match[2]?.trim() || undefined;
  return { quantity, unit };
}

/** Parses "15000.00/nos" into a rate string. */
export function parseRate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const beforeSlash = raw.split("/")[0] ?? raw;
  return parseNumber(beforeSlash, 2);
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

/** Tally date → ISO YYYY-MM-DD. Accepts YYYYMMDD, D-M-YYYY and D-Mon-YYYY. */
export function parseTallyDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;
  if (/^\d{8}$/.test(value)) {
    const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
    return isIsoDate(iso) ? iso : null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return isIsoDate(value) ? value : null;
  const parts = value.split(/[-/.]/).map((p) => p.trim());
  if (parts.length === 3) {
    const [d, m, y] = parts;
    const day = Number(d);
    const year = Number(y);
    const month = /^\d+$/.test(m!)
      ? Number(m)
      : MONTHS[m!.slice(0, 3).toLowerCase()];
    if (
      month &&
      day &&
      year &&
      day >= 1 &&
      day <= 31 &&
      month >= 1 &&
      month <= 12 &&
      year > 1900
    ) {
      const iso = `${year.toString().padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      return isIsoDate(iso) ? iso : null;
    }
  }
  return null;
}

function isIsoDate(value: string): boolean {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

export function isTruthyTally(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const value = raw.trim().toLowerCase();
  return value === "yes" || value === "true" || value === "1" || value === "y";
}

export function boolString(value: boolean | undefined): string {
  return value ? "Yes" : "No";
}

// ---------------------------------------------------------------------------
// Canonical payloads
// ---------------------------------------------------------------------------

export interface CanonicalBase {
  name: string;
  guid?: string;
  raw?: unknown;
}

export interface GroupRecord extends CanonicalBase {
  parent?: string;
  alias?: string;
  description?: string;
  isPrimary?: boolean;
  isRevenue?: boolean;
  isDeemedPositive?: boolean;
}

export interface LedgerOpeningBill {
  name: string;
  type?: string;
  amount: string;
  creditPeriodDays?: number;
  dueDate?: string;
}

export interface LedgerRecord extends CanonicalBase {
  parent: string;
  alias?: string;
  description?: string;
  openingBalance: string;
  closingBalance?: string;
  gstin?: string;
  pan?: string;
  gstRegistrationType?: string;
  stateName?: string;
  partyType?: "debtor" | "creditor";
  billWiseEnabled?: boolean;
  creditPeriodDays?: number;
  creditLimit?: string;
  addresses?: string[];
  email?: string;
  phone?: string;
  contactPerson?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankBranch?: string;
  currencyName?: string;
  isPredefined?: boolean;
  openingBills?: LedgerOpeningBill[];
}

export interface UnitRecord extends CanonicalBase {
  symbol?: string;
  originalName?: string;
  isSimple: boolean;
  decimalPlaces?: number;
  baseUnit?: string;
  additionalUnit?: string;
  conversion?: string;
}

export interface StockGroupRecord extends CanonicalBase {
  parent?: string;
  alias?: string;
}

export interface StockCategoryRecord extends CanonicalBase {
  parent?: string;
  alias?: string;
}

export interface GodownRecord extends CanonicalBase {
  parent?: string;
  alias?: string;
}

export interface CurrencyRecord extends CanonicalBase {
  symbol?: string;
  formalName?: string;
  decimalPlaces?: number;
  isBase?: boolean;
}

export interface CostCentreRecord extends CanonicalBase {
  parent?: string;
  alias?: string;
}

export interface VoucherTypeRecord extends CanonicalBase {
  parent?: string;
  baseType?: string;
  isActive?: boolean;
  numberingPrefix?: string;
  numberingSuffix?: string;
  numberingStart?: number;
  numberingPadding?: number;
}

export interface StockOpeningRecord {
  godown?: string;
  batch?: string;
  serial?: string;
  quantity: string;
  rate: string;
  value: string;
  manufacturingDate?: string;
  expiryDate?: string;
}

export interface StockItemRecord extends CanonicalBase {
  parent?: string;
  category?: string;
  alias?: string;
  description?: string;
  baseUnit?: string;
  altUnit?: string;
  altConversion?: string;
  hsnSac?: string;
  gstRate?: string;
  gstSupplyType?: string;
  mrp?: string;
  reorderLevel?: string;
  minimumOrderQty?: string;
  openingQuantity: string;
  openingRate: string;
  openingValue: string;
  isBatchWise?: boolean;
  isSerialWise?: boolean;
  standardCost?: string;
  standardSellingPrice?: string;
  openings?: StockOpeningRecord[];
}

export interface PriceListLineRecord {
  item: string;
  rate: string;
  discountPercent?: string;
  applicableFrom?: string;
}

export interface PriceListRecord extends CanonicalBase {
  applicableFrom?: string;
  lines: PriceListLineRecord[];
}

export interface BillAllocationRecord {
  name: string;
  type?: string;
  amount: string;
  dueDate?: string;
  creditPeriodDays?: number;
}

export interface CostCentreAllocationRecord {
  name: string;
  amount: string;
}

export interface TaxDetailRecord {
  ledgerName: string;
  taxType?: string;
  rate?: string;
  taxableValue: string;
  amount: string;
  isDeemedPositive?: boolean;
}

export interface LedgerEntryRecord {
  ledger: string;
  amount: string;
  isDeemedPositive: boolean;
  isParty?: boolean;
  narration?: string;
  billAllocations?: BillAllocationRecord[];
  costCentres?: CostCentreAllocationRecord[];
  gstRate?: string;
  taxAmount?: string;
}

export interface InventoryAllocationRecord {
  ledger: string;
  amount: string;
  isDeemedPositive?: boolean;
}

export interface StockEntryRecord {
  item: string;
  quantity: string;
  billedQuantity: string;
  unit?: string;
  rate: string;
  amount: string;
  discount?: string;
  godown?: string;
  batch?: string;
  serial?: string;
  hsnSac?: string;
  gstRate?: string;
  isDeemedPositive?: boolean;
  narration?: string;
  allocations?: InventoryAllocationRecord[];
}

export interface VoucherRecord extends CanonicalBase {
  typeName: string;
  subtype?: string;
  number: string;
  date: string;
  effectiveDate?: string;
  narration?: string;
  partyName?: string;
  partyGstin?: string;
  placeOfSupply?: string;
  reference?: string;
  referenceDate?: string;
  roundOff?: string;
  isInvoice?: boolean;
  isCancelled?: boolean;
  isOptional?: boolean;
  isPostDated?: boolean;
  totalAmount?: string;
  ledgerEntries: LedgerEntryRecord[];
  stockEntries: StockEntryRecord[];
  taxDetails: TaxDetailRecord[];
}

export type EntityRecord =
  | GroupRecord
  | LedgerRecord
  | UnitRecord
  | StockGroupRecord
  | StockCategoryRecord
  | GodownRecord
  | CurrencyRecord
  | CostCentreRecord
  | VoucherTypeRecord
  | StockItemRecord
  | PriceListRecord
  | VoucherRecord;

export interface StagedRecord {
  entity: EntityKind;
  sourceKey: string;
  sourceGuid?: string;
  sourceName?: string;
  payload: EntityRecord;
}

/** Reads repeated nested list elements by tag name, case-insensitively. */
export function listNodes(node: XmlNode, ...names: string[]): XmlNode[] {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  return node.children.filter((c) => wanted.has(c.name.toLowerCase()));
}

export function firstText(
  node: XmlNode,
  ...names: string[]
): string | undefined {
  for (const name of names) {
    const value = tagText(node, name);
    if (value !== undefined) return value;
  }
  return undefined;
}

export function allText(node: XmlNode, ...names: string[]): string[] {
  for (const name of names) {
    const values = tagList(node, name);
    if (values.length > 0) return values;
  }
  return [];
}
