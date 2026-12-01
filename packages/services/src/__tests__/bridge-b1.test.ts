import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, validateDbTarget, withTenantTx } from "@indisoftpro/db";
import {
  authenticateBridgeRequest,
  bindBridgeDeviceCompany,
  buildCanonicalBridgePayload,
  claimBridgePairSession,
  createBridgePairSession,
  DEFAULT_IDLE_POLL_INTERVAL_SECONDS,
  generateCrockfordPairCode,
  listBridgeDevices,
  normalizeCrockfordPairCode,
  normalizeEd25519PublicKey,
  recordBridgeHeartbeat,
  revokeBridgeDevice,
} from "../bridge/index";

function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const resolved = new URL(
    url ??
      "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
  );
  return `postgres://app:app@${resolved.hostname}:${resolved.port}${resolved.pathname}`;
}

const ownerSql = createSql();
const appSql = createSql(appRoleUrl());

let companyA = "";
let companyB = "";
let userA = "";
let userB = "";

function makeEd25519DeviceKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const raw32 = Buffer.from(spkiDer).subarray(12);
  return {
    spkiBase64: Buffer.from(spkiDer).toString("base64"),
    rawBase64: raw32.toString("base64"),
    privateKey,
  };
}

function signBridgeHeaders(input: {
  deviceId: string;
  privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"];
  method: string;
  pathname: string;
  rawBody: string;
  timestampSec?: number;
  nonce?: string;
}) {
  const ts = input.timestampSec ?? Math.floor(Date.now() / 1000);
  const nonce = input.nonce ?? `nonce-${randomUUID()}`;
  const canonical = buildCanonicalBridgePayload({
    method: input.method,
    pathname: input.pathname,
    timestampSec: ts,
    nonce,
    rawBody: input.rawBody,
  });
  const sig = sign(null, Buffer.from(canonical, "utf8"), input.privateKey);
  return {
    "x-bridge-device-id": input.deviceId,
    "x-bridge-timestamp": String(ts),
    "x-bridge-nonce": nonce,
    "x-bridge-signature": sig.toString("base64"),
  };
}

