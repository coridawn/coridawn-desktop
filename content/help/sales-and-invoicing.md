---
id: sales-and-invoicing
title: Sales Invoices & Credit Notes
route: /vouchers?type=sales
actionLabel: Open Sales
relatedRoutes:
  - /vouchers?type=sales
  - /vouchers
  - /vouchers/new
keywords:
  - sales
  - invoice
  - create invoice
  - new sale
  - sales voucher
  - credit note
  - sales return
  - cgst
  - sgst
  - igst
  - place of supply
---

# Creating Sales Invoices & Credit Notes

Manage outward customer tax invoices and sales returns from **Sales** (`/vouchers?type=sales`) or **All entries** (`/vouchers`).

## How to Create a Sales Invoice

1. Open **Sales** in the left sidebar (or open **All entries** `/vouchers`).
2. Click **Add entry** in the top-right header and choose the **Sale** flow (or open **Add entry** `/vouchers/new` directly).
3. Select the **Customer**, **Invoice Date**, and **Place of Supply**, add line items with quantity, rate, and GST tax slab, then save as **Draft** or **Post** to your books (press **Ctrl + S** to save, **Alt + A** to add a line item).

## Intra-State vs Inter-State GST Split

- When the customer's state matches your company's registered state, Indisoftpro splits GST into equal **CGST** and **SGST**.
- When the Place of Supply is a different state or Union Territory, Indisoftpro applies **IGST** at the combined slab rate.

## Creating a Credit Note (Sales Return)

Click **Add entry** and choose **Credit Note** (`/vouchers/new?type=credit_note`), link the customer and original invoice reference, enter the returned quantities or rate adjustment, and save or post.
