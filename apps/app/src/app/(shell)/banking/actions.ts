"use server";

import { revalidatePath } from "next/cache";
import type { Period, ReportScope } from "@coridawn/contracts";
import {
  createBankService,
  type BankAccountInput,
  type BankAccountRow,
  type BankMapping,
  type BankReconciliation,
  type BankRow,
  type MatchSuggestion,
  type PreviewResult,
} from "@coridawn/services/bank";
import {
  lookupBankIfsc,
  verifyBeneficiaryBankAccount,
  type BankAccountVerificationResult,
  type IfscLookupResult,
} from "@coridawn/services/gst";
import { authorize, type Permission } from "@coridawn/services/security";
import type { Tenant } from "@/lib/tenant-context";
import { reportScope } from "@/lib/tenant-context";
import { readGate, writeGate as sharedWriteGate } from "@/lib/tenant-gate";
import type { ServerActionResult } from "../vouchers/actions";

const bank = createBankService();

type Gate =
  | { ok: true; tenant: Tenant; scope: ReportScope }
  | { ok: false; error: string; code: string };

function periodOf(): Period {
  const today = new Date().toISOString().slice(0, 10);
  return { key: "custom", from: today, to: today };
}

async function gate(
  write: boolean,
  requiredPermission?: Permission,
): Promise<Gate> {
  const res = write
    ? await sharedWriteGate(requiredPermission ?? "voucher:post")
    : await readGate();
  if (!res.ok) return res;
  return {
    ok: true,
    tenant: res.tenant,
    scope: reportScope(res.tenant, periodOf()),
  };
}

import { sanitizeActionError } from "@/lib/safe-error";

function failure(error: unknown, fallback: string, code: string) {
  return {
    ok: false as const,
    error: sanitizeActionError(error, fallback, code),
    code,
  };
}

export type BankOverview = {
  accounts: BankAccountRow[];
  rows: BankRow[];
  reconciliation: BankReconciliation[];
  canWrite: boolean;
};

export async function getBankOverviewAction(): Promise<
  ServerActionResult<BankOverview>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const [accounts, rows, reconciliation] = await Promise.all([
      bank.listAccounts(access.scope),
      bank.listRows(access.scope),
      bank.reconciliation(access.scope),
    ]);
    return {
      ok: true,
      data: {
        accounts,
        rows,
        reconciliation,
        canWrite: authorize(access.tenant.role, "voucher:post").allowed,
      },
    };
  } catch (error) {
    return failure(error, "Bank data could not be read.", "READ_FAILED");
  }
}

export async function createBankAccountAction(
  input: BankAccountInput,
): Promise<ServerActionResult<{ id: string }>> {
  const access = await gate(true, "master:write");
  if (!access.ok) return access;
  try {
    const data = await bank.createAccount(access.scope, input);
    revalidatePath("/banking");
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "The bank account could not be saved.",
      "CREATE_FAILED",
    );
  }
}

export async function updateBankAccountAction(
  accountId: string,
  input: Partial<BankAccountInput>,
): Promise<ServerActionResult<BankAccountRow>> {
  const access = await gate(true, "master:write");
  if (!access.ok) return access;
  try {
    const data = await bank.updateAccount(access.scope, accountId, input);
    revalidatePath("/banking");
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "The bank account could not be updated.",
      "UPDATE_FAILED",
    );
  }
}

export async function deleteBankAccountAction(
  accountId: string,
): Promise<ServerActionResult<{ blocked: boolean; reason?: string }>> {
  const access = await gate(true, "master:write");
  if (!access.ok) return access;
  try {
    const res = await bank.deleteAccount(access.scope, accountId);
    revalidatePath("/banking");
    return {
      ok: true,
      data: res.blocked
        ? { blocked: true, reason: res.reason }
        : { blocked: false },
    };
  } catch (error) {
    return failure(
      error,
      "The bank account could not be deleted.",
      "DELETE_FAILED",
    );
  }
}

type UploadInput = { name: string; text?: string; base64?: string };

function fileData(file: UploadInput): string | Buffer {
  if (file.base64) return Buffer.from(file.base64, "base64");
  if (typeof file.text === "string") return file.text;
  throw new Error("Choose a file first.");
}

