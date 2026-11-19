import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { ACCOUNTS_URL, APP_URL } from "@indisoftpro/config/urls";
import { createDb, schema } from "@indisoftpro/db";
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

  const db = createDb();
  const activeMemberships = await db
    .select({ companyId: schema.membership.companyId })
    .from(schema.membership)
    .where(
      and(
        eq(schema.membership.userId, session.user.id),
        eq(schema.membership.isActive, true),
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
