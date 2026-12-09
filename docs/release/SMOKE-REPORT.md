# Phase 1 Browser Smoke Report

**Suite:** `apps/app/e2e/release-smoke.spec.ts` (`--project=chromium`, production `next start` builds for `@coridawn/app` + `@coridawn/accounts`, isolated PostgreSQL `hisab_qa` migrated through all `90` lanes)  
**Result:** **`1 passed (2.2m)`** — `0` uncaught page errors, `0` unexpected console errors.

---

## Real Production Runtime Defect Caught & Fixed During Smoke

- **Issue:** Importing `"pgsql-parser"` at module top level inside `packages/services/src/reports/sql-ast-allowlist.ts` caused Next.js/Turbopack to statically inline Emscripten `libpg-query/wasm/libpg-query.wasm` and mangle `__dirname` to `/ROOT/node_modules/...`, triggering `ENOENT` in SSR/API builds.
- **Minimal Fix:** Switched `ensureSqlParserLoaded()` to lazy Node runtime loading via `process.getBuiltinModule("node:module")` (`createRequire` anchored cleanly on disk) guarded by `typeof globalThis.window === "undefined"`, and added `outputFileTracingIncludes` in `apps/app/next.config.ts`. Rebuilt both `@coridawn/app` and `@coridawn/accounts`; zero WASM errors remain.

---

## Verified End-to-End Flows

| # | Flow | Assertions Verified | Screenshot |
|---|---|---|---|
| 1 | **Sign-in Gate & Auth Onboarding** | `/dashboard` redirects unauthenticated requests to `/sign-in`; QA session & company onboarding create a clean tenant. | — |
| 2 | **Home & Indi AI Assistant Drawer** | Home heading loads; `AI assistant` opens non-reflowing `[role="complementary"]` drawer cleanly. | [01-home-ai-assistant.png](./screenshots/01-home-ai-assistant.png) |
| 3 | **Purchase Bill** | Vendor selection, supplier ref (`SUP-INV-1001`), line item qty/rate, Books & CPC confirms `Purchase / Expense Account` (no `"Net taxable sales value"` or `"Ind AS 115"`), posts via kernel. | — |
| 4 | **Sales Invoice & Print Layout** | Posts `INV/26-27/0001` (`₹4,720.00`), celebration modal appears, `/vouchers/[id]/print?format=tax-invoice` renders clean paper view. | [02-sales-invoice-posted.png](./screenshots/02-sales-invoice-posted.png) |
| 5 | **Credit Note (Capabilities + Safe Rollout)** | Verifies Due Date, `Add PO #`, `E-Way / Vehicle`, Bank/UPI QR & payment terms are hidden; Books & CPC never says `"Income increases"`. Posts both linked original-invoice CN and unlinked CN under `enforce_note_link = 'warn'`. | [03-credit-note-clean.png](./screenshots/03-credit-note-clean.png) |
| 6 | **Payment Received** | Selects customer on `/sales/payments-received/new`, enters `1000`, posts receipt. | — |
| 7 | **Voucher Reversal** | Cancels posted `INV/26-27/0001` via `"Cancel this entry"` -> `"Confirm cancellation"`; status updates cleanly to `Cancelled`/`Reversed` with `0` conflicting `Draft` badges. | — |
| 8 | **Stock Recon Banner** | `/stock` displays `"Stock matches books"` (`diff = ₹0.00` between subledger and GL). | [04-stock-recon.png](./screenshots/04-stock-recon.png) |
| 9 | **Financial Statements** | `/reports/trial-balance`, `/reports/balance-sheet`, and `/reports/profit-loss` render without errors. | — |
| 10 | **Cost Centre Summary (18 Rows)** | Seeded `18` cost centres (`Smoke CC 01`..`Smoke CC 18`); `/reports/cost-profit-centres` -> `Cost Centre Summary` renders all 18 rows with INR formatting (no 10-row truncation). | [05-cost-centres-18.png](./screenshots/05-cost-centres-18.png) |
| 11 | **Item Import Wizard** | `/import` uploads generated `items` `.xlsx` workbook, maps columns, validates, and completes persistence (`Import complete`). | — |
| 12 | **Public Payment Link (`/pay/[token]`)** | Resolves active token via `resolve_payment_link_by_token`, renders company name & `₹4,720.00` checkout state. | [06-pay-token.png](./screenshots/06-pay-token.png) |
| 13 | **Report Studio Guarded SQL** | Rejects `DROP TABLE voucher` with `"Only read-only SELECT queries are allowed"`; executes `SELECT ... FROM reporting.rpt_bills` returning rows cleanly under `report_reader`. | [07-report-studio-sql.png](./screenshots/07-report-studio-sql.png) |
