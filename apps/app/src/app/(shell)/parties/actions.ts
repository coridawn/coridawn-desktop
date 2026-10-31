"use server";

import type { IsoDate } from "@indisoftpro/contracts";
import {
  createPartyService,
  validateGstin,
  type PartyInput,
  type PartyProfile,
  type PartyRow,
  type PartySide,
  type ReminderDraft,
} from "@indisoftpro/services/parties";
import { attempt, readGate, writeGate, type GateResult } from "@/lib/tenant-gate";

const service = createPartyService();

export type GstinCheck = ReturnType<typeof validateGstin>;

export async function getPartiesAction(
  side?: PartySide,
  search?: string,
): Promise<GateResult<{ rows: PartyRow[]; asOf: IsoDate }>> {
  const gate = await readGate();
  return attempt(gate, "load your parties", (scope) =>
    service
      .listParties(scope, { asOf: scope.period.to, search, side })
      .then((rows) => ({ rows, asOf: scope.period.to })),
  );
}

/** One party: profile, ledger entries and the reminder drafts already made. */
export async function getPartyViewAction(
  accountId: string,
): Promise<GateResult<{ profile: PartyProfile; drafts: ReminderDraft[] }>> {
  const gate = await readGate();
  return attempt(gate, "load that party", async (scope) => ({
    profile: await service.getParty(scope, accountId, {
      asOf: scope.period.to,
    }),
    drafts: await service.listReminderDrafts(scope, accountId),
  }));
}

export async function savePartyAction(
  accountId: string,
  input: PartyInput,
): Promise<GateResult<PartyRow>> {
  const gate = await writeGate();
  return attempt(gate, "save that party", (scope) =>
    service.updateParty(scope, accountId, input),
  );
}

export async function checkGstinAction(gstin: string): Promise<GateResult<GstinCheck>> {
  const gate = await readGate();
  return attempt(gate, "check that GSTIN", async () => validateGstin(gstin));
}

/**
 * Only ever stores a draft. Nothing is sent from this app until the owner
 * approves it somewhere else, which is why there is no send action here.
 */
export async function saveReminderDraftAction(input: {
  partyAccountId: string;
  channel: ReminderDraft["channel"];
  subject?: string | null;
  body: string;
}): Promise<GateResult<ReminderDraft>> {
  const gate = await writeGate();
  return attempt(gate, "save that reminder", (scope) =>
    service.createReminderDraft(scope, input),
  );
}

export async function mergePartiesAction(input: {
  keepAccountId: string;
  mergeAccountId: string;
}): Promise<GateResult<{ movedBills: number }>> {
  const gate = await writeGate();
  return attempt(gate, "merge those parties", (scope) =>
    service.mergeParties(scope, input),
  );
}
