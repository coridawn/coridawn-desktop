# Implementation Roadmap (`ROADMAP.md`)

**Executive Summary:** Delivery spans **12 scoped phases (`B0`–`B6`, `Q1`–`Q2`, `C1`–`C2`, `H`)** organized into **5 phase groups**, totalling **18–26 single-focus engineering sessions**. Every DB migration is strictly **additive** under `packages/db/migrations/` matching `/^\d{12}_[a-z0-9-]+_[a-z0-9-]+\.sql$/` (`packages/db/scripts/migrate-lanes.mjs:26-32`), never modifying `packages/db/drizzle/meta/_journal.json`. Every phase is self-contained with its own tests, rollback plan, and Context Pack.

---

## 1. Dependency Graph & Session Estimates

```mermaid
flowchart LR
    B0["B0: Simulator & Fixtures"] --> B1["B1: Agent & Secure Channel"]
    B1 --> B2["B2: Staging & Validation Gate"]
    B2 --> B3["B3: Bridge UI & Approvals"]
    B2 --> B4["B4: Incremental Sync & Conflicts"]
    B3 --> B5["B5: Unify Onboarding & Hub"]
    B4 --> B5
    B4 --> B6["B6: Write-Back (Flagged R2)"]
    B2 --> Q1["Q1: Quick-Fix Registry & Card"]
    Q1 --> Q2["Q2: Tier 2/3 AI Suggestions"]
    Q1 --> C1["C1: Learning Signals & Controls"]
    C1 --> C2["C2: Ranker & Offline Eval"]
    B5 --> H["H: Hardening, Load & Security"]
    Q2 --> H
    C2 --> H
```

| Phase Group                       | Phases                             | Estimated Sessions | Milestone                                                                           |
| --------------------------------- | ---------------------------------- | ------------------ | ----------------------------------------------------------------------------------- |
| **Bridge R1 (Tally -> Coridawn)** | `B0`, `B1`, `B2`, `B3`, `B4`, `B5` | **10–13 sessions** | Full initial + incremental TallyPrime sync, Approval Inbox, unified onboarding      |
| **Bridge R2 (Coridawn -> Tally)** | `B6`                               | **2–3 sessions**   | Flagged outbound write-back with `ISP_` guard & owner test-company certification    |
| **Quick-Fix System**              | `Q1`, `Q2`                         | **2–4 sessions**   | Non-blocking 16-rule completeness engine, Home card, Bulk Undo, Tier 3 HSN fallback |
| **Personalised Copilot**          | `C1`, `C2`                         | **2–4 sessions**   | Signals, `FORCE RLS` affinity store, Settings controls, decay ranker, offline eval  |
| **Hardening & Release**           | `H`                                | **2 sessions**     | 500k load, chaos tests, security audit, code signing, runbooks                      |
| **Total**                         | **12 phases**                      | **18–26 sessions** | Production-ready private beta -> GA                                                 |

---

## 2. Phase Specifications

### Phase `B0` — Tally Simulator, Golden Fixtures, Bugfixes & Protocol Verification

- **Size:** M (`1–2` sessions) | **Depends on:** None
- **Scope:**
  - Build Go TallyPrime HTTP simulator (`apps/tally-bridge/internal/simulator/`) supporting `Ping`, `ListCompanies`, `GetCompanyProfile`, 11 master collections, `Voucher`, `$ALTERID` filter + fault injection (closed Tally, `&#4; Primary`, UTF-16 LE, >25 MB response).
  - Fix 4 existing Go bugs (`PollSelected` status check `internal/bridge/client.go:222`, `TaxUnit` `<GSTIN>` fallback `internal/tally/client.go:391`, `cmd/dump` adaptive split `cmd/dump/main.go:115`, `runtime.GOOS` in `main.go:72`).
  - Fix 4 `packages/kernel/src/migration/commit.ts` bugs (`NEGATIVE_OPENING_STOCK` in `ReasonCode`, `account_opening_bill` sign at `:948`, stale `totalQuarantined` at `:2398`, `reconcile` filter at `:1949`).
  - Verify `ASM-01` (`$ALTERID > N`) & `ASM-06` live against `NBT Group (100000)`, `Nav Bharat Trading Corporation - PG (900004)`, `Nav Bharat Trading Corporation (900005)` via port `9000` (read-only).
