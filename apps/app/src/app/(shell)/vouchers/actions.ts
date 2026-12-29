"use server";

import { revalidatePath } from "next/cache";
import {
  and,
  asc,
  eq,
  desc,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  createDb,
  createSql,
  ensureCompanyMasters,
  schema,
  withTenantTx,
} from "@coridawn/db";
import {
  VALUATION_METHODS,
  normalizeItemUnitRole,
  resolveInheritedGroupCpcDefaults,
  validateDefaultTransactionUnits,
  validateItemUnitConversions,
  type ItemGstApplicability,
  type ItemItcEligibility,
  type ItemTaxSlabInput,
  type ItemUnitRole,
  type IsoDate,
  type ReportScope,
  type TaxCalculationType,
} from "@coridawn/contracts";
import type { UnitConversionInputRow } from "@coridawn/services/inventory/unit-conversion";
import {
  DuplicateGuardError,
  enforceDuplicatesInTx,
  type DuplicateMatch,
} from "@coridawn/services/duplicates";
import { type Permission } from "@coridawn/services/security";
import {
  reverseBillAllocationsInTx,
  syncBillWiseForPostedVoucherInTx,
} from "@coridawn/services/billwise";
import { reversePurchaseBillProcurementInTx } from "@coridawn/services/procurement";
import {
  createStockValuation,
  reverseVoucherStockMovementsInTx,
  type BatchExpiryRow,
} from "@coridawn/services/stock";
import { readGate, writeGate } from "@/lib/tenant-gate";
import { sanitizeActionError } from "@/lib/safe-error";
import { validateDraftCpcBeforePostInTx } from "@coridawn/services";
import { getCpcSchemaCapsInTx } from "@coridawn/services/cpc";
import {
  createDraftVoucher,
  updateDraftVoucher,
  postVoucher,
  reverseVoucher,
  amendVoucher,
  previewVoucherLedgerEffects,
  type CreateVoucherInput,
  type VoucherPreviewResult,
} from "@coridawn/kernel";

const dbSql = createSql();

function revalidateVoucherPaths() {
  revalidatePath("/", "layout");
  revalidatePath("/vouchers");
  revalidatePath("/purchases/bills");
  revalidatePath("/sales/invoices");
}

type DraftResult = Awaited<ReturnType<typeof createDraftVoucher>>;
type PostResult = Awaited<ReturnType<typeof postVoucher>>;
type ReverseResult = Awaited<ReturnType<typeof reverseVoucher>>;
type AmendResult = Awaited<ReturnType<typeof amendVoucher>>;

type VoucherRow = typeof schema.voucher.$inferSelect;
type VoucherLineRow = typeof schema.voucherLine.$inferSelect;
type VoucherStockLineRow = typeof schema.voucherStockLine.$inferSelect;
type BillAllocationRow = typeof schema.billAllocation.$inferSelect;
export type StockItemOption = {
  id: string;
  name: string;
  itemType: "stock" | "service" | "non-stock";
  unitId?: string | null;
  baseUnit: string | null;
  defaultPurchaseUnitId?: string | null;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnitId?: string | null;
  defaultSalesUnit?: string | null;
  unitConversions?: UnitConversionInputRow[];
  hsnSac: string | null;
  gstRate: string | null;
  standardSellingPrice: string | null;
  standardCost: string | null;
  incomeAccountId: string | null;
  expenseAccountId: string | null;
  allowNegativeStock: boolean;
  isBatchWise?: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number | null;
  defaultGodownId?: string | null;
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
  isSerialWise?: boolean;
  currentStock: string;
  isActive: boolean;
  reorderLevel: string | null;
};
type GodownOption = {
  id: string;
  name: string;
  allowDirectStock?: boolean;
  isActive?: boolean;
  isDefault?: boolean;
  parentId?: string | null;
  hierarchyPath?: string | null;
  stateCode?: string | null;
  city?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
};
export type UnitOption = {
  id: string;
  name: string;
  symbol: string | null;
  uqc: string | null;
};
export type QuickStockGroupOption = {
  id: string;
  name: string;
  parentId: string | null;
  defaultHsnSac: string | null;
  defaultGstTaxability: string | null;
  defaultGstRate: string | null;
  defaultValuationMethod: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
};
export type QuickStockCategoryOption = {
  id: string;
  name: string;
  parentId: string | null;
};
export type QuickLedgerOption = {
  id: string;
  name: string;
  code: string | null;
};

export type VoucherLineCostAllocationRow = {
  id: string;
  voucherLineId: string;
  costCategoryId: string | null;
  costCategoryName: string | null;
  costCentreId: string | null;
  costCentreName: string | null;
  amountPaise: number;
  amount: string;
  sharePercent: string;
  shareBasis: string | null;
  source: string | null;
  postingType?: "REAL" | "STATISTICAL" | null;
  profitCentreId?: string | null;
};

export type VoucherDetail = {
  voucher: VoucherRow;
  lines: VoucherLineRow[];
  stockLines: VoucherStockLineRow[];
  billAllocations: BillAllocationRow[];
  costCentreAllocations?: VoucherLineCostAllocationRow[];
  profitCentreNamesById?: Record<string, string>;
};

export type InventoryMasters = {
  stockItems: StockItemOption[];
  godowns: GodownOption[];
  units?: UnitOption[];
  stockGroups?: QuickStockGroupOption[];
  stockCategories?: QuickStockCategoryOption[];
  incomeLedgers?: QuickLedgerOption[];
  expenseLedgers?: QuickLedgerOption[];
  multiGodownEnabled?: boolean;
};

/** Postgres and Better Auth throw differently; both must reach the user as text. */
function messageOf(err: unknown, fallback: string): string {
  return sanitizeActionError(err, fallback, "vouchers-action");
}

async function releaseGstDocumentsForVoucher(
  tx: ReturnType<typeof createDb>,
  companyId: string,
  voucherId: string,
  userId = "system",
): Promise<void> {
  await tx.execute(sql`
    UPDATE gst_document
    SET status = 'cancelled',
        cancelled_at = COALESCE(cancelled_at, NOW()),
        cancelled_by = COALESCE(cancelled_by, ${userId})
    WHERE company_id = ${companyId}::uuid
      AND voucher_id = ${voucherId}::uuid
      AND status <> 'cancelled'
  `);
}

async function releaseBankMatchesForVoucher(
  tx: ReturnType<typeof createDb>,
  companyId: string,
  voucherId: string,
): Promise<void> {
  await tx.execute(sql`
    WITH released_rows AS (
      UPDATE bank_statement_row
      SET status = 'unmatched', voucher_id = NULL
      WHERE company_id = ${companyId}::uuid
        AND voucher_id = ${voucherId}::uuid
        AND status = 'matched'
      RETURNING id
    )
    UPDATE bank_match
    SET state = 'reversed'
    WHERE company_id = ${companyId}::uuid
      AND state = 'confirmed'
      AND row_id IN (SELECT id FROM released_rows)
  `);
}

export type ServerActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      code: string;
      details?: unknown;
      duplicateMatches?: DuplicateMatch[];
    };

interface TenantContext {
  userId: string;
  companyId: string;
  role: string;
}

/**
 * Resolves session, active tenant company, and validates membership, RBAC, and subscription
 * via the shared `readGate()` / `writeGate()` helpers.
 */
async function getTenantContext(
  requireWrite: boolean | Permission = false,
): Promise<
  { ok: true; ctx: TenantContext } | { ok: false; error: string; code: string }
> {
  const gate = requireWrite
    ? await writeGate(
        typeof requireWrite === "string" ? requireWrite : undefined,
      )
    : await readGate();
  if (!gate.ok) {
    return {
      ok: false,
      error: gate.error,
      code:
        gate.code === "SIGNED-OUT"
          ? "UNAUTHORIZED"
          : gate.code === "NOT-A-MEMBER"
            ? "FORBIDDEN"
            : gate.code === "NO-COMPANY"
              ? "NO_ACTIVE_COMPANY"
              : gate.code === "ROLE_FORBIDDEN"
                ? "PERMISSION_DENIED"
                : gate.code,
    };
  }

  return {
    ok: true,
    ctx: {
      userId: gate.tenant.userId,
      companyId: gate.tenant.companyId,
      role: gate.tenant.role,
    },
  };
}

