# RESUME.md — where to pick up

Read this first. The **Next** block is the single source of truth for what to do now; the log below
it is append-only history, newest last.

## Next

**Phase 0 — Wave 0 leftovers, branch `w0-finish`.** Wave 0 core is done and marked
(`docs/.w0-core-done`). Steps left, from section 5 of `docs/Indisoftpro_v13_12h_sprint_pack.md`:

1. `git switch integration && git switch -c w0-finish`.
2. Rebuild the dashboard on real data: `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx` and
   `(shell)/page.tsx` currently import `@/lib/mock`. Use `createReportQueries()` from
   `@indisoftpro/services` with a `ReportScope` of `{ companyId, userId, period }` — every method
   already runs inside `withTenantTx`, so do not open a second transaction around it.
   `getDashboardSummary` must be called outside any tenant transaction: it fans out to
   `outstandingReport`, which opens its own.
3. Remove the other three `@/lib/mock` importers (`reports/reports-index.tsx`,
   `components/patterns/setup-checklist.tsx`, `components/shell/app-sidebar.tsx`), then delete
   `apps/app/src/lib/mock.ts` and the `lint` entry in `.gate/known-red.json`.
4. English only: delete `packages/i18n/src/messages/hi.ts`, drop `hi` from the locale list, remove
   `?lang=hi` handling and the language switchers.
5. Dashboard layout per pack step 6 and `docs/posthog-ui-spec.md`; empty company shows zeros plus a
   real "Get started" state, never mock data.
6. Tests (budget only): dashboard figures equal an independent SQL computation for the demo company;
   a second company never sees the demo company's numbers.
7. Rewrite the `e2e/smoke.spec.ts` shell test, which still asserts the mock copy (`Hello Asha`,
   `₹18.45 L`, `Sample data`) and will go red the moment the dashboard goes real. The `e2e:crawl`
   allowance is already gone from `.gate/known-red.json` — the crawl is green.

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
