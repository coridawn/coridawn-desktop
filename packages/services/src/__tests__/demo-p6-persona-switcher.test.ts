import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isDemoPersonaSwitcherEnabled,
  listDemoCompanyPersonas,
  switchDemoPersonaSession,
} from "../../../auth/src/demo-session";
import { createDb, createSql, schema } from "@coridawn/db";

const sql = createSql();
const db = createDb();

describe("Demo Phase 6: Persona Switcher Guards, Import Pack & Indi Prompts", () => {
  const demoCompanyId = randomUUID();
  const realCompanyId = randomUUID();
  const ownerId = `p6_owner_${randomUUID()}`;
  const accId = `p6_acc_${randomUUID()}`;
  const origEnv = process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER;
  const origAuthSecret = process.env.BETTER_AUTH_SECRET;

  beforeAll(async () => {
    if (
      !process.env.BETTER_AUTH_SECRET ||
      process.env.BETTER_AUTH_SECRET.trim().length < 32
    ) {
      process.env.BETTER_AUTH_SECRET =
        "coridawn-demo-p6-test-secret-key-32-chars";
    }
    await db.insert(schema.user).values([
      {
        id: ownerId,
        name: "P6 Demo Owner",
        email: `${ownerId}@aranya.demo.example`,
        emailVerified: new Date(),
      },
      {
        id: accId,
        name: "P6 Demo Accountant",
        email: `${accId}@aranya.demo.example`,
        emailVerified: new Date(),
      },
    ]);

    await db.insert(schema.company).values([
      {
        id: demoCompanyId,
        legalName: "P6 Guard Demo Co",
        ownerUserId: ownerId,
        isDemo: true,
      },
      {
        id: realCompanyId,
        legalName: "P6 Real Prod Co",
        ownerUserId: ownerId,
        isDemo: false,
      },
    ]);

    await db.insert(schema.membership).values([
      {
        companyId: demoCompanyId,
        userId: ownerId,
        role: "owner",
        isActive: true,
      },
      {
        companyId: demoCompanyId,
        userId: accId,
        role: "accountant",
        isActive: true,
      },
      {
        companyId: realCompanyId,
        userId: ownerId,
        role: "owner",
        isActive: true,
      },
      {
        companyId: realCompanyId,
        userId: accId,
        role: "accountant",
        isActive: true,
      },
    ]);
  });

  afterAll(async () => {
    process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER = origEnv;
    if (origAuthSecret === undefined) {
      delete process.env.BETTER_AUTH_SECRET;
    } else {
      process.env.BETTER_AUTH_SECRET = origAuthSecret;
    }
    await sql`DELETE FROM company WHERE id IN (${demoCompanyId}::uuid, ${realCompanyId}::uuid)`;
    await sql`DELETE FROM "user" WHERE id IN (${ownerId}, ${accId})`;
    await sql.end({ timeout: 5 });
  });

  it("enforces 3-layer guard and blocks non-demo company persona switching", async () => {
    process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER = "false";
    expect(isDemoPersonaSwitcherEnabled()).toBe(false);
    await expect(listDemoCompanyPersonas(demoCompanyId)).rejects.toThrow(
      /disabled/i,
    );

    process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER = "true";
    expect(isDemoPersonaSwitcherEnabled()).toBe(true);

    // Non-demo company must always be rejected
    await expect(listDemoCompanyPersonas(realCompanyId)).rejects.toThrow(
      /restricted to demo companies/i,
    );
    await expect(
      switchDemoPersonaSession({
        companyId: realCompanyId,
        actorUserId: ownerId,
        targetUserId: accId,
      }),
    ).rejects.toThrow(/restricted to demo companies/i);

    // Demo company succeeds and logs DEMO_PERSONA_SWITCH
    const personas = await listDemoCompanyPersonas(demoCompanyId);
    expect(personas).toHaveLength(2);

    const switched = await switchDemoPersonaSession({
      companyId: demoCompanyId,
      actorUserId: ownerId,
      targetUserId: accId,
    });
    expect(switched.persona.userId).toBe(accId);
    expect(switched.setCookie).toContain("=");

    const auditRows = await sql<{ action: string }[]>`
      SELECT action FROM audit_log
      WHERE company_id = ${demoCompanyId}::uuid
        AND action = 'DEMO_PERSONA_SWITCH'
    `;
    expect(auditRows).toHaveLength(1);
  });

  it("verifies 9 demo import-pack files and 15 Indi prompts exist", () => {
    const repoRoot = resolve(process.cwd(), "../..");
    const expectedFiles = [
      "README.md",
      "01-ledgers.csv",
      "02-parties-customers.csv",
      "03-parties-suppliers.csv",
      "04-items.csv",
      "05-opening-stock.csv",
      "06-sales-invoices.csv",
      "07-purchase-bills.csv",
      "08-bank-statement-hdfc.csv",
      "09-gstr2b-sample.json",
    ];
    for (const f of expectedFiles) {
      expect(existsSync(resolve(repoRoot, "demo/import-pack", f))).toBe(true);
    }

    const promptsMd = readFileSync(
      resolve(repoRoot, "docs/demo/INDI-PROMPTS.md"),
      "utf8",
    );
    const headings = promptsMd.match(/^## \d+\./gm) ?? [];
    expect(headings).toHaveLength(15);
  });
});
