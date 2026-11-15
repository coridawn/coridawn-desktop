# Tally Prime / Tally.ERP 9 Bridge — Manual Verification Checklist

Status: **NEEDS-HUMAN-VERIFY** (Mock HTTP tests pass in CI; real Tally Prime Desktop XML listener verification requires a Windows host running Tally Prime).

## Pre-flight Safety Rules

1. **Test on an isolated sandbox company only**: create a dummy company in Tally Prime named **`ISP_SANDBOX_<name>`** (do NOT load real customer books).
2. Read-only exports (`<TALLYREQUEST>Export</TALLYREQUEST>`) work against any company selected in the UI.
3. Any future outbound XML write (`Import` / `Create` / `Alter` / `Delete`) is blocked by `assertTallyOutboundRequestSafe()` unless the target company name starts with **`ISP_`**.

## Enabling Tally Prime XML Server

1. Open Tally Prime -> **F1 (Help)** -> **Settings** -> **Connectivity** -> **Client/Server configuration**.
2. Set **TallyPrime acts as**: `Both` (or `Server`), **Port**: `9000`.
3. Restart Tally Prime and open your `ISP_SANDBOX_*` company.

## Manual Verification Steps

1. Start IndiSoftPro (`pnpm --filter @indisoftpro/app start`) and open `/onboarding`.
2. Choose **Import from Tally, TallyPrime, or BUSY**.
3. Keep Host = `127.0.0.1` and Port = `9000`, then click **Test Connection**.
   - **Expected**: Connected pill turns green (`TallyPrime`), latency in ms shown, `ISP_SANDBOX_*` appears in company dropdown.
4. Click **Run Sequential Sync**.
   - **Expected**: Phases 1–4 complete in order (Groups -> Ledgers -> Units/Items -> Day Book); reconciliation summary shows counts and Opening Trial Balance diff.
5. Verify **Control Character & Retry Behaviour**:
   - Enter an illegal XML byte (`\x07`) in a Tally narration and confirm import succeeds without XML parser crash.
   - Close Tally Prime and trigger sync 3 times -> verify fast-fail circuit breaker message appears on the 4th attempt instead of hanging.
6. Record result date, Tally Prime build number, and operator initials in `docs/v7/PROGRESS.md`.
