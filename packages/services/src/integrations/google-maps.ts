import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { sanitizeApiKey, sanitizeHttpHeaders } from "@coridawn/ai";
import { ensureMoneyDecimalConfig } from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import {
  extractIndianPlaceAddress,
  INDIAN_STATE_CENTERS,
  stripPlusCodesFromText,
  type ReportScope,
} from "@coridawn/contracts";
import { GST_STATE_MAP } from "@coridawn/tax";

ensureMoneyDecimalConfig();

const pgClient = createSql();

/**
 * Maximum coordinate cache lifetime in days per Google Maps Platform Service Specific Terms
 * Section 3.2.3(b): https://cloud.google.com/maps-platform/terms/maps-service-terms
 * (`place_id` may be stored indefinitely; lat/lng coordinates expire after 30 days).
 */
export const GEO_COORDS_TTL_DAYS = 30;
export const DEFAULT_MAPS_DAILY_BUDGET_CALLS = 200;
export type MapsBudgetOperation =
  "autocomplete" | "static" | "details" | "routes" | "geocode";

export const DEFAULT_MAPS_DAILY_BUDGETS: Record<MapsBudgetOperation, number> = {
  autocomplete: 100,
  static: 200,
  details: 100,
  routes: 50,
  geocode: 50,
};

const MAPS_BUDGET_ENV_KEY: Record<MapsBudgetOperation, string> = {
  autocomplete: "MAPS_DAILY_BUDGET_AUTOCOMPLETE",
  static: "MAPS_DAILY_BUDGET_STATIC",
  details: "MAPS_DAILY_BUDGET_DETAILS",
  routes: "MAPS_DAILY_BUDGET_ROUTES",
  geocode: "MAPS_DAILY_BUDGET_GEOCODE",
};

export const STATIC_MAP_MAX_WIDTH = 480;
export const STATIC_MAP_MAX_HEIGHT = 270;
export const STATIC_MAP_DEFAULT_WIDTH = 360;
export const STATIC_MAP_DEFAULT_HEIGHT = 200;

const MS_PER_DAY = 86_400_000;
const MAX_CACHED_AUTOCOMPLETE_SESSIONS = 10_000;
const loggedDegradeNotices = new Set<string>();
const countedAutocompleteSessions = new Map<string, number>();

function logOnce(key: string, message: string): void {
  if (loggedDegradeNotices.has(key)) return;
  loggedDegradeNotices.add(key);
  console.warn(`[google-maps] ${message}`);
}

/** Test-only helper to clear per-process once-only degrade warning and session caches. */
export function _resetMapsWarningCacheForTests(): void {
  loggedDegradeNotices.clear();
  countedAutocompleteSessions.clear();
}

export const INDIAN_STATE_TO_GST_CODE: Record<string, string> = {
  "jammu and kashmir": "01",
  "jammu & kashmir": "01",
  "himachal pradesh": "02",
  punjab: "03",
  chandigarh: "04",
  uttarakhand: "05",
  uttaranchal: "05",
  haryana: "06",
  delhi: "07",
  "nct of delhi": "07",
  "new delhi": "07",
  rajasthan: "08",
  "uttar pradesh": "09",
  bihar: "10",
  sikkim: "11",
  "arunachal pradesh": "12",
  nagaland: "13",
  manipur: "14",
  mizoram: "15",
  tripura: "16",
  meghalaya: "17",
  assam: "18",
  "west bengal": "19",
  jharkhand: "20",
  odisha: "21",
  orissa: "21",
  chhattisgarh: "22",
  "madhya pradesh": "23",
  gujarat: "24",
  "daman and diu": "25",
  "dadra and nagar haveli": "26",
  "dadra and nagar haveli and daman and diu": "26",
  maharashtra: "27",
  "andhra pradesh": "37",
  karnataka: "29",
  goa: "30",
  lakshadweep: "31",
  kerala: "32",
  "tamil nadu": "33",
  puducherry: "34",
  pondicherry: "34",
  "andaman and nicobar islands": "35",
  telangana: "36",
  ladakh: "38",
};

export function resolveGstStateCodeFromName(
  stateName: string | null | undefined,
): string | null {
  if (!stateName) return null;
  const clean = stateName
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^a-z0-9\s&]/g, "")
    .trim();
  return INDIAN_STATE_TO_GST_CODE[clean] ?? null;
}

/** Server-only Maps key reader. Uses GOOGLE_MAPS_SERVER_API_KEY exclusively. */
export function getGoogleMapsServerKey(): string | null {
  const serverKey = sanitizeApiKey(
    process.env.GOOGLE_MAPS_SERVER_API_KEY,
    "GOOGLE_MAPS_SERVER_API_KEY",
  );
  if (serverKey.warning) {
    logOnce("invalid-server-key", serverKey.warning);
  }
  return serverKey.value;
}

export function isMapsKillSwitched(): boolean {
  const raw = (process.env.MAPS_KILL_SWITCH ?? "").trim().toLowerCase();
  const active = raw === "1" || raw === "true" || raw === "yes";
  if (active) {
    logOnce(
      "kill-switch",
      "MAPS_KILL_SWITCH is active; Google Maps API calls are disabled and degraded to vector/manual mode.",
    );
  }
  return active;
}

