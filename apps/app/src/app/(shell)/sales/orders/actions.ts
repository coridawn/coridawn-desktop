"use server";

import { revalidatePath } from "next/cache";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import {
  actOnSalesOrderApproval,
  cancelSalesOrder,
  convertQuotationToOrder,
  createDeliveryNote,
  createInvoiceFromSalesOrders,
  createSalesOrder,
  createSalesQuotation,
  receiveAdvanceForSalesOrder,
  submitSalesOrder,
  type SalesLineInput,
} from "@indisoftpro/services/sales-order";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

function scopeFrom(tenant: Parameters<typeof reportScope>[0]) {
  return reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
}

export async function createSalesQuotationAction(input: {
  customerAccountId: string;
  quoteDate: string;
  validUntil: string;
  notes?: string;
  lines: SalesLineInput[];
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot create quotations." };
  }
  try {
    const data = await createSalesQuotation(scopeFrom(resolved.tenant), input);
    revalidatePath("/sales/quotations");
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to create quotation.",
    };
  }
}

export async function convertQuotationToOrderAction(quotationId: string) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot convert quotations." };
  }
  try {
    const data = await convertQuotationToOrder(
      scopeFrom(resolved.tenant),
      quotationId,
    );
    revalidatePath("/sales/quotations");
    revalidatePath("/sales/orders");
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Conversion failed.",
    };
  }
}

export async function createSalesOrderAction(input: {
  customerAccountId: string;
  orderDate: string;
  customerPoRef?: string;
  expectedDeliveryDate?: string;
  creditDays?: number;
  deliveryGodownId?: string | null;
  notes?: string;
  lines: SalesLineInput[];
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot create sales orders." };
  }
  try {
    const data = await createSalesOrder(scopeFrom(resolved.tenant), input);
    revalidatePath("/sales/orders");
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Failed to create sales order.",
    };
  }
}

export async function submitSalesOrderAction(orderId: string) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot submit sales orders." };
  }
  try {
    const data = await submitSalesOrder(scopeFrom(resolved.tenant), orderId);
    revalidatePath("/sales/orders");
    revalidatePath(`/sales/orders/${orderId}`);
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Submit failed.",
    };
  }
}

export async function actOnSalesOrderApprovalAction(input: {
  orderId: string;
  decision: "approve" | "reject";
  remarks?: string;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Insufficient role for approval." };
  }
  try {
    const data = await actOnSalesOrderApproval(
      scopeFrom(resolved.tenant),
      input,
    );
    revalidatePath("/sales/orders");
    revalidatePath(`/sales/orders/${input.orderId}`);
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Approval action failed.",
    };
  }
}

export async function cancelSalesOrderAction(input: {
  orderId: string;
  reason: string;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot cancel sales orders." };
  }
  try {
    const data = await cancelSalesOrder(scopeFrom(resolved.tenant), input);
    revalidatePath("/sales/orders");
    revalidatePath(`/sales/orders/${input.orderId}`);
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Cancel failed.",
    };
  }
}

export async function createDeliveryNoteAction(input: {
  customerAccountId: string;
  deliveryDate: string;
  godownId?: string | null;
  lines: Array<{
    salesOrderId: string;
    salesOrderLineId: string;
    quantity: string;
    godownId?: string | null;
  }>;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot post delivery notes." };
  }
  try {
    const data = await createDeliveryNote(scopeFrom(resolved.tenant), input);
    revalidatePath("/sales/orders");
    revalidatePath("/sales/deliveries");
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Delivery creation failed.",
    };
  }
}

export async function createInvoiceFromSoAction(input: {
  customerAccountId: string;
  invoiceDate: string;
  salesAccountId: string;
  creditDays?: number;
  lines: Array<{
    salesOrderId: string;
    salesOrderLineId: string;
    quantity: string;
  }>;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot create invoices." };
  }
  try {
    const data = await createInvoiceFromSalesOrders(
      scopeFrom(resolved.tenant),
      input,
    );
    revalidatePath("/sales/orders");
    revalidatePath("/sales/invoices");
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Invoice creation failed.",
    };
  }
}

export async function receiveOrderAdvanceAction(input: {
  orderId: string;
  cashOrBankAccountId: string;
  amountPaise: number;
  date: string;
}) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return { ok: false as const, error: "Tenant context is not available." };
  }
  if (resolved.tenant.role === "viewer") {
    return { ok: false as const, error: "Viewers cannot receive advances." };
  }
  try {
    const data = await receiveAdvanceForSalesOrder(
      scopeFrom(resolved.tenant),
      input,
    );
    revalidatePath(`/sales/orders/${input.orderId}`);
    return { ok: true as const, data };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Advance receipt failed.",
    };
  }
}
