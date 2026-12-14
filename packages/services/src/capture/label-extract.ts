import Decimal from "decimal.js";
import { z } from "zod";
import { findHsnEntry, type ReportScope } from "@coridawn/contracts";
import { createMaskingVault, maskText } from "@coridawn/ai";
import { createAiConfigStore, indiaCalendarDate } from "../ai/config";

export const extractedProductLabelSchema = z.object({
  name: z.string().min(1).max(200),
  brand: z.string().max(120).nullable().optional(),
  packSize: z.string().max(60).nullable().optional(),
  baseUnit: z.string().max(24).nullable().optional(),
  altUnit: z.string().max(24).nullable().optional(),
  mrpRaw: z.string().max(40).nullable().optional(),
  batchNumber: z.string().max(64).nullable().optional(),
  expiryDateRaw: z.string().max(32).nullable().optional(),
  suggestedHsn: z.string().max(16).nullable().optional(),
});
export type ExtractedProductLabelRaw = z.infer<
  typeof extractedProductLabelSchema
>;

export interface NormalizedProductLabelSuggestion {
  mode: "fixture" | "hosted_ai" | "manual_entry";
  consentRequired: boolean;
  warnings: string[];
  suggestion: {
    name: string;
    brand: string | null;
    packSize: string | null;
    baseUnit: string | null;
    altUnit: string | null;
    /** MRP stored strictly as MRP; never copied to buying/selling rate (R9). */
    mrp: string | null;
    batchNumber: string | null;
    expiryDate: string | null;
    /** Accepted only if validated against local HSN master; never auto-applies GST rate (R9). */
    suggestedHsn: string | null;
  } | null;
}

const RECORDED_FIXTURES: Record<string, ExtractedProductLabelRaw> = {
  "8901058000115": {
    name: "Maggi 2-Minute Noodles Masala 70g",
    brand: "Nestle",
    packSize: "70 g",
    baseUnit: "PCS",
    altUnit: "BOX",
    mrpRaw: "₹ 14.00",
    batchNumber: "B2611A",
    expiryDateRaw: "2027-08-31",
    suggestedHsn: "1902",
  },
  "8901491101837": {
    name: "Parle-G Gold Biscuits 100g",
    brand: "Parle",
    packSize: "100 g",
    baseUnit: "PKT",
    altUnit: "BOX",
    mrpRaw: "₹ 10.00",
    batchNumber: "PG2611",
    expiryDateRaw: "2027-09-30",
    suggestedHsn: "1905",
  },
};

export function parseMrpDecimal(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (!cleaned) return null;
  try {
    const dec = new Decimal(cleaned);
    if (!dec.isFinite() || dec.lte(0) || dec.gt(10_000_000)) return null;
    return dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
  } catch {
    return null;
  }
}

export function parsePlausibleDateIso(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  let iso: string | null = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    iso = trimmed;
  } else {
    const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
    if (dmy) iso = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }
  if (!iso) return null;
  const year = Number(iso.slice(0, 4));
  if (year < 2000 || year > 2045) return null;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== iso
    ? null
    : iso;
}

export function normalizeProductLabelExtraction(
  raw: ExtractedProductLabelRaw,
  mode: "fixture" | "hosted_ai",
): NormalizedProductLabelSuggestion {
  const warnings: string[] = [];
  const mrp = parseMrpDecimal(raw.mrpRaw);
  if (raw.mrpRaw && !mrp) {
    warnings.push(`Could not parse MRP '${raw.mrpRaw}' cleanly.`);
  }

  const expiryDate = parsePlausibleDateIso(raw.expiryDateRaw);
  if (raw.expiryDateRaw && !expiryDate) {
    warnings.push(`Ignored implausible expiry date '${raw.expiryDateRaw}'.`);
  }

  let validHsn: string | null = null;
  const candidateHsn = raw.suggestedHsn?.replace(/\D/g, "") ?? "";
  if (candidateHsn) {
    const entry = findHsnEntry(candidateHsn);
    if (entry && /^\d{4,8}$/.test(candidateHsn)) {
      validHsn = candidateHsn;
    } else {
      warnings.push(
        `Suggested HSN '${candidateHsn}' was not found in local HSN master and was dropped (R9).`,
      );
    }
  }

  return {
    mode,
    consentRequired: false,
    warnings,
    suggestion: {
      name: raw.name.trim(),
      brand: raw.brand?.trim() || null,
      packSize: raw.packSize?.trim() || null,
      baseUnit: raw.baseUnit?.trim() || null,
      altUnit: raw.altUnit?.trim() || null,
      mrp,
      batchNumber: raw.batchNumber?.trim() || null,
      expiryDate,
      suggestedHsn: validHsn,
    },
  };
}

/**
 * Extracts product label metadata behind the per-company AI consent gate (BLK-004 / R13).
 * Never auto-applies GST rates (R9) and degrades to `manual_entry` when consent is OFF.
 */
export async function extractProductLabel(
  scope: ReportScope,
  input: {
    barcodeHint?: string;
    ocrTextHint?: string;
    fixtureOverride?: ExtractedProductLabelRaw;
    hostedExtractor?: (maskedHint: string) => Promise<unknown>;
  },
): Promise<NormalizedProductLabelSuggestion> {
  if (input.fixtureOverride) {
    const parsed = extractedProductLabelSchema.safeParse(input.fixtureOverride);
    if (!parsed.success) {
      return {
        mode: "manual_entry",
        consentRequired: false,
        warnings: ["Fixture failed schema validation; enter fields manually."],
        suggestion: null,
      };
    }
    return normalizeProductLabelExtraction(parsed.data, "fixture");
  }

  const barcodeKey = input.barcodeHint?.trim() ?? "";
  if (barcodeKey && RECORDED_FIXTURES[barcodeKey]) {
    return normalizeProductLabelExtraction(
      RECORDED_FIXTURES[barcodeKey]!,
      "fixture",
    );
  }

  const configStore = createAiConfigStore();
  const reservation = await configStore.reserveHostedCall(
    scope,
    indiaCalendarDate(),
  );

  if (
    reservation !== "allowed" ||
    !input.hostedExtractor ||
    !process.env.GEMINI_API_KEY
  ) {
    return {
      mode: "manual_entry",
      consentRequired:
        reservation === "consent_required" || reservation === "disabled",
      warnings: [
        reservation === "cap_exceeded"
          ? "Daily hosted AI cap reached — enter product details manually."
          : "Hosted AI extraction is off — enter product details manually.",
      ],
      suggestion: null,
    };
  }

  // R13: Mask GSTIN/PAN/phones before sending any text hint to a hosted model
  const vault = createMaskingVault();
  const safeHint = maskText(input.ocrTextHint ?? "", vault);

  try {
    const rawOut = await input.hostedExtractor(safeHint);
    const parsed = extractedProductLabelSchema.safeParse(rawOut);
    if (!parsed.success) {
      return {
        mode: "manual_entry",
        consentRequired: false,
        warnings: [
          "Model output did not match product-label schema; discarded.",
        ],
        suggestion: null,
      };
    }
    return normalizeProductLabelExtraction(parsed.data, "hosted_ai");
  } catch {
    return {
      mode: "manual_entry",
      consentRequired: false,
      warnings: ["Label extraction failed; enter fields manually."],
      suggestion: null,
    };
  }
}
