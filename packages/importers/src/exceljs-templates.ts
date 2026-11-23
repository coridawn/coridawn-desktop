import ExcelJS from "exceljs";
import type { MappableEntityType } from "./field-mapper";
import { sanitizeImportedCell } from "./index";
import {
  buildSmartTemplateSpec,
  type SmartTemplateContext,
  type SmartTemplateSpec,
} from "./smart-template";

export type TemplatePopulationMode = "blank" | "prefilled";

export interface RichExcelTemplateOptions extends SmartTemplateContext {
  mode?: TemplatePopulationMode;
  existingRows?: string[][];
}

const ALL_INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi",
  "Jammu & Kashmir",
  "Ladakh",
  "Puducherry",
  "Chandigarh",
  "Dadra & Nagar Haveli and Daman & Diu",
  "Andaman & Nicobar Islands",
  "Lakshadweep",
];

function indexToColLetters(colIndexZeroBased: number): string {
  let n = colIndexZeroBased + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function buildRowCheckFormula(
  entityType: MappableEntityType,
  excelRowNumber: number,
): string {
  const r = excelRowNumber;
  if (entityType === "parties") {
    return `IF(AND(TRIM(A${r})="",TRIM(C${r})=""),"",IF(TRIM(A${r})="","Missing Party Name",IF(AND(TRIM(C${r})<>"",LEN(TRIM(C${r}))<>15),"GSTIN must be 15 chars","Ready")))`;
  }
  if (entityType === "items") {
    return `IF(TRIM(A${r})="","",IF(TRIM(D${r})="","Missing Unit",IF(AND(TRIM(F${r})<>"",ISERROR(VALUE(SUBSTITUTE(F${r},"%","")))),"Invalid GST %","Ready")))`;
  }
  if (entityType === "vouchers") {
    return `IF(AND(TRIM(A${r})="",TRIM(D${r})=""),"",IF(TRIM(A${r})="","Missing Date",IF(OR(TRIM(F${r})="",VALUE(F${r})<=0),"Amount must be > 0","Ready")))`;
  }
  return `IF(TRIM(A${r})="","",IF(AND(TRIM(D${r})<>"",UPPER(TRIM(D${r}))<>"DR",UPPER(TRIM(D${r}))<>"CR"),"Dr/Cr must be Dr or Cr","Ready"))`;
}

/**
 * Generates an Excel (.xlsx) workbook with:
 * 1. Styled frozen-header data worksheet + Check status formula column + unlocked entry cells
 * 2. Hidden `_Lists` lookup worksheet backing Data Validation dropdowns
 * 3. Protected "Start here" instructions worksheet with Indian statutory guidance
 */
export async function generateRichExcelTemplateXlsx(
  entityType: MappableEntityType,
  ctx: RichExcelTemplateOptions = {},
): Promise<{ filename: string; buffer: Buffer; spec: SmartTemplateSpec }> {
  const spec = buildSmartTemplateSpec(entityType, ctx);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Indisoftpro";
  workbook.created = new Date();

  const headers = [...spec.headers, "Status"];
  const dataSheet = workbook.addWorksheet(spec.sheetName, {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  // Setup lists on hidden _Lists sheet so Excel Data Validation dropdowns allow >255 chars cleanly
  const listsSheet = workbook.addWorksheet("_Lists", { state: "veryHidden" });
  const listColumns = Object.entries(spec.dropdownsByColumnIndex);
  const listFormulaByDataColIdx = new Map<number, string>();

  listColumns.forEach(([colIdxStr, rawOptions], listIdx) => {
    const dataColIdx = Number(colIdxStr);
    const listColNum = listIdx + 1;
    const listColLetter = indexToColLetters(listIdx);
    const headerTitle = spec.headers[dataColIdx] ?? `List_${listColNum}`;

    // Enrich state list automatically if it's the States column on parties
    const options =
      entityType === "parties" && headerTitle.toLowerCase() === "state"
        ? Array.from(new Set([...rawOptions, ...ALL_INDIAN_STATES]))
        : rawOptions;

    listsSheet.getCell(1, listColNum).value = headerTitle;
    options.forEach((opt, optIdx) => {
      listsSheet.getCell(optIdx + 2, listColNum).value = opt;
    });

    const lastRow = Math.max(2, options.length + 1);
    const rangeRef = `'_Lists'!$${listColLetter}$2:$${listColLetter}$${lastRow}`;
    listFormulaByDataColIdx.set(dataColIdx, rangeRef);
  });

  // Header Row 1
  const headerRow = dataSheet.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF18181B" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.protection = { locked: true };
  });

  headers.forEach((h, idx) => {
    const col = dataSheet.getColumn(idx + 1);
    col.width = idx === 0 ? 30 : h === "Status" ? 22 : 20;
  });

  dataSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length },
  };

  const mode = ctx.mode ?? "blank";
  const rowsToWrite =
    mode === "prefilled" && ctx.existingRows && ctx.existingRows.length > 0
      ? ctx.existingRows
      : spec.exampleRows;

  const statusColNum = headers.length;
  const maxTemplateRows = Math.max(250, rowsToWrite.length + 50);

  for (let i = 0; i < rowsToWrite.length; i += 1) {
    const sourceRow = rowsToWrite[i]!;
    const excelRowNum = i + 2;
    const rowObj = dataSheet.getRow(excelRowNum);

    for (let c = 0; c < spec.headers.length; c += 1) {
      const val = sanitizeImportedCell(sourceRow[c] ?? "");
      const cell = rowObj.getCell(c + 1);
      // On parties template, derive PAN dynamically when GSTIN is present and PAN is blank
      if (entityType === "parties" && c === 3 && !val && sourceRow[2]) {
        cell.value = {
          formula: `IF(LEN(TRIM(C${excelRowNum}))=15,MID(UPPER(TRIM(C${excelRowNum})),3,10),"")`,
          result: sourceRow[2].trim().slice(2, 12).toUpperCase(),
        };
      } else {
        cell.value = val;
      }
      cell.protection = { locked: false };
    }

    const statusCell = rowObj.getCell(statusColNum);
    statusCell.value = {
      formula: buildRowCheckFormula(entityType, excelRowNum),
      result: "Ready",
    };
    statusCell.font = { color: { argb: "FF15803D" }, size: 10 };
    statusCell.protection = { locked: true };
  }

  // Unlock blank entry rows & wire Data Validation dropdowns across rows 2..maxTemplateRows
  for (let r = 2; r <= maxTemplateRows; r += 1) {
    const rowObj = dataSheet.getRow(r);
    for (let c = 0; c < spec.headers.length; c += 1) {
      const cell = rowObj.getCell(c + 1);
      if (r > rowsToWrite.length + 1) {
        cell.protection = { locked: false };
      }
      const listRange = listFormulaByDataColIdx.get(c);
      if (listRange) {
        cell.dataValidation = {
          type: "list",
          allowBlank: true,
          showInputMessage: true,
          promptTitle: spec.headers[c],
          prompt: `Choose a valid ${spec.headers[c]} from the workspace list.`,
          formulae: [listRange],
        };
      }
    }

    if (r > rowsToWrite.length + 1) {
      const statusCell = rowObj.getCell(statusColNum);
      statusCell.value = {
        formula: buildRowCheckFormula(entityType, r),
        result: "",
      };
      statusCell.protection = { locked: true };
    }
  }

  await dataSheet.protect("", {
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatColumns: true,
    formatRows: true,
    insertRows: true,
    deleteRows: true,
    sort: true,
    autoFilter: true,
  });

  // Add protected "Start here" instruction sheet
  const guideSheet = workbook.addWorksheet("Start here");
  guideSheet.getColumn(1).width = 28;
  guideSheet.getColumn(2).width = 16;
  guideSheet.getColumn(3).width = 58;

  const titleRow = guideSheet.addRow([
    `Indisoftpro Smart Import Workbook — ${spec.sheetName}`,
  ]);
  titleRow.font = { bold: true, size: 14 };
  guideSheet.addRow([
    `Workspace: ${ctx.companyName || "Your Company"}`,
    `Mode: ${mode === "prefilled" ? "Prefilled current masters" : "Blank template with examples"}`,
  ]);
  guideSheet.addRow([]);

  const guideHeader = guideSheet.addRow(["Step", "Area", "Instructions"]);
  guideHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF18181B" },
    };
  });

  const steps = [
    [
      "1. Fill the data tab",
      spec.sheetName,
      `Switch to the "${spec.sheetName}" tab. Replace or extend the example rows starting at Row 2.`,
    ],
    [
      "2. Use dropdowns",
      "Validation",
      "Account Groups, States, Units, GST %, and Dr/Cr columns have dropdowns synced from your workspace.",
    ],
    [
      "3. Check Status column",
      "Formula",
      'The rightmost "Status" column checks required fields & 15-character GSTIN length automatically.',
    ],
    [
      "4. Upload in Import Wizard",
      "Indisoftpro",
      "Save this .xlsx file and drop it into Settings / Data -> Import data. Review, fix any highlighted rows inline, and commit.",
    ],
  ];
  for (const step of steps) {
    guideSheet.addRow(step);
  }
  await guideSheet.protect("", {
    selectLockedCells: true,
    selectUnlockedCells: true,
  });

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const filename =
    mode === "prefilled"
      ? spec.filename.replace(/\.xlsx$/i, "-company-data.xlsx")
      : spec.filename;

  return {
    filename,
    buffer: Buffer.from(rawBuffer),
    spec,
  };
}

