"use server";

import { revalidatePath } from "next/cache";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createEInvoiceService,
  createEwayService,
  createGstService,
  type EInvoiceRecord,
  type EwayRecord,
  type GstSettings,
  type GstSummary,
  type InvoiceRow,
  type TaxRateRecord,
} from "@indisoftpro/services/gst";
import type { Tenant } from "@/lib/tenant-context";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import type { ServerActionResult } from "../vouchers/actions";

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

/** Reads need a member; writes additionally refuse the viewer role. */
async function gate(write: boolean, from: string, to: string): Promise<Gate> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: BLOCK_MESSAGES[resolved.block],
      code: resolved.block.toUpperCase(),
    };
  }
  if (write && resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "View-only role cannot change tax records.",
      code: "ROLE_FORBIDDEN",
    };
  }
  return {
    ok: true,
    tenant: resolved.tenant,
    scope: reportScope(resolved.tenant, periodOf(from, to)),
  };
}

function failure(error: unknown, fallback: string, code: string) {
  return {
    ok: false as const,
    error: error instanceof Error ? error.message : fallback,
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

export async function getGstSettingsAction(): Promise<
  ServerActionResult<GstSettings>
> {
  const checked = await gate(false, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    return { ok: true, data: await gst.getSettings(checked.scope) };
  } catch (error) {
    return failure(error, "Tax settings could not be read.", "SETTINGS_FAILED");
  }
}

export async function saveGstSettingsAction(
  input: GstSettings,
): Promise<ServerActionResult<null>> {
  const checked = await gate(true, "2000-04-01", "2099-03-31");
  if (!checked.ok) return checked;
  try {
    await gst.saveSettings(checked.scope, input);
    revalidatePath("/gst/settings");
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
    const record = await eInvoice.generate(checked.scope, voucherId);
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
    await eInvoice.cancel(checked.scope, voucherId, reason);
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
    const invoices = await gst.listInvoices(checked.scope, from, to);
    const pending = invoices.filter(
      (invoice) =>
        invoice.status !== "generated" && invoice.status !== "cancelled",
    );
    let generated = 0;
    const errors: string[] = [];
    for (const invoice of pending) {
      try {
        await eInvoice.generate(checked.scope, invoice.voucherId);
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
  }>
> {
  const today = new Date().toISOString().slice(0, 10);
  const checked = await gate(false, today, today);
  if (!checked.ok) return checked;
  try {
    const [record, bill, settings] = await Promise.all([
      eInvoice.get(checked.scope, voucherId),
      eway.get(checked.scope, voucherId),
      gst.getSettings(checked.scope),
    ]);
    return {
      ok: true,
      data: {
        record,
        eway: bill,
        einvoiceApplicable: settings.einvoiceApplicable,
        ewayApplicable: settings.ewayApplicable,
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
    const record = await eway.generate(checked.scope, voucherId, {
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
