import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  formatQty,
  parseSafeDecimal,
  round2,
} from "@coridawn/contracts/money";
import type {
  IsoDate,
  Money,
  Quantity,
  ReportScope,
} from "@coridawn/contracts";
import { createSql, withTenantTx } from "@coridawn/db";
import { isCentreSelectableOnDate } from "./derivation";
import { resolveCpcEntityLabelsInTx } from "./display-resolver";
import type { Tx } from "./masters";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import {
  getInvoiceProfitCentreRatios,
  splitAmountAcrossProfitCentres,
} from "./segments-and-splitting";
import { moneyToPaise, splitAmountPaise } from "./split-rounding";

ensureMoneyDecimalConfig();

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export interface PickupAllocationDraft {
  costCategoryId?: string | null;
  costCentreId: string;
  costCentreName?: string | null;
  amountPaise?: number | null;
  amount?: string | null;
  percent?: string | number | null;
  sharePercent?: string | null;
  shareBasis?: "amount" | "percent" | "equal" | "derived";
  postingType?: "REAL" | "STATISTICAL";
}

export interface RescaledAllocationResult {
  costCategoryId: string | null;
  costCentreId: string;
  costCentreName: string;
  amountPaise: number;
  amount: Money;
  percent: string;
  sharePercent: string;
  shareBasis: "amount" | "percent" | "equal" | "derived";
  postingType: "REAL" | "STATISTICAL";
}

/**
 * Proportionally rescales multi-CC split allocations to match `targetAmountPaise`
 * using Decimal.js + Hamilton largest-remainder paise allocation so
 * `SUM(amountPaise) === targetAmountPaise` exactly across partial pickups,
 * partial GRNs, partial Invoices, and partial Credit/Debit Notes.
 */
export function rescaleCostCentreAllocations(params: {
  allocations?: ReadonlyArray<PickupAllocationDraft> | null;
  targetAmountPaise?: number | null;
  targetAmountStr?: string | null;
  fallbackCostCentreId?: string | null;
  fallbackCostCentreName?: string | null;
  fallbackCostCategoryId?: string | null;
  postingType?: "REAL" | "STATISTICAL";
}): RescaledAllocationResult[] {
  ensureMoneyDecimalConfig();
  const rawList = (params.allocations ?? []).filter(
    (a) => a && typeof a.costCentreId === "string" && a.costCentreId.length > 0,
  );
  const working: PickupAllocationDraft[] =
    rawList.length > 0
      ? [...rawList]
      : params.fallbackCostCentreId
        ? [
            {
              costCategoryId: params.fallbackCostCategoryId ?? null,
              costCentreId: params.fallbackCostCentreId,
              costCentreName: params.fallbackCostCentreName ?? undefined,
              percent: "100.0000",
              shareBasis: "derived",
            },
          ]
        : [];

  if (working.length === 0) return [];

  const targetPaise =
    typeof params.targetAmountPaise === "number" &&
    Number.isFinite(params.targetAmountPaise)
      ? parseInt(
          D(params.targetAmountPaise)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toString(),
          10,
        )
      : moneyToPaise(params.targetAmountStr ?? "0");

  // Compute non-negative weights strictly with Decimal.js
  const rawWeights = working.map((item) => {
    if (
      typeof item.amountPaise === "number" &&
      Number.isFinite(item.amountPaise) &&
      item.amountPaise > 0
    ) {
      return D(item.amountPaise);
    }
    const amtDec = parseSafeDecimal(item.amount);
    if (amtDec.gt(0)) return amtDec.times(100);
    const pctDec = parseSafeDecimal(item.percent ?? item.sharePercent);
    if (pctDec.gt(0)) return pctDec;
    return D(0);
  });

  const sumWeights = rawWeights.reduce((acc, w) => acc.plus(w), D(0));
  const useEqual = sumWeights.lte(0);

  const weightItems = working.map((item, idx) => ({
    costCentreId: item.costCentreId,
    costCentreName: item.costCentreName?.trim() || "Cost Centre",
    weight: useEqual ? "1" : formatFixed(rawWeights[idx]!, 6),
    sortOrder: idx,
  }));

  if (targetPaise === 0) {
    // Preserve ratios/percent even on zero-value draft lines before quantity/rate entry
    const totalW = weightItems.reduce((acc, w) => acc.plus(D(w.weight)), D(0));
    return working.map((item, idx) => {
      const pct = formatFixed(
        totalW.gt(0)
          ? D(weightItems[idx]!.weight).div(totalW).times(100)
          : D(0),
        4,
      );
      return {
        costCategoryId:
          item.costCategoryId ?? params.fallbackCostCategoryId ?? null,
        costCentreId: item.costCentreId,
        costCentreName: item.costCentreName?.trim() || "Cost Centre",
        amountPaise: 0,
        amount: "0.00" as Money,
        percent: pct,
        sharePercent: pct,
        shareBasis: item.shareBasis ?? "derived",
        postingType: item.postingType ?? params.postingType ?? "REAL",
      };
    });
  }

  const split = splitAmountPaise(targetPaise, weightItems);
  return split.map((s, idx) => {
    const src = working[idx]!;
    return {
      costCategoryId:
        src.costCategoryId ?? params.fallbackCostCategoryId ?? null,
      costCentreId: s.costCentreId,
      costCentreName: src.costCentreName?.trim() || s.costCentreName,
      amountPaise: s.amountPaise,
      amount: s.amount,
      percent: s.sharePercent,
      sharePercent: s.sharePercent,
      shareBasis: src.shareBasis ?? "derived",
      postingType: src.postingType ?? params.postingType ?? "REAL",
    };
  });
}

