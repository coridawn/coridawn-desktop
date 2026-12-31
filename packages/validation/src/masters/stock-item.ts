import { z } from "zod";
import {
  ITEM_ITC_ELIGIBILITY,
  TAX_CALCULATION_TYPES,
  VALUATION_METHODS,
} from "@coridawn/contracts";

const optionalMoney = z
  .string()
  .trim()
  .regex(/^$|^\d+(\.\d{1,2})?$/, "Enter a valid non-negative amount")
  .optional()
  .nullable();

const optionalQty = z
  .string()
  .trim()
  .regex(/^$|^\d+(\.\d{1,4})?$/, "Enter a valid non-negative quantity")
  .optional()
  .nullable();

const optionalFactor = z
  .string()
  .trim()
  .regex(/^$|^\d+(\.\d{1,6})?$/, "Enter a valid positive ratio")
  .optional()
  .nullable();

export const itemTaxSlabSchema = z.object({
  minRatePaise: z.number().int().min(0),
  maxRatePaise: z.number().int().positive().nullable(),
  gstRate: z
    .string()
    .trim()
    .regex(/^\d{1,2}(\.\d{1,2})?$/),
  cessRate: z
    .string()
    .trim()
    .regex(/^\d{1,2}(\.\d{1,2})?$/)
    .default("0.00"),
  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
});

export const stockItemFormSchema = z
  .object({
    itemType: z.enum(["stock", "service", "non-stock"]).default("stock"),
    name: z.string().trim().min(1, "Item name is required").max(200),
    sku: z.string().trim().max(80).optional().nullable(),
    alias: z.string().trim().max(120).optional().nullable(),
    unitId: z.string().uuid().optional().nullable(),
    baseUnit: z.string().trim().max(40).optional().nullable(),
    alternateUnitId: z.string().uuid().optional().nullable(),
    altUnit: z.string().trim().max(40).optional().nullable(),
    altUnitNumerator: optionalFactor,
    altUnitDenominator: optionalFactor,
    stockGroupId: z.string().uuid().optional().nullable(),
    stockCategoryId: z.string().uuid().optional().nullable(),
    defaultGodownId: z.string().uuid().optional().nullable(),
    hsnSac: z
      .string()
      .trim()
      .regex(/^$|^\d{4,8}$/, "HSN/SAC must be 4, 6, or 8 digits")
      .optional()
      .nullable(),
    hsnDescription: z.string().trim().max(300).optional().nullable(),
    taxCalculationType: z.enum(TAX_CALCULATION_TYPES).default("on_value"),
    gstRate: z.string().trim().default("18"),
    cessRate: z.string().trim().default("0"),
    cessPerUnitPaise: z.number().int().min(0).default(0),
    reverseCharge: z.boolean().default(false),
    taxEffectiveFrom: z
      .string()
      .regex(/^$|^\d{4}-\d{2}-\d{2}$/, "Effective date must be YYYY-MM-DD")
      .optional()
      .nullable(),
    taxability: z
      .enum(["taxable", "exempt", "nil_rated", "non_gst"])
      .default("taxable"),
    taxInclusive: z.boolean().default(false),
    isTaxInclusivePurchase: z.boolean().default(false),
    isBatchWise: z.boolean().default(false),
    trackExpiry: z.boolean().default(false),
    isSerialWise: z.boolean().default(false),
    allowNegativeStock: z.boolean().default(false),
    valuationMethod: z.enum(VALUATION_METHODS).default("weighted_average"),
    sellingPrice: optionalMoney,
    standardCost: optionalMoney,
    mrp: optionalMoney,
    reorderLevel: optionalQty,
    reorderQty: optionalQty,
    minStockLevel: optionalQty,
    maxStockLevel: optionalQty,
    barcode: z.string().trim().max(80).optional().nullable(),
    mpn: z.string().trim().max(80).optional().nullable(),
    brand: z.string().trim().max(80).optional().nullable(),
    itcEligibility: z.enum(ITEM_ITC_ELIGIBILITY).default("eligible"),
    incomeAccountId: z.string().uuid().optional().nullable(),
    expenseAccountId: z.string().uuid().optional().nullable(),
    taxSlabs: z.array(itemTaxSlabSchema).optional(),
  })
  .superRefine((val, ctx) => {
    const cleanHsn = val.hsnSac?.trim() ?? "";
    if (cleanHsn) {
      if (![4, 6, 8].includes(cleanHsn.length)) {
        ctx.addIssue({
          code: "custom",
          message:
            val.itemType === "service"
              ? "Services SAC code must be 6 digits (e.g. 998311)."
              : "Goods HSN code must be 4, 6, or 8 digits.",
          path: ["hsnSac"],
        });
      } else if (val.itemType === "stock" && cleanHsn.startsWith("99")) {
        ctx.addIssue({
          code: "custom",
          message:
            "Physical goods cannot use a Services SAC code starting with 99.",
          path: ["hsnSac"],
        });
      } else if (val.itemType === "service" && !cleanHsn.startsWith("99")) {
        ctx.addIssue({
          code: "custom",
          message: "Services must use a SAC code starting with 99.",
          path: ["hsnSac"],
        });
      }
      // non-stock allows valid 4/6/8-digit HSN (consumables) or SAC (charges)
    }
    if (val.taxability !== "taxable") {
      const rate = Number(val.gstRate || "0");
      if (rate > 0) {
        ctx.addIssue({
          code: "custom",
          message: "Exempt, Nil-Rated, or Non-GST items must have 0% GST rate.",
          path: ["gstRate"],
        });
      }
    }
    if (val.altUnitNumerator && Number(val.altUnitNumerator) <= 0) {
      ctx.addIssue({
        code: "custom",
        message: "Alternate unit ratio must be greater than zero.",
        path: ["altUnitNumerator"],
      });
    }
    if (val.altUnitDenominator && Number(val.altUnitDenominator) <= 0) {
      ctx.addIssue({
        code: "custom",
        message: "Alternate unit ratio must be greater than zero.",
        path: ["altUnitDenominator"],
      });
    }
  });

