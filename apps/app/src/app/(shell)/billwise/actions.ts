"use server";

import { revalidatePath } from "next/cache";
import { systemClock } from "@indisoftpro/contracts";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { requireFeature, resolvePeriod } from "@indisoftpro/services";
import {
  allocateHistoricalOnAccountOldestFirst,
  applyAdvance,
  checkCustomerCreditControl,
  getBillDrawerDetails,
  getBillWiseOutstandingReport,
  getBillWiseSettings,
  getMsmePaymentsDueReport,
  getPartyStatement,
  listOpenBills,
  listOpenCredits,
  sendBillReminderDraft,
  setBillTerms,
  settleBills,
  suggestAllocations,
  updateBillWiseSettings,
  verifyBillWiseReconciliation,
  writeOffDifference,
} from "@indisoftpro/services/billwise";
import {
  type BillWiseSettingsDto,
  type OpenBillSummary,
  type OpenCreditItem,
  type SuggestedBillAllocation,
  paiseToDecimalString,
} from "@indisoftpro/services/billwise/types";
import { and, eq, ne } from "drizzle-orm";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import type { ServerActionResult } from "../vouchers/actions";

const { accountOpeningBill, billReference } = schema;

function defaultScope(tenant: { companyId: string; userId: string }) {
  return reportScope(
    tenant as Parameters<typeof reportScope>[0],
    resolvePeriod(systemClock, "this_fy"),
  );
}

export async function listOpenBillsAction(
  ledgerId: string,
  asOf?: string,
): Promise<ServerActionResult<OpenBillSummary[]>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await listOpenBills(
      defaultScope(resolved.tenant),
      ledgerId,
      asOf,
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to load open bills.",
      code: "READ_FAILED",
    };
  }
}

export async function listOpenCreditsAction(
  ledgerId: string,
): Promise<ServerActionResult<OpenCreditItem[]>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await listOpenCredits(defaultScope(resolved.tenant), ledgerId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to load open credits.",
      code: "READ_FAILED",
    };
  }
}

export async function suggestBillAllocationsAction(input: {
  ledgerId: string;
  amountPaise: number;
  narration?: string;
  utr?: string;
  orderRef?: string;
}): Promise<
  ServerActionResult<{
    suggestions: SuggestedBillAllocation[];
    unallocatedPaise: number;
  }>
> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await suggestAllocations(
      defaultScope(resolved.tenant),
      input.ledgerId,
      input.amountPaise,
      {
        narration: input.narration,
        utr: input.utr,
        orderRef: input.orderRef,
      },
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to compute bill suggestions.",
      code: "SUGGEST_FAILED",
    };
  }
}

export async function getBillDrawerAction(billRefId: string) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await getBillDrawerDetails(
      defaultScope(resolved.tenant),
      billRefId,
    );
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Failed to load bill details.",
      code: "READ_FAILED",
    };
  }
}

export async function settleBillsAction(input: {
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
}): Promise<ServerActionResult<{ voucherId: string }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot settle bills.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    await requireFeature(resolved.tenant.companyId, "billwise_settlement");
    const data = await settleBills(defaultScope(resolved.tenant), input);
    revalidatePath("/sales");
    revalidatePath("/purchases");
    revalidatePath("/reports");
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to settle bills.",
      code: "SETTLE_FAILED",
    };
  }
}

export async function applyAdvanceAction(input: {
  ledgerId: string;
  advanceRefId: string;
  billRefId: string;
  amountPaise: number;
  date?: string;
}): Promise<ServerActionResult<{ voucherId: string }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot apply advances.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const data = await applyAdvance(defaultScope(resolved.tenant), input);
    revalidatePath("/reports");
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to apply advance.",
      code: "APPLY_ADVANCE_FAILED",
    };
  }
}

export async function setBillTermsAction(input: {
  billRefId: string;
  dueDate?: string | null;
  creditDays?: number | null;
  instalments?: Array<{ dueDate: string; amountPaise: number }>;
}): Promise<ServerActionResult<{ ok: true }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot update bill terms.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    if (input.instalments && input.instalments.length > 0) {
      await requireFeature(resolved.tenant.companyId, "billwise_instalments");
    }
    const data = await setBillTerms(
      defaultScope(resolved.tenant),
      input.billRefId,
      input,
    );
    revalidatePath("/reports");
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update bill terms.",
      code: "TERMS_FAILED",
    };
  }
}

export async function writeOffBillAction(input: {
  billRefId: string;
  amountPaise: number;
  writeOffAccountId: string;
  reason: string;
  date?: string;
}): Promise<ServerActionResult<{ voucherId: string }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot write off balances.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const data = await writeOffDifference(defaultScope(resolved.tenant), input);
    revalidatePath("/reports");
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Write-off failed.",
      code: "WRITEOFF_FAILED",
    };
  }
}

export async function getBillWiseSettingsAction(): Promise<
  ServerActionResult<BillWiseSettingsDto>
> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await getBillWiseSettings(defaultScope(resolved.tenant));
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load bill-wise settings.",
      code: "READ_FAILED",
    };
  }
}

