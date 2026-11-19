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
  type SubscriptionRecord,
} from "@indisoftpro/services";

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
    const subscription = await billingService.getSubscription(scope.companyId);
    const entitlements = await getEntitlements(scope.companyId);
    const invoices = await billingService.listInvoices(scope.companyId);

    return {
      subscription,
      entitlements,
      invoices,
    };
  });
}

export interface StartCheckoutInput {
  planName: "starter" | "growth" | "pro" | "enterprise";
  interval: BillingInterval;
  paymentMethod?: PaymentMethodType;
  upiId?: string;
  returnUrl?: string;
}

export async function startCheckoutAction(
  input: StartCheckoutInput,
): Promise<GateResult<CheckoutSessionOutput>> {
  const gate = await writeGate();
  return attempt(gate, "create checkout session", async (scope) => {
    const res = await billingService.startCheckout({
      companyId: scope.companyId,
      userId: gate.ok ? gate.tenant.userId : "user_anon",
      planName: input.planName,
      interval: input.interval,
      paymentMethod: input.paymentMethod || "upi",
      upiId: input.upiId,
      returnUrl: input.returnUrl || "/billing",
    });

    revalidatePath("/billing");
    revalidatePath("/billing/plans");
    return res;
  });
}

export async function cancelSubscriptionAction(
  subscriptionId: string,
): Promise<GateResult<{ cancelled: boolean }>> {
  const gate = await writeGate();
  return attempt(gate, "cancel subscription", async () => {
    await billingService.cancelSubscription(subscriptionId);
    revalidatePath("/billing");
    return { cancelled: true };
  });
}
