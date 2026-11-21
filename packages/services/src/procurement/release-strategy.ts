import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, getActiveClockNow, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { emitNotificationEventInTx } from "../notifications/events";

const pgClient = createSql();

export type ApproverRole = "accountant" | "admin" | "owner";

export interface ReleaseStrategyStep {
  stepOrder: number;
  label: string;
  approverRole: ApproverRole;
}

export interface ReleaseStrategySlab {
  id: string;
  label: string;
  minAmount: string; // inclusive, decimal string
  maxAmount: string | null; // inclusive, null = unlimited
  steps: ReleaseStrategyStep[];
}

export interface PoReleaseStrategyConfig {
  strategyId: string | null;
  versionId: string | null;
  version: number;
  name: string;
  isActive: boolean;
  allowSelfApproval: boolean;
  slabs: ReleaseStrategySlab[];
}

export interface PoApprovalStepRow {
  id: string;
  stepOrder: number;
  stepLabel: string;
  approverRole: ApproverRole;
  status: "pending" | "approved" | "returned" | "cancelled" | "skipped";
  actedBy: string | null;
  actedAt: string | null;
  comment: string | null;
}

export interface PoApprovalEventRow {
  id: string;
  eventType: string;
  stepOrder: number | null;
  actorUserId: string;
  comment: string | null;
  createdAt: string;
}

export interface PoApprovalState {
  poId: string;
  poNumber: string;
  status: string;
  version: number;
  totalAmount: string;
  currentApprovalStep: number;
  strategyVersionId: string | null;
  steps: PoApprovalStepRow[];
  events: PoApprovalEventRow[];
}

/**
 * Default 4-slab PO Release Strategy preset (Indian SME standard):
 * - <= ₹5,000.00: Auto-approved
 * - ₹5,000.01 – ₹25,000.00: Assistant Manager (accountant)
 * - ₹25,000.01 – ₹1,00,000.00: Assistant Manager -> Senior Manager (admin)
 * - > ₹1,00,000.00: Assistant Manager -> Senior Manager -> Managing Director (owner)
 */
export const DEFAULT_PO_RELEASE_SLABS: ReleaseStrategySlab[] = [
  {
    id: "slab-auto",
    label: "Up to ₹5,000 (Auto-approved)",
    minAmount: "0.00",
    maxAmount: "5000.00",
    steps: [],
  },
  {
    id: "slab-l1",
    label: "₹5,000.01 – ₹25,000",
    minAmount: "5000.01",
    maxAmount: "25000.00",
    steps: [
      {
        stepOrder: 1,
        label: "Assistant Manager",
        approverRole: "accountant",
      },
    ],
  },
  {
    id: "slab-l2",
    label: "₹25,000.01 – ₹1,00,000",
    minAmount: "25000.01",
    maxAmount: "100000.00",
    steps: [
      {
        stepOrder: 1,
        label: "Assistant Manager",
        approverRole: "accountant",
      },
      {
        stepOrder: 2,
        label: "Senior Manager",
        approverRole: "admin",
      },
    ],
  },
  {
    id: "slab-l3",
    label: "Above ₹1,00,000",
    minAmount: "100000.01",
    maxAmount: null,
    steps: [
      {
        stepOrder: 1,
        label: "Assistant Manager",
        approverRole: "accountant",
      },
      {
        stepOrder: 2,
        label: "Senior Manager",
        approverRole: "admin",
      },
      {
        stepOrder: 3,
        label: "Managing Director",
        approverRole: "owner",
      },
    ],
  },
];

const ROLE_RANK: Record<string, number> = {
  viewer: 0,
  staff: 1,
  accountant: 2,
  admin: 3,
  owner: 4,
};

export function roleSatisfiesApprover(
  userRole: string,
  requiredRole: ApproverRole,
): boolean {
  return (ROLE_RANK[userRole] ?? 0) >= (ROLE_RANK[requiredRole] ?? 99);
}

