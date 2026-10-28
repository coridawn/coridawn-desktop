import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { and, eq } from "drizzle-orm";
import { schema } from "@indisoftpro/db";
import { createDb } from "@indisoftpro/db";
import { auth } from "../auth";

const db = createDb();

describe("Auth session and membership tests", () => {
  const testUserId = "test-session-revocation-user";
  const testCompanyId = "a0000000-0000-4000-8000-000000000001";
  let testSessionToken: string;

  beforeEach(async () => {
    // Create test user
    await db
      .insert(schema.user)
      .values({
        id: testUserId,
        email: "test-session@example.com",
      })
      .onConflictDoNothing();

    // Create test company
    await db
      .insert(schema.company)
      .values({
        id: testCompanyId,
        legalName: "Test Company",
        ownerUserId: testUserId,
      })
      .onConflictDoNothing();

    // Create test membership
    await db
      .insert(schema.membership)
      .values({
        companyId: testCompanyId,
        userId: testUserId,
        role: "owner",
        isActive: true,
      })
      .onConflictDoNothing();

    // Create test session
    const [session] = await db
      .insert(schema.session)
      .values({
        id: `session-${Date.now()}`,
        userId: testUserId,
        token: `test-token-${Date.now()}`,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24), // 24 hours
      })
      .returning();

    testSessionToken = session?.token || "";
  });

  afterEach(async () => {
    // Cleanup test data
    await db
      .delete(schema.session)
      .where(eq(schema.session.userId, testUserId));
    await db
      .delete(schema.membership)
      .where(eq(schema.membership.userId, testUserId));
    await db.delete(schema.company).where(eq(schema.company.id, testCompanyId));
    await db.delete(schema.user).where(eq(schema.user.id, testUserId));
  });

  describe("revoked session denial", () => {
    it("should return 401 after session is deleted from database", async () => {
      // Create a headers object with the session token
      const headers = new Headers();
      headers.set("cookie", `indisoftpro.session-token=${testSessionToken}`);

      // Verify session exists before deletion
      const [existingSession] = await db
        .select()
        .from(schema.session)
        .where(eq(schema.session.token, testSessionToken))
        .limit(1);
      expect(existingSession).toBeDefined();

      // Delete the session from database
      await db
        .delete(schema.session)
        .where(eq(schema.session.token, testSessionToken));

      // Verify session is deleted
      const [deletedSession] = await db
        .select()
        .from(schema.session)
        .where(eq(schema.session.token, testSessionToken))
        .limit(1);
      expect(deletedSession).toBeUndefined();

      // Try to get session with deleted token
      const sessionData = await auth.api.getSession({
        headers: headers as any,
      });

      // Should return null (401 equivalent in API context)
      expect(sessionData).toBeNull();
    });
  });

  describe("deactivated membership denial", () => {
    it("should clear active company and deny access when membership is deactivated", async () => {
      // Set active company on session
      await db
        .update(schema.session)
        .set({ activeCompanyId: testCompanyId })
        .where(eq(schema.session.token, testSessionToken));

      // Verify active company is set
      const [sessionBefore] = await db
        .select()
        .from(schema.session)
        .where(eq(schema.session.token, testSessionToken))
        .limit(1);
      expect(sessionBefore?.activeCompanyId).toBe(testCompanyId);

      // Deactivate membership
      await db
        .update(schema.membership)
        .set({ isActive: false })
        .where(
          and(
            eq(schema.membership.companyId, testCompanyId),
            eq(schema.membership.userId, testUserId),
          ),
        );

      // Try to get active company (should be cleared due to validation)
      const { getActiveCompany } = await import("../session");
      const activeCompany = await getActiveCompany(testSessionToken);

      // Should return null because membership is inactive
      expect(activeCompany).toBeNull();

      // Verify active company was cleared from session
      const [sessionAfter] = await db
        .select()
        .from(schema.session)
        .where(eq(schema.session.token, testSessionToken))
        .limit(1);
      expect(sessionAfter?.activeCompanyId).toBeNull();
    });
  });
});
