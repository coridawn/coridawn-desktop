import ExcelJS from "exceljs";
import { OFFICIAL_GST_UQC_LIST } from "@indisoftpro/services/stock";
import type { MappableEntityType } from "./field-mapper";
import { sanitizeImportedCell } from "./index";
import {
  MASTER_IMPORT_CATALOG,
  STANDARD_INDIAN_STATES_AND_CODES,
  STATIC_LOOKUP_LISTS,
  type MasterColumnSpec,
  type TemplateDepth,
  type TemplateLookupKey,
} from "./master-catalog";
import {
  buildSmartTemplateSpec,
  type SmartTemplateContext,
  type SmartTemplateSpec,
} from "./smart-template";

export type TemplatePopulationMode = "blank" | "prefilled";

export interface RichExcelTemplateOptions extends SmartTemplateContext {
  mode?: TemplatePopulationMode;
  existingRows?: string[][];
  templateDepth?: TemplateDepth;
  includeSampleRows?: boolean;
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
  const isLegacyEntity =
    entityType === "parties" ||
    entityType === "items" ||
    entityType === "opening_balances" ||
    entityType === "vouchers";

  if (ctx.templateDepth !== undefined || !isLegacyEntity) {
    return generateMasterTemplateXlsx(entityType, ctx);
  }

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
  status?: string;
  matchedExisting?: string | null;
}

