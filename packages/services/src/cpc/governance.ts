import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { isCentreSelectableOnDate } from "./derivation";
import {
  formatEntityDisplayLabel,
  formatUuidSafeErrorText,
  resolveCpcEntityLabelsInTx,
  stripOrResolveUuidsForDisplay,
} from "./display-resolver";
import { assertCpcPermission } from "./masters";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import { CAUSAL_EVENT_SEQ, recordCpcTimelineEventInTx } from "./timeline";
import { CpcValidationError } from "./types";

type Sql = ReturnType<typeof createSql>;
const pgClient = createSql();

export const LIFECYCLE_STATES = [
  "DRAFT",
  "ACTIVE",
  "LOCKED",
  "RETIRED",
] as const;
export type LifecycleState = (typeof LIFECYCLE_STATES)[number];

export interface GranularLockMatrix {
  lifecycleState: LifecycleState;
  lockActualPrimaryCosts: boolean;
  lockActualSecondaryAllocations: boolean;
  lockActualRevenues: boolean;
  lockPlanBudgets: boolean;
  lockPoCommitments: boolean;
}

export interface CentreLockCheckContext {
  postingDate: string;
  postingKind:
    | "primary_cost"
    | "revenue"
    | "secondary_allocation"
    | "budget"
    | "po_commitment"
    | "reversal_or_settlement";
}

/**
 * Enforces lifecycle state, validity window (`valid_from`..`valid_to`),
 * and granular lock flags independently.
 */
export function assertCentrePostingAllowed(
  centre: {
    name: string;
    status: string;
    validFrom: string | null;
    validTo: string | null;
    isSystem?: boolean;
    lifecycleState?: string | null;
    lockActualPrimaryCosts?: boolean;
    lockActualSecondaryAllocations?: boolean;
    lockActualRevenues?: boolean;
    lockPlanBudgets?: boolean;
    lockPoCommitments?: boolean;
  },
  ctx: CentreLockCheckContext,
): void {
  if (centre.isSystem) return;

  const state = (centre.lifecycleState ?? "ACTIVE").toUpperCase();
  if (state === "DRAFT") {
    throw new CpcValidationError(
      `${centre.name} is in DRAFT state and cannot accept postings yet.`,
      "CENTRE_DRAFT",
    );
  }
  if (state === "RETIRED" && ctx.postingKind !== "reversal_or_settlement") {
    throw new CpcValidationError(
      `${centre.name} is RETIRED; only reversals or settlements are permitted.`,
      "CENTRE_RETIRED",
    );
  }
  if (state === "LOCKED" && ctx.postingKind !== "reversal_or_settlement") {
    throw new CpcValidationError(
      `${centre.name} is LOCKED for new postings; reversals and settlements remain allowed.`,
      "CENTRE_LOCKED",
    );
  }

  const sel = isCentreSelectableOnDate(
    {
      status: centre.status,
      validFrom: centre.validFrom,
      validTo: centre.validTo,
      isSystem: centre.isSystem,
    },
    ctx.postingDate,
  );
  if (!sel.selectable) {
    throw new CpcValidationError(
      `${centre.name}: ${sel.reason ?? "Outside validity window."}`,
      "CENTRE_VALIDITY_EXPIRED",
    );
  }

  // Granular lock checks (reversals & credit-note settlements always bypass primary locks)
  if (ctx.postingKind === "primary_cost" && centre.lockActualPrimaryCosts) {
    throw new CpcValidationError(
      `${centre.name} has Actual Primary Costs locked.`,
      "LOCK_PRIMARY_COSTS",
    );
  }
  if (ctx.postingKind === "revenue" && centre.lockActualRevenues) {
    throw new CpcValidationError(
      `${centre.name} has Actual Revenues locked.`,
      "LOCK_REVENUES",
    );
  }
  if (
    ctx.postingKind === "secondary_allocation" &&
    centre.lockActualSecondaryAllocations
  ) {
    throw new CpcValidationError(
      `${centre.name} has Secondary Allocations locked.`,
      "LOCK_SECONDARY_ALLOCATIONS",
    );
  }
  if (ctx.postingKind === "budget" && centre.lockPlanBudgets) {
    throw new CpcValidationError(
      `${centre.name} has Plan/Budgets locked.`,
      "LOCK_PLAN_BUDGETS",
    );
  }
  if (ctx.postingKind === "po_commitment" && centre.lockPoCommitments) {
    throw new CpcValidationError(
      `${centre.name} has PO Commitments locked.`,
      "LOCK_PO_COMMITMENTS",
    );
  }
}

