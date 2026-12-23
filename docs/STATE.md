# Coridawn Autonomous Build State

- **Active Integration Branch:** `main` (Wave 0 branch: `fix/p0-00-green-baseline`, base commit `6465db2b`)
- **Last Completed Task:** Wave 0 audit & documentation (`docs/BACKLOG.md` Phases 0–10 + `docs/WORKTREE-OWNERSHIP.md`)
- **Next Queued Task:** `P0-00` (resolve remaining 5 `@coridawn/services` test failures + 8 `test:audit` failures), `P0-01` (resolve 14 `pnpm audit --prod` advisories: 2 critical, 5 high, 7 moderate)
- **Blocked / Needs Human:** None
- **CA/CMA Sign-Off Pending:** See `docs/ca-signoff.md`

## Wave 0 Local Verification Summary (`fix/p0-00-green-baseline`)

| Gate | Status | Result |
| --- | --- | --- |
| `pnpm typecheck` | PASS | 16/16 packages (exit 0) |
| `pnpm lint` | PASS | 15/15 packages, 0 errors / 104 warnings; `check-colors` OK (1441 files); `check-privacy` OK (454 files) |
| `pnpm verify:schema-drift` | PASS | 224 SQL tables vs 224 Drizzle TS tables, 0 divergences |
| `pnpm verify:rls` | PASS | 224 tables, 11 views, 12 SECURITY DEFINER functions, 0 violations |
| `pnpm verify:invariants` | PASS | 18/18 tests across 4 files |
| `node scripts/gen-modules.mjs --check` | PASS | 6 modules up to date |
| `pnpm qa:bundle-check` | PASS | No QA session route or secret marker in either production bundle |
| `pnpm build` | PASS | `@coridawn/accounts` + `@coridawn/app` built cleanly (exit 0) |
| `pnpm test:audit` | PASS | 32/32 passed (`kernel` 8/8, `tax` 3/3, `services` 21/21, 0 skipped) |
| `pnpm exec turbo run test --concurrency=2` | PARTIAL | 13/14 packages PASS; `@coridawn/services` down to 3 failing files (from 5): `cpc-line-item-granularity`, `cpc-p3-vouchers`, `demo-p3-foundation` |
| `pnpm audit --prod` | DEFERRED (`P0-01`) | 14 vulnerabilities (2 critical, 5 high, 7 moderate) |

## Residual Baseline Failures (Exact Diagnosis — Do Not Merge Red)

- **`cpc-line-item-granularity.test.ts` (3 tests failing, 1 passing):**
  - Test 1 & Test 2 query non-existent `voucher.source_voucher_id` column (needs Coordinator schema decision on linking COGS/reclass journals back to source voucher).
  - Test 2 passes explicit CC allocation on resale stock line while expecting `alloc_count === 0` (`derivation.ts:380` lets explicit CC bypass `isCcBlockedByApplicability` for non-control ledgers).
  - Test 3 expects 3 draft lines from `saveFlowDraft` (2 `items` + 1 `journal`), currently receives 2.
- **`cpc-p3-vouchers.test.ts` (1 test failing):** PO → GRN → Purchase Bill inserts 0 `cost_centre_allocation` rows because `applyProcurementCostCentreGuard` strips inherited CC allocations when `purchase_accounts` has `cc_applicability = 'not_applicable'`.
- **`demo-p3-foundation.test.ts`:** confirmed real performance bottleneck (>4m17s even 100% solo with zero concurrent `pnpm build` — Lane F `P2-01`).
- **`P0-01` (deferred by request):** 14 `pnpm audit --prod` advisories (`cross-spawn`, `vite`, `unzipper`, `es-toolkit`, `better-auth`).
