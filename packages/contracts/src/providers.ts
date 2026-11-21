import { randomUUID } from "node:crypto";
import { z } from "zod";
import { type IsoDate } from "./common";

// ---------------------------------------------------------------------------
// Clock — pins time so tests and the demo seed are deterministic.
// ---------------------------------------------------------------------------

export interface Clock {
  now(): Date;
  /** Today in Asia/Kolkata as YYYY-MM-DD (D7). */
  today(): IsoDate;
}

const KOLKATA = "Asia/Kolkata";

function kolkataDate(date: Date): IsoDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: KOLKATA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const systemClock: Clock = {
  now: () => new Date(),
  today: () => kolkataDate(new Date()),
};

/** Test/seed clock frozen at an instant. */
export function fixedClock(iso: string): Clock {
  const instant = new Date(iso);
  return {
    now: () => instant,
    today: () => kolkataDate(instant),
  };
}

export interface ClockStore {
  getStore(): Clock | undefined;
  run<T>(clock: Clock, fn: () => T): T;
}

const GLOBAL_CLOCK_STORE_KEY = Symbol.for("indisoftpro.clockStore");
const GLOBAL_CLOCK_FALLBACK_KEY = Symbol.for("indisoftpro.clockFallbackStack");

function getGlobalSymbols(): Record<symbol, unknown> {
  return globalThis as Record<symbol, unknown>;
}

function getClockFallbackStack(): Clock[] {
  const g = getGlobalSymbols();
  if (!Array.isArray(g[GLOBAL_CLOCK_FALLBACK_KEY])) {
    g[GLOBAL_CLOCK_FALLBACK_KEY] = [];
  }
  return g[GLOBAL_CLOCK_FALLBACK_KEY] as Clock[];
}

/**
 * Registers an async-context-aware store (e.g., Node AsyncLocalStorage in `@indisoftpro/db`)
 * without importing Node-only builtins in browser bundles.
 */
export function registerClockStore(store: ClockStore): void {
  getGlobalSymbols()[GLOBAL_CLOCK_STORE_KEY] = store;
}

export function getActiveClock(): Clock {
  const store = getGlobalSymbols()[GLOBAL_CLOCK_STORE_KEY] as
    ClockStore | undefined;
  const fromStore = store?.getStore();
  if (fromStore) return fromStore;
  const stack = getClockFallbackStack();
  return stack[stack.length - 1] ?? systemClock;
}

/**
 * Runs `fn` with `clock` active for all calls to `getActiveClock()` / `getActiveClockNow()`.
 * Defaults to `systemClock` outside any `withClock(...)` scope.
 */
