import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  createSql,
  validateDbTarget,
  withTenantTx,
  withUserTx,
} from "@indisoftpro/db";
import { runImport, stageTallyXml } from "../migration/commit";
import { REASON_MESSAGES, type ReasonCode } from "../migration/types";
import { SAMPLE_COLLECTIONS } from "./fixtures/tally-sample";

const url = process.env.DATABASE_URL;
const owner = `b0a-bugs-${Date.now()}`;

let sqlClient: ReturnType<typeof createSql>;
let appSql: ReturnType<typeof createSql>;
const companyIds: string[] = [];
const jobIds: string[] = [];

async function createCompanyWithFy(label: string): Promise<string> {
  let companyId = "";
  await sqlClient.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${owner}, true)`;
    const [company] = await tx`
      INSERT INTO company (legal_name, owner_user_id) VALUES (${label}, ${owner}) RETURNING id
    `;
    if (!company) throw new Error("Failed to create test company");
    companyId = String(company.id);
    companyIds.push(companyId);
    await tx`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyId}, ${owner}, 'owner', true)
    `;
    await tx`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date, is_closed)
      VALUES (${companyId}, 'FY 2026-27', '2026-04-01'::date, '2027-03-31'::date, false)
    `;
  });
  return companyId;
}

async function createJob(companyId: string): Promise<string> {
  const id = await withUserTx(appSql, owner, async (tx) => {
    const rows = (await tx.execute(sql`
      INSERT INTO import_job (user_id, company_id, source_type, stage, source_company, tally_meta, expires_at)
      VALUES (${owner}, ${companyId}, 'tally_bridge', 'receiving', 'B0a Regression Co', '{}'::jsonb, NOW() + interval '1 day')
      RETURNING id
    `)) as unknown as Array<{ id: string }>;
    return String(rows[0]!.id);
  });
  jobIds.push(id);
  return id;
}

describe("B0a: kernel migration bugfixes regression suite", () => {
  beforeAll(async () => {
    validateDbTarget(url);
    sqlClient = createSql(url);
    appSql = createSql(url!.replace(/\/\/[^:]+:[^@]+@/, "//app:app@"));
  }, 60_000);

  afterAll(async () => {
    for (const id of jobIds) {
      await sqlClient`DELETE FROM import_job WHERE id = ${id}`;
    }
    for (const id of companyIds) {
      await sqlClient`DELETE FROM membership WHERE company_id = ${id}`;
      await sqlClient`DELETE FROM fiscal_year WHERE company_id = ${id}`;
      await sqlClient`DELETE FROM company WHERE id = ${id}`;
    }
    await sqlClient.end();
    await appSql.end();
  }, 60_000);

  it("1. includes NEGATIVE_OPENING_STOCK in ReasonCode and REASON_MESSAGES", () => {
    const code: ReasonCode = "NEGATIVE_OPENING_STOCK" as ReasonCode;
    expect(REASON_MESSAGES[code]).toBeTruthy();
    expect(typeof REASON_MESSAGES[code]).toBe("string");
  });

  it("2. maps account_opening_bill using Tally debit-negative convention (negative -> Dr, positive -> Cr)", async () => {
    const companyId = await createCompanyWithFy(`B0a Opening Bill ${owner}`);
    const jobId = await createJob(companyId);

    const groupsXml = SAMPLE_COLLECTIONS.find(
      (c) => c.entity === "account_group",
    )!.xml;
    const ledgersXml = `<ENVELOPE>
  <HEADER><VERSION>1</VERSION><TALLYREQUEST>Export Data</TALLYREQUEST><TYPE>Data</TYPE><ID>List of Ledgers</ID></HEADER>
  <BODY><DATA><TALLYMESSAGE>
    <LEDGER NAME="Debtor Co" RESERVEDNAME="">
      <PARENT>Sundry Debtors</PARENT>
      <OPENINGBALANCE>-12500.00</OPENINGBALANCE>
      <CLOSINGBALANCE>-12500.00</CLOSINGBALANCE>
      <ISBILLWISEON>Yes</ISBILLWISEON>
      <BILLALLOCATIONS.LIST>
        <NAME>INV-DR-001</NAME>
        <BILLTYPE>New Ref</BILLTYPE>
        <AMOUNT>-12500.00</AMOUNT>
      </BILLALLOCATIONS.LIST>
    </LEDGER>
    <LEDGER NAME="Creditor Co" RESERVEDNAME="">
      <PARENT>Sundry Creditors</PARENT>
      <OPENINGBALANCE>8400.00</OPENINGBALANCE>
      <CLOSINGBALANCE>8400.00</CLOSINGBALANCE>
      <ISBILLWISEON>Yes</ISBILLWISEON>
      <BILLALLOCATIONS.LIST>
        <NAME>BILL-CR-001</NAME>
        <BILLTYPE>New Ref</BILLTYPE>
        <AMOUNT>8400.00</AMOUNT>
      </BILLALLOCATIONS.LIST>
    </LEDGER>
  </TALLYMESSAGE></DATA></BODY>
