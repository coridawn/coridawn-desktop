import { z } from "zod";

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

export const stockItemFormSchema = z
  .object({
    itemType: z.enum(["stock", "service"]).default("stock"),
    name: z.string().trim().min(1, "Item name is required").max(200),
    alias: z.string().trim().max(120).optional().nullable(),
    unitId: z.string().uuid().optional().nullable(),
    baseUnit: z.string().trim().max(40).optional().nullable(),
    stockGroupId: z.string().uuid().optional().nullable(),
    stockCategoryId: z.string().uuid().optional().nullable(),
    hsnSac: z
      .string()
      .trim()
      .regex(/^$|^\d{4,8}$/, "HSN/SAC must be 4 to 8 digits")
      .optional()
      .nullable(),
    gstRate: z.string().trim().default("18"),
    cessRate: z.string().trim().default("0"),
    taxability: z
      .enum(["taxable", "exempt", "nil", "non_gst"])
      .default("taxable"),
    taxInclusive: z.boolean().default(false),
    isBatchWise: z.boolean().default(false),
    allowNegativeStock: z.boolean().default(false),
    sellingPrice: optionalMoney,
    standardCost: optionalMoney,
    mrp: optionalMoney,
    reorderLevel: optionalQty,
    barcode: z.string().trim().max(80).optional().nullable(),
    brand: z.string().trim().max(80).optional().nullable(),
    itcEligibility: z
      .enum(["eligible", "ineligible", "blocked"])
      .default("eligible"),
  })
  .superRefine((val, ctx) => {
    const cleanHsn = val.hsnSac?.trim() ?? "";
    if (cleanHsn && val.itemType === "stock" && cleanHsn.startsWith("99")) {
      ctx.addIssue({
        code: "custom",
        message: "Physical goods cannot use a Services SAC code starting with 99.",
        path: ["hsnSac"],
      });
    }
    if (cleanHsn && val.itemType === "service" && !cleanHsn.startsWith("99")) {
      ctx.addIssue({
        code: "custom",
        message: "Services must use a SAC code starting with 99.",
        path: ["hsnSac"],
      });
    }
  });

export type StockItemFormValues = z.input<typeof stockItemFormSchema>;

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
    alias: null,
    unitId: companyDefaults?.defaultUnitId ?? null,
    baseUnit: companyDefaults?.defaultUnitSymbol ?? null,
    stockGroupId: null,
    stockCategoryId: null,
    hsnSac: "",
    gstRate: "18",
    cessRate: "0",
    taxability: "taxable",
    taxInclusive: false,
    isBatchWise: false,
    allowNegativeStock: companyDefaults?.allowNegativeStock ?? false,
    sellingPrice: "",
    standardCost: "",
    mrp: "",
    reorderLevel: "",
    barcode: null,
    brand: null,
    itcEligibility: "eligible",
    ...overrides,
  };
}
