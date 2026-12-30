# Bridge v2 — Pre-GA Production Certification & Manual UAT Checklist

**Staging Branch:** `release/bridge-v2` -> `main` (DO NOT MERGE until all owner sign-off boxes below pass)  
**Environment Flags (Production Defaults):**

- `BRIDGE_V2_ENABLED` = `"true"` (staged rollout opt-in per tenant)
- `BRIDGE_V2_UNIFIED_ONBOARDING` = `"true"`
- `BRIDGE_ENTITLEMENTS_ENABLED` = `"false"` (`OQ-07`: gating off until paid plans launch)
- `BRIDGE_WRITEBACK_ENABLED` = `"false"` (`OQ-01` / B6: MUST remain `false` in production by default)
- `PROD_ENABLED`, `EINVOICE_LIVE`, `EWAYBILL_LIVE`, `GST_FILING_LIVE` = `"false"` (unchanged)

---

## 1. Additive Database Migrations (Owner Runs Against Production Before Deploy)

Verify `FORCE ROW LEVEL SECURITY` and `GRANT ... TO app` are applied seamlessly via `pnpm db:migrate:lanes`:

1. `packages/db/migrations/202612011400_bridge_devices-and-pairing.sql` (`bridge_device`, `bridge_pair_session`, `bridge_company_binding`, `bridge_request_nonce`, `bridge_event_log`)
2. `packages/db/migrations/202612011500_bridge_sync-engine.sql` (`bridge_company_settings`, `bridge_sync_job`, `bridge_sync_batch`, `bridge_sync_item`, `bridge_entity_map`, `bridge_sync_artifact`)
3. `packages/db/migrations/202612011600_bridge_writeback-queue.sql` (`bridge_writeback_item`)

_Rollback plan:_ All three migrations are purely additive (`CREATE TABLE IF NOT EXISTS`). Rollback drops only the `bridge_*` tables in reverse dependency order (`bridge_writeback_item`, `bridge_sync_artifact`, `bridge_entity_map`, `bridge_sync_item`, `bridge_sync_batch`, `bridge_sync_job`, `bridge_company_settings`, `bridge_event_log`, `bridge_request_nonce`, `bridge_company_binding`, `bridge_pair_session`, `bridge_device`).

---

## 2. Legal, Privacy & Windows Code-Signing Pre-GA Sign-Off (`OQ-02`, `OQ-04`)

- [ ] **DPDP Act 2023 Compliance (`OQ-04`):**
  - Confirm explicit user consent copy on `/settings/bridge` and `/onboarding` explains that only accounting records scoped to the selected company are transmitted over HTTPS and raw XML payloads are purged immediately after commit (`bridge_sync_artifact` deleted on approval; orphaned chunks purged at 14 days).
  - Verify Data Protection contact & 72-hour breach notification escalation SOP (device revocation via `DELETE /api/bridge/v2/devices/[id]` + keypair rotation runbook) is documented in operations runbook.
- [ ] **Tally Solutions Terms of Service Legal Review (`OQ-04`):**
  - Confirm legal counsel review of local XML Server (`localhost:9000` TDL Collection / DayBook export & flagged XML import) usage under current TallyPrime Software License Agreement before GA marketing.
- [ ] **Code Signing & Windows Defender Check (`OQ-02`):**
  - Azure Artifact Signing (Trusted Signing) Public Trust currently does not onboard India-registered entities (`docs/bridge-v2/B0_RESULTS.md`). Re-verify Azure India eligibility or procure an alternate OV/EV Authenticode certificate prior to wide GA.
  - Run the compiled unsigned private-beta `tally-bridge.exe` on a clean Windows 11 VM with Windows Defender enabled; confirm SmartScreen "More info -> Run anyway" flow works and check whether Windows Defender false-positives require a Microsoft Security Intelligence submission.

---

## 3. Functional & Safety UAT (Run by Owner Before Merging to `main`)

See [`docs/bridge-v2/LOCAL_UAT.md`](./LOCAL_UAT.md) for non-developer step-by-step PowerShell setup (`--dev` local server) and [`docs/bridge-v2/DEPLOY_RUNBOOK.md`](./DEPLOY_RUNBOOK.md) for production rollout.

- [ ] **R1 Read-Only Sync (Real/Local TallyPrime 3.x–6.x via Desktop Connector GUI):**
  - Build pure-Go (`CGO_ENABLED=0 go build -o tally-bridge.exe .` inside `apps/tally-bridge`) and launch `.\tally-bridge.exe --dev` (or double-click `tally-bridge.exe` in production targeting `https://app.coridawn.com`).
  - Confirm standalone Edge App Mode window opens (`127.0.0.1` random port + per-launch session token), shows TallyPrime status, and hides Server URL unless launched with `--dev`.
  - Pair a Windows workstation via `/settings/bridge` 8-char Crockford code (`XXXX-XXXX`); confirm private key is DPAPI-encrypted under `%LOCALAPPDATA%\Coridawn\TallyBridge\keys\*.dpapi` (zero plaintext keys in `state.json`).
  - Confirm idle agent polls `/api/bridge/v2/jobs/next` at >= 60s intervals (within Hobby invocation budget).
  - Trigger **Sync now** (from Desktop GUI or Web Console) -> inspect staged batch in Approval Inbox -> verify 14 validation rules catch any missing GSTIN/parent group/date issues, resolve with 1-click fix, approve batch, inspect Trial Balance, and test atomic **Undo** (`reversed` voucher + restored `account_balance`).
- [ ] **OQ-05 & OQ-06 Safeguards:**
  - Verify new workspaces default to `approval_mode = 'manual'` and opt-in `auto_valid` respects `₹10,00,000` (`1000000.00`) voucher cap.
  - Verify an unbalanced Opening Trial Balance blocks auto-approval (`OPENING_BALANCE_DIFFERENCE`) and requires explicit Suspense posting (`no silent plugging`).
- [ ] **R2 Write-Back (`ISP_` Cloned Sandbox Only — NEVER Real Client Books):**
  - Set `BRIDGE_WRITEBACK_ENABLED="true"` ONLY in staging/local env.
  - Load ONLY a cloned test company prefixed `ISP_` (e.g., `ISP_NavBharat_Test`). Verify attempts targeting non-`ISP_` companies are blocked by both TS and Go safety guards (`0` requests sent).
  - Enable Two-Way Write-Back via risk-acknowledgment modal in `/settings/bridge`, push one synthetic Sales invoice (`Create`), confirm it appears with `REMOTEID="CORIDAWN_REF:<uuid>"`, then run incremental pull and confirm `noop` (0 duplicates).
- [ ] **B5 Unification & Legacy Deprecation:**
  - Confirm `POST /api/erp-bridge/tally` returns `410 Gone` (`BRIDGE_V1_DEPRECATED`).
  - Confirm Import Hub -> Live Bridge tab routes cleanly to `/settings/bridge`, and XML upload creates an identical `bridge_sync_batch`.

---

## 4. Owner Merge Command (Run Only After All Boxes Above Are Checked)

```bash
gh pr merge release/bridge-v2 --merge
```
