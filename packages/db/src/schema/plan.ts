import {
  boolean,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const plan = pgTable("plan", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(), // "starter" | "growth" | "pro" | "enterprise"
  displayName: text("display_name").notNull(),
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
  status: text("status").notNull().default("trialing"), // trialing, active, past_due, canceled, expired
  trialEndsAt: timestamp("trial_ends_at"),
  currentPeriodStart: timestamp("current_period_start"),
  currentPeriodEnd: timestamp("current_period_end"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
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
  createdAt: timestamp("created_at").notNull().defaultNow(),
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
