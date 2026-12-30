# Bridge v2 — Production Deploy Runbook

## 1. Environment Variables Introduced in Bridge v2 (`B1`–`B6`)

Configure these in **Vercel Project Settings** before promoting `release/bridge-v2 -> main`:

| Env Variable                          | Required?                          | Default (if unset)                                            | Vercel Project(s)           | Notes                                                                                                                                                                                                                           |
| ------------------------------------- | ---------------------------------- | ------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BRIDGE_V2_ENABLED`                   | No (recommended explicit `"true"`) | `"false"` in production (when unset); `"true"` in non-prod/QA | `apps/app`                  | Controls `/settings/bridge` & `/api/bridge/v2/*` routes ([`_shared.ts`](../../apps/app/src/app/api/bridge/v2/_shared.ts), [`page.tsx`](<../../apps/app/src/app/(shell)/settings/bridge/page.tsx>)).                             |
| `NEXT_PUBLIC_BRIDGE_V2_ENABLED`       | No                                 | Inherits `BRIDGE_V2_ENABLED`                                  | `apps/app`                  | Optional client-visible override checked on `/settings/bridge` page route ([`page.tsx`](<../../apps/app/src/app/(shell)/settings/bridge/page.tsx>)).                                                                            |
| `BRIDGE_V2_UNIFIED_ONBOARDING`        | No                                 | `"true"` (unless `"false"`/`"0"`/`"off"`)                     | `apps/app`, `apps/accounts` | Routes `/api/erp-bridge/upload` & onboarding imports through shared `createBridgeBatchFromStagedImportInTx` ([`staging.ts`](../../packages/services/src/bridge/staging.ts)).                                                    |
| `BRIDGE_PAYLOAD_ENCRYPTION_KEY`       | Recommended                        | Unset (`gzip+utf8` encoding fallback)                         | `apps/app`                  | 32-byte key (64 hex chars or 32-byte base64) encrypting transient `bridge_sync_artifact` chunks with AES-256-GCM before post-commit purge ([`jobs.ts`](../../packages/services/src/bridge/jobs.ts)). Never commit or log value. |
| `BRIDGE_INCREMENTAL_ENABLED`          | No                                 | `"true"` (unless `"false"`)                                   | `apps/app`                  | Controls B4 incremental auto-eval paths ([`auto-approve.ts`](../../packages/services/src/bridge/auto-approve.ts)).                                                                                                              |
| `BRIDGE_ENTITLEMENTS_ENABLED`         | No                                 | `"false"`                                                     | `apps/app`                  | `OQ-07`: Keep `"false"` until paid billing gates launch ([`page.tsx`](<../../apps/app/src/app/(shell)/settings/bridge/page.tsx>)).                                                                                              |
| `BRIDGE_WRITEBACK_ENABLED`            | No (**MUST stay `"false"`**)       | `"false"`                                                     | `apps/app`                  | `OQ-01` / B6: Keeps two-way Coridawn -> Tally write-back off in production until explicit per-release opt-in ([`writeback-xml.ts`](../../packages/services/src/tally/writeback-xml.ts)).                                        |
| `BRIDGE_WRITEBACK_ALLOW_NON_PREFIXED` | No (**Keep unset**)                | Unset (`"false"`)                                             | `apps/app`                  | When unset/false, blocks outbound writeback XML unless company starts with `ISP_` ([`writeback-xml.ts`](../../packages/services/src/tally/writeback-xml.ts)).                                                                   |

_(Statutory flags `PROD_ENABLED=false`, `EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF` MUST remain OFF.)_

---

## 2. Pre-Migration Backup Step

Before running any schema migration against production Supabase Postgres:

1. Open the **Supabase Dashboard > Database > Backups** for the production project and trigger/verify a fresh **Point-in-Time Recovery (PITR) / On-Demand Snapshot**.
2. Optionally take a schema-only verification dump locally (never store customer data dumps in Git):
   ```powershell
   pg_dump --schema-only "$env:DATABASE_URL_DIRECT" > bridge-pre-migrate-schema.sql
   ```

---

## 3. Exact Production Migration Command (Verified)

Verified from [`package.json`](../../package.json) (`"db:migrate:prod": "node scripts/db-migrate-prod.mjs"`) and [`scripts/db-migrate-prod.mjs`](../../scripts/db-migrate-prod.mjs):

- **Does `db:migrate:prod` run lane migrations?** **YES.** Step 1/2 runs `pnpm --filter @coridawn/db db:migrate` (Drizzle migrations), and Step 2/2 automatically scans `packages/db/migrations/*.sql` (`202612011400_bridge_devices-and-pairing.sql`, `202612011500_bridge_sync-engine.sql`, `202612011600_bridge_writeback-queue.sql`), applies all un-applied files inside transactions, and records them in `lane_migration`.
- Requires **direct/session** Postgres URL on port `5432` (never `:6543` transaction pooler or `?pgbouncer=true`).

Run from the repo root **before** merging/deploying app code:

```powershell
$env:PROD_MIGRATE = "YES"
$env:DATABASE_URL_DIRECT = "postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
pnpm db:migrate:prod -- --confirm-host <exact-db-hostname>
```

---

## 4. Rollback Steps

1. **Disable feature flags immediately in Vercel (`apps/app`):**
   - Set `BRIDGE_V2_ENABLED=false` and `BRIDGE_WRITEBACK_ENABLED=false`, then redeploy / promote previous production deployment in Vercel.
2. **Database rollback (only if reverting completely — migrations are 100% additive):**
   All Bridge v2 tables are isolated under `bridge_*` with `ON DELETE CASCADE` and zero destructive alters on core accounting tables:
   ```sql
   DROP TABLE IF EXISTS public.bridge_writeback_item CASCADE;
   DROP TABLE IF EXISTS public.bridge_sync_artifact CASCADE;
   DROP TABLE IF EXISTS public.bridge_entity_map CASCADE;
   DROP TABLE IF EXISTS public.bridge_sync_item CASCADE;
   DROP TABLE IF EXISTS public.bridge_sync_batch CASCADE;
   DROP TABLE IF EXISTS public.bridge_sync_job CASCADE;
   DROP TABLE IF EXISTS public.bridge_company_settings CASCADE;
   DROP TABLE IF EXISTS public.bridge_event_log CASCADE;
   DROP TABLE IF EXISTS public.bridge_request_nonce CASCADE;
   DROP TABLE IF EXISTS public.bridge_company_binding CASCADE;
   DROP TABLE IF EXISTS public.bridge_pair_session CASCADE;
   DROP TABLE IF EXISTS public.bridge_device CASCADE;
   ```
   Also delete the 3 `20261201*bridge*` rows from `public.lane_migration` if re-running cleanly later.

---

## 5. Post-Deploy Smoke Checks

1. `GET https://app.<domain>/settings/bridge` (signed-in owner) -> loads `Desktop Bridge` UI with zero console errors, Approval Mode defaults to `Manual`, Two-Way Write-Back badge shows `Disabled by flag`.
2. `POST https://app.<domain>/api/bridge/v2/pair` (signed-in owner) -> returns HTTP `201` with an 8-character Crockford code (`XXXX-XXXX`).
3. `POST https://app.<domain>/api/erp-bridge/tally` (signed-in owner, valid Origin) -> returns HTTP `410` (`BRIDGE_V1_DEPRECATED`).
4. Desktop release binary (`tally-bridge.exe` built without `--dev`) -> connects only to `https://app.coridawn.com` and pairs cleanly with the `XXXX-XXXX` code, storing the Ed25519 key encrypted via DPAPI under `%LOCALAPPDATA%\Coridawn\TallyBridge\keys\`.
