import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import {
  getActiveSessionFromHeaders,
  getUserCompanyQuota,
} from "@coridawn/auth";
import { ACCOUNTS_URL, APP_URL } from "@coridawn/config/urls";
import { createSql, schema, withUserTx } from "@coridawn/db";
import {
  getAccountPersonalProfile,
  listPendingInvitationsForEmail,
} from "@coridawn/services";
import { isDemoSandboxAllowed } from "@/features/demo";
import { WelcomeClient } from "./welcome-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Welcome — Coridawn",
  description:
    "Choose your workspace role, accept team invitations, explore sample data, or set up your Indian GST business.",
};

export default async function WelcomePage() {
  const session = await getActiveSessionFromHeaders(await headers());
  if (!session?.userId) {
    const callbackUrl = new URL("/welcome", APP_URL).toString();
    redirect(
      `${ACCOUNTS_URL}/sign-in?callbackURL=${encodeURIComponent(callbackUrl)}`,
    );
  }

  const [profile, quota, pendingInvites, existingCompanies] = await Promise.all(
    [
      getAccountPersonalProfile(session.userId),
      getUserCompanyQuota(session.userId),
      session.email
        ? listPendingInvitationsForEmail(session.email).catch(() => [])
        : Promise.resolve([]),
      withUserTx(createSql(), session.userId, (tx) =>
        tx
          .select({
            id: schema.company.id,
            handle: schema.company.handle,
            legalName: schema.company.legalName,
            tradeName: schema.company.tradeName,
            isDemo: schema.company.isDemo,
          })
          .from(schema.membership)
          .innerJoin(
            schema.company,
            eq(schema.membership.companyId, schema.company.id),
          )
          .where(
            and(
              eq(schema.membership.userId, session.userId),
              eq(schema.membership.isActive, true),
            ),
          ),
      ).catch(() => []),
    ],
  );

  return (
    <main className="min-h-dvh w-full bg-background pb-24 md:pb-10">
      <WelcomeClient
        userName={profile?.name ?? session.email.split("@")[0] ?? "there"}
        userEmail={session.email}
        initialPersona={profile?.accountPersona ?? "founder"}
        quota={quota}
        pendingInvites={pendingInvites}
        existingCompanies={existingCompanies}
        demoAllowed={isDemoSandboxAllowed()}
      />
    </main>
  );
}
