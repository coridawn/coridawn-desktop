"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import { authorize, type Permission } from "@coridawn/services/security";
import type { IsoDate, Period, ReportScope } from "@coridawn/contracts";
import {
  bulkVerifyPartyGstins,
  createEInvoiceService,
  createEwayService,
  createGstService,
  getComplianceCalendar,
  getMsme43BhTracker,
  listGstr2bRuns,
  lookupGstin,
  reconcileGstr2bJson,
  refreshVendorComplianceBatch,
  resolveEInvoiceProviderForCompany,
  resolveEwayProviderForCompany,
  trackVendorGstrCompliance,
  verifyPartyPan,
  type BulkGstinVerifyReport,
  type ComplianceCalendarItem,
  type EInvoiceRecord,
  type EwayRecord,
  type GstSettings,
  type GstSummary,
  type GstinLookupResult,
  type Gstr2bReconciliationResult,
  type GstrComplianceVerification,
  type InvoiceRow,
  type Msme43BhSummary,
  type PanVerificationResult,
  type SaveGstSettingsInput,
  type TaxRateRecord,
  type VendorComplianceBatchResult,
} from "@coridawn/services/gst";
import { exportFullTallyXml } from "@coridawn/services";
import type { Tenant } from "@/lib/tenant-context";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import type { ServerActionResult } from "../vouchers/actions";

const pgClient = createSql();

const gst = createGstService();
const eInvoice = createEInvoiceService();
const eway = createEwayService();

const BLOCK_MESSAGES: Record<
  "signed-out" | "no-company" | "not-a-member",
  string
> = {
  "signed-out": "You are signed out. Sign in to continue.",
  "no-company": "No company is attached to this account.",
  "not-a-member": "You are not a member of this company.",
};

type Gate =
  | { ok: true; tenant: Tenant; scope: ReportScope }
  | { ok: false; error: string; code: string };

function periodOf(from: string, to: string): Period {
  return { key: "custom", from, to };
}

/** Reads need a member; writes refuse read-only roles plus check optional granular RBAC permission. */
async function gate(
  write: boolean,
  from: string,
  to: string,
  requiredPermission?: Permission,
): Promise<Gate> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: BLOCK_MESSAGES[resolved.block],
      code: resolved.block.toUpperCase(),
    };
  }
  if (
    write &&
    (resolved.tenant.role === "viewer" || resolved.tenant.role === "ca_auditor")
  ) {
    return {
      ok: false,
      error: "Read-only role cannot change tax records.",
      code: "ROLE_FORBIDDEN",
    };
  }
  if (requiredPermission) {
    const check = authorize(resolved.tenant.role, requiredPermission);
    if (!check.allowed) {
      return {
        ok: false,
        error:
          check.reason ?? "You do not have permission for this tax action.",
        code: "ROLE_FORBIDDEN",
      };
    }
  }
  return {
    ok: true,
    tenant: resolved.tenant,
    scope: reportScope(resolved.tenant, periodOf(from, to)),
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

export async function getGstSummaryAction(
  from: string,
  to: string,
): Promise<ServerActionResult<GstSummary>> {
  const checked = await gate(false, from, to);
  if (!checked.ok) return checked;
  try {
    return { ok: true, data: await gst.getSummary(checked.scope, from, to) };
  } catch (error) {
    return failure(
      error,
      "The tax summary could not be read.",
      "SUMMARY_FAILED",
    );
  }
}

export async function getTaxRatesAction(): Promise<
  ServerActionResult<TaxRateRecord[]>
> {
  const checked = await gate(false, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    return { ok: true, data: await gst.listRates(checked.scope) };
  } catch (error) {
    return failure(error, "Tax rates could not be read.", "RATES_FAILED");
  }
}

export async function addTaxRateAction(input: {
  label: string;
  rate: string;
  cess: string;
  hsnSac: string | null;
  sourceUrl: string | null;
  effectiveFrom: string;
}): Promise<ServerActionResult<{ id: string }>> {
  const checked = await gate(true, input.effectiveFrom, input.effectiveFrom);
  if (!checked.ok) return checked;
  try {
    const created = await gst.addRate(checked.scope, input);
    revalidatePath("/gst/rates");
    return { ok: true, data: created };
  } catch (error) {
    return failure(
      error,
      "The tax rate could not be saved.",
      "RATE_SAVE_FAILED",
    );
  }
}

export async function verifyTaxRateAction(
  id: string,
  verified: boolean,
): Promise<ServerActionResult<null>> {
  const checked = await gate(true, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    await gst.markVerified(checked.scope, id, verified);
    revalidatePath("/gst/rates");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The rate could not be updated.",
      "RATE_UPDATE_FAILED",
    );
  }
}

