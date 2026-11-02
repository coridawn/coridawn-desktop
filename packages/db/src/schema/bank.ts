import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  numeric,
  date,
  integer,
  unique,
  index,
} from "drizzle-orm/pg-core";
import { company } from "./company";
import { account, voucher } from "./kernel";

/** A bank account the owner imports statements for; the ledger account is a real account. */
export const bankAccount = pgTable(
  "bank_account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    bankName: text("bank_name"),
    accountLast4: text("account_last4"),
    ifsc: text("ifsc"),
    ledgerAccountId: uuid("ledger_account_id").references(() => account.id),
    openingBalance: numeric("opening_balance", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    openingOn: date("opening_on"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [unique("bank_account_name").on(table.companyId, table.name)],
);

/** Column mapping saved per bank account so the next statement needs no remapping. */
export const bankColumnMapping = pgTable("bank_column_mapping", {
  bankAccountId: uuid("bank_account_id")
    .primaryKey()
    .references(() => bankAccount.id, { onDelete: "cascade" }),
  companyId: uuid("company_id")
    .notNull()
    .references(() => company.id, { onDelete: "cascade" }),
  mapping: jsonb("mapping").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * One statement line. row_hash makes a re-import idempotent: the same bank file
 * twice inserts nothing new.
 */
export const bankStatementRow = pgTable(
  "bank_statement_row",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => bankAccount.id, { onDelete: "cascade" }),
    txnDate: date("txn_date").notNull(),
    description: text("description").notNull().default(""),
    reference: text("reference"),
    debit: numeric("debit", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    credit: numeric("credit", { precision: 18, scale: 2 })
      .notNull()
      .default("0.00"),
    balance: numeric("balance", { precision: 18, scale: 2 }),
    rowHash: text("row_hash").notNull(),
    status: text("status").notNull().default("unmatched"), // unmatched | matched | ignored
    voucherId: uuid("voucher_id").references(() => voucher.id),
    categoryAccountId: uuid("category_account_id").references(() => account.id),
    importedAt: timestamp("imported_at").notNull().defaultNow(),
  },
  (table) => [
    unique("bank_row_idempotent").on(
      table.companyId,
      table.bankAccountId,
      table.rowHash,
    ),
    index("bank_row_feed").on(
      table.companyId,
      table.bankAccountId,
      table.txnDate,
    ),
  ],
);

/** A user-taught rule: when the note contains X, the other side is account Y. */
export const bankRule = pgTable(
  "bank_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    pattern: text("pattern").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id),
    createdBy: text("created_by").notNull(),
    hitCount: integer("hit_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("bank_rule_lookup").on(table.companyId, table.createdAt)],
);

/** A suggested, confirmed, rejected, or reversed link between a statement line and a book entry. */
export const bankMatch = pgTable(
  "bank_match",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    rowId: uuid("row_id")
      .notNull()
      .references(() => bankStatementRow.id, { onDelete: "cascade" }),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => voucher.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    state: text("state").notNull().default("suggested"), // suggested | confirmed | rejected | reversed
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("bank_match_pair").on(table.companyId, table.rowId, table.voucherId),
    index("bank_match_row").on(table.companyId, table.rowId),
  ],
);
