# Tally Bridge v2 — Technical & Product Architecture Plan (`BRIDGE_V2_PLAN.md`)

**Executive Summary:** Tally Bridge v2 upgrades `apps/tally-bridge` from a one-shot onboarding CLI into a signed, outbound-only Windows tray/service agent that pairs cleanly with Coridawn, performs initial and incremental TallyPrime syncs over HTTPS short-polling (Vercel Hobby compatible), stages raw gzipped XML into Postgres under `FORCE ROW LEVEL SECURITY`, runs a 14-rule deterministic validation gate + Trial Balance tie-out before touching the accounting kernel, and surfaces plain-language status, diff previews, 1-click fixes, and reversible atomic batches inside Polaris v2 UI (`/settings/bridge` + unified onboarding). **Release 1** ships Tally -> Coridawn; **Release 2** adds flagged Coridawn -> Tally write-back after owner certification on a cloned `ISP_` test company.

---

## 0. Unresolved ASSUMPTIONS Register

Every TallyPrime protocol claim below is tagged **`[VERIFIED]`** (citing repo code, `docs/import-tally.md`, or fetched official TallyHelp docs) or **`[ASSUMPTION]`** in this register.

| ID       | Assumption                                                                                                                                                                                                                                                       | Risk       | Validation Task                                                                                                                                         | Owner / Phase   |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `ASM-01` | Inline TDL `<SYSTEM TYPE="Formulae" NAME="AlterIdFilter"><![CDATA[$ALTERID > N]]></SYSTEM>` works reliably on TallyPrime 3.x–6.x for both Masters and Vouchers (note: on 2026-10-29, `$Date` TDL filter silently returned 0 rows per `docs/import-tally.md:184`) | **High**   | Run live XML probe against `NBT Group (100000)` and `Nav Bharat Trading Corporation (900005)` in Phase `B0`; keep lightweight index-diff fallback ready | Eng / `B0`      |
| `ASM-02` | `ALTERID` increments monotonically on every master or voucher alter/cancel inside a company, and does not reset silently on normal edits (may reset on Tally Rewrite/Split/Backup restore)                                                                       | **Medium** | Test create, alter, cancel, and company-split/rewrite behaviour against test company in `B0`; detect `maxAlterId < cursor` as reset trigger             | Eng / `B0`      |
| `ASM-03` | `MASTERID` and `GUID` remain stable across TallyPrime sessions; `GUID` is unique per object within a company except rare copy/split edge cases                                                                                                                   | **Medium** | Verify `GUID` + `MASTERID` uniqueness across all 3 live test companies in `B0`                                                                          | Eng / `B0`      |
| `ASM-04` | Outbound `<VOUCHER ACTION="Create                                                                                                                                                                                                                                | Alter      | Cancel">`with`<REMOTEID>CORIDAWN_REF:<uuid></REMOTEID>`preserves`<REMOTEID>` on subsequent exports for loop prevention                                  | **High**        | Test round-trip write + re-export on cloned `ISP_` company in `B6` (fallback: match `<NARRATION>` tag `[CD:<shortId>]` + `bridge_entity_map`) | Eng / `B6` |
| `ASM-05` | TallyPrime 3.x–6.x Silver allows local HTTP XML requests on `localhost:9000` without blocking UI when throttled at `>= 150ms` and `<= 25 MB` per response                                                                                                        | **Low**    | Load-test `Nav Bharat Trading Corporation - PG (900004)` / simulator in `B0` & `H`                                                                      | Eng / `B0`, `H` |
| `ASM-06` | `Profit & Loss A/c` root-level ledger has no `<PARENT>` in Tally XML exports (`docs/import-tally.md:172-174`) across all TallyPrime editions                                                                                                                     | **Low**    | Confirmed in `Nav Bharat Trading Corporation (Demo)`; verify across `100000`, `900004`, `900005` in `B0`                                                | Eng / `B0`      |
| `ASM-07` | Tally Solutions EULA/ToS permits user-initiated local XML/HTTP integration on the customer's licensed TallyPrime workstation                                                                                                                                     | **Medium** | Owner legal/ToS review prior to public marketing or GA                                                                                                  | Owner / Pre-GA  |

---

## 1. DECISIONS Register

| ID       | Decision                                 | Options Considered                                                                                                                                                                 | Choice                                                                                   | Why                                                                                                                                                              | Accepted Failure Mode                                                                           |
| -------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `DEC-01` | Agent location & direction of connection | (A) Local Go agent, outbound HTTPS; (B) Browser `fetch("http://localhost:9000")`; (C) Cloud VPN/ngrok tunnel; (D) Server-direct (`apps/app/src/app/api/erp-bridge/tally/route.ts`) | **(A) Local Go agent, outbound-only HTTPS**                                              | Works from Vercel cloud (`bom1`), survives browser mixed-content/PNA blocks, no inbound firewall ports, runs scheduled background syncs without open browser tab | Requires Windows binary install (~15 MB) & code signing before GA                               |
| `DEC-02` | Agent -> Cloud transport on Vercel Hobby | (A) Adaptive HTTPS short-polling; (B) WebSockets; (C) Long-polling 55s                                                                                                             | **(A) Adaptive HTTPS short-polling** (5s active / 30s idle / 60s Tally offline + jitter) | Vercel Hobby has no WebSockets, `maxDuration: 60` (`apps/app/vercel.json:9`), and Supavisor `:6543` cannot hold idle DB slots; 0 extra paid services             | Up to 30s pickup latency for manual "Sync Now" when idle (mitigated by 5s active mode)          |
| `DEC-03` | Browser -> Cloud realtime updates        | (A) Bounded 45s SSE + 3s poll fallback; (B) Unbounded SSE (`work/stream` style); (C) Pure polling                                                                                  | **(A) Bounded 45s SSE + 3s poll fallback**                                               | Mirrors proven `capture/sessions/[id]/stream/route.ts:52` pattern; never hits Vercel 60s hard timeout; degrades cleanly under Cloudflare proxy                   | Reconnects every 45s while Bridge tab is open                                                   |
| `DEC-04` | Job queue & locking mechanism            | (A) Postgres tables + `FOR UPDATE SKIP LOCKED` short tx; (B) Session advisory locks (`tick.ts:72`); (C) Paid Redis/QStash                                                          | **(A) Postgres + `FOR UPDATE SKIP LOCKED` short tx**                                     | Zero new paid infra; works safely through Supavisor `:6543` transaction pooling (`docs/deploy/DATABASE.md:6`) with `FORCE RLS`                                   | High-frequency polling (>1,000 concurrent online agents) will need Pro/QStash trigger in future |
| `DEC-05` | Release 1 vs Release 2 sync direction    | (A) R1 Tally->Coridawn, R2 bidirectional; (B) Day-1 bidirectional                                                                                                                  | **(A) R1 Tally->Coridawn, R2 Coridawn->Tally behind flag**                               | Prevents silent double-posting or corrupting live customer Tally books before cursor/loop/deletion semantics are field-proven                                    | Users needing Tally write-back wait for R2 (`B6`)                                               |
| `DEC-06` | Silent opening balance auto-plug         | (A) Auto-plug (`autoBalanceOpening: true` in `api/import/[jobId]/run/route.ts:110`); (B) Explicit user action (`UR-006`)                                                           | **(B) Remove silent auto-plug; explicit user CTA**                                       | Complies with `UR-006` (`docs/ca-signoff.md:91`) and `docs/PARITY.md:31`; prevents hidden suspense postings                                                      | Users with imbalanced Tally openings must click "Park difference in Suspense A/c"               |
| `DEC-07` | Tally.ERP 9 live agent support           | (A) Support Tally.ERP 9 in agent; (B) TallyPrime 3.x–6.x only for live agent, XML upload for ERP 9                                                                                 | **(B) Live agent = TallyPrime only; ERP 9 = XML upload**                                 | ERP 9 rejects `TALLYREQUEST=Export TYPE=Collection` or diverges in TDL (`docs/import-tally.md:141`); saves testing matrix                                        | ERP 9 users must export XML manually and upload in Import Hub                                   |
| `DEC-08` | Default batch approval mode              | (A) `manual` (default); (B) `auto_valid` on day 1                                                                                                                                  | **(A) `manual` default; opt-in `auto_valid` with value cap**                             | Protects ledger integrity during onboarding & early syncs; matches `CAS-021` human-confirmation ethos                                                            | Requires user click in Approval Inbox until they enable Auto-Approve                            |

---

## 2. What We Are NOT Building Now (Out of Scope)

