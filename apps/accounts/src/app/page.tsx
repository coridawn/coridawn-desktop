import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isDemoPersonaSwitcherEnabled } from "@indisoftpro/auth";
import { ACCOUNTS_URL, APP_URL } from "@indisoftpro/config/urls";
import { WalletIcon } from "@indisoftpro/ui/components/ui/icons";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in — Indisoftpro" };

function callbackFor(next: string | undefined): {
  callbackURL: string;
  valid: boolean;
} {
  const fallback = new URL("/onboarding", ACCOUNTS_URL).toString();
  if (!next) return { callbackURL: fallback, valid: true };

  try {
    const target = new URL(next, APP_URL);
    const allowedOrigins = new Set([
      new URL(APP_URL).origin,
      new URL(ACCOUNTS_URL).origin,
    ]);
    if (
      allowedOrigins.has(target.origin) &&
      (target.protocol === "http:" || target.protocol === "https:")
    ) {
      return { callbackURL: target.toString(), valid: true };
    }
  } catch {
    return { callbackURL: fallback, valid: false };
  }

  return { callbackURL: fallback, valid: false };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const { callbackURL, valid } = callbackFor(next);
  if (next && !valid) redirect("/sign-in");

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16 text-white">
      {/* Top-left brand mark + wordmark matching Twin 01 */}
      <header className="absolute top-6 left-6 flex items-center gap-2.5 sm:top-8 sm:left-8">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-white shadow-(--p-shadow-100)">
          <WalletIcon aria-hidden="true" className="size-4.5 text-white" />
        </div>
        <span className="font-semibold text-xl text-white tracking-tight">
          Indisoftpro
        </span>
      </header>

      {/* Centered white authentication card */}
      <div
        data-slot="card"
        className="flex w-full max-w-110 flex-col gap-6 rounded-lg bg-card p-8 text-card-foreground shadow-(--p-shadow-container) sm:p-10"
      >
        <div className="space-y-1.5">
          <h1 className="font-semibold text-2xl text-foreground tracking-tight sm:text-3xl">
            Sign in
          </h1>
          <p className="text-muted-foreground text-sm">
            Sign in with your Google account or use email OTP to continue.
          </p>
        </div>
        <SignInForm
          callbackURL={callbackURL}
          demoEntryEnabled={isDemoPersonaSwitcherEnabled()}
        />
      </div>
    </main>
  );
}
