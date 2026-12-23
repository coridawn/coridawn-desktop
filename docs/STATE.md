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

## Residual Baseline Failures (Exact Diagnosis — Do Not Merge Red)

`pnpm test:audit` improved from **8 failures → 2 failures** (`packages/kernel` 8/8 PASS, `packages/tax` 3/3 PASS, `packages/services` 19/21 PASS):
- `KNOWN_DEFECT_D1_services` — test calls `val.reconcile(scope, "2026-12-03")` instead of `{ asOf: "2026-12-03" }` and mock order for `item_subledger`/`mapped_accounts`.
- `KNOWN_DEFECT_D15` — **real unbuilt feature**: `packages/db/src/schema/index.ts` has no `./party` module and no `party_address`/`party_contact` tables exist in migrations.

`@coridawn/services` (5 failing files out of 161; 13/14 other packages 100% PASS):
- `cpc-line-item-granularity.test.ts` — `beforeAll` fixed (`ledgers.length > 0`), revealing 3 real failures: missing `v.source_voucher_id` column, `assertSubmittable` requiring catalog item for service line, and `ZodError` (`lineId`/`taxRateId` undefined in `computeDocumentTax`).
- `cpc-masters-creation-derivation.test.ts` — `partyList.find` fixed; line 230 still calls pure `deriveAnalysis(line, ctx)` with `(scope, { ... })`.
- `cpc-p3-vouchers.test.ts` — PO → GRN → Purchase Bill inserts 0 `cost_centre_allocation` rows (expected 2).
- `cpc-smart-suggestions.test.ts` — `rentLine.costCentre?.id` undefined at line 531.
- `demo-p3-foundation.test.ts` — **confirmed real performance bottleneck**: ran >4m17s even 100% solo with zero concurrent `pnpm build` (Lane F `P2-01` target).

`pnpm audit --prod` (`P0-01`, deferred by request): 14 vulnerabilities (2 critical, 5 high, 7 moderate — `cross-spawn`, `vite`, `unzipper`, `es-toolkit`, `better-auth`).
