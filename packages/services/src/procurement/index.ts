import { and, eq, inArray, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { computeLineDiscount, isStockTrackedItem } from "@coridawn/contracts";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  formatQty,
  formatRate6,
  round2,
} from "@coridawn/contracts/money";

ensureMoneyDecimalConfig();
import {
  createDb,
  createSql,
  getActiveClockNow,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@coridawn/db";
import { createAndPostVoucher, reverseVoucher } from "@coridawn/kernel";
import {
  parsePaymentTermsToDays,
  type IsoDate,
  type Money,
  type Quantity,
  type ReportScope,
} from "@coridawn/contracts";
import {
  assertGodownAllowsDirectPostingInTx,
  postStockJournal,
  resolveCompanyGodownPolicy,
} from "../stock/postings";
import { resolveBatchLineConversionSnapshotsInTx } from "../stock/unit-snapshot";
import {
  rescaleCostCentreAllocations,
  type PickupAllocationDraft,
} from "../cpc/reference-pickup";
import { getCpcSchemaCapsInTx } from "../cpc/schema-compat";
import type {
  BillableProcurementLine,
  BillableProcurementSource,
  CreateGrnInput,
  CreatePurchaseOrderInput,
  GrnDetail,
  GrnStatus,
  GrnSummary,
  ProcurementAllocationEntry,
  ProcurementSettings,
  PurchaseBillProcurementLink,
  PurchaseOrderDetail,
  PurchaseOrderSummary,
  PoStatus,
  ThreeWayMatchEvaluation,
  ThreeWayMatchLineEvaluation,
  ThreeWayMatchLineInput,
  ThreeWayMatchStatus,
} from "./types";
import {
  evaluateBudgetControlInTx,
  type BudgetControlEntry,
} from "../cpc/budgets";
import { isCentreSelectableOnDate } from "../cpc/derivation";
import {
  moneyToPaise,
  splitAmountPaise,
  splitByPercentPaise,
} from "../cpc/split-rounding";

async function validateProcurementCpcInTx(
  tx: Tx,
  companyId: string,
  postingDate: string,
  headerCcId: string | null | undefined,
  headerPcId: string | null | undefined,
  lines: Array<{
    costCentreId?: string | null;
    profitCentreId?: string | null;
    allocationsJson?: unknown;
  }>,
): Promise<void> {
  const ccIds = new Set<string>();
  const pcIds = new Set<string>();
  if (headerCcId) ccIds.add(headerCcId);
  if (headerPcId) pcIds.add(headerPcId);
  for (const l of lines) {
    if (l.costCentreId) ccIds.add(l.costCentreId);
    if (l.profitCentreId) pcIds.add(l.profitCentreId);
    if (Array.isArray(l.allocationsJson)) {
      for (const raw of l.allocationsJson) {
        const obj = raw as { costCentreId?: string | null };
        if (obj?.costCentreId) ccIds.add(obj.costCentreId);
      }
    }
  }
  if (ccIds.size > 0) {
    const ccList = Array.from(ccIds);
    const rows = await tx.execute<{
      id: string;
      name: string;
      status: string;
      valid_from: string | null;
      valid_to: string | null;
    }>(sql`
      SELECT id::text, name, status, valid_from::text, valid_to::text
      FROM cost_centre
      WHERE company_id = ${companyId}::uuid
        AND id IN (${sql.join(
          ccList.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    const map = new Map(rows.map((r) => [r.id, r]));
    for (const id of ccList) {
      const cc = map.get(id);
      if (!cc) {
        throw new Error(
          "Selected cost centre does not belong to this company.",
        );
      }
      const sel = isCentreSelectableOnDate(
        { status: cc.status, validFrom: cc.valid_from, validTo: cc.valid_to },
        postingDate,
      );
      if (!sel.selectable) {
        throw new Error(
          `${cc.name}: ${sel.reason ?? "Cannot use cost centre on this date."}`,
        );
      }
    }
  }
  if (pcIds.size > 0) {
    const pcList = Array.from(pcIds);
    const rows = await tx.execute<{
      id: string;
      name: string;
      status: string;
      valid_from: string | null;
      valid_to: string | null;
      is_system: boolean;
    }>(sql`
      SELECT id::text, name, status, valid_from::text, valid_to::text, is_system
      FROM profit_centre
      WHERE company_id = ${companyId}::uuid
        AND id IN (${sql.join(
          pcList.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    const map = new Map(rows.map((r) => [r.id, r]));
    for (const id of pcList) {
      const pc = map.get(id);
      if (!pc) {
        throw new Error(
          "Selected profit centre does not belong to this company.",
        );
      }
      const sel = isCentreSelectableOnDate(
        {
          status: pc.status,
          validFrom: pc.valid_from,
          validTo: pc.valid_to,
          isSystem: pc.is_system,
        },
        postingDate,
      );
      if (!sel.selectable) {
        throw new Error(
          `${pc.name}: ${sel.reason ?? "Cannot use profit centre on this date."}`,
        );
      }
    }
  }
}

export * from "./types";
export * from "./reports";

const pgClient = createSql();
type Tx = ReturnType<typeof createDb>;

function buildPoBudgetEntries(
  headerCcId: string | null | undefined,
  headerPcId: string | null | undefined,
  lines: Array<{
    taxablePaise: number;
    costCentreId?: string | null;
    profitCentreId?: string | null;
    allocationsJson?: unknown;
  }>,
): BudgetControlEntry[] {
  const entries: BudgetControlEntry[] = [];
  for (const line of lines) {
    if (line.taxablePaise <= 0) continue;
    const effCcId = line.costCentreId ?? headerCcId ?? null;
    const effPcId = line.profitCentreId ?? headerPcId ?? null;
    const costCentreAllocations: Array<{
      costCentreId: string;
      amountPaise: number;
    }> = [];

    if (
      Array.isArray(line.allocationsJson) &&
      line.allocationsJson.length > 0
    ) {
      const pctItems: Array<{
        costCentreId: string;
        costCentreName: string;
        percent: string;
      }> = [];
      const amtItems: Array<{
        costCentreId: string;
        costCentreName: string;
        weight: string;
      }> = [];
      for (const raw of line.allocationsJson) {
        const obj = raw as {
          costCentreId?: string;
          costCentreName?: string;
          percent?: number | string;
          amount?: number | string;
        };
        if (!obj.costCentreId) continue;
        if (obj.percent !== undefined && dec(obj.percent).gt(0)) {
          pctItems.push({
            costCentreId: obj.costCentreId,
            costCentreName: obj.costCentreName ?? "",
            percent: formatFixed(dec(obj.percent), 4),
          });
        } else if (obj.amount !== undefined && moneyToPaise(obj.amount) > 0) {
          amtItems.push({
            costCentreId: obj.costCentreId,
            costCentreName: obj.costCentreName ?? "",
            weight: moneyToPaise(obj.amount).toString(),
          });
        }
      }
      if (pctItems.length > 0) {
        for (const s of splitByPercentPaise(line.taxablePaise, pctItems)) {
          costCentreAllocations.push({
            costCentreId: s.costCentreId,
            amountPaise: s.amountPaise,
          });
        }
      } else if (amtItems.length > 0) {
        for (const s of splitAmountPaise(line.taxablePaise, amtItems)) {
          costCentreAllocations.push({
            costCentreId: s.costCentreId,
            amountPaise: s.amountPaise,
          });
        }
      }
    }
    if (costCentreAllocations.length === 0 && effCcId) {
      costCentreAllocations.push({
        costCentreId: effCcId,
        amountPaise: line.taxablePaise,
      });
    }

    entries.push({
      accountId: null,
      amountPaise: line.taxablePaise,
      profitCentreId: effPcId,
      costCentreAllocations,
    });
  }
  return entries;
}

const ZERO = new Decimal(0);
const dec = (v: string | number | null | undefined) => D(v ?? 0);
const moneyStr = (d: Decimal): Money => formatMoney(d) as Money;
const qtyStr = (d: Decimal): Quantity => formatQty(d) as Quantity;
const rateStr = (d: Decimal): string => {
  const r = d.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  const dp = Math.min(6, Math.max(2, r.decimalPlaces()));
  return formatFixed(r, dp);
};

function assertIsoDate(value: string, label: string): IsoDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be in YYYY-MM-DD format.`);
  }
  return value as IsoDate;
}

function fyShortForDate(date: string): string {
  const [yStr, mStr] = date.split("-");
  const y = parseInt(yStr ?? "", 10);
  const m = parseInt(mStr ?? "", 10);
  const startYear = m >= 4 ? y : y - 1;
  const endShort = String(startYear + 1).slice(-2);
  return `${String(startYear).slice(-2)}-${endShort}`;
}

async function allocateDocumentNumber(
  tx: Tx,
  companyId: string,
  kind: "purchase_order" | "receipt_note",
  docDate: string,
): Promise<string> {
  const fyRows = await tx.execute<{
    id: string;
    start_date: string;
    end_date: string;
  }>(sql`
    SELECT id::text, start_date::text, end_date::text
    FROM fiscal_year
    WHERE company_id = ${companyId}::uuid
      AND start_date <= ${docDate}
      AND end_date >= ${docDate}
    LIMIT 1
  `);
  const fy = fyRows[0] ?? null;
  const defaultPrefix =
    kind === "purchase_order"
      ? `PO/${fyShortForDate(docDate)}/`
      : `GRN/${fyShortForDate(docDate)}/`;

  let prefix = defaultPrefix;
  let padding = 4;
  let nextVal = 1;

  if (fy) {
    const seqRows = await tx.execute<{
      id: string;
      prefix: string;
      current_value: number;
      padding: number;
    }>(sql`
      SELECT id::text, prefix, current_value, padding
      FROM numbering_sequence
      WHERE company_id = ${companyId}::uuid
        AND voucher_type = ${kind}
        AND fiscal_year_id = ${fy.id}::uuid
      FOR UPDATE
      LIMIT 1
    `);
    if (seqRows[0]) {
      prefix = seqRows[0].prefix || defaultPrefix;
      padding = seqRows[0].padding || 4;
      nextVal = seqRows[0].current_value + 1;
      await tx.execute(sql`
        UPDATE numbering_sequence
        SET current_value = ${nextVal}, updated_at = NOW()
        WHERE id = ${seqRows[0].id}::uuid
      `);
    } else {
      await tx.execute(sql`
        INSERT INTO numbering_sequence (company_id, fiscal_year_id, voucher_type, prefix, current_value, padding)
        VALUES (${companyId}::uuid, ${fy.id}::uuid, ${kind}, ${prefix}, 1, ${padding})
        ON CONFLICT (company_id, voucher_type, fiscal_year_id)
        DO UPDATE SET current_value = numbering_sequence.current_value + 1, updated_at = NOW()
      `);
      const after = await tx.execute<{
        current_value: number;
        prefix: string;
        padding: number;
      }>(sql`
        SELECT current_value, prefix, padding FROM numbering_sequence
        WHERE company_id = ${companyId}::uuid
          AND voucher_type = ${kind}
          AND fiscal_year_id = ${fy.id}::uuid
        LIMIT 1
      `);
      if (after[0]) {
        nextVal = after[0].current_value;
        prefix = after[0].prefix;
        padding = after[0].padding;
      }
    }
  }

  // Ensure uniqueness against existing non-cancelled docs
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = `${prefix}${String(nextVal + attempt).padStart(padding, "0")}`;
    const existing =
      kind === "purchase_order"
        ? await tx.execute<{ id: string }>(sql`
            SELECT id::text FROM purchase_order
            WHERE company_id = ${companyId}::uuid
              AND po_number = ${candidate}
              AND status <> 'cancelled'
            LIMIT 1
          `)
        : await tx.execute<{ id: string }>(sql`
            SELECT id::text FROM goods_receipt_note
            WHERE company_id = ${companyId}::uuid
              AND grn_number = ${candidate}
              AND status <> 'cancelled'
            LIMIT 1
          `);
    if (!existing[0]) {
      return candidate;
    }
  }
  return `${prefix}${Date.now().toString().slice(-6)}`;
}

async function assertPeriodNotLocked(tx: Tx, companyId: string, date: string) {
  const locks = await tx.execute<{ locked_upto_date: string }>(sql`
    SELECT locked_upto_date::text FROM period_lock
    WHERE company_id = ${companyId}::uuid
  `);
  for (const l of locks) {
    if (date <= l.locked_upto_date) {
      throw new Error(
        `Date ${date} falls within locked period up to ${l.locked_upto_date}.`,
      );
    }
  }
}

export async function getProcurementSettingsInTx(
  tx: Tx,
  companyId: string,
): Promise<ProcurementSettings> {
  const rows = await tx.execute<{
    po_approval_enabled: boolean;
    po_approval_threshold: string;
    grn_accrual_enabled: boolean;
    three_way_match_qty_tolerance_pct: string;
    three_way_match_rate_tolerance_pct: string;
  }>(sql`
    SELECT po_approval_enabled,
           po_approval_threshold::text,
           grn_accrual_enabled,
           three_way_match_qty_tolerance_pct::text,
           three_way_match_rate_tolerance_pct::text
    FROM company
    WHERE id = ${companyId}::uuid
    LIMIT 1
  `);
  const row = rows[0];
  return {
    poApprovalEnabled: row?.po_approval_enabled ?? false,
    poApprovalThreshold: moneyStr(dec(row?.po_approval_threshold ?? "50000")),
    grnAccrualEnabled: row?.grn_accrual_enabled ?? false,
    threeWayMatchQtyTolerancePct: formatMoney(
      dec(row?.three_way_match_qty_tolerance_pct ?? "0"),
    ),
    threeWayMatchRateTolerancePct: formatMoney(
      dec(row?.three_way_match_rate_tolerance_pct ?? "0"),
    ),
  };
}

export async function getProcurementSettings(
  scope: ReportScope,
): Promise<ProcurementSettings> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
    getProcurementSettingsInTx(tx, scope.companyId),
  );
}

export async function updateProcurementSettings(
  scope: ReportScope,
  input: Partial<ProcurementSettings>,
): Promise<ProcurementSettings> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const before = await getProcurementSettingsInTx(tx, scope.companyId);
    const next: ProcurementSettings = {
      poApprovalEnabled: input.poApprovalEnabled ?? before.poApprovalEnabled,
      poApprovalThreshold:
        input.poApprovalThreshold !== undefined
          ? moneyStr(dec(input.poApprovalThreshold))
          : before.poApprovalThreshold,
      grnAccrualEnabled: input.grnAccrualEnabled ?? before.grnAccrualEnabled,
      threeWayMatchQtyTolerancePct:
        input.threeWayMatchQtyTolerancePct !== undefined
          ? formatMoney(dec(input.threeWayMatchQtyTolerancePct))
          : before.threeWayMatchQtyTolerancePct,
      threeWayMatchRateTolerancePct:
        input.threeWayMatchRateTolerancePct !== undefined
          ? formatMoney(dec(input.threeWayMatchRateTolerancePct))
          : before.threeWayMatchRateTolerancePct,
    };

    await tx
      .update(schema.company)
      .set({
        poApprovalEnabled: next.poApprovalEnabled,
        poApprovalThreshold: next.poApprovalThreshold,
        grnAccrualEnabled: next.grnAccrualEnabled,
        threeWayMatchQtyTolerancePct: next.threeWayMatchQtyTolerancePct,
        threeWayMatchRateTolerancePct: next.threeWayMatchRateTolerancePct,
        updatedAt: getActiveClockNow(),
      })
      .where(eq(schema.company.id, scope.companyId));

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "UPDATE_PROCUREMENT_SETTINGS",
      entityType: "company",
      entityId: scope.companyId,
      changes: { before, after: next },
    });

    return next;
  });
}

async function ensureStockAndGrnAccrualLedgersInTx(
  tx: Tx,
  companyId: string,
): Promise<{
  stockAccountId: string;
  grnAccrualAccountId: string;
  purchaseAccountId: string;
  ppvAccountId: string;
  inventoryAccountingMode: "perpetual" | "periodic";
}> {
  const existingStock = await tx.execute<{
    stock_account_id: string | null;
    ppv_account_id: string | null;
    grir_account_id: string | null;
    inventory_accounting_mode: string | null;
  }>(sql`
    SELECT
      stock_account_id::text,
      ppv_account_id::text,
      grir_account_id::text,
      inventory_accounting_mode
    FROM stock_config
    WHERE company_id = ${companyId}::uuid
    LIMIT 1
  `);

  const findOrCreate = async (
    name: string,
    groupKey: string,
    code: string,
    normalBal: "Dr" | "Cr",
  ): Promise<string> => {
    const found = await tx.execute<{ id: string }>(sql`
      SELECT id::text FROM account
      WHERE company_id = ${companyId}::uuid AND LOWER(name) = LOWER(${name})
      LIMIT 1
    `);
    if (found[0]) return found[0].id;
    const grp = await tx.execute<{ id: string }>(sql`
      SELECT id::text FROM account_group
      WHERE company_id = ${companyId}::uuid AND reserved_key = ${groupKey}
      LIMIT 1
    `);
    if (!grp[0]) {
      throw new Error(`Required account group (${groupKey}) is missing.`);
    }
    const created = await tx.execute<{ id: string }>(sql`
      INSERT INTO account (company_id, account_group_id, name, code, opening_balance, opening_balance_type, is_system, is_party)
      VALUES (${companyId}::uuid, ${grp[0].id}::uuid, ${name}, ${code}, '0.00', ${normalBal}, true, false)
      RETURNING id::text
    `);
    return created[0]!.id;
  };

  const stockAccountId =
    existingStock[0]?.stock_account_id ??
    (await findOrCreate("Stock-in-hand", "stock_in_hand", "STOCK01", "Dr"));
  if (!existingStock[0]?.stock_account_id) {
    await tx.execute(sql`
      INSERT INTO stock_config (company_id, stock_account_id)
      VALUES (${companyId}::uuid, ${stockAccountId}::uuid)
      ON CONFLICT (company_id) DO UPDATE
        SET stock_account_id = COALESCE(stock_config.stock_account_id, EXCLUDED.stock_account_id),
            updated_at = NOW()
    `);
  }
  const grnAccrualAccountId =
    existingStock[0]?.grir_account_id ??
    (await findOrCreate("GRN Accrual", "current_liabilities", "GRNI01", "Cr"));
  const purchaseAccountId = await findOrCreate(
    "Purchase Account",
    "purchase_accounts",
    "PUR01",
    "Dr",
  );
  const ppvAccountId =
    existingStock[0]?.ppv_account_id ??
    (await findOrCreate(
      "Purchase Price Variance",
      "direct_expenses",
      "PPV_ACC",
      "Dr",
    ));
  const inventoryAccountingMode =
    existingStock[0]?.inventory_accounting_mode === "periodic"
      ? "periodic"
      : "perpetual";

  return {
    stockAccountId,
    grnAccrualAccountId,
    purchaseAccountId,
    ppvAccountId,
    inventoryAccountingMode,
  };
}

function computePoLineAmounts(line: CreatePurchaseOrderInput["lines"][number]) {
  const qty = dec(line.orderedQty);
  if (qty.lte(0)) {
    throw new Error(
      `Ordered quantity for "${line.itemName}" must be positive.`,
    );
  }
  const rate = dec(line.rate);
  if (rate.lt(0)) {
    throw new Error(`Rate for "${line.itemName}" cannot be negative.`);
  }
  let discount = round2(dec(line.discount ?? "0"));
  if (line.discountType) {
    const res = computeLineDiscount({
      qty: line.orderedQty,
      rate: line.rate,
      discountType: line.discountType,
      discountValue: line.discountValue ?? line.discount ?? "0",
      freeQty: line.freeQty ?? null,
    });
    discount = round2(dec(res.discountAmount));
  }
  const taxable = round2(Decimal.max(ZERO, qty.times(rate).minus(discount)));
  const gstRate = dec(line.gstRate ?? "0");
  const taxAmount = round2(taxable.times(gstRate).div(100));
  const lineTotal = round2(taxable.plus(taxAmount));
  return {
    orderedQty: qtyStr(qty),
    rate: rateStr(rate),
    discount: moneyStr(discount),
    gstRate: formatMoney(gstRate),
    taxAmount: moneyStr(taxAmount),
    lineTotal: moneyStr(lineTotal),
    taxable,
    taxDec: taxAmount,
    totalDec: lineTotal,
  };
}

export async function listPurchaseOrders(
  scope: ReportScope,
  options?: { status?: string; supplierAccountId?: string; limit?: number },
): Promise<PurchaseOrderSummary[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const limit = Math.min(200, Math.max(1, options?.limit ?? 100));
    const rows = await tx.execute<{
      id: string;
      po_number: string;
      po_date: string;
      expected_delivery_date: string | null;
      supplier_account_id: string;
      supplier_name: string;
      supplier_gstin: string | null;
      status: PoStatus;
      approval_required: boolean;
      subtotal: string;
      tax_total: string;
      total_amount: string;
      ordered_qty_total: string;
      received_qty_total: string;
      billed_qty_total: string;
      grn_count: number;
      created_at: string;
    }>(sql`
      SELECT po.id::text,
             po.po_number,
             po.po_date::text,
             po.expected_delivery_date::text,
             po.supplier_account_id::text,
             po.supplier_name,
             po.supplier_gstin,
             po.status,
             po.approval_required,
             po.subtotal::text,
             po.tax_total::text,
             po.total_amount::text,
             COALESCE((SELECT SUM(l.ordered_qty) FROM purchase_order_line l WHERE l.purchase_order_id = po.id), 0)::text AS ordered_qty_total,
             COALESCE((SELECT SUM(l.received_qty) FROM purchase_order_line l WHERE l.purchase_order_id = po.id), 0)::text AS received_qty_total,
             COALESCE((SELECT SUM(l.billed_qty) FROM purchase_order_line l WHERE l.purchase_order_id = po.id), 0)::text AS billed_qty_total,
             COALESCE((
               SELECT COUNT(DISTINCT g.id)
               FROM goods_receipt_note g
               LEFT JOIN grn_purchase_order gpo
                 ON gpo.grn_id = g.id AND gpo.company_id = g.company_id
               WHERE g.company_id = po.company_id
                 AND g.status <> 'cancelled'
                 AND (g.purchase_order_id = po.id OR gpo.purchase_order_id = po.id)
             ), 0)::int AS grn_count,
             po.created_at::text
      FROM purchase_order po
      WHERE po.company_id = ${scope.companyId}::uuid
        ${options?.status ? sql`AND po.status = ${options.status}` : sql``}
        ${options?.supplierAccountId ? sql`AND po.supplier_account_id = ${options.supplierAccountId}::uuid` : sql``}
      ORDER BY po.po_date DESC, po.created_at DESC
      LIMIT ${limit}
    `);

    return rows.map((r) => ({
      id: r.id,
      poNumber: r.po_number,
      poDate: r.po_date as IsoDate,
      expectedDeliveryDate: r.expected_delivery_date as IsoDate | null,
      supplierAccountId: r.supplier_account_id,
      supplierName: r.supplier_name,
      supplierGstin: r.supplier_gstin,
      status: r.status,
      approvalRequired: r.approval_required,
      subtotal: moneyStr(dec(r.subtotal)),
      taxTotal: moneyStr(dec(r.tax_total)),
      totalAmount: moneyStr(dec(r.total_amount)),
      orderedQtyTotal: qtyStr(dec(r.ordered_qty_total)),
      receivedQtyTotal: qtyStr(dec(r.received_qty_total)),
      billedQtyTotal: qtyStr(dec(r.billed_qty_total)),
      grnCount: r.grn_count,
      createdAt: r.created_at,
    }));
  });
}

export async function getPurchaseOrder(
  scope: ReportScope,
  poId: string,
): Promise<PurchaseOrderDetail | null> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const headers = await tx.execute<{
      id: string;
      po_number: string;
      po_date: string;
      expected_delivery_date: string | null;
      supplier_account_id: string;
      supplier_name: string;
      supplier_gstin: string | null;
      place_of_supply: string | null;
      reference_no: string | null;
      delivery_godown_id: string | null;
      delivery_godown_name: string | null;
      cost_centre_id: string | null;
      profit_centre_id: string | null;
      payment_terms: string | null;
      notes: string | null;
      status: PoStatus;
      approval_required: boolean;
      approved_by: string | null;
      approved_at: string | null;
      cancelled_by: string | null;
      cancelled_at: string | null;
      cancel_reason: string | null;
      subtotal: string;
      tax_total: string;
      total_amount: string;
      created_at: string;
    }>(sql`
      SELECT po.id::text, po.po_number, po.po_date::text, po.expected_delivery_date::text,
             po.supplier_account_id::text, po.supplier_name, po.supplier_gstin,
             po.place_of_supply, po.reference_no, po.delivery_godown_id::text,
             g.name AS delivery_godown_name,
             po.cost_centre_id::text, po.profit_centre_id::text,
             po.payment_terms, po.notes,
             po.status, po.approval_required, po.approved_by, po.approved_at::text,
             po.cancelled_by, po.cancelled_at::text, po.cancel_reason,
             po.subtotal::text, po.tax_total::text, po.total_amount::text, po.created_at::text
      FROM purchase_order po
      LEFT JOIN godown g ON g.id = po.delivery_godown_id
      WHERE po.company_id = ${scope.companyId}::uuid AND po.id = ${poId}::uuid
      LIMIT 1
    `);
    const h = headers[0];
    if (!h) return null;

    const lineRows = await tx.execute<{
      id: string;
      line_no: number;
      stock_item_id: string | null;
      item_name: string;
      hsn_sac: string | null;
      unit_symbol: string | null;
      entered_qty: string | null;
      entered_unit_id: string | null;
      entered_unit_symbol: string | null;
      conversion_factor: string | null;
      base_qty: string | null;
      rate_per_entered_unit: string | null;
      ordered_qty: string;
      received_qty: string;
      billed_qty: string;
      rate: string;
      discount: string;
      discount_type: string | null;
      discount_value: string | null;
      free_qty: string | null;
      gst_rate: string;
      tax_amount: string;
      line_total: string;
      godown_id: string | null;
      godown_name: string | null;
      cost_centre_id: string | null;
      profit_centre_id: string | null;
      allocations_json: ProcurementAllocationEntry[] | null;
      notes: string | null;
    }>(sql`
      SELECT l.id::text, l.line_no, l.stock_item_id::text, l.item_name,
             l.hsn_sac, l.unit_symbol,
             l.entered_qty::text, l.entered_unit_id::text,
             l.entered_unit_symbol, l.conversion_factor::text,
             l.base_qty::text, l.rate_per_entered_unit::text,
             l.ordered_qty::text, l.received_qty::text, l.billed_qty::text,
             l.rate::text, l.discount::text,
             l.discount_type, l.discount_value::text, l.free_qty::text,
             l.gst_rate::text,
             l.tax_amount::text, l.line_total::text,
             l.godown_id::text, g.name AS godown_name,
             l.cost_centre_id::text, l.profit_centre_id::text, l.allocations_json,
             l.notes
      FROM purchase_order_line l
      LEFT JOIN godown g ON g.id = l.godown_id
      WHERE l.company_id = ${scope.companyId}::uuid AND l.purchase_order_id = ${poId}::uuid
      ORDER BY l.line_no ASC
    `);

    const grnRows = await tx.execute<{
      id: string;
      grn_number: string;
      grn_date: string;
      status: GrnStatus;
      accepted_qty_total: string;
      rejected_qty_total: string;
    }>(sql`
      SELECT g.id::text, g.grn_number, g.grn_date::text, g.status,
             COALESCE((SELECT SUM(gl.accepted_qty) FROM grn_line gl WHERE gl.grn_id = g.id), 0)::text AS accepted_qty_total,
             COALESCE((SELECT SUM(gl.rejected_qty) FROM grn_line gl WHERE gl.grn_id = g.id), 0)::text AS rejected_qty_total
      FROM goods_receipt_note g
      WHERE g.company_id = ${scope.companyId}::uuid
        AND (
          g.purchase_order_id = ${poId}::uuid
          OR EXISTS (
            SELECT 1 FROM grn_purchase_order gpo
            WHERE gpo.company_id = g.company_id
              AND gpo.grn_id = g.id
              AND gpo.purchase_order_id = ${poId}::uuid
          )
        )
      ORDER BY g.grn_date DESC, g.created_at DESC
    `);

    const billRows = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      date: string;
      total_amount: string;
    }>(sql`
      SELECT v.id::text AS voucher_id, v.voucher_number, v.date::text, v.total_amount::text
      FROM voucher v
      LEFT JOIN purchase_bill_match m
        ON m.purchase_voucher_id = v.id
        AND COALESCE(m.is_reversed, false) = false
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.is_cancelled = false
        AND (v.purchase_order_id = ${poId}::uuid OR m.purchase_order_id = ${poId}::uuid)
      GROUP BY v.id, v.voucher_number, v.date, v.total_amount
      ORDER BY v.date DESC
    `);

    const orderedQtyTotal = lineRows.reduce(
      (s, r) => s.plus(r.ordered_qty),
      ZERO,
    );
    const receivedQtyTotal = lineRows.reduce(
      (s, r) => s.plus(r.received_qty),
      ZERO,
    );
    const billedQtyTotal = lineRows.reduce(
      (s, r) => s.plus(r.billed_qty),
      ZERO,
    );

    return {
      id: h.id,
      poNumber: h.po_number,
      poDate: h.po_date as IsoDate,
      expectedDeliveryDate: h.expected_delivery_date as IsoDate | null,
      supplierAccountId: h.supplier_account_id,
      supplierName: h.supplier_name,
      supplierGstin: h.supplier_gstin,
      placeOfSupply: h.place_of_supply,
      referenceNo: h.reference_no,
      deliveryGodownId: h.delivery_godown_id,
      deliveryGodownName: h.delivery_godown_name,
      costCentreId: h.cost_centre_id,
      profitCentreId: h.profit_centre_id,
      paymentTerms: h.payment_terms,
      notes: h.notes,
      status: h.status,
      approvalRequired: h.approval_required,
      approvedBy: h.approved_by,
      approvedAt: h.approved_at,
      cancelledBy: h.cancelled_by,
      cancelledAt: h.cancelled_at,
      cancelReason: h.cancel_reason,
      subtotal: moneyStr(dec(h.subtotal)),
      taxTotal: moneyStr(dec(h.tax_total)),
      totalAmount: moneyStr(dec(h.total_amount)),
      orderedQtyTotal: qtyStr(orderedQtyTotal),
      receivedQtyTotal: qtyStr(receivedQtyTotal),
      billedQtyTotal: qtyStr(billedQtyTotal),
      grnCount: grnRows.filter((g) => g.status !== "cancelled").length,
      createdAt: h.created_at,
      lines: lineRows.map((l) => ({
        id: l.id,
        lineNo: l.line_no,
        stockItemId: l.stock_item_id,
        itemName: l.item_name,
        hsnSac: l.hsn_sac,
        unitSymbol: l.unit_symbol ?? l.entered_unit_symbol,
        enteredQty: l.entered_qty ?? l.ordered_qty,
        enteredUnitId: l.entered_unit_id,
        enteredUnitSymbol: l.entered_unit_symbol ?? l.unit_symbol,
        conversionFactor: l.conversion_factor ?? "1.000000",
        baseQty: l.base_qty ?? l.ordered_qty,
        ratePerEnteredUnit: l.rate_per_entered_unit ?? l.rate,
        orderedQty: qtyStr(dec(l.ordered_qty)),
        receivedQty: qtyStr(dec(l.received_qty)),
        billedQty: qtyStr(dec(l.billed_qty)),
        pendingReceiveQty: qtyStr(
          Decimal.max(ZERO, dec(l.ordered_qty).minus(l.received_qty)),
        ),
        pendingBillQty: qtyStr(
          Decimal.max(ZERO, dec(l.ordered_qty).minus(l.billed_qty)),
        ),
        rate: rateStr(dec(l.rate)),
        discount: moneyStr(dec(l.discount)),
        discountType:
          (l.discount_type as
            "percent" | "flat" | "per_unit" | "free_qty" | null) ?? null,
        discountValue: l.discount_value ?? null,
        freeQty: l.free_qty ? qtyStr(dec(l.free_qty)) : null,
        gstRate: formatMoney(dec(l.gst_rate)),
        taxAmount: moneyStr(dec(l.tax_amount)),
        lineTotal: moneyStr(dec(l.line_total)),
        godownId: l.godown_id,
        godownName: l.godown_name,
        costCentreId: l.cost_centre_id,
        profitCentreId: l.profit_centre_id,
        allocationsJson: l.allocations_json,
        notes: l.notes,
      })),
      linkedGrns: grnRows.map((g) => ({
        id: g.id,
        grnNumber: g.grn_number,
        grnDate: g.grn_date as IsoDate,
        status: g.status,
        acceptedQtyTotal: qtyStr(dec(g.accepted_qty_total)),
        rejectedQtyTotal: qtyStr(dec(g.rejected_qty_total)),
      })),
      linkedBills: billRows.map((b) => ({
        voucherId: b.voucher_id,
        voucherNumber: b.voucher_number,
        date: b.date as IsoDate,
        totalAmount: moneyStr(dec(b.total_amount)),
      })),
    };
  });
}

export async function createPurchaseOrder(
  scope: ReportScope,
  input: CreatePurchaseOrderInput,
): Promise<PurchaseOrderDetail> {
  const poDate = assertIsoDate(input.poDate, "PO date");
  if (!input.lines.length) {
    throw new Error("Add at least one line item to the purchase order.");
  }

  const { poId, budgetWarnings } = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      await assertPeriodNotLocked(tx, scope.companyId, poDate);
      const [supplier] = await tx
        .select({
          id: schema.account.id,
          name: schema.account.name,
          gstin: schema.account.gstin,
          stateCode: schema.account.stateCode,
        })
        .from(schema.account)
        .where(
          and(
            eq(schema.account.companyId, scope.companyId),
            eq(schema.account.id, input.supplierAccountId),
          ),
        )
        .limit(1);
      if (!supplier) {
        throw new Error("Selected supplier account was not found.");
      }

      const computedLines = input.lines.map((l, idx) => ({
        lineNo: idx + 1,
        raw: l,
        calc: computePoLineAmounts(l),
      }));

      const subtotal = computedLines.reduce(
        (s, l) => s.plus(l.calc.taxable),
        ZERO,
      );
      const taxTotal = computedLines.reduce(
        (s, l) => s.plus(l.calc.taxDec),
        ZERO,
      );
      const totalAmount = subtotal.plus(taxTotal);

      const settings = await getProcurementSettingsInTx(tx, scope.companyId);
      const needsApproval =
        settings.poApprovalEnabled &&
        totalAmount.gte(dec(settings.poApprovalThreshold));

      let status: PoStatus = "draft";
      if (input.submitForApproval !== false) {
        status = needsApproval ? "pending_approval" : "approved";
      }

      let warnings: string[] = [];
      await validateProcurementCpcInTx(
        tx,
        scope.companyId,
        poDate,
        input.costCentreId ?? null,
        input.profitCentreId ?? null,
        computedLines.map((l) => ({
          costCentreId: l.raw.costCentreId ?? null,
          profitCentreId: l.raw.profitCentreId ?? null,
          allocationsJson: l.raw.allocationsJson ?? null,
        })),
      );
      if (status !== "draft") {
        const budgetEval = await evaluateBudgetControlInTx(tx, scope, {
          postingDate: poDate,
          sourceType: "purchase_order",
          sourceRef: input.poNumber ?? undefined,
          budgetOverrideReason: input.budgetOverrideReason ?? null,
          entries: buildPoBudgetEntries(
            input.costCentreId ?? null,
            input.profitCentreId ?? null,
            computedLines.map((l) => ({
              taxablePaise: moneyToPaise(formatMoney(l.calc.taxable)),
              costCentreId: l.raw.costCentreId ?? null,
              profitCentreId: l.raw.profitCentreId ?? null,
              allocationsJson: l.raw.allocationsJson ?? null,
            })),
          ),
        });
        warnings = budgetEval.warnings;
      }

      const poNumber =
        input.poNumber?.trim() ||
        (await allocateDocumentNumber(
          tx,
          scope.companyId,
          "purchase_order",
          poDate,
        ));

      const godownPolicy = await resolveCompanyGodownPolicy(
        tx,
        scope.companyId,
      );
      const validGodownIds = new Set(godownPolicy.godowns.map((g) => g.id));
      let resolvedDeliveryGodownId = input.deliveryGodownId || null;
      if (
        resolvedDeliveryGodownId &&
        !validGodownIds.has(resolvedDeliveryGodownId)
      ) {
        throw new Error(
          "Selected delivery godown does not belong to this company.",
        );
      }
      if (resolvedDeliveryGodownId) {
        await assertGodownAllowsDirectPostingInTx(
          tx,
          scope.companyId,
          resolvedDeliveryGodownId,
        );
      }
      const directPostableGodowns = godownPolicy.godowns.filter(
        (g) => g.allowDirectStock && g.isActive,
      );
      if (
        !godownPolicy.isMultiGodown &&
        !resolvedDeliveryGodownId &&
        directPostableGodowns.length === 1
      ) {
        resolvedDeliveryGodownId = directPostableGodowns[0]!.id;
      }
      const stockItemIds = Array.from(
        new Set(
          computedLines
            .map((l) => l.raw.stockItemId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      const itemTypeById = new Map<string, string | null>();
      if (stockItemIds.length > 0) {
        const itemTypeRows = await tx
          .select({
            id: schema.stockItem.id,
            itemType: schema.stockItem.itemType,
          })
          .from(schema.stockItem)
          .where(
            and(
              eq(schema.stockItem.companyId, scope.companyId),
              inArray(schema.stockItem.id, stockItemIds),
            ),
          );
        for (const r of itemTypeRows) {
          itemTypeById.set(r.id, r.itemType);
        }
      }
      if (godownPolicy.isMultiGodown) {
        const missingLineGodown = computedLines.find((item) => {
          const requiresGodown =
            !item.raw.stockItemId ||
            isStockTrackedItem(itemTypeById.get(item.raw.stockItemId));
          return (
            requiresGodown && !(item.raw.godownId || resolvedDeliveryGodownId)
          );
        });
        if (missingLineGodown) {
          throw new Error(
            `Select a delivery godown (or a line godown for "${missingLineGodown.raw.itemName}") before submitting this purchase order.`,
          );
        }
      }

      const [createdPo] = await tx
        .insert(schema.purchaseOrder)
        .values({
          companyId: scope.companyId,
          poNumber,
          poDate,
          expectedDeliveryDate: input.expectedDeliveryDate || null,
          supplierAccountId: supplier.id,
          supplierName: supplier.name,
          supplierGstin: supplier.gstin ?? null,
          placeOfSupply: input.placeOfSupply ?? supplier.stateCode ?? null,
          referenceNo: input.referenceNo?.trim() || null,
          deliveryGodownId: resolvedDeliveryGodownId,
          costCentreId: input.costCentreId || null,
          profitCentreId: input.profitCentreId || null,
          internalOrderId: input.internalOrderId || null,
          paymentTerms: input.paymentTerms?.trim() || null,
          creditDays: parsePaymentTermsToDays(input.paymentTerms),
          notes: input.notes?.trim() || null,
          status,
          approvalRequired: needsApproval,
          approvedBy:
            status === "approved" && !needsApproval ? scope.userId : null,
          approvedAt:
            status === "approved" && !needsApproval
              ? getActiveClockNow()
              : null,
          subtotal: moneyStr(subtotal),
          taxTotal: moneyStr(taxTotal),
          totalAmount: moneyStr(totalAmount),
          createdBy: scope.userId,
          createdAt: getActiveClockNow(),
          updatedAt: getActiveClockNow(),
        })
        .returning({ id: schema.purchaseOrder.id });

      const poLineSnapshots = await resolveBatchLineConversionSnapshotsInTx(
        tx,
        scope.companyId,
        computedLines.map((item) => ({
          stockItemId: item.raw.stockItemId,
          enteredQty: item.raw.enteredQty ?? item.calc.orderedQty,
          enteredUnitId: item.raw.enteredUnitId ?? null,
          enteredUnitSymbol:
            item.raw.enteredUnitSymbol ?? item.raw.unitSymbol ?? null,
          ratePerEnteredUnit: item.raw.ratePerEnteredUnit ?? item.calc.rate,
          explicitFactor: item.raw.conversionFactor ?? null,
        })),
      );

      for (let cIdx = 0; cIdx < computedLines.length; cIdx += 1) {
        const item = computedLines[cIdx]!;
        const snap = poLineSnapshots[cIdx]!;
        const lineRequiresGodown =
          !item.raw.stockItemId ||
          isStockTrackedItem(itemTypeById.get(item.raw.stockItemId));
        const lineGodownId =
          item.raw.godownId ||
          (lineRequiresGodown ? resolvedDeliveryGodownId : null) ||
          null;
        if (lineGodownId && !validGodownIds.has(lineGodownId)) {
          throw new Error(
            `Selected godown for "${item.raw.itemName}" does not belong to this company.`,
          );
        }
        if (lineGodownId) {
          await assertGodownAllowsDirectPostingInTx(
            tx,
            scope.companyId,
            lineGodownId,
          );
        }
        const scaledLineAllocs =
          Array.isArray(item.raw.allocationsJson) &&
          item.raw.allocationsJson.length > 0
            ? rescaleCostCentreAllocations({
                allocations: item.raw
                  .allocationsJson as PickupAllocationDraft[],
                targetAmountPaise: moneyToPaise(moneyStr(item.calc.taxable)),
                fallbackCostCentreId:
                  item.raw.costCentreId ?? input.costCentreId ?? null,
              })
            : null;
        await tx.insert(schema.purchaseOrderLine).values({
          companyId: scope.companyId,
          purchaseOrderId: createdPo!.id,
          lineNo: item.lineNo,
          stockItemId: item.raw.stockItemId || null,
          itemName: item.raw.itemName.trim(),
          hsnSac: item.raw.hsnSac?.trim() || null,
          unitSymbol:
            item.raw.unitSymbol?.trim() || snap.enteredUnitSymbol || null,
          enteredQty: snap.enteredQty,
          enteredUnitId: snap.enteredUnitId,
          enteredUnitSymbol: snap.enteredUnitSymbol,
          conversionFactor: snap.conversionFactorToBase,
          baseQty: snap.baseQty,
          ratePerEnteredUnit: snap.ratePerEnteredUnit,
          orderedQty: item.calc.orderedQty,
          rate: item.calc.rate,
          discount: item.calc.discount,
          discountType: item.raw.discountType ?? null,
          discountValue: item.raw.discountValue?.trim() || null,
          freeQty: item.raw.freeQty?.trim() || "0.0000",
          gstRate: item.calc.gstRate,
          taxAmount: item.calc.taxAmount,
          lineTotal: item.calc.lineTotal,
          godownId: lineGodownId,
          costCentreId:
            item.raw.costCentreId ||
            scaledLineAllocs?.[0]?.costCentreId ||
            input.costCentreId ||
            null,
          profitCentreId:
            item.raw.profitCentreId || input.profitCentreId || null,
          allocationsJson: scaledLineAllocs ?? item.raw.allocationsJson ?? null,
          internalOrderId:
            item.raw.internalOrderId || input.internalOrderId || null,
          notes: item.raw.notes?.trim() || null,
        });
      }

      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "CREATE_PURCHASE_ORDER",
        entityType: "purchase_order",
        entityId: createdPo!.id,
        changes: {
          poNumber,
          supplierName: supplier.name,
          status,
          totalAmount: moneyStr(totalAmount),
        },
      });

      return { poId: createdPo!.id, budgetWarnings: warnings };
    },
  );

  const detail = (await getPurchaseOrder(scope, poId))!;
  return budgetWarnings.length > 0 ? { ...detail, budgetWarnings } : detail;
}

export async function updatePurchaseOrder(
  scope: ReportScope,
  poId: string,
  input: CreatePurchaseOrderInput,
): Promise<PurchaseOrderDetail> {
  const poDate = assertIsoDate(input.poDate, "PO date");
  if (!input.lines.length) {
    throw new Error("Add at least one line item to the purchase order.");
  }

  let budgetWarnings: string[] = [];
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.purchaseOrder)
      .where(
        and(
          eq(schema.purchaseOrder.companyId, scope.companyId),
          eq(schema.purchaseOrder.id, poId),
        ),
      )
      .for("update");
    if (!existing) throw new Error("Purchase order not found.");
    if (
      existing.status === "partially_received" ||
      existing.status === "fully_received" ||
      existing.status === "closed" ||
      existing.status === "cancelled"
    ) {
      throw new Error(
        `Purchase order ${existing.poNumber} is ${existing.status.replace(/_/g, " ")} and can no longer be edited.`,
      );
    }

    await assertPeriodNotLocked(tx, scope.companyId, poDate);

    const [supplier] = await tx
      .select({
        id: schema.account.id,
        name: schema.account.name,
        gstin: schema.account.gstin,
        stateCode: schema.account.stateCode,
      })
      .from(schema.account)
      .where(
        and(
          eq(schema.account.companyId, scope.companyId),
          eq(schema.account.id, input.supplierAccountId),
        ),
      )
      .limit(1);
    if (!supplier) throw new Error("Selected supplier account was not found.");

    const computedLines = input.lines.map((l, idx) => ({
      lineNo: idx + 1,
      raw: l,
      calc: computePoLineAmounts(l),
    }));
    const subtotal = computedLines.reduce(
      (s, l) => s.plus(l.calc.taxable),
      ZERO,
    );
    const taxTotal = computedLines.reduce(
      (s, l) => s.plus(l.calc.taxDec),
      ZERO,
    );
    const totalAmount = subtotal.plus(taxTotal);

    const settings = await getProcurementSettingsInTx(tx, scope.companyId);
    const needsApproval =
      settings.poApprovalEnabled &&
      totalAmount.gte(dec(settings.poApprovalThreshold));

    let nextStatus: PoStatus = existing.status as PoStatus;
    if (input.submitForApproval === false) {
      nextStatus = "draft";
    } else if (
      input.submitForApproval === true ||
      existing.status !== "draft"
    ) {
      nextStatus = needsApproval ? "pending_approval" : "approved";
    }

    const godownPolicy = await resolveCompanyGodownPolicy(tx, scope.companyId);
    const validGodownIds = new Set(godownPolicy.godowns.map((g) => g.id));
    const directPostableGodowns = godownPolicy.godowns.filter(
      (g) => g.allowDirectStock && g.isActive,
    );
    const resolvedHeaderGodownId =
      input.deliveryGodownId ||
      (!godownPolicy.isMultiGodown
        ? (directPostableGodowns[0]?.id ?? null)
        : null);

    if (resolvedHeaderGodownId && !validGodownIds.has(resolvedHeaderGodownId)) {
      throw new Error(
        "Selected delivery godown does not belong to this company.",
      );
    }
    if (resolvedHeaderGodownId) {
      await assertGodownAllowsDirectPostingInTx(
        tx,
        scope.companyId,
        resolvedHeaderGodownId,
      );
    }
    const updateStockItemIds = Array.from(
      new Set(
        computedLines
          .map((l) => l.raw.stockItemId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const updateItemTypeById = new Map<string, string | null>();
    if (updateStockItemIds.length > 0) {
      const itemTypeRows = await tx
        .select({
          id: schema.stockItem.id,
          itemType: schema.stockItem.itemType,
        })
        .from(schema.stockItem)
        .where(
          and(
            eq(schema.stockItem.companyId, scope.companyId),
            inArray(schema.stockItem.id, updateStockItemIds),
          ),
        );
      for (const r of itemTypeRows) {
        updateItemTypeById.set(r.id, r.itemType);
      }
    }
    for (const item of computedLines) {
      const lineRequiresGodown =
        !item.raw.stockItemId ||
        isStockTrackedItem(updateItemTypeById.get(item.raw.stockItemId));
      const targetLineGodown =
        item.raw.godownId ||
        (lineRequiresGodown ? resolvedHeaderGodownId : null) ||
        null;
      if (
        godownPolicy.isMultiGodown &&
        lineRequiresGodown &&
        !targetLineGodown
      ) {
        throw new Error(
          `Select a delivery godown for "${item.raw.itemName}" before saving this purchase order.`,
        );
      }
      if (targetLineGodown && !validGodownIds.has(targetLineGodown)) {
        throw new Error(
          `Selected godown for "${item.raw.itemName}" does not belong to this company.`,
        );
      }
      if (targetLineGodown) {
        await assertGodownAllowsDirectPostingInTx(
          tx,
          scope.companyId,
          targetLineGodown,
        );
      }
    }

    await validateProcurementCpcInTx(
      tx,
      scope.companyId,
      poDate,
      input.costCentreId ?? existing.costCentreId ?? null,
      input.profitCentreId ?? existing.profitCentreId ?? null,
      computedLines.map((l) => ({
        costCentreId: l.raw.costCentreId ?? null,
        profitCentreId: l.raw.profitCentreId ?? null,
        allocationsJson: l.raw.allocationsJson ?? null,
      })),
    );

    if (nextStatus !== "draft") {
      const budgetEval = await evaluateBudgetControlInTx(tx, scope, {
        postingDate: poDate,
        sourceType: "purchase_order",
        sourceRef: existing.poNumber,
        budgetOverrideReason: input.budgetOverrideReason ?? null,
        excludePoId: poId,
        entries: buildPoBudgetEntries(
          input.costCentreId ?? existing.costCentreId ?? null,
          input.profitCentreId ?? existing.profitCentreId ?? null,
          computedLines.map((l) => ({
            taxablePaise: moneyToPaise(formatMoney(l.calc.taxable)),
            costCentreId: l.raw.costCentreId ?? null,
            profitCentreId: l.raw.profitCentreId ?? null,
            allocationsJson: l.raw.allocationsJson ?? null,
          })),
        ),
      });
      budgetWarnings = budgetEval.warnings;
    }

    await tx
      .update(schema.purchaseOrder)
      .set({
        poDate,
        expectedDeliveryDate: input.expectedDeliveryDate || null,
        supplierAccountId: supplier.id,
        supplierName: supplier.name,
        supplierGstin: supplier.gstin ?? null,
        placeOfSupply: input.placeOfSupply ?? supplier.stateCode ?? null,
        referenceNo: input.referenceNo?.trim() || null,
        deliveryGodownId: resolvedHeaderGodownId,
        costCentreId: input.costCentreId ?? existing.costCentreId ?? null,
        profitCentreId: input.profitCentreId ?? existing.profitCentreId ?? null,
        internalOrderId:
          input.internalOrderId ?? existing.internalOrderId ?? null,
        paymentTerms: input.paymentTerms?.trim() || null,
        creditDays: parsePaymentTermsToDays(input.paymentTerms),
        notes: input.notes?.trim() || null,
        status: nextStatus,
        approvalRequired: needsApproval,
        approvedBy:
          nextStatus === "approved" && !needsApproval
            ? (existing.approvedBy ?? scope.userId)
            : null,
        approvedAt:
          nextStatus === "approved" && !needsApproval
            ? (existing.approvedAt ?? getActiveClockNow())
            : null,
        subtotal: moneyStr(subtotal),
        taxTotal: moneyStr(taxTotal),
        totalAmount: moneyStr(totalAmount),
        updatedAt: getActiveClockNow(),
      })
      .where(eq(schema.purchaseOrder.id, poId));

    await tx
      .delete(schema.purchaseOrderLine)
      .where(eq(schema.purchaseOrderLine.purchaseOrderId, poId));

    const updateSnapshots = await resolveBatchLineConversionSnapshotsInTx(
      tx,
      scope.companyId,
      computedLines.map((item) => ({
        stockItemId: item.raw.stockItemId,
        enteredQty: item.raw.enteredQty ?? item.calc.orderedQty,
        enteredUnitId: item.raw.enteredUnitId ?? null,
        enteredUnitSymbol:
          item.raw.enteredUnitSymbol ?? item.raw.unitSymbol ?? null,
        ratePerEnteredUnit: item.raw.ratePerEnteredUnit ?? item.calc.rate,
        explicitFactor: item.raw.conversionFactor ?? null,
      })),
    );

    for (let uIdx = 0; uIdx < computedLines.length; uIdx += 1) {
      const item = computedLines[uIdx]!;
      const snap = updateSnapshots[uIdx]!;
      const scaledLineAllocs =
        Array.isArray(item.raw.allocationsJson) &&
        item.raw.allocationsJson.length > 0
          ? rescaleCostCentreAllocations({
              allocations: item.raw.allocationsJson as PickupAllocationDraft[],
              targetAmountPaise: moneyToPaise(moneyStr(item.calc.taxable)),
              fallbackCostCentreId:
                item.raw.costCentreId ??
                input.costCentreId ??
                existing.costCentreId ??
                null,
            })
          : null;
      await tx.insert(schema.purchaseOrderLine).values({
        companyId: scope.companyId,
        purchaseOrderId: poId,
        lineNo: item.lineNo,
        stockItemId: item.raw.stockItemId || null,
        itemName: item.raw.itemName.trim(),
        hsnSac: item.raw.hsnSac?.trim() || null,
        unitSymbol:
          item.raw.unitSymbol?.trim() || snap.enteredUnitSymbol || null,
        enteredQty: snap.enteredQty,
        enteredUnitId: snap.enteredUnitId,
        enteredUnitSymbol: snap.enteredUnitSymbol,
        conversionFactor: snap.conversionFactorToBase,
        baseQty: snap.baseQty,
        ratePerEnteredUnit: snap.ratePerEnteredUnit,
        orderedQty: item.calc.orderedQty,
        rate: item.calc.rate,
        discount: item.calc.discount,
        discountType: item.raw.discountType ?? null,
        discountValue: item.raw.discountValue?.trim() || null,
        freeQty: item.raw.freeQty?.trim() || "0.0000",
        gstRate: item.calc.gstRate,
        taxAmount: item.calc.taxAmount,
        lineTotal: item.calc.lineTotal,
        godownId:
          item.raw.godownId ||
          (!item.raw.stockItemId ||
          isStockTrackedItem(updateItemTypeById.get(item.raw.stockItemId))
            ? resolvedHeaderGodownId
            : null) ||
          null,
        costCentreId:
          item.raw.costCentreId ??
          scaledLineAllocs?.[0]?.costCentreId ??
          input.costCentreId ??
          existing.costCentreId ??
          null,
        profitCentreId:
          item.raw.profitCentreId ??
          input.profitCentreId ??
          existing.profitCentreId ??
          null,
        allocationsJson: scaledLineAllocs ?? item.raw.allocationsJson ?? null,
        internalOrderId:
          item.raw.internalOrderId ??
          input.internalOrderId ??
          existing.internalOrderId ??
          null,
        notes: item.raw.notes?.trim() || null,
      });
    }

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "UPDATE_PURCHASE_ORDER",
      entityType: "purchase_order",
      entityId: poId,
      changes: {
        poNumber: existing.poNumber,
        beforeStatus: existing.status,
        afterStatus: nextStatus,
        totalAmount: moneyStr(totalAmount),
      },
    });
  });

  const updatedDetail = (await getPurchaseOrder(scope, poId))!;
  return budgetWarnings.length > 0
    ? { ...updatedDetail, budgetWarnings }
    : updatedDetail;
}

export async function approvePurchaseOrder(
  scope: ReportScope,
  poId: string,
  opts?: { budgetOverrideReason?: string | null },
): Promise<PurchaseOrderDetail> {
  let budgetWarnings: string[] = [];
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [po] = await tx
      .select()
      .from(schema.purchaseOrder)
      .where(
        and(
          eq(schema.purchaseOrder.companyId, scope.companyId),
          eq(schema.purchaseOrder.id, poId),
        ),
      )
      .for("update");
    if (!po) throw new Error("Purchase order not found.");
    if (po.status !== "draft" && po.status !== "pending_approval") {
      throw new Error(`Purchase order ${po.poNumber} is already ${po.status}.`);
    }

    const policyRows = await tx.execute<{ maker_checker_enabled: boolean }>(sql`
      SELECT maker_checker_enabled FROM company_security_policy
      WHERE company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);
    const membershipRows = await tx.execute<{ role: string }>(sql`
      SELECT role FROM membership
      WHERE company_id = ${scope.companyId}::uuid AND user_id = ${scope.userId} AND is_active = true
      LIMIT 1
    `);
    const role = membershipRows[0]?.role ?? "viewer";
    if (!["owner", "admin", "accountant"].includes(role)) {
      throw new Error(
        "Only Owners, Admins, or Accountants can approve purchase orders.",
      );
    }
    if (
      policyRows[0]?.maker_checker_enabled &&
      po.createdBy === scope.userId &&
      role !== "owner"
    ) {
      throw new Error(
        "Maker-checker policy prevents self-approval of your own purchase order.",
      );
    }

    const poLines = await tx
      .select()
      .from(schema.purchaseOrderLine)
      .where(eq(schema.purchaseOrderLine.purchaseOrderId, poId));
    const budgetEval = await evaluateBudgetControlInTx(tx, scope, {
      postingDate: String(po.poDate).slice(0, 10) as IsoDate,
      sourceType: "purchase_order",
      sourceRef: po.poNumber,
      budgetOverrideReason: opts?.budgetOverrideReason ?? null,
      excludePoId: poId,
      entries: buildPoBudgetEntries(
        po.costCentreId,
        po.profitCentreId,
        poLines.map((l) => ({
          taxablePaise: Math.max(
            0,
            moneyToPaise(l.lineTotal) - moneyToPaise(l.taxAmount),
          ),
          costCentreId: l.costCentreId,
          profitCentreId: l.profitCentreId,
          allocationsJson: l.allocationsJson,
        })),
      ),
    });
    budgetWarnings = budgetEval.warnings;

    await tx
      .update(schema.purchaseOrder)
      .set({
        status: "approved",
        approvedBy: scope.userId,
        approvedAt: getActiveClockNow(),
        updatedAt: getActiveClockNow(),
      })
      .where(eq(schema.purchaseOrder.id, poId));

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "APPROVE_PURCHASE_ORDER",
      entityType: "purchase_order",
      entityId: poId,
      changes: { poNumber: po.poNumber, totalAmount: po.totalAmount },
    });
  });

  const approvedDetail = (await getPurchaseOrder(scope, poId))!;
  return budgetWarnings.length > 0
    ? { ...approvedDetail, budgetWarnings }
    : approvedDetail;
}

