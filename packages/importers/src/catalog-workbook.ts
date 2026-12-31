import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import {
  OFFICIAL_GST_UQC_LIST,
  formatImportUnitRoleLabel,
  normalizeImportUnitRoleLabel,
  type ItemUnitRole,
  type WorkbookOpeningAllocationRow,
  type WorkbookUnitConversionRow,
} from "@coridawn/services/stock";
import { sanitizeImportedCell } from "./index";
import { deriveCatalogItemHeaders } from "./registry-derived";

export const CATALOG_WORKBOOK_VERSION = "3.1";
export const SUPPORTED_CATALOG_WORKBOOK_VERSIONS = ["3.0", "3.1"] as const;
export const CATALOG_META_SIGNATURE = "INDISOFTPRO_TEMPLATE";

export type CatalogWorkbookMode = "basic" | "advanced";

export interface CatalogHierarchySeedRow {
  name: string;
  parentName?: string | null;
  fullPath?: string | null;
  isExisting?: boolean;
}

export interface CatalogUnitSeedRow {
  name: string;
  symbol: string;
  uqc?: string | null;
  decimalPlaces?: number;
  isSimple?: boolean;
}

export interface CatalogGodownSeedRow {
  name: string;
  parentName?: string | null;
  godownType?: string | null;
  allowDirectStock?: boolean;
}

export interface CatalogExistingItemRow {
  name: string;
  itemType?: string | null;
  groupPath?: string | null;
  categoryPath?: string | null;
  baseUnitSymbol: string;
  sellingPrice?: string | null;
  buyingPrice?: string | null;
  hsnSac?: string | null;
  gstRate?: string | null;
  openingQuantity?: string | null;
  openingRate?: string | null;
  godownName?: string | null;
  sku?: string | null;
  alias?: string | null;
  brand?: string | null;
  barcode?: string | null;
  altUnit1?: string | null;
  altFactor1?: string | null;
  altRole1?: ItemUnitRole | string | null;
  altUnit2?: string | null;
  altFactor2?: string | null;
  altRole2?: ItemUnitRole | string | null;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnit?: string | null;
  reorderMin?: string | null;
  reorderMax?: string | null;
  reorderLevel?: string | null;
  reorderMinOrderQty?: string | null;
  reorderMaxOrderQty?: string | null;
  batchTracking?: boolean;
  expiryTracking?: boolean;
  shelfLifeDays?: number | null;
  expiryAlertDays?: number | null;
  openingBatch?: string | null;
  openingMfgDate?: string | null;
  openingExpiryDate?: string | null;
  cessRate?: string | null;
  taxability?: string | null;
  taxInclusive?: boolean;
  reverseCharge?: boolean;
  itcEligibility?: string | null;
  defaultCostCentre?: string | null;
  defaultProfitCentre?: string | null;
  mrp?: string | null;
  description?: string | null;
}

export interface CatalogConversionSeedRow {
  itemName: string;
  itemSku?: string | null;
  altUnitSymbol: string;
  baseUnitSymbol: string;
  factor: string;
  role?: ItemUnitRole | string | null;
}

export interface CatalogOpeningSplitSeedRow {
  itemName: string;
  itemSku?: string | null;
  godownName: string;
  batchName?: string | null;
  manufacturingDate?: string | null;
  expiryDate?: string | null;
  quantity: string;
  unitSymbol?: string | null;
  rate: string;
}

export interface CatalogWorkbookContext {
  companyId: string;
  companyName: string;
  mode?: CatalogWorkbookMode;
  populated?: boolean;
  stockGroups?: CatalogHierarchySeedRow[];
  stockCategories?: CatalogHierarchySeedRow[];
  units?: CatalogUnitSeedRow[];
  godowns?: CatalogGodownSeedRow[];
  costCentres?: string[];
  profitCentres?: string[];
  existingItems?: CatalogExistingItemRow[];
  existingConversions?: CatalogConversionSeedRow[];
  existingOpeningSplits?: CatalogOpeningSplitSeedRow[];
}

export interface GeneratedCatalogWorkbook {
  filename: string;
  buffer: Buffer;
  mode: CatalogWorkbookMode;
  populated: boolean;
  companyHash: string;
  catalogHash: string;
  headers: string[];
  cacheHit: boolean;
}

export class CatalogTemplateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogTemplateValidationError";
  }
}

export const BASIC_ITEM_COLUMNS: readonly string[] = [
  "Item name *",
  "Type",
  "Stock group",
  "Category",
  "Base unit *",
  "Selling price",
  "Purchase price",
  "HSN/SAC",
  "GST rate",
  "Opening quantity",
  "Opening rate",
  "Godown",
];

export const ADVANCED_ITEM_COLUMNS: readonly string[] = [
  ...BASIC_ITEM_COLUMNS,
  "SKU / Item code",
  "Alias",
  "Brand",
  "Barcode",
  "Alternate unit 1",
  "Alt 1 factor (1 alt = × base)",
  "Alternate unit 2",
  "Alt 2 factor (1 alt = × base)",
  "Reorder level",
  "Min order qty",
  "Batch tracking",
  "Expiry tracking",
  "Cess %",
  "GST applicability",
  "Sales rate incl. tax",
  "Reverse charge (RCM)",
  "ITC eligibility",
  "Default cost centre",
  "Default profit centre",
  "MRP",
  "Description",
  "Max order qty",
  "Shelf life (days)",
  "Expiry alert (days)",
  "Opening batch",
  "Mfg date",
  "Expiry date",
  "Alt 1 used for",
  "Alt 2 used for",
  "Default purchase unit",
  "Default sales unit",
];

export const REGISTRY_BASIC_ITEM_COLUMNS: readonly string[] =
  deriveCatalogItemHeaders(BASIC_ITEM_COLUMNS, "basic");

export const REGISTRY_ADVANCED_ITEM_COLUMNS: readonly string[] =
  deriveCatalogItemHeaders(ADVANCED_ITEM_COLUMNS, "advanced");

const CATALOG_WORKBOOK_CACHE = new Map<
  string,
  Omit<GeneratedCatalogWorkbook, "cacheHit">
>();
const MAX_CATALOG_CACHE = 64;

