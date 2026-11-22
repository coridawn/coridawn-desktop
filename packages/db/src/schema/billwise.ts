import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { company } from "./company";
import { account, voucher, voucherLine } from "./kernel";

export const billReference = pgTable(
  "bill_references",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    ledgerId: uuid("ledger_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade" }),
    refNo: text("ref_no").notNull(),
    refDate: date("ref_date").notNull(),
    dueDate: date("due_date"),
    creditDays: integer("credit_days"),
    naturalSide: text("natural_side").notNull().default("Dr"), // 'Dr' | 'Cr'
    originalAmountPaise: bigint("original_amount_paise", {
      mode: "number",
    }).notNull(),
    kind: text("kind").notNull().default("new"), // 'new' | 'opening' | 'advance'
    sourceVoucherId: uuid("source_voucher_id").references(() => voucher.id, {
      onDelete: "set null",
    }),
    sourceVoucherLineId: uuid("source_voucher_line_id").references(
      () => voucherLine.id,
      { onDelete: "set null" },
    ),
    sourceOpeningBillId: uuid("source_opening_bill_id"),
    status: text("status").notNull().default("open"), // 'open' | 'closed' | 'cancelled'
    currencyCode: text("currency_code"),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_bill_references_company_ledger_ref_active")
      .on(t.companyId, t.ledgerId, t.refNo)
      .where(sql`"status" <> 'cancelled'`),
    index("idx_bill_references_company_ledger_status_due").on(
      t.companyId,
      t.ledgerId,
      t.status,
      t.dueDate,
    ),
    index("idx_bill_references_source_voucher").on(
      t.companyId,
      t.sourceVoucherId,
    ),
  ],
);

export const billInstalment = pgTable(
  "bill_instalments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    billRefId: uuid("bill_ref_id")
      .notNull()
      .references(() => billReference.id, { onDelete: "cascade" }),
    instalmentNo: integer("instalment_no").notNull(),
    dueDate: date("due_date").notNull(),
    amountPaise: bigint("amount_paise", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_bill_instalments_bill_ref").on(t.billRefId, t.instalmentNo),
  ],
);

export const billSettings = pgTable("bill_settings", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => company.id, { onDelete: "cascade" }),
  defaultCreditDays: integer("default_credit_days").notNull().default(30),
  strictMode: boolean("strict_mode").notNull().default(false),
  overpaymentRouting: text("overpayment_routing").notNull().default("advance"), // 'advance' | 'on_account'
  autoAllocateOldestFirst: boolean("auto_allocate_oldest_first")
    .notNull()
    .default(true),
  writeOffTolerancePaise: bigint("write_off_tolerance_paise", {
    mode: "number",
  })
    .notNull()
    .default(100),
  writeOffAccountId: uuid("write_off_account_id"),
  creditControlMode: text("credit_control_mode").notNull().default("warn"), // 'off' | 'warn' | 'block'
  msmeChecksEnabled: boolean("msme_checks_enabled").notNull().default(true),
  msmeMaxDaysWritten: integer("msme_max_days_written").notNull().default(45),
  msmeMaxDaysNoAgreement: integer("msme_max_days_no_agreement")
    .notNull()
    .default(15),
  reminderEnabled: boolean("reminder_enabled").notNull().default(false),
  reminderDaysBeforeDue: integer("reminder_days_before_due")
    .notNull()
    .default(3),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const billAuditLog = pgTable(
  "bill_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    billRefId: uuid("bill_ref_id"),
    voucherId: uuid("voucher_id"),
    action: text("action").notNull(),
    actorUserId: text("actor_user_id").notNull(),
    detailsJson: text("details_json").notNull().default("{}"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("idx_bill_audit_log_company_ref").on(
      t.companyId,
      t.billRefId,
      t.createdAt,
    ),
  ],
);
