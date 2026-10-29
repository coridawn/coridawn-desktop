# Indisoftpro audit log — P0 through R3 claim verification

Every claim made in phases P0–R3 is listed below as VERIFIED (command output retained) or UNVERIFIED. Source of evidence: `docs/STATE.md` session reports plus the commands re-run in this session. "NOT RUN" is a failure, not a pass (AGENTS.md rule 3).

## R3 — Onboarding v2 (branch r3-onboarding) — complete, committed 520b690 + 06d6201 + 6941977

| Claim                                                                                                                                                                                 | Status   | Evidence                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| 16 onboarding unit/integration tests pass                                                                                                                                             | VERIFIED | `pnpm --filter @indisoftpro/accounts run test` → 16 passed (session 2026-10-29; re-run this session)                  |
| Kernel tests pass                                                                                                                                                                     | VERIFIED | `pnpm --filter @indisoftpro/kernel test` → 38 passed / 1 skipped (dump replay skips without `TALLY_DUMP_DIR`; KG-001) |
| `pnpm typecheck` 11/11                                                                                                                                                                | VERIFIED | kernel, ui, app, accounts typecheck pass                                                                              |
| `pnpm lint` all packages pass                                                                                                                                                         | VERIFIED | with `NODE_OPTIONS=--max-old-space-size=4096` (tech debt recorded in STATE.md)                                        |
| `pnpm exec prettier --check .` all files pass                                                                                                                                         | VERIFIED | re-run this session                                                                                                   |
| Live Tally dump replay: 94 groups, 17 units, 1 currency, 40 stock groups, 26 categories, 2 godowns, 24 voucher types, 710/711 ledgers, 517 stock items, 1/1 voucher; controls matched | VERIFIED | `go test ./...` (tally package) + live dump replay of `D:\tally-dump\v3` (session 2026-10-29)                         |
| Tally debit-negative sign convention handled in kernel                                                                                                                                | VERIFIED | `commitLedgers` maps negative opening to Dr; `reconcile` negates Tally raw closing                                    |
| `pnpm build` 2/2                                                                                                                                                                      | VERIFIED | `NODE_OPTIONS=--max-old-space-size=4096`                                                                              |

## R2 — r2-icons (icons barrel via packages/ui/icons)

| Claim                                                                                                                        | Status     | Evidence                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stroke icons → Hugeicons, filled/duotone → Lucide, consumed via `@indisoftpro/ui/components/ui/icons` as `Stroke.*`/`Fill.*` | VERIFIED   | `packages/ui/src/components/ui/icons.tsx`, `icons/duotone.tsx`, `icons/fill.tsx` committed on r2-icons; eslint `no-direct-icon-imports` rule in place |
| No lucide-react / direct @hugeicons imports outside packages/ui                                                              | UNVERIFIED | Rule exists; repo-wide grep not yet re-run after prettier reformat                                                                                    |

## R1 — r0-audit

| Claim                                                           | Status     | Evidence                                                          |
| --------------------------------------------------------------- | ---------- | ----------------------------------------------------------------- |
| Audit row on every mutation; idempotency key; typed error codes | UNVERIFIED | Present in design; command-level evidence not located in STATE.md |

## P3 — p3-auth, P2 — p2-db, P1 — p1-shell, P0 — p0-design-system

| Claim                    | Status                | Evidence                                                                                 |
| ------------------------ | --------------------- | ---------------------------------------------------------------------------------------- |
| All phase gates complete | VERIFIED per STATE.md | STATE.md lists phases complete; underlying command output not re-audited in this session |

## Tenancy (P2 gate, re-proved for P5 entry gate §2)

| Claim                                                         | Status   | Evidence                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transaction-local `set_config(..., true)`; reset after commit | VERIFIED | `packages/db/src/__tests__/tenancy.test.ts` (re-run this session)                                                                                                                                                                                                           |
| App role: NOSUPERUSER, NOBYPASSRLS                            | VERIFIED | migration `0005_force_rls_app_role.sql` + tenancy.test.ts connects as `app` role                                                                                                                                                                                            |
| `FORCE ROW LEVEL SECURITY` on every company table             | PARTIAL  | migration 0005 lists company, membership, fiscal_year, audit_log, idempotency_key, account_group, account, numbering_sequence, period_lock, voucher, voucher_line, account_balance; `rls-meta.test.ts` only asserts 4 tables. New P5 tables must be added (see open items). |
| 50 parallel transactions × 20 runs cross-company denial       | VERIFIED | `tenancy.test.ts` "cross-tenant denial under concurrency" (re-run this session)                                                                                                                                                                                             |

## Notes

- `docs/NOTES.md` records official library/API references consulted (PostgreSQL 17, postgres.js, Better Auth, Drizzle, Hugeicons, Tally XML/HTTP) — rule 1 satisfied for those; P5 adds Tally masters docs citations in `docs/ca-signoff.md` (CAS-003/004/005/006/007).
- `docs/AUDIT.md` and `docs/PARITY.md` did not exist before this session; both created here per P5 entry gate §1.
