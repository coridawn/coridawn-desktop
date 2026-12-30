# Bridge v2, Quick-Fix & Copilot Learning — Read-Only Codebase Audit (`RECON.md`)

**Executive Summary:** Coridawn already has a working v1 Go Tally Bridge (`apps/tally-bridge`) and a solid Postgres-backed XML/JSON/CSV staging engine (`packages/kernel/src/migration/`), but onboarding UI lost its bridge step, `/api/erp-bridge/tally` has a broken phase-ID contract that skips vouchers/items, and bridge tokens lack expiry checks and replay signing. Meanwhile, `packages/db` uses Supavisor `:6543` (`NOBYPASSRLS`) with `ENABLE` + `FORCE ROW LEVEL SECURITY` across tenant tables, Vercel Hobby limits functions to 60s and crons to 1x/day, and the UI uses Polaris v2 (`@coridawn/ui` + `@coss` + `@reui`, `Frame` not `Card`, Hugeicons only). Indi AI (`packages/ai/src/sdk/*`) and feedback tables (`copilot-feedback.ts`, `sidekick-pal.ts`, `learning.ts`) already exist, though `/api/assistant/chat` bypasses `ai_config` owner consent.

---

## 1. Summary & Top Structural Gaps

| #   | Area                          | Finding / Defect                                                                                                                                                                                                   | Exact Citation                                                                                                                                                                          |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Onboarding UI vs Backend      | All 7 `/api/onboarding/pair*` & `/bridge/[jobId]/*` routes exist, but `StepBridge` was removed from the active wizard                                                                                              | `apps/accounts/src/app/onboarding/onboarding-wizard.tsx:135-166, 2128-2235`                                                                                                             |
| 2   | Live Tally Sync UI Contract   | `ImportHubScreen` sends phase IDs (`account_group`, `stock_item`, `voucher`) with **zero overlap** against `TALLY_SYNC_PHASES` (`groups`, `items`, `vouchers`) — silently skips all non-required phases & vouchers | `apps/app/src/modules/import/import-hub-screen.tsx:216-238` vs `packages/services/src/tally/tally-bridge-client.ts:180-266` vs `apps/app/src/app/api/erp-bridge/tally/route.ts:371-376` |
| 3   | Bridge Token & RLS Security   | `claim_bridge_pair_code` uses 28-bit `md5(random())` suffix; `get_import_job_by_token` ignores `expires_at`; several onboarding `GET`/`POST` routes omit `withUserTx()`                                            | `packages/db/drizzle/0011_bridge_pair_rls_fix.sql:111, 161-162`; `apps/accounts/src/app/api/onboarding/pair/route.ts:32-42, 70-82`                                                      |
| 4   | Silent Opening Plug Drift     | `/api/import/[jobId]/run` and onboarding commit pass `autoBalanceOpening: true`, contradicting `docs/PARITY.md` & `UR-006` (which forbid silent plugging)                                                          | `apps/app/src/app/api/import/[jobId]/run/route.ts:110` vs `docs/PARITY.md:31` vs `docs/ca-signoff.md:91`                                                                                |
| 5   | Jobs / Tick Pooler & RLS Risk | `executeJobsTick` uses session-level `pg_try_advisory_lock` under `:6543` Supavisor tx pooler; `runDueJobs` queries `scheduled_job` outside `withTenantTx`                                                         | `packages/services/src/automation/tick.ts:69-73`; `packages/services/src/automation/index.ts:754-788`; `docs/deploy/DATABASE.md:6`                                                      |
| 6   | Hosted AI Consent Gap         | Capture & label extract enforce `ai_config.hosted_enabled`, but active `POST /api/assistant/chat` skips `aiConfigStore.reserveHostedCall`                                                                          | `packages/services/src/capture/document-pipeline.ts:519-524` vs `apps/app/src/app/api/assistant/chat/route.ts:61-390`                                                                   |

---

## 2. `apps/tally-bridge/` Audit (Go Agent & Dump CLI)

- **Runtime & Deps:** Go `1.21`, single direct dependency `github.com/google/uuid v1.6.0` (`apps/tally-bridge/go.mod:1-5`, `go.sum:1-2`).
- **Verified Files:** `main.go` (291 lines), `internal/tally/client.go` (865 lines), `internal/tally/client_test.go` (216 lines, 6 tests), `internal/tally/export_test.go` (366 lines, 12 tests), `internal/bridge/client.go` (233 lines), `cmd/dump/main.go` (151 lines).
- **Verified Absent:** `README.md`, `Makefile`, `build.ps1`, `main_test.go`, `internal/bridge/client_test.go`, `cmd/dump/main_test.go`. Go is **not** built or tested in `.github/workflows/ci.yml` or `scripts/gate.mjs`, and Go is not installed on the local Windows workstation (`docs/deploy/READY_REPORT.md:33`).

