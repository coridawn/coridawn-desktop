import https from "node:https";
import tls from "node:tls";
import { createSql } from "@coridawn/db";
import { GST_STATE_MAP } from "@coridawn/tax";
import { IFSC_REGEX } from "@coridawn/validation";

const pgClient = createSql();

export type PublicLookupEntityType = "gstin" | "ifsc" | "pincode";

export const GSTIN_CACHE_TTL_DAYS = 1;
export const IFSC_CACHE_TTL_DAYS = 90;
export const PINCODE_CACHE_TTL_DAYS = 90;

const MEMORY_LRU_MAX = 250;
const MEMORY_LRU_TTL_MS = 10 * 60 * 1000;

interface MemoryEntry<T> {
  value: T;
  expiresAt: number;
}

const MEMORY_CACHE_KEY = "__indisoftpro_public_lookup_mem_v1__";
const INFLIGHT_KEY = "__indisoftpro_public_lookup_inflight_v1__";

function getMemoryCache(): Map<string, MemoryEntry<unknown>> {
  const g = globalThis as Record<string, unknown>;
  if (!g[MEMORY_CACHE_KEY]) {
    g[MEMORY_CACHE_KEY] = new Map<string, MemoryEntry<unknown>>();
  }
  return g[MEMORY_CACHE_KEY] as Map<string, MemoryEntry<unknown>>;
}

function getInFlightMap(): Map<string, Promise<unknown>> {
  const g = globalThis as Record<string, unknown>;
  if (!g[INFLIGHT_KEY]) {
    g[INFLIGHT_KEY] = new Map<string, Promise<unknown>>();
  }
  return g[INFLIGHT_KEY] as Map<string, Promise<unknown>>;
}

export function clearPublicLookupMemoryCache(): void {
  getMemoryCache().clear();
  getInFlightMap().clear();
}

export function getMemoryCachedLookup<T>(
  entityType: PublicLookupEntityType,
  identifier: string,
): T | null {
  const key = `${entityType}:${identifier}`;
  const map = getMemoryCache();
  const hit = map.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    map.delete(key);
    return null;
  }
  // Refresh LRU order
  map.delete(key);
  map.set(key, hit);
  return hit.value as T;
}

export function setMemoryCachedLookup<T>(
  entityType: PublicLookupEntityType,
  identifier: string,
  value: T,
  ttlMs = MEMORY_LRU_TTL_MS,
): void {
  const key = `${entityType}:${identifier}`;
  const map = getMemoryCache();
  if (map.size >= MEMORY_LRU_MAX) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export async function coalesceInFlight<T>(
  key: string,
  factory: () => Promise<T>,
): Promise<T> {
  const map = getInFlightMap();
  const existing = map.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = factory().finally(() => {
    map.delete(key);
  });
  map.set(key, promise);
  return promise;
}

export async function readPublicLookupDbCache<T>(
  entityType: PublicLookupEntityType,
  identifier: string,
): Promise<{
  payload: T;
  provider: string;
  isMock: boolean;
  fetchedAt: string;
} | null> {
  try {
    const rows = await pgClient<
      Array<{
        normalized_payload: T;
        provider: string;
        is_mock: boolean;
        fetched_at: string;
      }>
    >`
      SELECT normalized_payload, provider, is_mock, fetched_at::text
      FROM public_lookup_cache
      WHERE entity_type = ${entityType}
        AND identifier = ${identifier}
        AND expires_at > NOW()
      LIMIT 1
    `;
    const hit = rows[0];
    if (!hit?.normalized_payload) return null;
    const parsedPayload =
      typeof hit.normalized_payload === "string"
        ? (JSON.parse(hit.normalized_payload) as T)
        : hit.normalized_payload;
    if (!parsedPayload || typeof parsedPayload !== "object") return null;
    return {
      payload: parsedPayload,
      provider: hit.provider,
      isMock: Boolean(hit.is_mock),
      fetchedAt: hit.fetched_at,
    };
  } catch {
    return null;
  }
}

export async function writePublicLookupDbCache(params: {
  entityType: PublicLookupEntityType;
  identifier: string;
  status: string;
  provider: string;
  isMock: boolean;
  normalizedPayload: Record<string, unknown>;
  rawResponse?: Record<string, unknown> | null;
  ttlDays: number;
}): Promise<string> {
  const nowIso = new Date().toISOString();
  const expiresIso = new Date(
    Date.now() + params.ttlDays * 24 * 60 * 60 * 1000,
  ).toISOString();
  try {
    await pgClient`
      INSERT INTO public_lookup_cache (
        entity_type, identifier, status, provider, is_mock,
        normalized_payload, raw_response, fetched_at, expires_at, updated_at
      )
      VALUES (
        ${params.entityType}, ${params.identifier}, ${params.status},
        ${params.provider}, ${params.isMock},
        ${JSON.stringify(params.normalizedPayload)}::jsonb,
        ${params.rawResponse ? JSON.stringify(params.rawResponse) : null}::jsonb,
        ${nowIso}::timestamptz, ${expiresIso}::timestamptz, ${nowIso}::timestamptz
      )
      ON CONFLICT (entity_type, identifier) DO UPDATE SET
        status = EXCLUDED.status,
        provider = EXCLUDED.provider,
        is_mock = EXCLUDED.is_mock,
        normalized_payload = EXCLUDED.normalized_payload,
        raw_response = COALESCE(EXCLUDED.raw_response, public_lookup_cache.raw_response),
        fetched_at = EXCLUDED.fetched_at,
        expires_at = EXCLUDED.expires_at,
        updated_at = EXCLUDED.updated_at
    `;
  } catch {
    // Cache writes are best-effort and must never break a user lookup
  }
  return nowIso;
}

function isIsolatedTestEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VITEST || env.VITEST_WORKER_ID || env.QA_MODE === "1");
}