export async function updateTaxRateAction(
  id: string,
  input: {
    label?: string;
    rate?: string;
    cess?: string;
    hsnSac?: string | null;
    sourceUrl?: string | null;
    effectiveFrom?: string;
    isReverseCharge?: boolean;
    isActive?: boolean;
  },
): Promise<ServerActionResult<null>> {
  const checked = await gate(true, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    await gst.updateRate(checked.scope, id, input);
    revalidatePath("/gst/rates");
    revalidatePath("/gst");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The tax rate could not be updated.",
      "RATE_UPDATE_FAILED",
    );
  }
}

export async function deleteTaxRateAction(
  id: string,
): Promise<ServerActionResult<{ blocked: boolean; reason?: string }>> {
  const checked = await gate(true, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    const res = await gst.deleteRate(checked.scope, id);
    revalidatePath("/gst/rates");
    revalidatePath("/gst");
    return {
      ok: true,
      data: res.blocked
        ? { blocked: true, reason: res.reason }
        : { blocked: false },
    };
  } catch (error) {
    return failure(
      error,
      "The tax rate could not be deleted.",
      "RATE_DELETE_FAILED",
    );
  }
}

export async function getGstSettingsAction(): Promise<
  ServerActionResult<GstSettings>
> {
  const checked = await gate(false, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    return { ok: true, data: await gst.getSettingsWithGsp(checked.scope) };
  } catch (error) {
    return failure(error, "Tax settings could not be read.", "SETTINGS_FAILED");
  }
}

export async function saveGstSettingsAction(
  input: SaveGstSettingsInput,
): Promise<ServerActionResult<null>> {
  const checked = await gate(true, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    await gst.saveSettings(checked.scope, input);
    revalidatePath("/gst/settings");
    revalidatePath("/gst/e-invoices");
    revalidatePath("/gst");
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "Tax settings could not be saved.",
      "SETTINGS_SAVE_FAILED",
    );
  }
}

export async function listInvoicesAction(
  from: string,
  to: string,
): Promise<ServerActionResult<InvoiceRow[]>> {
  const checked = await gate(false, from, to);
  if (!checked.ok) return checked;
  try {
    return { ok: true, data: await gst.listInvoices(checked.scope, from, to) };
  } catch (error) {
    return failure(error, "Invoices could not be read.", "INVOICES_FAILED");
  }
}

export async function generateEInvoiceAction(
  voucherId: string,
): Promise<ServerActionResult<EInvoiceRecord>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  try {
    const provider = await resolveEInvoiceProviderForCompany(checked.scope);
    const service = createEInvoiceService(provider);
    const record = await service.generate(checked.scope, voucherId);
    revalidatePath("/gst/e-invoices");
    revalidatePath(`/vouchers/${voucherId}`);
    return { ok: true, data: record };
  } catch (error) {
    revalidatePath("/gst/e-invoices");
    return failure(
      error,
      "The e-invoice could not be generated.",
      "EINVOICE_FAILED",
    );
  }
}

export async function cancelEInvoiceAction(
  voucherId: string,
  reason: string,
): Promise<ServerActionResult<null>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  try {
    const provider = await resolveEInvoiceProviderForCompany(checked.scope);
    const service = createEInvoiceService(provider);
    await service.cancel(checked.scope, voucherId, reason);
    revalidatePath("/gst/e-invoices");
    revalidatePath(`/vouchers/${voucherId}`);
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The e-invoice could not be cancelled.",
      "EINVOICE_CANCEL_FAILED",
    );
  }
}

/**
 * Retry queue in one action: every sales invoice in the period that is not
 * already generated or cancelled is attempted once. Each voucher is its own
 * request to the provider, and a failure is recorded for that voucher only.
 */
export async function bulkGenerateEInvoicesAction(
  from: string,
  to: string,
): Promise<
  ServerActionResult<{ generated: number; failed: number; errors: string[] }>
