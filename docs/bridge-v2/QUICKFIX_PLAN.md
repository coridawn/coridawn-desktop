# Recommended-Fields Quick-Fix System — Plan (`QUICKFIX_PLAN.md`)

**Executive Summary:** Imported Tally companies and rapidly entered books routinely lack helpful optional fields (party GSTIN/state/credit period, stock HSN/UQC/GST slab, company address/UPI). The **Quick-Fix** system evaluates a 16-rule registry **incrementally** on entity save and post-Bridge commit (zero full-table scans on Home load), materializes `LOW`-severity non-blocking completeness scores, generates **deterministic-first** value suggestions (GSTIN state/PAN, UQC, `hsn_sac_master`, `gstin_lookup_cache`, company priors; consent-gated LLM only as fallback), and surfaces a ranked **"Quick fixes"** card on the Home page with 1-click apply, bulk preview (`<= 50` rows), snooze/dismiss/never-show, and reversible Undo.

---

## 0. Decisions, Assumptions & Non-Goals

| ID          | Choice / Assumption                                                                                                                                       | Rationale & Guardrail                                                                                                                                                               |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `QF-DEC-01` | **Strictly `severity = 'LOW'` & non-blocking**                                                                                                            | Must NEVER block voucher save, draft creation, posting (`packages/kernel`), or Bridge commit (`DEC-01`)                                                                             |
| `QF-DEC-02` | **Materialized `entity_completeness_issue` + `company_completeness_summary` tables**                                                                      | Guarantees Home page loads in `< 20 ms` via indexed reads instead of scanning 50k+ rows                                                                                             |
| `QF-DEC-03` | **Deterministic & cached rules first; LLM only as consent-gated fallback**                                                                                | Zero hallucinated statutory tax rates (`CAS-012`); LLM HSN suggestions carry `"medium"`/`"low"` confidence + `"Check with your accountant"` and are NEVER pre-checked in bulk apply |
| `QF-DEC-04` | **Atomic bulk apply with `quickfix_apply_batch` Undo**                                                                                                    | Allows reversing a 50-row bulk update in 1 click without touching posted vouchers                                                                                                   |
| `QF-ASM-01` | Existing `gstin_lookup_cache` (`packages/db/src/schema/tax.ts:492-522`) & `hsn_sac_master` (`tax.ts:18-68`) have sufficient coverage for Tier 1/2 lookups | Validate hit-rate against `Nav Bharat Trading Corporation (900005)` items/parties during `Q1`/`Q2`                                                                                  |

**What We Are NOT Building Now:**

- Live GST portal captcha/API scraping without a configured provider (`gstin_lookup_cache` falls back gracefully when offline/sandboxed).
- Auto-modifying posted historical vouchers (Quick-Fix applies only to master records and _draft_ vouchers).
- Automatic tax rate selection without human confirmation (`CAS-012`, `docs/ca-signoff.md:247`).

---

## 1. Completeness Rule Registry (`packages/services/src/quickfix/registry.ts`)

Every rule is `severity: "LOW"`, `blocking: false`, versioned, and evaluated deterministically against a single record.

