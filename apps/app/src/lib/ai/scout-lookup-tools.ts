import { tool } from "ai";
import { z } from "zod";
import { sanitizeForAssistant } from "@coridawn/ai";
import type { ReportScope } from "@coridawn/contracts";
import {
  lookupGstin,
  lookupPublicIfsc,
  lookupPublicPincode,
} from "@coridawn/services/gst";
import { suggestHsnAndTax } from "@coridawn/services/stock";
import { lookupBarcodeWaterfall } from "@/features/capture/barcode-lookup";

export interface ScoutLookupTrace {
  tool: string;
  input: unknown;
  status: "ok" | "failed" | "refused";
  output: unknown;
}

const DEDUPE_NOTE = "Already fetched above — proceed to draft/respond";

function stableKey(toolName: string, args: unknown): string {
  return `${toolName}:${JSON.stringify(args ?? {}, Object.keys((args as object) ?? {}).sort())}`;
}

/**
 * Live external & registry lookup tools for Scout Copilot:
 * - `lookup_barcode`: checks company DB + OpenFoodFacts + OpenProductsFacts + OpenBeautyFacts + UPCitemdb,
 *   then auto-enriches HSN/SAC & GST rate in the same step so Scout can stage items immediately.
 * - `lookup_gstin`: verifies Indian 15-char GSTIN & pulls legal/trade name, state, and status.
 * - `lookup_ifsc`: resolves Indian bank IFSC code to bank name, branch, city, and state.
 * - `lookup_pincode`: resolves 6-digit Indian PIN code to city, district, and state.
 */
