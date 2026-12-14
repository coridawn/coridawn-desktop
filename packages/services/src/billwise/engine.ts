import type { ReportScope } from "@coridawn/contracts";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
} from "@coridawn/contracts/money";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher, reverseVoucher } from "@coridawn/kernel";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";

type Sql = ReturnType<typeof createSql>;
type DbTx = Parameters<Parameters<typeof withTenantTx>[3]>[0];
import {
  type BalanceSide,
  type BillAllocType,
  type BillWiseSettingsDto,
  type OpenBillSummary,
  type OpenCreditItem,
  type SuggestedBillAllocation,
  decimalToPaise,
  paiseToDecimalString,
  signedPaise,
} from "./types";

const {
  account,
  billAllocation,
  billAuditLog,
  billInstalment,
  billReference,
  billSettings,
  voucherLine,
} = schema;

ensureMoneyDecimalConfig();

function defaultSqlClient(): Sql {
  return createSql();
}

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

function diffDaysUtc(laterIso: string, earlierIso: string): number {
  const t1 = Date.parse(`${laterIso}T00:00:00Z`);
  const t2 = Date.parse(`${earlierIso}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return parseInt(formatFixed(D(t1 - t2).div(86_400_000), 0), 10);
}

export async function getBillWiseSettingsInTx(
  tx: DbTx,
  companyId: string,
): Promise<BillWiseSettingsDto> {
  const [row] = await tx
    .select()
    .from(billSettings)
    .where(eq(billSettings.companyId, companyId))
    .limit(1);
  if (!row) {
    return {
      companyId,
      defaultCreditDays: 30,
      strictMode: false,
      overpaymentRouting: "advance",
      autoAllocateOldestFirst: true,
      writeOffTolerancePaise: 100,
      writeOffAccountId: null,
      creditControlMode: "warn",
      msmeChecksEnabled: true,
      msmeMaxDaysWritten: 45,
      msmeMaxDaysNoAgreement: 15,
      reminderEnabled: false,
      reminderDaysBeforeDue: 3,
    };
  }
  return {
    companyId: row.companyId,
    defaultCreditDays: row.defaultCreditDays,
    strictMode: row.strictMode,
    overpaymentRouting:
      row.overpaymentRouting === "on_account" ? "on_account" : "advance",
    autoAllocateOldestFirst: row.autoAllocateOldestFirst,
    writeOffTolerancePaise: toInt(row.writeOffTolerancePaise),
    writeOffAccountId: row.writeOffAccountId,
    creditControlMode:
      row.creditControlMode === "off" || row.creditControlMode === "block"
        ? row.creditControlMode
        : "warn",
    msmeChecksEnabled: row.msmeChecksEnabled,
    msmeMaxDaysWritten: row.msmeMaxDaysWritten,
    msmeMaxDaysNoAgreement: row.msmeMaxDaysNoAgreement,
    reminderEnabled: row.reminderEnabled,
    reminderDaysBeforeDue: row.reminderDaysBeforeDue,
  };
}

export async function getBillWiseSettings(
  scope: Pick<ReportScope, "companyId" | "userId">,
  customClient?: Sql,
): Promise<BillWiseSettingsDto> {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    getBillWiseSettingsInTx(tx, scope.companyId),
  );
}

export async function updateBillWiseSettings(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: Partial<Omit<BillWiseSettingsDto, "companyId">>,
  customClient?: Sql,
): Promise<BillWiseSettingsDto> {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const existing = await getBillWiseSettingsInTx(tx, scope.companyId);
    const merged: BillWiseSettingsDto = { ...existing, ...input };
    await tx
      .insert(billSettings)
      .values({
        companyId: scope.companyId,
        defaultCreditDays: merged.defaultCreditDays,
        strictMode: merged.strictMode,
        overpaymentRouting: merged.overpaymentRouting,
        autoAllocateOldestFirst: merged.autoAllocateOldestFirst,
        writeOffTolerancePaise: merged.writeOffTolerancePaise,
        writeOffAccountId: merged.writeOffAccountId,
        creditControlMode: merged.creditControlMode,
        msmeChecksEnabled: merged.msmeChecksEnabled,
        msmeMaxDaysWritten: merged.msmeMaxDaysWritten,
        msmeMaxDaysNoAgreement: merged.msmeMaxDaysNoAgreement,
        reminderEnabled: merged.reminderEnabled,
        reminderDaysBeforeDue: merged.reminderDaysBeforeDue,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: billSettings.companyId,
        set: {
          defaultCreditDays: merged.defaultCreditDays,
          strictMode: merged.strictMode,
          overpaymentRouting: merged.overpaymentRouting,
          autoAllocateOldestFirst: merged.autoAllocateOldestFirst,
          writeOffTolerancePaise: merged.writeOffTolerancePaise,
          writeOffAccountId: merged.writeOffAccountId,
          creditControlMode: merged.creditControlMode,
          msmeChecksEnabled: merged.msmeChecksEnabled,
          msmeMaxDaysWritten: merged.msmeMaxDaysWritten,
          msmeMaxDaysNoAgreement: merged.msmeMaxDaysNoAgreement,
          reminderEnabled: merged.reminderEnabled,
          reminderDaysBeforeDue: merged.reminderDaysBeforeDue,
          updatedAt: new Date(),
        },
      });
    return merged;
  });
}

export async function listOpenBillsInTx(
  tx: DbTx,
  companyId: string,
  ledgerId: string,
  asOf?: string,
  includeClosed = false,
): Promise<OpenBillSummary[]> {
  const asOfIso = asOf ?? new Date().toISOString().slice(0, 10);
  const rows = await tx.execute<{
    id: string;
    ledger_id: string;
    ref_no: string;
    ref_date: string;
    due_date: string | null;
    credit_days: number | null;
    natural_side: string;
    kind: string;
    original_amount_paise: string | number;
    status: string;
    source_voucher_id: string | null;
    settled_paise: string | number;
  }>(sql`
    SELECT
      br.id::text AS id,
      br.ledger_id::text AS ledger_id,
      br.ref_no,
      br.ref_date::text AS ref_date,
      br.due_date::text AS due_date,
      br.credit_days,
      br.natural_side,
      br.kind,
      br.original_amount_paise,
      br.status,
      br.source_voucher_id::text AS source_voucher_id,
      COALESCE(SUM(
        CASE
          WHEN ba.bill_type = 'against_ref'
            AND v.status = 'posted'
            AND NOT v.is_cancelled
            AND (${asOf ?? null}::date IS NULL OR v.date <= ${asOf ?? null}::date)
          THEN
            CASE
              WHEN COALESCE(ba.side, CASE WHEN br.natural_side = 'Dr' THEN 'Cr' ELSE 'Dr' END) = br.natural_side
              THEN -COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
              ELSE COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
            END
          ELSE 0
        END
      ), 0) AS settled_paise
    FROM bill_references br
    LEFT JOIN bill_allocation ba ON ba.bill_ref_id = br.id
    LEFT JOIN voucher v ON v.id = ba.voucher_id
    WHERE br.company_id = ${companyId}::uuid
      AND br.ledger_id = ${ledgerId}::uuid
      AND br.status <> 'cancelled'
      AND (${asOf ?? null}::date IS NULL OR br.ref_date <= ${asOf ?? null}::date)
    GROUP BY br.id
    ORDER BY COALESCE(br.due_date, br.ref_date) ASC, br.ref_date ASC, br.ref_no ASC
  `);

  const result: OpenBillSummary[] = [];
  for (const r of rows) {
    const orig = toInt(r.original_amount_paise);
    const settled = toInt(r.settled_paise);
    const outstanding = Math.max(0, orig - settled);
    if (!includeClosed && outstanding <= 0) continue;
    const due = r.due_date ?? r.ref_date;
    const daysOverdue =
      outstanding > 0 ? Math.max(0, diffDaysUtc(asOfIso, due)) : 0;
    result.push({
      billRefId: r.id,
      ledgerId: r.ledger_id,
      refNo: r.ref_no,
      refDate: r.ref_date,
      dueDate: r.due_date,
      creditDays: r.credit_days,
      naturalSide: r.natural_side === "Cr" ? "Cr" : "Dr",
      kind: r.kind === "opening" || r.kind === "advance" ? r.kind : "new",
      originalAmountPaise: orig,
      settledAmountPaise: settled,
      outstandingPaise: outstanding,
      daysOverdue,
      status: outstanding <= 0 ? "closed" : "open",
      sourceVoucherId: r.source_voucher_id,
    });
  }
  return result;
}

export async function listOpenBills(
  scope: Pick<ReportScope, "companyId" | "userId">,
  ledgerId: string,
  asOf?: string,
  includeClosed = false,
  customClient?: Sql,
): Promise<OpenBillSummary[]> {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    listOpenBillsInTx(tx, scope.companyId, ledgerId, asOf, includeClosed),
  );
}

export async function listOpenCredits(
  scope: Pick<ReportScope, "companyId" | "userId">,
  ledgerId: string,
  customClient?: Sql,
): Promise<OpenCreditItem[]> {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const allRefs = await listOpenBillsInTx(tx, scope.companyId, ledgerId);
    const items: OpenCreditItem[] = [];
    for (const r of allRefs) {
      if (r.kind === "advance") {
        items.push({
          id: r.billRefId,
          kind: "advance",
          refNo: r.refNo,
          date: r.refDate,
          side: r.naturalSide,
          availablePaise: r.outstandingPaise,
          voucherId: r.sourceVoucherId,
          billRefId: r.billRefId,
        });
      }
    }

    const onAccRows = await tx.execute<{
      id: string;
      voucher_id: string;
      bill_name: string;
      v_date: string;
      side: string;
      amount_paise: string | number;
    }>(sql`
      SELECT
        ba.id::text AS id,
        ba.voucher_id::text AS voucher_id,
        ba.bill_name,
        v.date::text AS v_date,
        COALESCE(ba.side, 'Cr') AS side,
        COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint) AS amount_paise
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.company_id = ${scope.companyId}::uuid
        AND ba.account_id = ${ledgerId}::uuid
        AND ba.bill_type = 'on_account'
        AND v.status = 'posted'
        AND NOT v.is_cancelled
      ORDER BY v.date ASC, ba.created_at ASC
    `);

    for (const r of onAccRows) {
      const amt = toInt(r.amount_paise);
      if (amt <= 0) continue;
      items.push({
        id: r.id,
        kind: "on_account",
        refNo: r.bill_name || "On Account",
        date: r.v_date,
        side: r.side === "Dr" ? "Dr" : "Cr",
        availablePaise: amt,
        voucherId: r.voucher_id,
        billRefId: null,
      });
    }
    return items;
  });
}

/**
 * Deterministic allocation suggestion engine (Phase 4.1):
 * 1) Exact refNo match in narration / UTR / orderRef
 * 2) Exact single-bill amount match
 * 3) Oldest-due-first (FIFO) partial/full settlement
 */
export function suggestAllocationsFromBills(
  openBills: OpenBillSummary[],
  amountPaise: number,
  hints?: { narration?: string; utr?: string; orderRef?: string },
): SuggestedBillAllocation[] {
  if (amountPaise <= 0 || openBills.length === 0) return [];
  const billsOnly = openBills.filter((b) => b.kind !== "advance");
  if (billsOnly.length === 0) return [];

  const textHint =
    `${hints?.narration ?? ""} ${hints?.utr ?? ""} ${hints?.orderRef ?? ""}`
      .trim()
      .toLowerCase();

  const out: SuggestedBillAllocation[] = [];
  let remaining = amountPaise;
  const usedIds = new Set<string>();

  // 1. Ref number mentioned in narration/UTR
  if (textHint) {
    for (const b of billsOnly) {
      if (remaining <= 0) break;
      if (b.refNo && textHint.includes(b.refNo.toLowerCase())) {
        const take = Math.min(remaining, b.outstandingPaise);
        if (take > 0) {
          out.push({
            billRefId: b.billRefId,
            refNo: b.refNo,
            amountPaise: take,
            reason: `Matches reference ${b.refNo} in narration/UTR`,
            confidence: "high",
          });
          usedIds.add(b.billRefId);
          remaining -= take;
        }
      }
    }
  }

  // 2. Exact outstanding match
  if (remaining > 0) {
    const exact = billsOnly.find(
      (b) => !usedIds.has(b.billRefId) && b.outstandingPaise === remaining,
    );
    if (exact) {
      out.push({
        billRefId: exact.billRefId,
        refNo: exact.refNo,
        amountPaise: remaining,
        reason: `Exact match for ${exact.refNo} (₹${paiseToDecimalString(exact.outstandingPaise)})`,
        confidence: "high",
      });
      usedIds.add(exact.billRefId);
      remaining = 0;
    }
  }

  // 3. Oldest-due-first FIFO
  for (const b of billsOnly) {
    if (remaining <= 0) break;
    if (usedIds.has(b.billRefId)) continue;
    const take = Math.min(remaining, b.outstandingPaise);
    if (take > 0) {
      out.push({
        billRefId: b.billRefId,
        refNo: b.refNo,
        amountPaise: take,
        reason:
          take === b.outstandingPaise
            ? `Oldest due (${b.dueDate ?? b.refDate}) — settles in full`
            : `Oldest due (${b.dueDate ?? b.refDate}) — partial settlement`,
        confidence: "medium",
      });
      usedIds.add(b.billRefId);
      remaining -= take;
    }
  }

  return out;
}

export async function suggestAllocations(
  scope: Pick<ReportScope, "companyId" | "userId">,
  ledgerId: string,
  amountPaise: number,
  hints?: { narration?: string; utr?: string; orderRef?: string },
  customClient?: Sql,
): Promise<{
  suggestions: SuggestedBillAllocation[];
  unallocatedPaise: number;
}> {
  const open = await listOpenBills(
    scope,
    ledgerId,
    undefined,
    false,
    customClient,
  );
  const suggestions = suggestAllocationsFromBills(open, amountPaise, hints);
  const allocated = suggestions.reduce((s, x) => s + x.amountPaise, 0);
  return {
    suggestions,
    unallocatedPaise: Math.max(0, amountPaise - allocated),
  };
}

export interface AllocateLineInput {
  voucherId: string;
  voucherLineId: string;
  ledgerId: string;
  lineSide: BalanceSide;
  lineAmountPaise: number;
  allocDate: string;
  actorUserId: string;
  allocations: Array<{
    billRefId?: string | null;
    billName: string;
    allocType: BillAllocType;
    amountPaise: number;
    dueDate?: string | null;
    creditDays?: number | null;
    instalments?: Array<{ dueDate: string; amountPaise: number }>;
  }>;
}

/**
 * Core transactional bill-wise engine entry point:
 * - Verifies ledger has billWiseEnabled = true
 * - Verifies Σ allocations == lineAmountPaise exactly
 * - Locks target bill_references in sorted ID order (`FOR UPDATE`) to prevent double-settlement
 * - Routes overpayment beyond bill outstanding to Advance or On Account per company bill_settings
 * - Updates bill_references status ('open' | 'closed') and appends bill_audit_log
 */
export async function allocateOnPostInTx(
  tx: DbTx,
  companyId: string,
  input: AllocateLineInput,
): Promise<void> {
  const [ledgerRow] = await tx
    .select({
      id: account.id,
      billWiseEnabled: account.billWiseEnabled,
    })
    .from(account)
    .where(
      and(eq(account.id, input.ledgerId), eq(account.companyId, companyId)),
    )
    .limit(1);

  if (!ledgerRow) {
    throw new Error("Party/ledger not found for bill allocation.");
  }
  if (!ledgerRow.billWiseEnabled) {
    if (input.allocations.length > 0) {
      throw new Error(
        "Bill-wise tracking is disabled for this ledger. Enable it in ledger settings before allocating bills.",
      );
    }
    return;
  }

  const settings = await getBillWiseSettingsInTx(tx, companyId);
  if (input.allocations.length === 0) {
    if (settings.strictMode && input.lineAmountPaise > 0) {
      throw new Error(
        "Strict bill-wise mode is enabled: select at least one bill, Advance, or On Account.",
      );
    }
    return;
  }

  const sumPaise = input.allocations.reduce((s, a) => s + a.amountPaise, 0);
  if (sumPaise !== input.lineAmountPaise) {
    throw new Error(
      `Bill allocation total (₹${paiseToDecimalString(sumPaise)}) must equal line amount (₹${paiseToDecimalString(input.lineAmountPaise)}).`,
    );
  }

  // Lock all referenced bill_references in deterministic sorted ID order
  const targetIds = Array.from(
    new Set(
      input.allocations
        .map((a) => a.billRefId)
        .filter((id): id is string => Boolean(id)),
    ),
  ).sort();

  const lockedRefs = new Map<
    string,
    {
      id: string;
      ledgerId: string;
      refNo: string;
      naturalSide: BalanceSide;
      originalAmountPaise: number;
      status: string;
    }
  >();

  if (targetIds.length > 0) {
    const lockedRows = await tx.execute<{
      id: string;
      ledger_id: string;
      ref_no: string;
      natural_side: string;
      original_amount_paise: string | number;
      status: string;
    }>(sql`
      SELECT id::text AS id, ledger_id::text AS ledger_id, ref_no, natural_side, original_amount_paise, status
      FROM bill_references
      WHERE company_id = ${companyId}::uuid
        AND id IN (${sql.join(
          targetIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
      ORDER BY id ASC
      FOR UPDATE
    `);

    for (const r of lockedRows) {
      if (r.ledger_id !== input.ledgerId) {
        throw new Error(
          `Bill ${r.ref_no} belongs to a different party/ledger.`,
        );
      }
      if (r.status === "cancelled") {
        throw new Error(`Cannot allocate to cancelled bill ${r.ref_no}.`);
      }
      lockedRefs.set(r.id, {
        id: r.id,
        ledgerId: r.ledger_id,
        refNo: r.ref_no,
        naturalSide: r.natural_side === "Cr" ? "Cr" : "Dr",
        originalAmountPaise: toInt(r.original_amount_paise),
        status: r.status,
      });
    }

    for (const tid of targetIds) {
      if (!lockedRefs.has(tid)) {
        throw new Error(
          "Referenced bill was not found or belongs to another company.",
        );
      }
    }
  }

  // Clear any prior draft allocations on this voucher line before writing fresh
  await tx
    .delete(billAllocation)
    .where(eq(billAllocation.voucherLineId, input.voucherLineId));

  for (const alloc of input.allocations) {
    if (alloc.amountPaise <= 0) continue;

    if (alloc.allocType === "new_ref" || alloc.allocType === "advance") {
      const kind = alloc.allocType === "advance" ? "advance" : "new";
      const [createdRef] = await tx
        .insert(billReference)
        .values({
          companyId,
          ledgerId: input.ledgerId,
          refNo: alloc.billName,
          refDate: input.allocDate,
          dueDate: alloc.dueDate ?? null,
          creditDays: alloc.creditDays ?? null,
          naturalSide: input.lineSide,
          originalAmountPaise: alloc.amountPaise,
          kind,
          sourceVoucherId: input.voucherId,
          sourceVoucherLineId: input.voucherLineId,
          status: "open",
        })
        .returning({ id: billReference.id });

      if (alloc.instalments && alloc.instalments.length > 0 && createdRef) {
        const instSum = alloc.instalments.reduce(
          (s, i) => s + i.amountPaise,
          0,
        );
        if (instSum !== alloc.amountPaise) {
          throw new Error(
            "Bill instalment schedule total must equal the bill amount.",
          );
        }
        await tx.insert(billInstalment).values(
          alloc.instalments.map((inst, idx) => ({
            companyId,
            billRefId: createdRef.id,
            instalmentNo: idx + 1,
            dueDate: inst.dueDate,
            amountPaise: inst.amountPaise,
          })),
        );
      }

      await tx.insert(billAllocation).values({
        companyId,
        voucherId: input.voucherId,
        voucherLineId: input.voucherLineId,
        accountId: input.ledgerId,
        billRefId: createdRef?.id ?? null,
        billName: alloc.billName,
        billType: alloc.allocType,
        amount: paiseToDecimalString(alloc.amountPaise),
        amountPaise: alloc.amountPaise,
        side: input.lineSide,
        allocDate: input.allocDate,
        dueDate: alloc.dueDate ?? null,
        creditPeriodDays: alloc.creditDays ?? null,
        createdBy: input.actorUserId,
      });

      if (createdRef) {
        await tx.insert(billAuditLog).values({
          companyId,
          billRefId: createdRef.id,
          voucherId: input.voucherId,
          action: "created",
          actorUserId: input.actorUserId,
          detailsJson: JSON.stringify({
            refNo: alloc.billName,
            kind,
            amountPaise: alloc.amountPaise,
          }),
        });
      }
      continue;
    }

    if (alloc.allocType === "on_account") {
      await tx.insert(billAllocation).values({
        companyId,
        voucherId: input.voucherId,
        voucherLineId: input.voucherLineId,
        accountId: input.ledgerId,
        billRefId: null,
        billName: alloc.billName || "On Account",
        billType: "on_account",
        amount: paiseToDecimalString(alloc.amountPaise),
        amountPaise: alloc.amountPaise,
        side: input.lineSide,
        allocDate: input.allocDate,
        createdBy: input.actorUserId,
      });
      continue;
    }

    // against_ref: check current outstanding under lock
    let ref = alloc.billRefId ? lockedRefs.get(alloc.billRefId) : undefined;
    if (!ref && alloc.billName) {
      const [byName] = await tx
        .select({
          id: billReference.id,
          ledgerId: billReference.ledgerId,
          refNo: billReference.refNo,
          naturalSide: billReference.naturalSide,
          originalAmountPaise: billReference.originalAmountPaise,
          status: billReference.status,
        })
        .from(billReference)
        .where(
          and(
            eq(billReference.companyId, companyId),
            eq(billReference.ledgerId, input.ledgerId),
            eq(billReference.refNo, alloc.billName),
            ne(billReference.status, "cancelled"),
          ),
        )
        .limit(1);
      if (byName) {
        ref = {
          id: byName.id,
          ledgerId: byName.ledgerId,
          refNo: byName.refNo,
          naturalSide: byName.naturalSide === "Cr" ? "Cr" : "Dr",
          originalAmountPaise: toInt(byName.originalAmountPaise),
          status: byName.status,
        };
      }
    }

    if (!ref) {
      throw new Error(`Bill reference "${alloc.billName}" not found.`);
    }

    // Compute current settled excluding this voucher
    const [settledRow] = await tx.execute<{ settled: string | number }>(sql`
      SELECT COALESCE(SUM(
        CASE
          WHEN ba.bill_type = 'against_ref'
            AND v.status = 'posted'
            AND NOT v.is_cancelled
            AND v.id <> ${input.voucherId}::uuid
          THEN
            CASE
              WHEN COALESCE(ba.side, ${input.lineSide}) = ${ref.naturalSide}
              THEN -COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
              ELSE COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
            END
          ELSE 0
        END
      ), 0) AS settled
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.bill_ref_id = ${ref.id}::uuid
    `);

    const currentOutstanding = Math.max(
      0,
      ref.originalAmountPaise - toInt(settledRow?.settled),
    );
    const isSameSideAdjustment = input.lineSide === ref.naturalSide;

    if (!isSameSideAdjustment && alloc.amountPaise > currentOutstanding) {
      // Check if concurrency caused outstanding to shrink below what was requested
      if (currentOutstanding === 0) {
        throw new Error(
          `This bill changed while you were working — refresh (${ref.refNo} is now fully settled).`,
        );
      }
      // Route overpayment remainder to Advance or On Account per company setting
      const settleNow = currentOutstanding;
      const overflow = alloc.amountPaise - settleNow;

      if (settleNow > 0) {
        await tx.insert(billAllocation).values({
          companyId,
          voucherId: input.voucherId,
          voucherLineId: input.voucherLineId,
          accountId: input.ledgerId,
          billRefId: ref.id,
          billName: ref.refNo,
          billType: "against_ref",
          amount: paiseToDecimalString(settleNow),
          amountPaise: settleNow,
          side: input.lineSide,
          allocDate: input.allocDate,
          createdBy: input.actorUserId,
        });

        await tx
          .update(billReference)
          .set({ status: "closed", updatedAt: new Date() })
          .where(eq(billReference.id, ref.id));
      }

      if (settings.overpaymentRouting === "advance") {
        const advName = `ADV-${ref.refNo}`;
        const [existingAdv] = await tx
          .select({ id: billReference.id })
          .from(billReference)
          .where(
            and(
              eq(billReference.companyId, companyId),
              eq(billReference.ledgerId, input.ledgerId),
              eq(billReference.refNo, advName),
              ne(billReference.status, "cancelled"),
            ),
          )
          .limit(1);

        let advRefId = existingAdv?.id;
        if (advRefId) {
          await tx
            .update(billReference)
            .set({
              originalAmountPaise: sql`${billReference.originalAmountPaise} + ${overflow}`,
              status: "open",
              updatedAt: new Date(),
            })
            .where(eq(billReference.id, advRefId));
        } else {
          const [inserted] = await tx
            .insert(billReference)
            .values({
              companyId,
              ledgerId: input.ledgerId,
              refNo: advName,
              refDate: input.allocDate,
              naturalSide: input.lineSide,
              originalAmountPaise: overflow,
              kind: "advance",
              sourceVoucherId: input.voucherId,
              sourceVoucherLineId: input.voucherLineId,
              status: "open",
            })
            .returning({ id: billReference.id });
          advRefId = inserted?.id;
        }

        await tx.insert(billAllocation).values({
          companyId,
          voucherId: input.voucherId,
          voucherLineId: input.voucherLineId,
          accountId: input.ledgerId,
          billRefId: advRefId ?? null,
          billName: advName,
          billType: "advance",
          amount: paiseToDecimalString(overflow),
          amountPaise: overflow,
          side: input.lineSide,
          allocDate: input.allocDate,
          createdBy: input.actorUserId,
        });
      } else {
        await tx.insert(billAllocation).values({
          companyId,
          voucherId: input.voucherId,
          voucherLineId: input.voucherLineId,
          accountId: input.ledgerId,
          billRefId: null,
          billName: "On Account",
          billType: "on_account",
          amount: paiseToDecimalString(overflow),
          amountPaise: overflow,
          side: input.lineSide,
          allocDate: input.allocDate,
          createdBy: input.actorUserId,
        });
      }
      continue;
    }

    await tx.insert(billAllocation).values({
      companyId,
      voucherId: input.voucherId,
      voucherLineId: input.voucherLineId,
      accountId: input.ledgerId,
      billRefId: ref.id,
      billName: ref.refNo,
      billType: "against_ref",
      amount: paiseToDecimalString(alloc.amountPaise),
      amountPaise: alloc.amountPaise,
      side: input.lineSide,
      allocDate: input.allocDate,
      createdBy: input.actorUserId,
    });

    const newOutstanding = isSameSideAdjustment
      ? currentOutstanding + alloc.amountPaise
      : currentOutstanding - alloc.amountPaise;

    await tx
      .update(billReference)
      .set({
        status: newOutstanding <= 0 ? "closed" : "open",
        updatedAt: new Date(),
      })
      .where(eq(billReference.id, ref.id));

    await tx.insert(billAuditLog).values({
      companyId,
      billRefId: ref.id,
      voucherId: input.voucherId,
      action: newOutstanding <= 0 ? "settled" : "allocated",
      actorUserId: input.actorUserId,
      detailsJson: JSON.stringify({
        refNo: ref.refNo,
        amountPaise: alloc.amountPaise,
        remainingPaise: Math.max(0, newOutstanding),
      }),
    });
  }
}

/**
 * Reopens bills settled by a reversed/cancelled voucher and cancels any
 * bill_references created by that voucher.
 */
export async function reverseBillAllocationsInTx(
  tx: DbTx,
  companyId: string,
  voucherId: string,
  actorUserId: string,
): Promise<void> {
  const [origVoucherRow] = await tx.execute<{
    id: string;
    voucher_number: string;
    voucher_type: string;
  }>(sql`
    SELECT id::text, voucher_number, voucher_type
    FROM voucher
    WHERE company_id = ${companyId}::uuid
      AND id = ${voucherId}::uuid
    FOR UPDATE
  `);

  const activeOrigRefs = await tx.execute<{ id: string }>(sql`
    SELECT id::text
    FROM bill_references
    WHERE company_id = ${companyId}::uuid
      AND source_voucher_id = ${voucherId}::uuid
      AND status <> 'cancelled'
    FOR UPDATE
  `);

  if (activeOrigRefs.length > 0) {
    const refIdSet = new Set(activeOrigRefs.map((r) => r.id));
    const rawSettlingVouchers = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      voucher_type: string;
      narration: string | null;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        v.voucher_number,
        v.voucher_type,
        v.narration
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.company_id = ${companyId}::uuid
        AND ba.bill_type = 'against_ref'
        AND ba.bill_ref_id IN (${sql.join(
          activeOrigRefs.map((r) => sql`${r.id}::uuid`),
          sql`, `,
        )})
        AND ba.voucher_id <> ${voucherId}::uuid
        AND v.status = 'posted'
        AND NOT v.is_cancelled
      ORDER BY v.id ASC
      FOR UPDATE OF v
    `);
    const seenSettlerIds = new Set<string>();
    const settlingVouchers = rawSettlingVouchers.filter((sv) => {
      if (seenSettlerIds.has(sv.voucher_id)) return false;
      seenSettlerIds.add(sv.voucher_id);
      return true;
    });

    if (settlingVouchers.length > 0) {
      const origNum = origVoucherRow?.voucher_number ?? voucherId;
      const autoSettlePrefixes = [
        `Payment received for ${origNum}`,
        `Payment paid for ${origNum}`,
      ];
      const blockingNumbers: string[] = [];
      const autoSettleIds: string[] = [];

      for (const sv of settlingVouchers) {
        const matchesAutoNarration =
          (sv.voucher_type === "receipt" || sv.voucher_type === "payment") &&
          Boolean(sv.narration && autoSettlePrefixes.includes(sv.narration));

        let touchesOnlyThisVoucher = false;
        if (matchesAutoNarration) {
          const allTargets = await tx.execute<{
            bill_ref_id: string | null;
          }>(sql`
            SELECT bill_ref_id::text
            FROM bill_allocation
            WHERE company_id = ${companyId}::uuid
              AND voucher_id = ${sv.voucher_id}::uuid
              AND bill_type = 'against_ref'
          `);
          touchesOnlyThisVoucher =
            allTargets.length > 0 &&
            allTargets.every(
              (t) => t.bill_ref_id && refIdSet.has(t.bill_ref_id),
            );
        }

        if (matchesAutoNarration && touchesOnlyThisVoucher) {
          autoSettleIds.push(sv.voucher_id);
        } else {
          blockingNumbers.push(sv.voucher_number);
        }
      }

      if (blockingNumbers.length > 0) {
        throw new Error(
          `Cannot reverse voucher ${origNum}: it has active settlement(s) from ${blockingNumbers.join(", ")}. Reverse those settlement voucher(s) first.`,
        );
      }

      // Auto-reverse linked cash/bank auto-settlement receipt/payment (paid_full flow) cleanly
      for (const settleVoucherId of autoSettleIds) {
        await tx.execute(sql`
          WITH released_rows AS (
            UPDATE bank_statement_row
            SET status = 'unmatched', voucher_id = NULL
            WHERE company_id = ${companyId}::uuid
              AND voucher_id = ${settleVoucherId}::uuid
              AND status = 'matched'
            RETURNING id
          )
          UPDATE bank_match
          SET state = 'reversed'
          WHERE company_id = ${companyId}::uuid
            AND state = 'confirmed'
            AND row_id IN (SELECT id FROM released_rows)
        `);
        await reverseVoucher(
          tx,
          companyId,
          actorUserId,
          settleVoucherId,
          `Auto-reversal of linked settlement for ${origNum}`,
        );
        await reverseBillAllocationsInTx(
          tx,
          companyId,
          settleVoucherId,
          actorUserId,
        );
      }
    }
  }

  // 1. Mark bill_references originated by this voucher as cancelled
  const createdRefs = await tx
    .update(billReference)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(
      and(
        eq(billReference.companyId, companyId),
        eq(billReference.sourceVoucherId, voucherId),
        ne(billReference.status, "cancelled"),
      ),
    )
    .returning({ id: billReference.id });

  for (const cr of createdRefs) {
    await tx.insert(billAuditLog).values({
      companyId,
      billRefId: cr.id,
      voucherId,
      action: "reversed",
      actorUserId,
      detailsJson: JSON.stringify({ reason: "Source voucher reversed" }),
    });
  }

  // 2. Recompute open/closed status for any bills targeted by against_ref allocations of this voucher
  const affectedRows = await tx
    .select({ billRefId: billAllocation.billRefId })
    .from(billAllocation)
    .where(
      and(
        eq(billAllocation.companyId, companyId),
        eq(billAllocation.voucherId, voucherId),
        eq(billAllocation.billType, "against_ref"),
      ),
    );

  const affectedIds = Array.from(
    new Set(
      affectedRows
        .map((r: { billRefId: string | null }) => r.billRefId)
        .filter((id: string | null): id is string => Boolean(id)),
    ),
  );

  if (affectedIds.length === 0) return;

  for (const billRefId of affectedIds) {
    const [ref] = await tx
      .select()
      .from(billReference)
      .where(eq(billReference.id, billRefId))
      .limit(1);
    if (!ref || ref.status === "cancelled") continue;

    const [settledRow] = await tx.execute<{ settled: string | number }>(sql`
      SELECT COALESCE(SUM(
        CASE
          WHEN ba.bill_type = 'against_ref'
            AND v.status = 'posted'
            AND NOT v.is_cancelled
          THEN
            CASE
              WHEN COALESCE(ba.side, 'Cr') = ${ref.naturalSide}
              THEN -COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
              ELSE COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
            END
          ELSE 0
        END
      ), 0) AS settled
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.bill_ref_id = ${billRefId}::uuid
    `);

    const remaining =
      toInt(ref.originalAmountPaise) - toInt(settledRow?.settled);
    await tx
      .update(billReference)
      .set({
        status: remaining <= 0 ? "closed" : "open",
        updatedAt: new Date(),
      })
      .where(eq(billReference.id, billRefId));

    await tx.insert(billAuditLog).values({
      companyId,
      billRefId,
      voucherId,
      action: "reversed",
      actorUserId,
      detailsJson: JSON.stringify({ remainingPaise: Math.max(0, remaining) }),
    });
  }
}

/**
 * Verifies the core sub-ledger invariant for a party/ledger (or all tracked ledgers):
 * Ledger closing balance (Dr - Cr paise) == Σ open bills (signed) + Σ advances (signed) + Σ on_account (signed).
 */
export async function verifyBillWiseReconciliation(
  scope: Pick<ReportScope, "companyId" | "userId">,
  ledgerId?: string,
  customClient?: Sql,
): Promise<{
  ok: boolean;
  checkedLedgers: number;
  mismatches: Array<{
    ledgerId: string;
    ledgerName: string;
    ledgerBalancePaise: number;
    subledgerTotalPaise: number;
    diffPaise: number;
  }>;
}> {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const ledgers = await tx
      .select({
        id: account.id,
        name: account.name,
        openingBalance: account.openingBalance,
        openingBalanceType: account.openingBalanceType,
      })
      .from(account)
      .where(
        and(
          eq(account.companyId, scope.companyId),
          eq(account.billWiseEnabled, true),
          ...(ledgerId ? [eq(account.id, ledgerId)] : []),
        ),
      );

    const mismatches: Array<{
      ledgerId: string;
      ledgerName: string;
      ledgerBalancePaise: number;
      subledgerTotalPaise: number;
      diffPaise: number;
    }> = [];

    for (const l of ledgers) {
      const openingPaise = decimalToPaise(l.openingBalance ?? "0");
      const openingSigned =
        l.openingBalanceType === "Cr" ? -openingPaise : openingPaise;

      const [txRow] = await tx.execute<{ net_paise: string | number }>(sql`
        SELECT COALESCE(SUM(ROUND((vl.debit - vl.credit) * 100)::bigint), 0) AS net_paise
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id
        WHERE v.company_id = ${scope.companyId}::uuid
          AND vl.account_id = ${l.id}::uuid
          AND v.status = 'posted'
          AND NOT v.is_cancelled
      `);
      const ledgerBalancePaise = openingSigned + toInt(txRow?.net_paise);

      const openRefs = await listOpenBillsInTx(
        tx,
        scope.companyId,
        l.id,
        undefined,
        false,
      );
      let refsSigned = 0;
      for (const r of openRefs) {
        refsSigned += signedPaise(r.naturalSide, r.outstandingPaise);
      }

      const [onAccRow] = await tx.execute<{
        on_acc_paise: string | number;
      }>(sql`
        SELECT COALESCE(SUM(
          CASE
            WHEN COALESCE(ba.side, 'Dr') = 'Dr'
            THEN COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
            ELSE -COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
          END
        ), 0) AS on_acc_paise
        FROM bill_allocation ba
        JOIN voucher v ON v.id = ba.voucher_id
        WHERE ba.company_id = ${scope.companyId}::uuid
          AND ba.account_id = ${l.id}::uuid
          AND ba.bill_type = 'on_account'
          AND v.status = 'posted'
          AND NOT v.is_cancelled
      `);

      const subledgerTotalPaise = refsSigned + toInt(onAccRow?.on_acc_paise);
      const diffPaise = ledgerBalancePaise - subledgerTotalPaise;
      if (diffPaise !== 0) {
        mismatches.push({
          ledgerId: l.id,
          ledgerName: l.name,
          ledgerBalancePaise,
          subledgerTotalPaise,
          diffPaise,
        });
      }
    }

    return {
      ok: mismatches.length === 0,
      checkedLedgers: ledgers.length,
      mismatches,
    };
  });
}

