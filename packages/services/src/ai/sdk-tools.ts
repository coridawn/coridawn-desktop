import { randomUUID } from "node:crypto";
import { tool } from "ai";
import { z } from "zod";
import Decimal from "decimal.js";
import type { ReportScope } from "@coridawn/contracts";
import {
  createTurnToolDedupeCache,
  getCurrentIstDate,
  resolveIndianPeriod,
  sanitizeForAssistant,
  sanitizeToolSlugLeakage,
  type StagedWorkspaceEntityType,
  type ToolName,
  type TurnToolDedupeCache,
} from "@coridawn/ai";
import {
  createStagedChange,
  getStagedChange,
  updateStagedChange,
} from "./staged-changes";
import { validateStagedProposal } from "./staged-validator";
import { listUserCompanies } from "./companies";
import { createAiExecutor } from "./executor";
import { portfolioOverview } from "./portfolio";
import {
  readCompanySettingsSummary,
  verifyCommittedWorkspaceEntity,
} from "./workspace-vision";
import { createStockMasters } from "../stock/masters";
import { suggestHsnAndTax } from "../stock/hsn-suggestions";
import { createPartyService } from "../parties/index";
import { createTransactionService } from "../transactions/index";
import { resolveEntryFlow } from "../transactions/flows";
import {
  executeScoutAnalyticalSql,
  getReportingSchema,
} from "../reports/studio";
import type { AiUserRole } from "./answer";

const executor = createAiExecutor();
const stockMasters = createStockMasters();
const partyService = createPartyService();
const transactionService = createTransactionService();

const READ_CACHE_TTL_MS = 5_000;
const MAX_TOOL_LIST_ROWS = 15;
const MAX_TOOL_REPORT_ROWS = 20;
const readToolCache = new Map<string, { value: unknown; expiresAt: number }>();

/**
 * Projects any Coridawn tool output into a tight, LLM-optimized payload:
 * - Capping list rows at 15 (20 for financial reports)
 * - Stripping UI-only `blocks` wrapper objects (`{key, label, value, kind}`),
 *   `hrefs`, `reportHref`, `sources`, and raw UUID noise
 * - Preserving full accounting figures and staged IDs
 */
export function compactToolOutputForLlm(
  raw: unknown,
  maxRows: number = MAX_TOOL_LIST_ROWS,
): unknown {
  if (raw === null || raw === undefined || typeof raw !== "object") {
    return raw;
  }
  const obj = raw as Record<string, unknown>;

  if (obj.kind === "staged_workspace_change") {
    return {
      kind: obj.kind,
      stagedId: obj.stagedId,
      entityType: obj.entityType,
      label: obj.label,
      summary: obj.summary,
      status: obj.status,
      ...(Array.isArray(obj.validationWarnings) &&
      obj.validationWarnings.length > 0
        ? { validationWarnings: obj.validationWarnings }
        : {}),
    };
  }
  if (obj.kind === "staged_workspace_update") {
    return {
      kind: obj.kind,
      stagedId: obj.stagedId,
      summary: obj.summary,
      updatedFields:
        obj.fields && typeof obj.fields === "object"
          ? Object.keys(obj.fields as Record<string, unknown>)
          : [],
      ...(Array.isArray(obj.validationWarnings) &&
      obj.validationWarnings.length > 0
        ? { validationWarnings: obj.validationWarnings }
        : {}),
    };
  }
  if (obj.kind === "todo_plan") {
    const items = Array.isArray(obj.items) ? obj.items : [];
    return {
      kind: obj.kind,
      title: obj.title,
      count: items.length,
      items: items.slice(0, 10).map((it) => {
        const rec = it as Record<string, unknown>;
        return { id: rec.id, label: rec.label, status: rec.status };
      }),
    };
  }
  if (obj.kind === "clarifying_question") {
    return {
      kind: obj.kind,
      question: obj.question,
      options: Array.isArray(obj.options)
        ? obj.options.map((o) => (o as { label?: string }).label)
        : [],
    };
  }
  if (obj.kind === "interactive_chart") {
    return {
      kind: obj.kind,
      title: obj.title,
      pointsCount: Array.isArray(obj.points) ? obj.points.length : 0,
      summaryMetrics: obj.summaryMetrics,
    };
  }

  const out: Record<string, unknown> = {};
  if (typeof obj.error === "string") out.error = obj.error;
  if (typeof obj.refusal === "string") out.refusal = obj.refusal;
  if (typeof obj.kind === "string") out.kind = obj.kind;
  if (typeof obj.agentName === "string") out.agent = obj.agentName;
  if (typeof obj.task === "string") out.task = obj.task;
  if (obj.draft && typeof obj.draft === "object") out.draft = obj.draft;

  if (obj.entity && typeof obj.entity === "object") {
    const ent = obj.entity as Record<string, unknown>;
    out.entity = { kind: ent.kind, name: ent.name };
  }

  if (Array.isArray(obj.findings)) {
    out.findings = obj.findings.slice(0, maxRows);
  }

  if (Array.isArray(obj.facts)) {
    out.facts = obj.facts.slice(0, 12).map((f) => {
      const rec = f as { label?: string; value?: unknown };
      return rec.label ? { [rec.label]: rec.value } : rec;
    });
  }

  if (Array.isArray(obj.blocks)) {
    const tables: unknown[] = [];
    const charts: unknown[] = [];
    for (const blk of obj.blocks) {
      if (!blk || typeof blk !== "object") continue;
      const b = blk as Record<string, unknown>;
      if (b.kind === "table" && Array.isArray(b.rows)) {
        const slicedRows = b.rows
          .slice(0, maxRows)
          .map((r) =>
            Array.isArray(r)
              ? r.map((cell) =>
                  cell && typeof cell === "object" && "value" in cell
                    ? (cell as { value: unknown }).value
                    : cell,
                )
              : r,
          );
        tables.push({
          title: b.title,
          columns: b.columns,
          rows: slicedRows,
          ...(b.rows.length > maxRows ? { truncatedFrom: b.rows.length } : {}),
        });
      } else if (b.kind === "chart" && Array.isArray(b.points)) {
        charts.push({
          title: b.title,
          points: b.points.slice(0, 10).map((p) => {
            const pt = p as { label?: unknown; value?: unknown };
            return [pt.label, pt.value];
          }),
        });
      }
    }
    if (tables.length > 0) out.tables = tables;
    if (charts.length > 0) out.charts = charts;
  }

  // Fallback for direct list tools (search_stock_groups, list_my_companies, suggest_hsn_sac, etc.)
  if (
    Object.keys(out).length === 0 ||
    (!out.facts && !out.tables && !out.findings)
  ) {
    for (const [k, v] of Object.entries(obj)) {
      if (
        k === "sources" ||
        k === "blocks" ||
        k === "persistedId" ||
        k === "idempotencyKey"
      ) {
        continue;
      }
      if (Array.isArray(v)) {
        out[k] = v.slice(0, maxRows);
        if (v.length > maxRows) out[`${k}TruncatedFrom`] = v.length;
      } else if (!(k in out)) {
        out[k] = v;
      }
    }
  }

  return out;
}

