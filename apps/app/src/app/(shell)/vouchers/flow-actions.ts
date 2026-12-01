"use server";

import { APP_URL } from "@indisoftpro/config/urls";
import { recordAdaptationSignalBackground } from "@indisoftpro/services/ai";
import {
  systemClock,
  type ReportScope,
} from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  peekNextVoucherNumber,
  validateGstVoucherNumber,
} from "@indisoftpro/kernel";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  createTransactionService,
  recordVoucherPaymentInTx,
  type FlowAccount,
  type FlowPreview,
  type FlowSubmission,
  type NewParty,
  type OpenBill,
  type PostedFlow,
  type TimelineEvent,
} from "@indisoftpro/services/transactions";

export type { TimelineEvent };
import {
  ENTRY_FLOWS,
  type EntryFlow,
  type FlowId,
} from "@indisoftpro/services/transactions/flows";
import { readGate, writeGate } from "@/lib/tenant-gate";
import type {
  CompanyInvoiceProfile,
  ReminderScheduleState,
} from "@/modules/transactions/components/entry-flow/types";
import { validateGstinChecksum } from "@/modules/transactions/components/entry-flow/indian-states";
import { scheduleVoucherRemindersInTx } from "@indisoftpro/services/reminders";
import type { ServerActionResult } from "./actions";

const pgSql = createSql();

/**
 * One service instance per process: it holds no tenant state, every call takes
 * the scope, and the scope always comes from the session — never the body.
 */
const service = createTransactionService();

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
  const gate = await writeGate("master:write");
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

async function scheduleRemindersForPostedFlow(
  scope: ReportScope,
  flow: EntryFlow,
  submission: FlowSubmission & { reminders?: ReminderScheduleState },
  posted: PostedFlow,
): Promise<void> {
  if (!submission.reminders || (flow.id !== "sale" && flow.id !== "purchase")) {
    return;
  }
  await withTenantTx(pgSql, scope.companyId, scope.userId, async (tx) => {
    let recipientEmail: string | null = null;
    let recipientPhone: string | null = null;
    if (
      submission.partyAccountId &&
      submission.partyAccountId !== "walk-in" &&
      submission.partyAccountId !== "owner"
    ) {
      const partyRows = await tx.execute<{
        email: string | null;
        phone: string | null;
      }>(sql`
          SELECT email, phone FROM account
          WHERE id = ${submission.partyAccountId}::uuid
            AND company_id = ${scope.companyId}::uuid
          LIMIT 1
        `);
      recipientEmail = partyRows[0]?.email ?? null;
      recipientPhone = partyRows[0]?.phone ?? null;
    }

    await scheduleVoucherRemindersInTx(tx, scope, {
      voucherId: posted.voucherId,
      voucherNumber: posted.voucherNumber,
      dueDate: submission.dueDate ?? null,
      enabled: submission.reminders!.enabled,
      rules: submission.reminders!.rules,
      recipientEmail,
      recipientPhone,
      repeatEveryDays: submission.reminders!.repeatEveryDays ?? null,
      autoEmailPdfOnPost: submission.reminders!.autoEmailPdfOnPost,
    });
  });
}

