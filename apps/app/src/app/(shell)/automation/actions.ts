"use server";

import { revalidatePath } from "next/cache";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createAutomationService,
  type ActivityRow,
  type AuditChainCheckResult,
  type ChecklistItem,
  type JobInput,
  type JobRunRow,
  type NotificationRow,
  type ReminderDraftRow,
  type ReminderRuleInput,
  type ReminderRuleRow,
  type ScheduledJobRow,
} from "@indisoftpro/services/automation";
import {
  archiveNotification,
  getNotificationCounts,
  getNotificationPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  resolveInlineNotificationApproval,
  updateNotificationPreference,
  type EmailDeliveryMode,
  type NotificationCategory,
  type NotificationCounts,
  type NotificationFeedItem,
  type NotificationFilter,
  type NotificationPreferenceItem,
} from "@indisoftpro/services/notifications";
import type { Tenant } from "@/lib/tenant-context";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import type { ServerActionResult } from "../vouchers/actions";

const automation = createAutomationService();

const BLOCK_MESSAGES: Record<
  "signed-out" | "no-company" | "not-a-member",
  string
> = {
  "signed-out": "You are signed out. Sign in to continue.",
  "no-company": "No company is attached to this account.",
  "not-a-member": "You are not a member of this company.",
};

type Gate =
  | { ok: true; tenant: Tenant; scope: ReportScope }
  | { ok: false; error: string; code: string };

function periodOf(): Period {
  const today = new Date().toISOString().slice(0, 10);
  return { key: "custom", from: today, to: today };
}

async function gate(write: boolean): Promise<Gate> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: BLOCK_MESSAGES[resolved.block],
      code: resolved.block.toUpperCase(),
    };
  }
  if (write && resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "View-only role cannot change automations.",
      code: "ROLE_FORBIDDEN",
    };
  }
  return {
    ok: true,
    tenant: resolved.tenant,
    scope: reportScope(resolved.tenant, periodOf()),
  };
}

function failure(error: unknown, fallback: string, code: string) {
  return {
    ok: false as const,
    error: error instanceof Error ? error.message : fallback,
    code,
  };
}

export type AutomationOverview = {
  jobs: ScheduledJobRow[];
  runs: JobRunRow[];
  rules: ReminderRuleRow[];
  drafts: ReminderDraftRow[];
  notifications: NotificationRow[];
  unread: number;
  checklist: ChecklistItem[];
  canWrite: boolean;
};

export async function getAutomationOverviewAction(): Promise<
  ServerActionResult<AutomationOverview>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const [jobs, runs, rules, drafts, notifications, unread, checklist] =
      await Promise.all([
        automation.listJobs(access.scope),
        automation.listRuns(access.scope),
        automation.listRules(access.scope),
        automation.listDrafts(access.scope),
        automation.listNotifications(access.scope),
        automation.unreadCount(access.scope),
        automation.checklist(access.scope),
      ]);
    return {
      ok: true,
      data: {
        jobs,
        runs,
        rules,
        drafts,
        notifications,
        unread,
        checklist,
        canWrite: access.tenant.role !== "viewer",
      },
    };
  } catch (error) {
    return failure(error, "Automation could not be read.", "READ_FAILED");
  }
}

export async function createJobAction(
  input: JobInput,
): Promise<ServerActionResult<{ id: string }>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await automation.createJob(access.scope, input);
    revalidatePath("/automation");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "The job could not be created.", "CREATE_FAILED");
  }
}

export async function setJobStatusAction(
  id: string,
  status: "active" | "paused",
): Promise<ServerActionResult<null>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    await automation.setJobStatus(access.scope, id, status);
    revalidatePath("/automation");
    return { ok: true, data: null };
  } catch (error) {
    return failure(error, "The job could not be changed.", "UPDATE_FAILED");
  }
}

export async function runJobNowAction(
  id: string,
): Promise<ServerActionResult<JobRunRow>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await automation.runJobNow(access.scope, id);
    revalidatePath("/automation");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "The job could not run.", "RUN_FAILED");
  }
}

export async function retryRunAction(
  runId: string,
): Promise<ServerActionResult<JobRunRow>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await automation.retryRun(access.scope, runId);
    revalidatePath("/automation");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "The run could not be retried.", "RETRY_FAILED");
  }
}

export async function createReminderRuleAction(
  input: ReminderRuleInput,
): Promise<ServerActionResult<{ id: string }>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await automation.createRule(access.scope, input);
    revalidatePath("/automation");
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "The reminder rule could not be saved.",
      "CREATE_FAILED",
    );
  }
}

export async function approveReminderRuleAction(
  id: string,
): Promise<ServerActionResult<null>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    await automation.approveRule(access.scope, id);
    revalidatePath("/automation");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The template could not be approved.",
      "UPDATE_FAILED",
    );
  }
}

export async function setReminderRuleActiveAction(
  id: string,
  active: boolean,
): Promise<ServerActionResult<null>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    await automation.setRuleActive(access.scope, id, active);
    revalidatePath("/automation");
    return { ok: true, data: null };
  } catch (error) {
    return failure(error, "The rule could not be changed.", "UPDATE_FAILED");
  }
}