export async function closeOrCancelPurchaseOrder(
  scope: ReportScope,
  poId: string,
  action: "close" | "cancel",
  reason?: string | null,
): Promise<PurchaseOrderDetail> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [po] = await tx
      .select()
      .from(schema.purchaseOrder)
      .where(
        and(
          eq(schema.purchaseOrder.companyId, scope.companyId),
          eq(schema.purchaseOrder.id, poId),
        ),
      )
      .for("update");
    if (!po) throw new Error("Purchase order not found.");
    if (po.status === "cancelled") {
      throw new Error(`Purchase order ${po.poNumber} is already cancelled.`);
    }

    if (action === "cancel") {
      const activeGrns = await tx.execute<{ id: string }>(sql`
        SELECT g.id::text FROM goods_receipt_note g
        LEFT JOIN grn_purchase_order gpo
          ON gpo.grn_id = g.id AND gpo.company_id = g.company_id
        WHERE g.company_id = ${scope.companyId}::uuid
          AND (g.purchase_order_id = ${poId}::uuid OR gpo.purchase_order_id = ${poId}::uuid)
          AND g.status <> 'cancelled'
        LIMIT 1
      `);
      if (activeGrns[0]) {
        throw new Error(
          "Cannot cancel this PO while active GRNs reference it. Cancel the linked GRNs first.",
        );
      }
      const activeBills = await tx.execute<{ id: string }>(sql`
        SELECT v.id::text FROM voucher v
        LEFT JOIN purchase_bill_match m
          ON m.purchase_voucher_id = v.id
          AND COALESCE(m.is_reversed, false) = false
        WHERE v.company_id = ${scope.companyId}::uuid
          AND v.is_cancelled = false
          AND (v.purchase_order_id = ${poId}::uuid OR m.purchase_order_id = ${poId}::uuid)
        LIMIT 1
      `);
      if (activeBills[0]) {
        throw new Error(
          "Cannot cancel this PO because purchase bills already reference it. Close it instead.",
        );
      }
      const poNow = getActiveClockNow();
      await tx
        .update(schema.purchaseOrder)
        .set({
          status: "cancelled",
          cancelledBy: scope.userId,
          cancelledAt: poNow,
          cancelReason: reason?.trim() || "Cancelled by user",
          updatedAt: poNow,
        })
        .where(eq(schema.purchaseOrder.id, poId));
    } else {
      await tx
        .update(schema.purchaseOrder)
        .set({
          status: "closed",
          notes: reason?.trim()
            ? [po.notes, `Closed: ${reason.trim()}`].filter(Boolean).join("\n")
            : po.notes,
          updatedAt: getActiveClockNow(),
        })
        .where(eq(schema.purchaseOrder.id, poId));
    }

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action:
        action === "cancel" ? "CANCEL_PURCHASE_ORDER" : "CLOSE_PURCHASE_ORDER",
      entityType: "purchase_order",
      entityId: poId,
      changes: { poNumber: po.poNumber, reason: reason?.trim() || null },
    });
  });

  return (await getPurchaseOrder(scope, poId))!;
}

