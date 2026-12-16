import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  boolean,
  integer,
  numeric,
} from "drizzle-orm/pg-core";
import { user } from "./user";

/**
 * Onboarding draft — persists wizard state per user.
 * User-scoped: RLS on user_id. Auto-expires in 7 days via a cron or on-commit cleanup.
 */
export const onboardingDraft = pgTable("onboarding_draft", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  currentStep: text("current_step").notNull().default("how_to_start"),
  sourcePath: text("source_path"), // 'fresh' | 'bridge' | 'file'
  data: jsonb("data").notNull().default({}), // raw accumulated form state
  expiresAt: timestamp("expires_at").notNull(), // 7 days from creation
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * Resumable Onboarding v2 draft — persists split-canvas wizard state, AI tailoring,
 * and Cashfree checkout status across refreshes and payment returns.
 */
export const onboardingDrafts = pgTable("onboarding_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  mode: text("mode").notNull().default("initial"), // 'initial' | 'new-company'
  currentStep: integer("current_step").notNull().default(1),
  roleIntent: text("role_intent"), // 'business_owner' | 'ca_accountant' | 'join_team'
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  aiTailorResult: jsonb("ai_tailor_result").$type<Record<string, unknown> | null>(),
  selectedPlan: text("selected_plan"), // 'free' | 'pro_trial'
  billingInterval: text("billing_interval").notNull().default("monthly"),
  checkoutSubscriptionId: text("checkout_subscription_id"),
  checkoutStatus: text("checkout_status"), // 'pending' | 'verified' | 'cancelled' | 'failed'
  completedCompanyId: uuid("completed_company_id"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Import job — tracks an in-progress data import (bridge or file).
 * User-scoped until company is created, then becomes company-scoped.
 * Auto-expires in 7 days; source file deleted after commit.
 */
export const importJob = pgTable("import_job", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(), // always set
  companyId: uuid("company_id"), // null until company is created
  sourceType: text("source_type").notNull(), // 'tally_xml' | 'tally_bridge' | 'csv' | 'excel' | 'zip'
  status: text("status").notNull().default("pending"), // 'pending' | 'running' | 'paused' | 'done' | 'failed'
  totalMasters: text("total_masters").notNull().default("0"), // numeric stored as text (decimal.js)
  importedMasters: text("imported_masters").notNull().default("0"),
  totalVouchers: text("total_vouchers").notNull().default("0"),
  importedVouchers: text("imported_vouchers").notNull().default("0"),
  errorMessage: text("error_message"),
  resumeToken: text("resume_token"), // for chunked resumable uploads
  sourceHash: text("source_hash"), // SHA-256 of the upload for dedup
  companyProfile: jsonb("company_profile"), // ImportCompanyProfile from adapter
  sourceCompany: text("source_company"),
  stage: text("stage").notNull().default("awaiting_data"),
  tallyMeta: jsonb("tally_meta"),
  startedAt: timestamp("started_at"),
  finishedAt: timestamp("finished_at"),
  lastError: text("last_error"),
  rolledBackAt: timestamp("rolled_back_at"),
  rolledBackBy: text("rolled_back_by"),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * Raw XML chunks uploaded by the bridge or the file-upload path.
 * One parser in packages/kernel reads these; the two paths cannot drift.
 */
export const importArtifact = pgTable("import_artifact", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => importJob.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  entity: text("entity").notNull(),
  sequence: integer("sequence").notNull().default(0),
  content: text("content").notNull(),
  byteLength: integer("byte_length").notNull(),
  contentHash: text("content_hash").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Canonical staged record. status: 'staged' | 'committed' | 'quarantined'.
 * A quarantined record always carries a reason_code (never a silent drop).
 */
export const importStaging = pgTable("import_staging", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => importJob.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  companyId: uuid("company_id"),
  entity: text("entity").notNull(),
  sourceKey: text("source_key").notNull(),
  sourceGuid: text("source_guid"),
  sourceName: text("source_name"),
  payload: jsonb("payload").notNull(),
  payloadHash: text("payload_hash").notNull(),
  status: text("status").notNull().default("staged"),
  reasonCode: text("reason_code"),
  reasonDetail: text("reason_detail"),
  canonicalId: uuid("canonical_id"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const importStageProgress = pgTable("import_stage_progress", {
  jobId: uuid("job_id")
    .notNull()
    .references(() => importJob.id, { onDelete: "cascade" }),
  entity: text("entity").notNull(),
  sourceTotal: integer("source_total").notNull().default(0),
  staged: integer("staged").notNull().default(0),
  committed: integer("committed").notNull().default(0),
  quarantined: integer("quarantined").notNull().default(0),
  status: text("status").notNull().default("pending"),
  lastError: text("last_error"),
  startedAt: timestamp("started_at"),
  finishedAt: timestamp("finished_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const importReconciliation = pgTable("import_reconciliation", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => importJob.id, { onDelete: "cascade" }),
  companyId: uuid("company_id"),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  sourceValue: numeric("source_value", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  importedValue: numeric("imported_value", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  difference: numeric("difference", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  status: text("status").notNull().default("pending"),
  detail: jsonb("detail"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Bridge pairing codes — one-time codes exchanged between web and Go bridge.
 */
export const bridgePairCode = pgTable("bridge_pair_code", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  code: text("code").notNull().unique(), // 6-digit code shown in the UI
  jobId: uuid("job_id"), // set after bridge connects and creates an import_job
  isUsed: boolean("is_used").notNull().default(false),
  expiresAt: timestamp("expires_at").notNull(), // 10 minutes
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const importMappingPreset = pgTable("import_mapping_preset", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull(),
  entityType: text("entity_type").notNull(),
  presetName: text("preset_name").notNull(),
  columnMap: jsonb("column_map").notNull().default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

