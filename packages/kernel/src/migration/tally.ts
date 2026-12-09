import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  formatRate6,
  reduceUnitRatio,
} from "@coridawn/contracts/money";
import { findNodes, nodeToJson, type XmlNode } from "./xml";

ensureMoneyDecimalConfig();
import {
  ENTITY_ALIASES,
  allText,
  firstText,
  formatCompactRate,
  isTruthyTally,
  listNodes,
  parseNumber,
  parseTallyDate,
  parseTallyQuantity,
  parseTallyRate,
  type CostCentreAllocationRecord,
  type CostCentreRecord,
  type CurrencyRecord,
  type EntityKind,
  type EntityRecord,
  type GodownRecord,
  type GroupRecord,
  type InventoryAllocationRecord,
  type LedgerEntryRecord,
  type LedgerRecord,
  type PriceListRecord,
  type StagedRecord,
  type StockCategoryRecord,
  type StockEntryRecord,
  type StockGroupRecord,
  type StockItemRecord,
  type TaxDetailRecord,
  type UnitRecord,
  type VoucherRecord,
  type VoucherTypeRecord,
  type BillAllocationRecord,
} from "./types";

/** Source-side control totals used for reconciliation after commit. */
export interface SourceTotals {
  records: number;
  debit: string;
  credit: string;
  stockLines: number;
  stockValue: string;
}

export interface ExtractedEntity {
  entity: EntityKind;
  records: StagedRecord[];
  totals: SourceTotals;
}

const ROOT_TAGS: Record<EntityKind, string[]> = {
  account_group: ["GROUP"],
  account: ["LEDGER"],
  unit: ["UNIT"],
  stock_group: ["STOCKGROUP", "STOCK GROUP"],
  stock_category: ["STOCKCATEGORY", "STOCK CATEGORY"],
  godown: ["GODOWN"],
  cost_centre: ["COSTCENTRE", "COST CENTRE"],
  currency: ["CURRENCY"],
  voucher_type: ["VOUCHERTYPE", "VOUCHER TYPE"],
  stock_item: ["STOCKITEM", "STOCK ITEM"],
  price_list: ["PRICELIST", "PRICELEVEL", "PRICE LEVEL"],
  voucher: ["VOUCHER"],
};

/** Collection/object node names for a hint string, e.g. "ledgers" → ["LEDGER"]. */
export function tagsForEntity(entity: EntityKind): string[] {
  return ROOT_TAGS[entity];
}

export function resolveEntity(hint: string): EntityKind | null {
  const normalised = hint.trim().toLowerCase();
  if (normalised in ENTITY_ALIASES) return ENTITY_ALIASES[normalised]!;
  // "List of Ledgers" → "list of ledgers"; strip a trailing qualifier such as "(from 1-Apr)".
  const stripped = normalised.replace(/\s*\(.*\)\s*$/, "").trim();
  if (stripped in ENTITY_ALIASES) return ENTITY_ALIASES[stripped]!;
  if (stripped.endsWith("s") && stripped.slice(0, -1) in ENTITY_ALIASES) {
    return ENTITY_ALIASES[stripped.slice(0, -1)]!;
  }
  return null;
}

/** Detects the entity from the root tag / TALLYMESSAGE contents when no hint is supplied. */
export function detectEntity(root: XmlNode): EntityKind | null {
  const scope = dataScope(root);
  for (const entity of Object.keys(ROOT_TAGS) as EntityKind[]) {
    if (findNodes(scope, ...ROOT_TAGS[entity]).length > 0) return entity;
  }
  return null;
}

/**
 * Returns the `<DATA>` element of a Tally export, which is where objects live.
 *
 * Tally puts a `<CMPINFO>` block of counters in `<DESC>`, and those counters use
 * the same element names as real objects: a voucher export for a company with no
 * vouchers still contains `<VOUCHER>0</VOUCHER>`. Searching the whole envelope
 * turned that counter into a phantom voucher with no date (verified live,
 * 2026-10-29), so every search starts at `<DATA>`.
 */
function dataScope(root: XmlNode): XmlNode {
  return findNodes(root, "DATA")[0] ?? root;
}

/**
 * Extracts every record of one entity from a Tally export document.
 * Unrecognised fields are preserved verbatim in each record's `raw` payload.
 */
export function extractEntity(
  root: XmlNode,
  entity: EntityKind,
): ExtractedEntity {
  const nodes = findNodes(dataScope(root), ...ROOT_TAGS[entity]);
  const records: StagedRecord[] = [];
  let debit = new Decimal(0);
  let credit = new Decimal(0);
  let stockLines = 0;
  let stockValue = new Decimal(0);

  for (const node of nodes) {
    const record = mapNode(entity, node);
    if (!record) continue;
    records.push(record);
    if (entity === "voucher") {
      const voucher = record.payload as VoucherRecord;
      for (const entry of voucher.ledgerEntries) {
        if (entry.isDeemedPositive) debit = debit.plus(entry.amount);
        else credit = credit.plus(entry.amount);
      }
      stockLines += voucher.stockEntries.length;
      for (const stock of voucher.stockEntries)
        stockValue = stockValue.plus(stock.amount);
    }
  }

  return {
    entity,
    records,
    totals: {
      records: records.length,
      debit: formatMoney(debit),
      credit: formatMoney(credit),
      stockLines,
      stockValue: formatMoney(stockValue),
    },
  };
}

function attrs(node: XmlNode): Record<string, string> {
  return node.attrs;
}

/**
 * Tally expresses the root of the chart of accounts as a parent, not as an
 * absence: primary groups carry `<PARENT>&#4; Primary</PARENT>` (a literal EOT
 * before the word "Primary"). Treat that sentinel as "no parent" so primary
 * groups commit at the root instead of being quarantined for an unknown parent
 * (verified live on TallyPrime, 2026-10-29).
 */
function parentNameOf(node: XmlNode): string | undefined {
  let value = (firstText(node, "PARENT") ?? "").trim();
  if (!value) return undefined;

  // Strip leading control characters (the EOT sentinel) without a control-char
  // regex, which the lint rules forbid.
  let start = 0;
  while (start < value.length && value.charCodeAt(start) < 32) start += 1;
  value = value.slice(start).trim();
  if (value.startsWith("&#4;")) value = value.slice(4).trim();

  return value.toLowerCase() === "primary" ? undefined : value;
}

function nameOf(node: XmlNode): string | undefined {
  const fromAttr = attrs(node)["name"];
  const value = firstText(node, "NAME") ?? fromAttr;
  return value?.trim() || undefined;
}

