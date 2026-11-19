# Indisoftpro Database Schema & Security Audit (`docs/schema-audit.md`)

Date: 2026-11-18  
Branch: `v9-launch`  
Databases Verified: Development (`indisoftpro_test`) and Isolated QA (`hisab_qa`) via `pnpm db:check` and `pnpm qa:doctor`.

---

## 1. Live Catalog Summary

| Metric                               | Measured Count                                    | Status                                                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public Tables                        | `107`                                             | Verified (`20/20` Drizzle + `31/31` Lane migrations applied)                                                                                                                            |
| Company-Scoped Tables (`company_id`) | `84`                                              | `100%` have `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`                                                                                                                    |
| RLS Tables Missing Policies          | `0`                                               | Every tenant-scoped table enforces `app.current_company_id` policy                                                                                                                      |
| Foreign Keys                         | `187`                                             | All `convalidated = true` (`0` invalid constraints)                                                                                                                                     |
| B-tree / Unique Indexes              | `271`                                             | Expanded from `237` via migrations `202611180300` & `202611180310`                                                                                                                      |
| Hot-Table Unindexed FKs              | `0`                                               | `voucher`, `voucher_line`, `bill_allocation`, `voucher_tax_line`, `voucher_stock_line`, `stock_movement`, `audit_log`, `session`, `auth_account`, `cost_centre_allocation` 100% indexed |
| Accounting Invariant Triggers        | `14` trigger definitions (`6` distinct functions) | Active & enabled on `account`, `voucher`, and `voucher_line`                                                                                                                            |

---

## 2. Core Accounting & Inventory Entity-Relationship Diagram

```mermaid
erDiagram
  company ||--o{ fiscal_year : owns
  company ||--o{ membership : has_users
  company ||--o{ account_group : classifies
  company ||--o{ account : holds_ledgers
  company ||--o{ voucher : records
  company ||--o{ stock_item : catalogs
  company ||--o{ audit_log : trails
  company ||--o{ purchase_order : issues
  company ||--o{ goods_receipt_note : receives

  user ||--o{ membership : joins
  user ||--o{ session : authenticates
  account_group ||--o{ account : groups
  account ||--o| account_balance : materializes
  voucher ||--|{ voucher_line : balances
  account ||--o{ voucher_line : posts_to
  voucher ||--o{ bill_allocation : settles
  voucher_line ||--o{ bill_allocation : ties_bill
  voucher ||--o{ voucher_tax_line : breaks_down_gst
  voucher ||--o{ voucher_stock_line : details_qty
  voucher ||--o{ stock_movement : updates_inventory
  stock_item ||--o{ stock_movement : moves
  purchase_order ||--o{ goods_receipt_note : fulfills
  goods_receipt_note ||--o{ voucher : bills_into
```

---

## 3. Accounting Invariants, Precision & Concurrency Guarantees

1. **Monetary & Quantity Precision**:
   - All monetary amounts use Postgres `numeric(18,2)` and application math via `decimal.js` (`0` floating-point arithmetic in accounting/tax/valuation calculations).
   - Quantities use `numeric(18,4)`.
2. **Database-Level Immutability & Double-Entry Triggers**:
   - `trg_enforce_posted_voucher_balanced_hdr` (`AFTER INSERT/UPDATE ON voucher`) and `trg_enforce_posted_voucher_balanced_line` (`AFTER INSERT/UPDATE/DELETE ON voucher_line`): reject any posted/reversed/amended double-entry voucher where `SUM(debit) <> SUM(credit)` or line count `< 2` (outside non-financial memorandum/stock_journal).
   - `trg_protect_posted_voucher` & `trg_protect_posted_voucher_line`: forbid hard `DELETE` or silent mutation of posted entries (mutations require kernel `reverseVoucher` / `amendVoucher`).
   - `trg_protect_system_ledger`: protects statutory reserved ledgers from deletion or structural corruption.
   - `trg_enforce_period_lock`: rejects `INSERT`/`UPDATE` on vouchers falling into locked periods (`period_lock`) or closed fiscal years.
3. **Concurrent Voucher Numbering & Idempotency**:
   - `getNextVoucherNumber` (`packages/kernel/src/index.ts`) acquires `pg_advisory_xact_lock(hashtext(companyId || ':' || voucherType || ':' || fiscalYearId))` plus `SELECT ... FOR UPDATE` on `numbering_sequence`, backed by partial unique index `uq_voucher_company_type_number_posted`.
   - `idempotency_key` unique table + `stock_movement (company_id, idempotency_key)` unique index guarantee replay safety on retries.
4. **Multi-Tenant RLS Enforcement**:
   - Runtime application sessions connect via non-superuser role `app` without `BYPASSRLS`, inside `withTenantTx` setting `SET LOCAL app.current_company_id` and `SET LOCAL app.current_user_id`. Verified by `step7-concurrency-security-dpdp.test.ts` and `tenant-idor.test.ts`.

---

## 4. Schema Index Audit Remediations (`202611180300` & `202611180310`)

Before Step 7, `88` foreign keys lacked leading B-tree indexes—most critically on high-cardinality transactional tables (`bill_allocation`, `voucher_tax_line`, `voucher_stock_line`, `session`, `auth_account`, `cost_centre_allocation`, `purchase_bill_match`). Adding `34` targeted indexes resolved all hot-table FK gaps and accelerated paginated voucher lists, ledger registers, and receivables ageing queries under a `100,000`-voucher dataset.

_(Run `pnpm db:check` to re-verify live catalog health, migrations, RLS, triggers, and hot FK coverage at any time.)_
