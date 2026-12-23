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
| `pnpm verify:schema-drift` | PASS | 222 SQL tables vs 222 Drizzle TS tables, 0 divergences |
| `pnpm verify:invariants` | PASS | 18/18 tests across 4 files |
| `node scripts/gen-modules.mjs --check` | PASS | 6 modules up to date |
| `pnpm qa:bundle-check` | PASS | No QA session route or secret marker in either production bundle |
| `pnpm build` | PASS | `@coridawn/accounts` + `@coridawn/app` built cleanly (exit 0) |
| `pnpm test:audit` | FAIL | 8 failures (`packages/kernel`: 2, `packages/tax`: 0, `packages/services`: 6) — stale `KNOWN_DEFECT_Dn` / historical-migration assertions |
| `pnpm exec turbo run test --concurrency=2` | FAIL | 13/14 packages PASS (`kernel` 91/91, `db` 20/20, `auth` 12/12, `tax` 36/36, `importers` 26/26, `testing` 37/37); `@coridawn/services` 156/161 files (987/996 tests; 5 files failed) |
| `pnpm audit --prod` | FAIL | 14 vulnerabilities (2 critical, 5 high, 7 moderate — including `cross-spawn`, `vite`, `unzipper`, `better-auth`) |

## Residual Baseline Failures (Track for P0-00 / P0-01 Completion)

1. **`@coridawn/services` (5 test files):**
   - `cpc-line-item-granularity.test.ts` — `beforeAll` TypeError reading `.id` at line 173 (4 skipped)
   - `cpc-masters-creation-derivation.test.ts` — `DecimalError: Invalid argument: undefined` at `derivation.ts:378`; `partyList.rows.find` undefined at line 302
   - `cpc-p3-vouchers.test.ts` — `allocRows` length 0 (expected 2) at line 419
   - `cpc-smart-suggestions.test.ts` — `rentLine.costCentre?.id` undefined at line 531
   - `demo-p3-foundation.test.ts` — 120s timeout on idempotent rebuild while running alongside `pnpm build`
2. **`pnpm test:audit` (8 failures):**
   - `packages/kernel` `D3`, `D5` (code already flags `openingCostMissing` and stores exact `altRatioNumerator`/`altRatioDenominator`)
   - `packages/services` `D1_services`, `D9`, `D11`, `D15`, `S0_06_views`, `S0_07` (`S0_06_views` and `S0_07` assert against historical pre-fix migrations rather than `202612042200_p1-9_security-rls-audit-share.sql`)
3. **`pnpm audit --prod`:** 2 critical (`cross-spawn`, `vite`), 5 high (`cross-spawn`, `unzipper`, `better-auth`, etc.), 7 moderate.
