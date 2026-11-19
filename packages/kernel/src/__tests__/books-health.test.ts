import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  closeFiscalYearWithClosingEntry,
  createAndPostVoucher,
  createDraftVoucher,
  postVoucher,
  reconcileAccountBalances,
  reverseVoucher,
  verifyBooksHealth,
  type CreateVoucherInput,
} from "../index";

const sql = createSql();
const ownerUserId = `ws_a_owner_${randomUUID().slice(0, 8)}`;
let companyId = "";
let fiscalYearId = "";
let salesAccountId = "";
let expenseAccountId = "";
let cashAccountId = "";
let debtorAccountId = "";
let equityAccountId = "";

beforeAll(async () => {
  const [co] = await sql`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`WS-A Books Co ${randomUUID()}`}, ${ownerUserId}, '2025-04-01', NOW(), NOW())
    RETURNING id::text AS id
  `;
  companyId = co.id;

  const [fy] = await sql`
    INSERT INTO fiscal_year (company_id, name, start_date, end_date, is_closed)
    VALUES (${companyId}::uuid, 'FY 2025-26', '2025-04-01', '2026-03-31', false)
    RETURNING id::text AS id
  `;
  fiscalYearId = fy.id;

  const [assetG] = await sql`
    INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
    VALUES (${companyId}::uuid, 'Current Assets', 'asset', true, true, 'current_assets')
    RETURNING id::text AS id
  `;
  const [debtorsG] = await sql`
    INSERT INTO account_group (company_id, parent_id, name, nature, is_predefined, is_primary, is_party_group, reserved_key)
    VALUES (${companyId}::uuid, ${assetG.id}::uuid, 'Sundry Debtors', 'asset', true, false, true, 'sundry_debtors')
    RETURNING id::text AS id
  `;
  const [incG] = await sql`
    INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
    VALUES (${companyId}::uuid, 'Sales Accounts', 'income', true, true, 'sales_accounts')
    RETURNING id::text AS id
  `;
  const [expG] = await sql`
    INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
    VALUES (${companyId}::uuid, 'Indirect Expenses', 'expense', true, true, 'indirect_expenses')
    RETURNING id::text AS id
  `;
  const [eqG] = await sql`
    INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
    VALUES (${companyId}::uuid, 'Reserves & Surplus', 'equity', true, true, 'reserves_surplus')
    RETURNING id::text AS id
  `;

  const [cashA] = await sql`
    INSERT INTO account (company_id, account_group_id, name, is_system)
    VALUES (${companyId}::uuid, ${assetG.id}::uuid, 'Cash', true)
    RETURNING id::text AS id
  `;
  const [debA] = await sql`
    INSERT INTO account (company_id, account_group_id, name, is_party, party_type)
    VALUES (${companyId}::uuid, ${debtorsG.id}::uuid, 'Test Debtor', true, 'debtor')
    RETURNING id::text AS id
  `;
  const [salA] = await sql`
    INSERT INTO account (company_id, account_group_id, name, is_system)
    VALUES (${companyId}::uuid, ${incG.id}::uuid, 'Sales Account', true)
    RETURNING id::text AS id
  `;
  const [expA] = await sql`
    INSERT INTO account (company_id, account_group_id, name, is_system)
    VALUES (${companyId}::uuid, ${expG.id}::uuid, 'Rent Expense', true)
    RETURNING id::text AS id
  `;
  const [eqA] = await sql`
    INSERT INTO account (company_id, account_group_id, name, is_system)
    VALUES (${companyId}::uuid, ${eqG.id}::uuid, 'Reserves & Surplus', true)
    RETURNING id::text AS id
  `;

  cashAccountId = cashA.id;
  debtorAccountId = debA.id;
  salesAccountId = salA.id;
  expenseAccountId = expA.id;
  equityAccountId = eqA.id;
});

