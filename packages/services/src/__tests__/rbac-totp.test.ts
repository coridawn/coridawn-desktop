import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createSql, validateDbTarget, withTenantTx } from "@indisoftpro/db";
import {
  authorize,
  assertAuthorized,
  buildOtpAuthUri,
  checkMakerCheckerRequired,
  consumeBackupCode,
  generateBackupCodes,
  generateHotpToken,
  generateTotpSecret,
  verifyTotpToken,
} from "../security";

const dbUrl = process.env.DATABASE_URL;
function appRoleUrl(): string {
  validateDbTarget(dbUrl);
  const { hostname, port, pathname } = new URL(dbUrl!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}

const client = createSql(dbUrl);
const appClient = createSql(appRoleUrl());
const stamp = Date.now();
let companyAId = "";
let companyBId = "";

beforeAll(async () => {
  const [a] = await client`
    INSERT INTO company (legal_name, owner_user_id, created_at, updated_at)
    VALUES (${`RBAC Co A ${stamp}`}, 'rbac_owner_a', NOW(), NOW())
    RETURNING id::text AS id
  `;
  const [b] = await client`
    INSERT INTO company (legal_name, owner_user_id, created_at, updated_at)
    VALUES (${`RBAC Co B ${stamp}`}, 'rbac_owner_b', NOW(), NOW())
    RETURNING id::text AS id
  `;
  companyAId = a.id;
  companyBId = b.id;

  await withTenantTx(client, companyAId, "rbac_owner_a", (tx) =>
    tx.execute(sql`
      INSERT INTO company_security_policy (company_id, maker_checker_enabled, approval_threshold, updated_by)
      VALUES (${companyAId}::uuid, true, 50000.00, 'rbac_owner_a')
    `),
  );
});

afterAll(async () => {
  if (companyAId)
    await client`DELETE FROM company WHERE id = ${companyAId}::uuid`;
  if (companyBId)
    await client`DELETE FROM company WHERE id = ${companyBId}::uuid`;
  await client.end();
  await appClient.end();
});

describe("WS-B: RBAC Authorization, Maker-Checker, RFC 6238 TOTP 2FA & Tenancy", () => {
  it("enforces role permissions strictly across owner, accountant/admin, staff, and viewer", () => {
    expect(authorize("owner", "team:manage").allowed).toBe(true);
    expect(authorize("owner", "approval:override").allowed).toBe(true);
    expect(authorize("accountant", "fiscal_year:close").allowed).toBe(true);
    expect(authorize("accountant", "team:manage").allowed).toBe(false);
    expect(authorize("staff", "voucher:post").allowed).toBe(true);
    expect(authorize("staff", "voucher:reverse").allowed).toBe(false);
    expect(authorize("viewer", "report:view").allowed).toBe(true);
    expect(authorize("viewer", "voucher:draft").allowed).toBe(false);
    expect(() => assertAuthorized("viewer", "master:write")).toThrow(
      /does not have/i,
    );
  });

  it("checks maker-checker approval thresholds cleanly with Decimal", () => {
    const policy = { makerCheckerEnabled: true, approvalThreshold: "50000.00" };
    expect(checkMakerCheckerRequired(policy, "staff", "49999.99")).toBe(false);
    expect(checkMakerCheckerRequired(policy, "staff", "50000.01")).toBe(true);
    expect(checkMakerCheckerRequired(policy, "owner", "999999.00")).toBe(false);
  });

  it("generates and verifies RFC 6238 TOTP secrets, tokens, otpauth URIs, and backup codes", () => {
    const secret = generateTotpSecret();
    expect(secret.length).toBeGreaterThanOrEqual(32);

    const uri = buildOtpAuthUri({
      secret,
      accountName: "owner@indisoftpro.in",
    });
    expect(uri.startsWith("otpauth://totp/")).toBe(true);
    expect(uri).toContain(`secret=${secret}`);

    const fixedMs = 1_760_000_000_000;
    const step = Math.floor(fixedMs / 1000 / 30);
    const validNow = generateHotpToken(secret, step);
    const validPrev = generateHotpToken(secret, step - 1);
    const outOfWindow = generateHotpToken(secret, step - 5);

    expect(verifyTotpToken(secret, validNow, { nowMs: fixedMs })).toBe(true);
    expect(verifyTotpToken(secret, validPrev, { nowMs: fixedMs })).toBe(true);
    expect(verifyTotpToken(secret, outOfWindow, { nowMs: fixedMs })).toBe(
      false,
    );
    expect(verifyTotpToken(secret, "000000", { nowMs: fixedMs })).toBe(false);

    const { plainCodes, hashedCodes } = generateBackupCodes(4);
    expect(plainCodes).toHaveLength(4);
    const use1 = consumeBackupCode(hashedCodes, plainCodes[0]!);
    expect(use1.matched).toBe(true);
    expect(use1.remainingHashes).toHaveLength(3);
    const reuse = consumeBackupCode(use1.remainingHashes, plainCodes[0]!);
    expect(reuse.matched).toBe(false);
  });

  it("enforces RLS isolation on company_security_policy against cross-tenant reads/IDOR", async () => {
    const rowsB = await withTenantTx(
      appClient,
      companyBId,
      `attacker_${randomUUID()}`,
      (tx) =>
        tx.execute(sql`
        SELECT company_id::text FROM company_security_policy
        WHERE company_id = ${companyAId}::uuid
      `),
    );
    expect(rowsB).toHaveLength(0);
  });
});
