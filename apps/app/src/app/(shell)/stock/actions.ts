"use server";

import type { IsoDate, StockLevel } from "@indisoftpro/contracts";
import {
  createStockValuation,
  postStockCount,
  transferStock,
  type GodownRow,
  type NegativeStockPolicy,
  type StockConfig,
  type StockItemRow,
  type StockReconcile,
  type StockValueRow,
} from "@indisoftpro/services/stock";
import { createStockMasters } from "@indisoftpro/services/stock";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const valuation = createStockValuation();
const masters = createStockMasters();

export type StockView = {
  /** Levels at the view date, either folded per item or split per godown. */
  levels: StockLevel[];
  lowStock: StockValueRow[];
  reconcile: StockReconcile;
  config: StockConfig;
  godowns: GodownRow[];
  items: StockItemRow[];
  asOf: IsoDate;
};

export async function getStockViewAction(
  splitByGodown: boolean,
): Promise<GateResult<StockView>> {
  const gate = await readGate();
  return attempt(gate, "read your stock", async (scope) => {
    const asOf = scope.period.to;
    const [levels, lowStock, reconcile, config, godowns, items] =
      await Promise.all([
        valuation.getLevels(scope, { asOf, splitByGodown }),
        valuation.getLowStock(scope, { asOf }),
        valuation.reconcile(scope, { asOf }),
        valuation.getConfig(scope),
        masters.listGodowns(scope),
        masters.listItems(scope),
      ]);
    return { levels, lowStock, reconcile, config, godowns, items, asOf };
  });
}

export async function transferStockAction(input: {
  stockItemId: string;
  fromGodownId: string;
  toGodownId: string;
  quantity: string;
  date: IsoDate;
}): Promise<GateResult<{ movedValue: string }>> {
  const gate = await writeGate();
  return attempt(gate, "move that stock", async (scope) => {
    const item = await masters.getItem(scope, input.stockItemId);
    return transferStock(scope, {
      ...input,
      itemLabel: item?.name ?? "item",
    });
  });
}

export async function countStockAction(input: {
  stockItemId: string;
  godownId: string | null;
  countedQuantity: string;
  date: IsoDate;
}): Promise<
  GateResult<{ booked: string; difference: string; postedValue: string }>
> {
  const gate = await writeGate();
  return attempt(gate, "post that count", async (scope) => {
    const item = await masters.getItem(scope, input.stockItemId);
    return postStockCount(scope, {
      ...input,
      itemLabel: item?.name ?? "item",
    });
  });
}

export async function setNegativeStockAction(
  policy: NegativeStockPolicy,
): Promise<GateResult<StockConfig>> {
  const gate = await writeGate();
  return attempt(gate, "save that setting", (scope) =>
    valuation.setNegativeStockPolicy(scope, policy),
  );
}
