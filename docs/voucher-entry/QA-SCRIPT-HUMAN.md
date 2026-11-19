# Voucher Entry Studio — Manual QA Staging Verification Script

**Document Version:** 1.0.0 (Production Release)  
**Target Environment:** Staging / Pre-Production  
**Audience:** QA Engineers, Product Managers, Pre-Release Auditors  
**Scope:** Voucher Entry & Invoicing Studio (`apps/app`)  
**Currency Standard:** Indian Rupee (₹), `numeric(18,2)` — zero floating point drift

---

## Pre-requisites & Test Setup

1. **Browser:** Google Chrome or Microsoft Edge (Chromium >= 120), viewport maximized on a standard 1080p display (1920×1080) and a laptop display (1366×768). Mobile testing on Chrome DevTools iPhone 12/13/14 (390×844).
2. **User Account:** Authenticated company owner / accountant on test company `Indisoftpro Traders Pvt Ltd` (GSTIN: `27AAPFU0939F1ZV`, State: `27 — Maharashtra`).
3. **Master Data Seeded:** Ensure company masters (debtors, creditors, GST output/input ledgers, default items) are initialized.

---

## Test Scenario 1: Golden Path — Intra-State B2B Tax Invoice (Balanced to the Paisa)

### Objective

Verify that line item entries, HSN codes, and intra-state GST (CGST + SGST) compute with 100% mathematical precision and post balanced journal vouchers.

### Steps

1. Navigate to `http://<staging-url>/vouchers/new?type=sales`.
2. Inspect the document header:
   - Verify the document title is prominently displayed as **"TAX INVOICE"**.
   - Verify the copy badge displays **"Original for Recipient"**.
   - Verify supplier block shows `Indisoftpro Traders Pvt Ltd`, `GSTIN: 27AAPFU0939F1ZV`, `State: 27 — Maharashtra`.
3. Select Customer:
   - Click customer combobox in **Billed To** / Party block.
   - Select or type `Apex Logistics`.
   - Verify Customer GSTIN displays `27AABCA1234F1Z5` and Place of Supply displays `27 — Maharashtra`.
4. Enter Line Items:
   - **Line 1:**
     - Item: `Office Automation Suite`
     - HSN/SAC: `998313`
     - Qty: `1`
     - Rate: `45,000.00`
     - Tax %: `18%`
   - Click **"+ Add a Line"** (or press keyboard shortcut `Enter` in the last cell).
   - **Line 2:**
     - Item: `Technical Consulting Support`
     - HSN/SAC: `998311`
     - Qty: `2`
     - Rate: `2,500.00`
     - Tax %: `18%`
5. Inspect Live Totals Stack (verify figures match exactly):
   - **Subtotal:** `₹50,000.00`
   - **CGST (9.00%):** `₹4,500.00`
   - **SGST (9.00%):** `₹4,500.00`
   - **IGST:** `₹0.00`
   - **Invoice Total:** `₹59,000.00`
   - **Amount Due:** `₹59,000.00`
6. Inspect HSN/SAC Summary Table on the sheet:
   - Line 1: HSN `998313`, Taxable `₹45,000.00`, CGST `₹4,050.00`, SGST `₹4,050.00`, Total `₹8,100.00`.
   - Line 2: SAC `998311`, Taxable `₹5,000.00`, CGST `₹450.00`, SGST `₹450.00`, Total `₹900.00`.
   - HSN Totals: Taxable `₹50,000.00`, Total Tax `₹9,000.00`.
7. **Expected Result:** Pass. All totals match to the paisa. No NaN, no undefined, no floating-point rounding errors.

---

## Test Scenario 2: Inter-State B2B Tax Invoice (IGST Computation)

### Objective

Verify that when the recipient's state differs from the supplier's state, tax shifts entirely from CGST+SGST to Integrated Goods & Services Tax (IGST).

### Steps

1. Navigate to `/vouchers/new?type=sales`.
2. Select Customer: `Gujarat Polymer Works` (GSTIN: `24AABCG5678H1Z1`, State: `24 — Gujarat`).
3. Verify that the **Place of Supply** auto-updates to `24 — Gujarat`.
4. Enter Line Item:
   - Item: `Industrial Raw Plastic Pellets`
   - HSN: `3901`
   - Qty: `10`
   - Unit: `KGS`
   - Rate: `1,250.00`
   - Tax %: `18%`
5. Inspect Totals Stack:
   - **Subtotal:** `₹12,500.00`
   - **CGST:** `₹0.00` (or `—`)
   - **SGST:** `₹0.00` (or `—`)
   - **IGST (18.00%):** `₹2,250.00`
   - **Grand Total:** `₹14,750.00`
6. **Expected Result:** Pass. IGST is applied exclusively for inter-state supply.

---

## Test Scenario 3: Item Master Quick-Create & Statutory HSN Validation

