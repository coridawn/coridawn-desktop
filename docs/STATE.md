# Coridawn Autonomous Build State

- **Active Integration Branch:** `coridawn/p4-document-studio` (branched from `coridawn/integration`; never touched `main`)
- **Last Completed Pass:** Coridawn Document Studio Redesign (Catalog Hub, Full-Bleed Split-Screen Studio, Decimal.js AST & DAG Compiler, `@xyflow/react` v13 Node Board, Live Interactive Preview & AI Document Architect)
- **Next Queued Task:** Run signed-in Playwright spec (`apps/app/e2e/document-studio.spec.ts`) in QA environment with `CORIDAWN_QA_SESSION` + QA DB, and review default GST/TDS blueprints in `docs/ca-signoff.md`.
- **Blocked / Needs Human:** Signed-in Playwright visual sweep requires QA session env vars (`CORIDAWN_QA_*`).
- **CA/CMA Sign-Off Pending:** See `docs/ca-signoff.md` (`CAS-031`–`CAS-035` remain `UNRESOLVED`)

## Verification Scorecard (`coridawn/p4-document-studio`)

| Gate                                               | Status     | Verified Result                                                                                                          |
| -------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| `pnpm verify:schema-drift`                         | PASS (`0`) | 254 SQL tables vs 254 Drizzle TS tables, 0 divergences                                                                   |
| `pnpm verify:rls`                                  | PASS (`0`) | 254 tables, 11 views, 12 `SECURITY DEFINER` functions, 0 violations                                                      |
| `pnpm db:migrate:lanes`                            | PASS (`0`) | Applied `202612241130_docstudio_blueprint-and-graph.sql` (107 known)                                                     |
| `packages/kernel` tests                            | PASS (`0`) | 18/18 files, 98/98 tests (`document-type-compiler.test.ts` 7/7)                                                          |
| `packages/services` doc-studio tests               | PASS (`0`) | `document-studio-catalog.test.ts` 2/2; `workhub-u4-custom-docs.test.ts` 2/2                                              |
| Typecheck (`kernel`, `db`, `services`, `app`)      | PASS (`0`) | 0 errors across all 4 modified packages                                                                                  |
| Targeted ESLint + `check:colors` + `check:privacy` | PASS (`0`) | 0 errors, 0 warnings; `check-colors` 1559 files OK; `check-privacy` 483 files OK                                         |
| `pnpm --filter @coridawn/app build`                | PASS (`0`) | Next.js 16.4.6 Turbopack compiled in 75s; 101/101 static pages                                                           |
| Smoke test (built `localhost:3000`)                | PASS (`0`) | `/settings/document-types`, `/new`, `/studio/*` → `307`; `POST /api/document-types/ai-generate` → `401`; `/demo` → `200` |

## Summary of Changes

- **WS1 (Safe Error Sanitization):** Added `apps/app/src/lib/safe-error.ts` + tests; wired into `tenant-gate.ts`, `vouchers/actions.ts`, `banking/actions.ts`, `automation/actions.ts`, `gst/actions.ts`, `app/error.tsx`, and `EntriesGrid` ReUI Alert + Retry.
- **WS2 & WS3 (Live Scanner + Barcode Enrichment):** Added `scanner-decoder.ts` (native `BarcodeDetector` + `zxing-wasm`), `barcode-lookup.ts` (4-layer waterfall) + tests, `/api/capture/barcode-lookup/route.ts`, overhauled `MobileScannerSheet` (always-mounted `<video>`, honest states, photo fallback), companion enrichment in `capture-provider.tsx`, and `/items/new` auto-prefill banner.
- **WS4 & WS5 (Brand, Layout & Dual Mode):** Added `CoridawnMark` butterfly insignia (`@coridawn/ui` + `icon.svg`), removed floating Scout dock overlap, fixed `Quick Create` alignment, sticky `FormPageHeader` sub-header, `pb-24` mobile clearance + `z-50` drawer, `Stock`/`Scout` mobile nav labels, `grid-cols-2` mobile KPIs, synced `RightGuidePanel` & `hideAdvanced` to `workspaceMode`, added CA Pro `F4`–`F9` shortcut strip.
- **WS6 (Pass 1–3 Feature Pages):** Wired `/integrations`, `/manufacturing`, `/purchases/three-way-match`, `/banking/reconcile`, `/banking/cashflow`, `/accounting/fixed-assets`, `/accounting/amortization`, `/reports/consolidation`, `/approvals`, `/settings/billing`, and registered in `nav-manifest.ts`.
- **WS7 (Security Patches):** Added `pnpm-workspace.yaml` overrides + bumped `better-auth` to `^1.7.16`. `pnpm audit --prod` reduced from 12 (1 critical, 5 high, 6 moderate) to 4 moderate only.
- **Proxy Fix Caught by QA:** Added `/demo` to public allowlist in `apps/app/src/proxy.ts` so zero-signup demo launcher renders HTTP `200` directly.