export async function postFlowAction(
  flowId: FlowId,
  submission: FlowSubmission & {
    reminders?: ReminderScheduleState;
  },
  options?: { draftVoucherId?: string; idempotencyKey?: string },
): Promise<ServerActionResult<PostedFlow>> {
  const gate = await writeGate("voucher:post");
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const flow = flowFor(flowId);
  if (!flow) {
    return { ok: false, error: "Unknown entry type.", code: "BAD_FLOW" };
  }
  const scopedKey = options?.idempotencyKey?.trim()
    ? `${gate.scope.companyId}:postFlow:${options.idempotencyKey.trim()}`
    : null;
  try {
    if (scopedKey) {
      const cached = await withTenantTx(
        pgSql,
        gate.scope.companyId,
        gate.scope.userId,
        async (tx) => {
          const rows = await tx.execute<{ response: string }>(sql`
            SELECT response
            FROM idempotency_key
            WHERE key = ${scopedKey}
              AND expires_at > NOW()
            LIMIT 1
          `);
          return rows[0]?.response ?? null;
        },
      );
      if (cached) {
        return { ok: true, data: JSON.parse(cached) as PostedFlow };
      }
    }

    const posted = await service.postFlow(
      gate.scope,
      { ...submission, flow },
      options,
    );
    await scheduleRemindersForPostedFlow(gate.scope, flow, submission, posted);

    if (scopedKey) {
      await withTenantTx(
        pgSql,
        gate.scope.companyId,
        gate.scope.userId,
        async (tx) => {
          await tx.execute(sql`
            INSERT INTO idempotency_key (key, response, expires_at)
            VALUES (
              ${scopedKey},
              ${JSON.stringify(posted)},
              NOW() + INTERVAL '24 hours'
            )
            ON CONFLICT (key) DO NOTHING
          `);
        },
      ).catch(() => undefined);
    }

    // Non-blocking background workflow & party habit learning (zero added latency)
    if (submission.partyAccountId) {
      if (submission.creditPeriodDays !== undefined) {
        recordAdaptationSignalBackground(gate.scope, {
          signalKind: "party_default",
          subjectKey: `party:${submission.partyAccountId}`,
          featureKey: "creditPeriodDays",
          candidateValue: String(submission.creditPeriodDays),
          candidateLabel: `${submission.creditPeriodDays} days credit term`,
          outcome: "observed",
        });
      }
      if (submission.tds?.sectionCode) {
        recordAdaptationSignalBackground(gate.scope, {
          signalKind: "party_default",
          subjectKey: `party:${submission.partyAccountId}`,
          featureKey: "defaultTdsSection",
          candidateValue: submission.tds.sectionCode,
          candidateLabel: `TDS ${submission.tds.sectionCode}`,
          outcome: "observed",
        });
      }
    }
    if (submission.roundOff && submission.roundOff !== "0.00" && submission.roundOff !== "0") {
      recordAdaptationSignalBackground(gate.scope, {
        signalKind: "workflow_habit",
        subjectKey: `flow:${flowId}`,
        featureKey: "rounding_mode",
        candidateValue: "auto_round_off",
        candidateLabel: "Round off invoice totals to ₹1",
        outcome: "observed",
      });
    }

    return {
      ok: true,
      data: posted,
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

export async function amendFlowAction(
  flowId: FlowId,
  originalVoucherId: string,
  submission: FlowSubmission & {
    reminders?: ReminderScheduleState;
  },
  options?: { idempotencyKey?: string },
): Promise<ServerActionResult<PostedFlow>> {
  const gate = await writeGate("voucher:reverse");
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const flow = flowFor(flowId);
  if (!flow) {
    return { ok: false, error: "Unknown entry type.", code: "BAD_FLOW" };
  }
  const scopedKey = options?.idempotencyKey?.trim()
    ? `${gate.scope.companyId}:amendFlow:${options.idempotencyKey.trim()}`
    : null;
  try {
    if (scopedKey) {
      const cached = await withTenantTx(
        pgSql,
        gate.scope.companyId,
        gate.scope.userId,
        async (tx) => {
          const rows = await tx.execute<{ response: string }>(sql`
            SELECT response
            FROM idempotency_key
            WHERE key = ${scopedKey}
              AND expires_at > NOW()
            LIMIT 1
          `);
          return rows[0]?.response ?? null;
        },
      );
      if (cached) {
        return { ok: true, data: JSON.parse(cached) as PostedFlow };
      }
    }

    const amended = await service.amendFlow(gate.scope, originalVoucherId, {
      ...submission,
      flow,
    });
    await scheduleRemindersForPostedFlow(gate.scope, flow, submission, amended);

    if (scopedKey) {
      await withTenantTx(
        pgSql,
        gate.scope.companyId,
        gate.scope.userId,
        async (tx) => {
          await tx.execute(sql`
            INSERT INTO idempotency_key (key, response, expires_at)
            VALUES (
              ${scopedKey},
              ${JSON.stringify(amended)},
              NOW() + INTERVAL '24 hours'
            )
            ON CONFLICT (key) DO NOTHING
          `);
        },
      ).catch(() => undefined);
    }

    return {
      ok: true,
      data: amended,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "This entry could not be amended.",
      code: "AMEND_FAILED",
    };
  }
}

export async function saveFlowDraftAction(
  flowId: FlowId,
  submission: FlowSubmission,
  voucherId?: string,
): Promise<ServerActionResult<{ voucherId: string }>> {
  const gate = await writeGate("voucher:draft");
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
          bankName: string | null;
          bankAccountNumber: string | null;
          bankIfsc: string | null;
          bankBranch: string | null;
          upiId: string | null;
          defaultTerms: string | null;
          defaultNotes: string | null;
          invoicePrefix: string | null;
          signatoryName: string | null;
          signatoryImageUrl: string | null;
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
            currency,
            bank_name AS "bankName",
            bank_account_number AS "bankAccountNumber",
            bank_ifsc AS "bankIfsc",
            bank_branch AS "bankBranch",
            upi_id AS "upiId",
            default_terms AS "defaultTerms",
            default_notes AS "defaultNotes",
            invoice_prefix AS "invoicePrefix",
            signatory_name AS "signatoryName",
            signatory_image_url AS "signatoryImageUrl"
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
          bankName: row.bankName,
          bankAccountNumber: row.bankAccountNumber,
          bankIfsc: row.bankIfsc,
          bankBranch: row.bankBranch,
          upiId: row.upiId,
          defaultTerms:
            row.defaultTerms ||
            "Payment is due within the agreed credit period.",
          defaultNotes: row.defaultNotes || "Thank you for your business.",
          invoicePrefix: row.invoicePrefix || "INV/26-27/",
          signatoryName: row.signatoryName || row.legalName,
          signatoryImageUrl: row.signatoryImageUrl,
        } satisfies CompanyInvoiceProfile;
      },
    );
    return { ok: true, data: profile };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not load company profile.",
      code: "COMPANY_PROFILE_FAILED",
    };
  }
}

