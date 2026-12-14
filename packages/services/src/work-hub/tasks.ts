import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@coridawn/db";

type DbClient = ReturnType<typeof createSql>;

const {
  taskRoutingRule,
  taskViewPref,
  workTask,
  workTaskComment,
  workTaskEvent,
} = schema;
import {
  WORK_SIGNAL_TYPES,
  type ReportScope,
  type TaskRoutingRuleDto,
  type WorkMemberSummaryDto,
  type WorkRoutableRole,
  type WorkSignalType,
  type WorkTaskCommentDto,
  type WorkTaskCreateInput,
  type WorkTaskDto,
  type WorkTaskEventDto,
  type WorkTaskSourceRefDto,
  type WorkTaskUpdateInput,
} from "@coridawn/contracts";
import { normalizeRole } from "../security/rbac";
import { awardVerifiedXp } from "../work-score/xp-rules";
import { toIstDate } from "./ist-date";

export class WorkHubPermissionError extends Error {
  readonly statusCode = 403;
}

export class WorkHubConflictError extends Error {
  readonly statusCode = 409;
  constructor(
    message: string,
    readonly latestTask: WorkTaskDto,
  ) {
    super(message);
  }
}

export class WorkHubNotFoundError extends Error {
  readonly statusCode = 404;
}

export class WorkHubValidationError extends Error {
  readonly statusCode = 400;
}

export function canManageAllWorkTasks(
  rawRole: string | null | undefined,
): boolean {
  const lower = (rawRole ?? "").trim().toLowerCase();
  return lower === "owner" || lower === "admin";
}

export function canWriteWorkTasks(rawRole: string | null | undefined): boolean {
  const norm = normalizeRole(rawRole);
  return norm !== "viewer" && norm !== "ca_auditor";
}

function matchesRoutableRole(
  userRawRole: string | null | undefined,
  targetRole: string | null | undefined,
): boolean {
  if (!targetRole) return false;
  const userLower = (userRawRole ?? "").trim().toLowerCase();
  const targetLower = targetRole.trim().toLowerCase();
  if (userLower === targetLower) return true;
  if (targetLower === "accountant" && normalizeRole(userLower) === "admin") {
    return true;
  }
  if (targetLower === "staff" && normalizeRole(userLower) === "staff") {
    return true;
  }
  return false;
}

export const DEFAULT_SIGNAL_ROUTING: Record<
  WorkSignalType,
  {
    targetRole: WorkRoutableRole;
    priority: "low" | "medium" | "high" | "urgent";
  }
> = {
  draft_voucher_confirm: { targetRole: "accountant", priority: "high" },
  unmatched_bank_row: { targetRole: "accountant", priority: "medium" },
  overdue_receivable: { targetRole: "staff", priority: "high" },
  payable_due: { targetRole: "accountant", priority: "high" },
  low_stock_item: { targetRole: "staff", priority: "medium" },
  gst_return_due: { targetRole: "owner", priority: "urgent" },
  unallocated_entry: { targetRole: "accountant", priority: "medium" },
  duplicate_charge_review: { targetRole: "admin", priority: "high" },
};

async function loadCompanyMembersInTx(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  companyId: string,
): Promise<
  Map<
    string,
    { userId: string; name: string; email: string | null; role: string }
  >
> {
  const rows = await tx.execute<{
    user_id: string;
    name: string | null;
    email: string | null;
    role: string;
  }>(
    sql`SELECT user_id, name, email, role FROM work_hub_company_members(${companyId}::uuid)`,
  );

  const map = new Map<
    string,
    { userId: string; name: string; email: string | null; role: string }
  >();
  for (const r of rows) {
    map.set(r.user_id, {
      userId: r.user_id,
      name: r.name?.trim() || r.email || r.user_id.slice(0, 8),
      email: r.email ?? null,
      role: r.role,
    });
  }
  return map;
}

function toWorkTaskDto(
  row: typeof workTask.$inferSelect,
  memberMap: Map<string, { name: string }>,
  commentCountMap: Map<string, number>,
): WorkTaskDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status as WorkTaskDto["status"],
    priority: row.priority as WorkTaskDto["priority"],
    assigneeId: row.assigneeId ?? null,
    assigneeName: row.assigneeId
      ? (memberMap.get(row.assigneeId)?.name ?? row.assigneeId.slice(0, 8))
      : null,
    assigneeRole: row.assigneeRole ?? null,
    dueDate: row.dueDate ? String(row.dueDate) : null,
    labels: Array.isArray(row.labels) ? row.labels : [],
    source: row.source as WorkTaskDto["source"],
    sourceKey: row.sourceKey ?? null,
    sourceRef: (row.sourceRef as WorkTaskSourceRefDto | null) ?? null,
    position: Number(row.position),
    version: row.version,
    createdBy: row.createdBy,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    commentCount: commentCountMap.get(row.id) ?? 0,
  };
}

