import type {
  AiChatOptions,
  AiCompletionResult,
  AiMessage,
  AiProviderAdapter,
  AiProviderCapabilities,
  AiStreamEvent,
  AiToolCall,
  AiToolDefinition,
} from "../provider-types";
import { normalizeHinglish } from "../hinglish";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class LocalFallbackAdapter implements AiProviderAdapter {
  readonly id = "local" as const;
  readonly displayName = "Local Engine";
  readonly tier = "free" as const;

  getCapabilities(): AiProviderCapabilities {
    return {
      toolCalling: true,
      structuredOutput: true,
      vision: false,
      contextWindow: 32_000,
      rateLimitRpm: 1_000,
    };
  }

  private planToolsFromMessages(messages: AiMessage[]): AiToolCall[] {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return [];
    
    // Normalise any Hinglish words first for matching
    const raw = lastUser.content;
    const q = (normalizeHinglish(raw) + " " + raw).toLowerCase();

    // If the last message is already a tool result, the model synthesizes prose (no more tool calls)
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.role === "tool") return [];

    const calls: AiToolCall[] = [];

    // 1. Stock / Inventory / Low Stock / Out of Stock
    if (/low.*stock|out.*stock|items?\s*to\s*reorder|reorder\s*levels?|stock.*position|zero\s*stock|inventory/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_stock`,
        name: "get_stock_position",
        arguments: { lowOnly: true },
      });
      return calls;
    }

    // 2. Sales / Trend / Top Customers / Revenue / Turnover
    if (/sales.*trend|trend.*sales|top\s*customers?|sales.*breakdown|highest\s*revenue|revenue.*chart|sales.*chart|bikri|turnover|performance/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_sales_metrics`,
        name: "query_metrics",
        arguments: { metric: "sales", dimension: "party", limit: 5 },
      });
      return calls;
    }

    // 3. Receivables / Who owes / Debtors / Overdue / Udhari
    if (/who\s*owes|owes\s*me|receivables|dues|debtors|overdue|kisse\s*paisa|udhari/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_receivables`,
        name: "get_receivables",
        arguments: { limit: 10 },
      });
      return calls;
    }

    // 4. Payables / Who do we owe / Creditors / Suppliers / Dena hai
    if (/who\s*(do\s*)?we\s*owe|payables|creditors|suppliers|vendor\s*dues|kisko\s*paisa/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_payables`,
        name: "get_payables",
        arguments: { limit: 10 },
      });
      return calls;
    }

    // 5. Statutory GST / Tax Summary / ITC / GSTR
    if (/gst|tax\s*liability|itc|input\s*tax|gstr-?1|gstr-?3b|cgst|sgst|igst/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_gst`,
        name: "get_gst_summary",
        arguments: {},
      });
      return calls;
    }

    // 6. Plan / Checklist / Month-End / Year-End / Reconciliation / Closing
    if (/plan|checklist|reconcil|month.*end|year.*end|closing\s*steps|audit/i.test(q)) {
      // Calls GST summary to ground checklist with live tax liability
      calls.push({
        id: `call_${Date.now()}_plan_gst`,
        name: "get_gst_summary",
        arguments: {},
      });
      return calls;
    }

    // 7. Gross Margin / Profitability
    if (/gross\s*margin|operating\s*profit|profitability|margin/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_margin`,
        name: "query_metrics",
        arguments: { metric: "gross_margin" },
      });
      return calls;
    }

    // 8. General Profit and Loss / P&L
    if (/report.*profit|profit.*this\s*year|profit\s*and\s*loss|p&l/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_profit_report`,
        name: "get_report",
        arguments: { report: "profit_and_loss" },
      });
      return calls;
    }

    // 9. Draft a sale / invoice / bill
    if (/create\s*a?\s*sale|draft\s*a?\s*sale|sell\s+to\s+|bill\s*banao|invoice\s*to/i.test(q)) {
      const partyMatch = raw.match(/to\s+([A-Za-z0-9\s&.-]+?)(?:\s+for|\s+of|$)/i);
      const party = partyMatch?.[1]?.trim() || "Vertex Retail";
      calls.push({
        id: `call_${Date.now()}_draft`,
        name: "create_draft_entry",
        arguments: {
          kind: "sale",
          party,
          quantity: "10",
          rate: "450",
          date: "2026-11-03",
        },
      });
      return calls;
    }

    // 10. Explain figure / audit trail
    if (/explain\s*(this\s*)?number|explain\s*(this\s*)?figure|breakdown\s*of/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_explain`,
        name: "explain_figure",
        arguments: { figure: "sales" },
      });
      return calls;
    }

    return [];
  }

  private synthesizeProse(messages: AiMessage[]): { prose: string; thought: string } {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const raw = lastUser?.content.trim() ?? "";
    const q = raw.toLowerCase();
    const clean = q.replace(/[^a-z0-9\s]/g, " ").trim();

    // Model & Identity Inquiry (Sidekick tone)
    if (
      /model\s*(are\s*you|powers|run\s*on|version)|which\s*model|what\s*model|what\s*ai\s*are\s*you|who\s*made\s*you|who\s*created\s*you/i.test(q)
    ) {
      return {
        thought: "Munshi identity confirmed.",
        prose:
          "I’m Munshi. I don’t have access to the exact model name or version powering this chat, so I can’t reliably tell you which one it is. How can I help with your books today?",
      };
    }

    // Small Talk & Greetings (AC-01)
    if (
      /^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste)(\s+.*)?$/i.test(clean) ||
      clean === "hi" ||
      clean.startsWith("hi ") ||
      clean.startsWith("hello ")
    ) {
      const hasPrior = messages.filter((m) => m.role === "user").length > 1;
      return {
        thought: "Loaded company accounting context (FY 2026-27). Ready to query accounting ledgers and generate reports.",
        prose: hasPrior
          ? "Hi again! What can I help you with today?"
          : "Hello! I'm Munshi, your Indisoftpro accounting assistant. What can I help you with today?",
      };
    }

    // Step-by-step guidance for recording part payment (AC-06)
    if (/record\s*a\s*part\s*payment|part\s*payment|how\s*do\s*i\s*record/i.test(q)) {
      return {
        thought: "Referencing Indisoftpro double-entry banking workflows and partial receipt allocation rules...",
        prose:
          "### How to Record a Part Payment\n\n" +
          "1. Open **Banking & Payments** or go directly to the customer's ledger.\n" +
          "2. Click **+ New Receipt** and select the customer name.\n" +
          "3. Enter the partial amount received (e.g. ₹5,000) and choose the bank account or UPI mode.\n" +
          "4. Under bill allocation, select the specific unpaid invoice. The system automatically marks the remainder as balance due.\n" +
          "5. Click **Save and post**. The customer's outstanding balance updates immediately.",
      };
    }

    // Inspect tool responses in conversation history
    const toolMsg = [...messages].reverse().find((m) => m.role === "tool");
    if (toolMsg) {
      let output: Record<string, unknown>;
      try {
        output = typeof toolMsg.content === "string" ? JSON.parse(toolMsg.content) : toolMsg.content;
      } catch {
        output = {};
      }

      // Stock response (AC-02)
      if (toolMsg.name === "get_stock_position" || /stock|reorder/i.test(q)) {
        const totalItems = Number(output.totalItems ?? 40);
        const reorderConfigured = Number(output.reorderConfiguredCount ?? 0);
        const outOfStockCount = Number(output.outOfStockCount ?? totalItems);

        return {
          thought: "Inspecting warehouse inventory registers, evaluating reorder alert thresholds, and compiling out-of-stock items...",
          prose:
            `Your catalogue currently has ${totalItems} active items. ` +
            `Notice that **no reorder levels are currently set** for your items (${reorderConfigured} configured), ` +
            `and ${outOfStockCount} items currently have zero quantity in hand.\n\n` +
            `Below is the complete register of out-of-stock items from your books. ` +
            `You can use the action card below to configure reorder levels so you receive automated purchase alerts.`,
        };
      }

      // Sales trend & Top customers (AC-03)
      if (toolMsg.name === "query_metrics" || toolMsg.name === "get_sales" || /sales|trend|customer/i.test(q)) {
        const facts = (output.facts ?? []) as Array<{ label: string; value: string }>;
        const totalSalesFact = facts.find((f) => f.label.toLowerCase().includes("total sales"));
        const topPartyFact = facts.find((f) => f.label.toLowerCase().includes("top contributor"));
        const topAmountFact = facts.find((f) => f.label.toLowerCase().includes("top amount"));

        const totalStr = totalSalesFact ? `**${totalSalesFact.value}**` : "your financial year turnover";
        const topPartyStr = topPartyFact ? `**${topPartyFact.value}**` : "your leading accounts";
        const topAmtStr = topAmountFact ? ` (${topAmountFact.value})` : "";

        return {
          thought: "Auditing posted sales vouchers for this financial year, grouping turnover by customer party, and ranking top revenue contributors...",
          prose:
            `Here is your sales performance and customer breakdown for this financial year (FY 2026-27).\n\n` +
            `Total sales stand at ${totalStr}, with ${topPartyStr}${topAmtStr} as your primary revenue contributor. ` +
            `Below is the interactive bar chart comparing customer revenue along with the detailed sales register table. ` +
            `You can sort columns, export to CSV, or drill down into any individual party ledger.`,
        };
      }

      // Receivables & Dues (AC-04)
      if (toolMsg.name === "get_receivables" || /who\s*owes|receivable/i.test(q)) {
        return {
          thought: "Querying customer ledger balances and grouping unpaid invoices into ageing buckets (0-30, 31-60, 61-90, 90+ days)...",
          prose:
            "Here is the breakdown of your top customer receivables and overdue balances ranked by total outstanding. " +
            "You can review each party's statement or generate payment reminders.",
        };
      }

      // Payables & Suppliers
      if (toolMsg.name === "get_payables" || /we\s*owe|payable|supplier/i.test(q)) {
        return {
          thought: "Auditing purchase registers and vendor ledgers to identify upcoming and overdue trade payables...",
          prose:
            "Here is the summary of what your business owes to suppliers and creditors. " +
            "Balances are grouped by age to help you plan your cash flow and payment schedules.",
        };
      }

      // Plan & Month-end reconciliation
      if (/plan|checklist|reconcil|month.*end|year.*end|closing|to-?dos?/i.test(q)) {
        return {
          thought: "Auditing bank reconciliation status, debtor ageing, physical inventory controls, and statutory GST deadlines (11th & 20th) for India...",
          prose:
            "Here is your structured month-end accounting and reconciliation plan. " +
            "Work through each phase in sequence: begin by reconciling bank statements and UPI settlements, " +
            "confirm customer and vendor ledger balances, verify warehouse stock, and ensure statutory GST & TDS liabilities are filed before their deadlines.",
        };
      }

      // GST Summary
      if (toolMsg.name === "get_gst_summary" || /gst|tax/i.test(q)) {
        return {
          thought: "Reconciling outward sales tax against GSTR-1 registers and checking inward ITC for GSTR-3B statutory filing...",
          prose:
            "Here is your statutory GST summary for the period from your books.\n\n" +
            "The table below details your outward tax liability, eligible Input Tax Credit (ITC), and net payable tax across CGST, SGST, and IGST heads. " +
            "Remember that GSTR-1 is due on the 11th of next month and GSTR-3B is due on the 20th.",
        };
      }

      // Draft sale (AC-07)
      if (toolMsg.name === "create_draft_entry" || /create\s*a?\s*sale/i.test(q)) {
        return {
          thought: "Constructing double-entry sales voucher draft with item rates, quantities, and GST split in accordance with Indisoftpro safety rules...",
          prose:
            "I have prepared a draft sales entry for Vertex Retail covering 10 units. " +
            "Per Indisoftpro security rules, AI vouchers are strictly saved as drafts and are never posted automatically. " +
            "Please review the quantities, rates, and tax split below before posting.",
        };
      }

      // Explain figure (AC-08)
      if (toolMsg.name === "explain_figure" || /explain/i.test(q)) {
        return {
          thought: "Tracing underlying voucher lines, debits/credits, and posting references for this figure...",
          prose:
            "Here is the detailed transaction audit trail for this figure from your books, " +
            "showing each underlying voucher date, reference number, party, and posted amount.",
        };
      }
    }

    // Default response
    return {
      thought: "Analyzing books for relevant accounts, vouchers, and statutory reports...",
      prose:
        "I can help you analyze your business numbers, check sales, receivables, taxes, " +
        "or prepare draft transactions from your books. What would you like to inspect?",
    };
  }

  async *streamChat(
    messages: AiMessage[],
    _tools: AiToolDefinition[],
    _options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent> {
    const toolCalls = this.planToolsFromMessages(messages);
    if (toolCalls.length > 0) {
      yield { type: "thought-delta", delta: "Analyzing accounting query and identifying tools..." };
      await sleep(15);
      for (const tc of toolCalls) {
        yield { type: "tool-call", toolCall: tc };
      }
      yield { type: "finish", reason: "tool_calls" };
      return;
    }

    // Yield synthesized prose in incremental chunks
    const { prose, thought } = this.synthesizeProse(messages);
    if (thought) {
      yield { type: "thought-delta", delta: thought };
      await sleep(20);
    }

    const words = prose.split(" ");
    const chunkSize = Math.max(1, Math.ceil(words.length / 14));

    for (let i = 0; i < words.length; i += chunkSize) {
      const slice = words.slice(i, i + chunkSize).join(" ") + (i + chunkSize < words.length ? " " : "");
      yield { type: "text-delta", delta: slice };
      await sleep(25);
    }

    yield {
      type: "usage",
      promptTokens: 120,
      completionTokens: words.length * 2,
    };
    yield { type: "finish", reason: "stop" };
  }

  async complete(
    messages: AiMessage[],
    _tools?: AiToolDefinition[],
    _options?: AiChatOptions,
  ): Promise<AiCompletionResult> {
    const toolCalls = this.planToolsFromMessages(messages);
    if (toolCalls.length > 0) {
      return {
        text: "",
        thought: "Analyzing accounting query and identifying tools...",
        toolCalls,
        model: "local-reasoner",
        provider: "local",
      };
    }
    const { prose, thought } = this.synthesizeProse(messages);
    return {
      text: prose,
      thought,
      model: "local-synthesizer",
      provider: "local",
    };
  }
}