function parseNonNegativeBudgetInt(raw: string | undefined): number | null {
  const clean = (raw ?? "").trim();
  if (!clean || !/^\d+$/.test(clean)) return null;
  const parsed = Number.parseInt(clean, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

export function getMapsDailyBudgetLimit(
  operation?: MapsBudgetOperation,
): number {
  if (operation) {
    const specific = parseNonNegativeBudgetInt(
      process.env[MAPS_BUDGET_ENV_KEY[operation]],
    );
    if (specific !== null) return specific;
    const legacyFallback = parseNonNegativeBudgetInt(
      process.env.MAPS_DAILY_BUDGET_CALLS,
    );
    if (legacyFallback !== null) return legacyFallback;
    return DEFAULT_MAPS_DAILY_BUDGETS[operation];
  }
  const legacy = parseNonNegativeBudgetInt(process.env.MAPS_DAILY_BUDGET_CALLS);
  return legacy ?? DEFAULT_MAPS_DAILY_BUDGET_CALLS;
}

export function isGeoCoordinateExpired(
  geoRefreshedAt: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!geoRefreshedAt) return true;
  const parsed =
    geoRefreshedAt instanceof Date
      ? geoRefreshedAt
      : new Date(String(geoRefreshedAt));
  const ts = parsed.getTime();
  if (!Number.isFinite(ts)) return true;
  const ageDays = new Decimal(now.getTime()).minus(ts).div(MS_PER_DAY);
  return ageDays.gte(GEO_COORDS_TTL_DAYS);
}

export type MapsBudgetResult =
  | { allowed: true; used: number; limit: number }
  | {
      allowed: false;
      reason: "kill_switch" | "budget_exceeded" | "unconfigured";
      used: number;
      limit: number;
    };

function recordCountedAutocompleteSession(
  sessionKey: string,
  usedCount: number,
): void {
  if (countedAutocompleteSessions.size >= MAX_CACHED_AUTOCOMPLETE_SESSIONS) {
    const oldest = countedAutocompleteSessions.keys().next().value;
    if (oldest) countedAutocompleteSessions.delete(oldest);
  }
  countedAutocompleteSessions.set(sessionKey, usedCount);
}

export async function checkAndConsumeMapsBudget(
  companyId: string,
  options?: {
    usageDate?: string;
    operation?: MapsBudgetOperation;
    sessionToken?: string;
    _incrementFn?: (args: {
      companyId: string;
      usageDate: string;
      operation: MapsBudgetOperation;
      limit: number;
    }) => Promise<number | null>;
  },
): Promise<MapsBudgetResult> {
  const op: MapsBudgetOperation = options?.operation ?? "static";
  const limit = getMapsDailyBudgetLimit(options?.operation);

  if (isMapsKillSwitched()) {
    return {
      allowed: false,
      reason: "kill_switch",
      used: 0,
      limit,
    };
  }
  if (limit <= 0) {
    logOnce(
      `budget-zero:${companyId}:${op}`,
      `Daily Maps ${op} budget is 0 for company ${companyId}; degrading to vector mode.`,
    );
    return { allowed: false, reason: "budget_exceeded", used: 0, limit };
  }

  const usageDate = options?.usageDate ?? new Date().toISOString().slice(0, 10);

  const cleanToken = options?.sessionToken?.trim();
  const sessionKey =
    op === "autocomplete" && cleanToken
      ? `${companyId}:${usageDate}:${cleanToken}`
      : null;

  if (sessionKey && countedAutocompleteSessions.has(sessionKey)) {
    const cachedUsed = countedAutocompleteSessions.get(sessionKey) ?? 1;
    return { allowed: true, used: cachedUsed, limit };
  }

  try {
    const updated = options?._incrementFn
      ? await options._incrementFn({
          companyId,
          usageDate,
          operation: op,
          limit,
        })
      : await withTenantTx(pgClient, companyId, "system", async (tx) => {
          const rows = await tx.execute<{ call_count: number }>(sql`
            INSERT INTO maps_usage_daily (company_id, usage_date, operation, call_count, updated_at)
            VALUES (${companyId}::uuid, ${usageDate}::date, ${op}, 1, NOW())
            ON CONFLICT (company_id, usage_date, operation)
            DO UPDATE SET
              call_count = maps_usage_daily.call_count + 1,
              updated_at = NOW()
            WHERE maps_usage_daily.call_count < ${limit}
            RETURNING call_count
          `);
          return rows[0]?.call_count ?? null;
        });

    if (updated === null) {
      logOnce(
        `budget-exceeded:${companyId}:${usageDate}:${op}`,
        `Daily Maps ${op} budget (${limit}) reached for company ${companyId} on ${usageDate}; degrading to vector mode.`,
      );
      return {
        allowed: false,
        reason: "budget_exceeded",
        used: limit,
        limit,
      };
    }

    if (sessionKey) {
      recordCountedAutocompleteSession(sessionKey, updated);
    }

    return { allowed: true, used: updated, limit };
  } catch (err) {
    logOnce(
      `budget-db-err:${companyId}:${op}`,
      `Maps ${op} budget counter error (${err instanceof Error ? err.message : String(err)}); degrading to vector mode.`,
    );
    return { allowed: false, reason: "budget_exceeded", used: limit, limit };
  }
}

export type GeocodePrecision =
  | "ROOFTOP"
  | "RANGE_INTERPOLATED"
  | "GEOMETRIC_CENTER"
  | "APPROXIMATE"
  | "PLACE_ID";

export const HIGH_PRECISION_GEOCODE_TIERS = new Set<GeocodePrecision>([
  "ROOFTOP",
  "RANGE_INTERPOLATED",
  "PLACE_ID",
]);

export function isHighPrecisionGeocode(precision?: string | null): boolean {
  if (!precision) return false;
  return HIGH_PRECISION_GEOCODE_TIERS.has(
    precision.trim().toUpperCase() as GeocodePrecision,
  );
}

function geocodePrecisionScore(precision?: string | null): number {
  switch ((precision ?? "").trim().toUpperCase()) {
    case "PLACE_ID":
    case "ROOFTOP":
      return 4;
    case "RANGE_INTERPOLATED":
      return 3;
    case "GEOMETRIC_CENTER":
      return 2;
    case "APPROXIMATE":
      return 1;
    default:
      return 0;
  }
}

export interface IndianAutocompletePrediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string | null;
}

