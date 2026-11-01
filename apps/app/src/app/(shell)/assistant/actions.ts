"use server";

import { revalidatePath } from "next/cache";
import {
  createAiChatStore,
  type AskResult,
} from "@indisoftpro/services/ai";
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
      title: question.slice(0, 80),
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
