# Universal Capture — Master Digest

## §0 Non-Negotiable Operating Rules

1. **Truth rule T4 (from BLOCKED.md):** if something cannot be done, record it in `docs/QA/BLOCKED.md` with the exact missing input. Never fake, silently mock, or describe as working something that is not. Mocks carry a visible MOCK badge.
2. **No invented statutory facts.** Every rate, threshold, due date, field name, schema, digit rule or limit must come from a **fetched** official source (§3.3). If you cannot fetch it, it stays `UNRESOLVED` and the feature fails closed (owner-entered values, warnings, no auto-apply). Never fill from memory.
3. **Status ladder (ca-signoff §0.1) is law.** You may never write the unauthorized human sign-off phrase. Highest status you may assign is `AI-CA-INTERIM-APPROVED`, and only under §3.2. All live government/payment/email transmission keeps `prod_enabled = false`.
4. **Draft-only, human-confirmed.** Nothing captured by scanner, camera, QR, AI or share-target ever posts to books, changes stock, or creates a tax-bearing master without an explicit human confirm. This matches Indi's existing rule: never bypass the kernel.
5. **Branching:** one branch per wave off the current integration base (`4697ceea` in `D:\wt-capture`). **Never merge to `main`, never force-push, never touch production Supabase or any production secret.** Dev DB target only (`localhost:54330/indisoftpro_test`). Secrets: variable _names_ only, never values, never committed.
6. **Repo conventions:** pnpm monorepo; lane migrations in `packages/db/migrations/` (`YYYYMMDDHHMM_<lane>_<slug>.sql`); every company-scoped table gets `ENABLE` + `FORCE ROW LEVEL SECURITY`, accessed only via `withTenantTx` / `withUserTx` under non-`BYPASSRLS` `app` role; decimal.js `numeric(18,2)` for money; UI only via `@coridawn/ui` with Hugeicons and semantic Polaris tokens (zero new ESLint warnings); WCAG 2.2 AA; INR via `@coridawn/i18n`.
7. **Quality gates per wave:** `pnpm typecheck`, `pnpm lint` (0 errors, no new warnings), all existing suites green, new unit + integration + Playwright tests, and hostile-input tests in §6. Do not weaken, skip or delete any existing test.
8. **Ratified DEC-01..DEC-05 safe defaults:** DEC-01 no shared catalog (`shared_sku_catalog` NOT built); DEC-02 30-day unposted draft source retention; DEC-03 Postgres `bytea` ≤ 5 MB for blobs; DEC-04 `maxInterKeyMs = 35` (tunable 20–120); DEC-05 fixed ₹1 round-off tolerance.
9. **Overnight autonomous rule:** Do not stop between waves or ask questions. Max 2 fix attempts per distinct root cause before logging `KNOWN_ISSUES`, failing closed/safe, committing, and advancing.

---

## §3.2–3.5 Interim CA/CMA Review Protocol & Blocker Disposition