1. **Tally.ERP 9 live agent support** (file upload only).
2. **macOS or Linux desktop bridge agents** (TallyPrime is Windows-only; `runtime.GOOS` tracked for dev/simulator tests only).
3. **Direct `.900` / `.tsf` / `.sav` binary reading** (prohibited by `UR-001`, `docs/ca-signoff.md:47-51`).
4. **Payroll (`attendance`, `payroll` pay sheets), Budgets, Scenarios/Reversing Journals overlays, or Bank Reconciliation Statement (BRS) auto-sync** (`docs/import-tally.md:107-116`).
5. **E-Invoice IRN / E-Way Bill portal submission** (all statutory live flags stay `OFF`).
6. **Custom TDL plugin deployment inside customer Tally** (zero `.tcp`/`.tdl` file installation; inline XML TDL requests only).
7. **Automated hard deletion of posted Coridawn vouchers** (cancellations/deletions always map to `reverseVoucher()` via `packages/kernel`, `CAS-008` / `CAS-015`).

---

## 3. (a) Architecture

### Alternative Comparison

| Criterion                              | Local Go Agent (Outbound HTTPS) **[CHOSEN]** | Browser-Direct (`fetch localhost:9000`)                     | Server-Direct (`erp-bridge/tally`)   | Cloud Tunnel / Reverse Proxy |
| -------------------------------------- | -------------------------------------------- | ----------------------------------------------------------- | ------------------------------------ | ---------------------------- |
| Works from Vercel cloud (`bom1`)       | **Yes**                                      | Partial (blocked by HTTPS->HTTP Mixed Content & Chrome PNA) | **No** (`route.ts:59` loopback only) | Yes, high setup              |
| Background scheduled sync (tab closed) | **Yes** (tray/service)                       | **No**                                                      | **No**                               | Yes                          |
| Inbound firewall / NAT changes         | **None**                                     | None                                                        | N/A                                  | Required or relay tunnel     |
| Tally XML >25 MB adaptive split        | **Yes** (`client.go:684`)                    | Browser memory pressure                                     | 60s Vercel timeout                   | 60s Vercel timeout           |
| Security boundary                      | Ed25519 signed + DPAPI key                   | CORS-hostile                                                | Unreachable from cloud               | Exposes port 9000            |

### Transport & Hosting Fit (Vercel Hobby -> Pro Path)

- **Vercel Hobby Constraints (verified `apps/app/vercel.json:3-17`):** Region `bom1`, Node `22.x`, `maxDuration: 60s`, daily cron `"0 5 * * *"` (`/api/internal/jobs/tick`), no WebSockets, Supavisor `:6543` (`prepare: false`, `max: 5` in `packages/db/src/index.ts:115-117`).
- **Agent -> Cloud (Adaptive Short-Polling):**
  - `GET /api/bridge/v2/jobs/next` & `POST /api/bridge/v2/heartbeat`:
    - **Active job / user viewing Bridge page (`active_ui_until > now()`):** every **5s** (±20% jitter).
    - **Normal idle (schedule enabled):** every **30s** (±20% jitter) for heartbeat/job pickup, or **5m** if only scheduled hourly/daily.
    - **Tally closed / offline:** exponential backoff **60s -> 300s** (local `localhost:9000` TCP/GET probe every 15s wakes cloud heartbeat immediately when Tally opens).
- **Browser -> Cloud (Bounded SSE + Poll Fallback):**
  - `GET /api/bridge/v2/stream` mirrors `apps/app/src/app/api/capture/sessions/[id]/stream/route.ts:52`: `maxDuration = 60`, loops `45_000ms` polling Postgres every `1500ms` (with `15_000ms` `: ping`), emits `batch_updated` / `device_status` events, closes cleanly before 60s; client `EventSource` falls back to `3000ms` `GET /api/bridge/v2/status` after 2 errors.
- **Pro-Ready Upgrade Path:** When upgrading to Vercel Pro (`maxDuration: 300s`, hourly/minute crons) or adding Upstash Redis/QStash (`qstash.ts` already exists): agent polling can switch to 25s long-poll or QStash-scheduled sync reminders without changing the Postgres job/batch contract.

### Queue & State in Postgres (Supavisor-Safe)

- **Zero session advisory locks** (fixes `tick.ts:72` pooler hazard). Every queue claim runs inside a `< 200ms` transaction via `FOR UPDATE SKIP LOCKED` on `bridge_sync_job` with `lease_expires_at = NOW() + interval '90 seconds'`.
- All tables enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` (`company_id = current_setting('app.company_id', true)::uuid`), `GRANT SELECT, INSERT, UPDATE, DELETE TO app` (`scripts/db-check.ts:68-98`).

### Agent Packaging, Windows Lifecycle & Code Signing

- **Binary:** Single static Go `1.22+` Windows `amd64` (and `arm64`) binary (`CGO_ENABLED=0`), `< 15 MB`.
- **Execution Modes:**
  1. **Tray App (Default, Silver/Single-User):** Per-user install to `%LOCALAPPDATA%\Coridawn\TallyBridge\` (no UAC admin prompt), `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` autostart, Windows tray icon (`Shell_NotifyIcon`) showing Green (Connected), Amber (Wrong Company / Needs Attention), Grey (Tally Closed / Paused), Red (Auth/Sync Error), with menu: _Open Bridge in Browser_, _Sync Now_, _Pause Sync_, _Diagnostics_, _Quit_.
  2. **Windows Service Mode (Optional, Gold/Server):** `coridawn-bridge.exe --service install` runs under LocalService/dedicated user on the Tally Server machine.
- **Installer & Clean Uninstall:** Inno Setup per-user `.exe` (or WiX `.msi`). Uninstaller stops tray/service, calls `POST /api/bridge/v2/devices/self-revoke` (best effort), wipes `%LOCALAPPDATA%\Coridawn\TallyBridge\`, and removes Run key.
- **Auto-Update:** Checks `GET /api/bridge/v2/releases/latest` every 6h; downloads binary + SHA-256 + Ed25519 manifest signature verified against embedded Coridawn release public key; swaps executable via `.old` rename + health-check rollback if new binary crashes within 30s.
- **Code-Signing Cost Comparison:**

| Option                                 | Approx. Cost                                   | Windows SmartScreen UX                            | Recommendation                                             |
| -------------------------------------- | ---------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------- |
| **Unsigned binary**                    | \$0                                            | "Windows protected your PC" SmartScreen warning   | Internal owner testing (`B0–B5`) **only**                  |
| **Azure Trusted Signing**              | ~\$9.99/mo (US\$120/yr) + org identity vetting | Instant SmartScreen reputation via Microsoft root | **Recommended for Private Beta & GA**                      |
| **EV Authenticode (DigiCert/Sectigo)** | ~\$300–\$600/yr + hardware token/HSM           | Instant SmartScreen reputation                    | Fallback if Azure Trusted Signing unavailable in India org |

### Tally Closed or Wrong Company Behavior

- Bound by `(tally_company_guid, tally_company_name)` in `bridge_company_binding`.
- Every 15s locally, agent runs `Ping()` (`HTTP GET localhost:9000`, `[VERIFIED]`) then `ListCompanies()` (`ISP_Companies`, `[VERIFIED]`).
  - Tally unreachable -> reports `tally_status = 'offline'`, pauses sync jobs cleanly (does not burn retry budget), displays `"TallyPrime is closed — open TallyPrime on this PC to sync."`
  - Tally open, bound GUID/name not loaded -> reports `tally_status = 'wrong_company'` + sanitized list of open company names (`open_companies_json`), refuses to pull or push any record.
  - Bound company loaded -> `tally_status = 'ready'`.

---

## 4. (b) Security Model

### Pairing, Keys, Request Signing & Replay Protection

1. **Device Pairing (Replaces weak `0011:111` `md5(random())` & missing expiry check `0011:161`):**
   - Web user (Owner/Admin only, `writeGate("bridge:pair")`) requests `POST /api/bridge/v2/pair`.
   - Server generates an **8-character Crockford Base32 code** (`40 bits` CSPRNG entropy, e.g. `K7M9-P2XQ`), stores `sha256(code)` in `bridge_pair_session` with `expires_at = NOW() + interval '10 minutes'`.
   - Rate limits: `10 attempts / 15 min` per IP (`consume_pair_claim_rate_limit`, `0017:1-72`) + `5 attempts / 15 min` per company/user.
   - Agent generates an **Ed25519 keypair** locally; stores private key encrypted with **Windows DPAPI** (`CryptProtectData`, `CurrentUser` scope) in `%LOCALAPPDATA%\Coridawn\TallyBridge\device.key.dpapi`.
   - `POST /api/bridge/v2/pair/claim` atomically claims `bridge_pair_session` (`FOR UPDATE SKIP LOCKED`), inserts `bridge_device` (`public_key_pem`, `revoked_at = NULL`), and writes an `audit_log` entry (`BRIDGE_DEVICE_PAIRED`).
2. **Per-Request Signature & Anti-Replay:**
   - Every agent API request carries:
     - `X-Bridge-Device-Id: <uuid>`
     - `X-Bridge-Timestamp: <unix_epoch_seconds>` (server rejects `|now - ts| > 120s` -> `401 BRIDGE_CLOCK_SKEW`)
     - `X-Bridge-Nonce: <uuid_v4>` (inserted into `bridge_request_nonce(device_id, nonce)` with `expires_at = NOW() + 10m`; duplicate -> `401 BRIDGE_REPLAY_DETECTED`)
     - `X-Bridge-Signature: base64(ed25519_sign(METHOD + "\n" + PATH_WITH_QUERY + "\n" + TS + "\n" + NONCE + "\n" + SHA256_HEX(BODY)))`
   - Server verifies device via `SECURITY DEFINER` `get_active_bridge_device(p_device_id UUID)` checking `revoked_at IS NULL`, then verifies Ed25519 signature via Node `crypto.verify`, then executes inside `withTenantTx(sql, device.company_id, device.user_id, ...)` so `FORCE RLS` isolates every query.
3. **Revocation & Stolen Device:**
   - Clicking **Disconnect device** sets `revoked_at = NOW()` immediately (next request within 0ms returns `401 BRIDGE_DEVICE_REVOKED`, agent deletes DPAPI key and stops).
   - **Zero accounting XML is cached unencrypted on disk** in Release 1; local disk holds only DPAPI key + redacted rolling log (`<= 10 MB`).
4. **Least-Privilege Agent API & Payload Protection:**
   - Agent endpoints CANNOT read Coridawn financial reports, list users, or call `postVoucher()` / `commit`. Agent can ONLY heartbeat, claim sync jobs for its bound `company_id`, upload gzipped XML chunks to `bridge_sync_artifact`, and (in R2) fetch explicitly approved `writeback` payloads.
   - **In Transit:** TLS 1.2+ enforced (`validateCloudURL` rejects `http://` outside loopback/`localtest.me`).
   - **At Rest:** `bridge_sync_artifact.payload_gz_enc` stores gzip-compressed XML optionally wrapped with AES-256-GCM (`BRIDGE_PAYLOAD_ENCRYPTION_KEY`, `key_id` for rotation) and is **purged 14 days after batch commit** (or immediately on rollback/delete), while normalized `bridge_sync_item.payload_json` drives auditability.
