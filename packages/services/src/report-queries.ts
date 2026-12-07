import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createDb, createSql, withTenantTx } from "@coridawn/db";
import {
  ZERO,
  type AgeingBucket,
  type BalanceSheet,
  type CashFlowPoint,
  type DashboardSummary,
  type DayBookRow,
  type ExpenseBreakdownRow,
  type IsoDate,
  type Kpi,
  type LedgerReport,
  type Money,
  type Observation,
  type OutstandingReport,
  type OutstandingRow,
  type OverdueInvoiceRow,
  type ProfitAndLoss,
  type RecentEntryRow,
  type ReportQueries,
  type ReportScope,
  type StatementRow,
  type TopCustomerRow,
  type TrendPoint,
  type TrialBalanceRow,
} from "@coridawn/contracts";
import { trendGranularity } from "./period";
import {
  activePostedVoucherSql,
  activeVoucherBaseSql,
  dayBookIncludedVoucherSql,
  glIncludedVoucherSql,
} from "./reports/active-voucher-filter";

type Tx = ReturnType<typeof createDb>;

const pgClient = createSql();

const dec = (value: string | null | undefined) => new Decimal(value ?? 0);
const money = (value: Decimal): Money => value.toFixed(2);

function splitDrCr(net: Decimal): { dr: Money; cr: Money } {
  return net.gte(0)
    ? { dr: net.toFixed(2), cr: ZERO }
    : { dr: ZERO, cr: net.neg().toFixed(2) };
}

/** A signed balance as the amount plus the side it sits on. */
function side(net: Decimal): { amount: Money; type: "Dr" | "Cr" } {
  return net.gte(0)
    ? { amount: net.toFixed(2), type: "Dr" }
    : { amount: net.neg().toFixed(2), type: "Cr" };
}

function percentChange(
  current: Decimal,
  previous: Decimal | null,
): string | null {
  if (previous === null || previous.isZero()) return null;
  return current.minus(previous).div(previous.abs()).times(100).toFixed(2);
}

// Row shapes come back with snake_case keys. They are type aliases, not
// interfaces, because drizzle's execute<TRow> requires Record<string, unknown>.

type AccountRow = {
  id: string;
  name: string;
  group_name: string;
  nature: string;
  reserved_key: string | null;
  opening_balance: string;
  opening_balance_type: "Dr" | "Cr";
  is_party: boolean;
  party_type: string | null;
};

type SumRow = { account_id: string; dr: string | null; cr: string | null };

type BillRow = {
  account_id: string;
  party_name: string;
  bill_name: string;
  outstanding: string;
  due_date: string | null;
  voucher_id: string | null;
  voucher_number: string | null;
  voucher_date: string;
  billed: string;
  settled: string;
};

export type OpenBillReportRow = BillRow;

/**
 * Aggregates bill_allocation rows into one open bill. A bill is raised by its
 * new_ref rows, so the originating voucher is the earliest of those — Postgres
 * has no min(uuid), hence the ordered array_agg.
 */
export const BILL_COLUMNS = sql`
  (array_agg(ba.voucher_id ORDER BY v.date, v.voucher_number)
     FILTER (WHERE ba.bill_type = 'new_ref'))[1] AS voucher_id,
  (array_agg(v.voucher_number ORDER BY v.date, v.voucher_number)
     FILTER (WHERE ba.bill_type = 'new_ref'))[1] AS voucher_number,
  MIN(v.date)::text AS voucher_date,
  MIN(COALESCE(ba.due_date, v.date))::text AS due_date,
  SUM(CASE WHEN ba.bill_type = 'new_ref' THEN ba.amount ELSE 0 END) AS billed,
  SUM(CASE WHEN ba.bill_type = 'against_ref' THEN ba.amount ELSE 0 END) AS settled,
  SUM(CASE WHEN ba.bill_type = 'new_ref' THEN ba.amount ELSE 0 END)
    - SUM(CASE WHEN ba.bill_type = 'against_ref' THEN ba.amount ELSE 0 END) AS outstanding`;

export const BILL_STILL_OPEN = sql`
  SUM(CASE WHEN ba.bill_type = 'new_ref' THEN ba.amount ELSE 0 END)
    - SUM(CASE WHEN ba.bill_type = 'against_ref' THEN ba.amount ELSE 0 END) > 0`;

export const BILL_DUE_AT = sql`MIN(COALESCE(ba.due_date, v.date))`;

type CountRow = { n: number };

type VoucherRow = {
  id: string;
  voucher_number: string;
  voucher_type: string;
  date: string;
  party_name: string | null;
  narration: string | null;
  status: "draft" | "posted" | "reversed" | "amended";
  total_amount: string;
};

type VoucherLineRow = {
  voucher_id: string;
  account_id: string;
  account_name: string;
  debit: string;
  credit: string;
};

type LedgerLineRow = {
  date: string;
  voucher_id: string;
  voucher_number: string;
  voucher_type: string;
  narration: string | null;
  debit: string;
  credit: string;
  is_reversal: boolean;
};

type BucketRow = {
  bucket: string;
  sales: string | null;
  purchases: string | null;
};

type PartySumRow = {
  account_id: string;
  name: string;
  revenue: string | null;
};

type CashRow = {
  bucket: string;
  inflow: string | null;
  outflow: string | null;
};

async function loadAccounts(tx: Tx, companyId: string) {
  const rows = await tx.execute<AccountRow>(sql`
    SELECT a.id, a.name, g.name AS group_name, g.nature, g.reserved_key,
           a.opening_balance, a.opening_balance_type, a.is_party, a.party_type
    FROM account a
    JOIN account_group g ON g.id = a.account_group_id
    WHERE a.company_id = ${companyId}
    ORDER BY g.sort_order, a.name`);
  return rows as AccountRow[];
}

/**
 * Debit/credit totals per account for posted vouchers inside the given bounds.
 * Bounds are inclusive; omit either for an open-ended range.
 */
