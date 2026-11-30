import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { ACCOUNTS_URL, APP_URL } from "@indisoftpro/config/urls";
import { createSql, schema, withUserTx } from "@indisoftpro/db";
import { DualPathOnboardingWizard } from "@/components/onboarding/dual-path-onboarding-wizard";

export const dynamic = "force-dynamic";

export default async function AppOnboardingPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    const callbackUrl = new URL("/onboarding", APP_URL).toString();
    redirect(
      `${ACCOUNTS_URL}/sign-in?callbackURL=${encodeURIComponent(callbackUrl)}`,
    );
  }

  const userId = session.user.id;
  const activeMemberships = await withUserTx(
    createSql(),
    userId,
    (tx) =>
      tx
        .select({ companyId: schema.membership.companyId })
        .from(schema.membership)
        .innerJoin(
          schema.company,
          eq(schema.membership.companyId, schema.company.id),
        )
        .where(
          and(
            eq(schema.membership.userId, userId),
            eq(schema.membership.isActive, true),
          ),
        ),
  );

  return (
    <main className="min-h-dvh w-full bg-background">
      <DualPathOnboardingWizard
        apiBase="app"
        userEmail={session.user.email}
        existingCompanyCount={activeMemberships.length}
      />
    </main>
  );
}
