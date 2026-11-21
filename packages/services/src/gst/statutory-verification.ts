import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { sql } from "drizzle-orm";
import {
  createSql,
  getActiveClockNow,
  recordAuditLogInTx,
  withTenantTx,
} from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { GST_STATE_MAP, validateGstin } from "@indisoftpro/tax";
import {
  SandboxApiError,
  SandboxClient,
  getIndianFinancialYearLabel,
  inferPanCategoryFromChar,
  shouldUseLiveSandbox,
  type SandboxBankAccountVerifyResult,
  type SandboxGstrTrackResult,
  type SandboxIfscResult,
  type SandboxPanVerifyResult,
} from "./sandbox-client";

const client = createSql();

export type StatutoryEntityType =
  "gstin" | "gstr_track" | "pan" | "udyam" | "ifsc" | "bank_account";

const TTL_MS: Record<StatutoryEntityType, number> = {
  gstin: 7 * 24 * 60 * 60 * 1000,
  gstr_track: 7 * 24 * 60 * 60 * 1000,
  pan: 7 * 24 * 60 * 60 * 1000,
  udyam: 7 * 24 * 60 * 60 * 1000,
  ifsc: 30 * 24 * 60 * 60 * 1000,
  bank_account: 30 * 24 * 60 * 60 * 1000,
};

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UDYAM_REGEX = /^UDYAM-([A-Z]{2})-(\d{2})-(\d{7})$/;

const UDYAM_STATE_PREFIXES = new Set([
  "AN",
  "AP",
  "AR",
  "AS",
  "BR",
  "CH",
  "CG",
  "DD",
  "DL",
  "DN",
  "GA",
  "GJ",
  "HP",
  "HR",
  "JH",
  "JK",
  "KA",
  "KL",
  "LA",
  "LD",
  "MH",
  "ML",
  "MN",
  "MP",
  "MZ",
  "NL",
  "OD",
  "OR",
  "PB",
  "PY",
  "RJ",
  "SK",
  "TN",
  "TR",
  "TS",
  "TG",
  "UK",
  "UP",
  "WB",
]);

const IFSC_BANK_NAMES: Record<
  string,
  { bank: string; branch: string; city: string; state: string }
> = {
  HDFC: {
    bank: "HDFC Bank",
    branch: "Fort Mumbai Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  ICIC: {
    bank: "ICICI Bank",
    branch: "Nariman Point Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  SBIN: {
    bank: "State Bank of India",
    branch: "Main Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  AXIS: {
    bank: "Axis Bank",
    branch: "Corporate Office Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  KKBK: {
    bank: "Kotak Mahindra Bank",
    branch: "BKC Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  UTIB: {
    bank: "Axis Bank",
    branch: "Treasury Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  PUNB: {
    bank: "Punjab National Bank",
    branch: "Sansad Marg",
    city: "New Delhi",
    state: "Delhi",
  },
  BARB: {
    bank: "Bank of Baroda",
    branch: "Mandvi Main",
    city: "Vadodara",
    state: "Gujarat",
  },
  CNRB: {
    bank: "Canara Bank",
    branch: "Town Hall Branch",
    city: "Bengaluru",
    state: "Karnataka",
  },
  IDFB: {
    bank: "IDFC FIRST Bank",
    branch: "Naman Chambers BKC",
    city: "Mumbai",
    state: "Maharashtra",
  },
  YESB: {
    bank: "Yes Bank",
    branch: "Worli Branch",
    city: "Mumbai",
    state: "Maharashtra",
  },
  INDB: {
    bank: "IndusInd Bank",
    branch: "Opera House",
    city: "Mumbai",
    state: "Maharashtra",
  },
};

function deriveSecretKey(): Buffer {
  const raw =
    process.env.INDISOFTPRO_SECRET_KEY ||
    process.env.BETTER_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "indisoftpro-local-dev-secret-key-do-not-use-in-prod";
  return createHash("sha256").update(raw).digest();
}

