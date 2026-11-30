# Changelog

All notable changes to this repository are documented here.

## [0.1.0] - 2026-11-30 (`v0.1.0-private-beta`)

### Added
- Multi-host domain routing (`ROOT_DOMAIN=coridawn.com` -> `www.`, `accounts.`, `app.`) with shared parent-domain session cookie policy (`COOKIE_DOMAIN=.coridawn.com`).
- Private beta access controls (`SIGNUP_MODE=invite_only`, `SIGNUP_ALLOWLIST`, `SITE_INDEXING=off`, `DEMO_COMPANY_ENABLED=false`, statutory kill-switches `PROD_ENABLED=false`).
- Universal Capture W1–W5 (`@indisoftpro/services/capture`, mobile `/s` companion, offline queue, `zxing-wasm` lazy 1D/QR decode fallback).
- Production release tooling (`scripts/prod-readiness.ts`, `scripts/db-migrate-prod.mjs`, `scripts/db-seed-reference.ts`, `scripts/smoke-live.mjs`) and deployment/ecosystem documentation (`docs/ECOSYSTEM.md`, `docs/deploy/`).
- Repository governance (`SECURITY.md`, `.github/CODEOWNERS`, `.github/dependabot.yml`, `.nvmrc`, temporary Vercel CLI GitHub Actions deploy workflows).

### Fixed
- Removed invalid `?pgbouncer=true` parameter from Postgres connection templates (`postgres.js` throws `unrecognized configuration parameter "pgbouncer"` on PostgreSQL 17); documented Supavisor Session-Mode Pooler (`:5432`) for IPv4 migrations.
- Seeded both `gst_state` (40 CBIC rows) and `hsn_sac_master` (39 rows) in `scripts/db-seed-reference.ts`.
- Normalized LF line endings via `.gitattributes` / `.editorconfig` and removed stray root/obsolete database scripts (including credential hygiene cleanup).
