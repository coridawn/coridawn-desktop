import type { Metadata } from "next";
import { WalletIcon } from "@indisoftpro/ui/components/ui/icons";
import { OnboardingCard } from "./onboarding-card";

export const metadata: Metadata = {
  title: "Set up your company — Indisoftpro",
};

export default function OnboardingPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center gap-8 bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16">
      <div className="flex items-center gap-2 font-semibold text-2xl">
        <WalletIcon aria-hidden="true" className="size-7 text-primary" />
        Indisoftpro
      </div>
      <OnboardingCard />
    </main>
  );
}
