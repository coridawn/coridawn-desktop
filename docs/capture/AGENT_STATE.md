# Agent State — Universal Capture

## NOW
- **Wave:** Setup → Wave 1 (`feat/capture-w1`)
- **Next 3 actions:**
  1. Batch fetch statutory sources (NIC QR spec/cert, NIC schema version, CBIC state code `99`, Open Food Facts licence) and save SHA-256s in `docs/capture/sources/`.
  2. Update `docs/ca-interim-review.md`, `docs/ca-signoff.md`, and `docs/QA/BLOCKED.md` per §3.4–§3.5.
  3. Build `CountryTaxProvider`, fix `GST_STATES` (40 rows incl. `99`), build `parseGstEinvoiceQr`, `CaptureEvent` schema, `CaptureProvider`, and `useHardwareScanner`.

## DONE
- [x] Phase 0 RECON (`docs/capture/RECON.md`)
- [x] Worktree `D:\wt-capture` created on `feat/capture-w1` from `4697ceea` + `pnpm install`
- [ ] Wave 1 (Capture bus, scanner, GST QR, interim rulings)
- [ ] Wave 2 (Phone companion bridge)
- [ ] Wave 3 (Barcode resolve, label extract, stock count)
- [ ] Wave 4 (Document → draft voucher, dup guard, PWA share target)

## INTERFACES
*(Populated as files/symbols/tables/routes are created)*

## DECISIONS
- `DEC-01`: No cross-company `shared_sku_catalog` (R14, safe default ratified).
- `DEC-02`: Unposted draft source retention = 30 days (safe default ratified).
- `DEC-03`: Blob storage = Postgres `bytea` with ≤ 5 MB server-side cap (safe default ratified).
- `DEC-04`: `maxInterKeyMs` default = 35 ms, user-tunable 20–120 ms (safe default ratified).
- `DEC-05`: Round-off tolerance = fixed ₹1, explicit override + audit reason above ₹1 (safe default ratified).

## KNOWN_ISSUES
*(None yet)*

## BLOCKED_ADDED
*(None yet)*

## SOURCES
*(Pending Wave 1 batch fetch)*

## RESUME
```powershell
Set-Location D:\wt-capture
git status --short
git branch --show-current
pnpm --filter @indisoftpro/tax typecheck
```
