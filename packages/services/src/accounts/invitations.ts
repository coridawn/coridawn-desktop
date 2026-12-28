import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@coridawn/db";
import { assertSeatAvailable } from "../billing/entitlements";
import { emitNotificationEventInTx } from "../notifications/events";

const pgClient = createSql();
const db = createDb();

export const INVITATION_ROLES = [
  "admin",
  "accountant",
  "ca_auditor",
  "staff",
  "viewer",
] as const;

export type InvitationRole = (typeof INVITATION_ROLES)[number];

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  role: z.enum(INVITATION_ROLES),
  isExternalAccountant: z.boolean().optional().default(false),
});

export interface CompanyInvitationRow {
  id: string;
  companyId: string;
  email: string;
  role: string;
  isExternalAccountant: boolean;
  invitedByUserId: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface InvitationLookupResult {
  id: string;
  companyId: string;
  companyName: string;
  companyHandle: string;
  email: string;
  role: string;
  isExternalAccountant: boolean;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  isExpired: boolean;
}

function hashInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export async function createCompanyInvitation(params: {
  companyId: string;
  invitedByUserId: string;
  email: string;
  role: InvitationRole;
  isExternalAccountant?: boolean;
}): Promise<{ invitation: CompanyInvitationRow; rawToken: string }> {
  const email = params.email.trim().toLowerCase();
  const isExternal =
    Boolean(params.isExternalAccountant) ||
    params.role === "accountant" ||
    params.role === "ca_auditor";

  await assertSeatAvailable(params.companyId, params.role, isExternal);

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashInviteToken(rawToken);

  const row = await withTenantTx(
    pgClient,
    params.companyId,
    params.invitedByUserId,
    async (tx) => {
      // Revoke any earlier pending invitation to the same email inside this company
      await tx.execute(sql`
        UPDATE company_invitation
        SET revoked_at = NOW()
        WHERE company_id = ${params.companyId}::uuid
          AND LOWER(email) = ${email}
          AND accepted_at IS NULL
          AND revoked_at IS NULL
      `);

      const inserted = (await tx.execute(sql`
        INSERT INTO company_invitation (
          company_id,
          email,
          role,
          is_external_accountant,
          invited_by_user_id,
          token_hash,
          expires_at
        ) VALUES (
          ${params.companyId}::uuid,
          ${email},
          ${params.role},
          ${isExternal},
          ${params.invitedByUserId},
          ${tokenHash},
          NOW() + INTERVAL '7 days'
        )
        RETURNING
          id::text,
          company_id::text AS "companyId",
          email,
          role,
          is_external_accountant AS "isExternalAccountant",
          invited_by_user_id AS "invitedByUserId",
          expires_at::text AS "expiresAt",
          accepted_at::text AS "acceptedAt",
          revoked_at::text AS "revokedAt",
          created_at::text AS "createdAt"
      `)) as unknown as CompanyInvitationRow[];

      const first = inserted[0];
      if (!first) {
        throw new Error("Could not create company invitation.");
      }

      await recordAuditLogInTx(tx, {
        companyId: params.companyId,
        userId: params.invitedByUserId,
        action: "CREATE_INVITATION",
        entityType: "company_invitation",
        entityId: first.id,
        changes: { email, role: params.role, isExternalAccountant: isExternal },
      });

      await emitNotificationEventInTx(tx, {
        companyId: params.companyId,
        actorUserId: params.invitedByUserId,
        eventType: "team_invitation_sent",
        category: "team_security",
        severity: "info",
        title: isExternal
          ? "External CA / Accountant invited"
          : "Team invitation sent",
        body: `Invited ${email} (${params.role}). Pending acceptance.`,
        link: "/settings/team",
        entityType: "company_invitation",
        entityId: first.id,
        dedupeKey: `invite-sent:${first.id}`,
        targetMinRole: "admin",
        broadcastIfNoTargetMatch: true,
      });

      return first;
    },
  );

  return { invitation: row, rawToken };
}

export async function listCompanyInvitations(
  companyId: string,
  userId: string,
): Promise<CompanyInvitationRow[]> {
  return withTenantTx(pgClient, companyId, userId, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT
        id::text,
        company_id::text AS "companyId",
        email,
        role,
        is_external_accountant AS "isExternalAccountant",
        invited_by_user_id AS "invitedByUserId",
        expires_at::text AS "expiresAt",
        accepted_at::text AS "acceptedAt",
        revoked_at::text AS "revokedAt",
        created_at::text AS "createdAt"
      FROM company_invitation
      WHERE company_id = ${companyId}::uuid
      ORDER BY created_at DESC
      LIMIT 100
    `)) as unknown as CompanyInvitationRow[];
    return rows;
  });
}

export async function revokeCompanyInvitation(params: {
  companyId: string;
  userId: string;
  invitationId: string;
}): Promise<void> {
  await withTenantTx(pgClient, params.companyId, params.userId, async (tx) => {
    await tx
      .update(schema.companyInvitation)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(schema.companyInvitation.id, params.invitationId),
          eq(schema.companyInvitation.companyId, params.companyId),
          isNull(schema.companyInvitation.acceptedAt),
        ),
      );

    await recordAuditLogInTx(tx, {
      companyId: params.companyId,
      userId: params.userId,
      action: "REVOKE_INVITATION",
      entityType: "company_invitation",
      entityId: params.invitationId,
      changes: { revoked: true },
    });
  });
}

export async function getInvitationByToken(
  rawToken: string,
): Promise<InvitationLookupResult | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashInviteToken(rawToken);
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.invitation_token_hash', ${tokenHash}, true)`,
    );
    const rows = (await tx.execute(sql`
      SELECT
        ci.id::text,
        ci.company_id::text AS "companyId",
        COALESCE(NULLIF(c.trade_name, ''), c.legal_name) AS "companyName",
        c.handle AS "companyHandle",
        ci.email,
        ci.role,
        ci.is_external_accountant AS "isExternalAccountant",
        ci.expires_at::text AS "expiresAt",
        ci.accepted_at::text AS "acceptedAt",
        ci.revoked_at::text AS "revokedAt",
        (ci.expires_at <= NOW()) AS "isExpired"
      FROM company_invitation ci
      JOIN company c ON c.id = ci.company_id
      WHERE ci.token_hash = ${tokenHash}
      LIMIT 1
    `)) as unknown as InvitationLookupResult[];
    return rows[0] ?? null;
  });
}

