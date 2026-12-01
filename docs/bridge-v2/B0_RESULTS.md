# Phase B0b Verification Results — Tally Simulator, Protocol Probes & Pre-GA Findings

Date: 2026-12-01  
Branch: `feat/bridge-b0b`  
Scope: Read-only TallyPrime probe (`127.0.0.1:9000`), Go Tally Simulator (`apps/tally-bridge/internal/simulator/`), `OQ-02` code-signing eligibility research, and Privacy Gate (`scripts/check-privacy.mjs`).  
Privacy compliance: Zero real company names, party names, GSTINs, PANs, ledger names, amounts, or addresses appear in this document. Only aggregate metrics, schema shapes, timings, and booleans are recorded.

---

## 1. Live TallyPrime Read-Only Protocol Probe (`127.0.0.1:9000`)

All requests sent to `http://127.0.0.1:9000` were strictly read-only HTTP `GET` and XML `Export` (`Collection`) queries. Zero `IMPORT`, `ALTER`, `CREATE`, `DELETE`, or `CANCEL` requests were sent. Zero `.900` files were opened or copied.

| Probe                                       | Target / Payload                  | Observed Result                                                        | Latency / Size      | Verdict              |
| :------------------------------------------ | :-------------------------------- | :--------------------------------------------------------------------- | :------------------ | :------------------- |
| Liveness check                              | `GET http://127.0.0.1:9000`       | `TallyPrime Server is Running`                                         | `< 50 ms`           | **VERIFIED**         |
| Active companies count                      | Read-only company list collection | `1` open company                                                       | —                   | **VERIFIED**         |
| Ledgers full export                         | Read-only `Ledger` collection     | `750` rows, `750/750` unique `GUID`s, `ALTERID` range `18703..22464`   | `802 ms` / `381 KB` | **VERIFIED**         |
| StockItems full export                      | Read-only `StockItem` collection  | `560` rows, `560/560` unique `GUID`s                                   | `238 ms` / `259 KB` | **VERIFIED**         |
| `Profit & Loss A/c` parent check (`ASM-06`) | Read-only `Ledger` parent field   | Parent string length = `12` (`&#4; Primary` / `\x04 Primary` sentinel) | Included above      | **VERIFIED**         |
| Vouchers export (`ASM-03`)                  | Read-only `Voucher` collection    | `0` vouchers in active test company                                    | `32–44 ms`          | **VERIFIED (empty)** |

### 1.1 `ASM-01` — `$ALTERID > N` Filter Probe (CRITICAL PROTOCOL FINDING)

| Syntax Variant Tested                          | Request Fragment                                                                                             | Observed Behaviour on Live TallyPrime                                                                                | Verdict                     |
| :--------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :-------------------------- |
| CDATA-wrapped `>` (`<![CDATA[$ALTERID > N]]>`) | `<SYSTEM TYPE="Formulae" NAME="AlterIdFilter"><![CDATA[$ALTERID > N]]></SYSTEM>`                             | Silently ignored filter; returned `751/751` ledger rows                                                              | **REFUTED**                 |
| XML-entity-escaped `&gt;` (`$ALTERID &gt; N`)  | `<FILTERS>AlterIdFilter</FILTERS>` + `<SYSTEM TYPE="Formulae" NAME="AlterIdFilter">$ALTERID &gt; N</SYSTEM>` | Exact filtering on **Ledgers** (`8/8` above midpoint, `0/0` above max) and **StockItems** (`280/280` above midpoint) | **VERIFIED (Masters)**      |
| Live Vouchers `$ALTERID &gt; N`                | Same XML-entity-escaped `AlterIdFilter`                                                                      | Active company contains `0` vouchers                                                                                 | **INCONCLUSIVE (Vouchers)** |

### 1.2 Locked Engineering Decision for Phase B4 (`ASM-01`)

Because CDATA-wrapped `$ALTERID > N` is silently ignored by TallyPrime and live Voucher `$ALTERID &gt; N` could not be empirically confirmed (`0` vouchers present), Phase **B4 locks the Index-Diff incremental strategy** (`docs/bridge-v2/BRIDGE_V2_PLAN.md` §5):

1. Primary sync path fetches lightweight `(GUID, ALTERID)` indices (and date-windowed voucher keys) and diffs locally against `bridge_entity_map.tally_alter_id` before fetching changed records.
2. Masters may optionally use the verified XML-entity-escaped `<SYSTEM TYPE="Formulae" NAME="AlterIdFilter">$ALTERID &gt; N</SYSTEM>` optimization with an automatic fallback to full index diff on version mismatch or filter-ignored responses (modeled in simulator fault `IgnoreAlterIDFilter`).
3. Every TDL XML generator in `apps/tally-bridge/internal/tally/` MUST use XML entity escaping (`&gt;`, `&lt;`, `&amp;`) inside `<SYSTEM TYPE="Formulae">` and never wrap TDL filter predicates in `<![CDATA[...]]>`.

### 1.3 Locked Engineering Fix for Phase B2 (`ASM-06`)

