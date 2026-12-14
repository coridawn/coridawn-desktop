import {
  bigint,
  boolean,
  date,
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
import { account, accountGroup } from "./kernel";
import { godown, costCentre, stockItem, stockGroup } from "./inventory";

export const costCategory = pgTable(
  "cost_category",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    tallyGuid: text("tally_guid"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cost_category_company_code").on(t.companyId, t.code),
    uniqueIndex("uq_cost_category_company_name").on(t.companyId, t.name),
  ],
);

export const reportingSegment = pgTable(
  "reporting_segment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_reporting_segment_company_code").on(t.companyId, t.code),
  ],
);

export const profitCentre = pgTable(
  "profit_centre",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    code: text("code").notNull(),
    name: text("name").notNull(),
    segmentId: uuid("segment_id").references(() => reportingSegment.id, {
      onDelete: "set null",
    }),
    ownerUserId: text("owner_user_id"),
    gstin: text("gstin"),
    godownId: uuid("godown_id").references(() => godown.id, {
      onDelete: "set null",
    }),
    validFrom: date("valid_from"),
    validTo: date("valid_to"),
    status: text("status").notNull().default("active"), // 'active' | 'blocked' | 'closed'
    isSystem: boolean("is_system").notNull().default(false),
    path: text("path").notNull().default(""),
    depth: integer("depth").notNull().default(1),
    sortOrder: integer("sort_order").notNull().default(0),
    budgetControlMode: text("budget_control_mode"), // null | 'off' | 'warn' | 'block'
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_profit_centre_company_code").on(t.companyId, t.code),
    index("idx_profit_centre_company_parent").on(t.companyId, t.parentId),
    index("idx_profit_centre_company_path").on(t.companyId, t.path),
  ],
);

export type AllocationTemplateRow = {
  costCentreId: string;
  costCentreName?: string;
  percent: string;
};

export const allocationTemplate = pgTable(
  "allocation_template",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    costCategoryId: uuid("cost_category_id").references(() => costCategory.id, {
      onDelete: "set null",
    }),
    rows: jsonb("rows").$type<AllocationTemplateRow[]>().notNull().default([]),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_allocation_template_company_name").on(t.companyId, t.name),
  ],
);

export const statisticalKeyFigure = pgTable(
  "statistical_key_figure",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull(), // sq ft | headcount | machine_hours | units | custom
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_stat_key_figure_company_code").on(t.companyId, t.code),
  ],
);

export const statisticalKeyValue = pgTable(
  "statistical_key_value",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    keyFigureId: uuid("key_figure_id")
      .notNull()
      .references(() => statisticalKeyFigure.id, { onDelete: "cascade" }),
    costCentreId: uuid("cost_centre_id")
      .notNull()
      .references(() => costCentre.id, { onDelete: "cascade" }),
    periodMonth: text("period_month").notNull(), // YYYY-MM
    value: numeric("value", { precision: 18, scale: 4 }).notNull(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_stat_key_value_period").on(
      t.companyId,
      t.keyFigureId,
      t.costCentreId,
      t.periodMonth,
    ),
    index("idx_stat_key_value_lookup").on(
      t.companyId,
      t.keyFigureId,
      t.periodMonth,
    ),
  ],
);

export type AllocationCycleReceiverConfig = {
  costCentreId: string;
  driverType:
    "fixed_percent" | "equal" | "key_figure" | "direct_cost" | "revenue";
  weight?: string | null; // numeric string for fixed_percent
  keyFigureId?: string | null;
};

export const allocationCycle = pgTable(
  "allocation_cycle",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    version: integer("version").notNull().default(1),
    senderCostCentreIds: jsonb("sender_cost_centre_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    senderAccountGroupIds: jsonb("sender_account_group_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    receivers: jsonb("receivers")
      .$type<AllocationCycleReceiverConfig[]>()
      .notNull()
      .default([]),
    validFrom: date("valid_from"),
    validTo: date("valid_to"),
    displayAs: text("display_as").notNull().default("single_allocated_line"), // 'by_original_ledger' | 'single_allocated_line'
    schedule: text("schedule").notNull().default("monthly"), // 'manual' | 'monthly'
    isActive: boolean("is_active").notNull().default(true),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_allocation_cycle_company_name_ver").on(
      t.companyId,
      t.name,
      t.version,
    ),
  ],
);

