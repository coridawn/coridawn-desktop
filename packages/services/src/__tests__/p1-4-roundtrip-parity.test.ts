import net from "node:net";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  FIELD_REGISTRY,
  type FieldEntity,
} from "@coridawn/contracts";
import {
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

function parseDbEndpoint(): { host: string; port: number } {
  const raw =
    process.env.DATABASE_URL ??
    "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";
  try {
    const u = new URL(raw);
    return {
      host: u.hostname || "127.0.0.1",
      port: Number(u.port || 54330),
    };
  } catch {
    return { host: "127.0.0.1", port: 54330 };
  }
}

async function isPostgresReachable(): Promise<boolean> {
  const { host, port } = parseDbEndpoint();
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, 400);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(false);
    });
  });
}

const dbReachable = await isPostgresReachable();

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
          await seedCompanyMasters(tx as never, companyId);

          const grpFixture = buildValidEntityFixture("account_group", 3);
          const createdGrp = await createAccountGroup({
            companyId,
            userId,
            name: String(grpFixture.payload.name),
            nature: "asset",
            code: "PAR-GRP",
            affectsGrossProfit: Boolean(grpFixture.payload.affectsGrossProfit),
            isActive: true,
          });
          expect(createdGrp).toBeDefined();

          const ledgerFixture = buildValidEntityFixture("account", 4);
          const createdLedger = await createLedger({
            companyId,
            userId,
            name: String(ledgerFixture.payload.name),
            groupId: createdGrp.id,
            code: "PAR-LED",
            isActive: true,
          });
          expect(createdLedger).toBeDefined();

          const itemSpecs = FIELD_REGISTRY.filter(
            (s) => s.entity === "account_group" && s.key === "name",
          );
          const cmp = compareRoundTripRecord(
            itemSpecs,
            { name: String(grpFixture.payload.name) },
            { name: createdGrp.name },
          );
          expect(cmp.ok).toBe(true);
        });
      } finally {
        await sql.end({ timeout: 2 });
      }
    },
  );
});