- **§3.2:** `AI-CA-INTERIM-APPROVED` allowed for design/control rulings R1–R16 (`CAS-021..030`). Figures/schemas/codes: `AI-VERIFIED` only with fetched official source + SHA-256 in `docs/capture/sources/<id>.sha256`; otherwise `UNRESOLVED` + fail-closed. Reuse existing `AI-CA-INTERIM-APPROVED` items (`CAS-012` HSN 4/6, ₹5 Cr e-invoice, ₹50k EWB); if fetch contradicts, mark `CONFLICT`, fail closed, log.
- **§3.3 Fetch protocol:** Official gov/regulator first (`gst.gov.in`, `cbic.gov.in`, `cbic-gst.gov.in`, NIC e-invoice portal/sandbox, `incometax.gov.in`, `mca.gov.in`, `tdscpc.gov.in`), then ICAI/ICMAI, then TallyHelp (vendor only). Open page/PDF, record exact value, citation, URL, `last_verified` (2026-11-29), short paraphrase, and SHA-256.
- **§3.4 Register entries:** `CAS-021` (drafts only R1–R2), `CAS-022` (GST e-invoice QR R3), `CAS-023` (supplier/tax-type/POS R4–R6), `CAS-024` (arithmetic/round-off R7), `CAS-025` (duplicate purchase key/FY R8), `CAS-026` (auto-created items/HSN/GST R9–R10), `CAS-027` (retention/immutability/audit R11–R12), `CAS-028` (privacy/consent/catalog R13–R14), `CAS-029` (scan stock counts R15), `CAS-030` (non-determination ITC/TDS/MSME R16).
- **§3.5 Blocker disposition:**
  - `BLK-010`: retire per figure only when fetched source recorded; umbrella stays if any `UNRESOLVED`.
  - `BLK-013..017`: retire only when code + tests wired AND fetched source exists (`BLK-014` verify v1.03 vs v1.04+; `BLK-015` remains blocked on `BLK-001` for live use).
  - `BLK-011`: stays; reword to align with `ca-signoff.md` §0.1 (`AI-CA-INTERIM-APPROVED` valid; human review claim still barred).
  - `BLK-001..004, 006, 012, 020..022, 030`: stay as-is; add `BLK-04x` for new capture blockers (real iOS camera, real USB/BT guns, unfetched NIC cert/sample, live Gemini, object storage).

---

## §4 CA/CMA Interim Rulings (R1–R16)

- **R1 — Capture is evidence, not a ledger entry.** `draft` only with `source ∈ {hardware_scanner, companion_scan, companion_photo, gst_qr, ai_scan, share_target, pdf_text}` + `source_confidence`. Posting requires authenticated confirm via `packages/kernel`. Property test: no capture endpoint SQL touches `ledger_entries`/`stock_movements`/settlement tables.
- **R2 — Provenance is immutable and auditable.** Source, extractor version/model id, confidence flags, field-level human edits (before/after), confirming user in append-only `audit_log` (`CAS-008`). Posted voucher shows `"Created from scan — view source"`.
- **R3 — QR data is not proof.** Label `"Decoded from QR — signature not verified"` unless verified against fetched official verification key (`"Signature verified (key id/date)"`). Never label `"valid"`, `"genuine"`, or `"ITC-eligible"`. Never call live IRP. Never store raw JWT past draft or log it.
- **R4 — Supplier identity.** Resolve: tax-registration ID → PAN-derived → fuzzy-propose (never auto-select). Checksum-valid GSTIN labelled `"Format valid"`. Unknown → `"New party — will be created on confirm"` draft with human-chosen `gst_registration_type`.
- **R5 — Tax-type defaults are suggestions with override.** Intra/inter suggested via `CAS-002` state codes. Override requires logged reason. Contradictions flag **amber**; never silently edit bill numbers. Detect services/imports/SEZ/deemed export/RCM indicators → `"Needs accountant attention"`.
- **R6 — Special supplier situations flagged, not decided.** Flag composition charging GST, unregistered, RCM indicator, tax without supplier GSTIN, bill of supply vs tax invoice mismatch, GSTIN state ≠ stated POS.
- **R7 — Arithmetic reconciliation & round-off.** `decimal.js` to paisa (`qty * rate - discount + cess → taxable → tax → line total`). Round-off accepted only if `|diff| < ₹1`; beyond ₹1 blocks confirm without explicit `"accept difference"` + audit reason.
- **R8 — Duplicate purchase-bill guard.** Key `(company_id, supplier tax-id or party_id, normalized invoice number, FY of invoice date)`. FY `CAS-015` (1 Apr–31 Mar IST). Normalization: trim, collapse whitespace, case-fold **only** (keep leading zeros, slashes, hyphens). Advisory fuzzy warning (same supplier + total + date window). Exact duplicate blocks confirm unless `"this is a different bill"` + reason. Race-safe unique constraint.
- **R9 — Auto-created items.** Barcode ≠ tax classification. HSN suggestion requires local HSN master + digit check (`CAS-012`) + human confirm. Human picks GST rate (`"Check with your accountant"`); no default rate auto-applied. MRP ≠ sale/purchase rate. Created `source='capture'`, `verified=false`, opening stock `0`.
- **R10 — No valuation or stock effect from creating an item.** Opening stock stays `0`; expiry/batch pre-fills draft batch only.
- **R11 — Source documents are books-supporting records.** Attach original with SHA-256, MIME, size, uploader, timestamp. Posted attachments immutable & non-deletable (replace = new version, old retained), 8-FY retention (`CAS-015`). Unposted draft sources purged after 30 days (DEC-02) with audit event.
- **R12 — Period locks & numbering unaffected.** Confirm obeys period locks, FY routing, gapless numbering (`CAS-005/011`). Purchase/expense + item/stock-count drafts only; never outward sales invoices.
- **R13 — Consent & data minimisation.** Hosted AI off by default, owner consent gated (`BLK-004`). Strip EXIF/GPS, downscale images. Deterministic paths work with consent OFF. Never put GSTIN/PAN in free-form LLM prompts.
- **R14 — Shared catalog.** NOT built (DEC-01 = no).
- **R15 — Scan-driven stock counts.** Count draft per item/godown/batch; show qty & ₹ variance; post only via owner-confirmed `stock_journal` through kernel.
- **R16 — Capture never determines tax liability.** Never decide ITC eligibility, TDS/TCS, MSME 43B(h), or filing positions.