function guidOf(node: XmlNode): string | undefined {
  return (firstText(node, "GUID") ?? attrs(node)["guid"])?.trim() || undefined;
}

function sourceKey(entity: EntityKind, name: string, guid?: string): string {
  return guid
    ? `guid:${guid.toLowerCase()}`
    : `${entity}:${name.trim().toLowerCase()}`;
}

function withRaw<T extends { guid?: string }>(payload: T, node: XmlNode): T {
  // Retain the complete Tally record so an unmapped field is never lost.
  (payload as T & { raw?: unknown }).raw = nodeToJson(node);
  return payload;
}

function mapNode(entity: EntityKind, node: XmlNode): StagedRecord | null {
  let name = nameOf(node);
  if (!name && entity === "voucher") {
    // Tally vouchers usually carry no NAME element or attribute; derive a stable
    // display name so the record is never dropped for want of a label.
    const typeName =
      firstText(node, "VOUCHERTYPENAME") ?? attrs(node)["vchtype"] ?? "Journal";
    const number = firstText(node, "VOUCHERNUMBER") ?? "";
    const date = firstText(node, "DATE") ?? "";
    name = `${typeName} ${number || "unnumbered"} ${date}`.trim();
  }
  if (!name) return null;
  const guid = guidOf(node);
  let payload: EntityRecord;
  switch (entity) {
    case "account_group":
      payload = mapGroup(node, name);
      break;
    case "account":
      payload = mapLedger(node, name);
      break;
    case "unit":
      payload = mapUnit(node, name);
      break;
    case "stock_group":
      payload = mapStockGroup(node, name);
      break;
    case "stock_category":
      payload = mapStockCategory(node, name);
      break;
    case "godown":
      payload = mapGodown(node, name);
      break;
    case "cost_centre":
      payload = mapCostCentre(node, name);
      break;
    case "currency":
      payload = mapCurrency(node, name);
      break;
    case "voucher_type":
      payload = mapVoucherType(node, name);
      break;
    case "stock_item":
      payload = mapStockItem(node, name);
      break;
    case "price_list":
      payload = mapPriceList(node, name);
      break;
    case "voucher":
      payload = mapVoucher(node, name);
      break;
    default:
      return null;
  }
  return {
    entity,
    sourceKey:
      entity === "voucher"
        ? voucherKey(payload as VoucherRecord)
        : sourceKey(entity, name, guid),
    sourceGuid: guid,
    sourceName: name,
    payload,
  };
}

function voucherKey(voucher: VoucherRecord): string {
  if (voucher.guid) return `guid:${voucher.guid.toLowerCase()}`;
  return `voucher:${voucher.typeName.toLowerCase()}|${voucher.number.toLowerCase()}|${voucher.date}`;
}

function mapGroup(node: XmlNode, name: string): GroupRecord {
  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      alias: firstText(node, "ALIAS"),
      description: firstText(node, "DESCRIPTION", "NARRATION"),
      isPrimary: isTruthyTally(firstText(node, "ISPRIMARY")),
      isRevenue: isTruthyTally(firstText(node, "ISREVENUE")),
      isDeemedPositive: isTruthyTally(firstText(node, "ISDEEMEDPOSITIVE")),
    },
    node,
  );
}

function normalizeTallyTaxability(
  raw: string | undefined,
): "taxable" | "exempt" | "nil_rated" | "non_gst" | undefined {
  if (!raw) return undefined;
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (s === "taxable") return "taxable";
  if (s === "exempt" || s === "exempted") return "exempt";
  if (s === "nilrated" || s === "nil") return "nil_rated";
  if (s === "nongst") return "non_gst";
  return undefined;
}

function normalizeTallyValuationMethod(
  raw: string | undefined,
): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (s.includes("fifo")) return "fifo";
  if (s.includes("lifo")) return "lifo";
  if (s.includes("std") || s.includes("standard")) return "std_cost";
  if (s.includes("avg") || s.includes("average")) return "weighted_average";
  return undefined;
}

function sortBlocksByApplicableFrom(blocks: XmlNode[]): XmlNode[] {
  return [...blocks].sort((a, b) => {
    const da = parseTallyDate(firstText(a, "APPLICABLEFROM")) ?? "";
    const db = parseTallyDate(firstText(b, "APPLICABLEFROM")) ?? "";
    return db.localeCompare(da);
  });
}

function resolveTallyHsnDetails(node: XmlNode): {
  hsnSac?: string;
  hsnDescription?: string;
  hsnSource?: string;
} {
  const hsnBlocks = sortBlocksByApplicableFrom(
    findNodes(node, "HSNDETAILS.LIST"),
  );
  for (const block of hsnBlocks) {
    const src = firstText(block, "SRCOFHSNDETAILS", "SRC");
    const code = firstText(
      block,
      "HSNCODE",
      "HSN",
      "SAC",
      "GSTHSNCODE",
    )?.trim();
    const desc = firstText(block, "HSNDESCRIPTION", "DESCRIPTION")?.trim();
    if (code) {
      return {
        hsnSac: code,
        hsnDescription: desc || undefined,
        hsnSource:
          src && /company|group/i.test(src) ? "group_or_company" : "item",
      };
    }
    if (src && /company|group/i.test(src)) {
      return {
        hsnDescription: desc || undefined,
        hsnSource: "group_or_company",
      };
    }
  }
  const directCode =
    firstText(node, "HSNCODE", "HSN", "SAC", "GSTHSNCODE")?.trim() ??
    findNodes(node, "HSNCODE", "HSN", "SAC")
      .map((n) => n.text.trim())
      .find(Boolean);
  const directDesc = firstText(node, "HSNDESCRIPTION")?.trim();
  return {
    hsnSac: directCode || undefined,
    hsnDescription: directDesc || undefined,
    hsnSource: directCode ? "item" : undefined,
  };
}