### Protocol & Capabilities (`internal/tally/client.go`, `internal/bridge/client.go`, `main.go`)

| Capability              | Implementation Details                                                                                                                                                                                                                                                                                                                                            | Citation                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Cloud URL Discovery     | `--cloud` -> env (`INDISOFTPRO_ACCOUNTS_URL`, `ACCOUNTS_URL`, `INDISOFTPRO_CLOUD_URL`) -> `ROOT_DOMAIN` -> TCP probe `:3001`; enforces HTTPS outside loopback / `*.localtest.me`                                                                                                                                                                                  | `apps/tally-bridge/main.go:237-282`; `internal/bridge/client.go:82-90` |
| Machine ID & Pairing    | Stores UUID in `./agent-id.txt` (`0600`); claims 6-digit code via `POST /api/onboarding/pair/claim`, receives `{jobToken, jobId, expiresIn}`                                                                                                                                                                                                                      | `main.go:50, 69-78, 219-229`; `internal/bridge/client.go:76-110`       |
| Tally HTTP Transport    | Mutex-serialised (`c.mu`), `150ms` throttle pause, `60s` HTTP timeout, `25 MiB` cap (`ErrResponseTooLarge`), 3x backoff (`250ms * 2^attempt`), detects `<RESPONSE>` errors and `<STATUS>0</STATUS>` + `<LINEERROR>`                                                                                                                                               | `internal/tally/client.go:53-189`                                      |
| Tally Connectivity      | `Ping()` sends `HTTP GET` to `http://localhost:9000` (expects 200 + `"tally"`). `[VERIFIED]` live against TallyPrime                                                                                                                                                                                                                                              | `internal/tally/client.go:193-208`; `docs/STATE.md:63`                 |
| Company List & Profile  | `ListCompanies()` uses `TALLYREQUEST=Export`, `TYPE=Collection`, `ID=ISP_Companies` (`<TYPE>Company</TYPE><FETCH>NAME, GUID, STARTINGFROM, BOOKSFROM</FETCH>`). `GetCompanyProfile()` uses `TYPE=Object`, `SUBTYPE=Company` + fallback `TaxUnit` collection (`GSTREGNUMBER`)                                                                                      | `internal/tally/client.go:215-399`                                     |
| Master Collections (11) | Inline TDL `TYPE=Collection` with mandatory `<FETCH>` for: `account_group` (`Group`), `unit` (`Unit`), `currency` (`Currency`), `stock_group` (`StockGroup`), `stock_category` (`StockCategory`), `godown` (`Godown`), `cost_centre` (`CostCentre`), `voucher_type` (`VoucherType`), `account` (`Ledger`), `price_list` (`PriceList`), `stock_item` (`StockItem`) | `internal/tally/client.go:440-545`                                     |
| Voucher Export          | `voucherTDL()` (`<TYPE>Voucher</TYPE>`, 25 `FETCH` fields, **no `<FILTER>`**); period sliced via typed `<SVFROMDATE TYPE="Date">` / `<SVTODATE TYPE="Date">` monthly + recursive bisection down to 1 day (`ExportVouchersAdaptive`)                                                                                                                               | `internal/tally/client.go:574-612, 631-711`; `main.go:167-193`         |
| Cloud Upload            | Gzipped raw XML posted verbatim to `POST /api/onboarding/bridge/{jobId}/data?entity=...&sequence=...`, followed by `POST .../complete`                                                                                                                                                                                                                            | `internal/bridge/client.go:152-204`                                    |

### Verified Bugs in `apps/tally-bridge/`

1. **`PollSelected()` ignores HTTP errors:** Checks `204` then JSON-decodes without checking `resp.StatusCode >= 300`; a 403/500 error decodes as `{CompanyName: ""}` and returns `("", nil)` (`internal/bridge/client.go:222-233`).
2. **`getGSTINFromTaxUnit()` drops `<GSTIN>`:** Fetches `Name, GSTRegNumber, GSTIN`, but only parses `<GSTREGNUMBER>` (`internal/tally/client.go:378, 391`).
3. **`cmd/dump` skips adaptive bisection:** Calls `ExportVouchers` instead of `ExportVouchersAdaptive`, failing on >25 MB months (`cmd/dump/main.go:115`).
4. **Hardcoded OS:** Sends `AgentOS: "windows"` instead of `runtime.GOOS` (`main.go:72`).
5. **Stale documentation/comments:** `client.go:429-433` claims `"List of Groups"` built-in is used (code uses `ISP_Groups` at `:441-450`); `docs/import-tally.md:53` claims price-level collections are not exported (code exports `PriceList` at `client.go:522-530`).

