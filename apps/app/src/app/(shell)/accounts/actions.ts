"use server";

import {
  archiveAccountGroup,
  archiveLedger,
  balanceOpeningDifferenceToSuspense,
  closeFiscalYearAndCarryForward,
  createAccountGroup,
  createLedger,
  deleteLedger,
  exportChartOfAccountsCsv,
  getOpeningBalanceSummary,
  listAccountMasters,
  listLedgerVouchers,
  mergeLedgers,
  moveAccountGroup,
  previewLedgerReclassification,
  previewMergeLedgers,
  previewMoveAccountGroup,
  setLedgerOpeningBalance,
  updateAccountGroup,
  updateLedger,
  type AccountGroupRow,
  type LedgerCcApplicability,
  type LedgerReclassifyPreview,
  type LedgerVoucherEntryRow,
  type MergePreview,
  type MoveGroupPreview,
  type OpeningBalanceSummary,
} from "@coridawn/services/accounts";
import { createReportQueries } from "@coridawn/services/reports";
import type { TrialBalanceRow } from "@coridawn/contracts";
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
  billWiseEnabled?: boolean;
  openingBalance?: string;
  openingBalanceType?: "Dr" | "Cr";
  asOfDate?: string | null;
  costCentreModeOverride?: "none" | "optional" | "mandatory" | null;
  profitCentreModeOverride?: "none" | "optional" | "mandatory" | null;
  ccApplicabilityOverride?: LedgerCcApplicability | null;
  pcApplicabilityOverride?: LedgerCcApplicability | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  defaultSplitTemplateId?: string | null;
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
}): Promise<GateResult<{ id: string }>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "create that account", (scope) =>
    createLedger(scope, { ...input, enforceSoftAck: true }),
  );
}

export async function updateLedgerAction(input: {
  id: string;
  name: string;
  groupId: string;
  code?: string | null;
  scheduleIiiHead?: string | null;
  billWiseEnabled?: boolean;
  confirmReclassify?: boolean;
  costCentreModeOverride?: "none" | "optional" | "mandatory" | null;
  profitCentreModeOverride?: "none" | "optional" | "mandatory" | null;
  ccApplicabilityOverride?: LedgerCcApplicability | null;
  pcApplicabilityOverride?: LedgerCcApplicability | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  defaultSplitTemplateId?: string | null;
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
}): Promise<GateResult<void>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "update that account", (scope) =>
    updateLedger(scope, { ...input, enforceSoftAck: true }),
  );
}

export async function createAccountGroupAction(input: {
  name: string;
  parentId: string;
  nature?: string;
  code?: string | null;
  scheduleIiiHead?: string | null;
  affectsGrossProfit?: boolean;
}): Promise<GateResult<{ id: string; nature: string; path: string }>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "create account group", (scope) =>
    createAccountGroup(scope, input),
  );
}

export async function updateAccountGroupAction(input: {
  id: string;
  name: string;
  code?: string | null;
  scheduleIiiHead?: string | null;
  affectsGrossProfit?: boolean;
  costCentreMode?: "none" | "optional" | "mandatory";
  profitCentreMode?: "none" | "optional" | "mandatory";
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
}): Promise<GateResult<void>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "update account group", (scope) =>
    updateAccountGroup(scope, input),
  );
}

export async function previewMoveAccountGroupAction(input: {
  groupId: string;
  newParentId: string;
}): Promise<GateResult<MoveGroupPreview>> {
  const gate = await readGate();
  return attempt(gate, "preview moving account group", (scope) =>
    previewMoveAccountGroup(scope, input),
  );
}

export async function moveAccountGroupAction(input: {
  groupId: string;
  newParentId: string;
}): Promise<GateResult<MoveGroupPreview>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "move account group", (scope) =>
    moveAccountGroup(scope, input),
  );
}

export async function archiveAccountGroupAction(input: {
  groupId: string;
  archive: boolean;
}): Promise<GateResult<void>> {
  const gate = await writeGate("master:write");
  return attempt(gate, "archive account group", (scope) =>
    archiveAccountGroup(scope, input),
  );
}

export async function previewLedgerReclassificationAction(input: {
  ledgerId: string;
  targetGroupId: string;
}): Promise<GateResult<LedgerReclassifyPreview>> {
  const gate = await readGate();
  return attempt(gate, "preview ledger reclassification", (scope) =>
    previewLedgerReclassification(scope, input),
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

export async function getCoaTrialBalanceRowsAction(): Promise<
  GateResult<TrialBalanceRow[]>
> {
  const gate = await readGate();
  const reports = createReportQueries();
  return attempt(gate, "load trial balance summary", async (scope) => {
    const tb = await reports.getTrialBalance(scope, scope.period.to);
    return tb.rows;
  });
}
