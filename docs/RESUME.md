# RESUME.md — where to pick up

Read this first. The **Next** block is the single source of truth for what to do now; the log below
it is append-only history, newest last.

## Next

**Phase 3 — Lane B Items, stock and parties, branch `lane-b-stock`.** Phases 0-2 are merged into
`integration`. Read only the `### Lane B` block of `docs/prompt-book/v13.md` plus the master rules in
its section 4.

MUST items, trimmed by the CUT LINES: items, units (CAS-007), godowns, item groups, StockEngine
weighted-average with COGS, stock overview / count / transfer, and the party hub with ageing and
statement. Skip batch, serial, imports and barcode. `stock-summary` on `/reports` is a standing empty
state waiting for this lane.

Test budget: 4 valuation cases plus one stock-equals-ledger check, one batched cross-company denial
test for the new tables. No component tests, no snapshots.

**CHECKPOINT:** run the full `pnpm gate` at the end of this phase.

Lane worktrees, from pack section 3.2 — each lane agent works only inside its own worktree, rebases
on `integration`, and only the Integrator merges:

```text
git worktree add ../wt-a lane-a-transactions
git worktree add ../wt-b lane-b-stock
git worktree add ../wt-c lane-c-reports
# later: lane-d-ai, lane-e-gst, lane-f-automation
```

This checkout runs the phases linearly on one worktree instead (`git switch -c <branch>` from
`integration`, merge `--no-ff` back at the end of each phase), so the commands above are the
reference layout rather than what was used.

Environment note: `pnpm` needs `export PATH="/c/Users/offic/AppData/Roaming/nvm/v25.9.0:$PATH"` —
see `docs/NOTES.md`. The demo company is already seeded; `pnpm seed:demo` is idempotent,
`--fresh` rebuilds it.

## Log

### Wave 0 core — 2026-10-31, commits cfda900 + 9c60410

- Added `packages/contracts` (TaxEngine, StockEngine, ReportQueries, NotificationSink,
  EInvoiceProvider, Clock: interfaces, zod schemas, no-op implementations) and `packages/services`
  (14 ReportQueries methods over posted kernel data, decimal strings throughout).
- `scripts/seed-demo.ts`: deterministic 152-voucher demo company via the kernel only. Verified
  debits 1753812.89 = credits, trial balance 1048000.81 Dr/Cr nets to zero, second run is a no-op.
- `scripts/gate.mjs` (11 stages, `.gate/last.json`, `.gate/known-red.json`), `scripts/gen-modules.mjs`,
  and three eslint rules (`no-mock-imports`, `no-native-dialogs`, `no-console-in-product`).
- Fixed four silent breakages, detailed in `docs/REALITY.md`: unregistered drizzle migrations
  0013/0014, 21 company tables with no RLS, a kernel vitest `include` that ran zero tests, and
  `postgres.js` returning `date` as a JS Date in raw queries.
- Gate `--skip=build,e2e:smoke,e2e:crawl`: 8/8 green, 2 KNOWN-RED (`lint`, `skipped`).

### Wave 0 build and e2e — 2026-10-31

- Unblocked `next build`: exported `@indisoftpro/kernel/client` and pointed the one client component
  that value-imported the kernel barrel at it. Details in `docs/REALITY.md`.
- Gave the route crawl a real time budget (`test.setTimeout(180_000)`); it now passes every route, so
  the `e2e:crawl` known-red allowance is deleted.
- Replaced the stale "accounts onboarding card steps forward" smoke test with one that asserts the
  sign-in gate `OnboardingCard` actually renders for an anonymous visitor.
- Full gate: **11/11 stages green in 111.6s, 2 KNOWN-RED (`lint`, `skipped`)** — both documented in
  `.gate/known-red.json` with reasons and removal conditions. Wave 0 core done condition met.
- Wrote `docs/posthog-ai-ui-spec.md` (pack Appendix A, verbatim) for Lane D.

### Phase 0 — Wave 0 leftovers, branch `w0-finish` — 2026-10-31

- Dashboard rebuilt on real data: server page → `resolveTenant()` → `src/lib/dashboard-data.ts` →
  `createReportQueries()`; filter bar, 6 KPI tiles with Explain, 3 charts, 3 tables, observations
  rail, Get-started card, `Demo company` banner with a two-step Delete. `mock.ts` and
  `sample-badge.tsx` deleted; `TenantBlocked` renders the real signed-out / no-company / not-a-member
  states. `/reports/<id>` placeholder added so no tile 404s before Lane C.