---

## 3. Existing Tally, File Import & Onboarding Code

### 3.1 `packages/kernel/src/migration/` (Canonical Staging & Commit Engine)

Re-exported via `packages/kernel/src/index.ts:2259-2264`:

- **`types.ts` (829 lines):** `ENTITY_ORDER` (12 entities in commit order, `:5-18`), `ENTITY_ALIASES` (`:38-86`), 17 `ReasonCode` values (`:88-105`), 28 `TALLY_PREDEFINED_GROUPS` (`:150-347`), `decimal.js` `parseNumber`/`parseQuantity`/`parseRate`/`parseTallyDate` (`:436-532`).
- **`xml.ts` (375 lines):** Zero-dep XML parser (`parseXml`, `:151-241`), UTF-16 LE/BE & UTF-8 BOM decoder (`decodeErpBuffer`, `:61-102`), illegal XML 1.0 control-char sanitizer (`cleanTallyXml`, `:109-148`, preserves `&#4;` Primary sentinel), `nodeToJson` (`:357-375`).
- **`tally.ts` (842 lines):** `dataScope` starts at `<DATA>` to skip `<DESC><CMPINFO>` counters (`:101-103`), `parentNameOf` maps `&#4; Primary` -> `undefined` (`:160-172`), entity mappers (`:267-836`) retain `payload.raw`, determine Dr/Cr from `ISDEEMEDPOSITIVE` (`:662-668`).
- **`tally-json.ts` (1007 lines):** Converts TallyPrime JSON (`Master.json`, `Transactions.json`, `DayBook.json`, TallyPrime 7+ `METADATA`) into `XmlNode` trees (`:502-578`); extracts company profile avoiding customer `PARTYGSTIN` (`:686-922`).
- **`busy.ts` (1238 lines):** BUSY XML/JSON/CSV parsers converting BUSY Dr/Cr to Tally debit-negative convention (`toSignedTallyBalance`, `:181-199`).
- **`commit.ts` (2934 lines):**
  - Staging: `stageTallyXml` (`:109-199`) & `stageTallyBundle` (`:205-293`) with SHA-256 `import_artifact` dedup + `ON CONFLICT (job_id, entity, source_key) DO NOTHING`.
  - Commit: `runImport` (`:2297-2496`, `pg_advisory_xact_lock(hashtext(jobId))` at `:2313`) executes masters before vouchers, flips Tally debit-negative opening balance (`opening.isNegative() ? "Dr" : "Cr"`, `:847-849`), rebuilds `account_balance` (`:1783-1819`), writes `import_reconciliation` (`control:vouchers`, `control:debit`, `control:credit`, `control:stock_lines`, `ledger:<name>` negating Tally raw closing, `:1833-2101`).
- **Verified Defects in `commit.ts`:**
  1. `commit.ts:1224` quarantines with `"NEGATIVE_OPENING_STOCK"`, which is missing from `ReasonCode` (`types.ts:88-105`) and `REASON_MESSAGES` (`:107-134`).
  2. `commit.ts:948` maps `account_opening_bill` with `billAmount.isNegative() ? "Cr" : "Dr"`, opposite to `commitLedgers` (`:848`) (`Dr`/`Cr` inversion risk).
  3. `commit.ts:2398` adds only newly-quarantined vouchers instead of cumulative DB quarantined count (`voucherCounts.quarantined`), under-reporting `totalQuarantined` on re-runs.
  4. `rebuildAccountBalances` (`:1810-1814`) excludes `is_optional`, `is_post_dated`, and `memorandum`, whereas `reconcile` per-ledger movement (`:1949`) only filters `status = 'posted' AND is_cancelled = false`.
- **Tests:** 26 unit tests (`migration-parse.test.ts`), 8 FORCE-RLS DB tests (`migration-import.test.ts`), 5 JSON tests (`tally-json.test.ts`), 1 live dump replay test (`migration-dump-replay.test.ts`, excluded from default `pnpm --filter @coridawn/kernel test` via `packages/kernel/package.json:15`).