/**
 * Generates an annotated Excel (.xlsx) error & issues report highlighting rows
 * needing attention so accountants can fix them in Excel and re-upload cleanly.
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

  const hasStatus = params.invalidRows.some((r) => Boolean(r.status));
  const allHeaders = [
    "Source Row #",
    ...(hasStatus ? ["Issue Status", "Matched Existing"] : []),
    hasStatus ? "Validation Errors / Reasons" : "Validation Errors",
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

  const leadCount = hasStatus ? 4 : 2;
  allHeaders.forEach((_, idx) => {
    sheet.getColumn(idx + 1).width =
      idx === leadCount - 1 ? 42 : idx === 0 ? 14 : idx < leadCount ? 26 : 22;
  });

  for (const row of params.invalidRows) {
    const errorMsg =
      row.errors.join("; ") || row.warnings?.join("; ") || "Needs attention";
    const rowCells = [
      String(row.rowNumber),
      ...(hasStatus
        ? [
            sanitizeImportedCell(row.status ?? ""),
            sanitizeImportedCell(row.matchedExisting ?? ""),
          ]
        : []),
      sanitizeImportedCell(errorMsg),
      ...params.headers.map((_, colIdx) =>
        sanitizeImportedCell(row.values[colIdx] ?? ""),
      ),
    ];
    const added = sheet.addRow(rowCells);
    added.eachCell((cell, colNum) => {
      if (colNum <= leadCount) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFFEE2E2" },
        };
        cell.font = {
          bold: colNum === leadCount || colNum === 2,
          color: { argb: "FF991B1B" },
        };
      }
    });
  }

  const raw = await workbook.xlsx.writeBuffer();
  return {
    filename: hasStatus
      ? `indisoftpro-${params.entityType}-issues-report.xlsx`
      : `indisoftpro-${params.entityType}-error-report.xlsx`,
    buffer: Buffer.from(raw),
  };
}

function resolveLookupValues(
  key: TemplateLookupKey,
  ctx: RichExcelTemplateOptions,
): string[] {
  switch (key) {
    case "companyGroups":
      return ctx.stockGroups && ctx.stockGroups.length > 0
        ? ctx.stockGroups
        : ["Primary"];
    case "companyUnits":
      return ctx.units && ctx.units.length > 0
        ? ctx.units
        : ["PCS", "NOS", "KGS", "BOX", "MTR", "LTR", "HRS"];
    case "companyGodowns":
      return ctx.godowns && ctx.godowns.length > 0
        ? ctx.godowns
        : ["Main Location"];
    case "companyCategories":
      return ctx.stockCategories && ctx.stockCategories.length > 0
        ? ctx.stockCategories
        : ["General"];
    case "companyAccountGroups":
      return ctx.accountGroups && ctx.accountGroups.length > 0
        ? ctx.accountGroups
        : [
            "Sundry Debtors",
            "Sundry Creditors",
            "Bank Accounts",
            "Cash-in-hand",
            "Sales Accounts",
            "Purchase Accounts",
            "Direct Expenses",
            "Indirect Expenses",
            "Capital Account",
          ];
    case "companyLedgers":
      return ctx.ledgers && ctx.ledgers.length > 0
        ? ctx.ledgers
        : ["Sales", "Purchase", "Cash", "HDFC Current A/c"];
    case "companyCostCategories":
      return ctx.costCategories && ctx.costCategories.length > 0
        ? ctx.costCategories
        : ["Primary Cost Category"];
    case "companyCostCentres":
      return ctx.costCentres && ctx.costCentres.length > 0
        ? ctx.costCentres
        : ["Head Office"];
    case "companyProfitCentres":
      return ctx.profitCentres && ctx.profitCentres.length > 0
        ? ctx.profitCentres
        : ["Main Division"];
    case "states":
      return ctx.states && ctx.states.length > 0
        ? ctx.states
        : [...STATIC_LOOKUP_LISTS.states];
    default:
      return [...STATIC_LOOKUP_LISTS[key]];
  }
}

function buildMasterStatusFormula(
  columns: MasterColumnSpec[],
  excelRowNum: number,
  entityType: MappableEntityType,
): string {
  const requiredChecks: string[] = [];
  columns.forEach((c, idx) => {
    if (c.tier === "required") {
      const colLet = indexToColLetters(idx);
      requiredChecks.push(`TRIM(${colLet}${excelRowNum})=""`);
    }
  });
  const anyBlankCheck =
    requiredChecks.length > 0
      ? `AND(${columns
          .map((_, idx) => `TRIM(${indexToColLetters(idx)}${excelRowNum})=""`)
          .slice(0, Math.min(4, columns.length))
          .join(",")})`
      : `TRIM(A${excelRowNum})=""`;

  const reqExpr =
    requiredChecks.length > 0 ? `OR(${requiredChecks.join(",")})` : "FALSE";

  const gstinIdx = columns.findIndex((c) => c.key === "gstin");
  const hsnIdx = columns.findIndex((c) => c.key === "hsnSac");
  let extraCheck = `"Ready"`;
  if (gstinIdx >= 0) {
    const gCol = indexToColLetters(gstinIdx);
    extraCheck = `IF(AND(TRIM(${gCol}${excelRowNum})<>"",LEN(TRIM(${gCol}${excelRowNum}))<>15),"GSTIN must be 15 chars","Ready")`;
  } else if (entityType === "goods" && hsnIdx >= 0) {
    const hCol = indexToColLetters(hsnIdx);
    extraCheck = `IF(LEFT(TRIM(${hCol}${excelRowNum}),2)="99","Goods cannot use SAC 99*","Ready")`;
  } else if (entityType === "services" && hsnIdx >= 0) {
    const hCol = indexToColLetters(hsnIdx);
    extraCheck = `IF(AND(TRIM(${hCol}${excelRowNum})<>"",LEFT(TRIM(${hCol}${excelRowNum}),2)<>"99"),"Service SAC must start 99","Ready")`;
  }

  return `IF(${anyBlankCheck},"",IF(${reqExpr},"Missing required field",${extraCheck}))`;
}

/**
 * Generates an upgraded multi-tab Basic or Advanced Excel (.xlsx) master import workbook:
 * - Sheet 1: `Data Entry` (Banner Row 1, Color-coded Tier Headers Row 2, Format Hints Row 3,
 *            Frozen rows 1..3, Sample or Prefilled Rows, Live Status formula & Excel Dropdowns)
 * - Sheet 2: `Field Guide & Rules` (Required/Recommended/Optional rules per column)
 * - Sheet 3: `Reference Lists` (Indian States, GST UQC codes, Live Company Masters)
 * - Hidden Sheet 4: `_Lookups` (`veryHidden`, backing all dropdown validations)
 */
