import { NextResponse } from "next/server";
import { createUIMessageStream, type UIMessage } from "ai";
import {
  acquireAiLane,
  assertValidAiEnvKeys,
  buildScoutCompactSystemPrompt,
  checkTenantQuota,
  createGeminiMemoryBankClient,
  createSafeDeltaFilter,
  createZeroLlmScoutResponse,
  DEFAULT_MONTHLY_TOKEN_BUDGET,
  formatUserFacingAiError,
  generateAiConversationTitle,
  generateConversationTitle,
  getScoutModelConfig,
  getStarterSuggestionsForRoute,
  isScoutAdkRuntimeActive,
  matchRouteCommandFuzzy,
  recordTenantTokenUsage,
  routeIntentZeroLlm,
  sanitizeModelDisclosure,
  sanitizePageContextSnapshot,
  screenWithModelArmor,
  searchHelpDocsHybrid,
  selectScoutRouteTier,
  selectThinkingLevelForTask,
  streamScoutAdkTurn,
  streamScoutModelFailoverToWriter,
  stripUuidsFromDelta,
  summarizeOlderTurnsIfNeeded,
  toScoutUiMessageResponse,
  warmVertexAuth,
  withAgentTraceSpan,
  withStepTimeout,
  type ScoutAttachmentContext,
  type ScoutEffortLevel,
  type ScoutMentionContext,
  type ScoutStreamTelemetry,
} from "@coridawn/ai/server";
import {
  createAiChatStore,
  createAiNotesStore,
  createScoutSdkTools,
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
import { createScoutLiveLookupTools } from "@/lib/ai/scout-lookup-tools";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TOTAL_CHAT_BUDGET_MS = 50_000;
const CONTEXT_FETCH_TIMEOUT_MS = 3_500;

const chats = createAiChatStore();
const notesStore = createAiNotesStore();
const aiTitledChatIds = new Set<string>();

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

function buildInstantPartOneAck(question: string): string | null {
  const q = question.trim();
  if (!q || q.length < 8) return null;
  const lower = q.toLowerCase();

  if (
    /\b(stock\s*item|product|item)\b/i.test(lower) &&
    /\b(create|add|new|prepare|stage|be\s+a|make)\b/i.test(lower)
  ) {
    const qtyMatch =
      /\b(\d+(?:\.\d+)?)\s*(?:opening\s*(?:quantit(?:y|ies)|qty|stock)|pcs|pieces|units?|nos)\b/i.exec(
        q,
      );
    const qtyText = qtyMatch ? ` with ${qtyMatch[1]} in stock` : "";
    return `I'll prepare that item${qtyText} and pick recommended HSN, GST, and draft values for you to review.`;
  }
  if (
    /\b(allocat|cost\s*cent|profit\s*cent|unallocated\s*p&l)\b/i.test(lower)
  ) {
    return "I'll inspect your unallocated P&L entries and stage recommended Cost/Profit Centre allocations for you to review.";
  }
  if (
    /\b(draft|invoice|bill|voucher)\b/i.test(lower) &&
    /\b(create|prepare|stage|make|record|historical|10)\b/i.test(lower)
  ) {
    return "I'll check your party and item masters and prepare those draft entries safely for your review.";
  }
  if (
    /\b(party|customer|supplier|vendor)\b/i.test(lower) &&
    /\b(create|add|new|stage)\b/i.test(lower)
  ) {
    return "I'll prepare the party details and GST classification for you to review.";
  }
  if (
    /\b(gstr|gst|reconcil|sales\s*graph|profit|loss|balance\s*sheet|trial\s*balance|receivable|payable|snapshot|budget|cash\s*flow)\b/i.test(
      lower,
    )
  ) {
    return "I'll check your live Coridawn books and put together the exact figures now.";
  }
  if (
    /\b(how\s*(do\s*i|to|can\s*i)|steps?|where\s*(do\s*i|is)|guide|setup)\b/i.test(
      lower,
    )
  ) {
    return "I'll check the exact steps and screen flow in Coridawn for you.";
  }
  return null;
}

export async function POST(request: Request) {
  const requestStartedAt = Date.now();
  void warmVertexAuth();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Sign in and select a business to use Scout." },
      { status: 401 },
    );
  }

  let body: {
    id?: string;
    chatId?: string;
    messages?: UIMessage[];
    pageContext?: unknown;
    includePageContext?: boolean;
    mentions?: ScoutMentionContext[];
    attachmentIds?: string[];
    effortLevel?: ScoutEffortLevel;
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

  // Screen prompt via Google Cloud Model Armor (bounded timeout with safe pass-through if unreachable)
  if (lastUserText) {
    const armorCheck = await withStepTimeout(
      screenWithModelArmor({
        text: lastUserText,
        direction: "prompt",
        companyId: tenant.companyId,
      }),
      2_500,
    ).catch(() => ({ allowed: true as const, reason: undefined }));
    if (!armorCheck.allowed) {
      return createZeroLlmScoutResponse({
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
    const existing = await withStepTimeout(
      chats.get(scope, chatId),
      CONTEXT_FETCH_TIMEOUT_MS,
    ).catch(() => null);
    if (!existing) chatId = undefined;
    else chatTitle = existing.chat.title;
  } else {
    chatId = undefined;
  }
  if (!chatId && lastUserText) {
    const generatedTitle = generateConversationTitle(lastUserText);
    const created = await withStepTimeout(
      chats.create(scope, {
        scope: "company",
        title: generatedTitle,
      }),
      CONTEXT_FETCH_TIMEOUT_MS,
    ).catch(() => null);
    if (created) {
      chatId = created.id;
    }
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

      return createZeroLlmScoutResponse({
        uiMessages: rawMessages,
        text: zeroHit.text,
        actionCard,
        suggestions: zeroHit.suggestions,
        elapsedMs: zeroHit.elapsedMs,
        chatId,
        chatTitle,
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
  const requestId = `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

  const laneLease = acquireAiLane(tenant.companyId, "interactive");
  if (!laneLease.acquired) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Too many concurrent Scout requests are running for this business. Wait a moment for the active response to finish.",
      },
      { status: 429 },
    );
  }

  const isAdmin =
    tenant.role === "owner" ||
    tenant.role === "admin" ||
    tenant.role === "accountant";

  const stream = createUIMessageStream({
    originalMessages: rawMessages,
    onError: (err) => formatUserFacingAiError(err, { isAdmin, requestId }),
    execute: async ({ writer }) => {
      try {
        // Flush stream start + title + Part 1 instant ack immediately (<500ms TTFT)
        writer.write({ type: "start" });
        if (chatTitle) {
          writer.write({
            type: "data-scout-title",
            data: { title: chatTitle },
          });
        }
        const instantAck = isNewUserTurn
          ? buildInstantPartOneAck(lastUserText)
          : null;
        if (instantAck) {
          writer.write({
            type: "data-scout-ack",
            data: { text: instantAck },
          });
          writer.write({
            type: "data-scout-progress",
            data: { label: "Checking live masters & books…" },
          });
        }

        // Guard AI/Vertex env vars before any provider call so copied ellipsis ('…')
        // or non-ASCII chars fail with a clear configuration message rather than ByteString crash.
        assertValidAiEnvKeys(process.env);

        // Parallel pre-fetch with strict 3.5s ceiling so slow external/DB calls never hang the route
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
            ? withStepTimeout(
                searchHelpDocsHybrid(lastUserText, {
                  limit: 3,
                  useEmbeddings: false,
                }),
                CONTEXT_FETCH_TIMEOUT_MS,
              ).catch(() => ({ hits: [], elapsedMs: 0, usedVector: false }))
            : Promise.resolve({ hits: [], elapsedMs: 0, usedVector: false }),
          withStepTimeout(
            notesStore.list(scope),
            CONTEXT_FETCH_TIMEOUT_MS,
          ).catch(() => []),
          attachmentIds.length > 0
            ? withStepTimeout(
                listAiAttachmentsByIds(scope, attachmentIds),
                CONTEXT_FETCH_TIMEOUT_MS,
              ).catch(() => [])
            : Promise.resolve([]),
          withStepTimeout(
            getMonthlyAiUsage(scope),
            CONTEXT_FETCH_TIMEOUT_MS,
          ).catch(() => ({
            monthKey: "",
            tokensUsed: 0,
            requestCount: 0,
          })),
          withStepTimeout(
            readWorkspaceSnapshot(scope, tenant.role),
            CONTEXT_FETCH_TIMEOUT_MS,
          ).catch(() => null),
          withStepTimeout(
            listUserCompanies(tenant.userId),
            CONTEXT_FETCH_TIMEOUT_MS,
          ).catch(() => []),
          withStepTimeout(
            listUserPreferenceMemories(scope),
            CONTEXT_FETCH_TIMEOUT_MS,
          ).catch(() => []),
          lastUserText
            ? withStepTimeout(
                memoryBank.retrieveTenantMemories(
                  tenant.companyId,
                  lastUserText,
                  4,
                ),
                2_500,
              ).catch(() => [])
            : Promise.resolve([]),
          withStepTimeout(
            getAdaptationProfileSummary(scope),
            CONTEXT_FETCH_TIMEOUT_MS,
          ).catch(() => ({
            learningEnabled: true,
            totalPatterns: 0,
            suppressedCount: 0,
            patterns: [],
            promptLines: [] as string[],
          })),
        ]);

        if (monthlyUsage.tokensUsed >= DEFAULT_MONTHLY_TOKEN_BUDGET) {
          writer.write({
            type: "error",
            errorText:
              "This business has reached its monthly Scout AI token budget.",
          });
          writer.write({
            type: "finish",
            messageMetadata: {
              ttftMs: Date.now() - requestStartedAt,
              totalMs: Date.now() - requestStartedAt,
              modelId: "budget-guard",
              provider: "zero-llm",
              usedFallback: false,
              totalTokens: 0,
              sources: [],
              suggestions: [],
            } satisfies ScoutStreamTelemetry,
          });
          return;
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
                (a.mimeType.startsWith("image/") ||
                  a.mimeType === "application/pdf"),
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

        const attachmentContexts: ScoutAttachmentContext[] =
          storedAttachments.map((a) => ({
            id: a.id,
            fileName: a.fileName,
            mimeType: a.mimeType,
            extractedText: a.extractedText ?? undefined,
          }));

        const system = buildScoutCompactSystemPrompt({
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

        const sdkTools = createScoutSdkTools(scope, {
          role: (tenant.role as AiUserRole) || "viewer",
          chatId,
          aiRequestId: requestId,
          companyStateCode: tenant.stateCode,
          mode: "interactive",
          onTrace: (t) => toolTraces.push(t),
        });
        const lookupTools = createScoutLiveLookupTools(scope, {
          onTrace: (t) => toolTraces.push(t),
        });
        const tools = {
          ...sdkTools,
          ...lookupTools,
        };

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

        for (const src of sources) {
          writer.write({
            type: "source-url",
            sourceId: src.id,
            url: src.route,
            title: `${src.title} · ${src.heading}`,
          });
        }
        if (isHowToOrHelp && matchedNav) {
          writer.write({
            type: "data-scout-action",
            data: matchedNav,
          });
        }

        const effortLevel: ScoutEffortLevel =
          body.effortLevel === "fast" || body.effortLevel === "smart"
            ? body.effortLevel
            : "auto";
        const tier = selectScoutRouteTier(
          lastUserText,
          storedAttachments.length > 0,
          effortLevel,
        );
        const suggestions = getStarterSuggestionsForRoute(
          pageContext?.pathname ?? topHelp?.route ?? "/",
          pageContext?.query ?? "",
        ).slice(0, 3);

        await withAgentTraceSpan(
          "scout.copilot.turn",
          {
            companyId: tenant.companyId,
            tier,
            adkEnabled: isScoutAdkRuntimeActive(),
          },
          async () => {
            const adkPrimary =
              process.env.SCOUT_ADK_PRIMARY === "true" ||
              process.env.INDI_ADK_PRIMARY === "true";
            if (
              adkPrimary &&
              isScoutAdkRuntimeActive() &&
              storedAttachments.length === 0 &&
              lastUserText
            ) {
              const adkStartedAt = Date.now();
              const remainingBudgetMs = Math.max(
                10_000,
                TOTAL_CHAT_BUDGET_MS - (Date.now() - requestStartedAt),
              );
              const sanitizeDelta = createSafeDeltaFilter();
              const adkTextPartId = "adk-text-0";
              const adkThoughtPartId = "adk-thought-0";
              let adkTextStarted = false;
              let adkThoughtStarted = false;
              let adkTtftMs = -1;
              let adkVisibleText = "";

              const adkResult = await streamScoutAdkTurn({
                companyId: tenant.companyId,
                userId: tenant.userId,
                sessionId: chatId ?? body.id ?? "ephemeral",
                requestId,
                userPrompt: lastUserText,
                system,
                tools,
                effortLevel,
                firstContentTimeoutMs: Math.min(10_000, remainingBudgetMs),
                timeoutMs: Math.min(28_000, remainingBudgetMs),
                signal: request.signal,
                onThoughtDelta: (delta) => {
                  if (effortLevel !== "smart" && tier !== "smart") return;
                  const safeThought = stripUuidsFromDelta(
                    sanitizeModelDisclosure(delta),
                  );
                  if (!safeThought) return;
                  if (!adkThoughtStarted) {
                    adkThoughtStarted = true;
                    writer.write({
                      type: "reasoning-start",
                      id: adkThoughtPartId,
                    });
                  }
                  if (adkTtftMs === -1)
                    adkTtftMs = Date.now() - requestStartedAt;
                  writer.write({
                    type: "reasoning-delta",
                    id: adkThoughtPartId,
                    delta: safeThought,
                  });
                },
                onTextDelta: (delta) => {
                  const safe = sanitizeDelta(delta);
                  if (!safe) return;
                  if (adkThoughtStarted) {
                    writer.write({
                      type: "reasoning-end",
                      id: adkThoughtPartId,
                    });
                    adkThoughtStarted = false;
                  }
                  if (!adkTextStarted) {
                    adkTextStarted = true;
                    writer.write({ type: "text-start", id: adkTextPartId });
                  }
                  if (adkTtftMs === -1)
                    adkTtftMs = Date.now() - requestStartedAt;
                  adkVisibleText += safe;
                  writer.write({
                    type: "text-delta",
                    id: adkTextPartId,
                    delta: safe,
                  });
                },
                onToolPayload: (payload) => {
                  if (payload.kind === "todo_plan") {
                    writer.write({ type: "data-scout-todo", data: payload });
                  } else if (payload.kind === "clarifying_question") {
                    writer.write({
                      type: "data-scout-clarification",
                      data: payload,
                    });
                  } else if (payload.kind === "staged_workspace_change") {
                    writer.write({
                      type: "data-scout-staged-change",
                      data: payload,
                    });
                  } else if (payload.kind === "staged_workspace_update") {
                    writer.write({
                      type: "data-scout-staged-update",
                      data: payload,
                    });
                  }
                },
              });

              if (adkThoughtStarted) {
                writer.write({ type: "reasoning-end", id: adkThoughtPartId });
              }
              if (adkTextStarted) {
                writer.write({ type: "text-end", id: adkTextPartId });
              }

              if (
                (adkResult.usedAdk && adkResult.text) ||
                adkVisibleText.trim().length > 0
              ) {
                const finalText = adkVisibleText.trim() || adkResult.text;
                for (const tr of adkResult.toolTraces) {
                  toolTraces.push({
                    tool: tr.tool,
                    input: {},
                    status: tr.status,
                    output: {},
                  });
                }
                const cfg = getScoutModelConfig();
                const adkModelId = `${cfg.smartModel}/adk`;
                const totalMs = Date.now() - adkStartedAt;
                const adkTokens = adkResult.totalTokens ?? 0;
                if (adkTokens > 0) {
                  recordTenantTokenUsage(tenant.companyId, adkTokens);
                  await recordMonthlyAiUsage(scope, {
                    tokens: adkTokens,
                    requests: 1,
                  }).catch(() => {});
                }
                const telemetry: ScoutStreamTelemetry = {
                  ttftMs: adkTtftMs === -1 ? totalMs : adkTtftMs,
                  totalMs: Date.now() - requestStartedAt,
                  modelId: adkModelId,
                  provider: "vertex",
                  usedFallback: false,
                  effortLevel,
                  totalTokens: adkTokens,
                  sources,
                  actionCard: isHowToOrHelp ? matchedNav : undefined,
                  suggestions,
                };
                if (chatId) {
                  const shouldRetitle =
                    rawMessages.length <= 3 ||
                    !chatTitle ||
                    chatTitle === "New conversation" ||
                    chatTitle === "Greeting with no topic raised";
                  if (shouldRetitle && lastUserText) {
                    const aiTitle = await generateAiConversationTitle(
                      lastUserText,
                      finalText,
                      { companyId: tenant.companyId, chatId },
                    ).catch(() => chatTitle);
                    if (aiTitle && aiTitle !== chatTitle) {
                      chatTitle = aiTitle;
                      writer.write({
                        type: "data-scout-title",
                        data: { title: aiTitle },
                      });
                      await chats
                        .rename(scope, chatId, aiTitle)
                        .catch(() => {});
                    }
                  }
                }
                writer.write({
                  type: "finish",
                  messageMetadata: telemetry,
                });
                if (chatId) {
                  await persistAssistantChatTurn(scope, {
                    chatId,
                    question: lastUserText,
                    assistantText: finalText,
                    parts: [{ type: "text", text: finalText }],
                    mode: "hosted",
                    modelId: adkModelId,
                    ttftMs: telemetry.ttftMs,
                    totalMs: telemetry.totalMs,
                    runs: toolTraces,
                  }).catch(() => {});
                  await memoryBank
                    .persistSessionState(tenant.companyId, chatId, {
                      agentsInvoked: adkResult.agentsInvoked,
                      lastQuestion: lastUserText.slice(0, 200),
                    })
                    .catch(() => {});
                }
                return;
              }
            }

            const remainingAfterAdkMs =
              TOTAL_CHAT_BUDGET_MS - (Date.now() - requestStartedAt);
            if (remainingAfterAdkMs < 3_000) {
              writer.write({
                type: "error",
                errorText: formatUserFacingAiError(
                  new Error("AI request timed out before completion."),
                  { isAdmin, requestId },
                ),
              });
              writer.write({
                type: "finish",
                messageMetadata: {
                  ttftMs: Date.now() - requestStartedAt,
                  totalMs: Date.now() - requestStartedAt,
                  modelId: getScoutModelConfig().smartModel,
                  provider: "vertex",
                  usedFallback: false,
                  effortLevel,
                  totalTokens: 0,
                  sources,
                  actionCard: isHowToOrHelp ? matchedNav : undefined,
                  suggestions,
                } satisfies ScoutStreamTelemetry,
              });
              return;
            }
            let backgroundCallsFired = 0;
            const compactedMessages = await summarizeOlderTurnsIfNeeded(
              enrichedMessages,
              {
                companyId: tenant.companyId,
                onBackgroundCall: () => {
                  backgroundCallsFired++;
                },
              },
            );
            const thinkingLevel = selectThinkingLevelForTask(
              lastUserText,
              tier,
              effortLevel,
              { deepForensicOptIn: tier === "audit" },
            );
            await streamScoutModelFailoverToWriter(writer, {
              uiMessages: compactedMessages,
              system,
              tools,
              tier,
              effortLevel,
              thinkingLevel,
              chatTitle,
              requestSignal: request.signal,
              requestId,
              startedAt: requestStartedAt,
              totalTimeoutMs: remainingAfterAdkMs,
              headerAlreadyStarted: true,
              initialBackgroundCallsFired: backgroundCallsFired,
              getBackgroundCallsFired: () => backgroundCallsFired,
              metadataContext: {
                sources,
                actionCard: isHowToOrHelp ? matchedNav : undefined,
                suggestions,
              },
              onBeforeFinish: async ({ text }) => {
                const userTurnsCount = rawMessages.filter(
                  (m) => m.role === "user",
                ).length;
                if (chatId && lastUserText && !aiTitledChatIds.has(chatId)) {
                  const isPlaceholderTitle =
                    !chatTitle ||
                    chatTitle === "New conversation" ||
                    chatTitle === "Greeting with no topic raised" ||
                    /^sure\b/i.test(chatTitle.trim());
                  const shouldRetitle =
                    userTurnsCount <= 1 || isPlaceholderTitle;
                  if (shouldRetitle) {
                    if (aiTitledChatIds.size > 500) aiTitledChatIds.clear();
                    aiTitledChatIds.add(chatId);
                    backgroundCallsFired++;
                    const aiTitle = await generateAiConversationTitle(
                      lastUserText,
                      text,
                      { companyId: tenant.companyId, chatId },
                    ).catch(() => chatTitle);
                    if (aiTitle && aiTitle !== chatTitle) {
                      chatTitle = aiTitle;
                      writer.write({
                        type: "data-scout-title",
                        data: { title: aiTitle },
                      });
                      await chats
                        .rename(scope, chatId, aiTitle)
                        .catch(() => {});
                    }
                  }
                }
              },
              onComplete: async ({ text, telemetry }) => {
                if (telemetry.totalTokens > 0) {
                  recordTenantTokenUsage(
                    tenant.companyId,
                    telemetry.totalTokens,
                  );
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
          },
        );
      } finally {
        laneLease.release();
      }
    },
  });

  return toScoutUiMessageResponse(stream, { chatId, chatTitle });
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
