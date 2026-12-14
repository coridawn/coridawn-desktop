import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";

type DbClient = ReturnType<typeof createSql>;

const { company, taskRoutingRule, workTask, workTaskEvent } = schema;
import {
  computeReorderSuggestion,
  type ReportScope,
  type WorkSignalType,
  type WorkTaskPriority,
  type WorkTaskSourceRefDto,
} from "@coridawn/contracts";
import { normalizeRole } from "../security/rbac";
import { addIstDays, toIstDate } from "./ist-date";
import {
  detectDuplicateChargeCandidates,
  isGstBossApplicableCompany,
  resolveOpenGstReturnPeriod,
} from "./compliance-signals";
import {
  canWriteWorkTasks,
  DEFAULT_SIGNAL_ROUTING,
  WorkHubPermissionError,
} from "./tasks";

export interface DetectedSignalCandidate {
  signalType: WorkSignalType;
  sourceKey: string;
  title: string;
  description: string;
  dueDate: string | null;
  sourceRef: WorkTaskSourceRefDto;
}

export interface AutoTaskSyncResult {
  istDate: string;
  createdCount: number;
  resolvedCount: number;
  activeAutoCount: number;
}

function resolveAssigneeForRole(
  targetRole: string,
  targetUserId: string | null,
  members: Array<{ userId: string; role: string }>,
): string | null {
  if (targetUserId && members.some((m) => m.userId === targetUserId)) {
    return targetUserId;
  }
  const exact = members.find(
    (m) => m.role.toLowerCase() === targetRole.toLowerCase(),
  );
  if (exact) return exact.userId;
  const fallback = members.find((m) => {
    const norm = normalizeRole(m.role);
    if (targetRole === "accountant")
      return norm === "admin" || norm === "owner";
    if (targetRole === "staff") return norm === "staff" || norm === "admin";
    return norm === normalizeRole(targetRole);
  });
  return fallback?.userId ?? members[0]?.userId ?? null;
}

/**
 * Deterministic daily Catch-Up -> Work Hub auto-task synchronizer (0 LLM tokens).
 * - Scans real database state inside `withTenantTx`
 * - Stores entity references ONLY in `source_ref` (strictly zero financial amounts)
 * - Idempotently creates new signal tasks keyed by `(company_id, source_key)`
 * - Auto-resolves active auto-tasks whenever the underlying condition clears in Postgres
 */
