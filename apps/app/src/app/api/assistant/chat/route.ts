import { NextResponse } from "next/server";
import type { UIMessage } from "ai";
import {
  buildIndiCompactSystemPrompt,
  checkTenantQuota,
  createGeminiMemoryBankClient,
  createIndiFailoverUiStream,
  createZeroLlmIndiResponse,
  DEFAULT_MONTHLY_TOKEN_BUDGET,
  generateConversationTitle,
  getStarterSuggestionsForRoute,
  isIndiAdkRuntimeActive,
  matchRouteCommandFuzzy,
  recordTenantTokenUsage,
  routeIntentZeroLlm,
  runIndiAdkTurn,
  sanitizePageContextSnapshot,
  screenWithModelArmor,
  searchHelpDocsHybrid,
  selectIndiRouteTier,
  toIndiUiMessageResponse,
  warmVertexAuth,
  withAgentTraceSpan,
  type IndiAttachmentContext,
  type IndiEffortLevel,
  type IndiMentionContext,
} from "@coridawn/ai/server";
import {
  createAiChatStore,
  createAiNotesStore,
  createIndiSdkTools,
  getAdaptationProfileSummary,
  getMonthlyAiUsage,
  listAiAttachmentsByIds,
  listUserCompanies,
  listUserPreferenceMemories,
  persistAssistantChatTurn,
  readWorkspaceSnapshot,
  recordMonthlyAiUsage,
  type AiUserRole,
} from "@coridawn/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const chats = createAiChatStore();
const notesStore = createAiNotesStore();

function extractLastUserText(messages: UIMessage[]): {
  text: string;
  isNewUserTurn: boolean;
} {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user") {
    return { text: "", isNewUserTurn: false };
  }
  const textParts = (last.parts ?? [])
    .filter(
      (p): p is { type: "text"; text: string } =>
        p.type === "text" && typeof p.text === "string",
    )
    .map((p) => p.text);
  return { text: textParts.join("\n").trim(), isNewUserTurn: true };
}

