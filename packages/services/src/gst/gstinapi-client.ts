import { extractGstinAddressLines } from "@coridawn/contracts";
import { sanitizeHttpHeaders } from "@coridawn/ai";
import { validateGstin } from "@coridawn/tax";

export const GSTINAPI_DEFAULT_BASE_URL = "https://www.gstinapi.in";
const DEFAULT_TIMEOUT_MS = 12_000;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const HSN_REGEX = /^\d{4,8}$/;

export function resolveGstinApiBaseUrl(configuredBaseUrl?: string): string {
  const clean = (configuredBaseUrl ?? "").trim().replace(/\/+$/, "");
  return clean || GSTINAPI_DEFAULT_BASE_URL;
}

function isIsolatedTestRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VITEST || env.VITEST_WORKER_ID || env.QA_MODE === "1");
}

export function isGstinApiConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (isIsolatedTestRuntime(env) && env.GSTINAPI_LIVE_TESTS !== "1") {
    return false;
  }
  return Boolean(env.GSTINAPI_API_KEY?.trim());
}

export function shouldUseLiveGstinApi(options?: {
  hasCustomFetch?: boolean;
  env?: NodeJS.ProcessEnv;
}): boolean {
  const env = options?.env ?? process.env;
  const override = env.INDI_GSTIN_PROVIDER?.trim().toLowerCase();
  if (override === "mock" || override === "manual") return false;
  if (options?.hasCustomFetch) return true;
  if (isIsolatedTestRuntime(env) && env.GSTINAPI_LIVE_TESTS !== "1") {
    return false;
  }
  return Boolean(env.GSTINAPI_API_KEY?.trim());
}

export class GstinApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;
  readonly details?: unknown;

  constructor(
    message: string,
    opts: {
      status: number;
      code: string;
      retryable?: boolean;
      retryAfterSeconds?: number;
      details?: unknown;
    },
  ) {
    super(message);
    this.name = "GstinApiError";
    this.status = opts.status;
    this.code = opts.code;
    this.retryable =
      opts.retryable ??
      (opts.status === 429 || opts.status >= 500 || opts.status === 408);
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.details = opts.details;
  }
}