export interface ResolvedIndianPlaceDetails {
  placeId: string;
  formattedAddress: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string | null;
  district: string | null;
  pincode: string | null;
  stateName: string | null;
  gstStateCode: string | null;
  latitude: string | null;
  longitude: string | null;
  geoRefreshedAt: string | null;
  geocodePrecision: "PLACE_ID";
}

/**
 * Lightweight Places Autocomplete (New): India-restricted (`includedRegionCodes: ["in"]`),
 * session-token scoped, and strictly requests prediction IDs/labels only (zero eager Place Details calls).
 */
export async function autocompleteIndianAddress(
  query: string,
  sessionToken?: string,
  options?: {
    companyId?: string;
    stateCode?: string | null;
    pincode?: string | null;
  },
): Promise<{
  configured: boolean;
  degraded?: boolean;
  suggestions: IndianAutocompletePrediction[];
  error?: string;
}> {
  if (isMapsKillSwitched()) {
    return { configured: false, degraded: true, suggestions: [] };
  }

  const cleanQuery = query.trim();
  const apiKey = getGoogleMapsServerKey();
  if (cleanQuery.length < 3) {
    return { configured: Boolean(apiKey), suggestions: [] };
  }
  if (!apiKey) {
    return { configured: false, suggestions: [] };
  }

  if (options?.companyId) {
    const budget = await checkAndConsumeMapsBudget(options.companyId, {
      operation: "autocomplete",
      sessionToken,
    });
    if (!budget.allowed) {
      return { configured: false, degraded: true, suggestions: [] };
    }
  }

  const trimmedState = (options?.stateCode ?? "").trim().padStart(2, "0");
  const stateCenter = trimmedState
    ? INDIAN_STATE_CENTERS[trimmedState]
    : undefined;

  try {
    const autoRes = await fetch(
      "https://places.googleapis.com/v1/places:autocomplete",
      {
        method: "POST",
        headers: sanitizeHttpHeaders({
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat",
        }),
        body: JSON.stringify({
          input:
            options?.pincode &&
            /^\d{6}$/.test(options.pincode.trim()) &&
            !cleanQuery.includes(options.pincode.trim())
              ? `${cleanQuery} ${options.pincode.trim()}`
              : cleanQuery,
          includedRegionCodes: ["in"],
          ...(stateCenter
            ? {
                locationBias: {
                  circle: {
                    center: stateCenter,
                    radius: 50000.0,
                  },
                },
              }
            : {}),
          ...(sessionToken ? { sessionToken } : {}),
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );

    if (!autoRes.ok) {
      return {
        configured: true,
        suggestions: [],
        error: `Google Places lookup returned HTTP ${autoRes.status}`,
      };
    }

    const autoJson = (await autoRes.json()) as {
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
        };
      }>;
    };

    const suggestions = (autoJson.suggestions ?? [])
      .map((s) => s.placePrediction)
      .filter(
        (
          p,
        ): p is {
          placeId: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
        } => Boolean(p?.placeId),
      )
      .slice(0, 5)
      .map((pred): IndianAutocompletePrediction => {
        const rawDescription = pred.text?.text?.trim() || cleanQuery;
        const description =
          stripPlusCodesFromText(rawDescription) || rawDescription;
        const rawMain =
          pred.structuredFormat?.mainText?.text?.trim() || description;
        const mainText = stripPlusCodesFromText(rawMain) || description;
        const rawSecondary =
          pred.structuredFormat?.secondaryText?.text?.trim() || null;
        const secondaryText = rawSecondary
          ? stripPlusCodesFromText(rawSecondary) || null
          : null;
        return {
          placeId: pred.placeId,
          description,
          mainText,
          secondaryText,
        };
      });

    return { configured: true, suggestions };
  } catch (err) {
    return {
      configured: true,
      suggestions: [],
      error: err instanceof Error ? err.message : "Places lookup failed",
    };
  }
}

function formatCoordString(raw: unknown): string | null {
  if (typeof raw !== "number" && typeof raw !== "string") return null;
  try {
    const dec = new Decimal(String(raw));
    if (!dec.isFinite()) return null;
    return dec.toFixed(6);
  } catch {
    return null;
  }
}

/**
 * Fetches full Place Details + coordinates ONLY when the user explicitly selects an autocomplete item.
 */
export async function resolveIndianPlaceDetails(
  placeId: string,
  sessionToken?: string,
  options?: { companyId?: string; mainText?: string | null },
): Promise<{
  configured: boolean;
  degraded?: boolean;
  place: ResolvedIndianPlaceDetails | null;
  error?: string;
}> {
  if (isMapsKillSwitched()) {
    return { configured: false, degraded: true, place: null };
  }
  const cleanPlaceId = placeId.trim();
  const apiKey = getGoogleMapsServerKey();
  if (!apiKey) {
    return { configured: false, place: null };
  }
  if (!cleanPlaceId) {
    return { configured: true, place: null, error: "Place ID is required." };
  }
  if (options?.companyId) {
    const budget = await checkAndConsumeMapsBudget(options.companyId, {
      operation: "details",
    });
    if (!budget.allowed) {
      return { configured: false, degraded: true, place: null };
    }
  }

  try {
    const qs = sessionToken
      ? `?sessionToken=${encodeURIComponent(sessionToken)}`
      : "";
    const detailRes = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanPlaceId)}${qs}`,
      {
        headers: sanitizeHttpHeaders({
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "id,formattedAddress,addressComponents,location",
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!detailRes.ok) {
      return {
        configured: true,
        place: null,
        error: `Google Place details returned HTTP ${detailRes.status}`,
      };
    }
    const detail = (await detailRes.json()) as {
      id?: string;
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      addressComponents?: Array<{
        longText?: string;
        shortText?: string;
        types?: string[];
      }>;
    };

    const extracted = extractIndianPlaceAddress({
      placeId: detail.id || cleanPlaceId,
      formattedAddress: detail.formattedAddress,
      fallbackMainText: options?.mainText ?? null,
      addressComponents: detail.addressComponents,
    });
    const latitude = formatCoordString(detail.location?.latitude);
    const longitude = formatCoordString(detail.location?.longitude);

    return {
      configured: true,
      place: {
        placeId: extracted.placeId,
        formattedAddress: extracted.formattedAddress,
        addressLine1: extracted.addressLine1,
        addressLine2: extracted.addressLine2,
        city: extracted.city,
        district: extracted.district,
        pincode: extracted.pincode,
        stateName: extracted.stateName,
        gstStateCode:
          extracted.gstStateCode ??
          resolveGstStateCodeFromName(extracted.stateName),
        latitude,
        longitude,
        geoRefreshedAt: latitude && longitude ? new Date().toISOString() : null,
        geocodePrecision: "PLACE_ID",
      },
    };
  } catch (err) {
    return {
      configured: true,
      place: null,
      error: err instanceof Error ? err.message : "Place details lookup failed",
    };
  }
}

export interface GeocodeResult {
  configured: boolean;
  degraded?: boolean;
  placeId: string | null;
  latitude: string | null;
  longitude: string | null;
  geoRefreshedAt: string | null;
  geocodePrecision?: GeocodePrecision | null;
  error?: string;
}

const NOISY_UNIT_PREFIX_RE =
  /^(?:(?:ground|first|second|third|fourth|fifth|upper\s+ground|lower\s+ground|\d+(?:st|nd|rd|th))\s+floor|g\.?\s*f\.?|f\.?\s*f\.?|s\.?\s*f\.?|basement|mezzanine|shop\s*(?:no\.?|#)?\s*[a-z0-9/-]*|office\s*(?:no\.?|#)?\s*[a-z0-9/-]*|flat\s*(?:no\.?|#)?\s*[a-z0-9/-]*|room\s*(?:no\.?|#)?\s*[a-z0-9/-]*|cabin\s*(?:no\.?|#)?\s*[a-z0-9/-]*|suite\s*(?:no\.?|#)?\s*[a-z0-9/-]*|stall\s*(?:no\.?|#)?\s*[a-z0-9/-]*|godown\s*(?:no\.?|#)?\s*[a-z0-9/-]*|plot\s*(?:no\.?|#)\s*|door\s*(?:no\.?|#)\s*|h\.?\s*no\.?\s*)\s*/i;

const PIN_TOKEN_RE = /\b([1-9]\d{5})\b/g;

/**
 * Normalizes messy GSTIN/manual Indian addresses: collapses extra commas/whitespace,
 * deduplicates repeated PIN codes, repeated state/city tokens, and generates a
 * cleaner fallback variant with noisy floor/unit prefixes stripped.
 */
export function normalizeIndianAddressForGeocode(
  rawAddress: string,
  hints?: {
    city?: string | null;
    stateName?: string | null;
    pincode?: string | null;
  },
): {
  normalized: string;
  strippedForRetry: string;
  pincode: string | null;
} {
  let detectedPin: string | null =
    hints?.pincode && /^[1-9]\d{5}$/.test(hints.pincode.trim())
      ? hints.pincode.trim()
      : null;

  const pinMatches = rawAddress.match(PIN_TOKEN_RE);
  if (!detectedPin && pinMatches && pinMatches.length > 0) {
    detectedPin = pinMatches[pinMatches.length - 1] ?? null;
  }

  const rawSegments = rawAddress
    .replace(/\r?\n/g, ",")
    .split(/[;,]+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const cleanSegments: string[] = [];

  for (const seg of rawSegments) {
    const withoutPin = seg
      .replace(PIN_TOKEN_RE, (m) => {
        if (!detectedPin) detectedPin = m;
        return "";
      })
      .replace(/[-–,\s]+$/g, "")
      .replace(/^[-–,\s]+/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    if (!withoutPin || /^india$/i.test(withoutPin)) continue;
    const key = withoutPin.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleanSegments.push(withoutPin);
  }

  if (hints?.city?.trim()) {
    const cityClean = hints.city.trim();
    if (!seen.has(cityClean.toLowerCase())) {
      seen.add(cityClean.toLowerCase());
      cleanSegments.push(cityClean);
    }
  }
  if (hints?.stateName?.trim()) {
    const stClean = hints.stateName.trim();
    if (!seen.has(stClean.toLowerCase())) {
      seen.add(stClean.toLowerCase());
      cleanSegments.push(stClean);
    }
  }

  const tail = [...(detectedPin ? [detectedPin] : []), "India"];
  const normalized = [...cleanSegments, ...tail].join(", ");

  const strippedSegments = cleanSegments
    .map((seg, idx) => {
      const next = seg.replace(NOISY_UNIT_PREFIX_RE, "").trim();
      // Drop pure unit-only leading segment if at least 2 meaningful segments follow
      if (!next && idx === 0 && cleanSegments.length > 2) return "";
      if (
        idx === 0 &&
        /^(?:wa|wz|plot|unit|sec|bldg)\s*-?\s*\d+[a-z]?$/i.test(next) &&
        cleanSegments.length > 3
      ) {
        return "";
      }
      return next;
    })
    .filter(Boolean);

  const strippedForRetry =
    strippedSegments.length > 0
      ? [...strippedSegments, ...tail].join(", ")
      : normalized;

  return {
    normalized,
    strippedForRetry,
    pincode: detectedPin,
  };
}

function normalizeLocationType(raw: unknown): GeocodePrecision {
  switch (
    String(raw ?? "")
      .trim()
      .toUpperCase()
  ) {
    case "ROOFTOP":
      return "ROOFTOP";
    case "RANGE_INTERPOLATED":
      return "RANGE_INTERPOLATED";
    case "GEOMETRIC_CENTER":
      return "GEOMETRIC_CENTER";
    default:
      return "APPROXIMATE";
  }
}

async function runSingleGoogleGeocode(input: {
  address: string;
  pincode: string | null;
  apiKey: string;
}): Promise<{
  placeId: string | null;
  latitude: string | null;
  longitude: string | null;
  geocodePrecision: GeocodePrecision;
} | null> {
  const components = input.pincode
    ? `country:IN|postal_code:${input.pincode}`
    : "country:IN";
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(input.address)}&components=${encodeURIComponent(components)}&key=${encodeURIComponent(input.apiKey)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    status?: string;
    results?: Array<{
      place_id?: string;
      geometry?: {
        location?: { lat?: number; lng?: number };
        location_type?: string;
      };
    }>;
  };
  const first = json.results?.[0];
  if (!first) return null;
  const latitude = formatCoordString(first.geometry?.location?.lat);
  const longitude = formatCoordString(first.geometry?.location?.lng);
  if (!latitude || !longitude) return null;
  return {
    placeId: first.place_id ?? null,
    latitude,
    longitude,
    geocodePrecision: normalizeLocationType(first.geometry?.location_type),
  };
}

async function runPlacesTextSearchFallback(input: {
  textQuery: string;
  apiKey: string;
}): Promise<{
  placeId: string | null;
  latitude: string | null;
  longitude: string | null;
  geocodePrecision: GeocodePrecision;
} | null> {
  const res = await fetch(
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      headers: sanitizeHttpHeaders({
        "Content-Type": "application/json",
        "X-Goog-Api-Key": input.apiKey,
        "X-Goog-FieldMask": "places.id,places.location,places.types",
      }),
      body: JSON.stringify({
        textQuery: input.textQuery,
        includedRegionCodes: ["in"],
        maxResultCount: 1,
      }),
      signal: AbortSignal.timeout(5_000),
    },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    places?: Array<{
      id?: string;
      location?: { latitude?: number; longitude?: number };
      types?: string[];
    }>;
  };
  const first = json.places?.[0];
  if (!first?.location) return null;
  const latitude = formatCoordString(first.location.latitude);
  const longitude = formatCoordString(first.location.longitude);
  if (!latitude || !longitude) return null;

  const types = new Set(first.types ?? []);
  const streetOrPremiseLevel =
    types.has("street_address") ||
    types.has("premise") ||
    types.has("subpremise") ||
    types.has("establishment") ||
    types.has("point_of_interest") ||
    types.has("store");
  return {
    placeId: first.id ?? null,
    latitude,
    longitude,
    geocodePrecision: streetOrPremiseLevel
      ? "RANGE_INTERPOLATED"
      : "APPROXIMATE",
  };
}

/**
 * Server-side one-shot Geocoding with progressive Indian address normalization.
 * Uses direct Place Details when `placeId` is provided, otherwise up to 3 fallback
 * queries while enforcing `202612101000` daily budget limits. Never call during render.
 */
export async function geocodeIndianAddress(
  addressText: string,
  options?: {
    companyId?: string;
    placeId?: string | null;
    entityName?: string | null;
    locality?: string | null;
    city?: string | null;
    stateName?: string | null;
    pincode?: string | null;
  },
): Promise<GeocodeResult> {
  if (isMapsKillSwitched()) {
    return {
      configured: false,
      degraded: true,
      placeId: null,
      latitude: null,
      longitude: null,
      geoRefreshedAt: null,
      geocodePrecision: null,
    };
  }

  // Exact Places selection skips text geocoding cleanly
  const cleanPlaceId = options?.placeId?.trim();
  if (cleanPlaceId) {
    const resolved = await resolveIndianPlaceDetails(cleanPlaceId, undefined, {
      companyId: options?.companyId,
    });
    if (resolved.place?.latitude && resolved.place?.longitude) {
      return {
        configured: resolved.configured,
        degraded: resolved.degraded,
        placeId: resolved.place.placeId,
        latitude: resolved.place.latitude,
        longitude: resolved.place.longitude,
        geoRefreshedAt: resolved.place.geoRefreshedAt,
        geocodePrecision: "PLACE_ID",
      };
    }
  }

  const clean = addressText.trim();
  const apiKey = getGoogleMapsServerKey();
  if (!apiKey) {
    return {
      configured: false,
      placeId: null,
      latitude: null,
      longitude: null,
      geoRefreshedAt: null,
      geocodePrecision: null,
    };
  }
  if (!clean) {
    return {
      configured: true,
      placeId: null,
      latitude: null,
      longitude: null,
      geoRefreshedAt: null,
      geocodePrecision: null,
    };
  }
  if (options?.companyId) {
    const budget = await checkAndConsumeMapsBudget(options.companyId, {
      operation: "geocode",
    });
    if (!budget.allowed) {
      return {
        configured: false,
        degraded: true,
        placeId: null,
        latitude: null,
        longitude: null,
        geoRefreshedAt: null,
        geocodePrecision: null,
      };
    }
  }

  try {
    const { normalized, strippedForRetry, pincode } =
      normalizeIndianAddressForGeocode(clean, {
        city: options?.city,
        stateName: options?.stateName,
        pincode: options?.pincode,
      });

    // Attempt 1: Full normalized Indian address + country:IN (+ postal_code when valid)
    let best = await runSingleGoogleGeocode({
      address: normalized,
      pincode,
      apiKey,
    });

    if (best && isHighPrecisionGeocode(best.geocodePrecision)) {
      return {
        configured: true,
        placeId: best.placeId,
        latitude: best.latitude,
        longitude: best.longitude,
        geoRefreshedAt: new Date().toISOString(),
        geocodePrecision: best.geocodePrecision,
      };
    }

    // Attempt 2: Strip noisy unit/floor prefixes (GROUND FLOOR, SHOP NO, etc.)
    const retryQuery =
      strippedForRetry !== normalized
        ? strippedForRetry
        : [options?.locality, options?.city, options?.stateName, pincode]
            .filter((p) => Boolean(p && p.trim()))
            .join(", ");

    if (retryQuery && retryQuery !== normalized) {
      const attempt2 = await runSingleGoogleGeocode({
        address: retryQuery,
        pincode,
        apiKey,
      });
      if (
        attempt2 &&
        geocodePrecisionScore(attempt2.geocodePrecision) >
          geocodePrecisionScore(best?.geocodePrecision)
      ) {
        best = attempt2;
      }
      if (best && isHighPrecisionGeocode(best.geocodePrecision)) {
        return {
          configured: true,
          placeId: best.placeId,
          latitude: best.latitude,
          longitude: best.longitude,
          geoRefreshedAt: new Date().toISOString(),
          geocodePrecision: best.geocodePrecision,
        };
      }
    }

    // Attempt 3: Places Text Search fallback for commercial establishments/markets
    if (options?.entityName?.trim()) {
      const placeQuery = [
        options.entityName.trim(),
        options.locality?.trim() ||
          strippedForRetry.split(",")[0]?.trim() ||
          null,
        options.city?.trim(),
        pincode,
      ]
        .filter((p): p is string => Boolean(p && p.trim()))
        .join(", ");
      const attempt3 = await runPlacesTextSearchFallback({
        textQuery: placeQuery,
        apiKey,
      });
      if (
        attempt3 &&
        geocodePrecisionScore(attempt3.geocodePrecision) >
          geocodePrecisionScore(best?.geocodePrecision)
      ) {
        best = attempt3;
      }
    }

    if (!best) {
      return {
        configured: true,
        placeId: null,
        latitude: null,
        longitude: null,
        geoRefreshedAt: null,
        geocodePrecision: null,
      };
    }

    return {
      configured: true,
      placeId: best.placeId,
      latitude: best.latitude,
      longitude: best.longitude,
      geoRefreshedAt: new Date().toISOString(),
      geocodePrecision: best.geocodePrecision,
    };
  } catch (err) {
    return {
      configured: true,
      placeId: null,
      latitude: null,
      longitude: null,
      geoRefreshedAt: null,
      geocodePrecision: null,
      error: err instanceof Error ? err.message : "Geocoding request failed",
    };
  }
}

export async function calculateEwayDistanceKm(
  originAddressOrPin: string,
  destinationAddressOrPin: string,
  options?: { companyId?: string; includeDuration?: boolean },
): Promise<{
  configured: boolean;
  degraded?: boolean;
  distanceKm: string | null;
  durationText: string | null;
  error?: string;
}> {
  if (isMapsKillSwitched()) {
    return {
      configured: false,
      degraded: true,
      distanceKm: null,
      durationText: null,
    };
  }

  const origin = originAddressOrPin.trim();
  const destination = destinationAddressOrPin.trim();
  const apiKey = getGoogleMapsServerKey();
  if (!origin || !destination) {
    return {
      configured: Boolean(apiKey),
      distanceKm: null,
      durationText: null,
      error: "Both dispatch and destination address or PIN code are required.",
    };
  }

  if (!apiKey) {
    return {
      configured: false,
      distanceKm: null,
      durationText: null,
    };
  }

  if (options?.companyId) {
    const budget = await checkAndConsumeMapsBudget(options.companyId, {
      operation: "routes",
    });
    if (!budget.allowed) {
      return {
        configured: false,
        degraded: true,
        distanceKm: null,
        durationText: null,
        error: "Daily Google Maps quota reached for this company.",
      };
    }
  }

  const fieldMask = options?.includeDuration
    ? "routes.distanceMeters,routes.duration"
    : "routes.distanceMeters";

  try {
    const res = await fetch(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",
        headers: sanitizeHttpHeaders({
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": fieldMask,
        }),
        body: JSON.stringify({
          origin: {
            address: /\bindia\b/i.test(origin) ? origin : `${origin}, India`,
          },
          destination: {
            address: /\bindia\b/i.test(destination)
              ? destination
              : `${destination}, India`,
          },
          travelMode: "DRIVE",
          units: "METRIC",
        }),
        signal: AbortSignal.timeout(7_000),
      },
    );

    if (!res.ok) {
      return {
        configured: true,
        distanceKm: null,
        durationText: null,
        error: `Google Routes API returned HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as {
      routes?: Array<{ distanceMeters?: number; duration?: string }>;
    };
    const route = json.routes?.[0];
    if (
      !route ||
      route.distanceMeters === undefined ||
      route.distanceMeters === null
    ) {
      return {
        configured: true,
        distanceKm: null,
        durationText: null,
        error: "No road route found between these locations.",
      };
    }

    const kmDec = new Decimal(String(route.distanceMeters))
      .div(1000)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    const distanceKm = kmDec.lt(1) ? "1" : kmDec.toString();

    let durationText: string | null = null;
    if (route.duration) {
      const secsMatch = /^(\d+)/.exec(route.duration.trim());
      if (secsMatch?.[1]) {
        const totalMins = new Decimal(secsMatch[1])
          .div(60)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        const hrs = totalMins.div(60).floor();
        const mins = totalMins.minus(hrs.times(60));
        durationText = hrs.gt(0)
          ? `${hrs.toString()}h ${mins.toString()}m`
          : `${mins.toString()}m`;
      }
    }

    return { configured: true, distanceKm, durationText };
  } catch (err) {
    return {
      configured: true,
      distanceKm: null,
      durationText: null,
      error: err instanceof Error ? err.message : "Route calculation failed",
    };
  }
}