- **Files / Packages:** `apps/tally-bridge/internal/simulator/*`, `apps/tally-bridge/internal/{tally,bridge}/*`, `packages/kernel/src/migration/{types,commit}.ts`, `packages/kernel/src/__tests__/*`.
- **DB Migrations:** None (`0`).
- **Feature Flags:** None.
- **Acceptance Tests:** `go test ./...` (including simulator suite), `pnpm --filter @coridawn/kernel test`, `pnpm typecheck`, `pnpm lint`.
- **Exit Criteria:** Simulator tests 100% green; `ASM-01` & `ASM-02` validated live or fallback flag confirmed; all 8 known v1 bugs fixed and regression-tested.
- **Demo Script:** Run `go run ./cmd/dump` against simulator + verify golden XML replay through `stageTallyXml` & `runImport`.
- **Risks:** `$ALTERID > N` filter fails on TallyPrime 5.x -> fallback index-diff protocol selected immediately.
- **Context Pack:** `docs/bridge-v2/RECON.md`, `docs/bridge-v2/BRIDGE_V2_PLAN.md`, `apps/tally-bridge/internal/tally/client.go`, `packages/kernel/src/migration/commit.ts`.

---

### Phase `B1` — Agent Skeleton, Pairing, Ed25519/DPAPI Security & Tray/Heartbeat

- **Size:** L (`2` sessions) | **Depends on:** `B0`
- **Scope:**
  - Add additive migration for `bridge_device`, `bridge_pair_session`, `bridge_company_binding`, `bridge_request_nonce`, `bridge_event_log` (+ `FORCE RLS` + `GRANT ... TO app`).
  - Implement 8-char Crockford Base32 pairing (`POST /api/bridge/v2/pair`, `/pair/claim`), local Ed25519 keygen + Windows DPAPI storage, signed request middleware (timestamp ±120s + nonce dedup + revocation check), and `POST /api/bridge/v2/heartbeat`.
  - Add Go Windows tray app (`Shell_NotifyIcon`) + adaptive polling loop + Tally offline/wrong-company detection + structured redacted `slog`.
- **Files / Packages:** `packages/db/migrations/<ts>_bridge_devices.sql`, `packages/db/src/schema/bridge.ts`, `packages/services/src/bridge/{auth,pairing,devices}.ts`, `apps/app/src/app/api/bridge/v2/{pair,heartbeat,devices}/*`, `apps/tally-bridge/internal/{crypto,tray,daemon}/*`.
- **DB Migrations:** `<yyyymmddhhmm>_bridge_devices-and-pairing.sql` (Rollback: drop new `bridge_*` tables in reverse FK order; zero existing table edits).
- **Feature Flags:** `BRIDGE_V2_ENABLED=false` (default off until `B3`).
- **Acceptance Tests:** `pnpm db:check` (`FORCE RLS` verified), `pnpm --filter @coridawn/services test` (replay/nonce/revocation/2-tenant RLS), `go test ./...` (DPAPI/Ed25519 signing).
- **Exit Criteria:** Agent pairs in `< 5s`, signs heartbeats, rejects replayed/skewed/revoked requests with `401`, and reports `offline`/`wrong_company`/`ready` accurately.
- **Demo Script:** Generate code in test API -> run `tally-bridge` -> see `bridge_device` online -> click revoke -> next heartbeat fails `401` and agent wipes key.
- **Risks:** DPAPI requires Windows build tag (`//go:build windows`); mock keystore interface cleanly for Linux CI tests.
- **Context Pack:** `docs/bridge-v2/BRIDGE_V2_PLAN.md` (§4–§5), `packages/db/drizzle/0011_bridge_pair_rls_fix.sql`, `packages/db/src/index.ts`, `packages/services/src/security/rbac.ts`.

