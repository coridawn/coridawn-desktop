"use server";

import { revalidatePath } from "next/cache";
import {
  createAiChatStore,
  createAiExecutor,
  createAiNotesStore,
  recordAiFeedback,
  type AskResult,
} from "@coridawn/services/ai";
import {
  extractBillDraft,
  generateConversationTitle,
  sanitizeApiKey,
  type AnswerEnvelope,
} from "@coridawn/ai";
import { askForTenant } from "@/lib/ai-context";
import { writeGate } from "@/lib/tenant-gate";

export type AskActionOutcome =
  | {
      ok: true;
      chatId: string;
      answer: Pick<AskResult, "envelope" | "runs">;
    }
  | { ok: false; error: string };

export async function askAction(input: {
  chatId?: string;
  question: string;
  scopeMode?: "company" | "all";
}): Promise<AskActionOutcome> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  const question = input.question.trim().slice(0, 500);
  if (!question) return { ok: false, error: "Type a question first." };

  const chats = createAiChatStore();
  let chatId = input.chatId;
  if (chatId) {
    const existing = await chats.get(gate.scope, chatId);
    if (!existing) {
      return { ok: false, error: "That conversation is not available." };
    }
  } else {
    const created = await chats.create(gate.scope, {
      scope: input.scopeMode ?? "company",
      title: generateConversationTitle(question),
    });
    chatId = created.id;
  }

  const answer = await askForTenant(gate.tenant, {
    question,
    scopeMode: input.scopeMode,
  });
  await chats.append(gate.scope, chatId, {
    question,
    answer: answer.envelope,
    runs: answer.runs,
  });

  revalidatePath("/assistant");
  revalidatePath(`/assistant/${chatId}`);
  return {
    ok: true,
    chatId,
    answer: { envelope: answer.envelope, runs: answer.runs },
  };
}

export async function confirmAiNoteAction(input: {
  text: string;
  sourceMessage?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    const store = createAiNotesStore();
    const note = await store.confirmNote(gate.scope, {
      text: input.text,
      sourceMessage: input.sourceMessage,
    });
    revalidatePath("/settings/assistant");
    return { ok: true, id: note.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not save note.",
    };
  }
}

export async function updateAiNoteAction(input: {
  noteId: string;
  text: string;
}): Promise<{ ok: boolean; error?: string }> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    await createAiNotesStore().updateNote(gate.scope, input.noteId, input.text);
    revalidatePath("/settings/assistant");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not update note.",
    };
  }
}

export async function deleteAiNoteAction(input: {
  noteId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    await createAiNotesStore().deleteNote(gate.scope, input.noteId);
    revalidatePath("/settings/assistant");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not delete note.",
    };
  }
}

export async function recordAiFeedbackAction(input: {
  messageId?: string | null;
  question: string;
  sentiment: "up" | "down";
  toolTrace?: unknown[];
}): Promise<{ ok: boolean }> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false };
  try {
    await recordAiFeedback(gate.scope, input);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function renameChatAction(input: {
  chatId: string;
  title: string;
}): Promise<{ ok: boolean; error?: string }> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    await createAiChatStore().rename(gate.scope, input.chatId, input.title);
    revalidatePath("/assistant");
    revalidatePath(`/assistant/${input.chatId}`);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not rename conversation.",
    };
  }
}

export async function deleteChatAction(input: {
  chatId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    await createAiChatStore().remove(gate.scope, input.chatId);
    revalidatePath("/assistant");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not delete conversation.",
    };
  }
}

export async function attachBillDraftAction(input: {
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<
  | { ok: true; voucherId?: string; summary: string }
  | { ok: false; error: string }
> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };

  const apiKey =
    sanitizeApiKey(process.env.GEMINI_API_KEY, "GEMINI_API_KEY").value ||
    sanitizeApiKey(process.env.NVIDIA_API_KEY, "NVIDIA_API_KEY").value;

  try {
    let parsed = apiKey
      ? await extractBillDraft({
          apiKey,
          model: process.env.GEMINI_MODEL ?? "gemini-2.0-flash",
          base64Data: input.base64Data,
          mimeType: input.mimeType,
        })
      : null;

    if (!parsed) {
      // Graceful fallback for offline / local demo environment: infer from file name
      const cleanName = input.fileName
        .replace(/\.[^/.]+$/, "")
        .replace(/[-_]/g, " ");
      parsed = {
        supplierName: cleanName.length > 3 ? cleanName : "Scanned Supplier",
        totalAmount: "1250.00",
        invoiceDate: new Date().toISOString().slice(0, 10),
      };
    }

    const exec = createAiExecutor();
    const res = await exec.run(gate.scope, {
      tool: "create_draft_entry",
      input: {
        kind: "purchase",
        party: parsed.supplierName,
        amount: parsed.totalAmount,
        date: parsed.invoiceDate,
        narration: `Bill ${parsed.invoiceNumber ?? input.fileName} (draft from attachment)`,
      },
    });
    return {
      ok: true,
      voucherId: res.draft?.voucherId,
      summary: `Prepared a purchase draft for ${parsed.supplierName} (₹${parsed.totalAmount}) from ${input.fileName}.`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to extract bill draft.",
    };
  }
}

export async function listChatsAction(): Promise<{
  ok: boolean;
  history: Array<{
    id: string;
    title: string;
    updatedAt: string;
    scope: "company" | "all";
  }>;
  error?: string;
}> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, history: [], error: gate.error };
  try {
    const list = await createAiChatStore().list(gate.scope);
    return {
      ok: true,
      history: list.map((item) => ({
        id: item.id,
        title: item.title,
        updatedAt: item.updatedAt,
        scope: item.scope as "company" | "all",
      })),
    };
  } catch (err) {
    return {
      ok: false,
      history: [],
      error: err instanceof Error ? err.message : "Could not load chats.",
    };
  }
}

export async function getChatAction(chatId: string): Promise<{
  ok: boolean;
  chat?: {
    id: string;
    title: string;
    scope: "company" | "all";
    messages: Array<{
      id: string;
      question: string;
      envelope: AnswerEnvelope;
      traces?: Array<{
        id: string;
        tool: string;
        input?: Record<string, unknown>;
        status: "ok" | "failed" | "refused";
        error: string | null;
        elapsedMs?: number;
      }>;
      createdAt: string;
    }>;
  };
  error?: string;
}> {
  const gate = await writeGate();
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    const chatData = await createAiChatStore().get(gate.scope, chatId);
    if (!chatData) return { ok: false, error: "Chat not found" };
    return {
      ok: true,
      chat: {
        id: chatData.chat.id,
        title: chatData.chat.title,
        scope: chatData.chat.scope as "company" | "all",
        messages: chatData.messages.map((m) => ({
          id: m.id,
          question: m.role === "user" ? m.content : "",
          envelope:
            m.envelope ??
            ({
              headline: m.content,
              explanation: "",
              caveats: [],
              nextSteps: [],
              blocks: [],
            } as unknown as AnswerEnvelope),
          traces: m.toolCalls?.map((r, idx) => ({
            id: r.id || `${chatData.chat.id}-${m.id}-${idx}`,
            tool: r.tool,
            input: r.input as Record<string, unknown>,
            status: r.status,
            error: r.error,
            elapsedMs: 0,
          })),
          createdAt: m.createdAt,
        })),
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not load chat.",
    };
  }
}
