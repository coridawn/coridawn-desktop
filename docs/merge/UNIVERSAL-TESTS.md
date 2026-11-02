# Universal Test Run Specification (`docs/merge/UNIVERSAL-TESTS.md`)

This document defines the 10 Universal Test Tiers (Tiers 0 through 9) executed for release merge verification of `qa-hardening` and `final-overhaul` into `main`.

Every tier must achieve 100% green exit status. Evidence is saved under `docs/merge/evidence/tier-N/`.

---

## Tier Definitions & Command Specifications

### Tier 0: Preflight, Environment & Package Hygiene

- **Scope**: Clean local execution environment, dependency hygiene, absence of tracked secrets/build artifacts, and empty `.gate/known-red.json`.
- **Commands**:
  1. `pnpm qa:doctor`
  2. `pnpm qa:bundle-check`
  3. Verify `.gate/known-red.json` is `{}`
  4. Verify no tests use `it.skip` or `test.skip`
- **Evidence Target**: `docs/merge/evidence/tier-0/output.txt`

### Tier 1: Static Analysis, Types & Code Formatting

- **Scope**: Code style, syntax validity, strict TypeScript compilation across all packages and Next.js applications, and ESLint rule enforcement without disabling or weakening rules.
- **Commands**:
  1. `pnpm exec prettier --check .`
  2. `pnpm exec turbo run lint`
  3. `pnpm exec turbo run typecheck`
- **Evidence Target**: `docs/merge/evidence/tier-1/output.txt`

### Tier 2: Database Core, Migrations & RLS Meta-Audit

- **Scope**: Database schema health, migration alignment between Drizzle meta journal and lane migrations, migration idempotency, and non-bypassable row-level security on all tenant tables.
- **Commands**:
  1. `pnpm qa:doctor`
  2. Migration idempotency verification
  3. `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/smoke.test.ts`
  4. `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts`
- **Evidence Target**: `docs/merge/evidence/tier-2/output.txt`

### Tier 3: Kernel Double-Entry & Numerical Invariants

- **Scope**: Immutable double-entry book-keeping invariants, arithmetic precision using `decimal.js`, prohibition of floating-point money math, voucher balance verification, and gapless sequential numbering.
- **Commands**:
  1. `pnpm --filter @indisoftpro/kernel exec vitest run`
- **Evidence Target**: `docs/merge/evidence/tier-3/output.txt`

### Tier 4: Tenancy Denial & Concurrency Isolation

- **Scope**: Multi-tenant database boundary enforcement using non-BYPASSRLS `app` role, cross-company access denial, transaction isolation under high concurrency (50 parallel workers across 20 iterations).
- **Commands**:
  1. `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/tenancy.test.ts`
- **Evidence Target**: `docs/merge/evidence/tier-4/output.txt`

### Tier 5: Tax, HSN/SAC & Statutory Compliance

- **Scope**: Indian GST validation rules (`CAS-001` through `CAS-012`), Mod-36 GSTIN algorithm, state code lookups, inter/intra-state POS splitting, and HSN/SAC digit enforcement.
- **Commands**:
  1. `pnpm --filter @indisoftpro/tax exec vitest run`
- **Evidence Target**: `docs/merge/evidence/tier-5/output.txt`

### Tier 6: Core Domain Services & Business Workflows

- **Scope**: Domain services for parties, inventory valuation (ICAI AS 2 FIFO / Weighted Average), bank reconciliations, voucher posting, ledger reporting, and Better Auth session integration.
- **Commands**:
  1. `pnpm --filter @indisoftpro/services exec vitest run`
  2. `pnpm --filter @indisoftpro/auth exec vitest run`
- **Evidence Target**: `docs/merge/evidence/tier-6/output.txt`

### Tier 7: End-to-End Smoke & Route Crawl

- **Scope**: Clean Next.js application startup, critical auth flows, top-level navigation, and unauthenticated/authenticated route crawling without 500 errors or unhandled exceptions.
- **Commands**:
  1. `pnpm --filter @indisoftpro/app exec playwright test e2e/smoke.spec.ts`
  2. `pnpm --filter @indisoftpro/app exec playwright test e2e/route-crawl.spec.ts e2e/qa/crawl-signed-in.spec.ts`
- **Evidence Target**: `docs/merge/evidence/tier-7/output.txt`

### Tier 8: Full E2E QA Regression Suite

- **Scope**: Exhaustive end-to-end acceptance tests covering all 20 QA feature specs in `apps/app` and 5 auth/session specs in `apps/accounts`.
- **Commands**:
  1. `pnpm --filter @indisoftpro/app exec playwright test e2e/qa/`
  2. `pnpm --filter @indisoftpro/accounts exec playwright test src/__tests__/e2e/`
- **Evidence Target**: `docs/merge/evidence/tier-8/output.txt`

### Tier 9: Visual Regression, UI Design Tokens & Independent Audit

- **Scope**: UI Design Contract compliance (`docs/ui/DESIGN-CONTRACT.md`), absence of unauthorized arbitrary Tailwind styles, token consistency, and independent review verification checklist (money paths, tenancy, mock data isolation).
- **Commands**:
  1. `pnpm exec tsx scripts/ui-lint.ts`
  2. Independent review checklist verification (`docs/merge/INDEPENDENT-REVIEW.md`)
- **Evidence Target**: `docs/merge/evidence/tier-9/output.txt`
