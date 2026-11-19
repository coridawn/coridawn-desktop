import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Decimal from "decimal.js";
import { createSql, withTenantTx, seedCompanyMasters } from "@indisoftpro/db";
import {
  createDraftVoucher,
  postVoucher,
  reverseVoucher,
  type CreateVoucherInput,
} from "../index";

const sql = createSql();

describe("P6 Gate: Golden Dataset Accounting Tie-Out", () => {
  let companyId: string;
  const userId = "p6_golden_tester";

  // Account IDs
  let sbiBankId: string;
  let cashId: string;
  let acmeCorpId: string;
  let zenithSuppliersId: string;
  let purchaseAccId: string;
  let salesAccId: string;
  let inputCgstId: string;
  let inputSgstId: string;
  let outputCgstId: string;
  let outputSgstId: string;
  let officeEquipmentId: string;
  let depreciationId: string;

  beforeAll(async () => {
    // 1. Create company
    const [c] = await sql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES ('Golden Dataset Testing India Pvt Ltd', ${userId}, '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = c.id;

    // 2. Seed the financial year used by all golden-dataset vouchers
    await sql`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date)
      VALUES (${companyId}, 'FY 2026-27', '2026-04-01', '2027-03-31')
    `;

    // 3. Seed standard company masters (groups, predefined ledgers, units, voucher types)
    await withTenantTx(sql, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
    });

    // 4. Query seeded predefined ledgers
    const [cashRow] =
      await sql`SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Cash'`;
    cashId = cashRow.id;
    // Set cash opening balance 25,000.00 Dr
    await sql`
      UPDATE account SET opening_balance = '25000.00', opening_balance_type = 'Dr' WHERE id = ${cashId}
    `;
    await sql`
      UPDATE account_balance SET debit_total = '25000.00', net_balance = '25000.00', net_balance_type = 'Dr'
      WHERE company_id = ${companyId} AND account_id = ${cashId}
    `;

    const [salesRow] =
      await sql`SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Sales Account'`;
    salesAccId = salesRow.id;

    const [purchaseRow] =
      await sql`SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Purchase Account'`;
    purchaseAccId = purchaseRow.id;

    const [inCgstRow] =
      await sql`SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Input CGST'`;
    inputCgstId = inCgstRow.id;

    const [inSgstRow] =
      await sql`SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Input SGST'`;
    inputSgstId = inSgstRow.id;

    const [outCgstRow] =
      await sql`SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Output CGST'`;
    outputCgstId = outCgstRow.id;

    const [outSgstRow] =
      await sql`SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Output SGST'`;
    outputSgstId = outSgstRow.id;

    // 4. Create custom ledgers for the golden dataset
    const [bankGrp] =
      await sql`SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'bank_accounts'`;
    const [debtorGrp] =
      await sql`SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'sundry_debtors'`;
    const [creditorGrp] =
      await sql`SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'sundry_creditors'`;
    const [faGrp] =
      await sql`SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'fixed_assets'`;
    const [expGrp] =
      await sql`SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'indirect_expenses'`;

    // SBI Bank with 1,00,000.00 Dr opening balance
    const [bankRow] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_system, opening_balance, opening_balance_type)
      VALUES (${companyId}, ${bankGrp.id}, 'State Bank of India', false, '100000.00', 'Dr')
      RETURNING id
    `;
    sbiBankId = bankRow.id;
    await sql`
      INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type)
      VALUES (${companyId}, ${sbiBankId}, '100000.00', '0.00', '100000.00', 'Dr')
    `;

    // Office Equipment with 50,000.00 Dr opening balance
    const [faRow] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_system, opening_balance, opening_balance_type)
      VALUES (${companyId}, ${faGrp.id}, 'Office Equipment', false, '50000.00', 'Dr')
      RETURNING id
    `;
    officeEquipmentId = faRow.id;
    await sql`
      INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type)
      VALUES (${companyId}, ${officeEquipmentId}, '50000.00', '0.00', '50000.00', 'Dr')
    `;

    // Acme Corp (Debtor)
    const [acmeRow] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, party_type, opening_balance, opening_balance_type)
      VALUES (${companyId}, ${debtorGrp.id}, 'Acme Corp', true, 'debtor', '0.00', 'Dr')
      RETURNING id
    `;
    acmeCorpId = acmeRow.id;

    // Zenith Suppliers (Creditor)
    const [zenithRow] = await sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, party_type, opening_balance, opening_balance_type)
      VALUES (${companyId}, ${creditorGrp.id}, 'Zenith Suppliers', true, 'creditor', '0.00', 'Cr')
      RETURNING id
    `;
    zenithSuppliersId = zenithRow.id;

    // Depreciation (Expense) — reuse seeded ledger if present
    const [existingDep] = await sql`
      SELECT id FROM account
      WHERE company_id = ${companyId}
        AND lower(trim(name)) = 'depreciation'
        AND COALESCE(is_archived, false) = false
      LIMIT 1
    `;
    if (existingDep) {
      depreciationId = existingDep.id;
    } else {
      const [depRow] = await sql`
        INSERT INTO account (company_id, account_group_id, name, is_system, opening_balance, opening_balance_type)
        VALUES (${companyId}, ${expGrp.id}, 'Depreciation', false, '0.00', 'Dr')
        RETURNING id
      `;
      depreciationId = depRow.id;
    }
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}`;
    }
  });

  it("posts full golden dataset and ties exactly to hand-derived ledger balances", async () => {
    // -------------------------------------------------------------------------
    // VOUCHER 1: Purchase Voucher (PUR-00001)
    // Zenith Suppliers: Cr 23,600.00; Purchase: Dr 20,000.00; Input CGST: Dr 1,800.00; Input SGST: Dr 1,800.00
    // -------------------------------------------------------------------------
    const v1Input: CreateVoucherInput = {
      companyId,
      userId,
      voucherType: "purchase",
      date: "2026-04-05",
      referenceNo: "ZEN-041",
      narration: "Raw materials purchase under GST",
      lines: [
        {
          accountId: zenithSuppliersId,
          debit: "0.00",
          credit: "23600.00",
          billAllocations: [
            {
              billType: "new_ref",
              billName: "ZEN-041",
              amount: "23600.00",
              creditPeriodDays: 30,
            },
          ],
        },
        { accountId: purchaseAccId, debit: "20000.00", credit: "0.00" },
        { accountId: inputCgstId, debit: "1800.00", credit: "0.00" },
        { accountId: inputSgstId, debit: "1800.00", credit: "0.00" },
      ],
    };
    const v1 = await withTenantTx(sql, companyId, userId, async (tx) => {
      const { voucher } = await createDraftVoucher(tx, v1Input);
      return postVoucher(tx, companyId, userId, voucher.id);
    });
    expect(v1.voucherNumber).toBe("PUR/0001");

    // -------------------------------------------------------------------------
    // VOUCHER 2: Payment Voucher (PAY-00001)
    // Settle Zenith Suppliers invoice via SBI Bank: Dr 23,600.00 / Cr 23,600.00
    // -------------------------------------------------------------------------
    const v2Input: CreateVoucherInput = {
      companyId,
      userId,
      voucherType: "payment",
      date: "2026-04-08",
      narration: "Full settlement of bill ZEN-041",
      lines: [
        {
          accountId: zenithSuppliersId,
          debit: "23600.00",
          credit: "0.00",
          billAllocations: [
            {
              billType: "against_ref",
              billName: "ZEN-041",
              amount: "23600.00",
            },
          ],
        },
        { accountId: sbiBankId, debit: "0.00", credit: "23600.00" },
      ],
    };
    const v2 = await withTenantTx(sql, companyId, userId, async (tx) => {
      const { voucher } = await createDraftVoucher(tx, v2Input);
      return postVoucher(tx, companyId, userId, voucher.id);
    });
    expect(v2.voucherNumber).toBe("PAY/0001");

    // -------------------------------------------------------------------------
    // VOUCHER 3: Sales Voucher (SAL-00001)
    // Sale to Acme Corp: Dr 35,400.00; Sales: Cr 30,000.00; Output CGST: Cr 2,700.00; Output SGST: Cr 2,700.00
    // -------------------------------------------------------------------------
    const v3Input: CreateVoucherInput = {
      companyId,
      userId,
      voucherType: "sales",
      date: "2026-04-12",
      narration: "Tax invoice to Acme Corp",
      lines: [
        {
          accountId: acmeCorpId,
          debit: "35400.00",
          credit: "0.00",
          billAllocations: [
            {
              billType: "new_ref",
              billName: "INV-001",
              amount: "35400.00",
              creditPeriodDays: 15,
            },
          ],
        },
        { accountId: salesAccId, debit: "0.00", credit: "30000.00" },
        { accountId: outputCgstId, debit: "0.00", credit: "2700.00" },
        { accountId: outputSgstId, debit: "0.00", credit: "2700.00" },
      ],
    };
    const v3 = await withTenantTx(sql, companyId, userId, async (tx) => {
      const { voucher } = await createDraftVoucher(tx, v3Input);
      return postVoucher(tx, companyId, userId, voucher.id);
    });
    expect(v3.voucherNumber).toBe("SLS/0001");

    // -------------------------------------------------------------------------
    // VOUCHER 4: Receipt Voucher (REC-00001)
    // Part payment from Acme Corp: Dr SBI Bank 30,000.00; Cr Acme Corp 30,000.00
    // -------------------------------------------------------------------------
    const v4Input: CreateVoucherInput = {
      companyId,
      userId,
      voucherType: "receipt",
      date: "2026-04-15",
      narration: "Part payment received against INV-001",
      lines: [
        { accountId: sbiBankId, debit: "30000.00", credit: "0.00" },
        {
          accountId: acmeCorpId,
          debit: "0.00",
          credit: "30000.00",
          billAllocations: [
            {
              billType: "against_ref",
              billName: "INV-001",
              amount: "30000.00",
            },
          ],
        },
      ],
    };
    const v4 = await withTenantTx(sql, companyId, userId, async (tx) => {
      const { voucher } = await createDraftVoucher(tx, v4Input);
      return postVoucher(tx, companyId, userId, voucher.id);
    });
    expect(v4.voucherNumber).toBe("RCV/0001");

    // -------------------------------------------------------------------------
    // VOUCHER 5: Contra Voucher (CON-00001)
    // Cash withdrawal from SBI to Cash: Dr Cash 10,000.00; Cr SBI Bank 10,000.00
    // -------------------------------------------------------------------------
    const v5Input: CreateVoucherInput = {
      companyId,
      userId,
      voucherType: "contra",
      date: "2026-04-18",
      narration: "Self cash withdrawal from SBI",
      lines: [
        { accountId: cashId, debit: "10000.00", credit: "0.00" },
        { accountId: sbiBankId, debit: "0.00", credit: "10000.00" },
      ],
    };
    const v5 = await withTenantTx(sql, companyId, userId, async (tx) => {
      const { voucher } = await createDraftVoucher(tx, v5Input);
      return postVoucher(tx, companyId, userId, voucher.id);
    });
    expect(v5.voucherNumber).toBe("CTR/0001");

    // -------------------------------------------------------------------------
    // VOUCHER 6: Credit Note Voucher (CRN-00001)
    // Sales return from Acme Corp: Dr Sales 5,000.00; Dr Output CGST 450.00; Dr Output SGST 450.00; Cr Acme Corp 5,900.00
    // -------------------------------------------------------------------------
    const v6Input: CreateVoucherInput = {
      companyId,
      userId,
      voucherType: "credit_note",
      date: "2026-04-20",
      narration: "Sales credit note for damaged goods on INV-001",
      lines: [
        { accountId: salesAccId, debit: "5000.00", credit: "0.00" },
        { accountId: outputCgstId, debit: "450.00", credit: "0.00" },
        { accountId: outputSgstId, debit: "450.00", credit: "0.00" },
        {
          accountId: acmeCorpId,
          debit: "0.00",
          credit: "5900.00",
          billAllocations: [
            {
              billType: "against_ref",
              billName: "INV-001",
              amount: "5900.00",
            },
          ],
        },
      ],
    };
    const v6 = await withTenantTx(sql, companyId, userId, async (tx) => {
      const { voucher } = await createDraftVoucher(tx, v6Input);
      return postVoucher(tx, companyId, userId, voucher.id);
    });
    expect(v6.voucherNumber).toBe("CN/0001");

    // -------------------------------------------------------------------------
    // VOUCHER 7: Journal Voucher (JRN-00001)
    // Depreciation: Dr Depreciation 2,500.00; Cr Office Equipment 2,500.00
    // -------------------------------------------------------------------------
    const v7Input: CreateVoucherInput = {
      companyId,
      userId,
      voucherType: "journal",
      date: "2026-04-25",
      narration: "Monthly depreciation provision",
      lines: [
        { accountId: depreciationId, debit: "2500.00", credit: "0.00" },
        { accountId: officeEquipmentId, debit: "0.00", credit: "2500.00" },
      ],
    };
    const v7 = await withTenantTx(sql, companyId, userId, async (tx) => {
      const { voucher } = await createDraftVoucher(tx, v7Input);
      return postVoucher(tx, companyId, userId, voucher.id);
    });
    expect(v7.voucherNumber).toBe("JNL/0001");

    // -------------------------------------------------------------------------
    // VOUCHER 8: Reversal of Journal Voucher (JRN-00002)
    // Reversal of JOU-00001: Dr Office Equipment 2,500.00; Cr Depreciation 2,500.00
    // -------------------------------------------------------------------------
    const revResult = await withTenantTx(sql, companyId, userId, async (tx) => {
      return reverseVoucher(
        tx,
        companyId,
        userId,
        v7.id,
        "Erroneous depreciation entry reversed",
      );
    });
    expect(revResult.reversalVoucher.voucherNumber).toBe("JNL/0002");
    const [origVoucher] =
      await sql`SELECT status FROM voucher WHERE id = ${v7.id}`;
    expect(origVoucher.status).toBe("reversed");

    // =========================================================================
    // VERIFICATION: Exact Match to Hand-Derived Balances
    // =========================================================================

    async function getBalance(accId: string) {
      const [b] = await sql`
        SELECT debit_total, credit_total, net_balance, net_balance_type
        FROM account_balance
        WHERE company_id = ${companyId} AND account_id = ${accId}
      `;
      return b;
    }

    // 1. State Bank of India
    // Hand-derived: Dr Total 1,30,000.00; Cr Total 33,600.00; Net 96,400.00 Dr
    const sbiBal = await getBalance(sbiBankId);
    expect(sbiBal.debit_total).toBe("130000.00");
    expect(sbiBal.credit_total).toBe("33600.00");
    expect(sbiBal.net_balance).toBe("96400.00");
    expect(sbiBal.net_balance_type).toBe("Dr");

    // 2. Cash
    // Hand-derived: Dr Total 35,000.00; Cr Total 0.00; Net 35,000.00 Dr
    const cashBal = await getBalance(cashId);
    expect(cashBal.debit_total).toBe("35000.00");
    expect(cashBal.credit_total).toBe("0.00");
    expect(cashBal.net_balance).toBe("35000.00");
    expect(cashBal.net_balance_type).toBe("Dr");

    // 3. Zenith Suppliers (Sundry Creditor)
    // Hand-derived: Dr Total 23,600.00; Cr Total 23,600.00; Net 0.00 (Settled)
    const zenithBal = await getBalance(zenithSuppliersId);
    expect(zenithBal.debit_total).toBe("23600.00");
    expect(zenithBal.credit_total).toBe("23600.00");
    expect(zenithBal.net_balance).toBe("0.00");

    // 4. Acme Corp (Sundry Debtor)
    // Hand-derived: Dr Total 35,400.00; Cr Total 35,900.00; Net 500.00 Cr
    const acmeBal = await getBalance(acmeCorpId);
    expect(acmeBal.debit_total).toBe("35400.00");
    expect(acmeBal.credit_total).toBe("35900.00");
    expect(acmeBal.net_balance).toBe("500.00");
    expect(acmeBal.net_balance_type).toBe("Cr");

    // 5. Purchase Account
    // Hand-derived: Dr Total 20,000.00; Net 20,000.00 Dr
    const purBal = await getBalance(purchaseAccId);
    expect(purBal.debit_total).toBe("20000.00");
    expect(purBal.credit_total).toBe("0.00");
    expect(purBal.net_balance).toBe("20000.00");
    expect(purBal.net_balance_type).toBe("Dr");

    // 6. Sales Account
    // Hand-derived: Dr Total 5,000.00; Cr Total 30,000.00; Net 25,000.00 Cr
    const salesBal = await getBalance(salesAccId);
    expect(salesBal.debit_total).toBe("5000.00");
    expect(salesBal.credit_total).toBe("30000.00");
    expect(salesBal.net_balance).toBe("25000.00");
    expect(salesBal.net_balance_type).toBe("Cr");

    // 7. Input CGST
    // Hand-derived: Dr 1,800.00
    const inCgstBal = await getBalance(inputCgstId);
    expect(inCgstBal.net_balance).toBe("1800.00");
    expect(inCgstBal.net_balance_type).toBe("Dr");

    // 8. Input SGST
    // Hand-derived: Dr 1,800.00
    const inSgstBal = await getBalance(inputSgstId);
    expect(inSgstBal.net_balance).toBe("1800.00");
    expect(inSgstBal.net_balance_type).toBe("Dr");

    // 9. Output CGST
    // Hand-derived: Dr 450.00, Cr 2,700.00; Net 2,250.00 Cr
    const outCgstBal = await getBalance(outputCgstId);
    expect(outCgstBal.debit_total).toBe("450.00");
    expect(outCgstBal.credit_total).toBe("2700.00");
    expect(outCgstBal.net_balance).toBe("2250.00");
    expect(outCgstBal.net_balance_type).toBe("Cr");

    // 10. Output SGST
    // Hand-derived: Dr 450.00, Cr 2,700.00; Net 2,250.00 Cr
    const outSgstBal = await getBalance(outputSgstId);
    expect(outSgstBal.debit_total).toBe("450.00");
    expect(outSgstBal.credit_total).toBe("2700.00");
    expect(outSgstBal.net_balance).toBe("2250.00");
    expect(outSgstBal.net_balance_type).toBe("Cr");

    // 11. Office Equipment (Restored by reversal)
    // Hand-derived: Dr 52,500.00; Cr 2,500.00; Net 50,000.00 Dr
    const faBal = await getBalance(officeEquipmentId);
    expect(faBal.debit_total).toBe("52500.00");
    expect(faBal.credit_total).toBe("2500.00");
    expect(faBal.net_balance).toBe("50000.00");
    expect(faBal.net_balance_type).toBe("Dr");

    // 12. Depreciation (Restored by reversal)
    // Hand-derived: Dr 2,500.00; Cr 2,500.00; Net 0.00
    const depBal = await getBalance(depreciationId);
    expect(depBal.debit_total).toBe("2500.00");
    expect(depBal.credit_total).toBe("2500.00");
    expect(depBal.net_balance).toBe("0.00");

    // =========================================================================
    // TRIAL BALANCE CONTROL TOTALS (Mathematical Verification)
    // =========================================================================
    const allBalances = await sql`
      SELECT debit_total, credit_total
      FROM account_balance
      WHERE company_id = ${companyId}
    `;

    let grandDebitTotal = new Decimal(0);
    let grandCreditTotal = new Decimal(0);
    for (const b of allBalances) {
      grandDebitTotal = grandDebitTotal.plus(b.debit_total);
      grandCreditTotal = grandCreditTotal.plus(b.credit_total);
    }

    // Every debit posted has an equal credit posted!
    // Total debit postings == Total credit postings
    // Opening balance equity: 1,75,000 Dr
    // Plus all voucher postings Dr (23600 + 23600 + 35400 + 30000 + 10000 + 5900 + 2500 + 2500 = 133500)
    // Grand Total Dr = 175000 + 133500 = 308500
    expect(grandDebitTotal.toFixed(2)).toBe("308500.00");
    // All voucher postings Cr (23600 + 23600 + 35400 + 30000 + 10000 + 5900 + 2500 + 2500 = 133500)
    expect(grandCreditTotal.toFixed(2)).toBe("133500.00");

    // Net posting difference (excluding opening balances 1,75,000) is exactly 0.00!
    expect(grandDebitTotal.minus(grandCreditTotal).toFixed(2)).toBe(
      "175000.00",
    );
  });
});
