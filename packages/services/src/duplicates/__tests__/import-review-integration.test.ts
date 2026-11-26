import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  seedCompanyMasters,
  withTenantTx,
} from "@indisoftpro/db";
import {
  DuplicateGuardError,
  revalidateImportRow,
  reviewImportDataset,
} from "../index";
import { createStockMasters } from "../../stock/masters";

const owner = createSql();
const stockMasters = createStockMasters();
const stamp = Date.now();
const tenantUser = `m2-import-test-${stamp}`;

let companyId = "";
let scope: ReportScope;
let unitNosId = "";

describe("M2 import review DB integration & hard-block enforcement", () => {
  beforeAll(async () => {
    const rows = (await owner`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`M2 Import Co ${stamp}`}, ${tenantUser}, '2026-04-01', NOW(), NOW())
      RETURNING id
    `) as { id: string }[];
    companyId = rows[0]!.id;
    scope = {
      companyId,
      userId: tenantUser,
      period: { key: "custom", from: "2026-04-01", to: "2027-03-31" },
    };
    await withTenantTx(owner, companyId, tenantUser, (tx) =>
      seedCompanyMasters({ tx, companyId }),
    );
    const units = await stockMasters.listUnits(scope);
    unitNosId = units.find((u) => u.symbol === "Nos" || u.name === "Numbers")!.id;

    await stockMasters.createItem(scope, {
      name: `Havells MCB 16A ${stamp}`,
      sku: `HAV-${stamp}`,
      unitId: unitNosId,
    });
    await stockMasters.createItem(scope, {
      name: `Finolex Pipe 20mm ${stamp}`,
      unitId: unitNosId,
    });
  });

  afterAll(async () => {
    await owner`DELETE FROM company WHERE owner_user_id = ${tenantUser}`;
    await owner.end();
  });

  it("reviews live company catalog into all 5 buckets and re-validates single edited rows", async () => {
    const res = await reviewImportDataset(scope, {
      entityType: "items",
      rows: [
        {
          rowIndex: 0,
          rowNumber: 2,
          values: { name: `Unique Valve ${stamp}` },
          rawCells: [`Unique Valve ${stamp}`],
          errors: [],
        },
        {
          rowIndex: 1,
          rowNumber: 3,
          values: { name: `HAVELLS   MCB 16A ${stamp}` },
          rawCells: [`HAVELLS   MCB 16A ${stamp}`],
          errors: [],
        },
        {
          rowIndex: 2,
          rowNumber: 4,
          values: { name: `unique valve ${stamp}` },
          rawCells: [`unique valve ${stamp}`],
          errors: [],
        },
        {
          rowIndex: 3,
          rowNumber: 5,
          values: { name: `Finolex Pipe 25mm ${stamp}` },
          rawCells: [`Finolex Pipe 25mm ${stamp}`],
          errors: [],
        },
        {
          rowIndex: 4,
          rowNumber: 6,
          values: { name: "" },
          rawCells: [""],
          errors: ["Item name is required."],
        },
      ],
    });

    expect(res.rows.map((r) => r.bucket)).toEqual([
      "ready",
      "exact_duplicate_existing",
      "duplicate_in_file",
      "similar_existing",
      "invalid",
    ]);

    const revalidated = await revalidateImportRow(scope, {
      entityType: "items",
      row: {
        rowIndex: 2,
        rowNumber: 4,
        values: { name: `Renamed Unique Valve B ${stamp}` },
        rawCells: [`Renamed Unique Valve B ${stamp}`],
        errors: [],
      },
      peerRows: [{ rowNumber: 2, values: { name: `Unique Valve ${stamp}` } }],
    });
    expect(revalidated.bucket).toBe("ready");

    // Server-side hard-block re-enforcement cannot be bypassed on commit
    await expect(
      stockMasters.createItem(scope, {
        name: `Havells MCB 16A ${stamp}`,
        unitId: unitNosId,
        enforceSoftAck: true,
        acknowledgeSimilar: true,
      }),
    ).rejects.toThrow(DuplicateGuardError);

    // Soft similar row requires acknowledgement, then persists audit override log
    const simMatchIds = res.rows[3]!.matches.map((m) => m.id);
    const createdSim = await stockMasters.createItem(scope, {
      name: `Finolex Pipe 25mm ${stamp}`,
      unitId: unitNosId,
      enforceSoftAck: true,
      acknowledgeSimilar: true,
      acknowledgedMatchIds: simMatchIds,
    });
    expect(createdSim.id).toBeTruthy();

    const logCount = await withTenantTx(owner, companyId, tenantUser, (tx) =>
      tx.execute<{ cnt: number }>(sql`
        SELECT COUNT(*)::int AS cnt FROM duplicate_override_log
        WHERE company_id = ${companyId}::uuid
          AND created_record_id = ${createdSim.id}::uuid
      `),
    );
    expect(logCount[0]!.cnt).toBe(1);

    // Verify idempotent batch hash lookup works via schema import_job
    const batchKey = `m2-idempotent-${randomUUID()}`;
    await withTenantTx(owner, companyId, tenantUser, (tx) =>
      tx.execute(sql`
        INSERT INTO import_job (company_id, user_id, source_type, source_hash, status, stage, expires_at)
        VALUES (${companyId}::uuid, ${tenantUser}, 'excel', ${batchKey}, 'done', 'completed', NOW() + interval '7 days')
      `),
    );
    const replay = await withTenantTx(owner, companyId, tenantUser, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id::text FROM import_job
        WHERE company_id = ${companyId}::uuid AND source_hash = ${batchKey} AND status = 'done'
      `),
    );
    expect(replay).toHaveLength(1);
  });
});
