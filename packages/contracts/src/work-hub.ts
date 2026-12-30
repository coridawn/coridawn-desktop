import { z } from "zod";
import { isoDateSchema } from "./common";

export const WORK_TASK_STATUSES = ["todo", "doing", "review", "done"] as const;
export type WorkTaskStatus = (typeof WORK_TASK_STATUSES)[number];

export const WORK_TASK_PRIORITIES = [
  "low",
  "medium",
  "high",
  "urgent",
] as const;
export type WorkTaskPriority = (typeof WORK_TASK_PRIORITIES)[number];

export const WORK_TASK_SOURCES = ["manual", "auto"] as const;
export type WorkTaskSource = (typeof WORK_TASK_SOURCES)[number];

export const WORK_SIGNAL_TYPES = [
  "draft_voucher_confirm",
  "unmatched_bank_row",
  "overdue_receivable",
  "payable_due",
  "low_stock_item",
  "gst_return_due",
  "unallocated_entry",
  "duplicate_charge_review",
] as const;
export type WorkSignalType = (typeof WORK_SIGNAL_TYPES)[number];

export const WORK_ROUTABLE_ROLES = [
  "owner",
  "admin",
  "accountant",
  "staff",
] as const;
export type WorkRoutableRole = (typeof WORK_ROUTABLE_ROLES)[number];

export const WORK_VIEW_MODES = ["board", "list", "my_day", "team"] as const;
export type WorkViewMode = (typeof WORK_VIEW_MODES)[number];

export const workTaskSourceRefSchema = z.object({
  entityType: z.string().min(1).max(64),
  entityId: z.string().min(1).max(128),
  route: z.string().min(1).max(256),
  signalType: z.enum(WORK_SIGNAL_TYPES),
  period: z.string().max(32).optional(),
});
export type WorkTaskSourceRefDto = z.infer<typeof workTaskSourceRefSchema>;

export const workTaskCreateSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(200),
  description: z.string().max(4000).optional().default(""),
  status: z.enum(WORK_TASK_STATUSES).optional().default("todo"),
  priority: z.enum(WORK_TASK_PRIORITIES).optional().default("medium"),
  assigneeId: z.string().min(1).nullable().optional(),
  assigneeRole: z.enum(WORK_ROUTABLE_ROLES).nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  labels: z
    .array(z.string().trim().min(1).max(32))
    .max(8)
    .optional()
    .default([]),
  position: z.number().finite().positive().optional(),
});
export type WorkTaskCreateInput = z.infer<typeof workTaskCreateSchema>;

export const workTaskUpdateSchema = z.object({
  version: z.number().int().min(1),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(4000).optional(),
  status: z.enum(WORK_TASK_STATUSES).optional(),
  priority: z.enum(WORK_TASK_PRIORITIES).optional(),
  assigneeId: z.string().min(1).nullable().optional(),
  assigneeRole: z.enum(WORK_ROUTABLE_ROLES).nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(32)).max(8).optional(),
  position: z.number().finite().positive().optional(),
});
export type WorkTaskUpdateInput = z.infer<typeof workTaskUpdateSchema>;

export const workTaskCommentCreateSchema = z.object({
  body: z.string().trim().min(1, "Comment cannot be empty").max(2000),
});

export const taskRoutingRuleUpdateSchema = z.object({
  signalType: z.enum(WORK_SIGNAL_TYPES),
  targetRole: z.enum(WORK_ROUTABLE_ROLES),
  targetUserId: z.string().min(1).nullable().optional(),
  defaultPriority: z.enum(WORK_TASK_PRIORITIES).optional().default("medium"),
  enabled: z.boolean().optional().default(true),
});

export const workViewPrefUpdateSchema = z.object({
  activeView: z.enum(WORK_VIEW_MODES),
  filters: z
    .object({
      assigneeId: z.string().optional(),
      priority: z.enum(WORK_TASK_PRIORITIES).optional(),
      source: z.enum(WORK_TASK_SOURCES).optional(),
      dueFilter: z.enum(["all", "overdue", "today", "upcoming"]).optional(),
      search: z.string().max(120).optional(),
    })
    .optional()
    .default({}),
});

export interface WorkTaskDto {
  id: string;
  title: string;
  description: string;
  status: WorkTaskStatus;
  priority: WorkTaskPriority;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeRole: string | null;
  dueDate: string | null;
  labels: string[];
  source: WorkTaskSource;
  sourceKey: string | null;
  sourceRef: WorkTaskSourceRefDto | null;
  position: number;
  version: number;
  createdBy: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  commentCount: number;
}

export interface WorkTaskCommentDto {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface WorkTaskEventDto {
  id: string;
  seq: number;
  taskId: string | null;
  actorId: string;
  actorName: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface WorkMemberSummaryDto {
  userId: string;
  name: string;
  email: string | null;
  role: string;
  openCount: number;
  overdueCount: number;
  completedTodayCount: number;
}

export interface TaskRoutingRuleDto {
  signalType: WorkSignalType;
  targetRole: WorkRoutableRole;
  targetUserId: string | null;
  defaultPriority: WorkTaskPriority;
  enabled: boolean;
}
