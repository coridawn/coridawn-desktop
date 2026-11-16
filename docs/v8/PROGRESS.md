# IndiSoftPro v8 Final Completion — Progress Log

- **Branch**: `feat/v8-final-completion` (from `0fad4501`, tagged `pre-v8-checkpoint`)
- **Started**: `2026-11-16T17:42:00+05:30`
- **Completed**: `2026-11-16T21:05:00+05:30`

## Timeline & Checkpoints
- `da2ce96c` — Preflight: tagged `pre-v8-checkpoint`, created `feat/v8-final-completion`, backed up dev/QA PostgreSQL databases, added `react-markdown` + `remark-gfm` in `@indisoftpro/ui`.
- `045139cc` — Indi AI Co-Pilot Overhaul: Gemini primary wiring, `D-12..D-16` fixes, `shadcn/ui` AI Elements components.
- `2ec50b37` — Batch A (`D-01..D-11`): Core accounting fixes, app-wide accessibility & `.gitignore` GCP service-account protection.
- `8305bf7f` — In-Flight `WS-C3`: 4-tier cloud AI failover (`vertex -> gemini Flash -> nvidia -> openrouter -> local`).
- `f17d0308` — Batch B (`WS-A`, `WS-B`, `WS-C`): DB immutability triggers (`trg_protect_posted_voucher*`), `Books Health` + FY closing, RBAC + RFC 6238 TOTP 2FA, hash-chained audit verification/CSV export, statutory `.xls` exports, 160-question assistant eval suite.
- `241ac744` — Batch C (`WS-D`, `WS-E`): Pluggable `@indisoftpro/importers` (`TallyXmlImporter`, `BusyBackupImporter`, `ExcelCsvImporter`, CSV formula protection, `exportVouchersToTallyXml`), `/import` Hub + `/imports` redirect, GSTR-1/3B JSON exports, OFX bank parser.
- `b5715cc8` — Batch D (`WS-F`..`WS-J`): QStash dual-key JWT rotation, free Mailto/Gmail/`wa.me` communication channels, graceful Upstash Redis cache bypass, 100k-row PostgreSQL benchmark (`docs/v8/PERF.md`), Appearance preferences (`High Contrast`, `Reduced Motion`, `Compact Density`), async `/api/search` (`Ctrl+K`), Notifications bell route, DPDP export & erasure logging, Quote/Challan/GRN conversion flow, ASVS L2 security review (`docs/v8/SECURITY.md`).
- Batch E (Final Verification & Stabilization):
  - Updated `packages/kernel/src/migration/commit.ts` so Tally/Busy imported vouchers insert as `draft`, populate lines/allocations/stock/tax, then promote to `posted` to satisfy `trg_protect_posted_voucher_line`.
  - Added `packages/importers/eslint.config.js` so `pnpm lint` passes across all 13 workspace packages.
  - Fixed `AiProviderRouter.streamTurn` event probing, `runAgentLoop` per-turn failed-adapter memory & HTTP 4xx/429 short-circuiting, and circuit-breaker wiring in `packages/services/src/ai/answer.ts`, cutting live AI failover turn time from ~49s (exceeding the 30s timeout) to ~6s.
  - Fixed AlertDescription inline code wrapping and mobile `TabsList` horizontal overflow in `apps/app/src/modules/import/import-hub-screen.tsx`.
  - Applied all 22 lane migrations to QA Postgres (`hisab_qa` port `54340`), ran 100k performance benchmark, verified signed-in crawl (`46 routes × 3 viewports`, `0` page errors, `0` horizontal overflow) + batch E Playwright (`16/16` passing across `smoke`, `assistant`, `voucher-entry`, `qa/jobs`, `qa/security-headers`), and wrote `docs/v8/MORNING-HANDOFF.md`.
