import { sql } from "drizzle-orm";
import { slugifyCompanyHandle } from "@coridawn/config/handles";
import {
  createSql,
  getActiveClockNow,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";
import {
  extractGstinAddressLines,
  mapGstinConstitutionToCanonical,
  type BusinessConstitution,
  type ReportScope,
} from "@coridawn/contracts";
import { GST_STATE_MAP, validateGstin } from "@coridawn/tax";
import {
  GSTIN_CACHE_TTL_DAYS,
  coalesceInFlight,
  deriveInvoicePrefixFromName,
  getMemoryCachedLookup,
  inferRegistrationTypeFromDty,
  inferSupplyTypeFromNba,
  readPublicLookupDbCache,
  setMemoryCachedLookup,
  smartTitleCaseCompanyName,
  writePublicLookupDbCache,
} from "./public-lookups";
import {
  GstinApiError,
  GstinApiClient,
  shouldUseLiveGstinApi,
} from "./gstinapi-client";

const pgClient = createSql();

export type GstinProviderMode =
  "auto" | "mock" | "gstinapi" | "sandbox" | "manual";

export interface GstinLookupResult {
  gstin: string;
  valid: boolean;
  error?: string;
  stateCode: string | null;
  stateName: string | null;
  pan: string | null;
  entityType: string | null;
  legalName: string | null;
  tradeName: string | null;
  displayLegalName?: string | null;
  displayTradeName?: string | null;
  status: string;
  taxpayerType: string | null;
  registrationType?:
    "regular" | "composition" | "sez" | "casual" | "isd" | "unregistered";
  constitution?: string | null;
  canonicalConstitution?: BusinessConstitution | null;
  constitutionOther?: string | null;
  registrationDate: string | null;
  address: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  pincode?: string | null;
  natureOfBusiness?: string[];
  einvoiceEnabled?: boolean;
  additionalPlacesCount?: number;
  suggestMultiGodown?: boolean;
  suggestedHandle?: string | null;
  suggestedInvoicePrefix?: string | null;
  suggestedSupplyType?: "goods" | "services" | "both" | null;
  isComposition?: boolean;
  isInactive?: boolean;
  provider: "gstinapi" | "sandbox_gsp" | "mock" | "manual";
  source?: "cache" | "gstinapi" | "gsp" | "mock" | "deterministic";
  providerNotice?: string | null;
  isMock: boolean;
  cached: boolean;
  fetchedAt: string;
  requiresManualEntry: boolean;
}

export interface GstinFieldDiff {
  field: "legalName" | "tradeName" | "stateCode" | "pan" | "address";
  label: string;
  current: string;
  suggested: string;
}

const PAN_ENTITY_MAP: Record<string, string> = {
  C: "Company",
  P: "Sole Proprietorship / Individual",
  H: "Hindu Undivided Family (HUF)",
  F: "Partnership / LLP",
  A: "Association of Persons (AOP)",
  T: "Trust",
  B: "Body of Individuals (BOI)",
  L: "Local Authority",
  J: "Artificial Juridical Person",
  G: "Government",
};

export interface MockGstinFixture {
  legalName: string | null;
  tradeName: string | null;
  status: string;
  taxpayerType: string | null;
  constitution: string | null;
  registrationDate: string | null;
  address: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  pincode?: string | null;
  notFound?: boolean;
}

const MOCK_GSTIN_FIXTURES: Record<string, MockGstinFixture> = {
  "06AAJCT1081G1ZF": {
    legalName: "DEV ENTERPRISES PRIVATE LIMITED",
    tradeName: "Dev Enterprises",
    status: "Active",
    taxpayerType: "Regular",
    constitution: "Private Limited Company",
    registrationDate: "2020-07-01",
    address: "Plot 42, Sector 10, Industrial Area, Gurugram, Haryana 122001",
    city: "Gurugram",
    pincode: "122001",
  },
};

export function registerMockGstinFixtures(
  fixtures: Record<string, MockGstinFixture>,
): void {
  for (const [gstin, entry] of Object.entries(fixtures)) {
    MOCK_GSTIN_FIXTURES[gstin.trim().toUpperCase()] = entry;
  }
}

export function resolveGstinProviderMode(): GstinProviderMode {
  const raw = (
    process.env.GSTIN_PROVIDER ??
    process.env.INDI_GSTIN_PROVIDER ??
    "auto"
  )
    .trim()
    .toLowerCase();
  if (
    raw === "mock" ||
    raw === "gstinapi" ||
    raw === "sandbox" ||
    raw === "manual" ||
    raw === "auto"
  ) {
    return raw;
  }
  return "auto";
}

function inferEntityTypeFromPan(pan: string | null): string | null {
  if (!pan || pan.length < 4) return null;
  return PAN_ENTITY_MAP[pan[3]!.toUpperCase()] ?? "Other Registered Entity";
}

function inferFallbackConstitutionFromPan(pan: string | null): string | null {
  if (!pan || pan.length < 4) return null;
  switch (pan[3]!.toUpperCase()) {
    case "P":
      return "Proprietorship";
    case "C":
      return "Private Limited Company";
    case "F":
      return "Partnership Firm";
    case "H":
      return "Hindu Undivided Family";
    case "T":
      return "Trust";
    case "A":
      return "Association of Persons (AOP)";
    case "B":
      return "Body of Individuals (BOI)";
    case "G":
      return "Government Department";
    case "L":
      return "Local Authority";
    default:
      return inferEntityTypeFromPan(pan);
  }
}

function isGracefullyRecoverableGstinError(err: unknown): boolean {
  if (err instanceof GstinApiError) {
    if (
      err.status === 401 ||
      err.status === 403 ||
      err.status === 429 ||
      err.status >= 500 ||
      err.status === 408
    ) {
      return true;
    }
    const msg = err.message.toLowerCase();
    if (
      msg.includes("invalid api key") ||
      msg.includes("wallet") ||
      msg.includes("credit") ||
      msg.includes("restricted") ||
      msg.includes("unauthorized") ||
      msg.includes("forbidden")
    ) {
      return true;
    }
    return false;
  }
  return true;
}

function deriveEnrichedGstinFields(params: {
  legalName: string | null;
  tradeName: string | null;
  taxpayerType: string | null;
  constitution: string | null;
  entityType: string | null;
  natureOfBusiness?: readonly string[];
  additionalPlacesCount?: number;
}) {
  const displayLegalName = smartTitleCaseCompanyName(params.legalName);
  const displayTradeName = smartTitleCaseCompanyName(
    params.tradeName || params.legalName,
  );
  const primaryDisplayName = displayTradeName || displayLegalName;
  const resolvedConstitution =
    (params.constitution ?? "").trim() || params.entityType || null;
  const mappedConst = mapGstinConstitutionToCanonical(resolvedConstitution);
  const additionalPlacesCount = params.additionalPlacesCount ?? 0;

  return {
    displayLegalName,
    displayTradeName,
    constitution: resolvedConstitution,
    canonicalConstitution: mappedConst?.constitution ?? null,
    constitutionOther: mappedConst?.constitutionOther ?? null,
    registrationType: inferRegistrationTypeFromDty(params.taxpayerType),
    einvoiceEnabled: undefined as boolean | undefined,
    additionalPlacesCount,
    suggestMultiGodown: additionalPlacesCount > 0,
    suggestedHandle: primaryDisplayName
      ? slugifyCompanyHandle(primaryDisplayName)
      : null,
    suggestedInvoicePrefix: primaryDisplayName
      ? deriveInvoicePrefixFromName(primaryDisplayName)
      : null,
    suggestedSupplyType: inferSupplyTypeFromNba(params.natureOfBusiness),
  };
}

const DETERMINISTIC_FALLBACK_NOTICE =
  "GSTIN format verified · State, PAN & Constitution filled automatically (live directory lookup unavailable — enter business name & address below)";

async function fetchLiveOrSandboxGsp(cleanGstin: string): Promise<{
  legalName: string | null;
  tradeName: string | null;
  status: string;
  taxpayerType: string | null;
  registrationDate: string | null;
  address: string | null;
  raw: Record<string, unknown>;
}> {
  const baseUrl = (process.env.GSP_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const clientId = (process.env.GSP_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.GSP_CLIENT_SECRET ?? "").trim();
  if (!baseUrl || !clientId || !clientSecret) {
    throw new Error(
      "Connect GSP credentials (GSP_BASE_URL, GSP_CLIENT_ID, GSP_CLIENT_SECRET) to query live GSTIN portal.",
    );
  }
  const res = await fetch(
    `${baseUrl}/commonapi/v1.3/search?action=TP&gstin=${cleanGstin}`,
    {
      method: "GET",
      headers: {
        "client-id": clientId,
        "client-secret": clientSecret,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!res.ok) {
    throw new Error(`GSP GSTIN lookup failed with HTTP ${res.status}.`);
  }
  const body = (await res.json()) as Record<string, unknown>;
  const data = (
    body.data && typeof body.data === "object" ? body.data : body
  ) as Record<string, unknown>;
  const pradr =
    data.pradr && typeof data.pradr === "object"
      ? (data.pradr as { adr?: string })
      : null;
  return {
    legalName: typeof data.lgnm === "string" ? data.lgnm : null,
    tradeName: typeof data.tradeNam === "string" ? data.tradeNam : null,
    status: typeof data.sts === "string" ? data.sts : "Active",
    taxpayerType: typeof data.dty === "string" ? data.dty : "Regular",
    registrationDate: typeof data.rgdt === "string" ? data.rgdt : null,
    address: pradr?.adr ?? null,
    raw: body,
  };
}

function deriveGstinFlags(
  status: string,
  taxpayerType: string | null | undefined,
): {
  isComposition: boolean;
  isInactive: boolean;
} {
  const s = status.trim().toLowerCase();
  const t = (taxpayerType ?? "").trim().toLowerCase();
  return {
    isComposition: t.includes("composition"),
    isInactive:
      s === "cancelled" ||
      s === "canceled" ||
      s === "suspended" ||
      s === "inactive",
  };
}

/**
 * Un-scoped GSTIN lookup for pre-company onboarding in `apps/accounts`.
 * Uses live gstinapi.in when configured, otherwise validates format/checksum cleanly.
 */
export async function lookupPublicGstinForOnboarding(
  rawGstin: string,
  options?: { fetchFn?: typeof fetch },
): Promise<GstinLookupResult> {
  const clean = rawGstin.trim().toUpperCase().replace(/\s+/g, "");
  const check = validateGstin(clean);
  if (!check.valid) {
    return {
      gstin: clean,
      valid: false,
      error: check.reason ?? "Invalid GSTIN format or Mod-36 checksum.",
      stateCode: check.stateCode ?? null,
      stateName: check.stateCode
        ? (GST_STATE_MAP.get(check.stateCode) ?? null)
        : null,
      pan: check.pan ?? null,
      entityType: inferEntityTypeFromPan(check.pan ?? null),
      legalName: null,
      tradeName: null,
      status: "Invalid",
      taxpayerType: null,
      constitution: null,
      registrationDate: null,
      address: null,
      city: null,
      pincode: null,
      natureOfBusiness: [],
      isComposition: false,
      isInactive: false,
      provider: "manual",
      isMock: false,
      cached: false,
      fetchedAt: new Date().toISOString(),
      requiresManualEntry: true,
    };
  }

  const stateCode = check.stateCode!;
  const stateName = GST_STATE_MAP.get(stateCode) ?? null;
  const pan = check.pan!;
  const entityType = inferEntityTypeFromPan(pan);
  const mode = resolveGstinProviderMode();
  const hasCustomFetch = Boolean(options?.fetchFn);

  if (!hasCustomFetch && mode !== "mock" && mode !== "manual") {
    const memHit = getMemoryCachedLookup<GstinLookupResult>("gstin", clean);
    if (memHit && !memHit.isMock) {
      return { ...memHit, cached: true, source: "cache" };
    }
    const dbHit = await readPublicLookupDbCache<GstinLookupResult>(
      "gstin",
      clean,
    );
    if (dbHit && !dbHit.isMock) {
      const result: GstinLookupResult = {
        ...dbHit.payload,
        gstin: clean,
        cached: true,
        source: "cache",
        fetchedAt: dbHit.fetchedAt,
      };
      setMemoryCachedLookup("gstin", clean, result);
      return result;
    }
  }

  return coalesceInFlight(
    `gstin:public:${clean}:${hasCustomFetch}`,
    async () => {
      const hasLegacyGspCreds = Boolean(
        process.env.GSP_BASE_URL?.trim() &&
        process.env.GSP_CLIENT_ID?.trim() &&
        process.env.GSP_CLIENT_SECRET?.trim(),
      );

      if (
        mode !== "manual" &&
        mode !== "mock" &&
        shouldUseLiveGstinApi({ hasCustomFetch })
      ) {
        try {
          const gstinApi = new GstinApiClient({ fetchFn: options?.fetchFn });
          const live = await gstinApi.searchGstin(clean);
          const flags = deriveGstinFlags(live.status, live.taxpayerType);
          const enriched = deriveEnrichedGstinFields({
            legalName: live.legalName,
            tradeName: live.tradeName,
            taxpayerType: live.taxpayerType,
            constitution: live.constitution,
            entityType,
            natureOfBusiness: live.natureOfBusiness,
            additionalPlacesCount: live.additionalPlacesCount,
          });
          const nowIso = new Date().toISOString();
          const result: GstinLookupResult = {
            gstin: live.gstin,
            valid: true,
            stateCode,
            stateName,
            pan,
            entityType,
            legalName: live.legalName,
            tradeName: live.tradeName,
            ...enriched,
            einvoiceEnabled: live.einvoiceEnabled,
            status: live.status,
            taxpayerType: live.taxpayerType,
            registrationDate: live.registrationDate,
            address: live.address || null,
            addressLine1: live.addressLine1 ?? null,
            addressLine2: live.addressLine2 ?? null,
            city: live.city,
            pincode: live.pincode,
            natureOfBusiness: live.natureOfBusiness,
            ...flags,
            provider: "gstinapi",
            source: "gstinapi",
            providerNotice: null,
            isMock: false,
            cached: false,
            fetchedAt: nowIso,
            requiresManualEntry: false,
          };
          if (!hasCustomFetch) {
            await writePublicLookupDbCache({
              entityType: "gstin",
              identifier: clean,
              status: live.status,
              provider: "gstinapi",
              isMock: false,
              normalizedPayload: result as unknown as Record<string, unknown>,
              rawResponse: live.raw,
              ttlDays: GSTIN_CACHE_TTL_DAYS,
            });
            setMemoryCachedLookup("gstin", clean, result);
          }
          return result;
        } catch (err) {
          if (!isGracefullyRecoverableGstinError(err)) {
            throw err;
          }
          const reason =
            err instanceof Error ? err.message.slice(0, 120) : "unknown error";
          console.warn(
            `[GSTIN] gstinapi.in lookup unavailable (${reason}) — trying secondary GSP or deterministic fallback`,
          );
        }
      }

      if (mode !== "manual" && mode !== "mock" && hasLegacyGspCreds) {
        try {
          const live = await fetchLiveOrSandboxGsp(clean);
          const flags = deriveGstinFlags(live.status, live.taxpayerType);
          const enriched = deriveEnrichedGstinFields({
            legalName: live.legalName,
            tradeName: live.tradeName,
            taxpayerType: live.taxpayerType,
            constitution: null,
            entityType,
          });
          const nowIso = new Date().toISOString();
          const gspLines = extractGstinAddressLines({
            address: live.address,
            stateName,
          });
          const result: GstinLookupResult = {
            gstin: clean,
            valid: true,
            stateCode,
            stateName,
            pan,
            entityType,
            legalName: live.legalName,
            tradeName: live.tradeName,
            ...enriched,
            status: live.status,
            taxpayerType: live.taxpayerType,
            registrationDate: live.registrationDate,
            address: gspLines.formattedAddress ?? live.address,
            addressLine1: gspLines.addressLine1,
            addressLine2: gspLines.addressLine2,
            city: gspLines.city,
            pincode: gspLines.pincode,
            natureOfBusiness: [],
            ...flags,
            provider: "sandbox_gsp",
            source: "gsp",
            providerNotice: null,
            isMock: false,
            cached: false,
            fetchedAt: nowIso,
            requiresManualEntry: false,
          };
          if (!hasCustomFetch) {
            await writePublicLookupDbCache({
              entityType: "gstin",
              identifier: clean,
              status: live.status,
              provider: "sandbox_gsp",
              isMock: false,
              normalizedPayload: result as unknown as Record<string, unknown>,
              rawResponse: live.raw,
              ttlDays: GSTIN_CACHE_TTL_DAYS,
            });
            setMemoryCachedLookup("gstin", clean, result);
          }
          return result;
        } catch (err) {
          const reason =
            err instanceof Error ? err.message.slice(0, 120) : "unknown error";
          console.warn(
            `[GSTIN] Secondary GSP lookup unavailable (${reason}) — using deterministic fallback`,
          );
        }
      }

      const fixture = mode === "mock" ? MOCK_GSTIN_FIXTURES[clean] : undefined;
      if (fixture?.notFound) {
        return {
          gstin: clean,
          valid: false,
          error: "GSTIN record not found on GSTN registry (mock).",
          stateCode,
          stateName,
          pan,
          entityType,
          legalName: null,
          tradeName: null,
          displayLegalName: null,
          displayTradeName: null,
          status: fixture.status || "Not Found",
          taxpayerType: null,
          registrationType: "regular",
          constitution: null,
          canonicalConstitution: null,
          constitutionOther: null,
          registrationDate: null,
          address: null,
          city: null,
          pincode: null,
          natureOfBusiness: [],
          einvoiceEnabled: false,
          additionalPlacesCount: 0,
          suggestMultiGodown: false,
          suggestedHandle: null,
          suggestedInvoicePrefix: null,
          suggestedSupplyType: null,
          isComposition: false,
          isInactive: true,
          provider: "mock",
          source: "mock",
          providerNotice: null,
          isMock: true,
          cached: false,
          fetchedAt: getActiveClockNow().toISOString(),
          requiresManualEntry: true,
        };
      }

      const resolvedLegalName =
        fixture?.legalName ??
        (mode === "mock" ? `${entityType ?? "Enterprise"} (${pan})` : null);
      const resolvedTradeName =
        fixture?.tradeName ??
        (mode === "mock" ? `Demo GSTIN ${clean.slice(-4)}` : null);
      const panFallbackConstitution = inferFallbackConstitutionFromPan(pan);
      const enriched = deriveEnrichedGstinFields({
        legalName: resolvedLegalName,
        tradeName: resolvedTradeName,
        taxpayerType: fixture?.taxpayerType ?? "Regular",
        constitution: fixture?.constitution ?? panFallbackConstitution,
        entityType,
      });
      const isDeterministic = mode !== "mock";

      const fallbackRawAddress =
        fixture?.address ??
        (mode === "mock" && stateName
          ? `${stateName} (${stateCode}), India`
          : null);
      const fallbackLines = extractGstinAddressLines({
        address: fallbackRawAddress,
        city: fixture?.city ?? null,
        stateName,
        pincode: fixture?.pincode ?? null,
      });

      return {
        gstin: clean,
        valid: true,
        stateCode,
        stateName,
        pan,
        entityType,
        legalName: resolvedLegalName,
        tradeName: resolvedTradeName,
        ...enriched,
        status:
          fixture?.status ?? (mode === "mock" ? "Active" : "Format Verified"),
        taxpayerType: fixture?.taxpayerType ?? "Regular",
        registrationDate: fixture?.registrationDate ?? null,
        address: fallbackRawAddress,
        addressLine1: fallbackLines.addressLine1,
        addressLine2: fallbackLines.addressLine2,
        city: fixture?.city ?? fallbackLines.city ?? null,
        pincode: fixture?.pincode ?? fallbackLines.pincode ?? null,
        natureOfBusiness: [],
        isComposition: false,
        isInactive: false,
        provider: mode === "mock" ? "mock" : "manual",
        source: isDeterministic ? "deterministic" : "mock",
        providerNotice: isDeterministic ? DETERMINISTIC_FALLBACK_NOTICE : null,
        isMock: mode === "mock",
        cached: false,
        fetchedAt: getActiveClockNow().toISOString(),
        requiresManualEntry: mode !== "mock",
      };
    },
  );
}

export async function lookupGstin(
  scope: ReportScope,
  rawGstin: string,
  options: {
    forceRefresh?: boolean;
    accountId?: string;
    fetchFn?: typeof fetch;
  } = {},
): Promise<GstinLookupResult> {
  const clean = rawGstin.trim().toUpperCase().replace(/\s+/g, "");
  const check = validateGstin(clean);
  if (!check.valid) {
    return {
      gstin: clean,
      valid: false,
      error: check.reason ?? "Invalid GSTIN format or Mod-36 checksum.",
      stateCode: check.stateCode ?? null,
      stateName: check.stateCode
        ? (GST_STATE_MAP.get(check.stateCode) ?? null)
        : null,
      pan: check.pan ?? null,
      entityType: inferEntityTypeFromPan(check.pan ?? null),
      legalName: null,
      tradeName: null,
      status: "Invalid",
      taxpayerType: null,
      constitution: null,
      registrationDate: null,
      address: null,
      city: null,
      pincode: null,
      natureOfBusiness: [],
      isComposition: false,
      isInactive: false,
      provider: "manual",
      isMock: false,
      cached: false,
      fetchedAt: new Date().toISOString(),
      requiresManualEntry: true,
    };
  }

  const stateCode = check.stateCode!;
  const stateName = GST_STATE_MAP.get(stateCode) ?? null;
  const pan = check.pan!;
  const entityType = inferEntityTypeFromPan(pan);
  const mode = resolveGstinProviderMode();

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const companyRows = await tx.execute<{ is_demo: boolean }>(sql`
      SELECT is_demo FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1
    `);
    const isDemoCompany = Boolean(companyRows[0]?.is_demo);
    const effectiveMode: GstinProviderMode = isDemoCompany ? "mock" : mode;
    const hasLegacyGspCreds = Boolean(
      process.env.GSP_BASE_URL?.trim() &&
      process.env.GSP_CLIENT_ID?.trim() &&
      process.env.GSP_CLIENT_SECRET?.trim(),
    );
    const useLiveGstinApi = shouldUseLiveGstinApi({
      hasCustomFetch: Boolean(options.fetchFn),
    });
    const bypassFallbackCache =
      effectiveMode !== "mock" &&
      effectiveMode !== "manual" &&
      (useLiveGstinApi || hasLegacyGspCreds);
    const nowInstant = getActiveClockNow();
    const nowIso = nowInstant.toISOString();

    if (!options.forceRefresh) {
      // Check 24-hour tenant statutory_verification_cache first
      const statutoryRows = await tx.execute<{
        normalized_payload: Record<string, unknown> | null;
        provider: string;
        is_mock: boolean;
        verified_at: string;
      }>(sql`
        SELECT normalized_payload, provider, is_mock, verified_at::text
        FROM statutory_verification_cache
        WHERE company_id = ${scope.companyId}::uuid
          AND entity_type = 'gstin'
          AND identifier = ${clean}
          AND verified_at > ${nowIso}::timestamptz - INTERVAL '24 hours'
        LIMIT 1
      `);
      const sc = statutoryRows[0];
      if (
        sc?.normalized_payload &&
        !(
          bypassFallbackCache &&
          (sc.provider === "manual" || sc.provider === "mock")
        )
      ) {
        const p = sc.normalized_payload as Partial<GstinLookupResult>;
        const statusVal = p.status ?? "Active";
        const flags = deriveGstinFlags(statusVal, p.taxpayerType);
        const enriched = deriveEnrichedGstinFields({
          legalName: p.legalName ?? null,
          tradeName: p.tradeName ?? null,
          taxpayerType: p.taxpayerType ?? null,
          constitution: p.constitution ?? null,
          entityType: p.entityType ?? entityType,
          natureOfBusiness: p.natureOfBusiness,
          additionalPlacesCount: p.additionalPlacesCount,
        });
        return {
          gstin: clean,
          valid: true,
          stateCode,
          stateName,
          pan,
          entityType: p.entityType ?? entityType,
          legalName: p.legalName ?? null,
          tradeName: p.tradeName ?? null,
          ...enriched,
          einvoiceEnabled: p.einvoiceEnabled,
          status: statusVal,
          taxpayerType: p.taxpayerType ?? null,
          registrationDate: p.registrationDate ?? null,
          address: p.address ?? null,
          city: p.city ?? null,
          pincode: p.pincode ?? null,
          natureOfBusiness: p.natureOfBusiness ?? [],
          ...flags,
          provider:
            sc.provider === "gstinapi"
              ? "gstinapi"
              : sc.provider === "sandbox" || sc.provider === "sandbox_gsp"
                ? "sandbox_gsp"
                : sc.provider === "mock"
                  ? "mock"
                  : "manual",
          source: "cache",
          providerNotice:
            p.providerNotice ??
            (sc.provider === "manual" ? DETERMINISTIC_FALLBACK_NOTICE : null),
          isMock: Boolean(sc.is_mock),
          cached: true,
          fetchedAt: sc.verified_at,
          requiresManualEntry: sc.provider === "manual",
        };
      }

      const cachedRows = await tx.execute<{
        legal_name: string | null;
        trade_name: string | null;
        status: string;
        taxpayer_type: string | null;
        registration_date: string | null;
        address_json: {
          formatted?: string;
          constitution?: string | null;
          city?: string | null;
          pincode?: string | null;
          natureOfBusiness?: string[];
        } | null;
        provider: "gstinapi" | "sandbox_gsp" | "mock" | "manual";
        is_mock: boolean;
        fetched_at: string;
      }>(sql`
        SELECT legal_name, trade_name, status, taxpayer_type, registration_date,
               address_json, provider, is_mock, fetched_at::text
        FROM gstin_lookup_cache
        WHERE company_id = ${scope.companyId}::uuid
          AND gstin = ${clean}
          AND fetched_at > ${nowIso}::timestamptz - INTERVAL '24 hours'
        LIMIT 1
      `);
      const c = cachedRows[0];
      if (
        c &&
        !(
          bypassFallbackCache &&
          (c.provider === "manual" || c.provider === "mock")
        )
      ) {
        const flags = deriveGstinFlags(c.status, c.taxpayer_type);
        const enriched = deriveEnrichedGstinFields({
          legalName: c.legal_name,
          tradeName: c.trade_name,
          taxpayerType: c.taxpayer_type,
          constitution: c.address_json?.constitution ?? null,
          entityType,
          natureOfBusiness: c.address_json?.natureOfBusiness,
        });
        return {
          gstin: clean,
          valid: true,
          stateCode,
          stateName,
          pan,
          entityType,
          legalName: c.legal_name,
          tradeName: c.trade_name,
          ...enriched,
          status: c.status,
          taxpayer_type: undefined,
          taxpayerType: c.taxpayer_type,
          registrationDate: c.registration_date,
          address: c.address_json?.formatted ?? null,
          city: c.address_json?.city ?? null,
          pincode: c.address_json?.pincode ?? null,
          natureOfBusiness: c.address_json?.natureOfBusiness ?? [],
          ...flags,
          provider: c.provider,
          source: "cache",
          providerNotice:
            c.provider === "manual" ? DETERMINISTIC_FALLBACK_NOTICE : null,
          isMock: Boolean(c.is_mock),
          cached: true,
          fetchedAt: c.fetched_at,
          requiresManualEntry: c.provider === "manual",
        } as GstinLookupResult;
      }

      if (
        !options.fetchFn &&
        effectiveMode !== "mock" &&
        effectiveMode !== "manual"
      ) {
        const publicHit = await readPublicLookupDbCache<GstinLookupResult>(
          "gstin",
          clean,
        );
        if (
          publicHit &&
          !publicHit.isMock &&
          !(bypassFallbackCache && publicHit.payload.provider === "manual")
        ) {
          const p = publicHit.payload;
          const flags = deriveGstinFlags(p.status ?? "Active", p.taxpayerType);
          const enriched = deriveEnrichedGstinFields({
            legalName: p.legalName ?? null,
            tradeName: p.tradeName ?? null,
            taxpayerType: p.taxpayerType ?? null,
            constitution: p.constitution ?? null,
            entityType: p.entityType ?? entityType,
            natureOfBusiness: p.natureOfBusiness,
            additionalPlacesCount: p.additionalPlacesCount,
          });
          return {
            ...p,
            gstin: clean,
            valid: true,
            stateCode,
            stateName,
            pan,
            entityType: p.entityType ?? entityType,
            ...enriched,
            ...flags,
            source: "cache",
            cached: true,
            fetchedAt: publicHit.fetchedAt,
          };
        }
      }
    }

    let provider: "gstinapi" | "sandbox_gsp" | "mock" | "manual" = "manual";
    let source: "gstinapi" | "gsp" | "mock" | "deterministic" = "deterministic";
    let providerNotice: string | null = null;
    let isMock = false;
    let legalName: string | null = null;
    let tradeName: string | null = null;
    let status = "Format Verified";
    let taxpayerType: string | null = "Regular";
    let constitution: string | null = entityType;
    let registrationDate: string | null = null;
    let address: string | null = stateName
      ? `${stateName} (${stateCode}), India`
      : null;
    let city: string | null = null;
    let pincode: string | null = null;
    let natureOfBusiness: string[] = [];
    let einvoiceEnabled: boolean | undefined;
    let additionalPlacesCount = 0;
    let rawPayload: Record<string, unknown> = {
      checksumValid: true,
      pan,
      stateCode,
    };

    let resolvedFromUpstream = false;
    if (
      effectiveMode !== "mock" &&
      effectiveMode !== "manual" &&
      useLiveGstinApi
    ) {
      try {
        const gstinApi = new GstinApiClient({ fetchFn: options.fetchFn });
        const live = await gstinApi.searchGstin(clean);
        provider = "gstinapi";
        source = "gstinapi";
        legalName = live.legalName;
        tradeName = live.tradeName;
        status = live.status;
        taxpayerType = live.taxpayerType;
        constitution = live.constitution || entityType;
        registrationDate = live.registrationDate;
        address = live.address || null;
        city = live.city;
        pincode = live.pincode;
        natureOfBusiness = live.natureOfBusiness;
        einvoiceEnabled = live.einvoiceEnabled;
        additionalPlacesCount = live.additionalPlacesCount;
        rawPayload = live.raw;
        resolvedFromUpstream = true;
      } catch (err) {
        if (!isGracefullyRecoverableGstinError(err)) {
          throw err;
        }
        const reason =
          err instanceof Error ? err.message.slice(0, 120) : "unknown error";
        console.warn(
          `[GSTIN] gstinapi.in lookup unavailable (${reason}) — trying secondary GSP or deterministic fallback`,
        );
      }
    }

    if (
      !resolvedFromUpstream &&
      effectiveMode !== "mock" &&
      effectiveMode !== "manual" &&
      hasLegacyGspCreds
    ) {
      try {
        const live = await fetchLiveOrSandboxGsp(clean);
        provider = "sandbox_gsp";
        source = "gsp";
        legalName = live.legalName;
        tradeName = live.tradeName;
        status = live.status;
        taxpayerType = live.taxpayerType;
        registrationDate = live.registrationDate;
        address = live.address;
        rawPayload = live.raw;
        resolvedFromUpstream = true;
      } catch (err) {
        const reason =
          err instanceof Error ? err.message.slice(0, 120) : "unknown error";
        console.warn(
          `[GSTIN] Secondary GSP lookup unavailable (${reason}) — using deterministic fallback`,
        );
      }
    }

    if (
      !resolvedFromUpstream &&
      (effectiveMode === "mock" ||
        (Boolean(process.env.GSTINAPI_API_KEY?.trim()) && !useLiveGstinApi))
    ) {
      // Deterministic mock fallback when running automated test suites, demo companies, or explicit mock mode
      const fixture = MOCK_GSTIN_FIXTURES[clean];
      if (fixture?.notFound) {
        await recordAuditLogInTx(tx, {
          companyId: scope.companyId,
          userId: scope.userId,
          action: "gstin_lookup",
          entityType: "gstin_lookup_cache",
          entityId: clean,
          changes: {
            gstin: clean,
            provider: "mock",
            isMock: true,
            status: fixture.status || "Not Found",
          },
        });
        return {
          gstin: clean,
          valid: false,
          error: "GSTIN record not found on GSTN registry (mock).",
          stateCode,
          stateName,
          pan,
          entityType,
          legalName: null,
          tradeName: null,
          displayLegalName: null,
          displayTradeName: null,
          status: fixture.status || "Not Found",
          taxpayerType: null,
          constitution: null,
          canonicalConstitution: null,
          constitutionOther: null,
          registrationDate: null,
          address: null,
          city: null,
          pincode: null,
          natureOfBusiness: [],
          isComposition: false,
          isInactive: true,
          provider: "mock",
          source: "mock",
          isMock: true,
          cached: false,
          fetchedAt: nowIso,
          requiresManualEntry: true,
        };
      }
      provider = "mock";
      source = "mock";
      isMock = true;
      legalName =
        fixture?.legalName ?? `${entityType ?? "Enterprise"} (${pan})`;
      tradeName = fixture?.tradeName ?? `Demo GSTIN ${clean.slice(-4)}`;
      status = fixture?.status ?? "Active (Demo Mock)";
      taxpayerType = fixture?.taxpayerType ?? "Regular";
      constitution = fixture?.constitution ?? entityType;
      registrationDate = fixture?.registrationDate ?? "2017-07-01";
      address = fixture?.address ?? address;
      city = fixture?.city ?? city;
      pincode = fixture?.pincode ?? pincode;
      rawPayload = {
        isMock: true,
        note: "Synthetic preview generated locally; not live GSTN data.",
      };
    } else if (!resolvedFromUpstream) {
      provider = "manual";
      source = "deterministic";
      providerNotice = DETERMINISTIC_FALLBACK_NOTICE;
    }

    const flags = deriveGstinFlags(status, taxpayerType);
    const panFallbackConstitution = inferFallbackConstitutionFromPan(pan);
    const enriched = deriveEnrichedGstinFields({
      legalName,
      tradeName,
      taxpayerType,
      constitution: resolvedFromUpstream
        ? constitution || panFallbackConstitution
        : panFallbackConstitution,
      entityType,
      natureOfBusiness,
      additionalPlacesCount,
    });
    const mappedConst = mapGstinConstitutionToCanonical(
      enriched.constitution ?? constitution,
    );

    await tx.execute(sql`
      INSERT INTO gstin_lookup_cache (
        company_id, gstin, legal_name, trade_name, status, taxpayer_type,
        state_code, state_name, pan, entity_type, registration_date,
        address_json, provider, is_mock, raw_payload, fetched_at, updated_at
      )
      VALUES (
        ${scope.companyId}::uuid, ${clean}, ${legalName}, ${tradeName}, ${status},
        ${taxpayerType}, ${stateCode}, ${stateName}, ${pan}, ${entityType},
        ${registrationDate},
        ${JSON.stringify({ formatted: address, constitution, city, pincode, natureOfBusiness })}::jsonb,
        ${provider}, ${isMock}, ${JSON.stringify(rawPayload)}::jsonb, ${nowIso}::timestamptz, ${nowIso}::timestamptz
      )
      ON CONFLICT (company_id, gstin)
      DO UPDATE SET
        legal_name = EXCLUDED.legal_name,
        trade_name = EXCLUDED.trade_name,
        status = EXCLUDED.status,
        taxpayer_type = EXCLUDED.taxpayer_type,
        state_code = EXCLUDED.state_code,
        state_name = EXCLUDED.state_name,
        pan = EXCLUDED.pan,
        entity_type = EXCLUDED.entity_type,
        registration_date = EXCLUDED.registration_date,
        address_json = EXCLUDED.address_json,
        provider = EXCLUDED.provider,
        is_mock = EXCLUDED.is_mock,
        raw_payload = EXCLUDED.raw_payload,
        fetched_at = ${nowIso}::timestamptz,
        updated_at = ${nowIso}::timestamptz
    `);

    const normalizedForStatutory: GstinLookupResult = {
      gstin: clean,
      valid: true,
      stateCode,
      stateName,
      pan,
      entityType,
      legalName,
      tradeName,
      ...enriched,
      einvoiceEnabled,
      constitution: enriched.constitution ?? constitution,
      canonicalConstitution: mappedConst?.constitution ?? null,
      constitutionOther: mappedConst?.constitutionOther ?? null,
      status,
      taxpayerType,
      registrationDate,
      address,
      city,
      pincode,
      natureOfBusiness,
      ...flags,
      provider,
      source,
      providerNotice,
      isMock,
      cached: false,
      fetchedAt: nowIso,
      requiresManualEntry: provider === "manual",
    };

    if (
      !isMock &&
      resolvedFromUpstream &&
      !options.fetchFn &&
      (provider === "gstinapi" || provider === "sandbox_gsp")
    ) {
      await writePublicLookupDbCache({
        entityType: "gstin",
        identifier: clean,
        status,
        provider,
        isMock: false,
        normalizedPayload: normalizedForStatutory as unknown as Record<
          string,
          unknown
        >,
        rawResponse: rawPayload,
        ttlDays: GSTIN_CACHE_TTL_DAYS,
      });
    }

    const statutoryProvider = provider === "sandbox_gsp" ? "sandbox" : provider;
    await tx.execute(sql`
      INSERT INTO statutory_verification_cache (
        company_id, entity_type, identifier, status, provider, is_mock,
        normalized_payload, raw_response, verified_at, updated_at
      )
      VALUES (
        ${scope.companyId}::uuid, 'gstin', ${clean}, ${status}, ${statutoryProvider}, ${isMock},
        ${JSON.stringify(normalizedForStatutory)}::jsonb,
        ${isMock ? null : JSON.stringify(rawPayload)}::jsonb,
        ${nowIso}::timestamptz, ${nowIso}::timestamptz
      )
      ON CONFLICT ("company_id", "entity_type", "identifier") DO UPDATE SET
        status = EXCLUDED.status,
        provider = EXCLUDED.provider,
        is_mock = EXCLUDED.is_mock,
        normalized_payload = EXCLUDED.normalized_payload,
        raw_response = COALESCE(EXCLUDED.raw_response, statutory_verification_cache.raw_response),
        verified_at = ${nowIso}::timestamptz,
        updated_at = ${nowIso}::timestamptz
    `);

    if (options.accountId) {
      const regType = flags.isComposition ? "composition" : undefined;
      await tx.execute(sql`
        UPDATE account
        SET gstin = ${clean},
            gstin_status = ${status},
            gstin_verified_at = ${nowIso}::timestamptz,
            gst_taxpayer_type = ${taxpayerType},
            gst_constitution = ${constitution},
            gst_registration_type = COALESCE(${regType ?? null}, gst_registration_type),
            state_code = COALESCE(NULLIF(state_code, ''), ${stateCode}),
            pan = COALESCE(NULLIF(pan, ''), ${pan}),
            address = COALESCE(NULLIF(address, ''), ${address}),
            updated_at = ${nowIso}::timestamptz
        WHERE id = ${options.accountId}::uuid
          AND company_id = ${scope.companyId}::uuid
      `);
    }

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "gstin_lookup",
      entityType: "gstin_lookup_cache",
      entityId: clean,
      changes: {
        gstin: clean,
        provider,
        isMock,
        status,
        taxpayerType,
        isComposition: flags.isComposition,
      },
    });

    return normalizedForStatutory;
  });
}

