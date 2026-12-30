# Neon Handoff 1.1 — Exact Precision, Unit Ratios & Valuation Policy

> Produced on branch `coridawn/p1-1` (Phase 1.1). Zero UI files modified (`apps/app` UI & `packages/i18n` formatting sites inventoried below for Phase 2 Neon).

---

## 1. Schema Migration (`packages/db`)

- **Migration SQL**: [202612041900_p1_precision-and-unit-ratios.sql](file:///d:/coridawn/coridawn-desktop/packages/db/migrations/202612041900_p1_precision-and-unit-ratios.sql)
- **Drizzle Schema**: [inventory.ts](file:///d:/coridawn/coridawn-desktop/packages/db/src/schema/inventory.ts), [procurement.ts](file:///d:/coridawn/coridawn-desktop/packages/db/src/schema/procurement.ts), [sales-order.ts](file:///d:/coridawn/coridawn-desktop/packages/db/src/schema/sales-order.ts)
- **Key DDL changes** (widens rate/qty to `numeric(18,6)`, preserves reporting view `reporting.rpt_items_stock`):
  - Rates widened to `numeric(18,6)`: `stock_item.opening_rate`, `stock_item.standard_cost`, `stock_item.standard_selling_price`, `stock_opening.rate`, `price_list_line.rate`, `voucher_stock_line.rate`, `stock_movement.rate`, `purchase_order_line.rate`, `grn_line.rate`, `purchase_bill_match.po_rate`, `purchase_bill_match.bill_rate`, `sales_quotation_line.rate`, `sales_order_line.rate`, `delivery_note_line.rate`.
  - Unit conversion rational columns (`bigint`): `stock_item.{alt_ratio_numerator, alt_ratio_denominator}`, `item_unit_conversion.{numerator, denominator}` (exact `I13` rational `A -> B -> A`).
  - `stock_config`: `valuation` CHECK widened to `('weighted_average', 'fifo', 'fefo')`, plus `unknown_cost_policy` (`'block' | 'last_purchase_cost' | 'standard_cost'`) and `max_round_off numeric(18,2)`.
  - `stock_movement`: `is_provisional_cost boolean DEFAULT false`, `provisional_cost_source text`.
- **Execution note**: Local Postgres (`127.0.0.1:54845`) was offline during this run (`ECONNREFUSED`), so `pnpm db:migrate:lanes` is marked **NOT RUN** and must be executed when Postgres/Docker is up before Neon integration.

---

## 2. Shared Decimal & Money Helpers (`@coridawn/contracts/money`)

- **Module**: [packages/contracts/src/money.ts](file:///d:/coridawn/coridawn-desktop/packages/contracts/src/money.ts) (`@coridawn/contracts/money`, re-exported via `@coridawn/testing/decimal-config`).
- **Global policy**: `MONEY_DECIMAL_CONFIG = { precision: 40, rounding: Decimal.ROUND_HALF_UP, toExpNeg: -30, toExpPos: 30 }`. Legacy `precision: 28` conflict in `document-engine.ts` and `precision: 20` removed.
- **Helpers available to Neon UI / API**:
  - `D(v)`, `parseSafeDecimal(v, fallback)`, `roundTo(v, dp)`, `round2`, `round4`, `round6`
  - `formatFixed(v, dp)`, `formatMoney(v)` (2 dp), `formatRate(v)` (4 dp display per DEC-03), `formatRate6(v)` (6 dp storage), `formatQty(v)` (4 dp), `formatQty6(v)` (6 dp)
  - `computeLineTaxable`, `largestRemainderAllocate`, `allocateExactToTarget`, `reduceUnitRatio`, `convertUnitRatio`

---

## 3. ESLint Money Law Enforcement (`coridawn/no-js-number-money`)

- [packages/config/eslint/no-js-number-money.js](file:///d:/coridawn/coridawn-desktop/packages/config/eslint/no-js-number-money.js) expanded to cover:
  - `packages/kernel/src/**` -> **`"error"`** ([packages/kernel/eslint.config.js](file:///d:/coridawn/coridawn-desktop/packages/kernel/eslint.config.js))
  - `packages/tax/src/**` -> **`"error"`** ([packages/tax/eslint.config.js](file:///d:/coridawn/coridawn-desktop/packages/tax/eslint.config.js))
  - `packages/services/src/{stock,billwise,cpc,charges,transactions,gst,procurement,sales-order}/**` -> **`"error"`** ([packages/services/eslint.config.js](file:///d:/coridawn/coridawn-desktop/packages/services/eslint.config.js))
  - `packages/testing/src/**` -> **`"error"`** ([packages/testing/eslint.config.js](file:///d:/coridawn/coridawn-desktop/packages/testing/eslint.config.js))

---

## 4. UI / Reports Rate & Quantity Call Sites for Phase 2 Neon (NOT edited in 1.1)

Phase 2 Neon should migrate UI/report rate formatters from 2 dp (`formatINR` / `.toFixed(2)`) to `formatRate` (4 dp) / `formatQty` (4 dp) / rational unit helpers from `@coridawn/contracts/money` (and remove `.toFixed(2)` in `apps/app/src/lib/*` & `packages/services/src/reports/*`):

1. **Item Master, Stock Views & Opening Stock Inputs (`apps/app`)**:
   - [apps/app/src/modules/stock/item-columns.tsx:237](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/stock/item-columns.tsx#L237) — Stock/item column rate & valuation formatting (`formatINR`).
   - [apps/app/src/modules/stock/items-screen.tsx](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/stock/items-screen.tsx) & [apps/app/src/modules/stock/stock-screen.tsx](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/stock/stock-screen.tsx) — Rate/value/alternate-unit (`altUnit`) display (`KNOWN_DEFECT_D5_services` awaits UI wiring here).
   - [apps/app/src/app/(shell)/items/[itemId]/page.tsx:109](<file:///d:/coridawn/coridawn-desktop/apps/app/src/app/(shell)/items/[itemId]/page.tsx#L109>) — Item detail rate/cost formatting.
   - [apps/app/src/app/(shell)/items/actions.ts:687](<file:///d:/coridawn/coridawn-desktop/apps/app/src/app/(shell)/items/actions.ts#L687>) — Opening rate / standard cost server action serialization.
   - [apps/app/src/app/(shell)/items/item-editor/context/item-context.tsx:440-449](<file:///d:/coridawn/coridawn-desktop/apps/app/src/app/(shell)/items/item-editor/context/item-context.tsx#L440-L449>) — Opening rate / quantity state formatting.
   - [apps/app/src/app/(shell)/import/universal-master-commits.ts:2203](<file:///d:/coridawn/coridawn-desktop/apps/app/src/app/(shell)/import/universal-master-commits.ts#L2203>) — Import commit UI action rate formatting.
   - [apps/app/src/components/import/opening-allocation-dialog.tsx:258,297](file:///d:/coridawn/coridawn-desktop/apps/app/src/components/import/opening-allocation-dialog.tsx#L258) — Godown opening qty/rate inputs.
   - [apps/app/src/components/patterns/godown-opening-stock-grid.tsx:84,118](file:///d:/coridawn/coridawn-desktop/apps/app/src/components/patterns/godown-opening-stock-grid.tsx#L84) — Godown opening qty/rate grid formatting.

2. **Transaction / Voucher / Procurement Entry & Calculation UI (`apps/app`)**:
   - [apps/app/src/modules/transactions/hooks/useVoucherCalculations.ts:395,399](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/transactions/hooks/useVoucherCalculations.ts#L395) — Line rate/qty/tax live preview calculation in React hook.
   - [apps/app/src/modules/transactions/entry-flow-form.tsx:2162,2164](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/transactions/entry-flow-form.tsx#L2162) — Rate/qty `.toFixed` formatting in form submission.
   - [apps/app/src/modules/transactions/hydrate-initial-flow.ts:339,414](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/transactions/hydrate-initial-flow.ts#L339) — Flow hydration rate/qty normalization.
   - [apps/app/src/components/vouchers/inventory-lines-table.tsx:59](file:///d:/coridawn/coridawn-desktop/apps/app/src/components/vouchers/inventory-lines-table.tsx#L59) — Inventory line rate/qty formatting.
   - [apps/app/src/lib/procurement/autofill.ts:123,131](file:///d:/coridawn/coridawn-desktop/apps/app/src/lib/procurement/autofill.ts#L123) & [apps/app/src/modules/procurement/procurement-source-picker-dialog.tsx:398](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/procurement/procurement-source-picker-dialog.tsx#L398) — PO/GRN rate/qty autofill display.
   - [apps/app/src/app/(shell)/assistant/staged-actions.ts:150](<file:///d:/coridawn/coridawn-desktop/apps/app/src/app/(shell)/assistant/staged-actions.ts#L150>) & [apps/app/src/app/(shell)/vouchers/ai-actions.ts:160,252](<file:///d:/coridawn/coridawn-desktop/apps/app/src/app/(shell)/vouchers/ai-actions.ts#L160>) & [apps/app/src/modules/bridge/bridge-batch-item-card.tsx:93](file:///d:/coridawn/coridawn-desktop/apps/app/src/modules/bridge/bridge-batch-item-card.tsx#L93).

3. **Dashboard, Reports & Locale Formatters**:
   - [apps/app/src/lib/dashboard-data.ts](file:///d:/coridawn/coridawn-desktop/apps/app/src/lib/dashboard-data.ts) (14 `.toFixed`/Decimal format sites).
   - [apps/app/src/lib/report-data.ts](file:///d:/coridawn/coridawn-desktop/apps/app/src/lib/report-data.ts) (40 `.toFixed`/`formatINR` sites across inventory & accounting reports).
   - [packages/services/src/reports/coa-tree.ts](file:///d:/coridawn/coridawn-desktop/packages/services/src/reports/coa-tree.ts) (16 sites) & [packages/services/src/reports/registers.ts](file:///d:/coridawn/coridawn-desktop/packages/services/src/reports/registers.ts) (13 sites) — Report query formatters outside 1.1 calculation scope.
   - [packages/i18n/src/index.ts](file:///d:/coridawn/coridawn-desktop/packages/i18n/src/index.ts) & [packages/i18n/src/inr.ts](file:///d:/coridawn/coridawn-desktop/packages/i18n/src/inr.ts) — Global INR/rate/qty locale formatting helpers.

---

## 5. `test:audit` Status after Phase 1.1

- **Now passing in `test:audit`**: `KNOWN_DEFECT_D2`, `KNOWN_DEFECT_D2_services`, `KNOWN_DEFECT_S0_09_tax`, `KNOWN_DEFECT_S0_09_precision`, `KNOWN_DEFECT_S1_01_tax_rounding`.
- **Remaining red in `test:audit`** (not weakened; documented in [OPEN-QUESTIONS.md](file:///d:/coridawn/coridawn-desktop/docs/audit/OPEN-QUESTIONS.md)):
  - Out-of-scope for 1.1: `KNOWN_DEFECT_D1` (1.2), `KNOWN_DEFECT_D4` (stock UI/reorder), `KNOWN_DEFECT_D6` (1.2), `KNOWN_DEFECT_S1_01` (TDS threshold in 1.3), `KNOWN_DEFECT_S1_02_gst_einvoice` (1.3/DB), `KNOWN_DEFECT_D13` (UI).
  - Logged contradictions in `OPEN-QUESTIONS.md`: `KNOWN_DEFECT_D3` (XML has 0 opening cost + 0 standardCost), `KNOWN_DEFECT_D5` (asserts 6dp float `0.333333` round-trips 33 -> 99.000000), `KNOWN_DEFECT_D5_services` (expects UI `"altUnit"` in `stock-screen.tsx`).