export async function updateBillWiseSettingsAction(
  input: Partial<Omit<BillWiseSettingsDto, "companyId">>,
): Promise<ServerActionResult<BillWiseSettingsDto>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (
    resolved.tenant.role !== "owner" &&
    resolved.tenant.role !== "admin" &&
    resolved.tenant.role !== "accountant"
  ) {
    return {
      ok: false,
      error: "Insufficient permissions to update bill-wise settings.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const data = await updateBillWiseSettings(
      defaultScope(resolved.tenant),
      input,
    );
    revalidatePath("/settings");
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to save bill-wise settings.",
      code: "WRITE_FAILED",
    };
  }
}

export async function allocateHistoricalOnAccountAction(input: {
  ledgerId?: string;
  previewOnly: boolean;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (!input.previewOnly && resolved.tenant.role === "viewer") {
    return {
      ok: false as const,
      error: "Viewers cannot allocate historical items.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const data = await allocateHistoricalOnAccountOldestFirst(
      defaultScope(resolved.tenant),
      input,
    );
    if (!input.previewOnly) revalidatePath("/reports");
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Historical allocation failed.",
      code: "HIST_ALLOC_FAILED",
    };
  }
}

export async function verifyBillWiseReconciliationAction(ledgerId?: string) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await verifyBillWiseReconciliation(
      defaultScope(resolved.tenant),
      ledgerId,
    );
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Reconciliation check failed.",
      code: "RECON_FAILED",
    };
  }
}

export async function saveOpeningBillsAction(input: {
  ledgerId: string;
  booksBeginDate: string;
  bills: Array<{
    billName: string;
    dueDate: string | null;
    creditDays: number | null;
    amountPaise: number;
    balanceType: "Dr" | "Cr";
  }>;
}): Promise<ServerActionResult<{ count: number }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot edit opening bills.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const client = createSql();
    await withTenantTx(
      client,
      resolved.tenant.companyId,
      resolved.tenant.userId,
      async (tx) => {
        await tx
          .delete(accountOpeningBill)
          .where(
            and(
              eq(accountOpeningBill.companyId, resolved.tenant.companyId),
              eq(accountOpeningBill.accountId, input.ledgerId),
            ),
          );

        await tx
          .update(billReference)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(
            and(
              eq(billReference.companyId, resolved.tenant.companyId),
              eq(billReference.ledgerId, input.ledgerId),
              eq(billReference.kind, "opening"),
              ne(billReference.status, "cancelled"),
            ),
          );

        for (const b of input.bills) {
          if (b.amountPaise <= 0 || !b.billName.trim()) continue;
          const [insOpening] = await tx
            .insert(accountOpeningBill)
            .values({
              companyId: resolved.tenant.companyId,
              accountId: input.ledgerId,
              billName: b.billName.trim(),
              billType: "opening_balance",
              amount: paiseToDecimalString(b.amountPaise),
              balanceType: b.balanceType,
              dueDate: b.dueDate,
              creditPeriodDays: b.creditDays,
            })
            .returning({ id: accountOpeningBill.id });

          await tx.insert(billReference).values({
            companyId: resolved.tenant.companyId,
            ledgerId: input.ledgerId,
            refNo: b.billName.trim(),
            refDate: input.booksBeginDate,
            dueDate: b.dueDate,
            creditDays: b.creditDays,
            naturalSide: b.balanceType,
            originalAmountPaise: b.amountPaise,
            kind: "opening",
            sourceOpeningBillId: insOpening?.id ?? null,
            status: "open",
          });
        }
      },
    );
    revalidatePath("/parties");
    revalidatePath("/accounts");
    return { ok: true, data: { count: input.bills.length } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to save opening bills.",
      code: "OPENING_BILLS_FAILED",
    };
  }
}

export async function getBillWiseOutstandingAction(input: {
  side: "receivables" | "payables";
  asOf?: string;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await getBillWiseOutstandingReport(
      defaultScope(resolved.tenant),
      input,
    );
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load outstanding report.",
      code: "READ_FAILED",
    };
  }
}

export async function getPartyStatementAction(input: {
  ledgerId: string;
  fromDate: string;
  toDate: string;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await getPartyStatement(defaultScope(resolved.tenant), input);
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Failed to load party statement.",
      code: "READ_FAILED",
    };
  }
}

export async function getMsmeReportAction(asOf?: string) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    await requireFeature(resolved.tenant.companyId, "billwise_msme");
    const data = await getMsmePaymentsDueReport(
      defaultScope(resolved.tenant),
      asOf,
    );
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to load MSME report.",
      code: "READ_FAILED",
    };
  }
}

export async function checkCreditControlAction(input: {
  ledgerId: string;
  additionalAmountPaise: number;
  asOf?: string;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await checkCustomerCreditControl(
      defaultScope(resolved.tenant),
      input,
    );
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Failed to check credit limit.",
      code: "CREDIT_CHECK_FAILED",
    };
  }
}

export async function sendBillReminderAction(input: {
  billRefId: string;
  channel: "email" | "whatsapp";
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false as const,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false as const,
      error: "Viewers cannot send payment reminders.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    await requireFeature(resolved.tenant.companyId, "billwise_reminders");
    const data = await sendBillReminderDraft(
      defaultScope(resolved.tenant),
      input,
    );
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to queue reminder.",
      code: "REMINDER_FAILED",
    };
  }
}
