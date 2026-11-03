# E-Invoice, E-Way Bill, Inventory Valuation & Reports (`docs/ai/knowledge/03-einvoice-inventory-reports.md`)

- **E-Invoice & IRN Concept**:
  - Under Rule 48(4) of the CGST Rules, 2017, eligible registered businesses upload B2B tax invoices to the Invoice Registration Portal (IRP) to obtain a 64-character **Invoice Reference Number (IRN)** and signed QR code.
  - Note: Whether your business exceeds the current notified aggregate turnover threshold or requires an E-Way Bill (Rule 138) for a specific movement should be confirmed with your accountant (`docs/ca-signoff.md`).
- **Inventory Valuation**:
  - Indisoftpro tracks stock quantities (up to 4 decimal places) and values (`numeric(18,2)`) per item and godown using weighted average cost from posted inward and outward movements.
  - Negative opening stock values imported from legacy systems are flagged with a warning chip so you can reconcile opening balances.
- **Reading Common Reports**:
  - **Trial Balance**: Lists every account's closing Debit or Credit balance; total Debits must equal total Credits.
  - **Profit & Loss**: Summarises total Income minus total Expenses for a selected period to show Net Profit or Net Loss.
  - **Balance Sheet**: Shows Assets vs Liabilities & Equity as of a specific date.
  - **Receivables & Payables**: Tracks open customer bills (owed to you) and supplier bills (you owe) with due dates and overdue ageing.
