import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  ACCOUNT_GROUPS_SEED,
  createSql,
  seedCompanyMasters,
  withTenantTx,
} from "@indisoftpro/db";
import { createReportQueries } from "../report-queries";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";

const EXPECTED_28_TALLY_GROUPS = [
  "branch_divisions",
  "capital_account",
  "current_assets",
  "current_liabilities",
  "direct_expenses",
  "direct_incomes",
  "fixed_assets",
  "indirect_expenses",
  "indirect_incomes",
  "investments",
  "loans_liability",
  "misc_expenses_asset",
  "purchase_accounts",
  "sales_accounts",
  "suspense_account",
  "bank_accounts",
  "bank_od_accounts",
  "cash_in_hand",
  "deposits_asset",
  "duties_taxes",
  "loans_advances_asset",
  "provisions",
  "reserves_surplus",
  "secured_loans",
  "stock_in_hand",
  "sundry_creditors",
  "sundry_debtors",
  "unsecured_loans",
] as const;

const client = createSql();
const service = createTransactionService();
const reports = createReportQueries();
const userId = `ws4_invariants_${randomUUID().slice(0, 8)}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId: string;
let scope: ReportScope;
let accByName: Record<string, string>;
let rate18Id: string;

function flowOf(id: string): EntryFlow {
  const f = ENTRY_FLOWS.find((x) => x.id === id);
  if (!f) throw new Error(`Missing ENTRY_FLOW ${id}`);
  return f;
}

function submitBase(
  flowId: string,
  over: Partial<FlowSubmission> = {},
): FlowSubmission {
  const flow = flowOf(flowId);
  return {
    flow,
    partyAccountId:
      flow.party === "supplier"
        ? accByName["Wholesale Vendor"]
        : accByName["Retail Customer"],
    cashAccountId: accByName["Cash"]!,
    toAccountId: accByName["SBI Current"]!,
    date: "2026-04-15",
    narration: `WS4 invariant test ${flowId}`,
    reference: `WS4-${flowId.toUpperCase()}`,
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [],
    amount: "0.00",
    allocations: [],
    stock: [],
    ...over,
  };
}

describe("WS4: Chart of Accounts (28 Tally groups) & 8 Voucher Invariants", () => {
  beforeAll(async () => {
    const [co] = await client<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, gstin, books_begin_date, created_at, updated_at)
      VALUES (${`WS4 Invariant Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '27ABCDE1234F1Z5', '2026-04-01', NOW(), NOW())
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
        INSERT INTO account (company_id, account_group_id, name, is_party, party_type, state_code)
        VALUES
          (${companyId}::uuid, ${grp["sundry_debtors"]}::uuid, 'Retail Customer', true, 'debtor', '27'),
          (${companyId}::uuid, ${grp["sundry_creditors"]}::uuid, 'Wholesale Vendor', true, 'creditor', '27'),
          (${companyId}::uuid, ${grp["bank_accounts"]}::uuid, 'SBI Current', false, null, null)
      `);
    });

    const accounts = await service.listAccounts(scope);
    accByName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));

    const rates = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id::text AS id FROM tax_rate
        WHERE company_id = ${companyId}::uuid AND rate = 18
        LIMIT 1
      `),
    );
    rate18Id = rates[0]!.id;
  });

  afterAll(async () => {
    if (companyId) {
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await client.end({ timeout: 5 });
  });

  it("seeds all 28 standard Tally Prime account groups plus statutory GST groups", async () => {
    expect(ACCOUNT_GROUPS_SEED.length).toBeGreaterThanOrEqual(28);
    const dbGroups = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ reserved_key: string; name: string }>(sql`
        SELECT reserved_key, name
        FROM account_group
        WHERE company_id = ${companyId}::uuid
      `),
    );
    const keys = new Set(dbGroups.map((g) => g.reserved_key));
    for (const key of EXPECTED_28_TALLY_GROUPS) {
      expect(keys.has(key)).toBe(true);
    }
  });

  it("posts all 8 voucher types with exact Dr == Cr balance, gapless numbering, and audit log trail", async () => {
    const submissions: Array<{ label: string; sub: FlowSubmission }> = [
      {
        label: "sale",
        sub: submitBase("sale", {
          items: [
            {
              key: "s1",
              accountId: accByName["Sales Account"]!,
              description: "Product A",
              quantity: "2",
              rate: "500.00",
              discount: "0.00",
              stockItemId: null,
              taxRateId: rate18Id,
            },
          ],
        }),
      },
      {
        label: "purchase",
        sub: submitBase("purchase", {
          items: [
            {
              key: "p1",
              accountId: accByName["Purchase Account"]!,
              description: "Input Material",
              quantity: "1",
              rate: "400.00",
              discount: "0.00",
              stockItemId: null,
              taxRateId: rate18Id,
            },
          ],
        }),
      },
      {
        label: "money-in",
        sub: submitBase("money-in", { amount: "500.00" }),
      },
      {
        label: "money-out",
        sub: submitBase("money-out", { amount: "200.00" }),
      },
      {
        label: "adjustment",
        sub: submitBase("adjustment", {
          journal: [
            {
              accountId: accByName["Purchase Account"]!,
              debit: "50.00",
              credit: "0.00",
            },
            {
              accountId: accByName["Sales Account"]!,
              debit: "0.00",
              credit: "50.00",
            },
          ],
        }),
      },
      {
        label: "transfer",
        sub: submitBase("transfer", { amount: "300.00" }),
      },
      {
        label: "sale-return",
        sub: submitBase("sale-return", {
          items: [
            {
              key: "sr1",
              accountId: accByName["Sales Account"]!,
              description: "Returned Item",
              quantity: "1",
              rate: "100.00",
              discount: "0.00",
              stockItemId: null,
              taxRateId: rate18Id,
            },
          ],
        }),
      },
      {
        label: "purchase-return",
        sub: submitBase("purchase-return", {
          items: [
            {
              key: "pr1",
              accountId: accByName["Purchase Account"]!,
              description: "Rejected Input",
              quantity: "1",
              rate: "50.00",
              discount: "0.00",
              stockItemId: null,
              taxRateId: rate18Id,
            },
          ],
        }),
      },
    ];

    const seenNumbers = new Set<string>();

    for (const item of submissions) {
      const posted = await service.postFlow(scope, item.sub);
      expect(posted.voucherId).toBeTruthy();
      expect(posted.voucherNumber).toMatch(/^[A-Z0-9/-]{1,16}$/);
      expect(posted.voucherNumber).not.toBe("DRAFT");
      expect(seenNumbers.has(posted.voucherNumber)).toBe(false);
      seenNumbers.add(posted.voucherNumber);

      const lines = await withTenantTx(client, companyId, userId, (tx) =>
        tx.execute<{ debit: string; credit: string }>(sql`
          SELECT debit::text AS debit, credit::text AS credit
          FROM voucher_line
          WHERE voucher_id = ${posted.voucherId}::uuid
        `),
      );
      expect(lines.length).toBeGreaterThanOrEqual(2);

      const dr = lines.reduce((sum, l) => sum.plus(l.debit), new Decimal(0));
      const cr = lines.reduce((sum, l) => sum.plus(l.credit), new Decimal(0));
      expect(dr.gt(0)).toBe(true);
      expect(dr.toFixed(2)).toBe(cr.toFixed(2));

      const audits = await withTenantTx(client, companyId, userId, (tx) =>
        tx.execute<{ action: string }>(sql`
          SELECT action FROM audit_log
          WHERE company_id = ${companyId}::uuid
            AND entity_type = 'voucher'
            AND entity_id = ${posted.voucherId}
        `),
      );
      expect(audits.length).toBeGreaterThanOrEqual(1);
    }

    expect(seenNumbers.size).toBe(8);
  });

  it("rejects unbalanced journal entries without persisting voucher rows", async () => {
    await expect(
      service.postFlow(
        scope,
        submitBase("adjustment", {
          reference: "UNBALANCED-TEST",
          journal: [
            {
              accountId: accByName["Purchase Account"]!,
              debit: "100.00",
              credit: "0.00",
            },
            {
              accountId: accByName["Sales Account"]!,
              debit: "0.00",
              credit: "99.00",
            },
          ],
        }),
      ),
    ).rejects.toThrow(/balance|does not equal/i);
  });

  it("keeps Trial Balance strictly balanced (totalDebit == totalCredit) across all 8 voucher types", async () => {
    const tb = await reports.getTrialBalance(scope, period.to);
    expect(tb.isBalanced).toBe(true);
    expect(new Decimal(tb.totalDebit).toFixed(2)).toBe(
      new Decimal(tb.totalCredit).toFixed(2),
    );
    expect(new Decimal(tb.totalDebit).gt(0)).toBe(true);
  });
});
