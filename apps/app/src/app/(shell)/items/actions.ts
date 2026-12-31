"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import {
  extractPrimaryItemToken,
  recordAdaptationSignalBackground,
} from "@coridawn/services/ai";
import {
  createStockMasters,
  createStockValuation,
  suggestHsnAndTax,
  validateHsnCode,
  type BulkDeleteItemsResult,
  type CreateItemWithMissingMastersResult,
  type GodownRow,
  type ItemInput,
  type MissingMasterCreateInput,
  type StockCategoryRow,
  type StockGroupRow,
  type StockItemRow,
  type UnitRow,
  type HsnContextHints,
  type HsnSuggestion,
} from "@coridawn/services/stock";
import {
  getCpcSettings,
  listCostCentres,
  listProfitCentres,
  type CostCentreRow,
  type ProfitCentreRow,
} from "@coridawn/services/cpc";
import { TDS_TCS_RULES } from "@coridawn/tax";
import type { GodownType } from "@coridawn/contracts";
import { listGrns, listPurchaseOrders } from "@coridawn/services/procurement";
import type { StockLevel } from "@coridawn/contracts";
import type {
  BatchExpiryRow,
  GodownOpeningBalanceRow,
  ItemMovementRow,
} from "@coridawn/services/stock";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const masters = createStockMasters();
const valuation = createStockValuation();

function revalidateInventoryPaths() {
  revalidatePath("/", "layout");
  revalidatePath("/items");
  revalidatePath("/stock");
  revalidatePath("/inventory/groups");
  revalidatePath("/inventory/categories");
  revalidatePath("/inventory/godowns");
  revalidatePath("/inventory/units");
}

export type BranchOption = {
  id: string;
  name: string;
  kind: "container_godown" | "branch_gstin";
  branchGstin: string | null;
  stateCode: string | null;
};

/** Everything the items screen needs, loaded in one round trip. */
export type MastersBundle = {
  items: StockItemRow[];
  units: UnitRow[];
  godowns: GodownRow[];
  branches?: BranchOption[];
  groups: StockGroupRow[];
  categories: StockCategoryRow[];
  suppliers: Array<{ id: string; name: string }>;
  ledgers: {
    income: Array<{ id: string; name: string; code: string | null }>;
    expense: Array<{ id: string; name: string; code: string | null }>;
    asset: Array<{ id: string; name: string; code: string | null }>;
  };
  salespersons: Array<{ id: string; name: string }>;
  cpc?: {
    enabled: boolean;
    costCentres: CostCentreRow[];
    profitCentres: ProfitCentreRow[];
  };
  tdsSections?: Array<{ code: string; label: string }>;
  purchaseOrders?: Array<{ id: string; name: string }>;
  grns?: Array<{ id: string; name: string }>;
  booksBeginDate?: string;
  viewPreference?: { mode: string; activeViews: string[] } | null;
  draft?: string | null;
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
  draftKey?: string,
): Promise<GateResult<MastersBundle>> {
  const gate = await readGate();
  return attempt(gate, "load your items", async (scope) => {
    const [
      items,
      units,
      godowns,
      branches,
      groups,
      categories,
      suppliers,
      incomeLedgers,
      expenseLedgers,
      assetLedgers,
      salespersons,
      viewPreference,
      draft,
      poList,
      grnList,
      cpcSettings,
      costCentres,
      profitCentres,
    ] = await Promise.all([
      masters.listItems(scope, search),
      masters.listUnits(scope),
      masters.listGodowns(scope),
      masters.listBranches(scope),
      masters.listStockGroups(scope),
      masters.listStockCategories(scope),
      masters.listSuppliers(scope),
      masters.listAccountsByNature(scope, "income"),
      masters.listAccountsByNature(scope, "expense"),
      masters.listAccountsByNature(scope, "asset"),
      masters.listSalespersons(scope),
      masters.getViewPreference(scope),
      draftKey ? masters.getDraft(scope, draftKey) : Promise.resolve(null),
      listPurchaseOrders(scope, { limit: 100 }),
      listGrns(scope, { limit: 100 }),
      getCpcSettings(scope),
      listCostCentres(scope),
      listProfitCentres(scope),
    ]);

    return {
      items,
      units,
      godowns,
      branches,
      groups,
      categories,
      suppliers,
      ledgers: {
        income: incomeLedgers,
        expense: expenseLedgers,
        asset: assetLedgers,
      },
      salespersons,
      cpc: {
        enabled: cpcSettings.effectiveEnabled,
        costCentres,
        profitCentres,
      },
      tdsSections: TDS_TCS_RULES.filter(
        (r) => r.kind === "tds" && !r.isRepealed,
      ).map((r) => ({ code: r.code, label: r.label })),
      purchaseOrders: poList.map((p) => ({
        id: p.id,
        name: `${p.poNumber} · ${p.supplierName}`,
      })),
      grns: grnList.map((g) => ({
        id: g.id,
        name: `${g.grnNumber} · ${g.supplierName}`,
      })),
      booksBeginDate: scope.period.from,
      viewPreference,
      draft,
    };
  });
}

