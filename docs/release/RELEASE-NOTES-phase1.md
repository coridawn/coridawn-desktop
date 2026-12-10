# Release Notes — Phase 1: Accounting Integrity, Security & Statutory Engine

**Base commit compared:** `de972504` (pre-Phase-1)  
**Source evidence:** Non-audit test expectation changes across `packages/*/__tests__`, `packages/*/src/**/__tests__`, and `scripts/demo/starter/seed-starter.ts` (`42` changed test/seed files, `18` existing test files updated to match intended Phase 1 behaviour).

---

## Summary of User-Visible Behaviour Changes

| # | Area | Previous Behaviour | New Phase 1 Behaviour | Who Is Affected |
|---|---|---|---|---|
| 1 | **Proprietor Capital & Seeded Chart of Accounts** | Seeded `"Owner / Proprietor"` and `49` standard accounts; Tally imports could create a second proprietor ledger (e.g. `RAJ KUMAR AGARWAL`). | Canonical seeded ledger is `"Proprietor Capital"` (`56` standard accounts incl. `Stock opening`, `Opening Stock Revaluation Difference`, `RCM ITC Deferred`, `RCM Tax Payable`, `Electronic Cash Ledger`, `PPV`, `GR/IR Clearing`). Sole-proprietorship Tally imports alias single custom capital ledgers to avoid duplicates. | New companies, starter demo companies, and sole proprietors importing from Tally. |
| 2 | **Inventory Quantity & Unit-Rate Precision** | Quantities stored/returned at `4 dp` (`"10.0000"`); rates at `2 dp` (`"80.00"`), causing `qty × rate` rounding drift. | `opening_quantity`, `reorder_level`, `min/max_sales_qty`, `opening_rate`, `standard_cost`, `selling_price`, `buying_price`, and procurement line rates widen to `numeric(18,6)`. Value is authoritative; Stock UI shows `4 dp` rate with `"value = quantity × exact cost"` tooltip when `qty × shown_rate` differs by `> 0.005`. | API/Bridge integrators, CSV item exporters, and storekeepers checking item rates. |
| 3 | **Tax-Inclusive Pricing Remainder** | Single/multi-line MRP inclusive pricing (e.g. `₹500.00` @ 18% GST) booked `₹423.73` taxable + `₹76.28` GST with a `₹0.01` `Round Off` line. | Remainder allocates deterministically on line taxable value (`₹423.72` + `₹76.28` = `₹500.00`, zero artificial round-off line), keeping line sums exact. | B2C / retail merchants using GST-inclusive item rates. |
| 4 | **Procurement 3-Way Match Valuation (GRN vs Bill)** | Posting a supplier bill at a different rate than the GRN overwrote stock sub-ledger value (`5200.00` instead of `5000.00`). | Stock sub-ledger retains the physical GRN receipt cost (`5000.00`); the `₹200.00` rate variance posts to **Purchase Price Variance (PPV)** on the GL. | Procurement and warehouse teams receiving via GRNs before supplier billing. |
| 5 | **Cancelled/Amended GST Documents Kept for Table 13** | Reversing or amending a voucher hard-deleted its `gst_document` row (`oldGstCount = 0`). | `gst_document` is never deleted; reversal/amendment sets `status = 'cancelled'` with `cancelled_at` / `cancelled_by` so **GSTR-1 Table 13 (`doc_issue`)** preserves cancelled serial numbers (`oldGstCancelledCount = 1`). Drafts also no longer reserve Rule 46 serial numbers. | GST filers and auditors reconciling issued vs cancelled invoice series. |
| 6 | **e-Invoice Eligibility & 30-Day Rule** | Only `sales` vouchers were eligible for IRN generation; credit notes and debit notes were rejected. | Tax Invoices, Credit Notes, and Debit Notes can generate an IRN. Tenants with `aato_band >= ₹10 Cr` cannot generate IRN for documents older than 30 days. | Businesses operating under e-invoicing (`IRN`) mandates. |
| 7 | **TDS Cumulative Thresholds & Manual Override** | Manual TDS sections applied even on small single vouchers without FY aggregate checks. | Cumulative FY aggregation applies per `(company, deductee PAN, section, FY)` unless `applyThreshold: false` is passed for an explicit manual deduction. | Accounts payable clerks booking contractor/rent/professional vendor bills. |
| 8 | **GST Settings & RCM ITC Recognition** | `gst.getSettings()` had e-invoice/e-way/TAN/PAN only; RCM ITC counted immediately on posting. | Adds `aatoBand`, `gstr9FilingDate`, and `rcmItcRecognition` (`on_payment` default -> RCM ITC goes to `RCM ITC Deferred` until cash ledger payment, `on_posting` available). | Businesses liable for Reverse Charge Mechanism (RCM) supplies. |
| 9 | **MSME Sec. 43B(h) Due-Date Window** | Overdue MSME tracking assumed a uniform 45-day window. | Applies strict **15-day** limit by default for Micro & Small suppliers unless `has_written_msme_agreement = true` (which grants up to **45 days**). | AP teams paying Udyam-registered Micro/Small vendors. |
| 10 | **Opening Stock ↔ GL Perpetual Mode (Existing Tenants Safe)** | Inventory sub-ledger existed separately from GL; existing tenants showed `Stock differs from books`. | New tenants default to `perpetual` stock accounting; **existing pre-Phase-1 tenants remain `periodic`** on upgrade until explicitly opted in with `backfill:stock-gl --apply --enable-perpetual`. | Finance leads & CAs reviewing Balance Sheet stock assets after upgrade. |
| 11 | **Credit/Debit Note Original Invoice Linking (`enforce_note_link`)** | Unlinked credit/debit notes posted freely without original invoice metadata or Sec. 34(2) checks. | New company flag `enforce_note_link` defaults to `'warn'` (auto-tags unlinked notes `unlinked_legacy` with a warning) so existing UI flows are never blocked mid-rollout; flip to `'enforce'` to require linked invoices or an explicit reason code. Also supports `commercial_only` credit notes past Sec. 34(2) deadline. | Billing clerks and CAs issuing credit/debit notes. |
| 12 | **Audit Trail Triggers & Report Studio AST Guard** | Audit entries came only from service calls; Report Studio checked SQL using regex rules. | DB triggers automatically write tamper-evident hash-chained rows into `audit_log` on financial/master mutations (in addition to app actions like `reclassify`), and Report Studio enforces a real PostgreSQL AST parser (`pgsql-parser`) under `report_reader` (`NOBYPASSRLS`). | Report Studio power users and statutory Rule 11(g) / MCA audit reviewers. |

