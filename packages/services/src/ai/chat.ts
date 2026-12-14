import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import type { AnswerEnvelope } from "@coridawn/ai";

const client = createSql();

export type ChatScope = "company" | "all";
export type ChatMode = "rule" | "local" | "hosted";
export type ChatOutcome = "exact" | "template" | "refused";

export type AiChatSummary = {
  id: string;
  title: string;
  scope: ChatScope;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
};

export type StoredToolCall = {
  id: string;
  tool: string;
  input: unknown;
  status: "ok" | "failed" | "refused";
  output: unknown;
  error: string | null;
  createdAt: string;
};

export type StoredMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode: ChatMode;
  outcome: ChatOutcome;
  envelope: AnswerEnvelope | null;
  parts?: unknown[] | null;
  createdAt: string;
  toolCalls: StoredToolCall[];
};

export type ToolRun = {
  tool: string;
  input: Record<string, unknown>;
  status: "ok" | "failed" | "refused";
  output?: unknown;
  error?: string | null;
  elapsedMs?: number;
};

export interface AiChatStore {
  create(
    scope: ReportScope,
    input?: { title?: string; scope?: ChatScope },
  ): Promise<{ id: string }>;
  list(scope: ReportScope): Promise<AiChatSummary[]>;
  get(
    scope: ReportScope,
    chatId: string,
  ): Promise<{ chat: AiChatSummary; messages: StoredMessage[] } | null>;
  append(
    scope: ReportScope,
    chatId: string,
    turn: { question: string; answer: AnswerEnvelope; runs: ToolRun[] },
  ): Promise<{ messageId: string }>;
  rename(scope: ReportScope, chatId: string, title: string): Promise<void>;
  remove(scope: ReportScope, chatId: string): Promise<void>;
}

type ChatRow = {
  id: string;
  title: string;
  scope: ChatScope;
  created_at: string;
  updated_at: string;
  message_count: number;
};

type MessageRow = {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode: ChatMode;
  outcome: ChatOutcome;
  envelope: AnswerEnvelope | null;
  parts: unknown[] | null;
  created_at: string;
};

type ToolRow = {
  id: string;
  message_id: string;
  tool: string;
  input: unknown;
  status: "ok" | "failed" | "refused";
  output: unknown;
  error: string | null;
  created_at: string;
};

function toSummary(row: ChatRow): AiChatSummary {
  return {
    id: row.id,
    title: row.title,
    scope: row.scope,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messageCount: Number(row.message_count ?? 0),
  };
}

export function createAiChatStore(): AiChatStore {
  return {
    async create(scope, input) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ id: string }>(sql`
          INSERT INTO ai_chat (company_id, user_id, scope, title)
          VALUES (${scope.companyId}::uuid, ${scope.userId},
                  ${input?.scope ?? "company"}, ${input?.title ?? "New conversation"})
          RETURNING id`),
      );
      return { id: rows[0]!.id };
    },

    async list(scope) {
      const rows = await withTenantTx(
        client,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<ChatRow>(sql`
          SELECT c.id, c.title, c.scope, c.created_at::text, c.updated_at::text,
                 (SELECT COUNT(*) FROM ai_message m WHERE m.chat_id = c.id) AS message_count
          FROM ai_chat c
          WHERE c.company_id = ${scope.companyId}::uuid AND c.user_id = ${scope.userId}
          ORDER BY c.updated_at DESC
          LIMIT 100`),
      );
      return rows.map(toSummary);
    },

    async get(scope, chatId) {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        const chats = await tx.execute<ChatRow>(sql`
          SELECT c.id, c.title, c.scope, c.created_at::text, c.updated_at::text,
                 (SELECT COUNT(*) FROM ai_message m WHERE m.chat_id = c.id) AS message_count
          FROM ai_chat c
          WHERE c.id = ${chatId}::uuid AND c.company_id = ${scope.companyId}::uuid
            AND c.user_id = ${scope.userId}`);
        const chat = chats[0];
        if (!chat) return null;
        const messages = await tx.execute<MessageRow>(sql`
          SELECT id, role, content, mode, outcome, envelope, parts, created_at::text
          FROM ai_message
          WHERE chat_id = ${chatId}::uuid AND company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
          ORDER BY created_at`);
        const tools = await tx.execute<ToolRow>(sql`
          SELECT id, message_id, tool, input, status, output, error, created_at::text
          FROM ai_tool_call
          WHERE company_id = ${scope.companyId}::uuid AND user_id = ${scope.userId}
            AND message_id IN (SELECT id FROM ai_message WHERE chat_id = ${chatId}::uuid)
          ORDER BY created_at`);
        return {
          chat: toSummary(chat),
          messages: messages.map((message) => ({
            id: message.id,
            role: message.role,
            content: message.content,
            mode: message.mode,
            outcome: message.outcome,
            envelope: message.envelope,
            parts: message.parts,
            createdAt: message.created_at,
            toolCalls: tools
              .filter((tool) => tool.message_id === message.id)
              .map((tool) => ({
                id: tool.id,
                tool: tool.tool,
                input: tool.input,
                status: tool.status,
                output: tool.output,
                error: tool.error,
                createdAt: tool.created_at,
              })),
          })),
        };
      });
    },

    async append(scope, chatId, turn) {
      return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          INSERT INTO ai_message (company_id, user_id, chat_id, role, content, mode, outcome)
          VALUES (${scope.companyId}::uuid, ${scope.userId}, ${chatId}::uuid, 'user',
                  ${turn.question}, ${turn.answer.mode}, 'exact')`);
        const created = await tx.execute<{ id: string }>(sql`
          INSERT INTO ai_message (company_id, user_id, chat_id, role, content, mode,
                                  outcome, envelope)
          VALUES (${scope.companyId}::uuid, ${scope.userId}, ${chatId}::uuid, 'assistant',
                  ${turn.answer.skeleton}, ${turn.answer.mode}, ${turn.answer.outcome},
                  ${JSON.stringify(turn.answer)}::jsonb)
          RETURNING id`);
        const messageId = created[0]!.id;
        for (const run of turn.runs) {
          await tx.execute(sql`
            INSERT INTO ai_tool_call (company_id, user_id, message_id, tool, input,
                                      status, output, error)
            VALUES (${scope.companyId}::uuid, ${scope.userId}, ${messageId}::uuid,
                    ${run.tool}, ${JSON.stringify(run.input)}::jsonb, ${run.status},
                    ${run.output ? JSON.stringify(run.output) : null}::jsonb,
                    ${run.error ?? null})`);
        }
        await tx.execute(sql`
          UPDATE ai_chat SET updated_at = NOW()
          WHERE id = ${chatId}::uuid AND company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}`);
        return { messageId };
      });
    },

    async rename(scope, chatId, title) {
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          UPDATE ai_chat SET title = ${title.slice(0, 120)}, updated_at = NOW()
          WHERE id = ${chatId}::uuid AND company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}`),
      );
    },

    async remove(scope, chatId) {
      await withTenantTx(client, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          DELETE FROM ai_chat
          WHERE id = ${chatId}::uuid AND company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}`),
      );
    },
  };
}
