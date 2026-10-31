import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ACCOUNTS_URL, APP_URL } from "@indisoftpro/config/urls";
import { WalletIcon } from "@indisoftpro/ui/components/ui/icons";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

function callbackFor(next: string | undefined): {
  callbackURL: string;
  valid: boolean;
} {
  const fallback = new URL("/onboarding", APP_URL).toString();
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
    <main className="flex min-h-dvh flex-col items-center gap-8 bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16">
      <div className="flex items-center gap-2 font-semibold text-2xl">
        <WalletIcon aria-hidden="true" className="size-7 text-primary" />
        Indisoftpro
      </div>
      <div className="flex w-full max-w-md flex-col gap-6 rounded-2xl bg-card p-10 shadow-lg/5">
        <h1 className="font-semibold text-3xl">Sign in</h1>
        <p className="text-muted-foreground text-sm">
          Sign in with your Google account or use email OTP to continue.
        </p>
        <SignInForm callbackURL={callbackURL} />
      </div>
    </main>
  );
}