### 3.2 `packages/importers/` & `packages/services/src/tally/`

- **`packages/importers/`:** `TallyXmlImporter`, `BusyBackupImporter`, `ExcelCsvImporter`, CSV formula-injection sanitizer, binary backup blocker (`.900/.tsf/.sav/.bds/.bak`), `exportVouchersToTallyXml` (`src/index.ts:635-714`), `UniversalFileReader` (`src/universal-reader.ts`), `FieldMappingEngine` (`src/field-mapper.ts`), `topological-sort.ts`, SSRF-hardened `google-sheets.ts`, `exceljs-templates.ts`, `catalog-workbook.ts`.
- **`packages/services/src/tally/`:**
  - `tally-safety.ts:1-169`: `assertTallyOutboundRequestSafe` blocks `<TALLYREQUEST>Import|Create|Alter|Delete` unless company starts with `ISP_` (`:34-52`), `TallyCircuitBreaker` (3 failures -> 30s cooldown, `:65-99`), `TallySequentialQueue` (200ms throttle).
  - `tally-bridge-client.ts:1-718`: Server-side TypeScript Tally XML/HTTP client (`TALLY_SYNC_PHASES`, 7-day chunked voucher export).
  - `xml-export.ts:1-400`: Outbound Tally `Import Data` XML exporter (groups, cost centres, ledgers, posted vouchers with debit-negative amounts).

### 3.3 Onboarding & App Import Routes / UI

- **`apps/accounts` Backend (`apps/accounts/src/app/api/onboarding/`):**
  - `pair/route.ts`, `pair/claim/route.ts`, `bridge/[jobId]/{companies,selected,profile,data,complete}/route.ts`, `import/file/route.ts` (50 MB cap), `finish/route.ts` (`provisionOnboardedCompany`), `draft/route.ts`, `logo/route.ts`.
  - **Gaps:** `claim_bridge_pair_code` uses weak `substr(md5(random()::text), 1, 7)` token (`0011:111`); `get_import_job_by_token` ignores `expires_at` (`0011:161-162`, while `pair/claim/route.ts` claims `expiresIn: 3600` vs DB `7 days`); `pair/route.ts:32-42, 70-82`, `companies/route.ts:105-112`, `selected/route.ts:96-107`, `profile/route.ts:141-147`, and `draft/route.ts` access RLS tables outside `withUserTx()`; `import/file/route.ts:121-152` matches `CsvTemplateAdapter` (`:80`) but stages 0 records for CSV.
- **`apps/accounts` UI (`apps/accounts/src/app/onboarding/onboarding-wizard.tsx`):** `StepBridge` / `StepFile` were removed; Step 3 (`:135-166, 2128-2235`) has `fresh`, `sample`, `xml_import`, `csv`, `presets` — **no UI calls `/api/onboarding/pair` or `/bridge/*`**.
- **`apps/app` Import Hub & Import Centre:**
  - `/import` (`import-hub-screen.tsx:417-423`) has tabs: `csv` (`GuidedImportWizard`), `erp` (`POST /api/erp-bridge/upload`), `bridge` (`POST /api/erp-bridge/tally`), `export`.
  - **Broken Live Tally tab:** (1) Phase ID mismatch (`import-hub-screen.tsx:216-238` vs `tally-bridge-client.ts:180-266`) skips all non-required phases including vouchers; (2) Preview JSON mismatch (`route.ts:331-344` vs `import-hub-screen.tsx:255-283`) breaks sample rows and tie-out display; (3) Missing `authorize(role, "settings:manage")` on `/api/erp-bridge/tally` (`route.ts:95-106`); (4) Loopback-only (`127.0.0.1`/`localhost`, `route.ts:59-71`) fails when hosted on Vercel.
  - `/import/[jobId]` (`import-centre-view.tsx`, 929 lines): Progress DataGrid, tie-out DataGrid, quarantine DataGrid with `AccountGroupPicker`, "Fix with Indi", "Rollback batch", "Start import" (`POST /api/import/[jobId]/run`, `owner`/`admin` only via `IMPORT_RUN_ROLES` in `apps/app/src/lib/import-access.ts:4, 89-96`).

---

## 4. Database Schema, RLS, Kernel & Entity Mapping

### 4.1 Tally ↔ Coridawn Entity Mapping