export async function getInitialNumberingAction(
  voucherType: string,
  date?: string | null,
): Promise<ServerActionResult<{ nextNumber: string; seriesPrefix: string }>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const effectiveDate =
    date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : systemClock.today();

  try {
    const data = await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const nextNumber = await peekNextVoucherNumber(
          tx,
          gate.scope.companyId,
          voucherType,
          effectiveDate,
        );
        const match = /^(.+?)\d+$/.exec(nextNumber);
        const seriesPrefix = match?.[1] ?? nextNumber;
        return { nextNumber, seriesPrefix };
      },
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not load numbering series.",
      code: "NUMBERING_FAILED",
    };
  }
}

const companyProfileInputSchema = z.object({
  legalName: z
    .string()
    .trim()
    .min(1, "Legal business name is required.")
    .max(200),
  tradeName: z.string().trim().max(200).optional().nullable(),
  gstin: z.string().trim().max(15).optional().nullable(),
  pan: z.string().trim().max(10).optional().nullable(),
  stateCode: z.string().trim().max(2).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  email: z.string().trim().max(200).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  logoUrl: z.string().trim().max(800000).optional().nullable(),
  bankName: z.string().trim().max(100).optional().nullable(),
  bankAccountNumber: z.string().trim().max(50).optional().nullable(),
  bankIfsc: z.string().trim().max(20).optional().nullable(),
  bankBranch: z.string().trim().max(100).optional().nullable(),
  upiId: z.string().trim().max(100).optional().nullable(),
  signatoryName: z.string().trim().max(100).optional().nullable(),
  signatoryImageUrl: z.string().trim().max(200000).optional().nullable(),
  defaultTerms: z.string().trim().max(1000).optional().nullable(),
  defaultNotes: z.string().trim().max(1000).optional().nullable(),
});

export type UpdateCompanyInvoiceProfileInput = z.infer<
  typeof companyProfileInputSchema
>;

