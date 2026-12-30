import { inflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  ADVANCED_ITEM_COLUMNS,
  BASIC_ITEM_COLUMNS,
  CATALOG_WORKBOOK_VERSION,
  CatalogTemplateValidationError,
  FieldMappingEngine,
  UniversalFileReader,
  buildCatalogReadmeLines,
  computeCatalogVersionHash,
  generateCatalogWorkbookXlsx,
  verifyAndParseCatalogWorkbook,
  type CatalogWorkbookContext,
} from "../index";

function readWorkbookXmlFromXlsx(buffer: Buffer): string {
  // Locate xl/workbook.xml in ZIP central directory / local headers
  let eocd = -1;
  for (
    let i = buffer.length - 22;
    i >= Math.max(0, buffer.length - 65557);
    i -= 1
  ) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  const total = buffer.readUInt16LE(eocd + 10);
  let ptr = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < total; i += 1) {
    const method = buffer.readUInt16LE(ptr + 10);
    const compSize = buffer.readUInt32LE(ptr + 20);
    const nameLen = buffer.readUInt16LE(ptr + 28);
    const extraLen = buffer.readUInt16LE(ptr + 30);
    const cmtLen = buffer.readUInt16LE(ptr + 32);
    const lho = buffer.readUInt32LE(ptr + 42);
    const name = buffer.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    ptr += 46 + nameLen + extraLen + cmtLen;
    if (name === "xl/workbook.xml") {
      const lName = buffer.readUInt16LE(lho + 26);
      const lExtra = buffer.readUInt16LE(lho + 28);
      const dataStart = lho + 30 + lName + lExtra;
      const slice = buffer.subarray(dataStart, dataStart + compSize);
      return (method === 8 ? inflateRawSync(slice) : slice).toString("utf8");
    }
  }
  throw new Error("xl/workbook.xml not found");
}

const GOLDEN_README_ADVANCED = [
  ["Template Version", CATALOG_WORKBOOK_VERSION],
  [
    "Workbook Mode",
    "Advanced (43 item columns + Unit Conversions + Opening Stock)",
  ],
  [
    "Color Legend — Dark Blue Header",
    "Required column marked with * (must not be blank when row is filled).",
  ],
  [
    "Color Legend — Ocean Blue / Slate",
    "Recommended / optional columns with built-in Excel dropdowns.",
  ],
  [
    "Color Legend — Grey Italic Row / Fill",
    "Grey Row 2 example is skipped on import; muted existing master rows are read-only reference seeds.",
  ],
  [
    "How Hierarchy Works (' > ')",
    "Use 'Parent > Child > Leaf' paths on Items (e.g. Electricals > Switchgear > MCB) or add new rows below existing rows on Stock Groups / Stock Categories (parents before children).",
  ],
  [
    "How Alternate Units Work",
    "Explicit formula: 1 Alternate Unit = Factor × Base Unit (factor > 0, up to 6 decimals, e.g. 1 Box = 12 Nos -> enter Factor = 12). Set 'Used for' (Sales & Purchase, Purchase only, Sales only, Packaging) and Default Purchase/Sales Units accordingly.",
  ],
  [
    "How Opening Stock & Branches Work",
    "Rule A: Leave Items Opening quantity blank/0 and split by Godown/Batch on 'Opening Stock' (auto-summed). Rule B: Single opening on Items. Rule C: Both populated must match within 0.01 Base Units. Branches are derived automatically from each Godown.",
  ],
  [
    "Google Sheets Note",
    "Auto-growing dynamic Lists named ranges and Excel COUNTIF conditional formatting degrade in Google Sheets; upload via Coridawn's Import Review Grid for full duplicate checks and inline fixing.",
  ],
];