Live TallyPrime confirmed `Profit & Loss A/c` uses the `&#4; Primary` (`len=12`, leading `\x04`) sentinel parent instead of a user ledger group. Phase B2 must ensure predefined system ledger handling treats `Profit & Loss A/c` (alongside `Cash`) without failing parent-group lookup.

---

## 2. Go Bug Fixes & Synthetic Tally Simulator (`apps/tally-bridge`)

### 2.1 Four B0b Bug Fixes Completed (TDD)

1. **HTTP status checking (`apps/tally-bridge/internal/bridge/client.go`)**: `PollSelected` now inspects `resp.StatusCode >= 300` and returns a structured HTTP status error instead of unmarshaling error pages silently.
2. **GSTIN tag compatibility (`apps/tally-bridge/internal/tally/client.go`)**: `getGSTINFromTaxUnit` checks both `<GSTREGNUMBER>` and `<GSTIN>`.
3. **Adaptive voucher chunking (`apps/tally-bridge/cmd/dump/main.go`)**: extracted `dumpVouchers` to call `client.ExportVouchersAdaptive`, avoiding oversized single-window voucher exports on large companies.
4. **Cross-platform OS reporting (`apps/tally-bridge/main.go`)**: extracted `buildPairRequest` using `currentOS()` (`runtime.GOOS`) instead of a hardcoded OS literal.

### 2.2 Go Tally Simulator (`apps/tally-bridge/internal/simulator/`)

- `fixtures.go`: 100% synthetic companies (`Synthetic Alpha Mfg Pvt Ltd`, `Synthetic Beta Services`), all 11 master types, synthetic GSTINs (`27SYNTH0000A1Z5` style), synthetic vouchers, `&#4; Primary` sentinel for `Profit & Loss A/c`, zero real client tokens.
- `simulator.go`: Stateful HTTP XML server supporting:
  - Read-only `Export` collections (`Company`, all 11 Master types, `Voucher` date-window + voucher-type filters).
  - Real-Tally-matched TDL formula behavior: honors XML-entity-escaped `$ALTERID &gt; N`, silently ignores `<![CDATA[...]]>`.
  - Write-back (`IMPORT`) Create / Alter / Cancel preserving `<REMOTEID>` (`CORIDAWN_REF:...` loop-prevention contract for B6) and monotonically incrementing `ALTERID`.
  - Fault-injection toggles: `Closed`, `DropAfterRequests`, `LargeMultiDayBytes`, `UTF16LE`, `IncludeCMPINFONoise`, `IgnoreAlterIDFilter`.
- `simulator_test.go`: Unit & integration coverage for collections, entity-escaped vs CDATA `$ALTERID`, stateful Create/Alter/Cancel, and fault injection.

---

## 3. `OQ-02` Research: Azure Trusted Signing (Azure Artifact Signing) Eligibility

- **Service name & status**: Microsoft **Azure Trusted Signing** (rebranded **Azure Artifact Signing**).
- **Eligibility finding**: Microsoft restricts _Public Trust_ Identity Validation for Azure Artifact Signing to organizations registered in supported countries/regions (United States, Canada, EU member states, United Kingdom, Australia, New Zealand, Japan, South Korea, Singapore, Switzerland, Norway, Israel). **India-registered legal entities are NOT supported** for Azure Artifact Signing Public Trust as of December 2026 verification.
- **Locked Beta & Pre-GA Plan (`OQ-02`)**:
  - **Private Beta**: Ship unsigned Windows binary (`tally-bridge.exe`) at `$0` signing spend, paired with an in-app `"More info -> Run anyway"` SmartScreen guide and a clean-Windows Defender false-positive UAT verification item in `docs/bridge-v2/UAT_CHECKLIST.md`.
  - **Pre-GA Requirement**: Before public GA, either purchase a traditional OV/EV code-signing certificate from a supported CA (e.g., DigiCert, Sectigo, GlobalSign, or eMudhra) or check whether Microsoft has opened Azure Artifact Signing Public Trust to India-registered entities.

---

## 4. Mandatory CI Privacy Gate (`scripts/check-privacy.mjs`)

- Added `pnpm check:privacy` (`scripts/check-privacy.mjs`), unit tests in `packages/config/__tests__/check-privacy.test.mjs`, and wired into `pnpm lint` (`package.json`) and `.github/workflows/ci.yml` (`checks` job + new Linux `go` CI job running `go vet ./...` and `go test -race -count=1 ./...`).
- Enforces:
  - `0` `.900` binary Tally data files anywhere in the repository.
  - `0` real client/demo company names outside the frozen pre-B0b documentation allowlist.
  - `0` unapproved GSTINs/PANs (new fixtures must use `SYNTH0000A` / `DUMMY0000A` / `AAAAA0000A` placeholders; legacy non-bridge test fixtures locked via SHA-256 hash allowlist).
  - `0` real personal emails or non-synthetic mobile numbers inside `apps/tally-bridge/`, `docs/bridge-v2/`, `bridge*` tests, and `.xml` dumps.