export async function updateCentreGovernance(
  scope: ReportScope,
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
  input: {
    lifecycleState?: LifecycleState;
    lockActualPrimaryCosts?: boolean;
    lockActualSecondaryAllocations?: boolean;
    lockActualRevenues?: boolean;
    lockPlanBudgets?: boolean;
    lockPoCommitments?: boolean;
    validFrom?: IsoDate | null;
    validTo?: IsoDate | null;
    parentId?: string | null;
    ownerUserId?: string | null;
    branchScope?: string | null;
    effectiveFromDate?: IsoDate;
    customAttributesJson?: Record<string, string | number | null>;
  },
  customClient?: Sql,
): Promise<{ ok: true }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const caps = await getCpcSchemaCapsInTx(tx);
    if (!caps.costCentreLifecycle) {
      throw new CpcValidationError(
        "Database migration for Lifecycle & Governance controls is pending. Run production migrations first.",
        "CPC_MIGRATION_PENDING",
      );
    }
    const tbl =
      dimension === "cost_centre" ? sql`cost_centre` : sql`profit_centre`;

    const beforeRows = await tx.execute<{
      id: string;
      parent_id: string | null;
      owner_user_id: string | null;
      lifecycle_state: string;
      valid_from: string | null;
      valid_to: string | null;
      lock_actual_primary_costs: boolean;
      lock_actual_secondary_allocations: boolean;
      lock_actual_revenues: boolean;
      lock_plan_budgets: boolean;
      lock_po_commitments: boolean;
      branch_scope: string | null;
    }>(sql`
      SELECT id::text, parent_id::text, owner_user_id, lifecycle_state,
             valid_from::text, valid_to::text,
             lock_actual_primary_costs, lock_actual_secondary_allocations,
             lock_actual_revenues, lock_plan_budgets, lock_po_commitments,
             branch_scope
      FROM ${tbl}
      WHERE company_id = ${scope.companyId}::uuid AND id = ${centreId}::uuid
      LIMIT 1
    `);
    const before = beforeRows[0];
    if (!before) {
      throw new CpcValidationError("Centre not found.", "NOT_FOUND");
    }

    const effDate =
      input.effectiveFromDate ??
      (new Date().toISOString().slice(0, 10) as IsoDate);

    // Record field-level immutable audit log entries
    const logField = async (
      fieldName: string,
      oldVal: unknown,
      newVal: unknown,
    ) => {
      if (newVal === undefined) return;
      const oldStr = oldVal == null ? null : String(oldVal);
      const newStr = newVal == null ? null : String(newVal);
      if (oldStr === newStr) return;
      await tx.execute(sql`
        INSERT INTO cc_pc_master_audit_log (
          company_id, dimension, centre_id, field_name, old_value, new_value,
          effective_date, changed_by
        ) VALUES (
          ${scope.companyId}::uuid, ${dimension}, ${centreId}::uuid,
          ${fieldName}, ${oldStr}, ${newStr}, ${effDate}::date, ${scope.userId}
        )
      `);
    };

    await logField(
      "lifecycle_state",
      before.lifecycle_state,
      input.lifecycleState,
    );
    await logField("parent_id", before.parent_id, input.parentId);
    await logField("owner_user_id", before.owner_user_id, input.ownerUserId);
    await logField("valid_from", before.valid_from, input.validFrom);
    await logField("valid_to", before.valid_to, input.validTo);
    await logField(
      "lock_actual_primary_costs",
      before.lock_actual_primary_costs,
      input.lockActualPrimaryCosts,
    );
    await logField(
      "lock_actual_revenues",
      before.lock_actual_revenues,
      input.lockActualRevenues,
    );
    await logField("branch_scope", before.branch_scope, input.branchScope);

    // Time-sliced master version tracking when hierarchy/manager changes with effectiveFromDate
    if (
      input.parentId !== undefined ||
      input.ownerUserId !== undefined ||
      input.effectiveFromDate
    ) {
      const existingVersions = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM cc_pc_master_version
        WHERE company_id = ${scope.companyId}::uuid
          AND dimension = ${dimension}
          AND centre_id = ${centreId}::uuid
        LIMIT 1
      `);
      if (existingVersions.length === 0) {
        // Seed initial baseline version before effectiveFromDate
        await tx.execute(sql`
          INSERT INTO cc_pc_master_version (
            company_id, dimension, centre_id, effective_from, effective_to,
            parent_id, responsible_person_id, created_by
          ) VALUES (
            ${scope.companyId}::uuid, ${dimension}, ${centreId}::uuid,
            '1900-01-01'::date, (${effDate}::date - interval '1 day')::date,
            ${before.parent_id}::uuid, ${before.owner_user_id}, ${scope.userId}
          )
        `);
      } else {
        await tx.execute(sql`
          UPDATE cc_pc_master_version
          SET effective_to = (${effDate}::date - interval '1 day')::date
          WHERE company_id = ${scope.companyId}::uuid
            AND dimension = ${dimension}
            AND centre_id = ${centreId}::uuid
            AND effective_to IS NULL
            AND effective_from < ${effDate}::date
        `);
      }

      const nextParentId =
        input.parentId !== undefined ? input.parentId : before.parent_id;
      const nextOwner =
        input.ownerUserId !== undefined
          ? input.ownerUserId
          : before.owner_user_id;
      await tx.execute(sql`
        INSERT INTO cc_pc_master_version (
          company_id, dimension, centre_id, effective_from, effective_to,
          parent_id, responsible_person_id, created_by
        ) VALUES (
          ${scope.companyId}::uuid, ${dimension}, ${centreId}::uuid,
          ${effDate}::date, NULL,
          ${nextParentId ?? null}::uuid, ${nextOwner ?? null}, ${scope.userId}
        )
      `);
    }

    await tx.execute(sql`
      UPDATE ${tbl}
      SET
        lifecycle_state = COALESCE(${input.lifecycleState ?? null}, lifecycle_state),
        lock_actual_primary_costs = COALESCE(${input.lockActualPrimaryCosts ?? null}, lock_actual_primary_costs),
        lock_actual_secondary_allocations = COALESCE(${input.lockActualSecondaryAllocations ?? null}, lock_actual_secondary_allocations),
        lock_actual_revenues = COALESCE(${input.lockActualRevenues ?? null}, lock_actual_revenues),
        lock_plan_budgets = COALESCE(${input.lockPlanBudgets ?? null}, lock_plan_budgets),
        lock_po_commitments = COALESCE(${input.lockPoCommitments ?? null}, lock_po_commitments),
        valid_from = CASE WHEN ${input.validFrom !== undefined} THEN ${input.validFrom ?? null}::date ELSE valid_from END,
        valid_to = CASE WHEN ${input.validTo !== undefined} THEN ${input.validTo ?? null}::date ELSE valid_to END,
        parent_id = CASE WHEN ${input.parentId !== undefined} THEN ${input.parentId ?? null}::uuid ELSE parent_id END,
        owner_user_id = CASE WHEN ${input.ownerUserId !== undefined} THEN ${input.ownerUserId ?? null} ELSE owner_user_id END,
        branch_scope = CASE WHEN ${input.branchScope !== undefined} THEN ${input.branchScope ?? null} ELSE branch_scope END,
        custom_attributes_json = CASE WHEN ${input.customAttributesJson !== undefined} THEN ${JSON.stringify(input.customAttributesJson ?? {})}::jsonb ELSE custom_attributes_json END,
        updated_at = now()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${centreId}::uuid
    `);

    const centreLabels = await resolveCpcEntityLabelsInTx(tx, scope.companyId, {
      costCentreIds: dimension === "cost_centre" ? [centreId] : [],
      profitCentreIds: dimension === "profit_centre" ? [centreId] : [],
    });
    const centreDisplay = centreLabels.getLabel(
      centreId,
      dimension === "cost_centre" ? "Cost Centre" : "Profit Centre",
    );
    const govEventType =
      input.lifecycleState !== undefined &&
      input.lifecycleState !== before.lifecycle_state
        ? "LIFECYCLE_CHANGED"
        : input.parentId !== undefined && input.parentId !== before.parent_id
          ? "HIERARCHY_MOVED"
          : input.validFrom !== undefined || input.validTo !== undefined
            ? "VALIDITY_CHANGED"
            : input.lockActualPrimaryCosts !== undefined ||
                input.lockActualSecondaryAllocations !== undefined ||
                input.lockActualRevenues !== undefined ||
                input.lockPlanBudgets !== undefined ||
                input.lockPoCommitments !== undefined
              ? "LOCK_UPDATED"
              : "MASTER_UPDATED";

    await recordCpcTimelineEventInTx(tx, scope, {
      correlationId: `master:${dimension}:${centreId}`,
      eventType: govEventType,
      causalSeq: CAUSAL_EVENT_SEQ[govEventType],
      category: "governance",
      eventDate: effDate,
      costCentreId: dimension === "cost_centre" ? centreId : null,
      profitCentreId: dimension === "profit_centre" ? centreId : null,
      summary: `${centreDisplay} governance updated (${govEventType.toLowerCase().replace(/_/g, " ")})`,
      entityRefs: { centreName: centreDisplay },
      actorType: "user",
    });

    return { ok: true as const };
  });
}

export async function getCentreHierarchyAsOfDate(
  scope: ReportScope,
  dimension: "cost_centre" | "profit_centre",
  asOfDate: IsoDate,
  customClient?: Sql,
): Promise<
  Array<{
    centreId: string;
    parentId: string | null;
    ownerUserId: string | null;
  }>
> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const tbl =
      dimension === "cost_centre" ? sql`cost_centre` : sql`profit_centre`;
    const rows = caps.hasMasterVersionTable
      ? await tx.execute<{
          centre_id: string;
          parent_id: string | null;
          owner_user_id: string | null;
        }>(sql`
          SELECT
            c.id::text AS centre_id,
            COALESCE(v.parent_id, c.parent_id)::text AS parent_id,
            COALESCE(v.responsible_person_id, c.owner_user_id) AS owner_user_id
          FROM ${tbl} c
          LEFT JOIN LATERAL (
            SELECT mv.parent_id, mv.responsible_person_id
            FROM cc_pc_master_version mv
            WHERE mv.company_id = c.company_id
              AND mv.dimension = ${dimension}
              AND mv.centre_id = c.id
              AND mv.effective_from <= ${asOfDate}::date
              AND (mv.effective_to IS NULL OR mv.effective_to >= ${asOfDate}::date)
            ORDER BY mv.effective_from DESC
            LIMIT 1
          ) v ON true
          WHERE c.company_id = ${scope.companyId}::uuid
        `)
      : await tx.execute<{
          centre_id: string;
          parent_id: string | null;
          owner_user_id: string | null;
        }>(sql`
          SELECT
            c.id::text AS centre_id,
            c.parent_id::text AS parent_id,
            c.owner_user_id AS owner_user_id
          FROM ${tbl} c
          WHERE c.company_id = ${scope.companyId}::uuid
        `);
    return rows.map((r) => ({
      centreId: r.centre_id,
      parentId: r.parent_id,
      ownerUserId: r.owner_user_id,
    }));
  });
}

export interface CentreAuditLogEntry {
  id: string;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  old_display_value: string;
  new_display_value: string;
  effective_date: string | null;
  changed_by: string;
  changed_by_name: string;
  changed_at: string;
}

const AUDIT_ENTITY_USER_FIELDS = new Set([
  "owner_user_id",
  "responsible_person_id",
]);

export async function listCentreAuditLog(
  scope: ReportScope,
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
  customClient?: Sql,
): Promise<CentreAuditLogEntry[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    if (!caps.hasMasterAuditLogTable) return [];
    const rows = await tx.execute<{
      id: string;
      field_name: string;
      old_value: string | null;
      new_value: string | null;
      effective_date: string | null;
      changed_by: string;
      changed_at: string;
    }>(sql`
      SELECT id::text, field_name, old_value, new_value,
             effective_date::text, changed_by, changed_at::text
      FROM cc_pc_master_audit_log
      WHERE company_id = ${scope.companyId}::uuid
        AND dimension = ${dimension}
        AND centre_id = ${centreId}::uuid
      ORDER BY changed_at DESC
      LIMIT 100
    `);
    if (rows.length === 0) return [];

    const costCentreIds: string[] = [];
    const profitCentreIds: string[] = [];
    const costCategoryIds: string[] = [];
    const segmentIds: string[] = [];
    const accountIds: string[] = [];
    const accountGroupIds: string[] = [];
    const godownIds: string[] = [];
    const userIds: string[] = [];

    const collectFieldRef = (fieldName: string, val: string | null) => {
      if (!val || !val.trim()) return;
      const trimmed = val.trim();
      if (AUDIT_ENTITY_USER_FIELDS.has(fieldName)) {
        userIds.push(trimmed);
        return;
      }
      switch (fieldName) {
        case "parent_id":
          if (dimension === "cost_centre") costCentreIds.push(trimmed);
          else profitCentreIds.push(trimmed);
          break;
        case "cost_centre_id":
        case "default_cost_centre_id":
          costCentreIds.push(trimmed);
          break;
        case "profit_centre_id":
        case "default_profit_centre_id":
          profitCentreIds.push(trimmed);
          break;
        case "cost_category_id":
        case "category_id":
          costCategoryIds.push(trimmed);
          break;
        case "segment_id":
          segmentIds.push(trimmed);
          break;
        case "ledger_id":
        case "account_id":
          accountIds.push(trimmed);
          break;
        case "account_group_id":
          accountGroupIds.push(trimmed);
          break;
        case "godown_id":
        case "branch_id":
          godownIds.push(trimmed);
          profitCentreIds.push(trimmed);
          break;
        default:
          break;
      }
    };

    for (const r of rows) {
      if (r.changed_by && r.changed_by.trim()) {
        userIds.push(r.changed_by.trim());
      }
      collectFieldRef(r.field_name, r.old_value);
      collectFieldRef(r.field_name, r.new_value);
    }

    const labels = await resolveCpcEntityLabelsInTx(tx, scope.companyId, {
      costCentreIds,
      profitCentreIds,
      costCategoryIds,
      segmentIds,
      accountIds,
      accountGroupIds,
      godownIds,
      userIds,
    });

    const isEntityField = (fieldName: string): boolean =>
      fieldName === "parent_id" ||
      fieldName === "cost_centre_id" ||
      fieldName === "default_cost_centre_id" ||
      fieldName === "profit_centre_id" ||
      fieldName === "default_profit_centre_id" ||
      fieldName === "cost_category_id" ||
      fieldName === "category_id" ||
      fieldName === "segment_id" ||
      fieldName === "ledger_id" ||
      fieldName === "account_id" ||
      fieldName === "account_group_id" ||
      fieldName === "godown_id" ||
      fieldName === "branch_id";

    const resolveAuditVal = (
      fieldName: string,
      rawVal: string | null,
    ): string => {
      if (rawVal == null || rawVal.trim() === "") {
        return "Unassigned";
      }
      const trimmed = rawVal.trim();
      if (AUDIT_ENTITY_USER_FIELDS.has(fieldName)) {
        if (trimmed.toLowerCase() === "system") return "System";
        return labels.users.get(trimmed)?.label ?? "Team member";
      }
      if (isEntityField(fieldName)) {
        return labels.getLabel(trimmed, "Archived record", {
          includeStatus: true,
        });
      }
      return stripOrResolveUuidsForDisplay(
        trimmed,
        labels.all,
        "Archived record",
      );
    };

    return rows.map((r) => {
      const oldDisplayValue = resolveAuditVal(r.field_name, r.old_value);
      const newDisplayValue = resolveAuditVal(r.field_name, r.new_value);
      const rawActor = r.changed_by?.trim() ?? "";
      const changedByName =
        !rawActor || rawActor.toLowerCase() === "system"
          ? "System"
          : (labels.users.get(rawActor)?.label ?? "Team member");
      return {
        id: r.id,
        field_name: r.field_name,
        old_value: oldDisplayValue,
        new_value: newDisplayValue,
        old_display_value: oldDisplayValue,
        new_display_value: newDisplayValue,
        effective_date: r.effective_date,
        changed_by: changedByName,
        changed_by_name: changedByName,
        changed_at: r.changed_at,
      };
    });
  });
}

export interface CentreWhereUsedReport {
  centreId: string;
  dimension: "cost_centre" | "profit_centre";
  canHardDelete: boolean;
  vouchersCount: number;
  openPoCount: number;
  budgetsCount: number;
  stockItemsCount: number;
  ledgersCount: number;
  derivationRulesCount: number;
  childCentresCount: number;
  linkedLedgers: string[];
  linkedStockItems: string[];
  linkedVouchers: Array<{
    voucherNumber: string;
    date: string;
    voucherType: string;
  }>;
  linkedRules: string[];
}

export async function getCentreWhereUsed(
  scope: ReportScope,
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
  customClient?: Sql,
): Promise<CentreWhereUsedReport> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const [
      vRows,
      poRows,
      bRows,
      sRows,
      lRows,
      rRows,
      cRows,
      sampleLedgerRows,
      sampleStockRows,
      sampleVoucherRows,
      sampleRuleRows,
    ] = await Promise.all([
      dimension === "cost_centre"
        ? tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(DISTINCT voucher_id)::int AS cnt FROM cost_centre_allocation
            WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid
          `)
        : tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(DISTINCT voucher_id)::int AS cnt FROM voucher_line
            WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid
          `),
      dimension === "cost_centre"
        ? tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM purchase_order
            WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid
              AND status NOT IN ('cancelled', 'closed', 'fully_billed')
          `)
        : tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM purchase_order
            WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid
              AND status NOT IN ('cancelled', 'closed', 'fully_billed')
          `),
      tx.execute<{ cnt: number }>(sql`
        SELECT COUNT(*)::int AS cnt FROM budget_line
        WHERE company_id = ${scope.companyId}::uuid AND dimension_id = ${centreId}::uuid
      `),
      dimension === "profit_centre"
        ? tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid AND default_profit_centre_id = ${centreId}::uuid
          `)
        : Promise.resolve([{ cnt: 0 }]),
      dimension === "cost_centre"
        ? tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM account
            WHERE company_id = ${scope.companyId}::uuid AND default_cost_centre_id = ${centreId}::uuid
          `)
        : tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM account
            WHERE company_id = ${scope.companyId}::uuid AND default_profit_centre_id = ${centreId}::uuid
          `),
      !caps.hasDerivationRuleTable
        ? Promise.resolve([{ cnt: 0 }])
        : dimension === "cost_centre"
          ? tx.execute<{ cnt: number }>(sql`
              SELECT COUNT(*)::int AS cnt FROM cpc_derivation_rule
              WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid
            `)
          : tx.execute<{ cnt: number }>(sql`
              SELECT COUNT(*)::int AS cnt FROM cpc_derivation_rule
              WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid
            `),
      dimension === "cost_centre"
        ? tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM cost_centre
            WHERE company_id = ${scope.companyId}::uuid AND parent_id = ${centreId}::uuid
          `)
        : tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM profit_centre
            WHERE company_id = ${scope.companyId}::uuid AND parent_id = ${centreId}::uuid
          `),
      dimension === "cost_centre"
        ? tx.execute<{ name: string; code: string | null }>(sql`
            SELECT name, code FROM account
            WHERE company_id = ${scope.companyId}::uuid AND default_cost_centre_id = ${centreId}::uuid
            ORDER BY name ASC
            LIMIT 10
          `)
        : tx.execute<{ name: string; code: string | null }>(sql`
            SELECT name, code FROM account
            WHERE company_id = ${scope.companyId}::uuid AND default_profit_centre_id = ${centreId}::uuid
            ORDER BY name ASC
            LIMIT 10
          `),
      dimension === "profit_centre"
        ? tx.execute<{ name: string; sku: string | null }>(sql`
            SELECT name, sku FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid AND default_profit_centre_id = ${centreId}::uuid
            ORDER BY name ASC
            LIMIT 10
          `)
        : Promise.resolve([] as Array<{ name: string; sku: string | null }>),
      dimension === "cost_centre"
        ? tx.execute<{
            voucher_number: string;
            date: string;
            voucher_type: string;
          }>(sql`
            SELECT v.voucher_number, v.date::text AS date, v.voucher_type
            FROM cost_centre_allocation cca
            JOIN voucher v ON v.id = cca.voucher_id AND v.company_id = cca.company_id
            WHERE cca.company_id = ${scope.companyId}::uuid
              AND cca.cost_centre_id = ${centreId}::uuid
            GROUP BY v.voucher_number, v.date, v.voucher_type
            ORDER BY v.date DESC, v.voucher_number DESC
            LIMIT 10
          `)
        : tx.execute<{
            voucher_number: string;
            date: string;
            voucher_type: string;
          }>(sql`
            SELECT v.voucher_number, v.date::text AS date, v.voucher_type
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
            WHERE vl.company_id = ${scope.companyId}::uuid
              AND vl.profit_centre_id = ${centreId}::uuid
            GROUP BY v.voucher_number, v.date, v.voucher_type
            ORDER BY v.date DESC, v.voucher_number DESC
            LIMIT 10
          `),
      !caps.hasDerivationRuleTable
        ? Promise.resolve([] as Array<{ rule_name: string }>)
        : dimension === "cost_centre"
          ? tx.execute<{ rule_name: string }>(sql`
              SELECT rule_name FROM cpc_derivation_rule
              WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid
              ORDER BY priority ASC, rule_name ASC
              LIMIT 10
            `)
          : tx.execute<{ rule_name: string }>(sql`
              SELECT rule_name FROM cpc_derivation_rule
              WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid
              ORDER BY priority ASC, rule_name ASC
              LIMIT 10
            `),
    ]);

    const vouchersCount = vRows[0]?.cnt ?? 0;
    const openPoCount = poRows[0]?.cnt ?? 0;
    const budgetsCount = bRows[0]?.cnt ?? 0;
    const stockItemsCount = sRows[0]?.cnt ?? 0;
    const ledgersCount = lRows[0]?.cnt ?? 0;
    const derivationRulesCount = rRows[0]?.cnt ?? 0;
    const childCentresCount = cRows[0]?.cnt ?? 0;

    return {
      centreId,
      dimension,
      canHardDelete:
        vouchersCount +
          openPoCount +
          budgetsCount +
          stockItemsCount +
          ledgersCount +
          derivationRulesCount +
          childCentresCount ===
        0,
      vouchersCount,
      openPoCount,
      budgetsCount,
      stockItemsCount,
      ledgersCount,
      derivationRulesCount,
      childCentresCount,
      linkedLedgers: sampleLedgerRows.map((r) =>
        formatUuidSafeErrorText(formatEntityDisplayLabel(r.name, r.code)),
      ),
      linkedStockItems: sampleStockRows.map((r) =>
        formatUuidSafeErrorText(formatEntityDisplayLabel(r.name, r.sku)),
      ),
      linkedVouchers: sampleVoucherRows.map((r) => ({
        voucherNumber: r.voucher_number?.trim() || "Draft",
        date: r.date,
        voucherType: r.voucher_type,
      })),
      linkedRules: sampleRuleRows.map((r) =>
        formatUuidSafeErrorText(r.rule_name),
      ),
    };
  });
}

