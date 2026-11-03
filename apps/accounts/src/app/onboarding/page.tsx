import type { Metadata } from "next";
import { headers } from "next/headers";
import { auth } from "@indisoftpro/auth";
import { APP_URL } from "@indisoftpro/config/urls";
import { WalletIcon } from "@indisoftpro/ui/components/ui/icons";
import { SignInForm } from "../sign-in-form";
import { OnboardingWizard } from "./onboarding-wizard";

export const metadata: Metadata = { title: "Set up your company — Indisoftpro" };

export default async function OnboardingPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    const callbackURL = new URL("/onboarding", APP_URL).toString();
    return (
      <main className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16 text-white">
        <header className="absolute top-6 left-6 flex items-center gap-2.5 sm:top-8 sm:left-8">
          <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-white shadow-xs">
            <WalletIcon aria-hidden="true" className="size-4.5 text-white" />
          </div>
          <span className="font-semibold text-xl text-white tracking-tight">
            Indisoftpro
          </span>
        </header>

        <div
          data-slot="card"
          className="flex w-full max-w-[440px] flex-col gap-6 rounded-lg border border-border bg-card p-8 text-card-foreground shadow-2xl sm:p-10"
        >
          <div className="space-y-1.5">
            <h1 className="font-semibold text-2xl text-foreground tracking-tight sm:text-3xl">
              Sign in
            </h1>
            <p className="text-muted-foreground text-sm">
              Sign in with your Google account or use email OTP to set up your company.
            </p>
          </div>
          <SignInForm callbackURL={callbackURL} />
        </div>
      </main>
    );
  }

  return <OnboardingWizard />;
}
