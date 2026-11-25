import { z } from "zod";

export const stockCategoryFormSchema = z.object({
  name: z.string().trim().min(1, "Stock category name is required").max(120),
  parentId: z.string().uuid().optional().nullable(),
  parentName: z.string().trim().max(120).optional().nullable(),
  alias: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(400).optional().nullable(),
  isActive: z.boolean().default(true),
});

export type StockCategoryFormValues = z.input<typeof stockCategoryFormSchema>;
export type StockCategoryFormParsed = z.output<typeof stockCategoryFormSchema>;

export function defaultStockCategoryValues(
  overrides?: Partial<StockCategoryFormValues>,
): StockCategoryFormValues {
  return {
    name: "",
    parentId: null,
    parentName: null,
    alias: null,
    description: null,
    isActive: true,
    ...overrides,
  };
}
