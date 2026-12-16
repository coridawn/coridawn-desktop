import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getSafeSessionFromHeaders,
  isDemoPersonaSwitcherEnabled,
  isGoogleAuthConfigured,
} from "@coridawn/auth";
import {
  ACCOUNTS_URL,
  APP_URL,
  getAllowedOrigins,
  validateReturnTo,
  wwwUrl,
} from "@coridawn/config/urls";
import { CoridawnWordmark } from "@coridawn/ui/components/ui/icons/brand";
import { SignInForm } from "../app/sign-in-form";

export interface AuthPageSearchParams {
  returnTo?: string | string[];
  return_to?: string | string[];
  redirect?: string | string[];
  next?: string | string[];
  mode?: string | string[];
  email?: string | string[];
}

function firstParam(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export async function renderUnifiedAuthPage({
  searchParams,
  defaultMode = "unified",
  aliasPath = "/sign-in",
}: {
  searchParams: Promise<AuthPageSearchParams>;
  defaultMode?: "unified" | "login" | "signup";
  aliasPath?: "/" | "/sign-in" | "/sign-up" | "/auth";
}) {
  const params = await searchParams;
  const candidate =
    firstParam(params.returnTo) ??
    firstParam(params.return_to) ??
    firstParam(params.redirect) ??
    firstParam(params.next);
  const rawMode = firstParam(params.mode);
  const initialEmail = firstParam(params.email)?.trim() ?? "";

  const defaultOnboardingUrl = new URL("/onboarding", ACCOUNTS_URL).toString();
  const defaultAppUrl = new URL("/", APP_URL).toString();

  const { url: callbackURL, valid } = validateReturnTo(
    candidate,
    defaultOnboardingUrl,
    getAllowedOrigins(),
    APP_URL,
  );

  if (candidate && !valid) {
    redirect(aliasPath);
  }

  // Authenticated users must never see the sign-in form; transient session errors log diagnostics and degrade cleanly
  const reqHeaders = await headers();
  const existingSession = await getSafeSessionFromHeaders(
    reqHeaders,
    aliasPath,
  );
  if (existingSession) {
    redirect(candidate ? callbackURL : defaultAppUrl);
  }

  const cookieStore = await cookies();
  const lastUsedMethod = cookieStore.get("isp_last_auth_method")?.value ?? null;

  const initialMode: "unified" | "login" | "signup" =
    rawMode === "signup"
      ? "signup"
      : rawMode === "login"
        ? "login"
        : defaultMode;

  const googleEnabled = isGoogleAuthConfigured(process.env);
  const passkeyEnabled =
    process.env.NEXT_PUBLIC_AUTH_PASSKEY_ENABLED !== "false";
  const appleEnabled = process.env.NEXT_PUBLIC_AUTH_APPLE_ENABLED === "true";
  const phoneOtpEnabled =
    process.env.NEXT_PUBLIC_AUTH_PHONE_OTP_ENABLED === "true";

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-hidden bg-surface-subdued px-4 py-12 text-foreground">
      {/* Subtle 120px Sky-to-Orchid atmospheric top wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-30 bg-linear-to-b from-sky-100/75 via-orchid-50/45 to-transparent"
      />

      <header className="relative z-10 mb-6 flex w-full max-w-md items-center justify-center">
        <CoridawnWordmark markSize="md" />
      </header>

      <div className="relative z-10 w-full max-w-105">
        <SignInForm
          callbackURL={callbackURL}
          accountsUrl={ACCOUNTS_URL}
          lastUsedMethod={lastUsedMethod}
          initialMode={initialMode}
          initialEmail={initialEmail}
          googleEnabled={googleEnabled}
          passkeyEnabled={passkeyEnabled}
          demoEntryEnabled={isDemoPersonaSwitcherEnabled()}
          appleEnabled={appleEnabled}
          phoneOtpEnabled={phoneOtpEnabled}
        />
      </div>

      <footer className="relative z-10 mt-6 flex w-full max-w-md flex-col items-center gap-2 text-center text-xs text-muted-foreground">
        <p className="leading-relaxed">
          By continuing, you agree to Coridawn&apos;s{" "}
          <a
            href={wwwUrl("/terms", process.env)}
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Terms of Service
          </a>{" "}
          and{" "}
          <a
            href={wwwUrl("/privacy", process.env)}
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Privacy Policy
          </a>
          .
        </p>
        <a
          href={wwwUrl("/contact", process.env)}
          className="text-muted-foreground hover:text-foreground hover:underline"
        >
          Need help signing in?
        </a>
      </footer>
    </main>
  );
}