</ENVELOPE>`;

    await withTenantTx(appSql, companyId, owner, async (tx) => {
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "account_group",
        xml: groupsXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "account",
        xml: ledgersXml,
      });
      await runImport(tx, { jobId, userId: owner, companyId });

      const bills = (await tx.execute(sql`
        SELECT bill_name, amount::text AS amount, balance_type
        FROM account_opening_bill
        WHERE company_id = ${companyId}
        ORDER BY bill_name
      `)) as unknown as Array<{
        bill_name: string;
        amount: string;
        balance_type: string;
      }>;

      expect(bills).toEqual([
        { bill_name: "BILL-CR-001", amount: "8400.00", balance_type: "Cr" },
        { bill_name: "INV-DR-001", amount: "12500.00", balance_type: "Dr" },
      ]);
    });
  }, 60_000);

  it("3. preserves cumulative totalQuarantined across re-runs without retrying quarantined vouchers", async () => {
    const companyId = await createCompanyWithFy(`B0a Quarantine ${owner}`);
    const jobId = await createJob(companyId);

    const groupsXml = SAMPLE_COLLECTIONS.find(
      (c) => c.entity === "account_group",
    )!.xml;
    const ledgersXml = SAMPLE_COLLECTIONS.find(
      (c) => c.entity === "account",
    )!.xml;
    const vouchersXml = `<ENVELOPE>
  <HEADER><VERSION>1</VERSION><TALLYREQUEST>Export Data</TALLYREQUEST><TYPE>Data</TYPE><ID>Day Book</ID></HEADER>
  <BODY><DATA><TALLYMESSAGE>
    <VOUCHER VCHTYPE="Sales" ACTION="Create">
      <DATE>20260405</DATE>
      <GUID>b0a-bad-vch-0001</GUID>
      <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
      <VOUCHERNUMBER>BAD-1</VOUCHERNUMBER>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Alpha Traders</LEDGERNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <AMOUNT>-100.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales Local</LEDGERNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <AMOUNT>50.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
  </TALLYMESSAGE></DATA></BODY>
</ENVELOPE>`;

    await withTenantTx(appSql, companyId, owner, async (tx) => {
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "account_group",
        xml: groupsXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "account",
        xml: ledgersXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "voucher",
        xml: vouchersXml,
      });

      const first = await runImport(tx, { jobId, userId: owner, companyId });
      expect(first.quarantined).toBe(1);

      // Re-run without calling retry: quarantined voucher stays quarantined in DB and in summary.
      const second = await runImport(tx, { jobId, userId: owner, companyId });
      expect(second.quarantined).toBe(1);

      const jobRows = (await tx.execute(sql`
        SELECT tally_meta->>'quarantined' AS q
        FROM import_job
        WHERE id = ${jobId}
      `)) as unknown as Array<{ q: string }>;
      expect(Number(jobRows[0]?.q)).toBe(1);
    });
  }, 60_000);

  it("4. excludes optional, post-dated, and memorandum vouchers from reconcile per-ledger movement", async () => {
    const companyId = await createCompanyWithFy(`B0a Reconcile ${owner}`);
    const jobId = await createJob(companyId);

    const groupsXml = SAMPLE_COLLECTIONS.find(
      (c) => c.entity === "account_group",
    )!.xml;
    const ledgersXml = `<ENVELOPE>
  <HEADER><VERSION>1</VERSION><TALLYREQUEST>Export Data</TALLYREQUEST><TYPE>Data</TYPE><ID>List of Ledgers</ID></HEADER>
  <BODY><DATA><TALLYMESSAGE>
    <LEDGER NAME="Cash" RESERVEDNAME="">
      <PARENT>Cash-in-hand</PARENT>
      <OPENINGBALANCE>0.00</OPENINGBALANCE>
      <CLOSINGBALANCE>-1000.00</CLOSINGBALANCE>
    </LEDGER>
    <LEDGER NAME="Sales Local" RESERVEDNAME="">
      <PARENT>Sales Accounts</PARENT>
      <OPENINGBALANCE>0.00</OPENINGBALANCE>
      <CLOSINGBALANCE>1000.00</CLOSINGBALANCE>
    </LEDGER>
  </TALLYMESSAGE></DATA></BODY>
