import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@coridawn/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@coridawn/db";
import { createEInvoiceService, createGstService } from "../gst/index";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
/** The app role is NOSUPERUSER / NOBYPASSRLS, so RLS really applies here. */
const appRole = createSql(appRoleUrl());
const gst = createGstService();
const eInvoice = createEInvoiceService();
const stamp = Date.now();
const tenant = `gst-tenancy-${stamp}`;

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let mine: ReportScope;
let theirs: ReportScope;
let theirVoucherId = "";
let theirDocumentId = "";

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

async function countUnder(context: ReportScope, table: string, target: string) {
  return withTenantTx(
    appRole,
    context.companyId,
    context.userId,
    async (tx) => {
      const rows = (await tx.execute(sql`
      SELECT COUNT(*)::text AS n FROM ${sql.raw(`"${table}"`)}
      WHERE company_id = ${target}::uuid`)) as { n: string }[];
      return rows[0]!.n;
    },
  );
}

const TABLES = [
  "tax_rate",
  "gst_settings",
  "gst_document",
  "gst_document_line",
  "e_invoice",
  "e_way_bill",
] as const;

beforeAll(async () => {
  mine = {
    companyId: await newCompany("GST Tenancy Home"),
    userId: tenant,
    period,
  };
  theirs = {
    companyId: await newCompany("GST Tenancy Other"),
    userId: tenant,
    period,
  };

  await owner`
    INSERT INTO tax_rate (company_id, label, rate, verified, dev_placeholder)
    VALUES (${theirs.companyId}::uuid, 'Their rate', 18, true, false)`;
  await owner`
    INSERT INTO gst_settings (company_id, einvoice_applicable)
    VALUES (${theirs.companyId}::uuid, true)`;

  const theirAccounts = (await owner`
    SELECT id FROM account
    WHERE company_id = ${theirs.companyId}::uuid
    ORDER BY name LIMIT 2`) as { id: string }[];

  const voucher = (await owner`
    INSERT INTO voucher (company_id, voucher_type, voucher_number, date, status, total_amount, created_by)
    VALUES (${theirs.companyId}::uuid, 'sales', ${`TEN-${stamp}`}, DATE '2026-04-12',
            'draft', 1180.00, ${tenant})
    RETURNING id`) as { id: string }[];
  theirVoucherId = voucher[0]!.id;
  await owner`
    INSERT INTO voucher_line (company_id, voucher_id, account_id, debit, credit)
    VALUES
      (${theirs.companyId}::uuid, ${theirVoucherId}::uuid, ${theirAccounts[0]!.id}::uuid, 1180.00, 0.00),
      (${theirs.companyId}::uuid, ${theirVoucherId}::uuid, ${theirAccounts[1]!.id}::uuid, 0.00, 1180.00)`;
  await owner`
    UPDATE voucher SET status = 'posted' WHERE id = ${theirVoucherId}::uuid`;

  const document = (await owner`
    INSERT INTO gst_document (company_id, voucher_id, document_type, document_date,
                              taxable_value, cgst, sgst, grand_total)
    VALUES (${theirs.companyId}::uuid, ${theirVoucherId}::uuid, 'sales',
            DATE '2026-04-12', 1000, 90, 90, 1180)
    RETURNING id`) as { id: string }[];
  theirDocumentId = document[0]!.id;

  await owner`
    INSERT INTO gst_document_line (company_id, document_id, position, rate,
                                   taxable_value, cgst, sgst)
    VALUES (${theirs.companyId}::uuid, ${theirDocumentId}::uuid, 0, 18, 1000, 90, 90)`;
  await owner`
    INSERT INTO e_invoice (company_id, voucher_id, status, irn)
    VALUES (${theirs.companyId}::uuid, ${theirVoucherId}::uuid, 'generated', 'THEIR-IRN')`;
  await owner`
    INSERT INTO e_way_bill (company_id, voucher_id, status, ewb_no)
    VALUES (${theirs.companyId}::uuid, ${theirVoucherId}::uuid, 'generated', '123456789012')`;
});

describe("cross-company denial on the GST tables", () => {
  it("hides and refuses another company's rows on every new table", async () => {
    for (const table of TABLES) {
      // The rows are real: their own tenant sees at least one (tax_rate includes seeded GST slabs).
      const theirCount = Number(
        await countUnder(theirs, table, theirs.companyId),
      );
      expect(theirCount).toBeGreaterThanOrEqual(1);
      // Our tenant's context cannot see them at all.
      await expect(countUnder(mine, table, theirs.companyId)).resolves.toBe(
        "0",
      );
    }

    // Service reads are filtered the same way as the raw ones.
    expect(await eInvoice.get(mine, theirVoucherId)).toBeNull();
    expect(await gst.getSettings(mine)).toEqual({
      aatoBand: "below_5cr",
      einvoiceApplicable: false,
      einvoiceThreshold: null,
      ewayApplicable: false,
      ewayThreshold: null,
      gstr9FilingDate: null,
      rcmItcRecognition: "on_payment",
      thresholdSource: null,
      tdsDeductorTan: null,
      tcsCollectorPan: null,
    });
  });

  it("refuses writes that name another company", async () => {
    const foreign = theirs.companyId;
    const writes = [
      sql`
        INSERT INTO tax_rate (company_id, label, rate)
        VALUES (${foreign}::uuid, 'Crossed', 5)`,
      sql`
        INSERT INTO gst_settings (company_id)
        VALUES (${foreign}::uuid)
        ON CONFLICT (company_id) DO UPDATE SET updated_at = NOW()`,
      sql`
        INSERT INTO gst_document (company_id, voucher_id, document_type, document_date)
        VALUES (${foreign}::uuid, ${theirVoucherId}::uuid, 'sales', DATE '2026-04-13')`,
      sql`
        INSERT INTO gst_document_line (company_id, document_id, position)
        VALUES (${foreign}::uuid, ${theirDocumentId}::uuid, 9)`,
      sql`
        INSERT INTO e_invoice (company_id, voucher_id, status)
        VALUES (${foreign}::uuid, ${theirVoucherId}::uuid, 'ready')`,
      sql`
        INSERT INTO e_way_bill (company_id, voucher_id, status)
        VALUES (${foreign}::uuid, ${theirVoucherId}::uuid, 'ready')`,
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
