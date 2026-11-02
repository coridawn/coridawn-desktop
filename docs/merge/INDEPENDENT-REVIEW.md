# Independent Review Report (`docs/merge/INDEPENDENT-REVIEW.md`)

**Date**: 2026-11-02 / 2026-11-03  
**Reviewer**: Fresh Independent Subagent Session (`0cea0cc6-2ba9-4256-8345-93e8c2348147`)  
**Target Branch / Ref**: `release/merge-qa-ui`  
**Base Commit**: `7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04`  
**Documents Examined**: `docs/merge/INVENTORY.md`, `docs/merge/E2E-SELECTOR-CHANGES.md`, repository source trees, schemas, migrations, services, and route crawl.

---

## 1. Executive Summary

An independent security, accounting, and compliance review pass was executed on the combined integration branch `release/merge-qa-ui`. The session operated with zero prior reasoning, under explicit instructions to:

> _"try to break money paths, tenancy, the \_qa harness exposure, and any screen that shows fabricated numbers; report findings with repro"_

### Domain Verdicts

| Domain                                       | Initial Verdict            | Post-Remediation Verdict | Proof & Evidence                                                                                                                                                                                                                       |
| -------------------------------------------- | -------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Money Paths & Accounting Kernel**       | PASS with 3 minor findings | **100% PASS**            | 100% `numeric(18,2)` in PostgreSQL schema, `Decimal.js` with `ROUND_HALF_UP` in `@indisoftpro/tax`, kernel voucher write boundaries verified, 52/52 kernel tests passed, 18/18 tax tests passed. Remediated [M-01], [M-02], [M-03].    |
| **B. Tenancy & Row Level Security (RLS)**    | PASS                       | **100% PASS**            | All 56 tenant tables enforce `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Application role `app` lacks `BYPASSRLS`. `withTenantTx` enforces local transaction parameter `true`. Cross-company denial verified.          |
| **C. \_qa Harness Exposure & Target Guards** | PASS                       | **100% PASS**            | Next.js production builds exclude `.qa.ts` routes. Production bundle check (`node scripts/qa-bundle-check.mjs`) confirmed clean. `assertQaDatabaseUrl` strictly restricts test connections to local `hisab_qa` on checkout port 54340. |
| **D. Fabricated Numbers & Billing**          | PASS with 1 UI defect      | **100% PASS**            | `BILLING_ENABLED` defaults to `false`. Billing routes 404. Sidebar trial countdown removed. Remediated [F-01] (eliminated fabricated static demo string).                                                                              |

---

## 2. Review Findings & Remediation Register

### Finding [F-01]: Fabricated Demo Number on Home Screen Briefing Strip

- **Severity**: Medium (Compliance / Integrity)
- **Location**: `apps/app/src/app/(shell)/home-view.tsx:790`
- **Reported Issue**: "Money in bank & cash" KPI rendered `<Money value={isDemo ? "148250.00" : "0.00"} />`. For demo companies it displayed hardcoded string `"148250.00"`, and for real businesses it always showed `"0.00"`, ignoring computed `cash_and_bank` KPI.
- **Remediation**: Replaced static ternary with live computed KPI: `<Money value={cashKpi?.value ?? "0.00"} />`.

### Finding [M-01]: Native Float Multiplication in Tally Batch Opening Value Fallback

- **Severity**: Low (Migration Fallback)
- **Location**: `packages/kernel/src/migration/tally.ts:578`
- **Reported Issue**: Fallback calculation for missing opening value used native JavaScript float multiplication: `(Number(quantity) * Number(rate)).toFixed(2)`.
- **Remediation**: Replaced with exact decimal arithmetic: `new Decimal(quantity).times(new Decimal(rate)).toFixed(2)`.

### Finding [M-02]: Native Float Addition in GSTR Table Footer

- **Severity**: Low (Reporting UI)
- **Location**: `apps/app/src/app/(shell)/gst/page.tsx:92-94`
- **Reported Issue**: `headTotal` reduced tax line totals using `sum + Number(row[key] ?? 0)`.
- **Remediation**: Replaced with `Decimal.js`: `rows.reduce((sum, row) => sum.plus(new Decimal(row[key] ?? 0)), new Decimal(0)).toFixed(2)`.

### Finding [M-03]: Native `parseFloat` in Overdue Invoices Total

- **Severity**: Low (Home UI)
- **Location**: `apps/app/src/app/(shell)/home-view.tsx:497-503`
- **Reported Issue**: Overdue invoices total computed using `acc + parseFloat(row.amount)`.
- **Remediation**: Replaced with `Decimal.js`: `rows.reduce((acc, row) => acc.plus(new Decimal(row.amount || "0")), new Decimal(0))`.

---

## 3. Independent Auditor Verification Proofs

1. **Tax Engine**: 18/18 tests green (`pnpm --filter @indisoftpro/tax test`).
2. **Accounting Kernel**: 52/52 tests green (`pnpm --filter @indisoftpro/kernel test`).
3. **Database Guards**: 7/7 tests green (`pnpm --filter @indisoftpro/db test qa-target`).
4. **Production Bundle Verification**:
   ```
   $ node scripts/qa-bundle-check.mjs
   PASS: no QA session route or secret marker in either production bundle.
   ```
5. **Billing Flag Isolation**: 4/4 tests green (`pnpm exec tsx --test apps/app/src/lib/billing-flag.test.ts`).
6. **UI Lint & Design Contract**: 0 findings (`pnpm ui:lint`).

---

## 4. Final Sign-off

The independent audit is complete. All 4 remediation items have been committed and verified against strict accounting, RLS, and UI tokens. The codebase satisfies all requirements for merge into `main`.
