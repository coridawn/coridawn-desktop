"use server";

import { revalidatePath } from "next/cache";
import type { IsoDate } from "@coridawn/contracts";
import { recordAdaptationSignalBackground } from "@coridawn/services/ai";
import {
  createPartyService,
  validateGstin,
  type PartyInput,
  type PartyImportProblem,
  type PartyImportPreview,
  type PartyProfile,
  type PartyRow,
  type PartySide,
  type ReminderDraft,
} from "@coridawn/services/parties";
import {
  lookupBankIfsc,
  lookupGstin,
  trackVendorGstrCompliance,
  verifyBeneficiaryBankAccount,
  verifyPartyPan,
  verifyPartyUdyam,
  type BankAccountVerificationResult,
  type GstinLookupResult,
  type GstrComplianceVerification,
  type IfscLookupResult,
  type PanVerificationResult,
  type UdyamVerificationResult,
} from "@coridawn/services/gst";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";

const service = createPartyService();

function revalidatePartyPaths() {
  revalidatePath("/", "layout");
  revalidatePath("/parties");
  revalidatePath("/sales/customers");
  revalidatePath("/purchases/suppliers");
}

export type GstinCheck = ReturnType<typeof validateGstin>;

type PartyUpload = {
  name: string;
  text?: string;
  base64?: string;
};

function decodePartyUpload(upload: PartyUpload): {
  name: string;
  data: string | Buffer;
} {
  if (
    !upload ||
    typeof upload !== "object" ||
    typeof upload.name !== "string" ||
    upload.name.length > 255
  ) {
    throw new Error("Choose a CSV or .xlsx file to import.");
  }
  const hasText = typeof upload.text === "string";
  const hasBase64 = typeof upload.base64 === "string";
  if (hasText === hasBase64) {
    throw new Error("Choose a CSV or .xlsx file to import.");
  }

  let data: string | Buffer;
  if (hasText) {
    data = upload.text ?? "";
  } else {
    const base64 = upload.base64 ?? "";
    if (
      base64.length > 900_000 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        base64,
      )
    ) {
      throw new Error("The .xlsx file could not be read.");
    }
    data = Buffer.from(base64, "base64");
  }

  if (
    (typeof data === "string"
      ? Buffer.byteLength(data, "utf8")
      : data.byteLength) > 650_000
  ) {
    throw new Error("Party import files must be 650 KB or smaller.");
  }
  return { name: upload.name, data };
}

export async function previewPartiesAction(
  upload: PartyUpload,
): Promise<GateResult<PartyImportPreview>> {
  const gate = await readGate();
  return attempt(gate, "preview those parties", (scope) =>
    service.previewParties(scope, decodePartyUpload(upload)),
  );
}

export async function importPartiesAction(
  upload: PartyUpload,
): Promise<GateResult<{ inserted: number; problems: PartyImportProblem[] }>> {
  const gate = await writeGate("master:write");
  const res = await attempt(gate, "import those parties", (scope) =>
    service.importParties(scope, decodePartyUpload(upload)),
  );
  if (res.ok) revalidatePartyPaths();
  return res;
}

