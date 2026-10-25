import { eq, and } from "drizzle-orm";
import { schema } from "@indisoftpro/db";
import { createDb } from "@indisoftpro/db";
import { auth } from "./auth";

const db = createDb();

// Get current session
export async function getSession() {
  return await auth.api.getSession({
    headers: await headers(),
  });
}

// Get current user's memberships
export async function getMemberships(userId: string) {
  return await db
    .select()
    .from(schema.membership)
    .where(eq(schema.membership.userId, userId));
}

// Get active membership for a company
export async function getActiveMembership(userId: string, companyId: string) {
  const [membership] = await db
    .select()
    .from(schema.membership)
    .where(
      and(
        eq(schema.membership.userId, userId),
        eq(schema.membership.companyId, companyId),
        eq(schema.membership.isActive, true)
      )
    )
    .limit(1);

  return membership;
}

// Check if user has a specific role in a company
export async function hasRole(userId: string, companyId: string, role: string) {
  const membership = await getActiveMembership(userId, companyId);
  return membership?.role === role;
}

// Require active session (throw if not authenticated)
export async function requireSession() {
  const session = await getSession();
  if (!session?.user) {
    throw new Error("Not authenticated");
  }
  return session;
}

// Require active membership (throw if not a member or inactive)
export async function requireMembership(userId: string, companyId: string) {
  const membership = await getActiveMembership(userId, companyId);
  if (!membership) {
    throw new Error("No active membership found");
  }
  return membership;
}

// Require specific role (throw if not authorized)
export async function requireRole(userId: string, companyId: string, role: string) {
  const membership = await requireMembership(userId, companyId);
  if (membership.role !== role) {
    throw new Error(`Role '${role}' required`);
  }
  return membership;
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
