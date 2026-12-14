import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatQty,
  parseSafeDecimal,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";

ensureMoneyDecimalConfig();
import type { IsoDate, Money, ReportScope } from "@coridawn/contracts";
import { paiseToMoney, splitAmountPaise } from "./split-rounding";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import { CAUSAL_EVENT_SEQ, recordCpcTimelineEventInTx } from "./timeline";
import {
  assertCpcPermission,
  ensurePrimaryCategoryInTx,
  writeCpcAudit,
  type Tx,
} from "./masters";
import { CpcValidationError } from "./types";

type Sql = ReturnType<typeof createSql>;
function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

const pgClient = createSql();

export interface AllocationCycleReceiverConfig {
  costCentreId: string;
  driverType:
    "fixed_percent" | "equal" | "key_figure" | "direct_cost" | "revenue";
  weight?: string | null;
  keyFigureId?: string | null;
}

export interface StatisticalKeyFigureDto {
  id: string;
  code: string;
  name: string;
  unit: string;
  isActive: boolean;
}

export interface StatisticalKeyValueDto {
  id: string;
  keyFigureId: string;
  keyFigureCode: string;
  keyFigureName: string;
  unit: string;
  costCentreId: string;
  costCentreCode: string;
  costCentreName: string;
  periodMonth: string;
  value: string;
}

export interface AllocationCycleDto {
  id: string;
  name: string;
  version: number;
  senderCostCentreIds: string[];
  senderAccountGroupIds: string[];
  receivers: AllocationCycleReceiverConfig[];
  validFrom: IsoDate | null;
  validTo: IsoDate | null;
  displayAs: "by_original_ledger" | "single_allocated_line";
  schedule: "manual" | "monthly";
  allocationMethod?: "direct" | "step_down";
  targetDimension?: "cost_centre" | "profit_centre";
  isActive: boolean;
}

export interface AllocationPreviewSenderLine {
  costCentreId: string;
  costCentreName: string;
  directCostPaise: number;
  inboundPaise: number;
  alreadyAllocatedPaise: number;
  poolAvailablePaise: number;
  poolAvailable: Money;
}

export interface AllocationPreviewReceiverLine {
  fromCostCentreId: string;
  fromCostCentreName: string;
  toCostCentreId: string;
  toCostCentreName: string;
  driverType: AllocationCycleReceiverConfig["driverType"];
  driverWeight: string;
  sharePercent: string;
  amountPaise: number;
  amount: Money;
  beforeBalance: Money;
  afterBalance: Money;
}

export interface AllocationCyclePreview {
  cycleId: string;
  cycleName: string;
  periodMonth: string;
  effectiveDate: IsoDate;
  totalPoolPaise: number;
  totalPool: Money;
  senders: AllocationPreviewSenderLine[];
  transfers: AllocationPreviewReceiverLine[];
}

export interface AllocationCycleRunDto {
  id: string;
  cycleId: string;
  cycleName: string;
  periodMonth: string;
  status: "previewed" | "posted" | "reversed";
  totalAllocatedPaise: number;
  totalAllocated: Money;
  summaryJson: Record<string, unknown>;
  idempotencyKey: string | null;
  runBy: string;
  reversedBy: string | null;
  reversedAt: string | null;
  reverseReason: string | null;
  createdAt: string;
}

function periodMonthBounds(periodMonth: string): {
  startDate: IsoDate;
  endDate: IsoDate;
} {
  const m = /^(\d{4})-(\d{2})$/.exec(periodMonth.trim());
  if (!m) {
    throw new CpcValidationError(
      `Period month "${periodMonth}" must be in YYYY-MM format.`,
      "INVALID_PERIOD_MONTH",
    );
  }
  const y = parseInt(m[1]!, 10);
  const mo = parseInt(m[2]!, 10);
  if (mo < 1 || mo > 12) {
    throw new CpcValidationError(
      `Invalid month in "${periodMonth}".`,
      "INVALID_PERIOD_MONTH",
    );
  }
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return {
    startDate: `${m[1]}-${m[2]}-01` as IsoDate,
    endDate: `${m[1]}-${m[2]}-${String(lastDay).padStart(2, "0")}` as IsoDate,
  };
}

async function assertPeriodDateUnlockedInTx(
  tx: Tx,
  companyId: string,
  isoDate: IsoDate,
): Promise<void> {
  const rows = await tx.execute<{ locked_upto_date: string }>(sql`
    SELECT locked_upto_date::text
    FROM period_lock
    WHERE company_id = ${companyId}::uuid
    ORDER BY locked_upto_date DESC
    LIMIT 1
  `);
  const locked = rows[0]?.locked_upto_date ?? null;
  if (locked && isoDate <= locked) {
    throw new CpcValidationError(
      `Period on or before ${locked} is locked; unlock before posting or reversing allocation cycles.`,
      "PERIOD_LOCKED",
    );
  }
}

function expandGroupSubtree(
  selectedGroupIds: string[],
  allGroups: Array<{ id: string; parent_id: string | null }>,
): Set<string> | null {
  if (selectedGroupIds.length === 0) return null;
  const set = new Set<string>(selectedGroupIds);
  let changed = true;
  while (changed) {
    changed = false;
    for (const g of allGroups) {
      if (g.parent_id && set.has(g.parent_id) && !set.has(g.id)) {
        set.add(g.id);
        changed = true;
      }
    }
  }
  return set;
}

function assertNoCycleInAllocationGraph(
  candidateSenders: string[],
  candidateReceivers: string[],
  existingCycles: Array<{
    id: string;
    senderCostCentreIds: string[];
    receivers: AllocationCycleReceiverConfig[];
    isActive: boolean;
  }>,
  editingCycleId?: string,
): void {
  const senderSet = new Set(candidateSenders);
  for (const r of candidateReceivers) {
    if (senderSet.has(r)) {
      throw new CpcValidationError(
        "A cost centre cannot be both a sender and a receiver in the same allocation cycle.",
        "CYCLE_CIRCULAR",
      );
    }
  }

  // Build adjacency list across all active cycles
  const adj = new Map<string, Set<string>>();
  const addEdges = (sIds: string[], rIds: string[]) => {
    for (const s of sIds) {
      let targets = adj.get(s);
      if (!targets) {
        targets = new Set<string>();
        adj.set(s, targets);
      }
      for (const r of rIds) {
        targets.add(r);
      }
    }
  };

  for (const cy of existingCycles) {
    if (!cy.isActive || cy.id === editingCycleId) continue;
    addEdges(
      cy.senderCostCentreIds,
      cy.receivers.map((r) => r.costCentreId),
    );
  }
  addEdges(candidateSenders, candidateReceivers);

  // DFS cycle detection across graph
  const state = new Map<string, 1 | 2>(); // 1 = visiting, 2 = visited
  const hasCycle = (node: string): boolean => {
    const st = state.get(node);
    if (st === 1) return true;
    if (st === 2) return false;
    state.set(node, 1);
    for (const next of adj.get(node) ?? []) {
      if (hasCycle(next)) return true;
    }
    state.set(node, 2);
    return false;
  };

  for (const node of adj.keys()) {
    if (!state.has(node) && hasCycle(node)) {
      throw new CpcValidationError(
        "Circular allocation chain detected across active allocation cycles.",
        "CYCLE_CIRCULAR",
      );
    }
  }
}