export interface ErrorReportRowInput {
  rowNumber: number;
  values: string[];
  errors: string[];
  warnings?: string[];
}

/**
 * Generates an annotated Excel (.xlsx) error report highlighting invalid rows
 * so accountants can correct errors in Excel and re-upload seamlessly.
 */
export async function generateImportErrorReportXlsx(params: {
  entityType: MappableEntityType;
  headers: string[];
  invalidRows: ErrorReportRowInput[];
}): Promise<{ filename: string; buffer: Buffer }> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Indisoftpro";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Error Rows", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const allHeaders = [
    "Source Row #",
    "Validation Errors",
    ...params.headers.map((h) => sanitizeImportedCell(h)),
  ];
  const headerRow = sheet.addRow(allHeaders);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF18181B" },
    };
  });

  allHeaders.forEach((_, idx) => {
    sheet.getColumn(idx + 1).width = idx === 1 ? 42 : idx === 0 ? 14 : 22;
  });

  for (const row of params.invalidRows) {
    const errorMsg =
      row.errors.join("; ") ||
      row.warnings?.join("; ") ||
      "Needs attention";
    const rowCells = [
      String(row.rowNumber),
      sanitizeImportedCell(errorMsg),
      ...params.headers.map((_, colIdx) =>
        sanitizeImportedCell(row.values[colIdx] ?? ""),
      ),
    ];
    const added = sheet.addRow(rowCells);
    added.eachCell((cell, colNum) => {
      if (colNum <= 2) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFFEE2E2" },
        };
        cell.font = {
          bold: colNum === 2,
          color: { argb: "FF991B1B" },
        };
      }
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return {
    filename: `indisoftpro-${params.entityType}-error-report.xlsx`,
    buffer: Buffer.from(raw),
  };
}
