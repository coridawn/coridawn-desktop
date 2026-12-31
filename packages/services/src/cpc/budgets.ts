import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  parseSafeDecimal,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";

ensureMoneyDecimalConfig();

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}
import {
  moneyToPaise,
  paiseToMoney,
  splitAmountPaise,
  splitByPercentPaise,
} from "./split-rounding";
import {
  assertCpcPermission,
  getCpcSettingsInTx,
  getUserAllowedCentreScope,
  writeCpcAudit,
  type Tx,
} from "./masters";
import {
  BUDGET_CONTROL_MODES,
  CpcValidationError,
  FISCAL_MONTH_LABELS,
  type BudgetControlMode,
} from "./types";
import { emitNotificationEventInTx } from "../notifications/events";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import { CAUSAL_EVENT_SEQ, recordCpcTimelineEventInTx } from "./timeline";

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export const BUDGET_DIMENSIONS = ["cost_centre", "profit_centre"] as const;
export type BudgetDimension = (typeof BUDGET_DIMENSIONS)[number];

export const BUDGET_STATUSES = ["draft", "approved", "locked"] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

export const BUDGET_PHASING_METHODS = [
  "even",
  "seasonal_pct",
  "same_as_last_year",
] as const;
export type BudgetPhasingMethod = (typeof BUDGET_PHASING_METHODS)[number];

export { FISCAL_MONTH_LABELS };

export interface FiscalYearWindow {
  fiscalYearName: string;
  startDate: IsoDate;
  endDate: IsoDate;
  priorFiscalYearName: string;
  priorStartDate: IsoDate;
  priorEndDate: IsoDate;
  monthIndex: number; // 0 (Apr) .. 11 (Mar)
}

export function fiscalYearInfoForDate(isoDate: IsoDate): FiscalYearWindow {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) {
    throw new CpcValidationError(`Invalid date "${isoDate}".`, "INVALID_DATE");
  }
  const year = parseInt(m[1]!, 10);
  const month = parseInt(m[2]!, 10);
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  const priorEndShort = String(startYear % 100).padStart(2, "0");
  const monthIndex = month >= 4 ? month - 4 : month + 8;

  return {
    fiscalYearName: `FY ${startYear}-${endShort}`,
    startDate: `${startYear}-04-01` as IsoDate,
    endDate: `${startYear + 1}-03-31` as IsoDate,
    priorFiscalYearName: `FY ${startYear - 1}-${priorEndShort}`,
    priorStartDate: `${startYear - 1}-04-01` as IsoDate,
    priorEndDate: `${startYear}-03-31` as IsoDate,
    monthIndex,
  };
}

async function resolveFiscalYearWindowInTx(
  tx: Tx,
  companyId: string,
  isoDate: IsoDate,
): Promise<FiscalYearWindow> {
  const fallback = fiscalYearInfoForDate(isoDate);
  const rows = await tx.execute<{
    name: string;
    start_date: string;
    end_date: string;
  }>(sql`
    SELECT name, start_date::text AS start_date, end_date::text AS end_date
    FROM fiscal_year
    WHERE company_id = ${companyId}::uuid
      AND start_date <= ${isoDate}::date
      AND end_date >= ${isoDate}::date
    LIMIT 1
  `);
  const fy = rows[0];
  if (!fy) return fallback;

  const startDate = fy.start_date as IsoDate;
  const endDate = fy.end_date as IsoDate;
  const startMonth = parseInt(startDate.slice(5, 7), 10);
  const curMonth = parseInt(isoDate.slice(5, 7), 10);
  const monthIndex = (curMonth - startMonth + 12) % 12;

  return {
    ...fallback,
    fiscalYearName: fy.name,
    startDate,
    endDate,
    monthIndex,
  };
}

async function resolveWindowForFyNameInTx(
  tx: Tx,
  companyId: string,
  fiscalYearName: string,
): Promise<{
  startDate: IsoDate;
  endDate: IsoDate;
  priorStartDate: IsoDate;
  priorEndDate: IsoDate;
}> {
  const rows = await tx.execute<{
    start_date: string;
    end_date: string;
  }>(sql`
    SELECT start_date::text AS start_date, end_date::text AS end_date
    FROM fiscal_year
    WHERE company_id = ${companyId}::uuid
      AND name = ${fiscalYearName}
    LIMIT 1
  `);
  if (rows[0]) {
    const startYear = parseInt(rows[0].start_date.slice(0, 4), 10);
    return {
      startDate: rows[0].start_date as IsoDate,
      endDate: rows[0].end_date as IsoDate,
      priorStartDate: `${startYear - 1}-04-01` as IsoDate,
      priorEndDate: `${startYear}-03-31` as IsoDate,
    };
  }
  const m = /^FY\s+(\d{4})-(\d{2})$/i.exec(fiscalYearName.trim());
  if (m) {
    const startYear = parseInt(m[1]!, 10);
    return {
      startDate: `${startYear}-04-01` as IsoDate,
      endDate: `${startYear + 1}-03-31` as IsoDate,
      priorStartDate: `${startYear - 1}-04-01` as IsoDate,
      priorEndDate: `${startYear}-03-31` as IsoDate,
    };
  }
  const fallback = fiscalYearInfoForDate(
    new Date().toISOString().slice(0, 10) as IsoDate,
  );
  return {
    startDate: fallback.startDate,
    endDate: fallback.endDate,
    priorStartDate: fallback.priorStartDate,
    priorEndDate: fallback.priorEndDate,
  };
}

export interface BudgetLineInput {
  dimensionId: string;
  accountId?: string | null;
  accountGroupId?: string | null;
  monthsPaise?: number[];
  months?: Money[];
  notes?: string | null;
}

export interface BudgetLineDto {
  id: string;
  dimensionId: string;
  dimensionName: string;
  dimensionCode: string;
  accountId: string | null;
  accountName: string | null;
  accountGroupId: string | null;
  accountGroupName: string | null;
  monthsPaise: number[];
  months: Money[];
  totalPaise: number;
  total: Money;
  notes: string | null;
}

export interface BudgetDetail {
  id: string;
  fiscalYearName: string;
  name: string;
  dimension: BudgetDimension;
  version: number;
  versionLabel: string;
  status: BudgetStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  totalPaise: number;
  total: Money;
  lines: BudgetLineDto[];
}

export interface BudgetSummaryRow {
  id: string;
  fiscalYearName: string;
  name: string;
  dimension: BudgetDimension;
  version: number;
  versionLabel: string;
  status: BudgetStatus;
  lineCount: number;
  totalPaise: number;
  total: Money;
  updatedAt: string;
}

export interface CreateBudgetInput {
  fiscalYearName: string;
  name: string;
  dimension: BudgetDimension;
  versionLabel?: string;
  lines?: BudgetLineInput[];
}

export interface ComputePhasingInput {
  method: BudgetPhasingMethod;
  fiscalYearName?: string;
  dimension?: BudgetDimension;
  dimensionId?: string;
  accountId?: string | null;
  accountGroupId?: string | null;
  annualTotalPaise?: number;
  annualTotal?: Money;
  weights?: number[];
  growthPercent?: number;
}

export interface ComputePhasingResult {
  monthsPaise: number[];
  months: Money[];
  totalPaise: number;
  total: Money;
  note: string | null;
}

export interface BudgetVsActualLineRow {
  lineId: string;
  dimensionId: string;
  dimensionName: string;
  dimensionCode: string;
  accountId: string | null;
  accountName: string | null;
  accountGroupId: string | null;
  accountGroupName: string | null;
  annualBudgetPaise: number;
  annualBudget: Money;
  ytdBudgetPaise: number;
  ytdBudget: Money;
  actualPaise: number;
  actual: Money;
  committedPaise: number;
  committed: Money;
  totalUtilizedPaise: number;
  totalUtilized: Money;
  variancePaise: number;
  variance: Money;
  utilizationPercent: string;
  status: "within" | "warning" | "breached";
  monthly: Array<{
    monthIndex: number;
    label: string;
    budgetPaise: number;
    budget: Money;
    actualPaise: number;
    actual: Money;
  }>;
}

export interface BudgetVsActualReport {
  budget: BudgetSummaryRow | null;
  fiscalYearName: string;
  dimension: BudgetDimension;
  upToMonthIndex: number;
  includeCommittedPos: boolean;
  totalAnnualBudget: Money;
  totalYtdBudget: Money;
  totalActual: Money;
  totalCommitted: Money;
  totalVariance: Money;
  overallUtilizationPercent: string;
  rows: BudgetVsActualLineRow[];
}

