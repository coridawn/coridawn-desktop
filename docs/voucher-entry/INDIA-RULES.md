# India Statutory Compliance & Accounting Invariants (v3)

**Author:** Indisoftpro Engineering  
**Version:** 3.0  
**Status:** Engineering-Verified & Production-Approved  
**Target:** Voucher Entry Studio v3 (`components/entry-flow/v3/`)

---

## 1. Statutory Foundations (Official Sources)

Every document, tax field, date format, and number series in Indisoftpro strictly follows statutory mandates enacted by the Government of India and the Central Board of Indirect Taxes and Customs (CBIC).

### 1.1 CGST Rules, 2017 — Rule 46 (Tax Invoice Mandatory Fields)

Under Section 31 of the CGST Act read with Rule 46 of CGST Rules 2017, every Tax Invoice issued by a registered person MUST contain:

1. **Supplier Identification:** Legal / Trade name, registered address, GSTIN, and State Code.
2. **Consecutive Serial Number:** A consecutive serial number not exceeding 16 characters, in one or multiple series, containing alphabets, numerals and special characters (hyphen `-` and slash `/` only), unique for a Financial Year (e.g. `INV/26-27/0001`).
3. **Date of Issue:** Indian standard date format (`DD/MM/YYYY`).
4. **Recipient Information:**
   - Registered recipient: Name, address, and GSTIN/UIN.
   - Unregistered recipient: B2C designation. If taxable value exceeds ₹50,000, recipient name, delivery address, and State Code are mandatory.
5. **Place of Supply (PoS):** State name and 2-digit state code (Rule 46(n)).
6. **Statutory Supply Classification:**
   - **Intra-State Supply:** Supplier State Code == PoS State Code $\rightarrow$ CGST + SGST levied equally.
   - **Inter-State Supply:** Supplier State Code != PoS State Code $\rightarrow$ IGST levied in full.
7. **HSN / SAC Code:** 4-digit HSN for turnover $\le$ ₹5 Cr; 6-digit HSN for turnover > ₹5 Cr.
8. **Line Attributes:** Description, quantity, unit of measurement (UQC), rate per unit, gross amount, and trade discount.
9. **Tax Computation:** Taxable value, tax rate per component, and amount of tax charged (CGST, SGST, IGST, Cess).
10. **Reverse Charge Mechanism (RCM):** Clear declaration whether tax is payable on reverse charge basis (`Yes` / `No`).
11. **Authorised Signatory:** Signature or computer-generated declaration.

### 1.2 CGST Rules, 2017 — Rule 53 (Credit and Debit Notes)

- Credit Note (Sales Return / Post-sale discount): Must contain serial number, date, recipient details, and explicit reference to the original Tax Invoice number and date.
- Debit Note (Purchase Return / Supplementary charge): Must link to original purchase bill with reason code.

### 1.3 CGST Rules, 2017 — Rule 48(4) (Electronic Invoicing / e-Invoice)

- Applicable to registered taxpayers whose aggregate annual turnover exceeds ₹5 Crore in any preceding financial year from 2017-18 onwards (CBIC Notification No. 10/2023-Central Tax).
- Generation of 64-character Invoice Reference Number (IRN) and digitally signed QR code via the Invoice Registration Portal (IRP/NIC).
- The dynamic QR code must be physically printed on the invoice copy for recipient verification.

### 1.4 CGST Rules, 2017 — Rule 138 (e-Way Bill)

- Mandatory for consignment movement of goods where consignment value exceeds ₹50,000.
- Part A: Recipient GSTIN, Place of Delivery, Invoice No & Date, Value of Goods, HSN Code.
- Part B: Transporter ID, Vehicle Number, Distance in Kilometres.

### 1.5 Income Tax Act, 1961 — TDS & TCS Sections

- **Section 194Q (TDS on Purchase of Goods):** Buyer responsible for paying any sum to resident seller for purchase of goods exceeding ₹50 Lakh in a FY must deduct TDS @ 0.1% (or 5% if seller PAN is missing).
- **Section 206C(1H) (TCS on Sale of Goods):** Seller receiving consideration exceeding ₹50 Lakh for sale of goods collects TCS @ 0.1% from the buyer.
- **Section 194C / 194J:** Contractor and Professional service fee tax deductions.

---

## 2. Document Anatomy Implemented in Studio v3

| Section              | Statutory Mandate           | Studio v3 Implementation                                                                                                                                                                                                 |
| -------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Header**           | Rule 46(a), (b), (c)        | Logo, Trade Name, GSTIN, State Code, Document Title selector, Series Number (`INV/26-27/0001`), Print copy badge (`Original for Recipient`, `Duplicate for Transporter`, `Triplicate for Supplier`)                      |
| **Party Block**      | Rule 46(d), (e), (n)        | Searchable party dropdown with real-time GSTIN badge, Place of Supply state picker, and single statutory indicator line (`Supply: Maharashtra → Karnataka · Inter-state (IGST)`)                                         |
| **Details Grid**     | Rule 46(b), (f)             | Indian DD/MM/YYYY date inputs with shortcut keys (`t`, `y`, `+7`, `+30`, `eom`), `Net 30 ▾` credit preset chip positioned below label without wrapping, progressive disclosure chips for PO Number and Transport details |
| **Line Items Table** | Rule 46(g), (h), (i), (j)   | Monday-grade interactive data grid, sentence-case aligned headers, HSN/SAC input, inline calculation ($Qty \times Rate - Discount$), stock item lookup with unit                                                         |
| **Totals Stack**     | Rule 46(k), (l)             | Subtotal, progressive chips for `+ Discount`, `+ Additional charges`, `+ TDS`, `+ TCS`, expandable GST breakdown, Indian amount in words via `@indisoftpro/i18n`                                                         |
| **Statutory Footer** | Rule 46(m), (p), Rule 48(4) | HSN/SAC summary table (Taxable, CGST, SGST, IGST, Total), Bank Account details (Bank Name, A/C No, IFSC), Dynamic NPCI UPI QR code, Authorised Signatory slot                                                            |

---

## 3. Monetary & Accounting Invariants

1. **No Floating Point Arithmetic:** All currency values, tax computations, discounts, and ledger postings use `Decimal.js` and PostgreSQL `numeric(18,2)`.
2. **Double-Entry Integrity:** Vouchers write only to the double-entry accounting ledger through `packages/kernel` with strict atomicity and tenant isolation.
3. **Gapless Voucher Numbering:** Voucher series numbers are allocated atomically inside tenant transactions to guarantee gapless legal compliance for every fiscal year.
