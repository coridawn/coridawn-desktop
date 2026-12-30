# Universal Capture — Phase 0 RECON

- **Date:** 2026-11-29
- **Base branch / commit:** `feat/workhub` at `4697ceea` (`fix(test): reuse seeded NOS unit in step7 concurrency test`)
- **Working tree state at recon:** Dirty — 14 uncommitted modified files and 1 deleted `{` file exist on `feat/workhub` (UI/workhub WIP unrelated to capture). **No uncommitted files were touched during Phase 0.**

---

## 1. Governance, Statutory & Blocker Baseline

| File                        | Observed State & Key Line References                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/STATE.md`             | Session state log (note: prompt refers to `STATE.md`; repo path is `docs/STATE.md`). Records release merge `main` at `2026-11-03`, `qa:doctor` (20/20 Drizzle, 12/12 early lane migrations, 55 company tables with `ENABLE` + `FORCE ROW LEVEL SECURITY` at that time), R3 Tally Bridge RLS fix (L43-56), and `docs/RESUME.md` reference (L277).                                                                                                                                |
| `docs/ca-signoff.md`        | §0.1 Authorized Gate Statuses (L14-26): `AI-VERIFIED` → `ENGINEERING-VERIFIED` → `AI-CA-INTERIM-APPROVED` → `CA/CMA-REVIEWED` → `PRODUCTION-APPROVED`; explicitly forbids claiming final human sign-off without a recorded human review (L25) and keeps `prod_enabled = false`. `UR-001..006` resolved (L42-92); `CAS-001..015` at `AI-CA-INTERIM-APPROVED` & `ENGINEERING-VERIFIED` (L98-264); `CAS-016..020` at `AI-VERIFIED` (L265-306); Summary Sign-Off Matrix (L309-332). |
| `docs/ca-interim-review.md` | Dated `2026-11-02` (L5), 269 lines. Covers `UR-001..006` and `CAS-001..015`. **Note:** still uses legacy header wording `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` (L8, L83, L253). New 2026-11-29 rulings (`CAS-021..030`) will strictly use `AI-CA-INTERIM-APPROVED` per `docs/ca-signoff.md` §0.1.                                                                                                                                                                            |
| `docs/QA/BLOCKED.md`        | Active rows: credentials (`BLK-001..006`, L9-16), statutory/human (`BLK-010..017`, L20-29), hardware/data (`BLK-020..022`, L33-37), and `BLK-030` (`RESOLVED`, L43). `BLK-013..017` carry `"unblocked by interim review, scheduled post-merge"` and await fetched sources + code/test wiring before per-row retirement.                                                                                                                                                         |

---

## 2. Architecture Recon (with File Paths & Line Refs)

### 2.1 Tally Bridge Pairing & Ephemeral Token Pattern

- **Atomic claim & RLS:** `packages/db/drizzle/0011_bridge_pair_rls_fix.sql`
  - Replaces monolithic policy with `bpc_auth_user` (`FOR ALL`, `app.user_id`) and `bpc_bridge_read_unclaimed` (`FOR SELECT`, `is_used = false AND expires_at > NOW() AND current_setting('app.user_id', true) = ''`) (L43-60).
  - `claim_bridge_pair_code(TEXT, TEXT, TEXT, INT)` (`SECURITY DEFINER`, `VOLATILE`, `GRANT EXECUTE ... TO app`, L66-141) locks candidate row with `FOR UPDATE SKIP LOCKED` (L90-93), returns `not_found | already_used | expired | ok`, creates `import_job`, marks code used.
  - `get_import_job_by_token(UUID, TEXT)` (`SECURITY DEFINER`, `STABLE`, `RETURNS SETOF import_job`, `GRANT EXECUTE ... TO app`, L150-166).
  - **Hardening note:** `0011` used `SET search_path = public` (L81, L155), whereas `0016` improved to `SET search_path = pg_catalog, public`. New capture `SECURITY DEFINER` functions will use `SET search_path = ''` with fully schema-qualified table/function references and `REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO app`.
- **Rate limiting:** `packages/db/drizzle/0016_pair_claim_rate_limit.sql` (updated in `0017_pair_claim_rate_limit_gc.sql`)
  - `public.api_rate_limit_bucket` (`REVOKE ALL ... FROM PUBLIC, app`, L1-10) + `public.consume_pair_claim_rate_limit(p_identity_hash TEXT)` (L12-86): enforces 10 attempts / 15 min per HMAC-hashed IP and 600 attempts / 1 min globally, with periodic GC.
- **API route pattern:** `apps/accounts/src/app/api/onboarding/pair/claim/route.ts` (L14-144) derives `identityHash` via `createHmac("sha256", BETTER_AUTH_SECRET)` (L14-21), enforces DB rate limit returning `429` + `Retry-After` (L61-69), validates body via Zod, then invokes `claim_bridge_pair_code`.
- **Transaction helpers:** `packages/db/src/index.ts` exports `withTenantTx` (L192-209, sets `app.company_id` + `app.user_id`) and `withUserTx` (L216-230, sets `app.user_id` only).

### 2.2 4-Stage Import Pipeline & Duplicate Engine

- **Duplicate normalization & constraints:** `packages/db/migrations/202611261910_workhub_m1-duplicate-guard.sql`
  - `public.norm_dup_key(raw text)` (L10-48): strips zero-width chars, folds Devanagari digits, folds `&` → `and`, normalizes punctuation and numeric+unit pairs, collapses whitespace.
  - `public.norm_dup_id(raw text)` (L50-68): uppercases and strips non-alphanumerics (used for SKUs/barcodes).
  - `duplicate_override_log` (L71-102): append-only (`GRANT SELECT, INSERT ... TO app`), `ENABLE` + `FORCE ROW LEVEL SECURITY`.
  - `duplicate_index_status` (L105-118) + partial unique indexes including `ux_stock_item_company_norm_barcode_active` on `("company_id", public.norm_dup_id("barcode")) WHERE "is_active" = true AND "barcode" IS NOT NULL AND public.norm_dup_id("barcode") <> ''` (L198-215).
- **Review pipeline & UI:**
  - `packages/services/src/duplicates/import-review.ts` (L21-93): defines `ImportReviewBucket` (`ready | exact_duplicate_existing | duplicate_in_file | similar_existing | invalid`), `ImportRowResolutionAction` (`create | skip | update_existing | create_anyway`), and candidate extraction (`extractCandidateFromMappedValues`, L125-140+).
  - `apps/app/src/app/(shell)/settings/duplicates/page.tsx` (L1-23), `apps/app/src/app/api/duplicates/check/route.ts`, and `apps/app/src/app/(shell)/import/[jobId]/import-centre-view.tsx`.

### 2.3 `packages/tax` & GST Services

- **GSTIN & state master:** `packages/tax/src/gstin.ts`
  - `GST_STATES` (L10-50): 39 entries (`01`–`38` + `97`; legacy `25` and `28` included). **Gap:** `99` (Centre Jurisdiction / Other Country per `CAS-002`) is present in DB seed/spec but absent from `GST_STATES` in `gstin.ts`.
  - `UTGST_STATE_CODES` (L63-70): `04, 26, 31, 35, 38, 97`; `isUtgstStateCode` (L72-75).
  - `calculateGstinChecksum` (L91-120): Luhn Mod-36 checksum.
- **Tax engine:** `packages/tax/src/engine.ts` (`createTaxEngine`, L66-298) uses `decimal.js` (`ROUND_HALF_UP`, L35-36), handles composition/unregistered/SEZ/export rules, and requires explicit owner-selected `taxRateId` rows (`packages/services/src/gst/rates.ts` `loadTaxRates`, L21-51).
- **TDS/TCS:** `packages/tax/src/tds-tcs.ts`.
- **E-invoice & HSN:** `packages/services/src/gst/einvoice-schema.ts` currently hardcodes `NIC_EINVOICE_SCHEMA_VERSION = "1.03"` (L8). `packages/db/src/seeds/hsn-sac.ts` (L1-60+) seeds `OFFICIAL_HSN_SAC_SEED` with `effectiveFrom` / `effectiveTo` / `notificationRef`; `packages/services/src/stock/hsn-suggestions.ts` provides cached HSN retrieval + suggestion scoring.
- **Package layout:** `packages/tax/src/` is currently flat (`index.ts`, `gstin.ts`, `engine.ts`, `tds-tcs.ts`); there is no `packages/tax/in/*` directory yet.

### 2.4 `packages/ai` & `packages/services/src/ai`

- **Provider router:** `packages/ai/src/router.ts` (`AiProviderRouter`, L40+) wires Vertex AI → Gemini (`GEMINI_API_KEY`, Flash models) → OpenAI-compatible → `LocalFallbackAdapter` (L59-160+), honoring `AI_PROVIDER_KILL_SWITCH` (L82-88).
- **PII masking & sanitization:**
  - `packages/ai/src/masking.ts` (`createMaskingVault`, `maskText`, `maskStructuredValue`, `unmaskText`, L15-120+): regex-masks GSTIN, PAN, email, IFSC, Indian phone, and 11–18 digit bank accounts.
  - `packages/ai/src/sanitizer.ts` (L9-100+): strips UUIDs, forbidden ID keys (`company_id`, `user_id`, etc.), SQL/ORM traces, env secret names, and internal tool slugs.
- **Budgets & consent gate:**
  - `packages/ai/src/budget-limiter.ts` (`checkBudget`, L43-90): per-company RPM and daily token budgets.
  - `packages/services/src/ai/config.ts` (`createAiConfigStore`, L71+): `reserveHostedCall(scope, indiaDate)` (L98-120+) atomically checks `hosted_enabled AND consent_at IS NOT NULL AND consent_by IS NOT NULL` and daily cap using `indiaCalendarDate` (`Asia/Kolkata`, L40-56).
  - `packages/services/src/ai/usage.ts` (L80-132): reads/writes `ai_attachment` and `ai_usage_monthly`.
- **`<think>` tag stripping:** `packages/ai/src/sdk/chat-stream.ts` (L54-84) provides stateful streaming removal of `<think>`, `<thinking>`, `<reasoning>`; `packages/ai/src/sdk/redaction.ts` (L37-38) strips closed `<think>`/`<thinking>` blocks.

### 2.5 Voucher Entry, Item Master, Stock, Global Search, Audit Trail, Period Locks & FY

- **Voucher entry UI:** `apps/app/src/modules/transactions/entry-flow-form.tsx`, `entries-grid.tsx`, `hydrate-initial-flow.ts`; routes under `apps/app/src/app/(shell)/purchases/bills/new/`, `sales/invoices/new/`, `vouchers/new/`.
- **Item master & stock:** `apps/app/src/modules/stock/items-screen.tsx`, `apps/app/src/app/(shell)/items/item-editor/item-editor-main.tsx`; stock overview at `apps/app/src/app/(shell)/stock/page.tsx` and `apps/app/src/modules/stock/stock-screen.tsx`.
- **Global search:** `apps/app/src/components/shell/command-palette.tsx`, `apps/app/src/app/api/search/route.ts`, `apps/app/src/app/api/search/ai/route.ts`.
- **Audit trail (`CAS-008`):** `packages/db/src/index.ts` `recordAuditLogInTx` (L119-140) inserts into `audit_log`; `packages/db/drizzle/0013_audit_log_insert_only.sql` (L12-15) revokes `UPDATE` and `DELETE` on `audit_log` from `app`.
- **Period locks & FY (`CAS-015`):** `packages/kernel/src/index.ts` `assertNotPeriodLocked` (L765-800) checks both `period_lock.locked_upto_date` and `fiscal_year.is_closed`, called on voucher create/update/post/reverse/amend (L859, L1052, L1259, L1432, L1434). `packages/contracts/src/common.ts` `financialYearOf` (L30-43) computes `FY YYYY-YY` (`04-01` to `03-31`).
- **Existing `source` columns:** `voucher.source` already exists at `packages/db/src/schema/kernel.ts:214` (`text("source").notNull().default("manual")`); `stock_item` does not yet have `source`, `source_ref`, or `verified`.

### 2.6 Hosting, Runtime, Storage, Security Headers & PWA State

- **Hosting & limits:** Next.js `16.4.6` (`apps/app/package.json:41`), Vercel-aware (`apps/app/next.config.ts:26` checks `process.env.VERCEL === "1"`). No `vercel.json` or route `maxDuration` exports exist today.
- **Security headers blocker:** `apps/app/next.config.ts:9-10` sets a global header `Permissions-Policy: camera=(), geolocation=(), microphone=()` for `/:path*`. Companion routes (`/s` and `/s/:path*`) **must** override this to allow same-origin camera (`camera=(self)`) and set `Referrer-Policy: no-referrer`.
- **Upstash Redis:** **Not provisioned** (absent from `.env.example` and runtime). `packages/services/src/cache.ts` (L17-101) implements an optional REST wrapper over `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` that gracefully no-ops when unset.
- **Object storage:** **None provisioned** (`.env.example` has no S3/R2/Supabase Storage vars; `ai_attachment` in `packages/db/migrations/202611171400_indi-v2_usage-and-attachments.sql:20` stores base64 in Postgres).
- **Existing security & media libs:** `packages/services/src/security/file-security.ts` (magic bytes for JPEG/PNG/PDF, 5 MB cap, dangerous extension block), `packages/services/src/security/ssrf.ts` (`isSsrfSafeUrl`), `qrcode` (`^1.5.4`), `jsqr` (`^1.4.0` devDep), `pdf-parse` (`^2.4.5` devDep), `pngjs` (`^7.0.0` devDep), `sharp` (`^0.35.5` in `apps/accounts/package.json:29`), `@axe-core/playwright` (`^4.14.0`).
- **PWA manifest / service worker:** **None exist** under `apps/app/public` or `apps/app/src/app`. All `manifest` hits in the repo are `apps/app/src/config/nav-manifest.ts`.

---

## 3. Deliverable (a) — Reuse Map

| Universal Capture Capability                   | Existing Module / Pattern to Reuse                                                                                                                                                | Adaptation Needed                                                                                                                                                                                       |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Companion PIN / token pairing & RLS            | `0011_bridge_pair_rls_fix.sql` (`claim_bridge_pair_code`, `FOR UPDATE SKIP LOCKED`), `0016_pair_claim_rate_limit.sql`, `apps/accounts/src/app/api/onboarding/pair/claim/route.ts` | Harden `SECURITY DEFINER` with `SET search_path = ''`; add 8-digit PIN hash + lookup, UA hash binding, global delay escalation, and write-only scoped bearer token.                                     |
| Tenant & user DB transactions                  | `packages/db/src/index.ts` `withTenantTx` & `withUserTx`                                                                                                                          | Keep all company tables behind `withTenantTx` (`ENABLE` + `FORCE ROW LEVEL SECURITY` under `app` role).                                                                                                 |
| QR code generation (desktop modal)             | `qrcode` (`^1.5.4` already in `apps/app/package.json:43`)                                                                                                                         | Render pairing QR SVG/data URL locally with zero external calls.                                                                                                                                        |
| File magic bytes & SSRF guard                  | `packages/services/src/security/file-security.ts`, `ssrf.ts`                                                                                                                      | Extend magic-byte validation to `image/webp` and HEIC detection, decompression-bomb pixel cap, and server-side re-encode + EXIF strip (promote `sharp` or canvas/pngjs cleanly).                        |
| Tax calculation, GSTIN & states                | `packages/tax/src/gstin.ts`, `engine.ts`, `packages/services/src/gst/rates.ts`, `einvoice-schema.ts`                                                                              | Extract `CountryTaxProvider` interface; place India logic under `packages/tax/src/in/*` while re-exporting existing public API; add state code `99` to `GST_STATES`; version e-invoice schema selector. |
| Duplicate detection & normalization            | `packages/db/migrations/202611261910_workhub_m1-duplicate-guard.sql`, `packages/services/src/duplicates/import-review.ts`                                                         | Reuse `norm_dup_id` for barcode/SKU lookup; implement strict R8 purchase invoice normalization (do **not** strip leading zeros/slashes/hyphens) and FY-scoped unique constraint.                        |
| AI routing, masking, consent & `<think>` strip | `packages/ai/src/router.ts`, `masking.ts`, `sanitizer.ts`, `sdk/chat-stream.ts`, `packages/services/src/ai/config.ts` (`reserveHostedCall`)                                       | Enforce consent gate + atomic daily cap before hosted calls; add recorded-fixture deterministic provider; ensure GSTIN/PAN never enter free-form prompts.                                               |
| Voucher posting, period locks, audit           | `packages/kernel/src/index.ts` (`createDraftVoucher`, `postVoucher`, `assertNotPeriodLocked`), `packages/db/src/index.ts` `recordAuditLogInTx`                                    | All capture confirmations post strictly via `packages/kernel`; record capture provenance & human overrides via `recordAuditLogInTx`.                                                                    |
| Draft review & inbox UI patterns               | `apps/app/src/app/(shell)/import/[jobId]/import-centre-view.tsx`, `apps/app/src/modules/transactions/entry-flow-form.tsx`, `@coridawn/ui`                                         | Reuse review status badges, confirm/override flow, and entry form line mechanics using `@coridawn/ui` + Hugeicons.                                                                                      |

---

## 4. Deliverable (b) — Risks & Mitigations

1. **Dirty `feat/workhub` working tree (14 modified files + deleted `{`):** Wave 1 must branch from clean `feat/workhub` HEAD once CI #37 / owner WIP is resolved or stashed/committed cleanly; never mix WIP edits into capture wave commits.
2. **Global `Permissions-Policy: camera=()` in `apps/app/next.config.ts:9-10`:** Would silently block companion camera access in production/browsers. **Mitigation:** Override header on `/s` and `/s/:path*` to `camera=(self)` and `Referrer-Policy: no-referrer`.
3. **Vercel serverless timeouts + Supabase transaction pooler vs SSE:** Long-lived connections and `LISTEN/NOTIFY` do not survive transaction-mode poolers (`prepare: false`) or serverless function limits, and Upstash Redis is not provisioned. **Mitigation:** Bounded 50 s SSE (`maxDuration = 60`, 15 s heartbeat, `Last-Event-ID`) polling `capture_events` + automatic cursor short-polling fallback (§5.3).
4. **Existing unique barcode index (`ux_stock_item_company_norm_barcode_active`):** Enforces 1 active item per normalized barcode in `stock_item`, while §5.4 asks for a chooser when multiple local items share a barcode (e.g., pack/unit barcodes or item_unit_conversion barcodes). **Mitigation:** Wave 3 barcode lookup will query both `stock_item.barcode` and `item_unit_conversion` / batch barcodes and present a chooser whenever >1 candidate matches, without dropping the existing `stock_item` index unless required.
5. **`GST_STATES` missing code `99`:** `packages/tax/src/gstin.ts` lists 39 codes (`01`–`38`, `97`) vs 40 in `CAS-002`. **Mitigation:** Align in Wave 1/3 if needed without breaking existing tests.
6. **External source fetchability:** NIC official e-invoice QR spec/public verification certificate and Open Food Facts licence terms must be fetched live in Waves 1/3. Any blocked/unreadable source stays `UNRESOLVED` with a `docs/capture/sources/` note and `BLK-04x` entry (fail-closed).
7. **Legacy wording in `docs/ca-interim-review.md`:** Existing 2026-11-02 section uses `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`. **Mitigation:** Leave historical section intact unless instructed, and write all new 2026-11-29 rulings (`CAS-021..030`) strictly with `AI-CA-INTERIM-APPROVED`.

---

## 5. Deliverable (c) — Exact Planned Lane Migrations & Tables

`packages/db/drizzle` holds 21 files (`0000`–`0019`, owned by `drizzle-kit`), and `packages/db/migrations` holds **69** lane SQL files (latest: `202611282315_workhub_unit-conversion-roles.sql`). Per `packages/db/scripts/migrate-lanes.mjs:18`, every lane migration must match `^\d{12}_[a-z0-9-]+_[a-z0-9-]+\.sql$`.

All new company-scoped tables below will have `ENABLE` + `FORCE ROW LEVEL SECURITY` using `company_id::text = current_setting('app.company_id', true)` and explicit grants to `app`:

| Wave       | Planned Lane Migration Filename (Sequence #70–#72)                                   | Tables / Columns / Functions Added                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Wave 1** | _(None — pure client/package capture bus, scanner hook, GST e-invoice QR decoder)_   | N/A                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **Wave 2** | `packages/db/migrations/202611291800_capture_companion-sessions.sql` (Lane #70)      | Tables: `capture_sessions`, `capture_events`, `capture_blobs` (`bytea` storage per DEC-03 safe default, ≤ 5 MB cap, `sha256`, `exif_stripped`, `scan_status`, `expires_at`). `SECURITY DEFINER` functions (`SET search_path = ''`, `REVOKE ALL FROM PUBLIC`) are explicitly granted to both the local `app` role and production `indisoftpro_app` role by follow-up migration `202612011000_capture_runtime-function-grants.sql`: `claim_capture_session_by_pin`, `claim_capture_session_by_token`, `resolve_capture_session_bearer`, `consume_capture_pair_rate_limit`. |
| **Wave 3** | `packages/db/migrations/202611291900_capture_item-provenance.sql` (Lane #71)         | Additive columns on `stock_item` (`source`, `source_ref`, `verified`); tables `capture_stock_count_sessions` and `capture_stock_count_lines` (R15). No `shared_sku_catalog` unless DEC-01 = yes.                                                                                                                                                                                                                                                                                                                                                                         |
| **Wave 4** | `packages/db/migrations/202611292000_capture_documents-and-dup-guard.sql` (Lane #72) | Tables: `capture_documents`, `capture_document_blobs`, `voucher_attachments` (immutable once posted, SHA-256, versioned replace per R11). Additive columns on `voucher` (`source_ref`, `source_confidence`; `voucher.source` already exists). Race-safe purchase duplicate unique index on `(company_id, supplier_dup_key, norm_purchase_invoice_no(invoice_number), fy_key)` per R8.                                                                                                                                                                                    |

---

## 6. Deliverable (d) — Transport Decision (§5.3) & Companion JS Budget

- **Primary Transport (SSE):** `GET /api/capture/sessions/[id]/stream` in `apps/app` with `export const maxDuration = 60` (compatible with Vercel serverless limits). Runs a bounded 50 s loop emitting `event: heartbeat` every 15 s and querying `capture_events` every 750 ms for events newer than `Last-Event-ID` / cursor. Works with Supabase transaction pooler and zero external Redis dependency; if `UPSTASH_REDIS_REST_URL` is added later, pub/sub wakeup can layer onto the same endpoint.
- **Mandatory Fallback (Short-Polling):** `GET /api/capture/sessions/[id]/events?after=<cursor>` polling every 1.5 s. Desktop client automatically switches to short-polling if SSE closes/errors twice consecutively.
- **Delivery & Ordering Semantics:** At-least-once delivery; client companion generates a UUID v7 `idempotencyKey` per event, stored in `capture_events` with a unique constraint on `(session_id, idempotency_key)` and ordered deterministically by `(received_at, id)`.
- **Companion Route JS Budget (`/s` and `/s/[token]`):** Isolated route group outside `(shell)` so zero dashboard/table/chart bundles load. Target initial route JS budget: **≤ 45 KB gzipped** (excluding lazy-loaded `zxing-wasm` barcode fallback, loaded only when native `BarcodeDetector` is unavailable).

---

## 7. Deliverable (e) — Prompt vs. Repo Contradictions (Repo Wins)

1. **Migration numbering:** Prompt §5.2 says "continue the numbering after the existing 69". In the repo, `packages/db/migrations` uses timestamped lane filenames (`<UTC yyyymmddhhmm>_<lane>_<name>.sql` validated by `migrate-lanes.mjs`), not sequential integers. Capture will use lane filenames `#70`–`#72` starting `202611291800_capture_...`.
2. **State doc path:** Prompt §1 says `STATE.md`; actual path is `docs/STATE.md`.
3. **Services AI path:** Prompt §1 says `services/ai`; actual path is `packages/services/src/ai`.
4. **`voucher.source` already exists:** Prompt §5.2 asks to add `source, source_ref` to draft voucher/item tables. `voucher.source` already exists (`packages/db/src/schema/kernel.ts:214`, default `'manual'`), so Wave 4 only adds `source_ref` and `source_confidence` on `voucher`, while Wave 3 adds `source`, `source_ref`, `verified` on `stock_item`.
5. **Tax country directory:** Prompt §2 mentions `packages/tax/in/*`. Today `packages/tax/src/` is flat (`index.ts`, `gstin.ts`, `engine.ts`, `tds-tcs.ts`). Wave 1 will introduce `packages/tax/src/country.ts` + `packages/tax/src/in/*` while keeping existing root exports backwards-compatible.
6. **Camera blocked globally:** `apps/app/next.config.ts:9-10` denies `camera=()` globally; `/s` routes must explicitly allow `camera=(self)`.
7. **Interim review doc header:** `docs/ca-interim-review.md` currently has `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` in its historical 2026-11-02 section; new 2026-11-29 rulings will strictly use `AI-CA-INTERIM-APPROVED`.
8. **Dirty `feat/workhub` working tree:** 14 uncommitted WIP files + deleted `{` are currently present in the working directory on `feat/workhub`.
