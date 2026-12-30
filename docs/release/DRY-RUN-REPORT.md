# Production-Like Upgrade & Dry-Run Rehearsal Report (Phase 1)

**Target Baseline:** `de972504` (`drizzle` + `82` pre-Phase-1 lane migrations)  
**Target Upgrade:** All `8` hardened Phase 1 migrations (`202612041900` through `202612081000`)  
**Engine:** PostgreSQL 17 (Docker canonical target `127.0.0.1:54330`, `lock_timeout = '5s'`, `statement_timeout = '60s'`)

---

## 1. Rehearsal Tenant Corpus (Seeded on Pre-Phase-1 `de972504` Schema)

1. **Demo Starter Trading Co** (`private_limited`, state `29`): `10` stock items totaling `₹1,50,000.00`, GL `Stock-in-Hand = ₹1,50,000.00`, `Owner / Proprietor = ₹1,50,000.00 Cr`, `1` posted sales voucher (`₹10,000.00`).
2. **Nav Bharat Trading Corporation (NBTC)** (`sole_proprietorship`, state `07`):
   - `330` stock items totaling `₹2,64,20,449.41` (incl. `2 × 439.55 = 879.09`, `96 × 2372.73 = 227781.82`, `33 × 1148.00 = 37883.93`) with GL `Stock-in-Hand = ₹0.00` (reproducing D1).
   - Duplicate capital ledgers under Capital Account: `Owner / Proprietor` (`₹5,00,000.00 Cr`) and `RAJ KUMAR AGARWAL` (`₹2,50,000.00 Cr`).
   - Party addresses with embedded phone/pincode/email (`Delhi Industrial Traders`, `Haryana Adhesive Suppliers`).
   - Anomalous vouchers: `NBTC/26-27/0002` (`status = 'posted', is_cancelled = true`) and draft `NBTC/26-27/0099` (`status = 'draft', draft_ref = NULL`).
   - `25` pre-existing `audit_log` rows (`row_hash = NULL`).

---

## 2. Timed Phase 1 Migration Upgrade (`de972504` -> HEAD)

Total upgrade wall time across all `8` migrations: **`1,800.5 ms` (`1.80 s`)** — zero lock timeouts, zero errors.

| Migration                                                | Risk Class                           | Key Lock / Guard Pattern                                                                                                                                 | Rehearsal Time |
| -------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `202612041900_p1_precision-and-unit-ratios.sql`          | Medium-Lock                          | `DROP/CREATE VIEW` `rpt_items_stock`; widen stock/procurement numeric columns `numeric(18,6)`; `NOT VALID` + `VALIDATE` CHECKs                           | `501.4 ms`     |
| `202612042000_p1-8_kernel-integrity-s0-04-05-08.sql`     | Additive + Low-Lock Trigger          | `CREATE TABLE idempotency_key`, `job_run`; `CREATE OR REPLACE` triggers/RLS                                                                              | `146.8 ms`     |
| `202612042100_p1-2_inventory-gl-valuation.sql`           | Additive + Safe Rollout              | Conditional rate widen (`numeric_scale < 6`); existing companies set `periodic`, new companies default `perpetual`; create `v_stock_gl_recon`            | `202.0 ms`     |
| `202612042200_p1-9_security-rls-audit-share.sql`         | Medium-Lock + Tolerant Role/Backfill | Tolerant `report_reader` DO blocks; chunked `1,000`-row `audit_log` hash-chain backfill; `share_link` TTL/hash columns; `NOT VALID` lifecycle constraint | `357.4 ms`     |
| `202612051000_p1-3_lifecycle-audit-identity-masters.sql` | Additive + Backfill                  | Draft `draft_ref` / `'DRAFT'` repair + audit triggers on voucher/account/item                                                                            | `119.8 ms`     |
| `202612061000_p1-10_statutory-rules-gst-rcm-msme.sql`    | Additive                             | New `statutory_rule` + `sec197_certificate` tables; `company.aato_band`/`rcm_itc_recognition` + GST note columns                                         | `167.8 ms`     |
| `202612071000_p1-4_parity-schema-columns.sql`            | Additive                             | Parity columns (`gst_treatment`, `msme_*`, etc.) with `IF NOT EXISTS`                                                                                    | `40.2 ms`      |
| `202612081000_p1-consolidate_dec13-to-18.sql`            | Low-Lock + Safe Rollout              | `company.enforce_note_link` (`DEFAULT 'warn'`), `fn_repair_voucher_status()`, `stock_movement` replay-guarded immutability, DEC-18 grants                | `265.1 ms`     |

### Post-Migration Safe Rollout Verification

- Existing upgraded tenants (`Demo Starter Trading Co`, `Nav Bharat Trading Corporation`): `inventory_accounting_mode = 'periodic'`, `enforce_note_link = 'warn'`.
- Newly created post-upgrade company: `inventory_accounting_mode = 'perpetual'`, `enforce_note_link = 'warn'`.

