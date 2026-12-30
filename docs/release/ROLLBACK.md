# Phase 1 Release Rollback & Recovery Procedure

**Scope:** `@coridawn/app`, `@coridawn/accounts`, PostgreSQL database migrations (`202612041900`..`202612081000`), and per-tenant rollout flags.  
**Policy:** Forward-fix preferred for PostgreSQL schema; instant deployment promotion for Vercel Next.js apps; immediate tenant kill-switch updates for functional reversibility.

---

## 1. Kill Switches & Safe Rollout Controls (Zero-Redeploy / Instant Rollback)

Before considering a code rollback, isolate behaviour via runtime flags and tenant settings:

| Surface                           | Flag / Control                                                       | Safe Value                  | Effect                                                                                                                                                                                                                     |
| --------------------------------- | -------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Credit / Debit Note Link Gate** | `company.enforce_note_link` (DB column)                              | `'warn'` _(default)_        | Stops hard-blocking unlinked credit/debit notes; logs warning and stores `unlinked_legacy`.                                                                                                                                |
| **Perpetual Inventory Mode**      | `stock_config.inventory_accounting_mode` (DB column)                 | `'periodic'`                | Existing upgraded tenants already stay `'periodic'`. If a pilot tenant (e.g. NBTC) must revert before period close, switch back to `'periodic'` and reverse the pilot opening-stock backfill voucher by `idempotency_key`. |
| **Public Share Links**            | `SHARE_LINKS_DISABLED=true` _(Vercel env var)_ + `/api/share/revoke` | `'true'`                    | Immediately disables public AI/Report share link resolution across all tenants.                                                                                                                                            |
| **Unknown Cost Policy**           | `stock_config.unknown_cost_policy`                                   | `'provisional'` _(default)_ | Avoids blocking operational voucher posting when zero-cost receipts exist (`last_purchase_cost` -> `standard_cost` -> `0.00` flagged provisional).                                                                         |
| **Worker / Job Runner**           | `JOB_RUNNER_DISABLED=1` _(or cron pause)_                            | paused                      | Stops scheduled background jobs cleanly (`job_run` idempotency table prevents double execution).                                                                                                                           |

---

## 2. Application Rollback (Vercel Instant Promote)

1. Open Vercel Dashboard -> Project (`coridawn-app` / `coridawn-accounts`) -> **Deployments**.
2. Locate the last verified healthy `main` production deployment prior to the Phase 1 SHA.
3. Click **Instant Rollback** (or `vercel rollback <deployment-url>`).
4. **Compatibility check:** All 8 Phase 1 migrations are additive or column-widening (`numeric(18,2)` -> `numeric(18,6)`). Pre-Phase-1 app deployments can continue reading widened numeric columns and ignore newly added nullable/defaulted columns unless `enforce_note_link = 'enforce'` was manually turned on.

---

## 3. Database Policy: Forward-Fix vs Point-in-Time Restore

### Preferred Path: Forward-Fix Migration

Do **not** run ad-hoc destructive `DROP COLUMN` / `DROP TABLE` against production:

- If a trigger blocks a legacy legitimate flow: ship a targeted additive forward-fix SQL migration modifying the PL/pgSQL function via `CREATE OR REPLACE FUNCTION` with `SET LOCAL lock_timeout = '5s'`.
- If a newly added constraint blocks legacy data: run `ALTER TABLE ... DROP CONSTRAINT IF EXISTS <name>` inside a new timestamped forward-fix lane migration.

### Reversible Data Operations

- **Opening-stock GL backfill (`backfill:stock-gl`)**: Creates identifiable system `journal` vouchers dated `books_begin_date`; reverse through `kernel.reverseVoucher()` and set `stock_config.inventory_accounting_mode = 'periodic'`.
- **Merged capital ledgers / migrated party contacts**: Only run manually per tenant after backup verification; keep pre-migration `DRY-RUN-REPORT.md` / JSON plan logs alongside backups.

### Full Backup / PITR Restore (Emergency Only)

1. Stop incoming writes / pause scheduled jobs.
2. Restore the pre-release Supabase / Postgres PITR snapshot using the Backup ID recorded in `docs/release/BACKUP-CONFIRMED.txt` into a staging verification target first, or perform in-place PITR to `backup_timestamp - 1s`.
3. Roll back both Vercel apps (`apps/app` and `apps/accounts`) to the pre-Phase-1 deployment matching the restored snapshot.
4. Re-verify `/api/health`, `/api/health/ready`, and run `pnpm tsx scripts/release/post-deploy-smoke.ts`.

---

## 4. Error Monitoring & Post-Deploy Smoke Verification

- **Health & Readiness probes**:
  - `GET /api/health` -> expects `{ ok: true, status: "ok", sha }` (`HTTP 200`, `no-store`).
  - `GET /api/health/ready` -> executes `SELECT 1` and reports latest row in `lane_migration` (`HTTP 200`, or `503` if DB unreachable).
- **Automated Post-Deploy Smoke**:
  ```powershell
  $env:APP_URL = "https://app.coridawn.com"
  # Optional for /api/reports/studio/run check: $env:SMOKE_SESSION_COOKIE = "better-auth.session_token=..."
  # Optional for /pay/[token] check:       $env:SMOKE_PAY_TOKEN = "<active-token>"
  pnpm exec tsx scripts/release/post-deploy-smoke.ts
  ```
- **Failure logs / Error tracking**:
  - Check Vercel **Runtime Logs** filtered by HTTP `500`, `SQL_FAILED`, or `TENANT_BLOCKED`.
  - Confirm `SENTRY_DSN` / platform observability alerts remain enabled (`check:privacy` ensures zero PII/secrets leak into error payloads).

## Rollback: release/ui-maps

- **Maps instantly off:** set `MAPS_KILL_SWITCH=true` in Vercel (no redeploy of code needed beyond env refresh).
- **Code:** redeploy the previous production deployment from the Vercel dashboard (Promote previous). The migration `202612101000` is additive (nullable columns + new RLS table) so older code keeps working against the new schema; do not drop the columns.
- **AI:** `AI_PROVIDER_KILL_SWITCH=true` disables all providers; Indi shows the categorised unavailable message.
