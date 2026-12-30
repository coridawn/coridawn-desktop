import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@coridawn/auth";
import { slugifyCompanyHandle } from "@coridawn/config/handles";
import {
  deriveInvoicePrefixFromName,
  inferSupplyTypeFromNba,
} from "@coridawn/services/gst";

export const dynamic = "force-dynamic";

const reqSchema = z.object({
  legalName: z.string().trim().max(200).optional(),
  tradeName: z.string().trim().max(200).optional(),
  natureOfBusiness: z.array(z.string()).max(20).optional(),
});

const BUSINESS_CONSTITUTIONS = [
  "proprietorship",
  "partnership",
  "llp",
  "pvt_ltd",
  "public_ltd",
  "opc",
  "huf",
  "others",
] as const;

type ConstitutionVal = (typeof BUSINESS_CONSTITUTIONS)[number];

interface OnboardingAutofillResult {
  businessConstitution?: ConstitutionVal;
  supplyType?: "goods" | "services" | "both";
  suggestedHandle?: string;
  suggestedInvoicePrefix?: string;
  source: "deterministic" | "ai";
}

const SESSION_CACHE = new Map<string, OnboardingAutofillResult>();

function runTier0(input: z.infer<typeof reqSchema>): OnboardingAutofillResult {
  const combined = `${input.legalName ?? ""} ${input.tradeName ?? ""}`.trim();
  const lower = combined.toLowerCase();

  let businessConstitution: ConstitutionVal | undefined;
  if (/\b(opc|one person)\b/.test(lower)) businessConstitution = "opc";
  else if (/\b(pvt\.?\s*ltd\.?|private\s+limited)\b/.test(lower))
    businessConstitution = "pvt_ltd";
  else if (
    /\b(public\s+limited|ltd\.?)\b/.test(lower) &&
    !/\bpvt\b/.test(lower)
  )
    businessConstitution = "public_ltd";
  else if (/\bllp\b|limited\s+liability\s+partnership/.test(lower))
    businessConstitution = "llp";
  else if (/\bhuf\b/.test(lower)) businessConstitution = "huf";
  else if (/&\s*sons\b|\bassociates\b|\bpartnership\b/.test(lower))
    businessConstitution = "partnership";
  else if (/\btrust\b|\bsociety\b|\bfoundation\b/.test(lower))
    businessConstitution = "others";

  let supplyType = inferSupplyTypeFromNba(input.natureOfBusiness) ?? undefined;
  if (!supplyType && lower) {
    if (
      /\b(consult|agency|studio|clinic|hospital|salon|software|tech|solutions|services|advisory|logistics|transport|architect)\b/.test(
        lower,
      )
    ) {
      supplyType = "services";
    } else if (
      /\b(traders|trading|hardware|pharmacy|medical|kirana|mart|supermarket|textiles|garments|stores|emporium|steel|auto|electronics)\b/.test(
        lower,
      )
    ) {
      supplyType = "goods";
    } else if (
      /\b(enterprises|industries|exports|imports|india)\b/.test(lower)
    ) {
      supplyType = "both";
    }
  }

  const displayName = (input.tradeName || input.legalName || "").trim();
  return {
    businessConstitution,
    supplyType,
    suggestedHandle: displayName
      ? slugifyCompanyHandle(displayName)
      : undefined,
    suggestedInvoicePrefix: displayName
      ? deriveInvoicePrefixFromName(displayName)
      : undefined,
    source: "deterministic",
  };
}

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = reqSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const cacheKey = JSON.stringify({
    l: (parsed.data.legalName ?? "").toLowerCase(),
    t: (parsed.data.tradeName ?? "").toLowerCase(),
    n: parsed.data.natureOfBusiness ?? [],
  });
  const cached = SESSION_CACHE.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached, { status: 200 });
  }

  const tier0 = runTier0(parsed.data);

  // Only invoke optional fast AI when Tier 0 didn't classify supplyType/constitution
  // and live Gemini key is active outside isolated QA/test environments.
  const geminiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  const isTestEnv =
    process.env.QA_MODE === "1" || process.env.NODE_ENV === "test";
  if (
    !isTestEnv &&
    geminiKey &&
    (!tier0.supplyType || !tier0.businessConstitution) &&
    (parsed.data.legalName || parsed.data.tradeName)
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const model = (
        process.env.INDI_MODEL_FAST ?? "gemini-3.5-flash-lite"
      ).trim();
      const prompt = [
        `Indian business setup inference.`,
        `Name: "${parsed.data.tradeName || parsed.data.legalName}"`,
        parsed.data.natureOfBusiness?.length
          ? `GST nature of business: ${parsed.data.natureOfBusiness.join(", ")}`
          : "",
        `Return compact JSON with optional keys only when confident: {"supplyType":"goods"|"services"|"both","businessConstitution":"proprietorship"|"partnership"|"llp"|"pvt_ltd"|"public_ltd"|"opc"|"huf"|"others"}`,
      ]
        .filter(Boolean)
        .join("\n");

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 96,
              responseMimeType: "application/json",
              thinkingConfig: { thinkingBudget: 0 },
            },
          }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        const aiObj = JSON.parse(text) as {
          supplyType?: unknown;
          businessConstitution?: unknown;
        };
        if (
          !tier0.supplyType &&
          (aiObj.supplyType === "goods" ||
            aiObj.supplyType === "services" ||
            aiObj.supplyType === "both")
        ) {
          tier0.supplyType = aiObj.supplyType;
          tier0.source = "ai";
        }
        if (
          !tier0.businessConstitution &&
          typeof aiObj.businessConstitution === "string" &&
          (BUSINESS_CONSTITUTIONS as readonly string[]).includes(
            aiObj.businessConstitution,
          )
        ) {
          tier0.businessConstitution =
            aiObj.businessConstitution as ConstitutionVal;
          tier0.source = "ai";
        }
      }
    } catch {
      // Silent fallback to Tier-0 deterministic result
    } finally {
      clearTimeout(timer);
    }
  }

  if (SESSION_CACHE.size >= 200) {
    const oldest = SESSION_CACHE.keys().next().value;
    if (oldest) SESSION_CACHE.delete(oldest);
  }
  SESSION_CACHE.set(cacheKey, tier0);
  return NextResponse.json(tier0, { status: 200 });
}
