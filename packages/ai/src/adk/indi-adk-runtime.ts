import type { ToolSet } from "ai";
import {
  assertValidAiEnvKeys,
  categorizeAiError,
  extractHttpStatusFromError,
  sanitizeApiKey,
  sanitizeHttpHeaders,
  sanitizeHttpHeaderValue,
} from "../env-sanitize";
import { withAgentTraceSpan } from "../platform/cloud-trace";
import { withStepTimeout } from "../sdk/chat-stream";
import {
  isCircuitOpen,
  recordProviderFailure,
  recordProviderSuccess,
} from "../sdk/circuit-breaker";
import {
  assertAllowedModel,
  getScoutModelConfig,
  getMaxOutputTokensForWorkload,
  getVertexAccessToken,
  isGeminiHydrogenModel,
  type ScoutEffortLevel,
  type ScoutModelConfig,
  type ScoutWorkloadKind,
} from "../sdk/provider";
import {
  normalizeGenaiThinkingLevel,
  type ScoutThinkingLevel,
} from "../thinking-level";

const ADK_TOOL_TIMEOUT_MS = 10_000;
const ADK_TURN_DEFAULT_TIMEOUT_MS = 28_000;
const ADK_STREAM_FIRST_CONTENT_TIMEOUT_MS = 10_000;

type AdkModule = typeof import("@google/adk");
let adkModulePromise: Promise<AdkModule> | null = null;

async function getAdkModule(): Promise<AdkModule> {
  if (!adkModulePromise) {
    adkModulePromise = import("@google/adk");
  }
  return adkModulePromise;
}

export const SCOUT_ADK_TOOL_PARTITIONS = {
  orchestrator: [
    "manage_todo_plan",
    "create_plan",
    "ask_clarifying_question",
    "navigate_to_page",
    "read_company_settings",
    "list_my_companies",
    "get_cross_company_summary",
    "compare_my_companies",
    "verify_committed_changes",
    "update_staged_change",
    "stage_ledger_allocation",
  ],
  ledgerVoucher: [
    "get_sales",
    "get_expenses",
    "get_receivables",
    "get_payables",
    "get_party_statement",
    "search_accounting_records",
    "stage_draft_party",
    "stage_draft_invoice",
    "create_invoice_draft",
    "record_receipt_draft",
  ],
  gstStatutory: ["get_gst_summary", "suggest_hsn_sac"],
  inventoryStock: [
    "get_stock_position",
    "search_stock_groups",
    "stage_draft_item",
    "stage_draft_stock_group",
    "create_item_draft",
  ],
  reportStudio: [
    "get_business_snapshot",
    "generate_financial_report",
    "render_chart",
    "cpc_summary",
    "cpc_pnl_comparison",
    "cpc_budget_variance",
    "cpc_needs_allocation",
    "cpc_suggest_reclass",
  ],
} as const;

export interface AdkToolTraceItem {
  tool: string;
  agent: string;
  durationMs: number;
  status: "ok" | "failed";
}

export interface CreateScoutAdkTreeOptions {
  companyId: string;
  system: string;
  tools: ToolSet;
  config?: ScoutModelConfig;
  accessToken?: string;
  effortLevel?: ScoutEffortLevel;
  onToolTrace?: (item: AdkToolTraceItem) => void;
  onToolPayload?: (payload: Record<string, unknown>) => void;
}

