import { createHash } from "node:crypto";
import { z } from "zod";

const SANDBOX_PROD_BASE_URL = "https://api.sandbox.co.in";
const SANDBOX_TEST_BASE_URL = "https://test-api.sandbox.co.in";
const SANDBOX_API_VERSION = "1.0";
// Refresh 30 minutes before Sandbox's 24-hour JWT expiry
const PLATFORM_TOKEN_REFRESH_BUFFER_MS = 30 * 60 * 1000;
const PLATFORM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000 - PLATFORM_TOKEN_REFRESH_BUFFER_MS;
const TAXPAYER_TOKEN_TTL_MS = 5.5 * 60 * 60 * 1000; // 5.5h (< 6h NIC session expiry)
const DEFAULT_TIMEOUT_MS = 12_000;

/**
 * Automatic URL safety guard: whenever a Sandbox test key (`key_test_*`) is active,
 * force the Sandbox test endpoint (`https://test-api.sandbox.co.in`) regardless of
 * SANDBOX_BASE_URL so test keys never accidentally hit prod.
 */
export function resolveSandboxBaseUrl(
  apiKey: string,
  configuredBaseUrl?: string,
): string {
  const trimmedKey = apiKey.trim();
  if (trimmedKey.startsWith("key_test_")) {
    return SANDBOX_TEST_BASE_URL;
  }
  const clean = (configuredBaseUrl ?? "").trim().replace(/\/+$/, "");
  return clean || SANDBOX_PROD_BASE_URL;
}

function decodeJwtExpiryMs(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2 || !parts[1]) return null;
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed = JSON.parse(payloadJson) as { exp?: unknown };
    if (typeof parsed.exp === "number" && Number.isFinite(parsed.exp)) {
      return parsed.exp * 1000;
    }
  } catch {
    // Non-JWT or opaque token
  }
  return null;
}

async function readPersistentSandboxToken(
  cacheKey: string,
): Promise<{ token: string; expiresAt: number } | null> {
  try {
    const { createSql } = await import("@indisoftpro/db");
    const pg = createSql();
    const rows = await pg<
      Array<{ access_token: string; expires_at: string }>
    >`
      SELECT access_token, expires_at::text
      FROM sandbox_token_cache
      WHERE cache_key = ${cacheKey}
        AND expires_at > NOW()
      LIMIT 1
    `;
    const hit = rows[0];
    if (!hit?.access_token) return null;
    const expMs = Date.parse(hit.expires_at);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) return null;
    return { token: hit.access_token, expiresAt: expMs };
  } catch {
    return null;
  }
}

async function writePersistentSandboxToken(
  cacheKey: string,
  token: string,
  expiresAtMs: number,
): Promise<void> {
  try {
    const { createSql } = await import("@indisoftpro/db");
    const pg = createSql();
    const expiresIso = new Date(expiresAtMs).toISOString();
    await pg`
      INSERT INTO sandbox_token_cache (cache_key, access_token, expires_at, updated_at)
      VALUES (${cacheKey}, ${token}, ${expiresIso}::timestamptz, NOW())
      ON CONFLICT (cache_key) DO UPDATE SET
        access_token = EXCLUDED.access_token,
        expires_at = EXCLUDED.expires_at,
        updated_at = NOW()
    `;
  } catch {
    // Non-fatal; in-memory token cache still holds the active token
  }
}

export class SandboxApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly transactionId?: string;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;
  readonly details?: unknown;

  constructor(
    message: string,
    opts: {
      status: number;
      code: string;
      transactionId?: string;
      retryable?: boolean;
      retryAfterSeconds?: number;
      details?: unknown;
    },
  ) {
    super(message);
    this.name = "SandboxApiError";
    this.status = opts.status;
    this.code = opts.code;
    this.transactionId = opts.transactionId;
    this.retryable =
      opts.retryable ??
      (opts.status === 429 || opts.status >= 500 || opts.status === 408);
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.details = opts.details;
  }
}