| Tally Concept                   | Coridawn Table(s) (`packages/db/src/schema/*`)                                                                                                                                                                 | Key Mapping & Provenance Columns                                                                                                                                                                                                                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Company                         | `company` (`company.ts:12-112`), `company_gst_registration` (`tax.ts:206-242`)                                                                                                                                 | `legal_name`, `trade_name`, `handle`, `gstin`, `pan`, `state_code`, `books_begin_date`, `import_source` (`'fresh'\|'tally_xml'\|'tally_bridge'\|'csv'`)                                                                                                                                                  |
| Group                           | `account_group` (`kernel.ts:19-48`)                                                                                                                                                                            | `name`, `parent_id`, `parent_name`, `nature`, `normal_balance`, `reserved_key` (`0014:63-65`), `tally_guid`, `import_job_id`                                                                                                                                                                             |
| Ledger (+ Party)                | `account` (`kernel.ts:70-138`), `account_balance` (`:278-302`), `party_gst_profile` (`tax.ts:283-321`)                                                                                                         | `account_group_id`, `ledger_kind`, `is_party`, `party_type`, `opening_balance` `numeric(18,2)`, `opening_balance_type`, `closing_balance_source`, `gstin`, `pan`, `state_code`, `gst_registration_type`, `bill_wise_enabled`, `credit_period_days`, `credit_limit`, `tally_guid`, `import_job_id`        |
| Unit                            | `unit` (`inventory.ts:20-42`), `item_unit_conversion` (`:672-711`)                                                                                                                                             | `name`, `symbol`, `uqc`, `is_simple`, `decimal_places`, `base_unit_id`, `secondary_unit_id`, `conversion` `numeric(18,6)`, `tally_guid`, `import_job_id`                                                                                                                                                 |
| Stock Group / Category / Godown | `stock_group` (`inventory.ts:44-70`), `stock_category` (`:72-89`), `godown` (`:91-131`)                                                                                                                        | Hierarchical `parent_id`, `parent_name`, `tally_guid`, `import_job_id` (`godown` adds `branch_gstin`, `include_in_available_stock`)                                                                                                                                                                      |
| Stock Item & Opening            | `stock_item` (`inventory.ts:133-267`), `stock_opening` (`:269-294`), `stock_movement` (lane SQL, `postings.ts:327-349`)                                                                                        | `stock_group_id`, `unit_id`, `alternate_unit_id`, `hsn_sac`, `gst_rate`, `taxability`, `opening_quantity`/`rate`/`value`, `is_batch_wise`, `is_serial_wise`, `valuation_method`, `allow_negative_stock`, `tally_guid`, `source`, `source_ref`, `import_job_id`                                           |
| Cost Centre / Voucher Type      | `cost_centre` (`inventory.ts:329-355`), `voucher_type` (`:373-396`), `numbering_sequence` (`kernel.ts:140-166`)                                                                                                | `tally_guid`, `import_job_id`; `voucher_type` stores `base_type`, `numbering_prefix/suffix/start/padding`, `restart_on_fy`                                                                                                                                                                               |
| Price List                      | `price_list` (`inventory.ts:296-308`), `price_list_line` (`:310-327`)                                                                                                                                          | `tally_guid`, `import_job_id`                                                                                                                                                                                                                                                                            |
| Voucher & Lines                 | `voucher` (`kernel.ts:178-247`), `voucher_line` (`:249-276`), `voucher_stock_line` (`inventory.ts:477-513`), `voucher_tax_line` (`:515-535`)                                                                   | `voucher` uses **`source_guid`** (non-unique index `0012:417`), `source`, `source_ref`, `source_confidence`, `import_job_id`, `status` (`draft\|posted\|reversed\|amended`), `is_cancelled`, `is_optional`, `is_post_dated`, `party_gstin`, `place_of_supply`, `is_reverse_charge`, `custom_fields_json` |
| Bill & CC Allocations           | `bill_allocation` (`inventory.ts:418-446`), `account_opening_bill` (`:398-416`), `bill_references` (`billwise.ts:17-65`), `cost_centre_allocation` (`inventory.ts:448-475`)                                    | Links `voucher_id` + `voucher_line_id` + `account_id`, `bill_type`, `amount`, `amount_paise`, `credit_days`, `due_date`, `import_job_id`                                                                                                                                                                 |
| GST Reference & Cache           | `gst_state` (`gst-state.ts:8-16`), `hsn_sac_master` (`tax.ts:18-68`), `gstin_lookup_cache` (`:492-522`), `statutory_verification_cache` (`:465-490`), `gst_document` (`services/src/gst/documents.ts:141-200`) | 40 `gst_state` rows, effective-dated `hsn_sac_master`, cached GSTIN lookup metadata                                                                                                                                                                                                                      |

