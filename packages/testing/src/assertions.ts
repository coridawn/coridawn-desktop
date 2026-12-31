import type { Money, Quantity } from "@coridawn/contracts";
import { D, formatMoney, formatQty } from "./decimal-config";
import type { FixtureVoucher } from "./fixtures";

export class InvariantViolationError extends Error {
  readonly invariantId: string;

  constructor(invariantId: string, message: string) {
    super(`[${invariantId}] ${message}`);
    this.name = "InvariantViolationError";
    this.invariantId = invariantId;
  }
}

/**
 * Invariant I1 & I2:
 * Every posted (non-memorandum) voucher balances sum(Dr) == sum(Cr) to 0.00,
 * and document taxable + charges + tax + roundOff == totalAmount with |roundOff| <= maxRoundOff.
 */
export function assertBooksBalanced(vouchers: readonly FixtureVoucher[]): void {
  for (const v of vouchers) {
    if (
      v.status !== "posted" ||
      v.isCancelled ||
      v.isOptional ||
      v.isPostDated
    ) {
      continue;
    }
    if (v.voucherType === "memorandum") continue;

    let totalDr = D(0);
    let totalCr = D(0);
    for (const line of v.lines) {
      totalDr = totalDr.plus(D(line.debit));
      totalCr = totalCr.plus(D(line.credit));
    }
    if (!totalDr.equals(totalCr)) {
      throw new InvariantViolationError(
        "I1",
        `Voucher ${v.voucherNumber} (${v.voucherType}) is unbalanced: Dr ${formatMoney(totalDr)} != Cr ${formatMoney(totalCr)}`,
      );
    }

    const roundOff = D(v.roundOff);
    const maxRound = D(v.maxRoundOff || "1.00");
    if (roundOff.abs().gt(maxRound)) {
      throw new InvariantViolationError(
        "I2",
        `Voucher ${v.voucherNumber} round-off ${formatMoney(roundOff)} exceeds max ${formatMoney(maxRound)}`,
      );
    }

    const chargesTotal = v.charges.reduce((s, c) => s.plus(D(c.amount)), D(0));
    const bucketTaxTotal = v.taxBuckets.reduce(
      (s, b) =>
        s.plus(D(b.cgst)).plus(D(b.sgst)).plus(D(b.igst)).plus(D(b.cess)),
      D(0),
    );
    const lineTaxSum = v.lineTaxes.reduce(
      (s, lt) => s.plus(D(lt.taxAmount)),
      D(0),
    );

    if (v.lineTaxes.length > 0 && !bucketTaxTotal.equals(lineTaxSum)) {
      throw new InvariantViolationError(
        "I2",
        `Voucher ${v.voucherNumber} bucket tax sum ${formatMoney(bucketTaxTotal)} != line tax sum ${formatMoney(lineTaxSum)}`,
      );
    }

    const recomputedTotal = D(v.taxableSubtotal)
      .plus(chargesTotal)
      .plus(bucketTaxTotal)
      .plus(roundOff);

    if (!recomputedTotal.equals(D(v.totalAmount))) {
      throw new InvariantViolationError(
        "I2",
        `Voucher ${v.voucherNumber} total ${formatMoney(v.totalAmount)} != components sum ${formatMoney(recomputedTotal)}`,
      );
    }
  }
}

/**
 * Invariant I4 & I5:
 * Asserts that sub-ledger total (inventory valuation or party bill-wise outstanding)
 * matches the corresponding GL account balance within tolerance (default 0.00).
 */
export function assertSubledgerTiesToGL(
  subledgerTotal: Money,
  glAccountBalance: Money,
  contextLabel = "Subledger vs GL",
  tolerance: Money = "0.00",
): void {
  const diff = D(subledgerTotal).minus(D(glAccountBalance)).abs();
  if (diff.gt(D(tolerance))) {
    throw new InvariantViolationError(
      "I4/I5",
      `${contextLabel} mismatch: subledger=${formatMoney(subledgerTotal)} vs GL=${formatMoney(glAccountBalance)} (diff=${formatMoney(diff)})`,
    );
  }
}

export interface CpcLineCheckInput {
  lineId: string;
  pnlAmount: Money;
}

export interface CpcAllocationCheckInput {
  voucherLineId: string;
  costCentreId: string;
  amount: Money;
}

/**
 * Invariant I6:
 * Verifies per-line CPC conservation (sum(allocations on line) == lineAmount for allocated lines)
 * and overall reconciliation: allocated centres + unallocated == GL P&L total.
 */