export const allocationCycleRun = pgTable(
  "allocation_cycle_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => allocationCycle.id, { onDelete: "cascade" }),
    periodMonth: text("period_month").notNull(), // YYYY-MM
    status: text("status").notNull().default("posted"), // 'previewed' | 'posted' | 'reversed'
    totalAllocatedPaise: bigint("total_allocated_paise", { mode: "number" })
      .notNull()
      .default(0),
    summaryJson: jsonb("summary_json").notNull().default({}),
    idempotencyKey: text("idempotency_key"),
    runBy: text("run_by").notNull(),
    reversedBy: text("reversed_by"),
    reversedAt: timestamp("reversed_at"),
    reverseReason: text("reverse_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_alloc_run_company_period").on(
      t.companyId,
      t.periodMonth,
      t.status,
    ),
    uniqueIndex("uq_alloc_run_idempotency").on(t.companyId, t.idempotencyKey),
  ],
);

export const costReclassification = pgTable(
  "cost_reclassification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => allocationCycleRun.id, { onDelete: "cascade" }),
    fromCostCentreId: uuid("from_cost_centre_id")
      .notNull()
      .references(() => costCentre.id, { onDelete: "restrict" }),
    toCostCentreId: uuid("to_cost_centre_id")
      .notNull()
      .references(() => costCentre.id, { onDelete: "restrict" }),
    sourceAccountGroupId: uuid("source_account_group_id").references(
      () => accountGroup.id,
      { onDelete: "set null" },
    ),
    amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
    periodMonth: text("period_month").notNull(), // YYYY-MM
    effectiveDate: date("effective_date").notNull(),
    isReversal: boolean("is_reversal").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cost_reclass_company_period").on(t.companyId, t.periodMonth),
    index("idx_cost_reclass_company_from").on(
      t.companyId,
      t.fromCostCentreId,
      t.effectiveDate,
    ),
    index("idx_cost_reclass_company_to").on(
      t.companyId,
      t.toCostCentreId,
      t.effectiveDate,
    ),
    index("idx_cost_reclass_run").on(t.companyId, t.runId),
  ],
);

export const budget = pgTable(
  "budget",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    fiscalYearName: text("fiscal_year_name").notNull(), // e.g. 'FY 2026-27'
    name: text("name").notNull(),
    dimension: text("dimension").notNull(), // 'cost_centre' | 'profit_centre'
    version: integer("version").notNull().default(1),
    versionLabel: text("version_label").notNull().default("Original"),
    status: text("status").notNull().default("draft"), // 'draft' | 'approved' | 'locked'
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_budget_company_fy_dim_name_ver").on(
      t.companyId,
      t.fiscalYearName,
      t.dimension,
      t.name,
      t.version,
    ),
    index("idx_budget_company_fy_dim").on(
      t.companyId,
      t.fiscalYearName,
      t.dimension,
    ),
  ],
);

export const budgetLine = pgTable(
  "budget_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budget.id, { onDelete: "cascade" }),
    dimensionId: uuid("dimension_id").notNull(), // cost_centre.id or profit_centre.id
    accountId: uuid("account_id").references(() => account.id, {
      onDelete: "cascade",
    }),
    accountGroupId: uuid("account_group_id").references(() => accountGroup.id, {
      onDelete: "cascade",
    }),
    // 12 fiscal months starting April (m01 = Apr ... m12 = Mar) in integer paise
    m01Paise: bigint("m01_paise", { mode: "number" }).notNull().default(0),
    m02Paise: bigint("m02_paise", { mode: "number" }).notNull().default(0),
    m03Paise: bigint("m03_paise", { mode: "number" }).notNull().default(0),
    m04Paise: bigint("m04_paise", { mode: "number" }).notNull().default(0),
    m05Paise: bigint("m05_paise", { mode: "number" }).notNull().default(0),
    m06Paise: bigint("m06_paise", { mode: "number" }).notNull().default(0),
    m07Paise: bigint("m07_paise", { mode: "number" }).notNull().default(0),
    m08Paise: bigint("m08_paise", { mode: "number" }).notNull().default(0),
    m09Paise: bigint("m09_paise", { mode: "number" }).notNull().default(0),
    m10Paise: bigint("m10_paise", { mode: "number" }).notNull().default(0),
    m11Paise: bigint("m11_paise", { mode: "number" }).notNull().default(0),
    m12Paise: bigint("m12_paise", { mode: "number" }).notNull().default(0),
    totalPaise: bigint("total_paise", { mode: "number" }).notNull().default(0),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_budget_line_lookup").on(
      t.companyId,
      t.budgetId,
      t.dimensionId,
      t.accountGroupId,
      t.accountId,
    ),
  ],
);