export function encryptTenantSecret(plain: string): string {
  const trimmed = plain.trim();
  if (!trimmed) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveSecretKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptTenantSecret(
  encoded: string | null | undefined,
): string {
  if (!encoded) return "";
  if (!encoded.startsWith("v1:")) return encoded;
  const parts = encoded.split(":");
  if (parts.length !== 4) return "";
  try {
    const [, ivHex, tagHex, dataHex] = parts;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveSecretKey(),
      Buffer.from(ivHex!, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex!, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex!, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

type CacheRow = {
  status: string;
  provider: string;
  is_mock: boolean;
  normalized_payload: Record<string, unknown>;
  verified_at: string | Date;
};

async function readVerificationCache<T extends Record<string, unknown>>(
  scope: ReportScope,
  entityType: StatutoryEntityType,
  identifier: string,
): Promise<{
  payload: T;
  provider: string;
  isMock: boolean;
  verifiedAt: string;
} | null> {
  const rows = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const res = await tx.execute<CacheRow>(sql`
      SELECT status, provider, is_mock, normalized_payload, verified_at
      FROM statutory_verification_cache
      WHERE company_id = ${scope.companyId}::uuid
        AND entity_type = ${entityType}
        AND identifier = ${identifier}
      LIMIT 1
    `);
      return res as CacheRow[];
    },
  );
  const row = rows[0];
  if (!row) return null;
  const verifiedAtMs = new Date(row.verified_at).getTime();
  if (
    !Number.isFinite(verifiedAtMs) ||
    Date.now() - verifiedAtMs > TTL_MS[entityType]
  ) {
    return null;
  }
  return {
    payload: (row.normalized_payload ?? {}) as T,
    provider: row.provider,
    isMock: Boolean(row.is_mock),
    verifiedAt: new Date(row.verified_at).toISOString(),
  };
}

async function writeVerificationCache(
  scope: ReportScope,
  input: {
    entityType: StatutoryEntityType;
    identifier: string;
    status: string;
    provider: "sandbox" | "mock" | "manual";
    isMock: boolean;
    normalizedPayload: Record<string, unknown>;
    rawResponse?: Record<string, unknown> | null;
    auditTargetId?: string;
    auditMeta?: Record<string, unknown>;
  },
): Promise<string> {
  const nowIso = new Date().toISOString();
  await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const verifiedNowIso = getActiveClockNow().toISOString();
    await tx.execute(sql`
      INSERT INTO statutory_verification_cache (
        company_id, entity_type, identifier, status, provider, is_mock,
        normalized_payload, raw_response, verified_at, updated_at
      )
      VALUES (
        ${scope.companyId}::uuid, ${input.entityType}, ${input.identifier},
        ${input.status}, ${input.provider}, ${input.isMock},
        ${JSON.stringify(input.normalizedPayload)}::jsonb,
        ${input.rawResponse ? JSON.stringify(input.rawResponse) : null}::jsonb,
        ${verifiedNowIso}::timestamptz, ${verifiedNowIso}::timestamptz
      )
      ON CONFLICT ("company_id", "entity_type", "identifier") DO UPDATE SET
        status = EXCLUDED.status,
        provider = EXCLUDED.provider,
        is_mock = EXCLUDED.is_mock,
        normalized_payload = EXCLUDED.normalized_payload,
        raw_response = COALESCE(EXCLUDED.raw_response, statutory_verification_cache.raw_response),
        verified_at = ${verifiedNowIso}::timestamptz,
        updated_at = ${verifiedNowIso}::timestamptz
    `);

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "statutory.verify",
      entityType: `statutory:${input.entityType}`,
      entityId: input.auditTargetId ?? input.identifier,
      changes: {
        identifier: input.identifier,
        status: input.status,
        provider: input.provider,
        isMock: input.isMock,
        ...(input.auditMeta ?? {}),
      },
    });
  });
  return nowIso;
}

