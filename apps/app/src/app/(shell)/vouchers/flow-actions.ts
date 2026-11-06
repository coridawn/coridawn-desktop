"use server";

import {
  financialYearOf,
  systemClock,
  type IsoDate,
  type Period,
  type ReportScope,
} from "@indisoftpro/contracts";
import {
  createTransactionService,
  type FlowAccount,
  type FlowPreview,
  type FlowSubmission,
  type NewParty,
  type OpenBill,
  type PostedFlow,
  type TimelineEvent,
} from "@indisoftpro/services/transactions";
import {
  ENTRY_FLOWS,
  type FlowId,
} from "@indisoftpro/services/transactions/flows";
import { reportScope, resolveTenant, type Tenant } from "@/lib/tenant-context";
import type { ServerActionResult } from "./actions";

/**
 * One service instance per process: it holds no tenant state, every call takes
 * the scope, and the scope always comes from the session — never the body.
 */
const service = createTransactionService();

function fyPeriod(): Period {
  const today = systemClock.today();
  const fy = financialYearOf(today);
  return {
    key: "this_fy",
    from: fy.from,
    to: today as IsoDate,
    compareFrom: null,
    compareTo: null,
  };
}

type Gate =
  | { ok: true; tenant: Tenant; scope: ReportScope }
  | { ok: false; error: string; code: string };

/** Read gate: signed-in member of one company. */
async function readGate(): Promise<Gate> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: BLOCK_MESSAGES[resolved.block],
      code: resolved.block.toUpperCase(),
    };
  }
  return {
    ok: true,
    tenant: resolved.tenant,
    scope: reportScope(resolved.tenant, fyPeriod()),
  };
}

/** Write gate: viewers may look but never record. */
async function writeGate(): Promise<Gate> {
  const gate = await readGate();
  if (!gate.ok) return gate;
  if (gate.tenant.role === "viewer") {
    return {
      ok: false,
      error: "View-only role cannot record or modify vouchers.",
      code: "ROLE_FORBIDDEN",
    };
  }
  return gate;
}

const BLOCK_MESSAGES: Record<
  "signed-out" | "no-company" | "not-a-member",
  string
> = {
  "signed-out": "You are signed out. Sign in to continue.",
  "no-company": "No company is attached to this account.",
  "not-a-member": "You are not a member of this company.",
};

/** The flow id arrives from the URL, so it is matched against the table, never trusted. */
function flowFor(id: FlowId) {
  return ENTRY_FLOWS.find((flow) => flow.id === id) ?? null;
}

export async function getFlowAccountsAction(): Promise<
  ServerActionResult<FlowAccount[]>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    return { ok: true, data: await service.listAccounts(gate.scope) };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not load your accounts.",
      code: "ACCOUNTS_FAILED",
    };
  }
}

export async function getOpenBillsAction(
  partyAccountId: string,
): Promise<ServerActionResult<OpenBill[]>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    return {
      ok: true,
      data: await service.listOpenBills(gate.scope, partyAccountId),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not load open bills.",
      code: "BILLS_FAILED",
    };
  }
}

export async function createPartyAction(
  party: NewParty,
): Promise<ServerActionResult<{ id: string; name: string }>> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    return { ok: true, data: await service.createParty(gate.scope, party) };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not create that party.",
      code: "PARTY_FAILED",
    };
  }
}

/**
 * Preview only: the amounts come from the same code path the post uses, so what
 * the owner sees is what the ledger gets. No rows are written here.
 */
export async function previewFlowAction(
  flowId: FlowId,
  submission: FlowSubmission,
): Promise<ServerActionResult<FlowPreview>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const flow = flowFor(flowId);
  if (!flow) {
    return { ok: false, error: "Unknown entry type.", code: "BAD_FLOW" };
  }
  try {
    return {
      ok: true,
      data: await service.previewFlow(gate.scope, {
        ...submission,
        flow,
      }),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not work out the tax.",
      code: "PREVIEW_FAILED",
    };
  }
}

export async function postFlowAction(
  flowId: FlowId,
  submission: FlowSubmission,
): Promise<ServerActionResult<PostedFlow>> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const flow = flowFor(flowId);
  if (!flow) {
    return { ok: false, error: "Unknown entry type.", code: "BAD_FLOW" };
  }
  try {
    return {
      ok: true,
      data: await service.postFlow(gate.scope, { ...submission, flow }),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "This entry could not be posted.",
      code: "POST_FAILED",
    };
  }
}

export async function saveFlowDraftAction(
  flowId: FlowId,
  submission: FlowSubmission,
  voucherId?: string,
): Promise<ServerActionResult<{ voucherId: string }>> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const flow = flowFor(flowId);
  if (!flow) {
    return { ok: false, error: "Unknown entry type.", code: "BAD_FLOW" };
  }
  try {
    return {
      ok: true,
      data: await service.saveFlowDraft(
        gate.scope,
        { ...submission, flow },
        voucherId,
      ),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "This draft could not be saved.",
      code: "DRAFT_FAILED",
    };
  }
}

export async function getTimelineAction(
  voucherId: string,
): Promise<ServerActionResult<TimelineEvent[]>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    return {
      ok: true,
      data: await service.getTimeline(gate.scope, voucherId),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not load this timeline.",
      code: "TIMELINE_FAILED",
    };
  }
}
