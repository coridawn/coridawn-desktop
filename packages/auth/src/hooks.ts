import { eq, sql } from "drizzle-orm";
import { isSignupEmailAllowed } from "@coridawn/config/env";
import { schema } from "@coridawn/db";
import type { BetterAuthOptions } from "better-auth/types";
import { createDb } from "@coridawn/db";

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
      after: async (_user) => {
        // Intentionally decoupled: new users start with 0 companies and land on /welcome
        // to choose Founder / CA Pro, accept a pending invite, explore a sample company,
        // or run the guided 3-step company creation wizard.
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