function normalizeTokenName(value: string): string {
  return value
    .toUpperCase()
    .replace(
      /\b(PVT|PRIVATE|LTD|LIMITED|LLP|M\/S|MS|SHRI|SMT|CO|COMPANY)\b/g,
      "",
    )
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function scoreBeneficiaryNameMatch(
  expectedName: string | null | undefined,
  bankName: string | null | undefined,
): {
  matched: boolean;
  score: number;
  verdict: "exact" | "close" | "mismatch" | "unknown";
} {
  if (!expectedName?.trim() || !bankName?.trim()) {
    return { matched: false, score: 0, verdict: "unknown" };
  }
  const a = normalizeTokenName(expectedName);
  const b = normalizeTokenName(bankName);
  if (!a || !b) return { matched: false, score: 0, verdict: "unknown" };
  if (a === b) return { matched: true, score: 100, verdict: "exact" };

  const tokensA = new Set(a.split(" "));
  const tokensB = new Set(b.split(" "));
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap += 1;
  }
  const denom = Math.max(tokensA.size, tokensB.size);
  const score = Math.round((overlap / denom) * 100);
  if (score >= 60) {
    return { matched: true, score, verdict: "close" };
  }
  return { matched: false, score, verdict: "mismatch" };
}

export interface GstrComplianceVerification {
  gstin: string;
  financialYear: string;
  filingFrequency: "Monthly" | "Quarterly (QRMP)" | "Unknown";
  latestGstr1Period: string | null;
  latestGstr1FiledAt: string | null;
  latestGstr3bPeriod: string | null;
  latestGstr3bFiledAt: string | null;
  itcRiskStatus: "itc_safe" | "itc_at_risk" | "unknown";
  itcRiskReason: string;
  filings: SandboxGstrTrackResult["filings"];
  provider: "sandbox" | "mock" | "manual";
  isMock: boolean;
  cached: boolean;
  verifiedAt: string;
}

export async function trackVendorGstrCompliance(
  scope: ReportScope,
  rawGstin: string,
  options?: {
    financialYear?: string;
    forceRefresh?: boolean;
    accountId?: string;
    fetchFn?: typeof fetch;
  },
): Promise<GstrComplianceVerification> {
  const gstin = rawGstin.trim().toUpperCase();
  const check = validateGstin(gstin);
  if (!check.valid) {
    throw new Error(check.reason ?? "Invalid 15-character GSTIN.");
  }

  const financialYear = options?.financialYear ?? getIndianFinancialYearLabel();
  const cacheId = `${gstin}:${financialYear}`;

  if (!options?.forceRefresh) {
    const cached = await readVerificationCache<
      Omit<GstrComplianceVerification, "cached">
    >(scope, "gstr_track", cacheId);
    if (cached) {
      return {
        ...cached.payload,
        cached: true,
        verifiedAt: cached.verifiedAt,
      };
    }
  }

  let live: SandboxGstrTrackResult;
  let provider: "sandbox" | "mock" | "manual" = "mock";
  let isMock = true;

  if (shouldUseLiveSandbox({ hasCustomFetch: Boolean(options?.fetchFn) })) {
    const sandbox = new SandboxClient({ fetchFn: options?.fetchFn });
    live = await sandbox.trackGstrFiling(gstin, financialYear);
    provider = "sandbox";
    isMock = false;
  } else {
    // Deterministic offline/mock track: ending digits 9 or test GSTIN starting 29ZZZ simulate risk; others safe.
    const simulatePending = gstin.endsWith("Z9") || gstin.includes("RISK");
    live = {
      gstin,
      financialYear,
      filingFrequency: "Monthly",
      latestGstr1Period: simulatePending ? null : "102026",
      latestGstr1FiledAt: simulatePending ? null : "11/11/2026",
      latestGstr3bPeriod: simulatePending ? null : "102026",
      latestGstr3bFiledAt: simulatePending ? null : "20/11/2026",
      itcRiskStatus: simulatePending ? "itc_at_risk" : "itc_safe",
      itcRiskReason: simulatePending
        ? "ITC at Risk (GSTR-1 Pending): offline check flagged pending GSTR-1 return under Sec. 16(2)(aa)."
        : "GSTR-1 filed for latest tax period (offline sandbox simulation); ITC eligible under Sec. 16(2)(aa).",
      filings: simulatePending
        ? [
            {
              returnType: "GSTR1",
              financialYear,
              taxPeriod: "102026",
              dateOfFiling: null,
              status: "Not Filed",
              modeOfFiling: null,
              arn: null,
            },
          ]
        : [
            {
              returnType: "GSTR1",
              financialYear,
              taxPeriod: "102026",
              dateOfFiling: "11/11/2026",
              status: "Filed",
              modeOfFiling: "DSC",
              arn: `AA${gstin.slice(0, 2)}10260000123`,
            },
            {
              returnType: "GSTR3B",
              financialYear,
              taxPeriod: "102026",
              dateOfFiling: "20/11/2026",
              status: "Filed",
              modeOfFiling: "EVC",
              arn: `AA${gstin.slice(0, 2)}10260000456`,
            },
          ],
      raw: {},
    };
  }

  const normalized: Omit<GstrComplianceVerification, "cached" | "verifiedAt"> =
    {
      gstin: live.gstin,
      financialYear: live.financialYear,
      filingFrequency: live.filingFrequency,
      latestGstr1Period: live.latestGstr1Period,
      latestGstr1FiledAt: live.latestGstr1FiledAt,
      latestGstr3bPeriod: live.latestGstr3bPeriod,
      latestGstr3bFiledAt: live.latestGstr3bFiledAt,
      itcRiskStatus: live.itcRiskStatus,
      itcRiskReason: live.itcRiskReason,
      filings: live.filings.slice(0, 12),
      provider,
      isMock,
    };

  const verifiedAt = await writeVerificationCache(scope, {
    entityType: "gstr_track",
    identifier: cacheId,
    status: live.itcRiskStatus,
    provider,
    isMock,
    normalizedPayload: normalized as unknown as Record<string, unknown>,
    rawResponse: isMock ? null : live.raw,
    auditTargetId: options?.accountId ?? gstin,
  });

  if (options?.accountId) {
    await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
      tx.execute(sql`
        UPDATE account
        SET gst_return_status = ${JSON.stringify({ ...normalized, verifiedAt })}::jsonb,
            updated_at = NOW()
        WHERE id = ${options.accountId}::uuid
          AND company_id = ${scope.companyId}::uuid
      `),
    );
  }

  return {
    ...normalized,
    cached: false,
    verifiedAt,
  };
}

