import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { Period, ReportScope, StockLevel } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";
import {
  postStockCount,
  postOpeningStock,
  transferStock,
} from "../stock/postings";
import { createStockMasters } from "../stock/masters";
import { createStockValuation } from "../stock/valuation";

const client = createSql();
const masters = createStockMasters();
const valuation = createStockValuation();
const service = createTransactionService();
const userId = "stock_tester";
const stamp = Date.now();

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
const AS_OF = "2026-04-30";

let scope: ReportScope;
let companyId = "";
let boltId = "";
let unitId = "";
let mainId = "";
let depotId = "";
let id: Record<string, string> = {};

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
    toAccountId: id["Cash"],
    date: "2026-04-10",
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

/** A stock row on an entry: value is quantity × rate within the paisa. */
function stockRow(
  quantity: string,
  rate: string,
  direction: "in" | "out",
  godownId: string = mainId,
) {
  return {
    stockItemId: boltId,
    stockItemName: "Steel Bolt",
    godownId,
    godownName: godownId === depotId ? "Depot Godown" : "Main Godown",
    quantity,
    unitSymbol: "Nos",
    rate,
    amount: new Decimal(quantity).times(rate).toFixed(2),
    direction,
  };
}

async function level(godownId?: string): Promise<StockLevel> {
  const rows = await valuation.getLevels(scope, {
    asOf: AS_OF,
    stockItemIds: [boltId],
    godownId,
  });
  const row = rows[0];
  if (!row) throw new Error("The test item has no stock level.");
  return row;
}

function shape(row: StockLevel): string[] {
  return [row.quantity, row.value, row.valuationRate];
}

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Stock Valuation Traders ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };
  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  const seededUnits = await masters.listUnits(scope);
  unitId =
    seededUnits.find((u) => u.symbol === "Nos" || u.name === "Numbers")?.id ??
    (
      await masters.createUnit(scope, {
        name: "Numbers",
        symbol: "Nos",
        isSimple: true,
      })
    ).id;
  mainId = (await masters.createGodown(scope, { name: "Main Godown" })).id;
  depotId = (await masters.createGodown(scope, { name: "Depot Godown" })).id;

  await service.createParty(scope, { name: "Acme Corp", partyType: "debtor" });
  await service.createParty(scope, {
    name: "Zenith Suppliers",
    partyType: "creditor",
  });
  const accounts = await service.listAccounts(scope);
  id = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
});

afterAll(async () => {
  if (companyId)
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
});