const toCompactModelOutput =
  (maxRows: number = MAX_TOOL_LIST_ROWS) =>
  ({ output }: { output: unknown }) => ({
    type: "json" as const,
    value: compactToolOutputForLlm(output, maxRows) as never,
  });

function cacheKey(
  scope: ReportScope,
  toolName: string,
  input: unknown,
): string {
  return `${scope.companyId}|${scope.period.from}|${scope.period.to}|${toolName}|${JSON.stringify(input ?? {})}`;
}

async function runCachedReadTool(
  scope: ReportScope,
  toolName: ToolName,
  input: Record<string, unknown>,
  onTrace?: (trace: {
    tool: string;
    input: unknown;
    status: "ok" | "failed";
    output: unknown;
  }) => void,
  turnDedupe?: TurnToolDedupeCache,
) {
  if (turnDedupe) {
    const dup = turnDedupe.get(toolName, input);
    if (dup.hit) {
      const wrapped = turnDedupe.wrapDuplicateResult(dup.value);
      onTrace?.({
        tool: toolName,
        input,
        status: "ok",
        output: wrapped,
      });
      return wrapped;
    }
  }

  const key = cacheKey(scope, toolName, input);
  const hit = readToolCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    turnDedupe?.set(toolName, input, hit.value);
    return hit.value;
  }

  // Normalize natural period strings like "this month", "last fy" into ISO dates
  const today = getCurrentIstDate();
  const normalized: Record<string, unknown> = { ...input };
  if (
    typeof normalized.period === "string" &&
    !normalized.from &&
    !normalized.to
  ) {
    const resolved = resolveIndianPeriod(normalized.period, today);
    if (resolved) {
      normalized.from = resolved.from;
      normalized.to = resolved.to;
    }
  }

  try {
    const raw = await executor.run(scope, {
      tool: toolName,
      input: normalized,
    });
    const clean = sanitizeForAssistant(raw);
    readToolCache.set(key, {
      value: clean,
      expiresAt: Date.now() + READ_CACHE_TTL_MS,
    });
    turnDedupe?.set(toolName, input, clean);
    onTrace?.({
      tool: toolName,
      input: normalized,
      status: "ok",
      output: clean,
    });
    return clean;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not read books.";
    onTrace?.({
      tool: toolName,
      input: normalized,
      status: "failed",
      output: { error: message },
    });
    return { error: message };
  }
}