const ALLOWED_SORT_COLUMNS = {
  date: schema.voucher.date,
  voucherNumber: schema.voucher.voucherNumber,
  voucherType: schema.voucher.voucherType,
  partyName: schema.voucher.partyName,
  totalAmount: schema.voucher.totalAmount,
  status: schema.voucher.status,
} as const;

/**
 * Lists vouchers with parameterized server-side filters, keyset/offset pagination,
 * and whitelisted sorting inside withTenantTx (B6).
 */
export async function getVouchersAction(params?: {
  voucherType?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  party?: string;
  minAmount?: string;
  maxAmount?: string;
  q?: string;
  sortField?: string;
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}): Promise<
  ServerActionResult<{
    vouchers: VoucherRow[];
    totalCount: number;
    voucherGroupIds: Record<string, string[]>;
  }>
> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.min(200, Math.max(1, params?.pageSize || 100));
  const offset = (page - 1) * pageSize;

  try {
    const res = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const conditions = [eq(schema.voucher.companyId, companyId)];

      if (params?.voucherType && params.voucherType !== "all") {
        const vt =
          params.voucherType === "purchases" ? "purchase" : params.voucherType;
        conditions.push(eq(schema.voucher.voucherType, vt));
      }
      if (params?.status && params.status !== "all") {
        conditions.push(eq(schema.voucher.status, params.status));
      }
      if (params?.fromDate) {
        conditions.push(gte(schema.voucher.date, params.fromDate));
      }
      if (params?.toDate) {
        conditions.push(lte(schema.voucher.date, params.toDate));
      }
      if (params?.party) {
        conditions.push(ilike(schema.voucher.partyName, `%${params.party}%`));
      }
      if (params?.minAmount && /^\d+(\.\d+)?$/.test(params.minAmount)) {
        conditions.push(
          sql`${schema.voucher.totalAmount}::numeric >= ${params.minAmount}::numeric`,
        );
      }
      if (params?.maxAmount && /^\d+(\.\d+)?$/.test(params.maxAmount)) {
        conditions.push(
          sql`${schema.voucher.totalAmount}::numeric <= ${params.maxAmount}::numeric`,
        );
      }
      if (params?.q && params.q.trim()) {
        const needle = `%${params.q.trim().slice(0, 120)}%`;
        const searchOr = or(
          ilike(schema.voucher.voucherNumber, needle),
          ilike(schema.voucher.partyName, needle),
          ilike(schema.voucher.narration, needle),
          ilike(schema.voucher.referenceNo, needle),
        );
        if (searchOr) conditions.push(searchOr);
      }

      const whereClause = and(...conditions);

      const sortKey = (
        params?.sortField && params.sortField in ALLOWED_SORT_COLUMNS
          ? params.sortField
          : "date"
      ) as keyof typeof ALLOWED_SORT_COLUMNS;
      const sortCol = ALLOWED_SORT_COLUMNS[sortKey];
      const primaryOrder =
        params?.sortDir === "asc" ? asc(sortCol) : desc(sortCol);

      const vouchers = await tx
        .select()
        .from(schema.voucher)
        .where(whereClause)
        .orderBy(primaryOrder, desc(schema.voucher.createdAt))
        .limit(pageSize)
        .offset(offset);

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.voucher)
        .where(whereClause);

      const voucherGroupIds: Record<string, string[]> = {};
      if (vouchers.length > 0) {
        const ids = vouchers.map((v) => v.id);
        const groupLinks = await tx
          .select({
            voucherId: schema.voucherLine.voucherId,
            groupId: schema.account.accountGroupId,
          })
          .from(schema.voucherLine)
          .innerJoin(
            schema.account,
            eq(schema.account.id, schema.voucherLine.accountId),
          )
          .where(inArray(schema.voucherLine.voucherId, ids));
        for (const row of groupLinks) {
          if (!row.groupId) continue;
          const bucket = (voucherGroupIds[row.voucherId] ??= []);
          if (!bucket.includes(row.groupId)) bucket.push(row.groupId);
        }
      }

      return {
        vouchers,
        totalCount: countRow?.count ?? 0,
        voucherGroupIds,
      };
    });

    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to fetch vouchers"),
      code: "QUERY_FAILED",
    };
  }
}

/**
 * Fetches a single voucher by ID including all lines, stock lines, and bill allocations.
 */
export async function getVoucherByIdAction(
  voucherId: string,
): Promise<ServerActionResult<VoucherDetail>> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const data = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const [v] = await tx
        .select()
        .from(schema.voucher)
        .where(
          and(
            eq(schema.voucher.id, voucherId),
            eq(schema.voucher.companyId, companyId),
          ),
        );

      if (!v) {
        throw new Error("Voucher not found");
      }

      const lines = await tx
        .select()
        .from(schema.voucherLine)
        .where(eq(schema.voucherLine.voucherId, voucherId));

      const stockLines = await tx
        .select()
        .from(schema.voucherStockLine)
        .where(eq(schema.voucherStockLine.voucherId, voucherId));

      const billAllocations = await tx
        .select()
        .from(schema.billAllocation)
        .where(eq(schema.billAllocation.voucherId, voucherId));

      const caps = await getCpcSchemaCapsInTx(tx);
      const ccAllocRes = await tx.execute<{
        id: string;
        voucher_line_id: string;
        cost_category_id: string | null;
        cost_category_name: string | null;
        cost_centre_id: string | null;
        cost_centre_name: string | null;
        amount_paise: number;
        amount: string;
        share_percent: string;
        share_basis: string | null;
        source: string | null;
        posting_type: string | null;
        profit_centre_id: string | null;
      }>(sql`
        SELECT
          cca.id::text,
          cca.voucher_line_id::text,
          cca.cost_category_id::text,
          cat.name AS cost_category_name,
          cca.cost_centre_id::text,
          COALESCE(cc.name, cca.cost_centre_name) AS cost_centre_name,
          COALESCE(cca.amount_paise, 0)::int AS amount_paise,
          COALESCE(cca.amount, '0.00')::text AS amount,
          COALESCE(cca.share_percent, '0.00')::text AS share_percent,
          cca.share_basis,
          cca.source,
          ${caps.allocPostingType ? sql`COALESCE(cca.posting_type, 'REAL')` : sql`'REAL'`} AS posting_type,
          ${caps.allocPostingType ? sql`cca.profit_centre_id::text` : sql`NULL::text`} AS profit_centre_id
        FROM cost_centre_allocation cca
        LEFT JOIN cost_centre cc ON cc.id = cca.cost_centre_id
        LEFT JOIN cost_category cat ON cat.id = cca.cost_category_id
        WHERE cca.company_id = ${companyId}::uuid
          AND cca.voucher_line_id IN (
            SELECT id FROM voucher_line WHERE voucher_id = ${voucherId}::uuid AND company_id = ${companyId}::uuid
          )
          AND cca.superseded_by IS NULL
        ORDER BY cca.created_at ASC
      `);

      const pcIds = Array.from(
        new Set(
          [
            v.defaultProfitCentreId,
            ...lines.map((l) => l.profitCentreId),
            ...stockLines.map((s) => s.profitCentreId),
            ...ccAllocRes.map((r) => r.profit_centre_id),
          ].filter((id): id is string => Boolean(id)),
        ),
      );
      const profitCentreNamesById: Record<string, string> = {};
      if (pcIds.length > 0) {
        const pcRows = await tx
          .select({
            id: schema.profitCentre.id,
            name: schema.profitCentre.name,
            isSystem: schema.profitCentre.isSystem,
          })
          .from(schema.profitCentre)
          .where(
            and(
              eq(schema.profitCentre.companyId, companyId),
              inArray(schema.profitCentre.id, pcIds),
            ),
          );
        for (const row of pcRows) {
          if (!row.isSystem) {
            profitCentreNamesById[row.id] = row.name;
          }
        }
      }

      const costCentreAllocations: VoucherLineCostAllocationRow[] =
        ccAllocRes.map((r) => ({
          id: r.id,
          voucherLineId: r.voucher_line_id,
          costCategoryId: r.cost_category_id,
          costCategoryName: r.cost_category_name,
          costCentreId: r.cost_centre_id,
          costCentreName: r.cost_centre_name,
          amountPaise: Number(r.amount_paise ?? 0),
          amount: r.amount,
          sharePercent: r.share_percent,
          shareBasis: r.share_basis,
          source: r.source,
          postingType:
            r.posting_type === "STATISTICAL" ? "STATISTICAL" : "REAL",
          profitCentreId: r.profit_centre_id ?? null,
        }));

      return {
        voucher: v,
        lines,
        stockLines,
        billAllocations,
        costCentreAllocations,
        profitCentreNamesById,
      };
    });

    return { ok: true, data };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "";
    const isNotFound =
      /voucher not found/i.test(rawMsg) ||
      /invalid input syntax for type uuid/i.test(rawMsg);
    return {
      ok: false,
      error: messageOf(err, "Failed to load voucher details"),
      code: isNotFound ? "NOT_FOUND" : "ACTION_FAILED",
    };
  }
}

