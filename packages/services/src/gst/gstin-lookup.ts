import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { GST_STATE_MAP, validateGstin } from "@indisoftpro/tax";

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
  registrationDate: string | null;
  address: string | null;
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

export function resolveGstinProviderMode(): GstinProviderMode {
  const raw = (process.env.INDI_GSTIN_PROVIDER ?? "auto").trim().toLowerCase();
  if (raw === "mock" || raw === "sandbox" || raw === "manual" || raw === "auto") {
    return raw;
  }
  return "auto";
}

function inferEntityTypeFromPan(pan: string | null): string | null {
  if (!pan || pan.length < 4) return null;
  return PAN_ENTITY_MAP[pan[3]!.toUpperCase()] ?? "Other Registered Entity";
}

async function fetchLiveOrSandboxGsp(
  cleanGstin: string,
): Promise<{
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
  const res = await fetch(`${baseUrl}/commonapi/v1.3/search?action=TP&gstin=${cleanGstin}`, {
    method: "GET",
    headers: {
      "client-id": clientId,
      "client-secret": clientSecret,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`GSP GSTIN lookup failed with HTTP ${res.status}.`);
  }
  const body = (await res.json()) as Record<string, unknown>;
  const data = (body.data && typeof body.data === "object"
    ? body.data
    : body) as Record<string, unknown>;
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

export async function lookupGstin(
  scope: ReportScope,
  rawGstin: string,
  options: { forceRefresh?: boolean } = {},
): Promise<GstinLookupResult> {
  const clean = rawGstin.trim().toUpperCase().replace(/\s+/g, "");
  const check = validateGstin(clean);
  if (!check.valid) {
    return {
      gstin: clean,
      valid: false,
      error: check.reason ?? "Invalid GSTIN format or Mod-36 checksum.",
      stateCode: check.stateCode ?? null,
      stateName: check.stateCode ? GST_STATE_MAP.get(check.stateCode) ?? null : null,
      pan: check.pan ?? null,
      entityType: inferEntityTypeFromPan(check.pan ?? null),
      legalName: null,
      tradeName: null,
      status: "Invalid",
      taxpayerType: null,
      registrationDate: null,
      address: null,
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
    if (!options.forceRefresh) {
      const cachedRows = await tx.execute<{
        legal_name: string | null;
        trade_name: string | null;
        status: string;
        taxpayer_type: string | null;
        registration_date: string | null;
        address_json: { formatted?: string } | null;
        provider: "sandbox_gsp" | "mock" | "manual";
        is_mock: boolean;
        fetched_at: string;
      }>(sql`
        SELECT legal_name, trade_name, status, taxpayer_type, registration_date,
               address_json, provider, is_mock, fetched_at::text
        FROM gstin_lookup_cache
        WHERE company_id = ${scope.companyId}::uuid
          AND gstin = ${clean}
          AND fetched_at > NOW() - INTERVAL '24 hours'
        LIMIT 1
      `);
      const c = cachedRows[0];
      if (c) {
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
          registrationDate: c.registration_date,
          address: c.address_json?.formatted ?? null,
          provider: c.provider,
          isMock: Boolean(c.is_mock),
          cached: true,
          fetchedAt: c.fetched_at,
          requiresManualEntry: c.provider === "manual",
        };
      }
    }

    const hasGspCreds = Boolean(
      process.env.GSP_BASE_URL?.trim() &&
        process.env.GSP_CLIENT_ID?.trim() &&
        process.env.GSP_CLIENT_SECRET?.trim(),
    );

    let provider: "sandbox_gsp" | "mock" | "manual" = "manual";
    let isMock = false;
    let legalName: string | null = null;
    let tradeName: string | null = null;
    let status = "Checksum Verified (Offline)";
    let taxpayerType: string | null = "Regular";
    let registrationDate: string | null = null;
    let address: string | null = stateName ? `${stateName} (${stateCode}), India` : null;
    let rawPayload: Record<string, unknown> = { checksumValid: true, pan, stateCode };

    if (mode === "sandbox" || (mode === "auto" && hasGspCreds)) {
      const live = await fetchLiveOrSandboxGsp(clean);
      provider = "sandbox_gsp";
      legalName = live.legalName;
      tradeName = live.tradeName;
      status = live.status;
      taxpayerType = live.taxpayerType;
      registrationDate = live.registrationDate;
      address = live.address;
      rawPayload = live.raw;
    } else if (mode === "mock") {
      provider = "mock";
      isMock = true;
      legalName = `${entityType ?? "Enterprise"} (${pan})`;
      tradeName = `Sandbox GSTIN ${clean.slice(-4)}`;
      status = "Active (Sandbox Mock)";
      registrationDate = "2017-07-01";
      rawPayload = { isMock: true, note: "Synthetic preview generated locally; not live GSTN data." };
    }

    const nowIso = new Date().toISOString();
    await tx.execute(sql`
      INSERT INTO gstin_lookup_cache (
        company_id, gstin, legal_name, trade_name, status, taxpayer_type,
        state_code, state_name, pan, entity_type, registration_date,
        address_json, provider, is_mock, raw_payload, fetched_at, updated_at
      )
      VALUES (
        ${scope.companyId}::uuid, ${clean}, ${legalName}, ${tradeName}, ${status},
        ${taxpayerType}, ${stateCode}, ${stateName}, ${pan}, ${entityType},
        ${registrationDate}, ${JSON.stringify({ formatted: address })}::jsonb,
        ${provider}, ${isMock}, ${JSON.stringify(rawPayload)}::jsonb, NOW(), NOW()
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
        fetched_at = NOW(),
        updated_at = NOW()
    `);

    await tx.execute(sql`
      INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (
        ${scope.companyId}::uuid, ${scope.userId}, 'gstin_lookup',
        'gstin_lookup_cache', ${clean},
        ${JSON.stringify({ gstin: clean, provider, isMock, status })}::jsonb
      )
    `);

    return {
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
      registrationDate,
      address,
      provider,
      isMock,
      cached: false,
      fetchedAt: nowIso,
      requiresManualEntry: provider === "manual",
    };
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
      let status: BulkGstinVerifyReport["results"][number]["status"] = "verified";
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

      await tx.execute(sql`
        UPDATE account
        SET gstin_status = ${status},
            gstin_verified_at = NOW(),
            updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid AND id = ${p.id}::uuid
      `);

      results.push({ accountId: p.id, name: p.name, gstin: clean, status, message });
    }

    await tx.execute(sql`
      INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (
        ${scope.companyId}::uuid, ${scope.userId}, 'bulk_gstin_verify',
        'account', ${scope.companyId},
        ${JSON.stringify({ checkedCount: parties.length, validCount, issueCount: parties.length - validCount })}::jsonb
      )
    `);

    return {
      checkedCount: parties.length,
      validCount,
      issueCount: parties.length - validCount,
      results,
    };
  });
}
