export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskStatus = "pending" | "in_progress" | "completed" | "cancelled";

export interface VoucherFollowUpTask {
  id: string;
  companyId: string;
  voucherId: string;
  voucherNumber: string;
  assigneeUserId: string;
  assigneeName: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  title: string;
  notes?: string;
  createdAt: string;
  completedAt?: string;
}

const taskStore = new Map<string, VoucherFollowUpTask>();

export function createFollowUpTask(
  task: Omit<VoucherFollowUpTask, "id" | "createdAt" | "status">,
): VoucherFollowUpTask {
  const id = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const created: VoucherFollowUpTask = {
    ...task,
    id,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  taskStore.set(id, created);
  return created;
}

export function listFollowUpTasks(
  companyId: string,
  voucherId?: string,
): VoucherFollowUpTask[] {
  const all = Array.from(taskStore.values()).filter(
    (t) => t.companyId === companyId,
  );
  if (voucherId) {
    return all.filter((t) => t.voucherId === voucherId);
  }
  return all;
}

export function updateFollowUpTaskStatus(
  taskId: string,
  status: TaskStatus,
): VoucherFollowUpTask | null {
  const existing = taskStore.get(taskId);
  if (!existing) return null;
  const updated: VoucherFollowUpTask = {
    ...existing,
    status,
    completedAt: status === "completed" ? new Date().toISOString() : undefined,
  };
  taskStore.set(taskId, updated);
  return updated;
}