// ---------------------------------------------------------------------------
// State name -> GST state code matcher (for Razorpay IFSC & India Post PIN)
// ---------------------------------------------------------------------------

const STATE_NAME_ALIASES: Record<string, string> = {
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
  chattisgarh: "22",
  "madhya pradesh": "23",
  gujarat: "24",
  "dadra and nagar haveli": "26",
  "daman and diu": "26",
  "dadra & nagar haveli and daman & diu": "26",
  maharashtra: "27",
  karnataka: "29",
  goa: "30",
  lakshadweep: "31",
  kerala: "32",
  "tamil nadu": "33",
  puducherry: "34",
  pondicherry: "34",
  "andaman and nicobar islands": "35",
  "andaman & nicobar islands": "35",
  telangana: "36",
  "andhra pradesh": "37",
  ladakh: "38",
};

export function resolveIndianStateCodeByName(
  rawState: string | null | undefined,
): string | null {
  const norm = (rawState ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!norm) return null;
  if (STATE_NAME_ALIASES[norm]) return STATE_NAME_ALIASES[norm]!;
  for (const [code, label] of GST_STATE_MAP.entries()) {
    const cleanLabel = label.toLowerCase();
    if (
      cleanLabel === norm ||
      cleanLabel.replace("&", "and") === norm.replace("&", "and")
    ) {
      return code;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Razorpay Free Public IFSC API (`https://ifsc.razorpay.com/<IFSC>`)
// Zero API keys, zero paid credits.
// ---------------------------------------------------------------------------

export interface PublicIfscResult {
  ifsc: string;
  bank: string;
  branch: string;
  address: string;
  city: string;
  district: string | null;
  state: string;
  stateCode: string | null;
  micr: string | null;
  neft: boolean;
  rtgs: boolean;
  imps: boolean;
  upi: boolean;
  source: "cache" | "razorpay" | "mock";
  isMock: boolean;
  cached: boolean;
  fetchedAt: string;
}

const IFSC_PREFIX_FALLBACK: Record<
  string,
  { bank: string; branch: string; city: string; state: string }
> = {
  HDFC: {
    bank: "HDFC Bank",
    branch: "Sandoz House Worli",
    city: "Mumbai",
    state: "Maharashtra",
  },
  ICIC: {
    bank: "ICICI Bank",
    branch: "Bandra Kurla Complex",
    city: "Mumbai",
    state: "Maharashtra",
  },
  SBIN: {
    bank: "State Bank of India",
    branch: "Mumbai Main Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  AXIS: {
    bank: "Axis Bank",
    branch: "Worli Treasury Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  KKBK: {
    bank: "Kotak Mahindra Bank",
    branch: "Nariman Point",
    city: "Mumbai",
    state: "Maharashtra",
  },
  UTIB: {
    bank: "Axis Bank",
    branch: "Corporate Banking Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  YESB: {
    bank: "Yes Bank",
    branch: "Lower Parel",
    city: "Mumbai",
    state: "Maharashtra",
  },
  INDUS: {
    bank: "IndusInd Bank",
    branch: "Mumbai Fort",
    city: "Mumbai",
    state: "Maharashtra",
  },
};

export function parseRazorpayIfscPayload(
  ifsc: string,
  data: Record<string, unknown>,
): Omit<PublicIfscResult, "source" | "isMock" | "cached" | "fetchedAt"> {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const state = str(data.STATE || data.state);
  return {
    ifsc: str(data.IFSC || data.ifsc).toUpperCase() || ifsc,
    bank: str(data.BANK || data.bank),
    branch: str(data.BRANCH || data.branch),
    address: str(data.ADDRESS || data.address),
    city: str(data.CITY || data.CENTRE || data.city),
    district: str(data.DISTRICT || data.district) || null,
    state,
    stateCode: resolveIndianStateCodeByName(state),
    micr: str(data.MICR || data.micr) || null,
    neft: Boolean(data.NEFT ?? data.neft ?? true),
    rtgs: Boolean(data.RTGS ?? data.rtgs ?? true),
    imps: Boolean(data.IMPS ?? data.imps ?? true),
    upi: Boolean(data.UPI ?? data.upi ?? true),
  };
}

export async function lookupPublicIfsc(
  rawIfsc: string,
  options?: { forceRefresh?: boolean; fetchFn?: typeof fetch },
): Promise<PublicIfscResult> {
  const ifsc = rawIfsc
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "");
  if (!IFSC_REGEX.test(ifsc)) {
    throw new Error("IFSC must match 11-character format AAAA0BBBBBB.");
  }

  if (!options?.forceRefresh && !options?.fetchFn) {
    const mem = getMemoryCachedLookup<PublicIfscResult>("ifsc", ifsc);
    if (mem) {
      return { ...mem, source: "cache", cached: true };
    }
    const dbHit = await readPublicLookupDbCache<PublicIfscResult>("ifsc", ifsc);
    if (dbHit && (!dbHit.isMock || isIsolatedTestEnv())) {
      const result: PublicIfscResult = {
        ...dbHit.payload,
        ifsc,
        source: "cache",
        isMock: dbHit.isMock,
        cached: true,
        fetchedAt: dbHit.fetchedAt,
      };
      setMemoryCachedLookup("ifsc", ifsc, result);
      return result;
    }
  }

  return coalesceInFlight(
    `ifsc:${ifsc}:${Boolean(options?.fetchFn)}`,
    async () => {
      const hasCustomFetch = Boolean(options?.fetchFn);
      if (!hasCustomFetch && isIsolatedTestEnv()) {
        const prefix = ifsc.slice(0, 4);
        const preset = IFSC_PREFIX_FALLBACK[prefix];
        const result: PublicIfscResult = {
          ifsc,
          bank: preset?.bank ?? `${prefix} Bank`,
          branch: preset?.branch ?? `Branch ${ifsc.slice(5)}`,
          address: preset
            ? `${preset.branch}, ${preset.city}, ${preset.state}`
            : "India",
          city: preset?.city ?? "Mumbai",
          district: preset?.city ?? "Mumbai",
          state: preset?.state ?? "Maharashtra",
          stateCode: resolveIndianStateCodeByName(
            preset?.state ?? "Maharashtra",
          ),
          micr: "400240001",
          neft: true,
          rtgs: true,
          imps: true,
          upi: true,
          source: "mock",
          isMock: true,
          cached: false,
          fetchedAt: new Date().toISOString(),
        };
        return result;
      }

      const fetcher = options?.fetchFn ?? fetch;
      const url = `https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`;
      const res = await fetcher(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      });
      if (res.status === 404) {
        throw new Error(`IFSC ${ifsc} was not found in RBI bank directory.`);
      }
      if (!res.ok) {
        throw new Error(`IFSC lookup failed (HTTP ${res.status}).`);
      }
      const rawBody = (await res.json()) as Record<string, unknown>;
      const parsed = parseRazorpayIfscPayload(ifsc, rawBody);
      const nowIso = new Date().toISOString();
      const result: PublicIfscResult = {
        ...parsed,
        source: "razorpay",
        isMock: false,
        cached: false,
        fetchedAt: nowIso,
      };

      if (!hasCustomFetch) {
        await writePublicLookupDbCache({
          entityType: "ifsc",
          identifier: ifsc,
          status: "valid",
          provider: "razorpay",
          isMock: false,
          normalizedPayload: result as unknown as Record<string, unknown>,
          rawResponse: rawBody,
          ttlDays: IFSC_CACHE_TTL_DAYS,
        });
        setMemoryCachedLookup("ifsc", ifsc, result);
      }
      return result;
    },
  );
}

// ---------------------------------------------------------------------------
// India Post Free PIN Code API (`https://api.postalpincode.in/pincode/<PIN>`)
// Zero API keys, zero paid credits.
// ---------------------------------------------------------------------------

export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export interface PublicPincodeResult {
  pincode: string;
  city: string;
  district: string;
  state: string;
  stateCode: string | null;
  localities: string[];
  source: "cache" | "india_post" | "mock";
  isMock: boolean;
  cached: boolean;
  fetchedAt: string;
}

export function parseIndiaPostPincodePayload(
  pincode: string,
  payload: unknown,
): Omit<
  PublicPincodeResult,
  "source" | "isMock" | "cached" | "fetchedAt"
> | null {
  const arr = Array.isArray(payload) ? payload : [payload];
  const first = arr[0] as
    | {
        Status?: string;
        PostOffice?: Array<{
          Name?: string;
          District?: string;
          State?: string;
          Block?: string;
          Region?: string;
        }> | null;
      }
    | undefined;
  if (
    !first ||
    String(first.Status ?? "").toLowerCase() !== "success" ||
    !Array.isArray(first.PostOffice) ||
    first.PostOffice.length === 0
  ) {
    return null;
  }

  const offices = first.PostOffice;
  const primary = offices[0]!;
  const state = (primary.State ?? "").trim();
  const district = (primary.District ?? "").trim();
  const blockRaw = (primary.Block ?? "").trim();
  const block = blockRaw && blockRaw.toUpperCase() !== "NA" ? blockRaw : "";
  const city = district || block || (primary.Name ?? "").trim();
  const stateCode = resolveIndianStateCodeByName(state);
  const localities = Array.from(
    new Set(offices.map((o) => (o.Name ?? "").trim()).filter(Boolean)),
  ).slice(0, 12);

  return {
    pincode,
    city,
    district: district || city,
    state,
    stateCode,
    localities,
  };
}

function deterministicMockPincode(pincode: string): PublicPincodeResult {
  const nowIso = new Date().toISOString();
  const prefix2 = pincode.slice(0, 2);
  const map: Record<
    string,
    { city: string; district: string; state: string; stateCode: string }
  > = {
    "11": {
      city: "New Delhi",
      district: "New Delhi",
      state: "Delhi",
      stateCode: "07",
    },
    "12": {
      city: "Gurugram",
      district: "Gurugram",
      state: "Haryana",
      stateCode: "06",
    },
    "38": {
      city: "Ahmedabad",
      district: "Ahmedabad",
      state: "Gujarat",
      stateCode: "24",
    },
    "40": {
      city: "Mumbai",
      district: "Mumbai",
      state: "Maharashtra",
      stateCode: "27",
    },
    "41": {
      city: "Pune",
      district: "Pune",
      state: "Maharashtra",
      stateCode: "27",
    },
    "50": {
      city: "Hyderabad",
      district: "Hyderabad",
      state: "Telangana",
      stateCode: "36",
    },
    "56": {
      city: "Bengaluru",
      district: "Bengaluru Urban",
      state: "Karnataka",
      stateCode: "29",
    },
    "60": {
      city: "Chennai",
      district: "Chennai",
      state: "Tamil Nadu",
      stateCode: "33",
    },
    "70": {
      city: "Kolkata",
      district: "Kolkata",
      state: "West Bengal",
      stateCode: "19",
    },
  };
  const hit = map[prefix2] ?? {
    city: "Mumbai",
    district: "Mumbai",
    state: "Maharashtra",
    stateCode: "27",
  };
  return {
    pincode,
    ...hit,
    localities: [hit.city],
    source: "mock",
    isMock: true,
    cached: false,
    fetchedAt: nowIso,
  };
}

export async function lookupPublicPincode(
  rawPin: string,
  options?: { forceRefresh?: boolean; fetchFn?: typeof fetch },
): Promise<PublicPincodeResult> {
  const pincode = rawPin.trim().replace(/\D/g, "");
  if (!PINCODE_REGEX.test(pincode)) {
    throw new Error("Enter a valid 6-digit Indian PIN code.");
  }

  if (!options?.forceRefresh && !options?.fetchFn) {
    const mem = getMemoryCachedLookup<PublicPincodeResult>("pincode", pincode);
    if (mem) {
      return { ...mem, source: "cache", cached: true };
    }
    const dbHit = await readPublicLookupDbCache<PublicPincodeResult>(
      "pincode",
      pincode,
    );
    if (dbHit && (!dbHit.isMock || isIsolatedTestEnv())) {
      const result: PublicPincodeResult = {
        ...dbHit.payload,
        pincode,
        source: "cache",
        isMock: dbHit.isMock,
        cached: true,
        fetchedAt: dbHit.fetchedAt,
      };
      setMemoryCachedLookup("pincode", pincode, result);
      return result;
    }
  }

  return coalesceInFlight(
    `pincode:${pincode}:${Boolean(options?.fetchFn)}`,
    async () => {
      const hasCustomFetch = Boolean(options?.fetchFn);
      if (!hasCustomFetch && isIsolatedTestEnv()) {
        return deterministicMockPincode(pincode);
      }

      const targetUrl = `https://api.postalpincode.in/pincode/${encodeURIComponent(pincode)}`;
      let statusCode: number;
      let ok: boolean;
      let rawJson: unknown = null;

      if (options?.fetchFn) {
        const res = await options.fetchFn(targetUrl, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(8_000),
        });
        statusCode = res.status;
        ok = res.ok;
        if (ok) rawJson = (await res.json()) as unknown;
      } else {
        try {
          const res = await fetch(targetUrl, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(8_000),
          });
          statusCode = res.status;
          ok = res.ok;
          if (ok) rawJson = (await res.json()) as unknown;
        } catch (err) {
          const code =
            (err as { cause?: { code?: string }; code?: string })?.cause
              ?.code ??
            (err as { code?: string })?.code ??
            "";
          const msg = err instanceof Error ? err.message : String(err);
          const isCertChainErr =
            code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
            code === "SELF_SIGNED_CERT_IN_CHAIN" ||
            /unable to verify/i.test(msg);
          if (!isCertChainErr) throw err;

          const getCa = (
            tls as unknown as { getCACertificates?: (type: string) => string[] }
          ).getCACertificates;
          const caBundle =
            typeof getCa === "function"
              ? Array.from(
                  new Set([...tls.rootCertificates, ...getCa("system")]),
                )
              : [...tls.rootCertificates];
          const fallbackRes = await new Promise<{
            status: number;
            ok: boolean;
            data: unknown;
          }>((resolveRes, rejectRes) => {
            const req = https.get(
              targetUrl,
              {
                ca: caBundle,
                headers: { Accept: "application/json" },
                timeout: 8_000,
              },
              (res) => {
                let body = "";
                res.setEncoding("utf8");
                res.on("data", (chunk) => {
                  body += chunk;
                });
                res.on("end", () => {
                  const st = res.statusCode ?? 0;
                  let parsedBody: unknown = null;
                  if (st >= 200 && st < 300) {
                    try {
                      parsedBody = JSON.parse(body);
                    } catch (parseErr) {
                      rejectRes(parseErr);
                      return;
                    }
                  }
                  resolveRes({
                    status: st,
                    ok: st >= 200 && st < 300,
                    data: parsedBody,
                  });
                });
              },
            );
            req.on("timeout", () => {
              req.destroy(new Error("PIN lookup timed out."));
            });
            req.on("error", rejectRes);
          });
          statusCode = fallbackRes.status;
          ok = fallbackRes.ok;
          rawJson = fallbackRes.data;
        }
      }

      if (!ok) {
        throw new Error(`PIN lookup failed (HTTP ${statusCode}).`);
      }
      const parsed = parseIndiaPostPincodePayload(pincode, rawJson);
      if (!parsed) {
        throw new Error(`PIN code ${pincode} was not found.`);
      }

      const nowIso = new Date().toISOString();
      const result: PublicPincodeResult = {
        ...parsed,
        source: "india_post",
        isMock: false,
        cached: false,
        fetchedAt: nowIso,
      };

      if (!hasCustomFetch) {
        await writePublicLookupDbCache({
          entityType: "pincode",
          identifier: pincode,
          status: "valid",
          provider: "india_post",
          isMock: false,
          normalizedPayload: result as unknown as Record<string, unknown>,
          rawResponse: Array.isArray(rawJson)
            ? { items: rawJson }
            : (rawJson as Record<string, unknown>),
          ttlDays: PINCODE_CACHE_TTL_DAYS,
        });
        setMemoryCachedLookup("pincode", pincode, result);
      }
      return result;
    },
  );
}

