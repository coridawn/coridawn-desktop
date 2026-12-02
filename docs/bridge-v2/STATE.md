# Bridge v2 — Execution State (`docs/bridge-v2/STATE.md`)

**Last Updated:** 2026-12-02 11:39 IST
**CURRENT_PHASE:** `READY_FOR_MANUAL_UAT`
**COMPLETED_PHASES:** Planning, Setup (`release/bridge-v2`), `B0a` (PR #4 merged; standalone PR #5 open), `B0b` (PR #6 merged), `B1` (PR #7 merged), `B2` (PR #9 merged), `B3` (PR #11 merged), `B4` (PR #14 merged), `B5` (PR #15 merged), `B6` (PR #16 merged)
**ACTIVE_BRANCH:** `release/bridge-v2` (PR -> `main` pending Manual UAT)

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
- **Phase `B0b` (`665f889d`, PR #6 merged into `release/bridge-v2`):**
  - **Files:** `apps/tally-bridge/internal/simulator/{fixtures,simulator,simulator_test}.go`, `apps/tally-bridge/{main,main_test}.go`, `apps/tally-bridge/cmd/dump/{main,main_test}.go`, `apps/tally-bridge/internal/bridge/{client,client_test}.go`, `apps/tally-bridge/internal/tally/{client,client_test,export_test}.go`, `scripts/check-privacy.mjs`, `packages/config/__tests__/check-privacy.test.mjs`, `package.json`, `.github/workflows/ci.yml`, `docs/bridge-v2/B0_RESULTS.md`.
  - **Key Contracts & Probe Findings:**
    - `simulator.NewServer()` (`internal/simulator/simulator.go`) serves synthetic Tally companies (`Synthetic Alpha Mfg Pvt Ltd`, `Synthetic Beta Services`), all 11 master types, stateful `Create`/`Alter`/`Cancel` (`REMOTEID` preservation + monotonic `ALTERID`), XML-entity-escaped `$ALTERID &gt; N` matching real TallyPrime (ignoring `<![CDATA[...]]>`), and fault toggles (`Closed`, `DropAfterRequests`, `LargeMultiDayBytes`, `UTF16LE`, `IncludeCMPINFONoise`, `IgnoreAlterIDFilter`).
    - Read-only live probe (`127.0.0.1:9000`): CDATA `$ALTERID > N` refuted on TallyPrime; XML-entity-escaped `$ALTERID &gt; N` verified on Masters (`750` Ledgers, `560` StockItems); active company had `0` vouchers -> **B4 locks Index-Diff incremental strategy** as primary. `Profit & Loss A/c` `&#4; Primary` (`len=12`) verified for B2.
    - `OQ-02`: Azure Artifact Signing Public Trust does not currently support India-registered entities; private beta ships unsigned with SmartScreen instructions & UAT clean-Windows Defender check.
  - **Gates:** `pnpm check:privacy` (334 files scanned, 0 violations), `pnpm --filter @indisoftpro/config test` (8 files, 59 tests PASS), `pnpm typecheck` (15/15 PASS), `pnpm lint` (14/14 PASS, `check:colors` + `check:privacy` 0 violations), `go vet ./...` & `go test ./...` (5/5 packages PASS).
- **Phase `B1` (`e950d8df`, PR #7 merged into `release/bridge-v2`):**
  - **Files:** `packages/db/migrations/202612011400_bridge_devices-and-pairing.sql`, `packages/db/src/schema/{bridge,index}.ts`, `packages/services/{package.json,src/bridge/{auth,crypto,devices,pairing,index}.ts,src/__tests__/bridge-b1.test.ts}`, `apps/app/src/app/api/bridge/v2/{_shared,pair/route,pair/claim/route,heartbeat/route,devices/route,devices/[id]/route}.ts`, `apps/tally-bridge/internal/{bridge/client_v2{,_test}.go,crypto/{crypto,crypto_test,keystore,keystore_windows,keystore_other}.go,daemon/daemon{,_test}.go,tray/{tray,tray_windows,tray_other,tray_test}.go}`.
  - **Exported Contracts:**
    - Schema tables (`FORCE RLS` + `GRANT ... TO app`): `bridge_device`, `bridge_pair_session`, `bridge_company_binding`, `bridge_request_nonce`, `bridge_event_log`.
    - `SECURITY DEFINER` RPCs: `claim_bridge_v2_pair_session(...)`, `resolve_bridge_device_auth(...)`.
    - Services (`@indisoftpro/services/bridge`): `createBridgePairSession`, `claimBridgePairSession`, `authenticateBridgeRequest` (Ed25519 + ±120s skew + atomic nonce replay protection), `recordBridgeHeartbeat`, `listBridgeDevices`, `revokeBridgeDevice`, `bindBridgeDeviceCompany`, `DEFAULT_IDLE_POLL_INTERVAL_SECONDS = 60`.
    - Go packages: `bridgecrypto.KeyStore` (`DPAPIKeyStore` on Windows / `FileKeyStore` on POSIX), `daemon.Daemon` (60s idle poll floor + `TestIdlePollingBudgetWithinHobbyLimit` `<= 1,440` calls/day), `tray.Controller` (`Shell_NotifyIconW` on Windows).
  - **Gates:** `pnpm db:migrate:lanes` (74/74 applied, `FORCE RLS` 0 missing), `pnpm --filter @indisoftpro/services test -- bridge-b1` (3/3 PASS under `app` role), `pnpm typecheck` (15/15 PASS), `pnpm lint` (14/14 PASS, `check:privacy` 348 files, 0 violations), `go vet ./...` & `go test ./...` (8/8 packages PASS).
- **Phase `B2` (`34a6bb96`, PR #9 merged into `release/bridge-v2`):**
  - **Files:** `packages/db/migrations/202612011500_bridge_sync-engine.sql`, `packages/db/src/schema/bridge.ts`, `packages/kernel/src/migration/commit.ts`, `packages/services/src/accounts/onboarding.ts`, `packages/services/src/bridge/{jobs,validator,staging,commit,undo,index}.ts`, `packages/services/src/__tests__/bridge-b2.test.ts`, `apps/app/src/app/api/import/[jobId]/run/route.ts`, `apps/app/src/app/api/bridge/v2/{sync-now,jobs/next,jobs/[id]/chunks,jobs/[id]/complete,batches,batches/[id]/{approve,undo,park-suspense}}/route.ts`.
  - **Exported Contracts:**
    - Schema tables (`FORCE RLS` + `GRANT ... TO app`): `bridge_company_settings`, `bridge_sync_job`, `bridge_sync_batch`, `bridge_sync_item`, `bridge_entity_map`, `bridge_sync_artifact`.
    - `@indisoftpro/kernel`: exported explicit `parkOpeningDifferenceInSuspense`; removed silent `autoBalanceOpening: true` callers (`OQ-06`); fixed `Profit & Loss A/c` (`&#4; Primary`) predefined mapping (`CAS-003`/`ASM-06`).
    - `@indisoftpro/services/bridge`: `getOrCreateBridgeSettings`, `updateBridgeSettings`, `enqueueBridgeSyncJob`, `claimNextBridgeSyncJob`, `uploadBridgeChunk`, `purgeBridgeRawArtifactsInTx` (immediate raw XML purge on commit), `validateBridgeStageItem` (14-rule gate), `completeBridgeSyncJob`, `approveBridgeBatch`, `applyQuickFixToBatchItem`, `parkBatchOpeningDifferenceInSuspense`, `undoBridgeBatch`.
  - **Gates:** `pnpm db:migrate:lanes` (75/75 applied), `pnpm typecheck` (15/15 PASS), `pnpm lint` (14/14 PASS, `check:colors` 0, `check:privacy` 349 files 0), `pnpm --filter @indisoftpro/services test -- bridge-b1 bridge-b2` (2/2 files, 5/5 tests PASS under `app` role), `pnpm --filter @indisoftpro/kernel test -- b0a-migration-bugs migration-import` (13/13 PASS; full suite 71/71 PASS).
- **Phase `B3` (`a3bed95d`, PR #11 merged into `release/bridge-v2`):**
  - **Files:** `apps/app/src/config/nav-manifest.ts` (`settings.bridge`), `apps/app/src/app/(shell)/settings/bridge/page.tsx`, `apps/app/src/modules/bridge/bridge-settings-client.tsx`, `apps/app/src/app/api/bridge/v2/{status,stream,settings,diagnostics,items/[id]/fix}/route.ts`, `apps/app/e2e/bridge-settings.spec.ts`, `packages/services/src/bridge/{status,devices,staging,index}.ts`.
  - **Exported Contracts:**
    - UI Route: `/settings/bridge` (Polaris v2 / ReUI `PageHeader`, `StatStrip`, `Frame`/`FramePanel`, `Tabs`, `Table`, `DetailSheet`, `Dialog`, `AlertDialog`, `Accordion`, `Skeleton`, `Badge`, `Money`, `DateText`, Hugeicons only; zero `Card` imports, zero `COPY.md` banned words).
    - Bounded 45s SSE `/api/bridge/v2/stream` with 3s fallback polling; redacted `/api/bridge/v2/diagnostics`; inline 1-click fixes (`/api/bridge/v2/items/[id]/fix`) and explicit Suspense action (`OQ-06`); `notification_event` hooks on offline/wrong-company/ready/needs-fixes.
  - **Gates:** `pnpm --filter @indisoftpro/app typecheck` PASS, `pnpm lint` (14/14 PASS, `check:colors` 0, `check:privacy` 350 files 0), `pnpm build` + `pnpm qa:bundle-check` PASS, `playwright test --project=chromium e2e/bridge-settings.spec.ts` (1/1 PASS, 44.5s), `bridge-b1` + `bridge-b2` (2 files, 5/5 PASS).

- **Phase `B4` (`e1867a02`, PR #14 merged into `release/bridge-v2`):**
  - **Files:** `apps/tally-bridge/internal/tally/incremental.go`, `apps/tally-bridge/internal/sync/{checkpoint,engine,sync_test}.go`, `packages/kernel/src/migration/commit.ts`, `packages/services/src/bridge/{diff,conflict,auto-approve,reconcile-deletes,staging,commit,index}.ts`, `packages/services/src/automation/index.ts`, `packages/services/src/__tests__/bridge-b4.test.ts`, `apps/app/src/app/api/bridge/v2/{items/[id]/resolve-conflict,reconcile-deletes,jobs/[id]/complete}/route.ts`.
  - **Exported Contracts:**
    - Go `internal/tally/incremental.go` & `internal/sync/{checkpoint,engine}.go`: Index-Diff primary incremental export (`(GUID, ALTERID)` diff + changed records + optional XML-entity-escaped `$ALTERID &gt; N` fast path), `ALTERID` reset detector (`maxAlterId < cursor`), crash-resumable `job_<id>.ckpt`.
    - `@indisoftpro/services/bridge`: `isDualModifiedConflict`, `loadCoridawnUpdatedAtMapInTx`, `resolveBridgeConflict` (`use_tally` / `keep_coridawn`), `reconcileDeletedTallyEntities` (explicit soft-archive / voucher reversal candidate sweep), `evaluateBatchAutoApprove` (`OQ-05` ₹10L cap + `manual` default + `OQ-06` opening diff block), `evaluateAndMaybeAutoApproveBatch`, `purgeExpiredBridgeArtifacts` (14d cron hook inside `runDueJobs`), `ISCANCELLED` -> `reverseVoucher()` + `rebuildAccountBalances` fixed to include `'reversed'`/`'amended'` vouchers (`packages/kernel/src/migration/commit.ts`).
  - **Gates:** `go vet ./...` & `go test ./...` (9/9 packages PASS), `@indisoftpro/kernel` `b0a-migration-bugs` + `migration-import` (2 files, 13/13 PASS), `@indisoftpro/services` `bridge-b1` + `bridge-b2` + `bridge-b4` (3 files, 7/7 PASS under `app` role), `pnpm typecheck` (15/15 PASS), `pnpm lint` (14/14 PASS, 0 errors), `pnpm check:colors` (1263 files, 0 violations), `pnpm check:privacy` (355 files, 0 violations).

- **Phase `B5` (`51e118b1`, PR #15 merged into `release/bridge-v2`):**
  - **Files:** `packages/services/src/bridge/staging.ts`, `packages/services/src/accounts/onboarding.ts`, `packages/services/src/__tests__/bridge-b5.test.ts`, `apps/accounts/src/app/api/onboarding/{pair,draft}/route.ts`, `apps/accounts/src/app/onboarding/onboarding-wizard.tsx`, `apps/app/src/app/api/erp-bridge/{upload,tally}/route.ts`, `apps/app/src/modules/import/import-hub-screen.tsx`, `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx`, `apps/app/e2e/bridge-b5-unification.spec.ts`.
  - **Exported Contracts:**
    - `createBridgeBatchFromStagedImportInTx` & `isBridgeV2UnifiedOnboardingEnabled` in `@indisoftpro/services/bridge`: shared BridgeSyncEngine validation + `bridge_sync_batch`/`bridge_sync_item`/`bridge_entity_map` path invoked identically by live Bridge v2, `/api/erp-bridge/upload`, and `provisionOnboardedCompany`.
    - Fixed `withUserTx()` RLS gaps on `apps/accounts/src/app/api/onboarding/{pair,draft}/route.ts`.
    - Retired `/api/erp-bridge/tally` (HTTP `410 Gone` `BRIDGE_V1_DEPRECATED`), removed all UI fetches to `/api/erp-bridge/tally`, updated Import Hub `bridge` tab -> `/settings/bridge` Console CTA, and added `"bridge"` `StepBridge` option inside `OnboardingWizard` Step 3.
  - **Gates:** `pnpm --filter @indisoftpro/accounts test` (1 file, 16/16 PASS), `pnpm --filter @indisoftpro/services test -- bridge-b5` (1 file, 3/3 PASS under `app` role; earlier `bridge-b1`+`bridge-b2`+`bridge-b4` 7/7 PASS), `pnpm typecheck` (15/15 PASS), `pnpm lint` (14/14 PASS, 0 errors), `pnpm check:colors` (0 violations), `pnpm check:privacy` (0 violations), `pnpm build` (both apps PASS), Playwright Chromium `e2e/bridge-b5-unification.spec.ts` (1/1 PASS, 39.6s).

- **Phase `B6` (`8434d217`, PR #16 merged into `release/bridge-v2`):**
  - **Files:** `packages/db/migrations/202612011600_bridge_writeback-queue.sql`, `packages/db/src/schema/bridge.ts`, `packages/services/package.json`, `packages/services/src/tally/{writeback-xml,xml-export}.ts`, `packages/services/src/bridge/{writeback,staging,status,jobs,index}.ts`, `packages/services/src/__tests__/bridge-b6.test.ts`, `apps/app/src/app/api/bridge/v2/{settings,writeback/route,writeback/next,writeback/ack}.ts`, `apps/app/src/modules/bridge/bridge-settings-client.tsx`, `apps/tally-bridge/internal/{bridge/client_v2,tally/client,tally/writeback,tally/writeback_test}.go`.
  - **Exported Contracts:**
    - `bridge_writeback_item` table (`FORCE RLS`, `GRANT ... TO app`, `FOR UPDATE SKIP LOCKED` claim).
    - `BRIDGE_WRITEBACK_ENABLED=false` default flag, `buildLedgerWritebackXml` / `buildStockItemWritebackXml` / `buildVoucherWritebackXml` (`ACTION="Create|Alter|Cancel"`, `<REMOTEID>CORIDAWN_REF:<uuid></REMOTEID>`, strict `ISP_` guard), loop-prevention `isEchoedWriteback` check in `staging.ts`, `/api/bridge/v2/writeback/{next,ack}`, gated Two-Way Sync UI + Risk Modal in `/settings/bridge`, Go `DispatchWriteback` + simulator round-trip tests.
  - **Gates:** `pnpm db:migrate:lanes` (76/76 applied), `go vet ./...` & `go test ./...` (9/9 packages PASS), `@indisoftpro/services` `bridge-b1..bridge-b6` (5 files, 12/12 PASS under `app` role), `pnpm typecheck` (15/15 PASS), `pnpm lint` (14/14 PASS, 0 errors), `pnpm check:colors` (0 violations), `pnpm check:privacy` (360 files, 0 violations), `pnpm build` (both apps PASS), Playwright Chromium `e2e/bridge-settings.spec.ts` + `e2e/bridge-b5-unification.spec.ts` (2/2 PASS, 1.1m).

- **Desktop Connector GUI & v2 Wiring (`e02ddbd9`, PR #18 merged into `release/bridge-v2`):**
  - **Files:** `apps/tally-bridge/main.go`, `apps/tally-bridge/main_test.go`, `apps/tally-bridge/internal/bridge/client_v2.go`, `apps/tally-bridge/internal/app/{state,runtime,instance,runtime_test}.go`, `apps/tally-bridge/internal/desktopui/{ui.html,server,server_test,browser_windows,browser_other}.go`, `apps/app/src/app/api/bridge/v2/sync-now/route.ts`, `docs/bridge-v2/{LOCAL_UAT,DEPLOY_RUNBOOK,UAT_CHECKLIST}.md`.

- **Desktop Connector UX & 1-Click Automation Overhaul (`feat/bridge-desktop-ux` -> `release/bridge-v2`):**
  - **Files:** `apps/tally-bridge/main.go`, `apps/tally-bridge/internal/bridge/{client_v2,client_v2_test,errors}.go`, `apps/tally-bridge/internal/app/{state,runtime,instance,runtime_test,autostart_windows,autostart_other}.go`, `apps/tally-bridge/internal/desktopui/{ui.html,server,browser_windows,protocol,protocol_windows,protocol_other,protocol_test}.go`, `apps/app/src/modules/bridge/bridge-settings-client.tsx`, `docs/bridge-v2/{LOCAL_UAT,STATE}.md`.
  - **Key Upgrades:**
    - Smart `--dev` default: `--dev` now automatically defaults to `http://localhost:3000` (with `"Local Dev Mode"` badge); release mode without `--dev` stays strictly locked to `https://app.coridawn.com`.
    - Beginner-friendly HTML-free error translator (`internal/bridge/errors.go`) + collapsed redacted `"Copy diagnostic details"` action.
    - 1-click `coridawn-bridge://pair?code=XXXX-XXXX` HKCU custom URL protocol registration, authenticated loopback handoff, and primary **Open Desktop Connector (1-click connect)** CTA in `/settings/bridge`.
    - Expanded `860x620` two-region Polaris UI featuring Coridawn SVG brand mark, auto 3s TallyPrime detector, 5-stage animated sync stepper, Companies / Automations (`HKCU\...\Run` autostart, schedule, tray, pause, notifications) / Activity / Settings tabs.
  - **Gates:** `CGO_ENABLED=0 go vet ./...`, `go build`, `go test -count=1 -v ./...` (11/11 packages PASS), `@indisoftpro/app typecheck` & `lint` (0 errors), `check:colors` (0 violations), `check:privacy` (378 files, 0 violations).
  - **Key Contracts & Hardening:**
    - `main.go` now wires `internal/app` + `internal/bridge` (`client_v2.go`) + `internal/crypto` (Windows DPAPI under `%LOCALAPPDATA%\Coridawn\TallyBridge\keys\`) + `internal/daemon` (60s idle poll floor) + `internal/sync` (checkpoint recovery) + `internal/tally` (`DispatchWriteback` with `ISP_` guard) + `internal/tray` (`Shell_NotifyIconW`).
    - Release server allowlist strictly restricts cloud URL to `https://app.coridawn.com` unless launched with `--dev`.
    - Hardened `127.0.0.1:0` embedded Edge App Mode UI (`//go:embed ui.html`) enforces strict `Host`, `Origin` (zero CORS), and per-launch 256-bit token authentication.
    - Pure-Go (`CGO_ENABLED=0`) build + `TestBuiltExecutablePairSyncCompleteEndToEnd` verifying real binary headless `pair -> heartbeat -> sync -> complete` against `internal/simulator`.
- **Serial XML, Fail-Fast Abort & Staged Batch Discard Fix (`fix/tally-serial-xml-and-failfast` -> `release/bridge-v2`):**
  - **Files:** `apps/tally-bridge/{main.go,internal/tally/{client,writeback,export_test}.go,internal/bridge/{client_v2,errors}.go,internal/app/{runtime,runtime_test}.go,internal/desktopui/{server,ui.html}}`, `packages/db/migrations/{202612021130_bridge_batch-rejected-status.sql,202612021140_bridge_event-log-types.sql}`, `packages/services/src/{bridge/{jobs,reject,status,index}.ts,__tests__/bridge-reject.test.ts}`, `apps/app/src/{app/api/bridge/v2/{batches/route,batches/[id]/reject/route,jobs/[id]/fail/route}.ts,modules/bridge/bridge-settings-client.tsx}`.
  - **Root Fixes:**
    - Live read-only diagnostic on `127.0.0.1:9000` proved `<TYPE>PriceList</TYPE>` caused TallyPrime to time out/crash (`Incorrect Object Type!`), while `Voucher` export succeeded cleanly (`HTTP 200`, `1` voucher, zero `LINEERROR`). Removed `<TYPE>PriceList</TYPE>` from `MasterCollections` (Standard Selling price list is already populated from `StockItem`), replaced non-collection writeback labels in `writeback.go`, and enforced strict process-wide per-port mutex + `DisableKeepAlives` + `MaxConnsPerHost: 1` + `150ms` inter-request pause in `tally.Client`.
    - `runtime.go` now pauses UI port `9000` probing during active syncs (`ProbeTally` skips when `syncInProgress`; polls `Ping()`-only every 5s unless forced) and fails fast (`FailJobV2` -> `POST /api/bridge/v2/jobs/{id}/fail`, red error state) instead of silently marking crashed/partial exports complete.
    - Added Staged Batch Discard/Reject (`rejectBridgeBatch`, `POST /api/bridge/v2/batches/[id]/reject`, `bridge_sync_batch.status = 'rejected'`, artifact purge, and `Discard` buttons + confirmation `AlertDialog` in `/settings/bridge`).
  - **Gates:** `CGO_ENABLED=0 go vet ./...` & `go test -count=1 -v ./...` (11/11 Go packages PASS on Windows; `go test -race` runs on Linux CI), `CGO_ENABLED=0 go build` PASS, `pnpm db:migrate:lanes` (78/78 applied), `pnpm --filter @indisoftpro/{db,services,app} typecheck` PASS, `pnpm --filter @indisoftpro/app lint` (0 errors), `pnpm check:colors` (0 violations), `pnpm check:privacy` (379 files, 0 violations), `pnpm --filter @indisoftpro/services test -- bridge-b1 bridge-b2 bridge-b4 bridge-b5 bridge-b6 bridge-reject` (6/6 files, 13/13 tests PASS under `app` role). Live port `9000` full re-test post-fix `NOT RUN` (TallyPrime offline after earlier `PriceList` crash until reopened by owner).

## BLOCKED
- None.

## NEXT_PHASE
- **Manual UAT Gate (`docs/bridge-v2/UAT_CHECKLIST.md`):**
  - PR `release/bridge-v2 -> main` is ready for owner review and Manual UAT sign-off (`DO NOT MERGE UNTIL OWNER MANUAL UAT PASSES`).
