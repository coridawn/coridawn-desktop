# Coridawn Autonomous Build State

- **Active Integration Branch:** `main` + `coridawn/integration` (merged from `feat/production-polish-and-full-activation`)
- **Last Completed Pass:** Overnight Production Hardening, Scanner/Barcode Overhaul, UI/UX Unification & Pass 1–3 Feature Activation
- **Next Queued Task:** Live signed-in Playwright visual sweep across seeded demo companies, remaining 4 moderate transitive audit advisories (`uuid`, `minimatch`, `glob`), and CA/CMA sign-off items (`docs/ca-signoff.md`).
- **Blocked / Needs Human:** None
- **CA/CMA Sign-Off Pending:** See `docs/ca-signoff.md` (`CAS-031`–`CAS-035` remain `UNRESOLVED`)

## Verification Scorecard (`feat/production-polish-and-full-activation`)

| Gate | Status | Verified Result |
| --- | --- | --- |
| `pnpm typecheck` | PASS (`0`) | 18/18 packages (17 full + `@coridawn/app` re-verified `0` errors) |
| `pnpm lint` | PASS (`0`) | 16/16 packages (0 errors); `check-colors` OK (1,547 files, 0 violations); `check-privacy` OK (480 files, 0 violations) |
| `pnpm verify:schema-drift` | PASS (`0`) | 254 SQL tables vs 254 Drizzle TS tables, 0 divergences |
| `pnpm verify:rls` | PASS (`0`) | 254 tables, 11 views, 12 `SECURITY DEFINER` functions, 0 violations |
| `pnpm verify:invariants` | PASS (`0`) | 18/18 tests across 4 files |
| `pnpm test:audit` | PASS (`0`) | 32/32 passed (`kernel` 8/8, `tax` 3/3, `services` 21/21, 0 skipped) |
| `pnpm exec turbo run test --concurrency=2` | PASS (`0`) | 15/15 workspace packages (`services` 161/161 files, 996/996 tests; `kernel` 17/17 files, 91/91 tests) + `safe-error` (4/4) + `barcode-lookup` (6/6) |
| `pnpm build` | PASS (`0`) | `@coridawn/accounts` + `@coridawn/app` (`101/101` pages; `exceljs`/`unzipper` externalized for Turbopack) |
| `node scripts/gen-modules.mjs --check` | PASS (`0`) | 6 modules up to date |
| `pnpm qa:bundle-check` | PASS (`0`) | No QA session route or secret marker in either production bundle |
| Playwright Overnight QA (`overnight-qa.spec.ts`) | PASS (`0`) | 3/3 passed against built `localhost:3000`: Desktop (`1440x900`) & Mobile (`402x874`) `/demo` HTTP `200`, 0 errors, 0 overflow, 0 raw SQL; 11 protected routes fail closed without 500 |

## Summary of Changes

- **WS1 (Safe Error Sanitization):** Added `apps/app/src/lib/safe-error.ts` + tests; wired into `tenant-gate.ts`, `vouchers/actions.ts`, `banking/actions.ts`, `automation/actions.ts`, `gst/actions.ts`, `app/error.tsx`, and `EntriesGrid` ReUI Alert + Retry.
- **WS2 & WS3 (Live Scanner + Barcode Enrichment):** Added `scanner-decoder.ts` (native `BarcodeDetector` + `zxing-wasm`), `barcode-lookup.ts` (4-layer waterfall) + tests, `/api/capture/barcode-lookup/route.ts`, overhauled `MobileScannerSheet` (always-mounted `<video>`, honest states, photo fallback), companion enrichment in `capture-provider.tsx`, and `/items/new` auto-prefill banner.
- **WS4 & WS5 (Brand, Layout & Dual Mode):** Added `CoridawnMark` butterfly insignia (`@coridawn/ui` + `icon.svg`), removed floating Scout dock overlap, fixed `Quick Create` alignment, sticky `FormPageHeader` sub-header, `pb-24` mobile clearance + `z-50` drawer, `Stock`/`Scout` mobile nav labels, `grid-cols-2` mobile KPIs, synced `RightGuidePanel` & `hideAdvanced` to `workspaceMode`, added CA Pro `F4`–`F9` shortcut strip.
- **WS6 (Pass 1–3 Feature Pages):** Wired `/integrations`, `/manufacturing`, `/purchases/three-way-match`, `/banking/reconcile`, `/banking/cashflow`, `/accounting/fixed-assets`, `/accounting/amortization`, `/reports/consolidation`, `/approvals`, `/settings/billing`, and registered in `nav-manifest.ts`.
- **WS7 (Security Patches):** Added `pnpm-workspace.yaml` overrides + bumped `better-auth` to `^1.7.16`. `pnpm audit --prod` reduced from 12 (1 critical, 5 high, 6 moderate) to 4 moderate only.
- **Proxy Fix Caught by QA:** Added `/demo` to public allowlist in `apps/app/src/proxy.ts` so zero-signup demo launcher renders HTTP `200` directly.