async function refreshPurchaseOrderStatusInTx(
  tx: Tx,
  companyId: string,
  poId: string,
) {
  const [po] = await tx
    .select({ status: schema.purchaseOrder.status })
    .from(schema.purchaseOrder)
    .where(
      and(
        eq(schema.purchaseOrder.companyId, companyId),
        eq(schema.purchaseOrder.id, poId),
      ),
    );
  if (!po || po.status === "cancelled" || po.status === "closed") return;

  const lines = await tx
    .select({
      orderedQty: schema.purchaseOrderLine.orderedQty,
      receivedQty: schema.purchaseOrderLine.receivedQty,
    })
    .from(schema.purchaseOrderLine)
    .where(eq(schema.purchaseOrderLine.purchaseOrderId, poId));

  if (lines.length === 0) return;

  const anyReceived = lines.some((l) => dec(l.receivedQty).gt(0));
  const allReceived = lines.every((l) =>
    dec(l.receivedQty).gte(dec(l.orderedQty)),
  );

  const nextStatus: PoStatus = allReceived
    ? "fully_received"
    : anyReceived
      ? "partially_received"
      : "approved";

  await tx
    .update(schema.purchaseOrder)
    .set({ status: nextStatus, updatedAt: getActiveClockNow() })
    .where(eq(schema.purchaseOrder.id, poId));
}

