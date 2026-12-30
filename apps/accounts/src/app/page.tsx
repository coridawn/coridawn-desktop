import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getActiveSessionFromHeaders,
  isDemoPersonaSwitcherEnabled,
  resolveCrossSubdomainHandoff,
} from "@coridawn/auth";
import { ACCOUNTS_URL, APP_URL, wwwUrl } from "@coridawn/config/urls";
import { WalletIcon } from "@coridawn/ui/components/ui/icons";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Log in — Coridawn" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{
    return_to?: string | string[];
    next?: string | string[];
    mode?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const rawReturnTo = Array.isArray(params.return_to)
    ? params.return_to[0]
    : params.return_to;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const rawMode = Array.isArray(params.mode) ? params.mode[0] : params.mode;

  const candidate = rawReturnTo ?? rawNext;
  const defaultDestination = new URL("/", APP_URL).toString();
  const { url: callbackURL, ok: valid } = resolveCrossSubdomainHandoff(
    candidate,
    process.env,
    {
      fallbackUrl: defaultDestination,
      relativeBaseUrl: APP_URL,
    },
  );

  if (candidate && !valid) {
    redirect("/sign-in");
  }

  // Defect 1.1(a): Authenticated users must never see the sign-in form
  const reqHeaders = await headers();
  const existingSession = await getActiveSessionFromHeaders(reqHeaders);
  if (existingSession) {
    redirect(callbackURL);
  }

  const cookieStore = await cookies();
  const lastUsedMethod = cookieStore.get("isp_last_auth_method")?.value ?? null;

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16 text-invert-foreground">
      <header className="absolute top-6 left-6 flex items-center gap-2.5 sm:top-8 sm:left-8">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-100">
          <WalletIcon
            aria-hidden="true"
            className="size-4 text-brand-foreground"
          />
        </div>
        <span className="font-semibold text-xl text-invert-foreground tracking-tight">
          Coridawn
        </span>
      </header>

      <div className="w-full max-w-105">
        <SignInForm
          callbackURL={callbackURL}
          accountsUrl={ACCOUNTS_URL}
          lastUsedMethod={lastUsedMethod}
          initialMode={rawMode === "signup" ? "signup" : "login"}
          demoEntryEnabled={isDemoPersonaSwitcherEnabled()}
          appleEnabled={process.env.NEXT_PUBLIC_AUTH_APPLE_ENABLED === "true"}
          phoneOtpEnabled={
            process.env.NEXT_PUBLIC_AUTH_PHONE_OTP_ENABLED === "true"
          }
        />
      </div>

      <footer className="mt-8 flex w-full max-w-lg flex-col items-center gap-3 text-center text-xs text-invert-muted">
        <a
          href={wwwUrl("/contact", process.env)}
          className="font-medium text-invert-foreground underline-offset-4 hover:underline"
        >
          Need Help?
        </a>
        <div>
          By clicking create account, you agree to the{" "}
          <a
            href={wwwUrl("/terms", process.env)}
            className="font-medium text-invert-foreground underline-offset-4 hover:underline"
          >
            Terms
          </a>{" "}
          and{" "}
          <a
            href={wwwUrl("/privacy", process.env)}
            className="font-medium text-invert-foreground underline-offset-4 hover:underline"
          >
            Privacy Policy
          </a>
          .
        </div>
      </footer>
    </main>
  );
}