/**
 * Pure decimal-safe slab evaluator.
 * Matches the first slab where `minAmount <= totalAmount <= maxAmount` (or maxAmount is null).
 */
export function resolveReleaseRoute(input: {
  totalAmount: string;
  slabs: ReadonlyArray<ReleaseStrategySlab>;
}): {
  matchedSlab: ReleaseStrategySlab | null;
  steps: ReleaseStrategyStep[];
  autoApproved: boolean;
} {
  const amt = new Decimal((input.totalAmount ?? "").trim() || "0");
  const sorted = [...input.slabs].sort((a, b) =>
    new Decimal(a.minAmount).comparedTo(new Decimal(b.minAmount)),
  );
  for (const slab of sorted) {
    const min = new Decimal(slab.minAmount);
    const max = slab.maxAmount !== null ? new Decimal(slab.maxAmount) : null;
    if (amt.gte(min) && (max === null || amt.lte(max))) {
      const steps = [...slab.steps].sort((a, b) => a.stepOrder - b.stepOrder);
      return {
        matchedSlab: slab,
        steps,
        autoApproved: steps.length === 0,
      };
    }
  }
  return { matchedSlab: null, steps: [], autoApproved: true };
}

export async function getPoReleaseStrategy(
  scope: ReportScope,
): Promise<PoReleaseStrategyConfig> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      strategy_id: string;
      version_id: string;
      version: number;
      name: string;
      is_active: boolean;
      allow_self_approval: boolean;
      slabs_json: ReleaseStrategySlab[];
    }>(sql`
      SELECT s.id::text AS strategy_id,
             v.id::text AS version_id,
             v.version,
             s.name,
             s.is_active,
             v.allow_self_approval,
             v.slabs_json
      FROM po_release_strategy s
      JOIN po_release_strategy_version v
        ON v.strategy_id = s.id AND v.version = s.active_version
      WHERE s.company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);

    const row = rows[0];
    if (!row) {
      return {
        strategyId: null,
        versionId: null,
        version: 0,
        name: "Default PO Release Strategy",
        isActive: false,
        allowSelfApproval: false,
        slabs: DEFAULT_PO_RELEASE_SLABS,
      };
    }
    return {
      strategyId: row.strategy_id,
      versionId: row.version_id,
      version: row.version,
      name: row.name,
      isActive: row.is_active,
      allowSelfApproval: row.allow_self_approval,
      slabs: Array.isArray(row.slabs_json)
        ? row.slabs_json
        : DEFAULT_PO_RELEASE_SLABS,
    };
  });
}

export async function savePoReleaseStrategy(
  scope: ReportScope,
  input: {
    name?: string;
    isActive: boolean;
    allowSelfApproval: boolean;
    slabs: ReleaseStrategySlab[];
  },
): Promise<PoReleaseStrategyConfig> {
  if (!input.slabs.length) {
    throw new Error("Configure at least one approval slab.");
  }
  // Validate slabs are valid non-negative decimals
  for (const s of input.slabs) {
    const min = new Decimal(s.minAmount);
    if (min.isNegative()) throw new Error("Slab minimum cannot be negative.");
    if (s.maxAmount !== null && new Decimal(s.maxAmount).lt(min)) {
      throw new Error(`Slab "${s.label}" maximum must be >= minimum.`);
    }
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const existing = await tx.execute<{ id: string; active_version: number }>(
      sql`
        SELECT id::text, active_version
        FROM po_release_strategy
        WHERE company_id = ${scope.companyId}::uuid
        FOR UPDATE
      `,
    );

    const strategyName = input.name?.trim() || "Default PO Release Strategy";
    let strategyId: string;
    let nextVersion: number;

    if (existing[0]) {
      strategyId = existing[0].id;
      nextVersion = existing[0].active_version + 1;
      await tx.execute(sql`
        UPDATE po_release_strategy
        SET name = ${strategyName},
            is_active = ${input.isActive},
            allow_self_approval = ${input.allowSelfApproval},
            active_version = ${nextVersion},
            updated_at = NOW()
        WHERE id = ${strategyId}::uuid
      `);
    } else {
      nextVersion = 1;
      const inserted = await tx.execute<{ id: string }>(sql`
        INSERT INTO po_release_strategy (
          company_id, name, is_active, allow_self_approval, active_version, created_by
        )
        VALUES (
          ${scope.companyId}::uuid, ${strategyName}, ${input.isActive},
          ${input.allowSelfApproval}, 1, ${scope.userId}
        )
        RETURNING id::text
      `);
      strategyId = inserted[0]!.id;
    }

    const verRows = await tx.execute<{ id: string }>(sql`
      INSERT INTO po_release_strategy_version (
        company_id, strategy_id, version, slabs_json, allow_self_approval, created_by
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${strategyId}::uuid,
        ${nextVersion},
        ${JSON.stringify(input.slabs)}::jsonb,
        ${input.allowSelfApproval},
        ${scope.userId}
      )
      RETURNING id::text
    `);

    return {
      strategyId,
      versionId: verRows[0]!.id,
      version: nextVersion,
      name: strategyName,
      isActive: input.isActive,
      allowSelfApproval: input.allowSelfApproval,
      slabs: input.slabs,
    };
  });
}

export async function submitPoForApproval(
  scope: ReportScope,
  poId: string,
): Promise<PoApprovalState> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const poRows = await tx.execute<{
      id: string;
      po_number: string;
      status: string;
      total_amount: string;
      version: number;
    }>(sql`
      SELECT id::text, po_number, status, total_amount::text, version
      FROM purchase_order
      WHERE company_id = ${scope.companyId}::uuid AND id = ${poId}::uuid
      FOR UPDATE
    `);
    const po = poRows[0];
    if (!po) throw new Error("Purchase order not found.");
    if (po.status !== "draft" && po.status !== "returned") {
      throw new Error(
        `Purchase order ${po.po_number} cannot be submitted from status "${po.status}".`,
      );
    }

    const stratRows = await tx.execute<{
      version_id: string;
      is_active: boolean;
      allow_self_approval: boolean;
      slabs_json: ReleaseStrategySlab[];
    }>(sql`
      SELECT v.id::text AS version_id, s.is_active, v.allow_self_approval, v.slabs_json
      FROM po_release_strategy s
      JOIN po_release_strategy_version v
        ON v.strategy_id = s.id AND v.version = s.active_version
      WHERE s.company_id = ${scope.companyId}::uuid
      LIMIT 1
    `);

    const activeStrategy = stratRows[0]?.is_active ? stratRows[0] : null;
    const route = activeStrategy
      ? resolveReleaseRoute({
          totalAmount: po.total_amount,
          slabs: activeStrategy.slabs_json,
        })
      : { matchedSlab: null, steps: [], autoApproved: true };

    // Clear any prior returned approval steps on resubmit
    await tx.execute(sql`
      DELETE FROM purchase_order_approval
      WHERE company_id = ${scope.companyId}::uuid AND purchase_order_id = ${poId}::uuid
    `);

    const nextStatus = route.autoApproved ? "approved" : "pending_approval";
    const firstStep = route.steps[0]?.stepOrder ?? 0;

    const nowIso = getActiveClockNow().toISOString();
    await tx.execute(sql`
      UPDATE purchase_order
      SET status = ${nextStatus},
          approval_required = ${!route.autoApproved},
          release_strategy_version_id = ${activeStrategy ? sql`${activeStrategy.version_id}::uuid` : sql`NULL`},
          current_approval_step = ${route.autoApproved ? 0 : firstStep},
          approved_by = ${route.autoApproved ? scope.userId : null},
          approved_at = ${route.autoApproved ? sql`${nowIso}::timestamptz` : sql`NULL`},
          version = version + 1,
          updated_at = ${nowIso}::timestamptz
      WHERE id = ${poId}::uuid
    `);

    for (const step of route.steps) {
      await tx.execute(sql`
        INSERT INTO purchase_order_approval (
          company_id, purchase_order_id, strategy_version_id,
          step_order, step_label, approver_role, status, created_at
        )
        VALUES (
          ${scope.companyId}::uuid,
          ${poId}::uuid,
          ${activeStrategy ? sql`${activeStrategy.version_id}::uuid` : sql`NULL`},
          ${step.stepOrder},
          ${step.label},
          ${step.approverRole},
          'pending',
          ${nowIso}::timestamptz
        )
      `);
    }

    await tx.execute(sql`
      INSERT INTO purchase_order_approval_event (
        company_id, purchase_order_id, event_type, step_order, actor_user_id, comment, created_at
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${poId}::uuid,
        ${route.autoApproved ? "auto_approved" : "submitted"},
        ${route.autoApproved ? null : firstStep},
        ${scope.userId},
        ${route.autoApproved ? "Auto-approved under release strategy threshold." : `Submitted for ${route.steps.length}-step approval.`},
        ${nowIso}::timestamptz
      )
    `);

    const firstRouteStep = route.steps[0];
    if (!route.autoApproved && firstRouteStep) {
      await emitNotificationEventInTx(tx, {
        companyId: scope.companyId,
        actorUserId: scope.userId,
        eventType: "po_approval_requested",
        category: "approvals",
        severity: "warning",
        title: `Approve PO ${po.po_number} (₹${po.total_amount})`,
        body: `Step ${firstRouteStep.stepOrder} (${firstRouteStep.label}) awaits ${firstRouteStep.approverRole} sign-off.`,
        link: `/purchases/orders/${poId}`,
        entityType: "purchase_order",
        entityId: poId,
        actionType: "po_approval",
        actionPayload: {
          poId,
          poNumber: po.po_number,
          totalAmount: po.total_amount,
          stepOrder: firstRouteStep.stepOrder,
          stepLabel: firstRouteStep.label,
          approverRole: firstRouteStep.approverRole,
          version: po.version + 1,
        },
        dedupeKey: `po-approval:${poId}:v${po.version + 1}:step:${firstRouteStep.stepOrder}`,
        targetMinRole: firstRouteStep.approverRole,
        excludeUserId: activeStrategy?.allow_self_approval
          ? null
          : scope.userId,
        broadcastIfNoTargetMatch: true,
      });
    } else if (route.autoApproved) {
      await emitNotificationEventInTx(tx, {
        companyId: scope.companyId,
        actorUserId: scope.userId,
        eventType: "po_auto_approved",
        category: "approvals",
        severity: "success",
        title: `PO ${po.po_number} auto-approved`,
        body: `Within auto-approval slab (₹${po.total_amount}).`,
        link: `/purchases/orders/${poId}`,
        entityType: "purchase_order",
        entityId: poId,
        dedupeKey: `po-auto-approved:${poId}:v${po.version + 1}`,
        targetUserIds: [scope.userId],
        broadcastIfNoTargetMatch: true,
      });
    }

    return loadApprovalStateInTx(tx, scope.companyId, poId);
  });
}

export async function actOnPoApproval(
  scope: ReportScope,
  poId: string,
  input: {
    action: "approve" | "return" | "cancel";
    comment?: string | null;
    expectedVersion?: number;
  },
): Promise<PoApprovalState> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const poRows = await tx.execute<{
      id: string;
      po_number: string;
      status: string;
      created_by: string;
      version: number;
      current_approval_step: number;
      release_strategy_version_id: string | null;
    }>(sql`
      SELECT id::text, po_number, status, created_by, version,
             current_approval_step, release_strategy_version_id::text
      FROM purchase_order
      WHERE company_id = ${scope.companyId}::uuid AND id = ${poId}::uuid
      FOR UPDATE
    `);
    const po = poRows[0];
    if (!po) throw new Error("Purchase order not found.");

    if (
      input.expectedVersion !== undefined &&
      po.version !== input.expectedVersion
    ) {
      throw new Error(
        `Purchase order ${po.po_number} was modified by another user (expected version ${input.expectedVersion}, found ${po.version}). Refresh and try again.`,
      );
    }

    if (po.status !== "pending_approval") {
      throw new Error(
        `Purchase order ${po.po_number} is not pending approval (current status: ${po.status}).`,
      );
    }

    const memberRows = await tx.execute<{ role: string }>(sql`
      SELECT role FROM membership
      WHERE company_id = ${scope.companyId}::uuid
        AND user_id = ${scope.userId}
        AND is_active = true
      LIMIT 1
    `);
    const userRole = memberRows[0]?.role ?? "viewer";

    // Read pinned strategy version's allow_self_approval
    let allowSelfApproval = false;
    if (po.release_strategy_version_id) {
      const verRows = await tx.execute<{ allow_self_approval: boolean }>(sql`
        SELECT allow_self_approval FROM po_release_strategy_version
        WHERE id = ${po.release_strategy_version_id}::uuid
        LIMIT 1
      `);
      allowSelfApproval = Boolean(verRows[0]?.allow_self_approval);
    }

    // Segregation of duties check
    if (
      input.action === "approve" &&
      !allowSelfApproval &&
      po.created_by === scope.userId
    ) {
      throw new Error(
        "Segregation of duties: you cannot approve a purchase order that you created.",
      );
    }

    const pendingSteps = await tx.execute<{
      id: string;
      step_order: number;
      step_label: string;
      approver_role: ApproverRole;
    }>(sql`
      SELECT id::text, step_order, step_label, approver_role
      FROM purchase_order_approval
      WHERE company_id = ${scope.companyId}::uuid
        AND purchase_order_id = ${poId}::uuid
        AND status = 'pending'
      ORDER BY step_order ASC
    `);

    const currentStep = pendingSteps[0];
    if (
      currentStep &&
      !roleSatisfiesApprover(userRole, currentStep.approver_role)
    ) {
      throw new Error(
        `Step ${currentStep.step_order} (${currentStep.step_label}) requires role "${currentStep.approver_role}" or higher.`,
      );
    }

    const nowIso = getActiveClockNow().toISOString();

    if (input.action === "return") {
      if (!input.comment?.trim()) {
        throw new Error("Enter a reason before returning this purchase order.");
      }
      if (currentStep) {
        await tx.execute(sql`
          UPDATE purchase_order_approval
          SET status = 'returned', acted_by = ${scope.userId}, acted_at = ${nowIso}::timestamptz, comment = ${input.comment.trim()}
          WHERE id = ${currentStep.id}::uuid
        `);
      }
      await tx.execute(sql`
        UPDATE purchase_order
        SET status = 'returned',
            current_approval_step = 0,
            version = version + 1,
            updated_at = ${nowIso}::timestamptz
        WHERE id = ${poId}::uuid
      `);
      await tx.execute(sql`
        INSERT INTO purchase_order_approval_event (
          company_id, purchase_order_id, event_type, step_order, actor_user_id, comment, created_at
        )
        VALUES (
          ${scope.companyId}::uuid, ${poId}::uuid, 'returned',
          ${currentStep?.step_order ?? null}, ${scope.userId}, ${input.comment.trim()},
          ${nowIso}::timestamptz
        )
      `);
      await tx.execute(sql`
        UPDATE notification
        SET action_resolved_at = NOW(),
            action_resolution = 'returned',
            read_at = COALESCE(read_at, NOW())
        WHERE company_id = ${scope.companyId}::uuid
          AND entity_type = 'purchase_order'
          AND entity_id = ${poId}
          AND action_type = 'po_approval'
          AND action_resolved_at IS NULL
      `);
      await emitNotificationEventInTx(tx, {
        companyId: scope.companyId,
        actorUserId: scope.userId,
        eventType: "po_returned",
        category: "approvals",
        severity: "warning",
        title: `PO ${po.po_number} returned for revision`,
        body: input.comment.trim(),
        link: `/purchases/orders/${poId}`,
        entityType: "purchase_order",
        entityId: poId,
        dedupeKey: `po-returned:${poId}:v${po.version + 1}`,
        targetUserIds: po.created_by ? [po.created_by] : undefined,
        broadcastIfNoTargetMatch: true,
      });
      return loadApprovalStateInTx(tx, scope.companyId, poId);
    }

    if (input.action === "cancel") {
      await tx.execute(sql`
        UPDATE purchase_order_approval
        SET status = 'cancelled', acted_by = ${scope.userId}, acted_at = ${nowIso}::timestamptz, comment = ${input.comment?.trim() || null}
        WHERE company_id = ${scope.companyId}::uuid
          AND purchase_order_id = ${poId}::uuid
          AND status = 'pending'
      `);
      await tx.execute(sql`
        UPDATE purchase_order
        SET status = 'cancelled',
            cancelled_by = ${scope.userId},
            cancelled_at = ${nowIso}::timestamptz,
            cancel_reason = ${input.comment?.trim() || "Cancelled during approval"},
            current_approval_step = 0,
            version = version + 1,
            updated_at = ${nowIso}::timestamptz
        WHERE id = ${poId}::uuid
      `);
      await tx.execute(sql`
        INSERT INTO purchase_order_approval_event (
          company_id, purchase_order_id, event_type, step_order, actor_user_id, comment, created_at
        )
        VALUES (
          ${scope.companyId}::uuid, ${poId}::uuid, 'cancelled',
          ${currentStep?.step_order ?? null}, ${scope.userId}, ${input.comment?.trim() || "Cancelled"},
          ${nowIso}::timestamptz
        )
      `);
      return loadApprovalStateInTx(tx, scope.companyId, poId);
    }

    // Approve current step
    if (currentStep) {
      await tx.execute(sql`
        UPDATE purchase_order_approval
        SET status = 'approved', acted_by = ${scope.userId}, acted_at = ${nowIso}::timestamptz, comment = ${input.comment?.trim() || null}
        WHERE id = ${currentStep.id}::uuid
      `);
    }

    const nextPending = pendingSteps[1] ?? null;
    if (nextPending) {
      await tx.execute(sql`
        UPDATE purchase_order
        SET current_approval_step = ${nextPending.step_order},
            version = version + 1,
            updated_at = ${nowIso}::timestamptz
        WHERE id = ${poId}::uuid
      `);
    } else {
      await tx.execute(sql`
        UPDATE purchase_order
        SET status = 'approved',
            approved_by = ${scope.userId},
            approved_at = ${nowIso}::timestamptz,
            current_approval_step = 0,
            version = version + 1,
            updated_at = ${nowIso}::timestamptz
        WHERE id = ${poId}::uuid
      `);
    }

    await tx.execute(sql`
      INSERT INTO purchase_order_approval_event (
        company_id, purchase_order_id, event_type, step_order, actor_user_id, comment, created_at
      )
      VALUES (
        ${scope.companyId}::uuid, ${poId}::uuid, 'approved',
        ${currentStep?.step_order ?? null}, ${scope.userId}, ${input.comment?.trim() || null},
        ${nowIso}::timestamptz
      )
    `);

    await tx.execute(sql`
      UPDATE notification
      SET action_resolved_at = NOW(),
          action_resolution = 'approved',
          read_at = COALESCE(read_at, NOW())
      WHERE company_id = ${scope.companyId}::uuid
        AND entity_type = 'purchase_order'
        AND entity_id = ${poId}
        AND action_type = 'po_approval'
        AND action_resolved_at IS NULL
    `);

    if (nextPending) {
      await emitNotificationEventInTx(tx, {
        companyId: scope.companyId,
        actorUserId: scope.userId,
        eventType: "po_approval_requested",
        category: "approvals",
        severity: "warning",
        title: `Approve PO ${po.po_number} (Step ${nextPending.step_order})`,
        body: `${nextPending.step_label} (${nextPending.approver_role}) sign-off needed.`,
        link: `/purchases/orders/${poId}`,
        entityType: "purchase_order",
        entityId: poId,
        actionType: "po_approval",
        actionPayload: {
          poId,
          poNumber: po.po_number,
          stepOrder: nextPending.step_order,
          stepLabel: nextPending.step_label,
          approverRole: nextPending.approver_role,
          version: po.version + 1,
        },
        dedupeKey: `po-approval:${poId}:v${po.version + 1}:step:${nextPending.step_order}`,
        targetMinRole: nextPending.approver_role,
        excludeUserId: allowSelfApproval ? null : po.created_by,
        broadcastIfNoTargetMatch: true,
      });
    } else {
      await emitNotificationEventInTx(tx, {
        companyId: scope.companyId,
        actorUserId: scope.userId,
        eventType: "po_approved",
        category: "approvals",
        severity: "success",
        title: `PO ${po.po_number} approved`,
        body: "All release strategy steps are approved and ready for GRN.",
        link: `/purchases/orders/${poId}`,
        entityType: "purchase_order",
        entityId: poId,
        dedupeKey: `po-approved:${poId}:v${po.version + 1}`,
        targetUserIds: po.created_by ? [po.created_by] : undefined,
        broadcastIfNoTargetMatch: true,
      });
    }

    return loadApprovalStateInTx(tx, scope.companyId, poId);
  });
}

async function loadApprovalStateInTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  companyId: string,
  poId: string,
): Promise<PoApprovalState> {
  const poRows = await tx.execute(sql`
    SELECT id::text, po_number, status, version, total_amount::text,
           current_approval_step, release_strategy_version_id::text
    FROM purchase_order
    WHERE company_id = ${companyId}::uuid AND id = ${poId}::uuid
    LIMIT 1
  `);
  const po = poRows[0];
  if (!po) throw new Error("Purchase order not found.");

  const stepRows = await tx.execute(sql`
    SELECT id::text, step_order, step_label, approver_role, status,
           acted_by, acted_at::text, comment
    FROM purchase_order_approval
    WHERE company_id = ${companyId}::uuid AND purchase_order_id = ${poId}::uuid
    ORDER BY step_order ASC
  `);

  const eventRows = await tx.execute(sql`
    SELECT id::text, event_type, step_order, actor_user_id, comment, created_at::text
    FROM purchase_order_approval_event
    WHERE company_id = ${companyId}::uuid AND purchase_order_id = ${poId}::uuid
    ORDER BY created_at ASC
  `);

  return {
    poId: po.id,
    poNumber: po.po_number,
    status: po.status,
    version: po.version,
    totalAmount: po.total_amount,
    currentApprovalStep: po.current_approval_step,
    strategyVersionId: po.release_strategy_version_id,
    steps: stepRows.map(
      (s: {
        id: string;
        step_order: number;
        step_label: string;
        approver_role: ApproverRole;
        status: PoApprovalStepRow["status"];
        acted_by: string | null;
        acted_at: string | null;
        comment: string | null;
      }) => ({
        id: s.id,
        stepOrder: s.step_order,
        stepLabel: s.step_label,
        approverRole: s.approver_role,
        status: s.status,
        actedBy: s.acted_by,
        actedAt: s.acted_at,
        comment: s.comment,
      }),
    ),
    events: eventRows.map(
      (e: {
        id: string;
        event_type: string;
        step_order: number | null;
        actor_user_id: string;
        comment: string | null;
        created_at: string;
      }) => ({
        id: e.id,
        eventType: e.event_type,
        stepOrder: e.step_order,
        actorUserId: e.actor_user_id,
        comment: e.comment,
        createdAt: e.created_at,
      }),
    ),
  };
}

export async function getPoApprovalState(
  scope: ReportScope,
  poId: string,
): Promise<PoApprovalState> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
    loadApprovalStateInTx(tx, scope.companyId, poId),
  );
}
