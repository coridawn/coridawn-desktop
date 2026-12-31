# Scripts Directory

| Script                                               | Invocation                                      | Purpose                                                                                                         |
| ---------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `scripts/qa.mjs`                                     | `pnpm qa:up\|reset\|down\|doctor`               | Manages the per-checkout isolated `hisab_qa` Docker Postgres container                                          |
| `scripts/qa-target.mjs`                              | Imported by Vitest/Playwright/QA scripts        | Forces `QA_MODE=1` test runs onto the checkout-owned `hisab_qa` port                                            |
| `scripts/qa-seed.ts`                                 | `pnpm exec tsx scripts/qa-seed.ts`              | Seeds baseline QA data on `hisab_qa` only                                                                       |
| `scripts/qa-bundle-check.mjs`                        | `pnpm qa:bundle-check`                          | Verifies production `.next` bundles contain zero QA route or secret markers                                     |
| `scripts/capture-bundle-budget.mjs`                  | `node scripts/capture-bundle-budget.mjs`        | Enforces `/s` companion route-specific JS gzip budget & heavy-chart isolation                                   |
| `scripts/db-prod-preflight.mjs`                      | `node scripts/db-prod-preflight.mjs`            | Verifies runtime Postgres TLS, `NOBYPASSRLS` role, capture RPC grants, RLS tables, and migration parity         |
| `scripts/db-migrate-prod.mjs`                        | `pnpm db:migrate:prod -- --confirm-host <host>` | Gated production Drizzle + lane migration runner (requires `PROD_MIGRATE=YES` + direct/session `:5432` URL)     |
| `scripts/db-seed-reference.ts`                       | `pnpm db:seed:reference`                        | Idempotent global reference data seeder (`gst_state` + `hsn_sac_master`, zero tenant/user rows)                 |
| `scripts/smoke-live.mjs`                             | `node scripts/smoke-live.mjs --root <domain>`   | Read-only live endpoint smoke test (`www`, `accounts`, `app` health, readiness, headers, robots, auth redirect) |
| `scripts/gen-modules.mjs`                            | `pnpm gen:modules`                              | Validates or regenerates `apps/app` module routes/registry                                                      |
| `scripts/seed-hsn.ts`                                | `pnpm exec tsx scripts/seed-hsn.ts`             | Local HSN/SAC master seeder                                                                                     |
| `scripts/seed-demo.ts` / `scripts/demo/`             | `pnpm demo:*`                                   | Deterministic demo companies (`aranya-crafts`, `sharma-tiffin`) for local/QA only                               |
| `scripts/check-local-db.mjs` / `scripts/db-check.ts` | `pnpm db:check`                                 | Local database connectivity and invariant check                                                                 |
| `scripts/gate.mjs` / `scripts/env.mjs`               | `pnpm gate`                                     | Unified verification runner & local `.env` loader                                                               |
