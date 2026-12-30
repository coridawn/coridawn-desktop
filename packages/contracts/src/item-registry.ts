import Decimal from "decimal.js";
import { z } from "zod";

/* -------------------------------------------------------------------------- */
/*  Provenance & Tab Enums                                                     */
/* -------------------------------------------------------------------------- */

export type ProvenanceSource =
  "user" | "default" | "ai_suggested" | "verified_reference";

export interface FieldProvenance {
  source: ProvenanceSource;
  confidence?: number;
  reason?: string;
  referenceCode?: string;
  referenceVersion?: string;
}

export type ItemTabId =
  | "overview"
  | "sales"
  | "purchasing"
  | "accounting"
  | "inventory"
  | "tax"
  | "variants"
  | "compliance"
  | "additional";

export type ItemType = "stock" | "service" | "non-stock";

/**
 * Canonical normalizer for item_type values across DB, imports, forms, and UI.
 * Maps `"service"` -> `"service"`, `"non-stock"` / `"non_stock"` -> `"non-stock"`,
 * and everything else to `"stock"`.
 */
export function normalizeItemType(value?: string | null): ItemType {
  const cleaned = value?.trim().toLowerCase();
  if (cleaned === "service") return "service";
  if (cleaned === "non-stock" || cleaned === "non_stock") return "non-stock";
  return "stock";
}

/** True only for physical inventory-tracked stock items (`item_type === "stock"`). */
export function isStockTrackedItem(itemType?: string | null): boolean {
  return normalizeItemType(itemType) === "stock";
}

/** True for service items (`item_type === "service"`). */
export function isServiceItemType(itemType?: string | null): boolean {
  return normalizeItemType(itemType) === "service";
}

/** True for non-stock consumables/items (`item_type === "non-stock"`). */
export function isNonStockItemType(itemType?: string | null): boolean {
  return normalizeItemType(itemType) === "non-stock";
}

export type ItemStatus = "active" | "draft" | "archived";
export type Taxability = "taxable" | "exempt" | "nil_rated" | "non_gst";

/* -------------------------------------------------------------------------- */
/*  Child Rows Schemas (Variants, BOM, Suppliers, Custom Fields)              */
/* -------------------------------------------------------------------------- */

export const itemVariantRowSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1, "Variant title is required"),
  optionValues: z.record(z.string(), z.string()),
  sku: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  sellingPrice: z.string().nullable().optional(),
  buyingPrice: z.string().nullable().optional(),
  openingQuantity: z.string().default("0.0000"),
  isActive: z.boolean().default(true),
});
export type ItemVariantRow = z.infer<typeof itemVariantRowSchema>;

export const itemBomLineRowSchema = z.object({
  id: z.string().optional(),
  componentItemId: z.string().uuid("Select a component item"),
  componentItemName: z.string().optional(),
  quantity: z.string().refine((v) => {
    try {
      return new Decimal(v).gt(0);
    } catch {
      return false;
    }
  }, "Quantity must be greater than zero"),
  unitName: z.string().nullable().optional(),
  scrapPercent: z.string().default("0.00"),
  notes: z.string().nullable().optional(),
});
export type ItemBomLineRow = z.infer<typeof itemBomLineRowSchema>;

export const itemSupplierRowSchema = z.object({
  id: z.string().optional(),
  supplierPartyId: z.string().uuid("Select a valid supplier"),
  supplierName: z.string().optional(),
  supplierPartNumber: z.string().nullable().optional(),
  leadTimeDays: z.number().int().nonnegative().nullable().optional(),
  purchaseCost: z.string().nullable().optional(),
  isPreferred: z.boolean().default(false),
});
export type ItemSupplierRow = z.infer<typeof itemSupplierRowSchema>;

export const customFieldRowSchema = z.object({
  key: z.string().min(1, "Field name required"),
  value: z.string().default(""),
  type: z.enum(["text", "number", "date", "boolean"]).default("text"),
});
export type CustomFieldRow = z.infer<typeof customFieldRowSchema>;

export const itemUnitConversionFormRowSchema = z.object({
  altUnitId: z.string().uuid("Select an alternate unit"),
  factor: z.string().refine((val) => {
    try {
      const dec = new Decimal(val.trim());
      return dec.isFinite() && dec.gt(0) && dec.decimalPlaces() <= 6;
    } catch {
      return false;
    }
  }, "Conversion factor must be > 0 with up to 6 decimals"),
  parentUnitId: z.string().uuid().nullable().optional(),
  parentFactor: z.string().trim().nullable().optional(),
  purchaseRate: z.string().trim().nullable().optional(),
  salesRate: z.string().trim().nullable().optional(),
  numerator: z.string().nullable().optional(),
  denominator: z.string().nullable().optional(),
  barcode: z.string().trim().nullable().optional(),
  role: z.enum(["both", "purchase", "sales", "packaging"]).default("both"),
  sortOrder: z.number().int().nonnegative().default(0),
});
export type ItemUnitConversionFormRow = z.infer<
  typeof itemUnitConversionFormRowSchema