export async function listWorkHubWorkspace(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
): Promise<{
  tasks: WorkTaskDto[];
  members: Array<{ userId: string; name: string; role: string }>;
  routingRules: TaskRoutingRuleDto[];
  viewPref: {
    activeView: "board" | "list" | "my_day" | "team";
    filters: Record<string, unknown>;
  };
  maxSeq: number;
  canManageAll: boolean;
  canWrite: boolean;
}> {
  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);

    const [taskRows, commentCounts, ruleRows, prefRows, maxSeqRows] =
      await Promise.all([
        tx
          .select()
          .from(workTask)
          .where(
            and(
              eq(workTask.companyId, scope.companyId),
              isNull(workTask.deletedAt),
            ),
          )
          .orderBy(
            asc(workTask.status),
            asc(workTask.position),
            asc(workTask.createdAt),
          ),
        tx
          .select({
            taskId: workTaskComment.taskId,
            cnt: sql<number>`count(*)::int`,
          })
          .from(workTaskComment)
          .where(
            and(
              eq(workTaskComment.companyId, scope.companyId),
              isNull(workTaskComment.deletedAt),
            ),
          )
          .groupBy(workTaskComment.taskId),
        tx
          .select()
          .from(taskRoutingRule)
          .where(eq(taskRoutingRule.companyId, scope.companyId)),
        tx
          .select()
          .from(taskViewPref)
          .where(
            and(
              eq(taskViewPref.companyId, scope.companyId),
              eq(taskViewPref.userId, scope.userId),
            ),
          ),
        tx.execute<{ max_seq: string | number }>(sql`
          SELECT COALESCE(MAX(seq), 0)::bigint AS max_seq
          FROM work_task_event
          WHERE company_id = ${scope.companyId}::uuid
        `),
      ]);

    const commentCountMap = new Map<string, number>();
    for (const c of commentCounts) {
      commentCountMap.set(c.taskId, Number(c.cnt));
    }

    const ruleBySignal = new Map(ruleRows.map((r) => [r.signalType, r]));
    const routingRules: TaskRoutingRuleDto[] = WORK_SIGNAL_TYPES.map((sig) => {
      const existing = ruleBySignal.get(sig);
      const def = DEFAULT_SIGNAL_ROUTING[sig];
      return {
        signalType: sig,
        targetRole: (existing?.targetRole ??
          def.targetRole) as WorkRoutableRole,
        targetUserId: existing?.targetUserId ?? null,
        defaultPriority: (existing?.defaultPriority ??
          def.priority) as TaskRoutingRuleDto["defaultPriority"],
        enabled: existing ? existing.enabled : true,
      };
    });

    const pref = prefRows[0];
    const maxSeq = Number(maxSeqRows[0]?.max_seq ?? 0);

    return {
      tasks: taskRows.map((row) =>
        toWorkTaskDto(row, memberMap, commentCountMap),
      ),
      members: Array.from(memberMap.values()).map((m) => ({
        userId: m.userId,
        name: m.name,
        role: m.role,
      })),
      routingRules,
      viewPref: {
        activeView: (pref?.activeView ?? "board") as
          "board" | "list" | "my_day" | "team",
        filters: pref?.filters ?? {},
      },
      maxSeq,
      canManageAll: canManageAllWorkTasks(rawRole),
      canWrite: canWriteWorkTasks(rawRole),
    };
  });
}

