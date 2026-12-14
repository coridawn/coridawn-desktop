import type { Period, ReportScope } from "@coridawn/contracts";
import {
  hostedProvider,
  ruleProvider,
  sanitizeApiKey,
  verifyGeminiModelsAtBoot,
  type AiMessage,
  type AiProvider,
  type InsightBlock,
  type PageContextSnapshot,
} from "@coridawn/ai";
import {
  ask,
  createAiConfigStore,
  indiaCalendarDate,
  type AiStreamStepEvent,
  type AiUserRole,
  type AskResult,
} from "@coridawn/services/ai";
import type { Tenant } from "./tenant-context";

let bootModelsVerified = false;

async function ensureBootModelCheck() {
  if (bootModelsVerified) return;
  bootModelsVerified = true;
  const geminiKey = sanitizeApiKey(
    process.env.GEMINI_API_KEY,
    "GEMINI_API_KEY",
  );
  if (!geminiKey.value) return;
  try {
    await verifyGeminiModelsAtBoot({
      apiKey: geminiKey.value,
      model: process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
      fastModel: process.env.GEMINI_FAST_MODEL ?? "gemini-2.5-flash-lite",
      embeddingModel:
        process.env.GEMINI_EMBEDDING_MODEL ?? "text-embedding-004",
    });
  } catch (err) {
    console.warn(
      "[ai-boot] Gemini model check notice:",
      err instanceof Error ? err.message : "check skipped",
    );
  }
}

/** Indian financial year: 1 April to 31 March. */
export function currentFy(today = new Date()): Period {
  const year =
    today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  return {
    key: "this_fy",
    from: `${year}-04-01`,
    to: `${year + 1}-03-31`,
  };
}

export function scopeFor(
  tenant: Tenant,
  period: Period = currentFy(),
): ReportScope {
  return {
    companyId: tenant.companyId,
    userId: tenant.userId,
    period,
  };
}

/**
 * The hosted model stays off unless a key is configured for the server and the
 * company's owner has consented. Everything else is the no-model rules.
 */
export function assistantProvider(input: {
  hostedConsent: boolean;
  key?: string;
  model?: string;
  fastModel?: string;
}): AiProvider {
  if (!input.hostedConsent) return ruleProvider();
  const key = input.key;
  if (!key) return ruleProvider();
  return hostedProvider({
    apiKey: key,
    model: input.model ?? "gemini-2.5-flash",
    fastModel: input.fastModel ?? "gemini-2.5-flash-lite",
  });
}

export async function askForTenant(
  tenant: Tenant,
  input: {
    question: string;
    scopeMode?: "company" | "all";
    history?: AiMessage[];
    pageContext?: PageContextSnapshot | null;
    includePageContext?: boolean;
    today?: string;
    onStep?: (step: AiStreamStepEvent) => void;
    onTextDelta?: (delta: string) => void;
    onBlock?: (block: InsightBlock) => void;
  },
): Promise<AskResult> {
  await ensureBootModelCheck();
  const scope = scopeFor(tenant);
  const configStore = createAiConfigStore();
  const config = await configStore.get(scope);
  const key =
    sanitizeApiKey(process.env.GEMINI_API_KEY, "GEMINI_API_KEY").value ??
    undefined;
  let hostedConsent = false;
  let capped = false;

  if (config.hostedEnabled && config.consentAt && config.consentBy && key) {
    const reservation = await configStore.reserveHostedCall(
      scope,
      indiaCalendarDate(),
    );
    hostedConsent = reservation === "allowed";
    capped = reservation === "cap_exceeded";
  }

  const provider = assistantProvider({
    hostedConsent,
    key,
    model: process.env.GEMINI_MODEL,
    fastModel: process.env.GEMINI_FAST_MODEL,
  });

  const result = await ask({
    scope,
    userId: tenant.userId,
    companyName: tenant.companyName,
    role: tenant.role as AiUserRole,
    question: input.question,
    history: input.history,
    pageContext: input.pageContext,
    includePageContext: input.includePageContext,
    scopeMode: input.scopeMode ?? "company",
    today: input.today,
    provider,
    onStep: input.onStep,
    onTextDelta: input.onTextDelta,
    onBlock: input.onBlock,
  });
  if (!capped) return result;

  return {
    ...result,
    envelope: {
      ...result.envelope,
      skeleton: `Hosted AI has reached this business's daily limit. It resets at midnight India Standard Time. ${result.envelope.skeleton}`,
    },
  };
}
