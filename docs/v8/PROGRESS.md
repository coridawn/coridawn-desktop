# IndiSoftPro v8 Final Completion — Progress Log

- **Branch**: `feat/v8-final-completion` (from `0fad4501`, tagged `pre-v8-checkpoint`)
- **Release Candidate Tag**: `v1.0.0-rc1`
- **Started**: `2026-11-16T17:42:00+05:30`
- **Completed**: `2026-11-16T23:12:00+05:30`

## Timeline & Checkpoints

- `da2ce96c` — Preflight: tagged `pre-v8-checkpoint`, created `feat/v8-final-completion`, backed up dev/QA PostgreSQL databases, added `react-markdown` + `remark-gfm` in `@indisoftpro/ui`.
- `045139cc` — Indi AI Co-Pilot Overhaul: Gemini primary wiring, `D-12..D-16` fixes, `shadcn/ui` AI Elements components.
- `2ec50b37` — Batch A (`D-01..D-11`): Core accounting fixes, app-wide accessibility & `.gitignore` GCP service-account protection.
- `8305bf7f` — In-Flight `WS-C3`: 4-tier cloud AI failover (`vertex -> gemini Flash -> nvidia -> openrouter -> local`).
- `f17d0308` — Batch B (`WS-A`, `WS-B`, `WS-C`): DB immutability triggers (`trg_protect_posted_voucher*`), `Books Health` + FY closing, RBAC + RFC 6238 TOTP 2FA, hash-chained audit verification/CSV export, statutory `.xls` exports, 160-question assistant eval suite.
- `241ac744` — Batch C (`WS-D`, `WS-E`): Pluggable `@indisoftpro/importers` (`TallyXmlImporter`, `BusyBackupImporter`, `ExcelCsvImporter`, CSV formula protection, `exportVouchersToTallyXml`), `/import` Hub + `/imports` redirect, GSTR-1/3B JSON exports, OFX bank parser.
- `b5715cc8` — Batch D (`WS-F`..`WS-J`): QStash dual-key JWT rotation, free Mailto/Gmail/`wa.me` queue, graceful Upstash Redis cache bypass, 100k-row PostgreSQL benchmark (`docs/v8/PERF.md`), Appearance preferences (`High Contrast`, `Reduced Motion`, `Compact Density`), async `/api/search` (`Ctrl+K`), Notifications bell route, DPDP export & erasure logging, Quote/Challan/GRN conversion flow, ASVS L2 security review (`docs/v8/SECURITY.md`).
- `bcef787c` — Batch E: Draft-then-post Tally/Busy commit ordering (`commit.ts`), `importers` ESLint config, `/import` mobile layout fix, `streamTurn` / `runAgentLoop` streaming failover, QA DB migration & verification docs.
- **Final Remediation Pass (`v1.0.0-rc1`)**:
  - Updated `VertexAiAdapter` (`packages/ai/src/adapters/vertex-ai.ts`) with exact `aiplatform.googleapis.com` (`global`) and `${location}-aiplatform.googleapis.com` endpoints, `(global, us-central1) × model` 404 probe & in-memory caching, 6s total probe budget, and immediate project-404 circuit breaking (`router.ts`), with live probe evidence saved to `docs/v8/evidence/vertex-ai-probe.log`.
  - Updated `GeminiAdapter` (`packages/ai/src/adapters/gemini.ts`), `OpenAiCompatibleAdapter` (`packages/ai/src/adapters/openai-compatible.ts`), and `models-config.ts`: enforced free-tier Flash IDs (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash`), removed retired NIM slugs + added HTTP `410` handling + live `GET /models` catalog discovery (`HTTP 200` on `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` in `1124ms`, `docs/v8/evidence/ai-providers-probe.log`), and set OpenRouter free chain (`openrouter/free`, `meta-llama/llama-3.3-70b-instruct:free`, `google/gemma-3-27b-it:free`).
  - Eliminated serious/critical Axe findings across all live `(shell)` routes (`30+` routes -> **`0` serious/critical findings**) by fixing `label-content-name-mismatch` (`account-menu.tsx`, `command-palette.tsx`, `app-sidebar.tsx`, `assistant-screen.tsx`, `prompt-input.tsx`, `overview-tab.tsx`), `nested-interactive` (`file-upload.tsx`), `button-name` (`report-list.tsx`), and `/items/new` contrast/badges (`master-picker-combobox.tsx`, `editor-header.tsx`, `right-guide-panel.tsx`).
  - Enabled Shift+Click multi-sort in `DataGridColumnHeader` (`data-grid-column-header.tsx`), updated `apps/app/e2e/data-table.spec.ts` selectors to current Polaris UI (`Save view`, filter dialog, `Pre-Post Checklist`), and verified all **18/18** Playwright tests + **46-route** crawl + **50/50 (`539/539`)** `@indisoftpro/services` tests + **4/4 (`87/87`)** `@indisoftpro/ai` tests + `typecheck` + `lint` + `ui:lint` + `build` + `qa:bundle-check`.