export interface ProcurementCostCentreGuardInput {
  isResaleStock: boolean;
  ccApplicability?: string | null;
  costCentreId: string | null;
  allocations?: ReadonlyArray<PickupAllocationDraft> | null;
  statisticalTrackingEnabled?: boolean;
}

export interface ProcurementCostCentreGuardResult {
  realCostCentreId: string | null;
  realAllocations: PickupAllocationDraft[];
  statisticalCostCentreId: string | null;
  statisticalAllocations: RescaledAllocationResult[];
  clearedForResale: boolean;
  note: string | null;
}

/**
 * Enforces the P2P Accounting Guard:
 * - Resale/inventory stock lines (`isResaleStock` or `ccApplicability = 'not_applicable'|'excluded'`)
 *   keep Real CC = null and Real allocations = [] so P&L cost centres stay uncontaminated.
 *   If Statistical tracking is active, preserves a STATISTICAL copy for procurement analytics.
 * - Direct/departmental expense or service lines keep Real CC + splits intact.
 */
export function applyProcurementCostCentreGuard(
  input: ProcurementCostCentreGuardInput,
): ProcurementCostCentreGuardResult {
  const isBlocked =
    input.isResaleStock ||
    input.ccApplicability === "not_applicable" ||
    input.ccApplicability === "excluded";

  const srcAllocs = (input.allocations ?? []).filter(
    (a) => a && typeof a.costCentreId === "string" && a.costCentreId.length > 0,
  );

  if (!isBlocked) {
    return {
      realCostCentreId:
        input.costCentreId ?? srcAllocs[0]?.costCentreId ?? null,
      realAllocations: srcAllocs.map((a) => ({
        ...a,
        postingType: "REAL",
      })),
      statisticalCostCentreId: null,
      statisticalAllocations: [],
      clearedForResale: false,
      note: null,
    };
  }

  const statAllocs = input.statisticalTrackingEnabled
    ? rescaleCostCentreAllocations({
        allocations: srcAllocs,
        targetAmountPaise: 0,
        fallbackCostCentreId: input.costCentreId,
        postingType: "STATISTICAL",
      })
    : [];

  return {
    realCostCentreId: null,
    realAllocations: [],
    statisticalCostCentreId: input.statisticalTrackingEnabled
      ? (input.costCentreId ?? statAllocs[0]?.costCentreId ?? null)
      : null,
    statisticalAllocations: statAllocs,
    clearedForResale: Boolean(input.costCentreId || srcAllocs.length > 0),
    note:
      input.costCentreId || srcAllocs.length > 0
        ? "Resale stock purchase: Real Cost Centre cleared to Not Applicable (Profit Centre & Warehouse retained)."
        : null,
  };
}

export interface SettlementAnalysisRatios {
  profitCentreRatios: Array<{
    profitCentreId: string;
    profitCentreName: string;
    amountPaise: number;
    amount: Money;
    sharePercent: string;
  }>;
  costCentreRatios: Array<{
    costCentreId: string;
    costCentreName: string;
    costCategoryId: string | null;
    amountPaise: number;
    amount: Money;
    sharePercent: string;
  }>;
  defaultProfitCentreId: string | null;
  defaultCostCentreId: string | null;
  provenanceLabel: string | null;
}