/**
 * Ledger picker entries: every active account with its running balance.
 */
export type VoucherAccountOption = {
  id: string;
  name: string;
  isParty: boolean;
  partyType: string | null;
  balance: string;
  balanceType: string;
};

/**
 * Fetches active accounts for ledger autocomplete with their current balances.
 */
export async function getAccountsForVoucherAction(): Promise<
  ServerActionResult<VoucherAccountOption[]>
> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const rows = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const accounts = await tx
        .select({
          id: schema.account.id,
          name: schema.account.name,
          isParty: schema.account.isParty,
          partyType: schema.account.partyType,
          balance: sql<string>`coalesce(${schema.accountBalance.netBalance}, '0.00')`,
          balanceType: sql<string>`coalesce(${schema.accountBalance.netBalanceType}, 'Dr')`,
        })
        .from(schema.account)
        .leftJoin(
          schema.accountBalance,
          and(
            eq(schema.accountBalance.accountId, schema.account.id),
            eq(schema.accountBalance.companyId, companyId),
          ),
        )
        .where(eq(schema.account.companyId, companyId))
        .orderBy(schema.account.name);

      return accounts;
    });

    return { ok: true, data: rows };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to fetch accounts"),
      code: "ACCOUNTS_LOAD_FAILED",
    };
  }
}

/**
 * Fetches godowns and stock items for inventory lines.
 */