export interface PanVerificationResult {
  pan: string;
  validFormat: boolean;
  category: string;
  status: string;
  aadhaarSeedingStatus: "Y" | "N" | "NA" | "Unknown";
  isInoperative: boolean;
  nameAsPerPanMatch: boolean | null;
  dateOfBirthMatch: boolean | null;
  tdsSectionSuggestion: "194C_1%" | "194C_2%" | "206AA_20%";
  recommendedTdsCode: "194C_IND" | "194C_CO" | "206AA";
  tdsWarning: string | null;
  provider: "sandbox" | "mock" | "manual";
  isMock: boolean;
  cached: boolean;
  verifiedAt: string;
}

export async function verifyPartyPan(
  scope: ReportScope,
  input: {
    pan: string;
    nameAsPerPan?: string;
    dateOfBirth?: string;
    accountId?: string;
    forceRefresh?: boolean;
    fetchFn?: typeof fetch;
  },
): Promise<PanVerificationResult> {
  const pan = input.pan.trim().toUpperCase();
  if (!PAN_REGEX.test(pan)) {
    throw new Error("PAN must match 10-character format AAAAA9999A.");
  }

  if (!input.forceRefresh) {
    const cached = await readVerificationCache<
      Omit<PanVerificationResult, "cached">
    >(scope, "pan", pan);
    if (cached) {
      return {
        ...cached.payload,
        cached: true,
        verifiedAt: cached.verifiedAt,
      };
    }
  }

  let live: SandboxPanVerifyResult | null = null;
  let provider: "sandbox" | "mock" | "manual" = "mock";
  let isMock = true;

  if (shouldUseLiveSandbox({ hasCustomFetch: Boolean(input.fetchFn) })) {
    const sandbox = new SandboxClient({ fetchFn: input.fetchFn });
    live = await sandbox.verifyPan({
      pan,
      nameAsPerPan: input.nameAsPerPan,
      dateOfBirth: input.dateOfBirth,
    });
    provider = "sandbox";
    isMock = false;
  } else {
    const category = inferPanCategoryFromChar(pan[3]);
    const isIndividual = pan[3] === "P";
    const isHuf = pan[3] === "H";
    // Allow deterministic test trigger for Sec 206AA inoperative PAN (ending 0X / X0)
    const simulateInoperative = isIndividual && pan.endsWith("0N");
    const aadhaarSeedingStatus: "Y" | "N" | "NA" = isIndividual
      ? simulateInoperative
        ? "N"
        : "Y"
      : "NA";
    const isInoperative = isIndividual && aadhaarSeedingStatus === "N";
    const tdsSectionSuggestion: "194C_1%" | "194C_2%" | "206AA_20%" =
      isInoperative
        ? "206AA_20%"
        : isIndividual || isHuf
          ? "194C_1%"
          : "194C_2%";

    live = {
      pan,
      category,
      status: isInoperative ? "inoperative" : "valid",
      nameAsPerPanMatch: input.nameAsPerPan ? true : null,
      dateOfBirthMatch: null,
      aadhaarSeedingStatus,
      tdsSectionSuggestion,
      isInoperative,
      raw: {},
    };
  }

  const recommendedTdsCode: "194C_IND" | "194C_CO" | "206AA" =
    live.isInoperative
      ? "206AA"
      : live.tdsSectionSuggestion === "194C_1%"
        ? "194C_IND"
        : "194C_CO";

  const tdsWarning = live.isInoperative
    ? "PAN is Inoperative (Aadhaar not linked). Deduct higher TDS @ 20% u/s 206AA of Income Tax Act."
    : live.aadhaarSeedingStatus === "N"
      ? "Aadhaar seeding status is N — confirm PAN operability before releasing payment."
      : null;

  const normalized: Omit<PanVerificationResult, "cached" | "verifiedAt"> = {
    pan: live.pan,
    validFormat: true,
    category: live.category,
    status: live.status,
    aadhaarSeedingStatus: live.aadhaarSeedingStatus,
    isInoperative: live.isInoperative,
    nameAsPerPanMatch: live.nameAsPerPanMatch,
    dateOfBirthMatch: live.dateOfBirthMatch,
    tdsSectionSuggestion: live.tdsSectionSuggestion,
    recommendedTdsCode,
    tdsWarning,
    provider,
    isMock,
  };

  const verifiedAt = await writeVerificationCache(scope, {
    entityType: "pan",
    identifier: pan,
    status: live.isInoperative ? "inoperative" : live.status,
    provider,
    isMock,
    normalizedPayload: normalized as unknown as Record<string, unknown>,
    rawResponse: isMock ? null : live.raw,
    auditTargetId: input.accountId ?? pan,
  });

  if (input.accountId) {
    await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
      tx.execute(sql`
        UPDATE account
        SET pan = ${pan},
            pan_verified_at = NOW(),
            pan_status = ${live.isInoperative ? "inoperative" : live.status},
            aadhaar_seeding_status = ${live.aadhaarSeedingStatus},
            entity_status = COALESCE(NULLIF(entity_status, ''), ${live.category}),
            default_tds_section = CASE
              WHEN ${live.isInoperative} THEN '206AA'
              WHEN default_tds_section IS NULL OR default_tds_section = '' THEN ${recommendedTdsCode}
              ELSE default_tds_section
            END,
            updated_at = NOW()
        WHERE id = ${input.accountId}::uuid
          AND company_id = ${scope.companyId}::uuid
      `),
    );
  }

  return {
    ...normalized,
    cached: false,
    verifiedAt,
  };
}

