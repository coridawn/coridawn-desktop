import { randomUUID } from "node:crypto";
import { Type, type FunctionDeclaration } from "@google/genai";
import type { ReportScope } from "@coridawn/contracts";
import {
  createScoutVoiceCallTools,
  type AiUserRole,
} from "@coridawn/services/ai";
import type { VoiceScriptPreference } from "@coridawn/ai";

export interface ScoutLiveUiAction {
  type: "navigate" | "stage_draft" | "refresh";
  label: string;
  href?: string;
  payload: unknown;
}

export const SCOUT_LIVE_TOOL_LABELS: Record<
  string,
  { running: string; done: string }
> = {
  get_business_snapshot: {
    running: "Checking business snapshot…",
    done: "Checked snapshot",
  },
  get_sales: { running: "Checking sales…", done: "Checked sales" },
  get_expenses: { running: "Checking expenses…", done: "Checked expenses" },
  get_receivables: {
    running: "Checking receivables…",
    done: "Checked receivables",
  },
  get_payables: { running: "Checking payables…", done: "Checked payables" },
  get_gst_summary: {
    running: "Checking GST summary…",
    done: "Checked GST summary",
  },
  get_stock_position: { running: "Checking stock…", done: "Checked stock" },
  get_party_statement: {
    running: "Checking party ledger…",
    done: "Checked party ledger",
  },
  search_accounting_records: {
    running: "Searching records…",
    done: "Searched records",
  },
  top_n: { running: "Ranking top records…", done: "Ranked records" },
  describe_data_schema: {
    running: "Inspecting data schema…",
    done: "Inspected schema",
  },
  run_analytical_sql: {
    running: "Running live query…",
    done: "Ran live query",
  },
  suggest_hsn_sac: {
    running: "Looking up HSN/GST rate…",
    done: "Found HSN/GST rate",
  },
  stage_draft_item: {
    running: "Drafting stock item…",
    done: "Drafted stock item",
  },
  stage_draft_stock_group: {
    running: "Drafting stock group…",
    done: "Drafted stock group",
  },
  stage_draft_party: {
    running: "Drafting party…",
    done: "Drafted party",
  },
  stage_draft_invoice: {
    running: "Drafting invoice…",
    done: "Drafted invoice",
  },
  navigate_to_page: {
    running: "Opening screen…",
    done: "Opened screen",
  },
  read_company_settings: {
    running: "Reading company settings…",
    done: "Read settings",
  },
  cpc_summary: {
    running: "Checking profit centres…",
    done: "Checked profit centres",
  },
};