export async function createWorkTask(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
  input: WorkTaskCreateInput,
): Promise<WorkTaskDto> {
  if (!canWriteWorkTasks(rawRole)) {
    throw new WorkHubPermissionError(
      "Read-only roles cannot create work tasks.",
    );
  }

  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);

    // Non-managers can only assign to themselves or leave unassigned unless same user
    const canManage = canManageAllWorkTasks(rawRole);
    const effectiveAssignee =
      canManage || !input.assigneeId || input.assigneeId === scope.userId
        ? (input.assigneeId ?? null)
        : (() => {
            throw new WorkHubPermissionError(
              "Only owners or admins can assign tasks to other teammates.",
            );
          })();

    if (effectiveAssignee && !memberMap.has(effectiveAssignee)) {
      throw new WorkHubValidationError(
        "Assignee is not an active member of this company.",
      );
    }

    let pos = input.position;
    if (pos == null) {
      const [maxPos] = await tx.execute<{ max_p: string | null }>(sql`
        SELECT MAX(position)::text AS max_p
        FROM work_task
        WHERE company_id = ${scope.companyId}::uuid
          AND status = ${input.status}
          AND deleted_at IS NULL
      `);
      pos = maxPos?.max_p ? Number(maxPos.max_p) + 1000 : 1000;
    }

    const completedAt = input.status === "done" ? new Date() : null;
    const [inserted] = await tx
      .insert(workTask)
      .values({
        companyId: scope.companyId,
        title: input.title,
        description: input.description ?? "",
        status: input.status,
        priority: input.priority,
        assigneeId: effectiveAssignee,
        assigneeRole: input.assigneeRole ?? null,
        dueDate: input.dueDate ?? null,
        labels: input.labels ?? [],
        source: "manual",
        position: pos.toFixed(6),
        version: 1,
        createdBy: scope.userId,
        completedAt,
      })
      .returning();

    if (!inserted) throw new Error("Failed to insert work_task");

    await tx.insert(workTaskEvent).values({
      companyId: scope.companyId,
      taskId: inserted.id,
      actorId: scope.userId,
      eventType: "task_created",
      payload: {
        status: inserted.status,
        priority: inserted.priority,
      },
    });

    return toWorkTaskDto(inserted, memberMap, new Map());
  });
}

export async function updateWorkTask(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
  taskId: string,
  input: WorkTaskUpdateInput,
): Promise<WorkTaskDto> {
  if (!canWriteWorkTasks(rawRole)) {
    throw new WorkHubPermissionError(
      "Read-only roles cannot update work tasks.",
    );
  }

  let becameDoneTaskId: string | null = null;
  let completedAssigneeOrActorId = scope.userId;

  const updatedDto = await withTenantTx(
    db,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);
      const [existing] = await tx
        .select()
        .from(workTask)
        .where(
          and(
            eq(workTask.companyId, scope.companyId),
            eq(workTask.id, taskId),
            isNull(workTask.deletedAt),
          ),
        );

      if (!existing) {
        throw new WorkHubNotFoundError("Task not found.");
      }

      const canManage = canManageAllWorkTasks(rawRole);
      const isOwnerOrAssignee =
        existing.createdBy === scope.userId ||
        existing.assigneeId === scope.userId ||
        (!existing.assigneeId &&
          (!existing.assigneeRole ||
            matchesRoutableRole(rawRole, existing.assigneeRole)));

      if (!canManage && !isOwnerOrAssignee) {
        throw new WorkHubPermissionError(
          "You can only update tasks you created or are assigned.",
        );
      }

      if (
        !canManage &&
        input.assigneeId !== undefined &&
        input.assigneeId !== existing.assigneeId &&
        input.assigneeId !== scope.userId &&
        input.assigneeId !== null
      ) {
        throw new WorkHubPermissionError(
          "Only owners or admins can reassign tasks to another teammate.",
        );
      }

      if (
        input.assigneeId !== undefined &&
        input.assigneeId !== null &&
        !memberMap.has(input.assigneeId)
      ) {
        throw new WorkHubValidationError(
          "Assignee is not an active member of this company.",
        );
      }

      // Optimistic version check BEFORE updating state
      if (existing.version !== input.version) {
        const commentRows = await tx
          .select({ cnt: sql<number>`count(*)::int` })
          .from(workTaskComment)
          .where(
            and(
              eq(workTaskComment.companyId, scope.companyId),
              eq(workTaskComment.taskId, taskId),
              isNull(workTaskComment.deletedAt),
            ),
          );
        const countMap = new Map([[taskId, Number(commentRows[0]?.cnt ?? 0)]]);
        throw new WorkHubConflictError(
          "This task was updated by someone else. Refreshing latest changes.",
          toWorkTaskDto(existing, memberMap, countMap),
        );
      }

      const nextStatus =
        input.status ?? (existing.status as WorkTaskDto["status"]);
      let nextCompletedAt = existing.completedAt;
      if (nextStatus === "done" && existing.status !== "done") {
        nextCompletedAt = new Date();
        becameDoneTaskId = existing.id;
        completedAssigneeOrActorId = existing.assigneeId ?? scope.userId;
      } else if (nextStatus !== "done" && existing.status === "done") {
        nextCompletedAt = null;
      }

      const [updated] = await tx
        .update(workTask)
        .set({
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.assigneeId !== undefined
            ? { assigneeId: input.assigneeId }
            : {}),
          ...(input.assigneeRole !== undefined
            ? { assigneeRole: input.assigneeRole }
            : {}),
          ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
          ...(input.labels !== undefined ? { labels: input.labels } : {}),
          ...(input.position !== undefined
            ? { position: input.position.toFixed(6) }
            : {}),
          completedAt: nextCompletedAt,
          version: existing.version + 1,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(workTask.companyId, scope.companyId),
            eq(workTask.id, taskId),
            eq(workTask.version, input.version),
            isNull(workTask.deletedAt),
          ),
        )
        .returning();

      if (!updated) {
        const [latest] = await tx
          .select()
          .from(workTask)
          .where(
            and(
              eq(workTask.companyId, scope.companyId),
              eq(workTask.id, taskId),
            ),
          );
        if (!latest) throw new WorkHubNotFoundError("Task not found.");
        throw new WorkHubConflictError(
          "This task was updated by someone else.",
          toWorkTaskDto(latest, memberMap, new Map()),
        );
      }

      // Never double-emit task_completed when status was already done
      const eventType =
        input.status && input.status !== existing.status
          ? nextStatus === "done"
            ? "task_completed"
            : "status_changed"
          : "task_updated";

      await tx.insert(workTaskEvent).values({
        companyId: scope.companyId,
        taskId: updated.id,
        actorId: scope.userId,
        eventType,
        payload: {
          fromStatus: existing.status,
          toStatus: updated.status,
          version: updated.version,
        },
      });

      const commentRows = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(workTaskComment)
        .where(
          and(
            eq(workTaskComment.companyId, scope.companyId),
            eq(workTaskComment.taskId, taskId),
            isNull(workTaskComment.deletedAt),
          ),
        );
      const countMap = new Map([[taskId, Number(commentRows[0]?.cnt ?? 0)]]);
      return toWorkTaskDto(updated, memberMap, countMap);
    },
  );

  if (becameDoneTaskId) {
    await awardVerifiedXp(db, {
      companyId: scope.companyId,
      userId: completedAssigneeOrActorId,
      eventKey: `task_done:${becameDoneTaskId}`,
      sourceType: "task_completed",
      sourceRef: becameDoneTaskId,
    }).catch(() => {});
  }

  return updatedDto;
}

