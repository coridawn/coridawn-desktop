import { z } from "zod";
import { validateGstin } from "@coridawn/tax";

export const partyFormSchema = z
  .object({
    name: z.string().trim().min(1, "Party name is required").max(200),
    partyType: z.enum(["debtor", "creditor"]).default("debtor"),
    gstRegistrationType: z
      .enum(["regular", "composition", "unregistered", "sez"])
      .optional()
      .nullable(),
    gstin: z.string().trim().toUpperCase().max(15).optional().nullable(),
    pan: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^$|^[A-Z]{5}[0-9]{4}[A-Z]$/, "Invalid PAN format")
      .optional()
      .nullable(),
    stateCode: z
      .string()
      .trim()
      .regex(/^$|^\d{2}$/, "State code must be 2 digits")
      .optional()
      .nullable(),
    billWiseEnabled: z.boolean().default(true),
    creditPeriodDays: z.coerce.number().int().min(0).max(3650).default(30),
    creditLimit: z
      .string()
      .trim()
      .regex(/^$|^\d+(\.\d{1,2})?$/, "Invalid credit limit")
      .optional()
      .nullable(),
    msmeNumber: z.string().trim().max(40).optional().nullable(),
    msmeCategory: z
      .enum(["micro", "small", "medium"])
      .optional()
      .nullable(),
    address: z.string().trim().max(500).optional().nullable(),
    addressLine1: z.string().trim().max(300).optional().nullable(),
    addressLine2: z.string().trim().max(200).optional().nullable(),
    city: z.string().trim().max(120).optional().nullable(),
    pincode: z
      .string()
      .trim()
      .regex(/^$|^[1-9]\d{5}$/, "PIN code must be 6 digits")
      .optional()
      .nullable(),
    placeId: z.string().trim().max(255).optional().nullable(),
    latitude: z.string().trim().max(32).optional().nullable(),
    longitude: z.string().trim().max(32).optional().nullable(),
    geoRefreshedAt: z.string().trim().max(64).optional().nullable(),
    geocodePrecision: z.string().trim().max(32).optional().nullable(),
    phone: z.string().trim().max(40).optional().nullable(),
    email: z
      .string()
      .trim()
      .email("Invalid email")
      .or(z.literal(""))
      .optional()
      .nullable(),
  })
  .superRefine((val, ctx) => {
    const cleanGstin = val.gstin?.trim().toUpperCase();
    if (cleanGstin) {
      const check = validateGstin(cleanGstin);
      if (!check.valid) {
        ctx.addIssue({
          code: "custom",
          message: check.reason ?? "Invalid GSTIN format or checksum.",
          path: ["gstin"],
        });
      }
    }
  });

export type PartyFormValues = z.input<typeof partyFormSchema>;

export function defaultPartyValues(
  companyDefaults?: { stateCode?: string | null },
  overrides?: Partial<PartyFormValues>,
): PartyFormValues {
  return {
    name: "",
    partyType: "debtor",
    gstRegistrationType: null,
    gstin: "",
    pan: "",
    stateCode: companyDefaults?.stateCode ?? null,
    billWiseEnabled: true,
    creditPeriodDays: 30,
    creditLimit: null,
    msmeNumber: null,
    msmeCategory: null,
    address: null,
    addressLine1: null,
    addressLine2: null,
    city: null,
    pincode: null,
    geocodePrecision: null,
    phone: null,
    email: null,
    ...overrides,
  };
}
