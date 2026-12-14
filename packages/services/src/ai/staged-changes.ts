import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import type {
  StagedWorkspaceChangeStatus,
  StagedWorkspaceEntityType,
} from "@coridawn/ai";

const client = createSql();

export type PersistedStagedStatus =
  "pending_review" | "in_review" | "published" | "discarded";

export interface StagedChangeRecord {
  id: string;
  companyId: string;
  userId: string;
  chatId: string | null;
  aiRequestId: string | null;
  idempotencyKey: string;
  entityType: StagedWorkspaceEntityType;
  status: PersistedStagedStatus;
  label: string;
  summary: string;
  routeHint: string;
  stagedPayload: Record<string, unknown>;
  userEditedPayload: Record<string, unknown> | null;
  userEditedDiff: Record<string, { before: unknown; after: unknown }> | null;
  validationWarnings: string[];
  publishedEntityId: string | null;
  publishedHref: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type StagedRow = {
  id: string;
  company_id: string;
  user_id: string;
  chat_id: string | null;
  ai_request_id: string | null;
  idempotency_key: string;
  entity_type: StagedWorkspaceEntityType;
  status: PersistedStagedStatus;
  label: string;
  summary: string;
  route_hint: string;
  staged_payload: Record<string, unknown>;
  user_edited_payload: Record<string, unknown> | null;
  user_edited_diff: Record<string, { before: unknown; after: unknown }> | null;
  validation_warnings: string[] | null;
  published_entity_id: string | null;
  published_href: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

function isMissingRelationError(err: unknown): boolean {
  const code =
    err && typeof err === "object"
      ? (err as { code?: unknown }).code
      : undefined;
  return code === "42P01";
}

function mapRow(r: StagedRow): StagedChangeRecord {
  return {
    id: r.id,
    companyId: r.company_id,
    userId: r.user_id,
    chatId: r.chat_id,
    aiRequestId: r.ai_request_id,
    idempotencyKey: r.idempotency_key,
    entityType: r.entity_type,
    status: r.status,
    label: r.label,
    summary: r.summary,
    routeHint: r.route_hint,
    stagedPayload: r.staged_payload ?? {},
    userEditedPayload: r.user_edited_payload ?? null,
    userEditedDiff: r.user_edited_diff ?? null,
    validationWarnings: Array.isArray(r.validation_warnings)
      ? r.validation_warnings
      : [],
    publishedEntityId: r.published_entity_id,
    publishedHref: r.published_href,
    publishedAt: r.published_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function computeStagedDiff(
  original: Record<string, unknown>,
  edited: Record<string, unknown>,
): Record<string, { before: unknown; after: unknown }> {
  const diff: Record<string, { before: unknown; after: unknown }> = {};
  const keys = new Set([...Object.keys(original), ...Object.keys(edited)]);
  for (const key of keys) {
    const before = original[key];
    const after = edited[key];
    if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) {
      diff[key] = { before: before ?? null, after: after ?? null };
    }
  }
  return diff;
}

export function toUiStagedStatus(
  status: PersistedStagedStatus,
): StagedWorkspaceChangeStatus {
  if (status === "published") return "saved";
  if (status === "discarded") return "discarded";
  if (status === "in_review") return "in_review";
  return "ready";
}

export async function createStagedChange(
  scope: ReportScope,
  input: {
    chatId?: string | null;
    aiRequestId?: string | null;
    idempotencyKey: string;
    entityType: StagedWorkspaceEntityType;
    label: string;
    summary: string;
    routeHint: string;
    stagedPayload: Record<string, unknown>;
    validationWarnings?: string[];
  },
): Promise<StagedChangeRecord | null> {
  try {
    const rows = await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      (tx) =>
        tx.execute<StagedRow>(sql`
          INSERT INTO ai_staged_changes (
            company_id, user_id, chat_id, ai_request_id, idempotency_key,
            entity_type, status, label, summary, route_hint,
            staged_payload, validation_warnings
          ) VALUES (
            ${scope.companyId}::uuid,
            ${scope.userId},
            ${input.chatId ?? null}::uuid,
            ${input.aiRequestId ?? null},
            ${input.idempotencyKey},
            ${input.entityType},
            'pending_review',
            ${input.label},
            ${input.summary},
            ${input.routeHint},
            ${JSON.stringify(input.stagedPayload)}::jsonb,
            ${JSON.stringify(input.validationWarnings ?? [])}::jsonb
          )
          ON CONFLICT (company_id, idempotency_key) DO UPDATE
          SET updated_at = NOW()
          RETURNING *
        `),
    );
    return rows[0] ? mapRow(rows[0]) : null;
  } catch (err) {
    if (isMissingRelationError(err)) return null;
    throw err;
  }
}

export async function listStagedChanges(
  scope: ReportScope,
  options?: { status?: PersistedStagedStatus; chatId?: string; limit?: number },
): Promise<StagedChangeRecord[]> {
  try {
    const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
    const rows = await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      (tx) => {
        if (options?.status && options?.chatId) {
          return tx.execute<StagedRow>(sql`
            SELECT * FROM ai_staged_changes
            WHERE company_id = ${scope.companyId}::uuid
              AND status = ${options.status}
              AND chat_id = ${options.chatId}::uuid
            ORDER BY created_at DESC
            LIMIT ${limit}
          `);
        }
        if (options?.status) {
          return tx.execute<StagedRow>(sql`
            SELECT * FROM ai_staged_changes
            WHERE company_id = ${scope.companyId}::uuid
              AND status = ${options.status}
            ORDER BY created_at DESC
            LIMIT ${limit}
          `);
        }
        if (options?.chatId) {
          return tx.execute<StagedRow>(sql`
            SELECT * FROM ai_staged_changes
            WHERE company_id = ${scope.companyId}::uuid
              AND chat_id = ${options.chatId}::uuid
            ORDER BY created_at DESC
            LIMIT ${limit}
          `);
        }
        return tx.execute<StagedRow>(sql`
          SELECT * FROM ai_staged_changes
          WHERE company_id = ${scope.companyId}::uuid
          ORDER BY created_at DESC
          LIMIT ${limit}
        `);
      },
    );
    return rows.map(mapRow);
  } catch (err) {
    if (isMissingRelationError(err)) return [];
    throw err;
  }
}

export async function getStagedChange(
  scope: ReportScope,
  id: string,
): Promise<StagedChangeRecord | null> {
  try {
    const rows = await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      (tx) =>
        tx.execute<StagedRow>(sql`
          SELECT * FROM ai_staged_changes
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${id}::uuid
          LIMIT 1
        `),
    );
    return rows[0] ? mapRow(rows[0]) : null;
  } catch (err) {
    if (isMissingRelationError(err)) return null;
    throw err;
  }
}

