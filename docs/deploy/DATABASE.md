# Production Database Architecture & Operations (Supabase Postgres)

## 1. Two Connection Strings (Never Mix Them)

| Variable              | Endpoint / Port                                                                                                                                                                                  | Mode                                            | Used By                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`        | Supavisor Transaction Pooler (`aws-0-<region>.pooler.supabase.com:6543?sslmode=require`)                                                                                                         | Serverless runtime (`max: 5`, `prepare: false`) | Vercel apps (`app`, `accounts`) running as least-privilege `indisoftpro_app` (`NOBYPASSRLS`)     |
| `DATABASE_URL_DIRECT` | **IPv4 networks:** Supavisor Session-Mode Pooler (`aws-0-<region>.pooler.supabase.com:5432?sslmode=require`)<br>**IPv6 / add-on:** Direct Postgres (`db.<ref>.supabase.co:5432?sslmode=require`) | Session / Direct connection                     | Schema migrations (`pnpm db:migrate:prod`) and initial reference seed (`pnpm db:seed:reference`) |

### Important Driver Notes (`postgres.js`)

- **Do NOT append `?pgbouncer=true`:** That is a Prisma-specific parameter. `postgres.js` forwards unknown query parameters as Postgres startup GUC parameters, causing Postgres to reject the connection (`unrecognized configuration parameter "pgbouncer"`).
- **Transaction Pooler Safety:** `packages/db/src/index.ts` already disables prepared statements (`prepare: false`) and scopes all tenant queries inside `withTenantTx()` using transaction-local `SELECT set_config('app.company_id', ..., true)`.
- **TLS & Pooler Guard:** `resolvePostgresSslOption()` enforces `ssl: "require"` on all non-loopback connections when `NODE_ENV=production`. `resolveMigrationDatabaseUrl()` accepts session-mode `:5432` on pooler hosts (needed on IPv4-only networks where `db.<ref>.supabase.co` IPv6 is unreachable) while refusing transaction-mode `:6543`.

## 2. What Reference Seeds Populate vs Per-Company Boot

- **Global reference tables (`pnpm db:seed:reference`, zero tenant/user rows):**
  - `gst_state`: CBIC state/UT & special codes (`01–38`, `97` Other Territory, `99` Other Country; legacy `25`/`28` inactive).
  - `hsn_sac_master`: Baseline GST HSN/SAC rate codes (39 official entries).
- **Per-company operational masters (created automatically on first company creation):**
  - `ensureCompanyMasters()` idempotently seeds each new company's 17 accounting groups (`reserved_key`), essential ledgers, default UQC/units, GST slabs, voucher types, and fiscal-year numbering sequences inside the tenant transaction.

## 3. One-Time Supabase Setup Checklist (Owner)

1. **Create least-privilege runtime role (`NOBYPASSRLS`):**
   - Open Supabase SQL Editor and run [`sql/create-app-role.sql`](./sql/create-app-role.sql).
   - Set a strong generated password:
     ```sql
     ALTER ROLE indisoftpro_app WITH PASSWORD '<STRONG_PASSWORD>';
     ```
2. **Run schema + lane migrations (Session Pooler `:5432` on IPv4, or Direct `:5432` on IPv6):**
   ```bash
   PROD_MIGRATE=YES DATABASE_URL_DIRECT="postgresql://postgres.<REF>:<PASS>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require" \
     pnpm db:migrate:prod -- --confirm-host aws-0-ap-south-1.pooler.supabase.com
   ```
3. **Seed global reference masters ONLY (`gst_state` + `hsn_sac_master` — zero demo companies/users):**
   ```bash
   DATABASE_URL_DIRECT="postgresql://postgres.<REF>:<PASS>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require" \
     pnpm db:seed:reference
   ```
4. **Verify preflight as the runtime role (`indisoftpro_app` on transaction pooler `:6543`):**
   ```bash
   DATABASE_URL="postgresql://indisoftpro_app.<REF>:<APP_PASS>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require" \
     node scripts/db-prod-preflight.mjs
   ```

## 4. Backup & Rollback Hygiene

- Enable Supabase daily automated backups (and PITR on Pro before general availability).
- Take a manual checkpoint before running any schema migration in production.
- Production migrations must be additive (`CREATE TABLE`, `ADD COLUMN ... NULL`, `CREATE INDEX CONCURRENTLY`); never `UPDATE` or `DELETE` posted voucher rows.