### 4.2 Provenance & Sync Column Audit

- **Absent across all accounting/master tables:** `external_id`, `metadata`, `alter_id`, `remote_id`, `master_id`, `sync_cursor`, `tally_sync_*`.
- **Present:** `tally_guid` (nullable `text`) on 12 master tables (`account_group`, `account`, `unit`, `stock_group`, `stock_category`, `godown`, `stock_item`, `price_list`, `cost_centre`, `currency_master`, `voucher_type`, `cost_category`); `source_guid` (non-unique) on `voucher` (`kernel.ts:195`); `import_job_id` on all 16 Tally-importable tables.

### 4.3 Migrations, RLS, Kernel Invariants & Negative Stock

- **Two-Track Migrations (`package.json:20-22`):**
  1. `packages/db/drizzle/` (`0000`–`0019` in `meta/_journal.json:1-145`): **FROZEN** for lanes (`packages/db/scripts/migrate-lanes.mjs:10-12`).
  2. `packages/db/migrations/`: **73 additive lane SQL files** (`READY_REPORT.md:19`), strict filename regex `/^\d{12}_[a-z0-9-]+_[a-z0-9-]+\.sql$/` (`migrate-lanes.mjs:26-32`), tracked in `lane_migration`.
- **RLS & Connection Pooler (`packages/db/src/index.ts`):** `withTenantTx` (`:304-321`) sets transaction-local `app.company_id` & `app.user_id`; `withUserTx` (`:328-342`) sets `app.user_id`. Production role `indisoftpro_app` is `NOBYPASSRLS` (`docs/deploy/sql/create-app-role.sql:10-30`). `scripts/db-check.ts:68-195` enforces `ENABLE` + `FORCE ROW LEVEL SECURITY`, `GRANT`s, valid constraints, and FK indexes. `prepare: false` + `max: 5` on Vercel for Supavisor `:6543` (`db/src/index.ts:115-117`); migrations require `:5432` `DATABASE_URL_DIRECT` (`resolveMigrationDatabaseUrl`, `:76-96`).
- **Kernel Invariants (`packages/kernel/src/index.ts`):** `createDraftVoucher` (`:849-1019`), `updateDraftVoucher` (`:1024-1215`), `postVoucher` (`:1227-1393`), `reverseVoucher` (`:1406-1605`), `amendVoucher` (`:1610-1685`), `getNextVoucherNumber` (`:383-591` via `pg_advisory_xact_lock` + `FOR UPDATE`), `assertNotPeriodLocked` (`:765-801`), `lockVoucherAccounts` (`:803-844`), CGST Rule 46(b) 16-char validation (`:25-35`), future-date IST guard (`:1252-1257`), plus **6 DB triggers** (`trg_protect_posted_voucher`, `trg_enforce_posted_voucher_balanced_hdr`, `trg_enforce_posted_voucher_balanced_line`, `trg_protect_posted_voucher_line`, `trg_protect_system_ledger`, `trg_enforce_period_lock`, `scripts/db-check.ts:167-174`). `audit_log` is insert-only (`0013_audit_log_insert_only.sql:12-15`).
- **Negative Stock Policy:** Configured in `stock_config.negative_stock` (`'block' | 'warn' | 'allow'`, default `'warn'`) + `stock_item.allow_negative_stock` (`inventory.ts:223`), enforced in `packages/services/src/stock/postings.ts:923-932` inside `recordStockMovementInTx`.

---

## 5. Jobs, Queues, Crons, Realtime & Hosting Limits