export interface SandboxClientConfig {
  apiKey?: string;
  apiSecret?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export interface SandboxGstinSearchResult {
  gstin: string;
  legalName: string;
  tradeName: string;
  status: "Active" | "Cancelled" | "Suspended" | "Inactive" | "Unknown";
  taxpayerType: string;
  constitution: string;
  registrationDate: string | null;
  cancellationDate: string | null;
  stateJurisdiction: string | null;
  centreJurisdiction: string | null;
  stateCode: string;
  address: string;
  pincode: string | null;
  city: string | null;
  natureOfBusiness: string[];
  einvoiceEnabled: boolean;
  additionalPlacesCount: number;
  raw: Record<string, unknown>;
}

export interface SandboxGstrTrackEntry {
  returnType: string;
  financialYear: string;
  taxPeriod: string;
  dateOfFiling: string | null;
  status: string;
  modeOfFiling: string | null;
  arn: string | null;
}

export interface SandboxGstrTrackResult {
  gstin: string;
  financialYear: string;
  filingFrequency: "Monthly" | "Quarterly (QRMP)" | "Unknown";
  latestGstr1Period: string | null;
  latestGstr1FiledAt: string | null;
  latestGstr3bPeriod: string | null;
  latestGstr3bFiledAt: string | null;
  itcRiskStatus: "itc_safe" | "itc_at_risk" | "unknown";
  itcRiskReason: string;
  filings: SandboxGstrTrackEntry[];
  raw: Record<string, unknown>;
}

export interface SandboxPanVerifyResult {
  pan: string;
  category: string;
  status: string;
  nameAsPerPanMatch: boolean | null;
  dateOfBirthMatch: boolean | null;
  aadhaarSeedingStatus: "Y" | "N" | "NA" | "Unknown";
  tdsSectionSuggestion: "194C_1%" | "194C_2%" | "206AA_20%";
  isInoperative: boolean;
  raw: Record<string, unknown>;
}

export interface SandboxIfscResult {
  ifsc: string;
  bank: string;
  branch: string;
  address: string;
  city: string;
  district: string | null;
  state: string;
  micr: string | null;
  neft: boolean;
  rtgs: boolean;
  imps: boolean;
  upi: boolean;
  raw: Record<string, unknown>;
}

export interface SandboxBankAccountVerifyResult {
  ifsc: string;
  accountNumberLast4: string;
  accountExists: boolean;
  nameAtBank: string | null;
  utr: string | null;
  mode: "penniless" | "pennydrop";
  raw: Record<string, unknown>;
}

export interface SandboxEntityLockerSessionResult {
  sessionId: string;
  authorizeUrl: string | null;
  status: string;
  raw: Record<string, unknown>;
}

export interface SandboxUdyamDocumentResult {
  udyamNumber: string | null;
  enterpriseName: string | null;
  enterpriseType: "Micro" | "Small" | "Medium" | null;
  majorActivity: string | null;
  socialCategory: string | null;
  dateOfIncorporation: string | null;
  dateOfUdyamRegistration: string | null;
  sec43BhEligible: boolean;
  raw: Record<string, unknown>;
}

export interface SandboxTaxpayerCredentials {
  username: string;
  password: string;
  gstin: string;
}

export interface SandboxIrnGenerateResult {
  irn: string;
  ackNo: string;
  ackDate: string;
  signedQrCode: string;
  signedInvoice: string;
  ewbNo: string | null;
  ewbDate: string | null;
  ewbValidTill: string | null;
  raw: Record<string, unknown>;
}

export interface SandboxEwayGenerateResult {
  ewbNo: string;
  ewbDate: string;
  ewbValidTill: string | null;
  raw: Record<string, unknown>;
}

interface CachedTokenEntry {
  token: string;
  expiresAt: number;
}

const TOKEN_STORE_KEY = "__indisoftpro_sandbox_token_store_v1__";

function getTokenStore(): {
  platform: Map<string, CachedTokenEntry>;
  platformInFlight: Map<string, Promise<string>>;
  taxpayer: Map<string, CachedTokenEntry>;
  taxpayerInFlight: Map<string, Promise<string>>;
} {
  const g = globalThis as Record<string, unknown>;
  if (!g[TOKEN_STORE_KEY]) {
    g[TOKEN_STORE_KEY] = {
      platform: new Map<string, CachedTokenEntry>(),
      platformInFlight: new Map<string, Promise<string>>(),
      taxpayer: new Map<string, CachedTokenEntry>(),
      taxpayerInFlight: new Map<string, Promise<string>>(),
    };
  }
  return g[TOKEN_STORE_KEY] as {
    platform: Map<string, CachedTokenEntry>;
    platformInFlight: Map<string, Promise<string>>;
    taxpayer: Map<string, CachedTokenEntry>;
    taxpayerInFlight: Map<string, Promise<string>>;
  };
}

export function clearSandboxTokenCache(): void {
  const store = getTokenStore();
  store.platform.clear();
  store.platformInFlight.clear();
  store.taxpayer.clear();
  store.taxpayerInFlight.clear();
}

function isIsolatedTestRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VITEST || env.VITEST_WORKER_ID || env.QA_MODE === "1");
}

export function isSandboxConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (isIsolatedTestRuntime(env) && env.SANDBOX_LIVE_TESTS !== "1") {
    return false;
  }
  return Boolean(env.SANDBOX_API_KEY?.trim() && env.SANDBOX_API_SECRET?.trim());
}

/**
 * Automated unit/integration tests (VITEST) and Playwright E2E (QA_MODE=1)
 * stay strictly isolated from live paid Sandbox API calls unless an explicit
 * mock `fetchFn` or `SANDBOX_LIVE_TESTS=1` opt-in is active.
 */
export function shouldUseLiveSandbox(options?: {
  hasCustomFetch?: boolean;
  env?: NodeJS.ProcessEnv;
}): boolean {
  const env = options?.env ?? process.env;
  const override = env.INDI_GSTIN_PROVIDER?.trim().toLowerCase();
  if (override === "mock" || override === "manual") return false;
  if (options?.hasCustomFetch) return true;
  if (isIsolatedTestRuntime(env) && env.SANDBOX_LIVE_TESTS !== "1") {
    return false;
  }
  return Boolean(env.SANDBOX_API_KEY?.trim() && env.SANDBOX_API_SECRET?.trim());
}

const addressObjSchema = z
  .object({
    bnm: z.string().optional(),
    st: z.string().optional(),
    loc: z.string().optional(),
    bno: z.string().optional(),
    city: z.string().optional(),
    dst: z.string().optional(),
    lt: z.string().optional(),
    lg: z.string().optional(),
    locality: z.string().optional(),
    pncd: z.string().optional(),
    landMark: z.string().optional(),
    stcd: z.string().optional(),
    flno: z.string().optional(),
  })
  .passthrough();

function cleanAddressSegment(val: unknown): string {
  if (typeof val !== "string") return "";
  const trimmed = val.trim().replace(/\s+/g, " ");
  if (
    !trimmed ||
    trimmed === "-" ||
    trimmed.toLowerCase() === "na" ||
    trimmed.toLowerCase() === "n/a" ||
    trimmed.toLowerCase() === "null"
  ) {
    return "";
  }
  return trimmed;
}

function dedupeAddressSegments(segments: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const seg of segments) {
    const clean = cleanAddressSegment(seg);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join(", ");
}

