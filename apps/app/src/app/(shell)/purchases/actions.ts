"use server";

import { revalidatePath } from "next/cache";
import type { IsoDate } from "@coridawn/contracts";
import {
  actOnPoApproval,
  approvePurchaseOrder,
  closeOrCancelPurchaseOrder,
  createGrn,
  createPurchaseOrder,
  evaluateThreeWayMatch,
  getGrn,
  getPoApprovalState,
  getPoReleaseStrategy,
  getProcurementSettings,
  getPurchaseOrder,
  listBillableProcurementSources,
  listGrns,
  listPurchaseOrders,
  listReceivablePurchaseOrderSources,
  savePoReleaseStrategy,
  submitPoForApproval,
  updateProcurementSettings,
  updatePurchaseOrder,
  cancelGrn,
  type BillableProcurementSource,
  type CreateGrnInput,
  type CreatePurchaseOrderInput,
  type GrnDetail,
  type GrnSummary,
  type PoApprovalState,
  type PoReleaseStrategyConfig,
  type ProcurementSettings,
  type PurchaseOrderDetail,
  type PurchaseOrderSummary,
  type ReleaseStrategySlab,
  type ThreeWayMatchEvaluation,
  type ThreeWayMatchLineInput,
} from "@coridawn/services/procurement";
import { createStockMasters } from "@coridawn/services/stock";
import type { UnitConversionInputRow } from "@coridawn/services/inventory/unit-conversion";
import {
  createTransactionService,
  type FlowAccount,
} from "@coridawn/services/transactions";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const stockMasters = createStockMasters();
const txService = createTransactionService();

function revalidateProcurementPaths() {
  revalidatePath("/", "layout");
  revalidatePath("/purchases/orders");
  revalidatePath("/purchases/grn");
  revalidatePath("/purchases/bills");
}

export type ProcurementMastersBundle = {
  companyStateCode: string | null;
  multiGodownEnabled?: boolean;
  suppliers: Array<{
    id: string;
    name: string;
    gstin: string | null;
    stateCode: string | null;
    creditPeriodDays: number | null;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    groupDefaultCostCentreId?: string | null;
    groupDefaultProfitCentreId?: string | null;
  }>;
  stockItems: Array<{
    id: string;
    name: string;
    unitId?: string | null;
    unitSymbol: string | null;
    unitName?: string | null;
    defaultPurchaseUnitId?: string | null;
    defaultPurchaseUnit?: string | null;
    defaultSalesUnitId?: string | null;
    defaultSalesUnit?: string | null;
    unitConversions?: UnitConversionInputRow[];
    hsnSac: string | null;
    gstRate: string | null;
    buyingPrice: string | null;
    sellingPrice?: string | null;
    openingRate?: string | null;
    mrp?: string | null;
    currentStock?: string | null;
    expenseAccountId?: string | null;
    incomeAccountId?: string | null;
    itemType: string | null;
    isBatchWise: boolean;
    isSerialWise: boolean;
    trackExpiry: boolean;
    shelfLifeDays: number | null;
    defaultGodownId: string | null;
    stockGroupId?: string | null;
    stockGroupName?: string | null;
    stockCategoryId?: string | null;
    stockCategoryName?: string | null;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    resolvedGroupCostCentreId?: string | null;
    resolvedGroupCostCentreName?: string | null;
    resolvedGroupProfitCentreId?: string | null;
    resolvedGroupProfitCentreName?: string | null;
    isActive?: boolean;
  }>;
  godowns: Array<{
    id: string;
    name: string;
    allowDirectStock: boolean;
    isActive: boolean;
    isDefault?: boolean;
    parentId: string | null;
    hierarchyPath: string | null;
    stateCode?: string | null;
    city?: string | null;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
  }>;
  settings: ProcurementSettings;
};

export async function getProcurementMastersAction(): Promise<
  GateResult<ProcurementMastersBundle>
