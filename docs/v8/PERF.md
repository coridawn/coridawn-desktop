# Indisoftpro v8 — 100k Row Performance Benchmark

- **Date**: 2026-11-16T14:25:18.558Z
- **Dataset**: 50,000 posted `voucher` rows + 100,000 balanced `voucher_line` rows in an isolated benchmark tenant (`__v8_perf_bench__`), cleaned up immediately after measurement
- **Seed & Trigger Promotion Time**: 27105 ms
- **Query Iterations**: 10 runs per query after `ANALYZE`

## Measured Query Latencies (PostgreSQL)

| Workload                                        | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) |
| ----------------------------------------------- | -------: | -------: | -------: | -------: |
| Trial Balance Aggregation (100k lines)          |     65.2 |    78.26 |   113.35 |   113.35 |
| Dashboard Monthly Revenue Trend (100k lines)    |    59.52 |    67.16 |   108.68 |   108.68 |
| Paginated Voucher Register (50 of 50k vouchers) |     5.11 |     7.44 |     9.66 |     9.66 |

## EXPLAIN (ANALYZE, BUFFERS) Plans

### 1. Trial Balance Aggregation

```
Finalize GroupAggregate  (cost=7157.99..7206.58 rows=341 width=80) (actual time=61.991..69.331 rows=2 loops=1)
  Group Key: vl.account_id
  Buffers: shared hit=4052
  ->  Gather Merge  (cost=7157.99..7197.21 rows=341 width=80) (actual time=61.974..69.310 rows=4 loops=1)
        Workers Planned: 1
        Workers Launched: 1
        Buffers: shared hit=4052
        ->  Sort  (cost=6157.98..6158.83 rows=341 width=80) (actual time=56.553..56.558 rows=2 loops=2)
              Sort Key: vl.account_id
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=4052
              Worker 0:  Sort Method: quicksort  Memory: 25kB
              ->  Partial HashAggregate  (cost=6138.52..6143.63 rows=341 width=80) (actual time=56.499..56.505 rows=2 loops=2)
                    Group Key: vl.account_id
                    Batches: 1  Memory Usage: 37kB
                    Buffers: shared hit=4045
                    Worker 0:  Batches: 1  Memory Usage: 37kB
                    ->  Parallel Hash Join  (cost=3212.63..5697.89 rows=58751 width=23) (actual time=15.690..45.403 rows=50000 loops=2)
                          Hash Cond: (vl.voucher_id = v.id)
                          Buffers: shared hit=4045
                          ->  Parallel Seq Scan on voucher_line vl  (cost=0.00..2330.93 rows=58787 width=39) (actual time=0.113..11.611 rows=50000 loops=2)
                                Filter: (company_id = 'c794ff57-ca23-4868-952a-807707237657'::uuid)
                                Rows Removed by Filter: 1132
                                Buffers: shared hit=1579
                          ->  Parallel Hash  (cost=2837.93..2837.93 rows=29976 width=16) (actual time=15.015..15.016 rows=25480 loops=2)
                                Buckets: 65536  Batches: 1  Memory Usage: 2912kB
                                Buffers: shared hit=2463
                                ->  Parallel Seq Scan on voucher v  (cost=0.00..2837.93 rows=29976 width=16) (actual time=0.024..7.442 rows=25480 loops=2)
                                      Filter: (status = 'posted'::text)
                                      Rows Removed by Filter: 14
                                      Buffers: shared hit=2463
Planning:
  Buffers: shared hit=21
Planning Time: 0.513 ms
Execution Time: 69.529 ms
```

### 2. Dashboard Monthly Revenue Trend

```
Finalize GroupAggregate  (cost=7302.91..7353.31 rows=360 width=40) (actual time=121.349..136.488 rows=12 loops=1)
  Group Key: (date_trunc('month'::text, (v.date)::timestamp with time zone))
  Buffers: shared hit=4064
  ->  Gather Merge  (cost=7302.91..7344.31 rows=360 width=40) (actual time=121.319..136.436 rows=24 loops=1)
        Workers Planned: 1
        Workers Launched: 1
        Buffers: shared hit=4064
        ->  Sort  (cost=6302.90..6303.80 rows=360 width=40) (actual time=112.568..112.578 rows=12 loops=2)
              Sort Key: (date_trunc('month'::text, (v.date)::timestamp with time zone))
              Sort Method: quicksort  Memory: 26kB
              Buffers: shared hit=4064
              Worker 0:  Sort Method: quicksort  Memory: 26kB
              ->  Partial HashAggregate  (cost=6281.31..6287.61 rows=360 width=40) (actual time=112.464..112.484 rows=12 loops=2)
                    Group Key: date_trunc('month'::text, (v.date)::timestamp with time zone)
                    Batches: 1  Memory Usage: 37kB
                    Buffers: shared hit=4056
                    Worker 0:  Batches: 1  Memory Usage: 37kB
                    ->  Parallel Hash Join  (cost=3362.53..6064.43 rows=28918 width=15) (actual time=39.923..94.043 rows=25000 loops=2)
                          Hash Cond: (vl.voucher_id = v.id)
                          Buffers: shared hit=4056
                          ->  Parallel Seq Scan on voucher_line vl  (cost=0.00..2481.32 rows=28941 width=23) (actual time=7.462..25.352 rows=25000 loops=2)
                                Filter: ((company_id = 'c794ff57-ca23-4868-952a-807707237657'::uuid) AND (account_id = 'acbd31fc-e2f5-4512-aa25-02e4bd478383'::uuid))
                                Rows Removed by Filter: 26132
                                Buffers: shared hit=1579
                          ->  Parallel Hash  (cost=2987.90..2987.90 rows=29971 width=20) (actual time=31.179..31.181 rows=25480 loops=2)
                                Buckets: 65536  Batches: 1  Memory Usage: 3328kB
                                Buffers: shared hit=2463
                                ->  Parallel Seq Scan on voucher v  (cost=0.00..2987.90 rows=29971 width=20) (actual time=0.098..14.216 rows=25480 loops=2)
                                      Filter: ((date >= '2026-04-01'::date) AND (date <= '2027-03-31'::date) AND (status = 'posted'::text))
                                      Rows Removed by Filter: 14
                                      Buffers: shared hit=2463
Planning:
  Buffers: shared hit=21
Planning Time: 1.022 ms
Execution Time: 136.861 ms
```

### 3. Paginated Voucher Register

```
Limit  (cost=25.69..35.44 rows=50 width=44) (actual time=0.336..0.343 rows=50 loops=1)
  Buffers: shared hit=147
  ->  Incremental Sort  (cost=25.69..9776.65 rows=49989 width=44) (actual time=0.335..0.338 rows=50 loops=1)
        Sort Key: date DESC, id DESC
        Presorted Key: date
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 29kB  Peak Memory: 29kB
        Pre-sorted Groups: 1  Sort Method: top-N heapsort  Average Memory: 29kB  Peak Memory: 29kB
        Buffers: shared hit=147
        ->  Index Scan Backward using idx_voucher_company_date on voucher  (cost=0.29..7483.99 rows=49989 width=44) (actual time=0.047..0.248 rows=139 loops=1)
              Index Cond: (company_id = 'c794ff57-ca23-4868-952a-807707237657'::uuid)
              Filter: (status = 'posted'::text)
              Buffers: shared hit=147
Planning Time: 0.152 ms
Execution Time: 0.434 ms
```

## Notes

- All queries executed sequentially against local PostgreSQL 17 with RLS-enabled tables.
- Cache-aside Redis support (`packages/services/src/cache.ts`) bypasses gracefully when `UPSTASH_REDIS_REST_URL` is absent.
