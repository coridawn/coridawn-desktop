import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { company } from "./company";

export const aiChat = pgTable("ai_chat", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  scope: text("scope").notNull().default("company"),
  title: text("title").notNull().default("New conversation"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const aiMessage = pgTable("ai_message", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  chatId: uuid("chat_id")
    .notNull()
    .references(() => aiChat.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  mode: text("mode").notNull().default("rule"),
  outcome: text("outcome").notNull().default("exact"),
  envelope: jsonb("envelope"),
  parts: jsonb("parts"),
  feedback: text("feedback"),
  modelId: text("model_id"),
  ttftMs: integer("ttft_ms"),
  totalMs: integer("total_ms"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const aiToolCall = pgTable("ai_tool_call", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  messageId: uuid("message_id")
    .notNull()
    .references(() => aiMessage.id, { onDelete: "cascade" }),
  tool: text("tool").notNull(),
  input: jsonb("input").notNull(),
  status: text("status").notNull(),
  output: jsonb("output"),
  error: text("error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const aiReport = pgTable(
  "ai_report",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    template: text("template"),
    periodFrom: date("period_from").notNull(),
    periodTo: date("period_to").notNull(),
    shareToken: text("share_token"),
    shareTokenHash: text("share_token_hash"),
    shareExpiresAt: timestamp("share_expires_at", { withTimezone: true }),
    shareLastAccessedAt: timestamp("share_last_accessed_at", {
      withTimezone: true,
    }),
    shareRevokedAt: timestamp("share_revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("ai_report_share_token")
      .on(table.shareToken)
      .where(sql`${table.shareToken} is not null`),
    uniqueIndex("ai_report_share_token_hash_uidx")
      .on(table.shareTokenHash)
      .where(sql`${table.shareTokenHash} is not null`),
  ],
);

export const aiReportBlock = pgTable(
  "ai_report_block",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    reportId: uuid("report_id")
      .notNull()
      .references(() => aiReport.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    kind: text("kind").notNull(),
    text: text("text"),
    tool: text("tool"),
    toolInput: jsonb("tool_input"),
    output: jsonb("output"),
  },
  (table) => [
    unique("ai_report_block_position").on(table.reportId, table.position),
  ],
);

export const aiGlossary = pgTable(
  "ai_glossary",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    term: text("term").notNull(),
    label: text("label").notNull(),
    targetId: uuid("target_id").notNull(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("ai_glossary_term").on(table.companyId, table.kind, table.term),
  ],
);

export const aiConfig = pgTable("ai_config", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => company.id, { onDelete: "cascade" }),
  hostedEnabled: boolean("hosted_enabled").notNull().default(false),
  hostedDailyCap: integer("hosted_daily_cap").notNull().default(20),
  hostedDailyDate: date("hosted_daily_date"),
  hostedDailyCount: integer("hosted_daily_count").notNull().default(0),
  localModel: text("local_model"),
  consentAt: timestamp("consent_at"),
  consentBy: text("consent_by"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const aiAttachment = pgTable(
  "ai_attachment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    chatId: uuid("chat_id").references(() => aiChat.id, {
      onDelete: "set null",
    }),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    extractedText: text("extracted_text"),
    storageDataBase64: text("storage_data_base64"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("ai_attachment_company_idx").on(table.companyId, table.createdAt),
  ],
);

export const aiUsageMonthly = pgTable(
  "ai_usage_monthly",
  {
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    monthKey: text("month_key").notNull(),
    tokensUsed: integer("tokens_used").notNull().default(0),
    requestCount: integer("request_count").notNull().default(0),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.companyId, table.monthKey] })],
);

export const companyAiNotes = pgTable(
  "company_ai_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    sourceMessage: text("source_message"),
    confirmedBy: text("confirmed_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("company_ai_notes_company").on(table.companyId, table.createdAt),
  ],
);

export const aiFeedback = pgTable(
  "ai_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    messageId: uuid("message_id"),
    question: text("question").notNull(),
    sentiment: text("sentiment").notNull(),
    toolTrace: jsonb("tool_trace").notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("ai_feedback_company").on(table.companyId, table.createdAt),
  ],
);

export const aiStagedChanges = pgTable(
  "ai_staged_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    chatId: uuid("chat_id").references(() => aiChat.id, {
      onDelete: "set null",
    }),
    aiRequestId: text("ai_request_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    entityType: text("entity_type").notNull(),
    status: text("status").notNull().default("pending_review"),
    label: text("label").notNull(),
    summary: text("summary").notNull(),
    routeHint: text("route_hint").notNull().default("/"),
    stagedPayload: jsonb("staged_payload").notNull().default({}),
    userEditedPayload: jsonb("user_edited_payload"),
    userEditedDiff: jsonb("user_edited_diff"),
    validationWarnings: jsonb("validation_warnings").notNull().default([]),
    publishedEntityId: text("published_entity_id"),
    publishedHref: text("published_href"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("ai_staged_changes_company_idemp_uidx").on(
      table.companyId,
      table.idempotencyKey,
    ),
    index("ai_staged_changes_company_status_idx").on(
      table.companyId,
      table.status,
      table.createdAt,
    ),
    index("ai_staged_changes_company_chat_idx").on(
      table.companyId,
      table.chatId,
    ),
  ],
);