- **Vercel Hobby Limits (`apps/app/vercel.json`, `apps/accounts/vercel.json`, `docs/deploy/READY_REPORT.md:38-39`):** Region `bom1`, Node `22.x`, `maxDuration: 60`, daily cron `"0 5 * * *"` -> `GET /api/internal/jobs/tick` (`apps/app/vercel.json:12-17`). No `@upstash/qstash` SDK (hand-rolled HS256 JWT verifier in `packages/services/src/automation/qstash.ts:55-101`).
- **Job Tables (`packages/db/src/schema/automation.ts:20-74`):** `scheduled_job`, `job_run` (unique `(company_id, dedupe_key)`).
- **Realtime Mechanisms Today:**
  - Absent: `@tanstack/react-query`, `@supabase/supabase-js` Realtime, WebSockets (`apps/app/package.json:18-51`).
  - Present: 4 SSE routes in `apps/app`:
    1. `GET /api/notifications/stream` (`apps/app/src/app/api/notifications/stream/route.ts:20-50`): single-frame SSE with `retry: 4000` (closes immediately).
    2. `GET /api/capture/sessions/[id]/stream` (`apps/app/src/app/api/capture/sessions/[id]/stream/route.ts:4-107`): bounded 50s loop polling DB every `750ms`, auto-fallback in client to `1500ms` polling (`companion-modal.tsx:179-243`).
    3. `GET /api/work/stream` (`apps/app/src/app/api/work/stream/route.ts:6-116`): unbounded SSE + in-process `WorkRealtimeHub` (hits 60s Vercel timeout; in-memory pub/sub does not span serverless instances).
    4. `POST /api/assistant/chat` (`apps/app/src/app/api/assistant/chat/route.ts:390`): Vercel AI SDK stream.

---

## 6. Auth, RBAC & API Route Patterns

- **Better Auth (`packages/auth/src/auth.ts:10-62`, `config.ts:33-92`):** Cookie `indisoftpro.session_token` (`__Secure-` in prod, `crossSubDomainCookies` on `.ROOT_DOMAIN`), `session.activeCompanyId`, `getActiveSessionFromHeaders()` checks `revoked_at IS NULL` (`security-service.ts:383-437`). Note: routes calling `auth.api.getSession()` directly skip `revoked_at`.
- **RBAC (`packages/services/src/security/rbac.ts:3-227`):** `owner` (all 21 permissions incl. `team:manage`, `approval:override`), `admin`/`accountant` (19 permissions incl. `settings:manage`, `voucher:post`, `master:write`), `staff`/`member` (6 permissions incl. `voucher:draft`, `voucher:post`, `master:write`), `ca_auditor` (5 read/export permissions), `viewer` (5 read permissions). `writeGate` (`apps/app/src/lib/tenant-gate.ts:47-123`) enforces membership, role permission, subscription lock, and plan feature.
- **API Proxy (`apps/app/src/proxy.ts:247-249`):** Matcher excludes `/api/*`, so every API route must enforce host/origin (`isTrustedAppOrigin`), session, and RBAC explicitly.

---

## 7. Design System, Home Page, Settings & Notifications

- **Polaris v2 + ReUI (`packages/ui/src/styles/globals.css`, `components.json:1-24`, `.agents/skills/reui/SKILL.md:1-83`):** Light-first (`--shell-bg: var(--color-stone-100)`, `--page-bg: var(--color-white)`), Inter Variable, `tabular-nums` (`Money`, `DateText`, `text-table`, `text-kpi`), Base UI `render` prop (no `asChild`), 100% Hugeicons (`@coridawn/ui/components/ui/icons`), `Badge` from `@coridawn/ui/components/reui/badge`, `Frame`/`FramePanel` (never import `Card` outside `packages/ui` — enforced by `scripts/ui-lint.ts`), no monospace outside `Code`, no hex/stock Tailwind greys (`scripts/check-colors.mjs`), no `border-dashed`, `Skeleton` loading, empty state with 1 CTA, inline error with Retry. Note: `docs/posthog-ui-spec.md` cited in `AGENTS.md` does **not** exist in the repo.
- **Home Page (`apps/app/src/app/(shell)/page.tsx`, `home-view.tsx:1217-2320`):** Indi composer -> `LiveBusinessOverviewStrip` (5 KPI cards) -> `CatchUpRecommendedActions` -> `HomeMyDayCard` + `BusinessScoreCard` -> Setup/Shortcuts -> `HomeCanvasWorkspace` (16 builtin cards, 4 role presets).
- **Settings (`apps/app/src/app/(shell)/settings/[[...section]]/page.tsx:52-432`):** Single-segment catch-all across 5 groups (`nav-manifest.ts:1250-1509`); `migration` (`/settings/migration`) hosts `ImportHubScreen`, `assistant` (`/settings/assistant`) hosts `AiSettings` + `AssistantNotesSettings`. Dedicated nested routes exist outside catch-all (`/settings/procurement/release-strategy`, `/settings/document-types`).
- **Notifications (`packages/services/src/notifications/`):** `notification_event`, `notification`, `notification_delivery`, `notification_preference`; 7 categories (`approvals`, `gst_compliance`, `banking`, `budgets_cpc`, `team_security`, `billing`, `system`); `AlertsPopover` + `/notifications` inbox.

---

## 8. Indi AI ("Copilot") & Learning/Feedback Architecture

