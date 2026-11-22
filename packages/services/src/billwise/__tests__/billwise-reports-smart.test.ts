import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import { and, eq } from "drizzle-orm";
import {
  allocateOnPostInTx,
  checkCustomerCreditControl,
  getBillWiseOutstandingReport,
  getMsmePaymentsDueReport,
  getPartyStatement,
} from "../index";

const { account, voucherLine } = schema;
const ownerSql = createSql(process.env.DATABASE_URL);
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
const userId = `bw-rpt-user-${stamp}`;

let companyId: string;
let customerId: string;
let msmeSupplierId: string;
let salesAccId: string;
let purchaseAccId: string;

function scope(): ReportScope {
  return { companyId, userId, period };
}

describe("Phase 3 & 4: Bill-Wise Reports, MSME Sec 43B(h) & Credit Control", () => {
  beforeAll(async () => {
    const [co] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`BW Rpt Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    companyId = co!.id;

    await withTenantTx(ownerSql, companyId, userId, (tx) =>
      seedCompanyMasters({ tx, companyId }),
    );

    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      const [debtorGrp] = (await tx.execute<{ id: string }>(
        `SELECT id::text AS id FROM account_group WHERE company_id = '${companyId}'::uuid AND reserved_key = 'sundry_debtors' LIMIT 1`,
      )) as Array<{ id: string }>;
      const [creditorGrp] = (await tx.execute<{ id: string }>(
        `SELECT id::text AS id FROM account_group WHERE company_id = '${companyId}'::uuid AND reserved_key = 'sundry_creditors' LIMIT 1`,
      )) as Array<{ id: string }>;
      const [sales] = (await tx.execute<{ id: string }>(
        `SELECT a.id::text AS id FROM account a JOIN account_group ag ON ag.id = a.account_group_id WHERE a.company_id = '${companyId}'::uuid AND ag.reserved_key = 'sales_accounts' LIMIT 1`,
      )) as Array<{ id: string }>;
      const [purch] = (await tx.execute<{ id: string }>(
        `SELECT a.id::text AS id FROM account a JOIN account_group ag ON ag.id = a.account_group_id WHERE a.company_id = '${companyId}'::uuid AND ag.reserved_key = 'purchase_accounts' LIMIT 1`,
      )) as Array<{ id: string }>;

      salesAccId = sales!.id;
      purchaseAccId = purch!.id;

      const [cust] = await tx
        .insert(account)
        .values({
          companyId,
          accountGroupId: debtorGrp!.id,
          name: `Credit Customer ${stamp}`,
          ledgerKind: "customer",
          isParty: true,
          partyType: "debtor",
          billWiseEnabled: true,
          creditPeriodDays: 15,
          creditLimit: "50000.00",
        })
        .returning({ id: account.id });
      customerId = cust!.id;

      const [supp] = await tx
        .insert(account)
        .values({
          companyId,
          accountGroupId: creditorGrp!.id,
          name: `Micro Supplier ${stamp}`,
          ledgerKind: "supplier",
          isParty: true,
          partyType: "creditor",
          billWiseEnabled: true,
          creditPeriodDays: 45,
          msmeCategory: "micro",
          msmeNumber: "UDYAM-MH-01-0001234",
        })
        .returning({ id: account.id });
      msmeSupplierId = supp!.id;
    });
  });

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
        () => undefined,
      );
    }
    await ownerSql.end({ timeout: 2 });
  });

  it("computes ageing by due date, party statement, MSME 43B(h) risk, and credit limit checks", async () => {
    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      // Customer invoice ₹45,000 due 2026-04-16 (overdue on 2026-05-10)
      const v1 = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-04-01",
        lines: [
          { accountId: customerId, debit: "45000.00", credit: "0.00" },
          { accountId: salesAccId, debit: "0.00", credit: "45000.00" },
        ],
      });
      const [l1] = await tx
        .select()
        .from(voucherLine)
        .where(
          and(
            eq(voucherLine.voucherId, v1.id),
            eq(voucherLine.accountId, customerId),
          ),
        );
      await allocateOnPostInTx(tx, companyId, {
        voucherId: v1.id,
        voucherLineId: l1!.id,
        ledgerId: customerId,
        lineSide: "Dr",
        lineAmountPaise: 4_500_000,
        allocDate: "2026-04-01",
        actorUserId: userId,
        allocations: [
          {
            billName: "AGE-INV-1",
            allocType: "new_ref",
            amountPaise: 4_500_000,
            dueDate: "2026-04-16",
            creditDays: 15,
          },
        ],
      });

      // MSME supplier bill ₹25,000 dated 2026-04-01 (>45 days on 2026-05-25)
      const v2 = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "purchase",
        date: "2026-04-01",
        lines: [
          { accountId: purchaseAccId, debit: "25000.00", credit: "0.00" },
          { accountId: msmeSupplierId, debit: "0.00", credit: "25000.00" },
        ],
      });
      const [l2] = await tx
        .select()
        .from(voucherLine)
        .where(
          and(
            eq(voucherLine.voucherId, v2.id),
            eq(voucherLine.accountId, msmeSupplierId),
          ),
        );
      await allocateOnPostInTx(tx, companyId, {
        voucherId: v2.id,
        voucherLineId: l2!.id,
        ledgerId: msmeSupplierId,
        lineSide: "Cr",
        lineAmountPaise: 2_500_000,
        allocDate: "2026-04-01",
        actorUserId: userId,
        allocations: [
          {
            billName: "MSME-BILL-1",
            allocType: "new_ref",
            amountPaise: 2_500_000,
            dueDate: "2026-05-16",
            creditDays: 45,
          },
        ],
      });
    });

    const rec = await getBillWiseOutstandingReport(
      scope(),
      { side: "receivables", asOf: "2026-05-10" },
      ownerSql,
    );
    expect(rec.totals.days1To30Paise).toBe(4_500_000);

    const stmt = await getPartyStatement(
      scope(),
      { ledgerId: customerId, fromDate: "2026-04-01", toDate: "2026-05-10" },
      ownerSql,
    );
    expect(stmt.closingBalancePaise).toBe(4_500_000);
    expect(stmt.lines).toHaveLength(1);

    const msme = await getMsmePaymentsDueReport(
      scope(),
      "2026-05-25",
      ownerSql,
    );
    expect(msme.rows).toHaveLength(1);
    expect(msme.rows[0]!.atRisk43bh).toBe(true);
    expect(msme.totalAtRiskPaise).toBe(2_500_000);

    const ccOverLimit = await checkCustomerCreditControl(
      scope(),
      {
        ledgerId: customerId,
        additionalAmountPaise: 1_000_000,
        asOf: "2026-05-10",
      },
      ownerSql,
    );
    expect(ccOverLimit.status).toBe("over_limit");
  });
});