export function withClock<T>(clock: Clock, fn: () => T): T {
  const store = getGlobalSymbols()[GLOBAL_CLOCK_STORE_KEY] as
    ClockStore | undefined;
  if (store) {
    return store.run(clock, fn);
  }
  const stack = getClockFallbackStack();
  stack.push(clock);
  let popped = false;
  const pop = () => {
    if (!popped) {
      popped = true;
      stack.pop();
    }
  };
  try {
    const result = fn();
    if (
      result !== null &&
      typeof result === "object" &&
      "finally" in result &&
      typeof (result as { finally?: unknown }).finally === "function"
    ) {
      return (result as unknown as Promise<unknown>).finally(pop) as T;
    }
    pop();
    return result;
  } catch (err) {
    pop();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// NotificationSink — reminders are DRAFTS. Nothing leaves the device without
// the owner approving it, so the sink never sends, it only records.
// ---------------------------------------------------------------------------

export const notificationSchema = z.object({
  kind: z.enum(["payment_reminder", "activity", "system"]),
  companyId: z.string().uuid(),
  userId: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  severity: z.enum(["info", "warning", "critical"]).default("info"),
  href: z.string().nullable().optional(),
  /** Voucher or party the notification is about, for the Activity page. */
  relatedId: z.string().uuid().nullable().optional(),
  /**
   * Always true for outbound notifications. The product shows "Needs your
   * approval" and the owner sends it by hand; no sink may auto-deliver.
   */
  requiresApproval: z.boolean().default(true),
});

export type NotificationInput = z.input<typeof notificationSchema>;
export type Notification = z.infer<typeof notificationSchema>;

export interface NotificationRecord extends Notification {
  id: string;
  createdAt: Date;
  status: "draft" | "approved" | "declined";
}

export interface NotificationSink {
  /** Records a draft notification. Returns the stored record. */
  record(input: NotificationInput): Promise<NotificationRecord>;
  /** Owner approved it in the notification centre. Only then may it be delivered. */
  approve(id: string): Promise<NotificationRecord>;
  decline(id: string): Promise<NotificationRecord>;
  list(companyId: string, limit?: number): Promise<NotificationRecord[]>;
}

/** No-op sink: records nothing, lists nothing. Safe default for lanes that only read. */
export const noopNotificationSink: NotificationSink = {
  async record(input) {
    const parsed = notificationSchema.parse(input);
    return {
      ...parsed,
      id: randomUUID(),
      createdAt: new Date(0),
      status: "draft",
    };
  },
  async approve(id) {
    throw new Error(`Notification ${id} was never recorded by the no-op sink`);
  },
  async decline(id) {
    throw new Error(`Notification ${id} was never recorded by the no-op sink`);
  },
  async list() {
    return [];
  },
};

/** In-memory sink for unit tests. Never wire this into a product route. */
export function createInMemoryNotificationSink(clock: Clock = systemClock) {
  const records = new Map<string, NotificationRecord>();
  const sink: NotificationSink = {
    async record(input) {
      const parsed = notificationSchema.parse(input);
      const record: NotificationRecord = {
        ...parsed,
        id: randomUUID(),
        createdAt: clock.now(),
        status: "draft",
      };
      records.set(record.id, record);
      return record;
    },
    async approve(id) {
      const record = records.get(id);
      if (!record) throw new Error(`Unknown notification ${id}`);
      const approved = { ...record, status: "approved" as const };
      records.set(id, approved);
      return approved;
    },
    async decline(id) {
      const record = records.get(id);
      if (!record) throw new Error(`Unknown notification ${id}`);
      const declined = { ...record, status: "declined" as const };
      records.set(id, declined);
      return declined;
    },
    async list(companyId, limit = 50) {
      return [...records.values()]
        .filter((r) => r.companyId === companyId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit);
    },
  };
  return sink;
}

// ---------------------------------------------------------------------------
// EInvoiceProvider / EWayBillProvider — MOCK ONLY in V1.
// Live IRP filing needs GSP/NIC credentials and a registered GSTIN, so it is
// out of scope. Every result carries isMock: true and the UI must show MOCK.
// ---------------------------------------------------------------------------

export type EInvoiceStatus =
  | "not_required"
  | "ready"
  | "pending_approval"
  | "submitted"
  | "acked"
  | "failed"
  | "cancelled";

export const eInvoiceRequestSchema = z.object({
  companyId: z.string().uuid(),
  voucherId: z.string().uuid(),
  /** The internal document payload. The IRP field mapping is Lane E's job. */
  payload: z.record(z.string(), z.unknown()),
  /**
   * Filing without owner approval is forbidden. A provider must refuse when
   * this is false, even the mock one.
   */
  approvedBy: z.string().min(1),
});

export interface EInvoiceRequest {
  companyId: string;
  voucherId: string;
  payload: Record<string, unknown>;
  approvedBy: string;
}

export interface EInvoiceResult {
  irn: string | null;
  ackNo: string | null;
  ackDate: IsoDate | null;
  status: EInvoiceStatus;
  qrCode: string | null;
  provider: "mock" | "live";
  isMock: true;
  /** Set when status is "failed"; never invent an NIC error code. */
  error: string | null;
}

export interface EInvoiceCancelRequest {
  irn: string;
  reason: string;
  cancelDate: IsoDate;
  approvedBy: string;
}

export interface EWayBillRequest {
  companyId: string;
  voucherId: string;
  irn: string | null;
  transporterId: string | null;
  vehicleNo: string | null;
  distanceKm: number | null;
  approvedBy: string;
}

export interface EWayBillResult {
  ewbNo: string | null;
  validFrom: IsoDate | null;
  validUntil: IsoDate | null;
  status: "ready" | "pending_approval" | "generated" | "failed" | "cancelled";
  provider: "mock" | "live";
  isMock: true;
  error: string | null;
}

export interface EInvoiceProvider {
  readonly isMock: true;
  generate(request: EInvoiceRequest): Promise<EInvoiceResult>;
  cancel(request: EInvoiceCancelRequest): Promise<EInvoiceResult>;
  /** Deterministic retry: the same voucherId always yields the same IRN. */
  retry(request: EInvoiceRequest): Promise<EInvoiceResult>;
  generateEWayBill(request: EWayBillRequest): Promise<EWayBillResult>;
}

const HEX = "0123456789abcdef";

/** Deterministic FNV-1a + LCG so a retry of the same voucher yields the same id. */
function deterministicId(seed: string, length: number): string {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    state ^= seed.charCodeAt(i);
    state = Math.imul(state, 16777619) >>> 0;
  }
  let out = "";
  while (out.length < length) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    out += HEX[state % 16];
  }
  return out;
}

