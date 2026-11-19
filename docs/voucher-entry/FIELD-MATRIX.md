# Voucher Entry Studio — Comprehensive Field Coverage Matrix

This matrix documents the status of every required statutory and commercial field across Indian accounting voucher types. In compliance with the Honesty & Evidence Ladder, only the five sanctioned statuses are used:

- `VERIFIED-E2E`: Automated Playwright test + screenshot proof
- `VERIFIED-SANDBOX`: Verified against provider sandbox with logs
- `IMPLEMENTED-UNVERIFIED`: Fully coded, schema validated, awaiting end-to-end suite pass
- `GATED`: Blocked on external human KYC / credentials / physical hardware
- `NOT DONE`: Deliberately deferred or unsupported with reason

---

## 1. Tax Invoice / Bill of Supply (Sales)

### 1.1 Supplier Block

| Field                       | Statutory Basis     | Stored |     Validated      | Rendered on Paper | Status                   |
| :-------------------------- | :------------------ | :----: | :----------------: | :---------------: | :----------------------- |
| Legal Name                  | GST Sec 31(1)       |  Yes   |        Yes         |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Trade Name                  | GST Sec 31(1)       |  Yes   |        Yes         |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Logo / Brand Mark           | Commercial          |  Yes   |    URL / Bytes     |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Principal Address           | GST Sec 31(1)       |  Yes   |        Text        |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| State + 2-digit Code        | GST Rule 46(d)      |  Yes   |     GST Master     |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| PIN Code                    | GST Rule 46         |  Yes   |      6-digit       |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| GSTIN                       | GST Rule 46(d)      |  Yes   | Checksum (15-char) |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| PAN                         | Income Tax Sec 139A |  Yes   |   10-char regex    |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Phone & Email               | Commercial          |  Yes   |    RFC / E.164     |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Udyam / MSME No.            | MSMED Act Sec 15    |  Yes   |  UDYAM-XX-XX-XXXX  |     Optional      | `IMPLEMENTED-UNVERIFIED` |
| Trade Licences (FSSAI/Drug) | Regulatory          |  Yes   |       Master       |     Optional      | `IMPLEMENTED-UNVERIFIED` |

### 1.2 Document Header & Context

| Field                                         | Statutory Basis | Stored |    Validated     | Rendered on Paper | Status                   |
| :-------------------------------------------- | :-------------- | :----: | :--------------: | :---------------: | :----------------------- |
| Document Title (Tax Invoice / Bill of Supply) | GST Rule 46(a)  |  Yes   |       Enum       |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Financial Year Voucher Number                 | GST Rule 46(b)  |  Yes   |  Unique Series   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Issue Date (Asia/Kolkata)                     | GST Rule 46(c)  |  Yes   |    ISO / Date    |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Due Date / Credit Terms                       | Commercial      |  Yes   |       Date       |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Place of Supply (POS State)                   | IGST Sec 10-12  |  Yes   |  GST State Code  |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Supply Type (B2B, B2C, SEZ, Export)           | GST Rule 46     |  Yes   |       Enum       |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Reverse Charge Flag (RCM)                     | GST Rule 46(p)  |  Yes   |     Boolean      |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Copy Label (Original/Duplicate/Triplicate)    | GST Rule 48(1)  |  Yes   |       Enum       |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| PO Number & Date                              | Commercial      |  Yes   |   Text / Date    |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| E-Way Bill No. & Vehicle No.                  | E-Way Rules 138 |  Yes   |  Config / Draft  |   Sheet Drawer    | `IMPLEMENTED-UNVERIFIED` |
| IRN & Signed QR Code                          | GST Rule 48(4)  |  Yes   | Sandbox Pipeline |        Yes        | `GATED`                  |

### 1.3 Buyer / Recipient Details

| Field                            | Statutory Basis | Stored |     Validated      | Rendered on Paper | Status                   |
| :------------------------------- | :-------------- | :----: | :----------------: | :---------------: | :----------------------- |
| Bill-To Customer Name            | GST Rule 46(e)  |  Yes   |  Combobox / Text   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Walk-in / Cash Customer Option   | B2C Trade       |  Yes   |        Flag        |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Bill-To Address & State Code     | GST Rule 46(e)  |  Yes   |       Master       |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Bill-To GSTIN (Optional for B2C) | GST Rule 46(e)  |  Yes   | Checksum (15-char) |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Ship-To Consignee Details        | GST Rule 46(f)  |  Yes   |    Master / Own    |        Yes        | `IMPLEMENTED-UNVERIFIED` |

### 1.4 Line Items Table

