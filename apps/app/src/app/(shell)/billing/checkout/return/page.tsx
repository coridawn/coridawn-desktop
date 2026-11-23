import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { resolveTenant } from "@/lib/tenant-context";
import { BillingCheckoutReturnClient } from "./return-client";

export const metadata: Metadata = {
  title: "Subscription Authorization — Indisoftpro",
  description: "Confirming your Cashfree AutoPay mandate and plan activation.",
};

export default async function BillingCheckoutReturnPage({
  searchParams,
}: {
  searchParams: Promise<{
    subscription_id?: string;
    status?: string;
    mode?: string;
  }>;
}) {
  if (!isBillingEnabled()) {
    notFound();
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    redirect("/choose");
  }

  const params = await searchParams;

  return (
    <main className="p-6 max-w-2xl mx-auto">
      <BillingCheckoutReturnClient
        subscriptionId={params.subscription_id}
        initialParamStatus={params.status}
        mode={params.mode}
        companyName={resolution.tenant.companyName}
      />
    </main>
  );
}
