import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import { APP_URL } from "@coridawn/config/urls";
import { createSql, withTenantTx } from "@coridawn/db";
import { createCacheClient } from "../cache";
import { normalizeIdentifierKey } from "../duplicates/normalize";
import { isSsrfSafeUrl } from "../security/ssrf";

const defaultSql = createSql();
const offCache = createCacheClient();
const memoryOffCache = new Map<
  string,
  { expiresAt: number; suggestion: ExternalBarcodeSuggestion | null }
>();

export type Gs1Format = "EAN-8" | "UPC-A" | "EAN-13" | "GTIN-14";

export interface Gs1ValidationResult {
  normalized: string;
  isGs1Candidate: boolean;
  valid: boolean;
  format?: Gs1Format;
  expectedCheckDigit?: string;
  actualCheckDigit?: string;
  hint?: string;
}

const GS1_LENGTH_FORMAT: Record<number, Gs1Format> = {
  8: "EAN-8",
  12: "UPC-A",
  13: "EAN-13",
  14: "GTIN-14",
};

/**
 * Validates GS1 Mod-10 check digits for EAN-8, UPC-A, EAN-13, and GTIN-14.
 * Non-GS1 internal SKUs (alphanumeric or other lengths) are allowed for local lookup.
 */
export function validateGs1Barcode(raw: string): Gs1ValidationResult {
  const cleaned = raw.trim();
  if (!cleaned) {
    return {
      normalized: "",
      isGs1Candidate: false,
      valid: false,
      hint: "Barcode is empty.",
    };
  }

  if (/^\d+$/.test(cleaned) && cleaned.length in GS1_LENGTH_FORMAT) {
    const format = GS1_LENGTH_FORMAT[cleaned.length]!;
    const body = cleaned.slice(0, -1);
    const actual = cleaned.slice(-1);
    let sum = 0;
    for (
      let i = body.length - 1, posFromRight = 1;
      i >= 0;
      i--, posFromRight++
    ) {
      const digit = Number(body[i]);
      const weight = posFromRight % 2 === 1 ? 3 : 1;
      sum += digit * weight;
    }
    const expected = String((10 - (sum % 10)) % 10);
    if (expected !== actual) {
      return {
        normalized: cleaned,
        isGs1Candidate: true,
        valid: false,
        format,
        expectedCheckDigit: expected,
        actualCheckDigit: actual,
        hint: `Invalid ${format} check digit: expected '${expected}', got '${actual}'. Verify the printed barcode.`,
      };
    }
    return {
      normalized: cleaned,
      isGs1Candidate: true,
      valid: true,
      format,
      expectedCheckDigit: expected,
      actualCheckDigit: actual,
    };
  }

  return {
    normalized: cleaned,
    isGs1Candidate: false,
    valid: true,
  };
}

export interface LocalBarcodeMatch {
  stockItemId: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  unitId: string | null;
  unitName: string | null;
  unitRole: "base" | "both" | "purchase" | "sales" | "packaging";
  conversionFactor: string;
  hsnSac: string | null;
  gstRate: string | null;
  standardCost: string | null;
  standardSellingPrice: string | null;
  mrp: string | null;
  isBatchWise: boolean;
  trackExpiry: boolean;
  matchedVia: "item_barcode" | "item_sku" | "unit_conversion" | "batch";
}

export interface ExternalBarcodeSuggestion {
  barcode: string;
  name: string;
  brand: string | null;
  packSize: string | null;
  attribution: string;
  licenceUrl: string;
}

export interface ResolveBarcodeResult {
  matchType:
    "local" | "multiple" | "suggested" | "unknown" | "invalid_check_digit";
  gs1: Gs1ValidationResult;
  items: LocalBarcodeMatch[];
  suggestion: ExternalBarcodeSuggestion | null;
  provenance: {
    source: "local_master" | "open_food_facts" | "none";
    attribution?: string;
    durationMs: number;
  };
}

function buildLookupCandidates(normalized: string): string[] {
  const keys = new Set<string>();
  const normKey = normalizeIdentifierKey(normalized);
  if (normKey) keys.add(normKey);
  // UPC-A (12) <-> EAN-13 (0 + 12) equivalence
  if (/^\d{12}$/.test(normalized)) {
    keys.add(`0${normalized}`);
  } else if (/^0\d{12}$/.test(normalized)) {
    keys.add(normalized.slice(1));
  }
  return [...keys];
}