/**
 * Passive Document Splitting across one or more settled Sales Invoices / Purchase Bills
 * for Receipt & Payment auto-hydration. Reuses `getInvoiceProfitCentreRatios` and weights
 * by each invoice's settled amount using Decimal.js + largest-remainder paise allocation.
 */
export async function computeWeightedSettlementAnalysisRatios(
  scope: ReportScope,
  settledBills: ReadonlyArray<{
    voucherId: string | null;
    voucherNumber?: string | null;
    allocatedAmount: string;
  }>,
  customClient?: Sql,
): Promise<SettlementAnalysisRatios> {
  const client = customClient ?? pgClient;
  const active = settledBills.filter(
    (b) => b.voucherId && parseSafeDecimal(b.allocatedAmount).gt(0),
  );
  if (active.length === 0) {
    return {
      profitCentreRatios: [],
      costCentreRatios: [],
      defaultProfitCentreId: null,
      defaultCostCentreId: null,
      provenanceLabel: null,
    };
  }

  const totalSettlementPaise = active.reduce(
    (acc, b) => acc + moneyToPaise(b.allocatedAmount),
    0,
  );
  if (totalSettlementPaise <= 0) {
    return {
      profitCentreRatios: [],
      costCentreRatios: [],
      defaultProfitCentreId: null,
      defaultCostCentreId: null,
      provenanceLabel: null,
    };
  }

  const pcWeightMap = new Map<string, number>();
  const ccWeightMap = new Map<
    string,
    { costCategoryId: string | null; weightPaise: number }
  >();

  for (const bill of active) {
    const vid = bill.voucherId!;
    const billSettledPaise = moneyToPaise(bill.allocatedAmount);
    const pcRatios = await getInvoiceProfitCentreRatios(scope, vid, client);
    if (pcRatios.length > 0) {
      const splitPc = splitAmountAcrossProfitCentres(
        billSettledPaise,
        pcRatios,
      );
      for (const s of splitPc) {
        pcWeightMap.set(
          s.profitCentreId,
          (pcWeightMap.get(s.profitCentreId) ?? 0) + s.amountPaise,
        );
      }
    }

    await withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
      const ccRows = await tx.execute<{
        cost_centre_id: string;
        cost_category_id: string | null;
        weight_paise: string;
      }>(sql`
        SELECT
          cca.cost_centre_id::text AS cost_centre_id,
          cca.cost_category_id::text AS cost_category_id,
          SUM(GREATEST(cca.amount_paise, 0))::bigint::text AS weight_paise
        FROM cost_centre_allocation cca
        JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
        JOIN account a ON a.id = vl.account_id
        JOIN account_group g ON g.id = a.account_group_id
        WHERE cca.company_id = ${scope.companyId}::uuid
          AND cca.voucher_id = ${vid}::uuid
          AND cca.cost_centre_id IS NOT NULL
          AND g.nature IN ('income', 'expense')
        GROUP BY cca.cost_centre_id, cca.cost_category_id
      `);
      const weights = ccRows
        .map((r, idx) => ({
          costCentreId: r.cost_centre_id,
          costCentreName: r.cost_centre_id,
          weight: r.weight_paise,
          sortOrder: idx,
        }))
        .filter((w) => D(w.weight).gt(0));
      if (weights.length > 0) {
        const splitCc = splitAmountPaise(billSettledPaise, weights);
        for (const s of splitCc) {
          const catId =
            ccRows.find((r) => r.cost_centre_id === s.costCentreId)
              ?.cost_category_id ?? null;
          const prev = ccWeightMap.get(s.costCentreId);
          ccWeightMap.set(s.costCentreId, {
            costCategoryId: prev?.costCategoryId ?? catId,
            weightPaise: (prev?.weightPaise ?? 0) + s.amountPaise,
          });
        }
      }
    });
  }

  const labelRes = await withTenantTx(
    client,
    scope.companyId,
    scope.userId,
    async (tx) =>
      resolveCpcEntityLabelsInTx(tx, scope.companyId, {
        profitCentreIds: [...pcWeightMap.keys()],
        costCentreIds: [...ccWeightMap.keys()],
      }),
  );

  const pcItems = [...pcWeightMap.entries()].map(([id, wp], idx) => ({
    costCentreId: id,
    costCentreName: labelRes.profitCentres.get(id)?.name ?? "Profit centre",
    weight: String(wp),
    sortOrder: idx,
  }));
  const splitPcTotal =
    pcItems.length > 0 ? splitAmountPaise(totalSettlementPaise, pcItems) : [];

  const ccItems = [...ccWeightMap.entries()].map(([id, meta], idx) => ({
    costCentreId: id,
    costCentreName: labelRes.costCentres.get(id)?.name ?? "Cost centre",
    weight: String(meta.weightPaise),
    sortOrder: idx,
  }));
  const splitCcTotal =
    ccItems.length > 0 ? splitAmountPaise(totalSettlementPaise, ccItems) : [];

  const pcOut = splitPcTotal.map((s) => ({
    profitCentreId: s.costCentreId,
    profitCentreName:
      labelRes.profitCentres.get(s.costCentreId)?.name ?? s.costCentreName,
    amountPaise: s.amountPaise,
    amount: s.amount,
    sharePercent: s.sharePercent,
  }));

  const ccOut = splitCcTotal.map((s) => ({
    costCentreId: s.costCentreId,
    costCentreName:
      labelRes.costCentres.get(s.costCentreId)?.name ?? s.costCentreName,
    costCategoryId: ccWeightMap.get(s.costCentreId)?.costCategoryId ?? null,
    amountPaise: s.amountPaise,
    amount: s.amount,
    sharePercent: s.sharePercent,
  }));

  const billNums = active
    .map((b) => b.voucherNumber?.trim())
    .filter((n): n is string => Boolean(n));
  const provenanceLabel =
    billNums.length === 1
      ? `Inherited from ${billNums[0]}`
      : billNums.length > 1
        ? `Split across ${billNums.length} settled bills (${billNums.slice(0, 2).join(", ")})`
        : null;

  return {
    profitCentreRatios: pcOut,
    costCentreRatios: ccOut,
    defaultProfitCentreId: pcOut.length === 1 ? pcOut[0]!.profitCentreId : null,
    defaultCostCentreId: ccOut.length === 1 ? ccOut[0]!.costCentreId : null,
    provenanceLabel,
  };
}