export async function listGrns(
  scope: ReportScope,
  options?: {
    status?: string;
    supplierAccountId?: string;
    purchaseOrderId?: string;
    limit?: number;
  },
): Promise<GrnSummary[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const limit = Math.min(200, Math.max(1, options?.limit ?? 100));
    const rows = await tx.execute<{
      id: string;
      grn_number: string;
      grn_date: string;
      purchase_order_id: string | null;
      po_number: string | null;
      supplier_account_id: string;
      supplier_name: string;
      godown_id: string | null;
      godown_name: string | null;
      supplier_challan_no: string | null;
      status: GrnStatus;
      subtotal: string;
      received_qty_total: string;
      accepted_qty_total: string;
      rejected_qty_total: string;
      billed_qty_total: string;
      created_at: string;
    }>(sql`
      SELECT g.id::text,
             g.grn_number,
             g.grn_date::text,
             g.purchase_order_id::text,
             po.po_number,
             g.supplier_account_id::text,
             g.supplier_name,
             g.godown_id::text,
             gd.name AS godown_name,
             g.supplier_challan_no,
             g.status,
             g.subtotal::text,
             COALESCE((SELECT SUM(gl.received_qty) FROM grn_line gl WHERE gl.grn_id = g.id), 0)::text AS received_qty_total,
             COALESCE((SELECT SUM(gl.accepted_qty) FROM grn_line gl WHERE gl.grn_id = g.id), 0)::text AS accepted_qty_total,
             COALESCE((SELECT SUM(gl.rejected_qty) FROM grn_line gl WHERE gl.grn_id = g.id), 0)::text AS rejected_qty_total,
             COALESCE((SELECT SUM(gl.billed_qty) FROM grn_line gl WHERE gl.grn_id = g.id), 0)::text AS billed_qty_total,
             g.created_at::text
      FROM goods_receipt_note g
      LEFT JOIN purchase_order po ON po.id = g.purchase_order_id
      LEFT JOIN godown gd ON gd.id = g.godown_id
      WHERE g.company_id = ${scope.companyId}::uuid
        ${options?.status ? sql`AND g.status = ${options.status}` : sql``}
        ${options?.supplierAccountId ? sql`AND g.supplier_account_id = ${options.supplierAccountId}::uuid` : sql``}
        ${options?.purchaseOrderId ? sql`AND (g.purchase_order_id = ${options.purchaseOrderId}::uuid OR EXISTS (SELECT 1 FROM grn_purchase_order gpo WHERE gpo.company_id = g.company_id AND gpo.grn_id = g.id AND gpo.purchase_order_id = ${options.purchaseOrderId}::uuid))` : sql``}
      ORDER BY g.grn_date DESC, g.created_at DESC
      LIMIT ${limit}
    `);

    const linkedPoMap = new Map<
      string,
      Array<{ id: string; poNumber: string }>
    >();
    if (rows.length > 0) {
      const grnIds = rows.map((r) => r.id);
      const poLinkRows = await tx.execute<{
        grn_id: string;
        po_id: string;
        po_number: string;
      }>(sql`
        SELECT gpo.grn_id::text, po.id::text AS po_id, po.po_number
        FROM grn_purchase_order gpo
        JOIN purchase_order po ON po.id = gpo.purchase_order_id
        WHERE gpo.company_id = ${scope.companyId}::uuid
          AND gpo.grn_id IN (${sql.join(
            grnIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
        ORDER BY po.po_number ASC
      `);
      for (const link of poLinkRows) {
        const list = linkedPoMap.get(link.grn_id) ?? [];
        if (!list.some((x) => x.id === link.po_id)) {
          list.push({ id: link.po_id, poNumber: link.po_number });
          linkedPoMap.set(link.grn_id, list);
        }
      }
    }

    return rows.map((r) => {
      const linkedPos = [...(linkedPoMap.get(r.id) ?? [])];
      if (
        r.purchase_order_id &&
        r.po_number &&
        !linkedPos.some((p) => p.id === r.purchase_order_id)
      ) {
        linkedPos.unshift({ id: r.purchase_order_id, poNumber: r.po_number });
      }
      const poNumbers = linkedPos.map((p) => p.poNumber);
      return {
        id: r.id,
        grnNumber: r.grn_number,
        grnDate: r.grn_date as IsoDate,
        purchaseOrderId: r.purchase_order_id ?? linkedPos[0]?.id ?? null,
        poNumber: r.po_number ?? linkedPos[0]?.poNumber ?? null,
        linkedPos,
        poNumbers,
        supplierAccountId: r.supplier_account_id,
        supplierName: r.supplier_name,
        godownId: r.godown_id,
        godownName: r.godown_name,
        supplierChallanNo: r.supplier_challan_no,
        status: r.status,
        subtotal: moneyStr(dec(r.subtotal)),
        receivedQtyTotal: qtyStr(dec(r.received_qty_total)),
        acceptedQtyTotal: qtyStr(dec(r.accepted_qty_total)),
        rejectedQtyTotal: qtyStr(dec(r.rejected_qty_total)),
        billedQtyTotal: qtyStr(dec(r.billed_qty_total)),
        createdAt: r.created_at,
      };
    });
  });
}

export async function getGrn(
  scope: ReportScope,
  grnId: string,
): Promise<GrnDetail | null> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const headers = await tx.execute<{
      id: string;
      grn_number: string;
      grn_date: string;
      purchase_order_id: string | null;
      po_number: string | null;
      supplier_account_id: string;
      supplier_name: string;
      godown_id: string | null;
      godown_name: string | null;
      cost_centre_id: string | null;
      profit_centre_id: string | null;
      supplier_challan_no: string | null;
      supplier_challan_date: string | null;
      eway_bill_no: string | null;
      vehicle_no: string | null;
      transporter_name: string | null;
      notes: string | null;
      status: GrnStatus;
      voucher_id: string | null;
      subtotal: string;
      cancelled_by: string | null;
      cancelled_at: string | null;
      cancel_reason: string | null;
      created_at: string;
    }>(sql`
      SELECT g.id::text, g.grn_number, g.grn_date::text,
             g.purchase_order_id::text, po.po_number,
             g.supplier_account_id::text, g.supplier_name,
             g.godown_id::text, gd.name AS godown_name,
             g.cost_centre_id::text, g.profit_centre_id::text,
             g.supplier_challan_no, g.supplier_challan_date::text,
             g.eway_bill_no, g.vehicle_no, g.transporter_name,
             g.notes, g.status, g.voucher_id::text, g.subtotal::text,
             g.cancelled_by, g.cancelled_at::text, g.cancel_reason,
             g.created_at::text
      FROM goods_receipt_note g
      LEFT JOIN purchase_order po ON po.id = g.purchase_order_id
      LEFT JOIN godown gd ON gd.id = g.godown_id
      WHERE g.company_id = ${scope.companyId}::uuid AND g.id = ${grnId}::uuid
      LIMIT 1
    `);
    const h = headers[0];
    if (!h) return null;

    const lineRows = await tx.execute<{
      id: string;
      line_no: number;
      purchase_order_id: string | null;
      po_number: string | null;
      purchase_order_line_id: string | null;
      stock_item_id: string | null;
      item_name: string;
      unit_symbol: string | null;
      entered_qty: string | null;
      entered_unit_id: string | null;
      entered_unit_symbol: string | null;
      conversion_factor: string | null;
      base_qty: string | null;
      rate_per_entered_unit: string | null;
      godown_id: string | null;
      godown_name: string | null;
      cost_centre_id: string | null;
      profit_centre_id: string | null;
      allocations_json: ProcurementAllocationEntry[] | null;
      received_qty: string;
      accepted_qty: string;
      rejected_qty: string;
      rejection_reason: string | null;
      billed_qty: string;
      rate: string;
      batch_name: string | null;
      serial_number: string | null;
      manufacturing_date: string | null;
      expiry_date: string | null;
      notes: string | null;
    }>(sql`
      SELECT gl.id::text, gl.line_no,
             gl.purchase_order_id::text, lpo.po_number,
             gl.purchase_order_line_id::text,
             gl.stock_item_id::text, gl.item_name, gl.unit_symbol,
             gl.entered_qty::text, gl.entered_unit_id::text,
             gl.entered_unit_symbol, gl.conversion_factor::text,
             gl.base_qty::text, gl.rate_per_entered_unit::text,
             gl.godown_id::text, gd.name AS godown_name,
             gl.cost_centre_id::text, gl.profit_centre_id::text, gl.allocations_json,
             gl.received_qty::text, gl.accepted_qty::text, gl.rejected_qty::text,
             gl.rejection_reason, gl.billed_qty::text, gl.rate::text,
             gl.batch_name, gl.serial_number, gl.manufacturing_date::text, gl.expiry_date::text, gl.notes
      FROM grn_line gl
      LEFT JOIN purchase_order lpo ON lpo.id = gl.purchase_order_id
      LEFT JOIN godown gd ON gd.id = gl.godown_id
      WHERE gl.company_id = ${scope.companyId}::uuid AND gl.grn_id = ${grnId}::uuid
      ORDER BY gl.line_no ASC
    `);

    const linkedPoRows = await tx.execute<{
      id: string;
      po_number: string;
    }>(sql`
      SELECT po.id::text, po.po_number
      FROM grn_purchase_order gpo
      JOIN purchase_order po ON po.id = gpo.purchase_order_id
      WHERE gpo.company_id = ${scope.companyId}::uuid
        AND gpo.grn_id = ${grnId}::uuid
      ORDER BY po.po_number ASC
    `);
    const linkedPos = linkedPoRows.map((r) => ({
      id: r.id,
      poNumber: r.po_number,
    }));
    if (
      h.purchase_order_id &&
      h.po_number &&
      !linkedPos.some((p) => p.id === h.purchase_order_id)
    ) {
      linkedPos.unshift({ id: h.purchase_order_id, poNumber: h.po_number });
    }
    const poNumbers = linkedPos.map((p) => p.poNumber);

    const billRows = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      date: string;
      total_amount: string;
    }>(sql`
      SELECT v.id::text AS voucher_id, v.voucher_number, v.date::text, v.total_amount::text
      FROM voucher v
      LEFT JOIN purchase_bill_match m
        ON m.purchase_voucher_id = v.id
        AND COALESCE(m.is_reversed, false) = false
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.is_cancelled = false
        AND (v.grn_id = ${grnId}::uuid OR m.grn_id = ${grnId}::uuid)
      GROUP BY v.id, v.voucher_number, v.date, v.total_amount
      ORDER BY v.date DESC
    `);

    return {
      id: h.id,
      grnNumber: h.grn_number,
      grnDate: h.grn_date as IsoDate,
      purchaseOrderId: h.purchase_order_id ?? linkedPos[0]?.id ?? null,
      poNumber: h.po_number ?? linkedPos[0]?.poNumber ?? null,
      linkedPos,
      poNumbers,
      supplierAccountId: h.supplier_account_id,
      supplierName: h.supplier_name,
      godownId: h.godown_id,
      godownName: h.godown_name,
      costCentreId: h.cost_centre_id,
      profitCentreId: h.profit_centre_id,
      supplierChallanNo: h.supplier_challan_no,
      supplierChallanDate: h.supplier_challan_date as IsoDate | null,
      ewayBillNo: h.eway_bill_no,
      vehicleNo: h.vehicle_no,
      transporterName: h.transporter_name,
      notes: h.notes,
      status: h.status,
      voucherId: h.voucher_id,
      subtotal: moneyStr(dec(h.subtotal)),
      receivedQtyTotal: qtyStr(
        lineRows.reduce((s, r) => s.plus(r.received_qty), ZERO),
      ),
      acceptedQtyTotal: qtyStr(
        lineRows.reduce((s, r) => s.plus(r.accepted_qty), ZERO),
      ),
      rejectedQtyTotal: qtyStr(
        lineRows.reduce((s, r) => s.plus(r.rejected_qty), ZERO),
      ),
      billedQtyTotal: qtyStr(
        lineRows.reduce((s, r) => s.plus(r.billed_qty), ZERO),
      ),
      cancelledBy: h.cancelled_by,
      cancelledAt: h.cancelled_at,
      cancelReason: h.cancel_reason,
      createdAt: h.created_at,
      lines: lineRows.map((l) => ({
        id: l.id,
        lineNo: l.line_no,
        purchaseOrderId: l.purchase_order_id,
        poNumber: l.po_number,
        purchaseOrderLineId: l.purchase_order_line_id,
        stockItemId: l.stock_item_id,
        itemName: l.item_name,
        unitSymbol: l.unit_symbol ?? l.entered_unit_symbol,
        enteredQty: l.entered_qty ?? l.accepted_qty,
        enteredUnitId: l.entered_unit_id,
        enteredUnitSymbol: l.entered_unit_symbol ?? l.unit_symbol,
        conversionFactor: l.conversion_factor ?? "1.000000",
        baseQty: l.base_qty ?? l.accepted_qty,
        ratePerEnteredUnit: l.rate_per_entered_unit ?? l.rate,
        godownId: l.godown_id,
        godownName: l.godown_name,
        costCentreId: l.cost_centre_id,
        profitCentreId: l.profit_centre_id,
        allocationsJson: l.allocations_json,
        receivedQty: qtyStr(dec(l.received_qty)),
        acceptedQty: qtyStr(dec(l.accepted_qty)),
        rejectedQty: qtyStr(dec(l.rejected_qty)),
        rejectionReason: l.rejection_reason,
        billedQty: qtyStr(dec(l.billed_qty)),
        pendingBillQty: qtyStr(
          Decimal.max(ZERO, dec(l.accepted_qty).minus(l.billed_qty)),
        ),
        rate: moneyStr(dec(l.rate)),
        batchName: l.batch_name,
        serialNumber: l.serial_number,
        manufacturingDate: l.manufacturing_date as IsoDate | null,
        expiryDate: l.expiry_date as IsoDate | null,
        notes: l.notes,
      })),
      linkedBills: billRows.map((b) => ({
        voucherId: b.voucher_id,
        voucherNumber: b.voucher_number,
        date: b.date as IsoDate,
        totalAmount: moneyStr(dec(b.total_amount)),
      })),
    };
  });
}