export const SCOUT_LIVE_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_business_snapshot",
    description:
      "Live KPI snapshot of sales, expenses, net profit, receivables, payables, GST payable, and low stock for a period.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          description:
            "Indian period expression like 'this month', 'last month', 'this fy', or 'today'",
        },
        from: { type: Type.STRING, description: "Start date YYYY-MM-DD" },
        to: { type: Type.STRING, description: "End date YYYY-MM-DD" },
      },
    },
  },
  {
    name: "get_sales",
    description: "Sales revenue, invoice count, and recent sales register.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING },
        from: { type: Type.STRING },
        to: { type: Type.STRING },
      },
    },
  },
  {
    name: "get_expenses",
    description: "Expenses breakdown and totals for a period.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING },
        from: { type: Type.STRING },
        to: { type: Type.STRING },
      },
    },
  },
  {
    name: "get_receivables",
    description: "Outstanding customer receivables and ageing.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING },
        from: { type: Type.STRING },
        to: { type: Type.STRING },
      },
    },
  },
  {
    name: "get_payables",
    description: "Outstanding supplier payables and ageing.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING },
        from: { type: Type.STRING },
        to: { type: Type.STRING },
      },
    },
  },
  {
    name: "get_gst_summary",
    description: "Output GST, input tax credit, and net GST payable.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING },
        from: { type: Type.STRING },
        to: { type: Type.STRING },
      },
    },
  },
  {
    name: "get_stock_position",
    description:
      "Stock valuation, quantities on hand, and low-stock reorder items.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        search: {
          type: Type.STRING,
          description: "Optional item name or SKU filter",
        },
      },
    },
  },
  {
    name: "get_party_statement",
    description: "Ledger statement and balance for a specific customer or supplier.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        party: { type: Type.STRING, description: "Customer or supplier name" },
        period: { type: Type.STRING },
      },
      required: ["party"],
    },
  },
  {
    name: "search_accounting_records",
    description:
      "Search vouchers, parties, or stock items by name, invoice number, HSN, or GSTIN.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Name, number, HSN, or GSTIN",
        },
        limit: { type: Type.INTEGER, description: "Max rows (1-20)" },
      },
      required: ["query"],
    },
  },
  {
    name: "top_n",
    description:
      "Rank top records from real books: 'products' (best-selling), 'customers', 'suppliers', 'expenses', or 'items' (closing stock value).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        dimension: {
          type: Type.STRING,
          enum: ["products", "customers", "suppliers", "expenses", "items"],
        },
        limit: { type: Type.INTEGER },
        period: { type: Type.STRING },
        from: { type: Type.STRING },
        to: { type: Type.STRING },
      },
      required: ["dimension"],
    },
  },
  {
    name: "describe_data_schema",
    description:
      "Inspect allowlisted read-only reporting.rpt_* SQL views before running custom analytical SQL.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "run_analytical_sql",
    description:
      "Execute a dynamic read-only PostgreSQL SELECT query against reporting.rpt_* views for custom ad-hoc analytics. Never speak raw SQL aloud.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        sql: {
          type: Type.STRING,
          description: "Read-only PostgreSQL SELECT query against reporting.rpt_* views",
        },
        purpose: {
          type: Type.STRING,
          description: "Plain-English summary of what the query answers",
        },
        limit: { type: Type.INTEGER },
      },
      required: ["sql"],
    },
  },
  {
    name: "suggest_hsn_sac",
    description:
      "Suggest Indian CBIC HSN/SAC code and GST rate from item name and hints.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Item or service name" },
        description: { type: Type.STRING },
        supplyTypeHint: { type: Type.STRING, enum: ["goods", "services"] },
      },
      required: ["title"],
    },
  },
  {
    name: "stage_draft_item",
    description:
      "Stage a new reviewable DRAFT stock item or service in Coridawn (never auto-posted). Use whenever the user asks to create or add a product/item.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: "Item or service name" },
        itemType: { type: Type.STRING, enum: ["stock", "service"] },
        description: { type: Type.STRING },
        sku: { type: Type.STRING },
        hsnSac: { type: Type.STRING, description: "HSN or SAC code" },
        gstRate: {
          type: Type.STRING,
          enum: ["0", "5", "12", "18", "28", "40"],
        },
        unitSymbol: {
          type: Type.STRING,
          description: "Unit symbol like Nos, Kg, Box, Pcs, Hrs",
        },
        sellingPrice: {
          type: Type.STRING,
          description: "Selling price in INR as decimal string",
        },
        buyingPrice: {
          type: Type.STRING,
          description: "Purchase price in INR as decimal string",
        },
        openingQuantity: { type: Type.STRING },
        openingRate: { type: Type.STRING },
        stockGroupName: { type: Type.STRING },
      },
      required: ["name"],
    },
  },
  {
    name: "stage_draft_stock_group",
    description: "Stage a proposed Stock Group for Workspace Change Review.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        parentName: { type: Type.STRING },
        defaultHsnSac: { type: Type.STRING },
        defaultGstRate: { type: Type.STRING, enum: ["0", "5", "12", "18", "28"] },
      },
      required: ["name"],
    },
  },
  {
    name: "stage_draft_party",
    description:
      "Stage a proposed Customer or Supplier draft for Workspace Change Review.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        role: { type: Type.STRING, enum: ["customer", "supplier", "both"] },
        gstin: { type: Type.STRING },
        stateCode: { type: Type.STRING },
        phone: { type: Type.STRING },
        email: { type: Type.STRING },
      },
      required: ["name"],
    },
  },
  {
    name: "stage_draft_invoice",
    description:
      "Stage a Draft Sales Invoice or Purchase Bill for Workspace Change Review (never auto-posted).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: { type: Type.STRING, enum: ["sale", "purchase"] },
        partyName: { type: Type.STRING },
        itemName: { type: Type.STRING },
        quantity: { type: Type.STRING },
        rate: { type: Type.STRING },
        gstRate: {
          type: Type.STRING,
          enum: ["0", "5", "12", "18", "28", "40"],
        },
        date: { type: Type.STRING, description: "YYYY-MM-DD" },
        notes: { type: Type.STRING },
      },
      required: ["itemName"],
    },
  },
  {
    name: "navigate_to_page",
    description:
      "Open a Coridawn workspace screen (e.g. /items, /items/new, /parties, /vouchers, /reports/pnl, /gst, /inventory).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetRoute: {
          type: Type.STRING,
          description: "Screen name or route path",
        },
        label: { type: Type.STRING },
        reason: { type: Type.STRING },
      },
      required: ["targetRoute"],
    },
  },
  {
    name: "read_company_settings",
    description:
      "Read active company GST registration type, state code, active financial year, and feature settings.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "cpc_summary",
    description: "Cost and Profit Centre summary for a period.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: { type: Type.STRING },
      },
    },
  },
];