function extractValidPincode(val: unknown): string | null {
  if (typeof val !== "string" && typeof val !== "number") return null;
  const digits = String(val).replace(/\D/g, "");
  return /^[1-9]\d{5}$/.test(digits) ? digits : null;
}

function formatSandboxAddress(pradr: unknown): {
  address: string;
  pincode: string | null;
  city: string | null;
  stateName: string | null;
} {
  if (!pradr || typeof pradr !== "object") {
    return { address: "", pincode: null, city: null, stateName: null };
  }
  const rec = pradr as Record<string, unknown>;
  if (typeof rec.adr === "string" && rec.adr.trim().length > 0 && !rec.addr) {
    const rawAdr = dedupeAddressSegments(rec.adr.split(","));
    const pinMatch = rawAdr.match(/\b([1-9]\d{5})\b/);
    return {
      address: rawAdr,
      pincode: pinMatch ? pinMatch[1]! : null,
      city: null,
      stateName: null,
    };
  }
  const parsed = addressObjSchema.safeParse(rec.addr ?? rec);
  if (!parsed.success) {
    return {
      address:
        typeof rec.adr === "string"
          ? dedupeAddressSegments(rec.adr.split(","))
          : "",
      pincode: null,
      city: null,
      stateName: null,
    };
  }
  const a = parsed.data;
  const city =
    cleanAddressSegment(a.city) ||
    cleanAddressSegment(a.dst) ||
    cleanAddressSegment(a.loc) ||
    cleanAddressSegment(a.locality) ||
    null;
  const pincode = extractValidPincode(a.pncd);
  const stateName = cleanAddressSegment(a.stcd) || null;
  // Assemble street-level lines into `address` (city/state/pincode live in dedicated fields,
  // avoiding redundant repetition while keeping readable street+locality context).
  const streetSegments = [
    a.flno ?? "",
    a.bno ?? "",
    a.bnm ?? "",
    a.st ?? "",
    a.landMark ?? "",
    a.loc ?? a.locality ?? "",
    city ?? "",
    stateName ?? "",
    pincode ?? "",
  ];
  const joined =
    dedupeAddressSegments(streetSegments) ||
    (typeof rec.adr === "string"
      ? dedupeAddressSegments(rec.adr.split(","))
      : "");
  return {
    address: joined,
    pincode,
    city,
    stateName,
  };
}

function normalizeGstinStatus(
  raw: unknown,
): "Active" | "Cancelled" | "Suspended" | "Inactive" | "Unknown" {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "active") return "Active";
  if (s === "cancelled" || s === "canceled") return "Cancelled";
  if (s === "suspended") return "Suspended";
  if (s === "inactive" || s === "prov") return "Inactive";
  return "Unknown";
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function asString(val: unknown): string {
  return typeof val === "string"
    ? val.trim()
    : typeof val === "number"
      ? String(val)
      : "";
}

function maskAccountTail(accountNumber: string): string {
  const clean = accountNumber.trim();
  return clean.length <= 4 ? clean : clean.slice(-4);
}

/**
 * Derive current Indian financial year string (e.g. "FY 2025-26" or "2025-26"
 * as accepted by Sandbox GSTR track API; Sandbox docs accept `FY 2024-25` or `2024-25`).
 */
export function getIndianFinancialYearLabel(date: Date = new Date()): string {
  const month = date.getUTCMonth(); // 0=Jan..11=Dec
  const year = date.getUTCFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `FY ${startYear}-${endShort}`;
}

export class SandboxClient {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly hasCustomFetch: boolean;

  constructor(config: SandboxClientConfig = {}) {
    this.apiKey = (config.apiKey ?? process.env.SANDBOX_API_KEY ?? "").trim();
    this.apiSecret = (
      config.apiSecret ??
      process.env.SANDBOX_API_SECRET ??
      ""
    ).trim();
    this.baseUrl = resolveSandboxBaseUrl(
      this.apiKey,
      config.baseUrl ?? process.env.SANDBOX_BASE_URL,
    );
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.hasCustomFetch = Boolean(config.fetchFn);
    this.fetchFn = config.fetchFn ?? fetch;
  }

  get configured(): boolean {
    return Boolean(this.apiKey && this.apiSecret);
  }

  private platformCacheKey(): string {
    return createHash("sha256")
      .update(`${this.baseUrl}:${this.apiKey}`)
      .digest("hex")
      .slice(0, 24);
  }

  private taxpayerCacheKey(creds: SandboxTaxpayerCredentials): string {
    return `${this.baseUrl}:${this.apiKey.slice(0, 8)}:${creds.gstin.toUpperCase()}:${creds.username}`;
  }

  private assertConfigured(): void {
    if (!this.apiKey || !this.apiSecret) {
      throw new SandboxApiError(
        "Sandbox.co.in credentials (SANDBOX_API_KEY, SANDBOX_API_SECRET) are not configured.",
        { status: 503, code: "SANDBOX_NOT_CONFIGURED", retryable: false },
      );
    }
  }

  private async readJsonSafe(res: Response): Promise<Record<string, unknown>> {
    const text = await res.text();
    if (!text) return {};
    try {
      return asRecord(JSON.parse(text));
    } catch {
      return { message: text.slice(0, 400) };
    }
  }

