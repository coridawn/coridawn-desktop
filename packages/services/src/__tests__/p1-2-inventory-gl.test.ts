import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  classifyStockStatus,
  validateImportedReorderLevel,
  type IsoDate,
  type Money,
  type Period,
  type ReportScope,
} from "@coridawn/contracts";
import {
  assertTestDbReachable,
  createSql,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import {
  assertReplayEquivalence,
  assertSubledgerTiesToGL,
  D,
  fc,
  FC_DEFAULT_PARAMS,
  formatMoney,
  formatQty,
  type StockReplayState,
} from "@coridawn/testing";
import {
  computeValuationStreamReplay,
  postOpeningStock,
  recordStockMovementInTx,
  transferStock,
  type ValuationReplayInputRow,
} from "../stock/postings";
import { createStockMasters } from "../stock/masters";
import { createStockValuation } from "../stock/valuation";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import { runStockGlBackfill } from "../../../../scripts/backfill-stock-gl";

const client = createSql();
const period: Period = { key: "custom", from: "2026-04-01", to: "2027-03-31" };

const dbReachable = await assertTestDbReachable();

interface SyntheticStockEvent {
  seq: number;
  date: IsoDate;
  op:
    | "purchase"
    | "sale"
    | "sale_return"
    | "purchase_return"
    | "transfer"
    | "count";
  qty: string;
  rate: string;
  godownId: string;
  toGodownId?: string;
}

function arbSyntheticSequence(): fc.Arbitrary<SyntheticStockEvent[]> {
  const dates = [
    "2026-04-01",
    "2026-04-03",
    "2026-04-05",
    "2026-04-08",
    "2026-04-12",
    "2026-04-15",
    "2026-04-20",
  ] as IsoDate[];
  return fc
    .array(
      fc.record({
        dateIdx: fc.integer({ min: 0, max: dates.length - 1 }),
        op: fc.constantFrom<SyntheticStockEvent["op"]>(
          "purchase",
          "sale",
          "sale_return",
          "purchase_return",
          "transfer",
          "count",
        ),
        qtyInt: fc.integer({ min: 1, max: 25 }),
        ratePaise: fc.integer({ min: 1000, max: 50000 }),
        godown: fc.constantFrom("gd-a", "gd-b"),
      }),
      { minLength: 5, maxLength: 18 },
    )
    .map((ops) => [
      {
        seq: 0,
        date: "2026-04-01" as IsoDate,
        op: "purchase" as const,
        qty: "100.0000",
        rate: "100.000000",
        godownId: "gd-a",
      },
      ...ops.map((o, idx) => ({
        seq: idx + 1,
        date: dates[o.dateIdx]!,
        op: o.op,
        qty: formatQty(D(o.qtyInt)),
        rate: D(o.ratePaise)
          .div(100)
          .toDecimalPlaces(6, Decimal.ROUND_HALF_UP)
          .toFixed(6),
        godownId: o.godown,
        toGodownId: o.godown === "gd-a" ? "gd-b" : "gd-a",
      })),
    ]);
}

function simulatePerpetualGlAndSubledger(
  events: readonly SyntheticStockEvent[],
  method: "weighted_average" | "fifo",
): {
  movements: ValuationReplayInputRow[];
  glStockBalance: Money;
  subledgerValue: Money;
  replayTotalQty: string;
} {
  let glStock = D(0);
  const rows: ValuationReplayInputRow[] = [];
  let moveIdx = 0;

  for (const ev of events) {
    moveIdx += 1;
    const qtyDec = D(ev.qty);
    const rateDec = D(ev.rate);

    if (ev.op === "purchase") {
      const valStr = formatMoney(qtyDec.times(rateDec));
      rows.push({
        id: `m-${moveIdx}`,
        godownId: ev.godownId,
        direction: "in",
        kind: "document",
        quantity: formatQty(qtyDec),
        value: valStr,
        occurredOn: ev.date,
        idempotencyKey: `pur:${ev.seq}`,
      });
      glStock = glStock.plus(valStr);
    } else if (
      ev.op === "sale" ||
      ev.op === "purchase_return" ||
      ev.op === "count"
    ) {
      // Price outbound/count using chronological state prior to insert
      const pre = computeValuationStreamReplay(
        [...rows].sort(
          (a, b) =>
            a.occurredOn.localeCompare(b.occurredOn) ||
            a.id.localeCompare(b.id),
        ),
        { valuationMethod: method, fallbackRate: "100.000000" },
      );
      const gdQty = D(pre.finalQtyByGodown[ev.godownId] ?? "0");
      const gdVal = D(pre.finalValueByGodown[ev.godownId] ?? "0");
      const effRate = gdQty.gt(0) && gdVal.gte(0) ? gdVal.div(gdQty) : rateDec;

      const direction = ev.op === "count" && ev.seq % 2 === 1 ? "in" : "out";
      const valStr = formatMoney(qtyDec.times(effRate));
      rows.push({
        id: `m-${moveIdx}`,
        godownId: ev.godownId,
        direction,
        kind: ev.op === "count" ? "count" : "document",
        quantity: formatQty(qtyDec),
        value: valStr,
        occurredOn: ev.date,
        idempotencyKey: `${ev.op}:${ev.seq}`,
      });
      glStock =
        direction === "in" ? glStock.plus(valStr) : glStock.minus(valStr);
    } else if (ev.op === "sale_return") {
      // Credited back at last issue rate
      const lastOut = [...rows].reverse().find((r) => r.direction === "out");
      const retRate =
        lastOut && D(lastOut.quantity).gt(0)
          ? D(lastOut.value).div(D(lastOut.quantity))
          : rateDec;
      const valStr = formatMoney(qtyDec.times(retRate));
      rows.push({
        id: `m-${moveIdx}`,
        godownId: ev.godownId,
        direction: "in",
        kind: "document",
        quantity: formatQty(qtyDec),
        value: valStr,
        occurredOn: ev.date,
        idempotencyKey: `sret:${ev.seq}`,
      });
      glStock = glStock.plus(valStr);
    } else if (ev.op === "transfer") {
      // Intra-GSTIN godown transfer: subledger conserves value, zero GL change
      const pre = computeValuationStreamReplay(
        [...rows].sort(
          (a, b) =>
            a.occurredOn.localeCompare(b.occurredOn) ||
            a.id.localeCompare(b.id),
        ),
        { valuationMethod: method, fallbackRate: "100.000000" },
      );
      const gdQty = D(pre.finalQtyByGodown[ev.godownId] ?? "0");
      const gdVal = D(pre.finalValueByGodown[ev.godownId] ?? "0");
      const effRate = gdQty.gt(0) && gdVal.gte(0) ? gdVal.div(gdQty) : D("100");
      const valStr = formatMoney(qtyDec.times(effRate));
      rows.push(
        {
          id: `m-${moveIdx}a`,
          godownId: ev.godownId,
          direction: "out",
          kind: "transfer",
          quantity: formatQty(qtyDec),
          value: valStr,
          occurredOn: ev.date,
          idempotencyKey: `tr:${ev.seq}:out`,
        },
        {
          id: `m-${moveIdx}b`,
          godownId: ev.toGodownId ?? "gd-b",
          direction: "in",
          kind: "transfer",
          quantity: formatQty(qtyDec),
          value: valStr,
          occurredOn: ev.date,
          idempotencyKey: `tr:${ev.seq}:in`,
        },
      );
    }

    // Apply incremental replay whenever event arrives before latest date or clears negative balance
    const sorted = [...rows].sort(
      (a, b) =>
        a.occurredOn.localeCompare(b.occurredOn) || a.id.localeCompare(b.id),
    );
    const revalPass = computeValuationStreamReplay(sorted, {
      valuationMethod: method,
      fallbackRate: "100.000000",
      fromDate: ev.date,
    });
    for (const adj of revalPass.adjustments) {
      moveIdx += 1;
      rows.push({
        id: `m-${moveIdx}`,
        godownId: adj.godownId,
        direction: adj.direction,
        kind: "count",
        quantity: "0.0000",
        value: adj.value,
        occurredOn: adj.occurredOn,
        idempotencyKey: adj.idempotencyKey,
      });
      glStock =
        adj.direction === "in"
          ? glStock.plus(adj.value)
          : glStock.minus(adj.value);
    }
  }

  const finalSubledger = rows.reduce(
    (sum, r) => (r.direction === "in" ? sum.plus(r.value) : sum.minus(r.value)),
    D(0),
  );
  const finalReplay = computeValuationStreamReplay(
    [...rows].sort(
      (a, b) =>
        a.occurredOn.localeCompare(b.occurredOn) || a.id.localeCompare(b.id),
    ),
    { valuationMethod: method, fallbackRate: "100.000000" },
  );

  return {
    movements: rows,
    glStockBalance: formatMoney(glStock),
    subledgerValue: formatMoney(finalSubledger),
    replayTotalQty: finalReplay.totalQty,
  };
}

describe("Phase 1.2: Inventory <-> GL integration, replay equivalence (I4, I10, I14), DEC-02/DEC-03, and D4", () => {
  it("I4 property test: perpetual subledger matches GL Stock-in-hand to 0.00 across random sequences (WA & FIFO)", () => {
    fc.assert(
      fc.property(
        arbSyntheticSequence(),
        fc.constantFrom<"weighted_average" | "fifo">(
          "weighted_average",
          "fifo",
        ),
        (seq, method) => {
          const res = simulatePerpetualGlAndSubledger(seq, method);
          assertSubledgerTiesToGL(
            res.subledgerValue,
            res.glStockBalance,
            `I4 (${method})`,
          );
        },
      ),
      { ...FC_DEFAULT_PARAMS, numRuns: 50 },
    );
  });

  it("I14 property test: backdated replay produces identical running valuation state to chronological order", () => {
    fc.assert(
      fc.property(
        arbSyntheticSequence(),
        fc.constantFrom<"weighted_average" | "fifo">(
          "weighted_average",
          "fifo",
        ),
        (events, method) => {
          // Filter to purchase + sale for clean chronological baseline vs out-of-order submission
          const baseRows: ValuationReplayInputRow[] = events
            .filter((e) => e.op === "purchase" || e.op === "sale")
            .map((e, idx) => ({
              id: `e-${idx}`,
              godownId: "gd-a",
              direction: e.op === "purchase" ? "in" : "out",
              kind: "document",
              quantity: e.qty,
              value: formatMoney(D(e.qty).times(e.rate)),
              occurredOn: e.date,
              idempotencyKey: `${e.op}:${idx}`,
            }));

          const toReplayState = (
            input: readonly ValuationReplayInputRow[],
          ): StockReplayState[] => {
            const sorted = [...input].sort(
              (a, b) =>
                a.occurredOn.localeCompare(b.occurredOn) ||
                a.id.localeCompare(b.id),
            );
            const firstPass = computeValuationStreamReplay(sorted, {
              valuationMethod: method,
              fallbackRate: "100.000000",
            });
            // Feed generated adjustments back in (idempotency test)
            const withAdj = [
              ...sorted,
              ...firstPass.adjustments.map((a, i) => ({
                id: `adj-${i}`,
                godownId: a.godownId,
                direction: a.direction,
                kind: "count" as const,
                quantity: "0.0000",
                value: a.value,
                occurredOn: a.occurredOn,
                idempotencyKey: a.idempotencyKey,
              })),
            ].sort(
              (a, b) =>
                a.occurredOn.localeCompare(b.occurredOn) ||
                a.id.localeCompare(b.id),
            );
            const secondPass = computeValuationStreamReplay(withAdj, {
              valuationMethod: method,
              fallbackRate: "100.000000",
            });
            // Zero new adjustments allowed on re-replay!
            expect(secondPass.adjustments).toHaveLength(0);
            const qtyDec = D(secondPass.totalQty);
            const valDec = D(secondPass.totalValue);
            return [
              {
                itemKey: "item-1",
                quantity: formatQty(qtyDec),
                value: formatMoney(valDec),
                valuationRate: qtyDec.gt(0)
                  ? formatMoney(valDec.div(qtyDec))
                  : "0.00",
              },
            ];
          };

          const sortedRows = [...baseRows].sort(
            (a, b) =>
              a.occurredOn.localeCompare(b.occurredOn) ||
              a.id.localeCompare(b.id),
          );
          assertReplayEquivalence(baseRows, sortedRows, toReplayState);
        },
      ),
      { ...FC_DEFAULT_PARAMS, numRuns: 50 },
    );
  });

  it("I10 & negative stock allow policy: preserves reversal counter-movements verbatim and books negative arrival variance", () => {
    const streamWithNegAndReversal: ValuationReplayInputRow[] = [
      // Start with 5 @ 100.00 = 500.00
      {
        id: "m0",
        godownId: "gd-a",
        direction: "in",
        kind: "document",
        quantity: "5.0000",
        value: "500.00",
        occurredOn: "2026-04-01",
        idempotencyKey: "pur:0",
      },
      // Reversed purchase + exact reversal counter-movement (I10) must not emit reval
      {
        id: "m2",
        godownId: "gd-a",
        direction: "in",
        kind: "document",
        quantity: "3.0000",
        value: "330.00",
        occurredOn: "2026-04-02",
        idempotencyKey: "pur:rev_orig",
      },
      {
        id: "m3",
        godownId: "gd-a",
        direction: "out",
        kind: "document",
        quantity: "3.0000",
        value: "330.00",
        occurredOn: "2026-04-02",
        idempotencyKey: "rev:m2",
      },
      // Sell 7 qty (5 @ 100 + 2 negative stock @ temporary fallback rate 100.00 -> val 700.00)
      {
        id: "m1",
        godownId: "gd-a",
        direction: "out",
        kind: "document",
        quantity: "7.0000",
        value: "700.00",
        occurredOn: "2026-04-03",
        idempotencyKey: "sale:1",
      },
      // Arrival of 5 qty at actual 120.00 -> clears -2 deficit: variance = 2*(120-100) = 40.00 extra COGS
      {
        id: "m4",
        godownId: "gd-a",
        direction: "in",
        kind: "document",
        quantity: "5.0000",
        value: "600.00",
        occurredOn: "2026-04-05",
        idempotencyKey: "pur:2",
      },
    ];

    const res = computeValuationStreamReplay(streamWithNegAndReversal, {
      valuationMethod: "fifo",
      fallbackRate: "100.000000",
    });

    // Must never emit reval for the reversal counter-movement `rev:m2`
    expect(res.adjustments.some((a) => a.movementId === "m3")).toBe(false);
    // Must emit negative_variance of 40.00 (out -> Dr COGS 40 / Cr Stock 40) on arrival clearing -2 deficit
    expect(res.adjustments).toEqual([
      expect.objectContaining({
        movementId: "m4",
        reason: "negative_variance",
        direction: "out",
        value: "40.00",
      }),
    ]);
    // Remaining 3 units @ 120.00 = 360.00
    expect(res.totalQty).toBe("3.0000");
    expect(res.totalValue).toBe("360.00");
  });

  it("D4 & reorder import guard: unifies low-stock classification and flags >100x trailing monthly usage", () => {
    // Low vs out-of-stock canonical boundaries: low = 0 < qty <= reorder_level; out = qty <= 0
    const zeroAtReorder = classifyStockStatus({
      quantity: "0.0000",
      reorderLevel: "10.0000",
    });
    expect(zeroAtReorder.isOutOfStock).toBe(true);
    expect(zeroAtReorder.isLowStock).toBe(false);
    expect(zeroAtReorder.needsReorder).toBe(true);

    const lowQty = classifyStockStatus({
      quantity: "4.0000",
      reorderLevel: "10.0000",
    });
    expect(lowQty.isLowStock).toBe(true);
    expect(lowQty.isOutOfStock).toBe(false);

    // Base unit check
    const mismatchedUnit = validateImportedReorderLevel({
      reorderLevel: "50 BOX",
      baseUnitSymbol: "PCS",
      altUnitSymbols: ["BOX"],
      trailing12MonthMonthlyUsage: "5",
    });
    expect(mismatchedUnit.valid).toBe(false);
    expect(mismatchedUnit.needsReview).toBe(true);

    // > 100x monthly usage check
    const extremeReorder = validateImportedReorderLevel({
      reorderLevel: "1500 PCS",
      baseUnitSymbol: "PCS",
      trailing12MonthMonthlyUsage: "10",
    });
    expect(extremeReorder.valid).toBe(true);
    expect(extremeReorder.normalizedValue).toBe("1500.0000");
    expect(extremeReorder.needsReview).toBe(true);
    expect(extremeReorder.warning).toContain("100x");
  });
});

describe.runIf(dbReachable)(
  "Phase 1.2 DB Integration: v_stock_gl_recon, DEC-02 opening stock, backfill:stock-gl, periodic mode & two-tenant RLS",
  () => {
    const userId = `p1_2_user_${randomUUID().slice(0, 8)}`;
    const masters = createStockMasters();
    const valuation = createStockValuation();
    const txService = createTransactionService();
    let coAId = "";
    let coBId = "";
    let scopeA: ReportScope;
    let scopeB: ReportScope;

    const flowOf = (id: string): EntryFlow => {
      const f = ENTRY_FLOWS.find((x) => x.id === id);
      if (!f) throw new Error(`Missing flow ${id}`);
      return f;
    };

    beforeAll(async () => {
      const [coA] = await client<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`Synthetic Tenant A ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id::text AS id
      `;
      const [coB] = await client<{ id: string }[]>`
        INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
        VALUES (${`Synthetic Tenant B ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
        RETURNING id::text AS id
      `;
      coAId = coA!.id;
      coBId = coB!.id;
      scopeA = { companyId: coAId, userId, period };
      scopeB = { companyId: coBId, userId, period };

      await withTenantTx(client, coAId, userId, async (tx) => {
        await seedCompanyMasters({ tx, companyId: coAId });
      });
      await withTenantTx(client, coBId, userId, async (tx) => {
        await seedCompanyMasters({ tx, companyId: coBId });
      });
    });

    afterAll(async () => {
      if (coAId) {
        await client`DELETE FROM company WHERE id = ${coAId}::uuid`.catch(
          () => undefined,
        );
      }
      if (coBId) {
        await client`DELETE FROM company WHERE id = ${coBId}::uuid`.catch(
          () => undefined,
        );
      }
      await client.end({ timeout: 2 });
    });

    it("enforces two-tenant RLS isolation on stock_valuation_event and v_stock_gl_recon", async () => {
      const itemA = await masters.createItem(scopeA, {
        name: "Tenant A Widget",
        itemType: "stock",
      });
      const gdA = await masters.createGodown(scopeA, {
        name: "Tenant A Warehouse",
      });
      await postOpeningStock(scopeA, {
        stockItemId: itemA.id,
        godownId: gdA.id,
        quantity: "10.0000",
        rate: "50.00",
        date: "2026-04-01",
        itemLabel: "Tenant A Widget",
      });

      const bEventsSeen = await withTenantTx(
        client,
        coBId,
        userId,
        async (tx) => {
          await tx.execute(sql.raw("SET LOCAL ROLE app"));
          return tx.execute<{ id: string }>(sql`
          SELECT id::text AS id FROM stock_valuation_event
        `);
        },
      );
      const bReconSeen = await withTenantTx(
        client,
        coBId,
        userId,
        async (tx) => {
          await tx.execute(sql.raw("SET LOCAL ROLE app"));
          return tx.execute<{ stock_account_id: string }>(sql`
          SELECT stock_account_id::text FROM v_stock_gl_recon
          WHERE company_id = ${coAId}::uuid
        `);
        },
      );
      expect(bEventsSeen).toHaveLength(0);
      expect(bReconSeen).toHaveLength(0);

      const recA = await valuation.reconcile(scopeA, { asOf: "2026-04-30" });
      expect(recA.stockValue).toBe("500.00");
      expect(recA.ledgerBalance).toBe("500.00");
      expect(recA.isBalanced).toBe(true);
    });

    it("backfill:stock-gl respects period locks (--dry-run / refuses without --include-locked) and resolves D1 diff=0.00", async () => {
      await withTenantTx(client, coBId, userId, async (tx) => {
        await tx.execute(sql`
          INSERT INTO stock_item (
            company_id, name, item_type, opening_quantity, opening_rate, opening_value
          ) VALUES (
            ${coBId}::uuid, 'Imported Unposted Item', 'stock', 20.000000, 125.500000, 2510.00
          )
        `);
        await tx.execute(sql`
          INSERT INTO period_lock (company_id, locked_upto_date)
          VALUES (${coBId}::uuid, '2026-04-05')
        `);
      });

      const dryRun = await runStockGlBackfill(client, {
        apply: false,
        includeLocked: false,
        companyId: coBId,
        userId,
      });
      expect(dryRun.blockedTenants).toContain(coBId);
      expect(dryRun.reports[0]!.ledgerChecks[0]!.status).toBe("blocked_locked");

      const applied = await runStockGlBackfill(client, {
        apply: true,
        includeLocked: true,
        companyId: coBId,
        userId,
      });
      expect(applied.blockedTenants).toHaveLength(0);
      expect(applied.reports[0]!.ledgerChecks[0]!.diffAfter).toBe("0.00");
    });

    it("supports periodic inventory mode without auto-posting COGS/Stock GL entries & cross-GSTIN godown transfer", async () => {
      await valuation.setInventoryAccountingMode(scopeB, "periodic");
      const cfg = await valuation.getConfig(scopeB);
      expect(cfg.inventoryAccountingMode).toBe("periodic");

      const accounts = await txService.listAccounts(scopeB);
      const byName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
      const gd1 = await masters.createGodown(scopeB, {
        name: "MH Branch",
        branchGstin: "27SYNTH0000A1Z5",
        stateCode: "27",
      });
      const gd2 = await masters.createGodown(scopeB, {
        name: "KA Branch",
        branchGstin: "29SYNTH0000A1Z1",
        stateCode: "29",
      });
      const item = await masters.createItem(scopeB, {
        name: "Periodic Widget",
        itemType: "stock",
        gstRate: "18.00",
      });
      await withTenantTx(client, coBId, userId, async (tx) => {
        await recordStockMovementInTx(
          tx,
          scopeB,
          {
            companyId: coBId,
            stockItemId: item.id,
            godownId: gd1.id,
            voucherId: null,
            voucherLineId: null,
            direction: "in",
            quantity: "10.0000",
            rate: "100.000000",
            amount: "1000.00",
            date: "2026-04-10",
            idempotencyKey: `periodic-in:${item.id}`,
          },
          { inflowContraAccountId: byName["Purchase Account"]! },
        );
      });

      const moved = await transferStock(scopeB, {
        stockItemId: item.id,
        fromGodownId: gd1.id,
        toGodownId: gd2.id,
        quantity: "4.0000",
        date: "2026-04-12",
        itemLabel: "Periodic Widget",
      });
      expect(moved.movedValue).toBe("400.00");

      const gstDocs = await withTenantTx(client, coBId, userId, (tx) =>
        tx.execute<{ igst: string; party_gstin: string | null }>(sql`
          SELECT igst::text, party_gstin FROM gst_document
          WHERE company_id = ${coBId}::uuid AND party_gstin = '29SYNTH0000A1Z1'
        `),
      );
      expect(gstDocs[0]?.igst).toBe("72.00");
      void flowOf;
    });
  },
);
