export type TimelineEventType =
  | "created"
  | "shared_whatsapp"
  | "shared_email"
  | "shared_sms"
  | "reminder_scheduled"
  | "reminder_sent"
  | "viewed"
  | "payment_link_created"
  | "payment_attempted"
  | "paid"
  | "task_assigned"
  | "cancelled";

export interface VoucherTimelineEntry {
  id: string;
  companyId: string;
  voucherId: string;
  eventType: TimelineEventType;
  timestamp: string;
  actor: string;
  title: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

const timelineStore = new Map<string, VoucherTimelineEntry[]>();

export function recordTimelineEvent(
  event: Omit<VoucherTimelineEntry, "id" | "timestamp">,
): VoucherTimelineEntry {
  const id = `tl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry: VoucherTimelineEntry = {
    ...event,
    id,
    timestamp: new Date().toISOString(),
  };

  const key = `${event.companyId}:${event.voucherId}`;
  const existing = timelineStore.get(key) ?? [];
  existing.push(entry);
  timelineStore.set(key, existing);
  return entry;
}

export function getVoucherTimeline(
  companyId: string,
  voucherId: string,
): VoucherTimelineEntry[] {
  const key = `${companyId}:${voucherId}`;
  const list = timelineStore.get(key) ?? [];
  return [...list].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
}