export interface StaticMapUrlInput {
  latitude: string;
  longitude: string;
  width?: number;
  height?: number;
  dpr?: number;
  apiKey: string;
}

/**
 * Pure server-side Static Maps URL builder. Never run on the client.
 * Clamps size <= 480x270, uses zoom=14, scale=1 (2 only for dpr >= 2), desaturated styling, no default markers.
 */
export function buildStaticMapServerUrl(input: StaticMapUrlInput): string {
  const latDec = new Decimal(input.latitude.trim());
  const lngDec = new Decimal(input.longitude.trim());
  if (
    !latDec.isFinite() ||
    !lngDec.isFinite() ||
    latDec.lt(-90) ||
    latDec.gt(90) ||
    lngDec.lt(-180) ||
    lngDec.gt(180)
  ) {
    throw new Error("Invalid map coordinates.");
  }

  const rawW = input.width ?? STATIC_MAP_DEFAULT_WIDTH;
  const rawH = input.height ?? STATIC_MAP_DEFAULT_HEIGHT;
  const clampedW = new Decimal(String(rawW))
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .clamp(64, STATIC_MAP_MAX_WIDTH)
    .toString();
  const clampedH = new Decimal(String(rawH))
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .clamp(64, STATIC_MAP_MAX_HEIGHT)
    .toString();
  const scale = typeof input.dpr === "number" && input.dpr >= 2 ? "2" : "1";

  const center = `${latDec.toFixed(6)},${lngDec.toFixed(6)}`;
  const styles = [
    "feature:all|saturation:-45|lightness:22",
    "feature:landscape.man_made|element:geometry.fill|lightness:28",
    "feature:road|element:geometry.fill|color:0xffffff",
    "feature:road|element:labels.icon|visibility:off",
    "feature:water|element:geometry.fill|saturation:-20|lightness:25",
    "feature:poi|visibility:off",
    "feature:transit|visibility:off",
  ]
    .map((s) => `&style=${encodeURIComponent(s)}`)
    .join("");

  return (
    `https://maps.googleapis.com/maps/api/staticmap` +
    `?center=${encodeURIComponent(center)}` +
    `&zoom=14` +
    `&size=${clampedW}x${clampedH}` +
    `&scale=${scale}` +
    `&maptype=roadmap` +
    styles +
    `&key=${encodeURIComponent(input.apiKey)}`
  );
}

