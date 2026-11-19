"use server";

import type { DuplicateMatchResult } from "@indisoftpro/contracts";
import {
  createChargeService,
  type ChargeMasterRow,
  type CreateChargeInput,
  type TdsTcsRegisterSummary,
  type UpdateChargeInput,
} from "@indisoftpro/services/charges";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const service = createChargeService();

export async function listChargesAction(
  direction?: "sale" | "purchase",
  includeInactive = false,
): Promise<GateResult<ChargeMasterRow[]>> {
  const gate = await readGate();
  return attempt(gate, "load additional charges", (scope) =>
    service.listCharges(scope, { direction, includeInactive }),
  );
}

export async function createChargeMasterAction(
  input: CreateChargeInput,
): Promise<GateResult<ChargeMasterRow>> {
  const gate = await writeGate();
  return attempt(gate, "create charge master", (scope) =>
    service.createCharge(scope, input),
  );
}

export async function updateChargeMasterAction(
  chargeId: string,
  input: UpdateChargeInput,
): Promise<GateResult<ChargeMasterRow>> {
  const gate = await writeGate();
  return attempt(gate, "update charge master", (scope) =>
    service.updateCharge(scope, chargeId, input),
  );
}

export async function checkDuplicateNameAction(input: {
  entity: "account" | "party" | "item" | "charge";
  name: string;
  side?: "debtor" | "creditor";
  excludeId?: string | null;
}): Promise<GateResult<DuplicateMatchResult>> {
  const gate = await readGate();
  return attempt(gate, "check for duplicates", (scope) =>
    service.checkDuplicates(scope, input),
  );
}

export async function listTdsTcsRegisterAction(
  from?: string,
  to?: string,
  kind?: "tds" | "tcs",
): Promise<GateResult<TdsTcsRegisterSummary>> {
  const gate = await readGate();
  return attempt(gate, "load TDS/TCS register", (scope) =>
    service.listTdsTcsRegister(scope, { from, to, kind }),
  );
}
