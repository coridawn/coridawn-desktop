import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import { createHash } from "node:crypto";
import { z } from "zod";

ensureMoneyDecimalConfig();
import {
  decodeErpBuffer,
  parseXml,
  findNodes,
  tagText,
  nodeToJson,
  type XmlNode,
} from "./xml";
import { isTallyJsonContent, isTallyXmlContent } from "./tally-json";
import {
  ENTITY_ORDER,
  listNodes,
  parseNumber,
  parseTallyDate,
  type EntityKind,
  type GroupRecord,
  type LedgerRecord,
  type StockEntryRecord,
  type StockItemRecord,
  type TaxDetailRecord,
  type UnitRecord,
  type VoucherRecord,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tx = any;
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface BusyCompanyProfile {
  legalName: string;
  tradeName?: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  address?: string;
  email?: string;
  phone?: string;
  fyStart: string;
  booksBeginDate: string;
  currency: string;
  sourceAdapter: "busy_xml" | "busy_json" | "busy_csv";
}

export const busyGroupSchema = z.object({
  name: z.string().min(1),
  parent: z.string().optional(),
  guid: z.string().optional(),
});

export const busyLedgerSchema = z.object({
  name: z.string().min(1),
  parent: z.string().default("Current Liabilities"),
  openingBalance: z.string().default("0.00"),
  openingDrCr: z.enum(["Dr", "Cr"]).optional(),
  closingBalance: z.string().optional(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  stateName: z.string().optional(),
  address: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  guid: z.string().optional(),
});

export const busyItemSchema = z.object({
  name: z.string().min(1),
  parent: z.string().optional(),
  unit: z.string().default("NOS"),
  hsnSac: z.string().optional(),
  gstRate: z.string().optional(),
  openingQuantity: z.string().default("0.0000"),
  openingRate: z.string().default("0.00"),
  openingValue: z.string().default("0.00"),
  standardSellingPrice: z.string().optional(),
  standardCost: z.string().optional(),
  mrp: z.string().optional(),
  guid: z.string().optional(),
});

export const busyVoucherSchema = z.object({
  typeName: z.string().min(1),
  number: z.string().default(""),
  date: z.string().min(1),
  narration: z.string().optional(),
  partyName: z.string().optional(),
  partyGstin: z.string().optional(),
  placeOfSupply: z.string().optional(),
  guid: z.string().optional(),
  ledgerEntries: z.array(
    z.object({
      ledger: z.string().min(1),
      amount: z.string(),
      isDeemedPositive: z.boolean(),
      isParty: z.boolean().optional(),
    }),
  ),
  stockEntries: z
    .array(
      z.object({
        item: z.string().min(1),
        quantity: z.string(),
        billedQuantity: z.string(),
        unit: z.string().optional(),
        rate: z.string(),
        amount: z.string(),
        hsnSac: z.string().optional(),
        gstRate: z.string().optional(),
      }),
    )
    .default([]),
  taxDetails: z
    .array(
      z.object({
        ledgerName: z.string(),
        taxType: z.string().optional(),
        rate: z.string().optional(),
        taxableValue: z.string(),
        amount: z.string(),
      }),
    )
    .default([]),
});

const BUSY_GROUP_MAP: Record<string, string> = {
  "sundry debtors": "Sundry Debtors",
  debtors: "Sundry Debtors",
  customers: "Sundry Debtors",
  "sundry creditors": "Sundry Creditors",
  creditors: "Sundry Creditors",
  suppliers: "Sundry Creditors",
  "cash-in-hand": "Cash-in-hand",
  "cash in hand": "Cash-in-hand",
  cash: "Cash-in-hand",
  "bank accounts": "Bank Accounts",
  bank: "Bank Accounts",
  "bank o/d account": "Bank OD A/c",
  "bank od": "Bank OD A/c",
  "duties & taxes": "Duties & Taxes",
  "duties and taxes": "Duties & Taxes",
  taxes: "Duties & Taxes",
  "sales accounts": "Sales Accounts",
  sale: "Sales Accounts",
  sales: "Sales Accounts",
  "purchase accounts": "Purchase Accounts",
  purchase: "Purchase Accounts",
  purchases: "Purchase Accounts",
  "direct expenses": "Direct Expenses",
  "expenses (direct/mfg.)": "Direct Expenses",
  "indirect expenses": "Indirect Expenses",
  "expenses (indirect/admn.)": "Indirect Expenses",
  "direct incomes": "Direct Incomes",
  "income (direct/opr.)": "Direct Incomes",
  "indirect incomes": "Indirect Incomes",
  "income (indirect)": "Indirect Incomes",
  "capital account": "Capital Account",
  capital: "Capital Account",
  "fixed assets": "Fixed Assets",
  "current assets": "Current Assets",
  "current liabilities": "Current Liabilities",
  "loans (liability)": "Loans (Liability)",
  "secured loans": "Secured Loans",
  "unsecured loans": "Unsecured Loans",
  "loans & advances (asset)": "Loans & Advances (Asset)",
  "stock-in-hand": "Stock-in-Hand",
  provisions: "Provisions",
  "reserves & surplus": "Reserves & Surplus",
  "suspense account": "Suspense A/c",
  "suspense a/c": "Suspense A/c",
};

export function mapBusyGroupToStatutory(name?: string): string {
  if (!name) return "Current Liabilities";
  const key = name.trim().toLowerCase();
  return BUSY_GROUP_MAP[key] ?? name.trim();
}

function toSignedTallyBalance(
  amountRaw: string | undefined,
  drcrRaw?: string,
): string {
  const num = parseNumber(amountRaw, 2);
  if (!num) return "0.00";
  const dec = new Decimal(num).abs();
  if (dec.isZero()) return "0.00";
  const rawLower = (amountRaw ?? "").toLowerCase();
  const sideLower = (drcrRaw ?? "").trim().toLowerCase();
  const isDebit =
    sideLower === "dr" ||
    sideLower === "debit" ||
    sideLower === "d" ||
    (!sideLower && /\bdr\.?$/i.test(rawLower)) ||
    (!sideLower && new Decimal(num).isNegative());
  // commitLedgers flips negative -> Dr and positive -> Cr
  return formatMoney(isDebit ? dec.negated() : dec);
}

function hashPayload(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function makeSourceKey(
  entity: EntityKind,
  name: string,
  guid?: string,
): string {
  return guid
    ? `guid:${guid.toLowerCase()}`
    : `${entity}:${name.trim().toLowerCase()}`;
}

export function isBusyDocument(
  content: Buffer | string,
  filename?: string,
): boolean {
  const nameLower = (filename ?? "").toLowerCase();
  const text = typeof content === "string" ? content : decodeErpBuffer(content);
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  if (isTallyXmlContent(trimmed) || isTallyJsonContent(trimmed, filename)) {
    return false;
  }

  if (
    lower.includes("<busydata") ||
    lower.includes("<accountmaster") ||
    lower.includes("<vchtype") ||
    lower.includes("<compname") ||
    (lower.includes("<masters>") && lower.includes("<account>")) ||
    (lower.includes("<transactions>") && lower.includes("<vch>"))
  ) {
    return true;
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return (
      lower.includes("accounts") ||
      lower.includes("vouchers") ||
      lower.includes("busy") ||
      lower.includes("openingdr")
    );
  }

  if (nameLower.endsWith(".csv") && lower.includes("vch no")) {
    return true;
  }
  return false;
}

function parseCsvLines(source: string): string[][] {
  const lines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines.map((line) => {
    const out: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  });
}

function normalizeBusyVoucherType(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower.includes("sale") && lower.includes("ret")) return "Credit Note";
  if (lower.includes("purchase") && lower.includes("ret")) return "Debit Note";
  if (lower.includes("credit")) return "Credit Note";
  if (lower.includes("debit")) return "Debit Note";
  if (lower.includes("sale")) return "Sales";
  if (lower.includes("purc")) return "Purchase";
  if (lower.includes("rcpt") || lower.includes("receipt")) return "Receipt";
  if (lower.includes("pymt") || lower.includes("payment")) return "Payment";
  if (lower.includes("cntr") || lower.includes("contra")) return "Contra";
  if (lower.includes("jrnl") || lower.includes("journal")) return "Journal";
  return raw.trim() || "Journal";
}

function firstTagAcross(node: XmlNode, ...tags: string[]): string | undefined {
  for (const t of tags) {
    const val = tagText(node, t);
    if (val !== undefined && val.trim().length > 0) return val.trim();
  }
  return undefined;
}

export interface ParsedBusyBundle {
  profile: BusyCompanyProfile;
  records: Map<
    EntityKind,
    Array<{
      sourceKey: string;
      sourceGuid?: string;
      sourceName: string;
      payload: Record<string, unknown>;
    }>
  >;
}

function pushRecord(
  records: ParsedBusyBundle["records"],
  entity: EntityKind,
  name: string,
  payload: Record<string, unknown>,
  guid?: string,
  explicitKey?: string,
) {
  const trimmedName = name.trim();
  if (!trimmedName) return;
  let bucket = records.get(entity);
  if (!bucket) {
    bucket = [];
    records.set(entity, bucket);
  }
  bucket.push({
    sourceKey: explicitKey ?? makeSourceKey(entity, trimmedName, guid),
    sourceGuid: guid,
    sourceName: trimmedName,
    payload,
  });
}

function parseBusyXml(source: string): ParsedBusyBundle {
  const root = parseXml(source);
  const compNodes = findNodes(
    root,
    "Company",
    "CompanyInfo",
    "CompDetails",
    "Header",
  );
  const compNode = compNodes[0];

  const legalName =
    (compNode &&
      firstTagAcross(
        compNode,
        "CompName",
        "CompanyName",
        "Name",
        "LegalName",
      )) ||
    "Imported BUSY Company";
  const gstin = compNode
    ? firstTagAcross(compNode, "GSTNo", "GSTIN", "TaxNo")
    : undefined;
  const pan =
    (compNode && firstTagAcross(compNode, "PAN", "ITPan", "PANNo")) ||
    (gstin && gstin.length >= 12 ? gstin.slice(2, 12) : undefined);
  const fyStartRaw = compNode
    ? firstTagAcross(
        compNode,
        "FinYearFrom",
        "FinYear",
        "FYStart",
        "StartingFrom",
      )
    : undefined;
  const booksRaw = compNode
    ? firstTagAcross(compNode, "BooksBegin", "BooksFrom")
    : undefined;

  const fyStart = parseTallyDate(fyStartRaw) ?? "2026-04-01";
  const booksBeginDate = parseTallyDate(booksRaw) ?? fyStart;

  const profile: BusyCompanyProfile = {
    legalName,
    tradeName:
      (compNode && firstTagAcross(compNode, "ShortName", "TradeName")) ||
      undefined,
    gstin: gstin?.toUpperCase(),
    pan: pan?.toUpperCase(),
    stateCode: gstin && /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : undefined,
    address:
      (compNode &&
        firstTagAcross(compNode, "Address", "Address1", "FullAddress")) ||
      undefined,
    email: compNode ? firstTagAcross(compNode, "Email", "EMail") : undefined,
    phone: compNode
      ? firstTagAcross(compNode, "Mobile", "Phone", "TelNo")
      : undefined,
    fyStart,
    booksBeginDate,
    currency: "INR",
    sourceAdapter: "busy_xml",
  };

  const records: ParsedBusyBundle["records"] = new Map();
  const seenUnits = new Set<string>();
  const seenGroups = new Set<string>();

  const ensureGroup = (rawName: string, parent?: string) => {
    const canonical = mapBusyGroupToStatutory(rawName);
    const key = canonical.toLowerCase();
    if (seenGroups.has(key)) return canonical;
    seenGroups.add(key);
    const payload: GroupRecord = {
      name: canonical,
      parent: parent ? mapBusyGroupToStatutory(parent) : undefined,
    };
    pushRecord(
      records,
      "account_group",
      canonical,
      payload as unknown as Record<string, unknown>,
    );
    return canonical;
  };

  // 1. Account Groups
  const groupNodes = findNodes(
    root,
    "AccountGroup",
    "AccGroup",
    "GroupMaster",
    "Group",
  );
  for (const node of groupNodes) {
    const name = firstTagAcross(node, "Name", "GroupName", "Alias");
    if (!name) continue;
    const parent = firstTagAcross(node, "ParentGroup", "UnderGroup", "Parent");
    const guid = firstTagAcross(node, "GUID", "MasterCode", "Code");
    const canonical = mapBusyGroupToStatutory(name);
    seenGroups.add(canonical.toLowerCase());
    pushRecord(
      records,
      "account_group",
      canonical,
      {
        name: canonical,
        guid,
        parent:
          parent && parent.toLowerCase() !== "primary"
            ? mapBusyGroupToStatutory(parent)
            : undefined,
        raw: nodeToJson(node),
      },
      guid,
    );
  }

  // 2. Ledgers / Accounts
  const accountNodes = findNodes(
    root,
    "Account",
    "AccountMaster",
    "AccMaster",
    "PartyMaster",
    "Ledger",
  );
  for (const node of accountNodes) {
    const name = firstTagAcross(node, "Name", "AccName", "PrintName");
    if (!name) continue;
    const guid = firstTagAcross(node, "GUID", "MasterCode", "Code");
    const rawGroup =
      firstTagAcross(node, "ParentGroup", "GroupName", "Parent") ??
      "Current Liabilities";
    const groupName = ensureGroup(rawGroup);

    const opDr = parseNumber(
      firstTagAcross(node, "OpBalDr", "OpeningDr", "DrBal"),
      2,
    );
    const opCr = parseNumber(
      firstTagAcross(node, "OpBalCr", "OpeningCr", "CrBal"),
      2,
    );
    let openingBalance: string;
    if (opDr && !D(opDr).isZero()) {
      openingBalance = formatMoney(D(opDr).abs().negated());
    } else if (opCr && !D(opCr).isZero()) {
      openingBalance = formatMoney(D(opCr).abs());
    } else {
      openingBalance = toSignedTallyBalance(
        firstTagAcross(node, "OpBal", "OpeningBalance"),
        firstTagAcross(node, "OpDrCr", "BalType", "DrCr"),
      );
    }

    const closing = firstTagAcross(node, "ClosingBal", "ClosingBalance");
    const ledgerGstin = firstTagAcross(node, "GSTNo", "GSTIN", "PartyGSTIN");
    const payload: LedgerRecord = {
      name,
      guid,
      parent: groupName,
      alias: firstTagAcross(node, "Alias", "ShortName"),
      openingBalance,
      closingBalance: closing
        ? toSignedTallyBalance(closing, firstTagAcross(node, "ClDrCr"))
        : undefined,
      gstin: ledgerGstin?.toUpperCase(),
      pan:
        firstTagAcross(node, "PAN", "ITPan")?.toUpperCase() ??
        (ledgerGstin && ledgerGstin.length >= 12
          ? ledgerGstin.slice(2, 12).toUpperCase()
          : undefined),
      stateName: firstTagAcross(node, "StateName", "State"),
      addresses: [firstTagAcross(node, "Address", "Address1")].filter(
        (x): x is string => Boolean(x),
      ),
      email: firstTagAcross(node, "Email", "EMail"),
      phone: firstTagAcross(node, "Mobile", "Phone"),
      raw: nodeToJson(node),
    };
    pushRecord(
      records,
      "account",
      name,
      payload as unknown as Record<string, unknown>,
      guid,
    );
  }

  // 3. Units & Stock Items
  const unitNodes = findNodes(root, "Unit", "UnitMaster");
  for (const node of unitNodes) {
    const symbol = firstTagAcross(node, "Symbol", "UnitName", "Name");
    if (!symbol) continue;
    seenUnits.add(symbol.toLowerCase());
    const payload: UnitRecord = {
      name: symbol,
      symbol,
      originalName: firstTagAcross(node, "FormalName", "Name") ?? symbol,
      isSimple: true,
      decimalPlaces:
        parseInt(firstTagAcross(node, "DecimalPlaces") ?? "2", 10) || 2,
    };
    pushRecord(
      records,
      "unit",
      symbol,
      payload as unknown as Record<string, unknown>,
    );
  }

  const itemNodes = findNodes(root, "Item", "ItemMaster", "StockItem");
  for (const node of itemNodes) {
    const name = firstTagAcross(node, "Name", "ItemName", "PrintName");
    if (!name) continue;
    const guid = firstTagAcross(node, "GUID", "MasterCode", "ItemCode");
    const unit =
      firstTagAcross(node, "MainUnit", "UnitName", "Unit", "BaseUnits") ??
      "NOS";
    if (!seenUnits.has(unit.toLowerCase())) {
      seenUnits.add(unit.toLowerCase());
      pushRecord(records, "unit", unit, {
        name: unit,
        symbol: unit,
        isSimple: true,
        decimalPlaces: 2,
      });
    }
    const qty =
      parseNumber(
        firstTagAcross(node, "OpQty", "OpeningQty", "OpeningBalance"),
        4,
      ) ?? "0.0000";
    const val =
      parseNumber(
        firstTagAcross(node, "OpVal", "OpeningVal", "OpeningValue"),
        2,
      ) ?? "0.00";
    const qtyDec = new Decimal(qty);
    const valDec = new Decimal(val);
    const rate =
      parseNumber(
        firstTagAcross(node, "OpRate", "OpeningRate", "CostPrice"),
        6,
      ) ?? (qtyDec.gt(0) ? formatMoney(valDec.div(qtyDec)) : "0.00");

    const gstRateRaw = firstTagAcross(
      node,
      "TaxCategory",
      "GSTRate",
      "TaxRate",
      "IGSTRate",
    );
    const gstMatch = gstRateRaw?.match(/(\d+(?:\.\d+)?)/);

    const payload: StockItemRecord = {
      name,
      guid,
      parent: firstTagAcross(node, "ParentGroup", "ItemGroup", "GroupName"),
      alias: firstTagAcross(node, "Alias"),
      baseUnit: unit,
      hsnSac: firstTagAcross(node, "HSNCode", "HSN", "SAC", "HSNSAC"),
      gstRate: gstMatch?.[1],
      mrp:
        parseNumber(firstTagAcross(node, "MRP", "SalePrice"), 2) ?? undefined,
      standardSellingPrice:
        parseNumber(firstTagAcross(node, "SalePrice", "SellingPrice"), 2) ??
        undefined,
      standardCost:
        parseNumber(firstTagAcross(node, "PurchasePrice", "CostPrice"), 2) ??
        undefined,
      openingQuantity: qty,
      openingRate: rate,
      openingValue: val,
      raw: nodeToJson(node),
    };
    pushRecord(
      records,
      "stock_item",
      name,
      payload as unknown as Record<string, unknown>,
      guid,
    );
  }

  // 4. Vouchers
  const voucherNodes = findNodes(
    root,
    "Voucher",
    "Vch",
    "SaleVoucher",
    "PurchaseVoucher",
    "PaymentVoucher",
    "ReceiptVoucher",
    "JournalVoucher",
    "ContraVoucher",
  );
  for (const node of voucherNodes) {
    const rawType =
      firstTagAcross(node, "VchType", "VoucherType", "VchTypeName") ??
      "Journal";
    const typeName = normalizeBusyVoucherType(rawType);
    const number =
      firstTagAcross(node, "VchNo", "VoucherNo", "InvoiceNo", "Number") ?? "";
    const date =
      parseTallyDate(firstTagAcross(node, "VchDate", "Date", "VoucherDate")) ??
      "";
    const guid = firstTagAcross(node, "GUID", "VchCode", "MasterCode");
    const partyName = firstTagAcross(
      node,
      "PartyName",
      "MasterName1",
      "AccountName",
    );
    const narration = firstTagAcross(node, "Narration", "Remarks");

    const ledgerEntries: VoucherRecord["ledgerEntries"] = [];
    const ledgerNodes = [
      ...listNodes(node, "AccEntries", "AccEntry", "LedgerEntry", "AccDetail"),
      ...node.children.flatMap((c) =>
        listNodes(c, "AccEntry", "LedgerEntry", "AccDetail"),
      ),
    ];

    for (const ln of ledgerNodes) {
      const ledger = firstTagAcross(
        ln,
        "AccountName",
        "AccName",
        "LedgerName",
        "Name",
      );
      if (!ledger) continue;
      const dr = parseNumber(firstTagAcross(ln, "DrAmt", "Debit", "Dr"), 2);
      const cr = parseNumber(firstTagAcross(ln, "CrAmt", "Credit", "Cr"), 2);
      if (dr && !new Decimal(dr).isZero()) {
        ledgerEntries.push({
          ledger,
          amount: formatMoney(D(dr).abs()),
          isDeemedPositive: true,
          isParty: Boolean(
            partyName && ledger.toLowerCase() === partyName.toLowerCase(),
          ),
        });
      } else if (cr && !new Decimal(cr).isZero()) {
        ledgerEntries.push({
          ledger,
          amount: formatMoney(D(cr).abs()),
          isDeemedPositive: false,
          isParty: Boolean(
            partyName && ledger.toLowerCase() === partyName.toLowerCase(),
          ),
        });
      } else {
        const amt = parseNumber(firstTagAcross(ln, "Amt", "Amount"), 2);
        const typeStr = (
          firstTagAcross(ln, "AmtType", "DrCr") ?? ""
        ).toLowerCase();
        if (amt && !new Decimal(amt).isZero()) {
          const dec = new Decimal(amt);
          const isDebit = typeStr === "dr" || (!typeStr && dec.isNegative());
          ledgerEntries.push({
            ledger,
            amount: formatMoney(dec.abs()),
            isDeemedPositive: isDebit,
            isParty: Boolean(
              partyName && ledger.toLowerCase() === partyName.toLowerCase(),
            ),
          });
        }
      }
    }

    const stockEntries: StockEntryRecord[] = [];
    const taxDetails: TaxDetailRecord[] = [];
    const itemNodesInVch = [
      ...listNodes(
        node,
        "ItemEntries",
        "ItemEntry",
        "StockEntry",
        "ItemDetail",
      ),
      ...node.children.flatMap((c) =>
        listNodes(c, "ItemEntry", "StockEntry", "ItemDetail"),
      ),
    ];
    for (const sn of itemNodesInVch) {
      const item = firstTagAcross(sn, "ItemName", "StockItem", "Name");
      if (!item) continue;
      const qty =
        parseNumber(firstTagAcross(sn, "Qty", "Quantity"), 4) ?? "1.0000";
      const rate =
        parseNumber(firstTagAcross(sn, "Price", "Rate"), 2) ?? "0.00";
      const amount =
        parseNumber(firstTagAcross(sn, "Amt", "Amount"), 2) ?? "0.00";
      const gstRateRaw = firstTagAcross(sn, "TaxRate", "GSTRate", "GSTPercent");
      stockEntries.push({
        item,
        quantity: qty,
        billedQuantity: qty,
        unit: firstTagAcross(sn, "Unit", "UnitName"),
        rate,
        amount,
        hsnSac: firstTagAcross(sn, "HSNCode", "HSN"),
        gstRate: gstRateRaw ?? undefined,
      });
    }

    // Fallback when BUSY XML gives top-level MasterName1/MasterName2/TotalAmt
    if (ledgerEntries.length === 0) {
      const total = parseNumber(
        firstTagAcross(node, "TotalAmt", "NetAmt", "Amount"),
        2,
      );
      const acct1 = firstTagAcross(
        node,
        "MasterName1",
        "PartyName",
        "AccountName",
      );
      const acct2 =
        firstTagAcross(node, "MasterName2", "CounterAccount") ??
        (typeName === "Sales"
          ? "Sales A/c"
          : typeName === "Purchase"
            ? "Purchase A/c"
            : undefined);
      if (total && !D(total).isZero() && acct1 && acct2) {
        const dec = formatMoney(D(total).abs());
        const salesLike = typeName === "Sales" || typeName === "Debit Note";
        ledgerEntries.push({
          ledger: acct1,
          amount: dec,
          isDeemedPositive: salesLike,
          isParty: true,
        });
        ledgerEntries.push({
          ledger: acct2,
          amount: dec,
          isDeemedPositive: !salesLike,
        });
      }
    }

    const displayName = `${typeName} ${number || "unnumbered"} ${date}`.trim();
    const explicitKey = guid
      ? `guid:${guid.toLowerCase()}`
      : `voucher:${typeName.toLowerCase()}|${number.toLowerCase()}|${date}`;
    const vchPayload: VoucherRecord = {
      name: displayName,
      guid,
      typeName,
      number: number || "AUTO",
      date,
      narration,
      partyName,
      partyGstin: firstTagAcross(node, "PartyGSTIN", "GSTNo"),
      placeOfSupply: firstTagAcross(node, "PlaceOfSupply", "StateName"),
      isInvoice: typeName === "Sales" || typeName === "Purchase",
      ledgerEntries,
      stockEntries,
      taxDetails,
      raw: nodeToJson(node),
    };
    pushRecord(
      records,
      "voucher",
      displayName,
      vchPayload as unknown as Record<string, unknown>,
      guid,
      explicitKey,
    );
  }

  return { profile, records };
}

function parseBusyJson(source: string): ParsedBusyBundle {
  const parsed = JSON.parse(source) as Record<string, unknown>;
  const comp = (parsed.company ?? {}) as Record<string, unknown>;
  const gstin =
    typeof comp.gstin === "string"
      ? comp.gstin.toUpperCase()
      : typeof comp.gstNo === "string"
        ? comp.gstNo.toUpperCase()
        : undefined;
  const profile: BusyCompanyProfile = {
    legalName: String(comp.legalName ?? comp.name ?? "Imported BUSY Company"),
    tradeName: typeof comp.tradeName === "string" ? comp.tradeName : undefined,
    gstin,
    pan:
      typeof comp.pan === "string"
        ? comp.pan.toUpperCase()
        : gstin && gstin.length >= 12
          ? gstin.slice(2, 12)
          : undefined,
    stateCode: gstin && /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : undefined,
    address: typeof comp.address === "string" ? comp.address : undefined,
    email: typeof comp.email === "string" ? comp.email : undefined,
    phone: typeof comp.phone === "string" ? comp.phone : undefined,
    fyStart: typeof comp.fyStart === "string" ? comp.fyStart : "2026-04-01",
    booksBeginDate:
      typeof comp.booksBeginDate === "string"
        ? comp.booksBeginDate
        : typeof comp.fyStart === "string"
          ? comp.fyStart
          : "2026-04-01",
    currency: "INR",
    sourceAdapter: "busy_json",
  };

  const records: ParsedBusyBundle["records"] = new Map();
  const rawGroups = Array.isArray(parsed.groups) ? parsed.groups : [];
  for (const g of rawGroups) {
    const valid = busyGroupSchema.safeParse(g);
    if (!valid.success) continue;
    const canonical = mapBusyGroupToStatutory(valid.data.name);
    pushRecord(
      records,
      "account_group",
      canonical,
      {
        name: canonical,
        parent: valid.data.parent
          ? mapBusyGroupToStatutory(valid.data.parent)
          : undefined,
        guid: valid.data.guid,
      },
      valid.data.guid,
    );
  }

  const rawAccounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
  for (const a of rawAccounts) {
    const valid = busyLedgerSchema.safeParse(a);
    if (!valid.success) continue;
    const signedOpening = toSignedTallyBalance(
      valid.data.openingBalance,
      valid.data.openingDrCr,
    );
    const parent = mapBusyGroupToStatutory(valid.data.parent);
    const ledgerPayload: LedgerRecord = {
      name: valid.data.name,
      guid: valid.data.guid,
      parent,
      openingBalance: signedOpening,
      closingBalance: valid.data.closingBalance
        ? toSignedTallyBalance(valid.data.closingBalance)
        : undefined,
      gstin: valid.data.gstin?.toUpperCase(),
      pan: valid.data.pan?.toUpperCase(),
      stateName: valid.data.stateName,
      addresses: valid.data.address ? [valid.data.address] : undefined,
      email: valid.data.email,
      phone: valid.data.phone,
    };
    pushRecord(
      records,
      "account",
      valid.data.name,
      ledgerPayload as unknown as Record<string, unknown>,
      valid.data.guid,
    );
  }

  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const seenUnits = new Set<string>();
  for (const i of rawItems) {
    const valid = busyItemSchema.safeParse(i);
    if (!valid.success) continue;
    const unit = valid.data.unit || "NOS";
    if (!seenUnits.has(unit.toLowerCase())) {
      seenUnits.add(unit.toLowerCase());
      pushRecord(records, "unit", unit, {
        name: unit,
        symbol: unit,
        isSimple: true,
        decimalPlaces: 2,
      });
    }
    const itemPayload: StockItemRecord = {
      name: valid.data.name,
      guid: valid.data.guid,
      parent: valid.data.parent,
      baseUnit: unit,
      hsnSac: valid.data.hsnSac,
      gstRate: valid.data.gstRate,
      openingQuantity: valid.data.openingQuantity,
      openingRate: valid.data.openingRate,
      openingValue: valid.data.openingValue,
      standardSellingPrice: valid.data.standardSellingPrice,
      standardCost: valid.data.standardCost,
      mrp: valid.data.mrp,
    };
    pushRecord(
      records,
      "stock_item",
      valid.data.name,
      itemPayload as unknown as Record<string, unknown>,
      valid.data.guid,
    );
  }

  const rawVouchers = Array.isArray(parsed.vouchers) ? parsed.vouchers : [];
  for (const v of rawVouchers) {
    const valid = busyVoucherSchema.safeParse(v);
    if (!valid.success) continue;
    const date = parseTallyDate(valid.data.date) ?? valid.data.date;
    const typeName = normalizeBusyVoucherType(valid.data.typeName);
    const displayName =
      `${typeName} ${valid.data.number || "unnumbered"} ${date}`.trim();
    const explicitKey = valid.data.guid
      ? `guid:${valid.data.guid.toLowerCase()}`
      : `voucher:${typeName.toLowerCase()}|${valid.data.number.toLowerCase()}|${date}`;
    const vchPayload: VoucherRecord = {
      name: displayName,
      guid: valid.data.guid,
      typeName,
      number: valid.data.number || "AUTO",
      date,
      narration: valid.data.narration,
      partyName: valid.data.partyName,
      partyGstin: valid.data.partyGstin,
      placeOfSupply: valid.data.placeOfSupply,
      ledgerEntries: valid.data.ledgerEntries,
      stockEntries: valid.data.stockEntries,
      taxDetails: valid.data.taxDetails,
    };
    pushRecord(
      records,
      "voucher",
      displayName,
      vchPayload as unknown as Record<string, unknown>,
      valid.data.guid,
      explicitKey,
    );
  }

  return { profile, records };
}

function parseBusyCsv(source: string): ParsedBusyBundle {
  const rows = parseCsvLines(source);
  if (rows.length < 2) {
    throw new Error(
      "BUSY CSV export must include headers and at least one row",
    );
  }
  const headers = rows[0]!.map((h) => h.toLowerCase().trim());
  const idx = (candidates: string[]) =>
    candidates.map((c) => headers.indexOf(c)).find((i) => i >= 0) ?? -1;

  const records: ParsedBusyBundle["records"] = new Map();
  const profile: BusyCompanyProfile = {
    legalName: "Imported BUSY Company",
    fyStart: "2026-04-01",
    booksBeginDate: "2026-04-01",
    currency: "INR",
    sourceAdapter: "busy_csv",
  };

  const accCol = idx([
    "account name",
    "accname",
    "ledger",
    "ledger name",
    "party name",
    "customer name",
    "vendor name",
    "supplier name",
  ]);
  const itemCol = idx(["item name", "product name", "stock item", "item"]);
  const unitCol = idx(["unit", "uom", "base unit"]);
  const hsnCol = idx(["hsn", "hsn/sac", "hsn code", "sac", "hsn/sac code"]);
  const gstRateCol = idx(["gst rate", "gst %", "tax rate", "tax %"]);
  const salePriceCol = idx(["sale price", "selling price", "mrp", "rate"]);
  const grpCol = idx(["parent group", "group", "group name", "category"]);
  const drCol = idx(["opening dr", "op dr", "debit", "dr"]);
  const crCol = idx(["opening cr", "op cr", "credit", "cr"]);
  const balCol = idx(["opening balance", "balance", "op bal"]);
  const drcrCol = idx(["dr/cr", "balance type", "side"]);
  const gstinCol = idx(["gstin", "gst no", "gstno", "gstin/uin"]);

  const vchNoCol = idx(["vch no", "voucher no", "invoice no"]);
  const vchTypeCol = idx(["vch type", "voucher type"]);
  const vchDateCol = idx(["vch date", "date", "voucher date"]);
  const vchDrAccCol = idx(["dr account", "debit account", "party"]);
  const vchCrAccCol = idx(["cr account", "credit account", "sales/purchase"]);
  const vchAmtCol = idx(["amount", "net amount", "total"]);
  const seenUnits = new Set<string>();

  for (const row of rows.slice(1)) {
    if (vchNoCol >= 0 && vchDateCol >= 0 && vchAmtCol >= 0) {
      const date = parseTallyDate(row[vchDateCol]) ?? row[vchDateCol] ?? "";
      const typeName = normalizeBusyVoucherType(
        vchTypeCol >= 0 ? (row[vchTypeCol] ?? "Journal") : "Journal",
      );
      const number = row[vchNoCol] ?? "AUTO";
      const amt = parseNumber(row[vchAmtCol], 2) ?? "0.00";
      const drAcc = vchDrAccCol >= 0 ? (row[vchDrAccCol] ?? "") : "";
      const crAcc = vchCrAccCol >= 0 ? (row[vchCrAccCol] ?? "") : "";
      if (drAcc && crAcc && !new Decimal(amt).isZero()) {
        const displayName = `${typeName} ${number} ${date}`.trim();
        pushRecord(
          records,
          "voucher",
          displayName,
          {
            name: displayName,
            typeName,
            number,
            date,
            ledgerEntries: [
              { ledger: drAcc, amount: amt, isDeemedPositive: true },
              { ledger: crAcc, amount: amt, isDeemedPositive: false },
            ],
            stockEntries: [],
            taxDetails: [],
          },
          undefined,
          `voucher:${typeName.toLowerCase()}|${number.toLowerCase()}|${date}`,
        );
      }
      continue;
    }

    if (itemCol >= 0 && accCol < 0) {
      const name = (row[itemCol] ?? "").trim();
      if (!name) continue;
      const unit = (unitCol >= 0 ? row[unitCol] : "NOS")?.trim() || "NOS";
      if (!seenUnits.has(unit.toLowerCase())) {
        seenUnits.add(unit.toLowerCase());
        pushRecord(records, "unit", unit, {
          name: unit,
          symbol: unit,
          isSimple: true,
          decimalPlaces: 2,
        });
      }
      const gstRaw = gstRateCol >= 0 ? row[gstRateCol] : undefined;
      const gstMatch = gstRaw?.match(/(\d+(?:\.\d+)?)/);
      pushRecord(records, "stock_item", name, {
        name,
        parent: grpCol >= 0 ? row[grpCol]?.trim() || undefined : undefined,
        baseUnit: unit,
        hsnSac: hsnCol >= 0 ? row[hsnCol]?.trim() || undefined : undefined,
        gstRate: gstMatch?.[1],
        standardSellingPrice:
          salePriceCol >= 0
            ? (parseNumber(row[salePriceCol], 2) ?? undefined)
            : undefined,
        openingQuantity: "0.0000",
        openingRate: "0.00",
        openingValue: "0.00",
      });
      continue;
    }

    if (accCol >= 0) {
      const name = (row[accCol] ?? "").trim();
      if (!name) continue;
      const parent = mapBusyGroupToStatutory(
        grpCol >= 0 ? row[grpCol] : "Current Liabilities",
      );
      const dr = drCol >= 0 ? parseNumber(row[drCol], 2) : null;
      const cr = crCol >= 0 ? parseNumber(row[crCol], 2) : null;
      let opening =
        dr && !D(dr).isZero()
          ? formatMoney(D(dr).abs().negated())
          : cr && !D(cr).isZero()
            ? formatMoney(D(cr).abs())
            : "0.00";
      if (opening === "0.00" && balCol >= 0 && row[balCol]) {
        opening = toSignedTallyBalance(
          row[balCol],
          drcrCol >= 0 ? row[drcrCol] : undefined,
        );
      }
      pushRecord(records, "account", name, {
        name,
        parent,
        openingBalance: opening,
        gstin:
          gstinCol >= 0 ? row[gstinCol]?.toUpperCase() || undefined : undefined,
      });
    }
  }

  return { profile, records };
}

export function parseBusyPayload(
  source: string,
  filename?: string,
): ParsedBusyBundle {
  const trimmed = source.trim();
  if (trimmed.startsWith("<")) return parseBusyXml(source);
  if (trimmed.startsWith("{") || trimmed.startsWith("["))
    return parseBusyJson(source);
  if (
    (filename ?? "").toLowerCase().endsWith(".csv") ||
    trimmed.includes(",")
  ) {
    return parseBusyCsv(source);
  }
  throw new Error("Unsupported BUSY export payload. Upload XML, JSON, or CSV.");
}

export async function parseBusyCompanyProfile(
  content: Buffer | string,
  filename?: string,
): Promise<BusyCompanyProfile> {
  const source =
    typeof content === "string" ? content : content.toString("utf-8");
  return parseBusyPayload(source, filename).profile;
}

export async function stageBusyPayload(
  tx: Tx,
  input: {
    jobId: string;
    userId: string;
    companyId: string | null;
    content: string;
    filename?: string;
    sequence?: number;
  },
): Promise<{
  profile: BusyCompanyProfile;
  stagedByEntity: Record<string, number>;
  totalStaged: number;
}> {
  const bundle = parseBusyPayload(input.content, input.filename);
  const contentHash = createHash("sha256").update(input.content).digest("hex");

  await tx.execute(sql`
    INSERT INTO import_artifact (job_id, user_id, entity, sequence, content, byte_length, content_hash)
    VALUES (${input.jobId}, ${input.userId}, 'busy_bundle', ${input.sequence ?? 0},
            ${input.content}, ${input.content.length}, ${contentHash})
    ON CONFLICT (job_id, entity, sequence, content_hash) DO NOTHING
  `);

  const stagedByEntity: Record<string, number> = {};
  let totalStaged = 0;

  for (const entity of ENTITY_ORDER) {
    const items = bundle.records.get(entity);
    if (!items || items.length === 0) continue;

    let stagedCount = 0;
    const seen = new Set<string>();

    for (const item of items) {
      if (seen.has(item.sourceKey)) continue;
      seen.add(item.sourceKey);

      const res = await tx.execute(sql`
        INSERT INTO import_staging
          (job_id, user_id, company_id, entity, source_key, source_guid, source_name, payload, payload_hash)
        VALUES
          (${input.jobId}, ${input.userId}, ${input.companyId}, ${entity}, ${item.sourceKey},
           ${item.sourceGuid ?? null}, ${item.sourceName}, ${JSON.stringify(item.payload)}::jsonb,
           ${hashPayload(item.payload)})
        ON CONFLICT (job_id, entity, source_key) DO NOTHING
        RETURNING id
      `);
      if ((res as unknown[]).length > 0) {
        stagedCount += 1;
        totalStaged += 1;
      }
    }

    stagedByEntity[entity] = stagedCount;
    await tx.execute(sql`
      INSERT INTO import_stage_progress (job_id, entity, source_total, staged, status, updated_at)
      VALUES (${input.jobId}, ${entity}, ${items.length}, ${stagedCount}, 'staged', NOW())
      ON CONFLICT (job_id, entity) DO UPDATE
        SET source_total = import_stage_progress.source_total + EXCLUDED.source_total,
            staged = import_stage_progress.staged + EXCLUDED.staged,
            status = 'staged',
            updated_at = NOW()
    `);
  }

  await tx.execute(sql`
    UPDATE import_job
    SET stage = 'data_received',
        source_company = COALESCE(source_company, ${bundle.profile.legalName}),
        updated_at = NOW()
    WHERE id = ${input.jobId}
  `);

  return { profile: bundle.profile, stagedByEntity, totalStaged };
}
