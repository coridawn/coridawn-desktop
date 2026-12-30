import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  FieldMappingEngine,
  UniversalFileReader,
  generateImportErrorReportXlsx,
  generateRichExcelTemplateXlsx,
} from "../index";

describe("Q4 ExcelJS Smart Workbooks, Data Validation, Prefill & Error Reports", () => {
  it("generates multi-sheet .xlsx template with _Lists validation, Start here guide, Status formulas, and round-trips cleanly", async () => {
    const generated = await generateRichExcelTemplateXlsx("parties", {
      companyName: "Paras Trading Co.",
      mode: "blank",
      accountGroups: ["Sundry Debtors", "Sundry Creditors", "Branch Advances"],
      states: ["Maharashtra", "Gujarat"],
    });

    expect(generated.filename).toBe("coridawn-parties-smart-template.xlsx");
    expect(generated.buffer.subarray(0, 4).toString("binary")).toBe(
      "PK\x03\x04",
    );

    // Inspect workbook internals via ExcelJS directly
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(generated.buffer as unknown as ArrayBuffer);
    const dataWs = wb.getWorksheet("Parties");
    const listsWs = wb.getWorksheet("_Lists");
    const guideWs = wb.getWorksheet("Start here");

    expect(dataWs).toBeDefined();
    expect(listsWs).toBeDefined();
    expect(guideWs).toBeDefined();
    expect(listsWs!.state).toBe("veryHidden");

    // Verify dropdown data validation points to '_Lists'!$...
    const groupValidation = dataWs!.getCell("B2").dataValidation;
    expect(groupValidation?.type).toBe("list");
    expect(groupValidation?.formulae?.[0]).toContain("'_Lists'!");

    // Verify Status formula column exists
    const statusCellVal = dataWs!.getCell("J2").value as { formula?: string };
    expect(statusCellVal?.formula).toContain("IF(");

    // Round-trip via UniversalFileReader: hides _Lists and selects Parties automatically
    const parsed = UniversalFileReader.read(generated.buffer, {
      filename: generated.filename,
    });
    expect(parsed.format).toBe("xlsx");
    expect(parsed.selectedSheet).toBe("Parties");
    expect(parsed.sheets).not.toContain("_Lists");
    expect(parsed.headers).toContain("Party Name");
    expect(parsed.headers).toContain("GSTIN");
    expect(parsed.totalRows).toBe(2);

    const mapped = FieldMappingEngine.autoMapColumns({
      entityType: "parties",
      headers: parsed.headers,
      sampleRows: parsed.sampleRows,
    });
    const transformed = FieldMappingEngine.transformRows({
      entityType: "parties",
      rows: parsed.rows,
      columnMap: mapped.columnMap,
    });
    expect(transformed.validRows).toHaveLength(2);
    expect(transformed.invalidRows).toHaveLength(0);
  });

  it("supports prefilled mode with live company rows and derived PAN formula", async () => {
    const prefilled = await generateRichExcelTemplateXlsx("parties", {
      companyName: "Paras Trading Co.",
      mode: "prefilled",
      existingRows: [
        [
          "Apex Steel Mart",
          "Sundry Debtors",
          "27AAACA1111A1Z5",
          "",
          "9820012345",
          "apex@steel.in",
          "Maharashtra",
          "15000.00",
          "Dr",
        ],
      ],
    });

    expect(prefilled.filename).toBe(
      "coridawn-parties-smart-template-company-data.xlsx",
    );

    const parsed = UniversalFileReader.read(prefilled.buffer, {
      filename: prefilled.filename,
    });
    expect(parsed.totalRows).toBe(1);
    expect(parsed.rows[0]?.[0]).toBe("Apex Steel Mart");
    expect(parsed.rows[0]?.[3]).toBe("AAACA1111A");
  });

  it("generates formula-safe Excel error report workbook for invalid rows", async () => {
    const report = await generateImportErrorReportXlsx({
      entityType: "parties",
      headers: ["Party Name", "GSTIN", "Opening Balance"],
      invalidRows: [
        {
          rowNumber: 4,
          values: ["=CMD|calc", "BADGST", "-100"],
          errors: ["GSTIN must be 15 alphanumeric characters."],
        },
      ],
    });

    expect(report.filename).toBe("coridawn-parties-error-report.xlsx");
    const parsed = UniversalFileReader.read(report.buffer, {
      filename: report.filename,
    });
    expect(parsed.sheets).toContain("Error Rows");
    expect(parsed.headers).toEqual([
      "Source Row #",
      "Validation Errors",
      "Party Name",
      "GSTIN",
      "Opening Balance",
    ]);
    expect(parsed.rows[0]?.[1]).toContain("GSTIN must be 15 alphanumeric");
    expect(parsed.rows[0]?.[2]).toBe("CMD|calc");
  });
});