export async function listStatisticalKeyFigures(
  scope: ReportScope,
  customClient?: Sql,
): Promise<StatisticalKeyFigureDto[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      code: string;
      name: string;
      unit: string;
      is_active: boolean;
    }>(sql`
      SELECT id::text, code, name, unit, is_active
      FROM statistical_key_figure
      WHERE company_id = ${scope.companyId}::uuid
      ORDER BY name ASC
    `);
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      isActive: Boolean(r.is_active),
    }));
  });
}

export async function createStatisticalKeyFigure(
  scope: ReportScope,
  input: { code: string; name: string; unit: string },
  customClient?: Sql,
): Promise<StatisticalKeyFigureDto> {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  const unit = input.unit.trim();
  if (!code || !name || !unit) {
    throw new CpcValidationError(
      "Code, name, and unit are required for a statistical key figure.",
      "INVALID_SKF",
    );
  }

  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");

    const dup = await tx.execute<{ id: string }>(sql`
      SELECT id::text
      FROM statistical_key_figure
      WHERE company_id = ${scope.companyId}::uuid AND code = ${code}
      LIMIT 1
    `);
    if (dup[0]) {
      throw new CpcValidationError(
        `A statistical key figure with code "${code}" already exists.`,
        "DUPLICATE_SKF_CODE",
      );
    }

    const [created] = await tx.execute<{
      id: string;
      code: string;
      name: string;
      unit: string;
      is_active: boolean;
    }>(sql`
      INSERT INTO statistical_key_figure (company_id, code, name, unit, is_active)
      VALUES (${scope.companyId}::uuid, ${code}, ${name}, ${unit}, true)
      RETURNING id::text, code, name, unit, is_active
    `);

    await writeCpcAudit(tx, scope, {
      action: "CREATE_SKF",
      entityType: "statistical_key_figure",
      entityId: created!.id,
      changes: { code, name, unit },
    });

    return {
      id: created!.id,
      code: created!.code,
      name: created!.name,
      unit: created!.unit,
      isActive: Boolean(created!.is_active),
    };
  });
}

export async function listStatisticalKeyValues(
  scope: ReportScope,
  opts?: { periodMonth?: string; keyFigureId?: string },
  customClient?: Sql,
): Promise<StatisticalKeyValueDto[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const conds = [sql`v.company_id = ${scope.companyId}::uuid`];
    if (opts?.periodMonth) {
      periodMonthBounds(opts.periodMonth);
      conds.push(sql`v.period_month = ${opts.periodMonth}`);
    }
    if (opts?.keyFigureId) {
      conds.push(sql`v.key_figure_id = ${opts.keyFigureId}::uuid`);
    }
    const whereSql = sql.join(conds, sql` AND `);

    const rows = await tx.execute<{
      id: string;
      key_figure_id: string;
      skf_code: string;
      skf_name: string;
      unit: string;
      cost_centre_id: string;
      cc_code: string;
      cc_name: string;
      period_month: string;
      value: string;
    }>(sql`
      SELECT
        v.id::text,
        v.key_figure_id::text,
        k.code AS skf_code,
        k.name AS skf_name,
        k.unit,
        v.cost_centre_id::text,
        cc.code AS cc_code,
        cc.name AS cc_name,
        v.period_month,
        v.value::text
      FROM statistical_key_value v
      JOIN statistical_key_figure k ON k.id = v.key_figure_id AND k.company_id = v.company_id
      JOIN cost_centre cc ON cc.id = v.cost_centre_id AND cc.company_id = v.company_id
      WHERE ${whereSql}
      ORDER BY v.period_month DESC, k.name ASC, cc.name ASC
    `);

    return rows.map((r) => ({
      id: r.id,
      keyFigureId: r.key_figure_id,
      keyFigureCode: r.skf_code,
      keyFigureName: r.skf_name,
      unit: r.unit,
      costCentreId: r.cost_centre_id,
      costCentreCode: r.cc_code,
      costCentreName: r.cc_name,
      periodMonth: r.period_month,
      value: formatQty(r.value || "0"),
    }));
  });
}

export async function upsertStatisticalKeyValues(
  scope: ReportScope,
  entries: Array<{
    keyFigureId: string;
    costCentreId: string;
    periodMonth: string;
    value: string | number;
  }>,
  customClient?: Sql,
): Promise<{ saved: number }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");

    let saved = 0;
    for (const item of entries) {
      periodMonthBounds(item.periodMonth);
      const valDec = D(item.value);
      if (!valDec.isFinite() || valDec.lt(0)) {
        throw new CpcValidationError(
          "Statistical key figure values must be non-negative numbers.",
          "INVALID_SKF_VALUE",
        );
      }
      const valStr = formatQty(valDec);
      await tx.execute(sql`
        INSERT INTO statistical_key_value (
          company_id, key_figure_id, cost_centre_id, period_month, value, created_by
        ) VALUES (
          ${scope.companyId}::uuid,
          ${item.keyFigureId}::uuid,
          ${item.costCentreId}::uuid,
          ${item.periodMonth},
          ${valStr}::numeric,
          ${scope.userId}
        )
        ON CONFLICT (company_id, key_figure_id, cost_centre_id, period_month)
        DO UPDATE SET
          value = EXCLUDED.value,
          updated_at = NOW()
      `);
      saved++;
    }

    await writeCpcAudit(tx, scope, {
      action: "UPSERT_SKF_VALUES",
      entityType: "statistical_key_value",
      entityId: entries[0]?.keyFigureId ?? scope.companyId,
      changes: {
        saved,
        periodMonths: Array.from(new Set(entries.map((e) => e.periodMonth))),
      },
    });

    return { saved };
  });
}