export async function sweepRemindersAction(): Promise<
  ServerActionResult<{ created: number }>
> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await automation.sweepReminders(access.scope);
    revalidatePath("/automation");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "Reminders could not be drafted.", "RUN_FAILED");
  }
}

export async function sendReminderAction(
  id: string,
): Promise<ServerActionResult<{ transport: string; link?: string }>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await automation.sendDraft(access.scope, id);
    revalidatePath("/automation");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "The reminder could not be sent.", "SEND_FAILED");
  }
}

export async function discardReminderAction(
  id: string,
): Promise<ServerActionResult<null>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    await automation.discardDraft(access.scope, id);
    revalidatePath("/automation");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The reminder could not be discarded.",
      "UPDATE_FAILED",
    );
  }
}

export async function markNotificationReadAction(
  id: string,
): Promise<ServerActionResult<null>> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    await markNotificationRead(access.scope, id);
    revalidatePath("/notifications");
    revalidatePath("/automation");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The notice could not be marked read.",
      "UPDATE_FAILED",
    );
  }
}

export async function markAllNotificationsReadAction(): Promise<
  ServerActionResult<null>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    await markAllNotificationsRead(access.scope);
    revalidatePath("/notifications");
    revalidatePath("/automation");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The notices could not be marked read.",
      "UPDATE_FAILED",
    );
  }
}

export async function getNotificationsFeedAction(options?: {
  filter?: NotificationFilter;
  category?: NotificationCategory | "all";
  limit?: number;
}): Promise<
  ServerActionResult<{
    items: NotificationFeedItem[];
    counts: NotificationCounts;
    canWrite: boolean;
  }>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const [items, counts] = await Promise.all([
      listNotifications(access.scope, options),
      getNotificationCounts(access.scope),
    ]);
    return {
      ok: true,
      data: {
        items,
        counts,
        canWrite: access.tenant.role !== "viewer",
      },
    };
  } catch (error) {
    return failure(
      error,
      "The notification inbox could not be loaded.",
      "READ_FAILED",
    );
  }
}

export async function archiveNotificationAction(
  id: string,
): Promise<ServerActionResult<null>> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    await archiveNotification(access.scope, id);
    revalidatePath("/notifications");
    revalidatePath("/automation");
    return { ok: true, data: null };
  } catch (error) {
    return failure(error, "The notice could not be archived.", "UPDATE_FAILED");
  }
}

export async function resolveNotificationApprovalAction(input: {
  notificationId: string;
  action: "approve" | "return";
  comment?: string;
}): Promise<
  ServerActionResult<{
    resolution: "approved" | "returned";
    poStatus: string;
    poNumber: string;
  }>
> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const res = await resolveInlineNotificationApproval(access.scope, input);
    revalidatePath("/notifications");
    revalidatePath("/purchases/orders");
    revalidatePath("/automation");
    return {
      ok: true,
      data: {
        resolution: res.resolution,
        poStatus: res.approvalState.status,
        poNumber: res.approvalState.poNumber,
      },
    };
  } catch (error) {
    return failure(
      error,
      "Approval action could not be completed.",
      "APPROVAL_FAILED",
    );
  }
}

export async function getNotificationPreferencesAction(): Promise<
  ServerActionResult<NotificationPreferenceItem[]>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const prefs = await getNotificationPreferences(access.scope);
    return { ok: true, data: prefs };
  } catch (error) {
    return failure(
      error,
      "Notification preferences could not be loaded.",
      "READ_FAILED",
    );
  }
}

export async function updateNotificationPreferenceAction(input: {
  category: NotificationCategory;
  inAppEnabled: boolean;
  emailMode: EmailDeliveryMode;
}): Promise<ServerActionResult<NotificationPreferenceItem>> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const updated = await updateNotificationPreference(access.scope, input);
    revalidatePath("/notifications");
    return { ok: true, data: updated };
  } catch (error) {
    return failure(
      error,
      "Notification preference could not be saved.",
      "UPDATE_FAILED",
    );
  }
}

export async function getActivityAction(filters: {
  entityType?: string;
  action?: string;
  from?: string;
  to?: string;
}): Promise<ServerActionResult<ActivityRow[]>> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const data = await automation.listActivity(access.scope, filters);
    return { ok: true, data };
  } catch (error) {
    return failure(error, "Activity could not be read.", "READ_FAILED");
  }
}

export async function verifyActivitySequenceAction(): Promise<
  ServerActionResult<AuditChainCheckResult>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const data = await automation.verifyActivityChain(access.scope);
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "Audit sequence could not be verified.",
      "VERIFY_FAILED",
    );
  }
}

export async function getSetupChecklistAction(): Promise<
  ServerActionResult<ChecklistItem[]>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    return { ok: true, data: await automation.checklist(access.scope) };
  } catch (error) {
    return failure(
      error,
      "The setup checklist could not be read.",
      "READ_FAILED",
    );
  }
}