export const userAnalysisAccess = pgTable(
  "user_analysis_access",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    dimension: text("dimension").notNull(), // 'cost_centre' | 'profit_centre'
    centreId: uuid("centre_id").notNull(),
    canView: boolean("can_view").notNull().default(true),
    canPost: boolean("can_post").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_user_analysis_access").on(
      t.companyId,
      t.userId,
      t.dimension,
      t.centreId,
    ),
    index("idx_user_analysis_access_user").on(t.companyId, t.userId),
  ],
);

export const cpcDerivationRule = pgTable(
  "cpc_derivation_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    ruleName: text("rule_name").notNull(),
    priority: integer("priority").notNull().default(100),
    voucherType: text("voucher_type"),
    accountId: uuid("account_id").references(() => account.id, {
      onDelete: "cascade",
    }),
    partyAccountId: uuid("party_account_id").references(() => account.id, {
      onDelete: "cascade",
    }),
    stockItemId: uuid("stock_item_id").references(() => stockItem.id, {
      onDelete: "cascade",
    }),
    stockGroupId: uuid("stock_group_id").references(() => stockGroup.id, {
      onDelete: "cascade",
    }),
    costCentreId: uuid("cost_centre_id").references(() => costCentre.id, {
      onDelete: "set null",
    }),
    profitCentreId: uuid("profit_centre_id").references(() => profitCentre.id, {
      onDelete: "set null",
    }),
    postingType: text("posting_type").notNull().default("REAL"),
    source: text("source").notNull().default("learned"),
    isActive: boolean("is_active").notNull().default(true),
    hitCount: integer("hit_count").notNull().default(0),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cpc_derivation_rule_lookup").on(
      t.companyId,
      t.isActive,
      t.priority,
    ),
  ],
);

export const cpcAiRuleCache = pgTable(
  "cpc_ai_rule_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    signatureHash: text("signature_hash").notNull(),
    voucherType: text("voucher_type"),
    accountId: uuid("account_id"),
    partyAccountId: uuid("party_account_id"),
    stockItemId: uuid("stock_item_id"),
    suggestedCostCentreId: uuid("suggested_cost_centre_id"),
    suggestedProfitCentreId: uuid("suggested_profit_centre_id"),
    recommendedCostCentreNa: boolean("recommended_cost_centre_na")
      .notNull()
      .default(false),
    confidence: numeric("confidence", { precision: 5, scale: 4 })
      .notNull()
      .default("0.0000"),
    rationale: text("rationale").notNull(),
    modelId: text("model_id").notNull().default("gemini-4-hydrogen"),
    masterSchemaVersion: text("master_schema_version"),
    payloadJson: jsonb("payload_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cpc_ai_cache_company_sig").on(t.companyId, t.signatureHash),
    index("idx_cpc_ai_cache_expires").on(t.companyId, t.expiresAt),
  ],
);

export const ccPcMasterVersion = pgTable(
  "cc_pc_master_version",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    dimension: text("dimension").notNull(),
    centreId: uuid("centre_id").notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    parentId: uuid("parent_id"),
    categoryId: uuid("category_id"),
    defaultProfitCentreId: uuid("default_profit_centre_id"),
    segmentId: uuid("segment_id"),
    responsiblePersonId: text("responsible_person_id"),
    snapshotJson: jsonb("snapshot_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cc_pc_master_version_lookup").on(
      t.companyId,
      t.dimension,
      t.centreId,
      t.effectiveFrom,
    ),
  ],
);

export const ccPcMasterAuditLog = pgTable(
  "cc_pc_master_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    dimension: text("dimension").notNull(),
    centreId: uuid("centre_id").notNull(),
    fieldName: text("field_name").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    effectiveDate: date("effective_date"),
    changedBy: text("changed_by").notNull(),
    changedAt: timestamp("changed_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cc_pc_master_audit_lookup").on(
      t.companyId,
      t.dimension,
      t.centreId,
      t.changedAt,
    ),
  ],
);