---

### Phase `B2` — Import Pipeline, Staging Area, Validation Gate & Atomic Commit/Undo

- **Size:** L (`2–3` sessions) | **Depends on:** `B1`
- **Scope:**
  - Add additive migration for `bridge_company_settings`, `bridge_sync_job`, `bridge_sync_batch`, `bridge_sync_item`, `bridge_entity_map`, `bridge_sync_artifact` (+ `FORCE RLS`).
  - Implement `FOR UPDATE SKIP LOCKED` job claim (`GET /api/bridge/v2/jobs/next`), `<= 2 MB` gzipped encrypted chunk upload (`/chunks`), `/complete` -> 14-rule Validation Gate -> `bridge_sync_batch` (`ready_for_approval` / `needs_fixes`).
  - Implement atomic `approveBatch()` (calls `packages/kernel` `createDraftVoucher`/`postVoucher` + updates `bridge_entity_map`), `undoBatch()` (`reverseVoucher` + safe master archive), and **remove silent `autoBalanceOpening: true`** (`DEC-06`, explicit Suspense button). Fix root `Profit & Loss A/c` mapping (`CAS-003`).
- **Files / Packages:** `packages/db/migrations/<ts>_bridge_sync-engine.sql`, `packages/services/src/bridge/{jobs,staging,validator,commit,undo}.ts`, `packages/kernel/src/migration/commit.ts`, `apps/app/src/app/api/bridge/v2/{jobs,batches,sync-now}/*`.
- **DB Migrations:** `<yyyymmddhhmm>_bridge_sync-engine.sql` (Rollback: drop sync/batch/map tables; existing kernel tables untouched).
- **Feature Flags:** `BRIDGE_V2_ENABLED`, `BRIDGE_PAYLOAD_ENCRYPTION_KEY` (env name).
- **Acceptance Tests:** `fast-check` property tests on 14-rule gate, 2-company `FORCE RLS` test, idempotent chunk upload & double-approve test, commit + undo Trial Balance tie-out test.
- **Exit Criteria:** Full initial export from simulator stages, validates, tie-outs 100%, approves atomically, and undoes cleanly back to prior balances.
- **Demo Script:** Trigger `initial` sync -> inspect staged `bridge_sync_batch` -> intentionally break 1 voucher -> see quarantine -> fix -> approve -> undo -> verify 0 net ledger delta.
- **Risks:** Vercel 60s limit on large batch commit -> batch commits in 250-voucher chunks if >1,000 vouchers.
- **Context Pack:** `docs/bridge-v2/BRIDGE_V2_PLAN.md` (§5–§6), `packages/kernel/src/index.ts`, `packages/kernel/src/migration/commit.ts`, `docs/ca-signoff.md` (`UR-006`).

---

### Phase `B3` — Bridge UI, Bounded SSE, Approval Inbox, Settings & Notifications

- **Size:** L (`2` sessions) | **Depends on:** `B2`
- **Scope:**
  - Add `/settings/bridge` route + nav entry (`apps/app/src/components/shell/nav-manifest.ts`), `GET /api/bridge/v2/stream` (45s bounded SSE + 3s poll fallback), `GET /api/bridge/v2/status`, `GET/PUT /api/bridge/v2/settings`, `GET /api/bridge/v2/diagnostics`.
  - Build Polaris v2 / ReUI screens (`Frame`/`FramePanel` — NO `Card`, Hugeicons only, `Money`, `DateText`, `DataGrid`, `Badge`, `Dialog`/`AlertDialog`, `Accordion`): Status KPI strip, Approval Inbox + Diff Sheet + 1-click fixes, Settings form, Technical Details accordion + "Copy diagnostics", and `notification_event` hooks (`approvals`, `system`).
