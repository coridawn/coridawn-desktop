"use server";

import {
  createStockMasters,
  createStockValuation,
  type GodownRow,
  type ItemInput,
  type StockGroupRow,
  type StockItemRow,
  type UnitRow,
} from "@indisoftpro/services/stock";
import type { StockLevel } from "@indisoftpro/contracts";
import type { ItemMovementRow } from "@indisoftpro/services/stock";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const masters = createStockMasters();
const valuation = createStockValuation();

/** Everything the items screen needs, loaded in one round trip. */
export type MastersBundle = {
  items: StockItemRow[];
  units: UnitRow[];
  godowns: GodownRow[];
  groups: StockGroupRow[];
};

/** A delete that the books refuse, with the reason shown to the owner. */
export type DeleteOutcome = { blocked: boolean; reason?: string };

const asOutcome = (
  result: { blocked: true; reason: string } | { blocked: false },
): DeleteOutcome =>
  result.blocked
    ? { blocked: true, reason: result.reason }
    : { blocked: false };

export async function getMastersAction(
  search?: string,
): Promise<GateResult<MastersBundle>> {
  const gate = await readGate();
  return attempt(gate, "load your items", async (scope) => ({
    items: await masters.listItems(scope, search),
    units: await masters.listUnits(scope),
    godowns: await masters.listGodowns(scope),
    groups: await masters.listStockGroups(scope),
  }));
}

export async function saveItemAction(
  input: ItemInput,
  itemId?: string,
): Promise<GateResult<StockItemRow>> {
  const gate = await writeGate();
  return attempt(gate, "save that item", (scope) =>
    itemId
      ? masters.updateItem(scope, itemId, input)
      : masters.createItem(scope, input),
  );
}

export async function setItemActiveAction(
  itemId: string,
  isActive: boolean,
): Promise<GateResult<null>> {
  const gate = await writeGate();
  return attempt(gate, "change that item", async (scope) => {
    await masters.setItemActive(scope, itemId, isActive);
    return null;
  });
}

export async function deleteItemAction(
  itemId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  return attempt(gate, "delete that item", async (scope) =>
    asOutcome(await masters.deleteItem(scope, itemId)),
  );
}

export async function saveUnitAction(
  input: {
    name: string;
    symbol?: string | null;
    isSimple: boolean;
    decimalPlaces?: number;
    baseUnit?: string | null;
    additionalUnit?: string | null;
    conversion?: string | null;
  },
  unitId?: string,
): Promise<GateResult<UnitRow | null>> {
  const gate = await writeGate();
  return attempt(gate, "save that unit", async (scope) => {
    if (unitId) {
      await masters.updateUnit(scope, unitId, input);
      return null;
    }
    return masters.createUnit(scope, input);
  });
}

export async function deleteUnitAction(
  unitId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  return attempt(gate, "delete that unit", async (scope) =>
    asOutcome(await masters.deleteUnit(scope, unitId)),
  );
}

export async function saveGodownAction(input: {
  name: string;
  parentName?: string | null;
}): Promise<GateResult<GodownRow>> {
  const gate = await writeGate();
  return attempt(gate, "save that godown", (scope) =>
    masters.createGodown(scope, input),
  );
}

export async function deleteGodownAction(
  godownId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  return attempt(gate, "delete that godown", async (scope) =>
    asOutcome(await masters.deleteGodown(scope, godownId)),
  );
}

export async function saveStockGroupAction(input: {
  name: string;
  parentId?: string | null;
}): Promise<GateResult<StockGroupRow>> {
  const gate = await writeGate();
  return attempt(gate, "save that group", (scope) =>
    masters.createStockGroup(scope, input),
  );
}

export async function deleteStockGroupAction(
  groupId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  return attempt(gate, "delete that group", async (scope) =>
    asOutcome(await masters.deleteStockGroup(scope, groupId)),
  );
}

/** One item: its master, its level in every godown, and its movement history. */
export async function getItemViewAction(itemId: string): Promise<
  GateResult<{
    item: StockItemRow | null;
    levels: StockLevel[];
    movements: ItemMovementRow[];
  }>
> {
  const gate = await readGate();
  return attempt(gate, "load that item", async (scope) => ({
    item: await masters.getItem(scope, itemId),
    levels: await valuation.getLevels(scope, {
      splitByGodown: true,
      stockItemIds: [itemId],
    }),
    movements: await valuation.getItemMovements(scope, itemId),
  }));
}
