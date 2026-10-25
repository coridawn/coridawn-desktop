# Indisoftpro session state

## Current phase
P0 — Foundation, reference capture, design system (branch p0-design-system)

## Done
- Workspace scaffolded: pnpm Turborepo monorepo with apps/accounts, apps/app, packages/ui, kernel, db, tax, ai, config
- AGENTS.md written (master header rules)
- docs/reference/posthog/ contains 17 owner-supplied PostHog screenshots

## Next
- Sample screenshot colours (Node+pngjs, python unavailable) → docs/posthog-ui-spec.md
- Tailwind v4 tokens + shadcn/coss components in packages/ui, restyled to spec
- lucide icons, en/hi i18n scaffolding, INR lakh/crore helper
- dev-only /dev/ui gallery in apps/app
- ESLint rule banning raw hex / raw button/input/table outside packages/ui
- docker-compose.yml with local Postgres for tests
- CI workflow: typecheck, lint, tests
- Gate: both apps build; lint zero violations; gallery fidelity delta list

## Blockers
- None yet

## Open CA items
- None yet (no tax/rates work in P0)