export interface UdyamVerificationResult {
  udyamNumber: string;
  validFormat: boolean;
  stateCode: string;
  districtCode: string;
  category: "micro" | "small" | "medium";
  sec43BhApplies: boolean;
  sec43BhLimitDays: 15 | 45 | null;
  note: string;
  provider: "sandbox" | "mock" | "manual";
  isMock: boolean;
  cached: boolean;
  verifiedAt: string;
}

export async function verifyPartyUdyam(
  scope: ReportScope,
  input: {
    udyamNumber: string;
    claimedCategory?: "micro" | "small" | "medium" | null;
    accountId?: string;
    entityLockerSessionId?: string;
    forceRefresh?: boolean;
    fetchFn?: typeof fetch;
  },
): Promise<UdyamVerificationResult> {
  const clean = input.udyamNumber.trim().toUpperCase();
  const match = UDYAM_REGEX.exec(clean);
  if (!match) {
    throw new Error("Udyam number must match format UDYAM-XX-00-0000000.");
  }
  const stateCode = match[1]!;
  const districtCode = match[2]!;
  if (!UDYAM_STATE_PREFIXES.has(stateCode)) {
    throw new Error(`Invalid Udyam state code '${stateCode}'.`);
  }

  if (!input.forceRefresh && !input.entityLockerSessionId) {
    const cached = await readVerificationCache<
      Omit<UdyamVerificationResult, "cached">
    >(scope, "udyam", clean);
    if (cached) {
      return {
        ...cached.payload,
        cached: true,
        verifiedAt: cached.verifiedAt,
      };
    }
  }

  let category: "micro" | "small" | "medium" = input.claimedCategory ?? "micro";
  let provider: "sandbox" | "mock" | "manual" = "manual";
  let isMock = true;
  let rawResponse: Record<string, unknown> | null = null;

  if (
    input.entityLockerSessionId &&
    shouldUseLiveSandbox({ hasCustomFetch: Boolean(input.fetchFn) })
  ) {
    const sandbox = new SandboxClient({ fetchFn: input.fetchFn });
    const doc = await sandbox.fetchEntityLockerUdyamDocument(
      input.entityLockerSessionId,
    );
    if (doc.enterpriseType) {
      category = doc.enterpriseType.toLowerCase() as
        "micro" | "small" | "medium";
    }
    provider = "sandbox";
    isMock = false;
    rawResponse = doc.raw;
  }

  const sec43BhApplies = category === "micro" || category === "small";
  const note = sec43BhApplies
    ? `Sec. 43B(h) applies (${category.toUpperCase()} enterprise): pay within 15 days (45 days with written agreement) to retain Income Tax expense deduction.`
    : "Medium enterprises are excluded from Sec. 43B(h) 15/45-day deduction disallowance.";

  const normalized: Omit<UdyamVerificationResult, "cached" | "verifiedAt"> = {
    udyamNumber: clean,
    validFormat: true,
    stateCode,
    districtCode,
    category,
    sec43BhApplies,
    sec43BhLimitDays: sec43BhApplies ? 45 : null,
    note,
    provider,
    isMock,
  };

  const verifiedAt = await writeVerificationCache(scope, {
    entityType: "udyam",
    identifier: clean,
    status: sec43BhApplies ? "msme_43bh_applicable" : "msme_medium",
    provider,
    isMock,
    normalizedPayload: normalized as unknown as Record<string, unknown>,
    rawResponse,
    auditTargetId: input.accountId ?? clean,
  });

  if (input.accountId) {
    await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
      tx.execute(sql`
        UPDATE account
        SET msme_number = ${clean},
            msme_category = ${category},
            msme_verified_at = NOW(),
            updated_at = NOW()
        WHERE id = ${input.accountId}::uuid
          AND company_id = ${scope.companyId}::uuid
      `),
    );
  }

  return {
    ...normalized,
    cached: false,
    verifiedAt,
  };
}