> {
  const checked = await gate(true, from, to);
  if (!checked.ok) return checked;
  try {
    const provider = await resolveEInvoiceProviderForCompany(checked.scope);
    const service = createEInvoiceService(provider);
    const invoices = await gst.listInvoices(checked.scope, from, to);
    const pending = invoices.filter(
      (invoice) =>
        invoice.status !== "generated" && invoice.status !== "cancelled",
    );
    let generated = 0;
    const errors: string[] = [];
    for (const invoice of pending) {
      try {
        await service.generate(checked.scope, invoice.voucherId);
        generated += 1;
      } catch (error) {
        errors.push(
          `${invoice.voucherNumber}: ${
            error instanceof Error ? error.message : "failed"
          }`,
        );
      }
    }
    revalidatePath("/gst/e-invoices");
    return {
      ok: true,
      data: { generated, failed: errors.length, errors: errors.slice(0, 5) },
    };
  } catch (error) {
    return failure(error, "The retry queue could not run.", "BULK_FAILED");
  }
}

export async function getEInvoicePanelAction(voucherId: string): Promise<
  ServerActionResult<{
    record: EInvoiceRecord | null;
    eway: EwayRecord | null;
    einvoiceApplicable: boolean;
    ewayApplicable: boolean;
    gspConnected: boolean;
    irpConfigured: boolean;
    sandboxMode: "auto" | "sandbox" | "mock";
  }>
> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const [record, bill, settings] = await Promise.all([
      eInvoice.get(checked.scope, voucherId),
      eway.get(checked.scope, voucherId),
      gst.getSettingsWithGsp(checked.scope),
    ]);
    return {
      ok: true,
      data: {
        record,
        eway: bill,
        einvoiceApplicable: settings.einvoiceApplicable,
        ewayApplicable: settings.ewayApplicable,
        gspConnected: Boolean(settings.sandboxPlatformConfigured),
        irpConfigured: Boolean(settings.irpUsername && settings.irpPasswordSet),
        sandboxMode: settings.sandboxMode ?? "auto",
      },
    };
  } catch (error) {
    return failure(
      error,
      "The tax status could not be read.",
      "EINVOICE_READ_FAILED",
    );
  }
}

export async function generateEwayAction(
  voucherId: string,
  transporterName: string,
  vehicleNumber: string,
): Promise<ServerActionResult<EwayRecord>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  try {
    const provider = await resolveEwayProviderForCompany(checked.scope);
    const service = createEwayService(provider);
    const record = await service.generate(checked.scope, voucherId, {
      transporterName,
      vehicleNumber,
    });
    revalidatePath("/gst/e-invoices");
    revalidatePath(`/vouchers/${voucherId}`);
    return { ok: true, data: record };
  } catch (error) {
    return failure(
      error,
      "The e-way bill could not be generated.",
      "EWAY_FAILED",
    );
  }
}

export async function cancelEwayAction(
  voucherId: string,
): Promise<ServerActionResult<null>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  try {
    await eway.cancel(checked.scope, voucherId);
    revalidatePath("/gst/e-invoices");
    revalidatePath(`/vouchers/${voucherId}`);
    return { ok: true, data: null };
  } catch (error) {
    return failure(
      error,
      "The e-way bill could not be cancelled.",
      "EWAY_CANCEL_FAILED",
    );
  }
}

export async function lookupGstinAction(input: {
  gstin: string;
  forceRefresh?: boolean;
}): Promise<ServerActionResult<GstinLookupResult>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await lookupGstin(checked.scope, input.gstin, {
      forceRefresh: input.forceRefresh,
    });
    return { ok: true, data };
  } catch (error) {
    return failure(error, "GSTIN lookup failed.", "GSTIN_LOOKUP_FAILED");
  }
}

export async function bulkVerifyPartyGstinsAction(): Promise<
  ServerActionResult<BulkGstinVerifyReport>
> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await bulkVerifyPartyGstins(checked.scope);
    revalidatePath("/parties");
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "Bulk GSTIN verification failed.",
      "GSTIN_BULK_FAILED",
    );
  }
}

export async function getMsmeTrackerAction(
  asOf?: string,
): Promise<ServerActionResult<Msme43BhSummary>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await getMsme43BhTracker(
      checked.scope,
      asOf ? (asOf as IsoDate) : undefined,
    );
    return { ok: true, data };
  } catch (error) {
    return failure(error, "MSME tracker could not be loaded.", "MSME_FAILED");
  }
}

export async function getComplianceCalendarAction(input?: {
  year?: number;
  month?: number;
}): Promise<
  ServerActionResult<{
    year: number;
    month: number;
    items: ComplianceCalendarItem[];
  }>
> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await getComplianceCalendar(
      checked.scope,
      input?.year,
      input?.month,
    );
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "Compliance calendar could not be loaded.",
      "CALENDAR_FAILED",
    );
  }
}

