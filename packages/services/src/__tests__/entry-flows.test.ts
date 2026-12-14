import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import { createReportQueries } from "../report-queries";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";

const client = createSql();
const service = createTransactionService();
const reports = createReportQueries();
const userId = "entry_flows_tester";
const stamp = Date.now();

/** Fixed window so the numbering series never moves with the wall clock. */
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId: string;
let scope: ReportScope;
/** Ledger name → id, taken from the same picker the UI uses. */
let id: Record<string, string>;

function flowOf(name: string): EntryFlow {
  const flow = ENTRY_FLOWS.find((f) => f.id === name);
  if (!flow) throw new Error(`Unknown flow ${name}`);
  return flow;
}

function submit(
  flowName: string,
  over: Partial<FlowSubmission> = {},
): FlowSubmission {
  const flow = flowOf(flowName);
  return {
    flow,
    partyAccountId:
      flow.party === "supplier" ? id["Zenith Suppliers"] : id["Acme Corp"],
    cashAccountId: id["Cash"],
    toAccountId: id["HDFC Current"],
    date: "2026-04-12",
    narration: null,
    reference: "",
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

/** "Ledger|debit|credit" for every stored line, sorted so order cannot matter. */
async function storedLines(voucherId: string): Promise<string[]> {
  const rows = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ name: string; debit: string; credit: string }>(sql`
      SELECT a.name, l.debit::text, l.credit::text
      FROM voucher_line l
      JOIN account a ON a.id = l.account_id
      WHERE l.voucher_id = ${voucherId}
    `),
  );
  return rows.map((r) => `${r.name}|${r.debit}|${r.credit}`).sort();
}

function sides(lines: string[]): { debit: string; credit: string } {
  let debit = new Decimal(0);
  let credit = new Decimal(0);
  for (const line of lines) {
    const [, d = "0", c = "0"] = line.split("|");
    debit = debit.plus(d);
    credit = credit.plus(c);
  }
  return { debit: debit.toFixed(2), credit: credit.toFixed(2) };
}

/** Posts a flow and asserts the exact ledger effect, to the paisa. */
async function golden(
  flowName: string,
  over: Partial<FlowSubmission>,
  expected: string[],
): Promise<string> {
  const posted = await service.postFlow(scope, submit(flowName, over));
  const lines = await storedLines(posted.voucherId);
  expect(lines).toEqual([...expected].sort());
  const balance = sides(lines);
  expect(balance.debit).toBe(balance.credit);
  return posted.voucherId;
}

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
    VALUES (${`Entry Flows Traders ${stamp}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };
  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await service.createParty(scope, { name: "Acme Corp", partyType: "debtor" });
  await service.createParty(scope, {
    name: "Zenith Suppliers",
    partyType: "creditor",
  });
  await withTenantTx(client, companyId, userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party)
      SELECT ${companyId},
             (SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'bank_accounts'),
             'HDFC Current',
             false
    `);
  });

  const list = await service.listAccounts(scope);
  id = Object.fromEntries(list.map((account) => [account.name, account.id]));
});

