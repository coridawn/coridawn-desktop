---
id: gst-and-einvoice
title: GST Compliance, Tax Settings & E-Invoices
route: /gst
actionLabel: Open GST
relatedRoutes:
  - /gst
  - /gst/settings
  - /gst/rates
  - /gst/tds-tcs
  - /gst/compliance
  - /gst/e-invoices
keywords:
  - gst
  - gstr1
  - gstr-1
  - gstr3b
  - gstr-3b
  - itc
  - gst rates
  - tax settings
  - einvoice
  - e-invoice
  - e-way
  - irn
---

# GST Compliance, Tax Settings & E-Invoices

Monitor your outward GST liability, Input Tax Credit (ITC), tax slabs, and e-Invoice readiness in the **GST** section under **Books** (`/gst`).

## GST Summary & Return Windows

- Open **GST** (`/gst`) to review outward tax, inward ITC, and net GST payable for any date range, or download **CSV** / **Excel** summaries directly from the page.
- Standard Indian GST filing reminders: **GSTR-1** outward supply details (typically due on the 11th of the following month for monthly filers) and **GSTR-3B** summary return & tax payment (typically due on the 20th). Verify statutory deadlines with your CA/CMA for QRMP or state-specific extensions.

## Configuring Tax Settings & Rates

1. Open **GST** (`/gst`) -> **Tax settings** (`/gst/settings`) to configure your e-Invoice and e-Way bill thresholds, GSP mode, and encrypted NIC IRP / E-Way API sub-user credentials for gstinapi.in.
2. Open **GST Tax Rates** (`/gst/rates`) to inspect configured GST slabs (`0%`, `5%`, `12%`, `18%`, `28%`) and cess rules.
3. Open **E-Invoices** (`/gst/e-invoices`) to track IRN / signed QR status on eligible B2B invoices (live NIC IRP when gstinapi.in keys + IRP credentials are saved, or offline `MOCK` mode for testing).
4. Open **TDS, TCS & Charges** (`/gst/tds-tcs`) to verify deductee PAN status (detecting Individual/HUF 1%, Company/Firm 2%, or Inoperative PAN 20% TDS u/s 206AA), review statutory withholding, and manage ledger-backed Freight/Packing charges.
5. Open **Compliance & MSME** (`/gst/compliance`) to run Supplier GSTR-1/3B Filing Track checks (Sec. 16(2)(aa) ITC Safe vs ITC at Risk), monitor 45-day MSME Section 43B(h) payable risk, monthly GST/TDS/Advance Tax due dates, and upload GSTR-2B JSON. Use **Tally XML** on `/gst` to export complete TallyPrime Masters and Vouchers XML.