function buildAdkFunctionTools(
  adk: AdkModule,
  agentName: string,
  toolNames: readonly string[],
  tools: ToolSet,
  companyId: string,
  onToolTrace?: (item: AdkToolTraceItem) => void,
  onToolPayload?: (payload: Record<string, unknown>) => void,
) {
  const result = [];
  for (const name of toolNames) {
    const sdkTool = tools[name] as
      | {
          description?: string;
          inputSchema?: unknown;
          execute?: (
            input: unknown,
            opts: unknown,
          ) => Promise<unknown> | unknown;
        }
      | undefined;
    if (!sdkTool || typeof sdkTool.execute !== "function") continue;

    const schemaCandidate =
      sdkTool.inputSchema &&
      adk.isZodObject &&
      adk.isZodObject(sdkTool.inputSchema)
        ? sdkTool.inputSchema
        : undefined;

    result.push(
      new adk.FunctionTool({
        name,
        description:
          sdkTool.description ??
          `Coridawn accounting tool ${name} scoped to company ${companyId}.`,
        parameters: schemaCandidate as never,
        execute: async (input) => {
          const startedAt = Date.now();
          return withAgentTraceSpan(
            `scout.adk.tool.${name}`,
            { companyId, agent: agentName, tool: name },
            async () => {
              try {
                const output = await withStepTimeout(
                  Promise.resolve(
                    sdkTool.execute!(input, {
                      toolCallId: `adk_${name}_${Date.now()}`,
                      messages: [],
                    }),
                  ),
                  ADK_TOOL_TIMEOUT_MS,
                  `Tool ${name} timed out after ${ADK_TOOL_TIMEOUT_MS / 1000}s`,
                );
                onToolTrace?.({
                  tool: name,
                  agent: agentName,
                  durationMs: Math.max(0, Date.now() - startedAt),
                  status: "ok",
                });
                if (typeof output === "object" && output !== null) {
                  const rec = output as Record<string, unknown>;
                  if (
                    rec.kind === "todo_plan" ||
                    rec.kind === "clarifying_question" ||
                    rec.kind === "staged_workspace_change" ||
                    rec.kind === "staged_workspace_update"
                  ) {
                    onToolPayload?.(rec);
                  }
                  return rec;
                }
                return { result: output };
              } catch (err) {
                onToolTrace?.({
                  tool: name,
                  agent: agentName,
                  durationMs: Math.max(0, Date.now() - startedAt),
                  status: "failed",
                });
                return {
                  error:
                    err instanceof Error
                      ? err.message
                      : "Tool execution failed",
                };
              }
            },
          );
        },
      }),
    );
  }
  return result;
}

function resolveAgentModel(
  adk: AdkModule,
  modelId: string,
  cfg: ScoutModelConfig,
  accessToken?: string,
) {
  const safeModelId = assertAllowedModel(modelId);
  if (accessToken && cfg.vertexProject) {
    const safeToken = sanitizeHttpHeaderValue(accessToken);
    const authClient = {
      getAccessToken: async () => ({
        token: sanitizeHttpHeaderValue(
          await getVertexAccessToken().catch(() => safeToken),
        ),
        res: null,
      }),
      getRequestHeaders: async () =>
        new Headers(
          sanitizeHttpHeaders({
            Authorization: `Bearer ${await getVertexAccessToken().catch(() => safeToken)}`,
          }),
        ),
    };
    const gemini = new adk.Gemini({
      model: safeModelId,
      vertexai: true,
      project: cfg.vertexProject,
      location: cfg.chatLocation,
      headers: sanitizeHttpHeaders({ Authorization: `Bearer ${safeToken}` }),
    });
    try {
      const seedClient = gemini.apiClient as unknown as {
        constructor: new (opts: Record<string, unknown>) => unknown;
      };
      const httpOptions = (
        gemini as unknown as { getHttpOptions?: () => Record<string, unknown> }
      ).getHttpOptions?.();
      const customClient = new seedClient.constructor({
        vertexai: true,
        project: cfg.vertexProject,
        location: cfg.chatLocation,
        googleAuthOptions: { authClient },
        ...(httpOptions ? { httpOptions } : {}),
      });
      Reflect.set(gemini, "_apiClient", customClient);
    } catch {
      // Fall back safely to default header-configured ADK Gemini client
    }
    return gemini;
  }

  const geminiKeyRes = sanitizeApiKey(
    process.env.GEMINI_API_KEY,
    "GEMINI_API_KEY",
  );
  if (geminiKeyRes.value) {
    return new adk.Gemini({
      model: safeModelId,
      apiKey: geminiKeyRes.value,
    });
  }
  return safeModelId;
}

export function isScoutAdkRuntimeActive(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.SCOUT_ADK_ENABLED === "false" || env.INDI_ADK_ENABLED === "false")
    return false;
  const cfg = getScoutModelConfig(env);
  if (cfg.vertexConfigured) return true;
  const geminiKey = sanitizeApiKey(env.GEMINI_API_KEY, "GEMINI_API_KEY").value;
  return Boolean(geminiKey);
}