---

## §5–§6 Technical & Verification Checklist

- **W1:** `CaptureEvent` Zod schema (UUID v7), `CaptureProvider` + `useCaptureConsumer(types, handler, {priority})`, `useHardwareScanner` (`maxInterKeyMs` 35 [20–120], `minLength` 4, Enter/Tab, `data-scan-target`, IME/`isTrusted` guard + test hook, caps-lock/prefix/suffix, 1.5s cooldown, Web Audio mute, `prefers-reduced-motion`), `CountryTaxProvider` + `packages/tax/src/in/einvoice-qr.ts` (`parseGstEinvoiceQr` fuzz-safe) + `GST_STATES` 40-row fix.
- **W2:** Migration `202611291800_capture_companion-sessions.sql` (`capture_sessions`, `capture_events`, `capture_blobs` `bytea` ≤ 5 MB, `FORCE RLS`, `SECURITY DEFINER` with `SET search_path=''`). 8-digit PIN (5-min unclaimed) + ≥256-bit QR token (30-min sliding / 4-hr max), UA hash lock, global+IP+session rate limit, write-only bearer, `history.replaceState`, `/s` `Permissions-Policy: camera=(self)` + `Referrer-Policy: no-referrer`, bounded 50s SSE + 1.5s poll fallback, IndexedDB offline queue, magic-byte/decompression-bomb/EXIF-strip/encrypted-PDF guards, companion JS ≤ 45 KB gz.
- **W3:** Migration `202611291900_capture_item-provenance.sql` (`stock_item.source/source_ref/verified`, `capture_stock_count_*`). GS1 check-digit validator (EAN-13/UPC-A/EAN-8/GTIN-14), multi-match chooser, Open Food Facts only if licence fetched (2s timeout, `isSsrfSafeUrl`, barcode only), consent-gated `extract-product-label` + recorded-fixture provider, quick-create sheet, scan-to-line, stock-count mode. Local resolve p95 < 100 ms.
- **W4:** Migration `202611292000_capture_documents-and-dup-guard.sql` (`capture_documents`, `capture_document_blobs`, immutable `voucher_attachments`, `voucher.source_ref/source_confidence`, R8 duplicate index). Waterfall (QR → `pdfjs-dist` `isEvalSupported=false` → vision AI consent-gated/fixture), prompt-injection hardening, R4–R8 guardrails, split-screen inbox/review, kernel confirm, purge job, PWA `manifest.webmanifest` + `sw.js` share target (with honest iOS note), Playwright E2E + axe-core + broad crawl.
