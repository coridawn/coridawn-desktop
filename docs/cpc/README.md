# Cost Centres, Profit Centres & Management Accounting (CPC)

Production-grade management accounting for Indisoftpro: Cost Centres (departmental/project/vehicle/order cost buckets), Profit Centres (branches, divisions, stores, business units with full P&L), Cost Categories (multi-dimensional cost attribution), Statistical Key Figures (SKF), Step-Down Overhead Allocation Cycles, Monthly Phased Budgets & Commitment Control, Exception Backfill Queue, Role-Based Centre Scoping, Indi AI Copilot integration, and Tally XML round-trip.

---

## 1. Feature Flag & Kill-Switch (`CPC-OFF` Parity Guarantee)

CPC is controlled by **both**:

1. **Env kill-switch**: `NEXT_PUBLIC_CPC` (defaults to `"on"`; setting `"off"` forces CPC off globally).
2. **Tenant setting**: `company.cost_profit_centres_enabled` (default `false` for all new and existing companies).

When `isCpcFeatureEnabled(companyFlag)` is `false`:

- Navigation sidebars (`Accounting -> Cost & profit`), Settings sub-nav items, Command Palette entries, and the `/reports` catalogue omit all CPC routes and cards.
- Voucher, PO, GRN, Bill, Credit Note, and Debit Note UIs omit all Cost/Profit Centre pickers and columns.
- The posting engine writes `NULL` analysis metadata and performs zero budget or mandatory-rule checks.

---

## 2. Schema & Relational Architecture

```mermaid
erDiagram
  company ||--o{ cost_category : "has"
  company ||--o{ reporting_segment : "groups PCs"
  company ||--o{ cost_centre : "trees (depth<=6)"
  company ||--o{ profit_centre : "trees (depth<=6)"
  cost_category ||--o{ cost_centre : "categorises"
  reporting_segment ||--o{ profit_centre : "rolls up"
  voucher ||--o{ voucher_line : "contains"
  voucher_line ||--o{ cost_centre_allocation : "multi-CC/category split"
  profit_centre ||--o{ voucher_line : "tags line PC"
  cost_centre ||--o{ cost_centre_allocation : "receives"
  company ||--o{ allocation_template : "saved splits"
  company ||--o{ budget : "versions"
  budget ||--o{ budget_line : "12 FY months"
  company ||--o{ statistical_key_figure : "drivers (SqFt, Headcount)"
  statistical_key_figure ||--o{ statistical_key_value : "period values"
  company ||--o{ allocation_cycle : "step-down rules"
  allocation_cycle ||--o{ allocation_cycle_run : "idempotent runs"
  allocation_cycle_run ||--o{ cost_reclassification : "zero-net MGMT shift"
  company ||--o{ user_analysis_access : "subtree scoping"
```

### Financial Safety & GL Invariance

- **Exact Money**: All allocation arithmetic uses integer paise (`amount_paise` `bigint`) and `Decimal` strings (`numeric(18,2)`), never JS floating-point arithmetic.
- **Deterministic Split Rounding**: `splitAmountPaise` and `splitByPercentPaise` (`packages/kernel/src/cpc.ts`) compute largest-remainder allocation ordered deterministically by `(sortOrder, code, costCentreId)` so every split sums strictly to `lineAmountPaise`.
- **Deferrable DB Sum Guard**: `trg_validate_cost_allocation_sum` (`DEFERRABLE INITIALLY DEFERRED`) enforces `SUM(amount_paise) = line_amount_paise` per `(voucher_line_id, cost_category_id)` inside PostgreSQL.
- **Zero Impact on Statutory Books**:
  - Reclassifications (`reclassifyLine`, `bulkAssignNeedsAllocation`, `applyDefaultBackfill`) only update non-monetary metadata (`profit_centre_id`, `cost_centre_allocation`) guarded by `cpc.allow_line_meta_update`, never debit/credit amounts.
  - Allocation cycles (`runAllocationCycle`) write management overlays in `cost_reclassification` netting strictly to `0` (`SUM(+to) - SUM(-from) = 0`), leaving Trial Balance, statutory P&L, Balance Sheet, GST, and TDS untouched.

---

## 3. 7-Step Derivation Order & Mandatory Rules

Implemented purely in `deriveAnalysis()` (`packages/kernel/src/cpc.ts`) and executed inside `applyCpcDerivationInTx()` (`packages/services/src/transactions/index.ts`):