function colLetter(zeroIdx: number): string {
  let n = zeroIdx + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function computeCompanySignatureHash(companyId: string): string {
  return createHash("sha256")
    .update(`indisoftpro:company:${companyId}`)
    .digest("hex")
    .slice(0, 16);
}

export function computeCatalogVersionHash(ctx: CatalogWorkbookContext): string {
  const payload = {
    v: CATALOG_WORKBOOK_VERSION,
    companyId: ctx.companyId,
    companyName: ctx.companyName,
    mode: ctx.mode ?? "basic",
    populated: Boolean(ctx.populated),
    stockGroups: (ctx.stockGroups ?? []).map((g) => [
      g.name,
      g.parentName ?? "",
      g.fullPath ?? "",
    ]),
    stockCategories: (ctx.stockCategories ?? []).map((c) => [
      c.name,
      c.parentName ?? "",
      c.fullPath ?? "",
    ]),
    units: (ctx.units ?? []).map((u) => [
      u.name,
      u.symbol,
      u.uqc ?? "",
      u.decimalPlaces ?? 0,
    ]),
    godowns: (ctx.godowns ?? []).map((g) => [
      g.name,
      g.parentName ?? "",
      g.godownType ?? "",
    ]),
    costCentres: ctx.costCentres ?? [],
    profitCentres: ctx.profitCentres ?? [],
    existingItems: (ctx.existingItems ?? []).map((i) => [
      i.name,
      i.sku ?? "",
      i.baseUnitSymbol,
      i.sellingPrice ?? "",
      i.buyingPrice ?? "",
      i.gstRate ?? "",
      i.altUnit1 ?? "",
      i.altFactor1 ?? "",
      i.altRole1 ?? "",
      i.defaultPurchaseUnit ?? "",
      i.defaultSalesUnit ?? "",
      i.reorderLevel ?? i.reorderMin ?? "",
      i.reorderMinOrderQty ?? "",
      i.reorderMaxOrderQty ?? i.reorderMax ?? "",
      i.shelfLifeDays ?? "",
      i.expiryAlertDays ?? "",
    ]),
    existingConversions: ctx.existingConversions ?? [],
    existingOpeningSplits: ctx.existingOpeningSplits ?? [],
  };
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 16);
}

/** Deterministic README section rows exported for golden-file verification. */
export function buildCatalogReadmeLines(
  mode: CatalogWorkbookMode,
): Array<[string, string]> {
  return [
    ["Template Version", CATALOG_WORKBOOK_VERSION],
    [
      "Workbook Mode",
      mode === "advanced"
        ? "Advanced (43 item columns + Unit Conversions + Opening Stock)"
        : "Basic (12 essential item columns)",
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
}

function deduplicateUnits(
  units: readonly CatalogUnitSeedRow[],
): CatalogUnitSeedRow[] {
  const seen = new Set<string>();
  const out: CatalogUnitSeedRow[] = [];
  for (const u of units) {
    const key = (u.symbol || u.name).trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: u.name.trim(),
      symbol: (u.symbol || u.name).trim(),
      uqc: u.uqc ?? "OTH",
      decimalPlaces: u.decimalPlaces ?? 0,
      isSimple: u.isSimple ?? true,
    });
  }
  return out;
}