export async function carryForwardSkfValues(
  scope: ReportScope,
  fromMonth: string,
  toMonth: string,
  keyFigureId?: string | null,
  customClient?: Sql,
): Promise<{ copied: number }> {
  periodMonthBounds(fromMonth);
  periodMonthBounds(toMonth);
  if (fromMonth === toMonth) {
    throw new CpcValidationError(
      "Source and target period months must be different.",
      "INVALID_PERIOD_MONTH",
    );
  }
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");

    const sourceRows = await tx.execute<{
      key_figure_id: string;
      cost_centre_id: string;
      value: string;
    }>(sql`
      SELECT key_figure_id::text, cost_centre_id::text, value::text
      FROM statistical_key_value
      WHERE company_id = ${scope.companyId}::uuid
        AND period_month = ${fromMonth}
        ${keyFigureId ? sql`AND key_figure_id = ${keyFigureId}::uuid` : sql``}
    `);

    for (const r of sourceRows) {
      await tx.execute(sql`
        INSERT INTO statistical_key_value (
          company_id, key_figure_id, cost_centre_id, period_month, value, created_by
        ) VALUES (
          ${scope.companyId}::uuid,
          ${r.key_figure_id}::uuid,
          ${r.cost_centre_id}::uuid,
          ${toMonth},
          ${r.value}::numeric,
          ${scope.userId}
        )
        ON CONFLICT (company_id, key_figure_id, cost_centre_id, period_month)
        DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `);
    }

    await writeCpcAudit(tx, scope, {
      action: "CARRY_FORWARD_SKF",
      entityType: "statistical_key_value",
      entityId: keyFigureId ?? scope.companyId,
      changes: { fromMonth, toMonth, copied: sourceRows.length },
    });

    return { copied: sourceRows.length };
  });
}

async function listAllocationCyclesInTx(
  tx: Tx,
  companyId: string,
): Promise<AllocationCycleDto[]> {
  const caps = await getCpcSchemaCapsInTx(tx);
  const rows = await tx.execute<{
    id: string;
    name: string;
    version: number;
    sender_cost_centre_ids: string[];
    sender_account_group_ids: string[];
    receivers: AllocationCycleReceiverConfig[];
    valid_from: string | null;
    valid_to: string | null;
    display_as: string;
    schedule: string;
    allocation_method?: string | null;
    target_dimension?: string | null;
    is_active: boolean;
  }>(sql`
    SELECT
      id::text,
      name,
      version::int,
      sender_cost_centre_ids,
      sender_account_group_ids,
      receivers,
      valid_from::text,
      valid_to::text,
      display_as,
      schedule,
      ${caps.cycleMethodCols ? sql`COALESCE(allocation_method, 'direct')` : sql`'direct'`} AS allocation_method,
      ${caps.cycleMethodCols ? sql`COALESCE(target_dimension, 'cost_centre')` : sql`'cost_centre'`} AS target_dimension,
      is_active
    FROM allocation_cycle
    WHERE company_id = ${companyId}::uuid
    ORDER BY name ASC, version DESC
  `);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    version: toInt(r.version),
    senderCostCentreIds: Array.isArray(r.sender_cost_centre_ids)
      ? r.sender_cost_centre_ids
      : [],
    senderAccountGroupIds: Array.isArray(r.sender_account_group_ids)
      ? r.sender_account_group_ids
      : [],
    receivers: Array.isArray(r.receivers) ? r.receivers : [],
    validFrom: r.valid_from as IsoDate | null,
    validTo: r.valid_to as IsoDate | null,
    displayAs:
      r.display_as === "by_original_ledger"
        ? "by_original_ledger"
        : "single_allocated_line",
    schedule: r.schedule === "manual" ? "manual" : "monthly",
    allocationMethod:
      r.allocation_method === "step_down" ? "step_down" : "direct",
    targetDimension:
      r.target_dimension === "profit_centre" ? "profit_centre" : "cost_centre",
    isActive: Boolean(r.is_active),
  }));
}

export async function listAllocationCycles(
  scope: ReportScope,
  customClient?: Sql,
): Promise<AllocationCycleDto[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    listAllocationCyclesInTx(tx, scope.companyId),
  );
}

