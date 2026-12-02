import Decimal from "decimal.js";
import { findNodes, nodeToJson, type XmlNode } from "./xml";
import {
  ENTITY_ALIASES,
  allText,
  firstText,
  isTruthyTally,
  listNodes,
  parseNumber,
  parseQuantity,
  parseRate,
  parseTallyDate,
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
      debit: debit.toFixed(2),
      credit: credit.toFixed(2),
      stockLines,
      stockValue: stockValue.toFixed(2),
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

function mapLedger(node: XmlNode, name: string): LedgerRecord {
  const opening = parseNumber(firstText(node, "OPENINGBALANCE"), 2) ?? "0.00";
  const closing = parseNumber(firstText(node, "CLOSINGBALANCE"), 2);
  const parent = parentNameOf(node) ?? "";
  const partyTypeRaw = firstText(node, "PARTYTYPE")?.toLowerCase();
  const partyType =
    partyTypeRaw === "debtor" || partyTypeRaw === "creditor"
      ? (partyTypeRaw as "debtor" | "creditor")
      : undefined;

  const bankNode =
    listNodes(node, "BANKDETAILS.LIST")[0] ??
    listNodes(node, "BANKALLOCATIONS.LIST")[0];

  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent,
      alias: firstText(node, "ALIAS"),
      description: firstText(node, "DESCRIPTION", "NARRATION"),
      openingBalance: opening,
      closingBalance: closing ?? undefined,
      gstin: firstText(
        node,
        "PARTYGSTIN",
        "GSTIN",
        "GSTREGISTRATIONNUMBER",
        "GSTREGNUMBER",
      ),
      pan: firstText(node, "INCOMETAXNUMBER", "PAN"),
      gstRegistrationType: firstText(
        node,
        "GSTREGISTRATIONTYPE",
        "GSTREGISTRATIONSTATUS",
      ),
      stateName: firstText(node, "LEDSTATENAME", "STATENAME"),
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

function firstNestedRate(details: XmlNode[]): string | undefined {
  for (const detail of details) {
    const rate = firstText(detail, "GSTRATE", "RATE");
    if (rate) {
      const parsed = parseNumber(rate, 2);
      if (parsed !== null) return parsed;
    }
  }
  return undefined;
}

function mapStockItem(node: XmlNode, name: string): StockItemRecord {
  const gstDetails = listNodes(node, "GSTDETAILS.LIST");
  const rateDetails = findNodes(node, "RATEDETAILS.LIST");
  const names = allText(node, "NAME");
  const alias = names.length > 1 ? names[1] : firstText(node, "ALIAS");

  const openingQuantity =
    parseNumber(firstText(node, "OPENINGBALANCE"), 4) ?? "0.0000";
  const openingRate = parseNumber(firstText(node, "OPENINGRATE"), 2) ?? "0.00";
  const openingValue =
    parseNumber(firstText(node, "OPENINGVALUE"), 2) ?? "0.00";

  return withRaw(
    {
      name,
      guid: guidOf(node),
      parent: parentNameOf(node),
      category: firstText(node, "CATEGORY"),
      alias,
      description: firstText(node, "DESCRIPTION", "NARRATION"),
      baseUnit: firstText(node, "BASEUNITS"),
      altUnit: firstText(node, "ADDITIONALUNITS"),
      altConversion:
        parseNumber(firstText(node, "ALTCONVERSION", "CONVERSION"), 6) ??
        undefined,
      hsnSac:
        findNodes(node, "HSNCODE")
          .map((n) => n.text.trim())
          .find(Boolean) ?? firstText(node, "HSN", "SAC"),
      gstRate:
        firstNestedRate(rateDetails) ??
        firstNestedRate(gstDetails) ??
        undefined,
      gstSupplyType: firstText(node, "GSTSUPPLYTYPE", "TAXABILITY"),
      mrp: parseNumber(firstText(node, "MRP"), 2) ?? undefined,
      reorderLevel:
        parseNumber(firstText(node, "REORDERLEVEL"), 4) ?? undefined,
      minimumOrderQty:
        parseNumber(firstText(node, "MINIMUMORDERQTY", "MINORDERQTY"), 4) ??
        undefined,
      openingQuantity,
      openingRate,
      openingValue,
      isBatchWise: isTruthyTally(
        firstText(node, "ISBATCHWISEON", "ISBATCHWISE"),
      ),
      isSerialWise: isTruthyTally(
        firstText(node, "ISSERIALNUMBERWISE", "ISSERIALWISE"),
      ),
      standardCost:
        parseNumber(firstText(node, "STANDARDCOST"), 2) ?? undefined,
      standardSellingPrice:
        parseNumber(firstText(node, "STANDARDSELLINGPRICE"), 2) ?? undefined,
      openings: mapStockOpenings(node),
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
    const quantity =
      parseNumber(firstText(batch, "OPENINGBALANCE", "ACTUALQTY"), 4) ??
      parseQuantity(firstText(batch, "ACTUALQTY"))?.quantity ??
      "0.0000";
    if (Number(quantity) === 0) continue;
    const rate =
      parseNumber(firstText(batch, "OPENINGRATE", "RATE"), 2) ?? "0.00";
    const value =
      parseNumber(firstText(batch, "OPENINGVALUE", "AMOUNT"), 2) ??
      new Decimal(quantity).times(new Decimal(rate)).toFixed(2);
    openings.push({
      godown: firstText(batch, "GODOWNNAME", "GODOWN"),
      batch: firstText(batch, "BATCHNAME", "BATCH"),
      serial: firstText(batch, "SERIALNUMBER", "SERIAL"),
      quantity,
      rate,
      value,
      manufacturingDate:
        parseTallyDate(firstText(batch, "MANUFACTURINGDATE")) ?? undefined,
      expiryDate: parseTallyDate(firstText(batch, "EXPIRYDATE")) ?? undefined,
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
  const entries = listNodes(
    node,
    "COSTCENTREALLOCATIONS.LIST",
    "CATEGORYALLOCATIONS.LIST",
  );
  if (entries.length === 0) return undefined;
  const allocations: CostCentreAllocationRecord[] = [];
  for (const entry of entries) {
    const name = firstText(entry, "NAME", "COSTCENTRENAME", "CATEGORY");
    const amount = parseNumber(firstText(entry, "AMOUNT"), 2);
    if (!name || amount === null) continue;
    allocations.push({ name, amount });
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
  const amount = rawDec.abs().toFixed(2);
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
  const amount = new Decimal(rawAmount).abs().toFixed(2);
  const rate = parseRate(firstText(node, "RATE")) ?? "0.00";
  const quantityRaw = parseQuantity(firstText(node, "ACTUALQTY"));
  const billedRaw = parseQuantity(firstText(node, "BILLEDQTY"));
  const discount = parseNumber(firstText(node, "DISCOUNT"), 2) ?? undefined;
  const hsn =
    firstText(node, "HSNCODE", "GSTHSNCODE") ??
    findNodes(node, "HSNCODE")
      .map((n) => n.text.trim())
      .find(Boolean);
  const gstRate =
    parseNumber(firstText(node, "GSTRATE"), 2) ??
    firstNestedRate(listNodes(node, "RATEDETAILS.LIST", "GSTDETAILS.LIST")) ??
    undefined;
  const allocations: InventoryAllocationRecord[] = [];
  for (const allocation of listNodes(node, "ACCOUNTINGALLOCATIONS.LIST")) {
    const ledger = firstText(allocation, "LEDGERNAME");
    const lineAmount = parseNumber(firstText(allocation, "AMOUNT"), 2);
    if (!ledger || lineAmount === null) continue;
    allocations.push({
      ledger,
      amount: new Decimal(lineAmount).abs().toFixed(2),
      isDeemedPositive: isTruthyTally(
        firstText(allocation, "ISDEEMEDPOSITIVE"),
      ),
    });
  }

  const base: Omit<
    StockEntryRecord,
    "godown" | "batch" | "serial" | "quantity" | "billedQuantity"
  > = {
    item,
    unit: quantityRaw?.unit ?? billedRaw?.unit,
    rate,
    amount,
    discount,
    hsnSac: hsn,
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
        billedQuantity:
          billedRaw?.quantity ?? quantityRaw?.quantity ?? "0.0000",
      },
    ];
  }

  return batches.map((batch) => ({
    ...base,
    quantity:
      parseQuantity(firstText(batch, "ACTUALQTY"))?.quantity ??
      quantityRaw?.quantity ??
      "0.0000",
    billedQuantity:
      parseQuantity(firstText(batch, "BILLEDQTY"))?.quantity ??
      billedRaw?.quantity ??
      quantityRaw?.quantity ??
      "0.0000",
    godown: firstText(batch, "GODOWNNAME", "GODOWN"),
    batch: firstText(batch, "BATCHNAME", "BATCH"),
    serial: firstText(batch, "SERIALNUMBER", "SERIAL"),
    rate: parseRate(firstText(batch, "RATE")) ?? base.rate,
    amount: new Decimal(
      parseNumber(firstText(batch, "AMOUNT"), 2) ?? base.amount,
    )
      .abs()
      .toFixed(2),
  }));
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
  const stockEntries = (
    allInvNodes.length > 0
      ? allInvNodes
      : listNodes(node, "INVENTORYALLOCATIONS.LIST")
  ).flatMap(mapStockEntry);
  const taxDetails: TaxDetailRecord[] = [];
  for (const detail of listNodes(node, "GST.LIST", "TAXDETAILS.LIST")) {
    const rawAmount = parseNumber(firstText(detail, "AMOUNT"), 2);
    if (rawAmount === null) continue;
    taxDetails.push({
      ledgerName: firstText(detail, "LEDGERNAME", "NAME") ?? "",
      taxType: firstText(detail, "TAXTYPE"),
      rate: parseNumber(firstText(detail, "RATE", "GSTRATE"), 2) ?? undefined,
      taxableValue: new Decimal(
        parseNumber(firstText(detail, "TAXABLEVALUE"), 2) ?? "0.00",
      )
        .abs()
        .toFixed(2),
      amount: new Decimal(rawAmount).abs().toFixed(2),
      isDeemedPositive: isTruthyTally(firstText(detail, "ISDEEMEDPOSITIVE")),
    });
  }

  const totalDebit = ledgerEntries
    .filter((l) => l.isDeemedPositive)
    .reduce((sum, l) => sum.plus(new Decimal(l.amount)), new Decimal(0))
    .toFixed(2);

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
  const value = Number(raw.replace(/[^0-9-]/g, ""));
  return Number.isFinite(value) ? value : undefined;
}