export interface ClonedCentreValidationWarning {
  dimension: "cost_centre" | "profit_centre";
  centreId: string;
  centreName: string;
  reason: string;
}

/**
 * Checks cloned / recurring Cost & Profit Centres against `targetDate` validity windows,
 * lifecycle states, and granular posting locks. Always produces human centre names (never raw UUIDs).
 */
export async function validateCentresForDateInTx(
  tx: Tx,
  companyId: string,
  targetDate: IsoDate,
  refs: ReadonlyArray<{
    dimension: "cost_centre" | "profit_centre";
    id: string;
  }>,
  postingKind: "expense" | "revenue" | "allocation" = "expense",
): Promise<{
  validCostCentreIds: Set<string>;
  validProfitCentreIds: Set<string>;
  warnings: ClonedCentreValidationWarning[];
}> {
  const ccIds = [
    ...new Set(
      refs.filter((r) => r.dimension === "cost_centre").map((r) => r.id),
    ),
  ];
  const pcIds = [
    ...new Set(
      refs.filter((r) => r.dimension === "profit_centre").map((r) => r.id),
    ),
  ];
  const caps = await getCpcSchemaCapsInTx(tx);
  const warnings: ClonedCentreValidationWarning[] = [];
  const validCostCentreIds = new Set<string>();
  const validProfitCentreIds = new Set<string>();

  if (ccIds.length > 0) {
    const rows = await tx.execute<{
      id: string;
      name: string;
      status: string;
      valid_from: string | null;
      valid_to: string | null;
      lifecycle_state: string | null;
      lock_actual_primary_costs: boolean | null;
      lock_actual_revenues: boolean | null;
      lock_actual_secondary_allocations: boolean | null;
    }>(sql`
      SELECT
        id::text AS id,
        name,
        status,
        valid_from::text AS valid_from,
        valid_to::text AS valid_to,
        ${caps.costCentreLifecycle ? sql`lifecycle_state` : sql`NULL::text AS lifecycle_state`},
        ${caps.costCentreLifecycle ? sql`lock_actual_primary_costs` : sql`false AS lock_actual_primary_costs`},
        ${caps.costCentreLifecycle ? sql`lock_actual_revenues` : sql`false AS lock_actual_revenues`},
        ${caps.costCentreLifecycle ? sql`lock_actual_secondary_allocations` : sql`false AS lock_actual_secondary_allocations`}
      FROM cost_centre
      WHERE company_id = ${companyId}::uuid
        AND id IN (${sql.join(
          ccIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    for (const r of rows) {
      const check = isCentreSelectableOnDate(
        {
          status: r.status,
          validFrom: r.valid_from,
          validTo: r.valid_to,
        },
        targetDate,
      );
      const lockReason =
        r.lifecycle_state === "locked" || r.lifecycle_state === "retired"
          ? `Cost centre '${r.name}' is ${r.lifecycle_state} for new postings.`
          : postingKind === "expense" && r.lock_actual_primary_costs
            ? `Cost centre '${r.name}' is locked for primary cost postings.`
            : postingKind === "revenue" && r.lock_actual_revenues
              ? `Cost centre '${r.name}' is locked for revenue postings.`
              : postingKind === "allocation" &&
                  r.lock_actual_secondary_allocations
                ? `Cost centre '${r.name}' is locked for overhead allocation postings.`
                : null;
      if (check.selectable && !lockReason) {
        validCostCentreIds.add(r.id);
      } else {
        warnings.push({
          dimension: "cost_centre",
          centreId: r.id,
          centreName: r.name,
          reason:
            lockReason ??
            check.reason ??
            `Cost centre '${r.name}' is inactive, locked, or expired on ${targetDate}.`,
        });
      }
    }
  }

  if (pcIds.length > 0) {
    const rows = await tx.execute<{
      id: string;
      name: string;
      status: string;
      valid_from: string | null;
      valid_to: string | null;
      lifecycle_state: string | null;
      lock_actual_primary_costs: boolean | null;
      lock_actual_revenues: boolean | null;
      lock_actual_secondary_allocations: boolean | null;
    }>(sql`
      SELECT
        id::text AS id,
        name,
        status,
        valid_from::text AS valid_from,
        valid_to::text AS valid_to,
        ${caps.costCentreLifecycle ? sql`lifecycle_state` : sql`NULL::text AS lifecycle_state`},
        ${caps.costCentreLifecycle ? sql`lock_actual_primary_costs` : sql`false AS lock_actual_primary_costs`},
        ${caps.costCentreLifecycle ? sql`lock_actual_revenues` : sql`false AS lock_actual_revenues`},
        ${caps.costCentreLifecycle ? sql`lock_actual_secondary_allocations` : sql`false AS lock_actual_secondary_allocations`}
      FROM profit_centre
      WHERE company_id = ${companyId}::uuid
        AND id IN (${sql.join(
          pcIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    for (const r of rows) {
      const check = isCentreSelectableOnDate(
        {
          status: r.status,
          validFrom: r.valid_from,
          validTo: r.valid_to,
        },
        targetDate,
      );
      const lockReason =
        r.lifecycle_state === "locked" || r.lifecycle_state === "retired"
          ? `Profit centre '${r.name}' is ${r.lifecycle_state} for new postings.`
          : postingKind === "expense" && r.lock_actual_primary_costs
            ? `Profit centre '${r.name}' is locked for primary cost postings.`
            : postingKind === "revenue" && r.lock_actual_revenues
              ? `Profit centre '${r.name}' is locked for revenue postings.`
              : postingKind === "allocation" &&
                  r.lock_actual_secondary_allocations
                ? `Profit centre '${r.name}' is locked for allocation postings.`
                : null;
      if (check.selectable && !lockReason) {
        validProfitCentreIds.add(r.id);
      } else {
        warnings.push({
          dimension: "profit_centre",
          centreId: r.id,
          centreName: r.name,
          reason:
            lockReason ??
            check.reason ??
            `Profit centre '${r.name}' is inactive, locked, or expired on ${targetDate}.`,
        });
      }
    }
  }

  return { validCostCentreIds, validProfitCentreIds, warnings };
}

export interface BillableSalesLine {
  sourceType: "delivery_note" | "sales_order";
  sourceId: string;
  sourceNumber: string;
  sourceDate: IsoDate;
  salesOrderId: string | null;
  salesOrderNumber: string | null;
  salesOrderLineId: string | null;
  deliveryNoteId: string | null;
  deliveryNoteNumber: string | null;
  deliveryNoteLineId: string | null;
  stockItemId: string | null;
  itemName: string;
  hsnSac: string | null;
  unitSymbol: string | null;
  godownId: string | null;
  godownName: string | null;
  costCentreId: string | null;
  profitCentreId: string | null;
  internalOrderId: string | null;
  allocationsJson: unknown;
  orderedQty: Quantity;
  remainingBillableQty: Quantity;
  rate: string;
  discountPct: string;
  gstRate: Money;
}

export interface BillableSalesSource {
  sourceType: "delivery_note" | "sales_order";
  id: string;
  number: string;
  date: IsoDate;
  status: string;
  customerAccountId: string;
  customerName: string;
  salesOrderId: string | null;
  orderNumber: string | null;
  placeOfSupply: string | null;
  salesperson: string | null;
  creditDays: number | null;
  costCentreId: string | null;
  profitCentreId: string | null;
  internalOrderId: string | null;
  lines: BillableSalesLine[];
}

/**
 * Lists unbilled Delivery Notes (Challans) and open Sales Orders for Sales Invoice
 * pick-up, preserving per-line CC splits, PC, godown, salesperson, internal order,
 * and remaining open quantity.
 */
export async function listBillableSalesSources(
  scope: ReportScope,
  customerAccountId?: string,
  customClient?: Sql,
): Promise<BillableSalesSource[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const bySource = new Map<string, BillableSalesSource>();

    const dnRows = await tx.execute<{
      dn_id: string;
      dn_number: string;
      dn_date: string;
      dn_status: string;
      customer_account_id: string;
      customer_name: string;
      dn_line_id: string;
      sales_order_id: string | null;
      order_number: string | null;
      sales_order_line_id: string | null;
      place_of_supply: string | null;
      salesperson: string | null;
      credit_days: number | null;
      stock_item_id: string | null;
      item_name: string;
      hsn_sac: string | null;
      unit_symbol: string | null;
      godown_id: string | null;
      godown_name: string | null;
      cost_centre_id: string | null;
      profit_centre_id: string | null;
      internal_order_id: string | null;
      allocations_json: unknown;
      quantity: string;
      invoiced_qty: string;
      rate: string;
      discount_pct: string;
      gst_rate: string;
    }>(sql`
      SELECT
        dn.id::text AS dn_id,
        dn.delivery_number AS dn_number,
        dn.delivery_date::text AS dn_date,
        dn.status AS dn_status,
        dn.customer_account_id::text AS customer_account_id,
        a.name AS customer_name,
        dnl.id::text AS dn_line_id,
        dnl.sales_order_id::text AS sales_order_id,
        so.order_number AS order_number,
        dnl.sales_order_line_id::text AS sales_order_line_id,
        so.place_of_supply AS place_of_supply,
        ${caps.hasPickupHydrationCols ? sql`COALESCE(dn.salesperson, so.salesperson)` : sql`so.salesperson`} AS salesperson,
        so.credit_days AS credit_days,
        dnl.stock_item_id::text AS stock_item_id,
        COALESCE(sol.description, si.name, 'Item') AS item_name,
        COALESCE(sol.hsn_code, si.hsn_sac) AS hsn_sac,
        COALESCE(sol.unit_name, si.base_unit, 'Nos') AS unit_symbol,
        COALESCE(dnl.godown_id, dn.godown_id, sol.godown_id, so.delivery_godown_id)::text AS godown_id,
        gd.name AS godown_name,
        ${
          caps.hasPickupHydrationCols
            ? sql`COALESCE(dnl.cost_centre_id, dn.cost_centre_id, sol.cost_centre_id, so.cost_centre_id)::text`
            : sql`COALESCE(sol.cost_centre_id, so.cost_centre_id)::text`
        } AS cost_centre_id,
        ${
          caps.hasPickupHydrationCols
            ? sql`COALESCE(dnl.profit_centre_id, dn.profit_centre_id, sol.profit_centre_id, so.profit_centre_id)::text`
            : sql`COALESCE(sol.profit_centre_id, so.profit_centre_id)::text`
        } AS profit_centre_id,
        ${
          caps.hasPickupHydrationCols
            ? sql`COALESCE(dnl.internal_order_id, dn.internal_order_id, sol.internal_order_id, so.internal_order_id)::text`
            : sql`NULL::text`
        } AS internal_order_id,
        ${
          caps.hasPickupHydrationCols
            ? sql`COALESCE(dnl.allocations_json, sol.allocations_json)`
            : sql`NULL::jsonb`
        } AS allocations_json,
        dnl.quantity::text AS quantity,
        dnl.invoiced_qty::text AS invoiced_qty,
        COALESCE(NULLIF(dnl.rate, 0), sol.rate, si.standard_selling_price, 0)::text AS rate,
        COALESCE(sol.discount_pct, 0)::text AS discount_pct,
        COALESCE(sol.gst_rate, si.gst_rate, 0)::text AS gst_rate
      FROM delivery_note dn
      JOIN delivery_note_line dnl ON dnl.delivery_note_id = dn.id
      JOIN account a ON a.id = dn.customer_account_id
      LEFT JOIN sales_order so ON so.id = dnl.sales_order_id
      LEFT JOIN sales_order_line sol ON sol.id = dnl.sales_order_line_id
      LEFT JOIN stock_item si ON si.id = dnl.stock_item_id
      LEFT JOIN godown gd ON gd.id = COALESCE(dnl.godown_id, dn.godown_id, sol.godown_id, so.delivery_godown_id)
      WHERE dn.company_id = ${scope.companyId}::uuid
        AND dn.status <> 'cancelled'
        AND dnl.quantity > dnl.invoiced_qty
        ${customerAccountId ? sql`AND dn.customer_account_id = ${customerAccountId}::uuid` : sql``}
      ORDER BY dn.delivery_date DESC, dnl.id ASC
    `);

    for (const r of dnRows) {
      const key = `dn:${r.dn_id}`;
      let src = bySource.get(key);
      if (!src) {
        src = {
          sourceType: "delivery_note",
          id: r.dn_id,
          number: r.dn_number,
          date: r.dn_date as IsoDate,
          status: r.dn_status,
          customerAccountId: r.customer_account_id,
          customerName: r.customer_name,
          salesOrderId: r.sales_order_id,
          orderNumber: r.order_number,
          placeOfSupply: r.place_of_supply,
          salesperson: r.salesperson,
          creditDays: r.credit_days,
          costCentreId: r.cost_centre_id,
          profitCentreId: r.profit_centre_id,
          internalOrderId: r.internal_order_id,
          lines: [],
        };
        bySource.set(key, src);
      }
      const qtyDec = D(r.quantity);
      const invDec = D(r.invoiced_qty);
      const remDec = Decimal.max(0, qtyDec.minus(invDec));
      const remNetDec = round2(
        remDec.times(D(r.rate)).times(D(1).minus(D(r.discount_pct).div(100))),
      );
      const scaledAllocs =
        Array.isArray(r.allocations_json) && r.allocations_json.length > 0
          ? rescaleCostCentreAllocations({
              allocations: r.allocations_json as PickupAllocationDraft[],
              targetAmountPaise: moneyToPaise(formatMoney(remNetDec)),
              fallbackCostCentreId: r.cost_centre_id,
            })
          : null;
      src.lines.push({
        sourceType: "delivery_note",
        sourceId: r.dn_id,
        sourceNumber: r.dn_number,
        sourceDate: r.dn_date as IsoDate,
        salesOrderId: r.sales_order_id,
        salesOrderNumber: r.order_number,
        salesOrderLineId: r.sales_order_line_id,
        deliveryNoteId: r.dn_id,
        deliveryNoteNumber: r.dn_number,
        deliveryNoteLineId: r.dn_line_id,
        stockItemId: r.stock_item_id,
        itemName: r.item_name,
        hsnSac: r.hsn_sac,
        unitSymbol: r.unit_symbol,
        godownId: r.godown_id,
        godownName: r.godown_name,
        costCentreId:
          r.cost_centre_id ?? scaledAllocs?.[0]?.costCentreId ?? null,
        profitCentreId: r.profit_centre_id,
        internalOrderId: r.internal_order_id,
        allocationsJson: scaledAllocs ?? r.allocations_json,
        orderedQty: formatQty(qtyDec),
        remainingBillableQty: formatQty(remDec),
        rate: formatMoney(D(r.rate)),
        discountPct: formatFixed(D(r.discount_pct), 2),
        gstRate: formatMoney(D(r.gst_rate)),
      });
    }

    const soRows = await tx.execute<{
      so_id: string;
      order_number: string;
      order_date: string;
      so_status: string;
      customer_account_id: string;
      customer_name: string;
      sol_id: string;
      place_of_supply: string | null;
      salesperson: string | null;
      credit_days: number | null;
      stock_item_id: string | null;
      item_name: string;
      hsn_sac: string | null;
      unit_symbol: string | null;
      godown_id: string | null;
      godown_name: string | null;
      cost_centre_id: string | null;
      profit_centre_id: string | null;
      internal_order_id: string | null;
      allocations_json: unknown;
      ordered_qty: string;
      invoiced_qty: string;
      rate: string;
      discount_pct: string;
      gst_rate: string;
    }>(sql`
      SELECT
        so.id::text AS so_id,
        so.order_number,
        so.order_date::text AS order_date,
        so.status AS so_status,
        so.customer_account_id::text AS customer_account_id,
        a.name AS customer_name,
        sol.id::text AS sol_id,
        so.place_of_supply,
        so.salesperson,
        so.credit_days,
        sol.stock_item_id::text AS stock_item_id,
        COALESCE(sol.description, si.name, 'Item') AS item_name,
        COALESCE(sol.hsn_code, si.hsn_sac) AS hsn_sac,
        COALESCE(sol.unit_name, si.base_unit, 'Nos') AS unit_symbol,
        COALESCE(sol.godown_id, so.delivery_godown_id)::text AS godown_id,
        gd.name AS godown_name,
        COALESCE(sol.cost_centre_id, so.cost_centre_id)::text AS cost_centre_id,
        COALESCE(sol.profit_centre_id, so.profit_centre_id)::text AS profit_centre_id,
        ${
          caps.hasPickupHydrationCols
            ? sql`COALESCE(sol.internal_order_id, so.internal_order_id)::text`
            : sql`NULL::text`
        } AS internal_order_id,
        ${
          caps.hasPickupHydrationCols
            ? sql`sol.allocations_json`
            : sql`NULL::jsonb`
        } AS allocations_json,
        sol.ordered_qty::text,
        sol.invoiced_qty::text,
        sol.rate::text,
        sol.discount_pct::text,
        COALESCE(sol.gst_rate, si.gst_rate, 0)::text AS gst_rate
      FROM sales_order so
      JOIN sales_order_line sol ON sol.order_id = so.id
      JOIN account a ON a.id = so.customer_account_id
      LEFT JOIN stock_item si ON si.id = sol.stock_item_id
      LEFT JOIN godown gd ON gd.id = COALESCE(sol.godown_id, so.delivery_godown_id)
      WHERE so.company_id = ${scope.companyId}::uuid
        AND so.status IN ('confirmed', 'partially_delivered', 'partially_invoiced')
        AND sol.ordered_qty > sol.invoiced_qty
        ${customerAccountId ? sql`AND so.customer_account_id = ${customerAccountId}::uuid` : sql``}
      ORDER BY so.order_date DESC, sol.line_no ASC
    `);

    for (const r of soRows) {
      const key = `so:${r.so_id}`;
      let src = bySource.get(key);
      if (!src) {
        src = {
          sourceType: "sales_order",
          id: r.so_id,
          number: r.order_number,
          date: r.order_date as IsoDate,
          status: r.so_status,
          customerAccountId: r.customer_account_id,
          customerName: r.customer_name,
          salesOrderId: r.so_id,
          orderNumber: r.order_number,
          placeOfSupply: r.place_of_supply,
          salesperson: r.salesperson,
          creditDays: r.credit_days,
          costCentreId: r.cost_centre_id,
          profitCentreId: r.profit_centre_id,
          internalOrderId: r.internal_order_id,
          lines: [],
        };
        bySource.set(key, src);
      }
      const ordDec = D(r.ordered_qty);
      const invDec = D(r.invoiced_qty);
      const remDec = Decimal.max(0, ordDec.minus(invDec));
      const remNetDec = round2(
        remDec.times(D(r.rate)).times(D(1).minus(D(r.discount_pct).div(100))),
      );
      const scaledSoAllocs =
        Array.isArray(r.allocations_json) && r.allocations_json.length > 0
          ? rescaleCostCentreAllocations({
              allocations: r.allocations_json as PickupAllocationDraft[],
              targetAmountPaise: moneyToPaise(formatMoney(remNetDec)),
              fallbackCostCentreId: r.cost_centre_id,
            })
          : null;
      src.lines.push({
        sourceType: "sales_order",
        sourceId: r.so_id,
        sourceNumber: r.order_number,
        sourceDate: r.order_date as IsoDate,
        salesOrderId: r.so_id,
        salesOrderNumber: r.order_number,
        salesOrderLineId: r.sol_id,
        deliveryNoteId: null,
        deliveryNoteNumber: null,
        deliveryNoteLineId: null,
        stockItemId: r.stock_item_id,
        itemName: r.item_name,
        hsnSac: r.hsn_sac,
        unitSymbol: r.unit_symbol,
        godownId: r.godown_id,
        godownName: r.godown_name,
        costCentreId:
          r.cost_centre_id ?? scaledSoAllocs?.[0]?.costCentreId ?? null,
        profitCentreId: r.profit_centre_id,
        internalOrderId: r.internal_order_id,
        allocationsJson: scaledSoAllocs ?? r.allocations_json,
        orderedQty: formatQty(ordDec),
        remainingBillableQty: formatQty(remDec),
        rate: formatMoney(D(r.rate)),
        discountPct: formatFixed(D(r.discount_pct), 2),
        gstRate: formatMoney(D(r.gst_rate)),
      });
    }

    return [...bySource.values()];
  });
}
