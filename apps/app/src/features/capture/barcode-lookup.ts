import { and, eq, or } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { suggestHsnMatches } from "@coridawn/contracts";
import {
  resolveBarcodeOrQr,
  validateGs1CheckDigit,
  type CaptureResolutionResult,
} from "@coridawn/ai";

const dbSql = createSql();

const EXTERNAL_USER_AGENT = "CoridawnERP/1.0 (https://coridawn.com)";
const EXTERNAL_TIMEOUT_MS = 3000;

export interface ExistingCompanyItemMatch {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  hsnSac: string | null;
  gstRate: string | null;
  sellingPrice: string | null;
  baseUnit: string | null;
  currentStock: string | null;
}

export type BarcodeLookupSource =
  | "company_db"
  | "gs1_parser"
  | "openfoodfacts"
  | "openproductsfacts"
  | "openbeautyfacts"
  | "upcitemdb"
  | "unmatched";

export interface BarcodeLookupResult {
  code: string;
  format: string;
  checkDigitValid: boolean | null;
  gs1Country: string | null;
  matchedInCompany: boolean;
  existingItem: ExistingCompanyItemMatch | null;
  title: string | null;
  brand: string | null;
  description: string | null;
  barcode: string | null;
  suggestedUom: string | null;
  suggestedCategory: string | null;
  suggestedHsn: string | null;
  suggestedGstRate: string | null;
  imageUrl: string | null;
  source: BarcodeLookupSource;
  confidence: "high" | "medium" | "low";
  capture: CaptureResolutionResult;
  batchNo?: string | null;
  expiryDate?: string | null;
}

const GS1_PREFIX_RANGES: ReadonlyArray<{
  min: number;
  max: number;
  label: string;
}> = [
  { min: 0, max: 139, label: "GS1 US / Canada" },
  { min: 300, max: 379, label: "GS1 France" },
  { min: 400, max: 440, label: "GS1 Germany" },
  { min: 450, max: 459, label: "GS1 Japan" },
  { min: 471, max: 471, label: "GS1 Taiwan" },
  { min: 480, max: 480, label: "GS1 Philippines" },
  { min: 489, max: 489, label: "GS1 Hong Kong" },
  { min: 490, max: 499, label: "GS1 Japan" },
  { min: 500, max: 509, label: "GS1 UK" },
  { min: 570, max: 579, label: "GS1 Denmark" },
  { min: 622, max: 622, label: "GS1 Egypt" },
  { min: 629, max: 629, label: "GS1 UAE" },
  { min: 690, max: 699, label: "GS1 China" },
  { min: 760, max: 769, label: "GS1 Switzerland" },
  { min: 800, max: 839, label: "GS1 Italy" },
  { min: 840, max: 849, label: "GS1 Spain" },
  { min: 870, max: 879, label: "GS1 Netherlands" },
  { min: 880, max: 880, label: "GS1 South Korea" },
  { min: 885, max: 885, label: "GS1 Thailand" },
  { min: 888, max: 888, label: "GS1 Singapore" },
  { min: 890, max: 890, label: "GS1 India" },
  { min: 893, max: 893, label: "GS1 Vietnam" },
  { min: 896, max: 896, label: "GS1 Pakistan" },
  { min: 899, max: 899, label: "GS1 Indonesia" },
  { min: 930, max: 939, label: "GS1 Australia" },
];

export function decodeGs1Country(code: string): string | null {
  const digits = code.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const normalized = digits.length === 12 ? `0${digits}` : digits;
  if (normalized.length < 12) return null;
  const prefix = Number.parseInt(normalized.slice(0, 3), 10);
  if (!Number.isFinite(prefix)) return null;
  for (const range of GS1_PREFIX_RANGES) {
    if (prefix >= range.min && prefix <= range.max) {
      return range.label;
    }
  }
  return null;
}