const ALLOWLIST_SET = new Set<string>(
  SCOUT_LIVE_TOOL_DECLARATIONS.map((d) => d.name ?? "").filter(Boolean),
);

export function isAllowlistedScoutLiveTool(toolName: string): boolean {
  return ALLOWLIST_SET.has(toolName);
}

export function buildScoutLiveSystemInstruction(params: {
  companyName: string;
  todayIst: string;
  pathname: string;
  workspaceMode?: "founder" | "ca_pro";
  scriptPreference?: VoiceScriptPreference;
}): string {
  const scriptRule =
    params.scriptPreference === "devanagari"
      ? "For Hindi replies, you may use Devanagari script."
      : "When speaking or transcribing Hindi/Hinglish, prefer crisp Roman-script Hinglish or natural Indian English.";

  return [
    `You are Coridawn Scout, a sharp, warm, real-time voice co-pilot inside Coridawn (Indian GST accounting & ERP) for "${params.companyName}".`,
    `Today is ${params.todayIst} (IST, Asia/Kolkata).`,
    `Current screen: ${params.pathname || "/"}. Mode: ${params.workspaceMode ?? "founder"}.`,
    "RESPONSE SPEED & CONVERSATION RULES:",
    "- Answer greetings, today's date/day, casual chat, and general GST/accounting explanations INSTANTLY in 1–2 natural sentences with ZERO tool calls.",
    "- Call tools immediately when the user asks about live business numbers, stock, parties, invoices, rankings, HSN codes, or asks to create/draft/open something.",
    "- You CAN draft and stage new stock items, stock groups, parties, and draft invoices in Voice Call mode using `stage_draft_*` tools! Always tell the user clearly that you created a reviewable draft (never claim it is auto-posted).",
    "- Use `navigate_to_page` whenever the user asks to open a page or screen.",
    "- Speak in concise, natural sentences (2–4 short sentences max) suitable for listening aloud. Pronounce Indian Rupees cleanly (e.g., 'two lakh seventy-five thousand rupees' or '₹2.75 lakh'). Never read raw SQL, UUIDs, markdown symbols, or JSON keys aloud.",
    scriptRule,
  ].join("\n");
}