export async function getInventoryMastersAction(
  options: { includeInactive?: boolean } = {},
): Promise<ServerActionResult<InventoryMasters>> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const data = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const itemRows = await tx.execute<{
        id: string;
        name: string;
        itemType: string;
        unitId: string | null;
        baseUnit: string | null;
        defaultPurchaseUnitId: string | null;
        defaultPurchaseUnit: string | null;
        defaultSalesUnitId: string | null;
        defaultSalesUnit: string | null;
        hsnSac: string | null;
        gstRate: string | null;
        standardSellingPrice: string | null;
        standardCost: string | null;
        incomeAccountId: string | null;
        expenseAccountId: string | null;
        allowNegativeStock: boolean;
        isBatchWise: boolean;
        trackExpiry: boolean;
        shelfLifeDays: number | null;
        defaultGodownId: string | null;
        stockGroupId: string | null;
        stockGroupName: string | null;
        stockCategoryId: string | null;
        stockCategoryName: string | null;
        defaultCostCentreId: string | null;
        defaultProfitCentreId: string | null;
        isSerialWise: boolean;
        currentStock: string;
        isActive: boolean;
        reorderLevel: string | null;
      }>(sql`
        SELECT 
          i.id,
          i.name,
          COALESCE(i.item_type, 'stock') AS "itemType",
          i.unit_id::text AS "unitId",
          COALESCE(u.symbol, i.base_unit) AS "baseUnit",
          i.default_purchase_unit_id::text AS "defaultPurchaseUnitId",
          COALESCE(dpu.symbol, i.default_purchase_unit) AS "defaultPurchaseUnit",
          i.default_sales_unit_id::text AS "defaultSalesUnitId",
          COALESCE(dsu.symbol, i.default_sales_unit) AS "defaultSalesUnit",
          i.hsn_sac AS "hsnSac",
          COALESCE(i.gst_rate::text, '0.00') AS "gstRate",
          i.standard_selling_price::text AS "standardSellingPrice",
          i.standard_cost::text AS "standardCost",
          i.income_account_id AS "incomeAccountId",
          i.expense_account_id AS "expenseAccountId",
          COALESCE(i.allow_negative_stock, false) AS "allowNegativeStock",
          COALESCE(i.is_batch_wise, false) AS "isBatchWise",
          COALESCE(i.track_expiry, false) AS "trackExpiry",
          i.shelf_life_days AS "shelfLifeDays",
          i.default_godown_id::text AS "defaultGodownId",
          i.stock_group_id::text AS "stockGroupId",
          COALESCE(sg.name, i.stock_group_name) AS "stockGroupName",
          i.stock_category_id::text AS "stockCategoryId",
          COALESCE(sc.name, i.stock_category_name) AS "stockCategoryName",
          i.default_cost_centre_id::text AS "defaultCostCentreId",
          i.default_profit_centre_id::text AS "defaultProfitCentreId",
          COALESCE(i.is_serial_wise, false) AS "isSerialWise",
          i.is_active AS "isActive",
          i.reorder_level::text AS "reorderLevel",
          (
            CASE
              WHEN COALESCE(BOOL_OR(m.kind = 'opening'), false) THEN 0
              ELSE COALESCE(i.opening_quantity, 0)
            END +
            COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.quantity WHEN m.direction = 'out' THEN -m.quantity ELSE 0 END), 0)
          )::text AS "currentStock"
        FROM stock_item i
        LEFT JOIN unit u ON u.id = i.unit_id
        LEFT JOIN unit dpu ON dpu.id = i.default_purchase_unit_id
        LEFT JOIN unit dsu ON dsu.id = i.default_sales_unit_id
        LEFT JOIN stock_group sg ON sg.id = i.stock_group_id
        LEFT JOIN stock_category sc ON sc.id = i.stock_category_id
        LEFT JOIN stock_movement m ON m.stock_item_id = i.id AND m.company_id = i.company_id
        WHERE i.company_id = ${companyId}::uuid
          AND (${options.includeInactive ?? false}::boolean OR i.is_active = true)
        GROUP BY i.id, u.symbol, dpu.symbol, dsu.symbol, sg.name, sc.name
        ORDER BY i.name
      `);

      const items: StockItemOption[] = itemRows.map((r) => ({
        id: r.id,
        name: r.name,
        itemType: (r.itemType === "service" ? "service" : "stock") as
          "stock" | "service",
        unitId: r.unitId,
        baseUnit: r.baseUnit,
        defaultPurchaseUnitId: r.defaultPurchaseUnitId,
        defaultPurchaseUnit: r.defaultPurchaseUnit,
        defaultSalesUnitId: r.defaultSalesUnitId,
        defaultSalesUnit: r.defaultSalesUnit,
        hsnSac: r.hsnSac,
        gstRate: r.gstRate,
        standardSellingPrice: r.standardSellingPrice,
        standardCost: r.standardCost,
        incomeAccountId: r.incomeAccountId,
        expenseAccountId: r.expenseAccountId,
        allowNegativeStock: r.allowNegativeStock,
        isBatchWise: r.isBatchWise,
        trackExpiry: r.trackExpiry,
        shelfLifeDays: r.shelfLifeDays ?? null,
        defaultGodownId: r.defaultGodownId ?? null,
        stockGroupId: r.stockGroupId ?? null,
        stockGroupName: r.stockGroupName ?? null,
        stockCategoryId: r.stockCategoryId ?? null,
        stockCategoryName: r.stockCategoryName ?? null,
        defaultCostCentreId: r.defaultCostCentreId ?? null,
        defaultProfitCentreId: r.defaultProfitCentreId ?? null,
        isSerialWise: r.isSerialWise,
        currentStock:
          r.itemType === "service" ? "0.0000" : r.currentStock || "0.0000",
        isActive: r.isActive,
        reorderLevel: r.reorderLevel,
      }));

      const [
        convRows,
        godowns,
        units,
        stockGroups,
        stockCategories,
        incomeLedgers,
        expenseLedgers,
        companyFlags,
      ] = await Promise.all([
        tx.execute<{
          itemId: string;
          altUnitId: string;
          altUnitSymbol: string | null;
          altUnitName: string;
          baseUnitId: string;
          parentUnitId: string | null;
          parentUnitSymbol: string | null;
          parentUnitName: string | null;
          parentFactor: string | null;
          purchaseRate: string | null;
          salesRate: string | null;
          factor: string;
          role: string | null;
          sortOrder: number;
        }>(sql`
          SELECT c.item_id::text AS "itemId",
                 c.alt_unit_id::text AS "altUnitId",
                 au.symbol AS "altUnitSymbol",
                 au.name AS "altUnitName",
                 c.base_unit_id::text AS "baseUnitId",
                 c.parent_unit_id::text AS "parentUnitId",
                 pu.symbol AS "parentUnitSymbol",
                 pu.name AS "parentUnitName",
                 c.parent_factor::text AS "parentFactor",
                 c.purchase_rate::text AS "purchaseRate",
                 c.sales_rate::text AS "salesRate",
                 c.factor::text AS factor,
                 COALESCE(c.role, 'both') AS role,
                 c.sort_order::int AS "sortOrder"
          FROM item_unit_conversion c
          JOIN unit au ON au.id = c.alt_unit_id AND au.company_id = c.company_id
          LEFT JOIN unit pu ON pu.id = c.parent_unit_id AND pu.company_id = c.company_id
          WHERE c.company_id = ${companyId}::uuid
          ORDER BY c.sort_order ASC, c.created_at ASC
        `),
        tx
          .select({
            id: schema.godown.id,
            name: schema.godown.name,
            allowDirectStock: schema.godown.allowDirectStock,
            isActive: schema.godown.isActive,
            isDefault: schema.godown.isDefault,
            parentId: schema.godown.parentId,
            hierarchyPath: schema.godown.hierarchyPath,
            stateCode: schema.godown.stateCode,
            city: schema.godown.city,
            defaultCostCentreId: schema.godown.defaultCostCentreId,
            defaultProfitCentreId: schema.godown.defaultProfitCentreId,
          })
          .from(schema.godown)
          .where(eq(schema.godown.companyId, companyId)),
        tx
          .select({
            id: schema.unit.id,
            name: schema.unit.name,
            symbol: schema.unit.symbol,
            uqc: schema.unit.uqc,
          })
          .from(schema.unit)
          .where(eq(schema.unit.companyId, companyId)),
        tx
          .select({
            id: schema.stockGroup.id,
            name: schema.stockGroup.name,
            parentId: schema.stockGroup.parentId,
            defaultHsnSac: schema.stockGroup.defaultHsnSac,
            defaultGstTaxability: schema.stockGroup.defaultGstTaxability,
            defaultGstRate: schema.stockGroup.defaultGstRate,
            defaultValuationMethod: schema.stockGroup.defaultValuationMethod,
            defaultCostCentreId: schema.stockGroup.defaultCostCentreId,
            defaultProfitCentreId: schema.stockGroup.defaultProfitCentreId,
          })
          .from(schema.stockGroup)
          .where(eq(schema.stockGroup.companyId, companyId)),
        tx
          .select({
            id: schema.stockCategory.id,
            name: schema.stockCategory.name,
            parentId: schema.stockCategory.parentId,
          })
          .from(schema.stockCategory)
          .where(eq(schema.stockCategory.companyId, companyId)),
        tx
          .select({
            id: schema.account.id,
            name: schema.account.name,
            code: schema.account.code,
          })
          .from(schema.account)
          .innerJoin(
            schema.accountGroup,
            eq(schema.account.accountGroupId, schema.accountGroup.id),
          )
          .where(
            and(
              eq(schema.account.companyId, companyId),
              eq(schema.accountGroup.nature, "income"),
            ),
          )
          .orderBy(asc(schema.account.name)),
        tx
          .select({
            id: schema.account.id,
            name: schema.account.name,
            code: schema.account.code,
          })
          .from(schema.account)
          .innerJoin(
            schema.accountGroup,
            eq(schema.account.accountGroupId, schema.accountGroup.id),
          )
          .where(
            and(
              eq(schema.account.companyId, companyId),
              eq(schema.accountGroup.nature, "expense"),
            ),
          )
          .orderBy(asc(schema.account.name)),
        tx
          .select({
            multiGodownEnabled: schema.company.multiGodownEnabled,
          })
          .from(schema.company)
          .where(eq(schema.company.id, companyId))
          .limit(1),
      ]);

      const convByItem = new Map<string, UnitConversionInputRow[]>();
      for (const c of convRows) {
        const list = convByItem.get(c.itemId);
        const row: UnitConversionInputRow = {
          altUnitId: c.altUnitId,
          altUnitSymbol: c.altUnitSymbol ?? null,
          altUnitName: c.altUnitName,
          baseUnitId: c.baseUnitId,
          parentUnitId: c.parentUnitId ?? null,
          parentUnitSymbol: c.parentUnitSymbol ?? null,
          parentUnitName: c.parentUnitName ?? null,
          parentFactor: c.parentFactor ?? null,
          purchaseRate: c.purchaseRate ?? null,
          salesRate: c.salesRate ?? null,
          factor: c.factor,
          role: c.role ?? "both",
          sortOrder: c.sortOrder ?? 0,
        };
        if (list) list.push(row);
        else convByItem.set(c.itemId, [row]);
      }

      const enrichedItems = items.map((item) => {
        const unitConversions = convByItem.get(item.id) ?? [];
        if (!item.stockGroupId) {
          return { ...item, unitConversions };
        }
        const grp = resolveInheritedGroupCpcDefaults(
          stockGroups,
          item.stockGroupId,
        );
        return {
          ...item,
          unitConversions,
          resolvedGroupCostCentreId: grp.defaultCostCentreId,
          resolvedGroupCostCentreName: grp.costCentreSourceGroupName,
          resolvedGroupProfitCentreId: grp.defaultProfitCentreId,
          resolvedGroupProfitCentreName: grp.profitCentreSourceGroupName,
        };
      });

      return {
        stockItems: enrichedItems,
        godowns,
        units,
        stockGroups,
        stockCategories,
        incomeLedgers,
        expenseLedgers,
        multiGodownEnabled: Boolean(companyFlags[0]?.multiGodownEnabled),
      };
    });

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to load inventory masters"),
      code: "INVENTORY_LOAD_FAILED",
    };
  }
}