export function detectBarcodeFormat(code: string): string {
  const trimmed = code.trim();
  if (/^\d{13}$/.test(trimmed)) return "EAN-13";
  if (/^\d{12}$/.test(trimmed)) return "UPC-A";
  if (/^\d{8}$/.test(trimmed)) return "EAN-8";
  if (/^\d{14}$/.test(trimmed)) return "ITF-14";
  if (/\(01\)\d{14}/.test(trimmed)) return "GS1-128";
  if (/^upi:\/\//i.test(trimmed)) return "UPI QR";
  if (trimmed.startsWith("eyJ") && trimmed.split(".").length === 3) {
    return "GST e-Invoice QR";
  }
  return "CODE";
}

export function parseGs1128Fields(raw: string): {
  gtin: string | null;
  batchNo: string | null;
  expiryDate: string | null;
} {
  const gtinMatch = raw.match(/\(01\)(\d{14})/);
  const batchMatch = raw.match(/\(10\)([^\s()]{1,20})/);
  const expMatch = raw.match(/\(17\)(\d{6})/);
  let expiryDate: string | null = null;
  if (expMatch?.[1]) {
    const yy = expMatch[1].slice(0, 2);
    const mm = expMatch[1].slice(2, 4);
    const dd = expMatch[1].slice(4, 6);
    expiryDate = `20${yy}-${mm}-${dd === "00" ? "01" : dd}`;
  }
  return {
    gtin: gtinMatch?.[1] ?? null,
    batchNo: batchMatch?.[1] ?? null,
    expiryDate,
  };
}

export function mapQuantityToUom(
  quantity: string | null | undefined,
): string | null {
  if (!quantity) return null;
  const q = quantity.toLowerCase().trim();
  if (/\b(kg|kilogram|kilograms|kgs)\b|\d\s*kg\b/.test(q)) return "Kilograms";
  if (/\b(g|gm|gms|gram|grams)\b|\d\s*g\b/.test(q)) return "Grams";
  if (/\b(ml|millilitre|milliliter|millilitres)\b|\d\s*ml\b/.test(q))
    return "Millilitres";
  if (/\b(l|ltr|litre|liter|litres)\b|\d\s*l\b/.test(q)) return "Litres";
  if (/\b(pcs|pc|piece|pieces|pack|units|unit|nos)\b/.test(q)) return "Pcs";
  return "Pcs";
}

export function inferHsnFromMetadata(
  title: string | null,
  categories: string | null,
): { suggestedHsn: string | null; suggestedGstRate: string | null } {
  const query = [title, categories].filter(Boolean).join(" ").trim();
  if (!query) return { suggestedHsn: null, suggestedGstRate: null };
  try {
    const matches = suggestHsnMatches({
      searchQuery: query,
      title: title ?? undefined,
      categoryHint: categories ?? undefined,
      limit: 1,
    });
    const top = matches[0];
    if (top?.code) {
      return {
        suggestedHsn: top.code,
        suggestedGstRate:
          top.gstRate !== undefined ? String(top.gstRate) : null,
      };
    }
  } catch {
    // Ignore local HSN matching failures
  }
  return { suggestedHsn: null, suggestedGstRate: null };
}

interface ExternalProductCandidate {
  title: string;
  brand: string | null;
  categories: string | null;
  quantity: string | null;
  description: string | null;
  imageUrl: string | null;
  source: BarcodeLookupSource;
}

async function fetchOpenFactsProduct(
  host: string,
  code: string,
  source: BarcodeLookupSource,
  fetchImpl: typeof fetch,
): Promise<ExternalProductCandidate | null> {
  try {
    const url = `https://${host}/api/v2/product/${encodeURIComponent(code)}?fields=product_name,brands,categories,quantity,packaging,image_front_small_url`;
    const res = await fetchImpl(url, {
      headers: {
        "User-Agent": EXTERNAL_USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        brands?: string;
        categories?: string;
        quantity?: string;
        packaging?: string;
        image_front_small_url?: string;
      };
    };
    const p = data.product;
    const title = p?.product_name?.trim();
    if (!title) return null;
    const descParts = [p?.brands, p?.quantity, p?.packaging]
      .map((s) => s?.trim())
      .filter(Boolean);
    return {
      title,
      brand: p?.brands?.trim() || null,
      categories: p?.categories?.trim() || null,
      quantity: p?.quantity?.trim() || null,
      description: descParts.length > 0 ? descParts.join(" · ") : null,
      imageUrl: p?.image_front_small_url?.trim() || null,
      source,
    };
  } catch {
    return null;
  }
}

async function fetchUpcItemDbProduct(
  code: string,
  fetchImpl: typeof fetch,
): Promise<ExternalProductCandidate | null> {
  try {
    const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`;
    const res = await fetchImpl(url, {
      headers: {
        "User-Agent": EXTERNAL_USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{
        title?: string;
        brand?: string;
        category?: string;
        description?: string;
        size?: string;
        images?: string[];
      }>;
    };
    const first = data.items?.[0];
    const title = first?.title?.trim();
    if (!title) return null;
    return {
      title,
      brand: first?.brand?.trim() || null,
      categories: first?.category?.trim() || null,
      quantity: first?.size?.trim() || null,
      description: first?.description?.trim() || null,
      imageUrl: first?.images?.[0]?.trim() || null,
      source: "upcitemdb",
    };
  } catch {
    return null;
  }
}

export async function lookupExternalBarcodeCatalog(
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ExternalProductCandidate | null> {
  const digits = code.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 14) return null;

  const sources: Array<() => Promise<ExternalProductCandidate | null>> = [
    () =>
      fetchOpenFactsProduct(
        "world.openfoodfacts.org",
        digits,
        "openfoodfacts",
        fetchImpl,
      ),
    () =>
      fetchOpenFactsProduct(
        "world.openproductsfacts.org",
        digits,
        "openproductsfacts",
        fetchImpl,
      ),
    () =>
      fetchOpenFactsProduct(
        "world.openbeautyfacts.org",
        digits,
        "openbeautyfacts",
        fetchImpl,
      ),
    () => fetchUpcItemDbProduct(digits, fetchImpl),
  ];

  for (const run of sources) {
    const candidate = await run();
    if (candidate) return candidate;
  }
  return null;
}

export interface LookupBarcodeInput {
  code: string;
  companyId?: string;
  userId?: string;
  fetchImpl?: typeof fetch;
  skipDb?: boolean;
}

export async function lookupBarcodeWaterfall(
  input: LookupBarcodeInput,
): Promise<BarcodeLookupResult> {
  const raw = input.code.trim();
  const gs1128 = parseGs1128Fields(raw);
  const effectiveCode = gs1128.gtin
    ? gs1128.gtin.replace(/^0(?=\d{13}$)/, "")
    : raw;
  const capture = resolveBarcodeOrQr(raw);
  const format = detectBarcodeFormat(raw);
  const digits = effectiveCode.replace(/\D/g, "");
  const isNumericGtin =
    digits.length === 8 ||
    digits.length === 12 ||
    digits.length === 13 ||
    digits.length === 14;
  const checkDigitValid = isNumericGtin ? validateGs1CheckDigit(digits) : null;
  const gs1Country = isNumericGtin ? decodeGs1Country(digits) : null;

  // Layer 1: Company DB match (instant, ₹0)
  if (!input.skipDb && input.companyId && input.userId) {
    try {
      const dbMatch = await withTenantTx(
        dbSql,
        input.companyId,
        input.userId,
        async (tx) => {
          const rows = await tx
            .select({
              id: schema.stockItem.id,
              name: schema.stockItem.name,
              sku: schema.stockItem.sku,
              alias: schema.stockItem.alias,
              barcode: schema.stockItem.barcode,
              hsnSac: schema.stockItem.hsnSac,
              gstRate: schema.stockItem.gstRate,
              baseUnit: schema.stockItem.baseUnit,
              sellingPrice: schema.stockItem.standardSellingPrice,
            })
            .from(schema.stockItem)
            .where(
              and(
                eq(schema.stockItem.companyId, input.companyId!),
                or(
                  eq(schema.stockItem.barcode, effectiveCode),
                  eq(schema.stockItem.sku, effectiveCode),
                  eq(schema.stockItem.alias, effectiveCode),
                  eq(schema.stockItem.barcode, raw),
                ),
              ),
            )
            .limit(1);
          return rows[0] ?? null;
        },
      );

      if (dbMatch) {
        return {
          code: raw,
          format,
          checkDigitValid,
          gs1Country,
          matchedInCompany: true,
          existingItem: {
            id: dbMatch.id,
            name: dbMatch.name,
            sku: dbMatch.sku,
            barcode: dbMatch.barcode,
            hsnSac: dbMatch.hsnSac,
            gstRate: dbMatch.gstRate,
            sellingPrice: dbMatch.sellingPrice,
            baseUnit: dbMatch.baseUnit,
            currentStock: null,
          },
          title: dbMatch.name,
          brand: null,
          description: null,
          barcode: dbMatch.barcode ?? effectiveCode,
          suggestedUom: null,
          suggestedCategory: null,
          suggestedHsn: dbMatch.hsnSac,
          suggestedGstRate: dbMatch.gstRate,
          imageUrl: null,
          source: "company_db",
          confidence: "high",
          capture,
          batchNo: gs1128.batchNo,
          expiryDate: gs1128.expiryDate,
        };
      }
    } catch {
      // Continue waterfall gracefully if DB lookup fails
    }
  }

  // Layer 2: Structured QR payloads (GST e-Invoice / UPI)
  if (capture.kind === "gst_qr" || capture.kind === "upi_qr") {
    return {
      code: raw,
      format,
      checkDigitValid: null,
      gs1Country: "India",
      matchedInCompany: false,
      existingItem: null,
      title:
        capture.kind === "gst_qr"
          ? (capture.gstQr?.docNo ??
            capture.gstQr?.sellerGstin ??
            "GST e-Invoice")
          : (capture.upiQr?.payeeName ?? capture.upiQr?.payeeVpa ?? "UPI QR"),
      brand: null,
      description: null,
      barcode: null,
      suggestedUom: null,
      suggestedCategory: null,
      suggestedHsn: capture.gstQr?.mainHsnCode ?? null,
      suggestedGstRate: null,
      imageUrl: null,
      source: "gs1_parser",
      confidence: "high",
      capture,
      batchNo: gs1128.batchNo,
      expiryDate: gs1128.expiryDate,
    };
  }

  // Layer 3 & 4: Public Open Product Databases + Indian ERP smart mapping
  if (isNumericGtin) {
    const external = await lookupExternalBarcodeCatalog(
      digits,
      input.fetchImpl ?? fetch,
    );
    if (external) {
      const hsn = inferHsnFromMetadata(external.title, external.categories);
      const suggestedUom = mapQuantityToUom(external.quantity);
      const firstCategory =
        external.categories
          ?.split(",")[0]
          ?.replace(/^[a-z]{2}:/i, "")
          .trim() || null;
      return {
        code: raw,
        format,
        checkDigitValid,
        gs1Country,
        matchedInCompany: false,
        existingItem: null,
        title: external.title,
        brand: external.brand,
        description: external.description,
        barcode: digits,
        suggestedUom,
        suggestedCategory: firstCategory,
        suggestedHsn: hsn.suggestedHsn,
        suggestedGstRate: hsn.suggestedGstRate,
        imageUrl: external.imageUrl,
        source: external.source,
        confidence: "medium",
        capture,
        batchNo: gs1128.batchNo,
        expiryDate: gs1128.expiryDate,
      };
    }
  }

  return {
    code: raw,
    format,
    checkDigitValid,
    gs1Country,
    matchedInCompany: false,
    existingItem: null,
    title: null,
    brand: null,
    description: null,
    barcode: isNumericGtin ? digits : raw,
    suggestedUom: isNumericGtin ? "Pcs" : null,
    suggestedCategory: null,
    suggestedHsn: null,
    suggestedGstRate: null,
    imageUrl: null,
    source: "unmatched",
    confidence: "low",
    capture,
    batchNo: gs1128.batchNo,
    expiryDate: gs1128.expiryDate,
  };
}
