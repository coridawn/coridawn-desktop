# Agent State — Universal Capture

## NOW
- **Wave:** W5 Hardening (`feat/capture-w5-hardening`, branched from `f756ba13`)
- **Next 3 actions:**
  1. T1: Test installing `zxing-wasm` in `apps/app`; self-host WASM & wire 1D fallback or document honest browser fallback + `BLK-046` + EAN-13 unit test.
  2. T2: Fix `norm_purchase_invoice_no` / `normalizePurchaseInvoiceNo` (R8) + pre-check query + Migration #73 + comprehensive dup/blank/void/race/override tests.
  3. T3–T6: Harden `sw.js` + logout cache purge, verify `src/proxy.ts` public allow-list + auth matrix, reconcile lint baseline, and separate NIC e-Invoice payload `Version: "1.1"` vs IRP API `"1.03"`/`"1.04"`.

## DONE
- [x] W1–W4 (`feat/capture-w1` .. `feat/capture-w4` @ `f756ba13`)
- [ ] W5 T1–T6 (P0)
- [ ] W5 T7–T13 (P1) & Final End Gate

## INTERFACES
- Base W4 commit: `f756ba13`

## DECISIONS
- `DEC-01..DEC-05`: Active.
- Never rewrite/delete existing Tally rows; R8 dup guard excludes NULL/void and preserves slashes/hyphens/leading zeros.

## KNOWN_ISSUES
- Investigating T1–T13.

## BLOCKED_ADDED
- `BLK-040..045` active (`BLK-014` to be refined under T6).

## RESUME
```powershell
Set-Location D:\wt-capture
git status --short
git branch --show-current
```
