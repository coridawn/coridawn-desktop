# E-Invoice (IRN/QR) & E-Way Bill Architecture

## 1. Statutory Framework & Eligibility

### 1.1 Notification No. 10/2023-Central Tax (10 May 2023)

- Under Section 31 read with Rule 48(4) of the CGST Rules, 2017:
  - Any registered person whose aggregate annual turnover in any preceding financial year from 2017-18 onwards exceeds **₹5 Crore** must issue an e-invoice for B2B supplies, exports, and SEZ transactions.
  - Effective Date: **1st August 2023**.
- **Mandatory Transactions:**
  - B2B (Business to Business registered under GST).
  - B2G (Business to Government entities with GSTIN).
  - Exports (with or without payment of tax: `EXPWP`, `EXPWOP`).
  - SEZ Supplies (with or without payment of tax: `SEZWP`, `SEZWOP`).
  - Deemed Exports (`DEXP`).
- **Exempt from IRN Generation (Rule 48(4)):**
  - B2C transactions (Consumer supplies do not take an IRN; they carry a dynamic UPI QR code).
  - Insurers, banking companies, financial institutions, NBFCs.
  - Goods Transport Agencies (GTA).
  - Passenger transport services.
  - Multiplex cinema admission tickets.
  - SEZ Units (Developers are subject to e-invoicing).

### 1.2 Statutory 24-Hour Cancellation Window

- Under NIC IRP guidelines and Rule 48(4):
  - An active IRN can be cancelled on the portal **only within 24 hours** of initial generation.
  - Cancellation after 24 hours is strictly prohibited by the IRP system.
  - When an invoice requires modification or voiding after 24 hours, the seller must issue a **Credit Note (CRN)** or **Debit Note (DBN)** referencing the original invoice.

---

## 2. Technical Implementation & Schema

### 2.1 NIC Schema Version 1.03

- Payload conforms to the standard NIC IRP JSON Schema v1.03.
- Key sections:
  - `TranDtls`: Tax Scheme (`GST`), Supply Type, Reverse Charge (`Y`/`N`), E-Commerce GSTIN.
  - `DocDtls`: Document Type (`INV`, `CRN`, `DBN`), Serial Number, Date (`DD/MM/YYYY`).
  - `SellerDtls`: GSTIN, Legal Name, Trade Name, Address, Location, PIN, State Code.
  - `BuyerDtls`: GSTIN, Legal Name, Place of Supply (`Pos`), PIN, State Code.
  - `ItemList`: Line items with HSN/SAC (4/6/8 digits), Qty, Unit, Unit Price, Gross Amount, Discount, Taxable Value (`AssAmt`), CGST/SGST/IGST rates and amounts.
  - `ValDtls`: AssVal, CGST, SGST, IGST, Cess, Round-off, Total Invoice Value.

### 2.2 Pre-Flight Validation Rules

Before any API call is made to the IRP, Indisoftpro validates:

1. **GSTIN Checksum & State Consistency:** Validates 15-character GSTIN checksum and ensures the first 2 digits match the declared State Code.
2. **PIN Code Verification:** 6-digit valid numeric PIN.
3. **HSN Code Length:** For turnover > ₹5 Crore, 6-digit HSN is required; minimum 4 digits.
4. **Totals Reconciliation:** `AssVal + CGST + SGST + IGST + Cess + RndOffAmt == TotInvVal` (within ₹1.00 tolerance).
5. **No Future Dates:** Invoice date cannot be in the future.

### 2.3 Voucher Immutability & Locking

- Once an invoice receives a valid IRN (`status: "generated"`):
  - The voucher is **locked** against edits.
  - The UI prevents changing lines, quantities, rates, tax codes, or party.
  - Any post-issuance changes must follow the statutory Credit/Debit Note path.

---

## 3. E-Way Bill Integration

- **Threshold:** Consignment value > ₹50,000 (or state-specific threshold such as ₹1,00,000 for intra-state movement in Maharashtra/Delhi).
- **Part A:** Automatically derived from invoice and IRN details.
- **Part B:** Captured from the "Transport" settings chip: Transporter ID, Transporter Name, Vehicle Number, Distance (in km).
- **Validity Calculation:** 1 day per 200 km (standard cargo) or 1 day per 20 km (over-dimensional cargo). Minimum validity is 1 day.

---

## 4. Plain-Language NIC Error Mappings

| NIC Code | IRP Error Message            | Indisoftpro In-App Explanation                                                                              |
| :------- | :--------------------------- | :---------------------------------------------------------------------------------------------------------- |
| **2150** | Duplicate IRN                | An invoice with this document number has already been registered on the GST portal for this financial year. |
| **2180** | Invalid HSN Code             | HSN code must be at least 6 digits for businesses with turnover > ₹5 Crore.                                 |
| **2245** | Inactive Recipient GSTIN     | The buyer's GSTIN is cancelled or suspended on the GST Portal. Please verify with the customer.             |
| **2174** | Invalid PIN Code             | The PIN code provided does not exist in the Postal Index master.                                            |
| **2281** | Distance Exceeded            | The pin-to-pin distance provided exceeds standard route limits by more than 10%.                            |
| **2301** | 24-Hour Cancellation Expired | Under GST Rule 48(4), an IRN cannot be canceled on the portal after 24 hours. Issue a Credit Note instead.  |