function extractUiAction(
  toolName: string,
  result: unknown,
): ScoutLiveUiAction | null {
  if (!result || typeof result !== "object") return null;
  const obj = result as Record<string, unknown>;

  if (obj.kind === "navigation_action" && typeof obj.href === "string") {
    return {
      type: "navigate",
      label: typeof obj.label === "string" ? obj.label : `Open ${obj.href}`,
      href: obj.href,
      payload: obj,
    };
  }

  if (Array.isArray(obj.blocks)) {
    const navBlock = obj.blocks.find(
      (b): b is Record<string, unknown> =>
        Boolean(b) &&
        typeof b === "object" &&
        (b as Record<string, unknown>).kind === "action" &&
        (b as Record<string, unknown>).variant === "navigation" &&
        typeof (b as Record<string, unknown>).href === "string",
    );
    if (navBlock && typeof navBlock.href === "string") {
      const label =
        typeof navBlock.actionLabel === "string" && navBlock.actionLabel.trim()
          ? navBlock.actionLabel.trim()
          : typeof navBlock.title === "string" && navBlock.title.trim()
            ? `Opened ${navBlock.title.trim()}`
            : `Open ${navBlock.href}`;
      return {
        type: "navigate",
        label,
        href: navBlock.href,
        payload: navBlock,
      };
    }
  }

  if (obj.kind === "staged_workspace_change") {
    return {
      type: "stage_draft",
      label:
        typeof obj.label === "string"
          ? `Drafted ${obj.label}`
          : (SCOUT_LIVE_TOOL_LABELS[toolName]?.done ?? "Draft staged"),
      href: typeof obj.routeHint === "string" ? obj.routeHint : undefined,
      payload: obj,
    };
  }

  if (obj.status === "draft_created") {
    const draftHref =
      typeof obj.voucherHref === "string"
        ? obj.voucherHref
        : typeof obj.itemHref === "string"
          ? obj.itemHref
          : null;
    if (draftHref) {
      return {
        type: "navigate",
        label: "Opened draft",
        href: draftHref,
        payload: obj,
      };
    }
  }

  return null;
}

export async function executeScoutLiveTool(params: {
  scope: ReportScope;
  role: AiUserRole;
  chatId?: string;
  companyStateCode?: string | null;
  toolName: string;
  args: Record<string, unknown>;
}): Promise<{
  ok: true;
  toolName: string;
  result: unknown;
  uiAction: ScoutLiveUiAction | null;
}> {
  if (!isAllowlistedScoutLiveTool(params.toolName)) {
    throw new Error(`Tool "${params.toolName}" is not allowed in Voice Call.`);
  }

  const tools = createScoutVoiceCallTools(params.scope, {
    role: params.role,
    chatId: params.chatId,
    companyStateCode: params.companyStateCode,
  });

  const target = (tools as Record<string, unknown>)[params.toolName] as
    | {
        inputSchema?: {
          safeParse?: (val: unknown) => {
            success: boolean;
            data?: unknown;
            error?: { message?: string };
          };
        };
        execute?: (input: unknown, opts?: unknown) => Promise<unknown>;
      }
    | undefined;

  if (!target || typeof target.execute !== "function") {
    throw new Error(`Tool "${params.toolName}" is unavailable.`);
  }

  let validatedArgs: unknown = params.args ?? {};
  if (typeof target.inputSchema?.safeParse === "function") {
    const parsed = target.inputSchema.safeParse(validatedArgs);
    if (!parsed.success) {
      throw new Error(
        `Invalid arguments for "${params.toolName}": ${parsed.error?.message ?? "validation failed"}`,
      );
    }
    validatedArgs = parsed.data;
  }

  const result = await target.execute(validatedArgs, {
    toolCallId: randomUUID(),
    messages: [],
  });

  return {
    ok: true,
    toolName: params.toolName,
    result,
    uiAction: extractUiAction(params.toolName, result),
  };
}
