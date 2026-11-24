import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, ensureCompanyMasters, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { createStockMasters } from "../stock";

const sql = createSql();
const stockMasters = createStockMasters();

describe("Q8.5 Transactional Missing-Master Hierarchy Creation & Atomic Rollback", () => {
  let companyId: string;
  const ownerId = `user_q85_${randomUUID().slice(0, 8)}`;

  const scope = (): ReportScope => ({
    companyId,
    userId: ownerId,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Q8.5 Missing Masters Co', ${ownerId}, '27', '2026-04-01')
      RETURNING id
    `;
    companyId = co!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });
  });

  afterAll(async () => {
    await sql`DELETE FROM company WHERE id = ${companyId}`;
  });

  it("creates unit, parent->child stock group hierarchy, godown, and item in a single atomic transaction", async () => {
    const res = await stockMasters.createItemWithMissingMasters(scope(), {
      item: {
        name: "Cold Pressed Olive Oil 1L",
        hsnSac: "1509",
        gstRate: "5",
        gstSupplyType: "goods",
      },
      missingMasters: [
        {
          kind: "unit",
          name: "Carton Pack",
          symbol: "CTN",
          uqc: "CTN",
          decimalPlaces: 0,
        },
        {
          kind: "stock_group",
          name: "Edible Oils",
          parentName: "FMCG Pantry",
        },
        {
          kind: "godown",
          name: "Cold Storage Annex",
        },
      ],
    });

    expect(res.item.name).toBe("Cold Pressed Olive Oil 1L");
    expect(res.createdUnits.map((u) => u.name)).toContain("Carton Pack");
    expect(res.createdGroups.map((g) => g.name)).toEqual([
      "FMCG Pantry",
      "Edible Oils",
    ]);
    const childGroup = res.createdGroups.find((g) => g.name === "Edible Oils");
    const parentGroup = res.createdGroups.find((g) => g.name === "FMCG Pantry");
    expect(childGroup?.parentId).toBe(parentGroup?.id);
    expect(res.item.stockGroupId).toBe(childGroup?.id);
    expect(res.item.unitId).toBe(res.createdUnits[0]?.id);
  });

  it("rolls back ALL newly created missing masters if item creation fails mid-transaction", async () => {
    await expect(
      stockMasters.createItemWithMissingMasters(scope(), {
        item: {
          // Duplicate item name triggers error inside insertItemInTx after masters insert
          name: "Cold Pressed Olive Oil 1L",
          hsnSac: "1509",
          gstRate: "5",
        },
        missingMasters: [
          {
            kind: "unit",
            name: "Rollback Barrel",
            symbol: "RBL",
            uqc: "BTL",
            decimalPlaces: 0,
          },
          {
            kind: "stock_group",
            name: "Rollback Child Group",
            parentName: "Rollback Parent Group",
          },
          {
            kind: "godown",
            name: "Rollback Depot",
          },
        ],
      }),
    ).rejects.toThrow(/already exists/i);

    const units = await stockMasters.listUnits(scope());
    const groups = await stockMasters.listStockGroups(scope());
    const godowns = await stockMasters.listGodowns(scope());

    expect(units.some((u) => u.name === "Rollback Barrel")).toBe(false);
    expect(groups.some((g) => g.name === "Rollback Parent Group")).toBe(false);
    expect(groups.some((g) => g.name === "Rollback Child Group")).toBe(false);
    expect(godowns.some((d) => d.name === "Rollback Depot")).toBe(false);
  });
});
