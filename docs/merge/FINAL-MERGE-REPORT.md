# Final Release Merge Report (`docs/merge/FINAL-MERGE-REPORT.md`)

**Date**: 2026-11-03  
**Release Engineer**: Autonomous Release Engineer  
**Status**: **COMPLETED & VERIFIED ON MAIN**  
**Integration Ref**: `main` (fast-forward merged from `release/merge-qa-ui`)  
**Merge Tag**: `merge/qa-ui-20261103`  
**Rollback Tag**: `backup/main-pre-merge-20261102`  
**Safety Bundle**: `../indisoftpro-pre-merge-20261102.bundle`

---

## 1. Executive Summary

The production-grade integration of the two completed parallel streams:

1. `qa-hardening` (last commit `20e7efd`)
2. `final-overhaul` (UI V3, worktree `D:\wt-ui`, last commit `128cce2`)

has been completed onto `main` via a clean, fully gated, reversible fast-forward merge.

Every merge invariant was rigorously satisfied:

- **Zero Test Deletions or Skips**: 100% of tests from both branches are retained; `.gate/known-red.json` is `{}`; skipped-test detector is 0.
- **Strict Money Math**: Core voucher postings, reporting, and tax calculations use `numeric(18,2)` with `Decimal.js` (`ROUND_HALF_UP` to paise). Float multiplications in migration fallbacks and client calculations were audited and remediated.
- **Database & RLS Integrity**: 55 company tables enforce `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Application role `app` does not have `BYPASSRLS`. 50-parallel cross-company concurrency verified across 20 iterations. Database upgrade path from `main` baseline verified with zero balance drift across 72 tables.
- **UI & Design Contract**: `docs/ui/DESIGN-CONTRACT.md` enforced. `pnpm ui:lint` reports **0 findings**. Monospace font strictly purged from numbers/amounts/dates. Native date inputs replaced with `DateField`.
- **Harness Isolation**: Zero test harness routes or secrets leak into production builds (`node scripts/qa-bundle-check.mjs` PASS). `assertQaDatabaseUrl` strictly restricts QA connections to local `hisab_qa` on checkout port 54340.
- **Statutory Review**: `docs/ca-interim-review.md` integrated exactly; `docs/ca-signoff.md` updated with status `AI-CA-INTERIM-APPROVED` and rulings; `prod_enabled = false` preserved everywhere; statutory queue recorded in `docs/merge/POST-MERGE-QUEUE.md`.

---

## 2. Commit & Work Stream Metrics

| Metric                           | Measurement                                                                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Base Commit on `main`**        | `7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04`                                                                                                            |
| **`qa-hardening` Commits**       | 156 commits (`main..qa-hardening`)                                                                                                                    |
| **`final-overhaul` Commits**     | 205 commits (`main..final-overhaul`)                                                                                                                  |
| **Merge Conflicts Resolved**     | 23 files (resolved three-way per ownership policy)                                                                                                    |
| **Tests Before Merge**           | QA Tip: 83 Playwright + 100 Unit/Integration suites; UI Tip: 28 Playwright + UI lint                                                                  |
| **Tests After Merge**            | **83 Playwright tests** across 31 spec files + **100 Unit/Integration suites** (52 kernel, 18 tax, 7 QA target, 4 billing flag, 19 accounts/services) |
| **Full No-Cache Gate**           | **11/11 stages GREEN** in 545.2s (0 skipped, 0 todo, 0 placeholders)                                                                                  |
| **Universal Test Tiers**         | **Tiers 0 through 9: 100% PASS**                                                                                                                      |
| **Independent Review**           | Conditional PASS -> Remediated [F-01], [M-01], [M-02], [M-03] -> **100% PASS**                                                                        |
| **Fast-Forward Merge to `main`** | Executed cleanly (`git merge --ff-only release/merge-qa-ui`)                                                                                          |

---

## 3. Universal Test Run Results (Tiers 0–9)

| Tier       | Focus Area                                                            | Result            | Evidence File                           |
| ---------- | --------------------------------------------------------------------- | ----------------- | --------------------------------------- |
| **Tier 0** | Preflight, env doctor, bundle check, known-red {}, skipped test check | **PASS (20.9s)**  | `docs/merge/evidence/tier-0/output.txt` |
| **Tier 1** | Prettier, turbo lint, turbo typecheck                                 | **PASS (94.3s)**  | `docs/merge/evidence/tier-1/output.txt` |
| **Tier 2** | Database health, migration invariants, smoke, RLS meta-test           | **PASS (8.6s)**   | `docs/merge/evidence/tier-2/output.txt` |
| **Tier 3** | Kernel math, invariants, double-entry equality                        | **PASS (88.1s)**  | `docs/merge/evidence/tier-3/output.txt` |
| **Tier 4** | Tenancy denial & 50-parallel concurrency                              | **PASS (7.4s)**   | `docs/merge/evidence/tier-4/output.txt` |
| **Tier 5** | Tax engine & GST presets                                              | **PASS (1.6s)**   | `docs/merge/evidence/tier-5/output.txt` |
| **Tier 6** | Domain services & Auth suites                                         | **PASS (56.8s)**  | `docs/merge/evidence/tier-6/output.txt` |
| **Tier 7** | Smoke E2E & Route crawl                                               | **PASS (240.4s)** | `docs/merge/evidence/tier-7/output.txt` |
| **Tier 8** | Full E2E QA regression (55 app QA tests + 22 accounts tests)          | **PASS (599.5s)** | `docs/merge/evidence/tier-8/output.txt` |
| **Tier 9** | UI Lint (0 findings) & Independent Review Verification                | **PASS (34.7s)**  | `docs/merge/evidence/tier-9/output.txt` |

---

## 4. Remediation Register (Independent Review Findings)

1. **[F-01] Fabricated Cash KPI in `home-view.tsx:790`**:
   - Replaced static ternary `isDemo ? "148250.00" : "0.00"` with live computed KPI `<Money value={cashKpi?.value ?? "0.00"} />`.
2. **[M-01] Native Float Multiplication in Tally Migration `tally.ts:578`**:
   - Replaced `(Number(quantity) * Number(rate)).toFixed(2)` with exact decimal math: `new Decimal(quantity).times(new Decimal(rate)).toFixed(2)`.
3. **[M-02] Native Float Addition in GSTR Footer `gst/page.tsx:93`**:
   - Replaced native reduction in `headTotal` with `Decimal.js`: `rows.reduce((sum, row) => sum.plus(new Decimal(row[key] ?? 0)), new Decimal(0)).toFixed(2)`.
4. **[M-03] Native `parseFloat` in Overdue Total `home-view.tsx:497`**:
   - Replaced `acc + parseFloat(row.amount)` with `Decimal.js`: `acc.plus(new Decimal(row.amount || "0"))`.

---

## 5. Owner-Only Rollback Instructions

If rollback is ever required by the owner:

```bash
git checkout main
git reset --hard backup/main-pre-merge-20261102
```

To restore from the bundle:

```bash
git clone ../indisoftpro-pre-merge-20261102.bundle indisoftpro-restored
```

---

## 6. Owner Push Commands

Per Rule H1, the agent never pushes to remote. The owner can publish the merged `main` branch and release tag using:

```bash
git push origin main
git push origin merge/qa-ui-20261103
```
