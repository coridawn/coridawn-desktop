# REALITY.md — ground truth audit

Written 31 Oct 2026 by Wave 0. This file, not docs/STATE.md, is the authority on what exists.
Re-audit before trusting any row: evidence commands are given per row.

Legend: **REAL** = works end to end on real data · **PARTIAL** = exists, incomplete or unwired ·
**MOCK** = renders fixture data · **BROKEN** = does not compile or run · **ABSENT** = not started.

Baseline: commit `95bc825` on branch `integration`. `pnpm turbo run typecheck` = 11/11 green.

| Area                         | Status      | Evidence                                                                                                                                                                                                                                                                                                                 | Key paths                                                                                                                          |
| ---------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Toolchain / typecheck        | REAL        | `pnpm turbo run typecheck` → `Tasks: 11 successful, 11 total`                                                                                                                                                                                                                                                            | `packages/config/tsconfig/*.json`                                                                                                  |
| Lint                         | PARTIAL     | `pnpm turbo run lint` not run since baseline; custom v13 rules (no mock imports, no native dialogs, no console.log, no direct icon imports) are NOT yet implemented                                                                                                                                                      | `eslint.config.*` per package                                                                                                      |
| `pnpm gate`                  | ABSENT→REAL | built by W0                                                                                                                                                                                                                                                                                                              | `scripts/gate.mjs`                                                                                                                 |
| DB schema + migrations       | REAL        | 15 SQL files in `packages/db/drizzle/`, applied by drizzle `migrate()`                                                                                                                                                                                                                                                   | `packages/db/src/schema/{company,membership,fiscal_year,audit_log,gst-state,idempotency_key,user,kernel,plan,import,inventory}.ts` |
| Lane-prefixed SQL runner     | ABSENT→REAL | built by W0; applies `packages/db/migrations/*.sql` in filename order after the drizzle journal                                                                                                                                                                                                                          | `scripts/db-migrate.mjs`                                                                                                           |
| Orphaned schema files        | PARTIAL     | `party.ts` (12 tables) and `tax.ts` (10 tables, incl. `tax_rate` with `source_url`/`effective_from`/`verified`) exist and typecheck, but are NOT exported from `schema/index.ts` and NO migration creates them. Reuse in Lane B / Lane E; do not import until migrated.                                                  | `packages/db/src/schema/{party,tax}.ts`                                                                                            |
| RLS / tenancy                | REAL        | `packages/db/src/__tests__/tenancy.test.ts` covers set_config locality, cross-company denial on `company` and `fiscal_year`, 12-way concurrent isolation                                                                                                                                                                 | `packages/db/src/index.ts` (`withTenantTx`, `withUserTx`, `validateDbTarget`)                                                      |
| Kernel (voucher engine)      | REAL        | 12 voucher types; `createDraftVoucher`, `postVoucher`, `createAndPostVoucher`, `reverseVoucher`, `amendVoucher`, `previewVoucher`, `previewVoucherLedgerEffects`, `getNextVoucherNumber`, `fromSingleEntry`. Gapless numbering via advisory lock. Golden dataset gate ties out 8 voucher types to hand-derived balances. | `packages/kernel/src/index.ts` (1122 LOC), `packages/kernel/src/client.ts`                                                         |
| Tally migration engine       | REAL        | parse/xml/tally/commit modules + 3 test files                                                                                                                                                                                                                                                                            | `packages/kernel/src/migration/`                                                                                                   |
| Masters seed                 | REAL        | `seedCompanyMasters` writes 29 predefined account groups (with `reserved_key`), 10 predefined ledgers, 8 units, 8 voucher types, 8 numbering sequences. Idempotent on voucher types + sequences, NOT on groups/ledgers.                                                                                                  | `packages/db/src/seeds/index.ts`                                                                                                   |
| Demo seed (`pnpm seed:demo`) | ABSENT→REAL | built by W0                                                                                                                                                                                                                                                                                                              | `scripts/seed-demo.mjs`                                                                                                            |
| `packages/contracts`         | ABSENT→REAL | built by W0: TaxEngine, StockEngine, ReportQueries, EInvoiceProvider, NotificationSink, Clock + no-op impls                                                                                                                                                                                                              | `packages/contracts/src/`                                                                                                          |
| `packages/services`          | ABSENT→REAL | built by W0: dashboard ReportQueries on posted kernel data                                                                                                                                                                                                                                                               | `packages/services/src/`                                                                                                           |
| Auth (Better Auth)           | REAL        | `packages/auth/src/__tests__/auth.test.ts`; `/api/auth/[...all]` route live                                                                                                                                                                                                                                              | `packages/auth/`, `apps/app/src/app/api/auth/`                                                                                     |
| Companies + switcher         | REAL        | `/api/switch-company`, `/api/memberships`, session `active_company_id` (migration 0008)                                                                                                                                                                                                                                  | `apps/app/src/components/shell/account-menu.tsx`                                                                                   |
| Onboarding                   | REAL        | `apps/accounts/src/__tests__/onboarding-r3.test.ts` + 2 Playwright specs                                                                                                                                                                                                                                                 | `apps/accounts/`                                                                                                                   |
| Vouchers UI (P6)             | REAL        | list with filters, new-entry form (12 types, single-entry mode, bill + cost-centre allocations), document page                                                                                                                                                                                                           | `apps/app/src/app/(shell)/vouchers/`, `apps/app/src/components/vouchers/`                                                          |
| Dashboard                    | MOCK        | `dashboard-view.tsx` reads `@/lib/mock` (aginging, kpis, salesTrend, topCustomers) and renders `<SampleBadge>` 3×. Rebuilt on real data in Phase 0.                                                                                                                                                                      | `apps/app/src/components/dashboard/dashboard-view.tsx`, `apps/app/src/lib/mock.ts`                                                 |
| Reports                      | MOCK        | `reports-index.tsx` reads `@/lib/mock`. No trial balance / P&L / balance sheet / ledger / day book. Lane C.                                                                                                                                                                                                              | `apps/app/src/app/(shell)/reports/`                                                                                                |
| Inventory / stock            | PARTIAL     | Tables exist (`unit`, `stock_group`, `stock_item`, `godown`, `voucher_stock_line`, …) and the voucher form writes stock lines, but there is no StockEngine, no valuation, no stock screens. Lane B.                                                                                                                      | `packages/db/src/schema/inventory.ts`                                                                                              |
| Parties                      | PARTIAL     | `account.is_party` / `party_type` / `gstin` / `state_code` columns are REAL and used by vouchers; the richer `party*` tables are orphaned (see above). Lane B.                                                                                                                                                           | `packages/db/src/schema/kernel.ts:37`                                                                                              |
| Tax / GST                    | PARTIAL     | `packages/tax` has a REAL GSTIN validator (`gstin.test.ts`). No TaxEngine, no `tax_rate` migration, no GST screens. Lane E.                                                                                                                                                                                              | `packages/tax/src/`, `docs/ca-signoff.md`                                                                                          |
| AI panel                     | ABSENT      | `packages/ai` exists (provider wiring) but there is no chat UI, no tools, no assistant routes. Lane D.                                                                                                                                                                                                                   | `packages/ai/`                                                                                                                     |
| Automation / bank import     | PARTIAL     | `import_job` tables + `/api/import/[jobId]/{run,retry}` exist for Tally; no job runner, no recurring entries, no reminders, no bank CSV. Lane F.                                                                                                                                                                         | `packages/db/src/schema/import.ts`, `apps/app/src/lib/import-access.ts`                                                            |
| e-invoice / e-way bill       | ABSENT      | Contract + mock provider built by W0; real filing is V2. Lane E.                                                                                                                                                                                                                                                         | `packages/contracts/src/e-invoice.ts`                                                                                              |
| i18n                         | MOCK        | `packages/i18n` exports `locales = ["en","hi"]` and imports `./messages/hi`. D1 says English only — Hindi removal is Phase 0. `formatINR` / `formatINRCompact` / `formatNumber` / `groupIndian` are REAL and tested.                                                                                                     | `packages/i18n/src/{index,inr}.ts`, `packages/i18n/src/messages/hi.ts`                                                             |
| UI kit                       | REAL        | `packages/ui` (Base UI + coss + ReUI-style data grid on TanStack Table v8 + Virtual), HugeIcons barrel, PostHog tokens                                                                                                                                                                                                   | `packages/ui/src/components/{ui,data-grid}/`, `packages/ui/src/tokens/`                                                            |
| Module generator             | ABSENT→REAL | built by W0; `apps/app/src/modules/*/module.ts` → generated nav/commands file                                                                                                                                                                                                                                            | `scripts/gen-modules.mjs`                                                                                                          |
| e2e                          | PARTIAL     | `apps/app/e2e/{smoke,route-crawl}.spec.ts` + `playwright.config.ts` exist; not run since baseline                                                                                                                                                                                                                        | `apps/app/e2e/`                                                                                                                    |