| Field                             | Statutory Basis    | Stored |    Validated    | Rendered on Paper | Status                   |
| :-------------------------------- | :----------------- | :----: | :-------------: | :---------------: | :----------------------- |
| Line Serial (#)                   | Commercial         |  Yes   |    Auto 1..N    |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Item Name & Description           | GST Rule 46(g)     |  Yes   |    Non-empty    |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| HSN / SAC Code                    | GST Rule 46(h)     |  Yes   |   4/6/8-digit   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Quantity & Unit (UoM)             | GST Rule 46(i),(j) |  Yes   |   Decimal > 0   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Rate per Unit                     | GST Rule 46(k)     |  Yes   |  Decimal >= 0   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Discount (% or ₹)                 | GST Sec 15(3)      |  Yes   |     Decimal     |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Taxable Value                     | GST Rule 46(m)     |  Yes   | Server Computed |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| GST Rate & CGST/SGST/IGST Amounts | GST Rule 46(n)     |  Yes   |  Kernel Engine  |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Cess Rate & Amount                | GST Act            |  Yes   |  Kernel Engine  |        Yes        | `IMPLEMENTED-UNVERIFIED` |

### 1.5 Totals Stack & Statutory Calculations

| Field                                  | Statutory Basis  | Stored |   Validated   | Rendered on Paper | Status                   |
| :------------------------------------- | :--------------- | :----: | :-----------: | :---------------: | :----------------------- |
| Subtotal (Items)                       | Commercial       |  Yes   |  Decimal.js   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Additional Charges (Freight/Packing)   | GST Sec 15(2)    |  Yes   |  Decimal.js   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Tax Breakdown (CGST, SGST, IGST, Cess) | GST Rule 46      |  Yes   | Server Source |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| TCS (Tax Collected at Source)          | IT Act 206C(1H)  |  Yes   |  Decimal.js   |     Optional      | `IMPLEMENTED-UNVERIFIED` |
| Round-Off                              | Commercial       |  Yes   |  Decimal.js   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Total Invoice Amount (₹)               | GST Rule 46(o)   |  Yes   | Exact Decimal |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Amount in Words (Indian Format)        | Standard Banking |  Yes   | Lakhs/Crores  |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Advance Received / Settlement          | Commercial       |  Yes   |  Decimal.js   |        Yes        | `IMPLEMENTED-UNVERIFIED` |
| Balance Due                            | Commercial       |  Yes   |  Decimal.js   |        Yes        | `IMPLEMENTED-UNVERIFIED` |

### 1.6 Document Footer & Settlement

| Field                                  | Statutory Basis | Stored |    Validated    |  Rendered on Paper  | Status                   |
| :------------------------------------- | :-------------- | :----: | :-------------: | :-----------------: | :----------------------- |
| Verified Company Bank Details          | Banking / RBI   |  Yes   | Company Profile | Yes (if configured) | `IMPLEMENTED-UNVERIFIED` |
| NPCI Dynamic UPI QR Code               | UPI Specs       |  Yes   |  Verified VPA   | Yes (if configured) | `IMPLEMENTED-UNVERIFIED` |
| Payment Terms & Customer Notes         | Commercial      |  Yes   | Sanitized text  |         Yes         | `IMPLEMENTED-UNVERIFIED` |
| Legal Jurisdiction ("Subject to City") | Commercial      |  Yes   |     Profile     |         Yes         | `IMPLEMENTED-UNVERIFIED` |
| Statutory Declaration                  | GST Rule 46     |  Yes   |  Standard Text  |         Yes         | `IMPLEMENTED-UNVERIFIED` |
| Authorized Signatory Block             | GST Rule 46(q)  |  Yes   | Signatory name  |         Yes         | `IMPLEMENTED-UNVERIFIED` |
| HSN Summary Table                      | GST Rule 46     |  Yes   | Grouped summary |         Yes         | `IMPLEMENTED-UNVERIFIED` |

---

## 2. Other Voucher Types Coverage

| Voucher Type                     | Primary Ledger Inputs             | Settlement / Bank Controls             | Tax Computation           | Status                                        |
| :------------------------------- | :-------------------------------- | :------------------------------------- | :------------------------ | :-------------------------------------------- |
| **Purchase Bill**                | Supplier, Items/Expenses          | ITC Eligibility, RCM flag              | Input CGST/SGST/IGST      | `IMPLEMENTED-UNVERIFIED`                      |
| **Sales Return (Credit Note)**   | Original Invoice Ref, Reason      | Credit adjustment                      | Output GST reversal       | `IMPLEMENTED-UNVERIFIED`                      |
| **Purchase Return (Debit Note)** | Original Bill Ref, Reason         | Debit adjustment                       | ITC reversal              | `IMPLEMENTED-UNVERIFIED`                      |
| **Receipt Voucher**              | Customer, Cash/Bank Account       | Settlement against bills, UTR/Cheque # | Advance GST if applicable | `IMPLEMENTED-UNVERIFIED`                      |
| **Payment Voucher**              | Vendor/Expense, Cash/Bank Account | Cheque/NEFT ref, TDS deduction         | Withholding TDS lines     | `IMPLEMENTED-UNVERIFIED`                      |
| **Contra Voucher**               | Source Bank/Cash, Dest Bank/Cash  | Internal fund transfer, UTR            | Zero tax                  | `IMPLEMENTED-UNVERIFIED`                      |
| **Journal Voucher**              | Multi-account debit/credit grid   | Narration per line                     | Manual / adjustment       | `IMPLEMENTED-UNVERIFIED`                      |
| **Quotation / Estimate**         | Customer, Proposed items/rates    | Expiry date                            | Informational tax         | `NOT DONE` (Deferred to Sales Pipeline Phase) |
| **Delivery Challan**             | Consignee, Transport/Vehicle      | Job work / supply on approval          | Non-invoice GST challan   | `NOT DONE` (Deferred to Logistics Phase)      |