function buildAgentGenerateConfig(
  modelId: string,
  thinkingLevel: ScoutThinkingLevel,
  workload: ScoutWorkloadKind,
) {
  const safeModelId = assertAllowedModel(modelId);
  const maxOutputTokens = getMaxOutputTokensForWorkload(workload);
  const genaiLevel = normalizeGenaiThinkingLevel(safeModelId, thinkingLevel);
  const thinkingConfig = {
    thinkingLevel: genaiLevel,
    includeThoughts: genaiLevel !== "LOW" && genaiLevel !== "MINIMAL",
  };
  // Gemini 4 Hydrogen rejects legacy thinkingBudget and forced temperature/topP/topK sampling overrides
  if (isGeminiHydrogenModel(safeModelId)) {
    return {
      maxOutputTokens,
      thinkingConfig,
    } as never;
  }
  return {
    maxOutputTokens,
    thinkingConfig,
    temperature: 0.2,
  } as never;
}

/**
 * Builds Coridawn's Google ADK multi-agent hierarchy:
 * - Root `ScoutOrchestratorAgent` (`gemini-4-hydrogen`, thinkingLevel: HIGH)
 *   - `LedgerVoucherAgent` (`gemini-4-hydrogen`, thinkingLevel: MEDIUM)
 *   - `GstStatutoryAgent` (`gemini-4-hydrogen`, thinkingLevel: HIGH)
 *   - `InventoryStockAgent` (`gemini-4-hydrogen`, thinkingLevel: MEDIUM)
 *   - `ReportStudioAgent` (`gemini-4-hydrogen`, thinkingLevel: HIGH, maxOutputTokens: 32768)
 */