export async function deleteWorkTask(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
  taskId: string,
  expectedVersion?: number,
): Promise<void> {
  if (!canWriteWorkTasks(rawRole)) {
    throw new WorkHubPermissionError(
      "Read-only roles cannot delete work tasks.",
    );
  }

  await withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);
    const [existing] = await tx
      .select()
      .from(workTask)
      .where(
        and(
          eq(workTask.companyId, scope.companyId),
          eq(workTask.id, taskId),
          isNull(workTask.deletedAt),
        ),
      );

    if (!existing) throw new WorkHubNotFoundError("Task not found.");

    const canManage = canManageAllWorkTasks(rawRole);
    if (!canManage && existing.createdBy !== scope.userId) {
      throw new WorkHubPermissionError(
        "Only task creators or owners/admins can delete tasks.",
      );
    }

    if (expectedVersion !== undefined && existing.version !== expectedVersion) {
      throw new WorkHubConflictError(
        "Task version changed before delete.",
        toWorkTaskDto(existing, memberMap, new Map()),
      );
    }

    await tx
      .update(workTask)
      .set({
        deletedAt: new Date(),
        version: existing.version + 1,
        updatedAt: new Date(),
      })
      .where(
        and(eq(workTask.companyId, scope.companyId), eq(workTask.id, taskId)),
      );

    await tx.insert(workTaskEvent).values({
      companyId: scope.companyId,
      taskId: existing.id,
      actorId: scope.userId,
      eventType: "task_deleted",
      payload: { title: existing.title },
    });
  });
}

