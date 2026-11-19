import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { redactSensitiveForLogs } from "@indisoftpro/ai";

const client = createSql();

export interface MonthlyAiUsage {
  monthKey: string;
  tokensUsed: number;
  requestCount: number;
}

export interface StoredAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  extractedText: string | null;
  storageDataBase64: string | null;
  createdAt: string;
}

function monthKeyNow(now = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function getMonthlyAiUsage(
  scope: ReportScope,
): Promise<MonthlyAiUsage> {
  const monthKey = monthKeyNow();
  const rows = await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    tx.execute<{ tokens_used: number; request_count: number }>(sql`
      SELECT tokens_used, request_count
      FROM ai_usage_monthly
      WHERE company_id = ${scope.companyId}::uuid AND month_key = ${monthKey}
    `),
  );
  const row = rows[0];
  return {
    monthKey,
    tokensUsed: Number(row?.tokens_used ?? 0),
    requestCount: Number(row?.request_count ?? 0),
  };
}

export async function recordMonthlyAiUsage(
  scope: ReportScope,
  input: { tokens: number; requests?: number },
): Promise<void> {
  const monthKey = monthKeyNow();
  const tokens = Math.max(0, Math.round(input.tokens));
  const requests = Math.max(0, Math.round(input.requests ?? 1));
  await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    tx.execute(sql`
      INSERT INTO ai_usage_monthly (company_id, month_key, tokens_used, request_count, updated_at)
      VALUES (${scope.companyId}::uuid, ${monthKey}, ${tokens}, ${requests}, NOW())
      ON CONFLICT (company_id, month_key) DO UPDATE SET
        tokens_used = ai_usage_monthly.tokens_used + EXCLUDED.tokens_used,
        request_count = ai_usage_monthly.request_count + EXCLUDED.request_count,
        updated_at = NOW()
    `),
  );
}

export async function saveAiAttachment(
  scope: ReportScope,
  input: {
    chatId?: string | null;
    fileName: string;
    mimeType: string;
    byteSize: number;
    extractedText?: string | null;
    storageDataBase64?: string | null;
  },
): Promise<{ id: string }> {
  const rows = await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    tx.execute<{ id: string }>(sql`
      INSERT INTO ai_attachment (
        company_id, user_id, chat_id, file_name, mime_type, byte_size, extracted_text, storage_data_base64
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${input.chatId ? sql`${input.chatId}::uuid` : sql`NULL`},
        ${input.fileName.slice(0, 200)},
        ${input.mimeType.slice(0, 120)},
        ${input.byteSize},
        ${input.extractedText ?? null},
        ${input.storageDataBase64 ?? null}
      )
      RETURNING id
    `),
  );
  return { id: rows[0]!.id };
}

export async function listAiAttachmentsByIds(
  scope: ReportScope,
  ids: string[],
): Promise<StoredAttachment[]> {
  if (ids.length === 0) return [];
  const cleanIds = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 8);
  if (cleanIds.length === 0) return [];

  const rows = await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
    tx.execute<{
      id: string;
      file_name: string;
      mime_type: string;
      byte_size: number;
      extracted_text: string | null;
      storage_data_base64: string | null;
      created_at: string;
    }>(sql`
      SELECT id, file_name, mime_type, byte_size, extracted_text, storage_data_base64, created_at::text
      FROM ai_attachment
      WHERE company_id = ${scope.companyId}::uuid
        AND id IN (${sql.join(
          cleanIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `),
  );

  return rows.map((r) => ({
    id: r.id,
    fileName: r.file_name,
    mimeType: r.mime_type,
    byteSize: Number(r.byte_size),
    extractedText: r.extracted_text,
    storageDataBase64: r.storage_data_base64,
    createdAt: r.created_at,
  }));
}