export async function createGrn(
  scope: ReportScope,
  input: CreateGrnInput,
): Promise<GrnDetail> {
  const grnDate = assertIsoDate(input.grnDate, "GRN date");
  if (!input.lines.length) {
    throw new Error("Add at least one item line to the GRN.");
  }

  const grnId = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      await assertPeriodNotLocked(tx, scope.companyId, grnDate);

      const [supplier] = await tx
        .select({ id: schema.account.id, name: schema.account.name })
        .from(schema.account)
        .where(
          and(
            eq(schema.account.companyId, scope.companyId),
            eq(schema.account.id, input.supplierAccountId),
          ),
        )
        .limit(1);
      if (!supplier) {
        throw new Error("Selected supplier account was not found.");
      }

      // Idempotency guard for double-click safe GRN posting
      if (input.idempotencyKey?.trim()) {
        const existingIdem = await tx.execute<{ id: string }>(sql`
          SELECT id::text FROM goods_receipt_note
          WHERE company_id = ${scope.companyId}::uuid
            AND idempotency_key = ${input.idempotencyKey.trim()}
          LIMIT 1
        `);
        if (existingIdem[0]?.id) {
          return existingIdem[0].id;
        }
      }

      const godownPolicy = await resolveCompanyGodownPolicy(
        tx,
        scope.companyId,
      );
      const validGodownIds = new Set(godownPolicy.godowns.map((g) => g.id));

      // Collect & lock all linked POs (header + multi-PO array + line-level references)
      const linkedPoIdSet = new Set<string>();
      if (input.purchaseOrderId) linkedPoIdSet.add(input.purchaseOrderId);
      for (const pid of input.purchaseOrderIds ?? []) {
        if (pid) linkedPoIdSet.add(pid);
      }
      for (const line of input.lines) {
        if (line.purchaseOrderId) linkedPoIdSet.add(line.purchaseOrderId);
      }

      const poDeliveryGodownMap = new Map<string, string | null>();
      const poAnalysisMap = new Map<
        string,
        {
          costCentreId: string | null;
          profitCentreId: string | null;
          internalOrderId: string | null;
        }
      >();
      for (const poId of linkedPoIdSet) {
        const [po] = await tx
          .select()
          .from(schema.purchaseOrder)
          .where(
            and(
              eq(schema.purchaseOrder.companyId, scope.companyId),
              eq(schema.purchaseOrder.id, poId),
            ),
          )
          .for("update");
        if (!po) throw new Error("Linked purchase order not found.");
        if (po.supplierAccountId !== supplier.id) {
          throw new Error(
            `Purchase order ${po.poNumber} belongs to a different supplier. All POs on a single GRN must belong to the same supplier.`,
          );
        }
        if (po.status !== "approved" && po.status !== "partially_received") {
          throw new Error(
            `Purchase order ${po.poNumber} must be Approved before receiving goods (current status: ${po.status}).`,
          );
        }
        poDeliveryGodownMap.set(po.id, po.deliveryGodownId ?? null);
        poAnalysisMap.set(po.id, {
          costCentreId: po.costCentreId ?? null,
          profitCentreId: po.profitCentreId ?? null,
          internalOrderId: po.internalOrderId ?? null,
        });
      }

      const validatedLines = [];
      const grnAcceptedByPoLineId = new Map<string, Decimal>();
      let subtotal = ZERO;

      for (const [idx, line] of input.lines.entries()) {
        const received = dec(line.receivedQty);
        const accepted = dec(line.acceptedQty);
        const rejected =
          line.rejectedQty !== undefined
            ? dec(line.rejectedQty)
            : Decimal.max(ZERO, received.minus(accepted));

        if (received.lte(0)) {
          throw new Error(
            `Received quantity for "${line.itemName}" must be positive.`,
          );
        }
        if (accepted.lt(0) || rejected.lt(0)) {
          throw new Error(
            `Accepted and rejected quantities for "${line.itemName}" cannot be negative.`,
          );
        }
        if (!accepted.plus(rejected).equals(received)) {
          throw new Error(
            `Accepted (${formatQty(accepted)}) + Rejected (${formatQty(rejected)}) must equal Received (${formatQty(received)}) for "${line.itemName}".`,
          );
        }
        if (rejected.gt(0) && !line.rejectionReason?.trim()) {
          throw new Error(`Enter a rejection reason for "${line.itemName}".`);
        }

        let effectiveRate = dec(line.rate ?? "0");
        let resolvedLinePoId = line.purchaseOrderId || null;
        let poLineGodownId: string | null = null;
        let poLineCostCentreId: string | null = null;
        let poLineProfitCentreId: string | null = null;
        let poLineInternalOrderId: string | null = null;
        let poLineAllocationsJson: unknown = null;

        if (line.purchaseOrderLineId) {
          const [poLine] = await tx
            .select()
            .from(schema.purchaseOrderLine)
            .where(
              and(
                eq(schema.purchaseOrderLine.companyId, scope.companyId),
                eq(schema.purchaseOrderLine.id, line.purchaseOrderLineId),
              ),
            )
            .for("update");
          if (!poLine) {
            throw new Error(
              `Referenced PO line for "${line.itemName}" was not found.`,
            );
          }
          resolvedLinePoId = poLine.purchaseOrderId;
          if (!linkedPoIdSet.has(poLine.purchaseOrderId)) {
            const [po] = await tx
              .select()
              .from(schema.purchaseOrder)
              .where(
                and(
                  eq(schema.purchaseOrder.companyId, scope.companyId),
                  eq(schema.purchaseOrder.id, poLine.purchaseOrderId),
                ),
              )
              .for("update");
            if (!po) throw new Error("Linked purchase order not found.");
            if (po.supplierAccountId !== supplier.id) {
              throw new Error(
                `Purchase order ${po.poNumber} belongs to a different supplier.`,
              );
            }
            if (
              po.status !== "approved" &&
              po.status !== "partially_received"
            ) {
              throw new Error(
                `Purchase order ${po.poNumber} must be Approved before receiving goods.`,
              );
            }
            linkedPoIdSet.add(po.id);
            poDeliveryGodownMap.set(po.id, po.deliveryGodownId ?? null);
            poAnalysisMap.set(po.id, {
              costCentreId: po.costCentreId ?? null,
              profitCentreId: po.profitCentreId ?? null,
              internalOrderId: po.internalOrderId ?? null,
            });
          }
          const priorAccepted = grnAcceptedByPoLineId.get(poLine.id) ?? ZERO;
          const remainingReceivable = Decimal.max(
            ZERO,
            dec(poLine.orderedQty)
              .minus(dec(poLine.receivedQty))
              .minus(priorAccepted),
          );
          if (accepted.gt(remainingReceivable)) {
            throw new Error(
              `Accepted quantity (${formatQty(accepted)}) for "${line.itemName}" exceeds remaining unreceived PO quantity (${formatQty(remainingReceivable)}).`,
            );
          }
          grnAcceptedByPoLineId.set(poLine.id, priorAccepted.plus(accepted));
          poLineGodownId =
            poLine.godownId ??
            poDeliveryGodownMap.get(poLine.purchaseOrderId) ??
            null;
          poLineCostCentreId =
            poLine.costCentreId ??
            poAnalysisMap.get(poLine.purchaseOrderId)?.costCentreId ??
            null;
          poLineProfitCentreId =
            poLine.profitCentreId ??
            poAnalysisMap.get(poLine.purchaseOrderId)?.profitCentreId ??
            null;
          poLineInternalOrderId =
            poLine.internalOrderId ??
            poAnalysisMap.get(poLine.purchaseOrderId)?.internalOrderId ??
            null;
          poLineAllocationsJson = poLine.allocationsJson ?? null;
          if (effectiveRate.isZero()) {
            const poRateCandidate = dec(
              poLine.ratePerEnteredUnit ?? poLine.rate,
            );
            if (poRateCandidate.gt(0)) {
              effectiveRate = poRateCandidate;
            }
          }
        } else if (resolvedLinePoId) {
          poLineGodownId = poDeliveryGodownMap.get(resolvedLinePoId) ?? null;
          poLineCostCentreId =
            poAnalysisMap.get(resolvedLinePoId)?.costCentreId ?? null;
          poLineProfitCentreId =
            poAnalysisMap.get(resolvedLinePoId)?.profitCentreId ?? null;
          poLineInternalOrderId =
            poAnalysisMap.get(resolvedLinePoId)?.internalOrderId ?? null;
        }

        // Strict godown resolution: NEVER silently fall back to Main Location in multi-godown mode!
        const targetGodownId =
          line.godownId ||
          poLineGodownId ||
          (!godownPolicy.isMultiGodown
            ? input.godownId || godownPolicy.godowns[0]?.id || null
            : null);

        if (godownPolicy.isMultiGodown && !targetGodownId) {
          throw new Error(
            `Select a godown for "${line.itemName}" before posting this GRN.`,
          );
        }
        if (targetGodownId && !validGodownIds.has(targetGodownId)) {
          throw new Error(
            `Selected godown for "${line.itemName}" does not belong to this company.`,
          );
        }
        if (targetGodownId) {
          await assertGodownAllowsDirectPostingInTx(
            tx,
            scope.companyId,
            targetGodownId,
          );
        }
        if (
          line.manufacturingDate &&
          line.expiryDate &&
          line.expiryDate < line.manufacturingDate
        ) {
          throw new Error(
            `Expiry date (${line.expiryDate}) cannot be earlier than manufacturing date (${line.manufacturingDate}) for "${line.itemName}".`,
          );
        }

        const targetCostCentreId =
          line.costCentreId ?? poLineCostCentreId ?? input.costCentreId ?? null;
        const targetProfitCentreId =
          line.profitCentreId ??
          poLineProfitCentreId ??
          input.profitCentreId ??
          null;
        const targetInternalOrderId =
          line.internalOrderId ??
          poLineInternalOrderId ??
          input.internalOrderId ??
          null;
        const rawAllocs = line.allocationsJson ?? poLineAllocationsJson ?? null;
        const lineAmount = accepted.times(effectiveRate);
        const rescaledAllocs =
          Array.isArray(rawAllocs) && rawAllocs.length > 0
            ? rescaleCostCentreAllocations({
                allocations: rawAllocs as PickupAllocationDraft[],
                targetAmountPaise: moneyToPaise(moneyStr(lineAmount)),
                fallbackCostCentreId: targetCostCentreId,
              })
            : null;
        const resolvedLineCostCentreId =
          targetCostCentreId ?? rescaledAllocs?.[0]?.costCentreId ?? null;
        const targetAllocationsJson =
          rescaledAllocs && rescaledAllocs.length > 0
            ? rescaledAllocs
            : rawAllocs;
        subtotal = subtotal.plus(lineAmount);
        validatedLines.push({
          lineNo: idx + 1,
          raw: line,
          resolvedLinePoId,
          targetGodownId,
          targetCostCentreId: resolvedLineCostCentreId,
          targetProfitCentreId,
          targetInternalOrderId,
          targetAllocationsJson,
          received,
          accepted,
          rejected,
          rate: effectiveRate,
          lineAmount,
        });
      }

      const linkedPoIds = Array.from(linkedPoIdSet);
      const primaryPoId = input.purchaseOrderId || linkedPoIds[0] || null;
      const resolvedHeaderCostCentreId =
        input.costCentreId ??
        (primaryPoId
          ? (poAnalysisMap.get(primaryPoId)?.costCentreId ?? null)
          : null);
      const resolvedHeaderProfitCentreId =
        input.profitCentreId ??
        (primaryPoId
          ? (poAnalysisMap.get(primaryPoId)?.profitCentreId ?? null)
          : null);
      await validateProcurementCpcInTx(
        tx,
        scope.companyId,
        grnDate,
        resolvedHeaderCostCentreId,
        resolvedHeaderProfitCentreId,
        validatedLines.map((l) => ({
          costCentreId: l.targetCostCentreId,
          profitCentreId: l.targetProfitCentreId,
          allocationsJson: l.targetAllocationsJson,
        })),
      );
      const status: GrnStatus = input.saveAsDraft ? "draft" : "posted";
      const grnNumber =
        input.grnNumber?.trim() ||
        (await allocateDocumentNumber(
          tx,
          scope.companyId,
          "receipt_note",
          grnDate,
        ));

      const [createdGrn] = await tx
        .insert(schema.goodsReceiptNote)
        .values({
          companyId: scope.companyId,
          grnNumber,
          grnDate,
          purchaseOrderId: primaryPoId,
          idempotencyKey: input.idempotencyKey?.trim() || null,
          supplierAccountId: supplier.id,
          supplierName: supplier.name,
          godownId: input.godownId || null,
          costCentreId: resolvedHeaderCostCentreId,
          profitCentreId: resolvedHeaderProfitCentreId,
          internalOrderId:
            input.internalOrderId ??
            (primaryPoId
              ? (poAnalysisMap.get(primaryPoId)?.internalOrderId ?? null)
              : null),
          supplierChallanNo: input.supplierChallanNo?.trim() || null,
          supplierChallanDate: input.supplierChallanDate || null,
          ewayBillNo: input.ewayBillNo?.trim() || null,
          vehicleNo: input.vehicleNo?.trim() || null,
          transporterName: input.transporterName?.trim() || null,
          notes: input.notes?.trim() || null,
          status,
          subtotal: moneyStr(subtotal),
          createdBy: scope.userId,
          createdAt: getActiveClockNow(),
          updatedAt: getActiveClockNow(),
        })
        .returning({ id: schema.goodsReceiptNote.id });

      for (const poId of linkedPoIds) {
        await tx
          .insert(schema.grnPurchaseOrder)
          .values({
            companyId: scope.companyId,
            grnId: createdGrn!.id,
            purchaseOrderId: poId,
          })
          .onConflictDoNothing();
      }

      const insertedLineRows: Array<{
        id: string;
        stockItemId: string | null;
        itemName: string;
        godownId: string | null;
        accepted: Decimal;
        rate: Decimal;
        amount: Decimal;
        poLineId: string | null;
        purchaseOrderId: string | null;
        enteredUnitId: string | null;
        enteredUnitSymbol: string | null;
        conversionFactor: string;
        baseAccepted: Decimal;
        baseRate: Decimal;
        ratePerEnteredUnit: string;
        batchName: string | null;
        serialNumber: string | null;
        manufacturingDate: string | null;
        expiryDate: string | null;
      }> = [];

      const grnSnapshots = await resolveBatchLineConversionSnapshotsInTx(
        tx,
        scope.companyId,
        validatedLines.map((item) => ({
          stockItemId: item.raw.stockItemId,
          enteredQty: item.raw.enteredQty ?? qtyStr(item.accepted),
          enteredUnitId: item.raw.enteredUnitId ?? null,
          enteredUnitSymbol:
            item.raw.enteredUnitSymbol ?? item.raw.unitSymbol ?? null,
          ratePerEnteredUnit: item.raw.ratePerEnteredUnit ?? rateStr(item.rate),
          explicitFactor: item.raw.conversionFactor ?? null,
        })),
      );

      for (let gIdx = 0; gIdx < validatedLines.length; gIdx += 1) {
        const item = validatedLines[gIdx]!;
        const snap = grnSnapshots[gIdx]!;
        const convFactorDec = dec(snap.conversionFactorToBase || "1");
        const baseAcceptedDec = item.accepted
          .mul(convFactorDec)
          .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
        const baseRateDec = item.rate
          .div(convFactorDec)
          .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

        const [gl] = await tx
          .insert(schema.grnLine)
          .values({
            companyId: scope.companyId,
            grnId: createdGrn!.id,
            purchaseOrderId: item.resolvedLinePoId,
            purchaseOrderLineId: item.raw.purchaseOrderLineId || null,
            lineNo: item.lineNo,
            stockItemId: item.raw.stockItemId || null,
            itemName: item.raw.itemName.trim(),
            unitSymbol:
              item.raw.unitSymbol?.trim() || snap.enteredUnitSymbol || null,
            enteredQty: qtyStr(item.accepted),
            enteredUnitId: snap.enteredUnitId,
            enteredUnitSymbol: snap.enteredUnitSymbol,
            conversionFactor: snap.conversionFactorToBase,
            baseQty: formatFixed(baseAcceptedDec, 6),
            ratePerEnteredUnit: rateStr(item.rate),
            godownId: item.targetGodownId,
            costCentreId: item.targetCostCentreId,
            profitCentreId: item.targetProfitCentreId,
            allocationsJson: item.targetAllocationsJson,
            internalOrderId: item.targetInternalOrderId,
            receivedQty: qtyStr(item.received),
            acceptedQty: qtyStr(item.accepted),
            rejectedQty: qtyStr(item.rejected),
            rejectionReason: item.raw.rejectionReason?.trim() || null,
            rate: moneyStr(item.rate),
            batchName: item.raw.batchName?.trim() || null,
            serialNumber: item.raw.serialNumber?.trim() || null,
            manufacturingDate: item.raw.manufacturingDate || null,
            expiryDate: item.raw.expiryDate || null,
            notes: item.raw.notes?.trim() || null,
          })
          .returning({ id: schema.grnLine.id });

        insertedLineRows.push({
          id: gl!.id,
          stockItemId: item.raw.stockItemId || null,
          itemName: item.raw.itemName.trim(),
          godownId: item.targetGodownId,
          accepted: item.accepted,
          rate: item.rate,
          amount: item.lineAmount,
          poLineId: item.raw.purchaseOrderLineId || null,
          purchaseOrderId: item.resolvedLinePoId || null,
          enteredUnitId: snap.enteredUnitId,
          enteredUnitSymbol: snap.enteredUnitSymbol,
          conversionFactor: snap.conversionFactorToBase,
          baseAccepted: baseAcceptedDec,
          baseRate: baseRateDec,
          ratePerEnteredUnit: rateStr(item.rate),
          batchName: item.raw.batchName?.trim() || null,
          serialNumber: item.raw.serialNumber?.trim() || null,
          manufacturingDate: item.raw.manufacturingDate || null,
          expiryDate: item.raw.expiryDate || null,
        });
      }

      if (status === "posted") {
        const settings = await getProcurementSettingsInTx(tx, scope.companyId);
        const ledgers = settings.grnAccrualEnabled
          ? await ensureStockAndGrnAccrualLedgersInTx(tx, scope.companyId)
          : null;

        let totalAccrual = ZERO;

        for (const gl of insertedLineRows) {
          if (gl.poLineId) {
            await tx.execute(sql`
            UPDATE purchase_order_line
            SET received_qty = received_qty + ${qtyStr(gl.accepted)}::numeric
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${gl.poLineId}::uuid
          `);
          }

          if (gl.accepted.lte(0) || !gl.stockItemId) continue;

          const [itemMeta] = await tx.execute<{ item_type: string | null }>(sql`
          SELECT item_type FROM stock_item
          WHERE company_id = ${scope.companyId}::uuid AND id = ${gl.stockItemId}::uuid
          LIMIT 1
        `);
          if (
            (itemMeta?.item_type?.trim().toLowerCase() ?? "stock") !== "stock"
          )
            continue;

          const lineValue = moneyStr(gl.amount);
          await tx.execute(sql`
          INSERT INTO stock_movement (
            company_id, stock_item_id, godown_id, direction, kind,
            quantity, entered_qty, entered_unit_id, entered_unit_symbol,
            conversion_factor, base_qty, rate_per_entered_unit,
            rate, value, occurred_on, voucher_id,
            purchase_order_id, grn_id, batch_name, serial_number, manufacturing_date, expiry_date,
            reference_note, idempotency_key
          )
          VALUES (
            ${scope.companyId}::uuid,
            ${gl.stockItemId}::uuid,
            ${gl.godownId ? sql`${gl.godownId}::uuid` : sql`NULL`},
            'in',
            'document',
            ${qtyStr(gl.baseAccepted)}::numeric,
            ${qtyStr(gl.accepted)}::numeric,
            ${gl.enteredUnitId ? sql`${gl.enteredUnitId}::uuid` : sql`NULL`},
            ${gl.enteredUnitSymbol},
            ${gl.conversionFactor}::numeric,
            ${qtyStr(gl.baseAccepted)}::numeric,
            ${gl.ratePerEnteredUnit}::numeric,
            ${formatRate6(gl.baseRate)}::numeric,
            ${lineValue}::numeric,
            ${grnDate}::date,
            NULL,
            ${gl.purchaseOrderId ? sql`${gl.purchaseOrderId}::uuid` : sql`NULL`},
            ${createdGrn!.id}::uuid,
            ${gl.batchName ?? null},
            ${gl.serialNumber ?? null},
            ${gl.manufacturingDate ? sql`${gl.manufacturingDate}::date` : sql`NULL`},
            ${gl.expiryDate ? sql`${gl.expiryDate}::date` : sql`NULL`},
            ${`GRN ${grnNumber}${input.supplierChallanNo ? ` · Challan ${input.supplierChallanNo}` : ""}`},
            ${`grn:${gl.id}`}
          )
          ON CONFLICT (company_id, idempotency_key) DO NOTHING
        `);
          totalAccrual = totalAccrual.plus(lineValue);
        }

        const postGrnGlAccrual =
          ledgers &&
          (settings.grnAccrualEnabled ||
            ledgers.inventoryAccountingMode === "perpetual") &&
          totalAccrual.gt(0);
        if (postGrnGlAccrual) {
          const accrualVoucher = await createAndPostVoucher(tx, {
            companyId: scope.companyId,
            userId: scope.userId,
            voucherType: "receipt_note",
            date: grnDate,
            narration: `GRN Accrual (Goods Received Not Invoiced) — ${grnNumber}`,
            partyName: supplier.name,
            referenceNo: grnNumber,
            purchaseOrderId: primaryPoId,
            grnId: createdGrn!.id,
            lines: [
              {
                accountId: ledgers.stockAccountId,
                debit: moneyStr(totalAccrual),
                credit: "0.00",
                ledgerName: "Stock-in-hand",
              },
              {
                accountId: ledgers.grnAccrualAccountId,
                debit: "0.00",
                credit: moneyStr(totalAccrual),
                ledgerName: "GRN Accrual",
              },
            ],
          });
          await tx
            .update(schema.goodsReceiptNote)
            .set({ voucherId: accrualVoucher.id })
            .where(eq(schema.goodsReceiptNote.id, createdGrn!.id));
        }

        for (const poId of linkedPoIds) {
          await refreshPurchaseOrderStatusInTx(tx, scope.companyId, poId);
        }
      }

      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: status === "posted" ? "POST_GRN" : "CREATE_GRN_DRAFT",
        entityType: "goods_receipt_note",
        entityId: createdGrn!.id,
        changes: {
          grnNumber,
          purchaseOrderId: input.purchaseOrderId || null,
          supplierName: supplier.name,
          subtotal: moneyStr(subtotal),
        },
      });

      return createdGrn!.id;
    },
  );

  return (await getGrn(scope, grnId))!;
}

