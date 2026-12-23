import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

/** Per-user habit ranking table for Smart Capture contextual post-scan actions (P7-01). */
export const userActionPreferences = pgTable(
  "user_action_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    actionId: text("action_id").notNull(),
    contextRoute: text("context_route").notNull().default("/"),
    roleKey: text("role_key").notNull().default("member"),
    usageCount: integer("usage_count").notNull().default(0),
    pinned: boolean("pinned").notNull().default(false),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("user_action_preferences_unique").on(
      t.companyId,
      t.userId,
      t.actionId,
      t.contextRoute,
    ),
    index("idx_user_action_prefs_lookup").on(
      t.companyId,
      t.userId,
      t.contextRoute,
      t.lastUsedAt,
    ),
  ],
);

/** Append-only tenant AI credit ledger for 4-tier cost router metering (P7-03). */
export const aiCreditLedger = pgTable(
  "ai_credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    entryType: text("entry_type").notNull(),
    tier: smallint("tier").notNull(),
    modelId: text("model_id").notNull(),
    amountCredits: numeric("amount_credits", {
      precision: 18,
      scale: 4,
    }).notNull(),
    estimatedCostInr: numeric("estimated_cost_inr", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    referenceType: text("reference_type"),
    referenceId: text("reference_id"),
    reason: text("reason"),
    createdByUserId: text("created_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("ai_credit_ledger_company_idemp_unique").on(
      t.companyId,
      t.idempotencyKey,
    ),
    index("idx_ai_credit_ledger_company_created").on(
      t.companyId,
      t.createdAt,
    ),
    index("idx_ai_credit_ledger_tier").on(t.companyId, t.tier, t.entryType),
  ],
);

/** No-code Trigger -> Condition -> Draft Action ERP playbooks (strictly draft-only, P7-04). */
export const erpPlaybookRule = pgTable(
  "erp_playbook_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    ruleKey: text("rule_key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    enabled: boolean("enabled").notNull().default(true),
    triggerEvent: text("trigger_event").notNull(),
    conditionsJson: jsonb("conditions_json").notNull().default([]),
    actionKind: text("action_kind").notNull(),
    actionTitleTemplate: text("action_title_template").notNull(),
    targetRoute: text("target_route").notNull(),
    severity: text("severity").notNull().default("info"),
    autoPostAllowed: boolean("auto_post_allowed").notNull().default(false),
    createdByUserId: text("created_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("erp_playbook_rule_company_key_unique").on(t.companyId, t.ruleKey),
    index("idx_erp_playbook_rule_trigger").on(
      t.companyId,
      t.triggerEvent,
      t.enabled,
    ),
  ],
);
