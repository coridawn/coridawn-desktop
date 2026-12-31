# Universal Capture — Merge & Migration Plan (`feat/capture-w1` .. `feat/capture-w5-hardening`)

**Created:** 2026-11-30 IST  
**Worktree:** `D:\wt-capture` (clean stacked branches off `4697ceea`)  
**Primary checkout:** `d:\coridawn` (uncommitted WIP untouched)

---

## 1. Overlap Check vs `d:\coridawn` Uncommitted WIP

Compared `git diff --name-only 4697ceea..HEAD` in `D:\wt-capture` against `git -C d:\coridawn status --short`:

| Overlap Item                                | Status in `d:\coridawn`                                 | Change in `feat/capture-w5-hardening`                                                                                        | Resolution Action During Merge                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/app/src/app/choose/choose-client.tsx` | Modified (`M`)                                          | Added `await unregisterCaptureServiceWorkersAndCaches()` inside `handleLogout` (`T3`)                                        | **Resolve 3-way conflict manually:** keep both primary checkout's UI edits AND the 2-line `unregisterCaptureServiceWorkersAndCaches()` call in `handleLogout`. |
| `docs/capture/`                             | Untracked (`??`) in `d:\coridawn`                       | Full capture docs (`AGENT_STATE.md`, `VERIFY_REPORT.md`, `TEST_MATRIX.md`, `MORNING_REPORT.md`, `MERGE_PLAN.md`, `sources/`) | Move/remove stale pre-worktree `docs/capture/` in `d:\coridawn` before merging `feat/capture-w5-hardening`.                                                    |
| Zero other tracked/untracked overlaps       | `M`/`D` across UI/accounts/print/theme in `d:\coridawn` | All other capture files touch non-overlapping paths                                                                          | Safe clean merge once WIP is committed or stashed.                                                                                                             |

---

## 2. Recommended Merge Order

1. **First:** Commit or stash your existing WIP in `d:\coridawn` (do NOT mix WIP directly into a capture branch).
2. **Ensure `feat/workhub` is clean/merged as intended (`CI #37`).**
3. **Merge sequentially (fast-forward or squash/ff-preserve):**
   - `feat/capture-w1` (contracts, tax QR, statutory rulings, hardware burst detector)
   - `feat/capture-w2` (Migration #70, companion `/s`, blob sanitizer)
   - `feat/capture-w3` (Migration #71, GS1/barcode resolver, stock count, label extraction)
   - `feat/capture-w4` (Migration #72, document inbox pipeline, dup guard, share target)
   - `feat/capture-w5-hardening` (Migration #73, T1–T13 hardening fixes — recommended to merge directly from tip of `feat/capture-w5-hardening` since it includes `w1..w4` stacked).
4. **Resolve the single conflict** in `apps/app/src/app/choose/choose-client.tsx`.

---

## 3. Lane Migrations (#70–#73) & Non-Destructive Rollback Notes

> [!WARNING]
> **Dev DB Branch-Switch Hazard:** `pnpm db:migrate:lanes` has ALREADY applied `#70`–`#73` to the local dev database (`localhost:54330`) and QA DB (`hisab_qa`). While switching back to a pre-capture branch (`feat/workhub` / `main`), leave existing tables in place; do NOT drop tables containing user data unless rolling back intentionally. Before posting legacy purchase invoices on another branch, note `ux_voucher_purchase_dup_guard` stays active unless dropped.

| #       | Migration File                                     | Purpose                                                                                                                                                             | Safe Non-Destructive Rollback SQL (if ever needed)                                                                                                                                                               |
| ------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **#70** | `202611291800_capture_companion-sessions.sql`      | `capture_sessions`, `capture_blobs`, `capture_events` + `FORCE RLS` + 4 `SECURITY DEFINER` pairing/rate-limit fns                                                   | Disable companion UI routes; only drop tables if zero rows exist (`DROP TABLE IF EXISTS public.capture_events, public.capture_blobs, public.capture_sessions;`).                                                 |
| **#71** | `202611291900_capture_item-provenance.sql`         | `stock_item.{source,source_ref,verified}`, `item_unit_conversion.barcode`, `capture_stock_count_sessions`, `capture_stock_count_lines`                              | Additive columns are nullable/defaulted (`'manual'`, `false`), safe to leave in place cleanly across rollbacks.                                                                                                  |
| **#72** | `202611292000_capture_documents-and-dup-guard.sql` | `capture_documents`, `capture_document_blobs`, `voucher_attachments` + `trg_voucher_attachments_immutable` + `ux_voucher_purchase_dup_guard`                        | To revert only the duplicate index cleanly without touching rows: `DROP INDEX IF EXISTS public.ux_voucher_purchase_dup_guard;`.                                                                                  |
| **#73** | `202611301100_capture_w5-hardening.sql`            | R8 `norm_purchase_invoice_no`, `chk_voucher_dup_override_nonempty NOT VALID`, DPDP-safe `prevent_posted_attachment_mutation` & `trg_capture_blobs_protect_attached` | Additive/function replacement; `DROP TRIGGER IF EXISTS trg_capture_blobs_protect_attached ON public.capture_blobs;` & `ALTER TABLE public.voucher DROP CONSTRAINT IF EXISTS chk_voucher_dup_override_nonempty;`. |

All four migrations are purely additive / trigger-level — zero existing rows are modified or deleted.

---

## 4. Pre-Production Checklist Before `prod_enabled = true`

1. Run `pnpm --filter @coridawn/services exec tsx` / `findLegacyDuplicatePurchaseVouchers` diagnostics against staging/production data before onboarding heavy purchase volumes.
2. Supply `BLK-042` rotating NIC `.pem` public keys and `BLK-001` credentials (`prod_enabled` stays `false` until CA/CMA wet-ink sign-off `BLK-011`).
3. Verify `.env` secrets (`QSTASH_*`, `GEMINI_API_KEY`, `BETTER_AUTH_SECRET` >= 32 chars) in Vercel/hosting environment variables (never printed or committed).