export async function createAllocationCycle(
  scope: ReportScope,
  input: {
    name: string;
    senderCostCentreIds: string[];
    senderAccountGroupIds?: string[];
    receivers: AllocationCycleReceiverConfig[];
    validFrom?: IsoDate | null;
    validTo?: IsoDate | null;
    displayAs?: "by_original_ledger" | "single_allocated_line";
    schedule?: "manual" | "monthly";
    allocationMethod?: "direct" | "step_down";
    targetDimension?: "cost_centre" | "profit_centre";
  },
  customClient?: Sql,
): Promise<AllocationCycleDto> {
  const name = input.name.trim();
  if (!name) {
    throw new CpcValidationError(
      "Enter an allocation cycle name.",
      "INVALID_CYCLE",
    );
  }
  if (!input.senderCostCentreIds.length) {
    throw new CpcValidationError(
      "Select at least one sender cost centre.",
      "INVALID_CYCLE_SENDER",
    );
  }
  if (!input.receivers.length) {
    throw new CpcValidationError(
      "Select at least one receiver cost centre.",
      "INVALID_CYCLE_RECEIVER",
    );
  }
  if (input.validFrom && input.validTo && input.validFrom > input.validTo) {
    throw new CpcValidationError(
      "Valid-to date cannot be earlier than valid-from date.",
      "INVALID_DATE_RANGE",
    );
  }

  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");

    const existing = await listAllocationCyclesInTx(tx, scope.companyId);
    assertNoCycleInAllocationGraph(
      input.senderCostCentreIds,
      input.receivers.map((r) => r.costCentreId),
      existing,
    );

    const verRows = await tx.execute<{ max_ver: number | null }>(sql`
      SELECT MAX(version)::int AS max_ver
      FROM allocation_cycle
      WHERE company_id = ${scope.companyId}::uuid AND name = ${name}
    `);
    const nextVersion = toInt(verRows[0]?.max_ver) + 1;

    const caps = await getCpcSchemaCapsInTx(tx);
    const [created] = caps.cycleMethodCols
      ? await tx.execute<{ id: string }>(sql`
          INSERT INTO allocation_cycle (
            company_id, name, version, sender_cost_centre_ids, sender_account_group_ids,
            receivers, valid_from, valid_to, display_as, schedule, allocation_method, target_dimension, is_active, created_by
          ) VALUES (
            ${scope.companyId}::uuid,
            ${name},
            ${nextVersion},
            ${JSON.stringify(input.senderCostCentreIds)}::jsonb,
            ${JSON.stringify(input.senderAccountGroupIds ?? [])}::jsonb,
            ${JSON.stringify(input.receivers)}::jsonb,
            ${input.validFrom ? sql`${input.validFrom}::date` : sql`NULL`},
            ${input.validTo ? sql`${input.validTo}::date` : sql`NULL`},
            ${input.displayAs ?? "single_allocated_line"},
            ${input.schedule ?? "monthly"},
            ${input.allocationMethod ?? "direct"},
            ${input.targetDimension ?? "cost_centre"},
            true,
            ${scope.userId}
          )
          RETURNING id::text
        `)
      : await tx.execute<{ id: string }>(sql`
          INSERT INTO allocation_cycle (
            company_id, name, version, sender_cost_centre_ids, sender_account_group_ids,
            receivers, valid_from, valid_to, display_as, schedule, is_active, created_by
          ) VALUES (
            ${scope.companyId}::uuid,
            ${name},
            ${nextVersion},
            ${JSON.stringify(input.senderCostCentreIds)}::jsonb,
            ${JSON.stringify(input.senderAccountGroupIds ?? [])}::jsonb,
            ${JSON.stringify(input.receivers)}::jsonb,
            ${input.validFrom ? sql`${input.validFrom}::date` : sql`NULL`},
            ${input.validTo ? sql`${input.validTo}::date` : sql`NULL`},
            ${input.displayAs ?? "single_allocated_line"},
            ${input.schedule ?? "monthly"},
            true,
            ${scope.userId}
          )
          RETURNING id::text
        `);

    await writeCpcAudit(tx, scope, {
      action: "CREATE_ALLOCATION_CYCLE",
      entityType: "allocation_cycle",
      entityId: created!.id,
      changes: {
        name,
        version: nextVersion,
        senderCount: input.senderCostCentreIds.length,
        receiverCount: input.receivers.length,
      },
    });

    const all = await listAllocationCyclesInTx(tx, scope.companyId);
    return all.find((c) => c.id === created!.id)!;
  });
}

export async function updateAllocationCycle(
  scope: ReportScope,
  cycleId: string,
  input: {
    senderCostCentreIds?: string[];
    senderAccountGroupIds?: string[];
    receivers?: AllocationCycleReceiverConfig[];
    validFrom?: IsoDate | null;
    validTo?: IsoDate | null;
    displayAs?: "by_original_ledger" | "single_allocated_line";
    schedule?: "manual" | "monthly";
    isActive?: boolean;
  },
  customClient?: Sql,
): Promise<AllocationCycleDto> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");

    const all = await listAllocationCyclesInTx(tx, scope.companyId);
    const current = all.find((c) => c.id === cycleId);
    if (!current) {
      throw new CpcValidationError(
        "Allocation cycle not found.",
        "CYCLE_NOT_FOUND",
      );
    }

    const nextSenders =
      input.senderCostCentreIds ?? current.senderCostCentreIds;
    const nextReceivers = input.receivers ?? current.receivers;
    const nextActive = input.isActive ?? current.isActive;
    if (!nextSenders.length || !nextReceivers.length) {
      throw new CpcValidationError(
        "Cycle must retain at least one sender and one receiver.",
        "INVALID_CYCLE",
      );
    }
    if (nextActive) {
      assertNoCycleInAllocationGraph(
        nextSenders,
        nextReceivers.map((r) => r.costCentreId),
        all,
        cycleId,
      );
    }

    const nextGroups =
      input.senderAccountGroupIds ?? current.senderAccountGroupIds;
    const nextValidFrom =
      input.validFrom !== undefined ? input.validFrom : current.validFrom;
    const nextValidTo =
      input.validTo !== undefined ? input.validTo : current.validTo;
    const nextDisplayAs = input.displayAs ?? current.displayAs;
    const nextSchedule = input.schedule ?? current.schedule;

    await tx.execute(sql`
      UPDATE allocation_cycle
      SET sender_cost_centre_ids = ${JSON.stringify(nextSenders)}::jsonb,
          sender_account_group_ids = ${JSON.stringify(nextGroups)}::jsonb,
          receivers = ${JSON.stringify(nextReceivers)}::jsonb,
          valid_from = ${nextValidFrom ? sql`${nextValidFrom}::date` : sql`NULL`},
          valid_to = ${nextValidTo ? sql`${nextValidTo}::date` : sql`NULL`},
          display_as = ${nextDisplayAs},
          schedule = ${nextSchedule},
          is_active = ${nextActive},
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${cycleId}::uuid
    `);

    await writeCpcAudit(tx, scope, {
      action: "UPDATE_ALLOCATION_CYCLE",
      entityType: "allocation_cycle",
      entityId: cycleId,
      changes: { before: current, after: input },
    });

    const refreshed = await listAllocationCyclesInTx(tx, scope.companyId);
    return refreshed.find((c) => c.id === cycleId)!;
  });
}