export async function saveCompanyInvoiceProfileAction(
  rawInput: UpdateCompanyInvoiceProfileInput,
): Promise<ServerActionResult<CompanyInvoiceProfile>> {
  const gate = await writeGate("settings:manage");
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
            logo_url = ${input.logoUrl === undefined ? sql`logo_url` : input.logoUrl},
            bank_name = ${input.bankName ?? null},
            bank_account_number = ${input.bankAccountNumber ?? null},
            bank_ifsc = ${input.bankIfsc ?? null},
            bank_branch = ${input.bankBranch ?? null},
            upi_id = ${input.upiId ?? null},
            signatory_name = ${input.signatoryName ?? null},
            signatory_image_url = ${input.signatoryImageUrl ?? null},
            default_terms = ${input.defaultTerms ?? null},
            default_notes = ${input.defaultNotes ?? null},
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
  date?: string | null,
): Promise<
  ServerActionResult<{
    unique: boolean;
    validFormat: boolean;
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

  const trimmed = voucherNumber.trim().toUpperCase();
  const effectiveDate =
    date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : systemClock.today();

  try {
    const data = await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const suggestedNext = await peekNextVoucherNumber(
          tx,
          gate.scope.companyId,
          flow.voucherType,
          effectiveDate,
        );

        if (!trimmed) {
          return {
            unique: true,
            validFormat: true,
            suggestedNext,
            conflictVoucherId: null,
          };
        }

        const validFormat = validateGstVoucherNumber(trimmed);

        const existing = await tx.execute<{ id: string }>(sql`
          SELECT id::text AS id
          FROM voucher
          WHERE company_id = ${gate.scope.companyId}::uuid
            AND voucher_type = ${flow.voucherType}
            AND LOWER(voucher_number) = LOWER(${trimmed})
            AND status = 'posted'
            AND is_cancelled = false
          LIMIT 1
        `);
        const conflictId = existing[0]?.id ?? null;
        if (conflictId && excludeVoucherId && conflictId === excludeVoucherId) {
          return {
            unique: true,
            validFormat,
            suggestedNext,
            conflictVoucherId: null,
          };
        }
        return {
          unique: !conflictId,
          validFormat,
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
        err instanceof Error ? err.message : "Could not verify voucher number.",
      code: "NUMBER_CHECK_FAILED",
    };
  }
}

export interface EntryPresetRow {
  id: string;
  flowId: string;
  name: string;
  description: string | null;
  isPinned: boolean;
  usageCount: number;
  payload: {
    partyAccountId?: string | null;
    supplyCategory?: string;
    taxInclusive?: boolean;
    narration?: string;
    terms?: string;
    templateId?: string;
    lines: Array<{
      description: string;
      quantity: string;
      rate: string;
      discount: string;
      stockItemId: string | null;
      taxRateId: string | null;
      hsnSac?: string;
      unit?: string;
    }>;
  };
}

export async function listEntryPresetsAction(
  flowId: FlowId,
): Promise<ServerActionResult<EntryPresetRow[]>> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    const rows = await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const result = await tx.execute<{
          id: string;
          flowId: string;
          name: string;
          description: string | null;
          isPinned: boolean;
          usageCount: number;
          payload: EntryPresetRow["payload"];
        }>(sql`
          SELECT
            id::text AS "id",
            flow_id AS "flowId",
            name,
            description,
            is_pinned AS "isPinned",
            usage_count AS "usageCount",
            payload
          FROM voucher_entry_preset
          WHERE company_id = ${gate.scope.companyId}::uuid
            AND flow_id = ${flowId}
          ORDER BY is_pinned DESC, usage_count DESC, updated_at DESC
          LIMIT 50
        `);
        return [...result];
      },
    );
    return { ok: true, data: rows };
  } catch {
    // If migration has not been run yet in local dev, degrade gracefully to empty list
    return { ok: true, data: [] };
  }
}

const saveEntryPresetInputSchema = z.object({
  flowId: z.string().min(1),
  name: z.string().trim().min(1, "Preset name is required.").max(120),
  description: z.string().trim().max(300).optional().nullable(),
  isPinned: z.boolean().optional().default(false),
  payload: z.object({
    partyAccountId: z.string().optional().nullable(),
    supplyCategory: z.string().optional(),
    taxInclusive: z.boolean().optional(),
    narration: z.string().optional(),
    terms: z.string().optional(),
    templateId: z.string().optional(),
    lines: z.array(
      z.object({
        description: z.string(),
        quantity: z.string(),
        rate: z.string(),
        discount: z.string(),
        stockItemId: z.string().nullable(),
        taxRateId: z.string().nullable(),
        hsnSac: z.string().optional(),
        unit: z.string().optional(),
      }),
    ),
  }),
});

export type SaveEntryPresetInput = z.infer<typeof saveEntryPresetInputSchema>;

