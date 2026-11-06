import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isBillingEnabled } from "@/lib/billing-flag";
import { PlansClient } from "./plans-client";

export const metadata: Metadata = {
  title: "Subscription Plans — Indisoftpro",
  description:
    "Simple, transparent pricing tiers for accounting, stock, and GST compliance.",
};

export default function PlansPage() {
  if (!isBillingEnabled()) {
    notFound();
  }

  return (
    <main className="p-6 max-w-7xl mx-auto">
      <PlansClient currentPlanId="starter" />
    </main>
  );
}