export type StockItemFormValues = z.input<typeof stockItemFormSchema>;
export type StockItemFormParsed = z.output<typeof stockItemFormSchema>;

export function defaultStockItemValues(
  companyDefaults?: {
    defaultUnitId?: string | null;
    defaultUnitSymbol?: string | null;
    allowNegativeStock?: boolean;
  },
  overrides?: Partial<StockItemFormValues>,
): StockItemFormValues {
  return {
    itemType: "stock",
    name: "",
    sku: null,
    alias: null,
    unitId: companyDefaults?.defaultUnitId ?? null,
    baseUnit: companyDefaults?.defaultUnitSymbol ?? null,
    alternateUnitId: null,
    altUnit: null,
    altUnitNumerator: null,
    altUnitDenominator: null,
    stockGroupId: null,
    stockCategoryId: null,
    defaultGodownId: null,
    hsnSac: "",
    hsnDescription: null,
    taxCalculationType: "on_value",
    gstRate: "18",
    cessRate: "0",
    cessPerUnitPaise: 0,
    reverseCharge: false,
    taxEffectiveFrom: null,
    taxability: "taxable",
    taxInclusive: false,
    isTaxInclusivePurchase: false,
    isBatchWise: false,
    trackExpiry: false,
    isSerialWise: false,
    allowNegativeStock: companyDefaults?.allowNegativeStock ?? false,
    valuationMethod: "weighted_average",
    sellingPrice: "",
    standardCost: "",
    mrp: "",
    reorderLevel: "",
    reorderQty: "",
    minStockLevel: "",
    maxStockLevel: "",
    barcode: null,
    mpn: null,
    brand: null,
    itcEligibility: "eligible",
    incomeAccountId: null,
    expenseAccountId: null,
    taxSlabs: [],
    ...overrides,
  };
}