> {
  const gate = await readGate();
  return attempt(gate, "load procurement masters", async (scope, tenant) => {
    const [accounts, items, godowns, settings] = await Promise.all([
      txService.listAccounts(scope),
      stockMasters.listItems(scope),
      stockMasters.listGodowns(scope),
      getProcurementSettings(scope),
    ]);
    const suppliers = accounts
      .filter((a: FlowAccount) => a.isParty && a.partyType === "creditor")
      .map((a) => ({
        id: a.id,
        name: a.name,
        gstin: a.gstin,
        stateCode: a.stateCode,
        creditPeriodDays: a.creditPeriodDays,
        defaultCostCentreId: a.defaultCostCentreId ?? null,
        defaultProfitCentreId: a.defaultProfitCentreId ?? null,
        groupDefaultCostCentreId: a.groupDefaultCostCentreId ?? null,
        groupDefaultProfitCentreId: a.groupDefaultProfitCentreId ?? null,
      }));
    return {
      companyStateCode: tenant.stateCode ?? null,
      multiGodownEnabled: tenant.multiGodownEnabled,
      suppliers,
      stockItems: items.map((i) => ({
        id: i.id,
        name: i.name,
        unitId: i.unitId ?? null,
        unitSymbol: i.unitSymbol ?? i.baseUnit,
        unitName: i.unitName ?? null,
        defaultPurchaseUnitId: i.defaultPurchaseUnitId ?? null,
        defaultPurchaseUnit: i.defaultPurchaseUnit ?? null,
        defaultSalesUnitId: i.defaultSalesUnitId ?? null,
        defaultSalesUnit: i.defaultSalesUnit ?? null,
        unitConversions: i.unitConversions ?? [],
        hsnSac: i.hsnSac,
        gstRate: i.gstRate ?? "0.00",
        buyingPrice: i.buyingPrice,
        sellingPrice: i.sellingPrice ?? null,
        openingRate: i.openingRate ?? null,
        mrp: i.mrp ?? null,
        currentStock: i.currentStock ?? null,
        expenseAccountId: i.expenseAccountId ?? null,
        incomeAccountId: i.incomeAccountId ?? null,
        itemType: i.itemType ?? "stock",
        isBatchWise: Boolean(i.isBatchWise),
        isSerialWise: Boolean(i.isSerialWise),
        trackExpiry: Boolean(i.trackExpiry),
        shelfLifeDays: i.shelfLifeDays ?? null,
        defaultGodownId: i.defaultGodownId ?? null,
        stockGroupId: i.stockGroupId ?? null,
        stockGroupName: i.stockGroupName ?? null,
        stockCategoryId: i.stockCategoryId ?? null,
        stockCategoryName: i.stockCategoryName ?? null,
        defaultCostCentreId: i.defaultCostCentreId ?? null,
        defaultProfitCentreId: i.defaultProfitCentreId ?? null,
        resolvedGroupCostCentreId: i.resolvedGroupCostCentreId ?? null,
        resolvedGroupCostCentreName: i.resolvedGroupCostCentreName ?? null,
        resolvedGroupProfitCentreId: i.resolvedGroupProfitCentreId ?? null,
        resolvedGroupProfitCentreName: i.resolvedGroupProfitCentreName ?? null,
        isActive: i.isActive !== false,
      })),
      godowns: godowns.map((g) => ({
        id: g.id,
        name: g.name,
        allowDirectStock: g.allowDirectStock !== false,
        isActive: g.isActive !== false,
        isDefault: Boolean(g.isDefault),
        parentId: g.parentId ?? null,
        hierarchyPath: g.hierarchyPath ?? g.fullPath ?? null,
        stateCode: g.stateCode ?? null,
        city: g.city ?? null,
        defaultCostCentreId: g.defaultCostCentreId ?? null,
        defaultProfitCentreId: g.defaultProfitCentreId ?? null,
      })),
      settings,
    };
  });
}

export async function listPurchaseOrdersAction(options?: {
  status?: string;
  supplierAccountId?: string;
}): Promise<GateResult<PurchaseOrderSummary[]>> {
  const gate = await readGate();
  return attempt(gate, "load purchase orders", (scope) =>
    listPurchaseOrders(scope, options),
  );
}

export async function getPurchaseOrderAction(
  poId: string,
): Promise<GateResult<PurchaseOrderDetail | null>> {
  const gate = await readGate();
  return attempt(gate, "load purchase order", (scope) =>
    getPurchaseOrder(scope, poId),
  );
}