export function createScoutLiveLookupTools(
  scope: ReportScope,
  options?: {
    onTrace?: (trace: ScoutLookupTrace) => void;
  },
) {
  const dedupeCache = new Map<string, unknown>();

  const wrapDup = (value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>), _dedupeNote: DEDUPE_NOTE }
      : { result: value, _dedupeNote: DEDUPE_NOTE };

  return {
    lookup_barcode: tool({
      description:
        "Look up a product by barcode/UPC/EAN/GTIN/SKU across Coridawn's database AND live global registries (OpenFoodFacts, OpenProductsFacts, OpenBeautyFacts, UPCitemdb). Automatically suggests HSN/SAC and GST rate when a product is found. Always call this immediately when the user shares a barcode image or number.",
      inputSchema: z.object({
        code: z
          .string()
          .trim()
          .min(1)
          .max(256)
          .describe("Barcode digits (UPC-A, EAN-8, EAN-13, GTIN-14) or SKU"),
      }),
      execute: async (input) => {
        const key = stableKey("lookup_barcode", input);
        if (dedupeCache.has(key)) {
          const wrapped = wrapDup(dedupeCache.get(key));
          options?.onTrace?.({
            tool: "lookup_barcode",
            input,
            status: "ok",
            output: wrapped,
          });
          return wrapped;
        }
        try {
          const result = await lookupBarcodeWaterfall({
            code: input.code,
            companyId: scope.companyId,
            userId: scope.userId,
          });

          const externalTitle = result.title?.trim() || null;
          let suggestedHsn: Array<{
            code: string;
            type: "HSN" | "SAC";
            gstRate: string;
            description: string;
            recommendedUnit?: string | null;
          }> = [];

          if (!result.existingItem && externalTitle) {
            const hsnRes = await suggestHsnAndTax(
              scope,
              externalTitle,
              result.suggestedCategory ?? result.description ?? undefined,
            ).catch(() => null);
            if (hsnRes?.suggestions?.length) {
              suggestedHsn = hsnRes.suggestions.slice(0, 3).map((s) => ({
                code: s.code,
                type: s.isService ? "SAC" : "HSN",
                gstRate: `${s.gstRate}%`,
                description: s.description,
                recommendedUnit: s.unit,
              }));
            } else if (result.suggestedHsn) {
              suggestedHsn = [
                {
                  code: result.suggestedHsn,
                  type: "HSN",
                  gstRate: result.suggestedGstRate
                    ? `${result.suggestedGstRate}%`
                    : "18%",
                  description: result.suggestedCategory ?? externalTitle,
                  recommendedUnit: result.suggestedUom,
                },
              ];
            }
          }

          const found = Boolean(result.existingItem || externalTitle);
          const out = sanitizeForAssistant({
            found,
            code: input.code,
            format: result.format,
            checkDigitValid: result.checkDigitValid,
            gs1Country: result.gs1Country,
            source: result.source,
            confidence: result.confidence,
            existingItem: result.existingItem
              ? {
                  name: result.existingItem.name,
                  sku: result.existingItem.sku,
                  barcode: result.existingItem.barcode,
                  hsnSac: result.existingItem.hsnSac,
                  gstRate: result.existingItem.gstRate,
                  unit: result.existingItem.baseUnit,
                  sellingPrice: result.existingItem.sellingPrice,
                }
              : null,
            externalProduct: externalTitle
              ? {
                  name: externalTitle,
                  brand: result.brand,
                  category: result.suggestedCategory,
                  suggestedUnit: result.suggestedUom,
                  description: result.description,
                  source: result.source,
                }
              : null,
            suggestedHsn,
            searchedSources: [
              "company_database",
              "openfoodfacts",
              "openproductsfacts",
              "openbeautyfacts",
              "upcitemdb",
            ],
            nextAction: found
              ? result.existingItem
                ? "Item already exists in your Coridawn catalog — report its details directly."
                : "Product found in global catalog — call stage_draft_item immediately using the product name, barcode, and suggested HSN/GST."
              : "No matching product was returned by Coridawn DB, OpenFoodFacts, OpenProductsFacts, OpenBeautyFacts, or UPCitemdb. Tell the user you searched those live registries and ask for the product name or a photo of the packaging.",
          });
          dedupeCache.set(key, out);
          options?.onTrace?.({
            tool: "lookup_barcode",
            input,
            status: "ok",
            output: out,
          });
          return out;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Barcode lookup failed.";
          options?.onTrace?.({
            tool: "lookup_barcode",
            input,
            status: "failed",
            output: { error: message },
          });
          return {
            found: false,
            code: input.code,
            error: message,
          };
        }
      },
    }),

    lookup_gstin: tool({
      description:
        "Verify an Indian 15-character GSTIN and fetch legal name, trade name, state code, registration type, and active/cancelled status.",
      inputSchema: z.object({
        gstin: z
          .string()
          .trim()
          .min(10)
          .max(20)
          .describe("15-char Indian GSTIN"),
      }),
      execute: async (input) => {
        const key = stableKey("lookup_gstin", input);
        if (dedupeCache.has(key)) {
          return wrapDup(dedupeCache.get(key));
        }
        try {
          const res = await lookupGstin(scope, input.gstin);
          const out = sanitizeForAssistant(res);
          dedupeCache.set(key, out);
          options?.onTrace?.({
            tool: "lookup_gstin",
            input,
            status: "ok",
            output: out,
          });
          return out;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "GSTIN lookup failed.";
          options?.onTrace?.({
            tool: "lookup_gstin",
            input,
            status: "failed",
            output: { error: message },
          });
          return { error: message };
        }
      },
    }),

    lookup_ifsc: tool({
      description:
        "Look up an Indian bank IFSC code to retrieve bank name, branch, city, district, and state.",
      inputSchema: z.object({
        ifsc: z
          .string()
          .trim()
          .min(4)
          .max(16)
          .describe("11-char Indian IFSC code"),
      }),
      execute: async (input) => {
        const key = stableKey("lookup_ifsc", input);
        if (dedupeCache.has(key)) {
          return wrapDup(dedupeCache.get(key));
        }
        try {
          const res = await lookupPublicIfsc(input.ifsc);
          const out = sanitizeForAssistant(res);
          dedupeCache.set(key, out);
          options?.onTrace?.({
            tool: "lookup_ifsc",
            input,
            status: "ok",
            output: out,
          });
          return out;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "IFSC lookup failed.";
          options?.onTrace?.({
            tool: "lookup_ifsc",
            input,
            status: "failed",
            output: { error: message },
          });
          return { error: message };
        }
      },
    }),

    lookup_pincode: tool({
      description:
        "Resolve a 6-digit Indian PIN code to city, district, state, and post office area.",
      inputSchema: z.object({
        pincode: z
          .string()
          .trim()
          .min(6)
          .max(10)
          .describe("6-digit Indian PIN code"),
      }),
      execute: async (input) => {
        const key = stableKey("lookup_pincode", input);
        if (dedupeCache.has(key)) {
          return wrapDup(dedupeCache.get(key));
        }
        try {
          const res = await lookupPublicPincode(input.pincode);
          const out = sanitizeForAssistant(res);
          dedupeCache.set(key, out);
          options?.onTrace?.({
            tool: "lookup_pincode",
            input,
            status: "ok",
            output: out,
          });
          return out;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "PIN code lookup failed.";
          options?.onTrace?.({
            tool: "lookup_pincode",
            input,
            status: "failed",
            output: { error: message },
          });
          return { error: message };
        }
      },
    }),
  };
}