export async function previewStatementAction(
  accountId: string,
  file: UploadInput,
  mapping?: BankMapping,
): Promise<ServerActionResult<PreviewResult & { mapping: BankMapping }>> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const data = await bank.preview(
      access.scope,
      accountId,
      {
        name: file.name,
        data: fileData(file),
      },
      mapping,
    );
    return { ok: true, data };
  } catch (error) {
    return failure(error, "The file could not be read.", "PREVIEW_FAILED");
  }
}

export async function importStatementAction(
  accountId: string,
  file: UploadInput,
  mapping: BankMapping,
): Promise<
  ServerActionResult<{
    inserted: number;
    skipped: number;
    problems: PreviewResult["problems"];
  }>
> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await bank.importStatement(
      access.scope,
      accountId,
      { name: file.name, data: fileData(file) },
      mapping,
    );
    revalidatePath("/banking");
    return {
      ok: true,
      data: {
        inserted: data.inserted,
        skipped: data.skipped,
        problems: data.problems,
      },
    };
  } catch (error) {
    return failure(
      error,
      "The statement could not be imported.",
      "IMPORT_FAILED",
    );
  }
}

export async function suggestMatchesAction(
  rowId: string,
): Promise<ServerActionResult<MatchSuggestion[]>> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    return { ok: true, data: await bank.suggest(access.scope, rowId) };
  } catch (error) {
    return failure(error, "Matches could not be read.", "READ_FAILED");
  }
}

export async function confirmMatchAction(
  rowId: string,
  voucherId: string,
): Promise<ServerActionResult<{ voucherId: string; voucherNumber: string }>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await bank.confirmMatch(access.scope, rowId, voucherId);
    revalidatePath("/banking");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "The match could not be confirmed.", "MATCH_FAILED");
  }
}

export async function rejectMatchAction(
  rowId: string,
  voucherId: string,
): Promise<ServerActionResult<null>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    await bank.rejectMatch(access.scope, rowId, voucherId);
    revalidatePath("/banking");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The suggestion could not be rejected.",
      "UPDATE_FAILED",
    );
  }
}

export async function ignoreBankRowAction(
  rowId: string,
): Promise<ServerActionResult<null>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    await bank.ignoreRow(access.scope, rowId);
    revalidatePath("/banking");
    return { ok: true, data: null };
  } catch (error) {
    return failure(error, "The line could not be ignored.", "UPDATE_FAILED");
  }
}

export async function bankCategorySuggestionAction(
  rowId: string,
): Promise<
  ServerActionResult<{ accountId: string; accountName: string } | null>
> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    return {
      ok: true,
      data: await bank.categorySuggestion(access.scope, rowId),
    };
  } catch (error) {
    return failure(error, "Categories could not be read.", "READ_FAILED");
  }
}

export async function teachBankRuleAction(
  pattern: string,
  accountId: string,
): Promise<ServerActionResult<{ id: string }>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await bank.teachRule(access.scope, pattern, accountId);
    revalidatePath("/banking");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "The rule could not be saved.", "CREATE_FAILED");
  }
}

export async function setBankCategoryAction(
  rowId: string,
  accountId: string,
): Promise<ServerActionResult<null>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    await bank.setCategory(access.scope, rowId, accountId);
    revalidatePath("/banking");
    return { ok: true, data: null };
  } catch (error) {
    return failure(error, "The category could not be set.", "UPDATE_FAILED");
  }
}

export async function lookupIfscAction(input: {
  ifsc: string;
  forceRefresh?: boolean;
}): Promise<ServerActionResult<IfscLookupResult>> {
  const access = await gate(false);
  if (!access.ok) return access;
  try {
    const data = await lookupBankIfsc(access.scope, input.ifsc, {
      forceRefresh: input.forceRefresh,
    });
    return { ok: true, data };
  } catch (error) {
    return failure(error, "IFSC lookup failed.", "IFSC_LOOKUP_FAILED");
  }
}

export async function verifyBankAccountAction(input: {
  ifsc: string;
  accountNumber: string;
  expectedName?: string;
  mode?: "penniless" | "pennydrop";
  forceRefresh?: boolean;
}): Promise<ServerActionResult<BankAccountVerificationResult>> {
  const access = await gate(true);
  if (!access.ok) return access;
  try {
    const data = await verifyBeneficiaryBankAccount(access.scope, input);
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "Bank account verification failed.",
      "BANK_VERIFY_FAILED",
    );
  }
}
