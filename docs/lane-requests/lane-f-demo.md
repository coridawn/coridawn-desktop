# Lane F Integration Requests (Demo Seeder, Live Sandbox & E2E)

Branch: `feat/demo-e2e-foundation`
Owned paths touched by Lane F: `scripts/demo/**`, `apps/app/src/features/demo/**`, `e2e/**`.

Because Lane F strictly avoids editing shared core files, please apply the following small additive integrations when merging lanes:

## 1. Thin API Route Wiring (HTTP verbs only)

- `apps/app/src/app/api/demo/enter/route.ts` (`POST`):
  - Call `isDemoSandboxAllowed()` and `createDemoSandboxSession({ workspaceKey })` from `@/features/demo`.
  - Set the returned `buildDemoCookieOptions(session)` cookie on the `NextResponse`.
  - Persist ephemeral session token or bind to the seeded demo company UUIDs (`apex-distributors`, `kora-components`, `verma-advisory`).
- `apps/app/src/app/api/demo/reset/route.ts` (`POST`):
  - Call `runHourlyDemoReset({ signatureHeader: req.headers.get("upstash-signature"), rawBody, currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY ?? null }, onResetCompanies)` from `@/features/demo`.
  - Wire `onResetCompanies` to reset/re-seed only `is_demo = true` companies inside `withTenantTx` / `scripts/demo/cli.ts`.

## 2. Public `/demo` Route & App Shell Rail

- Create/update `apps/app/src/app/demo/page.tsx` to render `<TryLiveDemoCard />` from `@/features/demo`, wired to `POST /api/demo/enter`.
- Mount `<WorkspaceSwitcherRail />` from `@/features/demo` in the app shell (for `isDemo` sessions) to enable instant Discord-style switching across the 3 demo companies.

## 3. DB Persistence Adapter for `trio` Seeder

- Add a thin Drizzle/kernel persistence adapter that feeds `generateThreeCompanyDemoDataset({ asOf, seed, months: 18 })` from `scripts/demo/companies/index.ts` through `packages/kernel` voucher posting (`createAndPostVoucher`) for live Postgres seeding when `--company=trio` is run without `--dry-run`.
- Also align legacy `@indisoftpro/*` package filter names in root `package.json` with `@coridawn/*` in a root chore PR.

## 4. Playwright Config Wiring

- Add `../../e2e/demo-*.spec.ts` to `apps/app/playwright.config.ts` (or a dedicated root `playwright.demo.config.ts`) so CI runs the new P4-03 demo specs alongside existing `apps/app/e2e/*.spec.ts`.
