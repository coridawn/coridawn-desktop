import { z } from "zod";
import { GODOWN_TYPES, GODOWN_TYPE_PRESETS } from "@coridawn/contracts";

export const godownFormSchema = z.object({
  name: z.string().trim().min(1, "Godown name is required").max(120),
  code: z.string().trim().max(32).optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  parentName: z.string().trim().max(120).optional().nullable(),
  alias: z.string().trim().max(120).optional().nullable(),
  isDefault: z.boolean().default(false),
  isPrimary: z.boolean().default(false),
  godownType: z.enum(GODOWN_TYPES).default("standard"),
  allowDirectStock: z.boolean().default(true),
  includeInStockReports: z.boolean().default(true),
  includeInAvailableStock: z.boolean().default(true),
  rollupToParentReports: z.boolean().default(true),
  branchGstinId: z.string().uuid().optional().nullable(),
  branchGstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
      "Branch GSTIN must be a valid 15-character GSTIN",
    )
    .optional()
    .nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),
  stateCode: z
    .string()
    .trim()
    .regex(/^(\d{2})?$/, "State code must be 2 digits")
    .optional()
    .nullable(),
  pincode: z
    .string()
    .trim()
    .regex(/^(\d{6})?$/, "PIN code must be 6 digits")
    .optional()
    .nullable(),
  placeId: z.string().trim().max(255).optional().nullable(),
  latitude: z.string().trim().max(32).optional().nullable(),
  longitude: z.string().trim().max(32).optional().nullable(),
  geoRefreshedAt: z.string().trim().max(64).optional().nullable(),
  geocodePrecision: z.string().trim().max(32).optional().nullable(),
  managerName: z.string().trim().max(120).optional().nullable(),
  contactPhone: z.string().trim().max(24).optional().nullable(),
  isActive: z.boolean().default(true),
  defaultCostCentreId: z.string().uuid().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
});

export type GodownFormValues = z.input<typeof godownFormSchema>;
export type GodownFormParsed = z.output<typeof godownFormSchema>;

export function defaultGodownValues(
  companyDefaults?: { stateCode?: string | null },
  overrides?: Partial<GodownFormValues>,
): GodownFormValues {
  const type = overrides?.godownType ?? "standard";
  const preset = GODOWN_TYPE_PRESETS[type];
  return {
    name: "",
    code: null,
    parentId: null,
    parentName: null,
    alias: null,
    isDefault: false,
    isPrimary: false,
    godownType: type,
    allowDirectStock: preset.allowDirectStock,
    includeInStockReports: preset.includeInStockReports,
    includeInAvailableStock: preset.includeInAvailableStock,
    rollupToParentReports: preset.rollupToParentReports,
    branchGstinId: null,
    branchGstin: null,
    address: null,
    city: null,
    stateCode: companyDefaults?.stateCode ?? null,
    pincode: null,
    managerName: null,
    contactPhone: null,
    isActive: true,
    defaultCostCentreId: null,
    defaultProfitCentreId: null,
    ...overrides,
  };
}