export interface IfscLookupResult {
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
  provider: "sandbox" | "mock" | "manual";
  isMock: boolean;
  cached: boolean;
  verifiedAt: string;
}

export async function lookupBankIfsc(
  scope: ReportScope,
  rawIfsc: string,
  options?: { forceRefresh?: boolean; fetchFn?: typeof fetch },
): Promise<IfscLookupResult> {
  const ifsc = rawIfsc.trim().toUpperCase();
  if (!IFSC_REGEX.test(ifsc)) {
    throw new Error("IFSC must match 11-character format AAAA0BBBBBB.");
  }

  if (!options?.forceRefresh) {
    const cached = await readVerificationCache<
      Omit<IfscLookupResult, "cached">
    >(scope, "ifsc", ifsc);
    if (cached) {
      return {
        ...cached.payload,
        cached: true,
        verifiedAt: cached.verifiedAt,
      };
    }
  }

  let live: SandboxIfscResult;
  let provider: "sandbox" | "mock" | "manual" = "mock";
  let isMock = true;

  if (shouldUseLiveSandbox({ hasCustomFetch: Boolean(options?.fetchFn) })) {
    const sandbox = new SandboxClient({ fetchFn: options?.fetchFn });
    live = await sandbox.lookupIfsc(ifsc);
    provider = "sandbox";
    isMock = false;
  } else {
    const prefix = ifsc.slice(0, 4);
    const preset = IFSC_BANK_NAMES[prefix];
    live = {
      ifsc,
      bank: preset?.bank ?? `${prefix} Bank`,
      branch: preset?.branch ?? `Branch ${ifsc.slice(5)}`,
      address: preset
        ? `${preset.branch}, ${preset.city}, ${preset.state}`
        : "India",
      city: preset?.city ?? "Mumbai",
      district: preset?.city ?? "Mumbai",
      state: preset?.state ?? "Maharashtra",
      micr: "400240001",
      neft: true,
      rtgs: true,
      imps: true,
      upi: true,
      raw: {},
    };
  }

  const normalized: Omit<IfscLookupResult, "cached" | "verifiedAt"> = {
    ifsc: live.ifsc,
    bank: live.bank,
    branch: live.branch,
    address: live.address,
    city: live.city,
    district: live.district,
    state: live.state,
    micr: live.micr,
    neft: live.neft,
    rtgs: live.rtgs,
    imps: live.imps,
    upi: live.upi,
    provider,
    isMock,
  };

  const verifiedAt = await writeVerificationCache(scope, {
    entityType: "ifsc",
    identifier: ifsc,
    status: "valid",
    provider,
    isMock,
    normalizedPayload: normalized as unknown as Record<string, unknown>,
    rawResponse: isMock ? null : live.raw,
    auditTargetId: ifsc,
  });

  return {
    ...normalized,
    cached: false,
    verifiedAt,
  };
}

