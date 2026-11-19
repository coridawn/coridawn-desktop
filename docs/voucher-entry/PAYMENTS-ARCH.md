# Payment Architecture & RBI Regulatory Compliance

## 1. Architectural Model: BYO Merchant Gateway vs Platform Split

### 1.1 The Regulatory Boundary (RBI Guidelines on Payment Aggregators)

Under Reserve Bank of India (RBI) circular **DPSS.CO.PD.No.1810/02.14.008/2019-20** ("Guidelines on Regulation of Payment Aggregators and Payment Gateways"):

1. **Unlicensed Aggregation is Prohibited:** A technology platform (such as Indisoftpro) cannot accept funds from a customer on behalf of a merchant, pool those funds into an intermediary account, and subsequently disburse them to the merchant unless the platform holds a formal **Certificate of Authorization (CoA) as a Payment Aggregator** issued by the RBI under Section 7 of the Payment and Settlement Systems Act, 2007 (PSS Act).
2. **Strict Escrow Routing:** Licensed Payment Aggregators (such as Cashfree Payments India Private Limited, RBI CoA No. 19/2023) maintain designated nodal/escrow accounts with scheduled commercial banks to handle customer payments. Settlements must be made directly to the merchant's verified current account within T+1 / T+2 days.
3. **Architecture Decision for Indisoftpro:**
   - **Phase 1 (Default Production): BYO (Bring Your Own) Cashfree Credentials.**
     - The tenant creates their own merchant account directly with Cashfree and undergoes direct KYC and RBI compliance checks.
     - The tenant supplies their own Cashfree App ID and Secret Key in Indisoftpro.
     - All customer payment links, UPI QR codes, and checkout sessions are initiated using the **tenant's merchant ID**.
     - Customer funds flow **directly** from NPCI/banks to Cashfree's escrow, and from Cashfree's escrow **directly into the tenant's bank account**.
     - **Zero tenant money ever touches Indisoftpro's bank accounts.** Indisoftpro acts strictly as a Technology Service Provider (TSP) / SaaS frontend.
   - **Phase 2 (Future Extension): Cashfree Platform Partner Split / Connected Accounts.**
     - When Cashfree's Marketplace/Split API is integrated, sub-merchants are boarded with Cashfree e-KYC.
     - Platform commissions or SaaS fee auto-deductions can only occur through Cashfree's licensed split settlement API, maintaining strict compliance with RBI escrow regulations.
   - **Action Item for Owner:** Confirm this architecture and operational model with your legal, regulatory, and financial compliance counsel before initiating high-volume live collections.

---

## 2. Cashfree Payment Gateway API Specification

Indisoftpro integrates with Cashfree Payment Gateway **API Version: 2023-08-01**.

### 2.1 API Endpoints

- **Sandbox Environment:** `https://sandbox.cashfree.com/pg`
- **Production Environment:** `https://api.cashfree.com/pg`
- **Required Request Headers:**
  - `x-api-version: 2023-08-01`
  - `x-client-id: <CASHFREE_APP_ID>`
  - `x-client-secret: <CASHFREE_SECRET_KEY>`
  - `Content-Type: application/json`

### 2.2 Payment Link Creation (`POST /links`)

```json
{
  "customer_details": {
    "customer_name": "Sharma Traders",
    "customer_phone": "9876543210",
    "customer_email": "sharma@example.com"
  },
  "link_amount": 5310.0,
  "link_currency": "INR",
  "link_id": "cf_link_a1b2c3d4e5f67890",
  "link_purpose": "Invoice INV/26-27/0001",
  "link_notify": {
    "send_sms": false,
    "send_email": false
  },
  "link_auto_reminders": false,
  "link_expiry_time": "2026-12-13T23:59:59Z"
}
```

### 2.3 Webhook Verification & Replay Protection

- Cashfree signs webhooks using HMAC-SHA256:
  - Header: `x-webhook-timestamp` (Unix epoch seconds or milliseconds)
  - Header: `x-webhook-signature` (Base64-encoded HMAC-SHA256 signature)
  - Signature string: `${timestamp}${rawBody}`
  - Key: The tenant's or platform's `CASHFREE_SECRET_KEY`
- Indisoftpro verification steps:
  1. Timestamp window check: `|now - timestamp| <= 300,000 ms` (5 minutes) to prevent replay attacks.
  2. Compute expected HMAC: `crypto.createHmac("sha256", secretKey).update(timestamp + rawBody).digest("base64")`.
  3. Constant-time timing-safe comparison: `crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(received))`.
  4. Idempotency store: Check `provider_event_id` or `link_id + event_time` before processing to prevent duplicate double-crediting.

---

## 3. Auto-Reconciliation & Accounting Intelligence

### 3.1 Voucher Reconciliation Logic

When a webhook reports `PAYMENT_SUCCESS` or `link_status: "PAID"`:

1. **Snapshot Amount Comparison:**
   - The received amount is compared against the snapshot of the voucher balance.
   - **Exact Match:** The payment link is marked `paid`, and an automatic `money-in` / `Payment Receipt` voucher draft is created or settled against the sales invoice.
   - **Amount Mismatch (Short or Excess Payment):**
     - Payment is flagged as `mismatch_hold`.
     - System does **NOT** auto-close the invoice.
     - An audit log entry is written, and an in-app alert is generated for manual accounting review.

### 3.2 TDS Short-Pay Detection

In Indian B2B commerce, corporate buyers frequently deduct Tax Deducted at Source (TDS) under Income Tax Act, 1961:

- **Section 194C (Contractors / Services):** 1% (Individual/HUF) or 2% (Company/Firm).
- **Section 194J (Professional / Technical Fees):** 10% (Professional) or 2% (Technical).
- **Section 194Q (Purchase of Goods):** 0.1% for turnover > ₹50 Lakhs.

When customer pays an amount that exactly equals `(1 - TDS_Rate) * Invoice_Amount` (e.g., exactly 98% or 90% of total):

- Indisoftpro highlights: _"Customer deducted ₹X (2.0% TDS u/s 194C). Generate TDS Certificate / Form 16A tracking entry?"_
- Recommended double-entry split:
  - `Dr Bank Account`: ₹ received
  - `Dr TDS Receivable (Current Assets)`: ₹ deducted
  - `Cr Customer Ledger`: ₹ full gross invoice balance

### 3.3 Gateway Fee Accounting Suggestion

Cashfree MDR (Merchant Discount Rate) is typically 1.95% + 18% GST for cards or 0% for UPI:

- The net settlement differs from gross customer payment.
- Indisoftpro suggests:
  - `Dr Bank Account`: Net settlement
  - `Dr Payment Gateway Charges (Indirect Expenses)`: MDR base fee
  - `Dr Input CGST / SGST (18%)`: Tax on gateway fee
  - `Cr Payment Gateway Clearing / Customer`: Gross amount