>;

export const openingBalanceFormRowSchema = z.object({
  key: z.string().optional(),
  branchGstinId: z.string().uuid().nullable().optional(),
  branchLabel: z.string().trim().nullable().optional(),
  godownId: z.string().uuid().nullable().optional(),
  unitId: z.string().uuid().nullable().optional(),
  batchName: z.string().trim().nullable().optional(),
  serialNumber: z.string().trim().nullable().optional(),
  manufacturingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format: YYYY-MM-DD")
    .nullable()
    .optional(),
  expiryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format: YYYY-MM-DD")
    .nullable()
    .optional(),
  quantity: z.string().default("0"),
  rate: z.string().default("0.00"),
  value: z.string().optional(),
});
export type OpeningBalanceFormRow = z.infer<typeof openingBalanceFormRowSchema>;

export const itemTaxSlabFormRowSchema = z.object({
  minRatePaise: z.number().int().nonnegative(),
  maxRatePaise: z.number().int().nonnegative().nullable(),
  gstRate: z.string(),
  cessRate: z.string().default("0.00"),
  effectiveFrom: z.string().nullable().optional(),
});
export type ItemTaxSlabFormRow = z.infer<typeof itemTaxSlabFormRowSchema>;

export const PACKED_DIMENSIONS_CUSTOM_FIELD_KEY =
  "__indisoftpro_packed_dimensions";

/* -------------------------------------------------------------------------- */
/*  Master Shared Item Schema                                                  */
/* -------------------------------------------------------------------------- */

const decimalString = (allowEmpty = true) =>
  z.string().refine((val) => {
    if (!val || val.trim() === "") return allowEmpty;
    try {
      const d = new Decimal(val.trim());
      return !d.isNaN() && d.gte(0);
    } catch {
      return false;
    }
  }, "Must be a valid positive number");

export const packedDimensionsSchema = z
  .object({
    length: decimalString(true).default(""),
    width: decimalString(true).default(""),
    height: decimalString(true).default(""),
    unit: z.string().min(1).default("cm"),
  })
  .default({ length: "", width: "", height: "", unit: "cm" });

