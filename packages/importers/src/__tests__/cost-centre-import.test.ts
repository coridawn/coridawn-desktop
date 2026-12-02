import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  FieldMappingEngine,
  UniversalFileReader,
  generateMasterTemplateXlsx,
  getImportTemplateCsv,
  sortHierarchicalImportRows,
} from "../index";

describe("Cost Centre Dynamic Excel/CSV Templates, Profit Centre Dropdowns & Field Normalization", () => {
  it("generates dynamic Basic and Advanced .xlsx workbooks with live Profit Centres in _Lookups and Reference Lists", async () => {
    const basicOut = await generateMasterTemplateXlsx("cost_centres", {
      companyName: "Bharat Traders",
      templateDepth: "basic",
      profitCentres: ["Retail Division", "Online D2C"],
      costCategories: ["Branches", "Departments"],
      costCentres: ["Head Office"],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      basicOut.buffer as unknown as Parameters<
        ExcelJS.Workbook["xlsx"]["load"]
      >[0],
    );

    const dataSheet = wb.getWorksheet("Data Entry");
    const lookupsSheet = wb.getWorksheet("_Lookups");
    const refSheet = wb.getWorksheet("Reference Lists");

    expect(dataSheet).toBeDefined();
    expect(lookupsSheet).toBeDefined();
    expect(lookupsSheet?.state).toBe("veryHidden");
    expect(refSheet).toBeDefined();

    // Header row is row 2
    const basicHeaders = [1, 2, 3, 4, 5, 6, 7].map((c) =>
      String(dataSheet!.getRow(2).getCell(c).value ?? ""),
    );
    expect(basicHeaders).toEqual([
      "Cost Centre Name *",
      "Profit Centre",
      "Cost Category",
      "Parent Cost Centre",
      "Code",
      "Type",
      "Status",
    ]);

    // Verify _Lookups has companyProfitCentres column containing both company PCs
    let foundRetail = false;
    let foundOnline = false;
    lookupsSheet!.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value === "Retail Division") foundRetail = true;
        if (cell.value === "Online D2C") foundOnline = true;
      });
    });
    expect(foundRetail).toBe(true);
    expect(foundOnline).toBe(true);

    // Verify DataValidation on Profit Centre column (col B = col 2, starting row 4)
    const pcValidation = dataSheet!.getCell("B4").dataValidation;
    expect(pcValidation?.type).toBe("list");
    expect(pcValidation?.formulae?.[0]).toContain("_Lookups");

    // Verify Reference Lists includes Company Profit Centres
    const refHeaders = [1, 2, 3, 4, 5, 6, 7].map((c) =>
      String(refSheet!.getRow(1).getCell(c).value ?? ""),
    );
    expect(refHeaders[5]).toBe("Company Profit Centres");
    expect(refSheet!.getRow(2).getCell(6).value).toBe("Retail Division");
    expect(refSheet!.getRow(3).getCell(6).value).toBe("Online D2C");

    // Verify Advanced template includes all optional fields
    const advOut = await generateMasterTemplateXlsx("cost_centres", {
      templateDepth: "advanced",
      profitCentres: ["Retail Division"],
    });
    const advRead = UniversalFileReader.read(advOut.buffer, {
      filename: advOut.filename,
    });
    expect(advRead.headers).toEqual([
      "Cost Centre Name *",
      "Profit Centre",
      "Cost Category *",
      "Parent Cost Centre",
      "Code",
      "Alias",
      "Type",
      "Status",
      "Valid From",
      "Valid To",
      "Budget Control Mode",
      "Sort Order",
      "Owner Email",
      "Notes",
      "Validation Check",
    ]);
  });

  it("auto-maps resilient aliases and normalizes valid and invalid cost centre fields", () => {
    const headers = [
      "Cost Center",
      "PC",
      "Category",
      "Under",
      "Short Code",
      "Alternate Name",
      "Classification",
      "Active",
      "Effective From",
      "Effective To",
      "Budget Control",
      "Display Order",
      "Manager Email",
      "Description",
    ];
    const autoMap = FieldMappingEngine.autoMapColumns({
      entityType: "cost_centres",
      headers,
      sampleRows: [],
    });
    expect(autoMap.columnMap["name"]).toBe(0);
    expect(autoMap.columnMap["profitCentreName"]).toBe(1);
    expect(autoMap.columnMap["categoryName"]).toBe(2);
    expect(autoMap.columnMap["parentName"]).toBe(3);
    expect(autoMap.columnMap["code"]).toBe(4);
    expect(autoMap.columnMap["alias"]).toBe(5);
    expect(autoMap.columnMap["type"]).toBe(6);
    expect(autoMap.columnMap["isActive"]).toBe(7);
    expect(autoMap.columnMap["validFrom"]).toBe(8);
    expect(autoMap.columnMap["validTo"]).toBe(9);
    expect(autoMap.columnMap["budgetControlMode"]).toBe(10);
    expect(autoMap.columnMap["sortOrder"]).toBe(11);
    expect(autoMap.columnMap["ownerEmail"]).toBe(12);
    expect(autoMap.columnMap["notes"]).toBe(13);

    const result = FieldMappingEngine.transformRows({
      entityType: "cost_centres",
      columnMap: autoMap.columnMap,
      rows: [
        [
          "West Depot",
          "Retail Division",
          "Locations",
          "",
          "cc-west",
          "Mumbai West",
          "selling",
          "Yes",
          "01/04/2026",
          "31/03/2027",
          "soft warn",
          "15",
          "Lead@Example.COM",
          "Main warehouse",
        ],
        [
          "Bad Row",
          "Retail Division",
          "Locations",
          "",
          "cc-bad",
          "",
          "invalid_type",
          "Yes",
          "2026-05-01",
          "2026-04-01",
          "bad_mode",
          "-5",
          "not-an-email",
          "",
        ],
      ],
    });

    expect(result.validRows).toHaveLength(1);
    const valid = result.validRows[0]!.values;
    expect(valid["code"]).toBe("CC-WEST");
    expect(valid["type"]).toBe("selling");
    expect(valid["status"]).toBe("active");
    expect(valid["validFrom"]).toBe("2026-04-01");
    expect(valid["validTo"]).toBe("2027-03-31");
    expect(valid["budgetControlMode"]).toBe("warn");
    expect(valid["sortOrder"]).toBe("15");
    expect(valid["ownerEmail"]).toBe("lead@example.com");

    expect(result.invalidRows).toHaveLength(1);
    const errText = result.invalidRows[0]!.errors.join(" | ");
    expect(errText).toContain("Invalid Type");
    expect(errText).toContain("Valid To");
    expect(errText).toContain("Invalid Budget Control Mode");
    expect(errText).toContain("Sort Order");
    expect(errText).toContain("Owner Email");
  });

  it("generates CSV template and sorts parent before child hierarchically", () => {
    const csvTpl = getImportTemplateCsv("cost_centres");
    expect(csvTpl.filename).toBe("indisoftpro-cost-centres-template.csv");
    expect(csvTpl.csv).toContain("Profit Centre");
    expect(csvTpl.csv).toContain("Budget Control Mode");

    const topo = sortHierarchicalImportRows([
      {
        rowNumber: 2,
        name: "Pune Sub-Unit",
        parentName: "West Zone",
        payload: 2,
      },
      { rowNumber: 3, name: "West Zone", parentName: null, payload: 3 },
    ]);
    expect(topo.cycleRows).toHaveLength(0);
    expect(topo.ordered.map((n) => n.name)).toEqual([
      "West Zone",
      "Pune Sub-Unit",
    ]);
  });
});
