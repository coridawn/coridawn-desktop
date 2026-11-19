---
id: parties-and-payments
title: Customers, Suppliers, Receipts & Payments
route: /parties
actionLabel: Open Customers & Suppliers
relatedRoutes:
  - /parties
  - /vouchers
  - /automation
keywords:
  - party
  - customer
  - supplier
  - vendor
  - debtor
  - creditor
  - gstin
  - receipt
  - payment
  - reminder
  - overdue
---

# Customers, Suppliers & Payments

Manage all debtors (customers) and creditors (suppliers) in **Customers & Suppliers** (`/parties`).

## How to Add a Customer or Supplier

1. Open **Customers & Suppliers** in the sidebar.
2. Click **New party** in the toolbar.
3. Choose **Customer** or **Supplier**, enter the **Party name**, optional **GSTIN** (click the GSTIN check button to validate format and extract state code), contact phone/email, **Credit limit**, and **Credit period days**, then save.

## Importing Parties in Bulk

Click **Import CSV/Excel** on **Customers & Suppliers** (`/parties`) or use **Imports** (`/import`) to upload a spreadsheet of parties with opening balances.

## Recording Receipts & Payments

1. Open **All entries** (`/vouchers`) or **Money** (`/banking`).
2. Click **Add entry** and pick **Money in** (Customer Receipt) or **Money out** (Supplier Payment).
3. Select the bank/cash ledger and party account, link open bills if settling specific invoices, and save or post.

## Overdue Payment Reminders

Indi and **Automations** (`/automation`) prepare payment reminder drafts for overdue customer bills. Reminder messages always stay as drafts until reviewed and approved.