/**
 * Module 2: Alternative & Attribute-Driven Flexible Hierarchies + Cost Category Rules
 */
export async function createAltHierarchy(
  scope: ReportScope,
  input: {
    dimension: "cost_centre" | "profit_centre";
    name: string;
    hierarchyType: "manual" | "flexible";
    groupByAttribute?: string | null;
    description?: string | null;
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_alt_hierarchy (
        company_id, dimension, name, hierarchy_type, group_by_attribute, description, created_by
      ) VALUES (
        ${scope.companyId}::uuid, ${input.dimension}, ${input.name.trim()},
        ${input.hierarchyType}, ${input.groupByAttribute ?? null},
        ${input.description ?? null}, ${scope.userId}
      )
      RETURNING id::text
    `);
    return { id: row!.id };
  });
}

export async function addAltHierarchyNode(
  scope: ReportScope,
  input: {
    hierarchyId: string;
    parentNodeId?: string | null;
    name: string;
    centreId?: string | null;
    sortOrder?: number;
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cpc_alt_hierarchy_node (
        company_id, hierarchy_id, parent_node_id, name, centre_id, sort_order
      ) VALUES (
        ${scope.companyId}::uuid, ${input.hierarchyId}::uuid,
        ${input.parentNodeId ?? null}::uuid, ${input.name.trim()},
        ${input.centreId ?? null}::uuid, ${input.sortOrder ?? 0}
      )
      RETURNING id::text
    `);
    return { id: row!.id };
  });
}