### Objective

Verify that users can quickly create stock items directly from the voucher grid with immediate statutory GST rule enforcement.

### Steps

1. In the line items table, click the item picker on an empty line.
2. Type a non-existent item name: `Custom High-Tensile Wire`.
3. Click **"+ Create Custom High-Tensile Wire"** to open `QuickCreateItemDialog`.
4. Test validation failure on invalid goods HSN:
   - In HSN input, enter `9983` (Services chapter).
   - Attempt to save with Type = `Goods`.
   - **Expected:** Form rejects submission with warning: _"Goods HSN must be 4 or 6 digits in Chapters 01–97."_
5. Correct the input:
   - Enter HSN: `8544` (Electrical insulated wire).
   - Unit: `MTR`.
   - Default Rate: `180.00`.
   - Tax Slab: `18%`.
   - Click **Save & Insert**.
6. **Expected Result:** Pass. Item is saved to item master, automatically inserted into the line item row, and default tax/rate are populated.

---

## Test Scenario 4: Truthful Settings Rail & Document Safeguards

### Objective

Verify that unconfigured payment gateways and bank accounts do not leak fake or fabricated demo data onto official tax invoices.

### Steps

1. Open the right-hand **Settings Rail** (or switch to **Collect** tab).
2. If company bank details are not configured:
   - Verify the **Bank Details** switch is disabled (`data-testid="toggle-bank"`).
   - Verify a clean badge or helper text appears: _"Add bank details in company profile"_.
   - Verify NO fake bank name, dummy account number, or placeholder IFSC appears on the paper sheet.
3. If UPI keys are not configured:
   - Verify the **NPCI UPI QR** switch is disabled (`data-testid="toggle-upi"`).
   - Verify NO fake UPI QR code is rendered on the document sheet.
4. **Expected Result:** Pass. Zero fabricated demo data reaches the paper document.

---

## Test Scenario 5: Voucher Posting & Post-Success Modal

### Objective

Verify voucher persistence, gapless numbering, dirty-state transition, and delivery options.

### Steps

1. Complete a valid tax invoice with total `₹59,000.00`.
2. Note the invoice number (e.g., `INV/26-27/0001` or `SLS/2026-27/0001`).
3. Click the primary **Post** button in the action bar.
4. Observe the interface transition:
   - Action bar transitions to "Posted".
   - Paper receives a clean **"POSTED"** visual stamp that does NOT overlap or obscure the invoice number or dates.
5. Inspect the **Post-Success Modal**:
   - Verify the modal header announces successful posting with document number.
   - Verify **"Share on WhatsApp"** button is present and generates a valid `https://wa.me/?text=...` link.
   - Verify **"Copy Link"** button is present and copies the `/pay/[token]` link to clipboard.
   - Verify **"Download / Print PDF"** and **"Record Payment"** actions are present and functional.
6. **Expected Result:** Pass. Clean voucher lifecycle transition with all statutory and communication options available.

---

## Test Scenario 6: Customer Payment Page (`/pay/[token]`)

### Objective

Verify that the public-facing customer payment page shows the exact verified invoice amount, seller identity, and NPCI dynamic QR.

### Steps

1. Paste the copied `/pay/[token]` URL into an incognito/private browser tab.
2. Inspect the customer pay screen:
   - Verify Seller legal name displays: `Indisoftpro Traders Pvt Ltd`.
   - Verify Seller GSTIN displays: `27AAPFU0939F1ZV`.
   - Verify Invoice Number matches the posted invoice.
   - Verify Grand Total matches the posted amount exactly: `₹59,000.00`.
3. Inspect payment methods:
   - Verify dynamic UPI QR code is rendered with merchant VPA and exact invoice amount parameter (`am=59000.00`).
   - Verify footer displays clean copyright with NO unverifiable claims or internal pricing leaks.
4. **Expected Result:** Pass. 100% tie-out between accounting invoice total and customer checkout amount.

---

## Test Scenario 7: Viewport Responsiveness Audit

### Objective

Verify UX composition across standard desktop (1920×1080), small laptop (1366×768), and mobile (390×844).

### Steps

1. **1920×1080 (Full Desktop):**
   - Three-column layout: Form / Canvas / Settings Rail all visible without horizontal overflow.
   - A4 sheet fits visible workspace by default.
2. **1366×768 (Small Laptop):**
   - Live paper canvas collapses into preview modal/drawer to preserve form column width (>= 520px).
   - Page header does NOT wrap to 3 lines.
   - Date picker and select dropdowns render without truncation.
3. **390×844 (Mobile Viewport):**
   - Dedicated mobile editor activates (`MobileForm.tsx`).
   - Line items can be added, edited, and deleted.
   - All interactive touch targets (buttons, inputs) satisfy the minimum 44×44px hit-box requirement.
4. **Expected Result:** Pass across all viewports.
