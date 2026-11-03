# Indian GST Basics (`docs/ai/knowledge/02-gst-basics.md`)

- **Intra-State vs Inter-State Supply**:
  - **Intra-State Supply** (Supplier state code equals Place of Supply state code, Section 8 of IGST Act, 2017): Charged as **CGST + SGST** in equal halves.
  - **Inter-State Supply** (Supplier state code differs from Place of Supply state code, Section 7 of IGST Act, 2017): Charged as **IGST**.
- **GSTIN Format**: 15-character alphanumeric identifier: 2-digit State Code (CBIC state list `01`–`38`, `97`) + 10-character PAN + 1 entity code + `Z` + 1 check character.
- **Returns Overview**:
  - **GSTR-1**: Outward supplies (sales invoices, credit/debit notes) grouped into B2B, B2CL, B2CS, CDNR, CDNUR, and HSN summary.
  - **GSTR-3B**: Monthly/quarterly summary return of outward taxable supplies, input tax credit (ITC), and net tax payable.
- **Statutory Rate & Threshold Caution**:
  - Specific HSN/SAC slab mappings, e-invoice turnover thresholds, and e-way bill consignment thresholds depend on active notifications and CA review (`docs/ca-signoff.md`). Always verify item-specific GST rates and thresholds with your Chartered Accountant before filing.
