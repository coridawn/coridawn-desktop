# Lane D Schema Proposals (`FORCE RLS`) — Enterprise Controlling, Manufacturing, Banking & Consolidation

> Status: **Proposal only** (Lane D does not edit `packages/db/migrations/**`).
> Backlog IDs: **P4-02, P6-01, P6-02, P6-03, P6-04**

All tables below are **additive, reversible**, require `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`, and enforce tenant isolation via:

```sql
CREATE POLICY tenant_isolation ON <table_name>
  USING (company_id = current_setting('app.company_id', true)::uuid)
  WITH CHECK (company_id = current_setting('app.company_id', true)::uuid);
```

## 1. Manufacturing BOM & Runs (P4-02)

- `bom_header` (`id`, `company_id`, `code`, `name`, `finished_good_item_id`, `base_output_qty numeric(18,6)`, `standard_yield_pct numeric(9,4)`, `overhead_per_unit numeric(18,6)`, `overhead_account_id`, `usage_variance_account_id`, `is_active`, `created_at`, `updated_at`)
  - Unique: `(company_id, code)`
- `bom_component` (`id`, `company_id`, `bom_id`, `stock_item_id`, `standard_qty_per_batch numeric(18,6)`, `scrap_pct numeric(9,4)`, `raw_material_account_id`)
  - Index: `(company_id, bom_id)`
- `bom_by_product` (`id`, `company_id`, `bom_id`, `stock_item_id`, `expected_qty_per_batch numeric(18,6)`, `recovery_unit_rate numeric(18,6)`, `recovery_account_id`)
- `manufacturing_run` (`id`, `company_id`, `bom_id`, `run_date`, `batch_reference`, `planned_output_qty numeric(18,6)`, `actual_output_qty numeric(18,6)`, `status` default `'draft'`, `voucher_id`, `summary_json jsonb`, `created_by`, `created_at`)
  - Index: `(company_id, run_date, status)`

## 2. Extended 3-Way Match Tax Variance (P4-02)

Additive columns on existing `purchase_bill_match`:

- `po_tax_amount numeric(18,2) NOT NULL DEFAULT '0.00'`
- `invoice_tax_amount numeric(18,2) NOT NULL DEFAULT '0.00'`
- `tax_variance numeric(18,2) NOT NULL DEFAULT '0.00'`
- `flags_json jsonb NOT NULL DEFAULT '[]'::jsonb`

## 3. Banking AA Consent & Draft Recon (P6-02)

- `aa_consent` (`id`, `company_id`, `provider_name`, `customer_aa_id`, `consent_handle`, `consent_id`, `status`, `fi_types_json`, `data_from`, `data_to`, `expires_at`, `created_by`, `created_at`, `updated_at`)
  - Unique: `(company_id, consent_handle)`
- `bank_recon_draft` (`id`, `company_id`, `bank_statement_row_id`, `kind`, `confidence numeric(5,4)`, `matched_invoice_ids jsonb`, `tds_section_code`, `tds_amount numeric(18,2)`, `rationale`, `draft_lines_json jsonb`, `status` default `'suggested'`, `created_at`)
  - Index: `(company_id, status, bank_statement_row_id)`
- `cashflow_forecast_assumption` (`id`, `company_id`, `category`, `label`, `due_date`, `amount numeric(18,2)`, `is_recurring`, `created_by`, `created_at`)
  - Index: `(company_id, due_date)`

## 4. Prepaid / Deferred Amortization (P6-03)

- `amortization_schedule` (`id`, `company_id`, `label`, `kind`, `method`, `total_amount numeric(18,2)`, `start_date`, `periods integer`, `deferral_account_id`, `pnl_account_id`, `cost_centre_id`, `profit_centre_id`, `status` default `'draft'`, `created_by`, `created_at`)
- `amortization_period_line` (`id`, `company_id`, `schedule_id`, `period_number integer`, `period_month`, `posting_date`, `amount numeric(18,2)`, `closing_balance numeric(18,2)`, `status` default `'draft'`, `voucher_id`)
  - Unique: `(company_id, schedule_id, period_number)`

## 5. Fixed Asset Register & Tax Depreciation Blocks (P6-03)

- `fixed_asset` (`id`, `company_id`, `asset_code`, `asset_name`, `book_method`, `original_cost numeric(18,2)`, `salvage_value numeric(18,2)`, `opening_wdv numeric(18,2)`, `useful_life_years numeric(9,4)`, `annual_rate_pct numeric(9,4)`, `put_to_use_date`, `tax_block_id`, `depreciation_expense_account_id`, `accumulated_depreciation_account_id`, `cost_centre_id`, `profit_centre_id`, `status`, `created_at`)
  - Unique: `(company_id, asset_code)`
- `tax_depreciation_block` (`id`, `company_id`, `block_name`, `block_rate_pct numeric(9,4)`, `half_year_multiplier numeric(5,4) DEFAULT '0.5000'`, `opening_wdv numeric(18,2)`, `fiscal_year_name`)
- `depreciation_run` (`id`, `company_id`, `fiscal_year_name`, `run_type` (`'book' | 'tax'`), `status` default `'draft'`, `total_depreciation numeric(18,2)`, `summary_json jsonb`, `created_by`, `created_at`)

## 6. Multi-Entity Consolidation (P6-01)

- `consolidation_group` (`id`, `company_id`, `name`, `reporting_currency`, `created_by`, `created_at`)
- `consolidation_entity_member` (`id`, `company_id`, `group_id`, `member_company_id`, `gstin`, `ownership_pct numeric(7,4) DEFAULT '100.0000'`, `is_parent boolean`)
  - Unique: `(company_id, group_id, member_company_id)`
- `ic_elimination_draft` (`id`, `company_id`, `group_id`, `as_of_date`, `category`, `status` default `'draft'`, `total_amount numeric(18,2)`, `draft_lines_json jsonb`, `mismatches_json jsonb`, `created_by`, `created_at`)

## Statutory Items Flagged `UNRESOLVED` for `docs/ca-signoff.md`

1. **Fixed Asset Depreciation (P6-03):** Companies Act 2013 Schedule II useful lives, 5% residual value cap exceptions, and Income Tax Act Section 32 block-of-assets percentages / 180-day half-rate rule nuances are kept configurable and marked `UNRESOLVED`.
2. **TDS-Netted Bank Recon Options (P6-02):** Section codes (e.g., 194C/194J/194I/194H/194Q) and deduction rates are configurable tenant inputs; statutory applicability and thresholds require CA confirmation.
3. **MSME Section 43B(h) Payment Window (P6-02):** Default 45-day alert window is configurable per vendor/contract (15-day rule where no written agreement exists needs CA sign-off).
4. **Sahamati AA Consent Retention (P6-02):** Live FIU/HIP credentials, consent artefact signing, and statutory audit log retention duration require legal/CA review before `PROD_ENABLED=true`.
5. **Multi-Entity Consolidation (P6-01):** Ind AS 110 / AS 21 minority interest presentation, deferred tax on unrealized IC inventory profit, and GST cross-charge rules between distinct GSTINs require CA review.
