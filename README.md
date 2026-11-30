# Indisoftpro (`coridawn-desktop`)

**Private Beta (`0.1.0`) — AI-first accounting workspace for Indian small businesses.**

## Ecosystem (`LAYOUT = B`)

- **`coridawn/coridawn-desktop`** *(this repository)*: Full product monorepo containing:
  - `apps/app` — Core accounting workspace (`app.coridawn.com`, Vercel project `coridawn-desktop`)
  - `apps/accounts` — Authentication, Google OAuth, OTP & onboarding (`accounts.coridawn.com`, Vercel project `coridawn-auth`)
  - `apps/tally-bridge` — Optional Go local Tally bridge
  - `packages/*` — 13 internal workspace packages (`kernel`, `db`, `auth`, `tax`, `services`, `ai`, `ui`, `config`, `contracts`, `validation`, `importers`, `i18n`, `identicon`)
  - `scripts/`, `docs/`, `content/` — QA tooling, DB migrations, statutory audit docs, help index
- **`coridawn/coridawn-website`**: Standalone public marketing & legal site (`www.coridawn.com`, Vercel project `coridawn-website`)
- **`coridawn/coridawn-auth`**: Reserved empty repo under `LAYOUT = B` (`apps/accounts` deploys directly from this monorepo).

See [docs/ECOSYSTEM.md](./docs/ECOSYSTEM.md) and [docs/deploy/SPLIT_PLAN.md](./docs/deploy/SPLIT_PLAN.md) for architecture and cross-service contracts.

## Prerequisites

- **Node.js** `>= 22` (see `.nvmrc`)
- **pnpm** `12.15.0` (Corepack recommended)
- **Docker** (for local isolated QA Postgres via `pnpm qa:up`)

## Common Commands

```bash
pnpm install --frozen-lockfile   # Install workspace dependencies
pnpm qa:up                       # Start isolated checkout QA Postgres container
pnpm db:migrate                  # Run Drizzle + lane migrations & HSN/SAC seed
pnpm exec tsx scripts/qa-seed.ts # Seed GST state & HSN/SAC reference data
pnpm dev                         # Start apps locally via Turborepo
pnpm typecheck                   # Typecheck all 16 workspace tasks
pnpm lint                        # ESLint across all packages and apps
pnpm test                        # Run Vitest unit/integration suites
pnpm build                       # Production build via Turborepo
pnpm test:e2e                    # Chromium Playwright smoke + route crawl
pnpm --filter @indisoftpro/app test:e2e:cross-subdomain
```

## Production & Environment Variables

Copy `.env.example` for local dev or inspect `.env.production.example` for required variable names (values stored strictly in Vercel / GitHub Actions secrets, never in Git). Detailed setup in [docs/deploy/ENV.md](./docs/deploy/ENV.md) and [docs/deploy/OWNER_NEXT_STEPS.md](./docs/deploy/OWNER_NEXT_STEPS.md).
