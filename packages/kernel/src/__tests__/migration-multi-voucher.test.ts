import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  createSql,
  withTenantTx,
  withUserTx,
  validateDbTarget,
} from "@indisoftpro/db";
import { runImport, stageTallyXml } from "../migration/commit";
import { SAMPLE_COLLECTIONS } from "./fixtures/tally-sample";
import { generate200VouchersXml } from "./fixtures/multi-voucher-fixture";

const url = process.env.DATABASE_URL;
const owner = `multi-voucher-${Date.now()}`;

let sqlClient: ReturnType<typeof createSql>;
let appSql: ReturnType<typeof createSql>;
let companyId = "";
let jobId = "";

describe("synthetic multi-voucher (200 vouchers) import and tie-out", () => {
  beforeAll(async () => {
    validateDbTarget(url);
    sqlClient = createSql(url);
    appSql = createSql(url!.replace(/\/\/[^:]+:[^@]+@/, "//app:app@"));

    await sqlClient.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${owner}, true)`;
      const [company] = await tx`
        INSERT INTO company (legal_name, owner_user_id) VALUES (${`Multi Voucher ${owner}`}, ${owner}) RETURNING id
      `;
      if (!company) throw new Error("could not create test company");
      companyId = String(company.id);
      await tx`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${company.id}, ${owner}, 'owner', true)`;
      await tx`
        INSERT INTO fiscal_year (company_id, name, start_date, end_date, is_closed)
        VALUES (${company.id}, 'FY 2026-27', '2026-04-01'::date, '2027-03-31'::date, false)
      `;
    });

    jobId = await withUserTx(appSql, owner, async (tx) => {
      const inserted = (await tx.execute(
        sql`
          INSERT INTO import_job (user_id, company_id, source_type, stage, source_company, tally_meta, expires_at)
          VALUES (${owner}, ${companyId}, 'tally_bridge', 'receiving', 'multi voucher synthetic', '{}'::jsonb,
                  NOW() + interval '1 day')
          RETURNING id
        `,
      )) as unknown as Array<{ id: string }>;
      const id = inserted[0]?.id;
      if (!id) throw new Error("could not create test import job");
      return String(id);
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

  it("stages masters and commits 200 synthetic vouchers with 100% tie-out", async () => {
    // 1. Stage master collections (groups, ledgers, units, stock)
    for (const collection of SAMPLE_COLLECTIONS.filter(
      (c) => c.entity !== "voucher",
    )) {
      const stageResult = await withTenantTx(appSql, companyId, owner, (tx) =>
        stageTallyXml(tx, {
          jobId,
          userId: owner,
          companyId,
          entityHint: collection.entity,
          xml: collection.xml,
        }),
      );
      expect(stageResult.staged).toBeGreaterThan(0);
    }

    // 2. Stage the 200-voucher fixture
    const fixture = generate200VouchersXml();
    expect(fixture.count).toBe(200);

    const voucherStage = await withTenantTx(appSql, companyId, owner, (tx) =>
      stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "voucher",
        xml: fixture.xml,
      }),
    );
    expect(voucherStage.staged).toBe(200);

    // 3. Run import
    const result = await withTenantTx(appSql, companyId, owner, (tx) =>
      runImport(tx, { jobId, userId: owner, companyId }),
    );

    // Assert all 200 vouchers were committed with 0 quarantined
    expect(result.vouchers.committed).toBe(200);
    expect(result.vouchers.quarantined).toBe(0);

    // 4. Verify controls and tie-out
    const controls = result.controls;
    const debitControl = controls.find((c) =>
      c.name.toLowerCase().includes("debit"),
    );
    const creditControl = controls.find((c) =>
      c.name.toLowerCase().includes("credit"),
    );

    expect(debitControl?.status).toBe("matched");
    expect(creditControl?.status).toBe("matched");

    // Check reconciliation rows in DB
    const reconciliations = (await withTenantTx(
      appSql,
      companyId,
      owner,
      (tx) =>
        tx.execute(
          sql`SELECT kind, name, source_value, imported_value, difference, status
            FROM import_reconciliation WHERE job_id = ${jobId}`,
        ),
    )) as unknown as Array<{
      kind: string;
      name: string;
      source_value: string;
      imported_value: string;
      difference: string;
      status: string;
    }>;

    const voucherRecon = reconciliations.find((r) => r.kind === "total debits");
    expect(voucherRecon?.status).toBe("matched");
    expect(voucherRecon?.imported_value).toBe(fixture.expectedDebit);

    // Check trial balance nets to zero for these 200 vouchers
    const tb = (await withTenantTx(appSql, companyId, owner, (tx) =>
      tx.execute(
        sql`SELECT SUM(vl.debit)::numeric(18,2) AS total_debit,
                   SUM(vl.credit)::numeric(18,2) AS total_credit
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            WHERE v.company_id = ${companyId} AND v.status = 'posted'`,
      ),
    )) as unknown as Array<{ total_debit: string; total_credit: string }>;

    expect(tb[0]?.total_debit).toBe(tb[0]?.total_credit);
    expect(tb[0]?.total_debit).toBe(fixture.expectedDebit);
  }, 120_000);
});
