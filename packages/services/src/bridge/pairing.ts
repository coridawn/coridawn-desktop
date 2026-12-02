import { eq } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { assertAuthorized } from "../security/rbac";
import {
  formatCrockfordPairCode,
  generateCrockfordPairCode,
  normalizeCrockfordPairCode,
  normalizeEd25519PublicKey,
  sha256Hex,
} from "./crypto";

type DbSql = ReturnType<typeof createSql>;

export interface CreatePairSessionInput {
  companyId: string;
  userId: string;
  companyName: string;
  role: string;
  ttlMinutes?: number;
  sql?: DbSql;
}

export interface CreatePairSessionResult {
  sessionId: string;
  code: string;
  formattedCode: string;
  codeHint: string;
  expiresAt: string;
}

function maskCompanyLabel(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 4) return "****";
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

/** Issues an 8-character Crockford Base32 pairing code scoped to the active company. */
export async function createBridgePairSession(
  input: CreatePairSessionInput,
): Promise<CreatePairSessionResult> {
  assertAuthorized(input.role, "settings:manage");

  const sql = input.sql ?? createSql();
  const code = generateCrockfordPairCode(8);
  const codeLookup = sha256Hex(code);
  const codeHint = `${code.slice(0, 4)}****`;
  const maskedCompanyLabel = maskCompanyLabel(input.companyName);
  const ttlMs = Math.max(60, (input.ttlMinutes ?? 10) * 60) * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  const inserted = await withTenantTx(
    sql,
    input.companyId,
    input.userId,
    async (tx) => {
      const [row] = await tx
        .insert(schema.bridgePairSession)
        .values({
          companyId: input.companyId,
          userId: input.userId,
          codeLookup,
          codeHint,
          maskedCompanyLabel,
          status: "pending",
          expiresAt,
        })
        .returning({ id: schema.bridgePairSession.id });

      await tx.insert(schema.bridgeEventLog).values({
        companyId: input.companyId,
        eventType: "pair_created",
        severity: "info",
        detail: { codeHint, expiresAt: expiresAt.toISOString() },
      });

      return row!;
    },
  );

  return {
    sessionId: inserted.id,
    code,
    formattedCode: formatCrockfordPairCode(code),
    codeHint,
    expiresAt: expiresAt.toISOString(),
  };
}

export interface ClaimPairSessionInput {
  code: string;
  deviceName: string;
  os: string;
  arch?: string;
  agentVersion?: string;
  publicKey: string;
  tallyPort?: number;
  clientIp?: string;
  sql?: DbSql;
}

export type ClaimPairSessionResult =
  | {
      ok: true;
      deviceId: string;
      companyId: string;
      companyHandle: string | null;
      bridgeSettingsPath: string;
      maskedCompanyLabel: string;
      pollIntervalSeconds: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
      retryAfterSeconds?: number;
    };

/** Claims a Crockford Base32 pairing code via the SECURITY DEFINER RPC and registers the device public key. */
export async function claimBridgePairSession(
  input: ClaimPairSessionInput,
): Promise<ClaimPairSessionResult> {
  const normalizedCode = normalizeCrockfordPairCode(input.code);
  if (!normalizedCode) {
    return {
      ok: false,
      status: 400,
      error: "Pairing code must be a valid 8-character Crockford Base32 token.",
    };
  }

  const normalizedKey = normalizeEd25519PublicKey(input.publicKey);
  if (!normalizedKey) {
    return {
      ok: false,
      status: 400,
      error: "Invalid Ed25519 public key encoding.",
    };
  }

  const sql = input.sql ?? createSql();
  const codeLookup = sha256Hex(normalizedCode);
  const ipHash = sha256Hex(input.clientIp?.trim() || "unknown");
  const deviceName = input.deviceName.trim().slice(0, 120) || "Windows PC";
  const os = input.os.trim().slice(0, 32) || "windows";
  const arch = (input.arch?.trim() || "amd64").slice(0, 32);
  const agentVersion = (input.agentVersion?.trim() || "2.0.0").slice(0, 32);
  const tallyPort = Math.min(65535, Math.max(1, input.tallyPort ?? 9000));

  try {
    const rows = await sql<
      {
        result_code: string;
        device_id: string | null;
        company_id: string | null;
        user_id: string | null;
        masked_company_label: string | null;
        retry_after_seconds: number | null;
      }[]
    >`
      SELECT result_code, device_id, company_id, user_id, masked_company_label, retry_after_seconds
      FROM public.claim_bridge_v2_pair_session(
        ${codeLookup},
        ${ipHash},
        ${deviceName},
        ${os},
        ${arch},
        ${agentVersion},
        ${normalizedKey.spkiBase64},
        ${normalizedKey.fingerprint},
        ${tallyPort}
      )
    `;

    const row = rows[0];
    if (!row) {
      return { ok: false, status: 500, error: "Pairing claim failed." };
    }
    if (row.result_code === "rate_limited") {
      return {
        ok: false,
        status: 429,
        error: "Too many pairing attempts. Please retry later.",
        retryAfterSeconds: row.retry_after_seconds ?? 60,
      };
    }
    if (row.result_code === "not_found" || row.result_code === "already_used") {
      return {
        ok: false,
        status: 400,
        error: "Pairing code is invalid, expired, or already used.",
      };
    }
    if (row.result_code === "expired") {
      return {
        ok: false,
        status: 410,
        error: "Pairing code has expired. Generate a new code in Settings.",
      };
    }
    if (row.result_code !== "ok" || !row.device_id || !row.company_id) {
      return { ok: false, status: 500, error: "Unexpected claim state." };
    }

    let companyHandle: string | null = null;
    if (row.user_id) {
      const companyRows = await withTenantTx(
        sql,
        row.company_id,
        row.user_id,
        async (tx) =>
          tx
            .select({ handle: schema.company.handle })
            .from(schema.company)
            .where(eq(schema.company.id, row.company_id!))
            .limit(1),
      );
      companyHandle = companyRows[0]?.handle ?? null;
    }

    return {
      ok: true,
      deviceId: row.device_id,
      companyId: row.company_id,
      companyHandle,
      bridgeSettingsPath: companyHandle
        ? `/c/${companyHandle}/settings/bridge`
        : "/settings/bridge",
      maskedCompanyLabel: row.masked_company_label ?? "****",
      pollIntervalSeconds: 60,
    };
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      return {
        ok: false,
        status: 409,
        error: "Device public key is already registered.",
      };
    }
    throw err;
  }
}