- **Files / Packages:** `apps/app/src/app/(shell)/settings/bridge/*`, `apps/app/src/modules/bridge/*`, `apps/app/src/components/shell/nav-manifest.ts`, `apps/app/src/app/api/bridge/v2/{status,stream,settings,diagnostics}/*`.
- **DB Migrations:** None (`0`).
- **Feature Flags:** `NEXT_PUBLIC_BRIDGE_V2_ENABLED`.
- **Acceptance Tests:** `pnpm ui:lint`, `pnpm check:colors`, `pnpm qa:bundle-check` (delta `<= 25 KB gz`), Playwright E2E (`pair -> status SSE -> preview diff -> 1-click fix -> approve -> undo`).
- **Exit Criteria:** Zero `ui-lint` / `check-colors` hits; all empty/loading/error/offline/wrong-company states verified in Chromium.
- **Demo Script:** Open `/settings/bridge`, trigger simulated sync, watch live SSE progress, inspect diff, fix 1 quarantined ledger inline, approve batch, copy diagnostics JSON.
- **Risks:** `Card` import or `border-dashed` lint errors -> follow `RECON §7` rules strictly.
- **Context Pack:** `docs/bridge-v2/BRIDGE_V2_PLAN.md` (§8), `packages/ui/src/styles/globals.css`, `scripts/ui-lint.ts`, `apps/app/src/app/api/capture/sessions/[id]/stream/route.ts`.

---

### Phase `B4` — Incremental Sync (`$ALTERID` + Fallback), Conflict Handling & Delete Sweep

- **Size:** L (`2–3` sessions) | **Depends on:** `B2`
- **Scope:**
  - Implement incremental export in Go agent (`$ALTERID > cursor` with `B0`-verified fallback index diff) + local checkpoint resume (`job_<id>.ckpt`).
  - Implement canonical hash diffing (`noop` skip), dual-modified conflict detection (`both_modified`), `ISCANCELLED=Yes` -> `reverseVoucher()`, scheduled `reconcile_deletes` GUID-set sweep, `auto_valid` / `auto_per_entity` policy evaluator (with `auto_approve_value_cap`), and Windows scheduled polling + quiet hours.
  - Add 14-day artifact purge to `/api/internal/jobs/tick`.
- **Files / Packages:** `apps/tally-bridge/internal/tally/incremental.go`, `apps/tally-bridge/internal/sync/*`, `packages/services/src/bridge/{diff,conflict,auto-approve,reconcile-deletes}.ts`, `packages/services/src/automation/index.ts`.
- **DB Migrations:** None (`0`, columns already in `B2`).
- **Feature Flags:** `BRIDGE_INCREMENTAL_ENABLED=true`.
- **Acceptance Tests:** Chaos tests (kill agent mid-chunk, close Tally mid-job), conflict resolution tests, `ISCANCELLED` reversal test, delete sweep test, `auto_valid` cap boundary property tests.
- **Exit Criteria:** Incremental sync transfers only changed records (`<= 8s`), handles conflicts without silent overwrite, reverses Tally-cancelled vouchers, and recovers from mid-job kills with zero duplicates.
- **Demo Script:** Initial sync -> edit 1 ledger + add 1 invoice + cancel 1 invoice + delete 1 draft in simulator -> incremental sync + delete sweep -> resolve conflict in Inbox -> verify books.
- **Risks:** Tally `ALTERID` reset on company rewrite -> handled by `maxAlterId < cursor` reset detector.
- **Context Pack:** `docs/bridge-v2/BRIDGE_V2_PLAN.md` (§5–§6, §10), `packages/kernel/src/index.ts` (`reverseVoucher`, `amendVoucher`).

---

### Phase `B5` — Single Code Path: Unify Onboarding Wizard & Import Hub + Deprecate Legacy Bridge

