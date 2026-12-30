# DEC-07: Drizzle TS ↔ SQL Migration Schema Drift Resolution

Executed in Phase 1.9 (`coridawn/p1-9`) per `docs/DECISIONS.md` (`DEC-07`).

## 1. Removed 19 Unreferenced TS-Only Tables

All 19 tables had zero `CREATE TABLE` statements in `packages/db/drizzle/*.sql` or
`packages/db/migrations/*.sql` and zero codebase references outside `packages/db/src/schema/`.

### Removed `packages/db/src/schema/party.ts` (12 tables)

1. `party`
2. `party_address`
3. `party_contact`
4. `party_bank_detail`
5. `customer_category`
6. `supplier_category`
7. `region`
8. `salesperson`
9. `tag`
10. `party_tag`
11. `account_tag`
12. `voucher_tag`

### Removed unused draft tables from `packages/db/src/schema/tax.ts` (7 tables)

13. `tax_category`
14. `tax_template`
15. `company_gst_registration`
16. `item_tax_rule`
17. `party_gst_profile`
18. `tax_calculation_line`
19. `tax_calculation_document`

## 2. Brought 29 SQL-Only Tables Under Drizzle TS Typing

All 29 active SQL tables created via raw migrations are now declared via `pgTable(...)`
in `packages/db/src/schema/` and exported through `packages/db/src/schema/index.ts`:

- `ai.ts`: `ai_chat`, `ai_message`, `ai_tool_call`, `ai_report`, `ai_report_block`, `ai_glossary`, `ai_config`, `ai_attachment`, `ai_usage_monthly`, `company_ai_notes`, `ai_feedback`
- `security.ts`: `user_totp`, `company_security_policy`, `api_rate_limit_bucket`, `sandbox_token_cache`
- `inventory.ts`: `stock_movement`, `stock_config`
- `tax.ts`: `gst_settings`, `gst_document`, `gst_document_line`, `e_invoice`, `e_way_bill`, `public_lookup_cache`
- `automation.ts`: `message_draft`
- `procurement.ts`: `po_release_strategy`, `po_release_strategy_version`, `purchase_order_revision`, `purchase_order_approval`, `purchase_order_approval_event`
- Also synced column drift in `audit_log.ts` (`prevHash`, `rowHash`) and `idempotency_key.ts` (`companyId`).
