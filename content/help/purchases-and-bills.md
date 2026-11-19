---
id: purchases-and-bills
title: Purchase Orders, GRNs & Supplier Bills (3-Way Match)
route: /vouchers?type=purchases
actionLabel: Open Purchases
relatedRoutes:
  - /vouchers?type=purchases
  - /purchases/orders
  - /purchases/grn
  - /vouchers/new?flow=purchase
  - /reports/pending-pos
  - /reports/pending-grns
  - /reports/po-grn-bill-variance
keywords:
  - purchase
  - purchase order
  - po
  - grn
  - goods receipt note
  - 3-way match
  - variance
  - tolerance
  - bill
  - supplier bill
  - expense
  - debit note
  - purchase return
  - itc
  - input tax credit
  - scan bill
---

# Purchase Orders, GRNs & Supplier Bills (3-Way Match)

Manage the full procurement cycle from **Purchase Orders** (`/purchases/orders`) and **Goods Receipt Notes (GRNs)** (`/purchases/grn`) to **Purchase Bills** (`/vouchers?type=purchases`).

## 1. Purchase Orders (POs)

1. Open **Purchases -> Purchase orders** (`/purchases/orders`) and click **New purchase order**.
2. Pick the **Supplier**, expected delivery date, delivery godown, and line items (you can also quick-create missing stock items inline).
3. If your company configures a **PO approval threshold** in **Settings -> Books & inventory**, orders at or above that threshold enter **Pending approval** until signed off by an Owner, Admin, or Accountant.

## 2. Goods Receipt Notes (GRN)

1. From an **Approved** or **Partially received** PO, click **Receive GRN** (`/purchases/grn/new?poId=...`), or open `/purchases/grn/new` for a standalone receipt.
2. Record **Received**, **Accepted**, and **Rejected** quantities (rejection requires a reason), batch/serial/expiry tags, supplier challan no., e-Way bill no., and vehicle no.
3. Stock inward updates immediately upon posting the GRN without premature GST or supplier liability. Optional **GRN Accrual (Goods Received Not Invoiced)** mode can be turned on in Settings.

## 3. Purchase Bills & 3-Way Match

1. Open `/vouchers/new?flow=purchase` (or click **Create Purchase Bill** directly from a PO or GRN).
2. Click **Import from PO / GRN** to link a PO or consolidate multiple unbilled GRNs for the supplier without double-counting physical stock.
3. The live **3-Way Match** bar checks Ordered (PO) vs Received (GRN) vs Billed quantities and rates against your configured tolerance %. Variances above tolerance require a mandatory **Override reason** recorded in the audit trail.

## 4. Procurement Reports & Debit Notes

Check **Pending purchase orders** (`/reports/pending-pos`), **Pending GRNs** (`/reports/pending-grns`), **3-way match & variance** (`/reports/po-grn-bill-variance`), and **Supplier delivery performance** (`/reports/supplier-delivery-performance`). Use **Debit Note** (`/vouchers/new?type=debit_note`) for purchase returns.
