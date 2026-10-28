import { describe, expect, it } from "vitest";
import { parseXml, nodeToJson } from "../migration/xml";
import { detectEntity, extractEntity, resolveEntity } from "../migration/tally";
import {
  parseNumber,
  parseQuantity,
  parseRate,
  parseTallyDate,
  predefinedGroup,
  isPartnerGroup,
} from "../migration/types";
import type { LedgerRecord, StockItemRecord, VoucherRecord } from "../migration/types";
import { EXPECTED, SAMPLE_COLLECTIONS } from "./fixtures/tally-sample";

function collection(entity: string) {
  const found = SAMPLE_COLLECTIONS.find((c) => c.entity === entity);
  if (!found) throw new Error(`No fixture for ${entity}`);
  return found;
}

describe("XML parser", () => {
  it("parses element names containing dots and preserves attributes", () => {
    const root = parseXml(
      `<ENVELOPE><DATA><VOUCHER NAME="A"><LEDGERENTRIES.LIST><AMOUNT>10.00</AMOUNT></LEDGERENTRIES.LIST></VOUCHER></DATA></ENVELOPE>`
    );
    expect(root.name).toBe("ENVELOPE");
    const voucher = root.children[0]!.children[0]!;
    expect(voucher.attrs["name"]).toBe("A");
    expect(voucher.children[0]!.name).toBe("LEDGERENTRIES.LIST");
    expect(voucher.children[0]!.children[0]!.text.trim()).toBe("10.00");
  });

  it("decodes entities, CDATA and character references", () => {
    const root = parseXml(
      `<ROOT><A>Duties &amp; Taxes</A><B><![CDATA[Rate < 5 & cheap]]></B><C>&#8377;1,00,000</C></ROOT>`
    );
    expect(root.children[0]!.text).toBe("Duties & Taxes");
    expect(root.children[1]!.text).toBe("Rate < 5 & cheap");
    expect(root.children[2]!.text).toBe("₹1,00,000");
  });

  it("rejects malformed XML instead of partially interpreting it", () => {
    expect(() => parseXml("<A><B></A>")).toThrow(/Mismatched closing tag/);
    expect(() => parseXml("<A>")).toThrow(/Unclosed tag/);
    expect(() => parseXml("")).toThrow(/No root element/);
  });

  it("retains unmapped fields through nodeToJson", () => {
    const root = parseXml(`<LEDGER NAME="X"><VCHKEY>secret-ish</VCHKEY><AMOUNT>5</AMOUNT></LEDGER>`);
    const json = nodeToJson(root) as Record<string, unknown>;
    expect(json["VCHKEY"]).toBe("secret-ish");
    expect(json["AMOUNT"]).toBe("5");
  });
});

describe("number and date normalisation", () => {
  it("parses Tally money formats without floating point", () => {
    expect(parseNumber("1,23,456.78")).toBe("123456.78");
    expect(parseNumber("₹ 1,00,000")).toBe("100000.00");
    expect(parseNumber("(500.50)")).toBe("-500.50");
    expect(parseNumber("500.50 Dr")).toBe("500.50");
    expect(parseNumber("−250.25")).toBe("-250.25");
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("not a number")).toBeNull();
  });

  it("parses quantities with their unit symbol", () => {
    expect(parseQuantity("10 nos")).toEqual({ quantity: "10.0000", unit: "nos" });
    expect(parseQuantity("1.50 Kg")).toEqual({ quantity: "1.5000", unit: "Kg" });
    expect(parseQuantity("")).toBeNull();
  });

  it("parses rates written as amount/unit", () => {
    expect(parseRate("15000.00/nos")).toBe("15000.00");
    expect(parseRate("80")).toBe("80.00");
  });

  it("parses every Tally date format to ISO", () => {
    expect(parseTallyDate("20260401")).toBe("2026-04-01");
    expect(parseTallyDate("1-4-2026")).toBe("2026-04-01");
    expect(parseTallyDate("31-Mar-2026")).toBe("2026-03-31");
    expect(parseTallyDate("2026-04-01")).toBe("2026-04-01");
    expect(parseTallyDate("31-2-2026")).toBeNull();
    expect(parseTallyDate("")).toBeNull();
  });

  it("maps the 28 predefined Tally groups and partner groups", () => {
    expect(predefinedGroup("Current Assets")?.nature).toBe("asset");
    expect(predefinedGroup("sundry debtors")?.normalBalance).toBe("Dr");
    expect(predefinedGroup("Duties & Taxes")?.nature).toBe("liability");
    expect(predefinedGroup("A Group I Invented")).toBeUndefined();
    expect(isPartnerGroup("Sundry Debtors")).toBe("debtor");
    expect(isPartnerGroup("Sundry Creditors")).toBe("creditor");
    expect(isPartnerGroup("Bank Accounts")).toBeNull();
  });
});