export async function persistAssistantChatTurn(
  scope: ReportScope,
  input: {
    chatId: string;
    question: string;
    assistantText: string;
    parts: unknown[];
    mode?: "rule" | "local" | "hosted";
    modelId?: string | null;
    ttftMs?: number | null;
    totalMs?: number | null;
    runs?: Array<{
      tool: string;
      input: unknown;
      status: "ok" | "failed" | "refused";
      output?: unknown;
      error?: string | null;
    }>;
  },
): Promise<{ assistantMessageId: string }> {
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO ai_message (company_id, user_id, chat_id, role, content, mode, outcome)
      VALUES (${scope.companyId}::uuid, ${scope.userId}, ${input.chatId}::uuid, 'user',
              ${input.question}, ${input.mode ?? "hosted"}, 'exact')
    `);

    const created = await tx.execute<{ id: string }>(sql`
      INSERT INTO ai_message (
        company_id, user_id, chat_id, role, content, mode, outcome, parts, model_id, ttft_ms, total_ms
      )
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${input.chatId}::uuid,
        'assistant',
        ${input.assistantText || "Completed"},
        ${input.mode ?? "hosted"},
        'exact',
        ${JSON.stringify(input.parts)}::jsonb,
        ${input.modelId ?? null},
        ${typeof input.ttftMs === "number" ? Math.round(input.ttftMs) : null},
        ${typeof input.totalMs === "number" ? Math.round(input.totalMs) : null}
      )
      RETURNING id
    `);

    const messageId = created[0]!.id;
    for (const run of input.runs ?? []) {
      await tx.execute(sql`
        INSERT INTO ai_tool_call (company_id, user_id, message_id, tool, input, status, output, error)
        VALUES (
          ${scope.companyId}::uuid,
          ${scope.userId},
          ${messageId}::uuid,
          ${run.tool},
          ${JSON.stringify(run.input ?? {})}::jsonb,
          ${run.status},
          ${run.output ? JSON.stringify(run.output) : null}::jsonb,
          ${run.error ? redactSensitiveForLogs(run.error) : null}
        )
      `);
    }

    await tx.execute(sql`
      UPDATE ai_chat SET updated_at = NOW()
      WHERE id = ${input.chatId}::uuid AND company_id = ${scope.companyId}::uuid
        AND user_id = ${scope.userId}
    `);

    return { assistantMessageId: messageId };
  });
}

export async function saveMessageFeedback(
  scope: ReportScope,
  input: {
    messageId?: string | null;
    question: string;
    sentiment: "up" | "down";
    note?: string | null;
    toolTrace?: unknown[];
  },
): Promise<{ id: string }> {
  const safeQuestion = redactSensitiveForLogs(input.question.slice(0, 500));
  const messageUuid =
    input.messageId && /^[0-9a-f-]{36}$/i.test(input.messageId)
      ? input.messageId
      : null;

  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    if (messageUuid) {
      await tx.execute(sql`
        UPDATE ai_message
        SET feedback = ${input.sentiment}
        WHERE id = ${messageUuid}::uuid
          AND company_id = ${scope.companyId}::uuid
          AND user_id = ${scope.userId}
      `);
    }

    const inserted = await tx.execute<{ id: string }>(sql`
      INSERT INTO ai_feedback (company_id, user_id, message_id, question, sentiment, tool_trace)
      VALUES (
        ${scope.companyId}::uuid,
        ${scope.userId},
        ${messageUuid ? sql`${messageUuid}::uuid` : sql`NULL`},
        ${input.note ? `${safeQuestion} [Note: ${redactSensitiveForLogs(input.note.slice(0, 240))}]` : safeQuestion},
        ${input.sentiment},
        ${JSON.stringify(input.toolTrace ?? [])}::jsonb
      )
      RETURNING id
    `);

    return { id: inserted[0]!.id };
  });
}

export interface MentionVoucherItem {
  id: string;
  voucherNumber: string;
  partyName: string | null;
  voucherType: string;
  date: string;
}

/** Tenant-scoped voucher lookup for `@` mention picker in the AI prompt box. */
export async function listMentionVouchers(
  scope: ReportScope,
  query?: string,
  limit = 12,
): Promise<MentionVoucherItem[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 25);
  const pattern = query?.trim() ? `%${query.trim()}%` : null;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      voucher_number: string;
      party_name: string | null;
      voucher_type: string;
      date: string;
    }>(sql`
      SELECT id::text, voucher_number, party_name, voucher_type, date::text
      FROM voucher
      WHERE company_id = ${scope.companyId}::uuid
        AND is_cancelled = false
        ${pattern ? sql`AND (voucher_number ILIKE ${pattern} OR COALESCE(party_name, '') ILIKE ${pattern})` : sql``}
      ORDER BY date DESC, created_at DESC
      LIMIT ${safeLimit}
    `);
    return rows.map((row) => ({
      id: row.id,
      voucherNumber: row.voucher_number,
      partyName: row.party_name,
      voucherType: row.voucher_type,
      date: row.date,
    }));
  });
}

/** Extracts tabular rows from uploaded Excel workbooks inside services (owns read-excel-file dep). */
export async function extractSpreadsheetRows(
  buffer: Buffer,
): Promise<string | null> {
  try {
    const { default: readXlsx } = await import("read-excel-file/node");
    const sheets = await readXlsx(buffer);
    const rows = sheets[0]?.data ?? [];
    return rows
      .slice(0, 120)
      .map((row) => row.map((cell) => String(cell ?? "")).join(" | "))
      .join("\n");
  } catch {
    return null;
  }
}
