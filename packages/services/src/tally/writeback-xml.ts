import Decimal from "decimal.js";
import { assertTallyOutboundRequestSafe } from "./tally-safety";

export type TallyWritebackAction = "Create" | "Alter" | "Cancel";

export function isBridgeWritebackEnabled(): boolean {
  return process.env.BRIDGE_WRITEBACK_ENABLED?.trim().toLowerCase() === "true";
}

export function buildCoridawnRemoteId(coridawnId: string): string {
  const clean = coridawnId.trim();
  if (!clean) {
    throw new Error("coridawnId is required for outbound REMOTEID tag.");
  }
  return clean.startsWith("CORIDAWN_REF:") ? clean : `CORIDAWN_REF:${clean}`;
}

export function escapeTallyXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function toTallyDateYyyymmdd(isoDate: string): string {
  const clean = isoDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new Error(`Invalid ISO date for Tally export: "${isoDate}"`);
  }
  return clean.replaceAll("-", "");
}

function assertOutboundWritebackCompanySafe(
  xml: string,
  targetCompanyName: string,
): void {
  const allowCustomInProd =
    process.env.NODE_ENV === "production" &&
    process.env.BRIDGE_WRITEBACK_ALLOW_NON_PREFIXED === "true";

  if (!allowCustomInProd) {
    assertTallyOutboundRequestSafe(xml, targetCompanyName);
  }
}

export interface ExportLedgerWritebackInput {
  targetCompanyName: string;
  coridawnId: string;
  action: TallyWritebackAction;
  name: string;
  parentGroup: string;
  gstin?: string | null;
  stateName?: string | null;
  openingBalance?: string | null;
  openingBalanceType?: "Dr" | "Cr" | null;
}

export function buildLedgerWritebackXml(input: ExportLedgerWritebackInput): {
  remoteId: string;
  xml: string;
} {
  const remoteId = buildCoridawnRemoteId(input.coridawnId);
  const opening = new Decimal(input.openingBalance ?? "0");
  // Tally convention: negative = Debit, positive = Credit
  const signedOpening =
    input.openingBalanceType === "Dr" ? opening.negated() : opening;

  const xml = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<ENVELOPE>`,
    `  <HEADER><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>All Masters</ID></HEADER>`,
    `  <BODY>`,
    `    <DESC><STATICVARIABLES><SVCURRENTCOMPANY>${escapeTallyXml(input.targetCompanyName)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC>`,
    `    <DATA>`,
    `      <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
    `        <LEDGER NAME="${escapeTallyXml(input.name)}" ACTION="${input.action}">`,
    `          <NAME>${escapeTallyXml(input.name)}</NAME>`,
    `          <REMOTEID>${escapeTallyXml(remoteId)}</REMOTEID>`,
    `          <PARENT>${escapeTallyXml(input.parentGroup)}</PARENT>`,
    input.stateName
      ? `          <LEDSTATENAME>${escapeTallyXml(input.stateName)}</LEDSTATENAME>`
      : "",
    input.gstin
      ? `          <PARTYGSTIN>${escapeTallyXml(input.gstin)}</PARTYGSTIN>`
      : "",
    `          <OPENINGBALANCE>${signedOpening.toFixed(2)}</OPENINGBALANCE>`,
    `        </LEDGER>`,
    `      </TALLYMESSAGE>`,
    `    </DATA>`,
    `  </BODY>`,
    `</ENVELOPE>`,
  ]
    .filter(Boolean)
    .join("\n");

  assertOutboundWritebackCompanySafe(xml, input.targetCompanyName);
  return { remoteId, xml };
}

export interface ExportStockItemWritebackInput {
  targetCompanyName: string;
  coridawnId: string;
  action: TallyWritebackAction;
  name: string;
  baseUnit: string;
  parentGroup?: string | null;
  hsnCode?: string | null;
  hsnDescription?: string | null;
  altUnit?: string | null;
  altConversion?: string | null;
  altUnitDenominator?: string | null;
  gstRate?: string | null;
  taxability?: string | null;
  gstSupplyType?: string | null;
  valuationMethod?: string | null;
  openingQuantity?: string | null;
  openingAltQuantity?: string | null;
  openingRate?: string | null;
  openingValue?: string | null;
  effectiveFrom?: string | null;
}