1. **Explicit Line Selection / Split** (user input or upstream document propagation)
2. **Stock Item / Item Group Default** (sales / purchase inventory lines)
3. **Party Default** (`account.default_cost_centre_id` / `default_profit_centre_id`)
4. **Ledger Default**
5. **Account Group Default**
6. **Parent Cost Centre -> Profit Centre** (`cost_centre.default_profit_centre_id`)
7. **Company Default Profit Centre** -> **System `"Unassigned"` Profit Centre** (`is_system = true`)

Cross-document propagation preserves `costCentreId`, `profitCentreId`, and `allocationsJson` across:

- `Purchase Order -> GRN -> Purchase Bill` (marking downstream changes with `"Differs from PO"`)
- `Sales Invoice / Purchase Bill -> Credit Note / Debit Note` (including proportional splits on partial quantity returns)
- Perpetual-inventory sales COGS journal entries (inheriting the originating invoice line's Profit Centre)

---

## 4. Reports (`10` Built-in + Reconciliation) & Dashboards

| Report Slug             | Purpose                                                                                   | Route                            |
| ----------------------- | ----------------------------------------------------------------------------------------- | -------------------------------- |
| `cc-summary`            | Hierarchical Cost Centre Summary with pre/post allocation toggle                          | `/reports/cc-summary`            |
| `cc-breakup`            | Cost Centre Breakup by Account Group                                                      | `/reports/cc-breakup`            |
| `cc-voucher-register`   | Cost Centre Voucher Register with split shares                                            | `/reports/cc-voucher-register`   |
| `cc-category-summary`   | Multi-Category Cost Summary across non-primary categories                                 | `/reports/cc-category-summary`   |
| `pc-pnl`                | Profit Centre P&L Statement (Revenue, COGS, Gross Profit, OpEx, Allocated OH, Net Margin) | `/reports/pc-pnl`                |
| `pc-comparison`         | Side-by-side Branch / Profit Centre Comparison                                            | `/reports/pc-comparison`         |
| `pc-breakup`            | Profit Centre Breakup by Account Group                                                    | `/reports/pc-breakup`            |
| `pc-cc-matrix`          | Profit Centre × Cost Centre Two-Way Matrix                                                | `/reports/pc-cc-matrix`          |
| `budget-vs-actual`      | Annual & Monthly Phased Budget vs Actual + Open PO Commitments                            | `/reports/budget-vs-actual`      |
| `cpc-gl-reconciliation` | Proves `Allocated + Unallocated = Statutory GL Net P&L` (diff = `₹0.00`)                  | `/reports/cpc-gl-reconciliation` |
| _(Exception Queue)_     | P&L lines posted after Apply-From missing analysis                                        | `/reports/needs-allocation`      |

---

## 5. Budgets, Allocation Cycles, Security & Integrations

- **Budgets**: Supports FY monthly cells (`Apr..Mar`), `even` / `seasonal_pct` / `same_as_last_year` phasing, lifecycle `draft -> approved -> locked -> revised`, Open PO commitments without Purchase Bill double-counting, `off | warn | block` control modes serialized via `pg_advisory_xact_lock`, and RBAC `budget.override` + audit trail.
- **Allocation Cycles**: Statistical Key Figures (carry-forward supported) drive step-down multi-step allocation graphs with DFS circular-graph rejection, incremental pool deltas for backdated transactions, deterministic idempotency keys, period-lock checks, and full run reversal.
- **Security & RBAC**: Every table carries `company_id` + `FORCE ROW LEVEL SECURITY`. `user_analysis_access` restricts view/post/approve visibility to granted centres and their subtrees (`getUserAllowedCentreScope`).
- **Indi AI**: Exposes read-only analysis tools (`cpc_summary`, `cpc_pnl_comparison`, `cpc_budget_variance`, `cpc_needs_allocation`) and human-reviewed draft reclassification (`cpc_suggest_reclass`).
- **Tally XML Round-Trip**: `exportFullTallyXml` emits `<COSTCATEGORY>`, parent-first `<COSTCENTRE>`, and per-line `<CATEGORYALLOCATIONS.LIST>` / `<COSTCENTREALLOCATIONS.LIST>`, round-tripping cleanly with `importTallyXml`.