export interface EntityGeocodeTarget {
  id: string;
  name: string;
  addressText: string;
  locality: string | null;
  city: string | null;
  stateName: string | null;
  pincode: string | null;
  placeId: string | null;
  latitude: string | null;
  longitude: string | null;
  geoRefreshedAt: string | null;
  geocodePrecision: string | null;
}

export async function getEntityGeocodeTarget(
  scope: ReportScope,
  entityType: "party" | "godown",
  entityId: string,
): Promise<EntityGeocodeTarget | null> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    if (entityType === "party") {
      const rows = await tx.execute<{
        id: string;
        name: string;
        address: string | null;
        address_line1: string | null;
        address_line2: string | null;
        city: string | null;
        state_code: string | null;
        pincode: string | null;
        place_id: string | null;
        latitude: string | null;
        longitude: string | null;
        geo_refreshed_at: string | null;
        geocode_precision: string | null;
      }>(sql`
        SELECT id::text, name, address, address_line1, address_line2, city, state_code, pincode,
               place_id, latitude::text, longitude::text, geo_refreshed_at::text, geocode_precision
        FROM account
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${entityId}::uuid
          AND is_party = true
        LIMIT 1
      `);
      const r = rows[0];
      if (!r) return null;
      const stateName = r.state_code
        ? (GST_STATE_MAP.get(r.state_code) ?? null)
        : null;
      const addressText = [
        r.address_line1 || r.address,
        r.address_line2,
        r.city,
        stateName,
        r.pincode,
      ]
        .filter((p) => Boolean(p && p.trim()))
        .join(", ");
      return {
        id: r.id,
        name: r.name,
        addressText,
        locality: r.address_line2 ?? null,
        city: r.city ?? null,
        stateName,
        pincode: r.pincode ?? null,
        placeId: r.place_id,
        latitude: r.latitude,
        longitude: r.longitude,
        geoRefreshedAt: r.geo_refreshed_at,
        geocodePrecision: r.geocode_precision ?? null,
      };
    }

    const rows = await tx.execute<{
      id: string;
      name: string;
      address: string | null;
      city: string | null;
      state_code: string | null;
      pincode: string | null;
      place_id: string | null;
      latitude: string | null;
      longitude: string | null;
      geo_refreshed_at: string | null;
      geocode_precision: string | null;
    }>(sql`
      SELECT id::text, name, address, city, state_code, pincode,
             place_id, latitude::text, longitude::text, geo_refreshed_at::text, geocode_precision
      FROM godown
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${entityId}::uuid
      LIMIT 1
    `);
    const r = rows[0];
    if (!r) return null;
    const stateName = r.state_code
      ? (GST_STATE_MAP.get(r.state_code) ?? null)
      : null;
    const addressText = [r.address, r.city, stateName, r.pincode]
      .filter((p) => Boolean(p && p.trim()))
      .join(", ");
    return {
      id: r.id,
      name: r.name,
      addressText,
      locality: null,
      city: r.city ?? null,
      stateName,
      pincode: r.pincode ?? null,
      placeId: r.place_id,
      latitude: r.latitude,
      longitude: r.longitude,
      geoRefreshedAt: r.geo_refreshed_at,
      geocodePrecision: r.geocode_precision ?? null,
    };
  });
}

