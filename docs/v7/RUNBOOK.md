# IndiSoftPro — Operations & Incident Runbook (v7)

## 1. Environment & Database Topology

- **DEV DB**: `postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test`
- **QA DB**: `postgres://indisoftpro:indisoftpro@localhost:54340/hisab_qa`
- **RLS Enforcement**: Application queries execute under Postgres role `app` (`NOSUPERUSER`, `NOBYPASSRLS`) wrapped in `withTenantTx(sql, companyId, userId, ...)` which sets transaction-local tenant GUCs checked by PostgreSQL Row-Level Security policies.

## 2. Database Backup & Restore

Take an additive pre-change snapshot before any migration or seed run:

```powershell
New-Item -ItemType Directory -Force -Path .backups | Out-Null
pg_dump "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test" -f ".backups/backup-dev-$(Get-Date -Format yyyyMMdd-HHmm).sql"
```

Restore into a clean local DB if needed:

```powershell
psql "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test" -f .backups/<file>.sql
```

## 3. Migrations & Schema Safety Rules

- All schema changes must be **additive and idempotent** (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`).
- Never execute `DROP` or `TRUNCATE` against existing customer tables.
- After running migrations or HSN seeds, execute:
  - `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/masters-idempotent.test.ts src/__tests__/tenant-idor.test.ts`

## 4. Health & Security Checks

- **Health endpoint**: `GET /api/health` -> HTTP `200`, `{ "status": "ok" }`, `Cache-Control: no-store`.
- **Audit-chain integrity**: `verifyAuditChain(entries)` in `@indisoftpro/services` verifies SHA-256 chaining across sequential `audit_log` rows; any tampered payload or hash returns `{ valid: false, tamperedIndex }`.
- **Multi-tenancy RLS verification**: Run `security-hardening.test.ts`, `stock-tenancy.test.ts`, `gst-tenancy.test.ts`, and `tenant-idor.test.ts` (tests query as `NOSUPERUSER / NOBYPASSRLS` role `app`).

## 5. Tally Bridge Troubleshooting

- Tally XML requests are strictly loopback (`127.0.0.1` / `localhost` / `::1`) and read-only (`<TALLYREQUEST>Export`).
- **Circuit Breaker**: 3 consecutive HTTP/network errors open the per-endpoint circuit for **30 seconds** so UI actions fail fast instead of stalling. Wait 30s or restart the server after re-enabling Tally Client/Server XML (Port `9000`).
- **Malformed XML Control Bytes**: `sanitizeTallyXml()` strips invalid XML 1.0 control bytes and numeric entities before DOM parsing.

## 6. Cashfree Webhook Rotation & Incident Response

- Endpoint: `POST /api/billing/webhook/cashfree`
- Headers verified: `x-webhook-signature` and `x-webhook-timestamp` (`CashfreeBillingProvider.verifyWebhookSignature(timestamp, rawBody, signature)`), enforcing a **300-second** replay window and `crypto.timingSafeEqual`.
- Secret rotation: update `CASHFREE_SECRET_KEY` in secrets manager and restart worker/web processes; re-run `platform-billing.test.ts` in sandbox mode before re-enabling traffic.
- Deduplication: duplicate deliveries are ignored via `billing_event.provider_event_id` unique lookup.
