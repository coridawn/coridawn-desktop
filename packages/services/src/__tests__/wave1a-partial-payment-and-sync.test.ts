import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { listOpenBills } from "../billwise/engine";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  recordVoucherPayment,
  type FlowSubmission,
} from "../transactions/index";

const client = createSql();
const service = createTransactionService();
const userId = `wave1a_pay_${randomUUID().slice(0, 8)}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId: string;
let scope: ReportScope;
let accByName: Record<string, string>;

function flowOf(id: string): EntryFlow {
  const f = ENTRY_FLOWS.find((x) => x.id === id);
  if (!f) throw new Error(`Missing ENTRY_FLOW ${id}`);
  return f;
}

describe("Wave 1A: Partial payment voucher posting, settleVoucher sync & payment link RPC", () => {
  beforeAll(async () => {
    const [co] = await client<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, gstin, books_begin_date, created_at, updated_at)
      VALUES (${`Wave1A Pay Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '27ABCDE1234F1Z5', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;
    scope = { companyId, userId, period };

    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      const grpRows = await tx.execute<{
        id: string;
        reserved_key: string;
      }>(sql`
        SELECT id::text AS id, reserved_key
        FROM account_group
        WHERE company_id = ${companyId}::uuid
      `);
      const grp = Object.fromEntries(
        grpRows.map((r) => [r.reserved_key, r.id]),
      );
      await tx.execute(sql`
        INSERT INTO account (company_id, account_group_id, name, is_party, party_type, state_code, bill_wise_enabled)
        VALUES
          (${companyId}::uuid, ${grp["sundry_debtors"]}::uuid, 'Wave1A Customer', true, 'debtor', '27', true),
          (${companyId}::uuid, ${grp["bank_accounts"]}::uuid, 'HDFC Current', false, null, null, false)
      `);
    });

    const accounts = await service.listAccounts(scope);
    accByName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
  });

  afterAll(async () => {
    if (companyId) {
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await client.end({ timeout: 5 });
  });

  it("posts balanced kernel receipt on partial payment, keeps bill open as partially_paid, and closes after remaining payment", async () => {
    const invRef = `W1A-INV-${randomUUID().slice(0, 6)}`;
    const saleSub: FlowSubmission = {
      flow: flowOf("sale"),
      partyAccountId: accByName["Wave1A Customer"],
      cashAccountId: accByName["Cash"]!,
      toAccountId: accByName["HDFC Current"]!,
      date: "2026-04-15",
      narration: "Partial payment test invoice",
      reference: invRef,
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "l1",
          accountId: accByName["Sales Account"]!,
          description: "Consulting Service",
          quantity: "1",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "1000.00",
      allocations: [],
      stock: [],
      settlement: { mode: "on_credit" },
    };

    const postedInv = await service.postFlow(scope, saleSub);
    const extToken = `cf_${companyId.slice(0, 8)}_${Date.now()}`;

    await withTenantTx(client, companyId, userId, async (tx) => {
      await tx.execute(sql`
        INSERT INTO voucher_payment_link (
          company_id, voucher_id, voucher_number, party_account_id,
          provider, external_link_id, payment_url, amount, status, created_by
        ) VALUES (
          ${companyId}::uuid,
          ${postedInv.voucherId}::uuid,
          ${postedInv.voucherNumber},
          ${accByName["Wave1A Customer"]}::uuid,
          'cashfree',
          ${extToken},
          ${`http://localhost:3000/pay/${extToken}`},
          1000.00,
          'active',
          ${userId}
        )
      `);
    });

    // RPC resolves external_link_id only (not internal UUID)
    const rpcByToken = await client<
      Array<{
        id: string;
        external_link_id: string;
        status: string;
        paid_amount: string;
      }>
    >`
      SELECT id::text AS id, external_link_id, status, paid_amount::text AS paid_amount
      FROM resolve_payment_link_by_token(${extToken}::text)
    `;
    expect(rpcByToken).toHaveLength(1);
    expect(rpcByToken[0]!.status).toBe("active");
    expect(rpcByToken[0]!.paid_amount).toBe("0.00");

    const rpcByInternalId = await client<Array<{ id: string }>>`
      SELECT id::text AS id
      FROM resolve_payment_link_by_token(${rpcByToken[0]!.id}::text)
    `;
    expect(rpcByInternalId).toHaveLength(0);

    // Partial payment of ₹200.00
    const partial = await recordVoucherPayment(
      {
        companyId,
        userId,
        voucherId: postedInv.voucherId,
        voucherNumber: postedInv.voucherNumber,
        amount: "200.00",
        mode: "upi",
        date: "2026-04-16",
        reference: "UPI-200",
      },
      client,
    );

    expect(partial.voucherType).toBe("receipt");
    expect(partial.paidAmount).toBe("200.00");
    expect(partial.linkStatus).toBe("partially_paid");
    expect(partial.totalPaidOnLink).toBe("200.00");

    // Verify receipt voucher balanced & bill still open with ₹800.00 outstanding
    const openAfterPartial = await listOpenBills(
      scope,
      accByName["Wave1A Customer"]!,
      undefined,
      false,
      client,
    );
    const invOpen = openAfterPartial.find((b) => b.refNo === invRef);
    expect(invOpen).toBeDefined();
    expect(invOpen!.outstandingPaise).toBe(80_000);

    await withTenantTx(client, companyId, userId, async (tx) => {
      const totals = await tx.execute<{ d: string; c: string }>(sql`
        SELECT SUM(debit)::text AS d, SUM(credit)::text AS c
        FROM voucher_line
        WHERE company_id = ${companyId}::uuid
          AND voucher_id = ${partial.receiptVoucherId}::uuid
      `);
      expect(new Decimal(totals[0]!.d).toFixed(2)).toBe("200.00");
      expect(new Decimal(totals[0]!.c).toFixed(2)).toBe("200.00");
    });

    // Remaining payment of ₹800.00 closes the bill and marks link 'paid'
    const finalPay = await recordVoucherPayment(
      {
        companyId,
        userId,
        voucherId: postedInv.voucherId,
        voucherNumber: postedInv.voucherNumber,
        amount: "800.00",
        mode: "cashfree",
        date: "2026-04-17",
        reference: extToken,
      },
      client,
    );

    expect(finalPay.linkStatus).toBe("paid");
    expect(finalPay.totalPaidOnLink).toBe("1000.00");

    const openAfterFinal = await listOpenBills(
      scope,
      accByName["Wave1A Customer"]!,
      undefined,
      false,
      client,
    );
    expect(openAfterFinal.find((b) => b.refNo === invRef)).toBeUndefined();
  });

  it("syncs settleVoucher bill_references on paid_full and partly_paid invoices", async () => {
    const fullRef = `W1A-FULL-${randomUUID().slice(0, 6)}`;
    await service.postFlow(scope, {
      flow: flowOf("sale"),
      partyAccountId: accByName["Wave1A Customer"],
      cashAccountId: accByName["Cash"]!,
      toAccountId: accByName["HDFC Current"]!,
      date: "2026-04-15",
      narration: "Paid full auto-settle test",
      reference: fullRef,
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "f1",
          accountId: accByName["Sales Account"]!,
          description: "Item Full",
          quantity: "1",
          rate: "500.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "500.00",
      allocations: [],
      stock: [],
      settlement: { mode: "paid_full", cashAccountId: accByName["Cash"]! },
    });

    const partRef = `W1A-PART-${randomUUID().slice(0, 6)}`;
    const partPosted = await service.postFlow(scope, {
      flow: flowOf("sale"),
      partyAccountId: accByName["Wave1A Customer"],
      cashAccountId: accByName["Cash"]!,
      toAccountId: accByName["HDFC Current"]!,
      date: "2026-04-15",
      narration: "Partly paid auto-settle test",
      reference: partRef,
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "p1",
          accountId: accByName["Sales Account"]!,
          description: "Item Part",
          quantity: "1",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "1000.00",
      allocations: [],
      stock: [],
      settlement: {
        mode: "partly_paid",
        amount: "300.00",
        cashAccountId: accByName["Cash"]!,
      },
    });

    const openBills = await listOpenBills(
      scope,
      accByName["Wave1A Customer"]!,
      undefined,
      false,
      client,
    );

    // paid_full must NOT remain open in bill_references
    expect(openBills.find((b) => b.refNo === fullRef)).toBeUndefined();

    // partly_paid must show ₹700.00 remaining (not ₹1,000.00)
    const openPart = openBills.find((b) => b.refNo === partRef);
    expect(openPart).toBeDefined();
    expect(openPart!.outstandingPaise).toBe(70_000);

    // Auto-settle receipt allocation must carry non-null bill_ref_id, side, amount_paise
    await withTenantTx(client, companyId, userId, async (tx) => {
      const allocRows = await tx.execute<{
        bill_ref_id: string | null;
        side: string | null;
        amount_paise: number | null;
      }>(sql`
        SELECT bill_ref_id::text AS bill_ref_id, side, amount_paise
        FROM bill_allocation
        WHERE company_id = ${companyId}::uuid
          AND voucher_id = ${partPosted.receiptVoucherId!}::uuid
      `);
      expect(allocRows).toHaveLength(1);
      expect(allocRows[0]!.bill_ref_id).toBeTruthy();
      expect(allocRows[0]!.side).toBe("Cr");
      expect(Number(allocRows[0]!.amount_paise)).toBe(30_000);
    });
  });
});