export async function acceptCompanyInvitation(params: {
  rawToken: string;
  userId: string;
  userEmail: string;
}): Promise<{ companyId: string; handle: string; role: string }> {
  const tokenHash = hashInviteToken(params.rawToken);
  const cleanUserEmail = params.userEmail.trim().toLowerCase();

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.user_id', ${params.userId}, true)`,
    );
    await tx.execute(
      sql`SELECT set_config('app.invitation_token_hash', ${tokenHash}, true)`,
    );

    const rows = (await tx.execute(sql`
      SELECT
        ci.id::text,
        ci.company_id::text AS "companyId",
        c.handle AS "companyHandle",
        ci.email,
        ci.role,
        ci.is_external_accountant AS "isExternalAccountant",
        (ci.expires_at <= NOW()) AS "isExpired",
        ci.accepted_at,
        ci.revoked_at
      FROM company_invitation ci
      JOIN company c ON c.id = ci.company_id
      WHERE ci.token_hash = ${tokenHash}
      LIMIT 1
    `)) as unknown as Array<{
      id: string;
      companyId: string;
      companyHandle: string;
      email: string;
      role: string;
      isExternalAccountant: boolean;
      isExpired: boolean;
      accepted_at: Date | string | null;
      revoked_at: Date | string | null;
    }>;

    const inv = rows[0];
    if (!inv) {
      throw new Error("Invitation not found.");
    }
    if (inv.revoked_at) {
      throw new Error("This invitation was revoked by a company admin.");
    }
    if (inv.accepted_at) {
      throw new Error("This invitation has already been accepted.");
    }
    if (inv.isExpired) {
      throw new Error(
        "This invitation has expired. Ask an admin for a fresh invite.",
      );
    }
    if (inv.email.trim().toLowerCase() !== cleanUserEmail) {
      throw new Error(
        `Signed-in account (${cleanUserEmail}) does not match invited email (${inv.email}).`,
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.company_id', ${inv.companyId}, true)`,
    );

    const existingMembership = await tx
      .select({ id: schema.membership.id })
      .from(schema.membership)
      .where(
        and(
          eq(schema.membership.companyId, inv.companyId),
          eq(schema.membership.userId, params.userId),
        ),
      )
      .orderBy(desc(schema.membership.createdAt))
      .limit(1);

    if (existingMembership[0]) {
      await tx
        .update(schema.membership)
        .set({ role: inv.role, isActive: true, updatedAt: new Date() })
        .where(eq(schema.membership.id, existingMembership[0].id));
    } else {
      await tx.insert(schema.membership).values({
        companyId: inv.companyId,
        userId: params.userId,
        role: inv.role,
        isActive: true,
      });
    }

    await tx.execute(sql`
      UPDATE company_invitation
      SET accepted_at = NOW(), accepted_by_user_id = ${params.userId}
      WHERE id = ${inv.id}::uuid
    `);

    await recordAuditLogInTx(tx, {
      companyId: inv.companyId,
      userId: params.userId,
      action: "ACCEPT_INVITATION",
      entityType: "company_invitation",
      entityId: inv.id,
      changes: { email: cleanUserEmail, role: inv.role },
    });

    return {
      companyId: inv.companyId,
      handle: inv.companyHandle,
      role: inv.role,
    };
  });
}

