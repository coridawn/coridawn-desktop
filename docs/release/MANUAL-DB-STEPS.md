# Manual Database Steps for Production (Phase 1)

Because managed PostgreSQL providers (such as Supabase or restricted RDS migration roles) may deny `CREATEROLE`, cross-role grants, or long metadata locks under an unprivileged migration user, follow these steps around the automated migration run.

---

## 0. Mandatory DB-First Rollout Order (`release/ui-maps`)

Migration `202612101000_maps_corner-geocode-budget.sql` adds `place_id`, `latitude`, `longitude`, and `geo_refreshed_at` to `account` and `godown`, plus the RLS-enforced `maps_usage_daily` table (`company_id`, `usage_date`, `operation`).

**CRITICAL DEPLOY ORDER:** Always apply this migration **before** pushing/deploying `release/ui-maps` to `main`:

1. Set `PROD_MIGRATE=YES` and `DATABASE_URL_DIRECT` (session pooler port `:5432`) and run:
   ```powershell
   node scripts/db-migrate-prod.mjs --confirm-host "<your-db-host>"
   ```
2. Verify `pnpm verify:rls`, `pnpm verify:schema-drift`, and confirm `GET /api/health` returns `schema_ok: true`.
3. Only **after** the migration succeeds, fast-forward `main` to `release/ui-maps` and push `origin main`.

---

## 1. Pre-Migration Backup & Checks

1. Take a full logical/snapshot backup via your provider console or `pg_dump --format=custom`.
2. Record the backup ID/timestamp in `docs/release/BACKUP-CONFIRMED.txt` (never commit secrets).
3. Verify the target connection string uses the direct session port (`:5432`), NOT a `:6543` transaction pooler.

---

## 2. Role Creation & Grants (If Skipped by Restricted Migration Role)

Migration `202612042200_p1-9_security-rls-audit-share.sql` wraps `report_reader` creation and role grants inside tolerant `DO $$` blocks. If deployment logs show a `NOTICE` containing `report_reader requires manual DBA provisioning`, run the SQL below as `postgres` / database admin in the Supabase SQL Editor:

```sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    CREATE ROLE report_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  ELSE
    ALTER ROLE report_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT report_reader TO "app";
  END IF;
END $$;

REVOKE ALL ON SCHEMA public FROM report_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM report_reader;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM report_reader;

GRANT USAGE ON SCHEMA reporting TO report_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO report_reader;

GRANT USAGE ON SCHEMA public TO report_reader;
GRANT SELECT ON TABLE
  public.voucher,
  public.voucher_line,
  public.account,
  public.account_group,
  public.stock_item,
  public.cost_centre,
  public.budget,
  public.budget_line
TO report_reader;
```

Also ensure `audit_log` and `stock_movement` cannot be mutated by `app`:

```sql
REVOKE UPDATE, DELETE ON TABLE public.audit_log FROM PUBLIC, report_reader, "app";
REVOKE UPDATE, DELETE ON TABLE public.stock_movement FROM PUBLIC, report_reader, "app";
REVOKE ALL ON TABLE public.user_totp FROM PUBLIC, report_reader;
REVOKE ALL ON TABLE public.sandbox_token_cache FROM PUBLIC, report_reader, "app";
```

---

## 3. Manual Data Cleanup & Opt-In Backfill Scripts (Dry-Run First!)

Do **NOT** run these automatically during deploy. After deploying the app & migrations, run each `--dry-run` first, review the output as accountant, and run `--apply` per pilot tenant (e.g. NBTC) before wider rollout:

```powershell
# 1. Inspect duplicate proprietor capital ledgers
pnpm exec tsx scripts/merge-duplicate-capital-ledgers.ts --dry-run

# 2. Inspect party phone-in-address extraction
pnpm exec tsx scripts/migrate-party-contact-address.ts --dry-run

# 3. Inspect voucher lifecycle status repairs
pnpm exec tsx scripts/backfill-voucher-lifecycle.ts --dry-run

# 4. Inspect & apply opening stock <-> GL backfill for an opted-in tenant ONLY:
pnpm backfill:stock-gl --dry-run --enable-perpetual --company-id <TENANT_UUID>
# After CA/owner sign-off on the exact Rs diff & Stock opening / Revaluation account:
pnpm backfill:stock-gl --apply --enable-perpetual --company-id <TENANT_UUID>
```