export async function generateCatalogWorkbookXlsx(
  ctx: CatalogWorkbookContext,
): Promise<GeneratedCatalogWorkbook> {
  const mode: CatalogWorkbookMode = ctx.mode ?? "basic";
  const populated = Boolean(ctx.populated);
  const companyHash = computeCompanySignatureHash(ctx.companyId);
  const catalogHash = computeCatalogVersionHash({ ...ctx, mode, populated });
  const cacheKey = `${ctx.companyId}:${mode}:${populated ? "data" : "blank"}:${catalogHash}`;

  const cached = CATALOG_WORKBOOK_CACHE.get(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  const slugName =
    ctx.companyName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "company";
  const filename = populated
    ? `coridawn-${slugName}-catalog-${mode}.xlsx`
    : `coridawn-catalog-${mode}-template.xlsx`;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Coridawn";
  workbook.created = new Date();

  const headers =
    mode === "advanced" ? [...ADVANCED_ITEM_COLUMNS] : [...BASIC_ITEM_COLUMNS];

  // Normalize master seeds cleanly
  const dedupedUnits = deduplicateUnits(
    ctx.units && ctx.units.length > 0
      ? ctx.units
      : [
          {
            name: "Numbers",
            symbol: "NOS",
            uqc: "NOS",
            decimalPlaces: 0,
            isSimple: true,
          },
          {
            name: "Pieces",
            symbol: "PCS",
            uqc: "PCS",
            decimalPlaces: 0,
            isSimple: true,
          },
          {
            name: "Kilograms",
            symbol: "KGS",
            uqc: "KGS",
            decimalPlaces: 3,
            isSimple: true,
          },
          {
            name: "Box",
            symbol: "BOX",
            uqc: "BOX",
            decimalPlaces: 0,
            isSimple: true,
          },
        ],
  );
  const unitNamesList = dedupedUnits.map((u) => u.symbol || u.name);

  const groupsSeed: CatalogHierarchySeedRow[] =
    ctx.stockGroups && ctx.stockGroups.length > 0
      ? ctx.stockGroups.map((g) => ({ ...g, isExisting: true }))
      : [
          {
            name: "Primary",
            parentName: null,
            fullPath: "Primary",
            isExisting: true,
          },
        ];
  const groupPathsList = Array.from(
    new Set(
      groupsSeed.map((g) => (g.fullPath || g.name).trim()).filter(Boolean),
    ),
  );

  const categoriesSeed: CatalogHierarchySeedRow[] =
    ctx.stockCategories && ctx.stockCategories.length > 0
      ? ctx.stockCategories.map((c) => ({ ...c, isExisting: true }))
      : [
          {
            name: "General",
            parentName: null,
            fullPath: "General",
            isExisting: true,
          },
        ];
  const categoryPathsList = Array.from(
    new Set(
      categoriesSeed.map((c) => (c.fullPath || c.name).trim()).filter(Boolean),
    ),
  );

  const godownsSeed: CatalogGodownSeedRow[] =
    ctx.godowns && ctx.godowns.length > 0
      ? ctx.godowns
      : [
          {
            name: "Main Location",
            godownType: "standard",
            allowDirectStock: true,
          },
        ];
  const godownNamesList = Array.from(
    new Set(
      godownsSeed
        .filter((g) => g.allowDirectStock !== false)
        .map((g) => g.name.trim())
        .filter(Boolean),
    ),
  );
  if (godownNamesList.length === 0) godownNamesList.push("Main Location");

  const gstRatesList = ["0", "0.25", "3", "5", "12", "18", "28"];
  const yesNoList = ["Yes", "No"];
  const itemTypesList = ["goods", "service"];
  const unitRolesList = [
    formatImportUnitRoleLabel("both"),
    formatImportUnitRoleLabel("purchase"),
    formatImportUnitRoleLabel("sales"),
    formatImportUnitRoleLabel("packaging"),
  ];

  // 1. README worksheet
  const readmeWs = workbook.addWorksheet("README");
  readmeWs.getColumn(1).width = 34;
  readmeWs.getColumn(2).width = 96;
  const rTitle = readmeWs.addRow([
    `Coridawn Dynamic Stock Catalog Workbook (${mode.toUpperCase()} Mode)`,
    `Workspace: ${ctx.companyName}`,
  ]);
  rTitle.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  rTitle.eachCell((c) => {
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
  });
  for (const [topic, detail] of buildCatalogReadmeLines(mode)) {
    const row = readmeWs.addRow([topic, detail]);
    row.getCell(1).font = { bold: true, size: 10.5 };
    row.getCell(2).alignment = { wrapText: true };
  }
  await readmeWs.protect("", {
    selectLockedCells: true,
    selectUnlockedCells: true,
  });

  // 2. Items worksheet
  const itemsWs = workbook.addWorksheet("Items", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const totalItemCols = headers.length;
  const itemHeaderRow = itemsWs.addRow(headers);
  itemHeaderRow.height = 24;
  itemHeaderRow.eachCell((cell, colNum) => {
    const isReq = headers[colNum - 1]?.includes("*");
    cell.font = { bold: true, size: 10.5, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: isReq ? "FF1E3A8A" : colNum <= 12 ? "FF0369A1" : "FF334155",
      },
    };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.protection = { locked: true };
  });

  const itemColWidths = [
    30,
    12,
    28,
    24,
    14,
    15,
    15,
    14,
    11,
    16,
    15,
    22,
    ...(mode === "advanced"
      ? [
          18, 16, 18, 18, 16, 20, 16, 20, 14, 14, 14, 14, 10, 18, 18, 20, 18,
          20, 20, 15, 34, 14, 15, 16, 16, 14, 14, 18, 18, 20, 20,
        ]
      : []),
  ];
  itemColWidths.forEach((w, idx) => {
    itemsWs.getColumn(idx + 1).width = w;
  });

  const existingItems = ctx.existingItems ?? [];
  const itemsStartRow = populated ? 2 : 3;
  const maxEntryRow = Math.max(502, itemsStartRow + existingItems.length + 50);

  if (!populated) {
    const exValues: string[] = [
      "Example: Brass Ball Valve 15mm",
      "goods",
      groupPathsList[0] ?? "Primary",
      categoryPathsList[0] ?? "General",
      unitNamesList[0] ?? "NOS",
      "250.00",
      "180.00",
      "8481",
      "18",
      "10",
      "180.00",
      godownNamesList[0] ?? "Main Location",
      ...(mode === "advanced"
        ? [
            "EX-BV-15",
            "BV15",
            "Zoloto",
            "8901234560011",
            unitNamesList.find((u) => u !== unitNamesList[0]) ?? "BOX",
            "12",
            "",
            "",
            "10",
            "20",
            "No",
            "No",
            "0",
            "taxable",
            "No",
            "No",
            "eligible",
            ctx.costCentres?.[0] ?? "",
            ctx.profitCentres?.[0] ?? "",
            "295.00",
            "Sample example row (skipped automatically on import)",
            "200",
            "",
            "30",
            "",
            "",
            "",
            formatImportUnitRoleLabel("purchase"),
            "",
            unitNamesList.find((u) => u !== unitNamesList[0]) ?? "BOX",
            unitNamesList[0] ?? "NOS",
          ]
        : []),
    ];
    const exRow = itemsWs.getRow(2);
    exValues.forEach((v, cIdx) => {
      const c = exRow.getCell(cIdx + 1);
      c.value = sanitizeImportedCell(v);
      c.font = { italic: true, size: 9.5, color: { argb: "FF64748B" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF8FAFC" },
      };
      c.protection = { locked: false };
    });
  } else {
    for (let i = 0; i < existingItems.length; i += 1) {
      const it = existingItems[i]!;
      const rowNum = 2 + i;
      const rowVals: Array<string | number> = [
        sanitizeImportedCell(it.name),
        sanitizeImportedCell(it.itemType === "service" ? "service" : "goods"),
        sanitizeImportedCell(it.groupPath || "Primary"),
        sanitizeImportedCell(it.categoryPath || ""),
        sanitizeImportedCell(it.baseUnitSymbol || "NOS"),
        it.sellingPrice ? Number(it.sellingPrice) : "",
        it.buyingPrice ? Number(it.buyingPrice) : "",
        sanitizeImportedCell(it.hsnSac ?? ""),
        it.gstRate ?? "0",
        it.openingQuantity ? Number(it.openingQuantity) : 0,
        it.openingRate ? Number(it.openingRate) : 0,
        sanitizeImportedCell(it.godownName ?? godownNamesList[0] ?? ""),
        ...(mode === "advanced"
          ? [
              sanitizeImportedCell(it.sku ?? ""),
              sanitizeImportedCell(it.alias ?? ""),
              sanitizeImportedCell(it.brand ?? ""),
              sanitizeImportedCell(it.barcode ?? ""),
              sanitizeImportedCell(it.altUnit1 ?? ""),
              it.altFactor1 ? Number(it.altFactor1) : "",
              sanitizeImportedCell(it.altUnit2 ?? ""),
              it.altFactor2 ? Number(it.altFactor2) : "",
              (it.reorderLevel ?? it.reorderMin)
                ? Number(it.reorderLevel ?? it.reorderMin)
                : "",
              it.reorderMinOrderQty ? Number(it.reorderMinOrderQty) : "",
              it.batchTracking ? "Yes" : "No",
              it.expiryTracking ? "Yes" : "No",
              it.cessRate ?? "0",
              sanitizeImportedCell(it.taxability ?? "taxable"),
              it.taxInclusive ? "Yes" : "No",
              it.reverseCharge ? "Yes" : "No",
              sanitizeImportedCell(it.itcEligibility ?? "eligible"),
              sanitizeImportedCell(it.defaultCostCentre ?? ""),
              sanitizeImportedCell(it.defaultProfitCentre ?? ""),
              it.mrp ? Number(it.mrp) : "",
              sanitizeImportedCell(it.description ?? ""),
              (it.reorderMaxOrderQty ?? it.reorderMax)
                ? Number(it.reorderMaxOrderQty ?? it.reorderMax)
                : "",
              it.shelfLifeDays ?? "",
              it.expiryAlertDays ?? 30,
              sanitizeImportedCell(it.openingBatch ?? ""),
              sanitizeImportedCell(it.openingMfgDate ?? ""),
              sanitizeImportedCell(it.openingExpiryDate ?? ""),
              it.altUnit1
                ? formatImportUnitRoleLabel(
                    normalizeImportUnitRoleLabel(it.altRole1),
                  )
                : "",
              it.altUnit2
                ? formatImportUnitRoleLabel(
                    normalizeImportUnitRoleLabel(it.altRole2),
                  )
                : "",
              sanitizeImportedCell(it.defaultPurchaseUnit ?? ""),
              sanitizeImportedCell(it.defaultSalesUnit ?? ""),
            ]
          : []),
      ];
      const rowObj = itemsWs.getRow(rowNum);
      rowVals.forEach((val, cIdx) => {
        const cell = rowObj.getCell(cIdx + 1);
        cell.value = val;
        cell.protection = { locked: false };
      });
    }
  }

  // Number formats + Excel data validations across entry range
  const moneyCols = mode === "advanced" ? [6, 7, 11, 32] : [6, 7, 11];
  const qtyCols = mode === "advanced" ? [10, 21, 22, 34] : [10];
  const factorCols = mode === "advanced" ? [18, 20] : [];

  for (let r = itemsStartRow; r <= maxEntryRow; r += 1) {
    const rowObj = itemsWs.getRow(r);
    for (let c = 1; c <= totalItemCols; c += 1) {
      const cell = rowObj.getCell(c);
      cell.protection = { locked: false };
      if (moneyCols.includes(c)) {
        cell.numFmt = '"₹"#,##0.00';
        cell.dataValidation = {
          type: "decimal",
          operator: "greaterThanOrEqual",
          allowBlank: true,
          formulae: [0],
          errorTitle: "Non-negative value required",
          error: "Enter a value greater than or equal to 0.",
        };
      } else if (qtyCols.includes(c)) {
        cell.numFmt = "0.####";
        cell.dataValidation = {
          type: "decimal",
          operator: "greaterThanOrEqual",
          allowBlank: true,
          formulae: [0],
          errorTitle: "Non-negative quantity required",
          error: "Quantity cannot be negative.",
        };
      } else if (factorCols.includes(c)) {
        cell.numFmt = "0.######";
        const ref = `${colLetter(c - 1)}${r}`;
        cell.dataValidation = {
          type: "custom",
          allowBlank: true,
          formulae: [`AND(ISNUMBER(${ref}),${ref}>0,ROUND(${ref},6)=${ref})`],
          showInputMessage: true,
          promptTitle: "Alternate Unit Factor",
          prompt:
            "1 Alternate Unit = Factor × Base Unit (> 0, up to 6 decimals).",
          errorTitle: "Invalid factor",
          error: "Factor must be > 0 with at most 6 decimal places.",
        };
      }
    }
    rowObj.getCell(2).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ["=ItemTypes"],
    };
    rowObj.getCell(3).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ["=GroupPaths"],
    };
    rowObj.getCell(4).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ["=CategoryPaths"],
    };
    rowObj.getCell(5).dataValidation = {
      type: "list",
      allowBlank: false,
      formulae: ["=UnitNames"],
    };
    rowObj.getCell(8).dataValidation = {
      type: "custom",
      allowBlank: true,
      formulae: [
        `OR(LEN(TRIM(H${r}))=0,AND(ISNUMBER(VALUE(H${r})),OR(LEN(TRIM(H${r}))=4,LEN(TRIM(H${r}))=6,LEN(TRIM(H${r}))=8)))`,
      ],
      errorTitle: "Invalid HSN/SAC",
      error: "HSN/SAC must be 4, 6, or 8 numeric digits.",
    };
    rowObj.getCell(9).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ["=GstRates"],
    };
    rowObj.getCell(12).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ["=GodownNames"],
    };
    if (mode === "advanced") {
      rowObj.getCell(17).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitNames"],
      };
      rowObj.getCell(19).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitNames"],
      };
      rowObj.getCell(23).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=YesNo"],
      };
      rowObj.getCell(24).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=YesNo"],
      };
      rowObj.getCell(27).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=YesNo"],
      };
      rowObj.getCell(28).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=YesNo"],
      };
      rowObj.getCell(34).dataValidation = {
        type: "custom",
        allowBlank: true,
        formulae: [
          `AND(OR(LEN(TRIM(AH${r}))=0,AND(ISNUMBER(AH${r}),AH${r}>=0)),OR(LEN(TRIM(AH${r}))=0,LEN(TRIM(V${r}))=0,AH${r}>=V${r}))`,
        ],
        errorTitle: "Invalid max order cap",
        error: "Max order qty must be >= Min order qty.",
      };
      rowObj.getCell(35).numFmt = "0";
      rowObj.getCell(35).dataValidation = {
        type: "whole",
        operator: "greaterThanOrEqual",
        allowBlank: true,
        formulae: [0],
        errorTitle: "Invalid shelf life",
        error: "Shelf life days must be a whole number >= 0.",
      };
      rowObj.getCell(36).numFmt = "0";
      rowObj.getCell(36).dataValidation = {
        type: "whole",
        operator: "greaterThanOrEqual",
        allowBlank: true,
        formulae: [0],
        errorTitle: "Invalid expiry alert",
        error: "Expiry alert days must be a whole number >= 0.",
      };
      rowObj.getCell(38).numFmt = "yyyy-mm-dd";
      rowObj.getCell(39).numFmt = "yyyy-mm-dd";
      rowObj.getCell(39).dataValidation = {
        type: "custom",
        allowBlank: true,
        formulae: [
          `OR(LEN(TRIM(AL${r}))=0,LEN(TRIM(AM${r}))=0,AM${r}>=AL${r})`,
        ],
        errorTitle: "Invalid expiry date",
        error: "Expiry date cannot be earlier than Mfg date.",
      };
      rowObj.getCell(40).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitRoles"],
      };
      rowObj.getCell(41).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitRoles"],
      };
      rowObj.getCell(42).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitNames"],
      };
      rowObj.getCell(43).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitNames"],
      };
    }
  }

  itemsWs.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: totalItemCols },
  };

  // COUNTIF conditional formatting: duplicate Item names, duplicate SKUs, missing required
  itemsWs.addConditionalFormatting({
    ref: `A${itemsStartRow}:A${maxEntryRow}`,
    rules: [
      {
        type: "expression",
        priority: 1,
        formulae: [
          `AND(TRIM(A${itemsStartRow})<>"",COUNTIF($A$${itemsStartRow}:$A$${maxEntryRow},A${itemsStartRow})>1)`,
        ],
        style: {
          fill: {
            type: "pattern",
            pattern: "solid",
            bgColor: { argb: "FFFEE2E2" },
          },
          font: { color: { argb: "FF991B1B" }, bold: true },
        },
      },
    ],
  });
  itemsWs.addConditionalFormatting({
    ref: `A${itemsStartRow}:E${maxEntryRow}`,
    rules: [
      {
        type: "expression",
        priority: 2,
        formulae: [
          `AND(COUNTA($A${itemsStartRow}:$${colLetter(totalItemCols - 1)}${itemsStartRow})>0,OR(TRIM($A${itemsStartRow})="",TRIM($E${itemsStartRow})=""))`,
        ],
        style: {
          fill: {
            type: "pattern",
            pattern: "solid",
            bgColor: { argb: "FFFEF3C7" },
          },
        },
      },
    ],
  });
  if (mode === "advanced") {
    itemsWs.addConditionalFormatting({
      ref: `M${itemsStartRow}:M${maxEntryRow}`,
      rules: [
        {
          type: "expression",
          priority: 3,
          formulae: [
            `AND(TRIM(M${itemsStartRow})<>"",COUNTIF($M$${itemsStartRow}:$M$${maxEntryRow},M${itemsStartRow})>1)`,
          ],
          style: {
            fill: {
              type: "pattern",
              pattern: "solid",
              bgColor: { argb: "FFFEE2E2" },
            },
            font: { color: { argb: "FF991B1B" }, bold: true },
          },
        },
      ],
    });
  }

  await itemsWs.protect("", {
    selectLockedCells: true,
    selectUnlockedCells: true,
    formatColumns: true,
    formatRows: true,
    insertRows: true,
    deleteRows: true,
    sort: true,
    autoFilter: true,
  });

  // 3. Stock Groups & 4. Stock Categories sheets with dynamic Level & Full path formulas
  const buildHierarchySheet = async (
    sheetName: string,
    seedRows: CatalogHierarchySeedRow[],
  ) => {
    const ws = workbook.addWorksheet(sheetName, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const hRow = ws.addRow(["Name *", "Parent", "Level", "Full path"]);
    hRow.height = 24;
    hRow.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0F172A" },
      };
      c.protection = { locked: true };
    });
    ws.getColumn(1).width = 28;
    ws.getColumn(2).width = 28;
    ws.getColumn(3).width = 10;
    ws.getColumn(4).width = 48;

    const sheetMaxRow = Math.max(502, seedRows.length + 50);
    for (let i = 0; i < seedRows.length; i += 1) {
      const rIdx = 2 + i;
      const item = seedRows[i]!;
      const row = ws.getRow(rIdx);
      const c1 = row.getCell(1);
      const c2 = row.getCell(2);
      const c3 = row.getCell(3);
      const c4 = row.getCell(4);
      c1.value = sanitizeImportedCell(item.name);
      c2.value = sanitizeImportedCell(item.parentName ?? "");
      c1.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF1F5F9" },
      };
      c2.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF1F5F9" },
      };
      c1.protection = { locked: true };
      c2.protection = { locked: true };

      const computedFull =
        item.fullPath ||
        (item.parentName ? `${item.parentName} > ${item.name}` : item.name);
      const computedLevel = computedFull.split(" > ").length;
      c3.value = {
        formula: `IF(TRIM(A${rIdx})="","",LEN(D${rIdx})-LEN(SUBSTITUTE(D${rIdx}," > ",""))+1)`,
        result: computedLevel,
      };
      c4.value = {
        formula: `IF(TRIM(A${rIdx})="","",IF(TRIM(B${rIdx})="",A${rIdx},IFERROR(INDEX($D$2:$D$${sheetMaxRow},MATCH(B${rIdx},$A$2:$A$${sheetMaxRow},0))&" > "&A${rIdx},B${rIdx}&" > "&A${rIdx})))`,
        result: computedFull,
      };
      c3.protection = { locked: true };
      c4.protection = { locked: true };
    }

    for (let rIdx = 2 + seedRows.length; rIdx <= sheetMaxRow; rIdx += 1) {
      const row = ws.getRow(rIdx);
      row.getCell(1).protection = { locked: false };
      row.getCell(2).protection = { locked: false };
      row.getCell(2).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: [`=$A$2:$A$${sheetMaxRow}`],
      };
      row.getCell(3).value = {
        formula: `IF(TRIM(A${rIdx})="","",LEN(D${rIdx})-LEN(SUBSTITUTE(D${rIdx}," > ",""))+1)`,
        result: "",
      };
      row.getCell(3).protection = { locked: true };
      row.getCell(4).value = {
        formula: `IF(TRIM(A${rIdx})="","",IF(TRIM(B${rIdx})="",A${rIdx},IFERROR(INDEX($D$2:$D$${sheetMaxRow},MATCH(B${rIdx},$A$2:$A$${sheetMaxRow},0))&" > "&A${rIdx},B${rIdx}&" > "&A${rIdx})))`,
        result: "",
      };
      row.getCell(4).protection = { locked: true };
    }

    await ws.protect("", {
      selectLockedCells: true,
      selectUnlockedCells: true,
      insertRows: true,
      deleteRows: true,
      sort: true,
      autoFilter: true,
    });
  };

  await buildHierarchySheet("Stock Groups", groupsSeed);
  await buildHierarchySheet("Stock Categories", categoriesSeed);

  // 5. Units worksheet
  const unitsWs = workbook.addWorksheet("Units", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const uHdr = unitsWs.addRow([
    "Name *",
    "Symbol *",
    "GST UQC",
    "Decimals",
    "Unit type",
  ]);
  uHdr.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
    c.protection = { locked: true };
  });
  unitsWs.getColumn(1).width = 24;
  unitsWs.getColumn(2).width = 14;
  unitsWs.getColumn(3).width = 14;
  unitsWs.getColumn(4).width = 12;
  unitsWs.getColumn(5).width = 16;
  dedupedUnits.forEach((u) => {
    const r = unitsWs.addRow([
      sanitizeImportedCell(u.name),
      sanitizeImportedCell(u.symbol),
      sanitizeImportedCell(u.uqc ?? "OTH"),
      u.decimalPlaces ?? 0,
      u.isSimple === false ? "compound" : "simple",
    ]);
    r.eachCell((c) => {
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF1F5F9" },
      };
    });
  });

  // 6. Unit Conversions worksheet (Advanced mode only)
  if (mode === "advanced") {
    const convWs = workbook.addWorksheet("Unit Conversions", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const cHdr = convWs.addRow([
      "Item name / SKU *",
      "Alternate unit *",
      "Base unit *",
      "Factor (1 alt = factor × base) *",
      "Used for",
    ]);
    cHdr.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1E3A8A" },
      };
      c.protection = { locked: true };
    });
    convWs.getColumn(1).width = 30;
    convWs.getColumn(2).width = 20;
    convWs.getColumn(3).width = 20;
    convWs.getColumn(4).width = 32;
    convWs.getColumn(5).width = 20;

    const existingConvs = ctx.existingConversions ?? [];
    existingConvs.forEach((cv) => {
      convWs.addRow([
        sanitizeImportedCell(cv.itemSku || cv.itemName),
        sanitizeImportedCell(cv.altUnitSymbol),
        sanitizeImportedCell(cv.baseUnitSymbol),
        Number(cv.factor),
        formatImportUnitRoleLabel(normalizeImportUnitRoleLabel(cv.role)),
      ]);
    });
    const convMax = Math.max(202, existingConvs.length + 50);
    for (let r = 2; r <= convMax; r += 1) {
      const row = convWs.getRow(r);
      row.getCell(2).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitNames"],
      };
      row.getCell(3).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitNames"],
      };
      row.getCell(4).numFmt = "0.######";
      row.getCell(4).dataValidation = {
        type: "custom",
        allowBlank: true,
        formulae: [`AND(ISNUMBER(D${r}),D${r}>0,ROUND(D${r},6)=D${r})`],
      };
      row.getCell(5).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitRoles"],
      };
    }
  }

  // 7. Godowns worksheet
  const gdWs = workbook.addWorksheet("Godowns", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const gHdr = gdWs.addRow([
    "Name *",
    "Parent",
    "Godown type",
    "Allow direct stock",
  ]);
  gHdr.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
  });
  gdWs.getColumn(1).width = 28;
  gdWs.getColumn(2).width = 24;
  gdWs.getColumn(3).width = 24;
  gdWs.getColumn(4).width = 20;
  godownsSeed.forEach((g) => {
    gdWs.addRow([
      sanitizeImportedCell(g.name),
      sanitizeImportedCell(g.parentName ?? ""),
      sanitizeImportedCell(g.godownType ?? "standard"),
      g.allowDirectStock === false ? "No" : "Yes",
    ]);
  });

  // 7b. Opening Stock worksheet (Advanced mode only — Multi-Godown & Multi-Batch Splits)
  if (mode === "advanced") {
    const osWs = workbook.addWorksheet("Opening Stock", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const osHeaders = [
      "Item name / SKU *",
      "Godown *",
      "Batch number",
      "Mfg date (YYYY-MM-DD)",
      "Expiry date (YYYY-MM-DD)",
      "Quantity *",
      "Unit",
      "Rate *",
      "Opening value (auto)",
    ];
    const osHdr = osWs.addRow(osHeaders);
    osHdr.height = 24;
    osHdr.eachCell((c, colNum) => {
      const isReq = osHeaders[colNum - 1]?.includes("*");
      c.font = { bold: true, size: 10.5, color: { argb: "FFFFFFFF" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: isReq ? "FF1E3A8A" : colNum === 9 ? "FF0F172A" : "FF334155",
        },
      };
      c.protection = { locked: true };
    });
    [28, 22, 18, 20, 20, 14, 14, 15, 20].forEach((w, idx) => {
      osWs.getColumn(idx + 1).width = w;
    });

    const existingSplits = ctx.existingOpeningSplits ?? [];
    const osStartRow = populated ? 2 : 3;
    const osMaxRow = Math.max(502, osStartRow + existingSplits.length + 50);

    if (!populated) {
      const altExUnit =
        unitNamesList.find((u) => u !== unitNamesList[0]) ??
        unitNamesList[0] ??
        "NOS";
      const exRow = osWs.getRow(2);
      const exVals: Array<
        string | number | { formula: string; result: number }
      > = [
        "Example: Brass Ball Valve 15mm",
        godownNamesList[0] ?? "Main Location",
        "BATCH-26-A",
        "2026-03-01",
        "2027-03-01",
        2,
        altExUnit,
        2160,
        {
          formula: 'IF(AND(ISNUMBER(F2),ISNUMBER(H2)),F2*H2,"")',
          result: 4320,
        },
      ];
      exVals.forEach((v, idx) => {
        const cell = exRow.getCell(idx + 1);
        cell.value = typeof v === "string" ? sanitizeImportedCell(v) : v;
        cell.font = { italic: true, size: 9.5, color: { argb: "FF64748B" } };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        };
        cell.protection = { locked: idx === 8 };
      });
    } else {
      existingSplits.forEach((sp, idx) => {
        const rNum = 2 + idx;
        const rowObj = osWs.getRow(rNum);
        const qtyNum = Number(sp.quantity || "0");
        const rateNum = Number(sp.rate || "0");
        const rowVals: Array<
          string | number | { formula: string; result: number }
        > = [
          sanitizeImportedCell(sp.itemSku || sp.itemName),
          sanitizeImportedCell(sp.godownName),
          sanitizeImportedCell(sp.batchName ?? ""),
          sanitizeImportedCell(sp.manufacturingDate ?? ""),
          sanitizeImportedCell(sp.expiryDate ?? ""),
          Number.isFinite(qtyNum) ? qtyNum : 0,
          sanitizeImportedCell(sp.unitSymbol ?? ""),
          Number.isFinite(rateNum) ? rateNum : 0,
          {
            formula: `IF(AND(ISNUMBER(F${rNum}),ISNUMBER(H${rNum})),F${rNum}*H${rNum},"")`,
            result:
              Number.isFinite(qtyNum) && Number.isFinite(rateNum)
                ? Number((qtyNum * rateNum).toFixed(2))
                : 0,
          },
        ];
        rowVals.forEach((v, cIdx) => {
          const cell = rowObj.getCell(cIdx + 1);
          cell.value = v;
          cell.protection = { locked: cIdx === 8 };
        });
      });
    }

    for (let r = osStartRow; r <= osMaxRow; r += 1) {
      const rowObj = osWs.getRow(r);
      for (let c = 1; c <= 8; c += 1) {
        rowObj.getCell(c).protection = { locked: false };
      }
      rowObj.getCell(2).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=GodownNames"],
      };
      rowObj.getCell(4).numFmt = "yyyy-mm-dd";
      rowObj.getCell(5).numFmt = "yyyy-mm-dd";
      rowObj.getCell(5).dataValidation = {
        type: "custom",
        allowBlank: true,
        formulae: [`OR(LEN(TRIM(D${r}))=0,LEN(TRIM(E${r}))=0,E${r}>=D${r})`],
        errorTitle: "Invalid expiry date",
        error: "Expiry date cannot be earlier than Mfg date.",
      };
      rowObj.getCell(6).numFmt = "0.####";
      rowObj.getCell(6).dataValidation = {
        type: "decimal",
        operator: "greaterThan",
        allowBlank: true,
        formulae: [0],
        errorTitle: "Positive quantity required",
        error: "Quantity must be greater than 0.",
      };
      rowObj.getCell(7).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ["=UnitNames"],
      };
      rowObj.getCell(8).numFmt = '"₹"#,##0.00';
      rowObj.getCell(8).dataValidation = {
        type: "decimal",
        operator: "greaterThanOrEqual",
        allowBlank: true,
        formulae: [0],
        errorTitle: "Non-negative rate required",
        error: "Rate cannot be negative.",
      };
      rowObj.getCell(9).numFmt = '"₹"#,##0.00';
      if (!populated || r >= 2 + existingSplits.length) {
        rowObj.getCell(9).value = {
          formula: `IF(AND(ISNUMBER(F${r}),ISNUMBER(H${r})),F${r}*H${r},"")`,
          result: "",
        };
      }
      rowObj.getCell(9).protection = { locked: true };
    }

    await osWs.protect("", {
      selectLockedCells: true,
      selectUnlockedCells: true,
      formatColumns: true,
      formatRows: true,
      insertRows: true,
      deleteRows: true,
      sort: true,
      autoFilter: true,
    });
  }

  // 8. Lists (veryHidden) + dynamic auto-growing named ranges
  const listsWs = workbook.addWorksheet("Lists", { state: "veryHidden" });
  const listColumns: Array<{ name: string; values: string[] }> = [
    { name: "GroupPaths", values: groupPathsList },
    { name: "CategoryPaths", values: categoryPathsList },
    { name: "UnitNames", values: unitNamesList },
    { name: "GodownNames", values: godownNamesList },
    { name: "GstRates", values: gstRatesList },
    { name: "YesNo", values: yesNoList },
    { name: "ItemTypes", values: itemTypesList },
    { name: "UnitRoles", values: unitRolesList },
  ];

  const dynamicDefinedNames: Array<{ name: string; ranges: string[] }> = [];
  listColumns.forEach((colDef, colIdx) => {
    const cNum = colIdx + 1;
    const cLet = colLetter(colIdx);
    listsWs.getCell(1, cNum).value = colDef.name;
    colDef.values.forEach((v, rIdx) => {
      listsWs.getCell(rIdx + 2, cNum).value = sanitizeImportedCell(v);
    });
    // Register Excel auto-growing named range formula in workbook.xml
    dynamicDefinedNames.push({
      name: colDef.name,
      ranges: [
        `Lists!$${cLet}$2:INDEX(Lists!$${cLet}:$${cLet},COUNTA(Lists!$${cLet}:$${cLet}))`,
      ],
    });
  });

  // Expose dynamic INDEX/COUNTA named ranges cleanly to ExcelJS serializer without triggering static colCache.decodeEx
  const protoDesc = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(workbook.definedNames),
    "model",
  );
  Object.defineProperty(workbook.definedNames, "model", {
    configurable: true,
    get() {
      const base = protoDesc?.get
        ? (protoDesc.get.call(this) as Array<{
            name: string;
            ranges: string[];
          }>)
        : [];
      return [...base, ...dynamicDefinedNames];
    },
    set(val) {
      if (protoDesc?.set) protoDesc.set.call(this, val);
    },
  });

  // Reference UQC helper column I on Lists for completeness
  listsWs.getCell(1, 9).value = "OfficialUQCs";
  OFFICIAL_GST_UQC_LIST.forEach((u, idx) => {
    listsWs.getCell(idx + 2, 9).value = u.code;
  });

  // 9. _meta (veryHidden)
  const metaWs = workbook.addWorksheet("_meta", { state: "veryHidden" });
  metaWs.addRow(["signature", CATALOG_META_SIGNATURE]);
  metaWs.addRow(["version", CATALOG_WORKBOOK_VERSION]);
  metaWs.addRow(["mode", mode]);
  metaWs.addRow(["companyHash", companyHash]);
  metaWs.addRow(["catalogHash", catalogHash]);
  metaWs.addRow(["itemsStartRow", String(itemsStartRow)]);
  metaWs.addRow(["populated", populated ? "true" : "false"]);
  metaWs.addRow(["generatedAt", new Date().toISOString()]);

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const result: Omit<GeneratedCatalogWorkbook, "cacheHit"> = {
    filename,
    buffer: Buffer.from(rawBuffer),
    mode,
    populated,
    companyHash,
    catalogHash,
    headers,
  };

  if (CATALOG_WORKBOOK_CACHE.size >= MAX_CATALOG_CACHE) {
    const oldestKey = CATALOG_WORKBOOK_CACHE.keys().next().value;
    if (oldestKey) CATALOG_WORKBOOK_CACHE.delete(oldestKey);
  }
  CATALOG_WORKBOOK_CACHE.set(cacheKey, result);

  return { ...result, cacheHit: false };
}