function extractRatesFromRateDetails(rateNodes: XmlNode[]): {
  gstRate?: string;
  cgstRate?: string;
  sgstRate?: string;
  igstRate?: string;
  cessRate?: string;
} {
  let igst: Decimal | null = null;
  let cgst: Decimal | null = null;
  let sgst: Decimal | null = null;
  let cess: Decimal | null = null;
  let fallbackNonCess: Decimal | null = null;

  for (const rd of rateNodes) {
    const head = (firstText(rd, "GSTRATEDUTYHEAD", "DUTYHEAD") ?? "")
      .trim()
      .toLowerCase();
    const rawRate = firstText(rd, "GSTRATE", "RATE");
    const parsedStr = rawRate ? parseNumber(rawRate, 2) : null;
    if (parsedStr === null) continue;
    const val = new Decimal(parsedStr);

    if (head.includes("cess")) {
      cess = val;
    } else if (head.includes("integrated") || head.includes("igst")) {
      igst = val;
    } else if (head.includes("central") || head.includes("cgst")) {
      cgst = val;
    } else if (
      head.includes("state") ||
      head.includes("ut") ||
      head.includes("sgst")
    ) {
      sgst = val;
    } else if (
      fallbackNonCess === null ||
      (fallbackNonCess.isZero() && val.gt(0))
    ) {
      fallbackNonCess = val;
    }
  }

  let total: Decimal | null = null;
  if (igst !== null && (igst.gt(0) || (cgst === null && sgst === null))) {
    total = igst;
  } else if (cgst !== null || sgst !== null) {
    total = (cgst ?? new Decimal(0)).plus(sgst ?? new Decimal(0));
  } else if (fallbackNonCess !== null) {
    total = fallbackNonCess;
  }

  return {
    gstRate: total !== null ? formatMoney(total) : undefined,
    cgstRate: cgst !== null ? formatMoney(cgst) : undefined,
    sgstRate: sgst !== null ? formatMoney(sgst) : undefined,
    igstRate: igst !== null ? formatMoney(igst) : undefined,
    cessRate: cess !== null ? formatMoney(cess) : undefined,
  };
}

function resolveTallyGstDetails(node: XmlNode): {
  gstRate?: string;
  cgstRate?: string;
  sgstRate?: string;
  igstRate?: string;
  cessRate?: string;
  taxability?: "taxable" | "exempt" | "nil_rated" | "non_gst";
  reverseCharge?: boolean;
  taxEffectiveFrom?: string;
} {
  const gstBlocks = sortBlocksByApplicableFrom(
    findNodes(node, "GSTDETAILS.LIST"),
  );
  for (const block of gstBlocks) {
    const taxability = normalizeTallyTaxability(firstText(block, "TAXABILITY"));
    const reverseCharge = isTruthyTally(
      firstText(block, "ISREVERSECHARGEAPPLICABLE", "REVERSECHARGE"),
    );
    const effectiveFrom =
      parseTallyDate(firstText(block, "APPLICABLEFROM")) ?? undefined;

    const stateBlocks = findNodes(block, "STATEWISEDETAILS.LIST");
    const preferredState =
      stateBlocks.find((sb) => {
        const st = (firstText(sb, "STATENAME") ?? "").toLowerCase();
        return st === "any" || st === "all" || st === "\u0004 any";
      }) ?? stateBlocks[0];

    const rateNodes = preferredState
      ? findNodes(preferredState, "RATEDETAILS.LIST")
      : findNodes(block, "RATEDETAILS.LIST");
    const extracted = extractRatesFromRateDetails(rateNodes);

    if (!extracted.gstRate) {
      const directBlockRate = parseNumber(
        firstText(block, "GSTRATE", "RATE"),
        2,
      );
      if (directBlockRate !== null) {
        extracted.gstRate = directBlockRate;
      }
    }

    if (extracted.gstRate || taxability || reverseCharge) {
      return {
        ...extracted,
        taxability,
        reverseCharge: reverseCharge || undefined,
        taxEffectiveFrom: effectiveFrom,
      };
    }
  }

  const standaloneRates = findNodes(node, "RATEDETAILS.LIST");
  if (standaloneRates.length > 0) {
    const extracted = extractRatesFromRateDetails(standaloneRates);
    if (extracted.gstRate) {
      return extracted;
    }
  }

  return {};
}

function parseLedgerBalanceWithDrCr(raw: string | undefined): string | null {
  if (!raw) return null;
  const parsed = parseNumber(raw, 2);
  if (parsed === null) return null;
  const dec = new Decimal(parsed);
  if (/\bdr\.?$/i.test(raw.trim()) && dec.gt(0)) {
    return formatMoney(dec.negated());
  }
  return parsed;
}

function mapLedger(node: XmlNode, name: string): LedgerRecord {
  const opening =
    parseLedgerBalanceWithDrCr(firstText(node, "OPENINGBALANCE")) ?? "0.00";
  const closing =
    parseLedgerBalanceWithDrCr(firstText(node, "CLOSINGBALANCE")) ?? undefined;
  const parent = parentNameOf(node) ?? "";
  const partyTypeRaw = firstText(node, "PARTYTYPE")?.toLowerCase();
  const partyType =
    partyTypeRaw === "debtor" || partyTypeRaw === "creditor"
      ? (partyTypeRaw as "debtor" | "creditor")
      : undefined;

  const bankNode =
    listNodes(node, "BANKDETAILS.LIST")[0] ??
    listNodes(node, "BANKALLOCATIONS.LIST")[0];
  const latestGstReg = sortBlocksByApplicableFrom(
    findNodes(node, "LEDGERGSTREGDETAILS.LIST"),
  )[0];

  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent,
      alias: firstText(node, "ALIAS"),
      description: firstText(node, "DESCRIPTION", "NARRATION"),
      openingBalance: opening,
      closingBalance: closing,
      gstin:
        (latestGstReg
          ? firstText(
              latestGstReg,
              "GSTIN",
              "PARTYGSTIN",
              "GSTREGISTRATIONNUMBER",
            )
          : undefined) ??
        firstText(
          node,
          "PARTYGSTIN",
          "GSTIN",
          "GSTREGISTRATIONNUMBER",
          "GSTREGNUMBER",
        ),
      pan: firstText(node, "INCOMETAXNUMBER", "PAN"),
      gstRegistrationType:
        (latestGstReg
          ? firstText(latestGstReg, "GSTREGISTRATIONTYPE", "REGISTRATIONTYPE")
          : undefined) ??
        firstText(node, "GSTREGISTRATIONTYPE", "GSTREGISTRATIONSTATUS"),
      stateName:
        (latestGstReg
          ? firstText(latestGstReg, "STATE", "STATENAME", "PLACEOFSUPPLY")
          : undefined) ?? firstText(node, "LEDSTATENAME", "STATENAME"),
      partyType,
      billWiseEnabled: isTruthyTally(
        firstText(node, "ISBILLWISEON", "ISBILLWISEENABLED"),
      ),
      creditPeriodDays: toInt(firstText(node, "CREDITPERIOD", "CREDITDAYS")),
      creditLimit: parseNumber(firstText(node, "CREDITLIMIT"), 2) ?? undefined,
      addresses: allText(node, "ADDRESS"),
      email: firstText(node, "EMAIL", "EMAILID"),
      phone: firstText(node, "LEDGERPHONE", "LEDGERMOBILE", "PHONE", "MOBILE"),
      contactPerson: firstText(
        node,
        "CONTACTNAME",
        "CONTACTPERSON",
        "LEDGERCONTACT",
      ),
      bankName: bankNode
        ? firstText(bankNode, "BANKNAME")
        : firstText(node, "BANKNAME"),
      bankAccountNumber: bankNode
        ? firstText(bankNode, "ACCOUNTNUMBER", "BANKACCOUNTNUMBER")
        : firstText(node, "ACCOUNTNUMBER", "BANKACCOUNTNUMBER"),
      bankIfsc: bankNode
        ? firstText(bankNode, "IFSCCODE", "IFSC")
        : firstText(node, "IFSCCODE", "IFSC"),
      bankBranch: bankNode
        ? firstText(bankNode, "BRANCHNAME", "BRANCH")
        : firstText(node, "BRANCHNAME"),
      currencyName: firstText(node, "CURRENCYNAME", "LEDGERCURRENCY"),
      isPredefined:
        isTruthyTally(firstText(node, "ISPREDEFINED")) ||
        name.trim().toLowerCase() === "cash" ||
        name.trim().toLowerCase() === "profit & loss a/c",
      openingBills: mapLedgerOpeningBills(node),
    },
    node,
  );
}