async function loadSums(
  tx: Tx,
  companyId: string,
  bounds: { from?: IsoDate; to?: IsoDate },
  accountId?: string,
) {
  // An unbounded "everything before the period" window shifts to 0000-12-31,
  // which Postgres rejects as a date; there is nothing before the epoch anyway.
  if (bounds.to && bounds.to < "0001-01-01")
    return new Map<string, { dr: Decimal; cr: Decimal }>();
  const conditions = [
    sql`v.company_id = ${companyId}`,
    sql`vl.company_id = ${companyId}`,
    glIncludedVoucherSql("v"),
  ];
  if (accountId) conditions.push(sql`vl.account_id = ${accountId}::uuid`);
  if (bounds.from) conditions.push(sql`v.date >= ${bounds.from}`);
  if (bounds.to) conditions.push(sql`v.date <= ${bounds.to}`);
  const rows = await tx.execute<SumRow>(sql`
    SELECT vl.account_id, SUM(vl.debit) AS dr, SUM(vl.credit) AS cr
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id
    WHERE ${sql.join(conditions, sql` AND `)}
    GROUP BY vl.account_id`);
  const map = new Map<string, { dr: Decimal; cr: Decimal }>();
  for (const row of rows as SumRow[]) {
    map.set(row.account_id, { dr: dec(row.dr), cr: dec(row.cr) });
  }
  return map;
}

type AccountTotals = {
  account: AccountRow;
  openingSigned: Decimal;
  periodDr: Decimal;
  periodCr: Decimal;
  closingSigned: Decimal;
};

/**
 * Everything is derived from voucher_line plus the account's opening balance,
 * never from the account_balance cache, so a report is correct for any as-of
 * date and can be tied out against the ledger.
 */
async function computeTotals(
  tx: Tx,
  companyId: string,
  period: { from: IsoDate; to: IsoDate },
): Promise<AccountTotals[]> {
  const [accounts, before, within] = await Promise.all([
    loadAccounts(tx, companyId),
    loadSums(tx, companyId, { to: shiftDay(period.from, -1) }),
    loadSums(tx, companyId, period),
  ]);

  return accounts.map((account) => {
    const opening =
      account.opening_balance_type === "Cr"
        ? dec(account.opening_balance).neg()
        : dec(account.opening_balance);
    const pre = before.get(account.id);
    const cur = within.get(account.id);
    const openingSigned = opening.plus(pre?.dr ?? 0).minus(pre?.cr ?? 0);
    const periodDr = cur?.dr ?? new Decimal(0);
    const periodCr = cur?.cr ?? new Decimal(0);
    return {
      account,
      openingSigned,
      periodDr,
      periodCr,
      closingSigned: openingSigned.plus(periodDr).minus(periodCr),
    };
  });
}

