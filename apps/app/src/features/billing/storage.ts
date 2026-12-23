import type { LaneABillingTierId } from "./tiers";

export interface BillingWebhookEventRecord {
  idempotencyKey: string;
  provider: "cashfree";
  eventType: string;
  providerEventId: string;
  orderId: string | null;
  companyId: string | null;
  signatureVerified: boolean;
  payloadHash: string;
  rawPayload: string;
  status: "received" | "processed" | "ignored" | "failed";
  receivedAt: string;
}

export interface AiCreditLedgerIntent {
  idempotencyKey: string;
  companyId: string;
  source: "cashfree_booster_purchase" | "subscription_grant";
  creditsDelta: number;
  amountInr: string;
  referenceId: string;
  tierId?: LaneABillingTierId;
  createdAt: string;
}

export interface SubscriptionSyncIntent {
  idempotencyKey: string;
  companyId: string;
  tierId: LaneABillingTierId;
  status: "active" | "past_due" | "cancelled" | "paused";
  providerSubscriptionId: string | null;
  orderId: string | null;
  effectiveAt: string;
}

/**
 * Storage adapter boundary owned by Lane A so the Coordinator can wire
 * `billing_webhook_event` + `ai_credit_ledger` persistence during merge.
 */
export interface BillingWebhookStorageAdapter {
  /** Returns true if this idempotency key was already recorded/processed. */
  hasProcessedEvent(idempotencyKey: string): Promise<boolean>;
  /** Records the webhook event atomically; returns `inserted: false` on duplicate key. */
  recordWebhookEvent(
    event: BillingWebhookEventRecord,
  ): Promise<{ inserted: boolean }>;
  /** Applies an atomic AI credit top-up intent (idempotent on `intent.idempotencyKey`). */
  appendCreditLedgerIntent(
    intent: AiCreditLedgerIntent,
  ): Promise<{ applied: boolean }>;
  /** Records a subscription tier/status sync intent for the tenant. */
  syncSubscriptionIntent(
    intent: SubscriptionSyncIntent,
  ): Promise<{ applied: boolean }>;
  /** Updates terminal processing status for an already-recorded webhook event. */
  markEventStatus(
    idempotencyKey: string,
    status: BillingWebhookEventRecord["status"],
  ): Promise<void>;
}

/**
 * Deterministic in-memory adapter for unit tests and local dry runs.
 */
export class InMemoryBillingWebhookStorage
  implements BillingWebhookStorageAdapter
{
  readonly events = new Map<string, BillingWebhookEventRecord>();
  readonly creditLedger = new Map<string, AiCreditLedgerIntent>();
  readonly subscriptionIntents: SubscriptionSyncIntent[] = [];

  async hasProcessedEvent(idempotencyKey: string): Promise<boolean> {
    const existing = this.events.get(idempotencyKey);
    return existing !== undefined && existing.status === "processed";
  }

  async recordWebhookEvent(
    event: BillingWebhookEventRecord,
  ): Promise<{ inserted: boolean }> {
    if (this.events.has(event.idempotencyKey)) {
      return { inserted: false };
    }
    this.events.set(event.idempotencyKey, { ...event });
    return { inserted: true };
  }

  async appendCreditLedgerIntent(
    intent: AiCreditLedgerIntent,
  ): Promise<{ applied: boolean }> {
    if (this.creditLedger.has(intent.idempotencyKey)) {
      return { applied: false };
    }
    this.creditLedger.set(intent.idempotencyKey, { ...intent });
    return { applied: true };
  }

  async syncSubscriptionIntent(
    intent: SubscriptionSyncIntent,
  ): Promise<{ applied: boolean }> {
    this.subscriptionIntents.push({ ...intent });
    return { applied: true };
  }

  async markEventStatus(
    idempotencyKey: string,
    status: BillingWebhookEventRecord["status"],
  ): Promise<void> {
    const existing = this.events.get(idempotencyKey);
    if (existing) {
      this.events.set(idempotencyKey, { ...existing, status });
    }
  }
}