export async function getWorkTaskDetail(
  db: DbClient,
  scope: ReportScope,
  taskId: string,
): Promise<{
  task: WorkTaskDto;
  comments: WorkTaskCommentDto[];
  events: WorkTaskEventDto[];
}> {
  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);
    const [taskRow] = await tx
      .select()
      .from(workTask)
      .where(
        and(
          eq(workTask.companyId, scope.companyId),
          eq(workTask.id, taskId),
          isNull(workTask.deletedAt),
        ),
      );
    if (!taskRow) throw new WorkHubNotFoundError("Task not found.");

    const [commentRows, eventRows] = await Promise.all([
      tx
        .select()
        .from(workTaskComment)
        .where(
          and(
            eq(workTaskComment.companyId, scope.companyId),
            eq(workTaskComment.taskId, taskId),
            isNull(workTaskComment.deletedAt),
          ),
        )
        .orderBy(asc(workTaskComment.createdAt)),
      tx
        .select()
        .from(workTaskEvent)
        .where(
          and(
            eq(workTaskEvent.companyId, scope.companyId),
            eq(workTaskEvent.taskId, taskId),
          ),
        )
        .orderBy(desc(workTaskEvent.seq))
        .limit(40),
    ]);

    const comments: WorkTaskCommentDto[] = commentRows.map((c) => ({
      id: c.id,
      taskId: c.taskId,
      authorId: c.authorId,
      authorName: memberMap.get(c.authorId)?.name ?? c.authorId.slice(0, 8),
      body: c.body,
      createdAt: c.createdAt.toISOString(),
    }));

    const events: WorkTaskEventDto[] = eventRows.map((e) => ({
      id: e.id,
      seq: Number(e.seq),
      taskId: e.taskId,
      actorId: e.actorId,
      actorName:
        e.actorId === "system:auto"
          ? "Auto-Tasks"
          : (memberMap.get(e.actorId)?.name ?? e.actorId.slice(0, 8)),
      eventType: e.eventType,
      payload: e.payload ?? {},
      createdAt: e.createdAt.toISOString(),
    }));

    return {
      task: toWorkTaskDto(
        taskRow,
        memberMap,
        new Map([[taskRow.id, comments.length]]),
      ),
      comments,
      events,
    };
  });
}

export async function addWorkTaskComment(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
  taskId: string,
  body: string,
): Promise<WorkTaskCommentDto> {
  if (!canWriteWorkTasks(rawRole)) {
    throw new WorkHubPermissionError(
      "Read-only roles cannot comment on tasks.",
    );
  }
  const clean = body.trim();
  if (!clean) throw new WorkHubValidationError("Comment cannot be empty.");

  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);
    const [existing] = await tx
      .select({ id: workTask.id })
      .from(workTask)
      .where(
        and(
          eq(workTask.companyId, scope.companyId),
          eq(workTask.id, taskId),
          isNull(workTask.deletedAt),
        ),
      );
    if (!existing) throw new WorkHubNotFoundError("Task not found.");

    const [inserted] = await tx
      .insert(workTaskComment)
      .values({
        companyId: scope.companyId,
        taskId,
        authorId: scope.userId,
        body: clean,
      })
      .returning();

    if (!inserted) throw new Error("Failed to insert comment");

    await tx.insert(workTaskEvent).values({
      companyId: scope.companyId,
      taskId,
      actorId: scope.userId,
      eventType: "comment_added",
      payload: { commentId: inserted.id },
    });

    return {
      id: inserted.id,
      taskId: inserted.taskId,
      authorId: inserted.authorId,
      authorName:
        memberMap.get(inserted.authorId)?.name ?? inserted.authorId.slice(0, 8),
      body: inserted.body,
      createdAt: inserted.createdAt.toISOString(),
    };
  });
}

export async function upsertTaskRoutingRule(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
  input: {
    signalType: WorkSignalType;
    targetRole: WorkRoutableRole;
    targetUserId?: string | null;
    defaultPriority: "low" | "medium" | "high" | "urgent";
    enabled: boolean;
  },
): Promise<TaskRoutingRuleDto> {
  if (!canManageAllWorkTasks(rawRole)) {
    throw new WorkHubPermissionError(
      "Only owners and admins can configure task routing rules.",
    );
  }

  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);
    if (input.targetUserId && !memberMap.has(input.targetUserId)) {
      throw new WorkHubValidationError(
        "Target user must be an active member of this company.",
      );
    }

    const [saved] = await tx
      .insert(taskRoutingRule)
      .values({
        companyId: scope.companyId,
        signalType: input.signalType,
        targetRole: input.targetRole,
        targetUserId: input.targetUserId ?? null,
        defaultPriority: input.defaultPriority,
        enabled: input.enabled,
        updatedBy: scope.userId,
      })
      .onConflictDoUpdate({
        target: [taskRoutingRule.companyId, taskRoutingRule.signalType],
        set: {
          targetRole: input.targetRole,
          targetUserId: input.targetUserId ?? null,
          defaultPriority: input.defaultPriority,
          enabled: input.enabled,
          updatedBy: scope.userId,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!saved) throw new Error("Failed to save routing rule");

    await tx.insert(workTaskEvent).values({
      companyId: scope.companyId,
      taskId: null,
      actorId: scope.userId,
      eventType: "routing_rule_updated",
      payload: {
        signalType: saved.signalType,
        targetRole: saved.targetRole,
      },
    });

    return {
      signalType: saved.signalType as WorkSignalType,
      targetRole: saved.targetRole as WorkRoutableRole,
      targetUserId: saved.targetUserId ?? null,
      defaultPriority:
        saved.defaultPriority as TaskRoutingRuleDto["defaultPriority"],
      enabled: saved.enabled,
    };
  });
}

