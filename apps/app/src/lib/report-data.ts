import Decimal from "decimal.js";
import { asc, eq } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import {
  systemClock,
  type AgeingBucket,
  type LedgerReport,
  type Period,
  type ReportScope,
  type TrialBalanceRow,
} from "@coridawn/contracts";
import { createReportQueries, resolvePeriod } from "@coridawn/services";
import {
  listAccountMasters,
  type AccountGroupRow,
} from "@coridawn/services/accounts";
import { createRegisterQueries } from "@coridawn/services/reports/registers";
import { createStockValuation } from "@coridawn/services/stock";
import {
  formatMultiUnitStock,
  type UnitConversionInputRow,
} from "@coridawn/services/inventory/unit-conversion";
import {
  getPendingGrnsReport,
  getPendingPurchaseOrdersReport,
  getSupplierDeliveryPerformanceReport,
  getThreeWayMatchVarianceReport,
} from "@coridawn/services/procurement";
import { createChargeService } from "@coridawn/services/charges";
import {
  listCostCategories,
  listCostCentres,
  listProfitCentres,
  runCpcReport,
  type CpcReportId,
} from "@coridawn/services/cpc";
import { formatDate, formatINR } from "@coridawn/i18n";
import { identiconDataUri } from "@coridawn/identicon";
import { reportScope, type Tenant } from "./tenant-context";
import { reportCatalogue } from "./report-catalogue";
import type { PeriodSelection } from "./dashboard-data";

const dbSql = createSql();

/** One cell of a report grid. Money is already a display string. */
export type ReportCell = {
  text: string;
  /** Exact decimal or count, so CSV never carries a display grouping. */
  value?: string;
  /** Subtle secondary sub-line (e.g. multi-unit pack or base equivalent). */
  meta?: string;
  /** Tooltip summary on hover (e.g. alternate unit equivalents & conversion formula). */
  tooltip?: string;
  /** Drill-down: the entry itself, or the ledger behind this number. */
  href?: string;
  strong?: boolean;
  muted?: boolean;
};

export type ReportRow = {
  id: string;
  /** Set on grouped grids; the grid renders a collapsible header per group. */
  group?: string;
  cells: ReportCell[];
};

export type ReportColumn = { header: string; numeric?: boolean };

export type ReportGrid = {
  caption: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  footer?: ReportCell[];
  note?: string;
};

export type ReportStat = { label: string; value: string };

export type ReportModel = {
  id: string;
  name: string;
  description: string;
  period: Period;
  grids: ReportGrid[];
  stats: ReportStat[];
  /** Amber banner: the books do not balance, or a page was truncated. */
  notice: string | null;
  /** Reports where a Dr/Cr split is meaningful; others hide the toggle. */
  hasAccountingView: boolean;
  accountingView: boolean;
  /** CPC reports with pre- vs post-allocation toggle. */
  hasAllocationToggle?: boolean;
  allocationMode?: "post_allocation" | "pre_allocation";
  costCentreId?: string | null;
  profitCentreId?: string | null;
  hasGodownExclusionToggle?: boolean;
  includeExcludedGodowns?: boolean;
  /** Stock reports with Base unit vs Pack breakdown view toggle. */
  hasStockUnitToggle?: boolean;
  stockUnitMode?: "base" | "pack";
  /** Set while the report depends on a lane that has not landed yet. */
  pending: string | null;
  csvName: string;
  empty: boolean;
};

export type LedgerOption = { id: string; name: string; groupId: string | null };

export type Letterhead = {
  name: string;
  logoSrc: string | null;
  address: string | null;
  gstin: string | null;
};

export type ReportPage = {
  model: ReportModel;
  ledgers: LedgerOption[];
  selectedLedgerId: string | null;
  accountGroups: AccountGroupRow[];
  selectedGroupId: string | null;
  includeSubgroups: boolean;
  costCentres?: Array<{ id: string; name: string; code: string }>;
  profitCentres?: Array<{ id: string; name: string; code: string }>;
  costCategories?: Array<{ id: string; name: string; code: string }>;
  selectedCostCategoryId?: string | null;
  letterhead: Letterhead | null;
  ledgerReport?: LedgerReport | null;
  trialBalanceRows?: TrialBalanceRow[];
};

export type ReportLoad =
  { ok: true; page: ReportPage } | { ok: false; message: string };

/** Filters a report page carries in the URL. */
export type ReportParams = {
  report: string;
  view?: string;
  account?: string;
  groupId?: string;
  subgroups?: string;
  alloc?: string;
  costCentreId?: string;
  profitCentreId?: string;
  costCategoryId?: string;
  excluded?: string;
  unitMode?: string;
};

const STOCK_UNIT_TOGGLE_IDS = new Set<string>([
  "stock-summary",
  "stock-by-godown",
]);

const STOCK_GODOWN_TOGGLE_IDS = new Set<string>([
  "stock-summary",
  "stock-by-godown",
  "stock-aging",
  "stock-movement-register",
  "batch-expiry",
]);

const CPC_REPORT_IDS = new Set<string>([
  "cc-summary",
  "cc-pnl",
  "cc-breakup",
  "cc-voucher-register",
  "pc-pnl",
  "pc-comparison",
  "pc-breakup",
  "pc-cc-cross",
  "cpc-unallocated",
  "cpc-gl-reconciliation",
]);

const CPC_ALLOCATION_TOGGLE_IDS = new Set<string>([
  "cc-summary",
  "cc-pnl",
  "pc-pnl",
  "pc-comparison",
  "pc-cc-cross",
]);

const DASH = "–";
const reports = createReportQueries();
const registers = createRegisterQueries();
const stock = createStockValuation();

const money = (value: string) => formatINR(value, { symbol: false });
const zero = (value: string) => new Decimal(value).isZero();

/** A Dr or Cr column: blank-looking rather than a wall of zeros. */
function side(value: string): ReportCell {
  return zero(value)
    ? { text: DASH, muted: true }
    : { text: money(value), value };
}

/** One signed column: "12,500 Cr" instead of two Dr/Cr columns. */
function signed(dr: string, cr: string): ReportCell {
  const net = new Decimal(dr).minus(cr);
  if (net.isZero()) return { text: DASH, muted: true };
  return {
    text: `${money(net.abs().toFixed(2))} ${net.isNegative() ? "Cr" : "Dr"}`,
    value: net.toFixed(2),
  };
}

const amount = (value: string): ReportCell => ({ text: money(value), value });
const total = (value: string): ReportCell => ({
  text: money(value),
  strong: true,
  value,
});

const num = (header: string): ReportColumn => ({ header, numeric: true });
const col = (header: string): ReportColumn => ({ header });

/** Reports that read the same in both views never show the toggle. */
const ACCOUNTING_VIEWS = new Set([
  "trial-balance",
  "ledger",
  "day-book",
  "cash-bank",
]);

/** Reports whose period total can be compared with the previous period. */
const COMPARABLE = new Set([
  "sales-register",
  "purchase-register",
  "day-book",
  "profit-loss",
  "cash-bank",
]);

const BUCKETS: { key: AgeingBucket; header: string }[] = [
  { key: "current", header: "Not due" },
  { key: "days_1_30", header: "1–30" },
  { key: "days_31_60", header: "31–60" },
  { key: "days_61_90", header: "61–90" },
  { key: "over_90", header: "90+" },
];

async function listLedgers(tenant: Tenant): Promise<LedgerOption[]> {
  return withTenantTx(dbSql, tenant.companyId, tenant.userId, async (tx) => {
    const rows = await tx
      .select({
        id: schema.account.id,
        name: schema.account.name,
        groupId: schema.account.accountGroupId,
      })
      .from(schema.account)
      .where(eq(schema.account.companyId, tenant.companyId))
      .orderBy(asc(schema.account.name));
    return rows;
  });
}