export async function saveEntryPresetAction(
  rawInput: SaveEntryPresetInput,
): Promise<ServerActionResult<EntryPresetRow>> {
  const gate = await writeGate("voucher:draft");
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const parsed = saveEntryPresetInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid preset data.",
      code: "INVALID_PRESET",
    };
  }
  const input = parsed.data;
  try {
    const saved = await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        const rows = await tx.execute<{
          id: string;
          flowId: string;
          name: string;
          description: string | null;
          isPinned: boolean;
          usageCount: number;
          payload: EntryPresetRow["payload"];
        }>(sql`
          INSERT INTO voucher_entry_preset (
            company_id,
            flow_id,
            name,
            description,
            payload,
            is_pinned,
            created_by
          )
          VALUES (
            ${gate.scope.companyId}::uuid,
            ${input.flowId},
            ${input.name},
            ${input.description ?? null},
            ${JSON.stringify(input.payload)}::jsonb,
            ${input.isPinned},
            ${gate.scope.userId}
          )
          ON CONFLICT ON CONSTRAINT voucher_entry_preset_name
          DO UPDATE SET
            description = EXCLUDED.description,
            payload = EXCLUDED.payload,
            is_pinned = EXCLUDED.is_pinned,
            updated_at = NOW()
          RETURNING
            id::text AS "id",
            flow_id AS "flowId",
            name,
            description,
            is_pinned AS "isPinned",
            usage_count AS "usageCount",
            payload
        `);
        const row = rows[0];
        if (!row) throw new Error("Failed to save preset.");
        return row;
      },
    );
    return { ok: true, data: saved };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not save entry preset.",
      code: "PRESET_SAVE_FAILED",
    };
  }
}

export async function deleteEntryPresetAction(
  presetId: string,
): Promise<ServerActionResult<{ deleted: boolean }>> {
  const gate = await writeGate("voucher:draft");
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  try {
    await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) => {
        await tx.execute(sql`
          DELETE FROM voucher_entry_preset
          WHERE id = ${presetId}::uuid
            AND company_id = ${gate.scope.companyId}::uuid
        `);
      },
    );
    return { ok: true, data: { deleted: true } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not delete preset.",
      code: "PRESET_DELETE_FAILED",
    };
  }
}

const testCashfreeConnectionSchema = z.object({
  appId: z.string().trim().min(1, "App ID is required"),
  secretKey: z.string().trim().min(1, "Secret Key is required"),
  environment: z.enum(["sandbox", "production"]).default("sandbox"),
});

export async function testCashfreeConnectionAction(
  rawInput: z.infer<typeof testCashfreeConnectionSchema>,
): Promise<
  ServerActionResult<{
    verified: boolean;
    timestamp: string;
    message: string;
  }>
> {
  const gate = await writeGate("settings:manage");
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };

  const parsed = testCashfreeConnectionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid credentials format.",
      code: "INVALID_CREDENTIALS",
    };
  }

  const { appId, secretKey, environment } = parsed.data;

  // Enforce App ID format: cannot be an email
  if (appId.includes("@")) {
    return {
      ok: false,
      error:
        "App ID cannot be an email address. Use your Cashfree Client ID (e.g. CF123456... or TEST...).",
      code: "INVALID_APP_ID",
    };
  }

  const baseUrl =
    environment === "production"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";

  try {
    const res = await fetch(`${baseUrl}/orders?limit=1`, {
      method: "GET",
      headers: {
        "x-api-version": "2023-08-01",
        "x-client-id": appId,
        "x-client-secret": secretKey,
        Accept: "application/json",
      },
    });

    if (res.ok || res.status === 200) {
      const now = new Date().toISOString();
      return {
        ok: true,
        data: {
          verified: true,
          timestamp: now,
          message: `Connection successful (${environment === "production" ? "Production Live" : "Sandbox Test Mode"}).`,
        },
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        error: "Authentication failed. Check your App ID and Secret Key.",
        code: "AUTH_FAILED",
      };
    }

    const errText = await res.text();
    return {
      ok: false,
      error: `Cashfree returned HTTP ${res.status}: ${errText.slice(0, 100)}`,
      code: "CASHFREE_HTTP_ERROR",
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to connect to Cashfree endpoint.",
      code: "NETWORK_ERROR",
    };
  }
}

const recordManualPaymentSchema = z.object({
  voucherId: z.string().uuid().optional().nullable(),
  voucherNumber: z.string().min(1),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Invalid amount"),
  mode: z.enum(["cash", "bank", "upi", "cheque"]),
  date: z.string().min(1),
  reference: z.string().optional(),
  tdsDeducted: z.string().optional(),
  tdsSection: z.string().optional(),
  notes: z.string().optional(),
});

export async function recordManualPaymentAction(
  rawInput: z.infer<typeof recordManualPaymentSchema>,
): Promise<
  ServerActionResult<{
    recorded: boolean;
    message: string;
    receiptVoucherId: string;
    receiptVoucherNumber: string;
    linkStatus:
      | "active"
      | "partially_paid"
      | "paid"
      | "expired"
      | "cancelled"
      | null;
    totalPaidOnLink: string | null;
  }>
