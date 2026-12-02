import { and, eq, lte, sql as drizzleSql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { buildCanonicalBridgePayload, verifyEd25519Payload } from "./crypto";

type DbSql = ReturnType<typeof createSql>;

export const BRIDGE_MAX_CLOCK_SKEW_SEC = 120;
export const BRIDGE_NONCE_TTL_SEC = 300;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONCE_RE = /^[A-Za-z0-9_-]{16,128}$/;

export interface AuthenticatedBridgeDevice {
  deviceId: string;
  companyId: string;
  userId: string;
  status: string;
  expectedTallyCompany: string | null;
}

export type BridgeAuthResult =
  | { ok: true; device: AuthenticatedBridgeDevice }
  | { ok: false; status: number; error: string; code: string };

export interface AuthenticateBridgeRequestInput {
  method: string;
  pathname: string;
  rawBody: string | Buffer;
  headers: Headers | Record<string, string | undefined>;
  nowMs?: number;
  sql?: DbSql;
}

function readHeader(
  headers: Headers | Record<string, string | undefined>,
  name: string,
): string | undefined {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) ?? undefined;
  }
  const rec = headers as Record<string, string | undefined>;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(rec)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

/**
 * Verifies Ed25519 request signature, ±120s timestamp window, revocation status,
 * and atomic per-device replay protection via `bridge_request_nonce` under `FORCE RLS`.
 */
export async function authenticateBridgeRequest(
  input: AuthenticateBridgeRequestInput,
): Promise<BridgeAuthResult> {
  const deviceId = readHeader(input.headers, "x-bridge-device-id")?.trim();
  const tsHeader = readHeader(input.headers, "x-bridge-timestamp")?.trim();
  const nonce = readHeader(input.headers, "x-bridge-nonce")?.trim();
  const signature = readHeader(input.headers, "x-bridge-signature")?.trim();

  if (!deviceId || !tsHeader || !nonce || !signature) {
    return {
      ok: false,
      status: 401,
      code: "MISSING_AUTH_HEADERS",
      error: "Missing required bridge authentication headers.",
    };
  }

  if (!UUID_RE.test(deviceId)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_DEVICE_ID",
      error: "Invalid bridge device identifier.",
    };
  }

  if (!NONCE_RE.test(nonce)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_NONCE",
      error: "Invalid request nonce format.",
    };
  }

  if (!/^\d{10,13}$/.test(tsHeader)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TIMESTAMP",
      error: "Invalid bridge request timestamp.",
    };
  }

  const tsSec = Number(tsHeader);
  const nowMs = input.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - tsSec) > BRIDGE_MAX_CLOCK_SKEW_SEC) {
    return {
      ok: false,
      status: 401,
      code: "TIMESTAMP_SKEW",
      error: "Request timestamp is outside the ±120s window.",
    };
  }

  const sql = input.sql ?? createSql();
  const authRows = await sql<
    {
      device_id: string;
      company_id: string;
      user_id: string;
      public_key_spki: string;
      status: string;
      revoked_at: Date | null;
      expected_tally_company: string | null;
    }[]
  >`
    SELECT device_id, company_id, user_id, public_key_spki, status, revoked_at, expected_tally_company
    FROM public.resolve_bridge_device_auth(${deviceId}::uuid)
  `;

  const row = authRows[0];
  if (!row) {
    return {
      ok: false,
      status: 401,
      code: "UNKNOWN_DEVICE",
      error: "Bridge device not recognized.",
    };
  }

  if (row.status === "revoked" || row.revoked_at !== null) {
    return {
      ok: false,
      status: 401,
      code: "DEVICE_REVOKED",
      error: "Bridge device has been revoked.",
    };
  }

  const canonical = buildCanonicalBridgePayload({
    method: input.method,
    pathname: input.pathname,
    timestampSec: tsHeader,
    nonce,
    rawBody: input.rawBody,
  });

  if (!verifyEd25519Payload(row.public_key_spki, signature, canonical)) {
    await withTenantTx(sql, row.company_id, row.user_id, async (tx) => {
      await tx.insert(schema.bridgeEventLog).values({
        companyId: row.company_id,
        deviceId: row.device_id,
        eventType: "auth_rejected",
        severity: "warn",
        detail: { code: "INVALID_SIGNATURE", pathname: input.pathname },
      });
    });
    return {
      ok: false,
      status: 401,
      code: "INVALID_SIGNATURE",
      error: "Invalid request signature.",
    };
  }

  const nonceAccepted = await withTenantTx(
    sql,
    row.company_id,
    row.user_id,
    async (tx) => {
      const nowDate = new Date(nowMs);
      await tx
        .delete(schema.bridgeRequestNonce)
        .where(
          and(
            eq(schema.bridgeRequestNonce.deviceId, row.device_id),
            lte(schema.bridgeRequestNonce.expiresAt, nowDate),
          ),
        );

      const expiresAt = new Date(nowMs + BRIDGE_NONCE_TTL_SEC * 1000);
      const inserted = await tx
        .insert(schema.bridgeRequestNonce)
        .values({
          companyId: row.company_id,
          deviceId: row.device_id,
          nonce,
          expiresAt,
        })
        .onConflictDoNothing({
          target: [
            schema.bridgeRequestNonce.deviceId,
            schema.bridgeRequestNonce.nonce,
          ],
        })
        .returning({ nonce: schema.bridgeRequestNonce.nonce });

      if (inserted.length === 0) {
        await tx.insert(schema.bridgeEventLog).values({
          companyId: row.company_id,
          deviceId: row.device_id,
          eventType: "auth_rejected",
          severity: "warn",
          detail: { code: "REPLAYED_NONCE", pathname: input.pathname },
        });
        return false;
      }

      // Touch liveness metadata cleanly inside the same RLS transaction if needed
      await tx.execute(drizzleSql`SELECT 1`);
      return true;
    },
  );

  if (!nonceAccepted) {
    return {
      ok: false,
      status: 401,
      code: "REPLAYED_NONCE",
      error: "Request nonce has already been used.",
    };
  }

  return {
    ok: true,
    device: {
      deviceId: row.device_id,
      companyId: row.company_id,
      userId: row.user_id,
      status: row.status,
      expectedTallyCompany: row.expected_tally_company ?? null,
    },
  };
}