- English only: `messages/hi.ts` deleted, `locales = ["en"]`, `?lang=` and the switchers removed,
  `formatDate` (dd/mm/yyyy) added, `docs/i18n.md` rewritten.
- **Announced post-marker bug fix** in `packages/services/src/report-queries.ts`: `loadSums` computed
  the opening-balance bound as `shiftDay("0001-01-01", -1)` = `0000-12-31`, which Postgres rejects, so
  `getDashboardSummary` threw on every call. It now short-circuits to an empty `Map` before the epoch.
- `packages/services/src/__tests__/dashboard-summary.test.ts` (5 tests) posts through the kernel into
  a purpose-built company over a fixed April window and ties every KPI to independent SQL: sales
  10000.00, receivables 6000.00, payables 3000.00, cash 2500.00, expense 4500.00 (the seeded purchase
  group has `nature = 'expense'`), profit 5500.00; empty company returns zeros; a second company sees
  none of it. The demo company was not used — its window moves with the wall clock.
- Smoke suite rewritten (5 tests, no mock copy) and `playwright.config.ts` pinned to `workers: 1`
  with a 90s timeout: six parallel Chromium workers against two production servers starved the
  machine and every `goto` timed out.
- Gate: **9/9 green in 101.8s** (`format,modules,typecheck,lint,test:unit,build,e2e:smoke,e2e:crawl`)
  and **3/3 green in 9.7s** (`test:db,test:tenancy`), 2 KNOWN-RED (`lint` 69, `skipped`).
- Open: no e2e can sign in, so the signed-in dashboard and Delete-demo are unverified in a browser.
  Phase 7 must build a session-seeding helper before its eight stories.

### Phase 1 — Lane A Transactions, branch `lane-a-transactions` — 2026-10-31

- Eight entry flows (`packages/services/src/transactions/flows.ts`) + `createTransactionService()`
  (`.../transactions/index.ts`): guided form → `previewFlow` → `saveFlowDraft` / `postFlow`, kernel-only
  writes, decimal strings throughout, invoice-wise settlement (partial / full / advance / on account) with
  over-allocation rejected, and a `getTimeline` read off `audit_log`. No new tables, so the batched
  cross-company denial test is N/A for this phase.
- UI: `/vouchers/new` flow chooser + `modules/transactions/entry-flow-form.tsx` (line-items grid, due date
  from payment terms, live "What this does to your books" with an Accounting toggle, create-party dialog),
  entries list on the Data Grid (`entries-grid.tsx`, `vouchers-list-client.tsx` deleted), document page with
  history + print CSS (`@media print` in `globals.css`, `print:` variants in `app-frame.tsx`).
- **Announced post-marker bug fix** in `packages/ui`: `data-grid.tsx` self-imported through
  `@indisoftpro/ui/components/data-grid/*` specifiers missing from the exports map and its default export
  was not generic — the grid had never been consumable. Added the export entry, made the internal
  specifiers relative, exported a generic `DataGridComponent`, moved two ref writes out of render.
  Voucher tables also dropped raw `<table>`/`<button>` for the ui components; `keyboard-shortcuts-bar.tsx`
  deleted (keyboard shortcuts are CUT).
- **Announced test fix**: the dashboard tie-out's "independent SQL" had no `company_id` filter and only
  passed because `createSql()` runs as the owner with RLS bypassed. It broke the moment another company
  had cash postings. Now scoped explicitly.
- Tests (budget only): `packages/services/src/__tests__/entry-flows.test.ts` — 17 tests, one golden posting
  per flow with exact debits/credits, unbalanced-adjustment and same-account-transfer rejections,
  settlement partial/full/over-advance/on-account, and 10 parallel posts getting 10 consecutive numbers.
- Gate (narrow): `format` PASS (21 changed files), typecheck `services` + `ui` + `app` clean, lint clean on
  every changed file (`ui` keeps 2 pre-existing warnings), services 22/22 pass, `e2e:smoke` 5/5 PASS.
  Full `pnpm gate` is due at the CHECKPOINT after Phase 3.
- Open: no e2e can sign in, so the flows, grid and print output are verified by typecheck + unit tests only.
  Lane A ships with the noop tax engine — GST lines arrive in Lane E, stock lines in Lane B.

### Phase 2 — Lane C Reports (`lane-c-reports`, merged `ffbc253`)