export async function buildFlexibleHierarchyTree(
  scope: ReportScope,
  dimension: "cost_centre" | "profit_centre",
  groupByAttribute: string,
  customClient?: Sql,
): Promise<
  Array<{
    groupValue: string;
    centres: Array<{ id: string; name: string; code: string | null }>;
  }>
> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const tbl =
      dimension === "cost_centre" ? sql`cost_centre` : sql`profit_centre`;
    const rows = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
      branch_scope: string | null;
      owner_user_id: string | null;
      custom_attributes_json: Record<string, string | number | null>;
    }>(sql`
      SELECT id::text, name, code,
             ${caps.costCentreLifecycle ? sql`branch_scope` : sql`NULL::text`} AS branch_scope,
             owner_user_id,
             ${caps.costCentreLifecycle ? sql`custom_attributes_json` : sql`'{}'::jsonb`} AS custom_attributes_json
      FROM ${tbl}
      WHERE company_id = ${scope.companyId}::uuid
        ${caps.costCentreLifecycle ? sql`AND lifecycle_state <> 'RETIRED'` : sql`AND status <> 'closed'`}
      ORDER BY name ASC
    `);
    const ownerUserIds =
      groupByAttribute === "owner_user_id"
        ? rows
            .map((r) => r.owner_user_id)
            .filter((x): x is string => Boolean(x && x.trim()))
        : [];
    const ownerLabels =
      ownerUserIds.length > 0
        ? await resolveCpcEntityLabelsInTx(tx, scope.companyId, {
            userIds: ownerUserIds,
          })
        : null;

    const groups = new Map<
      string,
      Array<{ id: string; name: string; code: string | null }>
    >();
    for (const r of rows) {
      let key = "Unassigned";
      if (groupByAttribute === "branch_scope" && r.branch_scope) {
        key = r.branch_scope;
      } else if (groupByAttribute === "owner_user_id") {
        key = r.owner_user_id
          ? (ownerLabels?.users.get(r.owner_user_id.trim())?.label ??
            "Unassigned")
          : "Unassigned";
      } else if (
        r.custom_attributes_json &&
        r.custom_attributes_json[groupByAttribute] != null
      ) {
        key = String(r.custom_attributes_json[groupByAttribute]);
      }
      const list = groups.get(key) ?? [];
      list.push({ id: r.id, name: r.name, code: r.code });
      groups.set(key, list);
    }
    return Array.from(groups.entries()).map(([groupValue, centres]) => ({
      groupValue,
      centres,
    }));
  });
}

export async function upsertCostCategoryGroupRule(
  scope: ReportScope,
  input: {
    costCategoryId: string;
    accountGroupId: string;
    validationMode: "required" | "optional" | "disabled";
  },
  customClient?: Sql,
): Promise<{ id: string }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const [row] = await tx.execute<{ id: string }>(sql`
      INSERT INTO cost_category_group_rule (
        company_id, cost_category_id, account_group_id, validation_mode
      ) VALUES (
        ${scope.companyId}::uuid, ${input.costCategoryId}::uuid,
        ${input.accountGroupId}::uuid, ${input.validationMode}
      )
      ON CONFLICT (company_id, cost_category_id, account_group_id)
      DO UPDATE SET validation_mode = EXCLUDED.validation_mode
      RETURNING id::text
    `);
    return { id: row!.id };
  });
}