export const itemFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    version: z.number().int().default(1),
    idempotencyKey: z.string().optional(),

    // Core Item Identity
    name: z.string().trim().min(1, "Item name is required").max(255),
    itemType: z.enum(["stock", "service", "non-stock"]).default("stock"),
    status: z.enum(["active", "draft", "archived"]).default("active"),
    stockGroupId: z.string().uuid("Select a stock group").nullable().optional(),
    stockGroupName: z.string().trim().nullable().optional(),
    stockCategoryId: z.string().uuid().nullable().optional(),
    stockCategoryName: z.string().trim().nullable().optional(),
    baseUnit: z.string().trim().nullable().optional(),
    defaultGodownId: z.string().uuid().nullable().optional(),
    isActive: z.boolean().optional(),
    sku: z.string().trim().max(100).nullable().optional(),
    partNumber: z.string().trim().nullable().optional(),
    alias: z.string().trim().nullable().optional(),
    description: z.string().trim().nullable().optional(),
    media: z.array(z.string()).default([]),

    // Units
    unitId: z.string().uuid().nullable().optional(),
    hasAltUnit: z.boolean().default(false),
    altUnitId: z.string().uuid().nullable().optional(),
    altUnitName: z.string().trim().nullable().optional(),
    altUnit: z.string().trim().nullable().optional(),
    altConversion: decimalString(true).nullable().optional(),
    altRatioNumerator: z.number().int().positive().nullable().optional(),
    altRatioDenominator: z.number().int().positive().nullable().optional(),
    unitConversions: z.array(itemUnitConversionFormRowSchema).default([]),
    defaultSalesUnit: z.string().nullable().optional(),
    defaultPurchaseUnit: z.string().nullable().optional(),
    defaultSalesUnitId: z.string().uuid().nullable().optional(),
    defaultPurchaseUnitId: z.string().uuid().nullable().optional(),
    packedDimensions: packedDimensionsSchema,

    // Pricing
    sellingPrice: decimalString(true).nullable().optional(),
    buyingPrice: decimalString(true).nullable().optional(),
    mrp: decimalString(true).nullable().optional(),
    taxInclusive: z.boolean().default(false),

    // Opening Stock
    openingQuantity: decimalString(true).default("0"),
    openingRate: decimalString(true).default("0.00"),
    openingValue: decimalString(true).default("0.00"),
    openingDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Format: YYYY-MM-DD")
      .nullable()
      .optional(),
    godownId: z.string().uuid().nullable().optional(),
    openingBalances: z.array(openingBalanceFormRowSchema).default([]),
    openingPoId: z.string().uuid().nullable().optional(),
    openingGrnId: z.string().uuid().nullable().optional(),

    // GST & Tax
    hsnSac: z.string().trim().nullable().optional(),
    hsnDescription: z.string().trim().max(500).nullable().optional(),
    taxCalculationType: z
      .enum(["on_value", "on_item_rate_slab"])
      .default("on_value"),
    taxability: z
      .enum(["taxable", "exempt", "nil_rated", "non_gst"])
      .default("taxable"),
    gstRate: decimalString(true).nullable().optional(),
    gstSupplyType: z.enum(["goods", "services"]).default("goods"),
    isTaxInclusivePurchase: z.boolean().default(false),
    cessRate: decimalString(true).default("0.00"),
    cessPerUnitPaise: z.number().int().min(0).default(0),
    taxEffectiveFrom: z.string().nullable().optional(),
    taxSlabs: z.array(itemTaxSlabFormRowSchema).default([]),
    reverseCharge: z.boolean().default(false),
    itcEligibility: z
      .enum(["eligible", "ineligible", "blocked"])
      .default("eligible"),
    isManualTaxAcknowledged: z.boolean().default(false),

    // Sales Settings
    minSalesQty: decimalString(true).nullable().optional(),
    maxSalesQty: decimalString(true).nullable().optional(),
    salesDescription: z.string().trim().nullable().optional(),
    salesGroupId: z.string().uuid().nullable().optional(),
    salespersonId: z.string().uuid().nullable().optional(),
    invoiceTemplate: z.string().default("standard"),

    // Purchasing Settings
    preferredSupplierId: z.string().uuid().nullable().optional(),
    supplierPartNumber: z.string().trim().nullable().optional(),
    purchaseDescription: z.string().trim().nullable().optional(),
    leadTimeDays: z.number().int().nonnegative().nullable().optional(),
    minOrderQty: decimalString(true).nullable().optional(),
    minimumOrderQty: decimalString(true).nullable().optional(),
    purchasingGroupId: z.string().uuid().nullable().optional(),
    suppliers: z.array(itemSupplierRowSchema).default([]),

    // Inventory & Stock Control
    trackInventory: z.boolean().default(true),
    allowNegativeStock: z.boolean().default(false),
    sellOutOfStock: z.boolean().default(false),
    isBatchWise: z.boolean().default(false),
    isSerialWise: z.boolean().default(false),
    reorderLevel: decimalString(true).nullable().optional(),
    reorderQuantity: decimalString(true).nullable().optional(),
    safetyStock: decimalString(true).nullable().optional(),
    maxStockLevel: decimalString(true).nullable().optional(),
    reorderMinOrderQty: decimalString(true).nullable().optional(),
    reorderMaxOrderQty: decimalString(true).nullable().optional(),
    hasBatchTracking: z.boolean().default(false),
    hasSerialTracking: z.boolean().default(false),
    trackExpiry: z.boolean().default(false),
    shelfLifeDays: z.number().int().positive().nullable().optional(),
    expiryAlertDays: z.number().int().min(0).max(3650).default(30),

    // Accounting
    incomeAccountId: z.string().uuid().nullable().optional(),
    expenseAccountId: z.string().uuid().nullable().optional(),
    assetAccountId: z.string().uuid().nullable().optional(),
    stockAccountId: z.string().uuid().nullable().optional(),
    cogsAccountId: z.string().uuid().nullable().optional(),
    adjustmentAccountId: z.string().uuid().nullable().optional(),
    ppvAccountId: z.string().uuid().nullable().optional(),
    grirAccountId: z.string().uuid().nullable().optional(),
    defaultCostCentreId: z.string().uuid().nullable().optional(),
    defaultProfitCentreId: z.string().uuid().nullable().optional(),
    valuationMethod: z
      .enum(["weighted_average", "standard", "fifo", "fefo"])
      .default("weighted_average"),
    standardCost: decimalString(true).nullable().optional(),

    // Variants & BOM
    variants: z.array(itemVariantRowSchema).default([]),
    isBomActive: z.boolean().default(false),
    productionUnit: z.string().default("1 Unit"),
    byProducts: z.string().trim().nullable().optional(),
    bomComponents: z.array(itemBomLineRowSchema).default([]),

    // Compliance
    countryOfOrigin: z.string().length(2).default("IN"),
    customsTariffDuty: decimalString(true).nullable().optional(),
    eInvoiceApplicable: z.boolean().default(true),
    eWayBillThresholdOverride: decimalString(true).nullable().optional(),
    mrpBasedTax: z.boolean().default(false),
    abatementRate: decimalString(true).default("0.00"),

    // Additional & Identifiers
    barcode: z.string().trim().nullable().optional(),
    eanUpc: z.string().trim().nullable().optional(),
    mpn: z.string().trim().nullable().optional(),
    brand: z.string().trim().nullable().optional(),
    vendor: z.string().trim().nullable().optional(),
    unitWeight: decimalString(true).nullable().optional(),
    asin: z.string().trim().nullable().optional(),
    source: z.string().trim().optional(),
    sourceRef: z.string().trim().nullable().optional(),
    attachments: z.array(z.string()).default([]),
    customFields: z.array(customFieldRowSchema).default([]),
    notes: z.string().trim().nullable().optional(),
    tags: z.array(z.string()).default([]),
  })
  .superRefine((data, ctx) => {
    // 1. Stock item must have group and unit; non-stock/service cannot carry inventory tracking or opening stock
    if (data.itemType === "stock") {
      if (!data.stockGroupId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["stockGroupId"],
          message: "Stock group is required for stock items",
        });
      }
      if (!data.unitId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["unitId"],
          message: "Primary unit of measure is required for stock items",
        });
      }
    } else {
      const label = data.itemType === "service" ? "service" : "non-stock";
      const hasOpeningBalance =
        new Decimal(data.openingQuantity || "0").gt(0) ||
        data.openingBalances.some((row) => {
          try {
            return new Decimal(row.quantity || "0").gt(0);
          } catch {
            return false;
          }
        });
      if (hasOpeningBalance) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances"],
          message: `Opening stock is not allowed for ${label} items`,
        });
      }
      if (data.isBatchWise || data.hasBatchTracking) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["isBatchWise"],
          message: `Batch tracking is not allowed for ${label} items`,
        });
      }
      if (data.isSerialWise) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["isSerialWise"],
          message: `Serial tracking is not allowed for ${label} items`,
        });
      }
      if (data.trackExpiry) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["trackExpiry"],
          message: `Expiry tracking is not allowed for ${label} items`,
        });
      }
      if (data.defaultGodownId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["defaultGodownId"],
          message: `Default godown is not applicable for ${label} items`,
        });
      }
    }

    // 2. Alt Unit conversion check
    if (data.hasAltUnit) {
      if (!data.altUnitId && !data.altUnitName) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["altUnitId"],
          message: "Select an alternate unit",
        });
      }
      if (data.altUnitId && data.altUnitId === data.unitId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["altUnitId"],
          message: "Alternate unit must be different from standard unit",
        });
      }
      if (
        !data.altConversion ||
        new Decimal(data.altConversion || "0").lte(0)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["altConversion"],
          message: "Conversion factor must be greater than zero",
        });
      }
    }

    // 3. Opening stock rules
    const hasPositiveStructuredRows = data.openingBalances.some((row) => {
      try {
        return new Decimal(row.quantity || "0").gt(0);
      } catch {
        return false;
      }
    });
    const openQty = new Decimal(data.openingQuantity || "0");
    if (openQty.gt(0) || hasPositiveStructuredRows) {
      if (
        openQty.gt(0) &&
        !hasPositiveStructuredRows &&
        !data.godownId &&
        !data.defaultGodownId
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["godownId"],
          message:
            "Godown location is required when opening stock is specified",
        });
      }
      if (!data.openingDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingDate"],
          message:
            "As-on opening date is required when opening stock is specified",
        });
      }
    }

    // 3b. Structured opening distribution batch/expiry/duplicate rules
    const seenGodownBatch = new Set<string>();
    const requireBatch =
      data.isBatchWise || data.hasBatchTracking || data.trackExpiry;
    for (let i = 0; i < data.openingBalances.length; i += 1) {
      const row = data.openingBalances[i]!;
      let rowQty: Decimal;
      let rowRate: Decimal;
      try {
        rowQty = new Decimal(row.quantity?.trim() || "0");
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "quantity"],
          message: "Opening quantity must be a valid number",
        });
        continue;
      }
      try {
        rowRate = new Decimal(row.rate?.trim() || "0");
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "rate"],
          message: "Opening rate must be a valid number",
        });
        continue;
      }
      if (rowQty.lt(0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "quantity"],
          message: "Opening quantity cannot be negative",
        });
      }
      if (rowRate.lt(0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "rate"],
          message: "Opening rate cannot be negative",
        });
      }
      if (rowQty.lte(0)) continue;

      if (
        row.manufacturingDate &&
        row.expiryDate &&
        row.expiryDate < row.manufacturingDate
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "expiryDate"],
          message: "Expiry date cannot be earlier than manufacturing date",
        });
      }
      const cleanBatch = row.batchName?.trim() || "";
      if (requireBatch && !cleanBatch) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "batchName"],
          message: "Batch number is required for batch-tracked opening stock",
        });
      }
      if (data.trackExpiry && !row.expiryDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "expiryDate"],
          message: "Expiry date is required when expiry tracking is enabled",
        });
      }
      const key = `${row.godownId ?? "__primary__"}::${cleanBatch.toLowerCase()}`;
      if (seenGodownBatch.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openingBalances", i, "godownId"],
          message: cleanBatch
            ? `Duplicate batch "${cleanBatch}" in the same godown`
            : "Duplicate godown in opening stock rows",
        });
      }
      seenGodownBatch.add(key);
    }

    // 3c. Reorder max >= min
    if (data.reorderMinOrderQty && data.reorderMaxOrderQty) {
      const minOrd = new Decimal(data.reorderMinOrderQty);
      const maxOrd = new Decimal(data.reorderMaxOrderQty);
      if (maxOrd.gt(0) && maxOrd.lt(minOrd)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reorderMaxOrderQty"],
          message:
            "Max order quantity must be greater than or equal to min order quantity",
        });
      }
    }

    // 4. Taxability vs GST Rate
    if (data.taxability === "taxable") {
      if (!data.gstRate || data.gstRate.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["gstRate"],
          message: "Applicable GST rate is required for taxable items",
        });
      }
    } else {
      // Exempt / Nil-rated / Non-GST must have 0% rate and 0 cess
      if (data.gstRate && new Decimal(data.gstRate).gt(0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["gstRate"],
          message: `GST rate must be 0% for ${data.taxability} goods/services`,
        });
      }
      if (data.cessRate && new Decimal(data.cessRate).gt(0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cessRate"],
          message: `Cess cannot apply to ${data.taxability} goods/services`,
        });
      }
    }

    // 5. Min <= Max Sales Qty
    if (data.minSalesQty && data.maxSalesQty) {
      const min = new Decimal(data.minSalesQty);
      const max = new Decimal(data.maxSalesQty);
      if (min.gt(max)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["minSalesQty"],
          message:
            "Minimum sales quantity cannot exceed maximum sales quantity",
        });
      }
    }

    // 6. Circular / self-reference BOM check
    if (data.isBomActive && data.id && data.bomComponents.length > 0) {
      for (let i = 0; i < data.bomComponents.length; i++) {
        if (data.bomComponents[i]!.componentItemId === data.id) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["bomComponents", i, "componentItemId"],
            message: "An item cannot include itself as a BOM component",
          });
        }
      }
    }
  });