- Real data now backs 11 report ids: trial balance, P&L, balance sheet, day book, ledger, cash and bank
  book, receivables, payables (ageing 0-30/31-60/61-90/90+ plus bill-wise), sales and purchase registers,
  and a `stock-summary` empty state waiting for Lane B. Period selector, compare, accounting view,
  drill-down links that keep the filters, collapsible grouping, CSV with exact decimals and print
  letterhead. Hub is grouped with favourites and recently viewed.
- New `packages/services/src/reports/registers.ts` (`createRegisterQueries`): document registers,
  cash/bank book and bill-wise outstanding. `ReportQueries` had no voucher-row or per-bill read, and the
  CUT LINES keep those in Lane C.
- **Announced post-marker bug fix** in `packages/services/src/report-queries.ts`: `getBalanceSheet`
  added expense closings to profit instead of subtracting them, so assets and liabilities differed by
  twice the expense total. Found by the new consistency test; services suite still 23/23.
- **Announced reuse**: exported `BILL_COLUMNS`, `BILL_STILL_OPEN`, `BILL_DUE_AT`, `daysLate`,
  `bucketFor` so registers.ts uses the same bill and ageing rules as the reports already shipped.
- Post-marker app fix: `entries-grid.tsx` no longer passes `error`/`onRetry` to DataGrid — the grid's
  error state renders a `<div>` inside `<tbody>`, which broke hydration on `/vouchers` signed out and
  failed the route crawl. The message now shows above the grid with its own retry.
- Gate: `format`, `modules`, typecheck (`services` + `app`) clean; lint clean on every changed file;
  services 23/23; `e2e:smoke` 5/5 and `e2e:crawl` PASS (12.1s, 34 routes).
- Open: no e2e can sign in, so the report screens themselves are covered by typecheck, the crawl and the
  consistency test only. Registers, cash book and bill-wise ageing cap at 500 rows and say so.

### Phase 3 — Lane B Items, stock, parties (`lane-b-stock`, merged `da6a533`)

- Real items, units, godowns, item groups, stock overview (split by godown, low-stock, negative-stock
  policy), count and transfer, and a party hub with ageing, credit limits, statement link, reminder
  drafts and duplicate merge. New routes `/items`, `/items/[id]`, `/stock`, `/parties`,
  `/parties/[id]`; `stock-summary` report now reads live valuation instead of the pending stub.
- Migration `202610311305_lane-b-stock_stock-tables.sql` adds `stock_movement`, `stock_config` and
  `message_draft` (all ENABLE + FORCE RLS, `tenant_isolation`), so this lane owns its tables.
- Stock ledgers (Stock-in-hand, COGS, Stock opening, Stock differences) are auto-provisioned on first
  use and cached in `stock_config`; every accounting row still goes through the kernel.
- **Announced post-marker change**: `createTransactionService` lost its `stock` dependency — postings
  now go through `services/stock/postings.ts`, which removed a circular dep and left 23 older tests green.
- Tests: `stock-valuation.test.ts` (4 valuation cases + the stock-equals-books check) and
  `stock-tenancy.test.ts` (one batched cross-company read/write denial over the three new tables,
  through the non-BYPASSRLS app role). Services 29/29.
- **Announced bug fix in Lane A files**: `bill-allocation-modal.tsx` and `inventory-lines-table.tsx`
  were the last `lint` failures outside `packages/ui` (raw table/button/input, `any`, setState-in-effect).
  Rebuilt on ui Table/Select/Input/Money with the same props, so both apps lint clean. Repo `lint` stays
  red on 87 errors that are all inside `packages/ui`, which the UI agent owns — filed in `docs/ui-requests.md`.
- UI coordination: `docs/ui/PATTERNS.md` and `docs/ui/COPY.md` still do not exist, so screens stayed on
  hand-built markup; the components they need are itemised in the new `docs/ui-requests.md`. Banned copy
  words swept out of every string this phase added.
- Checkpoint gate: modules, typecheck, `test:unit`, `test:db`, `test:tenancy`, `build` all pass; `lint`
  known-red (`packages/ui` only); services 29/29; `e2e:smoke` 5/5 and `e2e:crawl` PASS.
  The first crawl run tested the UI agent's `next dev` on :3000 — see
  `docs/incidents/2026-10-31-route-crawl-shared-port-3000.md`; Playwright now owns ports 3200/3231.
