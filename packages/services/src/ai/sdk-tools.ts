import { tool } from "ai";
import { z } from "zod";
import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  getCurrentIstDate,
  resolveIndianPeriod,
  sanitizeForAssistant,
  type ToolName,
} from "@indisoftpro/ai";
import { createAiExecutor } from "./executor";
import { createStockMasters } from "../stock/masters";
import { suggestHsnAndTax } from "../stock/hsn-suggestions";
import { createPartyService } from "../parties/index";
import { createTransactionService } from "../transactions/index";
import { resolveEntryFlow } from "../transactions/flows";
import type { AiUserRole } from "./answer";

const executor = createAiExecutor();
const stockMasters = createStockMasters();
const partyService = createPartyService();
const transactionService = createTransactionService();

const READ_CACHE_TTL_MS = 5_000;
const readToolCache = new Map<string, { value: unknown; expiresAt: number }>();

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
) {
  const key = cacheKey(scope, toolName, input);
  const hit = readToolCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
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

export function createIndiSdkTools(
  scope: ReportScope,
  options: {
    role: AiUserRole;
    onTrace?: (trace: {
      tool: string;
      input: unknown;
      status: "ok" | "failed" | "refused";
      output: unknown;
    }) => void;
  },
) {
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

  return {
    get_business_snapshot: tool({
      description:
        "Get a live KPI snapshot of sales, expenses, net profit, receivables, payables, GST payable, and low stock.",
      inputSchema: periodSchema,
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "get_business_snapshot",
          input,
          options.onTrace,
        ),
    }),

    get_sales: tool({
      description:
        "Get sales revenue, gross total (incl. GST), invoice count, and recent sales register.",
      inputSchema: periodSchema,
      execute: async (input) =>
        runCachedReadTool(scope, "get_sales", input, options.onTrace),
    }),

    get_expenses: tool({
      description: "Get purchases and expenses breakdown for a period.",
      inputSchema: periodSchema,
      execute: async (input) =>
        runCachedReadTool(scope, "get_expenses", input, options.onTrace),
    }),

    get_receivables: tool({
      description:
        "List customers who owe money, unpaid invoices, and overdue balances.",
      inputSchema: z.object({}),
      execute: async () =>
        runCachedReadTool(scope, "get_receivables", {}, options.onTrace),
    }),

    get_payables: tool({
      description: "List suppliers owed money and unpaid purchase bills.",
      inputSchema: z.object({}),
      execute: async () =>
        runCachedReadTool(scope, "get_payables", {}, options.onTrace),
    }),

    get_gst_summary: tool({
      description:
        "Get outward GST liability, inward ITC, CGST/SGST/IGST breakup, and net GST payable.",
      inputSchema: periodSchema,
      execute: async (input) =>
        runCachedReadTool(scope, "get_gst_summary", input, options.onTrace),
    }),

    get_stock_position: tool({
      description:
        "Get stock valuation, inventory quantities on hand, and low-stock reorder items.",
      inputSchema: z.object({ search: z.string().optional() }),
      execute: async (input) =>
        runCachedReadTool(scope, "get_stock_position", input, options.onTrace),
    }),

    get_party_statement: tool({
      description:
        "Look up a customer or supplier ledger statement and closing balance by name.",
      inputSchema: z.object({
        party: z.string().describe("Customer or supplier name"),
        from: z.string().optional(),
        to: z.string().optional(),
      }),
      execute: async (input) =>
        runCachedReadTool(scope, "get_party_statement", input, options.onTrace),
    }),

    search_accounting_records: tool({
      description:
        "Search vouchers, customers, suppliers, or stock items by name, invoice number, HSN, or GSTIN.",
      inputSchema: z.object({
        query: z.string().describe("Name, number, HSN, or GSTIN to search"),
        limit: z.number().int().min(1).max(20).optional(),
      }),
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "search_accounting_records",
          input,
          options.onTrace,
        ),
    }),

    generate_financial_report: tool({
      description:
        "Generate a structured financial report (pnl, balance_sheet, trial_balance, receivables_aging, payables_aging, gst_summary, top_items_and_parties).",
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
      execute: async (input) =>
        runCachedReadTool(
          scope,
          "generate_financial_report",
          input,
          options.onTrace,
        ),
    }),

    navigate_to_page: tool({
      description:
        "Return an interactive navigation card to open any Indisoftpro workspace screen.",
      inputSchema: z.object({
        targetRoute: z.string().describe("Screen name or route path"),
        label: z.string().optional(),
        reason: z.string().optional(),
      }),
      execute: async (input) =>
        runCachedReadTool(scope, "navigate_to_page", input, options.onTrace),
    }),

    suggest_hsn_sac: tool({
      description:
        "Suggest the top verified Indian CBIC HSN (goods) or SAC (services) code and GST rate for an item or service name using company history and surrounding hints (category, group, unit).",
      inputSchema: z.object({
        title: z
          .string()
          .min(1)
          .max(200)
          .describe("Item or service name, e.g. 'A4 Copier Paper 75 GSM'"),
        description: z
          .string()
          .optional()
          .describe("Optional extra description"),
        categoryHint: z.string().optional().describe("Item category on screen"),
        groupHint: z.string().optional().describe("Stock group on screen"),
        unitHint: z
          .string()
          .optional()
          .describe("Base unit on screen, e.g. Nos, Kgs, Hrs"),
        supplyTypeHint: z.enum(["goods", "services"]).optional(),
      }),
      execute: async (input) => {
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
            suggestions: res.suggestions.map((s) => ({
              code: s.code,
              type: s.isService ? "SAC" : "HSN",
              gstRate: `${s.gstRate}%`,
              description: s.description,
              category: s.category,
              recommendedUnit: s.unit,
              confidence: s.confidence,
              reason: s.reason,
              source: s.source,
            })),
          });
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

    // WRITE TOOLS — STRICTLY DRAFT ONLY & ALWAYS APPROVAL-GATED VIA AI ELEMENTS <Confirmation>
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
          narration: `Draft receipt via Indi from ${party.name}`,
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
}
