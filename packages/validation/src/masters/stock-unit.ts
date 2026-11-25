import { z } from "zod";
import { OFFICIAL_GST_UQC_LIST } from "@indisoftpro/contracts";

export const GST_UQC_CODES = OFFICIAL_GST_UQC_LIST.map((u) => ({
  code: u.code,
  formalName: u.formalName,
  label: `${u.code} - ${u.formalName}`,
  recommendedFor: u.recommendedFor,
  defaultDecimals: u.defaultDecimals,
}));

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
    baseUnitId: z.string().uuid().optional().nullable(),
    secondaryUnitId: z.string().uuid().optional().nullable(),
    baseUnit: z.string().trim().max(40).optional().nullable(),
    additionalUnit: z.string().trim().max(40).optional().nullable(),
    conversion: z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,6})?$/, "Conversion factor must be a positive number")
      .optional()
      .nullable(),
    isActive: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (!val.isSimple) {
      const hasPrimary = Boolean(val.baseUnitId || val.baseUnit?.trim());
      const hasSecondary = Boolean(
        val.secondaryUnitId || val.additionalUnit?.trim(),
      );
      if (!hasPrimary || !hasSecondary || !val.conversion?.trim()) {
        ctx.addIssue({
          code: "custom",
          message:
            "Compound units require primary unit, secondary unit, and conversion factor.",
          path: ["conversion"],
        });
        return;
      }
      const num = Number(val.conversion);
      if (!Number.isFinite(num) || num <= 0) {
        ctx.addIssue({
          code: "custom",
          message: "Conversion factor must be greater than zero.",
          path: ["conversion"],
        });
      }
      if (
        (val.baseUnitId &&
          val.secondaryUnitId &&
          val.baseUnitId === val.secondaryUnitId) ||
        (val.baseUnit &&
          val.additionalUnit &&
          val.baseUnit.trim().toLowerCase() ===
            val.additionalUnit.trim().toLowerCase())
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Primary and secondary units cannot be the same.",
          path: ["additionalUnit"],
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
    baseUnitId: null,
    secondaryUnitId: null,
    baseUnit: null,
    additionalUnit: null,
    conversion: null,
    isActive: true,
    ...overrides,
  };
}
