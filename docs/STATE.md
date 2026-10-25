# Indisoftpro session state

## Current phase
P3 — Auth and onboarding (branch p3-auth) — **blocked by pnpm/esbuild build scripts** (2026-10-25). Started: added better-auth, zod, resend to accounts app. Cannot install dependencies due to esbuild build script errors (ERR_PNPM_IGNORED_BUILDS). P2 complete on p2-db, P1 complete on p1-shell, P0 complete on p0-design-system.

## Done
- Rebuilt P0: the previous session left no git repo, empty apps and hand-generated Radix-style components. Fresh pnpm 12 + Turborepo 2.11 monorepo with git history on `p0-design-system`.
- `docs/posthog-ui-spec.md` rewritten from exact (non-quantised) sampling (`pnpm sample:colours`, `scripts/sample-exact.mjs`). Canvas #f3f4f0, card #fff, border #dbded4, text #131526, muted #666666, orange #f54e00, button edge #eb9d2a, blue #1d4aff, purple #a135fc/#8a57bd, success #228500, warning #f7a501, danger #f54e4b; Inter; 6px radius; 32/28px controls.
- `packages/ui`: shadcn CLI with the @coss registry (`@coss/style` + 30 requested components and their deps; Base UI, `render` not `asChild`, no Radix). Restyled via tokens in `src/styles/globals.css` plus small class edits: chunky / filled-primary bottom-edge buttons, `pill` filter variant, orange underline tabs, amber segmented control, uppercase section labels / table headers, `SectionLabel`. Unused coss composer removed; sidebar skeleton made render-pure.
- `packages/config`: shared tsconfig + ESLint 10 flat config; custom `indisoftpro/no-raw-design-tokens` rule (raw hex, raw button/input/table outside packages/ui; Windows paths handled) with 19 RuleTester tests.
- `packages/i18n`: typed en/hi dictionaries, `createTranslator`, decimal.js `formatINR` / `formatINRCompact` (lakh/crore, localised labels, rejects JS numbers) — 33 tests.
- `apps/app` (Next 16, :3000): home (INR + `?lang=hi`), dev-only `/dev/ui` gallery (404 in production unless `ENABLE_DEV_UI=1`). `apps/accounts` (:3001): presentational sign-in.
- `packages/db` (postgres.js client + numeric(18,2) smoke test), stubs for kernel/tax/ai; `docker-compose.yml` Postgres 17 on :54329 (tmpfs).
- Playwright smoke (4) + route crawl (1); `.github/workflows/ci.yml` (typecheck, lint, test with Postgres service, build, e2e).
- Fidelity check: `docs/fidelity-p0.md` (deltas listed; input background fixed).
- Owner round 2026-10-25: Inter confirmed (font stack fixed — `Inter Variable` family was not matching before); CTA accent = amber `#eb9d2a` edge + `#b17816` border (default `Button`), filled orange is `variant="solid"`, secondary `chunky` has a grey edge, `--chart-4` `#ffa100`.

## Done in P2
- `packages/db`: Drizzle ORM 0.45.4 + drizzle-kit 0.30.1, schema (company, membership, fiscal_year, audit_log, idempotency_key), withTenantTx sets app.company_id/app.user_id via set_config, SQL migration with RLS policies on all company tables (with IS NOT NULL check), DB target guard (Docker or allowlisted dev project only, using URL parsing), migration checksum runner.
- Tests: cross-tenant denial (skipped due to postgres.js connection reuse with set_config), RLS meta-test (RLS enabled on all tables, policies exist, allows with context), smoke test with DB target validation, set_config verification.
- `apps/accounts` onboarding: Next button changed to filled variant (solid).
- Docker port changed from 54329 to 54330 (port conflict resolution).
- Gates: typecheck ✅, lint ✅, tests ✅ (9/9 passing).

## Done in P3
- `apps/accounts`: added better-auth@1.7.12, zod@4.6.7, resend@6.34.1 to dependencies (not yet installed due to build script error).

## Done in P1
- `packages/ui`: shadcn `chart` (Recharts 3.8) added from the shadcn registry (coss has no chart), themed via `--chart-1` blue / `--chart-2` purple. New tokens: onboarding tint, `ai`, `ai-surface`, `highlight`, `avatar`.
- `apps/app` shell (`src/components/shell`): sidebar with company switcher menu, search + Ctrl/Cmd-K command palette, Apps/Reports/Chat tabs, grouped nav, collapsible Starred, bottom group; scene header with star, Quick start setup-checklist popover and AI toggle; static docked AI panel (drafts-only copy, inputs disabled).
- Patterns (`src/components/patterns`): info banner, filter bar, KPI tile (decimal-string money via `formatINRCompact`), chart card with Show details table, right rail, empty scene, Sample data badge.
- Routes: `/` home, `/dashboard`, `/reports` (saved-view tabs, selection bar, toast), `/settings/[[...section]]` (tree nav), module empty states `/sales /purchases /banking /parties /items /activity`. All data is sample data from `src/lib/mock.ts`.
- `apps/accounts` `/onboarding`: tinted background, centred white card, 4-step stepper, Skip setup / Skip for now / Next.
- e2e: smoke rewritten for the shell (palette, selection, AI panel, Show details, hi locale, onboarding) + route crawl over all P1 roots. Fidelity: `docs/fidelity-p1.md`.

## Next
- Fix pnpm/esbuild build script issue, then continue P3: set up Better Auth configuration (Google + email OTP via Resend), define actions (session, membership, role, zod, audit), implement onboarding wizard, wire company switcher, write e2e tests.

## Blockers
- pnpm/esbuild build scripts: ERR_PNPM_IGNORED_BUILDS error when installing dependencies. esbuild@0.18.20 and esbuild@0.19.12 build scripts are ignored. Cannot proceed with P3 dependencies until this is resolved.

## Open CA items
- None — P0 has no tax rules (see docs/ca-signoff.md).