function shiftDay(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysLate(
  dueDate: IsoDate,
  asOf: IsoDate,
  asOfMs?: number,
): number {
  const end = asOfMs ?? Date.parse(`${asOf}T00:00:00Z`);
  return Math.round((end - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
}

export function bucketFor(late: number): AgeingBucket {
  if (late <= 0) return "current";
  if (late <= 30) return "days_1_30";
  if (late <= 60) return "days_31_60";
  if (late <= 90) return "days_61_90";
  return "over_90";
}

/**
 * Open bills: new_ref raises a bill, against_ref settles it. Advances and
 * on-account money are party level, so they are deliberately not matched to a
 * bill here; the party total comes from the ledger instead.
 *
 * Dates are cast to text because raw queries bypass drizzle's column mappers and
 * postgres.js hands `date` back as a JS Date, not an ISO string.
 */
export async function loadOpenBills(
  tx: Tx,
  companyId: string,
  asOf: IsoDate,
  side: "debtor" | "creditor",
  limit: number | null = null,
  partyAccountId: string | null = null,
): Promise<OpenBillReportRow[]> {
  const rows = await tx.execute<BillRow>(sql`
    WITH voucher_bills AS (
      SELECT ba.account_id, ba.bill_name,
             (array_agg(ba.voucher_id ORDER BY v.date, v.voucher_number)
                FILTER (WHERE ba.bill_type = 'new_ref'))[1] AS voucher_id,
             (array_agg(v.voucher_number ORDER BY v.date, v.voucher_number)
                FILTER (WHERE ba.bill_type = 'new_ref'))[1] AS voucher_number,
             MIN(v.date) FILTER (WHERE ba.bill_type = 'new_ref') AS voucher_date,
             MIN(COALESCE(ba.due_date, v.date))
               FILTER (WHERE ba.bill_type = 'new_ref') AS due_date,
             SUM(CASE WHEN ba.bill_type = 'new_ref' THEN ba.amount ELSE 0 END) AS billed,
             SUM(CASE WHEN ba.bill_type = 'against_ref' THEN ba.amount ELSE 0 END) AS settled
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.company_id = ${companyId}
        AND v.company_id = ${companyId}
        AND ${activePostedVoucherSql("v")}
        AND v.date <= ${asOf}
        ${partyAccountId ? sql`AND ba.account_id = ${partyAccountId}::uuid` : sql``}
      GROUP BY ba.account_id, ba.bill_name
    ),
    opening_bills AS (
      SELECT ob.account_id, ob.bill_name,
             SUM(ob.amount) AS billed,
             MIN(ob.due_date) AS due_date
      FROM account_opening_bill ob
      JOIN account a ON a.id = ob.account_id
      WHERE ob.company_id = ${companyId}
        AND a.company_id = ${companyId}
        AND a.party_type = ${side}
        AND ob.balance_type = ${side === "debtor" ? "Dr" : "Cr"}
        ${partyAccountId ? sql`AND ob.account_id = ${partyAccountId}::uuid` : sql``}
      GROUP BY ob.account_id, ob.bill_name
    )
    SELECT a.id AS account_id, a.name AS party_name,
           COALESCE(ob.bill_name, vb.bill_name) AS bill_name,
           vb.voucher_id, vb.voucher_number,
           COALESCE(vb.voucher_date, c.books_begin_date::date)::text AS voucher_date,
           COALESCE(ob.due_date, vb.due_date)::text AS due_date,
           (COALESCE(ob.billed, 0) + COALESCE(vb.billed, 0))::text AS billed,
           COALESCE(vb.settled, 0)::text AS settled,
           (COALESCE(ob.billed, 0) + COALESCE(vb.billed, 0)
             - COALESCE(vb.settled, 0))::text AS outstanding
    FROM opening_bills ob
    FULL OUTER JOIN voucher_bills vb
      ON vb.account_id = ob.account_id AND vb.bill_name = ob.bill_name
    JOIN account a ON a.id = COALESCE(ob.account_id, vb.account_id)
    JOIN company c ON c.id = a.company_id
    WHERE a.company_id = ${companyId}
      AND a.party_type = ${side}
      AND COALESCE(ob.billed, 0) + COALESCE(vb.billed, 0)
            - COALESCE(vb.settled, 0) > 0
    ORDER BY COALESCE(ob.due_date, vb.due_date, c.books_begin_date::date), a.name
    LIMIT ${limit}`);
  return rows;
}

function inTenant<T>(
  scope: ReportScope,
  run: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, run);
}

const CASH_GROUPS = ["cash_in_hand", "bank_accounts"];

async function loadPartyClosings(
  tx: Tx,
  companyId: string,
  side: "debtor" | "creditor",
  asOf: IsoDate,
): Promise<AccountTotals[]> {
  const [accounts, map] = await Promise.all([
    tx.execute<AccountRow>(sql`
      SELECT a.id, a.name, g.name AS group_name, g.nature, g.reserved_key,
             a.opening_balance, a.opening_balance_type, a.is_party, a.party_type
      FROM account a
      JOIN account_group g ON g.id = a.account_group_id
      WHERE a.company_id = ${companyId}
        AND a.party_type = ${side}
      ORDER BY g.sort_order, a.name`),
    loadSums(tx, companyId, { to: asOf }),
  ]);

  return (accounts as AccountRow[])
    .map((account) => {
      const opening =
        account.opening_balance_type === "Cr"
          ? dec(account.opening_balance).neg()
          : dec(account.opening_balance);
      const s = map.get(account.id);
      const dr = s?.dr ?? new Decimal(0);
      const cr = s?.cr ?? new Decimal(0);
      const closingSigned = opening.plus(dr).minus(cr);
      return {
        account,
        openingSigned: opening,
        periodDr: dr,
        periodCr: cr,
        closingSigned,
      };
    })
    .filter((t) =>
      side === "debtor" ? t.closingSigned.gt(0) : t.closingSigned.lt(0),
    );
}

type PartyAgeingSummaryRow = {
  account_id: string;
  allocated: string;
  current_amt: string;
  days_1_30: string;
  days_31_60: string;
  days_61_90: string;
  over_90: string;
  open_bill_count: number;
  last_entry_date: string | null;
};

async function loadPartyAgeingSummary(
  tx: Tx,
  companyId: string,
  side: "debtor" | "creditor",
  asOf: IsoDate,
): Promise<Map<string, PartyAgeingSummaryRow>> {
  const rows = await tx.execute<PartyAgeingSummaryRow>(sql`
    WITH all_entries AS (
      SELECT ba.account_id, ba.bill_name,
             CASE WHEN ba.bill_type = 'new_ref' THEN v.date ELSE NULL END AS v_date,
             CASE WHEN ba.bill_type = 'new_ref' THEN COALESCE(ba.due_date, v.date) ELSE NULL END AS v_due,
             NULL::date AS ob_due,
             CASE WHEN ba.bill_type = 'new_ref' THEN ba.amount ELSE 0 END AS billed,
             CASE WHEN ba.bill_type = 'against_ref' THEN ba.amount ELSE 0 END AS settled
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.company_id = ${companyId}
        AND v.company_id = ${companyId}
        AND ${activePostedVoucherSql("v")}
        AND v.date <= ${asOf}
      UNION ALL
      SELECT ob.account_id, ob.bill_name,
             NULL::date AS v_date,
             NULL::date AS v_due,
             ob.due_date AS ob_due,
             ob.amount AS billed,
             0::numeric AS settled
      FROM account_opening_bill ob
      JOIN account a ON a.id = ob.account_id
      WHERE ob.company_id = ${companyId}
        AND a.company_id = ${companyId}
        AND a.party_type = ${side}
        AND ob.balance_type = ${side === "debtor" ? "Dr" : "Cr"}
    ),
    open_bills AS (
      SELECT ae.account_id, ae.bill_name,
             COALESCE(MIN(ae.v_date), c.books_begin_date::date) AS eff_voucher_date,
             COALESCE(
               MIN(ae.ob_due),
               MIN(ae.v_due),
               MIN(ae.v_date),
               c.books_begin_date::date
             ) AS eff_due_date,
             SUM(ae.billed) - SUM(ae.settled) AS outstanding
      FROM all_entries ae
      JOIN account a ON a.id = ae.account_id
      JOIN company c ON c.id = a.company_id
      WHERE a.company_id = ${companyId}
        AND a.party_type = ${side}
      GROUP BY ae.account_id, ae.bill_name, c.books_begin_date
      HAVING SUM(ae.billed) - SUM(ae.settled) > 0
    )
    SELECT account_id,
           SUM(outstanding)::text AS allocated,
           SUM(CASE WHEN (${asOf}::date - eff_due_date) <= 0 THEN outstanding ELSE 0 END)::text AS current_amt,
           SUM(CASE WHEN (${asOf}::date - eff_due_date) BETWEEN 1 AND 30 THEN outstanding ELSE 0 END)::text AS days_1_30,
           SUM(CASE WHEN (${asOf}::date - eff_due_date) BETWEEN 31 AND 60 THEN outstanding ELSE 0 END)::text AS days_31_60,
           SUM(CASE WHEN (${asOf}::date - eff_due_date) BETWEEN 61 AND 90 THEN outstanding ELSE 0 END)::text AS days_61_90,
           SUM(CASE WHEN (${asOf}::date - eff_due_date) > 90 THEN outstanding ELSE 0 END)::text AS over_90,
           COUNT(*)::int AS open_bill_count,
           MAX(eff_voucher_date)::text AS last_entry_date
    FROM open_bills
    GROUP BY account_id`);

  const byParty = new Map<string, PartyAgeingSummaryRow>();
  for (const row of rows as PartyAgeingSummaryRow[]) {
    byParty.set(row.account_id, row);
  }
  return byParty;
}

async function outstandingReport(
  scope: ReportScope,
  side: "debtor" | "creditor",
  asOf: IsoDate,
): Promise<OutstandingReport> {
  return inTenant(scope, async (tx) => {
    const parties = await loadPartyClosings(tx, scope.companyId, side, asOf);

    const summaryByParty =
      parties.length === 0
        ? new Map<string, PartyAgeingSummaryRow>()
        : await loadPartyAgeingSummary(tx, scope.companyId, side, asOf);

    const msmeByParty = new Map<
      string,
      {
        msmeNumber: string | null;
        msmeCategory: "micro" | "small" | "medium" | null;
      }
    >();
    if (side === "creditor" && parties.length > 0) {
      const msmeRows = (await tx.execute<{
        id: string;
        msme_number: string | null;
        msme_category: "micro" | "small" | "medium" | null;
      }>(sql`
        SELECT id, msme_number, msme_category
        FROM account
        WHERE company_id = ${scope.companyId}::uuid
          AND is_party = true
          AND party_type = 'creditor'
          AND (msme_number IS NOT NULL OR msme_category IS NOT NULL)
      `)) as Array<{
        id: string;
        msme_number: string | null;
        msme_category: "micro" | "small" | "medium" | null;
      }>;
      for (const mr of msmeRows) {
        msmeByParty.set(mr.id, {
          msmeNumber: mr.msme_number,
          msmeCategory: mr.msme_category,
        });
      }
    }

    const ageingTotals: Record<AgeingBucket, Decimal> = {
      current: new Decimal(0),
      days_1_30: new Decimal(0),
      days_31_60: new Decimal(0),
      days_61_90: new Decimal(0),
      over_90: new Decimal(0),
    };
    const partyCounts: Record<AgeingBucket, number> = {
      ...EMPTY_AGEING_COUNTS,
    };

    const rows: OutstandingRow[] = parties.map((party) => {
      const due = party.closingSigned.abs();
      const s = summaryByParty.get(party.account.id);
      const buckets: Record<AgeingBucket, Decimal> = {
        current: dec(s?.current_amt),
        days_1_30: dec(s?.days_1_30),
        days_31_60: dec(s?.days_31_60),
        days_61_90: dec(s?.days_61_90),
        over_90: dec(s?.over_90),
      };
      const allocated = dec(s?.allocated);
      const lastEntryDate = s?.last_entry_date ?? null;

      // Money owed that was never raised as a bill (on-account, advances) still
      // has to show, so the unallocated remainder ages as current.
      const remainder = due.minus(allocated);
      if (remainder.gt(0)) buckets.current = buckets.current.plus(remainder);

      for (const key of Object.keys(buckets) as AgeingBucket[]) {
        ageingTotals[key] = ageingTotals[key].plus(buckets[key]);
        if (buckets[key].gt(0)) partyCounts[key] += 1;
      }

      const overdue = due.minus(buckets.current);
      const msme = msmeByParty.get(party.account.id);
      let msme43BhStatus: OutstandingRow["msme43BhStatus"] = null;
      if (msme?.msmeCategory === "micro" || msme?.msmeCategory === "small") {
        const past45OrOverdue =
          overdue.gt(0) ||
          buckets.days_31_60.gt(0) ||
          buckets.days_61_90.gt(0) ||
          buckets.over_90.gt(0);
        msme43BhStatus = past45OrOverdue ? "overdue_43bh" : "within_limit";
      } else if (msme?.msmeCategory === "medium") {
        msme43BhStatus = "exempt_medium";
      }
      return {
        accountId: party.account.id,
        partyName: party.account.name,
        totalDue: money(due),
        overdue: money(overdue.lt(0) ? new Decimal(0) : overdue),
        buckets: {
          current: money(buckets.current),
          days_1_30: money(buckets.days_1_30),
          days_31_60: money(buckets.days_31_60),
          days_61_90: money(buckets.days_61_90),
          over_90: money(buckets.over_90),
        },
        openBillCount: s ? Number(s.open_bill_count) : 0,
        lastEntryDate,
        msmeNumber: msme?.msmeNumber ?? null,
        msmeCategory: msme?.msmeCategory ?? null,
        msme43BhStatus,
      };
    });

    rows.sort((a, b) => dec(b.totalDue).cmp(dec(a.totalDue)));

    const total = rows.reduce(
      (sum, r) => sum.plus(dec(r.totalDue)),
      new Decimal(0),
    );
    const ageing = (Object.keys(ageingTotals) as AgeingBucket[]).map(
      (bucket) => ({
        bucket,
        amount: money(ageingTotals[bucket]),
        partyCount: partyCounts[bucket],
      }),
    );

    return { asOf, rows, ageing, total: money(total) };
  });
}

const EMPTY_AGEING_COUNTS: Record<AgeingBucket, number> = {
  current: 0,
  days_1_30: 0,
  days_31_60: 0,
  days_61_90: 0,
  over_90: 0,
};

/**
 * Read-side queries over posted kernel data. Every method runs inside
 * withTenantTx, so RLS is in force even though the SQL also names company_id.
 */
export function createReportQueries(): ReportQueries {
  return {
    async getTrialBalance(scope, asOf) {
      const to = asOf ?? scope.period.to;
      return inTenant(scope, async (tx) => {
        const totals = await computeTotals(tx, scope.companyId, {
          from: scope.period.from,
          to,
        });

        const rows: TrialBalanceRow[] = [];
        let totalDebit = new Decimal(0);
        let totalCredit = new Decimal(0);

        for (const t of totals) {
          const opening = splitDrCr(t.openingSigned);
          const closing = splitDrCr(t.closingSigned);
          const isTouched =
            !t.openingSigned.isZero() ||
            !t.periodDr.isZero() ||
            !t.periodCr.isZero();
          if (!isTouched) continue;

          totalDebit = totalDebit.plus(dec(closing.dr));
          totalCredit = totalCredit.plus(dec(closing.cr));
          rows.push({
            accountId: t.account.id,
            accountName: t.account.name,
            groupName: t.account.group_name,
            nature: t.account.nature as TrialBalanceRow["nature"],
            openingDr: opening.dr,
            openingCr: opening.cr,
            periodDr: money(t.periodDr),
            periodCr: money(t.periodCr),
            closingDr: closing.dr,
            closingCr: closing.cr,
          });
        }

        return {
          asOf: to,
          rows,
          totalDebit: money(totalDebit),
          totalCredit: money(totalCredit),
          isBalanced: totalDebit.equals(totalCredit),
        };
      });
    },

    async getLedger(scope, accountId) {
      return inTenant(scope, async (tx) => {
        const accounts = await loadAccounts(tx, scope.companyId);
        const account = accounts.find((a) => a.id === accountId);
        if (!account)
          throw new Error(`Account ${accountId} is not in this company`);

        const openingMap = await loadSums(
          tx,
          scope.companyId,
          { to: shiftDay(scope.period.from, -1) },
          accountId,
        );
        const openingSigned = (
          account.opening_balance_type === "Cr"
            ? dec(account.opening_balance).neg()
            : dec(account.opening_balance)
        )
          .plus(openingMap.get(accountId)?.dr ?? 0)
          .minus(openingMap.get(accountId)?.cr ?? 0);

        const lines = await tx.execute<LedgerLineRow>(sql`
          SELECT v.date::text AS date, v.id AS voucher_id, v.voucher_number,
                 v.voucher_type,
                 COALESCE(vl.narration, v.narration) AS narration,
                 vl.debit, vl.credit,
                 (v.reference_id IS NOT NULL) AS is_reversal
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          WHERE v.company_id = ${scope.companyId}
            AND ${glIncludedVoucherSql("v")}
            AND vl.account_id = ${accountId}::uuid
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
          ORDER BY v.date, v.created_at, v.voucher_number`);

        let running = openingSigned;
        let totalDebit = new Decimal(0);
        let totalCredit = new Decimal(0);

        const rows = (lines as LedgerLineRow[]).map((line) => {
          const debit = dec(line.debit);
          const credit = dec(line.credit);
          running = running.plus(debit).minus(credit);
          totalDebit = totalDebit.plus(debit);
          totalCredit = totalCredit.plus(credit);
          const balance = side(running);
          return {
            date: line.date,
            voucherId: line.voucher_id,
            voucherNumber: line.voucher_number,
            voucherType: line.voucher_type,
            narration: line.narration,
            debit: money(debit),
            credit: money(credit),
            balance: balance.amount,
            balanceType: balance.type,
            isReversal: line.is_reversal,
          };
        });

        const closing = side(running);
        const opening = side(openingSigned);
        return {
          accountId,
          accountName: account.name,
          from: scope.period.from,
          to: scope.period.to,
          openingBalance: opening.amount,
          openingBalanceType: opening.type,
          rows,
          totalDebit: money(totalDebit),
          totalCredit: money(totalCredit),
          closingBalance: closing.amount,
          closingBalanceType: closing.type,
        } satisfies LedgerReport;
      });
    },

    async getDayBook(scope) {
      return inTenant(scope, async (tx) => {
        const vouchers = await tx.execute<VoucherRow>(sql`
          SELECT id, voucher_number, voucher_type, date::text AS date, party_name,
                 narration, status, total_amount
          FROM voucher
          WHERE company_id = ${scope.companyId}
            AND ${dayBookIncludedVoucherSql("")}
            AND date BETWEEN ${scope.period.from} AND ${scope.period.to}
          ORDER BY date DESC, created_at DESC`);

        const list = vouchers as VoucherRow[];
        if (list.length === 0) return [];

        const lines = await tx.execute<VoucherLineRow>(sql`
          SELECT vl.voucher_id, vl.account_id, a.name AS account_name, vl.debit, vl.credit
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          WHERE v.company_id = ${scope.companyId}
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
          ORDER BY vl.created_at`);

        const byVoucher = new Map<string, VoucherLineRow[]>();
        for (const line of lines as VoucherLineRow[]) {
          const bucket = byVoucher.get(line.voucher_id) ?? [];
          bucket.push(line);
          byVoucher.set(line.voucher_id, bucket);
        }

        return list.map((voucher): DayBookRow => {
          const voucherLines = byVoucher.get(voucher.id) ?? [];
          const totalDebit = voucherLines.reduce(
            (sum, l) => sum.plus(dec(l.debit)),
            new Decimal(0),
          );
          const totalCredit = voucherLines.reduce(
            (sum, l) => sum.plus(dec(l.credit)),
            new Decimal(0),
          );
          return {
            voucherId: voucher.id,
            voucherNumber: voucher.voucher_number,
            voucherType: voucher.voucher_type,
            date: voucher.date,
            partyName: voucher.party_name,
            narration: voucher.narration,
            status: voucher.status,
            totalDebit: money(totalDebit),
            totalCredit: money(totalCredit),
            lines: voucherLines.map((l) => ({
              accountId: l.account_id,
              accountName: l.account_name,
              debit: money(dec(l.debit)),
              credit: money(dec(l.credit)),
            })),
          };
        });
      });
    },

    async getReceivables(scope, asOf) {
      return outstandingReport(scope, "debtor", asOf ?? scope.period.to);
    },

    async getPayables(scope, asOf) {
      return outstandingReport(scope, "creditor", asOf ?? scope.period.to);
    },

    async getProfitAndLoss(scope) {
      return inTenant(scope, async (tx) => {
        const totals = await computeTotals(tx, scope.companyId, scope.period);
        const income: StatementRow[] = [];
        const expenses: StatementRow[] = [];
        let totalIncome = new Decimal(0);
        let totalExpenses = new Decimal(0);

        for (const t of totals) {
          // Income sits Cr, expense sits Dr; the period movement is what counts.
          const amount =
            t.account.nature === "income"
              ? t.periodCr.minus(t.periodDr)
              : t.account.nature === "expense"
                ? t.periodDr.minus(t.periodCr)
                : null;
          if (amount === null || amount.isZero()) continue;
          const isRoundOffCredit =
            t.account.nature === "expense" &&
            amount.isNegative() &&
            (t.account.reserved_key === "round_off" ||
              /round[\s_-]*off/i.test(t.account.name));
          if (t.account.nature === "income" || isRoundOffCredit) {
            const absAmt = isRoundOffCredit ? amount.abs() : amount;
            income.push({ accountName: t.account.name, amount: money(absAmt) });
            totalIncome = totalIncome.plus(absAmt);
          } else {
            expenses.push({
              accountName: t.account.name,
              amount: money(amount),
            });
            totalExpenses = totalExpenses.plus(amount);
          }
        }

        const net = totalIncome.minus(totalExpenses);
        return {
          from: scope.period.from,
          to: scope.period.to,
          income,
          expenses,
          totalIncome: money(totalIncome),
          totalExpenses: money(totalExpenses),
          netProfit: money(net.abs()),
          netProfitType: net.gte(0) ? "Cr" : "Dr",
        } satisfies ProfitAndLoss;
      });
    },

    async getBalanceSheet(scope, asOf) {
      const to = asOf ?? scope.period.to;
      return inTenant(scope, async (tx) => {
        // Everything since the books began, so the sheet is a true point-in-time.
        const totals = await computeTotals(tx, scope.companyId, {
          from: "0001-01-01",
          to,
        });

        const assets: StatementRow[] = [];
        const liabilities: StatementRow[] = [];
        let totalAssets = new Decimal(0);
        let totalLiabilities = new Decimal(0);
        let profit = new Decimal(0);

        for (const t of totals) {
          const closing = t.closingSigned;
          if (t.account.nature === "asset") {
            if (closing.isZero()) continue;
            assets.push({
              accountName: t.account.name,
              amount: money(closing.abs()),
            });
            totalAssets = totalAssets.plus(closing);
          } else if (
            t.account.nature === "liability" ||
            t.account.nature === "equity"
          ) {
            if (closing.isZero()) continue;
            liabilities.push({
              accountName: t.account.name,
              amount: money(closing.abs()),
            });
            totalLiabilities = totalLiabilities.minus(closing);
          } else if (
            t.account.nature === "income" ||
            t.account.nature === "expense"
          ) {
            // Both P&L natures feed profit as the negative of their signed
            // closing balance: income closes Cr, expenses close Dr.
            profit = profit.minus(closing);
          }
        }

        // Profit for the year belongs to the owner, so it sits on the liabilities
        // side until it is transferred to capital on FY close.
        if (!profit.isZero()) {
          liabilities.push({
            accountName: profit.gte(0)
              ? "Profit for the year"
              : "Loss for the year",
            amount: money(profit.abs()),
          });
          totalLiabilities = totalLiabilities.plus(profit);
        }

        return {
          asOf: to,
          assets,
          liabilities,
          totalAssets: money(totalAssets),
          totalLiabilities: money(totalLiabilities),
          isBalanced: totalAssets.equals(totalLiabilities),
        } satisfies BalanceSheet;
      });
    },

    async getDashboardSummary(scope) {
      // Outstanding opens its own tenant transaction, so resolve it first rather
      // than nesting a second transaction inside the one below.
      const [receivables, payables] = await Promise.all([
        outstandingReport(scope, "debtor", scope.period.to),
        outstandingReport(scope, "creditor", scope.period.to),
      ]);

      return inTenant(scope, async (tx) => {
        const previous =
          scope.period.compareFrom && scope.period.compareTo
            ? { from: scope.period.compareFrom, to: scope.period.compareTo }
            : null;

        const [
          totals,
          previousTotals,
          accounts,
          periodTotals,
          previousPeriodTotals,
        ] = await Promise.all([
          computeTotals(tx, scope.companyId, {
            from: "0001-01-01",
            to: scope.period.to,
          }),
          previous
            ? computeTotals(tx, scope.companyId, {
                from: "0001-01-01",
                to: previous.to,
              })
            : Promise.resolve(null),
          loadAccounts(tx, scope.companyId),
          computeTotals(tx, scope.companyId, scope.period),
          previous
            ? computeTotals(tx, scope.companyId, previous)
            : Promise.resolve(null),
        ]);

        const sumBy = (
          list: AccountTotals[],
          predicate: (t: AccountTotals) => boolean,
          pick: (t: AccountTotals) => Decimal,
        ) =>
          list.reduce(
            (sum, t) => (predicate(t) ? sum.plus(pick(t)) : sum),
            new Decimal(0),
          );

        const isCash = (t: AccountTotals) =>
          CASH_GROUPS.includes(t.account.reserved_key ?? "");

        const cashNow = sumBy(totals, isCash, (t) => t.closingSigned);
        const cashBefore = previousTotals
          ? sumBy(previousTotals, isCash, (t) => t.closingSigned)
          : null;

        const salesNow = sumBy(
          periodTotals,
          (t) => t.account.reserved_key === "sales_accounts",
          (t) => t.periodCr.minus(t.periodDr),
        );
        const salesBefore = previousPeriodTotals
          ? sumBy(
              previousPeriodTotals,
              (t) => t.account.reserved_key === "sales_accounts",
              (t) => t.periodCr.minus(t.periodDr),
            )
          : null;

        const expenseNow = sumBy(
          periodTotals,
          (t) => t.account.nature === "expense",
          (t) => t.periodDr.minus(t.periodCr),
        );
        const expenseBefore = previousPeriodTotals
          ? sumBy(
              previousPeriodTotals,
              (t) => t.account.nature === "expense",
              (t) => t.periodDr.minus(t.periodCr),
            )
          : null;

        const incomeNow = sumBy(
          periodTotals,
          (t) => t.account.nature === "income",
          (t) => t.periodCr.minus(t.periodDr),
        );
        const incomeBefore = previousPeriodTotals
          ? sumBy(
              previousPeriodTotals,
              (t) => t.account.nature === "income",
              (t) => t.periodCr.minus(t.periodDr),
            )
          : null;

        const profitNow = incomeNow.minus(expenseNow);
        const profitBefore =
          incomeBefore !== null && expenseBefore !== null
            ? incomeBefore.minus(expenseBefore)
            : null;

        const kpis: Kpi[] = [
          {
            key: "cash_and_bank",
            label: "Money in bank and cash",
            value: money(cashNow),
            previousValue: cashBefore === null ? null : money(cashBefore),
            changePercent: percentChange(cashNow, cashBefore),
            href: "/reports/cash-bank",
            explainQuestion:
              "How much money do I have in bank and cash right now?",
          },
          {
            key: "receivables",
            label: "Customers owe you",
            value: receivables.total,
            previousValue: null,
            changePercent: null,
            href: "/reports/receivables",
            explainQuestion: "Who owes me money and how late are they?",
          },
          {
            key: "payables",
            label: "You owe suppliers",
            value: payables.total,
            previousValue: null,
            changePercent: null,
            href: "/reports/payables",
            explainQuestion: "Which suppliers do I owe and when is it due?",
          },
          {
            key: "sales",
            label: "Sales this period",
            value: money(salesNow),
            previousValue: salesBefore === null ? null : money(salesBefore),
            changePercent: percentChange(salesNow, salesBefore),
            href: "/reports/sales-register",
            explainQuestion:
              "How were my sales this period compared to before?",
          },
          {
            key: "expenses",
            label: "Expenses this period",
            value: money(expenseNow),
            previousValue: expenseBefore === null ? null : money(expenseBefore),
            changePercent: percentChange(expenseNow, expenseBefore),
            href: "/reports/profit-loss",
            explainQuestion: "Where did my money go this period?",
          },
          {
            key: "profit",
            label: "Profit this period",
            value: money(profitNow),
            previousValue: profitBefore === null ? null : money(profitBefore),
            changePercent: percentChange(profitNow, profitBefore),
            href: "/reports/profit-loss",
            explainQuestion: "Did I make money this period?",
          },
        ];

        const observations = await buildObservations(
          tx,
          scope,
          receivables,
          payables,
          cashNow,
          accounts.length,
        );

        return {
          period: scope.period,
          kpis,
          observations,
        } satisfies DashboardSummary;
      });
    },

    async getSalesTrend(scope) {
      const granularity = trendGranularity(scope.period);
      return inTenant(scope, async (tx) => {
        const bucket =
          granularity === "day"
            ? sql`v.date::text`
            : sql`date_trunc('month', v.date)::date::text`;
        const rows = await tx.execute<BucketRow>(sql`
          SELECT ${bucket} AS bucket,
                 SUM(CASE WHEN g.reserved_key = 'sales_accounts'
                          THEN vl.credit - vl.debit ELSE 0 END) AS sales,
                 SUM(CASE WHEN g.reserved_key = 'purchase_accounts'
                          THEN vl.debit - vl.credit ELSE 0 END) AS purchases
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group g ON g.id = a.account_group_id
          WHERE v.company_id = ${scope.companyId}
            AND ${glIncludedVoucherSql("v")}
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
            AND g.reserved_key IN ('sales_accounts', 'purchase_accounts')
          GROUP BY 1
          ORDER BY 1`);

        return (rows as BucketRow[]).map((row) => ({
          date: row.bucket.slice(0, 10),
          label:
            granularity === "day"
              ? row.bucket.slice(8, 10)
              : monthLabel(row.bucket.slice(0, 7)),
          sales: money(dec(row.sales)),
          purchases: money(dec(row.purchases)),
        })) satisfies TrendPoint[];
      });
    },

    async getTopCustomers(scope, limit = 5) {
      return inTenant(scope, async (tx) => {
        const rows = await tx.execute<PartySumRow>(sql`
          SELECT a.id AS account_id, a.name,
                 SUM(vl.debit - vl.credit) AS revenue
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          WHERE v.company_id = ${scope.companyId}
            AND ${activePostedVoucherSql("v")}
            AND v.voucher_type IN ('sales', 'credit_note', 'debit_note')
            AND a.party_type = 'debtor'
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
          GROUP BY a.id, a.name
          ORDER BY SUM(vl.debit - vl.credit) DESC
          LIMIT ${limit}`);

        const totals = await computeTotals(tx, scope.companyId, {
          from: "0001-01-01",
          to: scope.period.to,
        });
        const outstandingByAccount = new Map(
          totals
            .filter((t) => t.account.party_type === "debtor")
            .map((t) => [
              t.account.id,
              t.closingSigned.gt(0) ? t.closingSigned : new Decimal(0),
            ]),
        );

        return (rows as PartySumRow[]).map((row): TopCustomerRow => ({
          accountId: row.account_id,
          name: row.name,
          revenue: money(dec(row.revenue)),
          outstanding: money(
            outstandingByAccount.get(row.account_id) ?? new Decimal(0),
          ),
          lastEntryDate: null,
        }));
      });
    },

    async getExpenseBreakdown(scope, limit = 6) {
      return inTenant(scope, async (tx) => {
        const totals = await computeTotals(tx, scope.companyId, scope.period);
        const expenses = totals
          .filter((t) => t.account.nature === "expense")
          .map((t) => ({
            accountName: t.account.name,
            groupName: t.account.group_name,
            amount: t.periodDr.minus(t.periodCr),
          }))
          .filter((e) => e.amount.gt(0))
          .sort((a, b) => b.amount.cmp(a.amount))
          .slice(0, limit);

        const total = expenses.reduce(
          (sum, e) => sum.plus(e.amount),
          new Decimal(0),
        );

        return expenses.map((e): ExpenseBreakdownRow => ({
          accountName: e.accountName,
          groupName: e.groupName,
          amount: money(e.amount),
          sharePercent: total.isZero()
            ? ZERO
            : e.amount.div(total).times(100).toFixed(2),
        }));
      });
    },

    async getCashFlow(scope) {
      const granularity = trendGranularity(scope.period);
      return inTenant(scope, async (tx) => {
        const bucket =
          granularity === "day"
            ? sql`v.date::text`
            : sql`date_trunc('month', v.date)::date::text`;
        const rows = await tx.execute<CashRow>(sql`
          SELECT ${bucket} AS bucket,
                 SUM(vl.debit) AS inflow,
                 SUM(vl.credit) AS outflow
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account a ON a.id = vl.account_id
          JOIN account_group g ON g.id = a.account_group_id
          WHERE v.company_id = ${scope.companyId}
            AND ${glIncludedVoucherSql("v")}
            AND g.reserved_key IN ('cash_in_hand', 'bank_accounts')
            AND v.date BETWEEN ${scope.period.from} AND ${scope.period.to}
          GROUP BY 1
          ORDER BY 1`);

        return (rows as CashRow[]).map((row) => {
          const inflow = dec(row.inflow);
          const outflow = dec(row.outflow);
          return {
            label:
              granularity === "day"
                ? row.bucket.slice(0, 10)
                : monthLabel(row.bucket.slice(0, 7)),
            inflow: money(inflow),
            outflow: money(outflow),
            net: money(inflow.minus(outflow)),
          };
        }) satisfies CashFlowPoint[];
      });
    },

    async listOverdueInvoices(scope, limit = 10) {
      const asOf = scope.period.to;
      return inTenant(scope, async (tx) => {
        const rows = await tx.execute<BillRow>(sql`
          SELECT ba.account_id, ba.bill_name, ${BILL_COLUMNS}
          FROM bill_allocation ba
          JOIN voucher v ON v.id = ba.voucher_id
          JOIN account a ON a.id = ba.account_id
          WHERE v.company_id = ${scope.companyId}
            AND ${activePostedVoucherSql("v")}
            AND a.party_type = 'debtor'
            AND v.date <= ${asOf}
          GROUP BY ba.account_id, ba.bill_name
          HAVING ${BILL_STILL_OPEN}
            AND ${BILL_DUE_AT} < ${asOf}
          ORDER BY ${BILL_DUE_AT}
          LIMIT ${limit}`);

        const parties = await loadAccounts(tx, scope.companyId);
        const nameById = new Map(parties.map((p) => [p.id, p.name]));

        return (rows as BillRow[]).map((row): OverdueInvoiceRow => {
          if (!row.voucher_id || !row.voucher_number) {
            throw new Error(
              "An overdue invoice is missing its source voucher.",
            );
          }
          const dueDate = row.due_date ?? row.voucher_date;
          return {
            voucherId: row.voucher_id,
            voucherNumber: row.voucher_number,
            date: row.voucher_date,
            partyName: nameById.get(row.account_id) ?? "Unknown party",
            amount: money(dec(row.billed)),
            received: money(dec(row.settled)),
            outstanding: money(dec(row.outstanding)),
            dueDate,
            daysLate: Math.max(0, daysLate(dueDate, asOf)),
          };
        });
      });
    },

    async listRecentEntries(scope, limit = 10) {
      return inTenant(scope, async (tx) => {
        const rows = await tx.execute<VoucherRow>(sql`
          SELECT id, voucher_number, voucher_type, date::text AS date, party_name,
                 narration, status, total_amount
          FROM voucher
          WHERE company_id = ${scope.companyId}
            AND status IN ('draft', 'posted', 'reversed', 'amended')
          ORDER BY created_at DESC
          LIMIT ${limit}`);

        return (rows as VoucherRow[]).map((row): RecentEntryRow => ({
          voucherId: row.id,
          voucherNumber: row.voucher_number,
          voucherType: row.voucher_type,
          date: row.date,
          partyName: row.party_name,
          amount: money(dec(row.total_amount)),
          status: row.status,
        }));
      });
    },
  };
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function monthLabel(yearMonth: string): string {
  const [year, month] = yearMonth.split("-");
  const index = Number(month) - 1;
  return `${MONTHS[index] ?? month} ${year ?? ""}`.trim();
}

/**
 * Rule-based "Things to look at". No model is involved: every number here comes
 * from a query above, and the copy is a fixed template.
 */
async function buildObservations(
  tx: Tx,
  scope: ReportScope,
  receivables: OutstandingReport,
  payables: OutstandingReport,
  cashNow: Decimal,
  accountCount: number,
): Promise<Observation[]> {
  const observations: Observation[] = [];

  const [draftRow] = (await tx.execute<CountRow>(sql`
    SELECT count(*)::int AS n FROM voucher
    WHERE company_id = ${scope.companyId} AND status = 'draft' AND ${activeVoucherBaseSql("")}`)) as CountRow[];
  const [postedRow] = (await tx.execute<CountRow>(sql`
    SELECT count(*)::int AS n FROM voucher
    WHERE company_id = ${scope.companyId} AND ${activePostedVoucherSql("")}
      AND date BETWEEN ${scope.period.from} AND ${scope.period.to}`)) as CountRow[];

  const drafts = draftRow?.n ?? 0;
  const posted = postedRow?.n ?? 0;

  if (accountCount === 0) {
    observations.push({
      id: "no-accounts",
      severity: "info",
      title: "Set up your books",
      detail:
        "This company has no accounts yet. Add opening balances or import from Tally to get started.",
      href: "/onboarding",
      explainQuestion: null,
    });
    return observations;
  }

  if (posted === 0 && drafts === 0) {
    observations.push({
      id: "no-entries",
      severity: "info",
      title: "Nothing entered in this period",
      detail:
        "Add your first sale or money-in entry and the dashboard will fill in.",
      href: "/vouchers/new",
      explainQuestion: null,
    });
  }

  const lateCount = receivables.rows.filter((r) => dec(r.overdue).gt(0)).length;
  if (lateCount > 0) {
    const lateTotal = receivables.rows.reduce(
      (sum, r) => sum.plus(dec(r.overdue)),
      new Decimal(0),
    );
    observations.push({
      id: "overdue-receivables",
      severity: lateTotal.gt(100000) ? "critical" : "warning",
      title: "Money is late coming in",
      detail: `${lateCount} ${lateCount === 1 ? "customer owes" : "customers owe"} you ${money(lateTotal)} past the due date.`,
      href: "/reports/receivables",
      explainQuestion: "Who is late paying me and by how much?",
    });
  }

  if (cashNow.lt(0)) {
    observations.push({
      id: "negative-cash",
      severity: "critical",
      title: "Bank or cash balance is negative",
      detail: `Your bank and cash accounts add up to ${money(cashNow)}. Check for a missing money-in entry or a wrong amount.`,
      href: "/reports/cash-bank",
      explainQuestion: "Why is my bank and cash balance negative?",
    });
  }

  const supplierLate = payables.rows.filter((r) => dec(r.overdue).gt(0)).length;
  if (supplierLate > 0) {
    const supplierTotal = payables.rows.reduce(
      (sum, r) => sum.plus(dec(r.overdue)),
      new Decimal(0),
    );
    observations.push({
      id: "overdue-payables",
      severity: "warning",
      title: "Supplier payments are due",
      detail: `You are late paying ${supplierLate} ${supplierLate === 1 ? "supplier" : "suppliers"}, ${money(supplierTotal)} in total.`,
      href: "/reports/payables",
      explainQuestion: "Which supplier payments am I late on?",
    });
  }

  if (drafts > 0) {
    observations.push({
      id: "draft-entries",
      severity: "info",
      title: "Draft entries waiting",
      detail: `${drafts} ${drafts === 1 ? "entry is" : "entries are"} still a draft and are not counted in any report.`,
      href: "/vouchers?status=draft",
      explainQuestion: null,
    });
  }

  return observations.slice(0, 5);
}
