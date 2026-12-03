import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { pgClient } from "@indisoftpro/db";
import {
  DEMO_COMPANY_SLUG,
  resetDemoCompany,
  seedDemoCompany,
} from "../seed-demo-company";
import { createPurchaseOrder, ZeroRatePoError } from "../../procurement";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("Demo Accounting Integrity & Feature Guards", () => {
  it("seeds demo company idempotently and enforces zero-drift trial balance", async () => {
    const first = await seedDemoCompany();
    expect(first.slug).toBe(DEMO_COMPANY_SLUG);

    const second = await seedDemoCompany();
    expect(second.companyId).toBe(first.companyId);
    expect(second.alreadySeeded).toBe(true);

    // 1. Every posted voucher: Σ Debits === Σ Credits
    const unbalancedVouchers = await pgClient<{ id: string; diff: string }[]>`
      SELECT vl.voucher_id AS id,
             (COALESCE(SUM(vl.debit_amount), 0) - COALESCE(SUM(vl.credit_amount), 0))::text AS diff
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${first.companyId}::uuid
        AND v.status = 'posted'
      GROUP BY vl.voucher_id
      HAVING ABS(COALESCE(SUM(vl.debit_amount), 0) - COALESCE(SUM(vl.credit_amount), 0)) > 0.01
    `;
    expect(unbalancedVouchers).toHaveLength(0);

    // 2. Trial Balance: Total Debit === Total Credit
    const [tb] = await pgClient<{ dr: string; cr: string }[]>`
      SELECT COALESCE(SUM(vl.debit_amount), 0)::text AS dr,
             COALESCE(SUM(vl.credit_amount), 0)::text AS cr
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${first.companyId}::uuid
        AND v.status = 'posted'
    `;
    const dr = new Decimal(tb?.dr ?? "0");
    const cr = new Decimal(tb?.cr ?? "0");
    expect(dr.minus(cr).abs().lte("0.01")).toBe(true);
  });

  it("rejects zero-rate PO submission unless allowZeroRate is true", async () => {
    const seeded = await seedDemoCompany();
    const [supplier] = await pgClient<{ id: string }[]>`
      SELECT id FROM account WHERE company_id = ${seeded.companyId}::uuid LIMIT 1
    `;
    expect(supplier?.id).toBeTruthy();

    await expect(
      createPurchaseOrder(
        { companyId: seeded.companyId, userId: seeded.userId },
        {
          poDate: "2026-04-20",
          supplierAccountId: supplier!.id,
          submitForApproval: true,
          lines: [
            {
              itemName: "Test Zero Rate Bolt",
              orderedQty: "10",
              rate: "0.00",
              gstRate: "18.00",
            },
          ],
        },
      ),
    ).rejects.toBeInstanceOf(ZeroRatePoError);
  });

  it("resets only the demo company cleanly", async () => {
    const res = await resetDemoCompany();
    expect(res.slug).toBe(DEMO_COMPANY_SLUG);
    expect(res.alreadySeeded).toBe(false);
  });
});