async function computeAllocationPreviewInTx(
  tx: Tx,
  scope: ReportScope,
  cycleId: string,
  periodMonth: string,
): Promise<AllocationCyclePreview> {
  const { startDate, endDate } = periodMonthBounds(periodMonth);
  const cycles = await listAllocationCyclesInTx(tx, scope.companyId);
  const cycle = cycles.find((c) => c.id === cycleId);
  if (!cycle) {
    throw new CpcValidationError(
      "Allocation cycle not found.",
      "CYCLE_NOT_FOUND",
    );
  }
  if (!cycle.isActive) {
    throw new CpcValidationError(
      `Allocation cycle "${cycle.name}" is inactive.`,
      "CYCLE_INACTIVE",
    );
  }
  if (cycle.validFrom && endDate < cycle.validFrom) {
    throw new CpcValidationError(
      `Cycle "${cycle.name}" is valid from ${cycle.validFrom}.`,
      "CYCLE_OUT_OF_RANGE",
    );
  }
  if (cycle.validTo && startDate > cycle.validTo) {
    throw new CpcValidationError(
      `Cycle "${cycle.name}" expired on ${cycle.validTo}.`,
      "CYCLE_OUT_OF_RANGE",
    );
  }

  const [primaryCat, caps] = await Promise.all([
    ensurePrimaryCategoryInTx(tx, scope.companyId),
    getCpcSchemaCapsInTx(tx),
  ]);
  const primaryCatId = primaryCat.id;

  const ccRows = await tx.execute<{ id: string; name: string }>(sql`
    SELECT id::text, name
    FROM cost_centre
    WHERE company_id = ${scope.companyId}::uuid
  `);
  const ccNameMap = new Map(ccRows.map((c) => [c.id, c.name]));

  const agRows = await tx.execute<{ id: string; parent_id: string | null }>(sql`
    SELECT id::text, parent_id::text
    FROM account_group
    WHERE company_id = ${scope.companyId}::uuid
  `);
  const senderGroupSubtree = expandGroupSubtree(
    cycle.senderAccountGroupIds,
    agRows,
  );

  const involvedIds = Array.from(
    new Set([
      ...cycle.senderCostCentreIds,
      ...cycle.receivers.map((r) => r.costCentreId),
    ]),
  );

  // Direct net cost & revenue on involved centres for periodMonth
  const directRows =
    involvedIds.length > 0
      ? await tx.execute<{
          cost_centre_id: string;
          account_group_id: string;
          nature: string | null;
          reserved_key: string | null;
          net_debit_paise: string | number;
          net_credit_paise: string | number;
        }>(sql`
          SELECT
            cca.cost_centre_id::text,
            a.account_group_id::text,
            ag.nature,
            ag.reserved_key,
            COALESCE(SUM(CASE WHEN vl.debit > 0 THEN cca.amount_paise ELSE -cca.amount_paise END), 0)::bigint AS net_debit_paise,
            COALESCE(SUM(CASE WHEN vl.credit > 0 THEN cca.amount_paise ELSE -cca.amount_paise END), 0)::bigint AS net_credit_paise
          FROM cost_centre_allocation cca
          JOIN voucher_line vl ON vl.id = cca.voucher_line_id
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE cca.company_id = ${scope.companyId}::uuid
            AND cca.cost_category_id = ${primaryCatId}::uuid
            AND cca.superseded_by IS NULL
            ${caps.allocPostingType ? sql`AND COALESCE(cca.posting_type, 'REAL') = 'REAL'` : sql``}
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND v.date >= ${startDate}::date
            AND v.date <= ${endDate}::date
            AND NOT (
              COALESCE(v.voucher_subtype, '') IN ('stock_perpetual_journal', 'stock_perpetual_journal_reversal')
              AND ag.reserved_key = 'purchase_accounts'
            )
            AND NOT (
              ag.reserved_key = 'purchase_accounts'
              AND v.id IN (
                SELECT vj.reference_id
                FROM voucher vj
                WHERE vj.company_id = ${scope.companyId}::uuid
                  AND COALESCE(vj.voucher_subtype, '') IN ('stock_perpetual_journal', 'stock_perpetual_journal_reversal')
                  AND vj.reference_id IS NOT NULL
              )
            )
            AND cca.cost_centre_id IN (${sql.join(
              involvedIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})
          GROUP BY 1, 2, 3, 4
        `)
      : [];

  // Reclassifications already posted in this periodMonth (enables incremental delta runs & step-down chains)
  const reclassRows = await tx.execute<{
    from_cost_centre_id: string;
    to_cost_centre_id: string;
    amount_paise: string | number;
  }>(sql`
    SELECT
      cr.from_cost_centre_id::text,
      cr.to_cost_centre_id::text,
      COALESCE(cr.amount_paise, 0)::bigint AS amount_paise
    FROM cost_reclassification cr
    JOIN allocation_cycle_run acr
      ON acr.id = cr.run_id AND acr.company_id = cr.company_id
    WHERE cr.company_id = ${scope.companyId}::uuid
      AND acr.status = 'posted'
      AND cr.is_reversal = false
      AND cr.period_month = ${periodMonth}
  `);

  const inboundByCc = new Map<string, number>();
  const outboundByCc = new Map<string, number>();
  for (const rc of reclassRows) {
    const amt = toInt(rc.amount_paise);
    outboundByCc.set(
      rc.from_cost_centre_id,
      (outboundByCc.get(rc.from_cost_centre_id) ?? 0) + amt,
    );
    inboundByCc.set(
      rc.to_cost_centre_id,
      (inboundByCc.get(rc.to_cost_centre_id) ?? 0) + amt,
    );
  }

  const senders: AllocationPreviewSenderLine[] = [];
  let totalPoolPaise = 0;

  for (const sId of cycle.senderCostCentreIds) {
    let directCostPaise = 0;
    for (const dr of directRows) {
      if (dr.cost_centre_id !== sId) continue;
      if (dr.nature !== "expense" && dr.reserved_key !== "purchase_accounts") {
        continue;
      }
      if (senderGroupSubtree && !senderGroupSubtree.has(dr.account_group_id)) {
        continue;
      }
      directCostPaise += toInt(dr.net_debit_paise);
    }
    const inboundPaise = senderGroupSubtree ? 0 : (inboundByCc.get(sId) ?? 0);
    const alreadyAllocatedPaise = outboundByCc.get(sId) ?? 0;
    const poolAvailablePaise = Math.max(
      0,
      directCostPaise + inboundPaise - alreadyAllocatedPaise,
    );
    totalPoolPaise += poolAvailablePaise;
    senders.push({
      costCentreId: sId,
      costCentreName: ccNameMap.get(sId) ?? "Cost Centre",
      directCostPaise,
      inboundPaise,
      alreadyAllocatedPaise,
      poolAvailablePaise,
      poolAvailable: paiseToMoney(poolAvailablePaise),
    });
  }

  // Compute receiver weights across driver types
  const skfRows = await tx.execute<{
    key_figure_id: string;
    cost_centre_id: string;
    value: string;
  }>(sql`
    SELECT key_figure_id::text, cost_centre_id::text, value::text
    FROM statistical_key_value
    WHERE company_id = ${scope.companyId}::uuid
      AND period_month = ${periodMonth}
  `);
  const skfMap = new Map<string, Decimal>();
  for (const r of skfRows) {
    skfMap.set(
      `${r.key_figure_id}:${r.cost_centre_id}`,
      parseSafeDecimal(r.value),
    );
  }

  const receiverBeforeCostMap = new Map<string, number>();
  const receiverRevenueMap = new Map<string, number>();
  for (const dr of directRows) {
    if (dr.nature === "expense" || dr.reserved_key === "purchase_accounts") {
      receiverBeforeCostMap.set(
        dr.cost_centre_id,
        (receiverBeforeCostMap.get(dr.cost_centre_id) ?? 0) +
          toInt(dr.net_debit_paise),
      );
    } else if (dr.nature === "income") {
      receiverRevenueMap.set(
        dr.cost_centre_id,
        (receiverRevenueMap.get(dr.cost_centre_id) ?? 0) +
          toInt(dr.net_credit_paise),
      );
    }
  }
  for (const rcId of cycle.receivers.map((r) => r.costCentreId)) {
    const netBefore =
      (receiverBeforeCostMap.get(rcId) ?? 0) +
      (inboundByCc.get(rcId) ?? 0) -
      (outboundByCc.get(rcId) ?? 0);
    receiverBeforeCostMap.set(rcId, netBefore);
  }

  const receiverWeights = cycle.receivers.map((r) => {
    let w = D(0);
    if (r.driverType === "equal") {
      w = D(1);
    } else if (r.driverType === "fixed_percent") {
      w = Decimal.max(0, parseSafeDecimal(r.weight ?? "0"));
    } else if (r.driverType === "key_figure") {
      w = r.keyFigureId
        ? Decimal.max(
            0,
            skfMap.get(`${r.keyFigureId}:${r.costCentreId}`) ?? D(0),
          )
        : D(0);
    } else if (r.driverType === "direct_cost") {
      w = Decimal.max(0, D(receiverBeforeCostMap.get(r.costCentreId) ?? 0));
    } else if (r.driverType === "revenue") {
      w = Decimal.max(0, D(receiverRevenueMap.get(r.costCentreId) ?? 0));
    }
    return {
      config: r,
      name: ccNameMap.get(r.costCentreId) ?? "Cost Centre",
      weight: w,
    };
  });

  const weightSum = receiverWeights.reduce(
    (acc, w) => acc.plus(w.weight),
    D(0),
  );
  if (totalPoolPaise > 0 && weightSum.lte(0)) {
    throw new CpcValidationError(
      `Cannot allocate cycle "${cycle.name}" for ${periodMonth}: total receiver driver weight is zero.`,
      "ZERO_ALLOCATION_DRIVER",
    );
  }

  const runningBeforeByReceiver = new Map(receiverBeforeCostMap);
  const transfers: AllocationPreviewReceiverLine[] = [];
  const isStepDown = cycle.allocationMethod === "step_down";
  const senderById = new Map(senders.map((s) => [s.costCentreId, s]));
  const processedSenders = new Set<string>();

  for (const s of senders) {
    processedSenders.add(s.costCentreId);
    if (s.poolAvailablePaise <= 0 || weightSum.lte(0)) continue;

    // In step-down mode, exclude already-processed upstream senders from receiving back-allocations
    const eligibleWeights = isStepDown
      ? receiverWeights.filter(
          (rw) =>
            rw.config.costCentreId !== s.costCentreId &&
            !processedSenders.has(rw.config.costCentreId),
        )
      : receiverWeights;
    const activeWeights =
      eligibleWeights.length > 0 ? eligibleWeights : receiverWeights;
    const activeSum = activeWeights.reduce(
      (acc, w) => acc.plus(w.weight),
      D(0),
    );
    if (activeSum.lte(0)) continue;

    const split = splitAmountPaise(
      s.poolAvailablePaise,
      activeWeights.map((rw, idx) => ({
        costCentreId: rw.config.costCentreId,
        costCentreName: rw.name,
        weight: rw.weight.toString(),
        sortOrder: idx,
      })),
    );
    for (let i = 0; i < split.length; i++) {
      const sh = split[i]!;
      if (sh.amountPaise === 0) continue;
      const rw = activeWeights[i]!;
      const beforePaise = runningBeforeByReceiver.get(sh.costCentreId) ?? 0;
      const afterPaise = beforePaise + sh.amountPaise;
      runningBeforeByReceiver.set(sh.costCentreId, afterPaise);

      // In step-down mode, if receiver is a downstream sender, cascade into its available pool
      if (isStepDown) {
        const downstreamSender = senderById.get(sh.costCentreId);
        if (downstreamSender && !processedSenders.has(sh.costCentreId)) {
          downstreamSender.inboundPaise += sh.amountPaise;
          downstreamSender.poolAvailablePaise += sh.amountPaise;
          downstreamSender.poolAvailable = paiseToMoney(
            downstreamSender.poolAvailablePaise,
          );
        }
      }

      transfers.push({
        fromCostCentreId: s.costCentreId,
        fromCostCentreName: s.costCentreName,
        toCostCentreId: sh.costCentreId,
        toCostCentreName: sh.costCentreName,
        driverType: rw.config.driverType,
        driverWeight: rw.weight.toString(),
        sharePercent: sh.sharePercent,
        amountPaise: sh.amountPaise,
        amount: sh.amount,
        beforeBalance: paiseToMoney(beforePaise),
        afterBalance: paiseToMoney(afterPaise),
      });
    }
  }

  return {
    cycleId: cycle.id,
    cycleName: cycle.name,
    periodMonth,
    effectiveDate: endDate,
    totalPoolPaise,
    totalPool: paiseToMoney(totalPoolPaise),
    senders,
    transfers,
  };
}

