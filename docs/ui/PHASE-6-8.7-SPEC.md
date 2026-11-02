# Specification: Phase 6 (Assistant Engine) & Phase 8.7 (Entitlement Guards)

**File**: `docs/ui/PHASE-6-8.7-SPEC.md`  
**Purpose**: Full specification of the two phases held during the parallel UI/QA sprint, ready for the post-merge implementation agent.  
**Status**: SPECIFICATION ONLY (Read-only, not implemented in `final-overhaul`).

---

## 1. Phase 6: Assistant Engine

### 1.1 Goal

Build and connect a production-grade, multi-tenant AI Assistant Engine in `packages/ai` that wires the already-shipped Sidekick UI (Docked panel and full-page `/assistant`) to 24 typed read-only tools over `@indisoftpro/services`. The engine must:

1. Parse user queries using the deterministic Hinglish normaliser (`packages/ai/src/hinglish.ts`) and route to typed tools.
2. Provide a multi-provider fallback chain (Google Gemini API -> NVIDIA NIM -> Local Mock) via `AiProvider`.
3. Enforce a strict **numeral verification loop**: the model is barred from performing arithmetic. All numbers in answers must match tool results exactly; any hallucinated digit outside tool outputs must be stripped or replaced by a deterministic template.
4. Stream responses via Server-Sent Events (SSE) to the client UI using Vercel AI SDK.
5. Create **draft vouchers only**: AI suggestions can populate form inputs or produce review cards, but never post directly to accounting books.

### 1.2 Files to Create / Modify

- `packages/ai/src/engine.ts`: Core tool orchestrator, intent classifier, and function-call loop.
- `packages/ai/src/tools/*.ts`: 24 typed read-only tool implementations wrapping `@indisoftpro/services`:
  - `get_receivables` (top debtors, ageing breakdown)
  - `get_payables` (top creditors, due dates)
  - `get_sales` (period sales totals, day-by-day comparison)
  - `get_expenses` (expense category breakdown)
  - `get_profit_and_loss` (net profit, revenue, COGS)
  - `get_cash_flow` (operating, financing, investing)
  - `get_low_stock` (reorder alerts)
  - `get_stock_valuation` (quantity and value by godown)
  - `get_ledger_statement` (party transactions running balance)
  - `draft_sale_entry` (prepares draft sale voucher card)
  - `draft_purchase_entry` (prepares draft purchase voucher card)
  - `draft_payment_entry` (prepares draft payment voucher card)
  - `compare_periods` (financial year / month comparative metrics)
- `packages/ai/src/verifier.ts`: Digit guard that inspects LLM token stream and compares any numeric literal against tool payload values.
- `packages/ai/src/providers/gemini.ts` & `packages/ai/src/providers/nim.ts`: Provider adapters behind `AiProvider` interface.
- `apps/app/src/app/api/ai/chat/route.ts`: SSE streaming API endpoint connecting `/assistant` UI to the engine.
- `packages/ai/src/__tests__/evals/`: Suite of 120 eval benchmarks testing Hinglish recognition, tool selection, accuracy, and refusal of prompt injections.

### 1.3 Acceptance Criteria

1. **Zero Math by Model**: The model generates zero calculated numbers. All arithmetic is performed in `@indisoftpro/services` using `decimal.js`.
2. **Deterministic Verification**: Every digit appearing in an assistant response must exist in the underlying tool payload. Any ungrounded number triggers replacement with a fallback citation.
3. **Draft Only Guarantee**: Any intent to create a transaction yields a draft review card (`Twin C1`) with explicit user confirmation; no write to `voucher` or `journal_entry` tables occurs from AI execution.
4. **Hinglish Understanding**: Roman Hinglish queries (e.g. `"Sharma ka kitna baaki hai"`, `"pichle mahine ka naafa batao"`) correctly resolve to respective tools with 100% pass rate on the 15 golden cases.
5. **Multi-Tenant Isolation**: Tool queries execute inside `withTenantTx` with active `company_id`. Cross-company entity leakage is strictly prevented.
6. **Streaming UX**: Responses stream with under 800ms time-to-first-token.

### 1.4 Dependencies on QA-Owned Code