5. **PII Minimisation in Logs:** Reuse `redactSensitiveForLogs` (`packages/ai/src/sdk/redaction.ts`) in cloud and mirror rules in Go `slog` (mask GSTIN, PAN, bank account numbers, IFSC, phone/email, auth tokens).

### Company-Scoped RBAC (`packages/services/src/security/rbac.ts`)

| Role (`rbac.ts:3-10`)   | `bridge:view` | `bridge:sync_trigger` | `bridge:pair` | `bridge:approve` | `bridge:settings` |
| ----------------------- | ------------- | --------------------- | ------------- | ---------------- | ----------------- |
| `owner`                 | Yes           | Yes                   | Yes           | Yes              | Yes               |
| `admin` / `accountant`  | Yes           | Yes                   | Yes           | Yes              | Yes               |
| `staff` / `member`      | Yes           | Yes (dry-run/stage)   | No            | No               | No                |
| `ca_auditor` / `viewer` | Yes           | No                    | No            | No               | No                |

### STRIDE-Lite Threat Model

| Category                   | Threat                                                     | Mitigation                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Spoofing**               | Rogue client guesses 6-digit code or spoofs device ID      | 8-char Crockford Base32 (40-bit), 10m TTL, `10/15m` IP rate limit, Ed25519 public-key pinning per device                                    |
| **Tampering**              | MITM alters XML chunk or write-back instruction            | TLS 1.2+ mandatory + Ed25519 body SHA-256 signature + `content_hash` verification                                                           |
| **Repudiation**            | Dispute over who approved sync or changed Tally books      | Immutable `audit_log` (`0013`) records `device_id`, `approved_by`, `batch_id`, before/after diffs, and `rolled_back_by`                     |
| **Information Disclosure** | Cross-tenant bleed or stolen PC reading staged Tally data  | `ENABLE` + `FORCE RLS` (`NOBYPASSRLS`), zero local XML cache, DPAPI key encryption, 14-day artifact purge, log PII redaction                |
| **Denial of Service**      | 500k-voucher XML crashes agent or hits 60s Vercel timeout  | Adaptive bisection (`<=25 MB` Tally response), `<=2 MB` gzipped upload chunks, 150ms Tally throttle, circuit breaker (`tally-safety.ts:65`) |
| **Elevation of Privilege** | Compromised agent posts vouchers or `viewer` approves sync | Agent token cannot commit; `writeGate("bridge:approve")` enforces Owner/Admin; R2 write-back gated by flag + `ISP_` guard + approval        |

---

## 5. (c) Sync Engine

### Additive Lane SQL DDL Sketches (`packages/db/migrations/20261201xxxx_bridge_*.sql`)