| Rule ID     | Entity               | Field(s)                  | Why It Matters                                                                               | Who Benefits       | Base Impact | Suggester Tier                                                     |
| ----------- | -------------------- | ------------------------- | -------------------------------------------------------------------------------------------- | ------------------ | ----------- | ------------------------------------------------------------------ |
| `QF-CMP-01` | `company`            | `gstin`, `state_code`     | Enables GST invoices & state split (CGST/SGST vs IGST)                                       | Owner, Accountant  | 95          | Tier 1 (`CAS-001` derive `state_code`/`pan`)                       |
| `QF-CMP-02` | `company`            | `trade_name`, `address`   | Required on tax invoice header (`CGST Rule 46`)                                              | Sales, Customers   | 75          | Tier 1 (copy `legal_name` / Tally address)                         |
| `QF-CMP-03` | `company`            | `upi_id` / bank details   | Enables payment links & QR on invoices                                                       | Owner, Collections | 65          | None (prompt user input)                                           |
| `QF-ACC-01` | `account` (Party)    | `state_code`              | Required for Place of Supply (`IGST vs CGST+SGST`)                                           | Accountant, GST    | 92          | Tier 1 (`gstin.slice(0,2)` or `gstin_lookup_cache`)                |
| `QF-ACC-02` | `account` (Party)    | `gstin`                   | Needed for B2B GSTR-1 & ITC claims (when `gst_registration_type` is `regular`/`composition`) | Accountant, Buyer  | 90          | Tier 2 (`gstin_lookup_cache` / name+state check)                   |
| `QF-ACC-03` | `account` (Party)    | `pan`                     | Required for TDS 194C/194J/194Q & avoiding 20% 206AA deduction (`CAS-016`)                   | Accountant         | 82          | Tier 1 (`derivePanFromGstin`, `packages/tax/src/gstin.ts:148`)     |
| `QF-ACC-04` | `account` (Party)    | `gst_registration_type`   | Distinguishes `regular` vs `unregistered_consumer` (`CAS-006`)                               | Accountant         | 80          | Tier 1 (infer `regular` if valid 15-char GSTIN present)            |
| `QF-ACC-05` | `account` (Party)    | `credit_period_days`      | Drives receivables ageing & overdue reminders (`CAS-019` MSME 45d check)                     | Owner, Collections | 70          | Tier 1 (company median / Copilot party habit)                      |
| `QF-ACC-06` | `account` (Party)    | `email`, `phone`          | Enables invoice sharing & payment reminders                                                  | Sales, Collections | 60          | Tier 1 (extract from `address`/notes if formatted)                 |
| `QF-ACC-07` | `account` (Supplier) | `msme_number`             | Tracks 45-day Sec. 43B(h) disallowance (`CAS-019`)                                           | Accountant, CA     | 58          | None (prompt input)                                                |
| `QF-ITM-01` | `stock_item`         | `hsn_sac`                 | Mandatory 4/6-digit HSN on B2B invoices (`CAS-012`)                                          | Accountant, Sales  | 90          | Tier 1 (`hsn_sac_master` + `HSN_DIRECTORY`) -> Tier 3 LLM          |
| `QF-ITM-02` | `stock_item`         | `gst_rate` / `taxability` | Prevents 0%-tax mistakes on taxable supplies                                                 | Sales, Accountant  | 85          | Tier 1 (`hsn_sac_master` lookup, always `"Check with accountant"`) |
| `QF-ITM-03` | `stock_item`         | `unit_id`                 | Prevents unit-less inventory lines                                                           | Inventory, Sales   | 78          | Tier 1 (dominant unit in `stock_group`)                            |
| `QF-ITM-04` | `stock_item`         | `reorder_level`           | Powers Home Low-Stock alerts                                                                 | Owner, Ops         | 45          | Tier 1 (30-day average sales qty heuristic)                        |
| `QF-UNT-01` | `unit`               | `uqc`                     | Official GSTN UQC required for GSTR-1 Table 12 & e-Invoice (`CAS-007`)                       | Accountant         | 84          | Tier 1 (`PCS->PCS-PIECES`, `KGS->KGS-KILOGRAMS`, etc.)             |
| `QF-VCH-01` | `voucher` (`draft`)  | `place_of_supply`         | Ensures correct CGST/SGST vs IGST on draft invoices                                          | Accountant         | 88          | Tier 1 (`party.state_code` or `party_gstin.slice(0,2)`)            |

---

## 2. Incremental Completeness Model & Additive DDL

**Migration:** `packages/db/migrations/20261201xxxx_quickfix_schema.sql` (all tables carry `company_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, `GRANT ... TO app`, validated FK indexes).

```sql
-- 1. Materialized Open / Resolved / Snoozed Quick-Fix Issues
CREATE TABLE entity_completeness_issue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('company','account','stock_item','unit','voucher')),
  entity_id UUID NOT NULL,
  rule_id TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'LOW' CHECK (severity = 'LOW'),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','applied','snoozed','dismissed','never_show')),
  origin TEXT NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual','tally_import','csv_import')),
  impact_score INTEGER NOT NULL DEFAULT 50,
  activity_weight NUMERIC(10,4) NOT NULL DEFAULT 1.0000, -- log2(1 + recent_voucher_refs)
  suggested_value_json JSONB,
  suggestion_source TEXT, -- 'deterministic' | 'gstin_cache' | 'hsn_master' | 'ai_fallback'
  confidence TEXT CHECK (confidence IN ('high','medium','low')),
  explanation TEXT,
  snoozed_until TIMESTAMPTZ,
  last_evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, entity_type, entity_id, rule_id)
);
CREATE INDEX idx_eci_company_open_rank
  ON entity_completeness_issue (company_id, status, (impact_score * activity_weight) DESC)
  WHERE status = 'open';