afterAll(async () => {
  if (companyId) {
    await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await sql.end();
});

describe("WS-A: Ledger Immutability, Books Health Reconciler & FY Closing", () => {
  it("enforces DB-level trigger blocking DELETE/UPDATE on posted vouchers and verifies healthy books across post+reverse", async () => {
    const v1 = await withTenantTx(sql, companyId, ownerUserId, async (tx) => {
      const input: CreateVoucherInput = {
        companyId,
        userId: ownerUserId,
        voucherType: "sales",
        date: "2025-10-10",
        lines: [
          { accountId: debtorAccountId, debit: "5000.00", credit: "0.00" },
          { accountId: salesAccountId, debit: "0.00", credit: "5000.00" },
        ],
      };
      const { voucher } = await createDraftVoucher(tx, input);
      return postVoucher(tx, companyId, ownerUserId, voucher.id);
    });

    // DB trigger must reject direct deletion and core-field tampering on posted voucher
    await expect(
      sql`DELETE FROM voucher WHERE id = ${v1.id}::uuid`,
    ).rejects.toThrow(/cannot be deleted/i);
    await expect(
      sql`UPDATE voucher SET total_amount = 1.00 WHERE id = ${v1.id}::uuid`,
    ).rejects.toThrow(/cannot be edited/i);

    // Post expense and then reverse another temporary entry
    const vExp = await withTenantTx(sql, companyId, ownerUserId, async (tx) =>
      createAndPostVoucher(tx, {
        companyId,
        userId: ownerUserId,
        voucherType: "payment",
        date: "2025-11-15",
        lines: [
          { accountId: expenseAccountId, debit: "1200.00", credit: "0.00" },
          { accountId: cashAccountId, debit: "0.00", credit: "1200.00" },
        ],
      }),
    );
    await withTenantTx(sql, companyId, ownerUserId, async (tx) =>
      reverseVoucher(
        tx,
        companyId,
        ownerUserId,
        vExp.id,
        "Reverse duplicate rent",
      ),
    );
    // Re-post net rent expense of 1200.00
    await withTenantTx(sql, companyId, ownerUserId, async (tx) =>
      createAndPostVoucher(tx, {
        companyId,
        userId: ownerUserId,
        voucherType: "payment",
        date: "2025-11-16",
        lines: [
          { accountId: expenseAccountId, debit: "1200.00", credit: "0.00" },
          { accountId: cashAccountId, debit: "0.00", credit: "1200.00" },
        ],
      }),
    );

    const health = await withTenantTx(sql, companyId, ownerUserId, (tx) =>
      verifyBooksHealth(tx, companyId),
    );
    expect(health.healthy).toBe(true);
    expect(new Decimal(health.totalDebit).equals(health.totalCredit)).toBe(
      true,
    );
    expect(health.projectionDrifts).toEqual([]);
    expect(health.unbalancedVoucherIds).toEqual([]);
  });

  it("detects simulated account_balance drift and repairs it cleanly via reconcileAccountBalances", async () => {
    await sql`
      UPDATE account_balance
      SET debit_total = debit_total + 99.00
      WHERE company_id = ${companyId}::uuid AND account_id = ${debtorAccountId}::uuid
    `;

    const badHealth = await withTenantTx(sql, companyId, ownerUserId, (tx) =>
      verifyBooksHealth(tx, companyId),
    );
    expect(badHealth.healthy).toBe(false);
    expect(badHealth.projectionDrifts.length).toBe(1);

    await withTenantTx(sql, companyId, ownerUserId, (tx) =>
      reconcileAccountBalances(tx, companyId, ownerUserId),
    );

    const repaired = await withTenantTx(sql, companyId, ownerUserId, (tx) =>
      verifyBooksHealth(tx, companyId),
    );
    expect(repaired.healthy).toBe(true);
    expect(repaired.projectionDrifts).toEqual([]);
  });

  it("closes FY with P&L closing journal voucher into Reserves & Surplus and creates next FY", async () => {
    const closing = await withTenantTx(sql, companyId, ownerUserId, (tx) =>
      closeFiscalYearWithClosingEntry(tx, {
        companyId,
        userId: ownerUserId,
        fiscalYearId,
      }),
    );
    expect(closing.closedYear.isClosed).toBe(true);
    expect(closing.closingVoucherId).toBeTruthy();
    expect(closing.netProfitOrLoss).toBe("3800.00");
    expect(closing.nextYearId).toBeTruthy();

    // Reserves & Surplus must hold 3800.00 Cr
    const [eqBal] = await sql`
      SELECT credit_total, net_balance, net_balance_type
      FROM account_balance
      WHERE company_id = ${companyId}::uuid AND account_id = ${equityAccountId}::uuid
    `;
    expect(eqBal.net_balance).toBe("3800.00");
    expect(eqBal.net_balance_type).toBe("Cr");

    // Books remain 100% healthy after closing transfer
    const postCloseHealth = await withTenantTx(
      sql,
      companyId,
      ownerUserId,
      (tx) => verifyBooksHealth(tx, companyId),
    );
    expect(postCloseHealth.healthy).toBe(true);
  });
});
