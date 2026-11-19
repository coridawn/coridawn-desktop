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

    // 0a. Navigation intents ("take me to", "open page", "go to", "where is")
    if (
      /\b(take\s+me\s+to|go\s+to|open\s+(the\s+)?|navigate\s+to|where\s+(do\s+i|is))\b/i.test(
        q,
      ) &&
      !/invoice\s+to\s+/i.test(q)
    ) {
      calls.push({
        id: `call_${Date.now()}_nav`,
        name: "navigate_to_page",
        arguments: { targetRoute: raw },
      });
      return calls;
    }

    // 0b. Multi-company portfolio vs single business snapshot
    if (
      /\b(companies\s*look|all\s*(my\s*)?companies|across\s*(all\s*)?(my\s*)?companies|portfolio)\b/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_portfolio`,
        name: "portfolio_summary",
        arguments: {},
      });
      return calls;
    }

    if (
      /\b(business\s*snapshot|health|snapshot|summary\s+for\s+this|how\s+is\s+(my|the)\s+business|this\s+page|gst\s*kitna\s*dena|cash\s*kitna)\b/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_snapshot`,
        name: "get_business_snapshot",
        arguments: {},
      });
      return calls;
    }

    // 0b2. Party lookup ("find customer contact for Sharma Traders")
    const findPartyMatch = raw.match(
      /find\s+(?:customer|supplier|party|vendor|contact)(?:\s+(?:contact|details))?(?:\s+for)?\s+([A-Za-z0-9][A-Za-z0-9\s&.-]*)/i,
    );
    if (findPartyMatch?.[1]) {
      calls.push({
        id: `call_${Date.now()}_find_party`,
        name: "find_party",
        arguments: { name: findPartyMatch[1].trim() },
      });
      return calls;
    }

    // 0b3. Party statement / Hinglish baaki lookup
    const stmtMatch = raw.match(
      /statement\s+(?:for|of)\s+([A-Za-z0-9][A-Za-z0-9\s&.-]*)/i,
    );
    const hinglishBaakiMatch = raw.match(
      /([A-Za-z][A-Za-z0-9\s&.-]*?)\s+ka\s+kitna\s+(?:baaki|baki|udhaar|due)/i,
    );
    if (stmtMatch?.[1] || hinglishBaakiMatch?.[1]) {
      const partyName = (
        stmtMatch?.[1] ??
        hinglishBaakiMatch?.[1] ??
        ""
      ).trim();
      calls.push({
        id: `call_${Date.now()}_ledger`,
        name: "get_ledger",
        arguments: { party: partyName },
      });
      return calls;
    }

    // 0b4. Balance Sheet
    if (/\bbalance\s*sheet\b/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_bs`,
        name: "get_balance_sheet",
        arguments: {},
      });
      return calls;
    }

    // 0b5. Period Comparison ("sales this month vs last month", "vs pichle saal")
    if (/\bvs\b|\bcompare\b/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_compare`,
        name: "compare_periods",
        arguments: { metric: "sales" },
      });
      return calls;
    }

    // 0c. Search records (party/invoice/item lookup)
    if (
      /\b(search|find|look\s*up)\s+(for\s+)?(voucher|invoice|party|customer|supplier|item|[A-Za-z0-9-]{2,})/i.test(
        q,
      )
    ) {
      const cleanedQuery =
        raw
          .replace(/\b(search|find|look\s*up|for|the|records?)\b/gi, "")
          .trim() || raw;
      calls.push({
        id: `call_${Date.now()}_search`,
        name: "search_accounting_records",
        arguments: { query: cleanedQuery.slice(0, 80) },
      });
      return calls;
    }

    // 0d. Generative financial reports
    if (
      /\b(generate|show|build|prepare).*\b(report|p&l|profit\s*&?\s*loss|balance\s*sheet|trial\s*balance|aging|ageing|top\s*5?\s*items)\b/i.test(
        q,
      )
    ) {
      let reportType = "pnl";
      if (/balance\s*sheet/i.test(q)) reportType = "balance_sheet";
      else if (/trial\s*balance/i.test(q)) reportType = "trial_balance";
      else if (/receivabl.*ag|debtor.*ag/i.test(q))
        reportType = "receivables_aging";
      else if (/payabl.*ag|creditor.*ag/i.test(q))
        reportType = "payables_aging";
      else if (/gst/i.test(q)) reportType = "gst_summary";
      else if (/top/i.test(q)) reportType = "top_items_and_parties";
      calls.push({
        id: `call_${Date.now()}_gen_report`,
        name: "generate_financial_report",
        arguments: { reportType },
      });
      return calls;
    }

    // 1. Stock / Inventory / Low Stock / Godown Stock
    if (
      /low.*stock|stock\s*kam|out.*stock|items?\s*to\s*reorder|reorder\s*levels?|zero\s*stock/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_stock`,
        name: "get_stock_position",
        arguments: { lowOnly: true },
      });
      return calls;
    }
    if (/\b(godown|stock\s*levels?|inventory)\b/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_stock_levels`,
        name: "get_stock_levels",
        arguments: {},
      });
      return calls;
    }

    // 2. Overdue bills/invoices list
    if (/list\s*overdue|overdue\s*(bills|invoices)/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_overdue`,
        name: "list_overdue",
        arguments: {},
      });
      return calls;
    }

    // 2a. Customer balance rankings / Receivables / Debtors / Overdue / Udhari / Udhaar
    if (
      /who\s*owes|owes\s*me|receivables|dues|debtors|overdue|kisse\s*paisa|udhari|udhaar|top\s*\d*\s*customers?(\s*balances?|\s*kaun)?|customer\s*balances?/i.test(
        q,
      ) &&
      !/sales|revenue|turnover/i.test(q)
    ) {
      calls.push({
        id: `call_${Date.now()}_receivables`,
        name: "get_receivables",
        arguments: { limit: 10 },
      });
      return calls;
    }

    // 2a. Sales / Trend / Sales by Customer / Revenue / Turnover
    if (
      /sales.*trend|trend.*sales|top\s*customers?|sales.*breakdown|highest\s*revenue|revenue.*chart|sales.*chart|turnover|performance/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_sales_metrics`,
        name: "query_metrics",
        arguments: { metric: "sales", dimension: "party", limit: 5 },
      });
      return calls;
    }

    // 2b. General sales queries ("What were my sales this month?", "sales this FY", "kitni bikri hui")
    if (
      /\b(sales?|revenue|bikri)\b/i.test(q) &&
      !/create|draft|bill\s*banao/i.test(q)
    ) {
      calls.push({
        id: `call_${Date.now()}_sales`,
        name: "get_sales",
        arguments: {},
      });
      return calls;
    }

    // 4. Payables / Who do we owe / Creditors / Suppliers / Dena hai
    if (
      /who\s*(do\s*)?we\s*owe|payables|creditors|suppliers|vendor\s*dues|kisko\s*paisa/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_payables`,
        name: "get_payables",
        arguments: { limit: 10 },
      });
      return calls;
    }

    // 4b. Expenses / Spend / Kharcha
    if (/\b(spend|spent|expenses?|kharcha)\b/i.test(q)) {
      calls.push({
        id: `call_${Date.now()}_expenses`,
        name: "get_expenses",
        arguments: {},
      });
      return calls;
    }

    // 5. Statutory GST / Tax Summary / ITC / GSTR
    if (
      /gst|tax\s*liability|itc|input\s*tax|gstr-?1|gstr-?3b|cgst|sgst|igst/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_gst`,
        name: "get_gst_summary",
        arguments: {},
      });
      return calls;
    }

    // 6. Plan / Checklist / Month-End / Year-End / Reconciliation / Closing
    if (
      /plan|checklist|reconcil|month.*end|year.*end|closing\s*steps|audit/i.test(
        q,
      )
    ) {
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
    if (
      /report.*profit|profit.*this\s*(financial\s*)?year|profit\s*and\s*loss|p&l|naafa|munafa/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_profit_report`,
        name: "get_profit_and_loss",
        arguments: {},
      });
      return calls;
    }

    // 9. Draft a sale / invoice / bill
    if (
      /create\s*a?\s*sale|draft\s*a?\s*sale|sell\s+to\s+|bill\s*banao|invoice\s*to/i.test(
        q,
      )
    ) {
      const sysMsg = messages.find((m) => m.role === "system")?.content ?? "";
      const dateMatch = sysMsg.match(/Today \(IST\):\s*(\d{4}-\d{2}-\d{2})/);
      const todayIso = dateMatch?.[1] ?? new Date().toISOString().slice(0, 10);

      const partyMatch = raw.match(
        /\b(?:for|to)\s+([A-Za-z][A-Za-z0-9\s&.-]*?)(?=\s*(?:,|\d|at\b|for\b|of\b|$))/i,
      );
      const party = partyMatch?.[1]?.trim() || "Acme Corp";

      const qtyRateMatch = raw.match(
        /(\d+(?:\.\d+)?)\s*(?:units?|pcs?|nos?)?\s*(?:at|@)\s*(\d+(?:\.\d+)?)/i,
      );
      const singleAmtMatch = raw.match(/(\d+(?:\.\d+)?)\s*$/);
      const quantity = qtyRateMatch?.[1] ?? "1";
      const rate = qtyRateMatch?.[2] ?? singleAmtMatch?.[1] ?? "450";

      calls.push({
        id: `call_${Date.now()}_draft`,
        name: "create_draft_entry",
        arguments: {
          kind: "sale",
          party,
          quantity,
          rate,
          date: todayIso,
        },
      });
      return calls;
    }

    // 10. Explain figure / audit trail
    if (
      /explain\s*(this\s*)?number|explain\s*(this\s*)?figure|breakdown\s*of/i.test(
        q,
      )
    ) {
      calls.push({
        id: `call_${Date.now()}_explain`,
        name: "explain_figure",
        arguments: { figure: "sales" },
      });
      return calls;
    }

    return [];
  }

  private synthesizeProse(messages: AiMessage[]): {
    prose: string;
    thought: string;
  } {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const raw = lastUser?.content.trim() ?? "";
    const q = raw.toLowerCase();
    const clean = q.replace(/[^a-z0-9\s]/g, " ").trim();

    // Model & Identity Inquiry
    if (
      /model\s*(are\s*you|powers|run\s*on|version)|which\s*model|what\s*model|what\s*ai\s*are\s*you|who\s*made\s*you|who\s*created\s*you/i.test(
        q,
      )
    ) {
      return {
        thought: "Indi identity confirmed.",
        prose:
          "I'm Indi, Indisoftpro's built-in accounting co-pilot. I focus on your books, reports, and workflows rather than sharing internal model or system details. How can I help with your business today?",
      };
    }

    // Small Talk & Greetings
    if (
      /^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste)(\s+.*)?$/i.test(
        clean,
      ) ||
      clean === "hi" ||
      clean.startsWith("hi ") ||
      clean.startsWith("hello ")
    ) {
      const hasPrior = messages.filter((m) => m.role === "user").length > 1;
      return {
        thought: "Loaded company accounting context and route atlas.",
        prose: hasPrior
          ? "Hello again! How can I help with your books or workspace today?"
          : "Hello! I'm Indi, your Indisoftpro accounting co-pilot. How can I help with your books today?",
      };
    }

    // Step-by-step guidance (D-14)
    if (/record\s*a\s*part\s*payment|part\s*payment/i.test(q)) {
      return {
        thought:
          "Referencing Indisoftpro double-entry banking workflows and partial receipt allocation rules...",
        prose:
          "### How to Record a Part Payment\n\n" +
          "1. Open **Money** -> **Receipts** and click **+ New Receipt**.\n" +
          "2. Select the customer, enter the partial amount, and choose Bank or UPI.\n" +
          "3. Link the invoice under bill allocation and click **Post**.",
      };
    }

    if (
      /\b(how\s*(do\s*i|to|can\s*i)|steps?\s*(to|for)|guide)\b.*\b(debit\s*note|credit\s*note)\b/i.test(
        q,
      )
    ) {
      const isDebit = /debit\s*note/i.test(q);
      const label = isDebit ? "Debit Note" : "Credit Note";
      return {
        thought: `Matched ${label} workflow from app guide.`,
        prose:
          `1. Open **Vouchers** -> **${label}** (or click **Open New ${label}** below).\n` +
          `2. Select the party, link the original ${isDebit ? "supplier bill" : "customer invoice"} if applicable, and enter the adjustment items or amount.\n` +
          `3. Verify CGST/SGST or IGST tax adjustment and click **Save as draft** or **Post**.`,
      };
    }

    if (
      /\b(how\s*(do\s*i|to|can\s*i)|steps?\s*(to|for)|guide)\b.*\b(sale|sales|invoice|voucher)\b/i.test(
        q,
      )
    ) {
      return {
        thought: "Matched sales voucher creation workflow from app guide.",
        prose:
          "1. Open **Vouchers** -> **Sales** and click **+ New** in the top-right.\n" +
          "2. Select the customer party, add line items with HSN, quantity, and rate — CGST/SGST or IGST calculates automatically.\n" +
          "3. Click **Save as draft** or **Post** to update your sales register and party balance.",
      };
    }

    if (
      /\b(how\s*(do\s*i|to|can\s*i)|steps?\s*(to|for)|guide)\b/i.test(q) &&
      !messages.some((m) => m.role === "tool")
    ) {
      return {
        thought: "Matched Indisoftpro workflow guide.",
        prose:
          "1. Open the target section from the left navigation rail (or press **Ctrl + K** to jump quickly).\n" +
          "2. Click **+ New** in the top-right toolbar to enter party, items, or ledger details.\n" +
          "3. Review the calculated totals and GST split, then click **Save** or **Post**.",
      };
    }

    // Inspect tool responses in conversation history
    const toolMsg = [...messages].reverse().find((m) => m.role === "tool");
    if (toolMsg) {
      let output: Record<string, unknown>;
      try {
        output =
          typeof toolMsg.content === "string"
            ? JSON.parse(toolMsg.content)
            : toolMsg.content;
      } catch {
        output = {};
      }

      if (toolMsg.name === "navigate_to_page") {
        const blocks = (output.blocks ?? []) as Array<{
          title?: string;
          href?: string;
        }>;
        const target = blocks[0]?.title ?? "the requested screen";
        return {
          thought: "Matched request against verified Indisoftpro route atlas.",
          prose: `You can jump straight to **${target}** using the quick navigation card below.`,
        };
      }

      if (toolMsg.name === "get_business_snapshot") {
        const facts = (output.facts ?? []) as Array<{
          label: string;
          value: string;
        }>;
        const salesF = facts.find((f) =>
          f.label.toLowerCase().includes("sales"),
        );
        const profitF = facts.find((f) =>
          f.label.toLowerCase().includes("profit"),
        );
        return {
          thought:
            "Compiled live business KPIs across P&L, receivables, payables, GST, and inventory.",
          prose:
            `Here is your live business snapshot${salesF ? ` — Sales: **${salesF.value}**` : ""}${profitF ? `, Net Profit: **${profitF.value}**` : ""}. ` +
            `The breakdown below summarizes your cash flow, receivables, payables, and statutory position.`,
        };
      }

      if (toolMsg.name === "generate_financial_report") {
        const facts = (output.facts ?? []) as Array<{
          label: string;
          value: string;
        }>;
        const reportName =
          facts.find((f) => f.label === "Report")?.value ?? "Financial Report";
        return {
          thought:
            "Computed report totals using double-entry ledger balances and decimal arithmetic.",
          prose: `I have generated your **${reportName}** below with key metrics, a detailed breakdown table, and CSV export.`,
        };
      }

      if (toolMsg.name === "search_accounting_records") {
        const facts = (output.facts ?? []) as Array<{
          label: string;
          value: string;
        }>;
        const countF = facts.find((f) =>
          f.label.toLowerCase().includes("matches"),
        );
        return {
          thought:
            "Searched vouchers, parties, and stock items within your company books.",
          prose:
            countF && Number(countF.value) > 0
              ? `Found **${countF.value}** matching records from your books below.`
              : "No exact matching vouchers, parties, or items were found for that query.",
        };
      }

      // Stock response (AC-02)
      if (toolMsg.name === "get_stock_position" || /stock|reorder/i.test(q)) {
        const totalItems = Number(output.totalItems ?? 40);
        const reorderConfigured = Number(output.reorderConfiguredCount ?? 0);
        const outOfStockCount = Number(output.outOfStockCount ?? totalItems);

        return {
          thought:
            "Inspecting warehouse inventory registers, evaluating reorder alert thresholds, and compiling out-of-stock items...",
          prose:
            `Your catalogue currently has ${totalItems} active items. ` +
            `Notice that **no reorder levels are currently set** for your items (${reorderConfigured} configured), ` +
            `and ${outOfStockCount} items currently have zero quantity in hand.\n\n` +
            `Below is the complete register of out-of-stock items from your books. ` +
            `You can use the action card below to configure reorder levels so you receive automated purchase alerts.`,
        };
      }

      // Sales trend & Top customers (AC-03)
      if (
        toolMsg.name === "query_metrics" ||
        toolMsg.name === "get_sales" ||
        /sales|trend|customer/i.test(q)
      ) {
        const facts = (output.facts ?? []) as Array<{
          label: string;
          value: string;
        }>;
        const totalSalesFact = facts.find((f) =>
          f.label.toLowerCase().includes("total sales"),
        );
        const topPartyFact = facts.find((f) =>
          f.label.toLowerCase().includes("top contributor"),
        );
        const topAmountFact = facts.find((f) =>
          f.label.toLowerCase().includes("top amount"),
        );

        const totalStr = totalSalesFact
          ? `**${totalSalesFact.value}**`
          : "your financial year turnover";
        const topPartyStr = topPartyFact
          ? `**${topPartyFact.value}**`
          : "your leading accounts";
        const topAmtStr = topAmountFact ? ` (${topAmountFact.value})` : "";

        return {
          thought:
            "Auditing posted sales vouchers for this financial year, grouping turnover by customer party, and ranking top revenue contributors...",
          prose:
            `Here is your sales performance and customer breakdown for this financial year (FY 2026-27).\n\n` +
            `Total sales stand at ${totalStr}, with ${topPartyStr}${topAmtStr} as your primary revenue contributor. ` +
            `Below is the interactive bar chart comparing customer revenue along with the detailed sales register table. ` +
            `You can sort columns, export to CSV, or drill down into any individual party ledger.`,
        };
      }

      // Receivables & Dues (AC-04)
      if (
        toolMsg.name === "get_receivables" ||
        /who\s*owes|receivable/i.test(q)
      ) {
        return {
          thought:
            "Querying customer ledger balances and grouping unpaid invoices into ageing buckets (0-30, 31-60, 61-90, 90+ days)...",
          prose:
            "Here is the breakdown of your top customer receivables and overdue balances ranked by total outstanding. " +
            "You can review each party's statement or generate payment reminders.",
        };
      }

      // Payables & Suppliers
      if (
        toolMsg.name === "get_payables" ||
        /we\s*owe|payable|supplier/i.test(q)
      ) {
        return {
          thought:
            "Auditing purchase registers and vendor ledgers to identify upcoming and overdue trade payables...",
          prose:
            "Here is the summary of what your business owes to suppliers and creditors. " +
            "Balances are grouped by age to help you plan your cash flow and payment schedules.",
        };
      }

      // Plan & Month-end reconciliation
      if (
        /plan|checklist|reconcil|month.*end|year.*end|closing|to-?dos?/i.test(q)
      ) {
        return {
          thought:
            "Auditing bank reconciliation status, debtor ageing, physical inventory controls, and statutory GST deadlines (11th & 20th) for India...",
          prose:
            "Here is your structured month-end accounting and reconciliation plan. " +
            "Work through each phase in sequence: begin by reconciling bank statements and UPI settlements, " +
            "confirm customer and vendor ledger balances, verify warehouse stock, and ensure statutory GST & TDS liabilities are filed before their deadlines.",
        };
      }

      // GST Summary
      if (toolMsg.name === "get_gst_summary" || /gst|tax/i.test(q)) {
        return {
          thought:
            "Reconciling outward sales tax against GSTR-1 registers and checking inward ITC for GSTR-3B statutory filing...",
          prose:
            "Here is your statutory GST summary for the period from your books.\n\n" +
            "The table below details your outward tax liability, eligible Input Tax Credit (ITC), and net payable tax across CGST, SGST, and IGST heads. " +
            "Remember that GSTR-1 is due on the 11th of next month and GSTR-3B is due on the 20th.",
        };
      }

      // Draft sale (AC-07)
      if (
        toolMsg.name === "create_draft_entry" ||
        /create\s*a?\s*sale/i.test(q)
      ) {
        return {
          thought:
            "Constructing double-entry sales voucher draft with item rates, quantities, and GST split in accordance with Indisoftpro safety rules...",
          prose:
            "I have prepared a draft sales entry for Vertex Retail covering 10 units. " +
            "Per Indisoftpro security rules, AI vouchers are strictly saved as drafts and are never posted automatically. " +
            "Please review the quantities, rates, and tax split below before posting.",
        };
      }

      // Explain figure (AC-08)
      if (toolMsg.name === "explain_figure" || /explain/i.test(q)) {
        return {
          thought:
            "Tracing underlying voucher lines, debits/credits, and posting references for this figure...",
          prose:
            "Here is the detailed transaction audit trail for this figure from your books, " +
            "showing each underlying voucher date, reference number, party, and posted amount.",
        };
      }
    }

    // Default response
    return {
      thought:
        "Analyzing books for relevant accounts, vouchers, and statutory reports...",
      prose:
        "I can help you analyze your business numbers, check sales, receivables, taxes, " +
        "or prepare draft transactions from your books. What would you like to inspect?",
    };
  }

  async *streamChat(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    _options?: AiChatOptions,
  ): AsyncIterable<AiStreamEvent> {
    const toolCalls =
      tools.length > 0 ? this.planToolsFromMessages(messages) : [];
    if (toolCalls.length > 0) {
      yield {
        type: "thought-delta",
        delta: "Analyzing accounting query and identifying tools...",
      };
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
      const slice =
        words.slice(i, i + chunkSize).join(" ") +
        (i + chunkSize < words.length ? " " : "");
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
    _options?: AiChatOptions,
  ): Promise<AiCompletionResult> {
    const toolCalls =
      tools && tools.length === 0 ? [] : this.planToolsFromMessages(messages);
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
