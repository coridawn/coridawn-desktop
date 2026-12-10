import type { ToolSet } from "ai";
import { sanitizeApiKey } from "../env-sanitize";
import { withAgentTraceSpan } from "../platform/cloud-trace";
import {
  getIndiModelConfig,
  getMaxOutputTokensForWorkload,
  getVertexAccessToken,
  isGeminiHydrogenModel,
  type IndiModelConfig,
  type IndiWorkloadKind,
} from "../sdk/provider";
import {
  toGenaiThinkingLevel,
  type IndiThinkingLevel,
} from "../thinking-level";

type AdkModule = typeof import("@google/adk");
let adkModulePromise: Promise<AdkModule> | null = null;

async function getAdkModule(): Promise<AdkModule> {
  if (!adkModulePromise) {
    adkModulePromise = import("@google/adk");
  }
  return adkModulePromise;
}

export const INDI_ADK_TOOL_PARTITIONS = {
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

export interface CreateIndiAdkTreeOptions {
  companyId: string;
  system: string;
  tools: ToolSet;
  config?: IndiModelConfig;
  accessToken?: string;
  onToolTrace?: (item: AdkToolTraceItem) => void;
}

function buildAdkFunctionTools(
  adk: AdkModule,
  agentName: string,
  toolNames: readonly string[],
  tools: ToolSet,
  companyId: string,
  onToolTrace?: (item: AdkToolTraceItem) => void,
) {
  const result = [];
  for (const name of toolNames) {
    const sdkTool = tools[name] as
      | {
          description?: string;
          inputSchema?: unknown;
          execute?: (input: unknown, opts: unknown) => Promise<unknown> | unknown;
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
            `indi.adk.tool.${name}`,
            { companyId, agent: agentName, tool: name },
            async () => {
              try {
                const output = await sdkTool.execute!(input, {
                  toolCallId: `adk_${name}_${Date.now()}`,
                  messages: [],
                });
                onToolTrace?.({
                  tool: name,
                  agent: agentName,
                  durationMs: Math.max(0, Date.now() - startedAt),
                  status: "ok",
                });
                return typeof output === "object" && output !== null
                  ? output
                  : { result: output };
              } catch (err) {
                onToolTrace?.({
                  tool: name,
                  agent: agentName,
                  durationMs: Math.max(0, Date.now() - startedAt),
                  status: "failed",
                });
                return {
                  error:
                    err instanceof Error ? err.message : "Tool execution failed",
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
  cfg: IndiModelConfig,
  accessToken?: string,
) {
  if (accessToken && cfg.vertexProject) {
    const authClient = {
      getAccessToken: async () => ({
        token: await getVertexAccessToken().catch(() => accessToken),
        res: null,
      }),
      getRequestHeaders: async () =>
        new Headers({
          Authorization: `Bearer ${await getVertexAccessToken().catch(() => accessToken)}`,
        }),
    };
    const gemini = new adk.Gemini({
      model: modelId,
      vertexai: true,
      project: cfg.vertexProject,
      location: cfg.chatLocation,
      headers: { Authorization: `Bearer ${accessToken}` },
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
  return modelId;
}

export function isIndiAdkRuntimeActive(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.INDI_ADK_ENABLED === "false") return false;
  const cfg = getIndiModelConfig(env);
  if (cfg.vertexConfigured) return true;
  const geminiKey = sanitizeApiKey(env.GEMINI_API_KEY, "GEMINI_API_KEY").value;
  return Boolean(geminiKey);
}

function buildAgentGenerateConfig(
  modelId: string,
  thinkingLevel: IndiThinkingLevel,
  workload: IndiWorkloadKind,
) {
  const maxOutputTokens = getMaxOutputTokensForWorkload(workload);
  const genaiLevel = toGenaiThinkingLevel(thinkingLevel);
  const thinkingConfig = {
    thinkingLevel: genaiLevel,
    includeThoughts: genaiLevel !== "LOW",
  };
  // Gemini 4 Hydrogen rejects legacy thinkingBudget and forced temperature/topP/topK sampling overrides
  if (isGeminiHydrogenModel(modelId)) {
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
 * - Root `IndiOrchestratorAgent` (`gemini-4-hydrogen`, thinkingLevel: HIGH)
 *   - `LedgerVoucherAgent` (`gemini-4-hydrogen`, thinkingLevel: MEDIUM)
 *   - `GstStatutoryAgent` (`gemini-4-hydrogen`, thinkingLevel: HIGH)
 *   - `InventoryStockAgent` (`gemini-4-hydrogen`, thinkingLevel: MEDIUM)
 *   - `ReportStudioAgent` (`gemini-4-hydrogen`, thinkingLevel: HIGH, maxOutputTokens: 32768)
 */
export async function createIndiAdkAgentTree(options: CreateIndiAdkTreeOptions) {
  const adk = await getAdkModule();
  const cfg = options.config ?? getIndiModelConfig();

  const agentThinkingLevels: Record<
    | "orchestrator"
    | "ledgerVoucher"
    | "gstStatutory"
    | "inventoryStock"
    | "reportStudio",
    IndiThinkingLevel
  > = {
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
      INDI_ADK_TOOL_PARTITIONS.ledgerVoucher,
      options.tools,
      options.companyId,
      options.onToolTrace,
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
      INDI_ADK_TOOL_PARTITIONS.gstStatutory,
      options.tools,
      options.companyId,
      options.onToolTrace,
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
      INDI_ADK_TOOL_PARTITIONS.inventoryStock,
      options.tools,
      options.companyId,
      options.onToolTrace,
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
      INDI_ADK_TOOL_PARTITIONS.reportStudio,
      options.tools,
      options.companyId,
      options.onToolTrace,
    ),
  });

  const orchestrator = new adk.LlmAgent({
    name: "IndiOrchestratorAgent",
    description:
      "Coridawn Copilot root orchestrator that interprets accounting intent, emits structured To-do plans, and delegates to specialist accounting subagents.",
    model: resolveAgentModel(adk, cfg.smartModel, cfg, options.accessToken),
    generateContentConfig: buildAgentGenerateConfig(
      cfg.smartModel,
      agentThinkingLevels.orchestrator,
      "copilot",
    ),
    instruction: `${options.system}\n\nMulti-agent routing: delegate voucher/party questions to LedgerVoucherAgent, GST/HSN/statutory queries to GstStatutoryAgent, stock/godown queries to InventoryStockAgent, and financial reports/CPC analysis to ReportStudioAgent.`,
    tools: buildAdkFunctionTools(
      adk,
      "IndiOrchestratorAgent",
      INDI_ADK_TOOL_PARTITIONS.orchestrator,
      options.tools,
      options.companyId,
      options.onToolTrace,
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

export interface RunIndiAdkTurnInput {
  companyId: string;
  userId: string;
  sessionId: string;
  userPrompt: string;
  system: string;
  tools: ToolSet;
}

export interface RunIndiAdkTurnResult {
  usedAdk: boolean;
  text: string;
  agentsInvoked: string[];
  toolTraces: AdkToolTraceItem[];
  reason?: string;
}

/**
 * Executes a single Indi Copilot turn through Google `@google/adk` `InMemoryRunner`
 * when ADK + Vertex ADC are active. Returns `{ usedAdk: false }` on unconfigured or
 * recoverable failure so `/api/assistant/chat` cleanly falls back to `createIndiFailoverUiStream`.
 */
export async function runIndiAdkTurn(
  input: RunIndiAdkTurnInput,
): Promise<RunIndiAdkTurnResult> {
  if (!isIndiAdkRuntimeActive()) {
    return {
      usedAdk: false,
      text: "",
      agentsInvoked: [],
      toolTraces: [],
      reason: "adk_not_configured",
    };
  }

  return withAgentTraceSpan(
    "indi.adk.orchestrate",
    { companyId: input.companyId, sessionId: input.sessionId },
    async () => {
      const toolTraces: AdkToolTraceItem[] = [];
      try {
        const cfg = getIndiModelConfig();
        const accessToken = cfg.vertexConfigured
          ? await getVertexAccessToken()
          : undefined;
        const { orchestrator } = await createIndiAdkAgentTree({
          companyId: input.companyId,
          system: input.system,
          tools: input.tools,
          config: cfg,
          accessToken,
          onToolTrace: (trace) => toolTraces.push(trace),
        });

        const adk = await getAdkModule();
        const runner = new adk.InMemoryRunner({
          agent: orchestrator,
          appName: "coridawn-indi",
        });

        const agentsInvoked = new Set<string>(["IndiOrchestratorAgent"]);
        let text = "";
        let adkError: string | null = null;

        for await (const event of runner.runEphemeral({
          userId: `${input.companyId}:${input.userId}`,
          newMessage: {
            role: "user",
            parts: [{ text: input.userPrompt }],
          },
        })) {
          if (event.author) agentsInvoked.add(event.author);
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
            reason: adkError ?? "adk_empty_response",
          };
        }

        return {
          usedAdk: true,
          text: text.trim(),
          agentsInvoked: Array.from(agentsInvoked),
          toolTraces,
        };
      } catch (err) {
        return {
          usedAdk: false,
          text: "",
          agentsInvoked: [],
          toolTraces,
          reason: err instanceof Error ? err.message : "adk_runtime_error",
        };
      }
    },
  );
}