export interface QuickCreateItemInput {
  name: string;
  sku?: string | null;
  alias?: string | null;
  description?: string | null;
  itemType: "stock" | "service" | "non-stock";
  stockGroupId?: string | null;
  stockCategoryId?: string | null;
  defaultGodownId?: string | null;
  unitId?: string | null;
  baseUnit: string;
  alternateUnitId?: string | null;
  alternateUnitRole?: ItemUnitRole | null;
  altUnit?: string | null;
  altUnitNumerator?: string | null;
  altUnitDenominator?: string | null;
  defaultPurchaseUnitId?: string | null;
  defaultSalesUnitId?: string | null;
  sellingPrice?: string;
  standardCost?: string;
  mrp?: string | null;
  barcode?: string | null;
  gstRate?: string;
  hsnSac?: string;
  hsnDescription?: string | null;
  taxCalculationType?: TaxCalculationType;
  taxability?: ItemGstApplicability;
  taxInclusive?: boolean;
  isTaxInclusivePurchase?: boolean;
  cessRate?: string | null;
  cessPerUnitPaise?: number;
  reverseCharge?: boolean;
  itcEligibility?: ItemItcEligibility;
  taxEffectiveFrom?: string | null;
  taxSlabs?: ItemTaxSlabInput[];
  valuationMethod?: (typeof VALUATION_METHODS)[number];
  incomeAccountId?: string | null;
  expenseAccountId?: string | null;
  allowNegativeStock?: boolean;
  isBatchWise?: boolean;
  trackExpiry?: boolean;
  isSerialWise?: boolean;
  reorderLevel?: string | null;
  reorderQty?: string | null;
  reorderMinOrderQty?: string | null;
  reorderMaxOrderQty?: string | null;
  minStockLevel?: string | null;
  maxStockLevel?: string | null;
  shelfLifeDays?: number | null;
  expiryAlertDays?: number | null;
  openingQuantity?: string;
  godownId?: string | null;
  openingBalances?: Array<{
    branchGstinId?: string | null;
    branchLabel?: string | null;
    godownId: string | null;
    unitId?: string | null;
    batchName?: string | null;
    manufacturingDate?: string | null;
    expiryDate?: string | null;
    quantity: string;
    rate?: string;
  }>;
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
  source?: string;
  sourceRef?: string | null;
  verified?: boolean;
}

