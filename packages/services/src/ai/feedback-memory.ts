import { and, desc, eq, sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";

const pgClient = createSql();

export type CopilotFeedbackRating = "up" | "down";
export type CopilotFeedbackReasonCode =
  | "inaccurate_numbers"
  | "wrong_action"
  | "misunderstood"
  | "too_wordy"
  | "slow"
  | "helpful"
  | "other";

export interface SaveCopilotFeedbackInput {
  conversationId?: string | null;
  messageId?: string | null;
  question: string;
  rating: CopilotFeedbackRating;
  reasonCode?: CopilotFeedbackReasonCode | null;
  comment?: string | null;
  traceSnapshot?: Record<string, unknown>;
}

export interface UserPreferenceMemoryItem {
  id: string;
  key: string;
  value: string;
  isActive: boolean;
  updatedAt: string;
}

export interface EvalCandidateItem {
  id: string;
  question: string;
  expectedBehavior: string | null;
  traceSnapshotJson: Record<string, unknown>;
  createdAt: string;
}

function derivePreferenceFromFeedback(input: SaveCopilotFeedbackInput): {
  key: string;
  value: string;
} | null {
  if (input.rating !== "down") return null;
  if (input.reasonCode === "too_wordy") {
    return {
      key: "response_verbosity",
      value: "Keep replies brief, scannable, and concise.",
    };
  }
  const note = (input.comment ?? "").trim();
  if (note && note.length >= 4 && note.length <= 140) {
    if (/\b(concise|short|brief|bullet|summary)\b/i.test(note)) {
      return {
        key: "response_verbosity",
        value: note,
      };
    }
    if (/\b(hinglish|hindi|english)\b/i.test(note)) {
      return {
        key: "preferred_language_style",
        value: note,
      };
    }
    if (/\b(gst|cgst|sgst|igst|hsn|sac|table)\b/i.test(note)) {
      return {
        key: "formatting_preference",
        value: note,
      };
    }
  }
  return null;
}

export async function saveCopilotFeedback(
  scope: ReportScope,
  input: SaveCopilotFeedbackInput,
): Promise<{
  feedbackId: string;
  learnedPreference?: { key: string; value: string } | null;
  evalCandidateCreated: boolean;
}> {
  const cleanQuestion = input.question.trim().slice(0, 500) || "Assistant turn";
  const cleanComment = input.comment?.trim().slice(0, 500) || null;
  const safeConversationId =
    input.conversationId && /^[0-9a-f-]{36}$/i.test(input.conversationId)
      ? input.conversationId
      : null;

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [inserted] = await tx
      .insert(schema.aiMessageFeedback)
      .values({
        companyId: scope.companyId,
        userId: scope.userId,
        conversationId: safeConversationId,
        messageId: input.messageId ?? null,
        rating: input.rating,
        reasonCode: input.reasonCode ?? null,
        comment: cleanComment,
        traceSnapshotJson: input.traceSnapshot ?? {},
      })
      .returning({ id: schema.aiMessageFeedback.id });

    const feedbackId = inserted!.id;
    let evalCandidateCreated = false;
    let learnedPreference: { key: string; value: string } | null = null;

    if (input.rating === "down") {
      await tx.insert(schema.aiEvalCandidate).values({
        companyId: scope.companyId,
        userId: scope.userId,
        feedbackId,
        question: cleanQuestion,
        expectedBehavior:
          cleanComment ??
          (input.reasonCode
            ? `Avoid ${input.reasonCode.replace(/_/g, " ")}`
            : null),
        traceSnapshotJson: input.traceSnapshot ?? {},
      });
      evalCandidateCreated = true;

      learnedPreference = derivePreferenceFromFeedback(input);
      if (learnedPreference) {
        await tx
          .insert(schema.aiUserPreferenceMemory)
          .values({
            companyId: scope.companyId,
            userId: scope.userId,
            key: learnedPreference.key,
            value: learnedPreference.value,
            sourceFeedbackId: feedbackId,
            isActive: true,
          })
          .onConflictDoUpdate({
            target: [
              schema.aiUserPreferenceMemory.companyId,
              schema.aiUserPreferenceMemory.userId,
              schema.aiUserPreferenceMemory.key,
            ],
            set: {
              value: sql`excluded.value`,
              sourceFeedbackId: feedbackId,
              isActive: true,
              updatedAt: sql`now()`,
            },
          });
      }
    }

    return {
      feedbackId,
      learnedPreference,
      evalCandidateCreated,
    };
  });
}

