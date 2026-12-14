import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertAllowedModel,
  getScoutModelConfig,
  getMaxOutputTokensForWorkload,
  isGeminiHydrogenModel,
  normalizeGenaiThinkingLevel,
  sanitizeApiKey,
  sanitizeHttpHeaderValue,
} from "@coridawn/ai/server";
import { getLearnedQuickFixOverrides } from "@coridawn/services/ai";
import {
  autofillFormDeterministic,
  filterEmptyAndUnlockedFields,
  formAutofillRequestSchema,
  missingMasterCandidateSchema,
  type FormAutofillResponse,
} from "@/lib/ai/form-autofill-engine";
import { cleanItemDescription } from "@/lib/stock/item-display";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const llmPatchSchema = z.object({
  fields: z
    .record(
      z.string(),
      z.union([z.string(), z.number(), z.boolean(), z.null()]),
    )
    .optional(),
  missingMasters: z.array(missingMasterCandidateSchema).optional(),
  confidence: z.number().min(0).max(1).optional(),
  reasoning: z.string().optional(),
});

async function tryFastLlmAutofill(
  req: z.infer<typeof formAutofillRequestSchema>,
  tier0: FormAutofillResponse,
): Promise<FormAutofillResponse | null> {
  const cfg = getScoutModelConfig();
  const nvidiaKeyRes = sanitizeApiKey(
    process.env.NVIDIA_API_KEY,
    "NVIDIA_API_KEY",
  );
  const geminiKeyRes = sanitizeApiKey(
    process.env.GEMINI_API_KEY,
    "GEMINI_API_KEY",
  );
  const nvidiaKey = nvidiaKeyRes.value ?? "";
  const geminiKey = geminiKeyRes.value ?? "";
  if (!nvidiaKey && !geminiKey) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);

  try {
    const prompt = [
      `Form type: ${req.formType} (Indian GST & accounting app).`,
      `Current field values (empty string/null = empty): ${JSON.stringify(req.values)}`,
      `Tier-0 already proposed: ${JSON.stringify(tier0.fields)}`,
      req.context?.availableUnits?.length
        ? `Available units: ${req.context.availableUnits
            .slice(0, 20)
            .map((u) => `${u.id}:${u.name}(${u.uqc ?? u.symbol ?? ""})`)
            .join(", ")}`
        : "",
      req.context?.availableStockGroups?.length
        ? `Available stock groups: ${req.context.availableStockGroups
            .slice(0, 25)
            .map((g) => `${g.id}:${g.name}`)
            .join(", ")}`
        : "",
      req.context?.availableAccountGroups?.length
        ? `Available account groups: ${req.context.availableAccountGroups
            .slice(0, 30)
            .map((g) => `${g.id}:${g.name}(${g.nature})`)
            .join(", ")}`
        : "",
      `Return ONLY compact JSON {"fields": {...}, "reasoning": "..."} for EMPTY fields only. Never invent GST rates without CBIC basis; use IDs from the lists above when matching existing masters. Never include internal reasoning or "HSN basis:" text inside fields.description.`,
    ]
      .filter(Boolean)
      .join("\n");

    let rawText = "";
    if (geminiKey) {
      const model = assertAllowedModel(
        cfg.liteModel || cfg.fastModel || "gemini-3.5-flash-lite",
      );
      const isHydrogen = isGeminiHydrogenModel(model);
      const thinkingConfig = {
        thinkingLevel: normalizeGenaiThinkingLevel(model, "MINIMAL"),
      };
      const generationConfig = isHydrogen
        ? {
            maxOutputTokens: getMaxOutputTokensForWorkload("autofill"),
            responseMimeType: "application/json",
            thinkingConfig,
          }
        : {
            temperature: 0,
            maxOutputTokens: getMaxOutputTokensForWorkload("autofill"),
            responseMimeType: "application/json",
            thinkingConfig,
          };
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig,
          }),
        },
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    } else if (nvidiaKey) {
      const model =
        (process.env.NVIDIA_NIM_FAST_MODEL ?? "").trim() ||
        "openai/gpt-oss-20b";
      const res = await fetch(
        "https://integrate.api.nvidia.com/v1/chat/completions",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: sanitizeHttpHeaderValue(`Bearer ${nvidiaKey}`),
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: 280,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  "You autofill empty fields on Indian accounting & GST forms strictly as JSON.",
              },
              { role: "user", content: prompt },
            ],
          }),
        },
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content ?? "";
    }

    if (!rawText) return null;
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsedLlm = llmPatchSchema.safeParse(JSON.parse(jsonMatch[0]));
    if (!parsedLlm.success) return null;

    const mergedRaw = {
      ...(parsedLlm.data.fields ?? {}),
      // Tier-0 deterministic GST/HSN/PAN/TDS rules win on statutory keys
      ...tier0.fields,
    };
    const safeFields = filterEmptyAndUnlockedFields(
      mergedRaw,
      req.values,
      new Set(req.manuallyEdited ?? []),
    );
    if (typeof safeFields.description === "string") {
      const cleaned = cleanItemDescription(safeFields.description);
      if (cleaned) safeFields.description = cleaned;
      else delete safeFields.description;
    }
    return {
      fields: safeFields,
      missingMasters:
        tier0.missingMasters.length > 0
          ? tier0.missingMasters
          : (parsedLlm.data.missingMasters ?? []),
      tierUsed: "tier1_fast",
      confidence: Math.max(tier0.confidence, parsedLlm.data.confidence ?? 0.72),
      reasoning: parsedLlm.data.reasoning || tier0.reasoning,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = formAutofillRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid autofill payload." },
      { status: 400 },
    );
  }

  const tier0 = autofillFormDeterministic(parsed.data);

  // Inject high-confidence learned user/company patterns for empty unlocked fields
  if (gate.ok) {
    const entityType =
      parsed.data.formType === "item"
        ? "item"
        : parsed.data.formType === "party"
          ? "party"
          : null;
    if (entityType) {
      const learned = await getLearnedQuickFixOverrides(
        gate.scope,
        entityType,
        parsed.data.values,
      ).catch(() => []);
      if (learned && learned.length > 0) {
        const learnedFields: Record<string, string | number | boolean | null> =
          {};
        for (const l of learned) {
          if (typeof l.value === "string" || typeof l.value === "number") {
            learnedFields[l.field] = l.value;
          }
        }
        const safeLearned = filterEmptyAndUnlockedFields(
          learnedFields,
          parsed.data.values,
          new Set(parsed.data.manuallyEdited ?? []),
        );
        if (Object.keys(safeLearned).length > 0) {
          tier0.fields = { ...tier0.fields, ...safeLearned };
          tier0.confidence = Math.max(
            tier0.confidence,
            learned[0]?.confidence ?? 0.7,
          );
          tier0.reasoning = [
            tier0.reasoning,
            "Personalized from your learned choices",
          ]
            .filter(Boolean)
            .join("; ");
        }
      }
    }
  }

  // Only escalate to Tier 1 fast LLM if Tier 0 left key fields unresolved
  const needsTier1 =
    Object.keys(tier0.fields).length === 0 ||
    (parsed.data.formType === "item" && !tier0.fields.hsnSac) ||
    (parsed.data.formType === "account" && !tier0.fields.groupId);

  if (needsTier1) {
    const tier1 = await tryFastLlmAutofill(parsed.data, tier0);
    if (tier1) {
      return NextResponse.json(tier1);
    }
  }

  return NextResponse.json(tier0);
}