export async function syncAutoTasksForCompany(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
  opts: { now?: Date } = {},
): Promise<AutoTaskSyncResult> {
  if (!canWriteWorkTasks(rawRole)) {
    throw new WorkHubPermissionError(
      "Read-only roles cannot run auto-task synchronization.",
    );
  }

  const now = opts.now ?? new Date();
  const istDate = toIstDate(now);
  const payableCutoff = addIstDays(istDate, 3);
  const dupWindowStart = addIstDays(istDate, -7);

  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const [companyRow] = await tx
      .select({
        gstRegistrationType: company.gstRegistrationType,
        gstin: company.gstin,
        costProfitCentresEnabled: company.costProfitCentresEnabled,
      })
      .from(company)
      .where(eq(company.id, scope.companyId));

    const [memberRowsRaw, ruleRows] = await Promise.all([
      tx.execute<{ user_id: string; role: string }>(sql`
        SELECT user_id, role FROM work_hub_company_members(${scope.companyId}::uuid)
      `),
      tx
        .select()
        .from(taskRoutingRule)
        .where(eq(taskRoutingRule.companyId, scope.companyId)),
    ]);
    const memberRows = memberRowsRaw.map((m) => ({
      userId: m.user_id,
      role: m.role,
    }));

    const ruleBySignal = new Map(ruleRows.map((r) => [r.signalType, r]));

    // Query live database signals (references & labels only — ZERO monetary amounts stored)
    const [
      draftRows,
      unmatchedBankRows,
      overdueReceivableRows,
      payableDueRows,
      lowStockRows,
      recentVoucherRows,
    ] = await Promise.all([
      tx.execute<{
        id: string;
        voucher_type: string;
        voucher_number: string;
        date: string;
      }>(sql`
        SELECT id::text, voucher_type, voucher_number, date::text
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND status = 'draft'
          AND is_cancelled = false
        ORDER BY date ASC, id ASC
        LIMIT 25
      `),
      tx.execute<{
        id: string;
        txn_date: string;
        reference: string | null;
      }>(sql`
        SELECT id::text, txn_date::text, reference
        FROM bank_statement_row
        WHERE company_id = ${scope.companyId}::uuid
          AND status = 'unmatched'
        ORDER BY txn_date ASC, id ASC
        LIMIT 25
      `),
      tx.execute<{
        id: string;
        ref_no: string;
        due_date: string;
      }>(sql`
        SELECT id::text, ref_no, due_date::text
        FROM bill_references
        WHERE company_id = ${scope.companyId}::uuid
          AND natural_side = 'Dr'
          AND status = 'open'
          AND due_date IS NOT NULL
          AND due_date < ${istDate}::date
        ORDER BY due_date ASC, id ASC
        LIMIT 25
      `),
      tx.execute<{
        id: string;
        ref_no: string;
        due_date: string;
      }>(sql`
        SELECT id::text, ref_no, due_date::text
        FROM bill_references
        WHERE company_id = ${scope.companyId}::uuid
          AND natural_side = 'Cr'
          AND status = 'open'
          AND due_date IS NOT NULL
          AND due_date <= ${payableCutoff}::date
        ORDER BY due_date ASC, id ASC
        LIMIT 25
      `),
      tx.execute<{
        id: string;
        name: string;
        sku: string | null;
        unit_symbol: string | null;
        reorder_level: string;
        reorder_min_order_qty: string | null;
        reorder_max_order_qty: string | null;
        available_qty: string;
      }>(sql`
        SELECT si.id::text, si.name, si.sku,
               u.symbol AS unit_symbol,
               si.reorder_level::text,
               COALESCE(si.reorder_min_order_qty, si.minimum_order_qty)::text AS reorder_min_order_qty,
               si.reorder_max_order_qty::text AS reorder_max_order_qty,
               COALESCE(
                 SUM(
                   CASE
                     WHEN sm.id IS NULL THEN 0
                     WHEN sm.godown_id IS NOT NULL AND COALESCE(g.include_in_available_stock, true) = false THEN 0
                     WHEN sm.direction = 'in' THEN sm.quantity
                     ELSE -sm.quantity
                   END
                 ),
                 0
               )::text AS available_qty
        FROM stock_item si
        LEFT JOIN unit u ON u.id = si.unit_id
        LEFT JOIN stock_movement sm
          ON sm.company_id = si.company_id AND sm.stock_item_id = si.id
        LEFT JOIN godown g
          ON g.id = sm.godown_id AND g.company_id = sm.company_id
        WHERE si.company_id = ${scope.companyId}::uuid
          AND si.is_active = true
          AND COALESCE(si.item_type, 'stock') <> 'service'
          AND COALESCE(si.reorder_level, 0) > 0
        GROUP BY si.id, si.name, si.sku, u.symbol, si.reorder_level, si.reorder_min_order_qty, si.reorder_max_order_qty, si.minimum_order_qty
        HAVING COALESCE(
          SUM(
            CASE
              WHEN sm.id IS NULL THEN 0
              WHEN sm.godown_id IS NOT NULL AND COALESCE(g.include_in_available_stock, true) = false THEN 0
              WHEN sm.direction = 'in' THEN sm.quantity
              ELSE -sm.quantity
            END
          ),
          0
        ) <= si.reorder_level
        ORDER BY si.name ASC
        LIMIT 25
      `),
      tx.execute<{
        id: string;
        voucher_type: string;
        voucher_number: string;
        date: string;
        total_amount: string;
        party_name: string | null;
        reference_no: string | null;
        narration: string | null;
        status: string;
        is_cancelled: boolean;
      }>(sql`
        SELECT id::text, voucher_type, voucher_number, date::text, total_amount::text,
               party_name, reference_no, narration, status, is_cancelled
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND date >= ${dupWindowStart}::date
          AND is_cancelled = false
        ORDER BY date DESC, id ASC
        LIMIT 200
      `),
    ]);

    const candidates: DetectedSignalCandidate[] = [];

    for (const d of draftRows) {
      candidates.push({
        signalType: "draft_voucher_confirm",
        sourceKey: `draft_voucher_confirm:${d.id}`,
        title: `Post draft ${d.voucher_type} voucher ${d.voucher_number}`,
        description: `Draft voucher dated ${d.date} awaits review and posting.`,
        dueDate: istDate,
        sourceRef: {
          entityType: "voucher",
          entityId: d.id,
          route: `/vouchers/${d.id}`,
          signalType: "draft_voucher_confirm",
          period: d.date.slice(0, 7),
        },
      });
    }

    for (const b of unmatchedBankRows) {
      const refHint = b.reference ? ` (${b.reference})` : "";
      candidates.push({
        signalType: "unmatched_bank_row",
        sourceKey: `unmatched_bank_row:${b.id}`,
        title: `Reconcile unmatched bank entry on ${b.txn_date}${refHint}`,
        description:
          "Match imported bank statement transaction to a ledger voucher.",
        dueDate: istDate,
        sourceRef: {
          entityType: "bank_statement_row",
          entityId: b.id,
          route: "/banking",
          signalType: "unmatched_bank_row",
          period: b.txn_date.slice(0, 7),
        },
      });
    }

    for (const r of overdueReceivableRows) {
      candidates.push({
        signalType: "overdue_receivable",
        sourceKey: `overdue_receivable:${r.id}`,
        title: `Follow up overdue receivable bill ${r.ref_no}`,
        description: `Bill reference due on ${r.due_date} remains open.`,
        dueDate: r.due_date,
        sourceRef: {
          entityType: "bill_reference",
          entityId: r.id,
          route: "/reports/receivables",
          signalType: "overdue_receivable",
          period: r.due_date.slice(0, 7),
        },
      });
    }

    for (const p of payableDueRows) {
      candidates.push({
        signalType: "payable_due",
        sourceKey: `payable_due:${p.id}`,
        title: `Schedule settlement for payable bill ${p.ref_no}`,
        description: `Supplier bill due ${p.due_date} requires settlement review.`,
        dueDate: p.due_date,
        sourceRef: {
          entityType: "bill_reference",
          entityId: p.id,
          route: "/reports/payables",
          signalType: "payable_due",
          period: p.due_date.slice(0, 7),
        },
      });
    }

    for (const s of lowStockRows) {
      const code = s.sku ? ` (${s.sku})` : "";
      const suggestion = computeReorderSuggestion({
        currentAvailableStock: s.available_qty,
        reorderLevel: s.reorder_level,
        minOrderQty: s.reorder_min_order_qty,
        maxOrderQty: s.reorder_max_order_qty,
        baseUnitLabel: s.unit_symbol,
      });
      const unitSuffix = s.unit_symbol ? ` ${s.unit_symbol}` : "";
      const desc = `Available ${suggestion.currentAvailableStock}${unitSuffix} <= reorder level ${suggestion.reorderLevel ?? s.reorder_level}${unitSuffix}. Suggested order: ${suggestion.suggestedOrderQty}${unitSuffix}${suggestion.capExceeded ? " (capped at max order qty)" : ""}.`;
      candidates.push({
        signalType: "low_stock_item",
        sourceKey: `low_stock_item:${s.id}:${istDate}`,
        title: `Replenish low-stock item ${s.name}${code}`,
        description: desc,
        dueDate: addIstDays(istDate, 1),
        sourceRef: {
          entityType: "stock_item",
          entityId: s.id,
          route: `/items/${s.id}`,
          signalType: "low_stock_item",
          period: istDate.slice(0, 7),
        },
      });
    }

    if (
      companyRow &&
      isGstBossApplicableCompany({
        registrationType: companyRow.gstRegistrationType,
        gstin: companyRow.gstin,
      })
    ) {
      const openPeriod = resolveOpenGstReturnPeriod(istDate, "monthly");
      const [gstActivity, existing2bRun] = await Promise.all([
        tx.execute<{ cnt: number }>(sql`
          SELECT COUNT(*)::int AS cnt
          FROM voucher
          WHERE company_id = ${scope.companyId}::uuid
            AND status = 'posted'
            AND is_cancelled = false
            AND to_char(date, 'YYYY-MM') = ${openPeriod}
        `),
        tx.execute<{ cnt: number }>(sql`
          SELECT COUNT(*)::int AS cnt
          FROM gstr2b_reconciliation_run
          WHERE company_id = ${scope.companyId}::uuid
            AND return_period = ${openPeriod}
        `),
      ]);
      if (
        Number(gstActivity[0]?.cnt ?? 0) > 0 &&
        Number(existing2bRun[0]?.cnt ?? 0) === 0
      ) {
        candidates.push({
          signalType: "gst_return_due",
          sourceKey: `gst_return_due:${openPeriod}`,
          title: `Review GST compliance & GSTR-2B match for ${openPeriod}`,
          description: `Prepare return reconciliation for period ${openPeriod}.`,
          dueDate: `${istDate.slice(0, 7)}-20`,
          sourceRef: {
            entityType: "gst_period",
            entityId: openPeriod,
            route: "/gst/compliance",
            signalType: "gst_return_due",
            period: openPeriod,
          },
        });
      }
    }

    if (companyRow?.costProfitCentresEnabled) {
      const unallocRows = await tx.execute<{
        id: string;
        voucher_number: string;
        date: string;
      }>(sql`
        SELECT DISTINCT v.id::text, v.voucher_number, v.date::text
        FROM voucher v
        JOIN voucher_line vl ON vl.voucher_id = v.id
        JOIN account a ON a.id = vl.account_id
        JOIN account_group g ON g.id = a.account_group_id
        WHERE v.company_id = ${scope.companyId}::uuid
          AND v.status = 'posted'
          AND v.is_cancelled = false
          AND v.default_cost_centre_id IS NULL
          AND g.nature IN ('income', 'expense')
        ORDER BY v.date DESC
        LIMIT 15
      `);
      for (const u of unallocRows) {
        candidates.push({
          signalType: "unallocated_entry",
          sourceKey: `unallocated_entry:${u.id}`,
          title: `Assign cost/profit centre on ${u.voucher_number}`,
          description: `Posted entry dated ${u.date} is missing cost or profit centre allocation.`,
          dueDate: istDate,
          sourceRef: {
            entityType: "voucher",
            entityId: u.id,
            route: "/reports/needs-allocation",
            signalType: "unallocated_entry",
            period: u.date.slice(0, 7),
          },
        });
      }
    }

    const dupCandidates = detectDuplicateChargeCandidates(
      recentVoucherRows.map((v) => ({
        id: v.id,
        voucherType: v.voucher_type,
        voucherNumber: v.voucher_number,
        date: v.date,
        totalAmount: v.total_amount,
        partyName: v.party_name,
        referenceNo: v.reference_no,
        narration: v.narration,
        status: v.status,
        isCancelled: v.is_cancelled,
      })),
    );
    for (const dup of dupCandidates) {
      candidates.push({
        signalType: "duplicate_charge_review",
        sourceKey: `duplicate_charge_review:${dup.primaryId}:${dup.duplicateOfId}`,
        title: `Verify possible duplicate ${dup.voucherType} ${dup.voucherNumber}`,
        description: `Similar to ${dup.duplicateOfNumber} on ${dup.date}; verify before posting/keeping.`,
        dueDate: istDate,
        sourceRef: {
          entityType: "voucher",
          entityId: dup.primaryId,
          route: `/vouchers/${dup.primaryId}`,
          signalType: "duplicate_charge_review",
          period: dup.date.slice(0, 7),
        },
      });
    }

    const activeSourceKeys = new Set(candidates.map((c) => c.sourceKey));

    // Existing open OR already-done auto tasks (to avoid re-creating already-done tasks on same period)
    const existingAutoTasks = await tx
      .select()
      .from(workTask)
      .where(
        and(
          eq(workTask.companyId, scope.companyId),
          eq(workTask.source, "auto"),
          isNull(workTask.deletedAt),
        ),
      );
    const existingByKey = new Map(
      existingAutoTasks
        .filter((t) => Boolean(t.sourceKey))
        .map((t) => [t.sourceKey!, t]),
    );

    let createdCount = 0;
    const [maxPos] = await tx.execute<{ max_p: string | null }>(sql`
      SELECT MAX(position)::text AS max_p
      FROM work_task
      WHERE company_id = ${scope.companyId}::uuid
        AND status = 'todo'
        AND deleted_at IS NULL
    `);
    let nextPos = maxPos?.max_p ? Number(maxPos.max_p) + 1000 : 1000;

    for (const cand of candidates) {
      if (existingByKey.has(cand.sourceKey)) continue;
      const rule = ruleBySignal.get(cand.signalType);
      if (rule && !rule.enabled) continue;

      const def = DEFAULT_SIGNAL_ROUTING[cand.signalType];
      const targetRole = rule?.targetRole ?? def.targetRole;
      const priority = (rule?.defaultPriority ??
        def.priority) as WorkTaskPriority;
      const assigneeId = resolveAssigneeForRole(
        targetRole,
        rule?.targetUserId ?? null,
        memberRows,
      );

      const [inserted] = await tx
        .insert(workTask)
        .values({
          companyId: scope.companyId,
          title: cand.title,
          description: cand.description,
          status: "todo",
          priority,
          assigneeId,
          assigneeRole: targetRole,
          dueDate: cand.dueDate,
          labels: [cand.signalType.replace(/_/g, "-")],
          source: "auto",
          sourceKey: cand.sourceKey,
          sourceRef: cand.sourceRef,
          position: nextPos.toFixed(6),
          version: 1,
          createdBy: "system:auto",
        })
        .onConflictDoNothing()
        .returning();

      if (inserted) {
        createdCount += 1;
        nextPos += 1000;
        await tx.insert(workTaskEvent).values({
          companyId: scope.companyId,
          taskId: inserted.id,
          actorId: "system:auto",
          eventType: "auto_created",
          payload: {
            signalType: cand.signalType,
            sourceKey: cand.sourceKey,
          },
        });
      }
    }

    // Verified Auto-Resolve: clear open auto-tasks whose underlying condition cleared in DB
    let resolvedCount = 0;
    const openAutoTasks = existingAutoTasks.filter(
      (t) => t.status !== "done" && Boolean(t.sourceKey),
    );
    for (const task of openAutoTasks) {
      const key = task.sourceKey!;
      if (activeSourceKeys.has(key)) continue;

      const [updated] = await tx
        .update(workTask)
        .set({
          status: "done",
          completedAt: now,
          version: task.version + 1,
          updatedAt: now,
        })
        .where(
          and(
            eq(workTask.companyId, scope.companyId),
            eq(workTask.id, task.id),
            ne(workTask.status, "done"),
            isNull(workTask.deletedAt),
          ),
        )
        .returning();

      if (updated) {
        resolvedCount += 1;
        await tx.insert(workTaskEvent).values({
          companyId: scope.companyId,
          taskId: updated.id,
          actorId: "system:auto",
          eventType: "auto_resolved",
          payload: {
            sourceKey: key,
          },
        });
      }
    }

    const activeAutoCount =
      existingAutoTasks.filter((t) => t.status !== "done").length -
      resolvedCount +
      createdCount;

    return {
      istDate,
      createdCount,
      resolvedCount,
      activeAutoCount: Math.max(0, activeAutoCount),
    };
  });
}
