# Bridge v2 — Execution State (`docs/bridge-v2/STATE.md`)

**Last Updated:** 2026-12-01 19:09 IST
**CURRENT_PHASE:** `B0b`
**COMPLETED_PHASES:** Planning (`RECON.md`, `BRIDGE_V2_PLAN.md`, `QUICKFIX_PLAN.md`, `COPILOT_LEARNING_PLAN.md`, `ROADMAP.md`, `OPEN_QUESTIONS.md`), Setup (`release/bridge-v2`), `B0a` (`fix/import-kernel-b0a` merged to `release/bridge-v2` via PR #4; standalone PR #5 opened to `main`)
**ACTIVE_BRANCH:** `release/bridge-v2` -> branching `feat/bridge-b0b`

---

## DECISIONS (Locked by Owner — Do Not Re-Ask)
- **OQ-01:** YES — R1 (Tally -> Coridawn read-only sync) first; B6 (flagged write-back) immediately after B5.
- **OQ-02:** No code-signing spend yet. Research/document Azure Trusted Signing eligibility for an India-based org in `docs/bridge-v2/B0_RESULTS.md`. Private beta ships unsigned with a "More info -> Run anyway" guide and clean-Windows Defender false-positive checklist item.
- **OQ-03:** YES — Live agent targets TallyPrime 3.x–6.x (Silver/Gold/Server) only; Tally.ERP 9 uses manual XML file upload.
- **OQ-04:** YES — Add DPDP Act 2023 compliance item (consent notice, breach notification process) and Tally terms legal review item to pre-GA checklist (`UAT_CHECKLIST.md`).
- **OQ-05:** YES — Manual approval by default; `₹10,00,000` (`1000000.00`) cap as starting value for opt-in `auto_valid`.
- **OQ-06:** YES, strongly — No silent plugging of opening balance differences (enforced in B2; B0a kept `autoBalanceOpening` untouched).
- **OQ-07:** YES, as feature flags — Implement entitlements behind flags; keep gating off until paid plans launch.
- **OQ-08:** YES — Unify `ai_config.hosted_enabled` owner consent check on `/api/assistant/chat` (tracked for Copilot phase C1).
- **OQ-09:** YES, subject to strict real-client-data safety rules (read-only port 9000 XML queries only; zero raw client data in Git/logs/DB; CI GSTIN/PAN privacy gate; B6 write-back tests strictly against Go simulator).
- **Tightening — Raw XML storage:** Purge raw XML import artifacts immediately after successful commit (not 14-day retention) and enforce a configurable initial import size cap to protect Postgres/Supabase storage limits.
- **Tightening — Polling budget:** Default idle polling interval to **60 seconds** (not 30s). B1 includes an automated acceptance test asserting invocations-per-device-per-day stays within Hobby/free-tier budget.

---

## HANDOFF LOG
- **Setup (`release/bridge-v2`):** Created `release/bridge-v2` (`300dfdd3`) off `main` with all 7 planning docs. Started `hisab_qa` Postgres (`localhost:54845`), applied 20 Drizzle + 73 lane migrations + HSN/state seeds.
- **Phase `B0a` (`35dff623`, PR #4 merged into `release/bridge-v2`; standalone PR #5 `3ece8082` open against `main`):**
  - **Files:** `packages/kernel/src/migration/types.ts`, `packages/kernel/src/migration/commit.ts`, `packages/kernel/src/__tests__/b0a-migration-bugs.test.ts`
  - **Fixes:**
    1. Added `"NEGATIVE_OPENING_STOCK"` to `ReasonCode` and `REASON_MESSAGES` (`types.ts:106,135-136`).
    2. Fixed `account_opening_bill.balance_type` to use Tally debit-negative convention (`billAmount.isNegative() ? "Dr" : "Cr"` in `commit.ts:949`).
    3. Fixed `totalQuarantined` in `runImport` to add cumulative DB `voucherCounts.quarantined` (`commit.ts:2412`).
    4. Excluded `is_optional`, `is_post_dated`, and `voucher_type <> 'memorandum'` from `reconcile` per-ledger movement (`commit.ts:1950-1956`) and added `"memorandum"` mapping to `normaliseVoucherType` (`commit.ts:84`).
  - **Gates:** `pnpm typecheck` (15/15 PASS), `pnpm lint` (14/14 PASS, 0 errors), `check-colors` (0 violations), `@indisoftpro/kernel` test suite (12/12 files, **71/71 tests PASS**).

## BLOCKED
- None.

## NEXT_PHASE
- **`B0b` (`feat/bridge-b0b` -> `release/bridge-v2`):**
  1. Build Go Tally simulator (`apps/tally-bridge/internal/simulator/`) with 100% synthetic/scrubbed fixtures + fault injection.
  2. Fix the 4 Go bugs (`PollSelected` HTTP status check, `TaxUnit` `<GSTIN>` fallback, `cmd/dump` adaptive split, `runtime.GOOS`).
  3. Add CI GSTIN/PAN/real-company privacy scrubber check (`scripts/check-privacy.mjs` + `.github/workflows/ci.yml`) and Go CI job (`< 3 min`).
  4. Run read-only live protocol verification on `127.0.0.1:9000` (`ASM-01`, `ASM-02`, `ASM-03`, `ASM-05`, `ASM-06`), research Azure Trusted Signing India eligibility (`OQ-02`), and write `docs/bridge-v2/B0_RESULTS.md` (zero real company data in logs/docs/code).