- `@indisoftpro/services/reports`: `createReportQueries`, `getDashboardSummary`, `getProfitAndLoss`, `getBalanceSheet`.
- `@indisoftpro/services/transactions`: `createTransactionService`, `previewFlow`, `getTimeline`.
- `@indisoftpro/services/stock`: `createStockService`, `getStockSummary`, `getValuation`.
- `@indisoftpro/services/parties`: `getPartyAging`, `getPartyStatement`.
- `@indisoftpro/db`: `withTenantTx`, tenant session context.

### 1.5 What to Build First

1. **Step 1**: Implement tool schemas and wrappers in `packages/ai/src/tools/` calling existing service queries without modifying them.
2. **Step 2**: Implement the numeral verifier (`packages/ai/src/verifier.ts`) and unit test with adversarial model responses.
3. **Step 3**: Wire the streaming API route `/api/ai/chat` to `AssistantScreen` and verify against fixture queries.
4. **Step 4**: Run the 120-case eval benchmark suite.

---

## 2. Phase 8.7: Entitlement Guards & Subscription Limits

### 2.1 Goal

Implement service-level guards that enforce plan limits and feature access based on company subscription tier (Free/Starter, Growth, Pro, Enterprise). When an action exceeds plan allowances, the guard raises a typed `EntitlementError` that the UI intercepts to display an upgrade prompt dialog.

### 2.2 Files to Create / Modify

- `packages/contracts/src/billing.ts`: Typed entitlement keys and limit schemas:
  - `invoices_per_month`: max sales invoices per calendar month.
  - `active_users`: max team member seats.
  - `multi_godown`: boolean flag allowing multiple godowns/warehouses.
  - `bank_reconciliation`: automated bank statement CSV rule matching.
  - `einvoice_mock`: mock e-invoice / e-way bill generation.
  - `ai_daily_queries`: rate-limited Sidekick query quota.
- `packages/services/src/billing/entitlements.ts`:
  - `assertEntitlement(companyId: string, feature: EntitlementKey): Promise<void>`
  - `getUsage(companyId: string, feature: EntitlementKey): Promise<UsageRecord>`
- `packages/services/src/transactions/flows.ts`: Wrap `postFlow` with `assertEntitlement(companyId, "invoices_per_month")`.
- `packages/services/src/stock/masters.ts`: Wrap godown creation with `assertEntitlement(companyId, "multi_godown")`.
- `apps/app/src/lib/billing-guard.ts`: Helper to convert `EntitlementError` into client-action error responses with upgrade triggers.
- `apps/app/src/components/billing/upgrade-modal.tsx`: Dialog prompting the user to upgrade their plan when an entitlement is exceeded.

### 2.3 Acceptance Criteria

1. **Quota Enforcement**: Creating the 51st invoice on a 50-invoice tier throws `EntitlementError("INVOICE_QUOTA_EXCEEDED")`.
2. **Feature Gating**: Accessing advanced multi-godown transfers on a Starter tier throws `EntitlementError("FEATURE_NOT_PERMITTED")`.
3. **Atomic & Clean**: Failed entitlement checks reject before kernel transaction posting; no partial database state or orphaned records.
4. **Upgrade Flow**: Client receives structured error payload: `{ error: "ENTITLEMENT", feature: "invoices_per_month", limit: 50, current: 50, upgradeUrl: "/billing/plans" }` and opens `UpgradeModal`.
5. **No Regressions**: QA test suite continues to pass when companies are seeded with default unlimited test plans.

### 2.4 Dependencies on QA-Owned Code

- `packages/services/src/transactions/flows.ts`: Core posting logic.
- `packages/services/src/stock/postings.ts` & `masters.ts`: Stock inventory master modifications.
- `packages/db/src/schema/billing.ts`: `subscription`, `billing_plan`, `usage_record` tables.
- `packages/kernel`: Voucher numbering and posting atomicity.

### 2.5 What to Build First

1. **Step 1**: Write `packages/services/src/billing/entitlements.ts` and test in isolation with mock subscription records.
2. **Step 2**: Wrap `postFlow` in `packages/services/src/transactions/flows.ts` and verify that `EntitlementError` prevents journal writes.
3. **Step 3**: Implement client interceptor in `apps/app` to display `UpgradeModal` on `EntitlementError`.