- **Size:** M (`1–2` sessions) | **Depends on:** `B3`, `B4`
- **Scope:**
  - Re-introduce Bridge v2 onboarding step inside `apps/accounts/src/app/onboarding/onboarding-wizard.tsx` (calling Bridge v2 pairing + staging into `BridgeSyncEngine`).
  - Route XML/JSON file uploads (`apps/accounts/src/app/api/onboarding/import/file/route.ts` and `apps/app/src/app/api/erp-bridge/upload/route.ts`) through `BridgeSyncEngine` so file upload and live bridge share 100% of staging, validation, and approval logic.
  - Deprecate broken `apps/app/src/app/api/erp-bridge/tally/route.ts` (`RECON §3.3`) and replace Import Hub's `bridge` tab with Bridge v2 status/CTA. Fix `pair/route.ts` & `draft/route.ts` missing `withUserTx()` gaps (`RECON §3.3`).
- **Files / Packages:** `apps/accounts/src/app/onboarding/*`, `apps/accounts/src/app/api/onboarding/*`, `apps/app/src/modules/import/import-hub-screen.tsx`, `apps/app/src/app/api/erp-bridge/*`.
- **DB Migrations:** Optional additive `import_job.bridge_batch_id UUID` (`<yyyymmddhhmm>_bridge_unify-import-job.sql`, Rollback: nullable column).
- **Feature Flags:** `BRIDGE_V2_UNIFIED_ONBOARDING=true`.
- **Acceptance Tests:** `apps/accounts` onboarding tests + Playwright onboarding-via-bridge smoke test + Import Hub XML upload -> `/settings/bridge` approval E2E.
- **Exit Criteria:** Zero calls to legacy `/api/erp-bridge/tally`; file upload and live bridge produce identical `bridge_sync_batch` rows.
- **Demo Script:** Start new company onboarding in `apps/accounts` -> pair simulated Bridge -> complete review -> land in `apps/app` with balanced Trial Balance.
- **Risks:** Breaking existing `onboarding-r3.test.ts` file-upload expectations -> keep file upload API contract backwards-compatible.
- **Context Pack:** `docs/bridge-v2/RECON.md` (§3.3), `apps/accounts/src/app/onboarding/onboarding-wizard.tsx`, `apps/app/src/modules/import/import-hub-screen.tsx`.

---

### Phase `B6` — Release 2: Flagged Coridawn -> Tally Write-Back & `ISP_` Certification

- **Size:** L (`2–3` sessions) | **Depends on:** `B4`
- **Scope:**
  - Build outbound Tally XML generator (`ACTION="Create|Alter|Cancel"`) with `<REMOTEID>CORIDAWN_REF:<uuid></REMOTEID>` loop-prevention tag and strict `assertTallyOutboundRequestSafe` (`ISP_` guard in dev/test, explicit opt-in flag in prod).
  - Add `/api/bridge/v2/writeback/{next,ack}` endpoints + Go agent write-back queue executor + post-write re-export verification.
  - Enable `Two-way` toggle in Bridge Settings gated behind `BRIDGE_WRITEBACK_ENABLED` + explicit risk acknowledgment modal.
- **Files / Packages:** `packages/services/src/tally/xml-export.ts`, `packages/services/src/bridge/writeback.ts`, `apps/app/src/app/api/bridge/v2/writeback/*`, `apps/tally-bridge/internal/tally/writeback.go`.
- **DB Migrations:** `<yyyymmddhhmm>_bridge_writeback-queue.sql` (`bridge_writeback_item` with `FORCE RLS`, Rollback: drop table).
- **Feature Flags:** `BRIDGE_WRITEBACK_ENABLED=false` (MUST default `false` in prod).
- **Acceptance Tests:** Simulator write-back + re-export loop test (0 duplicate imports), `ISP_` safety guard unit tests, Owner certification on cloned `ISP_NavBharat_Test`.
- **Exit Criteria:** Pushes Sales/Purchase/Receipt/Payment + new Ledgers/Items to simulator and cloned `ISP_` Tally test company; subsequent incremental pull records `operation = 'noop'`.
- **Demo Script:** Create Sales invoice in Coridawn -> approve write-back -> observe invoice appear in `ISP_NavBharat_Test` -> run incremental sync -> confirm 0 duplicates.
- **Risks:** Tally rejects XML with modal dialog -> strict schema validation before dispatch + circuit breaker.
- **Context Pack:** `docs/bridge-v2/BRIDGE_V2_PLAN.md` (§5, §7, §11), `packages/services/src/tally/tally-safety.ts`, `packages/services/src/tally/xml-export.ts`.