export async function updateStagedChange(
  scope: ReportScope,
  id: string,
  patch: {
    status?: "pending_review" | "in_review";
    fields?: Record<string, unknown>;
    summary?: string;
    validationWarnings?: string[];
  },
): Promise<StagedChangeRecord | null> {
  try {
    return await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const existingRows = await tx.execute<StagedRow>(sql`
        SELECT * FROM ai_staged_changes
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${id}::uuid
        LIMIT 1
      `);
        const existing = existingRows[0];
        if (!existing) return null;
        if (
          existing.status === "published" ||
          existing.status === "discarded"
        ) {
          return mapRow(existing);
        }

        const baseFields =
          existing.user_edited_payload ?? existing.staged_payload ?? {};
        const nextEdited = patch.fields
          ? { ...baseFields, ...patch.fields }
          : existing.user_edited_payload;
        const diff = nextEdited
          ? computeStagedDiff(existing.staged_payload ?? {}, nextEdited)
          : existing.user_edited_diff;

        const updated = await tx.execute<StagedRow>(sql`
        UPDATE ai_staged_changes
        SET status = ${patch.status ?? existing.status},
            user_edited_payload = ${nextEdited ? JSON.stringify(nextEdited) : null}::jsonb,
            user_edited_diff = ${diff ? JSON.stringify(diff) : null}::jsonb,
            summary = ${patch.summary ?? existing.summary},
            validation_warnings = ${JSON.stringify(patch.validationWarnings ?? existing.validation_warnings ?? [])}::jsonb,
            updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${id}::uuid
        RETURNING *
      `);
        return updated[0] ? mapRow(updated[0]) : null;
      },
    );
  } catch (err) {
    if (isMissingRelationError(err)) return null;
    throw err;
  }
}