function mapLedgerOpeningBills(
  node: XmlNode,
): BillAllocationRecord[] | undefined {
  const entries = listNodes(node, "BILLALLOCATIONS.LIST");
  if (entries.length === 0) return undefined;
  const bills: BillAllocationRecord[] = [];
  for (const entry of entries) {
    const billName = firstText(entry, "NAME", "BILLNAME");
    const amount = parseNumber(firstText(entry, "AMOUNT"), 2);
    if (!billName || amount === null) continue;
    bills.push({
      name: billName,
      type: firstText(entry, "BILLTYPE"),
      amount,
      dueDate:
        parseTallyDate(firstText(entry, "DUEONDATE", "DUEDATE")) ?? undefined,
      creditPeriodDays: toInt(firstText(entry, "CREDITPERIOD", "CREDITDAYS")),
    });
  }
  return bills.length > 0 ? bills : undefined;
}

function mapUnit(node: XmlNode, name: string): UnitRecord {
  const baseUnit = firstText(node, "BASEUNITS");
  const additionalUnit = firstText(node, "ADDITIONALUNITS");
  const isSimpleRaw = firstText(node, "ISSIMPLEUNIT");
  return withRaw(
    {
      name,
      guid: guidOf(node),
      symbol: firstText(node, "SYMBOL") ?? name,
      originalName: firstText(node, "ORIGINALNAME", "FORMALNAME"),
      isSimple:
        isSimpleRaw === undefined ? !baseUnit : isTruthyTally(isSimpleRaw),
      decimalPlaces: toInt(firstText(node, "DECIMALPLACES")) ?? 0,
      baseUnit,
      additionalUnit,
      conversion: parseNumber(firstText(node, "CONVERSION"), 6) ?? undefined,
    },
    node,
  );
}

function mapStockGroup(node: XmlNode, name: string): StockGroupRecord {
  const hsn = resolveTallyHsnDetails(node);
  const gst = resolveTallyGstDetails(node);
  const addQtyRaw = firstText(node, "SHOULDQUANTITIESBEADDED");
  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      alias: firstText(node, "ALIAS"),
      shouldQuantitiesBeAdded:
        addQtyRaw !== undefined ? isTruthyTally(addQtyRaw) : undefined,
      defaultHsnSac: hsn.hsnSac,
      defaultHsnDescription: hsn.hsnDescription,
      defaultGstTaxability: gst.taxability,
      defaultGstRate: gst.gstRate,
      defaultValuationMethod: normalizeTallyValuationMethod(
        firstText(node, "COSTINGMETHOD", "VALUATIONMETHOD"),
      ),
    },
    node,
  );
}

function mapStockCategory(node: XmlNode, name: string): StockCategoryRecord {
  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      alias: firstText(node, "ALIAS"),
    },
    node,
  );
}

function mapGodown(node: XmlNode, name: string): GodownRecord {
  const addresses = allText(node, "ADDRESS");
  const rawGstin = firstText(node, "PARTYGSTIN") ?? firstText(node, "GSTIN");
  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      alias: firstText(node, "ALIAS"),
      address: addresses.length > 0 ? addresses.join(", ") : undefined,
      city: firstText(node, "CITY"),
      stateName: firstText(node, "STATENAME") ?? firstText(node, "STATE"),
      pincode: firstText(node, "PINCODE"),
      gstin: rawGstin ? rawGstin.trim().toUpperCase() : undefined,
    },
    node,
  );
}

function mapCostCentre(node: XmlNode, name: string): CostCentreRecord {
  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      alias: firstText(node, "ALIAS"),
    },
    node,
  );
}

function mapCurrency(node: XmlNode, name: string): CurrencyRecord {
  return withRaw(
    {
      name,
      guid: guidOf(node),
      symbol: firstText(node, "SYMBOL", "CURRENCYSYMBOL"),
      formalName: firstText(node, "FORMALNAME", "ORIGINALNAME"),
      decimalPlaces: toInt(firstText(node, "DECIMALPLACES")) ?? 2,
      isBase: isTruthyTally(firstText(node, "ISBASE", "ISBASECURRENCY")),
    },
    node,
  );
}

function mapVoucherType(node: XmlNode, name: string): VoucherTypeRecord {
  const prefix = firstText(node, "VCHPREFIX", "PREFIX", "NUMBERINGPREFIX");
  const suffix = firstText(node, "VCHSUFFIX", "SUFFIX", "NUMBERINGSUFFIX");
  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      baseType: firstText(node, "BASETYPE", "VOUCHERBASETYPE", "PARENT"),
      isActive: !isTruthyTally(firstText(node, "ISINACTIVE", "ISDELETED")),
      numberingPrefix: prefix,
      numberingSuffix: suffix,
      numberingStart: toInt(
        firstText(
          node,
          "VCHSTARTINGNUMBER",
          "STARTINGNUMBER",
          "NUMBERINGSTART",
        ),
      ),
      numberingPadding: toInt(
        firstText(node, "VCHNUMBERINGPADDING", "NUMBERINGPADDING"),
      ),
    },
    node,
  );
}

