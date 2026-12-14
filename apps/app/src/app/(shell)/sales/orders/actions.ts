"use server";

import { revalidatePath } from "next/cache";
import { systemClock } from "@coridawn/contracts";
import { resolvePeriod } from "@coridawn/services";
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
} from "@coridawn/services/sales-order";
import {
  listBillableSalesSources,
  type BillableSalesSource,
} from "@coridawn/services/cpc";
import { type Permission } from "@coridawn/services/security";
import { reportScope } from "@/lib/tenant-context";
import { readGate, writeGate } from "@/lib/tenant-gate";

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
  const gate = await writeGate("voucher:draft");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await createSalesQuotation(scopeFrom(gate.tenant), input);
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
  const gate = await writeGate("voucher:draft");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await convertQuotationToOrder(
      scopeFrom(gate.tenant),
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
  const gate = await writeGate("voucher:draft");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await createSalesOrder(scopeFrom(gate.tenant), input);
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
  const gate = await writeGate("voucher:post");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await submitSalesOrder(scopeFrom(gate.tenant), orderId);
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
  const gate = await writeGate("voucher:post");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await actOnSalesOrderApproval(scopeFrom(gate.tenant), input);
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
  const gate = await writeGate("voucher:reverse" satisfies Permission);
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await cancelSalesOrder(scopeFrom(gate.tenant), input);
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
  const gate = await writeGate("voucher:post");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await createDeliveryNote(scopeFrom(gate.tenant), input);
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
  const gate = await writeGate("voucher:post");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await createInvoiceFromSalesOrders(
      scopeFrom(gate.tenant),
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

export async function listBillableSalesSourcesAction(
  customerAccountId?: string,
): Promise<
  | { ok: true; data: BillableSalesSource[] }
  | { ok: false; error: string }
> {
  const gate = await readGate();
  if (!gate.ok) {
    return { ok: false, error: gate.error };
  }
  try {
    const data = await listBillableSalesSources(
      gate.scope,
      customerAccountId,
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load open sales orders and delivery notes.",
    };
  }
}

export async function receiveOrderAdvanceAction(input: {
  orderId: string;
  cashOrBankAccountId: string;
  amountPaise: number;
  date: string;
}) {
  const gate = await writeGate("voucher:post");
  if (!gate.ok) {
    return { ok: false as const, error: gate.error };
  }
  try {
    const data = await receiveAdvanceForSalesOrder(
      scopeFrom(gate.tenant),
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
