# Bridge v2 — Execution State (`docs/bridge-v2/STATE.md`)

**Last Updated:** 2026-12-01 18:50 IST
**CURRENT_PHASE:** Setup -> `B0a`
**COMPLETED_PHASES:** Planning (`RECON.md`, `BRIDGE_V2_PLAN.md`, `QUICKFIX_PLAN.md`, `COPILOT_LEARNING_PLAN.md`, `ROADMAP.md`, `OPEN_QUESTIONS.md`)
**ACTIVE_BRANCH:** `release/bridge-v2`

---

## DECISIONS (Locked by Owner — Do Not Re-Ask)
- **OQ-01:** YES — R1 (Tally -> Coridawn read-only sync) first; B6 (flagged write-back) immediately after B5.
- **OQ-02:** No code-signing spend yet. Research/document Azure Trusted Signing eligibility for an India-based org in `docs/bridge-v2/B0_RESULTS.md`. Private beta ships unsigned with a "More info -> Run anyway" guide and clean-Windows Defender false-positive checklist item.
- **OQ-03:** YES — Live agent targets TallyPrime 3.x–6.x (Silver/Gold/Server) only; Tally.ERP 9 uses manual XML file upload.
- **OQ-04:** YES — Add DPDP Act 2023 compliance item (consent notice, breach notification process) and Tally terms legal review item to pre-GA checklist (`UAT_CHECKLIST.md`).
- **OQ-05:** YES — Manual approval by default; `₹10,00,000` (`1000000.00`) cap as starting value for opt-in `auto_valid`.
- **OQ-06:** YES, strongly — No silent plugging of opening balance differences (enforced in B2; B0a keeps existing `autoBalanceOpening` flag untouched per scope).
- **OQ-07:** YES, as feature flags — Implement entitlements behind flags; keep gating off until paid plans launch.
- **OQ-08:** YES — Unify `ai_config.hosted_enabled` owner consent check on `/api/assistant/chat` (tracked for Copilot phase C1).
- **OQ-09:** YES, subject to strict real-client-data safety rules (read-only port 9000 XML queries only; zero raw client data in Git/logs/DB; CI GSTIN/PAN privacy gate; B6 write-back tests strictly against Go simulator).
- **Tightening — Raw XML storage:** Purge raw XML import artifacts immediately after successful commit (not 14-day retention) and enforce a configurable initial import size cap to protect Postgres/Supabase storage limits.
- **Tightening — Polling budget:** Default idle polling interval to **60 seconds** (not 30s). B1 includes an automated acceptance test asserting invocations-per-device-per-day stays within Hobby/free-tier budget.

---

## HANDOFF LOG
- **Planning Docs:** Committed on `release/bridge-v2` off `main` (`docs/bridge-v2/{STATE,RECON,BRIDGE_V2_PLAN,QUICKFIX_PLAN,COPILOT_LEARNING_PLAN,ROADMAP,OPEN_QUESTIONS}.md`).

## BLOCKED
- None.

## NEXT_PHASE
- **`B0a` (`fix/import-kernel-b0a` -> `release/bridge-v2`):** Fix the 4 `packages/kernel/src/migration` bugs with TDD failing tests first (`NEGATIVE_OPENING_STOCK` in `ReasonCode`, `account_opening_bill` Dr/Cr sign inversion, stale `totalQuarantined`, `reconcile` filter mismatch). Also open a standalone cherry-picked PR targeting `main` for B0a (do NOT merge to `main`).