function cleanTallyUnitName(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw
    .replace(/^&#4;\s*/i, "")
    .replace(String.fromCharCode(4), "")
    .trim();
  if (!trimmed || trimmed.toLowerCase() === "not applicable") return undefined;
  return trimmed;
}

function checkAltUnitRatioMath(params: {
  primaryQty: string;
  altQty?: string;
  numerator?: string;
  denominator?: string;
}): boolean | undefined {
  const { primaryQty, altQty, numerator, denominator } = params;
  if (!altQty || !numerator) return undefined;
  try {
    const p = new Decimal(primaryQty);
    const a = new Decimal(altQty);
    const num = new Decimal(numerator);
    const den = new Decimal(denominator ?? "1");
    if (p.isZero() && a.isZero()) return true;
    if (den.lte(0) || num.lte(0)) return false;
    const ratio = num.div(den);
    const altTimesRatioDiff = a.times(ratio).minus(p).abs();
    const primTimesRatioDiff = p.times(ratio).minus(a).abs();
    const tol = Decimal.max(new Decimal("0.05"), p.abs().times("0.02"));
    return altTimesRatioDiff.lte(tol) || primTimesRatioDiff.lte(tol);
  } catch {
    return false;
  }
}

function mapStockItem(node: XmlNode, name: string): StockItemRecord {
  const names = allText(node, "NAME");
  const alias = names.length > 1 ? names[1] : firstText(node, "ALIAS");

  const openingParsed = parseTallyQuantity(firstText(node, "OPENINGBALANCE"));
  const openingQuantity = openingParsed?.quantity ?? "0.0000";
  const closingParsed = parseTallyQuantity(firstText(node, "CLOSINGBALANCE"));
  const closingValue =
    parseNumber(firstText(node, "CLOSINGVALUE"), 2) ?? undefined;

  const baseUnit =
    cleanTallyUnitName(firstText(node, "BASEUNITS")) ??
    cleanTallyUnitName(openingParsed?.unit);
  const altUnit =
    cleanTallyUnitName(firstText(node, "ADDITIONALUNITS")) ??
    cleanTallyUnitName(openingParsed?.alternateUnit);

  const rawConv = parseNumber(
    firstText(node, "CONVERSION", "ALTCONVERSION"),
    6,
  );
  const rawDenom = parseNumber(firstText(node, "DENOMINATOR"), 6);

  let altUnitNumerator = rawConv ?? undefined;
  let altUnitDenominator = rawDenom ?? (rawConv ? "1.000000" : undefined);
  let altRatioNumerator: string | undefined;
  let altRatioDenominator: string | undefined;
  let altConversion: string | undefined;

  if (rawConv) {
    const convDec = D(rawConv);
    const denDec = rawDenom ? D(rawDenom) : D(1);
    altConversion = denDec.gt(0)
      ? formatFixed(convDec.div(denDec), 6)
      : formatFixed(convDec, 6);
    if (convDec.gt(0) && denDec.gt(0)) {
      const reduced = reduceUnitRatio(convDec, denDec);
      altRatioNumerator = reduced.numerator.toString();
      altRatioDenominator = reduced.denominator.toString();
    }
  } else if (
    altUnit &&
    openingParsed?.alternateQty &&
    D(openingQuantity).gt(0) &&
    D(openingParsed.alternateQty).gt(0)
  ) {
    const pDec = D(openingQuantity);
    const aDec = D(openingParsed.alternateQty);
    altUnitNumerator = formatFixed(pDec, 6);
    altUnitDenominator = formatFixed(aDec, 6);
    altConversion = formatFixed(pDec.div(aDec), 6);
    const reduced = reduceUnitRatio(pDec, aDec);
    altRatioNumerator = reduced.numerator.toString();
    altRatioDenominator = reduced.denominator.toString();
  }

  const altUnitMathValid = checkAltUnitRatioMath({
    primaryQty: openingQuantity,
    altQty: openingParsed?.alternateQty,
    numerator: altRatioNumerator ?? altUnitNumerator,
    denominator: altRatioDenominator ?? altUnitDenominator,
  });

  const openings = mapStockOpenings(node);
  const rawOpenRate = parseTallyRate(firstText(node, "OPENINGRATE"));
  const openingRateUnit = rawOpenRate?.unit;
  const openingValNum = parseNumber(firstText(node, "OPENINGVALUE"), 2);

  let openingValue = openingValNum ?? "0.00";
  let openingRate = rawOpenRate?.perBaseRate
    ? formatRate6(rawOpenRate.perBaseRate)
    : "0.000000";

  // Align rate when Tally quoted OPENINGRATE in alternate units ("₹X/pcs" vs base "kg")
  const qtyDec = D(openingQuantity);
  const rateInAltUnit = Boolean(
    rawOpenRate?.unit &&
    altUnit &&
    rawOpenRate.unit.trim().toLowerCase() === altUnit.trim().toLowerCase() &&
    (!baseUnit ||
      rawOpenRate.unit.trim().toLowerCase() !== baseUnit.trim().toLowerCase()),
  );

  if (
    D(openingValue).isZero() &&
    qtyDec.gt(0) &&
    rawOpenRate &&
    D(rawOpenRate.perBaseRate).gt(0)
  ) {
    const basisQty =
      rateInAltUnit && openingParsed?.alternateQty
        ? D(openingParsed.alternateQty)
        : qtyDec;
    openingValue = formatMoney(basisQty.times(D(rawOpenRate.perBaseRate)));
  }

  if (qtyDec.gt(0) && D(openingValue).abs().gt(0) && rateInAltUnit) {
    openingRate = formatRate6(D(openingValue).abs().div(qtyDec));
  } else if (
    D(openingRate).isZero() &&
    qtyDec.gt(0) &&
    D(openingValue).abs().gt(0)
  ) {
    openingRate = formatRate6(D(openingValue).abs().div(qtyDec));
  }

  const openingCostMissing =
    qtyDec.gt(0) &&
    D(openingRate).isZero() &&
    D(openingValue).isZero() &&
    !(openings ?? []).some((op) => D(op.rate).gt(0) || D(op.value).abs().gt(0));

  const hsn = resolveTallyHsnDetails(node);
  const gst = resolveTallyGstDetails(node);
  const rawSupply = firstText(node, "GSTTYPEOFSUPPLY", "GSTSUPPLYTYPE")?.trim();
  const normSupply = rawSupply
    ? rawSupply.toLowerCase().includes("serv")
      ? "services"
      : "goods"
    : undefined;

  const isServiceByHsn = Boolean(hsn.hsnSac && /^99\d{2,6}$/.test(hsn.hsnSac));
  const closingQtyNonZero = Boolean(
    closingParsed && !new Decimal(closingParsed.quantity).isZero(),
  );
  const openingValNonZero = !new Decimal(openingValue).isZero();
  const closingValNonZero = Boolean(
    closingValue && !new Decimal(closingValue).isZero(),
  );
  // Rule A: Any physical unit or stock balance/movement -> ALWAYS Goods ('stock').
  const hasStockFootprint =
    Boolean(baseUnit) ||
    Boolean(altUnit) ||
    !qtyDec.isZero() ||
    openingValNonZero ||
    closingQtyNonZero ||
    closingValNonZero ||
    Boolean(openings && openings.length > 0);
  // Rule B/C/D: Explicit 'Services' supply or SAC 99xxxx without physical inventory -> Service;
  // otherwise Tally StockItems default to Goods ('stock'), even when GSTTYPEOFSUPPLY is omitted.
  const itemType: "stock" | "service" = hasStockFootprint
    ? "stock"
    : normSupply === "services" || isServiceByHsn
      ? "service"
      : "stock";

  const reorderParsed = parseTallyQuantity(
    firstText(node, "REORDERBASE", "REORDERLEVEL"),
  );
  const minOrderParsed = parseTallyQuantity(
    firstText(node, "MINIMUMORDERBASE", "MINIMUMORDERQTY", "MINORDERQTY"),
  );
  const stdCostParsed = parseTallyRate(firstText(node, "STANDARDCOST"));
  const stdSellParsed = parseTallyRate(
    firstText(node, "STANDARDSELLINGPRICE", "STANDARDPRICE"),
  );

  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      category: firstText(node, "CATEGORY"),
      alias,
      description: firstText(node, "DESCRIPTION", "NARRATION"),
      itemType,
      baseUnit,
      altUnit,
      altConversion,
      altUnitNumerator,
      altUnitDenominator,
      altRatioNumerator,
      altRatioDenominator,
      altUnitMathValid,
      openingCostMissing,
      hsnSac: hsn.hsnSac,
      hsnDescription: hsn.hsnDescription,
      hsnSource: hsn.hsnSource,
      gstRate: gst.gstRate,
      cgstRate: gst.cgstRate,
      sgstRate: gst.sgstRate,
      igstRate: gst.igstRate,
      cessRate: gst.cessRate,
      taxability: gst.taxability,
      reverseCharge: gst.reverseCharge,
      taxEffectiveFrom: gst.taxEffectiveFrom,
      gstSupplyType:
        normSupply ?? (itemType === "service" ? "services" : "goods"),
      valuationMethod: normalizeTallyValuationMethod(
        firstText(node, "COSTINGMETHOD", "VALUATIONMETHOD"),
      ),
      mrp: parseNumber(firstText(node, "MRP"), 2) ?? undefined,
      reorderLevel: reorderParsed?.quantity ?? undefined,
      minimumOrderQty: minOrderParsed?.quantity ?? undefined,
      openingQuantity,
      openingAlternateQty: openingParsed?.alternateQty,
      openingAlternateUnit: openingParsed?.alternateUnit,
      openingRate,
      openingRateUnit,
      openingValue,
      closingQuantity: closingParsed?.quantity,
      closingAlternateQty: closingParsed?.alternateQty,
      closingValue,
      isBatchWise: isTruthyTally(
        firstText(node, "ISBATCHWISEON", "ISBATCHWISE"),
      ),
      isSerialWise: isTruthyTally(
        firstText(node, "ISSERIALNUMBERWISE", "ISSERIALWISE"),
      ),
      standardCost: stdCostParsed
        ? formatCompactRate(stdCostParsed.perBaseRate)
        : undefined,
      standardSellingPrice: stdSellParsed
        ? formatCompactRate(stdSellParsed.perBaseRate)
        : undefined,
      openings,
    },
    node,
  );
}