> {
  const gate = await writeGate("voucher:post");
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };

  const parsed = recordManualPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Invalid payment record request.",
      code: "INVALID_REQUEST",
    };
  }

  const { voucherId, voucherNumber, amount, mode, date, reference, notes } =
    parsed.data;

  try {
    const result = await withTenantTx(
      pgSql,
      gate.scope.companyId,
      gate.scope.userId,
      async (tx) =>
        recordVoucherPaymentInTx(tx, {
          companyId: gate.scope.companyId,
          userId: gate.scope.userId,
          voucherId,
          voucherNumber,
          amount,
          mode,
          date,
          reference,
          notes,
        }),
    );

    return {
      ok: true,
      data: {
        recorded: true,
        receiptVoucherId: result.receiptVoucherId,
        receiptVoucherNumber: result.receiptVoucherNumber,
        linkStatus: result.linkStatus,
        totalPaidOnLink: result.totalPaidOnLink,
        message: `Payment of ₹${result.paidAmount} posted via ${mode.toUpperCase()} (${result.receiptVoucherNumber})${reference ? ` (Ref: ${reference})` : ""}.`,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to record payment.",
      code: "DB_ERROR",
    };
  }
}

const createPaymentLinkSchema = z.object({
  voucherId: z.string().uuid().optional().nullable(),
  voucherNumber: z.string().trim().min(1),
  partyAccountId: z.string().uuid().optional().nullable(),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Invalid amount"),
  allowUpi: z.boolean().default(true),
  allowCards: z.boolean().default(true),
  allowNetbanking: z.boolean().default(true),
  appId: z.string().optional().nullable(),
  secretKey: z.string().optional().nullable(),
  environment: z.enum(["sandbox", "production"]).optional().nullable(),
});

export async function createVoucherPaymentLinkAction(
  rawInput: z.infer<typeof createPaymentLinkSchema>,
): Promise<
  ServerActionResult<{
    linkId: string;
    paymentUrl: string;
    status: "active" | "paid";
  }>
> {
  const gate = await writeGate("voucher:post");
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const parsed = createPaymentLinkSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid payment link request.",
      code: "INVALID_PAYMENT_LINK",
    };
  }

  const input = parsed.data;
  const appId = input.appId || process.env["CASHFREE_APP_ID"];
  const secretKey = input.secretKey || process.env["CASHFREE_SECRET_KEY"];
  const externalLinkId = `cf_${gate.scope.companyId.slice(0, 8)}_${Date.now()}`;
  const appBase = APP_URL;

  // If Cashfree credentials exist, attempt real Cashfree order/link creation
  if (appId && secretKey) {
    const isSandbox =
      (input.environment || (process.env["CASHFREE_ENV"] ?? "sandbox")) !==
      "production";
    const baseUrl = isSandbox
      ? "https://sandbox.cashfree.com/pg/links"
      : "https://api.cashfree.com/pg/links";

    try {
      const response = await fetch(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-client-id": appId,
          "x-client-secret": secretKey,
          "x-api-version": "2023-08-01",
        },
        body: JSON.stringify({
          link_id: externalLinkId,
          link_amount: Number(input.amount),
          link_currency: "INR",
          link_purpose: `Invoice ${input.voucherNumber}`,
        }),
      });

      if (response.ok) {
        const body = (await response.json()) as { link_url?: string };
        const paymentUrl = body.link_url ?? `${appBase}/pay/${externalLinkId}`;

        await withTenantTx(
          pgSql,
          gate.scope.companyId,
          gate.scope.userId,
          async (tx) => {
            await tx.execute(sql`
              INSERT INTO voucher_payment_link (
                company_id,
                voucher_id,
                voucher_number,
                party_account_id,
                provider,
                external_link_id,
                payment_url,
                amount,
                status,
                allow_upi,
                allow_cards,
                allow_netbanking,
                created_by
              )
              VALUES (
                ${gate.scope.companyId}::uuid,
                ${input.voucherId ?? null}::uuid,
                ${input.voucherNumber},
                ${input.partyAccountId ?? null}::uuid,
                'cashfree',
                ${externalLinkId},
                ${paymentUrl},
                ${input.amount}::numeric(18,2),
                'active',
                ${input.allowUpi},
                ${input.allowCards},
                ${input.allowNetbanking},
                ${gate.scope.userId}
              )
            `);
          },
        );

        return {
          ok: true,
          data: {
            linkId: externalLinkId,
            paymentUrl,
            status: "active",
          },
        };
      }
    } catch {
      // Fall through to hosted pay link
    }
  }

  // Fallback: Hosted Direct Pay page with static UPI QR / zero gateway cost
  const paymentUrl = `${appBase}/pay/${externalLinkId}`;
  await withTenantTx(
    pgSql,
    gate.scope.companyId,
    gate.scope.userId,
    async (tx) => {
      await tx.execute(sql`
        INSERT INTO voucher_payment_link (
          company_id,
          voucher_id,
          voucher_number,
          party_account_id,
          provider,
          external_link_id,
          payment_url,
          amount,
          status,
          allow_upi,
          allow_cards,
          allow_netbanking,
          created_by
        )
        VALUES (
          ${gate.scope.companyId}::uuid,
          ${input.voucherId ?? null}::uuid,
          ${input.voucherNumber},
          ${input.partyAccountId ?? null}::uuid,
          'direct',
          ${externalLinkId},
          ${paymentUrl},
          ${input.amount}::numeric(18,2),
          'active',
          ${input.allowUpi},
          ${input.allowCards},
          ${input.allowNetbanking},
          ${gate.scope.userId}
        )
      `);
    },
  );

  return {
    ok: true,
    data: {
      linkId: externalLinkId,
      paymentUrl,
      status: "active",
    },
  };
}