describe("weighted-average valuation", () => {
  it("repairs a missing stock ledger group before posting opening stock", async () => {
    await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
      await tx.execute(sql`
        UPDATE account
        SET account_group_id = (
          SELECT id FROM account_group
          WHERE company_id = ${scope.companyId}::uuid
            AND reserved_key = 'current_assets'
          LIMIT 1
        )
        WHERE company_id = ${scope.companyId}::uuid
          AND account_group_id IN (
            SELECT id FROM account_group
            WHERE company_id = ${scope.companyId}::uuid
              AND reserved_key = 'stock_in_hand'
          )
      `);
      await tx.execute(sql`
        UPDATE account_group
        SET is_predefined = false
        WHERE company_id = ${scope.companyId}::uuid
          AND reserved_key = 'stock_in_hand'
      `);
      await tx.execute(sql`
        DELETE FROM account_group
        WHERE company_id = ${scope.companyId}::uuid
          AND reserved_key = 'stock_in_hand'
      `);
    });

    const item = await masters.createItem(scope, {
      name: "Steel Bolt",
      unitId,
      godownId: mainId,
    });
    boltId = item.id;

    await postOpeningStock(scope, {
      stockItemId: boltId,
      godownId: mainId,
      quantity: "100" as StockLevel["quantity"],
      rate: "45.50",
      date: "2026-04-01",
      itemLabel: "Steel Bolt",
    });

    const groups = await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      (tx) =>
        tx.execute<{ reserved_key: string; parent_reserved_key: string }>(sql`
          SELECT group_row.reserved_key, parent.reserved_key AS parent_reserved_key
          FROM account_group AS group_row
          LEFT JOIN account_group AS parent ON parent.id = group_row.parent_id
          WHERE group_row.company_id = ${scope.companyId}::uuid
            AND group_row.reserved_key = 'stock_in_hand'
        `),
    );
    expect(groups[0]).toEqual({
      reserved_key: "stock_in_hand",
      parent_reserved_key: "current_assets",
    });

    expect(shape(await level())).toEqual(["100.0000", "4550.00", "45.50"]);
  });

  it("averages a second purchase lot into the rate", async () => {
    await service.postFlow(
      scope,
      submit("purchase", {
        reference: "PB-1",
        items: [
          {
            key: "l1",
            accountId: id["Purchase Account"],
            description: "Steel Bolt",
            quantity: "100",
            rate: "55.00",
            discount: "0.00",
            stockItemId: boltId,
            taxRateId: null,
          },
        ],
        stock: [stockRow("100", "55.00", "in")],
      }),
    );

    expect(shape(await level())).toEqual(["200.0000", "10050.00", "50.25"]);
  });

  it("issues stock at the weighted-average cost", async () => {
    await service.postFlow(
      scope,
      submit("sale", {
        reference: "SV-1",
        items: [
          {
            key: "l1",
            accountId: id["Sales Account"],
            description: "Steel Bolt",
            quantity: "50",
            rate: "120.00",
            discount: "0.00",
            stockItemId: boltId,
            taxRateId: null,
          },
        ],
        stock: [stockRow("50", "50.25", "out")],
      }),
    );

    expect(shape(await level())).toEqual(["150.0000", "7537.50", "50.25"]);
  });

  it("moves stock between godowns without changing its value", async () => {
    const before = await level();

    await transferStock(scope, {
      stockItemId: boltId,
      fromGodownId: mainId,
      toGodownId: depotId,
      quantity: "50",
      date: "2026-04-20",
      itemLabel: "Steel Bolt",
    });

    const rows = await valuation.getLevels(scope, {
      asOf: AS_OF,
      stockItemIds: [boltId],
      splitByGodown: true,
    });
    const byGodown = Object.fromEntries(rows.map((r) => [r.godownId, r]));
    expect(byGodown[mainId]?.quantity).toBe("100.0000");
    expect(byGodown[depotId]?.value).toBe("2512.50");
    const total = rows.reduce((sum, r) => sum.plus(r.value), new Decimal(0));
    expect(total.toFixed(2)).toBe(before.value);
  });

  it("values purchase and sale returns at the weighted-average cost", async () => {
    await service.postFlow(
      scope,
      submit("purchase-return", {
        date: "2026-04-21",
        reference: "PR-1",
        items: [
          {
            key: "l1",
            accountId: id["Purchase Account"],
            description: "Steel Bolt",
            quantity: "20",
            rate: "55.00",
            discount: "0.00",
            stockItemId: boltId,
            taxRateId: null,
          },
        ],
        stock: [stockRow("20", "50.25", "out")],
      }),
    );
    expect(shape(await level())).toEqual(["130.0000", "6532.50", "50.25"]);

    await service.postFlow(
      scope,
      submit("sale-return", {
        date: "2026-04-22",
        reference: "SR-1",
        items: [
          {
            key: "l1",
            accountId: id["Sales Account"],
            description: "Steel Bolt",
            quantity: "10",
            rate: "120.00",
            discount: "0.00",
            stockItemId: boltId,
            taxRateId: null,
          },
        ],
        stock: [stockRow("10", "50.25", "in")],
      }),
    );
    expect(shape(await level())).toEqual(["140.0000", "7035.00", "50.25"]);
  });

  it("values a physical stock-count adjustment at the weighted-average cost", async () => {
    const result = await postStockCount(scope, {
      stockItemId: boltId,
      godownId: mainId,
      countedQuantity: "95",
      date: "2026-04-23",
      itemLabel: "Steel Bolt",
    });

    expect(result).toEqual({
      booked: "90.0000",
      difference: "5.0000",
      postedValue: "251.25",
    });
    const rows = await valuation.getLevels(scope, {
      asOf: AS_OF,
      stockItemIds: [boltId],
      splitByGodown: true,
    });
    const byGodown = Object.fromEntries(rows.map((r) => [r.godownId, r]));
    expect(shape(byGodown[mainId]!)).toEqual(["95.0000", "4773.75", "50.25"]);
    expect(shape(byGodown[depotId]!)).toEqual(["50.0000", "2512.50", "50.25"]);
  });

  it("keeps stock value equal to the inventory ledger balance", async () => {
    const report = await valuation.reconcile(scope, { asOf: AS_OF });

    expect(report.stockValue).toBe("7286.25");
    expect(report.ledgerBalance).toBe("7286.25");
    expect(report.difference).toBe("0.00");
    expect(report.isBalanced).toBe(true);
  });
});