export async function cancelGrn(
  scope: ReportScope,
  grnId: string,
  reason: string,
): Promise<GrnDetail> {
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [grn] = await tx
      .select()
      .from(schema.goodsReceiptNote)
      .where(
        and(
          eq(schema.goodsReceiptNote.companyId, scope.companyId),
          eq(schema.goodsReceiptNote.id, grnId),
        ),
      )
      .for("update");
    if (!grn) throw new Error("GRN not found.");
    if (grn.status === "cancelled")
      throw new Error("GRN is already cancelled.");

    const lines = await tx
      .select()
      .from(schema.grnLine)
      .where(eq(schema.grnLine.grnId, grnId));

    const billedAny = lines.some((l) => dec(l.billedQty).gt(0));
    if (billedAny) {
      throw new Error(
        "Cannot cancel a GRN that has already been linked to a Purchase Bill. Reverse the Purchase Bill first.",
      );
    }

    if (grn.status !== "draft") {
      for (const l of lines) {
        if (l.purchaseOrderLineId && dec(l.acceptedQty).gt(0)) {
          await tx.execute(sql`
            UPDATE purchase_order_line
            SET received_qty = GREATEST(0, received_qty - ${l.acceptedQty}::numeric)
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${l.purchaseOrderLineId}::uuid
          `);
        }

        if (l.stockItemId && dec(l.acceptedQty).gt(0)) {
          const [cancelItemMeta] = await tx.execute<{
            item_type: string | null;
          }>(sql`
            SELECT item_type FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid AND id = ${l.stockItemId}::uuid
            LIMIT 1
          `);
          if (
            (cancelItemMeta?.item_type?.trim().toLowerCase() ?? "stock") !==
            "stock"
          ) {
            continue;
          }
          const accepted = dec(l.acceptedQty);
          const convFactor =
            l.conversionFactor && dec(l.conversionFactor).gt(0)
              ? dec(l.conversionFactor)
              : D(1);
          const baseAccepted = l.baseQty
            ? dec(l.baseQty)
            : accepted
                .times(convFactor)
                .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
          const rate = dec(l.rate);
          const baseRate = rate
            .div(convFactor)
            .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
          const value = moneyStr(accepted.times(rate));
          await tx.execute(sql`
            INSERT INTO stock_movement (
              company_id, stock_item_id, godown_id, direction, kind,
              quantity, entered_qty, entered_unit_id, entered_unit_symbol,
              conversion_factor, base_qty, rate_per_entered_unit,
              rate, value, occurred_on, voucher_id,
              purchase_order_id, grn_id, reference_note, idempotency_key
            )
            VALUES (
              ${scope.companyId}::uuid,
              ${l.stockItemId}::uuid,
              ${l.godownId ? sql`${l.godownId}::uuid` : sql`NULL`},
              'out',
              'count',
              ${qtyStr(baseAccepted)}::numeric,
              ${qtyStr(accepted)}::numeric,
              ${l.enteredUnitId ? sql`${l.enteredUnitId}::uuid` : sql`NULL`},
              ${l.enteredUnitSymbol ?? l.unitSymbol ?? null},
              ${formatRate6(convFactor)}::numeric,
              ${qtyStr(baseAccepted)}::numeric,
              ${rateStr(rate)}::numeric,
              ${formatRate6(baseRate)}::numeric,
              ${value}::numeric,
              ${grn.grnDate}::date,
              NULL,
              ${grn.purchaseOrderId ? sql`${grn.purchaseOrderId}::uuid` : sql`NULL`},
              ${grn.id}::uuid,
              ${`Cancelled GRN ${grn.grnNumber}: ${reason || "Reversal"}`},
              ${`grn-cancel:${l.id}`}
            )
            ON CONFLICT (company_id, idempotency_key) DO NOTHING
          `);
        }
      }

      if (grn.voucherId) {
        await reverseVoucher(
          tx,
          scope.companyId,
          scope.userId,
          grn.voucherId,
          `GRN ${grn.grnNumber} cancelled: ${reason}`,
          { date: grn.grnDate },
        );
      }

      const linkedPoRows = await tx.execute<{ purchase_order_id: string }>(sql`
        SELECT DISTINCT purchase_order_id::text
        FROM grn_purchase_order
        WHERE company_id = ${scope.companyId}::uuid
          AND grn_id = ${grn.id}::uuid
      `);
      const poIdsToRefresh = new Set<string>(
        linkedPoRows.map((r) => r.purchase_order_id),
      );
      if (grn.purchaseOrderId) poIdsToRefresh.add(grn.purchaseOrderId);
      for (const poId of poIdsToRefresh) {
        await refreshPurchaseOrderStatusInTx(tx, scope.companyId, poId);
      }
    }

    const grnNow = getActiveClockNow();
    await tx
      .update(schema.goodsReceiptNote)
      .set({
        status: "cancelled",
        cancelledBy: scope.userId,
        cancelledAt: grnNow,
        cancelReason: reason?.trim() || "Cancelled by user",
        updatedAt: grnNow,
      })
      .where(eq(schema.goodsReceiptNote.id, grnId));

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "CANCEL_GRN",
      entityType: "goods_receipt_note",
      entityId: grnId,
      changes: { grnNumber: grn.grnNumber, reason: reason?.trim() || null },
    });
  });

  return (await getGrn(scope, grnId))!;
}

export async function listBillableProcurementSources(
  scope: ReportScope,
  supplierAccountId?: string,
): Promise<BillableProcurementSource[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const grnRows = await tx.execute<{
      grn_id: string;
      grn_number: string;
      grn_date: string;
      grn_updated_at: string;
      grn_status: string;
      supplier_account_id: string;
      supplier_name: string;
      purchase_order_id: string | null;
      po_number: string | null;
      grn_line_id: string;
      purchase_order_line_id: string | null;
      stock_item_id: string | null;
      item_name: string;
      item_type: string | null;
      expense_account_id: string | null;
      cc_applicability: string | null;
      hsn_sac: string | null;
      unit_symbol: string | null;
      entered_qty: string | null;
      entered_unit_id: string | null;
      entered_unit_symbol: string | null;
      conversion_factor: string | null;
      base_qty: string | null;
      rate_per_entered_unit: string | null;
      godown_id: string | null;
      godown_name: string | null;
      batch_name: string | null;
      manufacturing_date: string | null;
      expiry_date: string | null;
      cost_centre_id: string | null;
      profit_centre_id: string | null;
      internal_order_id: string | null;
      allocations_json: ProcurementAllocationEntry[] | null;
      ordered_qty: string;
      received_qty: string;
      billed_qty: string;
      rate: string;
      gst_rate: string;
      discount: string;
    }>(sql`
      SELECT g.id::text AS grn_id, g.grn_number, g.grn_date::text, g.updated_at::text AS grn_updated_at, g.status AS grn_status,
             g.supplier_account_id::text, g.supplier_name,
             COALESCE(gl.purchase_order_id, g.purchase_order_id, pol.purchase_order_id)::text AS purchase_order_id,
             COALESCE(lpo.po_number, po.po_number) AS po_number,
             gl.id::text AS grn_line_id, gl.purchase_order_line_id::text,
             gl.stock_item_id::text, gl.item_name,
             si.item_type AS item_type,
             si.expense_account_id::text AS expense_account_id,
             ${
               caps.accountGroupApplicability
                 ? sql`COALESCE(ea.cc_applicability_override, eag.cc_applicability, CASE WHEN eag.reserved_key = 'purchase_accounts' THEN 'not_applicable' ELSE NULL END)`
                 : sql`CASE WHEN eag.reserved_key = 'purchase_accounts' THEN 'not_applicable' ELSE NULL END`
             } AS cc_applicability,
             COALESCE(pol.hsn_sac, si.hsn_sac) AS hsn_sac,
             gl.unit_symbol,
             gl.entered_qty::text, gl.entered_unit_id::text,
             gl.entered_unit_symbol, gl.conversion_factor::text,
             gl.base_qty::text,
             COALESCE(
               NULLIF(gl.rate_per_entered_unit, 0),
               NULLIF(gl.rate, 0),
               NULLIF(pol.rate_per_entered_unit, 0),
               NULLIF(pol.rate, 0),
               COALESCE(si.standard_cost, 0) * COALESCE(NULLIF(gl.conversion_factor, 0), 1),
               0
             )::text AS rate_per_entered_unit,
             COALESCE(gl.godown_id, g.godown_id, pol.godown_id, lpo.delivery_godown_id, po.delivery_godown_id)::text AS godown_id, gd.name AS godown_name,
             gl.batch_name, gl.manufacturing_date::text, gl.expiry_date::text,
             COALESCE(gl.cost_centre_id, g.cost_centre_id, pol.cost_centre_id, lpo.cost_centre_id, po.cost_centre_id)::text AS cost_centre_id,
             COALESCE(gl.profit_centre_id, g.profit_centre_id, pol.profit_centre_id, lpo.profit_centre_id, po.profit_centre_id)::text AS profit_centre_id,
             ${
               caps.hasPickupHydrationCols
                 ? sql`COALESCE(gl.internal_order_id, g.internal_order_id, pol.internal_order_id, lpo.internal_order_id, po.internal_order_id)::text`
                 : sql`NULL::text`
             } AS internal_order_id,
             COALESCE(gl.allocations_json, pol.allocations_json) AS allocations_json,
             COALESCE(pol.ordered_qty, gl.accepted_qty)::text AS ordered_qty,
             gl.accepted_qty::text AS received_qty,
             gl.billed_qty::text,
             COALESCE(
               NULLIF(gl.rate_per_entered_unit, 0),
               NULLIF(gl.rate, 0),
               NULLIF(pol.rate_per_entered_unit, 0),
               NULLIF(pol.rate, 0),
               COALESCE(si.standard_cost, 0) * COALESCE(NULLIF(gl.conversion_factor, 0), 1),
               0
             )::text AS rate,
             COALESCE(pol.gst_rate, si.gst_rate, 0)::text AS gst_rate,
             COALESCE(pol.discount, 0)::text AS discount
      FROM goods_receipt_note g
      JOIN grn_line gl ON gl.grn_id = g.id
      LEFT JOIN purchase_order po ON po.id = g.purchase_order_id
      LEFT JOIN purchase_order_line pol ON pol.id = gl.purchase_order_line_id
      LEFT JOIN purchase_order lpo ON lpo.id = COALESCE(gl.purchase_order_id, pol.purchase_order_id)
      LEFT JOIN godown gd ON gd.id = COALESCE(gl.godown_id, g.godown_id, pol.godown_id, lpo.delivery_godown_id, po.delivery_godown_id)
      LEFT JOIN stock_item si ON si.id = gl.stock_item_id
      LEFT JOIN account ea ON ea.id = si.expense_account_id
      LEFT JOIN account_group eag ON eag.id = ea.account_group_id
      WHERE g.company_id = ${scope.companyId}::uuid
        AND g.status IN ('posted', 'partially_billed')
        AND gl.accepted_qty > gl.billed_qty
        ${supplierAccountId ? sql`AND g.supplier_account_id = ${supplierAccountId}::uuid` : sql``}
      ORDER BY g.grn_date DESC, gl.line_no ASC
    `);

    const bySource = new Map<string, BillableProcurementSource>();
    for (const r of grnRows) {
      const key = `grn:${r.grn_id}`;
      let src = bySource.get(key);
      if (!src) {
        src = {
          sourceType: "grn",
          id: r.grn_id,
          number: r.grn_number,
          date: r.grn_date as IsoDate,
          updatedAt: r.grn_updated_at,
          status: r.grn_status,
          supplierAccountId: r.supplier_account_id,
          supplierName: r.supplier_name,
          purchaseOrderId: r.purchase_order_id,
          poNumber: r.po_number,
          orderedQtyTotal: "0.0000" as Quantity,
          receivedQtyTotal: "0.0000" as Quantity,
          billedQtyTotal: "0.0000" as Quantity,
          totalBillableQty: "0.0000" as Quantity,
          godownNames: [],
          lines: [],
        };
        bySource.set(key, src);
      }
      const ordered = dec(r.ordered_qty);
      const received = dec(r.received_qty);
      const billed = dec(r.billed_qty);
      const remaining = Decimal.max(ZERO, received.minus(billed));
      const propDiscount = ordered.gt(ZERO)
        ? dec(r.discount).times(remaining).div(ordered)
        : dec(r.discount);
      const remAmtStr = moneyStr(
        Decimal.max(ZERO, remaining.times(dec(r.rate)).minus(propDiscount)),
      );
      const scaledAllocs =
        Array.isArray(r.allocations_json) && r.allocations_json.length > 0
          ? rescaleCostCentreAllocations({
              allocations: r.allocations_json as PickupAllocationDraft[],
              targetAmountPaise: moneyToPaise(remAmtStr),
              fallbackCostCentreId: r.cost_centre_id,
            })
          : r.allocations_json;
      const line: BillableProcurementLine = {
        sourceType: "grn",
        sourceId: r.grn_id,
        sourceNumber: r.grn_number,
        sourceDate: r.grn_date as IsoDate,
        purchaseOrderId: r.purchase_order_id,
        purchaseOrderNumber: r.po_number,
        purchaseOrderLineId: r.purchase_order_line_id,
        grnId: r.grn_id,
        grnNumber: r.grn_number,
        grnLineId: r.grn_line_id,
        stockItemId: r.stock_item_id,
        itemName: r.item_name,
        hsnSac: r.hsn_sac,
        unitSymbol: r.unit_symbol ?? r.entered_unit_symbol,
        enteredQty: r.entered_qty ?? r.received_qty,
        enteredUnitId: r.entered_unit_id,
        enteredUnitSymbol: r.entered_unit_symbol ?? r.unit_symbol,
        conversionFactor: r.conversion_factor ?? "1.000000",
        baseQty: r.base_qty ?? r.received_qty,
        ratePerEnteredUnit: r.rate_per_entered_unit ?? r.rate,
        godownId: r.godown_id,
        godownName: r.godown_name,
        batchName: r.batch_name,
        manufacturingDate: (r.manufacturing_date as IsoDate | null) ?? null,
        expiryDate: (r.expiry_date as IsoDate | null) ?? null,
        costCentreId:
          r.cost_centre_id ?? scaledAllocs?.[0]?.costCentreId ?? null,
        profitCentreId: r.profit_centre_id,
        allocationsJson: scaledAllocs,
        internalOrderId: r.internal_order_id,
        itemType:
          r.item_type === "service"
            ? "service"
            : r.item_type === "non-stock" || r.item_type === "non_stock"
              ? "non-stock"
              : "stock",
        expenseAccountId: r.expense_account_id,
        ccApplicability: r.cc_applicability,
        orderedQty: qtyStr(ordered),
        receivedQty: qtyStr(received),
        previouslyBilledQty: qtyStr(billed),
        remainingBillableQty: qtyStr(remaining),
        rate: rateStr(dec(r.rate)),
        gstRate: formatMoney(dec(r.gst_rate)),
        discount: moneyStr(dec(r.discount)),
      };
      src.lines.push(line);
      src.orderedQtyTotal = qtyStr(dec(src.orderedQtyTotal).plus(ordered));
      src.receivedQtyTotal = qtyStr(dec(src.receivedQtyTotal).plus(received));
      src.billedQtyTotal = qtyStr(dec(src.billedQtyTotal).plus(billed));
      src.totalBillableQty = qtyStr(dec(src.totalBillableQty).plus(remaining));
      if (r.godown_name && !src.godownNames.includes(r.godown_name)) {
        src.godownNames.push(r.godown_name);
      }
    }

    await appendPurchaseOrderSourcesInTx(
      tx,
      scope.companyId,
      bySource,
      "bill",
      supplierAccountId,
    );

    return [...bySource.values()];
  });
}

