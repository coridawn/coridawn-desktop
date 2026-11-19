# Assistant Semantic Layer & Tools Specification (`docs/assistant/TOOLS.md`)

## 1. Architectural Principles

1. **Strict Tenant & Company Isolation**: Every tool executes strictly inside the authenticated company transaction (`company_id`). No cross-tenant reads or writes are permitted.
2. **Drizzle ORM Semantic Layer**: Queries are mediated by strongly-typed Drizzle queries (`packages/db`, `packages/services`). The LLM never writes raw SQL.
3. **Deterministic Grounding**: Facts and monetary amounts are produced by the tool and verified against LLM outputs.
4. **Draft-Only Writing**: All modifying actions create drafts (`status = 'draft'`); zero auto-posting.

---

## 2. Tools Catalog

### 1. `query_metrics`

- **Purpose**: Aggregates multi-dimensional financial metrics (sales, purchases, receivables, payables, gross margin, GST collected, expenses, stock value) across dimensions (item, party, city, state, month, godown).
- **Input Schema**:
  ```json
  {
    "metric": "sales" | "purchases" | "receivables" | "payables" | "gross_margin" | "gst_collected" | "gst_payable" | "stock_value" | "expenses" | "cash_bank_balance",
    "dimension": "item" | "party" | "city" | "state" | "month" | "godown" | "none",
    "from": "YYYY-MM-DD (optional)",
    "to": "YYYY-MM-DD (optional)",
    "limit": "integer 1..50 (optional, default: 10)"
  }
  ```
- **Output Schema**:
  - `facts`: `[f_metric_label, f_total, f_count, f_top_label, f_top_amount]`
  - `blocks`: `figuresBlock`, `tableBlock`, `chartBlock`
- **Example User Triggers**:
  - _"Show my sales by customer for this FY"_
  - _"What are my biggest expenses this month?"_
  - _"Mera gross margin kitna hai?"_
- **Execution Time**: ~12ms - 35ms.

---

### 2. `find_entities`

- **Purpose**: Fuzzy and trigram search across customers, suppliers, stock items, and ledger accounts. Emits disambiguation candidates if matches are ambiguous.
- **Input Schema**:
  ```json
  {
    "query": "string (1..120 chars)",
    "entityType": "all" | "party" | "item" | "account" (optional, default: "all"),
    "limit": "integer 1..20 (optional, default: 10)"
  }
  ```
- **Output Schema**:
  - `facts`: `[f_count, f_kind, f_names]`
  - `blocks`: `tableBlock` with similarity scores and direct links (`/parties/[id]`, `/stock`, `/accounts/[id]`)
  - `entity`: top resolved entity object
- **Example User Triggers**:
  - _"Find Sharma"_
  - _"Do we have Acme Corp in our books?"_
  - _"Search for cotton shirt item"_
- **Execution Time**: ~8ms - 20ms.

---

### 3. `get_record`

- **Purpose**: Fetches the complete ledger record or transaction details of a specific voucher, party, item, or account.
- **Input Schema**:
  ```json
  {
    "recordType": "voucher" | "party" | "item" | "account",
    "id": "string (optional)",
    "numberOrName": "string (optional)"
  }
  ```
- **Output Schema**:
  - `facts`: `[f_identifier, f_kind, f_summary]`
  - `blocks`: `figuresBlock`, `actionCardBlock` with direct URL
- **Example User Triggers**:
  - _"Show me invoice INV-2026-004"_
  - _"Get details for supplier Tata Steel"_
  - _"Inspect item SKU-9042"_
- **Execution Time**: ~5ms - 18ms.

---

### 4. `list_records`

- **Purpose**: Retrieves filtered, sorted, paginated lists of vouchers, parties, items, or accounts.
- **Input Schema**:
  ```json
  {
    "recordType": "vouchers" | "parties" | "items" | "accounts",
    "filter": "object (optional)",
    "sortBy": "string (optional)",
    "sortOrder": "asc" | "desc" (optional),
    "limit": "integer 1..50 (optional, default: 20)"
  }
  ```