export async function createScoutAdkAgentTree(
  options: CreateScoutAdkTreeOptions,
) {
  const adk = await getAdkModule();
  const cfg = options.config ?? getScoutModelConfig();

  const fastEffort =
    options.effortLevel === "fast" || options.effortLevel === "auto";
  const agentThinkingLevels: Record<
    | "orchestrator"
    | "ledgerVoucher"
    | "gstStatutory"
    | "inventoryStock"
    | "reportStudio",
    ScoutThinkingLevel
  > = fastEffort
    ? {
        orchestrator: "MEDIUM",
        ledgerVoucher: "LOW",
        gstStatutory: "MEDIUM",
        inventoryStock: "LOW",
        reportStudio: "MEDIUM",
      }
    : {
        orchestrator: "HIGH",
        ledgerVoucher: "MEDIUM",
        gstStatutory: "HIGH",
        inventoryStock: "MEDIUM",
        reportStudio: "HIGH",
      };

  const agentMaxOutputTokens = {
    orchestrator: getMaxOutputTokensForWorkload("copilot"),
    ledgerVoucher: getMaxOutputTokensForWorkload("copilot"),
    gstStatutory: getMaxOutputTokensForWorkload("copilot"),
    inventoryStock: getMaxOutputTokensForWorkload("copilot"),
    reportStudio: getMaxOutputTokensForWorkload("report"),
  };

  const ledgerVoucherAgent = new adk.LlmAgent({
    name: "LedgerVoucherAgent",
    description:
      "Drafts and queries sales invoices, purchase bills, receipts, payments, journals, credit/debit notes, party statements, and double-entry balance checks.",
    model: resolveAgentModel(adk, cfg.fastModel, cfg, options.accessToken),
    generateContentConfig: buildAgentGenerateConfig(
      cfg.fastModel,
      agentThinkingLevels.ledgerVoucher,
      "copilot",
    ),
    instruction:
      "You specialize in Coridawn vouchers and ledgers. Always keep AI outputs as drafts/suggestions only, enforce double-entry Dr=Cr, and preserve Indian Rupee formatting.",
    tools: buildAdkFunctionTools(
      adk,
      "LedgerVoucherAgent",
      SCOUT_ADK_TOOL_PARTITIONS.ledgerVoucher,
      options.tools,
      options.companyId,
      options.onToolTrace,
      options.onToolPayload,
    ),
  });

  const gstStatutoryAgent = new adk.LlmAgent({
    name: "GstStatutoryAgent",
    description:
      "Handles GSTR-1/2B/3B summaries, HSN/SAC tax rate lookup, RCM eligibility, and E-Way Bill compliance.",
    model: resolveAgentModel(adk, cfg.smartModel, cfg, options.accessToken),
    generateContentConfig: buildAgentGenerateConfig(
      cfg.smartModel,
      agentThinkingLevels.gstStatutory,
      "copilot",
    ),
    instruction:
      "You specialize in Indian GST, TDS/TCS, HSN/SAC classification, RCM, and E-Way Bill rules. Never invent statutory dates or rates; cite exact retrieved book figures only.",
    tools: buildAdkFunctionTools(
      adk,
      "GstStatutoryAgent",
      SCOUT_ADK_TOOL_PARTITIONS.gstStatutory,
      options.tools,
      options.companyId,
      options.onToolTrace,
      options.onToolPayload,
    ),
  });

  const inventoryStockAgent = new adk.LlmAgent({
    name: "InventoryStockAgent",
    description:
      "Checks stock levels, moving weighted-average/FIFO valuation, batch/godown availability, stock groups, and reorder alerts.",
    model: resolveAgentModel(adk, cfg.fastModel, cfg, options.accessToken),
    generateContentConfig: buildAgentGenerateConfig(
      cfg.fastModel,
      agentThinkingLevels.inventoryStock,
      "copilot",
    ),
    instruction:
      "You specialize in Coridawn inventory, stock items, godowns, and stock-to-GL reconciliation.",
    tools: buildAdkFunctionTools(
      adk,
      "InventoryStockAgent",
      SCOUT_ADK_TOOL_PARTITIONS.inventoryStock,
      options.tools,
      options.companyId,
      options.onToolTrace,
      options.onToolPayload,
    ),
  });

  const reportStudioAgent = new adk.LlmAgent({
    name: "ReportStudioAgent",
    description:
      "Generates read-only financial snapshots, Trial Balance, P&L, Balance Sheet, Cost/Profit Centre variance analytics, and charts.",
    model: resolveAgentModel(adk, cfg.smartModel, cfg, options.accessToken),
    generateContentConfig: buildAgentGenerateConfig(
      cfg.smartModel,
      agentThinkingLevels.reportStudio,
      "report",
    ),
    instruction:
      "You specialize in Coridawn financial reporting, Cost/Profit Centres (CPC), and chart rendering. All SQL and reporting tools are strictly read-only and tenant-scoped.",
    tools: buildAdkFunctionTools(
      adk,
      "ReportStudioAgent",
      SCOUT_ADK_TOOL_PARTITIONS.reportStudio,
      options.tools,
      options.companyId,
      options.onToolTrace,
      options.onToolPayload,
    ),
  });

  const orchestrator = new adk.LlmAgent({
    name: "ScoutOrchestratorAgent",
    description:
      "Coridawn Scout root orchestrator that interprets accounting intent, emits structured To-do plans, and delegates to specialist accounting subagents.",
    model: resolveAgentModel(adk, cfg.smartModel, cfg, options.accessToken),
    generateContentConfig: buildAgentGenerateConfig(
      cfg.smartModel,
      agentThinkingLevels.orchestrator,
      "copilot",
    ),
    instruction: `${options.system}\n\nMulti-agent routing: delegate voucher/party questions to LedgerVoucherAgent, GST/HSN/statutory queries to GstStatutoryAgent, stock/godown queries to InventoryStockAgent, and financial reports/CPC analysis to ReportStudioAgent.`,
    tools: buildAdkFunctionTools(
      adk,
      "ScoutOrchestratorAgent",
      SCOUT_ADK_TOOL_PARTITIONS.orchestrator,
      options.tools,
      options.companyId,
      options.onToolTrace,
      options.onToolPayload,
    ),
    subAgents: [
      ledgerVoucherAgent,
      gstStatutoryAgent,
      inventoryStockAgent,
      reportStudioAgent,
    ],
  });

  return {
    orchestrator,
    subAgents: {
      ledgerVoucherAgent,
      gstStatutoryAgent,
      inventoryStockAgent,
      reportStudioAgent,
    },
    modelStack: {
      orchestrator: cfg.smartModel,
      ledgerVoucher: cfg.fastModel,
      gstStatutory: cfg.smartModel,
      inventoryStock: cfg.fastModel,
      reportStudio: cfg.smartModel,
      audit: cfg.auditModel,
      live: cfg.liveModel,
    },
    agentThinkingLevels,
    agentMaxOutputTokens,
  };
}

