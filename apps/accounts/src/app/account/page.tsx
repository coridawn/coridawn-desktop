import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getAccountSecuritySnapshot,
  getSafeSessionFromHeaders,
} from "@coridawn/auth";
import { ACCOUNTS_URL, APP_URL } from "@coridawn/config/urls";
import { AccountSecurityClient } from "./account-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Account and security — Coridawn",
};

export default async function AccountSecurityPage() {
  const session = await getSafeSessionFromHeaders(await headers(), "/account");
  if (!session) {
    redirect(`/sign-in?return_to=${encodeURIComponent("/account")}`);
  }

  const snapshot = await getAccountSecuritySnapshot({
    userId: session.userId,
    currentSessionId: session.sessionId,
  });

  return (
    <AccountSecurityClient
      initialData={snapshot}
      appUrl={APP_URL}
      accountsUrl={ACCOUNTS_URL}
    />
  );
}