export interface BudgetControlEntry {
  accountId?: string | null;
  amountPaise: number;
  costCentreAllocations?: Array<{
    costCategoryId?: string | null;
    costCentreId: string;
    amountPaise: number;
  }>;
  profitCentreId?: string | null;
}

export interface BudgetControlWarning {
  dimension: BudgetDimension;
  centreId: string;
  centreName: string;
  mode: BudgetControlMode;
  budgetPaise: number;
  actualBeforePaise: number;
  incomingPaise: number;
  projectedPaise: number;
  overagePaise: number;
  overridden: boolean;
  message: string;
}

export interface BudgetControlEvalResult {
  warnings: string[];
  details: BudgetControlWarning[];
}

function normalizeMonthsPaise(input: BudgetLineInput): number[] {
  let arr: number[];
  if (Array.isArray(input.monthsPaise)) {
    if (input.monthsPaise.length !== 12) {
      throw new CpcValidationError(
        "Each budget line must contain 12 monthly values (Apr–Mar).",
        "INVALID_BUDGET_MONTHS",
      );
    }
    arr = input.monthsPaise.map((v) => Math.max(0, toInt(v)));
  } else if (Array.isArray(input.months)) {
    if (input.months.length !== 12) {
      throw new CpcValidationError(
        "Each budget line must contain 12 monthly values (Apr–Mar).",
        "INVALID_BUDGET_MONTHS",
      );
    }
    arr = input.months.map((m) => Math.max(0, moneyToPaise(m)));
  } else {
    throw new CpcValidationError(
      "Provide either monthsPaise or months (12 entries).",
      "INVALID_BUDGET_MONTHS",
    );
  }
  return arr;
}

function getDescendantGroupIds(
  rootId: string,
  allGroups: Array<{ id: string; parentId: string | null }>,
): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const g of allGroups) {
      if (g.parentId && result.has(g.parentId) && !result.has(g.id)) {
        result.add(g.id);
        added = true;
      }
    }
  }
  return result;
}

async function getBudgetInTx(
  tx: Tx,
  companyId: string,
  budgetId: string,
): Promise<BudgetDetail | null> {
  const headers = await tx.execute<{
    id: string;
    fiscal_year_name: string;
    name: string;
    dimension: string;
    version: number;
    version_label: string;
    status: string;
    approved_by: string | null;
    approved_at: string | null;
    created_by: string;
    created_at: string;
    updated_at: string;
  }>(sql`
    SELECT id::text, fiscal_year_name, name, dimension, version::int,
      version_label, status, approved_by, approved_at::text, created_by,
      created_at::text, updated_at::text
    FROM budget
    WHERE company_id = ${companyId}::uuid AND id = ${budgetId}::uuid
    LIMIT 1
  `);
  const h = headers[0];
  if (!h) return null;
  const dim = h.dimension as BudgetDimension;

  const lineRows = await tx.execute<{
    id: string;
    dimension_id: string;
    dim_name: string | null;
    dim_code: string | null;
    account_id: string | null;
    account_name: string | null;
    account_group_id: string | null;
    account_group_name: string | null;
    m01_paise: string | number;
    m02_paise: string | number;
    m03_paise: string | number;
    m04_paise: string | number;
    m05_paise: string | number;
    m06_paise: string | number;
    m07_paise: string | number;
    m08_paise: string | number;
    m09_paise: string | number;
    m10_paise: string | number;
    m11_paise: string | number;
    m12_paise: string | number;
    total_paise: string | number;
    notes: string | null;
  }>(sql`
    SELECT
      bl.id::text,
      bl.dimension_id::text,
      ${dim === "cost_centre" ? sql`cc.name` : sql`pc.name`} AS dim_name,
      ${dim === "cost_centre" ? sql`cc.code` : sql`pc.code`} AS dim_code,
      bl.account_id::text,
      a.name AS account_name,
      bl.account_group_id::text,
      ag.name AS account_group_name,
      bl.m01_paise::bigint, bl.m02_paise::bigint, bl.m03_paise::bigint, bl.m04_paise::bigint,
      bl.m05_paise::bigint, bl.m06_paise::bigint, bl.m07_paise::bigint, bl.m08_paise::bigint,
      bl.m09_paise::bigint, bl.m10_paise::bigint, bl.m11_paise::bigint, bl.m12_paise::bigint,
      bl.total_paise::bigint,
      bl.notes
    FROM budget_line bl
    LEFT JOIN cost_centre cc ON cc.id = bl.dimension_id AND cc.company_id = bl.company_id
    LEFT JOIN profit_centre pc ON pc.id = bl.dimension_id AND pc.company_id = bl.company_id
    LEFT JOIN account a ON a.id = bl.account_id AND a.company_id = bl.company_id
    LEFT JOIN account_group ag ON ag.id = bl.account_group_id AND ag.company_id = bl.company_id
    WHERE bl.company_id = ${companyId}::uuid
      AND bl.budget_id = ${budgetId}::uuid
    ORDER BY COALESCE(cc.name, pc.name, ''), COALESCE(a.name, ag.name, '')
  `);

  let grandTotalPaise = 0;
  const lines: BudgetLineDto[] = lineRows.map((r) => {
    const monthsPaise = [
      toInt(r.m01_paise),
      toInt(r.m02_paise),
      toInt(r.m03_paise),
      toInt(r.m04_paise),
      toInt(r.m05_paise),
      toInt(r.m06_paise),
      toInt(r.m07_paise),
      toInt(r.m08_paise),
      toInt(r.m09_paise),
      toInt(r.m10_paise),
      toInt(r.m11_paise),
      toInt(r.m12_paise),
    ];
    const totalPaise = monthsPaise.reduce((a, b) => a + b, 0);
    grandTotalPaise += totalPaise;
    return {
      id: r.id,
      dimensionId: r.dimension_id,
      dimensionName: r.dim_name ?? "Centre",
      dimensionCode: r.dim_code ?? "",
      accountId: r.account_id,
      accountName: r.account_name,
      accountGroupId: r.account_group_id,
      accountGroupName: r.account_group_name,
      monthsPaise,
      months: monthsPaise.map((p) => paiseToMoney(p)),
      totalPaise,
      total: paiseToMoney(totalPaise),
      notes: r.notes,
    };
  });

  return {
    id: h.id,
    fiscalYearName: h.fiscal_year_name,
    name: h.name,
    dimension: dim,
    version: toInt(h.version),
    versionLabel: h.version_label,
    status: h.status as BudgetStatus,
    approvedBy: h.approved_by,
    approvedAt: h.approved_at,
    createdBy: h.created_by,
    createdAt: h.created_at,
    updatedAt: h.updated_at,
    totalPaise: grandTotalPaise,
    total: paiseToMoney(grandTotalPaise),
    lines,
  };
}

export async function listBudgets(
  scope: ReportScope,
  opts?: { fiscalYearName?: string; dimension?: BudgetDimension },
  customClient?: Sql,
): Promise<BudgetSummaryRow[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const conds = [sql`b.company_id = ${scope.companyId}::uuid`];
    if (opts?.fiscalYearName) {
      conds.push(sql`b.fiscal_year_name = ${opts.fiscalYearName}`);
    }
    if (opts?.dimension) {
      conds.push(sql`b.dimension = ${opts.dimension}`);
    }
    const whereSql = sql.join(conds, sql` AND `);

    const rows = await tx.execute<{
      id: string;
      fiscal_year_name: string;
      name: string;
      dimension: string;
      version: number;
      version_label: string;
      status: string;
      line_count: number;
      total_paise: string | number;
      updated_at: string;
    }>(sql`
      SELECT
        b.id::text,
        b.fiscal_year_name,
        b.name,
        b.dimension,
        b.version::int,
        b.version_label,
        b.status,
        COUNT(bl.id)::int AS line_count,
        COALESCE(SUM(bl.total_paise), 0)::bigint AS total_paise,
        b.updated_at::text
      FROM budget b
      LEFT JOIN budget_line bl ON bl.budget_id = b.id AND bl.company_id = b.company_id
      WHERE ${whereSql}
      GROUP BY b.id
      ORDER BY b.fiscal_year_name DESC, b.dimension, b.name, b.version DESC
    `);

    return rows.map((r) => {
      const totalPaise = toInt(r.total_paise);
      return {
        id: r.id,
        fiscalYearName: r.fiscal_year_name,
        name: r.name,
        dimension: r.dimension as BudgetDimension,
        version: toInt(r.version),
        versionLabel: r.version_label,
        status: r.status as BudgetStatus,
        lineCount: toInt(r.line_count),
        totalPaise,
        total: paiseToMoney(totalPaise),
        updatedAt: r.updated_at,
      };
    });
  });
}

export async function getBudget(
  scope: ReportScope,
  budgetId: string,
  customClient?: Sql,
): Promise<BudgetDetail | null> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    getBudgetInTx(tx, scope.companyId, budgetId),
  );
}

