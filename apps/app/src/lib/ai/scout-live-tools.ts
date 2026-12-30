import { randomUUID } from "node:crypto";
import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import type { ReportScope } from "@coridawn/contracts";
import {
  createScoutVoiceCallTools,
  type AiUserRole,
} from "@coridawn/services/ai";
import type { VoiceScriptPreference } from "@coridawn/ai";
import { lookupBarcodeWaterfall } from "@/features/capture/barcode-lookup";

export interface ScoutLiveUiAction {
  type: "navigate" | "stage_draft" | "refresh" | "command";
  label: string;
  href?: string;
  payload: unknown;
}

const SPOKEN_DIGIT_WORDS: Record<string, string> = {
  zero: "0",
  oh: "0",
  o: "0",
  one: "1",
  two: "2",
  to: "2",
  too: "2",
  three: "3",
  four: "4",
  for: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  ate: "8",
  nine: "9",
};

/**
 * Normalizes spoken or typed barcodes (e.g. "eight nine zero one - double four")
 * into a clean numeric/SKU barcode string.
 */
export function normalizeSpokenBarcode(raw: string): string {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (!cleaned) return "";
  // If already looks like a clean alphanumeric SKU without spoken words, strip separators.
  if (!/[a-z]{3,}/.test(cleaned)) {
    return cleaned.replace(/[\s\-_.,]+/g, "").toUpperCase();
  }
  const tokens = cleaned.split(/[\s\-_,.;:]+/).filter(Boolean);
  let out = "";
  let repeat = 1;
  for (const tok of tokens) {
    if (tok === "double") {
      repeat = 2;
      continue;
    }
    if (tok === "triple") {
      repeat = 3;
      continue;
    }
    const digit = SPOKEN_DIGIT_WORDS[tok];
    if (digit !== undefined) {
      out += digit.repeat(repeat);
    } else if (/^[0-9]+$/.test(tok)) {
      out += tok.repeat(repeat);
    }
    repeat = 1;
  }
  return out || cleaned.replace(/[^0-9a-z]/gi, "").toUpperCase();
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
  web_accounting_lookup: {
    running: "Searching GST & accounting rules…",
    done: "Looked up tax rules",
  },
  lookup_barcode: {
    running: "Looking up barcode…",
    done: "Found barcode details",
  },
  open_and_stage_entity: {
    running: "Opening editor & filling draft…",
    done: "Opened draft in editor",
  },
  patch_active_form: {
    running: "Updating form fields…",
    done: "Updated form",
  },
  open_document_studio: {
    running: "Opening Document Studio…",
    done: "Opened Document Studio",
  },
  update_voice_settings: {
    running: "Updating voice settings…",
    done: "Updated voice settings",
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
    description:
      "Ledger statement and balance for a specific customer or supplier.",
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
          description:
            "Read-only PostgreSQL SELECT query against reporting.rpt_* views",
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
        defaultGstRate: {
          type: Type.STRING,
          enum: ["0", "5", "12", "18", "28"],
        },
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
  {
    name: "web_accounting_lookup",
    description:
      "Grounded web lookup strictly for Indian accounting, CBIC GST/HSN/SAC rates, TDS sections (194C/194J/194H/194I), MSME 43B(h), MCA rules, and public product/MRP/HSN specifications.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Specific GST, HSN, TDS, MCA, or product lookup query",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "lookup_barcode",
    description:
      "Look up a spoken-out-loud or scanned EAN-13 / UPC-A / SKU barcode across the company catalog and public product databases, returning name, brand, pack size, MRP, HSN, and GST suggestion.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        barcode: {
          type: Type.STRING,
          description: "Spoken digits or numeric barcode string",
        },
      },
      required: ["barcode"],
    },
  },
  {
    name: "open_and_stage_entity",
    description:
      "Open the REAL production editor (stock item, sales invoice, purchase bill, party, or document type) and pre-fill fields live beside Scout.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        entityType: {
          type: Type.STRING,
          enum: ["stock_item", "draft_invoice", "party", "document_type"],
        },
        fields: {
          type: Type.OBJECT,
          description: "Initial field values to fill in the real editor",
        },
      },
      required: ["entityType"],
    },
  },
  {
    name: "patch_active_form",
    description:
      "Live-update fields on the currently open production form without reloading the page (e.g. change selling price, HSN, alternate units, profit centre, notes).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        entityType: {
          type: Type.STRING,
          enum: ["stock_item", "draft_invoice", "party", "document_type"],
        },
        patch: {
          type: Type.OBJECT,
          description: "Map of field names to new values",
        },
      },
      required: ["entityType", "patch"],
    },
  },
  {
    name: "open_document_studio",
    description:
      "Open the Document Types Studio pre-populated with a draft custom voucher spec.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        prefix: { type: Type.STRING },
        category: { type: Type.STRING },
        description: { type: Type.STRING },
      },
      required: ["name"],
    },
  },
  {
    name: "update_voice_settings",
    description:
      "Update Scout's live voice settings immediately mid-call (e.g. when user says 'speak faster', 'slow down', 'switch to Clara voice', or 'turn on Shop Pro noise filter').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: {
          type: Type.STRING,
          enum: ["speechRate", "voiceId", "language", "noiseElimination"],
        },
        value: {
          type: Type.STRING,
          description:
            "Value (e.g. '1.3', '0.85', 'aarav', 'aria', 'clara', 'shop_pro')",
        },
      },
      required: ["key", "value"],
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

  // Handle realtime UI control, spoken barcode lookup, and grounded web accounting search directly.
  if (params.toolName === "update_voice_settings") {
    const key = String(params.args.key ?? "speechRate") as
      "speechRate" | "voiceId" | "language" | "noiseElimination";
    const rawVal = params.args.value;
    const value =
      key === "speechRate" ? Number(rawVal) || 1 : String(rawVal ?? "");
    return {
      ok: true,
      toolName: params.toolName,
      result: { updated: true, key, value },
      uiAction: {
        type: "command",
        label: key === "speechRate" ? `Speed ${value}×` : `Updated ${key}`,
        payload: { type: "set_voice_preference", key, value },
      },
    };
  }

  if (params.toolName === "patch_active_form") {
    const entityType = String(params.args.entityType ?? "stock_item");
    const patch =
      params.args.patch && typeof params.args.patch === "object"
        ? (params.args.patch as Record<string, unknown>)
        : {};
    const highlightFields = Object.keys(patch);
    return {
      ok: true,
      toolName: params.toolName,
      result: { patched: true, entityType, highlightFields },
      uiAction: {
        type: "command",
        label: `Updated ${highlightFields.length} field${highlightFields.length === 1 ? "" : "s"}`,
        payload: {
          type: "patch_form_fields",
          entityType,
          patch,
          highlightFields,
        },
      },
    };
  }

  if (params.toolName === "open_and_stage_entity") {
    const entityType = String(params.args.entityType ?? "stock_item");
    const fields =
      params.args.fields && typeof params.args.fields === "object"
        ? (params.args.fields as Record<string, unknown>)
        : {};
    const draftPayload = {
      kind: "staged_workspace_change" as const,
      stagedId: `sd_${Date.now().toString(36)}_${randomUUID().slice(0, 4)}`,
      entityType,
      label: String(fields.name ?? fields.title ?? entityType),
      summary: "Live AI draft",
      routeHint:
        entityType === "stock_item"
          ? "/items/new"
          : entityType === "draft_invoice"
            ? "/sales/invoices/new"
            : entityType === "party"
              ? "/sales/customers?new=1"
              : "/settings/document-types/new",
      status: "ready" as const,
      fields,
    };
    return {
      ok: true,
      toolName: params.toolName,
      result: draftPayload,
      uiAction: {
        type: "stage_draft",
        label: `Opened ${draftPayload.label}`,
        href: draftPayload.routeHint,
        payload: draftPayload,
      },
    };
  }

  if (params.toolName === "open_document_studio") {
    const draftSpec = {
      name: String(params.args.name ?? "Custom Voucher"),
      prefix: String(params.args.prefix ?? "DOC")
        .toUpperCase()
        .slice(0, 6),
      category: String(params.args.category ?? "accounting"),
      description: String(params.args.description ?? ""),
    };
    return {
      ok: true,
      toolName: params.toolName,
      result: { opened: true, draftSpec },
      uiAction: {
        type: "command",
        label: `Opened ${draftSpec.name} in Studio`,
        href: "/settings/document-types/new",
        payload: { type: "open_document_studio", draftSpec },
      },
    };
  }

  if (params.toolName === "lookup_barcode") {
    const rawBarcode = String(params.args.barcode ?? "");
    const barcode = normalizeSpokenBarcode(rawBarcode);
    if (!barcode) {
      throw new Error("Please speak or provide a valid barcode or SKU.");
    }
    const lookedUp = await Promise.race([
      lookupBarcodeWaterfall({
        code: barcode,
        companyId: params.scope.companyId,
        userId: params.scope.userId,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    const patchFields: Record<string, unknown> = { barcode };
    if (lookedUp && typeof lookedUp === "object") {
      const rec = lookedUp as unknown as Record<string, unknown>;
      if (typeof rec.title === "string") patchFields.name = rec.title;
      if (typeof rec.name === "string") patchFields.name = rec.name;
      if (typeof rec.suggestedHsn === "string") {
        patchFields.hsnSac = rec.suggestedHsn;
      }
      if (typeof rec.suggestedGstRate === "string") {
        patchFields.gstRate = rec.suggestedGstRate;
      }
      if (typeof rec.mrp === "string") patchFields.mrp = rec.mrp;
    }
    return {
      ok: true,
      toolName: params.toolName,
      result: {
        barcode,
        match: lookedUp ?? null,
      },
      uiAction: {
        type: "command",
        label: `Barcode ${barcode}`,
        payload: {
          type: "patch_form_fields",
          entityType: "stock_item",
          patch: patchFields,
          highlightFields: Object.keys(patchFields),
        },
      },
    };
  }

  if (params.toolName === "web_accounting_lookup") {
    const query = String(params.args.query ?? "").trim();
    if (!query) {
      throw new Error("Provide an accounting, GST, HSN, or TDS query.");
    }
    const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
    if (!apiKey) {
      return {
        ok: true,
        toolName: params.toolName,
        result: {
          answer:
            "Live web tax lookup isn't configured in this environment. Ask Scout to check your local HSN/SAC directory or books instead.",
          sources: [],
        },
        uiAction: null,
      };
    }
    const ai = new GoogleGenAI({ apiKey });
    const scopedPrompt = [
      "You are an Indian GST/accounting research helper for Coridawn.",
      "Answer strictly on Indian CBIC GST/HSN/SAC rates, TDS sections (194C/194J/194H/194I), MSME 43B(h), MCA rules, or public product MRP/HSN specs.",
      "Be concise (2-4 sentences). Never invent statutory rates; cite official source context.",
      `Query: ${query}`,
    ].join("\n");

    let lastErr: unknown = null;
    for (const model of ["gemini-3.8-flash", "gemini-2.5-flash"] as const) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: scopedPrompt,
          config: { tools: [{ googleSearch: {} }] },
        });
        const chunks =
          res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const sources = chunks
          .map((c) => ({
            title: c.web?.title ?? "",
            url: c.web?.uri ?? "",
          }))
          .filter((s) => Boolean(s.url))
          .slice(0, 4);
        return {
          ok: true,
          toolName: params.toolName,
          result: {
            answer: res.text?.trim() || "No grounded result returned.",
            sources,
          },
          uiAction: null,
        };
      } catch (err) {
        lastErr = err;
      }
    }
    return {
      ok: true,
      toolName: params.toolName,
      result: {
        answer:
          lastErr instanceof Error
            ? `Web lookup unavailable right now (${lastErr.message}).`
            : "Web lookup unavailable right now.",
        sources: [],
      },
      uiAction: null,
    };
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
