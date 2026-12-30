# Coridawn Rename Inventory (`scripts/codemods/rename-coridawn.ts`)

- **Scanned files:** 2541
- **Category A (RENAME) hits:** 6269 across 1455 files
- **Category B (DEFERRED — DO NOT CHANGE) hits:** 479 across 170 files

## Category A Breakdown

| Kind                         | Hit Count |
| ---------------------------- | --------: |
| `package-scope-or-import`    |      5685 |
| `documentation`              |       363 |
| `code-comment-or-identifier` |       100 |
| `ui-email-pdf-seed`          |        46 |
| `go-module-path`             |        37 |
| `eslint-plugin-or-rule`      |        32 |
| `eslint-config`              |         3 |
| `package-manifest`           |         2 |
| `go-code-or-ui`              |         1 |

### Category A Non-Import Samples (`file:line`)

- [code-comment-or-identifier] `.env.production.example:1`: `# Indisoftpro — Production Environment Template (Private Beta)`
- [code-comment-or-identifier] `apps/accounts/src/app/account/account-client.tsx:402`: `a.download = "indisoftpro-account-export.json";`
- [ui-email-pdf-seed] `apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts:153`: `name: "indisoftpro-template.csv",`
- [code-comment-or-identifier] `apps/app/e2e/nav-defects-repro.spec.ts:97`: `legalName: "Indisoft Proof Co",`
- [eslint-plugin-or-rule] `apps/app/e2e/qa/v7-evidence.spec.ts:77`: `page.getByRole("heading", { name: /Welcome to Indisoftpro/i }),`
- [code-comment-or-identifier] `apps/app/public/manifest.webmanifest:2`: `"name": "Indisoftpro Accounting",`
- [code-comment-or-identifier] `apps/app/public/manifest.webmanifest:3`: `"short_name": "Indisoftpro",`
- [code-comment-or-identifier] `apps/app/src/app/(shell)/activity/activity-grid.tsx:328`: `a.download = "indisoftpro-audit-log.csv";`
- [ui-email-pdf-seed] `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx:785`: `Start Fresh with IndisoftPro`
- [code-comment-or-identifier] `apps/app/src/modules/transactions/components/entry-flow/copy.ts:2`: `* Plain-language microcopy dictionary for Indisoftpro Invoice & Voucher Studio.`
- [go-module-path] `apps/tally-bridge/cmd/dump/main.go:22`: `"github.com/indisoftpro/tally-bridge/internal/tally"`
- [go-module-path] `apps/tally-bridge/cmd/dump/main_test.go:11`: `"github.com/indisoftpro/tally-bridge/internal/tally"`
- [go-module-path] `apps/tally-bridge/go.mod:1`: `module github.com/indisoftpro/tally-bridge`
- [go-module-path] `apps/tally-bridge/internal/app/runtime.go:17`: `"github.com/indisoftpro/tally-bridge/internal/bridge"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime.go:18`: `bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime.go:19`: `"github.com/indisoftpro/tally-bridge/internal/daemon"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime.go:20`: `syncengine "github.com/indisoftpro/tally-bridge/internal/sync"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime.go:21`: `"github.com/indisoftpro/tally-bridge/internal/tally"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime.go:22`: `"github.com/indisoftpro/tally-bridge/internal/tray"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime_test.go:16`: `bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime_test.go:17`: `"github.com/indisoftpro/tally-bridge/internal/simulator"`
- [go-module-path] `apps/tally-bridge/internal/app/runtime_test.go:18`: `"github.com/indisoftpro/tally-bridge/internal/tray"`
- [go-code-or-ui] `apps/tally-bridge/internal/bridge/client.go:57`: `// Client handles communication with the Indisoftpro cloud API.`
- [go-module-path] `apps/tally-bridge/internal/bridge/client_v2.go:15`: `bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"`
- [go-module-path] `apps/tally-bridge/internal/bridge/client_v2_test.go:13`: `bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"`
- [go-module-path] `apps/tally-bridge/internal/daemon/daemon.go:13`: `"github.com/indisoftpro/tally-bridge/internal/bridge"`
- [go-module-path] `apps/tally-bridge/internal/daemon/daemon.go:14`: `bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"`
- [go-module-path] `apps/tally-bridge/internal/daemon/daemon.go:15`: `"github.com/indisoftpro/tally-bridge/internal/tray"`
- [go-module-path] `apps/tally-bridge/internal/daemon/daemon_test.go:13`: `"github.com/indisoftpro/tally-bridge/internal/bridge"`
- [go-module-path] `apps/tally-bridge/internal/daemon/daemon_test.go:14`: `bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"`
- [go-module-path] `apps/tally-bridge/internal/daemon/daemon_test.go:15`: `"github.com/indisoftpro/tally-bridge/internal/tray"`
- [go-module-path] `apps/tally-bridge/internal/desktopui/protocol.go:8`: `"github.com/indisoftpro/tally-bridge/internal/app"`
- [go-module-path] `apps/tally-bridge/internal/desktopui/server.go:15`: `"github.com/indisoftpro/tally-bridge/internal/app"`
- [go-module-path] `apps/tally-bridge/internal/desktopui/server.go:16`: `"github.com/indisoftpro/tally-bridge/internal/bridge"`
- [go-module-path] `apps/tally-bridge/internal/desktopui/server_test.go:12`: `"github.com/indisoftpro/tally-bridge/internal/app"`
- [go-module-path] `apps/tally-bridge/internal/desktopui/server_test.go:13`: `bridgecrypto "github.com/indisoftpro/tally-bridge/internal/crypto"`
- [go-module-path] `apps/tally-bridge/internal/desktopui/server_test.go:14`: `"github.com/indisoftpro/tally-bridge/internal/tray"`
- [go-module-path] `apps/tally-bridge/internal/simulator/simulator_test.go:9`: `"github.com/indisoftpro/tally-bridge/internal/tally"`
- [go-module-path] `apps/tally-bridge/internal/sync/engine.go:9`: `"github.com/indisoftpro/tally-bridge/internal/tally"`
- [go-module-path] `apps/tally-bridge/internal/sync/sync_test.go:8`: `"github.com/indisoftpro/tally-bridge/internal/simulator"`
- [go-module-path] `apps/tally-bridge/internal/sync/sync_test.go:9`: `"github.com/indisoftpro/tally-bridge/internal/tally"`
- [go-module-path] `apps/tally-bridge/internal/tally/writeback_test.go:6`: `"github.com/indisoftpro/tally-bridge/internal/simulator"`
- [go-module-path] `apps/tally-bridge/main.go:18`: `"github.com/indisoftpro/tally-bridge/internal/app"`
- [go-module-path] `apps/tally-bridge/main.go:19`: `"github.com/indisoftpro/tally-bridge/internal/daemon"`
- [go-module-path] `apps/tally-bridge/main.go:20`: `"github.com/indisoftpro/tally-bridge/internal/desktopui"`
- [go-module-path] `apps/tally-bridge/main.go:21`: `"github.com/indisoftpro/tally-bridge/internal/tray"`
- [go-module-path] `apps/tally-bridge/main_test.go:14`: `"github.com/indisoftpro/tally-bridge/internal/app"`
- [go-module-path] `apps/tally-bridge/main_test.go:15`: `"github.com/indisoftpro/tally-bridge/internal/simulator"`
- [eslint-plugin-or-rule] `artifacts/qa/DEFECTS.md:23`: `| **DEF-17** | **P2** | Lint Warnings ('no-arbitrary-ui-styles') | 'pnpm lint' (14 packages) | Zero 'indisoftpro/no-arbitrary-ui-styles' err`
- [documentation] `content/help/getting-started.md:23`: `Indisoftpro organizes your daily Indian accounting workflow around nine primary sidebar sections (**Home**, **Sales**, **Purchases**, **Mone`
- [documentation] `content/help/sales-and-invoicing.md:36`: `- When the customer's state matches your company's registered state, Indisoftpro splits GST into equal **CGST** and **SGST**.`
- [documentation] `content/help/sales-and-invoicing.md:37`: `- When the Place of Supply is a different state or Union Territory, Indisoftpro applies **IGST** at the combined slab rate.`
- [documentation] `content/help/tally-and-csv-imports.md:35`: `- Need to undo a batch? Open the completed job in **Imports** ('/import/[jobId]') and click **Rollback batch** — Indisoftpro cleanly reverse`
- [documentation] `content/help/tally-and-csv-imports.md:36`: `- You can also export your full Indisoftpro **Tally Day Book XML** from the same hub or from **Exports & Reports** when sharing data with an`
- [documentation] `demo/import-pack/README.md:3`: `Synthetic sample files for demonstrating Indisoftpro's bulk import & validation/quarantine workflows on **Aranya Crafts & Gifting Private Li`
- [documentation] `docs/ai/ASSISTANT-REFERENCE.md:29`: `| 'ours-before.png'                          | '467×1032'       | Indisoftpro (Rejected V3/D1 Baseline) | **Failure Baseline to Beat**      `
- [documentation] `docs/ai/knowledge/01-double-entry.md:3`: `- **Core Principle**: Every posted financial entry in Indisoftpro records equal total Debits ('Dr') and Credits ('Cr') across two or more ac`
- [documentation] `docs/ai/knowledge/03-einvoice-inventory-reports.md:7`: `- Indisoftpro tracks stock quantities (up to 4 decimal places) and values ('numeric(18,2)') per item and godown using weighted average cost `
- [documentation] `docs/ai/PROVIDERS.md:3`: `This document records the official endpoints, authentication headers, rate-limit structures, tool-calling formats, and boot-time discovery r`
- [documentation] `docs/ai/PROVIDERS.md:13`: `| 'openrouter' | OpenRouter            | 'free' (':free' & 'openrouter/free' models) / 'paid'     | 'https://openrouter.ai/api/v1/models'   `
- [documentation] `docs/ai-catalogue.md:1`: `# Indisoftpro AI Catalogue`
- [documentation] `docs/archive/posthog-ai-ui-spec.md:3`: `Source: Appendix A of docs/Indisoftpro_v13_12h_sprint_pack.md, saved verbatim in Wave 0.`
- [documentation] `docs/archive/posthog-ai-ui-spec.md:10`: `- Centred column on the canvas colour. Brand mark above (ours: the Indisoftpro wallet mark, never the reference logo). Large bold heading (a`
- [documentation] `docs/archive/posthog-ai-ui-spec.md:12`: `- Under the card: centred muted disclaimer, one line: "Indisoft AI can make mistakes. Please double-check responses."`
- [documentation] `docs/archive/posthog-ai-ui-spec.md:13`: `- Below: a small label ("Try Indisoft AI for...") then a wrapping row of chunky pill chips with an icon and label each (ours: Sales, Purchas`
- [documentation] `docs/archive/posthog-ui-spec.md:1`: `# Indisoftpro UI fidelity spec`
- [documentation] `docs/archive/posthog-ui-spec.md:3`: `Target: the observed UI in 'docs/reference/posthog/' (21 owner-supplied screenshots, 'Screenshot (121).png' … 'Screenshot (141).png', 1920x1`
- [documentation] `docs/assistant/AUDIT.md:10`: `- _"Hello! I am your Indisoftpro accounting assistant..."_`
- [documentation] `docs/assistant/COMPONENT_MAP.md:9`: `| Library Component       | Indisoftpro Implementation                                                               | Purpose              `
- [documentation] `docs/assistant/COMPONENT_MAP.md:9`: `| Library Component       | Indisoftpro Implementation                                                               | Purpose              `
- [documentation] `docs/assistant/COMPONENT_MAP.md:28`: `The implementation follows the [shadcn AI Elements patterns](https://ui.shadcn.com/docs/ai-elements), while retaining Indisoftpro's UI packa`
- [documentation] `docs/assistant/REPORT.md:1`: `# Finishing Pass Report: Indisoftpro AI Assistant ("Munshi")`
- [documentation] `docs/assistant/REPORT.md:4`: `**Identity**: Munshi (Indisoftpro's AI Accounting & ERP Assistant)`
- [documentation] `docs/assistant/REPORT.md:18`: `This finishing pass completely rebuilt the presentation layer, identity, and disclosure security of the Indisoftpro AI assistant into a Side`
- [documentation] `docs/assistant/STATIC_TEXT_ALLOWLIST.md:3`: `This document defines the strict inventory of permitted static strings in the Indisoftpro AI assistant UI. All user-facing explanations, ans`
- [documentation] `docs/assistant/UI_AUDIT.md:41`: `| Model Responses        | Explaining underlying architecture, mentioning "Google Gemini", "NVIDIA NIM", "Nemotron", or "OpenAI". | **Strict`
- [eslint-plugin-or-rule] `docs/audit/NEON-HANDOFF-0.md:37`: `- Registered as '"indisoftpro/no-js-number-money"' in [packages/config/eslint/index.js](file:///d:/coridawn/coridawn-desktop/packages/config`
- [eslint-plugin-or-rule] `docs/audit/NEON-HANDOFF-0.md:48`: `- As each package's money paths are refactored to Decimal-only in Phases 1–4, flip '"indisoftpro/no-js-number-money": "error"' per package i`
- [eslint-plugin-or-rule] `docs/audit/NEON-HANDOFF-0.md:138`: `4. Upgrade '"indisoftpro/no-js-number-money"' to '"error"' package-by-package as legacy '.toFixed()'/'parseFloat'/'Math.round'/'Number()' ca`
- [documentation] `docs/AUDIT.md:1`: `# Indisoftpro audit log — P0 through R3 claim verification`
- [documentation] `docs/auth/DOMAINS.md:5`: `Indisoftpro runs authentication and identity management ('apps/accounts') on a dedicated origin separate from the main accounting workspace `
- [documentation] `docs/billing/BENCHMARKS.md:1`: `# Indisoftpro Pricing & Packaging Benchmarks`
- [documentation] `docs/billing/BENCHMARKS.md:14`: `| **Indisoftpro**        | **Starter ₹299/mo** (₹20 first 14d incl. GST)           | **Growth ₹799/mo** (₹99 promo) · **Pro ₹1,799/mo** (₹19`
- [documentation] `docs/billing/CASHFREE-NOTES.md:5`: `Indisoftpro uses Cashfree Payments for SaaS subscriptions and recurring payments (UPI autopay, eMandate, Credit/Debit cards) in compliance w`
- [documentation] `docs/billwise/README.md:3`: `Production-grade **Bill-by-Bill ("Against which bill?")** accounting and **Sales Order Cycle** for Indisoftpro.`
- [documentation] `docs/ca-interim-review.md:3`: `This document tracks accounting rules, tax rates, statutory formats, vendor-behaviour claims, and dates required for Indisoftpro's accountin`
- [documentation] `docs/ca-interim-review.md:6`: `- **Owner**: Indisoftpro Product Owner`
- [documentation] `docs/ca-signoff.md:3`: `This document tracks accounting rules, tax rates, statutory formats, vendor-behaviour claims, and dates required for Indisoftpro's accountin`
- [documentation] `docs/ca-signoff.md:6`: `- **Owner**: Indisoftpro Product Owner`
- [documentation] `docs/ca-signoff.md:121`: `2. '26': NIC '"DADRA AND NAGAR HAVELI"' vs Indisoftpro post-merger official name '"Dadra and Nagar Haveli and Daman and Diu"' ('active: true`
- [documentation] `docs/ca-signoff.md:122`: `3. '28': Omitted by NIC; kept by Indisoftpro as '"Andhra Pradesh (legacy, before bifurcation)"' ('active: false, legacy: true') for pre-bifu`
- [documentation] `docs/ca-signoff.md:300`: `- **Rule**: Sums payable to registered Micro & Small enterprises (not medium) beyond the time limit specified in Section 15 of the MSMED Act`
- [documentation] `docs/capture/AGENT_STATE.md:7`: `2. Resolve single file overlap ('apps/app/src/app/choose/choose-client.tsx') when merging 'd:\indisoftpro' WIP.`
- [documentation] `docs/capture/DIGEST.md:31`: `## 6. T11 NIC MasterCodes vs Indisoftpro State-Master Diff (1 line per diff)`
- [documentation] `docs/capture/DIGEST.md:32`: `- '25': NIC '"DAMAN AND DIU"' vs Indisoftpro '"Daman and Diu (legacy)"' ('active=false, legacy=true' after 26 Jan 2020 UT merger into '26').`
- [documentation] `docs/capture/DIGEST.md:33`: `- '26': NIC '"DADRA AND NAGAR HAVELI"' vs Indisoftpro statutory merged name '"Dadra and Nagar Haveli and Daman and Diu"' ('active=true').`
- [documentation] `docs/capture/DIGEST.md:35`: `- '35': NIC short '"ANDAMAN AND NICOBAR"' vs Indisoftpro full '"Andaman and Nicobar Islands"'.`
- [documentation] `docs/capture/DIGEST.md:36`: `- '96': Present in NIC ('"OTHER COUNTRIES"'); omitted from Indisoftpro ('CAS-002' standardizes overseas POS on '99').`
- [documentation] `docs/capture/MERGE_PLAN.md:5`: `**Primary checkout:** 'd:\indisoftpro' (uncommitted WIP untouched)`
- [documentation] `docs/capture/MERGE_PLAN.md:9`: `## 1. Overlap Check vs 'd:\indisoftpro' Uncommitted WIP`
- [documentation] `docs/capture/MERGE_PLAN.md:11`: `Compared 'git diff --name-only 4697ceea..HEAD' in 'D:\wt-capture' against 'git -C d:\indisoftpro status --short':`
- [documentation] `docs/capture/MERGE_PLAN.md:13`: `| Overlap Item | Status in 'd:\indisoftpro' | Change in 'feat/capture-w5-hardening' | Resolution Action During Merge |`
- [documentation] `docs/capture/MERGE_PLAN.md:16`: `| 'docs/capture/' | Untracked ('??') in 'd:\indisoftpro' | Full capture docs ('AGENT_STATE.md', 'VERIFY_REPORT.md', 'TEST_MATRIX.md', 'MORNI`
- [documentation] `docs/capture/MERGE_PLAN.md:16`: `| 'docs/capture/' | Untracked ('??') in 'd:\indisoftpro' | Full capture docs ('AGENT_STATE.md', 'VERIFY_REPORT.md', 'TEST_MATRIX.md', 'MORNI`
- [documentation] `docs/capture/MERGE_PLAN.md:17`: `| Zero other tracked/untracked overlaps | 'M'/'D' across UI/accounts/print/theme in 'd:\indisoftpro' | All other capture files touch non-ove`
- [documentation] `docs/capture/MERGE_PLAN.md:23`: `1. **First:** Commit or stash your existing WIP in 'd:\indisoftpro' (do NOT mix WIP directly into a capture branch).`
- [documentation] `docs/capture/MORNING_REPORT.md:4`: `**Worktree & base:** 'D:\wt-capture' branched cleanly from '4697ceea' (main repo 'd:\indisoftpro' dirty WIP left completely untouched).`
- [documentation] `docs/capture/MORNING_REPORT.md:124`: `5. **Low — 'd:\indisoftpro' WIP merge conflict in 'choose-client.tsx':** Owner's uncommitted WIP modifies 'apps/app/src/app/choose/choose-cl`
- [documentation] `docs/capture/MORNING_REPORT.md:139`: `- [ ] On Android Chrome, install PWA and share a supplier PDF/photo from WhatsApp/Files to Indisoftpro Share Target -> lands in '/capture/in`
- [documentation] `docs/capture/VERIFY_REPORT.md:20`: `| T13 (Merge readiness) | Compared 'git diff --name-only 4697ceea..HEAD' vs 'git -C d:\indisoftpro status --short' | PASS (1 code file overl`
- [documentation] `docs/capture/VERIFY_REPORT.md:21`: `| Final Full Gate | 'pnpm typecheck'; 'pnpm lint' ('NODE_OPTIONS='--max-old-space-size=8192''); 'node scripts/gen-modules.mjs --check'; 'con`
- [documentation] `docs/copilot-overhaul/AUDIT.md:27`: `## 2. Indisoftpro Copilot Failure Autopsy`
- [documentation] `docs/copilot-overhaul/PHASE-SUMMARY.md:13`: `| Phase 0 | 'copilot-p0' | '8a08e2d6' | 'D:\backups\indisoftpro-copilot-copilot-p0.bundle' | Audit & Shared-Edits risk map ('AUDIT.md', 'SHA`
- [documentation] `docs/copilot-overhaul/PHASE-SUMMARY.md:14`: `| Phase 1 | 'copilot-p1' | 'be2c066f' | 'D:\backups\indisoftpro-copilot-copilot-p1.bundle' | Stock Group unfiltered Table pagination fix ('p`
- [documentation] `docs/copilot-overhaul/PHASE-SUMMARY.md:15`: `| Phase 2 | 'copilot-p2' | '4051bb7d' | 'D:\backups\indisoftpro-copilot-copilot-p2.bundle' | Copilot Intelligence: workspace/entity/settings`
- [documentation] `docs/copilot-overhaul/PHASE-SUMMARY.md:16`: `| Phase 3 | 'copilot-p3' | '09ff2985' | 'D:\backups\indisoftpro-copilot-copilot-p3.bundle' | Sidekick UX: GPU 'mask-image' 'StreamingMarkdow`
- [documentation] `docs/copilot-overhaul/PHASE-SUMMARY.md:17`: `| Phase 4 | 'copilot-p4' | '4138a0b0' | 'D:\backups\indisoftpro-copilot-copilot-p4.bundle' | Staged Workspace Changes card ('Ready to review`
- [documentation] `docs/copilot-overhaul/PHASE-SUMMARY.md:18`: `| Phase 5 | 'copilot-p5' | '0106f366' | 'D:\backups\indisoftpro-copilot-copilot-p5.bundle' | Web Audio DSP Voice Engine ('Highpass' / 'Dynam`
- [documentation] `docs/copilot-overhaul/PHASE-SUMMARY.md:19`: `| Phase 6 | 'copilot-p6-final' | *(this commit)* | 'D:\backups\indisoftpro-copilot-p6-final.bundle' | Composer flex-wrap overflow fix in 'Pr`
- [documentation] `docs/cpc/README.md:3`: `Production-grade management accounting for Indisoftpro: Cost Centres (departmental/project/vehicle/order cost buckets), Profit Centres (bran`