export function diffRecordWithGstin(
  current: {
    legalName?: string | null;
    tradeName?: string | null;
    stateCode?: string | null;
    pan?: string | null;
    address?: string | null;
  },
  lookup: GstinLookupResult,
): GstinFieldDiff[] {
  const diffs: GstinFieldDiff[] = [];
  const compare = (
    field: GstinFieldDiff["field"],
    label: string,
    curr: string | null | undefined,
    sugg: string | null | undefined,
  ) => {
    const s = (sugg ?? "").trim();
    const c = (curr ?? "").trim();
    if (s && s !== c) {
      diffs.push({ field, label, current: c || "—", suggested: s });
    }
  };
  compare("legalName", "Legal Name", current.legalName, lookup.legalName);
  compare("tradeName", "Trade Name", current.tradeName, lookup.tradeName);
  compare("stateCode", "State Code", current.stateCode, lookup.stateCode);
  compare("pan", "PAN", current.pan, lookup.pan);
  compare("address", "Registered Address", current.address, lookup.address);
  return diffs;
}

export interface BulkGstinVerifyReport {
  checkedCount: number;
  validCount: number;
  issueCount: number;
  results: Array<{
    accountId: string;
    name: string;
    gstin: string;
    status: "verified" | "invalid_checksum" | "state_mismatch" | "pan_mismatch";
    message: string;
  }>;
}

