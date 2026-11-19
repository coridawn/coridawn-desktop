import { describe, expect, it } from "vitest";
import {
  BusyBackupImporter,
  ExcelCsvImporter,
  TallyXmlImporter,
  detectAccountingImporter,
  exportVouchersToTallyXml,
  getImportTemplateCsv,
  sanitizeImportedCell,
  type VoucherRecord,
} from "../index";

describe("packages/importers", () => {
  it("parses Tally XML masters & vouchers and round-trips DayBook XML export", () => {
    const exportedXml = exportVouchersToTallyXml({
      companyName: "Shree Traders Pvt Ltd",
      vouchers: [
        {
          voucherNumber: "INV/26-27/001",
          voucherType: "sales",
          date: "2026-11-16",
          narration: "Invoice against PO-44",
          partyName: "Apex Distributors",
          partyGstin: "27AABCA1234F1Z5",
          placeOfSupply: "Maharashtra",
          lines: [
            {
              accountName: "Apex Distributors",
              debit: "1180.00",
              credit: "0.00",
            },
            { accountName: "Sales A/c", debit: "0.00", credit: "1000.00" },
            { accountName: "Output CGST", debit: "0.00", credit: "90.00" },
            { accountName: "Output SGST", debit: "0.00", credit: "90.00" },
          ],
        },
      ],
    });

    const detected = detectAccountingImporter({
      content: exportedXml,
      filename: "daybook.xml",
    });
    expect(detected?.id).toBe("tally_xml");

    const parsed = new TallyXmlImporter().parse({
      content: exportedXml,
      filename: "daybook.xml",
    });
    expect(parsed.counts.voucher).toBe(1);
    const vch = parsed.entities[0]!.records[0]!.payload as VoucherRecord;
    expect(vch.number).toBe("INV/26-27/001");
    expect(vch.date).toBe("2026-11-16");
    expect(vch.totalAmount).toBe("1180.00");
    expect(vch.ledgerEntries).toHaveLength(4);
  });

  it("parses BUSY JSON company backup and blocks raw binary backup files", () => {
    const busyJson = JSON.stringify({
      company: {
        legalName: "Busy Electronics Ltd",
        fyStart: "2026-04-01",
        booksBeginDate: "2026-04-01",
      },
      groups: [{ name: "Trade Debtors", parent: "Debtors" }],
      accounts: [
        {
          name: "Metro Retail",
          parent: "Debtors",
          openingBalance: "5000.00",
          openingDrCr: "Dr",
        },
      ],
      items: [
        {
          name: "UPS 600VA",
          unit: "NOS",
          hsnSac: "85044090",
          gstRate: "18",
        },
      ],
    });

    const importer = new BusyBackupImporter();
    expect(
      importer.canHandle({ content: busyJson, filename: "busy-backup.json" }),
    ).toBe(true);
    const result = importer.parse({
      content: busyJson,
      filename: "busy-backup.json",
    });
    expect(result.companyName).toBe("Busy Electronics Ltd");
    expect(result.counts.account).toBe(1);
    expect(result.counts.stock_item).toBe(1);

    expect(() =>
      detectAccountingImporter({ content: "BINARY", filename: "company.900" }),
    ).toThrow(/Binary backups \(\.900\)/i);
  });

  it("parses Vyapar/Busy CSV columns with formula-injection protection and generates downloadable templates", () => {
    expect(sanitizeImportedCell('=CMD("calc")')).toBe('CMD("calc")');
    expect(sanitizeImportedCell("-1450.50")).toBe("-1450.50");

    const partiesCsv = [
      "Customer Name,Account Group,GST No,Opening Bal,Type",
      "=Kiran Traders,Sundry Debtors,27AABCK1111A1Z1,12500.50,Dr",
      "Surya Packaging,Sundry Creditors,INVALIDGST,8400,Cr",
    ].join("\n");

    const csvImporter = new ExcelCsvImporter();
    const res = csvImporter.parse({
      content: partiesCsv,
      filename: "vyapar-parties.csv",
    });

    expect(res.counts.parties).toBe(2);
    expect(res.entities[0]).toMatchObject({
      kind: "parties",
      name: "Kiran Traders",
      gstin: "27AABCK1111A1Z1",
      openingBalance: "12500.50",
      drCr: "Dr",
    });
    expect(res.warnings[0]).toContain("INVALIDGST");

    const tpl = getImportTemplateCsv("items");
    expect(tpl.filename).toBe("indisoftpro-items-template.csv");
    const tplParsed = csvImporter.parse({
      content: tpl.csv,
      filename: tpl.filename,
    });
    expect(tplParsed.counts.items).toBe(2);
  });
});