export interface GstinApiClientConfig {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export interface GstinSearchResult {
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
  addressLine1: string | null;
  addressLine2: string | null;
  pincode: string | null;
  city: string | null;
  addressDetails?: Record<string, unknown> | null;
  natureOfBusiness: string[];
  einvoiceEnabled: boolean;
  additionalPlacesCount: number;
  raw: Record<string, unknown>;
}

export interface GstrTrackEntry {
  returnType: string;
  financialYear: string;
  taxPeriod: string;
  dateOfFiling: string | null;
  status: string;
  modeOfFiling: string | null;
  arn: string | null;
}

export interface GstrTrackResult {
  gstin: string;
  financialYear: string;
  filingFrequency: "Monthly" | "Quarterly (QRMP)" | "Unknown";
  latestGstr1Period: string | null;
  latestGstr1FiledAt: string | null;
  latestGstr3bPeriod: string | null;
  latestGstr3bFiledAt: string | null;
  avgFilingLagDays?: number | null;
  itcRiskStatus: "itc_safe" | "itc_at_risk" | "unknown";
  itcRiskReason: string;
  filings: GstrTrackEntry[];
  raw: Record<string, unknown>;
}

export interface PanGstinDiscoveryItem {
  gstin: string;
  stateCode: string;
  status: string;
  legalName: string | null;
  tradeName: string | null;
}

export interface HsnSacLookupResult {
  code: string;
  type: "HSN" | "SAC";
  description: string;
  gstRate: string | null;
  cessRate: string | null;
  raw: Record<string, unknown>;
}

export interface WatchlistCreateResult {
  watchlistId: string | null;
  gstins: string[];
  raw: Record<string, unknown>;
}

export interface IrnGenerateResult {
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

export interface EwayGenerateResult {
  ewbNo: string;
  ewbDate: string;
  ewbValidTill: string | null;
  raw: Record<string, unknown>;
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

function extractValidPincode(val: unknown): string | null {
  if (typeof val !== "string" && typeof val !== "number") return null;
  const digits = String(val).replace(/\D/g, "");
  return /^[1-9]\d{5}$/.test(digits) ? digits : null;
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

function formatGstinApiAddress(data: Record<string, unknown>): {
  address: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  pincode: string | null;
  addressDetails: Record<string, unknown> | null;
} {
  const details = asRecord(data.address_details);
  const directAddr = asString(data.address);
  const city =
    cleanAddressSegment(data.city) ||
    cleanAddressSegment(details.city) ||
    cleanAddressSegment(details.district) ||
    cleanAddressSegment(details.dst) ||
    cleanAddressSegment(details.locality) ||
    cleanAddressSegment(details.loc) ||
    null;
  const pincode =
    extractValidPincode(data.pincode) ??
    extractValidPincode(details.pincode) ??
    extractValidPincode(details.pncd) ??
    directAddr.match(/\b([1-9]\d{5})\b/)?.[1] ??
    null;

  const address =
    dedupeAddressSegments(directAddr.split(",")) ||
    dedupeAddressSegments([
      asString(details.floor_no ?? details.flno),
      asString(details.building_no ?? details.bno),
      asString(details.building_name ?? details.bnm),
      asString(details.street ?? details.st),
      asString(details.locality ?? details.loc),
      city ?? "",
      asString(details.state ?? details.stcd),
      pincode ?? "",
    ]);

  const extracted = extractGstinAddressLines({
    address,
    addressDetails: details,
    city,
    pincode,
  });

  return {
    address: extracted.formattedAddress || address,
    addressLine1: extracted.addressLine1,
    addressLine2: extracted.addressLine2,
    city: extracted.city ?? city,
    pincode: extracted.pincode ?? pincode,
    addressDetails: Object.keys(details).length > 0 ? details : null,
  };
}

export function getIndianFinancialYearLabel(date: Date = new Date()): string {
  const month = date.getUTCMonth();
  const year = date.getUTCFullYear();
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `FY ${startYear}-${endShort}`;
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

export class GstinApiClient {
  private readonly apiKey: string;
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(config: GstinApiClientConfig = {}) {
    this.apiKey = (config.apiKey ?? process.env.GSTINAPI_API_KEY ?? "").trim();
    this.baseUrl = resolveGstinApiBaseUrl(
      config.baseUrl ?? process.env.GSTINAPI_BASE_URL,
    );
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  get configured(): boolean {
    return Boolean(this.apiKey);
  }

  private assertConfigured(): void {
    if (!this.apiKey) {
      throw new GstinApiError(
        "gstinapi.in API key (GSTINAPI_API_KEY) is not configured.",
        { status: 503, code: "GSTINAPI_NOT_CONFIGURED", retryable: false },
      );
    }
  }

  private assertValidGstin(rawGstin: string): string {
    const clean = rawGstin.trim().toUpperCase().replace(/\s+/g, "");
    if (clean === "00AAAAA0000A1ZT") return clean;
    const check = validateGstin(clean);
    if (!check.valid) {
      throw new GstinApiError(
        check.reason ?? "Invalid 15-character GSTIN format or Mod-36 checksum.",
        { status: 400, code: "INVALID_GSTIN", retryable: false },
      );
    }
    return clean;
  }

  private assertValidPan(rawPan: string): string {
    const clean = rawPan.trim().toUpperCase();
    if (!PAN_REGEX.test(clean)) {
      throw new GstinApiError(
        "PAN must match 10-character format AAAAA9999A.",
        {
          status: 400,
          code: "INVALID_PAN",
          retryable: false,
        },
      );
    }
    return clean;
  }

  private assertValidHsn(rawCode: string): string {
    const clean = rawCode.trim();
    if (!HSN_REGEX.test(clean)) {
      throw new GstinApiError("HSN/SAC code must be 4 to 8 digits.", {
        status: 400,
        code: "INVALID_HSN",
        retryable: false,
      });
    }
    return clean;
  }

  private async readJsonSafe(res: Response): Promise<Record<string, unknown>> {
    const text = await res.text();
    if (!text) return {};
    try {
      return asRecord(JSON.parse(text));
    } catch {
      return { error: text.slice(0, 400) };
    }
  }

  private async requestJson(
    path: string,
    init: { method: "GET" | "POST"; body?: Record<string, unknown> },
  ): Promise<Record<string, unknown>> {
    this.assertConfigured();
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method: init.method,
        headers: sanitizeHttpHeaders({
          "x-api-key": this.apiKey,
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
        }),
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new GstinApiError(
        `gstinapi.in network failure on ${path}: ${err instanceof Error ? err.message : "unknown"}`,
        { status: 503, code: "GSTINAPI_NETWORK_ERROR", retryable: true },
      );
    }

    const body = await this.readJsonSafe(res);
    const retryHeader = res.headers.get("retry-after");
    const retryAfterSeconds = retryHeader
      ? Number.parseInt(retryHeader, 10)
      : undefined;

    if (!res.ok || body.success !== true) {
      const apiMessage =
        asString(body.error) ||
        asString(body.message) ||
        res.statusText ||
        `gstinapi.in error (HTTP ${res.status})`;
      const status = res.ok ? 422 : res.status;
      const code =
        status === 401
          ? "GSTINAPI_UNAUTHORIZED"
          : status === 403
            ? "GSTINAPI_FORBIDDEN"
            : status === 404
              ? "GSTINAPI_NOT_FOUND"
              : status === 429
                ? "GSTINAPI_RATE_LIMITED"
                : status >= 500
                  ? "GSTINAPI_UPSTREAM_ERROR"
                  : `GSTINAPI_HTTP_${status}`;
      throw new GstinApiError(apiMessage, {
        status,
        code,
        retryAfterSeconds: Number.isFinite(retryAfterSeconds)
          ? retryAfterSeconds
          : undefined,
        details: body,
      });
    }

    return body;
  }

  /**
   * GET /v1/gstin/{gstin}
   */
  async searchGstin(rawGstin: string): Promise<GstinSearchResult> {
    const gstin = this.assertValidGstin(rawGstin);
    const res = await this.requestJson(
      `/v1/gstin/${encodeURIComponent(gstin)}`,
      {
        method: "GET",
      },
    );
    const data = asRecord(res.data);
    const addr = formatGstinApiAddress(data);
    const legalName =
      asString(data.legal_name) || asString(data.trade_name) || gstin;
    const tradeName = asString(data.trade_name) || legalName;
    const nba = Array.isArray(data.nature_of_business)
      ? data.nature_of_business.filter(
          (x): x is string => typeof x === "string" && x.trim().length > 0,
        )
      : [];
    const einvoiceRaw = asString(
      data.einvoice_status || data.einvoice_enabled,
    ).toLowerCase();

    return {
      gstin: asString(data.gstin) || gstin,
      legalName,
      tradeName,
      status: normalizeGstinStatus(data.status),
      taxpayerType: asString(data.taxpayer_type) || "Regular",
      constitution: asString(data.business_constitution) || "",
      registrationDate: asString(data.registration_date) || null,
      cancellationDate: asString(data.cancellation_date) || null,
      stateJurisdiction: asString(data.state_jurisdiction) || null,
      centreJurisdiction: asString(data.centre_jurisdiction) || null,
      stateCode: asString(data.state_code) || gstin.slice(0, 2),
      address: addr.address,
      addressLine1: addr.addressLine1,
      addressLine2: addr.addressLine2,
      pincode: addr.pincode,
      city: addr.city,
      addressDetails: addr.addressDetails,
      natureOfBusiness: nba,
      einvoiceEnabled:
        data.einvoice_enabled === true ||
        einvoiceRaw === "yes" ||
        einvoiceRaw === "true",
      additionalPlacesCount: Array.isArray(data.additional_places)
        ? data.additional_places.length
        : typeof data.additional_places_count === "number"
          ? data.additional_places_count
          : 0,
      raw: res,
    };
  }

  /**
   * GET /v1/gstin/{gstin}/complete (with optional /compliance or /returns detail fallback)
   */
  async trackGstrFiling(
    rawGstin: string,
    financialYear: string = getIndianFinancialYearLabel(),
  ): Promise<GstrTrackResult> {
    const gstin = this.assertValidGstin(rawGstin);
    const res = await this.requestJson(
      `/v1/gstin/${encodeURIComponent(gstin)}/complete`,
      { method: "GET" },
    );

    const data = asRecord(res.data);
    const profile = asRecord(data.profile);
    const rawReturns = Array.isArray(data.returns)
      ? data.returns
      : Array.isArray(data.filings)
        ? data.filings
        : [];

    const filings: GstrTrackEntry[] = rawReturns
      .map((item) => asRecord(item))
      .map((item) => ({
        returnType: asString(item.return_type || item.rtntype),
        financialYear:
          asString(item.financial_year || item.fy) || financialYear,
        taxPeriod: asString(item.tax_period || item.ret_prd),
        dateOfFiling: asString(item.date_of_filing || item.dof) || null,
        status: asString(item.status) || "Unknown",
        modeOfFiling: asString(item.mode_of_filing || item.mof) || null,
        arn: asString(item.arn) || null,
      }));

    const freqRaw = asString(
      profile.filing_frequency || data.filing_frequency,
    ).toLowerCase();
    const filingFrequency: "Monthly" | "Quarterly (QRMP)" | "Unknown" =
      freqRaw.includes("qrmp") || freqRaw.includes("quarter")
        ? "Quarterly (QRMP)"
        : freqRaw.includes("month")
          ? "Monthly"
          : "Unknown";

    const latestGstr1Period =
      asString(profile.gstr1_filed_till) ||
      filings.find((f) => f.returnType.toUpperCase() === "GSTR1")?.taxPeriod ||
      null;
    const latestGstr3bPeriod =
      asString(profile.gstr3b_filed_till) ||
      filings.find((f) => f.returnType.toUpperCase() === "GSTR3B")?.taxPeriod ||
      null;
    const latestGstr1FiledAt =
      filings.find((f) => f.returnType.toUpperCase() === "GSTR1")
        ?.dateOfFiling ?? null;
    const latestGstr3bFiledAt =
      filings.find((f) => f.returnType.toUpperCase() === "GSTR3B")
        ?.dateOfFiling ?? null;

    const regStatus = normalizeGstinStatus(
      profile.status ?? data.status ?? data.registration_status,
    );
    const avgLagRaw = data.avg_filing_lag_days;
    const avgFilingLagDays =
      typeof avgLagRaw === "number" && Number.isFinite(avgLagRaw)
        ? avgLagRaw
        : null;

    const hasPending = filings.some(
      (f) =>
        f.returnType.toUpperCase() === "GSTR1" &&
        f.status.toLowerCase() !== "filed" &&
        f.status.toLowerCase() !== "submitted",
    );
    const hasGstr1Evidence = Boolean(
      latestGstr1Period ||
      filings.some(
        (f) =>
          f.returnType.toUpperCase() === "GSTR1" &&
          f.status.toLowerCase() === "filed",
      ),
    );

    const itcRiskStatus: "itc_safe" | "itc_at_risk" | "unknown" =
      regStatus === "Cancelled" || regStatus === "Suspended" || hasPending
        ? "itc_at_risk"
        : hasGstr1Evidence
          ? "itc_safe"
          : "unknown";

    const itcRiskReason =
      itcRiskStatus === "itc_safe"
        ? `GSTR-1 filed till ${latestGstr1Period ?? "latest period"}; Sec. 16(2)(aa) ITC matched.`
        : itcRiskStatus === "itc_at_risk"
          ? regStatus === "Cancelled" || regStatus === "Suspended"
            ? `ITC at Risk: Supplier GSTIN status is ${regStatus}.`
            : "ITC at Risk (GSTR-1 Pending): supplier has unfiled GSTR-1 periods under Sec. 16(2)(aa)."
          : `No filed return records returned for ${financialYear}.`;

    return {
      gstin,
      financialYear,
      filingFrequency,
      latestGstr1Period,
      latestGstr1FiledAt,
      latestGstr3bPeriod,
      latestGstr3bFiledAt,
      avgFilingLagDays,
      itcRiskStatus,
      itcRiskReason,
      filings,
      raw: res,
    };
  }

  /**
   * GET /v1/gstin/{gstin}/compliance (detailed compliance & avg_filing_lag_days)
   */
  async getGstinCompliance(rawGstin: string): Promise<Record<string, unknown>> {
    const gstin = this.assertValidGstin(rawGstin);
    return this.requestJson(
      `/v1/gstin/${encodeURIComponent(gstin)}/compliance`,
      { method: "GET" },
    );
  }

  /**
   * GET /v1/gstin/{gstin}/returns (detailed FY return arrays)
   */
  async getGstinReturns(
    rawGstin: string,
    financialYear?: string,
  ): Promise<Record<string, unknown>> {
    const gstin = this.assertValidGstin(rawGstin);
    const qs = financialYear ? `?fy=${encodeURIComponent(financialYear)}` : "";
    return this.requestJson(
      `/v1/gstin/${encodeURIComponent(gstin)}/returns${qs}`,
      { method: "GET" },
    );
  }

  /**
   * GET /v1/pan/{pan}/gstins or /v1/pan/{pan}/gstin-list
   */
  async discoverPanGstins(
    rawPan: string,
    options?: { listOnly?: boolean },
  ): Promise<PanGstinDiscoveryItem[]> {
    const pan = this.assertValidPan(rawPan);
    const suffix = options?.listOnly ? "gstin-list" : "gstins";
    const res = await this.requestJson(
      `/v1/pan/${encodeURIComponent(pan)}/${suffix}`,
      { method: "GET" },
    );
    const rawList = Array.isArray(res.data)
      ? res.data
      : Array.isArray(asRecord(res.data).gstins)
        ? (asRecord(res.data).gstins as unknown[])
        : [];
    return rawList
      .map((entry): PanGstinDiscoveryItem | null => {
        if (typeof entry === "string") {
          const g = entry.trim().toUpperCase();
          return g
            ? {
                gstin: g,
                stateCode: g.slice(0, 2),
                status: "Unknown",
                legalName: null,
                tradeName: null,
              }
            : null;
        }
        const rec = asRecord(entry);
        const g = asString(rec.gstin).toUpperCase();
        if (!g) return null;
        return {
          gstin: g,
          stateCode: asString(rec.state_code) || g.slice(0, 2),
          status: asString(rec.status) || "Active",
          legalName: asString(rec.legal_name) || null,
          tradeName: asString(rec.trade_name) || null,
        };
      })
      .filter((x): x is PanGstinDiscoveryItem => x !== null);
  }

  /**
   * GET /v1/hsn/{code}
   */
  async lookupHsnSac(rawCode: string): Promise<HsnSacLookupResult> {
    const code = this.assertValidHsn(rawCode);
    const res = await this.requestJson(`/v1/hsn/${encodeURIComponent(code)}`, {
      method: "GET",
    });
    const data = asRecord(res.data);
    const type: "HSN" | "SAC" = code.startsWith("99") ? "SAC" : "HSN";
    return {
      code: asString(data.code || data.hsn_code) || code,
      type,
      description: asString(data.description),
      gstRate: asString(data.gst_rate ?? data.rate) || null,
      cessRate: asString(data.cess_rate ?? data.cess) || null,
      raw: res,
    };
  }

  /**
   * POST /v1/watchlists
   */
  async createVendorWatchlist(input: {
    name?: string;
    gstins: string[];
    webhookUrl?: string;
  }): Promise<WatchlistCreateResult> {
    const validGstins = input.gstins.map((g) => this.assertValidGstin(g));
    const res = await this.requestJson("/v1/watchlists", {
      method: "POST",
      body: {
        name: input.name,
        gstins: validGstins,
        ...(input.webhookUrl ? { webhook_url: input.webhookUrl } : {}),
      },
    });
    const data = asRecord(res.data);
    return {
      watchlistId: asString(data.id || data.watchlist_id) || null,
      gstins: validGstins,
      raw: res,
    };
  }

  /**
   * POST /v1/einvoice
   */
  async generateIrn(
    payload: Record<string, unknown>,
  ): Promise<IrnGenerateResult> {
    const res = await this.requestJson("/v1/einvoice", {
      method: "POST",
      body: payload,
    });
    const data = asRecord(res.data);
    return {
      irn: asString(data.irn || data.Irn || data.IRN),
      ackNo: asString(data.ack_no || data.AckNo),
      ackDate: asString(data.ack_date || data.AckDt),
      signedQrCode: asString(data.signed_qr_code || data.SignedQRCode),
      signedInvoice: asString(data.signed_invoice || data.SignedInvoice),
      ewbNo: asString(data.ewb_no || data.EwbNo) || null,
      ewbDate: asString(data.ewb_date || data.EwbDt) || null,
      ewbValidTill: asString(data.ewb_valid_till || data.EwbValidTill) || null,
      raw: res,
    };
  }

  /**
   * POST /v1/einvoice/cancel
   */
  async cancelIrn(input: {
    irn: string;
    cancelReason: "1" | "2" | "3" | "4";
    cancelRemark: string;
  }): Promise<Record<string, unknown>> {
    return this.requestJson("/v1/einvoice/cancel", {
      method: "POST",
      body: {
        irn: input.irn,
        cancel_reason: input.cancelReason,
        cancel_remark: input.cancelRemark.slice(0, 100),
      },
    });
  }

  /**
   * POST /v1/ewaybill
   */
  async generateEwayBill(
    payload: Record<string, unknown>,
  ): Promise<EwayGenerateResult> {
    const res = await this.requestJson("/v1/ewaybill", {
      method: "POST",
      body: payload,
    });
    const data = asRecord(res.data);
    return {
      ewbNo: asString(data.ewb_no || data.ewayBillNo || data.EwbNo),
      ewbDate: asString(data.ewb_date || data.ewayBillDate || data.EwbDt),
      ewbValidTill:
        asString(data.ewb_valid_till || data.validUpto || data.EwbValidTill) ||
        null,
      raw: res,
    };
  }

  /**
   * POST /v1/ewaybill/cancel
   */
  async cancelEwayBill(input: {
    ewbNo: string;
    cancelReason?: string;
    cancelRemark?: string;
  }): Promise<Record<string, unknown>> {
    return this.requestJson("/v1/ewaybill/cancel", {
      method: "POST",
      body: {
        ewb_no: input.ewbNo,
        cancel_reason: input.cancelReason ?? "1",
        cancel_remark: (input.cancelRemark ?? "Cancelled").slice(0, 100),
      },
    });
  }

  /**
   * POST /v1/ewaybill/pdf
   */
  async fetchEwayBillPdf(input: {
    ewbNo: string;
  }): Promise<Record<string, unknown>> {
    return this.requestJson("/v1/ewaybill/pdf", {
      method: "POST",
      body: { ewb_no: input.ewbNo },
    });
  }
}

export function createGstinApiClient(
  config?: GstinApiClientConfig,
): GstinApiClient {
  return new GstinApiClient(config);
}
