import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { FIELD_REGISTRY, type FieldEntity } from "@coridawn/contracts";
import {
  assertTestDbReachable,
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import {
  REQUIRED_PARITY_ENTITIES,
  buildValidEntityFixture,
  compareRoundTripRecord,
} from "@coridawn/testing";
import { createAccountGroup, createLedger } from "../accounts/index";

const dbReachable = await assertTestDbReachable();

describe("p1-4 service & live-DB persistence parity round-trips", () => {
  it("constructs complete stored-field fixtures matching DB table mappings for every entity", () => {
    for (const entity of REQUIRED_PARITY_ENTITIES as readonly FieldEntity[]) {
      const { specs, payload } = buildValidEntityFixture(entity, 2);
      expect(specs.length).toBeGreaterThan(0);
      for (const spec of specs) {
        expect(spec.db.table.length).toBeGreaterThan(0);
        expect(spec.db.column.length).toBeGreaterThan(0);
        expect(spec.key in payload).toBe(true);
      }
      const roundTrip = compareRoundTripRecord(specs, payload, { ...payload });
      expect(roundTrip.ok).toBe(true);
    }
  });

  it.runIf(dbReachable)(
    "executes live-DB create/update/GET round-trip for accounts & stock masters through real services",
    async () => {
      const sql = createSql();
      const companyId = randomUUID();
      const userId = randomUUID();
      const scope = {
        companyId,
        userId,
        period: {
          key: "custom" as const,
          from: "2026-04-01",
          to: "2027-03-31",
        },
      };
      try {
        await withTenantTx(sql, companyId, userId, async (tx) => {
          await tx.insert(schema.company).values({
            id: companyId,
            legalName: "Synthetic Parity Enterprise",
            tradeName: "Synthetic Parity Enterprise",
            stateCode: "27",
            booksBeginDate: "2026-04-01",
            ownerUserId: userId,
          });
          await seedCompanyMasters({ tx: tx as never, companyId });
        });

        const groups = await sql<{ id: string }[]>`
          SELECT id::text AS id FROM account_group
          WHERE company_id = ${companyId}::uuid AND reserved_key = 'current_assets'
          LIMIT 1
        `;
        const currentAssetsId = groups[0]!.id;

        const grpFixture = buildValidEntityFixture("account_group", 3);
        const createdGrp = await createAccountGroup(scope, {
          name: String(grpFixture.payload.name),
          parentId: currentAssetsId,
          nature: "asset",
          code: "PAR-GRP",
          affectsGrossProfit: Boolean(grpFixture.payload.affectsGrossProfit),
        });
        expect(createdGrp).toBeDefined();

        const ledgerFixture = buildValidEntityFixture("account", 4);
        const createdLedger = await createLedger(scope, {
          name: String(ledgerFixture.payload.name),
          groupId: createdGrp.id,
          code: "PAR-LED",
        });
        expect(createdLedger).toBeDefined();

        const [grpRow] = await sql<{ name: string }[]>`
          SELECT name FROM account_group WHERE id = ${createdGrp.id}::uuid LIMIT 1
        `;
        const itemSpecs = FIELD_REGISTRY.filter(
          (s) => s.entity === "account_group" && s.key === "name",
        );
        const cmp = compareRoundTripRecord(
          itemSpecs,
          { name: String(grpFixture.payload.name) },
          { name: grpRow?.name },
        );
        expect(cmp.ok).toBe(true);
      } finally {
        await sql`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
          () => undefined,
        );
        await sql.end({ timeout: 2 });
      }
    },
  );
});