export async function reconcileGstr2bAction(input: {
  returnPeriod: string;
  fileName?: string;
  rawJson: string;
}): Promise<ServerActionResult<Gstr2bReconciliationResult>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await reconcileGstr2bJson(checked.scope, input);
    revalidatePath("/gst/compliance");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "GSTR-2B reconciliation failed.", "GSTR2B_FAILED");
  }
}

export async function listGstr2bRunsAction() {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await listGstr2bRuns(checked.scope);
    return { ok: true as const, data };
  } catch (error) {
    return failure(
      error,
      "Could not load GSTR-2B history.",
      "GSTR2B_LIST_FAILED",
    );
  }
}

export async function exportTallyXmlAction(input: {
  fromDate: string;
  toDate: string;
}): Promise<ServerActionResult<string>> {
  const checked = await gate(false, input.fromDate, input.toDate, "gst:export");
  if (!checked.ok) return checked;
  try {
    const xml = await exportFullTallyXml(checked.scope, {
      fromDate: input.fromDate as IsoDate,
      toDate: input.toDate as IsoDate,
    });
    return { ok: true, data: xml };
  } catch (error) {
    return failure(error, "Could not export Tally XML.", "TALLY_XML_FAILED");
  }
}

export async function updateLanguagePreferencesAction(input: {
  uiLocale?: "en" | "hi";
  aiLanguage?: "en" | "hinglish" | "hi";
}): Promise<
  ServerActionResult<{
    uiLocale: "en" | "hi";
    aiLanguage: "en" | "hinglish" | "hi";
  }>
> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  const uiLocale =
    input.uiLocale === "hi"
      ? "hi"
      : input.uiLocale === "en"
        ? "en"
        : checked.tenant.uiLocale;
  const aiLanguage =
    input.aiLanguage === "hinglish" ||
    input.aiLanguage === "hi" ||
    input.aiLanguage === "en"
      ? input.aiLanguage
      : checked.tenant.aiLanguage;
  try {
    await withTenantTx(
      pgClient,
      checked.tenant.companyId,
      checked.tenant.userId,
      async (tx) => {
        await tx.execute(sql`
          UPDATE company
          SET ui_locale = ${uiLocale},
              ai_language = ${aiLanguage},
              updated_at = NOW()
          WHERE id = ${checked.tenant.companyId}::uuid
        `);
        await tx.execute(sql`
          INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
          VALUES (
            ${checked.tenant.companyId}::uuid,
            ${checked.tenant.userId},
            'update_language_preferences',
            'company',
            ${checked.tenant.companyId},
            ${JSON.stringify({ uiLocale, aiLanguage })}::jsonb
          )
        `);
      },
    );
    revalidatePath("/", "layout");
    return { ok: true, data: { uiLocale, aiLanguage } };
  } catch (error) {
    return failure(
      error,
      "Could not save language preferences.",
      "LANG_SAVE_FAILED",
    );
  }
}

export async function trackVendorGstrComplianceAction(input: {
  gstin: string;
  financialYear?: string;
  accountId?: string;
  forceRefresh?: boolean;
}): Promise<ServerActionResult<GstrComplianceVerification>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await trackVendorGstrCompliance(checked.scope, input.gstin, {
      financialYear: input.financialYear,
      accountId: input.accountId,
      forceRefresh: input.forceRefresh,
    });
    revalidatePath("/gst/compliance");
    revalidatePath("/parties");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "GSTR filing check failed.", "GSTR_TRACK_FAILED");
  }
}

export async function refreshVendorComplianceBatchAction(input?: {
  limit?: number;
  forceRefresh?: boolean;
}): Promise<ServerActionResult<VendorComplianceBatchResult>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(true, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await refreshVendorComplianceBatch(checked.scope, input);
    revalidatePath("/gst/compliance");
    revalidatePath("/parties");
    return { ok: true, data };
  } catch (error) {
    return failure(
      error,
      "Vendor compliance refresh failed.",
      "VENDOR_COMPLIANCE_BATCH_FAILED",
    );
  }
}

export async function verifyPanAction(input: {
  pan: string;
  nameAsPerPan?: string;
  dateOfBirth?: string;
  accountId?: string;
  forceRefresh?: boolean;
}): Promise<ServerActionResult<PanVerificationResult>> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const data = await verifyPartyPan(checked.scope, input);
    revalidatePath("/gst/tds-tcs");
    revalidatePath("/parties");
    return { ok: true, data };
  } catch (error) {
    return failure(error, "PAN verification failed.", "PAN_VERIFY_FAILED");
  }
}
