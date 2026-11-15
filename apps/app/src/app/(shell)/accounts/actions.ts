"use server";

import {
  balanceOpeningDifferenceToSuspense,
  createLedger,
  deleteLedger,
  getOpeningBalanceSummary,
  listAccountMasters,
  listLedgerVouchers,
  mergeLedgers,
  setLedgerOpeningBalance,
  updateLedger,
  type AccountGroupRow,
  type LedgerVoucherEntryRow,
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
  const gate = await writeGate();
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
}): Promise<GateResult<{ id: string }>> {
  const gate = await writeGate();
  return attempt(gate, "create that account", (scope) =>
    createLedger(scope, input),
  );
}

export async function updateLedgerAction(input: {
  id: string;
  name: string;
  groupId: string;
}): Promise<GateResult<void>> {
  const gate = await writeGate();
  return attempt(gate, "update that account", (scope) =>
    updateLedger(scope, input),
  );
}

export async function deleteLedgerAction(
  accountId: string,
): Promise<GateResult<void>> {
  const gate = await writeGate();
  return attempt(gate, "delete that account", (scope) =>
    deleteLedger(scope, accountId),
  );
}

export async function mergeLedgersAction(input: {
  keepAccountId: string;
  mergeAccountId: string;
}): Promise<GateResult<{ movedVoucherLines: number }>> {
  const gate = await writeGate();
  return attempt(gate, "merge those accounts", (scope) =>
    mergeLedgers(scope, input),
  );
}