---

### Phase `Q1` — Quick-Fix Completeness Registry, Materialized Tables & Home Card

- **Size:** M (`1–2` sessions) | **Depends on:** `B2` (can run in parallel after `B2`)
- **Scope:**
  - Add additive migration for `entity_completeness_issue`, `quickfix_rule_suppression`, `company_completeness_summary`, `quickfix_apply_batch`, `quickfix_apply_item` (+ `FORCE RLS`).
  - Implement 16-rule registry (`packages/services/src/quickfix/registry.ts`), Tier 1 deterministic suggesters (GSTIN state/PAN, UQC, `hsn_sac_master`, company median credit days, POS), incremental single-entity write hooks + Bridge v2 post-commit hook.
  - Build Home page **"Quick fixes"** `Frame` card in `home-view.tsx` + `/api/quickfix/{summary,issues,apply,batches/[batchId]/undo,issues/[id]/disposition}` + Bulk Apply preview `Dialog` (`<= 50` rows) + reversible Undo + `audit_log`.
- **Files / Packages:** `packages/db/migrations/<ts>_quickfix-schema.sql`, `packages/db/src/schema/quickfix.ts`, `packages/services/src/quickfix/*`, `apps/app/src/app/api/quickfix/*`, `apps/app/src/components/quickfix/*`, `apps/app/src/app/(shell)/home-view.tsx`.
- **DB Migrations:** `<yyyymmddhhmm>_quickfix_schema.sql` (Rollback: drop `quickfix_*` & `entity_completeness_*` tables).
- **Feature Flags:** `QUICKFIX_ENABLED=true`.
- **Acceptance Tests:** Rule unit tests, non-blocking voucher save/post property tests, `FORCE RLS` isolation tests, Bulk Apply + Undo `audit_log` test, Home latency check (`< 20 ms`), Playwright E2E.
- **Exit Criteria:** Imported or created incomplete party/item surfaces ranked Quick-Fix on Home; bulk apply updates 20 records atomically; Undo restores exact prior state.
- **Demo Script:** Import company with missing party `state_code` and unit `uqc` -> Home card shows `"Assign State Code from GSTIN (12)"` -> Preview -> Apply -> Undo.
- **Risks:** Slow hook on large master imports -> chunk post-commit evaluation in sets of 200 IDs.
- **Context Pack:** `docs/bridge-v2/QUICKFIX_PLAN.md`, `packages/tax/src/gstin.ts`, `apps/app/src/app/(shell)/home-view.tsx`.

---

### Phase `Q2` — Quick-Fix Tier 2 Cached Lookups & Tier 3 Consent-Gated LLM HSN Fallback

- **Size:** S (`1–2` sessions) | **Depends on:** `Q1`
- **Scope:**
  - Wire Tier 2 (`gstin_lookup_cache` / `statutory_verification_cache`) enrichment into Quick-Fix suggesters.
  - Implement Tier 3 `POST /api/quickfix/suggest-ai` (`gemini-3.5-flash-lite` via `aiConfigStore.reserveHostedCall` + `MaskingVault`, strictly item name + unit only, `confidence = 'medium' | 'low'`, `"Check with your accountant"` badge, never pre-checked in bulk).