export type ItemFormData = z.infer<typeof itemFormSchema>;

/* -------------------------------------------------------------------------- */
/*  Field Registry Definition                                                  */
/* -------------------------------------------------------------------------- */

export interface RegistryField {
  id: keyof ItemFormData;
  tab: ItemTabId;
  tier: "essential" | "advanced";
  label: string;
  helperText?: string;
  tooltip?: string;
  inDraft: boolean;
  inProvenance: boolean;
}

export const ITEM_FIELD_REGISTRY: readonly RegistryField[] = [
  // Overview Tab
  {
    id: "name",
    tab: "overview",
    tier: "essential",
    label: "Item Name",
    helperText:
      "Official statutory name appearing on tax invoices and Day Book.",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "itemType",
    tab: "overview",
    tier: "essential",
    label: "Item Classification",
    helperText: "Choose Stock item, Service, or Non-stock consumable.",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "status",
    tab: "overview",
    tier: "essential",
    label: "Item Status",
    helperText: "Active, draft, or archived lifecycle state.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "stockGroupId",
    tab: "overview",
    tier: "essential",
    label: "Stock Group",
    helperText: "Tally-style accounting group hierarchy.",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "stockCategoryId",
    tab: "overview",
    tier: "essential",
    label: "Stock Category",
    helperText: "Product line or catalog category.",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "partNumber",
    tab: "overview",
    tier: "advanced",
    label: "Part Number",
    helperText: "Manufacturer or catalog part number.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "alias",
    tab: "overview",
    tier: "advanced",
    label: "Alias / Alternate Name",
    helperText: "Secondary search keyword or regional trade name.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "unitId",
    tab: "overview",
    tier: "essential",
    label: "Standard Unit of Measure (UOM)",
    helperText: "Primary unit mapped to official GST UQC.",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "hasAltUnit",
    tab: "overview",
    tier: "advanced",
    label: "Enable Alternate Unit",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "altUnitId",
    tab: "overview",
    tier: "advanced",
    label: "Alternate Unit",
    helperText: "Secondary packaging or dispensing unit.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "altConversion",
    tab: "overview",
    tier: "advanced",
    label: "Conversion Factor",
    helperText: "Multiplier: 1 Alternate Unit = N Standard Units.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "packedDimensions",
    tab: "overview",
    tier: "advanced",
    label: "Packed Dimensions",
    helperText: "Packed length, width, and height for shipping or storage.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "openingQuantity",
    tab: "overview",
    tier: "essential",
    label: "Opening Stock Quantity",
    helperText: "Initial physical count brought forward.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "openingRate",
    tab: "overview",
    tier: "essential",
    label: "Opening Unit Rate (₹)",
    helperText: "Weighted purchase cost per standard unit.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "godownId",
    tab: "overview",
    tier: "essential",
    label: "Storage Godown / Location",
    helperText: "Warehouse where opening stock resides.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "openingDate",
    tab: "overview",
    tier: "essential",
    label: "As-on Date",
    helperText: "Defaults to company books-beginning date.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "hsnSac",
    tab: "overview",
    tier: "essential",
    label: "HSN / SAC Code",
    helperText: "Statutory 4/6/8-digit Goods & Services Tax classification.",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "taxability",
    tab: "overview",
    tier: "essential",
    label: "Taxability",
    helperText: "Taxable, Exempt, Nil-rated, or Non-GST.",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "gstRate",
    tab: "overview",
    tier: "essential",
    label: "Applicable GST Rate (%)",
    helperText:
      "Combined IGST rate (divided into CGST + SGST for intra-state).",
    inDraft: true,
    inProvenance: true,
  },
  {
    id: "cessRate",
    tab: "overview",
    tier: "advanced",
    label: "Compensation Cess (%)",
    inDraft: true,
    inProvenance: true,
  },

  // Sales Tab
  {
    id: "sellingPrice",
    tab: "sales",
    tier: "essential",
    label: "Standard Selling Price (₹)",
    helperText: "Default price populated on sales orders and invoices.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "taxInclusive",
    tab: "sales",
    tier: "essential",
    label: "Price Inclusive of GST",
    helperText: "When checked, GST is backed out of the selling price.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "mrp",
    tab: "sales",
    tier: "advanced",
    label: "Maximum Retail Price (MRP ₹)",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "minSalesQty",
    tab: "sales",
    tier: "advanced",
    label: "Minimum Sales Quantity",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "maxSalesQty",
    tab: "sales",
    tier: "advanced",
    label: "Maximum Sales Quantity",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "defaultSalesUnit",
    tab: "sales",
    tier: "advanced",
    label: "Default Sales Unit",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "salesDescription",
    tab: "sales",
    tier: "advanced",
    label: "Sales Invoice Description",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "salesGroupId",
    tab: "sales",
    tier: "advanced",
    label: "Sales Group",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "salespersonId",
    tab: "sales",
    tier: "advanced",
    label: "Responsible Salesperson",
    inDraft: true,
    inProvenance: false,
  },

  // Purchasing Tab
  {
    id: "buyingPrice",
    tab: "purchasing",
    tier: "essential",
    label: "Default Purchase Cost (₹)",
    helperText: "Standard purchase rate populated on bills and POs.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "preferredSupplierId",
    tab: "purchasing",
    tier: "essential",
    label: "Preferred Supplier",
    helperText: "Primary vendor from whom this item is procured.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "supplierPartNumber",
    tab: "purchasing",
    tier: "essential",
    label: "Supplier Part / SKU",
    helperText: "Vendor catalogue number.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "defaultPurchaseUnit",
    tab: "purchasing",
    tier: "advanced",
    label: "Default Purchase Unit",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "leadTimeDays",
    tab: "purchasing",
    tier: "advanced",
    label: "Supplier Lead Time (Days)",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "minOrderQty",
    tab: "purchasing",
    tier: "advanced",
    label: "Minimum Order Quantity (MOQ)",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "purchaseDescription",
    tab: "purchasing",
    tier: "advanced",
    label: "Purchase Order Description",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "purchasingGroupId",
    tab: "purchasing",
    tier: "advanced",
    label: "Purchasing Group",
    inDraft: true,
    inProvenance: false,
  },

  // Accounting Tab
  {
    id: "incomeAccountId",
    tab: "accounting",
    tier: "essential",
    label: "Sales Revenue Ledger",
    helperText: "Credited on sales invoice posting.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "expenseAccountId",
    tab: "accounting",
    tier: "essential",
    label: "Cost of Goods Sold (COGS) Ledger",
    helperText: "Debited when inventory is issued/consumed.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "assetAccountId",
    tab: "accounting",
    tier: "essential",
    label: "Stock-in-Hand Asset Ledger",
    helperText: "Debited on receipt, credited on dispatch.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "valuationMethod",
    tab: "accounting",
    tier: "essential",
    label: "Costing Valuation Method",
    helperText: "Ind AS 2 / AS-2 compliant Weighted Average Cost.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "standardCost",
    tab: "accounting",
    tier: "advanced",
    label: "Standard Cost Benchmark (₹)",
    inDraft: true,
    inProvenance: false,
  },

  // Inventory Tab
  {
    id: "trackInventory",
    tab: "inventory",
    tier: "essential",
    label: "Track Inventory Quantities",
    helperText: "Maintains running stock balance and godown valuation.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "allowNegativeStock",
    tab: "inventory",
    tier: "essential",
    label: "Allow Negative Stock",
    helperText: "Allow billing even when physical stock is zero.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "reorderLevel",
    tab: "inventory",
    tier: "essential",
    label: "Reorder Trigger Level",
    helperText: "Alerts when available stock falls below this quantity.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "reorderQuantity",
    tab: "inventory",
    tier: "advanced",
    label: "Recommended Reorder Quantity",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "safetyStock",
    tab: "inventory",
    tier: "advanced",
    label: "Safety Stock Buffer",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "hasBatchTracking",
    tab: "inventory",
    tier: "advanced",
    label: "Maintain Batch-wise Details",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "hasSerialTracking",
    tab: "inventory",
    tier: "advanced",
    label: "Maintain Serial Number Tracking",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "trackExpiry",
    tab: "inventory",
    tier: "advanced",
    label: "Track Expiry Dates",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "shelfLifeDays",
    tab: "inventory",
    tier: "advanced",
    label: "Shelf Life (Days)",
    inDraft: true,
    inProvenance: false,
  },

  // Tax & HSN Tab
  {
    id: "reverseCharge",
    tab: "tax",
    tier: "advanced",
    label: "Reverse Charge Mechanism (RCM)",
    helperText: "Tax payable by recipient under Section 9(3)/9(4).",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "itcEligibility",
    tab: "tax",
    tier: "advanced",
    label: "Input Tax Credit (ITC) Eligibility",
    helperText: "Eligible, Ineligible (blocked credit under Section 17(5)).",
    inDraft: true,
    inProvenance: false,
  },

  // Variants & Manufacturing Tab
  {
    id: "variants",
    tab: "variants",
    tier: "essential",
    label: "Product Variants Matrix",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "isBomActive",
    tab: "variants",
    tier: "essential",
    label: "Bill of Materials (BOM)",
    helperText: "Activate for manufactured or assembled goods.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "productionUnit",
    tab: "variants",
    tier: "advanced",
    label: "BOM Yield / Production Batch Size",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "byProducts",
    tab: "variants",
    tier: "advanced",
    label: "By-Products / Scrap Notes",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "bomComponents",
    tab: "variants",
    tier: "essential",
    label: "BOM Component Lines",
    inDraft: true,
    inProvenance: false,
  },

  // Compliance Tab
  {
    id: "countryOfOrigin",
    tab: "compliance",
    tier: "essential",
    label: "Country of Origin",
    helperText: "ISO-3166 2-letter country code.",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "eInvoiceApplicable",
    tab: "compliance",
    tier: "advanced",
    label: "E-Invoice Generation",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "eWayBillThresholdOverride",
    tab: "compliance",
    tier: "advanced",
    label: "E-Way Bill Exemption / Threshold",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "customsTariffDuty",
    tab: "compliance",
    tier: "advanced",
    label: "Customs Tariff / BCD Rate (%)",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "mrpBasedTax",
    tab: "compliance",
    tier: "advanced",
    label: "MRP-based Valuation (Section 4A)",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "abatementRate",
    tab: "compliance",
    tier: "advanced",
    label: "Abatement Rate (%)",
    inDraft: true,
    inProvenance: false,
  },

  // Additional Tab
  {
    id: "barcode",
    tab: "additional",
    tier: "essential",
    label: "Barcode / GTIN",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "eanUpc",
    tab: "additional",
    tier: "advanced",
    label: "EAN / UPC Code",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "mpn",
    tab: "additional",
    tier: "advanced",
    label: "Manufacturer Part Number (MPN)",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "brand",
    tab: "additional",
    tier: "essential",
    label: "Brand Name",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "asin",
    tab: "additional",
    tier: "advanced",
    label: "Amazon ASIN",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "attachments",
    tab: "additional",
    tier: "essential",
    label: "Document Attachments",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "customFields",
    tab: "additional",
    tier: "advanced",
    label: "Custom Attributes",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "notes",
    tab: "additional",
    tier: "essential",
    label: "Internal Notes",
    inDraft: true,
    inProvenance: false,
  },
  {
    id: "tags",
    tab: "additional",
    tier: "advanced",
    label: "Tags / Labels",
    inDraft: true,
    inProvenance: false,
  },
] as const;