export async function setBillTerms(
  scope: Pick<ReportScope, "companyId" | "userId">,
  billRefId: string,
  input: {
    dueDate?: string | null;
    creditDays?: number | null;
    instalments?: Array<{ dueDate: string; amountPaise: number }>;
  },
  customClient?: Sql,
): Promise<{ ok: true }> {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [ref] = await tx
      .select()
      .from(billReference)
      .where(
        and(
          eq(billReference.id, billRefId),
          eq(billReference.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!ref) throw new Error("Bill reference not found.");

    await tx
      .update(billReference)
      .set({
        dueDate: input.dueDate ?? ref.dueDate,
        creditDays:
          input.creditDays !== undefined ? input.creditDays : ref.creditDays,
        updatedAt: new Date(),
      })
      .where(eq(billReference.id, billRefId));

    if (input.instalments) {
      const total = input.instalments.reduce((s, i) => s + i.amountPaise, 0);
      if (
        input.instalments.length > 0 &&
        total !== toInt(ref.originalAmountPaise)
      ) {
        throw new Error(
          `Instalment total (₹${paiseToDecimalString(total)}) must equal original bill amount (₹${paiseToDecimalString(toInt(ref.originalAmountPaise))}).`,
        );
      }
      await tx
        .delete(billInstalment)
        .where(eq(billInstalment.billRefId, billRefId));
      if (input.instalments.length > 0) {
        await tx.insert(billInstalment).values(
          input.instalments.map((inst, idx) => ({
            companyId: scope.companyId,
            billRefId,
            instalmentNo: idx + 1,
            dueDate: inst.dueDate,
            amountPaise: inst.amountPaise,
          })),
        );
      }
    }

    await tx.insert(billAuditLog).values({
      companyId: scope.companyId,
      billRefId,
      voucherId: ref.sourceVoucherId,
      action: "terms_updated",
      actorUserId: scope.userId,
      detailsJson: JSON.stringify(input),
    });

    return { ok: true };
  });
}