export interface BankAccountVerificationResult {
  ifsc: string;
  accountNumberLast4: string;
  accountExists: boolean;
  nameAtBank: string | null;
  nameMatch: {
    matched: boolean;
    score: number;
    verdict: "exact" | "close" | "mismatch" | "unknown";
  };
  mode: "penniless" | "pennydrop";
  utr: string | null;
  provider: "sandbox" | "mock" | "manual";
  isMock: boolean;
  cached: boolean;
  verifiedAt: string;
}

export async function verifyBeneficiaryBankAccount(
  scope: ReportScope,
  input: {
    ifsc: string;
    accountNumber: string;
    expectedName?: string;
    mobile?: string;
    accountId?: string;
    mode?: "penniless" | "pennydrop";
    forceRefresh?: boolean;
    fetchFn?: typeof fetch;
  },
): Promise<BankAccountVerificationResult> {
  const ifsc = input.ifsc.trim().toUpperCase();
  const accountNumber = input.accountNumber.replace(/\s+/g, "");
  if (!IFSC_REGEX.test(ifsc)) {
    throw new Error("IFSC must match 11-character format AAAA0BBBBBB.");
  }
  if (!/^\d{6,20}$/.test(accountNumber)) {
    throw new Error("Bank account number must be 6 to 20 digits.");
  }

  const digest = createHash("sha256")
    .update(`${ifsc}:${accountNumber}`)
    .digest("hex")
    .slice(0, 16);
  const last4 = accountNumber.slice(-4);
  const identifier = `${ifsc}:****${last4}:${digest}`;

  if (!input.forceRefresh) {
    const cached = await readVerificationCache<
      Omit<BankAccountVerificationResult, "cached">
    >(scope, "bank_account", identifier);
    if (cached) {
      const refreshedMatch = input.expectedName
        ? scoreBeneficiaryNameMatch(
            input.expectedName,
            cached.payload.nameAtBank,
          )
        : cached.payload.nameMatch;
      return {
        ...cached.payload,
        nameMatch: refreshedMatch,
        cached: true,
        verifiedAt: cached.verifiedAt,
      };
    }
  }

  let live: SandboxBankAccountVerifyResult | null = null;
  let provider: "sandbox" | "mock" | "manual" = "mock";
  let isMock = true;

  if (shouldUseLiveSandbox({ hasCustomFetch: Boolean(input.fetchFn) })) {
    const sandbox = new SandboxClient({ fetchFn: input.fetchFn });
    live = await sandbox.verifyBankAccount({
      ifsc,
      accountNumber,
      name: input.expectedName,
      mobile: input.mobile,
      mode: input.mode ?? "penniless",
    });
    provider = "sandbox";
    isMock = false;
  } else {
    const exists = !accountNumber.endsWith("0000");
    live = {
      ifsc,
      accountNumberLast4: last4,
      accountExists: exists,
      nameAtBank: exists
        ? (
            input.expectedName?.trim() || "VERIFIED ACCOUNT HOLDER"
          ).toUpperCase()
        : null,
      utr: null,
      mode: input.mode ?? "penniless",
      raw: {},
    };
  }

  const nameMatch = scoreBeneficiaryNameMatch(
    input.expectedName,
    live.nameAtBank,
  );
  const normalized: Omit<
    BankAccountVerificationResult,
    "cached" | "verifiedAt"
  > = {
    ifsc,
    accountNumberLast4: last4,
    accountExists: live.accountExists,
    nameAtBank: live.nameAtBank,
    nameMatch,
    mode: live.mode,
    utr: live.utr,
    provider,
    isMock,
  };

  const verifiedAt = await writeVerificationCache(scope, {
    entityType: "bank_account",
    identifier,
    status: live.accountExists ? "verified" : "not_found",
    provider,
    isMock,
    normalizedPayload: normalized as unknown as Record<string, unknown>,
    rawResponse: isMock ? null : live.raw,
    auditTargetId: input.accountId ?? identifier,
  });

  if (input.accountId && live.accountExists) {
    await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
      tx.execute(sql`
        UPDATE account
        SET bank_ifsc = ${ifsc},
            bank_account_verified_at = NOW(),
            bank_beneficiary_name = ${live.nameAtBank},
            updated_at = NOW()
        WHERE id = ${input.accountId}::uuid
          AND company_id = ${scope.companyId}::uuid
      `),
    );
  }

  return {
    ...normalized,
    cached: false,
    verifiedAt,
  };
}

