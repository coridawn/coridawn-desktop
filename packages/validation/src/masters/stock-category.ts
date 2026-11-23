import { z } from "zod";

export const stockCategoryFormSchema = z.object({
  name: z.string().trim().min(1, "Stock category name is required").max(120),
  parentName: z.string().trim().max(120).optional().nullable(),
  alias: z.string().trim().max(120).optional().nullable(),
});

export type StockCategoryFormValues = z.input<typeof stockCategoryFormSchema>;

export function defaultStockCategoryValues(
  overrides?: Partial<StockCategoryFormValues>,
): StockCategoryFormValues {
  return {
    name: "",
    parentName: null,
    alias: null,
    ...overrides,
  };
}
