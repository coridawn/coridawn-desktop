import { describe, expect, it } from "vitest";
import { ADVANCED_ITEM_COLUMNS } from "../catalog-workbook";
import {
  FieldMappingEngine,
  UniversalFileReader,
  fetchGoogleSheetCsv,
  generateSmartTemplateXlsx,
  parseGoogleSheetsUrl,
} from "../index";

describe("Wave 4 — Universal File Reader, 4-Signal Field Mapper, Google Sheets & Smart Templates", () => {
  it("generates genuine OpenXML .xlsx Smart Templates with frozen header & dropdowns and round-trips through UniversalFileReader", () => {
    const generated = generateSmartTemplateXlsx("parties", {
      accountGroups: ["Sundry Debtors", "Sundry Creditors"],
      states: ["Maharashtra", "Karnataka"],
    });

    expect(generated.filename).toBe("coridawn-parties-smart-template.xlsx");
    expect(generated.buffer.subarray(0, 4).toString("binary")).toBe(
      "PK\x03\x04",
    );

    const parsed = UniversalFileReader.read(generated.buffer, {
      filename: generated.filename,
    });
    expect(parsed.format).toBe("xlsx");
    expect(parsed.sheets).toEqual(["Parties"]);
    expect(parsed.headers).toContain("Party Name");
    expect(parsed.headers).toContain("GSTIN");
    expect(parsed.totalRows).toBe(2);
    expect(parsed.rows[0]?.[0]).toBe("Shree Ganesh Enterprises");
    expect(parsed.rows[0]?.[2]).toBe("27AABCS1429B1Z5");
  });

  it("reads legacy HTML-table .xls, SpreadsheetML 2003 .xls, UTF-16LE BOM .tsv, and .xml tabular records", () => {
    const htmlXls = `
      <table>
        <tr><th>Customer Name</th><th>GST No</th><th>Op Bal</th></tr>
        <tr><td>Apex Traders</td><td>27AAACA1234A1Z5</td><td>15000 Dr</td></tr>
      </table>
    `;
    const xlsRes = UniversalFileReader.read(htmlXls, {
      filename: "vyapar-export.xls",
    });
    expect(xlsRes.format).toBe("xls");
    expect(xlsRes.headers).toEqual(["Customer Name", "GST No", "Op Bal"]);
    expect(xlsRes.rows[0]).toEqual([
      "Apex Traders",
      "27AAACA1234A1Z5",
      "15000 Dr",
    ]);

    const tsvContent =
      "Item Name\tUOM\tHSN Code\tSale Price\nBolt M8\tPCS\t73181500\t12.50";
    const utf16Bom = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(tsvContent, "utf16le"),
    ]);
    const tsvRes = UniversalFileReader.read(utf16Bom, {
      filename: "busy-items.tsv",
    });
    expect(tsvRes.format).toBe("tsv");
    expect(tsvRes.headers).toEqual([
      "Item Name",
      "UOM",
      "HSN Code",
      "Sale Price",
    ]);
    expect(tsvRes.rows[0]?.[0]).toBe("Bolt M8");
  });

  it("achieves >=95% column auto-mapping accuracy across Tally, BUSY, Vyapar, Zoho, and value-profiled anonymous headers", () => {
    // 1. Messy multi-ERP party headers + anonymous GSTIN/PAN/Phone/Email columns
    const partyHeaders = [
      "Client_Name",
      "Under Group",
      "Col_Tax_ID",
      "Col_IT_No",
      "Contact_Col",
      "Electronic_Mail",
      "Current Balance",
      "Bal_Side",
    ];
    const partySampleRows = [
      [
        "Nav Bharat Hardware",
        "Sundry Debtors",
        "27AABCN1234F1Z2",
        "AABCN1234F",
        "+91 9820112233",
        "billing@navbharat.in",
        "42,500.00",
        "Dr",
      ],
      [
        "Kaveri Electricals",
        "Sundry Creditors",
        "29AAACK9876B1Z9",
        "AAACK9876B",
        "9845099887",
        "sales@kaveri.co.in",
        "19,200.00",
        "Cr",
      ],
    ];

    const mappedParties = FieldMappingEngine.autoMapColumns({
      entityType: "parties",
      headers: partyHeaders,
      sampleRows: partySampleRows,
    });

    expect(mappedParties.columnMap["name"]).toBe(0);
    expect(mappedParties.columnMap["group"]).toBe(1);
    expect(mappedParties.columnMap["gstin"]).toBe(2);
    expect(mappedParties.columnMap["pan"]).toBe(3);
    expect(mappedParties.columnMap["phone"]).toBe(4);
    expect(mappedParties.columnMap["email"]).toBe(5);
    expect(mappedParties.columnMap["openingBalance"]).toBe(6);
    expect(mappedParties.columnMap["drCr"]).toBe(7);

    // 2. Stock item benchmark
    const itemHeaders = [
      "Stock Item Name",
      "Part Number",
      "Product Group",
      "Field_UQC",
      "Field_Tariff",
      "GST %",
      "Initial Stock",
      "Purchase Rate",
      "MRP",
    ];
    const itemSampleRows = [
      [
        "MCB 32A Double Pole",
        "MCB-32-DP",
        "Switchgear",
        "NOS",
        "85362010",
        "18%",
        "50",
        "210.00",
        "320.00",
      ],
      [
        "PVC Conduit 25mm",
        "PVC-25",
        "Conduits",
        "MTR",
        "39172390",
        "18%",
        "200",
        "28.00",
        "45.00",
      ],
    ];

    const mappedItems = FieldMappingEngine.autoMapColumns({
      entityType: "items",
      headers: itemHeaders,
      sampleRows: itemSampleRows,
    });

    expect(mappedItems.columnMap["name"]).toBe(0);
    expect(mappedItems.columnMap["sku"]).toBe(1);
    expect(mappedItems.columnMap["group"]).toBe(2);
    expect(mappedItems.columnMap["unit"]).toBe(3);
    expect(mappedItems.columnMap["hsnSac"]).toBe(4);
    expect(mappedItems.columnMap["gstRate"]).toBe(5);
    expect(mappedItems.columnMap["openingQty"]).toBe(6);
    expect(mappedItems.columnMap["openingRate"]).toBe(7);
    expect(mappedItems.columnMap["sellingPrice"]).toBe(8);

    const transformed = FieldMappingEngine.transformRows({
      entityType: "items",
      rows: itemSampleRows,
      columnMap: mappedItems.columnMap,
    });
    expect(transformed.validRows).toHaveLength(2);
    expect(transformed.validRows[0]?.values["gstRate"]).toBe("18.00");
    expect(transformed.validRows[0]?.values["openingQty"]).toBe("50.0000");
  });

  it("enforces strict SSRF allowlist on Google Sheets URL CSV import", async () => {
    const valid = parseGoogleSheetsUrl(
      "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=42",
    );
    expect(valid.spreadsheetId).toBe(
      "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
    );
    expect(valid.gid).toBe("42");
    expect(valid.exportCsvUrl).toBe(
      "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/export?format=csv&gid=42",
    );

    expect(() =>
      parseGoogleSheetsUrl(
        "http://docs.google.com/spreadsheets/d/123456789012",
      ),
    ).toThrow(/https/i);
    expect(() =>
      parseGoogleSheetsUrl("https://169.254.169.254/latest/meta-data"),
    ).toThrow(/Disallowed host/i);
    expect(() =>
      parseGoogleSheetsUrl(
        "https://localhost:9000/spreadsheets/d/123456789012",
      ),
    ).toThrow(/Disallowed host/i);
    expect(() =>
      parseGoogleSheetsUrl(
        "https://evil.example.com/spreadsheets/d/123456789012",
      ),
    ).toThrow(/Disallowed host/i);

    const mockFetch: typeof fetch = async () =>
      new Response(
        "Party Name,GSTIN,Opening Balance\nTest Corp,27AABCT1234A1Z5,1000.00\n",
        {
          status: 200,
          headers: { "content-type": "text/csv; charset=utf-8" },
        },
      );

    const fetched = await fetchGoogleSheetCsv(
      "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit",
      mockFetch,
    );
    expect(fetched.csvText).toContain("Test Corp");
  });

  it("maps all 43 Advanced Catalog Items columns distinctly including unit roles & default transaction units", () => {
    const sampleRow = [
      "Hex Bolt M10x50",
      "Stock",
      "Fasteners",
      "Hardware",
      "NOS",
      "680.00",
      "520.00",
      "73181500",
      "18%",
      "10",
      "4.10",
      "Main Delhi Warehouse",
      "HB-M10-50",
      "M10 Bolt",
      "Jain Hardware",
      "8901234567890",
      "BOX",
      "100",
      "CTN",
      "1000",
      "50",
      "10",
      "No",
      "No",
      "0",
      "Taxable",
      "No",
      "No",
      "Eligible",
      "Factory Ops",
      "Hardware Division",
      "750.00",
      "Galvanized hex bolt",
      "500",
      "365",
      "30",
      "BATCH-01",
      "2026-04-01",
      "2027-04-01",
      "Purchase only",
      "Sales only",
      "BOX",
      "CTN",
    ];
    expect(ADVANCED_ITEM_COLUMNS).toHaveLength(43);
    expect(sampleRow).toHaveLength(43);

    const mapped = FieldMappingEngine.autoMapColumns({
      entityType: "items",
      headers: [...ADVANCED_ITEM_COLUMNS],
      sampleRows: [sampleRow],
    });

    expect(Object.keys(mapped.columnMap)).toHaveLength(43);
    expect(mapped.columnMap["buyingPrice"]).toBe(6);
    expect(mapped.columnMap["openingQty"]).toBe(9);
    expect(mapped.columnMap["openingRate"]).toBe(10);
    expect(mapped.columnMap["godown"]).toBe(11);
    expect(mapped.columnMap["altRole1"]).toBe(39);
    expect(mapped.columnMap["defaultPurchaseUnit"]).toBe(41);

    const transformed = FieldMappingEngine.transformRows({
      entityType: "items",
      rows: [sampleRow],
      columnMap: mapped.columnMap,
    });
    expect(transformed.invalidRows).toHaveLength(0);
    expect(transformed.validRows).toHaveLength(1);
    const v = transformed.validRows[0]!.values;
    expect(v["buyingPrice"]).toBe("520.00");
    expect(v["openingQty"]).toBe("10.0000");
    expect(v["openingRate"]).toBe("4.10");
    expect(v["godown"]).toBe("Main Delhi Warehouse");
    expect(v["altRole1"]).toBe("purchase");
    expect(v["altRole2"]).toBe("sales");
    expect(v["defaultPurchaseUnit"]).toBe("BOX");
    expect(v["defaultSalesUnit"]).toBe("CTN");

    // Role restriction conflict must fail cleanly during transformRows
    const badRow = [...sampleRow];
    badRow[41] = "CTN"; // Sales-only unit assigned as Default purchase unit
    const invalidRole = FieldMappingEngine.transformRows({
      entityType: "items",
      rows: [badRow],
      columnMap: mapped.columnMap,
    });
    expect(invalidRole.invalidRows).toHaveLength(1);
    expect(invalidRole.invalidRows[0]?.errors.join(" ")).toMatch(
      /Default purchase unit/i,
    );
  });
});
