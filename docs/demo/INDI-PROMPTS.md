# Indi AI — Curated Showcase Demo Prompts

Company: **Aranya Crafts & Gifting Private Limited** (`aranya-crafts`)
Anchor Date: `--as-of=2026-11-21` (FY 2026-27)

Every prompt below maps to live `@indisoftpro/ai` tools and real seeded showcase records. Remember: Indi creates **drafts and suggestions only** — never auto-posts vouchers or POs.

---

## 1. Executive Business Snapshot (Owner — Arjun Mehta)

- **Prompt**: _"Give me a quick business health snapshot for this financial year so far — revenue, expenses, receivables, payables, and cash/bank."_
- **Expected Tools**: `get_business_snapshot`, `get_profit_and_loss`, `get_receivables`, `get_payables`
- **What to Verify**: Balanced Current FY P&L figures, positive `Demo Bank - Current A/c 0041` & `Cash` balances, open AR/AP totals.

## 2. Profit Centre Channel Comparison (Owner — Arjun Mehta)

- **Prompt**: _"Compare revenue, direct cost, and net margin across our Profit Centres — Corporate Gifting vs Retail Showroom vs Online D2C."_
- **Expected Tools**: `cpc_pnl_comparison`
- **What to Verify**: `PC-B2B-CORP`, `PC-D2C-SHOW`, and `PC-D2C-ONLINE` appear with distinct revenue/margin figures; `Unassigned` is minimal.

## 3. Cost Centre Summary & Rent Allocation Check (Senior Accountant — Priya Nair)

- **Prompt**: _"Show the post-allocation Cost Centre Summary for April to October 2026. Did HR & Admin rent zero out into Woodworking, Showroom, and Corporate Sales?"_
- **Expected Tools**: `cpc_summary`
- **What to Verify**: `CC-ADM-HR` & `CC-ADM-IT` net to `₹0.00` post-allocation; monthly ₹60,000 rent splits `₹40,000.00` (`Woodworking`), `₹13,333.33` (`Showroom Operations`), and `₹6,666.67` (`Corporate Sales`).

## 4. Digital Marketing Budget Variance & Open Commitment (Owner — Arjun Mehta)

- **Prompt**: _"Check budget vs actuals and open PO commitments for Digital Marketing (`CC-SLS-DIG`) this year."_
- **Expected Tools**: `cpc_budget_variance`
- **What to Verify**: Shows `Rev 1` budget (`₹50,000/mo` peak), November actual spend breach (`₹62,000` with MD override note), and the `₹2,40,000` (`₹2,83,200` incl. GST) open approved PO commitment.

## 5. Needs Allocation Triage & Reclassification Suggestion (Senior Accountant — Priya Nair)

- **Prompt**: _"Which posted expense vouchers are still missing a Cost Centre? Suggest how to classify them."_
- **Expected Tools**: `cpc_needs_allocation`, `cpc_suggest_reclass`
- **What to Verify**: Lists the 4 unallocated `Sample Courier & Misc Expense` vouchers (`SMP-UNALLOC-1..4`) and proposes historical cost/profit centres without mutating posted lines.

## 6. Low-Stock & Out-of-Stock Alert (Store Keeper — Suresh Yadav)

- **Prompt**: _"Which items are below reorder level or out of stock right now?"_
- **Expected Tools**: `get_low_stock`, `get_stock_levels`
- **What to Verify**: Highlights `TR-11` (_Sandalwood & Vetiver Essential Oil Trio_, low stock vs reorder level 18) and `TR-12` (_Copper Hammered Desk Hydration Flask 1L_, near/at zero).

## 7. Overdue Receivables & Reminder Draft (Sales Executive — Vikram Singh)

- **Prompt**: _"List overdue customer invoices and draft a polite payment reminder for our oldest overdue debtor."_
- **Expected Tools**: `list_overdue`, `get_receivables`, `prepare_reminder_draft`
- **What to Verify**: Returns real open invoices/opening bills and prepares a draft email/WhatsApp reminder (routed to local demo sink).

## 8. GST Summary & GSTR-2B Mismatches (Senior Accountant / CA Auditor)

- **Prompt**: _"Summarise GST output vs input tax this quarter and highlight any GSTR-2B reconciliation risks."_
- **Expected Tools**: `get_gst_summary`, `run_query`
- **What to Verify**: Displays CGST/SGST/IGST/RCM totals and references the GSTR-2B run (`matched`, `value_mismatch`, `missing_in_books`, `missing_in_2b`).

## 9. Purchase Orders Pending Approval (Ops Admin — Kavita Rao)

- **Prompt**: _"Show all purchase orders currently pending L1 or L2 approval."_
- **Expected Tools**: `list_procurement`
- **What to Verify**: Lists Slab 2 `Pending L1` (`PO` for `RM-04` Brass Sheet) and Slab 3 `Pending L2` (`PO` for `TR-06` Brass Table Lamp, already L1-approved).

## 10. Draft a New Sales Invoice (Sales Executive — Vikram Singh)

- **Prompt**: _"Create a draft sales invoice for Apex Finserv for 10 units of Executive Leatherette Diary & Brass Pen Set (`CG-01`) from Finished Goods Warehouse."_
- **Expected Tools**: `find_party`, `find_item`, `draft_voucher`
- **What to Verify**: Creates a **draft** (`status = 'draft'`) sales voucher with CGST/SGST `18%` and `PC-B2B-CORP`; never auto-posts.

## 11. Draft a Purchase Order (Purchase L1 — Rohan Verma)

- **Prompt**: _"Draft a purchase order to Royal Timber & Veneers for 50 Mtr of Kiln-Dried Mango Wood Blocks (`RM-02`) at ₹420/Mtr for Woodworking."_
- **Expected Tools**: `find_party`, `find_item`, `draft_purchase_order`
- **What to Verify**: Creates a **draft** PO assigned to `CC-PROD-WOOD` and `MANESAR_RM` godown.

## 12. Production Subtree RBAC Check (Production Head — Devendra Sharma)

- **Prompt**: _"Show my Cost Centre Summary for this financial year."_
- **Expected Tools**: `cpc_summary`
- **What to Verify**: Only the 11 `CC-PROD*` cost centres (`Production` subtree) are visible; Sales, Marketing, and Admin cost centres are hidden by `user_analysis_access`.

## 13. Period-Over-Period Revenue Comparison (Owner — Arjun Mehta)

- **Prompt**: _"Compare Current FY sales up to today against the same period last year."_
- **Expected Tools**: `compare_periods`, `get_sales`
- **What to Verify**: Compares FY 2026-27 (`2026-04-01..2026-11-21`) against FY 2025-26 (`2025-04-01..2025-11-21`).

## 14. Financial Statements & Balance Sheet Tie-Out (CA Auditor — CA Rajesh Gupta)

- **Prompt**: _"Verify our Balance Sheet as of today and check if Trial Balance is balanced."_
- **Expected Tools**: `get_balance_sheet`, `get_report`
- **What to Verify**: `isBalanced: true`, `totalAssets === totalLiabilities`, Schedule III groups populated.

## 15. Anomaly & Audit Check (CA Auditor — CA Rajesh Gupta)

- **Prompt**: _"Scan recent entries for unusual spikes, variances, or unallocated expenses."_
- **Expected Tools**: `find_anomalies`, `cpc_needs_allocation`
- **What to Verify**: Surfaces the November `₹62,000` Digital Marketing budget breach and the 4 unallocated `Sample Courier` lines.
