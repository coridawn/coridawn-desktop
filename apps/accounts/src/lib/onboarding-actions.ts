"use server";

import { z } from "zod";
import { createDb, schema } from "@indisoftpro/db";
import { eq, sql } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { assertEntitlement } from "@indisoftpro/auth/entitlement";

const _onboardingSchema = z.object({
  legalName: z.string().min(1, "Legal name is required"),
  tradeName: z.string().optional(),
  gstin: z.string().min(15).max(15).optional(), // GSTIN validation to be implemented per official CBIC spec
  fiscalYearStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format (YYYY-MM-DD)"),
  state: z.string().min(1, "State is required"),
  chartTemplate: z.enum(["retail", "service", "manufacturing", "trading"]),
});

export type OnboardingData = z.infer<typeof _onboardingSchema>;

export async function completeOnboarding(data: OnboardingData) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    throw new Error("Not authenticated");
  }

  const db = createDb();

  // Assert plan entitlement for creating a company
  await assertEntitlement(session.user.id);

  const companyId = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.user_id', ${session.user.id}, true)`,
    );

    const [membership] = await tx
      .select({ companyId: schema.membership.companyId })
      .from(schema.membership)
      .where(eq(schema.membership.userId, session.user.id))
      .limit(1);

    if (!membership) {
      throw new Error("No company found for user");
    }

    await tx.execute(
      sql`SELECT set_config('app.company_id', ${membership.companyId}, true)`,
    );

    await tx
      .update(schema.company)
      .set({
        legalName: data.legalName,
        tradeName: data.tradeName || null,
      })
      .where(eq(schema.company.id, membership.companyId));

    await tx.insert(schema.fiscalYear).values({
      companyId: membership.companyId,
      name: `FY ${data.fiscalYearStart.split("-")[0] || data.fiscalYearStart}-${parseInt(data.fiscalYearStart.split("-")[0] || "0") + 1}`,
      startDate: data.fiscalYearStart,
      endDate: `${parseInt(data.fiscalYearStart.split("-")[0] || "0") + 1}-03-31`,
      isClosed: false,
    });

    await tx.insert(schema.auditLog).values({
      companyId: membership.companyId,
      userId: session.user.id,
      action: "onboarding_complete",
      entityType: "company",
      entityId: membership.companyId,
      changes: data,
    });

    return membership.companyId;
  });

  return { success: true, companyId };
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