- **Output Schema**:
  - `facts`: `[f_count, f_kind, f_total]`
  - `blocks`: `tableBlock` with clickable table rows
- **Example User Triggers**:
  - _"List recent vouchers"_
  - _"Show all active customers"_
  - _"Catalogue items list"_
- **Execution Time**: ~10ms - 25ms.

---

### 5. `get_report`

- **Purpose**: Generates standard statutory and management reports (Trial Balance, P&L, Balance Sheet, GST Summary, Day Book, Stock Summary).
- **Input Schema**:
  ```json
  {
    "report": "trial_balance" | "profit_and_loss" | "balance_sheet" | "receivables" | "payables" | "day_book" | "gst_summary" | "stock_summary",
    "from": "YYYY-MM-DD (optional)",
    "to": "YYYY-MM-DD (optional)"
  }
  ```
- **Output Schema**:
  - `facts`: `[f_report, f_primary_label, f_primary, f_secondary_label, f_secondary]`
  - `blocks`: `tableBlock`, `chartBlock`, `reportBlock`
- **Example User Triggers**:
  - _"Show Balance Sheet as of today"_
  - _"Profit and loss report for Q2"_
  - _"Trial balance for this FY"_
- **Execution Time**: ~20ms - 60ms.

---

### 6. `explain_figure`

- **Purpose**: Deconstructs and drills down into the exact posted voucher transactions that make up any report total.
- **Input Schema**:
  ```json
  {
    "figure": "sales" | "expenses" | "receivables" | "payables" | "profit" | "stock",
    "from": "YYYY-MM-DD (optional)",
    "to": "YYYY-MM-DD (optional)"
  }
  ```
- **Output Schema**:
  - `facts`: `[f_figure, f_total, f_count, f_top_number, f_top_amount]`
  - `blocks`: `tableBlock` listing exact constituent vouchers with drilldown links
- **Example User Triggers**:
  - _"Explain this sales figure"_
  - _"Break down where the ₹12,50,000 receivables came from"_
  - _"Why is expenses ₹4,20,000?"_
- **Execution Time**: ~15ms - 40ms.

---

### 7. `draft_voucher` (Draft Only)

- **Purpose**: Prepares a draft sales invoice, purchase bill, payment, or receipt for user review. Never posts automatically.
- **Input Schema**:
  ```json
  {
    "kind": "sale" | "purchase" | "receipt" | "payment",
    "party": "string (party name)",
    "date": "YYYY-MM-DD",
    "items": [
      {
        "description": "string",
        "quantity": "decimal string",
        "rate": "decimal string",
        "hsn": "string (optional)",
        "gstRate": "string (optional)"
      }
    ],
    "narration": "string (optional)"
  }
  ```
- **Output Schema**:
  - `draft`: `{ voucherId: string }`
  - `facts`: `[f_kind, f_party, f_amount]`
  - `blocks`: `draft_card` with `actions: ["approve", "edit", "discard"]` and `reviewUrl: "/vouchers/{voucherId}"`
- **Example User Triggers**:
  - _"Draft a sale invoice to Sharma Enterprises for 10 units at 500"_
  - _"Create a purchase bill from Tata Steel"_
  - _"Bech diya 5 items Verma Trading ko 1200 rate pe"_
- **Execution Time**: ~35ms - 80ms.

---

### 8. `draft_item` & `draft_party` (Draft Only)

- **Purpose**: Prepares draft master records for a new inventory/service item or a new customer/supplier.
- **Output Schema**:
  - `blocks`: `draft_card` with interactive confirmation buttons
- **Example User Triggers**:
  - _"Add a new item Cotton Yarn HSN 5205 with 5% GST"_
  - _"Create customer contact Apex Logistics with GSTIN 27AABCA1234F1Z5"_
- **Execution Time**: ~10ms - 25ms.