export async function previewAllocationCycle(
  scope: ReportScope,
  cycleId: string,
  periodMonth: string,
  customClient?: Sql,
): Promise<AllocationCyclePreview> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    computeAllocationPreviewInTx(tx, scope, cycleId, periodMonth),
  );
}

async function getCycleRunByIdInTx(
  tx: Tx,
  companyId: string,
  runId: string,
): Promise<AllocationCycleRunDto | null> {
  const rows = await tx.execute<{
    id: string;
    cycle_id: string;
    cycle_name: string;
    period_month: string;
    status: string;
    total_allocated_paise: string | number;
    summary_json: Record<string, unknown>;
    idempotency_key: string | null;
    run_by: string;
    reversed_by: string | null;
    reversed_at: string | null;
    reverse_reason: string | null;
    created_at: string;
  }>(sql`
    SELECT
      acr.id::text,
      acr.cycle_id::text,
      ac.name AS cycle_name,
      acr.period_month,
      acr.status,
      acr.total_allocated_paise::bigint,
      acr.summary_json,
      acr.idempotency_key,
      acr.run_by,
      acr.reversed_by,
      acr.reversed_at::text,
      acr.reverse_reason,
      acr.created_at::text
    FROM allocation_cycle_run acr
    JOIN allocation_cycle ac ON ac.id = acr.cycle_id AND ac.company_id = acr.company_id
    WHERE acr.company_id = ${companyId}::uuid AND acr.id = ${runId}::uuid
    LIMIT 1
  `);
  const r = rows[0];
  if (!r) return null;
  const totalPaise = toInt(r.total_allocated_paise);
  return {
    id: r.id,
    cycleId: r.cycle_id,
    cycleName: r.cycle_name,
    periodMonth: r.period_month,
    status: r.status as AllocationCycleRunDto["status"],
    totalAllocatedPaise: totalPaise,
    totalAllocated: paiseToMoney(totalPaise),
    summaryJson: (r.summary_json ?? {}) as Record<string, unknown>,
    idempotencyKey: r.idempotency_key,
    runBy: r.run_by,
    reversedBy: r.reversed_by,
    reversedAt: r.reversed_at,
    reverseReason: r.reverse_reason,
    createdAt: r.created_at,
  };
}

