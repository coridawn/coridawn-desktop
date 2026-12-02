import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import {
  approveBridgeBatch,
  completeBridgeSyncJob,
  enqueueBridgeSyncJob,
  undoBridgeBatch,
} from "../bridge/index";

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

describe("Bridge v2 Approve & Undo with Seeded Master Collisions", () => {
  let companyId = "";
  let userId = "";
  let seededMtrUnitId = "";
  let preExistingAccountId = "";

  beforeAll(async () => {
    userId = `mu_user_${randomUUID().slice(0, 8)}`;
    const [co] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Synthetic Master Collide Co ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;

    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
      VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
    `;

    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      const existingFy = await tx
        .select({ id: schema.fiscalYear.id })
        .from(schema.fiscalYear)
        .where(drizzleSql`${schema.fiscalYear.companyId} = ${companyId}::uuid`)
        .limit(1);
      if (existingFy.length === 0) {
        await tx.insert(schema.fiscalYear).values({
          companyId,
          name: "FY 2026-27",
          startDate: "2026-04-01",
          endDate: "2027-03-31",
          isClosed: false,
        });
      }

      const [mtr] = (await tx.execute(drizzleSql`
        SELECT id::text AS id FROM unit
        WHERE company_id = ${companyId}::uuid AND public.norm_dup_id(symbol) = 'MTR'
        LIMIT 1
      `)) as Array<{ id: string }>;
      seededMtrUnitId = mtr!.id;

      await tx.execute(drizzleSql`
        INSERT INTO currency_master (company_id, name, symbol, formal_name, decimal_places, is_base)
        SELECT ${companyId}::uuid, 'INR', '₹', 'Indian Rupees', 2, true
        WHERE NOT EXISTS (
          SELECT 1 FROM currency_master WHERE company_id = ${companyId}::uuid AND public.norm_dup_key(name) = 'inr'
        )
      `);

      await tx.execute(drizzleSql`
        INSERT INTO godown (company_id, name, code, is_default, is_primary, is_active)
        SELECT ${companyId}::uuid, 'Main Location', 'MAINLOC', true, true, true
        WHERE NOT EXISTS (
          SELECT 1 FROM godown WHERE company_id = ${companyId}::uuid AND public.norm_dup_key(name) = 'main location'
        )
      `);

      const [expGrp] = (await tx.execute(drizzleSql`
        SELECT id::text AS id FROM account_group
        WHERE company_id = ${companyId}::uuid AND reserved_key = 'indirect_expenses'
        LIMIT 1
      `)) as Array<{ id: string }>;
      const [acct] = (await tx.execute(drizzleSql`
        INSERT INTO account (company_id, name, account_group_id, is_system, is_predefined)
        VALUES (${companyId}::uuid, 'Office Supplies', ${expGrp!.id}::uuid, false, false)
        RETURNING id::text AS id
      `)) as Array<{ id: string }>;
      preExistingAccountId = acct!.id;
    });
  }, 60_000);

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
  });

  it("approves Mtr colliding with seeded MTR without 23505 and leaves seeded/pre-existing masters intact on undo", async () => {
    const enq = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });

    const staged = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: enq.jobId,
      cursorAfter: 5,
      xmlBlobs: [
        {
          entity: "account_group",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <GROUP NAME="Trade Distributors"><NAME>Trade Distributors</NAME><PARENT>Sundry Debtors</PARENT><GUID>b2-grp-1</GUID></GROUP>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "unit",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <UNIT NAME="Mtr"><NAME>Mtr</NAME><GUID>b2-mtr-guid-1</GUID><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>2</DECIMALPLACES></UNIT>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "currency",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <CURRENCY NAME="INR"><NAME>INR</NAME><GUID>b2-cur-inr-1</GUID><ORIGINALNAME>Indian Rupees</ORIGINALNAME></CURRENCY>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "godown",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <GODOWN NAME="Main Location"><NAME>Main Location</NAME><GUID>b2-gd-main-1</GUID></GODOWN>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "stock_group",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <STOCKGROUP NAME="Cables"><NAME>Cables</NAME><PARENT>Primary</PARENT><GUID>b2-sg-1</GUID></STOCKGROUP>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "stock_category",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <STOCKCATEGORY NAME="Shielded"><NAME>Shielded</NAME><PARENT>Primary</PARENT><GUID>b2-sc-1</GUID></STOCKCATEGORY>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "cost_centre",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <COSTCENTRE NAME="Warehouse Ops"><NAME>Warehouse Ops</NAME><PARENT>Primary</PARENT><GUID>b2-cc-1</GUID></COSTCENTRE>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "voucher_type",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <VOUCHERTYPE NAME="Sales"><NAME>Sales</NAME><PARENT>Sales</PARENT><GUID>b2-vt-sales-1</GUID></VOUCHERTYPE>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "ledger",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <LEDGER NAME="Office Supplies"><NAME>Office Supplies</NAME><PARENT>Indirect Expenses</PARENT><GUID>b2-led-existing</GUID></LEDGER>
            <LEDGER NAME="Synthetic New Vendor"><NAME>Synthetic New Vendor</NAME><PARENT>Sundry Creditors</PARENT><GUID>b2-led-new-1</GUID></LEDGER>
            <LEDGER NAME="Synthetic Dist Buyer"><NAME>Synthetic Dist Buyer</NAME><PARENT>Trade Distributors</PARENT><GUID>b2-led-buyer-1</GUID></LEDGER>
            <LEDGER NAME="Synthetic Sales Account"><NAME>Synthetic Sales Account</NAME><PARENT>Sales Accounts</PARENT><GUID>b2-led-sales-1</GUID></LEDGER>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "stock_item",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <STOCKITEM NAME="Synthetic Fiber Cable"><NAME>Synthetic Fiber Cable</NAME><PARENT>Cables</PARENT><CATEGORY>Shielded</CATEGORY><GUID>b2-stk-1</GUID><BASEUNITS>Mtr</BASEUNITS></STOCKITEM>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
        {
          entity: "voucher",
          xml: `<ENVELOPE><BODY><DATA><COLLECTION>
            <VOUCHER VCHTYPE="Sales" ACTION="Create">
              <GUID>b2-vch-1</GUID>
              <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
              <VOUCHERNUMBER>B2-MU-001</VOUCHERNUMBER>
              <DATE>20260415</DATE>
              <PARTYLEDGERNAME>Synthetic Dist Buyer</PARTYLEDGERNAME>
              <ALLLEDGERENTRIES.LIST>
                <LEDGERNAME>Synthetic Dist Buyer</LEDGERNAME>
                <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                <AMOUNT>-500.00</AMOUNT>
              </ALLLEDGERENTRIES.LIST>
              <ALLLEDGERENTRIES.LIST>
                <LEDGERNAME>Synthetic Sales Account</LEDGERNAME>
                <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                <AMOUNT>500.00</AMOUNT>
              </ALLLEDGERENTRIES.LIST>
            </VOUCHER>
          </COLLECTION></DATA></BODY></ENVELOPE>`,
        },
      ],
      sql: appSql,
    });

    expect(staged.status).toBe("ready_for_approval");

    const approved = await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      sql: appSql,
    });
    expect(approved.ok).toBe(true);
    expect(approved.quarantinedCount).toBe(0);

    // Check unit reused & stock item linked
    await withTenantTx(appSql, companyId, userId, async (tx) => {
      const [u] = (await tx.execute(drizzleSql`
        SELECT id::text AS id, symbol, tally_guid AS "tallyGuid", is_active AS "isActive"
        FROM unit WHERE id = ${seededMtrUnitId}::uuid
      `)) as Array<{
        id: string;
        symbol: string;
        tallyGuid: string | null;
        isActive: boolean;
      }>;
      expect(u?.symbol.toUpperCase()).toBe("MTR");
      expect(u?.tallyGuid).toBe("b2-mtr-guid-1");
      expect(u?.isActive).toBe(true);

      const [si] = (await tx.execute(drizzleSql`
        SELECT unit_id::text AS "unitId" FROM stock_item
        WHERE company_id = ${companyId}::uuid AND name = 'Synthetic Fiber Cable'
      `)) as Array<{ unitId: string | null }>;
      expect(si?.unitId).toBe(seededMtrUnitId);
    });

    // Undo batch: seeded unit & pre-existing account stay active; newly created Tally ledger/item are archived
    await undoBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      reason: "Test rollback",
      sql: appSql,
    });

    await withTenantTx(appSql, companyId, userId, async (tx) => {
      const [u] = (await tx.execute(drizzleSql`
        SELECT is_active AS "isActive", symbol FROM unit WHERE id = ${seededMtrUnitId}::uuid
      `)) as Array<{ isActive: boolean; symbol: string }>;
      expect(u?.isActive).toBe(true);
      expect(u?.symbol.toUpperCase()).toBe("MTR");

      const [existingAcc] = (await tx.execute(drizzleSql`
        SELECT is_archived AS "isArchived" FROM account WHERE id = ${preExistingAccountId}::uuid
      `)) as Array<{ isArchived: boolean }>;
      expect(existingAcc?.isArchived).toBe(false);

      const [newAcc] = (await tx.execute(drizzleSql`
        SELECT is_archived AS "isArchived" FROM account
        WHERE company_id = ${companyId}::uuid AND name = 'Synthetic New Vendor'
      `)) as Array<{ isArchived: boolean }>;
      expect(newAcc?.isArchived).toBe(true);

      const [newItem] = (await tx.execute(drizzleSql`
        SELECT is_active AS "isActive" FROM stock_item
        WHERE company_id = ${companyId}::uuid AND name = 'Synthetic Fiber Cable'
      `)) as Array<{ isActive: boolean }>;
      expect(newItem?.isActive).toBe(false);
    });
  }, 60_000);
});
