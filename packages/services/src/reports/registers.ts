import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type {
  AgeingBucket,
  IsoDate,
  Money,
  ReportScope,
} from "@indisoftpro/contracts";
import {
  BILL_COLUMNS,
  BILL_DUE_AT,
  BILL_STILL_OPEN,
  bucketFor,
  daysLate,
} from "../report-queries";

const pgClient = createSql();

/** A register page never pulls a whole financial year into Node. */
const ROW_LIMIT = 500;

const dec = (value: string | null | undefined) => new Decimal(value ?? 0);

export type RegisterKind = "sales" | "purchase";
export type CashKind = "cash" | "bank";

export interface RegisterRow {
  voucherId: string;
  voucherNumber: string;
  date: IsoDate;
  partyName: string | null;
  reference: string | null;
  narration: string | null;
  /** A credit note lowers the sales register, so it is signed down. */
  amount: Money;
}

export interface DocumentRegister {
  kind: RegisterKind;
  from: IsoDate;
  to: IsoDate;
  rows: RegisterRow[];
  /** Sum over every row in the period, not only the ones on this page. */
  total: Money;
  entryCount: number;
  truncated: boolean;
}

export interface CashBookRow {
  date: IsoDate;
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  accountName: string;
  partyName: string | null;
  narration: string | null;
  inflow: Money;
  outflow: Money;
  balance: Money;
  balanceType: "Dr" | "Cr";
}

export interface CashBook {
  kind: CashKind;
  from: IsoDate;
  to: IsoDate;
  accountNames: string[];
  rows: CashBookRow[];
  opening: Money;
  openingType: "Dr" | "Cr";
  totalInflow: Money;
  totalOutflow: Money;
  closing: Money;
  closingType: "Dr" | "Cr";
  truncated: boolean;
}

export type OutstandingSide = "debtor" | "creditor";

export interface BillOutstandingRow {
  accountId: string;
  partyName: string;
  billName: string;
  voucherId: string;
  voucherNumber: string;
  billDate: IsoDate;
  dueDate: IsoDate | null;
  billed: Money;
  settled: Money;
  outstanding: Money;
  bucket: AgeingBucket;
  daysLate: number;
}

export interface BillOutstanding {
  asOf: IsoDate;
  side: OutstandingSide;
  rows: BillOutstandingRow[];
  total: Money;
  truncated: boolean;
}

export interface RegisterQueries {
  listDocumentRegister(
    scope: ReportScope,
    kind: RegisterKind,
  ): Promise<DocumentRegister>;
  listCashBook(scope: ReportScope, kind: CashKind): Promise<CashBook>;
  listBillOutstanding(
    scope: ReportScope,
    side: OutstandingSide,
    asOf?: IsoDate,
  ): Promise<BillOutstanding>;
}

/** Sales side is a credit balance, purchase side a debit balance. */
const REGISTER_TYPES: Record<
  RegisterKind,
  { primary: string; returns: string }
> = {
  sales: { primary: "sales", returns: "credit_note" },
  purchase: { primary: "purchase", returns: "debit_note" },
};

const CASH_RESERVED_KEYS: Record<CashKind, string[]> = {
  cash: ["cash_in_hand"],
  bank: ["bank_accounts"],
};

type RegisterSqlRow = {
  voucher_id: string;
  voucher_number: string;
  date: string;
  party_name: string | null;
  reference_no: string | null;
  narration: string | null;
  amount: string | null;
};

type TotalSqlRow = { documents: number | null; amount: string | null };

type SumSqlRow = { account_id: string; dr: string | null; cr: string | null };

type CashSqlRow = {
  date: string;
  voucher_id: string;
  voucher_number: string;
  voucher_type: string;
  account_id: string;
  account_name: string;
  party_name: string | null;
  narration: string | null;
  inflow: string | null;
  outflow: string | null;
};

type OpeningSqlRow = {
  account_id: string;
  name: string;
  opening_balance: string;
  opening_balance_type: "Dr" | "Cr";
  before_dr: string | null;
  before_cr: string | null;
};

type BillSqlRow = {
  account_id: string;
  party_name: string;
  bill_name: string;
  voucher_id: string;
  voucher_number: string;
  voucher_date: string;
  due_date: string | null;
  billed: string | null;
  settled: string | null;
  outstanding: string | null;
};

/**
 * The document's own value: the kernel stores it as the voucher's balanced
 * total, so a register reads it straight off the header and only flips the
 * sign on the return half of the same sale or purchase.
 */
function signedAmount(kind: RegisterKind) {
  const { returns } = REGISTER_TYPES[kind];
  return sql`CASE WHEN v.voucher_type = ${returns} THEN -v.total_amount ELSE v.total_amount END`;
}

