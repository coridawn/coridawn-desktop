# Coridawn Autonomous Build State

- **Active Integration Branch:** `main` (current integration branch: `feat/integrate-pass3-auth-demo`, ready to merge green)
- **Last Completed Task:** Integration Pass 3 (Final Feature Merge) — ALL 6 parallel lanes (**E, B, C, D, A, F**) are now integrated on one green branch with **254/254 SQL/Drizzle tables**, **0 RLS violations**, **0 color/privacy violations**, and **10/10 gates GREEN**.
- **Next Queued Task:** `P0-01` security advisories PR (`better-auth`, `unzipper`, `cross-spawn`, `vite`, `es-toolkit`), followed by live E2E/production cutover rehearsal (`P10-01`–`P10-03`).
- **Blocked / Needs Human:** None
- **CA/CMA Sign-Off Pending:** See `docs/ca-signoff.md` (`CAS-031`–`CAS-035` added as `UNRESOLVED`)

## Integration Pass 3 Verification Scorecard (`feat/integrate-pass3-auth-demo`)

| Gate | Status | Verified Result |
| --- | --- | --- |
| `pnpm typecheck` | PASS (`0`) | 18/18 packages (including `@coridawn/desktop-tauri`, `@coridawn/connectors`, `@coridawn/auth`) |
| `pnpm lint` | PASS (`0`) | 17/17 packages (0 errors); `check-colors` OK (1,523 files, 0 violations); `check-privacy` OK (477 files, 0 violations) |
| `pnpm verify:schema-drift` | PASS (`0`) | 254 SQL tables vs 254 Drizzle TS tables, 0 divergences |
| `pnpm verify:rls` | PASS (`0`) | 254 tables, 11 views, 12 `SECURITY DEFINER` functions, 0 violations |
| `pnpm verify:invariants` | PASS (`0`) | 18/18 tests across 4 files |
| `pnpm test:audit` | PASS (`0`) | 32/32 passed (`kernel` 8/8, `tax` 3/3, `services` 21/21, 0 skipped) |
| `pnpm exec turbo run test --concurrency=2` | PASS (`0`) | 15/15 workspace packages + Lane A (`maker-checker` 6/6, `cashfree-billing` 8/8, `handoff-and-rbac` 10/10) + Lane F (`demo-features` 4/4, `three-company-seeder` 6/6) |
| `pnpm build` | PASS (`0`) | `@coridawn/accounts` + `@coridawn/app` built cleanly (including `/demo`, `/api/demo/enter`, `/api/demo/reset`, `/api/webhooks/cashfree`, `/api/billing/webhook/cashfree`) |
| `node scripts/gen-modules.mjs --check` | PASS (`0`) | 6 modules up to date |
| `pnpm qa:bundle-check` | PASS (`0`) | No QA session route or secret marker in either production bundle |

## Pass 3 Schema & Wiring Summary

- **Migration:** `packages/db/migrations/202612240015_pass3_auth-billing-and-demo.sql` (106 known lane migrations)
- **Schema (`packages/db/src/schema/billing-approvals.ts`):** `billing_webhook_event`, `approval_policy`, `approval_request`, `approval_action_log` (append-only `SELECT, INSERT` only; `ai_credit_ledger` reused from Pass 1 without duplication).
- **Unified Cashfree Webhook:** `apps/app/src/features/billing/drizzle-storage.ts` wired into both `/api/webhooks/cashfree/route.ts` and legacy `/api/billing/webhook/cashfree/route.ts` (both export `dynamic` + `POST` only).
- **Decimal Deduplication:** `apps/app/src/features/billing/decimal.ts` delegates to canonical `apps/app/src/features/shared/decimal.ts`.
- **Demo Routes:** Mounted `/demo` (`page.tsx` + `demo-launcher-client.tsx`), `/api/demo/enter/route.ts`, and `/api/demo/reset/route.ts` (strictly `dynamic` + `POST`).
