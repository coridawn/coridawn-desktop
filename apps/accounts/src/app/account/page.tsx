import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  getAccountSecuritySnapshot,
  getActiveSessionFromHeaders,
} from "@indisoftpro/auth";
import { ACCOUNTS_URL, APP_URL } from "@indisoftpro/config/urls";
import { AccountSecurityClient } from "./account-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Account and security — Indisoftpro",
};

export default async function AccountSecurityPage() {
  const session = await getActiveSessionFromHeaders(await headers());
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