/** Manual "Refresh location" endpoint helper for party or godown records. */
export async function refreshEntityGeocode(
  scope: ReportScope,
  entityType: "party" | "godown",
  entityId: string,
): Promise<GeocodeResult> {
  const target = await getEntityGeocodeTarget(scope, entityType, entityId);
  if (!target || !target.addressText) {
    return {
      configured: Boolean(getGoogleMapsServerKey()),
      placeId: null,
      latitude: null,
      longitude: null,
      geoRefreshedAt: null,
      geocodePrecision: null,
      error: "Address is empty.",
    };
  }

  const geo = await geocodeIndianAddress(target.addressText, {
    companyId: scope.companyId,
    placeId: target.placeId,
    entityName: target.name,
    locality: target.locality,
    city: target.city,
    stateName: target.stateName,
    pincode: target.pincode,
  });
  if (!geo.latitude || !geo.longitude) {
    return geo;
  }

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const nextPlaceId = geo.placeId ?? target.placeId;
    const nextPrecision = geo.geocodePrecision ?? null;
    if (entityType === "party") {
      await tx.execute(sql`
        UPDATE account
        SET place_id = ${nextPlaceId},
            latitude = ${geo.latitude}::numeric,
            longitude = ${geo.longitude}::numeric,
            geo_refreshed_at = ${geo.geoRefreshedAt}::timestamptz,
            geocode_precision = ${nextPrecision},
            updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid AND id = ${entityId}::uuid
      `);
    } else {
      await tx.execute(sql`
        UPDATE godown
        SET place_id = ${nextPlaceId},
            latitude = ${geo.latitude}::numeric,
            longitude = ${geo.longitude}::numeric,
            geo_refreshed_at = ${geo.geoRefreshedAt}::timestamptz,
            geocode_precision = ${nextPrecision},
            updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid AND id = ${entityId}::uuid
      `);
    }
  });

  return geo;
}

/** Caches computed E-Way distance onto a voucher's `transport_details` JSONB column. */
export async function cacheVoucherDistanceKm(
  scope: ReportScope,
  voucherId: string,
  distanceKm: string,
): Promise<void> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      UPDATE voucher
      SET transport_details = COALESCE(transport_details, '{}'::jsonb) || ${JSON.stringify({ distanceKm })}::jsonb,
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${voucherId}::uuid
    `);
  });
}