export interface RunScoutAdkTurnInput {
  companyId: string;
  userId: string;
  sessionId: string;
  requestId?: string;
  userPrompt: string;
  system: string;
  tools: ToolSet;
  effortLevel?: ScoutEffortLevel;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface RunScoutAdkTurnResult {
  usedAdk: boolean;
  text: string;
  agentsInvoked: string[];
  toolTraces: AdkToolTraceItem[];
  totalTokens?: number;
  statusCode?: number | null;
  abortedBeforeContent?: boolean;
  reason?: string;
}

export interface StreamScoutAdkTurnInput extends RunScoutAdkTurnInput {
  firstContentTimeoutMs?: number;
  onTextDelta: (delta: string) => void;
  onThoughtDelta?: (delta: string) => void;
  onToolPayload?: (payload: Record<string, unknown>) => void;
}

/**
 * Streams a Scout turn incrementally via `@google/adk` `StreamingMode.SSE`
 * with bounded first-token and total timeouts so bytes flush immediately without
 * hitting 60s serverless timeouts.
 */
export async function streamScoutAdkTurn(
  input: StreamScoutAdkTurnInput,
): Promise<RunScoutAdkTurnResult> {
  if (!isScoutAdkRuntimeActive()) {
    return {
      usedAdk: false,
      text: "",
      agentsInvoked: [],
      toolTraces: [],
      abortedBeforeContent: true,
      reason: "adk_not_configured",
    };
  }

  const preCfg = getScoutModelConfig();
  if (isCircuitOpen("vertex", preCfg.smartModel)) {
    return {
      usedAdk: false,
      text: "",
      agentsInvoked: [],
      toolTraces: [],
      statusCode: 429,
      abortedBeforeContent: true,
      reason: "adk_circuit_open",
    };
  }

  return withAgentTraceSpan(
    "scout.adk.stream",
    { companyId: input.companyId, sessionId: input.sessionId },
    async () => {
      const toolTraces: AdkToolTraceItem[] = [];
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      input.signal?.addEventListener("abort", onExternalAbort);

      const firstContentMs = Math.max(
        3_000,
        input.firstContentTimeoutMs ?? ADK_STREAM_FIRST_CONTENT_TIMEOUT_MS,
      );
      const totalMs = Math.max(
        firstContentMs,
        input.timeoutMs ?? ADK_TURN_DEFAULT_TIMEOUT_MS,
      );

      let hasEmittedContent = false;
      let timedOut = false;
      const firstTimer = setTimeout(() => {
        if (!hasEmittedContent) {
          timedOut = true;
          controller.abort();
        }
      }, firstContentMs);
      const totalTimer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, totalMs);

      try {
        assertValidAiEnvKeys(process.env, [
          "GOOGLE_VERTEX_PROJECT",
          "GOOGLE_CLOUD_PROJECT",
          "GOOGLE_CLIENT_EMAIL",
          "GOOGLE_PRIVATE_KEY",
          "GEMINI_API_KEY",
        ]);
        const cfg = getScoutModelConfig();
        const accessToken = cfg.vertexConfigured
          ? await getVertexAccessToken()
          : undefined;
        const { orchestrator } = await createScoutAdkAgentTree({
          companyId: input.companyId,
          system: input.system,
          tools: input.tools,
          config: cfg,
          accessToken,
          effortLevel: input.effortLevel,
          onToolTrace: (trace) => {
            hasEmittedContent = true;
            toolTraces.push(trace);
          },
          onToolPayload: (payload) => {
            hasEmittedContent = true;
            input.onToolPayload?.(payload);
          },
        });

        const adk = await getAdkModule();
        const runner = new adk.InMemoryRunner({
          agent: orchestrator,
          appName: "coridawn-scout",
        });

        const adkUserId = `${input.companyId}:${input.userId}`;
        const adkSessionId = `${input.sessionId}_${Date.now()}`;
        await runner.sessionService.createSession({
          appName: "coridawn-scout",
          userId: adkUserId,
          sessionId: adkSessionId,
        });

        const agentsInvoked = new Set<string>(["ScoutOrchestratorAgent"]);
        let fullText = "";
        let currentPartialText = "";
        let currentPartialThought = "";
        let totalTokens = 0;
        let adkError: string | null = null;

        const streamIter = runner.runAsync({
          userId: adkUserId,
          sessionId: adkSessionId,
          newMessage: {
            role: "user",
            parts: [{ text: input.userPrompt }],
          },
          runConfig: { streamingMode: adk.StreamingMode.SSE },
          abortSignal: controller.signal,
        });

        for await (const event of streamIter) {
          if (controller.signal.aborted) break;
          if (event.author) agentsInvoked.add(event.author);
          if (typeof event.usageMetadata?.totalTokenCount === "number") {
            totalTokens = Math.max(
              totalTokens,
              event.usageMetadata.totalTokenCount,
            );
          }
          if (event.errorMessage || event.errorCode) {
            adkError = `${event.errorCode ?? "ADK_ERROR"}: ${event.errorMessage ?? "Failed"}`;
          }

          if (event.content?.parts) {
            for (const part of event.content.parts) {
              if (typeof part.text !== "string" || !part.text) continue;
              if (part.thought) {
                hasEmittedContent = true;
                if (event.partial) {
                  const delta = part.text.startsWith(currentPartialThought)
                    ? part.text.slice(currentPartialThought.length)
                    : part.text;
                  if (delta) {
                    currentPartialThought += delta;
                    input.onThoughtDelta?.(delta);
                  }
                } else {
                  const tail = part.text.startsWith(currentPartialThought)
                    ? part.text.slice(currentPartialThought.length)
                    : currentPartialThought
                      ? ""
                      : part.text;
                  if (tail) input.onThoughtDelta?.(tail);
                  currentPartialThought = "";
                }
                continue;
              }

              hasEmittedContent = true;
              if (event.partial) {
                const delta = part.text.startsWith(currentPartialText)
                  ? part.text.slice(currentPartialText.length)
                  : part.text;
                if (delta) {
                  currentPartialText += delta;
                  fullText += delta;
                  input.onTextDelta(delta);
                }
              } else {
                const tail = part.text.startsWith(currentPartialText)
                  ? part.text.slice(currentPartialText.length)
                  : currentPartialText
                    ? ""
                    : part.text;
                if (tail) {
                  fullText += tail;
                  input.onTextDelta(tail);
                }
                currentPartialText = "";
              }
            }
          }
        }

        if (!fullText.trim()) {
          const status = adkError ? extractHttpStatusFromError(adkError) : null;
          if (status !== null) {
            recordProviderFailure("vertex", cfg.smartModel, status);
            const cat = categorizeAiError(adkError, {
              requestId: input.requestId,
            });
            console.error(
              JSON.stringify({
                level: "ERROR",
                category: cat.category,
                requestId: input.requestId ?? null,
                provider: "vertex",
                model: cfg.smartModel,
                status,
              }),
            );
          }
          return {
            usedAdk: false,
            text: "",
            agentsInvoked: Array.from(agentsInvoked),
            toolTraces,
            totalTokens,
            statusCode: status,
            abortedBeforeContent: !hasEmittedContent,
            reason: timedOut
              ? "adk_stream_timeout"
              : (adkError ?? "adk_empty_response"),
          };
        }

        recordProviderSuccess("vertex", cfg.smartModel);
        return {
          usedAdk: true,
          text: fullText.trim(),
          agentsInvoked: Array.from(agentsInvoked),
          toolTraces,
          totalTokens,
          statusCode: 200,
        };
      } catch (err) {
        const status = extractHttpStatusFromError(err);
        if (status !== null) {
          recordProviderFailure("vertex", preCfg.smartModel, status);
        }
        const cat = categorizeAiError(err, { requestId: input.requestId });
        console.error(
          JSON.stringify({
            level: "ERROR",
            category: cat.category,
            requestId: input.requestId ?? null,
            provider: "vertex",
            model: preCfg.smartModel,
            status,
          }),
        );
        return {
          usedAdk: false,
          text: "",
          agentsInvoked: [],
          toolTraces,
          statusCode: status,
          abortedBeforeContent: !hasEmittedContent,
          reason: timedOut
            ? "adk_stream_timeout"
            : err instanceof Error
              ? err.message
              : "adk_runtime_error",
        };
      } finally {
        clearTimeout(firstTimer);
        clearTimeout(totalTimer);
        input.signal?.removeEventListener("abort", onExternalAbort);
      }
    },
  );
}

