import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getActiveSessionFromHeaders } from "@coridawn/auth";
import {
  APP_URL,
  getAllowedOrigins,
  validateReturnTo,
} from "@coridawn/config/urls";
import { WalletIcon } from "@coridawn/ui/components/ui/icons";
import { EnrollPasskeyClient } from "./enroll-passkey-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Faster, safer login — Coridawn",
};

export default async function EnrollPasskeyPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string | string[] }>;
}) {
  const session = await getActiveSessionFromHeaders(await headers());
  if (!session) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const rawReturn = Array.isArray(params.return_to)
    ? params.return_to[0]
    : params.return_to;
  const fallback = new URL("/", APP_URL).toString();
  const { url: returnTo } = validateReturnTo(
    rawReturn,
    fallback,
    getAllowedOrigins(),
    APP_URL,
  );

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-linear-to-b from-onboarding-from to-onboarding-to px-4 py-16 text-invert-foreground">
      <header className="absolute top-6 left-6 flex items-center gap-2.5 sm:top-8 sm:left-8">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-(--p-shadow-100)">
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
        <EnrollPasskeyClient returnTo={returnTo} />
      </div>
    </main>
  );
}
