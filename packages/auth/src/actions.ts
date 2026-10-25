import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { schema } from "@indisoftpro/db";
import { createDb } from "@indisoftpro/db";
import { auth } from "./auth";

const db = createDb();

// Define reusable action/route guards
export async function defineAction<T extends z.ZodType>({
  schema,
  requireSession = true,
  requireActiveMembership = true,
  requireRole,
  handler,
}: {
  schema: T;
  requireSession?: boolean;
  requireActiveMembership?: boolean;
  requireRole?: "owner" | "admin" | "member" | "viewer";
  handler: (data: z.infer<T>, context: {
    session: typeof auth.$Infer.Session;
    membership: typeof schema.membership.$inferSelect;
    companyId: string;
  }) => Promise<any>;
}) {
  return async (data: z.infer<T>) => {
    // Validate input
    const validated = schema.parse(data);

    // Get session
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (requireSession && !session?.user) {
      throw new Error("Not authenticated");
    }

    // Get membership
    const [membership] = await db
      .select()
      .from(schema.membership)
      .where(eq(schema.membership.userId, session?.user.id || ""))
      .limit(1);

    if (requireActiveMembership && !membership?.isActive) {
      throw new Error("Membership is not active");
    }

    if (requireRole && membership?.role !== requireRole) {
      throw new Error(`Role '${requireRole}' required`);
    }

    // Get companyId from membership or request
    const companyId = membership?.companyId || "";

    // Call handler with context
    return handler(validated, {
      session: session!,
      membership: membership!,
      companyId,
    });
  };
}

export async function defineRoute({
  requireSession = true,
  requireActiveMembership = true,
  requireRole,
}: {
  requireSession?: boolean;
  requireActiveMembership?: boolean;
  requireRole?: "owner" | "admin" | "member" | "viewer";
} = {}) {
  return async () => {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (requireSession && !session?.user) {
      throw new Error("Not authenticated");
    }

    const [membership] = await db
      .select()
      .from(schema.membership)
      .where(eq(schema.membership.userId, session?.user.id || ""))
      .limit(1);

    if (requireActiveMembership && !membership?.isActive) {
      throw new Error("Membership is not active");
    }

    if (requireRole && membership?.role !== requireRole) {
      throw new Error(`Role '${requireRole}' required`);
    }

    return {
      session,
      membership,
      companyId: membership?.companyId || "",
    };
  };
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