</ENVELOPE>`;
    const vouchersXml = `<ENVELOPE>
  <HEADER><VERSION>1</VERSION><TALLYREQUEST>Export Data</TALLYREQUEST><TYPE>Data</TYPE><ID>Day Book</ID></HEADER>
  <BODY><DATA><TALLYMESSAGE>
    <VOUCHER VCHTYPE="Sales" ACTION="Create">
      <DATE>20260405</DATE>
      <GUID>b0a-posted-0001</GUID>
      <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SL-1</VOUCHERNUMBER>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Cash</LEDGERNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <AMOUNT>-1000.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales Local</LEDGERNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <AMOUNT>1000.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER VCHTYPE="Sales" ACTION="Create">
      <DATE>20260406</DATE>
      <GUID>b0a-optional-0002</GUID>
      <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SL-OPT-1</VOUCHERNUMBER>
      <ISOPTIONAL>Yes</ISOPTIONAL>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Cash</LEDGERNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <AMOUNT>-500.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales Local</LEDGERNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <AMOUNT>500.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER VCHTYPE="Sales" ACTION="Create">
      <DATE>20260420</DATE>
      <GUID>b0a-pdc-0003</GUID>
      <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SL-PDC-1</VOUCHERNUMBER>
      <ISPOSTDATED>Yes</ISPOSTDATED>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Cash</LEDGERNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <AMOUNT>-250.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales Local</LEDGERNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <AMOUNT>250.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER VCHTYPE="Memorandum" ACTION="Create">
      <DATE>20260407</DATE>
      <GUID>b0a-memo-0004</GUID>
      <VOUCHERTYPENAME>Memorandum</VOUCHERTYPENAME>
      <VOUCHERNUMBER>MEMO-1</VOUCHERNUMBER>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Cash</LEDGERNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <AMOUNT>-100.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST>
        <LEDGERNAME>Sales Local</LEDGERNAME>
        <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
        <AMOUNT>100.00</AMOUNT>
      </ALLLEDGERENTRIES.LIST>
    </VOUCHER>
  </TALLYMESSAGE></DATA></BODY>
</ENVELOPE>`;

    await withTenantTx(appSql, companyId, owner, async (tx) => {
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "account_group",
        xml: groupsXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "account",
        xml: ledgersXml,
      });
      await stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "voucher",
        xml: vouchersXml,
      });

      await runImport(tx, { jobId, userId: owner, companyId });

      const recRows = (await tx.execute(sql`
        SELECT name, source_value::text, imported_value::text, difference::text, status
        FROM import_reconciliation
        WHERE job_id = ${jobId} AND name IN ('ledger:Cash', 'ledger:Sales Local')
        ORDER BY name
      `)) as unknown as Array<{
        name: string;
        source_value: string;
        imported_value: string;
        difference: string;
        status: string;
      }>;

      expect(recRows).toEqual([
        {
          name: "ledger:Cash",
          source_value: "1000.00",
          imported_value: "1000.00",
          difference: "0.00",
          status: "matched",
        },
        {
          name: "ledger:Sales Local",
          source_value: "-1000.00",
          imported_value: "-1000.00",
          difference: "0.00",
          status: "matched",
        },
      ]);
    });
  }, 60_000);
});