export async function runAllocationCycle(
  scope: ReportScope,
  input: {
    cycleId: string;
    periodMonth: string;
    idempotencyKey?: string | null;
  },
  customClient?: Sql,
): Promise<AllocationCycleRunDto> {
  const { endDate } = periodMonthBounds(input.periodMonth);
  const idemKey = input.idempotencyKey?.trim() || null;

  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");

    // Serialize allocation runs for (companyId, periodMonth) via advisory lock
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${scope.companyId}), hashtext(${input.periodMonth}))`,
    );

    if (idemKey) {
      const existing = await tx.execute<{ id: string }>(sql`
        SELECT id::text
        FROM allocation_cycle_run
        WHERE company_id = ${scope.companyId}::uuid
          AND idempotency_key = ${idemKey}
        LIMIT 1
      `);
      if (existing[0]) {
        return (await getCycleRunByIdInTx(
          tx,
          scope.companyId,
          existing[0].id,
        ))!;
      }
    }

    await assertPeriodDateUnlockedInTx(tx, scope.companyId, endDate);

    const preview = await computeAllocationPreviewInTx(
      tx,
      scope,
      input.cycleId,
      input.periodMonth,
    );
    if (preview.transfers.length === 0 || preview.totalPoolPaise <= 0) {
      throw new CpcValidationError(
        `Nothing available to allocate in "${preview.cycleName}" for ${input.periodMonth}.`,
        "EMPTY_ALLOCATION_POOL",
      );
    }

    const cycleList = await listAllocationCyclesInTx(tx, scope.companyId);
    const cycle = cycleList.find((c) => c.id === input.cycleId)!;
    const defaultSourceGroupId =
      cycle.senderAccountGroupIds.length === 1
        ? cycle.senderAccountGroupIds[0]!
        : null;

    const totalAllocatedPaise = preview.transfers.reduce(
      (s, t) => s + t.amountPaise,
      0,
    );

    const summary = {
      cycleName: preview.cycleName,
      senders: preview.senders,
      transfers: preview.transfers,
    };

    const [createdRun] = await tx.execute<{ id: string }>(sql`
      INSERT INTO allocation_cycle_run (
        company_id, cycle_id, period_month, status, total_allocated_paise,
        summary_json, idempotency_key, run_by
      ) VALUES (
        ${scope.companyId}::uuid,
        ${input.cycleId}::uuid,
        ${input.periodMonth},
        'posted',
        ${totalAllocatedPaise},
        ${JSON.stringify(summary)}::jsonb,
        ${idemKey},
        ${scope.userId}
      )
      RETURNING id::text
    `);
    const runId = createdRun!.id;

    // Insert management accounting reclassifications ONLY — GL voucher_line is NEVER mutated
    for (const tr of preview.transfers) {
      await tx.execute(sql`
        INSERT INTO cost_reclassification (
          company_id, run_id, from_cost_centre_id, to_cost_centre_id,
          source_account_group_id, amount_paise, period_month, effective_date, is_reversal
        ) VALUES (
          ${scope.companyId}::uuid,
          ${runId}::uuid,
          ${tr.fromCostCentreId}::uuid,
          ${tr.toCostCentreId}::uuid,
          ${defaultSourceGroupId ? sql`${defaultSourceGroupId}::uuid` : sql`NULL`},
          ${tr.amountPaise},
          ${input.periodMonth},
          ${endDate}::date,
          false
        )
      `);
    }

    await writeCpcAudit(tx, scope, {
      action: "RUN_ALLOCATION_CYCLE",
      entityType: "allocation_cycle_run",
      entityId: runId,
      changes: {
        cycleId: input.cycleId,
        cycleName: preview.cycleName,
        periodMonth: input.periodMonth,
        totalAllocated: paiseToMoney(totalAllocatedPaise),
        transferCount: preview.transfers.length,
        idempotencyKey: idemKey,
      },
    });

    await recordCpcTimelineEventInTx(tx, scope, {
      correlationId: `alloc-run:${runId}`,
      eventType: "ALLOCATION_CYCLE_EXECUTED",
      causalSeq: CAUSAL_EVENT_SEQ.ALLOCATION_CYCLE_EXECUTED,
      category: "allocation",
      eventDate: endDate,
      costCentreId: preview.transfers[0]?.toCostCentreId ?? null,
      summary: `Allocation cycle "${preview.cycleName}" posted for ${input.periodMonth} (₹${paiseToMoney(totalAllocatedPaise)} across ${preview.transfers.length} transfer(s))`,
      pnlImpactStatus: "INCLUDED_ALLOCATION",
      entityRefs: {
        cycleName: preview.cycleName,
        periodMonth: input.periodMonth,
      },
      actorType: "user",
    });

    return (await getCycleRunByIdInTx(tx, scope.companyId, runId))!;
  });
}

export async function listAllocationCycleRuns(
  scope: ReportScope,
  opts?: { periodMonth?: string; cycleId?: string },
  customClient?: Sql,
): Promise<AllocationCycleRunDto[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const conds = [sql`acr.company_id = ${scope.companyId}::uuid`];
    if (opts?.periodMonth) {
      conds.push(sql`acr.period_month = ${opts.periodMonth}`);
    }
    if (opts?.cycleId) {
      conds.push(sql`acr.cycle_id = ${opts.cycleId}::uuid`);
    }
    const whereSql = sql.join(conds, sql` AND `);

    const rows = await tx.execute<{
      id: string;
      cycle_id: string;
      cycle_name: string;
      period_month: string;
      status: string;
      total_allocated_paise: string | number;
      summary_json: Record<string, unknown>;
      idempotency_key: string | null;
      run_by: string;
      reversed_by: string | null;
      reversed_at: string | null;
      reverse_reason: string | null;
      created_at: string;
    }>(sql`
      SELECT
        acr.id::text,
        acr.cycle_id::text,
        ac.name AS cycle_name,
        acr.period_month,
        acr.status,
        acr.total_allocated_paise::bigint,
        acr.summary_json,
        acr.idempotency_key,
        acr.run_by,
        acr.reversed_by,
        acr.reversed_at::text,
        acr.reverse_reason,
        acr.created_at::text
      FROM allocation_cycle_run acr
      JOIN allocation_cycle ac ON ac.id = acr.cycle_id AND ac.company_id = acr.company_id
      WHERE ${whereSql}
      ORDER BY acr.created_at DESC
    `);

    return rows.map((r) => {
      const totalPaise = toInt(r.total_allocated_paise);
      return {
        id: r.id,
        cycleId: r.cycle_id,
        cycleName: r.cycle_name,
        periodMonth: r.period_month,
        status: r.status as AllocationCycleRunDto["status"],
        totalAllocatedPaise: totalPaise,
        totalAllocated: paiseToMoney(totalPaise),
        summaryJson: (r.summary_json ?? {}) as Record<string, unknown>,
        idempotencyKey: r.idempotency_key,
        runBy: r.run_by,
        reversedBy: r.reversed_by,
        reversedAt: r.reversed_at,
        reverseReason: r.reverse_reason,
        createdAt: r.created_at,
      };
    });
  });
}

export async function reverseAllocationCycleRun(
  scope: ReportScope,
  runId: string,
  reason: string,
  customClient?: Sql,
): Promise<AllocationCycleRunDto> {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new CpcValidationError(
      "Enter a reason before reversing an allocation cycle run.",
      "MISSING_REVERSE_REASON",
    );
  }

  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "allocation.run");

    const runRows = await tx.execute<{
      id: string;
      status: string;
      period_month: string;
      total_allocated_paise: string | number;
    }>(sql`
      SELECT id::text, status, period_month, total_allocated_paise::bigint
      FROM allocation_cycle_run
      WHERE company_id = ${scope.companyId}::uuid AND id = ${runId}::uuid
      FOR UPDATE
    `);
    const run = runRows[0];
    if (!run) {
      throw new CpcValidationError(
        "Allocation run not found.",
        "RUN_NOT_FOUND",
      );
    }
    if (run.status === "reversed") {
      throw new CpcValidationError(
        "This allocation run has already been reversed.",
        "ALREADY_REVERSED",
      );
    }

    const { endDate } = periodMonthBounds(run.period_month);
    await assertPeriodDateUnlockedInTx(tx, scope.companyId, endDate);

    // Insert offsetting audit rows marked is_reversal = true + flip run status to 'reversed'
    const origRows = await tx.execute<{
      from_cost_centre_id: string;
      to_cost_centre_id: string;
      source_account_group_id: string | null;
      amount_paise: string | number;
      period_month: string;
      effective_date: string;
    }>(sql`
      SELECT
        from_cost_centre_id::text,
        to_cost_centre_id::text,
        source_account_group_id::text,
        amount_paise::bigint,
        period_month,
        effective_date::text
      FROM cost_reclassification
      WHERE company_id = ${scope.companyId}::uuid
        AND run_id = ${runId}::uuid
        AND is_reversal = false
    `);

    for (const orig of origRows) {
      await tx.execute(sql`
        INSERT INTO cost_reclassification (
          company_id, run_id, from_cost_centre_id, to_cost_centre_id,
          source_account_group_id, amount_paise, period_month, effective_date, is_reversal
        ) VALUES (
          ${scope.companyId}::uuid,
          ${runId}::uuid,
          ${orig.to_cost_centre_id}::uuid,
          ${orig.from_cost_centre_id}::uuid,
          ${orig.source_account_group_id ? sql`${orig.source_account_group_id}::uuid` : sql`NULL`},
          ${toInt(orig.amount_paise)},
          ${orig.period_month},
          ${orig.effective_date}::date,
          true
        )
      `);
    }

    await tx.execute(sql`
      UPDATE allocation_cycle_run
      SET status = 'reversed',
          reversed_by = ${scope.userId},
          reversed_at = NOW(),
          reverse_reason = ${cleanReason}
      WHERE company_id = ${scope.companyId}::uuid AND id = ${runId}::uuid
    `);

    await writeCpcAudit(tx, scope, {
      action: "REVERSE_ALLOCATION_CYCLE_RUN",
      entityType: "allocation_cycle_run",
      entityId: runId,
      changes: {
        periodMonth: run.period_month,
        totalReversed: paiseToMoney(toInt(run.total_allocated_paise)),
        reason: cleanReason,
      },
    });

    await recordCpcTimelineEventInTx(tx, scope, {
      correlationId: `alloc-run:${runId}`,
      eventType: "ALLOCATION_CYCLE_REVERSED",
      causalSeq: CAUSAL_EVENT_SEQ.ALLOCATION_CYCLE_REVERSED,
      category: "allocation",
      eventDate: endDate,
      costCentreId: origRows[0]?.to_cost_centre_id ?? null,
      summary: `Reversed allocation run for ${run.period_month} (₹${paiseToMoney(toInt(run.total_allocated_paise))}) — ${cleanReason}`,
      pnlImpactStatus: "INCLUDED_ALLOCATION",
      entityRefs: {
        periodMonth: run.period_month,
      },
      actorType: "user",
    });

    return (await getCycleRunByIdInTx(tx, scope.companyId, runId))!;
  });
}