export function createRegisterQueries(): RegisterQueries {
  async function listDocumentRegister(
    scope: ReportScope,
    kind: RegisterKind,
  ): Promise<DocumentRegister> {
    const { primary, returns } = REGISTER_TYPES[kind];
    const { from, to } = scope.period;
    const where = sql`
      v.company_id = ${scope.companyId}
      AND v.status = 'posted'
      AND v.date >= ${from} AND v.date <= ${to}
      AND v.voucher_type IN (${primary}, ${returns})`;
    const amount = signedAmount(kind);

    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const rows = await tx.execute<RegisterSqlRow>(sql`
        SELECT v.id AS voucher_id,
               v.voucher_number,
               v.date::text,
               v.party_name,
               v.reference_no,
               v.narration,
               COALESCE(${amount}, 0)::text AS amount
        FROM voucher v
        WHERE ${where}
        ORDER BY v.date, v.voucher_number
        LIMIT ${ROW_LIMIT + 1}
      `);

      const totals = await tx.execute<TotalSqlRow>(sql`
        SELECT COUNT(*)::int AS documents,
               COALESCE(SUM(${amount}), 0)::text AS amount
        FROM voucher v
        WHERE ${where}
      `);

      const fetched = rows as RegisterSqlRow[];
      const summary = (totals as TotalSqlRow[])[0];
      return {
        kind,
        from,
        to,
        rows: fetched.slice(0, ROW_LIMIT).map((row) => ({
          voucherId: row.voucher_id,
          voucherNumber: row.voucher_number,
          date: row.date as IsoDate,
          partyName: row.party_name,
          reference: row.reference_no,
          narration: row.narration,
          amount: dec(row.amount).toFixed(2),
        })),
        total: dec(summary?.amount).toFixed(2),
        entryCount: Number(summary?.documents ?? 0),
        truncated: fetched.length > ROW_LIMIT,
      };
    });
  }

  async function listCashBook(
    scope: ReportScope,
    kind: CashKind,
  ): Promise<CashBook> {
    const { from, to } = scope.period;
    const keys = CASH_RESERVED_KEYS[kind];
    const inCashLedger = sql`g.reserved_key IN (${sql.join(
      keys.map((key) => sql`${key}`),
      sql`, `,
    )})`;

    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      // One row per cash or bank ledger with its balance just before the period,
      // so the book can open where the last period closed.
      const openings = await tx.execute<OpeningSqlRow>(sql`
        SELECT a.id AS account_id,
               a.name,
               a.opening_balance::text,
               a.opening_balance_type,
               COALESCE((SELECT SUM(vl.debit) FROM voucher_line vl
                 JOIN voucher v ON v.id = vl.voucher_id
                 WHERE vl.account_id = a.id AND v.company_id = ${scope.companyId}
                   AND v.status = 'posted' AND v.date < ${from}), 0)::text AS before_dr,
               COALESCE((SELECT SUM(vl.credit) FROM voucher_line vl
                 JOIN voucher v ON v.id = vl.voucher_id
                 WHERE vl.account_id = a.id AND v.company_id = ${scope.companyId}
                   AND v.status = 'posted' AND v.date < ${from}), 0)::text AS before_cr
        FROM account a
        JOIN account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${scope.companyId} AND ${inCashLedger}
        ORDER BY a.name
      `);

      const fetched = (await tx.execute<CashSqlRow>(sql`
        SELECT v.date::text,
               v.id AS voucher_id,
               v.voucher_number,
               v.voucher_type,
               a.id AS account_id,
               a.name AS account_name,
               v.party_name,
               COALESCE(vl.narration, v.narration) AS narration,
               vl.debit::text AS inflow,
               vl.credit::text AS outflow
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id
        JOIN account a ON a.id = vl.account_id
        JOIN account_group g ON g.id = a.account_group_id
        WHERE v.company_id = ${scope.companyId}
          AND a.company_id = ${scope.companyId}
          AND v.status = 'posted'
          AND v.date >= ${from} AND v.date <= ${to}
          AND ${inCashLedger}
        ORDER BY v.date, v.voucher_number, a.name
        LIMIT ${ROW_LIMIT + 1}
      `)) as CashSqlRow[];

      // Movement totals come from the whole period, so a truncated page still
      // reports the same closing balance as the ledger behind it.
      const perAccount = (await tx.execute<SumSqlRow>(sql`
        SELECT vl.account_id,
               COALESCE(SUM(vl.debit), 0)::text AS dr,
               COALESCE(SUM(vl.credit), 0)::text AS cr
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id
        JOIN account a ON a.id = vl.account_id
        JOIN account_group g ON g.id = a.account_group_id
        WHERE v.company_id = ${scope.companyId}
          AND v.status = 'posted'
          AND v.date >= ${from} AND v.date <= ${to}
          AND ${inCashLedger}
        GROUP BY vl.account_id
      `)) as SumSqlRow[];

      const balances = new Map<string, Decimal>();
      let opening = new Decimal(0);
      for (const row of openings as OpeningSqlRow[]) {
        const signed =
          row.opening_balance_type === "Cr"
            ? dec(row.opening_balance).neg()
            : dec(row.opening_balance);
        const before = signed
          .plus(dec(row.before_dr))
          .minus(dec(row.before_cr));
        balances.set(row.account_id, before);
        opening = opening.plus(before);
      }

      let inflow = new Decimal(0);
      let outflow = new Decimal(0);
      for (const row of perAccount) {
        inflow = inflow.plus(dec(row.dr));
        outflow = outflow.plus(dec(row.cr));
      }

      const book: CashBookRow[] = [];
      for (const row of fetched.slice(0, ROW_LIMIT)) {
        const inAmount = dec(row.inflow);
        const outAmount = dec(row.outflow);
        const running = (balances.get(row.account_id) ?? new Decimal(0))
          .plus(inAmount)
          .minus(outAmount);
        balances.set(row.account_id, running);
        book.push({
          date: row.date as IsoDate,
          voucherId: row.voucher_id,
          voucherNumber: row.voucher_number,
          voucherType: row.voucher_type,
          accountName: row.account_name,
          partyName: row.party_name,
          narration: row.narration,
          inflow: inAmount.toFixed(2),
          outflow: outAmount.toFixed(2),
          balance: running.abs().toFixed(2),
          balanceType: running.isNegative() ? "Cr" : "Dr",
        });
      }

      let closing = new Decimal(0);
      for (const balance of balances.values()) closing = closing.plus(balance);

      return {
        kind,
        from,
        to,
        accountNames: (openings as OpeningSqlRow[]).map((row) => row.name),
        rows: book,
        opening: opening.abs().toFixed(2),
        openingType: opening.isNegative() ? "Cr" : "Dr",
        totalInflow: inflow.toFixed(2),
        totalOutflow: outflow.toFixed(2),
        closing: closing.abs().toFixed(2),
        closingType: closing.isNegative() ? "Cr" : "Dr",
        truncated: fetched.length > ROW_LIMIT,
      };
    });
  }

  async function listBillOutstanding(
    scope: ReportScope,
    side: OutstandingSide,
    asOf?: IsoDate,
  ): Promise<BillOutstanding> {
    const date = asOf ?? scope.period.to;
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      // Same bill rule as the outstanding report: new_ref raises, against_ref
      // settles, so this page and the party totals never disagree.
      const fetched = (await tx.execute<BillSqlRow>(sql`
        SELECT ba.account_id, a.name AS party_name, ba.bill_name, ${BILL_COLUMNS}
        FROM bill_allocation ba
        JOIN voucher v ON v.id = ba.voucher_id
        JOIN account a ON a.id = ba.account_id
        WHERE v.company_id = ${scope.companyId}
          AND a.company_id = ${scope.companyId}
          AND v.status = 'posted'
          AND v.date <= ${date}
          AND a.party_type = ${side}
        GROUP BY ba.account_id, a.name, ba.bill_name
        HAVING ${BILL_STILL_OPEN}
        ORDER BY ${BILL_DUE_AT}, a.name
        LIMIT ${ROW_LIMIT + 1}
      `)) as BillSqlRow[];

      let total = new Decimal(0);
      const rows = fetched.slice(0, ROW_LIMIT).map((bill) => {
        const outstanding = dec(bill.outstanding);
        total = total.plus(outstanding);
        const late = daysLate(bill.due_date ?? bill.voucher_date, date);
        return {
          accountId: bill.account_id,
          partyName: bill.party_name,
          billName: bill.bill_name,
          voucherId: bill.voucher_id,
          voucherNumber: bill.voucher_number,
          billDate: bill.voucher_date as IsoDate,
          dueDate: (bill.due_date ?? null) as IsoDate | null,
          billed: dec(bill.billed).toFixed(2),
          settled: dec(bill.settled).toFixed(2),
          outstanding: outstanding.toFixed(2),
          bucket: bucketFor(late),
          daysLate: late,
        };
      });

      return {
        asOf: date,
        side,
        rows,
        total: total.toFixed(2),
        truncated: fetched.length > ROW_LIMIT,
      };
    });
  }

  return { listDocumentRegister, listCashBook, listBillOutstanding };
}