export interface VendorComplianceBatchResult {
  totalScanned: number;
  refreshed: number;
  itcSafe: number;
  itcAtRisk: number;
  errors: Array<{ partyId: string; partyName: string; message: string }>;
}

export async function refreshVendorComplianceBatch(
  scope: ReportScope,
  options?: { limit?: number; forceRefresh?: boolean; fetchFn?: typeof fetch },
): Promise<VendorComplianceBatchResult> {
  const limit = Math.min(Math.max(options?.limit ?? 20, 1), 50);
  const vendors = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const res = await tx.execute<{
        id: string;
        name: string;
        gstin: string;
      }>(sql`
      SELECT id, name, gstin
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND is_party = true
        AND is_archived = false
        AND gstin IS NOT NULL
        AND length(trim(gstin)) = 15
      ORDER BY updated_at DESC
      LIMIT ${limit}
    `);
      return res as { id: string; name: string; gstin: string }[];
    },
  );

  let refreshed = 0;
  let itcSafe = 0;
  let itcAtRisk = 0;
  const errors: VendorComplianceBatchResult["errors"] = [];

  for (const v of vendors) {
    try {
      const track = await trackVendorGstrCompliance(scope, v.gstin, {
        accountId: v.id,
        forceRefresh: options?.forceRefresh,
        fetchFn: options?.fetchFn,
      });
      refreshed += 1;
      if (track.itcRiskStatus === "itc_safe") itcSafe += 1;
      else if (track.itcRiskStatus === "itc_at_risk") itcAtRisk += 1;
    } catch (err) {
      errors.push({
        partyId: v.id,
        partyName: v.name,
        message:
          err instanceof SandboxApiError || err instanceof Error
            ? err.message
            : "Verification failed",
      });
    }
  }

  return {
    totalScanned: vendors.length,
    refreshed,
    itcSafe,
    itcAtRisk,
    errors,
  };
}

export { getIndianFinancialYearLabel, GST_STATE_MAP };
