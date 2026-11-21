import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { company } from "./company";

export const dashboardLayout = pgTable(
  "dashboard_layout",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    presetKey: text("preset_key").notNull().default("owner"),
    cardsJson: jsonb("cards_json").notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_dashboard_layout_company_user").on(t.companyId, t.userId),
  ],
);

export const dashboardCustomCard = pgTable(
  "dashboard_custom_card",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id").notNull(),
    title: text("title").notNull(),
    metricKey: text("metric_key").notNull(),
    aggregation: text("aggregation").notNull().default("sum"),
    groupBy: text("group_by").notNull().default("month"),
    chartType: text("chart_type").notNull().default("bar"),
    comparisonMode: text("comparison_mode").notNull().default("none"),
    colSpan: integer("col_span").notNull().default(6),
    rowSpan: integer("row_span").notNull().default(1),
    configJson: jsonb("config_json").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_dashboard_custom_card_company").on(t.companyId, t.createdAt),
  ],
);

export const savedReport = pgTable(
  "saved_report",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    mode: text("mode").notNull(), // 'visual' | 'sql'
    datasetKey: text("dataset_key"),
    specJson: jsonb("spec_json").notNull().default({}),
    sqlQuery: text("sql_query"),
    isShared: boolean("is_shared").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_saved_report_company").on(t.companyId, t.mode, t.updatedAt),
  ],
);

export const reportStudioAudit = pgTable(
  "report_studio_audit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    mode: text("mode").notNull(), // 'visual' | 'sql' | 'custom_card'
    queryText: text("query_text"),
    rowCount: integer("row_count").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    status: text("status").notNull(), // 'ok' | 'rejected' | 'error'
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("idx_report_studio_audit_company_created").on(
      t.companyId,
      t.createdAt,
    ),
  ],
);
