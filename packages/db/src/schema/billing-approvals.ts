import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

/** Cashfree billing webhook idempotency & audit log (P1-04). */
export const billingWebhookEvent = pgTable(
  "billing_webhook_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    idempotencyKey: text("idempotency_key").notNull(),
    provider: text("provider").notNull().default("cashfree"),
    eventType: text("event_type").notNull(),
    providerEventId: text("provider_event_id").notNull(),
    orderId: text("order_id"),
    companyId: uuid("company_id").references(() => company.id, {
      onDelete: "set null",
    }),
    signatureVerified: boolean("signature_verified").notNull(),
    payloadHash: text("payload_hash").notNull(),
    rawPayload: text("raw_payload").notNull(),
    status: text("status").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("billing_webhook_event_idemp_uidx").on(t.idempotencyKey),
    index("idx_billing_webhook_event_company_received").on(
      t.companyId,
      t.receivedAt,
    ),
    index("idx_billing_webhook_event_order_id").on(t.orderId),
    index("idx_billing_webhook_event_status").on(t.status),
  ],
);

/** Configurable Maker-Checker approval rules per tenant (P6-05). */
export const approvalPolicy = pgTable(
  "approval_policy",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    priority: integer("priority").notNull().default(0),
    voucherTypes: jsonb("voucher_types"),
    minAmountInr: numeric("min_amount_inr", { precision: 18, scale: 2 }),
    backdatedDaysThreshold: integer("backdated_days_threshold"),
    requireOnCreditDebitNotes: boolean("require_on_credit_debit_notes")
      .notNull()
      .default(false),
    requireOnBankOrCashfreePayments: boolean(
      "require_on_bank_or_cashfree_payments",
    )
      .notNull()
      .default(false),
    steps: jsonb("steps").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_approval_policy_company_enabled").on(
      t.companyId,
      t.enabled,
      t.priority,
    ),
  ],
);

/** Maker-Checker approval inbox state machine per voucher (P6-05). */
export const approvalRequest = pgTable(
  "approval_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id").notNull(),
    voucherType: text("voucher_type").notNull(),
    amountInr: numeric("amount_inr", { precision: 18, scale: 2 }).notNull(),
    makerUserId: text("maker_user_id").notNull(),
    status: text("status").notNull(),
    currentLevel: integer("current_level").notNull().default(1),
    steps: jsonb("steps").notNull(),
    matchedPolicyIds: jsonb("matched_policy_ids").notNull().default([]),
    reasons: jsonb("reasons").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_approval_request_company_status").on(
      t.companyId,
      t.status,
      t.updatedAt,
    ),
    index("idx_approval_request_voucher").on(t.companyId, t.voucherId),
  ],
);

/** Append-only immutable Maker-Checker approval action log (P6-05). */
export const approvalActionLog = pgTable(
  "approval_action_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: text("event_id").notNull(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    requestId: uuid("request_id")
      .notNull()
      .references(() => approvalRequest.id, { onDelete: "restrict" }),
    voucherId: uuid("voucher_id").notNull(),
    action: text("action").notNull(),
    fromStatus: text("from_status").notNull(),
    toStatus: text("to_status").notNull(),
    level: integer("level").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    actorRole: text("actor_role").notNull(),
    makerUserId: text("maker_user_id").notNull(),
    comment: text("comment"),
    payloadHash: text("payload_hash").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("approval_action_log_event_uidx").on(t.eventId),
    index("idx_approval_action_log_company_request").on(
      t.companyId,
      t.requestId,
      t.occurredAt,
    ),
  ],
);