export const cpcAltHierarchy = pgTable(
  "cpc_alt_hierarchy",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    dimension: text("dimension").notNull(),
    name: text("name").notNull(),
    hierarchyType: text("hierarchy_type").notNull().default("manual"),
    groupByAttribute: text("group_by_attribute"),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cpc_alt_hierarchy_name").on(
      t.companyId,
      t.dimension,
      t.name,
    ),
  ],
);

export const cpcAltHierarchyNode = pgTable(
  "cpc_alt_hierarchy_node",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    hierarchyId: uuid("hierarchy_id")
      .notNull()
      .references(() => cpcAltHierarchy.id, { onDelete: "cascade" }),
    parentNodeId: uuid("parent_node_id"),
    name: text("name").notNull(),
    centreId: uuid("centre_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cpc_alt_hierarchy_node_lookup").on(
      t.companyId,
      t.hierarchyId,
      t.parentNodeId,
    ),
  ],
);

export const cpcCustomAttributeDef = pgTable(
  "cpc_custom_attribute_def",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    dimension: text("dimension").notNull(),
    attrKey: text("attr_key").notNull(),
    label: text("label").notNull(),
    fieldType: text("field_type").notNull().default("text"),
    optionsJson: jsonb("options_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cpc_custom_attr_key").on(
      t.companyId,
      t.dimension,
      t.attrKey,
    ),
  ],
);

export const costCategoryGroupRule = pgTable(
  "cost_category_group_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    costCategoryId: uuid("cost_category_id")
      .notNull()
      .references(() => costCategory.id, { onDelete: "cascade" }),
    accountGroupId: uuid("account_group_id")
      .notNull()
      .references(() => accountGroup.id, { onDelete: "cascade" }),
    validationMode: text("validation_mode").notNull().default("optional"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cost_cat_group_rule").on(
      t.companyId,
      t.costCategoryId,
      t.accountGroupId,
    ),
  ],
);

export const interPcTransferRule = pgTable(
  "inter_pc_transfer_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    fromProfitCentreId: uuid("from_profit_centre_id")
      .notNull()
      .references(() => profitCentre.id, { onDelete: "cascade" }),
    toProfitCentreId: uuid("to_profit_centre_id")
      .notNull()
      .references(() => profitCentre.id, { onDelete: "cascade" }),
    pricingMode: text("pricing_mode").notNull().default("actual_cost"),
    markupPercent: numeric("markup_percent", { precision: 9, scale: 4 })
      .notNull()
      .default("0.0000"),
    standardRate: numeric("standard_rate", { precision: 18, scale: 2 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_inter_pc_transfer_rule_lookup").on(
      t.companyId,
      t.fromProfitCentreId,
      t.toProfitCentreId,
    ),
  ],
);

export const cpcActivityType = pgTable(
  "cpc_activity_type",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    costCentreId: uuid("cost_centre_id")
      .notNull()
      .references(() => costCentre.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    uom: text("uom").notNull().default("Hours"),
    plannedRatePaise: bigint("planned_rate_paise", { mode: "number" })
      .notNull()
      .default(0),
    actualRatePaise: bigint("actual_rate_paise", { mode: "number" }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cpc_activity_type_code").on(
      t.companyId,
      t.costCentreId,
      t.code,
    ),
  ],
);

export const cpcActivityOutput = pgTable(
  "cpc_activity_output",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    activityTypeId: uuid("activity_type_id")
      .notNull()
      .references(() => cpcActivityType.id, { onDelete: "cascade" }),
    periodMonth: text("period_month").notNull(),
    plannedQty: numeric("planned_qty", { precision: 18, scale: 4 })
      .notNull()
      .default("0"),
    actualQty: numeric("actual_qty", { precision: 18, scale: 4 })
      .notNull()
      .default("0"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cpc_activity_output_period").on(
      t.companyId,
      t.activityTypeId,
      t.periodMonth,
    ),
  ],
);

