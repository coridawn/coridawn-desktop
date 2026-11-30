import { eq, sql } from "drizzle-orm";
import { isSignupEmailAllowed } from "@indisoftpro/config/env";
import { schema, ensureCompanyMasters } from "@indisoftpro/db";
import type { BetterAuthOptions } from "better-auth/types";
import { createDb } from "@indisoftpro/db";

const db = createDb();

export const authHooks: BetterAuthOptions["databaseHooks"] = {
  user: {
    create: {
      before: async (user) => {
        if (!user.email || !isSignupEmailAllowed(user.email, process.env)) {
          throw new Error(
            "Signups are invite-only during private beta. Ask an administrator to allowlist your email.",
          );
        }
      },
      after: async (user) => {
        // Create a default company for new users inside a transaction-local RLS context
        if (!user.email) return;

        const emailLocal = user.email.split("@")[0];
        if (!emailLocal) return;

        await db.transaction(async (tx) => {
          await tx.execute(
            sql`SELECT set_config('app.user_id', ${user.id}, true)`,
          );

          const [company] = await tx
            .insert(schema.company)
            .values({
              legalName: emailLocal,
              ownerUserId: user.id,
            })
            .returning();

          if (!company) return;

          await tx.execute(
            sql`SELECT set_config('app.company_id', ${company.id}, true)`,
          );

          await tx.insert(schema.membership).values({
            companyId: company.id,
            userId: user.id,
            role: "owner",
            isActive: true,
          });

          try {
            await ensureCompanyMasters(company.id, { tx, userId: user.id });
          } catch (err) {
            console.error("[authHooks] ensureCompanyMasters failed:", err);
          }
        });
      },
    },
  },
  session: {
    create: {
      after: async (session) => {
        // Log session creation to audit_log inside a transaction-local RLS context
        await db.transaction(async (tx) => {
          await tx.execute(
            sql`SELECT set_config('app.user_id', ${session.userId}, true)`,
          );

          const [membership] = await tx
            .select({ companyId: schema.membership.companyId })
            .from(schema.membership)
            .where(eq(schema.membership.userId, session.userId))
            .limit(1);

          if (!membership?.companyId) return;

          await tx.execute(
            sql`SELECT set_config('app.company_id', ${membership.companyId}, true)`,
          );

          await tx.insert(schema.auditLog).values({
            companyId: membership.companyId,
            userId: session.userId,
            action: "session_create",
            entityType: "session",
            entityId: session.token,
            changes: { created: true },
          });
        });
      },
    },
  },
};