function mapStockOpenings(node: XmlNode): StockItemRecord["openings"] {
  const batches = listNodes(
    node,
    "BATCHALLOCATIONS.LIST",
    "OPENINGBALANCE.LIST",
  );
  const openings: NonNullable<StockItemRecord["openings"]> = [];
  for (const batch of batches) {
    const qtyParsed = parseTallyQuantity(
      firstText(batch, "OPENINGBALANCE", "ACTUALQTY"),
    );
    const quantity = qtyParsed?.quantity ?? "0.0000";
    if (D(quantity).isZero()) continue;

    const rateParsed = parseTallyRate(firstText(batch, "OPENINGRATE", "RATE"));
    const rate = rateParsed?.perBaseRate
      ? formatCompactRate(rateParsed.perBaseRate)
      : "0.00";
    const parsedVal = parseNumber(
      firstText(batch, "OPENINGVALUE", "AMOUNT"),
      2,
    );
    const value =
      parsedVal ?? formatMoney(D(quantity).times(D(rate)));
    const resolvedRate =
      D(rate).isZero() && !D(value).isZero()
        ? formatCompactRate(D(value).abs().div(D(quantity).abs()))
        : rate;
    openings.push({
      godown: firstText(batch, "GODOWNNAME", "GODOWN"),
      batch: firstText(batch, "BATCHNAME", "BATCH"),
      serial: firstText(batch, "SERIALNUMBER", "SERIAL"),
      quantity,
      alternateQty: qtyParsed?.alternateQty,
      alternateUnit: qtyParsed?.alternateUnit,
      rate: resolvedRate,
      rateUnit: rateParsed?.unit,
      value,
      manufacturingDate:
        parseTallyDate(firstText(batch, "MANUFACTURINGDATE", "MFDON")) ??
        undefined,
      expiryDate:
        parseTallyDate(firstText(batch, "EXPIRYDATE", "EXPIRYPERIOD")) ??
        undefined,
    });
  }
  return openings.length > 0 ? openings : undefined;
}

function mapPriceList(node: XmlNode, name: string): PriceListRecord {
  const lines = listNodes(
    node,
    "PRICELIST.LIST",
    "RATEDETAILS.LIST",
    "ITEMRATE.LIST",
  ).map((line) => ({
    item: firstText(line, "STOCKITEMNAME", "ITEM", "NAME") ?? "",
    rate: parseNumber(firstText(line, "RATE"), 2) ?? "0.00",
    discountPercent: parseNumber(firstText(line, "DISCOUNT"), 2) ?? undefined,
    applicableFrom:
      parseTallyDate(firstText(line, "DATE", "APPLICABLEFROM")) ?? undefined,
  }));
  return withRaw(
    {
      name,
      guid: guidOf(node),
      applicableFrom:
        parseTallyDate(firstText(node, "DATE", "APPLICABLEFROM")) ?? undefined,
      lines: lines.filter((l) => l.item !== ""),
    },
    node,
  );
}