export async function saveItemAction(
  input: ItemInput,
  itemId?: string,
): Promise<GateResult<StockItemRow>> {
  const gate = await writeGate();
  const res = await attempt(gate, "save that item", (scope, tenant) => {
    const withAck: ItemInput = {
      ...input,
      enforceSoftAck: true,
      userRole: tenant.role,
    };
    return itemId
      ? masters.updateItem(scope, itemId, withAck)
      : masters.createItem(scope, withAck);
  });
  if (res.ok && gate.ok) {
    revalidateInventoryPaths();
    const token = extractPrimaryItemToken(res.data.name);
    if (res.data.hsnSac) {
      recordAdaptationSignalBackground(gate.scope, {
        signalKind: "item_pattern",
        subjectKey: `item_token:${token}`,
        featureKey: "hsnSac",
        candidateValue: res.data.hsnSac,
        candidateLabel: `${res.data.name} -> HSN ${res.data.hsnSac}`,
        outcome: "observed",
      });
    }
    if (res.data.gstRate !== null && res.data.gstRate !== undefined) {
      recordAdaptationSignalBackground(gate.scope, {
        signalKind: "item_pattern",
        subjectKey: `item_token:${token}`,
        featureKey: "gstRate",
        candidateValue: String(Number(res.data.gstRate)),
        candidateLabel: `${res.data.name} -> ${Number(res.data.gstRate)}% GST`,
        outcome: "observed",
      });
    }
  }
  return res;
}

