# Indisoftpro v8 — Security & OWASP ASVS L2 Verification

- **Review Date**: 2026-11-16
- **Branch**: `feat/v8-final-completion`

## 1. Multi-Tenant Data Isolation (RLS & Connection Scoping)

- Every company-scoped table uses PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) paired with `withTenantTx` (`SET LOCAL app.company_id`, `SET LOCAL app.user_id`) and non-`BYPASSRLS` application role (`app`).
- Verified cross-tenant RLS isolation via `packages/services/src/__tests__/gst-tenancy.test.ts` and `packages/services/src/__tests__/rbac-totp.test.ts`.
- Read-only `app` vs `owner/admin/staff/viewer` RBAC permissions enforced server-side in `packages/services/src/security/rbac.ts` (`authorize()`) and wired into `writeGate(permission?)` (`apps/app/src/lib/tenant-gate.ts`).

## 2. Authentication, 2FA & Webhook Verification

- Session management powered by Better Auth across `accounts` and `app` subdomains with `HttpOnly`, `SameSite` cookies.
- Optional zero-cost RFC 6238 TOTP 2FA (`packages/services/src/security/totp.ts`) with SHA-256 hashed single-use backup codes and QR codes generated via local `qrcode` data URIs (no external QR CDN, no `dangerouslySetInnerHTML`).
- QStash cron job webhook (`apps/app/src/app/api/jobs/run/route.ts`) enforces `timingSafeEqual` HMAC-SHA256 JWT verification across both `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY`, validates `exp`/`nbf`/`iss`/body SHA-256 digest, and deduplicates `Upstash-Message-Id`.
- Cashfree billing & payment webhooks verify HMAC signatures in `packages/services/src/billing/provider.ts` and deduplicate via `billing_event.provider_event_id`.

## 3. Financial Integrity & Tamper Resistance

- PostgreSQL `BEFORE UPDATE OR DELETE` trigger (`trg_protect_posted_voucher`) and `BEFORE INSERT OR UPDATE OR DELETE` trigger (`trg_protect_posted_voucher_line`) enforce database-level immutability on `posted`, `reversed`, and `amended` vouchers (only status transition `posted -> reversed/amended` or reversal insert via draft-then-post permitted).
- Hash-chained immutable `audit_log` verified via `verifyAuditChain()` (`packages/services/src/security/audit-chain.ts`), exposed on `/activity` with integrity verification and CSV export.

## 4. XSS, Injection, CSV Formula & HTTP Security Headers

- Static scan for `dangerouslySetInnerHTML` across `packages/db`, `packages/services`, `packages/kernel`, and `apps/app/src`: **0 occurrences**.
- Static scan for `sql.raw(` across backend packages & app: **0 user-input interpolations** (only internal table/column identifier allowlist quoting inside `packages/kernel/src/migration/commit.ts` & tests).
- CSV template & statutory exports escape spreadsheet formula prefixes (`=`, `+`, `-`, `@`, tab, CR) via `formatSafeCsvCell` (`packages/importers/src/index.ts`) and CSV importer strips dangerous formula prefixes via `sanitizeImportedCell`.
- `apps/app/next.config.ts` sets `Content-Security-Policy: base-uri 'self'; object-src 'none'; frame-ancestors 'none'`, `Permissions-Policy`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `poweredByHeader: false`, and `Strict-Transport-Security` on Vercel deployments.

## 5. Dependency Audit & DPDP Data Rights

- `pnpm audit --prod --audit-level=high`: **0 high or critical production vulnerabilities** (`1 moderate` reported at time of scan).
- DPDP Act portability & erasure request actions implemented under `/settings/developer` (`exportCompanyDataBundleAction`, `requestAccountDeletionAction`) with immutable audit trail logging.
- `.gitignore` excludes all `.env*` files and GCP/service-account `*.json` key files (`*service-account*.json`, `*credentials*.json`, `*indisoftpro-erp*.json`, `*.sa.json`).
