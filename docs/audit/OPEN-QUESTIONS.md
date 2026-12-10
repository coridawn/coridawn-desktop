# Coridawn — Open Questions & Out-of-Scope Audit Log

Items requiring product/CA sign-off, statutory interpretation, runtime staging data, or fixes outside the strict Step A–E read-only audit boundary.

---

## 1. Defects Requiring Staging Database Data (`needs-data`)

1. **`D9` — User profile / Gmail appearing in tenant header & second proprietor capital ledger (`RAJ KUMAR AGARWAL`)**:
   - **Verified in code**:
     - `apps/app/src/modules/transactions/components/entry-flow/v3/paper/PageHeader.tsx:70` renders `companyProfile.legalName` instead of `companyProfile.tradeName || companyProfile.legalName`. For a sole proprietorship, GSTIN lookup `lgnm` is the individual's legal name (`RAJ KUMAR AGARWAL`), whereas `tradeNam` is the business name (`Nav Bharat Trading Corporation`).
     - `packages/db/src/seeds/index.ts:535-542` seeds `"Owner / Proprietor"` under `Capital Account`, while Tally `commitLedgers` (`packages/kernel/src/migration/commit.ts`) imports Tally's existing capital ledger (`RAJ KUMAR AGARWAL`) as a separate row instead of aliasing/mapping it to `OWNER_CAP`.
   - **Marked `needs-data`**: No code fallback copies `user.name`/`user.email` into `PageHeader` (`flow-actions.ts:458-483` reads solely from `company`); verifying why a personal Gmail/GSTIN landed in `company.{email,gstin}` requires inspecting the staging `company` row (`Nav Bharat Trading Corporation`).
   - Status: RESOLVED -> DEC-09

2. **`D13` — Batch Manufacturing Date (`Mfg`) defaulting to today (`03/12/2026`)**:
   - **Verified in code**: `LineTable.tsx:738-759` initializes `manufacturingDate` from `line.manufacturingDate ?? ""`, and `DateField` (`packages/ui/src/components/patterns/date-field.tsx:163-195, 281-284`) leaves the text empty when `value` is empty (calendar popup defaults its display month to today via `defaultMonth` and has a `"Today"` quick button at `:369`).
   - **Marked `needs-data`**: No code path sets `manufacturingDate = today` automatically; if observed on an existing entry, it came from imported/saved batch data or clicking `"Today"` in the calendar popover. Three incompatible date-display formats (`03/12/2026`, `2026-12-03`, `03 Dec 2026`) ARE directly reproduced in code (`KNOWN_DEFECT_D13`).
   - Status: RESOLVED -> DEC-09

3. **`D17` (second part) — Items filter popover clipped at table edge**:
   - **Verified in code**: In `apps/app/src/modules/stock/items-screen.tsx:832-862`, `DataToolbar`'s `Filters` popover (`filters.tsx:360`) uses `PopoverPrimitive.Portal` (`collisionPadding={12}`), while `items-screen.tsx:861` has `overflow-hidden` on the table container and `DataToolbar.tsx:296` renders the search field-suggestion dropdown non-portaled (`absolute left-0 top-full z-30`). Reproducing visual edge clipping of the portaled vs non-portaled popover depends on viewport/scroll geometry (`UI finding: list only, no tests`).
   - Status: RESOLVED -> DEC-09

---

## 2. Statutory & Accounting Policy Questions (Needs CA/CMA / Product Sign-Off)

1. **`OQ-01` (TDS — Income-tax Act, 2025 w.e.f. 2026-04-01 vs Finance Act 2025, FY 2025-26)**:
   - Under Finance Act 2025 (FY 2025-26) and consolidated Sec. 393 of the Income-tax Act, 2025 (effective 2026-04-01): `194A` interest threshold for non-banking payers is ₹10,000, while banks/co-ops are ₹50,000 and senior citizens are ₹1,00,000; `194D` threshold is ₹20,000; `194H` is ₹20,000 at 2%; `194I` is ₹50,000 **per month** (changed from annual ₹2,40,000); `194J` is ₹50,000. Also Sec. **206AB / 206CCA** (non-filer higher TDS/TCS) and Sec. **206C(1H)** (TCS on sale of goods) were omitted effective 2025-04-01.
   - **Question**: Currently `packages/tax/src/tds-tcs.ts` stores only one flat threshold per section (`194A: 10000`, `194I: 50000`), still includes `section206AbApplicable` parameter, lacks a monthly vs annual toggle for `194I`, and lacks date-versioned rule tables by FY. Should `194I` enforce ₹50,000/month and should `206AB` / `206C(1H)` be hidden for dates `>= 2025-04-01`?
   - Status: RESOLVED -> DEC-01

