import { z } from "zod";

export const godownFormSchema = z.object({
  name: z.string().trim().min(1, "Godown name is required").max(120),
  code: z.string().trim().max(32).optional().nullable(),
  parentName: z.string().trim().max(120).optional().nullable(),
  alias: z.string().trim().max(120).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  stateCode: z
    .string()
    .trim()
    .regex(/^(\d{2})?$/, "State code must be 2 digits")
    .optional()
    .nullable(),
  defaultCostCentreId: z.string().uuid().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
});

export type GodownFormValues = z.input<typeof godownFormSchema>;

export function defaultGodownValues(
  companyDefaults?: { stateCode?: string | null },
  overrides?: Partial<GodownFormValues>,
): GodownFormValues {
  return {
    name: "",
    code: null,
    parentName: null,
    alias: null,
    address: null,
    stateCode: companyDefaults?.stateCode ?? null,
    defaultCostCentreId: null,
    defaultProfitCentreId: null,
    ...overrides,
  };
}
