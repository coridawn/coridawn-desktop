import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const plan = pgTable("plan", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(), // "starter" | "growth" | "pro" | "scale"
  displayName: text("display_name").notNull(),
  badge: text("badge"),
  description: text("description"),
  promoAmount: numeric("promo_amount", { precision: 18, scale: 2 }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const planPrice = pgTable("plan_price", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plan.id, { onDelete: "cascade" }),
  interval: text("interval").notNull(), // "monthly" | "yearly"
  amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("INR"),
  isTaxInclusive: boolean("is_tax_inclusive").notNull().default(false),
  cashfreePlanId: text("cashfree_plan_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const planLimit = pgTable("plan_limit", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plan.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  value: numeric("value", { precision: 18, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const planFeature = pgTable("plan_feature", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plan.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const subscription = pgTable("subscription", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plan.id),
  interval: text("interval").notNull().default("monthly"),
  status: text("status").notNull().default("trialing"), // setup, trialing, active, past_due, locked, expired, canceled
  setupEndsAt: timestamp("setup_ends_at", { withTimezone: true }),
  trialEndsAt: timestamp("trial_ends_at"),
  currentPeriodStart: timestamp("current_period_start"),
  currentPeriodEnd: timestamp("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  promoApplied: boolean("promo_applied").notNull().default(false),
  promoPlanName: text("promo_plan_name"),
  paymentMethodFingerprint: text("payment_method_fingerprint"),
  upiVpaHash: text("upi_vpa_hash"),
  cashfreeSubscriptionId: text("cashfree_subscription_id"),
  cashfreeCustomerId: text("cashfree_customer_id"),
  graceEndsAt: timestamp("grace_ends_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const billingEvent = pgTable("billing_event", {
  id: uuid("id").primaryKey().defaultRandom(),
  providerEventId: text("provider_event_id").notNull().unique(),
  eventType: text("event_type").notNull(),
  rawPayload: jsonb("raw_payload").notNull(),
  receivedAt: timestamp("received_at").notNull().defaultNow(),
  processedAt: timestamp("processed_at"),
  result: text("result"),
});

export const billingInvoice = pgTable("billing_invoice", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull(),
  invoiceNumber: text("invoice_number").notNull().unique(),
  amount: text("amount").notNull(),
  taxAmount: text("tax_amount").notNull().default("0.00"),
  status: text("status").notNull().default("paid"),
  paidAt: timestamp("paid_at"),
  periodStart: text("period_start"),
  periodEnd: text("period_end"),
  promoApplied: boolean("promo_applied").notNull().default(false),
  gstin: text("gstin"),
  planName: text("plan_name"),
  paymentMethod: text("payment_method"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const billingPromoRedemption = pgTable("billing_promo_redemption", {
  id: uuid("id").primaryKey().defaultRandom(),
  redeemedByCompanyId: uuid("redeemed_by_company_id"),
  userId: text("user_id").notNull(),
  planName: text("plan_name").notNull(),
  paymentMethodFingerprint: text("payment_method_fingerprint"),
  upiVpaHash: text("upi_vpa_hash"),
  gstin: text("gstin"),
  promoAmount: numeric("promo_amount", { precision: 18, scale: 2 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const entitlement = pgTable("entitlement", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plan.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  value: jsonb("value").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
