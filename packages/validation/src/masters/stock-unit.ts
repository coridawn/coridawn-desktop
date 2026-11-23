import { z } from "zod";

export const GST_UQC_CODES = [
  { code: "NOS", label: "NOS - Numbers" },
  { code: "PCS", label: "PCS - Pieces" },
  { code: "KGS", label: "KGS - Kilograms" },
  { code: "GMS", label: "GMS - Grams" },
  { code: "MTS", label: "MTS - Metric Tons" },
  { code: "TON", label: "TON - Tonnes" },
  { code: "MTR", label: "MTR - Meters" },
  { code: "CMS", label: "CMS - Centimeters" },
  { code: "LTR", label: "LTR - Liters" },
  { code: "MLT", label: "MLT - Milliliters" },
  { code: "BOX", label: "BOX - Box" },
  { code: "BAG", label: "BAG - Bags" },
  { code: "SET", label: "SET - Sets" },
  { code: "DOZ", label: "DOZ - Dozens" },
  { code: "SQF", label: "SQF - Square Feet" },
  { code: "SQM", label: "SQM - Square Meters" },
  { code: "ROL", label: "ROL - Rolls" },
  { code: "PAC", label: "PAC - Packs" },
  { code: "BTL", label: "BTL - Bottles" },
  { code: "CTN", label: "CTN - Cartons" },
  { code: "PRS", label: "PRS - Pairs" },
  { code: "UNT", label: "UNT - Units" },
  { code: "OTH", label: "OTH - Others" },
] as const;

export const stockUnitFormSchema = z
  .object({
    name: z.string().trim().min(1, "Unit name is required").max(80),
    symbol: z.string().trim().max(16).optional().nullable(),
    uqc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "UQC must be a 3-letter GST code")
      .default("OTH"),
    isSimple: z.boolean().default(true),
    decimalPlaces: z.coerce.number().int().min(0).max(4).default(2),
    baseUnit: z.string().trim().max(40).optional().nullable(),
    additionalUnit: z.string().trim().max(40).optional().nullable(),
    conversion: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,6})?$/, "Conversion factor must be a positive number")
      .optional()
      .nullable(),
  })
  .superRefine((val, ctx) => {
    if (!val.isSimple) {
      if (!val.baseUnit?.trim() || !val.additionalUnit?.trim() || !val.conversion?.trim()) {
        ctx.addIssue({
          code: "custom",
          message:
            "Compound units require primary unit, secondary unit, and conversion factor.",
          path: ["conversion"],
        });
      }
    }
  });

export type StockUnitFormValues = z.input<typeof stockUnitFormSchema>;
export type StockUnitParsed = z.output<typeof stockUnitFormSchema>;

export function defaultStockUnitValues(
  overrides?: Partial<StockUnitFormValues>,
): StockUnitFormValues {
  return {
    name: "",
    symbol: "",
    uqc: "NOS",
    isSimple: true,
    decimalPlaces: 2,
    baseUnit: null,
    additionalUnit: null,
    conversion: null,
    ...overrides,
  };
}