  private mapErrorResponse(
    res: Response,
    body: Record<string, unknown>,
  ): SandboxApiError {
    const transactionId = asString(body.transaction_id) || undefined;
    const nestedData = asRecord(body.data);
    const apiMessage =
      asString(body.message) ||
      asString(nestedData.message) ||
      asString(body.error) ||
      res.statusText ||
      `Sandbox API error (HTTP ${res.status})`;
    const retryHeader = res.headers.get("retry-after");
    const retryAfterSeconds = retryHeader
      ? Number.parseInt(retryHeader, 10)
      : undefined;
    const code =
      res.status === 401
        ? "SANDBOX_UNAUTHORIZED"
        : res.status === 403
          ? "SANDBOX_FORBIDDEN"
          : res.status === 404
            ? "SANDBOX_NOT_FOUND"
            : res.status === 422
              ? "SANDBOX_VALIDATION_ERROR"
              : res.status === 429
                ? "SANDBOX_RATE_LIMITED"
                : res.status >= 500
                  ? "SANDBOX_UPSTREAM_ERROR"
                  : `SANDBOX_HTTP_${res.status}`;

    return new SandboxApiError(apiMessage, {
      status: res.status,
      code,
      transactionId,
      retryAfterSeconds: Number.isFinite(retryAfterSeconds)
        ? retryAfterSeconds
        : undefined,
      details: body,
    });
  }

  /**
   * POST /authenticate -> extracts JWT `access_token` with 23h cache & single-flight dedup.
   */
  async authenticate(forceRefresh = false): Promise<string> {
    this.assertConfigured();
    const store = getTokenStore();
    const key = this.platformCacheKey();

    if (!forceRefresh) {
      const cached = store.platform.get(key);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.token;
      }
    } else {
      store.platform.delete(key);
    }

    const existingFlight = store.platformInFlight.get(key);
    if (existingFlight) {
      return existingFlight;
    }