---

## Non-Breaking Migration & Rollout Safeguards

1. **Zero silent balance mutation on deploy**: Existing tenants remain on `inventory_accounting_mode = 'periodic'` and `enforce_note_link = 'warn'`. No GL backfill or capital-ledger merge runs automatically during release.
2. **Test / QA Harness Additions**: Non-audit DB test suites now fail instead of skipping silently when `CORIDAWN_REQUIRE_DB=1` (`assertTestDbReachable`), and explicit custom voucher numbers must set `customVoucherNumber: true`.

---

## Addendum: AI-FIX, Polaris Surfaces, Map Corner (release/ui-maps)

| # | Area | Change | Who Is Affected |
|---|---|---|---|
| 12 | **Indi AI reliability** | Vertex `thinkingLevel` is now lowercase (`low|medium|high|xhigh`) via `packages/ai/src/thinking-level.ts`; EOL NVIDIA `meta/llama-3.3-70b-instruct` default removed (fallback only if listed by NVIDIA `/v1/models`); per-provider circuit breaker; categorised user errors with request id; `GET /api/internal/health/ai`. | All Copilot users |
| 13 | **Polaris 2.0 surfaces** | One bordered `Surface` per section, flat right rail, `coridawn/no-nested-surface` lint, unit-aware quantities, human timeline copy. Toolbar buttons (icons, text pills, prev/next stepper, AI trigger) share one 28px height. | Everyone |
| 14 | **Location corner map** | Party / voucher / godown detail show a feathered top-right map (server-proxied static image or deterministic vector fallback). Server key only: `GOOGLE_MAPS_SERVER_API_KEY`. Daily per-tenant budgets: autocomplete 100 sessions, static 200, details 100, routes 50, geocode 50; `MAPS_KILL_SWITCH`. | Everyone |
| 15 | **DB-first migration** | `202612101000_maps_corner-geocode-budget.sql` must be applied BEFORE deploying this build. `GET /api/health` reports `schema_ok`; post-deploy smoke fails when false. | Release operator |