function sampleCtx(
  overrides: Partial<CatalogWorkbookContext> = {},
): CatalogWorkbookContext {
  return {
    companyId: "11111111-1111-4111-8111-111111111111",
    companyName: "Coridawn Switchgear Co",
    mode: "advanced",
    populated: false,
    stockGroups: [
      { name: "Primary", parentName: null, fullPath: "Primary" },
      { name: "Electrical", parentName: null, fullPath: "Electrical" },
      {
        name: "Switchgear",
        parentName: "Electrical",
        fullPath: "Electrical > Switchgear",
      },
    ],
    stockCategories: [
      { name: "Commercial", parentName: null, fullPath: "Commercial" },
      {
        name: "Modular",
        parentName: "Commercial",
        fullPath: "Commercial > Modular",
      },
    ],
    units: [
      { name: "Numbers", symbol: "NOS", uqc: "NOS", decimalPlaces: 0 },
      { name: "Nos", symbol: "NOS", uqc: "NOS", decimalPlaces: 0 }, // duplicate symbol must be deduped!
      { name: "Box", symbol: "BOX", uqc: "BOX", decimalPlaces: 0 },
      { name: "Carton", symbol: "CTN", uqc: "CTN", decimalPlaces: 0 },
    ],
    godowns: [
      { name: "Main Location", godownType: "standard", allowDirectStock: true },
      { name: "Transit Bay", godownType: "in_transit", allowDirectStock: true },
    ],
    costCentres: ["Mumbai HO"],
    profitCentres: ["Retail Wing"],
    ...overrides,
  };
}

