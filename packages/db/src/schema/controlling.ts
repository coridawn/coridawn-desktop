import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { account, voucher } from "./kernel";
import { costCentre, stockItem } from "./inventory";
import { profitCentre } from "./cpc";
import { bankStatementRow } from "./bank";

// ============================================================================
// Lane C — Shared Team DataGrid Presets (P8-01)
// ============================================================================

export const savedGridViews = pgTable(
  "saved_grid_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    gridKey: text("grid_key").notNull(),
    name: text("name").notNull(),
    scope: text("scope").notNull().default("team"),
    ownerUserId: text("owner_user_id").notNull(),
    stateJson: jsonb("state_json").notNull().default({}),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("saved_grid_views_company_grid_idx").on(t.companyId, t.gridKey),
  ],
);

// ============================================================================
// Lane D — Manufacturing BOM & Runs (P4-02)
// ============================================================================

export const bomHeader = pgTable(
  "bom_header",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    finishedGoodItemId: uuid("finished_good_item_id")
      .notNull()
      .references(() => stockItem.id),
    baseOutputQty: numeric("base_output_qty", { precision: 18, scale: 6 })
      .notNull()
      .default("1.000000"),
    standardYieldPct: numeric("standard_yield_pct", { precision: 9, scale: 4 })
      .notNull()
      .default("100.0000"),
    overheadPerUnit: numeric("overhead_per_unit", { precision: 18, scale: 6 })
      .notNull()
      .default("0.000000"),
    overheadAccountId: uuid("overhead_account_id").references(() => account.id),
    usageVarianceAccountId: uuid("usage_variance_account_id").references(
      () => account.id,
    ),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique("bom_header_company_code_unique").on(t.companyId, t.code)],
);

export const bomComponent = pgTable(
  "bom_component",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    bomId: uuid("bom_id")
      .notNull()
      .references(() => bomHeader.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id),
    standardQtyPerBatch: numeric("standard_qty_per_batch", {
      precision: 18,
      scale: 6,
    }).notNull(),
    scrapPct: numeric("scrap_pct", { precision: 9, scale: 4 })
      .notNull()
      .default("0.0000"),
    rawMaterialAccountId: uuid("raw_material_account_id").references(
      () => account.id,
    ),
  },
  (t) => [index("bom_component_company_bom_idx").on(t.companyId, t.bomId)],
);

export const bomByProduct = pgTable(
  "bom_by_product",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    bomId: uuid("bom_id")
      .notNull()
      .references(() => bomHeader.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id")
      .notNull()
      .references(() => stockItem.id),
    expectedQtyPerBatch: numeric("expected_qty_per_batch", {
      precision: 18,
      scale: 6,
    }).notNull(),
    recoveryUnitRate: numeric("recovery_unit_rate", {
      precision: 18,
      scale: 6,
    })
      .notNull()
      .default("0.000000"),
    recoveryAccountId: uuid("recovery_account_id").references(() => account.id),
  },
  (t) => [index("bom_by_product_company_bom_idx").on(t.companyId, t.bomId)],
);

export const manufacturingRun = pgTable(
  "manufacturing_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    bomId: uuid("bom_id")
      .notNull()
      .references(() => bomHeader.id),
    runDate: date("run_date").notNull(),
    batchReference: text("batch_reference"),
    plannedOutputQty: numeric("planned_output_qty", {
      precision: 18,
      scale: 6,
    }).notNull(),
    actualOutputQty: numeric("actual_output_qty", {
      precision: 18,
      scale: 6,
    }).notNull(),
    status: text("status").notNull().default("draft"),
    voucherId: uuid("voucher_id").references(() => voucher.id, {
      onDelete: "set null",
    }),
    summaryJson: jsonb("summary_json").notNull().default({}),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("manufacturing_run_company_date_status_idx").on(
      t.companyId,
      t.runDate,
      t.status,
    ),
  ],
);

// ============================================================================
// Lane D — Banking AA Consent & Draft Recon (P6-02)
// ============================================================================

export const aaConsent = pgTable(
  "aa_consent",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    providerName: text("provider_name").notNull(),
    customerAaId: text("customer_aa_id").notNull(),
    consentHandle: text("consent_handle").notNull(),
    consentId: text("consent_id"),
    status: text("status").notNull().default("pending"),
    fiTypesJson: jsonb("fi_types_json").notNull().default([]),
    dataFrom: date("data_from"),
    dataTo: date("data_to"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("aa_consent_company_handle_unique").on(
      t.companyId,
      t.consentHandle,
    ),
  ],
);

