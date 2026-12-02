import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
  withUserTx,
} from "@indisoftpro/db";
import { runImport, stageTallyXml } from "../migration/commit";

const url = process.env.DATABASE_URL;
const owner = `master-upsert-${Date.now()}`;

let sqlClient: ReturnType<typeof createSql>;
let appSql: ReturnType<typeof createSql>;
let companyId = "";
let jobId = "";
let seededUnitId = "";
let existingBankChargesId = "";

describe("Tally master upsert deduplication & seeded default preservation", () => {
  beforeAll(async () => {
    validateDbTarget(url);
    sqlClient = createSql(url);
    appSql = createSql(url!.replace(/\/\/[^:]+:[^@]+@/, "//app:app@"));

    await sqlClient.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${owner}, true)`;
      const [company] = await tx`
        INSERT INTO company (legal_name, owner_user_id)
        VALUES (${`Synthetic Master Upsert ${owner}`}, ${owner})
        RETURNING id
      `;
      if (!company) throw new Error("could not create test company");
      companyId = String(company.id);

      await tx`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${company.id}, ${owner}, 'owner', true)
      `;
      await tx`
        INSERT INTO fiscal_year (company_id, name, start_date, end_date, is_closed)
        VALUES (${company.id}, 'FY 2026-27', '2026-04-01'::date, '2027-03-31'::date, false)
      `;
    });

    let seededUnitName = "";
    let seededUnitSymbol = "";
    await withTenantTx(sqlClient, companyId, owner, async (tx) => {
      await seedCompanyMasters({ tx, companyId });

      // Query the default MTR unit seeded by seedCompanyMasters
      const [existingUnit] = (await tx.execute(sql`
        SELECT id::text AS id, name, symbol FROM unit
        WHERE company_id = ${companyId} AND public.norm_dup_id(symbol) = 'MTR'
        LIMIT 1
      `)) as Array<{ id: string; name: string; symbol: string | null }>;
      seededUnitId = existingUnit!.id;
      seededUnitName = existingUnit!.name;
      seededUnitSymbol = existingUnit!.symbol ?? "";

      const [existingGodown] = (await tx.execute(sql`
        SELECT id::text AS id FROM godown WHERE company_id = ${companyId} AND public.norm_dup_key(name) = 'main location' LIMIT 1
      `)) as Array<{ id: string }>;
      if (!existingGodown) {
        await tx.execute(sql`
          INSERT INTO godown (company_id, name, code, is_default, is_primary, is_active)
          VALUES (${companyId}, 'Main Location', 'MAINLOC', true, true, true)
        `);
      }

      const [existingCur] = (await tx.execute(sql`
        SELECT id::text AS id FROM currency_master WHERE company_id = ${companyId} AND public.norm_dup_key(name) = 'inr' LIMIT 1
      `)) as Array<{ id: string }>;
      if (!existingCur) {
        await tx.execute(sql`
          INSERT INTO currency_master (company_id, name, symbol, formal_name, decimal_places, is_base)
          VALUES (${companyId}, 'INR', '₹', 'Indian Rupees', 2, true)
        `);
      }

      const [existingBankChg] = (await tx.execute(sql`
        SELECT id::text AS id FROM account
        WHERE company_id = ${companyId} AND lower(trim(name)) = 'bank charges' AND is_archived = false
        LIMIT 1
      `)) as Array<{ id: string }>;
      if (existingBankChg) {
        existingBankChargesId = existingBankChg.id;
      } else {
        const [expGroup] = (await tx.execute(sql`
          SELECT id::text AS id FROM account_group
          WHERE company_id = ${companyId} AND reserved_key = 'indirect_expenses'
          LIMIT 1
        `)) as Array<{ id: string }>;
        const [existingAcc] = (await tx.execute(sql`
          INSERT INTO account (company_id, name, account_group_id, is_system, is_predefined)
          VALUES (${companyId}, 'Bank Charges', ${expGroup!.id}, false, false)
          RETURNING id::text AS id
        `)) as Array<{ id: string }>;
        existingBankChargesId = existingAcc!.id;
      }
    });
    expect(seededUnitId).toBeTruthy();
    expect(seededUnitName).toBeTruthy();
    expect(seededUnitSymbol.toUpperCase()).toBe("MTR");

    jobId = await withUserTx(appSql, owner, async (tx) => {
      const inserted = (await tx.execute(sql`
        INSERT INTO import_job (user_id, company_id, source_type, stage, source_company, tally_meta, expires_at)
        VALUES (${owner}, ${companyId}, 'tally_bridge', 'receiving', 'master upsert test', '{}'::jsonb,
                NOW() + interval '1 day')
        RETURNING id
      `)) as unknown as Array<{ id: string }>;
      return String(inserted[0]!.id);
    });
  }, 60_000);

  afterAll(async () => {
    if (jobId) await sqlClient`DELETE FROM import_job WHERE id = ${jobId}`;
    if (companyId) {
      await sqlClient`DELETE FROM membership WHERE company_id = ${companyId}`;
      await sqlClient`DELETE FROM fiscal_year WHERE company_id = ${companyId}`;
      await sqlClient`DELETE FROM company WHERE id = ${companyId}`;
    }
    await sqlClient.end();
    await appSql.end();
  }, 60_000);

  it("reuses seeded MTR unit when Tally sends Mtr without 23505 and preserves predefined masters", async () => {
    const unitXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <UNIT NAME="Mtr"><NAME>Mtr</NAME><GUID>guid-unit-mtr-1</GUID><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>2</DECIMALPLACES></UNIT>
      <UNIT NAME="Box of 10 Mtr"><NAME>Box of 10 Mtr</NAME><GUID>guid-unit-box-2</GUID><ISSIMPLEUNIT>No</ISSIMPLEUNIT><BASEUNITS>Mtr</BASEUNITS><ADDITIONALUNITS>Mtr</ADDITIONALUNITS><CONVERSION>10</CONVERSION></UNIT>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const godownXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <GODOWN NAME="Main  Location."><NAME>Main  Location.</NAME><GUID>guid-gd-main-1</GUID></GODOWN>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const vtXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHERTYPE NAME="Sales"><NAME>Sales</NAME><GUID>guid-vt-sales-1</GUID><PARENT>Sales</PARENT></VOUCHERTYPE>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const currencyXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <CURRENCY NAME="INR"><NAME>INR</NAME><GUID>guid-cur-inr-1</GUID><ORIGINALNAME>Indian Rupees</ORIGINALNAME></CURRENCY>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const groupXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <GROUP NAME="Regional Trade Debtors"><NAME>Regional Trade Debtors</NAME><PARENT>Sundry Debtors</PARENT><GUID>guid-grp-1</GUID></GROUP>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const stockGroupXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKGROUP NAME="Electricals"><NAME>Electricals</NAME><PARENT>Primary</PARENT><GUID>guid-sg-1</GUID></STOCKGROUP>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const stockCatXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKCATEGORY NAME="Heavy Duty"><NAME>Heavy Duty</NAME><PARENT>Primary</PARENT><GUID>guid-sc-1</GUID></STOCKCATEGORY>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const costCentreXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <COSTCENTRE NAME="North Plant"><NAME>North Plant</NAME><PARENT>Primary</PARENT><GUID>guid-cc-1</GUID></COSTCENTRE>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const stockXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKITEM NAME="Synthetic Cable Roll"><NAME>Synthetic Cable Roll</NAME><PARENT>Electricals</PARENT><CATEGORY>Heavy Duty</CATEGORY><GUID>guid-stk-cable-1</GUID><BASEUNITS>Mtr</BASEUNITS></STOCKITEM>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const ledgerXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <LEDGER NAME="Bank Charges"><NAME>Bank Charges</NAME><PARENT>Indirect Expenses</PARENT><GUID>guid-led-bankchg-1</GUID></LEDGER>
      <LEDGER NAME="Synthetic Cable Buyer"><NAME>Synthetic Cable Buyer</NAME><PARENT>Regional Trade Debtors</PARENT><GUID>guid-led-buyer-1</GUID></LEDGER>
      <LEDGER NAME="Synthetic Local Sales"><NAME>Synthetic Local Sales</NAME><PARENT>Sales Accounts</PARENT><GUID>guid-led-sales-1</GUID></LEDGER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const voucherXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER VCHTYPE="Sales" ACTION="Create">
        <GUID>guid-vch-all10-1</GUID>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>MU-001</VOUCHERNUMBER>
        <DATE>20260415</DATE>
        <PARTYLEDGERNAME>Synthetic Cable Buyer</PARTYLEDGERNAME>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Synthetic Cable Buyer</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-1000.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Synthetic Local Sales</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>1000.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    await withTenantTx(appSql, companyId, owner, async (tx) => {
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "unit",
        xml: unitXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "godown",
        xml: godownXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "voucher_type",
        xml: vtXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "currency",
        xml: currencyXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "account_group",
        xml: groupXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "stock_group",
        xml: stockGroupXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "stock_category",
        xml: stockCatXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "cost_centre",
        xml: costCentreXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "stock_item",
        xml: stockXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "ledger",
        xml: ledgerXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "voucher",
        xml: voucherXml,
      });
    });

    const res = await withTenantTx(appSql, companyId, owner, (tx) =>
      runImport(tx, { jobId, userId: owner, companyId }),
    );
    expect(res.quarantined).toBe(0);
    expect(res.vouchers.committed).toBe(1);

    await withTenantTx(appSql, companyId, owner, async (tx) => {
      const unitRows = (await tx.execute(sql`
        SELECT id::text AS id, name, symbol, tally_guid AS "tallyGuid", seed_source AS "seedSource", import_job_id::text AS "importJobId"
        FROM unit WHERE company_id = ${companyId} ORDER BY created_at ASC
      `)) as Array<{
        id: string;
        name: string;
        symbol: string | null;
        tallyGuid: string | null;
        seedSource: string | null;
        importJobId: string | null;
      }>;

      const mtrRow = unitRows.find((u) => u.id === seededUnitId);
      expect(mtrRow).toBeDefined();
      expect(mtrRow?.seedSource).toBe("product_default");
      expect(mtrRow?.tallyGuid).toBe("guid-unit-mtr-1");
      expect(mtrRow?.importJobId).toBeNull();
      expect(
        unitRows.filter((u) => u.symbol?.toUpperCase() === "MTR"),
      ).toHaveLength(1);

      const [stockRow] = (await tx.execute(sql`
        SELECT unit_id::text AS "unitId" FROM stock_item
        WHERE company_id = ${companyId} AND name = 'Synthetic Cable Roll'
      `)) as Array<{ unitId: string | null }>;
      expect(stockRow?.unitId).toBe(seededUnitId);

      const [salesVt] = (await tx.execute(sql`
        SELECT numbering_prefix AS prefix, is_predefined AS predefined, tally_guid AS "tallyGuid"
        FROM voucher_type WHERE company_id = ${companyId} AND name = 'Sales'
      `)) as Array<{
        prefix: string | null;
        predefined: boolean;
        tallyGuid: string | null;
      }>;
      expect(salesVt?.predefined).toBe(true);
      expect(salesVt?.prefix).toBe("SLS/");
      expect(salesVt?.tallyGuid).toBe("guid-vt-sales-1");

      const [bankChg] = (await tx.execute(sql`
        SELECT id::text AS id, tally_guid AS "tallyGuid", import_job_id::text AS "importJobId"
        FROM account WHERE id = ${existingBankChargesId}
      `)) as Array<{
        id: string;
        tallyGuid: string | null;
        importJobId: string | null;
      }>;
      expect(bankChg?.tallyGuid).toBe("guid-led-bankchg-1");
      expect(bankChg?.importJobId).toBeNull();
    });
  }, 60_000);
});
