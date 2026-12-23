import type { Metadata } from "next";
import { AmortizationClient } from "@/components/features/amortization-client";

export const metadata: Metadata = {
  title: "Prepaid & Deferred Amortization — Coridawn",
};

export default function AmortizationPage() {
  return <AmortizationClient />;
}
