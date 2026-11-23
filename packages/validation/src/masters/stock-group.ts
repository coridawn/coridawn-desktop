import { z } from "zod";

export const stockGroupFormSchema = z.object({
  name: z.string().trim().min(1, "Stock group name is required").max(120),
  parentId: z.string().uuid().optional().nullable(),
  parentName: z.string().trim().max(120).optional().nullable(),
  alias: z.string().trim().max(120).optional().nullable(),
  defaultCostCentreId: z.string().uuid().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
});

export type StockGroupFormValues = z.input<typeof stockGroupFormSchema>;

export function defaultStockGroupValues(
  overrides?: Partial<StockGroupFormValues>,
): StockGroupFormValues {
  return {
    name: "",
    parentId: null,
    parentName: null,
    alias: null,
    defaultCostCentreId: null,
    defaultProfitCentreId: null,
    ...overrides,
  };
}