export async function saveItemWithMissingMastersAction(params: {
  item: ItemInput;
  missingMasters: MissingMasterCreateInput[];
}): Promise<GateResult<CreateItemWithMissingMastersResult>> {
  const gate = await writeGate();
  const res = await attempt(gate, "save item and missing masters", (scope) =>
    masters.createItemWithMissingMasters(scope, {
      ...params,
      item: { ...params.item, enforceSoftAck: true },
    }),
  );
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function setItemActiveAction(
  itemId: string,
  isActive: boolean,
): Promise<GateResult<null>> {
  const gate = await writeGate();
  const res = await attempt(gate, "change that item", async (scope) => {
    await masters.setItemActive(scope, itemId, isActive);
    return null;
  });
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function bulkUpdateHsnGstAction(input: {
  itemIds: string[];
  hsnSac?: string | null;
  gstRate?: string | null;
}): Promise<GateResult<{ updatedCount: number }>> {
  const gate = await writeGate();
  const res = await attempt(
    gate,
    "update HSN and GST for selected items",
    async (scope) => {
      const updatedCount = await masters.bulkUpdateHsnGst(scope, input);
      return { updatedCount };
    },
  );
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function deleteItemAction(
  itemId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  const res = await attempt(gate, "delete that item", async (scope) =>
    asOutcome(await masters.deleteItem(scope, itemId)),
  );
  if (res.ok && !res.data.blocked) revalidateInventoryPaths();
  return res;
}

export async function bulkDeleteItemsAction(
  itemIds: string[],
): Promise<GateResult<BulkDeleteItemsResult>> {
  const gate = await writeGate();
  const uniqueIds = Array.from(
    new Set(itemIds.map((id) => id.trim()).filter(Boolean)),
  );
  const res = await attempt(gate, "delete selected items", (scope) =>
    masters.bulkDeleteItems(scope, uniqueIds),
  );
  if (res.ok && res.data.deletedIds.length > 0) {
    revalidateInventoryPaths();
  }
  return res;
}

export async function saveUnitAction(
  input: {
    name: string;
    symbol?: string | null;
    uqc?: string | null;
    isSimple: boolean;
    decimalPlaces?: number;
    baseUnitId?: string | null;
    secondaryUnitId?: string | null;
    baseUnit?: string | null;
    additionalUnit?: string | null;
    conversion?: string | null;
    isActive?: boolean;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  },
  unitId?: string,
): Promise<GateResult<UnitRow | null>> {
  const gate = await writeGate();
  const withAck = { ...input, enforceSoftAck: true };
  const res = await attempt(gate, "save that unit", async (scope) => {
    if (unitId) {
      await masters.updateUnit(scope, unitId, withAck);
      return null;
    }
    return masters.createUnit(scope, withAck);
  });
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function deleteUnitAction(
  unitId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  const res = await attempt(gate, "delete that unit", async (scope) =>
    asOutcome(await masters.deleteUnit(scope, unitId)),
  );
  if (res.ok && !res.data.blocked) revalidateInventoryPaths();
  return res;
}

export async function saveGodownAction(
  input: {
    name: string;
    parentId?: string | null;
    parentName?: string | null;
    alias?: string | null;
    code?: string | null;
    isDefault?: boolean;
    isPrimary?: boolean;
    godownType?: GodownType;
    allowDirectStock?: boolean;
    includeInStockReports?: boolean;
    includeInAvailableStock?: boolean;
    rollupToParentReports?: boolean;
    branchGstinId?: string | null;
    branchGstin?: string | null;
    address?: string | null;
    city?: string | null;
    stateCode?: string | null;
    pincode?: string | null;
    placeId?: string | null;
    latitude?: string | null;
    longitude?: string | null;
    geoRefreshedAt?: string | null;
    managerName?: string | null;
    contactPhone?: string | null;
    isActive?: boolean;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  },
  godownId?: string,
): Promise<GateResult<GodownRow>> {
  const gate = await writeGate();
  const withAck = { ...input, enforceSoftAck: true };
  const res = await attempt(gate, "save that godown", (scope) =>
    godownId
      ? masters.updateGodown(scope, godownId, withAck)
      : masters.createGodown(scope, withAck),
  );
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function deleteGodownAction(
  godownId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  const res = await attempt(gate, "delete that godown", async (scope) =>
    asOutcome(await masters.deleteGodown(scope, godownId)),
  );
  if (res.ok && !res.data.blocked) revalidateInventoryPaths();
  return res;
}

export async function saveStockGroupAction(
  input: {
    name: string;
    parentId?: string | null;
    alias?: string | null;
    shouldQuantitiesBeAdded?: boolean;
    defaultHsnSac?: string | null;
    defaultGstTaxability?: string | null;
    defaultGstRate?: string | null;
    defaultValuationMethod?: string | null;
    isActive?: boolean;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    defaultGodownId?: string | null;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  },
  groupId?: string,
): Promise<GateResult<StockGroupRow>> {
  const gate = await writeGate();
  const withAck = { ...input, enforceSoftAck: true };
  const res = await attempt(gate, "save that group", (scope) =>
    groupId
      ? masters.updateStockGroup(scope, groupId, withAck)
      : masters.createStockGroup(scope, withAck),
  );
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function deleteStockGroupAction(
  groupId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  const res = await attempt(gate, "delete that group", async (scope) =>
    asOutcome(await masters.deleteStockGroup(scope, groupId)),
  );
  if (res.ok && !res.data.blocked) revalidateInventoryPaths();
  return res;
}

export async function saveStockCategoryAction(
  input: {
    name: string;
    parentId?: string | null;
    parentName?: string | null;
    alias?: string | null;
    description?: string | null;
    isActive?: boolean;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  },
  categoryId?: string,
): Promise<GateResult<StockCategoryRow>> {
  const gate = await writeGate();
  const withAck = { ...input, enforceSoftAck: true };
  const res = await attempt(gate, "save that category", (scope) =>
    categoryId
      ? masters.updateStockCategory(scope, categoryId, withAck)
      : masters.createStockCategory(scope, withAck),
  );
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function deleteStockCategoryAction(
  categoryId: string,
): Promise<GateResult<DeleteOutcome>> {
  const gate = await writeGate();
  const res = await attempt(gate, "delete that category", async (scope) =>
    asOutcome(await masters.deleteStockCategory(scope, categoryId)),
  );
  if (res.ok && !res.data.blocked) revalidateInventoryPaths();
  return res;
}

/** One item: its master, opening distribution, batch/expiry rows, levels, and movements. */
export async function getItemViewAction(itemId: string): Promise<
  GateResult<{
    item: StockItemRow | null;
    openingBalances: GodownOpeningBalanceRow[];
    batches: BatchExpiryRow[];
    levels: StockLevel[];
    movements: ItemMovementRow[];
  }>
> {
  const gate = await readGate();
  return attempt(gate, "load that item", async (scope) => {
    const [item, openingBalances, batches, levels, movements] =
      await Promise.all([
        masters.getItem(scope, itemId),
        masters.getItemOpeningBalances(scope, itemId),
        valuation.listBatchExpirySummary(scope, { stockItemId: itemId }),
        valuation.getLevels(scope, {
          splitByGodown: true,
          stockItemIds: [itemId],
        }),
        valuation.getItemMovements(scope, itemId),
      ]);
    return {
      item,
      openingBalances,
      batches,
      levels,
      movements,
    };
  });
}

export async function updateItemReorderPolicyAction(
  itemId: string,
  input: {
    reorderLevel?: string | null;
    reorderMinOrderQty?: string | null;
    reorderMaxOrderQty?: string | null;
  },
): Promise<GateResult<StockItemRow>> {
  const gate = await writeGate();
  const res = await attempt(gate, "update reorder policy", (scope) =>
    masters.updateItemReorderPolicy(scope, itemId, input),
  );
  if (res.ok) {
    revalidateInventoryPaths();
    revalidatePath(`/items/${itemId}`);
  }
  return res;
}

export async function suggestHsnAction(
  title: string,
  description?: string,
  hints?: HsnContextHints,
): Promise<GateResult<{ suggestions: HsnSuggestion[]; cached: boolean }>> {
  const gate = await readGate();
  return attempt(gate, "suggest tax codes", async (scope) =>
    suggestHsnAndTax(scope, title, description, hints),
  );
}

export async function validateHsnCodeAction(
  code: string,
): Promise<GateResult<boolean>> {
  const gate = await readGate();
  return attempt(gate, "verify tax code", async () => validateHsnCode(code));
}

export async function saveDraftAction(
  draftKey: string,
  payload: string,
): Promise<GateResult<null>> {
  const gate = await writeGate();
  return attempt(gate, "save item draft", async (scope) => {
    await masters.saveDraft(scope, draftKey, payload);
    return null;
  });
}

export async function loadDraftAction(
  draftKey: string,
): Promise<GateResult<string | null>> {
  const gate = await readGate();
  return attempt(gate, "load item draft", (scope) =>
    masters.getDraft(scope, draftKey),
  );
}

export async function clearDraftAction(
  draftKey: string,
): Promise<GateResult<null>> {
  const gate = await writeGate();
  return attempt(gate, "clear item draft", async (scope) => {
    await masters.clearDraft(scope, draftKey);
    return null;
  });
}

export async function saveViewPreferenceAction(
  mode: "standard" | "advanced",
  activeViews: string[],
): Promise<GateResult<null>> {
  const gate = await writeGate();
  return attempt(gate, "save view preferences", async (scope) => {
    await masters.saveViewPreference(scope, mode, activeViews);
    return null;
  });
}

export async function duplicateItemAction(
  itemId: string,
): Promise<GateResult<StockItemRow>> {
  const gate = await writeGate();
  const res = await attempt(gate, "duplicate that item", async (scope) => {
    const original = await masters.getItem(scope, itemId);
    if (!original) throw new Error("Original item not found");
    const duplicateInput: ItemInput = {
      name: `${original.name} (Copy)`,
      sku: null,
      alias: original.alias ? `${original.alias}-copy` : null,
      description: original.description,
      stockGroupId: original.stockGroupId,
      stockCategoryId: original.stockCategoryId,
      defaultGodownId: original.defaultGodownId,
      unitId: original.unitId,
      altUnit: original.altUnit,
      alternateUnitId: original.alternateUnitId,
      altConversion: original.altConversion,
      hsnSac: original.hsnSac,
      hsnDescription: original.hsnDescription,
      taxCalculationType: original.taxCalculationType,
      gstRate: original.gstRate,
      gstSupplyType: original.gstSupplyType,
      sellingPrice: original.sellingPrice,
      buyingPrice: original.buyingPrice,
      mrp: original.mrp,
      reorderLevel: original.reorderLevel,
      reorderQty: original.reorderQty,
      minStockLevel: original.minStockLevel,
      maxStockLevel: original.maxStockLevel,
      minimumOrderQty: original.minimumOrderQty,
      reorderMinOrderQty: original.reorderMinOrderQty,
      reorderMaxOrderQty: original.reorderMaxOrderQty,
      openingQuantity: "0.0000",
      openingRate: original.buyingPrice || "0.00",
      taxInclusive: original.taxInclusive,
      isTaxInclusivePurchase: original.isTaxInclusivePurchase,
      isNonGst: original.isNonGst,
      isNilRated: original.isNilRated,
      isExempt: original.isExempt,
      taxability: original.taxability,
      reverseCharge: original.reverseCharge,
      itcEligibility: original.itcEligibility,
      cessRate: original.cessRate,
      cessPerUnitPaise: original.cessPerUnitPaise,
      taxEffectiveFrom: original.taxEffectiveFrom,
      taxSlabs: original.taxSlabs?.map((s) => ({
        minRatePaise: s.minRatePaise,
        maxRatePaise: s.maxRatePaise,
        gstRate: s.gstRate,
        cessRate: s.cessRate,
        effectiveFrom: s.effectiveFrom,
      })),
      status: "draft",
      itemType: original.itemType,
      vendor: original.vendor,
      preferredSupplierId: original.preferredSupplierId,
      supplierPartNumber: original.supplierPartNumber,
      salespersonId: original.salespersonId,
      salesGroupId: original.salesGroupId,
      purchasingGroupId: original.purchasingGroupId,
      invoiceTemplate: original.invoiceTemplate,
      tags: original.tags,
      media: original.media,
      attachments: original.attachments,
      barcode: null,
      mpn: original.mpn,
      brand: original.brand,
      countryOfOrigin: original.countryOfOrigin,
      valuationMethod: original.valuationMethod,
      incomeAccountId: original.incomeAccountId,
      expenseAccountId: original.expenseAccountId,
      assetAccountId: original.assetAccountId,
      cogsAccountId: original.cogsAccountId,
      defaultTdsSection: original.defaultTdsSection,
      defaultCostCentreId: original.defaultCostCentreId,
      defaultProfitCentreId: original.defaultProfitCentreId,
      allowNegativeStock: original.allowNegativeStock,
      sellOutOfStock: original.sellOutOfStock,
      isBatchWise: original.isBatchWise,
      trackExpiry: original.trackExpiry,
      shelfLifeDays: original.shelfLifeDays,
      expiryAlertDays: original.expiryAlertDays,
      isSerialWise: original.isSerialWise,
      minSalesQty: original.minSalesQty,
      maxSalesQty: original.maxSalesQty,
      salesDescription: original.salesDescription,
      purchaseDescription: original.purchaseDescription,
      leadTimeDays: original.leadTimeDays,
      defaultSalesUnit: original.defaultSalesUnit,
      defaultPurchaseUnit: original.defaultPurchaseUnit,
      defaultSalesUnitId: original.defaultSalesUnitId ?? null,
      defaultPurchaseUnitId: original.defaultPurchaseUnitId ?? null,
      unitConversions: original.unitConversions?.map((c) => ({
        altUnitId: c.altUnitId,
        factor: c.factor,
        role: c.role ?? "both",
        sortOrder: c.sortOrder,
      })),
      customFields: original.customFields,
      notes: original.notes,
      variants: original.variants?.map((v) => ({ ...v, id: undefined })),
      bomComponents: original.bomComponents?.map((b) => ({
        ...b,
        id: undefined,
      })),
      suppliers: original.suppliers?.map((s) => ({ ...s, id: undefined })),
    };
    return masters.createItem(scope, duplicateInput);
  });
  if (res.ok) revalidateInventoryPaths();
  return res;
}

export async function getGodownStockSummaryAction(): Promise<
  GateResult<Record<string, { qty: string; value: string }>>
> {
  const gate = await readGate();
  return attempt(gate, "read godown stock summary", async (scope) => {
    const levels = await valuation.getLevels(scope, {
      asOf: scope.period.to,
      splitByGodown: true,
      includeExcludedGodowns: true,
    });
    const map = new Map<string, { qty: Decimal; value: Decimal }>();
    for (const row of levels) {
      if (!row.godownId) continue;
      const existing = map.get(row.godownId) ?? {
        qty: new Decimal(0),
        value: new Decimal(0),
      };
      existing.qty = existing.qty.plus(row.quantity || "0");
      existing.value = existing.value.plus(row.value || "0");
      map.set(row.godownId, existing);
    }
    const out: Record<string, { qty: string; value: string }> = {};
    for (const [id, v] of map) {
      out[id] = {
        qty: v.qty.toFixed(4),
        value: v.value.toFixed(2),
      };
    }
    return out;
  });
}

export async function getPartyDefaultOptionsAction(): Promise<
  GateResult<{
    godowns: Array<{ id: string; name: string }>;
    branches: BranchOption[];
    expenseLedgers: Array<{ id: string; name: string; code: string | null }>;
    salespersons: Array<{ id: string; name: string }>;
  }>
> {
  const gate = await readGate();
  return attempt(gate, "load party default options", async (scope) => {
    const [godowns, branches, expenseLedgers, salespersons] = await Promise.all(
      [
        masters.listGodowns(scope),
        masters.listBranches(scope),
        masters.listAccountsByNature(scope, "expense"),
        masters.listSalespersons(scope),
      ],
    );
    return {
      godowns: godowns
        .filter((g) => g.isActive && g.allowDirectStock)
        .map((g) => ({ id: g.id, name: g.name })),
      branches,
      expenseLedgers,
      salespersons,
    };
  });
}

export async function patchQuickItemControllingAction(
  itemId: string,
  input: {
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    cogsAccountId?: string | null;
    defaultTdsSection?: string | null;
    itcEligibility?: string | null;
  },
): Promise<GateResult<StockItemRow>> {
  const gate = await writeGate();
  const res = await attempt(
    gate,
    "update item controlling defaults",
    async (scope) => {
      const existing = await masters.getItem(scope, itemId);
      if (!existing) throw new Error("Item not found.");
      return masters.updateItem(scope, itemId, {
        name: existing.name,
        defaultCostCentreId: input.defaultCostCentreId,
        defaultProfitCentreId: input.defaultProfitCentreId,
        cogsAccountId: input.cogsAccountId,
        defaultTdsSection: input.defaultTdsSection,
        itcEligibility: input.itcEligibility ?? undefined,
      });
    },
  );
  if (res.ok) revalidateInventoryPaths();
  return res;
}