export async function generateMasterTemplateXlsx(
  entityType: MappableEntityType,
  ctx: RichExcelTemplateOptions = {},
): Promise<{ filename: string; buffer: Buffer; spec: SmartTemplateSpec }> {
  const depth: TemplateDepth = ctx.templateDepth ?? "basic";
  const catalog = MASTER_IMPORT_CATALOG[entityType];
  const columns =
    depth === "advanced" ? catalog.advancedColumns : catalog.basicColumns;
  const sampleRows =
    depth === "advanced" ? catalog.advancedSamples : catalog.basicSamples;

  const mode = ctx.mode ?? "blank";
  const includeSampleRows = ctx.includeSampleRows ?? true;
  const headersClean = columns.map((c) => c.header);
  const allHeaders = [...headersClean, "Validation Check"];
  const slug = entityType.replaceAll("_", "-");
  const filename =
    mode === "prefilled"
      ? `indisoftpro-${slug}-${depth}-company-data.xlsx`
      : `indisoftpro-${slug}-${depth}-template.xlsx`;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Indisoftpro";
  workbook.created = new Date();

  // 1. Data Entry worksheet
  const dataSheet = workbook.addWorksheet("Data Entry", {
    views: [{ state: "frozen", ySplit: 3 }],
  });

  // Row 1: Title Banner
  const totalCols = allHeaders.length;
  const bannerRow = dataSheet.addRow([
    `Indisoftpro — ${catalog.titleEn} Import (${depth === "advanced" ? "Advanced Mode" : "Basic Mode"}) · Workspace: ${ctx.companyName || "Your Company"}`,
  ]);
  bannerRow.height = 28;
  dataSheet.mergeCells(1, 1, 1, totalCols);
  const bannerCell = dataSheet.getCell(1, 1);
  bannerCell.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
  bannerCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F172A" },
  };
  bannerCell.alignment = { vertical: "middle", horizontal: "left" };
  bannerCell.protection = { locked: true };

  // Row 2: Color-coded Column Headers
  const headerRow = dataSheet.addRow(allHeaders);
  headerRow.height = 24;
  headerRow.eachCell((cell, colNum) => {
    const colMeta = columns[colNum - 1];
    const bgArgb = !colMeta
      ? "FF334155"
      : colMeta.tier === "required"
        ? "FF1E3A8A"
        : colMeta.tier === "recommended"
          ? "FF0369A1"
          : "FF475569";
    cell.font = { bold: true, size: 10.5, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: bgArgb },
    };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.protection = { locked: true };
  });

  // Row 3: Format Hint Row
  const hintsRow = dataSheet.addRow([
    ...columns.map((c) => c.formatHint),
    "↳ Auto-checks required fields",
  ]);
  hintsRow.height = 22;
  hintsRow.eachCell((cell) => {
    cell.font = { italic: true, size: 9.5, color: { argb: "FF334155" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF1F5F9" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
    cell.protection = { locked: true };
  });

  columns.forEach((c, idx) => {
    dataSheet.getColumn(idx + 1).width = c.width;
  });
  dataSheet.getColumn(totalCols).width = 24;

  dataSheet.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: totalCols },
  };

  // Hidden _Lookups sheet for dynamic Excel Data Validation dropdowns
  const lookupSheet = workbook.addWorksheet("_Lookups", {
    state: "veryHidden",
  });
  const lookupRangeByKey = new Map<TemplateLookupKey, string>();
  let lookupColCounter = 1;

  for (const colMeta of columns) {
    if (!colMeta.lookupKey || lookupRangeByKey.has(colMeta.lookupKey)) {
      continue;
    }
    const values = Array.from(
      new Set(
        resolveLookupValues(colMeta.lookupKey, ctx).filter(
          (v) => v.trim() !== "",
        ),
      ),
    );
    const safeValues = values.length > 0 ? values : ["Standard"];
    const colLetter = indexToColLetters(lookupColCounter - 1);
    lookupSheet.getCell(1, lookupColCounter).value = colMeta.lookupKey;
    safeValues.forEach((v, idx) => {
      lookupSheet.getCell(idx + 2, lookupColCounter).value =
        sanitizeImportedCell(v);
    });
    const lastRow = safeValues.length + 1;
    lookupRangeByKey.set(
      colMeta.lookupKey,
      `'_Lookups'!$${colLetter}$2:$${colLetter}$${lastRow}`,
    );
    lookupColCounter += 1;
  }

  // Write rows starting at Row 4
  const rowsToWrite: string[][] =
    mode === "prefilled" && ctx.existingRows && ctx.existingRows.length > 0
      ? ctx.existingRows
      : includeSampleRows
        ? sampleRows
        : [];

  const DATA_START_ROW = 4;
  const MAX_ENTRY_ROW = Math.max(503, DATA_START_ROW + rowsToWrite.length + 50);

  for (let i = 0; i < rowsToWrite.length; i += 1) {
    const sourceRow = rowsToWrite[i]!;
    const excelRowNum = DATA_START_ROW + i;
    const rowObj = dataSheet.getRow(excelRowNum);
    for (let c = 0; c < columns.length; c += 1) {
      const cell = rowObj.getCell(c + 1);
      cell.value = sanitizeImportedCell(sourceRow[c] ?? "");
      cell.protection = { locked: false };
    }
    const statusCell = rowObj.getCell(totalCols);
    statusCell.value = {
      formula: buildMasterStatusFormula(columns, excelRowNum, entityType),
      result: "Ready",
    };
    statusCell.font = { size: 9.5, color: { argb: "FF15803D" } };
    statusCell.protection = { locked: true };
  }

  for (let r = DATA_START_ROW; r <= MAX_ENTRY_ROW; r += 1) {
    const rowObj = dataSheet.getRow(r);
    for (let c = 0; c < columns.length; c += 1) {
      const cell = rowObj.getCell(c + 1);
      cell.protection = { locked: false };
      const colMeta = columns[c]!;
      const range = colMeta.lookupKey
        ? lookupRangeByKey.get(colMeta.lookupKey)
        : undefined;
      if (range) {
        cell.dataValidation = {
          type: "list",
          allowBlank: colMeta.tier !== "required",
          showInputMessage: true,
          promptTitle: colMeta.header.replace(/\s*\*$/, ""),
          prompt: colMeta.ruleDescription.slice(0, 220),
          formulae: [range],
        };
      }
    }
    if (r >= DATA_START_ROW + rowsToWrite.length) {
      const statusCell = rowObj.getCell(totalCols);
      statusCell.value = {
        formula: buildMasterStatusFormula(columns, r, entityType),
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

  // 2. Field Guide & Rules worksheet
  const guideSheet = workbook.addWorksheet("Field Guide & Rules");
  guideSheet.getColumn(1).width = 28;
  guideSheet.getColumn(2).width = 16;
  guideSheet.getColumn(3).width = 32;
  guideSheet.getColumn(4).width = 58;

  const gTitle = guideSheet.addRow([
    `${catalog.titleEn} — Field Guide & Validation Rules (${depth.toUpperCase()} Mode)`,
  ]);
  gTitle.font = { bold: true, size: 13 };
  guideSheet.addRow([catalog.descriptionEn]);
  guideSheet.addRow([
    `Recommended Import Order Step: #${catalog.dependencyOrder}`,
    `Mode: ${depth === "advanced" ? "Advanced (Full Fields)" : "Basic (Essentials)"}`,
  ]);
  guideSheet.addRow([]);

  const gHeader = guideSheet.addRow([
    "Column Name",
    "Requirement",
    "Format Hint",
    "Rules & Accepted Values",
  ]);
  gHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E3A8A" },
    };
  });

  for (const colMeta of columns) {
    guideSheet.addRow([
      colMeta.header,
      colMeta.tier.toUpperCase(),
      colMeta.formatHint.replace(/^↳\s*/, ""),
      colMeta.ruleDescription,
    ]);
  }
  guideSheet.addRow([]);
  const ruleTitle = guideSheet.addRow(["Important Statutory & ERP Rules"]);
  ruleTitle.font = { bold: true, size: 11 };
  for (const rule of catalog.generalRules) {
    guideSheet.addRow(["•", "Rule", "", rule]);
  }

  // 3. Reference Lists worksheet (human-readable values)
  const refSheet = workbook.addWorksheet("Reference Lists");
  refSheet.getColumn(1).width = 34;
  refSheet.getColumn(2).width = 28;
  refSheet.getColumn(3).width = 26;
  refSheet.getColumn(4).width = 24;
  refSheet.getColumn(5).width = 26;
  refSheet.getColumn(6).width = 28;
  refSheet.getColumn(7).width = 26;

  const refHeader = refSheet.addRow([
    "Indian State Code & Name",
    "GST UQC Code (CBIC)",
    "Company Stock Groups",
    "Company Units",
    "Company Godowns",
    "Company Profit Centres",
    "Company Cost Categories",
  ]);
  refHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
  });

  const cGroups = ctx.stockGroups ?? [];
  const cUnits = ctx.units ?? [];
  const cGodowns = ctx.godowns ?? [];
  const cProfitCentres = ctx.profitCentres ?? [];
  const cCostCategories = ctx.costCategories ?? [];
  const maxRefRows = Math.max(
    STANDARD_INDIAN_STATES_AND_CODES.length,
    OFFICIAL_GST_UQC_LIST.length,
    cGroups.length,
    cUnits.length,
    cGodowns.length,
    cProfitCentres.length,
    cCostCategories.length,
  );
  for (let i = 0; i < maxRefRows; i += 1) {
    refSheet.addRow([
      STANDARD_INDIAN_STATES_AND_CODES[i] ?? "",
      OFFICIAL_GST_UQC_LIST[i]?.label ?? "",
      cGroups[i] ?? "",
      cUnits[i] ?? "",
      cGodowns[i] ?? "",
      cProfitCentres[i] ?? "",
      cCostCategories[i] ?? "",
    ]);
  }

  const rawBuffer = await workbook.xlsx.writeBuffer();
  return {
    filename,
    buffer: Buffer.from(rawBuffer),
    spec: {
      sheetName: "Data Entry",
      filename,
      headers: columns.map((c) => c.header.replace(/\s*\*$/, "")),
      exampleRows: sampleRows,
      dropdownsByColumnIndex: {},
    },
  };
}
