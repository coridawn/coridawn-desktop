# Aranya Crafts — Demo Import Pack

Synthetic sample files for demonstrating Indisoftpro's bulk import & validation/quarantine workflows on **Aranya Crafts & Gifting Private Limited** (`aranya-crafts`).

Each file contains valid records **plus exactly 1 intentional error row** (documented below) so you can demonstrate row-level quarantine without corrupting the books.

| File                         | Entity                           | Valid Rows | Intentional Error Row                                |
| :--------------------------- | :------------------------------- | :--------: | :--------------------------------------------------- |
| `01-ledgers.csv`             | Custom Chart of Accounts ledgers |     2      | Row 3: unknown parent group `Non-Existent Group`     |
| `02-parties-customers.csv`   | Customers (Sundry Debtors)       |     2      | Row 3: invalid GSTIN checksum (`06AABCA9999M1Z1`)    |
| `03-parties-suppliers.csv`   | Suppliers (Sundry Creditors)     |     2      | Row 3: invalid PAN format (`BADPAN123`)              |
| `04-items.csv`               | Stock Items & Services           |     2      | Row 3: negative buying price (`-250.00`)             |
| `05-opening-stock.csv`       | Godown Opening Stock             |     2      | Row 3: unknown godown (`Moon Warehouse`)             |
| `06-sales-invoices.csv`      | Bulk Sales Invoices              |     2      | Row 3: invalid invoice date (`2026-02-30`)           |
| `07-purchase-bills.csv`      | Bulk Purchase Bills              |     2      | Row 3: missing supplier invoice reference            |
| `08-bank-statement-hdfc.csv` | Bank Statement CSV               |     3      | Row 4: malformed date (`31/13/2026`)                 |
| `09-gstr2b-sample.json`      | GSTR-2B Portal JSON              |     2      | Entry 3: malformed supplier GSTIN (`INVALIDGSTIN00`) |