/* -------------------------------------------------------------------------- */
/*  Field Registry Map & Error Resolvers                                      */
/* -------------------------------------------------------------------------- */

export const FIELD_BY_ID = new Map<string, RegistryField>(
  ITEM_FIELD_REGISTRY.map((f) => [f.id, f]),
);

/** Resolves the tab ID where a given field or validation error lives. */
export function getTabForField(fieldId: string): ItemTabId {
  return FIELD_BY_ID.get(fieldId)?.tab ?? "overview";
}

/** Formats Zod errors into structured field-level errors `{ [fieldId]: message }`. */
export function formatZodItemErrors(error: z.ZodError): {
  fieldErrors: Record<string, string>;
  firstInvalidTab: ItemTabId;
  firstInvalidField: string;
} {
  const fieldErrors: Record<string, string> = {};
  let firstInvalidField = "";
  let firstInvalidTab: ItemTabId = "overview";

  for (const issue of error.issues) {
    const key = issue.path[0]?.toString() || "form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
      if (!firstInvalidField) {
        firstInvalidField = key;
        firstInvalidTab = getTabForField(key);
      }
    }
  }

  return { fieldErrors, firstInvalidTab, firstInvalidField };
}

/* -------------------------------------------------------------------------- */
/*  Default Form State Factory                                                 */
/* -------------------------------------------------------------------------- */