async function appendPurchaseOrderSourcesInTx(
  tx: Tx,
  companyId: string,
  bySource: Map<string, BillableProcurementSource>,
  mode: "bill" | "receive",
  supplierAccountId?: string,
): Promise<void> {
  const caps = await getCpcSchemaCapsInTx(tx);
  const poRows = await tx.execute<{
    po_id: string;
    po_number: string;
    po_date: string;
    po_updated_at: string;
    po_status: string;
    supplier_account_id: string;
    supplier_name: string;
    po_line_id: string;
    stock_item_id: string | null;
    item_name: string;
    item_type: string | null;
    expense_account_id: string | null;
    cc_applicability: string | null;
    hsn_sac: string | null;
    unit_symbol: string | null;
    entered_qty: string | null;
    entered_unit_id: string | null;
    entered_unit_symbol: string | null;
    conversion_factor: string | null;
    base_qty: string | null;
    rate_per_entered_unit: string | null;
    godown_id: string | null;
    godown_name: string | null;
    cost_centre_id: string | null;
    profit_centre_id: string | null;
    internal_order_id: string | null;
    allocations_json: ProcurementAllocationEntry[] | null;
    ordered_qty: string;
    received_qty: string;
    billed_qty: string;
    rate: string;
    gst_rate: string;
    discount: string;
  }>(sql`
    SELECT po.id::text AS po_id, po.po_number, po.po_date::text, po.updated_at::text AS po_updated_at, po.status AS po_status,
           po.supplier_account_id::text, po.supplier_name,
           pol.id::text AS po_line_id,
           pol.stock_item_id::text, pol.item_name,
           si.item_type AS item_type,
           si.expense_account_id::text AS expense_account_id,
           ${
             caps.accountGroupApplicability
               ? sql`COALESCE(ea.cc_applicability_override, eag.cc_applicability, CASE WHEN eag.reserved_key = 'purchase_accounts' THEN 'not_applicable' ELSE NULL END)`
               : sql`CASE WHEN eag.reserved_key = 'purchase_accounts' THEN 'not_applicable' ELSE NULL END`
           } AS cc_applicability,
           pol.hsn_sac,
           pol.unit_symbol,
           pol.entered_qty::text, pol.entered_unit_id::text,
           pol.entered_unit_symbol, pol.conversion_factor::text,
           pol.base_qty::text,
           COALESCE(
             NULLIF(pol.rate_per_entered_unit, 0),
             NULLIF(pol.rate, 0),
             COALESCE(si.standard_cost, 0) * COALESCE(NULLIF(pol.conversion_factor, 0), 1),
             0
           )::text AS rate_per_entered_unit,
           COALESCE(pol.godown_id, po.delivery_godown_id)::text AS godown_id,
           gd.name AS godown_name,
           COALESCE(pol.cost_centre_id, po.cost_centre_id)::text AS cost_centre_id,
           COALESCE(pol.profit_centre_id, po.profit_centre_id)::text AS profit_centre_id,
           ${
             caps.hasPickupHydrationCols
               ? sql`COALESCE(pol.internal_order_id, po.internal_order_id)::text`
               : sql`NULL::text`
           } AS internal_order_id,
           pol.allocations_json,
           pol.ordered_qty::text, pol.received_qty::text, pol.billed_qty::text,
           pol.rate::text, pol.gst_rate::text, pol.discount::text
    FROM purchase_order po
    JOIN purchase_order_line pol ON pol.purchase_order_id = po.id
    LEFT JOIN godown gd ON gd.id = COALESCE(pol.godown_id, po.delivery_godown_id)
    LEFT JOIN stock_item si ON si.id = pol.stock_item_id
    LEFT JOIN account ea ON ea.id = si.expense_account_id
    LEFT JOIN account_group eag ON eag.id = ea.account_group_id
    WHERE po.company_id = ${companyId}::uuid
      AND ${
        mode === "receive"
          ? sql`po.status IN ('approved', 'partially_received') AND pol.ordered_qty > pol.received_qty`
          : sql`po.status IN ('approved', 'partially_received', 'fully_received') AND pol.ordered_qty > pol.billed_qty`
      }
      ${supplierAccountId ? sql`AND po.supplier_account_id = ${supplierAccountId}::uuid` : sql``}
    ORDER BY po.po_date DESC, pol.line_no ASC
  `);

  for (const r of poRows) {
    const key = `po:${r.po_id}`;
    let src = bySource.get(key);
    if (!src) {
      src = {
        sourceType: "po",
        id: r.po_id,
        number: r.po_number,
        date: r.po_date as IsoDate,
        updatedAt: r.po_updated_at,
        status: r.po_status,
        supplierAccountId: r.supplier_account_id,
        supplierName: r.supplier_name,
        purchaseOrderId: r.po_id,
        poNumber: r.po_number,
        orderedQtyTotal: "0.0000" as Quantity,
        receivedQtyTotal: "0.0000" as Quantity,
        billedQtyTotal: "0.0000" as Quantity,
        totalBillableQty: "0.0000" as Quantity,
        godownNames: [],
        lines: [],
      };
      bySource.set(key, src);
    }
    const ordered = dec(r.ordered_qty);
    const received = dec(r.received_qty);
    const billed = dec(r.billed_qty);
    const remaining =
      mode === "receive"
        ? Decimal.max(ZERO, ordered.minus(received))
        : Decimal.max(ZERO, ordered.minus(billed));
    const propDiscount = ordered.gt(ZERO)
      ? dec(r.discount).times(remaining).div(ordered)
      : dec(r.discount);
    const remAmtStr = moneyStr(
      Decimal.max(ZERO, remaining.times(dec(r.rate)).minus(propDiscount)),
    );
    const scaledPoAllocs =
      Array.isArray(r.allocations_json) && r.allocations_json.length > 0
        ? rescaleCostCentreAllocations({
            allocations: r.allocations_json as PickupAllocationDraft[],
            targetAmountPaise: moneyToPaise(remAmtStr),
            fallbackCostCentreId: r.cost_centre_id,
          })
        : r.allocations_json;
    const line: BillableProcurementLine = {
      sourceType: "po",
      sourceId: r.po_id,
      sourceNumber: r.po_number,
      sourceDate: r.po_date as IsoDate,
      purchaseOrderId: r.po_id,
      purchaseOrderNumber: r.po_number,
      purchaseOrderLineId: r.po_line_id,
      grnId: null,
      grnNumber: null,
      grnLineId: null,
      stockItemId: r.stock_item_id,
      itemName: r.item_name,
      hsnSac: r.hsn_sac,
      unitSymbol: r.unit_symbol ?? r.entered_unit_symbol,
      enteredQty: r.entered_qty ?? r.ordered_qty,
      enteredUnitId: r.entered_unit_id,
      enteredUnitSymbol: r.entered_unit_symbol ?? r.unit_symbol,
      conversionFactor: r.conversion_factor ?? "1.000000",
      baseQty: r.base_qty ?? r.ordered_qty,
      ratePerEnteredUnit: r.rate_per_entered_unit ?? r.rate,
      godownId: r.godown_id,
      godownName: r.godown_name,
      batchName: null,
      manufacturingDate: null,
      expiryDate: null,
      costCentreId:
        r.cost_centre_id ?? scaledPoAllocs?.[0]?.costCentreId ?? null,
      profitCentreId: r.profit_centre_id,
      allocationsJson: scaledPoAllocs,
      internalOrderId: r.internal_order_id,
      itemType: r.item_type === "service" ? "service" : "stock",
      expenseAccountId: r.expense_account_id,
      ccApplicability: r.cc_applicability,
      orderedQty: qtyStr(ordered),
      receivedQty: qtyStr(received),
      previouslyBilledQty: qtyStr(billed),
      remainingBillableQty: qtyStr(remaining),
      rate: rateStr(dec(r.rate)),
      gstRate: formatMoney(dec(r.gst_rate)),
      discount: moneyStr(dec(r.discount)),
    };
    src.lines.push(line);
    src.orderedQtyTotal = qtyStr(dec(src.orderedQtyTotal).plus(ordered));
    src.receivedQtyTotal = qtyStr(dec(src.receivedQtyTotal).plus(received));
    src.billedQtyTotal = qtyStr(dec(src.billedQtyTotal).plus(billed));
    src.totalBillableQty = qtyStr(dec(src.totalBillableQty).plus(remaining));
    if (r.godown_name && !src.godownNames.includes(r.godown_name)) {
      src.godownNames.push(r.godown_name);
    }
  }
}

export async function listReceivablePurchaseOrderSources(
  scope: ReportScope,
  supplierAccountId?: string,
): Promise<BillableProcurementSource[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const bySource = new Map<string, BillableProcurementSource>();
    await appendPurchaseOrderSourcesInTx(
      tx,
      scope.companyId,
      bySource,
      "receive",
      supplierAccountId,
    );
    return [...bySource.values()];
  });
}

export async function evaluateThreeWayMatchInTx(
  tx: Tx,
  companyId: string,
  lines: ThreeWayMatchLineInput[],
): Promise<ThreeWayMatchEvaluation> {
  const settings = await getProcurementSettingsInTx(tx, companyId);
  const qtyTolPct = dec(settings.threeWayMatchQtyTolerancePct);
  const rateTolPct = dec(settings.threeWayMatchRateTolerancePct);

  const evaluations: ThreeWayMatchLineEvaluation[] = [];
  let requiresOverride = false;
  let anyTolerance = false;
  let anyLinked = false;

  for (const line of lines) {
    const currentBilled = dec(line.billedQty || "0");
    const billedRate = dec(line.billedRate || "0");

    let orderedQty = ZERO;
    let receivedQty = ZERO;
    let prevBilledQty = ZERO;
    let poRate = billedRate;
    let grnRate: Decimal | null = null;
    let hasPoLine = false;
    let hasGrnLine = false;

    let resolvedPoLineId = line.purchaseOrderLineId || null;

    if (line.grnLineId) {
      const [gl] = await tx
        .select()
        .from(schema.grnLine)
        .where(
          and(
            eq(schema.grnLine.companyId, companyId),
            eq(schema.grnLine.id, line.grnLineId),
          ),
        )
        .limit(1);
      if (gl) {
        hasGrnLine = true;
        anyLinked = true;
        receivedQty = dec(gl.acceptedQty);
        prevBilledQty = dec(gl.billedQty);
        grnRate = dec(gl.rate);
        if (!resolvedPoLineId && gl.purchaseOrderLineId) {
          resolvedPoLineId = gl.purchaseOrderLineId;
        }
      }
    }

    if (resolvedPoLineId) {
      const [pol] = await tx
        .select()
        .from(schema.purchaseOrderLine)
        .where(
          and(
            eq(schema.purchaseOrderLine.companyId, companyId),
            eq(schema.purchaseOrderLine.id, resolvedPoLineId),
          ),
        )
        .limit(1);
      if (pol) {
        hasPoLine = true;
        anyLinked = true;
        orderedQty = dec(pol.orderedQty);
        if (!hasGrnLine) {
          receivedQty = dec(pol.receivedQty);
          prevBilledQty = dec(pol.billedQty);
        }
        poRate = dec(pol.rate);
      }
    } else if (grnRate !== null && grnRate.gt(0)) {
      poRate = grnRate;
    }

    if (!hasPoLine && !hasGrnLine) {
      evaluations.push({
        itemName: line.itemName,
        stockItemId: line.stockItemId || null,
        purchaseOrderLineId: null,
        grnLineId: null,
        orderedQty: qtyStr(ZERO),
        receivedQty: qtyStr(ZERO),
        previouslyBilledQty: qtyStr(ZERO),
        currentBilledQty: qtyStr(currentBilled),
        totalBilledQtyAfter: qtyStr(currentBilled),
        poRate: moneyStr(billedRate),
        billedRate: moneyStr(billedRate),
        qtyVariance: qtyStr(ZERO),
        rateVariance: moneyStr(ZERO),
        status: "unlinked",
        reasons: [],
      });
      continue;
    }

    const totalBilledAfter = prevBilledQty.plus(currentBilled);
    const compareBaseQty = hasGrnLine ? receivedQty : orderedQty;
    const qtyVariance = totalBilledAfter.minus(compareBaseQty);
    const rateVariance = billedRate.minus(poRate);

    const reasons: string[] = [];
    let status: ThreeWayMatchStatus = "matched";

    // Check unreceived direct PO billing
    if (hasPoLine && !hasGrnLine && receivedQty.lt(totalBilledAfter)) {
      reasons.push(
        `PO line has only ${formatQty(receivedQty)} received via GRN vs ${formatQty(totalBilledAfter)} billed.`,
      );
      status = "variance_exceeds_tolerance";
    }

    // Check qty excess over GRN / PO
    if (qtyVariance.gt(0)) {
      const allowedQty = compareBaseQty.times(D(1).plus(qtyTolPct.div(100)));
      if (totalBilledAfter.gt(allowedQty)) {
        reasons.push(
          `Billed qty (${formatQty(totalBilledAfter)}) exceeds ${hasGrnLine ? "received GRN qty" : "ordered PO qty"} (${formatQty(compareBaseQty)}) beyond ${formatMoney(qtyTolPct)}% tolerance.`,
        );
        status = "variance_exceeds_tolerance";
      } else if (status === "matched") {
        reasons.push(
          `Qty variance (+${formatQty(qtyVariance)}) within ${formatMoney(qtyTolPct)}% tolerance.`,
        );
        status = "variance_within_tolerance";
      }
    }

    // Check rate increase above PO/GRN rate
    if (poRate.gt(0) && rateVariance.gt(0)) {
      const allowedRate = poRate.times(D(1).plus(rateTolPct.div(100)));
      if (billedRate.gt(allowedRate)) {
        reasons.push(
          `Billed rate (₹${rateStr(billedRate)}) exceeds PO/GRN rate (₹${rateStr(poRate)}) beyond ${formatMoney(rateTolPct)}% tolerance.`,
        );
        status = "variance_exceeds_tolerance";
      } else if (status === "matched") {
        reasons.push(
          `Rate variance (+₹${rateStr(rateVariance)}) within ${formatMoney(rateTolPct)}% tolerance.`,
        );
        status = "variance_within_tolerance";
      }
    }

    if (status === "variance_exceeds_tolerance") requiresOverride = true;
    if (status === "variance_within_tolerance") anyTolerance = true;

    evaluations.push({
      itemName: line.itemName,
      stockItemId: line.stockItemId || null,
      purchaseOrderLineId: resolvedPoLineId,
      grnLineId: line.grnLineId || null,
      orderedQty: qtyStr(orderedQty),
      receivedQty: qtyStr(receivedQty),
      previouslyBilledQty: qtyStr(prevBilledQty),
      currentBilledQty: qtyStr(currentBilled),
      totalBilledQtyAfter: qtyStr(totalBilledAfter),
      poRate: moneyStr(poRate),
      billedRate: moneyStr(billedRate),
      qtyVariance: qtyStr(qtyVariance),
      rateVariance: moneyStr(rateVariance),
      status,
      reasons,
    });
  }

  const overallStatus: ThreeWayMatchStatus = !anyLinked
    ? "unlinked"
    : requiresOverride
      ? "variance_exceeds_tolerance"
      : anyTolerance
        ? "variance_within_tolerance"
        : "matched";

  return {
    overallStatus,
    requiresOverride,
    qtyTolerancePct: formatMoney(qtyTolPct),
    rateTolerancePct: formatMoney(rateTolPct),
    lines: evaluations,
  };
}