- **Active Stack (`packages/ai/src/sdk/*`, `packages/services/src/ai/`):**
  - Provider (`packages/ai/src/sdk/provider.ts:1-625`): Vertex Gemini (`INDI_MODEL_FAST` = `gemini-3.5-flash-lite`, `INDI_MODEL_SMART` = `gemini-4-hydrogen`, `INDI_EMBEDDING_MODEL` = `gemini-embedding-2`) + NVIDIA NIM (`INDI_MODEL_FALLBACK`, 4s TTFT failover in `chat-stream.ts`). Env NAMES: `GOOGLE_VERTEX_PROJECT`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `INDI_VERTEX_CHAT_LOCATION`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`.
  - Zero-LLM intent router (`intent-router.ts:1-279`, `<10ms`), BM25 help RAG (`help-index.ts:1-398`), compact prompt (`prompt.ts:1-257`), redaction/injection defense (`redaction.ts:1-61`, `neutralizeUntrustedText`, `isPromptInjectionAttempt`), `MaskingVault` (`masking.ts:15-173`).
  - **28 RLS-bound tools (`packages/services/src/ai/sdk-tools.ts:104-1326`):** Read-only analytics/reports + Workspace staging tools (`WorkspaceReviewContext`) + approval-gated `needsApproval` draft-only tools (`create_item_draft`, `create_invoice_draft`, `record_receipt_draft`). **Never posts vouchers.**
- **Existing Learning, Assist & Feedback Tables:**
  - `copilot-feedback.ts:12-88`: `ai_message_feedback`, `ai_user_preference_memory`, `ai_eval_candidate`.
  - `voucher_studio.ts:178-198`: `ai_suggestion_feedback`.
  - `sidekick-pal.ts:13-54`: `ai_assist_log`, `user_assist_pref` (`off|quiet|helpful`, `muted_keys`), backed by `packages/ai/src/assist-registry.ts` (note `ui-lint.ts` flags `sidekick` identifier via `C3.no-reference-brand-in-source`).
  - `packages/services/src/ai/learning.ts:66-380`: `company_ai_notes` (human-confirmed), `ai_feedback`, `computeDerivedBusinessProfile` (SQL-only top customers/months/units).
  - `packages/services/src/ai/config.ts:1-190`: `ai_config` (`hosted_enabled`, `hosted_daily_cap: 20`, `consent_at`, `consent_by`), enforced in capture (`document-pipeline.ts:520`) and label extract (`label-extract.ts:174`), but **currently bypassed by `POST /api/assistant/chat`** (which only checks 20 RPM + 1.5M monthly tokens in `usage.ts`).

---

## 9. CI/CD Workflows & PR Deploy Safety Proof

| File                                          | Exact `on:` Trigger                    | Deploys to Vercel / Prod on PR?                                                                                                      | Citation                                                                                   |
| --------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `.github/workflows/ci.yml`                    | `push: [main]`, `pull_request: [main]` | **No** — runs `checks` (Postgres 17, typecheck, lint, migrate, test, build, bundle checks) + `e2e` (Playwright on PR to `main`) only | `ci.yml:3-7, 17-110`                                                                       |
| `.github/workflows/deploy-vercel-auth.yml`    | `push: [main]`, `workflow_dispatch:`   | **No** — triggers only on push to `main` or manual dispatch                                                                          | `deploy-vercel-auth.yml:5-8`                                                               |
| `.github/workflows/deploy-vercel-desktop.yml` | `push: [main]`, `workflow_dispatch:`   | **No** — triggers only on push to `main` or manual dispatch                                                                          | `deploy-vercel-desktop.yml:5-8`                                                            |
| `apps/*/vercel.json`                          | `ignoreCommand`                        | Exits `0` (skip) whenever `VERCEL_GIT_COMMIT_REF != "main"`; preview deploys also disabled on Vercel projects                        | `apps/app/vercel.json:6`; `apps/accounts/vercel.json:6`; `docs/deploy/RELEASE_STATE.md:22` |

---

## 10. Approved Test Companies

Per owner directive, the following company folders under `D:\tally-prime-test-data\companies\Live` are explicitly authorized test companies (accessed **only** via TallyPrime XML/HTTP port `9000` when loaded in TallyPrime; never parse raw `.900` binary files per `UR-001`):

1. **`NBT Group (100000)`**
2. **`Nav Bharat Trading Corporation - PG (900004)`**
3. **`Nav Bharat Trading Corporation (900005)`**
