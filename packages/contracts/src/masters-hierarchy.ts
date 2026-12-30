import Decimal from "decimal.js";
import { z } from "zod";

export const HIERARCHY_PATH_SEPARATOR = " > ";
export const MAX_MASTER_HIERARCHY_DEPTH = Number.POSITIVE_INFINITY;

export const GODOWN_TYPES = [
  "standard",
  "sub_godown_group",
  "third_party_with_us",
  "our_stock_with_third_party",
  "in_transit",
  "damaged_quarantine",
] as const;

export type GodownType = (typeof GODOWN_TYPES)[number];

export const godownTypeSchema = z.enum(GODOWN_TYPES);

export const GODOWN_TYPE_PRESETS: Record<
  GodownType,
  {
    label: string;
    description: string;
    allowDirectStock: boolean;
    includeInStockReports: boolean;
    includeInAvailableStock: boolean;
    rollupToParentReports: boolean;
  }
> = {
  standard: {
    label: "Standard Warehouse / Store",
    description:
      "Normal stock location included in valuation & sellable stock.",
    allowDirectStock: true,
    includeInStockReports: true,
    includeInAvailableStock: true,
    rollupToParentReports: true,
  },
  sub_godown_group: {
    label: "Container / Grouping Parent",
    description:
      "Pure hierarchy folder (cannot hold direct stock; sums child sub-godowns).",
    allowDirectStock: false,
    includeInStockReports: true,
    includeInAvailableStock: true,
    rollupToParentReports: true,
  },
  third_party_with_us: {
    label: "Third-Party Stock With Us",
    description:
      "Consignment / customer-owned stock stored here; excluded from our valuation & sellable stock.",
    allowDirectStock: true,
    includeInStockReports: false,
    includeInAvailableStock: false,
    rollupToParentReports: false,
  },
  our_stock_with_third_party: {
    label: "Our Stock With Third Party (Job Work / Consignment)",
    description:
      "Our inventory held at a job-worker or consignment agent; included in books valuation, excluded from local dispatch availability.",
    allowDirectStock: true,
    includeInStockReports: true,
    includeInAvailableStock: false,
    rollupToParentReports: true,
  },
  in_transit: {
    label: "Goods in Transit",
    description:
      "Stock moving between locations; included in valuation, excluded from immediate sale.",
    allowDirectStock: true,
    includeInStockReports: true,
    includeInAvailableStock: false,
    rollupToParentReports: true,
  },
  damaged_quarantine: {
    label: "Damaged / Quarantine / Scrap",
    description:
      "Held aside for inspection or write-off; excluded from sellable/available stock.",
    allowDirectStock: true,
    includeInStockReports: true,
    includeInAvailableStock: false,
    rollupToParentReports: false,
  },
};

export const TAX_CALCULATION_TYPES = ["on_value", "on_item_rate_slab"] as const;
export type TaxCalculationType = (typeof TAX_CALCULATION_TYPES)[number];

export const ITEM_GST_APPLICABILITY = [
  "applicable",
  "exempt",
  "nil_rated",
  "non_gst",
  "not_applicable",
] as const;
export type ItemGstApplicability = (typeof ITEM_GST_APPLICABILITY)[number];

export const ITEM_ITC_ELIGIBILITY = [
  "eligible",
  "ineligible_17_5",
  "exempt_supply",
] as const;
export type ItemItcEligibility = (typeof ITEM_ITC_ELIGIBILITY)[number];

export const VALUATION_METHODS = [
  "weighted_average",
  "fifo",
  "lifo",
  "std_cost",
] as const;
export type InventoryValuationMethod = (typeof VALUATION_METHODS)[number];

export interface ItemTaxSlabInput {
  minRatePaise: number;
  maxRatePaise: number | null;
  gstRate: string;
  cessRate: string;
  effectiveFrom?: string | null;
}

export interface ItemTaxSlabRow extends ItemTaxSlabInput {
  id: string;
}

/**
 * Official Indian GST Unique Quantity Codes (UQC) as prescribed by CBIC
 * for GSTR-1 Table 12 (HSN-wise summary) & e-Invoice schema.
 */
