import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  boolean,
  integer,
  numeric,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { company } from "./company";

/**
 * Customisable print & screen layout templates for invoices/vouchers.
 */
export const voucherLayoutTemplate = pgTable(
  "voucher_layout_template",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    baseTemplateId: text("base_template_id")
      .notNull()
      .default("classic-gst-a4"),
    config: jsonb("config").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("voucher_layout_template_name").on(table.companyId, table.name),
    index("voucher_layout_template_company").on(
      table.companyId,
      table.isDefault,
    ),
  ],
);

/**
 * Saved entry presets ("Save as Preset" / Ctrl+T) for recurring line combinations,
 * default terms, tax-inclusive flags, and layout choices.
 */
export const voucherEntryPreset = pgTable(
  "voucher_entry_preset",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    flowId: text("flow_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    payload: jsonb("payload").notNull(),
    isPinned: boolean("is_pinned").notNull().default(false),
    usageCount: integer("usage_count").notNull().default(0),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("voucher_entry_preset_name").on(
      table.companyId,
      table.flowId,
      table.name,
    ),
    index("voucher_entry_preset_lookup").on(
      table.companyId,
      table.flowId,
      table.isPinned,
    ),
  ],
);

/**
 * Cashfree online payment links generated for sales invoices.
 */
export const voucherPaymentLink = pgTable(
  "voucher_payment_link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id"),
    voucherNumber: text("voucher_number").notNull(),
    partyAccountId: uuid("party_account_id"),
    provider: text("provider").notNull().default("cashfree"),
    externalLinkId: text("external_link_id").notNull(),
    paymentUrl: text("payment_url").notNull(),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    paidAmount: numeric("paid_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    currency: text("currency").notNull().default("INR"),
    status: text("status").notNull().default("active"), // 'active' | 'partially_paid' | 'paid' | 'expired' | 'cancelled'
    allowUpi: boolean("allow_upi").notNull().default(true),
    allowCards: boolean("allow_cards").notNull().default(true),
    allowNetbanking: boolean("allow_netbanking").notNull().default(true),
    receiptVoucherId: uuid("receipt_voucher_id"),
    paidAt: timestamp("paid_at"),
    webhookPayload: jsonb("webhook_payload"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("voucher_payment_link_external").on(
      table.companyId,
      table.externalLinkId,
    ),
    index("voucher_payment_link_voucher").on(table.companyId, table.voucherId),
  ],
);

/**
 * Per-voucher reminder schedule configuration (before due, on due, after due + repeat).
 */
export const voucherReminderSchedule = pgTable(
  "voucher_reminder_schedule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    autoEmailPdfOnPost: boolean("auto_email_pdf_on_post")
      .notNull()
      .default(false),
    repeatEveryDays: integer("repeat_every_days"),
    rules: jsonb("rules").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("voucher_reminder_schedule_voucher").on(
      table.companyId,
      table.voucherId,
    ),
  ],
);

/**
 * Individual scheduled reminder executions for a voucher.
 */
export const voucherReminderJob = pgTable(
  "voucher_reminder_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id").notNull(),
    ruleId: text("rule_id").notNull(),
    channel: text("channel").notNull().default("email"), // 'email' | 'whatsapp'
    scheduledFor: timestamp("scheduled_for").notNull(),
    status: text("status").notNull().default("queued"), // 'queued' | 'sent' | 'failed' | 'cancelled'
    recipient: text("recipient"),
    error: text("error"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("voucher_reminder_job_due").on(table.status, table.scheduledFor),
    index("voucher_reminder_job_voucher").on(table.companyId, table.voucherId),
  ],
);

/**
 * Thumbs-up / thumbs-down feedback on AI line suggestions, ghost lines, and anomaly alerts.
 */
export const aiSuggestionFeedback = pgTable(
  "ai_suggestion_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    flowId: text("flow_id").notNull(),
    suggestionKind: text("suggestion_kind").notNull(), // 'describe_lines' | 'ghost_line' | 'anomaly_check'
    sentiment: text("sentiment").notNull(), // 'up' | 'down'
    context: jsonb("context").notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("ai_suggestion_feedback_company").on(
      table.companyId,
      table.createdAt,
    ),
  ],
);

/**
 * Paid-plan user-defined Custom Document Types with 12-col layout JSON & posting rules.
 */
export const customDocumentType = pgTable(
  "custom_document_type",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category").notNull().default("accounting"), // 'accounting' | 'inventory' | 'memo'
    baseVoucherType: text("base_voucher_type").notNull().default("journal"), // 'journal' | 'payment' | 'receipt' | 'sales' | 'purchase'
    prefix: text("prefix").notNull().default("CDOC"),
    numberingFormat: text("numbering_format")
      .notNull()
      .default("{PREFIX}-{FY}-{SEQ:4}"),
    iconName: text("icon_name").notNull().default("file-text"),
    layoutJson: jsonb("layout_json")
      .notNull()
      .default({ columns: 12, fields: [] }),
    postingRulesJson: jsonb("posting_rules_json").notNull().default({
      mode: "double_entry",
      defaultDebitAccountId: null,
      defaultCreditAccountId: null,
      allowAccountOverride: true,
      amountFieldKey: "amount",
    }),
    blueprintJson: jsonb("blueprint_json"),
    postingGraphJson: jsonb("posting_graph_json"),
    isSystem: boolean("is_system").notNull().default(false),
    schemaVersion: integer("schema_version").notNull().default(1),
    aiGenerated: boolean("ai_generated").notNull().default(false),
    sourceTemplateCode: text("source_template_code"),
    status: text("status").notNull().default("active"), // 'draft' | 'active' | 'archived'
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("uq_custom_document_type_company_code").on(
      table.companyId,
      table.code,
    ),
    index("idx_custom_document_type_company_status").on(
      table.companyId,
      table.status,
    ),
    index("idx_custom_document_type_company_cat").on(
      table.companyId,
      table.category,
    ),
  ],
);