export async function saveTaskViewPref(
  db: DbClient,
  scope: ReportScope,
  activeView: "board" | "list" | "my_day" | "team",
  filters: Record<string, unknown>,
): Promise<void> {
  await withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    await tx
      .insert(taskViewPref)
      .values({
        companyId: scope.companyId,
        userId: scope.userId,
        activeView,
        filters,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [taskViewPref.companyId, taskViewPref.userId],
        set: {
          activeView,
          filters,
          updatedAt: new Date(),
        },
      });
  });
}

/**
 * Owner Team workload view — returns task counts ONLY (open, overdue, completedToday).
 * Strictly zero financial amounts or revenue figures.
 */
export async function getOwnerTeamSummary(
  db: DbClient,
  scope: ReportScope,
  rawRole: string | null | undefined,
  now = new Date(),
): Promise<WorkMemberSummaryDto[]> {
  if (!canManageAllWorkTasks(rawRole)) {
    throw new WorkHubPermissionError(
      "Team workload summary is only available to owners and admins.",
    );
  }
  const todayIst = toIstDate(now);

  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const memberMap = await loadCompanyMembersInTx(tx, scope.companyId);
    const taskRows = await tx
      .select()
      .from(workTask)
      .where(
        and(
          eq(workTask.companyId, scope.companyId),
          isNull(workTask.deletedAt),
        ),
      );

    const counters = new Map<
      string,
      { openCount: number; overdueCount: number; completedTodayCount: number }
    >();
    for (const m of memberMap.values()) {
      counters.set(m.userId, {
        openCount: 0,
        overdueCount: 0,
        completedTodayCount: 0,
      });
    }

    for (const t of taskRows) {
      if (!t.assigneeId || !counters.has(t.assigneeId)) continue;
      const bucket = counters.get(t.assigneeId)!;
      if (t.status === "done") {
        if (t.completedAt && toIstDate(t.completedAt) === todayIst) {
          bucket.completedTodayCount += 1;
        }
      } else {
        bucket.openCount += 1;
        if (t.dueDate && String(t.dueDate) < todayIst) {
          bucket.overdueCount += 1;
        }
      }
    }

    return Array.from(memberMap.values()).map((m) => {
      const c = counters.get(m.userId)!;
      return {
        userId: m.userId,
        name: m.name,
        email: m.email,
        role: m.role,
        openCount: c.openCount,
        overdueCount: c.overdueCount,
        completedTodayCount: c.completedTodayCount,
      };
    });
  });
}

export async function getCompanyWorkEventsSince(
  db: DbClient,
  scope: Pick<ReportScope, "companyId" | "userId">,
  sinceSeq: number,
  limit = 50,
): Promise<{ maxSeq: number; events: WorkTaskEventDto[] }> {
  return withTenantTx(db, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx
      .select()
      .from(workTaskEvent)
      .where(
        and(
          eq(workTaskEvent.companyId, scope.companyId),
          gt(workTaskEvent.seq, sinceSeq),
        ),
      )
      .orderBy(asc(workTaskEvent.seq))
      .limit(limit);

    let maxSeq = sinceSeq;
    const events: WorkTaskEventDto[] = rows.map((r) => {
      const seq = Number(r.seq);
      if (seq > maxSeq) maxSeq = seq;
      return {
        id: r.id,
        seq,
        taskId: r.taskId,
        actorId: r.actorId,
        actorName: r.actorId,
        eventType: r.eventType,
        payload: r.payload ?? {},
        createdAt: r.createdAt.toISOString(),
      };
    });

    return { maxSeq, events };
  });
}