async function lookupOpenFoodFacts(
  barcode: string,
  fetcher: typeof fetch = fetch,
): Promise<ExternalBarcodeSuggestion | null> {
  const cacheKey = `capture:off:${barcode}`;
  const mem = memoryOffCache.get(cacheKey);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.suggestion;
  }

  if (offCache.enabled) {
    const cached = await offCache.getJson<ExternalBarcodeSuggestion | null>(
      cacheKey,
    );
    if (cached !== null) return cached;
  }

  const endpoint = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,quantity`;
  const ssrf = isSsrfSafeUrl(endpoint);
  if (!ssrf.safe) return null;

  try {
    const res = await fetcher(endpoint, {
      method: "GET",
      headers: {
        "User-Agent": `Indisoftpro-Accounting/1.0 (${APP_URL})`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) {
      memoryOffCache.set(cacheKey, {
        expiresAt: Date.now() + 300_000,
        suggestion: null,
      });
      return null;
    }
    const json = (await res.json()) as {
      status?: number;
      product?: { product_name?: string; brands?: string; quantity?: string };
    };
    const name = json.product?.product_name?.trim();
    if (json.status !== 1 || !name) {
      memoryOffCache.set(cacheKey, {
        expiresAt: Date.now() + 300_000,
        suggestion: null,
      });
      return null;
    }

    const suggestion: ExternalBarcodeSuggestion = {
      barcode,
      name,
      brand: json.product?.brands?.trim() || null,
      packSize: json.product?.quantity?.trim() || null,
      attribution:
        "Contains data from Open Food Facts, available under the Open Database License (ODbL).",
      licenceUrl: "https://world.openfoodfacts.org/terms-of-use",
    };

    memoryOffCache.set(cacheKey, {
      expiresAt: Date.now() + 86_400_000,
      suggestion,
    });
    if (offCache.enabled) {
      await offCache.setJson(cacheKey, suggestion, { ttlSeconds: 86_400 });
    }
    return suggestion;
  } catch {
    return null;
  }
}

export async function resolveBarcode(
  scope: ReportScope,
  rawBarcode: string,
  options?: {
    allowExternalCatalog?: boolean;
    fetcher?: typeof fetch;
    sqlClient?: ReturnType<typeof createSql>;
  },
): Promise<ResolveBarcodeResult> {
  const startedAt = performance.now();
  const gs1 = validateGs1Barcode(rawBarcode);
  if (!gs1.valid) {
    return {
      matchType: "invalid_check_digit",
      gs1,
      items: [],
      suggestion: null,
      provenance: {
        source: "none",
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      },
    };
  }

  const client = options?.sqlClient ?? defaultSql;
  const candidates = buildLookupCandidates(gs1.normalized);

  const items = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const candidateArray = candidates;
      if (candidateArray.length === 0) return [] as LocalBarcodeMatch[];
      const candidateIn = sql.join(
        candidateArray.map((c) => sql`${c}`),
        sql`, `,
      );

      const itemRows = await tx.execute<{
        stock_item_id: string;
        name: string;
        sku: string | null;
        barcode: string | null;
        unit_id: string | null;
        unit_name: string | null;
        hsn_sac: string | null;
        gst_rate: string | null;
        standard_cost: string | null;
        standard_selling_price: string | null;
        mrp: string | null;
        is_batch_wise: boolean;
        track_expiry: boolean;
        matched_via: "item_barcode" | "item_sku";
      }>(sql`
      SELECT si.id::text AS stock_item_id,
             si.name,
             si.sku,
             si.barcode,
             si.unit_id::text AS unit_id,
             COALESCE(u.symbol, si.base_unit) AS unit_name,
             si.hsn_sac,
             si.gst_rate::text AS gst_rate,
             si.standard_cost::text AS standard_cost,
             si.standard_selling_price::text AS standard_selling_price,
             si.mrp::text AS mrp,
             si.is_batch_wise,
             si.track_expiry,
             CASE
               WHEN si.barcode IS NOT NULL AND public.norm_dup_id(si.barcode) IN (${candidateIn})
                 THEN 'item_barcode'
               ELSE 'item_sku'
             END AS matched_via
      FROM public.stock_item si
      LEFT JOIN public.unit u ON u.id = si.unit_id
      WHERE si.company_id = ${scope.companyId}::uuid
        AND si.is_active = true
        AND (
          (si.barcode IS NOT NULL AND public.norm_dup_id(si.barcode) IN (${candidateIn}))
          OR (si.sku IS NOT NULL AND public.norm_dup_id(si.sku) IN (${candidateIn}))
        )
      ORDER BY si.name ASC
      LIMIT 25
    `);

      const convRows = await tx.execute<{
        stock_item_id: string;
        name: string;
        sku: string | null;
        barcode: string | null;
        unit_id: string;
        unit_name: string | null;
        role: "both" | "purchase" | "sales" | "packaging";
        factor: string;
        hsn_sac: string | null;
        gst_rate: string | null;
        standard_cost: string | null;
        standard_selling_price: string | null;
        mrp: string | null;
        is_batch_wise: boolean;
        track_expiry: boolean;
      }>(sql`
      SELECT si.id::text AS stock_item_id,
             si.name,
             si.sku,
             iuc.barcode,
             iuc.alt_unit_id::text AS unit_id,
             COALESCE(u.symbol, u.name) AS unit_name,
             iuc.role,
             iuc.factor::text AS factor,
             si.hsn_sac,
             si.gst_rate::text AS gst_rate,
             si.standard_cost::text AS standard_cost,
             si.standard_selling_price::text AS standard_selling_price,
             si.mrp::text AS mrp,
             si.is_batch_wise,
             si.track_expiry
      FROM public.item_unit_conversion iuc
      JOIN public.stock_item si ON si.id = iuc.item_id
      LEFT JOIN public.unit u ON u.id = iuc.alt_unit_id
      WHERE iuc.company_id = ${scope.companyId}::uuid
        AND si.is_active = true
        AND iuc.barcode IS NOT NULL
        AND public.norm_dup_id(iuc.barcode) IN (${candidateIn})
      ORDER BY si.name ASC
      LIMIT 25
    `);

      const matches: LocalBarcodeMatch[] = itemRows.map((r) => ({
        stockItemId: r.stock_item_id,
        name: r.name,
        sku: r.sku,
        barcode: r.barcode,
        unitId: r.unit_id,
        unitName: r.unit_name,
        unitRole: "base",
        conversionFactor: "1.000000",
        hsnSac: r.hsn_sac,
        gstRate: r.gst_rate,
        standardCost: r.standard_cost,
        standardSellingPrice: r.standard_selling_price,
        mrp: r.mrp,
        isBatchWise: r.is_batch_wise,
        trackExpiry: r.track_expiry,
        matchedVia: r.matched_via,
      }));

      for (const c of convRows) {
        matches.push({
          stockItemId: c.stock_item_id,
          name: c.name,
          sku: c.sku,
          barcode: c.barcode,
          unitId: c.unit_id,
          unitName: c.unit_name,
          unitRole: c.role,
          conversionFactor: c.factor,
          hsnSac: c.hsn_sac,
          gstRate: c.gst_rate,
          standardCost: c.standard_cost,
          standardSellingPrice: c.standard_selling_price,
          mrp: c.mrp,
          isBatchWise: c.is_batch_wise,
          trackExpiry: c.track_expiry,
          matchedVia: "unit_conversion",
        });
      }

      return matches;
    },
  );

  if (items.length === 1) {
    return {
      matchType: "local",
      gs1,
      items,
      suggestion: null,
      provenance: {
        source: "local_master",
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      },
    };
  }

  if (items.length > 1) {
    return {
      matchType: "multiple",
      gs1,
      items,
      suggestion: null,
      provenance: {
        source: "local_master",
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      },
    };
  }

  if (options?.allowExternalCatalog && gs1.isGs1Candidate && gs1.valid) {
    const suggestion = await lookupOpenFoodFacts(
      gs1.normalized,
      options.fetcher,
    );
    if (suggestion) {
      return {
        matchType: "suggested",
        gs1,
        items: [],
        suggestion,
        provenance: {
          source: "open_food_facts",
          attribution: suggestion.attribution,
          durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        },
      };
    }
  }

  return {
    matchType: "unknown",
    gs1,
    items: [],
    suggestion: null,
    provenance: {
      source: "none",
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    },
  };
}
