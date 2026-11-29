# Agent State — Universal Capture

## NOW
- **Wave:** Wave 2 (`feat/capture-w2`, branched from `feat/capture-w1` HEAD)
- **Next 3 actions:**
  1. Create `packages/db/migrations/202611291800_capture_companion-sessions.sql` (`capture_sessions`, `capture_events`, `capture_blobs`, `FORCE RLS`, `SECURITY DEFINER` claim/bearer/rate-limit functions) + `packages/db/src/schema/capture.ts` + apply to dev Postgres.
  2. Update `apps/app/next.config.ts` (`/s` & `/s/:path*` `Permissions-Policy: camera=(self)` + `Referrer-Policy: no-referrer`) + header assertion test.
  3. Implement `packages/services/src/capture/{sessions,blobs}.ts`, `/api/capture/*` routes, `/s` companion UI (≤ 45 KB gz), desktop `CompanionModal`, and W2 integration/security/E2E tests.

## DONE
- [x] Phase 0 RECON (`docs/capture/RECON.md`)
- [x] Worktree `D:\wt-capture` + context docs (`23b4b596`)
- [x] Wave 1 statutory fetches & `CAS-021..030` governance (`62495f62`)
- [x] Wave 1 contracts, `CountryTaxProvider`, `parseGstEinvoiceQr`, `einvoice-schema` v1.03/v1.04 (`045c43fa`)
- [x] Wave 1 capture bus, hardware scanner, `ScannerIndicator`, `BLOCKED.md` (`12773a82`)
- [ ] Wave 2 (Phone companion bridge)
- [ ] Wave 3 (Barcode resolve, label extract, stock count)
- [ ] Wave 4 (Document → draft voucher, dup guard, PWA share target)

## INTERFACES
- `packages/contracts/src/capture.ts`: `captureEventSchema`, `CaptureEvent`, `CaptureEventType`, `CaptureSource`, `captureBlobRefSchema`, `gstEinvoiceQrDataSchema`, `gstEinvoiceQrHeaderSchema`, `generateUuidV7`
- `packages/tax/src/country.ts`: `CountryTaxProvider`, `TaxRegistrationCheck`, `TaxQrDecodeResult`, `DecodedTaxQrDocument`, `TaxJurisdiction`
- `packages/tax/src/gstin.ts`: `GST_STATES` (39), `GST_POS_STATES` (40 incl. `99`), `GST_POS_STATE_MAP`
- `packages/tax/src/in/einvoice-qr.ts`: `parseGstEinvoiceQr`; `einvoice-qr-verify.ts`: `verifyGstEinvoiceQrWithNodeCrypto`, `NIC_QR_DOC_SAMPLE_KID`
- `packages/tax/src/in/index.ts`: `indiaTaxProvider`
- `packages/services/src/gst/einvoice-schema.ts`: `NIC_EINVOICE_SUPPORTED_VERSIONS`, `selectNicEInvoiceSchemaProfile`
- `apps/app/src/modules/capture/burst-detector.ts`: `ScannerBurstDetector`, `clampInterKeyMs`, `classifyCapturePayload`, `selectCaptureConsumer`
- `apps/app/src/modules/capture/capture-provider.tsx`: `CaptureProvider`, `useCaptureConsumer`, `useCaptureContext`, `useOptionalCaptureContext`
- `apps/app/src/modules/capture/use-hardware-scanner.ts`: `useHardwareScanner`, `ScannerSettings`, `playCaptureTone`
- `apps/app/src/modules/capture/scanner-indicator.tsx`: `ScannerIndicator`

## DECISIONS
- `DEC-01`: No `shared_sku_catalog` (R14).
- `DEC-02`: 30-day unposted draft source retention.
- `DEC-03`: Postgres `bytea` ≤ 5 MB cap for capture blobs.
- `DEC-04`: `maxInterKeyMs` = 35 ms (tunable 20–120).
- `DEC-05`: Fixed ₹1 round-off tolerance.
- `GST_STATES` vs `GST_POS_STATES`: Kept `GST_STATES` (39) for domestic GSTIN issuance so `gstin.test.ts` remains intact; added 40-row `GST_POS_STATES` + code `99` in `GST_STATES_SEED`.

## KNOWN_ISSUES
- `node fetch()` fails in Windows shell without system TLS/proxy; PowerShell `Invoke-WebRequest` succeeded 200 on official URLs.

## BLOCKED_ADDED
- `BLK-040..045` in `docs/QA/BLOCKED.md` (iOS Safari camera, physical USB/BT scanner, live rotating NIC `.pem` keys from `Others/Publickeys`, live IRP QR sample, live Gemini vision, object storage). `BLK-014` retired; `BLK-011` and `BLK-015` updated.

## SOURCES
- `nic-einvoice-portal` (`https://einvoice1.gst.gov.in/`, 2026-11-29, `docs/capture/sources/nic-einvoice-portal.sha256`)
- `nic-einvoice-qr` (`https://einvoice1.gst.gov.in/Others/QRCodeVerifyApp`, 2026-11-29, `nic-einvoice-qr.sha256`)
- `nic-einvoice-master-codes` (`https://einvoice1.gst.gov.in/Others/MasterCodes`, 2026-11-29, `nic-einvoice-master-codes.sha256`)
- `nic-einvoice-public-keys` (`https://einvoice1.gst.gov.in/Others/Publickeys`, 2026-11-29, `nic-einvoice-public-keys.sha256`) — table body JS-populated; rotating prod keys `UNRESOLVED` (`BLK-042`)
- `nic-qrcode-procedure-pdf` (`https://einvoice1.gst.gov.in/Documents/Qrcode_procedure.pdf`, 2026-11-29, `nic-qrcode-procedure-pdf.sha256`) — 10 QR fields + sample JWT + sample RSA key
- `nic-einvoice-sandbox` & `nic-einvoice-v104` (`https://einv-apisandbox.nic.in/`, 2026-11-29, `nic-einvoice-sandbox.sha256`, `nic-einvoice-v104.sha256`)
- `off-terms-of-use` (`https://world.openfoodfacts.org/terms-of-use`, 2026-11-29, `off-terms-of-use.sha256`)

## RESUME
```powershell
Set-Location D:\wt-capture
git status --short
git branch --show-current
pnpm --filter @indisoftpro/db typecheck
```