function mapBillAllocations(node: XmlNode): BillAllocationRecord[] | undefined {
  const entries = listNodes(node, "BILLALLOCATIONS.LIST");
  if (entries.length === 0) return undefined;
  const bills: BillAllocationRecord[] = [];
  for (const entry of entries) {
    const billName = firstText(entry, "NAME", "BILLNAME");
    const amount = parseNumber(firstText(entry, "AMOUNT"), 2);
    if (!billName || amount === null) continue;
    bills.push({
      name: billName,
      type: firstText(entry, "BILLTYPE"),
      amount,
      dueDate:
        parseTallyDate(firstText(entry, "DUEONDATE", "DUEDATE")) ?? undefined,
      creditPeriodDays: toInt(firstText(entry, "CREDITPERIOD", "CREDITDAYS")),
    });
  }
  return bills.length > 0 ? bills : undefined;
}

function mapCostCentres(
  node: XmlNode,
): CostCentreAllocationRecord[] | undefined {
  const direct = listNodes(node, "COSTCENTREALLOCATIONS.LIST");
  const catNested = listNodes(node, "CATEGORYALLOCATIONS.LIST").flatMap((cat) =>
    findNodes(cat, "COSTCENTREALLOCATIONS.LIST"),
  );
  const entries = direct.length > 0 ? direct : catNested;
  if (entries.length === 0) return undefined;
  const allocations: CostCentreAllocationRecord[] = [];
  for (const entry of entries) {
    const name = firstText(entry, "NAME", "COSTCENTRENAME");
    const amount = parseNumber(firstText(entry, "AMOUNT"), 2);
    if (!name || amount === null) continue;
    allocations.push({
      name,
      amount: formatMoney(D(amount).abs()),
    });
  }
  return allocations.length > 0 ? allocations : undefined;
}

function mapLedgerEntry(
  node: XmlNode,
  hasSignedNegative = false,
): LedgerEntryRecord | null {
  const ledger = firstText(node, "LEDGERNAME", "LEDGER");
  const raw = parseNumber(firstText(node, "AMOUNT"), 2);
  if (!ledger || raw === null) return null;
  const rawDec = new Decimal(raw);
  const idpFlag = isTruthyTally(firstText(node, "ISDEEMEDPOSITIVE"));
  // Tally writes debit-side amounts as negative and credit-side as positive
  // (even when Round-Off / Discount deductions leave ISDEEMEDPOSITIVE="No").
  // Prefer the sign whenever the voucher uses signed amounts; store magnitude
  // so Dr/Cr totals stay additive.
  const isDeemedPositive = rawDec.isZero()
    ? idpFlag
    : hasSignedNegative
      ? rawDec.isNegative()
      : idpFlag;
  const amount = formatMoney(rawDec.abs());
  return {
    ledger,
    amount,
    isDeemedPositive,
    isParty: isTruthyTally(firstText(node, "ISPARTYLEDGER")),
    narration: firstText(node, "NARRATION"),
    billAllocations: mapBillAllocations(node),
    costCentres: mapCostCentres(node),
    gstRate: parseNumber(firstText(node, "GSTRATE"), 2) ?? undefined,
    taxAmount: parseNumber(firstText(node, "TAXAMOUNT"), 2) ?? undefined,
  };
}

function mapStockEntry(node: XmlNode): StockEntryRecord[] {
  const item = firstText(node, "STOCKITEMNAME", "ITEMNAME", "STOCKITEM");
  if (!item) return [];
  const rawAmount = parseNumber(firstText(node, "AMOUNT"), 2) ?? "0.00";
  const amount = formatMoney(D(rawAmount).abs());
  const rateParsed = parseTallyRate(firstText(node, "RATE"));
  const rate = rateParsed?.perBaseRate
    ? formatCompactRate(rateParsed.perBaseRate)
    : "0.00";
  const quantityRaw = parseTallyQuantity(firstText(node, "ACTUALQTY"));
  const billedRaw = parseTallyQuantity(firstText(node, "BILLEDQTY"));
  const discount = parseNumber(firstText(node, "DISCOUNT"), 2) ?? undefined;
  const hsn = resolveTallyHsnDetails(node);
  const gst = resolveTallyGstDetails(node);
  const gstRate =
    parseNumber(firstText(node, "GSTRATE"), 2) ?? gst.gstRate ?? undefined;
  const allocations: InventoryAllocationRecord[] = [];
  for (const allocation of listNodes(node, "ACCOUNTINGALLOCATIONS.LIST")) {
    const ledger = firstText(allocation, "LEDGERNAME");
    const lineAmount = parseNumber(firstText(allocation, "AMOUNT"), 2);
    if (!ledger || lineAmount === null) continue;
    allocations.push({
      ledger,
      amount: formatMoney(D(lineAmount).abs()),
      isDeemedPositive: isTruthyTally(
        firstText(allocation, "ISDEEMEDPOSITIVE"),
      ),
    });
  }

  const base: Omit<
    StockEntryRecord,
    | "godown"
    | "batch"
    | "serial"
    | "quantity"
    | "alternateQty"
    | "billedQuantity"
    | "billedAlternateQty"
  > = {
    item,
    unit: quantityRaw?.unit ?? billedRaw?.unit,
    alternateUnit: quantityRaw?.alternateUnit ?? billedRaw?.alternateUnit,
    rate,
    rateUnit: rateParsed?.unit,
    amount,
    discount,
    hsnSac: hsn.hsnSac,
    gstRate,
    isDeemedPositive: isTruthyTally(firstText(node, "ISDEEMEDPOSITIVE")),
    narration: firstText(node, "NARRATION"),
    allocations: allocations.length > 0 ? allocations : undefined,
  };

  const batches = listNodes(node, "BATCHALLOCATIONS.LIST");
  if (batches.length === 0) {
    return [
      {
        ...base,
        quantity: quantityRaw?.quantity ?? "0.0000",
        alternateQty: quantityRaw?.alternateQty,
        billedQuantity:
          billedRaw?.quantity ?? quantityRaw?.quantity ?? "0.0000",
        billedAlternateQty:
          billedRaw?.alternateQty ?? quantityRaw?.alternateQty,
      },
    ];
  }

  return batches.map((batch) => {
    const batchActual = parseTallyQuantity(firstText(batch, "ACTUALQTY"));
    const batchBilled = parseTallyQuantity(firstText(batch, "BILLEDQTY"));
    const batchRate = parseTallyRate(firstText(batch, "RATE"));
    return {
      ...base,
      quantity: batchActual?.quantity ?? quantityRaw?.quantity ?? "0.0000",
      alternateQty: batchActual?.alternateQty ?? quantityRaw?.alternateQty,
      billedQuantity:
        batchBilled?.quantity ??
        billedRaw?.quantity ??
        batchActual?.quantity ??
        quantityRaw?.quantity ??
        "0.0000",
      billedAlternateQty:
        batchBilled?.alternateQty ??
        billedRaw?.alternateQty ??
        batchActual?.alternateQty ??
        quantityRaw?.alternateQty,
      godown: firstText(batch, "GODOWNNAME", "GODOWN"),
      batch: firstText(batch, "BATCHNAME", "BATCH"),
      serial: firstText(batch, "SERIALNUMBER", "SERIAL"),
      rate: batchRate?.perBaseRate
        ? formatCompactRate(batchRate.perBaseRate)
        : base.rate,
      rateUnit: batchRate?.unit ?? base.rateUnit,
      amount: formatMoney(
        D(parseNumber(firstText(batch, "AMOUNT"), 2) ?? base.amount).abs(),
      ),
    };
  });
}

