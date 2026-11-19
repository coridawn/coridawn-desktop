# Indisoftpro v9 100k-Voucher Performance & `EXPLAIN ANALYZE` Report (`docs/v9-perf-report.md`)

Date: 2026-11-18  
Branch: `v9-launch`  
Target Database: `hisab_qa` (Postgres 17)  
Dataset (`QA Perf Enterprise 100k`): **100,000 posted vouchers**, **200,000 voucher lines**, **1,500 customers + 500 suppliers**, **500 stock items**, **30,000+ bill allocations**, **30,000+ tax lines**, and **20,000 stock movements**.

Reproduce anytime via `pnpm exec tsx scripts/perf-100k.ts --benchmark-only --strict`.

---

## 1. Before vs. After Benchmark Summary (`100,000` Vouchers)

| Operation                        | Category | Budget       | Before p95 (`docs/QA/perf-100k-before.json`) | After p50 (`docs/QA/perf-100k-after.json`) | After p95 (`docs/QA/perf-100k-after.json`) | Verdict |
| -------------------------------- | -------- | ------------ | -------------------------------------------- | ------------------------------------------ | ------------------------------------------ | ------- |
| Voucher List (Paginated 50 rows) | List     | `< 100 ms`   | `15.94 ms`                                   | `8.56 ms`                                  | `9.25 ms`                                  | PASS    |
| Global Party Search (`ILIKE`)    | List     | `< 100 ms`   | `21.03 ms`                                   | `16.94 ms`                                 | `18.79 ms`                                 | PASS    |
| Trial Balance (100k vouchers)    | Report   | `< 1,000 ms` | `396.59 ms`                                  | `355.75 ms`                                | `388.61 ms`                                | PASS    |
| Profit & Loss (100k vouchers)    | Report   | `< 1,000 ms` | `357.23 ms`                                  | `301.77 ms`                                | `335.61 ms`                                | PASS    |
| Balance Sheet (100k vouchers)    | Report   | `< 1,000 ms` | `394.90 ms`                                  | `309.21 ms`                                | `385.79 ms`                                | PASS    |
| Ledger Register (10k+ lines)     | Report   | `< 1,000 ms` | `1,342.91 ms` (FAIL)                         | `378.97 ms`                                | `425.06 ms`                                | PASS    |
| Stock Valuation (500 items)      | Report   | `< 1,000 ms` | `186.96 ms`                                  | `140.79 ms`                                | `190.68 ms`                                | PASS    |
| Receivables Ageing (100k base)   | Report   | `< 1,000 ms` | `1,572.89 ms` (FAIL)                         | `650.31 ms`                                | `736.63 ms`                                | PASS    |

All 8 operational and statutory report budgets (`< 100 ms` list, `< 1,000 ms` report) pass strictly after Step 7 remediations.

---

## 2. Root Causes Found & Fixed

1. **Paginated Voucher Register (`idx_voucher_company_date_created_desc`)**:
   - **Before**: `Index Scan Backward using idx_voucher_company_date` + `Incremental Sort (Sort Key: date DESC, created_at DESC)`, reading `1,967` shared buffers (`Execution Time: 3.814 ms`).
   - **After (`202611180300_v9_schema-indexes-audit.sql`)**: Direct `Index Scan using idx_voucher_company_date_created_desc` with `Limit (rows=50)`, zero incremental sort, `52` shared buffers (`Execution Time: 0.267 ms` — **14.3x faster**).
2. **Ledger Register (`getLedger`)**:
   - **Before**: `getLedger` called `loadSums()` across ALL accounts in the company (`p95 = 1,342.91 ms` against 100k base).
   - **After**: Scoped `loadSums(tx, scope.companyId, { to: shiftDay(scope.period.from, -1) }, accountId)` filters `vl.account_id = ${accountId}::uuid` using `idx_voucher_line_company_account_voucher` (`p95 = 425.06 ms`, `EXPLAIN Execution Time: 179.377 ms`).
3. **Receivables & Payables Ageing (`getReceivables` / `getPayables`)**:
   - **Before**: `bill_allocation` had zero non-PK indexes; `outstandingReport` ran two full-company `computeTotals` scans and fetched `30,000` individual `bill_allocation` rows to Node.js (`p95 = 1,572.89 ms`).
   - **After**: Added `idx_bill_allocation_company_account_bill`, `idx_bill_allocation_voucher_id`, `idx_bill_allocation_voucher_line_id`, replaced `computeTotals` with single-pass `loadPartyClosings`, and aggregated 5 ageing buckets inside Postgres via `UNION ALL` in `loadPartyAgeingSummary` (`p95 = 736.63 ms` — **2.1x faster**).

---

## 3. Verbatim `EXPLAIN (ANALYZE, BUFFERS)` Plans (After Remediation)

### 3.1 Voucher List Paginated (`50` rows)

```text
Limit  (cost=0.29..4.88 rows=50 width=54) (actual time=0.076..0.187 rows=50 loops=1)
  Buffers: shared hit=52
  ->  Index Scan using idx_voucher_company_date_created_desc on voucher v  (cost=0.29..9159.59 rows=99912 width=54) (actual time=0.074..0.176 rows=50 loops=1)
        Index Cond: (company_id = 'af473aa9-530f-4fa9-bb9f-6dd00548ce16'::uuid)
        Buffers: shared hit=52
Planning Time: 0.322 ms
Execution Time: 0.267 ms
```

### 3.2 Heavy Account Ledger (`10,042` lines)

```text
Sort  (cost=9508.55..9533.16 rows=9844 width=51) (actual time=174.534..175.965 rows=10042 loops=1)
  Sort Key: v.date, v.created_at, vl.id
  Sort Method: quicksort  Memory: 1091kB
  Buffers: shared hit=3292
  ->  Hash Join  (cost=3560.30..8855.64 rows=9844 width=51) (actual time=22.471..139.240 rows=10042 loops=1)
        Hash Cond: (v.id = vl.voucher_id)
        ->  Seq Scan on voucher v ...
        ->  Hash ...
              ->  Bitmap Heap Scan on voucher_line vl  (actual time=0.865..9.990 rows=10042 loops=1)
                    ->  Bitmap Index Scan on idx_voucher_line_company_account  (actual time=0.722..0.722 rows=10042 loops=1)
Planning Time: 1.674 ms
Execution Time: 179.377 ms
```

### 3.3 Trial Balance Ledger Aggregation (`100,000` vouchers / `200,000` lines)

```text
Finalize HashAggregate  (actual time=218.861..226.748 rows=2003 loops=1)
  Group Key: vl.account_id
  ->  Gather  (Workers Planned: 2, Workers Launched: 2)
        ->  Partial HashAggregate ...
              ->  Parallel Hash Join (vl.voucher_id = v.id)
Planning Time: 1.687 ms
Execution Time: 229.137 ms
```

### 3.4 Stock Valuation Aggregation (`500` items, `20,000` movements)

```text
HashAggregate  (cost=988.67..994.92 rows=500 width=66) (actual time=24.927..25.089 rows=500 loops=1)
  Group Key: si.id
  ->  Hash Right Join (sm.stock_item_id = si.id)
Planning Time: 0.695 ms
Execution Time: 25.621 ms
```
