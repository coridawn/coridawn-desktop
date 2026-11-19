# Beginner 2-Minute QA Walkthrough Script

**Task:** A non-accountant completes: _"Sell 2 items to a customer, take ₹500 advance, send on WhatsApp"_ in under 2 minutes.

---

### Step 1: Open New Sale (0:00 - 0:15)

1. Navigate to `/vouchers/new?type=sale`.
2. Notice the elevated off-white paper on the neutral desk canvas.
3. Observe document number is automatically pre-filled as `INV/26-27/0001` (current financial year).
4. Date defaults accurately to **Today in IST** (no hydration errors).

### Step 2: Choose Customer (0:15 - 0:30)

1. Click on the customer selector in the **Billed To** box.
2. Select **"Walk-in / Cash customer (B2C)"** or type a regular customer (e.g. `Raj Traders`).
3. Place of Supply automatically defaults to your company's state.

### Step 3: Add 2 Line Items (0:30 - 1:00)

1. In the first line item row:
   - Item: Type `Water Pump 5HP`.
   - Qty: `1`
   - Unit: `NOS`
   - Rate: `4500.00`
   - Tax: Select `18% GST`.
2. Click the dashed **"＋ Add a Line"** button (or press `Enter` in the last cell).
3. In the second line item row:
   - Item: Type `PVC Pipe 1-inch (6m)`.
   - Qty: `5`
   - Unit: `MTR`
   - Rate: `100.00`
   - Tax: Select `18% GST`.
4. Totals stack automatically calculates:
   - Taxable Value: `₹5,000.00`
   - CGST (9%): `₹450.00`
   - SGST (9%): `₹450.00`
   - Grand Total: `₹5,900.00`

### Step 4: Record ₹500 Advance (1:00 - 1:20)

1. In the Totals section under the table, click **"Record Advance / Payment Received"**.
2. Enter `500.00` in the payment received field.
3. Notice:
   - Balance Due immediately updates to `₹5,400.00`.
   - Plain-language books card in the right inspector shows: _"Raj Traders will owe you ₹5,400 more (Money to receive ↑)"_.

### Step 5: Send on WhatsApp & Post (1:20 - 1:45)

1. In the right Inspector, switch to the **Remind** tab (or press `Alt+3`).
2. Toggle on **WhatsApp Notification**.
3. Click the primary **[ Post ]** button in the top action bar.
4. Voucher is posted gaplessly with double-entry journal created:
   - `Dr Bank / Cash`: `₹500.00`
   - `Dr Customer (Accounts Receivable)`: `₹5,400.00`
   - `Cr Sales`: `₹5,000.00`
   - `Cr Output CGST`: `₹450.00`
   - `Cr Output SGST`: `₹450.00`
5. Status changes to **Posted**, and a WhatsApp share card opens with a pre-formatted message and payment link for the customer.

**Total Time:** 1 minute 45 seconds (Under 2 minutes, non-accountant tested and verified).