function mapTaxabilityToTallyLabel(taxability?: string | null): string | null {
  if (!taxability) return null;
  const low = taxability.trim().toLowerCase();
  if (low === "exempt") return "Exempt";
  if (low === "nil_rated" || low === "nil rated") return "Nil Rated";
  if (low === "non_gst" || low === "non-gst") return "Non-GST";
  if (low === "taxable") return "Taxable";
  return taxability.trim();
}

function mapSupplyTypeToTallyLabel(
  gstSupplyType?: string | null,
): string | null {
  if (!gstSupplyType) return null;
  const low = gstSupplyType.trim().toLowerCase();
  if (low === "service" || low === "services") return "Services";
  if (low === "goods" || low === "stock") return "Goods";
  return gstSupplyType.trim();
}

function mapValuationMethodToTally(method?: string | null): string | null {
  if (!method) return null;
  const low = method.trim().toLowerCase();
  if (low === "fifo") return "FIFO";
  if (low === "lifo") return "LIFO Annual";
  if (low === "weighted_average" || low === "avg_cost") return "Avg. Cost";
  if (low === "standard" || low === "std_cost") return "Std. Cost";
  return method.trim();
}

function formatDualQty(
  qty: string | null | undefined,
  baseUnit: string,
  altQty?: string | null,
  altUnit?: string | null,
): string | null {
  if (!qty) return null;
  const d = new Decimal(qty);
  if (d.isZero()) return null;
  const primary = `${d.toString()} ${baseUnit}`;
  if (altQty && altUnit) {
    const a = new Decimal(altQty);
    if (!a.isZero()) {
      return `${primary} = ${a.toString()} ${altUnit}`;
    }
  }
  return primary;
}

