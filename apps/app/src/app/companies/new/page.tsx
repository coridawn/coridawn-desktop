import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getActiveSessionFromHeaders,
  getUserCompanyQuota,
} from "@coridawn/auth";
import { ACCOUNTS_URL, APP_URL } from "@coridawn/config/urls";
import { CompanyWizardClient } from "./company-wizard-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create a company — Coridawn",
  description:
    "Guided 3-step setup for your Indian business with GSTIN auto-fill, accounting defaults, and live quota visibility.",
};

export default async function NewCompanyPage() {
  const session = await getActiveSessionFromHeaders(await headers());
  if (!session?.userId) {
    const callbackUrl = new URL("/companies/new", APP_URL).toString();
    redirect(
      `${ACCOUNTS_URL}/sign-in?callbackURL=${encodeURIComponent(callbackUrl)}`,
    );
  }

  const quota = await getUserCompanyQuota(session.userId);

  return (
    <main className="min-h-dvh w-full bg-background pb-24 md:pb-10">
      <CompanyWizardClient userEmail={session.email} quota={quota} />
    </main>
  );
}