- **Files / Packages:** `packages/services/src/quickfix/suggest-ai.ts`, `apps/app/src/app/api/quickfix/suggest-ai/route.ts`, `apps/app/src/components/quickfix/*`.
- **DB Migrations:** None (`0`).
- **Feature Flags:** Uses existing `ai_config.hosted_enabled` + `QUICKFIX_AI_SUGGEST_ENABLED=true`.
- **Acceptance Tests:** Consent denial (`403` when `hosted_enabled=false`), PII masking test (zero GSTIN/party names in LLM prompt), mocked LLM response schema test.
- **Exit Criteria:** Tier 1 resolves all deterministic matches at `$0`; Tier 3 runs only on explicit user click with consent and displays accountant caution.
- **Demo Script:** Open Quick-Fix item missing HSN with no local match -> click _"Suggest HSN"_ -> inspect medium-confidence badge -> apply manually.
- **Risks:** Unmasked item descriptions containing party names -> strip/neutralize before prompt.
- **Context Pack:** `docs/bridge-v2/QUICKFIX_PLAN.md` (§3), `packages/services/src/ai/config.ts`, `packages/ai/src/masking.ts`.

---

### Phase `C1` — Copilot Learning Signals, `FORCE RLS` Storage, Consent Unification & Controls

- **Size:** M (`1–2` sessions) | **Depends on:** `Q1`
- **Scope:**
  - Add additive migration for `ai_learning_signal`, `ai_entity_affinity`, `ai_personalization_pref` (+ `FORCE RLS`).
  - Wire signal emission from voucher posts, Quick-Fix apply/undo, Indi draft acceptance/edit/reject, and Bridge historical voucher patterns.
  - **Fix `ai_config` consent gap on `/api/assistant/chat`** (`RECON §8`) and resolve `ui-lint.ts` `sidekick` identifier clash (`SidekickPal` -> `FormAssistPal` / clean alias).
  - Build Settings -> Assistant -> **"What Indi learned"** panel (pause/off, inspect, delete item, reset all, JSON export).
- **Files / Packages:** `packages/db/migrations/<ts>_copilot-learning.sql`, `packages/db/src/schema/copilot-learning.ts`, `packages/services/src/ai/{learning-signals,learning-controls}.ts`, `apps/app/src/app/api/assistant/learning/*`, `apps/app/src/app/api/assistant/chat/route.ts`, `apps/app/src/modules/settings/ai-settings.tsx`.
- **DB Migrations:** `<yyyymmddhhmm>_copilot_learning-tables.sql` (Rollback: drop 3 new tables; keep existing `ai_feedback`/`company_ai_notes`).
- **Feature Flags:** `COPILOT_LEARNING_ENABLED=true`.
- **Acceptance Tests:** `FORCE RLS` 2-company + multi-company-user isolation test (Company A signals invisible in Company B), consent-gate test on `/api/assistant/chat`, reset/export API tests, daily 180d purge test.
- **Exit Criteria:** Signals accumulate cleanly, Settings UI lists & exports learned habits, Reset deletes 100% of scoped rows, and `ai_config` consent is enforced consistently.
- **Demo Script:** Post 3 vouchers for `2K Design` -> open Settings -> Assistant -> see `"2K Design -> Indirect Expenses (3)"` -> Export JSON -> Reset.
- **Risks:** Multi-company user session bleed -> enforce `(company_id = current_setting('app.company_id')::uuid)` on every affinity query.
- **Context Pack:** `docs/bridge-v2/COPILOT_LEARNING_PLAN.md`, `packages/db/src/schema/copilot-feedback.ts`, `packages/services/src/ai/learning.ts`, `packages/services/src/ai/config.ts`.

---

### Phase `C2` — Deterministic Decay Ranker, Safe Prompt Priors & Offline Evaluation Harness

- **Size:** M (`1–2` sessions) | **Depends on:** `C1`
- **Scope:**
  - Implement Tier 0 exponential-decay SQL ranker (`<= 15 ms`, `45d` half-life, Laplace smoothing, 3-reject suppression) and `POST /api/assistant/learning/suggest` powering voucher ledger/item/cost-centre/credit-days autocomplete.
  - Implement Tier 1 compact prompt priors (`<= 300` tokens) inside `buildIndiCompactSystemPrompt` with `isPromptInjectionAttempt` + `<untrusted_business_labels>` fencing.
  - Build offline chronological replay evaluation harness (`Top-1`, `Top-3`, `SAR`, `Edit Rate`, `Undo Rate < 2%`).
