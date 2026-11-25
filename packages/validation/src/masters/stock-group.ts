import { z } from "zod";
import { VALUATION_METHODS } from "@indisoftpro/contracts";

export const stockGroupFormSchema = z.object({
  name: z.string().trim().min(1, "Stock group name is required").max(120),
  parentId: z.string().uuid().optional().nullable(),
  parentName: z.string().trim().max(120).optional().nullable(),
  alias: z.string().trim().max(120).optional().nullable(),
  shouldQuantitiesBeAdded: z.boolean().default(true),
  defaultHsnSac: z
    .string()
    .trim()
    .regex(/^$|^\d{4,8}$/, "Default HSN/SAC must be 4 to 8 digits")
    .optional()
    .nullable(),
  defaultGstTaxability: z
    .enum(["taxable", "exempt", "nil_rated", "non_gst"])
    .optional()
    .nullable(),
  defaultGstRate: z
    .string()
    .trim()
    .regex(/^$|^\d{1,2}(\.\d{1,2})?$/, "Enter a valid GST rate %")
    .optional()
    .nullable(),
  defaultValuationMethod: z.enum(VALUATION_METHODS).optional().nullable(),
  isActive: z.boolean().default(true),
  defaultCostCentreId: z.string().uuid().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
});

export type StockGroupFormValues = z.input<typeof stockGroupFormSchema>;
export type StockGroupFormParsed = z.output<typeof stockGroupFormSchema>;

export function defaultStockGroupValues(
  overrides?: Partial<StockGroupFormValues>,
): StockGroupFormValues {
  return {
    name: "",
    parentId: null,
    parentName: null,
    alias: null,
    shouldQuantitiesBeAdded: true,
    defaultHsnSac: null,
    defaultGstTaxability: null,
    defaultGstRate: null,
    defaultValuationMethod: null,
    isActive: true,
    defaultCostCentreId: null,
    defaultProfitCentreId: null,
    ...overrides,
  };
}
