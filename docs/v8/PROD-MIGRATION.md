# Indisoftpro v8 — Production Migration & Rollout Guide

- **Branch**: `feat/v8-final-completion`
- **Target Baseline**: `pre-v8-checkpoint` (`0fad4501`)

## 1. Database Migrations (Idempotent)

Apply all Drizzle + lane SQL migrations cleanly before routing live traffic:

```bash
pnpm db:migrate:lanes
```

This applies `packages/db/migrations/202611161920_v8-integrity_books-triggers-and-rbac-totp.sql` (22nd known lane migration), which creates:

- `fn_protect_posted_voucher()` + `trg_protect_posted_voucher` (`BEFORE UPDATE OR DELETE` on `voucher`) blocking edits or deletion of `posted`, `reversed`, and `amended` vouchers.
- `fn_protect_posted_voucher_line()` + `trg_protect_posted_voucher_line` (`BEFORE INSERT OR UPDATE OR DELETE` on `voucher_line`) preventing tampering with finalized voucher lines.
- `user_totp` table (encrypted/hashed RFC 6238 TOTP secrets & SHA-256 backup codes) with `SELECT, INSERT, UPDATE` granted to non-`BYPASSRLS` role `app`.
- `company_security_policy` table (`maker_checker_enabled`, `approval_threshold`, `role_overrides`) with `FORCE ROW LEVEL SECURITY` (`company_security_policy_tenant_isolation`) and `app` role grants.

## 2. Post-Migration Books Integrity Check

Verify double-entry balance and `account_balance` cache consistency per company:

```bash
pnpm exec tsx scripts/verify-books.ts
```

## 3. Environment Variables (Names Only)

- **Required Core**: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `APP_URL`, `ACCOUNTS_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_ACCOUNTS_URL`
- **4-Tier Cloud AI Chain (Tier 1 Primary + Free Fallbacks)**:
  - Tier 1 (Vertex AI): `GOOGLE_VERTEX_PROJECT`, `GOOGLE_VERTEX_LOCATION`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY` (ensure Vertex Model Garden access for `gemini-2.5-flash` / `gemini-2.5-pro` is enabled in GCP)
  - Tier 2 (Google AI Studio Flash-only): `GEMINI_API_KEY`, `GEMINI_MODEL`
  - Tier 3 (NVIDIA NIM): `NVIDIA_API_KEY`
  - Tier 4 (OpenRouter Free): `OPENROUTER_API_KEY`
  - Emergency Kill Switch: `AI_PROVIDER_KILL_SWITCH` (`true` forces local deterministic SQL/Decimal tool engine)
- **Optional Zero-Cost / BYO Enhancements**:
  - `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`, `JOB_RUNNER_SECRET`
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (optional cache-aside; bypasses gracefully when unset)
  - `RESEND_API_KEY`, `REMINDER_FROM_EMAIL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`
  - `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV`, `BILLING_ENABLED` / `NEXT_PUBLIC_BILLING_ENABLED`

## 4. Rollback Plan

If rollback is required prior to merge/deploy:

1. Revert traffic / deploy to `pre-v8-checkpoint` build.
2. Drop v8 triggers only if reverting to pre-v8 reversal semantics:
   ```sql
   DROP TRIGGER IF EXISTS trg_protect_posted_voucher_line ON voucher_line;
   DROP TRIGGER IF EXISTS trg_protect_posted_voucher ON voucher;
   ```
   (Retain `user_totp` and `company_security_policy` tables safely to avoid data loss.)
