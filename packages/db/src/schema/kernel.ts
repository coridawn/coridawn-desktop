import { pgTable, text, timestamp, uuid, date, boolean, integer, numeric, primaryKey } from "drizzle-orm/pg-core";
import { company } from "./company";

export const accountGroup = pgTable("account_group", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code"),
  parentId: uuid("parent_id"),
  nature: text("nature").notNull(), // 'asset', 'liability', 'equity', 'income', 'expense'
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const account = pgTable("account", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  accountGroupId: uuid("account_group_id").notNull().references(() => accountGroup.id),
  name: text("name").notNull(),
  code: text("code"),
  isSystem: boolean("is_system").notNull().default(false),
  openingBalance: numeric("opening_balance", { precision: 18, scale: 2 }).notNull().default("0.00"),
  openingBalanceType: text("opening_balance_type").notNull().default("Dr"), // 'Dr' or 'Cr'
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const numberingSequence = pgTable("numbering_sequence", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  voucherType: text("voucher_type").notNull(),
  prefix: text("prefix").notNull(),
  currentValue: integer("current_value").notNull().default(0),
  suffix: text("suffix"),
  padding: integer("padding").notNull().default(5),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const periodLock = pgTable("period_lock", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  lockedUptoDate: date("locked_upto_date").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const voucher = pgTable("voucher", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  voucherType: text("voucher_type").notNull(), // 'sales', 'purchase', 'receipt', 'payment', 'journal', 'contra', 'credit_note', 'debit_note'
  voucherNumber: text("voucher_number").notNull(),
  date: date("date").notNull(),
  narration: text("narration"),
  status: text("status").notNull().default("draft"), // 'draft', 'posted', 'reversed', 'amended'
  referenceId: uuid("reference_id"),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const voucherLine = pgTable("voucher_line", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  voucherId: uuid("voucher_id").notNull().references(() => voucher.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull().references(() => account.id),
  debit: numeric("debit", { precision: 18, scale: 2 }).notNull().default("0.00"),
  credit: numeric("credit", { precision: 18, scale: 2 }).notNull().default("0.00"),
  narration: text("narration"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const accountBalance = pgTable(
  "account_balance",
  {
    companyId: uuid("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
    accountId: uuid("account_id").notNull().references(() => account.id),
    debitTotal: numeric("debit_total", { precision: 18, scale: 2 }).notNull().default("0.00"),
    creditTotal: numeric("credit_total", { precision: 18, scale: 2 }).notNull().default("0.00"),
    netBalance: numeric("net_balance", { precision: 18, scale: 2 }).notNull().default("0.00"),
    netBalanceType: text("net_balance_type").notNull().default("Dr"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.companyId, t.accountId] }),
  })
);
