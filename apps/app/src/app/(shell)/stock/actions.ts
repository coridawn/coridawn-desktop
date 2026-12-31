"use server";

import { revalidatePath } from "next/cache";
import type { IsoDate, StockLevel } from "@coridawn/contracts";
import {
  createStockValuation,
  postStockCount,
  transferStock,
  type BatchExpiryRow,
  type GodownRow,
  type NegativeStockPolicy,
  type StockConfig,
  type StockItemRow,
  type StockReconcile,
  type StockValueRow,
} from "@coridawn/services/stock";
import { createStockMasters } from "@coridawn/services/stock";
import { listGrns, listPurchaseOrders } from "@coridawn/services/procurement";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const valuation = createStockValuation();
const masters = createStockMasters();

function revalidateStockPaths() {
  revalidatePath("/", "layout");
  revalidatePath("/stock");
  revalidatePath("/items");
}

export type StockView = {
  /** Levels at the view date, either folded per item or split per godown. */
  levels: StockLevel[];
  /** Always includes per-godown breakdown rows for expandable sub-rows & instant By-Godown tab. */
  godownLevels?: StockLevel[];
  lowStock: StockValueRow[];
  reconcile: StockReconcile;
  config: StockConfig;
  godowns: GodownRow[];
  items: StockItemRow[];
  purchaseOrders?: Array<{ id: string; label: string }>;
  grns?: Array<{ id: string; label: string }>;
  asOf: IsoDate;
};

export async function getStockViewAction(
  splitByGodown: boolean,
  includeExcludedGodowns = false,
): Promise<GateResult<StockView>> {
  const gate = await readGate();
  return attempt(gate, "read your stock", async (scope) => {
    const asOf = scope.period.to;
    const [
      levels,
      splitLevels,
      lowStock,
      reconcile,
      config,
      godowns,
      items,
      pos,
      grns,
    ] = await Promise.all([
      valuation.getLevels(scope, {
        asOf,
        splitByGodown,
        includeExcludedGodowns,
      }),
      splitByGodown
        ? Promise.resolve<StockLevel[] | null>(null)
        : valuation.getLevels(scope, {
            asOf,
            splitByGodown: true,
            includeExcludedGodowns,
          }),
      valuation.getLowStock(scope, { asOf }),
      valuation.reconcile(scope, { asOf }),
      valuation.getConfig(scope),
      masters.listGodowns(scope),
      masters.listItems(scope),
      listPurchaseOrders(scope, { limit: 100 }),
      listGrns(scope, { limit: 100 }),
    ]);
    return {
      levels,
      godownLevels: splitLevels ?? levels,
      lowStock,
      reconcile,
      config,
      godowns,
      items,
      purchaseOrders: pos.map((p) => ({
        id: p.id,
        label: `${p.poNumber} · ${p.supplierName}`,
      })),
      grns: grns.map((g) => ({
        id: g.id,
        label: `${g.grnNumber} · ${g.supplierName}`,
      })),
      asOf,
    };
  });
}

export async function getBatchExpiryViewAction(): Promise<
  GateResult<{ rows: BatchExpiryRow[]; asOf: IsoDate }>
> {
  const gate = await readGate();
  return attempt(gate, "read batch expiry stock", async (scope) => {
    const asOf = scope.period.to;
    const rows = await valuation.listBatchExpirySummary(scope, { asOf });
    return { rows, asOf };
  });
}

export async function transferStockAction(input: {
  stockItemId: string;
  fromGodownId: string;
  toGodownId: string;
  quantity: string;
  date: IsoDate;
  purchaseOrderId?: string | null;
  grnId?: string | null;
  referenceNote?: string | null;
}): Promise<GateResult<{ movedValue: string }>> {
  const gate = await writeGate();
  const res = await attempt(gate, "move that stock", async (scope) => {
    const item = await masters.getItem(scope, input.stockItemId);
    return transferStock(scope, {
      ...input,
      itemLabel: item?.name ?? "item",
    });
  });
  if (res.ok) revalidateStockPaths();
  return res;
}

export async function countStockAction(input: {
  stockItemId: string;
  godownId: string | null;
  countedQuantity: string;
  date: IsoDate;
  purchaseOrderId?: string | null;
  grnId?: string | null;
  referenceNote?: string | null;
}): Promise<
  GateResult<{ booked: string; difference: string; postedValue: string }>
> {
  const gate = await writeGate();
  const res = await attempt(gate, "post that count", async (scope) => {
    const item = await masters.getItem(scope, input.stockItemId);
    return postStockCount(scope, {
      ...input,
      itemLabel: item?.name ?? "item",
    });
  });
  if (res.ok) revalidateStockPaths();
  return res;
}

export async function setNegativeStockAction(
  policy: NegativeStockPolicy,
): Promise<GateResult<StockConfig>> {
  const gate = await writeGate();
  const res = await attempt(gate, "save that setting", (scope) =>
    valuation.setNegativeStockPolicy(scope, policy),
  );
  if (res.ok) revalidateStockPaths();
  return res;
}