> All 11 new tables include `company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE` (except `bridge_request_nonce` which links to `bridge_device`), `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, tenant isolation policy `app.company_id::uuid`, `GRANT SELECT, INSERT, UPDATE, DELETE TO app`, and validated FK indexes (`scripts/db-check.ts:68-195`). **Never edit `drizzle/meta/_journal.json`.**

```sql
-- 1. Paired Windows Bridge Devices
CREATE TABLE bridge_device (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  paired_by_user_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  os_version TEXT NOT NULL,
  agent_version TEXT NOT NULL,
  public_key_pem TEXT NOT NULL,
  fingerprint_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online','stale','offline','revoked')),
  tally_status TEXT NOT NULL DEFAULT 'unknown' CHECK (tally_status IN ('ready','offline','wrong_company','unknown')),
  open_companies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_heartbeat_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  revoked_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Short-lived Pairing Codes (40-bit Crockford Base32 hashed)
CREATE TABLE bridge_pair_session (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  device_id UUID REFERENCES bridge_device(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Company <-> Tally Company Binding & AlterID Cursors
CREATE TABLE bridge_company_binding (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES bridge_device(id) ON DELETE CASCADE,
  tally_company_guid TEXT NOT NULL,
  tally_company_name TEXT NOT NULL,
  tally_port INTEGER NOT NULL DEFAULT 9000,
  fy_from DATE,
  books_begin DATE,
  master_alter_id_cursor BIGINT NOT NULL DEFAULT 0,
  voucher_alter_id_cursor BIGINT NOT NULL DEFAULT 0,
  last_full_sync_at TIMESTAMPTZ,
  last_incremental_sync_at TIMESTAMPTZ,
  last_reconcile_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, device_id)
);

-- 4. Per-Company Bridge Settings
CREATE TABLE bridge_company_settings (
  company_id UUID PRIMARY KEY REFERENCES company(id) ON DELETE CASCADE,
  direction TEXT NOT NULL DEFAULT 'tally_to_coridawn' CHECK (direction IN ('tally_to_coridawn','bidirectional')),
  approval_mode TEXT NOT NULL DEFAULT 'manual' CHECK (approval_mode IN ('manual','auto_valid','auto_per_entity')),
  auto_approve_value_cap NUMERIC(18,2) NOT NULL DEFAULT 1000000.00,
  entity_rules_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  conflict_policy TEXT NOT NULL DEFAULT 'quarantine' CHECK (conflict_policy IN ('quarantine','tally_wins','coridawn_wins')),
  schedule_interval_minutes INTEGER NOT NULL DEFAULT 60,
  quiet_hours_start_ist TEXT, -- e.g. '22:00'
  quiet_hours_end_ist TEXT,   -- e.g. '07:00'
  included_voucher_types_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  excluded_groups_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  writeback_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Sync Job Queue (Short-tx FOR UPDATE SKIP LOCKED)
CREATE TABLE bridge_sync_job (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES bridge_device(id) ON DELETE CASCADE,
  binding_id UUID NOT NULL REFERENCES bridge_company_binding(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('initial','incremental','reconcile_deletes','writeback')),
  trigger_source TEXT NOT NULL CHECK (trigger_source IN ('manual','scheduled','onboarding')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','leased','exporting','staging','validating','awaiting_approval','committing','completed','failed','cancelled','expired')),
  lease_expires_at TIMESTAMPTZ,
  cursor_before_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  cursor_after_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_code TEXT,
  error_message TEXT,
  idempotency_key TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, idempotency_key)
);

-- 6. Atomic Approval & Commit Batch
CREATE TABLE bridge_sync_batch (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES bridge_sync_job(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('tally_to_coridawn','coridawn_to_tally')),
  status TEXT NOT NULL DEFAULT 'staging' CHECK (status IN ('staging','validating','ready_for_approval','needs_fixes','approved','committing','committed','rolled_back','rejected')),
  counts_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  validation_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  tie_out_status TEXT NOT NULL DEFAULT 'pending' CHECK (tie_out_status IN ('pending','matched','mismatched','skipped')),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  committed_at TIMESTAMPTZ,
  rolled_back_at TIMESTAMPTZ,
  rolled_back_by TEXT,
  rollback_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Per-Record Staged Item + Validation + Diff
CREATE TABLE bridge_sync_item (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES bridge_sync_batch(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('create','update','cancel','delete_detected','noop')),
  source_key TEXT NOT NULL,
  tally_guid TEXT,
  tally_alter_id BIGINT,
  coridawn_id UUID,
  payload_json JSONB NOT NULL,
  diff_json JSONB,
  payload_hash TEXT NOT NULL,
  validation_status TEXT NOT NULL DEFAULT 'valid' CHECK (validation_status IN ('valid','warning','quarantined','conflict')),
  reason_codes TEXT[] NOT NULL DEFAULT '{}'::text[],
  status TEXT NOT NULL DEFAULT 'staged' CHECK (status IN ('staged','committed','quarantined','skipped','rolled_back')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (batch_id, entity_type, source_key)
);

-- 8. Canonical Tally <-> Coridawn Identity & Origin Map
CREATE TABLE bridge_entity_map (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  tally_guid TEXT NOT NULL,
  tally_master_id BIGINT,
  tally_alter_id BIGINT NOT NULL DEFAULT 0,
  coridawn_id UUID NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('tally','coridawn')),
  last_synced_hash TEXT NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_in_tally_at TIMESTAMPTZ,
  UNIQUE (company_id, entity_type, tally_guid),
  UNIQUE (company_id, entity_type, coridawn_id)
);

-- 9. Encrypted Raw XML Chunks (14-day TTL post-commit)
CREATE TABLE bridge_sync_artifact (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES bridge_sync_job(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  byte_length INTEGER NOT NULL,
  payload_gz_enc BYTEA NOT NULL,
  key_id TEXT NOT NULL DEFAULT 'v1',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (job_id, entity_type, sequence, content_hash)
);

-- 10. Anti-Replay Nonce Cache (10m TTL)
CREATE TABLE bridge_request_nonce (
  device_id UUID NOT NULL REFERENCES bridge_device(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (device_id, nonce)
);

-- 11. Redacted Diagnostics & Technical Event Log
CREATE TABLE bridge_event_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  device_id UUID REFERENCES bridge_device(id) ON DELETE SET NULL,
  job_id UUID REFERENCES bridge_sync_job(id) ON DELETE SET NULL,
  level TEXT NOT NULL CHECK (level IN ('info','warn','error')),
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  meta_redacted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Entity Identity, Initial vs Incremental Sync & Change Detection

- **Initial Sync (`kind = 'initial'`):** Exports 11 master collections in `ENTITY_ORDER` (`account_group -> unit -> currency -> stock_group -> stock_category -> godown -> cost_centre -> voucher_type -> account -> price_list -> stock_item`, `packages/kernel/src/migration/types.ts:5-18`) + adaptive monthly/bisected vouchers (`client.go:684-711`), builds `bridge_entity_map`, records baseline `master_alter_id_cursor = max(ALTERID)` and `voucher_alter_id_cursor = max(ALTERID)`, and runs Trial Balance tie-out (`control:vouchers`, `control:debit`, `control:credit`, `ledger:<name>`).
- **Incremental Sync (`kind = 'incremental'`):**
  - **Primary Strategy (`[ASSUMPTION ASM-01]`):** Inline TDL `<SYSTEM TYPE="Formulae" NAME="AlterIdFilter"><![CDATA[$ALTERID > {cursor}]]></SYSTEM>` on each master collection and `Voucher` collection, fetched in `<= 25 MB` slices (bisected by AlterID range `[cursor+1, mid]` if >25 MB).
  - **Verified Fallback Strategy:** Lightweight index collection fetching only `GUID, ALTERID, MASTERID, DATE` (`< 2 MB` even for 100k records), diffing against `bridge_entity_map.tally_alter_id` locally on the agent, and fetching full objects only for changed dates/ranges.
  - **AlterID Reset Guard (`[ASSUMPTION ASM-02]`):** If Tally's `max(ALTERID) < cursor`, automatically trigger a safe baseline re-index (`reconcile_deletes`) and reset cursors without duplicating existing `GUID` mappings.

### Dependency Ordering, Chunking, Idempotency & Conflict Policy

- **Ordering:** Topological parent-before-child inside hierarchical masters (`account_group`, `stock_group`, `stock_category`, `godown`, `cost_centre`), followed strictly by `ENTITY_ORDER` (`masters` before `vouchers`).
- **Chunking:** Tally HTTP responses capped at `25 MiB` (`client.go:53`, bisected down to 1-day + voucher-type slices); cloud uploads capped at `<= 2 MB` gzipped (`~12–18 MB` raw XML) so each `POST /chunks` completes in `< 8s` (well inside Vercel's `60s` limit).
- **Idempotency Keys:** Chunk upload `UNIQUE (job_id, entity_type, sequence, content_hash)`; staged items `UNIQUE (batch_id, entity_type, source_key)`; job creation `UNIQUE (company_id, idempotency_key)`. Re-sending any chunk or retrying commit is a strict no-op.
- **Conflict Policy Table (Per Entity):**

| Entity                                          | Unchanged in Coridawn (`hash == last_synced_hash`)                                   | Both Modified (`tally_hash != last && coridawn_dirty`) | Default Conflict Action                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Masters (`account`, `stock_item`, `unit`, etc.) | Update metadata safely in batch                                                      | Surface side-by-side diff (`conflict`)                 | **Quarantine** (`conflict_policy` overridable to `tally_wins` or `coridawn_wins`) |
| `draft` Voucher                                 | Update draft in place                                                                | Surface diff                                           | **Quarantine**                                                                    |
| `posted` Voucher                                | Never mutate directly! Stage as `amend` (calls `reverseVoucher` + repost via kernel) | Surface diff + period-lock check                       | **Always Quarantine** (never auto-overwrite posted books)                         |
| Cancelled in Tally (`ISCANCELLED=Yes`)          | Stage `cancel` (`reverseVoucher` in kernel)                                          | Surface conflict                                       | **Always Quarantine** if modified in Coridawn                                     |

### Loop Prevention, Deletions, Encoding, Retries & Resumability

- **Loop Prevention:** Every item computes canonical `payload_hash` (SHA-256 of normalized fields excluding volatile fields like `ALTERID` and `CLOSINGBALANCE`). If `payload_hash == bridge_entity_map.last_synced_hash`, item is `operation = 'noop'` and skipped. For R2 write-back, Coridawn stamps `<REMOTEID>CORIDAWN_REF:<coridawn_id></REMOTEID>` (`[ASSUMPTION ASM-04]`) and sets `origin = 'coridawn'` + `last_synced_hash`; re-exporting from Tally sees matching hash or `CORIDAWN_REF` and never loops back as new.
- **Deletions & Cancellations:**
  - `ISCANCELLED=Yes` on a Tally voucher (`[VERIFIED]`, `tally.ts` / `commit.ts`) stages `operation = 'cancel'` -> executes `reverseVoucher()` via `packages/kernel` (preserving `CAS-015` 8-FY retention and `CAS-008` immutable audit trail).
  - Hard deletions in Tally do NOT emit an `ALTERID` event; instead, a daily/weekly `reconcile_deletes` job pulls `(GUID)` sets per entity, compares with `bridge_entity_map` where `deleted_in_tally_at IS NULL`, and creates `delete_detected` items in Approval Inbox (`"Deleted in Tally — Reverse voucher / archive master?"`).
- **FY, Dates, Number Series & Duplicates:** Dates normalized to `Asia/Kolkata` (`YYYY-MM-DD`); checked against `fiscal_year` (`BOOKSFROM`/`STARTINGFROM`) and `period_lock` (`assertNotPeriodLocked`). Tally voucher numbers map to `custom_voucher_number` (validated against CGST Rule 46(b) 16-char pattern, warning if non-compliant). Purchase duplicates checked via `ux_voucher_purchase_dup_guard` (`kernel.ts:241-245`).
- **XML Encoding & Escaping:** Inbound uses `decodeErpBuffer` (UTF-16 LE/BE + UTF-8 BOM, `xml.ts:61-102`) + `cleanTallyXml` (`&#4; Primary`, `xml.ts:109-148`). Outbound (R2) escapes `& < > ' "` and strips control chars `< 0x20` (except `\t\n\r`).
- **Retries, Poison Messages & Resumability:** Agent retries transient network/5xx with exponential backoff + jitter (`1s, 2s, 4s, 8s, max 60s`). Chunks are checkpointed locally in `%LOCALAPPDATA%\Coridawn\TallyBridge\job_<id>.ckpt` and deduplicated in `bridge_sync_artifact`. Poison records failing 3 processing attempts (`attempts >= 3`) move to `quarantined` with explicit `reason_codes` (never block healthy records in the same batch).

### State Machines

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> leased: Agent polls /jobs/next
    leased --> exporting: Agent starts Tally export
    exporting --> leased: Lease expired / crash recovery
    exporting --> staging: Agent calls /chunks + /complete
    staging --> validating: Validation gate runs
    validating --> awaiting_approval: Batch ready / needs fixes
    awaiting_approval --> committing: Approved (manual or auto_valid)
    committing --> completed: Kernel commit + tie-out ok
    exporting --> failed: Unrecoverable Tally/auth error
    awaiting_approval --> cancelled: Rejected or expired
    completed --> [*]
    failed --> [*]
    cancelled --> [*]
```

```mermaid
stateDiagram-v2
    [*] --> staging
    staging --> validating: All job chunks received
    validating --> ready_for_approval: 0 blockers & 0 conflicts
    validating --> needs_fixes: >=1 quarantined or conflict
    needs_fixes --> validating: User applies 1-click fix / retry
    ready_for_approval --> approved: Manual approve or auto_valid rule
    needs_fixes --> approved: Partial approve (healthy items only)
    approved --> committing: Owner/Admin commit tx
    committing --> committed: Kernel write + audit_log
    committed --> rolled_back: User clicks Undo batch
    ready_for_approval --> rejected: User rejects batch
    needs_fixes --> rejected: User rejects batch
```

### API Contracts (All Requests Zod-Validated)

| Endpoint                                              | Caller & Auth                              | Request Shape                                                                                                                                       | Response (`200`) / Key Errors                                                                              |
| ----------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `POST /api/bridge/v2/pair`                            | Web (Owner/Admin, origin + session)        | `{}`                                                                                                                                                | `{ pairSessionId, code: "K7M9-P2XQ", expiresAt }` (`401`, `403`, `429`)                                    |
| `POST /api/bridge/v2/pair/claim`                      | Agent (Unauth + DB IP rate limit)          | `{ code, deviceName, osVersion, agentVersion, publicKeyPem, fingerprintHash }`                                                                      | `{ deviceId, companyId, companyName, settings }` (`400`, `404`, `409`, `410`, `429`)                       |
| `POST /api/bridge/v2/heartbeat`                       | Agent (Ed25519 signed)                     | `{ tallyStatus, openCompanies: [{name, guid, booksBegin}], agentVersion, activePort }`                                                              | `{ ok, serverTime, pollIntervalSec, boundCompany: {guid, name} \| null, updateAvailable? }` (`401`, `403`) |
| `GET /api/bridge/v2/jobs/next`                        | Agent (Ed25519 signed)                     | Query `?deviceId=...`                                                                                                                               | `204` or `{ jobId, kind, binding, cursors: {masterAlterId, voucherAlterId}, resumeFromSeq }`               |
| `POST /api/bridge/v2/jobs/[jobId]/chunks`             | Agent (Ed25519 + `Content-Encoding: gzip`) | `?entity=...&sequence=N&contentHash=sha256` (<=2 MB gz)                                                                                             | `{ ok, artifactId, stagedCount, skippedCount }` (`409`, `413`, `422`)                                      |
| `POST /api/bridge/v2/jobs/[jobId]/complete`           | Agent (Ed25519 signed)                     | `{ tallyCompanyGuid, maxMasterAlterId, maxVoucherAlterId, counts, collections }`                                                                    | `{ ok, batchId, status, validationSummary }` (`409`, `422`)                                                |
| `POST /api/bridge/v2/jobs/[jobId]/fail`               | Agent (Ed25519 signed)                     | `{ errorCode, message, retryable }`                                                                                                                 | `{ ok }`                                                                                                   |
| `GET /api/bridge/v2/status` & `/stream`               | Web (`readGate("bridge:view")`)            | —                                                                                                                                                   | `{ devices, binding, activeJob, pendingBatchesCount, lastSyncAt, health }` / 45s SSE                       |
| `POST /api/bridge/v2/sync-now`                        | Web (`writeGate("bridge:sync_trigger")`)   | `{ kind: "initial" \| "incremental" \| "reconcile_deletes", idempotencyKey }`                                                                       | `{ jobId, status: "queued" }` (`409` if job active)                                                        |
| `GET /api/bridge/v2/batches/[id]`                     | Web (`readGate("bridge:view")`)            | `?status=all\|valid\|quarantined\|conflict`                                                                                                         | `{ batch, items, reconciliationControls }`                                                                 |
| `POST /api/bridge/v2/batches/[id]/approve`            | Web (`writeGate("bridge:approve")`)        | `{ mode: "all_valid" \| "strict", idempotencyKey, parkOpeningSuspense?: boolean }`                                                                  | `{ ok, committedCounts, tieOutStatus }` (`409`, `422`)                                                     |
| `POST /api/bridge/v2/batches/[id]/undo`               | Web (`writeGate("bridge:approve")`)        | `{ reason }`                                                                                                                                        | `{ ok, reversedVouchers, archivedMasters }` (`409` if referenced)                                          |
| `POST /api/bridge/v2/batches/[id]/items/[itemId]/fix` | Web (`writeGate("bridge:approve")`)        | `{ action: "assign_group" \| "pick_ledger" \| "choose_winner" \| "skip", value }`                                                                   | `{ ok, item }`                                                                                             |
| `PUT /api/bridge/v2/settings`                         | Web (`writeGate("bridge:settings")`)       | `{ direction, approvalMode, autoApproveValueCap, conflictPolicy, scheduleIntervalMinutes, quietHoursStartIst, quietHoursEndIst, writebackEnabled }` | `{ ok, settings }`                                                                                         |
| `GET /api/bridge/v2/writeback/next` & `POST .../ack`  | Agent (Ed25519, R2 flagged)                | Ack: `{ status: "applied" \| "failed", tallyGuid?, tallyAlterId?, error? }`                                                                         | `204` or `{ items: [{id, entityType, action, xmlPayload}] }`                                               |

### Error Taxonomy

| Code                     | HTTP  | Retryable | User-Facing Message                                                        | Remediation                                            |
| ------------------------ | ----- | --------- | -------------------------------------------------------------------------- | ------------------------------------------------------ |
| `BRIDGE_PAIR_EXPIRED`    | `410` | No        | "This pairing code expired. Generate a new code and try again."            | Click "Generate new code"                              |
| `BRIDGE_PAIR_USED`       | `409` | No        | "This pairing code was already used by another device."                    | Generate new code                                      |
| `BRIDGE_DEVICE_REVOKED`  | `401` | No        | "This PC was disconnected from your company."                              | Re-pair from Bridge settings                           |
| `BRIDGE_REPLAY_DETECTED` | `401` | No        | "Duplicate or expired security request rejected."                          | Check Windows clock sync                               |
| `TALLY_OFFLINE`          | `503` | Yes       | "TallyPrime is not responding on port 9000."                               | Open TallyPrime & enable Connectivity -> Server/Both   |
| `TALLY_WRONG_COMPANY`    | `409` | Yes       | "A different Tally company is open. Please open {expected} in TallyPrime." | Switch company in TallyPrime                           |
| `TALLY_CHUNK_TOO_LARGE`  | `413` | Auto      | "Export chunk exceeded 2 MB compressed limit; splitting automatically."    | Agent bisects automatically                            |
| `UNBALANCED_VOUCHER`     | `422` | Fixable   | "Voucher debits and credits do not match."                                 | Edit/fix in Approval Inbox or fix in Tally             |
| `UNKNOWN_PARENT_GROUP`   | `422` | Fixable   | "Parent group '{name}' was not found."                                     | Pick a Coridawn group in 1-click fix                   |
| `UNKNOWN_LEDGER`         | `422` | Fixable   | "Ledger '{name}' does not exist in this company."                          | Create or map ledger in 1-click fix                    |
| `PERIOD_LOCKED`          | `422` | Fixable   | "Date {date} is inside a locked accounting period."                        | Unlock period in Books settings or skip                |
| `FY_NOT_FOUND`           | `422` | Fixable   | "No financial year covers {date}."                                         | Create the financial year in Settings -> Books         |
| `OPENING_IMBALANCE`      | `422` | Fixable   | "Opening balances differ by ₹{diff}."                                      | Fix ledgers or click "Park difference in Suspense A/c" |
| `SYNC_CONFLICT`          | `409` | Fixable   | "Record changed in both Tally and Coridawn since last sync."               | Choose Tally or Coridawn version in Diff Sheet         |
| `NEGATIVE_OPENING_STOCK` | `422` | Fixable   | "Opening stock quantity cannot be negative (AS 2)."                        | Fix quantity in Tally or skip item                     |
| `GSTIN_CHECKSUM_INVALID` | `422` | Warn      | "GSTIN {gstin} failed checksum verification."                              | Review party GSTIN after import                        |
| `WRITEBACK_DISABLED`     | `403` | No        | "Writing back to Tally is turned off for this company."                    | Enable in Bridge Settings (Release 2)                  |
| `POISON_RECORD_DLQ`      | `422` | Manual    | "This record failed 3 times and was moved to needs-attention."             | Inspect error detail & retry or skip                   |

---

## 6. (d) Validation Gate

### "100% Valid" Rulebook (Executed During `validating` Before Any Book Touch)

| #   | Rule                                                                                                      | Severity                                        | Enforcement & Reference                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Balanced double-entry (`sum(debit) == sum(credit)` via `decimal.js`, except `memorandum`/`stock_journal`) | **Blocker**                                     | `previewVoucher`, `packages/kernel/src/index.ts:246-272`                                                                                              |
| 2   | Non-empty accounting lines (`lines.length >= 1`)                                                          | **Blocker**                                     | `createVoucherSchema`, `kernel/src/index.ts:158-200`                                                                                                  |
| 3   | Valid date inside active/open `fiscal_year` and after `period_lock.locked_upto_date`                      | **Blocker**                                     | `assertNotPeriodLocked`, `kernel/src/index.ts:765-801`                                                                                                |
| 4   | All referenced `account_group`, `account`, `unit`, `currency`, `stock_item`, `godown` resolve             | **Blocker**                                     | Topological DAG + `bridge_entity_map` (fixes root `Profit & Loss A/c` special mapping to predefined system ledger `CAS-003` instead of quarantining!) |
| 5   | Party subtree invariant (Debtors under Sundry Debtors, Creditors under Sundry Creditors)                  | **Blocker**                                     | `PARTY_GROUP_MISMATCH`, `types.ts:132-133`                                                                                                            |
| 6   | Non-negative opening stock qty/rate/value (normalizing Tally debit-negative via `abs()`)                  | **Blocker**                                     | `UR-006` (`docs/ca-signoff.md:92`), `NEGATIVE_OPENING_STOCK`                                                                                          |
| 7   | Negative stock policy check (`stock_config.negative_stock`)                                               | **Blocker if `'block'`, Warn if `'warn'`**      | `packages/services/src/stock/postings.ts:923-932`                                                                                                     |
| 8   | Opening Trial Balance equals `0.00` difference (no silent auto-plug!)                                     | **Blocker until user confirms Suspense**        | `UR-006` (`docs/ca-signoff.md:91`), `DEC-06`                                                                                                          |
| 9   | Tally Trial Balance tie-out (`control:vouchers`, `control:debit`, `control:credit`, `ledger:<name>`)      | **Blocker on initial sync**                     | `commit.ts:1833-2101`                                                                                                                                 |
| 10  | GSTIN format & Luhn Mod-36 checksum + State Code match                                                    | **Warning** (allows import, creates Quick-Fix!) | `CAS-001` (`packages/tax/src/gstin.ts:155-208`)                                                                                                       |
| 11  | Voucher number CGST Rule 46(b) 16-char format on tax invoices                                             | **Warning**                                     | `CAS-011` (`kernel/src/index.ts:25-35`)                                                                                                               |
| 12  | Mandatory Tally fields (voucher type, name, valid decimal strings, valid UOM conversion)                  | **Blocker**                                     | `MISSING_NAME`, `INVALID_NUMBER`, `MISSING_PARENT_UNIT`                                                                                               |
| 13  | Duplicate purchase bill guard (`ux_voucher_purchase_dup_guard`)                                           | **Blocker / Conflict**                          | `kernel.ts:241-245`                                                                                                                                   |
| 14  | Mandatory Tally export field check (`GSTDetails` / HSN / currency checks)                                 | **Warning**                                     | Enqueues Quick-Fix issues post-commit                                                                                                                 |

### Staging, Approval Modes, Undo & "NEVER Automated" List

- **Staging & Dry-Run:** Zero rows touch `voucher`, `account`, or `stock_item` until a batch transitions `approved -> committing`. Dry-run preview computes exact counts (`+X new, ~Y updated, !Z conflicts/warnings`) + field-level before/after JSON diff.
- **3 User Modes (`bridge_company_settings.approval_mode`):**
  1. `manual` (**Default**): Every batch waits in Approval Inbox.
  2. `auto_valid`: Auto-commits ONLY if `0 blockers`, `0 conflicts`, `tie_out_status == 'matched'`, `batch_total_value <= auto_approve_value_cap` (default ₹10,00,000), and no `delete_detected`/`cancel` items. Any single exception falls back to `needs_fixes` for the whole batch.
  3. `auto_per_entity`: Per-entity toggles (e.g., auto-approve new Customers/Items, require manual approval for Vouchers).
- **Atomic Batch & Reversible Undo:** Commit runs inside `withTenantTx` (`packages/kernel`). **Undo** reverses all committed vouchers via `reverseVoucher()` (never hard-deletes posted vouchers), soft-archives/deletes unreferenced newly created masters, resets `bridge_entity_map` & cursors back to `cursor_before_json`, and writes `BRIDGE_BATCH_UNDO` to `audit_log`.
- **Explicitly NEVER Automated:**
  1. Overwriting or editing a posted Coridawn voucher silently (requires `reverseVoucher` + explicit human approval).
  2. Deleting/reversing vouchers from `delete_detected` sweeps.
  3. Parking opening balance differences into Suspense (`UR-006`).
  4. Unlocking a closed `fiscal_year` or `period_lock`.
  5. Resolving dual-modified conflicts (`both_modified`).
  6. Filing/transmitting GST returns, e-Invoices, or e-Way bills (`PROD_ENABLED=false`).
  7. Changing company GSTIN, GST registration type, or tax rates on existing posted invoices.

---

## 7. (e) Sync Direction Recommendation

| Aspect            | Release 1: **Tally -> Coridawn** **[RECOMMENDED]**                        | Release 2: **Coridawn -> Tally** (Flagged)                                                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope             | Initial onboarding import + scheduled incremental sync + delete detection | Approved Coridawn vouchers/masters written to Tally via `ACTION="Create\|Alter\|Cancel"`                                                                                                            |
| Risk Profile      | Safe: Coridawn staging + kernel undo protects books; Tally is read-only   | High: Tally has no staging area or batch rollback; XML write errors can trigger blocking Tally UI dialogs (`client.go:431`)                                                                         |
| Guardrails Needed | Ed25519 auth, 14-rule gate, `ALTERID` delta cursor                        | `BRIDGE_WRITEBACK_ENABLED=false` env flag + per-company opt-in + `assertTallyOutboundRequestSafe` (`ISP_` test guard) + `<REMOTEID>` loop prevention + owner certification on cloned `ISP_` company |

**Owner Decision Needed (`OPEN_QUESTIONS.md #1`):** Confirm Release 1 = Tally -> Coridawn, Release 2 = Coridawn -> Tally behind flag.

---

## 8. (f) UX Spec (Polaris v2 + ReUI Design System)

### Strict Design System Constraints (Verified `RECON §7`)

- **Containers:** Use `Frame`, `FrameHeader`, `FrameTitle`, `FrameDescription`, `FramePanel`, `FrameFooter` (`@coridawn/ui/components/ui/frame`). **NEVER import `Card` outside `packages/ui`** (`scripts/ui-lint.ts` `no-card-import`).
- **Components:** `DataGrid` (`@coridawn/ui/components/data-grid`), `Badge` (`@coridawn/ui/components/reui/badge`, `success-light`/`warning-light`/`destructive-light`/`info-light`), `Dialog`/`AlertDialog`, `Accordion`, `Button` (`variant="primary"|"secondary"|"tertiary"`, max 1 `primaryCta` per screen), `Money` (`tabular-nums`), `DateText` (`dd/MM/yyyy`).
- **Styling & Icons:** 100% Hugeicons via `@coridawn/ui/components/ui/icons`; zero `font-mono` in `<main>` (only inside `Code` / `[data-code]` inside Technical Details accordion); zero raw hex / Tailwind stock greys (`scripts/check-colors.mjs`); zero `border-dashed`; every region has Empty (1 CTA), `Skeleton` loading, and inline Error with Retry.

### Screens, Wireframes, States & Copy

1. **Onboarding Wizard Bridge Step (`apps/accounts` Step 3 unified onto Bridge v2):**
   - Replaces removed `StepBridge` cleanly inside `onboarding-wizard.tsx`.
   - **Flow:** (1) Click _"Connect TallyPrime"_ -> shows 8-char code (`K7M9-P2XQ`) + _"Download Coridawn Bridge (Windows)"_ primary CTA + copyable 1-line fallback command. (2) Live SSE status updates: _"Waiting for Bridge..."_ -> _"PC connected — choose your Tally company"_ -> selects from `openCompanies` -> pulls profile & stages initial data into `BridgeSyncEngine` -> transitions to Review step with `"From Tally"` chips.
   - **States:** Code expired (_"Code expired — Generate new code"_), Tally closed (_"TallyPrime isn't open on your PC yet"_ + 4-step F1->Connectivity checklist).

2. **Bridge Status Page (`/settings/bridge` + Command Palette + Home shortcut):**

   ```text
   +------------------------------------------------------------------------+
   | FrameHeader: Tally Bridge          [Badge: Connected]   [Sync now (1°)]|
   | Subtitle: DESKTOP-ACCOUNTS • Company: Nav Bharat Trading • Last: 4m ago|
   +------------------------------------------------------------------------+
   | FramePanel (KPI Strip - 4 cols, tabular-nums):                         |
   | [Synced Today: 42] [Waiting Approval: 3] [Needs Attention: 1] [Mode]   |
   +------------------------------------------------------------------------+
   | FramePanel (Approval Inbox — DataGrid + Filter bar):                   |
   | Tabs: Waiting (3) | Needs Fixes (1) | History                          |
   | Row: Batch #104 • 18 Sales, 2 Ledgers • Valid • [Preview] [Approve]    |
   | Row: Batch #103 • 1 Voucher (Unknown ledger) • [Fix & Retry]           |
   +------------------------------------------------------------------------+
   | FramePanel (Accordion, collapsed by default):                          |
   | > Technical details (Searchable logs, AlterID cursors, Copy diagnostics)|
   +------------------------------------------------------------------------+
   ```
   - **Plain-Language States:**
     - _Empty (Not Paired):_ `"Connect TallyPrime on your office PC"` + CTA `"Connect TallyPrime"`.
     - _Tally Closed:_ Warning `Alert` — `"TallyPrime is closed on DESKTOP-ACCOUNTS. Open TallyPrime to resume syncing."`
     - _Wrong Company:_ Warning `Alert` — `"TallyPrime currently has 'Demo Co' open instead of 'Nav Bharat Trading'. Switch companies in TallyPrime to sync."`
     - _Loading:_ 4-column `Skeleton` KPI strip + 5-row `DataGrid` skeleton.
     - _Error:_ Inline `Alert` with `"Retry"` button.

3. **Approval Inbox, Diff Sheet & 1-Click Fix Suggestions:**
   - Clicking **Preview** opens a right-side `Sheet` or `Dialog` showing summary counts + `DataGrid` of items with `Before` vs `After` column diffs and `Money`/`DateText`.
   - Clicking **Fix & Retry** on a quarantined row shows plain-language diagnosis + 1-click actions: e.g., _"Ledger 'Freight Inward' doesn't exist yet -> [Create under Indirect Expenses] or [Map to existing ledger]"_; _"Conflict: Invoice #402 edited in both apps -> [Keep Tally version] [Keep Coridawn version]"_.

4. **Bridge Settings (`/settings/bridge?tab=settings` or section inside Bridge page):**
   - Direction (`Tally -> Coridawn` active; `Two-way` disabled badge `"Coming in Release 2"` unless flagged), Schedule (`Every 15m / Hourly / Daily / Manual`), Quiet Hours (`22:00 – 07:00 IST`), Approval Mode (`Manual` / `Auto-approve valid batches under ₹10,00,000` / `Per-entity`), Conflict Preference (`Ask me every time` / `Prefer Tally` / `Prefer Coridawn`), Excluded Groups / Included Voucher Types.

5. **Notifications & Technical Details Accordion:**
   - Emits to existing `notification_event` (`packages/services/src/notifications/events.ts:51`) under `system` & `approvals` categories: batch ready for approval, sync failed / needs attention, Tally offline >24h.
   - **Technical Details Accordion (collapsed by default):** Displays `device_id`, `agent_version`, `master_alter_id_cursor`, `voucher_alter_id_cursor`, searchable `bridge_event_log` `DataGrid`, and **"Copy diagnostics"** button (copies redacted JSON bundle to clipboard + `toast`).

### Single-Code-Path Unification (Onboarding + Import Hub + Live Bridge)

```text
  [1] Onboarding Bridge (accounts) ----\
  [2] Onboarding XML/JSON File Upload --+--> BridgeSyncEngine (packages/kernel/src/migration + packages/services/src/bridge)
  [3] Import Hub XML Upload (app) ------/        |--> bridge_sync_artifact -> bridge_sync_item -> 14-rule Validation Gate -> Kernel Commit
  [4] Scheduled Incremental Bridge ----/
  (Deprecate broken server-to-localhost /api/erp-bridge/tally route in Phase B5)
```

---

## 9. (g) Performance Budget

| Metric                                          | 1,000 Vouchers            | 50,000 Vouchers          | 500,000 Vouchers                 | Measurement Method                                                                                                                |
| ----------------------------------------------- | ------------------------- | ------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Time to First Sync (End-to-End)**             | **<= 20 s**               | **<= 6 min**             | **<= 45 min** (resumable chunks) | Harness benchmark against Tally Simulator + `hisab_qa`                                                                            |
| **Incremental Sync Latency (<=50 changes)**     | **<= 5 s** (after pickup) | **<= 8 s**               | **<= 12 s**                      | Simulator incremental run p95                                                                                                     |
| **Upload Chunk Throughput**                     | >= 500 records/s          | >= 500 records/s         | >= 400 records/s                 | Vercel `/chunks` p95 `< 8s` per 2 MB gz chunk                                                                                     |
| **Agent Memory / CPU (Windows)**                | <= 60 MB RSS / <= 3% CPU  | <= 80 MB RSS / <= 8% CPU | <= 120 MB RSS / <= 12% CPU       | Go `pprof` + `runtime.MemStats` under 500k fixture                                                                                |
| **Web UI JS Bundle Delta (`/settings/bridge`)** | <= 25 KB gzipped added    | <= 25 KB gzipped added   | <= 25 KB gzipped added           | `pnpm qa:bundle-check` + Next build output                                                                                        |
| **DB Query p95 & Required Indexes**             | `< 25 ms`                 | `< 40 ms`                | `< 80 ms`                        | `EXPLAIN ANALYZE` on `(company_id, entity_type, tally_guid)`, `(company_id, status, created_at)`, `(batch_id, validation_status)` |

---

## 10. (h) Observability & Support

- **Health Checks:** `GET /api/health` + `GET /api/health/ready` (existing) + `bridge_device.last_heartbeat_at` staleness indicator (`> 3 * pollIntervalSec` = `stale`, `> 10m` = `offline`).
- **Structured Logs & Redaction:** Agent uses Go `log/slog` JSON rolling file (`%LOCALAPPDATA%\Coridawn\TallyBridge\logs\bridge.log`, max 3 × 5 MB). Cloud writes `bridge_event_log` using `redactSensitiveForLogs()`. Never logs XML bodies, GSTINs, PANs, bank accounts, or auth keys.
- **"Copy Diagnostics" Bundle:** `{ generatedAt, appVersion, device: {id, osVersion, agentVersion, tallyStatus}, binding: {tallyCompanyName, masterCursor, voucherCursor, lastSyncAt}, recentEvents: [last 25 redacted bridge_event_log rows], latestBatchSummary }`.
- **Failure Runbook (Top Scenarios):**

| Symptom                             | Diagnosis                                  | Resolution                                                                         |
| ----------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------- |
| Tally unreachable (`TALLY_OFFLINE`) | Tally closed or Port 9000 disabled         | Check `F1 -> Settings -> Connectivity -> Both / 9000` + Windows Defender localhost |
| `TALLY_WRONG_COMPANY`               | Different company loaded in Tally          | Load bound company in TallyPrime (can open multiple in Gold)                       |
| Stuck `leased` job (>90s)           | Agent crashed mid-export                   | Server auto-requeues expired lease (`lease_expires_at < NOW()`) on next poll       |
| Repeated `401 BRIDGE_CLOCK_SKEW`    | PC system clock off by >2 min              | Enable Windows "Set time automatically" (NTP)                                      |
| `OPENING_IMBALANCE`                 | Tally ledger openings Dr != Cr             | Fix in Tally or click "Park difference in Suspense A/c"                            |
| Duplicate `voucher` conflict        | Same voucher number edited in both apps    | Resolve side-by-side in Diff Sheet                                                 |
| `413` / >25 MB Tally response       | Busy single day with thousands of vouchers | Agent splits day by `VOUCHERTYPENAME` (`Sales`, `Purchase`, etc.)                  |
| `alter_id_cursor` jumped backwards  | Tally company restore/rewrite              | Agent triggers baseline `reconcile_deletes` & resets cursor safely                 |
| Quarantine rate >10%                | Missing groups/ledgers in Tally            | Use bulk `AccountGroupPicker` in Inbox & Retry                                     |
| Agent update crash loop             | Bad binary swap                            | Auto-updater detects exit <30s and restores `.old` executable                      |

---

## 11. (i) Test Strategy & Test-Company Certification

1. **Tally Simulator (`apps/tally-bridge/internal/simulator/`):** Deterministic Go HTTP server listening on an ephemeral localhost port, serving golden XML fixtures + supporting stateful AlterID bumps, `Action=Create/Alter/Cancel` (R2), fault injection (Tally closing mid-batch, >25 MB payloads, `&#4; Primary`, UTF-16 LE, `<CMPINFO>` counters).
2. **Golden XML Corpus:** Real sanitized exports from TallyPrime (`tally-sample.ts` + anonymized `Nav Bharat` structures).
3. **Property Tests (`fast-check` in `packages/kernel`):** Random unbalanced lines, negative stock, FY boundaries, GSTIN checksums, debit-negative reversals -> verify 14-rule gate never passes an invalid voucher.
4. **Idempotency & Replay Tests:** Replay identical chunks, duplicate nonces (`401`), out-of-order chunks, and crash-after-chunk-N resume.
5. **Chaos Matrix:** Kill agent mid-export, drop network mid-upload, close Tally mid-job, concurrent `approve` double-click -> assert zero duplicate ledger rows and 100% Trial Balance integrity.
6. **Multi-Tenant `FORCE RLS` Tests:** Two companies as `app` role (`NOBYPASSRLS`) verifying `bridge_*` cross-tenant reads/writes are denied.
7. **Load Tests:** Synthetic 50k and 500k voucher XML stream validating agent RSS `<= 120 MB` and DB commit batching.
8. **Playwright E2E Flows:** Pair -> simulate sync -> preview diff -> 1-click fix -> approve -> verify ledger & undo batch.
9. **Owner-Run Live Test Company Certification Checklist:**
   - **Approved Test Companies (`D:\tally-prime-test-data\companies\Live`):** `NBT Group (100000)`, `Nav Bharat Trading Corporation - PG (900004)`, `Nav Bharat Trading Corporation (900005)` (read-only XML port `9000` ONLY — never open `.900` files).
   - **R1 Checklist:** Ping -> Pair -> Initial import of all 3 test companies -> 100% Trial Balance tie-out (`control:vouchers`, `debit`, `credit`, per-ledger closing) -> Alter 1 ledger + add 1 voucher in Tally -> Incremental sync picks up exact delta -> Cancel voucher in Tally -> Incremental sync stages reversal -> Approve & Undo cleanly.
   - **R2 Checklist (`B6`):** Clone `900005` as `ISP_NavBharat_Test` -> Enable `BRIDGE_WRITEBACK_ENABLED` -> Push 1 Sales + 1 Receipt -> Re-sync confirms zero loop duplication.

---

## 12. (j) Compatibility & Legal/ToS

| Tally Edition / Version                                      | Status                  | Notes                                                                                   |
| ------------------------------------------------------------ | ----------------------- | --------------------------------------------------------------------------------------- |
| **TallyPrime 3.x / 4.x / 5.x / 6.x (Silver - Single User)**  | **Supported (R1 & R2)** | Localhost `:9000` on same PC; 150ms throttle avoids UI freeze (`[VERIFIED]` on 5.x)     |
| **TallyPrime 3.x / 4.x / 5.x / 6.x (Gold - LAN Multi-User)** | **Supported (R1 & R2)** | Install agent on server/workstation hosting company; supports Windows Service mode      |
| **TallyPrime Server**                                        | **Supported**           | High concurrency; same XML/HTTP port `:9000`                                            |
| **Tally.ERP 9**                                              | **OUT for Live Agent**  | Supported via manual XML export file upload only (`DEC-07`, `docs/import-tally.md:141`) |

- **Required Tally Settings (`main.go:6-11`):** `F1 (Help) -> Settings -> Connectivity -> TallyPrime acts as: Both (or Server)`, `Port: 9000` (configurable), target company open/loaded.
- **Legal / ToS Flags for Owner (`OPEN_QUESTIONS.md #4`):** Confirm Tally Solutions EULA compatibility for automated customer-initiated XML sync over port 9000, add nominative trademark disclaimer (_"Tally and TallyPrime are trademarks of Tally Solutions Pvt. Ltd.; Coridawn is not affiliated with Tally Solutions"_), and update Terms/Privacy Policy to cover local Windows agent diagnostics.

---

## 13. Top-15 Risk Register (Ranked by Impact × Likelihood)

| Rank | Risk                                                                                   | Impact   | Likelihood | Score        | Mitigation                                                                                                  |
| ---- | -------------------------------------------------------------------------------------- | -------- | ---------- | ------------ | ----------------------------------------------------------------------------------------------------------- |
| 1    | `$ALTERID > N` TDL filter silently returns 0 rows on some TallyPrime builds (`ASM-01`) | High     | High       | **Critical** | Validate in `B0` on all 3 test companies; implement lightweight `(GUID, ALTERID, DATE)` index-diff fallback |
| 2    | Sync loop re-imports Coridawn-written vouchers in R2 (`ASM-04`)                        | High     | Medium     | **High**     | Canonical `payload_hash` check + `bridge_entity_map.origin` + `<REMOTEID>CORIDAWN_REF:...</REMOTEID>`       |
| 3    | Unsigned `.exe` blocked by Windows SmartScreen / Defender                              | High     | High       | **High**     | Budget Azure Trusted Signing (~\$9.99/mo) before external beta                                              |
| 4    | Tally freezes or throws modal dialog during heavy export (`client.go:431`)             | High     | Medium     | **High**     | Verified `FETCH` lists only, `150ms` throttle, `25 MB` cap, circuit breaker, quiet hours                    |
| 5    | Hard-deleted Tally vouchers go unnoticed                                               | High     | Medium     | **High**     | Scheduled `reconcile_deletes` GUID-set sweep surfacing `"Deleted in Tally"` alerts                          |
| 6    | Opening balance difference silently plugged (`commit.ts:2443`)                         | High     | Medium     | **High**     | Remove `autoBalanceOpening: true` default in `B2`; require explicit Suspense button (`UR-006`)              |
| 7    | Vercel 60s timeout or Supavisor `:6543` pooler exhaustion                              | High     | Medium     | **High**     | `<=2 MB` gz chunks, short `<200ms` tx, no session advisory locks, bounded 45s SSE                           |
| 8    | Cross-tenant data leak on new `bridge_*` tables                                        | Critical | Low        | **High**     | `ENABLE` + `FORCE RLS`, `NOBYPASSRLS` `app` role, automated 2-company isolation tests                       |
| 9    | Weak pair token / non-expiring token (`0011:111, 161`)                                 | High     | Medium     | **High**     | Replace with 40-bit Crockford code + Ed25519 keypair + strict `expires_at` + replay nonce                   |
| 10   | `account_opening_bill` Dr/Cr inversion (`commit.ts:948`)                               | Medium   | High       | **High**     | Fix sign normalization in `B0`/`B2` and assert against live company with non-zero bills                     |
| 11   | Broken `/api/erp-bridge/tally` phase IDs used in prod (`import-hub-screen.tsx:216`)    | High     | Medium     | **Medium**   | Deprecate & route all live sync through unified Bridge v2 engine in `B5`                                    |
| 12   | Clock skew on customer Windows PC breaks HMAC/Ed25519                                  | Medium   | Medium     | **Medium**   | ±120s window + explicit `BRIDGE_CLOCK_SKEW` error telling user to sync Windows time                         |
| 13   | Duplicate `source_guid` or missing `GUID` on custom Tally records                      | Medium   | Medium     | **Medium**   | Deterministic fallback `source_key`, unique constraints per batch, duplicate detector                       |
| 14   | Auto-updater bricks agent on customer PC                                               | Medium   | Low        | **Medium**   | Ed25519 manifest signature + SHA-256 + 30s health check rollback to `.old`                                  |
| 15   | Legal/EULA or trademark complaint from Tally branding                                  | Medium   | Low        | **Low**      | Owner legal review + nominative disclaimer before public launch                                             |