    const promise = (async () => {
      try {
        if (!forceRefresh && !this.hasCustomFetch && !isIsolatedTestRuntime()) {
          const persisted = await readPersistentSandboxToken(key);
          if (persisted) {
            store.platform.set(key, persisted);
            return persisted.token;
          }
        }
        const res = await this.fetchFn(`${this.baseUrl}/authenticate`, {
          method: "POST",
          headers: {
            "x-api-key": this.apiKey,
            "x-api-secret": this.apiSecret,
            "x-api-version": SANDBOX_API_VERSION,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({}),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        const body = await this.readJsonSafe(res);
        if (!res.ok) {
          throw this.mapErrorResponse(res, body);
        }
        const nested = asRecord(body.data);
        const token =
          asString(body.access_token) || asString(nested.access_token);
        if (!token) {
          throw new SandboxApiError(
            "Sandbox /authenticate returned no access_token",
            {
              status: 502,
              code: "SANDBOX_INVALID_AUTH_RESPONSE",
              transactionId: asString(body.transaction_id) || undefined,
              retryable: false,
            },
          );
        }
        const jwtExpMs = decodeJwtExpiryMs(token);
        const expiresAt = jwtExpMs
          ? Math.max(
              Date.now() + 60_000,
              Math.min(
                jwtExpMs - PLATFORM_TOKEN_REFRESH_BUFFER_MS,
                Date.now() + PLATFORM_TOKEN_TTL_MS,
              ),
            )
          : Date.now() + PLATFORM_TOKEN_TTL_MS;
        store.platform.set(key, { token, expiresAt });
        if (!this.hasCustomFetch && !isIsolatedTestRuntime()) {
          await writePersistentSandboxToken(key, token, expiresAt);
        }
        return token;
      } catch (err) {
        if (err instanceof SandboxApiError) throw err;
        throw new SandboxApiError(
          `Sandbox authentication network failure: ${err instanceof Error ? err.message : "unknown"}`,
          { status: 503, code: "SANDBOX_NETWORK_ERROR", retryable: true },
        );
      } finally {
        store.platformInFlight.delete(key);
      }
    })();

    store.platformInFlight.set(key, promise);
    return promise;
  }

  /**
   * Perform an authenticated Sandbox call passing RAW `Authorization: <access_token>`
   * (no `Bearer ` prefix per Sandbox spec) + single automatic retry on HTTP 401.
   */
  private async requestJson(
    path: string,
    init: {
      method: "GET" | "POST";
      body?: Record<string, unknown>;
      extraHeaders?: Record<string, string>;
      overrideAuthorization?: string;
    },
  ): Promise<Record<string, unknown>> {
    let token = init.overrideAuthorization ?? (await this.authenticate(false));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      let res: Response;
      try {
        res = await this.fetchFn(`${this.baseUrl}${path}`, {
          method: init.method,
          headers: {
            Authorization: token,
            "x-api-key": this.apiKey,
            "x-api-version": SANDBOX_API_VERSION,
            ...(init.body ? { "Content-Type": "application/json" } : {}),
            ...(init.extraHeaders ?? {}),
          },
          body: init.body ? JSON.stringify(init.body) : undefined,
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        throw new SandboxApiError(
          `Sandbox API network failure on ${path}: ${err instanceof Error ? err.message : "unknown"}`,
          { status: 503, code: "SANDBOX_NETWORK_ERROR", retryable: true },
        );
      }

      if (res.status === 401 && attempt === 0 && !init.overrideAuthorization) {
        token = await this.authenticate(true);
        continue;
      }

      const body = await this.readJsonSafe(res);
      if (!res.ok) {
        throw this.mapErrorResponse(res, body);
      }

      // Sandbox sometimes returns HTTP 200 with embedded error code (e.g. code: 422/404/401)
      const embeddedCode = typeof body.code === "number" ? body.code : 200;
      if (
        embeddedCode === 401 &&
        attempt === 0 &&
        !init.overrideAuthorization
      ) {
        token = await this.authenticate(true);
        continue;
      }
      if (embeddedCode >= 400) {
        throw new SandboxApiError(
          asString(body.message) || `Sandbox business error (${embeddedCode})`,
          {
            status: embeddedCode,
            code: `SANDBOX_CODE_${embeddedCode}`,
            transactionId: asString(body.transaction_id) || undefined,
            retryable: embeddedCode === 429 || embeddedCode >= 500,
            details: body,
          },
        );
      }
      return body;
    }

    throw new SandboxApiError("Sandbox authentication failed after retry", {
      status: 401,
      code: "SANDBOX_UNAUTHORIZED",
      retryable: false,
    });
  }

  /**
   * POST /gst/compliance/public/gstin/search
   */
  async searchGstin(rawGstin: string): Promise<SandboxGstinSearchResult> {
    const gstin = rawGstin.trim().toUpperCase();
    const res = await this.requestJson("/gst/compliance/public/gstin/search", {
      method: "POST",
      body: { gstin },
    });

    const outerData = asRecord(res.data);
    // Sandbox returns `{ data: { data: { lgnm, tradeNam, ... }, status_cd } }` or `{ data: { lgnm, ... } }`
    const payload =
      Object.keys(asRecord(outerData.data)).length > 0
        ? asRecord(outerData.data)
        : outerData;

    const statusCd = asString(outerData.status_cd);
    if (statusCd === "0") {
      const errObj = asRecord(outerData.error);
      throw new SandboxApiError(
        asString(errObj.message) || `GSTIN ${gstin} not found on GSTN portal`,
        {
          status: 404,
          code: asString(errObj.error_cd) || "GSTIN_NOT_FOUND",
          transactionId: asString(res.transaction_id) || undefined,
          retryable: false,
          details: outerData,
        },
      );
    }

    const addrInfo = formatSandboxAddress(payload.pradr);
    const legalName =
      asString(payload.lgnm) || asString(payload.tradeNam) || gstin;
    const tradeName = asString(payload.tradeNam) || legalName;
    const nba = Array.isArray(payload.nba)
      ? payload.nba.filter(
          (x): x is string => typeof x === "string" && x.trim().length > 0,
        )
      : [];
    const einvoiceRaw = asString(payload.einvoiceStatus).toLowerCase();
    const additionalPlacesCount = Array.isArray(payload.adadr)
      ? payload.adadr.length
      : 0;

    return {
      gstin: asString(payload.gstin) || gstin,
      legalName,
      tradeName,
      status: normalizeGstinStatus(payload.sts),
      taxpayerType: asString(payload.dty) || "Regular",
      constitution: asString(payload.ctb) || "",
      registrationDate: asString(payload.rgdt) || null,
      cancellationDate: asString(payload.cxdt) || null,
      stateJurisdiction: asString(payload.stj) || null,
      centreJurisdiction: asString(payload.ctj) || null,
      stateCode: gstin.slice(0, 2),
      address: addrInfo.address,
      pincode: addrInfo.pincode,
      city: addrInfo.city,
      natureOfBusiness: nba,
      einvoiceEnabled: einvoiceRaw === "yes" || einvoiceRaw === "true",
      additionalPlacesCount,
      raw: res,
    };
  }

  /**
   * POST /gst/compliance/public/gstrs/track
   * Note: Sandbox expects `financial_year` e.g. `"FY 2025-26"`.
   */
  async trackGstrFiling(
    rawGstin: string,
    financialYear: string = getIndianFinancialYearLabel(),
  ): Promise<SandboxGstrTrackResult> {
    const gstin = rawGstin.trim().toUpperCase();
    const res = await this.requestJson("/gst/compliance/public/gstrs/track", {
      method: "POST",
      body: { gstin, financial_year: financialYear },
    });

    const outerData = asRecord(res.data);
    const payload =
      Object.keys(asRecord(outerData.data)).length > 0
        ? asRecord(outerData.data)
        : outerData;
    const rawList = Array.isArray(payload.EFiledlist) ? payload.EFiledlist : [];

    const filings: SandboxGstrTrackEntry[] = rawList
      .map((item) => asRecord(item))
      .map((item) => ({
        returnType: asString(item.rtntype),
        financialYear: asString(item.fy) || financialYear,
        taxPeriod: asString(item.ret_prd),
        dateOfFiling: asString(item.dof) || null,
        status: asString(item.status) || "Unknown",
        modeOfFiling: asString(item.mof) || null,
        arn: asString(item.arn) || null,
      }));

    const gstr1s = filings.filter(
      (f) => f.returnType.toUpperCase() === "GSTR1",
    );
    const gstr3bs = filings.filter(
      (f) => f.returnType.toUpperCase() === "GSTR3B",
    );

    const latestGstr1 =
      gstr1s.find((f) => f.status.toLowerCase() === "filed") ??
      gstr1s[0] ??
      null;
    const latestGstr3b =
      gstr3bs.find((f) => f.status.toLowerCase() === "filed") ??
      gstr3bs[0] ??
      null;

    // QRMP filers submit GSTR-1 quarterly (06, 09, 12, 03), whereas monthly filers file 4+ periods/yr
    const distinctGstr1Periods = new Set(gstr1s.map((f) => f.taxPeriod));
    const filingFrequency: "Monthly" | "Quarterly (QRMP)" | "Unknown" =
      gstr1s.length === 0
        ? "Unknown"
        : gstr1s.some((f) => {
              const mm = f.taxPeriod.slice(0, 2);
              return ["01", "02", "04", "05", "07", "08", "10", "11"].includes(
                mm,
              );
            })
          ? "Monthly"
          : distinctGstr1Periods.size > 0
            ? "Quarterly (QRMP)"
            : "Unknown";

    const hasPendingGstr1 = gstr1s.some(
      (f) =>
        f.status.toLowerCase() !== "filed" &&
        f.status.toLowerCase() !== "submitted",
    );
    const noGstr1Filed =
      gstr1s.filter((f) => f.status.toLowerCase() === "filed").length === 0;

    const itcRiskStatus: "itc_safe" | "itc_at_risk" | "unknown" = noGstr1Filed
      ? filings.length === 0
        ? "unknown"
        : "itc_at_risk"
      : hasPendingGstr1
        ? "itc_at_risk"
        : "itc_safe";

    const itcRiskReason =
      itcRiskStatus === "itc_safe"
        ? `GSTR-1 filed (${latestGstr1?.taxPeriod ?? "latest period"}${latestGstr1?.dateOfFiling ? ` on ${latestGstr1.dateOfFiling}` : ""}); Sec. 16(2)(aa) ITC matched.`
        : itcRiskStatus === "itc_at_risk"
          ? "ITC at Risk (GSTR-1 Pending): supplier has unfiled GSTR-1 periods under Sec. 16(2)(aa)."
          : `No filed return records returned for ${financialYear}.`;

    return {
      gstin,
      financialYear,
      filingFrequency,
      latestGstr1Period: latestGstr1?.taxPeriod ?? null,
      latestGstr1FiledAt: latestGstr1?.dateOfFiling ?? null,
      latestGstr3bPeriod: latestGstr3b?.taxPeriod ?? null,
      latestGstr3bFiledAt: latestGstr3b?.dateOfFiling ?? null,
      itcRiskStatus,
      itcRiskReason,
      filings,
      raw: res,
    };
  }

  /**
   * POST /kyc/pan/verify
   */
  async verifyPan(input: {
    pan: string;
    nameAsPerPan?: string;
    dateOfBirth?: string;
    reason?: string;
  }): Promise<SandboxPanVerifyResult> {
    const pan = input.pan.trim().toUpperCase();
    const res = await this.requestJson("/kyc/pan/verify", {
      method: "POST",
      body: {
        "@entity": "in.co.sandbox.kyc.pan_verification.request",
        pan,
        name_as_per_pan: (input.nameAsPerPan ?? "").trim() || "UNKNOWN",
        date_of_birth: (input.dateOfBirth ?? "").trim() || "01/01/1990",
        consent: "Y",
        reason:
          input.reason ?? "Supplier & TDS statutory compliance verification",
      },
    });

    const data = asRecord(res.data);
    const category =
      asString(data.category) || inferPanCategoryFromChar(pan[3]);
    const status = asString(data.status) || "unknown";
    const seedingRaw = asString(data.aadhaar_seeding_status).toUpperCase();
    const aadhaarSeedingStatus: "Y" | "N" | "NA" | "Unknown" =
      seedingRaw === "Y"
        ? "Y"
        : seedingRaw === "N"
          ? "N"
          : seedingRaw === "NA"
            ? "NA"
            : "Unknown";
    const isIndividual =
      category.toLowerCase().includes("individual") || pan[3] === "P";
    const isHuf = category.toLowerCase().includes("huf") || pan[3] === "H";
    const isInoperative =
      (isIndividual && aadhaarSeedingStatus === "N") ||
      status.toLowerCase() === "invalid" ||
      status.toLowerCase() === "inoperative";

    const tdsSectionSuggestion: "194C_1%" | "194C_2%" | "206AA_20%" =
      isInoperative
        ? "206AA_20%"
        : isIndividual || isHuf
          ? "194C_1%"
          : "194C_2%";

    return {
      pan,
      category,
      status,
      nameAsPerPanMatch:
        typeof data.name_as_per_pan_match === "boolean"
          ? data.name_as_per_pan_match
          : null,
      dateOfBirthMatch:
        typeof data.date_of_birth_match === "boolean"
          ? data.date_of_birth_match
          : null,
      aadhaarSeedingStatus,
      tdsSectionSuggestion,
      isInoperative,
      raw: res,
    };
  }

  /**
   * Initiate EntityLocker consent session to fetch Udyam Certificate (`udhyam_certificate`).
   */
  async initiateEntityLockerUdyamSession(input: {
    redirectUrl: string;
    flow?: "signin" | "signup";
  }): Promise<SandboxEntityLockerSessionResult> {
    const res = await this.requestJson("/kyc/entitylocker/sessions/init", {
      method: "POST",
      body: {
        "@entity": "in.co.sandbox.kyc.entitylocker.session.request",
        flow: input.flow ?? "signin",
        doc_types: ["udhyam_certificate"],
        redirect_url: input.redirectUrl,
      },
    });
    const data = asRecord(res.data);
    return {
      sessionId: asString(data.session_id) || asString(data.id),
      authorizeUrl:
        asString(data.authorization_url) || asString(data.url) || null,
      status: asString(data.status) || "initiated",
      raw: res,
    };
  }

  /**
   * Fetch consented Udyam certificate from EntityLocker session.
   */
  async fetchEntityLockerUdyamDocument(
    sessionId: string,
  ): Promise<SandboxUdyamDocumentResult> {
    const res = await this.requestJson(
      `/kyc/entitylocker/sessions/${encodeURIComponent(sessionId)}/documents/udhyam_certificate`,
      { method: "GET" },
    );
    const data = asRecord(res.data);
    const typeRaw = asString(
      data.enterprise_type || data.enterpriseType || data.category,
    ).toLowerCase();
    const enterpriseType: "Micro" | "Small" | "Medium" | null =
      typeRaw.includes("micro")
        ? "Micro"
        : typeRaw.includes("small")
          ? "Small"
          : typeRaw.includes("medium")
            ? "Medium"
            : null;

    return {
      udyamNumber:
        asString(data.udyam_number || data.udyam_registration_number) || null,
      enterpriseName:
        asString(data.enterprise_name || data.name_of_enterprise) || null,
      enterpriseType,
      majorActivity: asString(data.major_activity) || null,
      socialCategory: asString(data.social_category) || null,
      dateOfIncorporation: asString(data.date_of_incorporation) || null,
      dateOfUdyamRegistration:
        asString(data.date_of_udyam_registration) || null,
      sec43BhEligible: enterpriseType === "Micro" || enterpriseType === "Small",
      raw: res,
    };
  }

  /**
   * GET /bank/{ifsc}
   */
  async lookupIfsc(rawIfsc: string): Promise<SandboxIfscResult> {
    const ifsc = rawIfsc.trim().toUpperCase();
    const res = await this.requestJson(`/bank/${encodeURIComponent(ifsc)}`, {
      method: "GET",
    });
    // Sandbox IFSC endpoint returns flat or `data` wrapper
    const data =
      Object.keys(asRecord(res.data)).length > 0 ? asRecord(res.data) : res;
    return {
      ifsc: asString(data.IFSC || data.ifsc) || ifsc,
      bank: asString(data.BANK || data.bank),
      branch: asString(data.BRANCH || data.branch),
      address: asString(data.ADDRESS || data.address),
      city: asString(data.CITY || data.CENTRE || data.city),
      district: asString(data.DISTRICT || data.district) || null,
      state: asString(data.STATE || data.state),
      micr: asString(data.MICR || data.micr) || null,
      neft: Boolean(data.NEFT ?? data.neft ?? true),
      rtgs: Boolean(data.RTGS ?? data.rtgs ?? true),
      imps: Boolean(data.IMPS ?? data.imps ?? true),
      upi: Boolean(data.UPI ?? data.upi ?? true),
      raw: res,
    };
  }

  /**
   * GET /bank/{ifsc}/accounts/{account_number}/penniless-verify (or /verify for pennydrop)
   */
  async verifyBankAccount(input: {
    ifsc: string;
    accountNumber: string;
    name?: string;
    mobile?: string;
    mode?: "penniless" | "pennydrop";
  }): Promise<SandboxBankAccountVerifyResult> {
    const ifsc = input.ifsc.trim().toUpperCase();
    const accountNumber = input.accountNumber.trim();
    const mode = input.mode ?? "penniless";
    const endpoint = mode === "pennydrop" ? "verify" : "penniless-verify";

    const qs = new URLSearchParams();
    if (input.name?.trim()) qs.set("name", input.name.trim());
    if (input.mobile?.trim()) qs.set("mobile", input.mobile.trim());
    const query = qs.toString() ? `?${qs.toString()}` : "";

    const res = await this.requestJson(
      `/bank/${encodeURIComponent(ifsc)}/accounts/${encodeURIComponent(accountNumber)}/${endpoint}${query}`,
      { method: "GET" },
    );

    const data = asRecord(res.data);
    return {
      ifsc,
      accountNumberLast4: maskAccountTail(accountNumber),
      accountExists: Boolean(data.account_exists),
      nameAtBank: asString(data.name_at_bank) || null,
      utr: asString(data.utr) || null,
      mode,
      raw: res,
    };
  }

  /**
   * POST /gst/compliance/e-invoice/tax-payer/authenticate (6h NIC/IRP session JWT)
   */
  async authenticateEInvoice(
    creds: SandboxTaxpayerCredentials,
    forceRefresh = false,
  ): Promise<string> {
    this.assertConfigured();
    const store = getTokenStore();
    const key = this.taxpayerCacheKey(creds);

    if (!forceRefresh) {
      const cached = store.taxpayer.get(key);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.token;
      }
    } else {
      store.taxpayer.delete(key);
    }

    const existing = store.taxpayerInFlight.get(key);
    if (existing) return existing;

    const promise = (async () => {
      try {
        const res = await this.requestJson(
          "/gst/compliance/e-invoice/tax-payer/authenticate",
          {
            method: "POST",
            body: {
              username: creds.username,
              password: creds.password,
              gstin: creds.gstin.toUpperCase(),
            },
          },
        );
        const data = asRecord(res.data);
        const token =
          asString(data.access_token) ||
          asString(data.AuthToken) ||
          asString(res.access_token);
        if (!token) {
          throw new SandboxApiError(
            "NIC E-Invoice taxpayer auth returned no token",
            {
              status: 502,
              code: "IRP_AUTH_FAILED",
              transactionId: asString(res.transaction_id) || undefined,
              retryable: false,
              details: res,
            },
          );
        }
        store.taxpayer.set(key, {
          token,
          expiresAt: Date.now() + TAXPAYER_TOKEN_TTL_MS,
        });
        return token;
      } finally {
        store.taxpayerInFlight.delete(key);
      }
    })();

    store.taxpayerInFlight.set(key, promise);
    return promise;
  }

  private async taxpayerRequestJson(
    creds: SandboxTaxpayerCredentials,
    path: string,
    init: { method: "GET" | "POST"; body?: Record<string, unknown> },
  ): Promise<Record<string, unknown>> {
    let taxpayerToken = await this.authenticateEInvoice(creds, false);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.requestJson(path, {
          method: init.method,
          body: init.body,
          overrideAuthorization: taxpayerToken,
        });
      } catch (err) {
        if (
          err instanceof SandboxApiError &&
          err.status === 401 &&
          attempt === 0
        ) {
          taxpayerToken = await this.authenticateEInvoice(creds, true);
          continue;
        }
        throw err;
      }
    }
    throw new SandboxApiError("NIC E-Invoice authorization failed", {
      status: 401,
      code: "IRP_UNAUTHORIZED",
      retryable: false,
    });
  }