---

## 3. Data Script Dry-Run Results (Nothing Auto-Applied by Deploy)

### A. `pnpm backfill:stock-gl --dry-run` (Default Safe Mode)

- **Demo Starter Trading Co**: `inventoryAccountingMode = "periodic"`, `subledgerBefore = "150000.00"`, `glBefore = "150000.00"`, `diffBefore = "0.00"`, `adjustmentAmount = "0.00"`, `status = "balanced"`.
- **Nav Bharat Trading Corporation**: `inventoryAccountingMode = "periodic"`, `subledgerBefore = "26420449.41"`, `glBefore = "0.00"`, `diffBefore = "26420449.41"`, `adjustmentAmount = "0.00"`, `status = "skipped_periodic"` (`"Company uses periodic inventory accounting mode (pass --enable-perpetual to opt in)"`).

### B. `pnpm backfill:stock-gl --dry-run --enable-perpetual` (Planned Per-Tenant Pilot Preview)

- **Demo Starter Trading Co**: `createdOpeningMovements = 10` (`stock_movement`), GL `adjustmentAmount = "0.00"` (`status = "balanced"`).
- **Nav Bharat Trading Corporation**:
  - `createdOpeningMovements = 330` (`stock_movement` + `stock_valuation_event` opening layers).
  - GL adjustment planned: `subledgerBefore = "26420449.41"`, `glBefore = "0.00"`, `diffBefore = "26420449.41"`, `adjustmentAmount = "26420449.41"`, `contraAccountName = "Stock opening"`, `diffAfter = "0.00"`, `status = "planned"`.

### C. `pnpm exec tsx scripts/backfill-voucher-lifecycle.ts --dry-run`

- `scanned = 0`, `fixedCancelledStatus = 0`, `fixedDraftNumbers = 0`, `backfilledDraftRefs = 0`.
- _Why `0`_: `202612051000` + `fn_repair_voucher_status()` in `202612081000` already repaired NBTC's anomalies cleanly (`NBTC/26-27/0099` -> `voucher_number = 'DRAFT'`, `draft_ref = 'DRF-57BC08'`; `NBTC/26-27/0002` -> `status = 'cancelled'`) with `audit_log` rows recorded (`REPAIR_VOUCHER_STATUS`, `UPDATE`).

### D. `pnpm exec tsx scripts/merge-duplicate-capital-ledgers.ts --dry-run`

- `scannedCompanies = 2`, `companiesWithDuplicates = 1`.
- **NBTC Plan**: Survivor `Owner / Proprietor` (`OWNER_CAP`), Duplicate merged `["RAJ KUMAR AGARWAL"]` (`1` duplicate ID; `Stock opening` safely excluded), `movedVoucherLines = 0`, `mergedClosingBalance = "750000.00 (credit)"` (`₹5,00,000.00 + ₹2,50,000.00`).

### E. `pnpm exec tsx scripts/migrate-party-contact-address.ts --dry-run`

- `scanned = 4`, `changed = 4`, `phoneExtractedForReview = 2` (NBTC customer `9811022334` + NBTC supplier `9910099100`), `pincodeExtracted = 4`.

---

## 4. NBTC Balance Sheet Before vs After Pilot `--apply --enable-perpetual`

_(Simulated on rehearsal DB post-dry-run; production remains unchanged until the owner runs the pilot command manually.)_

| Balance Sheet / P&L Section                             | Before Opt-In (`periodic`)              | After NBTC Pilot (`perpetual`)                          | Delta / Reconciliation |
| ------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------- | ---------------------- |
| **Assets** (incl. `Stock-in-Hand`)                      | `₹7,95,000.00` (`Stock = ₹0.00`)        | `₹2,72,15,449.41` (`Stock = ₹2,64,20,449.41`)           | `+₹2,64,20,449.41`     |
| **Liabilities & Capital** (incl. `Stock opening`)       | `-₹7,80,000.00`                         | `-₹2,72,00,449.41` (`Stock opening = -₹2,64,20,449.41`) | `-₹2,64,20,449.41`     |
| **Income**                                              | `-₹45,000.00`                           | `-₹45,000.00`                                           | `₹0.00`                |
| **Expense**                                             | `₹30,000.00`                            | `₹30,000.00`                                            | `₹0.00`                |
| **Net Trial Balance** (`Assets + Liab/Cap + Inc + Exp`) | **`₹0.00`**                             | **`₹0.00`**                                             | Balanced               |
| **`v_stock_gl_recon` (`subledger - gl`)**               | `₹2,64,20,449.41` (`periodic` unposted) | **`₹0.00`** (`26420449.41 - 26420449.41`)               | Reconciled             |