function resolveGroupSubtree(
  groups: AccountGroupRow[],
  rootGroupId: string | null,
  includeSubgroups: boolean,
): Set<string> | null {
  if (!rootGroupId) return null;
  const exists = groups.some((g) => g.id === rootGroupId);
  if (!exists) return null;
  if (!includeSubgroups) return new Set([rootGroupId]);
  const allowed = new Set<string>([rootGroupId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const g of groups) {
      if (g.parentId && allowed.has(g.parentId) && !allowed.has(g.id)) {
        allowed.add(g.id);
        grew = true;
      }
    }
  }
  return allowed;
}

async function loadLetterhead(tenant: Tenant): Promise<Letterhead | null> {
  return withTenantTx(dbSql, tenant.companyId, tenant.userId, async (tx) => {
    const rows = await tx
      .select({
        legalName: schema.company.legalName,
        tradeName: schema.company.tradeName,
        address: schema.company.address,
        gstin: schema.company.gstin,
        logoUrl: schema.company.logoUrl,
        logoSeed: schema.company.logoSeed,
      })
      .from(schema.company)
      .where(eq(schema.company.id, tenant.companyId));
    const company = rows[0];
    if (!company) return null;
    return {
      name: company.tradeName || company.legalName,
      // Same rule as the account switcher: a stable identicon until a real
      // logo is uploaded, so the printed letterhead is never blank.
      logoSrc:
        company.logoUrl ??
        identiconDataUri(company.logoSeed || company.legalName, { size: 64 }),
      address: company.address,
      gstin: company.gstin,
    };
  });
}

/**
 * Builds one report for one scope. `idsByName` lets a statement line that only
 * carries a name still offer a drill-down into that account's ledger.
 */
