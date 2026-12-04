import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  roundTo,
} from "@coridawn/contracts/money";
import type Decimal from "decimal.js";
import type { Money } from "@coridawn/contracts";

ensureMoneyDecimalConfig();

export interface SplitWeightItem {
  costCentreId: string;
  costCentreName: string;
  weight: number | string;
  sortOrder?: number;
  code?: string | null;
}

export interface SplitPaiseResult {
  costCentreId: string;
  costCentreName: string;
  amountPaise: number;
  amount: Money;
  sharePercent: string;
}

export function moneyToPaise(
  value: string | number | null | undefined,
): number {
  ensureMoneyDecimalConfig();
  if (value === null || value === undefined || value === "") return 0;
  const rounded = roundTo(D(value).times(100), 0);
  return parseInt(rounded.toString(), 10);
}

export function paiseToMoney(paise: number): Money {
  ensureMoneyDecimalConfig();
  return formatMoney(D(paise).div(100)) as Money;
}

/**
 * Splits `totalPaise` across `items` using the largest-remainder (Hamilton) method
 * in integer paise so the sum ALWAYS equals `totalPaise` exactly.
 * Ties in remainder are broken deterministically by `sortOrder` ASC, `code` ASC, `costCentreId` ASC.
 */
export function splitAmountPaise(
  totalPaise: number,
  items: SplitWeightItem[],
): SplitPaiseResult[] {
  ensureMoneyDecimalConfig();
  if (items.length === 0) return [];
  const totalRounded = parseInt(roundTo(D(totalPaise), 0).toString(), 10);
  const sign = totalRounded < 0 ? -1 : 1;
  const absTotal = D(Math.abs(totalRounded));

  const weights = items.map((item, originalIndex) => {
    const w = D(item.weight || 0);
    if (w.isNegative()) {
      throw new Error(
        `Split weight for "${item.costCentreName}" cannot be negative.`,
      );
    }
    return { item, originalIndex, w };
  });

  const weightSum = weights.reduce((acc, x) => acc.plus(x.w), D(0));
  if (weightSum.lte(0)) {
    throw new Error("Total split weight must be greater than zero.");
  }

  const shares: Array<{
    item: SplitWeightItem;
    originalIndex: number;
    floorPaise: Decimal;
    remainder: Decimal;
    pct: string;
    allocatedAbs: Decimal;
  }> = weights.map(({ item, originalIndex, w }) => {
    const exactPaise = w.div(weightSum).times(absTotal);
    const floorPaise = exactPaise.floor();
    const remainder = exactPaise.minus(floorPaise);
    const pct = formatFixed(w.div(weightSum).times(100), 4);
    return {
      item,
      originalIndex,
      floorPaise,
      remainder,
      pct,
      allocatedAbs: floorPaise,
    };
  });

  const assignedAbs = shares.reduce((acc, s) => acc.plus(s.floorPaise), D(0));
  const remaining = parseInt(absTotal.minus(assignedAbs).toString(), 10);

  if (remaining > 0) {
    const ranked = [...shares].sort((a, b) => {
      const cmpRem = b.remainder.cmp(a.remainder);
      if (cmpRem !== 0) return cmpRem;
      const sortA = a.item.sortOrder ?? 0;
      const sortB = b.item.sortOrder ?? 0;
      if (sortA !== sortB) return sortA - sortB;
      const codeA = (a.item.code ?? a.item.costCentreName).toLowerCase();
      const codeB = (b.item.code ?? b.item.costCentreName).toLowerCase();
      const cmpCode = codeA.localeCompare(codeB);
      if (cmpCode !== 0) return cmpCode;
      return a.item.costCentreId.localeCompare(b.item.costCentreId);
    });

    for (let i = 0; i < remaining; i++) {
      ranked[i % ranked.length]!.allocatedAbs = ranked[
        i % ranked.length
      ]!.allocatedAbs.plus(1);
    }
  }

  return shares.map((s) => {
    const allocInt = parseInt(s.allocatedAbs.toString(), 10);
    const signedPaise = sign * allocInt;
    return {
      costCentreId: s.item.costCentreId,
      costCentreName: s.item.costCentreName,
      amountPaise: signedPaise,
      amount: paiseToMoney(signedPaise),
      sharePercent: s.pct,
    };
  });
}

export function splitEquallyPaise(
  totalPaise: number,
  centres: Array<Omit<SplitWeightItem, "weight">>,
): SplitPaiseResult[] {
  return splitAmountPaise(
    totalPaise,
    centres.map((c) => ({ ...c, weight: 1 })),
  );
}

export function splitByPercentPaise(
  totalPaise: number,
  rows: Array<Omit<SplitWeightItem, "weight"> & { percent: number | string }>,
): SplitPaiseResult[] {
  ensureMoneyDecimalConfig();
  if (rows.length === 0) return [];
  const pctSum = rows.reduce((acc, r) => acc.plus(D(r.percent || 0)), D(0));
  if (pctSum.minus(100).abs().gt(0.05)) {
    throw new Error(
      `Split percentages must total 100% (currently ${formatMoney(pctSum)}%).`,
    );
  }
  return splitAmountPaise(
    totalPaise,
    rows.map((r) => ({ ...r, weight: r.percent })),
  );
}
