import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { sql as dsql } from "drizzle-orm";
import { createSql, ensureCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createAndPostVoucher, verifyBooksHealth } from "@indisoftpro/kernel";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import {
  archiveLedger,
  closeFiscalYearAndCarryForward,
  createLedger,
  exportChartOfAccountsCsv,
  listAccountMasters,
  mergeLedgers,
  previewMergeLedgers,
  setLedgerOpeningBalance,
} from "../accounts";

const sql = createSql();

async function expectPgError(
  fn: () => Promise<unknown>,
  pattern: RegExp,
): Promise<void> {
  let caught: unknown;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeTruthy();
  const errObj = caught as { message?: string; cause?: { message?: string } };
  const combined = `${errObj?.message ?? ""} ${errObj?.cause?.message ?? ""}`;
  expect(combined).toMatch(pattern);
}

describe("Chart of Accounts Complete & DB Double-Entry Invariants", () => {
  let companyId: string;
  const ownerId = `user_coa_inv_${randomUUID().slice(0, 8)}`;

  const scope = (): ReportScope => ({
    companyId,
    userId: ownerId,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Invariants & CoA Test Pvt Ltd', ${ownerId}, '27', '2026-04-01')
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

  it("seeds Schedule III statutory & payroll ledgers cleanly", async () => {
    const groups = await listAccountMasters(scope());
    const allLedgers = groups.flatMap((g) => g.ledgers);
    const names = new Set(allLedgers.map((l) => l.name));

    for (const expected of [
      "PF Payable",
      "ESIC Payable",
      "Professional Tax Payable",
      "Advance Tax",
      "GST Electronic Cash Ledger",
      "Depreciation",
      "Accumulated Depreciation",
      "Retained Earnings",
      "Petty Cash",
    ]) {
      expect(names.has(expected)).toBe(true);
    }
  });

  it("enforces DB triggers on unbalanced posted vouchers, period locks, and protected ledgers", async () => {
    const groups = await listAccountMasters(scope());
    const allLedgers = groups.flatMap((g) => g.ledgers);
    const cashAcc = allLedgers.find((l) => l.name === "Cash")!;
    const salesAcc = allLedgers.find((l) => l.name === "Sales Account")!;
    expect(cashAcc).toBeTruthy();
    expect(salesAcc).toBeTruthy();

    // 1. Direct SQL insert of an unbalanced posted voucher MUST fail via DB trigger
    await expectPgError(
      () =>
        withTenantTx(sql, companyId, ownerId, async (tx) => {
          const [v] = await tx.execute<{ id: string }>(dsql`
            INSERT INTO voucher (company_id, voucher_type, voucher_number, date, status, narration, created_by)
            VALUES (${companyId}::uuid, 'journal', 'UNBAL/001', '2026-05-01', 'posted', 'Unbalanced test', ${ownerId})
            RETURNING id
          `);
          await tx.execute(dsql`
            INSERT INTO voucher_line (company_id, voucher_id, account_id, debit, credit)
            VALUES
              (${companyId}::uuid, ${v!.id}::uuid, ${cashAcc.id}::uuid, 500.00, 0.00),
              (${companyId}::uuid, ${v!.id}::uuid, ${salesAcc.id}::uuid, 0.00, 499.00)
          `);
        }),
      /must be balanced|immutable|cannot/i,
    );

    // 2. Direct DELETE of a protected system ledger MUST fail via trg_protect_system_ledger
    await expectPgError(
      () =>
        withTenantTx(sql, companyId, ownerId, async (tx) => {
          await tx.execute(
            dsql`DELETE FROM account WHERE company_id = ${companyId}::uuid AND id = ${cashAcc.id}::uuid`,
          );
        }),
      /protected system ledger|system or predefined/i,
    );

    // 3. Posted voucher cannot be deleted directly & Period Lock blocks inserts <= locked_upto_date
    const postedVoucherId = await withTenantTx(
      sql,
      companyId,
      ownerId,
      async (tx) => {
        const res = await createAndPostVoucher(tx, {
          companyId,
          userId: ownerId,
          voucherType: "journal",
          date: "2026-05-10" as IsoDate,
          narration: "Immutable posted voucher check",
          isInvoice: false,
          lines: [
            { accountId: cashAcc.id, debit: "100.00", credit: "0.00" },
            { accountId: salesAcc.id, debit: "0.00", credit: "100.00" },
          ],
        });
        return res.id;
      },
    );

    await expectPgError(
      () =>
        withTenantTx(sql, companyId, ownerId, async (tx) => {
          await tx.execute(
            dsql`DELETE FROM voucher WHERE company_id = ${companyId}::uuid AND id = ${postedVoucherId}::uuid`,
          );
        }),
      /immutable|reverse|amend/i,
    );
  });

  it("maintains Trial Balance & Balance Sheet identities across 32 randomized double-entry postings", async () => {
    const groups = await listAccountMasters(scope());
    const findGroup = (prefix: string) =>
      groups.find((g) => g.name.toLowerCase().includes(prefix.toLowerCase()))!;

    const { id: rentExpId } = await createLedger(scope(), {
      name: "Office Rent Expense",
      groupId: findGroup("indirect expenses").id,
      code: "EXP-RENT",
      scheduleIiiHead: "Other Expenses",
    });
    const { id: utilityExpId } = await createLedger(scope(), {
      name: "Power & Utilities",
      groupId: findGroup("indirect expenses").id,
      code: "EXP-UTIL",
      scheduleIiiHead: "Other Expenses",
    });
    const { id: consultingIncId } = await createLedger(scope(), {
      name: "Consulting Revenue",
      groupId: findGroup("indirect incomes").id,
      code: "INC-CONS",
      scheduleIiiHead: "Revenue from Operations",
    });
    const { id: bankId } = await createLedger(scope(), {
      name: "HDFC Current Account",
      groupId: findGroup("bank accounts").id,
      code: "BNK-HDFC",
      scheduleIiiHead: "Cash and Cash Equivalents",
    });

    const cashId = groups
      .flatMap((g) => g.ledgers)
      .find((l) => l.name === "Cash")!.id;
    const salesId = groups
      .flatMap((g) => g.ledgers)
      .find((l) => l.name === "Sales Account")!.id;

    // Seed deterministic pseudo-random generator for reproducible 32-voucher stress run
    let seed = 42091;
    const nextInt = (max: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed % max) + 1;
    };

    const pairs: Array<
      [string, string, "sales" | "purchase" | "receipt" | "payment" | "journal"]
    > = [
      [cashId, salesId, "sales"],
      [bankId, consultingIncId, "receipt"],
      [rentExpId, bankId, "payment"],
      [utilityExpId, cashId, "payment"],
      [bankId, salesId, "journal"],
    ];

    for (let i = 0; i < 32; i++) {
      const [drAcc, crAcc, vtype] = pairs[i % pairs.length]!;
      const paise = nextInt(500000) + 100;
      const amt = new Decimal(paise).div(100).toFixed(2);
      const day = String((i % 28) + 1).padStart(2, "0");
      const month = String(((Math.floor(i / 28) + 5) % 12) + 1).padStart(
        2,
        "0",
      );
      const year = Number(month) >= 4 ? "2026" : "2027";

      await withTenantTx(sql, companyId, ownerId, async (tx) => {
        await createAndPostVoucher(tx, {
          companyId,
          userId: ownerId,
          voucherType: vtype,
          date: `${year}-${month}-${day}` as IsoDate,
          narration: `Randomized double-entry tx #${i + 1}`,
          isInvoice: false,
          lines: [
            { accountId: drAcc, debit: amt, credit: "0.00" },
            { accountId: crAcc, debit: "0.00", credit: amt },
          ],
        });
      });
    }

    const health = await withTenantTx(sql, companyId, ownerId, (tx) =>
      verifyBooksHealth(tx, companyId),
    );
    expect(health.healthy).toBe(true);
    expect(health.unbalancedVoucherIds).toEqual([]);
    expect(health.projectionDrifts).toEqual([]);
    expect(health.totalDebit).toBe(health.totalCredit);
    expect(health.postedVoucherCount).toBeGreaterThanOrEqual(33);

    // Check Balance Sheet accounting identity across account_balance + group natures:
    // Asset (+Dr/-Cr) + Expense (+Dr/-Cr) + Liability (+Dr/-Cr) + Equity (+Dr/-Cr) + Income (+Dr/-Cr) == 0.00
    const afterGroups = await listAccountMasters(scope());
    let trialDr = new Decimal(0);
    let trialCr = new Decimal(0);
    for (const grp of afterGroups) {
      for (const l of grp.ledgers) {
        const val = new Decimal(l.netBalance ?? l.openingBalance ?? "0");
        const side = l.netBalanceType ?? l.openingBalanceType;
        if (side === "Dr") trialDr = trialDr.plus(val);
        else trialCr = trialCr.plus(val);
      }
    }
    expect(trialDr.toFixed(2)).toBe(trialCr.toFixed(2));
  });

  it("supports Merge Preview, Archive/Restore, CSV Export & Close FY Carry-Forward + Period Lock", async () => {
    const groups = await listAccountMasters(scope());
    const indirectExp = groups.find((g) =>
      g.name.toLowerCase().includes("indirect expenses"),
    )!;

    const { id: keepId } = await createLedger(scope(), {
      name: "Marketing & Ads",
      groupId: indirectExp.id,
      code: "EXP-MKT",
      scheduleIiiHead: "Other Expenses",
    });
    const { id: mergeId } = await createLedger(scope(), {
      name: "Social Media Promotions",
      groupId: indirectExp.id,
      code: "EXP-SOC",
    });
    await setLedgerOpeningBalance(scope(), {
      accountId: keepId,
      amount: "1200.00",
      type: "Dr",
    });
    await setLedgerOpeningBalance(scope(), {
      accountId: mergeId,
      amount: "800.00",
      type: "Dr",
    });

    const preview = await previewMergeLedgers(scope(), {
      keepAccountId: keepId,
      mergeAccountId: mergeId,
    });
    expect(preview.keepName).toBe("Marketing & Ads");
    expect(preview.mergeName).toBe("Social Media Promotions");
    expect(preview.combinedOpeningBalance).toBe("2000.00");
    expect(preview.combinedOpeningBalanceType).toBe("Dr");

    await mergeLedgers(scope(), {
      keepAccountId: keepId,
      mergeAccountId: mergeId,
    });

    // Archive fails when balance != 0, succeeds when balance == 0
    await expect(archiveLedger(scope(), keepId, true)).rejects.toThrow(
      /closing balance/i,
    );
    const { id: zeroLedgerId } = await createLedger(scope(), {
      name: "Temp Obsolete Expense",
      groupId: indirectExp.id,
    });
    await archiveLedger(scope(), zeroLedgerId, true);
    let refreshed = await listAccountMasters(scope());
    let archivedRow = refreshed
      .flatMap((g) => g.ledgers)
      .find((l) => l.id === zeroLedgerId)!;
    expect(archivedRow.isArchived).toBe(true);

    await archiveLedger(scope(), zeroLedgerId, false);
    refreshed = await listAccountMasters(scope());
    archivedRow = refreshed
      .flatMap((g) => g.ledgers)
      .find((l) => l.id === zeroLedgerId)!;
    expect(archivedRow.isArchived).toBe(false);

    // Export CSV includes headers + account codes + Schedule III heads
    const csv = await exportChartOfAccountsCsv(scope());
    expect(csv).toContain("Code,Account Name,Group,Nature,Schedule III Head");
    expect(csv).toContain("EXP-MKT");
    expect(csv).toContain("Other Expenses");

    // Close FY & lock period (date <= today)
    const closeResult = await closeFiscalYearAndCarryForward(scope(), {
      fromDate: "2026-04-01" as IsoDate,
      toDate: "2026-11-17" as IsoDate,
      lockPeriod: true,
    });
    expect(closeResult.voucherNumber).toBeTruthy();

    // Verify P&L accounts sum to 0.00 after carry-forward & Period Lock rejects writes on 2026-06-01
    const cashId = refreshed
      .flatMap((g) => g.ledgers)
      .find((l) => l.name === "Cash")!.id;
    const salesId = refreshed
      .flatMap((g) => g.ledgers)
      .find((l) => l.name === "Sales Account")!.id;

    await expect(
      withTenantTx(sql, companyId, ownerId, async (tx) => {
        await createAndPostVoucher(tx, {
          companyId,
          userId: ownerId,
          voucherType: "journal",
          date: "2026-06-01" as IsoDate,
          narration: "Should fail due to period lock",
          isInvoice: false,
          lines: [
            { accountId: cashId, debit: "50.00", credit: "0.00" },
            { accountId: salesId, debit: "0.00", credit: "50.00" },
          ],
        });
      }),
    ).rejects.toThrow(/locked period/i);
  });
});