export function assertCpcEqualsGl(params: {
  pnlLines: readonly CpcLineCheckInput[];
  allocations: readonly CpcAllocationCheckInput[];
  unallocatedTotal?: Money;
}): void {
  const byLine = new Map<string, ReturnType<typeof D>>();
  let totalAllocated = D(0);

  for (const alloc of params.allocations) {
    const amt = D(alloc.amount);
    totalAllocated = totalAllocated.plus(amt);
    const prev = byLine.get(alloc.voucherLineId) ?? D(0);
    byLine.set(alloc.voucherLineId, prev.plus(amt));
  }

  let glPnlTotal = D(0);
  let inferredUnallocated = D(0);

  for (const line of params.pnlLines) {
    const lineAmt = D(line.pnlAmount);
    glPnlTotal = glPnlTotal.plus(lineAmt);
    const lineAlloc = byLine.get(line.lineId);
    if (lineAlloc !== undefined) {
      if (!lineAlloc.equals(lineAmt)) {
        throw new InvariantViolationError(
          "I6",
          `CPC split mismatch on line ${line.lineId}: allocated=${formatMoney(lineAlloc)} != lineAmount=${formatMoney(lineAmt)}`,
        );
      }
    } else {
      inferredUnallocated = inferredUnallocated.plus(lineAmt);
    }
  }

  const unallocated =
    params.unallocatedTotal !== undefined
      ? D(params.unallocatedTotal)
      : inferredUnallocated;

  if (!totalAllocated.plus(unallocated).equals(glPnlTotal)) {
    throw new InvariantViolationError(
      "I6",
      `CPC total (${formatMoney(totalAllocated)} + unallocated ${formatMoney(unallocated)}) != GL P&L (${formatMoney(glPnlTotal)})`,
    );
  }
}

export interface StockReplayState {
  itemKey: string;
  quantity: Quantity;
  value: Money;
  valuationRate: Money;
}

/**
 * Invariant I14:
 * Verifies that incremental/backdated replay produces the exact same per-item state
 * (quantity, value, valuationRate) as a fresh chronological replay from scratch.
 */
export function assertReplayEquivalence<TEvent>(
  incrementalEvents: readonly TEvent[],
  cleanChronologicalEvents: readonly TEvent[],
  replayFn: (events: readonly TEvent[]) => readonly StockReplayState[],
): void {
  const incrementalState = [...replayFn(incrementalEvents)].sort((a, b) =>
    a.itemKey.localeCompare(b.itemKey),
  );
  const cleanState = [...replayFn(cleanChronologicalEvents)].sort((a, b) =>
    a.itemKey.localeCompare(b.itemKey),
  );

  if (incrementalState.length !== cleanState.length) {
    throw new InvariantViolationError(
      "I14",
      `Replay item count mismatch: incremental=${String(incrementalState.length)} vs clean=${String(cleanState.length)}`,
    );
  }

  for (let idx = 0; idx < cleanState.length; idx += 1) {
    const inc = incrementalState[idx]!;
    const clean = cleanState[idx]!;
    if (inc.itemKey !== clean.itemKey) {
      throw new InvariantViolationError(
        "I14",
        `Replay key mismatch at ${String(idx)}: ${inc.itemKey} vs ${clean.itemKey}`,
      );
    }
    if (!D(inc.quantity).equals(D(clean.quantity))) {
      throw new InvariantViolationError(
        "I14",
        `Replay qty mismatch on ${clean.itemKey}: incremental=${formatQty(inc.quantity)} vs clean=${formatQty(clean.quantity)}`,
      );
    }
    if (!D(inc.value).equals(D(clean.value))) {
      throw new InvariantViolationError(
        "I14",
        `Replay value mismatch on ${clean.itemKey}: incremental=${formatMoney(inc.value)} vs clean=${formatMoney(clean.value)}`,
      );
    }
    if (!D(inc.valuationRate).equals(D(clean.valuationRate))) {
      throw new InvariantViolationError(
        "I14",
        `Replay rate mismatch on ${clean.itemKey}: incremental=${formatMoney(inc.valuationRate)} vs clean=${formatMoney(clean.valuationRate)}`,
      );
    }
  }
}

export interface PagedReportResponse<T = unknown> {
  rows: readonly T[];
  totalCount: number;
  offset: number;
  limit: number | null;
}

/**
 * Invariant I17:
 * Ensures list/report payloads do not silently slice or truncate rows below `totalCount`
 * when no active limit/offset pagination requested it.
 */
export function assertNoSilentCap<T>(response: PagedReportResponse<T>): void {
  if (response.offset < 0) {
    throw new InvariantViolationError(
      "I17",
      `Negative pagination offset: ${String(response.offset)}`,
    );
  }
  if (response.offset + response.rows.length > response.totalCount) {
    throw new InvariantViolationError(
      "I17",
      `Returned range offset(${String(response.offset)}) + rows(${String(response.rows.length)}) exceeds totalCount(${String(response.totalCount)})`,
    );
  }
  if (
    response.limit === null &&
    response.offset === 0 &&
    response.rows.length !== response.totalCount
  ) {
    throw new InvariantViolationError(
      "I17",
      `Unpaginated response silently truncated: returned ${String(response.rows.length)} of ${String(response.totalCount)} rows`,
    );
  }
  if (
    response.limit !== null &&
    response.offset + response.limit >= response.totalCount &&
    response.offset + response.rows.length < response.totalCount
  ) {
    throw new InvariantViolationError(
      "I17",
      `Final page silently capped rows: expected ${String(response.totalCount - response.offset)}, got ${String(response.rows.length)}`,
    );
  }
}