describe("S-06 default godown routing & cross-screen stock valuation consistency", () => {
  it("routes unset outbound godown to stocked godown at weighted-average cost and matches listItems()", async () => {
    const brass = await masters.createItem(scope, {
      name: "Brass Fitting",
      unitId,
      godownId: mainId,
    });
    await postOpeningStock(scope, {
      stockItemId: brass.id,
      godownId: mainId,
      quantity: "100" as StockLevel["quantity"],
      rate: "100.00",
      date: "2026-04-01",
      itemLabel: "Brass Fitting",
    });

    // Multi-godown companies require an explicit godown on outbound stock rows.
    await expect(
      service.postFlow(
        scope,
        submit("sale", {
          date: "2026-04-25",
          reference: "INV-BRASS-13",
          items: [
            {
              key: "b1",
              accountId: id["Sales Account"]!,
              description: "Brass Fitting",
              quantity: "13",
              rate: "150.00",
              discount: "0.00",
              stockItemId: brass.id,
              taxRateId: null,
            },
          ],
          stock: [
            {
              stockItemId: brass.id,
              stockItemName: "Brass Fitting",
              godownId: null,
              godownName: null,
              quantity: "13.0000",
              unitSymbol: "Nos",
              rate: "150.00",
              amount: "1950.00",
              direction: "out",
            },
          ],
        }),
      ),
    ).rejects.toThrow('Select a godown for "Brass Fitting" before posting.');

    await service.postFlow(
      scope,
      submit("sale", {
        date: "2026-04-25",
        reference: "INV-BRASS-13",
        items: [
          {
            key: "b1",
            accountId: id["Sales Account"]!,
            description: "Brass Fitting",
            quantity: "13",
            rate: "150.00",
            discount: "0.00",
            stockItemId: brass.id,
            taxRateId: null,
          },
        ],
        stock: [
          {
            stockItemId: brass.id,
            stockItemName: "Brass Fitting",
            godownId: mainId,
            godownName: "Main Godown",
            quantity: "13.0000",
            unitSymbol: "Nos",
            rate: "150.00",
            amount: "1950.00",
            direction: "out",
          },
        ],
      }),
    );

    const agg = (
      await valuation.getLevels(scope, {
        asOf: AS_OF,
        stockItemIds: [brass.id],
      })
    )[0];
    expect(shape(agg!)).toEqual(["87.0000", "8700.00", "100.00"]);

    const byGodown = await valuation.getLevels(scope, {
      asOf: AS_OF,
      stockItemIds: [brass.id],
      splitByGodown: true,
    });
    expect(byGodown.length).toBe(1);
    expect(byGodown[0]?.godownId).toBe(mainId);
    expect(shape(byGodown[0]!)).toEqual(["87.0000", "8700.00", "100.00"]);

    const listRows = await masters.listItems(scope);
    const listed = listRows.find((r) => r.id === brass.id);
    expect(listed?.currentStock).toBe("87.0000");
    expect(listed?.stockValue).toBe("8700.00");

    const cogsRows = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ debit: string; name: string }>(sql`
        SELECT l.debit::text, a.name
        FROM voucher v
        JOIN voucher_line l ON l.voucher_id = v.id
        JOIN account a ON a.id = l.account_id
        WHERE v.company_id = ${companyId}::uuid
          AND v.narration = 'Cost of goods sold — Brass Fitting'
          AND l.debit > 0
      `),
    );
    expect(cogsRows[0]?.name).toBe("Cost of goods sold");
    expect(cogsRows[0]?.debit).toBe("1300.00");
  });
});