  /**
   * POST /gst/compliance/e-invoice/tax-payer/invoice
   */
  async generateIrn(
    creds: SandboxTaxpayerCredentials,
    nicPayload: Record<string, unknown>,
  ): Promise<SandboxIrnGenerateResult> {
    const res = await this.taxpayerRequestJson(
      creds,
      "/gst/compliance/e-invoice/tax-payer/invoice",
      { method: "POST", body: nicPayload },
    );
    const outerData = asRecord(res.data);
    const data =
      Object.keys(asRecord(outerData.Data)).length > 0
        ? asRecord(outerData.Data)
        : outerData;
    const status = outerData.Status ?? data.Status;
    if (status === 0) {
      const errArr = Array.isArray(outerData.ErrorDetails)
        ? outerData.ErrorDetails
        : [];
      const firstErr = asRecord(errArr[0]);
      throw new SandboxApiError(
        asString(firstErr.ErrorMessage) || "NIC IRP rejected e-Invoice payload",
        {
          status: 422,
          code: asString(firstErr.ErrorCode) || "IRP_REJECTED",
          transactionId: asString(res.transaction_id) || undefined,
          retryable: false,
          details: outerData,
        },
      );
    }

    return {
      irn: asString(data.Irn || data.IRN),
      ackNo: asString(data.AckNo),
      ackDate: asString(data.AckDt),
      signedQrCode: asString(data.SignedQRCode),
      signedInvoice: asString(data.SignedInvoice),
      ewbNo: asString(data.EwbNo) || null,
      ewbDate: asString(data.EwbDt) || null,
      ewbValidTill: asString(data.EwbValidTill) || null,
      raw: res,
    };
  }