export async function quickCreateItemAction(
  input: QuickCreateItemInput,
): Promise<ServerActionResult<StockItemOption>> {
  const authRes = await getTenantContext("master:write");
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return {
      ok: false,
      error: "Item name cannot be empty.",
      code: "INVALID_ITEM_NAME",
    };
  }

  const resolvedHsnSac = input.hsnSac?.trim() || "";

  // Statutory Indian GST validation:
  // - Goods (itemType = 'stock') fall under Chapters 01 through 97 and cannot have SAC (99xxxx)
  // - Services (itemType = 'service') fall under Chapter 99 (SAC)
  if (
    input.itemType === "stock" &&
    resolvedHsnSac &&
    resolvedHsnSac.startsWith("99")
  ) {
    return {
      ok: false,
      error:
        "Goods cannot have a Services Accounting Code (SAC 99xxxx). Please specify a valid HSN (Chapters 01–97, e.g. 8413 for pumps).",
      code: "INVALID_HSN_FOR_GOODS",
    };
  }

  if (
    input.itemType === "service" &&
    resolvedHsnSac &&
    !resolvedHsnSac.startsWith("99")
  ) {
    return {
      ok: false,
      error:
        "Services must have a Services Accounting Code starting with 99 (e.g. 9983 for professional services, 9987 for maintenance).",
      code: "INVALID_SAC_FOR_SERVICE",
    };
  }

  try {
    await ensureCompanyMasters(companyId, { userId });
  } catch (err) {
    console.error(
      "[ensureCompanyMasters] lazy setup failed in quickCreateItemAction:",
      err,
    );
  }

  try {
    const newItem = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      // 1. Resolve unit by unitId first, or fallback to matching/creating by symbol
      let unitSymbol = (
        input.baseUnit || (input.itemType === "service" ? "Hrs" : "Nos")
      ).trim();
      let unitId: string | undefined;
      if (input.unitId) {
        const byId = await tx.execute<{
          id: string;
          name: string;
          symbol: string | null;
        }>(sql`
          SELECT id, name, symbol FROM unit
          WHERE company_id = ${companyId}::uuid AND id = ${input.unitId}::uuid
          LIMIT 1
        `);
        if (byId[0]) {
          unitId = byId[0].id;
          unitSymbol = byId[0].symbol ?? byId[0].name;
        }
      }
      if (!unitId) {
        const existingUnits = await tx.execute<{
          id: string;
          name: string;
          symbol: string | null;
        }>(sql`
          SELECT id, name, symbol FROM unit
          WHERE company_id = ${companyId}::uuid
            AND (lower(btrim(name)) = lower(${unitSymbol}) OR lower(btrim(symbol)) = lower(${unitSymbol}))
          LIMIT 1
        `);
        unitId = existingUnits[0]?.id;
        if (existingUnits[0]?.symbol) {
          unitSymbol = existingUnits[0].symbol;
        }
      }
      if (!unitId) {
        const createdUnit = await tx.execute<{ id: string }>(sql`
          INSERT INTO unit (company_id, name, symbol, is_simple, decimal_places)
          VALUES (${companyId}::uuid, ${unitSymbol}, ${unitSymbol}, true, 2)
          RETURNING id
        `);
        unitId = createdUnit[0]?.id;
      }

      // 1b. Guard container / inactive godowns before creating item or posting opening stock
      const candidateGodownIds = new Set<string>();
      if (input.defaultGodownId) candidateGodownIds.add(input.defaultGodownId);
      if (input.godownId) candidateGodownIds.add(input.godownId);
      for (const row of input.openingBalances ?? []) {
        if (row.godownId && Number(row.quantity || "0") > 0) {
          candidateGodownIds.add(row.godownId);
        }
      }
      if (candidateGodownIds.size > 0) {
        const gRows = await tx
          .select({
            id: schema.godown.id,
            name: schema.godown.name,
            allowDirectStock: schema.godown.allowDirectStock,
            isActive: schema.godown.isActive,
          })
          .from(schema.godown)
          .where(
            and(
              eq(schema.godown.companyId, companyId),
              inArray(schema.godown.id, [...candidateGodownIds]),
            ),
          );
        const byGid = new Map(gRows.map((g) => [g.id, g]));
        for (const gid of candidateGodownIds) {
          const g = byGid.get(gid);
          if (!g) throw new Error("Selected godown was not found.");
          if (!g.isActive) {
            throw new Error(`Godown "${g.name}" is inactive.`);
          }
          if (!g.allowDirectStock) {
            throw new Error(
              `Godown "${g.name}" is a container-only group and cannot hold direct stock.`,
            );
          }
        }
      }

      // 2. Resolve default sales and purchase ledgers for income/expense (respect explicit overrides; exclude import/export/return ledgers)
      const salesAccount = input.incomeAccountId
        ? [{ id: input.incomeAccountId }]
        : await tx.execute<{ id: string }>(sql`
            SELECT a.id FROM account a
            JOIN account_group g ON g.id = a.account_group_id
            WHERE a.company_id = ${companyId}::uuid
              AND (g.reserved_key = 'sales_accounts' OR g.nature = 'income' OR lower(btrim(a.name)) = 'sales')
              AND upper(coalesce(a.code, '')) NOT IN ('SAL_EXPORT', 'SAL_EXEMPT', 'SAL_RET')
              AND lower(a.name) NOT LIKE '%export%'
              AND lower(a.name) NOT LIKE '%exempt%'
              AND lower(a.name) NOT LIKE '%return%'
            ORDER BY
              CASE
                WHEN upper(coalesce(a.code, '')) = 'SAL01' THEN 0
                WHEN lower(btrim(a.name)) IN ('sales account', 'sales') THEN 1
                WHEN g.reserved_key = 'sales_accounts' THEN 2
                ELSE 3
              END,
              a.name ASC
            LIMIT 1
          `);
      const purchaseAccount = input.expenseAccountId
        ? [{ id: input.expenseAccountId }]
        : await tx.execute<{ id: string }>(sql`
            SELECT a.id FROM account a
            JOIN account_group g ON g.id = a.account_group_id
            WHERE a.company_id = ${companyId}::uuid
              AND (g.reserved_key = 'purchase_accounts' OR g.nature = 'expense' OR lower(btrim(a.name)) = 'purchase')
              AND upper(coalesce(a.code, '')) NOT IN ('PUR_IMPORT', 'PUR_RET')
              AND lower(a.name) NOT LIKE '%import%'
              AND lower(a.name) NOT LIKE '%return%'
            ORDER BY
              CASE
                WHEN upper(coalesce(a.code, '')) = 'PUR01' THEN 0
                WHEN lower(btrim(a.name)) IN ('purchase account', 'purchases', 'purchase') THEN 1
                WHEN g.reserved_key = 'purchase_accounts' THEN 2
                ELSE 3
              END,
              a.name ASC
            LIMIT 1
          `);

      const incomeAccountId = salesAccount[0]?.id || null;
      const expenseAccountId = purchaseAccount[0]?.id || null;

      const isCaptureCreate = input.source === "capture";
      const openingQty =
        !isCaptureCreate && input.itemType === "stock" && input.openingQuantity
          ? input.openingQuantity.trim()
          : "0.0000";
      const itemSource = input.source?.trim() || "manual";
      const itemSourceRef = input.sourceRef?.trim() || null;
      const itemVerified = isCaptureCreate ? false : (input.verified ?? true);

      const taxability: ItemGstApplicability = input.taxability ?? "applicable";
      const isTaxable = taxability === "applicable";
      const effectiveGstRate = isTaxable
        ? input.gstRate?.trim() || "0.00"
        : "0.00";
      const taxCalculationType: TaxCalculationType =
        input.taxCalculationType ?? "on_value";
      const legacyTaxability =
        taxability === "applicable" ? "taxable" : taxability;

      // Resolve alternate unit symbol & multiplier if alternateUnitId is provided
      let altUnitSymbol = input.altUnit?.trim() || null;
      if (input.alternateUnitId && !altUnitSymbol) {
        const altRows = await tx
          .select({ symbol: schema.unit.symbol, name: schema.unit.name })
          .from(schema.unit)
          .where(
            and(
              eq(schema.unit.companyId, companyId),
              eq(schema.unit.id, input.alternateUnitId),
            ),
          )
          .limit(1);
        altUnitSymbol = altRows[0]?.symbol ?? altRows[0]?.name ?? null;
      }
      const altConversion =
        input.altUnitNumerator &&
        input.altUnitDenominator &&
        Number(input.altUnitDenominator) > 0
          ? (
              Number(input.altUnitNumerator) / Number(input.altUnitDenominator)
            ).toFixed(4)
          : null;
      const altRole = normalizeItemUnitRole(input.alternateUnitRole);
      const conversionInputs =
        input.itemType === "stock" &&
        input.alternateUnitId &&
        altConversion &&
        Number(altConversion) > 0
          ? [
              {
                altUnitId: input.alternateUnitId,
                factor: altConversion,
                role: altRole,
              },
            ]
          : [];
      const normalizedConversions =
        conversionInputs.length > 0 && unitId
          ? validateItemUnitConversions(unitId, conversionInputs)
          : [];
      const defaultUnitCheck = validateDefaultTransactionUnits({
        baseUnitId: unitId ?? null,
        conversions: normalizedConversions,
        defaultPurchaseUnitId:
          input.itemType === "stock"
            ? (input.defaultPurchaseUnitId ?? null)
            : null,
        defaultSalesUnitId:
          input.itemType === "stock"
            ? (input.defaultSalesUnitId ?? null)
            : null,
      });
      if (!defaultUnitCheck.valid) {
        throw new Error(
          defaultUnitCheck.errors.defaultPurchaseUnitId ??
            defaultUnitCheck.errors.defaultSalesUnitId ??
            "Default transaction unit is invalid for this item.",
        );
      }

      const resolvedDefaultPurchaseUnitId =
        input.itemType === "stock"
          ? (input.defaultPurchaseUnitId ?? null)
          : null;
      const resolvedDefaultSalesUnitId =
        input.itemType === "stock" ? (input.defaultSalesUnitId ?? null) : null;
      const resolveUnitSymbolById = async (targetUnitId: string | null) => {
        if (!targetUnitId) return null;
        if (targetUnitId === unitId) return unitSymbol;
        if (targetUnitId === input.alternateUnitId && altUnitSymbol) {
          return altUnitSymbol;
        }
        const rows = await tx
          .select({ symbol: schema.unit.symbol, name: schema.unit.name })
          .from(schema.unit)
          .where(
            and(
              eq(schema.unit.companyId, companyId),
              eq(schema.unit.id, targetUnitId),
            ),
          )
          .limit(1);
        return rows[0]?.symbol ?? rows[0]?.name ?? null;
      };
      const defaultPurchaseUnitSymbol = await resolveUnitSymbolById(
        resolvedDefaultPurchaseUnitId,
      );
      const defaultSalesUnitSymbol = await resolveUnitSymbolById(
        resolvedDefaultSalesUnitId,
      );

      const dupGuard = await enforceDuplicatesInTx(
        tx,
        { companyId, userId },
        "stock_item",
        {
          name: trimmedName,
          sku: input.sku?.trim() || null,
          alias: input.alias?.trim() || null,
          barcode: input.barcode?.trim() || null,
        },
        {
          acknowledgeSimilar: input.acknowledgeSimilar,
          acknowledgedMatchIds: input.acknowledgedMatchIds,
          enforceSoftAck: true,
        },
      );

      // 3. Insert stock_item
      const inserted = await tx.execute<{
        id: string;
        name: string;
        item_type: string;
        base_unit: string | null;
        hsn_sac: string | null;
        gst_rate: string | null;
        standard_selling_price: string | null;
        standard_cost: string | null;
        income_account_id: string | null;
        expense_account_id: string | null;
        allow_negative_stock: boolean | null;
        is_batch_wise: boolean | null;
        is_serial_wise: boolean | null;
        opening_quantity: string | null;
        reorder_level: string | null;
      }>(sql`
        INSERT INTO stock_item (
          company_id,
          name,
          sku,
          alias,
          description,
          item_type,
          stock_group_id,
          stock_category_id,
          default_godown_id,
          unit_id,
          base_unit,
          default_purchase_unit_id,
          default_purchase_unit,
          default_sales_unit_id,
          default_sales_unit,
          alternate_unit_id,
          alt_unit,
          alt_conversion,
          alt_unit_numerator,
          alt_unit_denominator,
          standard_selling_price,
          standard_cost,
          mrp,
          barcode,
          gst_rate,
          hsn_sac,
          hsn_description,
          tax_calculation_type,
          taxability,
          tax_inclusive,
          is_tax_inclusive_purchase,
          is_exempt,
          is_nil_rated,
          is_non_gst,
          cess_rate,
          cess_per_unit_paise,
          reverse_charge,
          itc_eligibility,
          tax_effective_from,
          valuation_method,
          opening_quantity,
          reorder_level,
          reorder_qty,
          reorder_min_order_qty,
          reorder_max_order_qty,
          minimum_order_qty,
          min_stock_level,
          max_stock_level,
          income_account_id,
          expense_account_id,
          allow_negative_stock,
          is_batch_wise,
          track_expiry,
          shelf_life_days,
          expiry_alert_days,
          is_serial_wise,
          source,
          source_ref,
          verified,
          status,
          is_active
        ) VALUES (
          ${companyId}::uuid,
          ${trimmedName},
          ${input.sku?.trim() || null},
          ${input.alias?.trim() || null},
          ${input.description?.trim() || null},
          ${input.itemType},
          ${input.stockGroupId ? sql`${input.stockGroupId}::uuid` : sql`NULL`},
          ${input.stockCategoryId ? sql`${input.stockCategoryId}::uuid` : sql`NULL`},
          ${input.defaultGodownId ? sql`${input.defaultGodownId}::uuid` : sql`NULL`},
          ${unitId ? sql`${unitId}::uuid` : sql`NULL`},
          ${unitSymbol},
          ${resolvedDefaultPurchaseUnitId ? sql`${resolvedDefaultPurchaseUnitId}::uuid` : sql`NULL`},
          ${defaultPurchaseUnitSymbol},
          ${resolvedDefaultSalesUnitId ? sql`${resolvedDefaultSalesUnitId}::uuid` : sql`NULL`},
          ${defaultSalesUnitSymbol},
          ${input.alternateUnitId ? sql`${input.alternateUnitId}::uuid` : sql`NULL`},
          ${altUnitSymbol},
          ${altConversion ? sql`${altConversion}::numeric` : sql`NULL`},
          ${input.altUnitNumerator ? sql`${input.altUnitNumerator}::numeric` : sql`NULL`},
          ${input.altUnitDenominator ? sql`${input.altUnitDenominator}::numeric` : sql`NULL`},
          ${input.sellingPrice ? sql`${input.sellingPrice}::numeric` : sql`NULL`},
          ${input.standardCost ? sql`${input.standardCost}::numeric` : sql`NULL`},
          ${input.mrp ? sql`${input.mrp}::numeric` : sql`NULL`},
          ${input.barcode?.trim() || null},
          ${effectiveGstRate}::numeric,
          ${resolvedHsnSac || null},
          ${input.hsnDescription?.trim() || null},
          ${taxCalculationType},
          ${legacyTaxability},
          ${Boolean(input.taxInclusive)},
          ${Boolean(input.isTaxInclusivePurchase)},
          ${taxability === "exempt"},
          ${taxability === "nil_rated"},
          ${taxability === "non_gst"},
          ${input.cessRate?.trim() ? sql`${input.cessRate.trim()}::numeric` : sql`'0.00'::numeric`},
          ${Math.max(0, Math.round(input.cessPerUnitPaise ?? 0))},
          ${Boolean(input.reverseCharge)},
          ${input.itcEligibility ?? "eligible"},
          ${input.taxEffectiveFrom ? sql`${input.taxEffectiveFrom}::date` : sql`NULL`},
          ${input.valuationMethod ?? "weighted_average"},
          ${openingQty}::numeric,
          ${input.reorderLevel ? sql`${input.reorderLevel}::numeric` : sql`NULL`},
          ${input.reorderQty ? sql`${input.reorderQty}::numeric` : sql`NULL`},
          ${input.reorderMinOrderQty ? sql`${input.reorderMinOrderQty}::numeric` : sql`NULL`},
          ${input.reorderMaxOrderQty ? sql`${input.reorderMaxOrderQty}::numeric` : sql`NULL`},
          ${input.reorderMinOrderQty ? sql`${input.reorderMinOrderQty}::numeric` : sql`NULL`},
          ${input.minStockLevel ? sql`${input.minStockLevel}::numeric` : sql`NULL`},
          ${input.maxStockLevel ? sql`${input.maxStockLevel}::numeric` : sql`NULL`},
          ${incomeAccountId ? sql`${incomeAccountId}::uuid` : sql`NULL`},
          ${expenseAccountId ? sql`${expenseAccountId}::uuid` : sql`NULL`},
          ${Boolean(input.allowNegativeStock)},
          ${Boolean(input.isBatchWise || input.trackExpiry)},
          ${Boolean(input.trackExpiry)},
          ${input.shelfLifeDays ?? null},
          ${input.expiryAlertDays ?? 30},
          ${Boolean(input.isSerialWise)},
          ${itemSource},
          ${itemSourceRef},
          ${itemVerified},
          'active',
          true
        )
        RETURNING
          id,
          name,
          item_type,
          unit_id::text,
          base_unit,
          hsn_sac,
          gst_rate::text,
          standard_selling_price::text,
          standard_cost::text,
          income_account_id,
          expense_account_id,
          allow_negative_stock,
          is_batch_wise,
          is_serial_wise,
          opening_quantity::text,
          reorder_level::text
      `);

      const r = inserted[0]!;
      await dupGuard.logOverride(r.id);

      if (conversionInputs.length > 0 && unitId) {
        await tx.insert(schema.itemUnitConversion).values(
          conversionInputs.map((c, idx) => ({
            companyId,
            itemId: r.id,
            altUnitId: c.altUnitId,
            baseUnitId: unitId,
            factor: c.factor,
            role: c.role,
            sortOrder: idx,
          })),
        );
      }

      if (
        taxCalculationType === "on_item_rate_slab" &&
        input.taxSlabs &&
        input.taxSlabs.length > 0
      ) {
        await tx.insert(schema.itemTaxSlab).values(
          input.taxSlabs.map((s) => ({
            companyId,
            stockItemId: r.id,
            minRatePaise: Math.max(0, Math.round(s.minRatePaise)),
            maxRatePaise:
              s.maxRatePaise !== null && s.maxRatePaise !== undefined
                ? Math.round(s.maxRatePaise)
                : null,
            gstRate: s.gstRate,
            cessRate: s.cessRate || "0.00",
            effectiveFrom: s.effectiveFrom || null,
          })),
        );
      }

      return {
        id: r.id,
        name: r.name,
        itemType: (r.item_type === "service" ? "service" : "stock") as
          "stock" | "service",
        unitId: unitId ?? null,
        baseUnit: r.base_unit,
        defaultPurchaseUnitId: resolvedDefaultPurchaseUnitId,
        defaultPurchaseUnit: defaultPurchaseUnitSymbol,
        defaultSalesUnitId: resolvedDefaultSalesUnitId,
        defaultSalesUnit: defaultSalesUnitSymbol,
        hsnSac: r.hsn_sac,
        gstRate: r.gst_rate ?? "0.00",
        standardSellingPrice: r.standard_selling_price,
        standardCost: r.standard_cost,
        incomeAccountId: r.income_account_id,
        expenseAccountId: r.expense_account_id,
        allowNegativeStock: r.allow_negative_stock ?? false,
        isBatchWise: r.is_batch_wise ?? false,
        isSerialWise: r.is_serial_wise ?? false,
        currentStock:
          r.item_type === "service"
            ? "0.0000"
            : (r.opening_quantity ?? "0.0000"),
        isActive: true,
        reorderLevel: r.reorder_level ?? null,
      };
    });

    // S3->S4 fix: persist godown-wise opening stock movements + balanced Stock-in-hand journal
    if (input.itemType === "stock" && input.source !== "capture") {
      const openingRows =
        input.openingBalances && input.openingBalances.length > 0
          ? input.openingBalances
          : input.openingQuantity && Number(input.openingQuantity) > 0
            ? [
                {
                  godownId: input.godownId ?? null,
                  quantity: input.openingQuantity.trim(),
                  rate: input.standardCost ?? input.sellingPrice ?? "0.00",
                },
              ]
            : [];
      if (openingRows.length > 0) {
        const [{ syncOpeningStockByGodown }, { thisFy }] = await Promise.all([
          import("@coridawn/services/stock"),
          import("@/lib/tenant-gate"),
        ]);
        const period = thisFy();
        const synced = await syncOpeningStockByGodown(
          { companyId, userId, period },
          {
            stockItemId: newItem.id,
            itemLabel: newItem.name,
            defaultRate: input.standardCost ?? input.sellingPrice ?? "0.00",
            date: period.from,
            rows: openingRows,
          },
        );
        newItem.currentStock = synced.totalQuantity;
      }
    }

    return { ok: true, data: newItem };
  } catch (err) {
    if (err instanceof DuplicateGuardError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        duplicateMatches: err.matches,
      };
    }
    return {
      ok: false,
      error: messageOf(err, "Failed to create item"),
      code: "CREATE_ITEM_FAILED",
    };
  }
}