async function build(
  report: string,
  scope: ReportScope,
  accountingView: boolean,
  accountId: string,
  idsByName: Map<string, string>,
  ledgerGroupById: Map<string, string | null>,
  allowedGroupIds: Set<string> | null,
  ledgerHref: (id: string) => string,
  entryHref: (id: string) => string,
  includeExcludedGodowns: boolean,
  stockUnitMode: "base" | "pack",
): Promise<{
  grids: ReportGrid[];
  stats: ReportStat[];
  notice: string | null;
  total: Decimal | null;
  ledgerReport?: LedgerReport | null;
  trialBalanceRows?: TrialBalanceRow[];
}> {
  if (report === "stock-summary") {
    const values = await stock.listStockValues(scope, {
      asOf: scope.period.to,
      includeExcludedGodowns,
    });
    const value = values.reduce(
      (sum, row) => sum.plus(row.value),
      new Decimal(0),
    );
    return {
      grids: [
        {
          caption: `Stock as at ${formatDate(scope.period.to)}`,
          columns: [
            col("Item"),
            col("Unit"),
            num("Quantity"),
            col("Alternate equiv."),
            num("Average rate"),
            num("Value"),
          ],
          rows: values.map((row) => {
            const baseSym = row.unitSymbol ?? "Nos";
            const multi = formatMultiUnitStock({
              baseQty: row.quantity,
              baseUnitSymbol: baseSym,
              conversions: row.conversions ?? [],
            });
            const hasDiffPack =
              Boolean(multi.compoundDisplay) &&
              multi.compoundDisplay !== multi.baseDisplay;
            const tooltipSummary =
              multi.decimalEquivalents.length > 0
                ? multi.decimalEquivalents.map((d) => d.formatted).join(" · ")
                : undefined;
            const equivText =
              multi.decimalEquivalents.length > 0
                ? multi.decimalEquivalents.map((d) => d.formatted).join(" · ")
                : DASH;
            const qtyCell: ReportCell =
              stockUnitMode === "pack"
                ? {
                    text: multi.compoundDisplay || row.quantity,
                    value: row.quantity,
                    meta: hasDiffPack ? multi.baseDisplay : undefined,
                    tooltip: tooltipSummary,
                  }
                : {
                    text: row.quantity,
                    value: row.quantity,
                    meta: hasDiffPack ? multi.compoundDisplay : undefined,
                    tooltip: tooltipSummary,
                  };
            return {
              id: row.stockItemId,
              cells: [
                { text: row.stockItemName, href: `/items/${row.stockItemId}` },
                { text: row.unitSymbol ?? "", muted: !row.unitSymbol },
                qtyCell,
                {
                  text: equivText,
                  muted: multi.decimalEquivalents.length === 0,
                  tooltip: tooltipSummary,
                },
                amount(row.valuationRate),
                amount(row.value),
              ],
            };
          }),
          footer: [
            { text: `${values.length} items`, strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            total(value.toFixed(2)),
          ],
        },
      ],
      stats: [
        { label: "Items", value: String(values.length) },
        { label: "Stock value", value: money(value.toFixed(2)) },
        {
          label: "Below reorder level",
          value: String(values.filter((row) => row.isLowStock).length),
        },
      ],
      notice: null,
      total: value,
    };
  }

  if (report === "stock-by-godown") {
    const [levels, stockValues] = await Promise.all([
      stock.getLevels(scope, {
        asOf: scope.period.to,
        splitByGodown: true,
        includeExcludedGodowns,
      }),
      stock.listStockValues(scope, {
        asOf: scope.period.to,
        includeExcludedGodowns,
      }),
    ]);
    const conversionsByItemId = new Map<string, UnitConversionInputRow[]>(
      stockValues.map((v) => [v.stockItemId, v.conversions ?? []]),
    );
    const totalVal = levels.reduce(
      (sum, row) => sum.plus(row.value),
      new Decimal(0),
    );
    const distinctGodowns = new Set(
      levels.map((l) => l.godownName ?? "Main Location"),
    ).size;
    return {
      grids: [
        {
          caption: `Godown-wise stock as at ${formatDate(scope.period.to)}`,
          columns: [
            col("Godown"),
            col("Item"),
            col("Unit"),
            num("Quantity"),
            col("Alternate equiv."),
            num("Avg rate"),
            num("Value"),
          ],
          rows: levels.map((row, i) => {
            const baseSym = row.unitSymbol ?? "Nos";
            const convs = conversionsByItemId.get(row.stockItemId) ?? [];
            const multi = formatMultiUnitStock({
              baseQty: row.quantity,
              baseUnitSymbol: baseSym,
              conversions: convs,
            });
            const hasDiffPack =
              Boolean(multi.compoundDisplay) &&
              multi.compoundDisplay !== multi.baseDisplay;
            const tooltipSummary =
              multi.decimalEquivalents.length > 0
                ? multi.decimalEquivalents.map((d) => d.formatted).join(" · ")
                : undefined;
            const equivText =
              multi.decimalEquivalents.length > 0
                ? multi.decimalEquivalents.map((d) => d.formatted).join(" · ")
                : DASH;
            const qtyCell: ReportCell =
              stockUnitMode === "pack"
                ? {
                    text: multi.compoundDisplay || row.quantity,
                    value: row.quantity,
                    meta: hasDiffPack ? multi.baseDisplay : undefined,
                    tooltip: tooltipSummary,
                  }
                : {
                    text: row.quantity,
                    value: row.quantity,
                    meta: hasDiffPack ? multi.compoundDisplay : undefined,
                    tooltip: tooltipSummary,
                  };
            return {
              id: `${row.stockItemId}-${row.godownId ?? "none"}-${i}`,
              group: row.godownName ?? "Main Location",
              cells: [
                { text: row.godownName ?? "Main Location" },
                { text: row.stockItemName, href: `/items/${row.stockItemId}` },
                { text: row.unitSymbol ?? "", muted: !row.unitSymbol },
                qtyCell,
                {
                  text: equivText,
                  muted: multi.decimalEquivalents.length === 0,
                  tooltip: tooltipSummary,
                },
                amount(row.valuationRate),
                amount(row.value),
              ],
            };
          }),
          footer: [
            { text: `${distinctGodowns} godowns`, strong: true },
            { text: `${levels.length} rows` },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            total(totalVal.toFixed(2)),
          ],
        },
      ],
      stats: [
        { label: "Godowns", value: String(distinctGodowns) },
        { label: "Stock lines", value: String(levels.length) },
        { label: "Stock value", value: money(totalVal.toFixed(2)) },
      ],
      notice: null,
      total: totalVal,
    };
  }

  if (report === "stock-aging") {
    const aging = await stock.listStockAging(scope, {
      asOf: scope.period.to,
      includeExcludedGodowns,
    });
    const totalVal = aging.reduce(
      (sum, row) => sum.plus(row.totalValue),
      new Decimal(0),
    );
    const over90Val = aging.reduce(
      (sum, row) => sum.plus(row.bucketOver90Val),
      new Decimal(0),
    );
    return {
      grids: [
        {
          caption: `Stock aging as at ${formatDate(scope.period.to)}`,
          columns: [
            col("Item"),
            num("Total Qty"),
            num("0–30d Qty"),
            num("31–60d Qty"),
            num("61–90d Qty"),
            num("90+d Qty"),
            num("Total Value"),
          ],
          rows: aging.map((row) => ({
            id: row.stockItemId,
            cells: [
              { text: row.stockItemName, href: `/items/${row.stockItemId}` },
              { text: row.totalQuantity, value: row.totalQuantity },
              { text: row.bucket0To30Qty, value: row.bucket0To30Qty },
              { text: row.bucket31To60Qty, value: row.bucket31To60Qty },
              { text: row.bucket61To90Qty, value: row.bucket61To90Qty },
              { text: row.bucketOver90Qty, value: row.bucketOver90Qty },
              amount(row.totalValue),
            ],
          })),
          footer: [
            { text: `${aging.length} items`, strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            total(totalVal.toFixed(2)),
          ],
        },
      ],
      stats: [
        { label: "Items held", value: String(aging.length) },
        { label: "Total value", value: money(totalVal.toFixed(2)) },
        { label: "90+ days value", value: money(over90Val.toFixed(2)) },
      ],
      notice: null,
      total: totalVal,
    };
  }

  if (report === "stock-movement-register") {
    const movements = await stock.listStockMovements(scope, {
      from: scope.period.from,
      to: scope.period.to,
      includeExcludedGodowns,
    });
    const inVal = movements
      .filter((m) => m.direction === "in")
      .reduce((sum, m) => sum.plus(m.value), new Decimal(0));
    const outVal = movements
      .filter((m) => m.direction === "out")
      .reduce((sum, m) => sum.plus(m.value), new Decimal(0));
    return {
      grids: [
        {
          caption: `Movements ${formatDate(scope.period.from)}–${formatDate(scope.period.to)}`,
          columns: [
            col("Date"),
            col("Item"),
            col("Godown"),
            col("Batch"),
            col("Direction"),
            num("Txn qty"),
            num("Base qty"),
            num("Rate"),
            num("Value"),
          ],
          rows: movements.map((row) => {
            let factorDec: Decimal;
            try {
              factorDec = new Decimal(row.conversionFactor || "1");
            } catch {
              factorDec = new Decimal(1);
            }
            const baseSym =
              row.baseUnitSymbol ?? row.enteredUnitSymbol ?? "Nos";
            const enteredSym = row.enteredUnitSymbol ?? baseSym;
            const enteredVal = row.enteredQty ?? row.quantity;
            const isAlt =
              factorDec.gt(1) &&
              enteredSym.toLowerCase() !== baseSym.toLowerCase();
            const factorClean = factorDec.toDecimalPlaces(4).toString();
            const txnText = `${new Decimal(enteredVal || "0").toDecimalPlaces(4).toString()} ${enteredSym}`;
            const baseText = `${new Decimal(row.quantity || "0").toDecimalPlaces(4).toString()} ${baseSym}`;
            const rateCell = amount(row.rate);
            if (isAlt && row.ratePerEnteredUnit) {
              rateCell.meta = `${money(row.ratePerEnteredUnit)} / ${enteredSym}`;
            }
            return {
              id: row.id,
              cells: [
                {
                  text: formatDate(row.occurredOn),
                  href: row.voucherId ? entryHref(row.voucherId) : undefined,
                },
                { text: row.stockItemName, href: `/items/${row.stockItemId}` },
                { text: row.godownName ?? "Main Location" },
                { text: row.batchName ?? DASH, muted: !row.batchName },
                {
                  text:
                    row.direction === "in"
                      ? `IN (${row.kind})`
                      : `OUT (${row.kind})`,
                },
                {
                  text: txnText,
                  value: enteredVal,
                  meta: isAlt
                    ? `1 ${enteredSym} = ${factorClean} ${baseSym}`
                    : undefined,
                },
                { text: baseText, value: row.quantity },
                rateCell,
                amount(row.value),
              ],
            };
          }),
          footer: [
            { text: `${movements.length} movements`, strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            total(inVal.minus(outVal).toFixed(2)),
          ],
        },
      ],
      stats: [
        { label: "Movements", value: String(movements.length) },
        { label: "Inward value", value: money(inVal.toFixed(2)) },
        { label: "Outward value", value: money(outVal.toFixed(2)) },
      ],
      notice: null,
      total: null,
    };
  }

  if (report === "batch-expiry") {
    const batches = await stock.listBatchExpirySummary(scope, {
      asOf: scope.period.to,
      includeExcludedGodowns,
    });
    const totalVal = batches.reduce(
      (sum, row) => sum.plus(row.value),
      new Decimal(0),
    );
    const expiredCount = batches.filter((b) => b.status === "expired").length;
    const expiringSoonCount = batches.filter(
      (b) => b.status === "expiring_soon",
    ).length;
    return {
      grids: [
        {
          caption: `Batch & expiry summary as at ${formatDate(scope.period.to)}`,
          columns: [
            col("Item"),
            col("Batch"),
            col("Godown"),
            col("Expiry date"),
            col("Status"),
            num("Quantity"),
            num("Value"),
          ],
          rows: batches.map((row, i) => ({
            id: `${row.stockItemId}-${row.batchName ?? "none"}-${row.godownId ?? "none"}-${i}`,
            cells: [
              { text: row.stockItemName, href: `/items/${row.stockItemId}` },
              { text: row.batchName ?? "Unassigned", muted: !row.batchName },
              { text: row.godownName ?? "Main Location" },
              {
                text: row.expiryDate ? formatDate(row.expiryDate) : DASH,
                muted: !row.expiryDate,
              },
              {
                text:
                  row.status === "expired"
                    ? "Expired"
                    : row.status === "expiring_soon"
                      ? `Expiring (${row.daysToExpiry}d)`
                      : row.status === "active"
                        ? "Active"
                        : "No expiry",
              },
              { text: row.quantity, value: row.quantity },
              amount(row.value),
            ],
          })),
          footer: [
            { text: `${batches.length} batches`, strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            total(totalVal.toFixed(2)),
          ],
        },
      ],
      stats: [
        { label: "Active batches", value: String(batches.length) },
        { label: "Expired", value: String(expiredCount) },
        { label: "Expiring <= 30d", value: String(expiringSoonCount) },
      ],
      notice: null,
      total: totalVal,
    };
  }

  if (report === "trial-balance") {
    const tb = await reports.getTrialBalance(scope, scope.period.to);
    const filteredTbRows = allowedGroupIds
      ? tb.rows.filter((row) => {
          const gid = ledgerGroupById.get(row.accountId);
          return Boolean(gid && allowedGroupIds.has(gid));
        })
      : tb.rows;
    const totalDebit = filteredTbRows
      .reduce((sum, r) => sum.plus(r.closingDr), new Decimal(0))
      .toFixed(2);
    const totalCredit = filteredTbRows
      .reduce((sum, r) => sum.plus(r.closingCr), new Decimal(0))
      .toFixed(2);
    const columns = accountingView
      ? [
          col("Account"),
          col("Group"),
          num("Opening Dr"),
          num("Opening Cr"),
          num("Period Dr"),
          num("Period Cr"),
          num("Closing Dr"),
          num("Closing Cr"),
        ]
      : [col("Account"), col("Group"), num("Opening"), num("Balance")];
    const rows = filteredTbRows.map((row) => ({
      id: row.accountId,
      group: row.groupName,
      cells: accountingView
        ? [
            { text: row.accountName, href: ledgerHref(row.accountId) },
            { text: row.groupName, muted: true },
            side(row.openingDr),
            side(row.openingCr),
            side(row.periodDr),
            side(row.periodCr),
            side(row.closingDr),
            side(row.closingCr),
          ]
        : [
            { text: row.accountName, href: ledgerHref(row.accountId) },
            { text: row.groupName, muted: true },
            signed(row.openingDr, row.openingCr),
            signed(row.closingDr, row.closingCr),
          ],
    }));
    const footer = accountingView
      ? [
          { text: "Total", strong: true },
          { text: "" },
          { text: "" },
          { text: "" },
          { text: "" },
          { text: "" },
          total(allowedGroupIds ? totalDebit : tb.totalDebit),
          total(allowedGroupIds ? totalCredit : tb.totalCredit),
        ]
      : undefined;
    return {
      grids: [{ caption: "Trial balance", columns, rows, footer }],
      stats: [
        { label: "Ledgers", value: String(filteredTbRows.length) },
        {
          label: "Total Dr",
          value: money(allowedGroupIds ? totalDebit : tb.totalDebit),
        },
      ],
      notice:
        !allowedGroupIds && !tb.isBalanced
          ? "Debits and credits do not match, so a posted entry is out of balance."
          : null,
      total: new Decimal(allowedGroupIds ? totalDebit : tb.totalDebit),
    };
  }

  if (report === "profit-loss") {
    const pnl = await reports.getProfitAndLoss(scope);
    const matchesGroup = (accountName: string) => {
      if (!allowedGroupIds) return true;
      const aid = idsByName.get(accountName);
      const gid = aid ? ledgerGroupById.get(aid) : null;
      return Boolean(gid && allowedGroupIds.has(gid));
    };
    const incomeRows = allowedGroupIds
      ? pnl.income.filter((r) => matchesGroup(r.accountName))
      : pnl.income;
    const expenseRows = allowedGroupIds
      ? pnl.expenses.filter((r) => matchesGroup(r.accountName))
      : pnl.expenses;
    const totalIncome = allowedGroupIds
      ? incomeRows.reduce((s, r) => s.plus(r.amount), new Decimal(0)).toFixed(2)
      : pnl.totalIncome;
    const totalExpenses = allowedGroupIds
      ? expenseRows
          .reduce((s, r) => s.plus(r.amount), new Decimal(0))
          .toFixed(2)
      : pnl.totalExpenses;
    const netDiff = new Decimal(totalIncome).minus(totalExpenses);
    const netProfit = allowedGroupIds
      ? netDiff.abs().toFixed(2)
      : pnl.netProfit;
    const netProfitType = allowedGroupIds
      ? netDiff.isNegative()
        ? "Dr"
        : "Cr"
      : pnl.netProfitType;
    const grid = (
      caption: string,
      rows: typeof pnl.income,
      sum: string,
    ): ReportGrid => ({
      caption,
      columns: [col("Particular"), num("Amount")],
      rows: rows.map((row, index) => ({
        id: `${caption}-${index}`,
        cells: [
          {
            text: row.accountName,
            href: idsByName.get(row.accountName)
              ? ledgerHref(idsByName.get(row.accountName) ?? "")
              : undefined,
          },
          amount(row.amount),
        ],
      })),
      footer: [{ text: `Total ${caption}`, strong: true }, total(sum)],
    });
    return {
      grids: [
        grid("Income", incomeRows, totalIncome),
        grid("Expenses", expenseRows, totalExpenses),
      ],
      stats: [
        { label: "Income", value: money(totalIncome) },
        { label: "Expenses", value: money(totalExpenses) },
        {
          label: netProfitType === "Dr" ? "Net loss" : "Net profit",
          value: money(netProfit),
        },
      ],
      notice: null,
      total: netDiff,
    };
  }

  if (report === "balance-sheet") {
    const bs = await reports.getBalanceSheet(scope, scope.period.to);
    const matchesGroup = (accountName: string) => {
      if (!allowedGroupIds) return true;
      const aid = idsByName.get(accountName);
      const gid = aid ? ledgerGroupById.get(aid) : null;
      return Boolean(gid && allowedGroupIds.has(gid));
    };
    const assetRows = allowedGroupIds
      ? bs.assets.filter((r) => matchesGroup(r.accountName))
      : bs.assets;
    const liabilityRows = allowedGroupIds
      ? bs.liabilities.filter((r) => matchesGroup(r.accountName))
      : bs.liabilities;
    const totalAssets = allowedGroupIds
      ? assetRows.reduce((s, r) => s.plus(r.amount), new Decimal(0)).toFixed(2)
      : bs.totalAssets;
    const totalLiabilities = allowedGroupIds
      ? liabilityRows
          .reduce((s, r) => s.plus(r.amount), new Decimal(0))
          .toFixed(2)
      : bs.totalLiabilities;
    const grid = (
      caption: string,
      rows: typeof bs.assets,
      sum: string,
    ): ReportGrid => ({
      caption,
      columns: [col("Particular"), num("Balance")],
      rows: rows.map((row, index) => ({
        id: `${caption}-${index}`,
        cells: [
          {
            text: row.accountName,
            href: idsByName.get(row.accountName)
              ? ledgerHref(idsByName.get(row.accountName) ?? "")
              : undefined,
          },
          amount(row.amount),
        ],
      })),
      footer: [{ text: `Total ${caption}`, strong: true }, total(sum)],
    });
    return {
      grids: [
        grid("Assets", assetRows, totalAssets),
        grid("Liabilities and capital", liabilityRows, totalLiabilities),
      ],
      stats: [
        { label: "Assets", value: money(totalAssets) },
        { label: "Liabilities and capital", value: money(totalLiabilities) },
      ],
      notice:
        !allowedGroupIds && !bs.isBalanced
          ? "Assets and liabilities plus capital disagree — check the latest posted entries."
          : null,
      total: null,
    };
  }

  if (report === "ledger") {
    const ledger = await reports.getLedger(scope, accountId);
    const columns = accountingView
      ? [
          col("Date"),
          col("Voucher"),
          col("Type"),
          col("Narration"),
          num("Debit"),
          num("Credit"),
          num("Balance"),
        ]
      : [
          col("Date"),
          col("Voucher"),
          col("Type"),
          col("Narration"),
          num("Amount"),
          num("Balance"),
        ];
    const head: ReportRow = {
      id: "opening",
      cells: [
        { text: formatDate(ledger.from), muted: true },
        { text: "" },
        { text: "" },
        { text: "Opening balance", strong: true },
        ...(accountingView
          ? [{ text: "" }, { text: "" }]
          : [{ text: DASH, muted: true }]),
        {
          text: `${money(ledger.openingBalance)} ${ledger.openingBalanceType}`,
          strong: true,
        },
      ],
    };
    const rows = ledger.rows.map((row) => {
      const net = new Decimal(row.debit).minus(row.credit);
      const balanceCell = {
        text: `${money(row.balance)} ${row.balanceType}`,
        muted: row.isReversal,
      };
      return {
        id: `${row.voucherId}-${row.date}`,
        cells: [
          { text: formatDate(row.date) },
          { text: row.voucherNumber, href: entryHref(row.voucherId) },
          { text: row.voucherType, muted: true },
          { text: row.narration ?? "", muted: !row.narration },
          ...(accountingView
            ? [side(row.debit), side(row.credit)]
            : [
                net.isZero()
                  ? { text: DASH, muted: true }
                  : {
                      text: `${money(net.abs().toFixed(2))} ${net.isNegative() ? "Cr" : "Dr"}`,
                    },
              ]),
          balanceCell,
        ],
      };
    });
    return {
      grids: [
        {
          caption: ledger.accountName,
          columns,
          rows: [head, ...rows],
          footer: [
            { text: "Total", strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            ...(accountingView
              ? [total(ledger.totalDebit), total(ledger.totalCredit)]
              : [{ text: DASH, muted: true }]),
            {
              text: `${money(ledger.closingBalance)} ${ledger.closingBalanceType}`,
              strong: true,
            },
          ],
        },
      ],
      stats: [
        { label: "Account", value: ledger.accountName },
        { label: "Entries", value: String(ledger.rows.length) },
        { label: "Closing balance", value: money(ledger.closingBalance) },
      ],
      notice: null,
      total: null,
      ledgerReport: ledger,
    };
  }

  if (report === "chart-of-accounts") {
    const tb = await reports.getTrialBalance(scope, scope.period.to);
    return {
      grids: [
        {
          caption: `Chart of Accounts as at ${formatDate(scope.period.to)}`,
          columns: [
            col("Account"),
            col("Group"),
            col("Nature"),
            num("Closing Dr"),
            num("Closing Cr"),
          ],
          rows: tb.rows.map((row) => ({
            id: row.accountId,
            group: row.groupName,
            cells: [
              { text: row.accountName, href: ledgerHref(row.accountId) },
              { text: row.groupName, muted: true },
              { text: row.nature },
              side(row.closingDr),
              side(row.closingCr),
            ],
          })),
          footer: [
            { text: "Total", strong: true },
            { text: "" },
            { text: "" },
            total(tb.totalDebit),
            total(tb.totalCredit),
          ],
        },
      ],
      stats: [
        { label: "Accounts", value: String(tb.rows.length) },
        { label: "Total Dr", value: money(tb.totalDebit) },
        { label: "Total Cr", value: money(tb.totalCredit) },
      ],
      notice: !tb.isBalanced
        ? "Debits and credits do not match, so a posted entry is out of balance."
        : null,
      total: new Decimal(tb.totalDebit),
      trialBalanceRows: tb.rows,
    };
  }

  if (report === "day-book") {
    const rows = await reports.getDayBook(scope);
    const columns = accountingView
      ? [
          col("Date"),
          col("Voucher"),
          col("Type"),
          col("Party"),
          col("Narration"),
          num("Debit"),
          num("Credit"),
        ]
      : [
          col("Date"),
          col("Voucher"),
          col("Type"),
          col("Party"),
          col("Narration"),
          num("Amount"),
        ];
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    const body = rows.map((row) => {
      dr = dr.plus(row.totalDebit);
      cr = cr.plus(row.totalCredit);
      const partyLine = row.lines.find(
        (line) => row.partyName && line.accountName === row.partyName,
      );
      return {
        id: row.voucherId,
        cells: [
          { text: formatDate(row.date) },
          { text: row.voucherNumber, href: entryHref(row.voucherId) },
          { text: row.voucherType, muted: true },
          {
            text: row.partyName ?? "",
            href: partyLine ? ledgerHref(partyLine.accountId) : undefined,
            muted: !row.partyName,
          },
          { text: row.narration ?? "", muted: !row.narration },
          ...(accountingView
            ? [side(row.totalDebit), side(row.totalCredit)]
            : [amount(row.totalDebit)]),
        ],
      };
    });
    return {
      grids: [
        {
          caption: "Entries",
          columns,
          rows: body,
          footer: [
            { text: "" },
            { text: `${rows.length} vouchers`, strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            ...(accountingView
              ? [total(dr.toFixed(2)), total(cr.toFixed(2))]
              : [total(dr.toFixed(2))]),
          ],
        },
      ],
      stats: [
        { label: "Vouchers", value: String(rows.length) },
        { label: "Total", value: money(dr.toFixed(2)) },
      ],
      notice: null,
      total: dr,
    };
  }

  if (report === "cash-bank") {
    const cash = await registers.listCashBook(scope, "cash");
    const bank = await registers.listCashBook(scope, "bank");
    const columns = [
      col("Date"),
      col("Voucher"),
      col("Ledger"),
      col("Party"),
      num("Money in"),
      num("Money out"),
      num("Balance"),
    ];
    const grid = (caption: string, book: typeof cash): ReportGrid => ({
      caption,
      columns,
      rows: book.rows.map((row) => ({
        id: `${row.voucherId}-${row.accountName}`,
        cells: [
          { text: formatDate(row.date) },
          { text: row.voucherNumber, href: entryHref(row.voucherId) },
          { text: row.accountName },
          { text: row.partyName ?? "", muted: !row.partyName },
          side(row.inflow),
          side(row.outflow),
          { text: `${money(row.balance)} ${row.balanceType}` },
        ],
      })),
      footer: [
        { text: "" },
        { text: "Total", strong: true },
        { text: "" },
        { text: "" },
        total(book.totalInflow),
        total(book.totalOutflow),
        {
          text: `${money(book.closing)} ${book.closingType}`,
          strong: true,
        },
      ],
      note: book.truncated
        ? `Showing the first ${book.rows.length} movements in this period.`
        : undefined,
    });
    return {
      grids: [grid("Cash book", cash), grid("Bank book", bank)],
      stats: [
        {
          label: "Cash at close",
          value: `${money(cash.closing)} ${cash.closingType}`,
        },
        {
          label: "Bank at close",
          value: `${money(bank.closing)} ${bank.closingType}`,
        },
      ],
      notice: null,
      total: new Decimal(cash.totalInflow)
        .minus(cash.totalOutflow)
        .plus(bank.totalInflow)
        .minus(bank.totalOutflow),
    };
  }

  if (report === "receivables" || report === "payables") {
    const asOf = scope.period.to;
    const sideOfIt = report === "receivables" ? "debtor" : "creditor";
    const outstanding =
      report === "receivables"
        ? await reports.getReceivables(scope, asOf)
        : await reports.getPayables(scope, asOf);
    const bills = await registers.listBillOutstanding(scope, sideOfIt, asOf);
    const filteredOutstanding = allowedGroupIds
      ? outstanding.rows.filter((r) => {
          const gid = ledgerGroupById.get(r.accountId);
          return Boolean(gid && allowedGroupIds.has(gid));
        })
      : outstanding.rows;
    const filteredBills = allowedGroupIds
      ? bills.rows.filter((b) => {
          const gid = ledgerGroupById.get(b.accountId);
          return Boolean(gid && allowedGroupIds.has(gid));
        })
      : bills.rows;
    const outstandingTotal = allowedGroupIds
      ? filteredOutstanding
          .reduce((s, r) => s.plus(r.totalDue), new Decimal(0))
          .toFixed(2)
      : outstanding.total;
    const billsTotal = allowedGroupIds
      ? filteredBills
          .reduce((s, b) => s.plus(b.outstanding), new Decimal(0))
          .toFixed(2)
      : bills.total;
    const caption = report === "receivables" ? "By customer" : "By supplier";
    const earliestDueByParty = new Map<string, string>();
    for (const bill of filteredBills) {
      const effectiveDue = bill.dueDate ?? bill.billDate;
      const prev = earliestDueByParty.get(bill.accountId);
      if (!prev || effectiveDue < prev) {
        earliestDueByParty.set(bill.accountId, effectiveDue);
      }
    }

    const billGrid: ReportGrid = {
      caption: "Bill-wise detail",
      columns: [
        col("Bill"),
        col("Party"),
        col("Voucher"),
        col("Date"),
        col("Due date"),
        num("Billed value"),
        num("Settled"),
        num("Outstanding"),
        num("Age (days)"),
      ],
      rows: filteredBills.map((bill) => {
        const effectiveDue = bill.dueDate ?? bill.billDate;
        const dueLabel =
          bill.daysLate > 0
            ? `${formatDate(effectiveDue)} · Overdue ${bill.daysLate}d`
            : formatDate(effectiveDue);
        return {
          id: `${bill.accountId}-${bill.billName}`,
          cells: [
            { text: bill.billName },
            {
              text: bill.partyName,
              href: ledgerHref(bill.accountId),
            },
            bill.voucherId
              ? {
                  text: bill.voucherNumber ?? bill.billName,
                  href: entryHref(bill.voucherId),
                }
              : { text: "Opening balance" },
            { text: formatDate(bill.billDate) },
            {
              text: dueLabel,
              strong: bill.daysLate > 0,
            },
            amount(bill.billed),
            side(bill.settled),
            amount(bill.outstanding),
            {
              text: bill.daysLate > 0 ? String(bill.daysLate) : DASH,
              muted: bill.daysLate <= 0,
            },
          ],
        };
      }),
      footer: [
        { text: "" },
        { text: `${filteredBills.length} open bills`, strong: true },
        { text: "" },
        { text: "" },
        { text: "" },
        { text: "" },
        { text: "" },
        total(billsTotal),
        { text: "" },
      ],
      note: bills.truncated
        ? `Showing the first ${filteredBills.length} open bills.`
        : undefined,
    };
    const isPayables = report === "payables";
    return {
      grids: [
        {
          caption,
          columns: [
            col("Party"),
            ...(isPayables ? [col("MSME / Sec. 43B(h)")] : []),
            num("Total due"),
            num("Overdue"),
            ...BUCKETS.map((bucket) => num(bucket.header)),
            num("Open bills"),
            col("Next due"),
            col("Last entry"),
          ],
          rows: filteredOutstanding.map((row) => {
            const nextDue = earliestDueByParty.get(row.accountId) ?? null;
            return {
              id: row.accountId,
              cells: [
                { text: row.partyName, href: ledgerHref(row.accountId) },
                ...(isPayables
                  ? [
                      row.msme43BhStatus === "overdue_43bh"
                        ? {
                            text: `43B(h) Overdue (${row.msmeCategory?.toUpperCase() ?? "MSME"})`,
                            strong: true,
                          }
                        : row.msme43BhStatus === "within_limit"
                          ? {
                              text: `${row.msmeCategory?.toUpperCase() ?? "MSME"} · Within 15/45d`,
                            }
                          : row.msme43BhStatus === "exempt_medium"
                            ? { text: "Medium (43B(h) Exempt)", muted: true }
                            : { text: DASH, muted: true },
                    ]
                  : []),
                amount(row.totalDue),
                side(row.overdue),
                ...BUCKETS.map((bucket) => side(row.buckets[bucket.key])),
                { text: String(row.openBillCount) },
                {
                  text: nextDue ? formatDate(nextDue) : DASH,
                  muted: !nextDue,
                },
                {
                  text: row.lastEntryDate
                    ? formatDate(row.lastEntryDate)
                    : DASH,
                  muted: !row.lastEntryDate,
                },
              ],
            };
          }),
          footer: [
            { text: "Total", strong: true },
            ...(isPayables ? [{ text: "" }] : []),
            total(outstandingTotal),
            { text: "" },
            ...BUCKETS.map((bucket) => {
              const bucketSum = filteredOutstanding
                .reduce(
                  (s, r) => s.plus(r.buckets[bucket.key] || "0"),
                  new Decimal(0),
                )
                .toFixed(2);
              return {
                text: new Decimal(bucketSum).isZero() ? DASH : money(bucketSum),
                strong: true,
              };
            }),
            { text: "" },
            { text: "" },
          ],
        },
        billGrid,
      ],
      stats: [
        { label: "Outstanding", value: money(outstandingTotal) },
        { label: "Parties", value: String(filteredOutstanding.length) },
        { label: "Open bills", value: String(filteredBills.length) },
      ],
      notice: bills.truncated ? "Some open bills are not on this page." : null,
      total: null,
    };
  }

  if (report === "pending-pos") {
    const pos = await getPendingPurchaseOrdersReport(scope);
    const totalPending = pos.reduce(
      (sum, row) => sum.plus(row.pendingValue),
      new Decimal(0),
    );
    return {
      grids: [
        {
          caption: "Pending purchase orders",
          columns: [
            col("PO Date"),
            col("PO #"),
            col("Supplier"),
            col("Expected"),
            col("Status"),
            num("Ordered"),
            num("Received"),
            num("Pending Qty"),
            num("Pending Value"),
          ],
          rows: pos.map((row) => ({
            id: row.poId,
            cells: [
              { text: formatDate(row.poDate) },
              { text: row.poNumber, href: `/purchases/orders/${row.poId}` },
              { text: row.supplierName },
              {
                text: row.expectedDeliveryDate
                  ? formatDate(row.expectedDeliveryDate)
                  : DASH,
                muted: !row.expectedDeliveryDate,
              },
              { text: row.status.replace(/_/g, " ") },
              { text: row.orderedQty, value: row.orderedQty },
              { text: row.receivedQty, value: row.receivedQty },
              { text: row.pendingQty, value: row.pendingQty, strong: true },
              amount(row.pendingValue),
            ],
          })),
          footer: [
            { text: "" },
            { text: `${pos.length} open PO(s)`, strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            total(totalPending.toFixed(2)),
          ],
        },
      ],
      stats: [
        { label: "Open POs", value: String(pos.length) },
        { label: "Pending value", value: money(totalPending.toFixed(2)) },
      ],
      notice: null,
      total: totalPending,
    };
  }

  if (report === "pending-grns") {
    const grns = await getPendingGrnsReport(scope);
    const totalUnbilled = grns.reduce(
      (sum, row) => sum.plus(row.unbilledValue),
      new Decimal(0),
    );
    return {
      grids: [
        {
          caption: "Pending GRNs awaiting billing",
          columns: [
            col("GRN Date"),
            col("GRN #"),
            col("PO #"),
            col("Challan #"),
            col("Supplier"),
            num("Accepted"),
            num("Billed"),
            num("Unbilled"),
            num("Unbilled Value"),
          ],
          rows: grns.map((row) => ({
            id: row.grnId,
            cells: [
              { text: formatDate(row.grnDate) },
              { text: row.grnNumber, href: `/purchases/grn/${row.grnId}` },
              { text: row.poNumber ?? DASH, muted: !row.poNumber },
              {
                text: row.supplierChallanNo ?? DASH,
                muted: !row.supplierChallanNo,
              },
              { text: row.supplierName },
              { text: row.acceptedQty, value: row.acceptedQty },
              { text: row.billedQty, value: row.billedQty },
              { text: row.unbilledQty, value: row.unbilledQty, strong: true },
              amount(row.unbilledValue),
            ],
          })),
          footer: [
            { text: "" },
            { text: `${grns.length} unbilled GRN(s)`, strong: true },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            { text: "" },
            total(totalUnbilled.toFixed(2)),
          ],
        },
      ],
      stats: [
        { label: "Unbilled GRNs", value: String(grns.length) },
        { label: "Unbilled value", value: money(totalUnbilled.toFixed(2)) },
      ],
      notice: null,
      total: totalUnbilled,
    };
  }

  if (report === "po-grn-bill-variance") {
    const vars = await getThreeWayMatchVarianceReport(scope);
    return {
      grids: [
        {
          caption: "PO vs GRN vs Purchase Bill 3-way variances",
          columns: [
            col("Date"),
            col("Bill #"),
            col("PO #"),
            col("GRN #"),
            col("Item"),
            num("Ordered"),
            num("Received"),
            num("Billed"),
            num("Qty Var"),
            num("Rate Var"),
            col("Match Status"),
            col("Override Reason"),
          ],
          rows: vars.map((row) => ({
            id: row.matchId,
            cells: [
              { text: formatDate(row.billDate) },
              { text: row.voucherNumber, href: entryHref(row.voucherId) },
              { text: row.poNumber ?? DASH, muted: !row.poNumber },
              { text: row.grnNumber ?? DASH, muted: !row.grnNumber },
              { text: row.itemName },
              { text: row.orderedQty, value: row.orderedQty },
              { text: row.receivedQty, value: row.receivedQty },
              { text: row.billedQty, value: row.billedQty },
              { text: row.qtyVariance, value: row.qtyVariance },
              amount(row.rateVariance),
              { text: row.matchStatus.replace(/_/g, " ") },
              { text: row.overrideReason ?? DASH, muted: !row.overrideReason },
            ],
          })),
        },
      ],
      stats: [
        { label: "Matched lines", value: String(vars.length) },
        {
          label: "Overridden",
          value: String(
            vars.filter((v) => v.matchStatus === "variance_overridden").length,
          ),
        },
      ],
      notice: null,
      total: null,
    };
  }

  if (report === "supplier-delivery-performance") {
    const perf = await getSupplierDeliveryPerformanceReport(scope);
    return {
      grids: [
        {
          caption: "Supplier delivery & quality performance",
          columns: [
            col("Supplier"),
            num("POs"),
            num("GRNs"),
            num("On Time"),
            num("Late"),
            num("Avg Delay (d)"),
            num("Accepted Qty"),
            num("Rejected Qty"),
            num("Reject %"),
          ],
          rows: perf.map((row) => ({
            id: row.supplierAccountId,
            cells: [
              { text: row.supplierName, strong: true },
              { text: String(row.poCount), value: String(row.poCount) },
              { text: String(row.grnCount), value: String(row.grnCount) },
              { text: String(row.onTimeCount), value: String(row.onTimeCount) },
              { text: String(row.lateCount), value: String(row.lateCount) },
              { text: row.avgDelayDays, value: row.avgDelayDays },
              { text: row.acceptedQty, value: row.acceptedQty },
              { text: row.rejectedQty, value: row.rejectedQty },
              { text: `${row.rejectionRatePct}%`, value: row.rejectionRatePct },
            ],
          })),
        },
      ],
      stats: [{ label: "Active suppliers", value: String(perf.length) }],
      notice: null,
      total: null,
    };
  }

  if (report === "tds-tcs-register") {
    const reg = await createChargeService().listTdsTcsRegister(scope, {
      from: scope.period.from,
      to: scope.period.to,
    });
    return {
      grids: [
        {
          caption: "TDS & TCS Register (ITA 2025 Sec. 393 & 394)",
          columns: [
            col("Date"),
            col("Voucher"),
            col("Party"),
            col("PAN"),
            col("Section"),
            col("Ledger"),
            num("Base"),
            num("Rate %"),
            num("Tax"),
          ],
          rows: reg.rows.map((r) => ({
            id: r.id,
            cells: [
              { text: formatDate(r.voucherDate) },
              {
                text: r.voucherNumber,
                href: `/vouchers/${r.voucherId}`,
                strong: true,
              },
              { text: r.partyName || "—" },
              { text: r.panMissing ? "MISSING PAN" : r.partyPan || "—" },
              { text: r.sectionCode },
              { text: r.ledgerName },
              { text: formatINR(r.baseAmount), value: r.baseAmount },
              { text: `${r.rate}%`, value: r.rate },
              {
                text: formatINR(r.taxAmount),
                value: r.taxAmount,
                strong: true,
              },
            ],
          })),
        },
      ],
      stats: [
        { label: "TDS Payable", value: formatINR(reg.totals.tdsPayable) },
        { label: "TDS Receivable", value: formatINR(reg.totals.tdsReceivable) },
        { label: "TCS Payable", value: formatINR(reg.totals.tcsPayable) },
        { label: "Missing PAN", value: String(reg.totals.panMissingCount) },
      ],
      notice: null,
      total: null,
    };
  }

  const kind = report === "sales-register" ? "sales" : "purchase";
  const register = await registers.listDocumentRegister(scope, kind);
  return {
    grids: [
      {
        caption: kind === "sales" ? "Sales register" : "Purchase register",
        columns: [
          col("Date"),
          col("Voucher"),
          col("Party"),
          col("Reference"),
          col("Narration"),
          num("Amount"),
        ],
        rows: register.rows.map((row) => ({
          id: row.voucherId,
          cells: [
            { text: formatDate(row.date) },
            { text: row.voucherNumber, href: entryHref(row.voucherId) },
            { text: row.partyName ?? "", muted: !row.partyName },
            { text: row.reference ?? "", muted: !row.reference },
            { text: row.narration ?? "", muted: !row.narration },
            amount(row.amount),
          ],
        })),
        footer: [
          { text: "" },
          { text: `${register.entryCount} documents`, strong: true },
          { text: "" },
          { text: "" },
          { text: "" },
          total(register.total),
        ],
        note: register.truncated
          ? `Showing the first ${register.rows.length} of ${register.entryCount} documents.`
          : undefined,
      },
    ],
    stats: [
      { label: "Documents", value: String(register.entryCount) },
      { label: "Total", value: money(register.total) },
    ],
    notice: null,
    total: new Decimal(register.total),
  };
}

function previousPeriod(period: Period): Period | null {
  if (!period.compareFrom || !period.compareTo) return null;
  return {
    key: "custom",
    from: period.compareFrom,
    to: period.compareTo,
    compareFrom: null,
    compareTo: null,
  };
}

/**
 * Loads everything one report page shows. Every query opens its own tenant
 * transaction, so nothing here may be wrapped in one.
 */
export async function loadReport(
  tenant: Tenant,
  selection: PeriodSelection,
  params: ReportParams,
): Promise<ReportLoad> {
  const period = resolvePeriod(systemClock, selection.key, {
    compare: selection.compare,
    custom: selection.custom,
  });
  const scope = reportScope(tenant, period);
  const definition = reportCatalogue.find(
    (entry) => entry.id === params.report,
  );
  const title = definition?.name ?? "Report";
  const summary = definition?.description ?? "";
  const accountingView = ACCOUNTING_VIEWS.has(params.report)
    ? params.view !== "simple"
    : false;

  if (CPC_REPORT_IDS.has(params.report)) {
    if (!tenant.costProfitCentresEnabled) {
      return {
        ok: false,
        message:
          "Cost & profit centres are turned off for this company. Turn them on in Settings to view this report.",
      };
    }
    const allocationMode =
      params.alloc === "pre" ? "pre_allocation" : "post_allocation";
    const [cpcRes, letterhead, costCentres, profitCentres, costCategories] =
      await Promise.all([
        runCpcReport(scope, params.report as CpcReportId, {
          allocationMode,
          costCentreId: params.costCentreId ?? null,
          profitCentreId: params.profitCentreId ?? null,
          costCategoryId: params.costCategoryId ?? null,
          accountGroupId: params.groupId ?? null,
        }),
        loadLetterhead(tenant),
        listCostCentres(scope),
        listProfitCentres(scope),
        listCostCategories(scope),
      ]);

    const grid: ReportGrid = {
      caption: cpcRes.title,
      columns: cpcRes.columns.map((c) => ({
        header: c.label,
        numeric: c.numeric,
      })),
      rows: cpcRes.rows.map((r) => ({
        id: r.id,
        group: r.group,
        cells: cpcRes.columns.map((c) => {
          const cell = r.cells[c.key] ?? { text: DASH };
          const formattedText =
            c.numeric && cell.value !== undefined
              ? money(cell.value)
              : cell.text;
          return {
            text: formattedText,
            value: cell.value,
            strong: cell.strong,
            href:
              c.key === cpcRes.columns[0]?.key && r.href ? r.href : undefined,
          };
        }),
      })),
      footer: cpcRes.footer
        ? cpcRes.columns.map((c) => {
            const fc = cpcRes.footer?.[c.key] ?? { text: "" };
            return {
              text:
                c.numeric && fc.value !== undefined ? money(fc.value) : fc.text,
              value: fc.value,
              strong: true,
            };
          })
        : undefined,
    };

    const stats: ReportStat[] = cpcRes.stats.map((s) => ({
      label: s.label,
      value: /^-?\d+\.\d{2}$/.test(s.value) ? money(s.value) : s.value,
    }));

    return {
      ok: true,
      page: {
        ledgers: [],
        selectedLedgerId: null,
        accountGroups: [],
        selectedGroupId: null,
        includeSubgroups: true,
        costCentres: costCentres.map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
        })),
        profitCentres: profitCentres
          .filter((p) => !p.isSystem)
          .map((p) => ({
            id: p.id,
            name: p.name,
            code: p.code,
          })),
        costCategories: costCategories.map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
        })),
        selectedCostCategoryId: params.costCategoryId ?? null,
        letterhead,
        model: {
          id: params.report,
          name: title,
          description: summary,
          period,
          grids: [grid],
          stats,
          notice: cpcRes.notice,
          hasAccountingView: false,
          accountingView: false,
          hasAllocationToggle: CPC_ALLOCATION_TOGGLE_IDS.has(params.report),
          allocationMode,
          costCentreId: params.costCentreId ?? null,
          profitCentreId: params.profitCentreId ?? null,
          pending: null,
          csvName: `${params.report}-${period.from}_${period.to}`,
          empty: cpcRes.rows.length === 0,
        },
      },
    };
  }

  const needsLedgerPicker = params.report === "ledger";
  const [allLedgers, accountGroups] = await Promise.all([
    listLedgers(tenant),
    listAccountMasters({
      companyId: tenant.companyId,
      userId: tenant.userId,
      period,
    }).catch(() => [] as AccountGroupRow[]),
  ]);
  const includeSubgroups = params.subgroups !== "0";
  const selectedGroupId =
    params.groupId && accountGroups.some((g) => g.id === params.groupId)
      ? params.groupId
      : null;
  const allowedGroupIds = resolveGroupSubtree(
    accountGroups,
    selectedGroupId,
    includeSubgroups,
  );
  const ledgerGroupById = new Map(
    allLedgers.map((row) => [row.id, row.groupId] as const),
  );
  const idsByName = new Map(
    allLedgers.map((row) => [row.name, row.id] as const),
  );
  const ledgers = needsLedgerPicker
    ? allowedGroupIds
      ? allLedgers.filter((l) =>
          Boolean(l.groupId && allowedGroupIds.has(l.groupId)),
        )
      : allLedgers
    : [];
  const ids = new Set(ledgers.map((row) => row.id));
  // An unknown account in the URL falls back to the first ledger on ledger report only.
  const selectedLedgerId = needsLedgerPicker
    ? params.account && ids.has(params.account)
      ? params.account
      : (ledgers[0]?.id ?? null)
    : null;
  if (params.report === "ledger" && !selectedLedgerId) {
    return {
      ok: true,
      page: {
        ledgers,
        selectedLedgerId: null,
        accountGroups,
        selectedGroupId,
        includeSubgroups,
        letterhead: null,
        model: {
          id: params.report,
          name: title,
          description: summary,
          period,
          grids: [],
          stats: [],
          notice: null,
          hasAccountingView: true,
          accountingView,
          pending: selectedGroupId
            ? null
            : "Add a ledger account before you can read its ledger.",
          csvName: "ledger",
          empty: true,
        },
      },
    };
  }

  const query = new URLSearchParams();
  query.set("period", selection.key);
  if (selection.custom) {
    query.set("from", selection.custom.from);
    query.set("to", selection.custom.to);
  }
  if (selection.compare) query.set("compare", "1");
  if (!accountingView) query.set("view", "simple");
  if (selectedGroupId) {
    query.set("groupId", selectedGroupId);
    if (!includeSubgroups) query.set("subgroups", "0");
  }
  const suffix = query.toString();

  const ledgerHref = (id: string) => `/reports/ledger?${suffix}&account=${id}`;
  const entryHref = (id: string) => `/vouchers/${id}`;

  const includeExcludedGodowns = params.excluded === "1";
  const stockUnitMode: "base" | "pack" =
    params.unitMode === "pack" ? "pack" : "base";
  const accountId = selectedLedgerId ?? "";
  const built = await build(
    params.report,
    scope,
    accountingView,
    accountId,
    idsByName,
    ledgerGroupById,
    allowedGroupIds,
    ledgerHref,
    entryHref,
    includeExcludedGodowns,
    stockUnitMode,
  );

  const stats = built.stats;
  if (COMPARABLE.has(params.report) && built.total) {
    const compareWith = previousPeriod(period);
    if (compareWith) {
      const earlier = await build(
        params.report,
        reportScope(tenant, compareWith),
        accountingView,
        accountId,
        idsByName,
        ledgerGroupById,
        allowedGroupIds,
        ledgerHref,
        entryHref,
        includeExcludedGodowns,
        stockUnitMode,
      );
      const before = earlier.total ?? new Decimal(0);
      const change = before.isZero()
        ? null
        : built.total.minus(before).div(before.abs()).mul(100).toFixed(2);
      stats.push(
        {
          label: `Previous ${formatDate(compareWith.from)}–${formatDate(compareWith.to)}`,
          value: money(before.toFixed(2)),
        },
        {
          label: "Change",
          value: change === null ? DASH : `${change}%`,
        },
      );
    }
  }

  const rowsTotal = built.grids.reduce(
    (sum, grid) => sum + grid.rows.length,
    0,
  );
  const model: ReportModel = {
    id: params.report,
    name: title,
    description: summary,
    period,
    grids: built.grids,
    stats,
    notice: built.notice,
    hasAccountingView: ACCOUNTING_VIEWS.has(params.report),
    accountingView,
    hasGodownExclusionToggle: STOCK_GODOWN_TOGGLE_IDS.has(params.report),
    includeExcludedGodowns,
    hasStockUnitToggle: STOCK_UNIT_TOGGLE_IDS.has(params.report),
    stockUnitMode,
    pending: null,
    csvName: `${params.report}-${period.from}_${period.to}`,
    empty: rowsTotal === 0,
  };

  const letterhead = await loadLetterhead(tenant);
  return {
    ok: true,
    page: {
      model,
      ledgers,
      selectedLedgerId,
      accountGroups,
      selectedGroupId,
      includeSubgroups,
      letterhead,
      ledgerReport: built.ledgerReport ?? null,
      trialBalanceRows: built.trialBalanceRows,
    },
  };
}