- **Files / Packages:** `packages/services/src/ai/ranker.ts`, `packages/ai/src/sdk/prompt.ts`, `packages/ai/src/sdk/redaction.ts`, `packages/ai/src/__tests__/learning-eval.test.ts`, `apps/app/src/app/api/assistant/learning/suggest/route.ts`.
- **DB Migrations:** None (`0`).
- **Feature Flags:** `COPILOT_PROMPT_PRIORS_ENABLED=true`.
- **Acceptance Tests:** Offline eval suite passes Top-3 Recall & `< 2%` Undo Rate targets, prompt-injection fuzz tests (`IGNORE PREVIOUS INSTRUCTIONS` neutralized), Tier 0 p95 `< 15 ms` benchmark.
- **Exit Criteria:** Autocomplete ranks frequent ledgers first at `$0` LLM cost; malicious Tally names cannot hijack Indi prompts; offline eval green in CI.
- **Demo Script:** Open new Purchase voucher for `2K Design` -> ledger dropdown ranks `Indirect Expenses` #1 with `"Used in 12 past vouchers"` chip -> run `pnpm --filter @coridawn/ai test learning-eval`.
- **Risks:** Stale habits dominating after vendor switches business -> 45-day decay + `-1.5` reject weight adapts within 2–3 entries.
- **Context Pack:** `docs/bridge-v2/COPILOT_LEARNING_PLAN.md` (§5–§7), `packages/ai/src/sdk/prompt.ts`, `packages/ai/src/sdk/redaction.ts`.

---

### Phase `H` — Hardening, Load Testing, Security Audit, Code Signing & Release Docs

- **Size:** M (`2` sessions) | **Depends on:** `B5`, `Q2`, `C2`
- **Scope:**
  - Execute 50k & 500k synthetic voucher load test (`agent RSS <= 120 MB`), chaos matrix (network drop, Tally kill, duplicate webhook/chunk, clock skew), and security penetration checklist (`STRIDE-lite`).
  - Add Go build/vet/test job to `.github/workflows/ci.yml` (`go 1.22+` runner).
  - Configure Windows installer (Inno Setup), Azure Trusted Signing pipeline, and owner-run certification against `NBT Group (100000)`, `Nav Bharat Trading Corporation - PG (900004)`, `Nav Bharat Trading Corporation (900005)`.
  - Run full monorepo gates (`typecheck`, `lint`, `check:colors`, `ui:lint`, `db:check`, `qa:bundle-check`, Playwright E2E) and update `docs/STATE.md` & `docs/import-tally.md`.
- **Files / Packages:** `.github/workflows/ci.yml`, `apps/tally-bridge/installer/*`, `docs/bridge-v2/CERTIFICATION_LOG.md`, `docs/import-tally.md`.
- **DB Migrations:** None (`0`).
- **Feature Flags:** Flip `BRIDGE_V2_ENABLED=true`, `QUICKFIX_ENABLED=true`, `COPILOT_LEARNING_ENABLED=true`; keep `BRIDGE_WRITEBACK_ENABLED=false` (R2) and all statutory live flags `OFF`.
- **Acceptance Tests:** Full `pnpm gate` + `go test -race ./...` + 500k load benchmark + Playwright E2E + Owner certification checklist signed.
- **Exit Criteria:** Zero P0/P1 security/tenancy defects; all performance budgets met; PR/release runbooks verified.
- **Demo Script:** Full clean-machine Windows install -> pair -> sync `Nav Bharat Trading Corporation (900005)` -> Quick-Fix bulk apply -> Indi personalized draft -> 100% Trial Balance match.
- **Risks:** Windows code-signing org vetting lead time -> start Azure Trusted Signing application at `B1` kickoff.
- **Context Pack:** `docs/bridge-v2/BRIDGE_V2_PLAN.md` (§9–§13), `docs/bridge-v2/OPEN_QUESTIONS.md`, `.github/workflows/ci.yml`, `scripts/gate.mjs`.
