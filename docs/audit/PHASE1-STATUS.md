# Phase 1 Consolidation Status (`coridawn/p1-consolidate`)

> Consolidated Phase 1 verification across `p1-1`, `p1-2`, `p1-3`, `p1-4`, `p1-8`, `p1-9`, `p1-10`, and `p1-consolidate` (`DEC-00..18`) against Docker Postgres 16 on canonical port `54330` with `CORIDAWN_REQUIRE_DB=1`.

---

## 1. S0 & S1 Accounting/Compliance Findings

| ID | Summary | Phase 1 Status | Verification & Test IDs | DB-Verified |
|---|---|---|---|---|
| **S0-01** (`D1`) | Inventory sub-ledger ↔ GL tie-out (`importItems`, `commitStockItems`, `receiveGrn`, `v_stock_gl_recon`, `backfill:stock-gl`) | **Fixed** (core/services & importers; NBTC 330-item rehearsal & backfill `diff = 0.00`) | `KNOWN_DEFECT_D1`, `p1-2-inventory-gl.test.ts`, NBTC rehearsal (`KNOWN_DEFECT_D1_services` uses static stub mock returning `[]`) | **yes** |
| **S0-02** (`D2`) | Authoritative stock value + 6dp rate precision & weighted-average / FIFO / FEFO conservation | **Fixed** | `KNOWN_DEFECT_D2`, `KNOWN_DEFECT_D2_services`, `p1-1-precision-golden.test.ts`, `stock-valuation.test.ts` | **yes** |
| **S0-03** (`D3`) | Zero-cost stock handling & provisional valuation (`DEC-13`) | **Fixed per DEC-13** (`unknown_cost_policy = 'provisional'`, `is_free_of_cost`, Books Health flagging, optional `'block'` mode; audit test `D3` expects pre-DEC-13 `'block'` failure) | `p1-2-inventory-gl.test.ts`, `p1-1-precision-golden.test.ts`, `books-health.test.ts`, NBTC rehearsal (`KNOWN_DEFECT_D3` red by `DEC-13`) | **yes** |
| **S0-04** | `stock_journal` & godown transfer GL exclusion + `Dr = Cr` guard + 0-line memorandum | **Fixed** | `KNOWN_DEFECT_S0_04`, `p1-8-kernel-integrity.test.ts`, `v11-godown-integrity.test.ts` | **yes** |
| **S0-05** | Transactional `reverseVoucher` & `amendFlow` across GL, stock, bill-wise, CPC, PO/bank match + `gst_document` non-deletion (`DEC-05`) | **Fixed** (kernel & services; UI route callers wired separately in Neon) | `KNOWN_DEFECT_S0_05`, `p1-8-kernel-integrity.test.ts`, `p1-8-idempotency-reversal.test.ts` (13-type differential) | **yes** |
| **S0-06** | Report Studio AST SQL allowlist (`pgsql-parser`), `report_reader` (`NOBYPASSRLS`), `security_invoker = true` views, no `pgClient` fallback | **Fixed** (live DB views fixed in `202612042200_p1-9`; audit view check scans historical SQL file) | `KNOWN_DEFECT_S0_06`, `p1-9-security-isolation.test.ts`, `report-studio.test.ts`, `verify:rls` | **yes** |
| **S0-07** | Append-only `audit_log` + SHA-256 hash chain (`DEC-15`), `fn_protect_posted_voucher` (`DEC-17`), `FORCE RLS` (`user_totp`, `idempotency_key`, `billing_promo_redemption`, `sandbox_token_cache`) | **Fixed** (live DB & triggers fixed in `p1-9` + `p1-consolidate`; static audit test `S0-07` inspects historical SQL) | `p1-3-lifecycle-audit.test.ts` (50 concurrent posts + tamper check), `p1-9-security-isolation.test.ts`, `verify:rls` | **yes** |
| **S0-08** | Atomic `INSERT ... ON CONFLICT DO NOTHING` idempotency, row locks (`FOR UPDATE`), webhook event deduplication, DB-backed `/api/jobs/run` (`job_run`) | **Fixed** | `KNOWN_DEFECT_S0_08`, `p1-8-kernel-integrity.test.ts`, `p1-8-idempotency-reversal.test.ts` (20-way races) | **yes** |
| **S0-09** | Unified Decimal precision (`40`, `ROUND_HALF_UP`), `debit_note` round-off sign fix, line-level GST buckets, JS `number` money arithmetic elimination (`coridawn/no-js-number-money: "error"`) | **Fixed** | `KNOWN_DEFECT_S0_09_tax`, `KNOWN_DEFECT_S0_09_precision`, `KNOWN_DEFECT_S1_01_tax_rounding`, `p1-1-money-invariants.test.ts` (10,000 runs) | **yes** |
| **S1-01** | Date-versioned `statutory_rule` TDS/TCS engine (`ITA 1961` / `ITA 2025`), FY cumulative thresholds, per-month `194I`, `194Q`, `194T`, Sec 197 LDC, no-PAN, `43B(h)` MSME report | **Fixed** (per `DEC-01` & `DEC-11`; payment codes pending CBDT feed noted in `PENDING-SOURCES.md`) | `KNOWN_DEFECT_S1_01`, `p1-10-gst-reports-tieout.test.ts`, `tds-tcs` unit tests | **yes** |
| **S1-02** | Deferred RCM ITC (`DEC-04`), CN/DN IRN + 30-day rule (`DEC-10`), GSTR-1 DN CDNR/CDNUR, CN HSN Table 12, Table 13 `doc_issue` (`DEC-05`), `commercial_only` (`DEC-06`) | **Fixed** | `KNOWN_DEFECT_S1_02_gst_einvoice`, `p1-10-gst-reports-tieout.test.ts`, `einvoice-ewaybill.test.ts` | **yes** |
| **S1-03** (`D6`) | Strict voucher lifecycle `draft -> posted -> reversed/amended/cancelled`, numbering on post only (`_draft_ref` on drafts) | **Fixed in kernel/DB** (UI badge/header cleanup queued for Neon `1.6`) | `KNOWN_DEFECT_D6`, `p1-3-lifecycle-audit.test.ts` (`KNOWN_DEFECT_D6_ui` open for Neon `1.6`) | **yes** (kernel) / **no** (UI) |
| **S1-04** (`D8`) | Complete 13-type `DOC_TYPE_CAPABILITIES_REGISTRY`, mandatory CN/DN original-invoice link / reason code / `commercial_only` (`DEC-06`) | **Fixed in contracts/services** (UI form gating queued for Neon `1.6`) | `p1-3-capabilities-masters.test.ts`, `p1-10-gst-reports-tieout.test.ts` (`KNOWN_DEFECT_D8` UI open for Neon `1.6`) | **yes** (engine) / **no** (UI) |
| **S1-05** | Shared `VOUCHER_EFFECTIVE_POSTED_SQL` predicate excluding cancelled/optional/post-dated/memorandum/reversed/amended from registers & `getSalesTrend` | **Fixed** | `p1-10-gst-reports-tieout.test.ts`, `reports-consistency.test.ts` | **yes** |