function mapVoucher(node: XmlNode, name: string): VoucherRecord {
  const typeName =
    firstText(node, "VOUCHERTYPENAME", "VOUCHERTYPE") ??
    attrs(node)["vchtype"] ??
    "Journal";
  // When both ALLLEDGERENTRIES.LIST and LEDGERENTRIES.LIST are present on an
  // invoice voucher, ALLLEDGERENTRIES.LIST is the complete consolidated ledger
  // view (LEDGERENTRIES.LIST omits item ACCOUNTINGALLOCATIONS.LIST lines and
  // would double-count party/tax entries if merged).
  const allLedgerNodes = listNodes(node, "ALLLEDGERENTRIES.LIST").filter(
    (n) =>
      Boolean(firstText(n, "LEDGERNAME", "LEDGER")) &&
      parseNumber(firstText(n, "AMOUNT"), 2) !== null,
  );
  const allInvNodes = listNodes(node, "ALLINVENTORYENTRIES.LIST");
  const chosenLedgerNodes =
    allLedgerNodes.length > 0
      ? allLedgerNodes
      : [
          ...listNodes(node, "LEDGERENTRIES.LIST"),
          ...allInvNodes.flatMap((ie) =>
            listNodes(ie, "ACCOUNTINGALLOCATIONS.LIST"),
          ),
        ];
  const hasSignedNegative = chosenLedgerNodes.some((n) => {
    const raw = parseNumber(firstText(n, "AMOUNT"), 2);
    return raw !== null && new Decimal(raw).isNegative();
  });
  const ledgerEntries = chosenLedgerNodes
    .map((n) => mapLedgerEntry(n, hasSignedNegative))
    .filter((entry): entry is LedgerEntryRecord => entry !== null);
  const ledgerInvNodes = chosenLedgerNodes.flatMap((ln) =>
    listNodes(ln, "INVENTORYALLOCATIONS.LIST"),
  );
  const directInvNodes = listNodes(node, "INVENTORYALLOCATIONS.LIST");
  const invInEntries = listNodes(node, "INVENTORYENTRIESIN.LIST").flatMap((n) =>
    mapStockEntry(n).map((e) => ({ ...e, isDeemedPositive: true })),
  );
  const invOutEntries = listNodes(node, "INVENTORYENTRIESOUT.LIST").flatMap(
    (n) => mapStockEntry(n).map((e) => ({ ...e, isDeemedPositive: false })),
  );
  const stdStockEntries = (
    allInvNodes.length > 0
      ? allInvNodes
      : directInvNodes.length > 0
        ? directInvNodes
        : ledgerInvNodes
  ).flatMap(mapStockEntry);
  const stockEntries =
    invInEntries.length > 0 || invOutEntries.length > 0
      ? [...stdStockEntries, ...invInEntries, ...invOutEntries]
      : stdStockEntries;
  const taxDetails: TaxDetailRecord[] = [];
  for (const detail of listNodes(node, "GST.LIST", "TAXDETAILS.LIST")) {
    const rawAmount = parseNumber(firstText(detail, "AMOUNT"), 2);
    if (rawAmount === null) continue;
    taxDetails.push({
      ledgerName: firstText(detail, "LEDGERNAME", "NAME") ?? "",
      taxType: firstText(detail, "TAXTYPE"),
      rate: parseNumber(firstText(detail, "RATE", "GSTRATE"), 2) ?? undefined,
      taxableValue: formatMoney(
        D(parseNumber(firstText(detail, "TAXABLEVALUE"), 2) ?? "0.00").abs(),
      ),
      amount: formatMoney(D(rawAmount).abs()),
      isDeemedPositive: isTruthyTally(firstText(detail, "ISDEEMEDPOSITIVE")),
    });
  }

  const totalDebit = formatMoney(
    ledgerEntries
      .filter((l) => l.isDeemedPositive)
      .reduce((sum, l) => sum.plus(D(l.amount)), D(0)),
  );

  return withRaw(
    {
      name,
      guid: guidOf(node),
      typeName,
      subtype: firstText(node, "VOUCHERSUBTYPE"),
      number:
        firstText(node, "VOUCHERNUMBER") ?? attrs(node)["vouchernumber"] ?? "",
      date:
        parseTallyDate(firstText(node, "DATE") ?? attrs(node)["date"]) ?? "",
      effectiveDate:
        parseTallyDate(firstText(node, "EFFECTIVEDATE")) ?? undefined,
      narration: firstText(node, "NARRATION"),
      partyName:
        firstText(node, "PARTYLEDGERNAME") ?? attrs(node)["partyledgername"],
      partyGstin: firstText(node, "PARTYGSTIN"),
      placeOfSupply: firstText(node, "PLACEOFSUPPLY", "PLACEOFSUPPLYNAME"),
      reference: firstText(node, "REFERENCE", "REFERENCENO", "VCHREFERENCE"),
      referenceDate:
        parseTallyDate(firstText(node, "REFERENCEDATE")) ?? undefined,
      roundOff:
        parseNumber(firstText(node, "ROUNDOFF", "ROUNDINGOFF"), 2) ?? undefined,
      isInvoice: isTruthyTally(firstText(node, "ISINVOICE")),
      isCancelled:
        isTruthyTally(firstText(node, "ISCANCELLED")) ||
        attrs(node)["action"]?.toLowerCase() === "cancel",
      isOptional: isTruthyTally(firstText(node, "ISOPTIONAL")),
      isPostDated: isTruthyTally(firstText(node, "ISPOSTDATED")),
      totalAmount: totalDebit,
      ledgerEntries,
      stockEntries,
      taxDetails,
    },
    node,
  );
}

function toInt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[^0-9-]/g, "");
  if (!cleaned || cleaned === "-") return undefined;
  const value = parseInt(cleaned, 10);
  return Number.isFinite(value) ? value : undefined;
}