export async function listPendingInvitationsForEmail(
  email: string,
): Promise<InvitationLookupResult[]> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return [];

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.user_email', ${cleanEmail}, true)`,
    );
    const rows = (await tx.execute(sql`
      SELECT
        ci.id::text,
        ci.company_id::text AS "companyId",
        COALESCE(NULLIF(c.trade_name, ''), c.legal_name) AS "companyName",
        c.handle AS "companyHandle",
        ci.email,
        ci.role,
        ci.is_external_accountant AS "isExternalAccountant",
        ci.expires_at::text AS "expiresAt",
        ci.accepted_at::text AS "acceptedAt",
        ci.revoked_at::text AS "revokedAt",
        (ci.expires_at <= NOW()) AS "isExpired"
      FROM company_invitation ci
      JOIN company c ON c.id = ci.company_id
      WHERE LOWER(ci.email) = ${cleanEmail}
        AND ci.accepted_at IS NULL
        AND ci.revoked_at IS NULL
        AND ci.expires_at > NOW()
      ORDER BY ci.created_at DESC
      LIMIT 20
    `)) as unknown as InvitationLookupResult[];
    return rows;
  });
}

export async function acceptCompanyInvitationById(params: {
  invitationId: string;
  userId: string;
  userEmail: string;
}): Promise<{ companyId: string; handle: string; role: string }> {
  const cleanUserEmail = params.userEmail.trim().toLowerCase();

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.user_id', ${params.userId}, true)`,
    );
    await tx.execute(
      sql`SELECT set_config('app.user_email', ${cleanUserEmail}, true)`,
    );

    const rows = (await tx.execute(sql`
      SELECT
        ci.id::text,
        ci.company_id::text AS "companyId",
        c.handle AS "companyHandle",
        ci.email,
        ci.role,
        (ci.expires_at <= NOW()) AS "isExpired",
        ci.accepted_at,
        ci.revoked_at
      FROM company_invitation ci
      JOIN company c ON c.id = ci.company_id
      WHERE ci.id = ${params.invitationId}::uuid
        AND LOWER(ci.email) = ${cleanUserEmail}
      LIMIT 1
    `)) as unknown as Array<{
      id: string;
      companyId: string;
      companyHandle: string;
      email: string;
      role: string;
      isExpired: boolean;
      accepted_at: Date | string | null;
      revoked_at: Date | string | null;
    }>;

    const inv = rows[0];
    if (!inv) {
      throw new Error("Invitation not found for your email.");
    }
    if (inv.revoked_at) {
      throw new Error("This invitation was revoked by a company admin.");
    }
    if (inv.accepted_at) {
      throw new Error("This invitation has already been accepted.");
    }
    if (inv.isExpired) {
      throw new Error(
        "This invitation has expired. Ask an admin for a fresh invite.",
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.company_id', ${inv.companyId}, true)`,
    );

    const existingMembership = await tx
      .select({ id: schema.membership.id })
      .from(schema.membership)
      .where(
        and(
          eq(schema.membership.companyId, inv.companyId),
          eq(schema.membership.userId, params.userId),
        ),
      )
      .orderBy(desc(schema.membership.createdAt))
      .limit(1);

    if (existingMembership[0]) {
      await tx
        .update(schema.membership)
        .set({ role: inv.role, isActive: true, updatedAt: new Date() })
        .where(eq(schema.membership.id, existingMembership[0].id));
    } else {
      await tx.insert(schema.membership).values({
        companyId: inv.companyId,
        userId: params.userId,
        role: inv.role,
        isActive: true,
      });
    }

    await tx.execute(sql`
      UPDATE company_invitation
      SET accepted_at = NOW(), accepted_by_user_id = ${params.userId}
      WHERE id = ${inv.id}::uuid
    `);

    await recordAuditLogInTx(tx, {
      companyId: inv.companyId,
      userId: params.userId,
      action: "ACCEPT_INVITATION",
      entityType: "company_invitation",
      entityId: inv.id,
      changes: { email: cleanUserEmail, role: inv.role },
    });

    return {
      companyId: inv.companyId,
      handle: inv.companyHandle,
      role: inv.role,
    };
  });
}