export const cpcInternalOrder = pgTable(
  "cpc_internal_order",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    orderType: text("order_type").notNull().default("project"),
    validFrom: date("valid_from"),
    validTo: date("valid_to"),
    status: text("status").notNull().default("ACTIVE"),
    budgetPaise: bigint("budget_paise", { mode: "number" })
      .notNull()
      .default(0),
    accumulatedCostPaise: bigint("accumulated_cost_paise", { mode: "number" })
      .notNull()
      .default(0),
    settlementRulesJson: jsonb("settlement_rules_json")
      .$type<
        Array<{
          targetType: "cost_centre" | "profit_centre" | "asset_account";
          targetId: string;
          percent?: string;
          amountPaise?: number;
        }>
      >()
      .notNull()
      .default([]),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_cpc_internal_order_code").on(t.companyId, t.code)],
);

export const cpcInternalOrderSettlement = pgTable(
  "cpc_internal_order_settlement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => cpcInternalOrder.id, { onDelete: "cascade" }),
    periodMonth: text("period_month").notNull(),
    totalSettledPaise: bigint("total_settled_paise", { mode: "number" })
      .notNull()
      .default(0),
    status: text("status").notNull().default("posted"),
    settlementLinesJson: jsonb("settlement_lines_json")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    reversedAt: timestamp("reversed_at"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cpc_io_settlement_order").on(t.companyId, t.orderId, t.status),
  ],
);

export const cpcRule = pgTable(
  "cpc_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    ruleKind: text("rule_kind").notNull(), // 'substitution' | 'validation'
    name: text("name").notNull(),
    priority: integer("priority").notNull().default(100),
    conditionsJson: jsonb("conditions_json")
      .$type<Array<{ field: string; op: string; value: unknown }>>()
      .notNull()
      .default([]),
    actionsJson: jsonb("actions_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    severity: text("severity").notNull().default("warn"), // 'warn' | 'require_reason' | 'block'
    isActive: boolean("is_active").notNull().default(true),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cpc_rule_lookup").on(
      t.companyId,
      t.ruleKind,
      t.isActive,
      t.priority,
    ),
  ],
);

export const cpcBehaviorPattern = pgTable(
  "cpc_behavior_pattern",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    entityScope: text("entity_scope").notNull().default("voucher_line"),
    voucherType: text("voucher_type").notNull().default("*"),
    partyAccountId: uuid("party_account_id"),
    accountId: uuid("account_id"),
    stockItemId: uuid("stock_item_id"),
    stockGroupId: uuid("stock_group_id"),
    keywordToken: text("keyword_token").notNull().default(""),
    suggestedField: text("suggested_field").notNull(),
    suggestedTargetId: text("suggested_target_id").notNull(),
    suggestedLabel: text("suggested_label").notNull(),
    hitCount: integer("hit_count").notNull().default(1),
    overrideCount: integer("override_count").notNull().default(0),
    lastUsedAt: timestamp("last_used_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cpc_behavior_pattern_lookup").on(
      t.companyId,
      t.entityScope,
      t.suggestedField,
      t.hitCount,
      t.lastUsedAt,
    ),
  ],
);

export const cpcAiUsageDaily = pgTable(
  "cpc_ai_usage_daily",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    usageDate: date("usage_date").notNull().defaultNow(),
    callCount: integer("call_count").notNull().default(0),
    tokenEstimate: integer("token_estimate").notNull().default(0),
    dailyCallLimit: integer("daily_call_limit").notNull().default(250),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cpc_ai_usage_daily_company_date").on(
      t.companyId,
      t.usageDate,
    ),
  ],
);

export const cpcTimelineEvent = pgTable(
  "cpc_timeline_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    correlationId: text("correlation_id").notNull(),
    causalSeq: integer("causal_seq").notNull().default(100),
    eventType: text("event_type").notNull(),
    category: text("category").notNull(),
    eventAt: timestamp("event_at").notNull().defaultNow(),
    eventDate: date("event_date"),
    voucherId: uuid("voucher_id"),
    costCentreId: uuid("cost_centre_id"),
    profitCentreId: uuid("profit_centre_id"),
    summary: text("summary").notNull(),
    pnlImpactStatus: text("pnl_impact_status"),
    entityRefsJson: jsonb("entity_refs_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    diffJson: jsonb("diff_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    actorId: text("actor_id"),
    actorType: text("actor_type").notNull().default("user"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_cpc_timeline_company_feed").on(
      t.companyId,
      t.eventAt,
      t.causalSeq,
    ),
    index("idx_cpc_timeline_correlation").on(
      t.companyId,
      t.correlationId,
      t.causalSeq,
    ),
  ],
);