2. **`OQ-02` (Stock Import Opening Valuation & GL Cutover Mode — Tally vs Standalone)**:
   - Should Tally/CSV stock opening imports automatically post a balanced `Dr Stock-in-Hand / Cr Stock Opening Balance` (or `Opening Balance Equity`) journal entry during `runImport` / `importItems`, OR should `getBalanceSheet` / Trial Balance compute stock value dynamically (Tally closing stock mode vs perpetual inventory mode)? Currently Coridawn mixes both: purchases/sales post to GL (assuming perpetual or periodic), `postOpeningStock` (`postings.ts:1182`) posts GL, while `commitStockItems` (`commit.ts:1800`) and `importItems` (`stock/import.ts:312`) do **not** post GL — producing the ₹2,64,20,449.41 vs ₹0.00 discrepancy (`D1`).
   - Status: RESOLVED -> DEC-02

3. **`OQ-03` (Valuation Rate Storage Precision vs Total Value Exactness — `D2`)**:
   - Inventory sub-ledger stores `stock_movement.rate` as `numeric(18,4)` (`202610311305:26`) but `stock_item.opening_rate` and `stock_opening.rate` as `numeric(18,2)` (`inventory.ts:175`, `0012_tally_migration.sql:180`), and `valuation.ts:325` rounds displayed `valuationRate` to 2dp via `rateOf(value, qty)`. Under AS 2 / Ind AS 2 weighted-average valuation, total inventory value is exact to 2dp (`∑value`) while unit cost should display at 4dp (or show a clarifying tooltip when `qty × 2dp rate != value`). Confirm desired schema migration (`stock_opening.rate`, `stock_item.opening_rate` to `numeric(18,4)`) and UI rate decimal display policy.
   - Status: RESOLVED -> DEC-03

4. **`OQ-04` (RCM Input ITC Recognition Timing — CGST Sec. 16(2) / GSTR-3B Table 3.1(d) & 4(A)(3))**:
   - `packages/services/src/transactions/flows.ts:871-907` debits `Input CGST/SGST/IGST` **immediately** when an RCM purchase bill is posted (`Cr RCM Output Tax Payable`). Under CGST Act Sec. 16(2), ITC on RCM inward supplies requires tax to be *actually paid in cash* (challan PMT-06 / cash ledger) — though in practice businesses either accrue to a temporary `"RCM ITC Deferred / Unavailed"` asset until RCM tax payment, or claim in the same month's GSTR-3B (once paid before return filing). Confirm whether Coridawn should route RCM purchases through an `"Unclaimed / Deferred RCM ITC"` clearing ledger until cash tax payment is recorded.
   - Status: RESOLVED -> DEC-04

5. **`OQ-05` (GSTR-1 Table 13 Document Series vs Cancelled & Draft Numbers)**:
   - Per CBIC Advisory / GSTR-1 Table 13, taxpayers must report `Sr. No. From`, `Sr. No. To`, `Total Number`, `Cancelled`, and `Net Issued` across invoices, debit notes, credit notes, delivery challans, etc. Coridawn has a `gst_document` table (`202610311700:51`) and `gst/documents.ts`, but `portal-json.ts` omits `doc_issue` (Table 13) entirely, and `actions.ts:184` + `amendFlow` hard-`DELETE` `gst_document` rows upon reversal/amendment, breaking cancelled-number audit continuity. Confirm retention of cancelled `gst_document` rows with `status = 'cancelled'`.
   - Status: RESOLVED -> DEC-05

6. **`OQ-06` (Credit/Debit Note Mandatory Original Invoice Link & Sec. 34(2) Time Limit)**:
   - Note that CBIC removed the 1-to-1 single-invoice restriction on Credit/Debit Notes effective 2019 (consolidated notes are allowed in GST/e-Invoice, though **every** note must cite original document reference(s) and date(s) in GSTR-1/IRN, and tax adjustment u/s 34(2) is barred after **30 November** following the end of the FY or date of GSTR-9, whichever is earlier). Confirm whether UI `sale-return` / `purchase-return` should require `>= 1` linked original invoice (1:1 or N:1) and warn/block GST adjustment past the Nov 30 deadline.
   - Status: RESOLVED -> DEC-06

7. **`OQ-07` (Non-Audit Schema Drift: 19 Drizzle TS-Only Tables & 29 SQL-Only Tables)**:
   - `packages/db/src/schema/party.ts` (12 tables) and 7 tables in `packages/db/src/schema/tax.ts` exist in TypeScript schema definitions with **zero SQL migrations**; conversely 29 live SQL migration tables (`stock_movement`, `gst_document`, `e_invoice`, `e_way_bill`, `user_totp`, `ai_*`, `po_release_*`, etc.) are missing from `packages/db/src/schema/*.ts`. Should the 19 orphaned TS tables be migrated or deprecated, and the 29 SQL-only tables brought under Drizzle schema typing?
   - Status: RESOLVED -> DEC-07

8. **`OQ-08` (Share-Link Security Policy for `ai_report`)**:
   - Currently `ai_report.share_token` (`202610311500:60`) is stored in **plaintext** (128-bit hex), has **no `expires_at`**, and lacks an `unshare()` / revoke method in `packages/services/src/ai/reports.ts`. Confirm whether share links should store SHA-256 token hashes, default TTL (e.g. 7–30 days), and expose a `revokeShare` endpoint.
   - Status: RESOLVED -> DEC-08