### Category A Top 30 Files by Hit Count

| File                                                                     | Hits |
| ------------------------------------------------------------------------ | ---: |
| `docs/audit/field-inventory.json`                                        |  508 |
| `docs/merge/evidence/tier-1/output.txt`                                  |  111 |
| `docs/INVARIANTS.md`                                                     |   50 |
| `docs/v7/MORNING-HANDOFF.md`                                             |   34 |
| `docs/bridge-v2/STATE.md`                                                |   33 |
| `docs/voucher-entry/UI-AUDIT.md`                                         |   33 |
| `docs/demo/DISCOVERY.md`                                                 |   32 |
| `apps/app/src/modules/cpc/centres-workspace.tsx`                         |   27 |
| `docs/plans/production-readiness-audit-plan.md`                          |   26 |
| `apps/app/src/modules/parties/parties-screen.tsx`                        |   24 |
| `docs/deploy/SPLIT_PLAN.md`                                              |   24 |
| `apps/app/src/modules/bridge/bridge-settings-client.tsx`                 |   23 |
| `apps/app/src/modules/stock/stock-screen.tsx`                            |   22 |
| `docs/audit/NEON-HANDOFF-0.md`                                           |   22 |
| `apps/app/src/app/(shell)/home-view.tsx`                                 |   21 |
| `apps/app/src/app/(shell)/reports/studio/report-studio-workspace.tsx`    |   21 |
| `apps/app/src/modules/cpc/cpc-reports-suite.tsx`                         |   21 |
| `apps/app/src/app/(shell)/items/item-editor/components/overview-tab.tsx` |   20 |
| `apps/app/src/modules/bank/bank-screen.tsx`                              |   20 |
| `apps/app/src/modules/cpc/budgets-workspace.tsx`                         |   20 |
| `docs/item-form/AUDIT.md`                                                |   20 |
| `apps/app/src/components/report-studio/sql-results-panel.tsx`            |   19 |
| `apps/app/src/modules/accounts/accounts-screen.tsx`                      |   19 |
| `apps/app/src/modules/procurement/procurement-source-picker-dialog.tsx`  |   19 |
| `apps/app/src/modules/settings/company-settings-panels.tsx`              |   19 |
| `apps/app/src/modules/stock/items-screen.tsx`                            |   19 |
| `apps/app/src/modules/stock/masters-workspace.tsx`                       |   19 |
| `apps/accounts/src/app/onboarding/onboarding-wizard.tsx`                 |   18 |
| `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx`     |   18 |
| `apps/app/src/modules/cpc/allocations-workspace.tsx`                     |   18 |

## Category B Summary (See [RENAME-DEFERRED.md](./RENAME-DEFERRED.md) for all line entries)

| Reason                           | Hit Count |
| -------------------------------- | --------: |
| `B1_MIGRATIONS_AND_DB`           |       231 |
| `B5_THIRD_PARTY_AND_DOMAINS`     |       137 |
| `B3_STORAGE_AND_COOKIES`         |        74 |
| `B4_CRYPTO_PROTOCOL_PAIRING_JWT` |        31 |
| `B2_ENV_VARS`                    |         6 |