async function replaceBudgetLinesInTx(
  tx: Tx,
  scope: ReportScope,
  budgetId: string,
  dimension: BudgetDimension,
  lines: BudgetLineInput[],
): Promise<void> {
  // Validate referenced centres exist in company
  const dimIds = Array.from(new Set(lines.map((l) => l.dimensionId)));
  if (dimIds.length > 0) {
    const dimSql = sql.join(
      dimIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const validRows = await tx.execute<{ id: string }>(
      dimension === "cost_centre"
        ? sql`SELECT id::text FROM cost_centre WHERE company_id = ${scope.companyId}::uuid AND id IN (${dimSql})`
        : sql`SELECT id::text FROM profit_centre WHERE company_id = ${scope.companyId}::uuid AND id IN (${dimSql})`,
    );
    const validSet = new Set(validRows.map((r) => r.id));
    for (const id of dimIds) {
      if (!validSet.has(id)) {
        throw new CpcValidationError(
          `Selected ${dimension === "cost_centre" ? "cost centre" : "profit centre"} does not exist.`,
          "CENTRE_NOT_FOUND",
        );
      }
    }
  }

  await tx.execute(sql`
    DELETE FROM budget_line
    WHERE company_id = ${scope.companyId}::uuid
      AND budget_id = ${budgetId}::uuid
  `);

  for (const line of lines) {
    const m = normalizeMonthsPaise(line);
    const totalPaise = m.reduce((a, b) => a + b, 0);
    await tx.execute(sql`
      INSERT INTO budget_line (
        company_id, budget_id, dimension_id, account_id, account_group_id,
        m01_paise, m02_paise, m03_paise, m04_paise,
        m05_paise, m06_paise, m07_paise, m08_paise,
        m09_paise, m10_paise, m11_paise, m12_paise,
        total_paise, notes
      ) VALUES (
        ${scope.companyId}::uuid,
        ${budgetId}::uuid,
        ${line.dimensionId}::uuid,
        ${line.accountId ? sql`${line.accountId}::uuid` : sql`NULL`},
        ${line.accountGroupId ? sql`${line.accountGroupId}::uuid` : sql`NULL`},
        ${m[0]!}, ${m[1]!}, ${m[2]!}, ${m[3]!},
        ${m[4]!}, ${m[5]!}, ${m[6]!}, ${m[7]!},
        ${m[8]!}, ${m[9]!}, ${m[10]!}, ${m[11]!},
        ${totalPaise},
        ${line.notes?.trim() || null}
      )
    `);
  }
}

export async function createBudget(
  scope: ReportScope,
  input: CreateBudgetInput,
  customClient?: Sql,
): Promise<BudgetDetail> {
  const name = input.name.trim();
  const fiscalYearName = input.fiscalYearName.trim();
  if (!name) {
    throw new CpcValidationError("Enter a budget name.", "INVALID_BUDGET_NAME");
  }
  if (!fiscalYearName) {
    throw new CpcValidationError(
      "Select a fiscal year for this budget.",
      "INVALID_FISCAL_YEAR",
    );
  }
  if (!BUDGET_DIMENSIONS.includes(input.dimension)) {
    throw new CpcValidationError(
      "Invalid budget dimension.",
      "INVALID_DIMENSION",
    );
  }

  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "budget.manage");

    const verRows = await tx.execute<{ max_ver: number | null }>(sql`
      SELECT MAX(version)::int AS max_ver
      FROM budget
      WHERE company_id = ${scope.companyId}::uuid
        AND fiscal_year_name = ${fiscalYearName}
        AND dimension = ${input.dimension}
        AND name = ${name}
    `);
    const nextVersion = toInt(verRows[0]?.max_ver) + 1;
    const versionLabel =
      input.versionLabel?.trim() ||
      (nextVersion === 1 ? "Original" : `Rev ${nextVersion - 1}`);

    const [created] = await tx.execute<{ id: string }>(sql`
      INSERT INTO budget (
        company_id, fiscal_year_name, name, dimension, version, version_label, status, created_by
      ) VALUES (
        ${scope.companyId}::uuid,
        ${fiscalYearName},
        ${name},
        ${input.dimension},
        ${nextVersion},
        ${versionLabel},
        'draft',
        ${scope.userId}
      )
      RETURNING id::text
    `);
    const budgetId = created!.id;

    if (input.lines && input.lines.length > 0) {
      await replaceBudgetLinesInTx(
        tx,
        scope,
        budgetId,
        input.dimension,
        input.lines,
      );
    }

    await writeCpcAudit(tx, scope, {
      action: "CREATE_BUDGET",
      entityType: "budget",
      entityId: budgetId,
      changes: {
        fiscalYearName,
        name,
        dimension: input.dimension,
        version: nextVersion,
        versionLabel,
        lineCount: input.lines?.length ?? 0,
      },
    });

    return (await getBudgetInTx(tx, scope.companyId, budgetId))!;
  });
}

export async function saveBudgetLines(
  scope: ReportScope,
  budgetId: string,
  lines: BudgetLineInput[],
  customClient?: Sql,
): Promise<BudgetDetail> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "budget.manage");

    const rows = await tx.execute<{
      id: string;
      status: string;
      dimension: string;
      name: string;
    }>(sql`
      SELECT id::text, status, dimension, name
      FROM budget
      WHERE company_id = ${scope.companyId}::uuid AND id = ${budgetId}::uuid
      FOR UPDATE
    `);
    const b = rows[0];
    if (!b) {
      throw new CpcValidationError("Budget not found.", "BUDGET_NOT_FOUND");
    }
    if (b.status !== "draft") {
      throw new CpcValidationError(
        `Budget "${b.name}" is ${b.status}. Create a revised version to edit amounts.`,
        "BUDGET_NOT_DRAFT",
      );
    }

    await replaceBudgetLinesInTx(
      tx,
      scope,
      budgetId,
      b.dimension as BudgetDimension,
      lines,
    );

    await tx.execute(sql`
      UPDATE budget
      SET updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${budgetId}::uuid
    `);

    const detail = (await getBudgetInTx(tx, scope.companyId, budgetId))!;
    await writeCpcAudit(tx, scope, {
      action: "SAVE_BUDGET_LINES",
      entityType: "budget",
      entityId: budgetId,
      changes: {
        lineCount: detail.lines.length,
        total: detail.total,
      },
    });

    return detail;
  });
}

