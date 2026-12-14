"use server";

import { revalidatePath } from "next/cache";
import {
  attempt,
  readGate,
  writeGate,
  type GateResult,
} from "@/lib/tenant-gate";
import {
  createBillingService,
  getEntitlements,
  type BillingInterval,
  type BillingInvoiceRecord,
  type CheckoutSessionOutput,
  type CompanyEntitlements,
  type PaymentMethodType,
  type PlatformGstInvoice,
  type SubscriptionRecord,
} from "@coridawn/services";
import type { PlanId } from "@coridawn/config/plans";

const billingService = createBillingService();

export interface BillingOverviewData {
  subscription: SubscriptionRecord;
  entitlements: CompanyEntitlements;
  invoices: BillingInvoiceRecord[];
}

export async function getSubscriptionStatusAction(): Promise<
  GateResult<BillingOverviewData>
> {
  const gate = await readGate();
  return attempt(gate, "retrieve subscription details", async (scope) => {
    const [subscription, entitlements, invoices] = await Promise.all([
      billingService.getSubscription(scope.companyId),
      getEntitlements(scope.companyId),
      billingService.listInvoices(scope.companyId),
    ]);

    return {
      subscription,
      entitlements,
      invoices,
    };
  });
}

export interface StartCheckoutInput {
  planName: PlanId | "enterprise";
  interval: BillingInterval;
  paymentMethod?: PaymentMethodType;
  upiId?: string;
  cardLast4?: string;
  cardBrand?: string;
  usePromo?: boolean;
  strictPromo?: boolean;
  returnUrl?: string;
}

export async function startCheckoutAction(
  input: StartCheckoutInput,
): Promise<GateResult<CheckoutSessionOutput>> {
  const gate = await writeGate("settings:manage", { allowWhenLocked: true });
  return attempt(gate, "create checkout session", async (scope, tenant) => {
    const res = await billingService.startCheckout({
      companyId: scope.companyId,
      userId: tenant.userId,
      planName: input.planName,
      interval: input.interval,
      paymentMethod: input.paymentMethod || "upi",
      upiId: input.upiId,
      cardLast4: input.cardLast4,
      cardBrand: input.cardBrand,
      usePromo: input.usePromo,
      strictPromo: input.strictPromo,
      returnUrl: input.returnUrl || `/c/${tenant.handle}/billing`,
    });

    revalidatePath("/billing");
    revalidatePath("/billing/plans");
    revalidatePath(`/c/${tenant.handle}/billing`);
    revalidatePath(`/c/${tenant.handle}/billing/plans`);
    revalidatePath(`/c/${tenant.handle}`);
    return res;
  });
}

export async function cancelSubscriptionAction(
  immediateLock = false,
): Promise<GateResult<{ cancelled: boolean }>> {
  const gate = await writeGate("settings:manage", { allowWhenLocked: true });
  return attempt(gate, "cancel subscription", async (scope, tenant) => {
    await billingService.cancelSubscription(scope.companyId, immediateLock);
    revalidatePath("/billing");
    revalidatePath(`/c/${tenant.handle}/billing`);
    revalidatePath(`/c/${tenant.handle}`);
    return { cancelled: true };
  });
}

export async function manageSubscriptionAction(
  action: "PAUSE" | "ACTIVATE" | "CANCEL",
): Promise<GateResult<{ ok: boolean; manageUrl?: string; status?: string }>> {
  const gate = await writeGate("settings:manage", { allowWhenLocked: true });
  return attempt(gate, "update subscription mandate", async (scope, tenant) => {
    const res = await billingService.manageSubscription(
      scope.companyId,
      action,
    );
    revalidatePath("/billing");
    revalidatePath("/billing/plans");
    revalidatePath(`/c/${tenant.handle}/billing`);
    revalidatePath(`/c/${tenant.handle}/billing/plans`);
    revalidatePath(`/c/${tenant.handle}`);
    return res;
  });
}

export async function syncSubscriptionReturnAction(
  subscriptionId?: string,
): Promise<
  GateResult<{
    subscription: SubscriptionRecord;
    entitlements: CompanyEntitlements;
    latestInvoice: BillingInvoiceRecord | null;
  }>
> {
  const gate = await readGate();
  return attempt(gate, "sync subscription status", async (scope, tenant) => {
    const synced = await billingService.syncSubscriptionStatus(
      scope.companyId,
      subscriptionId,
    );
    const entitlements = await getEntitlements(scope.companyId);
    revalidatePath("/billing");
    revalidatePath(`/c/${tenant.handle}/billing`);
    revalidatePath(`/c/${tenant.handle}`);
    return {
      subscription: synced.subscription,
      entitlements,
      latestInvoice: synced.latestInvoice,
    };
  });
}

export async function getPlatformGstInvoiceAction(
  invoiceId: string,
): Promise<GateResult<PlatformGstInvoice | null>> {
  const gate = await readGate();
  return attempt(gate, "load GST invoice breakdown", async (scope) => {
    return billingService.getGstInvoicePreview(scope.companyId, invoiceId);
  });
}
