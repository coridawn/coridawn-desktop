import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  createSql,
  withTenantTx,
  withUserTx,
  validateDbTarget,
} from "@coridawn/db";
import { runImport, stageTallyXml } from "../migration/commit";
import { SAMPLE_COLLECTIONS } from "./fixtures/tally-sample";

const url = process.env.DATABASE_URL;
const owner = `stock-opening-sign-${Date.now()}`;

let sqlClient: ReturnType<typeof createSql>;
let appSql: ReturnType<typeof createSql>;
let companyId = "";
let jobId = "";

describe("DATA-01: Stock opening value debit-negative sign convention and quarantine", () => {
  beforeAll(async () => {
    validateDbTarget(url);
    sqlClient = createSql(url);
    appSql = createSql(url!.replace(/\/\/[^:]+:[^@]+@/, "//app:app@"));

    await sqlClient.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${owner}, true)`;
      const [company] = await tx`
        INSERT INTO company (legal_name, owner_user_id) VALUES (${`Stock Opening Test ${owner}`}, ${owner}) RETURNING id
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
          VALUES (${owner}, ${companyId}, 'tally_bridge', 'receiving', 'stock opening sign test', '{}'::jsonb,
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

  it("handles debit-negative opening values (-879.09, -37,883.93) and quarantines negative quantity", async () => {
    // 1. Stage units and stock groups
    for (const collection of SAMPLE_COLLECTIONS.filter((c) =>
      ["unit", "stock_group"].includes(c.entity),
    )) {
      await withTenantTx(appSql, companyId, owner, (tx) =>
        stageTallyXml(tx, {
          jobId,
          userId: owner,
          companyId,
          entityHint: collection.entity,
          xml: collection.xml,
        }),
      );
    }

    // 2. Stage synthetic stock items XML with negative opening values and a negative quantity item
    const stockItemsXml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
    <TYPE>Data</TYPE>
    <ID>List of Stock Items</ID>
  </HEADER>
  <BODY>
    <DATA>
      <TALLYMESSAGE>
        <STOCKITEM NAME="Widget Small" RESERVEDNAME="">
          <PARENT>Electronics</PARENT>
          <BASEUNITS>nos</BASEUNITS>
          <OPENINGBALANCE>10.0000 nos</OPENINGBALANCE>
          <OPENINGRATE>87.91/nos</OPENINGRATE>
          <OPENINGVALUE>-879.09</OPENINGVALUE>
        </STOCKITEM>
        <STOCKITEM NAME="Heavy Transformer" RESERVEDNAME="">
          <PARENT>Electronics</PARENT>
          <BASEUNITS>nos</BASEUNITS>
          <OPENINGBALANCE>100.0000 nos</OPENINGBALANCE>
          <OPENINGRATE>378.84/nos</OPENINGRATE>
          <OPENINGVALUE>-37883.93</OPENINGVALUE>
        </STOCKITEM>
        <STOCKITEM NAME="Defective Negative Item" RESERVEDNAME="">
          <PARENT>Electronics</PARENT>
          <BASEUNITS>nos</BASEUNITS>
          <OPENINGBALANCE>-5.0000 nos</OPENINGBALANCE>
          <OPENINGRATE>100.00/nos</OPENINGRATE>
          <OPENINGVALUE>-500.00</OPENINGVALUE>
        </STOCKITEM>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`;

    await withTenantTx(appSql, companyId, owner, (tx) =>
      stageTallyXml(tx, {
        jobId,
        userId: owner,
        companyId,
        entityHint: "stock_item",
        xml: stockItemsXml,
      }),
    );

    // 3. Run import
    const runResult = await withTenantTx(appSql, companyId, owner, (tx) =>
      runImport(tx, { jobId, userId: owner, companyId }),
    );

    const stockEntity = runResult.entities.find(
      (e) => e.entity === "stock_item",
    );
    expect(stockEntity?.committed).toBe(2);
    expect(stockEntity?.quarantined).toBe(1);

    // 4. Assert in Database that opening values are positive absolute values
    const items = (await withTenantTx(appSql, companyId, owner, (tx) =>
      tx.execute(
        sql`SELECT name, opening_quantity, opening_rate, opening_value
            FROM stock_item WHERE company_id = ${companyId}
            ORDER BY name`,
      ),
    )) as unknown as Array<{
      name: string;
      opening_quantity: string;
      opening_rate: string;
      opening_value: string;
    }>;

    expect(items.length).toBe(2);

    const widget = items.find((i) => i.name === "Widget Small");
    expect(widget).toBeDefined();
    expect(widget?.opening_quantity).toBe("10.000000");
    expect(widget?.opening_rate).toBe("87.910000");
    expect(widget?.opening_value).toBe("879.09"); // absolute value! NEVER negative!

    const transformer = items.find((i) => i.name === "Heavy Transformer");
    expect(transformer).toBeDefined();
    expect(transformer?.opening_quantity).toBe("100.000000");
    expect(transformer?.opening_rate).toBe("378.840000");
    expect(transformer?.opening_value).toBe("37883.93"); // absolute value! NEVER negative!

    // 5. Assert quarantined item reason
    const quarantinedRows = (await withTenantTx(
      appSql,
      companyId,
      owner,
      (tx) =>
        tx.execute(
          sql`SELECT reason_code, reason_detail FROM import_staging
            WHERE job_id = ${jobId} AND status = 'quarantined'`,
        ),
    )) as unknown as Array<{ reason_code: string; reason_detail: string }>;

    expect(
      quarantinedRows.some((q) => q.reason_code === "NEGATIVE_OPENING_STOCK"),
    ).toBe(true);

    // 6. Assert tie-out / import_reconciliation logs the debit-negative convention
    const reconciliations = (await withTenantTx(
      appSql,
      companyId,
      owner,
      (tx) =>
        tx.execute(
          sql`SELECT name, kind, source_value, imported_value, status, detail
            FROM import_reconciliation WHERE job_id = ${jobId} AND kind = 'stock opening value convention'`,
        ),
    )) as unknown as Array<{
      name: string;
      kind: string;
      source_value: string;
      imported_value: string;
      status: string;
      detail: unknown;
    }>;

    expect(reconciliations.length).toBe(2);
    const widgetRecon = reconciliations.find(
      (r) => r.name === "stock:Widget Small",
    );
    expect(widgetRecon?.source_value).toBe("-879.09");
    expect(widgetRecon?.imported_value).toBe("879.09");
    expect(widgetRecon?.status).toBe("matched");

    const transformerRecon = reconciliations.find(
      (r) => r.name === "stock:Heavy Transformer",
    );
    expect(transformerRecon?.source_value).toBe("-37883.93");
    expect(transformerRecon?.imported_value).toBe("37883.93");
    expect(transformerRecon?.status).toBe("matched");
  });
});
