import { getActiveClockNow } from "@indisoftpro/db";

export interface DemoCommunicationRecord {
  id: string;
  channel: "email" | "whatsapp" | "sms";
  recipient: string;
  subject?: string | null;
  voucherNumber?: string | null;
  companyName?: string | null;
  summary: string;
  recordedAt: string;
}

const demoSink: DemoCommunicationRecord[] = [];
let forceDemoMock = false;

/**
 * Forces communication channels into local mock sink mode (for showcase demo scripts & tests)
 * regardless of whether provider credentials exist in `.env`.
 */
export function setDemoCommunicationForceMock(enabled: boolean): void {
  forceDemoMock = enabled;
}

export function isDemoCommunicationSinkTarget(
  recipient?: string | null,
): boolean {
  if (forceDemoMock) return true;
  if (!recipient) return false;
  const normalized = recipient.trim().toLowerCase();
  return (
    normalized.endsWith(".example") ||
    normalized.includes("@aranya.demo.example") ||
    normalized.includes("@sharma.demo.example") ||
    normalized.includes(".demo.example")
  );
}

export function recordDemoCommunication(
  record: Omit<DemoCommunicationRecord, "id" | "recordedAt">,
): DemoCommunicationRecord {
  const entry: DemoCommunicationRecord = {
    id: `demo_${record.channel}_${demoSink.length + 1}`,
    recordedAt: getActiveClockNow().toISOString(),
    ...record,
  };
  demoSink.push(entry);
  return entry;
}

export function listDemoCommunications(): DemoCommunicationRecord[] {
  return [...demoSink];
}

export function clearDemoCommunications(): void {
  demoSink.length = 0;
}
