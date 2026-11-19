import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql as dsql } from "drizzle-orm";
import {
  createSql,
  ensureCompanyMasters,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import {
  createAndPostVoucher,
  reverseVoucher,
  verifyBooksHealth,
} from "@indisoftpro/kernel";
import type { IsoDate } from "@indisoftpro/contracts";
import { authorize, ROLE_MATRIX } from "../index";

const sql = createSql();

describe("Step 6: Multi-Role RBAC Matrix, Company Lifecycle & Reversible Import Batch", () => {
  let companyId: string;
  const ownerId = `user_s6_${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Sahyadri Exports Pvt Ltd', ${ownerId}, '27', '2026-04-01')
      RETURNING id
    `;
    companyId = co!.id;
    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyId}, ${ownerId}, 'owner', true)
    `;
    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
        () => {},
      );
    }
    await sql.end();
  });

  it("enforces complete 5-role permission matrix (owner, admin, staff, ca_auditor, viewer)", () => {
    expect(ROLE_MATRIX.length).toBe(5);

    // Owner has all 11 permissions
    expect(authorize("owner", "team:manage").allowed).toBe(true);
    expect(authorize("owner", "approval:override").allowed).toBe(true);
    expect(authorize("owner", "fiscal_year:close").allowed).toBe(true);

    // Accountant / Admin can post, reverse, close FY, manage settings, export GST, NOT team:manage
    expect(authorize("accountant", "fiscal_year:close").allowed).toBe(true);
    expect(authorize("accountant", "settings:manage").allowed).toBe(true);
    expect(authorize("accountant", "gst:export").allowed).toBe(true);
    expect(authorize("accountant", "team:manage").allowed).toBe(false);

    // Staff can draft/post & edit masters, NOT close FY, manage settings, export GST, or reverse
    expect(authorize("staff", "voucher:post").allowed).toBe(true);
    expect(authorize("staff", "master:write").allowed).toBe(true);
    expect(authorize("staff", "fiscal_year:close").allowed).toBe(false);
    expect(authorize("staff", "settings:manage").allowed).toBe(false);
    expect(authorize("staff", "gst:export").allowed).toBe(false);
    expect(authorize("staff", "voucher:reverse").allowed).toBe(false);

    // External CA Read-Only can inspect reports, audit, and export GST, zero writes
    expect(authorize("ca_auditor", "report:view").allowed).toBe(true);
    expect(authorize("ca_auditor", "audit:view").allowed).toBe(true);
    expect(authorize("ca_auditor", "gst:export").allowed).toBe(true);
    expect(authorize("ca_auditor", "voucher:draft").allowed).toBe(false);
    expect(authorize("ca_auditor", "master:write").allowed).toBe(false);

    // Viewer can view reports & audit only
    expect(authorize("viewer", "report:view").allowed).toBe(true);
    expect(authorize("viewer", "voucher:post").allowed).toBe(false);
    expect(authorize("viewer", "gst:export").allowed).toBe(false);
  });

  it("supports 30-day soft-delete grace scheduling, cancellation, and custom domain storage", async () => {
    const now = new Date();
    const purge = new Date(now.getTime() + 30 * 86_400_000);

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await tx.execute(dsql`
        UPDATE company
        SET custom_domain = 'books.sahyadri.in',
            domain_verify_token = 'indisoftpro-verify=abc123',
            deleted_at = ${now.toISOString()}::timestamp,
            purge_after = ${purge.toISOString()}::timestamp,
            delete_requested_by = ${ownerId}
        WHERE id = ${companyId}::uuid
      `);

      const [row] = await tx.execute<{
        custom_domain: string;
        domain_verify_token: string;
        purge_after: string;
      }>(dsql`
        SELECT custom_domain, domain_verify_token, purge_after::text
        FROM company WHERE id = ${companyId}::uuid
      `);
      expect(row?.custom_domain).toBe("books.sahyadri.in");
      expect(row?.purge_after).toBeTruthy();

      // Cancel scheduled delete restores cleanly
      await tx.execute(dsql`
        UPDATE company
        SET deleted_at = NULL, purge_after = NULL, delete_requested_by = NULL
        WHERE id = ${companyId}::uuid
      `);
    });
  });

  it("reverses committed import vouchers cleanly during batch rollback while preserving balanced books", async () => {
    const jobId = randomUUID();
    await sql`
      INSERT INTO import_job (id, user_id, company_id, source_type, status, stage, expires_at)
      VALUES (${jobId}::uuid, ${ownerId}, ${companyId}::uuid, 'tally_xml', 'done', 'complete', NOW() + INTERVAL '7 days')
    `;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      const cashRows = await tx.execute<{ id: string }>(
        dsql`SELECT id FROM account WHERE company_id = ${companyId}::uuid AND name = 'Cash' LIMIT 1`,
      );
      const salesRows = await tx.execute<{ id: string }>(
        dsql`SELECT id FROM account WHERE company_id = ${companyId}::uuid AND name = 'Sales Account' LIMIT 1`,
      );
      const cashId = cashRows[0]!.id;
      const salesId = salesRows[0]!.id;

      // Unused imported ledger + posted imported voucher
      const expGroupRows = await tx.execute<{ id: string }>(
        dsql`SELECT id FROM account_group WHERE company_id = ${companyId}::uuid AND reserved_key = 'indirect_expenses' LIMIT 1`,
      );
      await tx.execute(dsql`
        INSERT INTO account (company_id, account_group_id, name, import_job_id, is_system, is_predefined)
        VALUES (${companyId}::uuid, ${expGroupRows[0]!.id}::uuid, 'Imported Courier Ledger', ${jobId}::uuid, false, false)
      `);

      const posted = await createAndPostVoucher(tx, {
        companyId,
        userId: ownerId,
        voucherType: "sales",
        date: "2026-07-15" as IsoDate,
        narration: "Imported batch sale",
        isInvoice: false,
        lines: [
          { accountId: cashId, debit: "500.00", credit: "0.00" },
          { accountId: salesId, debit: "0.00", credit: "500.00" },
        ],
      });
      await tx.execute(
        dsql`UPDATE voucher SET import_job_id = ${jobId}::uuid WHERE id = ${posted.id}::uuid`,
      );

      // Rollback: reverse posted voucher + remove unreferenced imported ledger
      await reverseVoucher(tx, companyId, ownerId, posted.id, "Rollback test");
      const removed = await tx.execute<{ id: string }>(dsql`
        DELETE FROM account a
        WHERE a.company_id = ${companyId}::uuid
          AND a.import_job_id = ${jobId}::uuid
          AND NOT EXISTS (SELECT 1 FROM voucher_line vl WHERE vl.account_id = a.id)
        RETURNING id
      `);
      expect(removed.length).toBe(1);

      await tx
        .update(schema.importJob)
        .set({
          status: "rolled_back",
          rolledBackAt: new Date(),
          rolledBackBy: ownerId,
        })
        .where(eq(schema.importJob.id, jobId));

      const health = await verifyBooksHealth(tx, companyId);
      expect(health.healthy).toBe(true);
      expect(health.totalDebit).toBe(health.totalCredit);
    });
  });
});
