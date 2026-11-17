"use server";

import {
  archiveLedger,
  balanceOpeningDifferenceToSuspense,
  closeFiscalYearAndCarryForward,
  createLedger,
  deleteLedger,
  exportChartOfAccountsCsv,
  getOpeningBalanceSummary,
  listAccountMasters,
  listLedgerVouchers,
  mergeLedgers,
  previewMergeLedgers,
  setLedgerOpeningBalance,
  updateLedger,
  type AccountGroupRow,
  type LedgerVoucherEntryRow,
  type MergePreview,
  type OpeningBalanceSummary,
} from "@indisoftpro/services/accounts";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

export async function getAccountMastersAction(): Promise<
  GateResult<AccountGroupRow[]>
> {
  const gate = await readGate();
  return attempt(gate, "load your accounts", (scope) =>
    listAccountMasters(scope),
  );
}

export async function getLedgerVouchersAction(
  accountId: string,
): Promise<GateResult<LedgerVoucherEntryRow[]>> {
  const gate = await readGate();
  return attempt(gate, "load ledger vouchers", (scope) =>
    listLedgerVouchers(scope, accountId),
  );
}

export async function getOpeningBalanceSummaryAction(): Promise<
  GateResult<OpeningBalanceSummary>
> {
  const gate = await readGate();
  return attempt(gate, "summarize opening balances", (scope) =>
    getOpeningBalanceSummary(scope),
  );
}

export async function setLedgerOpeningBalanceAction(input: {
  accountId: string;
  amount: string;
  type: "Dr" | "Cr";
}): Promise<GateResult<void>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "update that opening balance", (scope) =>
    setLedgerOpeningBalance(scope, input),
  );
}

export async function balanceOpeningDifferenceToSuspenseAction(): Promise<
  GateResult<{ accountId: string; amount: string; type: "Dr" | "Cr" }>
> {
  const gate = await writeGate();
  if (gate.ok && gate.tenant.role !== "owner") {
    return {
      ok: false,
      error:
        "Only a company owner can record an opening-balance suspense adjustment.",
      code: "ROLE_FORBIDDEN",
    };
  }
  return attempt(gate, "balance opening balances to suspense", (scope) =>
    balanceOpeningDifferenceToSuspense(scope),
  );
}

export async function createLedgerAction(input: {
  name: string;
  groupId: string;
  code?: string | null;
  scheduleIiiHead?: string | null;
}): Promise<GateResult<{ id: string }>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "create that account", (scope) =>
    createLedger(scope, input),
  );
}

export async function updateLedgerAction(input: {
  id: string;
  name: string;
  groupId: string;
  code?: string | null;
  scheduleIiiHead?: string | null;
}): Promise<GateResult<void>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "update that account", (scope) =>
    updateLedger(scope, input),
  );
}

export async function deleteLedgerAction(
  accountId: string,
): Promise<GateResult<void>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "delete that account", (scope) =>
    deleteLedger(scope, accountId),
  );
}

export async function mergeLedgersAction(input: {
  keepAccountId: string;
  mergeAccountId: string;
}): Promise<GateResult<{ movedVoucherLines: number }>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "merge those accounts", (scope) =>
    mergeLedgers(scope, input),
  );
}

export async function previewMergeLedgersAction(input: {
  keepAccountId: string;
  mergeAccountId: string;
}): Promise<GateResult<MergePreview>> {
  const gate = await readGate();
  return attempt(gate, "preview account merge", (scope) =>
    previewMergeLedgers(scope, input),
  );
}

export async function archiveLedgerAction(input: {
  accountId: string;
  archived: boolean;
}): Promise<GateResult<void>> {
  const gate = await writeGate("master:write");
  return attempt(
    gate,
    input.archived ? "archive that account" : "restore that account",
    (scope) => archiveLedger(scope, input.accountId, input.archived),
  );
}

export async function exportChartOfAccountsCsvAction(): Promise<
  GateResult<string>
> {
  const gate = await readGate();
  return attempt(gate, "export chart of accounts", (scope) =>
    exportChartOfAccountsCsv(scope),
  );
}

export async function closeFiscalYearAction(input: {
  fromDate: string;
  toDate: string;
  lockPeriod?: boolean;
}): Promise<
  GateResult<{
    voucherId: string;
    voucherNumber: string;
    netResult: string;
    resultType: "Profit" | "Loss";
  }>
> {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.fromDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.toDate)
  ) {
    return {
      ok: false,
      error: "Select valid start and end dates for the fiscal year.",
      code: "BAD_REQUEST",
    };
  }
  const gate = await writeGate("fiscal_year:close");
  return attempt(gate, "close fiscal year and carry forward", (scope) =>
    closeFiscalYearAndCarryForward(scope, {
      fromDate: input.fromDate as `${number}-${number}-${number}`,
      toDate: input.toDate as `${number}-${number}-${number}`,
      lockPeriod: input.lockPeriod,
    }),
  );
}
