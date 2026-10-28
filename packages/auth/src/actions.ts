import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { schema } from "@indisoftpro/db";
import { createDb } from "@indisoftpro/db";
import { auth } from "./auth";

const db = createDb();

// Define reusable action/route guards
export async function defineAction<T extends z.ZodTypeAny>({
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
  handler: (
    data: z.infer<T>,
    context: {
      session: any;
      membership: any;
      companyId: string;
    },
  ) => Promise<any>;
}) {
  return async (data: z.infer<T>, headersFn: () => Promise<Headers>) => {
    // Validate input
    const validated = schema.parse(data);

    // Get session
    const session = await auth.api.getSession({
      headers: await headersFn(),
    });

    if (requireSession && !session?.user) {
      throw new Error("Not authenticated");
    }

    // Get membership
    const [membership] = await db
      .select()
      .from((schema as any).membership)
      .where(eq((schema as any).membership.userId, session?.user.id || ""))
      .limit(1);

    if (requireActiveMembership && !(membership as any)?.isActive) {
      throw new Error("Membership is not active");
    }

    if (requireRole && (membership as any)?.role !== requireRole) {
      throw new Error(`Role '${requireRole}' required`);
    }

    // Get companyId from membership or request
    const companyId = (membership as any)?.companyId || "";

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
  return async (headersFn: () => Promise<Headers>) => {
    const session = await auth.api.getSession({
      headers: await headersFn(),
    });

    if (requireSession && !session?.user) {
      throw new Error("Not authenticated");
    }

    const [membership] = await db
      .select()
      .from((schema as any).membership)
      .where(eq((schema as any).membership.userId, session?.user.id || ""))
      .limit(1);

    if (requireActiveMembership && !(membership as any)?.isActive) {
      throw new Error("Membership is not active");
    }

    if (requireRole && (membership as any)?.role !== requireRole) {
      throw new Error(`Role '${requireRole}' required`);
    }

    return {
      session,
      membership,
      companyId: membership?.companyId || "",
    };
  };
}