// ---------------------------------------------------------------------------
// Shared GSTIN / Company Profile Deterministic Helpers
// ---------------------------------------------------------------------------

const LEGAL_ACRYNOMS = new Set([
  "LLP",
  "HUF",
  "OPC",
  "IT",
  "AI",
  "GST",
  "USA",
  "UK",
  "UAE",
  "RBI",
  "ISO",
]);

const LEGAL_TITLE_OVERRIDES: Record<string, string> = {
  "pvt.": "Pvt.",
  pvt: "Pvt",
  "ltd.": "Ltd.",
  ltd: "Ltd",
  llp: "LLP",
  huf: "HUF",
  opc: "OPC",
  "co.": "Co.",
  "inc.": "Inc.",
  "m/s": "M/s",
  and: "&",
};

/**
 * Formats ALL-CAPS GST portal names (e.g. "SHARMA ENTERPRISES PRIVATE LIMITED")
 * into crisp Title Case while keeping Indian legal suffixes (Pvt Ltd, LLP, HUF, OPC)
 * accurate and leaving already mixed-case names untouched.
 */
export function smartTitleCaseCompanyName(
  raw: string | null | undefined,
): string | null {
  const clean = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!clean) return null;
  const hasLower = /[a-z]/.test(clean);
  if (hasLower) return clean;

  return clean
    .split(" ")
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (LEGAL_TITLE_OVERRIDES[lower]) {
        // Keep literal "AND" -> "and" or preserve user-friendly "&"? Keep "And" except legal acronyms:
        return lower === "and" && idx > 0
          ? "and"
          : LEGAL_TITLE_OVERRIDES[lower]!;
      }
      const stripped = word.replace(/[^A-Z0-9]/g, "");
      if (LEGAL_ACRYNOMS.has(stripped)) return word;
      if (word.includes(".")) {
        // Handle e.g. A.B.C. -> keep short dotted initials uppercase
        const parts = word.split(".");
        if (parts.every((p) => p.length <= 2)) return word.toUpperCase();
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

const STOP_PREFIX_WORDS = new Set([
  "the",
  "and",
  "of",
  "for",
  "pvt",
  "private",
  "ltd",
  "limited",
  "llp",
  "huf",
  "opc",
  "co",
  "inc",
  "ms",
  "m/s",
  "india",
]);

export function deriveInvoicePrefixFromName(
  name: string | null | undefined,
  now: Date = new Date(),
): string {
  const month = now.getUTCMonth();
  const year = now.getUTCFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const fyShort = `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;

  const clean = (name ?? "").trim();
  if (!clean) return `INV/${fyShort}/`;

  const words = clean
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && !STOP_PREFIX_WORDS.has(w.toLowerCase()));

  let code = "";
  if (words.length >= 2) {
    code = words
      .slice(0, 4)
      .map((w) => w[0]!.toUpperCase())
      .join("");
  } else if (words.length === 1) {
    code = words[0]!.slice(0, 3).toUpperCase();
  }
  if (code.length < 2) code = "INV";
  return `${code.slice(0, 4)}/${fyShort}/`;
}

export function inferRegistrationTypeFromDty(
  dty: string | null | undefined,
): "regular" | "composition" | "sez" | "casual" | "isd" | "unregistered" {
  const t = (dty ?? "").trim().toLowerCase();
  if (!t) return "regular";
  if (t.includes("composition")) return "composition";
  if (t.includes("sez")) return "sez";
  if (t.includes("casual")) return "casual";
  if (t.includes("input service distributor") || /\bisd\b/.test(t))
    return "isd";
  if (t.includes("unregistered")) return "unregistered";
  return "regular";
}

export function inferSupplyTypeFromNba(
  nba: readonly string[] | null | undefined,
): "goods" | "services" | "both" | null {
  if (!nba || nba.length === 0) return null;
  const text = nba.join(" ").toLowerCase();
  const hasGoods =
    /(retail|wholesale|manufactur|trading|supplier of goods|bonded warehouse|importer|exporter|works contract|factory)/.test(
      text,
    );
  const hasServices =
    /(service|consult|software|agency|repair|leasing|rental|transport|restaurant|hotel|hospital|clinic|profession|developer|it\b|saas|logistics)/.test(
      text,
    );
  if (hasGoods && hasServices) return "both";
  if (hasServices) return "services";
  if (hasGoods) return "goods";
  return "both";
}
