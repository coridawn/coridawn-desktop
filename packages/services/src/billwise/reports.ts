import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
} from "@coridawn/contracts/money";
import type { ReportScope } from "@coridawn/contracts";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { and, eq, sql } from "drizzle-orm";
import { getBillWiseSettingsInTx, listOpenBillsInTx } from "./engine";
import {
  decimalToPaise,
  paiseToDecimalString,
  type OpenBillSummary,
} from "./types";

ensureMoneyDecimalConfig();

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

function formatInrPaise(paise: number): string {
  const s = paiseToDecimalString(paise);
  const neg = s.startsWith("-");
  const [intPart = "0", decPart = "00"] = (neg ? s.slice(1) : s).split(".");
  if (intPart.length <= 3) return `${neg ? "-" : ""}${intPart}.${decPart}`;
  const last3 = intPart.slice(-3);
  const head = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${head},${last3}.${decPart}`;
}

type Sql = ReturnType<typeof createSql>;
const { account, billAuditLog, billReference, notificationEvent } = schema;

export interface AgeingBucketsPaise {
  notDuePaise: number;
  days1To30Paise: number;
  days31To60Paise: number;
  days61To90Paise: number;
  over90Paise: number;
  totalOpenPaise: number;
  onAccountPaise: number;
  advancePaise: number;
  netPayableOrReceivablePaise: number;
}

export interface PartyBillWiseAgeingRow {
  ledgerId: string;
  partyName: string;
  partyType: "debtor" | "creditor";
  msmeCategory: string | null;
  creditDays: number | null;
  buckets: AgeingBucketsPaise;
  bills: OpenBillSummary[];
}

export async function getBillWiseOutstandingReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  options: {
    side: "receivables" | "payables";
    asOf?: string;
  },
  customClient?: Sql,
): Promise<{
  asOf: string;
  parties: PartyBillWiseAgeingRow[];
  totals: AgeingBucketsPaise;
}> {
  const client = customClient ?? createSql();
  const asOf = options.asOf ?? new Date().toISOString().slice(0, 10);
  const targetPartyType =
    options.side === "receivables" ? "debtor" : "creditor";

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const partyRows = await tx
      .select({
        id: account.id,
        name: account.name,
        partyType: account.partyType,
        msmeCategory: account.msmeCategory,
        creditPeriodDays: account.creditPeriodDays,
      })
      .from(account)
      .where(
        and(
          eq(account.companyId, scope.companyId),
          eq(account.isParty, true),
          eq(account.partyType, targetPartyType),
        ),
      );

    const parties: PartyBillWiseAgeingRow[] = [];
    const totals: AgeingBucketsPaise = {
      notDuePaise: 0,
      days1To30Paise: 0,
      days31To60Paise: 0,
      days61To90Paise: 0,
      over90Paise: 0,
      totalOpenPaise: 0,
      onAccountPaise: 0,
      advancePaise: 0,
      netPayableOrReceivablePaise: 0,
    };

    for (const p of partyRows) {
      const openRefs = await listOpenBillsInTx(
        tx,
        scope.companyId,
        p.id,
        asOf,
        false,
      );

      const [onAccRow] = await tx.execute<{ on_acc_paise: string | number }>(
        sql`
          SELECT COALESCE(SUM(
            CASE
              WHEN COALESCE(ba.side, 'Cr') = ${targetPartyType === "debtor" ? "Cr" : "Dr"}
              THEN COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
              ELSE -COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
            END
          ), 0) AS on_acc_paise
          FROM bill_allocation ba
          JOIN voucher v ON v.id = ba.voucher_id
          WHERE ba.company_id = ${scope.companyId}::uuid
            AND ba.account_id = ${p.id}::uuid
            AND ba.bill_type = 'on_account'
            AND v.status = 'posted'
            AND NOT v.is_cancelled
            AND v.date <= ${asOf}::date
        `,
      );

      const buckets: AgeingBucketsPaise = {
        notDuePaise: 0,
        days1To30Paise: 0,
        days31To60Paise: 0,
        days61To90Paise: 0,
        over90Paise: 0,
        totalOpenPaise: 0,
        onAccountPaise: toInt(onAccRow?.on_acc_paise),
        advancePaise: 0,
        netPayableOrReceivablePaise: 0,
      };

      const billsOnly: OpenBillSummary[] = [];
      for (const r of openRefs) {
        if (r.kind === "advance") {
          buckets.advancePaise += r.outstandingPaise;
          continue;
        }
        billsOnly.push(r);
        buckets.totalOpenPaise += r.outstandingPaise;
        if (r.daysOverdue <= 0) {
          buckets.notDuePaise += r.outstandingPaise;
        } else if (r.daysOverdue <= 30) {
          buckets.days1To30Paise += r.outstandingPaise;
        } else if (r.daysOverdue <= 60) {
          buckets.days31To60Paise += r.outstandingPaise;
        } else if (r.daysOverdue <= 90) {
          buckets.days61To90Paise += r.outstandingPaise;
        } else {
          buckets.over90Paise += r.outstandingPaise;
        }
      }

      buckets.netPayableOrReceivablePaise =
        buckets.totalOpenPaise - buckets.advancePaise - buckets.onAccountPaise;

      if (
        buckets.totalOpenPaise === 0 &&
        buckets.advancePaise === 0 &&
        buckets.onAccountPaise === 0
      ) {
        continue;
      }

      parties.push({
        ledgerId: p.id,
        partyName: p.name,
        partyType: targetPartyType,
        msmeCategory: p.msmeCategory,
        creditDays: p.creditPeriodDays,
        buckets,
        bills: billsOnly,
      });

      totals.notDuePaise += buckets.notDuePaise;
      totals.days1To30Paise += buckets.days1To30Paise;
      totals.days31To60Paise += buckets.days31To60Paise;
      totals.days61To90Paise += buckets.days61To90Paise;
      totals.over90Paise += buckets.over90Paise;
      totals.totalOpenPaise += buckets.totalOpenPaise;
      totals.advancePaise += buckets.advancePaise;
      totals.onAccountPaise += buckets.onAccountPaise;
      totals.netPayableOrReceivablePaise += buckets.netPayableOrReceivablePaise;
    }

    parties.sort((a, b) => b.buckets.totalOpenPaise - a.buckets.totalOpenPaise);

    return { asOf, parties, totals };
  });
}

export interface PartyStatementLine {
  date: string;
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  narration: string | null;
  debitPaise: number;
  creditPaise: number;
  runningBalancePaise: number;
}

export async function getPartyStatement(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: { ledgerId: string; fromDate: string; toDate: string },
  customClient?: Sql,
): Promise<{
  partyName: string;
  openingBalancePaise: number;
  lines: PartyStatementLine[];
  closingBalancePaise: number;
  openBills: OpenBillSummary[];
}> {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [party] = await tx
      .select({
        id: account.id,
        name: account.name,
        openingBalance: account.openingBalance,
        openingBalanceType: account.openingBalanceType,
      })
      .from(account)
      .where(
        and(
          eq(account.id, input.ledgerId),
          eq(account.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!party) throw new Error("Party ledger not found.");

    const baseOpening = decimalToPaise(party.openingBalance ?? "0");
    let running =
      party.openingBalanceType === "Cr" ? -baseOpening : baseOpening;

    const [priorRow] = await tx.execute<{ net_paise: string | number }>(sql`
      SELECT COALESCE(SUM(ROUND((vl.debit - vl.credit) * 100)::bigint), 0) AS net_paise
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${scope.companyId}::uuid
        AND vl.account_id = ${input.ledgerId}::uuid
        AND v.status = 'posted'
        AND NOT v.is_cancelled
        AND v.date < ${input.fromDate}::date
    `);
    running += toInt(priorRow?.net_paise);
    const openingBalancePaise = running;

    const txRows = await tx.execute<{
      v_date: string;
      voucher_id: string;
      voucher_number: string;
      voucher_type: string;
      narration: string | null;
      debit_paise: string | number;
      credit_paise: string | number;
    }>(sql`
      SELECT
        v.date::text AS v_date,
        v.id::text AS voucher_id,
        v.voucher_number,
        v.voucher_type,
        v.narration,
        ROUND(vl.debit * 100)::bigint AS debit_paise,
        ROUND(vl.credit * 100)::bigint AS credit_paise
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${scope.companyId}::uuid
        AND vl.account_id = ${input.ledgerId}::uuid
        AND v.status = 'posted'
        AND NOT v.is_cancelled
        AND v.date >= ${input.fromDate}::date
        AND v.date <= ${input.toDate}::date
      ORDER BY v.date ASC, v.created_at ASC
    `);

    const lines: PartyStatementLine[] = [];
    for (const r of txRows) {
      const dr = toInt(r.debit_paise);
      const cr = toInt(r.credit_paise);
      running += dr - cr;
      lines.push({
        date: r.v_date,
        voucherId: r.voucher_id,
        voucherNumber: r.voucher_number,
        voucherType: r.voucher_type,
        narration: r.narration,
        debitPaise: dr,
        creditPaise: cr,
        runningBalancePaise: running,
      });
    }

    const openBills = await listOpenBillsInTx(
      tx,
      scope.companyId,
      input.ledgerId,
      input.toDate,
      false,
    );

    return {
      partyName: party.name,
      openingBalancePaise,
      lines,
      closingBalancePaise: running,
      openBills,
    };
  });
}

export interface MsmePaymentDueRow {
  billRefId: string;
  ledgerId: string;
  supplierName: string;
  msmeCategory: string;
  udyamNo: string | null;
  refNo: string;
  refDate: string;
  dueDate: string | null;
  ageDays: number;
  maxAllowedDays: number;
  outstandingPaise: number;
  atRisk43bh: boolean;
}

export async function getMsmePaymentsDueReport(
  scope: Pick<ReportScope, "companyId" | "userId">,
  asOf?: string,
  customClient?: Sql,
): Promise<{
  asOf: string;
  rows: MsmePaymentDueRow[];
  totalAtRiskPaise: number;
}> {
  const client = customClient ?? createSql();
  const asOfIso = asOf ?? new Date().toISOString().slice(0, 10);

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const settings = await getBillWiseSettingsInTx(tx, scope.companyId);
    const suppliers = await tx
      .select({
        id: account.id,
        name: account.name,
        msmeCategory: account.msmeCategory,
        msmeNumber: account.msmeNumber,
      })
      .from(account)
      .where(
        and(
          eq(account.companyId, scope.companyId),
          eq(account.isParty, true),
          eq(account.partyType, "creditor"),
        ),
      );

    const rows: MsmePaymentDueRow[] = [];
    let totalAtRiskPaise = 0;

    for (const s of suppliers) {
      const cat = (s.msmeCategory ?? "").toLowerCase();
      if (cat !== "micro" && cat !== "small") continue;

      const openBills = await listOpenBillsInTx(
        tx,
        scope.companyId,
        s.id,
        asOfIso,
        false,
      );

      for (const b of openBills) {
        if (b.kind === "advance") continue;
        const ageDays = Math.max(
          0,
          parseInt(
            formatFixed(
              D(
                Date.parse(`${asOfIso}T00:00:00Z`) -
                  Date.parse(`${b.refDate}T00:00:00Z`),
              ).div(86_400_000),
              0,
            ),
            10,
          ),
        );
        const maxAllowed =
          b.creditDays && b.creditDays > 0
            ? Math.min(settings.msmeMaxDaysWritten, b.creditDays)
            : settings.msmeMaxDaysNoAgreement;
        const atRisk = ageDays > maxAllowed;
        if (atRisk) totalAtRiskPaise += b.outstandingPaise;

        rows.push({
          billRefId: b.billRefId,
          ledgerId: s.id,
          supplierName: s.name,
          msmeCategory: cat,
          udyamNo: s.msmeNumber,
          refNo: b.refNo,
          refDate: b.refDate,
          dueDate: b.dueDate,
          ageDays,
          maxAllowedDays: maxAllowed,
          outstandingPaise: b.outstandingPaise,
          atRisk43bh: atRisk,
        });
      }
    }

    rows.sort((a, b) => b.ageDays - a.ageDays);
    return { asOf: asOfIso, rows, totalAtRiskPaise };
  });
}

export interface CreditControlResult {
  status: "ok" | "near_limit" | "over_limit" | "overdue";
  mode: "off" | "warn" | "block";
  creditLimitPaise: number;
  currentExposurePaise: number;
  overduePaise: number;
  projectedExposurePaise: number;
  message: string;
}

export async function checkCustomerCreditControl(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: { ledgerId: string; additionalAmountPaise: number; asOf?: string },
  customClient?: Sql,
): Promise<CreditControlResult> {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const settings = await getBillWiseSettingsInTx(tx, scope.companyId);
    const [party] = await tx
      .select({
        id: account.id,
        name: account.name,
        creditLimit: account.creditLimit,
      })
      .from(account)
      .where(
        and(
          eq(account.id, input.ledgerId),
          eq(account.companyId, scope.companyId),
        ),
      )
      .limit(1);

    const creditLimitPaise = decimalToPaise(party?.creditLimit ?? "0");
    const open = await listOpenBillsInTx(
      tx,
      scope.companyId,
      input.ledgerId,
      input.asOf,
      false,
    );

    let currentExposurePaise = 0;
    let overduePaise = 0;
    for (const b of open) {
      if (b.kind === "advance") {
        currentExposurePaise -= b.outstandingPaise;
        continue;
      }
      currentExposurePaise += b.outstandingPaise;
      if (b.daysOverdue > 0) overduePaise += b.outstandingPaise;
    }

    const projected = Math.max(
      0,
      currentExposurePaise + input.additionalAmountPaise,
    );

    let status: CreditControlResult["status"] = "ok";
    let message = "Credit status OK";

    if (creditLimitPaise > 0 && projected > creditLimitPaise) {
      status = "over_limit";
      message = `${party?.name ?? "Customer"} exceeds credit limit (₹${formatInrPaise(projected)} / ₹${formatInrPaise(creditLimitPaise)}).`;
    } else if (overduePaise > 0) {
      status = "overdue";
      message = `${party?.name ?? "Customer"} has ₹${formatInrPaise(overduePaise)} overdue.`;
    } else if (
      creditLimitPaise > 0 &&
      D(projected).gte(D(creditLimitPaise).times("0.8"))
    ) {
      status = "near_limit";
      message = `${party?.name ?? "Customer"} is above 80% of credit limit.`;
    }

    return {
      status,
      mode: settings.creditControlMode,
      creditLimitPaise,
      currentExposurePaise: Math.max(0, currentExposurePaise),
      overduePaise,
      projectedExposurePaise: projected,
      message,
    };
  });
}

export async function sendBillReminderDraft(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: { billRefId: string; channel: "email" | "whatsapp" },
  customClient?: Sql,
): Promise<{ queued: true; refNo: string }> {
  const client = customClient ?? createSql();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [ref] = await tx
      .select()
      .from(billReference)
      .where(
        and(
          eq(billReference.id, input.billRefId),
          eq(billReference.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!ref) throw new Error("Bill reference not found.");

    await tx.insert(notificationEvent).values({
      companyId: scope.companyId,
      eventType: "payment_reminder_queued",
      actorUserId: scope.userId,
      entityType: "bill_reference",
      entityId: ref.id,
      payload: {
        refNo: ref.refNo,
        channel: input.channel,
      },
    });

    await tx.insert(billAuditLog).values({
      companyId: scope.companyId,
      billRefId: ref.id,
      voucherId: ref.sourceVoucherId,
      action: "reminder_sent",
      actorUserId: scope.userId,
      detailsJson: JSON.stringify({ channel: input.channel }),
    });

    return { queued: true, refNo: ref.refNo };
  });
}
