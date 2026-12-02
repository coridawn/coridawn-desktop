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
}

export function buildStockItemWritebackXml(
  input: ExportStockItemWritebackInput,
): { remoteId: string; xml: string } {
  const remoteId = buildCoridawnRemoteId(input.coridawnId);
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
    input.hsnCode
      ? `          <HSNCODE>${escapeTallyXml(input.hsnCode)}</HSNCODE>`
      : "",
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