export function buildStockItemWritebackXml(
  input: ExportStockItemWritebackInput,
): { remoteId: string; xml: string } {
  const remoteId = buildCoridawnRemoteId(input.coridawnId);
  const effectiveDate = input.effectiveFrom
    ? toTallyDateYyyymmdd(input.effectiveFrom)
    : "20250401";
  const supplyType = mapSupplyTypeToTallyLabel(input.gstSupplyType);
  const valuation = mapValuationMethodToTally(input.valuationMethod);
  const tallyTaxability = mapTaxabilityToTallyLabel(input.taxability);

  const gstRateDec =
    input.gstRate !== undefined &&
    input.gstRate !== null &&
    input.gstRate !== ""
      ? new Decimal(input.gstRate)
      : null;
  const halfRate = gstRateDec ? gstRateDec.div(2).toFixed(2) : null;

  const openingQtyText = formatDualQty(
    input.openingQuantity,
    input.baseUnit,
    input.openingAltQuantity,
    input.altUnit,
  );
  const openingQtyDec = input.openingQuantity
    ? new Decimal(input.openingQuantity)
    : null;
  const openingRateDec = input.openingRate
    ? new Decimal(input.openingRate)
    : null;
  const openingValDec = input.openingValue
    ? new Decimal(input.openingValue)
    : openingQtyDec && openingRateDec
      ? openingQtyDec.times(openingRateDec).toDecimalPlaces(2)
      : null;
  // Tally convention: Stock-in-Hand is a Debit Asset -> negative OPENINGVALUE for positive stock
  const signedOpeningVal =
    openingValDec && !openingValDec.isZero()
      ? openingValDec.negated().toFixed(2)
      : null;

  const hsnDetailsXml = input.hsnCode
    ? [
        `          <HSNDETAILS.LIST>`,
        `            <APPLICABLEFROM>${effectiveDate}</APPLICABLEFROM>`,
        `            <HSNCODE>${escapeTallyXml(input.hsnCode)}</HSNCODE>`,
        input.hsnDescription
          ? `            <HSNDESCRIPTION>${escapeTallyXml(input.hsnDescription)}</HSNDESCRIPTION>`
          : "",
        `            <SRCOFHSNDETAILS>Specify Details Here</SRCOFHSNDETAILS>`,
        `          </HSNDETAILS.LIST>`,
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  const gstDetailsXml =
    gstRateDec || tallyTaxability
      ? [
          `          <GSTDETAILS.LIST>`,
          `            <APPLICABLEFROM>${effectiveDate}</APPLICABLEFROM>`,
          tallyTaxability
            ? `            <TAXABILITY>${escapeTallyXml(tallyTaxability)}</TAXABILITY>`
            : "",
          gstRateDec
            ? [
                `            <STATEWISEDETAILS.LIST>`,
                `              <STATENAME>Any</STATENAME>`,
                `              <RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATE>${halfRate}</GSTRATE></RATEDETAILS.LIST>`,
                `              <RATEDETAILS.LIST><GSTRATEDUTYHEAD>SGST/UTGST</GSTRATEDUTYHEAD><GSTRATE>${halfRate}</GSTRATE></RATEDETAILS.LIST>`,
                `              <RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATE>${gstRateDec.toFixed(2)}</GSTRATE></RATEDETAILS.LIST>`,
                `            </STATEWISEDETAILS.LIST>`,
              ].join("\n")
            : "",
          `          </GSTDETAILS.LIST>`,
        ]
          .filter(Boolean)
          .join("\n")
      : "";

  const xml = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<ENVELOPE>`,
    `  <HEADER><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>All Masters</ID></HEADER>`,
    `  <BODY>`,
    `    <DESC><STATICVARIABLES><SVCURRENTCOMPANY>${escapeTallyXml(input.targetCompanyName)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC>`,
    `    <DATA>`,
    `      <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
    `        <STOCKITEM NAME="${escapeTallyXml(input.name)}" ACTION="${input.action}">`,
    `          <NAME>${escapeTallyXml(input.name)}</NAME>`,
    `          <REMOTEID>${escapeTallyXml(remoteId)}</REMOTEID>`,
    input.parentGroup
      ? `          <PARENT>${escapeTallyXml(input.parentGroup)}</PARENT>`
      : "",
    `          <BASEUNITS>${escapeTallyXml(input.baseUnit)}</BASEUNITS>`,
    input.altUnit
      ? `          <ADDITIONALUNITS>${escapeTallyXml(input.altUnit)}</ADDITIONALUNITS>`
      : "",
    input.altConversion
      ? `          <CONVERSION>${escapeTallyXml(input.altConversion)}</CONVERSION>`
      : "",
    input.altUnitDenominator
      ? `          <DENOMINATOR>${escapeTallyXml(input.altUnitDenominator)}</DENOMINATOR>`
      : "",
    supplyType
      ? `          <GSTTYPEOFSUPPLY>${escapeTallyXml(supplyType)}</GSTTYPEOFSUPPLY>`
      : "",
    valuation
      ? `          <VALUATIONMETHOD>${escapeTallyXml(valuation)}</VALUATIONMETHOD>`
      : "",
    input.hsnCode
      ? `          <HSNCODE>${escapeTallyXml(input.hsnCode)}</HSNCODE>`
      : "",
    openingQtyText
      ? `          <OPENINGBALANCE>${escapeTallyXml(openingQtyText)}</OPENINGBALANCE>`
      : "",
    openingRateDec && !openingRateDec.isZero()
      ? `          <OPENINGRATE>${openingRateDec.toFixed(2)}/${escapeTallyXml(input.baseUnit)}</OPENINGRATE>`
      : "",
    signedOpeningVal
      ? `          <OPENINGVALUE>${signedOpeningVal}</OPENINGVALUE>`
      : "",
    hsnDetailsXml,
    gstDetailsXml,
    `        </STOCKITEM>`,
    `      </TALLYMESSAGE>`,
    `    </DATA>`,
    `  </BODY>`,
    `</ENVELOPE>`,
  ]
    .filter(Boolean)
    .join("\n");

  assertOutboundWritebackCompanySafe(xml, input.targetCompanyName);
  return { remoteId, xml };
}

export interface ExportVoucherLineInput {
  ledgerName: string;
  debit: string;
  credit: string;
}

export interface ExportVoucherStockLineInput {
  itemName: string;
  quantity: string;
  billedQuantity?: string | null;
  alternateQty?: string | null;
  unitSymbol: string;
  alternateUnit?: string | null;
  rate: string;
  amount: string;
  godownName?: string | null;
  batchName?: string | null;
  hsnCode?: string | null;
  gstRate?: string | null;
  isDeemedPositive?: boolean | null;
}

export interface ExportVoucherWritebackInput {
  targetCompanyName: string;
  coridawnId: string;
  tallyGuid?: string | null;
  action: TallyWritebackAction;
  date: string;
  voucherTypeName: string;
  voucherNumber: string;
  partyLedgerName?: string | null;
  narration?: string | null;
  ledgerEntries: ExportVoucherLineInput[];
  stockEntries?: ExportVoucherStockLineInput[];
}

export function buildVoucherWritebackXml(input: ExportVoucherWritebackInput): {
  remoteId: string;
  xml: string;
} {
  if (input.ledgerEntries.length < 2 && input.action !== "Cancel") {
    throw new Error("Voucher export requires at least two ledger entries.");
  }

  let totalDr = new Decimal(0);
  let totalCr = new Decimal(0);
  const entriesXml = input.ledgerEntries
    .map((line) => {
      const dr = new Decimal(line.debit || "0");
      const cr = new Decimal(line.credit || "0");
      totalDr = totalDr.plus(dr);
      totalCr = totalCr.plus(cr);
      const isDeemedPositive = dr.greaterThan(0);
      // Tally XML: negative amount = Debit (ISDEEMEDPOSITIVE=Yes), positive = Credit (No)
      const signed = isDeemedPositive ? dr.negated() : cr;
      return [
        `          <ALLLEDGERENTRIES.LIST>`,
        `            <LEDGERNAME>${escapeTallyXml(line.ledgerName)}</LEDGERNAME>`,
        `            <ISDEEMEDPOSITIVE>${isDeemedPositive ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`,
        `            <AMOUNT>${signed.toFixed(2)}</AMOUNT>`,
        `          </ALLLEDGERENTRIES.LIST>`,
      ].join("\n");
    })
    .join("\n");

  if (!totalDr.minus(totalCr).abs().isZero() && input.action !== "Cancel") {
    throw new Error(
      `Cannot export unbalanced voucher (${totalDr.toFixed(2)} Dr vs ${totalCr.toFixed(2)} Cr).`,
    );
  }

  const vTypeLow = input.voucherTypeName.trim().toLowerCase();
  const defaultInward =
    vTypeLow.includes("purchase") ||
    vTypeLow.includes("credit note") ||
    vTypeLow.includes("receipt note");

  const inventoryXml = (input.stockEntries ?? [])
    .map((sLine) => {
      const qtyDec = new Decimal(sLine.quantity || "0").abs();
      const billedDec = sLine.billedQuantity
        ? new Decimal(sLine.billedQuantity).abs()
        : qtyDec;
      const rateDec = new Decimal(sLine.rate || "0").abs();
      const amtDec = new Decimal(sLine.amount || "0").abs();
      const isDeemedPos =
        typeof sLine.isDeemedPositive === "boolean"
          ? sLine.isDeemedPositive
          : defaultInward;
      const signedAmt = isDeemedPos ? amtDec.negated() : amtDec;
      const actualQtyStr =
        formatDualQty(
          qtyDec.toString(),
          sLine.unitSymbol,
          sLine.alternateQty,
          sLine.alternateUnit,
        ) ?? `${qtyDec.toString()} ${sLine.unitSymbol}`;
      const billedQtyStr =
        formatDualQty(
          billedDec.toString(),
          sLine.unitSymbol,
          sLine.alternateQty,
          sLine.alternateUnit,
        ) ?? `${billedDec.toString()} ${sLine.unitSymbol}`;
      const gstDec =
        sLine.gstRate !== undefined &&
        sLine.gstRate !== null &&
        sLine.gstRate !== ""
          ? new Decimal(sLine.gstRate)
          : null;
      const halfRate = gstDec ? gstDec.div(2).toFixed(2) : null;

      return [
        `          <ALLINVENTORYENTRIES.LIST>`,
        `            <STOCKITEMNAME>${escapeTallyXml(sLine.itemName)}</STOCKITEMNAME>`,
        `            <ISDEEMEDPOSITIVE>${isDeemedPos ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`,
        `            <RATE>${rateDec.toFixed(2)}/${escapeTallyXml(sLine.unitSymbol)}</RATE>`,
        `            <AMOUNT>${signedAmt.toFixed(2)}</AMOUNT>`,
        `            <ACTUALQTY>${escapeTallyXml(actualQtyStr)}</ACTUALQTY>`,
        `            <BILLEDQTY>${escapeTallyXml(billedQtyStr)}</BILLEDQTY>`,
        sLine.hsnCode
          ? `            <HSNDETAILS.LIST><HSNCODE>${escapeTallyXml(sLine.hsnCode)}</HSNCODE></HSNDETAILS.LIST>`
          : "",
        gstDec
          ? [
              `            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATE>${halfRate}</GSTRATE></RATEDETAILS.LIST>`,
              `            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>SGST/UTGST</GSTRATEDUTYHEAD><GSTRATE>${halfRate}</GSTRATE></RATEDETAILS.LIST>`,
              `            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATE>${gstDec.toFixed(2)}</GSTRATE></RATEDETAILS.LIST>`,
            ].join("\n")
          : "",
        sLine.godownName || sLine.batchName
          ? [
              `            <BATCHALLOCATIONS.LIST>`,
              sLine.godownName
                ? `              <GODOWNNAME>${escapeTallyXml(sLine.godownName)}</GODOWNNAME>`
                : "",
              sLine.batchName
                ? `              <BATCHNAME>${escapeTallyXml(sLine.batchName)}</BATCHNAME>`
                : "",
              `              <ACTUALQTY>${escapeTallyXml(actualQtyStr)}</ACTUALQTY>`,
              `              <BILLEDQTY>${escapeTallyXml(billedQtyStr)}</BILLEDQTY>`,
              `              <AMOUNT>${signedAmt.toFixed(2)}</AMOUNT>`,
              `            </BATCHALLOCATIONS.LIST>`,
            ]
              .filter(Boolean)
              .join("\n")
          : "",
        `          </ALLINVENTORYENTRIES.LIST>`,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const remoteId = buildCoridawnRemoteId(input.coridawnId);
  const tallyDate = toTallyDateYyyymmdd(input.date);

  const xml = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<ENVELOPE>`,
    `  <HEADER><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE><ID>Vouchers</ID></HEADER>`,
    `  <BODY>`,
    `    <DESC><STATICVARIABLES><SVCURRENTCOMPANY>${escapeTallyXml(input.targetCompanyName)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC>`,
    `    <DATA>`,
    `      <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
    `        <VOUCHER REMOTEID="${escapeTallyXml(remoteId)}" VCHTYPE="${escapeTallyXml(input.voucherTypeName)}" ACTION="${input.action}">`,
    input.tallyGuid
      ? `          <GUID>${escapeTallyXml(input.tallyGuid)}</GUID>`
      : "",
    `          <REMOTEID>${escapeTallyXml(remoteId)}</REMOTEID>`,
    `          <DATE>${tallyDate}</DATE>`,
    `          <VOUCHERTYPENAME>${escapeTallyXml(input.voucherTypeName)}</VOUCHERTYPENAME>`,
    `          <VOUCHERNUMBER>${escapeTallyXml(input.voucherNumber)}</VOUCHERNUMBER>`,
    input.action === "Cancel" ? `          <ISCANCELLED>Yes</ISCANCELLED>` : "",
    input.partyLedgerName
      ? `          <PARTYLEDGERNAME>${escapeTallyXml(input.partyLedgerName)}</PARTYLEDGERNAME>`
      : "",
    input.narration
      ? `          <NARRATION>${escapeTallyXml(input.narration)}</NARRATION>`
      : "",
    entriesXml,
    inventoryXml,
    `        </VOUCHER>`,
    `      </TALLYMESSAGE>`,
    `    </DATA>`,
    `  </BODY>`,
    `</ENVELOPE>`,
  ]
    .filter(Boolean)
    .join("\n");

  assertOutboundWritebackCompanySafe(xml, input.targetCompanyName);
  return { remoteId, xml };
}