describe("entity detection and mapping", () => {
  it("resolves a collection hint from the bridge", () => {
    expect(resolveEntity("List of Ledgers")).toBe("account");
    expect(resolveEntity("list of stock items")).toBe("stock_item");
    expect(resolveEntity("Day Book")).toBe("voucher");
    expect(resolveEntity("List of Things")).toBeNull();
  });

  it("detects every entity from the XML alone", () => {
    for (const fixture of SAMPLE_COLLECTIONS) {
      const root = parseXml(fixture.xml);
      expect(detectEntity(root), fixture.entity).toBe(fixture.entity);
    }
  });

  it("extracts the documented record counts", () => {
    const counts: Record<string, number> = {
      account_group: EXPECTED.groups,
      account: EXPECTED.ledgers,
      unit: EXPECTED.units,
      currency: EXPECTED.currencies,
      stock_group: EXPECTED.stockGroups,
      stock_category: EXPECTED.stockCategories,
      godown: EXPECTED.godowns,
      cost_centre: EXPECTED.costCentres,
      voucher_type: EXPECTED.voucherTypes,
      stock_item: EXPECTED.stockItems,
      voucher: EXPECTED.vouchers,
    };

    for (const fixture of SAMPLE_COLLECTIONS) {
      const extracted = extractEntity(parseXml(fixture.xml), fixture.entity as never);
      expect(extracted.records.length, fixture.entity).toBe(counts[fixture.entity]);
      for (const record of extracted.records) {
        expect(record.sourceKey, fixture.entity).toBeTruthy();
        expect(record.payload.raw, `${fixture.entity} keeps its raw payload`).toBeTruthy();
      }
    }
  });

  it("maps a ledger with party, GST, bank and bill-wise fields", () => {
    const extracted = extractEntity(parseXml(collection("account").xml), "account");
    const alpha = extracted.records.find((r) => r.sourceName === "Alpha Traders")!
      .payload as LedgerRecord;

    expect(alpha.parent).toBe("Sundry Debtors");
    expect(alpha.openingBalance).toBe("12500.00");
    expect(alpha.closingBalance).toBe("12500.00");
    expect(alpha.gstin).toBe("27AAPFU0939F1ZV");
    expect(alpha.stateName).toBe("Maharashtra");
    expect(alpha.billWiseEnabled).toBe(true);
    expect(alpha.creditPeriodDays).toBe(30);
    expect(alpha.addresses?.join(", ")).toBe("12, MIDC Road, Andheri East, Mumbai");
    expect(alpha.email).toBe("accounts@alphatraders.example");
    expect(alpha.contactPerson).toBe("R. Mehta");
    expect(alpha.openingBills?.[0]?.name).toBe("INV-2025-014");
    expect(alpha.openingBills?.[0]?.amount).toBe("12500.00");

    const bank = extracted.records.find((r) => r.sourceName === "HDFC Bank")!.payload as LedgerRecord;
    expect(bank.bankName).toBe("HDFC Bank");
    expect(bank.bankAccountNumber).toBe("50100012345678");
    expect(bank.bankIfsc).toBe("HDFC0000123");
    expect(bank.bankBranch).toBe("Andheri West");

    const beta = extracted.records.find((r) => r.sourceName === "Beta Supplies")!.payload as LedgerRecord;
    expect(beta.openingBalance).toBe("-8400.00");
  });

  it("maps stock items with GST, unit and opening stock", () => {
    const extracted = extractEntity(parseXml(collection("stock_item").xml), "stock_item");
    const bulb = extracted.records.find((r) => r.sourceName === "LED Bulb 9W")!.payload as StockItemRecord;

    expect(bulb.parent).toBe("Electronics");
    expect(bulb.baseUnit).toBe("Nos");
    expect(bulb.hsnSac).toBe("8539");
    expect(bulb.gstRate).toBe("18.00");
    expect(bulb.openingQuantity).toBe("100.0000");
    expect(bulb.openingRate).toBe("80.00");
    expect(bulb.openingValue).toBe("8000.00");
    expect(bulb.reorderLevel).toBe("20.0000");
    expect(bulb.standardSellingPrice).toBe("115.00");
  });

  it("normalises credit-side amounts so Dr and Cr totals are additive", () => {
    const extracted = extractEntity(parseXml(collection("voucher").xml), "voucher");
    const sale = extracted.records.find((r) => r.sourceName?.includes("SL/0001"))!
      .payload as VoucherRecord;

    expect(sale.date).toBe("2026-04-05");
    expect(sale.typeName).toBe("Sales");
    expect(sale.isInvoice).toBe(true);
    expect(sale.ledgerEntries).toHaveLength(4);
    for (const entry of sale.ledgerEntries) {
      expect(entry.amount.startsWith("-"), entry.ledger).toBe(false);
    }

    const debit = sale.ledgerEntries
      .filter((e) => e.isDeemedPositive)
      .reduce((sum, e) => sum + Number(e.amount), 0);
    const credit = sale.ledgerEntries
      .filter((e) => !e.isDeemedPositive)
      .reduce((sum, e) => sum + Number(e.amount), 0);
    expect(debit).toBe(1180);
    expect(credit).toBe(1180);

    expect(sale.stockEntries).toHaveLength(1);
    const line = sale.stockEntries[0]!;
    expect(line.item).toBe("LED Bulb 9W");
    expect(line.quantity).toBe("10.0000");
    expect(line.rate).toBe("100.00");
    expect(line.amount).toBe("1000.00");
    expect(line.godown).toBe("Main Location");
    expect(line.hsnSac).toBe("8539");
    expect(line.gstRate).toBe("18.00");
  });

  it("keeps cancelled vouchers, flagged, rather than dropping them", () => {
    const extracted = extractEntity(parseXml(collection("voucher").xml), "voucher");
    const cancelled = extracted.records.find((r) => r.sourceName?.includes("SL/0002"))!
      .payload as VoucherRecord;
    expect(cancelled.isCancelled).toBe(true);
  });

  it("computes source control totals from every extracted voucher", () => {
    const extracted = extractEntity(parseXml(collection("voucher").xml), "voucher");
    expect(extracted.totals.records).toBe(EXPECTED.vouchers);
    expect(extracted.totals.stockLines).toBe(EXPECTED.stockLines);
    // The two malformed fixtures are still extracted here; the importer is what
    // quarantines them. Dr 3746.00 vs Cr 3736.00 is exactly the 110.00 gap that
    // makes the unbalanced voucher detectable.
    expect(extracted.totals.debit).toBe("3746.00");
    expect(extracted.totals.credit).toBe("3736.00");
  });

  it("derives a stable source key when Tally sends no GUID", () => {
    const extracted = extractEntity(parseXml(collection("unit").xml), "unit");
    const nos = extracted.records.find((r) => r.sourceName === "Nos")!;
    expect(nos.sourceKey).toBe("unit:nos");
  });
});