export async function getMessagingCapabilitiesAction(): Promise<
  ServerActionResult<{
    emailConfigured: boolean;
    whatsappConfigured: boolean;
    cashfreeConfigured: boolean;
  }>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  return {
    ok: true,
    data: {
      emailConfigured: Boolean(process.env["RESEND_API_KEY"]),
      whatsappConfigured: Boolean(process.env["WHATSAPP_API_TOKEN"]),
      cashfreeConfigured: Boolean(
        process.env["CASHFREE_APP_ID"] && process.env["CASHFREE_SECRET_KEY"],
      ),
    },
  };
}

export async function getLastVoucherForPartyAction(
  partyAccountId: string,
): Promise<
  ServerActionResult<{
    voucherNumber: string;
    date: string;
    items: Array<{
      description: string;
      quantity: string;
      unit: string;
      rate: string;
      discount: string;
      hsnSac: string;
      stockItemId: string | null;
      taxRateId: string | null;
    }>;
  } | null>
> {
  const gate = await readGate();
  if (!gate.ok) return { ok: false, error: gate.error, code: gate.code };
  const { companyId } = gate.scope;

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      partyAccountId,
    )
  ) {
    return { ok: true, data: null };
  }

  try {
    const vouchers = await pgSql`
      SELECT v.id, v.voucher_number, v.date::text as date
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id
      WHERE v.company_id = ${companyId}::uuid
        AND vl.account_id = ${partyAccountId}::uuid
        AND v.status = 'posted'
      ORDER BY v.date DESC, v.created_at DESC
      LIMIT 1
    `;
    if (!vouchers || vouchers.length === 0 || !vouchers[0]) {
      return { ok: true, data: null };
    }

    const v = vouchers[0];
    const stockLines = await pgSql<
      Array<{
        quantity: string | null;
        rate: string | null;
        stock_item_id: string | null;
        name: string | null;
        base_unit: string | null;
        hsn_sac: string | null;
      }>
    >`
      SELECT vsl.quantity::text as quantity, vsl.rate::text as rate,
             si.id as stock_item_id, si.name, si.base_unit, si.hsn_sac
      FROM voucher_stock_line vsl
      LEFT JOIN stock_item si ON si.id = vsl.stock_item_id
      WHERE vsl.company_id = ${companyId}::uuid
        AND vsl.voucher_id = ${v.id}::uuid
    `;

    const items = stockLines.map((sl) => ({
      description: sl.name || "Item",
      quantity: sl.quantity || "1",
      unit: sl.base_unit || "Nos",
      rate: sl.rate || "0.00",
      discount: "0.00",
      hsnSac: sl.hsn_sac || "",
      stockItemId: sl.stock_item_id || null,
      taxRateId: null,
    }));

    return {
      ok: true,
      data: {
        voucherNumber: v.voucher_number,
        date: v.date,
        items,
      },
    };
  } catch (err) {
    console.error("getLastVoucherForPartyAction error:", err);
    return { ok: true, data: null };
  }
}