function mockIrn(voucherId: string): string {
  const h = deterministicId(`irn:${voucherId}`, 32);
  const d = deterministicId(`ack:${voucherId}`, 16);
  return `${h}${d}`.slice(0, 64);
}

function mockAckNo(voucherId: string): string {
  return deterministicId(`ackno:${voucherId}`, 15);
}

/**
 * Mock provider. Deterministic, offline, visibly MOCK. It refuses unapproved
 * filing exactly like a real provider must, so the approval flow is exercised
 * in tests rather than discovered in production.
 */
export function createMockEInvoiceProvider(
  clock: Clock = systemClock,
): EInvoiceProvider {
  const cancelled = new Set<string>();

  function ackFor(request: EInvoiceRequest): EInvoiceResult {
    const irn = mockIrn(request.voucherId);
    if (cancelled.has(irn)) {
      return {
        irn,
        ackNo: null,
        ackDate: null,
        status: "cancelled",
        qrCode: null,
        provider: "mock",
        isMock: true,
        error: null,
      };
    }
    return {
      irn,
      ackNo: mockAckNo(request.voucherId),
      ackDate: clock.today(),
      status: "acked",
      qrCode: `MOCK-QR:${irn}`,
      provider: "mock",
      isMock: true,
      error: null,
    };
  }

  return {
    isMock: true,
    async generate(request) {
      eInvoiceRequestSchema.parse(request);
      return ackFor(request);
    },
    async cancel(request) {
      if (!request.approvedBy) {
        throw new Error("Cancellation requires owner approval");
      }
      cancelled.add(request.irn);
      return {
        irn: request.irn,
        ackNo: null,
        ackDate: null,
        status: "cancelled",
        qrCode: null,
        provider: "mock",
        isMock: true,
        error: null,
      };
    },
    async retry(request) {
      eInvoiceRequestSchema.parse(request);
      return ackFor(request);
    },
    async generateEWayBill(request) {
      if (!request.approvedBy) {
        return {
          ewbNo: null,
          validFrom: null,
          validUntil: null,
          status: "pending_approval",
          provider: "mock",
          isMock: true,
          error: null,
        };
      }
      const seed = request.irn ?? request.voucherId;
      return {
        ewbNo: deterministicId(`ewb:${seed}`, 12),
        validFrom: clock.today(),
        // Validity depends on distance and consignment value, which is a statutory
        // rule. It is UNRESOLVED in docs/ca-signoff.md, so the mock leaves it null
        // rather than inventing a number of days.
        validUntil: null,
        status: "generated",
        provider: "mock",
        isMock: true,
        error: null,
      };
    },
  };
}