## Quarantined, not deleted

`.quarantine/` (gitignored) holds prior-agent work that does not compile and pulls in ~10 heavy
dependencies nothing else uses. Nothing was destroyed; restore by moving a directory back.

- `.quarantine/ui-components/` — `reui/`, `viz/`, `filter-bar/`, `entity/`, `view-framework/`, plus 4 mangled `ui/` files.
- `.quarantine/packages/` — `query/`, `entities/`, `form-kit/`.
- `.quarantine/app-pages/` — `parties/`, `masters(actions)/`, a malformed `[id/]` API route, two hash-named dirs.
- `.quarantine/type-shims/` — hand-written `declare module 'drizzle-orm' | 'postgres' | 'vitest'` shims.
  These were added to paper over an incomplete pnpm extraction; they were themselves the cause of
  the `PostgresJsDatabase` variance errors. Removed after `pnpm install --force` restored the real `.d.ts` files.
- `.quarantine/scratch/` — `hs_err_pid*.log`, `tsc-errors*.txt`, `typecheck_output.txt`.

## Known dependency wart

Three copies of `drizzle-orm@0.45.4` resolve from differing peer sets (`gel`/`kysely` present in
some). Harmless today; if a future type variance error names `PostgresJsDatabase`, align the peer
deps rather than adding a cast.

