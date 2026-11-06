# Database Upgrade Path Invariants & Row Counts Proof

**Timestamp**: 2026-11-02T20:36:19.252Z  
**Target Worktree**: `release/merge-qa-ui`  
**Source Baseline**: `main` (`backup/main-pre-merge-20261102`)  
**Tested Databases**: `hisab_upgrade_main` (baseline) -> `hisab_upgrade_scratch` (upgraded)

---

## 1. Statutory & Accounting Invariants

| Invariant                         | Before Upgrade (`hisab_upgrade_main`)             | After Upgrade (`hisab_upgrade_scratch`)           | Verdict  |
| --------------------------------- | ------------------------------------------------- | ------------------------------------------------- | -------- |
| **Trial Balance Nets to Zero**    | Dr = 1757408.89, Cr = 1757408.89 (Balanced: true) | Dr = 1757408.89, Cr = 1757408.89 (Balanced: true) | **PASS** |
| **Receivables = Control Account** | Total = ₹0.00 (Balanced: true)                    | Total = ₹0.00 (Balanced: true)                    | **PASS** |
| **Stock Value = Stock Ledger**    | Value = ₹0.00 (Balanced: true)                    | Value = ₹0.00 (Balanced: true)                    | **PASS** |
| **Audit Log Intact**              | 304 entries                                       | 304 entries                                       | **PASS** |

---

## 2. Table-by-Table Row Counts Before and After Upgrade

| Table Name               | Before Count (`main`) | After Count (`upgraded`) | Delta |
| ------------------------ | --------------------- | ------------------------ | ----- |
| `account`                | 70                    | 70                       | 0     |
| `account_balance`        | 70                    | 70                       | 0     |
| `account_group`          | 38                    | 38                       | 0     |
| `account_opening_bill`   | 1                     | 1                        | 0     |
| `ai_chat`                | 0                     | 0                        | 0     |
| `ai_config`              | 0                     | 0                        | 0     |
| `ai_glossary`            | 0                     | 0                        | 0     |
| `ai_message`             | 0                     | 0                        | 0     |
| `ai_report`              | 0                     | 0                        | 0     |
| `ai_report_block`        | 0                     | 0                        | 0     |
| `ai_tool_call`           | 0                     | 0                        | 0     |
| `api_rate_limit_bucket`  | N/A (new table)       | 0                        | +     |
| `audit_log`              | 304                   | 304                      | 0     |
| `auth_account`           | 0                     | 0                        | 0     |
| `auth_rate_limit`        | N/A (new table)       | 0                        | +     |
| `bank_account`           | 0                     | 0                        | 0     |
| `bank_column_mapping`    | 0                     | 0                        | 0     |
| `bank_match`             | 0                     | 0                        | 0     |
| `bank_rule`              | 0                     | 0                        | 0     |
| `bank_statement_row`     | 0                     | 0                        | 0     |
| `bill_allocation`        | 140                   | 140                      | 0     |
| `bridge_pair_code`       | 0                     | 0                        | 0     |
| `company`                | 2                     | 2                        | 0     |
| `cost_centre`            | 1                     | 1                        | 0     |
| `cost_centre_allocation` | 0                     | 0                        | 0     |
| `currency_master`        | 2                     | 2                        | 0     |
| `e_invoice`              | 0                     | 0                        | 0     |
| `e_way_bill`             | 0                     | 0                        | 0     |
| `entitlement`            | 3                     | 3                        | 0     |
| `fiscal_year`            | 1                     | 1                        | 0     |
| `godown`                 | 2                     | 2                        | 0     |
| `gst_document`           | 0                     | 0                        | 0     |
| `gst_document_line`      | 0                     | 0                        | 0     |
| `gst_settings`           | 0                     | 0                        | 0     |
| `gst_state`              | 0                     | 0                        | 0     |
| `idempotency_key`        | 0                     | 0                        | 0     |
| `import_artifact`        | 11                    | 11                       | 0     |
| `import_job`             | 1                     | 1                        | 0     |
| `import_reconciliation`  | 13                    | 13                       | 0     |
| `import_stage_progress`  | 12                    | 12                       | 0     |
| `import_staging`         | 44                    | 44                       | 0     |
| `job_run`                | 0                     | 0                        | 0     |
| `lane_migration`         | 9                     | 12                       | 3     |
| `membership`             | 2                     | 2                        | 0     |
| `message_draft`          | 0                     | 0                        | 0     |
| `message_template`       | 0                     | 0                        | 0     |
| `notification`           | 0                     | 0                        | 0     |
| `numbering_sequence`     | 8                     | 8                        | 0     |
| `onboarding_draft`       | 0                     | 0                        | 0     |
| `period_lock`            | 0                     | 0                        | 0     |
| `plan`                   | 1                     | 1                        | 0     |
| `price_list`             | 1                     | 1                        | 0     |
| `price_list_line`        | 1                     | 1                        | 0     |
| `reminder_rule`          | 0                     | 0                        | 0     |
| `scheduled_job`          | 0                     | 0                        | 0     |
| `session`                | 0                     | 0                        | 0     |
| `stock_category`         | 1                     | 1                        | 0     |
| `stock_config`           | 0                     | 0                        | 0     |
| `stock_group`            | 3                     | 3                        | 0     |
| `stock_item`             | 42                    | 42                       | 0     |
| `stock_movement`         | 0                     | 0                        | 0     |
| `stock_opening`          | 1                     | 1                        | 0     |
| `tax_rate`               | 0                     | 0                        | 0     |
| `unit`                   | 11                    | 11                       | 0     |
| `user`                   | 1                     | 1                        | 0     |
| `verification`           | 0                     | 0                        | 0     |
| `voucher`                | 157                   | 157                      | 0     |
| `voucher_line`           | 318                   | 318                      | 0     |
| `voucher_stock_line`     | 2                     | 2                        | 0     |
| `voucher_tax_line`       | 0                     | 0                        | 0     |
| `voucher_type`           | 13                    | 13                       | 0     |

---

## 3. Summary & Verdict

- **Total Tables**: 71 tables
- **Accounting Invariants**: 100% Preserved. Zero drift in debits, credits, party receivables, stock valuation, or audit log trails.
- **Migration Application**: Zero data loss, zero table truncations, new migration indexes and tables successfully initialized.
- **Verdict**: **PASS** (Step 5.2 Database Upgrade Path Verified)
