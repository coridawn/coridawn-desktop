# Coridawn Production Deploy Map

## 1. Git Branches & Push-to-`main` Triggers

| Workflow File                                                                                                 | Trigger                                           | Action Performed                                                                                                                                                                                                                                                                                                                         | DB Migrations on Deploy?                             |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| [ci.yml](file:///d:/coridawn/coridawn-desktop/.github/workflows/ci.yml)                                       | `push` / `pull_request` to `main`                 | Runs `typecheck`, `lint`, `check:privacy`, `db:migrate`, `qa-seed`, `turbo run test`, `pnpm build`, `gen-modules --check`, `qa:bundle-check`, plus PR `e2e` & Go `apps/tally-bridge` tests against ephemeral CI Postgres 17.                                                                                                             | Ephemeral CI service container only (`hisab_qa`).    |
| [deploy-vercel-desktop.yml](file:///d:/coridawn/coridawn-desktop/.github/workflows/deploy-vercel-desktop.yml) | `push` to `main` (and manual `workflow_dispatch`) | Pulls Vercel production env (`VERCEL_PROJECT_ID_DESKTOP`), runs `vercel build --prod` (`cd ../.. && pnpm --filter @coridawn/app build` per `apps/app/vercel.json`, `bom1` region, `maxDuration: 60s`), and deploys prebuilt output to Vercel production. Also configures daily Vercel Cron `/api/internal/jobs/tick` at `0 5 * * *` UTC. | **No.** Does NOT touch production DB schema or data. |
| [deploy-vercel-auth.yml](file:///d:/coridawn/coridawn-desktop/.github/workflows/deploy-vercel-auth.yml)       | `push` to `main` (and manual `workflow_dispatch`) | Pulls Vercel production env (`VERCEL_PROJECT_ID_AUTH`), runs `vercel build --prod` (`cd ../.. && pnpm --filter @coridawn/accounts build` per `apps/accounts/vercel.json`, `bom1` region, `maxDuration: 60s`), and deploys `apps/accounts` prebuilt bundle to Vercel production.                                                          | **No.**                                              |
| [build-bridge-windows.yml](file:///d:/coridawn/coridawn-desktop/.github/workflows/build-bridge-windows.yml)   | Tag `bridge-v*` / manual                          | Builds Go Windows binary for `apps/tally-bridge`.                                                                                                                                                                                                                                                                                        | **No.**                                              |

**Critical rule**: Production DB migrations **never** run automatically on deploy. They must be applied manually ahead of (or coordinated with) the production release via `scripts/db-migrate-prod.mjs`:

```powershell
$env:PROD_MIGRATE = "YES"
$env:DATABASE_URL_DIRECT = "<direct-postgres-5432-url>"
node scripts/db-migrate-prod.mjs --confirm-host "<exact-db-hostname>"
```

(`db-migrate-prod.mjs` rejects Supavisor/PgBouncer transaction-pooler `:6543` / `pgbouncer=true` URLs and requires explicit `--confirm-host` matching the direct `:5432` host.)

---

## 2. Runtime, Region & Database Provider Profile

- **Node Runtime**: `.nvmrc` = `22` (`>=22` in root `package.json`; CI uses Node `22`).
- **Vercel Regions & Limits**: `bom1` (`ap-south-1` Mumbai), Fluid/Serverless functions `maxDuration: 60s`.
- **SQL Parser Bundle**: `pgsql-parser` (WASM) is listed in `apps/app/next.config.ts` `serverExternalPackages` (pure Node serverless runtime, zero native binary rebuild risk).
- **Database Provider**: Supabase Postgres (app runtime connects via pooled/direct `DATABASE_URL` under restricted non-superuser `app` role without `BYPASSRLS`; direct `:5432` session URL via `DATABASE_URL_DIRECT` for migrations).
- **Managed DB Constraints**:
  - Role creation (`CREATE ROLE report_reader`) may fail under restricted migration roles lacking `CREATEROLE` (`SQLSTATE 42501`). Phase 1 `202612042200` wraps role creation/grants in tolerant `DO $$` blocks and emits manual notices documented in [MANUAL-DB-STEPS.md](file:///d:/coridawn/coridawn-desktop/docs/release/MANUAL-DB-STEPS.md).
  - Lane migrations execute inside a single `sql.begin(...)` transaction (`db-migrate-prod.mjs:119`), so `CREATE INDEX CONCURRENTLY` cannot run inside automated lane files; long-lock/heavy DDL uses `SET LOCAL lock_timeout = '5s'`, `SET LOCAL statement_timeout = '60s'`, `NOT VALID` + `VALIDATE CONSTRAINT`, and batched updates.
  - `reporting` schema views require `WITH (security_invoker = true)` and base table `FORCE RLS`.

---

## 3. Environment Variables & Secrets Inventory (NAMES ONLY)

### Core Platform & Auth (shared across `apps/app` & `apps/accounts`)

- `DATABASE_URL`, `DATABASE_URL_DIRECT`
- `BETTER_AUTH_SECRET`, `COOKIE_DOMAIN`, `APP_URL`, `ACCOUNTS_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_ACCOUNTS_URL`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

### Phase 1 New / Security-Critical Runtime Variables

- `REPORT_STUDIO_DATABASE_URL` — Optional dedicated read-only connection string for the `report_reader` role (`NOBYPASSRLS`). When unset, `packages/services/src/reports/studio.ts` falls back strictly to `DATABASE_URL` using `SET LOCAL ROLE report_reader` inside a read-only transaction (owner `pgClient` fallback is disabled; fails closed if both are unset).
- `CRON_SECRET` / `QSTASH_TOKEN` / `QSTASH_CURRENT_SIGNING_KEY` / `QSTASH_NEXT_SIGNING_KEY` / `JOB_RUNNER_SECRET` / `JOB_RUNNER_URL` / `JOB_RUNNER_DATABASE_URL` — Scheduler & persistent `/api/jobs/run` dispatch (`job_dispatch_run` idempotency).
- **AI & GCP Integrations (Gemini Platform ADC + ADK + Memory Bank + Model Armor + Cloud Trace + Document AI + Google Maps)**:
  - _Gemini Platform (ADC / Service Account — paid GCP billing account required; org policies may disallow API keys)_: `GOOGLE_CLOUD_PROJECT` (or `GOOGLE_VERTEX_PROJECT`), `GOOGLE_VERTEX_LOCATION` (`asia-south1`), `INDI_VERTEX_CHAT_LOCATION` (`global`), `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `INDI_MODEL_LITE` (`gemini-3.5-flash-lite`), `INDI_MODEL_FAST` (`gemini-3.8-flash`), `INDI_MODEL_SMART` (`gemini-4-hydrogen`), `INDI_MODEL_AUDIT` (`gemini-4-hydrogen`), `INDI_MODEL_LIVE` (`gemini-4-live`), `INDI_MODEL_FALLBACK` (optional; verified dynamically against NVIDIA `/v1/models` when set), `INDI_EMBEDDING_MODEL` (`text-embedding-004`), `INDI_VERTEX_CACHE_ENABLED`.
  - _ADK & Managed Gemini Platform Services_: `INDI_ADK_ENABLED` (`true`), `INDI_AGENT_ENGINE_RESOURCE` (Memory Bank & Sessions), `VERTEX_MODEL_ARMOR_TEMPLATE` (Model Armor), `INDI_CLOUD_TRACE_ENABLED` (Cloud Trace observability).
  - _Google Cloud Document AI & Google Maps Platform_: `GOOGLE_DOCUMENT_AI_PROCESSOR_ID`, `GOOGLE_DOCUMENT_AI_LOCATION`, `GOOGLE_MAPS_SERVER_API_KEY`, `MAPS_DAILY_BUDGET_AUTOCOMPLETE`, `MAPS_DAILY_BUDGET_STATIC`, `MAPS_DAILY_BUDGET_DETAILS`, `MAPS_DAILY_BUDGET_ROUTES`, `MAPS_DAILY_BUDGET_GEOCODE`, `MAPS_KILL_SWITCH`.
  - _AI Studio / Fallback Providers & Statutory Integrations_: `GEMINI_API_KEY`, `GEMINI_MODEL`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`, `INDI_GSTIN_PROVIDER`, `SANDBOX_API_KEY`, `SANDBOX_API_SECRET`, `SANDBOX_BASE_URL`, `GSP_BASE_URL`, `GSP_CLIENT_ID`, `GSP_CLIENT_SECRET`, `NIC_EINV_CLIENT_ID`, `NIC_EINV_CLIENT_SECRET`.
- **Billing & Comms**: `BILLING_ENABLED`, `NEXT_PUBLIC_BILLING_ENABLED`, `BILLING_PROVIDER`, `CASHFREE_ENV`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_SUBSCRIPTIONS_ENV`, `CASHFREE_SUBSCRIPTIONS_CLIENT_ID`, `CASHFREE_SUBSCRIPTIONS_CLIENT_SECRET`, `CASHFREE_WEBHOOK_SECRET`, `CASHFREE_ALLOW_MOCK`, `RESEND_API_KEY`, `RESEND_FROM_DOMAIN`, `REMINDER_FROM_EMAIL`.
- **Share Links**: Tenant-level kill switch lives in DB `company_security_policy.ai_share_links_enabled` (default `true`; enforced by `ai_share_lookup` `SECURITY DEFINER` RPC and `createAiReportStore().setSharePolicy()`).

### CI / Release Tooling Variables (NEVER commit values)

- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_DESKTOP`, `VERCEL_PROJECT_ID_AUTH`
- `RELEASE_APPROVED_SHA` (operator-entered HEAD commit SHA required by `scripts/release/ship.ts`)