export async function listUserPreferenceMemories(
  scope: ReportScope,
): Promise<UserPreferenceMemoryItem[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx
      .select({
        id: schema.aiUserPreferenceMemory.id,
        key: schema.aiUserPreferenceMemory.key,
        value: schema.aiUserPreferenceMemory.value,
        isActive: schema.aiUserPreferenceMemory.isActive,
        updatedAt: schema.aiUserPreferenceMemory.updatedAt,
      })
      .from(schema.aiUserPreferenceMemory)
      .where(
        and(
          eq(schema.aiUserPreferenceMemory.companyId, scope.companyId),
          eq(schema.aiUserPreferenceMemory.userId, scope.userId),
          eq(schema.aiUserPreferenceMemory.isActive, true),
        ),
      )
      .orderBy(desc(schema.aiUserPreferenceMemory.updatedAt))
      .limit(10);

    return rows.map((r) => ({
      id: r.id,
      key: r.key,
      value: r.value,
      isActive: r.isActive,
      updatedAt: r.updatedAt.toISOString(),
    }));
  });
}

export async function upsertUserPreferenceMemory(
  scope: ReportScope,
  input: { key: string; value: string },
): Promise<UserPreferenceMemoryItem> {
  const key = input.key.trim().slice(0, 60);
  const value = input.value.trim().slice(0, 200);
  if (!key || !value) {
    throw new Error("Preference key and value are required.");
  }
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [row] = await tx
      .insert(schema.aiUserPreferenceMemory)
      .values({
        companyId: scope.companyId,
        userId: scope.userId,
        key,
        value,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: [
          schema.aiUserPreferenceMemory.companyId,
          schema.aiUserPreferenceMemory.userId,
          schema.aiUserPreferenceMemory.key,
        ],
        set: {
          value: sql`excluded.value`,
          isActive: true,
          updatedAt: sql`now()`,
        },
      })
      .returning();

    return {
      id: row!.id,
      key: row!.key,
      value: row!.value,
      isActive: row!.isActive,
      updatedAt: row!.updatedAt.toISOString(),
    };
  });
}

export async function deleteUserPreferenceMemory(
  scope: ReportScope,
  memoryId?: string | null,
): Promise<{ deletedCount: number }> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    if (memoryId) {
      const deleted = await tx
        .delete(schema.aiUserPreferenceMemory)
        .where(
          and(
            eq(schema.aiUserPreferenceMemory.id, memoryId),
            eq(schema.aiUserPreferenceMemory.companyId, scope.companyId),
            eq(schema.aiUserPreferenceMemory.userId, scope.userId),
          ),
        )
        .returning({ id: schema.aiUserPreferenceMemory.id });
      return { deletedCount: deleted.length };
    }
    const deletedAll = await tx
      .delete(schema.aiUserPreferenceMemory)
      .where(
        and(
          eq(schema.aiUserPreferenceMemory.companyId, scope.companyId),
          eq(schema.aiUserPreferenceMemory.userId, scope.userId),
        ),
      )
      .returning({ id: schema.aiUserPreferenceMemory.id });
    return { deletedCount: deletedAll.length };
  });
}

export async function listAiEvalCandidates(
  scope: ReportScope,
  limit = 50,
): Promise<EvalCandidateItem[]> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx
      .select({
        id: schema.aiEvalCandidate.id,
        question: schema.aiEvalCandidate.question,
        expectedBehavior: schema.aiEvalCandidate.expectedBehavior,
        traceSnapshotJson: schema.aiEvalCandidate.traceSnapshotJson,
        createdAt: schema.aiEvalCandidate.createdAt,
      })
      .from(schema.aiEvalCandidate)
      .where(eq(schema.aiEvalCandidate.companyId, scope.companyId))
      .orderBy(desc(schema.aiEvalCandidate.createdAt))
      .limit(Math.min(200, Math.max(1, limit)));

    return rows.map((r) => ({
      id: r.id,
      question: r.question,
      expectedBehavior: r.expectedBehavior,
      traceSnapshotJson: r.traceSnapshotJson,
      createdAt: r.createdAt.toISOString(),
    }));
  });
}