---

## 3. Phase 1.1 Decisions & `test:audit` Disposition (`decided-by-default` per AGENTS.md Law 8)

1. **`KNOWN_DEFECT_D3` — Positive stock opening with zero opening cost in XML (`decided-by-default`)**:
   - `packages/kernel/test/audit/forensic-audit.test.ts:65-80` passes Tally XML with `<OPENINGRATE>0/Pcs</OPENINGRATE>` and `<OPENINGVALUE>0</OPENINGVALUE>` and no `standardCost`, then asserts `rate.gt(0)`.
   - Phase 1.1 adds `stock_config.unknown_cost_policy` (`'block' | 'last_purchase_cost' | 'standard_cost'`, default `'block'`) and `stock_movement.is_provisional_cost` / `provisional_cost_source`. When opening qty > 0 arrives with cost <= 0 and no fallback cost exists, Coridawn blocks silent 0-cost valuation (or marks `openingCostMissing` / `ZERO_COST_OPENING` in migration parse preview) rather than inventing a synthetic non-zero rate.
2. **`KNOWN_DEFECT_D5` & `KNOWN_DEFECT_D5_services` — Exact rational unit conversion vs legacy 6dp `altConversion` (`decided-by-default`)**:
   - `KNOWN_DEFECT_D5` (`packages/kernel/test/audit/forensic-audit.test.ts:82-96`) asserts both `altConversion === "0.333333"` AND `33 / 0.333333 === "99.000000"`, which is mathematically contradictory (exact decimal division yields `99.000099`). Phase 1.1 adds integer `alt_ratio_numerator` / `alt_ratio_denominator` on `stock_item` & `numerator` / `denominator` on `item_unit_conversion` plus `convertUnitRatio` (`I13`) where `1/3` round-trips `33 -> 99` exactly.
   - `KNOWN_DEFECT_D5_services` inspects `apps/app/src/modules/stock/stock-screen.tsx` for `"altUnit"` UI wiring; deferred to Phase 2 Neon per Scope Law (no UI edits in 1.1).
3. **`stock_config.valuation` & GST/Procurement/Sales-Order precision (`decided-by-default`)**:
   - `stock_config.valuation` CHECK constraint widened to `'weighted_average' | 'fifo' | 'fefo'`, with pure layer consumption helper `computeLayerIssueCost` and DB issue-cost path `issueRate` in `packages/services/src/stock/postings.ts`.
   - `purchase_return` and `debit_note` share the credit-side round-off sign convention in `document-viewmodel.ts`; `document-engine.ts` matches `@coridawn/tax` per-rate GST buckets and absorbs inclusive rounding remainder on the last line of each rate group so `sum(lineTotal) === grandTotal`.

## 4. Phase 1.2 Engineering Defaults (`decided-by-default` per AGENTS.md Law 8)

9. **`P1-2-01` (Cross-GSTIN Distinct-Person Godown Transfer GL & GST Document)**:
   - Status: `decided-by-default`
   - When `transferStock` moves goods between two godowns bearing distinct non-null `branch_gstin` values (CGST Schedule I, Sec. 7(1)(c)), inventory valuation remains conserved at the entity Stock-in-hand level while posting a balanced `sales` taxable-supply voucher (`Dr Inter-Branch Stock Transfer Receivable` / `Cr Inter-Branch Stock Transfer Supply` + Output IGST or CGST/SGST based on origin/destination `state_code`) and recording a corresponding B2B `gst_document` row (`party_gstin` = destination branch GSTIN). Reversible via dedicated inter-branch clearing accounts once multi-GSTIN per-branch Trial Balance segmentation lands.

10. **`P1-2-02` (Reorder Level Import Validation Threshold & Review Flagging)**:
    - Status: `decided-by-default`
    - `validateImportedReorderLevel` enforces base-unit consistency (rejecting alternate/unknown unit suffixes such as `"50 BOX"` when base unit is `"PCS"` with `valid: false, needsReview: true`) and flags numeric values exceeding `100x` trailing 12-month monthly usage (`needsReview: true`) without silently dropping valid outlier data. Reversible per-tenant via import mapping rules.

- **MAP-01 (decided-by-default):** Branched `coridawn/map-corner` from `coridawn/ui-surfaces` (`085af359`) because `main` did not yet contain the UI-1 prerequisites (`docs/design/SURFACES.md`, `DetailPage`, `RailSection`, `coridawn/no-nested-surface`). Reversible upon merging `coridawn/ui-surfaces` into `main`.
- **MAP-02 (decided-by-default):** When `account`/`godown` geocode cache expires (`> 30` days per Google Maps Platform Terms §3.2.3(b)), `place_id` is retained indefinitely while coordinates expire: static proxy returns `204 No Content` and the UI falls back smoothly to the deterministic pincode SVG vector map until the next address edit or explicit `"Refresh location"` click.