export async function bulkVerifyPartyGstins(
  scope: ReportScope,
): Promise<BulkGstinVerifyReport> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const parties = await tx.execute<{
      id: string;
      name: string;
      gstin: string | null;
      pan: string | null;
      state_code: string | null;
    }>(sql`
      SELECT id, name, gstin, pan, state_code
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND is_party = true
        AND gstin IS NOT NULL
        AND TRIM(gstin) <> ''
      ORDER BY name
    `);

    const results: BulkGstinVerifyReport["results"] = [];
    let validCount = 0;

    for (const p of parties) {
      const clean = (p.gstin ?? "").trim().toUpperCase();
      const check = validateGstin(clean);
      let status: BulkGstinVerifyReport["results"][number]["status"] =
        "verified";
      let message = "Format & Mod-36 checksum verified.";

      if (!check.valid) {
        status = "invalid_checksum";
        message = check.reason ?? "Invalid GSTIN checksum.";
      } else if (p.state_code && check.stateCode !== p.state_code) {
        status = "state_mismatch";
        message = `GSTIN prefix (${check.stateCode}) mismatches saved state (${p.state_code}).`;
      } else if (p.pan && p.pan.trim().toUpperCase() !== check.pan) {
        status = "pan_mismatch";
        message = `Embedded PAN (${check.pan}) mismatches saved PAN (${p.pan.toUpperCase()}).`;
      } else {
        validCount += 1;
      }

      const verifyNowIso = getActiveClockNow().toISOString();
      await tx.execute(sql`
        UPDATE account
        SET gstin_status = ${status},
            gstin_verified_at = ${verifyNowIso}::timestamptz,
            updated_at = ${verifyNowIso}::timestamptz
        WHERE company_id = ${scope.companyId}::uuid AND id = ${p.id}::uuid
      `);

      results.push({
        accountId: p.id,
        name: p.name,
        gstin: clean,
        status,
        message,
      });
    }

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "bulk_gstin_verify",
      entityType: "account",
      entityId: scope.companyId,
      changes: {
        checkedCount: parties.length,
        validCount,
        issueCount: parties.length - validCount,
      },
    });

    return {
      checkedCount: parties.length,
      validCount,
      issueCount: parties.length - validCount,
      results,
    };
  });
}
