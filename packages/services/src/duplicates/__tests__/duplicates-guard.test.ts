import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@coridawn/db";
import {
  checkDuplicates,
  DuplicateGuardError,
  listCompanyDuplicates,
  resolveCompanyDuplicate,
} from "../index";
import { createStockMasters } from "../../stock/masters";
import { createPartyService } from "../../parties/index";
import { createLedger } from "../../accounts/index";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
function appRoleUrl(): string {
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}
const appRole = createSql(appRoleUrl());
const stockMasters = createStockMasters();
const partyService = createPartyService();
const stamp = Date.now();
const tenantUser = `dup-guard-${stamp}`;

let companyA = "";
let companyB = "";
let scopeA: ReportScope;
let scopeB: ReportScope;
let receivablesGroupId = "";
let unitNosId = "";

async function createTestCompany(name: string): Promise<string> {
  const rows = (await owner`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${name}, ${tenantUser}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  const companyId = rows[0]!.id;
  await withTenantTx(owner, companyId, tenantUser, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });
  return companyId;
}

describe("Duplicate Guard DB integration, concurrency, RLS & latency", () => {
  beforeAll(async () => {
    companyA = await createTestCompany(`DupGuard Co A ${stamp}`);
    companyB = await createTestCompany(`DupGuard Co B ${stamp}`);
    scopeA = {
      companyId: companyA,
      userId: tenantUser,
      period: {
        key: "custom",
        from: "2026-04-01",
        to: "2027-03-31",
      },
    };
    scopeB = { ...scopeA, companyId: companyB };

    const groups = await withTenantTx(owner, companyA, tenantUser, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id::text FROM account_group
        WHERE company_id = ${companyA}::uuid AND name = 'Sundry Debtors'
        LIMIT 1
      `),
    );
    receivablesGroupId = groups[0]!.id;

    const units = await stockMasters.listUnits(scopeA);
    unitNosId = units.find(
      (u) => u.symbol === "Nos" || u.name === "Numbers",
    )!.id;
  });

  afterAll(async () => {
    await owner`DELETE FROM company WHERE owner_user_id = ${tenantUser}`;
    await appRole.end();
    await owner.end();
  });

  it("blocks concurrent stock_item creation with DuplicateGuardError under advisory lock", async () => {
    const results = await Promise.allSettled([
      stockMasters.createItem(scopeA, {
        name: `Copper Busbar 12mm ${stamp}`,
        unitId: unitNosId,
      }),
      stockMasters.createItem(scopeA, {
        name: `COPPER   BUSBAR 12MM ${stamp}`,
        unitId: unitNosId,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err = (rejected[0] as PromiseRejectedResult).reason;
    expect(err).toBeInstanceOf(DuplicateGuardError);
    expect((err as DuplicateGuardError).code).toBe("DUPLICATE_HARD_BLOCK");
  });

  it("cannot bypass hard block even when acknowledgeSimilar=true", async () => {
    const first = await stockMasters.createItem(scopeA, {
      name: `Steel Fastener ${stamp}`,
      sku: `SKU-HARD-${stamp}`,
      unitId: unitNosId,
    });

    await expect(
      stockMasters.createItem(scopeA, {
        name: `steel fastener ${stamp}`,
        unitId: unitNosId,
        acknowledgeSimilar: true,
        acknowledgedMatchIds: [first.id],
        enforceSoftAck: true,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_HARD_BLOCK" });

    await expect(
      stockMasters.createItem(scopeA, {
        name: `Completely Different Item ${stamp}`,
        sku: `sku-hard-${stamp}`,
        unitId: unitNosId,
        acknowledgeSimilar: true,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_HARD_BLOCK" });
  });

  it("suppresses size-variant false positives and logs soft-duplicate overrides in DB", async () => {
    await stockMasters.createItem(scopeA, {
      name: `PVC Pipe 20mm Heavy ${stamp}`,
      unitId: unitNosId,
    });

    // Variant difference (20mm vs 25mm) passes silently without false duplicate alerts
    const variantItem = await stockMasters.createItem(scopeA, {
      name: `PVC Pipe 25mm Heavy ${stamp}`,
      unitId: unitNosId,
      enforceSoftAck: true,
    });
    expect(variantItem.id).toBeTruthy();

    await stockMasters.createItem(scopeA, {
      name: `Samsung Galaxy S24 Ultra ${stamp}`,
      unitId: unitNosId,
    });

    await expect(
      stockMasters.createItem(scopeA, {
        name: `Samung Galaxy S24 Ultra ${stamp}`,
        unitId: unitNosId,
        enforceSoftAck: true,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_SOFT_ACK_REQUIRED" });

    const preCheck = await checkDuplicates(scopeA, "stock_item", {
      name: `Samung Galaxy S24 Ultra ${stamp}`,
    });
    expect(preCheck.hard).toHaveLength(0);
    expect(preCheck.soft.length).toBeGreaterThan(0);

    const created = await stockMasters.createItem(scopeA, {
      name: `Samung Galaxy S24 Ultra ${stamp}`,
      unitId: unitNosId,
      enforceSoftAck: true,
      acknowledgeSimilar: true,
      acknowledgedMatchIds: preCheck.soft.map((m) => m.id),
      userRole: "accountant",
    });
    expect(created.id).toBeTruthy();

    const logs = await withTenantTx(appRole, companyA, tenantUser, (tx) =>
      tx.execute<{
        entity: string;
        created_record_id: string | null;
        candidate_label: string;
      }>(sql`
        SELECT entity, created_record_id::text, candidate_label
        FROM duplicate_override_log
        WHERE company_id = ${companyA}::uuid
          AND created_record_id = ${created.id}::uuid
      `),
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]!.entity).toBe("stock_item");
  });

  it("applies soft GSTIN warning for multi-branch party and hard name lock on ledger & godown", async () => {
    const sharedGstin = "27AABCU9603R1ZN";
    const p1 = await partyService.createParty(scopeA, "debtor", {
      name: `Sharma Distributors Pune ${stamp}`,
      gstin: sharedGstin,
    });
    expect(p1.accountId).toBeTruthy();

    await expect(
      partyService.createParty(scopeA, "debtor", {
        name: `Sharma Distributors Mumbai ${stamp}`,
        gstin: sharedGstin,
        enforceSoftAck: true,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_SOFT_ACK_REQUIRED" });

    const p2 = await partyService.createParty(scopeA, "debtor", {
      name: `Sharma Distributors Mumbai ${stamp}`,
      gstin: sharedGstin,
      enforceSoftAck: true,
      acknowledgeSimilar: true,
    });
    expect(p2.accountId).toBeTruthy();

    await expect(
      partyService.updateParty(scopeA, p2.accountId, {
        name: `Sharma Distributors Pune ${stamp}`,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_HARD_BLOCK" });

    const ledgerResults = await Promise.allSettled([
      createLedger(scopeA, {
        name: `Freight Inward ${stamp}`,
        groupId: receivablesGroupId,
      }),
      createLedger(scopeA, {
        name: `freight-inward ${stamp}`,
        groupId: receivablesGroupId,
      }),
    ]);
    expect(ledgerResults.filter((r) => r.status === "fulfilled")).toHaveLength(
      1,
    );
    expect(ledgerResults.filter((r) => r.status === "rejected")).toHaveLength(
      1,
    );

    const g1 = await stockMasters.createGodown(scopeA, {
      name: `Bhiwandi Hub ${stamp}`,
      code: `GD-${stamp}`,
    });
    expect(g1.id).toBeTruthy();
    await expect(
      stockMasters.createGodown(scopeA, {
        name: `bhiwandi  hub ${stamp}`,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_HARD_BLOCK" });
  });

  it("isolates duplicate checks and override logs across tenants via app role RLS", async () => {
    // Company B can freely create the exact same item & SKU from Company A
    const itemB = await stockMasters.createItem(scopeB, {
      name: `Steel Fastener ${stamp}`,
      sku: `SKU-HARD-${stamp}`,
      unitId: (await stockMasters.listUnits(scopeB))[0]!.id,
    });
    expect(itemB.id).toBeTruthy();

    // App role scoped to Company B cannot read Company A's duplicate_override_log
    const leaked = await withTenantTx(appRole, companyB, tenantUser, (tx) =>
      tx.execute<{ count: number }>(sql`
        SELECT COUNT(*)::int AS count FROM duplicate_override_log
        WHERE company_id = ${companyA}::uuid
      `),
    );
    expect(leaked[0]!.count).toBe(0);

    // App role scoped to Company B cannot insert a log row for Company A
    await expect(
      withTenantTx(appRole, companyB, tenantUser, (tx) =>
        tx.execute(sql`
          INSERT INTO duplicate_override_log (
            company_id, user_id, entity, candidate_label, matched_ids, max_score, reasons
          ) VALUES (
            ${companyA}::uuid, ${tenantUser}, 'stock_item', 'evil', '{}', 0.9, '["idor"]'::jsonb
          )
        `),
      ),
    ).rejects.toThrow();
  });

  it("resolves duplicate company records cleanly", async () => {
    const u = await stockMasters.createUnit(scopeA, {
      name: `Box Pack ${stamp}`,
      symbol: `BP${String(stamp).slice(-4)}`,
      isSimple: true,
    });
    expect(u.id).toBeTruthy();

    await resolveCompanyDuplicate(scopeA, {
      entity: "unit",
      action: "rename",
      targetId: u.id,
      newName: `Master Box ${stamp}`,
    });

    const summary = await listCompanyDuplicates(scopeA);
    expect(Array.isArray(summary.groups)).toBe(true);
    expect(summary.indexStatuses.length).toBeGreaterThanOrEqual(8);
  });

  it("meets latency budget p95 < 80ms across 50 warm checkDuplicates calls", async () => {
    // Seed 25 items in Company B for realistic trigram work
    const unitB = (await stockMasters.listUnits(scopeB))[0]!.id;
    for (let i = 0; i < 20; i++) {
      await stockMasters.createItem(scopeB, {
        name: `Benchmark Bearing SKF ${i}00 ${stamp}`,
        unitId: unitB,
      });
    }
    // Warm up caches
    await checkDuplicates(scopeB, "stock_item", {
      name: `Benchmark Bearing SKF 100 ${stamp}`,
    });

    const durations: number[] = [];
    for (let i = 0; i < 50; i++) {
      const start = performance.now();
      await checkDuplicates(scopeB, "stock_item", {
        name: `Benchmark Bearing SKF ${i % 20}5 ${stamp}`,
      });
      durations.push(performance.now() - start);
    }
    durations.sort((a, b) => a - b);
    const p50 = durations[Math.floor(durations.length * 0.5)]!;
    const p95 = durations[Math.floor(durations.length * 0.95)]!;
    console.log(
      `[M1 benchmark] checkDuplicates 50 runs: p50=${p50.toFixed(1)}ms p95=${p95.toFixed(1)}ms`,
    );
    expect(p95).toBeLessThan(80);
  });
});
