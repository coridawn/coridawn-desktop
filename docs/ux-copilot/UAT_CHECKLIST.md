# Manual UAT Checklist — GRN PO Unification, Quick-Fix Optional Fields & Copilot Background Learning

**Integration Branch:** `release/ux-copilot-grn`  
**Status:** Ready for Owner Manual UAT (`DO NOT MERGE UNTIL OWNER MANUAL UAT PASSES`)

---

## 1. Track 1 — Creating a GRN from a PO via Unified Tabular Selector

1. Navigate to **Purchases -> Purchase Orders** and ensure at least one **Approved** (or open) Purchase Order with pending quantity exists for a supplier.
2. Open **Purchases -> Goods Receipts (GRNs) -> New GRN**.
3. Click **Select Purchase Order(s)** (in the Receipt details card).
4. **Verify Unified Tabular Dialog UX (`ProcurementSourcePickerDialog`):**
   - Dialog displays the same `DataGrid` tabular layout as Purchase Bill entry (source number, supplier, date, amount, remaining quantity/amount, status badge).
   - Use the **Search** box inside the dialog to search by PO number or supplier name; verify rows filter immediately.
   - Use the **Filter** tabs/pills inside the dialog and expand a PO row to preview its line items.
   - Select one or more POs from the same supplier (verify cross-supplier selection lock prevents mixing different suppliers) and click **Add selected**.
5. **Verify Form Hydration & Clean Save/Post:**
   - Verify Supplier, Receiving Godown, linked PO badge(s), line items, pending quantities, units, and rates hydrate automatically.
   - Save / Post the GRN (even with multi-godown or GRN Accrual mode enabled if configured).
   - Verify the GRN saves without RLS or linkage errors and appears linked to the PO(s).

---

## 2. Track 2 — Non-Blocking Optional Field Warnings & Home Quick-Fix Card

### A. Inline Non-Blocking Save Verification

1. Open **Parties -> New Party** (Customer or Supplier):
   - Enter ONLY the mandatory **Name** (leave GSTIN, PAN, State, Phone, and Email completely blank).
   - Verify a calm blue/info **Recommended (optional — never blocks saving)** nudge appears (no red error borders).
   - Click **Save** and verify the party saves cleanly.
   - Repeat with a 15-character **GSTIN** filled while leaving State/PAN blank -> click **Auto-fill suggested** in the nudge -> verify State & PAN populate while any manually typed Phone/Email stays untouched -> click **Undo fill** to confirm safe revert.
2. Open **Items -> New Item**:
   - Enter ONLY `"Fresh milk 1 Ltr"` (leave HSN/SAC, GST Rate, Reorder level blank).
   - Verify non-blocking optional nudge offers `HSN 0401 (0% GST)` + starter reorder level, and saving WITHOUT clicking Auto-fill succeeds normally.
3. Check **Settings -> Business profile**, **Purchases -> New GRN**, and **Sales/Purchase Voucher Entry** for calm non-blocking optional nudges that never block Save or Post.

### B. Home Page "Quick-Fix" Card

1. Navigate to **Home (`/`)**.
2. Locate the **Quick-Fix** card (`data-testid="home-quick-fix-card"`).
3. Filter across groups (`All`, `Business profile`, `Customers & Suppliers`, `Items & Services`, `Draft vouchers`) and inspect missing optional counts.
4. On an item or party row with a suggestion badge (e.g., `Rule · 95%` or `AI`), click the **1-click Auto-fill** button:
   - Verify the record resolves and disappears from the Quick-Fix list immediately.
   - Verify the **Undo** banner appears at the top of the card; click **Undo** and confirm the record returns to the card immediately.
5. On a record without an automatic suggestion, click **Suggest with AI** (if configured) or **Fill inline**, type values (e.g., phone/email/HSN), and click **Save details**.
6. Test **Collapse** (`chevron`) and **Dismiss** (`X`), refresh the page to verify persistence, then click **Show Quick-Fix** to restore.

---

## 3. Track 3 — Background Learning Copilot & Transparency Controls

1. Save or Quick-Fix the same choice repeatedly (e.g., set an item category/token's HSN code or accept a suggestion twice).
2. Open **Settings -> AI Settings -> Copilot Background Learning & Personalization** (or click the **Memory** dialog inside the Indi Sidekick drawer):
   - Verify the newly learned pattern appears with provenance, acceptance count, and confidence percentage (and verify zero raw GSTIN/PAN/phone/email PII appears).
   - Open Indi Sidekick and ask a relevant workflow/item question to confirm personalization applies cleanly without overriding explicit rules.
3. Dismiss or **Undo** an unwanted suggestion repeatedly (or click the trash icon on a single pattern) and verify it drops to suppressed / is removed and stops surfacing.
4. Toggle **Background learning: Paused** and confirm learned patterns are bypassed in Sidekick / Quick-Fix and new actions do not record signals while paused.
5. Resume learning and click **Reset learned patterns** -> verify the learned profile clears immediately.
