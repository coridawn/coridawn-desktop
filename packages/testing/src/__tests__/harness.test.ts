import {
  CREDIT_NOTE_CAPABILITIES,
  FIELD_REGISTRY,
  type FieldSpec,
  getFieldSpecsForEntity,
  getStoredFieldSpecs,
} from "@coridawn/contracts";
import { describe, expect, it } from "vitest";
import {
  D,
  FC_DEFAULT_PARAMS,
  FixturesBuilder,
  InvariantViolationError,
  REQUIRED_PARITY_ENTITIES,
  type StockReplayState,
  arbGstRatePct,
  arbPositiveMoney,
  arbPositiveWeights,
  assertBooksBalanced,
  assertCpcEqualsGl,
  assertNoSilentCap,
  assertReplayEquivalence,
  assertSubledgerTiesToGL,
  createAccountingFixture,
  fc,
  formatMoney,
  verifyParityRegistry,
} from "../index";

describe("@coridawn/testing verification harness", () => {
  it("builds deterministic fixtures and passes assertBooksBalanced (I1, I2)", () => {
    const bundle = createAccountingFixture();
    expect(bundle.tenant.tradeName).toBe("Synthetic Trading Co Pvt Ltd");
    expect(bundle.ledgers.length).toBeGreaterThanOrEqual(10);
    expect(bundle.godowns).toHaveLength(1);
    expect(bundle.items).toHaveLength(1);
    expect(bundle.vouchers).toHaveLength(1);

    expect(() => assertBooksBalanced(bundle.vouchers)).not.toThrow();
  });

  it("rejects unbalanced vouchers (I1) and total/round-off mismatches (I2)", () => {
    const bundle = new FixturesBuilder()
      .addBalancedSalesVoucher({ taxableAmount: "500.00", gstRatePct: "18.00" })
      .build();

    const unbalanced = structuredClone(bundle.vouchers);
    unbalanced[0]!.lines[0]!.debit = "591.00";
    expect(() => assertBooksBalanced(unbalanced)).toThrowError(
      InvariantViolationError,
    );

    const excessRoundOff = structuredClone(bundle.vouchers);
    excessRoundOff[0]!.roundOff = "2.50";
    excessRoundOff[0]!.lines.push({
      id: "round-extra",
      accountId: bundle.ledgers[6]!.id,
      debit: "0.00",
      credit: "2.50",
    });
    // Adjust debtor Dr so I1 passes and I2 catches excess roundOff
    excessRoundOff[0]!.lines[0]!.debit = "592.50";
    excessRoundOff[0]!.totalAmount = "592.50";
    expect(() => assertBooksBalanced(excessRoundOff)).toThrowError(/\[I2\]/);
  });

  it("property-tests voucher balance across arbitrary money & GST rates (I1, I2)", () => {
    fc.assert(
      fc.property(
        arbPositiveMoney(),
        arbGstRatePct(),
        (taxableAmount, gstRatePct) => {
          const bundle = new FixturesBuilder()
            .addBalancedSalesVoucher({ taxableAmount, gstRatePct })
            .build();
          assertBooksBalanced(bundle.vouchers);
        },
      ),
      FC_DEFAULT_PARAMS,
    );
  });

  it("verifies sub-ledger to GL reconciliation (I4, I5)", () => {
    const bundle = new FixturesBuilder()
      .addItem({
        name: "Tape",
        openingQuantity: "12.0000",
        openingRate: "25.00",
      })
      .build();

    const stockTotal = bundle.items[0]!.openingValue;
    expect(stockTotal).toBe("300.00");
    expect(() =>
      assertSubledgerTiesToGL(stockTotal, "300.00", "Stock-in-Hand vs GL"),
    ).not.toThrow();

    expect(() =>
      assertSubledgerTiesToGL("26420449.41", "0.00", "Stock-in-Hand vs GL"),
    ).toThrowError(/\[I4\/I5\]/);
  });

  it("verifies CPC conservation per line and total GL reconciliation (I6)", () => {
    expect(() =>
      assertCpcEqualsGl({
        pnlLines: [
          { lineId: "l1", pnlAmount: "1000.00" },
          { lineId: "l2", pnlAmount: "250.00" },
        ],
        allocations: [
          { voucherLineId: "l1", costCentreId: "cc-north", amount: "600.00" },
          { voucherLineId: "l1", costCentreId: "cc-south", amount: "400.00" },
        ],
        unallocatedTotal: "250.00",
      }),
    ).not.toThrow();

    expect(() =>
      assertCpcEqualsGl({
        pnlLines: [{ lineId: "l1", pnlAmount: "100.00" }],
        allocations: [
          { voucherLineId: "l1", costCentreId: "cc-north", amount: "33.33" },
          { voucherLineId: "l1", costCentreId: "cc-south", amount: "33.33" },
          { voucherLineId: "l1", costCentreId: "cc-west", amount: "33.33" },
        ],
      }),
    ).toThrowError(/\[I6\]/);

    fc.assert(
      fc.property(
        arbPositiveMoney(100, 1_000_000),
        arbPositiveWeights(),
        (lineAmt, weights) => {
          const sumWeights = weights.reduce((acc, w) => acc.plus(D(w)), D(0));
          let running = D(0);
          const allocations = weights.map((w, idx) => {
            const amount =
              idx === weights.length - 1
                ? D(lineAmt).minus(running)
                : D(lineAmt).times(D(w)).div(sumWeights).toDecimalPlaces(2, 4);
            running = running.plus(amount);
            return {
              voucherLineId: "l1",
              costCentreId: `cc-${String(idx)}`,
              amount: formatMoney(amount),
            };
          });

          assertCpcEqualsGl({
            pnlLines: [{ lineId: "l1", pnlAmount: lineAmt }],
            allocations,
          });
        },
      ),
      FC_DEFAULT_PARAMS,
    );
  });

  it("verifies chronological replay equivalence (I14)", () => {
    interface StockEvent {
      itemKey: string;
      seqDate: string;
      deltaQty: string;
      totalValueDelta: string;
    }

    const replayFn = (events: readonly StockEvent[]): StockReplayState[] => {
      const sorted = [...events].sort((a, b) =>
        a.seqDate.localeCompare(b.seqDate),
      );
      const map = new Map<
        string,
        { qty: ReturnType<typeof D>; val: ReturnType<typeof D> }
      >();
      for (const ev of sorted) {
        const cur = map.get(ev.itemKey) ?? { qty: D(0), val: D(0) };
        cur.qty = cur.qty.plus(D(ev.deltaQty));
        cur.val = cur.val.plus(D(ev.totalValueDelta));
        map.set(ev.itemKey, cur);
      }
      return [...map.entries()].map(([itemKey, s]) => ({
        itemKey,
        quantity: s.qty.toDecimalPlaces(4, 4).toString(),
        value: formatMoney(s.val),
        valuationRate: s.qty.gt(0) ? formatMoney(s.val.div(s.qty)) : "0.00",
      }));
    };

    const clean: StockEvent[] = [
      {
        itemKey: "item-1",
        seqDate: "2026-04-05",
        deltaQty: "10.0000",
        totalValueDelta: "1000.00",
      },
      {
        itemKey: "item-1",
        seqDate: "2026-04-10",
        deltaQty: "10.0000",
        totalValueDelta: "1500.00",
      },
    ];
    const backdatedInsertion: StockEvent[] = [clean[1]!, clean[0]!];

    expect(() =>
      assertReplayEquivalence(backdatedInsertion, clean, replayFn),
    ).not.toThrow();

    expect(() =>
      assertReplayEquivalence(backdatedInsertion, clean, (evs) => [
        {
          itemKey: "item-1",
          quantity: "20.0000",
          value: evs[0]!.seqDate === "2026-04-05" ? "2500.00" : "2499.00",
          valuationRate: evs[0]!.seqDate === "2026-04-05" ? "125.00" : "124.95",
        },
      ]),
    ).toThrowError(/\[I14\]/);
  });

  it("detects silent row capping in list/report responses (I17)", () => {
    expect(() =>
      assertNoSilentCap({
        rows: [{ id: 1 }, { id: 2 }],
        totalCount: 2,
        offset: 0,
        limit: null,
      }),
    ).not.toThrow();

    expect(() =>
      assertNoSilentCap({
        rows: Array.from({ length: 11 }, (_, i) => ({ id: i })),
        totalCount: 18,
        offset: 0,
        limit: null,
      }),
    ).toThrowError(/\[I17\]/);
  });

  it("fails verify:parity on empty FIELD_REGISTRY and passes when all required entities exist", () => {
    const emptyResult = verifyParityRegistry([]);
    expect(emptyResult.ok).toBe(false);
    expect(emptyResult.missingEntities).toEqual(REQUIRED_PARITY_ENTITIES);
    expect(emptyResult.summary).toContain("FIELD_REGISTRY is empty");

    const populatedResult = verifyParityRegistry(FIELD_REGISTRY);
    expect(populatedResult.ok).toBe(true);
    expect(getFieldSpecsForEntity("company").length).toBeGreaterThan(0);
    expect(getStoredFieldSpecs().length).toBeGreaterThan(0);

    const minimalPopulated: FieldSpec[] = REQUIRED_PARITY_ENTITIES.map(
      (entity) => ({
        entity,
        key: "id",
        label: "ID",
        kind: "ref",
        ui: { formPath: "id", component: "Input" },
        api: { zodPath: "id" },
        db: { table: `${entity}s`, column: "id" },
        persistence: "stored",
        roundTrip: "exact",
      }),
    );

    expect(verifyParityRegistry(minimalPopulated).ok).toBe(true);
    expect(CREDIT_NOTE_CAPABILITIES.gst.originalInvoiceLinkRequired).toBe(true);
    expect(CREDIT_NOTE_CAPABILITIES.dueDate.enabled).toBe(false);
  });
});