export async function POST(request: Request) {
  await warmVertexAuth();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Sign in and select a business to use Indi." },
      { status: 401 },
    );
  }

  let body: {
    id?: string;
    chatId?: string;
    messages?: UIMessage[];
    pageContext?: unknown;
    includePageContext?: boolean;
    mentions?: IndiMentionContext[];
    attachmentIds?: string[];
    effortLevel?: IndiEffortLevel;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request payload." },
      { status: 400 },
    );
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  if (rawMessages.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Type a message first." },
      { status: 400 },
    );
  }

  const tenant = resolution.tenant;
  const scope = scopeFor(tenant);
  const { text: lastUserText, isNewUserTurn } =
    extractLastUserText(rawMessages);
  const attachmentIds = Array.isArray(body.attachmentIds)
    ? body.attachmentIds.slice(0, 5)
    : [];
  const mentions = Array.isArray(body.mentions)
    ? body.mentions.slice(0, 8)
    : [];
  const includePageContext = body.includePageContext !== false;
  const pageContext = includePageContext
    ? sanitizePageContextSnapshot(body.pageContext)
    : null;

  // Rate-limit & monthly token budget check
  const quota = checkTenantQuota(tenant.companyId);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error:
          quota.reason === "rpm_exceeded"
            ? "Too many requests in one minute. Please wait a few seconds and retry."
            : "Monthly AI usage budget reached for this business.",
      },
      { status: 429 },
    );
  }

  // Screen prompt via Google Cloud Model Armor (or local guardrails fallback) before invoking agents
  if (lastUserText) {
    const armorCheck = await screenWithModelArmor({
      text: lastUserText,
      direction: "prompt",
      companyId: tenant.companyId,
    });
    if (!armorCheck.allowed) {
      return createZeroLlmIndiResponse({
        uiMessages: rawMessages,
        text:
          armorCheck.reason ??
          "Request blocked by safety policy before accessing financial tools.",
        suggestions: [],
        elapsedMs: 1,
      });
    }
  }

  // Resolve/create persistent chat thread upfront
  let chatId = body.chatId;
  let chatTitle: string | undefined;
  if (chatId && /^[0-9a-f-]{36}$/i.test(chatId)) {
    const existing = await chats.get(scope, chatId);
    if (!existing) chatId = undefined;
    else chatTitle = existing.chat.title;
  } else {
    chatId = undefined;
  }
  if (!chatId && lastUserText) {
    const generatedTitle = generateConversationTitle(lastUserText);
    const created = await chats.create(scope, {
      scope: "company",
      title: generatedTitle,
    });
    chatId = created.id;
    chatTitle = generatedTitle;
  }

  // Zero-LLM fast path (<10ms) for greetings, identity, refusals, pure navigation
  if (
    isNewUserTurn &&
    lastUserText &&
    attachmentIds.length === 0 &&
    mentions.length === 0
  ) {
    const zeroHit = routeIntentZeroLlm(lastUserText, {
      pathname: pageContext?.pathname ?? "/",
      query: pageContext?.query ?? "",
      hasHistory: rawMessages.length > 1,
    });

    if (zeroHit) {
      const actionCard = zeroHit.route
        ? {
            title: zeroHit.route.title,
            description: zeroHit.route.description,
            actionLabel: `Open ${zeroHit.route.title}`,
            href: zeroHit.route.route,
          }
        : undefined;

      return createZeroLlmIndiResponse({
        uiMessages: rawMessages,
        text: zeroHit.text,
        actionCard,
        suggestions: zeroHit.suggestions,
        elapsedMs: zeroHit.elapsedMs,
        chatId,
        onComplete: async () => {
          if (!chatId) return;
          await persistAssistantChatTurn(scope, {
            chatId,
            question: lastUserText,
            assistantText: zeroHit.text,
            parts: [{ type: "text", text: zeroHit.text }],
            mode: "rule",
            modelId: "zero-llm-router",
            ttftMs: Math.round(zeroHit.elapsedMs),
            totalMs: Math.round(zeroHit.elapsedMs),
          }).catch(() => {});
        },
      });
    }
  }

  const isHowToOrHelp =
    /\b(how\s*(do\s*i|to|can\s*i)|steps?|where\s*(do\s*i|is)|error|why\s+did\s+i\s+get|limit|permission|unable|help\s*doc|guide|shortcut|setup)\b/i.test(
      lastUserText,
    );

  const memoryBank = createGeminiMemoryBankClient();

  // Parallel pre-fetch: help docs only when relevant (<20ms BM25), saved notes, workspace counts, companies, attachments, memory bank, and monthly usage
  const [
    helpSearch,
    notes,
    storedAttachments,
    monthlyUsage,
    workspaceSnapshot,
    authorizedCompanies,
    preferenceMemories,
    memoryBankFacts,
    adaptationProfile,
  ] = await Promise.all([
    lastUserText && isHowToOrHelp
      ? searchHelpDocsHybrid(lastUserText, { limit: 3, useEmbeddings: false })
      : Promise.resolve({ hits: [], elapsedMs: 0, usedVector: false }),
    notesStore.list(scope).catch(() => []),
    attachmentIds.length > 0
      ? listAiAttachmentsByIds(scope, attachmentIds)
      : Promise.resolve([]),
    getMonthlyAiUsage(scope).catch(() => ({
      monthKey: "",
      tokensUsed: 0,
      requestCount: 0,
    })),
    readWorkspaceSnapshot(scope, tenant.role).catch(() => null),
    listUserCompanies(tenant.userId).catch(() => []),
    listUserPreferenceMemories(scope).catch(() => []),
    lastUserText
      ? memoryBank.retrieveTenantMemories(tenant.companyId, lastUserText, 4).catch(() => [])
      : Promise.resolve([]),
    getAdaptationProfileSummary(scope).catch(() => ({
      learningEnabled: true,
      totalPatterns: 0,
      suppressedCount: 0,
      patterns: [],
      promptLines: [] as string[],
    })),
  ]);

  if (monthlyUsage.tokensUsed >= DEFAULT_MONTHLY_TOKEN_BUDGET) {
    return NextResponse.json(
      {
        ok: false,
        error: "This business has reached its monthly Indi AI token budget.",
      },
      { status: 429 },
    );
  }

  // Attach binary image/PDF file parts onto last user message for multimodal Gemini understanding
  const enrichedMessages: UIMessage[] = rawMessages.map((msg, idx) => {
    if (
      idx !== rawMessages.length - 1 ||
      msg.role !== "user" ||
      storedAttachments.length === 0
    ) {
      return msg;
    }
    const mediaParts = storedAttachments
      .filter(
        (a) =>
          a.storageDataBase64 &&
          (a.mimeType.startsWith("image/") || a.mimeType === "application/pdf"),
      )
      .map((a) => ({
        type: "file" as const,
        mediaType: a.mimeType,
        url: `data:${a.mimeType};base64,${a.storageDataBase64}`,
        filename: a.fileName,
      }));
    return {
      ...msg,
      parts: [...(msg.parts ?? []), ...mediaParts],
    };
  });

  const attachmentContexts: IndiAttachmentContext[] = storedAttachments.map(
    (a) => ({
      id: a.id,
      fileName: a.fileName,
      mimeType: a.mimeType,
      extractedText: a.extractedText ?? undefined,
    }),
  );

  const system = buildIndiCompactSystemPrompt({
    companyName: tenant.companyName,
    gstin: tenant.gstin,
    pageContext,
    includePageContext,
    workspaceSnapshot,
    authorizedCompanies: authorizedCompanies.map((c) => ({
      id: c.companyId,
      name: c.name,
      role: c.role,
      gstin: c.gstin,
    })),
    userPreferences: [
      ...preferenceMemories.map((m) => m.value),
      ...memoryBankFacts.map((m) => m.fact),
    ],
    learnedPatterns: adaptationProfile.learningEnabled
      ? adaptationProfile.promptLines
      : undefined,
    confirmedNotes: notes.map((n) => n.text),
    helpHits: helpSearch.hits,
    mentions,
    attachments: attachmentContexts,
    languageMode: tenant.aiLanguage,
  });

  const toolTraces: Array<{
    tool: string;
    input: unknown;
    status: "ok" | "failed" | "refused";
    output: unknown;
  }> = [];

  const tools = createIndiSdkTools(scope, {
    role: (tenant.role as AiUserRole) || "viewer",
    onTrace: (t) => toolTraces.push(t),
  });

  const topHelp = helpSearch.hits[0]?.chunk;
  const matchedNav = topHelp
    ? {
        title: topHelp.title,
        description: `Open ${topHelp.title} in Coridawn.`,
        actionLabel: topHelp.actionLabel,
        href: topHelp.route,
      }
    : isHowToOrHelp
      ? (() => {
          const fuzzy = matchRouteCommandFuzzy(lastUserText);
          return fuzzy
            ? {
                title: fuzzy.title,
                description: fuzzy.description,
                actionLabel: `Open ${fuzzy.title}`,
                href: fuzzy.route,
              }
            : undefined;
        })()
      : undefined;

  const sources = isHowToOrHelp
    ? helpSearch.hits
        .filter((h) => h.score >= 2)
        .map((h) => ({
          id: h.chunk.chunkId,
          title: h.chunk.title,
          heading: h.chunk.heading,
          route: h.chunk.route,
        }))
    : [];

  const effortLevel: IndiEffortLevel =
    body.effortLevel === "fast" || body.effortLevel === "smart"
      ? body.effortLevel
      : "auto";
  const tier = selectIndiRouteTier(
    lastUserText,
    storedAttachments.length > 0,
    effortLevel,
  );
  const suggestions = getStarterSuggestionsForRoute(
    pageContext?.pathname ?? topHelp?.route ?? "/",
    pageContext?.query ?? "",
  ).slice(0, 3);

  return withAgentTraceSpan(
    "indi.copilot.turn",
    {
      companyId: tenant.companyId,
      tier,
      adkEnabled: isIndiAdkRuntimeActive(),
    },
    async () => {
      if (
        isIndiAdkRuntimeActive() &&
        storedAttachments.length === 0 &&
        lastUserText
      ) {
        const adkStartedAt = Date.now();
        const adkResult = await runIndiAdkTurn({
          companyId: tenant.companyId,
          userId: tenant.userId,
          sessionId: chatId ?? body.id ?? "ephemeral",
          userPrompt: lastUserText,
          system,
          tools,
        });
        if (adkResult.usedAdk && adkResult.text) {
          for (const tr of adkResult.toolTraces) {
            toolTraces.push({
              tool: tr.tool,
              input: {},
              status: tr.status,
              output: {},
            });
          }
          return createZeroLlmIndiResponse({
            uiMessages: enrichedMessages,
            text: adkResult.text,
            actionCard: isHowToOrHelp ? matchedNav : undefined,
            suggestions,
            elapsedMs: Date.now() - adkStartedAt,
            chatId,
            onComplete: async () => {
              if (chatId) {
                await persistAssistantChatTurn(scope, {
                  chatId,
                  question: lastUserText,
                  assistantText: adkResult.text,
                  parts: [{ type: "text", text: adkResult.text }],
                  mode: "hosted",
                  modelId: "gemini-4-hydrogen/adk",
                  ttftMs: Date.now() - adkStartedAt,
                  totalMs: Date.now() - adkStartedAt,
                  runs: toolTraces,
                }).catch(() => {});
                await memoryBank
                  .persistSessionState(tenant.companyId, chatId, {
                    agentsInvoked: adkResult.agentsInvoked,
                    lastQuestion: lastUserText.slice(0, 200),
                  })
                  .catch(() => {});
              }
            },
          });
        }
      }

      const stream = createIndiFailoverUiStream({
        uiMessages: enrichedMessages,
        system,
        tools,
        tier,
        effortLevel,
        chatTitle,
        requestSignal: request.signal,
        metadataContext: {
          sources,
          actionCard: isHowToOrHelp ? matchedNav : undefined,
          suggestions,
        },
        onComplete: async ({ text, telemetry }) => {
          if (telemetry.totalTokens > 0) {
            recordTenantTokenUsage(tenant.companyId, telemetry.totalTokens);
            await recordMonthlyAiUsage(scope, {
              tokens: telemetry.totalTokens,
              requests: 1,
            }).catch(() => {});
          }
          if (chatId && lastUserText) {
            await persistAssistantChatTurn(scope, {
              chatId,
              question: lastUserText,
              assistantText: text,
              parts: [{ type: "text", text }],
              mode: "hosted",
              modelId: telemetry.modelId,
              ttftMs: telemetry.ttftMs,
              totalMs: telemetry.totalMs,
              runs: toolTraces,
            }).catch(() => {});
            await memoryBank
              .persistSessionState(tenant.companyId, chatId, {
                modelId: telemetry.modelId,
                lastQuestion: lastUserText.slice(0, 200),
              })
              .catch(() => {});
          }
        },
      });

      return toIndiUiMessageResponse(stream, { chatId, chatTitle });
    },
  );
}

export async function GET(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const scope = scopeFor(resolution.tenant);
  const url = new URL(request.url);
  const chatId = url.searchParams.get("chatId");

  if (chatId && /^[0-9a-f-]{36}$/i.test(chatId)) {
    const detail = await chats.get(scope, chatId);
    if (!detail) {
      return NextResponse.json(
        { ok: false, error: "Conversation not found" },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, ...detail });
  }

  const history = await chats.list(scope);
  return NextResponse.json({ ok: true, history });
}

export async function PATCH(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    chatId?: string;
    title?: string;
  };
  if (!body.chatId || !body.title?.trim()) {
    return NextResponse.json(
      { ok: false, error: "chatId and title required" },
      { status: 400 },
    );
  }
  await chats.rename(
    scopeFor(resolution.tenant),
    body.chatId,
    body.title.trim(),
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const url = new URL(request.url);
  const chatId = url.searchParams.get("chatId");
  if (!chatId) {
    return NextResponse.json(
      { ok: false, error: "chatId required" },
      { status: 400 },
    );
  }
  await chats.remove(scopeFor(resolution.tenant), chatId);
  return NextResponse.json({ ok: true });
}
