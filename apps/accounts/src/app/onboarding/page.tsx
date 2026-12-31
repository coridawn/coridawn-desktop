import type { Metadata } from "next";
import { headers } from "next/headers";
import { ACCOUNTS_URL } from "@coridawn/config/urls";
import { SignInForm } from "../sign-in-form";
import { auth } from "@coridawn/auth";
import { WalletIcon } from "@coridawn/ui/components/ui/icons";
import { OnboardingWizard } from "./onboarding-wizard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Set up your company — Coridawn",
};

export default async function OnboardingPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    const callbackURL = new URL("/onboarding", ACCOUNTS_URL).toString();
    // Stay signed-in gated even if accessed directly on accounts origin
    return (
      <main className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16 text-invert-foreground">
        <header className="absolute top-6 inset-x-6 flex items-center justify-between sm:top-8 sm:inset-x-8">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-(--p-shadow-100)">
              <WalletIcon
                aria-hidden="true"
                className="size-4 text-brand-foreground"
              />
            </div>
            <span className="font-semibold text-xl text-invert-foreground tracking-tight">
              Coridawn
            </span>
          </div>
        </header>

        <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl bg-card p-6 text-card-foreground shadow-(--p-shadow-container) sm:p-7">
          <div className="flex flex-col gap-1.5 text-center">
            <h1 className="font-semibold text-2xl tracking-tight">
              Sign in to set up your business
            </h1>
            <p className="text-muted-foreground text-sm">
              Sign in with your Google account or use email OTP to set up your
              company.
            </p>
          </div>
          <SignInForm callbackURL={callbackURL} />
        </div>
      </main>
    );
  }

  return <OnboardingWizard userEmail={session.user.email ?? ""} />;
}
