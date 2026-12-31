import { NextResponse } from "next/server";
import { generateText } from "ai";
import { z } from "zod";
import { acquireAiLane, buildFailoverChain } from "@coridawn/ai/server";
import { systemClock } from "@coridawn/contracts";
import {
  autoLayoutBlueprintGraph,
  compileAndVerifyBlueprint,
  DocumentTypeBlueprintSchema,
  synthesizeDefaultGraphForFields,
  type DocumentTypeBlueprint,
  type StudioFieldDef,
  type SuggestedLedger,
} from "@coridawn/kernel/document-type-compiler";
import {
  assertCustomDocumentTypesEntitled,
  EntitlementError,
  resolvePeriod,
} from "@coridawn/services";
import { listCostCentres } from "@coridawn/services/cpc";
import {
  listCustomDocumentTypes,
  slugifyDocumentCode,
  STUDIO_STARTER_BLUEPRINTS,
} from "@coridawn/services/custom-document-types";
import { createTransactionService } from "@coridawn/services/transactions";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const txService = createTransactionService();

const RequestSchema = z.object({
  prompt: z.string().trim().min(3).max(2000),
  mode: z.enum(["create", "refine"]).default("create"),
  currentBlueprint: DocumentTypeBlueprintSchema.optional(),
});

const AiOutputEnvelopeSchema = z.object({
  summary: z.string().max(400).optional(),
  blueprint: DocumentTypeBlueprintSchema,
});

interface TenantAccountBrief {
  id: string;
  name: string;
  groupName: string;
  nature: string;
  isParty: boolean;
}

function findMatchingLedger(
  accounts: TenantAccountBrief[],
  keywords: string[],
  natureHint?: string,
): TenantAccountBrief | null {
  const lowerKws = keywords.map((k) => k.toLowerCase());
  const exact = accounts.find((a) =>
    lowerKws.some((kw) => a.name.toLowerCase().includes(kw)),
  );
  if (exact) return exact;
  if (natureHint) {
    return (
      accounts.find(
        (a) => a.nature.toLowerCase() === natureHint.toLowerCase(),
      ) ?? null
    );
  }
  return null;
}

function sanitizeAndBindLedgers(
  blueprint: DocumentTypeBlueprint,
  accounts: TenantAccountBrief[],
  costCentres: Array<{ id: string; name: string }>,
): {
  blueprint: DocumentTypeBlueprint;
  suggestedNewLedgers: SuggestedLedger[];
} {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const cpcById = new Map(costCentres.map((c) => [c.id, c]));
  const suggested = new Map<string, SuggestedLedger>();

  for (const s of blueprint.suggestedNewLedgers ?? []) {
    suggested.set(s.name.toLowerCase(), s);
  }

  const sanitizedNodes = blueprint.nodes.map((node) => {
    if (node.type !== "debit_leg" && node.type !== "credit_leg") return node;
    const binding = node.data.accountBinding ?? { source: "fixed" as const };
    let accountId = binding.accountId ?? null;
    let accountNameHint = binding.accountNameHint ?? node.data.label;

    if (accountId && !accountById.has(accountId)) {
      // Never retain hallucinated UUIDs. Attempt name match; otherwise suggest creation.
      const matched = findMatchingLedger(accounts, [
        accountNameHint,
        node.data.label,
      ]);
      if (matched) {
        accountId = matched.id;
        accountNameHint = matched.name;
      } else {
        accountId = null;
        const nature =
          node.type === "debit_leg"
            ? node.data.label.toLowerCase().includes("gst") ||
              node.data.label.toLowerCase().includes("cash") ||
              node.data.label.toLowerCase().includes("bank")
              ? "asset"
              : "expense"
            : node.data.label.toLowerCase().includes("sales") ||
                node.data.label.toLowerCase().includes("income")
              ? "income"
              : "liability";
        if (accountNameHint && !suggested.has(accountNameHint.toLowerCase())) {
          suggested.set(accountNameHint.toLowerCase(), {
            name: accountNameHint,
            nature,
            reason: `Needed for posting leg "${node.data.label}"`,
          });
        }
      }
    } else if (!accountId && binding.source === "fixed" && accountNameHint) {
      const matched = findMatchingLedger(accounts, [accountNameHint]);
      if (matched) {
        accountId = matched.id;
        accountNameHint = matched.name;
      } else if (!suggested.has(accountNameHint.toLowerCase())) {
        suggested.set(accountNameHint.toLowerCase(), {
          name: accountNameHint,
          nature: node.type === "debit_leg" ? "expense" : "liability",
          reason: `Suggested ledger for "${node.data.label}"`,
        });
      }
    }

    const cpcId =
      binding.cpcId && cpcById.has(binding.cpcId) ? binding.cpcId : null;

    return {
      ...node,
      data: {
        ...node.data,
        accountBinding: {
          ...binding,
          accountId,
          accountNameHint,
          cpcId,
        },
      },
    };
  });

  const suggestedNewLedgers = Array.from(suggested.values());
  return {
    blueprint: {
      ...blueprint,
      nodes: autoLayoutBlueprintGraph(sanitizedNodes, blueprint.edges),
      suggestedNewLedgers,
    },
    suggestedNewLedgers,
  };
}

