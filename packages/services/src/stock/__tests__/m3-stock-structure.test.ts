import { randomUUID } from "node:crypto";
import { sql as drizzleSql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, ensureCompanyMasters, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { createStockMasters } from "../masters";

const sql = createSql();
const masters = createStockMasters();

describe("M3 DB Integration: Unlimited Hierarchy, Audited Moves, item_unit_conversion & app:app IDOR", () => {
  let companyA: string;
  let companyB: string;
  const userA = `m3_user_a_${randomUUID().slice(0, 8)}`;
  const userB = `m3_user_b_${randomUUID().slice(0, 8)}`;

  const scopeA = (): ReportScope => ({
    companyId: companyA,
    userId: userA,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [coA] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, multi_godown_enabled)
      VALUES ('M3 Structure Co A', ${userA}, '27', '2026-04-01', true)
      RETURNING id
    `;
    const [coB] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, multi_godown_enabled)
      VALUES ('M3 Structure Co B', ${userB}, '29', '2026-04-01', true)
      RETURNING id
    `;
    companyA = coA!.id;
    companyB = coB!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyA}, ${userA}, 'owner', true), (${companyB}, ${userB}, 'owner', true)`;

    await withTenantTx(sql, companyA, userA, (tx) =>
      ensureCompanyMasters({ tx, companyId: companyA, userId: userA }),
    );
    await withTenantTx(sql, companyB, userB, (tx) =>
      ensureCompanyMasters({ tx, companyId: companyB, userId: userB }),
    );
  });

  afterAll(async () => {
    await sql`DELETE FROM company WHERE id IN (${companyA}::uuid, ${companyB}::uuid)`;
  });

  it("supports >= 7 hierarchy levels, computes fullPath (' > '), audits moves & rejects cycles", async () => {
    let parentId: string | null = null;
    const createdIds: string[] = [];
    for (let lvl = 1; lvl <= 7; lvl += 1) {
      const g = await masters.createStockGroup(scopeA(), {
        name: `Level${lvl}`,
        parentId,
      });
      expect(g.depth).toBe(lvl);
      createdIds.push(g.id);
      parentId = g.id;
    }

    const groups = await masters.listStockGroups(scopeA());
    const deep = groups.find((g) => g.id === createdIds[6]);
    expect(deep?.fullPath).toBe(
      "Level1 > Level2 > Level3 > Level4 > Level5 > Level6 > Level7",
    );

    // Cycle check: moving Level2 under Level6 must throw
    await expect(
      masters.updateStockGroup(scopeA(), createdIds[1]!, {
        parentId: createdIds[5]!,
      }),
    ).rejects.toThrow(/circular/i);

    // Move Level7 under Level1 and verify audit log + updated fullPath
    await masters.updateStockGroup(scopeA(), createdIds[6]!, {
      parentId: createdIds[0]!,
    });
    const afterMove = (await masters.listStockGroups(scopeA())).find(
      (g) => g.id === createdIds[6],
    );
    expect(afterMove?.fullPath).toBe("Level1 > Level7");

    const auditRows = await withTenantTx(sql, companyA, userA, (tx) =>
      tx.execute<{ entity_id: string }>(drizzleSql`
        SELECT entity_id FROM audit_log
        WHERE company_id = ${companyA}::uuid
          AND entity_type = 'stock_group'
          AND entity_id = ${createdIds[6]!}
          AND action = 'update'
      `),
    );
    expect(auditRows.length).toBeGreaterThanOrEqual(1);
  });

  it("persists normalized item_unit_conversion (6 decimals), validates rules & enforces app:app FORCE RLS", async () => {
    const base = await masters.createUnit(scopeA(), {
      name: "GramM3",
      symbol: "GM3",
      uqc: "GMS",
      isSimple: true,
      decimalPlaces: 3,
    });
    const alt1 = await masters.createUnit(scopeA(), {
      name: "SachetM3",
      symbol: "SAC3",
      uqc: "PAC",
      isSimple: true,
      decimalPlaces: 2,
    });
    const alt2 = await masters.createUnit(scopeA(), {
      name: "CrateM3",
      symbol: "CRT3",
      uqc: "BOX",
      isSimple: true,
      decimalPlaces: 0,
    });

    const item = await masters.createItem(scopeA(), {
      name: "M3 Saffron Pack",
      unitId: base.id,
      unitConversions: [
        { altUnitId: alt1.id, factor: "0.000125", sortOrder: 0 },
        { altUnitId: alt2.id, factor: "1200.5", sortOrder: 1 },
      ],
    });
    expect(item.unitConversions).toHaveLength(2);
    expect(item.unitConversions?.[0]?.factor).toBe("0.000125");
    expect(item.unitConversions?.[1]?.factor).toBe("1200.500000");

    // Reject duplicate / non-positive / >6 decimals
    await expect(
      masters.replaceItemUnitConversions(scopeA(), item.id, base.id, [
        { altUnitId: alt1.id, factor: "0" },
      ]),
    ).rejects.toThrow(/positive number/i);

    await expect(
      masters.replaceItemUnitConversions(scopeA(), item.id, base.id, [
        { altUnitId: alt1.id, factor: "1.1234567" },
      ]),
    ).rejects.toThrow(/6 decimal places/i);

    // Cross-tenant IDOR check under non-BYPASSRLS `app` role
    const foreignRead = await withTenantTx(sql, companyB, userB, async (tx) => {
      await tx.execute(drizzleSql`SET LOCAL ROLE app`);
      return tx.execute(
        drizzleSql`SELECT id FROM item_unit_conversion WHERE item_id = ${item.id}::uuid`,
      );
    });
    expect(foreignRead).toHaveLength(0);

    // Cross-tenant INSERT attempt under `app` role into companyA's company_id must fail RLS WITH CHECK
    await expect(
      withTenantTx(sql, companyB, userB, async (tx) => {
        await tx.execute(drizzleSql`SET LOCAL ROLE app`);
        return tx.execute(drizzleSql`
          INSERT INTO item_unit_conversion (company_id, item_id, alt_unit_id, base_unit_id, factor)
          VALUES (${companyA}::uuid, ${item.id}::uuid, ${alt1.id}::uuid, ${base.id}::uuid, 10)
        `);
      }),
    ).rejects.toThrow();

    // Same-tenant `app` role reads its own 2 conversions cleanly
    const ownRead = await withTenantTx(sql, companyA, userA, async (tx) => {
      await tx.execute(drizzleSql`SET LOCAL ROLE app`);
      return tx.execute(
        drizzleSql`SELECT id FROM item_unit_conversion WHERE item_id = ${item.id}::uuid`,
      );
    });
    expect(ownRead).toHaveLength(2);
  });
});