export async function getBillDrawerDetails(
  scope: Pick<ReportScope, "companyId" | "userId">,
  billRefId: string,
  customClient?: Sql,
) {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [ref] = await tx
      .select()
      .from(billReference)
      .where(
        and(
          eq(billReference.id, billRefId),
          eq(billReference.companyId, scope.companyId),
        ),
      )
      .limit(1);
    if (!ref) throw new Error("Bill reference not found.");

    const [party] = await tx
      .select({
        id: account.id,
        name: account.name,
        partyType: account.partyType,
      })
      .from(account)
      .where(eq(account.id, ref.ledgerId))
      .limit(1);

    const openList = await listOpenBillsInTx(
      tx,
      scope.companyId,
      ref.ledgerId,
      undefined,
      true,
    );
    const summary = openList.find((x) => x.billRefId === billRefId);

    const timeline = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      voucher_type: string;
      voucher_date: string;
      bill_type: string;
      amount_paise: string | number;
      side: string;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        v.voucher_number,
        v.voucher_type,
        v.date::text AS voucher_date,
        ba.bill_type,
        COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint) AS amount_paise,
        COALESCE(ba.side, 'Cr') AS side
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.bill_ref_id = ${billRefId}::uuid
        AND v.status = 'posted'
        AND NOT v.is_cancelled
      ORDER BY v.date ASC, ba.created_at ASC
    `);

    const instalments = await tx
      .select()
      .from(billInstalment)
      .where(eq(billInstalment.billRefId, billRefId))
      .orderBy(asc(billInstalment.instalmentNo));

    const audit = await tx
      .select()
      .from(billAuditLog)
      .where(
        and(
          eq(billAuditLog.companyId, scope.companyId),
          eq(billAuditLog.billRefId, billRefId),
        ),
      )
      .orderBy(desc(billAuditLog.createdAt))
      .limit(50);

    return {
      bill: summary ?? {
        billRefId: ref.id,
        ledgerId: ref.ledgerId,
        refNo: ref.refNo,
        refDate: ref.refDate,
        dueDate: ref.dueDate,
        creditDays: ref.creditDays,
        naturalSide: ref.naturalSide === "Cr" ? "Cr" : ("Dr" as BalanceSide),
        kind: ref.kind as "new" | "opening" | "advance",
        originalAmountPaise: toInt(ref.originalAmountPaise),
        settledAmountPaise: 0,
        outstandingPaise: toInt(ref.originalAmountPaise),
        daysOverdue: 0,
        status: ref.status as "open" | "closed" | "cancelled",
        sourceVoucherId: ref.sourceVoucherId,
      },
      party: party ?? { id: ref.ledgerId, name: "Party", partyType: null },
      timeline: timeline.map((t) => ({
        ...t,
        amountPaise: toInt(t.amount_paise),
      })),
      instalments,
      audit,
    };
  });
}

/**
 * Applies an open advance or settles selected bills against open credits
 * by posting a balanced journal voucher with bill-wise allocations.
 */
export async function applyAdvance(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    ledgerId: string;
    advanceRefId: string;
    billRefId: string;
    amountPaise: number;
    date?: string;
  },
  customClient?: Sql,
): Promise<{ voucherId: string }> {
  const client = customClient ?? defaultSqlClient();
  const dateIso = input.date ?? new Date().toISOString().slice(0, 10);

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const [adv] = await tx
      .select()
      .from(billReference)
      .where(
        and(
          eq(billReference.id, input.advanceRefId),
          eq(billReference.companyId, scope.companyId),
          eq(billReference.ledgerId, input.ledgerId),
        ),
      )
      .limit(1);
    const [bill] = await tx
      .select()
      .from(billReference)
      .where(
        and(
          eq(billReference.id, input.billRefId),
          eq(billReference.companyId, scope.companyId),
          eq(billReference.ledgerId, input.ledgerId),
        ),
      )
      .limit(1);

    if (!adv || !bill) {
      throw new Error("Advance or target bill not found for this party.");
    }
    if (adv.naturalSide === bill.naturalSide) {
      throw new Error(
        "Advance and target bill are on the same side and cannot offset each other.",
      );
    }

    const amtStr = paiseToDecimalString(input.amountPaise);
    const v = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "journal",
      date: dateIso,
      narration: `Bill adjustment: apply ${adv.refNo} against ${bill.refNo}`,
      lines: [
        { accountId: input.ledgerId, debit: amtStr, credit: "0.00" },
        { accountId: input.ledgerId, debit: "0.00", credit: amtStr },
      ],
    });

    const lines = await tx
      .select()
      .from(voucherLine)
      .where(eq(voucherLine.voucherId, v.id));

    const drLine = lines.find((l) => D(l.debit || "0").gt(0))!;
    const crLine = lines.find((l) => D(l.credit || "0").gt(0))!;

    const advTargetLine = adv.naturalSide === "Cr" ? drLine : crLine;
    const billTargetLine = bill.naturalSide === "Dr" ? crLine : drLine;

    await allocateOnPostInTx(tx, scope.companyId, {
      voucherId: v.id,
      voucherLineId: advTargetLine.id,
      ledgerId: input.ledgerId,
      lineSide: adv.naturalSide === "Cr" ? "Dr" : "Cr",
      lineAmountPaise: input.amountPaise,
      allocDate: dateIso,
      actorUserId: scope.userId,
      allocations: [
        {
          billRefId: adv.id,
          billName: adv.refNo,
          allocType: "against_ref",
          amountPaise: input.amountPaise,
        },
      ],
    });

    await allocateOnPostInTx(tx, scope.companyId, {
      voucherId: v.id,
      voucherLineId: billTargetLine.id,
      ledgerId: input.ledgerId,
      lineSide: bill.naturalSide === "Dr" ? "Cr" : "Dr",
      lineAmountPaise: input.amountPaise,
      allocDate: dateIso,
      actorUserId: scope.userId,
      allocations: [
        {
          billRefId: bill.id,
          billName: bill.refNo,
          allocType: "against_ref",
          amountPaise: input.amountPaise,
        },
      ],
    });

    return { voucherId: v.id };
  });
}

export async function writeOffDifference(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    billRefId: string;
    amountPaise: number;
    writeOffAccountId: string;
    reason: string;
    date?: string;
  },
  customClient?: Sql,
): Promise<{ voucherId: string }> {
  const client = customClient ?? defaultSqlClient();
  const dateIso = input.date ?? new Date().toISOString().slice(0, 10);

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const settings = await getBillWiseSettingsInTx(tx, scope.companyId);
    if (input.amountPaise > settings.writeOffTolerancePaise) {
      throw new Error(
        `Write-off ₹${paiseToDecimalString(input.amountPaise)} exceeds configured tolerance ₹${paiseToDecimalString(settings.writeOffTolerancePaise)}.`,
      );
    }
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

    const amtStr = paiseToDecimalString(input.amountPaise);
    const partyIsDr = ref.naturalSide === "Dr";
    const v = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "journal",
      date: dateIso,
      narration: `Write-off small balance on ${ref.refNo}: ${input.reason}`,
      lines: partyIsDr
        ? [
            {
              accountId: input.writeOffAccountId,
              debit: amtStr,
              credit: "0.00",
            },
            { accountId: ref.ledgerId, debit: "0.00", credit: amtStr },
          ]
        : [
            { accountId: ref.ledgerId, debit: amtStr, credit: "0.00" },
            {
              accountId: input.writeOffAccountId,
              debit: "0.00",
              credit: amtStr,
            },
          ],
    });

    const lines = await tx
      .select()
      .from(voucherLine)
      .where(eq(voucherLine.voucherId, v.id));
    const partyLine = lines.find((l) => l.accountId === ref.ledgerId)!;

    await allocateOnPostInTx(tx, scope.companyId, {
      voucherId: v.id,
      voucherLineId: partyLine.id,
      ledgerId: ref.ledgerId,
      lineSide: partyIsDr ? "Cr" : "Dr",
      lineAmountPaise: input.amountPaise,
      allocDate: dateIso,
      actorUserId: scope.userId,
      allocations: [
        {
          billRefId: ref.id,
          billName: ref.refNo,
          allocType: "against_ref",
          amountPaise: input.amountPaise,
        },
      ],
    });

    await tx.insert(billAuditLog).values({
      companyId: scope.companyId,
      billRefId: ref.id,
      voucherId: v.id,
      action: "write_off",
      actorUserId: scope.userId,
      detailsJson: JSON.stringify({
        amountPaise: input.amountPaise,
        reason: input.reason,
      }),
    });

    return { voucherId: v.id };
  });
}

/**
 * Opt-in, previewed historical on-account allocator (Phase 1.7):
 * Links unallocated on_account items oldest-first against open bills of the same party.
 */
export async function allocateHistoricalOnAccountOldestFirst(
  scope: Pick<ReportScope, "companyId" | "userId">,
  options: { ledgerId?: string; previewOnly?: boolean },
  customClient?: Sql,
): Promise<{
  preview: Array<{
    ledgerId: string;
    onAccountAllocId: string;
    billRefId: string;
    refNo: string;
    amountPaise: number;
  }>;
  appliedCount: number;
}> {
  const client = customClient ?? defaultSqlClient();
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const onAccRows = await tx.execute<{
      id: string;
      account_id: string;
      voucher_id: string;
      voucher_line_id: string;
      side: string;
      amount_paise: string | number;
      alloc_date: string;
    }>(sql`
      SELECT
        ba.id::text AS id,
        ba.account_id::text AS account_id,
        ba.voucher_id::text AS voucher_id,
        ba.voucher_line_id::text AS voucher_line_id,
        COALESCE(ba.side, 'Cr') AS side,
        COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint) AS amount_paise,
        COALESCE(ba.alloc_date, v.date)::text AS alloc_date
      FROM bill_allocation ba
      JOIN voucher v ON v.id = ba.voucher_id
      WHERE ba.company_id = ${scope.companyId}::uuid
        AND ba.bill_type = 'on_account'
        AND v.status = 'posted'
        AND NOT v.is_cancelled
        AND (${options.ledgerId ?? null}::uuid IS NULL OR ba.account_id = ${options.ledgerId ?? null}::uuid)
      ORDER BY COALESCE(ba.alloc_date, v.date) ASC, ba.created_at ASC
    `);

    const preview: Array<{
      ledgerId: string;
      onAccountAllocId: string;
      billRefId: string;
      refNo: string;
      amountPaise: number;
    }> = [];

    // Group by ledgerId and simulate FIFO against open bills
    const openByLedger = new Map<string, OpenBillSummary[]>();
    for (const row of onAccRows) {
      if (!openByLedger.has(row.account_id)) {
        openByLedger.set(
          row.account_id,
          (await listOpenBillsInTx(tx, scope.companyId, row.account_id)).filter(
            (b) => b.kind !== "advance",
          ),
        );
      }
      const bills = openByLedger.get(row.account_id)!;
      let rem = toInt(row.amount_paise);
      for (const b of bills) {
        if (rem <= 0) break;
        if (b.outstandingPaise <= 0) continue;
        if (b.naturalSide === row.side) continue;
        const take = Math.min(rem, b.outstandingPaise);
        if (take > 0) {
          preview.push({
            ledgerId: row.account_id,
            onAccountAllocId: row.id,
            billRefId: b.billRefId,
            refNo: b.refNo,
            amountPaise: take,
          });
          b.outstandingPaise -= take;
          rem -= take;
        }
      }
    }

    if (options.previewOnly) {
      return { preview, appliedCount: 0 };
    }

    let appliedCount = 0;
    for (const item of preview) {
      const [orig] = await tx
        .select()
        .from(billAllocation)
        .where(eq(billAllocation.id, item.onAccountAllocId))
        .limit(1);
      if (!orig) continue;

      const origPaise =
        orig.amountPaise !== null && orig.amountPaise !== undefined
          ? toInt(orig.amountPaise)
          : decimalToPaise(orig.amount);
      const leftover = origPaise - item.amountPaise;

      await tx.insert(billAllocation).values({
        companyId: scope.companyId,
        voucherId: orig.voucherId,
        voucherLineId: orig.voucherLineId,
        accountId: item.ledgerId,
        billRefId: item.billRefId,
        billName: item.refNo,
        billType: "against_ref",
        amount: paiseToDecimalString(item.amountPaise),
        amountPaise: item.amountPaise,
        side: orig.side,
        allocDate: orig.allocDate,
        createdBy: scope.userId,
      });

      if (leftover > 0) {
        await tx
          .update(billAllocation)
          .set({
            amount: paiseToDecimalString(leftover),
            amountPaise: leftover,
          })
          .where(eq(billAllocation.id, orig.id));
      } else {
        await tx.delete(billAllocation).where(eq(billAllocation.id, orig.id));
      }

      const [ref] = await tx
        .select()
        .from(billReference)
        .where(eq(billReference.id, item.billRefId))
        .limit(1);
      if (ref) {
        const openAfter = await listOpenBillsInTx(
          tx,
          scope.companyId,
          item.ledgerId,
          undefined,
          true,
        );
        const target = openAfter.find((x) => x.billRefId === item.billRefId);
        await tx
          .update(billReference)
          .set({
            status: (target?.outstandingPaise ?? 0) <= 0 ? "closed" : "open",
            updatedAt: new Date(),
          })
          .where(eq(billReference.id, item.billRefId));
      }

      await tx.insert(billAuditLog).values({
        companyId: scope.companyId,
        billRefId: item.billRefId,
        voucherId: orig.voucherId,
        action: "historical_allocated",
        actorUserId: scope.userId,
        detailsJson: JSON.stringify({ amountPaise: item.amountPaise }),
      });

      appliedCount += 1;
    }

    return { preview, appliedCount };
  });
}

/**
 * Bridges legacy/kernel-inserted bill_allocation rows (from executePostInTx)
 * into bill_references + lock-ordered settlement + audit log.
 */
export async function syncBillWiseForPostedVoucherInTx(
  tx: DbTx,
  companyId: string,
  voucherId: string,
  actorUserId: string,
): Promise<void> {
  const rows = await tx.execute<{
    alloc_id: string;
    voucher_line_id: string | null;
    account_id: string | null;
    bill_name: string;
    bill_type: string | null;
    amount: string;
    due_date: string | null;
    credit_days: number | null;
    v_date: string;
    debit: string;
    credit: string;
    v_type: string;
  }>(sql`
    SELECT
      ba.id::text AS alloc_id,
      ba.voucher_line_id::text AS voucher_line_id,
      ba.account_id::text AS account_id,
      ba.bill_name,
      ba.bill_type,
      ba.amount::text AS amount,
      ba.due_date::text AS due_date,
      ba.credit_days,
      v.date::text AS v_date,
      COALESCE(vl.debit, 0)::text AS debit,
      COALESCE(vl.credit, 0)::text AS credit,
      v.voucher_type AS v_type
    FROM bill_allocation ba
    JOIN voucher v ON v.id = ba.voucher_id
    LEFT JOIN voucher_line vl ON vl.id = ba.voucher_line_id
    WHERE ba.company_id = ${companyId}::uuid
      AND ba.voucher_id = ${voucherId}::uuid
      AND ba.bill_ref_id IS NULL
      AND ba.account_id IS NOT NULL
  `);

  for (const r of rows) {
    if (!r.account_id) continue;
    const amtPaise = decimalToPaise(r.amount);
    const side: BalanceSide = D(r.debit || "0").gt(0)
      ? "Dr"
      : D(r.credit || "0").gt(0)
        ? "Cr"
        : r.v_type === "sales" ||
            r.v_type === "debit_note" ||
            r.v_type === "payment"
          ? "Dr"
          : "Cr";
    const allocType: BillAllocType =
      r.bill_type === "against_ref" ||
      r.bill_type === "advance" ||
      r.bill_type === "on_account"
        ? r.bill_type
        : "new_ref";

    if (allocType === "new_ref" || allocType === "advance") {
      const kind = allocType === "advance" ? "advance" : "new";
      const [existing] = await tx
        .select({ id: billReference.id })
        .from(billReference)
        .where(
          and(
            eq(billReference.companyId, companyId),
            eq(billReference.ledgerId, r.account_id),
            eq(billReference.refNo, r.bill_name),
            ne(billReference.status, "cancelled"),
          ),
        )
        .limit(1);

      let refId = existing?.id;
      if (!refId) {
        const [ins] = await tx
          .insert(billReference)
          .values({
            companyId,
            ledgerId: r.account_id,
            refNo: r.bill_name,
            refDate: r.v_date,
            dueDate: r.due_date,
            creditDays: r.credit_days,
            naturalSide: side,
            originalAmountPaise: amtPaise,
            kind,
            sourceVoucherId: voucherId,
            sourceVoucherLineId: r.voucher_line_id,
            status: "open",
          })
          .returning({ id: billReference.id });
        refId = ins?.id;
      }

      await tx
        .update(billAllocation)
        .set({
          billRefId: refId ?? null,
          side,
          allocDate: r.v_date,
          amountPaise: amtPaise,
          createdBy: actorUserId,
        })
        .where(eq(billAllocation.id, r.alloc_id));
      continue;
    }

    if (allocType === "on_account") {
      await tx
        .update(billAllocation)
        .set({
          side,
          allocDate: r.v_date,
          amountPaise: amtPaise,
          createdBy: actorUserId,
        })
        .where(eq(billAllocation.id, r.alloc_id));
      continue;
    }

    // against_ref
    const [target] = await tx
      .select()
      .from(billReference)
      .where(
        and(
          eq(billReference.companyId, companyId),
          eq(billReference.ledgerId, r.account_id),
          eq(billReference.refNo, r.bill_name),
          ne(billReference.status, "cancelled"),
        ),
      )
      .limit(1);

    await tx
      .update(billAllocation)
      .set({
        billRefId: target?.id ?? null,
        side,
        allocDate: r.v_date,
        amountPaise: amtPaise,
        createdBy: actorUserId,
      })
      .where(eq(billAllocation.id, r.alloc_id));

    if (target) {
      const openAfter = await listOpenBillsInTx(
        tx,
        companyId,
        r.account_id,
        undefined,
        true,
      );
      const item = openAfter.find((x) => x.billRefId === target.id);
      await tx
        .update(billReference)
        .set({
          status: (item?.outstandingPaise ?? 0) <= 0 ? "closed" : "open",
          updatedAt: new Date(),
        })
        .where(eq(billReference.id, target.id));
    }
  }
}

export async function settleBills(
  scope: Pick<ReportScope, "companyId" | "userId">,
  input: {
    ledgerId: string;
    billAllocations: Array<{ billRefId: string; amountPaise: number }>;
    creditItems: Array<{
      kind: "advance" | "on_account" | "credit_note" | "debit_note";
      id: string;
      billRefId: string | null;
      amountPaise: number;
    }>;
    date?: string;
    narration?: string;
  },
  customClient?: Sql,
): Promise<{ voucherId: string }> {
  const client = customClient ?? defaultSqlClient();
  const dateIso = input.date ?? new Date().toISOString().slice(0, 10);

  const billTotal = input.billAllocations.reduce(
    (s, b) => s + b.amountPaise,
    0,
  );
  const creditTotal = input.creditItems.reduce((s, c) => s + c.amountPaise, 0);
  if (billTotal <= 0 || billTotal !== creditTotal) {
    throw new Error(
      `Total bills to settle (₹${paiseToDecimalString(billTotal)}) must equal total credits applied (₹${paiseToDecimalString(creditTotal)}).`,
    );
  }

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const amtStr = paiseToDecimalString(billTotal);
    const v = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "journal",
      date: dateIso,
      narration: input.narration ?? "Bill-wise settlement adjustment",
      lines: [
        { accountId: input.ledgerId, debit: amtStr, credit: "0.00" },
        { accountId: input.ledgerId, debit: "0.00", credit: amtStr },
      ],
    });

    const lines = await tx
      .select()
      .from(voucherLine)
      .where(eq(voucherLine.voucherId, v.id));
    const drLine = lines.find((l) => D(l.debit || "0").gt(0))!;
    const crLine = lines.find((l) => D(l.credit || "0").gt(0))!;

    const firstBillId = input.billAllocations[0]?.billRefId;
    const [firstBill] = firstBillId
      ? await tx
          .select({ naturalSide: billReference.naturalSide })
          .from(billReference)
          .where(eq(billReference.id, firstBillId))
          .limit(1)
      : [];
    const billNaturalDr = (firstBill?.naturalSide ?? "Dr") === "Dr";
    const settleBillLine = billNaturalDr ? crLine : drLine;
    const settleCreditLine = billNaturalDr ? drLine : crLine;

    const billTargets = [];
    for (const ba of input.billAllocations) {
      const [b] = await tx
        .select({ refNo: billReference.refNo })
        .from(billReference)
        .where(eq(billReference.id, ba.billRefId))
        .limit(1);
      if (!b) throw new Error("Selected bill not found.");
      billTargets.push({
        billRefId: ba.billRefId,
        billName: b.refNo,
        allocType: "against_ref" as const,
        amountPaise: ba.amountPaise,
      });
    }

    await allocateOnPostInTx(tx, scope.companyId, {
      voucherId: v.id,
      voucherLineId: settleBillLine.id,
      ledgerId: input.ledgerId,
      lineSide: billNaturalDr ? "Cr" : "Dr",
      lineAmountPaise: billTotal,
      allocDate: dateIso,
      actorUserId: scope.userId,
      allocations: billTargets,
    });

    const creditTargets = [];
    for (const cr of input.creditItems) {
      if (cr.kind === "on_account") {
        // Reduce or consume on_account row directly
        const [oa] = await tx
          .select()
          .from(billAllocation)
          .where(eq(billAllocation.id, cr.id))
          .limit(1);
        if (!oa) throw new Error("On-account item not found.");
        const oaPaise =
          oa.amountPaise !== null && oa.amountPaise !== undefined
            ? toInt(oa.amountPaise)
            : decimalToPaise(oa.amount);
        if (cr.amountPaise > oaPaise) {
          throw new Error(
            "Applied amount exceeds available On Account balance.",
          );
        }
        const rem = oaPaise - cr.amountPaise;
        if (rem > 0) {
          await tx
            .update(billAllocation)
            .set({ amount: paiseToDecimalString(rem), amountPaise: rem })
            .where(eq(billAllocation.id, oa.id));
        } else {
          await tx.delete(billAllocation).where(eq(billAllocation.id, oa.id));
        }
        creditTargets.push({
          billRefId: null,
          billName: "On Account Cleared",
          allocType: "on_account" as const,
          amountPaise: cr.amountPaise,
        });
      } else if (cr.billRefId) {
        const [b] = await tx
          .select({ refNo: billReference.refNo })
          .from(billReference)
          .where(eq(billReference.id, cr.billRefId))
          .limit(1);
        if (!b) throw new Error("Credit reference not found.");
        creditTargets.push({
          billRefId: cr.billRefId,
          billName: b.refNo,
          allocType: "against_ref" as const,
          amountPaise: cr.amountPaise,
        });
      }
    }

    const againstCreditTargets = creditTargets.filter(
      (c) => c.allocType === "against_ref",
    );
    if (againstCreditTargets.length > 0) {
      const againstTotalPaise = againstCreditTargets.reduce(
        (s, c) => s + c.amountPaise,
        0,
      );
      await allocateOnPostInTx(tx, scope.companyId, {
        voucherId: v.id,
        voucherLineId: settleCreditLine.id,
        ledgerId: input.ledgerId,
        lineSide: billNaturalDr ? "Dr" : "Cr",
        lineAmountPaise: againstTotalPaise,
        allocDate: dateIso,
        actorUserId: scope.userId,
        allocations: againstCreditTargets,
      });
    }

    return { voucherId: v.id };
  });
}