/**
 * Previews the ledger effect and period lock warnings before posting.
 */
export async function previewVoucherEffectsAction(
  input: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<VoucherPreviewResult>> {
  const authRes = await getTenantContext(false);
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const preview = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      return previewVoucherLedgerEffects(tx, {
        ...input,
        companyId,
        userId,
      });
    });

    return { ok: true, data: preview };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Preview calculation failed"),
      code: "PREVIEW_FAILED",
    };
  }
}

/**
 * Creates an autosaved or manual draft voucher.
 */
export async function createDraftVoucherAction(
  input: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<DraftResult>> {
  const authRes = await getTenantContext("voucher:draft");
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const result = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      return createDraftVoucher(tx, {
        ...input,
        companyId,
        userId,
      });
    });

    revalidateVoucherPaths();
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to create draft voucher"),
      code: "CREATE_DRAFT_FAILED",
    };
  }
}

/**
 * Updates an existing draft voucher.
 */
export async function updateDraftVoucherAction(
  voucherId: string,
  input: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<DraftResult>> {
  const authRes = await getTenantContext("voucher:draft");
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const result = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      return updateDraftVoucher(tx, voucherId, {
        ...input,
        companyId,
        userId,
      });
    });

    revalidateVoucherPaths();
    return { ok: true, data: result };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to update draft voucher"),
      code: "UPDATE_DRAFT_FAILED",
    };
  }
}

