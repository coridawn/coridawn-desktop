import { eq } from "drizzle-orm";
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
        // Create a default company for new users
        if (!user.email) return;

        const emailLocal = user.email.split("@")[0];
        if (!emailLocal) return;

        const [company] = await db
          .insert(schema.company)
          .values({
            legalName: emailLocal,
            ownerUserId: user.id,
          })
          .returning();

        if (company) {
          await db.insert(schema.membership).values({
            companyId: company.id,
            userId: user.id,
            role: "owner",
            isActive: true,
          });
          try {
            await ensureCompanyMasters(company.id, { userId: user.id });
          } catch (err) {
            console.error("[authHooks] ensureCompanyMasters failed:", err);
          }
        }
      },
    },
  },
  session: {
    create: {
      after: async (session) => {
        // Log session creation to audit_log
        // Look up companyId from membership
        const [membership] = await db
          .select({ companyId: schema.membership.companyId })
          .from(schema.membership)
          .where(eq(schema.membership.userId, session.userId))
          .limit(1);

        if (!membership?.companyId) return;

        await db.insert(schema.auditLog).values({
          companyId: membership.companyId,
          userId: session.userId,
          action: "session_create",
          entityType: "session",
          entityId: session.token,
          changes: { created: true },
        });
      },
    },
  },
};