export const bankReconDraft = pgTable(
  "bank_recon_draft",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    bankStatementRowId: uuid("bank_statement_row_id")
      .notNull()
      .references(() => bankStatementRow.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    confidence: numeric("confidence", { precision: 5, scale: 4 })
      .notNull()
      .default("0.0000"),
    matchedInvoiceIds: jsonb("matched_invoice_ids").notNull().default([]),
    tdsSectionCode: text("tds_section_code"),
    tdsAmount: numeric("tds_amount", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    rationale: text("rationale"),
    draftLinesJson: jsonb("draft_lines_json").notNull().default([]),
    status: text("status").notNull().default("suggested"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("bank_recon_draft_company_status_row_idx").on(
      t.companyId,
      t.status,
      t.bankStatementRowId,
    ),
  ],
);

export const cashflowForecastAssumption = pgTable(
  "cashflow_forecast_assumption",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    label: text("label").notNull(),
    dueDate: date("due_date").notNull(),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    isRecurring: boolean("is_recurring").notNull().default(false),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("cashflow_forecast_assumption_company_due_idx").on(
      t.companyId,
      t.dueDate,
    ),
  ],
);

// ============================================================================
// Lane D — Prepaid / Deferred Amortization (P6-03)
// ============================================================================

export const amortizationSchedule = pgTable("amortization_schedule", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  kind: text("kind").notNull(),
  method: text("method").notNull().default("straight_line"),
  totalAmount: numeric("total_amount", { precision: 18, scale: 2 }).notNull(),
  startDate: date("start_date").notNull(),
  periods: integer("periods").notNull(),
  deferralAccountId: uuid("deferral_account_id").references(() => account.id),
  pnlAccountId: uuid("pnl_account_id").references(() => account.id),
  costCentreId: uuid("cost_centre_id").references(() => costCentre.id),
  profitCentreId: uuid("profit_centre_id").references(() => profitCentre.id),
  status: text("status").notNull().default("draft"),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const amortizationPeriodLine = pgTable(
  "amortization_period_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => amortizationSchedule.id, { onDelete: "cascade" }),
    periodNumber: integer("period_number").notNull(),
    periodMonth: text("period_month").notNull(),
    postingDate: date("posting_date").notNull(),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    closingBalance: numeric("closing_balance", {
      precision: 18,
      scale: 2,
    }).notNull(),
    status: text("status").notNull().default("draft"),
    voucherId: uuid("voucher_id").references(() => voucher.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    unique("amortization_period_line_unique").on(
      t.companyId,
      t.scheduleId,
      t.periodNumber,
    ),
  ],
);

// ============================================================================
// Lane D — Fixed Asset Register & Tax Depreciation Blocks (P6-03)
// ============================================================================

export const taxDepreciationBlock = pgTable("tax_depreciation_block", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  blockName: text("block_name").notNull(),
  blockRatePct: numeric("block_rate_pct", { precision: 9, scale: 4 }).notNull(),
  halfYearMultiplier: numeric("half_year_multiplier", {
    precision: 5,
    scale: 4,
  })
    .notNull()
    .default("0.5000"),
  openingWdv: numeric("opening_wdv", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  fiscalYearName: text("fiscal_year_name").notNull(),
});

export const fixedAsset = pgTable(
  "fixed_asset",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    assetCode: text("asset_code").notNull(),
    assetName: text("asset_name").notNull(),
    bookMethod: text("book_method").notNull().default("slm"),
    originalCost: numeric("original_cost", {
      precision: 18,
      scale: 2,
    }).notNull(),
    salvageValue: numeric("salvage_value", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    openingWdv: numeric("opening_wdv", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    usefulLifeYears: numeric("useful_life_years", { precision: 9, scale: 4 }),
    annualRatePct: numeric("annual_rate_pct", { precision: 9, scale: 4 }),
    putToUseDate: date("put_to_use_date").notNull(),
    taxBlockId: uuid("tax_block_id").references(() => taxDepreciationBlock.id),
    depreciationExpenseAccountId: uuid(
      "depreciation_expense_account_id",
    ).references(() => account.id),
    accumulatedDepreciationAccountId: uuid(
      "accumulated_depreciation_account_id",
    ).references(() => account.id),
    costCentreId: uuid("cost_centre_id").references(() => costCentre.id),
    profitCentreId: uuid("profit_centre_id").references(() => profitCentre.id),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("fixed_asset_company_code_unique").on(t.companyId, t.assetCode),
  ],
);

export const depreciationRun = pgTable("depreciation_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  fiscalYearName: text("fiscal_year_name").notNull(),
  runType: text("run_type").notNull(),
  status: text("status").notNull().default("draft"),
  totalDepreciation: numeric("total_depreciation", {
    precision: 18,
    scale: 2,
  })
    .notNull()
    .default("0.00"),
  summaryJson: jsonb("summary_json").notNull().default({}),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ============================================================================
// Lane D — Multi-Entity Consolidation (P6-01)
// ============================================================================

export const consolidationGroup = pgTable("consolidation_group", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  reportingCurrency: text("reporting_currency").notNull().default("INR"),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const consolidationEntityMember = pgTable(
  "consolidation_entity_member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => consolidationGroup.id, { onDelete: "cascade" }),
    memberCompanyId: uuid("member_company_id").notNull(),
    gstin: text("gstin"),
    ownershipPct: numeric("ownership_pct", { precision: 7, scale: 4 })
      .notNull()
      .default("100.0000"),
    isParent: boolean("is_parent").notNull().default(false),
  },
  (t) => [
    unique("consolidation_entity_member_unique").on(
      t.companyId,
      t.groupId,
      t.memberCompanyId,
    ),
  ],
);

export const icEliminationDraft = pgTable("ic_elimination_draft", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  groupId: uuid("group_id")
    .notNull()
    .references(() => consolidationGroup.id, { onDelete: "cascade" }),
  asOfDate: date("as_of_date").notNull(),
  category: text("category").notNull(),
  status: text("status").notNull().default("draft"),
  totalAmount: numeric("total_amount", { precision: 18, scale: 2 })
    .notNull()
    .default("0.00"),
  draftLinesJson: jsonb("draft_lines_json").notNull().default([]),
  mismatchesJson: jsonb("mismatches_json").notNull().default([]),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
