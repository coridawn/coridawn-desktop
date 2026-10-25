# Indisoftpro session state

## Current phase
P2 — Database and tenancy (branch p2-db) — **blocked by disk space** (2026-10-25). Started: added drizzle-orm dependency. Cannot install drizzle-kit due to ENOSPC error. P1 complete on p1-shell, P0 complete on p0-design-system.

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

## Done in P1
- `packages/ui`: shadcn `chart` (Recharts 3.8) added from the shadcn registry (coss has no chart), themed via `--chart-1` blue / `--chart-2` purple. New tokens: onboarding tint, `ai`, `ai-surface`, `highlight`, `avatar`.
- `apps/app` shell (`src/components/shell`): sidebar with company switcher menu, search + Ctrl/Cmd-K command palette, Apps/Reports/Chat tabs, grouped nav, collapsible Starred, bottom group; scene header with star, Quick start setup-checklist popover and AI toggle; static docked AI panel (drafts-only copy, inputs disabled).
- Patterns (`src/components/patterns`): info banner, filter bar, KPI tile (decimal-string money via `formatINRCompact`), chart card with Show details table, right rail, empty scene, Sample data badge.
- Routes: `/` home, `/dashboard`, `/reports` (saved-view tabs, selection bar, toast), `/settings/[[...section]]` (tree nav), module empty states `/sales /purchases /banking /parties /items /activity`. All data is sample data from `src/lib/mock.ts`.
- `apps/accounts` `/onboarding`: tinted background, centred white card, 4-step stepper, Skip setup / Skip for now / Next.
- e2e: smoke rewritten for the shell (palette, selection, AI panel, Show details, hi locale, onboarding) + route crawl over all P1 roots. Fidelity: `docs/fidelity-p1.md`.

## Next
- Fix disk space issue, then continue P2: install drizzle-kit, create Drizzle schema (company, membership, fiscal_year, audit_log, idempotency_key), implement withTenantTx, SQL migrations with checksum runner, DB target guard, RLS policies, cross-tenant tests, RLS meta-test, update onboarding Next button to filled variant.

## Blockers
- Disk space: ENOSPC error when installing drizzle-kit via npm/pnpm. Cannot proceed with P2 dependencies and schema work until disk space is freed.

## Open CA items
- None — P0 has no tax rules (see docs/ca-signoff.md).