export interface GstUqcEntry {
  readonly code: string;
  readonly formalName: string;
  readonly label: string;
  readonly recommendedFor: "goods" | "services" | "both";
  readonly defaultDecimals: number;
}

export const OFFICIAL_GST_UQC_LIST: readonly GstUqcEntry[] = [
  {
    code: "BAG",
    formalName: "BAGS",
    label: "BAG-BAGS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "BAL",
    formalName: "BALE",
    label: "BAL-BALE",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "BDL",
    formalName: "BUNDLES",
    label: "BDL-BUNDLES",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "BKL",
    formalName: "BUCKLES",
    label: "BKL-BUCKLES",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "BOU",
    formalName: "BILLION OF UNITS",
    label: "BOU-BILLION OF UNITS",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "BOX",
    formalName: "BOX",
    label: "BOX-BOX",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "BTL",
    formalName: "BOTTLES",
    label: "BTL-BOTTLES",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "BUN",
    formalName: "BUNCHES",
    label: "BUN-BUNCHES",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "CAN",
    formalName: "CANS",
    label: "CAN-CANS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "CBM",
    formalName: "CUBIC METERS",
    label: "CBM-CUBIC METERS",
    recommendedFor: "goods",
    defaultDecimals: 3,
  },
  {
    code: "CCM",
    formalName: "CUBIC CENTIMETERS",
    label: "CCM-CUBIC CENTIMETERS",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "CMS",
    formalName: "CENTIMETERS",
    label: "CMS-CENTIMETERS",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "CTN",
    formalName: "CARTONS",
    label: "CTN-CARTONS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "DOZ",
    formalName: "DOZENS",
    label: "DOZ-DOZENS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "DRM",
    formalName: "DRUMS",
    label: "DRM-DRUMS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "GGK",
    formalName: "GREAT GROSS",
    label: "GGK-GREAT GROSS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "GMS",
    formalName: "GRAMMES",
    label: "GMS-GRAMMES",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "GRS",
    formalName: "GROSS",
    label: "GRS-GROSS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "GYD",
    formalName: "GROSS YARDS",
    label: "GYD-GROSS YARDS",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "KGS",
    formalName: "KILOGRAMS",
    label: "KGS-KILOGRAMS",
    recommendedFor: "goods",
    defaultDecimals: 3,
  },
  {
    code: "KLR",
    formalName: "KILOLITRE",
    label: "KLR-KILOLITRE",
    recommendedFor: "goods",
    defaultDecimals: 3,
  },
  {
    code: "KME",
    formalName: "KILOMETRE",
    label: "KME-KILOMETRE",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "LTR",
    formalName: "LITRES",
    label: "LTR-LITRES",
    recommendedFor: "goods",
    defaultDecimals: 3,
  },
  {
    code: "MLT",
    formalName: "MILILITRE",
    label: "MLT-MILILITRE",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "MTR",
    formalName: "METERS",
    label: "MTR-METERS",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "MTS",
    formalName: "METRIC TON",
    label: "MTS-METRIC TON",
    recommendedFor: "goods",
    defaultDecimals: 3,
  },
  {
    code: "NOS",
    formalName: "NUMBERS",
    label: "NOS-NUMBERS",
    recommendedFor: "both",
    defaultDecimals: 0,
  },
  {
    code: "OTH",
    formalName: "OTHERS",
    label: "OTH-OTHERS",
    recommendedFor: "both",
    defaultDecimals: 2,
  },
  {
    code: "PAC",
    formalName: "PACKS",
    label: "PAC-PACKS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "PCS",
    formalName: "PIECES",
    label: "PCS-PIECES",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "PRS",
    formalName: "PAIRS",
    label: "PRS-PAIRS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "QTL",
    formalName: "QUINTAL",
    label: "QTL-QUINTAL",
    recommendedFor: "goods",
    defaultDecimals: 3,
  },
  {
    code: "ROL",
    formalName: "ROLLS",
    label: "ROL-ROLLS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "SET",
    formalName: "SETS",
    label: "SET-SETS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "SQF",
    formalName: "SQUARE FEET",
    label: "SQF-SQUARE FEET",
    recommendedFor: "both",
    defaultDecimals: 2,
  },
  {
    code: "SQM",
    formalName: "SQUARE METERS",
    label: "SQM-SQUARE METERS",
    recommendedFor: "both",
    defaultDecimals: 2,
  },
  {
    code: "SQY",
    formalName: "SQUARE YARDS",
    label: "SQY-SQUARE YARDS",
    recommendedFor: "both",
    defaultDecimals: 2,
  },
  {
    code: "TBS",
    formalName: "TABLETS",
    label: "TBS-TABLETS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "TGM",
    formalName: "TEN GROSS",
    label: "TGM-TEN GROSS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "THD",
    formalName: "THOUSANDS",
    label: "THD-THOUSANDS",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "TON",
    formalName: "TONNES",
    label: "TON-TONNES",
    recommendedFor: "goods",
    defaultDecimals: 3,
  },
  {
    code: "TUB",
    formalName: "TUBES",
    label: "TUB-TUBES",
    recommendedFor: "goods",
    defaultDecimals: 0,
  },
  {
    code: "UGS",
    formalName: "US GALLONS",
    label: "UGS-US GALLONS",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
  {
    code: "UNT",
    formalName: "UNITS",
    label: "UNT-UNITS",
    recommendedFor: "both",
    defaultDecimals: 2,
  },
  {
    code: "YDS",
    formalName: "YARDS",
    label: "YDS-YARDS",
    recommendedFor: "goods",
    defaultDecimals: 2,
  },
] as const;

export const OFFICIAL_GST_UQC_CODE_SET = new Set<string>(
  OFFICIAL_GST_UQC_LIST.map((u) => u.code),
);

export function normalizeUqcCode(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return null;
  const prefix = trimmed.split(/[-\s]/)[0] ?? trimmed;
  if (OFFICIAL_GST_UQC_CODE_SET.has(prefix)) return prefix;
  if (/^[A-Z]{3}$/.test(prefix)) return prefix;
  return null;
}

export const itemUnitFactorSchema = z
  .string()
  .trim()
  .min(1, "Conversion factor is required.")
  .refine(
    (val) => {
      try {
        const dec = new Decimal(val);
        return dec.isFinite() && dec.gt(0) && dec.decimalPlaces() <= 6;
      } catch {
        return false;
      }
    },
    {
      message:
        "Conversion factor must be a positive number > 0 with at most 6 decimal places.",
    },
  );

export const ITEM_UNIT_ROLES = [
  "both",
  "purchase",
  "sales",
  "packaging",
] as const;
export type ItemUnitRole = (typeof ITEM_UNIT_ROLES)[number];

export const itemUnitRoleSchema = z.enum(ITEM_UNIT_ROLES);

export const ITEM_UNIT_ROLE_LABELS: Record<ItemUnitRole, string> = {
  both: "Sales & Purchase",
  purchase: "Purchase only",
  sales: "Sales only",
  packaging: "Packaging / Reporting",
};

export const itemUnitConversionInputSchema = z
  .object({
    altUnitId: z.string().uuid("Select a valid alternate unit."),
    baseUnitId: z.string().uuid("Select a valid base unit."),
    parentUnitId: z.string().uuid().nullable().optional(),
    parentFactor: itemUnitFactorSchema.nullable().optional(),
    purchaseRate: z.string().nullable().optional(),
    salesRate: z.string().nullable().optional(),
    factor: itemUnitFactorSchema,
    role: itemUnitRoleSchema.default("both"),
    sortOrder: z.number().int().min(0).default(0),
  })
  .refine((row) => row.altUnitId !== row.baseUnitId, {
    message: "Alternate unit and base unit cannot be the same unit.",
    path: ["altUnitId"],
  });

export type ItemUnitConversionInput = z.infer<
  typeof itemUnitConversionInputSchema
>;

export interface ItemUnitConversionRow {
  id: string;
  itemId: string;
  altUnitId: string;
  altUnitName: string;
  altUnitSymbol: string | null;
  baseUnitId: string;
  baseUnitName: string;
  baseUnitSymbol: string | null;
  parentUnitId?: string | null;
  parentUnitName?: string | null;
  parentUnitSymbol?: string | null;
  parentFactor?: string | null;
  purchaseRate?: string | null;
  salesRate?: string | null;
  factor: string;
  role: ItemUnitRole;
  sortOrder: number;
}