function extractThresholdFromPrompt(prompt: string): string | null {
  const m = prompt.match(
    /(?:above|over|greater than|>|exceeds?)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)/i,
  );
  if (!m?.[1]) return null;
  const clean = m[1].replaceAll(",", "");
  return /^\d+$/.test(clean) ? clean : null;
}

function buildDeterministicBlueprintFromPrompt(
  prompt: string,
  mode: "create" | "refine",
  current: DocumentTypeBlueprint | undefined,
  accounts: TenantAccountBrief[],
): { blueprint: DocumentTypeBlueprint; summary: string } {
  const lower = prompt.toLowerCase();
  const threshold = extractThresholdFromPrompt(prompt);
  const wantsGst = /\bgst\b|\bcgst\b|\bsgst\b|\bigst\b/i.test(prompt);
  const wantsTds = /\btds\b|194j|194c|194i|194h/i.test(prompt);
  const tdsSection = lower.includes("194c")
    ? "194C"
    : lower.includes("194i")
      ? "194I"
      : lower.includes("194h")
        ? "194H"
        : "194J";
  const tdsRate =
    tdsSection === "194C" ? "1" : tdsSection === "194H" ? "2" : "10";
  const wantsApproval =
    Boolean(threshold) || /approv|manager|checker|sign-?off/i.test(prompt);
  const wantsItems =
    /line item|items|sku|table|repeater|stock|material|challan/i.test(prompt);
  const wantsSignature = /signature|sign/i.test(prompt);
  const wantsRemarksOptional = /remarks? optional|optional remarks?/i.test(
    prompt,
  );

  if (mode === "refine" && current) {
    const fields: StudioFieldDef[] = current.fields.map((f) => {
      if (wantsRemarksOptional && f.key === "remarks") {
        return { ...f, required: false };
      }
      return { ...f };
    });
    const hasKey = (k: string) => fields.some((f) => f.key === k);
    const changes: string[] = [];

    if (wantsSignature && !hasKey("approver_signature")) {
      fields.push({
        id: `fld_sig_${fields.length + 1}`,
        key: "approver_signature",
        label: "Approver Name / Sign",
        type: "text",
        colSpan: 6,
        required: false,
        placeholder: "Authorized signatory",
        order: fields.length,
        audience: "both",
      });
      changes.push("added Approver Name / Sign field");
    }
    if (wantsRemarksOptional) {
      changes.push("made Remarks optional");
    }
    if (
      /attachment|receipt|upload|proof/i.test(prompt) &&
      !hasKey("supporting_doc")
    ) {
      fields.push({
        id: `fld_att_${fields.length + 1}`,
        key: "supporting_doc",
        label: "Supporting Receipt",
        type: "file_upload",
        colSpan: 6,
        required: false,
        order: fields.length,
        audience: "both",
      });
      changes.push("added Supporting Receipt upload");
    }
    if (
      /cost centre|cpc|department/i.test(prompt) &&
      !hasKey("cost_centre_id")
    ) {
      fields.push({
        id: `fld_cpc_${fields.length + 1}`,
        key: "cost_centre_id",
        label: "Cost Centre",
        type: "cost_centre",
        colSpan: 6,
        required: false,
        order: fields.length,
        audience: "ca_pro",
      });
      changes.push("added Cost Centre field");
    }
    if (wantsTds && !hasKey("tds_block")) {
      fields.push({
        id: `fld_tds_${fields.length + 1}`,
        key: "tds_block",
        label: `TDS ${tdsSection} Block`,
        type: "tds_block",
        colSpan: 6,
        required: false,
        order: fields.length,
        audience: "ca_pro",
      });
      changes.push(`wired TDS ${tdsSection} (${tdsRate}%) deduction leg`);
    }
    if (wantsGst && !hasKey("gst_block")) {
      fields.push({
        id: `fld_gst_${fields.length + 1}`,
        key: "gst_block",
        label: "GST Details",
        type: "gst_block",
        colSpan: 6,
        required: false,
        order: fields.length,
        audience: "ca_pro",
      });
      changes.push("wired GST split node");
    }

    const updatedNodes = [...current.nodes];
    const updatedEdges = [...current.edges];
    if (wantsTds || wantsGst) {
      const preset = wantsTds
        ? "purchase_gst_tds"
        : current.baseVoucherType === "sales"
          ? "sales_gst"
          : "purchase_gst_tds";
      const synth = synthesizeDefaultGraphForFields(fields, {
        preset,
        gstRatePercent: "18",
        tdsSection,
        tdsRatePercent: tdsRate,
      });
      updatedNodes.splice(0, updatedNodes.length, ...synth.nodes);
      updatedEdges.splice(0, updatedEdges.length, ...synth.edges);
    }
    if (wantsApproval) {
      const amtField =
        fields.find((f) => f.type === "currency")?.key ?? "amount";
      const thr = threshold ?? "10000";
      const existingCond = updatedNodes.find(
        (n) => n.type === "condition_gate",
      );
      if (!existingCond) {
        const srcNode = updatedNodes.find(
          (n) => n.type === "source_field" || n.type === "source_table",
        );
        updatedNodes.push(
          {
            id: "cond_ai_approval",
            type: "condition_gate",
            position: { x: 380, y: 400 },
            data: {
              label: `Amount > ₹${thr}`,
              conditionExpr: `${amtField} > ${thr}`,
            },
          },
          {
            id: "approval_ai_mgr",
            type: "approval_rule",
            position: { x: 740, y: 520 },
            data: {
              label: "Manager Approval",
              approverRole: "manager",
              requireAttachment: true,
              approvalMessage: `Manager approval required when amount exceeds ₹${thr}.`,
            },
          },
        );
        if (srcNode) {
          updatedEdges.push({
            id: "e_ai_cond",
            source: srcNode.id,
            target: "cond_ai_approval",
            sourceHandle:
              srcNode.type === "source_table" ? "taxable_sum" : "out",
            targetHandle: "in",
            dataType: "money",
          });
        }
        updatedEdges.push({
          id: "e_ai_appr",
          source: "cond_ai_approval",
          target: "approval_ai_mgr",
          sourceHandle: "true",
          targetHandle: "in",
          dataType: "boolean",
          label: "Yes",
        });
        changes.push(`added manager approval rule above ₹${thr}`);
      }
    }

    const badges = new Set(current.badges);
    if (wantsGst) badges.add("GST");
    if (wantsTds) badges.add("Multi-Leg GL");
    if (wantsApproval) badges.add("Approval");

    const nextBlueprint: DocumentTypeBlueprint = {
      ...current,
      fields: fields.map((f, idx) => ({ ...f, order: idx })),
      nodes: autoLayoutBlueprintGraph(updatedNodes, updatedEdges),
      edges: updatedEdges,
      badges: Array.from(badges),
    };
    return {
      blueprint: nextBlueprint,
      summary:
        changes.length > 0
          ? `Updated ${current.name}: ${changes.join(", ")}.`
          : `Refined ${current.name} layout and verified zero-sum balance.`,
    };
  }

  // Create mode: pick closest starter blueprint & tailor to prompt
  let base = STUDIO_STARTER_BLUEPRINTS[0]!.blueprint; // Petty Cash default
  if (/reimb|travel|staff|employee|claim/i.test(prompt)) {
    base = STUDIO_STARTER_BLUEPRINTS[1]!.blueprint;
  } else if (/material issue|department|consumable/i.test(prompt)) {
    base = STUDIO_STARTER_BLUEPRINTS[2]!.blueprint;
  } else if (/job.?work|challan|subcontract/i.test(prompt)) {
    base = STUDIO_STARTER_BLUEPRINTS[3]!.blueprint;
  } else if (
    wantsTds ||
    /contractor|consultant|professional|vendor bill/i.test(prompt)
  ) {
    const expAcc = findMatchingLedger(
      accounts,
      ["professional", "consult", "contract", "expense"],
      "expense",
    );
    const partyAcc = findMatchingLedger(
      accounts,
      ["creditor", "payable"],
      "liability",
    );
    const fields: StudioFieldDef[] = [
      {
        id: "ai_party",
        key: "party_id",
        label: "Vendor / Contractor",
        type: "party_picker",
        colSpan: 6,
        required: true,
        order: 0,
        audience: "both",
      },
      {
        id: "ai_date",
        key: "bill_date",
        label: "Bill Date",
        type: "date",
        colSpan: 3,
        required: true,
        order: 1,
        audience: "both",
      },
      {
        id: "ai_amt",
        key: "amount",
        label: "Taxable Amount (₹)",
        type: "currency",
        colSpan: 3,
        required: true,
        order: 2,
        audience: "both",
      },
      {
        id: "ai_gst",
        key: "gst_block",
        label: "GST Details",
        type: "gst_block",
        colSpan: 4,
        required: false,
        order: 3,
        audience: "ca_pro",
      },
      {
        id: "ai_tds",
        key: "tds_block",
        label: `TDS ${tdsSection}`,
        type: "tds_block",
        colSpan: 4,
        required: false,
        order: 4,
        audience: "ca_pro",
      },
      {
        id: "ai_cpc",
        key: "cost_centre_id",
        label: "Cost Centre",
        type: "cost_centre",
        colSpan: 4,
        required: false,
        order: 5,
        audience: "ca_pro",
      },
      {
        id: "ai_notes",
        key: "remarks",
        label: "Scope & Narration",
        type: "textarea",
        colSpan: 12,
        required: false,
        order: 6,
        audience: "both",
      },
    ];
    const graph = synthesizeDefaultGraphForFields(fields, {
      preset: "purchase_gst_tds",
      debitAccountId: expAcc?.id ?? null,
      debitLabel: expAcc?.name ?? "Professional & Technical Fees",
      creditAccountId: partyAcc?.id ?? null,
      creditLabel: partyAcc?.name ?? "Sundry Creditors",
      gstRatePercent: "18",
      tdsSection,
      tdsRatePercent: tdsRate,
    });
    const code = slugifyDocumentCode("contractor-service-bill");
    return {
      blueprint: {
        schemaVersion: 2,
        code,
        name: wantsTds
          ? `Service Bill (${tdsSection})`
          : "Contractor Service Bill",
        description: `Vendor service bill with GST split and TDS ${tdsSection} (${tdsRate}%) deduction.`,
        category: "purchases",
        baseVoucherType: "purchase",
        prefix: "SVB",
        iconName: "purchases",
        numbering: {
          format: "{PREFIX}/{FY}/{SEQ:4}",
          fyReset: true,
          padding: 4,
          startFrom: 1,
        },
        allowedRoles: ["owner", "admin", "accountant"],
        fields,
        nodes: graph.nodes,
        edges: graph.edges,
        sampleValues: {
          party_id: "Sharma Advisory LLP",
          bill_date: "2026-12-24",
          amount: "40000.00",
          remarks: `Services subject to TDS ${tdsSection}`,
        },
        postingSignature: `Dr: Expense / Input GST → Cr: Vendor / TDS ${tdsSection}`,
        badges: ["GST", "Multi-Leg GL", "CA Pro"],
        suggestedNewLedgers: [],
      },
      summary: `Created Service Bill (${tdsSection}) with 7 fields, 18% GST split, TDS ${tdsSection} (${tdsRate}%) deduction, and balanced multi-leg posting.`,
    };
  }

  const cashAcc = findMatchingLedger(accounts, ["petty cash", "cash"], "asset");
  const expAcc = findMatchingLedger(
    accounts,
    ["conveyance", "office", "expense"],
    "expense",
  );
  const fields = base.fields.map((f) => ({ ...f }));
  if (wantsItems && !fields.some((f) => f.type === "item_table")) {
    fields.push({
      id: "ai_items",
      key: "items",
      label: "Line Items",
      type: "item_table",
      colSpan: 12,
      required: true,
      order: fields.length,
      audience: "both",
      columns: [
        {
          key: "item_name",
          label: "Item",
          type: "item_picker",
          width: "lg",
          required: true,
        },
        {
          key: "qty",
          label: "Qty",
          type: "qty",
          width: "sm",
          defaultValue: "1",
        },
        {
          key: "rate",
          label: "Rate (₹)",
          type: "currency",
          width: "sm",
          defaultValue: "0.00",
        },
        {
          key: "amount",
          label: "Amount (₹)",
          type: "computed",
          width: "md",
          formula: "qty * rate",
        },
      ],
    });
  }
  const graph = synthesizeDefaultGraphForFields(fields, {
    preset: wantsApproval ? "approval_threshold" : "expense_cash",
    debitAccountId: expAcc?.id ?? null,
    debitLabel: expAcc?.name ?? "Office & Conveyance Expenses",
    creditAccountId: cashAcc?.id ?? null,
    creditLabel: cashAcc?.name ?? "Petty Cash",
    approvalThreshold: threshold ?? "2000",
  });
  const title = prompt.length <= 42 ? prompt : base.name;
  const code = slugifyDocumentCode(title) || base.code;
  return {
    blueprint: {
      ...base,
      code: code.length >= 3 ? code : base.code,
      name: base.name,
      fields: fields.map((f, i) => ({ ...f, order: i })),
      nodes: graph.nodes,
      edges: graph.edges,
    },
    summary: `Created ${base.name} with ${fields.length} fields, ${wantsApproval ? `manager approval above ₹${threshold ?? "2000"}, ` : ""}and balanced Dr/Cr posting.`,
  };
}

