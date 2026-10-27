import { pgTable, text, timestamp, uuid, date, jsonb, boolean } from "drizzle-orm/pg-core";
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
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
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