export async function getPartiesAction(
  side?: PartySide,
  search?: string,
  options?: { groupId?: string; includeSubgroups?: boolean },
): Promise<GateResult<{ rows: PartyRow[]; asOf: IsoDate }>> {
  const gate = await readGate();
  return attempt(gate, "load your parties", (scope) =>
    service
      .listParties(scope, {
        asOf: scope.period.to,
        search,
        side,
        groupId: options?.groupId,
        includeSubgroups: options?.includeSubgroups,
      })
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
  const gate = await writeGate("master:write");
  const res = await attempt(gate, "save that party", (scope, tenant) =>
    service.updateParty(scope, accountId, {
      ...input,
      enforceSoftAck: true,
      userRole: tenant.role,
    }),
  );
  if (res.ok) revalidatePartyPaths();
  if (res.ok && gate.ok) {
    if (
      res.data.creditPeriodDays !== null &&
      res.data.creditPeriodDays !== undefined
    ) {
      recordAdaptationSignalBackground(gate.scope, {
        signalKind: "party_default",
        subjectKey: `party:${res.data.accountId}`,
        featureKey: "creditPeriodDays",
        candidateValue: String(res.data.creditPeriodDays),
        candidateLabel: `${res.data.name}: ${res.data.creditPeriodDays} days`,
        outcome: "observed",
      });
    }
    if (res.data.defaultTdsSection) {
      recordAdaptationSignalBackground(gate.scope, {
        signalKind: "party_default",
        subjectKey: `party:${res.data.accountId}`,
        featureKey: "defaultTdsSection",
        candidateValue: res.data.defaultTdsSection,
        candidateLabel: `${res.data.name}: TDS ${res.data.defaultTdsSection}`,
        outcome: "observed",
      });
    }
  }
  return res;
}

export async function createPartyAction(
  side: PartySide,
  input: PartyInput,
): Promise<GateResult<PartyRow>> {
  const gate = await writeGate("master:write");
  const res = await attempt(gate, "create that party", (scope, tenant) =>
    service.createParty(scope, side, {
      ...input,
      enforceSoftAck: true,
      userRole: tenant.role,
    }),
  );
  if (res.ok) revalidatePartyPaths();
  if (res.ok && gate.ok) {
    if (
      res.data.creditPeriodDays !== null &&
      res.data.creditPeriodDays !== undefined
    ) {
      recordAdaptationSignalBackground(gate.scope, {
        signalKind: "party_default",
        subjectKey: `party:${res.data.accountId}`,
        featureKey: "creditPeriodDays",
        candidateValue: String(res.data.creditPeriodDays),
        candidateLabel: `${res.data.name}: ${res.data.creditPeriodDays} days`,
        outcome: "observed",
      });
    }
  }
  return res;
}

export async function checkGstinAction(
  gstin: string,
): Promise<GateResult<GstinCheck>> {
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
  const res = await attempt(gate, "save that reminder", (scope) =>
    service.createReminderDraft(scope, input),
  );
  if (res.ok) revalidatePartyPaths();
  return res;
}

export async function mergePartiesAction(input: {
  keepAccountId: string;
  mergeAccountId: string;
}): Promise<GateResult<{ movedBills: number }>> {
  const gate = await writeGate("master:write");
  const res = await attempt(gate, "merge those parties", (scope) =>
    service.mergeParties(scope, input),
  );
  if (res.ok) revalidatePartyPaths();
  return res;
}

export async function verifyPartyGstinLiveAction(input: {
  gstin: string;
  accountId?: string;
  forceRefresh?: boolean;
}): Promise<GateResult<GstinLookupResult>> {
  const gate = input.accountId
    ? await writeGate("master:write")
    : await readGate();
  return attempt(gate, "verify GSTIN", (scope) =>
    lookupGstin(scope, input.gstin, {
      accountId: input.accountId,
      forceRefresh: input.forceRefresh,
    }),
  );
}

export async function trackPartyGstrComplianceAction(input: {
  gstin: string;
  accountId?: string;
  financialYear?: string;
  forceRefresh?: boolean;
}): Promise<GateResult<GstrComplianceVerification>> {
  const gate = input.accountId
    ? await writeGate("master:write")
    : await readGate();
  return attempt(gate, "check GSTR filing status", (scope) =>
    trackVendorGstrCompliance(scope, input.gstin, {
      accountId: input.accountId,
      financialYear: input.financialYear,
      forceRefresh: input.forceRefresh,
    }),
  );
}

export async function verifyPartyPanLiveAction(input: {
  pan: string;
  nameAsPerPan?: string;
  accountId?: string;
  forceRefresh?: boolean;
}): Promise<GateResult<PanVerificationResult>> {
  const gate = input.accountId
    ? await writeGate("master:write")
    : await readGate();
  return attempt(gate, "verify PAN", (scope) => verifyPartyPan(scope, input));
}

export async function verifyPartyUdyamLiveAction(input: {
  udyamNumber: string;
  claimedCategory?: "micro" | "small" | "medium" | null;
  accountId?: string;
  forceRefresh?: boolean;
}): Promise<GateResult<UdyamVerificationResult>> {
  const gate = input.accountId
    ? await writeGate("master:write")
    : await readGate();
  return attempt(gate, "verify Udyam registration", (scope) =>
    verifyPartyUdyam(scope, input),
  );
}

export async function lookupPartyBankIfscAction(input: {
  ifsc: string;
  forceRefresh?: boolean;
}): Promise<GateResult<IfscLookupResult>> {
  const gate = await readGate();
  return attempt(gate, "lookup IFSC details", (scope) =>
    lookupBankIfsc(scope, input.ifsc, { forceRefresh: input.forceRefresh }),
  );
}

export async function verifyPartyBankAccountAction(input: {
  ifsc: string;
  accountNumber: string;
  expectedName?: string;
  accountId?: string;
  mode?: "penniless" | "pennydrop";
  forceRefresh?: boolean;
}): Promise<GateResult<BankAccountVerificationResult>> {
  const gate = input.accountId
    ? await writeGate("master:write")
    : await readGate();
  return attempt(gate, "verify beneficiary bank account", (scope) =>
    verifyBeneficiaryBankAccount(scope, input),
  );
}
