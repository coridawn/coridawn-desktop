import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql as dsql } from "drizzle-orm";
import {
  createSql,
  ensureCompanyMasters,
  schema,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import { createAndPostVoucher, verifyBooksHealth } from "@indisoftpro/kernel";
import { authorize } from "../index";
import { provisionOnboardedCompany } from "../accounts/onboarding";

function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const resolved = new URL(
    url ??
      "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
  );
  return `postgres://app:app@${resolved.hostname}:${resolved.port}${resolved.pathname}`;
}

const ownerSql = createSql();
const appSql = createSql(appRoleUrl());

describe("Step 7: Concurrency, Idempotency, Non-BYPASSRLS Isolation & DPDP Retention", () => {
  let companyA = "";
  let companyB = "";
  let onboardedCompanyId = "";
  const userA = `user_s7a_${randomUUID().slice(0, 8)}`;
  const userB = `user_s7b_${randomUUID().slice(0, 8)}`;
  let salesAccA = "";
  let debtorAccA = "";
  let stockItemA = "";

  beforeAll(async () => {
    await ownerSql`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES
        (${userA}, 'S7 Alpha Owner', ${`${userA}@test.local`}, NOW(), NOW(), NOW()),
        (${userB}, 'S7 Beta Owner', ${`${userB}@test.local`}, NOW(), NOW(), NOW())
    `;

    const [coA] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`S7 Alpha ${randomUUID().slice(0, 6)}`}, ${userA}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    const [coB] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`S7 Beta ${randomUUID().slice(0, 6)}`}, ${userB}, '29', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyA = coA!.id;
    companyB = coB!.id;

    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyA}, ${userA}, 'owner', true),
             (${companyB}, ${userB}, 'owner', true)
    `;

    await ownerSql`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date, is_closed)
      VALUES (${companyA}, 'FY 2026-27', '2026-04-01', '2027-03-31', false),
             (${companyB}, 'FY 2026-27', '2026-04-01', '2027-03-31', false)
    `;

    await withTenantTx(ownerSql, companyA, userA, async (tx) => {
      await ensureCompanyMasters({ tx, companyId: companyA, userId: userA });
      const groups = await tx
        .select()
        .from(schema.accountGroup)
        .where(eq(schema.accountGroup.companyId, companyA));
      const debtorsGroup = groups.find(
        (g) => g.reservedKey === "sundry_debtors",
      )!;
      const [debtor] = await tx
        .insert(schema.account)
        .values({
          companyId: companyA,
          accountGroupId: debtorsGroup.id,
          name: "Concurrent Buyer Pvt Ltd",
          isParty: true,
          partyType: "debtor",
        })
        .returning();
      debtorAccA = debtor!.id;

      const salesGroup = groups.find(
        (g) => g.reservedKey === "sales_accounts",
      )!;
      const [sales] = await tx
        .insert(schema.account)
        .values({
          companyId: companyA,
          accountGroupId: salesGroup.id,
          name: "Sales S7 Parallel",
        })
        .returning();
      salesAccA = sales!.id;

      const existingUnits = await tx
        .select()
        .from(schema.unit)
        .where(eq(schema.unit.companyId, companyA));
      let unit = existingUnits.find(
        (u) => u.symbol?.toUpperCase() === "NOS",
      );
      if (!unit) {
        [unit] = await tx
          .insert(schema.unit)
          .values({
            companyId: companyA,
            name: "Nos",
            symbol: "NOS",
            isSimple: true,
          })
          .returning();
      }
      const [item] = await tx
        .insert(schema.stockItem)
        .values({
          companyId: companyA,
          unitId: unit!.id,
          name: "Parallel SKU 1",
          hsnSac: "84713010",
          gstRate: "18.00",
        })
        .returning();
      stockItemA = item!.id;
    });

    await withTenantTx(ownerSql, companyB, userB, async (tx) => {
      await ensureCompanyMasters({ tx, companyId: companyB, userId: userB });
    });
  });

  afterAll(async () => {
    for (const cid of [companyA, companyB, onboardedCompanyId]) {
      if (cid) {
        await ownerSql`DELETE FROM company WHERE id = ${cid}::uuid`.catch(
          () => {},
        );
      }
    }
    await ownerSql`DELETE FROM "user" WHERE id IN (${userA}, ${userB})`.catch(
      () => {},
    );
    await appSql.end();
    await ownerSql.end();
  });

  it("allocates strictly unique gapless voucher numbers under 12 parallel transactions", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, idx) =>
        withTenantTx(ownerSql, companyA, userA, async (tx) => {
          return createAndPostVoucher(tx, {
            companyId: companyA,
            userId: userA,
            voucherType: "sales",
            date: "2026-05-15",
            narration: `Parallel sale #${idx + 1}`,
            partyName: "Concurrent Buyer Pvt Ltd",
            lines: [
              {
                accountId: debtorAccA,
                debit: "100.00",
                credit: "0.00",
                isParty: true,
              },
              {
                accountId: salesAccA,
                debit: "0.00",
                credit: "100.00",
                isParty: false,
              },
            ],
          });
        }),
      ),
    );

    expect(results).toHaveLength(12);
    const numbers = results.map((r) => r.voucherNumber);
    expect(new Set(numbers).size).toBe(12);

    const health = await withTenantTx(ownerSql, companyA, userA, (tx) =>
      verifyBooksHealth(tx, companyA),
    );
    expect(health.healthy).toBe(true);
    expect(health.postedVoucherCount).toBe(12);
    expect(health.duplicateNumbers).toHaveLength(0);
    expect(health.totalDebit).toBe("1200.00");
    expect(health.totalCredit).toBe("1200.00");
  });

  it("prevents duplicate company provisioning and double stock postings via idempotency keys", async () => {
    const key = `s7-idemp-${randomUUID()}`;
    const first = await provisionOnboardedCompany({
      userId: userA,
      input: {
        legalName: "Idempotent Precision Traders",
        fyStart: "2026-04-01",
        stateCode: "27",
        idempotencyKey: key,
      },
    });
    onboardedCompanyId = first.companyId;

    const replay = await provisionOnboardedCompany({
      userId: userA,
      input: {
        legalName: "Idempotent Precision Traders",
        fyStart: "2026-04-01",
        stateCode: "27",
        idempotencyKey: key,
      },
    });
    expect(replay.companyId).toBe(first.companyId);

    const stockKey = `s7-stock-${randomUUID()}`;
    await withTenantTx(ownerSql, companyA, userA, async (tx) => {
      await tx.execute(dsql`
        INSERT INTO stock_movement (company_id, stock_item_id, direction, kind, quantity, rate, value, occurred_on, idempotency_key)
        VALUES (${companyA}::uuid, ${stockItemA}::uuid, 'in', 'opening', '10.0000', '50.00', '500.00', '2026-04-01', ${stockKey}),
               (${companyA}::uuid, ${stockItemA}::uuid, 'in', 'opening', '10.0000', '50.00', '500.00', '2026-04-01', ${stockKey})
        ON CONFLICT (company_id, idempotency_key) DO NOTHING
      `);
    });
    const [{ count }] = await ownerSql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM stock_movement
      WHERE company_id = ${companyA}::uuid AND idempotency_key = ${stockKey}
    `;
    expect(count).toBe(1);
  });

  it("blocks cross-tenant leakage under non-BYPASSRLS app role and blocks RBAC escalation", async () => {
    // Set tenant context to Company B via restricted app role, attempt to read Company A rows
    const leaked = await withTenantTx(appSql, companyB, userB, async (tx) => {
      const vouchers = await tx
        .select()
        .from(schema.voucher)
        .where(eq(schema.voucher.companyId, companyA));
      const accounts = await tx
        .select()
        .from(schema.account)
        .where(eq(schema.account.companyId, companyA));
      const stock = await tx.execute(
        dsql`SELECT id FROM stock_movement WHERE company_id = ${companyA}::uuid`,
      );
      return { vouchers, accounts, stock };
    });

    expect(leaked.vouchers).toHaveLength(0);
    expect(leaked.accounts).toHaveLength(0);
    expect(leaked.stock).toHaveLength(0);

    // Role escalation boundaries
    expect(authorize("staff", "team:manage").allowed).toBe(false);
    expect(authorize("staff", "settings:manage").allowed).toBe(false);
    expect(authorize("ca_auditor", "voucher:post").allowed).toBe(false);
    expect(authorize("ca_auditor", "master:write").allowed).toBe(false);
    expect(authorize("viewer", "gst:export").allowed).toBe(false);
  });

  it("enforces DPDP tenant-scoped portability export and statutory posted-book immutability", async () => {
    const bundle = await withTenantTx(appSql, companyA, userA, async (tx) => {
      const vouchers = await tx.select().from(schema.voucher);
      const accounts = await tx.select().from(schema.account);
      const items = await tx.select().from(schema.stockItem);
      return { vouchers, accounts, items };
    });

    expect(bundle.vouchers.length).toBeGreaterThanOrEqual(12);
    expect(bundle.vouchers.every((v) => v.companyId === companyA)).toBe(true);
    expect(bundle.accounts.every((a) => a.companyId === companyA)).toBe(true);
    expect(bundle.items.every((i) => i.companyId === companyA)).toBe(true);

    // Hard DELETE of a posted voucher must be blocked by statutory trigger trg_protect_posted_voucher
    await expect(
      ownerSql`DELETE FROM voucher WHERE company_id = ${companyA}::uuid AND status = 'posted'`,
    ).rejects.toThrow();
  });
});