- Open: no e2e signs in, so the new screens are covered by typecheck and smoke only.

## Phase 4 — Lane D AI (lane-d-ai)

- Assistant chat/history, portfolio with overlaps, saved reports (template or question), share links,
  print-to-PDF; model never computes numbers, drafts only, all-companies reads per tenant.
- Services: 10/10 AI tests (9 assistant + 1 batched cross-company denial over 7 ai_* tables).
- Migrations: `202610311500_lane-d-ai_chat-tables`, `202610311600_lane-d-ai_share-lookup` (SECURITY
  DEFINER returns only company_id/user_id for a share token).
- Typecheck app/services/ai clean; app lint clean; smoke 5/5 and route crawl PASS on ports 3200/3231.
- Open: hosted model is consent-gated and off; the per-company daily cap is stored but not enforced yet.
- Hermes: `ai_tool_call.output` holds decimal strings in JSON, never numeric columns.

## Phase 5 — Lane E (GST + e-invoice) — done 2026-10-31

- TaxEngine in packages/tax; rates only from tax_rate, intra/inter, cess, inclusive/exclusive, discounts, round-off, RCM flag.
- GST summary + /gst, /gst/rates, /gst/settings, /gst/e-invoices, CSV/Excel export from /gst/export.
- Mock e-invoice (deterministic IRN/ack/QR, MOCK badge, cancel reason, bulk retry) and mock e-way bill.
- Verified: services typecheck+lint, tax typecheck+lint, app typecheck+lint, both production builds, 42 phase tests, smoke (5) and route crawl pass.
- Bug fix after marker: packages/db seeds Input/Output Cess + migration 202610311800 backfill (announced here as required).
- Open: PDF IRN+QR (browser print only), NIC providers disabled/UNRESOLVED, statutory thresholds manual/UNRESOLVED, e-invoice cancel window not enforced.

## Phase 6 — Lane F (automation + bank import) — done 2026-10-31

- Jobs: scheduled_job/job_run, secured POST /api/jobs/run (shared secret or verified QStash signature), local jobs-runner.mjs, idempotent per due date, dead-run retry.
- Recurring entries via kernel (draft by default, post only by owner choice); reminder rules need one-time wording approval and every send is manual; WhatsApp returns a share link.
- Notices centre, real Activity audit viewer with filters, setup checklist from real state (dashboard, hides when done).
- Bank: CSV/Excel import with saved mapping, preview problems, row-hash dedupe, rule-based match suggestions, owner-confirmed drafts, taught category rules, per-account reconciliation.
- Schema after marker (announced): migrations 202610311900 and 202610312000 add 10 tables + reminder approval columns; applied with db:migrate:lanes.
- Route rename: /banking now serves the bank screen (the sidebar entry already pointed there); lane modules registered with gen:modules.
- Gates: services typecheck/lint, app typecheck/lint, both production builds; Lane F tests 7/7; smoke 5/5; crawl PASS; checkpoint `pnpm gate` 11/11 green (lint known-red pre-existing).
- Open: QStash/Resend not configured (env names only); GST due-date notices owner-entered/UNRESOLVED; no e2e sign-in, so screens covered by typecheck, crawl and smoke only.

## Phase 7 — Final check (verifier) — done 2026-10-31

- `pnpm gate` on final-check: 11/11 stages green in 148.7s; build 58.2s; smoke 5/5; crawl 1/1; lint and skipped-test detector KNOWN-RED as before; format skipped (no changed files).
- Fresh DB: docker compose postgres healthy on :54330, drizzle journal + 9 lane migrations applied, `pnpm seed:demo` balanced (1,753,812.89 Dr = Cr).
- Hunt clean: no mock imports/sample badges, no native dialogs, no product console.log, no Hindi/Hinglish, no CA-approval claims; money stays decimal.js.
- S1–S20 browser stories NOT RUN: Google-OAuth-only sign-in and no session-seeding helper; automated equivalents per story recorded in docs/HANDOVER.md.
- Added .gitattributes pinning modules.generated.ts to LF (modules gate stability).
- Wrote docs/HANDOVER.md: run steps, real vs mock, UNRESOLVED items, V2 backlog (P12/P14/P15/P16/P17/P19/P24/P25/P26/mobile), CA review steps.
- Open: no e2e sign-in harness; host daily AI cap stored not enforced; QStash/Resend unconfigured; NIC e-invoice providers disabled.
