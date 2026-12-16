import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSafeSessionFromHeaders } from "@coridawn/auth";
import {
  APP_URL,
  getAllowedOrigins,
  validateReturnTo,
} from "@coridawn/config/urls";
import { CoridawnWordmark } from "@coridawn/ui/components/ui/icons/brand";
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
  const session = await getSafeSessionFromHeaders(
    await headers(),
    "/enroll-passkey",
  );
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
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-hidden bg-surface-subdued px-4 py-12 text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-30 bg-linear-to-b from-sky-100/75 via-orchid-50/45 to-transparent"
      />

      <header className="relative z-10 mb-6 flex w-full max-w-md items-center justify-center">
        <CoridawnWordmark markSize="md" />
      </header>

      <div className="relative z-10 w-full max-w-105">
        <EnrollPasskeyClient returnTo={returnTo} />
      </div>
    </main>
  );
}
