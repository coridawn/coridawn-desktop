# Production Database Architecture & Operations (Supabase Postgres)

## 1. Two Connection Strings (Never Mix Them)
| Variable | Endpoint / Port | Mode | Used By |
|---|---|---|---|
| `DATABASE_URL` | Supavisor Transaction Pooler (`:6543`, `?pgbouncer=true&sslmode=require`) | Serverless runtime (`max: 5`, `prepare: false`) | Vercel apps (`app`, `accounts`) running as least-privilege `indisoftpro_app` (`NOBYPASSRLS`) |
| `DATABASE_URL_DIRECT` | Direct / Session Postgres (`:5432`, `?sslmode=require`) | Direct connection | Schema migrations (`pnpm db:migrate:prod`) and initial reference seed (`pnpm db:seed:reference`) |

### Why Transaction Pooler Compatibility Works
- `packages/db/src/index.ts` enforces `prepare: false` on `postgres.js` (disabling prepared statements broken under PgBouncer/Supavisor transaction multiplexing).
- All tenant-scoped queries execute inside `withTenantTx()` using transaction-local `SELECT set_config('app.company_id', ..., true)` (`is_local = true`), so session state never leaks across pooled connections.
- `resolvePostgresSslOption()` enforces `ssl: "require"` on all non-loopback connections when `NODE_ENV=production`.
- `resolveMigrationDatabaseUrl()` refuses port `6543` / `pgbouncer=true` for migrations.

## 2. One-Time Supabase Setup Checklist (Owner)
1. **Create least-privilege runtime role (`NOBYPASSRLS`):**
   - Open Supabase SQL Editor and run [`sql/create-app-role.sql`](./sql/create-app-role.sql).
   - Immediately set a strong generated password:
     ```sql
     ALTER ROLE indisoftpro_app WITH PASSWORD '<STRONG_PASSWORD>';
     ```
2. **Run schema + lane migrations (never on pooler):**
   ```bash
   PROD_MIGRATE=YES DATABASE_URL_DIRECT="postgresql://postgres:<PASS>@db.<REF>.supabase.co:5432/postgres?sslmode=require" \
     pnpm db:migrate:prod -- --confirm-host db.<REF>.supabase.co
   ```
3. **Seed reference masters ONLY (HSN/SAC — zero demo companies/users):**
   ```bash
   DATABASE_URL_DIRECT="postgresql://postgres:<PASS>@db.<REF>.supabase.co:5432/postgres?sslmode=require" \
     pnpm db:seed:reference
   ```
4. **Verify preflight as the runtime role (`indisoftpro_app`):**
   ```bash
   DATABASE_URL="postgresql://indisoftpro_app:<APP_PASS>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require" \
     node scripts/db-prod-preflight.mjs
   ```

## 3. Backup & Rollback Hygiene
- Enable Supabase daily automated backups (and PITR on Pro before general availability).
- Always take a manual snapshot/checkpoint before running a schema migration in production.
- Production migrations must be additive (`CREATE TABLE`, `ADD COLUMN ... NULL`, `CREATE INDEX CONCURRENTLY`); never `UPDATE` or `DELETE` posted voucher rows.