  /**
   * POST /gst/compliance/e-invoice/tax-payer/invoice/{irn}/cancel
   */
  async cancelIrn(
    creds: SandboxTaxpayerCredentials,
    input: {
      irn: string;
      cancelReason: "1" | "2" | "3" | "4";
      cancelRemark: string;
    },
  ): Promise<Record<string, unknown>> {
    return this.taxpayerRequestJson(
      creds,
      `/gst/compliance/e-invoice/tax-payer/invoice/${encodeURIComponent(input.irn)}/cancel`,
      {
        method: "POST",
        body: {
          Irn: input.irn,
          CnlRsn: input.cancelReason,
          CnlRem: input.cancelRemark.slice(0, 100),
        },
      },
    );
  }

  /**
   * GET /gst/compliance/e-invoice/tax-payer/invoice/{irn}
   */
  async getIrnByIrn(
    creds: SandboxTaxpayerCredentials,
    irn: string,
  ): Promise<Record<string, unknown>> {
    return this.taxpayerRequestJson(
      creds,
      `/gst/compliance/e-invoice/tax-payer/invoice/${encodeURIComponent(irn)}`,
      { method: "GET" },
    );
  }

  /**
   * POST /gst/compliance/e-invoice/tax-payer/invoice/{irn}/e-way-bill
   */
  async generateEwayByIrn(
    creds: SandboxTaxpayerCredentials,
    input: {
      irn: string;
      distanceKm: number;
      transMode?: "1" | "2" | "3" | "4";
      transporterId?: string;
      transporterName?: string;
      transDocNo?: string;
      transDocDate?: string;
      vehicleNo?: string;
      vehicleType?: "R" | "O";
    },
  ): Promise<SandboxEwayGenerateResult> {
    const body: Record<string, unknown> = {
      Irn: input.irn,
      Distance: input.distanceKm,
      TransMode: input.transMode ?? "1",
    };
    if (input.transporterId) body.TransId = input.transporterId;
    if (input.transporterName) body.TransName = input.transporterName;
    if (input.transDocNo) body.TransDocNo = input.transDocNo;
    if (input.transDocDate) body.TransDocDt = input.transDocDate;
    if (input.vehicleNo) body.VehNo = input.vehicleNo;
    if (input.vehicleType) body.VehType = input.vehicleType;

    const res = await this.taxpayerRequestJson(
      creds,
      `/gst/compliance/e-invoice/tax-payer/invoice/${encodeURIComponent(input.irn)}/e-way-bill`,
      { method: "POST", body },
    );
    const outerData = asRecord(res.data);
    const data =
      Object.keys(asRecord(outerData.Data)).length > 0
        ? asRecord(outerData.Data)
        : outerData;

    return {
      ewbNo: asString(data.EwbNo),
      ewbDate: asString(data.EwbDt),
      ewbValidTill: asString(data.EwbValidTill) || null,
      raw: res,
    };
  }

  /**
   * GET /gst/compliance/e-invoice/tax-payer/invoice/{irn}/e-way-bill
   */
  async getEwayByIrn(
    creds: SandboxTaxpayerCredentials,
    irn: string,
  ): Promise<Record<string, unknown>> {
    return this.taxpayerRequestJson(
      creds,
      `/gst/compliance/e-invoice/tax-payer/invoice/${encodeURIComponent(irn)}/e-way-bill`,
      { method: "GET" },
    );
  }
}

export function inferPanCategoryFromChar(
  fourthChar: string | undefined,
): string {
  switch ((fourthChar ?? "").toUpperCase()) {
    case "P":
      return "Individual";
    case "C":
      return "Company";
    case "H":
      return "HUF";
    case "F":
      return "Firm";
    case "A":
      return "AOP";
    case "T":
      return "Trust";
    case "B":
      return "BOI";
    case "L":
      return "Local Authority";
    case "J":
      return "Artificial Juridical Person";
    case "G":
      return "Government";
    default:
      return "Other";
  }
}

export function createSandboxClient(
  config?: SandboxClientConfig,
): SandboxClient {
  return new SandboxClient(config);
}
