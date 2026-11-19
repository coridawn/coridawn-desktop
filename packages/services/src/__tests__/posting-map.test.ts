import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import {
  ENTRY_FLOWS,
  POSTING_LEDGER_MAP,
  resolveDefaultFlowLedger,
  type EntryFlow,
} from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";

const client = createSql();
const service = createTransactionService();
const userId = "v7_posting_map_tester";

let companyId: string;
let scope: ReportScope;
let accountsByName: Record<string, string>;
let rate18Id: string;

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

function flowOf(id: string): EntryFlow {
  const f = ENTRY_FLOWS.find((x) => x.id === id);
  if (!f) throw new Error(`Missing flow ${id}`);
  return f;
}

describe("S-02 Exact posting-map & default ledger resolution", () => {
  beforeAll(async () => {
    const [co] = await client<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`V7 Posting Map Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;
    scope = { companyId, userId, period };

    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      // Create an explicit Debtor, Creditor, and HDFC Bank to test all flows
      const grpRows = await tx.execute<{
        id: string;
        reserved_key: string;
      }>(sql`
        SELECT id::text AS id, reserved_key FROM account_group WHERE company_id = ${companyId}::uuid
      `);
      const grp = Object.fromEntries(
        grpRows.map((r) => [r.reserved_key, r.id]),
      );
      await tx.execute(sql`
        INSERT INTO account (company_id, account_group_id, name, is_party, party_type, state_code)
        VALUES
          (${companyId}::uuid, ${grp["sundry_debtors"]}::uuid, 'Sharma Retail', true, 'debtor', '27'),
          (${companyId}::uuid, ${grp["sundry_creditors"]}::uuid, 'Patel Wholesalers', true, 'creditor', '27'),
          (${companyId}::uuid, ${grp["bank_accounts"]}::uuid, 'HDFC Current', false, null, null)
      `);
    });

    const accList = await service.listAccounts(scope);
    accountsByName = Object.fromEntries(accList.map((a) => [a.name, a.id]));

    const rateRows = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id::text AS id FROM tax_rate
        WHERE company_id = ${companyId}::uuid AND rate = 18
        LIMIT 1
      `),
    );
    rate18Id = rateRows[0]!.id;
  });

  afterAll(async () => {
    if (companyId) {
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await client.end({ timeout: 5 });
  });

  it("never picks Discount Received for Sales or Bank Charges for Purchase", async () => {
    const flowAccounts = await service.listAccounts(scope);

    // Note flowAccounts are alphabetically sorted (Bank Charges, Discount Received appear before Sales/Purchase)
    expect(flowAccounts[0]?.name.localeCompare("Sales Account")).toBeLessThan(
      0,
    );

    expect(resolveDefaultFlowLedger(flowAccounts, "sale")).toBe(
      accountsByName["Sales Account"],
    );
    expect(resolveDefaultFlowLedger(flowAccounts, "sale-return")).toBe(
      accountsByName["Sales Return"],
    );
    expect(resolveDefaultFlowLedger(flowAccounts, "purchase")).toBe(
      accountsByName["Purchase Account"],
    );
    expect(resolveDefaultFlowLedger(flowAccounts, "purchase-return")).toBe(
      accountsByName["Purchase Return"],
    );

    expect(Object.keys(POSTING_LEDGER_MAP).sort()).toEqual([
      "adjustment",
      "money-in",
      "money-out",
      "purchase",
      "purchase-return",
      "sale",
      "sale-return",
      "transfer",
    ]);
  });

  it("credits Sales Account (not Discount Received) even if line accountId falls back empty", async () => {
    const baseSub: FlowSubmission = {
      flow: flowOf("sale"),
      partyAccountId: accountsByName["Sharma Retail"]!,
      cashAccountId: accountsByName["Cash"]!,
      toAccountId: accountsByName["HDFC Current"]!,
      date: "2026-04-10",
      narration: "S-02 Regression Check",
      reference: "REF-S02-1",
      dueDate: "2026-05-10",
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          accountId: "", // Intentionally blank -> fallback must resolve Sales Account
          description: "Industrial Motor",
          quantity: "1",
          rate: "49.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    };

    const posted = await service.postFlow(scope, baseSub);
    const lines = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{
        name: string;
        debit: string;
        credit: string;
        is_party: boolean;
      }>(sql`
        SELECT a.name, vl.debit::text, vl.credit::text, vl.is_party
        FROM voucher_line vl
        JOIN account a ON a.id = vl.account_id
        WHERE vl.voucher_id = ${posted.voucherId}::uuid
        ORDER BY a.name
      `),
    );

    expect(lines.find((l) => l.name === "Discount Received")).toBeUndefined();
    expect(lines.find((l) => l.name === "Discount Allowed")).toBeUndefined();
    expect(lines.find((l) => l.name === "Sales Account")?.credit).toBe("49.00");
    expect(lines.find((l) => l.name === "Sharma Retail")?.is_party).toBe(true);
  });

  it("posts documentDiscount to Discount Allowed (sale) / Discount Received (purchase) ONLY when discount > 0", async () => {
    const saleWithDisc: FlowSubmission = {
      flow: flowOf("sale"),
      partyAccountId: accountsByName["Sharma Retail"]!,
      cashAccountId: accountsByName["Cash"]!,
      toAccountId: accountsByName["HDFC Current"]!,
      date: "2026-04-11",
      narration: "Sale with cash discount",
      reference: "REF-S02-DISC",
      dueDate: "2026-05-11",
      creditPeriodDays: 30,
      documentDiscount: "100.00",
      items: [
        {
          key: "l1",
          accountId: accountsByName["Sales Account"]!,
          description: "Gadget",
          quantity: "1",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    };

    const salePosted = await service.postFlow(scope, saleWithDisc);
    const saleLines = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ name: string; debit: string; credit: string }>(sql`
        SELECT a.name, vl.debit::text, vl.credit::text
        FROM voucher_line vl
        JOIN account a ON a.id = vl.account_id
        WHERE vl.voucher_id = ${salePosted.voucherId}::uuid
      `),
    );
    expect(saleLines.find((l) => l.name === "Sales Account")?.credit).toBe(
      "1000.00",
    );
    expect(saleLines.find((l) => l.name === "Discount Allowed")?.debit).toBe(
      "100.00",
    );
    expect(saleLines.find((l) => l.name === "Sharma Retail")?.debit).toBe(
      "900.00",
    );

    const purPosted = await service.postFlow(scope, {
      ...saleWithDisc,
      flow: flowOf("purchase"),
      partyAccountId: accountsByName["Patel Wholesalers"]!,
      reference: "BILL-S02-DISC",
      items: [
        {
          ...saleWithDisc.items[0]!,
          accountId: accountsByName["Purchase Account"]!,
        },
      ],
    });
    const purLines = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ name: string; debit: string; credit: string }>(sql`
        SELECT a.name, vl.debit::text, vl.credit::text
        FROM voucher_line vl
        JOIN account a ON a.id = vl.account_id
        WHERE vl.voucher_id = ${purPosted.voucherId}::uuid
      `),
    );
    expect(purLines.find((l) => l.name === "Purchase Account")?.debit).toBe(
      "1000.00",
    );
    expect(purLines.find((l) => l.name === "Discount Received")?.credit).toBe(
      "100.00",
    );
    expect(purLines.find((l) => l.name === "Patel Wholesalers")?.credit).toBe(
      "900.00",
    );
  });
});
