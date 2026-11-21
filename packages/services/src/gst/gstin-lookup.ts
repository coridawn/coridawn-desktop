import { sql } from "drizzle-orm";
import {
  createSql,
  getActiveClockNow,
  recordAuditLogInTx,
  withTenantTx,
} from "@indisoftpro/db";
import {
  mapGstinConstitutionToCanonical,
  type BusinessConstitution,
  type ReportScope,
} from "@indisoftpro/contracts";
import { GST_STATE_MAP, validateGstin } from "@indisoftpro/tax";
import {
  SandboxClient,
  isSandboxConfigured,
  shouldUseLiveSandbox,
} from "./sandbox-client";

const pgClient = createSql();

export type GstinProviderMode = "auto" | "mock" | "sandbox" | "manual";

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
  status: string;
  taxpayerType: string | null;
  constitution?: string | null;
  canonicalConstitution?: BusinessConstitution | null;
  constitutionOther?: string | null;
  registrationDate: string | null;
  address: string | null;
  city?: string | null;
  pincode?: string | null;
  natureOfBusiness?: string[];
  isComposition?: boolean;
  isInactive?: boolean;
  provider: "sandbox_gsp" | "mock" | "manual";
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
 * Uses live Sandbox.co.in when configured, otherwise validates format/checksum cleanly.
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

  if (
    mode !== "manual" &&
    mode !== "mock" &&
    shouldUseLiveSandbox({ hasCustomFetch: Boolean(options?.fetchFn) })
  ) {
    const sandbox = new SandboxClient({ fetchFn: options?.fetchFn });
    const live = await sandbox.searchGstin(clean);
    const flags = deriveGstinFlags(live.status, live.taxpayerType);
    return {
      gstin: live.gstin,
      valid: true,
      stateCode,
      stateName,
      pan,
      entityType,
      legalName: live.legalName,
      tradeName: live.tradeName,
      status: live.status,
      taxpayerType: live.taxpayerType,
      constitution: live.constitution,
      registrationDate: live.registrationDate,
      address: live.address || null,
      city: live.city,
      pincode: live.pincode,
      natureOfBusiness: live.natureOfBusiness,
      ...flags,
      provider: "sandbox_gsp",
      isMock: false,
      cached: false,
      fetchedAt: new Date().toISOString(),
      requiresManualEntry: false,
    };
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
      isMock: true,
      cached: false,
      fetchedAt: getActiveClockNow().toISOString(),
      requiresManualEntry: true,
    };
  }
  const resolvedConstitution = fixture?.constitution ?? entityType;
  const mappedConst = mapGstinConstitutionToCanonical(resolvedConstitution);

  return {
    gstin: clean,
    valid: true,
    stateCode,
    stateName,
    pan,
    entityType,
    legalName:
      fixture?.legalName ??
      (mode === "mock" ? `${entityType ?? "Enterprise"} (${pan})` : null),
    tradeName:
      fixture?.tradeName ??
      (mode === "mock" ? `Sandbox GSTIN ${clean.slice(-4)}` : null),
    status:
      fixture?.status ??
      (mode === "mock" ? "Active" : "Checksum Verified (Offline)"),
    taxpayerType: fixture?.taxpayerType ?? "Regular",
    constitution: resolvedConstitution,
    canonicalConstitution: mappedConst?.constitution ?? null,
    constitutionOther: mappedConst?.constitutionOther ?? null,
    registrationDate: fixture?.registrationDate ?? null,
    address:
      fixture?.address ??
      (stateName ? `${stateName} (${stateCode}), India` : null),
    city: fixture?.city ?? null,
    pincode: fixture?.pincode ?? null,
    natureOfBusiness: [],
    isComposition: false,
    isInactive: false,
    provider: mode === "mock" ? "mock" : "manual",
    isMock: mode === "mock",
    cached: false,
    fetchedAt: getActiveClockNow().toISOString(),
    requiresManualEntry: mode !== "mock",
  };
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
    const nowInstant = getActiveClockNow();
    const nowIso = nowInstant.toISOString();

    if (!options.forceRefresh) {
      // Check 7-day statutory_verification_cache first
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
          AND verified_at > ${nowIso}::timestamptz - INTERVAL '7 days'
        LIMIT 1
      `);
      const sc = statutoryRows[0];
      if (sc?.normalized_payload) {
        const p = sc.normalized_payload as Partial<GstinLookupResult>;
        const statusVal = p.status ?? "Active";
        const flags = deriveGstinFlags(statusVal, p.taxpayerType);
        return {
          gstin: clean,
          valid: true,
          stateCode,
          stateName,
          pan,
          entityType: p.entityType ?? entityType,
          legalName: p.legalName ?? null,
          tradeName: p.tradeName ?? null,
          status: statusVal,
          taxpayerType: p.taxpayerType ?? null,
          constitution: p.constitution ?? null,
          registrationDate: p.registrationDate ?? null,
          address: p.address ?? null,
          city: p.city ?? null,
          pincode: p.pincode ?? null,
          natureOfBusiness: p.natureOfBusiness ?? [],
          ...flags,
          provider:
            sc.provider === "sandbox" || sc.provider === "sandbox_gsp"
              ? "sandbox_gsp"
              : sc.provider === "mock"
                ? "mock"
                : "manual",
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
        provider: "sandbox_gsp" | "mock" | "manual";
        is_mock: boolean;
        fetched_at: string;
      }>(sql`
        SELECT legal_name, trade_name, status, taxpayer_type, registration_date,
               address_json, provider, is_mock, fetched_at::text
        FROM gstin_lookup_cache
        WHERE company_id = ${scope.companyId}::uuid
          AND gstin = ${clean}
          AND fetched_at > ${nowIso}::timestamptz - INTERVAL '7 days'
        LIMIT 1
      `);
      const c = cachedRows[0];
      if (c) {
        const flags = deriveGstinFlags(c.status, c.taxpayer_type);
        return {
          gstin: clean,
          valid: true,
          stateCode,
          stateName,
          pan,
          entityType,
          legalName: c.legal_name,
          tradeName: c.trade_name,
          status: c.status,
          taxpayerType: c.taxpayer_type,
          constitution: c.address_json?.constitution ?? null,
          registrationDate: c.registration_date,
          address: c.address_json?.formatted ?? null,
          city: c.address_json?.city ?? null,
          pincode: c.address_json?.pincode ?? null,
          natureOfBusiness: c.address_json?.natureOfBusiness ?? [],
          ...flags,
          provider: c.provider,
          isMock: Boolean(c.is_mock),
          cached: true,
          fetchedAt: c.fetched_at,
          requiresManualEntry: c.provider === "manual",
        };
      }
    }

    const hasLegacyGspCreds = Boolean(
      process.env.GSP_BASE_URL?.trim() &&
      process.env.GSP_CLIENT_ID?.trim() &&
      process.env.GSP_CLIENT_SECRET?.trim(),
    );
    const useSandbox = shouldUseLiveSandbox({
      hasCustomFetch: Boolean(options.fetchFn),
    });

    let provider: "sandbox_gsp" | "mock" | "manual" = "manual";
    let isMock = false;
    let legalName: string | null = null;
    let tradeName: string | null = null;
    let status = "Checksum Verified (Offline)";
    let taxpayerType: string | null = "Regular";
    let constitution: string | null = entityType;
    let registrationDate: string | null = null;
    let address: string | null = stateName
      ? `${stateName} (${stateCode}), India`
      : null;
    let city: string | null = null;
    let pincode: string | null = null;
    let natureOfBusiness: string[] = [];
    let rawPayload: Record<string, unknown> = {
      checksumValid: true,
      pan,
      stateCode,
    };

    if (effectiveMode !== "mock" && effectiveMode !== "manual" && useSandbox) {
      const sandbox = new SandboxClient({ fetchFn: options.fetchFn });
      const live = await sandbox.searchGstin(clean);
      provider = "sandbox_gsp";
      legalName = live.legalName;
      tradeName = live.tradeName;
      status = live.status;
      taxpayerType = live.taxpayerType;
      constitution = live.constitution;
      registrationDate = live.registrationDate;
      address = live.address || null;
      city = live.city;
      pincode = live.pincode;
      natureOfBusiness = live.natureOfBusiness;
      rawPayload = live.raw;
    } else if (
      (effectiveMode === "sandbox" ||
        (effectiveMode === "auto" && hasLegacyGspCreds)) &&
      hasLegacyGspCreds
    ) {
      const live = await fetchLiveOrSandboxGsp(clean);
      provider = "sandbox_gsp";
      legalName = live.legalName;
      tradeName = live.tradeName;
      status = live.status;
      taxpayerType = live.taxpayerType;
      registrationDate = live.registrationDate;
      address = live.address;
      rawPayload = live.raw;
    } else if (
      effectiveMode === "mock" ||
      (isSandboxConfigured() && !useSandbox)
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
          isMock: true,
          cached: false,
          fetchedAt: nowIso,
          requiresManualEntry: true,
        };
      }
      provider = "mock";
      isMock = true;
      legalName =
        fixture?.legalName ?? `${entityType ?? "Enterprise"} (${pan})`;
      tradeName = fixture?.tradeName ?? `Sandbox GSTIN ${clean.slice(-4)}`;
      status = fixture?.status ?? "Active (Sandbox Mock)";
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
    }

    const flags = deriveGstinFlags(status, taxpayerType);
    const mappedConst = mapGstinConstitutionToCanonical(constitution);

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
      status,
      taxpayerType,
      constitution,
      canonicalConstitution: mappedConst?.constitution ?? null,
      constitutionOther: mappedConst?.constitutionOther ?? null,
      registrationDate,
      address,
      city,
      pincode,
      natureOfBusiness,
      ...flags,
      provider,
      isMock,
      cached: false,
      fetchedAt: nowIso,
      requiresManualEntry: provider === "manual",
    };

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