---

## 2. Observed Defect Tracker (`D1`–`D18`)

| Defect | Area & Audit Test ID | Status | Notes / Owner | DB-Verified |
|---|---|---|---|---|
| **D1** | Stock sub-ledger vs GL (`KNOWN_DEFECT_D1`, `D1_services`) | **Fixed** (engine & backfill) | `importItems` + `commitStockItems` + `backfill:stock-gl` verified on 330-item NBTC (`diff = 0.00`). UI recon banner polish queued for Neon `1.7` | **yes** |
| **D2** | Valuation value-first math (`KNOWN_DEFECT_D2`, `D2_services`) | **Fixed** | Green in `@coridawn/kernel` and `@coridawn/services` audit suites | **yes** |
| **D3** | Zero-cost opening (`KNOWN_DEFECT_D3`) | **Fixed per DEC-13** | Provisional valuation + `is_free_of_cost` + Books Health alerts; pre-DEC-13 `'block'` assertion stays red by policy | **yes** |
| **D4** | Unified low-stock & reorder sanity (`KNOWN_DEFECT_D4`) | **Fixed** (`P1-2-02`) | Green in `@coridawn/services` audit suite | **yes** |
| **D5** | Integer `alt_ratio_numerator`/`denominator` (`KNOWN_DEFECT_D5`, `D5_services`) | **Fixed in contracts/kernel** | Kernel rational conversion exact (`I13`); legacy `altConversion` test + `stock-screen.tsx` UI formatting queued for Neon `1.5`/`1.7` | **yes** |
| **D6** | Draft/Reversed status & number allocation (`KNOWN_DEFECT_D6`, `D6_ui`) | **Fixed in kernel/DB** | `KNOWN_DEFECT_D6` green; `D6_ui` (`voucher-detail-client.tsx`, `PageHeader.tsx`) queued for Neon `1.6` | **yes** |
| **D7** | Generated books-impact explanations (`KNOWN_DEFECT_D7`) | **Fixed in contracts/services** | Generator tested in `books-effects.test.ts`; `BooksTab.tsx` / `AccountingImpactSheet.tsx` UI switch queued for Neon `1.6` | **no** |
| **D8** | Credit note capability gating & orig-invoice link (`KNOWN_DEFECT_D8`) | **Fixed in contracts/services** | `DetailsGrid`/`FooterBlocks` UI enforcement queued for Neon `1.6` | **no** |
| **D9** | Tenant identity header & single capital ledger (`KNOWN_DEFECT_D9`) | **Fixed in DB/seeds** | Constitution-aware `Proprietor Capital` merge migration applied; `PageHeader.tsx` UI priority queued for Neon `1.6` | **yes** |
| **D10** | CoA header summary vs table totals (`KNOWN_DEFECT_D10`) | **Open (Neon 1.7)** | UI summary prop wiring in `accounts-screen.tsx` | **no** |
| **D11** | Cost Centre Summary pagination/silent cap & `₹` formatting (`KNOWN_DEFECT_D11`) | **Open (Neon 1.7 / Phase 3)** | `report-view.tsx` UI pagination + currency formatting | **no** |
| **D12** | Raw stock difference banner format (`KNOWN_DEFECT_D12`) | **Fixed in services** | `KNOWN_DEFECT_D12` audit test green; UI `<Money>` component swap in Neon `1.7` | **no** |
| **D13** | Date formats + zero `mfgDate` today default (`KNOWN_DEFECT_D13`) | **Partial** | `mfgDate` data-layer safeguard verified; UI date formatter standardization queued for Phase 2 / Neon `1.7` | **yes** |
| **D14** | Print layout chrome leakage (`KNOWN_DEFECT_D14`) | **Open (Phase 2/3 UI)** | `LineTable.tsx` + `print.css` classes | **no** |
| **D15** | Structured party address/phone (`KNOWN_DEFECT_D15`) | **Fixed in DB/contracts/services** | `party_address`/`party_contact` tables + phone regex backfill; `@coridawn/services` `./party` export & UI form queued for Neon `1.5`/`1.6` | **yes** |
| **D16** | Godown state/GSTIN & default godown (`KNOWN_DEFECT_D16`) | **Fixed in DB/services** | `KNOWN_DEFECT_D16` audit test green; cross-GSTIN transfer supply (`P1-2-01`) verified | **yes** |
| **D17** | Combobox height & table filter portal clipping | **Open (Phase 2/3 UI)** | Tracked in `ui-debt.md` per spec | **no** |
| **D18** | Field registry & importer template parity (`KNOWN_DEFECT_D18`) | **Schema/Contracts Done** | `verify:parity`: `530` stored specs, `0` unmapped DB cols, `57` open manifest items (`35` Zod/handler wiring) queued for Neon `1.5` | **yes** |

---

## 3. `decided-by-default` Summary (`OPEN-QUESTIONS.md`)

- **`P1-2-01`**: Cross-GSTIN godown transfers preserve entity-level Stock-in-hand while posting a balanced `sales` taxable-supply voucher (`Dr Inter-Branch Stock Transfer Receivable` / `Cr Inter-Branch Stock Transfer Supply` + Output IGST or CGST/SGST) and B2B `gst_document`.
- **`P1-2-02`**: `validateImportedReorderLevel` enforces base-unit matching (`valid: false, needsReview: true`) and flags values `> 100x` trailing 12-month monthly usage (`needsReview: true`) without dropping valid outlier data.