describe("Bridge v2 Phase B1 — Pairing, Ed25519 Auth, Replay/Skew, FORCE RLS & Heartbeat", () => {
  beforeAll(async () => {
    userA = `b1_user_a_${randomUUID().slice(0, 8)}`;
    userB = `b1_user_b_${randomUUID().slice(0, 8)}`;

    const [coA] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Alpha B1 ${randomUUID().slice(0, 6)}`}, ${userA}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    const [coB] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Beta B1 ${randomUUID().slice(0, 6)}`}, ${userB}, '29', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyA = coA!.id;
    companyB = coB!.id;

    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
      VALUES
        (${companyA}::uuid, ${userA}, 'owner', true, NOW(), NOW()),
        (${companyB}::uuid, ${userB}, 'owner', true, NOW(), NOW())
    `;
  });

  afterAll(async () => {
    if (companyA) {
      await ownerSql`DELETE FROM company WHERE id = ${companyA}::uuid`;
    }
    if (companyB) {
      await ownerSql`DELETE FROM company WHERE id = ${companyB}::uuid`;
    }
  });

  it("normalizes Crockford Base32 codes (O->0, I/L->1, hyphens) and raw/SPKI Ed25519 keys", () => {
    const code = generateCrockfordPairCode(8);
    expect(code).toMatch(/^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/);
    expect(normalizeCrockfordPairCode("abcd-efgh")).toBe("ABCDEFGH");
    expect(normalizeCrockfordPairCode("oiIl-1234")).toBe("01111234");
    expect(normalizeCrockfordPairCode("short")).toBeNull();

    const keys = makeEd25519DeviceKeys();
    const fromRaw = normalizeEd25519PublicKey(keys.rawBase64);
    const fromSpki = normalizeEd25519PublicKey(keys.spkiBase64);
    expect(fromRaw).not.toBeNull();
    expect(fromSpki).not.toBeNull();
    expect(fromRaw!.spkiBase64).toBe(fromSpki!.spkiBase64);
    expect(fromRaw!.fingerprint).toBe(fromSpki!.fingerprint);
  });

  it("enforces RBAC on pairing code creation and device revocation", async () => {
    await expect(
      createBridgePairSession({
        companyId: companyA,
        userId: userA,
        companyName: "Synthetic Alpha Pvt Ltd",
        role: "staff",
        sql: appSql,
      }),
    ).rejects.toThrow(/settings:manage/);

    await expect(
      revokeBridgeDevice({
        companyId: companyA,
        userId: userA,
        role: "viewer",
        deviceId: randomUUID(),
        sql: appSql,
      }),
    ).rejects.toThrow(/settings:manage/);
  });

  it("pairs via Crockford code under app role, verifies Ed25519 heartbeat, and enforces replay/skew/revocation/RLS", async () => {
    const pair = await createBridgePairSession({
      companyId: companyA,
      userId: userA,
      companyName: "Synthetic Alpha Pvt Ltd",
      role: "owner",
      sql: appSql,
    });
    expect(pair.code).toHaveLength(8);
    expect(pair.formattedCode).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);

    const keys = makeEd25519DeviceKeys();
    const claimed = await claimBridgePairSession({
      code: pair.formattedCode.toLowerCase(),
      deviceName: "Workstation-Win11",
      os: "windows",
      arch: "amd64",
      agentVersion: "2.0.0",
      publicKey: keys.rawBase64,
      tallyPort: 9000,
      clientIp: "198.51.100.10",
      sql: appSql,
    });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.companyId).toBe(companyA);
    expect(claimed.pollIntervalSeconds).toBe(60);
    expect(DEFAULT_IDLE_POLL_INTERVAL_SECONDS).toBe(60);

    // Second claim attempt on same single-use code must fail
    const keys2 = makeEd25519DeviceKeys();
    const secondClaim = await claimBridgePairSession({
      code: pair.code,
      deviceName: "Dup",
      os: "windows",
      publicKey: keys2.rawBase64,
      clientIp: "198.51.100.11",
      sql: appSql,
    });
    expect(secondClaim.ok).toBe(false);

    // Company B must NOT see Company A's device under FORCE RLS as non-superuser `app` role
    const devicesB = await listBridgeDevices(companyB, userB, appSql);
    expect(devicesB.some((d) => d.id === claimed.deviceId)).toBe(false);

    const devicesA = await listBridgeDevices(companyA, userA, appSql);
    expect(devicesA.some((d) => d.id === claimed.deviceId)).toBe(true);

    // Direct cross-tenant SQL SELECT under `app` role with Company B context returns 0 rows
    const crossRead = await withTenantTx(
      appSql,
      companyB,
      userB,
      async (tx) => {
        return tx.query.bridgeDevice.findMany();
      },
    );
    expect(crossRead.some((d) => d.id === claimed.deviceId)).toBe(false);

    const rawBody = JSON.stringify({
      tallyReachable: true,
      tallyCompanyName: "Synthetic Alpha Mfg Pvt Ltd",
      tallyPort: 9000,
    });
    const fixedNowMs = Date.now();
    const nowSec = Math.floor(fixedNowMs / 1000);
    const fixedNonce = `nonce-${randomUUID()}`;
    const validHeaders = signBridgeHeaders({
      deviceId: claimed.deviceId,
      privateKey: keys.privateKey,
      method: "POST",
      pathname: "/api/bridge/v2/heartbeat",
      rawBody,
      timestampSec: nowSec,
      nonce: fixedNonce,
    });

    // 1. Valid request succeeds
    const authOk = await authenticateBridgeRequest({
      method: "POST",
      pathname: "/api/bridge/v2/heartbeat",
      rawBody,
      headers: validHeaders,
      nowMs: fixedNowMs,
      sql: appSql,
    });
    expect(authOk.ok).toBe(true);
    if (!authOk.ok) return;

    // 2. Replaying exact same nonce immediately fails 401 REPLAYED_NONCE
    const replay = await authenticateBridgeRequest({
      method: "POST",
      pathname: "/api/bridge/v2/heartbeat",
      rawBody,
      headers: validHeaders,
      nowMs: fixedNowMs + 5000,
      sql: appSql,
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) {
      expect(replay.status).toBe(401);
      expect(replay.code).toBe("REPLAYED_NONCE");
    }

    // 3. Skewed timestamp (>120s) fails 401 TIMESTAMP_SKEW
    const skewedHeaders = signBridgeHeaders({
      deviceId: claimed.deviceId,
      privateKey: keys.privateKey,
      method: "POST",
      pathname: "/api/bridge/v2/heartbeat",
      rawBody,
      timestampSec: nowSec - 180,
    });
    const skewed = await authenticateBridgeRequest({
      method: "POST",
      pathname: "/api/bridge/v2/heartbeat",
      rawBody,
      headers: skewedHeaders,
      nowMs: fixedNowMs,
      sql: appSql,
    });
    expect(skewed.ok).toBe(false);
    if (!skewed.ok) expect(skewed.code).toBe("TIMESTAMP_SKEW");

    // 4. Tampered body fails 401 INVALID_SIGNATURE
    const tampered = await authenticateBridgeRequest({
      method: "POST",
      pathname: "/api/bridge/v2/heartbeat",
      rawBody: rawBody + " ",
      headers: signBridgeHeaders({
        deviceId: claimed.deviceId,
        privateKey: keys.privateKey,
        method: "POST",
        pathname: "/api/bridge/v2/heartbeat",
        rawBody,
        timestampSec: nowSec,
      }),
      nowMs: fixedNowMs,
      sql: appSql,
    });
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) expect(tampered.code).toBe("INVALID_SIGNATURE");

    // 5. Heartbeat state transitions: online -> tally_offline -> wrong_company
    await bindBridgeDeviceCompany({
      companyId: companyA,
      userId: userA,
      role: "owner",
      deviceId: claimed.deviceId,
      tallyCompanyName: "Synthetic Alpha Mfg Pvt Ltd",
      sql: appSql,
    });

    const hbOffline = await recordBridgeHeartbeat(authOk.device, {
      tallyReachable: false,
      sql: appSql,
    });
    expect(hbOffline.status).toBe("tally_offline");
    expect(hbOffline.pollIntervalSeconds).toBe(60);

    const hbWrong = await recordBridgeHeartbeat(
      {
        ...authOk.device,
        expectedTallyCompany: "Synthetic Alpha Mfg Pvt Ltd",
      },
      {
        tallyReachable: true,
        tallyCompanyName: "Synthetic Beta Services",
        sql: appSql,
      },
    );
    expect(hbWrong.status).toBe("wrong_company");

    const hbOnline = await recordBridgeHeartbeat(
      {
        ...authOk.device,
        expectedTallyCompany: "Synthetic Alpha Mfg Pvt Ltd",
      },
      {
        tallyReachable: true,
        tallyCompanyName: "  synthetic alpha mfg pvt ltd ",
        sql: appSql,
      },
    );
    expect(hbOnline.status).toBe("online");

    // 6. Revocation invalidates subsequent signed requests immediately
    const didRevoke = await revokeBridgeDevice({
      companyId: companyA,
      userId: userA,
      role: "owner",
      deviceId: claimed.deviceId,
      sql: appSql,
    });
    expect(didRevoke).toBe(true);

    const afterRevoke = await authenticateBridgeRequest({
      method: "POST",
      pathname: "/api/bridge/v2/heartbeat",
      rawBody,
      headers: signBridgeHeaders({
        deviceId: claimed.deviceId,
        privateKey: keys.privateKey,
        method: "POST",
        pathname: "/api/bridge/v2/heartbeat",
        rawBody,
        timestampSec: nowSec,
      }),
      nowMs: fixedNowMs,
      sql: appSql,
    });
    expect(afterRevoke.ok).toBe(false);
    if (!afterRevoke.ok) {
      expect(afterRevoke.status).toBe(401);
      expect(afterRevoke.code).toBe("DEVICE_REVOKED");
    }
  });
});