export async function evaluateThreeWayMatch(
  scope: ReportScope,
  lines: ThreeWayMatchLineInput[],
): Promise<ThreeWayMatchEvaluation> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
    evaluateThreeWayMatchInTx(tx, scope.companyId, lines),
  );
}

/**
 * Computes GRN-covered vs excess stock movements and finalizes 3-way match records
 * inside the Purchase Bill posting transaction.
 */
export async function finalizePurchaseBillProcurementInTx(
  tx: Tx,
  scope: ReportScope,
  args: {
    voucherId: string;
    voucherDate: IsoDate;
    voucherNumber: string;
    purchaseContraAccountId: string;
    procurement: PurchaseBillProcurementLink;
  },
): Promise<{
  grnCoveredByItemIndex: Map<
    number,
    { grnLineId: string; grnCoveredQty: Decimal; grnRate: Decimal }
  >;
}> {
  const {
    voucherId,
    voucherDate,
    voucherNumber,
    purchaseContraAccountId,
    procurement,
  } = args;
  const evaluation = await evaluateThreeWayMatchInTx(
    tx,
    scope.companyId,
    procurement.lines.map((l) => ({
      stockItemId: l.stockItemId,
      itemName: l.itemName ?? "Item",
      billedQty: l.billedQty,
      billedRate: l.billedRate,
      purchaseOrderLineId: l.purchaseOrderLineId,
      grnLineId: l.grnLineId,
    })),
  );

  if (evaluation.requiresOverride && !procurement.overrideReason?.trim()) {
    const firstIssue = evaluation.lines.find(
      (l) => l.status === "variance_exceeds_tolerance",
    );
    throw new Error(
      firstIssue?.reasons[0]
        ? `3-way match variance requires an override reason: ${firstIssue.reasons[0]}`
        : "3-way match variance exceeds configured tolerance. Enter an override reason to continue.",
    );
  }

  const settings = await getProcurementSettingsInTx(tx, scope.companyId);
  const grnCoveredByItemIndex = new Map<
    number,
    { grnLineId: string; grnCoveredQty: Decimal; grnRate: Decimal }
  >();
  const touchedGrnIds = new Set<string>(procurement.grnIds ?? []);
  const touchedPoIds = new Set<string>(
    procurement.purchaseOrderId ? [procurement.purchaseOrderId] : [],
  );

  let totalGrnClearingValue = ZERO;
  let totalStockAccrualCatchup = ZERO;
  let totalRateDiffAdjustment = ZERO;

  for (const [idx, lineEval] of evaluation.lines.entries()) {
    const srcLine = procurement.lines[idx]!;
    const currentBilled = dec(srcLine.billedQty);
    const billedRate = dec(srcLine.billedRate);
    let lineGrnId: string | null = null;
    let linePoId: string | null = null;

    if (lineEval.grnLineId) {
      const [gl] = await tx
        .select()
        .from(schema.grnLine)
        .where(
          and(
            eq(schema.grnLine.companyId, scope.companyId),
            eq(schema.grnLine.id, lineEval.grnLineId),
          ),
        )
        .for("update");
      if (gl) {
        lineGrnId = gl.grnId;
        if (gl.purchaseOrderId) linePoId = gl.purchaseOrderId;
        touchedGrnIds.add(gl.grnId);
        const unbilledOnGrn = Decimal.max(
          ZERO,
          dec(gl.acceptedQty).minus(dec(gl.billedQty)),
        );
        const coveredQty = Decimal.min(currentBilled, unbilledOnGrn);
        const grnRate = dec(gl.rate);

        if (coveredQty.gt(0)) {
          grnCoveredByItemIndex.set(idx, {
            grnLineId: gl.id,
            grnCoveredQty: coveredQty,
            grnRate,
          });
          const coveredAtGrnValue = coveredQty.times(grnRate);
          const [grnHdr] = await tx.execute<{ voucher_id: string | null }>(sql`
            SELECT voucher_id::text FROM goods_receipt_note
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${gl.grnId}::uuid
            LIMIT 1
          `);
          if (grnHdr?.voucher_id || settings.grnAccrualEnabled) {
            totalGrnClearingValue =
              totalGrnClearingValue.plus(coveredAtGrnValue);
          } else {
            totalStockAccrualCatchup =
              totalStockAccrualCatchup.plus(coveredAtGrnValue);
          }
          const rateDiff = coveredQty.times(billedRate.minus(grnRate));
          if (!rateDiff.isZero()) {
            totalRateDiffAdjustment = totalRateDiffAdjustment.plus(rateDiff);
          }
        }

        await tx
          .update(schema.grnLine)
          .set({ billedQty: qtyStr(dec(gl.billedQty).plus(currentBilled)) })
          .where(eq(schema.grnLine.id, gl.id));
      }
    }

    if (lineEval.purchaseOrderLineId) {
      const [pol] = await tx
        .select()
        .from(schema.purchaseOrderLine)
        .where(
          and(
            eq(schema.purchaseOrderLine.companyId, scope.companyId),
            eq(schema.purchaseOrderLine.id, lineEval.purchaseOrderLineId),
          ),
        )
        .for("update");
      if (pol) {
        linePoId = pol.purchaseOrderId;
        touchedPoIds.add(pol.purchaseOrderId);
        await tx
          .update(schema.purchaseOrderLine)
          .set({ billedQty: qtyStr(dec(pol.billedQty).plus(currentBilled)) })
          .where(eq(schema.purchaseOrderLine.id, pol.id));
      }
    }

    const finalMatchStatus: ThreeWayMatchStatus =
      lineEval.status === "variance_exceeds_tolerance"
        ? "variance_overridden"
        : lineEval.status;

    await tx.insert(schema.purchaseBillMatch).values({
      companyId: scope.companyId,
      purchaseVoucherId: voucherId,
      purchaseOrderId:
        linePoId || procurement.purchaseOrderId || [...touchedPoIds][0] || null,
      purchaseOrderLineId: lineEval.purchaseOrderLineId,
      grnId:
        lineGrnId ||
        (lineEval.grnLineId && [...touchedGrnIds][0]) ||
        procurement.grnIds?.[0] ||
        null,
      grnLineId: lineEval.grnLineId,
      stockItemId: lineEval.stockItemId,
      orderedQty: lineEval.orderedQty,
      receivedQty: lineEval.receivedQty,
      billedQty: lineEval.currentBilledQty,
      poRate: lineEval.poRate,
      billedRate: lineEval.billedRate,
      qtyVariance: lineEval.qtyVariance,
      rateVariance: lineEval.rateVariance,
      matchStatus: finalMatchStatus,
      overrideReason: procurement.overrideReason?.trim() || null,
      createdBy: scope.userId,
    });
  }

  // Clear GRN Accrual (when enabled) or bring Stock-in-hand up to date for GRN-covered stock
  const ledgers = await ensureStockAndGrnAccrualLedgersInTx(
    tx,
    scope.companyId,
  );

  if (ledgers.inventoryAccountingMode === "perpetual") {
    if (totalGrnClearingValue.gt(0)) {
      await postStockJournal(
        tx,
        scope,
        voucherDate,
        ledgers.grnAccrualAccountId,
        purchaseContraAccountId,
        moneyStr(totalGrnClearingValue),
        `Clear GRN Accrual on Purchase Bill ${voucherNumber}`,
        { referenceId: voucherId, voucherSubtype: "procurement_stock_journal" },
      );
    }
    if (totalStockAccrualCatchup.gt(0)) {
      await postStockJournal(
        tx,
        scope,
        voucherDate,
        ledgers.stockAccountId,
        purchaseContraAccountId,
        moneyStr(totalStockAccrualCatchup),
        `Book stock against GRN on Purchase Bill ${voucherNumber}`,
        { referenceId: voucherId, voucherSubtype: "procurement_stock_journal" },
      );
    }
    if (!totalRateDiffAdjustment.isZero()) {
      const absDiff = moneyStr(totalRateDiffAdjustment.abs());
      if (totalRateDiffAdjustment.gt(0)) {
        await postStockJournal(
          tx,
          scope,
          voucherDate,
          ledgers.ppvAccountId,
          purchaseContraAccountId,
          absDiff,
          `Purchase price variance (+) on ${voucherNumber}`,
          {
            referenceId: voucherId,
            voucherSubtype: "procurement_stock_journal",
          },
        );
      } else {
        await postStockJournal(
          tx,
          scope,
          voucherDate,
          purchaseContraAccountId,
          ledgers.ppvAccountId,
          absDiff,
          `Purchase price variance (-) on ${voucherNumber}`,
          {
            referenceId: voucherId,
            voucherSubtype: "procurement_stock_journal",
          },
        );
      }
    }
  }

  // Update status of each linked GRN (partially_billed / fully_billed)
  for (const grnId of touchedGrnIds) {
    const grnLines = await tx
      .select({
        acceptedQty: schema.grnLine.acceptedQty,
        billedQty: schema.grnLine.billedQty,
      })
      .from(schema.grnLine)
      .where(eq(schema.grnLine.grnId, grnId));
    if (grnLines.length > 0) {
      const anyBilled = grnLines.some((l) => dec(l.billedQty).gt(0));
      const allBilled = grnLines.every((l) =>
        dec(l.billedQty).gte(dec(l.acceptedQty)),
      );
      const nextStatus: GrnStatus = allBilled
        ? "fully_billed"
        : anyBilled
          ? "partially_billed"
          : "posted";
      await tx
        .update(schema.goodsReceiptNote)
        .set({ status: nextStatus, updatedAt: getActiveClockNow() })
        .where(eq(schema.goodsReceiptNote.id, grnId));
    }
  }

  const primaryPoId =
    procurement.purchaseOrderId || [...touchedPoIds][0] || null;
  const primaryGrnId = procurement.grnIds?.[0] || [...touchedGrnIds][0] || null;
  if (primaryPoId || primaryGrnId) {
    await tx.execute(sql`
      UPDATE voucher
      SET purchase_order_id = ${primaryPoId ? sql`${primaryPoId}::uuid` : sql`NULL`},
          grn_id = ${primaryGrnId ? sql`${primaryGrnId}::uuid` : sql`NULL`}
      WHERE id = ${voucherId}::uuid AND company_id = ${scope.companyId}::uuid
    `);
  }

  await recordAuditLogInTx(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    action: evaluation.requiresOverride
      ? "THREE_WAY_MATCH_OVERRIDE"
      : "POST_THREE_WAY_MATCH",
    entityType: "voucher",
    entityId: voucherId,
    changes: {
      voucherNumber,
      overallStatus: evaluation.requiresOverride
        ? "variance_overridden"
        : evaluation.overallStatus,
      overrideReason: procurement.overrideReason?.trim() || null,
      poId: primaryPoId,
      grnIds: [...touchedGrnIds],
    },
  });

  return { grnCoveredByItemIndex };
}

/**
 * Rolls back PO/GRN billed quantities and 3-way match links when a Purchase Bill
 * is reversed or amended, then recomputes GRN & PO statuses inside the same tx.
 */
export async function reversePurchaseBillProcurementInTx(
  tx: Tx,
  companyId: string,
  voucherId: string,
  options?: {
    userId?: string;
    reason?: string;
    reversalDate?: string;
  },
): Promise<void> {
  // Reverse any procurement clearing, stock-booking, or PPV journals linked to this Purchase Bill
  const [billVoucher] = await tx
    .select({
      id: schema.voucher.id,
      voucherNumber: schema.voucher.voucherNumber,
      createdBy: schema.voucher.createdBy,
    })
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.companyId, companyId),
        eq(schema.voucher.id, voucherId),
      ),
    )
    .limit(1);

  if (billVoucher) {
    const actorUserId = options?.userId ?? billVoucher.createdBy;
    const clearNarration = `Clear GRN Accrual on Purchase Bill ${billVoucher.voucherNumber}`;
    const bookNarration = `Book stock against GRN on Purchase Bill ${billVoucher.voucherNumber}`;
    const ppvPlusNarration = `Purchase price variance (+) on ${billVoucher.voucherNumber}`;
    const ppvMinusNarration = `Purchase price variance (-) on ${billVoucher.voucherNumber}`;

    const linkedJournals = await tx.execute<{
      id: string;
      voucher_number: string;
      date: string;
    }>(sql`
      SELECT v.id::text, v.voucher_number, v.date::text
      FROM voucher v
      WHERE v.company_id = ${companyId}::uuid
        AND v.id <> ${voucherId}::uuid
        AND v.voucher_type = 'journal'
        AND v.status = 'posted'
        AND NOT EXISTS (
          SELECT 1
          FROM voucher r
          WHERE r.company_id = v.company_id
            AND r.reference_id = v.id
            AND r.voucher_type = 'journal'
        )
        AND (
          (
            v.reference_id = ${voucherId}::uuid
            AND v.voucher_subtype = 'procurement_stock_journal'
          )
          OR (
            v.voucher_subtype IS NULL
            AND v.narration IN (
              ${clearNarration},
              ${bookNarration},
              ${ppvPlusNarration},
              ${ppvMinusNarration}
            )
          )
        )
      ORDER BY v.created_at ASC
    `);

    for (const j of linkedJournals) {
      await reverseVoucher(
        tx,
        companyId,
        actorUserId,
        j.id,
        options?.reason ??
          `Reversal of procurement stock journal ${j.voucher_number} for ${billVoucher.voucherNumber}`,
        { date: options?.reversalDate ?? j.date },
      );
    }
  }

  const matches = await tx
    .select()
    .from(schema.purchaseBillMatch)
    .where(
      and(
        eq(schema.purchaseBillMatch.companyId, companyId),
        eq(schema.purchaseBillMatch.purchaseVoucherId, voucherId),
        eq(schema.purchaseBillMatch.isReversed, false),
      ),
    )
    .for("update");

  if (matches.length === 0) return;

  const touchedGrnIds = new Set<string>();
  const touchedPoIds = new Set<string>();

  for (const match of matches) {
    const matchedQty = dec(match.billedQty);
    if (match.grnLineId && matchedQty.gt(0)) {
      const [gl] = await tx
        .select()
        .from(schema.grnLine)
        .where(
          and(
            eq(schema.grnLine.companyId, companyId),
            eq(schema.grnLine.id, match.grnLineId),
          ),
        )
        .for("update");
      if (gl) {
        touchedGrnIds.add(gl.grnId);
        await tx
          .update(schema.grnLine)
          .set({
            billedQty: qtyStr(
              Decimal.max(ZERO, dec(gl.billedQty).minus(matchedQty)),
            ),
          })
          .where(eq(schema.grnLine.id, gl.id));
      }
    }
    if (match.grnId) touchedGrnIds.add(match.grnId);

    if (match.purchaseOrderLineId && matchedQty.gt(0)) {
      const [pol] = await tx
        .select()
        .from(schema.purchaseOrderLine)
        .where(
          and(
            eq(schema.purchaseOrderLine.companyId, companyId),
            eq(schema.purchaseOrderLine.id, match.purchaseOrderLineId),
          ),
        )
        .for("update");
      if (pol) {
        touchedPoIds.add(pol.purchaseOrderId);
        await tx
          .update(schema.purchaseOrderLine)
          .set({
            billedQty: qtyStr(
              Decimal.max(ZERO, dec(pol.billedQty).minus(matchedQty)),
            ),
          })
          .where(eq(schema.purchaseOrderLine.id, pol.id));
      }
    }
    if (match.purchaseOrderId) touchedPoIds.add(match.purchaseOrderId);
  }

  await tx
    .update(schema.purchaseBillMatch)
    .set({
      isReversed: true,
      reversedAt: getActiveClockNow(),
      reversedBy: options?.userId ?? billVoucher?.createdBy ?? "system",
    })
    .where(
      and(
        eq(schema.purchaseBillMatch.companyId, companyId),
        eq(schema.purchaseBillMatch.purchaseVoucherId, voucherId),
        eq(schema.purchaseBillMatch.isReversed, false),
      ),
    );

  for (const grnId of touchedGrnIds) {
    const [grn] = await tx
      .select({ status: schema.goodsReceiptNote.status })
      .from(schema.goodsReceiptNote)
      .where(
        and(
          eq(schema.goodsReceiptNote.companyId, companyId),
          eq(schema.goodsReceiptNote.id, grnId),
        ),
      )
      .for("update");
    if (!grn || grn.status === "cancelled") continue;

    const grnLines = await tx
      .select({
        acceptedQty: schema.grnLine.acceptedQty,
        billedQty: schema.grnLine.billedQty,
      })
      .from(schema.grnLine)
      .where(eq(schema.grnLine.grnId, grnId));

    if (grnLines.length > 0) {
      const anyBilled = grnLines.some((l) => dec(l.billedQty).gt(0));
      const allBilled = grnLines.every((l) =>
        dec(l.billedQty).gte(dec(l.acceptedQty)),
      );
      const nextStatus: GrnStatus = allBilled
        ? "fully_billed"
        : anyBilled
          ? "partially_billed"
          : "posted";
      await tx
        .update(schema.goodsReceiptNote)
        .set({ status: nextStatus, updatedAt: getActiveClockNow() })
        .where(eq(schema.goodsReceiptNote.id, grnId));
    }
  }

  for (const poId of touchedPoIds) {
    await refreshPurchaseOrderStatusInTx(tx, companyId, poId);
  }
}

export * from "./release-strategy";