/**
 * Posts a draft voucher or directly posts a balanced entry through the kernel.
 */
export async function postVoucherAction(
  voucherId: string,
): Promise<ServerActionResult<PostResult>> {
  const authRes = await getTenantContext("voucher:post");
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const posted = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      await validateDraftCpcBeforePostInTx(
        tx,
        { companyId, userId },
        voucherId,
      );
      return postVoucher(tx, companyId, userId, voucherId);
    });

    revalidateVoucherPaths();
    return { ok: true, data: posted };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to post voucher"),
      code: "POST_FAILED",
    };
  }
}

/**
 * Reverses a posted voucher cleanly via a journal entry.
 */
export async function reverseVoucherAction(
  voucherId: string,
  narration?: string,
): Promise<ServerActionResult<ReverseResult>> {
  const authRes = await getTenantContext("voucher:reverse");
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const res = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const reversed = await reverseVoucher(
        tx,
        companyId,
        userId,
        voucherId,
        narration,
      );
      await reverseBillAllocationsInTx(tx, companyId, voucherId, userId);
      const revDate = reversed.reversalVoucher.date as IsoDate;
      await reversePurchaseBillProcurementInTx(tx, companyId, voucherId, {
        userId,
        reversalDate: revDate,
      });
      await releaseBankMatchesForVoucher(tx, companyId, voucherId);
      const scope: ReportScope = {
        companyId,
        userId,
        period: { key: "custom", from: revDate, to: revDate },
      };
      await reverseVoucherStockMovementsInTx(
        tx,
        scope,
        voucherId,
        reversed.reversalVoucher.id,
        revDate,
      );
      await releaseGstDocumentsForVoucher(tx, companyId, voucherId, userId);
      return reversed;
    });

    revalidateVoucherPaths();
    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to reverse voucher"),
      code: "REVERSE_FAILED",
    };
  }
}

/**
 * Atomically amends a posted voucher by reversing the old one and posting the amended one.
 */
export async function amendVoucherAction(
  voucherId: string,
  amendedInput: Omit<CreateVoucherInput, "companyId" | "userId">,
): Promise<ServerActionResult<AmendResult>> {
  const authRes = await getTenantContext("voucher:reverse");
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const amended = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const result = await amendVoucher(tx, companyId, userId, voucherId, {
        ...amendedInput,
        companyId,
        userId,
      });
      await reverseBillAllocationsInTx(tx, companyId, voucherId, userId);
      const [revVoucher] = await tx
        .select({ id: schema.voucher.id, date: schema.voucher.date })
        .from(schema.voucher)
        .where(
          and(
            eq(schema.voucher.companyId, companyId),
            eq(schema.voucher.referenceId, voucherId),
            eq(schema.voucher.voucherType, "journal"),
            eq(schema.voucher.status, "posted"),
          ),
        )
        .orderBy(desc(schema.voucher.createdAt))
        .limit(1);
      await reversePurchaseBillProcurementInTx(tx, companyId, voucherId, {
        userId,
        reversalDate: revVoucher?.date as string | undefined,
      });
      await releaseBankMatchesForVoucher(tx, companyId, voucherId);
      if (revVoucher) {
        const revDate = revVoucher.date as IsoDate;
        await reverseVoucherStockMovementsInTx(
          tx,
          {
            companyId,
            userId,
            period: { key: "custom", from: revDate, to: revDate },
          },
          voucherId,
          revVoucher.id,
          revDate,
        );
      }
      await releaseGstDocumentsForVoucher(tx, companyId, voucherId, userId);
      await syncBillWiseForPostedVoucherInTx(tx, companyId, result.id, userId);
      await tx.execute(sql`
        UPDATE voucher AS dst
        SET
          custom_document_type_id = src.custom_document_type_id,
          custom_fields_json = src.custom_fields_json,
          voucher_type_name = COALESCE(src.voucher_type_name, dst.voucher_type_name)
        FROM voucher AS src
        WHERE src.id = ${voucherId}::uuid
          AND src.company_id = ${companyId}::uuid
          AND dst.id = ${result.id}::uuid
          AND dst.company_id = ${companyId}::uuid
          AND (
            src.custom_document_type_id IS NOT NULL
            OR src.custom_fields_json IS NOT NULL
          )
      `);
      return result;
    });

    revalidateVoucherPaths();
    return { ok: true, data: amended };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to amend voucher"),
      code: "AMEND_FAILED",
    };
  }
}

/**
 * Adds an audited comment to a voucher's timeline in audit_log (C3).
 */
export async function addVoucherCommentAction(
  voucherId: string,
  comment: string,
): Promise<ServerActionResult<{ at: string; label: string }>> {
  const trimmed = comment.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Comment cannot be empty",
      code: "VALIDATION_ERROR",
    };
  }
  const authRes = await getTenantContext("voucher:draft");
  if (!authRes.ok)
    return { ok: false, error: authRes.error, code: authRes.code };
  const { companyId, userId } = authRes.ctx;

  try {
    const res = await withTenantTx(dbSql, companyId, userId, async (tx) => {
      const [inserted] = await tx
        .insert(schema.auditLog)
        .values({
          companyId,
          userId,
          action: "COMMENT_VOUCHER",
          entityType: "voucher",
          entityId: voucherId,
          changes: { comment: trimmed.slice(0, 1000) },
        })
        .returning({ createdAt: schema.auditLog.createdAt });

      return {
        at: inserted?.createdAt?.toISOString() ?? new Date().toISOString(),
        label: `Comment: ${trimmed.slice(0, 1000)}`,
      };
    });

    return { ok: true, data: res };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to record comment"),
      code: "COMMENT_FAILED",
    };
  }
}

export type FefoBatchOption = BatchExpiryRow;

/**
 * Lists batches for an item ordered FEFO (earliest expiry date first)
 * with remaining quantity > 0 for outward voucher entry pickers.
 */
export async function listFefoBatchesForItemAction(
  stockItemId: string,
  options?: { godownId?: string | null; asOf?: string },
): Promise<ServerActionResult<FefoBatchOption[]>> {
  const trimmedItemId = stockItemId.trim();
  if (!trimmedItemId) return { ok: true, data: [] };
  const gate = await readGate();
  if (!gate.ok) {
    return {
      ok: false,
      error: gate.error,
      code: gate.code ?? "AUTH_ERROR",
    };
  }
  try {
    const valuation = createStockValuation();
    const rows = await valuation.listBatchExpirySummary(gate.scope, {
      stockItemId: trimmedItemId,
      godownId: options?.godownId,
      asOf: options?.asOf as IsoDate | undefined,
      includeExcludedGodowns: true,
    });
    const positive = rows.filter((r) => Number(r.quantity) > 0);
    return { ok: true, data: positive };
  } catch (err) {
    return {
      ok: false,
      error: messageOf(err, "Failed to load FEFO batches"),
      code: "FEFO_BATCH_LOAD_FAILED",
    };
  }
}