## Found and fixed in Wave 0

These were silent — nothing failed loudly, so nothing had been noticed:

- **Drizzle migrations 0013 and 0014 were never applied.** Both `.sql` files existed but neither was
  registered in `drizzle/meta/_journal.json`, so `drizzle-kit migrate` skipped them. Consequence:
  `account_group.reserved_key`, `gst_state`, `unit.seed_source` and the `voucher_type` numbering
  columns did not exist, while the Drizzle schema declared them — every masters seed insert failed.
  Registered both and applied them (15 migrations now).
- **21 company-scoped tables had no RLS at all** (kernel, masters, inventory). Closed by
  `packages/db/migrations/202610302114_w0_rls-all-company-tables.sql`; verified
  `company tables: 29 | unprotected: 0`. The same migration adds `FORCE ROW LEVEL SECURITY` where it
  was missing and grants the `app` role its DML.
- **`packages/kernel/vitest.config.ts` had `include: ["packages/kernel/src/__tests__/**/*.test.ts"]`**,
  a root-relative pattern evaluated from inside the package. It matched nothing, so `pnpm test`
  reported "No test files found" and the kernel suite — the most important one — never ran.
  Corrected to `src/__tests__/**/*.test.ts`; 48 tests now pass.
- **`postgres.js` returns `date` columns from raw queries as JS `Date` objects**, not ISO strings
  (verified against the live database; `numeric` comes back as string, `int` as number). Every raw
  query in `packages/services` casts dates with `::text`. Any new raw query must do the same or
  comparisons like `bill.voucher_date > lastEntryDate` silently misbehave.
- **`next build` failed with `Can't resolve 'fs' | 'net' | 'perf_hooks' | 'tls'`.** One `"use client"`
  component value-imported `fromSingleEntry` from the `@indisoftpro/kernel` barrel, which pulls
  `@indisoftpro/db` → `postgres` into the client bundle. `packages/kernel/src/client.ts` already held
  a dependency-free mirror of exactly the voucher types and that function, written for this purpose
  but never listed in `exports` and never imported. Added `"./client"` to the kernel's exports map and
  pointed the component at it; the barrel import in that file is now type-only, so SWC elides it.
  Rule for client components: import kernel _values_ from `@indisoftpro/kernel/client`, never from the
  barrel. The duplication between `index.ts` and `client.ts` is pre-existing and left alone.
- **The route crawl had no time budget.** It walks up to 50 production pages inside one test with
  Playwright's 30s default, so it timed out at `/settings/books` and hid which route was at fault.
  `test.setTimeout(180_000)` — assertions untouched — and the crawl now passes for every route
  including `/` and `/dashboard`.

## Still red, with the reason

- `apps/app` lint: 74 errors — 38 `no-explicit-any`, 16 `no-raw-design-tokens` (raw `<button>` and
  `<table>` outside `packages/ui`), 12 `no-unused-vars`, 5 `no-mock-imports`, 3 `react-hooks`.
  Recorded in `.gate/known-red.json`; each lane clears the files it rewrites.
- Route crawl is green for every route, `/` and `/dashboard` included — it only asserts status < 400
  and no console/page errors, which mock data satisfies. Both pages still render `@/lib/mock`; the
  crawl passing is not evidence they are correct. Phase 0 replaces them.
- `e2e/smoke.spec.ts` "shell: home, sidebar, command palette, AI panel, sample data" passes today only
  because it hard-codes mock copy (`Hello Asha`, `₹18.45 L`, the `Sample data` badge). Phase 0 must
  rewrite it against real data or it goes red the moment the dashboard does. Its "accounts onboarding"
  case was already stale — `OnboardingCard` renders an inline sign-in gate for anonymous visitors, it
  does not redirect — and now asserts that gate.
- Two skipped tests: `apps/accounts` `redirect-matrix.spec.ts` (5 unconditional `test.skip`, pending
  Better Auth integration and plan enforcement) and `packages/kernel` `migration-dump-replay.test.ts`
  (`describe.skipIf(!dumpDir)` — needs a real Tally dump, which must not be fabricated).
- `tenancy.test.ts` "50 parallel transactions x 20 runs" failed once with `SELECT id FROM company`
  returning 0 rows, then passed three times in a row on the same tree. Not reproduced; suspected
  connection-pool contention under 1000 concurrent transactions. If it fails twice more, follow the
  incident rule rather than retrying.
- `docs/i18n.md` and `packages/i18n` ship a `hi` locale. The v13 directive is English-only, so
  Phase 0 removes the Hindi messages, the `?lang=hi` switch and the language switchers.