export async function computeBudgetPhasing(
  scope: ReportScope,
  input: ComputePhasingInput,
  customClient?: Sql,
): Promise<ComputePhasingResult> {
  const annualTotalPaise =
    typeof input.annualTotalPaise === "number"
      ? Math.max(0, toInt(input.annualTotalPaise))
      : input.annualTotal
        ? Math.max(0, moneyToPaise(input.annualTotal))
        : 0;

  if (input.method === "even") {
    const split = splitAmountPaise(
      annualTotalPaise,
      Array.from({ length: 12 }, (_, i) => ({
        costCentreId: String(i),
        costCentreName: FISCAL_MONTH_LABELS[i] ?? String(i),
        weight: 1,
        sortOrder: i,
      })),
    );
    const monthsPaise = split.map((s) => s.amountPaise);
    return {
      monthsPaise,
      months: monthsPaise.map((p) => paiseToMoney(p)),
      totalPaise: annualTotalPaise,
      total: paiseToMoney(annualTotalPaise),
      note: "Split evenly across all 12 months with largest-remainder paisa adjustment.",
    };
  }

  if (input.method === "seasonal_pct") {
    const weights = input.weights ?? [];
    if (weights.length !== 12) {
      throw new CpcValidationError(
        "Seasonal weights must contain exactly 12 monthly weights (Apr–Mar).",
        "INVALID_WEIGHTS",
      );
    }
    const weightSum = weights.reduce((a, b) => a + Math.max(0, b), 0);
    if (weightSum <= 0) {
      throw new CpcValidationError(
        "Seasonal weights must sum to more than zero.",
        "ZERO_WEIGHTS",
      );
    }
    const split = splitAmountPaise(
      annualTotalPaise,
      weights.map((w, i) => ({
        costCentreId: String(i),
        costCentreName: FISCAL_MONTH_LABELS[i] ?? String(i),
        weight: Math.max(0, w),
        sortOrder: i,
      })),
    );
    const monthsPaise = split.map((s) => s.amountPaise);
    return {
      monthsPaise,
      months: monthsPaise.map((p) => paiseToMoney(p)),
      totalPaise: annualTotalPaise,
      total: paiseToMoney(annualTotalPaise),
      note: "Phased by seasonal percentage weights across Apr–Mar.",
    };
  }

  // same_as_last_year
  if (!input.dimensionId || !input.dimension || !input.fiscalYearName) {
    throw new CpcValidationError(
      "Select fiscal year, dimension, and centre for prior-year phasing.",
      "INVALID_PHASING_INPUT",
    );
  }
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const win = await resolveWindowForFyNameInTx(
      tx,
      scope.companyId,
      input.fiscalYearName!,
    );
    const priorStartMonth = parseInt(win.priorStartDate.slice(5, 7), 10);

    const agRows = await tx.execute<{
      id: string;
      parent_id: string | null;
    }>(sql`
      SELECT id::text, parent_id::text
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const groupScope = input.accountGroupId
      ? getDescendantGroupIds(
          input.accountGroupId,
          agRows.map((r) => ({ id: r.id, parentId: r.parent_id })),
        )
      : null;

    const rows =
      input.dimension === "cost_centre"
        ? await tx.execute<{
            month_num: number;
            net_paise: string | number;
          }>(sql`
            SELECT
              EXTRACT(MONTH FROM v.date)::int AS month_num,
              COALESCE(SUM(CASE WHEN vl.debit > 0 THEN cca.amount_paise ELSE -cca.amount_paise END), 0)::bigint AS net_paise
            FROM cost_centre_allocation cca
            JOIN voucher_line vl ON vl.id = cca.voucher_line_id
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group ag ON ag.id = a.account_group_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND v.status = 'posted'
              AND v.date >= ${win.priorStartDate}::date
              AND v.date <= ${win.priorEndDate}::date
              AND cca.cost_centre_id = ${input.dimensionId}::uuid
              AND (ag.nature = 'expense' OR ag.reserved_key = 'purchase_accounts')
              ${input.accountId ? sql`AND vl.account_id = ${input.accountId}::uuid` : sql``}
              ${
                groupScope
                  ? sql`AND a.account_group_id IN (${sql.join(
                      Array.from(groupScope).map((id) => sql`${id}::uuid`),
                      sql`, `,
                    )})`
                  : sql``
              }
            GROUP BY 1
          `)
        : await tx.execute<{
            month_num: number;
            net_paise: string | number;
          }>(sql`
            SELECT
              EXTRACT(MONTH FROM v.date)::int AS month_num,
              COALESCE(SUM(ROUND((vl.debit - vl.credit) * 100))::bigint, 0)::bigint AS net_paise
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group ag ON ag.id = a.account_group_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND v.status = 'posted'
              AND v.date >= ${win.priorStartDate}::date
              AND v.date <= ${win.priorEndDate}::date
              AND vl.profit_centre_id = ${input.dimensionId}::uuid
              AND (ag.nature = 'expense' OR ag.reserved_key = 'purchase_accounts')
              ${input.accountId ? sql`AND vl.account_id = ${input.accountId}::uuid` : sql``}
              ${
                groupScope
                  ? sql`AND a.account_group_id IN (${sql.join(
                      Array.from(groupScope).map((id) => sql`${id}::uuid`),
                      sql`, `,
                    )})`
                  : sql``
              }
            GROUP BY 1
          `);

    const growthFactor = D(1).plus(D(input.growthPercent ?? 0).div(100));
    const monthsPaise = Array<number>(12).fill(0);
    for (const r of rows) {
      const idx = (toInt(r.month_num) - priorStartMonth + 12) % 12;
      const raw = Math.max(0, toInt(r.net_paise));
      monthsPaise[idx] = parseInt(
        formatFixed(D(raw).times(growthFactor), 0),
        10,
      );
    }

    let totalPaise = monthsPaise.reduce((a, b) => a + b, 0);
    if (totalPaise === 0 && annualTotalPaise > 0) {
      // No prior-year history: fall back to even split of target annual amount
      const split = splitAmountPaise(
        annualTotalPaise,
        Array.from({ length: 12 }, (_, i) => ({
          costCentreId: String(i),
          costCentreName: FISCAL_MONTH_LABELS[i] ?? String(i),
          weight: 1,
          sortOrder: i,
        })),
      );
      const fallbackMonths = split.map((s) => s.amountPaise);
      return {
        monthsPaise: fallbackMonths,
        months: fallbackMonths.map((p) => paiseToMoney(p)),
        totalPaise: annualTotalPaise,
        total: paiseToMoney(annualTotalPaise),
        note: `No prior-year postings found (${win.priorStartDate} to ${win.priorEndDate}); applied even split.`,
      };
    }

    if (annualTotalPaise > 0 && totalPaise > 0) {
      const split = splitAmountPaise(
        annualTotalPaise,
        monthsPaise.map((w, i) => ({
          costCentreId: String(i),
          costCentreName: FISCAL_MONTH_LABELS[i] ?? String(i),
          weight: w,
          sortOrder: i,
        })),
      );
      for (let i = 0; i < 12; i++) monthsPaise[i] = split[i]!.amountPaise;
      totalPaise = annualTotalPaise;
    }

    return {
      monthsPaise,
      months: monthsPaise.map((p) => paiseToMoney(p)),
      totalPaise,
      total: paiseToMoney(totalPaise),
      note: `Copied prior-year monthly profile (${win.priorStartDate} to ${win.priorEndDate})${
        input.growthPercent ? ` with ${input.growthPercent}% adjustment` : ""
      }.`,
    };
  });
}

export async function approveBudget(
  scope: ReportScope,
  budgetId: string,
  customClient?: Sql,
): Promise<BudgetDetail> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "budget.approve");
    const rows = await tx.execute<{
      id: string;
      status: string;
      name: string;
    }>(sql`
      SELECT id::text, status, name
      FROM budget
      WHERE company_id = ${scope.companyId}::uuid AND id = ${budgetId}::uuid
      FOR UPDATE
    `);
    const b = rows[0];
    if (!b)
      throw new CpcValidationError("Budget not found.", "BUDGET_NOT_FOUND");
    if (b.status !== "draft") {
      throw new CpcValidationError(
        `Only draft budgets can be approved (current status: ${b.status}).`,
        "INVALID_BUDGET_STATUS",
      );
    }

    await tx.execute(sql`
      UPDATE budget
      SET status = 'approved',
          approved_by = ${scope.userId},
          approved_at = NOW(),
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${budgetId}::uuid
    `);

    await writeCpcAudit(tx, scope, {
      action: "APPROVE_BUDGET",
      entityType: "budget",
      entityId: budgetId,
      changes: {
        name: b.name,
        beforeStatus: b.status,
        afterStatus: "approved",
      },
    });

    return (await getBudgetInTx(tx, scope.companyId, budgetId))!;
  });
}

export async function lockBudget(
  scope: ReportScope,
  budgetId: string,
  customClient?: Sql,
): Promise<BudgetDetail> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "budget.approve");
    const rows = await tx.execute<{
      id: string;
      status: string;
      name: string;
    }>(sql`
      SELECT id::text, status, name
      FROM budget
      WHERE company_id = ${scope.companyId}::uuid AND id = ${budgetId}::uuid
      FOR UPDATE
    `);
    const b = rows[0];
    if (!b)
      throw new CpcValidationError("Budget not found.", "BUDGET_NOT_FOUND");
    if (b.status !== "approved") {
      throw new CpcValidationError(
        `Only approved budgets can be locked (current status: ${b.status}).`,
        "INVALID_BUDGET_STATUS",
      );
    }

    await tx.execute(sql`
      UPDATE budget
      SET status = 'locked',
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${budgetId}::uuid
    `);

    await writeCpcAudit(tx, scope, {
      action: "LOCK_BUDGET",
      entityType: "budget",
      entityId: budgetId,
      changes: {
        name: b.name,
        beforeStatus: "approved",
        afterStatus: "locked",
      },
    });

    return (await getBudgetInTx(tx, scope.companyId, budgetId))!;
  });
}

export async function createRevisedBudgetVersion(
  scope: ReportScope,
  budgetId: string,
  versionLabel?: string,
  customClient?: Sql,
): Promise<BudgetDetail> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "budget.manage");
    const source = await getBudgetInTx(tx, scope.companyId, budgetId);
    if (!source) {
      throw new CpcValidationError(
        "Source budget not found.",
        "BUDGET_NOT_FOUND",
      );
    }

    const verRows = await tx.execute<{ max_ver: number }>(sql`
      SELECT MAX(version)::int AS max_ver
      FROM budget
      WHERE company_id = ${scope.companyId}::uuid
        AND fiscal_year_name = ${source.fiscalYearName}
        AND dimension = ${source.dimension}
        AND name = ${source.name}
    `);
    const nextVersion = toInt(verRows[0]?.max_ver ?? source.version) + 1;
    const label = versionLabel?.trim() || `Rev ${nextVersion - 1}`;

    const [created] = await tx.execute<{ id: string }>(sql`
      INSERT INTO budget (
        company_id, fiscal_year_name, name, dimension, version, version_label, status, created_by
      ) VALUES (
        ${scope.companyId}::uuid,
        ${source.fiscalYearName},
        ${source.name},
        ${source.dimension},
        ${nextVersion},
        ${label},
        'draft',
        ${scope.userId}
      )
      RETURNING id::text
    `);
    const newId = created!.id;

    await replaceBudgetLinesInTx(
      tx,
      scope,
      newId,
      source.dimension,
      source.lines.map((l) => ({
        dimensionId: l.dimensionId,
        accountId: l.accountId,
        accountGroupId: l.accountGroupId,
        monthsPaise: l.monthsPaise,
        notes: l.notes,
      })),
    );

    await writeCpcAudit(tx, scope, {
      action: "REVISE_BUDGET",
      entityType: "budget",
      entityId: newId,
      changes: {
        sourceBudgetId: budgetId,
        version: nextVersion,
        versionLabel: label,
      },
    });

    return (await getBudgetInTx(tx, scope.companyId, newId))!;
  });
}

async function computeOpenPoCommitmentsInTx(
  tx: Tx,
  companyId: string,
  fyStart: IsoDate,
  fyEnd: IsoDate,
  excludePoId?: string | null,
): Promise<
  Array<{
    poId: string;
    costCentreId: string | null;
    profitCentreId: string | null;
    ccShares: Array<{ costCentreId: string; amountPaise: number }>;
    taxableRemainingPaise: number;
  }>
> {
  const poRows = await tx.execute<{
    po_id: string;
    header_cc_id: string | null;
    header_pc_id: string | null;
    line_cc_id: string | null;
    line_pc_id: string | null;
    allocations_json: unknown;
    ordered_qty: string;
    billed_qty: string;
    tax_amount: string;
    line_total: string;
  }>(sql`
    SELECT
      po.id::text AS po_id,
      po.cost_centre_id::text AS header_cc_id,
      po.profit_centre_id::text AS header_pc_id,
      pol.cost_centre_id::text AS line_cc_id,
      pol.profit_centre_id::text AS line_pc_id,
      pol.allocations_json,
      pol.ordered_qty::text,
      pol.billed_qty::text,
      pol.tax_amount::text,
      pol.line_total::text
    FROM purchase_order_line pol
    JOIN purchase_order po ON po.id = pol.purchase_order_id
    WHERE po.company_id = ${companyId}::uuid
      AND po.status IN ('approved', 'partially_received')
      AND po.po_date >= ${fyStart}::date
      AND po.po_date <= ${fyEnd}::date
      ${excludePoId ? sql`AND po.id <> ${excludePoId}::uuid` : sql``}
  `);

  const out: Array<{
    poId: string;
    costCentreId: string | null;
    profitCentreId: string | null;
    ccShares: Array<{ costCentreId: string; amountPaise: number }>;
    taxableRemainingPaise: number;
  }> = [];

  for (const r of poRows) {
    const ordered = D(r.ordered_qty || "0");
    if (ordered.lte(0)) continue;
    const billed = D(r.billed_qty || "0");
    const remaining = ordered.minus(billed);
    if (remaining.lte(0)) continue;

    const taxableTotal = D(r.line_total || "0").minus(D(r.tax_amount || "0"));
    const remainingTaxable = taxableTotal.times(remaining).div(ordered);
    const paise = moneyToPaise(formatMoney(remainingTaxable));
    if (paise <= 0) continue;

    const ccId = r.line_cc_id ?? r.header_cc_id;
    const pcId = r.line_pc_id ?? r.header_pc_id;

    const ccShares: Array<{ costCentreId: string; amountPaise: number }> = [];
    if (Array.isArray(r.allocations_json) && r.allocations_json.length > 0) {
      const pctItems: Array<{
        costCentreId: string;
        costCentreName: string;
        percent: string | number;
      }> = [];
      for (const raw of r.allocations_json) {
        const obj = raw as {
          costCentreId?: string;
          costCentreName?: string;
          percent?: string | number;
          amount?: string | number;
        };
        if (!obj.costCentreId) continue;
        if (obj.percent !== undefined && parseSafeDecimal(obj.percent).gt(0)) {
          pctItems.push({
            costCentreId: obj.costCentreId,
            costCentreName: obj.costCentreName ?? "",
            percent: obj.percent,
          });
        }
      }
      if (pctItems.length > 0) {
        const split = splitByPercentPaise(paise, pctItems);
        for (const s of split) {
          ccShares.push({
            costCentreId: s.costCentreId,
            amountPaise: s.amountPaise,
          });
        }
      } else {
        const rawWeights: Array<{
          costCentreId: string;
          costCentreName: string;
          weight: number;
        }> = [];
        for (const raw of r.allocations_json) {
          const obj = raw as {
            costCentreId?: string;
            costCentreName?: string;
            amount?: string | number;
          };
          if (!obj.costCentreId) continue;
          rawWeights.push({
            costCentreId: obj.costCentreId,
            costCentreName: obj.costCentreName ?? "",
            weight: Math.max(0, moneyToPaise(obj.amount ?? 0)),
          });
        }
        const totalW = rawWeights.reduce((a, b) => a + b.weight, 0);
        if (totalW > 0) {
          const split = splitAmountPaise(paise, rawWeights);
          for (const s of split) {
            ccShares.push({
              costCentreId: s.costCentreId,
              amountPaise: s.amountPaise,
            });
          }
        }
      }
    }
    if (ccShares.length === 0 && ccId) {
      ccShares.push({ costCentreId: ccId, amountPaise: paise });
    }

    out.push({
      poId: r.po_id,
      costCentreId: ccId,
      profitCentreId: pcId,
      ccShares,
      taxableRemainingPaise: paise,
    });
  }
  return out;
}

export async function getBudgetVsActualReport(
  scope: ReportScope,
  opts?: {
    budgetId?: string;
    fiscalYearName?: string;
    dimension?: BudgetDimension;
    upToMonthIndex?: number;
    includeCommittedPos?: boolean;
  },
  customClient?: Sql,
): Promise<BudgetVsActualReport> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const dim = opts?.dimension ?? "cost_centre";
    const includeCommittedPos = opts?.includeCommittedPos ?? true;
    const todayIso = (scope.period?.to ??
      new Date().toISOString().slice(0, 10)) as IsoDate;
    const fyInfo = fiscalYearInfoForDate(todayIso);
    const targetFyName = opts?.fiscalYearName ?? fyInfo.fiscalYearName;

    let budgetId = opts?.budgetId ?? null;
    if (!budgetId) {
      const candidateRows = await tx.execute<{ id: string }>(sql`
        SELECT id::text
        FROM budget
        WHERE company_id = ${scope.companyId}::uuid
          AND fiscal_year_name = ${targetFyName}
          AND dimension = ${dim}
        ORDER BY
          CASE status WHEN 'locked' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
          version DESC
        LIMIT 1
      `);
      budgetId = candidateRows[0]?.id ?? null;
    }

    const detail = budgetId
      ? await getBudgetInTx(tx, scope.companyId, budgetId)
      : null;
    const actualFyName = detail?.fiscalYearName ?? targetFyName;
    const actualDim = detail?.dimension ?? dim;
    const win = await resolveWindowForFyNameInTx(
      tx,
      scope.companyId,
      actualFyName,
    );

    const upToMonthIndex =
      typeof opts?.upToMonthIndex === "number"
        ? Math.max(0, Math.min(11, opts.upToMonthIndex))
        : fyInfo.monthIndex;

    if (!detail) {
      return {
        budget: null,
        fiscalYearName: actualFyName,
        dimension: actualDim,
        upToMonthIndex,
        includeCommittedPos,
        totalAnnualBudget: "0.00" as Money,
        totalYtdBudget: "0.00" as Money,
        totalActual: "0.00" as Money,
        totalCommitted: "0.00" as Money,
        totalVariance: "0.00" as Money,
        overallUtilizationPercent: "0.0",
        rows: [],
      };
    }

    const access = await getUserAllowedCentreScope(
      tx,
      scope.companyId,
      scope.userId,
      actualDim,
      "view",
    );
    const fyStartMonth = parseInt(win.startDate.slice(5, 7), 10);

    const [agRows, centreRows] = await Promise.all([
      tx.execute<{
        id: string;
        parent_id: string | null;
      }>(sql`
        SELECT id::text, parent_id::text
        FROM account_group
        WHERE company_id = ${scope.companyId}::uuid
      `),
      actualDim === "cost_centre"
        ? tx.execute<{ id: string; parent_id: string | null }>(sql`
            SELECT id::text, parent_id::text
            FROM cost_centre
            WHERE company_id = ${scope.companyId}::uuid
          `)
        : tx.execute<{ id: string; parent_id: string | null }>(sql`
            SELECT id::text, parent_id::text
            FROM profit_centre
            WHERE company_id = ${scope.companyId}::uuid
          `),
    ]);
    const groupTree = agRows.map((r) => ({ id: r.id, parentId: r.parent_id }));
    const centreTree = centreRows.map((r) => ({
      id: r.id,
      parentId: r.parent_id,
    }));

    const postingRows =
      actualDim === "cost_centre"
        ? await tx.execute<{
            centre_id: string;
            account_id: string;
            group_id: string;
            month_num: number;
            net_paise: string | number;
          }>(sql`
            SELECT
              cca.cost_centre_id::text AS centre_id,
              vl.account_id::text AS account_id,
              a.account_group_id::text AS group_id,
              EXTRACT(MONTH FROM v.date)::int AS month_num,
              COALESCE(SUM(CASE WHEN vl.debit > 0 THEN cca.amount_paise ELSE -cca.amount_paise END), 0)::bigint AS net_paise
            FROM cost_centre_allocation cca
            JOIN voucher_line vl ON vl.id = cca.voucher_line_id
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group ag ON ag.id = a.account_group_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND v.status = 'posted'
              AND v.is_cancelled = false
              AND cca.superseded_by IS NULL
              AND v.date >= ${win.startDate}::date
              AND v.date <= ${win.endDate}::date
              AND (ag.nature = 'expense' OR ag.reserved_key = 'purchase_accounts')
            GROUP BY 1, 2, 3, 4
          `)
        : await tx.execute<{
            centre_id: string;
            account_id: string;
            group_id: string;
            month_num: number;
            net_paise: string | number;
          }>(sql`
            SELECT
              vl.profit_centre_id::text AS centre_id,
              vl.account_id::text AS account_id,
              a.account_group_id::text AS group_id,
              EXTRACT(MONTH FROM v.date)::int AS month_num,
              COALESCE(SUM(ROUND((vl.debit - vl.credit) * 100))::bigint, 0)::bigint AS net_paise
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a ON a.id = vl.account_id
            JOIN account_group ag ON ag.id = a.account_group_id
            WHERE v.company_id = ${scope.companyId}::uuid
              AND v.status = 'posted'
              AND v.is_cancelled = false
              AND v.date >= ${win.startDate}::date
              AND v.date <= ${win.endDate}::date
              AND vl.profit_centre_id IS NOT NULL
              AND (ag.nature = 'expense' OR ag.reserved_key = 'purchase_accounts')
            GROUP BY 1, 2, 3, 4
          `);

    const openPos = includeCommittedPos
      ? await computeOpenPoCommitmentsInTx(
          tx,
          scope.companyId,
          win.startDate,
          win.endDate,
        )
      : [];

    let totalAnnualBudgetPaise = 0;
    let totalYtdBudgetPaise = 0;
    let totalActualPaise = 0;
    let totalCommittedPaise = 0;
    const rows: BudgetVsActualLineRow[] = [];

    for (const line of detail.lines) {
      if (access.restricted && !access.allowedIds.has(line.dimensionId)) {
        continue;
      }
      const allowedGroupSet = line.accountGroupId
        ? getDescendantGroupIds(line.accountGroupId, groupTree)
        : null;
      const allowedCentreSet = getDescendantGroupIds(
        line.dimensionId,
        centreTree,
      );

      const monthlyActuals = Array<number>(12).fill(0);
      for (const pr of postingRows) {
        if (!allowedCentreSet.has(pr.centre_id)) continue;
        if (line.accountId && pr.account_id !== line.accountId) continue;
        if (allowedGroupSet && !allowedGroupSet.has(pr.group_id)) continue;
        const mIdx = (toInt(pr.month_num) - fyStartMonth + 12) % 12;
        monthlyActuals[mIdx] =
          (monthlyActuals[mIdx] ?? 0) + toInt(pr.net_paise);
      }

      let committedPaise = 0;
      if (includeCommittedPos && !line.accountId && !line.accountGroupId) {
        for (const po of openPos) {
          if (actualDim === "cost_centre") {
            for (const sh of po.ccShares) {
              if (allowedCentreSet.has(sh.costCentreId)) {
                committedPaise += sh.amountPaise;
              }
            }
          } else if (
            po.profitCentreId &&
            allowedCentreSet.has(po.profitCentreId)
          ) {
            committedPaise += po.taxableRemainingPaise;
          }
        }
      }

      const annualBudgetPaise = line.totalPaise;
      const ytdBudgetPaise = line.monthsPaise
        .slice(0, upToMonthIndex + 1)
        .reduce((a, b) => a + b, 0);
      const actualPaise = monthlyActuals.reduce((a, b) => a + b, 0);
      const totalUtilizedPaise = actualPaise + committedPaise;
      const variancePaise = annualBudgetPaise - totalUtilizedPaise;
      const utilPct =
        annualBudgetPaise > 0
          ? formatFixed(
              D(totalUtilizedPaise).div(annualBudgetPaise).times(100),
              1,
            )
          : "0.0";
      const status: "within" | "warning" | "breached" =
        totalUtilizedPaise > annualBudgetPaise
          ? "breached"
          : D(utilPct).gte(85)
            ? "warning"
            : "within";

      totalAnnualBudgetPaise += annualBudgetPaise;
      totalYtdBudgetPaise += ytdBudgetPaise;
      totalActualPaise += actualPaise;
      totalCommittedPaise += committedPaise;

      rows.push({
        lineId: line.id,
        dimensionId: line.dimensionId,
        dimensionName: line.dimensionName,
        dimensionCode: line.dimensionCode,
        accountId: line.accountId,
        accountName: line.accountName,
        accountGroupId: line.accountGroupId,
        accountGroupName: line.accountGroupName,
        annualBudgetPaise,
        annualBudget: paiseToMoney(annualBudgetPaise),
        ytdBudgetPaise,
        ytdBudget: paiseToMoney(ytdBudgetPaise),
        actualPaise,
        actual: paiseToMoney(actualPaise),
        committedPaise,
        committed: paiseToMoney(committedPaise),
        totalUtilizedPaise,
        totalUtilized: paiseToMoney(totalUtilizedPaise),
        variancePaise,
        variance: paiseToMoney(variancePaise),
        utilizationPercent: utilPct,
        status,
        monthly: line.monthsPaise.map((bPaise, idx) => ({
          monthIndex: idx,
          label: FISCAL_MONTH_LABELS[idx]!,
          budgetPaise: bPaise,
          budget: paiseToMoney(bPaise),
          actualPaise: monthlyActuals[idx] ?? 0,
          actual: paiseToMoney(monthlyActuals[idx] ?? 0),
        })),
      });
    }

    const totalUtil = totalActualPaise + totalCommittedPaise;
    const totalVariancePaise = totalAnnualBudgetPaise - totalUtil;
    const overallPct =
      totalAnnualBudgetPaise > 0
        ? formatFixed(D(totalUtil).div(totalAnnualBudgetPaise).times(100), 1)
        : "0.0";

    return {
      budget: {
        id: detail.id,
        fiscalYearName: detail.fiscalYearName,
        name: detail.name,
        dimension: detail.dimension,
        version: detail.version,
        versionLabel: detail.versionLabel,
        status: detail.status,
        lineCount: detail.lines.length,
        totalPaise: detail.totalPaise,
        total: detail.total,
        updatedAt: detail.updatedAt,
      },
      fiscalYearName: actualFyName,
      dimension: actualDim,
      upToMonthIndex,
      includeCommittedPos,
      totalAnnualBudget: paiseToMoney(totalAnnualBudgetPaise),
      totalYtdBudget: paiseToMoney(totalYtdBudgetPaise),
      totalActual: paiseToMoney(totalActualPaise),
      totalCommitted: paiseToMoney(totalCommittedPaise),
      totalVariance: paiseToMoney(totalVariancePaise),
      overallUtilizationPercent: overallPct,
      rows,
    };
  });
}

function resolveMode(
  raw: string | null | undefined,
  fallback: BudgetControlMode,
): BudgetControlMode {
  if (raw && (BUDGET_CONTROL_MODES as readonly string[]).includes(raw)) {
    return raw as BudgetControlMode;
  }
  return fallback;
}

/**
 * Evaluates and enforces budget control inside an active DB transaction before
 * posting a voucher or committing a Purchase Order.
 * Uses pg_advisory_xact_lock per (companyId, centreId) so concurrent postings
 * against the same budget centre cannot race past the threshold.
 */
export async function evaluateBudgetControlInTx(
  tx: Tx,
  scope: ReportScope,
  opts: {
    postingDate: IsoDate;
    sourceType: "voucher" | "purchase_order";
    sourceRef?: string;
    entries: BudgetControlEntry[];
    budgetOverrideReason?: string | null;
    excludePoId?: string | null;
  },
): Promise<BudgetControlEvalResult> {
  const settings = await getCpcSettingsInTx(tx, scope.companyId);
  if (!settings.effectiveEnabled) {
    return { warnings: [], details: [] };
  }

  // Filter incoming entries to expense / purchase nature (or PO lines where accountId may be null)
  const accountIds = Array.from(
    new Set(
      opts.entries
        .map((e) => e.accountId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const accountInfoMap = new Map<
    string,
    { groupId: string; isExpense: boolean }
  >();
  if (accountIds.length > 0) {
    const accRows = await tx.execute<{
      id: string;
      group_id: string;
      nature: string | null;
      reserved_key: string | null;
    }>(sql`
      SELECT a.id::text, a.account_group_id::text AS group_id, ag.nature, ag.reserved_key
      FROM account a
      JOIN account_group ag ON ag.id = a.account_group_id
      WHERE a.company_id = ${scope.companyId}::uuid
        AND a.id IN (${sql.join(
          accountIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    for (const r of accRows) {
      accountInfoMap.set(r.id, {
        groupId: r.group_id,
        isExpense:
          r.nature === "expense" || r.reserved_key === "purchase_accounts",
      });
    }
  }

  const candidateCcIds = new Set<string>();
  const candidatePcIds = new Set<string>();
  const normalizedEntries: BudgetControlEntry[] = [];

  for (const e of opts.entries) {
    if (e.amountPaise <= 0) continue;
    if (e.accountId) {
      const info = accountInfoMap.get(e.accountId);
      if (!info?.isExpense) continue;
    } else if (opts.sourceType !== "purchase_order") {
      continue;
    }
    normalizedEntries.push(e);
    for (const alloc of e.costCentreAllocations ?? []) {
      if (alloc.costCentreId && alloc.amountPaise > 0) {
        candidateCcIds.add(alloc.costCentreId);
      }
    }
    if (e.profitCentreId) candidatePcIds.add(e.profitCentreId);
  }

  if (candidateCcIds.size === 0 && candidatePcIds.size === 0) {
    return { warnings: [], details: [] };
  }

  const companyMode = settings.budgetControlMode ?? "off";
  const caps = await getCpcSchemaCapsInTx(tx);
  const tierRows = caps.companyCpcSettings
    ? await tx.execute<{
        cpc_tier: string;
        cpc_budget_warn_pct: string;
      }>(sql`
        SELECT COALESCE(cpc_tier, 'essentials') AS cpc_tier,
               COALESCE(cpc_budget_warn_pct, 80.00)::text AS cpc_budget_warn_pct
        FROM company
        WHERE id = ${scope.companyId}::uuid
        LIMIT 1
      `)
    : [];
  const earlyWarnEnabled =
    tierRows[0]?.cpc_tier === "controller" ||
    tierRows[0]?.cpc_tier === "enterprise";
  const warnThresholdPct = D(tierRows[0]?.cpc_budget_warn_pct ?? "80");
  const centreMeta = new Map<
    string,
    { dimension: BudgetDimension; name: string; mode: BudgetControlMode }
  >();

  if (candidateCcIds.size > 0) {
    const ccRows = await tx.execute<{
      id: string;
      name: string;
      budget_control_mode: string | null;
    }>(sql`
      SELECT id::text, name, budget_control_mode
      FROM cost_centre
      WHERE company_id = ${scope.companyId}::uuid
        AND id IN (${sql.join(
          Array.from(candidateCcIds).map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    for (const r of ccRows) {
      const eff = resolveMode(r.budget_control_mode, companyMode);
      if (eff !== "off") {
        centreMeta.set(`cost_centre:${r.id}`, {
          dimension: "cost_centre",
          name: r.name,
          mode: eff,
        });
      }
    }
  }

  if (candidatePcIds.size > 0) {
    const pcRows = await tx.execute<{
      id: string;
      name: string;
      is_system: boolean;
      budget_control_mode: string | null;
    }>(sql`
      SELECT id::text, name, is_system, budget_control_mode
      FROM profit_centre
      WHERE company_id = ${scope.companyId}::uuid
        AND id IN (${sql.join(
          Array.from(candidatePcIds).map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
    for (const r of pcRows) {
      if (r.is_system) continue;
      const eff = resolveMode(r.budget_control_mode, companyMode);
      if (eff !== "off") {
        centreMeta.set(`profit_centre:${r.id}`, {
          dimension: "profit_centre",
          name: r.name,
          mode: eff,
        });
      }
    }
  }

  if (centreMeta.size === 0) {
    return { warnings: [], details: [] };
  }

  // Deterministically sort all controlled centre IDs before taking xact locks (prevents deadlocks)
  const sortedCentreKeys = Array.from(centreMeta.keys()).sort();
  for (const key of sortedCentreKeys) {
    const centreId = key.split(":")[1]!;
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${scope.companyId}), hashtext(${centreId}))`,
    );
  }

  const fyWin = await resolveFiscalYearWindowInTx(
    tx,
    scope.companyId,
    opts.postingDate,
  );

  // Load approved/locked budgets in this FY for controlled centres (latest version per budget name)
  const controlledCentreIds = sortedCentreKeys.map((k) => k.split(":")[1]!);
  const budgetRows = await tx.execute<{
    budget_id: string;
    budget_name: string;
    dimension: string;
    version: number;
    line_id: string;
    dimension_id: string;
    account_id: string | null;
    account_group_id: string | null;
    total_paise: string | number;
  }>(sql`
    WITH ranked AS (
      SELECT id, name, dimension, version,
        ROW_NUMBER() OVER (PARTITION BY dimension, name ORDER BY version DESC) AS rn
      FROM budget
      WHERE company_id = ${scope.companyId}::uuid
        AND fiscal_year_name = ${fyWin.fiscalYearName}
        AND status IN ('approved', 'locked')
    )
    SELECT
      r.id::text AS budget_id,
      r.name AS budget_name,
      r.dimension,
      r.version::int,
      bl.id::text AS line_id,
      bl.dimension_id::text,
      bl.account_id::text,
      bl.account_group_id::text,
      bl.total_paise::bigint
    FROM ranked r
    JOIN budget_line bl ON bl.budget_id = r.id AND bl.company_id = ${scope.companyId}::uuid
    WHERE r.rn = 1
      AND bl.dimension_id IN (${sql.join(
        controlledCentreIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
  `);

  if (budgetRows.length === 0) {
    return { warnings: [], details: [] };
  }

  const agRows = await tx.execute<{ id: string; parent_id: string | null }>(sql`
    SELECT id::text, parent_id::text
    FROM account_group
    WHERE company_id = ${scope.companyId}::uuid
  `);
  const groupTree = agRows.map((r) => ({ id: r.id, parentId: r.parent_id }));

  // Load current posted actuals and open PO commitments under the lock
  const ccIdsActive = budgetRows
    .filter((b) => b.dimension === "cost_centre")
    .map((b) => b.dimension_id);
  const pcIdsActive = budgetRows
    .filter((b) => b.dimension === "profit_centre")
    .map((b) => b.dimension_id);

  const ccActualRows =
    ccIdsActive.length > 0
      ? await tx.execute<{
          centre_id: string;
          account_id: string;
          group_id: string;
          net_paise: string | number;
        }>(sql`
          SELECT
            cca.cost_centre_id::text AS centre_id,
            vl.account_id::text AS account_id,
            a.account_group_id::text AS group_id,
            COALESCE(SUM(CASE WHEN vl.debit > 0 THEN cca.amount_paise ELSE -cca.amount_paise END), 0)::bigint AS net_paise
          FROM cost_centre_allocation cca
          JOIN voucher_line vl ON vl.id = cca.voucher_line_id
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND cca.superseded_by IS NULL
            AND v.date >= ${fyWin.startDate}::date
            AND v.date <= ${fyWin.endDate}::date
            AND (ag.nature = 'expense' OR ag.reserved_key = 'purchase_accounts')
            AND cca.cost_centre_id IN (${sql.join(
              Array.from(new Set(ccIdsActive)).map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
          GROUP BY 1, 2, 3
        `)
      : [];

  const pcActualRows =
    pcIdsActive.length > 0
      ? await tx.execute<{
          centre_id: string;
          account_id: string;
          group_id: string;
          net_paise: string | number;
        }>(sql`
          SELECT
            vl.profit_centre_id::text AS centre_id,
            vl.account_id::text AS account_id,
            a.account_group_id::text AS group_id,
            COALESCE(SUM(ROUND((vl.debit - vl.credit) * 100))::bigint, 0)::bigint AS net_paise
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND v.date >= ${fyWin.startDate}::date
            AND v.date <= ${fyWin.endDate}::date
            AND (ag.nature = 'expense' OR ag.reserved_key = 'purchase_accounts')
            AND vl.profit_centre_id IN (${sql.join(
              Array.from(new Set(pcIdsActive)).map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
          GROUP BY 1, 2, 3
        `)
      : [];

  const openPos = await computeOpenPoCommitmentsInTx(
    tx,
    scope.companyId,
    fyWin.startDate,
    fyWin.endDate,
    opts.excludePoId,
  );

  // Group budget lines by (dimension, dimension_id, scopeKey) summing limits if multiple approved budgets exist
  const aggregatedChecks = new Map<
    string,
    {
      dimension: BudgetDimension;
      centreId: string;
      accountId: string | null;
      accountGroupId: string | null;
      budgetPaise: number;
    }
  >();

  for (const b of budgetRows) {
    const scopeKey = `${b.dimension}:${b.dimension_id}:${b.account_id ?? "*"}:${b.account_group_id ?? "*"}`;
    const cur = aggregatedChecks.get(scopeKey);
    const addPaise = toInt(b.total_paise);
    if (cur) {
      cur.budgetPaise += addPaise;
    } else {
      aggregatedChecks.set(scopeKey, {
        dimension: b.dimension as BudgetDimension,
        centreId: b.dimension_id,
        accountId: b.account_id,
        accountGroupId: b.account_group_id,
        budgetPaise: addPaise,
      });
    }
  }

  const warnings: string[] = [];
  const details: BudgetControlWarning[] = [];

  for (const chk of aggregatedChecks.values()) {
    const meta = centreMeta.get(`${chk.dimension}:${chk.centreId}`);
    if (!meta || meta.mode === "off") continue;

    const groupScope = chk.accountGroupId
      ? getDescendantGroupIds(chk.accountGroupId, groupTree)
      : null;

    let incomingPaise = 0;
    for (const e of normalizedEntries) {
      const accInfo = e.accountId ? accountInfoMap.get(e.accountId) : null;
      if (chk.accountId && e.accountId !== chk.accountId) continue;
      if (groupScope && (!accInfo || !groupScope.has(accInfo.groupId)))
        continue;

      if (chk.dimension === "cost_centre") {
        for (const a of e.costCentreAllocations ?? []) {
          if (a.costCentreId === chk.centreId) {
            incomingPaise += a.amountPaise;
          }
        }
      } else if (e.profitCentreId === chk.centreId) {
        incomingPaise += e.amountPaise;
      }
    }

    if (incomingPaise <= 0) continue;

    const actualRows =
      chk.dimension === "cost_centre" ? ccActualRows : pcActualRows;
    let actualBeforePaise = 0;
    for (const ar of actualRows) {
      if (ar.centre_id !== chk.centreId) continue;
      if (chk.accountId && ar.account_id !== chk.accountId) continue;
      if (groupScope && !groupScope.has(ar.group_id)) continue;
      actualBeforePaise += toInt(ar.net_paise);
    }

    if (!chk.accountId && !chk.accountGroupId) {
      for (const po of openPos) {
        if (chk.dimension === "cost_centre") {
          for (const sh of po.ccShares) {
            if (sh.costCentreId === chk.centreId) {
              actualBeforePaise += sh.amountPaise;
            }
          }
        } else if (po.profitCentreId === chk.centreId) {
          actualBeforePaise += po.taxableRemainingPaise;
        }
      }
    }

    const projectedPaise = actualBeforePaise + incomingPaise;
    if (projectedPaise <= chk.budgetPaise) {
      // Check early warning threshold (default 80%) when Controller or Enterprise tier is enabled
      if (earlyWarnEnabled && chk.budgetPaise > 0) {
        const utilPct = D(projectedPaise).div(chk.budgetPaise).times(100);
        if (utilPct.gte(warnThresholdPct)) {
          const warnMsg = `Budget threshold (${formatFixed(utilPct, 1)}%) reached for ${meta.name} (${fyWin.fiscalYearName}): Budget ₹${paiseToMoney(chk.budgetPaise)}, Actual + Committed + Current ₹${paiseToMoney(projectedPaise)}.`;
          warnings.push(warnMsg);
          details.push({
            dimension: chk.dimension,
            centreId: chk.centreId,
            centreName: meta.name,
            mode: "warn",
            budgetPaise: chk.budgetPaise,
            actualBeforePaise,
            incomingPaise,
            projectedPaise,
            overagePaise: 0,
            overridden: false,
            message: warnMsg,
          });
        }
      }
      continue;
    }

    const overagePaise = projectedPaise - chk.budgetPaise;
    const baseMsg = `Budget exceeded for ${meta.name} (${fyWin.fiscalYearName}): Budget ₹${paiseToMoney(chk.budgetPaise)}, Actual + Committed ₹${paiseToMoney(actualBeforePaise)}, Current ₹${paiseToMoney(incomingPaise)}, Total ₹${paiseToMoney(projectedPaise)} (over by ₹${paiseToMoney(overagePaise)}).`;

    if (meta.mode === "block") {
      const reason = opts.budgetOverrideReason?.trim();
      if (!reason) {
        throw new CpcValidationError(
          `${baseMsg} Provide an override reason (requires budget.override permission) or revise the budget.`,
          "BUDGET_EXCEEDED",
        );
      }
      await assertCpcPermission(tx, scope, "budget.override");
      await writeCpcAudit(tx, scope, {
        action: "BUDGET_OVERRIDE_POST",
        entityType: chk.dimension,
        entityId: chk.centreId,
        changes: {
          sourceType: opts.sourceType,
          sourceRef: opts.sourceRef ?? null,
          reason,
          budgetPaise: chk.budgetPaise,
          actualBeforePaise,
          incomingPaise,
          projectedPaise,
          overagePaise,
        },
      });
      const warnMsg = `${baseMsg} Override applied: "${reason}".`;
      warnings.push(warnMsg);
      details.push({
        dimension: chk.dimension,
        centreId: chk.centreId,
        centreName: meta.name,
        mode: meta.mode,
        budgetPaise: chk.budgetPaise,
        actualBeforePaise,
        incomingPaise,
        projectedPaise,
        overagePaise,
        overridden: true,
        message: warnMsg,
      });
    } else {
      await writeCpcAudit(tx, scope, {
        action: "BUDGET_WARN_BREACH",
        entityType: chk.dimension,
        entityId: chk.centreId,
        changes: {
          sourceType: opts.sourceType,
          sourceRef: opts.sourceRef ?? null,
          budgetPaise: chk.budgetPaise,
          actualBeforePaise,
          incomingPaise,
          projectedPaise,
          overagePaise,
        },
      });
      await emitNotificationEventInTx(tx, {
        companyId: scope.companyId,
        actorUserId: scope.userId,
        eventType: "budget_threshold_breached",
        category: "budgets_cpc",
        severity: "warning",
        title: `Budget exceeded — ${meta.name}`,
        body: baseMsg,
        link: "/accounting/budgets",
        entityType: chk.dimension,
        entityId: chk.centreId,
        dedupeKey: `budget-breach:${chk.dimension}:${chk.centreId}:${opts.sourceType}:${opts.sourceRef ?? opts.postingDate}:${projectedPaise}`,
        targetMinRole: "accountant",
        broadcastIfNoTargetMatch: true,
      });
      warnings.push(baseMsg);
      await recordCpcTimelineEventInTx(tx, scope, {
        correlationId: `budget:${chk.dimension}:${chk.centreId}:${fyWin.fiscalYearName}`,
        eventType: "BUDGET_THRESHOLD_TRIGGERED",
        causalSeq: CAUSAL_EVENT_SEQ.BUDGET_THRESHOLD_TRIGGERED,
        category: "budget",
        eventDate: opts.postingDate,
        costCentreId: chk.dimension === "cost_centre" ? chk.centreId : null,
        profitCentreId: chk.dimension === "profit_centre" ? chk.centreId : null,
        summary: baseMsg,
        actorType: "system",
      });
      details.push({
        dimension: chk.dimension,
        centreId: chk.centreId,
        centreName: meta.name,
        mode: meta.mode,
        budgetPaise: chk.budgetPaise,
        actualBeforePaise,
        incomingPaise,
        projectedPaise,
        overagePaise,
        overridden: false,
        message: baseMsg,
      });
    }
  }

  return { warnings, details };
}
