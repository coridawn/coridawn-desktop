import { and, eq } from "drizzle-orm";
import { schema } from "@indisoftpro/db";
import { createDb } from "@indisoftpro/db";
import { auth } from "./auth";

const db = createDb();

/**
 * Set the active company for the current session.
 * Validates that the user has an active membership for the company.
 * @param sessionToken - The session token
 * @param companyId - The company ID to set as active
 * @returns Updated session or null if validation fails
 */
export async function setActiveCompany(
  sessionToken: string,
  companyId: string,
) {
  // First, get the session to find the user
  const [session] = await db
    .select()
    .from(schema.session)
    .where(eq(schema.session.token, sessionToken))
    .limit(1);

  if (!session) {
    return null;
  }

  // Validate that the user has an active membership for this company
  const [membership] = await db
    .select()
    .from(schema.membership)
    .where(
      and(
        eq(schema.membership.companyId, companyId),
        eq(schema.membership.userId, session.userId),
        eq(schema.membership.isActive, true),
      ),
    )
    .limit(1);

  if (!membership) {
    return null;
  }

  // Update the session with the active company
  const [updatedSession] = await db
    .update(schema.session)
    .set({ activeCompanyId: companyId })
    .where(eq(schema.session.token, sessionToken))
    .returning();

  return updatedSession;
}

/**
 * Get the active company for the current session and validate membership.
 * @param sessionToken - The session token
 * @returns Company ID if valid, null otherwise
 */
export async function getActiveCompany(
  sessionToken: string,
): Promise<string | null> {
  const [session] = await db
    .select()
    .from(schema.session)
    .where(eq(schema.session.token, sessionToken))
    .limit(1);

  if (!session?.activeCompanyId) {
    return null;
  }

  // Validate that the membership is still active
  const [membership] = await db
    .select()
    .from(schema.membership)
    .where(
      and(
        eq(schema.membership.companyId, session.activeCompanyId),
        eq(schema.membership.userId, session.userId),
        eq(schema.membership.isActive, true),
      ),
    )
    .limit(1);

  if (!membership) {
    // Clear the invalid active company from session
    await db
      .update(schema.session)
      .set({ activeCompanyId: null })
      .where(eq(schema.session.token, sessionToken));
    return null;
  }

  return session.activeCompanyId;
}

/**
 * Clear the active company from the session.
 * @param sessionToken - The session token
 */
export async function clearActiveCompany(sessionToken: string) {
  await db
    .update(schema.session)
    .set({ activeCompanyId: null })
    .where(eq(schema.session.token, sessionToken));
}
