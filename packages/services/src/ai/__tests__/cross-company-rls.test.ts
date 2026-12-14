import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { portfolioOverview } from "../portfolio";
import {
  readCompanySettingsSummary,
  readWorkspaceSnapshot,
} from "../workspace-vision";

const sql = createSql();

describe("Phase 2 DB Integration: Cross-Company Portfolio Membership & RLS Isolation", () => {
  let coA: string;
  let coB: string;
  let coC: string;
  const user1 = `user_cop_1_${randomUUID().slice(0, 8)}`;
  const user2 = `user_cop_2_${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    const [rA] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Copilot Alpha Co', ${user1}, '27', '2026-04-01')
      RETURNING id
    `;
    const [rB] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Copilot Beta Co', ${user1}, '07', '2026-04-01')
      RETURNING id
    `;
    const [rC] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Copilot Unauthorized Co', ${user2}, '29', '2026-04-01')
      RETURNING id
    `;
    coA = rA!.id;
    coB = rB!.id;
    coC = rC!.id;

    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES
        (${coA}::uuid, ${user1}, 'owner', true),
        (${coB}::uuid, ${user1}, 'admin', true),
        (${coC}::uuid, ${user2}, 'owner', true)
    `;

    await withTenantTx(sql, coA, user1, (tx) =>
      ensureCompanyMasters({ tx, companyId: coA, userId: user1 }),
    );
    await withTenantTx(sql, coC, user2, (tx) =>
      ensureCompanyMasters({ tx, companyId: coC, userId: user2 }),
    );
  });

  afterAll(async () => {
    await sql`DELETE FROM company WHERE id IN (${coA}::uuid, ${coB}::uuid, ${coC}::uuid)`;
  });

  it("returns ONLY companies with active membership and rejects unauthorized companyIds", async () => {
    const overview = await portfolioOverview(
      user1,
      "2026-04-01",
      "2027-03-31",
      [coA, coC],
    );
    expect(overview.companies.map((c) => c.company.companyId)).toEqual([coA]);
    expect(overview.unauthorizedRequestedIds).toEqual([coC]);

    const allOwned = await portfolioOverview(user1, "2026-04-01", "2027-03-31");
    expect(allOwned.companies.map((c) => c.company.companyId).sort()).toEqual(
      [coA, coB].sort(),
    );
  });

  it("enforces zero-count snapshot awareness and non-BYPASSRLS isolation", async () => {
    const scope1A: ReportScope = {
      companyId: coA,
      userId: user1,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };
    const scope1B: ReportScope = {
      companyId: coB,
      userId: user1,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };
    const emptySnap = await readWorkspaceSnapshot(scope1B, "admin");
    expect(emptySnap.counts.parties).toBe(0);
    expect(emptySnap.counts.items).toBe(0);
    expect(emptySnap.counts.vouchers).toBe(0);
    expect(emptySnap.stateCode).toBe("07");

    const snap = await readWorkspaceSnapshot(scope1A, "owner");
    expect(snap.counts.parties).toBeLessThanOrEqual(1);
    expect(snap.counts.items).toBe(0);
    expect(snap.counts.vouchers).toBe(0);
    expect(snap.stateCode).toBe("27");

    const settings = await readCompanySettingsSummary(scope1A);
    expect(settings.company?.name).toBe("Copilot Alpha Co");
    expect(settings.company?.stateCode).toBe("27");

    // Cross-tenant query targeting coC while acting as user1 must be denied or return null under FORCE RLS
    const spoofedScope: ReportScope = {
      companyId: coC,
      userId: user1,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };
    const crossRead = await readCompanySettingsSummary(spoofedScope).catch(
      () => null,
    );
    expect(crossRead?.company ?? null).toBeNull();
  });
});