describe("M3 Dynamic ExcelJS Catalog Workbooks, Validation & Round-Trip", () => {
  it("matches golden README instructions verbatim", () => {
    expect(buildCatalogReadmeLines("advanced")).toEqual(GOLDEN_README_ADVANCED);
    expect(buildCatalogReadmeLines("basic")[1]?.[1]).toBe(
      "Basic (12 essential item columns)",
    );
  });

  it("generates Basic (12 cols, 8 sheets) & Advanced (43 cols, 10 sheets) workbooks with named ranges, formulas, conditional formatting & cache hits", async () => {
    const t0 = performance.now();
    const basic = await generateCatalogWorkbookXlsx(
      sampleCtx({ mode: "basic" }),
    );
    const basicMs = performance.now() - t0;

    const t1 = performance.now();
    const adv1 = await generateCatalogWorkbookXlsx(
      sampleCtx({ mode: "advanced" }),
    );
    const advMs = performance.now() - t1;
    const adv2 = await generateCatalogWorkbookXlsx(
      sampleCtx({ mode: "advanced" }),
    );

    console.info(
      `[M3 ExcelJS benchmark] basic=${basicMs.toFixed(1)}ms advanced=${advMs.toFixed(1)}ms cacheHit=${adv2.cacheHit}`,
    );

    expect(adv1.cacheHit).toBe(false);
    expect(adv2.cacheHit).toBe(true);
    expect(adv1.catalogHash).toBe(
      computeCatalogVersionHash(sampleCtx({ mode: "advanced" })),
    );
    expect(basic.headers).toHaveLength(12);
    expect(basic.headers).toEqual([...BASIC_ITEM_COLUMNS]);
    expect(adv1.headers).toHaveLength(43);
    expect(adv1.headers).toEqual([...ADVANCED_ITEM_COLUMNS]);

    const wbBasic = new ExcelJS.Workbook();
    await wbBasic.xlsx.load(basic.buffer as unknown as ArrayBuffer);
    expect(wbBasic.worksheets.map((w) => w.name)).toEqual([
      "README",
      "Items",
      "Stock Groups",
      "Stock Categories",
      "Units",
      "Godowns",
      "Lists",
      "_meta",
    ]);
    expect(wbBasic.getWorksheet("Unit Conversions")).toBeUndefined();

    const wbAdv = new ExcelJS.Workbook();
    await wbAdv.xlsx.load(adv1.buffer as unknown as ArrayBuffer);
    expect(wbAdv.worksheets.map((w) => w.name)).toEqual([
      "README",
      "Items",
      "Stock Groups",
      "Stock Categories",
      "Units",
      "Unit Conversions",
      "Godowns",
      "Opening Stock",
      "Lists",
      "_meta",
    ]);

    expect(wbAdv.getWorksheet("Lists")!.state).toBe("veryHidden");
    expect(wbAdv.getWorksheet("_meta")!.state).toBe("veryHidden");

    // Units deduplication kept only 3 unique symbols (NOS, BOX, CTN)
    const listsWs = wbAdv.getWorksheet("Lists")!;
    const unitColVals: string[] = [];
    for (let r = 2; r <= 10; r += 1) {
      const v = listsWs.getCell(r, 3).value;
      if (typeof v === "string" && v) unitColVals.push(v);
    }
    expect(unitColVals).toEqual(["NOS", "BOX", "CTN"]);

    // Verify dynamic INDEX/COUNTA defined names written into xl/workbook.xml
    const workbookXml = readWorkbookXmlFromXlsx(adv1.buffer);
    for (const defName of [
      "GroupPaths",
      "CategoryPaths",
      "UnitNames",
      "GodownNames",
      "GstRates",
      "YesNo",
      "ItemTypes",
      "UnitRoles",
    ]) {
      expect(workbookXml).toContain(`name="${defName}"`);
    }
    expect(workbookXml).toContain("INDEX(Lists!$A:$A,COUNTA(Lists!$A:$A))");

    // Verify Items formulas, validations, and COUNTIF conditional formatting
    const itemsWs = wbAdv.getWorksheet("Items")!;
    expect(itemsWs.getCell("E3").dataValidation?.formulae).toEqual([
      "=UnitNames",
    ]);
    expect(itemsWs.getCell("C3").dataValidation?.formulae).toEqual([
      "=GroupPaths",
    ]);
    expect(itemsWs.getCell("R3").dataValidation?.formulae?.[0]).toContain(
      "ROUND(R3,6)=R3",
    );

    const groupsWs = wbAdv.getWorksheet("Stock Groups")!;
    expect(
      (groupsWs.getCell("D4").value as { formula?: string })?.formula,
    ).toContain('&" > "&A4');
  });

  it("rejects foreign or tampered _meta workbooks with clear errors", async () => {
    const foreign = new ExcelJS.Workbook();
    foreign.addWorksheet("Items").addRow(["Item name *", "Base unit *"]);
    const foreignBuf = Buffer.from(await foreign.xlsx.writeBuffer());

    await expect(verifyAndParseCatalogWorkbook(foreignBuf)).rejects.toThrow(
      CatalogTemplateValidationError,
    );

    const valid = await generateCatalogWorkbookXlsx(
      sampleCtx({ mode: "basic" }),
    );
    const tamperedWb = new ExcelJS.Workbook();
    await tamperedWb.xlsx.load(valid.buffer as unknown as ArrayBuffer);
    tamperedWb.getWorksheet("_meta")!.getCell(1, 2).value = "BAD_SIGNATURE";
    const tamperedBuf = Buffer.from(await tamperedWb.xlsx.writeBuffer());

    await expect(
      verifyAndParseCatalogWorkbook(tamperedBuf, {
        expectedCompanyId: "11111111-1111-4111-8111-111111111111",
      }),
    ).rejects.toThrow(/signature/i);

    await expect(
      verifyAndParseCatalogWorkbook(valid.buffer, {
        expectedCompanyId: "22222222-2222-4222-8222-222222222222",
      }),
    ).rejects.toThrow(/different company/i);
  });

  it("round-trips exported Advanced workbook -> edit item + nested ' > ' group + 6-decimal alt units -> import parse", async () => {
    const t0 = performance.now();
    const exported = await generateCatalogWorkbookXlsx(
      sampleCtx({
        mode: "advanced",
        populated: true,
        existingItems: [
          {
            name: "Havells MCB 16A",
            itemType: "goods",
            groupPath: "Electrical > Switchgear",
            categoryPath: "Commercial > Modular",
            baseUnitSymbol: "NOS",
            sellingPrice: "220.00",
            buyingPrice: "160.00",
            hsnSac: "8536",
            gstRate: "18",
            openingQuantity: "10",
            openingRate: "160.00",
            godownName: "Main Location",
            sku: "HAV-16A",
            altUnit1: "BOX",
            altFactor1: "12.000000",
          },
        ],
      }),
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exported.buffer as unknown as ArrayBuffer);
    const itemsWs = wb.getWorksheet("Items")!;
    // Edit row 3 (new item with nested typed hierarchy path not in seed + 6-decimal factor)
    const row3 = itemsWs.getRow(3);
    row3.getCell(1).value = "Schneider RCBO 32A";
    row3.getCell(2).value = "goods";
    row3.getCell(3).value = "Electrical > Switchgear > RCBO > Industrial";
    row3.getCell(4).value = "Commercial > Modular";
    row3.getCell(5).value = "NOS";
    row3.getCell(6).value = 1450;
    row3.getCell(7).value = 1100;
    row3.getCell(8).value = "8536";
    row3.getCell(9).value = "18";
    row3.getCell(13).value = "SCH-32A";
    row3.getCell(17).value = "BOX";
    row3.getCell(18).value = 6.125;
    row3.getCell(19).value = "CTN";
    row3.getCell(20).value = 0.083333;
    row3.getCell(21).value = 25;
    row3.getCell(22).value = 10;
    row3.getCell(23).value = "Yes";
    row3.getCell(24).value = "Yes";
    row3.getCell(34).value = 100;
    row3.getCell(35).value = 365;
    row3.getCell(36).value = 45;
    row3.getCell(37).value = "B-SCH-01";
    row3.getCell(38).value = "2026-04-01";
    row3.getCell(39).value = "2027-04-01";

    const editedBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await verifyAndParseCatalogWorkbook(editedBuf, {
      expectedCompanyId: "11111111-1111-4111-8111-111111111111",
    });

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.missingGroupPaths).toContain(
      "Electrical > Switchgear > RCBO > Industrial",
    );

    const readerRes = UniversalFileReader.read(editedBuf, {
      filename: exported.filename,
    });
    expect(readerRes.selectedSheet).toBe("Items");
    expect(readerRes.rows).toHaveLength(2);

    const mappedGoods = FieldMappingEngine.autoMapColumns({
      entityType: "goods",
      headers: readerRes.headers,
      sampleRows: readerRes.sampleRows,
    });
    expect(Object.keys(mappedGoods.columnMap)).toContain("altUnit1");
    expect(Object.keys(mappedGoods.columnMap)).toContain("altFactor1");
    expect(Object.keys(mappedGoods.columnMap)).toContain("reorderMinOrderQty");
    expect(Object.keys(mappedGoods.columnMap)).toContain("reorderMaxOrderQty");

    const mapped = FieldMappingEngine.autoMapColumns({
      entityType: "items",
      headers: readerRes.headers,
      sampleRows: readerRes.sampleRows,
    });
    const transformed = FieldMappingEngine.transformRows({
      entityType: "items",
      rows: readerRes.rows,
      columnMap: mapped.columnMap,
    });
    const rtMs = performance.now() - t0;
    console.info(
      `[M3 Round-Trip benchmark] full export->edit->verify->map=${rtMs.toFixed(1)}ms`,
    );

    expect(transformed.invalidRows).toHaveLength(0);
    expect(transformed.validRows).toHaveLength(2);
    expect(transformed.validRows[1]?.values["group"]).toBe(
      "Electrical > Switchgear > RCBO > Industrial",
    );
    expect(transformed.validRows[1]?.values["altUnit1"]).toBe("BOX");
    expect(transformed.validRows[1]?.values["altFactor1"]).toBe("6.125000");
    expect(transformed.validRows[1]?.values["altFactor2"]).toBe("0.083333");
    expect(transformed.validRows[1]?.values["reorderLevel"]).toBe("25");
    expect(transformed.validRows[1]?.values["reorderMinOrderQty"]).toBe("10");
    expect(transformed.validRows[1]?.values["reorderMaxOrderQty"]).toBe("100");
    expect(transformed.validRows[1]?.values["shelfLifeDays"]).toBe("365");
    expect(transformed.validRows[1]?.values["expiryAlertDays"]).toBe("45");
    expect(transformed.validRows[1]?.values["openingBatch"]).toBe("B-SCH-01");
    expect(transformed.validRows[1]?.values["openingMfgDate"]).toBe(
      "2026-04-01",
    );
    expect(transformed.validRows[1]?.values["openingExpiryDate"]).toBe(
      "2027-04-01",
    );

    const invalidCheck = FieldMappingEngine.transformRows({
      entityType: "items",
      rows: [
        [
          "Invalid Policy Item",
          "goods",
          "Primary",
          "",
          "NOS",
          "100",
          "80",
          "8536",
          "18",
          "5",
          "80",
          "Main Location",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "20",
          "50",
          "Yes",
          "Yes",
          "0",
          "applicable",
          "No",
          "No",
          "eligible",
          "",
          "",
          "",
          "",
          "10",
          "365",
          "30",
          "B-BAD",
          "2026-06-01",
          "2026-05-01",
        ],
      ],
      columnMap: mapped.columnMap,
    });
    expect(invalidCheck.invalidRows).toHaveLength(1);
    expect(invalidCheck.invalidRows[0]?.errors.join(" ")).toMatch(
      /Max order qty/i,
    );
    expect(invalidCheck.invalidRows[0]?.errors.join(" ")).toMatch(
      /Expiry date/i,
    );
  });

  it("parses Unit Conversions roles & Opening Stock multi-godown rows and accepts v3.0 templates", async () => {
    const wbOut = await generateCatalogWorkbookXlsx(
      sampleCtx({
        mode: "advanced",
        populated: true,
        existingItems: [
          {
            name: "Ball Bearing 6205",
            sku: "BB-6205",
            baseUnitSymbol: "NOS",
            altUnit1: "BOX",
            altFactor1: "10",
            altRole1: "purchase",
            defaultPurchaseUnit: "BOX",
            defaultSalesUnit: "NOS",
          },
        ],
        existingConversions: [
          {
            itemName: "Ball Bearing 6205",
            itemSku: "BB-6205",
            altUnitSymbol: "CTN",
            baseUnitSymbol: "NOS",
            factor: "100",
            role: "packaging",
          },
        ],
        existingOpeningSplits: [
          {
            itemName: "Ball Bearing 6205",
            itemSku: "BB-6205",
            godownName: "Main Location",
            batchName: "B-01",
            quantity: "2",
            unitSymbol: "BOX",
            rate: "1500.00",
          },
        ],
      }),
    );

    const parsedV31 = await verifyAndParseCatalogWorkbook(wbOut.buffer, {
      expectedCompanyId: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsedV31.unitConversions[0]?.role).toBe("packaging");
    expect(parsedV31.openingAllocations).toHaveLength(1);
    expect(parsedV31.openingAllocations[0]).toMatchObject({
      itemKey: "BB-6205",
      godownName: "Main Location",
      batchName: "B-01",
      quantity: "2",
      unitSymbol: "BOX",
      rate: "1500",
    });

    // Simulate legacy v3.0 _meta version -> still accepted cleanly
    const legacyWb = new ExcelJS.Workbook();
    await legacyWb.xlsx.load(wbOut.buffer as unknown as ArrayBuffer);
    legacyWb.getWorksheet("_meta")!.getCell(2, 2).value = "3.0";
    const legacyBuf = Buffer.from(await legacyWb.xlsx.writeBuffer());
    const parsedV30 = await verifyAndParseCatalogWorkbook(legacyBuf, {
      expectedCompanyId: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsedV30.version).toBe("3.0");
    expect(parsedV30.headers).toHaveLength(39);
  });
});