export async function savePurchaseOrderAction(
  input: CreatePurchaseOrderInput,
  poId?: string,
): Promise<GateResult<PurchaseOrderDetail>> {
  const gate = await writeGate();
  const res = await attempt(gate, "save purchase order", (scope) =>
    poId
      ? updatePurchaseOrder(scope, poId, input)
      : createPurchaseOrder(scope, input),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function approvePurchaseOrderAction(
  poId: string,
): Promise<GateResult<PurchaseOrderDetail>> {
  const gate = await writeGate();
  const res = await attempt(gate, "approve purchase order", (scope) =>
    approvePurchaseOrder(scope, poId),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function closeOrCancelPurchaseOrderAction(
  poId: string,
  action: "close" | "cancel",
  reason?: string,
): Promise<GateResult<PurchaseOrderDetail>> {
  const gate = await writeGate();
  const res = await attempt(gate, `${action} purchase order`, (scope) =>
    closeOrCancelPurchaseOrder(scope, poId, action, reason),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function listGrnsAction(options?: {
  status?: string;
  supplierAccountId?: string;
  purchaseOrderId?: string;
}): Promise<GateResult<GrnSummary[]>> {
  const gate = await readGate();
  return attempt(gate, "load goods receipt notes", (scope) =>
    listGrns(scope, options),
  );
}

export async function getGrnAction(
  grnId: string,
): Promise<GateResult<GrnDetail | null>> {
  const gate = await readGate();
  return attempt(gate, "load goods receipt note", (scope) =>
    getGrn(scope, grnId),
  );
}

export async function createGrnAction(
  input: CreateGrnInput,
): Promise<GateResult<GrnDetail>> {
  const gate = await writeGate();
  const res = await attempt(gate, "record goods receipt note", (scope) =>
    createGrn(scope, input),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function cancelGrnAction(
  grnId: string,
  reason: string,
): Promise<GateResult<GrnDetail>> {
  const gate = await writeGate();
  const res = await attempt(gate, "cancel goods receipt note", (scope) =>
    cancelGrn(scope, grnId, reason),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function listBillableProcurementSourcesAction(
  supplierAccountId?: string,
): Promise<GateResult<BillableProcurementSource[]>> {
  const gate = await readGate();
  return attempt(gate, "load POs and GRNs for billing", (scope) =>
    listBillableProcurementSources(scope, supplierAccountId),
  );
}

export async function listReceivablePurchaseOrderSourcesAction(
  supplierAccountId?: string,
): Promise<GateResult<BillableProcurementSource[]>> {
  const gate = await readGate();
  return attempt(gate, "load open purchase orders for receipt", (scope) =>
    listReceivablePurchaseOrderSources(scope, supplierAccountId),
  );
}

export async function evaluateThreeWayMatchAction(
  lines: ThreeWayMatchLineInput[],
): Promise<GateResult<ThreeWayMatchEvaluation>> {
  const gate = await readGate();
  return attempt(gate, "check 3-way match", (scope) =>
    evaluateThreeWayMatch(scope, lines),
  );
}

export async function getProcurementSettingsAction(): Promise<
  GateResult<ProcurementSettings>
> {
  const gate = await readGate();
  return attempt(gate, "load procurement settings", (scope) =>
    getProcurementSettings(scope),
  );
}

export async function updateProcurementSettingsAction(
  input: Partial<ProcurementSettings>,
): Promise<GateResult<ProcurementSettings>> {
  const gate = await writeGate();
  const res = await attempt(gate, "save procurement settings", (scope) =>
    updateProcurementSettings(scope, input),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function getPoReleaseStrategyAction(): Promise<
  GateResult<PoReleaseStrategyConfig>
> {
  const gate = await readGate();
  return attempt(gate, "load PO release strategy", (scope) =>
    getPoReleaseStrategy(scope),
  );
}

export async function savePoReleaseStrategyAction(input: {
  name?: string;
  isActive: boolean;
  allowSelfApproval: boolean;
  slabs: ReleaseStrategySlab[];
}): Promise<GateResult<PoReleaseStrategyConfig>> {
  const gate = await writeGate();
  const res = await attempt(gate, "save PO release strategy", (scope) =>
    savePoReleaseStrategy(scope, input),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function submitPoForApprovalAction(
  poId: string,
): Promise<GateResult<PoApprovalState>> {
  const gate = await writeGate();
  const res = await attempt(gate, "submit PO for approval", (scope) =>
    submitPoForApproval(scope, poId),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function actOnPoApprovalAction(
  poId: string,
  input: {
    action: "approve" | "return" | "cancel";
    comment?: string | null;
    expectedVersion?: number;
  },
): Promise<GateResult<PoApprovalState>> {
  const gate = await writeGate();
  const res = await attempt(gate, `${input.action} purchase order`, (scope) =>
    actOnPoApproval(scope, poId, input),
  );
  if (res.ok) revalidateProcurementPaths();
  return res;
}

export async function getPoApprovalStateAction(
  poId: string,
): Promise<GateResult<PoApprovalState>> {
  const gate = await readGate();
  return attempt(gate, "load PO approval state", (scope) =>
    getPoApprovalState(scope, poId),
  );
}

export type { IsoDate };