/**
 * Executes a single Scout turn through Google `@google/adk` `InMemoryRunner`
 * with a strict timeout guard. Returns `{ usedAdk: false }` on unconfigured or
 * recoverable failure so callers can inspect diagnostics cleanly.
 */
export async function runScoutAdkTurn(
  input: RunScoutAdkTurnInput,
): Promise<RunScoutAdkTurnResult> {
  if (!isScoutAdkRuntimeActive()) {
    return {
      usedAdk: false,
      text: "",
      agentsInvoked: [],
      toolTraces: [],
      reason: "adk_not_configured",
    };
  }

  return withAgentTraceSpan(
    "scout.adk.orchestrate",
    { companyId: input.companyId, sessionId: input.sessionId },
    async () => {
      const toolTraces: AdkToolTraceItem[] = [];
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      input.signal?.addEventListener("abort", onExternalAbort);
      const timer = setTimeout(
        () => controller.abort(),
        Math.max(3_000, input.timeoutMs ?? ADK_TURN_DEFAULT_TIMEOUT_MS),
      );
      try {
        assertValidAiEnvKeys(process.env, [
          "GOOGLE_VERTEX_PROJECT",
          "GOOGLE_CLOUD_PROJECT",
          "GOOGLE_CLIENT_EMAIL",
          "GOOGLE_PRIVATE_KEY",
          "GEMINI_API_KEY",
        ]);
        const cfg = getScoutModelConfig();
        const accessToken = cfg.vertexConfigured
          ? await getVertexAccessToken()
          : undefined;
        const { orchestrator } = await createScoutAdkAgentTree({
          companyId: input.companyId,
          system: input.system,
          tools: input.tools,
          config: cfg,
          accessToken,
          effortLevel: input.effortLevel,
          onToolTrace: (trace) => toolTraces.push(trace),
        });

        const adk = await getAdkModule();
        const runner = new adk.InMemoryRunner({
          agent: orchestrator,
          appName: "coridawn-scout",
        });

        const adkUserId = `${input.companyId}:${input.userId}`;
        const adkSessionId = `${input.sessionId}_${Date.now()}`;
        await runner.sessionService.createSession({
          appName: "coridawn-scout",
          userId: adkUserId,
          sessionId: adkSessionId,
        });

        const agentsInvoked = new Set<string>(["ScoutOrchestratorAgent"]);
        let text = "";
        let totalTokens = 0;
        let adkError: string | null = null;

        for await (const event of runner.runAsync({
          userId: adkUserId,
          sessionId: adkSessionId,
          newMessage: {
            role: "user",
            parts: [{ text: input.userPrompt }],
          },
          abortSignal: controller.signal,
        })) {
          if (controller.signal.aborted) break;
          if (event.author) agentsInvoked.add(event.author);
          if (typeof event.usageMetadata?.totalTokenCount === "number") {
            totalTokens = Math.max(
              totalTokens,
              event.usageMetadata.totalTokenCount,
            );
          }
          if (event.errorMessage || event.errorCode) {
            adkError = `${event.errorCode ?? "ADK_ERROR"}: ${event.errorMessage ?? "Failed"}`;
          }
          if (event.content?.parts) {
            for (const part of event.content.parts) {
              if (typeof part.text === "string" && !part.thought) {
                text = part.text;
              }
            }
          }
        }

        if (!text.trim()) {
          return {
            usedAdk: false,
            text: "",
            agentsInvoked: Array.from(agentsInvoked),
            toolTraces,
            totalTokens,
            reason: controller.signal.aborted
              ? "adk_turn_timeout"
              : (adkError ?? "adk_empty_response"),
          };
        }

        return {
          usedAdk: true,
          text: text.trim(),
          agentsInvoked: Array.from(agentsInvoked),
          toolTraces,
          totalTokens,
        };
      } catch (err) {
        return {
          usedAdk: false,
          text: "",
          agentsInvoked: [],
          toolTraces,
          reason: controller.signal.aborted
            ? "adk_turn_timeout"
            : err instanceof Error
              ? err.message
              : "adk_runtime_error",
        };
      } finally {
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", onExternalAbort);
      }
    },
  );
}
