import Decimal from "decimal.js";
import type { Money } from "@indisoftpro/contracts";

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

export function moneyToPaise(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const d = new Decimal(value);
  return Math.round(d.times(100).toNumber());
}

export function paiseToMoney(paise: number): Money {
  return new Decimal(paise).div(100).toFixed(2) as Money;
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
  if (items.length === 0) return [];
  const totalRounded = Math.round(totalPaise);
  const sign = totalRounded < 0 ? -1 : 1;
  const absTotal = Math.abs(totalRounded);

  const weights = items.map((item, originalIndex) => {
    const w = new Decimal(item.weight || 0);
    if (w.isNegative()) {
      throw new Error(
        `Split weight for "${item.costCentreName}" cannot be negative.`,
      );
    }
    return { item, originalIndex, w };
  });

  const weightSum = weights.reduce((acc, x) => acc.plus(x.w), new Decimal(0));
  if (weightSum.lte(0)) {
    throw new Error("Total split weight must be greater than zero.");
  }

  const shares = weights.map(({ item, originalIndex, w }) => {
    const exactPaise = w.div(weightSum).times(absTotal);
    const floorPaise = exactPaise.floor().toNumber();
    const remainder = exactPaise.minus(floorPaise);
    const pct = w.div(weightSum).times(100).toFixed(4);
    return {
      item,
      originalIndex,
      floorPaise,
      remainder,
      pct,
      allocatedAbs: floorPaise,
    };
  });

  const assignedAbs = shares.reduce((acc, s) => acc + s.floorPaise, 0);
  const remaining = absTotal - assignedAbs;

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
      ranked[i % ranked.length]!.allocatedAbs += 1;
    }
  }

  return shares.map((s) => {
    const signedPaise = sign * s.allocatedAbs;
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
  rows: Array<
    Omit<SplitWeightItem, "weight"> & { percent: number | string }
  >,
): SplitPaiseResult[] {
  if (rows.length === 0) return [];
  const pctSum = rows.reduce(
    (acc, r) => acc.plus(new Decimal(r.percent || 0)),
    new Decimal(0),
  );
  if (pctSum.minus(100).abs().gt(0.05)) {
    throw new Error(
      `Split percentages must total 100% (currently ${pctSum.toFixed(2)}%).`,
    );
  }
  return splitAmountPaise(
    totalPaise,
    rows.map((r) => ({ ...r, weight: r.percent })),
  );
}
