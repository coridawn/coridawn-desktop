import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  FieldMappingEngine,
  MASTER_IMPORT_CATALOG,
  UniversalFileReader,
  generateMasterTemplateXlsx,
  listOrderedMasterCatalog,
  sortHierarchicalImportRows,
  type MappableEntityType,
} from "../index";

describe("Phase 4 & 5 — Universal Master Templates (Basic/Advanced) & Topological Import Round-Trip", () => {
  it("lists all 17 master & sub-master entity types sorted in dependency order", () => {
    const ordered = listOrderedMasterCatalog();
    expect(ordered.length).toBe(17);
    const entities = ordered.map((e) => e.entityType);
    expect(entities.indexOf("units")).toBeLessThan(entities.indexOf("goods"));
    expect(entities.indexOf("stock_groups")).toBeLessThan(
      entities.indexOf("goods"),
    );
    expect(entities.indexOf("godowns")).toBeLessThan(
      entities.indexOf("opening_stock"),
    );
    expect(entities.indexOf("account_groups")).toBeLessThan(
      entities.indexOf("ledgers"),
    );
  });

  it("generates styled Basic & Advanced .xlsx workbooks for every entity type and round-trips through UniversalFileReader + FieldMappingEngine", async () => {
    const entityTypes = Object.keys(
      MASTER_IMPORT_CATALOG,
    ) as MappableEntityType[];

    for (const entityType of entityTypes) {
      for (const templateDepth of ["basic", "advanced"] as const) {
        const generated = await generateMasterTemplateXlsx(entityType, {
          companyName: "Coridawn QA Trading",
          templateDepth,
          includeSampleRows: true,
          accountGroups: [
            "Sundry Debtors",
            "Sundry Creditors",
            "Bank Accounts",
          ],
          stockGroups: ["Electricals & Lighting", "Primary"],
          stockCategories: ["Premium Brands", "Havells"],
          units: ["PCS", "NOS", "KGS", "BOX", "HRS"],
          godowns: ["Mumbai Main Warehouse", "Bhiwandi Fulfillment"],
          ledgers: ["Sales", "HDFC Current A/c 4012", "Share Capital"],
        });

        expect(generated.filename).toBe(
          `coridawn-${entityType.replaceAll("_", "-")}-${templateDepth}-template.xlsx`,
        );
        expect(generated.buffer.subarray(0, 4).toString("binary")).toBe(
          "PK\x03\x04",
        );

        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(generated.buffer as unknown as ArrayBuffer);
        const dataWs = wb.getWorksheet("Data Entry");
        const guideWs = wb.getWorksheet("Field Guide & Rules");
        const refWs = wb.getWorksheet("Reference Lists");
        const lookupWs = wb.getWorksheet("_Lookups");

        expect(dataWs).toBeDefined();
        expect(guideWs).toBeDefined();
        expect(refWs).toBeDefined();
        expect(lookupWs).toBeDefined();
        expect(lookupWs!.state).toBe("veryHidden");

        const read = UniversalFileReader.read(generated.buffer, {
          filename: generated.filename,
        });
        expect(read.format).toBe("xlsx");
        expect(read.selectedSheet).toBe("Data Entry");
        expect(read.sheets).not.toContain("_Lookups");
        // Verify banner row 1 and format hint row 3 were stripped cleanly
        expect(read.totalRows).toBe(
          templateDepth === "advanced"
            ? MASTER_IMPORT_CATALOG[entityType].advancedSamples.length
            : MASTER_IMPORT_CATALOG[entityType].basicSamples.length,
        );

        const mapped = FieldMappingEngine.autoMapColumns({
          entityType,
          headers: read.headers,
          sampleRows: read.sampleRows,
        });
        const transformed = FieldMappingEngine.transformRows({
          entityType,
          rows: read.rows,
          columnMap: mapped.columnMap,
        });

        expect(transformed.invalidRows).toEqual([]);
        expect(transformed.validRows.length).toBe(read.totalRows);
      }
    }
  }, 30_000);

  it("flags statutory HSN-vs-SAC mismatches during goods and services transformation", () => {
    const badGoods = FieldMappingEngine.transformRows({
      entityType: "goods",
      rows: [["Consulting Fee Packaged", "NOS", "Primary", "998314", "18"]],
      columnMap: { name: 0, unit: 1, group: 2, hsnSac: 3, gstRate: 4 },
    });
    expect(badGoods.invalidRows.length).toBe(1);
    expect(badGoods.invalidRows[0]?.errors[0]).toContain("99");

    const badService = FieldMappingEngine.transformRows({
      entityType: "services",
      rows: [["Maintenance Retainer", "HRS", "85444999", "18"]],
      columnMap: { name: 0, unit: 1, hsnSac: 2, gstRate: 3 },
    });
    expect(badService.invalidRows.length).toBe(1);
    expect(badService.invalidRows[0]?.errors[0]).toContain("99");
  });

  it("topologically orders parent-before-child hierarchical imports and detects self & multi-node cycles", () => {
    const outOfOrder = [
      {
        rowNumber: 2,
        name: "Shelf A1",
        parentName: "Mumbai Hub",
        payload: "child2",
      },
      {
        rowNumber: 3,
        name: "Mumbai Hub",
        parentName: "West Zone",
        payload: "child1",
      },
      { rowNumber: 4, name: "West Zone", parentName: null, payload: "root" },
    ];
    const sorted = sortHierarchicalImportRows(outOfOrder);
    expect(sorted.cycleRows).toEqual([]);
    expect(sorted.ordered.map((n) => n.name)).toEqual([
      "West Zone",
      "Mumbai Hub",
      "Shelf A1",
    ]);

    const cyclic = sortHierarchicalImportRows([
      { rowNumber: 2, name: "Godown A", parentName: "Godown B", payload: 1 },
      { rowNumber: 3, name: "Godown B", parentName: "Godown A", payload: 2 },
      {
        rowNumber: 4,
        name: "Godown Self",
        parentName: "Godown Self",
        payload: 3,
      },
    ]);
    expect(cyclic.ordered).toEqual([]);
    expect(cyclic.cycleRows.length).toBe(3);
  });
});