export function createDefaultItemFormData(options?: {
  initialType?: ItemType;
  defaultGroupId?: string | null;
  defaultUnitId?: string | null;
  defaultGodownId?: string | null;
  booksBeginDate?: string;
}): ItemFormData {
  return {
    version: 1,
    name: "",
    itemType: options?.initialType ?? "stock",
    status: "active",
    isActive: true,
    stockGroupId: options?.defaultGroupId ?? null,
    stockCategoryId: null,
    defaultGodownId: options?.defaultGodownId ?? null,
    sku: null,
    partNumber: null,
    alias: null,
    description: null,
    media: [],

    unitId: options?.defaultUnitId ?? null,
    hasAltUnit: false,
    altUnitId: null,
    altUnitName: null,
    altUnit: null,
    altConversion: null,
    altRatioNumerator: null,
    altRatioDenominator: null,
    unitConversions: [],
    defaultSalesUnit: null,
    defaultPurchaseUnit: null,
    defaultSalesUnitId: null,
    defaultPurchaseUnitId: null,
    packedDimensions: { length: "", width: "", height: "", unit: "cm" },

    sellingPrice: null,
    buyingPrice: null,
    mrp: null,
    taxInclusive: false,

    openingQuantity: "0",
    openingRate: "0.00",
    openingValue: "0.00",
    openingDate: options?.booksBeginDate ?? "2026-04-01",
    godownId: options?.defaultGodownId ?? null,
    openingBalances: [],
    openingPoId: null,
    openingGrnId: null,

    hsnSac: null,
    hsnDescription: null,
    taxCalculationType: "on_value",
    taxability: "taxable",
    gstRate: null,
    gstSupplyType: "goods",
    isTaxInclusivePurchase: false,
    cessRate: "0.00",
    cessPerUnitPaise: 0,
    taxEffectiveFrom: null,
    taxSlabs: [],
    reverseCharge: false,
    itcEligibility: "eligible",
    isManualTaxAcknowledged: false,

    minSalesQty: null,
    maxSalesQty: null,
    salesDescription: null,
    salesGroupId: null,
    salespersonId: null,
    invoiceTemplate: "standard",

    preferredSupplierId: null,
    supplierPartNumber: null,
    purchaseDescription: null,
    leadTimeDays: null,
    minOrderQty: null,
    minimumOrderQty: null,
    purchasingGroupId: null,
    suppliers: [],

    trackInventory: (options?.initialType ?? "stock") !== "service",
    allowNegativeStock: false,
    sellOutOfStock: false,
    isBatchWise: false,
    isSerialWise: false,
    reorderLevel: null,
    reorderQuantity: null,
    safetyStock: null,
    maxStockLevel: null,
    reorderMinOrderQty: null,
    reorderMaxOrderQty: null,
    hasBatchTracking: false,
    hasSerialTracking: false,
    trackExpiry: false,
    shelfLifeDays: null,
    expiryAlertDays: 30,

    incomeAccountId: null,
    expenseAccountId: null,
    assetAccountId: null,
    stockAccountId: null,
    cogsAccountId: null,
    adjustmentAccountId: null,
    ppvAccountId: null,
    grirAccountId: null,
    defaultCostCentreId: null,
    defaultProfitCentreId: null,
    valuationMethod: "weighted_average",
    standardCost: null,

    variants: [],
    isBomActive: false,
    productionUnit: "1 Unit",
    byProducts: null,
    bomComponents: [],

    countryOfOrigin: "IN",
    customsTariffDuty: null,
    eInvoiceApplicable: true,
    eWayBillThresholdOverride: null,
    mrpBasedTax: false,
    abatementRate: "0.00",

    barcode: null,
    eanUpc: null,
    mpn: null,
    brand: null,
    asin: null,
    attachments: [],
    customFields: [],
    notes: null,
    tags: [],
  };
}
