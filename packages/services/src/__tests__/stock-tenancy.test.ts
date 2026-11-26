import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import { createStockMasters } from "../stock/masters";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
/** The app role is NOSUPERUSER / NOBYPASSRLS, so RLS really applies here. */
const appRole = createSql(appRoleUrl());
const masters = createStockMasters();
const stamp = Date.now();
const tenant = `tenancy-${stamp}`;

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let mine: ReportScope;
let theirs: ReportScope;
let alienItemId = "";

function appRoleUrl(): string {
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}

async function newCompany(name: string): Promise<string> {
  const created = (await owner`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`${name} ${stamp}`}, ${tenant}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  const id = created[0]!.id;
  await withTenantTx(owner, id, tenant, (tx) =>
    seedCompanyMasters({ tx, companyId: id }),
  );
  return id;
}

/** A count read through the app role inside one tenant's context. */
async function countUnder(
  context: ReportScope,
  query: (target: string) => ReturnType<typeof sql>,
  target: string,
): Promise<string> {
  return withTenantTx(
    appRole,
    context.companyId,
    context.userId,
    async (tx) => {
      const rows = await tx.execute<{ n: string }>(query(target));
      return rows[0]!.n;
    },
  );
}

const COUNTS = {
  stock_movement: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM stock_movement
        WHERE company_id = ${target}::uuid`,
  stock_config: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM stock_config
        WHERE company_id = ${target}::uuid`,
  message_draft: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM message_draft
        WHERE company_id = ${target}::uuid`,
};

beforeAll(async () => {
  mine = {
    companyId: await newCompany("Stock Tenancy Home"),
    userId: tenant,
    period,
  };
  theirs = {
    companyId: await newCompany("Stock Tenancy Other"),
    userId: tenant,
    period,
  };

  const theirUnit = await masters.createUnit(theirs, {
    name: "Crate",
    symbol: "CRT",
    isSimple: true,
  });
  const theirItem = await masters.createItem(theirs, {
    name: "Their Bolt",
    unitId: theirUnit.id,
  });
  alienItemId = theirItem.id;

  // One row in each new table, written as the owner so it definitely exists.
  await owner`
    INSERT INTO stock_config (company_id)
    VALUES (${theirs.companyId}::uuid)`;
  await owner`
    INSERT INTO message_draft (company_id, body, created_by, amount_due)
    VALUES (${theirs.companyId}::uuid, 'Reminder body', ${tenant}, 100.00)`;
  await owner`
    INSERT INTO stock_movement
      (company_id, stock_item_id, direction, kind, quantity, rate, value,
       occurred_on, idempotency_key)
    VALUES (${theirs.companyId}::uuid, ${theirItem.id}::uuid, 'in', 'document',
            1, 10.0000, 10.00, DATE '2026-04-10', ${`alien-${stamp}`})`;
});

describe("cross-company denial on the new stock tables", () => {
  it("hides and refuses another company's rows on every new table", async () => {
    for (const table of Object.keys(COUNTS)) {
      const read = COUNTS[table]!;

      // The rows are real: their own tenant sees exactly one.
      await expect(countUnder(theirs, read, theirs.companyId)).resolves.toBe(
        "1",
      );

      // Our tenant's context cannot see them at all.
      await expect(countUnder(mine, read, theirs.companyId)).resolves.toBe("0");
    }

    const foreign = theirs.companyId;
    const writes = [
      sql`
        INSERT INTO stock_config (company_id)
        VALUES (${foreign}::uuid)
        ON CONFLICT (company_id) DO UPDATE SET updated_at = NOW()`,
      sql`
        INSERT INTO message_draft (company_id, body, created_by)
        VALUES (${foreign}::uuid, 'Crossed the line', ${tenant})`,
      sql`
        INSERT INTO stock_movement
          (company_id, stock_item_id, direction, kind, quantity, occurred_on,
           idempotency_key)
        VALUES (${foreign}::uuid, ${alienItemId}::uuid, 'in', 'document', 1,
                DATE '2026-04-11', ${`crossed-${stamp}`})`,
    ];
    for (const statement of writes) {
      expect(await reasonOfRejected(statement)).toMatch(/row-level security/);
    }
  });
});

/** Drizzle wraps the server error, so the policy refusal lives on `cause`. */
async function reasonOfRejected(
  statement: ReturnType<typeof sql>,
): Promise<string> {
  try {
    await withTenantTx(appRole, mine.companyId, mine.userId, (tx) =>
      tx.execute(statement),
    );
  } catch (error) {
    const cause = (error as { cause?: Error }).cause;
    return cause?.message ?? String(error);
  }
  throw new Error("Expected the foreign write to be refused.");
}
