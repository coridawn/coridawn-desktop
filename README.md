# Indisoftpro

AI-assisted double-entry accounting, inventory, GST, and management accounting workspace for Indian small and mid-sized businesses (**v0.1.0 Private Beta**).

> **Compliance Notice:** Live government portal transmissions (`PROD_ENABLED=false`, `EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF`) remain disabled pending independent human CA/CMA wet-ink review (`docs/ca-signoff.md`).

## Repository Map

| Path | Description |
|---|---|
| `apps/web` | Public marketing & legal pages (`www.<ROOT_DOMAIN>`, port `3002`, Next.js App Router) |
| `apps/accounts` | Authentication, passkeys/OTP, and company onboarding (`accounts.<ROOT_DOMAIN>`, port `3001`) |
| `apps/app` | Main double-entry workspace & `/s` phone companion capture (`app.<ROOT_DOMAIN>`, port `3000`) |
| `apps/tally-bridge` | Windows Go CLI relay pairing TallyPrime (localhost port `9000`) over outbound HTTPS |
| `packages/kernel` | Deterministic double-entry ledger, voucher state machine, and decimal arithmetic (`decimal.js`) |
| `packages/tax` | GST tax engine, HSN/SAC rules, state codes, TDS/TCS, and statutory validation |
| `packages/db` | Drizzle ORM schema, Postgres RLS helpers (`withTenantTx`, `withUserTx`), migrations, and reference seeds |
| `packages/auth` | Better Auth runtime, cross-subdomain cookies, WebAuthn passkeys, OTP/invite gates |
| `packages/config` | Shared URL/domain derivation (`urls.ts`), env guards (`env.ts`), security headers/IP/log helpers (`http.ts`), ESLint & tsconfig presets |
| `packages/services` | Tenant-scoped domain services (transactions, capture pipeline, stock, automation cron tick, imports, reports) |
| `packages/ai` | Multi-provider AI router, PII masking, and draft-only copilot/OCR extraction |
| `packages/ui` | Shared Tailwind v4 design system components and UI icons |
| `packages/contracts`, `importers`, `validation`, `i18n`, `identicon` | Shared domain types, Excel/Tally parsers, schemas, i18n, and deterministic identicons |
| `docs/` | Architecture specs, CA/CMA sign-off records, capture build evidence, and [deployment guides](docs/deploy/RELEASE.md) |
| `scripts/` | Operator tooling for [QA isolation, bundle budgets, DB preflight/migrations, and live smoke checks](scripts/README.md) |

## Prerequisites

- **Node.js** `>= 22` (see `.nvmrc`) and **pnpm** `12.15.0`
- **PostgreSQL 17** (via Docker Compose for local development/QA)
- **Go 1.22+** *(optional, only needed to compile/test `apps/tally-bridge`)*

## Local Development & Verification

```bash
pnpm install --frozen-lockfile
pnpm db:up                  # Start local test Postgres
pnpm db:migrate             # Apply Drizzle + lane migrations and seed HSN/SAC masters
pnpm dev                    # Start web (3002), accounts (3001), app (3000) via Turborepo
```

### Key Workspace Scripts (verified in `package.json`)

- `pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm build` — Run across all workspaces
- `pnpm qa:up` / `pnpm qa:reset` / `pnpm qa:doctor` / `pnpm qa:down` — Isolated QA Postgres container lifecycle
- `pnpm test:e2e` — Run core Chromium Playwright E2E specs (`smoke`, `route-crawl`, `crawl-signed-in`)
- `pnpm --filter @indisoftpro/app test:e2e:cross-subdomain` — Verify cross-subdomain auth cookies on `localtest.me`
- `pnpm qa:bundle-check` — Verify no QA route/secret markers exist in production `.next` bundles
- `node scripts/capture-bundle-budget.mjs` — Verify `/s` phone companion first-load JS budget
- `pnpm db:migrate:prod -- --confirm-host <host>` — Gated production migration runner (requires `PROD_MIGRATE=YES` + `DATABASE_URL_DIRECT`)
- `pnpm db:seed:reference` — Idempotent global reference seed (`gst_state` + `hsn_sac_master`, zero demo/user rows)
- `pnpm demo:seed` / `pnpm demo:rebuild` / `pnpm demo:remove` / `pnpm demo:verify` — Deterministic showcase company fixtures (local/QA only)

## Deployment & Operations

See [docs/deploy/RELEASE.md](docs/deploy/RELEASE.md), [docs/deploy/ENV.md](docs/deploy/ENV.md), [docs/deploy/DNS.md](docs/deploy/DNS.md), [docs/deploy/DATABASE.md](docs/deploy/DATABASE.md), and [docs/deploy/SMOKE.md](docs/deploy/SMOKE.md).
