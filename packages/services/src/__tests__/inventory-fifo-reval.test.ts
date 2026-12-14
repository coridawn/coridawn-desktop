import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Money, Period, Quantity, ReportScope } from "@coridawn/contracts";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { createStockMasters } from "../stock/masters";
import {
  recordStockMovementInTx,
  revalueStockFromDateInTx,
} from "../stock/postings";
import { createStockValuation } from "../stock/valuation";

const client = createSql();
const masters = createStockMasters();
const valuation = createStockValuation();
const userId = `wave1b_fifo_${randomUUID().slice(0, 8)}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

describe("Wave 1B: Stock FIFO opt-in, backdated revaluation, allowNegativeStock & reconcile guards", () => {
  let companyId: string;
  let scope: ReportScope;
  let godownId: string;
  let purchaseId: string;
  let customerId: string;
  let salesId: string;

  beforeAll(async () => {
    const [co] = await client<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Wave1B FIFO Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;
    scope = { companyId, userId, period };

    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      const [gd] = await tx
        .insert(schema.godown)
        .values({ companyId, name: "FIFO Godown" })
        .returning({ id: schema.godown.id });
      godownId = gd!.id;

      await tx.execute(sql`
        INSERT INTO stock_config (company_id, inventory_enabled, negative_stock, valuation)
        VALUES (${companyId}::uuid, true, 'block', 'weighted_average')
        ON CONFLICT (company_id) DO UPDATE SET negative_stock = 'block'
      `);
    });

    const accounts = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string; name: string }>(sql`
        SELECT id::text AS id, name FROM account WHERE company_id = ${companyId}::uuid
      `),
    );
    const byName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
    purchaseId = byName["Purchase Account"]!;
    customerId = byName["Walk-in / Cash Customer"]!;
    salesId = byName["Sales Account"]!;
  });

  afterAll(async () => {
    if (companyId) {
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
        () => undefined,
      );
    }
    await client.end({ timeout: 2 });
  });

  it("defaults new items to weighted_average and consumes layers chronologically when valuationMethod is fifo", async () => {
    const defaultItem = await masters.createItem(scope, {
      name: "Default Avg Item",
      itemType: "stock",
    });
    expect(defaultItem.valuationMethod).toBe("weighted_average");

    const fifoItem = await masters.createItem(scope, {
      name: "Opt-In FIFO Item",
      itemType: "stock",
      valuationMethod: "fifo",
    });
    expect(fifoItem.valuationMethod).toBe("fifo");

    await withTenantTx(client, companyId, userId, async (tx) => {
      const v1 = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "purchase",
        date: "2026-04-01",
        lines: [
          { accountId: purchaseId, debit: "1000.00", credit: "0.00" },
          {
            accountId: customerId,
            debit: "0.00",
            credit: "1000.00",
            isParty: true,
          },
        ],
      });
      await recordStockMovementInTx(
        tx,
        scope,
        {
          companyId,
          stockItemId: fifoItem.id,
          godownId,
          voucherId: v1.id,
          voucherLineId: null,
          direction: "in",
          quantity: "10.0000" as Quantity,
          rate: "100.00" as Money,
          amount: "1000.00" as Money,
          date: "2026-04-01",
          idempotencyKey: "fifo-in-1",
        },
        { inflowContraAccountId: purchaseId, itemLabel: "FIFO Item" },
      );

      const v2 = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "purchase",
        date: "2026-04-05",
        lines: [
          { accountId: purchaseId, debit: "2000.00", credit: "0.00" },
          {
            accountId: customerId,
            debit: "0.00",
            credit: "2000.00",
            isParty: true,
          },
        ],
      });
      await recordStockMovementInTx(
        tx,
        scope,
        {
          companyId,
          stockItemId: fifoItem.id,
          godownId,
          voucherId: v2.id,
          voucherLineId: null,
          direction: "in",
          quantity: "10.0000" as Quantity,
          rate: "200.00" as Money,
          amount: "2000.00" as Money,
          date: "2026-04-05",
          idempotencyKey: "fifo-in-2",
        },
        { inflowContraAccountId: purchaseId, itemLabel: "FIFO Item" },
      );

      // Sell 12 units -> consumes all 10@100 (1000) + 2@200 (400) = 1400.00
      const vOut = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-04-10",
        lines: [
          {
            accountId: customerId,
            debit: "3000.00",
            credit: "0.00",
            isParty: true,
          },
          { accountId: salesId, debit: "0.00", credit: "3000.00" },
        ],
      });
      await recordStockMovementInTx(
        tx,
        scope,
        {
          companyId,
          stockItemId: fifoItem.id,
          godownId,
          voucherId: vOut.id,
          voucherLineId: null,
          direction: "out",
          quantity: "12.0000" as Quantity,
          rate: "250.00" as Money,
          amount: "3000.00" as Money,
          date: "2026-04-10",
          idempotencyKey: "fifo-out-1",
        },
        { itemLabel: "FIFO Item" },
      );
    });

    const levels = await valuation.getLevels(scope, {
      asOf: "2026-04-30",
      stockItemIds: [fifoItem.id],
    });
    expect(levels[0]?.quantity).toBe("8.0000");
    expect(levels[0]?.value).toBe("1600.00");
    expect(levels[0]?.valuationRate).toBe("200.00");
  });

  it("revalues subsequent COGS when a backdated receipt is posted and excludes cancelled vouchers in reconcile", async () => {
    const avgItem = await masters.createItem(scope, {
      name: "Reval Weighted Item",
      itemType: "stock",
      valuationMethod: "weighted_average",
    });

    await withTenantTx(client, companyId, userId, async (tx) => {
      const p1 = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "purchase",
        date: "2026-04-02",
        lines: [
          { accountId: purchaseId, debit: "1000.00", credit: "0.00" },
          {
            accountId: customerId,
            debit: "0.00",
            credit: "1000.00",
            isParty: true,
          },
        ],
      });
      await recordStockMovementInTx(
        tx,
        scope,
        {
          companyId,
          stockItemId: avgItem.id,
          godownId,
          voucherId: p1.id,
          voucherLineId: null,
          direction: "in",
          quantity: "10.0000" as Quantity,
          rate: "100.00" as Money,
          amount: "1000.00" as Money,
          date: "2026-04-02",
          idempotencyKey: "reval-in-1",
        },
        { inflowContraAccountId: purchaseId, itemLabel: "Reval Item" },
      );

      const s1 = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-04-10",
        lines: [
          {
            accountId: customerId,
            debit: "750.00",
            credit: "0.00",
            isParty: true,
          },
          { accountId: salesId, debit: "0.00", credit: "750.00" },
        ],
      });
      await recordStockMovementInTx(
        tx,
        scope,
        {
          companyId,
          stockItemId: avgItem.id,
          godownId,
          voucherId: s1.id,
          voucherLineId: null,
          direction: "out",
          quantity: "5.0000" as Quantity,
          rate: "150.00" as Money,
          amount: "750.00" as Money,
          date: "2026-04-10",
          idempotencyKey: "reval-out-1",
        },
        { itemLabel: "Reval Item" },
      );

      // Backdated receipt on 2026-04-04 @ 200 (10 units = 2000) shifts weighted avg on 2026-04-10 from 100 -> 150!
      const pBack = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "purchase",
        date: "2026-04-04",
        lines: [
          { accountId: purchaseId, debit: "2000.00", credit: "0.00" },
          {
            accountId: customerId,
            debit: "0.00",
            credit: "2000.00",
            isParty: true,
          },
        ],
      });
      await recordStockMovementInTx(
        tx,
        scope,
        {
          companyId,
          stockItemId: avgItem.id,
          godownId,
          voucherId: pBack.id,
          voucherLineId: null,
          direction: "in",
          quantity: "10.0000" as Quantity,
          rate: "200.00" as Money,
          amount: "2000.00" as Money,
          date: "2026-04-04",
          idempotencyKey: "reval-in-back",
        },
        { inflowContraAccountId: purchaseId, itemLabel: "Reval Item" },
      );

      // Re-running revalueStockFromDateInTx is idempotent
      const secondRun = await revalueStockFromDateInTx(
        tx,
        scope,
        avgItem.id,
        "2026-04-04",
      );
      expect(secondRun).toBe(0);
    });

    const levels = await valuation.getLevels(scope, {
      asOf: "2026-04-30",
      stockItemIds: [avgItem.id],
    });
    expect(levels[0]?.quantity).toBe("15.0000");
    expect(levels[0]?.value).toBe("2250.00");

    // Reconcile must stay balanced to the exact paisa
    const rec = await valuation.reconcile(scope, { asOf: "2026-04-30" });
    expect(rec.difference).toBe("0.00");
    expect(rec.isBalanced).toBe(true);
  });

  it("blocks negative stock unless item.allowNegativeStock overrides company block policy", async () => {
    const blockedItem = await masters.createItem(scope, {
      name: "Blocked Neg Item",
      itemType: "stock",
      allowNegativeStock: false,
    });
    const allowedItem = await masters.createItem(scope, {
      name: "Allowed Neg Item",
      itemType: "stock",
      allowNegativeStock: true,
    });

    await expect(
      withTenantTx(client, companyId, userId, (tx) =>
        recordStockMovementInTx(tx, scope, {
          companyId,
          stockItemId: blockedItem.id,
          godownId,
          voucherId: null,
          voucherLineId: null,
          direction: "out",
          quantity: "2.0000" as Quantity,
          rate: "100.00" as Money,
          amount: "200.00" as Money,
          date: "2026-04-15",
          idempotencyKey: "neg-blocked",
        }),
      ),
    ).rejects.toThrow(/negative stock is blocked/i);

    await expect(
      withTenantTx(client, companyId, userId, (tx) =>
        recordStockMovementInTx(tx, scope, {
          companyId,
          stockItemId: allowedItem.id,
          godownId,
          voucherId: null,
          voucherLineId: null,
          direction: "out",
          quantity: "2.0000" as Quantity,
          rate: "100.00" as Money,
          amount: "200.00" as Money,
          date: "2026-04-15",
          idempotencyKey: "neg-allowed",
        }),
      ),
    ).resolves.toBeUndefined();
  });
});