function parseJsonFromLlm(raw: string): unknown | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? trimmed.match(/\{[\s\S]*\}/)?.[0] ?? "";
  if (!candidate) return null;
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }
  const tenant = resolved.tenant;
  if (tenant.role === "viewer" || tenant.role === "ca_auditor") {
    return NextResponse.json(
      { error: "Write access is required to use the AI Document Architect." },
      { status: 403 },
    );
  }

  try {
    await assertCustomDocumentTypesEntitled(tenant.companyId);
  } catch (err) {
    if (err instanceof EntitlementError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          upgradeUrl: "/billing/plans",
        },
        { status: 403 },
      );
    }
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const rawBody = await req.json().catch(() => null);
  const parsedReq = RequestSchema.safeParse(rawBody);
  if (!parsedReq.success) {
    return NextResponse.json(
      {
        error:
          "Invalid request payload. Provide a clear prompt (3-2000 chars).",
      },
      { status: 400 },
    );
  }

  const lease = acquireAiLane(tenant.companyId, "interactive");
  if (!lease.acquired) {
    return NextResponse.json(
      { error: "Too many concurrent AI requests. Please retry in a moment." },
      { status: 429 },
    );
  }

  try {
    // Stage 1: Tenant Context Hydration (names/IDs only, zero customer PII)
    const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));
    const [accountsRaw, costCentresRaw, existingDocs] = await Promise.all([
      txService.listAccounts(scope).catch(() => []),
      listCostCentres(scope).catch(() => []),
      listCustomDocumentTypes(scope).catch(() => []),
    ]);

    const accounts: TenantAccountBrief[] = accountsRaw
      .slice(0, 80)
      .map((a) => ({
        id: a.id,
        name: a.name,
        groupName: a.groupName ?? a.nature ?? "",
        nature: a.nature ?? "expense",
        isParty: Boolean(a.isParty),
      }));
    const costCentres = costCentresRaw.slice(0, 30).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const existingPrefixes = existingDocs.map((d) => d.prefix);

    const { prompt, mode, currentBlueprint } = parsedReq.data;
    const tier = mode === "create" ? "smart" : "lite";

    let synthesized: {
      blueprint: DocumentTypeBlueprint;
      summary: string;
    } | null = null;
    let modelUsed = "deterministic-architect";
    let repaired = false;

    // Stage 2: Structured Graph Synthesis via @coridawn/ai
    const chain = await buildFailoverChain(tier, {
      workload: mode === "create" ? "report" : "autofill",
    }).catch(() => []);

    const systemPrompt = [
      "You are the Coridawn Document Studio Architect for Indian accounting, GST, TDS, and ERP documents.",
      'Output ONLY a single JSON object matching: { "summary": "plain English 1 sentence", "blueprint": DocumentTypeBlueprint }.',
      "Strict rules:",
      "- Use ONLY valid UUIDs from the provided Tenant Chart of Accounts list. If no matching ledger exists, set accountId to null, set accountNameHint, and list it in suggestedNewLedgers.",
      "- Allowed field types: text, textarea, number, currency, date, select, checkbox, party_picker, account_picker, item_table, gst_block, tds_block, cost_centre, file_upload, computed, divider.",
      "- Allowed colSpan values: 3, 4, 6, 8, 12. Total width per visual row should fit cleanly in 12 columns.",
      "- Allowed node types: source_field, source_table, formula, gst_split, tds_calc, condition_gate, debit_leg, credit_leg, inventory_move, approval_rule.",
      "- Never create cycles in edges. Every debit/credit posting graph MUST balance SUM(debit_leg) == SUM(credit_leg) to exact paise using Decimal.js-compatible expressions.",
      "- Provide realistic Indian sampleValues (non-PII synthetic names) so live dry-run passes.",
      "- Do NOT invent statutory tax dates; keep TDS/GST rates configurable.",
    ].join("\n");

    const contextPayload = JSON.stringify({
      mode,
      userRequest: prompt,
      companyGstStateCode: tenant.stateCode,
      existingPrefixes,
      accounts: accounts.slice(0, 45),
      costCentres: costCentres.slice(0, 15),
      currentBlueprint: mode === "refine" ? currentBlueprint : undefined,
    });

    let activeTarget = chain[0] ?? null;
    for (const target of chain) {
      try {
        const res = await generateText({
          model: target.model,
          system: systemPrompt,
          prompt: contextPayload,
          maxOutputTokens: Math.min(target.maxOutputTokens, 8192),
          ...(target.omitSamplingOverrides ? {} : { temperature: 0.1 }),
          providerOptions: target.providerOptions as never,
          abortSignal: AbortSignal.timeout(25_000),
        });
        const rawJson = parseJsonFromLlm(res.text);
        const envParsed = AiOutputEnvelopeSchema.safeParse(rawJson);
        if (envParsed.success) {
          synthesized = {
            blueprint: envParsed.data.blueprint,
            summary:
              envParsed.data.summary ??
              `Generated ${envParsed.data.blueprint.name} with ${envParsed.data.blueprint.fields.length} fields.`,
          };
          modelUsed = `${target.providerLabel}:${target.modelId}`;
          activeTarget = target;
          break;
        }
      } catch {
        // Fall through to next provider in failover chain
      }
    }

    // Deterministic fallback when no LLM credentials or failover exhausted
    if (!synthesized) {
      synthesized = buildDeterministicBlueprintFromPrompt(
        prompt,
        mode,
        currentBlueprint,
        accounts,
      );
    }

    // Stage 3: Ledger Sanitization, Auto-Layout & Deterministic Dry-Run Verification
    let bound = sanitizeAndBindLedgers(
      synthesized.blueprint,
      accounts,
      costCentres,
    );
    let verification = compileAndVerifyBlueprint(bound.blueprint, {
      sampleValues: bound.blueprint.sampleValues,
      companyStateCode: tenant.stateCode ?? undefined,
      verifyAllBranches: true,
    });

    // At most 1 bounded repair pass if verification fails
    if (
      !verification.ok &&
      activeTarget &&
      modelUsed !== "deterministic-architect"
    ) {
      try {
        const repairRes = await generateText({
          model: activeTarget.model,
          system: systemPrompt,
          prompt: JSON.stringify({
            instruction:
              "Fix ALL compiler errors listed below so the blueprint is strictly acyclic and SUM(Dr) == SUM(Cr).",
            compilerErrors: verification.errors,
            blueprint: bound.blueprint,
          }),
          maxOutputTokens: Math.min(activeTarget.maxOutputTokens, 8192),
          ...(activeTarget.omitSamplingOverrides ? {} : { temperature: 0 }),
          providerOptions: activeTarget.providerOptions as never,
          abortSignal: AbortSignal.timeout(20_000),
        });
        const repairJson = parseJsonFromLlm(repairRes.text);
        const repairParsed = AiOutputEnvelopeSchema.safeParse(repairJson);
        if (repairParsed.success) {
          bound = sanitizeAndBindLedgers(
            repairParsed.data.blueprint,
            accounts,
            costCentres,
          );
          verification = compileAndVerifyBlueprint(bound.blueprint, {
            sampleValues: bound.blueprint.sampleValues,
            companyStateCode: tenant.stateCode ?? undefined,
            verifyAllBranches: true,
          });
          repaired = true;
        }
      } catch {
        // Fall back to deterministic graph repair below
      }
    }

    // Final deterministic safety net: guarantee API never returns an unbalanced or cyclic graph
    if (!verification.ok) {
      const safeGraph = synthesizeDefaultGraphForFields(
        bound.blueprint.fields,
        {
          preset: "expense_cash",
        },
      );
      bound = sanitizeAndBindLedgers(
        {
          ...bound.blueprint,
          nodes: safeGraph.nodes,
          edges: safeGraph.edges,
        },
        accounts,
        costCentres,
      );
      verification = compileAndVerifyBlueprint(bound.blueprint, {
        sampleValues: bound.blueprint.sampleValues,
        companyStateCode: tenant.stateCode ?? undefined,
        verifyAllBranches: true,
      });
      repaired = true;
    }

    return NextResponse.json({
      blueprint: bound.blueprint,
      summary: synthesized.summary,
      verification,
      suggestedNewLedgers: bound.suggestedNewLedgers,
      modelUsed,
      repaired,
    });
  } finally {
    lease.release();
  }
}