export interface ParsedCatalogWorkbookResult {
  mode: CatalogWorkbookMode;
  version: string;
  companyHash: string;
  catalogHash: string;
  headers: string[];
  rows: string[][];
  stockGroups: Array<{ name: string; parentName: string | null }>;
  stockCategories: Array<{ name: string; parentName: string | null }>;
  missingGroupPaths: string[];
  missingCategoryPaths: string[];
  unitConversions: WorkbookUnitConversionRow[];
  openingAllocations: WorkbookOpeningAllocationRow[];
}

function cellText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return "";
  if (typeof val === "object" && "result" in val) {
    return val.result !== undefined && val.result !== null
      ? String(val.result).trim()
      : "";
  }
  if (typeof val === "object" && "text" in val) {
    return String(val.text ?? "").trim();
  }
  return String(val).trim();
}

export async function isCatalogWorkbookXlsx(buffer: Buffer): Promise<boolean> {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    return (
      Boolean(wb.getWorksheet("_meta")) ||
      (Boolean(wb.getWorksheet("README")) && Boolean(wb.getWorksheet("Items")))
    );
  } catch {
    return false;
  }
}

export async function tamperCatalogWorkbookMeta(
  buffer: Buffer,
  signatureValue: string,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  wb.getWorksheet("_meta")!.getCell(1, 2).value = signatureValue;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function setCatalogWorkbookItemsCellValues(
  buffer: Buffer,
  rowNumber: number,
  cells: Record<number, string | number>,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.getWorksheet("Items")!;
  const row = ws.getRow(rowNumber);
  for (const [colIdxStr, val] of Object.entries(cells)) {
    row.getCell(Number(colIdxStr)).value = val;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function verifyAndParseCatalogWorkbook(
  buffer: Buffer,
  options?: { expectedCompanyId?: string },
): Promise<ParsedCatalogWorkbookResult> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw new CatalogTemplateValidationError(
      "Could not open .xlsx workbook. Upload a valid Excel 2016+ (.xlsx) file.",
    );
  }

  const metaWs = workbook.getWorksheet("_meta");
  if (!metaWs) {
    throw new CatalogTemplateValidationError(
      "Workbook is missing required Coridawn _meta signature sheet. Download a fresh catalog template first.",
    );
  }

  const meta = new Map<string, string>();
  metaWs.eachRow((row) => {
    const k = cellText(row.getCell(1));
    const v = cellText(row.getCell(2));
    if (k) meta.set(k, v);
  });

  if (meta.get("signature") !== CATALOG_META_SIGNATURE) {
    throw new CatalogTemplateValidationError(
      "Foreign or tampered workbook signature in _meta. Download an official Coridawn catalog template.",
    );
  }

  const version = meta.get("version") ?? "";
  if (
    !SUPPORTED_CATALOG_WORKBOOK_VERSIONS.includes(
      version as (typeof SUPPORTED_CATALOG_WORKBOOK_VERSIONS)[number],
    )
  ) {
    throw new CatalogTemplateValidationError(
      `Unsupported catalog template version "${version || "unknown"}". Download the latest v${CATALOG_WORKBOOK_VERSION} template.`,
    );
  }

  const modeRaw = meta.get("mode");
  if (modeRaw !== "basic" && modeRaw !== "advanced") {
    throw new CatalogTemplateValidationError(
      "Tampered workbook mode in _meta.",
    );
  }
  const companyHash = meta.get("companyHash") ?? "";
  const catalogHash = meta.get("catalogHash") ?? "";
  if (options?.expectedCompanyId) {
    const expectedHash = computeCompanySignatureHash(options.expectedCompanyId);
    if (companyHash !== expectedHash) {
      throw new CatalogTemplateValidationError(
        "This catalog workbook belongs to a different company workspace. Download or export a template from the active company.",
      );
    }
  }

  const itemsWs = workbook.getWorksheet("Items");
  if (!itemsWs) {
    throw new CatalogTemplateValidationError(
      "Invalid catalog workbook: missing 'Items' worksheet.",
    );
  }

  const expectedHeaders =
    modeRaw === "advanced" ? ADVANCED_ITEM_COLUMNS : BASIC_ITEM_COLUMNS;
  const targetColCount =
    modeRaw === "advanced" && version === "3.0" ? 39 : expectedHeaders.length;
  const headers: string[] = [];
  const headerRow = itemsWs.getRow(1);
  for (let c = 1; c <= targetColCount; c += 1) {
    headers.push(sanitizeImportedCell(cellText(headerRow.getCell(c))));
  }

  const rows: string[][] = [];
  const populated = meta.get("populated") === "true";
  const startRow = populated ? 2 : 3;

  for (let r = startRow; r <= itemsWs.rowCount; r += 1) {
    const rowObj = itemsWs.getRow(r);
    const cells = headers.map((_, idx) =>
      sanitizeImportedCell(cellText(rowObj.getCell(idx + 1))),
    );
    if (cells.every((c) => c === "")) continue;
    if (!populated && /^example:/i.test(cells[0] ?? "")) continue;
    rows.push(cells);
  }

  const readHierarchySheet = (
    name: string,
  ): Array<{ name: string; parentName: string | null }> => {
    const ws = workbook.getWorksheet(name);
    if (!ws) return [];
    const out: Array<{ name: string; parentName: string | null }> = [];
    for (let r = 2; r <= ws.rowCount; r += 1) {
      const row = ws.getRow(r);
      const n = sanitizeImportedCell(cellText(row.getCell(1)));
      const p = sanitizeImportedCell(cellText(row.getCell(2))) || null;
      if (n) out.push({ name: n, parentName: p });
    }
    return out;
  };

  const stockGroups = readHierarchySheet("Stock Groups");
  const stockCategories = readHierarchySheet("Stock Categories");

  const knownGroupFull = new Set<string>();
  for (const g of stockGroups) {
    knownGroupFull.add(g.name.toLowerCase());
  }
  const knownCatFull = new Set<string>();
  for (const c of stockCategories) {
    knownCatFull.add(c.name.toLowerCase());
  }

  const missingGroupPaths = new Set<string>();
  const missingCategoryPaths = new Set<string>();
  for (const r of rows) {
    const gp = r[2]?.trim();
    if (gp && !knownGroupFull.has(gp.toLowerCase())) {
      missingGroupPaths.add(gp);
    }
    const cp = r[3]?.trim();
    if (cp && !knownCatFull.has(cp.toLowerCase())) {
      missingCategoryPaths.add(cp);
    }
  }

  const unitConversions: WorkbookUnitConversionRow[] = [];
  const convWs = workbook.getWorksheet("Unit Conversions");
  if (convWs) {
    for (let r = 2; r <= convWs.rowCount; r += 1) {
      const row = convWs.getRow(r);
      const itemKey = sanitizeImportedCell(cellText(row.getCell(1)));
      const altUnitSymbol = sanitizeImportedCell(cellText(row.getCell(2)));
      const baseUnitSymbol = sanitizeImportedCell(cellText(row.getCell(3)));
      const factor = sanitizeImportedCell(cellText(row.getCell(4)));
      const roleRaw = sanitizeImportedCell(cellText(row.getCell(5)));
      if (itemKey && altUnitSymbol && factor) {
        unitConversions.push({
          rowNumber: r,
          itemKey,
          altUnitSymbol,
          baseUnitSymbol,
          factor,
          role: normalizeImportUnitRoleLabel(roleRaw),
        });
      }
    }
  }

  const openingAllocations: WorkbookOpeningAllocationRow[] = [];
  const osWs = workbook.getWorksheet("Opening Stock");
  if (osWs) {
    const osStartRow = populated ? 2 : 3;
    for (let r = osStartRow; r <= osWs.rowCount; r += 1) {
      const row = osWs.getRow(r);
      const itemKey = sanitizeImportedCell(cellText(row.getCell(1)));
      const godownName = sanitizeImportedCell(cellText(row.getCell(2)));
      const batchName = sanitizeImportedCell(cellText(row.getCell(3))) || null;
      const manufacturingDate =
        sanitizeImportedCell(cellText(row.getCell(4))) || null;
      const expiryDate = sanitizeImportedCell(cellText(row.getCell(5))) || null;
      const quantity = sanitizeImportedCell(cellText(row.getCell(6)));
      const unitSymbol = sanitizeImportedCell(cellText(row.getCell(7))) || null;
      const rate = sanitizeImportedCell(cellText(row.getCell(8)));
      if (!itemKey && !godownName && !quantity) continue;
      if (!populated && /^example:/i.test(itemKey)) continue;
      openingAllocations.push({
        rowNumber: r,
        itemKey,
        godownName,
        batchName,
        manufacturingDate,
        expiryDate,
        quantity,
        unitSymbol,
        rate,
      });
    }
  }

  return {
    mode: modeRaw,
    version,
    companyHash,
    catalogHash,
    headers,
    rows,
    stockGroups,
    stockCategories,
    missingGroupPaths: Array.from(missingGroupPaths),
    missingCategoryPaths: Array.from(missingCategoryPaths),
    unitConversions,
    openingAllocations,
  };
}
