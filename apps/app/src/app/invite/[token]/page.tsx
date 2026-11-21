import type { Metadata } from "next";
import { headers } from "next/headers";
import { getActiveSessionFromHeaders } from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";
import { getInvitationByToken } from "@indisoftpro/services";
import { InviteAcceptClient } from "./invite-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Team invitation — Indisoftpro",
};

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [session, invitation] = await Promise.all([
    getActiveSessionFromHeaders(await headers()),
    getInvitationByToken(token),
  ]);

  return (
    <InviteAcceptClient
      token={token}
      invitation={invitation}
      signedInEmail={session?.email ?? null}
      accountsUrl={ACCOUNTS_URL}
    />
  );
}