export async function markStagedChangePublished(
  scope: ReportScope,
  id: string,
  result: {
    entityId: string;
    href: string;
    summary: string;
    finalPayload?: Record<string, unknown>;
  },
): Promise<{ record: StagedChangeRecord | null; alreadyPublished: boolean }> {
  try {
    return await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      async (tx) => {
        const existingRows = await tx.execute<StagedRow>(sql`
        SELECT * FROM ai_staged_changes
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${id}::uuid
        FOR UPDATE
      `);
        const existing = existingRows[0];
        if (!existing) return { record: null, alreadyPublished: false };
        if (existing.status === "published") {
          return { record: mapRow(existing), alreadyPublished: true };
        }

        const finalEdited =
          result.finalPayload ??
          existing.user_edited_payload ??
          existing.staged_payload;
        const diff = computeStagedDiff(
          existing.staged_payload ?? {},
          finalEdited ?? {},
        );

        const updated = await tx.execute<StagedRow>(sql`
        UPDATE ai_staged_changes
        SET status = 'published',
            user_edited_payload = ${JSON.stringify(finalEdited)}::jsonb,
            user_edited_diff = ${JSON.stringify(diff)}::jsonb,
            summary = ${result.summary},
            published_entity_id = ${result.entityId},
            published_href = ${result.href},
            published_at = NOW(),
            updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${id}::uuid
        RETURNING *
      `);

        const publishedRow = updated[0] ? mapRow(updated[0]) : null;

        await tx.execute(sql`
        INSERT INTO audit_log (
          company_id, user_id, action, entity_type, entity_id,
          changes, request_id, reason, before_data, after_data
        ) VALUES (
          ${scope.companyId}::uuid,
          ${scope.userId},
          'ai_staged_publish',
          ${existing.entity_type},
          ${result.entityId},
          ${JSON.stringify({
            stagedId: existing.id,
            aiRequestId: existing.ai_request_id,
            userEditedDiff: diff,
            publishedAt: publishedRow?.publishedAt ?? new Date().toISOString(),
          })}::jsonb,
          ${existing.ai_request_id ?? null},
          'Published AI staged proposal from Review Mode',
          ${JSON.stringify(existing.staged_payload)}::jsonb,
          ${JSON.stringify(finalEdited)}::jsonb
        )
      `);

        return { record: publishedRow, alreadyPublished: false };
      },
    );
  } catch (err) {
    if (isMissingRelationError(err)) {
      return { record: null, alreadyPublished: false };
    }
    throw err;
  }
}

export async function discardStagedChange(
  scope: ReportScope,
  id: string,
): Promise<StagedChangeRecord | null> {
  try {
    const rows = await withTenantTx(
      client,
      scope.companyId,
      scope.userId,
      (tx) =>
        tx.execute<StagedRow>(sql`
          UPDATE ai_staged_changes
          SET status = 'discarded', updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${id}::uuid
            AND status IN ('pending_review', 'in_review')
          RETURNING *
        `),
    );
    return rows[0] ? mapRow(rows[0]) : null;
  } catch (err) {
    if (isMissingRelationError(err)) return null;
    throw err;
  }
}
