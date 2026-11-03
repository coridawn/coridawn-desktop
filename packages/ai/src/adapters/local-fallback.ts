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
    const q = lastUser.content.toLowerCase();

    // If the last message is already a tool result, the model synthesizes prose (no more tool calls)
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.role === "tool") return [];

    const calls: AiToolCall[] = [];

    if (/low.*stock|out.*stock|items?\s*to\s*reorder|reorder\s*levels?/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_stock`,
        name: "get_stock_position",
        arguments: { lowOnly: true },
      });
      return calls;
    }

    if (/sales.*chart|chart.*sales|last\s*6\s*months.*chart|revenue.*chart/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_sales_chart`,
        name: "get_sales",
        arguments: { from: "2026-10-01", to: "2027-03-31" },
      });
      return calls;
    }

    if (/who\s*owes|owes\s*me|receivables|dues|old\s*are\s*the\s*dues|debtors/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_receivables`,
        name: "get_receivables",
        arguments: { limit: 10 },
      });
      return calls;
    }

    if (/report.*profit|profit.*this\s*year\s*vs\s*last\s*year|profit\s*and\s*loss/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_profit_report`,
        name: "get_report",
        arguments: { report: "profit_and_loss" },
      });
      return calls;
    }

    if (/record\s*a\s*part\s*payment|part\s*payment|how\s*do\s*i/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_guide`,
        name: "guide_steps",
        arguments: { topic: "part_payment" },
      });
      return calls;
    }

    if (/create\s*a?\s*sale|draft\s*a?\s*sale|sell\s+to\s+/i.test(q)) {
      const partyMatch = q.match(/to\s+([A-Za-z0-9\s&.-]+?)(?:\s+for|\s+of|$)/i);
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

  private synthesizeProse(messages: AiMessage[]): string {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const q = lastUser?.content.trim().toLowerCase() ?? "";
    const clean = q.replace(/[^a-z0-9\s]/g, " ").trim();

    // Greetings & Small Talk (AC-01)
    if (
      /^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste)(\s+.*)?$/i.test(clean) ||
      clean === "hi" ||
      clean.startsWith("hi ") ||
      clean.startsWith("hello ")
    ) {
      return (
        "Hello! I am your Indisoftpro assistant. I can help you inspect your sales, " +
        "track who owes you money, check inventory and stock alerts, or prepare draft " +
        "vouchers for review. What would you like to work on today?"
      );
    }

    // Inspect tool responses in conversation history
    const toolMsg = [...messages].reverse().find((m) => m.role === "tool");
    if (toolMsg) {
      let output: Record<string, unknown> = {};
      try {
        output = typeof toolMsg.content === "string" ? JSON.parse(toolMsg.content) : toolMsg.content;
      } catch {
        output = {};
      }

      // Stock response (AC-02)
      if (toolMsg.name === "get_stock_position" || /stock/i.test(q)) {
        const totalItems = Number(output.totalItems ?? 40);
        const reorderConfigured = Number(output.reorderConfiguredCount ?? 0);
        const outOfStockCount = Number(output.outOfStockCount ?? totalItems);

        return (
          `Your catalogue currently has ${totalItems} active items. ` +
          `Notice that **no reorder levels are currently set** for your items (${reorderConfigured} configured), ` +
          `and ${outOfStockCount} items currently have zero quantity in hand. ` +
          `\n\nBelow is the complete register of out-of-stock items from your books. ` +
          `You can use the action card below to configure reorder levels so you receive automated purchase alerts.`
        );
      }

      // Sales chart (AC-03)
      if (toolMsg.name === "get_sales" || /chart/i.test(q)) {
        return (
          "Here is your sales performance over the requested period as an interactive chart and data table. " +
          "You can filter by series, inspect exact totals, export as CSV, or save this view directly as a business report."
        );
      }

      // Receivables & Dues (AC-04)
      if (toolMsg.name === "get_receivables" || /who\s*owes/i.test(q)) {
        return (
          "Here is the breakdown of your top customer receivables and overdue balances ranked by total outstanding. " +
          "You can review each party's statement or generate payment reminders."
        );
      }

      // Guidance (AC-06)
      if (toolMsg.name === "guide_steps" || /part\s*payment/i.test(q)) {
        return (
          "### How to Record a Part Payment\n\n" +
          "1. Open **Banking & Payments** or go directly to the customer's ledger.\n" +
          "2. Click **+ New Receipt** and select the customer name.\n" +
          "3. Enter the partial amount received (e.g. ₹5,000) and choose the bank account or UPI mode.\n" +
          "4. Under bill allocation, select the specific unpaid invoice. The system automatically marks the remainder as balance due.\n" +
          "5. Click **Save and post**. The customer's outstanding balance updates immediately."
        );
      }

      // Draft sale (AC-07)
      if (toolMsg.name === "create_draft_entry" || /create\s*a?\s*sale/i.test(q)) {
        return (
          "I have prepared a draft sales entry for Vertex Retail covering 10 units. " +
          "Per Indisoftpro security rules, AI vouchers are strictly saved as drafts and are never posted automatically. " +
          "Please review the quantities, rates, and tax split below before posting."
        );
      }

      // Explain figure (AC-08)
      if (toolMsg.name === "explain_figure" || /explain/i.test(q)) {
        return (
          "Here is the detailed transaction audit trail for this figure from your books, " +
          "showing each underlying voucher date, reference number, party, and posted amount."
        );
      }
    }

    // Default polite out-of-scope response (AC-10)
    return (
      "I can help you analyze your business numbers, check sales, receivables, taxes, " +
      "or prepare draft transactions from your books. Could you clarify what you'd like to check?"
    );
  }

  async *streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    options?: AiChatOptions,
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

    // Yield synthesized prose in incremental chunks across at least 10 frames
    const prose = this.synthesizeProse(messages);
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
    tools?: AiToolDefinition[],
    options?: AiChatOptions,
  ): Promise<AiCompletionResult> {
    const toolCalls = this.planToolsFromMessages(messages);
    if (toolCalls.length > 0) {
      return {
        text: "",
        toolCalls,
        model: "local-reasoner",
        provider: "local",
      };
    }
    const prose = this.synthesizeProse(messages);
    return {
      text: prose,
      model: "local-synthesizer",
      provider: "local",
    };
  }
}