-- 2. Company-Level Rule Suppression ("Never show this rule again")
CREATE TABLE quickfix_rule_suppression (
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL,
  suppressed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (company_id, rule_id)
);

-- 3. Materialized Completeness Summary per Entity Type (Fast Home Read)
CREATE TABLE company_completeness_summary (
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  total_entities INTEGER NOT NULL DEFAULT 0,
  complete_entities INTEGER NOT NULL DEFAULT 0,
  open_issues_count INTEGER NOT NULL DEFAULT 0,
  completeness_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (company_id, entity_type)
);

-- 4. Atomic Bulk Apply Batch + Reversible Before/After Snapshots
CREATE TABLE quickfix_apply_batch (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  applied_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied','undone')),
  item_count INTEGER NOT NULL,
  undone_by TEXT,
  undone_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE quickfix_apply_item (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES quickfix_apply_batch(id) ON DELETE CASCADE,
  issue_id UUID NOT NULL REFERENCES entity_completeness_issue(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  before_json JSONB NOT NULL,
  after_json JSONB NOT NULL
);
```

### How Incremental Evaluation Avoids Full Scans

1. **Single-Record Write Hook:** Whenever a party (`account`), `stock_item`, `unit`, `company`, or draft `voucher` is created/updated, `evaluateEntityCompletenessInTx(tx, companyId, entityType, entityId, origin)` runs in the **same transaction** (`< 10 ms`), upserting/closing only that record's 1–7 rules and updating `company_completeness_summary`.
2. **Bridge v2 Post-Commit Hook (`Q1` + `B2`):** After a `bridge_sync_batch` commits, a chunked post-commit step evaluates **only** the `committedIds` from that batch (`origin = 'tally_import'`), surfacing imported Tally gaps directly in the Home Quick-Fix card.
3. **Snooze Wake-Up:** Querying `open` issues treats `(status = 'snoozed' AND snoozed_until <= NOW())` as active (or wakes them during `/api/internal/jobs/tick`).

---

## 3. Suggestion Engine (Deterministic First, LLM Only as Fallback)

| Tier                       | Source & Cost                                                                            | Confidence           | Behavior & Examples                                                                                                                                                                                                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Tier 1 (Deterministic)** | Local TS rules + DB reference tables (`$0`, `< 5 ms`)                                    | **`high`**           | State from GSTIN chars 1–2 (`CAS-001`); PAN from GSTIN chars 3–12; `gst_registration_type = 'regular'` when GSTIN valid; UQC from Unit symbol (`CAS-007`: `PCS`->`PCS-PIECES`, `NOS`->`NOS-NUMBERS`, `KGS`->`KGS-KILOGRAMS`); `hsn_sac_master` exact/trigram name match; company median `credit_period_days`; draft voucher POS from party state |
| **Tier 2 (Cached Lookup)** | `gstin_lookup_cache` / `statutory_verification_cache` (`tax.ts:465-522`)                 | **`high`**           | Reuses cached GSTIN taxpayer profile (`legalName`, `tradeName`, `stateCode`, `taxpayerType`) without external calls                                                                                                                                                                                                                              |
| **Tier 3 (LLM Fallback)**  | Consent-gated `gemini-3.5-flash-lite` via `ai_config.reserveHostedCall` + `MaskingVault` | **`medium` / `low`** | Invoked ONLY when user clicks _"Suggest missing HSNs"_ or opens Quick-Fix detail and Tier 1 returned no match. Prompt strictly redacted (`neutralizeUntrustedText`, item name + unit only — zero party PII). Always labelled `"AI suggestion — check with your accountant"`; **NEVER pre-selected in bulk apply**                                |

---

## 4. Home Page "Quick fixes" Card & Bulk Preview UX

- **Placement:** `apps/app/src/app/(shell)/home-view.tsx` directly beneath `CatchUpRecommendedActions` (`home-view.tsx:2117-2123`), rendered using `Frame`, `FrameHeader`, `FrameTitle`, `FramePanel` (`@coridawn/ui/components/ui/frame`), `Badge` (`@coridawn/ui/components/reui/badge`), `DataGrid`, `Dialog`, `Button`, Hugeicons only (zero `Card` import, zero `font-mono`, zero `border-dashed`).
- **Ranking Formula:** `rank = impact_score * log2(1 + recent_voucher_refs_30d)`. Top 5 items appear on Home with a `"View all (N)"` drawer/page (`/quick-fixes`).
- **Filter Chips:** `All` | `From Tally import` | `Parties` | `Items` | `High confidence`.
- **Actions per Row:**
  - **Apply** (when `confidence === 'high'` & deterministic suggestion exists -> immediate optimistic apply + Undo toast).
  - **Edit & Apply** (inline popover input when no deterministic suggestion exists, e.g. missing GSTIN).
  - **Snooze** (`7 days` / `30 days`), **Dismiss** (this record), **Never show this rule** (opens `AlertDialog` confirmation).
- **Bulk Apply Modal (`Dialog`):**
  - Lists up to **50** high-confidence deterministic suggestions grouped by rule (`"Assign State Code from GSTIN (24 parties)"`, `"Map standard UQC codes (11 units)"`).
  - Previews exact `Field`, `Current (Empty)`, `Proposed Value`, `Source / Explanation`, and checkbox per row.
  - Clicking **"Apply 24 fixes"** writes `quickfix_apply_batch` + `audit_log` (`QUICKFIX_APPLY`) and shows a persistent toast + History entry with **"Undo batch"** (reverts via `before_json` + writes `QUICKFIX_UNDO`).
- **States:**
  - _Empty:_ `"Your books look complete — no recommended quick fixes right now."` + secondary link `"Review company completeness"`.
  - _Loading:_ 3-row `Skeleton` matching `FramePanel` height.
  - _Error:_ Inline `Alert` with `"Retry"`.

---

## 5. API Contracts, Performance Budget & Test Plan

| Endpoint                                     | Auth & Gate                                                 | Request / Response                                                                                           |
| -------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /api/quickfix/summary`                  | `readGate("report:view")`                                   | `{ overallPct, byEntity: [...], topIssues: [...], tallyImportIssuesCount }` (`< 20 ms` p95)                  |
| `GET /api/quickfix/issues`                   | `readGate("report:view")`                                   | `?entityType=&origin=&confidence=&limit=50&cursor=` -> paginated `entity_completeness_issue[]`               |
| `POST /api/quickfix/suggest-ai`              | `writeGate("master:write")` + `ai_config.reserveHostedCall` | `{ issueIds: uuid[] (max 20) }` -> Tier 3 LLM HSN candidates (`medium`/`low` confidence, never auto-applied) |
| `POST /api/quickfix/apply`                   | `writeGate("master:write")` + Origin check                  | `{ items: [{issueId, value}], idempotencyKey }` (max 50) -> `{ batchId, appliedCount, updatedSummary }`      |
| `POST /api/quickfix/batches/[batchId]/undo`  | `writeGate("master:write")` + Origin check                  | `{}` -> `{ ok, revertedCount }`                                                                              |
| `POST /api/quickfix/issues/[id]/disposition` | `writeGate("master:write")`                                 | `{ action: "snooze_7d"\|"snooze_30d"\|"dismiss"\|"never_show_rule" }` -> `{ ok }`                            |

- **Performance Budget:** Home card read `< 20 ms` p95; single-entity write hook `< 10 ms` p95; Bridge v2 1,000-master post-commit evaluation `< 500 ms`; Web Home bundle delta `<= 12 KB` gz.
- **Test Plan:**
  1. Unit tests for all 16 rules + Tier 1 deterministic suggesters (GSTIN state/PAN, UQC, HSN match, `decimal.js` safe).
  2. `FORCE RLS` 2-company isolation tests on all 5 `quickfix_*` / `entity_completeness_*` tables.
  3. Bulk apply -> verify `audit_log` (`QUICKFIX_APPLY`) -> Undo -> verify exact `before_json` restoration & `audit_log` (`QUICKFIX_UNDO`).
  4. Non-blocking property test: prove `createDraftVoucher` & `postVoucher` succeed even when party/item has open `LOW` issues.
  5. Playwright E2E: Home Quick-Fix card -> Bulk preview 5 items -> Apply -> Undo -> Snooze -> Verify empty/updated state.
