import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomInt, randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  VOUCHER_TYPES,
  previewVoucher,
  previewVoucherLedgerEffects,
  createDraftVoucher,
  updateDraftVoucher,
  postVoucher,
  reverseVoucher,
  amendVoucher,
  fromSingleEntry,
  type CreateVoucherInput,
} from "../index";

const sql = createSql();

describe("Voucher Entry & Kernel Accounting (P6)", () => {
  let testCompanyId: string;
  let testUserId: string;
  let cashAccountId: string;
  let bankAccountId: string;
  let salesAccountId: string;
  let customerAccountId: string;
  let supplierAccountId: string;
  let stockItemId: string;
  let godownId: string;

  beforeAll(async () => {
    testUserId = "user_p6_tester";
    // 1. Create a test company
    const [c] = await sql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES ('P6 Voucher Test Co Ltd', ${testUserId}, '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    testCompanyId = c.id;

    // 2. Create the financial year used by voucher posting tests
    await sql`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date)
      VALUES (${testCompanyId}, 'FY 2026-27', '2026-04-01', '2027-03-31')
    `;

    // 3. Create primary account groups
    const [grpAssets] = await sql`
      INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
      VALUES (${testCompanyId}, 'Current Assets', 'asset', true, true, 'current_assets')
      RETURNING id
    `;
    const [grpDebtors] = await sql`
      INSERT INTO account_group (company_id, parent_id, name, nature, is_predefined, is_party_group, reserved_key)
      VALUES (${testCompanyId}, ${grpAssets.id}, 'Sundry Debtors', 'asset', true, true, 'sundry_debtors')
      RETURNING id
    `;
    const [grpLiab] = await sql`
      INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
      VALUES (${testCompanyId}, 'Current Liabilities', 'liability', true, true, 'current_liabilities')
      RETURNING id
    `;
    const [grpCreditors] = await sql`
      INSERT INTO account_group (company_id, parent_id, name, nature, is_predefined, is_party_group, reserved_key)
      VALUES (${testCompanyId}, ${grpLiab.id}, 'Sundry Creditors', 'liability', true, true, 'sundry_creditors')
      RETURNING id
    `;
    const [grpIncome] = await sql`
      INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
      VALUES (${testCompanyId}, 'Sales Accounts', 'income', true, true, 'sales_accounts')
      RETURNING id
    `;

    // 4. Create ledgers
    const [cash] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_system, opening_balance, opening_balance_type)
      VALUES (${testCompanyId}, ${grpAssets.id}, 'Cash', true, '10000.00', 'Dr')
      RETURNING id
    `;
    cashAccountId = cash.id;

    // Seed cash balance
    await sql`
      INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type)
      VALUES (${testCompanyId}, ${cashAccountId}, '10000.00', '0.00', '10000.00', 'Dr')
    `;

    const [bank] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_system, opening_balance, opening_balance_type)
      VALUES (${testCompanyId}, ${grpAssets.id}, 'HDFC Bank', false, '50000.00', 'Dr')
      RETURNING id
    `;
    bankAccountId = bank.id;

    await sql`
      INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type)
      VALUES (${testCompanyId}, ${bankAccountId}, '50000.00', '0.00', '50000.00', 'Dr')
    `;

    const [sales] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_system, opening_balance, opening_balance_type)
      VALUES (${testCompanyId}, ${grpIncome.id}, 'Sales Local', false, '0.00', 'Cr')
      RETURNING id
    `;
    salesAccountId = sales.id;

    const [cust] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, party_type, opening_balance, opening_balance_type)
      VALUES (${testCompanyId}, ${grpDebtors.id}, 'Alpha Enterprises', true, 'debtor', '0.00', 'Dr')
      RETURNING id
    `;
    customerAccountId = cust.id;

    const [supp] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, party_type, opening_balance, opening_balance_type)
      VALUES (${testCompanyId}, ${grpCreditors.id}, 'Beta Supplies', true, 'creditor', '0.00', 'Cr')
      RETURNING id
    `;
    supplierAccountId = supp.id;
    await sql`
      INSERT INTO account_balance (
        company_id, account_id, debit_total, credit_total, net_balance, net_balance_type
      )
      VALUES (${testCompanyId}, ${supplierAccountId}, '0.00', '0.00', '0.00', 'Cr')
    `;

    // 5. Create Godown & Stock Item
    const [gd] = await sql`
      INSERT INTO godown (company_id, name)
      VALUES (${testCompanyId}, 'Main Warehouse')
      RETURNING id
    `;
    godownId = gd.id;

    const [it] = await sql`
      INSERT INTO stock_item (company_id, name, base_unit, hsn_sac)
      VALUES (${testCompanyId}, 'Industrial Widget A', 'Nos', '84713010')
      RETURNING id
    `;
    stockItemId = it.id;
  });

  afterAll(async () => {
    if (testCompanyId) {
      await sql`DELETE FROM company WHERE id = ${testCompanyId}`;
    }
  });

  it("supports all 13 voucher types in schema", () => {
    expect(VOUCHER_TYPES).toHaveLength(13);
    expect(VOUCHER_TYPES).toContain("sales");
    expect(VOUCHER_TYPES).toContain("purchase");
    expect(VOUCHER_TYPES).toContain("receipt");
    expect(VOUCHER_TYPES).toContain("payment");
    expect(VOUCHER_TYPES).toContain("journal");
    expect(VOUCHER_TYPES).toContain("contra");
    expect(VOUCHER_TYPES).toContain("credit_note");
    expect(VOUCHER_TYPES).toContain("debit_note");
    expect(VOUCHER_TYPES).toContain("delivery_note");
    expect(VOUCHER_TYPES).toContain("receipt_note");
    expect(VOUCHER_TYPES).toContain("purchase_order");
    expect(VOUCHER_TYPES).toContain("stock_journal");
    expect(VOUCHER_TYPES).toContain("memorandum");
  });

  it("converts single-entry payment and receipt to balanced double-entry lines", () => {
    // Payment single entry
    const paymentLines = fromSingleEntry(bankAccountId, "payment", [
      {
        accountId: supplierAccountId,
        amount: "4500.00",
        narration: "Invoice payment",
      },
    ]);
    expect(paymentLines).toHaveLength(2);
    expect(paymentLines[0].accountId).toBe(bankAccountId);
    expect(paymentLines[0].credit).toBe("4500.00");
    expect(paymentLines[0].debit).toBe("0.00");
    expect(paymentLines[1].accountId).toBe(supplierAccountId);
    expect(paymentLines[1].debit).toBe("4500.00");
    expect(paymentLines[1].credit).toBe("0.00");

    const prev = previewVoucher({
      companyId: testCompanyId,
      userId: testUserId,
      voucherType: "payment",
      date: "2026-05-10",
      lines: paymentLines,
    });
    expect(prev.isBalanced).toBe(true);
    expect(prev.totalDebit).toBe("4500.00");
    expect(prev.totalCredit).toBe("4500.00");
  });

  it("previews ledger effects before posting (showing current and projected balances)", async () => {
    const input: CreateVoucherInput = {
      companyId: testCompanyId,
      userId: testUserId,
      voucherType: "sales",
      date: "2026-05-15",
      lines: [
        {
          accountId: customerAccountId,
          debit: "15000.00",
          credit: "0.00",
          ledgerName: "Alpha Enterprises",
        },
        {
          accountId: salesAccountId,
          debit: "0.00",
          credit: "15000.00",
          ledgerName: "Sales Local",
        },
      ],
    };

    const preview = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        return previewVoucherLedgerEffects(tx, input);
      },
    );

    expect(preview.isBalanced).toBe(true);
    expect(preview.ledgerEffects).toHaveLength(2);

    const custEffect = preview.ledgerEffects!.find(
      (e) => e.accountId === customerAccountId,
    )!;
    expect(custEffect.currentBalance).toBe("0.00");
    expect(custEffect.currentBalanceType).toBe("Dr");
    expect(custEffect.debitDelta).toBe("15000.00");
    expect(custEffect.projectedBalance).toBe("15000.00");
    expect(custEffect.projectedBalanceType).toBe("Dr");

    const salesEffect = preview.ledgerEffects!.find(
      (e) => e.accountId === salesAccountId,
    )!;
    expect(salesEffect.creditDelta).toBe("15000.00");
    expect(salesEffect.projectedBalance).toBe("15000.00");
    expect(salesEffect.projectedBalanceType).toBe("Cr");
  });

  it("creates, saves draft, updates draft, and posts voucher with bill allocations and stock lines", async () => {
    const draftInput: CreateVoucherInput = {
      companyId: testCompanyId,
      userId: testUserId,
      voucherType: "sales",
      date: "2026-05-20",
      narration: "Sale of widgets with New Ref bill allocation",
      lines: [
        {
          accountId: customerAccountId,
          debit: "12000.00",
          credit: "0.00",
          billAllocations: [
            {
              billType: "new_ref",
              billName: "INV-2026-001",
              amount: "12000.00",
              dueDate: "2026-06-20",
              creditPeriodDays: 30,
            },
          ],
        },
        {
          accountId: salesAccountId,
          debit: "0.00",
          credit: "12000.00",
        },
      ],
      stockLines: [
        {
          stockItemId,
          stockItemName: "Industrial Widget A",
          godownId,
          godownName: "Main Warehouse",
          batchName: "BATCH-2026-05",
          serialNumber: "SN-98765",
          quantity: "10.0000",
          rate: "1200.00",
          amount: "12000.00",
        },
      ],
    };

    // 1. Create draft
    const draftResult = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        return createDraftVoucher(tx, draftInput);
      },
    );

    expect(draftResult.voucher.status).toBe("draft");
    expect(draftResult.voucher.voucherNumber).toBe("DRAFT");
    expect(draftResult.lines).toHaveLength(2);
    expect(draftResult.stockLines).toHaveLength(1);

    // 2. Update draft (amend amount before posting)
    draftInput.lines[0].debit = "14000.00";
    draftInput.lines[0].billAllocations![0].amount = "14000.00";
    draftInput.lines[1].credit = "14000.00";
    draftInput.stockLines![0].quantity = "10.0000";
    draftInput.stockLines![0].rate = "1400.00";
    draftInput.stockLines![0].amount = "14000.00";

    const updatedDraft = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        return updateDraftVoucher(tx, draftResult.voucher.id, draftInput);
      },
    );
    expect(updatedDraft.voucher.status).toBe("draft");
    expect(updatedDraft.voucher.totalAmount).toBe("14000.00");

    // 3. Post voucher
    const posted = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        return postVoucher(
          tx,
          testCompanyId,
          testUserId,
          draftResult.voucher.id,
        );
      },
    );

    expect(posted.status).toBe("posted");
    expect(posted.voucherNumber).toMatch(/^SAL-\d{5}$/);
    expect(posted.totalAmount).toBe("14000.00");

    // 4. Verify account balance projections updated
    const [custBal] = await sql`
      SELECT net_balance, net_balance_type, debit_total, credit_total
      FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${customerAccountId}
    `;
    expect(custBal.net_balance).toBe("14000.00");
    expect(custBal.net_balance_type).toBe("Dr");
    expect(custBal.debit_total).toBe("14000.00");

    const [salesBal] = await sql`
      SELECT net_balance, net_balance_type, credit_total
      FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${salesAccountId}
    `;
    expect(salesBal.net_balance).toBe("14000.00");
    expect(salesBal.net_balance_type).toBe("Cr");
  });

  it("numbers 20 concurrent posts gaplessly across three companies", async () => {
    const fixtures: {
      companyId: string;
      cashAccountId: string;
      supplierAccountId: string;
    }[] = [];
    const createdCompanyIds: string[] = [];
    const postsPerCompany = [7, 7, 6];

    try {
      for (let index = 0; index < postsPerCompany.length; index += 1) {
        const [company] = await sql`
          INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
          VALUES (${`Concurrent Voucher Test ${randomUUID()}`}, ${testUserId}, '2026-04-01', NOW(), NOW())
          RETURNING id
        `;
        createdCompanyIds.push(company.id);

        await sql`
          INSERT INTO fiscal_year (company_id, name, start_date, end_date)
          VALUES (${company.id}, 'FY 2026-27', '2026-04-01', '2027-03-31')
        `;
        const [grpAssets] = await sql`
          INSERT INTO account_group (company_id, name, nature, is_predefined)
          VALUES (${company.id}, 'Current Assets', 'asset', true)
          RETURNING id
        `;
        const [grpLiabilities] = await sql`
          INSERT INTO account_group (company_id, name, nature, is_predefined, is_primary, reserved_key)
          VALUES (${company.id}, 'Current Liabilities', 'liability', true, true, 'current_liabilities')
          RETURNING id
        `;
        const [grpCreditors] = await sql`
          INSERT INTO account_group (company_id, parent_id, name, nature, is_predefined, is_party_group, reserved_key)
          VALUES (${company.id}, ${grpLiabilities.id}, 'Sundry Creditors', 'liability', true, true, 'sundry_creditors')
          RETURNING id
        `;
        const [cash] = await sql`
          INSERT INTO account (company_id, account_group_id, name, is_system, opening_balance, opening_balance_type)
          VALUES (${company.id}, ${grpAssets.id}, 'Cash', true, '10000.00', 'Dr')
          RETURNING id
        `;
        const [supplier] = await sql`
          INSERT INTO account (company_id, account_group_id, name, is_party, party_type, opening_balance, opening_balance_type)
          VALUES (${company.id}, ${grpCreditors.id}, 'Supplier', true, 'creditor', '0.00', 'Cr')
          RETURNING id
        `;
        await sql`
          INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type)
          VALUES
            (${company.id}, ${cash.id}, '10000.00', '0.00', '10000.00', 'Dr'),
            (${company.id}, ${supplier.id}, '0.00', '0.00', '0.00', 'Cr')
        `;
        fixtures.push({
          companyId: company.id,
          cashAccountId: cash.id,
          supplierAccountId: supplier.id,
        });
      }

      const posts = fixtures.flatMap((fixture, companyIndex) =>
        Array.from(
          { length: postsPerCompany[companyIndex] },
          async (_, postIndex) =>
            withTenantTx(sql, fixture.companyId, testUserId, async (tx) => {
              const input: CreateVoucherInput = {
                companyId: fixture.companyId,
                userId: testUserId,
                voucherType: "payment",
                date: "2026-05-25",
                narration: `Concurrent payment ${postIndex + 1}`,
                lines: [
                  {
                    accountId: fixture.supplierAccountId,
                    debit: "100.00",
                    credit: "0.00",
                  },
                  {
                    accountId: fixture.cashAccountId,
                    debit: "0.00",
                    credit: "100.00",
                  },
                ],
              };
              const { voucher } = await createDraftVoucher(tx, input);
              const result = await postVoucher(
                tx,
                fixture.companyId,
                testUserId,
                voucher.id,
              );
              return {
                companyId: fixture.companyId,
                voucherNumber: result.voucherNumber,
              };
            }),
        ),
      );
      const results = await Promise.all(posts);

      for (const [companyIndex, fixture] of fixtures.entries()) {
        const voucherNumbers = results
          .filter((result) => result.companyId === fixture.companyId)
          .map((result) => result.voucherNumber)
          .sort();
        const count = postsPerCompany[companyIndex];

        expect(new Set(voucherNumbers).size).toBe(count);
        for (let index = 0; index < count; index += 1) {
          expect(voucherNumbers[index]).toBe(
            `PAY-${String(index + 1).padStart(5, "0")}`,
          );
        }
      }
    } finally {
      await Promise.all(
        createdCompanyIds.map(
          (companyId) => sql`DELETE FROM company WHERE id = ${companyId}`,
        ),
      );
    }
  });

  it("preserves accounting invariants across 500 random valid postings", async () => {
    const marker = `QA random invariant ${randomUUID()}`;
    const amountsInCents = Array.from({ length: 500 }, () =>
      randomInt(1, 1000),
    );
    const expectedTotalCents = amountsInCents.reduce(
      (total, amount) => total + amount,
      0,
    );
    const toCents = (amount: string) => {
      const [whole, fraction = "00"] = amount.split(".");
      return Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
    };
    const [cashBefore] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${cashAccountId}
    `;
    const [supplierBefore] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${supplierAccountId}
    `;
    const voucherNumbers: string[] = [];

    for (const [index, amountInCents] of amountsInCents.entries()) {
      const amount = `${Math.floor(amountInCents / 100)}.${String(amountInCents % 100).padStart(2, "0")}`;
      const result = await withTenantTx(
        sql,
        testCompanyId,
        testUserId,
        async (tx) => {
          const input: CreateVoucherInput = {
            companyId: testCompanyId,
            userId: testUserId,
            voucherType: "payment",
            date: "2026-05-25",
            narration: `${marker} ${index + 1}`,
            lines: [
              { accountId: supplierAccountId, debit: amount, credit: "0.00" },
              { accountId: cashAccountId, debit: "0.00", credit: amount },
            ],
          };
          const { voucher } = await createDraftVoucher(tx, input);
          return postVoucher(tx, testCompanyId, testUserId, voucher.id);
        },
      );
      voucherNumbers.push(result.voucherNumber);
    }

    const [voucherSummary] = await sql`
      SELECT COUNT(*)::int AS count,
        COUNT(DISTINCT voucher_number)::int AS unique_count,
        COALESCE(SUM(total_amount), 0)::text AS amount_total
      FROM voucher
      WHERE company_id = ${testCompanyId}
        AND narration LIKE ${`${marker}%`}
        AND status = 'posted'
    `;
    const [lineSummary] = await sql`
      SELECT COUNT(*)::int AS count,
        COALESCE(SUM(line.debit), 0)::text AS debit_total,
        COALESCE(SUM(line.credit), 0)::text AS credit_total
      FROM voucher_line line
      JOIN voucher ON voucher.id = line.voucher_id
        AND voucher.company_id = line.company_id
      WHERE voucher.company_id = ${testCompanyId}
        AND voucher.narration LIKE ${`${marker}%`}
        AND voucher.status = 'posted'
    `;
    const [cashAfter] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${cashAccountId}
    `;
    const [supplierAfter] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${supplierAccountId}
    `;

    expect(voucherSummary.count).toBe(500);
    expect(voucherSummary.unique_count).toBe(500);
    expect(toCents(voucherSummary.amount_total)).toBe(expectedTotalCents);
    expect(lineSummary.count).toBe(1000);
    expect(toCents(lineSummary.debit_total)).toBe(expectedTotalCents);
    expect(toCents(lineSummary.credit_total)).toBe(expectedTotalCents);
    expect(toCents(cashAfter.debit_total)).toBe(
      toCents(cashBefore.debit_total),
    );
    expect(
      toCents(cashAfter.credit_total) - toCents(cashBefore.credit_total),
    ).toBe(expectedTotalCents);
    expect(
      toCents(supplierAfter.debit_total) - toCents(supplierBefore.debit_total),
    ).toBe(expectedTotalCents);
    expect(toCents(supplierAfter.credit_total)).toBe(
      toCents(supplierBefore.credit_total),
    );

    voucherNumbers.sort();
    for (let index = 0; index < voucherNumbers.length; index += 1) {
      expect(voucherNumbers[index]).toBe(
        `PAY-${String(index + 1).padStart(5, "0")}`,
      );
    }
  });

  it("posts a draft only once when the same post request is retried concurrently", async () => {
    const amount = "10.00";
    const [cashBefore] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${cashAccountId}
    `;
    const [supplierBefore] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${supplierAccountId}
    `;
    const draft = await withTenantTx(sql, testCompanyId, testUserId, (tx) =>
      createDraftVoucher(tx, {
        companyId: testCompanyId,
        userId: testUserId,
        voucherType: "payment",
        date: "2026-05-25",
        narration: `Idempotent payment ${randomUUID()}`,
        lines: [
          { accountId: supplierAccountId, debit: amount, credit: "0.00" },
          { accountId: cashAccountId, debit: "0.00", credit: amount },
        ],
      }),
    );
    const post = () =>
      withTenantTx(sql, testCompanyId, testUserId, (tx) =>
        postVoucher(tx, testCompanyId, testUserId, draft.voucher.id),
      );

    const [first, retry] = await Promise.all([post(), post()]);
    const [cashAfter] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${cashAccountId}
    `;
    const [supplierAfter] = await sql`
      SELECT debit_total, credit_total FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${supplierAccountId}
    `;

    expect(first.id).toBe(draft.voucher.id);
    expect(retry.id).toBe(first.id);
    expect(retry.status).toBe("posted");
    expect(retry.voucherNumber).toBe(first.voucherNumber);
    expect(
      new Decimal(cashAfter.credit_total)
        .minus(cashBefore.credit_total)
        .toFixed(2),
    ).toBe(amount);
    expect(
      new Decimal(supplierAfter.debit_total)
        .minus(supplierBefore.debit_total)
        .toFixed(2),
    ).toBe(amount);
  });

  it("enforces period lock on voucher creation and posting", async () => {
    const savedDraft = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      (tx) =>
        createDraftVoucher(tx, {
          companyId: testCompanyId,
          userId: testUserId,
          voucherType: "journal",
          date: "2026-04-15",
          narration: `Saved before period lock ${randomUUID()}`,
          lines: [
            { accountId: cashAccountId, debit: "500.00", credit: "0.00" },
            { accountId: bankAccountId, debit: "0.00", credit: "500.00" },
          ],
        }),
    );

    // Set a period lock up to 2026-05-01
    await sql`
      INSERT INTO period_lock (company_id, locked_upto_date)
      VALUES (${testCompanyId}, '2026-05-01')
    `;

    // A draft created before the lock must still be rejected at post time.
    await expect(
      withTenantTx(sql, testCompanyId, testUserId, (tx) =>
        postVoucher(tx, testCompanyId, testUserId, savedDraft.voucher.id),
      ),
    ).rejects.toThrow(/locked period/);

    const [persistedDraft] = await sql`
      SELECT status FROM voucher
      WHERE company_id = ${testCompanyId} AND id = ${savedDraft.voucher.id}
    `;
    expect(persistedDraft.status).toBe("draft");

    // Creating another backdated voucher after the lock is also rejected.
    const backdatedInput: CreateVoucherInput = {
      companyId: testCompanyId,
      userId: testUserId,
      voucherType: "journal",
      date: "2026-04-15",
      lines: [
        { accountId: cashAccountId, debit: "500.00", credit: "0.00" },
        { accountId: bankAccountId, debit: "0.00", credit: "500.00" },
      ],
    };

    await expect(
      withTenantTx(sql, testCompanyId, testUserId, async (tx) => {
        return createDraftVoucher(tx, backdatedInput);
      }),
    ).rejects.toThrow(/locked period/);

    // Clean up period lock
    await sql`DELETE FROM period_lock WHERE company_id = ${testCompanyId}`;
  });

  it("reverses a posted voucher cleanly, swapping debits/credits and adjusting balances", async () => {
    // 1. Post a payment of 2000 from Bank to Supplier
    const input: CreateVoucherInput = {
      companyId: testCompanyId,
      userId: testUserId,
      voucherType: "payment",
      date: "2026-06-01",
      lines: [
        { accountId: supplierAccountId, debit: "2000.00", credit: "0.00" },
        { accountId: bankAccountId, debit: "0.00", credit: "2000.00" },
      ],
    };

    const posted = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        const { voucher } = await createDraftVoucher(tx, input);
        return postVoucher(tx, testCompanyId, testUserId, voucher.id);
      },
    );

    const [balBeforeRev] = await sql`
      SELECT net_balance FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${bankAccountId}
    `;
    // Initial was 50000 Dr, after 2000 Cr -> 48000 Dr
    expect(balBeforeRev.net_balance).toBe("48000.00");

    // 2. Reverse voucher
    const revResult = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        return reverseVoucher(
          tx,
          testCompanyId,
          testUserId,
          posted.id,
          "Payment cancelled by vendor request",
        );
      },
    );

    expect(revResult.reversalVoucher.status).toBe("posted");
    expect(revResult.reversalVoucher.referenceId).toBe(posted.id);

    // 3. Verify original voucher status is 'reversed'
    const [origAfterRev] = await sql`
      SELECT status FROM voucher WHERE id = ${posted.id}
    `;
    expect(origAfterRev.status).toBe("reversed");

    // 4. Verify balance is restored: 48000 Dr + 2000 Dr = 50000 Dr
    const [balAfterRev] = await sql`
      SELECT net_balance, net_balance_type FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${bankAccountId}
    `;
    expect(balAfterRev.net_balance).toBe("50000.00");
    expect(balAfterRev.net_balance_type).toBe("Dr");
  });

  it("amends a posted voucher by atomically reversing original and posting amended entry", async () => {
    // 1. Post original voucher of 3000
    const input: CreateVoucherInput = {
      companyId: testCompanyId,
      userId: testUserId,
      voucherType: "sales",
      date: "2026-06-10",
      lines: [
        { accountId: customerAccountId, debit: "3000.00", credit: "0.00" },
        { accountId: salesAccountId, debit: "0.00", credit: "3000.00" },
      ],
    };

    const originalPosted = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        const { voucher } = await createDraftVoucher(tx, input);
        return postVoucher(tx, testCompanyId, testUserId, voucher.id);
      },
    );

    // 2. Amend to 3500
    const amendedInput: CreateVoucherInput = {
      ...input,
      date: "2026-06-10",
      lines: [
        { accountId: customerAccountId, debit: "3500.00", credit: "0.00" },
        { accountId: salesAccountId, debit: "0.00", credit: "3500.00" },
      ],
    };

    const amendedVoucher = await withTenantTx(
      sql,
      testCompanyId,
      testUserId,
      async (tx) => {
        return amendVoucher(
          tx,
          testCompanyId,
          testUserId,
          originalPosted.id,
          amendedInput,
        );
      },
    );

    expect(amendedVoucher.status).toBe("posted");
    expect(amendedVoucher.totalAmount).toBe("3500.00");

    // Original must be marked 'amended'
    const [orig] =
      await sql`SELECT status FROM voucher WHERE id = ${originalPosted.id}`;
    expect(orig.status).toBe("amended");
  });

  it("optional vouchers and post-dated vouchers do not affect ledger balances", async () => {
    const [cashBefore] = await sql`
      SELECT net_balance FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${cashAccountId}
    `;

    // 1. Optional voucher
    await withTenantTx(sql, testCompanyId, testUserId, async (tx) => {
      const input: CreateVoucherInput = {
        companyId: testCompanyId,
        userId: testUserId,
        voucherType: "payment",
        date: "2026-06-15",
        isOptional: true,
        lines: [
          { accountId: supplierAccountId, debit: "7000.00", credit: "0.00" },
          { accountId: cashAccountId, debit: "0.00", credit: "7000.00" },
        ],
      };
      const { voucher } = await createDraftVoucher(tx, input);
      return postVoucher(tx, testCompanyId, testUserId, voucher.id);
    });

    // Balance must be unchanged
    const [cashAfterOptional] = await sql`
      SELECT net_balance FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${cashAccountId}
    `;
    expect(cashAfterOptional.net_balance).toBe(cashBefore.net_balance);

    // 2. Post-dated voucher
    await withTenantTx(sql, testCompanyId, testUserId, async (tx) => {
      const input: CreateVoucherInput = {
        companyId: testCompanyId,
        userId: testUserId,
        voucherType: "payment",
        date: "2026-06-20",
        effectiveDate: "2026-10-01",
        isPostDated: true,
        lines: [
          { accountId: supplierAccountId, debit: "8000.00", credit: "0.00" },
          { accountId: cashAccountId, debit: "0.00", credit: "8000.00" },
        ],
      };
      const { voucher } = await createDraftVoucher(tx, input);
      return postVoucher(tx, testCompanyId, testUserId, voucher.id);
    });

    const [cashAfterPostDated] = await sql`
      SELECT net_balance FROM account_balance
      WHERE company_id = ${testCompanyId} AND account_id = ${cashAccountId}
    `;
    expect(cashAfterPostDated.net_balance).toBe(cashBefore.net_balance);
  });

  it("D-03: blocks posting regular future-dated vouchers past IST today unless marked post-dated or optional", async () => {
    await expect(
      withTenantTx(sql, testCompanyId, testUserId, async (tx) => {
        const input: CreateVoucherInput = {
          companyId: testCompanyId,
          userId: testUserId,
          voucherType: "payment",
          date: "2027-03-20",
          lines: [
            { accountId: supplierAccountId, debit: "100.00", credit: "0.00" },
            { accountId: cashAccountId, debit: "0.00", credit: "100.00" },
          ],
        };
        const { voucher } = await createDraftVoucher(tx, input);
        return postVoucher(tx, testCompanyId, testUserId, voucher.id);
      }),
    ).rejects.toThrow(/future-dated/i);
  });
});
