"use server";

import {
  createLedger,
  deleteLedger,
  listAccountMasters,
  mergeLedgers,
  updateLedger,
  type AccountGroupRow,
} from "@indisoftpro/services/accounts";
import { attempt, readGate, writeGate, type GateResult } from "@/lib/tenant-gate";

export async function getAccountMastersAction(): Promise<
  GateResult<AccountGroupRow[]>
> {
  const gate = await readGate();
  return attempt(gate, "load your accounts", (scope) =>
    listAccountMasters(scope),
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
