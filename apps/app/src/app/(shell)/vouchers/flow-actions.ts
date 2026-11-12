"use server";

import {
  financialYearOf,
  systemClock,
  type IsoDate,
  type Period,
  type ReportScope,
} from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { sql } from "drizzle-orm";
import { z } from "zod";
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
import type { CompanyInvoiceProfile } from "@/modules/transactions/components/entry-flow/types";
import { validateGstinChecksum } from "@/modules/transactions/components/entry-flow/indian-states";
import type { ServerActionResult } from "./actions";

const pgSql = createSql();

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

export async function getCompanyInvoiceProfileAction(): Promise<
  ServerActionResult<CompanyInvoiceProfile>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    const profile = await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const rows = await tx.execute<{
          id: string;
          legalName: string;
          tradeName: string | null;
          gstin: string | null;
          pan: string | null;
          stateCode: string | null;
          address: string | null;
          email: string | null;
          phone: string | null;
          logoUrl: string | null;
          currency: string;
        }>(sql`
          SELECT
            id::text AS "id",
            legal_name AS "legalName",
            trade_name AS "tradeName",
            gstin,
            pan,
            state_code AS "stateCode",
            address,
            email,
            phone,
            logo_url AS "logoUrl",
            currency
          FROM company
          WHERE id = ${gate.scope.companyId}::uuid
          LIMIT 1
        `);
        const row = rows[0];
        if (!row) {
          throw new Error("Company profile not found.");
        }
        return {
          ...row,
          bankName: null,
          bankAccountNumber: null,
          bankIfsc: null,
          upiId: null,
          defaultTerms: "Payment is due within the agreed credit period.",
          defaultNotes: "Thank you for your business.",
          invoicePrefix: "INV-",
          signatoryName: row.legalName,
        } satisfies CompanyInvoiceProfile;
      },
    );
    return { ok: true, data: profile };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not load company profile.",
      code: "COMPANY_PROFILE_FAILED",
    };
  }
}

const companyProfileInputSchema = z.object({
  legalName: z.string().trim().min(1, "Legal business name is required.").max(200),
  tradeName: z.string().trim().max(200).optional().nullable(),
  gstin: z.string().trim().max(15).optional().nullable(),
  pan: z.string().trim().max(10).optional().nullable(),
  stateCode: z.string().trim().max(2).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  email: z.string().trim().max(200).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  logoUrl: z.string().trim().max(2000).optional().nullable(),
});

export type UpdateCompanyInvoiceProfileInput = z.infer<
  typeof companyProfileInputSchema
>;

export async function saveCompanyInvoiceProfileAction(
  rawInput: UpdateCompanyInvoiceProfileInput,
): Promise<ServerActionResult<CompanyInvoiceProfile>> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };

  const parsed = companyProfileInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid business details.",
      code: "INVALID_INPUT",
    };
  }

  const input = parsed.data;
  const cleanedGstin = input.gstin ? input.gstin.trim().toUpperCase() : null;
  let derivedStateCode = input.stateCode ? input.stateCode.trim() : null;
  let derivedPan = input.pan ? input.pan.trim().toUpperCase() : null;

  if (cleanedGstin) {
    const gstCheck = validateGstinChecksum(cleanedGstin);
    if (!gstCheck.valid) {
      return {
        ok: false,
        error: gstCheck.error ?? "Invalid GSTIN.",
        code: "INVALID_GSTIN",
      };
    }
    if (gstCheck.stateCode) derivedStateCode = gstCheck.stateCode;
    if (gstCheck.pan && !derivedPan) derivedPan = gstCheck.pan;
  }

  try {
    await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        await tx.execute(sql`
          UPDATE company
          SET
            legal_name = ${input.legalName},
            trade_name = ${input.tradeName ?? null},
            gstin = ${cleanedGstin},
            pan = ${derivedPan},
            state_code = ${derivedStateCode},
            address = ${input.address ?? null},
            email = ${input.email ?? null},
            phone = ${input.phone ?? null},
            logo_url = COALESCE(${input.logoUrl ?? null}, logo_url),
            updated_at = NOW()
          WHERE id = ${gate.scope.companyId}::uuid
        `);

        await tx.execute(sql`
          INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
          VALUES (
            ${gate.scope.companyId}::uuid,
            ${gate.scope.userId},
            'update',
            'company',
            ${gate.scope.companyId},
            ${JSON.stringify({
              after: {
                legalName: input.legalName,
                gstin: cleanedGstin,
                stateCode: derivedStateCode,
              },
            })}::jsonb
          )
        `);
      },
    );

    return getCompanyInvoiceProfileAction();
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not save business information.",
      code: "COMPANY_SAVE_FAILED",
    };
  }
}

export async function checkVoucherNumberAction(
  flowId: FlowId,
  voucherNumber: string,
  excludeVoucherId?: string | null,
): Promise<
  ServerActionResult<{
    unique: boolean;
    suggestedNext: string;
    conflictVoucherId: string | null;
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const flow = flowFor(flowId);
  if (!flow) {
    return { ok: false, error: "Unknown entry type.", code: "BAD_FLOW" };
  }

  const trimmed = voucherNumber.trim();
  try {
    const data = await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const countRows = await tx.execute<{ total: string }>(sql`
          SELECT COUNT(*)::text AS total
          FROM voucher
          WHERE company_id = ${gate.scope.companyId}::uuid
            AND voucher_type = ${flow.voucherType}
        `);
        const nextNum = Number(countRows[0]?.total ?? "0") + 1;
        const prefixMap: Record<string, string> = {
          sales: "INV-",
          purchase: "BILL-",
          credit_note: "CN-",
          debit_note: "DN-",
          receipt: "RCT-",
          payment: "PMT-",
          contra: "CNT-",
          journal: "JRN-",
        };
        const prefix = prefixMap[flow.voucherType] ?? "VCH-";
        const suggestedNext = `${prefix}${String(nextNum).padStart(4, "0")}`;

        if (!trimmed) {
          return {
            unique: true,
            suggestedNext,
            conflictVoucherId: null,
          };
        }

        const existing = await tx.execute<{ id: string }>(sql`
          SELECT id::text AS id
          FROM voucher
          WHERE company_id = ${gate.scope.companyId}::uuid
            AND voucher_type = ${flow.voucherType}
            AND LOWER(voucher_number) = LOWER(${trimmed})
            AND status != 'cancelled'
          LIMIT 1
        `);
        const conflictId = existing[0]?.id ?? null;
        if (conflictId && excludeVoucherId && conflictId === excludeVoucherId) {
          return {
            unique: true,
            suggestedNext,
            conflictVoucherId: null,
          };
        }
        return {
          unique: !conflictId,
          suggestedNext,
          conflictVoucherId: conflictId,
        };
      },
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not verify voucher number.",
      code: "NUMBER_CHECK_FAILED",
    };
  }
}