export function createScoutSdkTools(
  scope: ReportScope,
  options: {
    role: AiUserRole;
    chatId?: string;
    aiRequestId?: string;
    companyStateCode?: string | null;
    /** Use `"interactive"` in live chat to exclude redundant legacy draft/plan aliases and shrink schema tokens. */
    mode?: "interactive" | "full";
    onTrace?: (trace: {
      tool: string;
      input: unknown;
      status: "ok" | "failed" | "refused";
      output: unknown;
    }) => void;
  },
) {
  const turnDedupe = createTurnToolDedupeCache();
  const persistStagedProposal = async (params: {
    entityType: StagedWorkspaceEntityType;
    label: string;
    summary: string;
    routeHint: string;
    fields: Record<string, unknown>;
    aiSuggestedFields?: string[];
    inferredDefaults?: Record<string, string>;
    batchGroupId?: string;
  }) => {
    const validation = validateStagedProposal(
      params.entityType,
      params.fields,
      {
        companyId: scope.companyId,
        companyStateCode: options.companyStateCode,
      },
    );
    if (!validation.valid) {
      throw new Error(
        `Accounting validation failed: ${validation.hardErrors.join(" ")}`,
      );
    }
    const idempotencyKey = `stg_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const persisted = await createStagedChange(scope, {
      chatId: options.chatId ?? null,
      aiRequestId: options.aiRequestId ?? null,
      idempotencyKey,
      entityType: params.entityType,
      label: params.label,
      summary: params.summary,
      routeHint: params.routeHint,
      stagedPayload: params.fields,
      validationWarnings: validation.warnings,
    }).catch(() => null);

    const stagedId =
      persisted?.id ??
      `chg-${Date.now().toString(36)}-${randomUUID().slice(0, 4)}`;
    return sanitizeForAssistant({
      kind: "staged_workspace_change" as const,
      stagedId,
      persistedId: persisted?.id,
      idempotencyKey,
      batchGroupId: params.batchGroupId,
      entityType: params.entityType,
      label: params.label,
      summary: params.summary,
      routeHint: params.routeHint,
      status: "ready" as const,
      fields: params.fields,
      aiSuggestedFields: params.aiSuggestedFields,
      inferredDefaults: params.inferredDefaults,
      validationWarnings: validation.warnings,
    });
  };
  const periodSchema = z.object({
    period: z
      .string()
      .optional()
      .describe(
        "Indian period expression like 'this month', 'last month', 'this fy', or 'today'",
      ),
    from: z.string().optional().describe("Start date YYYY-MM-DD"),
    to: z.string().optional().describe("End date YYYY-MM-DD"),
  });

  const canDraft = options.role !== "viewer";
  const isInteractive = options.mode === "interactive";

  const coreTools = {
    get_business_snapshot: tool({
      description:
        "Live KPI snapshot of sales, expenses, net profit, receivables, payables, GST payable, and low stock.",
      inputSchema: periodSchema,
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "get_business_snapshot",
          input,
          options.onTrace,
          turnDedupe,
        ),
    }),

    get_sales: tool({
      description:
        "Sales revenue, gross total (incl. GST), invoice count, and recent sales register.",
      inputSchema: periodSchema,
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "get_sales",
          input,
          options.onTrace,
          turnDedupe,
        ),
    }),

    get_expenses: tool({
      description: "Purchases and expenses breakdown for a period.",
      inputSchema: periodSchema,
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "get_expenses",
          input,
          options.onTrace,
          turnDedupe,
        ),
    }),

    get_receivables: tool({
      description:
        "Customers who owe money, unpaid invoices, and overdue balances.",
      inputSchema: z.object({}),
      toModelOutput: toCompactModelOutput(),
      execute: async () =>
        runCachedReadTool(
          scope,
          "get_receivables",
          {},
          options.onTrace,
          turnDedupe,
        ),
    }),

    get_payables: tool({
      description: "Suppliers owed money and unpaid purchase bills.",
      inputSchema: z.object({}),
      toModelOutput: toCompactModelOutput(),
      execute: async () =>
        runCachedReadTool(
          scope,
          "get_payables",
          {},
          options.onTrace,
          turnDedupe,
        ),
    }),

    get_gst_summary: tool({
      description:
        "Outward GST liability, inward ITC, CGST/SGST/IGST split, and net GST payable.",
      inputSchema: periodSchema,
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "get_gst_summary",
          input,
          options.onTrace,
          turnDedupe,
        ),
    }),

    get_stock_position: tool({
      description:
        "Stock valuation, quantities on hand, and low-stock reorder items.",
      inputSchema: z.object({ search: z.string().optional() }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "get_stock_position",
          input,
          options.onTrace,
          turnDedupe,
        ),
    }),

    get_party_statement: tool({
      description:
        "Customer or supplier ledger statement and closing balance by name.",
      inputSchema: z.object({
        party: z.string().describe("Customer or supplier name"),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "get_party_statement",
          input,
          options.onTrace,
          turnDedupe,
        ),
    }),

    search_accounting_records: tool({
      description:
        "Search vouchers, parties, or stock items by name, invoice number, HSN, or GSTIN.",
      inputSchema: z.object({
        query: z.string().describe("Name, number, HSN, or GSTIN"),
        limit: z.number().int().min(1).max(20).optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "search_accounting_records",
          input,
          options.onTrace,
          turnDedupe,
        ),
    }),

    top_n: tool({
      description:
        'Rank top records from real books. Use dimension="products" for best-selling products by actual posted sales revenue & qty, "customers" for top customers, "suppliers" for top suppliers, "expenses" for top expenses, or "items" for highest closing stock value.',
      inputSchema: z.object({
        dimension: z
          .enum(["products", "customers", "suppliers", "expenses", "items"])
          .default("products"),
        limit: z.number().int().min(1).max(25).optional(),
        period: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(MAX_TOOL_REPORT_ROWS),
      execute: async (input) =>
        runCachedReadTool(scope, "top_n", input, options.onTrace, turnDedupe),
    }),

    describe_data_schema: tool({
      description:
        "Inspect the exact read-only reporting SQL views, columns, types, enum values, and join keys available for dynamic ad-hoc analytics via run_analytical_sql. Call once before writing custom SQL.",
      inputSchema: z.object({}),
      toModelOutput: toCompactModelOutput(MAX_TOOL_REPORT_ROWS),
      execute: async () => {
        const schema = await getReportingSchema(scope);
        const out = sanitizeForAssistant({
          views: schema.views.map((v) => ({
            viewName: v.viewName,
            description: v.description,
            dateField: v.dateField,
            joinKeys: v.joinKeys,
            columns: v.columns.map((c) => ({
              key: c.key,
              type: c.type,
              description: c.description,
              ...(c.enumValues ? { enumValues: c.enumValues } : {}),
            })),
          })),
          note: "For individual sold line-item product rankings (qty & revenue sold per item), prefer top_n(dimension='products'). For any other custom filter, grouping, comparison, or metric across vouchers, invoices, bills, ledger entries, parties, stock, cost centres, or budgets, write a single read-only PostgreSQL SELECT against reporting.rpt_* and pass it to run_analytical_sql.",
        });
        options.onTrace?.({
          tool: "describe_data_schema",
          input: {},
          status: "ok",
          output: out,
        });
        return out;
      },
    }),

    run_analytical_sql: tool({
      description:
        "Execute a dynamic read-only PostgreSQL SELECT (or WITH CTE) query against allowlisted reporting.rpt_* views inside FORCE RLS + report_reader sandbox. Use for ANY custom, comparative, filtered, grouped, or ad-hoc question not covered verbatim by another tool. NEVER show raw SQL to the user.",
      inputSchema: z.object({
        sql: z
          .string()
          .min(6)
          .max(4000)
          .describe(
            "Single read-only PostgreSQL SELECT query against reporting.rpt_* views (no trailing semicolon needed, no DDL/DML).",
          ),
        purpose: z
          .string()
          .max(120)
          .optional()
          .describe("Short plain-English summary of what this query answers"),
        limit: z.number().int().min(1).max(100).optional(),
      }),
      toModelOutput: toCompactModelOutput(MAX_TOOL_REPORT_ROWS),
      execute: async (input) => {
        const result = await executeScoutAnalyticalSql(scope, {
          sqlText: input.sql,
          limit: input.limit ?? 50,
        });
        options.onTrace?.({
          tool: "run_analytical_sql",
          input: { purpose: input.purpose ?? "Custom analytical query" },
          status: result.ok ? "ok" : "failed",
          output: result.ok ? undefined : result.error,
        });
        return sanitizeForAssistant(result);
      },
    }),

    generate_financial_report: tool({
      description:
        "Generate structured financial reports (pnl, balance_sheet, trial_balance, receivables_aging, payables_aging, gst_summary, top_items_and_parties).",
      inputSchema: z.object({
        reportType: z.enum([
          "pnl",
          "balance_sheet",
          "trial_balance",
          "receivables_aging",
          "payables_aging",
          "gst_summary",
          "top_items_and_parties",
        ]),
        period: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(MAX_TOOL_REPORT_ROWS),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "generate_financial_report",
          input,
          options.onTrace,
        ),
    }),

    navigate_to_page: tool({
      description: "Return an action card to open a Coridawn screen.",
      inputSchema: z.object({
        targetRoute: z.string().describe("Screen name or route path"),
        label: z.string().optional(),
        reason: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(scope, "navigate_to_page", input, options.onTrace),
    }),

    suggest_hsn_sac: tool({
      description:
        "Suggest top Indian CBIC HSN/SAC code and GST rate from item name and hints.",
      inputSchema: z.object({
        title: z.string().min(1).max(200),
        description: z.string().optional(),
        categoryHint: z.string().optional(),
        groupHint: z.string().optional(),
        unitHint: z.string().optional(),
        supplyTypeHint: z.enum(["goods", "services"]).optional(),
      }),
      toModelOutput: toCompactModelOutput(5),
      execute: async (input) => {
        const dup = turnDedupe.get("suggest_hsn_sac", input);
        if (dup.hit) {
          const wrapped = turnDedupe.wrapDuplicateResult(dup.value);
          options.onTrace?.({
            tool: "suggest_hsn_sac",
            input,
            status: "ok",
            output: wrapped,
          });
          return wrapped;
        }
        try {
          const res = await suggestHsnAndTax(
            scope,
            input.title,
            input.description,
            {
              categoryHint: input.categoryHint,
              groupHint: input.groupHint,
              unitHint: input.unitHint,
              supplyTypeHint: input.supplyTypeHint,
            },
          );
          const out = sanitizeForAssistant({
            query: input.title,
            suggestions: res.suggestions.slice(0, 5).map((s) => ({
              code: s.code,
              type: s.isService ? "SAC" : "HSN",
              gstRate: `${s.gstRate}%`,
              description: s.description,
              category: s.category,
              recommendedUnit: s.unit,
              confidence: s.confidence,
              source: s.source,
            })),
          });
          turnDedupe.set("suggest_hsn_sac", input, out);
          options.onTrace?.({
            tool: "suggest_hsn_sac",
            input,
            status: "ok",
            output: out,
          });
          return out;
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : "Could not look up HSN/SAC codes.";
          options.onTrace?.({
            tool: "suggest_hsn_sac",
            input,
            status: "failed",
            output: { error: message },
          });
          return { error: message };
        }
      },
    }),

    render_chart: tool({
      description:
        "Render an interactive chart card (bar, line, area) with summary metrics in chat. Use this instead of raw JSON.",
      inputSchema: z.object({
        title: z.string().min(1).max(120),
        subtitle: z.string().max(160).optional(),
        chartType: z.enum(["bar", "line", "area"]).default("bar"),
        unit: z
          .enum(["money", "quantity", "count", "percent"])
          .default("money"),
        currency: z.enum(["INR", "USD", "EUR", "NONE"]).default("INR"),
        primarySeriesLabel: z.string().default("Value"),
        secondarySeriesLabel: z.string().optional(),
        points: z
          .array(
            z.object({
              label: z.string().min(1).max(60),
              value: z.union([z.number(), z.string()]),
              secondaryValue: z.union([z.number(), z.string()]).optional(),
            }),
          )
          .min(1)
          .max(50),
        summaryMetrics: z
          .array(
            z.object({
              label: z.string().max(40),
              value: z.string().max(40),
            }),
          )
          .max(4)
          .optional(),
      }),
      execute: async (input) => {
        const parsedPoints = input.points.map((pt) => {
          const v = new Decimal(
            String(pt.value || "0").replace(/[^0-9.-]/g, "") || "0",
          );
          const sec =
            pt.secondaryValue !== undefined
              ? new Decimal(
                  String(pt.secondaryValue || "0").replace(/[^0-9.-]/g, "") ||
                    "0",
                )
              : null;
          return {
            label: pt.label,
            value: v.toNumber(),
            ...(sec !== null ? { secondaryValue: sec.toNumber() } : {}),
          };
        });

        let computedMetrics = input.summaryMetrics;
        if (!computedMetrics || computedMetrics.length === 0) {
          const total = parsedPoints.reduce(
            (acc, p) => acc.plus(p.value),
            new Decimal(0),
          );
          const avg =
            parsedPoints.length > 0
              ? total.div(parsedPoints.length)
              : new Decimal(0);
          const top = [...parsedPoints].sort((a, b) => b.value - a.value)[0];
          const fmt = (d: Decimal) => {
            if (input.unit === "money") {
              const sym =
                input.currency === "USD"
                  ? "$"
                  : input.currency === "EUR"
                    ? "€"
                    : input.currency === "NONE"
                      ? ""
                      : "₹";
              return `${sym}${d.toDecimalPlaces(2).toNumber().toLocaleString("en-IN")}`;
            }
            if (input.unit === "percent")
              return `${d.toDecimalPlaces(1).toFixed(1)}%`;
            return d.toDecimalPlaces(0).toNumber().toLocaleString("en-IN");
          };
          computedMetrics = [
            ...(top
              ? [
                  {
                    label: "Top Performer",
                    value: `${top.label} (${fmt(new Decimal(top.value))})`,
                  },
                ]
              : []),
            { label: "Total", value: fmt(total) },
            { label: "Average", value: fmt(avg) },
          ];
        }

        const out = sanitizeForAssistant({
          kind: "interactive_chart",
          title: input.title,
          subtitle: input.subtitle,
          chartType: input.chartType,
          unit: input.unit,
          currency: input.currency,
          primarySeriesLabel: input.primarySeriesLabel,
          secondarySeriesLabel: input.secondarySeriesLabel,
          points: parsedPoints,
          summaryMetrics: computedMetrics,
        });
        options.onTrace?.({
          tool: "render_chart",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    ask_clarifying_question: tool({
      description:
        "Ask a clarifying question with 2-5 clickable options (plain English/Hinglish prompt values, never tool slugs).",
      inputSchema: z.object({
        question: z.string().min(1).max(240),
        contextHint: z.string().max(240).optional(),
        allowCustomInput: z.boolean().optional(),
        dismissible: z.boolean().optional(),
        options: z
          .array(
            z.object({
              id: z.string().max(40).optional(),
              label: z.string().min(1).max(60),
              promptValue: z.string().min(1).max(200),
              description: z.string().max(120).optional(),
            }),
          )
          .min(2)
          .max(5),
      }),
      execute: async (input) => {
        const cleanedOptions = input.options.map((opt, idx) => ({
          id: opt.id ?? `opt-${idx + 1}`,
          label: sanitizeToolSlugLeakage(opt.label),
          promptValue: sanitizeToolSlugLeakage(opt.promptValue),
          description: opt.description
            ? sanitizeToolSlugLeakage(opt.description)
            : undefined,
        }));
        const out = sanitizeForAssistant({
          kind: "clarifying_question" as const,
          question: sanitizeToolSlugLeakage(input.question),
          contextHint: input.contextHint
            ? sanitizeToolSlugLeakage(input.contextHint)
            : undefined,
          allowCustomInput: input.allowCustomInput ?? true,
          dismissible: input.dismissible ?? true,
          options: cleanedOptions,
        });
        options.onTrace?.({
          tool: "ask_clarifying_question",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    manage_todo_plan: tool({
      description:
        "Create or update a collapsible To-dos checklist pinned inside the Copilot panel for multi-step goals.",
      inputSchema: z.object({
        title: z.string().min(1).max(120).default("To-dos"),
        awaitingConfirmation: z.boolean().optional(),
        confirmActions: z
          .array(
            z.object({
              label: z.string().min(1).max(40),
              promptValue: z.string().min(1).max(200),
            }),
          )
          .max(3)
          .optional(),
        items: z
          .array(
            z.object({
              id: z.string().min(1).max(40),
              label: z.string().min(1).max(160),
              status: z
                .enum(["pending", "in_progress", "done", "blocked"])
                .default("pending"),
              subagent: z.string().max(60).optional(),
              subtasks: z
                .array(
                  z.object({
                    id: z.string().min(1).max(40),
                    label: z.string().min(1).max(140),
                    status: z
                      .enum(["pending", "in_progress", "done", "blocked"])
                      .default("pending"),
                  }),
                )
                .max(6)
                .optional(),
            }),
          )
          .min(1)
          .max(10),
      }),
      execute: async (input) => {
        const out = sanitizeForAssistant({
          kind: "todo_plan" as const,
          title: input.title,
          awaitingConfirmation: input.awaitingConfirmation,
          confirmActions: input.confirmActions,
          items: input.items,
        });
        options.onTrace?.({
          tool: "manage_todo_plan",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    search_stock_groups: tool({
      description:
        "Search or list Stock Groups (max 15 rows) with parent group and default GST/HSN.",
      inputSchema: z.object({
        search: z.string().max(120).optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) => {
        const rows = await stockMasters.listStockGroups(scope);
        const q = (input.search ?? "").trim().toLowerCase();
        const filtered = q
          ? rows.filter(
              (g) =>
                g.name.toLowerCase().includes(q) ||
                (g.parentName ?? "").toLowerCase().includes(q) ||
                (g.alias ?? "").toLowerCase().includes(q),
            )
          : rows;
        const out = sanitizeForAssistant({
          totalCount: filtered.length,
          groups: filtered.slice(0, MAX_TOOL_LIST_ROWS).map((g) => ({
            name: g.name,
            parentName: g.parentName ?? "Primary",
            defaultGstRate: g.defaultGstRate,
            defaultHsnSac: g.defaultHsnSac,
            itemCount: g.itemCount,
          })),
        });
        options.onTrace?.({
          tool: "search_stock_groups",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
    }),

    read_company_settings: tool({
      description:
        "Read active business profile, GSTIN, state code, base currency, and FY dates.",
      inputSchema: z.object({}),
      toModelOutput: toCompactModelOutput(),
      execute: async () => {
        const raw = await readCompanySettingsSummary(scope);
        const out = sanitizeForAssistant(raw);
        options.onTrace?.({
          tool: "read_company_settings",
          input: {},
          status: "ok",
          output: out,
        });
        return out;
      },
    }),

    list_my_companies: tool({
      description:
        "List all companies the authenticated user actively belongs to, with their role and GSTIN registration status.",
      inputSchema: z.object({}),
      execute: async () => {
        const companies = await listUserCompanies(scope.userId);
        const out = sanitizeForAssistant({
          count: companies.length,
          companies: companies.map((c) => ({
            name: c.name,
            role: c.role,
            gstin: c.gstin ?? "Unregistered",
            isDemo: c.isDemo,
          })),
        });
        options.onTrace?.({
          tool: "list_my_companies",
          input: {},
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    get_cross_company_summary: tool({
      description:
        "Summarize sales, net profit, receivables, and payables across authorized companies.",
      inputSchema: z.object({
        companyIds: z.array(z.string().uuid()).max(20).optional(),
        period: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) => {
        const today = getCurrentIstDate();
        const resolved = input.period
          ? resolveIndianPeriod(input.period, today)
          : null;
        const from = input.from ?? resolved?.from ?? scope.period.from;
        const to = input.to ?? resolved?.to ?? scope.period.to;
        const overview = await portfolioOverview(
          scope.userId,
          from,
          to,
          input.companyIds,
        );
        if (
          overview.unauthorizedRequestedIds.length > 0 &&
          overview.companies.length === 0
        ) {
          return {
            error:
              "Forbidden: you do not hold active membership in the requested company.",
            companies: [],
          };
        }
        const out = sanitizeForAssistant({
          period: { from, to },
          totals: overview.totals,
          companies: overview.companies.map((c) => ({
            companyName: c.company.name,
            role: c.company.role,
            sales: c.sales,
            profit: c.profit,
            receivable: c.receivable,
            payable: c.payable,
          })),
          rejectedUnauthorizedCount: overview.unauthorizedRequestedIds.length,
        });
        options.onTrace?.({
          tool: "get_cross_company_summary",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
    }),

    compare_my_companies: tool({
      description:
        "Compare authorized companies side-by-side on a financial metric (sales, profit, receivable, payable) for a period.",
      inputSchema: z.object({
        metric: z
          .enum(["sales", "profit", "receivable", "payable"])
          .default("sales"),
        period: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      execute: async (input) => {
        const today = getCurrentIstDate();
        const resolved = input.period
          ? resolveIndianPeriod(input.period, today)
          : null;
        const from = input.from ?? resolved?.from ?? scope.period.from;
        const to = input.to ?? resolved?.to ?? scope.period.to;
        const overview = await portfolioOverview(scope.userId, from, to);
        const sorted = [...overview.companies].sort((a, b) =>
          new Decimal(b[input.metric]).comparedTo(new Decimal(a[input.metric])),
        );
        const out = sanitizeForAssistant({
          metric: input.metric,
          period: { from, to },
          ranking: sorted.map((row, idx) => ({
            rank: idx + 1,
            companyName: row.company.name,
            value: row[input.metric],
            role: row.company.role,
          })),
          portfolioTotals: overview.totals,
        });
        options.onTrace?.({
          tool: "compare_my_companies",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    stage_draft_item: tool({
      description:
        "Stage a proposed Stock Item or Service for Workspace Change Review without mutating the database. Call directly once HSN/GST and unit/group are fetched (target 2 steps total).",
      inputSchema: z.object({
        name: z.string().min(1).max(160),
        itemType: z.enum(["stock", "service"]).default("stock"),
        description: z.string().max(500).optional(),
        sku: z.string().max(64).optional(),
        hsnSac: z.string().max(16).optional(),
        gstRate: z.enum(["0", "5", "12", "18", "28", "40"]).default("18"),
        unitSymbol: z.string().max(24).optional(),
        sellingPrice: z.string().optional(),
        buyingPrice: z.string().optional(),
        openingQuantity: z.string().optional(),
        openingRate: z.string().optional(),
        stockGroupName: z.string().max(120).optional(),
        inferredDefaults: z.record(z.string(), z.string()).optional(),
      }),
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot stage item changes.",
          );
        }
        const openQtyStr = input.openingQuantity?.trim()
          ? new Decimal(input.openingQuantity.trim()).toString()
          : "";
        const openRateStr = input.openingRate?.trim()
          ? new Decimal(input.openingRate.trim()).toFixed(2)
          : input.buyingPrice?.trim()
            ? new Decimal(input.buyingPrice.trim()).toFixed(2)
            : "";
        const unitLabel =
          input.unitSymbol?.trim() ||
          (input.itemType === "service" ? "Hrs" : "Nos");
        const fields: Record<string, unknown> = {
          name: input.name.trim(),
          itemType: input.itemType,
          description: input.description?.trim() || "",
          sku: input.sku?.trim() || "",
          hsnSac: input.hsnSac?.trim() || "",
          gstRate: input.gstRate,
          unitSymbol: unitLabel,
          sellingPrice: input.sellingPrice
            ? new Decimal(input.sellingPrice).toFixed(2)
            : "",
          buyingPrice: input.buyingPrice
            ? new Decimal(input.buyingPrice).toFixed(2)
            : "",
          openingQuantity: openQtyStr,
          openingRate: openRateStr,
          stockGroupName: input.stockGroupName?.trim() || "",
        };
        const aiSuggestedFields = Object.entries(fields)
          .filter(([, v]) => String(v ?? "").trim() !== "")
          .map(([k]) => k);
        const summaryParts = [
          input.itemType === "service" ? "Service" : "Stock item",
          `GST ${input.gstRate}%`,
          openQtyStr ? `Opening ${openQtyStr} ${unitLabel}` : "",
          input.sellingPrice
            ? `₹${new Decimal(input.sellingPrice).toFixed(2)}`
            : "",
        ].filter(Boolean);

        const out = await persistStagedProposal({
          entityType: "stock_item",
          label: input.name.trim(),
          summary: summaryParts.join(" · "),
          routeHint: "/items",
          fields,
          aiSuggestedFields,
          inferredDefaults: input.inferredDefaults,
        });
        options.onTrace?.({
          tool: "stage_draft_item",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    stage_draft_stock_group: tool({
      description: "Stage a proposed Stock Group for Workspace Change Review.",
      inputSchema: z.object({
        name: z.string().min(1).max(120),
        parentName: z.string().max(120).optional(),
        shouldQuantitiesBeAdded: z.boolean().default(true),
        defaultHsnSac: z.string().max(16).optional(),
        defaultGstRate: z.enum(["0", "5", "12", "18", "28"]).optional(),
      }),
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot stage stock group changes.",
          );
        }
        const fields: Record<string, unknown> = {
          name: input.name.trim(),
          parentName: input.parentName?.trim() || "",
          shouldQuantitiesBeAdded: input.shouldQuantitiesBeAdded,
          defaultHsnSac: input.defaultHsnSac?.trim() || "",
          defaultGstRate: input.defaultGstRate ?? "",
        };
        const out = await persistStagedProposal({
          entityType: "stock_group",
          label: input.name.trim(),
          summary: `Stock Group${input.parentName ? ` under ${input.parentName}` : " (Primary)"}${input.defaultGstRate ? ` · GST ${input.defaultGstRate}%` : ""}`,
          routeHint: "/inventory/groups",
          fields,
          aiSuggestedFields: Object.keys(fields),
        });
        options.onTrace?.({
          tool: "stage_draft_stock_group",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    stage_draft_party: tool({
      description:
        "Stage a proposed Customer or Supplier for Workspace Change Review.",
      inputSchema: z.object({
        name: z.string().min(1).max(160),
        role: z.enum(["customer", "supplier", "both"]).default("customer"),
        gstin: z.string().max(15).optional(),
        stateCode: z.string().max(4).optional(),
        phone: z.string().max(24).optional(),
        email: z.string().max(120).optional(),
      }),
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot stage party changes.",
          );
        }
        const fields: Record<string, unknown> = {
          name: input.name.trim(),
          role: input.role,
          gstin: input.gstin?.trim().toUpperCase() || "",
          stateCode: input.stateCode?.trim() || "",
          phone: input.phone?.trim() || "",
          email: input.email?.trim() || "",
        };
        const out = await persistStagedProposal({
          entityType: "party",
          label: input.name.trim(),
          summary: `${input.role} · ${input.gstin?.trim() || "Unregistered"}`,
          routeHint: "/parties",
          fields,
          aiSuggestedFields: Object.keys(fields),
        });
        options.onTrace?.({
          tool: "stage_draft_party",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    stage_draft_invoice: tool({
      description:
        "Stage a Draft Sales Invoice or Purchase Bill for Workspace Change Review.",
      inputSchema: z.object({
        kind: z.enum(["sale", "purchase"]).default("sale"),
        partyName: z.string().max(160).default(""),
        itemName: z.string().min(1).max(160),
        quantity: z.string().default("1"),
        rate: z.string().default("0.00"),
        gstRate: z.enum(["0", "5", "12", "18", "28", "40"]).default("18"),
        date: z.string().optional(),
        notes: z.string().max(500).optional(),
        batchGroupId: z.string().max(64).optional(),
      }),
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot stage draft vouchers.",
          );
        }
        const qty = new Decimal(input.quantity || "1");
        const rate = new Decimal(input.rate || "0");
        const taxable = qty.times(rate);
        const gst = taxable.times(new Decimal(input.gstRate)).div(100);
        const gross = taxable.plus(gst).toFixed(2);
        const partyLabel = input.partyName.trim() || "Unassigned customer";
        const fields: Record<string, unknown> = {
          kind: input.kind,
          partyName: input.partyName.trim(),
          itemName: input.itemName.trim(),
          quantity: qty.toString(),
          rate: rate.toFixed(2),
          gstRate: input.gstRate,
          estimatedGross: gross,
          date: input.date ?? getCurrentIstDate(),
          notes: input.notes?.trim() || "",
        };
        const out = await persistStagedProposal({
          entityType: "draft_invoice",
          label: `${input.kind === "sale" ? "Draft Invoice" : "Draft Bill"} — ${partyLabel}`,
          summary: `${input.itemName.trim()} × ${qty.toString()} · Total ₹${gross} (Draft)`,
          routeHint: "/vouchers",
          fields,
          aiSuggestedFields: Object.keys(fields),
          batchGroupId: input.batchGroupId,
        });
        options.onTrace?.({
          tool: "stage_draft_invoice",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    stage_ledger_allocation: tool({
      description:
        "Stage a proposed Cost/Profit Centre allocation for an unallocated P&L voucher line.",
      inputSchema: z.object({
        voucherLineId: z.string().uuid(),
        voucherNumber: z.string().max(64).optional(),
        ledgerName: z.string().min(1).max(160),
        lineAmount: z.string(),
        profitCentreId: z.string().uuid().optional(),
        profitCentreName: z.string().max(120).optional(),
        reason: z.string().min(3).max(300),
        allocations: z
          .array(
            z.object({
              costCentreId: z.string().uuid(),
              costCentreName: z.string().optional(),
              percent: z.string().optional(),
              amount: z.string().optional(),
            }),
          )
          .default([]),
        batchGroupId: z.string().max(64).optional(),
      }),
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot stage ledger allocations.",
          );
        }
        const amt = new Decimal(input.lineAmount || "0").toFixed(2);
        const fields: Record<string, unknown> = {
          voucherLineId: input.voucherLineId,
          voucherNumber: input.voucherNumber?.trim() || "",
          ledgerName: input.ledgerName.trim(),
          lineAmount: amt,
          profitCentreId: input.profitCentreId ?? "",
          profitCentreName: input.profitCentreName?.trim() || "",
          reason: input.reason.trim(),
          allocations: input.allocations,
        };
        const out = await persistStagedProposal({
          entityType: "ledger_allocation",
          label: `Allocate ${input.ledgerName.trim()}`,
          summary: `${input.voucherNumber ? `${input.voucherNumber} · ` : ""}₹${amt}${input.profitCentreName ? ` → ${input.profitCentreName}` : ""}`,
          routeHint: "/reports/needs-allocation",
          fields,
          aiSuggestedFields: ["profitCentreId", "allocations", "reason"],
          batchGroupId: input.batchGroupId,
        });
        options.onTrace?.({
          tool: "stage_ledger_allocation",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    update_staged_change: tool({
      description:
        "Live-update fields on an existing staged Workspace Change in Review Mode.",
      inputSchema: z.object({
        stagedId: z.string().min(1).max(80),
        entityType: z.enum([
          "stock_item",
          "stock_group",
          "party",
          "draft_invoice",
          "ledger_allocation",
        ]),
        fields: z.record(z.string(), z.unknown()),
        summary: z.string().max(240).optional(),
      }),
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot edit staged changes.",
          );
        }
        const isUuid = /^[0-9a-f-]{36}$/i.test(input.stagedId);
        const existing = isUuid
          ? await getStagedChange(scope, input.stagedId).catch(() => null)
          : null;
        const fieldsToValidate = existing
          ? {
              ...(existing.userEditedPayload ?? existing.stagedPayload),
              ...input.fields,
            }
          : input.fields;
        const validation = validateStagedProposal(
          input.entityType,
          fieldsToValidate,
          {
            companyId: scope.companyId,
            companyStateCode: options.companyStateCode,
            partial: !existing,
          },
        );
        if (!validation.valid) {
          throw new Error(
            `Updated values failed accounting validation: ${validation.hardErrors.join(" ")}`,
          );
        }
        if (existing) {
          await updateStagedChange(scope, existing.id, {
            fields: input.fields,
            summary: input.summary,
            validationWarnings: validation.warnings,
          }).catch(() => null);
        }
        const out = sanitizeForAssistant({
          kind: "staged_workspace_update" as const,
          stagedId: input.stagedId,
          fields: input.fields,
          summary: input.summary,
          validationWarnings: validation.warnings,
        });
        options.onTrace?.({
          tool: "update_staged_change",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
      toModelOutput: toCompactModelOutput(),
    }),

    verify_committed_changes: tool({
      description:
        "Verify a saved entity in the database after Review confirmation.",
      inputSchema: z.object({
        entityType: z.enum([
          "stock_item",
          "stock_group",
          "party",
          "draft_invoice",
        ]),
        entityName: z.string().min(1).max(160),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) => {
        const res = await verifyCommittedWorkspaceEntity(scope, input);
        const out = sanitizeForAssistant(res);
        options.onTrace?.({
          tool: "verify_committed_changes",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
    }),

    delegate_subagent: tool({
      description:
        "Run a specialized read-only sub-agent check (gst_analyst, inventory_auditor, receivables_scout, cross_company_aggregator, financial_analyst).",
      inputSchema: z.object({
        agent: z.enum([
          "gst_analyst",
          "inventory_auditor",
          "receivables_scout",
          "cross_company_aggregator",
          "gst_compliance_specialist",
          "financial_analyst",
          "receivables_collector",
        ]),
        task: z.string().min(1).max(200),
        period: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) => {
        if (input.agent === "cross_company_aggregator") {
          const overview = await portfolioOverview(
            scope.userId,
            scope.period.from,
            scope.period.to,
          );
          const out = sanitizeForAssistant({
            kind: "subagent_result",
            agent: input.agent,
            agentName: "Cross-Company Portfolio Sub-Agent",
            roleLabel: "Multi-Firm Portfolio",
            task: input.task,
            findings: overview.companies.map(
              (c) =>
                `${c.company.name}: Sales ₹${c.sales} | Profit ₹${c.profit} | Receivable ₹${c.receivable}`,
            ),
            blocks: [],
          });
          options.onTrace?.({
            tool: "delegate_subagent",
            input,
            status: "ok",
            output: out,
          });
          return out;
        }

        const agentMeta = {
          gst_analyst: {
            agentName: "GST Compliance Sub-Agent",
            roleLabel: "Tax & ITC",
            toolName: "get_gst_summary" as ToolName,
          },
          gst_compliance_specialist: {
            agentName: "GST Compliance Sub-Agent",
            roleLabel: "Tax & ITC",
            toolName: "get_gst_summary" as ToolName,
          },
          inventory_auditor: {
            agentName: "Inventory Auditor Sub-Agent",
            roleLabel: "Stock & Valuation",
            toolName: "get_stock_position" as ToolName,
          },
          financial_analyst: {
            agentName: "Financial Analyst Sub-Agent",
            roleLabel: "P&L & KPIs",
            toolName: "get_business_snapshot" as ToolName,
          },
          receivables_scout: {
            agentName: "Receivables Sub-Agent",
            roleLabel: "Collections",
            toolName: "get_receivables" as ToolName,
          },
          receivables_collector: {
            agentName: "Receivables Sub-Agent",
            roleLabel: "Collections",
            toolName: "get_receivables" as ToolName,
          },
        }[input.agent];

        const underlying = (await runCachedReadTool(
          scope,
          agentMeta.toolName,
          input.period ? { period: input.period } : {},
        )) as Record<string, unknown>;

        const facts = Array.isArray(underlying?.facts)
          ? (underlying.facts as Array<{ label?: string; value?: string }>)
          : [];
        const findings = facts
          .slice(0, 6)
          .map((f) => `${f.label ?? "Metric"}: ${f.value ?? "—"}`);

        const out = sanitizeForAssistant({
          kind: "subagent_result",
          agent: input.agent,
          agentName: agentMeta.agentName,
          roleLabel: agentMeta.roleLabel,
          task: input.task,
          findings:
            findings.length > 0
              ? findings
              : ["Inspected tenant books for requested period."],
          blocks: Array.isArray(underlying?.blocks) ? underlying.blocks : [],
        });

        options.onTrace?.({
          tool: "delegate_subagent",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
    }),

    // WRITE TOOLS — STRICTLY DRAFT ONLY & ALWAYS APPROVAL-GATED VIA AI ELEMENTS <Confirmation>
  };

  const cpcTools = {
    cpc_summary: tool({
      description:
        "Summarize spend, revenue, and net profit/cost across Cost Centres or Profit Centres.",
      inputSchema: z.object({
        dimension: z
          .enum(["cost_centre", "profit_centre"])
          .default("cost_centre"),
        allocationMode: z
          .enum(["post_allocation", "pre_allocation"])
          .default("post_allocation"),
        period: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(scope, "cpc_summary", input, options.onTrace),
    }),

    cpc_pnl_comparison: tool({
      description:
        "Compare Profit Centres side-by-side by Revenue, Direct Costs, Overhead, and Net Profit.",
      inputSchema: z.object({
        allocationMode: z
          .enum(["post_allocation", "pre_allocation"])
          .default("post_allocation"),
        period: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(scope, "cpc_pnl_comparison", input, options.onTrace),
    }),

    cpc_budget_variance: tool({
      description:
        "Inspect Budget vs Actual utilization and PO commitments across Cost/Profit Centres.",
      inputSchema: z.object({
        dimension: z
          .enum(["cost_centre", "profit_centre"])
          .default("cost_centre"),
        fiscalYearName: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(scope, "cpc_budget_variance", input, options.onTrace),
    }),

    cpc_needs_allocation: tool({
      description:
        "List P&L entries missing Cost/Profit Centre assignment (capped at 15 rows) and total unallocated INR.",
      inputSchema: z.object({
        fromDate: z.string().optional(),
        toDate: z.string().optional(),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "cpc_needs_allocation",
          input,
          options.onTrace,
        ),
    }),

    cpc_suggest_reclass: tool({
      description:
        "Suggest draft Cost/Profit Centre assignments for unallocated entries from historical patterns.",
      inputSchema: z.object({}),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) =>
        runCachedReadTool(scope, "cpc_suggest_reclass", input, options.onTrace),
    }),
  };

  const legacyAliasTools = {
    create_plan: tool({
      description:
        "Create a visible step-by-step execution plan for multi-step workflows.",
      inputSchema: z.object({
        title: z.string().min(1).max(120),
        steps: z
          .array(
            z.object({
              label: z.string().min(1).max(160),
              detail: z.string().max(240).optional(),
              status: z
                .enum(["done", "in_progress", "pending"])
                .default("done"),
            }),
          )
          .min(2)
          .max(8),
      }),
      toModelOutput: toCompactModelOutput(),
      execute: async (input) => {
        const out = sanitizeForAssistant({
          kind: "execution_plan",
          title: input.title,
          steps: input.steps,
        });
        options.onTrace?.({
          tool: "create_plan",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
    }),
    create_item_draft: tool({
      description:
        "Prepare a NEW DRAFT stock item or service (saved inactive/draft until reviewed). Always requires user confirmation first.",
      inputSchema: z.object({
        name: z.string().min(1).max(160).describe("Item or service name"),
        itemType: z.enum(["stock", "service"]).default("stock"),
        hsnSac: z.string().optional().describe("HSN or SAC code"),
        gstRate: z.enum(["0", "5", "12", "18", "28"]).default("18"),
        sellingPrice: z
          .string()
          .optional()
          .describe("Decimal string selling rate in INR"),
        buyingPrice: z
          .string()
          .optional()
          .describe("Decimal string purchase cost in INR"),
      }),
      needsApproval: true,
      execute: async (input) => {
        if (!canDraft) {
          options.onTrace?.({
            tool: "create_item_draft",
            input,
            status: "refused",
            output: {
              error: "Viewers have read-only access and cannot create drafts.",
            },
          });
          throw new Error(
            "Viewers have read-only access and cannot create drafts.",
          );
        }
        const created = await stockMasters.createItem(scope, {
          name: input.name.trim(),
          itemType: input.itemType,
          hsnSac: input.hsnSac?.trim() || null,
          gstRate: input.gstRate,
          sellingPrice: input.sellingPrice
            ? new Decimal(input.sellingPrice).toFixed(2)
            : null,
          buyingPrice: input.buyingPrice
            ? new Decimal(input.buyingPrice).toFixed(2)
            : null,
          status: "draft",
        });
        await stockMasters.setItemActive(scope, created.id, false);
        const result = {
          status: "draft_created",
          itemName: created.name,
          gstRate: created.gstRate,
          sellingPrice: created.sellingPrice,
          href: `/items/${created.id}`,
          message: `Draft item "${created.name}" prepared. Open Items to activate it.`,
        };
        options.onTrace?.({
          tool: "create_item_draft",
          input,
          status: "ok",
          output: result,
        });
        return result;
      },
    }),

    create_invoice_draft: tool({
      description:
        "Prepare a DRAFT sales invoice or purchase bill for an existing party. Never posts to books. Always requires user confirmation.",
      inputSchema: z.object({
        kind: z.enum(["sale", "purchase"]).default("sale"),
        party: z.string().min(1).describe("Customer or supplier name"),
        item: z.string().optional().describe("Item or description"),
        quantity: z.string().default("1"),
        rate: z.string().describe("Unit rate as decimal string"),
        date: z.string().optional().describe("YYYY-MM-DD"),
      }),
      needsApproval: true,
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot create drafts.",
          );
        }
        const res = await executor.run(scope, { tool: "draft_entry", input });
        if (res.refusal) {
          throw new Error(res.refusal);
        }
        const out = sanitizeForAssistant({
          status: "draft_created",
          voucherHref: res.draft
            ? `/vouchers/${res.draft.voucherId}`
            : "/vouchers",
          facts: res.facts,
          blocks: res.blocks,
        });
        options.onTrace?.({
          tool: "create_invoice_draft",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
    }),

    record_receipt_draft: tool({
      description:
        "Prepare a DRAFT money-in customer receipt (never auto-posted). Always requires user confirmation.",
      inputSchema: z.object({
        party: z.string().min(1).describe("Customer name paying you"),
        amount: z.string().describe("Amount received in INR as decimal string"),
        date: z.string().optional().describe("YYYY-MM-DD"),
        mode: z.enum(["bank", "cash"]).default("bank"),
      }),
      needsApproval: true,
      execute: async (input) => {
        if (!canDraft) {
          throw new Error(
            "Viewers have read-only access and cannot create drafts.",
          );
        }
        const partyRows = await partyService.listParties(scope, {
          search: input.party,
          side: "debtor",
        });
        const party = partyRows[0];
        if (!party) {
          throw new Error(
            `Could not find a customer matching "${input.party}".`,
          );
        }
        const accounts = await transactionService.listAccounts(scope);
        const targetAcc =
          accounts.find((a) =>
            input.mode === "cash" ? /cash/i.test(a.name) : /bank/i.test(a.name),
          ) ?? accounts.find((a) => /cash|bank/i.test(a.name));
        if (!targetAcc) {
          throw new Error("No cash or bank ledger account is configured yet.");
        }
        const date = (
          input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
            ? input.date
            : getCurrentIstDate()
        ) as `${number}-${number}-${number}`;
        const amount = new Decimal(input.amount).toFixed(2);
        const moneyInFlow = resolveEntryFlow("money-in");
        if (!moneyInFlow) {
          throw new Error("Money-in receipt flow is unavailable.");
        }
        const { voucherId } = await transactionService.saveFlowDraft(scope, {
          flow: moneyInFlow,
          partyAccountId: party.accountId,
          cashAccountId: targetAcc.id,
          toAccountId: "",
          date,
          narration: `Draft receipt via Scout from ${party.name}`,
          reference: `AI-RCPT-${Date.now().toString(36)}`,
          dueDate: null,
          creditPeriodDays: party.creditPeriodDays,
          items: [],
          journal: [],
          amount,
          allocations: [],
          stock: [],
        });
        const out = {
          status: "draft_created",
          party: party.name,
          amount,
          account: targetAcc.name,
          voucherHref: `/vouchers/${voucherId}`,
        };
        options.onTrace?.({
          tool: "record_receipt_draft",
          input,
          status: "ok",
          output: out,
        });
        return out;
      },
    }),
  };

  const allTools = {
    ...coreTools,
    ...cpcTools,
    ...legacyAliasTools,
  };

  if (isInteractive) {
    return {
      ...coreTools,
      ...cpcTools,
    } as unknown as typeof allTools;
  }

  return allTools;
}

export const VOICE_CALL_READ_ONLY_TOOL_NAMES = [
  "get_business_snapshot",
  "get_sales",
  "get_expenses",
  "get_receivables",
  "get_payables",
  "get_gst_summary",
  "get_stock_position",
  "search_stock_groups",
  "get_party_statement",
  "search_accounting_records",
  "generate_financial_report",
  "describe_data_schema",
  "run_analytical_sql",
  "top_n",
  "navigate_to_page",
  "suggest_hsn_sac",
  "read_company_settings",
  "list_my_companies",
  "get_cross_company_summary",
  "compare_my_companies",
  "cpc_summary",
  "cpc_pnl_comparison",
  "cpc_budget_variance",
  "cpc_needs_allocation",
  "cpc_suggest_reclass",
] as const;

export type VoiceCallReadOnlyToolName =
  (typeof VOICE_CALL_READ_ONLY_TOOL_NAMES)[number];

export const VOICE_CALL_TOOL_NAMES = [
  ...VOICE_CALL_READ_ONLY_TOOL_NAMES,
  "stage_draft_item",
  "stage_draft_stock_group",
  "stage_draft_party",
  "stage_draft_invoice",
  "stage_ledger_allocation",
  "update_staged_change",
  "create_item_draft",
  "create_invoice_draft",
  "record_receipt_draft",
] as const;

export type VoiceCallToolName = (typeof VOICE_CALL_TOOL_NAMES)[number];

/**
 * Full safe toolset for Conversational Voice Call mode:
 * read/analytics/SQL/navigation + human-in-the-loop draft staging tools.
 * Never auto-posts accounting entries; all writes create drafts or staged proposals.
 */
export function createScoutVoiceCallTools(
  scope: ReportScope,
  options: {
    role?: AiUserRole;
    chatId?: string;
    aiRequestId?: string;
    companyStateCode?: string | null;
    onTrace?: (trace: {
      tool: string;
      input: unknown;
      status: "ok" | "failed" | "refused";
      output: unknown;
    }) => void;
  } = {},
) {
  const full = createScoutSdkTools(scope, {
    role: options.role ?? "viewer",
    chatId: options.chatId,
    mode: "full",
    aiRequestId: options.aiRequestId,
    companyStateCode: options.companyStateCode,
    onTrace: options.onTrace,
  });

  const allowedSet = new Set<string>(VOICE_CALL_TOOL_NAMES);
  const picked: Record<string, unknown> = {};
  for (const [name, def] of Object.entries(full)) {
    if (allowedSet.has(name)) {
      picked[name] = def;
    }
  }
  return picked as Pick<
    ReturnType<typeof createScoutSdkTools>,
    VoiceCallToolName
  >;
}