describe("golden postings", () => {
  it("posts a sale as Dr customer, Cr sales", async () => {
    await golden(
      "sale",
      {
        reference: "INV-G1",
        items: [
          {
            key: "l1",
            accountId: id["Sales Account"],
            description: "Goods",
            quantity: "10",
            rate: "100.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      },
      ["Acme Corp|1000.00|0.00", "Sales Account|0.00|1000.00"],
    );
  });

  it("posts a purchase as Dr purchases, Cr supplier", async () => {
    await golden(
      "purchase",
      {
        reference: "BILL-G1",
        items: [
          {
            key: "l1",
            accountId: id["Purchase Account"],
            description: "Stock",
            quantity: "4",
            rate: "250.00",
            discount: "10.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      },
      ["Purchase Account|990.00|0.00", "Zenith Suppliers|0.00|990.00"],
    );
  });

  it("posts money in as Dr cash, Cr customer", async () => {
    await golden("money-in", { amount: "400.00", reference: "RCPT-G1" }, [
      "Acme Corp|0.00|400.00",
      "Cash|400.00|0.00",
    ]);
  });

  it("posts money out as Dr supplier, Cr cash", async () => {
    await golden("money-out", { amount: "300.00", reference: "PAY-G1" }, [
      "Cash|0.00|300.00",
      "Zenith Suppliers|300.00|0.00",
    ]);
  });

  it("posts an adjustment with the free lines it was given", async () => {
    await golden(
      "adjustment",
      {
        reference: "ADJ-G1",
        journal: [
          {
            accountId: id["Purchase Account"],
            debit: "150.00",
            credit: "0.00",
          },
          { accountId: id["Sales Account"], debit: "0.00", credit: "150.00" },
        ],
      },
      ["Purchase Account|150.00|0.00", "Sales Account|0.00|150.00"],
    );
  });

  it("rejects an adjustment whose lines do not balance", async () => {
    await expect(
      service.postFlow(scope, {
        ...submit("adjustment", {
          reference: "ADJ-BAD",
          journal: [
            {
              accountId: id["Purchase Account"],
              debit: "100.00",
              credit: "0.00",
            },
            { accountId: id["Sales Account"], debit: "0.00", credit: "90.00" },
          ],
        }),
      }),
    ).rejects.toThrow(/balance|does not equal/i);
  });

  it("posts a transfer as Dr destination, Cr source", async () => {
    await golden("transfer", { amount: "500.00", reference: "TRF-G1" }, [
      "Cash|0.00|500.00",
      "HDFC Current|500.00|0.00",
    ]);
  });

  it("rejects a transfer between the same account", async () => {
    await expect(
      service.postFlow(
        scope,
        submit("transfer", { amount: "100.00", toAccountId: id["Cash"] }),
      ),
    ).rejects.toThrow(/different accounts/i);
  });

  it("posts a sale return as Dr sales, Cr customer", async () => {
    await golden(
      "sale-return",
      {
        reference: "CRN-G1",
        items: [
          {
            key: "l1",
            accountId: id["Sales Account"],
            description: "Returned",
            quantity: "2",
            rate: "100.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      },
      ["Acme Corp|0.00|200.00", "Sales Account|200.00|0.00"],
    );
  });

  it("posts a purchase return as Dr supplier, Cr purchases", async () => {
    await golden(
      "purchase-return",
      {
        reference: "DBN-G1",
        items: [
          {
            key: "l1",
            accountId: id["Purchase Account"],
            description: "Returned",
            quantity: "1",
            rate: "150.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      },
      ["Purchase Account|0.00|150.00", "Zenith Suppliers|150.00|0.00"],
    );
  });
});

describe("invoice-wise settlement", () => {
  const bill = "INV-S1";
  let saleId: string;

  beforeAll(async () => {
    saleId = await golden(
      "sale",
      {
        reference: bill,
        items: [
          {
            key: "l1",
            accountId: id["Sales Account"],
            description: "Goods",
            quantity: "10",
            rate: "100.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      },
      ["Acme Corp|1000.00|0.00", "Sales Account|0.00|1000.00"],
    );
  });

  it("lists the raised bill as fully outstanding", async () => {
    const open = await service.listOpenBills(scope, id["Acme Corp"]);
    const raised = open.find((b) => b.billName === bill);
    expect(raised).toBeDefined();
    expect(raised?.outstanding).toBe("1000.00");
    expect(raised?.voucherId).toBe(saleId);
  });

  it("settles partially and leaves the remainder open", async () => {
    await golden(
      "money-in",
      {
        amount: "400.00",
        reference: "RCPT-S1",
        allocations: [
          { billType: "against_ref", billName: bill, amount: "400.00" },
        ],
      },
      ["Acme Corp|0.00|400.00", "Cash|400.00|0.00"],
    );
    const open = await service.listOpenBills(scope, id["Acme Corp"]);
    expect(open.find((b) => b.billName === bill)?.outstanding).toBe("600.00");
  });

  it("settles the remainder and closes the bill", async () => {
    await golden(
      "money-in",
      {
        amount: "600.00",
        reference: "RCPT-S2",
        allocations: [
          { billType: "against_ref", billName: bill, amount: "600.00" },
        ],
      },
      ["Acme Corp|0.00|600.00", "Cash|600.00|0.00"],
    );
    const open = await service.listOpenBills(scope, id["Acme Corp"]);
    expect(open.find((b) => b.billName === bill)).toBeUndefined();
  });

  it("rejects settling more than the bill owes", async () => {
    await service.postFlow(
      scope,
      submit("sale", {
        reference: "INV-S2",
        items: [
          {
            key: "l1",
            accountId: id["Sales Account"],
            description: "Goods",
            quantity: "1",
            rate: "500.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      }),
    );
    await expect(
      service.postFlow(
        scope,
        submit("money-in", {
          amount: "700.00",
          reference: "RCPT-S3",
          allocations: [
            { billType: "against_ref", billName: "INV-S2", amount: "700.00" },
          ],
        }),
      ),
    ).rejects.toThrow(/cannot be settled/i);
  });

  it("posts an advance without touching any open bill", async () => {
    const before = await service.listOpenBills(scope, id["Acme Corp"]);
    await golden(
      "money-in",
      {
        amount: "250.00",
        reference: "ADV-S1",
        allocations: [
          { billType: "advance", billName: "ADV-S1", amount: "250.00" },
        ],
      },
      ["Acme Corp|0.00|250.00", "Cash|250.00|0.00"],
    );
    const after = await service.listOpenBills(scope, id["Acme Corp"]);
    expect(after.map((b) => b.billName)).toEqual(before.map((b) => b.billName));
  });

  it("posts on account with no allocation at all", async () => {
    await golden("money-in", { amount: "120.00", reference: "OA-S1" }, [
      "Acme Corp|0.00|120.00",
      "Cash|120.00|0.00",
    ]);
  });
});

describe("gapless numbering", () => {
  it("gives ten parallel posts ten consecutive numbers", async () => {
    const rows = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ n: string }>(sql`
        SELECT COUNT(*)::text AS n FROM voucher
        WHERE company_id = ${companyId} AND voucher_type = 'sales'
      `),
    );
    const before = Number(rows[0]?.n ?? "0");

    const line = {
      key: "l1",
      accountId: id["Sales Account"],
      description: "Goods",
      quantity: "1",
      rate: "100.00",
      discount: "0.00",
      stockItemId: null,
      taxRateId: null,
    };
    const posted = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        service.postFlow(
          scope,
          submit("sale", { reference: `INV-C${index}`, items: [line] }),
        ),
      ),
    );

    const numbers = posted.map((p) => p.voucherNumber);
    expect(new Set(numbers).size).toBe(10);

    const sequence = numbers.map((n) => Number(n.match(/(\d+)$/)?.[1] ?? "0"));
    expect(Math.max(...sequence) - Math.min(...sequence)).toBe(9);
    expect(Math.max(...sequence)).toBe(before + 10);
  });
});

describe("S-07 cash-sale settlement & negative round-off totals", () => {
  it("auto-settles a walk-in cash sale via linked receipt leaving zero party receivable", async () => {
    const walkInRow = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id FROM account
        WHERE company_id = ${companyId}::uuid AND name = 'Walk-in / Cash Customer'
        LIMIT 1
      `),
    );
    const walkInId = walkInRow[0]!.id;

    const cashBefore = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ net: string }>(sql`
        SELECT COALESCE(SUM(l.debit - l.credit), 0)::text AS net
        FROM voucher_line l
        WHERE l.company_id = ${companyId}::uuid AND l.account_id = ${id["Cash"]}::uuid
      `),
    );

    const posted = await service.postFlow(
      scope,
      submit("sale", {
        partyAccountId: "walk-in",
        cashAccountId: id["Cash"]!,
        reference: "WALK-CASH-1",
        items: [
          {
            key: "w1",
            accountId: id["Sales Account"]!,
            description: "Counter Goods",
            quantity: "2",
            rate: "350.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      }),
    );

    expect(posted.total).toBe("700.00");
    expect(posted.receiptVoucherId).toBeTruthy();
    expect(posted.settledAmount).toBe("700.00");

    const walkInBal = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ net: string }>(sql`
        SELECT COALESCE(SUM(l.debit - l.credit), 0)::text AS net
        FROM voucher_line l
        WHERE l.company_id = ${companyId}::uuid AND l.account_id = ${walkInId}::uuid
      `),
    );
    expect(new Decimal(walkInBal[0]?.net ?? "0").toFixed(2)).toBe("0.00");

    const cashAfter = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ net: string }>(sql`
        SELECT COALESCE(SUM(l.debit - l.credit), 0)::text AS net
        FROM voucher_line l
        WHERE l.company_id = ${companyId}::uuid AND l.account_id = ${id["Cash"]}::uuid
      `),
    );
    expect(
      new Decimal(cashAfter[0]?.net ?? "0")
        .minus(cashBefore[0]?.net ?? "0")
        .toFixed(2),
    ).toBe("700.00");
  });

  it("settles a regular party sale immediately when settlement mode is paid_full", async () => {
    const billsBefore = await service.listOpenBills(scope, id["Acme Corp"]!);
    const posted = await service.postFlow(
      scope,
      submit("sale", {
        reference: "ACME-PAID-1",
        settlement: { mode: "paid_full", cashAccountId: id["HDFC Current"]! },
        items: [
          {
            key: "ap1",
            accountId: id["Sales Account"]!,
            description: "Consulting",
            quantity: "1",
            rate: "500.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
      }),
    );
    expect(posted.total).toBe("500.00");
    expect(posted.receiptVoucherId).toBeTruthy();
    expect(posted.settledAmount).toBe("500.00");
    const billsAfter = await service.listOpenBills(scope, id["Acme Corp"]!);
    expect(billsAfter.length).toBe(billsBefore.length);
  });

  it("keeps voucher.total_amount equal to party receivable when negative round-off applies", async () => {
    const rateRows = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id FROM tax_rate
        WHERE company_id = ${companyId}::uuid AND rate = 18
        LIMIT 1
      `),
    );
    const gst18Id = rateRows[0]?.id ?? null;
    expect(gst18Id).toBeTruthy();

    const posted = await service.postFlow(
      scope,
      submit("sale", {
        reference: "NEG-RO-1",
        roundOff: "1",
        items: [
          {
            key: "r1",
            accountId: id["Sales Account"]!,
            description: "Rounded Widget",
            quantity: "1",
            rate: "40.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: gst18Id,
          },
        ],
      }),
    );

    // 40.00 + 3.60 + 3.60 = 47.20 -> negative round-off -0.20 -> party receivable 47.00
    expect(posted.total).toBe("47.00");

    const voucherRow = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ total_amount: string }>(sql`
        SELECT total_amount::text FROM voucher WHERE id = ${posted.voucherId}::uuid
      `),
    );
    expect(new Decimal(voucherRow[0]!.total_amount).toFixed(2)).toBe("47.00");

    const lines = await storedLines(posted.voucherId);
    const acmeLine = lines.find((l) => l.startsWith("Acme Corp|"));
    expect(acmeLine).toBe("Acme Corp|47.00|0.00");
    const bal = sides(lines);
    expect(bal.debit).toBe(bal.credit);
    expect(bal.debit).toBe("47.20");
  });

  it("atomically amends a posted sale via amendFlow without double-counting books or GST", async () => {
    const rateRows = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id FROM tax_rate
        WHERE company_id = ${companyId}::uuid AND rate = 18
        LIMIT 1
      `),
    );
    const gst18Id = rateRows[0]?.id ?? null;

    const pnlBefore = await reports.getProfitAndLoss(scope);
    const salesBefore = new Decimal(
      pnlBefore.income.find((r) => r.accountName === "Sales Account")?.amount ??
        "0",
    );

    const orig = await service.postFlow(
      scope,
      submit("sale", {
        reference: "",
        items: [
          {
            key: "a1",
            accountId: id["Sales Account"]!,
            description: "Pump Unit",
            quantity: "1",
            rate: "1000.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: gst18Id,
          },
        ],
      }),
    );
    expect(orig.total).toBe("1180.00");

    const amended = await service.amendFlow(
      scope,
      orig.voucherId,
      submit("sale", {
        reference: "",
        items: [
          {
            key: "a2",
            accountId: id["Sales Account"]!,
            description: "Pump Unit",
            quantity: "2",
            rate: "1000.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: gst18Id,
          },
        ],
      }),
    );

    expect(amended.voucherId).not.toBe(orig.voucherId);
    expect(amended.voucherNumber).not.toBe(orig.voucherNumber);
    expect(amended.total).toBe("2360.00");

    const checkRows = await withTenantTx(
      client,
      companyId,
      userId,
      async (tx) => {
        const origRow = await tx.execute<{ status: string }>(sql`
        SELECT status FROM voucher WHERE id = ${orig.voucherId}::uuid
      `);
        const amendedRow = await tx.execute<{
          status: string;
          reference_id: string | null;
        }>(sql`
        SELECT status, reference_id::text FROM voucher WHERE id = ${amended.voucherId}::uuid
      `);
        const oldGst = await tx.execute<{ id: string; status: string }>(sql`
        SELECT id, status FROM gst_document WHERE voucher_id = ${orig.voucherId}::uuid
      `);
        const newGst = await tx.execute<{ grand_total: string }>(sql`
        SELECT grand_total::text FROM gst_document WHERE voucher_id = ${amended.voucherId}::uuid
      `);
        return {
          origStatus: origRow[0]?.status,
          amendedStatus: amendedRow[0]?.status,
          amendedRefId: amendedRow[0]?.reference_id,
          oldGstActiveCount: oldGst.filter((g) => g.status !== "cancelled")
            .length,
          oldGstCancelledCount: oldGst.filter((g) => g.status === "cancelled")
            .length,
          newGstTotal: newGst[0]?.grand_total,
        };
      },
    );

    expect(checkRows.origStatus).toBe("amended");
    expect(checkRows.amendedStatus).toBe("posted");
    expect(checkRows.amendedRefId).toBe(orig.voucherId);
    expect(checkRows.oldGstActiveCount).toBe(0);
    expect(checkRows.oldGstCancelledCount).toBe(1);
    expect(new Decimal(checkRows.newGstTotal ?? "0").toFixed(2)).toBe(
      "2360.00",
    );

    const [pnlAfter, tbAfter] = await Promise.all([
      reports.getProfitAndLoss(scope),
      reports.getTrialBalance(scope, period.to),
    ]);
    const salesAfter = new Decimal(
      pnlAfter.income.find((r) => r.accountName === "Sales Account")?.amount ??
        "0",
    );
    expect(salesAfter.minus(salesBefore).toFixed(2)).toBe("2000.00");
    expect(tbAfter.isBalanced).toBe(true);
  });
});
